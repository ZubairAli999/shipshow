// Timelines for every output (docs/OUTPUTS.md §2). Pure functions of the storyboard,
// shared by the browser scenes and the Node renderer.
import type { Storyboard } from './storyboard.js';

export const FPS = 30;

export type CompositionId = 'walkthrough' | 'teaser' | 'post' | 'image';
export type BeatName = 'hook' | 'reveal' | 'features' | 'tech' | 'cta' | 'title' | 'wow' | 'hero';

export interface Beat { name: BeatName; start: number; end: number }

export interface FeatureSlot { index: number; start: number; end: number }

export interface Framing {
  kind: 'reel' | 'post' | 'image';
  width: number;
  height: number;
  /** Areas kept free of text and the main object (social app buttons). Pixels. */
  safe: { top: number; bottom: number; left: number; right: number };
}

export interface CompositionPlan {
  id: CompositionId;
  framing: Framing;
  duration: number;
  beats: Beat[];
  /** Which features appear, and when. */
  features: FeatureSlot[];
  /** The time used for the still image (and as the hero moment). */
  heroTime: number;
  /** The post video fades its last second back to its first frame so it loops. */
  loops: boolean;
}

export const REEL_FRAMING: Framing = { kind: 'reel', width: 1080, height: 1920, safe: { top: 270, bottom: 380, left: 70, right: 130 } };
export const POST_FRAMINGS: Record<'4:5' | '1:1', Framing> = {
  '4:5': { kind: 'post', width: 1080, height: 1350, safe: { top: 60, bottom: 60, left: 60, right: 60 } },
  '1:1': { kind: 'post', width: 1080, height: 1080, safe: { top: 50, bottom: 50, left: 50, right: 50 } },
};
export const IMAGE_FRAMING: Framing = { kind: 'image', width: 1080, height: 1350, safe: { top: 60, bottom: 60, left: 60, right: 60 } };

function sequence(parts: [BeatName, number][]): Beat[] {
  let at = 0;
  return parts.filter(([, d]) => d > 0).map(([name, d]) => {
    const b = { name, start: at, end: at + d };
    at += d;
    return b;
  });
}

/** The walkthrough gives every feature the same time; 2–4 features share 12 s, 5 features get 3 s each. */
export function featureSeconds(count: number): number {
  return count <= 4 ? 12 / Math.max(1, count) : 3;
}

export function planComposition(sb: Storyboard, id: CompositionId): CompositionPlan {
  const features = sb.content.features;
  if (id === 'walkthrough') {
    const per = featureSeconds(features.length);
    const beats = sequence([
      ['hook', 2], ['reveal', 3], ['features', per * features.length],
      ['tech', sb.content.techStack.length > 0 ? 3 : 0], ['cta', 4],
    ]);
    const fStart = beats.find((b) => b.name === 'features')?.start ?? 5;
    return {
      id, framing: REEL_FRAMING, duration: beats.at(-1)?.end ?? 0, beats, loops: false,
      features: features.map((_, i) => ({ index: i, start: fStart + i * per, end: fStart + (i + 1) * per })),
      heroTime: 4.5,
    };
  }
  if (id === 'teaser') {
    const beats = sequence([['hook', 2], ['wow', 7], ['cta', 3]]);
    return { id, framing: REEL_FRAMING, duration: 12, beats, loops: false, features: [{ index: 0, start: 3, end: 9 }], heroTime: 5 };
  }
  if (id === 'post') {
    const shown = features.slice(0, 3);
    const per = 6 / shown.length;
    const beats = sequence([['title', 3], ['features', 6], ['cta', 3]]);
    return {
      id, framing: POST_FRAMINGS[sb.outputs.post], duration: 12, beats, loops: true,
      features: shown.map((_, i) => ({ index: i, start: 3 + i * per, end: 3 + (i + 1) * per })),
      heroTime: 2.6,
    };
  }
  return { id, framing: IMAGE_FRAMING, duration: 0, beats: [{ name: 'hero', start: 0, end: 1 }], features: [], heroTime: 0, loops: false };
}

export function compositionsFor(sb: Storyboard): CompositionId[] {
  const list: CompositionId[] = ['post', 'walkthrough'];
  if (sb.outputs.reels === 2) list.push('teaser');
  if (sb.outputs.image) list.push('image');
  return list;
}

export function beatAt(plan: CompositionPlan, t: number): Beat {
  return plan.beats.find((b) => t >= b.start && t < b.end) ?? plan.beats.at(-1) ?? { name: 'hero', start: 0, end: 1 };
}

export function frameCount(plan: CompositionPlan): number {
  return Math.max(1, Math.round(plan.duration * FPS));
}
