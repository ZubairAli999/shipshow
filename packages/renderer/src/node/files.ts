// File checks for storyboard validation: inside the root (after links), not private, and present.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createDenyList, isRepoTop, resolveInside } from '@shipshow/scanner';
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
    gitCommit(root, sha) {
      return gitCommitExists(root, sha);
    },
  };
}

/**
 * True if `sha` names a commit in the repository whose top is `root`. Like scan_project, a folder inside a
 * larger repository has no git facts. No shell: the hash is passed as one argument after a format check.
 */
export function gitCommitExists(root: string, sha: string): { ok: true } | { ok: false; reason: string } {
  if (!/^[0-9a-fA-F]{7,40}$/.test(sha)) return { ok: false, reason: `"${sha}" is not a commit hash` };
  if (!path.isAbsolute(root) || !fs.existsSync(root)) return { ok: false, reason: `input.root "${root}" does not exist` };
  if (!isRepoTop(root)) return { ok: false, reason: `git:commit:${sha}: the project folder is not the top of its own git repository` };
  try {
    execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], { cwd: root, stdio: 'ignore', timeout: 5000, windowsHide: true });
    return { ok: true };
  } catch {
    return { ok: false, reason: `git:commit:${sha} is not a commit in this repository` };
  }
}
