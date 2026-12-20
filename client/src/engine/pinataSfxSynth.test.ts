import { describe, expect, it } from 'vitest';
import {
  renderFahSfx,
  renderKidsYaySfx,
  renderOofSfx,
  renderPunchSfx,
  type RenderedStereoLoop,
} from './pinataSfxSynth';

function assertHealthyStereoSfx(sfx: RenderedStereoLoop, minSec: number, maxSec: number): void {
  const dur = sfx.length / sfx.sampleRate;
  expect(dur).toBeGreaterThanOrEqual(minSec);
  expect(dur).toBeLessThanOrEqual(maxSec);
  expect(sfx.left.length).toBe(sfx.length);
  expect(sfx.right.length).toBe(sfx.length);

  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < sfx.length; i++) {
    const l = sfx.left[i];
    const r = sfx.right[i];
    expect(Number.isFinite(l)).toBe(true);
    expect(Number.isFinite(r)).toBe(true);
    const aL = Math.abs(l);
    const aR = Math.abs(r);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
    sumSq += l * l + r * r;
  }

  const rms = Math.sqrt(sumSq / (sfx.length * 2));
  expect(peak).toBeGreaterThanOrEqual(0.2);
  expect(peak).toBeLessThanOrEqual(0.98);
  expect(rms).toBeGreaterThan(0.05);

  // Zero-click smooth start & end samples
  expect(Math.abs(sfx.left[0])).toBeLessThan(0.01);
  expect(Math.abs(sfx.right[0])).toBeLessThan(0.01);
  expect(Math.abs(sfx.left[sfx.length - 1])).toBeLessThan(0.01);
  expect(Math.abs(sfx.right[sfx.length - 1])).toBeLessThan(0.01);
}

describe('pinataSfxSynth', () => {
  it('renders a punch smack buffer with audible transient and clean endpoints', () => {
    assertHealthyStereoSfx(renderPunchSfx(44100), 0.25, 0.32);
  });

  it('renders a comic oof vocal buffer with clean endpoints and no clipping', () => {
    assertHealthyStereoSfx(renderOofSfx(44100), 0.30, 0.40);
  });

  it('renders a dramatic faaah vocal buffer with clean endpoints and no clipping', () => {
    assertHealthyStereoSfx(renderFahSfx(44100), 0.65, 0.80);
  });

  it('renders a joyful multi-voice kids yay cheer buffer for piñata break', () => {
    assertHealthyStereoSfx(renderKidsYaySfx(44100), 1.50, 1.80);
  });
});
