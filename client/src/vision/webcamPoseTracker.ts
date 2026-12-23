import {
  FilesetResolver,
  HandLandmarker,
  PoseLandmarker,
  type HandLandmarkerResult,
  type NormalizedLandmark,
  type PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { TwoHandsFistState } from './handFistDetector';
import { POSE_IDX } from './stickKinematics';

// Must match the exact installed @mediapipe/tasks-vision version in client/package.json
export const MEDIAPIPE_VERSION = '1.5.0';
const WASM_CDN_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const POSE_MODEL_ASSET_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const HAND_MODEL_ASSET_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export type TrackerDelegate = 'GPU' | 'CPU';

export interface TrackingFrameResult {
  pose: PoseLandmarkerResult;
  hands: HandLandmarkerResult | null;
}

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

export class WebcamPoseTracker {
  private visionFileset: VisionFileset | null = null;
  private landmarker: PoseLandmarker | null = null;
  private handLandmarker: HandLandmarker | null = null;
  private handLoadPromise: Promise<boolean> | null = null;
  private handLoading = false;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  private lastTimestampMs = 0;
  private delegate: TrackerDelegate = 'GPU';

  getDelegate(): TrackerDelegate {
    return this.delegate;
  }

  isReady(): boolean {
    return this.landmarker !== null;
  }

  isHandsReady(): boolean {
    return this.handLandmarker !== null;
  }

  isHandsLoading(): boolean {
    return this.handLoading;
  }

  /**
   * Resets only the video frame cursor so a new <video> element re-attached to
   * the same live stream can immediately be processed while keeping detectForVideo
   * timestamps strictly monotonic.
   */
  resetVideoCursor(): void {
    this.lastVideoTime = -1;
  }

  async init(): Promise<TrackerDelegate> {
    if (this.landmarker) return this.delegate;

    if (!this.visionFileset) {
      this.visionFileset = await FilesetResolver.forVisionTasks(WASM_CDN_URL);
    }

    try {
      this.landmarker = await PoseLandmarker.createFromOptions(this.visionFileset, {
        baseOptions: {
          modelAssetPath: POSE_MODEL_ASSET_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      this.delegate = 'GPU';
    } catch {
      this.landmarker = await PoseLandmarker.createFromOptions(this.visionFileset, {
        baseOptions: {
          modelAssetPath: POSE_MODEL_ASSET_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      this.delegate = 'CPU';
    }

    return this.delegate;
  }

  /**
   * Lazily initializes HandLandmarker (21 points × 2 hands) only when the
   * active clutch rule actually requires closed-fist detection.
   */
  async ensureHands(): Promise<boolean> {
    if (this.handLandmarker) return true;
    if (this.handLoadPromise) return this.handLoadPromise;

    this.handLoading = true;
    this.handLoadPromise = (async () => {
      try {
        if (!this.visionFileset) {
          this.visionFileset = await FilesetResolver.forVisionTasks(WASM_CDN_URL);
        }
        try {
          this.handLandmarker = await HandLandmarker.createFromOptions(this.visionFileset, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_ASSET_URL,
              delegate: this.delegate,
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          this.handLandmarker = await HandLandmarker.createFromOptions(this.visionFileset, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_ASSET_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }
        return true;
      } catch {
        return false;
      } finally {
        this.handLoading = false;
        this.handLoadPromise = null;
      }
    })();

    return this.handLoadPromise;
  }

  async startCamera(videoEl: HTMLVideoElement): Promise<MediaStream> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Tu navegador no soporta acceso a la cámara web.');
    }

    this.stopCamera();

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
        facingMode: 'user',
      },
      audio: false,
    });

    this.stream = stream;
    this.lastVideoTime = -1;
    videoEl.srcObject = stream;
    videoEl.playsInline = true;
    videoEl.muted = true;
    await videoEl.play();
    return stream;
  }

  /**
   * Runs PoseLandmarker (and optionally HandLandmarker) on the latest video frame.
   * Returns null if the video has not produced a new frame yet.
   */
  detect(
    videoEl: HTMLVideoElement,
    options?: { detectHands?: boolean },
  ): TrackingFrameResult | null {
    if (!this.landmarker) return null;
    if (videoEl.readyState < 2 || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
      return null;
    }
    if (videoEl.currentTime === this.lastVideoTime) {
      return null;
    }

    this.lastVideoTime = videoEl.currentTime;
    const timestampMs = Math.max(performance.now(), this.lastTimestampMs + 1);
    this.lastTimestampMs = timestampMs;

    const pose = this.landmarker.detectForVideo(videoEl, timestampMs);
    const hands =
      options?.detectHands && this.handLandmarker
        ? this.handLandmarker.detectForVideo(videoEl, timestampMs)
        : null;

    return { pose, hands };
  }

  stopCamera(videoEl?: HTMLVideoElement | null): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    this.lastVideoTime = -1;
  }

  dispose(videoEl?: HTMLVideoElement | null): void {
    this.stopCamera(videoEl);
    if (this.handLandmarker) {
      this.handLandmarker.close();
      this.handLandmarker = null;
    }
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.visionFileset = null;
  }
}

/**
 * Maps a normalized MediaPipe landmark [0..1] into mirrored canvas pixel coords,
 * matching CSS `object-cover -scale-x-100` when `coverCrop` is true.
 */
export function mapLandmarkToCanvas(
  lm: { x: number; y: number },
  canvasW: number,
  canvasH: number,
  videoW: number,
  videoH: number,
  coverCrop: boolean,
): { x: number; y: number } {
  const u = 1 - lm.x;
  const v = lm.y;

  if (!coverCrop || canvasW <= 0 || canvasH <= 0 || videoW <= 0 || videoH <= 0) {
    return { x: u * canvasW, y: v * canvasH };
  }

  const viewAspect = canvasW / canvasH;
  const videoAspect = videoW / videoH;

  if (videoAspect > viewAspect) {
    const drawW = canvasH * videoAspect;
    const offsetX = (drawW - canvasW) * 0.5;
    return { x: u * drawW - offsetX, y: v * canvasH };
  }
  const drawH = canvasW / videoAspect;
  const offsetY = (drawH - canvasH) * 0.5;
  return { x: u * canvasW, y: v * drawH - offsetY };
}

// Full-body 33-point pose skeleton connections (face, torso, arms, hands, legs, feet)
const FULL_BODY_EDGES: Array<[number, number]> = [
  // Face
  [0, 1], [1, 2], [2, 3], [3, 7],
  [0, 4], [4, 5], [5, 6], [6, 8],
  [9, 10],
  // Torso
  [11, 12], [11, 23], [12, 24], [23, 24],
  // Left arm & hand
  [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  // Right arm & hand
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  // Left leg & foot
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  // Right leg & foot
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

// MediaPipe 21-point hand skeleton connections
const HAND_BONE_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm knuckles
];

const LEFT_SIDE_POINTS = new Set([1, 2, 3, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]);
const RIGHT_SIDE_POINTS = new Set([4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);

export interface FullBodyOverlayOptions {
  landmarks: NormalizedLandmark[] | null | undefined;
  fistState?: TwoHandsFistState | null;
  width: number;
  height: number;
  videoWidth: number;
  videoHeight: number;
  coverCrop: boolean;
  clutched: boolean;
  handsTogether: boolean;
  lineScale?: number;
}

/**
 * Renders the full 33-point body skeleton (white bones, cyan left / orange right
 * joints matching the calibration reference) plus optional 21-point hand meshes
 * and closed-fist / hands-together clutch rings.
 */
export function drawFullBodyOverlay(
  ctx: CanvasRenderingContext2D,
  opts: FullBodyOverlayOptions,
): void {
  const {
    landmarks,
    fistState,
    width,
    height,
    videoWidth,
    videoHeight,
    coverCrop,
    clutched,
    handsTogether,
    lineScale = 1,
  } = opts;

  if (!landmarks || landmarks.length < 25) return;

  const mapPt = (lm: { x: number; y: number }) =>
    mapLandmarkToCanvas(lm, width, height, videoWidth, videoHeight, coverCrop);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Subtle ink outline under white skeleton bones for high contrast on any background
  const boneWidth = 3.2 * lineScale;
  const drawEdgeSet = (stroke: string, lw: number) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    for (const [aIdx, bIdx] of FULL_BODY_EDGES) {
      const la = landmarks[aIdx];
      const lb = landmarks[bIdx];
      if (!la || !lb) continue;
      if ((la.visibility ?? 1) < 0.25 || (lb.visibility ?? 1) < 0.25) continue;
      const a = mapPt(la);
      const b = mapPt(lb);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  };

  drawEdgeSet('rgba(38, 26, 22, 0.55)', boneWidth + 2.4 * lineScale);
  drawEdgeSet('#FBF7EE', boneWidth);

  // 2. Highlight link between wrists when hands are together
  const lwLm = landmarks[POSE_IDX.LEFT_WRIST];
  const rwLm = landmarks[POSE_IDX.RIGHT_WRIST];
  if (lwLm && rwLm && (lwLm.visibility ?? 1) >= 0.3 && (rwLm.visibility ?? 1) >= 0.3) {
    const a = mapPt(lwLm);
    const b = mapPt(rwLm);
    if (handsTogether) {
      ctx.strokeStyle = '#2A7B4F';
      ctx.lineWidth = 4.5 * lineScale;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }

  // 3. Draw 33 pose dots (cyan = left, orange = right, white rim)
  for (let i = 0; i < Math.min(33, landmarks.length); i++) {
    const lm = landmarks[i];
    if (!lm || (lm.visibility ?? 1) < 0.25) continue;
    const p = mapPt(lm);
    const isWrist = i === POSE_IDX.LEFT_WRIST || i === POSE_IDX.RIGHT_WRIST;
    const isFace = i >= 1 && i <= 10;
    const radius = (isWrist ? 6.5 : isFace ? 3.2 : 4.8) * lineScale;

    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    if (isWrist && clutched) {
      ctx.fillStyle = '#2A7B4F';
    } else if (LEFT_SIDE_POINTS.has(i)) {
      ctx.fillStyle = '#22D3EE';
    } else if (RIGHT_SIDE_POINTS.has(i)) {
      ctx.fillStyle = '#F08A1A';
    } else {
      ctx.fillStyle = '#FBF7EE';
    }
    ctx.fill();
    ctx.strokeStyle = '#FBF7EE';
    ctx.lineWidth = 1.6 * lineScale;
    ctx.stroke();
  }

  // 4. Optional 21-point detailed hands from HandLandmarker + fist engagement ring
  if (fistState) {
    const handsToDraw: Array<{ state: TwoHandsFistState['left']; color: string }> = [
      { state: fistState.left, color: '#22D3EE' },
      { state: fistState.right, color: '#F08A1A' },
    ];
    for (const { state, color } of handsToDraw) {
      if (!state.detected || !state.landmarks || state.landmarks.length < 21) continue;
      const pts = state.landmarks.map(mapPt);

      ctx.strokeStyle = state.isFist ? '#2A7B4F' : color;
      ctx.lineWidth = 2.0 * lineScale;
      for (const [aIdx, bIdx] of HAND_BONE_EDGES) {
        const a = pts[aIdx];
        const b = pts[bIdx];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      for (const pt of pts) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.3 * lineScale, 0, Math.PI * 2);
        ctx.fillStyle = state.isFist ? '#2A7B4F' : color;
        ctx.fill();
      }

      if (state.isFist) {
        // Draw palm ring signifying closed fist
        const center = pts[9];
        ctx.beginPath();
        ctx.arc(center.x, center.y, 22 * lineScale, 0, Math.PI * 2);
        ctx.strokeStyle = '#2A7B4F';
        ctx.lineWidth = 3.2 * lineScale;
        ctx.stroke();
      }
    }
  }

  ctx.restore();
}

/**
 * Compact wrapper used for the PiP corner camera preview canvas.
 */
export function drawPoseOverlay(
  ctx: CanvasRenderingContext2D,
  landmarks: NormalizedLandmark[] | null | undefined,
  width: number,
  height: number,
  clutched: boolean,
  handsTogether = false,
  fistState?: TwoHandsFistState | null,
): void {
  drawFullBodyOverlay(ctx, {
    landmarks,
    fistState,
    width,
    height,
    videoWidth: width,
    videoHeight: height,
    coverCrop: false,
    clutched,
    handsTogether,
    lineScale: 0.72,
  });
}
