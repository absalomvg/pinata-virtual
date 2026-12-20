import type { SwingPayload } from '../../../shared/types';

export type SensorSensitivity = 'soft' | 'normal' | 'hard';
export type SensorStatus = 'idle' | 'active' | 'denied' | 'insecure' | 'unsupported';

export interface MotionSample {
  /** Angular velocity in deg/s */
  alpha: number;
  beta: number;
  gamma: number;
  /** Linear acceleration in m/s^2 (excluding gravity when available) */
  ax: number;
  ay: number;
  az: number;
  timestamp: number;
}

interface SensitivityThresholds {
  /** Minimum angular speed (deg/s) to start tracking a stick swing */
  omegaTrigger: number;
  /** Minimum linear acceleration (m/s^2) to confirm real arm momentum */
  accelTrigger: number;
  /** Minimum accumulated angular sweep (degrees) during the swing arc */
  minSweepDeg: number;
  /** Minimum peak angular velocity (deg/s) required for a valid strike */
  minPeakOmega: number;
  /** Minimum peak linear acceleration (m/s^2) required to avoid gentle wrist twists */
  minPeakAccel: number;
  omegaMax: number;
  accelMax: number;
}

/**
 * Calibrated to require an intentional, full stick-like swinging arc
 * rather than small wrist flicks or accidental movement.
 */
const THRESHOLDS: Record<SensorSensitivity, SensitivityThresholds> = {
  soft: {
    omegaTrigger: 210,
    accelTrigger: 11.0,
    minSweepDeg: 28,
    minPeakOmega: 260,
    minPeakAccel: 10.5,
    omegaMax: 740,
    accelMax: 32,
  },
  normal: {
    omegaTrigger: 290,
    accelTrigger: 15.0,
    minSweepDeg: 40,
    minPeakOmega: 350,
    minPeakAccel: 14.0,
    omegaMax: 880,
    accelMax: 40,
  },
  hard: {
    omegaTrigger: 380,
    accelTrigger: 20.0,
    minSweepDeg: 52,
    minPeakOmega: 460,
    minPeakAccel: 18.5,
    omegaMax: 1020,
    accelMax: 48,
  },
};

/**
 * Pure gyroscope + accelerometer stick-swing detector.
 * Integrates angular sweep over a sustained window (~115ms) and requires both
 * strong angular velocity AND linear arm acceleration to register a strike.
 */
export class SwingDetector {
  private sensitivity: SensorSensitivity;
  private cooldownMs: number;
  private peakWindowMs: number;

  private lastEmitAt = -Infinity;
  private capturing = false;
  private captureStartAt = 0;
  private prevSampleAt = 0;
  private accumulatedSweepDeg = 0;
  private sustainedActiveMs = 0;
  private peakOmega = 0;
  private peakAccel = 0;
  private peakDirX = 0;
  private peakDirY = 0;

  constructor(options?: {
    sensitivity?: SensorSensitivity;
    cooldownMs?: number;
    peakWindowMs?: number;
  }) {
    this.sensitivity = options?.sensitivity ?? 'normal';
    this.cooldownMs = options?.cooldownMs ?? 620;
    this.peakWindowMs = options?.peakWindowMs ?? 115;
  }

  setSensitivity(sensitivity: SensorSensitivity): void {
    this.sensitivity = sensitivity;
  }

  reset(): void {
    this.capturing = false;
    this.accumulatedSweepDeg = 0;
    this.sustainedActiveMs = 0;
    this.peakOmega = 0;
    this.peakAccel = 0;
  }

  processSample(sample: MotionSample): SwingPayload | null {
    const t = sample.timestamp;
    if (t - this.lastEmitAt < this.cooldownMs) {
      this.prevSampleAt = t;
      return null;
    }

    const th = THRESHOLDS[this.sensitivity];
    const omegaMag = Math.hypot(sample.alpha, sample.beta, sample.gamma);
    const accelMag = Math.hypot(sample.ax, sample.ay, sample.az);

    const exceeded = omegaMag >= th.omegaTrigger || accelMag >= th.accelTrigger;

    if (!this.capturing) {
      this.prevSampleAt = t;
      if (!exceeded) return null;
      this.capturing = true;
      this.captureStartAt = t;
      this.accumulatedSweepDeg = 0;
      this.sustainedActiveMs = 0;
      this.peakOmega = omegaMag;
      this.peakAccel = accelMag;
      this.updateDirection(sample);
      return null;
    }

    const dtMs = Math.max(0, Math.min(60, t - this.prevSampleAt));
    this.prevSampleAt = t;

    // Integrate angular sweep (degrees) over the swing arc
    this.accumulatedSweepDeg += (omegaMag * dtMs) / 1000;
    if (omegaMag >= th.omegaTrigger * 0.72 || accelMag >= th.accelTrigger * 0.72) {
      this.sustainedActiveMs += dtMs;
    }

    if (omegaMag > this.peakOmega) {
      this.peakOmega = omegaMag;
      this.updateDirection(sample);
    }
    if (accelMag > this.peakAccel) {
      this.peakAccel = accelMag;
    }

    if (t - this.captureStartAt >= this.peakWindowMs) {
      this.capturing = false;

      // Require a real sustained stick arc (not a brief micro-twitch or pure phone tilt)
      const validSwing =
        this.accumulatedSweepDeg >= th.minSweepDeg &&
        this.sustainedActiveMs >= 55 &&
        this.peakOmega >= th.minPeakOmega &&
        this.peakAccel >= th.minPeakAccel;

      if (!validSwing) {
        return null;
      }

      this.lastEmitAt = t;

      const normOmega = Math.max(
        0,
        (this.peakOmega - th.minPeakOmega * 0.8) / (th.omegaMax - th.minPeakOmega * 0.8),
      );
      const normAccel = Math.max(
        0,
        (this.peakAccel - th.minPeakAccel * 0.8) / (th.accelMax - th.minPeakAccel * 0.8),
      );
      const rawPower = Math.max(normOmega, normAccel * 0.9);
      const power = Number(Math.max(0.28, Math.min(1.0, 0.28 + rawPower * 0.72)).toFixed(2));

      return {
        power,
        dirX: Number(Math.max(-1, Math.min(1, this.peakDirX)).toFixed(2)),
        dirY: Number(Math.max(-1, Math.min(1, this.peakDirY)).toFixed(2)),
        peakOmega: Math.round(this.peakOmega),
        peakAccel: Number(this.peakAccel.toFixed(1)),
        source: 'gyro',
        timestamp: t,
      };
    }

    return null;
  }

