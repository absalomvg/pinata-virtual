import type { EvasionDifficulty } from '../../../shared/types';

export interface PinataPose {
  /** World position of piñata center */
  x: number;
  y: number;
  z: number;
  /** Anchor point at the top of the rope */
  anchorX: number;
  anchorY: number;
  /** Euler rotations for pendulum sway + spin */
  rotX: number;
  rotY: number;
  rotZ: number;
  /** Squash & stretch scale factors */
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  /** Whether the piñata is currently within striking distance */
  inStrikeZone: boolean;
  /** Whether a rope yank is actively pulling it upward */
  isDodging: boolean;
  /** Normalized speed for animating hanging streamers */
  motionEnergy: number;
}

export interface SwingCheckResult {
  hit: boolean;
  sweetSpot: boolean;
  distanceFromCenter: number;
}

interface EvasionParams {
  swayAmpX: number;
  swaySpeed: number;
  yankChancePerSec: number;
  yankHeight: number;
  yankDuration: number;
}

const EVASION_PRESETS: Record<EvasionDifficulty, EvasionParams> = {
  off: {
    swayAmpX: 0,
    swaySpeed: 0,
    yankChancePerSec: 0,
    yankHeight: 0,
    yankDuration: 0,
  },
  easy: {
    swayAmpX: 0.72,
    swaySpeed: 1.05,
    yankChancePerSec: 0.22,
    yankHeight: 1.75,
    yankDuration: 0.85,
  },
  normal: {
    swayAmpX: 1.25,
    swaySpeed: 1.55,
    yankChancePerSec: 0.42,
    yankHeight: 2.2,
    yankDuration: 0.95,
  },
  hard: {
    swayAmpX: 1.78,
    swaySpeed: 2.15,
    yankChancePerSec: 0.72,
    yankHeight: 2.45,
    yankDuration: 1.05,
  },
};

export class PhysicsRig {
  private difficulty: EvasionDifficulty = 'normal';
  private rng: () => number;

  // Pendulum state
  private angleZ = 0; // Left-right swing
  private velZ = 0;
  private angleX = 0; // Front-back swing
  private velX = 0;
  private spinY = 0;
  private spinVelY = 0;

  // Squash & stretch impulse
  private squash = 0;
  private squashVel = 0;

  // Rope-puller evasion state
  private time = 0;
  private ropeLength = 3.15;
  private baseAnchorY = 3.95;
  private currentLift = 0;
  private targetLift = 0;
  private yankTimer = 0;
  private yankCooldown = 1.4;
  private hitPauseTimer = 0;
  private swayOffsetX = 0;

  // Current computed world position
  private posX = 0;
  private posY = 0.8;
  private posZ = 0;

  constructor(options?: { difficulty?: EvasionDifficulty; rng?: () => number }) {
    this.difficulty = options?.difficulty ?? 'normal';
    this.rng = options?.rng ?? Math.random;
  }

  setDifficulty(difficulty: EvasionDifficulty): void {
    this.difficulty = difficulty;
    if (difficulty === 'off') {
      this.targetLift = 0;
      this.yankTimer = 0;
    }
  }

  reset(): void {
    this.angleZ = 0;
    this.velZ = 0;
    this.angleX = 0;
    this.velX = 0;
    this.spinY = 0;
    this.spinVelY = 0;
    this.squash = 0;
    this.squashVel = 0;
    this.currentLift = 0;
    this.targetLift = 0;
    this.yankTimer = 0;
    this.yankCooldown = 1.2;
    this.hitPauseTimer = 0;
    this.swayOffsetX = 0;
    this.updateWorldPosition();
  }

  /** Trigger a playful dodge pull manually or naturally */
  triggerYank(): void {
    const params = EVASION_PRESETS[this.difficulty];
    if (params.yankHeight <= 0) return;
    this.yankTimer = params.yankDuration;
    this.targetLift = params.yankHeight;
    this.yankCooldown = 1.3 + this.rng() * 1.4;
    // Slight sideways tug impulse
    this.velZ += (this.rng() > 0.5 ? 1 : -1) * 1.35;
  }

  applyHitImpulse(dirX: number, dirY: number, power: number, critical: boolean): void {
    const boost = critical ? 1.35 : 1.0;
    const p = Math.max(0.25, Math.min(1, power)) * boost;

    // Direction of horizontal strike swings the pendulum away cleanly
    const horiz = Math.abs(dirX) < 0.15 ? (this.rng() > 0.5 ? 0.8 : -0.8) : dirX;
    this.velZ += horiz * (3.6 + p * 3.8);
    // Push back slightly on Z (angleX) plus vertical lift feel
    this.velX -= 1.6 + p * 2.5 - dirY * 0.9;
    // Twirl the piñata around its rope
    this.spinVelY += horiz * (4.2 + p * 5.2);

    // Juicy squash impulse
    this.squashVel += 7.5 * p;

    // Brief grace period before rope-puller yanks again
    this.hitPauseTimer = 0.65;
    this.yankTimer = 0;
    this.targetLift = 0;
  }

