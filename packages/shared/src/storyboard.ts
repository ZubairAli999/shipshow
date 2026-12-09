// storyboard.json: the agent → renderer contract (docs/STORYBOARD.md).
import { z } from 'zod';
import { AUDIENCES, INDUSTRIES, MOODS, PURPOSES, SCENE_CODES, TYPE_IDS } from './labels.js';
import { ICON_NAMES } from './scenes.js';
import { voiceoverSchema } from './voice.js';

export const STORYBOARD_VERSION = 1;
export const SUPPORTED_VERSIONS = [1] as const;

export const LIMITS = {
  name: 30, pitch: 60, hook: 40, screenshotCaption: 40, screenshots: 6,
  featuresMin: 2, featuresMax: 5, feature: 40, techStack: 8, techItem: 20,
  codeLines: 8, codeLineChars: 52, flowMin: 2, flowMax: 5, flowStep: 24,
  numbers: 4, numberLabel: 20, numberValue: 12, chatMin: 2, chatMax: 6, chatText: 90,
  ctaText: 30, releaseVersion: 20,
} as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex colour like #0FA3A3');
const relPath = z.string().min(1).refine((p) => !p.includes('\0'), 'invalid path');

export const storyboardSchema = z.strictObject({
  version: z.number().int(),
  input: z.strictObject({
    /** Absolute path. All other paths in the storyboard are relative to it. */
    root: z.string().min(1),
    kind: z.enum(['project', 'image', 'both']),
    /** The input image, relative to root (kind "image" or "both"). */
    image: relPath.optional(),
  }),
  project: z.strictObject({
    name: text(LIMITS.name),
    pitch: text(LIMITS.pitch),
    hook: text(LIMITS.hook).optional(),
    logo: relPath.optional(),
    screenshots: z.array(z.strictObject({ path: relPath, caption: text(LIMITS.screenshotCaption).optional() }))
      .max(LIMITS.screenshots).default([]),
    links: z.strictObject({ primary: z.url().optional(), repo: z.url().optional() }).optional(),
  }),
  labels: z.strictObject({
    type: z.enum(TYPE_IDS as [string, ...string[]]),
    purpose: z.enum(PURPOSES),
    industry: z.enum(INDUSTRIES),
    audience: z.enum(AUDIENCES),
  }),
  /** A "what's new" video: the version is shown as a badge, and the features are the changes in it. */
  release: z.strictObject({
    version: text(LIMITS.releaseVersion),
    previous: text(LIMITS.releaseVersion).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date like 2024-05-01')
      .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'not a real date')
      .optional(),
  }).optional(),
  scene: z.enum(SCENE_CODES),
  content: z.strictObject({
    features: z.array(z.strictObject({
      text: text(LIMITS.feature),
      icon: z.enum(ICON_NAMES).optional(),
      /** Index into project.screenshots to show with this feature. */
      screenshot: z.number().int().min(0).optional(),
    })).min(LIMITS.featuresMin).max(LIMITS.featuresMax),
    techStack: z.array(text(LIMITS.techItem)).max(LIMITS.techStack).default([]),
    code: z.strictObject({
      language: z.string().min(1).max(20),
      snippet: z.string().min(1),
    }).optional(),
    flow: z.array(text(LIMITS.flowStep)).min(LIMITS.flowMin).max(LIMITS.flowMax).optional(),
    numbers: z.array(z.strictObject({ label: text(LIMITS.numberLabel), value: text(LIMITS.numberValue) }))
      .min(1).max(LIMITS.numbers).optional(),
    chat: z.array(z.strictObject({ from: z.enum(['user', 'bot']), text: text(LIMITS.chatText) }))
      .min(LIMITS.chatMin).max(LIMITS.chatMax).optional(),
  }),
  cta: z.strictObject({ text: text(LIMITS.ctaText), url: z.url().optional() }),
  style: z.strictObject({
    primary: hex.optional(),
    accent: hex.optional(),
    mood: z.enum(MOODS).optional(),
    music: z.boolean().default(true),
  }).default({ music: true }),
  /** Optional spoken lines for the walkthrough reel; each line is a fact with a source. */
  voiceover: voiceoverSchema.optional(),
  outputs: z.strictObject({
    post: z.enum(['4:5', '1:1']).default('4:5'),
    reels: z.union([z.literal(1), z.literal(2)]).default(2),
    image: z.boolean().default(true),
    /** LinkedIn carousel: carousel/slide-NN.png and carousel-linkedin.pdf (4:5 slides). */
    carousel: z.boolean().default(false),
  }).default({ post: '4:5', reels: 2, image: true, carousel: false }),
  /** Where each fact came from: "README.md#L12", "package.json#name", "image", or "user". */
  sources: z.record(z.string(), z.string().min(1)),
  /** Field paths the user wrote or chose themselves, e.g. "scene" or "project.pitch". */
  userProvided: z.array(z.string()).default([]),
});

export type Storyboard = z.infer<typeof storyboardSchema>;
export type StoryboardInput = z.input<typeof storyboardSchema>;
