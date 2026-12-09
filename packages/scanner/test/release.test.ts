import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDenyList, createSafeFs, parseChangelog, pickChangelog, readChangelog, redactSecrets, scanProject } from '../src/index.js';

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
const parse = (text: string, file = 'CHANGELOG.md') => parseChangelog(file, text, redactSecrets);

describe('changelog: newest version section', () => {
  it('reads Keep a Changelog, skipping an empty Unreleased section', () => {
    const r = parse([
      '# Changelog', // 1
      'All notable changes to this project are documented here (Semantic Versioning 2.0.0).',
      '',
      '## [Unreleased]',
      '',
      '## [1.2.0] - 2024-05-01', // 6
      '### Added',
      '- Dark mode', // 8
      '- Export to CSV',
      '### Fixed',
      `- Crash on start (token ${TOKEN})`, // 11
      '',
      '## [1.1.0] - 2024-03-01', // 13
      '### Added',
      '- Older thing',
      '',
      '[Unreleased]: https://github.com/me/app/compare/v1.2.0...HEAD',
      '[1.2.0]: https://github.com/me/app/compare/v1.1.0...v1.2.0',
    ].join('\n'));
    expect(r).toMatchObject({
      path: 'CHANGELOG.md', heading: '[1.2.0] - 2024-05-01', version: '1.2.0', date: '2024-05-01', startLine: 6, endLine: 11,
      previous: { version: '1.1.0', line: 13 },
    });
    expect(r?.unreleased).toBeUndefined();
    expect(r?.items.map((i) => [i.line, i.text, i.group])).toEqual([
      [8, 'Dark mode', 'Added'], [9, 'Export to CSV', 'Added'], [11, 'Crash on start (token [redacted])', 'Fixed'],
    ]);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it('reads "## v1.2.0" headings', () => {
    const r = parse('# History\n\n## v1.2.0\n\n* Faster search\n* New icons\n\n## v1.1.0\n\n* Old\n', 'HISTORY.md');
    expect(r).toMatchObject({ path: 'HISTORY.md', version: '1.2.0', startLine: 3, endLine: 6, previous: { version: '1.1.0', line: 8 } });
    expect(r?.items.map((i) => i.text)).toEqual(['Faster search', 'New icons']);
    expect(r?.date).toBeUndefined();
  });

  it('reads "# 1.2.0" headings, with a date in brackets', () => {
    const r = parse('# 1.2.0 (2024-06-02)\n\n- One\n- Two\n\n# 1.1.0\n\n- Old\n');
    expect(r).toMatchObject({ version: '1.2.0', date: '2024-06-02', startLine: 1, endLine: 4 });
    expect(r?.items).toHaveLength(2);
  });

  it('reads conventional-changelog headings with links', () => {
    const r = parse('# Changelog\n\n## [2.0.0](https://github.com/a/b/compare/v1.9.0...v2.0.0) (2024-07-01)\n\n### Features\n\n* **ui:** dark mode ([abc1234](https://github.com/a/b/commit/abc1234))\n');
    expect(r).toMatchObject({ version: '2.0.0', date: '2024-07-01', startLine: 3 });
    expect(r?.items[0]).toMatchObject({ line: 7, group: 'Features' });
  });

  it('reports a non-empty Unreleased section, marked unreleased', () => {
    const r = parse('# Changelog\n\n## [Unreleased]\n### Added\n- Offline mode\n\n## [1.2.0] - 2024-05-01\n- Dark mode\n');
    expect(r).toMatchObject({ unreleased: true, startLine: 3, endLine: 5, previous: { version: '1.2.0', line: 7 } });
    expect(r?.version).toBeUndefined();
    expect(r?.items.map((i) => i.text)).toEqual(['Offline mode']);
  });

  it('returns null without version headings, and caps the items at 20', () => {
    expect(parse('# Notes\n\n- something\n')).toBeNull();
    const many = parse(`## 3.0.0\n${Array.from({ length: 30 }, (_, i) => `- change ${i}`).join('\n')}\n`);
    expect(many?.items).toHaveLength(20);
  });

  it('picks the root changelog by name, case-insensitively', () => {
    expect(pickChangelog(['README.md', 'news.md', 'CHANGELOG.md'])).toBe('CHANGELOG.md');
    expect(pickChangelog(['Changes.MD'])).toBe('Changes.MD');
    expect(pickChangelog(['RELEASES.md', 'history.markdown'])).toBe('history.markdown');
    expect(pickChangelog(['changelog.rst', 'CHANGELOG-old.md'])).toBeUndefined();
  });

  it('never picks or opens a changelog on the deny list', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-changelog-'));
    try {
      fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '## 9.9.9\n- SECRET\n');
      fs.writeFileSync(path.join(dir, 'HISTORY.md'), '## 1.0.0\n- Public change\n');
      const opened: string[] = [];
      const deny = { isDenied: (p: string) => /changelog/i.test(p) };
      const r = readChangelog(createSafeFs(dir, deny, (rel) => opened.push(rel)), ['CHANGELOG.md', 'HISTORY.md'], redactSecrets);
      expect(r).toMatchObject({ path: 'HISTORY.md', version: '1.0.0' });
      expect(opened).toEqual(['HISTORY.md']);
      // A real deny-list name is never picked either.
      expect(readChangelog(createSafeFs(dir, createDenyList(), (rel) => opened.push(rel)), ['changelog.secrets'], redactSecrets)).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

function hasGit(): boolean {
  try { execFileSync('git', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

describe.skipIf(!hasGit())('git release facts', () => {
  let repo: string;
  let fresh: string;
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { stdio: 'ignore' });
  const commit = (cwd: string, msg: string) => git(cwd, 'commit', '-q', '--allow-empty', '-m', msg);

  beforeAll(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-release-'));
    git(repo, 'init', '-q');
    fs.writeFileSync(path.join(repo, 'CHANGELOG.md'), '# Changelog\n\n## [1.1.0] - 2024-05-01\n### Added\n- Dark mode\n');
    git(repo, 'add', 'CHANGELOG.md');
    commit(repo, 'Initial version');
    git(repo, 'tag', 'v1.0.0');
    commit(repo, 'Add dark mode');
    git(repo, 'checkout', '-q', '-b', 'feature');
    commit(repo, `Rotate deploy key ${TOKEN}`);
    git(repo, 'checkout', '-q', '-');
    git(repo, 'merge', '-q', '--no-ff', '-m', 'Merge branch feature', 'feature');
    commit(repo, 'Fix login when password=hunter2 is long');
    git(repo, 'tag', '-a', 'v1.1.0', '-m', 'v1.1.0');
    commit(repo, 'Work after the release');

    fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-release-fresh-'));
    git(fresh, 'init', '-q');
    for (let i = 0; i < 23; i++) commit(fresh, `Change ${i}`);
  }, 60000);

  afterAll(() => {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(fresh, { recursive: true, force: true });
  });

  it('lists the commits between the last two tags, newest first, without merges, redacted', () => {
    const r = scanProject(repo);
    const g = r.release.git;
    expect(g).toMatchObject({ latestTag: 'v1.1.0', previousTag: 'v1.0.0', commitsSinceLatestTag: 1, range: 'v1.0.0..v1.1.0' });
    expect(g?.latestTagDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Commits made in the same second have no fixed order.
    expect(g?.commits[0]?.subject).toBe('Fix login when password=[redacted]');
    expect(g?.commits.map((c) => c.subject).sort()).toEqual([
      'Add dark mode',
      'Fix login when password=[redacted]',
      'Rotate deploy key [redacted]',
    ]);
    for (const c of g?.commits ?? []) {
      expect(c.sha).toMatch(/^[0-9a-f]{7,40}$/);
      expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const json = JSON.stringify(r);
    expect(json).not.toContain(TOKEN);
    expect(json).not.toContain('hunter2');
    expect(r.release.changelog).toMatchObject({ version: '1.1.0', items: [{ line: 5, text: 'Dark mode', group: 'Added' }] });
  });

  it('lists the 20 most recent commits when there are no tags', () => {
    const g = scanProject(fresh).release.git;
    expect(g?.latestTag).toBeUndefined();
    expect(g?.range).toBe('recent');
    expect(g?.commits).toHaveLength(20);
    expect(g?.commits[0]?.subject).toBe('Change 22');
  });

  it('gives no git release facts for a folder inside a larger repository', () => {
    const sub = path.join(repo, 'pkg');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, 'README.md'), '# pkg\n');
    const r = scanProject(sub);
    expect(r.git.parentRepo).toBe(true);
    expect(r.release.git).toBeUndefined();
  });
});
