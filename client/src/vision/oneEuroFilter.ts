/**
 * Standard One-Euro Filter (Casiez et al., 2012) for low-jitter, low-latency
 * smoothing of noisy webcam landmark streams.
 */

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

function exponentialSmoothing(alpha: number, x: number, xPrev: number): number {
  return alpha * x + (1 - alpha) * xPrev;
}

export interface OneEuroOptions {
  /** Minimum cutoff frequency in Hz (lower = smoother at rest) */
  minCutoff?: number;
  /** Speed coefficient (higher = less lag during fast swings) */
  beta?: number;
  /** Cutoff frequency for derivative estimation in Hz */
  dCutoff?: number;
}

export class OneEuroFilter1D {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;

  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(options: OneEuroOptions = {}) {
    this.minCutoff = options.minCutoff ?? 1.8;
    this.beta = options.beta ?? 0.055;
    this.dCutoff = options.dCutoff ?? 1.0;
  }

  setParams(options: OneEuroOptions): void {
    if (options.minCutoff !== undefined) this.minCutoff = options.minCutoff;
    if (options.beta !== undefined) this.beta = options.beta;
    if (options.dCutoff !== undefined) this.dCutoff = options.dCutoff;
  }

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  filter(x: number, timestampSec: number): number {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      this.tPrev = timestampSec;
      return x;
    }

    const te = Math.max(1e-4, Math.min(0.25, timestampSec - this.tPrev));
    const aD = smoothingFactor(te, this.dCutoff);
    const dx = (x - this.xPrev) / te;
    const dxHat = exponentialSmoothing(aD, dx, this.dxPrev);

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = smoothingFactor(te, cutoff);
    const xHat = exponentialSmoothing(a, x, this.xPrev);

    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = timestampSec;
    return xHat;
  }
}

export interface Vec3Sample {
  x: number;
  y: number;
  z: number;
}

export class OneEuroFilter3D {
  private fx: OneEuroFilter1D;
  private fy: OneEuroFilter1D;
  private fz: OneEuroFilter1D;

  constructor(options: OneEuroOptions = {}) {
    this.fx = new OneEuroFilter1D(options);
    this.fy = new OneEuroFilter1D(options);
    this.fz = new OneEuroFilter1D(options);
  }

  setParams(options: OneEuroOptions): void {
    this.fx.setParams(options);
    this.fy.setParams(options);
    this.fz.setParams(options);
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }

  filter(x: number, y: number, z: number, timestampSec: number): Vec3Sample {
    return {
      x: this.fx.filter(x, timestampSec),
      y: this.fy.filter(y, timestampSec),
      z: this.fz.filter(z, timestampSec),
    };
  }
}
