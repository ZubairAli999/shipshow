// Storyboard validation (docs/STORYBOARD.md §2). File checks are injected so this runs anywhere.
import { CTA_PRESETS, typeById } from './labels.js';
import { SCENES } from './scenes.js';
import { LIMITS, SUPPORTED_VERSIONS, storyboardSchema, type Storyboard } from './storyboard.js';
import { resolveTheme } from './theme.js';
import { planComposition } from './timeline.js';
import { estimateSpeechSeconds, VOICE_LIMITS } from './voice.js';

export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];

export interface FileChecker {
  /**
   * Resolve `rel` under `root`. Must refuse paths that escape root (including through links), private
   * files and a root that doesn't exist. `check(root, '.')` checks the root itself: for an existing
   * folder it returns ok with isFile false.
   */
  check(root: string, rel: string): { ok: true; abs: string; isFile: boolean } | { ok: false; reason: string };
  /**
   * Optional: check that commit `sha` (7–40 hex characters, already format-checked) exists in the git
   * repository whose top is `root`. Without it, `git:commit:<sha>` sources are checked for format only.
   */
  gitCommit?(root: string, sha: string): { ok: true } | { ok: false; reason: string };
}

export interface ValidationResult {
  ok: boolean;
  storyboard?: Storyboard;
  errors: string[];
  warnings: string[];
}

/** `git:<fact>` sources: the git facts scan_project reports (docs/STORYBOARD.md §2). */
export const GIT_SOURCES = ['remote', 'branch', 'tag', 'tags', 'firstCommit', 'lastCommit', 'commitCount'] as const;

/** `git:commit:<sha>`: one commit (its subject), for the changes in a "what's new" video. */
export const GIT_COMMIT_SOURCE = /^git:commit:([0-9a-fA-F]{7,40})$/;

/** Absolute POSIX path, Windows drive path or UNC path. */
const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/;

/** The text fields that need a source, as "path in storyboard" → present? */
export function factFields(sb: Storyboard): string[] {
  const f: string[] = ['project.name', 'project.pitch'];
  if (sb.project.hook) f.push('project.hook');
  sb.project.screenshots.forEach((s, i) => { if (s.caption) f.push(`project.screenshots[${i}].caption`); });
  if (sb.project.links?.primary) f.push('project.links.primary');
  if (sb.project.links?.repo) f.push('project.links.repo');
  sb.content.features.forEach((_, i) => f.push(`content.features[${i}]`));
  if (sb.content.techStack.length > 0) f.push('content.techStack');
  if (sb.content.code) f.push('content.code');
  if (sb.content.flow) f.push('content.flow');
  sb.content.numbers?.forEach((_, i) => f.push(`content.numbers[${i}]`));
  if (sb.content.chat) f.push('content.chat');
  if (sb.release) {
    f.push('release.version');
    if (sb.release.previous) f.push('release.previous');
    if (sb.release.date) f.push('release.date');
  }
  if (!CTA_PRESETS.some((p) => p.toLowerCase() === sb.cta.text.toLowerCase())) f.push('cta.text');
  const links = [sb.project.links?.primary, sb.project.links?.repo];
  if (sb.cta.url && !links.includes(sb.cta.url)) f.push('cta.url');
  sb.voiceover?.lines.forEach((_, i) => f.push(`voiceover.lines[${i}]`));
  return f;
}

