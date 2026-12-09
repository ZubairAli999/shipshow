// Types and helpers shared by all 16 scenes.
import * as THREE from 'three';
import type { Beat, CompositionPlan, Storyboard, Theme } from '@shipshow/shared';
import { clamp, easeInOut, ramp } from '../anim.js';
import { iconSvg } from '../overlay.js';
import type { Stage } from '../stage.js';
import {
  FONT, type LoadedImage, canvasTexture, drawFitted, drawSvgIcon, featureCardCanvas, fitFont, makeCanvas, roundRect, wrapText,
} from '../textures.js';

export interface SceneCtx {
  stage: Stage;
  sb: Storyboard;
  plan: CompositionPlan;
  theme: Theme;
  /** Screenshots in storyboard order, then the input image if it isn't one of them. */
  shots: LoadedImage[];
  logo?: LoadedImage;
}

export interface SceneState {
  t: number;
  beat: Beat;
  /** 0 → 1 while the object enters. */
  enter: number;
  /** Feature currently shown (index into content.features), and progress through its slot. */
  feature: number;
  featureProgress: number;
  /** Seconds since the current feature appeared. */
  featureAge: number;
  /** Previous feature, for cross-fades. */
  prevFeature: number;
  inCta: boolean;
}

export interface Scene {
  object: THREE.Object3D;
  /** World size of the object, used to fit it into the hero area. */
  size: { w: number; h: number };
  update(s: SceneState): void;
  /** No floor shadow (floating objects). */
  floating?: boolean;
  /** Measure the object's real bounds in its hero pose (default). Off for scenes whose parts move far. */
  autoFit?: boolean;
  /** Text describing a fallback, for render warnings. */
  note?: string;
}

export type SceneBuilder = (ctx: SceneCtx) => Promise<Scene>;

/** Which screenshot belongs to a feature: its own `screenshot` index, else round-robin. */
export function shotFor(ctx: SceneCtx, feature: number): number {
  const f = ctx.sb.content.features[feature];
  if (ctx.shots.length === 0) return -1;
  if (f?.screenshot !== undefined && f.screenshot < ctx.shots.length) return f.screenshot;
  return feature % ctx.shots.length;
}

/**
 * Draws real screenshots onto a device screen: cross-fades between features and slowly scrolls
 * screenshots that are much taller than the screen (full-page captures).
 */
export class ScreenPlayer {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx2d: CanvasRenderingContext2D;
  private readonly prepared: HTMLCanvasElement[];

  constructor(private readonly shots: LoadedImage[], w: number, h: number, private readonly bg: string, renderer: THREE.WebGLRenderer) {
    const c = makeCanvas(w, h);
    this.canvas = c.canvas;
    this.ctx2d = c.ctx;
    this.texture = canvasTexture(this.canvas, renderer);
    const screenRatio = h / w;
    // Prepare each shot once at screen width (tall shots keep their full height for scrolling).
    this.prepared = shots.map((im) => {
      // Scroll only full-page captures from a wide screen; phone screenshots are shown whole.
      const ratio = im.height / im.width;
      const phoneLike = ratio >= 1.7 && ratio <= 2.4 && im.width < 1400;
      const tall = screenRatio < 1 && ratio > 1.2 && im.width >= 1000 && !phoneLike;
      const ph = tall ? Math.min(Math.round(w * (im.height / im.width)), 8000) : h;
      const p = makeCanvas(w, ph);
      p.ctx.fillStyle = bg;
      p.ctx.fillRect(0, 0, w, ph);
      if (tall) drawFitted(p.ctx, im, 0, 0, w, ph, 'top');
      else {
        p.ctx.save();
        p.ctx.filter = 'blur(24px) brightness(0.5)';
        drawFitted(p.ctx, im, -40, -40, w + 80, h + 80, 'cover');
        p.ctx.restore();
        const close = Math.abs(im.width / im.height - w / h) < 0.08;
        drawFitted(p.ctx, im, 0, 0, w, h, close ? 'cover' : 'contain');
      }
      return p.canvas;
    });
  }

