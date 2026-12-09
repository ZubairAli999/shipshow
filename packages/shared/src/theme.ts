// Turns style + industry into concrete colours that pass the 4.5:1 text contrast rule.
import { contrast, darkenUntil, readableOn, shade } from './color.js';
import { INDUSTRY_INFO, type Mood } from './labels.js';
import type { Storyboard } from './storyboard.js';

export interface Theme {
  primary: string;
  accent: string;
  /** Background gradient, top → bottom. White text on both passes 4.5:1. */
  bgTop: string;
  bgBottom: string;
  text: string;
  textMuted: string;
  card: string;
  cardText: string;
  button: string;
  buttonText: string;
  mood: Mood;
  warnings: string[];
}

export const MIN_CONTRAST = 4.5;

export function resolveTheme(sb: Pick<Storyboard, 'style' | 'labels'>): Theme {
  const info = INDUSTRY_INFO[sb.labels.industry];
  const primary = (sb.style.primary ?? info.primary).toUpperCase();
  const accent = (sb.style.accent ?? info.accent).toUpperCase();
  const warnings: string[] = [];

  const text = '#FFFFFF';
  // The background is the primary colour, darkened until white text passes with margin.
  const bgTop = darkenUntil(shade(primary, -0.35), text, MIN_CONTRAST + 1.5);
  const bgBottom = darkenUntil(shade(primary, -0.78), text, MIN_CONTRAST + 3);
  if (sb.style.primary && contrast(primary, text) < MIN_CONTRAST) {
    warnings.push(`style.primary ${primary} was darkened for the background so text keeps ${MIN_CONTRAST}:1 contrast.`);
  }

  // Buttons use the accent if it stands out from the background, otherwise the primary, otherwise white.
  const candidates = [accent, primary, '#FFFFFF'];
  const button = candidates.find((c) => contrast(c, bgTop) >= 3 && contrast(c, readableOn(c)) >= MIN_CONTRAST) ?? '#FFFFFF';
  if (button !== accent && sb.style.accent) {
    warnings.push(`style.accent ${accent} is too close to the background; the button uses ${button} instead.`);
  }

  return {
    primary, accent, bgTop, bgBottom, text,
    textMuted: '#E3ECF5',
    card: '#FFFFFF',
    cardText: '#0B0F14',
    button,
    buttonText: readableOn(button),
    mood: sb.style.mood ?? info.mood,
    warnings,
  };
}