/** Voiceover rules the schema can't express: where each line goes, and that the reel stays short enough. */
export function voiceoverErrors(sb: Storyboard): string[] {
  const vo = sb.voiceover;
  if (!vo) return [];
  const errors: string[] = [];
  const n = sb.content.features.length;
  const seen = new Map<string, number>();
  vo.lines.forEach((l, i) => {
    const at = `voiceover.lines[${i}]`;
    if (l.beat === 'features') {
      if (l.feature === undefined) errors.push(`${at}.feature: a "features" line needs the feature it talks about (0–${n - 1})`);
      else if (l.feature >= n) errors.push(`${at}.feature: index ${l.feature} but there are ${n} features (0–${n - 1})`);
    } else if (l.feature !== undefined) {
      errors.push(`${at}.feature: only "features" lines have a feature (this line is for "${l.beat}")`);
    }
    if (l.beat === 'tech' && sb.content.techStack.length === 0) errors.push(`${at}: a "tech" line needs content.techStack (the walkthrough has no tech beat without it)`);
    const key = l.beat === 'features' ? `features ${l.feature}` : l.beat;
    const first = seen.get(key);
    if (first !== undefined) errors.push(`${at}: lines[${first}] is already spoken in "${key}"; use one line per beat (and one per feature)`);
    else seen.set(key, i);
  });
  if (errors.length > 0) return errors;
  const est = vo.lines.map((l) => estimateSpeechSeconds(l.text));
  const seconds = planComposition(sb, 'walkthrough', est).duration;
  if (seconds > VOICE_LIMITS.maxReelSeconds) {
    const longest = est.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, i]) => `lines[${i}]`);
    errors.push(`voiceover: spoken, the walkthrough would last about ${Math.round(seconds)} s (max ${VOICE_LIMITS.maxReelSeconds} s). Shorten the lines (longest: ${longest.join(', ')}) or drop some.`);
  }
  return errors;
}

/** Sources checked against the project folder: files, and commits of its repository. */
function needsRoot(source: string): boolean {
  return (source !== 'user' && source !== 'image' && !source.startsWith('git:')) || GIT_COMMIT_SOURCE.test(source);
}

/** Check one source. Returns an error message, or null if the source is valid. */
function checkSource(sb: Storyboard, source: string, files: FileChecker): string | null {
  if (source === 'user') {
    return '"user" is not a source: add the field to userProvided if the user wrote it';
  }
  if (source === 'image') {
    return sb.input.kind !== 'project' && sb.input.image
      ? null
      : '"image" is only a source when the input is an image (input.kind "image" or "both", with input.image)';
  }
  if (source.startsWith('git:commit:')) {
    const sha = GIT_COMMIT_SOURCE.exec(source)?.[1];
    if (!sha) return `"${source}" is not a commit (use git:commit:<hash> with a 7–40 character hash from scan_project)`;
    const r = files.gitCommit?.(sb.input.root, sha);
    return !r || r.ok ? null : r.reason;
  }
  if (source.startsWith('git:')) {
    const fact = source.slice('git:'.length);
    return (GIT_SOURCES as readonly string[]).includes(fact)
      ? null
      : `"${source}" is not a git fact (use ${GIT_SOURCES.map((g) => `git:${g}`).join(', ')}, or git:commit:<hash>)`;
  }
  const file = (source.split('#')[0] ?? '').trim();
  if (!file || /^(\.[\\/]?)+$/.test(file) || /[\\/]$/.test(file)) {
    return `"${source}" doesn't name a file (use a file path like "README.md#L12")`;
  }
  const r = files.check(sb.input.root, file);
  if (!r.ok) return r.reason;
  if (!r.isFile) return `"${file}" is a folder, not a file`;
  return null;
}

