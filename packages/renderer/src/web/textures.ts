// 2D canvas drawing turned into Three.js textures: screens, terminals, code, cards, labels.
import * as THREE from 'three';

export const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';
export const MONO = '"JetBrains Mono", Consolas, monospace';

export interface LoadedImage { img: HTMLImageElement; width: number; height: number; url: string }

export async function loadImage(url: string): Promise<LoadedImage> {
  const img = new Image();
  img.decoding = 'sync';
  img.src = url;
  await img.decode();
  // SVGs without a size report 0; give them a size so they can be drawn.
  const width = img.naturalWidth || 1024;
  const height = img.naturalHeight || 1024;
  return { img, width, height, url };
}

export function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  return { canvas, ctx };
}

export function canvasTexture(canvas: HTMLCanvasElement, renderer?: THREE.WebGLRenderer): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer?.capabilities.getMaxAnisotropy() ?? 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Draw an image into a box. "contain" keeps the whole image (never crops a UI); "cover" fills the box. */
export function drawFitted(ctx: CanvasRenderingContext2D, im: LoadedImage, x: number, y: number, w: number, h: number, mode: 'contain' | 'cover' | 'top' = 'contain'): void {
  const ir = im.width / im.height, br = w / h;
  let dw: number, dh: number;
  if (mode === 'cover' ? ir > br : ir < br) { dh = h; dw = h * ir; } else { dw = w; dh = w / ir; }
  if (mode === 'top') { dw = w; dh = w / ir; }
  const dx = x + (w - dw) / 2;
  const dy = mode === 'top' ? y : y + (h - dh) / 2;
  ctx.drawImage(im.img, dx, dy, dw, dh);
}

/** Wrap text into lines that fit maxWidth. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** The largest font size (≤ max) at which `text` fits in maxWidth on maxLines lines. */
export function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, family: string, maxWidth: number, max: number, min: number, maxLines = 1): number {
  for (let size = max; size > min; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (wrapText(ctx, text, maxWidth).length <= maxLines && text.split(/\s+/).every((w) => ctx.measureText(w).width <= maxWidth)) return size;
  }
  return min;
}

/** A screen texture: an image fitted on a dark background, or a list of feature cards (fallback, never fake UI). */
export function screenCanvas(w: number, h: number, bg: string, image?: LoadedImage, mode: 'contain' | 'cover' | 'top' = 'contain'): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  if (image) {
    // Soft blurred copy behind a contained image, so letterbox bars are not flat black.
    if (mode === 'contain') {
      ctx.save();
      ctx.filter = 'blur(28px) brightness(0.55)';
      drawFitted(ctx, image, -40, -40, w + 80, h + 80, 'cover');
      ctx.restore();
    }
    drawFitted(ctx, image, 0, 0, w, h, mode);
  }
  return canvas;
}

export interface CardStyle { bg: string; fg: string; accent: string; accentFg: string; iconSvg?: string }

/** A feature card drawn on a canvas (for 3D screens and panels). */
export async function featureCardCanvas(w: number, h: number, text: string, style: CardStyle): Promise<HTMLCanvasElement> {
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.fillStyle = style.bg;
  roundRect(ctx, 0, 0, w, h, h * 0.22);
  ctx.fill();
  const pad = h * 0.18;
  const icon = h - pad * 2;
  ctx.fillStyle = style.accent;
  roundRect(ctx, pad, pad, icon, icon, icon * 0.28);
  ctx.fill();
  if (style.iconSvg) await drawSvgIcon(ctx, style.iconSvg, pad + icon * 0.2, pad + icon * 0.2, icon * 0.6, style.accentFg);
  const tx = pad * 2 + icon;
  const size = fitFont(ctx, text, 700, FONT, w - tx - pad, h * 0.34, h * 0.16, 2);
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.fillStyle = style.fg;
  ctx.textBaseline = 'middle';
  const lines = wrapText(ctx, text, w - tx - pad);
  lines.forEach((l, i) => ctx.fillText(l, tx, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  return canvas;
}

const svgCache = new Map<string, HTMLImageElement>();
export async function drawSvgIcon(ctx: CanvasRenderingContext2D, svg: string, x: number, y: number, size: number, color: string): Promise<void> {
  const key = `${color}|${svg}`;
  let img = svgCache.get(key);
  if (!img) {
    const colored = svg.replace(/currentColor/g, color).replace(/width="24"/, `width="${size}"`).replace(/height="24"/, `height="${size}"`);
    img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(colored)}`;
    await img.decode();
    svgCache.set(key, img);
  }
  ctx.drawImage(img, x, y, size, size);
}

/** Initials for a monogram when there is no logo. */
export function monogram(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s-]/gu, '').split(/[\s-]+/).filter(Boolean);
  const letters = words.length >= 2 ? (words[0]![0] ?? '') + (words[1]![0] ?? '') : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
