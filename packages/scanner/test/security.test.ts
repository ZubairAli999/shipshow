import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDenyList, createSafeFs, gitFacts, redactSecrets, resolveInside, scanProject } from '../src/index.js';
import { escapesRoot } from '../src/safe-fs.js';

const tmpDirs: string[] = [];
function tmp(prefix: string): string {
  const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  tmpDirs.push(d);
  return d;
}
function put(root: string, rel: string, content: string | Buffer) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}
function png(): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(100, 16);
  b.writeUInt32BE(50, 20);
  return b;
}
function hasGit(): boolean {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}
function trySymlink(target: string, link: string, type?: 'dir' | 'junction'): boolean {
  try { fs.symlinkSync(target, link, type); return true; } catch { return false; }
}

afterAll(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

describe('deny list: .gitignore semantics', () => {
  it('"**/" matches at the root and at any depth', () => {
    const deny = createDenyList('**/api-token.json\n');
    for (const p of ['api-token.json', 'a/api-token.json', 'a/b/c/api-token.json']) expect(deny.isDenied(p)).toBe(true);
    expect(deny.isDenied('a/b/other.json')).toBe(false);
  });

  it('"/**" denies everything below and "a/**/b" matches any middle', () => {
    const deny = createDenyList('config/private/**\nsrc/**/tokens.txt\n');
    expect(deny.isDenied('config/private/x/y.png')).toBe(true);
    expect(deny.isDenied('src/tokens.txt')).toBe(true);
    expect(deny.isDenied('src/a/b/c/tokens.txt')).toBe(true);
    expect(deny.isDenied('lib/tokens.txt')).toBe(false); // name "tokens.txt" alone is not a built-in name
  });

  it('"*" stays inside one folder', () => {
    const deny = createDenyList('config/*.secret.json\n');
    expect(deny.isDenied('config/app.secret.json')).toBe(true);
    expect(deny.isDenied('config/sub/app.secret.json')).toBe(false);
  });

  it('a pattern with a slash denies everything under it', () => {
    const deny = createDenyList('/keys/private/\napp/tokens/\n');
    expect(deny.isDenied('keys/private')).toBe(true);
    expect(deny.isDenied('keys/private/shot.png')).toBe(true);
    expect(deny.isDenied('keys/private/a/b/shot.png')).toBe(true);
    expect(deny.isDenied('app/tokens/shot.png')).toBe(true);
    expect(deny.isDenied('app/tokens-list/shot.png')).toBe(false);
    expect(deny.isDenied('other/app/tokens/shot.png')).toBe(false);
  });

  it.each(['client_secret_123.apps.googleusercontent.com.json', 'AuthKey_ABC.p8', '.yarnrc.yml', 'token.json', 'auth.json', 'sub/dir/token.json'])(
    'denies the built-in name %s', (p) => expect(createDenyList().isDenied(p)).toBe(true),
  );
});

describe('redactSecrets', () => {
  const cases: [string, string, string][] = [
    ['docker-compose', 'services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: hunter2\n      - MYSQL_ROOT_PASSWORD=hunter3\n', 'image: postgres:16'],
    ['hardhat', 'module.exports = {\n  networks: { sepolia: { url: "https://eth.example/v3/x", accounts: ["0x' + 'ab12'.repeat(16) + '"] } },\n  etherscan: { apiKey: "hunter2" },\n};', 'networks'],
    ['gradle', 'signingConfigs {\n  release {\n    storePassword "hunter2"\n    keyPassword = \'hunter3\'\n    keyAlias "upload"\n  }\n}', 'keyAlias "upload"'],
    ['arduino', '#include <WiFi.h>\nconst char* ssid = "hunter2";\nconst char* password = "hunter3";\n#define WIFI_PASS "hunter4"\n', '#include <WiFi.h>'],
    ['terraform', 'resource "aws_db_instance" "db" {\n  engine = "postgres"\n  password = "hunter2"\n}\n', 'engine = "postgres"'],
    ['serverless', 'provider:\n  name: aws\n  environment:\n    API_KEY: hunter2\n    DB_URL: postgres://admin:hunter3@db.example.com/app\n', 'name: aws'],
    ['wrangler', 'name = "worker"\n[vars]\nSECRET_TOKEN = "hunter2"\nDATABASE = "mysql://root:hunter3@localhost/db"\n', 'name = "worker"'],
    ['platformio', '[env:esp32]\nboard = esp32dev\nupload_flags = --auth=hunter2\nbuild_flags = -DWIFI_PASSWORD=\\"hunter3\\"\n', 'board = esp32dev'],
    ['app.json', '{\n  "expo": {\n    "name": "pillpal",\n    "extra": { "apiKey": "hunter2" },\n    "android": { "config": { "googleMaps": { "apiKey": "hunter3" } } }\n  }\n}', '"name": "pillpal"'],
    ['yaml block', 'credentials:\n  user: hunter2\n  pass: hunter3\nname: app\n', 'name: app'],
    ['pem', 'key: |\n  -----BEGIN RSA PRIVATE KEY-----\n  hunter2\n  -----END RSA PRIVATE KEY-----\nname: app\n', 'name: app'],
    ['tokens', 'ci:\n  github: ghp_' + 'a1B2'.repeat(9) + '\n  aws: AKIAABCDEFGHIJKLMNOP\n  blob: ' + 'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MEFCQ0RFRkdISUpL' + '\n', 'ci:'],
  ];
  it.each(cases)('%s: removes secret values and keeps structure', (_name, input, kept) => {
    const out = redactSecrets(input);
    expect(out).not.toMatch(/hunter\d/);
    expect(out).not.toMatch(/ab12ab12|ghp_a1B2|AKIAABCD|Zm9vYmFy/);
    expect(out).toContain(kept);
    expect(out).toContain('[redacted]');
    expect(out.split('\n')).toHaveLength(input.split('\n').length);
  });

  it('leaves ordinary manifests alone', () => {
    const toml = '[package]\nname = "fastgrep"\nversion = "1.2.0"\nauthors = ["Me <me@example.com>"]\n\n[dependencies]\nregex = "1"\n';
    expect(redactSecrets(toml)).toBe(toml);
    const docker = 'FROM node:20\nWORKDIR /app\nCOPY . .\nRUN npm ci\nCMD ["node", "server.js"]\n';
    expect(redactSecrets(docker)).toBe(docker);
  });
});

describe('scanProject: manifests', () => {
  let dir: string;
  beforeAll(() => {
    dir = tmp('shipshow-redact-');
    put(dir, 'docker-compose.yml', 'services:\n  db:\n    image: postgres\n    environment:\n      POSTGRES_PASSWORD: hunter2\n');
    put(dir, 'web/package.json', '﻿{"name":"web","version":"1.0.0","repository":"git+https://tok:hunter3@github.com/me/web.git"}');
    put(dir, 'api/package.json', '{"name":"api", "repository":"git+https://tok:hunter4@github.com/me/api.git", "password": "hunter5",}');
  });

  it('redacts secrets in manifest text', () => {
    const m = scanProject(dir).manifests.find((x) => x.path === 'docker-compose.yml');
    expect(m?.text).toContain('image: postgres');
    expect(m?.text).not.toContain('hunter2');
  });

  it('parses package.json with a BOM', () => {
    const m = scanProject(dir).manifests.find((x) => x.path === 'web/package.json');
    expect(m?.summary).toMatchObject({ name: 'web', repository: 'https://github.com/me/web' });
  });

  it('still redacts a package.json that does not parse', () => {
    const m = scanProject(dir).manifests.find((x) => x.path === 'api/package.json');
    expect(m?.text).toContain('"name":"api"');
    expect(m?.text).not.toMatch(/hunter[45]/);
  });
});

describe('safe file access', () => {
  let dir: string;
  beforeAll(() => {
    dir = tmp('shipshow-safefs-');
    put(dir, '..notes.md', 'dot dot notes');
    put(dir, 'credentials-backup/shot.png', png());
    put(dir, '.env', 'SECRET=1');
    put(dir, 'ok.md', 'fine');
  });

  it('accepts a root file whose name starts with ".."', () => {
    expect(resolveInside(dir, '..notes.md')).toBe(path.join(dir, '..notes.md'));
    expect(createSafeFs(dir, createDenyList()).readText('..notes.md')).toBe('dot dot notes');
    expect(resolveInside(dir, '../x')).toBeNull();
  });

  it('refuses existing files outside the root, with / or \\ separators', () => {
    const outside = tmp('shipshow-outside-');
    put(outside, 'secret.png', png());
    const rel = path.relative(dir, path.join(outside, 'secret.png'));
    expect(resolveInside(dir, rel)).toBeNull();
    expect(resolveInside(dir, rel.split(path.sep).join('/'))).toBeNull();
    expect(resolveInside(dir, rel.split(path.sep).join('\\'))).toBeNull();
    expect(escapesRoot('..\\x.png')).toBe(true);
    expect(escapesRoot('../x.png')).toBe(true);
    expect(escapesRoot('..x.png')).toBe(false);
  });

  it('checks the deny list on the real path: links to private files', (ctx) => {
    if (!trySymlink(path.join(dir, '.env'), path.join(dir, 'innocent.md'))) ctx.skip();
    const sfs = createSafeFs(dir, createDenyList());
    expect(resolveInside(dir, 'innocent.md', createDenyList())).toBeNull();
    expect(sfs.readText('innocent.md')).toBeNull();
  });

  it('checks the deny list on the real path: links to private folders', (ctx) => {
    if (!trySymlink(path.join(dir, 'credentials-backup'), path.join(dir, 'pics'), process.platform === 'win32' ? 'junction' : 'dir')) ctx.skip();
    expect(createSafeFs(dir, createDenyList()).readHead('pics/shot.png', 16)).toBeNull();
  });

  it('checks the deny list on the real path: Windows 8.3 short names', (ctx) => {
    if (process.platform !== 'win32') ctx.skip();
    let short = '';
    try {
      short = execFileSync('cmd', ['/d', '/c', `for %I in ("${path.join(dir, 'credentials-backup')}") do @echo %~snxI`], { encoding: 'utf8' }).trim();
    } catch { /* no cmd */ }
    if (!short || short.toLowerCase() === 'credentials-backup') ctx.skip(); // 8.3 names are off on this drive
    expect(createDenyList().isDenied(`${short}/shot.png`)).toBe(false); // the name alone passes…
    expect(createSafeFs(dir, createDenyList()).readHead(`${short}/shot.png`, 16)).toBeNull(); // …the real path doesn't
  });

  it('returns null instead of throwing when a file can not be read', () => {
    const sfs = createSafeFs(dir, createDenyList());
    const spyRead = vi.spyOn(fs, 'readFileSync').mockImplementation(() => { throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); });
    const spyOpen = vi.spyOn(fs, 'openSync').mockImplementation(() => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); });
    try {
      expect(sfs.readText('ok.md')).toBeNull();
      expect(sfs.readHead('ok.md', 4)).toBeNull();
    } finally {
      spyRead.mockRestore();
      spyOpen.mockRestore();
    }
    expect(sfs.readText('ok.md')).toBe('fine');
  });
});

