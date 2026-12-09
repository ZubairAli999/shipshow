// Git facts through git commands only (never by reading .git/ internals).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface GitFacts {
  /** True only if the project folder is the top of its own git repository. */
  isRepo: boolean;
  /** The folder is inside a larger repository but is not its top: no git facts are given. */
  parentRepo?: boolean;
  /** Remote URL with any user name, password or token removed, as https if possible. */
  remote?: string;
  branch?: string;
  tags: string[];
  firstCommit?: string;
  lastCommit?: string;
  commitCount?: number;
}

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
  } catch {
    return null;
  }
}

/** Remove credentials from a remote URL and turn SSH forms into https. */
export function sanitizeRemote(url: string): string | undefined {
  const u = url.trim();
  const scp = /^[\w.-]+@([\w.-]+):(.+?)(\.git)?$/.exec(u);
  if (scp) return `https://${scp[1]}/${scp[2]}`;
  try {
    const parsed = new URL(u);
    if (!['http:', 'https:', 'ssh:', 'git:'].includes(parsed.protocol)) return undefined;
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    const out = `https://${parsed.host}${parsed.pathname.replace(/\.git$/, '')}`;
    return out;
  } catch {
    return undefined;
  }
}

function samePath(a: string, b: string): boolean {
  const real = (p: string) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
  const ra = path.resolve(real(a));
  const rb = path.resolve(real(b));
  return process.platform === 'win32' || process.platform === 'darwin' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

/**
 * Git facts for the project folder. Only when the folder is the top of its own repository: a folder
 * inside a larger repository (a monorepo package, or a dotfiles repo in the home folder) gets
 * `parentRepo: true` and no facts, because they would describe another project.
 */
export function gitFacts(root: string): GitFacts {
  if (git(root, ['rev-parse', '--is-inside-work-tree']) !== 'true') return { isRepo: false, tags: [] };
  const top = git(root, ['rev-parse', '--show-toplevel']);
  if (!top || !samePath(top, root)) return { isRepo: false, parentRepo: true, tags: [] };
  const remoteRaw = git(root, ['remote', 'get-url', 'origin']);
  const roots = git(root, ['rev-list', '--max-parents=0', 'HEAD'])?.split('\n').filter(Boolean) ?? [];
  const firstSha = roots.at(-1);
  const count = git(root, ['rev-list', '--count', 'HEAD']);
  const facts: GitFacts = {
    isRepo: true,
    tags: (git(root, ['tag', '--sort=-creatordate']) ?? '').split('\n').filter(Boolean).slice(0, 5),
  };
  const remote = remoteRaw ? sanitizeRemote(remoteRaw) : undefined;
  if (remote) facts.remote = remote;
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branch && branch !== 'HEAD') facts.branch = branch;
  const first = firstSha ? git(root, ['log', '-1', '--format=%as', firstSha]) : null;
  if (first) facts.firstCommit = first;
  const last = git(root, ['log', '-1', '--format=%as']);
  if (last) facts.lastCommit = last;
  if (count && /^\d+$/.test(count)) facts.commitCount = Number(count);
  return facts;
}
