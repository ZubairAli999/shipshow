// Optional voiceover for the walkthrough reel (docs/OUTPUTS.md). The text comes from the agent and every
// line needs a source like any other fact; the renderer only speaks it.
import { z } from 'zod';

/** Kokoro-82M voices ShipShow downloads (Apache-2.0). Grades from the Kokoro voice list. */
export const VOICES = ['af_heart', 'am_michael', 'bf_emma', 'bm_george'] as const;
export type VoiceId = (typeof VOICES)[number];
export const VOICE_INFO: Record<VoiceId, string> = {
  af_heart: 'American English, female (warm, clear; the default)',
  am_michael: 'American English, male',
  bf_emma: 'British English, female',
  bm_george: 'British English, male',
};

/** The walkthrough beats a line can be spoken in. */
export const VOICE_BEATS = ['hook', 'reveal', 'features', 'tech', 'cta'] as const;

export const VOICE_LIMITS = {
  /** Characters per line. */
  line: 120,
  /** hook + reveal + 5 features + tech + cta. */
  lines: 9,
  /** The walkthrough with voice may grow up to this length. */
  maxReelSeconds: 45,
  /** A line starts this long after its beat starts. */
  lead: 0.2,
  /** A beat lasts at least the line + this (lead before, the rest after). */
  pad: 0.4,
  /**
   * Speaking rate used to estimate a line's length before it is spoken. The four voices at speed 1
   * measured 13–18 characters a second; a low number keeps the estimate on the long side.
   */
  charsPerSecond: 13,
} as const;

export const voiceoverSchema = z.strictObject({
  voice: z.enum(VOICES).default('af_heart'),
  lines: z.array(z.strictObject({
    beat: z.enum(VOICE_BEATS),
    /** For beat "features": index into content.features. */
    feature: z.number().int().min(0).optional(),
    text: z.string().trim().min(1).max(VOICE_LIMITS.line),
  })).min(1).max(VOICE_LIMITS.lines),
});

export type Voiceover = z.infer<typeof voiceoverSchema>;
export type VoiceLine = Voiceover['lines'][number];

/** Seconds a line will roughly take to speak (for validation before anything is spoken). */
export function estimateSpeechSeconds(text: string): number {
  return 0.3 + text.trim().length / VOICE_LIMITS.charsPerSecond;
}

/** Index of the line spoken in a beat (and feature), or -1. */
export function voiceLineFor(lines: readonly VoiceLine[], beat: VoiceLine['beat'], feature?: number): number {
  return lines.findIndex((l) => l.beat === beat && (beat !== 'features' || l.feature === feature));
}
