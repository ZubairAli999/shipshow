// Real screenshots of the user's running app (docs/ARCHITECTURE.md §3, capture_screenshots; D19).
// Only apps on this computer (localhost). Only page visits: no clicks, no typing, no logins, and no
// requests that could change data (only GET, HEAD and OPTIONS go out). Requests to other hosts are
// blocked unless the user allowed them. Files go to <root>/shipshow-output/screenshots/ and nowhere else.
import fs from 'node:fs';
import path from 'node:path';
import type { HTTPRequest, HTTPResponse, Page } from 'puppeteer-core';
import { openBrowser } from './engine.js';
import { makeDirInside, writeFileSafe } from './safe-write.js';
import { findChrome } from './tools.js';

export type CaptureDevice = 'desktop' | 'mobile';

export interface CaptureOptions {
  /** Project folder (absolute). Screenshots are saved inside it, in shipshow-output/screenshots/. */
  root: string;
  /** Where the app runs, e.g. http://localhost:3000. Must be on this computer. */
  url: string;
  /** Pages to capture ("/", "/recipes"). Empty: the start page plus up to 5 links found on it. */
  paths?: string[];
  devices?: CaptureDevice[];
  /** Let the pages load files from the internet (fonts, CDN scripts). Only after the user agreed. */
  allowExternal?: boolean;
  onProgress?: (msg: string) => void;
}

export interface CapturedShot {
  /** Relative to root; use it in storyboard.project.screenshots. */
  path: string;
  url: string;
  device: CaptureDevice;
  width: number;
  height: number;
  status: number | null;
  title: string;
}

export interface CaptureResult {
  shots: CapturedShot[];
  skipped: { url: string; reason: string }[];
  blockedHosts: string[];
  outputDir: string;
}

export class CaptureError extends Error {}

export const MAX_PAGES = 6;
const DEVICES: Record<CaptureDevice, { width: number; height: number; deviceScaleFactor: number; isMobile: boolean; hasTouch: boolean }> = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const NAV_TIMEOUT = 20_000;
/** Longest wait for one browser call (screenshot, script, resize). */
const CALL_TIMEOUT = 15_000;
/** All pages and devices together. */
const CAPTURE_BUDGET = 4 * 60_000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Links that could change something even with a plain visit. */
const RISKY_LINK = /(log[-_]?out|sign[-_]?out|delete|remove|destroy|reset|unsubscribe|deactivate|drop|purge|clear)/i;
const FILE_LINK = /\.(pdf|zip|gz|tar|png|jpe?g|gif|webp|svg|mp4|mp3|csv|xlsx?|docx?|json|xml|txt)$/i;

/** True for a link that is never visited automatically (log out, delete…). */
export function isRiskyLink(pathAndQuery: string): boolean {
  return RISKY_LINK.test(pathAndQuery);
}

/** True for addresses on this computer. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0' || /^127(\.\d{1,3}){3}$/.test(h);
}

/** Checks the app address. Returns the normalised base URL. */
export function checkAppUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`); } catch { throw new CaptureError(`"${raw}" is not a valid address. Example: http://localhost:3000`); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new CaptureError('Only http:// and https:// addresses can be captured.');
  if (!isLocalHost(u.hostname)) {
    throw new CaptureError(`"${u.hostname}" is not on this computer. ShipShow only captures apps running locally (for example http://localhost:3000). Start the app on this computer first.`);
  }
  if (u.hostname === '0.0.0.0') u.hostname = '127.0.0.1';
  if (u.username || u.password) throw new CaptureError('Addresses with a user name or password are not allowed.');
  return u;
}

/** File name for a page: "desktop-home.png", "mobile-recipes-12.png". */
export function shotName(device: CaptureDevice, pagePath: string): string {
  const s = pagePath.replace(/[?#].*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return `${device}-${s || 'home'}.png`;
}

/** Same page: same origin, path (ignoring a trailing slash) and query. */
export function samePage(a: URL, b: URL): boolean {
  const p = (u: URL) => (u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname);
  return a.origin === b.origin && p(a) === p(b) && a.search === b.search;
}

function resolvePagePath(base: URL, p: string): URL {
  const target = new URL(p, base);
  if (target.origin !== base.origin) throw new CaptureError(`"${p}" points to another site; give paths like "/about".`);
  return target;
}

function parseUrl(u: string): URL | undefined {
  try { return new URL(u); } catch { return undefined; }
}

/** Rejects after `ms`; the late result of `p` is ignored. */
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  p.catch(() => undefined);
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

async function settle(page: Page): Promise<void> {
  await withTimeout(page.evaluate(async () => { await document.fonts.ready; }), 5000, 'Loading fonts').catch(() => undefined);
  await new Promise((r) => setTimeout(r, 700));
}

/**
 * Opens a page. Starts from about:blank, so a page that never loads can't be mistaken for the one
 * before it. `timedOut`: the page did not become idle in time (live reload keeps connections open).
 */
async function visit(page: Page, url: string): Promise<{ res: HTTPResponse | null; timedOut: boolean }> {
  await page.goto('about:blank', { timeout: CALL_TIMEOUT }).catch(() => undefined);
  try {
    return { res: await page.goto(url, { waitUntil: 'networkidle2', timeout: NAV_TIMEOUT }), timedOut: false };
  } catch (e) {
    if (/timeout/i.test((e as Error).message)) return { res: null, timedOut: true };
    throw e;
  }
}

/** Links on the page. A client-side redirect destroys the page's context: wait for it and try once more. */
async function readLinks(page: Page): Promise<string[]> {
  const read = () => withTimeout(
    page.evaluate(() => Array.from(document.querySelectorAll('a[href]'), (a) => (a as HTMLAnchorElement).href).slice(0, 500)),
    CALL_TIMEOUT, 'Reading links',
  );
  try {
    return await read();
  } catch {
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 5000 }).catch(() => undefined);
    return read().catch(() => []);
  }
}

