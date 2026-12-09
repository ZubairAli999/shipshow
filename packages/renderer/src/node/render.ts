// Renders a storyboard to the full set of files (docs/OUTPUTS.md §6). The renderer never decides
// content: it validates the storyboard and renders exactly what it says.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CAROUSEL_SIZE, compositionsFor, planComposition, resolveTheme, validateStoryboard, VOICE_LIMITS, type CompositionId, type Storyboard,
} from '@shipshow/shared';
import { renderCarousel } from './carousel.js';
import { openBrowser, renderStill, renderVideo, stillPng, type BrowserSession } from './engine.js';
import { nodeFileChecker } from './files.js';
import { mixVoiceover, toSrt } from './mix.js';
import { synthesize, toWav } from './music.js';
import { makeDirInside, writeFileSafe } from './safe-write.js';
import { startServer, type PageServer } from './server.js';
import { toolStatus, type ToolStatus } from './tools.js';
import { speakLines, voiceMount, type SpokenLine } from './voice.js';
import { VOICE_DOWNLOAD, voiceInstalled } from './voice-install.js';

export class StoryboardError extends Error {
  constructor(readonly errors: string[], readonly warnings: string[]) {
    super(`The storyboard has ${errors.length} error(s):\n- ${errors.join('\n- ')}`);
  }
}

export class SetupNeededError extends Error {
  constructor(readonly status: ToolStatus) {
    super(`ShipShow needs a one-time setup before rendering: ${status.downloads.map((d) => `${d.name} (${d.size})`).join(', ')}.`);
  }
}

export type OutputId = CompositionId | 'carousel';

export interface RenderedFile {
  path: string;
  kind: CompositionId | 'storyboard' | 'carousel-slide' | 'carousel-pdf' | 'subtitles';
  width?: number;
  height?: number;
  seconds?: number;
  /** PDF pages (carousel-pdf). */
  pages?: number;
}

export interface RenderResult {
  outputDir: string;
  files: RenderedFile[];
  warnings: string[];
  notes: string[];
  renderSeconds: number;
  gpu?: string;
}

export interface RenderOptions {
  /** Override the output folder (otherwise <root>/shipshow-output/<name>-<date>[-vN]). */
  outputDir?: string;
  workers?: number;
  /** Render only these outputs (for development). The carousel still needs outputs.carousel. */
  only?: OutputId[];
  onProgress?: (msg: string) => void;
}

/** Where the built page is: next to the bundled server, or the dev build. */
export function webDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.env.SHIPSHOW_WEB_DIR,
    path.join(here, 'web'),
    path.resolve(here, '../../dist/web'),
  ].filter((p): p is string => !!p);
  const found = candidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
  if (!found) throw new Error(`Renderer page not found (looked in ${candidates.join(', ')}). Run "npm run build:web".`);
  return found;
}

export function slug(name: string): string {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'project';
}

/** Project inputs go to <root>/shipshow-output/; image-only inputs to ~/ShipShow/ (never next to a random image). */export function outputBase(sb: Storyboard): string {
  return sb.input.kind === 'image' ? path.join(os.homedir(), 'ShipShow') : path.join(sb.input.root, 'shipshow-output');
}

export function nextOutputDir(base: string, name: string, date = new Date()): string {
  const day = date.toISOString().slice(0, 10);
  const stem = `${slug(name)}-${day}`;
  if (!fs.existsSync(path.join(base, stem))) return path.join(base, stem);
  for (let v = 2; ; v++) {
    const p = path.join(base, `${stem}-v${v}`);
    if (!fs.existsSync(p)) return p;
  }
}

const FILE_NAMES: Record<CompositionId, (sb: Storyboard) => string> = {
  post: (sb) => `post-${sb.outputs.post.replace(':', 'x')}.mp4`,
  walkthrough: () => 'reel-1-walkthrough.mp4',
  teaser: () => 'reel-2-teaser.mp4',
  image: () => 'image-4x5.png',
};

export function validate(raw: unknown) {
  return validateStoryboard(raw, nodeFileChecker());
}

