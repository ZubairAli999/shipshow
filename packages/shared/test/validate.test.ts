import { describe, expect, it } from 'vitest';
import {
  type FileChecker, PROJECT_TYPES, SCENES, TYPE_GROUPS, contrast, planComposition, resolveTheme,
  storyboardSchema, validateStoryboard, INDUSTRIES, INDUSTRY_INFO,
} from '../src/index.js';

/** A fake project at /p. Names ending in "/" are folders. */
const files = (existing: string[], root = '/p'): FileChecker => ({
  check(r, rel) {
    if (r !== root) return { ok: false, reason: `input.root "${r}" does not exist` };
    if (rel === '.') return { ok: true, abs: root, isFile: false };
    if (rel.startsWith('..') || rel.startsWith('/')) return { ok: false, reason: `"${rel}" is outside the project` };
    if (existing.includes(`${rel}/`)) return { ok: true, abs: `${root}/${rel}`, isFile: false };
    return existing.includes(rel) ? { ok: true, abs: `${root}/${rel}`, isFile: true } : { ok: false, reason: `"${rel}" does not exist` };
  },
});

const cli = () => ({
  version: 1,
  input: { root: '/p', kind: 'project' },
  project: { name: 'fastgrep', pitch: 'Search code 10× faster' },
  labels: { type: '39', purpose: 'open-source', industry: 'developer-tools', audience: 'developers' },
  scene: 'S5',
  content: {
    features: [{ text: 'Multi-threaded search' }, { text: 'Respects .gitignore' }],
    techStack: ['Rust'],
    code: { language: 'bash', snippet: 'cargo install fastgrep\nfastgrep "TODO" src/' },
  },
  cta: { text: 'Star on GitHub', url: 'https://github.com/example/fastgrep' },
  outputs: { post: '1:1', reels: 1, image: true },
  sources: {
    'project.name': 'Cargo.toml#name', 'project.pitch': 'README.md#L1',
    'content.features[0]': 'README.md#L8', 'content.features[1]': 'README.md#L9',
    'content.techStack': 'Cargo.toml', 'content.code': 'README.md#L14-L15', 'cta.url': 'git:remote',
  },
});

