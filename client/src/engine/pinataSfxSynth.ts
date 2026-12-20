import type { RenderedStereoLoop } from './mexicanLoopSynth';

export type { RenderedStereoLoop };

/** Deterministic fast PRNG so offline renders are reproducible and never vary wildly */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class BiquadFilter {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  setBandpass(sampleRate: number, freq: number, Q: number): void {
    const f = Math.max(40, Math.min(freq, sampleRate * 0.42));
    const q = Math.max(0.5, Q);
    const omega = (2 * Math.PI * f) / sampleRate;
    const sinW = Math.sin(omega);
    const cosW = Math.cos(omega);
    const alpha = sinW / (2 * q);
    const invA0 = 1 / (1 + alpha);
    this.b0 = alpha * invA0;
    this.b1 = 0;
    this.b2 = -alpha * invA0;
    this.a1 = -2 * cosW * invA0;
    this.a2 = (1 - alpha) * invA0;
  }

  setLowpass(sampleRate: number, freq: number, Q = 0.707): void {
    const f = Math.max(40, Math.min(freq, sampleRate * 0.42));
    const q = Math.max(0.5, Q);
    const omega = (2 * Math.PI * f) / sampleRate;
    const sinW = Math.sin(omega);
    const cosW = Math.cos(omega);
    const alpha = sinW / (2 * q);
    const invA0 = 1 / (1 + alpha);
    this.b0 = ((1 - cosW) / 2) * invA0;
    this.b1 = (1 - cosW) * invA0;
    this.b2 = ((1 - cosW) / 2) * invA0;
    this.a1 = -2 * cosW * invA0;
    this.a2 = (1 - alpha) * invA0;
  }

  setHighpass(sampleRate: number, freq: number, Q = 0.707): void {
    const f = Math.max(40, Math.min(freq, sampleRate * 0.42));
    const q = Math.max(0.5, Q);
    const omega = (2 * Math.PI * f) / sampleRate;
    const sinW = Math.sin(omega);
    const cosW = Math.cos(omega);
    const alpha = sinW / (2 * q);
    const invA0 = 1 / (1 + alpha);
    this.b0 = ((1 + cosW) / 2) * invA0;
    this.b1 = -(1 + cosW) * invA0;
    this.b2 = ((1 + cosW) / 2) * invA0;
    this.a1 = -2 * cosW * invA0;
    this.a2 = (1 - alpha) * invA0;
  }

  process(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = Number.isFinite(y) ? y : 0;
    return this.y1;
  }
}

/** Raised-cosine smooth envelope (zero clicks at start and end) */
function smoothEnv(t: number, dur: number, attackSec: number, releaseSec: number): number {
  if (t <= 0 || t >= dur) return 0;
  if (t < attackSec) return 0.5 * (1 - Math.cos((Math.PI * t) / attackSec));
  if (t > dur - releaseSec) return 0.5 * (1 - Math.cos((Math.PI * (dur - t)) / releaseSec));
  return 1;
}

/** Normalize stereo buffer to target peak with gentle soft limiting and zero-click endpoints */
function finalizeStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  targetPeak = 0.88,
): RenderedStereoLoop {
  const length = left.length;
  let maxAbs = 0;
  for (let i = 0; i < length; i++) {
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > maxAbs) maxAbs = aL;
    if (aR > maxAbs) maxAbs = aR;
  }

  const gain = maxAbs > 1e-6 ? targetPeak / maxAbs : 0;
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.006), Math.floor(length * 0.1));

  for (let i = 0; i < length; i++) {
    let fade = 1;
    if (i < fadeSamples) {
      fade = 0.5 * (1 - Math.cos((Math.PI * i) / fadeSamples));
    } else if (i >= length - fadeSamples) {
      fade = 0.5 * (1 - Math.cos((Math.PI * (length - 1 - i)) / fadeSamples));
    }
    const l = Math.tanh(left[i] * gain * 1.08) * 0.94 * fade;
    const r = Math.tanh(right[i] * gain * 1.08) * 0.94 * fade;
    left[i] = Math.max(-0.98, Math.min(0.98, l));
    right[i] = Math.max(-0.98, Math.min(0.98, r));
  }

  return { sampleRate, length, left, right };
}

