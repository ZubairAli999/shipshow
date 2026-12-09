// The privacy deny list (docs/AGENT-WORKFLOW.md §2). Files that match are never opened,
// never listed and never returned. Covered by test/denylist.test.ts.

/** File or folder names (any path segment) that are never read. Glob: `*` matches anything but "/". */
export const DENIED_NAMES = [
  '.env', '.env.*', '*.env', '.envrc',
  '*.pem', '*.key', '*.p12', '*.p8', '*.pfx', '*.jks', '*.keystore', '*.ppk', '*.der', '*.crt', '*.csr',
  'id_rsa*', 'id_dsa*', 'id_ecdsa*', 'id_ed25519*',
  'credentials*', '*credentials*.json', 'client_secret*.json', 'token.json', 'auth.json', 'secrets*', '*.secret', '*.secrets',
  '.npmrc', '.yarnrc.yml', '.pypirc', '.netrc', '.git-credentials', '.htpasswd', '.pgpass', '.my.cnf',
  '.aws', '.ssh', '.gnupg', '.kube', 'kubeconfig', '.docker',
  '*.tfstate', '*.tfstate.*', '*.tfvars', '*.tfvars.json',
  'service-account*.json', 'google-services.json', 'GoogleService-Info.plist',
  'wp-config.php', 'appsettings*.json', 'local.settings.json', 'master.key', 'vault*',
  '*.sql', '*.dump', '*.sqlite', '*.sqlite3', '*.db', '*.mdb', '*.bak', '*.gpg', '*.asc', '*.kdbx',
] as const;

/** Folders that are never walked (generated, vendored or huge). Their names may still appear in the tree. */
export const SKIPPED_DIRS = [
  'node_modules', '.git', 'dist', 'build', 'out', '.venv', 'venv', 'env', 'target', '.next', '.nuxt',
  '.svelte-kit', '.output', 'coverage', '__pycache__', '.pytest_cache', '.mypy_cache', '.gradle',
  'Pods', '.dart_tool', '.idea', '.vscode', 'vendor', 'obj', '.terraform', '.cache', '.turbo',
  '.parcel-cache', 'shipshow-output', 'DerivedData', '.expo', 'bower_components', 'tmp', 'temp',
] as const;

/** Words in .gitignore patterns that mark the pattern as a secret file. */
const SECRET_WORDS = /(env|secret|credential|token|password|passwd|private|apikey|api_key|\.key\b|\.pem\b|cert)/i;

/**
 * Glob → regular expression body, with .gitignore semantics: `*` and `?` stay inside one path segment,
 * a leading or inner `**` segment matches any number of folders (including none), a trailing `/**`
 * matches everything below,
 * and `[abc]` / `[!abc]` are character classes.
 */
function globBody(glob: string): string {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        const atSegmentStart = i === 0 || glob[i - 1] === '/';
        const next = glob[i + 2];
        if (atSegmentStart && next === '/') { out += '(?:.*/)?'; i += 2; continue; }
        if (atSegmentStart && next === undefined) { out += '.*'; i += 1; continue; }
        out += '[^/]*'; i += 1; continue; // "a**b" acts like "a*b"
      }
      out += '[^/]*';
    } else if (c === '?') {
      out += '[^/]';
    } else if (c === '[' && glob.indexOf(']', i + 2) > i) {
      const end = glob.indexOf(']', i + 2);
      let cls = glob.slice(i + 1, end).replace(/\\/g, '\\\\').replace(/\//g, '');
      if (cls.startsWith('!')) cls = `^${cls.slice(1)}`;
      out += `[${cls}]`;
      i = end;
    } else {
      out += c.replace(/[.+^${}()|[\]\\/]/g, '\\$&');
    }
  }
  return out;
}

/** A pattern for one path segment (a name). */
function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${globBody(glob)}$`, 'i');
}

/** A pattern with a "/" is matched against the whole relative path, and also denies everything below it. */
function pathGlobToRegExp(glob: string): RegExp {
  return new RegExp(`^${globBody(glob)}(?:/.*)?$`, 'i');
}

const DENIED_RES = DENIED_NAMES.map(globToRegExp);

export interface DenyList {
  /** True if any segment of the relative path matches the deny list. */
  isDenied(relPath: string): boolean;
}

/**
 * Build the deny list for one project. `gitignore` is the project's .gitignore text: patterns that look
 * like secret files (they mention env, secret, credential, token, password, key…) are added to the list.
 */
export function createDenyList(gitignore = ''): DenyList {
  const extra = gitignore.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('!') && SECRET_WORDS.test(l))
    .map((l) => l.replace(/^\/+/, '').replace(/\/+$/, ''))
    .filter((l) => l.length > 0);
  const extraWhole = extra.filter((l) => l.includes('/')).map(pathGlobToRegExp);
  const extraNames = extra.filter((l) => !l.includes('/')).map(globToRegExp);
  const nameRes = [...DENIED_RES, ...extraNames];

  return {
    isDenied(relPath: string): boolean {
      const norm = relPath.replace(/\\/g, '/').replace(/^(\.\/+)+/, '').replace(/\/{2,}/g, '/').replace(/\/+$/, '');
      const segments = norm.split('/').filter(Boolean);
      if (segments.some((s) => nameRes.some((re) => re.test(s)))) return true;
      return extraWhole.some((re) => re.test(norm));
    },
  };
}

export function isSkippedDir(name: string): boolean {
  return (SKIPPED_DIRS as readonly string[]).includes(name);
}
