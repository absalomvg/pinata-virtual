import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import QRCode from 'qrcode';
import type { PinataScene } from '../engine/PinataScene';
import { HandFistTracker } from './handFistDetector';
import { RemoteCameraReceiver, type RemoteRtcStatus } from './remoteCameraRtc';
import {
  DEFAULT_PROJECTION_CONFIG,
  StickKinematicsEngine,
  type StickHitEvent,
} from './stickKinematics';
import {
  ruleNeedsHandLandmarker,
  type PreferredLabView,
  type WebcamCalibrationProfile,
} from './webcamCalibration';
import { drawFullBodyOverlay, drawPoseOverlay, WebcamPoseTracker } from './webcamPoseTracker';

export type CameraInputStatus = 'idle' | 'loading' | 'active' | 'error';
export type CameraInputSource = 'local' | 'remote' | null;

export const PUBLIC_ORIGIN_STORAGE_KEY = 'pinata_webcam_public_origin';

export function isLocalhostOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (
      u.protocol !== 'https:' ||
      u.hostname === 'localhost' ||
      u.hostname === '127.0.0.1' ||
      /^192\.168\./.test(u.hostname) ||
      /^10\./.test(u.hostname)
    );
  } catch {
    return true;
  }
}

export interface StickTelemetrySnapshot {
  fps: number;
  personDetected: boolean;
  clutched: boolean;
  activeGrip: 'two_hands' | 'one_hand' | 'none';
  tipSpeed: number;
  delegate: 'GPU' | 'CPU';
  leftDetected: boolean;
  rightDetected: boolean;
  leftFist: boolean;
  rightFist: boolean;
  leftCurl: number | null;
  rightCurl: number | null;
  handsTogether: boolean;
  handsDistanceRatio: number | null;
  handsModelStatus: 'off' | 'loading' | 'ready';
}

const EMPTY_TELEMETRY: StickTelemetrySnapshot = {
  fps: 0,
  personDetected: false,
  clutched: false,
  activeGrip: 'none',
  tipSpeed: 0,
  delegate: 'GPU',
  leftDetected: false,
  rightDetected: false,
  leftFist: false,
  rightFist: false,
  leftCurl: null,
  rightCurl: null,
  handsTogether: false,
  handsDistanceRatio: null,
  handsModelStatus: 'off',
};

export interface UseWebcamStickControllerOptions {
  sceneRef: React.RefObject<PinataScene | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  skeletonCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  pipCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  profile: WebcamCalibrationProfile;
  displayMode: PreferredLabView;
  canHit: boolean;
  onDirectHit: (hit: StickHitEvent) => void;
  onBeforeStart?: () => void;
}

/**
 * Reusable webcam / WebRTC phone-camera pose tracking + 3D virtual stick
 * controller shared between HostView and future calibration flows.
 */
