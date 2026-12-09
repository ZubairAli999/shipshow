import { describe, expect, it } from 'vitest';
import {
  type FileChecker, estimateSpeechSeconds, planComposition, storyboardSchema, validateStoryboard, VOICE_LIMITS,
} from '../src/index.js';

const files: FileChecker = {
  check(_root, rel) {
    if (rel === '.') return { ok: true, abs: '/p', isFile: false };
    return ['README.md', 'package.json'].includes(rel) ? { ok: true, abs: `/p/${rel}`, isFile: true } : { ok: false, reason: `"${rel}" does not exist` };
  },
};

type Line = { beat: string; feature?: number; text: string };

function sb(lines: Line[], extra: { sources?: Record<string, string>; userProvided?: string[]; techStack?: string[] } = {}) {
  return {
    version: 1,
    input: { root: '/p', kind: 'project' },
    project: { name: 'PillPal', pitch: 'A pill reminder for families' },
    labels: { type: '1', purpose: 'portfolio', industry: 'health', audience: 'public' },
    scene: 'S1',
    content: { features: [{ text: 'Dose reminders' }, { text: 'Family schedule' }, { text: 'Refill alerts' }], techStack: extra.techStack ?? ['TypeScript'] },
    cta: { text: 'See the code' },
    voiceover: { voice: 'bf_emma', lines },
    sources: {
      'project.name': 'package.json#name', 'project.pitch': 'README.md#L3',
      'content.features[0]': 'README.md#L7', 'content.features[1]': 'README.md#L8', 'content.features[2]': 'README.md#L9',
      'content.techStack': 'package.json',
      ...Object.fromEntries(lines.map((_, i) => [`voiceover.lines[${i}]`, 'README.md#L3'])),
      ...extra.sources,
    },
    userProvided: extra.userProvided ?? [],
  };
}

const good: Line[] = [
  { beat: 'hook', text: 'Never miss a dose again.' },
  { beat: 'features', feature: 1, text: 'Share one schedule with the whole family.' },
  { beat: 'cta', text: 'See the code.' },
];

describe('voiceover: validation', () => {
  it('accepts sourced lines', () => {
    const r = validateStoryboard(sb(good), files);
    expect(r.errors).toEqual([]);
    expect(r.storyboard?.voiceover?.voice).toBe('bf_emma');
  });

  it('is optional, and the voice defaults to af_heart', () => {
    const { voiceover: _, ...rest } = sb(good);
    expect(validateStoryboard(rest, files).ok).toBe(true);
    const s = sb(good) as Record<string, unknown>;
    s.voiceover = { lines: good };
    expect(storyboardSchema.parse(s).voiceover?.voice).toBe('af_heart');
  });

  it('needs a source (or userProvided) for every line', () => {
    const s = sb(good);
    delete (s.sources as Record<string, string>)['voiceover.lines[1]'];
    const r = validateStoryboard(s, files);
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('"voiceover.lines[1]" has no source');
    expect(validateStoryboard({ ...s, userProvided: ['voiceover.lines[1]'] }, files).ok).toBe(true);
    // A source must be real.
    const bad = sb(good, { sources: { 'voiceover.lines[0]': 'NOTES.md#L1' } });
    expect(validateStoryboard(bad, files).errors.join()).toContain('sources["voiceover.lines[0]"]');
  });

  it('rejects unknown voices, lines over 120 characters and a 10th line', () => {
    const s = sb(good) as ReturnType<typeof sb> & { voiceover: { voice: string } };
    s.voiceover.voice = 'af_nicole';
    expect(validateStoryboard(s, files).errors.join()).toMatch(/voiceover\.voice/);
    const long = validateStoryboard(sb([{ beat: 'hook', text: 'x'.repeat(VOICE_LIMITS.line + 1) }]), files);
    expect(long.errors.join()).toMatch(/voiceover\.lines\.0\.text/);
    const many = validateStoryboard(sb(Array.from({ length: 10 }, () => ({ beat: 'hook', text: 'Hi.' }))), files);
    expect(many.ok).toBe(false);
  });

  it('needs a valid feature index for "features" lines, and none elsewhere', () => {
    expect(validateStoryboard(sb([{ beat: 'features', text: 'Reminders.' }]), files).errors.join()).toMatch(/lines\[0\]\.feature: a "features" line needs/);
    expect(validateStoryboard(sb([{ beat: 'features', feature: 3, text: 'Reminders.' }]), files).errors.join()).toMatch(/index 3 but there are 3 features/);
    expect(validateStoryboard(sb([{ beat: 'hook', feature: 0, text: 'Hi.' }]), files).errors.join()).toMatch(/only "features" lines/);
  });

  it('allows one line per beat and per feature', () => {
    const r = validateStoryboard(sb([...good, { beat: 'hook', text: 'Again.' }]), files);
    expect(r.errors.join()).toMatch(/lines\[3\]: lines\[0\] is already spoken in "hook"/);
    const two = validateStoryboard(sb([{ beat: 'features', feature: 0, text: 'A.' }, { beat: 'features', feature: 1, text: 'B.' }]), files);
    expect(two.ok).toBe(true);
  });

  it('allows a tech line only with a tech stack', () => {
    expect(validateStoryboard(sb([{ beat: 'tech', text: 'Built with TypeScript.' }]), files).ok).toBe(true);
    const r = validateStoryboard(sb([{ beat: 'tech', text: 'Built with TypeScript.' }], { techStack: [] }), files);
    expect(r.errors.join()).toMatch(/needs content\.techStack/);
  });

  it('rejects lines that would make the walkthrough longer than 45 s', () => {
    const t = 'A long sentence about this project that goes on and on, far longer than anyone would like to hear in a reel ok.';
    const lines: Line[] = [
      { beat: 'hook', text: t }, { beat: 'reveal', text: t },
      { beat: 'features', feature: 0, text: t }, { beat: 'features', feature: 1, text: t }, { beat: 'features', feature: 2, text: t },
      { beat: 'tech', text: t }, { beat: 'cta', text: t },
    ];
    const r = validateStoryboard(sb(lines), files);
    expect(r.errors.join()).toMatch(/would last about \d+ s \(max 45 s\)/);
    // Shorter lines fit.
    expect(validateStoryboard(sb(lines.map((l) => ({ ...l, text: 'Short and clear.' }))), files).ok).toBe(true);
  });
});

