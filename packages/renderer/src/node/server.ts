// A tiny static server on 127.0.0.1 for the renderer page. It serves the built page and only the
// image files the validated storyboard names (as /asset/<n>), nothing else from the disk. With a
// mount it also serves one more folder (the downloaded voice component) under a prefix.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.wasm': 'application/wasm',
};

/**
 * One more folder served under `prefix` (e.g. "/voice/"), plus in-memory files (our own page and
 * shims). These responses are cross-origin isolated, so WebAssembly can use threads.
 */
export interface Mount { prefix: string; dir: string; files?: Record<string, string> }

export interface PageServer { url: string; assetUrl(abs: string): string; close(): Promise<void> }

const ISOLATED = {
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
};

function inside(dir: string, pathname: string): string | undefined {
  const candidate = path.resolve(dir, `.${pathname}`);
  return candidate.startsWith(path.resolve(dir) + path.sep) ? candidate : undefined;
}

export async function startServer(webDir: string, mount?: Mount): Promise<PageServer> {
  const assets: string[] = [];
  const server = http.createServer((req, res) => {
    let pathname: string;
    try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    let file: string | undefined;
    let headers: Record<string, string> = {};
    const m = /^\/asset\/(\d+)$/.exec(pathname);
    if (m) file = assets[Number(m[1])];
    else if (mount && pathname.startsWith(mount.prefix)) {
      headers = ISOLATED;
      const rel = pathname.slice(mount.prefix.length - 1);
      const body = mount.files?.[rel];
      if (body !== undefined) {
        res.writeHead(200, { 'content-type': TYPES[path.extname(rel).toLowerCase()] ?? 'text/plain', 'cache-control': 'no-store', ...headers }).end(body);
        return;
      }
      file = inside(mount.dir, rel);
    } else file = inside(webDir, pathname === '/' ? '/index.html' : pathname);
    let isFile = false;
    try { isFile = !!file && fs.statSync(file).isFile(); } catch { /* gone */ }
    if (!file || !isFile) { res.writeHead(404, headers).end(); return; }
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    // A file can vanish or be locked between the check and the read: answer with an error, never crash.
    const stream = fs.createReadStream(file);
    stream.on('error', (e: NodeJS.ErrnoException) => {
      if (!res.headersSent) res.writeHead(e.code === 'ENOENT' ? 404 : 500).end();
      else res.destroy();
    });
    stream.on('open', () => {
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', ...headers });
      stream.pipe(res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    url: `http://127.0.0.1:${port}`,
    assetUrl(abs: string) {
      let i = assets.indexOf(abs);
      if (i < 0) { assets.push(abs); i = assets.length - 1; }
      return `http://127.0.0.1:${port}/asset/${i}`;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
