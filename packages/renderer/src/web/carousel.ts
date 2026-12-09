// The LinkedIn carousel page (2D, 1080×1350). The Node renderer calls window.carousel.load(payload) once,
// then show(i) and takes a screenshot for every slide. Slides show only storyboard content, set with
// textContent (never parsed as HTML); screenshots are the project's real images, never drawn UI.
import {
  CAROUSEL_SIZE, INDUSTRY_INFO, linkLabel, planCarousel, resolveCarouselTheme, slidePalette,
  type CarouselSlide, type CarouselTheme, type SlidePalette, type Storyboard,
} from '@shipshow/shared';
import { ICONS } from './generated/icons.js';

export interface CarouselPayload {
  storyboard: Storyboard;
  /** URLs served by the local renderer server, in project.screenshots order. */
  shots: string[];
  logo?: string;
  /** The cover: the 3D still (image composition, cover variant) as a data URL. */
  cover?: string;
}

export interface SlideResult { kind: CarouselSlide['kind']; overflow: boolean }

const W = CAROUSEL_SIZE.width;
const CONTENT_W = W - 160;
const CONTENT_H = 1002;

let state: { p: CarouselPayload; slides: CarouselSlide[]; theme: CarouselTheme } | undefined;

function el(tag: string, cls: string, parent: HTMLElement, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) setText(e, text);
  parent.appendChild(e);
  return e;
}

/** Sets text (never parsed as HTML). Hyphenated words ("to-do") are kept on one line where they fit. */
function setText(e: HTMLElement, text: string): void {
  e.textContent = '';
  for (const part of text.split(/(\s+)/)) {
    if (/\S-\S/.test(part)) el('span', 'nb', e, undefined).textContent = part;
    else if (part) e.appendChild(document.createTextNode(part));
  }
}

function img(cls: string, parent: HTMLElement, src: string): HTMLImageElement {
  const i = el('img', cls, parent) as HTMLImageElement;
  i.alt = '';
  i.src = src;
  return i;
}

function iconSvg(name: string | undefined, sb: Storyboard): string {
  const fallback = INDUSTRY_INFO[sb.labels.industry].icons[0] ?? 'sparkles';
  return ICONS[name ?? ''] ?? ICONS[fallback] ?? ICONS.sparkles ?? '';
}

const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';

/**
 * The largest font size (max → min, in steps of 2) at which `e` stays within `lines` lines and its width.
 * Below that, long words are allowed to break so nothing is ever cut off.
 */
function fit(e: HTMLElement, max: number, min: number, lines: number, lineHeight: number): number {
  const ok = (s: number) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height <= s * lineHeight * lines + 2;
  const sizes: number[] = [];
  for (let s = max; s >= min; s -= 2) sizes.push(s);
  if (sizes.at(-1) !== min) sizes.push(min);
  const tryAll = (): number | undefined => sizes.find((s) => { e.style.fontSize = `${s}px`; return ok(s); });
  let found = tryAll();
  if (found === undefined && e.querySelector('.nb')) {
    // A hyphenated word is too long for one line: let it break at its hyphen.
    for (const n of e.querySelectorAll<HTMLElement>('.nb')) n.style.whiteSpace = 'normal';
    found = tryAll();
  }
  if (found !== undefined) return found;
  e.style.overflowWrap = 'anywhere';
  return min;
}

/** Shrink a nowrap element until its content (with padding) is at most `width` wide; below `min` it wraps. */
function fitWidth(e: HTMLElement, max: number, min: number, width: number): number {
  const wide = () => Math.max(e.scrollWidth, e.getBoundingClientRect().width) > width + 1;
  let s = max;
  e.style.fontSize = `${s}px`;
  while (s > min && wide()) { s -= 2; e.style.fontSize = `${s}px`; }
  if (wide()) { e.style.whiteSpace = 'normal'; e.style.overflowWrap = 'anywhere'; }
  return s;
}

function setPalette(slide: HTMLElement, pal: SlidePalette, light: boolean): void {
  const vars: Record<string, string> = {
    '--bg-top': pal.bgTop, '--bg-bottom': pal.bgBottom, '--text': pal.text, '--muted': pal.muted,
    '--accent-text': pal.accentText, '--card': pal.card, '--card-border': pal.cardBorder,
    '--tile': pal.tile, '--tile-text': pal.tileText, '--button': pal.button, '--button-text': pal.buttonText,
    '--track': light ? 'rgba(11,15,20,0.12)' : 'rgba(255,255,255,0.18)',
  };
  for (const [k, v] of Object.entries(vars)) slide.style.setProperty(k, v);
}

