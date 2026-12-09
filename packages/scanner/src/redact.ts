// Removes secret values from manifest text before it reaches the agent (docker-compose passwords,
// hardhat private keys, Android signing passwords, WiFi passwords in .ino files, tokens in URLs…).
// Line based: keys, structure and ordinary values stay, so the project type can still be read.

export const REDACTED = '[redacted]';

/** Words (after splitting a key on _ . - and camelCase) that mark its value as secret. */
const SECRET_WORDS = new Set([
  'password', 'passwords', 'passwd', 'pwd', 'pass', 'passphrase', 'secret', 'secrets', 'token', 'tokens',
  'credential', 'credentials', 'creds', 'mnemonic', 'ssid', 'auth', 'apikey', 'privatekey', 'dsn',
  'storepassword', 'keypassword', 'keystorepassword', 'accesskey', 'secretkey', 'clientsecret', 'bearer',
]);
/** Adjacent word pairs that mark a key as secret ("api key", "private key"…). */
const SECRET_PAIRS = new Set([
  'api key', 'private key', 'access key', 'secret key', 'signing key', 'client secret', 'connection string',
  'database url', 'db url', 'seed phrase', 'encryption key', 'master key', 'session key', 'account key',
]);

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** True if a key name (POSTGRES_PASSWORD, storePassword, api-key, wifi_pass…) holds a secret. */
export function isSecretKey(key: string): boolean {
  const words = keyWords(key);
  if (words.some((w) => SECRET_WORDS.has(w))) return true;
  for (let i = 0; i + 1 < words.length; i++) if (SECRET_PAIRS.has(`${words[i]} ${words[i + 1]}`)) return true;
  return false;
}

/** `key: value`, `key = value`, `key => value`, `"key": value` anywhere in a line. Not `scheme://` or `::`. */
const KEY_SEP = /(?<![\w.$])(["']?)([A-Za-z_][\w.-]*)\1[ \t]*(:=|=>|=|:)(?![/:=])/g;

/** Values that look secret wherever they appear. */
function redactValues(line: string): string {
  return line
    // Credentials inside URLs: scheme://user:pass@host, scheme://token@host.
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@'"<>]+@/gi, `$1${REDACTED}@`)
    // Well-known token formats.
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{20,}|xox[abposr]-[\w-]{10,}|sk_(?:live|test)_\w{10,}|sk-[\w-]{20,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35})/g, REDACTED)
    // Private keys as hex (Ethereum and others), with or without 0x.
    .replace(/\b0x[0-9a-fA-F]{64}\b/g, REDACTED)
    .replace(/\b[0-9a-fA-F]{32,}\b/g, REDACTED)
    // Long random-looking strings (base64, API keys): upper and lower case letters and digits.
    .replace(/[A-Za-z0-9+/_=-]{32,}/g, (m) => {
      if (!(/[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m))) return m;
      if (m.includes('/') && !/[+=]/.test(m)) return m; // a path, not base64
      return REDACTED;
    });
}

/** Redact secret-looking values (URL credentials, tokens, keys) in one string. */
export const redactValue = redactValues;

/** Replace a value; keep its leading space and a trailing `,` or `;`. */
function redactRest(rest: string): string {
  const trimmed = rest.trim();
  if (!trimmed) return rest;
  const tail = /[,;]$/.exec(trimmed)?.[0] ?? '';
  const lead = /^\s*/.exec(rest)?.[0] ?? '';
  return `${lead}${REDACTED}${tail}`;
}

function indentOf(line: string): number {
  return /^\s*/.exec(line)?.[0].length ?? 0;
}

/** A run of lines that is redacted until `ends` matches; the ending line is then redacted, kept or scanned. */
interface Block { ends: (line: string) => boolean; endLine: 'redact' | 'keep' | 'scan' }

const PEM_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const PEM_END = /-----END [A-Z ]*PRIVATE KEY-----/;

/** Redact one line that is not inside a block. Returns the new line and, if one starts, a block. */
function redactLine(line: string): { text: string; block?: Block } {
  // #define WIFI_PASSWORD "x"  /  ENV DB_PASSWORD x (old Dockerfile form).
  const define = /^(\s*#\s*define\s+(\w+)\s+)(.+)$/.exec(line) ?? /^(\s*(?:ENV|ARG)\s+(\w+)\s+)([^=\s].*)$/.exec(line);
  if (define && isSecretKey(define[2]!)) return { text: redactValues(`${define[1]}${redactRest(define[3]!)}`) };

  for (const m of line.matchAll(KEY_SEP)) {
    if (!isSecretKey(m[2]!)) continue;
    const end = (m.index ?? 0) + m[0].length;
    const head = line.slice(0, end);
    const rest = line.slice(end);
    const heredoc = /^\s*<<-?\s*["']?(\w+)/.exec(rest);
    if (heredoc) {
      const marker = heredoc[1]!;
      return { text: redactValues(`${head}${redactRest(rest)}`), block: { ends: (l) => l.trim() === marker, endLine: 'keep' } };
    }
    if (!rest.trim() || /^\s*[|>][+-]?\d?\s*$/.test(rest)) {
      // YAML block or nested map under a secret key: redact the lines indented below it.
      const base = indentOf(line);
      return { text: redactValues(line), block: { ends: (l) => l.trim() !== '' && indentOf(l) <= base, endLine: 'scan' } };
    }
    return { text: redactValues(`${head}${redactRest(rest)}`) };
  }

  const text = line
    // --password hunter2 (--token=x is handled above).
    .replace(/(--?([A-Za-z][\w-]*)\s+)(["']?)([^\s"']+)\3/g, (all, pre: string, key: string) => (isSecretKey(key) ? `${pre}${REDACTED}` : all))
    // storePassword 'x' (Gradle Groovy DSL, no separator).
    .replace(/(?<![\w.$-])([A-Za-z_]\w*)(\s+)(["'])[^"']*\3/g, (all, key: string, sp: string) => (isSecretKey(key) ? `${key}${sp}${REDACTED}` : all))
    // <password>x</password>
    .replace(/<([\w.-]+)>([^<]+)<\/\1>/g, (all, tag: string) => (isSecretKey(tag) ? `<${tag}>${REDACTED}</${tag}>` : all))
    // <string name="api_key">x</string>
    .replace(/(name=["']([\w.-]+)["'][^>]*>)([^<]+)</g, (all, pre: string, name: string) => (isSecretKey(name) ? `${pre}${REDACTED}<` : all));
  return { text: redactValues(text) };
}

/**
 * Redact secrets in a manifest or config file. Keeps every line (same line numbers) and every key;
 * replaces secret values with "[redacted]".
 */
export function redactSecrets(text: string): string {
  const out: string[] = [];
  let block: Block | null = null;

  for (const line of text.split(/\r?\n/)) {
    if (block) {
      if (!block.ends(line)) {
        out.push(line.trim() ? `${' '.repeat(indentOf(line))}${REDACTED}` : line);
        continue;
      }
      const endLine: Block['endLine'] = block.endLine;
      block = null;
      if (endLine === 'redact') { out.push(REDACTED); continue; }
      if (endLine === 'keep') { out.push(line); continue; }
    }

    if (PEM_BEGIN.test(line)) {
      out.push(REDACTED);
      if (!PEM_END.test(line)) block = { ends: (l) => PEM_END.test(l), endLine: 'redact' };
      continue;
    }

    const r = redactLine(line);
    out.push(r.text);
    if (r.block) block = r.block;
  }
  return out.join('\n');
}
