# Voice (optional voiceover)

ShipShow bundles **no voice files and no speech code**. The voiceover is an optional component that the `setup` tool downloads with `voice: true`, only after the user agreed, into `~/.shipshow/voice/kokoro-82m-v1.0-q8.1/`. Rendering never downloads anything: the renderer's headless Chrome loads these files from ShipShow's local page server, and every other request is blocked.

Every file is pinned to an exact version, size and SHA-256 (`packages/renderer/src/node/voice-install.ts`); a file that doesn't match is not installed. The licence texts are downloaded next to the files (`licenses/` and the model's `README.md`).

| Component | Version | Licence | Source | File (size, SHA-256) |
|---|---|---|---|---|
| Kokoro-82M model, ONNX 8-bit (hexgrad; ONNX export by onnx-community) | v1.0, revision `1939ad2a8e416c0acfeecc08a694d14ef25f2231` | Apache-2.0 | https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX (original: https://huggingface.co/hexgrad/Kokoro-82M) | `onnx/model_quantized.onnx` (92,361,116 B, `fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478`) |
| Model config and tokenizer | same revision | Apache-2.0 | same | `config.json` (44 B, `df34b4f9…a36f`), `tokenizer.json` (3,497 B, `77a02c8e…0a34`), `tokenizer_config.json` (113 B, `be1cb066…5d20`), `README.md` (10,627 B, `b8fd888b…e9d8`) |
| Voices: af_heart (US, female), am_michael (US, male), bf_emma (UK, female), bm_george (UK, male) | same revision | Apache-2.0 | same, `voices/` | 522,240 B each: `af_heart.bin` `d583ccff…8f0b`, `am_michael.bin` `1d1f21dd…5ba1`, `bf_emma.bin` `669fe064…3b73`, `bm_george.bin` `c4b235a4…c9bc` |
| kokoro-js (text → phonemes → model → audio) | 1.2.1 | Apache-2.0 | https://www.npmjs.com/package/kokoro-js (downloaded from cdn.jsdelivr.net/npm) | `dist/kokoro.js` (10,979 B, `31b1db2a…8b7d`) |
| Transformers.js (runs the model; includes ONNX Runtime Web 1.22.0-dev.20250409-89f8206ba4, MIT, and @huggingface/jinja, MIT) | 3.5.1 | Apache-2.0 | https://www.npmjs.com/package/@huggingface/transformers | `dist/transformers.min.js` (849,451 B, `79fad8c1…09d8`) |
| ONNX Runtime Web WebAssembly (shipped in the Transformers.js package) | 1.22.0-dev.20250409-89f8206ba4 | MIT | https://github.com/microsoft/onnxruntime | `ort-wasm-simd-threaded.jsep.wasm` (21,596,019 B, `c46655e8…fa39`), `ort-wasm-simd-threaded.jsep.mjs` (44,484 B, `08fb86ec…a5b9`) |
| phonemizer.js (text → phonemes) | 1.2.1 | Apache-2.0 for the wrapper; **it contains eSpeak NG compiled to WebAssembly, which is GPL-3.0-or-later** | https://www.npmjs.com/package/phonemizer, https://github.com/xenova/phonemizer.js; eSpeak NG: https://github.com/espeak-ng/espeak-ng | `dist/phonemizer.js` (1,322,380 B, `193481f4…9bec`) |
| Licence texts | — | — | cdn.jsdelivr.net/npm (`kokoro-js@1.2.1/LICENSE`, `phonemizer@1.2.1/LICENSE`, `@huggingface/transformers@3.5.1/LICENSE`) | 11,357 B `c71d239d…0ab4` (×2), 11,358 B `cfc7749b…3d30` |

Total download: about 118 MB (118,321,742 bytes). Full hashes: `VOICE_FILES` in `packages/renderer/src/node/voice-install.ts`.

**GPL component.** eSpeak NG (inside `phonemizer.js`) is GPL-3.0-or-later. Like FFmpeg, it is never part of ShipShow's MIT bundle: the user downloads it from its public npm release, it runs as a separate program in the browser, and ShipShow's own code only talks to it through the kokoro-js interface. ShipShow does not change or redistribute it.

**Using the audio.** The model and voices are Apache-2.0, which allows commercial use. The spoken audio is generated on the user's computer from the user's own text and can be posted on social media. (Platforms may ask creators to label AI-generated voices; that is up to the user.)

Hosts used by the download: `cdn.jsdelivr.net`, `huggingface.co`, and Hugging Face's file CDN it redirects to (`us.aws.cdn.hf.co` for large files).
