// Background music, synthesised in code: one style per mood. Nothing is downloaded, so there is no
// third-party licence to check (docs/PHASE0-NOTES.md §5). Deterministic: same input, same file.
import type { Mood } from '@shipshow/shared';

const SR = 44100;

interface Style { bpm: number; chords: number[][]; pad: number; bass: number; arp: number; kick: number; hat: number; clap: number; bright: number }

// Chords as MIDI notes.
const STYLES: Record<Mood, Style> = {
  calm: { bpm: 84, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 69]], pad: 0.22, bass: 0.18, arp: 0.08, kick: 0.0, hat: 0.0, clap: 0, bright: 0.35 },
  energetic: { bpm: 118, chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], pad: 0.13, bass: 0.26, arp: 0.07, kick: 0.5, hat: 0.06, clap: 0.12, bright: 0.6 },
  techy: { bpm: 104, chords: [[62, 65, 69], [58, 62, 65], [53, 57, 60], [60, 64, 67]], pad: 0.14, bass: 0.24, arp: 0.1, kick: 0.38, hat: 0.05, clap: 0, bright: 0.5 },
};

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Band-limited-ish saw from a few harmonics (soft, no aliasing at these pitches). */
function saw(phase: number, harmonics: number): number {
  let v = 0;
  for (let k = 1; k <= harmonics; k++) v += Math.sin(2 * Math.PI * k * phase) / k;
  return v * 0.55;
}

/** Deterministic noise. */
function noise(i: number): number {
  let x = (i * 374761393) ^ 0x5bd1e995;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) & 0xffff) / 32768 - 1;
}

export function synthesize(mood: Mood, seconds: number, opts: { fadeOut?: number } = {}): Float32Array {
  const st = STYLES[mood];
  const n = Math.ceil(seconds * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const beat = 60 / st.bpm;
  const bar = beat * 4;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const barIdx = Math.floor(t / bar);
    const chord = st.chords[barIdx % st.chords.length]!;
    const inBar = t - barIdx * bar;
    const inBeat = t % beat;
    const beatIdx = Math.floor(inBar / beat);

    // Pad: detuned chord, slow swell each bar.
    const swell = Math.min(1, inBar / (bar * 0.35)) * (0.75 + 0.25 * Math.cos((inBar / bar) * Math.PI * 2));
    let pad = 0;
    for (const note of chord) {
      const f = hz(note);
      pad += saw(f * t, 4) + saw(f * 1.004 * t + 0.3, 4);
    }
    pad = (pad / (chord.length * 2)) * st.pad * swell;

    // Bass: root note, plucked on each beat.
    const bassEnv = Math.exp(-inBeat * (st.kick > 0 ? 6 : 2.5));
    const bass = Math.sin(2 * Math.PI * hz(chord[0]! - 24) * t) * bassEnv * st.bass;

    // Arpeggio: chord notes in sixteenths, an octave up.
    const sixteenth = beat / 4;
    const step = Math.floor(t / sixteenth);
    const arpNote = chord[step % chord.length]! + 12;
    const arpEnv = Math.exp(-((t % sixteenth) / sixteenth) * 4.5);
    const arp = Math.sin(2 * Math.PI * hz(arpNote) * t) * arpEnv * st.arp * (0.6 + 0.4 * Math.sin(step * 0.7));

    // Drums.
    const kick = st.kick > 0 ? Math.sin(2 * Math.PI * (45 + 90 * Math.exp(-inBeat * 30)) * inBeat) * Math.exp(-inBeat * 9) * st.kick : 0;
    const eighth = beat / 2;
    const hatT = t % eighth;
    const hat = st.hat > 0 ? noise(i) * Math.exp(-hatT * 60) * st.hat * (Math.floor(t / eighth) % 2 === 1 ? 1 : 0.5) : 0;
    const clap = st.clap > 0 && (beatIdx === 1 || beatIdx === 3) ? noise(i * 7) * Math.exp(-inBeat * 25) * st.clap : 0;

    // Gentle low-pass on the tonal parts.
    const tonal = pad + arp;
    lp += (tonal - lp) * st.bright;
    const mono = lp + bass + kick;
    L[i] = mono + hat * 0.7 + clap * 0.9 + arp * 0.15;
    R[i] = mono + hat * 1.0 + clap * 0.8 - arp * 0.15;
  }
  // Fades and normalisation (peak at -6 dBFS).
  const fadeIn = 0.4 * SR, fadeOut = (opts.fadeOut ?? 1.2) * SR;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]!), Math.abs(R[i]!));
  const gain = peak > 0 ? 0.5 / peak : 1;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / fadeIn, (n - i) / fadeOut);
    out[i * 2] = L[i]! * gain * env;
    out[i * 2 + 1] = R[i]! * gain * env;
  }
  return out;
}

/** 16-bit stereo WAV. */
export function toWav(stereo: Float32Array): Buffer {
  const frames = stereo.length / 2;
  const buf = Buffer.alloc(44 + frames * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + frames * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < stereo.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, stereo[i]!)) * 32767), 44 + i * 2);
  return buf;
}
