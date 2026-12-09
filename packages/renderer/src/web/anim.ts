// Animation helpers. Everything is a pure function of time: no clocks, no frame-to-frame state.

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export const easeInOut = (x: number): number => {
  const k = clamp(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
export const easeOut = (x: number): number => 1 - Math.pow(1 - clamp(x), 3);
export const easeOutBack = (x: number): number => {
  const k = clamp(x);
  const c1 = 1.4, c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

/** 0 → 1 between a and b (eased). */
export const ramp = (t: number, a: number, b: number, ease = easeInOut): number => ease((t - a) / Math.max(1e-6, b - a));

/** Visible between start and end, with fade-in and fade-out times. */
export const window01 = (t: number, start: number, end: number, fadeIn = 0.4, fadeOut = 0.35): number =>
  Math.min(ramp(t, start, start + fadeIn, easeOut), 1 - ramp(t, end - fadeOut, end));

/** Small seeded random generator (mulberry32), for repeatable layouts. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
