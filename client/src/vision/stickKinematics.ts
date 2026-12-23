import { OneEuroFilter3D } from './oneEuroFilter';
import type { TwoHandsFistState } from './handFistDetector';
import {
  getSmoothingParams,
  type SmoothingPreset,
  type StickActivationRule,
  type UnclutchedBehavior,
} from './webcamCalibration';

export interface PoseLandmark2D {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GripMode = 'auto' | 'two_hands' | 'one_hand';
export type ActiveGrip = 'two_hands' | 'one_hand' | 'none';

export interface ProjectionConfig {
  cameraFovDeg: number;
  cameraZ: number;
  lookAtY: number;
  viewAspect: number;
  videoAspect: number;
  coverCrop: boolean;
}

export const DEFAULT_PROJECTION_CONFIG: ProjectionConfig = {
  cameraFovDeg: 44,
  cameraZ: 7.65,
  lookAtY: 0.42,
  viewAspect: 16 / 9,
  videoAspect: 4 / 3,
  coverCrop: true,
};

export interface StickKinematicsOptions {
  stickLength: number;
  gripMode: GripMode;
  minSwingSpeed: number;
  maxSwingSpeed: number;
  hitRadius: number;
  cooldownMs: number;
  dominantHand?: 'right' | 'left';
  activationRule?: StickActivationRule;
  unclutchedBehavior?: UnclutchedBehavior;
  handsTogetherRatio?: number;
  handleOffset?: number;
  smoothingPreset?: SmoothingPreset;
}

export const DEFAULT_STICK_OPTIONS: StickKinematicsOptions = {
  stickLength: 2.0,
  gripMode: 'auto',
  minSwingSpeed: 3.6,
  maxSwingSpeed: 11.5,
  hitRadius: 1.02,
  cooldownMs: 420,
  dominantHand: 'right',
  activationRule: 'always',
  unclutchedBehavior: 'freeze',
  handsTogetherRatio: 0.62,
  handleOffset: -0.2,
  smoothingPreset: 'balanced',
};

export interface VirtualStickFrame {
  visible: boolean;
  clutched: boolean;
  activeGrip: ActiveGrip;
  gripPos: Vec3;
  tipPos: Vec3;
  dir: Vec3;
  tipVelocity: Vec3;
  tipSpeed: number;
  torsoTwist: number;
  confidence: number;
  handsDetectedCount: number;
  leftHandDetected: boolean;
  rightHandDetected: boolean;
  handsDistanceRatio: number | null;
  handsTogether: boolean;
  fistsEngaged: boolean;
}

export interface StickHitEvent {
  hit: true;
  sweetSpot: boolean;
  power: number;
  dirX: number;
  dirY: number;
  tipSpeed: number;
  impactPoint: Vec3;
  distanceToCenter: number;
}

// MediaPipe PoseLandmarker upper-body landmark indices
export const POSE_IDX = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function len(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3, fallback: Vec3 = { x: 0, y: 1, z: 0 }): Vec3 {
  const l = len(v);
  if (l < 1e-5) return { ...fallback };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function vis(lm: PoseLandmark2D | undefined): number {
  if (!lm) return 0;
  return lm.visibility ?? 1;
}

/**
 * Projects a normalized MediaPipe pose landmark (origin top-left, [0..1])
 * onto the 3D plane z = 0 of the Three.js scene with horizontal mirroring.
 */
export function projectLandmarkToPlane(
  lm: PoseLandmark2D,
  worldZ: number | undefined,
  proj: ProjectionConfig,
): Vec3 {
  const u = 1 - lm.x;
  const v = lm.y;

  let ndcX: number;
  let ndcY: number;

  if (proj.coverCrop && proj.viewAspect > 0 && proj.videoAspect > 0) {
    if (proj.videoAspect > proj.viewAspect) {
      ndcX = (u - 0.5) * 2 * (proj.videoAspect / proj.viewAspect);
      ndcY = (0.5 - v) * 2;
    } else {
      ndcX = (u - 0.5) * 2;
      ndcY = (0.5 - v) * 2 * (proj.viewAspect / proj.videoAspect);
    }
  } else {
    ndcX = (u - 0.5) * 2;
    ndcY = (0.5 - v) * 2;
  }

  const halfH = Math.tan((proj.cameraFovDeg * Math.PI) / 360) * proj.cameraZ;
  const halfW = halfH * proj.viewAspect;

  const x = ndcX * halfW;
  const y = proj.lookAtY + ndcY * halfH;
  const z = clamp(-(worldZ ?? 0) * 1.15, -1.1, 1.1);

  return { x, y, z };
}

/**
 * Closest point and distance between point `p` and segment `[a, b]` in 3D.
 * Optional `zWeight` softens monocular webcam depth error during hit checks.
 */
export function distancePointToSegment3D(
  p: Vec3,
  a: Vec3,
  b: Vec3,
  zWeight = 1.0,
): { dist: number; closest: Vec3; t: number } {
  const ap = { x: p.x - a.x, y: p.y - a.y, z: (p.z - a.z) * zWeight };
  const ab = { x: b.x - a.x, y: b.y - a.y, z: (b.z - a.z) * zWeight };
  const abLenSq = dot(ab, ab);
  const t = abLenSq < 1e-8 ? 0 : clamp(dot(ap, ab) / abLenSq, 0, 1);
  const closest = lerp3(a, b, t);
  const dist = Math.hypot(p.x - closest.x, p.y - closest.y, (p.z - closest.z) * zWeight);
  return { dist, closest, t };
}

function emptyFrame(): VirtualStickFrame {
  return {
    visible: false,
    clutched: false,
    activeGrip: 'none',
    gripPos: { x: 0, y: 0, z: 0 },
    tipPos: { x: 0, y: 1, z: 0 },
    dir: { x: 0, y: 1, z: 0 },
    tipVelocity: { x: 0, y: 0, z: 0 },
    tipSpeed: 0,
    torsoTwist: 0,
    confidence: 0,
    handsDetectedCount: 0,
    leftHandDetected: false,
    rightHandDetected: false,
    handsDistanceRatio: null,
    handsTogether: false,
    fistsEngaged: false,
  };
}

export class StickKinematicsEngine {
  private opts: StickKinematicsOptions;
  private gripFilter: OneEuroFilter3D;
  private tipFilter: OneEuroFilter3D;

  private prevTimestampMs: number | null = null;
  private prevTipPos: Vec3 | null = null;
  private prevMidPos: Vec3 | null = null;
  private _sweptPrevTip: Vec3 | null = null;
  private _sweptPrevMid: Vec3 | null = null;
  private lastDir: Vec3 = { x: 0.25, y: 0.97, z: 0 };
  private lastHitAt = -Infinity;
  private lostFrames = 0;

  // Clutch state & anti-teleport frozen pose
  private wasHandsTogether = false;
  private wasClutched = false;
  private frozenPose: { gripPos: Vec3; tipPos: Vec3; dir: Vec3; activeGrip: ActiveGrip } | null =
    null;

  constructor(options: Partial<StickKinematicsOptions> = {}) {
    this.opts = { ...DEFAULT_STICK_OPTIONS, ...options };
    const filterParams = getSmoothingParams(this.opts.smoothingPreset ?? 'balanced');
    this.gripFilter = new OneEuroFilter3D(filterParams);
    this.tipFilter = new OneEuroFilter3D(filterParams);
  }

  getOptions(): StickKinematicsOptions {
    return { ...this.opts };
  }

  updateOptions(patch: Partial<StickKinematicsOptions>): void {
    const prevSmoothing = this.opts.smoothingPreset;
    this.opts = { ...this.opts, ...patch };
    if (patch.smoothingPreset && patch.smoothingPreset !== prevSmoothing) {
      const params = getSmoothingParams(patch.smoothingPreset);
      this.gripFilter.setParams(params);
      this.tipFilter.setParams(params);
    }
  }

  reset(): void {
    this.gripFilter.reset();
    this.tipFilter.reset();
    this.prevTimestampMs = null;
    this.prevTipPos = null;
    this.prevMidPos = null;
    this._sweptPrevTip = null;
    this._sweptPrevMid = null;
    this.lastHitAt = -Infinity;
    this.lostFrames = 0;
    this.wasHandsTogether = false;
    this.wasClutched = false;
    this.frozenPose = null;
  }

  private resetVelocityHistory(): void {
    this.gripFilter.reset();
    this.tipFilter.reset();
    this.prevTimestampMs = null;
    this.prevTipPos = null;
    this.prevMidPos = null;
    this._sweptPrevTip = null;
    this._sweptPrevMid = null;
  }

  private buildLockedFrame(
    fallbackGrip: Vec3 | null,
    fallbackDir: Vec3,
    fallbackActiveGrip: ActiveGrip,
    meta: {
      handsDetectedCount: number;
      leftHandDetected: boolean;
      rightHandDetected: boolean;
      handsDistanceRatio: number | null;
      handsTogether: boolean;
      fistsEngaged: boolean;
      torsoTwist: number;
      confidence: number;
    },
  ): VirtualStickFrame {
    const behavior = this.opts.unclutchedBehavior ?? 'freeze';
    if (behavior === 'hide') {
      return {
        ...emptyFrame(),
        ...meta,
      };
    }

    if (this.frozenPose) {
      return {
        visible: true,
        clutched: false,
        activeGrip: this.frozenPose.activeGrip,
        gripPos: { ...this.frozenPose.gripPos },
        tipPos: { ...this.frozenPose.tipPos },
        dir: { ...this.frozenPose.dir },
        tipVelocity: { x: 0, y: 0, z: 0 },
        tipSpeed: 0,
        ...meta,
      };
    }

    if (fallbackGrip) {
      const tip = add(fallbackGrip, scale(fallbackDir, this.opts.stickLength));
      return {
        visible: true,
        clutched: false,
        activeGrip: fallbackActiveGrip,
        gripPos: fallbackGrip,
        tipPos: tip,
        dir: fallbackDir,
        tipVelocity: { x: 0, y: 0, z: 0 },
        tipSpeed: 0,
        ...meta,
      };
    }

    return {
      ...emptyFrame(),
      ...meta,
    };
  }

  update(
    landmarks: PoseLandmark2D[] | null | undefined,
    worldLandmarks: PoseLandmark2D[] | null | undefined,
    proj: ProjectionConfig,
    timestampMs: number,
    fistState?: TwoHandsFistState | null,
  ): VirtualStickFrame {
    const fistsEngaged = Boolean(fistState?.fistsEngaged);
    const rule = this.opts.activationRule ?? 'always';

    if (!landmarks || landmarks.length < 21) {
      this.lostFrames++;
      this.wasHandsTogether = false;
      this.wasClutched = false;
      if (this.lostFrames > 6) {
        this.resetVelocityHistory();
      }
      return this.buildLockedFrame(null, this.lastDir, 'none', {
        handsDetectedCount: fistState?.detectedCount ?? 0,
        leftHandDetected: Boolean(fistState?.left.detected),
        rightHandDetected: Boolean(fistState?.right.detected),
        handsDistanceRatio: null,
        handsTogether: false,
        fistsEngaged,
        torsoTwist: 0,
        confidence: 0,
      });
    }

    const pt = (idx: number): Vec3 =>
      projectLandmarkToPlane(landmarks[idx], worldLandmarks?.[idx]?.z, proj);

    const ls = landmarks[POSE_IDX.LEFT_SHOULDER];
    const rs = landmarks[POSE_IDX.RIGHT_SHOULDER];
    const le = landmarks[POSE_IDX.LEFT_ELBOW];
    const re = landmarks[POSE_IDX.RIGHT_ELBOW];
    const lw = landmarks[POSE_IDX.LEFT_WRIST];
    const rw = landmarks[POSE_IDX.RIGHT_WRIST];

    const lVis = vis(lw);
    const rVis = vis(rw);
    const minVis = 0.35;
    const leftHandDetected = lVis >= minVis || Boolean(fistState?.left.detected);
    const rightHandDetected = rVis >= minVis || Boolean(fistState?.right.detected);
    const handsDetectedCount = (leftHandDetected ? 1 : 0) + (rightHandDetected ? 1 : 0);

    if (lVis < minVis && rVis < minVis) {
      this.lostFrames++;
      this.wasHandsTogether = false;
      this.wasClutched = false;
      if (this.lostFrames > 6) {
        this.resetVelocityHistory();
      }
      return this.buildLockedFrame(null, this.lastDir, 'none', {
        handsDetectedCount,
        leftHandDetected,
        rightHandDetected,
        handsDistanceRatio: null,
        handsTogether: false,
        fistsEngaged,
        torsoTwist: 0,
        confidence: 0,
      });
    }

    this.lostFrames = 0;

    const lShoulder = pt(POSE_IDX.LEFT_SHOULDER);
    const rShoulder = pt(POSE_IDX.RIGHT_SHOULDER);
    const lElbow = pt(POSE_IDX.LEFT_ELBOW);
    const rElbow = pt(POSE_IDX.RIGHT_ELBOW);
    const lWrist = pt(POSE_IDX.LEFT_WRIST);
    const rWrist = pt(POSE_IDX.RIGHT_WRIST);

    const shoulderVec = sub(lShoulder, rShoulder);
    const shoulderDist = Math.max(0.45, Math.hypot(shoulderVec.x, shoulderVec.y));
    const torsoTwist =
      vis(ls) >= 0.3 && vis(rs) >= 0.3
        ? clamp(Math.abs(shoulderVec.z) / Math.max(0.25, len(shoulderVec)), 0, 1)
        : 0;

    const bothWristsVisible = lVis >= minVis && rVis >= minVis;
    const wristDist = bothWristsVisible ? len(sub(lWrist, rWrist)) : Infinity;
    const handsDistanceRatio = bothWristsVisible ? Number((wristDist / shoulderDist).toFixed(3)) : null;

    // Hands-together detection with hysteresis to prevent flicker mid-swing
    const togetherThreshold = this.opts.handsTogetherRatio ?? 0.62;
    const handsTogether =
      bothWristsVisible &&
      (this.wasHandsTogether
        ? wristDist / shoulderDist <= togetherThreshold * 1.25
        : wristDist / shoulderDist <= togetherThreshold);
    this.wasHandsTogether = handsTogether;

    const getHandPointDir = (
      elbowPos: Vec3,
      wristPos: Vec3,
      pinkyIdx: number,
      indexIdx: number,
    ): Vec3 => {
      const forearmDir = normalize(sub(wristPos, elbowPos), this.lastDir);
      const pLm = landmarks[pinkyIdx];
      const iLm = landmarks[indexIdx];
      if (vis(pLm) >= 0.3 && vis(iLm) >= 0.3) {
        const fingerMid = lerp3(pt(pinkyIdx), pt(indexIdx), 0.5);
        const handVec = sub(fingerMid, wristPos);
        if (len(handVec) > 0.04) {
          return normalize(
            add(scale(forearmDir, 0.65), scale(normalize(handVec, forearmDir), 0.35)),
            forearmDir,
          );
        }
      }
      return forearmDir;
    };

    const useTwoHands =
      bothWristsVisible &&
      (this.opts.gripMode === 'two_hands' ||
        (this.opts.gripMode === 'auto' && wristDist <= Math.max(0.85 * shoulderDist, 0.95)));

    let rawGrip: Vec3;
    let rawDir: Vec3;
    let activeGrip: ActiveGrip;
    let confidence: number;
    const handleOffset = this.opts.handleOffset ?? -0.2;

    if (useTwoHands) {
      activeGrip = 'two_hands';
      confidence = Math.min(1, (lVis + rVis) * 0.5);

      const lDir = getHandPointDir(lElbow, lWrist, POSE_IDX.LEFT_PINKY, POSE_IDX.LEFT_INDEX);
      const rDir = getHandPointDir(rElbow, rWrist, POSE_IDX.RIGHT_PINKY, POSE_IDX.RIGHT_INDEX);
      const avgHandDir = normalize(add(lDir, rDir), this.lastDir);

      // Anchor consistently with lower hand as rear grip so stick doesn't flip mid-swing
      const leftIsLower = lWrist.y <= rWrist.y;
      const rearWrist = leftIsLower ? lWrist : rWrist;
      const frontWrist = leftIsLower ? rWrist : lWrist;
      const wristMid = lerp3(lWrist, rWrist, 0.5);

      if (wristDist > 0.14) {
        const between = normalize(sub(frontWrist, rearWrist), avgHandDir);
        rawDir = normalize(add(scale(between, 0.7), scale(avgHandDir, 0.3)), avgHandDir);
      } else {
        const midElbow = lerp3(lElbow, rElbow, 0.5);
        const avgForearm = normalize(sub(wristMid, midElbow), avgHandDir);
        rawDir = normalize(add(scale(avgForearm, 0.6), scale(avgHandDir, 0.4)), avgHandDir);
      }

      // Position handle directly at the hands with user-tunable offset
      rawGrip = add(wristMid, scale(rawDir, handleOffset));
    } else {
      activeGrip = 'one_hand';
      const dominant = this.opts.dominantHand ?? 'right';
      const rBias = dominant === 'right' ? 0.12 : 0;
      const lBias = dominant === 'left' ? 0.12 : 0;

      const rScore = rVis >= minVis ? rVis + Math.max(-0.5, rWrist.y) * 0.25 + rBias : -99;
      const lScore = lVis >= minVis ? lVis + Math.max(-0.5, lWrist.y) * 0.25 + lBias : -99;
      const useRight = rScore >= lScore && vis(re) >= 0.15;

      if (useRight) {
        confidence = rVis;
        rawDir = getHandPointDir(rElbow, rWrist, POSE_IDX.RIGHT_PINKY, POSE_IDX.RIGHT_INDEX);
        rawGrip = add(rWrist, scale(rawDir, handleOffset * 0.5));
      } else {
        confidence = lVis;
        rawDir = getHandPointDir(lElbow, lWrist, POSE_IDX.LEFT_PINKY, POSE_IDX.LEFT_INDEX);
        rawGrip = add(lWrist, scale(rawDir, handleOffset * 0.5));
      }
      if (vis(le) < 0.15 && vis(re) < 0.15) {
        rawDir = this.lastDir;
      }
    }

    this.lastDir = rawDir;

    // Evaluate clutch rule
    let clutched: boolean;
    switch (rule) {
      case 'hands_together':
        clutched = handsTogether;
        break;
      case 'closed_fists':
        clutched = fistsEngaged;
        break;
      case 'together_or_fists':
        clutched = handsTogether || fistsEngaged;
        break;
      case 'together_and_fists':
        clutched = handsTogether && fistsEngaged;
        break;
      case 'always':
      default:
        clutched = true;
        break;
    }

    const meta = {
      handsDetectedCount,
      leftHandDetected,
      rightHandDetected,
      handsDistanceRatio,
      handsTogether,
      fistsEngaged,
      torsoTwist,
      confidence,
    };

    if (!clutched) {
      this.wasClutched = false;
      this.resetVelocityHistory();
      return this.buildLockedFrame(rawGrip, rawDir, activeGrip, meta);
    }

    // Anti-teleport guard: when transitioning unlocked -> clutched, reset filters &
    // velocity history so jumping from the frozen spot to the hands never triggers a hit.
    if (!this.wasClutched) {
      this.resetVelocityHistory();
    }
    this.wasClutched = true;

    const rawTip = add(rawGrip, scale(rawDir, this.opts.stickLength));
    const tSec = timestampMs / 1000;
    const gripPos = this.gripFilter.filter(rawGrip.x, rawGrip.y, rawGrip.z, tSec);
    const smoothedTip = this.tipFilter.filter(rawTip.x, rawTip.y, rawTip.z, tSec);

    // Re-enforce exact stick length after independent filtering
    const dir = normalize(sub(smoothedTip, gripPos), rawDir);
    const tipPos = add(gripPos, scale(dir, this.opts.stickLength));

    let tipVelocity: Vec3 = { x: 0, y: 0, z: 0 };
    let tipSpeed = 0;

    if (this.prevTipPos && this.prevTimestampMs !== null) {
      const dtSec = Math.max(0.008, Math.min(0.15, (timestampMs - this.prevTimestampMs) / 1000));
      tipVelocity = scale(sub(tipPos, this.prevTipPos), 1 / dtSec);
      tipSpeed = len(tipVelocity);
    }

    this._sweptPrevTip = this.prevTipPos;
    this._sweptPrevMid = this.prevMidPos;
    this.prevTipPos = tipPos;
    this.prevMidPos = lerp3(gripPos, tipPos, 0.65);
    this.prevTimestampMs = timestampMs;

    // Remember pose for 'freeze' mode when released
    this.frozenPose = { gripPos, tipPos, dir, activeGrip };

    return {
      visible: true,
      clutched: true,
      activeGrip,
      gripPos,
      tipPos,
      dir,
      tipVelocity,
      tipSpeed,
      ...meta,
    };
  }

  /**
   * Checks continuous swept segment-sphere collision between the virtual stick
   * and the live 3D piñata center. Requires the stick to be actively clutched.
   */
  checkCollision(
    frame: VirtualStickFrame,
    pinataPos: Vec3,
    timestampMs: number,
  ): StickHitEvent | null {
    if (!frame.visible || !frame.clutched) return null;
    if (timestampMs - this.lastHitAt < this.opts.cooldownMs) return null;
    if (frame.tipSpeed < this.opts.minSwingSpeed) return null;

    const zWeight = 0.45;
    const midPos = lerp3(frame.gripPos, frame.tipPos, 0.65);

    // 1. Current stick segment [grip, tip]
    let best = distancePointToSegment3D(pinataPos, frame.gripPos, frame.tipPos, zWeight);

    // 2. Swept tip trajectory [prevTip, tip] to prevent fast-swing tunneling
    if (this._sweptPrevTip) {
      const tipSweep = distancePointToSegment3D(pinataPos, this._sweptPrevTip, frame.tipPos, zWeight);
      if (tipSweep.dist < best.dist) best = tipSweep;
    }

    // 3. Swept mid-stick trajectory [prevMid, mid]
    if (this._sweptPrevMid) {
      const midSweep = distancePointToSegment3D(pinataPos, this._sweptPrevMid, midPos, zWeight);
      if (midSweep.dist < best.dist) best = midSweep;
    }

    if (best.dist > this.opts.hitRadius) return null;

    this.lastHitAt = timestampMs;

    const rawPower =
      (frame.tipSpeed - this.opts.minSwingSpeed) /
      Math.max(0.5, this.opts.maxSwingSpeed - this.opts.minSwingSpeed);
    const power = clamp(rawPower + frame.torsoTwist * 0.12, 0.3, 1.0);

    const v2Len = Math.hypot(frame.tipVelocity.x, frame.tipVelocity.y);
    let dirX: number;
    let dirY: number;
    if (v2Len > 0.1) {
      dirX = frame.tipVelocity.x / v2Len;
      dirY = frame.tipVelocity.y / v2Len;
    } else {
      const d2Len = Math.hypot(frame.dir.x, frame.dir.y) || 1;
      dirX = frame.dir.x / d2Len;
      dirY = frame.dir.y / d2Len;
    }

    const sweetSpot = best.dist <= this.opts.hitRadius * 0.48 && power >= 0.7;

    return {
      hit: true,
      sweetSpot,
      power: Number(power.toFixed(3)),
      dirX: Number(dirX.toFixed(3)),
      dirY: Number(dirY.toFixed(3)),
      tipSpeed: Number(frame.tipSpeed.toFixed(2)),
      impactPoint: best.closest,
      distanceToCenter: Number(best.dist.toFixed(3)),
    };
  }
}