describe('voiceover: timeline', () => {
  const base = storyboardSchema.parse(sb([
    { beat: 'hook', text: 'Never miss a dose again.' },
    { beat: 'reveal', text: 'Meet PillPal.' },
    { beat: 'features', feature: 1, text: 'Share one schedule with the whole family.' },
    { beat: 'cta', text: 'See the code.' },
  ]));

  it('is unchanged without spoken lengths', () => {
    const p = planComposition(base, 'walkthrough');
    expect(p.beats.map((b) => [b.name, b.end - b.start])).toEqual([['hook', 2], ['reveal', 3], ['features', 12], ['tech', 3], ['cta', 4]]);
    expect(p.voice).toBeUndefined();
    expect(p.heroTime).toBe(4.5);
  });

  it('stretches beats and feature slots to fit their lines, and keeps the defaults otherwise', () => {
    // hook 2.5 s → 2.9 s; reveal 1 s → default 3 s; feature 1 5 s → 5.4 s; cta 0.8 s → 4 s.
    const p = planComposition(base, 'walkthrough', [2.5, 1, 5, 0.8]);
    const len = Object.fromEntries(p.beats.map((b) => [b.name, Math.round((b.end - b.start) * 1000) / 1000]));
    expect(len).toEqual({ hook: 2.9, reveal: 3, features: 4 + 5.4 + 4, tech: 3, cta: 4 });
    expect(p.features.map((f) => Math.round((f.end - f.start) * 1000) / 1000)).toEqual([4, 5.4, 4]);
    for (let i = 1; i < p.features.length; i++) expect(p.features[i]!.start).toBeCloseTo(p.features[i - 1]!.end);
    expect(p.duration).toBeCloseTo(2.9 + 3 + 13.4 + 3 + 4);
    expect(p.heroTime).toBeCloseTo(5.4);
  });

  it('starts each line 0.2 s into its beat and ends it inside the beat', () => {
    const d = [2.5, 1, 5, 0.8];
    const p = planComposition(base, 'walkthrough', d);
    expect(p.voice).toHaveLength(4);
    const feature1 = p.features[1]!;
    const cue = p.voice!.find((c) => c.line === 2)!;
    expect(cue.start).toBeCloseTo(feature1.start + VOICE_LIMITS.lead);
    expect(cue.end).toBeCloseTo(cue.start + 5);
    expect(cue.slotEnd).toBeCloseTo(feature1.end);
    for (const c of p.voice!) expect(c.slotEnd - c.end).toBeGreaterThanOrEqual(VOICE_LIMITS.pad - VOICE_LIMITS.lead - 1e-9);
    // Cues are in time order.
    expect(p.voice!.map((c) => c.line)).toEqual([0, 1, 2, 3]);
  });

  it('only changes the walkthrough', () => {
    expect(planComposition(base, 'teaser', [9, 9, 9, 9]).duration).toBe(12);
    expect(planComposition(base, 'post', [9, 9, 9, 9]).duration).toBe(12);
  });

  it('estimates speech on the long side', () => {
    // 50 characters: Kokoro speaks this in about 3 s.
    expect(estimateSpeechSeconds('Meet PillPal, a simple pill reminder for families.')).toBeGreaterThan(3.4);
  });
});