/**
 * Runs in every page before its own scripts: no service workers (they could send requests the
 * interception never sees), and, unless allowed, no WebSockets to other hosts (DevTools request
 * interception does not cover WebSockets). WebSockets opened inside web workers are not covered.
 */
function guardScript(allowExternal: boolean): string {
  return `(() => {
  try {
    if (typeof ServiceWorkerContainer !== 'undefined') {
      Object.defineProperty(ServiceWorkerContainer.prototype, 'register', { configurable: true, value: function () {
        return Promise.reject(new DOMException('Service workers are off while ShipShow takes screenshots', 'SecurityError'));
      } });
    }
  } catch (e) {}
  if (${allowExternal ? 'true' : 'false'}) return;
  const Native = window.WebSocket;
  if (!Native) return;
  const local = (h) => { h = String(h).toLowerCase().replace(/^\\[|\\]$/g, ''); return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0' || /^127(\\.\\d{1,3}){3}$/.test(h); };
  const Guarded = function (url, protocols) {
    const u = new URL(url, location.href);
    if (!local(u.hostname)) {
      try { window.__shipshowBlocked && window.__shipshowBlocked(u.hostname); } catch (e) {}
      throw new DOMException('Blocked by ShipShow: ' + u.hostname + ' is not on this computer', 'SecurityError');
    }
    return protocols === undefined ? new Native(url) : new Native(url, protocols);
  };
  Guarded.prototype = Native.prototype;
  for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) Guarded[k] = Native[k];
  window.WebSocket = Guarded;
})();`;
}

