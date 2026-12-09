// The newest section of a root changelog (Keep a Changelog, "## v1.2.0", "# 1.2.0"…), for "what's new" videos.
// Only headings and list items leave the scanner, each through the secret redaction.
import type { SafeFs } from './safe-fs.js';

export interface ChangelogItem {
  /** 1-based line in the changelog: cite it as "<path>#L<line>". */
  line: number;
  text: string;
  /** The sub-heading the item is under ("Added", "Fixed"…), if any. */
  group?: string;
}

export interface ChangelogRelease {
  path: string;
  /** The section heading, without the leading #. */
  heading: string;
  version?: string;
  /** YYYY-MM-DD, if the heading has one. */
  date?: string;
  /** An "Unreleased" section with content: these changes are not in a version yet. */
  unreleased?: boolean;
  startLine: number;
  endLine: number;
  /** Up to 20 list items of the section. */
  items: ChangelogItem[];
  /** The version section after this one (the one before it in time). */
  previous?: { version: string; line: number };
}

/** Root file names, in order of preference. Matched case-insensitively; .md, .markdown, .txt or no extension. */
export const CHANGELOG_NAMES = ['changelog', 'changes', 'history', 'releases', 'news'];
const CHANGELOG_FILE = /^(changelog|changes|history|releases|news)(\.(md|markdown|txt))?$/i;

export function isChangelogName(name: string): boolean {
  return CHANGELOG_FILE.test(name);
}

/** Pick the changelog among root file names (best name first, then .md over other extensions). */
export function pickChangelog(names: string[]): string | undefined {
  const rank = (n: string) => {
    const m = CHANGELOG_FILE.exec(n);
    if (!m) return Infinity;
    const ext = (m[3] ?? '').toLowerCase();
    return CHANGELOG_NAMES.indexOf(m[1]!.toLowerCase()) * 10 + (ext === 'md' ? 0 : ext === 'markdown' ? 1 : ext === '' ? 2 : 3);
  };
  return names.filter(isChangelogName).sort((a, b) => rank(a) - rank(b))[0];
}

/**
 * Find, read and parse the root changelog. `rootNames` are the file names at the project root; a name on
 * the deny list is never picked, and the read itself goes through the safe file layer (deny list again).
 */
export function readChangelog(sfs: SafeFs, rootNames: string[], redact: (s: string) => string): ChangelogRelease | null {
  const name = pickChangelog(rootNames.filter((n) => !sfs.deny.isDenied(n)));
  if (!name) return null;
  const text = sfs.readText(name, 2 * 1024 * 1024);
  return text ? parseChangelog(name, text, redact) : null;
}

const MAX_ITEMS = 20;
const MAX_TEXT = 200;
const HEADING = /^(#{1,3})\s+(.*?)\s*#*\s*$/;
const VERSION = /(?:^|[\s[(/])v?(\d+\.\d+(?:\.\d+)*(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?=$|[\s\]),:;/])/i;
const UNRELEASED = /^\[?\s*(unreleased|upcoming|next)\b/i;
const DATE = /\b(\d{4}-\d{2}-\d{2})\b/;
const ITEM = /^ {0,3}(?:[-*+]|\d{1,3}[.)])\s+(.+)$/;

interface Heading { line: number; level: number; text: string; version?: string; unreleased: boolean }

function cut(s: string): string {
  const t = s.trim();
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}…` : t;
}

/** A heading's version: from "[1.2.0]", "v1.2.0", "1.2.0 (2024-05-01)", "[1.2.0](https://…compare…)". */
function versionOf(text: string): string | undefined {
  const linkText = /^\[([^\]]+)\]/.exec(text)?.[1];
  return VERSION.exec(linkText ?? text)?.[1] ?? VERSION.exec(text)?.[1];
}

/**
 * The newest version section of a changelog. An empty "Unreleased" section is skipped; one with content
 * is returned marked `unreleased`. `redact` removes secret-looking values from every returned text.
 */
export function parseChangelog(path: string, text: string, redact: (s: string) => string): ChangelogRelease | null {
  const lines = text.split(/\r?\n/);
  const headings: Heading[] = [];
  let fence = false;
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (fence) return;
    const m = HEADING.exec(l);
    if (!m) return;
    const t = m[2] ?? '';
    const version = versionOf(t);
    headings.push({ line: i + 1, level: m[1]!.length, text: t, unreleased: !version && UNRELEASED.test(t), ...(version ? { version } : {}) });
  });
  const sections = headings.filter((h) => h.version || h.unreleased);
  if (sections.length === 0) return null;

  for (let s = 0; s < sections.length; s++) {
    const h = sections[s]!;
    const next = sections[s + 1];
    // The section ends at the next version heading, or at a heading above its own level (a new part of the file).
    const stop = headings.find((o) => o.line > h.line && (o.version || o.unreleased || o.level < h.level));
    const endExclusive = Math.min(stop?.line ?? lines.length + 1, next?.line ?? lines.length + 1);
    const items: ChangelogItem[] = [];
    let group: string | undefined;
    let content = false;
    for (let n = h.line + 1; n < endExclusive; n++) {
      const l = lines[n - 1] ?? '';
      const sub = HEADING.exec(l) ?? /^(#{4,6})\s+(.*?)\s*#*\s*$/.exec(l);
      if (sub) { group = cut(redact(sub[2] ?? '')) || undefined; continue; }
      if (!l.trim() || /^\[[^\]]+\]:\s*\S/.test(l)) continue; // blank, or a link reference definition
      content = true;
      const it = ITEM.exec(l);
      if (!it || items.length >= MAX_ITEMS) continue;
      const t = cut(redact(it[1] ?? ''));
      if (t) items.push({ line: n, text: t, ...(group ? { group } : {}) });
    }
    if (h.unreleased && !content) continue; // an empty "Unreleased" placeholder
    let end = endExclusive - 1;
    while (end > h.line && !(lines[end - 1] ?? '').trim()) end--;
    const date = DATE.exec(h.text)?.[1];
    const prev = sections.slice(s + 1).find((o) => o.version);
    return {
      path,
      heading: cut(redact(h.text)),
      ...(h.version ? { version: h.version } : {}),
      ...(date ? { date } : {}),
      ...(h.unreleased ? { unreleased: true } : {}),
      startLine: h.line,
      endLine: end,
      items,
      ...(prev?.version ? { previous: { version: prev.version, line: prev.line } } : {}),
    };
  }
  return null;
}
