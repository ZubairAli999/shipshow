import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { captureScreenshots, checkAppUrl, findChrome, isLocalHost, isRiskyLink, samePage, shotName } from '../src/node/index.js';

describe('app address', () => {
  it('accepts only this computer', () => {
    expect(isLocalHost('localhost')).toBe(true);
    expect(isLocalHost('app.localhost')).toBe(true);
    expect(isLocalHost('127.0.0.1')).toBe(true);
    expect(isLocalHost('[::1]')).toBe(true);
    expect(isLocalHost('example.com')).toBe(false);
    expect(isLocalHost('localhost.evil.com')).toBe(false);
    expect(isLocalHost('192.168.1.10')).toBe(false);
  });
  it('normalises and rejects addresses', () => {
    expect(checkAppUrl('localhost:3000').href).toBe('http://localhost:3000/');
    expect(checkAppUrl('http://0.0.0.0:8000').hostname).toBe('127.0.0.1');
    expect(() => checkAppUrl('https://example.com')).toThrow(/not on this computer/);
    expect(() => checkAppUrl('file:///etc/passwd')).toThrow();
    expect(() => checkAppUrl('http://user:pw@localhost:3000')).toThrow(/password/);
  });
  it('never follows links that log out or delete', () => {
    for (const l of ['/logout', '/log-out', '/log_out', '/users/sign_out', '/signout', '/account/delete?id=1', '/cache/clear']) expect(isRiskyLink(l), l).toBe(true);
    for (const l of ['/about', '/recipes/12', '/login', '/sign-up']) expect(isRiskyLink(l), l).toBe(false);
  });
  it('compares the landed page with the target', () => {
    const u = (s: string) => new URL(s);
    expect(samePage(u('http://localhost:3000/about/'), u('http://localhost:3000/about'))).toBe(true);
    expect(samePage(u('http://localhost:3000/'), u('http://localhost:3000'))).toBe(true);
    expect(samePage(u('http://localhost:3000/login'), u('http://localhost:3000/settings'))).toBe(false);
    expect(samePage(u('http://localhost:3000/a?x=1'), u('http://localhost:3000/a?x=2'))).toBe(false);
    expect(samePage(u('http://localhost:3001/a'), u('http://localhost:3000/a'))).toBe(false);
  });
  it('names files safely', () => {
    expect(shotName('desktop', '/')).toBe('desktop-home.png');
    expect(shotName('mobile', '/recipes/12?x=1')).toBe('mobile-recipes-12.png');
    expect(shotName('desktop', '/../../etc')).toBe('desktop-etc.png');
  });
});

