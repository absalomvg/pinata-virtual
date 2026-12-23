import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROJECTION_CONFIG,
  POSE_IDX,
  StickKinematicsEngine,
  projectLandmarkToPlane,
  type PoseLandmark2D,
} from './stickKinematics';

function makeBasePose(): PoseLandmark2D[] {
  const lms: PoseLandmark2D[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }));
  // Shoulders
  lms[POSE_IDX.LEFT_SHOULDER] = { x: 0.58, y: 0.42, z: 0, visibility: 0.98 };
  lms[POSE_IDX.RIGHT_SHOULDER] = { x: 0.42, y: 0.42, z: 0, visibility: 0.98 };
  // Elbows
  lms[POSE_IDX.LEFT_ELBOW] = { x: 0.60, y: 0.56, z: 0, visibility: 0.95 };
  lms[POSE_IDX.RIGHT_ELBOW] = { x: 0.40, y: 0.56, z: 0, visibility: 0.95 };
  // Wrists close together in center (two-hand grip)
  lms[POSE_IDX.LEFT_WRIST] = { x: 0.51, y: 0.54, z: 0, visibility: 0.95 };
  lms[POSE_IDX.RIGHT_WRIST] = { x: 0.49, y: 0.50, z: 0, visibility: 0.95 };
  // Fingers slightly above wrists
  lms[POSE_IDX.LEFT_PINKY] = { x: 0.52, y: 0.48, z: 0, visibility: 0.9 };
  lms[POSE_IDX.LEFT_INDEX] = { x: 0.50, y: 0.47, z: 0, visibility: 0.9 };
  lms[POSE_IDX.RIGHT_PINKY] = { x: 0.50, y: 0.44, z: 0, visibility: 0.9 };
  lms[POSE_IDX.RIGHT_INDEX] = { x: 0.48, y: 0.43, z: 0, visibility: 0.9 };
  return lms;
}

describe('projectLandmarkToPlane', () => {
  it('mirrors horizontally so webcam left maps to positive world X', () => {
    const rightOnScreen = projectLandmarkToPlane(
      { x: 0.2, y: 0.5, z: 0 },
      0,
      { ...DEFAULT_PROJECTION_CONFIG, coverCrop: false },
    );
    const leftOnScreen = projectLandmarkToPlane(
      { x: 0.8, y: 0.5, z: 0 },
      0,
      { ...DEFAULT_PROJECTION_CONFIG, coverCrop: false },
    );

    expect(rightOnScreen.x).toBeGreaterThan(0);
    expect(leftOnScreen.x).toBeLessThan(0);
    expect(rightOnScreen.x).toBeCloseTo(-leftOnScreen.x, 4);
  });

  it('handles cover-crop scaling for both wider and taller videos', () => {
    const lm = { x: 0.25, y: 0.25, z: 0 };
    const noCrop = projectLandmarkToPlane(lm, 0, {
      ...DEFAULT_PROJECTION_CONFIG,
      viewAspect: 16 / 9,
      videoAspect: 4 / 3,
      coverCrop: false,
    });
    const tallCrop = projectLandmarkToPlane(lm, 0, {
      ...DEFAULT_PROJECTION_CONFIG,
      viewAspect: 16 / 9,
      videoAspect: 4 / 3,
      coverCrop: true,
    });
    const wideCrop = projectLandmarkToPlane(lm, 0, {
      ...DEFAULT_PROJECTION_CONFIG,
      viewAspect: 1,
      videoAspect: 16 / 9,
      coverCrop: true,
    });
    const wideNoCrop = projectLandmarkToPlane(lm, 0, {
      ...DEFAULT_PROJECTION_CONFIG,
      viewAspect: 1,
      videoAspect: 16 / 9,
      coverCrop: false,
    });

    // When video is narrower than view, Y stretches outside NDC
    expect(Math.abs(tallCrop.y - DEFAULT_PROJECTION_CONFIG.lookAtY)).toBeGreaterThan(
      Math.abs(noCrop.y - DEFAULT_PROJECTION_CONFIG.lookAtY),
    );
    // When video is wider than view, X stretches outward
    expect(Math.abs(wideCrop.x)).toBeGreaterThan(Math.abs(wideNoCrop.x));
  });
});

