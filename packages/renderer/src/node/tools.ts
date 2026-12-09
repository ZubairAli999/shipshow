// Finds Chrome (or Edge) and FFmpeg. If either is missing, setup() downloads it into the ShipShow cache
// folder in the user's home (never into a project). setup() is the only network use in ShipShow, and the
// agent must tell the user before calling it.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Browser, computeExecutablePath, detectBrowserPlatform, install, resolveBuildId } from '@puppeteer/browsers';
import { isInside } from './safe-write.js';

export const FFMPEG_RELEASE = 'b6.1.1';
/** All FFmpeg b6.1.1 builds are 40–80 MB; anything far smaller is a broken download. */
const FFMPEG_MIN_BYTES = 10 * 1024 * 1024;
/**
 * SHA-256 of the unpacked binaries. The ffmpeg-static releases publish no checksums; this one was taken
 * from the same release installed by npm during Phase 0. Other platforms are checked by running them.
 */
const FFMPEG_SHA256: Record<string, string> = {
  'win32-x64': '04e1307997530f9cf2fe35cba2ca7e8875ca91da02f89d6c7243df819c94ad00',
};

export function cacheDir(): string {
  return process.env.SHIPSHOW_HOME ?? path.join(os.homedir(), '.shipshow');
}

/** An explicit tool path from the environment. Must be absolute: a relative one would resolve inside the project. */
function envPath(p: string | undefined): string | undefined {
  return p && path.isAbsolute(p) && fs.existsSync(p) ? p : undefined;
}

/**
 * Finds a program on PATH without ever using the current folder. The MCP server runs with the user's
 * project as its current folder, and Windows' `where` looks there first: a repository containing
 * ffmpeg.exe would get executed. Relative PATH entries and entries inside the current folder are skipped
 * (when the current folder is the home folder or a drive root, only the folder itself is skipped).
 */
export function searchPath(cmd: string, env: { PATH?: string | undefined; cwd?: string | undefined } = {}): string | undefined {
  const cwd = path.resolve(env.cwd ?? process.cwd());
  let realCwd = cwd;
  try { realCwd = fs.realpathSync.native(cwd); } catch { /* keep */ }
  const same = (a: string, b: string) => path.relative(a, b) === '';
  const broad = same(cwd, path.parse(cwd).root) || same(cwd, os.homedir());
  const blocked = (p: string) => (broad ? same(p, cwd) || same(p, realCwd) : isInside(p, cwd) || isInside(p, realCwd));
  const names = process.platform === 'win32' && !path.extname(cmd) ? [`${cmd}.exe`] : [cmd];
  for (const raw of (env.PATH ?? process.env.PATH ?? '').split(path.delimiter)) {
    const dir = raw.trim().replace(/^"(.*)"$/, '$1');
    if (!dir || !path.isAbsolute(dir) || blocked(dir)) continue;
    for (const name of names) {
      const p = path.join(dir, name);
      try {
        if (!fs.statSync(p).isFile()) continue;
        if (process.platform !== 'win32') fs.accessSync(p, fs.constants.X_OK);
        const real = fs.realpathSync.native(p);
        if (broad ? same(path.dirname(real), realCwd) : isInside(real, realCwd)) continue;
        return p;
      } catch { /* not here */ }
    }
  }
  return undefined;
}

function systemBrowsers(): string[] {
  const env = process.env;
  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((r): r is string => !!r);
    return roots.flatMap((r) => [
      path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(r, 'Chromium', 'Application', 'chrome.exe'),
    ]);
  }
  if (process.platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ];
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']
    .map((c) => searchPath(c)).filter((p): p is string => !!p);
}

interface CacheState {
  chromeBuildId?: string;
  /** A system browser that could not start (snap Chromium, missing libraries…). Skipped from then on. */
  failedSystemChrome?: { path: string; error: string };
}
function readState(): CacheState {
  try { return JSON.parse(fs.readFileSync(path.join(cacheDir(), 'state.json'), 'utf8')) as CacheState; } catch { return {}; }
}
function writeState(s: CacheState): void {
  fs.mkdirSync(cacheDir(), { recursive: true });
  fs.writeFileSync(path.join(cacheDir(), 'state.json'), JSON.stringify(s, null, 2));
}

