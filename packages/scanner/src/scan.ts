// scan_project: collects safe signals from a project folder (docs/AGENT-WORKFLOW.md step 2).
import fs from 'node:fs';
import path from 'node:path';
import { IMAGE_EXTENSIONS } from '@shipshow/shared';
import { createDenyList, isSkippedDir } from './denylist.js';
import { readChangelog, type ChangelogRelease } from './changelog.js';
import { gitFacts, gitRelease, sanitizeRemote, type GitFacts, type GitRelease } from './git.js';
import { imageSize } from './images.js';
import { redactSecrets, redactValue } from './redact.js';
import { createSafeFs, escapesRoot, toPosix, type SafeFs } from './safe-fs.js';

export interface ScanOptions {
  /** Optional input image (absolute, or relative to the current folder). */
  image?: string;
  /** Called with every file the scanner opens. Used by tests to prove secrets are never read. */
  onRead?: (rel: string) => void;
}

export interface NumberedLine { n: number; text: string }

export interface ImageCandidate {
  path: string;
  width?: number;
  height?: number;
  bytes: number;
  orientation?: 'wide' | 'tall' | 'square';
  hints: string[];
}

export interface ScanResult {
  root: string;
  kind: 'project' | 'image' | 'both';
  folderName: string;
  tree: string[];
  treeTruncated: boolean;
  extensions: Record<string, number>;
  manifests: { path: string; summary?: Record<string, unknown>; text?: string }[];
  readme: { path: string; lines: NumberedLine[]; truncated: boolean } | null;
  readmeCodeBlocks: { path: string; startLine: number; endLine: number; language: string; code: string }[];
  docs: { path: string; headings: NumberedLine[] }[];
  images: ImageCandidate[];
  inputImage?: ImageCandidate;
  colors: { value: string; name: string; source: string }[];
  license: { path: string; name?: string } | null;
  git: GitFacts;
  /** Facts for a "what's new" (update/release) video: tags and commits, and the newest changelog section. */
  release: { git?: GitRelease; changelog?: ChangelogRelease };
  /** How many entries were left out because they are on the privacy deny list. Names are not reported. */
  deniedCount: number;
  notes: string[];
}

const IMAGE_EXT = new Set(IMAGE_EXTENSIONS);
const TREE_DEPTH = 3;
const WALK_DEPTH = 6;
const MAX_TREE = 400;
const MAX_WALK = 20000;
const README_LINES = 400;

const MANIFEST_NAMES = new Set([
  'package.json', 'pyproject.toml', 'setup.cfg', 'requirements.txt', 'Cargo.toml', 'go.mod', 'pubspec.yaml',
  'composer.json', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'pom.xml', 'Gemfile', 'mix.exs',
  'Package.swift', 'tauri.conf.json', 'app.json', 'platformio.ini', 'project.godot', 'Dockerfile',
  'docker-compose.yml', 'docker-compose.yaml', 'compose.yaml', 'foundry.toml', 'hardhat.config.js',
  'hardhat.config.ts', 'deno.json', 'CMakeLists.txt', 'manifest.json', 'manifest.webmanifest', 'site.webmanifest',
  'plugin.json', 'marketplace.json', 'SKILL.md', 'AGENTS.md', 'plugin.xml', 'style.css', 'mkdocs.yml',
  'docusaurus.config.js', 'docusaurus.config.ts', 'astro.config.mjs', 'hugo.toml', '_config.yml', 'Chart.yaml',
  'serverless.yml', 'main.tf', 'firebase.json', 'vercel.json', 'netlify.toml', 'wrangler.toml', 'ProjectVersion.txt',
]);
const MANIFEST_EXT = new Set(['.csproj', '.fsproj', '.uproject', '.sln', '.nimble', '.cabal', '.ino']);

interface WalkEntry { rel: string; isDir: boolean; depth: number; size: number }

