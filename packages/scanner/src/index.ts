export { scanProject, type ScanResult, type ScanOptions, type ImageCandidate } from './scan.js';
export { createDenyList, isSkippedDir, DENIED_NAMES, SKIPPED_DIRS, type DenyList } from './denylist.js';
export { createSafeFs, escapesRoot, resolveInside, toPosix, type SafeFs } from './safe-fs.js';
export { redactSecrets, redactValue, isSecretKey } from './redact.js';
export { sanitizeRemote, gitFacts, type GitFacts } from './git.js';
export { imageSize } from './images.js';
