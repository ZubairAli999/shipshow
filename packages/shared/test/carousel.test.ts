import { describe, expect, it } from 'vitest';
import {
  INDUSTRIES, MIN_CONTRAST, MOODS, contrast, linkLabel, planCarousel, resolveCarouselTheme, slideFileName, storyboardSchema,
  type CarouselSlide, type Storyboard,
} from '../src/index.js';

const base = () => ({
  version: 1,
  input: { root: '/p', kind: 'project' },
  project: { name: 'Demo', pitch: 'A tiny demo app' },
  labels: { type: '1', purpose: 'launch', industry: 'productivity', audience: 'customers' },
  scene: 'S1',
  content: { features: [{ text: 'Fast search' }, { text: 'Dark mode' }] },
  cta: { text: 'Try it free' },
  sources: {},
});

const parse = (raw: unknown): Storyboard => storyboardSchema.parse(raw);

describe('outputs.carousel', () => {
  it('is off by default, so older storyboards render what they did before', () => {
    expect(parse(base()).outputs).toEqual({ post: '4:5', reels: 2, image: true, carousel: false });
    expect(parse({ ...base(), outputs: { post: '1:1', reels: 1, image: true } }).outputs.carousel).toBe(false);
  });
  it('can be turned on', () => {
    expect(parse({ ...base(), outputs: { carousel: true } }).outputs).toEqual({ post: '4:5', reels: 2, image: true, carousel: true });
  });
  it('must be a boolean', () => {
    expect(storyboardSchema.safeParse({ ...base(), outputs: { carousel: 'yes' } }).success).toBe(false);
  });
});

describe('planCarousel', () => {
  it('minimal storyboard: cover, one slide per feature, call to action', () => {
    const slides = planCarousel(parse(base()));
    expect(slides).toEqual<CarouselSlide[]>([
      { kind: 'cover' }, { kind: 'feature', index: 0 }, { kind: 'feature', index: 1 }, { kind: 'cta' },
    ]);
  });

  it('full storyboard: fixed order, only what exists, real screenshots by index', () => {
    const sb = parse({
      ...base(),
      project: {
        name: 'Demo', pitch: 'A tiny demo app', hook: 'Tired of slow search?',
        screenshots: [{ path: 'a.png' }, { path: 'b.png' }],
      },
      content: {
        features: [{ text: 'One', screenshot: 1 }, { text: 'Two' }, { text: 'Three', screenshot: 0 }],
        techStack: ['Rust'],
        numbers: [{ label: 'Users', value: '1,200' }],
        flow: ['Scan', 'Pick', 'Render'],
      },
    });
    const slides = planCarousel(sb);
    expect(slides.map((s) => s.kind)).toEqual(['cover', 'hook', 'feature', 'feature', 'feature', 'tech', 'numbers', 'flow', 'cta']);
    expect(slides.filter((s) => s.kind === 'feature')).toEqual([
      { kind: 'feature', index: 0, screenshot: 1 }, { kind: 'feature', index: 1 }, { kind: 'feature', index: 2, screenshot: 0 },
    ]);
  });

  it('skips empty sections and never invents a screenshot', () => {
    const sb = parse({ ...base(), content: { features: [{ text: 'A' }, { text: 'B' }], techStack: [] } });
    const slides = planCarousel(sb);
    expect(slides.some((s) => s.kind === 'tech' || s.kind === 'numbers' || s.kind === 'flow' || s.kind === 'hook')).toBe(false);
    expect(slides.every((s) => s.kind !== 'feature' || s.screenshot === undefined)).toBe(true);
  });

  it('has 4 to 11 slides for every storyboard the schema allows', () => {
    const max = parse({
      ...base(),
      project: { name: 'Demo', pitch: 'A tiny demo app', hook: 'Hook' },
      content: {
        features: ['A', 'B', 'C', 'D', 'E'].map((text) => ({ text })),
        techStack: ['Rust'], numbers: [{ label: 'Users', value: '1' }], flow: ['A', 'B'],
      },
    });
    expect(planCarousel(max)).toHaveLength(11);
    expect(planCarousel(parse(base()))).toHaveLength(4);
  });

  it('numbers slide files from 01', () => {
    expect(slideFileName(0)).toBe('slide-01.png');
    expect(slideFileName(10)).toBe('slide-11.png');
  });
});

describe('carousel colours', () => {
  const customs: [string | undefined, string | undefined][] = [
    [undefined, undefined], ['#FFFFFF', '#FFFFFF'], ['#000000', '#000000'], ['#FFE066', '#FFF3B0'], ['#84CC16', '#111111'], ['#0FA3A3', '#7BD389'],
  ];
  it('every text colour passes 4.5:1 on both gradient ends and on cards, light and dark', () => {
    for (const industry of INDUSTRIES) {
      for (const mood of MOODS) {
        for (const [primary, accent] of customs) {
          const t = resolveCarouselTheme({ labels: { industry } as Storyboard['labels'], style: { music: true, mood, ...(primary ? { primary } : {}), ...(accent ? { accent } : {}) } });
          expect(t.light).toBe(mood === 'calm');
          for (const p of [t.body, t.bookend]) {
            for (const bg of [p.bgTop, p.bgBottom, p.card]) {
              for (const fg of [p.text, p.muted, p.accentText]) expect(contrast(fg, bg), `${industry}/${mood}/${primary} ${fg} on ${bg}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
            }
            expect(contrast(p.tileText, p.tile)).toBeGreaterThanOrEqual(MIN_CONTRAST);
            expect(contrast(p.buttonText, p.button)).toBeGreaterThanOrEqual(MIN_CONTRAST);
          }
        }
      }
    }
  });
});

describe('linkLabel', () => {
  it('shows the host, or the project path on shared sites', () => {
    expect(linkLabel('https://www.pillpal.app/download?ref=x#top')).toBe('pillpal.app');
    expect(linkLabel('https://github.com/example/fastgrep/tree/main')).toBe('github.com/example/fastgrep');
    expect(linkLabel('https://marketplace.visualstudio.com/items?itemName=a.b')).toBe('marketplace.visualstudio.com');
    expect(linkLabel('https://www.npmjs.com/package/fastgrep')).toBe('npmjs.com/package/fastgrep');
  });
});