/** Soft glottal pulse source with band-limited harmonics */
function glottalSample(phase: number, brightness = 1.0): number {
  const p = phase % (Math.PI * 2);
  let s = Math.sin(p) * 0.62;
  s += Math.sin(2 * p) * 0.36 * brightness;
  s += Math.sin(3 * p) * 0.24 * brightness;
  s += Math.sin(4 * p) * 0.16 * brightness;
  s += Math.sin(5 * p) * 0.10 * brightness;
  s += Math.sin(6 * p) * 0.06 * brightness;
  return s;
}

/** Add a simple gentle stereo early-reflection / slap tail for warmth */
function addStereoSlap(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  taps: Array<{ ms: number; gainL: number; gainR: number }>,
): void {
  const len = left.length;
  const dryL = left.slice();
  const dryR = right.slice();
  for (const tap of taps) {
    const delay = Math.floor((tap.ms / 1000) * sampleRate);
    for (let i = delay; i < len; i++) {
      left[i] += dryR[i - delay] * tap.gainL;
      right[i] += dryL[i - delay] * tap.gainR;
    }
  }
}

/**
 * 1. Juicy comic/action Punch Smack (~0.28s):
 * Fast sub-body pitch drop + resonant slap crack + hollow wood pop.
 */
export function renderPunchSfx(sampleRate = 44100): RenderedStereoLoop {
  const dur = 0.28;
  const length = Math.max(128, Math.floor(sampleRate * dur));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = mulberry32(10101);

  const slapMid = new BiquadFilter();
  slapMid.setBandpass(sampleRate, 1350, 1.4);
  const slapSnap = new BiquadFilter();
  slapSnap.setBandpass(sampleRate, 2900, 1.6);
  const woodRes = new BiquadFilter();
  woodRes.setBandpass(sampleRate, 460, 2.2);

  let phase = 0;
  let woodPhase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const white = rng() * 2 - 1;

    // Fast punch sub-thump pitch sweep (210 Hz -> 42 Hz)
    const freq = 42 + 168 * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / sampleRate;
    const bodyEnv = Math.exp(-t * 17) * smoothEnv(t, dur, 0.002, 0.025);
    const body = Math.tanh(Math.sin(phase) * 1.65) * bodyEnv * 0.85;

    // Hollow comic wood knock resonance
    woodPhase += (2 * Math.PI * (240 + 180 * Math.exp(-t * 40))) / sampleRate;
    const wood = (Math.sin(woodPhase) * 0.45 + woodRes.process(white) * 0.55) * Math.exp(-t * 24) * 0.42;

    // Crisp transient slap crack
    const crackEnv = Math.exp(-t * 46) * smoothEnv(t, dur, 0.001, 0.015);
    const mid = slapMid.process(white) * crackEnv * 1.25;
    const hi = slapSnap.process(white) * Math.exp(-t * 68) * 0.85;

    const mono = body + wood;
    left[i] = mono + mid * 1.04 + hi * 0.86;
    right[i] = mono + mid * 0.90 + hi * 1.08;
  }

  addStereoSlap(left, right, sampleRate, [
    { ms: 26, gainL: 0.14, gainR: 0.08 },
    { ms: 52, gainL: 0.06, gainR: 0.11 },
  ]);

  return finalizeStereo(left, right, sampleRate, 0.9);
}

/**
 * 2. Classic comic "Oof!" vocal reaction (~0.34s):
 * Downward glottal bend through /u/ -> /ʌ/ formant bank + breathy 'f' release puff.
 */
export function renderOofSfx(sampleRate = 44100): RenderedStereoLoop {
  const dur = 0.34;
  const length = Math.max(128, Math.floor(sampleRate * dur));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = mulberry32(20202);

  const f1 = new BiquadFilter();
  const f2 = new BiquadFilter();
  const f3 = new BiquadFilter();
  const breath = new BiquadFilter();
  breath.setBandpass(sampleRate, 2650, 1.1);
  const puffHi = new BiquadFilter();
  puffHi.setHighpass(sampleRate, 2100, 0.707);

  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const progress = Math.min(1, t / 0.24);
    const white = rng() * 2 - 1;

    // Characteristic comedic downward pitch drop: 198 Hz -> 118 Hz
    const f0 = 198 - 80 * Math.pow(progress, 0.85) + Math.sin(t * 24) * 3;
    phase += (2 * Math.PI * f0) / sampleRate;

    // Formant sweep (/u/ rounded -> /ʌ/ open) updated every 16 samples
    if (i % 16 === 0) {
      const f1Hz = 380 + 140 * progress;
      const f2Hz = 820 + 260 * progress;
      const f3Hz = 2350 + 130 * progress;
      f1.setBandpass(sampleRate, f1Hz, 4.2);
      f2.setBandpass(sampleRate, f2Hz, 5.2);
      f3.setBandpass(sampleRate, f3Hz, 6.0);
    }

    const vEnv = smoothEnv(t, 0.26, 0.016, 0.055);
    const raw = glottalSample(phase, 1.05) + white * 0.05;
    const voiced = (f1.process(raw) * 1.65 + f2.process(raw) * 0.85 + f3.process(raw) * 0.35) * vEnv;

    // Subtle soft breathy 'f' release puff at 0.20s..0.33s
    const fRel = t > 0.19 ? smoothEnv(t - 0.19, 0.14, 0.025, 0.06) : 0;
    const fNoise = (breath.process(white) * 0.55 + puffHi.process(white) * 0.45) * fRel * 0.32;

    left[i] = voiced * 1.02 + fNoise * 0.92;
    right[i] = voiced * 0.98 + fNoise * 1.06;
  }

  addStereoSlap(left, right, sampleRate, [
    { ms: 22, gainL: 0.12, gainR: 0.07 },
    { ms: 46, gainL: 0.05, gainR: 0.10 },
  ]);

  return finalizeStereo(left, right, sampleRate, 0.86);
}

