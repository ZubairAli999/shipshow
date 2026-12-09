// The text layer (DOM over the 3D canvas): hook, title, pitch, feature cards, tech badges, CTA.
// All text comes from the storyboard and is set with textContent (never parsed as HTML).
import { INDUSTRY_INFO, type CompositionPlan, type Storyboard, type Theme } from '@shipshow/shared';
import { easeOut, easeOutBack, ramp, window01 } from './anim.js';
import { ICONS } from './generated/icons.js';
import type { Layout, Rect } from './stage.js';
import { FONT, fitFont, makeCanvas, wrapText } from './textures.js';

function el(tag: string, cls: string, parent: HTMLElement): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
}

function place(e: HTMLElement, r: Rect): void {
  Object.assign(e.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

function show(e: HTMLElement, v: number, dy = 0, scale = 1): void {
  e.style.opacity = String(Math.max(0, Math.min(1, v)));
  e.style.transform = `translateY(${dy}px) scale(${scale})`;
  e.style.visibility = v <= 0.001 ? 'hidden' : 'visible';
}

export function iconSvg(name: string | undefined, sb: Storyboard): string {
  const fallback = INDUSTRY_INFO[sb.labels.industry].icons[0] ?? 'sparkles';
  return ICONS[name ?? ''] ?? ICONS[fallback] ?? ICONS.sparkles ?? '';
}

function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

/** "1.2.0" → "v1.2.0"; other version texts ("v2", "2024.05") are shown as written. */
export function versionLabel(version: string): string {
  return /^\d/.test(version) ? `v${version}` : version;
}

/** The release badge: "WHAT'S NEW" and the version, on solid colours so contrast never depends on the scene. */
function releaseBadge(parent: HTMLElement, version: string, size: number): HTMLElement {
  const b = el('div', 'rel-badge', parent);
  b.style.fontSize = `${size}px`;
  el('span', 'rel-label', b).textContent = "What's new";
  el('span', 'rel-version', b).textContent = versionLabel(version);
  return b;
}

export class Overlay {
  private readonly root: HTMLElement;
  private readonly hook: HTMLElement;
  private readonly title: HTMLElement;
  private readonly name: HTMLElement;
  private readonly pitch: HTMLElement;
  private readonly cards: HTMLElement[] = [];
  private readonly badges: HTMLElement;
  private readonly badgeItems: HTMLElement[] = [];
  private readonly cta: HTMLElement;
  private readonly chips: HTMLElement;
  private readonly glows: HTMLElement[] = [];
  /** Release only: the version badge in the title, and "New in vX" above the feature cards. */
  private readonly relBadge: HTMLElement | undefined;
  private readonly relHeading: HTMLElement | undefined;

  constructor(host: HTMLElement, private readonly sb: Storyboard, private readonly plan: CompositionPlan, theme: Theme, private readonly layout: Layout, logoUrl?: string, noChips = false) {
    const f = plan.framing;
    document.body.style.background = `linear-gradient(180deg, ${theme.bgTop} 0%, ${theme.bgBottom} 100%)`;
    const st = document.documentElement.style;
    st.setProperty('--text', theme.text);
    st.setProperty('--muted', theme.textMuted);
    st.setProperty('--card', theme.card);
    st.setProperty('--card-text', theme.cardText);
    st.setProperty('--accent', theme.button);
    st.setProperty('--accent-text', theme.buttonText);

    // Soft light behind the hero (kept away from the title so text contrast holds).
    for (const color of [theme.primary, theme.accent]) {
      const g = el('div', 'glow', host);
      g.style.background = `radial-gradient(closest-side, ${color}55, ${color}00)`;
      this.glows.push(g);
    }

    this.root = el('div', 'overlay', host);
    const big = f.kind === 'reel' ? 1 : f.kind === 'image' ? 1.05 : f.height === f.width ? 0.78 : 0.86;

    this.hook = el('div', 'hook', this.root);
    place(this.hook, layout.center);
    const release = sb.release;
    const relSize = Math.round(30 * big);
    if (release) releaseBadge(this.hook, release.version, Math.round(40 * big));
    const hookText = el('div', 'hook-text', this.hook);
    hookText.textContent = sb.project.hook ?? sb.project.name;
    hookText.style.fontSize = `${this.fit(hookText.textContent, 800, layout.center.w - 40, 132 * big, 64, 3)}px`;

    this.title = el('div', 'title', this.root);
    place(this.title, layout.title);
    // Badge height: the line plus the version pill's padding and the badge's own padding (page.html).
    const badgeRoom = release ? relSize * 1.9 + 14 : 0;
    if (release) this.relBadge = releaseBadge(this.title, release.version, relSize);
    this.name = el('div', 'name', this.title);
    this.name.textContent = sb.project.name;
    this.pitch = el('div', 'pitch', this.title);
    this.pitch.textContent = sb.project.pitch;
    // Pitch on one line if it fits at a readable size, else two lines; the name gets the rest of the height.
    const onePitch = this.fit(sb.project.pitch, 500, layout.title.w, 50 * big, 34, 1);
    const pitchLines = this.fits(sb.project.pitch, 500, layout.title.w, onePitch, 1) ? 1 : 2;
    const pitchSize = pitchLines === 1 ? onePitch : this.fit(sb.project.pitch, 500, layout.title.w, 46 * big, 28, 2);
    const nameRoom = (layout.title.h - pitchLines * pitchSize * 1.25 - 14 - badgeRoom) / 1.05;
    this.name.style.fontSize = `${Math.min(this.fit(sb.project.name, 800, layout.title.w, 124 * big, 48, 1), nameRoom)}px`;
    this.pitch.style.fontSize = `${pitchSize}px`;

    const cardH = Math.min(150 * big, layout.cards.h * 0.8);
    for (const feat of sb.content.features) {
      const c = el('div', 'card', this.root);
      const cr = { x: layout.cards.x + 20, w: layout.cards.w - 40, h: cardH, y: layout.cards.y + (layout.cards.h - cardH) / 2 };
      place(c, cr);
      c.style.borderRadius = `${cardH * 0.26}px`;
      const ic = el('div', 'card-icon', c);
      ic.style.width = ic.style.height = `${cardH * 0.62}px`;
      ic.style.borderRadius = `${cardH * 0.18}px`;
      ic.innerHTML = iconSvg(feat.icon, sb);
      const tx = el('div', 'card-text', c);
      tx.textContent = feat.text;
      tx.style.fontSize = `${this.fit(feat.text, 700, cr.w - cardH * 1.1, cardH * 0.34, cardH * 0.2, 2)}px`;
      this.cards.push(c);
    }
    if (release && f.kind !== 'image') {
      // "New in v1.2.0" just above the cards (same rect in every beat, so it sits right on top of the card).
      const size = Math.round(32 * big);
      const h = Math.round(size * 1.95);
      const cardTop = layout.cards.y + (layout.cards.h - cardH) / 2;
      this.relHeading = el('div', 'rel-heading', this.root);
      place(this.relHeading, { x: layout.cards.x, w: layout.cards.w, h, y: cardTop - h - Math.round(14 * big) });
      const pill = el('span', 'rel-heading-pill', this.relHeading);
      pill.style.fontSize = `${size}px`;
      pill.textContent = `New in ${versionLabel(release.version)}`;
    }

    this.badges = el('div', 'badges', this.root);
    place(this.badges, layout.cards);
    for (const tech of sb.content.techStack) {
      const b = el('div', 'badge', this.badges);
      b.textContent = tech;
      this.badgeItems.push(b);
    }
    this.fitBadges(layout.cards, Math.round(38 * big), 22);

    this.cta = el('div', 'cta', this.root);
    place(this.cta, layout.cards);
    const row = el('div', 'cta-row', this.cta);
    if (logoUrl) {
      const img = el('img', 'cta-logo', row) as HTMLImageElement;
      img.src = logoUrl;
      img.style.height = `${96 * big}px`;
    }
    const btn = el('div', 'cta-button', row);
    btn.textContent = sb.cta.text;
    btn.style.fontSize = `${46 * big}px`;
    const url = sb.cta.url ?? sb.project.links?.primary ?? sb.project.links?.repo;
    if (url) {
      const u = el('div', 'cta-url', this.cta);
      u.textContent = shortUrl(url);
      u.style.fontSize = `${this.fit(shortUrl(url), 500, layout.cards.w, 36 * big, 22, 1)}px`;
    }

    this.chips = el('div', 'chips', this.root);
    place(this.chips, layout.cards);
    if (f.kind === 'image' && !noChips) {
      for (const feat of sb.content.features.slice(0, 3)) {
        const chip = el('div', 'chip', this.chips);
        const ic = el('span', 'chip-icon', chip);
        ic.innerHTML = iconSvg(feat.icon, sb);
        const tx = el('span', '', chip);
        tx.textContent = feat.text;
      }
    }
  }

  /**
   * Keep the tech badges inside their rect (the reel safe zone): step the font size down until every
   * row fits; if they still don't fit at the minimum size, drop badges from the end.
   * Padding and gaps are in em in page.html, so everything shrinks together.
   */
  private fitBadges(rect: Rect, max: number, min: number): void {
    const items = this.badgeItems;
    if (items.length === 0) return;
    const fits = (): boolean => {
      const box = this.badges.getBoundingClientRect();
      let top = Infinity, bottom = -Infinity;
      for (const b of items) {
        if (b.style.display === 'none') continue;
        const r = b.getBoundingClientRect();
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5) return false;
        top = Math.min(top, r.top);
        bottom = Math.max(bottom, r.bottom);
      }
      return bottom - top <= rect.h;
    };
    let size = max;
    const apply = () => { this.badges.style.fontSize = `${size}px`; };
    apply();
    while (!fits() && size > min) { size -= 2; apply(); }
    for (let k = items.length - 1; k > 0 && !fits(); k--) items[k]!.style.display = 'none';
  }

  private fit(text: string, weight: number, width: number, max: number, min: number, lines: number): number {
    const { ctx } = makeCanvas(4, 4);
    return fitFont(ctx, text, weight, FONT, width, Math.round(max), Math.round(min), lines);
  }

  private fits(text: string, weight: number, width: number, size: number, lines: number): boolean {
    const { ctx } = makeCanvas(4, 4);
    ctx.font = `${weight} ${size}px ${FONT}`;
    return wrapText(ctx, text, width).length <= lines;
  }

  update(t: number): void {
    const p = this.plan;
    const beat = (n: string) => p.beats.find((b) => b.name === n);
    const end = p.duration;
    const loopOut = p.loops ? 1 - ramp(t, end - 0.8, end - 0.1) : 1;

    // Glows drift slowly.
    const hr = this.layout.hero;
    this.glows.forEach((g, i) => {
      const size = hr.w * (i === 0 ? 1.15 : 0.8);
      const x = hr.x + hr.w / 2 - size / 2 + Math.sin(t * 0.25 + i * 2) * 60;
      const y = hr.y + hr.h / 2 - size / 2 + Math.cos(t * 0.2 + i) * 40 + (i === 0 ? -40 : 80);
      Object.assign(g.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px`, opacity: String((p.framing.kind === 'image' ? 1 : ramp(t, 0, 1.2)) * loopOut) });
    });

    if (p.framing.kind === 'image') {
      show(this.hook, 0);
      show(this.title, 1);
      this.cards.forEach((c) => show(c, 0));
      show(this.badges, 0);
      show(this.cta, 0);
      show(this.chips, 1);
      return;
    }
    show(this.chips, 0);

    // Hook: the first 2 seconds of reels.
    const hook = beat('hook');
    if (hook) {
      const v = Math.min(ramp(t, 0, 0.35, easeOut), 1 - ramp(t, hook.end - 0.3, hook.end));
      show(this.hook, v, 0, 0.9 + 0.1 * easeOutBack(t / 0.5));
    } else show(this.hook, 0);

    // Title and pitch.
    const titleStart = hook ? hook.end + 0.2 : 0.3;
    const tv = ramp(t, titleStart, titleStart + 0.6, easeOut) * loopOut;
    this.name.style.opacity = String(tv);
    this.name.style.transform = `translateY(${(1 - tv) * 30}px)`;
    const pv = ramp(t, titleStart + 0.35, titleStart + 0.95, easeOut) * loopOut;
    this.pitch.style.opacity = String(pv);
    this.pitch.style.transform = `translateY(${(1 - pv) * 24}px)`;
    if (this.relBadge) {
      this.relBadge.style.opacity = String(tv);
      this.relBadge.style.transform = `translateY(${(1 - tv) * 20}px)`;
    }
    show(this.title, 1);

    // Feature cards, one at a time. "New in vX" stays while any card is shown.
    let anyCard = 0;
    this.cards.forEach((c, i) => {
      const slot = p.features.find((s) => s.index === i);
      if (!slot) { show(c, 0); return; }
      const v = window01(t, slot.start, slot.end, 0.4, 0.3);
      show(c, v, (1 - v) * 50, 0.94 + 0.06 * v);
      anyCard = Math.max(anyCard, v);
    });
    if (this.relHeading) {
      const first = p.features[0], last = p.features.at(-1);
      const hv = first && last ? window01(t, first.start, last.end, 0.4, 0.3) : 0;
      show(this.relHeading, Math.max(hv, anyCard) * loopOut, (1 - hv) * 30);
    }

    // Tech badges pop in one after another.
    const tech = beat('tech');
    if (tech && this.badgeItems.length > 0) {
      show(this.badges, window01(t, tech.start, tech.end, 0.2, 0.3));
      this.badgeItems.forEach((b, i) => {
        const v = ramp(t, tech.start + 0.12 * i, tech.start + 0.12 * i + 0.4, easeOutBack);
        b.style.transform = `scale(${0.6 + 0.4 * v})`;
        b.style.opacity = String(Math.min(1, v));
      });
    } else show(this.badges, 0);

    // Call to action.
    const cta = beat('cta');
    if (cta) {
      const v = Math.min(ramp(t, cta.start, cta.start + 0.5, easeOut), loopOut);
      show(this.cta, v, (1 - v) * 40, 0.92 + 0.08 * easeOutBack(ramp(t, cta.start, cta.start + 0.6, (x) => x)));
    } else show(this.cta, 0);
  }
}
