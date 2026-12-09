// Voiceover audio: tidy each spoken line, place it on the walkthrough timeline, duck the music under
// speech and write subtitles. Pure functions, no randomness: the same input gives the same file.

export const SAMPLE_RATE = 44100;
/** Music level while someone speaks (about −11 dB). */
export const DUCK = 0.28;
/** Seconds the music takes to go down before a line, and to come back after it. */
export const DUCK_ATTACK = 0.25;
export const DUCK_RELEASE = 0.5;
/** Speech loudness target (RMS) and its highest peak. */
export const VOICE_RMS = 0.16;
export const VOICE_PEAK = 0.89;
/** The mix never goes above this (−1 dBFS: headroom for the AAC encoder). */
export const MIX_PEAK = 0.89;

/** Cuts silence at both ends (keeping a short margin), so a line's length is the speech itself. */
export function trimSilence(samples: Float32Array, rate: number, threshold = 0.012, margin = 0.04): Float32Array {
  let a = 0;
  let b = samples.length - 1;
  while (a < samples.length && Math.abs(samples[a]!) < threshold) a++;
  while (b > a && Math.abs(samples[b]!) < threshold) b--;
  if (a >= samples.length) return new Float32Array(0);
  const m = Math.round(margin * rate);
  return samples.slice(Math.max(0, a - m), Math.min(samples.length, b + 1 + m));
}

/** Catmull-Rom resampling (speech comes at 24 kHz, the video's audio is 44.1 kHz). */
export function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input.slice();
  const n = Math.floor((input.length * to) / from);
  const out = new Float32Array(n);
  const at = (i: number) => input[Math.min(input.length - 1, Math.max(0, i))]!;
  for (let i = 0; i < n; i++) {
    const x = (i * from) / to;
    const k = Math.floor(x);
    const t = x - k;
    const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
    out[i] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }
  return out;
}

/** Brings a line to the speech loudness target without letting its peak pass VOICE_PEAK. */
export function normalizeVoice(samples: Float32Array): Float32Array {
  let sum = 0;
  let peak = 0;
  for (const s of samples) { sum += s * s; peak = Math.max(peak, Math.abs(s)); }
  if (peak === 0) return samples.slice();
  const rms = Math.sqrt(sum / samples.length);
  const gain = Math.min(VOICE_RMS / rms, VOICE_PEAK / peak);
  return samples.map((s) => s * gain);
}

const smooth = (x: number) => x * x * (3 - 2 * x);

/** Joins lines whose gap is too short for the music to come back up and down again (no pumping). */
export function duckSpans(spans: readonly { start: number; end: number }[]): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && s.start - last.end < DUCK_ATTACK + DUCK_RELEASE) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/** Music gain at time t: 1, or DUCK while a line plays, with smooth ramps before and after. */
export function duckGain(t: number, spans: readonly { start: number; end: number }[]): number {
  let g = 1;
  for (const s of spans) {
    let v = 1;
    if (t >= s.start && t <= s.end) v = DUCK;
    else if (t < s.start && t > s.start - DUCK_ATTACK) v = DUCK + (1 - DUCK) * smooth((s.start - t) / DUCK_ATTACK);
    else if (t > s.end && t < s.end + DUCK_RELEASE) v = DUCK + (1 - DUCK) * smooth((t - s.end) / DUCK_RELEASE);
    g = Math.min(g, v);
  }
  return g;
}

export interface PlacedLine { start: number; samples: Float32Array }

/**
 * Mixes the lines (mono, SAMPLE_RATE, already normalised) over the music (interleaved stereo, or none).
 * Returns interleaved stereo of `seconds`. If the sum would pass MIX_PEAK, the whole mix is turned down
 * (one gain for everything), so nothing clips and nothing is distorted.
 */
export function mixVoiceover(music: Float32Array | undefined, seconds: number, lines: readonly PlacedLine[]): Float32Array {
  const n = Math.ceil(seconds * SAMPLE_RATE);
  const out = new Float32Array(n * 2);
  const spans = duckSpans(lines.map((l) => ({ start: l.start, end: l.start + l.samples.length / SAMPLE_RATE })));
  if (music) {
    for (let i = 0; i < n && i * 2 + 1 < music.length; i++) {
      const g = duckGain(i / SAMPLE_RATE, spans);
      out[i * 2] = music[i * 2]! * g;
      out[i * 2 + 1] = music[i * 2 + 1]! * g;
    }
  }
  for (const l of lines) {
    const at = Math.round(l.start * SAMPLE_RATE);
    for (let j = 0; j < l.samples.length && at + j < n; j++) {
      if (at + j < 0) continue;
      out[(at + j) * 2] = out[(at + j) * 2]! + l.samples[j]!;
      out[(at + j) * 2 + 1] = out[(at + j) * 2 + 1]! + l.samples[j]!;
    }
  }
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  if (peak > MIX_PEAK) {
    const g = MIX_PEAK / peak;
    for (let i = 0; i < out.length; i++) out[i] = out[i]! * g;
  }
  return out;
}

export interface Subtitle { start: number; end: number; text: string }

/** Characters per subtitle row, and rows per subtitle (common subtitle guidelines). */
export const SRT_ROW = 42;
const SRT_ROWS = 2;

function wrap(text: string, width: number): string[] {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (row && row.length + 1 + word.length > width) { rows.push(row); row = word; } else row = row ? `${row} ${word}` : word;
  }
  if (row) rows.push(row);
  return rows;
}

function stamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const p = (v: number, w = 2) => String(v).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
}

/**
 * SubRip subtitles. A line longer than two rows is split into several subtitles, each shown for a share
 * of the line's time that matches its share of the characters.
 */
export function toSrt(subs: readonly Subtitle[]): string {
  const blocks: string[] = [];
  for (const s of [...subs].sort((a, b) => a.start - b.start)) {
    const rows = wrap(s.text.trim(), SRT_ROW);
    const groups: string[][] = [];
    for (let i = 0; i < rows.length; i += SRT_ROWS) groups.push(rows.slice(i, i + SRT_ROWS));
    const total = groups.reduce((a, g) => a + g.join(' ').length, 0);
    let t = s.start;
    for (const g of groups) {
      const end = g === groups.at(-1) ? s.end : t + ((s.end - s.start) * g.join(' ').length) / total;
      blocks.push(`${blocks.length + 1}\n${stamp(t)} --> ${stamp(end)}\n${g.join('\n')}\n`);
      t = end;
    }
  }
  return blocks.join('\n');
}