export function useWebcamStickController({
  sceneRef,
  videoRef,
  skeletonCanvasRef,
  pipCanvasRef,
  profile,
  displayMode,
  canHit,
  onDirectHit,
  onBeforeStart,
}: UseWebcamStickControllerOptions) {
  const trackerRef = useRef<WebcamPoseTracker | null>(null);
  const fistTrackerRef = useRef<HandFistTracker>(new HandFistTracker());
  const remoteReceiverRef = useRef<RemoteCameraReceiver | null>(null);
  const kinematicsRef = useRef<StickKinematicsEngine>(
    new StickKinematicsEngine({
      stickLength: profile.stickLength,
      gripMode: profile.gripMode,
      minSwingSpeed: profile.minSwingSpeed,
      hitRadius: profile.hitRadius,
      activationRule: profile.activationRule,
      unclutchedBehavior: profile.unclutchedBehavior,
      handsTogetherRatio: profile.handsTogetherRatio,
      handleOffset: profile.handleOffset,
      smoothingPreset: profile.smoothingPreset,
    }),
  );
  const trackingRafRef = useRef<number | null>(null);

  const [cameraStatus, setCameraStatus] = useState<CameraInputStatus>('idle');
  const [cameraSource, setCameraSource] = useState<CameraInputSource>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [remoteSessionId, setRemoteSessionId] = useState<string | null>(null);
  const [remoteStatus, setRemoteStatus] = useState<RemoteRtcStatus>('idle');
  const [remoteQrDataUrl, setRemoteQrDataUrl] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const [publicOrigin, setPublicOrigin] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    if (!isLocalhostOrigin(window.location.origin)) return window.location.origin;
    return localStorage.getItem(PUBLIC_ORIGIN_STORAGE_KEY) || window.location.origin;
  });
  const [telemetry, setTelemetry] = useState<StickTelemetrySnapshot>(EMPTY_TELEMETRY);

  // Live refs for RAF loop
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const displayModeRef = useRef(displayMode);
  displayModeRef.current = displayMode;
  const canHitRef = useRef(canHit);
  canHitRef.current = canHit;
  const onDirectHitRef = useRef(onDirectHit);
  onDirectHitRef.current = onDirectHit;
  const cameraSourceRef = useRef<CameraInputSource>(cameraSource);
  cameraSourceRef.current = cameraSource;

  const needsHands = ruleNeedsHandLandmarker(profile.activationRule);

  const normalizedPublicOrigin = useMemo(() => {
    const raw = publicOrigin.trim().replace(/\/+$/, '');
    return raw || (typeof window !== 'undefined' ? window.location.origin : '');
  }, [publicOrigin]);

  const remoteSenderUrl = useMemo(() => {
    if (!remoteSessionId || !normalizedPublicOrigin) return '';
    return `${normalizedPublicOrigin}/webcam-sender/${remoteSessionId}`;
  }, [normalizedPublicOrigin, remoteSessionId]);

  const qrNeedsHttpsWarning = isLocalhostOrigin(normalizedPublicOrigin);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isLocalhostOrigin(window.location.origin) && normalizedPublicOrigin) {
      localStorage.setItem(PUBLIC_ORIGIN_STORAGE_KEY, normalizedPublicOrigin);
    }
  }, [normalizedPublicOrigin]);

  useEffect(() => {
    if (!remoteSenderUrl) {
      setRemoteQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(remoteSenderUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#261A16', light: '#FBF7EE' },
    })
      .then((url) => {
        if (!cancelled) setRemoteQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setRemoteQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [remoteSenderUrl]);

  // Sync calibration options into kinematics engine
  useEffect(() => {
    kinematicsRef.current.updateOptions({
      gripMode: profile.gripMode,
      stickLength: profile.stickLength,
      minSwingSpeed: profile.minSwingSpeed,
      hitRadius: profile.hitRadius,
      activationRule: profile.activationRule,
      unclutchedBehavior: profile.unclutchedBehavior,
      handsTogetherRatio: profile.handsTogetherRatio,
      handleOffset: profile.handleOffset,
      smoothingPreset: profile.smoothingPreset,
    });
  }, [profile]);

  // Keep scene transparent/patio and strike zone rings cleanly synced with camera state
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (cameraStatus === 'active') {
      scene.setStrikeZonesVisible(false);
      scene.setTransparentBackground(
        displayMode === 'ar_mirror' || displayMode === 'skeleton_only',
      );
    } else {
      scene.setTransparentBackground(false);
      scene.setStrikeZonesVisible(true);
      scene.updateVirtualStick(null, profileRef.current.minSwingSpeed);
    }
  }, [cameraStatus, displayMode, sceneRef]);

  // Lazily load HandLandmarker only when active AND rule requires fists
  useEffect(() => {
    if (cameraStatus !== 'active') return;
    if (!needsHands) {
      setTelemetry((prev) => ({ ...prev, handsModelStatus: 'off' }));
      return;
    }
    const tracker = trackerRef.current;
    if (!tracker) return;
    if (tracker.isHandsReady()) {
      setTelemetry((prev) => ({ ...prev, handsModelStatus: 'ready' }));
      return;
    }
    let cancelled = false;
    setTelemetry((prev) => ({ ...prev, handsModelStatus: 'loading' }));
    tracker.ensureHands().then((ok) => {
      if (!cancelled) {
        setTelemetry((prev) => ({ ...prev, handsModelStatus: ok ? 'ready' : 'off' }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cameraStatus, needsHands]);

  // Keep skeleton canvas sized to viewport
  useEffect(() => {
    const syncSize = () => {
      const c = skeletonCanvasRef.current;
      if (!c) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
    };
    syncSize();
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, [cameraStatus, displayMode, skeletonCanvasRef]);

  const stopCamera = useCallback(() => {
    if (trackingRafRef.current !== null) {
      cancelAnimationFrame(trackingRafRef.current);
      trackingRafRef.current = null;
    }
    trackerRef.current?.stopCamera(videoRef.current);
    if (remoteReceiverRef.current) {
      remoteReceiverRef.current.dispose();
      remoteReceiverRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (skeletonCanvasRef.current) {
      const ctx = skeletonCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, skeletonCanvasRef.current.width, skeletonCanvasRef.current.height);
    }
    kinematicsRef.current.reset();
    fistTrackerRef.current.reset();
    sceneRef.current?.updateVirtualStick(null, profileRef.current.minSwingSpeed);
    sceneRef.current?.setTransparentBackground(false);
    sceneRef.current?.setStrikeZonesVisible(true);
    setCameraSource(null);
    setRemoteSessionId(null);
    setRemoteStatus('idle');
    setQrOpen(false);
    setCameraStatus('idle');
    setCameraError(null);
    setTelemetry(EMPTY_TELEMETRY);
  }, [sceneRef, skeletonCanvasRef, videoRef]);

  const startLocalCamera = useCallback(async () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    onBeforeStart?.();
    if (remoteReceiverRef.current) {
      remoteReceiverRef.current.dispose();
      remoteReceiverRef.current = null;
    }
    setRemoteSessionId(null);
    setRemoteStatus('idle');
    setQrOpen(false);
    setCameraStatus('loading');
    setCameraError(null);

    try {
      if (!trackerRef.current) {
        trackerRef.current = new WebcamPoseTracker();
      }
      const delegate = await trackerRef.current.init();
      if (ruleNeedsHandLandmarker(profileRef.current.activationRule)) {
        void trackerRef.current.ensureHands();
      }
      await trackerRef.current.startCamera(videoEl);
      kinematicsRef.current.reset();
      fistTrackerRef.current.reset();
      setCameraSource('local');
      setTelemetry((prev) => ({ ...prev, delegate }));
      setCameraStatus('active');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la cámara local o cargar MediaPipe.';
      setCameraError(msg);
      setCameraStatus('error');
    }
  }, [onBeforeStart, videoRef]);

  const startRemoteCamera = useCallback(async () => {
    onBeforeStart?.();
    if (trackingRafRef.current !== null) {
      cancelAnimationFrame(trackingRafRef.current);
      trackingRafRef.current = null;
    }
    trackerRef.current?.stopCamera(videoRef.current);
    if (remoteReceiverRef.current) {
      remoteReceiverRef.current.dispose();
      remoteReceiverRef.current = null;
    }
    setCameraError(null);
    setCameraSource(null);
    setQrOpen(true);
    setRemoteStatus('waiting');

    const receiver = new RemoteCameraReceiver({
      onStatusChange: (next) => {
        setRemoteStatus(next);
      },
      onRemoteStream: async (stream) => {
        const videoEl = videoRef.current;
        if (!videoEl) return;
        try {
          setCameraStatus('loading');
          if (!trackerRef.current) {
            trackerRef.current = new WebcamPoseTracker();
          }
          const delegate = await trackerRef.current.init();
          if (ruleNeedsHandLandmarker(profileRef.current.activationRule)) {
            void trackerRef.current.ensureHands();
          }
          videoEl.srcObject = stream;
          videoEl.playsInline = true;
          videoEl.muted = true;
          await videoEl.play();
          kinematicsRef.current.reset();
          fistTrackerRef.current.reset();
          setCameraSource('remote');
          setTelemetry((prev) => ({ ...prev, delegate }));
          setCameraStatus('active');
          setQrOpen(false);
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : 'No se pudo iniciar el tracking sobre el video del celular.';
          setCameraError(msg);
          setCameraStatus('error');
        }
      },
      onPeerDisconnected: () => {
        if (trackingRafRef.current !== null) {
          cancelAnimationFrame(trackingRafRef.current);
          trackingRafRef.current = null;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }
        kinematicsRef.current.reset();
        fistTrackerRef.current.reset();
        sceneRef.current?.updateVirtualStick(null, profileRef.current.minSwingSpeed);
        sceneRef.current?.setTransparentBackground(false);
        sceneRef.current?.setStrikeZonesVisible(true);
        if (cameraSourceRef.current === 'remote') {
          setCameraStatus('idle');
          setCameraSource(null);
          setTelemetry(EMPTY_TELEMETRY);
        }
      },
      onError: (msg) => {
        setCameraError(msg);
      },
    });
    remoteReceiverRef.current = receiver;

    try {
      const id = await receiver.startSession();
      setRemoteSessionId(id);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo abrir la sesión de cámara remota.';
      setCameraError(msg);
      setRemoteStatus('error');
    }
  }, [onBeforeStart, sceneRef, videoRef]);

  const handleCopySenderLink = useCallback(async () => {
    if (!remoteSenderUrl) return;
    try {
      await navigator.clipboard.writeText(remoteSenderUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }, [remoteSenderUrl]);

  // Continuous MediaPipe tracking loop
  useEffect(() => {
    if (cameraStatus !== 'active') return;

    let cancelled = false;
    let framesInWindow = 0;
    let windowStart = performance.now();
    let lastUiUpdate = 0;
    let currentFps = 0;

    const tick = () => {
      if (cancelled) return;
      trackingRafRef.current = requestAnimationFrame(tick);

      const videoEl = videoRef.current;
      const tracker = trackerRef.current;
      const scene = sceneRef.current;
      if (!videoEl || !tracker || !scene) return;

      const curProfile = profileRef.current;
      const detectHands = ruleNeedsHandLandmarker(curProfile.activationRule);
      const tracked = tracker.detect(videoEl, { detectHands });
      if (!tracked) return;

      const now = performance.now();
      framesInWindow++;
      if (now - windowStart >= 600) {
        currentFps = Math.round((framesInWindow * 1000) / (now - windowStart));
        framesInWindow = 0;
        windowStart = now;
      }

      const landmarks = tracked.pose.landmarks?.[0] ?? null;
      const worldLandmarks = tracked.pose.worldLandmarks?.[0] ?? null;
      const fistState = detectHands
        ? fistTrackerRef.current.update(
            tracked.hands?.landmarks,
            tracked.hands?.handedness,
            landmarks,
            curProfile.fistCurlThreshold,
          )
        : null;

      const camInfo = scene.getCameraProjectionInfo();
      const videoAspect =
        videoEl.videoWidth > 0 && videoEl.videoHeight > 0
          ? videoEl.videoWidth / videoEl.videoHeight
          : 4 / 3;

      const curMode = displayModeRef.current;
      const coverCrop = curMode === 'ar_mirror' || curMode === 'skeleton_only';

      const frame = kinematicsRef.current.update(
        landmarks,
        worldLandmarks,
        {
          ...DEFAULT_PROJECTION_CONFIG,
          cameraFovDeg: camInfo.fovDeg,
          cameraZ: camInfo.cameraZ,
          lookAtY: camInfo.lookAtY,
          viewAspect: camInfo.aspect,
          videoAspect,
          coverCrop,
        },
        now,
        fistState,
      );

      scene.updateVirtualStick(frame.visible ? frame : null, curProfile.minSwingSpeed);

      if (canHitRef.current && frame.visible && frame.clutched) {
        const pinataPos = scene.getPinataWorldPosition();
        const hit = kinematicsRef.current.checkCollision(frame, pinataPos, now);
        if (hit) {
          scene.flashVirtualStickImpact('#E5A91A');
          onDirectHitRef.current(hit);
        }
      }

      const skelCanvas = skeletonCanvasRef.current;
      const drawFullSkel =
        curMode === 'skeleton_only' || (curMode === 'ar_mirror' && curProfile.showBodySkeleton);
      if (skelCanvas) {
        const ctx = skelCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, skelCanvas.width, skelCanvas.height);
          if (drawFullSkel && landmarks) {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            drawFullBodyOverlay(ctx, {
              landmarks,
              fistState,
              width: skelCanvas.width,
              height: skelCanvas.height,
              videoWidth: videoEl.videoWidth || 640,
              videoHeight: videoEl.videoHeight || 480,
              coverCrop: true,
              clutched: frame.clutched,
              handsTogether: frame.handsTogether,
              lineScale: dpr,
            });
          }
        }
      }

      if (curMode === 'pip' && pipCanvasRef.current) {
        const pip = pipCanvasRef.current;
        const ctx = pip.getContext('2d');
        if (ctx) {
          const pw = pip.width;
          const ph = pip.height;
          ctx.save();
          ctx.translate(pw, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(videoEl, 0, 0, pw, ph);
          ctx.restore();
          drawPoseOverlay(ctx, landmarks, pw, ph, frame.clutched, frame.handsTogether, fistState);
        }
      }

      if (now - lastUiUpdate >= 100) {
        lastUiUpdate = now;
        const handsModelStatus: StickTelemetrySnapshot['handsModelStatus'] = !detectHands
          ? 'off'
          : tracker.isHandsReady()
            ? 'ready'
            : tracker.isHandsLoading()
              ? 'loading'
              : 'off';

        setTelemetry({
          fps: currentFps,
          personDetected: Boolean(landmarks),
          clutched: frame.clutched,
          activeGrip: frame.activeGrip,
          tipSpeed: frame.tipSpeed,
          delegate: tracker.getDelegate(),
          leftDetected: frame.leftHandDetected,
          rightDetected: frame.rightHandDetected,
          leftFist: Boolean(fistState?.left.isFist),
          rightFist: Boolean(fistState?.right.isFist),
          leftCurl: fistState?.left.detected ? fistState.left.curlRatio : null,
          rightCurl: fistState?.right.detected ? fistState.right.curlRatio : null,
          handsTogether: frame.handsTogether,
          handsDistanceRatio: frame.handsDistanceRatio,
          handsModelStatus,
        });
      }
    };

    trackingRafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (trackingRafRef.current !== null) {
        cancelAnimationFrame(trackingRafRef.current);
        trackingRafRef.current = null;
      }
    };
  }, [cameraStatus, pipCanvasRef, sceneRef, skeletonCanvasRef, videoRef]);

  // Clean up camera + MediaPipe models on unmount
  useEffect(() => {
    const videoEl = videoRef.current;
    return () => {
      if (trackingRafRef.current !== null) {
        cancelAnimationFrame(trackingRafRef.current);
      }
      trackerRef.current?.dispose(videoEl);
      trackerRef.current = null;
      remoteReceiverRef.current?.dispose();
      remoteReceiverRef.current = null;
    };
  }, [videoRef]);

  return {
    cameraStatus,
    cameraSource,
    cameraError,
    qrOpen,
    setQrOpen,
    remoteSessionId,
    remoteStatus,
    remoteQrDataUrl,
    remoteSenderUrl,
    qrNeedsHttpsWarning,
    publicOrigin,
    setPublicOrigin,
    linkCopied,
    handleCopySenderLink,
    telemetry,
    startLocalCamera,
    startRemoteCamera,
    stopCamera,
  };
}