  private updateDirection(sample: MotionSample): void {
    const horizRaw = (sample.alpha * 0.7 + sample.gamma * 0.5) / 360;
    const vertRaw = sample.beta / 360;
    const mag = Math.hypot(horizRaw, vertRaw) || 1;
    this.peakDirX = horizRaw / Math.max(1, mag);
    this.peakDirY = vertRaw / Math.max(1, mag);
  }
}

export class MobileSensorController {
  private detector = new SwingDetector();
  private listening = false;
  private hasEmittedSignal = false;
  private onSwing: (swing: SwingPayload) => void;
  private onMotionLevel?: (level: number) => void;
  private onSensorSignal?: () => void;

  constructor(callbacks: {
    onSwing: (swing: SwingPayload) => void;
    onMotionLevel?: (level: number) => void;
    onSensorSignal?: () => void;
  }) {
    this.onSwing = callbacks.onSwing;
    this.onMotionLevel = callbacks.onMotionLevel;
    this.onSensorSignal = callbacks.onSensorSignal;
  }

  setSensitivity(sensitivity: SensorSensitivity): void {
    this.detector.setSensitivity(sensitivity);
  }

  async start(): Promise<SensorStatus> {
    if (typeof window === 'undefined') return 'unsupported';
    if (
      !window.isSecureContext &&
      location.hostname !== 'localhost' &&
      location.hostname !== '127.0.0.1'
    ) {
      return 'insecure';
    }
    if (typeof DeviceMotionEvent === 'undefined') {
      return 'unsupported';
    }

    const DME = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DME.requestPermission === 'function') {
      try {
        const res = await DME.requestPermission();
        if (res !== 'granted') return 'denied';
      } catch {
        return 'denied';
      }
    }

    if (!this.listening) {
      window.addEventListener('devicemotion', this.handleMotion, { passive: true });
      this.listening = true;
    }
    return 'active';
  }

  stop(): void {
    if (this.listening) {
      window.removeEventListener('devicemotion', this.handleMotion);
      this.listening = false;
    }
    this.detector.reset();
    this.hasEmittedSignal = false;
  }

  /** Re-binds devicemotion listener after mobile screen unlock / foreground resume */
  refreshListener(): void {
    if (!this.listening || typeof window === 'undefined') return;
    window.removeEventListener('devicemotion', this.handleMotion);
    window.addEventListener('devicemotion', this.handleMotion, { passive: true });
    this.detector.reset();
    this.hasEmittedSignal = false;
  }

  private handleMotion = (event: DeviceMotionEvent): void => {
    const rot = event.rotationRate;
    const acc = event.acceleration;
    const accG = event.accelerationIncludingGravity;

    const alpha = rot?.alpha ?? 0;
    const beta = rot?.beta ?? 0;
    const gamma = rot?.gamma ?? 0;

    let ax = acc?.x ?? 0;
    let ay = acc?.y ?? 0;
    let az = acc?.z ?? 0;
    if (ax === 0 && ay === 0 && az === 0 && accG) {
      const magG = Math.hypot(accG.x ?? 0, accG.y ?? 0, accG.z ?? 0);
      ax = Math.max(0, Math.abs(magG - 9.81));
    }

    if (
      !this.hasEmittedSignal &&
      (Math.abs(alpha) > 0.01 ||
        Math.abs(beta) > 0.01 ||
        Math.abs(gamma) > 0.01 ||
        Math.abs(ax) > 0.01 ||
        Math.abs(ay) > 0.01 ||
        Math.abs(az) > 0.01)
    ) {
      this.hasEmittedSignal = true;
      this.onSensorSignal?.();
    }

    const level = Math.min(1, Math.hypot(alpha, beta, gamma) / 620);
    this.onMotionLevel?.(level);

    const swing = this.detector.processSample({
      alpha,
      beta,
      gamma,
      ax,
      ay,
      az,
      timestamp: performance.now(),
    });

    if (swing) {
      this.onSwing(swing);
    }
  };
}