function walk(sfs: SafeFs, counters: { denied: number }): { entries: WalkEntry[]; truncated: boolean } {
  const entries: WalkEntry[] = [];
  const queue: { rel: string; depth: number }[] = [{ rel: '', depth: 0 }];
  let truncated = false;
  while (queue.length > 0) {
    const { rel, depth } = queue.shift()!;
    let dirents: fs.Dirent[];
    try {
      dirents = fs.readdirSync(path.join(sfs.root, rel), { withFileTypes: true });
    } catch {
      continue;
    }
    dirents.sort((a, b) => a.name.localeCompare(b.name));
    for (const d of dirents) {
      const childRel = rel ? `${rel}/${d.name}` : d.name;
      if (sfs.deny.isDenied(childRel)) { counters.denied++; continue; }
      if (d.isSymbolicLink()) continue; // never follow links out of the project
      if (entries.length >= MAX_WALK) { truncated = true; break; }
      if (d.isDirectory()) {
        entries.push({ rel: childRel, isDir: true, depth: depth + 1, size: 0 });
        if (!isSkippedDir(d.name) && depth + 1 < WALK_DEPTH) queue.push({ rel: childRel, depth: depth + 1 });
      } else if (d.isFile()) {
        let size = 0;
        try { size = fs.statSync(path.join(sfs.root, childRel)).size; } catch { /* ignore */ }
        entries.push({ rel: childRel, isDir: false, depth: depth + 1, size });
      }
    }
  }
  return { entries, truncated };
}

function numbered(text: string, max: number): { lines: NumberedLine[]; truncated: boolean } {
  const all = text.split(/\r?\n/);
  return {
    lines: all.slice(0, max).map((t, i) => ({ n: i + 1, text: t.length > 300 ? `${t.slice(0, 300)}…` : t })),
    truncated: all.length > max,
  };
}

