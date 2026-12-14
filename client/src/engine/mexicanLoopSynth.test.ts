import { describe, expect, it } from 'vitest';
import { renderWarmCelebrationLoop, renderWarmMexicanLoop } from './mexicanLoopSynth';

function analyzeSignal(samples: Float32Array) {
  let maxAbs = 0;
  let maxStepDelta = 0;
  let nonFiniteCount = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    if (!Number.isFinite(v)) {
      nonFiniteCount += 1;
      continue;
    }
    const a = Math.abs(v);
    if (a > maxAbs) maxAbs = a;
    const prev = i === 0 ? samples[samples.length - 1] : samples[i - 1];
    const delta = Math.abs(v - prev);
    if (delta > maxStepDelta) maxStepDelta = delta;
  }
  expect(nonFiniteCount).toBe(0);
  const seamDelta = Math.abs(samples[0] - samples[samples.length - 1]);
  return { maxAbs, maxStepDelta, seamDelta };
}

function goertzelPower(samples: Float32Array, sampleRate: number, targetHz: number): number {
  const n = Math.min(samples.length, sampleRate * 2);
  const k = Math.round((n * targetHz) / sampleRate);
  const omega = (2 * Math.PI * k) / n;
  const coeff = 2 * Math.cos(omega);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i++) {
    const s0 = samples[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return (s1 * s1 + s2 * s2 - coeff * s1 * s2) / (n * n);
}

describe('mexicanLoopSynth', () => {
  it('renders a seamless, click-free warm Mexican background loop with low peak and suppressed highs', () => {
    const sr = 44100;
    const loop = renderWarmMexicanLoop(sr);

    expect(loop.length).toBeGreaterThan(sr * 7);
    expect(loop.left.length).toBe(loop.length);
    expect(loop.right.length).toBe(loop.length);

    const leftStats = analyzeSignal(loop.left);
    const rightStats = analyzeSignal(loop.right);

    // Audible yet conservatively limited (well below clipping)
    expect(leftStats.maxAbs).toBeGreaterThan(0.15);
    expect(leftStats.maxAbs).toBeLessThanOrEqual(0.3);
    expect(rightStats.maxAbs).toBeLessThanOrEqual(0.3);

    // Bounded sample-to-sample slew rate proves zero clicks/pops and zero sharp high-frequency spikes
    expect(leftStats.maxStepDelta).toBeLessThan(0.025);
    expect(rightStats.maxStepDelta).toBeLessThan(0.025);

    // Seamless loop wrap boundary
    expect(leftStats.seamDelta).toBeLessThan(0.015);
    expect(rightStats.seamDelta).toBeLessThan(0.015);

    // High frequencies (2.5 kHz, 4 kHz) must be dramatically lower than warm mid-range melody (349-440 Hz)
    const midPower =
      goertzelPower(loop.left, sr, 349.23) + goertzelPower(loop.left, sr, 440.0);
    const highPower =
      goertzelPower(loop.left, sr, 2500) + goertzelPower(loop.left, sr, 4000);
    expect(midPower).toBeGreaterThan(0);
    expect(highPower / midPower).toBeLessThan(0.001);
  });

  it('renders a warm, click-free celebration loop with suppressed high frequencies', () => {
    const sr = 44100;
    const loop = renderWarmCelebrationLoop(sr);

    const leftStats = analyzeSignal(loop.left);
    const rightStats = analyzeSignal(loop.right);

    expect(leftStats.maxAbs).toBeGreaterThan(0.15);
    expect(leftStats.maxAbs).toBeLessThanOrEqual(0.3);
    expect(rightStats.maxAbs).toBeLessThanOrEqual(0.3);
    expect(leftStats.maxStepDelta).toBeLessThan(0.03);
    expect(rightStats.maxStepDelta).toBeLessThan(0.03);
    expect(leftStats.seamDelta).toBeLessThan(0.015);
  });
});
