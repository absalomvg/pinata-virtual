import type { GripMode } from './stickKinematics';

export type StickActivationRule =
  | 'hands_together'
  | 'closed_fists'
  | 'together_or_fists'
  | 'together_and_fists'
  | 'always';

export type UnclutchedBehavior = 'freeze' | 'hide';
export type SmoothingPreset = 'steady' | 'balanced' | 'snappy';
export type PreferredLabView = 'ar_mirror' | 'skeleton_only' | 'pip' | 'stick_only';

export interface WebcamCalibrationProfile {
  version: 1;
  activationRule: StickActivationRule;
  unclutchedBehavior: UnclutchedBehavior;
  gripMode: GripMode;
  /** Max wrist distance / shoulder width ratio to consider hands together */
  handsTogetherRatio: number;
  /** Max avg tip-to-wrist / mcp-to-wrist ratio to consider a fist closed */
  fistCurlThreshold: number;
  /** Length of the 3D virtual stick in scene units */
  stickLength: number;
  /** Offset along stick direction from hand anchor (-0.5..0.5) */
  handleOffset: number;
  /** Minimum tip speed (scene units/s) to register a valid hit */
  minSwingSpeed: number;
  /** Effective sphere radius around the piñata center for swept collision */
  hitRadius: number;
  smoothingPreset: SmoothingPreset;
  showBodySkeleton: boolean;
  preferredView: PreferredLabView;
  updatedAt: number;
}

export const CALIBRATION_STORAGE_KEY = 'pinata_webcam_calibration_v1';

export const DEFAULT_CALIBRATION_PROFILE: WebcamCalibrationProfile = {
  version: 1,
  activationRule: 'together_or_fists',
  unclutchedBehavior: 'freeze',
  gripMode: 'auto',
  handsTogetherRatio: 0.62,
  fistCurlThreshold: 1.22,
  stickLength: 2.0,
  handleOffset: -0.2,
  minSwingSpeed: 3.6,
  hitRadius: 1.02,
  smoothingPreset: 'balanced',
  showBodySkeleton: true,
  preferredView: 'ar_mirror',
  updatedAt: 0,
};

export interface CalibrationPreset {
  id: 'default' | 'close' | 'far_hands_only';
  label: string;
  description: string;
  patch: Partial<WebcamCalibrationProfile>;
}

export const CALIBRATION_PRESETS: CalibrationPreset[] = [
  {
    id: 'close',
    label: 'Cerca ~1.2m',
    description: 'Ideal con cámara de laptop; usa puños y manos juntas.',
    patch: {
      activationRule: 'together_or_fists',
      handsTogetherRatio: 0.68,
      fistCurlThreshold: 1.26,
      stickLength: 1.8,
      minSwingSpeed: 3.2,
      smoothingPreset: 'balanced',
    },
  },
  {
    id: 'default',
    label: 'Estándar ~1.8m',
    description: 'Equilibrio para cuerpo completo frente al iPhone o laptop.',
    patch: {
      activationRule: 'together_or_fists',
      handsTogetherRatio: 0.62,
      fistCurlThreshold: 1.22,
      stickLength: 2.0,
      minSwingSpeed: 3.6,
      smoothingPreset: 'balanced',
    },
  },
  {
    id: 'far_hands_only',
    label: 'Sala ~2.5m',
    description: 'Solo manos juntas (más rápido, sin detector de dedos).',
    patch: {
      activationRule: 'hands_together',
      handsTogetherRatio: 0.72,
      stickLength: 2.2,
      minSwingSpeed: 3.8,
      smoothingPreset: 'snappy',
    },
  },
];

const VALID_RULES = new Set<StickActivationRule>([
  'hands_together',
  'closed_fists',
  'together_or_fists',
  'together_and_fists',
  'always',
]);

const VALID_UNCLUTCHED = new Set<UnclutchedBehavior>(['freeze', 'hide']);
const VALID_GRIPS = new Set<GripMode>(['auto', 'two_hands', 'one_hand']);
const VALID_SMOOTHING = new Set<SmoothingPreset>(['steady', 'balanced', 'snappy']);
const VALID_VIEWS = new Set<PreferredLabView>([
  'ar_mirror',
  'skeleton_only',
  'pip',
  'stick_only',
]);

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function ruleNeedsHandLandmarker(rule: StickActivationRule): boolean {
  return (
    rule === 'closed_fists' ||
    rule === 'together_or_fists' ||
    rule === 'together_and_fists'
  );
}

export function getSmoothingParams(preset: SmoothingPreset): {
  minCutoff: number;
  beta: number;
  dCutoff: number;
} {
  if (preset === 'steady') {
    return { minCutoff: 1.1, beta: 0.03, dCutoff: 1.0 };
  }
  if (preset === 'snappy') {
    return { minCutoff: 2.6, beta: 0.09, dCutoff: 1.0 };
  }
  return { minCutoff: 1.8, beta: 0.055, dCutoff: 1.0 };
}

export function sanitizeCalibrationProfile(raw: unknown): WebcamCalibrationProfile {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_CALIBRATION_PROFILE;

  return {
    version: 1,
    activationRule: VALID_RULES.has(src.activationRule as StickActivationRule)
      ? (src.activationRule as StickActivationRule)
      : d.activationRule,
    unclutchedBehavior: VALID_UNCLUTCHED.has(src.unclutchedBehavior as UnclutchedBehavior)
      ? (src.unclutchedBehavior as UnclutchedBehavior)
      : d.unclutchedBehavior,
    gripMode: VALID_GRIPS.has(src.gripMode as GripMode)
      ? (src.gripMode as GripMode)
      : d.gripMode,
    handsTogetherRatio: clampNumber(src.handsTogetherRatio, d.handsTogetherRatio, 0.25, 1.25),
    fistCurlThreshold: clampNumber(src.fistCurlThreshold, d.fistCurlThreshold, 0.85, 1.65),
    stickLength: clampNumber(src.stickLength, d.stickLength, 1.2, 2.8),
    handleOffset: clampNumber(src.handleOffset, d.handleOffset, -0.5, 0.5),
    minSwingSpeed: clampNumber(src.minSwingSpeed, d.minSwingSpeed, 2.0, 7.0),
    hitRadius: clampNumber(src.hitRadius, d.hitRadius, 0.7, 1.4),
    smoothingPreset: VALID_SMOOTHING.has(src.smoothingPreset as SmoothingPreset)
      ? (src.smoothingPreset as SmoothingPreset)
      : d.smoothingPreset,
    showBodySkeleton:
      typeof src.showBodySkeleton === 'boolean' ? src.showBodySkeleton : d.showBodySkeleton,
    preferredView: VALID_VIEWS.has(src.preferredView as PreferredLabView)
      ? (src.preferredView as PreferredLabView)
      : d.preferredView,
    updatedAt: typeof src.updatedAt === 'number' && Number.isFinite(src.updatedAt) ? src.updatedAt : 0,
  };
}

export function loadWebcamCalibration(): WebcamCalibrationProfile {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_CALIBRATION_PROFILE };
  }
  try {
    const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CALIBRATION_PROFILE };
    return sanitizeCalibrationProfile(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CALIBRATION_PROFILE };
  }
}

export function saveWebcamCalibration(
  profile: WebcamCalibrationProfile,
): WebcamCalibrationProfile {
  const clean = sanitizeCalibrationProfile({
    ...profile,
    version: 1,
    updatedAt: Date.now(),
  });
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function resetWebcamCalibration(): WebcamCalibrationProfile {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(CALIBRATION_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return { ...DEFAULT_CALIBRATION_PROFILE };
}