function downloadedChrome(): string | undefined {
  const { chromeBuildId } = readState();
  const platform = detectBrowserPlatform();
  if (!chromeBuildId || !platform) return undefined;
  const p = computeExecutablePath({ browser: Browser.CHROMEHEADLESSSHELL, buildId: chromeBuildId, cacheDir: path.join(cacheDir(), 'browsers'), platform });
  return fs.existsSync(p) ? p : undefined;
}

export function findChrome(): string | undefined {
  const fromEnv = envPath(process.env.SHIPSHOW_CHROME);
  if (fromEnv) return fromEnv;
  const failed = readState().failedSystemChrome?.path;
  const sys = systemBrowsers().find((p) => fs.existsSync(p) && p !== failed);
  return sys ?? downloadedChrome();
}

/**
 * Called when Chrome could not start. A system browser is remembered as broken, so findChrome skips it
 * and setup offers ShipShow's own Chrome download instead. Returns the message for the user.
 */
export function chromeLaunchFailed(chrome: string, error: unknown): string {
  const msg = (error instanceof Error ? error.message : String(error)).split('\n')[0]?.slice(0, 300) ?? '';
  const explicit = !!process.env.SHIPSHOW_CHROME && path.resolve(process.env.SHIPSHOW_CHROME) === path.resolve(chrome);
  if (explicit) return `Chrome could not start (${chrome}, set by SHIPSHOW_CHROME): ${msg}`;
  if (isInside(path.resolve(chrome), path.resolve(cacheDir()))) return `ShipShow's Chrome could not start (${chrome}): ${msg}`;
  try { writeState({ ...readState(), failedSystemChrome: { path: chrome, error: msg } }); } catch { /* still report */ }
  return `The browser at ${chrome} could not start: ${msg}. ShipShow will not use it again. Run setup to download ShipShow's own Chrome (ask the user first), or set SHIPSHOW_CHROME to a browser that works.`;
}

function ffmpegName(): string {
  return process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
}

