// The optional voice component: Kokoro-82M text-to-speech, run inside the renderer's headless Chrome
// (WebAssembly). Nothing of it is bundled with ShipShow: setup downloads these exact files into
// ~/.shipshow/voice/ after the user agreed, checks each one's size and SHA-256, and only then marks the
// folder as verified. Rendering never downloads anything. Licences: assets/voice/LICENSES.md.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cacheDir } from './tools.js';

export interface VoiceFile { rel: string; url: string; size: number; sha256: string }

/** Bump when any file changes: an older folder is then ignored and downloaded again. */
export const VOICE_VERSION = 'kokoro-82m-v1.0-q8.1';
export const VOICE_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

const HF = `https://huggingface.co/${VOICE_MODEL_ID}/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231`;
const NPM = 'https://cdn.jsdelivr.net/npm';
const MODEL = `models/${VOICE_MODEL_ID}`;

export const VOICE_FILES: readonly VoiceFile[] = [
  // Speech runtime (JavaScript + WebAssembly).
  { rel: 'js/kokoro.js', url: `${NPM}/kokoro-js@1.2.1/dist/kokoro.js`, size: 10979, sha256: '31b1db2aa4a7411f55786900f0cbdd0351f1063859b107f9a99699a03b098b7d' },
  { rel: 'js/phonemizer.js', url: `${NPM}/phonemizer@1.2.1/dist/phonemizer.js`, size: 1322380, sha256: '193481f474f7c1ea81df3195d18b45df8ef7254dbdccb3f193d60215c4897bec' },
  { rel: 'js/transformers.min.js', url: `${NPM}/@huggingface/transformers@3.5.1/dist/transformers.min.js`, size: 849451, sha256: '79fad8c1c2fd165bf1e77ace20ce023fab4dc13b6621f0e586c9b8c59c4d09d8' },
  { rel: 'ort/ort-wasm-simd-threaded.jsep.mjs', url: `${NPM}/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.mjs`, size: 44484, sha256: '08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9' },
  { rel: 'ort/ort-wasm-simd-threaded.jsep.wasm', url: `${NPM}/@huggingface/transformers@3.5.1/dist/ort-wasm-simd-threaded.jsep.wasm`, size: 21596019, sha256: 'c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39' },
  // Model (8-bit quantised) and its tokenizer.
  { rel: `${MODEL}/config.json`, url: `${HF}/config.json`, size: 44, sha256: 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f' },
  { rel: `${MODEL}/tokenizer.json`, url: `${HF}/tokenizer.json`, size: 3497, sha256: '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34' },
  { rel: `${MODEL}/tokenizer_config.json`, url: `${HF}/tokenizer_config.json`, size: 113, sha256: 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20' },
  { rel: `${MODEL}/onnx/model_quantized.onnx`, url: `${HF}/onnx/model_quantized.onnx`, size: 92361116, sha256: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478' },
  // Voices.
  { rel: 'voices/af_heart.bin', url: `${HF}/voices/af_heart.bin`, size: 522240, sha256: 'd583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b' },
  { rel: 'voices/am_michael.bin', url: `${HF}/voices/am_michael.bin`, size: 522240, sha256: '1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1' },
  { rel: 'voices/bf_emma.bin', url: `${HF}/voices/bf_emma.bin`, size: 522240, sha256: '669fe0647f9dd04fcab92f1439a40eeb4c8b4ab1f82e4996fe3d918ce4a63b73' },
  { rel: 'voices/bm_george.bin', url: `${HF}/voices/bm_george.bin`, size: 522240, sha256: 'c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc' },
  // Licence texts, kept next to the files they cover.
  { rel: 'licenses/kokoro-js-LICENSE.txt', url: `${NPM}/kokoro-js@1.2.1/LICENSE`, size: 11357, sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' },
  { rel: 'licenses/phonemizer-LICENSE.txt', url: `${NPM}/phonemizer@1.2.1/LICENSE`, size: 11357, sha256: 'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4' },
  { rel: 'licenses/transformers-LICENSE.txt', url: `${NPM}/@huggingface/transformers@3.5.1/LICENSE`, size: 11358, sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30' },
  { rel: `${MODEL}/README.md`, url: `${HF}/README.md`, size: 10627, sha256: 'b8fd888b4782f4d4ae85e2f1587cafd727037f4f138f72429ef1bd5908c0e9d8' },
];

export const VOICE_DOWNLOAD_BYTES = VOICE_FILES.reduce((a, f) => a + f.size, 0);

export interface VoiceDownload { name: string; size: string; from: string }
export const VOICE_DOWNLOAD: VoiceDownload = {
  name: 'Voiceover (Kokoro-82M text-to-speech; speaks the walkthrough reel on this computer)',
  size: `about ${Math.round(VOICE_DOWNLOAD_BYTES / 1e6)} MB`,
  from: 'huggingface.co (model and voices), cdn.jsdelivr.net (speech runtime from npm)',
};

interface Marker { version: string; files: Record<string, number> }

export function voiceBaseDir(): string {
  return path.join(cacheDir(), 'voice');
}
export function voiceDir(): string {
  return path.join(voiceBaseDir(), VOICE_VERSION);
}

/** The installed voice folder, only if setup verified it (and no file went missing or changed size). */
export function voiceInstalled(): string | undefined {
  const dir = voiceDir();
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'verified.json'), 'utf8')) as Marker;
    if (m.version !== VOICE_VERSION) return undefined;
    for (const f of VOICE_FILES) if (m.files[f.rel] !== f.size || fs.statSync(path.join(dir, f.rel)).size !== f.size) return undefined;
    return dir;
  } catch {
    return undefined;
  }
}

export type Fetch = (url: string) => Promise<Response>;

async function downloadOne(f: VoiceFile, dest: string, fetchFn: Fetch): Promise<void> {
  const res = await fetchFn(f.url);
  if (!res.ok || !res.body) throw new Error(`${path.basename(f.rel)}: download failed (HTTP ${res.status})`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const hash = createHash('sha256');
  const fd = fs.openSync(dest, 'wx');
  let n = 0;
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      n += chunk.length;
      if (n > f.size) throw new Error(`${path.basename(f.rel)} is larger than expected; not installed.`);
      hash.update(chunk);
      fs.writeSync(fd, chunk);
    }
  } finally {
    fs.closeSync(fd);
  }
  if (n !== f.size) throw new Error(`${path.basename(f.rel)} download was incomplete (${n} of ${f.size} bytes). Run setup again.`);
  if (hash.digest('hex') !== f.sha256) throw new Error(`${path.basename(f.rel)} does not match the expected checksum; not installed.`);
}

