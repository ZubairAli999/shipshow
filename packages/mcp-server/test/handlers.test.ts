import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MAX_VIEW_BYTES, handleListScenes, handleRender, handleSaveCaptions, handleScan, handleSetup, handleValidate, handleViewImages, type Content,
} from '../src/handlers.js';
import { createServer } from '../src/index.js';

const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');
let dir: string;
const text = (c: Content[]) => c.map((x) => (x.kind === 'text' ? x.text : `[image ${x.path}]`)).join('\n');

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-mcp-'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n');
  fs.writeFileSync(path.join(dir, 'shot.png'), PNG_1x1);
  fs.writeFileSync(path.join(dir, '.env.png'), PNG_1x1);
  fs.mkdirSync(path.join(dir, '.ssh'));
  fs.writeFileSync(path.join(dir, '.ssh', 'key.png'), PNG_1x1);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('MCP server', () => {
  it('creates without errors', () => {
    expect(createServer()).toBeDefined();
  });
});

describe('scan_project', () => {
  it('needs a path or an image', () => {
    expect(handleScan({})[0]).toMatchObject({ isError: true });
  });
  it('returns JSON for a folder', () => {
    const r = JSON.parse(text(handleScan({ path: dir }))) as { kind: string; deniedCount: number };
    expect(r.kind).toBe('project');
    expect(r.deniedCount).toBeGreaterThan(0);
  });
});

describe('list_scenes', () => {
  it('lists 16 scenes and 82 types', () => {
    const r = JSON.parse(text(handleListScenes())) as { scenes: unknown[]; types: unknown[]; icons: string[] };
    expect(r.scenes).toHaveLength(16);
    expect(r.types).toHaveLength(82);
    expect(r.icons.length).toBeGreaterThan(50);
  });
});

describe('view_images', () => {
  it('returns an allowed image', () => {
    const r = handleViewImages({ root: dir, paths: ['shot.png'] });
    expect(r.some((c) => c.kind === 'image' && c.mimeType === 'image/png')).toBe(true);
  });
  it('never returns private files or files outside the project', () => {
    const outside = path.join(path.dirname(dir), 'shipshow-outside.png');
    fs.writeFileSync(outside, PNG_1x1);
    try {
      const r = handleViewImages({ root: dir, paths: ['.env.png', '.ssh/key.png', '../shipshow-outside.png', outside, 'README.md'] });
      expect(r.filter((c) => c.kind === 'image')).toHaveLength(0);
      expect(r.every((c) => c.kind === 'text' && c.isError)).toBe(true);
    } finally {
      fs.rmSync(outside, { force: true });
    }
  });
  it('never returns a private file reached through a link', () => {
    fs.symlinkSync(path.join(dir, '.ssh'), path.join(dir, 'imgs'), 'junction');
    const r = handleViewImages({ root: dir, paths: ['imgs/key.png'] });
    expect(r.filter((c) => c.kind === 'image')).toHaveLength(0);
  });
  it('never returns an image over the size limit when it cannot be shrunk', () => {
    // Not a real PNG: FFmpeg (if set up) fails, and the original is too large to send as it is.
    fs.writeFileSync(path.join(dir, 'huge.png'), Buffer.alloc(MAX_VIEW_BYTES + 1024, 7));
    const r = handleViewImages({ root: dir, paths: ['huge.png'] });
    expect(r.filter((c) => c.kind === 'image')).toHaveLength(0);
    expect(text(r)).toMatch(/too large/);
  });
});

describe('validate_storyboard and render', () => {
  it('reports errors as data', () => {
    const r = JSON.parse(text(handleValidate({ storyboard: { version: 1 } }))) as { ok: boolean; errors: string[] };
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
  });
  it('render refuses an invalid storyboard before doing anything', async () => {
    const r = await handleRender({ storyboard: { version: 99 } });
    expect(r[0]).toMatchObject({ isError: true });
    expect(text(r)).toContain('Not rendered');
  });
});

describe('save_captions', () => {
  it('writes only into a ShipShow output folder', () => {
    expect(handleSaveCaptions({ outputDir: dir, markdown: '# x' })[0]).toMatchObject({ isError: true });
    const fake = path.join(dir, 'not-output');
    fs.mkdirSync(fake);
    fs.writeFileSync(path.join(fake, 'storyboard.json'), '{}');
    expect(handleSaveCaptions({ outputDir: fake, markdown: '# x' })[0]).toMatchObject({ isError: true });
    const out = path.join(dir, 'shipshow-output', 'demo-2026-01-01');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'storyboard.json'), '{}');
    expect(handleSaveCaptions({ outputDir: out, markdown: '' })[0]).toMatchObject({ isError: true });
    expect(handleSaveCaptions({ outputDir: out, markdown: '# Captions' })[0]).not.toHaveProperty('isError');
    expect(fs.readFileSync(path.join(out, 'captions.md'), 'utf8')).toBe('# Captions\n');
  });

  it('does not follow links out of the project', () => {
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-mcp-link-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-outside-'));
    try {
      // shipshow-output -> a folder outside that happens to contain a storyboard.json.
      fs.mkdirSync(path.join(outside, 'demo'));
      fs.writeFileSync(path.join(outside, 'demo', 'storyboard.json'), '{}');
      fs.symlinkSync(outside, path.join(proj, 'shipshow-output'), 'junction');
      expect(handleSaveCaptions({ outputDir: path.join(proj, 'shipshow-output', 'demo'), markdown: '# x' })[0]).toMatchObject({ isError: true });
      expect(fs.existsSync(path.join(outside, 'demo', 'captions.md'))).toBe(false);
      // captions.md is a link to another file.
      const out = path.join(proj, 'real-out', 'shipshow-output', 'demo');
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, 'storyboard.json'), '{}');
      const victim = path.join(outside, 'bashrc');
      fs.writeFileSync(victim, 'original');
      try { fs.symlinkSync(victim, path.join(out, 'captions.md')); } catch { return; } // no rights for file links
      expect(text(handleSaveCaptions({ outputDir: out, markdown: '# x' }))).toMatch(/not written/);
      expect(fs.readFileSync(victim, 'utf8')).toBe('original');
    } finally {
      fs.rmSync(proj, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe('setup', () => {
  it('never downloads without confirm', async () => {
    const r = JSON.parse(text(await handleSetup({}))) as { ready: boolean; howTo?: string };
    if (!r.ready) expect(r.howTo).toContain('Ask the user');
  });
});
