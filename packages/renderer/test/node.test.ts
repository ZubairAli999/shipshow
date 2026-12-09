import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Storyboard } from '@shipshow/shared';
import {
  findChrome, findFfmpeg, gitCommitExists, makeDirInside, nextOutputDir, nodeFileChecker, outputBase, pdfInfo, renderStoryboard, searchPath, slug, synthesize, toWav,
  validate, writeFileSafe,
} from '../src/node/index.js';
import { startServer } from '../src/node/server.js';
import { chromeLaunchFailed } from '../src/node/tools.js';

/** Runs `fn` with some environment variables changed, then restores them. */
async function withEnv<T>(vars: Record<string, string | undefined>, fn: () => T | Promise<T>): Promise<T> {
  const old = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const set = (v: Record<string, string | undefined>) => {
    for (const [k, val] of Object.entries(v)) { if (val === undefined) delete process.env[k]; else process.env[k] = val; }
  };
  set(vars);
  try { return await fn(); } finally { set(old); }
}

/** File links need extra rights on Windows; tests that need one are skipped without them. */
function trySymlink(target: string, at: string, type?: 'junction'): boolean {
  try { fs.symlinkSync(target, at, type); return true; } catch { return false; }
}

let dir: string;
const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-renderer-'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n\nA tiny demo app\n\n- Fast search\n- Dark mode\n');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  fs.writeFileSync(path.join(dir, 'shot.png'), PNG_1x1);
  fs.mkdirSync(path.join(dir, 'secrets'));
  fs.writeFileSync(path.join(dir, 'secrets', 'shot.png'), PNG_1x1);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('output folder', () => {
  it('makes safe slugs', () => {
    expect(slug('PillPal')).toBe('pillpal');
    expect(slug('Café Ölmez: v2!')).toBe('cafe-olmez-v2');
    expect(slug('../../etc')).toBe('etc');
    expect(slug('🚀')).toBe('project');
  });

  it('never overwrites: adds -v2, -v3', () => {
    const base = path.join(dir, 'shipshow-output');
    const date = new Date('2026-03-01T12:00:00Z');
    const first = nextOutputDir(base, 'My App', date);
    expect(path.basename(first)).toBe('my-app-2026-03-01');
    fs.mkdirSync(first, { recursive: true });
    const second = nextOutputDir(base, 'My App', date);
    expect(path.basename(second)).toBe('my-app-2026-03-01-v2');
    fs.mkdirSync(second);
    expect(path.basename(nextOutputDir(base, 'My App', date))).toBe('my-app-2026-03-01-v3');
  });

  it('writes into the project, or ~/ShipShow for image-only input', () => {
    const sb = { input: { root: dir, kind: 'project' } } as Storyboard;
    expect(outputBase(sb)).toBe(path.join(dir, 'shipshow-output'));
    expect(outputBase({ input: { root: dir, kind: 'image', image: 'shot.png' } } as Storyboard)).toBe(path.join(os.homedir(), 'ShipShow'));
  });
});

describe('music', () => {
  it('is generated, the right length, and not too loud', () => {
    for (const mood of ['energetic', 'calm', 'techy'] as const) {
      const s = synthesize(mood, 3, { fadeOut: 1 });
      expect(s.length).toBe(44100 * 3 * 2);
      let peak = 0;
      for (const v of s) peak = Math.max(peak, Math.abs(v));
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThanOrEqual(0.51);
    }
  });

  it('is the same every time (no randomness)', () => {
    expect(Buffer.from(synthesize('calm', 1).buffer).equals(Buffer.from(synthesize('calm', 1).buffer))).toBe(true);
  });

  it('writes a valid WAV header', () => {
    const wav = toWav(synthesize('techy', 1));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(22)).toBe(2);
    expect(wav.readUInt32LE(24)).toBe(44100);
    expect(wav.length).toBe(44 + 44100 * 4);
  });
});

