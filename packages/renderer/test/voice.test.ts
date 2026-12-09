import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChrome, findFfmpeg, renderStoryboard, voiceInstalled } from '../src/node/index.js';
import {
  DUCK, DUCK_ATTACK, DUCK_RELEASE, MIX_PEAK, SAMPLE_RATE, VOICE_PEAK, duckGain, duckSpans, mixVoiceover, normalizeVoice, resample, toSrt, trimSilence,
} from '../src/node/mix.js';
import { startServer } from '../src/node/server.js';
import { voiceMount } from '../src/node/voice.js';
import { VOICE_FILES, installVoice } from '../src/node/voice-install.js';

const tone = (seconds: number, amp: number, rate = SAMPLE_RATE, hz = 220) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));

describe('voiceover mix', () => {
  const spans = [{ start: 2, end: 4 }];

  it('ducks the music to ~28% under speech, with smooth ramps', () => {
    expect(DUCK).toBeGreaterThanOrEqual(0.25);
    expect(DUCK).toBeLessThanOrEqual(0.3);
    expect(duckGain(0, spans)).toBe(1);
    expect(duckGain(2 - DUCK_ATTACK - 0.01, spans)).toBe(1);
    expect(duckGain(3, spans)).toBe(DUCK);
    expect(duckGain(4 + DUCK_RELEASE + 0.01, spans)).toBe(1);
    // Ramps move one way only.
    let prev = 1;
    for (let t = 2 - DUCK_ATTACK; t <= 2; t += 0.01) { const g = duckGain(t, spans); expect(g).toBeLessThanOrEqual(prev + 1e-12); prev = g; }
    for (let t = 4; t <= 4 + DUCK_RELEASE; t += 0.01) { const g = duckGain(t, spans); expect(g).toBeGreaterThanOrEqual(prev - 1e-12); prev = g; }
    // Two close lines: the music stays down between them; far apart, it comes back.
    expect(duckSpans([{ start: 4.4, end: 6 }, { start: 2, end: 4 }])).toEqual([{ start: 2, end: 6 }]);
    expect(duckGain(4.3, duckSpans([{ start: 2, end: 4 }, { start: 4.4, end: 6 }]))).toBe(DUCK);
    expect(duckSpans([{ start: 2, end: 4 }, { start: 6, end: 7 }])).toHaveLength(2);
  });

  it('places each line at its start time and never clips', () => {
    const music = new Float32Array(Math.round(6 * SAMPLE_RATE) * 2).fill(0.9); // very loud music
    const voice = tone(1, VOICE_PEAK);
    const out = mixVoiceover(music, 6, [{ start: 2, samples: voice }]);
    expect(out.length).toBe(6 * SAMPLE_RATE * 2);
    let peak = 0;
    for (const s of out) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeLessThanOrEqual(MIX_PEAK + 1e-6);
    // Before the line: the music only (scaled by the one mix gain); during: ducked music + voice.
    const g = out[0]! / 0.9;
    expect(out[Math.round(1 * SAMPLE_RATE) * 2]).toBeCloseTo(0.9 * g, 5);
    const i = Math.round(2.5 * SAMPLE_RATE);
    expect(out[i * 2]).toBeCloseTo((0.9 * DUCK + voice[i - 2 * SAMPLE_RATE]!) * g, 4);
    expect(out[i * 2]).toBe(out[i * 2 + 1]); // voice in the centre
  });

  it('leaves a quiet mix untouched and works without music', () => {
    const voice = tone(0.5, 0.3);
    const out = mixVoiceover(undefined, 2, [{ start: 1, samples: voice }]);
    expect(out[0]).toBe(0);
    expect(out[(SAMPLE_RATE + 100) * 2]).toBeCloseTo(voice[100]!, 6);
  });

  it('normalises speech without passing the peak limit', () => {
    const quiet = normalizeVoice(tone(1, 0.01));
    let peak = 0;
    for (const s of quiet) peak = Math.max(peak, Math.abs(s));
    expect(peak).toBeLessThanOrEqual(VOICE_PEAK + 1e-6);
    expect(peak).toBeGreaterThan(0.2);
    expect(normalizeVoice(new Float32Array(10)).every((s) => s === 0)).toBe(true);
  });

  it('trims silence and resamples 24 kHz to 44.1 kHz', () => {
    const s = new Float32Array(24000);
    s.set(tone(0.5, 0.5, 24000), 6000);
    const t = trimSilence(s, 24000);
    expect(t.length / 24000).toBeGreaterThan(0.5);
    expect(t.length / 24000).toBeLessThan(0.6);
    const r = resample(t, 24000, 44100);
    expect(r.length).toBe(Math.floor((t.length * 44100) / 24000));
    expect(trimSilence(new Float32Array(100), 24000).length).toBe(0);
  });

  it('is deterministic', () => {
    const stereo = (m: Float32Array) => Float32Array.from({ length: m.length * 2 }, (_, i) => m[i >> 1]!);
    const a = mixVoiceover(stereo(tone(3, 0.5)), 3, [{ start: 1, samples: tone(1, 0.6, SAMPLE_RATE, 330) }]);
    const b = mixVoiceover(stereo(tone(3, 0.5)), 3, [{ start: 1, samples: tone(1, 0.6, SAMPLE_RATE, 330) }]);
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
  });
});

