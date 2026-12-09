// Tool handlers for the ShipShow MCP server. No AI here and no decisions about content:
// scanning, validation, rendering and file writing only (docs/ARCHITECTURE.md §1).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AUDIENCE_INFO, ICON_NAMES, INDUSTRY_INFO, LIMITS, MOODS, PROJECT_TYPES, PURPOSE_INFO, SCENES, TYPE_GROUPS, VOICE_BEATS, VOICE_INFO, VOICE_LIMITS,
} from '@shipshow/shared';
import { createDenyList, resolveInside, scanProject } from '@shipshow/scanner';
import {
  CaptureError, SetupNeededError, StoryboardError, captureScreenshots, findFfmpeg, installVoice, isInside, renderStoryboard, setup, toolStatus, validate,
  VOICE_DOWNLOAD, voiceInstalled, writeFileSafe, type CaptureDevice, type RenderResult,
} from '@shipshow/renderer';

export interface TextResult { kind: 'text'; text: string; isError?: boolean }
export interface ImageItem { kind: 'image'; data: string; mimeType: string; path: string }
export type Content = TextResult | ImageItem;

const json = (v: unknown): TextResult => ({ kind: 'text', text: JSON.stringify(v, null, 1) });
const error = (text: string): TextResult => ({ kind: 'text', text, isError: true });

export function handleScan(args: { path?: string | undefined; image?: string | undefined }): Content[] {
  if (!args.path && !args.image) return [error('Give "path" (a project folder), "image", or both.')];
  try {
    const result = scanProject(args.path ? path.resolve(args.path) : undefined, args.image ? { image: path.resolve(args.image) } : {});
    return [json(result)];
  } catch (e) {
    return [error((e as Error).message)];
  }
}

export function handleListScenes(): Content[] {
  return [json({
    scenes: Object.values(SCENES).map((s) => ({ code: s.code, name: s.name, needs: s.needsText, fallback: s.fallback })),
    typeGroups: TYPE_GROUPS,
    types: PROJECT_TYPES.map((t) => ({ id: t.id, name: t.name, group: t.group, scene: t.scene, ...(t.alsoFits.length ? { alsoFits: t.alsoFits } : {}) })),
    purposes: Object.fromEntries(Object.entries(PURPOSE_INFO).map(([k, v]) => [k, { name: v.name, captionStyle: v.captionStyle, ctaPresetsNeedNoSource: v.ctaPresets }])),
    industries: Object.fromEntries(Object.entries(INDUSTRY_INFO).map(([k, v]) => [k, { name: v.name, defaultMood: v.mood }])),
    audiences: AUDIENCE_INFO,
    moods: MOODS,
    icons: ICON_NAMES,
    limits: LIMITS,
    voiceover: { voices: VOICE_INFO, beats: VOICE_BEATS, lineChars: VOICE_LIMITS.line, maxReelSeconds: VOICE_LIMITS.maxReelSeconds },
  })];
}

export function handleValidate(args: { storyboard: unknown }): Content[] {
  const r = validate(args.storyboard);
  return [json({ ok: r.ok, errors: r.errors, warnings: r.warnings })];
}

export async function handleRender(args: { storyboard: unknown }, progress?: (msg: string) => void): Promise<Content[]> {
  try {
    const r: RenderResult = await renderStoryboard(args.storyboard, progress ? { onProgress: progress } : {});
    return [json({
      ok: true,
      outputDir: r.outputDir,
      files: r.files.map((f) => ({
        file: path.relative(r.outputDir, f.path).split(path.sep).join('/'), kind: f.kind,
        ...(f.width ? { size: `${f.width}×${f.height}` } : {}), ...(f.seconds ? { seconds: f.seconds } : {}), ...(f.pages ? { pages: f.pages } : {}),
      })),
      warnings: r.warnings,
      fallbacksUsed: r.notes,
      renderSeconds: r.renderSeconds,
      next: r.files.some((f) => f.kind === 'carousel-pdf')
        ? 'Write captions.md with save_captions (outputDir above; include the "LinkedIn carousel" section), then list the files for the user. Tell them to upload carousel-linkedin.pdf on LinkedIn as a "document" post.'
        : 'Write captions.md with save_captions (outputDir above), then list the files for the user.',
    })];
  } catch (e) {
    if (e instanceof StoryboardError) return [error(`Not rendered. Fix the storyboard and call render again:\n- ${e.errors.join('\n- ')}`)];
    if (e instanceof SetupNeededError) {
      return [error(`Not rendered: one-time setup needed. Tell the user exactly this and ask for permission, then call setup with confirm: true.\n${JSON.stringify({ downloads: e.status.downloads, savedTo: e.status.cacheDir }, null, 1)}`)];
    }
    return [error(`Render failed: ${(e as Error).message}`)];
  }
}