function codeBlocks(rel: string, text: string): ScanResult['readmeCodeBlocks'] {
  const out: ScanResult['readmeCodeBlocks'] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length && out.length < 12; i++) {
    const open = /^\s*(```|~~~)\s*([\w+-]*)/.exec(lines[i] ?? '');
    if (!open) continue;
    const fence = open[1]!;
    const start = i + 1;
    let j = start;
    while (j < lines.length && !(lines[j] ?? '').trim().startsWith(fence)) j++;
    const code = lines.slice(start, j).join('\n');
    if (code.trim()) out.push({ path: rel, startLine: start + 1, endLine: j, language: open[2] || 'text', code: code.slice(0, 1500) });
    i = j;
  }
  return out;
}

function summarizePackageJson(text: string): Record<string, unknown> | undefined {
  try {
    const p = JSON.parse(text.replace(/^﻿/, '')) as Record<string, unknown>;
    const deps = (k: string) => Object.keys((p[k] as Record<string, string> | undefined) ?? {});
    const repo = typeof p.repository === 'string' ? p.repository : (p.repository as { url?: string } | undefined)?.url;
    const s: Record<string, unknown> = {
      name: p.name, version: p.version, description: p.description, private: p.private, license: p.license,
      homepage: typeof p.homepage === 'string' ? redactValue(p.homepage) : undefined, keywords: p.keywords, bin: typeof p.bin === 'string' ? [p.name] : Object.keys((p.bin as object | undefined) ?? {}),
      engines: p.engines, workspaces: p.workspaces, scripts: Object.keys((p.scripts as object | undefined) ?? {}),
      dependencies: deps('dependencies').slice(0, 80), devDependencies: deps('devDependencies').slice(0, 80),
      peerDependencies: deps('peerDependencies').slice(0, 30), contributes: p.contributes ? Object.keys(p.contributes as object) : undefined,
    };
    if (repo) s.repository = sanitizeRemote(repo.replace(/^git\+/, '')) ?? undefined;
    return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)));
  } catch {
    return undefined;
  }
}

function imageHints(rel: string): string[] {
  const lower = rel.toLowerCase();
  const name = path.posix.basename(lower);
  const hints: string[] = [];
  if (/(screenshot|screen|preview|demo|showcase|capture)/.test(lower)) hints.push('screenshot');
  if (/(logo|brand|wordmark)/.test(name)) hints.push('logo');
  if (/(icon|favicon|apple-touch|app_icon|ic_launcher)/.test(name)) hints.push('icon');
  if (/(banner|hero|cover|header|social|og-image|og_image)/.test(name)) hints.push('banner');
  if (/(^|\/)(docs|assets|public|static|media|images|img|screenshots|art)\//.test(lower)) hints.push('asset-folder');
  if (/(test|fixture|mock|example|sample)s?\//.test(lower)) hints.push('test-or-example');
  return hints;
}

function describeImage(sfs: SafeFs, rel: string, bytes: number): ImageCandidate {
  const ext = path.posix.extname(rel).toLowerCase();
  const head = sfs.readHead(rel, ext === '.svg' ? 4096 : 65536);
  const size = head ? imageSize(head, ext) : null;
  const c: ImageCandidate = { path: rel, bytes, hints: imageHints(rel) };
  if (size && size.width > 0 && size.height > 0) {
    c.width = size.width;
    c.height = size.height;
    const r = size.width / size.height;
    c.orientation = r > 1.15 ? 'wide' : r < 0.87 ? 'tall' : 'square';
  }
  return c;
}

function scoreImage(c: ImageCandidate): number {
  let s = 0;
  if (c.hints.includes('screenshot')) s += 6;
  if (c.hints.includes('logo')) s += 5;
  if (c.hints.includes('banner')) s += 3;
  if (c.hints.includes('icon')) s += 2;
  if (c.hints.includes('asset-folder')) s += 2;
  if (c.hints.includes('test-or-example')) s -= 4;
  if (c.width && c.height && Math.max(c.width, c.height) >= 600) s += 2;
  if (c.width && c.width < 64) s -= 3;
  return s;
}

const COLOR_FILE = /(tailwind\.config\.(js|cjs|mjs|ts)|\.(css|scss|sass|less)|colors\.xml|theme[\w.-]*\.(dart|ts|js|json|swift|kt)|manifest\.json|\.webmanifest)$/i;
const COLOR_PATTERNS: { re: RegExp; nameGroup: number; valueGroup: number }[] = [
  { re: /--([\w-]*(?:primary|brand|accent|secondary|main)[\w-]*)\s*:\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b/g, nameGroup: 1, valueGroup: 2 },
  { re: /["']?((?:primary|brand|accent|secondary)[\w-]*)["']?\s*:\s*["'](#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})["']/g, nameGroup: 1, valueGroup: 2 },
  { re: /<color\s+name="([\w]*(?:[Pp]rimary|[Aa]ccent|[Bb]rand)[\w]*)"\s*>(#[0-9a-fA-F]{6,8})</g, nameGroup: 1, valueGroup: 2 },
  { re: /"(theme_color|background_color)"\s*:\s*"(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})"/g, nameGroup: 1, valueGroup: 2 },
  { re: /(\w*(?:primary|Primary|brand|Brand|accent|Accent)\w*)\s*[:=][^\n]*?Color\(0x[Ff]{2}([0-9a-fA-F]{6})\)/g, nameGroup: 1, valueGroup: 2 },
];

function findColors(sfs: SafeFs, files: WalkEntry[]): ScanResult['colors'] {
  const out: ScanResult['colors'] = [];
  const candidates = files.filter((f) => !f.isDir && COLOR_FILE.test(f.rel) && f.size <= 128 * 1024 && !/(^|\/)(node_modules|vendor|dist|build)\//.test(f.rel)).slice(0, 25);
  for (const f of candidates) {
    const text = sfs.readText(f.rel, 128 * 1024);
    if (!text) continue;
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const p of COLOR_PATTERNS) {
        for (const m of line.matchAll(new RegExp(p.re.source, 'g'))) {
          let value = m[p.valueGroup] ?? '';
          if (!value.startsWith('#')) value = `#${value}`;
          if (value.length === 4) value = `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
          if (value.length === 9) value = `#${value.slice(3)}`; // Android #AARRGGBB
          out.push({ value: value.toUpperCase(), name: m[p.nameGroup] ?? '', source: `${f.rel}#L${i + 1}` });
        }
      }
    });
    if (out.length >= 20) break;
  }
  return out.slice(0, 20);
}

