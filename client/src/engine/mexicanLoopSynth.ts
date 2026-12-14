/**
 * Offline warm PCM synthesizer for the Mexican posada / mariachi background loop.
 *
 * Pre-renders a seamless stereo loop into Float32Array channels so playback uses a
 * single AudioBufferSourceNode (loop = true) with:
 * - Zero real-time oscillator/timer churn during 3D rendering (eliminates crackles/clicks)
 * - Relaxed, cozy ~115 BPM tempo in F major (highest note C5 = 523.25 Hz)
 * - Raised-cosine (C1-smooth) note envelopes and pure phase-0 band-limited harmonics
 * - Wrap-around 4-pole non-resonant low-pass filtering (~950 Hz) + soft peak limiting
 */

export interface RenderedStereoLoop {
  sampleRate: number;
  length: number;
  left: Float32Array;
  right: Float32Array;
}

interface MelodyNote {
  step: number;
  durSteps: number;
  leadHz: number;
  thirdHz: number;
}

const STEP_SEC = 0.26; // Warm, relaxed ~115 BPM posada/mariachi groove
const TOTAL_STEPS = 32;

// Cozy Mexican posada melody in F major harmonized in parallel thirds
// Highest fundamental is C5 (523.25 Hz) — warm register, zero piercing highs
const MELODY_NOTES: MelodyNote[] = [
  // Phrase 1 (F major — welcoming pickup)
  { step: 0, durSteps: 0.95, leadHz: 261.63, thirdHz: 220.0 },   // C4 / A3
  { step: 1, durSteps: 0.95, leadHz: 349.23, thirdHz: 261.63 },  // F4 / C4
  { step: 2, durSteps: 1.85, leadHz: 440.0, thirdHz: 349.23 },   // A4 / F4
  { step: 4, durSteps: 0.95, leadHz: 466.16, thirdHz: 392.0 },   // Bb4 / G4
  { step: 5, durSteps: 0.95, leadHz: 440.0, thirdHz: 349.23 },   // A4 / F4
  { step: 6, durSteps: 1.75, leadHz: 392.0, thirdHz: 329.63 },   // G4 / E4

  // Phrase 2 (C7 — warm melodic turn)
  { step: 8, durSteps: 0.95, leadHz: 392.0, thirdHz: 329.63 },   // G4 / E4
  { step: 9, durSteps: 0.95, leadHz: 440.0, thirdHz: 349.23 },   // A4 / F4
  { step: 10, durSteps: 1.85, leadHz: 466.16, thirdHz: 392.0 },  // Bb4 / G4
  { step: 12, durSteps: 0.95, leadHz: 440.0, thirdHz: 349.23 },  // A4 / F4
  { step: 13, durSteps: 0.95, leadHz: 392.0, thirdHz: 329.63 },  // G4 / E4
  { step: 14, durSteps: 1.75, leadHz: 349.23, thirdHz: 261.63 }, // F4 / C4

  // Phrase 3 (Bb -> F — gentle joyful lift)
  { step: 16, durSteps: 0.95, leadHz: 349.23, thirdHz: 293.66 }, // F4 / D4
  { step: 17, durSteps: 0.95, leadHz: 440.0, thirdHz: 349.23 },  // A4 / F4
  { step: 18, durSteps: 1.85, leadHz: 523.25, thirdHz: 440.0 },  // C5 / A4
  { step: 20, durSteps: 0.95, leadHz: 466.16, thirdHz: 392.0 },  // Bb4 / G4
  { step: 21, durSteps: 0.95, leadHz: 440.0, thirdHz: 349.23 },  // A4 / F4
  { step: 22, durSteps: 1.75, leadHz: 392.0, thirdHz: 329.63 },  // G4 / E4

  // Phrase 4 (C7 -> F — classic warm resolution)
  { step: 24, durSteps: 0.95, leadHz: 329.63, thirdHz: 261.63 }, // E4 / C4
  { step: 25, durSteps: 0.95, leadHz: 349.23, thirdHz: 293.66 }, // F4 / D4
  { step: 26, durSteps: 0.95, leadHz: 392.0, thirdHz: 329.63 },  // G4 / E4
  { step: 27, durSteps: 0.95, leadHz: 440.0, thirdHz: 349.23 },  // A4 / F4
  { step: 28, durSteps: 0.95, leadHz: 392.0, thirdHz: 329.63 },  // G4 / E4
  { step: 29, durSteps: 0.95, leadHz: 329.63, thirdHz: 261.63 }, // E4 / C4
  { step: 30, durSteps: 1.85, leadHz: 349.23, thirdHz: 261.63 }, // F4 / C4
];

