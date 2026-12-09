// The LinkedIn carousel: slide PNGs from the carousel page, then one PDF with a slide per page
// (LinkedIn "document" posts take a PDF). Every write goes through the safe-write helpers.
import path from 'node:path';
import { CAROUSEL_DIR, CAROUSEL_PDF, CAROUSEL_SIZE, slideFileName, type Storyboard } from '@shipshow/shared';
import { newLocalPage, type BrowserSession } from './engine.js';
import { makeDirInside, writeFileSafe } from './safe-write.js';
import type { PageServer } from './server.js';

export interface CarouselJob {
  session: BrowserSession;
  server: PageServer;
  /** The output folder (a real path, made by render). */
  outputDir: string;
  payload: { storyboard: Storyboard; shots: string[]; logo?: string };
  /** The cover still (PNG), drawn under the first slide's footer. */
  cover?: Uint8Array;
  onProgress?: (done: number, total: number) => void;
}

export interface CarouselOutput { slides: string[]; pdf: string; warnings: string[] }

/**
 * Chrome prints CSS pixels at 96 per inch and PDF pages are measured in points (72 per inch): a
 * 1440×1800 px page is 1080×1350 pt, so the PDF page has the slides' exact size in PDF units.
 */
const PDF_CSS = { width: (CAROUSEL_SIZE.width * 96) / 72, height: (CAROUSEL_SIZE.height * 96) / 72 };

/** Page count and page sizes of a PDF without object streams (as Chrome writes them). */
export function pdfInfo(pdf: Uint8Array): { pages: number; mediaBoxes: number[][] } {
  const text = Buffer.from(pdf).toString('latin1');
  const pages = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  const mediaBoxes = [...text.matchAll(/\/MediaBox\s*\[([^\]]*)\]/g)].map((m) => (m[1] ?? '').trim().split(/\s+/).map(Number));
  return { pages, mediaBoxes };
}

const escapeHtml =(s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function renderCarousel(job: CarouselJob): Promise<CarouselOutput> {
  const dir = makeDirInside(job.outputDir, CAROUSEL_DIR);
  const warnings: string[] = [];
  const { page, errors } = await newLocalPage(job.session, job.server);
  const slides: string[] = [];
  try {
    await page.setViewport({ width: CAROUSEL_SIZE.width, height: CAROUSEL_SIZE.height, deviceScaleFactor: 1 });
    await page.goto(`${job.server.url}/carousel.html`, { waitUntil: 'load' });
    const payload = { ...job.payload, ...(job.cover ? { cover: `data:image/png;base64,${Buffer.from(job.cover).toString('base64')}` } : {}) };
    let count: number;
    try {
      ({ count } = await page.evaluate(async (p) => window.carousel.load(p as never), payload));
    } catch (e) {
      throw new Error(`The carousel page failed to load: ${(e as Error).message}${errors.length ? ` (${errors.join('; ')})` : ''}`);
    }
    for (let i = 0; i < count; i++) {
      const r = await page.evaluate(async (n) => window.carousel.show(n), i);
      if (r.overflow) warnings.push(`Carousel slide ${i + 1} (${r.kind}): the text is very long and may be cut off; shorten it.`);
      const file = path.join(dir, slideFileName(i));
      writeFileSafe(file, await page.screenshot({ type: 'png' }));
      slides.push(file);
      job.onProgress?.(i + 1, count + 1);
    }

    // The PDF: the slide images, one per page, at the slides' size.
    const imgs = slides.map((f) => `<img src="${job.server.assetUrl(f)}" alt="">`).join('');
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(job.payload.storyboard.project.name)}</title><style>
      @page { size: ${PDF_CSS.width}px ${PDF_CSS.height}px; margin: 0 }
      html, body { margin: 0; padding: 0; background: #FFFFFF }
      img { display: block; width: ${PDF_CSS.width}px; height: ${PDF_CSS.height}px; break-after: page }
      img:last-child { break-after: auto }
    </style></head><body>${imgs}</body></html>`, { waitUntil: 'load' });
    const pdf = await page.pdf({
      width: `${PDF_CSS.width}px`, height: `${PDF_CSS.height}px`, printBackground: true, preferCSSPageSize: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 }, tagged: false, outline: false,
    });
    const info = pdfInfo(pdf);
    if (info.pages !== slides.length) throw new Error(`The carousel PDF has ${info.pages} pages instead of ${slides.length}.`);
    const pdfFile = path.join(job.outputDir, CAROUSEL_PDF);
    writeFileSafe(pdfFile, pdf);
    job.onProgress?.(count + 1, count + 1);
    return { slides, pdf: pdfFile, warnings };
  } finally {
    await page.close().catch(() => undefined);
  }
}