/**
 * 3. Dramatic "Faaaaah!" meme/brass-vocal reaction (~0.72s):
 * Crisp breathy 'F' fricative onset -> drooping open /ɑ/ vocal swell -> warm slap tail.
 */
export function renderFahSfx(sampleRate = 44100): RenderedStereoLoop {
  const dur = 0.72;
  const length = Math.max(128, Math.floor(sampleRate * dur));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = mulberry32(30303);

  const fricA = new BiquadFilter();
  fricA.setBandpass(sampleRate, 2800, 1.3);
  const fricB = new BiquadFilter();
  fricB.setBandpass(sampleRate, 4200, 1.4);

  const f1 = new BiquadFilter();
  const f2 = new BiquadFilter();
  const f3 = new BiquadFilter();
  f1.setBandpass(sampleRate, 740, 4.0);
  f2.setBandpass(sampleRate, 1180, 4.8);
  f3.setBandpass(sampleRate, 2550, 5.8);

  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const white = rng() * 2 - 1;

    // Breathy 'F' fricative onset (0..95ms)
    const fEnv = t < 0.105 ? smoothEnv(t, 0.105, 0.012, 0.045) : 0;
    const fric = (fricA.process(white) * 0.7 + fricB.process(white) * 0.55) * fEnv * 0.62;

    // Dramatic pitch-drooping vocal swell (295 Hz -> 188 Hz with light vibrato)
    const vt = Math.max(0, t - 0.06);
    const vDur = dur - 0.08;
    const vProg = Math.min(1, vt / vDur);
    const vibrato = Math.sin(vt * 2 * Math.PI * 5.6) * (6 * vProg);
    const f0 = 295 - 107 * Math.pow(vProg, 0.75) + vibrato;
    phase += (2 * Math.PI * f0) / sampleRate;

    if (i % 24 === 0) {
      f1.setBandpass(sampleRate, 740 - 80 * vProg, 4.0);
      f2.setBandpass(sampleRate, 1180 - 95 * vProg, 4.8);
      f3.setBandpass(sampleRate, 2550 - 110 * vProg, 5.8);
    }

    const vEnv = smoothEnv(vt, vDur, 0.032, 0.24) * Math.exp(-vt * 1.15);
    const raw = glottalSample(phase, 1.25) + white * 0.08;
    const voiced = (f1.process(raw) * 1.55 + f2.process(raw) * 0.92 + f3.process(raw) * 0.42) * vEnv;

    left[i] = fric * 1.08 + voiced * 1.02;
    right[i] = fric * 0.94 + voiced * 0.98;
  }

  addStereoSlap(left, right, sampleRate, [
    { ms: 42, gainL: 0.16, gainR: 0.09 },
    { ms: 84, gainL: 0.09, gainR: 0.15 },
    { ms: 138, gainL: 0.06, gainR: 0.06 },
  ]);

  return finalizeStereo(left, right, sampleRate, 0.85);
}

/**
 * 4. Joyful Kids "Yaaay!" Crowd Cheer (~1.65s) for when the piñata breaks:
 * 9 staggered bright child voices sweeping upward through /j/ -> /eɪ/ -> /i/
 * across L/R stereo, layered with festive scattered hand-claps.
 */