describe('subtitles (.srt)', () => {
  it('numbers cues and formats times as HH:MM:SS,mmm', () => {
    const srt = toSrt([{ start: 5.8, end: 7.717, text: 'Get a reminder for every dose.' }, { start: 0.2, end: 1.66, text: 'Never miss a dose again.' }]);
    expect(srt).toBe('1\n00:00:00,200 --> 00:00:01,660\nNever miss a dose again.\n\n2\n00:00:05,800 --> 00:00:07,717\nGet a reminder for every dose.\n');
    expect(toSrt([{ start: 3723.5, end: 3724, text: 'x' }])).toContain('01:02:03,500 --> 01:02:04,000');
  });

  it('wraps at 42 characters and splits lines longer than two rows', () => {
    const one = toSrt([{ start: 0, end: 3, text: 'Meet PillPal, a simple pill reminder for families.' }]);
    expect(one.split('\n').slice(2, 4)).toEqual(['Meet PillPal, a simple pill reminder for', 'families.']);
    const text = 'ShipShow turns a project folder into a post video, two reels, an image and captions, all rendered on your own computer.';
    const blocks = toSrt([{ start: 10, end: 16, text }]).trim().split('\n\n');
    expect(blocks.length).toBe(2);
    for (const b of blocks) for (const row of b.split('\n').slice(2)) expect(row.length).toBeLessThanOrEqual(42);
    expect(blocks[0]).toMatch(/^1\n00:00:10,000 --> /);
    expect(blocks[1]).toMatch(/--> 00:00:16,000\n/);
    // The words are all there, in order.
    expect(blocks.map((b) => b.split('\n').slice(2).join(' ')).join(' ')).toBe(text);
  });
});