export async function captureScreenshots(opts: CaptureOptions): Promise<CaptureResult> {
  const started = Date.now();
  const root = path.resolve(opts.root);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new CaptureError(`root is not a folder: ${opts.root}`);
  const base = checkAppUrl(opts.url);
  const devices = [...new Set(opts.devices?.length ? opts.devices : ['desktop' as const])];
  const chrome = findChrome();
  if (!chrome) throw new CaptureError('Chrome is not available yet. Run the ShipShow setup first (it asks before downloading).');

  // Refuses a shipshow-output or screenshots folder that is a link out of the project.
  let outDir: string;
  try { outDir = makeDirInside(root, 'shipshow-output/screenshots'); } catch (e) { throw new CaptureError((e as Error).message); }
  const log = opts.onProgress ?? (() => undefined);
  const blocked = new Set<string>();
  const skipped: CaptureResult['skipped'] = [];
  const shots: CapturedShot[] = [];
  const usedNames = new Set<string>();

  const session = await openBrowser(chrome, false, 1, {
    protocolTimeout: 30_000,
    // WebRTC could reach STUN servers on the internet; without a proxy this keeps it off the network.
    args: opts.allowExternal ? [] : ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
  });
  try {
    const browser = session.browsers[0]!;
    const page = await browser.newPage();
    page.on('dialog', (d) => { d.dismiss().catch(() => undefined); });
    await page.setBypassServiceWorker(true);
    await page.exposeFunction('__shipshowBlocked', (host: unknown) => { blocked.add(String(host).slice(0, 100)); });
    await page.evaluateOnNewDocument(guardScript(!!opts.allowExternal));
    await page.setRequestInterception(true);
    const allow = (r: HTTPRequest) => { r.continue().catch(() => undefined); };
    const deny = (r: HTTPRequest) => { r.abort().catch(() => undefined); };
    page.on('request', (r) => {
      // Never send anything but reads, from any part of the page: no form posts, no API writes.
      if (!SAFE_METHODS.has(r.method().toUpperCase())) { deny(r); return; }
      const u = r.url();
      if (u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank') { allow(r); return; }
      const parsed = parseUrl(u);
      if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) { deny(r); return; }
      if (isLocalHost(parsed.hostname) || opts.allowExternal) { allow(r); return; }
      blocked.add(parsed.hostname);
      deny(r);
    });

    // Which pages.
    let pages: URL[];
    if (opts.paths?.length) {
      pages = [];
      for (const p of opts.paths.slice(0, MAX_PAGES)) {
        try { pages.push(resolvePagePath(base, p)); } catch (e) { skipped.push({ url: p, reason: (e as Error).message }); }
      }
    } else {
      await withTimeout(page.setViewport(DEVICES.desktop), CALL_TIMEOUT, 'Resizing the page');
      log(`Opening ${base.href}`);
      const { res } = await visit(page, base.href).catch((e: Error) => { throw new CaptureError(`Could not open ${base.href}: ${e.message}. Is the app running?`); });
      if (res && res.status() >= 400) throw new CaptureError(`${base.href} answered with HTTP ${res.status()}. Is this the right address?`);
      const links = await readLinks(page);
      // The start page may redirect (/ → /en): capture where it landed, if that is still this app.
      const landed = parseUrl(page.url());
      if (!landed || landed.protocol === 'about:') throw new CaptureError(`${base.href} did not load within ${NAV_TIMEOUT / 1000} s. Is the app running?`);
      if (!isLocalHost(landed.hostname)) throw new CaptureError(`${base.href} redirected to ${landed.hostname}, which is not on this computer.`);
      landed.hash = '';
      const start = landed.origin === base.origin ? landed : base;
      const seen = new Set([start.pathname + start.search]);
      pages = [start];
      for (const l of links) {
        if (pages.length >= MAX_PAGES) break;
        const u = parseUrl(l);
        if (!u) continue;
        u.hash = '';
        const key = u.pathname + u.search;
        if (u.origin !== base.origin || seen.has(key) || isRiskyLink(key) || FILE_LINK.test(u.pathname)) continue;
        seen.add(key);
        pages.push(u);
      }
    }

    for (const device of devices) {
      try {
        await withTimeout(page.setViewport(DEVICES[device]), CALL_TIMEOUT, 'Resizing the page');
      } catch (e) {
        for (const target of pages) skipped.push({ url: target.href, reason: `${device}: ${(e as Error).message}` });
        continue;
      }
      for (const target of pages) {
        if (Date.now() - started > CAPTURE_BUDGET) {
          skipped.push({ url: target.href, reason: `not captured: the time limit (${CAPTURE_BUDGET / 60000} minutes for all pages) was reached` });
          continue;
        }
        log(`Capturing ${target.pathname} (${device})`);
        let res: HTTPResponse | null;
        let timedOut: boolean;
        try {
          ({ res, timedOut } = await visit(page, target.href));
        } catch (e) {
          skipped.push({ url: target.href, reason: `could not open: ${(e as Error).message}` });
          continue;
        }
        const status = res ? res.status() : null;
        if (status !== null && status >= 400) { skipped.push({ url: target.href, reason: `HTTP ${status}` }); continue; }
        const landed = parseUrl(page.url());
        if (!landed || landed.protocol === 'about:') { skipped.push({ url: target.href, reason: `did not load within ${NAV_TIMEOUT / 1000} s` }); continue; }
        if (!isLocalHost(landed.hostname)) { skipped.push({ url: target.href, reason: `redirected to ${landed.hostname}` }); continue; }
        if (!samePage(landed, target)) {
          skipped.push({
            url: target.href,
            reason: timedOut
              ? `did not finish loading within ${NAV_TIMEOUT / 1000} s`
              : `redirected to ${landed.pathname}${landed.search} (capture that path directly if it is wanted)`,
          });
          continue;
        }
        await settle(page);
        const stem = shotName(device, target.pathname + target.search);
        let name = stem;
        for (let n = 2; usedNames.has(name); n++) name = stem.replace(/\.png$/, `-${n}.png`);
        try {
          const png = await withTimeout(page.screenshot({ type: 'png' }), CALL_TIMEOUT, 'Screenshot');
          writeFileSafe(path.join(outDir, name), png);
        } catch (e) {
          skipped.push({ url: target.href, reason: `screenshot failed: ${(e as Error).message}` });
          continue;
        }
        usedNames.add(name);
        const v = DEVICES[device];
        shots.push({
          path: `shipshow-output/screenshots/${name}`,
          url: target.href,
          device,
          width: v.width * v.deviceScaleFactor,
          height: v.height * v.deviceScaleFactor,
          status,
          title: (await withTimeout(page.title(), 5000, 'Reading the title').catch(() => '')).slice(0, 80),
        });
      }
    }
  } finally {
    await session.close();
  }
  return { shots, skipped, blockedHosts: [...blocked].sort(), outputDir: path.join(root, 'shipshow-output', 'screenshots') };
}
