// A tiny static server on 127.0.0.1 for the renderer page. It serves the built page and only the
// image files the validated storyboard names (as /asset/<n>), nothing else from the disk.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
};

export interface PageServer { url: string; assetUrl(abs: string): string; close(): Promise<void> }

export async function startServer(webDir: string): Promise<PageServer> {
  const assets: string[] = [];
  const server = http.createServer((req, res) => {
    let pathname: string;
    try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    let file: string | undefined;
    const m = /^\/asset\/(\d+)$/.exec(pathname);
    if (m) file = assets[Number(m[1])];
    else {
      const candidate = path.resolve(webDir, `.${pathname === '/' ? '/index.html' : pathname}`);
      if (candidate.startsWith(path.resolve(webDir) + path.sep)) file = candidate;
    }
    let isFile = false;
    try { isFile = !!file && fs.statSync(file).isFile(); } catch { /* gone */ }
    if (!file || !isFile) { res.writeHead(404).end(); return; }
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    // A file can vanish or be locked between the check and the read: answer with an error, never crash.
    const stream = fs.createReadStream(file);
    stream.on('error', (e: NodeJS.ErrnoException) => {
      if (!res.headersSent) res.writeHead(e.code === 'ENOENT' ? 404 : 500).end();
      else res.destroy();
    });
    stream.on('open', () => {
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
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
