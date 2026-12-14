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
  omegaTrigger: number;
  accelTrigger: number;
  omegaMax: number;
  accelMax: number;
}

const THRESHOLDS: Record<SensorSensitivity, SensitivityThresholds> = {
  soft: { omegaTrigger: 165, accelTrigger: 9.5, omegaMax: 620, accelMax: 28 },
  normal: { omegaTrigger: 225, accelTrigger: 13.5, omegaMax: 760, accelMax: 35 },
  hard: { omegaTrigger: 310, accelTrigger: 18.5, omegaMax: 920, accelMax: 44 },
};

/**
 * Pure gyroscope + accelerometer swing detector with peak capture & anti-rebound cooldown.
 * Easily unit-testable without a physical device.
 */
export class SwingDetector {
  private sensitivity: SensorSensitivity;
  private cooldownMs: number;
  private peakWindowMs: number;

  private lastEmitAt = -Infinity;
  private capturing = false;
  private captureStartAt = 0;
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
    this.cooldownMs = options?.cooldownMs ?? 480;
    this.peakWindowMs = options?.peakWindowMs ?? 75;
  }

  setSensitivity(sensitivity: SensorSensitivity): void {
    this.sensitivity = sensitivity;
  }

  reset(): void {
    this.capturing = false;
    this.peakOmega = 0;
    this.peakAccel = 0;
  }

  processSample(sample: MotionSample): SwingPayload | null {
    const t = sample.timestamp;
    if (t - this.lastEmitAt < this.cooldownMs) {
      return null;
    }

    const th = THRESHOLDS[this.sensitivity];
    const omegaMag = Math.hypot(sample.alpha, sample.beta, sample.gamma);
    const accelMag = Math.hypot(sample.ax, sample.ay, sample.az);

    const exceeded = omegaMag >= th.omegaTrigger || accelMag >= th.accelTrigger;

    if (!this.capturing) {
      if (!exceeded) return null;
      this.capturing = true;
      this.captureStartAt = t;
      this.peakOmega = omegaMag;
      this.peakAccel = accelMag;
      this.updateDirection(sample);
      return null;
    }

    // Track true peak during brief capture window (~75ms)
    if (omegaMag > this.peakOmega) {
      this.peakOmega = omegaMag;
      this.updateDirection(sample);
    }
    if (accelMag > this.peakAccel) {
      this.peakAccel = accelMag;
    }

    if (t - this.captureStartAt >= this.peakWindowMs) {
      this.capturing = false;
      this.lastEmitAt = t;

      const normOmega = Math.max(
        0,
        (this.peakOmega - th.omegaTrigger * 0.7) / (th.omegaMax - th.omegaTrigger * 0.7),
      );
      const normAccel = Math.max(
        0,
        (this.peakAccel - th.accelTrigger * 0.7) / (th.accelMax - th.accelTrigger * 0.7),
      );
      const rawPower = Math.max(normOmega, normAccel * 0.92);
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
    // Holding phone vertically like a stick:
    // alpha / gamma drive horizontal swing; beta drives downward/upward chop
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
  private onSwing: (swing: SwingPayload) => void;
  private onMotionLevel?: (level: number) => void;

  constructor(callbacks: {
    onSwing: (swing: SwingPayload) => void;
    onMotionLevel?: (level: number) => void;
  }) {
    this.onSwing = callbacks.onSwing;
    this.onMotionLevel = callbacks.onMotionLevel;
  }

  setSensitivity(sensitivity: SensorSensitivity): void {
    this.detector.setSensitivity(sensitivity);
  }

  async start(): Promise<SensorStatus> {
    if (typeof window === 'undefined') return 'unsupported';
    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      return 'insecure';
    }
    if (typeof DeviceMotionEvent === 'undefined') {
      return 'unsupported';
    }

    // iOS 13+ requires explicit permission call inside a user click/tap gesture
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
  }

  private handleMotion = (event: DeviceMotionEvent): void => {
    const rot = event.rotationRate;
    const acc = event.acceleration;
    const accG = event.accelerationIncludingGravity;

    const alpha = rot?.alpha ?? 0;
    const beta = rot?.beta ?? 0;
    const gamma = rot?.gamma ?? 0;

    // Prefer linear acceleration; fall back to high-pass approx from gravity-inclusive accel
    let ax = acc?.x ?? 0;
    let ay = acc?.y ?? 0;
    let az = acc?.z ?? 0;
    if (ax === 0 && ay === 0 && az === 0 && accG) {
      const magG = Math.hypot(accG.x ?? 0, accG.y ?? 0, accG.z ?? 0);
      ax = Math.max(0, Math.abs(magG - 9.81));
    }

    const level = Math.min(1, Math.hypot(alpha, beta, gamma) / 480);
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
