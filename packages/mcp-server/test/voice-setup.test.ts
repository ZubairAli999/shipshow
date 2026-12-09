import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { handleListScenes, handleSetup, type Content } from '../src/handlers.js';

const text = (c: Content[]) => c.map((x) => (x.kind === 'text' ? x.text : '')).join('\n');

describe('setup: optional voice component', () => {
  let home: string;
  const old = process.env.SHIPSHOW_HOME;
  beforeAll(() => { home = fs.mkdtempSync(path.join(os.tmpdir(), 'shipshow-setup-voice-')); process.env.SHIPSHOW_HOME = home; });
  afterAll(() => {
    vi.unstubAllGlobals();
    if (old === undefined) delete process.env.SHIPSHOW_HOME; else process.env.SHIPSHOW_HOME = old;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it('never downloads without confirm, and lists the voice download with its size', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in this test')));
    vi.stubGlobal('fetch', fetchSpy);
    const r = JSON.parse(text(await handleSetup({ voice: true }))) as { ready: boolean; needsDownload: { name: string; size: string; from: string }[]; howTo: string };
    expect(r.ready).toBe(false);
    const voice = r.needsDownload.find((d) => /Voiceover/.test(d.name));
    expect(voice?.size).toMatch(/^about 1\d\d MB$/);
    expect(voice?.from).toContain('huggingface.co');
    expect(r.howTo).toMatch(/confirm: true and voice: true/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(home, 'voice'))).toBe(false);
  });

  it('does not offer the voice as a download unless asked, only mentions it', async () => {
    const r = JSON.parse(text(await handleSetup({}))) as { needsDownload?: { name: string }[]; voice: string };
    expect((r.needsDownload ?? []).some((d) => /Voiceover/.test(d.name))).toBe(false);
    expect(r.voice).toMatch(/not installed \(optional/);
  });

  it('lists the voices and limits for the agent', () => {
    const r = JSON.parse(text(handleListScenes())) as { voiceover: { voices: Record<string, string>; lineChars: number } };
    expect(Object.keys(r.voiceover.voices)).toEqual(['af_heart', 'am_michael', 'bf_emma', 'bm_george']);
    expect(r.voiceover.lineChars).toBe(120);
  });
});