describe('file checker', () => {
  const fc = nodeFileChecker();
  it('accepts a real image inside the project', () => {
    expect(fc.check(dir, 'shot.png').ok).toBe(true);
  });
  it('rejects private files, paths outside, absolute paths and a relative root', () => {
    expect(fc.check(dir, '.env')).toMatchObject({ ok: false, reason: expect.stringContaining('private') });
    expect(fc.check(dir, 'secrets/shot.png')).toMatchObject({ ok: false, reason: expect.stringContaining('private') });
    expect(fc.check(dir, '../outside.png').ok).toBe(false);
    expect(fc.check(dir, path.join(dir, 'shot.png')).ok).toBe(false);
    expect(fc.check('relative/root', 'shot.png').ok).toBe(false);
    expect(fc.check(dir, 'missing.png')).toMatchObject({ ok: false, reason: expect.stringContaining('does not exist') });
  });
  it('rejects a link that leads to a private file', () => {
    expect(trySymlink(path.join(dir, 'secrets'), path.join(dir, 'pics'), 'junction')).toBe(true);
    expect(fc.check(dir, 'pics/shot.png')).toMatchObject({ ok: false, reason: expect.stringContaining('private') });
  });
});

function storyboard(extra: Record<string, unknown> = {}) {
  return {
    version: 1,
    input: { root: dir, kind: 'project' },
    project: { name: 'Demo', pitch: 'A tiny demo app', screenshots: [{ path: 'shot.png' }] },
    labels: { type: '1', purpose: 'portfolio', industry: 'developer-tools', audience: 'developers' },
    scene: 'S1',
    content: { features: [{ text: 'Fast search' }, { text: 'Dark mode' }] },
    cta: { text: 'See the code' },
    outputs: { post: '4:5', reels: 1, image: true },
    sources: { 'project.name': 'README.md#L1', 'project.pitch': 'README.md#L3', 'content.features[0]': 'README.md#L5', 'content.features[1]': 'README.md#L6' },
    ...extra,
  };
}