// Guitarrón warm bass roots in F major (F2=87.31, G2=98, Bb2=116.54, C3=130.81)
const GUITARRON_ROOTS: number[] = [
  87.31, 0, 130.81, 0, 87.31, 0, 130.81, 0,
  130.81, 0, 98.0, 0, 130.81, 0, 87.31, 0,
  116.54, 0, 87.31, 0, 87.31, 0, 130.81, 0,
  130.81, 0, 98.0, 0, 87.31, 0, 87.31, 0,
];

// Vihuela warm acoustic chords in F major
const CHORD_F = [174.61, 220.0, 261.63, 349.23];
const CHORD_C7 = [130.81, 196.0, 233.08, 329.63];
const CHORD_BB = [116.54, 174.61, 233.08, 293.66];

function getVihuelaChord(step: number): number[] {
  if (step < 8) return CHORD_F;
  if (step < 14) return CHORD_C7;
  if (step < 16) return CHORD_F;
  if (step < 20) return CHORD_BB;
  if (step < 24) return CHORD_F;
  if (step < 28) return CHORD_C7;
  return CHORD_F;
}

/** Raised-cosine smooth envelope (C1 continuous at start and end — mathematically zero clicks) */
function raisedCosineEnv(t: number, dur: number, attackSec: number, releaseSec: number): number {
  if (t <= 0 || t >= dur) return 0;
  const effAttack = Math.min(attackSec, dur * 0.45);
  const effRelease = Math.min(releaseSec, dur * 0.5);

  if (t < effAttack) {
    return 0.5 - 0.5 * Math.cos((Math.PI * t) / effAttack);
  }
  if (t > dur - effRelease) {
    const rem = dur - t;
    return 0.5 - 0.5 * Math.cos((Math.PI * rem) / effRelease);
  }
  return 1;
}

/** Mixes a mellow brass/marimba-like voice into stereo buffers with wrap-around seamless tail */
function addMelodyVoice(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  freq: number,
  amp: number,
  pan: number,
): void {
  const total = left.length;
  const startIdx = Math.floor(startSec * sampleRate);
  const count = Math.floor(durSec * sampleRate);
  const gainL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = Math.sin(((pan + 1) * Math.PI) / 4);
  const twoPi = Math.PI * 2;
  let phase = 0;

  // Equal-loudness warmth damping so higher notes stay soft
  const damp = Math.min(1, 360 / freq);
  const scaledAmp = amp * (0.45 + 0.55 * damp);
  // 2nd harmonic gently fades as pitch increases so highs stay pure and round
  const secondHarm = 0.2 * damp;

  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const env = raisedCosineEnv(t, durSec, 0.044, 0.085);
    if (env <= 0) continue;

    // Gentle vibrato that eases in after the attack
    const vibFade = Math.min(1, t / 0.14);
    const instFreq = freq * (1 + 0.0028 * vibFade * Math.sin(twoPi * 4.5 * t));
    phase += (twoPi * instFreq) / sampleRate;

    // Subtle decay curve for acoustic warmth
    const bodyDecay = 0.72 + 0.28 * Math.exp(-t * 3.2);
    const sample =
      (Math.sin(phase) + secondHarm * Math.sin(2 * phase)) * env * bodyDecay * scaledAmp;

    const idx = (startIdx + i) % total;
    left[idx] += sample * gainL;
    right[idx] += sample * gainR;
  }
}

/** Mixes a round warm guitarrón acoustic bass pluck */
function addBassPluck(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  freq: number,
  amp: number,
): void {
  const total = left.length;
  const startIdx = Math.floor(startSec * sampleRate);
  const count = Math.floor(durSec * sampleRate);
  const twoPi = Math.PI * 2;
  const phaseInc = (twoPi * freq) / sampleRate;

  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const env = raisedCosineEnv(t, durSec, 0.028, 0.095);
    if (env <= 0) continue;

    const phase = i * phaseInc;
    const decay = Math.exp(-t * 4.2);
    const warmHarm = 0.16 * Math.exp(-t * 8.0);
    const sample = (Math.sin(phase) + warmHarm * Math.sin(2 * phase)) * env * decay * amp;

    const idx = (startIdx + i) % total;
    left[idx] += sample * 0.707;
    right[idx] += sample * 0.707;
  }
}