/**
 * Chrome and FFmpeg are needed; the voice component is optional and only downloaded with voice: true.
 * Nothing is downloaded without confirm: true.
 */
export async function handleSetup(args: { confirm?: boolean | undefined; voice?: boolean | undefined }, log?: (m: string) => void): Promise<Content[]> {
  const status = toolStatus();
  const voiceReady = !!voiceInstalled();
  const getVoice = !!args.voice && !voiceReady;
  const voiceState = voiceReady
    ? 'installed'
    : `not installed (optional, ${VOICE_DOWNLOAD.size}; only for a voiceover: ask the user, then call setup with voice: true)`;
  if (status.missing.length === 0 && !getVoice) return [json({ ready: true, chrome: status.chrome, ffmpeg: status.ffmpeg, voice: voiceState })];
  if (!args.confirm) {
    return [json({
      ready: false,
      needsDownload: [...status.downloads, ...(getVoice ? [VOICE_DOWNLOAD] : [])],
      savedTo: status.cacheDir,
      ...(args.voice ? {} : { voice: voiceState }),
      howTo: `Ask the user. If they agree, call setup with confirm: true${getVoice ? ' and voice: true' : ''}.`,
    })];
  }
  try {
    const after = status.missing.length > 0 ? await setup(log) : status;
    if (getVoice) await installVoice(log);
    const stillMissing = [...after.missing, ...(getVoice && !voiceInstalled() ? ['voice'] : [])];
    return [json({ ready: after.missing.length === 0, chrome: after.chrome, ffmpeg: after.ffmpeg, voice: voiceInstalled() ? 'installed' : voiceState, stillMissing })];
  } catch (e) {
    return [error(`Setup failed: ${(e as Error).message}`)];
  }
}

const VIEWABLE = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
/** Largest image returned as it is (when FFmpeg is missing or could not shrink it). */
export const MAX_VIEW_BYTES = 4 * 1024 * 1024;

/**
 * Returns images so the agent's model can look at them (screenshots, logos). Every agent can show MCP
 * image content; not every agent can open a file path itself. Same privacy checks as the scanner.
 */