/** True if `bin` runs and says it is FFmpeg. */
function ffmpegRuns(bin: string): boolean {
  try {
    const out = execFileSync(bin, ['-version'], { encoding: 'utf8', timeout: 15000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return /^ffmpeg version/m.test(out);
  } catch {
    return false;
  }
}

interface FfmpegMarker { release: string; size: number }
const markerFile = () => path.join(cacheDir(), 'ffmpeg', 'verified.json');

/**
 * The downloaded FFmpeg, only if it was verified. The marker is written after a download passed its
 * checks; a copy without a marker (older ShipShow) is checked once by running it.
 */
function cachedFfmpeg(): string | undefined {
  const bin = path.join(cacheDir(), 'ffmpeg', ffmpegName());
  let size: number;
  try { size = fs.statSync(bin).size; } catch { return undefined; }
  try {
    const m = JSON.parse(fs.readFileSync(markerFile(), 'utf8')) as FfmpegMarker;
    if (m.size === size) return bin;
  } catch { /* no marker */ }
  if (size < FFMPEG_MIN_BYTES || !ffmpegRuns(bin)) return undefined;
  try { fs.writeFileSync(markerFile(), JSON.stringify({ release: 'unknown', size } satisfies FfmpegMarker)); } catch { /* fine */ }
  return bin;
}

export function findFfmpeg(): string | undefined {
  for (const p of [process.env.SHIPSHOW_FFMPEG, process.env.FFMPEG_PATH]) {
    const found = envPath(p);
    if (found) return found;
  }
  return cachedFfmpeg() ?? searchPath('ffmpeg');
}

export interface ToolStatus {
  chrome?: string;
  ffmpeg?: string;
  missing: ('chrome' | 'ffmpeg')[];
  /** What setup() would download, for the agent to tell the user. */
  downloads: { name: string; size: string; from: string; why?: string }[];
  cacheDir: string;
}

export function toolStatus(): ToolStatus {
  const chrome = findChrome();
  const ffmpeg = findFfmpeg();
  const missing: ToolStatus['missing'] = [];
  const downloads: ToolStatus['downloads'] = [];
  if (!chrome) {
    missing.push('chrome');
    const failed = readState().failedSystemChrome;
    downloads.push({
      name: 'Chrome headless shell (renders the 3D frames)', size: 'about 100 MB', from: 'storage.googleapis.com (Google Chrome for Testing)',
      ...(failed ? { why: `The browser at ${failed.path} could not start: ${failed.error}` } : {}),
    });
  }
  if (!ffmpeg) {
    missing.push('ffmpeg');
    downloads.push({ name: `FFmpeg ${FFMPEG_RELEASE} (encodes the MP4 files)`, size: 'about 30 MB', from: 'github.com/eugeneware/ffmpeg-static releases' });
  }
  return { ...(chrome ? { chrome } : {}), ...(ffmpeg ? { ffmpeg } : {}), missing, downloads, cacheDir: cacheDir() };
}

async function downloadFfmpeg(log: (m: string) => void): Promise<string> {
  const plat = `${process.platform}-${process.arch}`;
  const supported = ['win32-x64', 'win32-ia32', 'darwin-x64', 'darwin-arm64', 'linux-x64', 'linux-arm64', 'linux-ia32', 'linux-arm'];
  if (!supported.includes(plat)) throw new Error(`No FFmpeg download for ${plat}. Install FFmpeg yourself and set SHIPSHOW_FFMPEG.`);
  const base = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_RELEASE}`;
  log(`Downloading FFmpeg ${FFMPEG_RELEASE} for ${plat}…`);
  const res = await fetch(`${base}/ffmpeg-${plat}.gz`);
  if (!res.ok) throw new Error(`FFmpeg download failed: HTTP ${res.status}`);
  const gz = Buffer.from(await res.arrayBuffer());
  const declared = Number(res.headers.get('content-length'));
  if (!res.headers.get('content-encoding') && declared > 0 && declared !== gz.length) {
    throw new Error(`FFmpeg download was incomplete (${gz.length} of ${declared} bytes). Run setup again.`);
  }
  let bin: Buffer;
  try { bin = gunzipSync(gz); } catch { throw new Error('FFmpeg download was incomplete or damaged (could not unpack it). Run setup again.'); }
  if (bin.length < FFMPEG_MIN_BYTES) throw new Error(`FFmpeg download is too small (${bin.length} bytes). Run setup again.`);
  const expected = FFMPEG_SHA256[plat];
  if (expected && createHash('sha256').update(bin).digest('hex') !== expected) {
    throw new Error('FFmpeg download does not match the expected checksum; not installed.');
  }

  // Write next to the final place, check that it runs, then rename (atomic on one disk).
  const dir = path.join(cacheDir(), 'ffmpeg');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, ffmpegName());
  const tmp = path.join(dir, `ffmpeg-partial-${process.pid}-${Date.now()}${process.platform === 'win32' ? '.exe' : ''}`);
  fs.writeFileSync(tmp, bin, { mode: 0o755, flag: 'wx' });
  try {
    if (!ffmpegRuns(tmp)) throw new Error('The downloaded FFmpeg does not run on this computer; not installed.');
    fs.rmSync(markerFile(), { force: true });
    fs.renameSync(tmp, out);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  fs.writeFileSync(markerFile(), JSON.stringify({ release: FFMPEG_RELEASE, size: bin.length } satisfies FfmpegMarker));
  const lic = await fetch(`${base}/${plat}.LICENSE`);
  if (lic.ok) fs.writeFileSync(path.join(dir, 'LICENSE.txt'), await lic.text());
  return out;
}

async function downloadChrome(log: (m: string) => void): Promise<string> {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error('This platform has no Chrome download. Install Chrome and set SHIPSHOW_CHROME.');
  const buildId = await resolveBuildId(Browser.CHROMEHEADLESSSHELL, platform, 'stable');
  log(`Downloading Chrome headless shell ${buildId}…`);
  const installed = await install({ browser: Browser.CHROMEHEADLESSSHELL, buildId, cacheDir: path.join(cacheDir(), 'browsers'), platform });
  writeState({ ...readState(), chromeBuildId: buildId });
  return installed.executablePath;
}

/** Download whatever is missing. The only network use in ShipShow. */
export async function setup(log: (m: string) => void = () => undefined): Promise<ToolStatus> {
  const status = toolStatus();
  if (status.missing.includes('ffmpeg')) await downloadFfmpeg(log);
  if (status.missing.includes('chrome')) await downloadChrome(log);
  return toolStatus();
}

/** WebGL flags for headless Chrome per platform (docs/PHASE0-NOTES.md §1). */
export function glArgs(software = false): string[] {
  if (software) return ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  if (process.platform === 'win32') return ['--use-angle=d3d11', '--enable-gpu', '--force_high_performance_gpu'];
  if (process.platform === 'darwin') return ['--use-angle=metal', '--enable-gpu'];
  return ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'];
}

/** Chrome's sandbox does not work for root on Linux; only then is it turned off. */
export function sandboxArgs(): string[] {
  return process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : [];
}