/** Mixes a soft nylon-string vihuela pluck */
function addVihuelaString(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  freq: number,
  amp: number,
  pan: number,
): void {
  const total = left.length;
  const startIdx = Math.floor(startSec * sampleRate);
  const count = Math.floor(durSec * sampleRate);
  const gainL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gainR = Math.sin(((pan + 1) * Math.PI) / 4);
  const twoPi = Math.PI * 2;
  const phaseInc = (twoPi * freq) / sampleRate;

  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const env = raisedCosineEnv(t, durSec, 0.024, 0.075);
    if (env <= 0) continue;

    const phase = i * phaseInc;
    const decay = Math.exp(-t * 7.5);
    const sample = (Math.sin(phase) + 0.14 * Math.sin(2 * phase)) * env * decay * amp;

    const idx = (startIdx + i) % total;
    left[idx] += sample * gainL;
    right[idx] += sample * gainR;
  }
}

/**
 * Applies a 4-pole non-resonant low-pass filter (-24 dB/oct, zero ringing)
 * with wrap-around pre-roll so the loop seam stays 100% continuous.
 */
function applySeamlessLowpass4Pole(buf: Float32Array, sampleRate: number, cutoffHz: number): void {
  const len = buf.length;
  if (len === 0) return;

  const alpha = 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
  const preRoll = Math.min(len, Math.max(512, Math.floor(sampleRate * 0.05)));

  for (let stage = 0; stage < 4; stage++) {
    let y = 0;
    // Warm up filter state from the end of the loop for a click-free wrap boundary
    for (let i = len - preRoll; i < len; i++) {
      y += alpha * (buf[i] - y);
    }
    for (let i = 0; i < len; i++) {
      y += alpha * (buf[i] - y);
      buf[i] = y;
    }
  }
}

/** Adds subtle warm patio stereo reflection wrapped seamlessly around the loop */
function addWarmPatioAmbience(left: Float32Array, right: Float32Array, sampleRate: number): void {
  const len = left.length;
  const srcL = Float32Array.from(left);
  const srcR = Float32Array.from(right);
  const d1 = Math.floor(sampleRate * 0.085);
  const d2 = Math.floor(sampleRate * 0.135);

  for (let i = 0; i < len; i++) {
    const i1 = (i - d1 + len) % len;
    const i2 = (i - d2 + len) % len;
    left[i] += srcR[i1] * 0.11 + srcL[i2] * 0.06;
    right[i] += srcL[i1] * 0.11 + srcR[i2] * 0.06;
  }
}