export function validateStoryboard(raw: unknown, files: FileChecker): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Version.
  const version = (raw as { version?: unknown } | null)?.version;
  if (!SUPPORTED_VERSIONS.includes(version as 1)) {
    return { ok: false, errors: [`version: ${String(version)} is not supported (supported: ${SUPPORTED_VERSIONS.join(', ')})`], warnings };
  }

  // 2. Required fields and length limits.
  const parsed = storyboardSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors.push(`${issue.path.join('.') || '(root)'}: ${issue.message}`);
    return { ok: false, errors, warnings };
  }
  const sb = parsed.data;
  const root = sb.input.root;

  // The root is an absolute path to an existing folder, whether or not a file is referenced.
  let rootOk = false;
  if (!ABSOLUTE_PATH.test(root)) {
    errors.push(`input.root: must be an absolute path (got "${root}")`);
  } else {
    const r = files.check(root, '.');
    if (!r.ok) errors.push(`input.root: ${r.reason}`);
    else if (r.isFile) errors.push(`input.root: "${root}" is a file, not a folder`);
    else rootOk = true;
  }

  if (sb.content.code) {
    const lines = sb.content.code.snippet.split('\n');
    if (lines.length > LIMITS.codeLines) errors.push(`content.code.snippet: ${lines.length} lines (max ${LIMITS.codeLines})`);
    lines.forEach((l, i) => { if (l.length > LIMITS.codeLineChars) errors.push(`content.code.snippet line ${i + 1}: ${l.length} characters (max ${LIMITS.codeLineChars})`); });
  }
  if ((sb.input.kind === 'image' || sb.input.kind === 'both') && !sb.input.image) {
    errors.push(`input.image: required when input.kind is "${sb.input.kind}"`);
  }

  // 3. Every file path exists, is inside the root and is an image.
  const imagePaths: [string, string][] = [];
  if (sb.input.image) imagePaths.push(['input.image', sb.input.image]);
  if (sb.project.logo) imagePaths.push(['project.logo', sb.project.logo]);
  sb.project.screenshots.forEach((s, i) => imagePaths.push([`project.screenshots[${i}].path`, s.path]));
  for (const [field, rel] of imagePaths) {
    const ext = rel.slice(rel.lastIndexOf('.')).toLowerCase();
    if (!IMAGE_EXTENSIONS.includes(ext)) { errors.push(`${field}: "${rel}" is not an image (${IMAGE_EXTENSIONS.join(', ')})`); continue; }
    if (!rootOk) continue; // the root error is already reported
    const r = files.check(root, rel);
    if (!r.ok) errors.push(`${field}: ${r.reason}`);
    else if (!r.isFile) errors.push(`${field}: "${rel}" is not a file`);
  }
  sb.content.features.forEach((f, i) => {
    if (f.screenshot !== undefined && f.screenshot >= sb.project.screenshots.length) {
      errors.push(`content.features[${i}].screenshot: index ${f.screenshot} but there are ${sb.project.screenshots.length} screenshots`);
    }
  });

  // A "what's new" video is an update post.
  if (sb.release && sb.labels.purpose !== 'update') {
    errors.push(`labels.purpose: must be "update" when the storyboard has a release (got "${sb.labels.purpose}")`);
  }

  // 4. Scene exists and fits the type; scene-specific input or its fallback.
  const type = typeById(sb.labels.type);
  if (type && sb.scene !== type.scene && !type.alsoFits.includes(sb.scene) && !sb.userProvided.includes('scene')) {
    errors.push(`scene: ${sb.scene} doesn't fit type ${type.id} (${type.name}); use ${[type.scene, ...type.alsoFits].join(' or ')}, or add "scene" to userProvided if the user chose it`);
  }
  const scene = SCENES[sb.scene];
  const hasImages = sb.project.screenshots.length > 0 || !!sb.input.image;
  const missing = scene.needs.filter((need) => {
    if (need === 'screenshots' || need === 'images') return !hasImages;
    if (need === 'logo') return !sb.project.logo;
    if (need === 'techStack') return sb.content.techStack.length === 0 && !sb.content.flow;
    return sb.content[need] === undefined;
  });
  if (missing.length > 0) warnings.push(`${sb.scene} (${scene.name}) has no ${missing.join(', ')}: its fallback is used (${scene.fallback}).`);

  errors.push(...voiceoverErrors(sb));

  // 5. Colours (format is checked by the schema; contrast is fixed automatically).
  warnings.push(...resolveTheme(sb).warnings);

  // 6. Every fact has a source, or was written by the user.
  for (const field of factFields(sb)) {
    if (sb.userProvided.includes(field)) continue;
    const source = sb.sources[field];
    if (!source) { errors.push(`sources: "${field}" has no source. Add where it came from (e.g. "README.md#L12"), or add it to userProvided if the user wrote it`); continue; }
    if (needsRoot(source) && !rootOk) continue; // the root error is already reported
    const problem = checkSource(sb, source, files);
    if (problem) errors.push(`sources["${field}"]: ${problem}`);
  }

  return { ok: errors.length === 0, storyboard: sb, errors, warnings };
}
