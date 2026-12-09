// File checks for storyboard validation: inside the root (after links), not private, and present.
import fs from 'node:fs';
import path from 'node:path';
import { createDenyList, resolveInside } from '@shipshow/scanner';
import type { FileChecker } from '@shipshow/shared';
import { isInside } from './safe-write.js';

export function nodeFileChecker(): FileChecker {
  const denyCache = new Map<string, ReturnType<typeof createDenyList>>();
  const denyFor = (root: string) => {
    let d = denyCache.get(root);
    if (!d) {
      let gi = '';
      try { gi = fs.readFileSync(path.join(root, '.gitignore'), 'utf8'); } catch { /* none */ }
      d = createDenyList(gi);
      denyCache.set(root, d);
    }
    return d;
  };
  return {
    check(root, rel) {
      if (!path.isAbsolute(root)) return { ok: false, reason: `input.root must be an absolute path (got "${root}")` };
      if (!fs.existsSync(root)) return { ok: false, reason: `input.root "${root}" does not exist` };
      const norm = rel.replace(/\\/g, '/');
      if (path.isAbsolute(norm) || /^[a-zA-Z]:/.test(norm)) return { ok: false, reason: `"${rel}" must be relative to input.root` };
      if (denyFor(root).isDenied(norm)) return { ok: false, reason: `"${rel}" is a private file (deny list) and can't be used` };
      if (!fs.existsSync(path.resolve(root, norm))) return { ok: false, reason: `"${rel}" does not exist` };
      const inside = resolveInside(root, norm);
      if (!inside || !isInside(inside, fs.realpathSync.native(root))) return { ok: false, reason: `"${rel}" is outside the project folder` };
      // Again with the deny list on the real path: a link or a Windows short name can't reach a private file.
      const abs = resolveInside(root, norm, denyFor(root));
      if (!abs) return { ok: false, reason: `"${rel}" leads to a private file (deny list) and can't be used` };
      return { ok: true, abs, isFile: fs.statSync(abs).isFile() };
    },
  };
}