export function renderKidsYaySfx(sampleRate = 44100): RenderedStereoLoop {
  const dur = 1.65;
  const length = Math.max(128, Math.floor(sampleRate * dur));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rng = mulberry32(40404);

  const voiceCount = 9;
  for (let v = 0; v < voiceCount; v++) {
    const startSec = (v * 0.032) + rng() * 0.07;
    const vDur = 0.82 + rng() * 0.56;
    const baseHz = 420 + (v / (voiceCount - 1)) * 270 + (rng() - 0.5) * 45;
    const pan = (v / (voiceCount - 1)) * 1.6 - 0.8; // -0.8..+0.8
    const gainL = Math.cos(((pan + 1) * Math.PI) / 4);
    const gainR = Math.sin(((pan + 1) * Math.PI) / 4);
    const vibRate = 5.4 + rng() * 2.2;
    const vibPhase = rng() * Math.PI * 2;
    const bright = 0.92 + rng() * 0.35;

    const f1 = new BiquadFilter();
    const f2 = new BiquadFilter();
    const f3 = new BiquadFilter();

    const startIdx = Math.floor(startSec * sampleRate);
    const endIdx = Math.min(length, Math.floor((startSec + vDur) * sampleRate));
    let phase = rng() * Math.PI * 2;

    for (let i = startIdx; i < endIdx; i++) {
      const localT = (i - startIdx) / sampleRate;
      const p = localT / vDur;
      const env = smoothEnv(localT, vDur, 0.065, 0.28);

      // Joyful upward scoop ("y-aaa-ay!")
      const pitchLift = p < 0.28 ? 0.82 + (p / 0.28) * 0.32 : 1.14 - (p - 0.28) * 0.14;
      const vib = Math.sin(localT * 2 * Math.PI * vibRate + vibPhase) * 9 * Math.min(1, p * 2.2);
      const f0 = baseHz * pitchLift + vib;
      phase += (2 * Math.PI * f0) / sampleRate;

      // Vowel formant glide: /j/ (290/2450) -> /eɪ/ (580/2100) -> /i/ (420/2650)
      if ((i - startIdx) % 32 === 0) {
        let ff1 = 580;
        let ff2 = 2100;
        let ff3 = 3100;
        if (p < 0.18) {
          const k = p / 0.18;
          ff1 = 300 + (620 - 300) * k;
          ff2 = 2500 + (2050 - 2500) * k;
        } else {
          const k = (p - 0.18) / 0.82;
          ff1 = 620 + (410 - 620) * k;
          ff2 = 2050 + (2620 - 2050) * k;
        }
        f1.setBandpass(sampleRate, ff1, 4.4);
        f2.setBandpass(sampleRate, ff2, 5.2);
        f3.setBandpass(sampleRate, ff3, 6.2);
      }

      const raw = glottalSample(phase, bright) + (rng() * 2 - 1) * 0.075;
      const voiced = (f1.process(raw) * 1.45 + f2.process(raw) * 0.92 + f3.process(raw) * 0.48) * env * 0.34;
      left[i] += voiced * gainL;
      right[i] += voiced * gainR;
    }
  }

  // Festive scattered children's hand-claps across stereo
  const clapBand = new BiquadFilter();
  clapBand.setBandpass(sampleRate, 1750, 1.15);
  const clapCount = 16;
  for (let c = 0; c < clapCount; c++) {
    const startSec = 0.08 + rng() * 1.25;
    const pan = rng() * 1.6 - 0.8;
    const gL = Math.cos(((pan + 1) * Math.PI) / 4);
    const gR = Math.sin(((pan + 1) * Math.PI) / 4);
    const amp = 0.16 + rng() * 0.12;
    const startIdx = Math.floor(startSec * sampleRate);
    const clapLen = Math.floor(sampleRate * 0.055);
    const endIdx = Math.min(length, startIdx + clapLen);
    for (let i = startIdx; i < endIdx; i++) {
      const lt = (i - startIdx) / sampleRate;
      const env = Math.exp(-lt * 82) * smoothEnv(lt, 0.055, 0.002, 0.01);
      const s = clapBand.process(rng() * 2 - 1) * env * amp;
      left[i] += s * gL;
      right[i] += s * gR;
    }
  }

  addStereoSlap(left, right, sampleRate, [
    { ms: 34, gainL: 0.16, gainR: 0.10 },
    { ms: 68, gainL: 0.10, gainR: 0.16 },
    { ms: 118, gainL: 0.07, gainR: 0.07 },
  ]);

  return finalizeStereo(left, right, sampleRate, 0.88);
}
