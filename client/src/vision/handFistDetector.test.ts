import { describe, expect, it } from 'vitest';
import {
  computeHandCurlRatio,
  HandFistTracker,
  type HandLandmark,
} from './handFistDetector';

function makeHand(curlScale: number, wristX = 0.5, wristY = 0.5): HandLandmark[] {
  const pts: HandLandmark[] = Array.from({ length: 21 }, () => ({
    x: wristX,
    y: wristY,
    z: 0,
  }));
  // 4 fingers: MCP at y = wristY - 0.10, tip at y = wristY - 0.10 * curlScale
  const xs = [-0.04, -0.013, 0.013, 0.04];
  const mcps = [5, 9, 13, 17];
  const tips = [8, 12, 16, 20];
  for (let i = 0; i < 4; i++) {
    pts[mcps[i]] = { x: wristX + xs[i], y: wristY - 0.1, z: 0 };
    pts[tips[i]] = { x: wristX + xs[i], y: wristY - 0.1 * curlScale, z: 0 };
  }
  return pts;
}

describe('HandFistTracker', () => {
  it('distinguishes open palms from closed fists by curl ratio', () => {
    const open = makeHand(1.9);
    const fist = makeHand(0.9);
    expect(computeHandCurlRatio(open)).toBeGreaterThan(1.6);
    expect(computeHandCurlRatio(fist)).toBeLessThan(1.1);
  });

  it('applies hysteresis so small oscillations near threshold do not flicker', () => {
    const tracker = new HandFistTracker();
    const fist = makeHand(1.0);
    const s1 = tracker.update([fist], [[{ categoryName: 'Right' }]], null, 1.2);
    expect(s1.right.isFist).toBe(true);
    expect(s1.fistsEngaged).toBe(true);

    // Slightly above entry threshold (1.2), still below release threshold (1.2 * 1.12 = 1.344)
    const border = makeHand(1.28);
    const s2 = tracker.update([border], [[{ categoryName: 'Right' }]], null, 1.2);
    expect(s2.right.isFist).toBe(true);

    // Clearly open -> releases fist
    const open = makeHand(1.7);
    const s3 = tracker.update([open], [[{ categoryName: 'Right' }]], null, 1.2);
    expect(s3.right.isFist).toBe(false);
    expect(s3.fistsEngaged).toBe(false);
  });

  it('requires both fists when 2 hands are detected', () => {
    const tracker = new HandFistTracker();
    const pose = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
    pose[15] = { x: 0.7, y: 0.5, z: 0, visibility: 0.95 }; // Left wrist
    pose[16] = { x: 0.3, y: 0.5, z: 0, visibility: 0.95 }; // Right wrist

    const leftFist = makeHand(0.9, 0.7, 0.5);
    const rightOpen = makeHand(1.85, 0.3, 0.5);
    const sMixed = tracker.update([leftFist, rightOpen], null, pose, 1.22);
    expect(sMixed.detectedCount).toBe(2);
    expect(sMixed.left.isFist).toBe(true);
    expect(sMixed.right.isFist).toBe(false);
    expect(sMixed.fistsEngaged).toBe(false);

    const rightFist = makeHand(0.9, 0.3, 0.5);
    const sBoth = tracker.update([leftFist, rightFist], null, pose, 1.22);
    expect(sBoth.fistsEngaged).toBe(true);
  });
});
