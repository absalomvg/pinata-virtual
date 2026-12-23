import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  CALIBRATION_STORAGE_KEY,
  DEFAULT_CALIBRATION_PROFILE,
  loadWebcamCalibration,
  resetWebcamCalibration,
  ruleNeedsHandLandmarker,
  sanitizeCalibrationProfile,
  saveWebcamCalibration,
} from './webcamCalibration';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
  };
}

describe('webcamCalibration', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('reports accurately which activation rules require HandLandmarker', () => {
    expect(ruleNeedsHandLandmarker('hands_together')).toBe(false);
    expect(ruleNeedsHandLandmarker('always')).toBe(false);
    expect(ruleNeedsHandLandmarker('closed_fists')).toBe(true);
    expect(ruleNeedsHandLandmarker('together_or_fists')).toBe(true);
    expect(ruleNeedsHandLandmarker('together_and_fists')).toBe(true);
  });

  it('clamps out-of-range fields and falls back on invalid values', () => {
    const clean = sanitizeCalibrationProfile({
      activationRule: 'invalid_rule',
      stickLength: 99,
      handsTogetherRatio: -2,
      minSwingSpeed: 0.1,
      fistCurlThreshold: 'NaN',
    });
    expect(clean.activationRule).toBe(DEFAULT_CALIBRATION_PROFILE.activationRule);
    expect(clean.stickLength).toBe(2.8);
    expect(clean.handsTogetherRatio).toBe(0.25);
    expect(clean.minSwingSpeed).toBe(2.0);
    expect(clean.fistCurlThreshold).toBe(DEFAULT_CALIBRATION_PROFILE.fistCurlThreshold);
  });

  it('saves, loads, and resets calibration profiles in localStorage', () => {
    const saved = saveWebcamCalibration({
      ...DEFAULT_CALIBRATION_PROFILE,
      activationRule: 'hands_together',
      stickLength: 2.3,
      unclutchedBehavior: 'hide',
    });
    expect(saved.updatedAt).toBeGreaterThan(0);
    expect(localStorage.getItem(CALIBRATION_STORAGE_KEY)).not.toBeNull();

    const loaded = loadWebcamCalibration();
    expect(loaded.activationRule).toBe('hands_together');
    expect(loaded.stickLength).toBe(2.3);
    expect(loaded.unclutchedBehavior).toBe('hide');

    const reset = resetWebcamCalibration();
    expect(reset.activationRule).toBe(DEFAULT_CALIBRATION_PROFILE.activationRule);
    expect(localStorage.getItem(CALIBRATION_STORAGE_KEY)).toBeNull();
  });
});