describe('voice component download', () => {
  let home: string;
  const old = process.env.SHIPSHOW_HOME;
  beforeAll(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-voice-home-')); process.env.SHIPSHOW_HOME = home; });
  afterAll(() => {
    if (old === undefined) delete process.env.SHIPSHOW_HOME; else process.env.SHIPSHOW_HOME = old;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('pins every file by size and SHA-256, from the announced hosts only', () => {
    for (const f of VOICE_FILES) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.size).toBeGreaterThan(0);
      expect(['huggingface.co', 'cdn.jsdelivr.net']).toContain(new URL(f.url).host);
      expect(f.url).not.toMatch(/\/resolve\/main\//); // a fixed model revision
    }
  });

  it('installs nothing when a file does not match its checksum', async () => {
    const requested: string[] = [];
    const fake = async (url: string) => {
      requested.push(url);
      const f = VOICE_FILES.find((v) => v.url === url)!;
      return new Response(new Uint8Array(f.size)); // right size, wrong bytes
    };
    await expect(installVoice(() => undefined, fake)).rejects.toThrow(/checksum/);
    expect(requested).toHaveLength(1);
    expect(voiceInstalled()).toBeUndefined();
    expect(fs.readdirSync(path.join(home, 'voice'))).toEqual([]); // no partial folder left
  });

  it('refuses a truncated download', async () => {
    const fake = async (url: string) => new Response(new Uint8Array(Math.max(0, VOICE_FILES.find((v) => v.url === url)!.size - 1)));
    await expect(installVoice(() => undefined, fake)).rejects.toThrow(/incomplete/);
    expect(voiceInstalled()).toBeUndefined();
  });

  it('needs the verified marker and every file at its size', () => {
    const dir = path.join(home, 'voice', 'kokoro-82m-v1.0-q8.1');
    for (const f of VOICE_FILES) {
      fs.mkdirSync(path.dirname(path.join(dir, f.rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, f.rel), Buffer.alloc(f.size > 2e6 ? 1 : f.size));
    }
    expect(voiceInstalled()).toBeUndefined(); // no marker
    fs.writeFileSync(path.join(dir, 'verified.json'), JSON.stringify({ version: 'kokoro-82m-v1.0-q8.1', files: Object.fromEntries(VOICE_FILES.map((f) => [f.rel, f.size])) }));
    expect(voiceInstalled()).toBeUndefined(); // a large file has the wrong size
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

function get(url: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => http.get(url, (res) => {
    let body = '';
    res.on('data', (d: Buffer) => { body += d.toString(); });
    res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
  }).on('error', reject));
}

describe('voice page server', () => {
  it('serves the voice folder and page cross-origin isolated, and nothing outside it', async () => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-voice-srv-'));
    const web = path.join(t, 'web');
    const vdir = path.join(t, 'voice');
    fs.mkdirSync(web);
    fs.mkdirSync(path.join(vdir, 'js'), { recursive: true });
    fs.writeFileSync(path.join(web, 'index.html'), '<html></html>');
    fs.writeFileSync(path.join(vdir, 'js', 'kokoro.js'), 'export {}');
    fs.writeFileSync(path.join(t, 'secret.txt'), 'no');
    const s = await startServer(web, voiceMount(vdir));
    try {
      const page = await get(`${s.url}/voice/page.html`);
      expect(page.status).toBe(200);
      expect(page.headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(page.headers['cross-origin-embedder-policy']).toBe('require-corp');
      expect(page.body).toContain('env.allowRemoteModels = false');
      expect(page.body).not.toMatch(/https?:\/\//); // no CDN, no Hugging Face: local files only
      const js = await get(`${s.url}/voice/js/kokoro.js`);
      expect(js.status).toBe(200);
      expect(js.headers['content-type']).toBe('text/javascript');
      expect((await get(`${s.url}/voice/..%2fsecret.txt`)).status).toBe(404);
      expect((await get(`${s.url}/index.html`)).headers['cross-origin-opener-policy']).toBeUndefined();
    } finally {
      await s.close();
      fs.rmSync(t, { recursive: true, force: true });
    }
  });
});

// Real voice: runs only where the voice component, Chrome and FFmpeg are installed.
describe.skipIf(!voiceInstalled() || !findChrome() || !findFfmpeg())('voiceover (integration)', () => {
  it('speaks the lines into the walkthrough and writes the .srt', async () => {
    const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-voice-proj-'));
    try {
      fs.writeFileSync(path.join(proj, 'README.md'), '# PillPal\n\nNever miss a dose.\n\n- Dose reminders\n- Family schedule\n');
      const sb = {
        version: 1,
        input: { root: proj, kind: 'project' },
        project: { name: 'PillPal', pitch: 'Never miss a dose' },
        labels: { type: '1', purpose: 'portfolio', industry: 'health', audience: 'public' },
        scene: 'S1',
        content: { features: [{ text: 'Dose reminders' }, { text: 'Family schedule' }] },
        cta: { text: 'See the code' },
        style: { music: false },
        voiceover: { voice: 'am_michael', lines: [{ beat: 'features', feature: 1, text: 'One schedule for the whole family, shared with everyone who helps.' }] },
        outputs: { post: '4:5', reels: 1, image: false },
        sources: {
          'project.name': 'README.md#L1', 'project.pitch': 'README.md#L3', 'content.features[0]': 'README.md#L5',
          'content.features[1]': 'README.md#L6', 'voiceover.lines[0]': 'README.md#L6',
        },
      };
      const out = path.join(proj, 'out');
      const r = await renderStoryboard(sb, { outputDir: out, only: ['walkthrough'], workers: 2 });
      const mp4 = r.files.find((f) => f.kind === 'walkthrough')!;
      const srt = r.files.find((f) => f.kind === 'subtitles')!;
      expect(path.basename(srt.path)).toBe('reel-1-walkthrough.srt');
      // Feature 1 starts at 2 + 3 + 6 = 11 s; the line starts 0.2 s later.
      expect(fs.readFileSync(srt.path, 'utf8')).toMatch(/^1\n00:00:11,200 --> 00:00:1\d,\d{3}\nOne schedule/);
      // Speech (the only sound: music is off) is inside feature 1's slot (11–17 s).
      const probe = spawnSync(findFfmpeg()!, ['-hide_banner', '-i', mp4.path, '-af', 'silencedetect=n=-40dB:d=0.6', '-f', 'null', '-'], { encoding: 'utf8' });
      expect(probe.stderr).toMatch(/Audio: aac/);
      const starts = [...probe.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
      const ends = [...probe.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
      expect(starts[0]).toBe(0);
      expect(ends[0]).toBeGreaterThan(11.1);
      expect(ends[0]).toBeLessThan(11.6);
      expect(starts[1]).toBeGreaterThan(13);
      expect(starts[1]).toBeLessThan(17);
      expect(mp4.seconds).toBe(21);
    } finally {
      fs.rmSync(proj, { recursive: true, force: true });
    }
  }, 300000);
});
