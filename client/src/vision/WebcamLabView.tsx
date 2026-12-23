import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { EvasionDifficulty, HitOutcome, PinataPresetId } from '../../../shared/types';
import { HostAudio } from '../engine/HostAudio';
import { PinataScene } from '../engine/PinataScene';
import { PINATA_PRESETS } from '../host/pinataPresets';
import { HandFistTracker } from './handFistDetector';
import { RemoteCameraReceiver, type RemoteRtcStatus } from './remoteCameraRtc';
import {
  DEFAULT_PROJECTION_CONFIG,
  StickKinematicsEngine,
  type GripMode,
} from './stickKinematics';
import {
  CALIBRATION_PRESETS,
  loadWebcamCalibration,
  resetWebcamCalibration,
  ruleNeedsHandLandmarker,
  saveWebcamCalibration,
  type PreferredLabView,
  type SmoothingPreset,
  type StickActivationRule,
  type UnclutchedBehavior,
  type WebcamCalibrationProfile,
} from './webcamCalibration';
import { drawFullBodyOverlay, drawPoseOverlay, WebcamPoseTracker } from './webcamPoseTracker';

type LabTab = 'calibrate' | 'pinata';
type CameraStatus = 'idle' | 'loading' | 'active' | 'error';
type CameraSource = 'local' | 'remote' | null;

const PUBLIC_ORIGIN_STORAGE_KEY = 'pinata_webcam_public_origin';

