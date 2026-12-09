import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDenyList, sanitizeRemote, scanProject } from '../src/index.js';

const SECRET = 'SUPER_SECRET_VALUE_8c1f';

/** Files that must never be opened. Each holds the secret value. */
const SECRET_FILES = [
  '.env', '.env.local', '.env.production', 'app.env', '.envrc', 'config/master.key', 'server.pem', 'certs/site.p12',
  'id_rsa', 'id_ed25519.pub', '.ssh/config', '.aws/credentials', 'credentials.json', 'gcp-credentials.json',
  'secrets/api.txt', 'secrets.yaml', '.npmrc', '.pypirc', '.netrc', '.git-credentials', 'android/app/google-services.json',
  'infra/terraform.tfstate', 'infra/prod.tfvars', 'my-api-tokens.txt', 'private/notes.md', 'dump.sql', 'data/app.sqlite',
];

let dir: string;
let outside: string;

function write(rel: string, content: string | Buffer) {
  const abs = path.join(dir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
}

function png(width: number, height: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-scan-'));
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-outside-'));
  fs.writeFileSync(path.join(outside, 'outside.md'), SECRET);
  for (const f of SECRET_FILES) write(f, `${SECRET}\n`);
  write('.gitignore', 'node_modules/\n*-tokens.txt\nprivate/\n');
  write('README.md', '# PillPal\n\nNever miss a dose again.\n\n## Features\n- Smart reminders\n\n```bash\nnpm i pillpal\n```\n');
  write('package.json', JSON.stringify({ name: 'pillpal', version: '1.2.0', description: 'Medicine reminders', dependencies: { react: '1' }, repository: 'git+https://tok:en@github.com/me/pillpal.git' }));
  write('docs/guide.md', '# Guide\n## Setup\ntext\n');
  write('docs/screens/home.png', png(1200, 800));
  write('docs/screens/phone.png', png(1170, 2532));
  write('assets/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"></svg>');
  write('src/styles.css', ':root {\n  --color-primary: #0fa3a3;\n}\n');
  write('node_modules/lib/README.md', SECRET);
  write('LICENSE', 'MIT License\n\nCopyright');
  try { fs.symlinkSync(path.join(outside, 'outside.md'), path.join(dir, 'link.md')); } catch { /* no symlink rights on this OS */ }
  try {
    const git = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { stdio: 'ignore' });
    git('init', '-q');
    git('remote', 'add', 'origin', 'https://someone:ghp_token123@github.com/me/pillpal.git');
    git('-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  } catch { /* git missing: git facts are skipped */ }
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(outside, { recursive: true, force: true });
});

describe('deny list', () => {
  const deny = createDenyList('node_modules/\n*-tokens.txt\nprivate/\n# comment\n!keep.env\n');
  it.each(SECRET_FILES)('denies %s', (f) => expect(deny.isDenied(f)).toBe(true));
  it.each(['README.md', 'src/env.ts', 'docs/environment.md', 'package.json', 'src/keys.ts', 'logo.png', 'docs/secret-sauce.png'])(
    'allows %s', (f) => {
      // "secrets*" denies names starting with "secrets"; "secret-sauce.png" is allowed.
      expect(deny.isDenied(f)).toBe(false);
    },
  );
  it('handles Windows separators', () => expect(deny.isDenied('config\\master.key')).toBe(true));
});

describe('scanProject', () => {
  it('never opens a secret file, and never mentions one', () => {
    const opened: string[] = [];
    const result = scanProject(dir, { onRead: (rel) => opened.push(rel) });
    const deny = createDenyList('*-tokens.txt\nprivate/');
    expect(opened.length).toBeGreaterThan(0);
    for (const rel of opened) expect(deny.isDenied(rel)).toBe(false);
    for (const rel of opened) expect(SECRET_FILES).not.toContain(rel);
    expect(opened.some((r) => r.startsWith('node_modules/'))).toBe(false);
    const json = JSON.stringify(result);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('ghp_token123');
    expect(json).not.toContain('tok:en');
    for (const f of SECRET_FILES) expect(result.tree).not.toContain(f);
    expect(result.deniedCount).toBeGreaterThan(0);
  });

  it('does not follow links out of the project', () => {
    const result = scanProject(dir);
    expect(result.tree).not.toContain('link.md');
  });

  it('returns README lines with numbers and code blocks', () => {
    const r = scanProject(dir);
    expect(r.readme?.lines[2]).toEqual({ n: 3, text: 'Never miss a dose again.' });
    expect(r.readmeCodeBlocks[0]).toMatchObject({ language: 'bash', code: 'npm i pillpal', startLine: 9 });
  });

  it('summarises package.json and cleans the repository URL', () => {
    const pkg = scanProject(dir).manifests.find((m) => m.path === 'package.json');
    expect(pkg?.summary).toMatchObject({ name: 'pillpal', version: '1.2.0', dependencies: ['react'], repository: 'https://github.com/me/pillpal' });
  });

  it('finds screenshots and the logo with their sizes', () => {
    const imgs = scanProject(dir).images;
    expect(imgs.find((i) => i.path === 'docs/screens/home.png')).toMatchObject({ width: 1200, height: 800, orientation: 'wide' });
    expect(imgs.find((i) => i.path === 'docs/screens/phone.png')).toMatchObject({ orientation: 'tall' });
    expect(imgs.find((i) => i.path === 'assets/logo.svg')?.hints).toContain('logo');
  });

  it('finds brand colours with their source line', () => {
    expect(scanProject(dir).colors).toContainEqual({ value: '#0FA3A3', name: 'color-primary', source: 'src/styles.css#L2' });
  });

  it('reads docs headings and the licence', () => {
    const r = scanProject(dir);
    expect(r.docs[0]?.headings.map((h) => h.text)).toEqual(['# Guide', '## Setup']);
    expect(r.license).toEqual({ path: 'LICENSE', name: 'MIT' });
  });

  it('reports git facts without credentials', () => {
    const r = scanProject(dir);
    if (!r.git.isRepo) return; // git not installed
    expect(r.git.remote).toBe('https://github.com/me/pillpal');
    expect(r.git.commitCount).toBe(1);
  });

  it('with only an image, reads nothing else in its folder', () => {
    const opened: string[] = [];
    const r = scanProject(undefined, { image: path.join(dir, 'docs/screens/home.png'), onRead: (rel) => opened.push(rel) });
    expect(r.kind).toBe('image');
    expect(r.inputImage).toMatchObject({ width: 1200, height: 800 });
    expect(opened).toEqual(['home.png']);
    expect(r.tree).toEqual([]);
  });
});

describe('sanitizeRemote', () => {
  it.each([
    ['https://user:pass@github.com/a/b.git', 'https://github.com/a/b'],
    ['git@github.com:a/b.git', 'https://github.com/a/b'],
    ['ssh://git@gitlab.com/a/b.git', 'https://gitlab.com/a/b'],
    ['https://x-access-token:abc@github.com/a/b?token=1', 'https://github.com/a/b'],
  ])('%s → %s', (input, out) => expect(sanitizeRemote(input)).toBe(out));
  it('drops local paths', () => expect(sanitizeRemote('/home/me/repo')).toBeUndefined());
});
