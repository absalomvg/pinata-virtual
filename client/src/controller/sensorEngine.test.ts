import { describe, expect, it } from 'vitest';
import { SwingDetector } from './sensorEngine';

describe('SwingDetector', () => {
  it('ignores gentle idle handling noise and brief micro-twitches', () => {
    const detector = new SwingDetector({ sensitivity: 'normal' });
    for (let t = 0; t <= 400; t += 20) {
      expect(
        detector.processSample({
          alpha: 45,
          beta: 25,
          gamma: 20,
          ax: 2.0,
          ay: 1.2,
          az: 0.8,
          timestamp: t,
        }),
      ).toBeNull();
    }

    // Brief single-sample wrist twitch with no sustained stick arc must be ignored
    expect(
      detector.processSample({
        alpha: 320,
        beta: 0,
        gamma: 0,
        ax: 6,
        ay: 0,
        az: 0,
        timestamp: 500,
      }),
    ).toBeNull();
    for (let t = 520; t <= 660; t += 20) {
      expect(
        detector.processSample({
          alpha: 20,
          beta: 0,
          gamma: 0,
          ax: 1,
          ay: 0,
          az: 0,
          timestamp: t,
        }),
      ).toBeNull();
    }
  });

  it('captures a sustained full stick-like swing arc and enforces anti-rebound cooldown', () => {
    const detector = new SwingDetector({
      sensitivity: 'normal',
      cooldownMs: 620,
      peakWindowMs: 110,
    });

    // Simulate sustained stick swing across ~120ms (60Hz samples)
    let swing = null;
    const samples = [
      { t: 100, alpha: 310, ax: 16 },
      { t: 120, alpha: 460, ax: 22 },
      { t: 140, alpha: 640, ax: 29 },
      { t: 160, alpha: 710, ax: 31 },
      { t: 180, alpha: 520, ax: 24 },
      { t: 200, alpha: 380, ax: 17 },
      { t: 220, alpha: 240, ax: 10 },
    ];
    for (const s of samples) {
      const res = detector.processSample({
        alpha: s.alpha,
        beta: -40,
        gamma: 140,
        ax: s.ax,
        ay: 4,
        az: 3,
        timestamp: s.t,
      });
      if (res) swing = res;
    }

    expect(swing).not.toBeNull();
    expect(swing!.power).toBeGreaterThan(0.7);
    expect(swing!.dirX).toBeGreaterThan(0);
    expect(swing!.peakOmega).toBeGreaterThan(680);

    // Immediate arm rebound during cooldown (t=400..540) must be ignored
    for (let t = 400; t <= 540; t += 20) {
      expect(
        detector.processSample({
          alpha: -650,
          beta: 0,
          gamma: -120,
          ax: 28,
          ay: 0,
          az: 0,
          timestamp: t,
        }),
      ).toBeNull();
    }

    // After cooldown (> 220 + 620 = 840), another full swing registers cleanly
    let secondSwing = null;
    for (let i = 0; i < 7; i++) {
      const res = detector.processSample({
        alpha: -560,
        beta: 0,
        gamma: -130,
        ax: 24,
        ay: 3,
        az: 2,
        timestamp: 900 + i * 20,
      });
      if (res) secondSwing = res;
    }
    expect(secondSwing).not.toBeNull();
    expect(secondSwing!.dirX).toBeLessThan(0);
  });
});
