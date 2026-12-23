import { describe, expect, it } from 'vitest';
import { OneEuroFilter1D, OneEuroFilter3D } from './oneEuroFilter';

describe('OneEuroFilter1D', () => {
  it('attenuates jitter on noisy steady signals', () => {
    const filter = new OneEuroFilter1D({ minCutoff: 1.2, beta: 0.02, dCutoff: 1.0 });
    const rawValues: number[] = [];
    const filteredValues: number[] = [];

    for (let i = 0; i < 60; i++) {
      const noise = i % 2 === 0 ? 0.12 : -0.12;
      const raw = 1.0 + noise;
      rawValues.push(raw);
      filteredValues.push(filter.filter(raw, i * (1 / 30)));
    }

    const steadyRaw = rawValues.slice(20);
    const steadyFiltered = filteredValues.slice(20);

    const std = (arr: number[]) => {
      const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
      return Math.sqrt(arr.reduce((s, v) => s + (v - mean) ** 2, 0) / arr.length);
    };

    expect(std(steadyFiltered)).toBeLessThan(std(steadyRaw) * 0.45);
  });

  it('tracks fast step changes with low lag', () => {
    const filter = new OneEuroFilter1D({ minCutoff: 1.5, beta: 0.12, dCutoff: 1.0 });
    for (let i = 0; i < 10; i++) {
      filter.filter(0, i * (1 / 30));
    }
    const v1 = filter.filter(4.0, 10 * (1 / 30));
    const v2 = filter.filter(4.0, 11 * (1 / 30));
    const v3 = filter.filter(4.0, 12 * (1 / 30));

    expect(v1).toBeGreaterThan(1.5);
    expect(v2).toBeGreaterThan(v1);
    expect(v3).toBeGreaterThan(v2);
    expect(v3).toBeGreaterThan(3.2);
  });

  it('resets internal state cleanly', () => {
    const filter = new OneEuroFilter3D({ minCutoff: 1.2, beta: 0.02 });
    filter.filter(10, 20, 30, 0);
    filter.reset();
    const first = filter.filter(-2, 3, 1, 5);
    expect(first).toEqual({ x: -2, y: 3, z: 1 });
  });
});