describe('validate (with real files)', () => {
  it('passes a correct storyboard', () => {
    const r = validate(storyboard());
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it('refuses a source that points to a secret file', () => {
    const r = validate(storyboard({ sources: { ...storyboard().sources, 'project.pitch': '.env#L1' } }));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('private');
  });
  it('refuses a screenshot outside the project', () => {
    const r = validate(storyboard({ project: { name: 'Demo', pitch: 'A tiny demo app', screenshots: [{ path: '../x.png' }] } }));
    expect(r.ok).toBe(false);
  });
});

function hasGit(): boolean {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

describe.skipIf(!hasGit())('release: git commit sources', () => {
  let repo: string;
  let sha: string;
  beforeAll(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-gitcheck-'));
    const git = (...a: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
    git('init', '-q');
    fs.writeFileSync(path.join(repo, 'README.md'), '# Demo\n\nA tiny demo app\n\n- Fast search\n- Dark mode\n');
    fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), '# Changelog\n\n## [1.2.0] - 2024-05-01\n- Dark mode\n');
    git('add', '.');
    git('commit', '-q', '-m', 'Add dark mode');
    sha = git('rev-parse', '--short', 'HEAD');
  });
  afterAll(() => fs.rmSync(repo, { recursive: true, force: true }));

  it('finds a real commit, and refuses a missing one, bad input and a folder inside a repository', () => {
    expect(gitCommitExists(repo, sha)).toEqual({ ok: true });
    expect(gitCommitExists(repo, 'deadbee')).toMatchObject({ ok: false, reason: expect.stringContaining('not a commit') });
    expect(gitCommitExists(repo, '--help')).toMatchObject({ ok: false });
    expect(gitCommitExists(repo, 'HEAD')).toMatchObject({ ok: false });
    fs.mkdirSync(path.join(repo, 'sub'), { recursive: true });
    expect(gitCommitExists(path.join(repo, 'sub'), sha)).toMatchObject({ ok: false, reason: expect.stringContaining('top of its own') });
    expect(gitCommitExists(dir, sha)).toMatchObject({ ok: false });
  });

  it('validates a release storyboard against the repository', () => {
    const sb = storyboard({
      input: { root: repo, kind: 'project' },
      project: { name: 'Demo', pitch: 'A tiny demo app' },
      labels: { type: '1', purpose: 'update', industry: 'developer-tools', audience: 'developers' },
      release: { version: '1.2.0', date: '2024-05-01' },
      sources: {
        ...storyboard().sources, 'release.version': 'CHANGELOG.md#L3', 'release.date': 'CHANGELOG.md#L3',
        'content.features[1]': `git:commit:${sha}`,
      },
    });
    const r = validate(sb);
    expect(r.errors).toEqual([]);
    // The page gets the validated storyboard: the release reaches the overlay.
    expect(r.storyboard?.release).toEqual({ version: '1.2.0', date: '2024-05-01' });
    const missing = validate({ ...sb, sources: { ...sb.sources, 'content.features[1]': 'git:commit:0000000' } });
    expect(missing.errors.join()).toMatch(/0000000 is not a commit/);
  });
});

function get(url: string): Promise<number> {
  return new Promise((resolve, reject) => http.get(url, (res) => { res.resume(); resolve(res.statusCode ?? 0); }).on('error', reject));
}

describe('page server', () => {
  it('serves the page and registered assets only', async () => {
    const web = path.join(dir, 'web');
    fs.mkdirSync(web, { recursive: true });
    fs.writeFileSync(path.join(web, 'index.html'), '<html></html>');
    const s = await startServer(web);
    try {
      expect(s.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      expect(await get(`${s.url}/`)).toBe(200);
      const asset = s.assetUrl(path.join(dir, 'shot.png'));
      expect(await get(asset)).toBe(200);
      expect(await get(`${s.url}/asset/5`)).toBe(404);
      expect(await get(`${s.url}/..%2f..%2f.env`)).toBe(404);
      expect(await get(`${s.url}/%E0%A4%A`)).toBe(400);
    } finally {
      await s.close();
    }
  });
});

describe('page server errors', () => {
  it('answers 500 when a file cannot be read, and keeps running', async () => {
    const web = path.join(dir, 'web2');
    fs.mkdirSync(web, { recursive: true });
    fs.writeFileSync(path.join(web, 'index.html'), '<html></html>');
    const s = await startServer(web);
    // The file is locked or vanished after the check: the read stream fails.
    const spy = vi.spyOn(fs, 'createReadStream').mockImplementationOnce(((file: fs.PathLike) => {
      const stream = new PassThrough();
      setImmediate(() => stream.emit('error', Object.assign(new Error(`EBUSY: ${String(file)}`), { code: 'EBUSY' })));
      return stream as unknown as fs.ReadStream;
    }) as typeof fs.createReadStream);
    try {
      expect(await get(`${s.url}/`)).toBe(500);
      expect(await get(`${s.url}/`)).toBe(200);
    } finally {
      spy.mockRestore();
      await s.close();
    }
  });
});

describe('tool lookup', () => {
  it('never takes a program from the current (project) folder', () => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-path-'));
    try {
      const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
      const proj = path.join(t, 'proj');
      const projBin = path.join(proj, 'node_modules', '.bin');
      const sys = path.join(t, 'sys');
      for (const d of [projBin, sys]) fs.mkdirSync(d, { recursive: true });
      for (const d of [proj, projBin, sys]) fs.writeFileSync(path.join(d, name), 'x', { mode: 0o755 });
      const PATH = ['.', 'relative/bin', proj, projBin, sys].join(path.delimiter);
      expect(searchPath('ffmpeg', { PATH, cwd: proj })).toBe(path.join(sys, name));
      expect(searchPath('ffmpeg', { PATH: [proj, projBin].join(path.delimiter), cwd: proj })).toBeUndefined();
      // Another folder as the current one: the same entries are fine.
      expect(searchPath('ffmpeg', { PATH: [proj, sys].join(path.delimiter), cwd: sys })).toBe(path.join(proj, name));
    } finally {
      fs.rmSync(t, { recursive: true, force: true });
    }
  });

  it('uses a downloaded FFmpeg only once it was verified', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-home-'));
    try {
      const bin = path.join(home, 'ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
      fs.mkdirSync(path.dirname(bin), { recursive: true });
      fs.writeFileSync(bin, 'truncated', { mode: 0o755 });
      await withEnv({ SHIPSHOW_HOME: home, SHIPSHOW_FFMPEG: undefined, FFMPEG_PATH: undefined }, () => {
        expect(findFfmpeg()).not.toBe(bin);
        fs.writeFileSync(path.join(home, 'ffmpeg', 'verified.json'), JSON.stringify({ release: 'b6.1.1', size: 9 }));
        expect(findFfmpeg()).toBe(bin);
        fs.writeFileSync(bin, 'changed size');
        expect(findFfmpeg()).not.toBe(bin);
      });
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });

  it('ignores relative tool paths from the environment', async () => {
    await withEnv({ SHIPSHOW_FFMPEG: 'README.md', FFMPEG_PATH: undefined }, () => {
      expect(findFfmpeg()).not.toBe('README.md');
    });
  });

  it('remembers a system browser that could not start, so setup offers the download', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-home-'));
    try {
      await withEnv({ SHIPSHOW_HOME: home, SHIPSHOW_CHROME: undefined }, () => {
        const own = chromeLaunchFailed(path.join(home, 'browsers', 'chrome'), new Error('boom'));
        expect(own).toContain("ShipShow's Chrome");
        expect(fs.existsSync(path.join(home, 'state.json'))).toBe(false);
        const msg = chromeLaunchFailed('/snap/bin/chromium', new Error('cannot use /tmp profile\nmore'));
        expect(msg).toMatch(/Run setup/);
        const state = JSON.parse(fs.readFileSync(path.join(home, 'state.json'), 'utf8')) as { failedSystemChrome?: { path: string; error: string } };
        expect(state.failedSystemChrome).toEqual({ path: '/snap/bin/chromium', error: 'cannot use /tmp profile' });
      });
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});

describe('safe writes', () => {
  it('refuses an output folder that is a link out of the project', () => {
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-proj-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-outside-'));
    try {
      expect(trySymlink(outside, path.join(proj, 'shipshow-output'), 'junction')).toBe(true);
      expect(() => makeDirInside(proj, 'shipshow-output/screenshots')).toThrow(/outside/);
      expect(fs.readdirSync(outside)).toEqual([]);
      const ok = makeDirInside(dir, 'shipshow-output/screenshots');
      expect(fs.statSync(ok).isDirectory()).toBe(true);
      expect(() => makeDirInside(dir, '../x')).toThrow();
    } finally {
      fs.rmSync(proj, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('never writes through a file link', () => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-link-'));
    try {
      const victim = path.join(t, 'bashrc');
      fs.writeFileSync(victim, 'original');
      const link = path.join(t, 'desktop-home.png');
      if (!trySymlink(victim, link)) return; // no rights to make file links here
      expect(() => writeFileSafe(link, 'evil')).toThrow(/link/);
      expect(fs.readFileSync(victim, 'utf8')).toBe('original');
      writeFileSafe(path.join(t, 'new.txt'), 'ok');
      writeFileSafe(path.join(t, 'new.txt'), 'ok2');
      expect(fs.readFileSync(path.join(t, 'new.txt'), 'utf8')).toBe('ok2');
    } finally {
      fs.rmSync(t, { recursive: true, force: true });
    }
  });
});

describe('render refusals', () => {
  it('refuses a relative input.root before writing anything', async () => {
    const before = fs.existsSync(path.resolve('relative-root'));
    await expect(renderStoryboard(storyboard({ input: { root: 'relative-root', kind: 'project' } }))).rejects.toThrow(/input\.root/);
    expect(fs.existsSync(path.resolve('relative-root'))).toBe(before);
  });

  it('removes the output folder it created when rendering fails', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-home-'));
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-fail-'));
    try {
      for (const f of ['README.md', 'shot.png']) fs.copyFileSync(path.join(dir, f), path.join(proj, f));
      // Node is not a browser: Chrome "fails to start".
      await withEnv({ SHIPSHOW_HOME: home, SHIPSHOW_CHROME: process.execPath, SHIPSHOW_FFMPEG: process.execPath }, async () => {
        await expect(renderStoryboard(storyboard({ input: { root: proj, kind: 'project' } }), { workers: 1 })).rejects.toThrow();
      });
      expect(fs.readdirSync(path.join(proj, 'shipshow-output'))).toEqual([]);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
      fs.rmSync(proj, { recursive: true, force: true });
    }
  }, 60000);
});

describe('pdfInfo', () => {
  it('counts pages (not the page tree) and reads page sizes', () => {
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Pages /Kids [2 0 R 3 0 R] /Count 2 >> endobj\n'
      + '2 0 obj << /Type /Page /MediaBox [0 0 1080 1350] >> endobj\n3 0 obj <</Type/Page/MediaBox[0 0 1080 1350]>> endobj\n', 'latin1');
    expect(pdfInfo(pdf)).toEqual({ pages: 2, mediaBoxes: [[0, 0, 1080, 1350], [0, 0, 1080, 1350]] });
  });
});

const pngSize = (file: string) => {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

// Real render: runs only where Chrome and FFmpeg are available (SHIPSHOW_FFMPEG can point to one).
describe.skipIf(!findChrome() || !findFfmpeg())('render (integration)', () => {
  it('renders the LinkedIn carousel: slide PNGs and a PDF with one 1080×1350 page per slide', async () => {
    const out = path.join(dir, 'carousel-out');
    const sb = storyboard({
      content: { features: [{ text: 'Fast search', screenshot: 0 }, { text: 'Dark mode' }], techStack: ['TypeScript'] },
      outputs: { post: '4:5', reels: 1, image: false, carousel: true },
      sources: { ...storyboard().sources, 'content.techStack': 'README.md' },
    });
    const r = await renderStoryboard(sb, { outputDir: out, only: ['carousel'] });
    const slides = r.files.filter((f) => f.kind === 'carousel-slide');
    // cover, 2 features, tech, cta
    expect(slides.map((f) => path.relative(out, f.path).split(path.sep).join('/'))).toEqual(
      ['carousel/slide-01.png', 'carousel/slide-02.png', 'carousel/slide-03.png', 'carousel/slide-04.png', 'carousel/slide-05.png']);
    for (const s of slides) expect(pngSize(s.path)).toEqual({ w: 1080, h: 1350 });
    const pdf = r.files.find((f) => f.kind === 'carousel-pdf');
    expect(pdf && path.basename(pdf.path)).toBe('carousel-linkedin.pdf');
    const info = pdfInfo(fs.readFileSync(pdf!.path));
    expect(info.pages).toBe(5);
    expect(info.mediaBoxes).toHaveLength(5);
    for (const box of info.mediaBoxes) expect(box).toEqual([0, 0, 1080, 1350]);
    expect(pdf!.pages).toBe(5);
    expect(r.files.some((f) => f.kind === 'image' || f.kind === 'post')).toBe(false);
    expect(r.warnings.filter((w) => w.startsWith('Carousel'))).toEqual([]);
  }, 120000);

  it('renders no carousel unless the storyboard asks for one', async () => {
    const out = path.join(dir, 'no-carousel-out');
    const r = await renderStoryboard(storyboard(), { outputDir: out, only: ['carousel'] });
    expect(r.files.map((f) => f.kind)).toEqual(['storyboard']);
    expect(fs.existsSync(path.join(out, 'carousel'))).toBe(false);
  }, 60000);

  it('renders the image', async () => {
    const out = path.join(dir, 'render-out');
    const r = await renderStoryboard(storyboard(), { outputDir: out, only: ['image'] });
    const png = r.files.find((f) => f.kind === 'image');
    expect(png).toBeDefined();
    const buf = fs.readFileSync(png!.path);
    expect(buf.readUInt32BE(16)).toBe(1080);
    expect(buf.readUInt32BE(20)).toBe(1350);
    expect(fs.existsSync(path.join(out, 'storyboard.json'))).toBe(true);
  }, 120000);

  it('renders a release image and keeps the release in the saved storyboard', async () => {
    fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n\n## [1.2.0] - 2024-05-01\n- Fast search\n- Dark mode\n');
    const out = path.join(dir, 'render-release');
    const sb = storyboard({
      labels: { type: '1', purpose: 'update', industry: 'developer-tools', audience: 'developers' },
      release: { version: '1.2.0' },
      sources: { ...storyboard().sources, 'release.version': 'CHANGELOG.md#L3' },
    });
    const r = await renderStoryboard(sb, { outputDir: out, only: ['image'] });
    expect(r.files.find((f) => f.kind === 'image')).toBeDefined();
    const saved = JSON.parse(fs.readFileSync(path.join(out, 'storyboard.json'), 'utf8')) as Storyboard;
    expect(saved.release).toEqual({ version: '1.2.0' });
  }, 120000);
});
