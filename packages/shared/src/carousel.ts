// LinkedIn carousel (docs/OUTPUTS.md): which slides, in which order, and their colours. Pure functions of
// the storyboard, shared by the carousel page and the Node renderer. Slides only show storyboard content.
import { contrast, darkenUntil, lightenUntil, shade } from './color.js';
import type { Storyboard } from './storyboard.js';
import { MIN_CONTRAST, resolveTheme } from './theme.js';

export const CAROUSEL_SIZE = { width: 1080, height: 1350 } as const;
export const CAROUSEL_DIR = 'carousel';
export const CAROUSEL_PDF = 'carousel-linkedin.pdf';

export type CarouselSlide =
  | { kind: 'cover' }
  | { kind: 'hook' }
  | { kind: 'feature'; index: number; screenshot?: number }
  | { kind: 'tech' }
  | { kind: 'numbers' }
  | { kind: 'flow' }
  | { kind: 'cta' };

/** Cover, hook, one slide per feature, tech stack, numbers, flow, call to action: only what the storyboard has. */
export function planCarousel(sb: Storyboard): CarouselSlide[] {
  const slides: CarouselSlide[] = [{ kind: 'cover' }];
  if (sb.project.hook) slides.push({ kind: 'hook' });
  sb.content.features.forEach((f, index) => {
    const shot = f.screenshot !== undefined && f.screenshot < sb.project.screenshots.length ? f.screenshot : undefined;
    slides.push(shot === undefined ? { kind: 'feature', index } : { kind: 'feature', index, screenshot: shot });
  });
  if (sb.content.techStack.length > 0) slides.push({ kind: 'tech' });
  if (sb.content.numbers?.length) slides.push({ kind: 'numbers' });
  if (sb.content.flow?.length) slides.push({ kind: 'flow' });
  slides.push({ kind: 'cta' });
  return slides;
}

export function slideFileName(index: number): string {
  return `slide-${String(index + 1).padStart(2, '0')}.png`;
}

/** Sites where the path names the project (github.com/user/repo): keep the first two path parts. */
const SHARED_HOSTS = ['github.com', 'gitlab.com', 'bitbucket.org', 'codeberg.org', 'npmjs.com', 'pypi.org', 'huggingface.co'];

/** The link as people type it: the host (no scheme, no "www."), plus the project path on shared sites. */
export function linkLabel(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  const host = u.hostname.replace(/^www\./, '');
  if (!SHARED_HOSTS.includes(host)) return host;
  const parts = u.pathname.split('/').filter(Boolean).slice(0, 2);
  return [host, ...parts].join('/');
}

/** Colours for one slide. Every text colour passes 4.5:1 on bgTop, bgBottom and card. */
export interface SlidePalette {
  bgTop: string;
  bgBottom: string;
  text: string;
  muted: string;
  /** Coloured text: numbers, step numbers, the page label. */
  accentText: string;
  card: string;
  cardBorder: string;
  /** Icon tiles and step circles (with tileText on them). */
  tile: string;
  tileText: string;
  button: string;
  buttonText: string;
}

export interface CarouselTheme {
  /** Calm mood → light content slides; energetic / techy → dark. Cover and last slide are always dark. */
  light: boolean;
  body: SlidePalette;
  bookend: SlidePalette;
}

const INK = '#0B0F14';
const WHITE = '#FFFFFF';

function darkPalette(sb: Pick<Storyboard, 'style' | 'labels'>): SlidePalette {
  const t = resolveTheme(sb);
  const card = shade(t.bgTop, 0.09);
  // The card is the lightest dark surface: text that passes on it passes on both gradient ends too.
  const lightest = [t.bgTop, card].reduce((a, b) => (contrast(a, WHITE) < contrast(b, WHITE) ? a : b));
  const muted = contrast(t.textMuted, lightest) >= MIN_CONTRAST + 0.5 ? t.textMuted : '#F1F5F9';
  return {
    bgTop: t.bgTop, bgBottom: t.bgBottom, text: WHITE, muted,
    accentText: lightenUntil(t.accent, lightest, MIN_CONTRAST + 0.5),
    card, cardBorder: shade(t.bgTop, 0.2),
    tile: t.button, tileText: t.buttonText,
    button: t.button, buttonText: t.buttonText,
  };
}

function lightPalette(sb: Pick<Storyboard, 'style' | 'labels'>): SlidePalette {
  const t = resolveTheme(sb);
  const bgTop = lightenUntil(shade(t.primary, 0.94), INK, 15);
  const bgBottom = lightenUntil(shade(t.primary, 0.86), INK, 13);
  // bgBottom is the darkest light surface: text that passes there passes on the white card too.
  const tile = darkenUntil(t.primary, WHITE, MIN_CONTRAST + 0.5);
  return {
    bgTop, bgBottom, text: INK,
    muted: darkenUntil('#4B5563', bgBottom, MIN_CONTRAST + 0.5),
    accentText: darkenUntil(t.primary, bgBottom, MIN_CONTRAST + 0.5),
    card: WHITE, cardBorder: shade(t.primary, 0.78),
    tile, tileText: WHITE,
    button: tile, buttonText: WHITE,
  };
}

export function resolveCarouselTheme(sb: Pick<Storyboard, 'style' | 'labels'>): CarouselTheme {
  const light = resolveTheme(sb).mood === 'calm';
  const bookend = darkPalette(sb);
  return { light, body: light ? lightPalette(sb) : bookend, bookend };
}

/** The palette a slide uses. */
export function slidePalette(theme: CarouselTheme, slide: CarouselSlide): SlidePalette {
  return slide.kind === 'cover' || slide.kind === 'cta' ? theme.bookend : theme.body;
}