describe('scanProject: input image', () => {
  let home: string;
  beforeAll(() => {
    home = tmp('shipshow-home-');
    put(home, '.aws/config', '[default]\naws_secret_access_key=x');
    put(home, '.ssh/known_hosts', 'host');
    put(home, '.ssh/shot.png', png());
    put(home, 'Downloads/notes.txt', 'not an image');
    put(home, 'Downloads/shot.png', png());
  });

  it.each(['.aws/config', '.ssh/known_hosts', '.ssh/shot.png', 'Downloads/notes.txt'])('refuses %s without opening it', (rel) => {
    const opened: string[] = [];
    expect(() => scanProject(undefined, { image: path.join(home, rel), onRead: (r) => opened.push(r) })).toThrow(/not allowed/);
    expect(opened).toEqual([]);
  });

  it('accepts a normal image', () => {
    expect(scanProject(undefined, { image: path.join(home, 'Downloads/shot.png') }).inputImage).toMatchObject({ width: 100, height: 50 });
  });

  it('finds an image inside a project reached through a link or junction', (ctx) => {
    const proj = tmp('shipshow-proj-');
    put(proj, 'README.md', '# P');
    put(proj, 'docs/shot.png', png());
    const link = path.join(tmp('shipshow-link-'), 'proj');
    if (!trySymlink(proj, link, process.platform === 'win32' ? 'junction' : 'dir')) ctx.skip();
    const r = scanProject(link, { image: path.join(link, 'docs/shot.png') });
    expect(r.inputImage).toMatchObject({ path: 'docs/shot.png', width: 100 });
    expect(r.notes.join()).not.toMatch(/outside/);
  });
});

describe('git facts', () => {
  it('gives no facts for a folder inside a larger repository', (ctx) => {
    if (!hasGit()) ctx.skip();
    const parent = tmp('shipshow-parent-');
    const g = (...a: string[]) => execFileSync('git', ['-C', parent, ...a], { stdio: 'ignore' });
    g('init', '-q');
    g('remote', 'add', 'origin', 'https://github.com/someone/dotfiles.git');
    g('-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
    put(parent, 'code/app/README.md', '# App');
    const facts = gitFacts(path.join(parent, 'code/app'));
    expect(facts).toEqual({ isRepo: false, parentRepo: true, tags: [] });
    const r = scanProject(path.join(parent, 'code/app'));
    expect(r.git.remote).toBeUndefined();
    expect(r.notes.join()).toMatch(/larger one/);
    expect(gitFacts(parent)).toMatchObject({ isRepo: true, remote: 'https://github.com/someone/dotfiles', commitCount: 1 });
  });
});