function emptyResult(root: string, kind: ScanResult['kind']): ScanResult {
  return {
    root, kind, folderName: path.basename(root), tree: [], treeTruncated: false, extensions: {}, manifests: [],
    readme: null, readmeCodeBlocks: [], docs: [], images: [], colors: [], license: null,
    git: { isRepo: false, tags: [] }, release: {}, deniedCount: 0, notes: [],
  };
}

/**
 * Scan a project folder and/or an image. With only an image, nothing else in its folder is read:
 * the folder may be Downloads or Desktop.
 */
export function scanProject(projectPath: string | undefined, opts: ScanOptions = {}): ScanResult {
  if (!projectPath && !opts.image) throw new Error('Give a project folder, an image, or both.');

  if (!projectPath) {
    // Check the extension, the name and every folder on the way (.ssh, .aws, .gnupg…) before opening.
    const notAllowed = () => new Error(`Image not found or not allowed: ${opts.image}`);
    const requested = path.resolve(opts.image!);
    const deny = createDenyList();
    const allowed = (p: string) => IMAGE_EXT.has(path.extname(p).toLowerCase()) && !deny.isDenied(toPosix(p).replace(/^[a-zA-Z]:/, ''));
    if (!allowed(requested)) throw notAllowed();
    let abs: string;
    try { abs = fs.realpathSync.native(requested); } catch { throw notAllowed(); }
    if (!allowed(abs)) throw notAllowed(); // a link to a private file
    const root = path.dirname(abs);
    const result = emptyResult(root, 'image');
    const sfs = createSafeFs(root, deny, opts.onRead);
    const rel = path.basename(abs);
    const st = sfs.stat(rel);
    if (!st?.isFile()) throw new Error(`Image not found or not allowed: ${opts.image}`);
    result.inputImage = describeImage(sfs, rel, st.size);
    result.notes.push('Image-only input: the image\'s folder was not scanned.');
    return result;
  }

  const root = fs.realpathSync.native(path.resolve(projectPath));
  if (!fs.statSync(root).isDirectory()) throw new Error(`Not a folder: ${projectPath}`);
  const bootstrap = createSafeFs(root, createDenyList(), opts.onRead);
  const deny = createDenyList(bootstrap.readText('.gitignore') ?? '');
  const sfs = createSafeFs(root, deny, opts.onRead);
  const result = emptyResult(root, opts.image ? 'both' : 'project');
  const counters = { denied: 0 };
  const { entries, truncated } = walk(sfs, counters);
  result.deniedCount = counters.denied;

  // Tree (limited depth and size).
  const shown = entries.filter((e) => e.depth <= TREE_DEPTH);
  result.tree = shown.slice(0, MAX_TREE).map((e) => (e.isDir ? `${e.rel}/${isSkippedDir(path.posix.basename(e.rel)) ? ' (not scanned)' : ''}` : e.rel));
  result.treeTruncated = truncated || shown.length > MAX_TREE;

  const files = entries.filter((e) => !e.isDir);
  const inSkipped = (rel: string) => rel.split('/').slice(0, -1).some((s) => isSkippedDir(s));
  for (const f of files) {
    if (inSkipped(f.rel)) continue;
    const ext = path.posix.extname(f.rel).toLowerCase() || path.posix.basename(f.rel);
    result.extensions[ext] = (result.extensions[ext] ?? 0) + 1;
  }
  result.extensions = Object.fromEntries(Object.entries(result.extensions).sort((a, b) => b[1] - a[1]).slice(0, 20));

  // Manifests: root and up to two levels down (monorepos, android/, ios/).
  for (const f of files) {
    if (result.manifests.length >= 25 || f.depth > 3 || inSkipped(f.rel)) continue;
    const base = path.posix.basename(f.rel);
    if (!MANIFEST_NAMES.has(base) && !MANIFEST_EXT.has(path.posix.extname(base))) continue;
    if (base === 'style.css' && f.depth > 1) continue;
    const raw = sfs.readText(f.rel, 64 * 1024);
    if (raw === null) continue;
    if (base === 'package.json') {
      const summary = summarizePackageJson(raw);
      if (summary) { result.manifests.push({ path: f.rel, summary }); continue; }
    }
    // Secret values (passwords, keys, tokens, credentials in URLs) never leave the scanner.
    const text = redactSecrets(raw);
    result.manifests.push({ path: f.rel, text: text.length > 3000 ? `${text.slice(0, 3000)}\n…(truncated)` : text });
  }

  // README and docs headings.
  const readme = files.find((f) => f.depth === 1 && /^readme(\.(md|markdown|rst|txt))?$/i.test(path.posix.basename(f.rel)));
  if (readme) {
    const text = sfs.readText(readme.rel);
    if (text) {
      result.readme = { path: readme.rel, ...numbered(text, README_LINES) };
      result.readmeCodeBlocks = codeBlocks(readme.rel, text);
    }
  }
  const docFiles = files.filter((f) => /^(docs?|documentation)\//i.test(f.rel) && /\.(md|mdx|rst)$/i.test(f.rel)).slice(0, 15);
  for (const d of docFiles) {
    const text = sfs.readText(d.rel);
    if (!text) continue;
    const headings = text.split(/\r?\n/).map((t, i) => ({ n: i + 1, text: t })).filter((l) => /^#{1,3}\s/.test(l.text)).slice(0, 25);
    result.docs.push({ path: d.rel, headings });
  }

  // Licence.
  const lic = files.find((f) => f.depth === 1 && /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(path.posix.basename(f.rel)));
  if (lic) {
    const first = (sfs.readText(lic.rel) ?? '').split(/\r?\n/).find((l) => l.trim()) ?? '';
    const known = /(MIT|Apache|GNU GENERAL PUBLIC|GPL|BSD|Mozilla Public|ISC|Unlicense|Creative Commons)/i.exec(first);
    result.license = known ? { path: lic.rel, name: known[1] } : { path: lic.rel };
  }

  // Images.
  const imgs = files.filter((f) => IMAGE_EXT.has(path.posix.extname(f.rel).toLowerCase()) && !inSkipped(f.rel));
  result.images = imgs.slice(0, 300).map((f) => describeImage(sfs, f.rel, f.size))
    .sort((a, b) => scoreImage(b) - scoreImage(a)).slice(0, 40);
  if (imgs.length > 40) result.notes.push(`${imgs.length} images found; the 40 most likely screenshots and logos are listed.`);

  if (opts.image) {
    // Resolve links, junctions and subst drives the same way as the root.
    let absImg = path.resolve(opts.image);
    try { absImg = fs.realpathSync.native(absImg); } catch { /* missing: reported below */ }
    const relImg = toPosix(path.relative(root, absImg));
    if (escapesRoot(relImg)) {
      result.notes.push('The input image is outside the project folder: copy it into the project (for example docs/) so the storyboard can use it.');
    } else {
      const st = sfs.stat(relImg);
      if (st?.isFile() && IMAGE_EXT.has(path.posix.extname(relImg).toLowerCase())) result.inputImage = describeImage(sfs, relImg, st.size);
      else result.notes.push('The input image was not found, is not an image (PNG, JPG, WebP, SVG) or is a private file.');
    }
  }

  result.colors = findColors(sfs, files);
  // Changelog: a root file only. Denied names never reach `files`, and readText checks the deny list again.
  const changelog = readChangelog(sfs, files.filter((f) => f.depth === 1).map((f) => f.rel), redactSecrets);
  if (changelog) result.release.changelog = changelog;

  result.git = gitFacts(root);
  if (result.git.isRepo) {
    const rel = gitRelease(root, redactSecrets);
    if (rel) result.release.git = rel;
  }
  if (result.git.parentRepo) {
    result.notes.push('This folder has no git repository of its own; it is inside a larger one. Git facts (remote, commits, tags) were left out because they describe the larger repository: don\'t use git: sources.');
  }
  if (result.deniedCount > 0) result.notes.push(`${result.deniedCount} private files or folders (keys, .env, credentials…) were skipped and not read.`);
  return result;
}
