/**
 * Edg3 Game — all sound, synthesized with WebAudio. No audio files to download, which keeps the
 * reveal snappy on an older Android phone. Client-only; the AudioContext is created lazily on the
 * first user gesture (browsers block autoplay otherwise). Every function is a no-op when audio
 * is unavailable or muted.
 */
import type { AmbientBed, LoopSound } from './catalog';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let noiseBuffer: AudioBuffer | null = null;

export function audioReady(): boolean { return !!ctx && ctx.state === 'running'; }

export function ensureAudio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

export function setMuted(m: boolean): void {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.05);
}
export function isMuted(): boolean { return muted; }

function noise(): AudioBuffer | null {
  if (!ctx) return null;
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

interface ToneOpts { type?: OscillatorType; gain?: number; at?: number; attack?: number; release?: number; slideTo?: number; dest?: AudioNode }

/** A single enveloped oscillator note. `at` is seconds from now. Returns the stop time. */
function tone(freq: number, dur: number, o: ToneOpts = {}): number {
  if (!ctx || !master) return 0;
  const t0 = ctx.currentTime + (o.at ?? 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + dur);
  const a = o.attack ?? 0.01, r = o.release ?? Math.min(0.2, dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(o.gain ?? 0.2, t0 + a);
  g.gain.setValueAtTime(o.gain ?? 0.2, Math.max(t0 + a, t0 + dur - r));
  g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(o.dest ?? master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
  return t0 + dur;
}

interface NoiseOpts { freq?: number; q?: number; type?: BiquadFilterType; gain?: number; at?: number; attack?: number; dest?: AudioNode }

/** A filtered noise burst. */
function hiss(dur: number, o: NoiseOpts = {}): void {
  if (!ctx || !master) return;
  const buf = noise(); if (!buf) return;
  const t0 = ctx.currentTime + (o.at ?? 0);
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.frequency.value = o.freq ?? 1000; f.Q.value = o.q ?? 1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(o.gain ?? 0.15, t0 + (o.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(o.dest ?? master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

// ── UI ────────────────────────────────────────────────────────────────────────────────────────

export function playUi(kind: 'blip' | 'open' | 'close' | 'discover' | 'ring' | 'energy' | 'drop'): void {
  if (!ensureAudio()) return;
  switch (kind) {
    case 'blip': tone(660, 0.06, { type: 'square', gain: 0.05 }); break;
    case 'open': tone(523, 0.08, { gain: 0.12 }); tone(784, 0.12, { gain: 0.12, at: 0.07 }); break;
    case 'close': tone(784, 0.08, { gain: 0.1 }); tone(523, 0.12, { gain: 0.1, at: 0.07 }); break;
    case 'discover': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, { gain: 0.14, at: i * 0.09, type: 'triangle' })); tone(1568, 0.6, { gain: 0.08, at: 0.4 }); break;
    // energy points ticking up after a call: a rising run of bright coin ticks, then a soft chord
    case 'energy': [784, 880, 988, 1047, 1175, 1319].forEach((f, i) => tone(f, 0.12, { gain: 0.09, at: i * 0.11, type: 'triangle' })); [523, 659, 784].forEach(f => tone(f, 0.9, { gain: 0.07, at: 0.72 })); break;
    case 'ring': [0, 0.9].forEach(at => { tone(880, 0.25, { gain: 0.1, at }); tone(1100, 0.25, { gain: 0.1, at: at + 0.3 }); }); break;
    // something landing on the lawn: a soft thump, then a little sparkle (the welcome gift)
    case 'drop': tone(150, 0.16, { gain: 0.22 }); tone(95, 0.26, { gain: 0.16, at: 0.03 }); [1319, 1568, 2093].forEach((f, i) => tone(f, 0.28, { gain: 0.07, at: 0.32 + i * 0.1, type: 'triangle' })); break;
  }
}

// ── haptics (2026-12-03, Derrick: "anytime you get energy points, the phone should vibrate") ──────────────────────
// Not sound, so it ignores the sound switch. Android browsers and the Android app buzz; iPhone Safari and desktops have
// no vibration and this quietly does nothing. Chrome refuses to vibrate before the first tap on the page, so a buzz
// asked for then (back from a call, the page freshly loaded) waits for that first tap, like the energy chime.

export const ENERGY_BUZZ = [18, 45, 18, 45, 60];
let lastEnergyBuzz = 0;

/** One short buzz, best effort. */
export function buzz(pattern: number | number[]): void {
  try { if (typeof navigator !== 'undefined') navigator.vibrate?.(pattern); } catch { /* no vibration on this phone */ }
}

/** The buzz for energy going up: once per gain (a second call within a second is the same gain and is skipped). */
export function buzzEnergy(): void {
  const now = Date.now();
  if (now - lastEnergyBuzz < 1000) return;
  lastEnergyBuzz = now;
  if (typeof navigator === 'undefined') return;
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (ua && !ua.hasBeenActive && typeof window !== 'undefined') {
    window.addEventListener('pointerdown', () => buzz(ENERGY_BUZZ), { once: true });
    return;
  }
  buzz(ENERGY_BUZZ);
}

// ── alien pets (2026-12-03): petting makes a little musical chirp, an original sound: two to four soft chord notes
// that glide upward, like an alien speaking in tones. Each pet has its own voice (pitch and timbre); the notes are picked
// fresh from a pentatonic scale every pet, so it never repeats exactly. Every fourth pet in a row is a happy trill.
const PET_VOICES: Record<string, { base: number; type: OscillatorType; interval: number }> = {
  mossling: { base: 392, type: 'triangle', interval: 1.5 },   // G4, a fifth
  moonshell: { base: 330, type: 'sine', interval: 1.26 },     // E4, a third
  rolypod: { base: 262, type: 'triangle', interval: 1.5 },    // C4, low and round
  lopstone: { base: 440, type: 'sine', interval: 1.335 },     // A4, a fourth
  crystapod: { base: 659, type: 'sine', interval: 1.5 },      // E5, bright, glassy
  glowarch: { base: 294, type: 'triangle', interval: 1.26 },  // D4, warm
  seaglass: { base: 523, type: 'sine', interval: 1.189 },     // C5, a little watery
  frostpuff: { base: 587, type: 'triangle', interval: 1.335 },// D5, light
  copperbloom: { base: 349, type: 'triangle', interval: 1.5 },// F4, metallic ring
  coralpuff: { base: 494, type: 'sine', interval: 1.26 },     // B4
};
const PENTATONIC = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2];

export function playPetChirp(species: string, happy = false): void {
  if (!ensureAudio() || !ctx) return;
  const v = PET_VOICES[species] ?? { base: 440, type: 'sine' as OscillatorType, interval: 1.5 };
  const notes = happy ? 5 : 2 + Math.floor(Math.random() * 3);
  const step = happy ? 0.075 : 0.11 + Math.random() * 0.03;
  let deg = Math.floor(Math.random() * 3);
  for (let i = 0; i < notes; i++) {
    deg = Math.max(0, Math.min(PENTATONIC.length - 1, deg + (happy ? 1 : Math.random() < 0.7 ? 1 : -1)));
    const f = v.base * PENTATONIC[deg];
    const at = i * step, dur = happy ? 0.12 : 0.15 + Math.random() * 0.05;
    const last = i === notes - 1;
    // the chord: root plus a second voice, both gliding up a touch, the last note held a little longer
    tone(f, last ? dur * 1.8 : dur, { type: v.type, gain: 0.11, at, attack: 0.012, slideTo: f * (last ? 1.12 : 1.04) });
    tone(f * v.interval, last ? dur * 1.8 : dur, { type: 'sine', gain: 0.06, at: at + 0.008, attack: 0.015, slideTo: f * v.interval * (last ? 1.12 : 1.04) });
  }
  // a breathy purr under it
  hiss(0.18 + notes * step, { freq: v.base * 2, q: 6, gain: 0.025, attack: 0.04 });
}

let stepGate = 0;
export function playFootstep(): void {
  if (!ctx || !master) return;
  const now = ctx.currentTime;
  if (now - stepGate < 0.22) return;
  stepGate = now;
  hiss(0.07, { freq: 300 + Math.random() * 200, type: 'lowpass', gain: 0.08 });
}

// ── Ambient beds (continuous until stopped) ───────────────────────────────────────────────────

export interface BedHandle { stop: () => void }

export function startBed(bed: AmbientBed): BedHandle {
  if (!ensureAudio() || !ctx || !master || bed === 'none') return { stop: () => {} };
  const c = ctx;
  const bus = c.createGain(); bus.gain.value = 0; bus.connect(master);
  bus.gain.linearRampToValueAtTime(1, c.currentTime + 1.5);
  const timers: number[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const every = (ms: number, jitter: number, fn: () => void) => {
    const loop = () => { fn(); timers.push(window.setTimeout(loop, ms + Math.random() * jitter)); };
    timers.push(window.setTimeout(loop, Math.random() * ms));
  };
  const continuousNoise = (freq: number, type: BiquadFilterType, gain: number, lfoHz: number, lfoDepth: number) => {
    const buf = noise(); if (!buf) return;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 0.7;
    const g = c.createGain(); g.gain.value = gain;
    const lfo = c.createOscillator(); lfo.frequency.value = lfoHz;
    const lg = c.createGain(); lg.gain.value = gain * lfoDepth;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(); lfo.start(); sources.push(src, lfo);
  };
  switch (bed) {
    case 'birds':
      every(1400, 2600, () => { const f = 1800 + Math.random() * 1500; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) tone(f, 0.09, { gain: 0.035, at: i * 0.12, slideTo: f * 1.3, dest: bus }); });
      continuousNoise(400, 'lowpass', 0.015, 0.1, 0.5);
      break;
    case 'wind': continuousNoise(500, 'bandpass', 0.07, 0.08, 0.8); break;
    case 'crickets': every(600, 400, () => { for (let i = 0; i < 6; i++) tone(4200, 0.02, { gain: 0.012, at: i * 0.045, type: 'square', dest: bus }); }); break;
    case 'rain': continuousNoise(2500, 'highpass', 0.05, 0.2, 0.3); every(250, 400, () => hiss(0.05, { freq: 3000 + Math.random() * 3000, gain: 0.03, dest: bus })); break;
    case 'waves': continuousNoise(700, 'lowpass', 0.08, 0.09, 0.9); break;
  }
  return {
    stop: () => {
      bus.gain.setTargetAtTime(0, c.currentTime, 0.4);
      timers.forEach(t => window.clearTimeout(t));
      window.setTimeout(() => { sources.forEach(s => { try { s.stop(); } catch { /* already stopped */ } }); bus.disconnect(); }, 1500);
    },
  };
}

// ── Object loops (a few seconds, scheduled once) ──────────────────────────────────────────────

const PENTA = [523, 587, 659, 784, 880, 1047, 1175, 1319];

/** Play a short loop for an object. Returns a stop function (fades out early if called). */
export function playLoop(loop: LoopSound): () => void {
  if (!ensureAudio() || !ctx || !master) return () => {};
  const c = ctx;
  const bus = c.createGain(); bus.gain.value = 1; bus.connect(master);
  const T = (f: number, d: number, o: ToneOpts = {}) => tone(f, d, { ...o, dest: bus });
  const H = (d: number, o: NoiseOpts = {}) => hiss(d, { ...o, dest: bus });
  const seq = (n: number, step: number, fn: (i: number, at: number) => void) => { for (let i = 0; i < n; i++) fn(i, i * step); };
  switch (loop) {
    case 'musicbox': seq(16, 0.22, (i, at) => T(PENTA[[0, 2, 4, 7, 5, 4, 2, 0][i % 8]], 0.5, { at, gain: 0.12, type: 'triangle', release: 0.4 })); break;
    case 'jam': seq(16, 0.25, (i, at) => { T([110, 110, 131, 147][Math.floor(i / 4)], 0.22, { at, gain: 0.12, type: 'sawtooth' }); if (i % 2) H(0.04, { at, freq: 6000, type: 'highpass', gain: 0.05 }); if (i % 4 === 0) H(0.12, { at, freq: 200, type: 'lowpass', gain: 0.2 }); }); break;
    case 'sizzle': seq(30, 0.12, (_i, at) => H(0.1, { at, freq: 3000 + Math.random() * 4000, type: 'highpass', gain: 0.04 + Math.random() * 0.05 })); break;
    case 'ovenBell': T(1760, 1.2, { gain: 0.15, type: 'triangle', release: 1 }); T(2637, 1.0, { gain: 0.06, at: 0.01, release: 0.9 }); T(1760, 1.2, { gain: 0.12, at: 1.4, release: 1 }); break;
    case 'bees': { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 180; const l = c.createOscillator(); l.frequency.value = 6; const lg = c.createGain(); lg.gain.value = 12; l.connect(lg); lg.connect(o.frequency); const f = c.createBiquadFilter(); f.frequency.value = 900; const g = c.createGain(); g.gain.value = 0.06; o.connect(f); f.connect(g); g.connect(bus); o.start(); l.start(); o.stop(c.currentTime + 3.5); l.stop(c.currentTime + 3.5); seq(5, 0.7, (_i, at) => T(2200 + Math.random() * 800, 0.1, { at: at + 0.3, gain: 0.03, slideTo: 2600 })); break; }
    case 'rain': seq(40, 0.09, (_i, at) => H(0.06, { at, freq: 2500 + Math.random() * 4000, type: 'bandpass', gain: 0.05 })); break;
    case 'brush': seq(6, 0.55, (_i, at) => H(0.4, { at, freq: 1200, type: 'bandpass', gain: 0.07, attack: 0.15 })); break;
    case 'spray': seq(5, 0.6, (_i, at) => H(0.35, { at, freq: 5000, type: 'highpass', gain: 0.08, attack: 0.05 })); break;
    case 'typewriter': seq(14, 0.16, (i, at) => { H(0.03, { at, freq: 2500, gain: 0.12 }); if (i === 13) T(2093, 0.5, { at: at + 0.2, gain: 0.08, type: 'triangle' }); }); break;
    case 'mail': T(880, 0.2, { gain: 0.1 }); T(1175, 0.35, { at: 0.22, gain: 0.1 }); H(0.25, { at: 0.8, freq: 800, type: 'lowpass', gain: 0.1 }); break;
    case 'whistle': T(2000, 0.5, { gain: 0.08, slideTo: 2800, type: 'sine' }); T(2800, 0.3, { at: 0.55, gain: 0.08, slideTo: 2000 }); break;
    case 'bounce': seq(6, 0, (i) => { const at = [0, 0.6, 1.05, 1.4, 1.65, 1.85][i]; H(0.12, { at, freq: 180, type: 'lowpass', gain: 0.25 }); T(90, 0.1, { at, gain: 0.15 }); }); break;
    case 'pageTurn': seq(3, 0.9, (_i, at) => H(0.3, { at, freq: 2000, type: 'bandpass', gain: 0.06, attack: 0.1 })); break;
    case 'hum': [131, 165, 196].forEach(f => T(f, 3, { gain: 0.05, attack: 0.6, release: 1.5 })); break;
    case 'chatter': seq(24, 0.14, (_i, at) => H(0.12, { at, freq: 500 + Math.random() * 900, type: 'bandpass', q: 3, gain: 0.04 + Math.random() * 0.04 })); seq(3, 1.1, (_i, at) => T(600 + Math.random() * 300, 0.2, { at: at + 0.3, gain: 0.03, slideTo: 900 })); break;
    case 'fire': seq(30, 0.11, (_i, at) => H(0.09, { at, freq: 600 + Math.random() * 600, type: 'lowpass', gain: 0.05 + Math.random() * 0.06 })); seq(5, 0.65, (_i, at) => H(0.03, { at: at + Math.random() * 0.3, freq: 3000, gain: 0.12 })); break;
    case 'wind': H(3, { freq: 500, type: 'bandpass', gain: 0.12, attack: 1 }); break;
    case 'balloon': seq(3, 1, (_i, at) => H(0.7, { at, freq: 350, type: 'lowpass', gain: 0.25, attack: 0.05 })); break;
    case 'hammer': seq(5, 0.45, (_i, at) => { H(0.08, { at, freq: 900, gain: 0.2 }); T(220, 0.08, { at, gain: 0.15, type: 'triangle' }); }); break;
    case 'creak': T(120, 1.2, { gain: 0.07, type: 'sawtooth', slideTo: 90 }); T(95, 1.2, { at: 1.5, gain: 0.07, type: 'sawtooth', slideTo: 130 }); break;
    case 'waves': H(2.2, { freq: 600, type: 'lowpass', gain: 0.14, attack: 0.9 }); H(2.2, { at: 2, freq: 500, type: 'lowpass', gain: 0.12, attack: 0.9 }); break;
    case 'oars': seq(3, 1.1, (_i, at) => { H(0.35, { at, freq: 900, type: 'lowpass', gain: 0.14, attack: 0.03 }); T(160, 0.1, { at, gain: 0.06 }); }); break;
    case 'arcade': seq(12, 0.13, (i, at) => T([440, 554, 659, 880, 659, 554][i % 6] * (i >= 6 ? 1.5 : 1), 0.1, { at, gain: 0.07, type: 'square' })); T(1760, 0.5, { at: 1.7, gain: 0.07, type: 'square', slideTo: 440 }); break;
    case 'click': seq(6, 0.5, (_i, at) => { H(0.02, { at, freq: 1800, gain: 0.15 }); T(900, 0.05, { at, gain: 0.08, type: 'triangle' }); }); break;
    case 'chime': [784, 988, 1175, 1568].forEach((f, i) => T(f, 1.4, { at: i * 0.18, gain: 0.08, type: 'triangle', release: 1.2 })); break;
    case 'cosmic': [196, 198, 294, 392.5].forEach(f => T(f, 3.5, { gain: 0.04, attack: 1, release: 2 })); T(1568, 2, { at: 1, gain: 0.03, attack: 0.8, release: 1 }); break;
    case 'coin': T(1319, 0.07, { gain: 0.12, type: 'square' }); T(1760, 0.3, { at: 0.07, gain: 0.12, type: 'square' }); H(0.25, { at: 1.6, freq: 1200, type: 'bandpass', gain: 0.12 }); T(400, 0.15, { at: 1.6, gain: 0.05, slideTo: 250 }); break;
    case 'bell': [1047, 1319, 1568].forEach((f, i) => T(f, 1.6, { at: i * 0.5, gain: 0.1, type: 'triangle', release: 1.3 })); break;
  }
  return () => { bus.gain.setTargetAtTime(0, c.currentTime, 0.15); window.setTimeout(() => bus.disconnect(), 800); };
}