/**
 * Downloads the voice component into a private partial folder, checks every file, then renames the
 * folder into place and writes the verified marker last. Any failure leaves nothing half-installed.
 */
export async function installVoice(log: (m: string) => void = () => undefined, fetchFn: Fetch = (u) => fetch(u)): Promise<string> {
  const done = voiceInstalled();
  if (done) return done;
  const base = voiceBaseDir();
  fs.mkdirSync(base, { recursive: true });
  // Leftovers of an interrupted setup, and older voice versions.
  for (const name of fs.readdirSync(base)) if (name !== VOICE_VERSION) fs.rmSync(path.join(base, name), { recursive: true, force: true });
  const tmp = fs.mkdtempSync(path.join(base, '.partial-'));
  try {
    let got = 0;
    for (const f of VOICE_FILES) {
      log(`Downloading voice: ${path.basename(f.rel)} (${(f.size / 1e6).toFixed(1)} MB)…`);
      await downloadOne(f, path.join(tmp, f.rel), fetchFn);
      got += f.size;
      log(`Voice download: ${Math.round((got / VOICE_DOWNLOAD_BYTES) * 100)}%`);
    }
    const dir = voiceDir();
    fs.rmSync(dir, { recursive: true, force: true }); // an unverified earlier attempt
    fs.renameSync(tmp, dir);
    const marker: Marker = { version: VOICE_VERSION, files: Object.fromEntries(VOICE_FILES.map((f) => [f.rel, f.size])) };
    const markerTmp = path.join(dir, `verified.json.${process.pid}.tmp`);
    fs.writeFileSync(markerTmp, JSON.stringify(marker, null, 1));
    fs.renameSync(markerTmp, path.join(dir, 'verified.json'));
    return dir;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
