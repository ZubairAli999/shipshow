// Colour helpers: WCAG contrast and simple lightness changes. No dependencies (runs in Node and the browser).

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Mix a colour towards black (amount < 0) or white (amount > 0). amount in [-1, 1]. */
export function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const target = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  return rgbToHex([r + (target - r) * k, g + (target - g) * k, b + (target - b) * k]);
}

/** Darken `bg` step by step until `fg` on it reaches `min` contrast. */
export function darkenUntil(bg: string, fg: string, min: number): string {
  let out = bg;
  for (let i = 0; i < 40 && contrast(out, fg) < min; i++) out = shade(out, -0.06);
  return out;
}

/** Lighten `fg` step by step until it reaches `min` contrast on `bg` (for coloured text on dark backgrounds). */
export function lightenUntil(fg: string, bg: string, min: number): string {
  let out = fg;
  for (let i = 0; i < 40 && contrast(out, bg) < min; i++) out = shade(out, 0.08);
  return out;
}

/** Black or white, whichever reads better on `bg`. */
export function readableOn(bg: string): string {
  return contrast(bg, '#FFFFFF') >= contrast(bg, '#0B0F14') ? '#FFFFFF' : '#0B0F14';
}
