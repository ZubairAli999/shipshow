// Renders one composition: headless Chrome pages seek frames in parallel, FFmpeg encodes them.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { FPS, frameCount, type CompositionPlan } from '@shipshow/shared';
import type { PageServer } from './server.js';
import { assertWritableFile, writeFileSafe } from './safe-write.js';
import { chromeLaunchFailed, glArgs, sandboxArgs } from './tools.js';

/** What the page's load() returns. */
export interface PageInfo { notes: string[]; duration: number; width: number; height: number; gpu: string }

/**
 * A pool of Chrome processes. Screenshots of pages in one process run one at a time, so parallel
 * work needs separate processes (measured: 4 pages in one process are no faster than 1).
 */
export interface BrowserSession { browsers: Browser[]; software: boolean; close(): Promise<void> }

export interface LaunchExtras {
  /** Longest wait for one DevTools call (puppeteer's default is 180 s). */
  protocolTimeout?: number;
  args?: string[];
}

export async function openBrowser(chrome: string, software = false, count = 1, extras: LaunchExtras = {}): Promise<BrowserSession> {
  const launch = () => puppeteer.launch({
    executablePath: chrome,
    headless: true,
    ...(extras.protocolTimeout ? { protocolTimeout: extras.protocolTimeout } : {}),
    args: [...glArgs(software), ...sandboxArgs(), '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
      '--disable-features=Translate,MediaRouter,OptimizationHints', '--force-color-profile=srgb', ...(extras.args ?? [])],
  });
  const results = await Promise.allSettled(Array.from({ length: Math.max(1, count) }, launch));
  const browsers = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  const close = async () => { await Promise.allSettled(browsers.map((b) => b.close())); };
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) {
    // Never leave started Chrome processes behind.
    await close();
    // One more single try tells a broken browser apart from a busy computer.
    const probe = await launch().catch(() => undefined);
    if (probe) {
      await probe.close().catch(() => undefined);
      throw new Error(`Chrome could not start ${count} copies at once: ${(failed.reason as Error)?.message ?? String(failed.reason)}`);
    }
    throw new Error(chromeLaunchFailed(chrome, failed.reason));
  }
  return { browsers, software, close };
}

/** A new page that can reach only the local server (rendering never uses the network). Collects page errors. */
export async function newLocalPage(session: BrowserSession, server: PageServer, index = 0): Promise<{ page: Page; errors: string[] }> {
  const browser = session.browsers[index % session.browsers.length]!;
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e instanceof Error ? e.message : String(e)));
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(server.url) || u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank') void r.continue();
    else void r.abort();
  });
  return { page, errors };
}

async function openPage(session: BrowserSession, server: PageServer, payload: unknown, plan: CompositionPlan, index = 0): Promise<{ page: Page; info: PageInfo }> {
  const { page, errors } = await newLocalPage(session, server, index);
  await page.setViewport({ width: plan.framing.width, height: plan.framing.height, deviceScaleFactor: 1 });
  await page.goto(`${server.url}/index.html`, { waitUntil: 'load' });
  try {
    const info = await page.evaluate(async (p) => window.shipshow.load(p as never), payload) as PageInfo;
    return { page, info };
  } catch (e) {
    await page.close();
    throw new Error(`The renderer page failed to load: ${(e as Error).message}${errors.length ? ` (${errors.join('; ')})` : ''}`);
  }
}

function runFfmpeg(ffmpeg: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    p.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg failed (${code}): ${err.slice(-800)}`))));
  });
}

export interface RenderJob {
  session: BrowserSession;
  server: PageServer;
  ffmpeg: string;
  plan: CompositionPlan;
  payload: unknown;
  outFile: string;
  audioWav?: string;
  workers: number;
  onProgress?: (done: number, total: number) => void;
}

/** Renders the hero frame of a composition to PNG bytes (nothing is written). */
export async function stillPng(job: Pick<RenderJob, 'session' | 'server' | 'plan' | 'payload'>): Promise<{ png: Uint8Array; info: PageInfo }> {
  const { page, info } = await openPage(job.session, job.server, job.payload, job.plan);
  try {
    await page.evaluate((t) => window.shipshow.seek(t), job.plan.heroTime);
    return { png: await page.screenshot({ type: 'png' }), info };
  } finally {
    await page.close();
  }
}

export async function renderStill(job: Omit<RenderJob, 'ffmpeg' | 'workers' | 'audioWav'>): Promise<PageInfo> {
  const { png, info } = await stillPng(job);
  writeFileSafe(job.outFile, png);
  job.onProgress?.(1, 1);
  return info;
}

export async function renderVideo(job: RenderJob): Promise<PageInfo> {
  const total = frameCount(job.plan);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-frames-'));
  let done = 0;
  let info: PageInfo | undefined;
  try {
    const workers = Math.max(1, Math.min(job.workers, job.session.browsers.length, Math.ceil(total / 60)));
    const chunk = Math.ceil(total / workers);
    await Promise.all(Array.from({ length: workers }, async (_, w) => {
      const { page, info: i } = await openPage(job.session, job.server, job.payload, job.plan, w);
      info ??= i;
      const timing = { seek: 0, shot: 0, n: 0 };
      try {
        for (let f = w * chunk; f < Math.min(total, (w + 1) * chunk); f++) {
          const t0 = performance.now();
          await page.evaluate((t) => window.shipshow.seek(t), f / FPS);
          const t1 = performance.now();
          await page.screenshot({ path: path.join(tmp, `f${String(f).padStart(5, '0')}.jpg`) as `${string}.jpeg`, type: 'jpeg', quality: 93, optimizeForSpeed: true, captureBeyondViewport: false });
          timing.seek += t1 - t0;
          timing.shot += performance.now() - t1;
          timing.n++;
          done++;
          if (done % 15 === 0 || done === total) job.onProgress?.(done, total);
        }
      } finally {
        await page.close();
        if (process.env.SHIPSHOW_PROFILE) process.stderr.write(`\n[worker ${w}] ${timing.n} frames: seek ${(timing.seek / timing.n).toFixed(0)} ms, screenshot ${(timing.shot / timing.n).toFixed(0)} ms per frame\n`);
      }
    }));
    const args = ['-framerate', String(FPS), '-i', path.join(tmp, 'f%05d.jpg')];
    if (job.audioWav) args.push('-i', job.audioWav);
    args.push('-map', '0:v');
    if (job.audioWav) args.push('-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-shortest');
    args.push('-c:v', 'libx264', '-profile:v', 'high', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', job.outFile);
    assertWritableFile(job.outFile); // FFmpeg -y would write through a link
    await runFfmpeg(job.ffmpeg, args);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return info!;
}
