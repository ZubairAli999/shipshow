// Writing into a project the user may have cloned from someone else. A repository can contain links
// (shipshow-output -> ~, desktop-home.png -> ~/.bashrc), so every write checks where it really lands:
// folders must stay inside the base folder after links are followed, and files are never written
// through a link.
import fs from 'node:fs';
import path from 'node:path';

export class UnsafePathError extends Error {}

/** True when `child` is `parent` or inside it (both absolute; case-insensitive on Windows). */
export function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** Throws if `file` exists and is a link or a folder. */
export function assertWritableFile(file: string): void {
  let st: fs.Stats;
  try {
    st = fs.lstatSync(file);
  } catch {
    return; // does not exist yet
  }
  if (st.isSymbolicLink()) throw new UnsafePathError(`${file} is a link; ShipShow does not write through links. Remove it and try again.`);
  if (!st.isFile()) throw new UnsafePathError(`${file} exists and is not a file.`);
}

/** Writes a file without following a link at its place (refuses links; O_NOFOLLOW where the OS has it). */
export function writeFileSafe(file: string, data: string | Uint8Array): void {
  assertWritableFile(file);
  const c = fs.constants;
  const fd = fs.openSync(file, c.O_WRONLY | c.O_CREAT | c.O_TRUNC | (c.O_NOFOLLOW ?? 0), 0o644);
  try {
    fs.writeFileSync(fd, data);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Creates `rel` (e.g. "shipshow-output/screenshots") below `base`, one folder at a time. Existing parts
 * may be links only if they still lead inside `base`. Returns the real path of the last folder.
 */
export function makeDirInside(base: string, rel: string): string {
  const realBase = fs.realpathSync.native(base);
  let cur = realBase;
  for (const part of rel.split(/[\\/]+/).filter(Boolean)) {
    if (part === '.' || part === '..') throw new UnsafePathError(`Bad folder name in "${rel}".`);
    const next = path.join(cur, part);
    let exists = true;
    try { fs.lstatSync(next); } catch { exists = false; }
    if (!exists) {
      fs.mkdirSync(next);
      cur = next;
      continue;
    }
    const real = fs.realpathSync.native(next);
    if (!isInside(real, realBase)) {
      throw new UnsafePathError(`${next} is a link to a folder outside ${base}; ShipShow will not write there. Remove the link and try again.`);
    }
    if (!fs.statSync(real).isDirectory()) throw new UnsafePathError(`${next} exists and is not a folder.`);
    cur = real;
  }
  return cur;
}