  private drawShot(i: number, alpha: number, scroll: number): void {
    const src = this.prepared[i];
    if (!src) return;
    const { width: w, height: h } = this.canvas;
    const maxScroll = Math.max(0, src.height - h);
    this.ctx2d.globalAlpha = alpha;
    this.ctx2d.drawImage(src, 0, -maxScroll * scroll);
    this.ctx2d.globalAlpha = 1;
    void w;
  }

  private lastKey = '';

  /** Show shot `cur` (fading in over the previous one) with scroll progress 0..1. */
  draw(cur: number, prev: number, fade: number, scroll: number): void {
    // Skip the redraw and the texture upload when the picture is unchanged (most frames).
    const src = this.prepared[cur];
    const scrolls = !!src && src.height > this.canvas.height;
    const key = `${cur}|${prev === cur || fade >= 1 ? -1 : prev}|${fade >= 1 ? 1 : fade.toFixed(3)}|${scrolls ? scroll.toFixed(4) : 0}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const { width: w, height: h } = this.canvas;
    this.ctx2d.fillStyle = this.bg;
    this.ctx2d.fillRect(0, 0, w, h);
    if (prev >= 0 && prev !== cur && fade < 1) this.drawShot(prev, 1, 1);
    this.drawShot(cur, prev === cur ? 1 : clamp(fade), easeInOut(scroll));
    this.texture.needsUpdate = true;
  }

  update(ctx: SceneCtx, s: SceneState): void {
    const cur = Math.max(0, shotFor(ctx, s.feature));
    const prev = Math.max(0, shotFor(ctx, s.prevFeature));
    this.draw(cur, prev, ramp(s.featureAge, 0, 0.5), s.featureProgress);
  }
}

/**
 * The fallback screen when there is no screenshot: the project's own name, pitch and feature texts.
 * It is plainly a summary card, never an imitation of an app's interface.
 */
export class SummaryScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx2d: CanvasRenderingContext2D;
  private readonly icons: HTMLCanvasElement[] = [];

  private constructor(private readonly ctx: SceneCtx, w: number, h: number) {
    const c = makeCanvas(w, h);
    this.canvas = c.canvas;
    this.ctx2d = c.ctx;
    this.texture = canvasTexture(this.canvas, ctx.stage.renderer);
  }

  static async create(ctx: SceneCtx, w: number, h: number): Promise<SummaryScreen> {
    const s = new SummaryScreen(ctx, w, h);
    const unit = Math.min(w, h);
    for (const f of ctx.sb.content.features) {
      const { canvas, ctx: c } = makeCanvas(unit * 0.12, unit * 0.12);
      c.fillStyle = ctx.theme.accent;
      roundRect(c, 0, 0, canvas.width, canvas.height, canvas.width * 0.28);
      c.fill();
      await drawSvgIcon(c, iconSvg(f.icon, ctx.sb), canvas.width * 0.2, canvas.height * 0.2, canvas.width * 0.6, readable(ctx.theme.accent));
      s.icons.push(canvas);
    }
    if (ctx.logo) s.logoCanvas = ctx.logo;
    s.draw(-1);
    return s;
  }

  private logoCanvas?: LoadedImage;
  private lastActive: number | undefined;

  draw(active: number): void {
    if (active === this.lastActive) return;
    this.lastActive = active;
    const { width: w, height: h } = this.canvas;
    const c = this.ctx2d;
    const th = this.ctx.theme;
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, th.bgTop);
    g.addColorStop(1, th.bgBottom);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const pad = Math.min(w, h) * 0.08;
    let y = pad;
    const tall = h > w;
    if (this.logoCanvas) {
      const ls = Math.min(w, h) * 0.14;
      c.save();
      roundRect(c, pad, y, ls, ls, ls * 0.22);
      c.clip();
      c.fillStyle = '#FFFFFF';
      c.fillRect(pad, y, ls, ls);
      drawFitted(c, this.logoCanvas, pad + ls * 0.1, y + ls * 0.1, ls * 0.8, ls * 0.8, 'contain');
      c.restore();
      y += ls + pad * 0.4;
    }
    const nameSize = fitFont(c, this.ctx.sb.project.name, 800, FONT, w - pad * 2, Math.min(w, h) * (tall ? 0.13 : 0.11), 24, 1);
    c.font = `800 ${nameSize}px ${FONT}`;
    c.fillStyle = '#FFFFFF';
    c.textBaseline = 'top';
    c.fillText(this.ctx.sb.project.name, pad, y);
    y += nameSize * 1.25;
    const pitchSize = nameSize * 0.42;
    c.font = `500 ${pitchSize}px ${FONT}`;
    c.fillStyle = th.textMuted;
    for (const line of wrapText(c, this.ctx.sb.project.pitch, w - pad * 2).slice(0, 2)) { c.fillText(line, pad, y); y += pitchSize * 1.3; }
    y += pad * 0.5;
    const rowH = Math.min((h - y - pad) / this.ctx.sb.content.features.length, Math.min(w, h) * 0.16);
    this.ctx.sb.content.features.forEach((f, i) => {
      const on = i === active;
      c.fillStyle = on ? 'rgba(255,255,255,0.96)' : 'rgba(255,255,255,0.10)';
      roundRect(c, pad, y + rowH * 0.1, w - pad * 2, rowH * 0.8, rowH * 0.22);
      c.fill();
      const icon = this.icons[i];
      const is = rowH * 0.5;
      if (icon) c.drawImage(icon, pad + rowH * 0.2, y + rowH * 0.25, is, is);
      const fs = fitFont(c, f.text, 700, FONT, w - pad * 2 - rowH * 1.1, rowH * 0.3, 12, 1);
      c.font = `700 ${fs}px ${FONT}`;
      c.fillStyle = on ? th.cardText : '#FFFFFF';
      c.textBaseline = 'middle';
      c.fillText(f.text, pad + rowH * 0.95, y + rowH / 2);
      y += rowH;
    });
    this.texture.needsUpdate = true;
  }
}

export function readable(bg: string): string {
  const n = parseInt(bg.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#0B0F14' : '#FFFFFF';
}

/** A texture with one or more lines of text (labels on blocks, bars, boxes). */
export function labelTexture(ctx: SceneCtx, text: string, w: number, h: number, opts: { bg?: string; fg?: string; weight?: number; maxLines?: number; radius?: number; mono?: boolean } = {}): THREE.CanvasTexture {
  const { canvas, ctx: c } = makeCanvas(w, h);
  if (opts.bg) {
    c.fillStyle = opts.bg;
    roundRect(c, 0, 0, w, h, opts.radius ?? h * 0.2);
    c.fill();
  }
  const family = opts.mono ? '"JetBrains Mono", monospace' : FONT;
  const weight = opts.weight ?? 700;
  const size = fitFont(c, text, weight, family, w * 0.86, h * 0.42, h * 0.12, opts.maxLines ?? 2);
  c.font = `${weight} ${size}px ${family}`;
  c.fillStyle = opts.fg ?? '#FFFFFF';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const lines = wrapText(c, text, w * 0.86).slice(0, opts.maxLines ?? 2);
  lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  return canvasTexture(canvas, ctx.stage.renderer);
}

export async function featureTexture(ctx: SceneCtx, i: number, w: number, h: number): Promise<THREE.CanvasTexture> {
  const f = ctx.sb.content.features[i];
  const canvas = await featureCardCanvas(w, h, f?.text ?? '', {
    bg: ctx.theme.card, fg: ctx.theme.cardText, accent: ctx.theme.button, accentFg: ctx.theme.buttonText, iconSvg: iconSvg(f?.icon, ctx.sb),
  });
  return canvasTexture(canvas, ctx.stage.renderer);
}

/** Set opacity on every material under an object. */
export function setOpacity(obj: THREE.Object3D, v: number): void {
  obj.visible = v > 0.002;
  obj.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      if (mat.userData.baseOpacity === undefined) mat.userData.baseOpacity = mat.opacity;
      mat.transparent = true;
      mat.opacity = (mat.userData.baseOpacity as number) * v;
    }
  });
}
