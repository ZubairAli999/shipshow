// The only way the scanner touches file contents. Every read checks the deny list, the size limit
// and that the real path (after links) stays inside the project root.
import fs from 'node:fs';
import path from 'node:path';
import type { DenyList } from './denylist.js';

export const MAX_TEXT_BYTES = 256 * 1024;

export interface SafeFs {
  root: string;
  deny: DenyList;
  /** Read a small text file. Returns null if denied, missing, unreadable, too large, binary or outside the root. */
  readText(rel: string, maxBytes?: number): string | null;
  /** Read the first bytes of a file (for image headers). Same checks as readText. */
  readHead(rel: string, bytes: number): Buffer | null;
  stat(rel: string): fs.Stats | null;
  exists(rel: string): boolean;
}

export function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

/** True if `rel` (from path.relative) leaves its base: an absolute path, or ".." as a whole first segment. */
export function escapesRoot(rel: string): boolean {
  if (path.isAbsolute(rel)) return true;
  const first = rel.split(/[\\/]/)[0];
  return first === '..';
}

/**
 * Resolve rel under root; null if it escapes root (including through symbolic links and junctions).
 * With `deny`, the real path (after links, Windows short names and case) is checked against the deny
 * list too, so a link or an 8.3 name can't reach a private file.
 */
export function resolveInside(root: string, rel: string, deny?: DenyList): string | null {
  if (path.isAbsolute(rel)) return null;
  let realRoot: string;
  let real: string;
  try {
    realRoot = fs.realpathSync.native(root);
    real = fs.realpathSync.native(path.resolve(root, rel));
  } catch {
    return null;
  }
  const relToRoot = path.relative(realRoot, real);
  if (escapesRoot(relToRoot)) return null;
  if (deny && relToRoot && deny.isDenied(toPosix(relToRoot))) return null;
  return real;
}

export function createSafeFs(root: string, deny: DenyList, onRead?: (rel: string) => void): SafeFs {
  const check = (rel: string): string | null => {
    if (deny.isDenied(rel)) return null;
    return resolveInside(root, rel, deny);
  };
  const statAbs = (abs: string): fs.Stats | null => {
    try { return fs.statSync(abs); } catch { return null; }
  };
  const stat = (rel: string): fs.Stats | null => {
    const abs = check(rel);
    return abs ? statAbs(abs) : null;
  };
  return {
    root,
    deny,
    stat,
    exists: (rel) => stat(rel) !== null,
    readText(rel, maxBytes = MAX_TEXT_BYTES) {
      const abs = check(rel);
      if (!abs) return null;
      const st = statAbs(abs);
      if (!st || !st.isFile() || st.size > maxBytes) return null;
      onRead?.(rel);
      let buf: Buffer;
      try {
        buf = fs.readFileSync(abs);
      } catch {
        return null; // locked or unreadable (EACCES, EBUSY…): skip it
      }
      if (buf.subarray(0, 8000).includes(0)) return null; // binary
      return buf.toString('utf8').replace(/^﻿/, '');
    },
    readHead(rel, bytes) {
      const abs = check(rel);
      if (!abs) return null;
      const st = statAbs(abs);
      if (!st || !st.isFile()) return null;
      onRead?.(rel);
      let fd: number;
      try {
        fd = fs.openSync(abs, 'r');
      } catch {
        return null;
      }
      try {
        const buf = Buffer.alloc(Math.min(bytes, st.size));
        const n = fs.readSync(fd, buf, 0, buf.length, 0);
        return buf.subarray(0, n);
      } catch {
        return null;
      } finally {
        try { fs.closeSync(fd); } catch { /* ignore */ }
      }
    },
  };
}
