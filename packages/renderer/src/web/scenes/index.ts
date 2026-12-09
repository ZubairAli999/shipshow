import type { SceneCode } from '@shipshow/shared';
import type { SceneBuilder } from './common.js';
import { s5Terminal, s6CodeWindows } from './code.js';
import { s1Laptop, s2Phones, s3Monitor, s4Device, s11Plugin } from './devices.js';
import { s7Flow, s8Blocks, s9Charts } from './diagrams.js';
import { logoReveal } from './logo.js';
import { s10Gallery, s12Chat, s13Turntable, s14FlyThrough, s15Book } from './media.js';

export const SCENE_BUILDERS: Record<SceneCode, SceneBuilder> = {
  S1: s1Laptop, S2: s2Phones, S3: s3Monitor, S4: s4Device, S5: s5Terminal, S6: s6CodeWindows,
  S7: s7Flow, S8: s8Blocks, S9: s9Charts, S10: s10Gallery, S11: s11Plugin, S12: s12Chat,
  S13: s13Turntable, S14: s14FlyThrough, S15: s15Book, S16: logoReveal,
};