export function handleViewImages(args: { root: string; paths: string[] }): Content[] {
  const root = path.resolve(args.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return [error(`root is not a folder: ${args.root}`)];
  let gitignore = '';
  try { gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8'); } catch { /* none */ }
  const deny = createDenyList(gitignore);
  const realRoot = fs.realpathSync.native(root);
  const ffmpeg = findFfmpeg();
  const out: Content[] = [];
  for (const rel of args.paths.slice(0, 8)) {
    const norm = rel.replace(/\\/g, '/');
    const ext = path.extname(norm).toLowerCase();
    if (!VIEWABLE.has(ext)) { out.push(error(`${rel}: not an image`)); continue; }
    if (deny.isDenied(norm)) { out.push(error(`${rel}: private file, not opened`)); continue; }
    // The deny list is checked again on the real path (links, Windows short names).
    const abs = resolveInside(root, norm, deny);
    if (!abs || !isInside(abs, realRoot) || !fs.statSync(abs).isFile()) { out.push(error(`${rel}: not found inside the project, or private`)); continue; }
    const size = fs.statSync(abs).size;
    if (ext === '.svg') {
      const svg = fs.readFileSync(abs, 'utf8');
      out.push({ kind: 'text', text: `${rel} (SVG, ${size} bytes; models can't view SVG as an image, here is its start):\n${svg.slice(0, 1500)}` });
      continue;
    }
    let data: Buffer | undefined;
    let mimeType = MIME[ext] ?? 'image/png';
    if (ffmpeg && size > 300 * 1024) {
      // Downscale large images (smaller for the model, faster to send). A private temp folder, so a
      // link planted in the shared temp folder can't redirect FFmpeg's output.
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-view-'));
      try {
        const tmp = path.join(tmpDir, 'view.jpg');
        execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', abs, '-vf', "scale='min(1280,iw)':-2", '-frames:v', '1', '-q:v', '4', tmp], { windowsHide: true, timeout: 20000, stdio: 'ignore' });
        data = fs.readFileSync(tmp);
        mimeType = 'image/jpeg';
      } catch {
        data = undefined; // fall back to the original below, within the size limit
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }
    if (!data) {
      if (size > MAX_VIEW_BYTES) {
        out.push(error(`${rel}: too large to view (${(size / 1024 / 1024).toFixed(1)} MB) and ${ffmpeg ? 'FFmpeg could not shrink it' : 'FFmpeg is not set up to shrink it'}`));
        continue;
      }
      data = fs.readFileSync(abs);
    }
    out.push({ kind: 'text', text: `Image: ${rel}` });
    out.push({ kind: 'image', data: data.toString('base64'), mimeType, path: rel });
  }
  return out;
}

export async function handleCapture(
  args: { root: string; url: string; paths?: string[] | undefined; devices?: CaptureDevice[] | undefined; allowExternal?: boolean | undefined },
  progress?: (msg: string) => void,
): Promise<Content[]> {
  try {
    const r = await captureScreenshots({
      root: args.root, url: args.url,
      ...(args.paths ? { paths: args.paths } : {}),
      ...(args.devices ? { devices: args.devices } : {}),
      ...(args.allowExternal ? { allowExternal: true } : {}),
      ...(progress ? { onProgress: progress } : {}),
    });
    return [json({
      ok: r.shots.length > 0,
      screenshots: r.shots.map((s) => ({ path: s.path, page: new URL(s.url).pathname + new URL(s.url).search, device: s.device, size: `${s.width}×${s.height}`, title: s.title })),
      skipped: r.skipped,
      ...(r.blockedHosts.length ? { blockedHosts: r.blockedHosts, aboutBlocked: 'These internet files were not loaded (local only), so fonts or styles may look different. If a page looks broken, ask the user whether ShipShow may load them, then capture again with allowExternal: true.' } : {}),
      next: 'Look at every screenshot with view_images (root, paths above). Skip any that show personal data, real emails, keys, error pages or empty pages. Use the good ones in project.screenshots with these paths.',
    })];
  } catch (e) {
    if (e instanceof CaptureError) return [error(`Not captured: ${e.message}`)];
    return [error(`Capture failed: ${(e as Error).message}`)];
  }
}

/** captions.md may only be written into a folder that render created. */
export function handleSaveCaptions(args: { outputDir: string; markdown: string }): Content[] {
  const notOutput = error('outputDir must be the folder returned by render (it contains storyboard.json).');
  // Judge the real folder, after links: a shipshow-output that is a link to ~ must not pass.
  let dir: string;
  try { dir = fs.realpathSync.native(path.resolve(args.outputDir)); } catch { return [notOutput]; }
  let shipShowHome: string | undefined;
  try { shipShowHome = fs.realpathSync.native(path.join(os.homedir(), 'ShipShow')); } catch { /* none yet */ }
  const inOutput = dir.split(path.sep).includes('shipshow-output') || (!!shipShowHome && dir !== shipShowHome && isInside(dir, shipShowHome));
  let hasStoryboard = false;
  try { hasStoryboard = fs.lstatSync(path.join(dir, 'storyboard.json')).isFile(); } catch { /* missing */ }
  if (!inOutput || !hasStoryboard) return [notOutput];
  if (args.markdown.trim().length === 0) return [error('markdown is empty')];
  const file = path.join(dir, 'captions.md');
  try {
    writeFileSafe(file, args.markdown.endsWith('\n') ? args.markdown : `${args.markdown}\n`);
  } catch (e) {
    return [error(`captions.md not written: ${(e as Error).message}`)];
  }
  return [json({ ok: true, file })];
}
