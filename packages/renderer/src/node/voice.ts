// Speaks voiceover lines with Kokoro-82M inside headless Chrome (WebAssembly, no native add-ons). The
// page loads the downloaded runtime, model and voices from the local page server only: transformers.js
// is set to local models, its WebAssembly files come from the same folder, and every request that is
// not the local server is blocked. Rendering never uses the network.
import type { Browser } from 'puppeteer-core';
import type { VoiceId } from '@shipshow/shared';
import { normalizeVoice, resample, SAMPLE_RATE, trimSilence } from './mix.js';
import type { Mount, PageServer } from './server.js';
import { VOICE_MODEL_ID } from './voice-install.js';

export const VOICE_PREFIX = '/voice/';

// Our own page and two tiny shims (MIT, part of ShipShow). kokoro-js reads voice files through
// `fs/promises` + `path` in Node; in the page these shims fetch them from the local server instead.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>ShipShow voice</title>
<script type="importmap">${JSON.stringify({
  imports: {
    '@huggingface/transformers': `${VOICE_PREFIX}js/transformers.min.js`,
    phonemizer: `${VOICE_PREFIX}js/phonemizer.js`,
    'fs/promises': `${VOICE_PREFIX}shim/fs.js`,
    path: `${VOICE_PREFIX}shim/path.js`,
  },
})}</script>
<script type="module">
import { env } from '@huggingface/transformers';
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = location.origin + '${VOICE_PREFIX}models/';
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = location.origin + '${VOICE_PREFIX}ort/';const { KokoroTTS } = await import('${VOICE_PREFIX}js/kokoro.js');
let tts;
const b64 = (f32) => {
  const u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
window.shipshowVoice = {
  async load() {
    tts ??= await KokoroTTS.from_pretrained('${VOICE_MODEL_ID}', { dtype: 'q8', device: 'wasm' });
    return { threads: env.backends.onnx.wasm.numThreads ?? null, isolated: self.crossOriginIsolated };
  },
  async speak(text, voice) {
    const a = await tts.generate(text, { voice, speed: 1 });
    return { rate: a.sampling_rate, data: b64(a.audio) };
  },
};
</script></head><body></body></html>`;

const SHIMS: Record<string, string> = {
  '/shim/fs.js': `export default { async readFile(p) { const r = await fetch(p); if (!r.ok) throw new Error('voice file missing: ' + p); return { buffer: await r.arrayBuffer() }; } };\n`,
  '/shim/path.js': `export default { resolve(...parts) { return '${VOICE_PREFIX}voices/' + String(parts[parts.length - 1]).split('/').pop(); } };\n`,
};

/** The server mount for an installed voice folder. */
export function voiceMount(dir: string): Mount {
  return { prefix: VOICE_PREFIX, dir, files: { '/page.html': PAGE, ...SHIMS } };
}

export interface SpokenLine {
  /** Mono, SAMPLE_RATE, silence trimmed, loudness normalised. */
  samples: Float32Array;
  seconds: number;
}

/** Speaks each text with one voice. The server must have been started with voiceMount(). */
export async function speakLines(browser: Browser, server: PageServer, voice: VoiceId, texts: readonly string[], log: (m: string) => void = () => undefined): Promise<SpokenLine[]> {
  const page = await browser.newPage();
  const errors: string[] = [];
  const blocked: string[] = [];
  page.on('pageerror', (e) => errors.push(e instanceof Error ? e.message : String(e)));
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(`${server.url}/`) || u.startsWith('data:') || u.startsWith('blob:')) void r.continue();
    else { blocked.push(u); void r.abort(); }
  });
  const fail = (what: string, e: unknown) => new Error(`Voiceover failed (${what}): ${(e as Error)?.message ?? String(e)}${errors.length ? ` (${errors.join('; ')})` : ''}${blocked.length ? ` (blocked: ${blocked.slice(0, 3).join(', ')})` : ''}`);
  try {
    await page.goto(`${server.url}${VOICE_PREFIX}page.html`, { waitUntil: 'load' });
    try {
      await page.waitForFunction('!!window.shipshowVoice', { timeout: 30000 });
      const info = await page.evaluate(() => (window as unknown as { shipshowVoice: { load(): Promise<{ threads: number | null }> } }).shipshowVoice.load());
      log(`Voiceover: model loaded (${info.threads ?? 1} threads)`);
    } catch (e) { throw fail('loading the voice model', e); }
    const out: SpokenLine[] = [];
    for (const [i, text] of texts.entries()) {
      log(`Voiceover: line ${i + 1} of ${texts.length}`);
      let r: { rate: number; data: string };
      try {
        r = await page.evaluate((t, v) => (window as unknown as { shipshowVoice: { speak(t: string, v: string): Promise<{ rate: number; data: string }> } }).shipshowVoice.speak(t, v), text, voice);
      } catch (e) { throw fail(`line ${i + 1}`, e); }
      const raw = new Float32Array(new Uint8Array(Buffer.from(r.data, 'base64')).buffer); // a copy: aligned
      const samples = normalizeVoice(resample(trimSilence(raw, r.rate), r.rate, SAMPLE_RATE));
      if (samples.length === 0) throw new Error(`Voiceover failed: line ${i + 1} came out silent.`);
      out.push({ samples, seconds: samples.length / SAMPLE_RATE });
    }
    if (blocked.length) throw fail('the page tried to use the network', new Error('blocked'));
    return out;
  } finally {
    await page.close().catch(() => undefined);
  }
}