describe('label tables', () => {
  it('has 70 code types and 12 image/document types', () => {
    expect(PROJECT_TYPES.filter((t) => t.group <= 11)).toHaveLength(70);
    expect(PROJECT_TYPES.filter((t) => t.group >= 12)).toHaveLength(12);
    expect(new Set(PROJECT_TYPES.map((t) => t.id)).size).toBe(82);
    expect(Object.keys(TYPE_GROUPS)).toHaveLength(13);
  });
  it('maps every type to existing scenes', () => {
    for (const t of PROJECT_TYPES) for (const s of [t.scene, ...t.alsoFits]) expect(SCENES[s]).toBeDefined();
  });
  it('has 16 industries with valid palettes', () => {
    expect(INDUSTRIES).toHaveLength(16);
    for (const i of INDUSTRIES) expect(INDUSTRY_INFO[i].primary).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('validateStoryboard', () => {
  it('accepts the CLI example from STORYBOARD.md', () => {
    const r = validateStoryboard(cli(), files(['README.md', 'Cargo.toml']));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('rejects an unsupported version', () => {
    const r = validateStoryboard({ ...cli(), version: 9 }, files([]));
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/version/);
  });

  it('enforces length limits', () => {
    const sb = cli();
    sb.project.pitch = 'x'.repeat(61);
    const r = validateStoryboard(sb, files(['README.md', 'Cargo.toml']));
    expect(r.errors.join()).toMatch(/project\.pitch/);
  });

  it('requires a source for every fact', () => {
    const sb = cli();
    delete (sb.sources as Record<string, string>)['content.features[1]'];
    const r = validateStoryboard(sb, files(['README.md', 'Cargo.toml']));
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toMatch(/content\.features\[1\]/);
  });

  it('accepts facts the user wrote', () => {
    const sb = { ...cli(), userProvided: ['content.features[1]'] };
    delete (sb.sources as Record<string, string>)['content.features[1]'];
    expect(validateStoryboard(sb, files(['README.md', 'Cargo.toml'])).ok).toBe(true);
  });

  it('requires a source for a CTA text that makes a claim', () => {
    const sb = cli();
    sb.cta.text = 'Try it free';
    expect(validateStoryboard(sb, files(['README.md', 'Cargo.toml'])).errors.join()).toMatch(/cta\.text/);
  });

  it('checks that source files exist', () => {
    const r = validateStoryboard(cli(), files(['README.md']));
    expect(r.errors.join()).toMatch(/Cargo\.toml/);
  });

  it('refuses image paths outside the project or of the wrong type', () => {
    const sb = cli();
    (sb.project as Record<string, unknown>).logo = '../secret/logo.png';
    (sb.project as Record<string, unknown>).screenshots = [{ path: 'notes.txt' }];
    const r = validateStoryboard(sb, files(['README.md', 'Cargo.toml']));
    expect(r.errors.join()).toMatch(/outside/);
    expect(r.errors.join()).toMatch(/not an image/);
  });

  it('rejects a scene that does not fit the type, unless the user chose it', () => {
    const sb = { ...cli(), scene: 'S2' };
    expect(validateStoryboard(sb, files(['README.md', 'Cargo.toml'])).errors.join()).toMatch(/doesn't fit/);
    expect(validateStoryboard({ ...sb, userProvided: ['scene'] }, files(['README.md', 'Cargo.toml'])).ok).toBe(true);
  });

  it('warns when a scene uses its fallback', () => {
    const sb = cli();
    delete (sb.content as Record<string, unknown>).code;
    delete (sb.sources as Record<string, string>)['content.code'];
    const r = validateStoryboard(sb, files(['README.md', 'Cargo.toml']));
    expect(r.ok).toBe(true);
    expect(r.warnings.join()).toMatch(/fallback/);
  });

  it('rejects unknown fields (typos)', () => {
    const r = validateStoryboard({ ...cli(), scenes: 'S5' }, files([]));
    expect(r.ok).toBe(false);
  });

  describe('sources must be real sources', () => {
    const withSource = (source: string, input?: Record<string, unknown>) => {
      const sb = cli();
      (sb.sources as Record<string, string>)['project.pitch'] = source;
      if (input) (sb as Record<string, unknown>).input = input;
      return sb;
    };
    const fc = files(['README.md', 'Cargo.toml', 'docs/', 'shot.png']);

    it.each(['#L1', '.', './', 'docs', 'docs/', 'docs#L1'])('rejects %s (not a file)', (source) => {
      const r = validateStoryboard(withSource(source), fc);
      expect(r.ok).toBe(false);
      expect(r.errors.join()).toMatch(/project\.pitch/);
    });

    it('rejects "image" when there is no input image', () => {
      expect(validateStoryboard(withSource('image'), fc).errors.join()).toMatch(/"image" is only a source/);
    });

    it('accepts "image" when the input is an image', () => {
      const r = validateStoryboard(withSource('image', { root: '/p', kind: 'both', image: 'shot.png' }), fc);
      expect(r.errors).toEqual([]);
    });

    it('accepts only known git facts', () => {
      expect(validateStoryboard(withSource('git:whatever'), fc).errors.join()).toMatch(/not a git fact/);
      expect(validateStoryboard(withSource('git:'), fc).ok).toBe(false);
      for (const g of ['remote', 'tag', 'tags', 'branch', 'firstCommit', 'lastCommit', 'commitCount']) {
        expect(validateStoryboard(withSource(`git:${g}`), fc).errors).toEqual([]);
      }
    });

    it('rejects "user" as a source; userProvided is the way to mark user facts', () => {
      expect(validateStoryboard(withSource('user'), fc).errors.join()).toMatch(/userProvided/);
      const sb = { ...withSource('user'), userProvided: ['project.pitch'] };
      expect(validateStoryboard(sb, fc).ok).toBe(true);
    });
  });

  describe('input.root', () => {
    it.each(['relative/root', './p', 'p'])('rejects a relative root (%s) even with no file sources', (root) => {
      const sb = { ...cli(), input: { root, kind: 'project' }, sources: {}, userProvided: ['project.name', 'project.pitch', 'content.features[0]', 'content.features[1]', 'content.techStack', 'content.code', 'cta.url'] };
      const r = validateStoryboard(sb, files([]));
      expect(r.ok).toBe(false);
      expect(r.errors.join()).toMatch(/input\.root: must be an absolute path/);
    });

    it('rejects a root that does not exist, even with no file sources', () => {
      const sb = { ...cli(), input: { root: '/nope', kind: 'project' }, sources: {}, userProvided: ['project.name', 'project.pitch', 'content.features[0]', 'content.features[1]', 'content.techStack', 'content.code', 'cta.url'] };
      const r = validateStoryboard(sb, files([]));
      expect(r.ok).toBe(false);
      expect(r.errors).toEqual(['input.root: input.root "/nope" does not exist']);
    });

    it('rejects a root that is a file', () => {
      const fc: FileChecker = { check: () => ({ ok: true, abs: '/p', isFile: true }) };
      expect(validateStoryboard(cli(), fc).errors.join()).toMatch(/is a file, not a folder/);
    });

    it.each(['C:\\Users\\me\\p', 'D:/code/p', '\\\\server\\share\\p'])('accepts a Windows absolute root (%s)', (root) => {
      const r = validateStoryboard({ ...cli(), input: { root, kind: 'project' } }, files(['README.md', 'Cargo.toml'], root));
      expect(r.errors).toEqual([]);
    });
  });

  it('limits code snippets to 8 lines', () => {
    const sb = cli();
    sb.content.code.snippet = Array.from({ length: 9 }, (_, i) => `line ${i}`).join('\n');
    expect(validateStoryboard(sb, files(['README.md', 'Cargo.toml'])).errors.join()).toMatch(/9 lines/);
  });
});

describe('theme', () => {
  it('keeps white text at 4.5:1 or better, even for light brand colours', () => {
    for (const primary of ['#FFFF00', '#FFFFFF', '#84CC16', '#0FA3A3']) {
      const sb = storyboardSchema.parse({ ...cli(), style: { primary } });
      const th = resolveTheme(sb);
      expect(contrast(th.bgTop, th.text)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.bgBottom, th.text)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.bgTop, th.textMuted)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.button, th.buttonText)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('timelines', () => {
  const sb = storyboardSchema.parse(cli());
  it('builds a 20–30 s walkthrough', () => {
    for (const n of [2, 3, 4, 5]) {
      const s = storyboardSchema.parse({ ...cli(), content: { ...cli().content, features: Array.from({ length: n }, (_, i) => ({ text: `f${i}` })) } });
      const p = planComposition(s, 'walkthrough');
      expect(p.duration).toBeGreaterThanOrEqual(20);
      expect(p.duration).toBeLessThanOrEqual(30);
      expect(p.features).toHaveLength(n);
    }
  });
  it('builds a 12 s teaser and a 12 s looping post', () => {
    expect(planComposition(sb, 'teaser').duration).toBe(12);
    const post = planComposition(sb, 'post');
    expect(post.duration).toBe(12);
    expect(post.loops).toBe(true);
    expect(post.framing.height).toBe(1080);
  });
});