/** Removes DC offset, normalizes conservatively, and applies a gentle soft limiter */
function masterStereoLoop(left: Float32Array, right: Float32Array): void {
  const len = left.length;
  if (len === 0) return;

  // 1. Remove any DC offset
  let sumL = 0;
  let sumR = 0;
  for (let i = 0; i < len; i++) {
    sumL += left[i];
    sumR += right[i];
  }
  const meanL = sumL / len;
  const meanR = sumR / len;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    left[i] -= meanL;
    right[i] -= meanR;
    const aL = Math.abs(left[i]);
    const aR = Math.abs(right[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }

  // 2. Conservative target peak (0.26) + soft tanh ceiling (0.30) for total speaker safety
  const targetPeak = 0.26;
  const scale = peak > 1e-6 ? targetPeak / peak : 1;
  const ceiling = 0.3;

  for (let i = 0; i < len; i++) {
    left[i] = ceiling * Math.tanh((left[i] * scale) / ceiling);
    right[i] = ceiling * Math.tanh((right[i] * scale) / ceiling);
  }
}

/**
 * Synthesizes the complete warm Mexican posada background loop into stereo Float32Arrays.
 */
export function renderWarmMexicanLoop(sampleRate: number): RenderedStereoLoop {
  const totalSec = TOTAL_STEPS * STEP_SEC;
  const length = Math.round(totalSec * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  // 1. Warm harmonized melody in parallel Mexican thirds
  for (const n of MELODY_NOTES) {
    const startSec = n.step * STEP_SEC;
    const durSec = n.durSteps * STEP_SEC;
    addMelodyVoice(left, right, sampleRate, startSec, durSec, n.leadHz, 0.24, -0.12);
    addMelodyVoice(left, right, sampleRate, startSec, durSec, n.thirdHz, 0.17, 0.12);
  }

  // 2. Round guitarrón bass pulse
  for (let step = 0; step < TOTAL_STEPS; step++) {
    const bassHz = GUITARRON_ROOTS[step];
    if (bassHz > 0) {
      addBassPluck(left, right, sampleRate, step * STEP_SEC, STEP_SEC * 1.75, bassHz, 0.34);
    }
  }

  // 3. Soft nylon-string vihuela chords on offbeats
  for (let step = 1; step < TOTAL_STEPS; step += 2) {
    const chord = getVihuelaChord(step);
    const baseSec = step * STEP_SEC;
    chord.forEach((freq, sIdx) => {
      const pan = -0.22 + sIdx * 0.15;
      addVihuelaString(
        left,
        right,
        sampleRate,
        baseSec + sIdx * 0.016,
        0.24,
        freq,
        0.075,
        pan,
      );
    });
  }

  // 4. Subtle patio ambience + strict 4-pole lowpass (950 Hz) + peak limiting
  addWarmPatioAmbience(left, right, sampleRate);
  applySeamlessLowpass4Pole(left, sampleRate, 950);
  applySeamlessLowpass4Pole(right, sampleRate, 950);
  masterStereoLoop(left, right);

  return { sampleRate, length, left, right };
}

/**
 * Synthesizes a warm, joyful victory celebration loop (no piercing C6 highs, zero clicks).
 */
export function renderWarmCelebrationLoop(sampleRate: number): RenderedStereoLoop {
  // Warm F major celebration fanfare (capped at F5 = 698.46 Hz, smooth relaxed beat)
  const beatSec = 0.25;
  const phrases: Array<[number, number, number]> = [
    // [leadHz, thirdHz, beats]
    [349.23, 261.63, 0.75], [440.0, 349.23, 0.75], [523.25, 440.0, 0.75], [698.46, 523.25, 1.25],
    [587.33, 466.16, 0.75], [523.25, 440.0, 0.75], [440.0, 349.23, 0.75], [523.25, 392.0, 1.25],
    [466.16, 349.23, 0.75], [440.0, 349.23, 0.75], [392.0, 329.63, 0.75], [440.0, 349.23, 0.75],
    [523.25, 392.0, 0.75], [587.33, 466.16, 0.75], [659.25, 523.25, 0.75], [698.46, 523.25, 1.75],
    [659.25, 523.25, 0.75], [587.33, 466.16, 0.75], [523.25, 440.0, 0.75], [440.0, 349.23, 0.75],
    [466.16, 392.0, 0.75], [440.0, 349.23, 0.75], [392.0, 329.63, 0.75], [349.23, 261.63, 1.75],
  ];

  const totalBeats = phrases.reduce((acc, [, , b]) => acc + b, 0);
  const length = Math.round(totalBeats * beatSec * sampleRate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  let cursor = 0;
  phrases.forEach(([lead, third, beats], idx) => {
    const startSec = cursor * beatSec;
    const durSec = beats * beatSec * 0.94;
    addMelodyVoice(left, right, sampleRate, startSec, durSec, lead, 0.24, -0.1);
    addMelodyVoice(left, right, sampleRate, startSec, durSec, third, 0.16, 0.1);

    if (idx % 2 === 0) {
      const bassHz = idx % 4 === 0 ? 87.31 : 130.81;
      addBassPluck(left, right, sampleRate, startSec, beatSec * 1.4, bassHz, 0.3);
    }
    cursor += beats;
  });

  addWarmPatioAmbience(left, right, sampleRate);
  applySeamlessLowpass4Pole(left, sampleRate, 1100);
  applySeamlessLowpass4Pole(right, sampleRate, 1100);
  masterStereoLoop(left, right);

  return { sampleRate, length, left, right };
}