/** A soft light in one corner, away from the middle of the text, so contrast holds. */
function glow(slide: HTMLElement, color: string, light: boolean): void {
  const g = el('div', 'glow', slide);
  const size = 1100;
  Object.assign(g.style, {
    left: `${W - size * 0.55}px`, top: `${1350 - size * 0.5}px`, width: `${size}px`, height: `${size}px`,
    background: `radial-gradient(closest-side, ${color}${light ? '1F' : '2E'}, ${color}00)`,
  });
}

function header(slide: HTMLElement, sb: Storyboard, logo: string | undefined, page: string): void {
  const h = el('div', 'header', slide);
  if (logo) img('header-logo', h, logo);
  el('div', 'header-name', h, sb.project.name);
  el('div', 'header-page', h, page);
}

function footer(slide: HTMLElement, index: number, count: number, swipe: boolean, page?: string): void {
  const f = el('div', 'footer', slide);
  if (page) el('div', 'header-page', f, page);
  const track = el('div', 'progress', f);
  el('div', 'progress-fill', track).style.width = `${((index + 1) / count) * 100}%`;
  if (swipe) {
    const s = el('div', 'swipe', f, 'Swipe');
    s.insertAdjacentHTML('beforeend', ARROW);
  }
}

function buildSlide(root: HTMLElement, i: number): HTMLElement {
  if (!state) throw new Error('load() first');
  const { p, slides, theme } = state;
  const sb = p.storyboard;
  const slide = slides[i];
  if (!slide) throw new Error(`No slide ${i}`);
  const pal = slidePalette(theme, slide);
  const light = pal === theme.body && theme.light;
  const page = `${i + 1}/${slides.length}`;
  const s = el('div', `slide ${slide.kind}`, root);
  setPalette(s, pal, light);

  if (slide.kind === 'cover') {
    if (p.cover) img('cover-img', s, p.cover);
    footer(s, i, slides.length, true, page);
    return s;
  }

  glow(s, light ? theme.body.tile : (sb.style.accent ?? INDUSTRY_INFO[sb.labels.industry].accent), light);
  header(s, sb, p.logo, page);
  const c = el('div', 'content', s);

  switch (slide.kind) {
    case 'hook': {
      el('div', 'bar', c);
      fit(el('div', 'hook-text', c, sb.project.hook ?? ''), 124, 64, 5, 1.08);
      break;
    }
    case 'feature': {
      const feat = sb.content.features[slide.index]!;
      const shotUrl = slide.screenshot !== undefined ? p.shots[slide.screenshot] : undefined;
      if (shotUrl) {
        const head = el('div', 'shot-head', c);
        const t = el('div', 'tile', head);
        Object.assign(t.style, { width: '112px', height: '112px', borderRadius: '30px' });
        t.innerHTML = iconSvg(feat.icon, sb);
        fit(el('div', 'feature-text', head, feat.text), 68, 44, 3, 1.1);
        const wrap = el('div', 'shot-wrap', c);
        img('shot', wrap, shotUrl);
        const caption = sb.project.screenshots[slide.screenshot!]?.caption;
        if (caption) fit(el('div', 'caption', c, caption), 40, 40, 2, 1.25);
      } else {
        const t = el('div', 'tile', c);
        Object.assign(t.style, { width: '232px', height: '232px', borderRadius: '60px' });
        t.innerHTML = iconSvg(feat.icon, sb);
        fit(el('div', 'feature-text', c, feat.text), 108, 52, 4, 1.1);
      }
      break;
    }
    case 'tech': {
      fit(el('div', 'heading', c, 'Built with'), 80, 56, 1, 1.1);
      const chips = el('div', 'chips', c);
      for (const t of sb.content.techStack) el('div', 'chip', chips, t);
      const room = CONTENT_H - 80 * 1.1 - 64;
      let size = 56;
      chips.style.fontSize = `${size}px`;
      const fits = () => chips.scrollHeight <= room && [...chips.children].every((ch) => (ch as HTMLElement).getBoundingClientRect().width <= CONTENT_W + 1);
      while (!fits() && size > 40) { size -= 2; chips.style.fontSize = `${size}px`; }
      break;
    }
    case 'numbers': {
      const nums = sb.content.numbers ?? [];
      fit(el('div', 'heading', c, 'By the numbers'), 80, 56, 1, 1.1);
      const grid = el('div', 'numbers', c);
      const cols = nums.length === 4 ? 2 : 1;
      grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
      const maxValue = nums.length === 1 ? 200 : nums.length === 2 ? 150 : nums.length === 3 ? 100 : 112;
      const inner = (CONTENT_W - (cols - 1) * 32) / cols - 96 - 6;
      const cells = nums.map((n) => {
        const card = el('div', 'number', grid);
        const v = el('div', 'number-value', card, n.value);
        el('div', 'number-label', card, n.label);
        return v;
      });
      // One size for every value, so no number looks bigger (more important) than another.
      const size = Math.min(...cells.map((v) => fitWidth(v, maxValue, 40, inner)));
      for (const v of cells) { v.style.fontSize = `${size}px`; v.style.whiteSpace = 'nowrap'; }
      break;
    }
    case 'flow': {
      const steps = sb.content.flow ?? [];
      fit(el('div', 'heading', c, 'How it works'), 80, 56, 1, 1.1);
      const list = el('div', 'steps', c);
      const gap = steps.length >= 5 ? 44 : 60;
      list.style.gap = `${gap}px`;
      const texts = steps.map((text, k) => {
        const row = el('div', 'step', list);
        el('div', 'step-dot', row, String(k + 1));
        return el('div', 'step-text', row, text);
      });
      const size = Math.min(...texts.map((t) => fit(t, 56, 40, 2, 1.15)));
      for (const t of texts) t.style.fontSize = `${size}px`;
      // A line joins the step circles (list is position: relative, so offsets are inside it).
      const rows = [...list.children] as HTMLElement[];
      const top = rows[0]!.offsetTop + rows[0]!.offsetHeight / 2;
      const last = rows.at(-1)!;
      const line = el('div', 'step-line', list);
      Object.assign(line.style, { top: `${top}px`, height: `${last.offsetTop + last.offsetHeight / 2 - top}px` });
      break;
    }
    case 'cta': {
      c.classList.add('cta-content');
      if (p.logo) img('cta-logo', c, p.logo);
      fit(el('div', 'cta-name', c, sb.project.name), 100, 56, 2, 1.05);
      fit(el('div', 'cta-pitch', c, sb.project.pitch), 44, 40, 3, 1.25);
      const btn = el('div', 'cta-button', c, sb.cta.text);
      btn.style.whiteSpace = 'nowrap';
      fitWidth(btn, 52, 40, CONTENT_W);
      const url = sb.cta.url ?? sb.project.links?.primary ?? sb.project.links?.repo;
      if (url) {
        const link = el('div', 'cta-link', c, linkLabel(url));
        link.style.whiteSpace = 'nowrap';
        fitWidth(link, 44, 40, CONTENT_W);
      }
      break;
    }
  }
  footer(s, i, slides.length, false);
  return s;
}