// A tiny app: a home page linking to /about, /logout and /users/sign_out (must be skipped) and
// /missing (404), with one image from the internet (must be blocked). Its script tries a POST, a
// WebSocket to another host and a service worker: all must be stopped.
let server: http.Server;
let url = '';
let root = '';
const hits: string[] = [];
const SCRIPT = `<script>
fetch('/api/mutate', { method: 'POST', body: 'x' }).catch(() => {});
try { new WebSocket('ws://ws.example.net/live'); } catch (e) {}
if (navigator.serviceWorker) navigator.serviceWorker.register('/sw.js').catch(() => {});
</script>`;
beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-capture-'));
  server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    const page = (title: string, body: string) => `<!doctype html><title>${title}</title><body style="font:40px sans-serif;background:#123;color:#fff">${body}</body>`;
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html' }).end(page('Home', `<h1>Recipes</h1><a href="/about">About</a> <a href="/logout">Log out</a> <a href="/users/sign_out">Sign out</a> <a href="/missing">Missing</a> <a href="https://example.com/">Elsewhere</a><img src="https://example.com/x.png">${SCRIPT}`));
      return;
    }
    if (req.url === '/about') { res.writeHead(200, { 'content-type': 'text/html' }).end(page('About', '<h1>About</h1>')); return; }
    if (req.url === '/old') { res.writeHead(302, { location: '/about' }).end(); return; }
    if (req.url === '/sw.js') { res.writeHead(200, { 'content-type': 'text/javascript' }).end('self.addEventListener("fetch", () => {});'); return; }
    res.writeHead(404).end('not found');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const a = server.address();
  url = `http://localhost:${typeof a === 'object' && a ? a.port : 0}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(root, { recursive: true, force: true });
});

describe.skipIf(!findChrome())('capture (real Chrome)', () => {
  it('captures the start page and its safe links, desktop and mobile', async () => {
    const r = await captureScreenshots({ root, url, devices: ['desktop', 'mobile'] });
    const names = r.shots.map((s) => s.path).sort();
    expect(names).toEqual([
      'shipshow-output/screenshots/desktop-about.png', 'shipshow-output/screenshots/desktop-home.png',
      'shipshow-output/screenshots/mobile-about.png', 'shipshow-output/screenshots/mobile-home.png',
    ]);
    expect(hits).not.toContain('GET /logout');
    expect(hits).not.toContain('GET /users/sign_out');
    expect(hits).not.toContain('POST /api/mutate');
    expect(hits).not.toContain('GET /sw.js');
    expect(r.skipped.map((s) => s.reason)).toContain('HTTP 404');
    expect(r.blockedHosts).toContain('example.com');
    expect(r.blockedHosts).toContain('ws.example.net');
    const png = fs.readFileSync(path.join(root, 'shipshow-output/screenshots/mobile-home.png'));
    expect(png.readUInt32BE(16)).toBe(1170);
    expect(png.readUInt32BE(20)).toBe(2532);
    expect(r.shots.find((s) => s.path.endsWith('desktop-about.png'))?.title).toBe('About');
  }, 90000);

  it('captures only the given pages and refuses other sites', async () => {
    const r = await captureScreenshots({ root, url, paths: ['/about', 'https://example.com/'] });
    expect(r.shots.map((s) => s.path)).toEqual(['shipshow-output/screenshots/desktop-about.png']);
    expect(r.skipped[0]?.reason).toMatch(/another site/);
  }, 60000);

  it('skips a page that redirects instead of saving it under the wrong name', async () => {
    const r = await captureScreenshots({ root, url, paths: ['/old'] });
    expect(r.shots).toEqual([]);
    expect(r.skipped[0]?.reason).toMatch(/redirected to \/about/);
  }, 60000);

  it('never writes through links planted in the project', async () => {
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-capture-link-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-outside-'));
    try {
      // shipshow-output is a link to a folder outside the project: refused before anything is written.
      fs.symlinkSync(outside, path.join(proj, 'shipshow-output'), 'junction');
      await expect(captureScreenshots({ root: proj, url, paths: ['/about'] })).rejects.toThrow(/outside/);
      expect(fs.readdirSync(outside)).toEqual([]);
      fs.rmSync(path.join(proj, 'shipshow-output'), { recursive: true, force: true });
      // A screenshot file that is a link to another file: that shot is skipped, the file is untouched.
      const victim = path.join(outside, 'bashrc');
      fs.writeFileSync(victim, 'original');
      fs.mkdirSync(path.join(proj, 'shipshow-output', 'screenshots'), { recursive: true });
      let linked = true;
      try { fs.symlinkSync(victim, path.join(proj, 'shipshow-output', 'screenshots', 'desktop-about.png')); } catch { linked = false; }
      if (!linked) return; // no rights to make file links (Windows without developer mode)
      const r = await captureScreenshots({ root: proj, url, paths: ['/about'] });
      expect(r.shots).toEqual([]);
      expect(r.skipped[0]?.reason).toMatch(/link/);
      expect(fs.readFileSync(victim, 'utf8')).toBe('original');
    } finally {
      fs.rmSync(proj, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  }, 60000);

  it('explains when the app is not running', async () => {
    await expect(captureScreenshots({ root, url: 'http://localhost:1' })).rejects.toThrow(/Is the app running/);
  }, 60000);
});