function isLocalhostOrigin(origin: string): boolean {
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

interface FloatingCallout {
  id: string;
  text: string;
  subtext: string;
  color: string;
}

interface TelemetrySnapshot {
  fps: number;
  personDetected: boolean;
  clutched: boolean;
  activeGrip: 'two_hands' | 'one_hand' | 'none';
  tipSpeed: number;
  lastPower: number | null;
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

interface WebcamLabViewProps {
  onNavigateHome: () => void;
}

const FEATURED_PRESET_IDS: PinataPresetId[] = [
  'burrito',
  'star7',
  'figma',
  'taco',
  'luchador',
  'heart',
  'dragon',
  'gemini',
  'labubu',
  'unicorn',
];

const MAX_HP = 12;

const ACTIVATION_RULE_OPTIONS: Array<{ id: StickActivationRule; label: string; hint: string }> = [
  { id: 'together_or_fists', label: 'Juntas o puños', hint: 'Activa con cualquiera de las dos.' },
  { id: 'hands_together', label: 'Manos juntas', hint: 'Más rápido; no carga modelo de dedos.' },
  { id: 'closed_fists', label: 'Puños cerrados', hint: 'Requiere cerrar los puños.' },
  { id: 'together_and_fists', label: 'Juntas y puños', hint: 'Modo estricto (ambas condiciones).' },
  { id: 'always', label: 'Libre', hint: 'Sin bloqueo del palo de piñata.' },
];

export const WebcamLabView: React.FC<WebcamLabViewProps> = ({ onNavigateHome }) => {
  const initialCal = useMemo(() => loadWebcamCalibration(), []);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<PinataScene | null>(null);
  const trackerRef = useRef<WebcamPoseTracker | null>(null);
  const fistTrackerRef = useRef<HandFistTracker>(new HandFistTracker());
  const remoteReceiverRef = useRef<RemoteCameraReceiver | null>(null);
  const kinematicsRef = useRef<StickKinematicsEngine>(
    new StickKinematicsEngine({
      stickLength: initialCal.stickLength,
      gripMode: initialCal.gripMode,
      minSwingSpeed: initialCal.minSwingSpeed,
      hitRadius: initialCal.hitRadius,
      activationRule: initialCal.activationRule,
      unclutchedBehavior: initialCal.unclutchedBehavior,
      handsTogetherRatio: initialCal.handsTogetherRatio,
      handleOffset: initialCal.handleOffset,
      smoothingPreset: initialCal.smoothingPreset,
    }),
  );
  const audioRef = useRef<HostAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new HostAudio();
  }

  // Calibration state (persisted via localStorage)
  const [profile, setProfile] = useState<WebcamCalibrationProfile>(initialCal);
  const [dirty, setDirty] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Start in Calibration Studio so the user can dial in body points & grip first
  const [labTab, setLabTab] = useState<LabTab>('calibrate');
  const [displayMode, setDisplayMode] = useState<PreferredLabView>(initialCal.preferredView);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraSource, setCameraSource] = useState<CameraSource>(null);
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
  const [controlsOpen, setControlsOpen] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [presetId, setPresetId] = useState<PinataPresetId>('burrito');
  const [evasion, setEvasion] = useState<EvasionDifficulty>('easy');

  const [hp, setHp] = useState<number>(MAX_HP);
  const [damageStage, setDamageStage] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [hitCount, setHitCount] = useState<number>(0);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    fps: 0,
    personDetected: false,
    clutched: false,
    activeGrip: 'none',
    tipSpeed: 0,
    lastPower: null,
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
  });

  // Live refs for animation/tracking loop
  const labTabRef = useRef<LabTab>(labTab);
  labTabRef.current = labTab;
  const displayModeRef = useRef<PreferredLabView>(displayMode);
  displayModeRef.current = displayMode;
  const profileRef = useRef<WebcamCalibrationProfile>(profile);
  profileRef.current = profile;
  const cameraSourceRef = useRef<CameraSource>(cameraSource);
  cameraSourceRef.current = cameraSource;
  const hpRef = useRef(hp);
  hpRef.current = hp;
  const damageStageRef = useRef<0 | 1 | 2 | 3 | 4>(damageStage);
  damageStageRef.current = damageStage;
  const lastPowerRef = useRef<number | null>(null);
  const trackingRafRef = useRef<number | null>(null);

  const needsHands = ruleNeedsHandLandmarker(profile.activationRule);
  const isVideoMirrorVisible =
    cameraStatus === 'active' &&
    (labTab === 'calibrate' ? displayMode !== 'skeleton_only' : displayMode === 'ar_mirror');
  const isSkeletonOnlyMode = displayMode === 'skeleton_only';
  const showFullSkeletonCanvas =
    cameraStatus === 'active' &&
    (labTab === 'calibrate' ||
      displayMode === 'skeleton_only' ||
      (displayMode === 'ar_mirror' && profile.showBodySkeleton));

  const updateProfile = useCallback((patch: Partial<WebcamCalibrationProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
    setDirty(true);
    setJustSaved(false);
  }, []);

  const handleSaveCalibration = useCallback(() => {
    const saved = saveWebcamCalibration({
      ...profileRef.current,
      preferredView: displayModeRef.current,
    });
    setProfile(saved);
    setDirty(false);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  }, []);

  const handleResetCalibration = useCallback(() => {
    const fresh = resetWebcamCalibration();
    setProfile(fresh);
    setDisplayMode(fresh.preferredView);
    setDirty(false);
    setJustSaved(false);
    fistTrackerRef.current.reset();
    kinematicsRef.current.reset();
  }, []);

  const handleApplyPreset = useCallback(
    (patch: Partial<WebcamCalibrationProfile>) => {
      updateProfile(patch);
      fistTrackerRef.current.reset();
    },
    [updateProfile],
  );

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

  const featuredPresets = useMemo(
    () =>
      FEATURED_PRESET_IDS.map((id) => PINATA_PRESETS.find((p) => p.id === id)).filter(
        (p): p is (typeof PINATA_PRESETS)[number] => Boolean(p),
      ),
    [],
  );

  const pushCallout = useCallback((text: string, subtext: string, color: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setCallouts((prev) => [...prev.slice(-3), { id, text, subtext, color }]);
    window.setTimeout(() => {
      setCallouts((prev) => prev.filter((item) => item.id !== id));
    }, 950);
  }, []);

  const applyHit = useCallback(
    (power: number, dirX: number, dirY: number, sweetSpot: boolean) => {
      if (damageStageRef.current >= 4) return;
      const damage = sweetSpot ? 2.2 : 1 + power * 0.7;
      const nextHp = Math.max(0, hpRef.current - damage);
      hpRef.current = nextHp;

      const ratio = 1 - nextHp / MAX_HP;
      let nextStage: 0 | 1 | 2 | 3 | 4 = 0;
      let outcome: HitOutcome = sweetSpot ? 'critical' : 'hit';
      if (nextHp <= 0) {
        nextStage = 4;
        outcome = 'break';
      } else if (ratio >= 0.72) {
        nextStage = 3;
      } else if (ratio >= 0.44) {
        nextStage = 2;
      } else if (ratio >= 0.18) {
        nextStage = 1;
      }

      damageStageRef.current = nextStage;
      setHp(nextHp);
      setDamageStage(nextStage);
      setHitCount((c) => c + 1);
      lastPowerRef.current = power;

      const accent =
        outcome === 'break' ? '#D91E63' : outcome === 'critical' ? '#E5A91A' : '#2A7B4F';

      sceneRef.current?.triggerVisualSwing(outcome, power, dirX, dirY, nextStage, accent);
      sceneRef.current?.flashVirtualStickImpact(accent);
      audioRef.current?.unlock();
      audioRef.current?.playOutcome(outcome, power);

      if (outcome === 'break') {
        audioRef.current?.startCelebrationMusic();
        pushCallout('¡SE ROMPIÓ!', '¡Dulces para todos!', '#D91E63');
      } else if (outcome === 'critical') {
        pushCallout('¡CRÍTICO!', `${Math.round(power * 100)}% fuerza`, '#E5A91A');
      } else {
        pushCallout('¡DALE!', `${Math.round(power * 100)}% fuerza`, '#2A7B4F');
      }
    },
    [pushCallout],
  );

  const resetPinata = useCallback(() => {
    audioRef.current?.stopCelebrationMusic();
    hpRef.current = MAX_HP;
    damageStageRef.current = 0;
    setHp(MAX_HP);
    setDamageStage(0);
    setHitCount(0);
    lastPowerRef.current = null;
    kinematicsRef.current.reset();
    fistTrackerRef.current.reset();
    sceneRef.current?.loadPinata(presetId, null);
    sceneRef.current?.setEvasionDifficulty(evasion);
    sceneRef.current?.setStrikeZonesVisible(false);
    sceneRef.current?.setPinataVisible(labTabRef.current === 'pinata');
  }, [evasion, presetId]);

  // Mount Three.js scene once
  useEffect(() => {
    if (!canvasHostRef.current) return;
    const scene = new PinataScene(canvasHostRef.current);
    scene.setStrikeZonesVisible(false);
    scene.setEvasionDifficulty('easy');
    scene.setEventTitle('Lab Cámara');
    scene.loadPinata('burrito', null);
    scene.setPinataVisible(labTabRef.current === 'pinata');
    scene.setTransparentBackground(
      labTabRef.current === 'calibrate' ||
        displayModeRef.current === 'ar_mirror' ||
        displayModeRef.current === 'skeleton_only',
    );
    sceneRef.current = scene;

    const audio = audioRef.current;
    return () => {
      audio?.stopCelebrationMusic();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync tab + display mode -> piñata & patio background visibility
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const inCalibrate = labTab === 'calibrate';
    scene.setPinataVisible(!inCalibrate);
    scene.setTransparentBackground(
      inCalibrate || displayMode === 'ar_mirror' || displayMode === 'skeleton_only',
    );
  }, [labTab, displayMode]);

  // Sync preset
  useEffect(() => {
    if (!sceneRef.current) return;
    audioRef.current?.stopCelebrationMusic();
    hpRef.current = MAX_HP;
    damageStageRef.current = 0;
    setHp(MAX_HP);
    setDamageStage(0);
    setHitCount(0);
    sceneRef.current.loadPinata(presetId, null);
    sceneRef.current.setEvasionDifficulty(evasion);
    sceneRef.current.setStrikeZonesVisible(false);
    sceneRef.current.setPinataVisible(labTabRef.current === 'pinata');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetId]);

  // Sync evasion difficulty
  useEffect(() => {
    sceneRef.current?.setEvasionDifficulty(evasion);
  }, [evasion]);

  // Sync calibration profile options into kinematics engine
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

  // Lazily load HandLandmarker ONLY when camera is active and rule requires fists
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

  // Sync mute
  useEffect(() => {
    audioRef.current?.setMuted(!soundEnabled);
  }, [soundEnabled]);

  // Keyboard fallback (Space) when testing in Piñata 3D tab
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        if (labTabRef.current !== 'pinata') return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        const dirX = Math.random() > 0.5 ? 0.9 : -0.9;
        applyHit(0.78, dirX, 0.15, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyHit]);

  // Keep skeleton overlay canvas crisp and matched to viewport size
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
  }, [showFullSkeletonCanvas]);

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
    kinematicsRef.current.reset();
    fistTrackerRef.current.reset();
    sceneRef.current?.updateVirtualStick(null, profileRef.current.minSwingSpeed);
    setCameraSource(null);
    setRemoteSessionId(null);
    setRemoteStatus('idle');
    setQrOpen(false);
    setCameraStatus('idle');
    setTelemetry((prev) => ({
      ...prev,
      fps: 0,
      personDetected: false,
      clutched: false,
      activeGrip: 'none',
      tipSpeed: 0,
      leftDetected: false,
      rightDetected: false,
      leftFist: false,
      rightFist: false,
      leftCurl: null,
      rightCurl: null,
      handsTogether: false,
      handsDistanceRatio: null,
      handsModelStatus: 'off',
    }));
  }, []);

  const startCamera = useCallback(async () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (remoteReceiverRef.current) {
      remoteReceiverRef.current.dispose();
      remoteReceiverRef.current = null;
    }
    setRemoteSessionId(null);
    setRemoteStatus('idle');
    setQrOpen(false);

    audioRef.current?.unlock();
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
          : 'No se pudo iniciar la cámara o cargar el modelo de MediaPipe.';
      setCameraError(msg);
      setCameraStatus('error');
    }
  }, []);

  const startRemoteCamera = useCallback(async () => {
    audioRef.current?.unlock();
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
        if (cameraSourceRef.current === 'remote') {
          setCameraStatus('idle');
          setCameraSource(null);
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
  }, []);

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

  // Continuous MediaPipe tracking loop while camera is active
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

      const curTab = labTabRef.current;
      const curMode = displayModeRef.current;
      const coverCrop =
        curTab === 'calibrate' || curMode === 'ar_mirror' || curMode === 'skeleton_only';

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

      // Direct physical collision only in Piñata 3D tab when stick is actively clutched
      if (
        curTab === 'pinata' &&
        frame.visible &&
        frame.clutched &&
        damageStageRef.current < 4
      ) {
        const pinataPos = scene.getPinataWorldPosition();
        const hit = kinematicsRef.current.checkCollision(frame, pinataPos, now);
        if (hit) {
          applyHit(hit.power, hit.dirX, hit.dirY, hit.sweetSpot);
        }
      }

      // Draw fullscreen 33-pt body skeleton (+ 21-pt hand meshes when active)
      const skelCanvas = skeletonCanvasRef.current;
      const drawFullSkel =
        curTab === 'calibrate' ||
        curMode === 'skeleton_only' ||
        (curMode === 'ar_mirror' && curProfile.showBodySkeleton);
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

      // Draw PiP camera preview with mirrored skeleton overlay (Piñata tab only)
      if (curTab === 'pinata' && curMode === 'pip' && pipCanvasRef.current) {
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
        const handsModelStatus: TelemetrySnapshot['handsModelStatus'] = !detectHands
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
          lastPower: lastPowerRef.current,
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
  }, [applyHit, cameraStatus]);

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
  }, []);

  const speedPct = Math.min(100, (telemetry.tipSpeed / 11.5) * 100);
  const speedThresholdPct = Math.min(100, (profile.minSwingSpeed / 11.5) * 100);
  const speedReady = telemetry.clutched && telemetry.tipSpeed >= profile.minSwingSpeed;
  const hpPct = Math.max(0, Math.min(100, (hp / MAX_HP) * 100));
  const distPct =
    telemetry.handsDistanceRatio !== null
      ? Math.min(100, (telemetry.handsDistanceRatio / 1.4) * 100)
      : 0;
  const distThresholdPct = Math.min(100, (profile.handsTogetherRatio / 1.4) * 100);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#1C1412] text-[#261A16] select-none">
      {/* Subtle reference grid behind "Solo Puntos" mode */}
      {(isSkeletonOnlyMode || labTab === 'calibrate') && !isVideoMirrorVisible && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundColor: '#1C1412',
            backgroundImage:
              'linear-gradient(to right, rgba(251,247,238,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(251,247,238,0.06) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      )}

      {/* Persistent <video> element so switching tabs/views never interrupts MediaPipe or WebRTC */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={
          isVideoMirrorVisible
            ? 'absolute inset-0 h-full w-full object-cover -scale-x-100 opacity-100'
            : 'pointer-events-none fixed left-0 top-0 h-px w-px opacity-0'
        }
      />

      {/* Gentle scrim in mirror modes so skeleton & 3D stick read crisply */}
      {isVideoMirrorVisible && (
        <div
          className={`pointer-events-none absolute inset-0 ${
            labTab === 'calibrate' ? 'bg-[#1C1412]/16' : 'bg-[#1C1412]/28'
          }`}
        />
      )}

      {/* Fullscreen Three.js 3D stage (stick only in Calibración, stick + piñata in Piñata 3D) */}
      <div ref={canvasHostRef} className="pointer-events-none absolute inset-0 h-full w-full z-10" />

      {/* Full-body 33-pt skeleton + 21-pt hands overlay canvas aligned 1:1 with mirror */}
      <canvas
        ref={skeletonCanvasRef}
        className={`pointer-events-none absolute inset-0 h-full w-full z-10 ${
          showFullSkeletonCanvas ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Top HUD Bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onNavigateHome();
            }}
            className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Inicio
          </button>

          {/* Main Tab Switcher: Calibración vs Piñata 3D */}
          <div className="inline-flex rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] p-0.5 shadow-[3px_3px_0_#261A16]">
            <button
              type="button"
              onClick={() => setLabTab('calibrate')}
              className={`rounded-[3px] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider transition ${
                labTab === 'calibrate'
                  ? 'bg-[#E5A91A] text-[#261A16]'
                  : 'text-[#261A16] hover:bg-[#EFE4CC]'
              }`}
            >
              1. Calibración
            </button>
            <button
              type="button"
              onClick={() => setLabTab('pinata')}
              className={`rounded-[3px] px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider transition ${
                labTab === 'pinata'
                  ? 'bg-[#C82829] text-[#FBF7EE]'
                  : 'text-[#261A16] hover:bg-[#EFE4CC]'
              }`}
            >
              2. Piñata 3D
            </button>
          </div>

          <button
            type="button"
            onClick={cameraStatus === 'active' ? stopCamera : startCamera}
            disabled={cameraStatus === 'loading'}
            className={`loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE] disabled:opacity-60 ${
              cameraStatus === 'active' ? 'bg-[#C82829]' : 'bg-[#2A7B4F]'
            }`}
          >
            {cameraStatus === 'active' ? (
              <>
                <CameraOff className="h-3.5 w-3.5" />
                Detener
              </>
            ) : cameraStatus === 'loading' ? (
              <>
                <Camera className="h-3.5 w-3.5 animate-pulse" />
                Cargando...
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" />
                Cámara local
              </>
            )}
          </button>

          <button
            type="button"
            onClick={startRemoteCamera}
            className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#1E6FA8] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
          >
            <Smartphone className="h-3.5 w-3.5" />
            {cameraSource === 'remote' && cameraStatus === 'active'
              ? 'Celular activo'
              : 'Cámara celular (QR)'}
          </button>
        </div>

        {/* View Selector + utility buttons */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] p-0.5 shadow-[3px_3px_0_#261A16]">
            {labTab === 'calibrate'
              ? (
                  [
                    { id: 'ar_mirror', label: 'Espejo + Puntos' },
                    { id: 'skeleton_only', label: 'Solo Puntos' },
                  ] as Array<{ id: PreferredLabView; label: string }>
                ).map((opt) => {
                  const active =
                    opt.id === 'skeleton_only'
                      ? displayMode === 'skeleton_only'
                      : displayMode !== 'skeleton_only';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDisplayMode(opt.id)}
                      className={`inline-flex items-center gap-1 rounded-[3px] px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider transition ${
                        active
                          ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                          : 'text-[#261A16] hover:bg-[#EFE4CC]'
                      }`}
                    >
                      {opt.id === 'skeleton_only' ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      {opt.label}
                    </button>
                  );
                })
              : (
                  [
                    { id: 'ar_mirror', label: 'Espejo AR' },
                    { id: 'skeleton_only', label: 'Solo Puntos' },
                    { id: 'pip', label: 'PiP' },
                    { id: 'stick_only', label: 'Solo Palo de piñata' },
                  ] as Array<{ id: PreferredLabView; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDisplayMode(opt.id)}
                    className={`rounded-[3px] px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider transition ${
                      displayMode === opt.id
                        ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                        : 'text-[#261A16] hover:bg-[#EFE4CC]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
          </div>

          {labTab === 'pinata' && (
            <>
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label="Alternar sonido"
                className="loteria-btn inline-flex h-9 w-9 items-center justify-center rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] text-[#261A16]"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={resetPinata}
                className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Nueva
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setControlsOpen((v) => !v)}
            className={`loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-3 py-2 text-xs font-extrabold uppercase tracking-wider ${
              controlsOpen ? 'bg-[#C82829] text-[#FBF7EE]' : 'bg-[#FBF7EE] text-[#261A16]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Ajustes
            {dirty && <span className="h-2 w-2 rounded-full bg-[#E5A91A]" />}
          </button>
        </div>
      </div>

      {/* Live Two-Hand & Clutch Status Strip (bottom-left) */}
      {cameraStatus === 'active' && (
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100%-330px)]">
          <div
            className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-3 py-1.5 font-mono text-xs font-bold uppercase shadow-[3px_3px_0_#261A16] ${
              telemetry.clutched
                ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                : 'bg-[#FBF7EE] text-[#665249]'
            }`}
          >
            {telemetry.clutched ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            {telemetry.clutched ? 'PALO DE PIÑATA ACTIVO' : 'PALO DE PIÑATA BLOQUEADO'}
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-1.5 font-mono text-[11px] font-bold shadow-[2px_2px_0_#261A16] ${
              telemetry.leftDetected ? 'bg-[#E3EFF5] text-[#261A16]' : 'bg-[#FBF7EE]/85 text-[#665249]'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#22D3EE] border border-[#261A16]" />
            <span>IZQ:</span>
            <span>
              {!telemetry.leftDetected
                ? '—'
                : telemetry.handsModelStatus === 'ready'
                  ? telemetry.leftFist
                    ? 'PUÑO'
                    : 'ABIERTA'
                  : 'OK'}
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-1.5 font-mono text-[11px] font-bold shadow-[2px_2px_0_#261A16] ${
              telemetry.rightDetected ? 'bg-[#F6ECD6] text-[#261A16]' : 'bg-[#FBF7EE]/85 text-[#665249]'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#F08A1A] border border-[#261A16]" />
            <span>DER:</span>
            <span>
              {!telemetry.rightDetected
                ? '—'
                : telemetry.handsModelStatus === 'ready'
                  ? telemetry.rightFist
                    ? 'PUÑO'
                    : 'ABIERTA'
                  : 'OK'}
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-1.5 font-mono text-[11px] font-bold shadow-[2px_2px_0_#261A16] ${
              telemetry.handsTogether ? 'bg-[#2A7B4F] text-[#FBF7EE]' : 'bg-[#FBF7EE] text-[#261A16]'
            }`}
          >
            <span>JUNTAS: {telemetry.handsTogether ? 'SÍ' : 'NO'}</span>
          </div>

          {telemetry.handsModelStatus === 'loading' && (
            <div className="inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#E5A91A] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-[#261A16] shadow-[2px_2px_0_#261A16]">
              Cargando detector de puños...
            </div>
          )}

          {cameraSource === 'remote' && (
            <div className="inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#1E6FA8] px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase text-[#FBF7EE] shadow-[2px_2px_0_#261A16]">
              <span className="h-2 w-2 rounded-full bg-[#FBF7EE] animate-pulse" />
              iPhone {telemetry.fps} FPS
            </div>
          )}
        </div>
      )}

      {/* Center Floating Impact Callouts (Piñata tab) */}
      {labTab === 'pinata' && (
        <div className="pointer-events-none absolute inset-x-0 top-24 z-30 flex flex-col items-center gap-2">
          {callouts.map((c) => (
            <div
              key={c.id}
              style={{ backgroundColor: c.color }}
              className="rounded-[4px] border-2 border-[#261A16] px-4 py-1.5 text-center text-[#FBF7EE] shadow-[4px_4px_0_#261A16]"
            >
              <div className="font-display text-2xl font-black leading-none tracking-tight">
                {c.text}
              </div>
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider">
                {c.subtext}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* PiP Camera Preview Card (only in Piñata 3D tab + PiP mode) */}
      {labTab === 'pinata' && displayMode === 'pip' && cameraStatus === 'active' && (
        <div className="loteria-card absolute bottom-16 left-4 z-20 w-[236px] sm:w-[276px]">
          <div className="loteria-card-inner border-[#1E6FA8] p-1.5">
            <div className="relative overflow-hidden rounded-[2px] border border-[#261A16] bg-[#1C1412]">
              <canvas ref={pipCanvasRef} width={320} height={240} className="block w-full h-auto" />
              <div className="absolute bottom-1 left-1 rounded bg-[#261A16]/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FBF7EE]">
                {telemetry.clutched ? 'ACTIVO' : telemetry.personDetected ? 'BLOQUEADO' : 'BUSCANDO...'}
              </div>
              <div className="absolute bottom-1 right-1 rounded bg-[#261A16]/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#E5A91A]">
                {telemetry.fps} FPS
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Empty-state / Guidance Card when camera is off */}
      {cameraStatus !== 'active' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
          <div className="loteria-card pointer-events-auto max-w-md w-full">
            <div className="loteria-card-inner border-[#C82829] p-4 text-center space-y-2.5">
              <div className="font-display text-lg font-black text-[#261A16]">
                {cameraStatus === 'loading'
                  ? 'Preparando PoseLandmarker...'
                  : cameraStatus === 'error'
                    ? 'No se pudo activar la cámara'
                    : labTab === 'calibrate'
                      ? 'Estudio de Calibración del Palo de Piñata'
                      : 'Palo de piñata por cámara web'}
              </div>
              <p className="text-xs font-medium text-[#665249] leading-relaxed">
                {cameraStatus === 'error'
                  ? cameraError
                  : cameraStatus === 'loading'
                    ? 'Descargando modelo ligero de MediaPipe (solo la primera vez) y conectando video.'
                    : 'Activa la cámara local o tu celular por QR. En Calibración verás solo el espejo, los 33 puntos del cuerpo, tus dos manos y el palo de piñata bloqueado hasta que juntes las manos o cierres los puños.'}
              </p>
              {cameraStatus !== 'loading' && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={startCamera}
                    className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#2A7B4F] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Cámara local
                  </button>
                  <button
                    type="button"
                    onClick={startRemoteCamera}
                    className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#1E6FA8] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Cámara celular (QR)
                  </button>
                  {labTab === 'pinata' && (
                    <button
                      type="button"
                      onClick={() => applyHit(0.78, Math.random() > 0.5 ? 0.9 : -0.9, 0.15, false)}
                      className="loteria-btn inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#EFE4CC] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Golpe prueba
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* QR Modal for pairing a phone camera via WebRTC */}
      {qrOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#1C1412]/70 p-4">
          <div className="loteria-card w-full max-w-sm">
            <div className="loteria-card-inner border-[#1E6FA8] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-black leading-tight text-[#261A16]">
                    Usar cámara del celular
                  </h2>
                  <p className="text-[11px] font-bold text-[#665249]">
                    {remoteStatus === 'connecting'
                      ? 'Conectando video WebRTC...'
                      : remoteStatus === 'connected'
                        ? '¡Conectado! Cargando MediaPipe...'
                        : remoteStatus === 'error'
                          ? 'Revisa la conexión e intenta de nuevo.'
                          : 'Escanea este QR con tu iPhone o Android.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setQrOpen(false)}
                  aria-label="Cerrar QR"
                  className="rounded border border-[#261A16] bg-[#EFE4CC] p-1 text-[#261A16]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col items-center justify-center rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] p-3">
                {remoteQrDataUrl ? (
                  <img
                    src={remoteQrDataUrl}
                    alt="QR cámara remota"
                    className="h-48 w-48 rounded-[2px]"
                  />
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center font-mono text-xs text-[#665249]">
                    Generando QR...
                  </div>
                )}
                {remoteSessionId && (
                  <div className="mt-2 font-mono text-xs font-bold tracking-widest text-[#1E6FA8]">
                    SESIÓN {remoteSessionId}
                  </div>
                )}
              </div>

              {qrNeedsHttpsWarning && (
                <div className="space-y-1.5 rounded-[4px] border-2 border-[#F08A1A] bg-[#F08A1A]/15 p-2.5 text-[11px]">
                  <div className="font-extrabold text-[#261A16]">
                    Safari exige HTTPS para usar la cámara
                  </div>
                  <p className="text-[#665249]">
                    Abre esta misma página desde tu URL de túnel HTTPS o pégala aquí:
                  </p>
                  <input
                    type="url"
                    value={publicOrigin}
                    onChange={(e) => setPublicOrigin(e.target.value)}
                    placeholder="https://tu-tunel.trycloudflare.com"
                    className="w-full rounded-[3px] border border-[#261A16] bg-white px-2 py-1 font-mono text-[11px] text-[#261A16]"
                  />
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySenderLink}
                  disabled={!remoteSenderUrl}
                  className="loteria-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#EFE4CC] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16] disabled:opacity-50"
                >
                  {linkCopied ? <Check className="h-3.5 w-3.5 text-[#2A7B4F]" /> : <Copy className="h-3.5 w-3.5" />}
                  {linkCopied ? 'Copiado' : 'Copiar link'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setQrOpen(false);
                  }}
                  className="loteria-btn rounded-[4px] border-2 border-[#261A16] bg-[#C82829] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Right Calibration & Lab Controls Drawer */}
      {controlsOpen && (
        <aside className="loteria-card absolute right-3 top-16 bottom-4 z-20 flex w-[288px] sm:w-[308px] flex-col overflow-hidden">
          <div className="loteria-card-inner border-[#261A16] flex h-full flex-col overflow-y-auto p-3.5 space-y-3">
            <div className="flex items-center justify-between border-b-2 border-[#261A16]/15 pb-2">
              <div>
                <div className="font-display text-base font-black leading-tight text-[#261A16]">
                  {labTab === 'calibrate' ? 'Calibración del Palo de Piñata' : 'Controles Piñata 3D'}
                </div>
                <div className="font-mono text-[10px] font-bold uppercase text-[#665249]">
                  {telemetry.fps} FPS · {telemetry.delegate}
                  {telemetry.handsModelStatus === 'ready' ? ' · MANOS ON' : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setControlsOpen(false)}
                aria-label="Cerrar ajustes"
                className="rounded border border-[#261A16] bg-[#EFE4CC] p-1 text-[#261A16]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Save / Restore calibration bar */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSaveCalibration}
                className={`loteria-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-2 text-[11px] font-extrabold uppercase tracking-wider ${
                  justSaved
                    ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                    : dirty
                      ? 'bg-[#E5A91A] text-[#261A16]'
                      : 'bg-[#FBF7EE] text-[#261A16]'
                }`}
              >
                {justSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                {justSaved ? 'Guardado' : dirty ? 'Guardar ajustes' : 'Guardado'}
              </button>
              <button
                type="button"
                onClick={handleResetCalibration}
                title="Restaurar valores por defecto"
                className="loteria-btn rounded-[4px] border-2 border-[#261A16] bg-[#EFE4CC] px-2.5 py-2 text-[11px] font-extrabold uppercase text-[#261A16]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="grid grid-cols-3 gap-1">
              {CALIBRATION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => handleApplyPreset(preset.patch)}
                  className="rounded-[3px] border border-[#261A16] bg-[#F6ECD6] px-1.5 py-1 text-[10px] font-extrabold text-[#261A16] hover:bg-[#E5A91A]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Live Distance & Speed Telemetry */}
            <div className="rounded-[4px] border-2 border-[#261A16] bg-[#E3EFF5] p-2.5 space-y-2">
              <div className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] font-bold">
                  <span>Distancia manos / hombros</span>
                  <span className={telemetry.handsTogether ? 'text-[#2A7B4F]' : 'text-[#665249]'}>
                    {telemetry.handsDistanceRatio !== null
                      ? `${telemetry.handsDistanceRatio.toFixed(2)}×`
                      : '—'}
                  </span>
                </div>
                <div className="relative h-2.5 w-full overflow-hidden rounded-[2px] border border-[#261A16] bg-[#FBF7EE]">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${distPct}%`,
                      backgroundColor: telemetry.handsTogether ? '#2A7B4F' : '#1E6FA8',
                    }}
                  />
                  <div
                    className="absolute inset-y-0 w-0.5 bg-[#261A16]"
                    style={{ left: `${distThresholdPct}%` }}
                  />
                </div>
              </div>

              {needsHands && (
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
                  <div className="rounded border border-[#261A16]/25 bg-[#FBF7EE] px-2 py-1 text-center">
                    <span className="text-[#665249]">Curl IZQ: </span>
                    <span className={telemetry.leftFist ? 'font-bold text-[#2A7B4F]' : 'font-bold'}>
                      {telemetry.leftCurl !== null ? telemetry.leftCurl.toFixed(2) : '—'}
                    </span>
                  </div>
                  <div className="rounded border border-[#261A16]/25 bg-[#FBF7EE] px-2 py-1 text-center">
                    <span className="text-[#665249]">Curl DER: </span>
                    <span className={telemetry.rightFist ? 'font-bold text-[#2A7B4F]' : 'font-bold'}>
                      {telemetry.rightCurl !== null ? telemetry.rightCurl.toFixed(2) : '—'}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] font-bold">
                  <span>Velocidad punta</span>
                  <span className={speedReady ? 'text-[#2A7B4F]' : 'text-[#665249]'}>
                    {telemetry.tipSpeed.toFixed(1)} u/s
                  </span>
                </div>
                <div className="relative h-2.5 w-full overflow-hidden rounded-[2px] border border-[#261A16] bg-[#FBF7EE]">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${speedPct}%`,
                      backgroundColor: speedReady ? '#2A7B4F' : '#F08A1A',
                    }}
                  />
                  <div
                    className="absolute inset-y-0 w-0.5 bg-[#261A16]"
                    style={{ left: `${speedThresholdPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Activation Rule (Clutch) */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                Mover palo de piñata solo cuando
              </div>
              <div className="grid grid-cols-2 gap-1">
                {ACTIVATION_RULE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.hint}
                    onClick={() => updateProfile({ activationRule: opt.id })}
                    className={`rounded-[3px] border-2 border-[#261A16] px-2 py-1.5 text-[10px] font-extrabold uppercase ${
                      profile.activationRule === opt.id
                        ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                        : 'bg-[#FBF7EE] text-[#261A16]'
                    } ${opt.id === 'together_or_fists' ? 'col-span-2' : ''}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Unclutched behavior */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                Al soltar el palo de piñata
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'freeze', label: 'Congelar' },
                    { id: 'hide', label: 'Ocultar' },
                  ] as Array<{ id: UnclutchedBehavior; label: string }>
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => updateProfile({ unclutchedBehavior: b.id })}
                    className={`rounded-[3px] border-2 border-[#261A16] py-1.5 text-[10px] font-extrabold uppercase ${
                      profile.unclutchedBehavior === b.id
                        ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                        : 'bg-[#FBF7EE] text-[#261A16]'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-2">
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Umbral manos juntas</span>
                  <span className="font-mono">{profile.handsTogetherRatio.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1.25}
                  step={0.02}
                  value={profile.handsTogetherRatio}
                  onChange={(e) => updateProfile({ handsTogetherRatio: Number(e.target.value) })}
                  className="w-full accent-[#2A7B4F]"
                />
              </label>

              {needsHands && (
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-bold">
                    <span>Umbral puño cerrado</span>
                    <span className="font-mono">{profile.fistCurlThreshold.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.65}
                    step={0.02}
                    value={profile.fistCurlThreshold}
                    onChange={(e) => updateProfile({ fistCurlThreshold: Number(e.target.value) })}
                    className="w-full accent-[#2A7B4F]"
                  />
                </label>
              )}

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Longitud del palo de piñata</span>
                  <span className="font-mono">{profile.stickLength.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.2}
                  max={2.8}
                  step={0.1}
                  value={profile.stickLength}
                  onChange={(e) => updateProfile({ stickLength: Number(e.target.value) })}
                  className="w-full accent-[#C82829]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Inicio en manos (offset)</span>
                  <span className="font-mono">{profile.handleOffset.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-0.5}
                  max={0.4}
                  step={0.05}
                  value={profile.handleOffset}
                  onChange={(e) => updateProfile({ handleOffset: Number(e.target.value) })}
                  className="w-full accent-[#1E6FA8]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Velocidad mínima golpe</span>
                  <span className="font-mono">{profile.minSwingSpeed.toFixed(1)} u/s</span>
                </div>
                <input
                  type="range"
                  min={2.0}
                  max={7.0}
                  step={0.2}
                  value={profile.minSwingSpeed}
                  onChange={(e) => updateProfile({ minSwingSpeed: Number(e.target.value) })}
                  className="w-full accent-[#C82829]"
                />
              </label>
            </div>

            {/* Smoothing & Grip */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                  Suavizado
                </div>
                <div className="flex flex-col gap-1">
                  {(
                    [
                      { id: 'steady', label: 'Estable' },
                      { id: 'balanced', label: 'Equilibrado' },
                      { id: 'snappy', label: 'Rápido' },
                    ] as Array<{ id: SmoothingPreset; label: string }>
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => updateProfile({ smoothingPreset: s.id })}
                      className={`rounded-[3px] border border-[#261A16] py-1 text-[10px] font-extrabold uppercase ${
                        profile.smoothingPreset === s.id
                          ? 'bg-[#E5A91A] text-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                  Agarre
                </div>
                <div className="flex flex-col gap-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'two_hands', label: '2 manos' },
                      { id: 'one_hand', label: '1 mano' },
                    ] as Array<{ id: GripMode; label: string }>
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => updateProfile({ gripMode: g.id })}
                      className={`rounded-[3px] border border-[#261A16] py-1 text-[10px] font-extrabold uppercase ${
                        profile.gripMode === g.id
                          ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                          : 'bg-[#FBF7EE] text-[#261A16]'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {labTab === 'pinata' && (
              <>
                <label className="flex items-center justify-between rounded-[4px] border border-[#261A16] bg-[#F6ECD6] px-2.5 py-1.5 text-[11px] font-bold">
                  <span>Mostrar puntos en Espejo AR</span>
                  <input
                    type="checkbox"
                    checked={profile.showBodySkeleton}
                    onChange={(e) => updateProfile({ showBodySkeleton: e.target.checked })}
                    className="accent-[#1E6FA8]"
                  />
                </label>

                <div className="rounded-[4px] border-2 border-[#261A16] bg-[#F6ECD6] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase">
                    <span>Integridad</span>
                    <span className="font-mono">
                      {hitCount} golpes · {Math.round(hpPct)}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-[2px] border border-[#261A16] bg-[#FBF7EE]">
                    <div
                      className="h-full transition-all duration-200"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor:
                          damageStage >= 3 ? '#C82829' : damageStage >= 2 ? '#F08A1A' : '#2A7B4F',
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                    Evasión
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'off', label: 'Quieta' },
                        { id: 'easy', label: 'Fácil' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'hard', label: 'Difícil' },
                      ] as Array<{ id: EvasionDifficulty; label: string }>
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setEvasion(d.id)}
                        className={`rounded-[3px] border border-[#261A16] py-1 text-[10px] font-extrabold uppercase ${
                          evasion === d.id
                            ? 'bg-[#E5A91A] text-[#261A16]'
                            : 'bg-[#FBF7EE] text-[#261A16]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                    Piñata
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {featuredPresets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPresetId(p.id)}
                        className={`flex items-center gap-1 rounded-[3px] border border-[#261A16] px-2 py-1 text-left text-[10px] font-bold ${
                          presetId === p.id
                            ? 'bg-[#C82829] text-[#FBF7EE]'
                            : 'bg-[#FBF7EE] text-[#261A16] hover:bg-[#EFE4CC]'
                        }`}
                      >
                        <span>{p.emoji}</span>
                        <span className="truncate">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {labTab === 'calibrate' && (
              <button
                type="button"
                onClick={() => setLabTab('pinata')}
                className="loteria-btn w-full rounded-[4px] border-2 border-[#261A16] bg-[#C82829] py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
              >
                Probar con Piñata 3D →
              </button>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