/**
 * A screenshot gets the largest size that fits the room left under the feature text (whole image, never
 * cropped; at most 2× its own size so it stays sharp), then the slide's content is centred as one block.
 */
function sizeShots(s: HTMLElement): void {
  for (const im of s.querySelectorAll<HTMLImageElement>('img.shot')) {
    const wrap = im.parentElement!;
    const room = { w: wrap.clientWidth, h: wrap.clientHeight };
    const nw = im.naturalWidth || 1, nh = im.naturalHeight || 1;
    const k = Math.min(room.w / nw, room.h / nh, 2);
    Object.assign(im.style, { width: `${Math.floor(nw * k)}px`, height: `${Math.floor(nh * k)}px`, maxWidth: 'none', maxHeight: 'none' });
    wrap.style.flex = 'none';
  }
}

async function load(p: CarouselPayload): Promise<{ count: number; kinds: string[] }> {
  const faces = ['500 40px Inter', '600 40px Inter', '700 40px Inter', '800 40px Inter'];
  await Promise.all(faces.map((f) => document.fonts.load(f)));
  await document.fonts.ready;
  const slides = planCarousel(p.storyboard);
  state = { p, slides, theme: resolveCarouselTheme(p.storyboard) };
  return { count: slides.length, kinds: slides.map((s) => s.kind) };
}

async function show(i: number): Promise<SlideResult> {
  const root = document.getElementById('app')!;
  root.replaceChildren();
  const s = buildSlide(root, i);
  await Promise.all([...s.querySelectorAll('img')].map((im) => im.decode().catch(() => undefined)));
  sizeShots(s);
  const content = s.querySelector<HTMLElement>('.content');
  const overflow = !!content && (content.scrollHeight > content.clientHeight + 1 || content.scrollWidth > content.clientWidth + 1);
  return { kind: state!.slides[i]!.kind, overflow };
}

declare global {
  interface Window { carousel: { load: typeof load; show: typeof show } }
}
window.carousel = { load, show };
