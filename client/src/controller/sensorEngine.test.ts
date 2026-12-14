import { describe, expect, it } from 'vitest';
import { SwingDetector } from './sensorEngine';

describe('SwingDetector', () => {
  it('ignores gentle idle handling noise', () => {
    const detector = new SwingDetector({ sensitivity: 'normal' });
    for (let t = 0; t <= 500; t += 20) {
      const swing = detector.processSample({
        alpha: 35,
        beta: 20,
        gamma: 18,
        ax: 1.5,
        ay: 1.2,
        az: 0.8,
        timestamp: t,
      });
      expect(swing).toBeNull();
    }
  });

  it('captures true peak power and enforces anti-rebound cooldown', () => {
    const detector = new SwingDetector({
      sensitivity: 'normal',
      cooldownMs: 480,
      peakWindowMs: 60,
    });

    // Cross threshold at t=100
    expect(
      detector.processSample({
        alpha: 260,
        beta: 40,
        gamma: 80,
        ax: 10,
        ay: 3,
        az: 2,
        timestamp: 100,
      }),
    ).toBeNull();

    // Higher peak inside capture window at t=130
    expect(
      detector.processSample({
        alpha: 640,
        beta: -90,
        gamma: 160,
        ax: 26,
        ay: 4,
        az: 3,
        timestamp: 130,
      }),
    ).toBeNull();

    // Emit at end of peak window (t=170)
    const swing = detector.processSample({
      alpha: 200,
      beta: 0,
      gamma: 20,
      ax: 8,
      ay: 0,
      az: 0,
      timestamp: 170,
    });
    expect(swing).not.toBeNull();
    expect(swing!.power).toBeGreaterThan(0.75);
    expect(swing!.dirX).toBeGreaterThan(0);
    expect(swing!.peakOmega).toBeGreaterThan(600);

    // Immediate arm rebound at t=300 must be ignored by cooldown
    expect(
      detector.processSample({
        alpha: -520,
        beta: 0,
        gamma: -100,
        ax: 22,
        ay: 0,
        az: 0,
        timestamp: 300,
      }),
    ).toBeNull();

    // After cooldown (> 170 + 480 = 650), a new swing is detected
    expect(
      detector.processSample({
        alpha: -420,
        beta: 0,
        gamma: -120,
        ax: 19,
        ay: 0,
        az: 0,
        timestamp: 700,
      }),
    ).toBeNull();

    const secondSwing = detector.processSample({
      alpha: -350,
      beta: 0,
      gamma: -90,
      ax: 15,
      ay: 0,
      az: 0,
      timestamp: 780,
    });
    expect(secondSwing).not.toBeNull();
    expect(secondSwing!.dirX).toBeLessThan(0);
  });
});