export async function renderStoryboard(raw: unknown, opts: RenderOptions = {}): Promise<RenderResult> {
  const started = Date.now();
  const log = opts.onProgress ?? (() => undefined);
  const v = validate(raw);
  if (!v.ok || !v.storyboard) throw new StoryboardError(v.errors, v.warnings);
  const sb = v.storyboard;

  // input.root decides where files are written: it must be a real folder before anything happens
  // (a relative root would otherwise create shipshow-output next to the server's working folder).
  const root = sb.input.root;
  let rootIsDir = false;
  try { rootIsDir = path.isAbsolute(root) && fs.statSync(root).isDirectory(); } catch { /* missing */ }
  if (!rootIsDir) throw new StoryboardError([`input.root must be the absolute path of an existing folder (got "${root}")`], v.warnings);

  const tools = toolStatus();
  if (!tools.chrome || !tools.ffmpeg) throw new SetupNeededError(tools);
  const { chrome, ffmpeg } = tools;

  // Resolve every input file before writing anything.
  const checker = nodeFileChecker();
  const abs = (rel: string): string => {
    const r = checker.check(root, rel);
    if (!r.ok) throw new Error(r.reason);
    return r.abs;
  };
  const shotPaths = sb.project.screenshots.map((s) => s.path);
  if (sb.input.image && !shotPaths.includes(sb.input.image)) shotPaths.push(sb.input.image);
  const shotFiles = shotPaths.map(abs);
  const logoFile = sb.project.logo ? abs(sb.project.logo) : undefined;

  const notes = new Set<string>();
  const warnings = [...v.warnings];
  const theme = resolveTheme(sb);
  const workers = opts.workers ?? Math.max(1, Math.min(4, Math.floor(os.cpus().length / 3)));
  const files: RenderedFile[] = [];
  let out: { dir: string; created: boolean } | undefined;
  let server: PageServer | undefined;
  let session: BrowserSession | undefined;
  let gpu: string | undefined;
  let tmpAudio: string | undefined;
  try {
    out = prepareOutputDir(sb, opts.outputDir);
    const outputDir = out.dir;
    const sbFile = path.join(outputDir, 'storyboard.json');
    writeFileSafe(sbFile, `${JSON.stringify(sb, null, 2)}\n`);
    files.push({ path: sbFile, kind: 'storyboard' });

    tmpAudio = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-audio-'));
    const list = compositionsFor(sb).filter((c) => !opts.only || opts.only.includes(c));
    // Voiceover: only in the walkthrough (the post autoplays muted; the teaser stays music only).
    const voiceFolder = sb.voiceover && list.includes('walkthrough') ? voiceInstalled() : undefined;
    if (sb.voiceover && list.includes('walkthrough') && !voiceFolder) {
      warnings.push(`The storyboard has a voiceover, but the voice component is not installed, so the walkthrough has music only. To add it: ask the user, call setup with voice: true (${VOICE_DOWNLOAD.size}), then render again.`);
    }
    const srv = await startServer(webDir(), voiceFolder ? voiceMount(voiceFolder) : undefined);
    server = srv;
    const payloadBase = {
      storyboard: sb,
      shots: shotFiles.map((f) => srv.assetUrl(f)),
      ...(logoFile ? { logo: srv.assetUrl(logoFile) } : {}),
    };

    session = await openBrowser(chrome, false, workers);
    /** Runs a WebGL render; with no usable GPU, falls back to software WebGL once. */
    const withGpuFallback = async <T>(run: (s: BrowserSession) => Promise<T>): Promise<T> => {
      try {
        return await run(session!);
      } catch (e) {
        if (session!.software || !/WebGL|context|GPU/i.test((e as Error).message)) throw e;
        warnings.push('Hardware WebGL failed; rendering with software WebGL (slower).');
        await session!.close();
        session = undefined;
        session = await openBrowser(chrome, true, workers);
        return run(session);
      }
    };
    // Speak the lines first: their lengths decide how long each walkthrough beat lasts.
    const spoken: SpokenLine[] | undefined = voiceFolder && sb.voiceover
      ? await speakLines(session.browsers[0]!, srv, sb.voiceover.voice, sb.voiceover.lines.map((l) => l.text), log)
      : undefined;
    if (spoken) {
      const seconds = planComposition(sb, 'walkthrough', spoken.map((s) => s.seconds)).duration;
      if (seconds > VOICE_LIMITS.maxReelSeconds) {
        const longest = spoken.map((s, i) => [s.seconds, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([s, i]) => `lines[${i}] ${s.toFixed(1)} s`);
        throw new StoryboardError([`voiceover: spoken, the walkthrough would last ${seconds.toFixed(1)} s (max ${VOICE_LIMITS.maxReelSeconds} s). Shorten the longest lines (${longest.join(', ')}) or drop some.`], warnings);
      }
    }
    for (const id of list) {
      const voice = id === 'walkthrough' && spoken ? spoken.map((s) => s.seconds) : undefined;
      const plan = planComposition(sb, id, voice);
      const outFile = path.join(outputDir, FILE_NAMES[id](sb));
      const payload = { ...payloadBase, composition: id, ...(voice ? { voice } : {}) };
      const progress = (d: number, t: number) => log(`${path.basename(outFile)}: ${Math.round((d / t) * 100)}%`);
      let audioWav: string | undefined;
      const cues = spoken && plan.voice ? plan.voice : undefined;
      if (id !== 'image' && (sb.style.music || cues)) {
        audioWav = path.join(tmpAudio, `${id}.wav`);
        const music = sb.style.music ? synthesize(theme.mood, plan.duration, { fadeOut: id === 'post' ? 0.8 : 1.5 }) : undefined;
        const track = cues && spoken
          ? mixVoiceover(music, plan.duration, cues.map((c) => ({ start: c.start, samples: spoken[c.line]!.samples })))
          : music!;
        fs.writeFileSync(audioWav, toWav(track));
      }
      const run = (s: BrowserSession) => (id === 'image'
        ? renderStill({ session: s, server: srv, plan, payload, outFile, onProgress: progress })
        : renderVideo({ session: s, server: srv, ffmpeg, plan, payload, outFile, workers, onProgress: progress, ...(audioWav ? { audioWav } : {}) }));
      const info = await withGpuFallback(run);
      info.notes.forEach((n) => notes.add(n));
      gpu ??= info.gpu;
      files.push({ path: outFile, kind: id, width: plan.framing.width, height: plan.framing.height, ...(id === 'image' ? {} : { seconds: plan.duration }) });
      if (cues && sb.voiceover) {
        const lines = sb.voiceover.lines;
        const srt = outFile.replace(/\.mp4$/, '.srt');
        writeFileSafe(srt, toSrt(cues.map((c) => ({ start: c.start, end: Math.min(c.end + 0.2, c.slotEnd), text: lines[c.line]!.text }))));
        files.push({ path: srt, kind: 'subtitles' });
      }
    }

    if (sb.outputs.carousel && (!opts.only || opts.only.includes('carousel'))) {
      // Cover: the 3D still in its carousel variant (no feature chips, room for the footer).
      const plan = planComposition(sb, 'image');
      const cover = await withGpuFallback((s) => stillPng({ session: s, server: srv, plan, payload: { ...payloadBase, composition: 'image', variant: 'cover' } }));
      cover.info.notes.forEach((n) => notes.add(n));
      gpu ??= cover.info.gpu;
      const c = await renderCarousel({
        session: session!, server: srv, outputDir, payload: payloadBase, cover: cover.png,
        onProgress: (d, t) => log(`carousel: ${Math.round((d / t) * 100)}%`),
      });
      warnings.push(...c.warnings);
      for (const f of c.slides) files.push({ path: f, kind: 'carousel-slide', width: CAROUSEL_SIZE.width, height: CAROUSEL_SIZE.height });
      files.push({ path: c.pdf, kind: 'carousel-pdf', width: CAROUSEL_SIZE.width, height: CAROUSEL_SIZE.height, pages: c.slides.length });
    }
  } catch (e) {
    // Leave nothing half-made behind: remove the folder this call created (save_captions would accept it).
    await session?.close().catch(() => undefined);
    session = undefined;
    if (out?.created) fs.rmSync(out.dir, { recursive: true, force: true });
    throw e;
  } finally {
    await session?.close();
    await server?.close();
    if (tmpAudio) fs.rmSync(tmpAudio, { recursive: true, force: true });
  }
  return { outputDir: out.dir, files, warnings, notes: [...notes], renderSeconds: Math.round((Date.now() - started) / 100) / 10, ...(gpu ? { gpu } : {}) };
}

/**
 * Creates the output folder. Project inputs: inside <root>/shipshow-output, refusing links that lead out
 * of the project. Image-only inputs: ~/ShipShow. `created` is false only for an existing override folder.
 */
function prepareOutputDir(sb: Storyboard, override?: string): { dir: string; created: boolean } {
  if (override) {
    const dir = path.resolve(override);
    const created = !fs.existsSync(dir);
    fs.mkdirSync(dir, { recursive: true });
    return { dir: fs.realpathSync.native(dir), created };
  }
  let base: string;
  if (sb.input.kind === 'image') {
    const home = outputBase(sb);
    fs.mkdirSync(home, { recursive: true });
    base = fs.realpathSync.native(home);
  } else {
    base = makeDirInside(sb.input.root, 'shipshow-output');
  }
  const dir = nextOutputDir(base, sb.project.name);
  fs.mkdirSync(dir);
  return { dir, created: true };
}