  step(dtRaw: number): PinataPose {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));
    this.time += dt;

    const params = EVASION_PRESETS[this.difficulty];

    // 1. Evasion rope puller AI
    if (this.hitPauseTimer > 0) {
      this.hitPauseTimer = Math.max(0, this.hitPauseTimer - dt);
    }

    if (params.swayAmpX > 0) {
      const targetX =
        Math.sin(this.time * params.swaySpeed) * params.swayAmpX * 0.72 +
        Math.sin(this.time * params.swaySpeed * 0.47 + 1.3) * params.swayAmpX * 0.28;
      this.swayOffsetX += (targetX - this.swayOffsetX) * Math.min(1, dt * 4.5);
    } else {
      this.swayOffsetX += (0 - this.swayOffsetX) * Math.min(1, dt * 6);
    }

    if (this.yankTimer > 0) {
      this.yankTimer -= dt;
      if (this.yankTimer <= 0) {
        this.targetLift = 0;
      }
    } else if (params.yankChancePerSec > 0 && this.hitPauseTimer <= 0) {
      this.yankCooldown -= dt;
      if (this.yankCooldown <= 0 && this.rng() < params.yankChancePerSec * dt) {
        this.triggerYank();
      }
    }

    const liftRate = this.targetLift > this.currentLift ? 8.5 : 5.2;
    this.currentLift += (this.targetLift - this.currentLift) * Math.min(1, dt * liftRate);

    // 2. Damped 3D pendulum integration
    const gravityK = 10.5;
    const damping = 2.05;

    const accZ = -gravityK * Math.sin(this.angleZ) - damping * this.velZ;
    this.velZ += accZ * dt;
    this.angleZ += this.velZ * dt;
    this.angleZ = Math.max(-1.05, Math.min(1.05, this.angleZ));

    const accX = -gravityK * Math.sin(this.angleX) - damping * this.velX;
    this.velX += accX * dt;
    this.angleX += this.velX * dt;
    this.angleX = Math.max(-0.85, Math.min(0.85, this.angleX));

    // Gentle breeze sway + rotational damping
    this.spinVelY += (-2.2 * this.spinVelY - 1.1 * Math.sin(this.spinY)) * dt;
    this.spinY += this.spinVelY * dt;

    // 3. Springy squash & stretch
    const squashAcc = -110 * this.squash - 11 * this.squashVel;
    this.squashVel += squashAcc * dt;
    this.squash += this.squashVel * dt;

    this.updateWorldPosition();

    const inStrikeZone = this.isInStrikeZone();
    const motionEnergy = Math.min(
      3,
      Math.hypot(this.velZ, this.velX) * 0.45 + Math.abs(this.spinVelY) * 0.16,
    );

    const s = Math.max(-0.24, Math.min(0.26, this.squash));

    return {
      x: this.posX,
      y: this.posY,
      z: this.posZ,
      anchorX: this.swayOffsetX,
      anchorY: this.baseAnchorY + this.currentLift,
      rotX: this.angleX,
      rotY: this.spinY,
      rotZ: this.angleZ,
      scaleX: 1 + s * 0.75,
      scaleY: 1 - s * 0.65,
      scaleZ: 1 + s * 0.55,
      inStrikeZone,
      isDodging: this.currentLift > 0.75,
      motionEnergy,
    };
  }

  private updateWorldPosition(): void {
    const anchorX = this.swayOffsetX;
    const anchorY = this.baseAnchorY + this.currentLift;
    this.posX = anchorX + Math.sin(this.angleZ) * this.ropeLength;
    this.posY = anchorY - Math.cos(this.angleZ) * Math.cos(this.angleX) * this.ropeLength;
    this.posZ = Math.sin(this.angleX) * this.ropeLength;
  }

  isInStrikeZone(): boolean {
    if (this.difficulty === 'off') return true;
    // Strike zone: centered horizontally within 1.95 units, and vertically below y = 2.05
    return Math.abs(this.posX) <= 1.95 && this.posY <= 2.05 && this.posY >= -0.8;
  }

  evaluateSwing(dirX: number, _dirY: number, power: number): SwingCheckResult {
    if (this.difficulty === 'off') {
      return { hit: true, sweetSpot: power >= 0.78, distanceFromCenter: 0 };
    }

    // Effective strike center shifts slightly toward the player's swing side
    const aimX = dirX * 0.45;
    const dx = this.posX - aimX;
    const dy = this.posY - 0.8;
    const dist = Math.hypot(dx * 0.85, dy * 1.1);

    // If pulled way up out of reach, always miss!
    if (this.posY > 2.15) {
      return { hit: false, sweetSpot: false, distanceFromCenter: dist };
    }

    const reachRadius =
      this.difficulty === 'easy' ? 2.15 : this.difficulty === 'normal' ? 1.85 : 1.55;

    const hit = dist <= reachRadius;
    const sweetSpot = hit && dist <= reachRadius * 0.45;
    return { hit, sweetSpot, distanceFromCenter: Number(dist.toFixed(2)) };
  }
}