describe('StickKinematicsEngine', () => {
  it('selects two-hand grip when wrists are close and one-hand grip when spread apart', () => {
    const engine = new StickKinematicsEngine({ gripMode: 'auto' });

    const twoHandPose = makeBasePose();
    const f1 = engine.update(twoHandPose, null, DEFAULT_PROJECTION_CONFIG, 100);
    expect(f1.visible).toBe(true);
    expect(f1.activeGrip).toBe('two_hands');

    const oneHandPose = makeBasePose();
    oneHandPose[POSE_IDX.LEFT_WRIST] = { x: 0.85, y: 0.65, z: 0, visibility: 0.95 };
    oneHandPose[POSE_IDX.RIGHT_WRIST] = { x: 0.25, y: 0.42, z: 0, visibility: 0.95 };
    const f2 = engine.update(oneHandPose, null, DEFAULT_PROJECTION_CONFIG, 133);
    expect(f2.visible).toBe(true);
    expect(f2.activeGrip).toBe('one_hand');
  });

  it('ignores slow touches near the piñata below minSwingSpeed', () => {
    const engine = new StickKinematicsEngine({
      minSwingSpeed: 3.6,
      hitRadius: 1.0,
      cooldownMs: 400,
    });

    const pose = makeBasePose();
    const f1 = engine.update(pose, null, DEFAULT_PROJECTION_CONFIG, 0);
    // Move slightly over 33ms
    pose[POSE_IDX.LEFT_WRIST].x += 0.005;
    pose[POSE_IDX.RIGHT_WRIST].x += 0.005;
    const f2 = engine.update(pose, null, DEFAULT_PROJECTION_CONFIG, 33);

    expect(f1.visible).toBe(true);
    const hit = engine.checkCollision(f2, f2.tipPos, 33);
    expect(hit).toBeNull();
  });

  it('detects fast swept swing collisions and respects anti-bounce cooldown', () => {
    const engine = new StickKinematicsEngine({
      stickLength: 2.0,
      minSwingSpeed: 3.0,
      maxSwingSpeed: 11.0,
      hitRadius: 0.95,
      cooldownMs: 400,
    });

    const startPose = makeBasePose();
    startPose[POSE_IDX.LEFT_WRIST] = { x: 0.72, y: 0.56, z: 0, visibility: 0.95 };
    startPose[POSE_IDX.RIGHT_WRIST] = { x: 0.70, y: 0.50, z: 0, visibility: 0.95 };
    const f1 = engine.update(startPose, null, DEFAULT_PROJECTION_CONFIG, 100);

    // Fast swing crossing horizontally through x = 0.5 (world center ~ 0) in one frame (33ms)
    const endPose = makeBasePose();
    endPose[POSE_IDX.LEFT_WRIST] = { x: 0.28, y: 0.56, z: 0, visibility: 0.95 };
    endPose[POSE_IDX.RIGHT_WRIST] = { x: 0.26, y: 0.50, z: 0, visibility: 0.95 };
    const f2 = engine.update(endPose, null, DEFAULT_PROJECTION_CONFIG, 133);

    const midTip = {
      x: (f1.tipPos.x + f2.tipPos.x) * 0.5,
      y: (f1.tipPos.y + f2.tipPos.y) * 0.5,
      z: (f1.tipPos.z + f2.tipPos.z) * 0.5,
    };

    const hit = engine.checkCollision(f2, midTip, 133);
    expect(hit).not.toBeNull();
    expect(hit!.hit).toBe(true);
    expect(hit!.dirX).toBeGreaterThan(0.5); // Mirrored: webcam x decreasing => world +X
    expect(hit!.power).toBeGreaterThanOrEqual(0.3);
    expect(hit!.power).toBeLessThanOrEqual(1.0);

    // Immediate next frame inside cooldown should NOT double-trigger
    const secondHitEarly = engine.checkCollision(f2, midTip, 200);
    expect(secondHitEarly).toBeNull();

    // After cooldown expires, collision can trigger again
    const secondHitAfter = engine.checkCollision(f2, midTip, 600);
    expect(secondHitAfter).not.toBeNull();
  });

  it('freezes the stick when unclutched in hands_together mode and blocks hits', () => {
    const engine = new StickKinematicsEngine({
      activationRule: 'hands_together',
      unclutchedBehavior: 'freeze',
      handsTogetherRatio: 0.6,
      minSwingSpeed: 2.5,
      hitRadius: 1.2,
    });

    // Engage with wrists close together
    const closePose = makeBasePose();
    const f1 = engine.update(closePose, null, DEFAULT_PROJECTION_CONFIG, 100);
    expect(f1.clutched).toBe(true);
    expect(f1.handsTogether).toBe(true);

    // Move hands far apart -> should freeze at last clutched pose with 0 velocity
    const apartPose = makeBasePose();
    apartPose[POSE_IDX.LEFT_WRIST] = { x: 0.88, y: 0.56, z: 0, visibility: 0.95 };
    apartPose[POSE_IDX.RIGHT_WRIST] = { x: 0.12, y: 0.56, z: 0, visibility: 0.95 };
    const f2 = engine.update(apartPose, null, DEFAULT_PROJECTION_CONFIG, 133);
    expect(f2.visible).toBe(true);
    expect(f2.clutched).toBe(false);
    expect(f2.tipSpeed).toBe(0);
    expect(f2.tipPos.x).toBeCloseTo(f1.tipPos.x, 4);
    expect(engine.checkCollision(f2, f2.tipPos, 133)).toBeNull();
  });

  it('engages together_or_fists via closed fists even when hands are apart and prevents re-engage teleport hits', () => {
    const engine = new StickKinematicsEngine({
      activationRule: 'together_or_fists',
      unclutchedBehavior: 'hide',
      handsTogetherRatio: 0.55,
      minSwingSpeed: 2.5,
      hitRadius: 1.2,
    });

    const apartPose = makeBasePose();
    apartPose[POSE_IDX.LEFT_WRIST] = { x: 0.82, y: 0.55, z: 0, visibility: 0.95 };
    apartPose[POSE_IDX.RIGHT_WRIST] = { x: 0.18, y: 0.55, z: 0, visibility: 0.95 };

    // No fists -> hidden
    const unlocked = engine.update(apartPose, null, DEFAULT_PROJECTION_CONFIG, 100, {
      left: { detected: true, isFist: false, curlRatio: 1.8, wrist: null, landmarks: null },
      right: { detected: true, isFist: false, curlRatio: 1.8, wrist: null, landmarks: null },
      detectedCount: 2,
      fistsEngaged: false,
    });
    expect(unlocked.visible).toBe(false);
    expect(unlocked.clutched).toBe(false);
    expect(unlocked.handsDetectedCount).toBe(2);

    // Close both fists far from previous location -> engaged, speed MUST be 0 (anti-teleport)
    const engaged = engine.update(apartPose, null, DEFAULT_PROJECTION_CONFIG, 133, {
      left: { detected: true, isFist: true, curlRatio: 0.95, wrist: null, landmarks: null },
      right: { detected: true, isFist: true, curlRatio: 0.95, wrist: null, landmarks: null },
      detectedCount: 2,
      fistsEngaged: true,
    });
    expect(engaged.visible).toBe(true);
    expect(engaged.clutched).toBe(true);
    expect(engaged.fistsEngaged).toBe(true);
    expect(engaged.tipSpeed).toBe(0);
    expect(engine.checkCollision(engaged, engaged.tipPos, 133)).toBeNull();
  });
});
