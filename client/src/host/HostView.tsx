import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  CameraOff,
  Check,
  ChevronDown,
  Copy,
  HelpCircle,
  Lightbulb,
  LightbulbOff,
  Link2,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Target,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_TURN_CUTOFF_SEC,
  DEFAULT_TURN_SONG_END_SEC,
  DEFAULT_YOUTUBE_VIDEO_ID,
  STICK_COLORS,
  formatRoomCode,
  normalizeRoomCode,
  type CloseRoomAck,
  type CreateRoomAck,
  type HitResultPayload,
  type HostMusicControlPayload,
  type HostRemotePairAck,
  type PinataConfig,
  type PinataPoseSync,
  type PinataPresetId,
  type RoomState,
  type ServerSwingEvent,
} from '../../../shared/types';
import { HelpGuideModal } from '../components/HelpGuideModal';
import { LanguageToggleButton } from '../components/LanguageToggleButton';
import { RestartRoundConfirmModal } from '../components/RestartRoundConfirmModal';
import { RoundIntroBanner } from '../components/RoundIntroBanner';
import { BG_PLAYLIST_TRACKS, HostAudio } from '../engine/HostAudio';
import { PinataScene } from '../engine/PinataScene';
import { generatePresetThumbnails, getCachedThumbnail } from '../engine/pinataThumbnails';
import { PapelPicadoBanner } from '../components/FestiveDecor';
import { useI18n, type TranslationKey } from '../i18n';
import {
  getHostToken,
  removeHostSession,
  saveHostSession,
} from '../lib/hostSession';
import { getSocket } from '../lib/socket';
import { PinataGallery } from './PinataGallery';
import { PINATA_PRESETS, findPresetIndex } from './pinataPresets';
import { StrikeZonePanel } from './StrikeZonePanel';
import { TurnOverlay } from './TurnOverlay';
import { VictoryModal } from './VictoryModal';
import {
  loadWebcamCalibration,
  type PreferredLabView,
  type WebcamCalibrationProfile,
} from '../vision/webcamCalibration';
import { useWebcamStickController } from '../vision/useWebcamStickController';
import { YouTubeSongPlayer, type YouTubeSongPlayerHandle } from './YouTubeSongPlayer';

interface FloatingCallout {
  id: string;
  text: string;
  subtext: string;
  color: string;
}

const DAMAGE_STAGE_BADGE: Record<number, { labelKey: TranslationKey; className: string }> = {
  0: { labelKey: 'stage.0', className: 'bg-[#2A7B4F] text-[#FBF7EE] border-[#261A16]' },
  1: { labelKey: 'stage.1', className: 'bg-[#E5A91A] text-[#261A16] border-[#261A16]' },
  2: { labelKey: 'stage.2', className: 'bg-[#F08A1A] text-[#261A16] border-[#261A16]' },
  3: { labelKey: 'stage.3', className: 'bg-[#C82829] text-[#FBF7EE] border-[#261A16] animate-pulse' },
  4: { labelKey: 'stage.4', className: 'bg-[#D91E63] text-[#FBF7EE] border-[#261A16]' },
};

interface HostViewProps {
  roomCode: string;
  initialRoomState?: RoomState | null;
  onNavigate: (path: string, replace?: boolean) => void;
}

export const HostView: React.FC<HostViewProps> = ({
  roomCode,
  initialRoomState = null,
  onNavigate,
}) => {
  const { t, translateServerError, getPresetText } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const normalizedCode = normalizeRoomCode(roomCode);
  const matchesInitial = Boolean(
    initialRoomState && normalizeRoomCode(initialRoomState.code) === normalizedCode,
  );

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const skeletonCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<PinataScene | null>(null);
  const ytPlayerRef = useRef<YouTubeSongPlayerHandle | null>(null);
  const audioRef = useRef<HostAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new HostAudio();
  }

  const [hostStatus, setHostStatus] = useState<'loading' | 'ready' | 'not_found' | 'unauthorized'>(
    matchesInitial ? 'ready' : 'loading',
  );
  const [roomState, setRoomState] = useState<RoomState | null>(
    matchesInitial ? initialRoomState : null,
  );
  const [songProgress, setSongProgress] = useState<{ currentSec: number; durationSec: number } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrExpanded, setQrExpanded] = useState(false);
  const [qrHidden, setQrHidden] = useState(false);
  const [strikePanelHidden, setStrikePanelHidden] = useState(true);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pinataPickerOpen, setPinataPickerOpen] = useState(false);
  const [presetThumbs, setPresetThumbs] = useState<Partial<Record<PinataPresetId, string>>>(() => {
    const initial: Partial<Record<PinataPresetId, string>> = {};
    for (const preset of PINATA_PRESETS) {
      const cached = getCachedThumbnail(preset.id);
      if (cached) initial[preset.id] = cached;
    }
    return initial;
  });
  const [bgMusicActivated, setBgMusicActivated] = useState(false);
  const [bgMusicPaused, setBgMusicPaused] = useState(false);
  const [musicHovered, setMusicHovered] = useState(false);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [remoteQrOpen, setRemoteQrOpen] = useState(false);
  const [remoteQrDataUrl, setRemoteQrDataUrl] = useState('');
  const [remoteQrLoading, setRemoteQrLoading] = useState(false);
  const [remoteQrError, setRemoteQrError] = useState<string | null>(null);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [camProfile, setCamProfile] = useState<WebcamCalibrationProfile>(() =>
    loadWebcamCalibration(),
  );
  const [camDisplayMode, setCamDisplayMode] = useState<PreferredLabView>(
    () => loadWebcamCalibration().preferredView,
  );
  const [turnStarting, setTurnStarting] = useState(false);
  const [highQuality, setHighQuality] = useState(true);
  const [inStrikeZone, setInStrikeZone] = useState(true);
  const [isDodging, setIsDodging] = useState(false);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false);
  const [closingRoom, setClosingRoom] = useState(false);

  const pinataPickerRef = useRef<HTMLDivElement | null>(null);
  const selectedPresetBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevTurnRunningRef = useRef(false);
  const hasAutoHiddenPanelsRef = useRef(false);
  const hadTimedTurnRef = useRef(false);
  const lastCutoffTurnStartedAtRef = useRef<number | null>(null);
  const lastOutroEndedAtRef = useRef<number | null>(null);
  const lastLoadedPresetKeyRef = useRef<string>('');
  const lastDamageStageRef = useRef<number>(0);
  const lastTurnStartedAtRef = useRef<number | null>(null);
  const manualShuffleBeforeTurnRef = useRef(false);
  const roomStateRef = useRef<RoomState | null>(null);
  roomStateRef.current = roomState;
  const bgMusicActivatedRef = useRef(bgMusicActivated);
  bgMusicActivatedRef.current = bgMusicActivated;
  const bgMusicPausedRef = useRef(bgMusicPaused);
  bgMusicPausedRef.current = bgMusicPaused;
  const isMusicLockedForTurnRef = useRef(false);

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const joinUrl = useMemo(() => {
    if (!roomState?.code) return '';
    return `${window.location.origin}/join/${roomState.code}`;
  }, [roomState?.code]);

  const formattedPin = useMemo(
    () => (roomState?.code ? formatRoomCode(roomState.code) : formatRoomCode(normalizedCode)),
    [roomState?.code, normalizedCode],
  );

  // Mount Three.js 3D scene when host view is ready
  useEffect(() => {
    if (hostStatus !== 'ready' || !canvasHostRef.current) return;
    const scene = new PinataScene(canvasHostRef.current, {
      onStrikeZoneChange: (inZone, dodging) => {
        setInStrikeZone(inZone);
        setIsDodging(dodging);
      },
      onPoseSample: (pose) => {
        const current = roomStateRef.current;
        if (!current || current.phase === 'broken') return;
        if (!current.players.some((p) => p.connected)) return;
        const payload: PinataPoseSync = {
          x: Number(pose.x.toFixed(3)),
          y: Number(pose.y.toFixed(3)),
          z: Number(pose.z.toFixed(3)),
          anchorX: Number(pose.anchorX.toFixed(3)),
          anchorY: Number(pose.anchorY.toFixed(3)),
          rotX: Number(pose.rotX.toFixed(3)),
          rotY: Number(pose.rotY.toFixed(3)),
          rotZ: Number(pose.rotZ.toFixed(3)),
          scaleX: Number(pose.scaleX.toFixed(3)),
          scaleY: Number(pose.scaleY.toFixed(3)),
          scaleZ: Number(pose.scaleZ.toFixed(3)),
          inStrikeZone: pose.inStrikeZone,
          activeZoneIndex: pose.activeZoneIndex,
          isDodging: pose.isDodging,
          motionEnergy: Number(pose.motionEnergy.toFixed(3)),
          strikeZones: pose.strikeZones,
        };
        getSocket().volatile.emit('host:pose_sync', {
          roomCode: current.code,
          pose: payload,
        });
      },
    });
    sceneRef.current = scene;
    lastLoadedPresetKeyRef.current = '';
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [hostStatus]);

  // Generate 3D thumbnail previews for the top-left piñata selector & dropdown
  useEffect(() => {
    if (hostStatus !== 'ready') return;
    return generatePresetThumbnails(
      PINATA_PRESETS.map((p) => p.id),
      (id, dataUrl) => {
        setPresetThumbs((prev) => (prev[id] === dataUrl ? prev : { ...prev, [id]: dataUrl }));
      },
    );
  }, [hostStatus]);

  // Generate QR code whenever joinUrl changes
  useEffect(() => {
    if (!joinUrl) return;
    void QRCode.toDataURL(joinUrl, {
      width: 340,
      margin: 2,
      color: { dark: '#261A16', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [joinUrl]);

  // Sync piñata model, evasion difficulty & strike zone mode when room config updates
  useEffect(() => {
    if (hostStatus !== 'ready' || !roomState || !sceneRef.current) return;
    const key = `${roomState.config.presetId}|${roomState.config.customData?.imageDataUrl?.slice(0, 48) ?? ''}|${roomState.config.customData?.shape ?? ''}`;
    const damageReset = roomState.damageStage < lastDamageStageRef.current;
    if (key !== lastLoadedPresetKeyRef.current || damageReset) {
      lastLoadedPresetKeyRef.current = key;
      sceneRef.current.loadPinata(roomState.config.presetId, roomState.config.customData);
      sceneRef.current.setDamageStage(roomState.damageStage);
    }
    lastDamageStageRef.current = roomState.damageStage;
    sceneRef.current.setEvasionDifficulty(roomState.config.evasion);
    sceneRef.current.setStrikeZoneMode(roomState.config.strikeZoneMode ?? 'classic');
    sceneRef.current.setEventTitle(roomState.title);
  }, [hostStatus, roomState]);

  // Reposition the 3 dynamic strike zone circles on each new turn
  // (unless the host just manually positioned them right before starting this turn)
  useEffect(() => {
    const startedAt = roomState?.turnStartedAt ?? null;
    if (startedAt !== null && startedAt !== lastTurnStartedAtRef.current) {
      lastTurnStartedAtRef.current = startedAt;
      if (manualShuffleBeforeTurnRef.current) {
        manualShuffleBeforeTurnRef.current = false;
      } else {
        sceneRef.current?.shuffleStrikeZones();
      }
    }
  }, [roomState?.turnStartedAt]);

  const pushCallout = useCallback((result: HitResultPayload) => {
    const tr = tRef.current;
    const id = `${result.swingId}-${Date.now()}`;
    let text = tr('callout.hit2');
    let color = '#E5A91A';

    if (result.outcome === 'miss') {
      text = tr('callout.miss');
      color = '#E3EFF5';
    } else if (result.outcome === 'critical') {
      text = tr('callout.critical');
      color = '#F08A1A';
    } else if (result.outcome === 'break') {
      text = tr('callout.break');
      color = '#C82829';
    } else {
      const words = [tr('callout.hit1'), tr('callout.hit2'), tr('callout.hit3'), tr('callout.hit4')];
      text = words[Math.floor(Math.random() * words.length)];
      color = '#E5A91A';
    }

    const subtext =
      result.outcome === 'miss'
        ? tr('callout.missSub', { name: result.playerName })
        : tr('callout.hitSub', { name: result.playerName, power: Math.round(result.power * 100) });

    setCallouts((prev) => [...prev.slice(-3), { id, text, subtext, color }]);
    window.setTimeout(() => {
      setCallouts((prev) => prev.filter((c) => c.id !== id));
    }, 1100);
  }, []);

  const stopTurnSongPlayback = useCallback(() => {
    audioRef.current?.stopLocalTurnSong();
    ytPlayerRef.current?.stop();
    setSongProgress(null);
  }, []);

  const startTurnSongPlayback = useCallback((): number | null => {
    const cur = roomStateRef.current;
    const isLocalDefault =
      !cur ||
      (cur.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;
    audioRef.current?.unlock();
    audioRef.current?.stopBackgroundMusic();
    audioRef.current?.stopRoundIntro();

    if (isLocalDefault) {
      ytPlayerRef.current?.stop();
      setSongProgress({ currentSec: 0, durationSec: DEFAULT_TURN_CUTOFF_SEC });
      audioRef.current?.playLocalTurnSong({
        onProgress: (currentSec, durationSec) => {
          setSongProgress({ currentSec, durationSec });
          const live = roomStateRef.current;
          if (!live || live.phase !== 'playing') return;
          const liveIsDefault =
            (live.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;
          if (!liveIsDefault) return;

          if (
            live.turnActive &&
            currentSec >= DEFAULT_TURN_CUTOFF_SEC &&
            live.turnStartedAt !== null &&
            lastCutoffTurnStartedAtRef.current !== live.turnStartedAt
          ) {
            lastCutoffTurnStartedAtRef.current = live.turnStartedAt;
            const remainingSongSec = Math.max(
              2,
              (durationSec > DEFAULT_TURN_CUTOFF_SEC ? durationSec : DEFAULT_TURN_SONG_END_SEC) -
                currentSec,
            );
            getSocket().emit('turn:cutoff', {
              roomCode: live.code,
              remainingSongSec,
            });
          } else if (
            live.turnSongOutro &&
            currentSec >= DEFAULT_TURN_SONG_END_SEC &&
            lastOutroEndedAtRef.current !== live.turnSongOutroEndsAt
          ) {
            lastOutroEndedAtRef.current = live.turnSongOutroEndsAt;
            audioRef.current?.stopLocalTurnSong();
            setSongProgress(null);
            getSocket().emit('turn:end', { roomCode: live.code, advance: true });
          }
        },
        onEnded: () => {
          const live = roomStateRef.current;
          setSongProgress(null);
          if (live && (live.turnActive || live.turnSongOutro)) {
            getSocket().emit('turn:end', { roomCode: live.code, advance: true });
          }
        },
      });
      return DEFAULT_TURN_CUTOFF_SEC;
    }

    audioRef.current?.stopLocalTurnSong();
    const dur = ytPlayerRef.current?.playFromStart() ?? null;
    if (dur) {
      setSongProgress({ currentSec: 0, durationSec: dur });
    }
    return dur;
  }, []);

  // Connect Socket.IO as Host
  useEffect(() => {
    const socket = getSocket();

    const rejoinHost = () => {
      const token = getHostToken(normalizedCode);
      if (!token) {
        if (!matchesInitial) {
          setHostStatus('unauthorized');
        }
        return;
      }

      socket.emit(
        'room:rejoin_host',
        { roomCode: normalizedCode, hostToken: token },
        (ack: CreateRoomAck) => {
          if (ack?.ok && ack.state) {
            saveHostSession(ack.state.code, token, ack.state.title);
            setRoomState(ack.state);
            setHostStatus('ready');
            return;
          }
          if (ack?.reason === 'not_found') {
            removeHostSession(normalizedCode);
            setHostStatus('not_found');
          } else {
            setHostStatus('unauthorized');
          }
        },
      );
    };

    if (!socket.connected) {
      socket.connect();
    } else if (!matchesInitial) {
      rejoinHost();
    }
    socket.on('connect', rejoinHost);

    const onRoomState = (next: RoomState) => {
      setTurnStarting(false);
      setRoomState(next);
      if (next.phase !== 'broken') {
        setShowVictoryModal(false);
        audioRef.current?.stopCelebrationMusic();
      }
    };

    const onPlayTurnSong = () => {
      setTurnStarting(true);
      const dur = startTurnSongPlayback();
      const cur = roomStateRef.current;
      const isLocalDefault =
        !cur ||
        (cur.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;
      if (dur && cur && !isLocalDefault) {
        socket.emit('turn:update_duration', { roomCode: cur.code, durationSec: dur });
      }
    };

    const onStopTurnSong = () => {
      setTurnStarting(false);
      stopTurnSongPlayback();
    };

    const onRoundIntroStarted = (payload?: { endsAt?: number }) => {
      setShowVictoryModal(false);
      lastLoadedPresetKeyRef.current = '';
      lastDamageStageRef.current = 0;
      audioRef.current?.unlock();
      audioRef.current?.playRoundIntro(payload?.endsAt);
    };

    const onMusicControl = (payload: HostMusicControlPayload) => {
      if (isMusicLockedForTurnRef.current) return;
      if (payload.action === 'toggle_pause') {
        if (!bgMusicActivatedRef.current) {
          audioRef.current?.setMuted(false);
          audioRef.current?.setBgMusicMode('playlist');
          audioRef.current?.unlock();
          setBgMusicPaused(false);
          setBgMusicActivated(true);
        } else {
          setBgMusicPaused((v) => !v);
        }
        return;
      }
      if (payload.action === 'next_track') {
        audioRef.current?.setMuted(false);
        audioRef.current?.setBgMusicMode('playlist');
        audioRef.current?.unlock();
        audioRef.current?.nextPlaylistTrack();
        setBgMusicPaused(false);
        setBgMusicActivated(true);
        return;
      }
      if (payload.action === 'select_track' && typeof payload.trackIndex === 'number') {
        audioRef.current?.setMuted(false);
        audioRef.current?.setBgMusicMode('playlist');
        audioRef.current?.unlock();
        audioRef.current?.selectPlaylistTrack(payload.trackIndex);
        setBgMusicPaused(false);
        setBgMusicActivated(true);
      }
    };

    const onStrikeShuffle = () => {
      const cur = roomStateRef.current;
      if (!cur || cur.turnActive) return;
      sceneRef.current?.shuffleStrikeZones();
      manualShuffleBeforeTurnRef.current = true;
    };

    const onEvaluateSwing = (event: ServerSwingEvent) => {
      const scene = sceneRef.current;
      const currentRoom = roomStateRef.current;
      if (!scene || !currentRoom) return;

      const check = scene.evaluateSwing(event.swing.dirX, event.swing.dirY, event.swing.power);
      socket.emit('host:swing_evaluated', {
        roomCode: currentRoom.code,
        evaluation: {
          swingId: event.swingId,
          playerId: event.playerId,
          hit: check.hit,
          sweetSpot: check.sweetSpot,
          power: event.swing.power,
        },
      });
    };

    const onHitResult = (result: HitResultPayload) => {
      sceneRef.current?.triggerVisualSwing(
        result.outcome,
        result.power,
        result.dirX,
        result.dirY,
        result.damageStage,
        result.playerColor,
      );
      audioRef.current?.playOutcome(result.outcome, result.power);
      pushCallout(result);

      if (result.outcome === 'break') {
        setTurnStarting(false);
        audioRef.current?.stopRoundIntro();
        stopTurnSongPlayback();
        window.setTimeout(() => setShowVictoryModal(true), 1700);
      }
    };

    const onRestarted = (next: RoomState) => {
      setTurnStarting(false);
      setShowVictoryModal(false);
      hasAutoHiddenPanelsRef.current = false;
      hadTimedTurnRef.current = false;
      lastCutoffTurnStartedAtRef.current = null;
      lastOutroEndedAtRef.current = null;
      audioRef.current?.stopCelebrationMusic();
      audioRef.current?.stopRoundIntro();
      stopTurnSongPlayback();
      lastLoadedPresetKeyRef.current = '';
      setRoomState(next);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (socket.connected) rejoinHost();
        else socket.connect();
      }
    };

    socket.on('room:state', onRoomState);
    socket.on('host:evaluate_swing', onEvaluateSwing);
    socket.on('host:play_turn_song', onPlayTurnSong);
    socket.on('host:stop_turn_song', onStopTurnSong);
    socket.on('host:music_control', onMusicControl);
    socket.on('host:strike_shuffle', onStrikeShuffle);
    socket.on('round:intro_started', onRoundIntroStarted);
    socket.on('pinata:hit_result', onHitResult);
    socket.on('game:restarted', onRestarted);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      socket.off('connect', rejoinHost);
      socket.off('room:state', onRoomState);
      socket.off('host:evaluate_swing', onEvaluateSwing);
      socket.off('host:play_turn_song', onPlayTurnSong);
      socket.off('host:stop_turn_song', onStopTurnSong);
      socket.off('host:music_control', onMusicControl);
      socket.off('host:strike_shuffle', onStrikeShuffle);
      socket.off('round:intro_started', onRoundIntroStarted);
      socket.off('pinata:hit_result', onHitResult);
      socket.off('game:restarted', onRestarted);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [normalizedCode, matchesInitial, pushCallout, startTurnSongPlayback, stopTurnSongPlayback]);

  const triggerTestSwing = useCallback(() => {
    const current = roomStateRef.current;
    if (
      !current ||
      current.phase === 'broken' ||
      current.roundStarted ||
      current.roundIntroEndsAt !== null ||
      current.turnActive ||
      current.turnSongOutro
    ) {
      return;
    }
    audioRef.current?.unlock();
    const power = Number((0.55 + Math.random() * 0.42).toFixed(2));
    const dirX = Math.random() > 0.5 ? 0.85 : -0.85;
    getSocket().emit('controller:swing', {
      roomCode: current.code,
      playerId: 'host-demo',
      swing: {
        power,
        dirX,
        dirY: -0.15,
        peakOmega: Math.round(power * 640),
        peakAccel: Number((power * 28).toFixed(1)),
        source: 'keyboard',
        timestamp: performance.now(),
      },
    });
  }, []);

  // Close piñata dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!pinataPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (pinataPickerRef.current && !pinataPickerRef.current.contains(e.target as Node)) {
        setPinataPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinataPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pinataPickerOpen]);

  // Open the piñata dropdown scrolled directly to the currently selected piñata
  useLayoutEffect(() => {
    if (!pinataPickerOpen) return;
    selectedPresetBtnRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
  }, [pinataPickerOpen]);

  const canUseHostTestSwing = Boolean(
    roomState &&
      roomState.phase !== 'broken' &&
      !roomState.roundStarted &&
      roomState.roundIntroEndsAt === null &&
      !roomState.turnActive &&
      !roomState.turnSongOutro,
  );

  const canUseFreePlaySpace = Boolean(
    roomState &&
      roomState.phase !== 'broken' &&
      roomState.config.freePlayMode &&
      roomState.turnActive &&
      !roomState.turnSongOutro &&
      roomState.roundIntroEndsAt === null &&
      !roomState.players.some((p) => p.connected),
  );

  const canWebcamHit = Boolean(
    roomState &&
      roomState.phase !== 'broken' &&
      roomState.roundIntroEndsAt === null &&
      !roomState.turnSongOutro &&
      (roomState.turnActive || !roomState.roundStarted),
  );

  const handleDirectWebcamHit = useCallback(
    (hit: { power: number; dirX: number; dirY: number; sweetSpot: boolean }) => {
      const current = roomStateRef.current;
      if (!current || current.phase === 'broken') return;
      audioRef.current?.unlock();
      getSocket().emit('host:webcam_hit', {
        roomCode: current.code,
        power: hit.power,
        dirX: hit.dirX,
        dirY: hit.dirY,
        sweetSpot: hit.sweetSpot,
        source: 'webcam',
      });
    },
    [],
  );

  const webcam = useWebcamStickController({
    sceneRef,
    videoRef: camVideoRef,
    skeletonCanvasRef,
    pipCanvasRef,
    profile: camProfile,
    displayMode: camDisplayMode,
    canHit: canWebcamHit,
    onDirectHit: handleDirectWebcamHit,
    onBeforeStart: () => {
      audioRef.current?.unlock();
    },
  });

  // Reload saved calibration profile when returning to this tab/window
  useEffect(() => {
    const onFocus = () => setCamProfile(loadWebcamCalibration());
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Tint the 3D virtual stick to match the active player (or free-play rotating turn color)
  useEffect(() => {
    if (!roomState || webcam.cameraStatus !== 'active') return;
    const activeP = roomState.players.find((p) => p.id === roomState.activePlayerId && p.connected);
    if (activeP) {
      sceneRef.current?.setVirtualStickColor(activeP.color);
    } else if (roomState.config.freePlayMode) {
      const turnNum = Math.max(1, roomState.freePlayTurnNumber ?? 1);
      sceneRef.current?.setVirtualStickColor(STICK_COLORS[(turnNum - 1) % STICK_COLORS.length]);
    }
  }, [roomState, webcam.cameraStatus]);

  // Spacebar shortcut for pre-round test swing OR active free-play turn fallback
  useEffect(() => {
    if (!canUseHostTestSwing && !canUseFreePlaySpace) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !galleryOpen &&
        !helpOpen &&
        !remoteQrOpen &&
        !webcam.qrOpen &&
        !closeConfirmOpen &&
        !restartConfirmOpen &&
        !pinataPickerOpen &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        if (canUseFreePlaySpace && roomStateRef.current) {
          const power = Number((0.55 + Math.random() * 0.42).toFixed(2));
          const dirX = Math.random() > 0.5 ? 0.85 : -0.85;
          audioRef.current?.unlock();
          getSocket().emit('host:webcam_hit', {
            roomCode: roomStateRef.current.code,
            power,
            dirX,
            dirY: -0.15,
            sweetSpot: false,
            source: 'keyboard',
          });
        } else {
          triggerTestSwing();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canUseHostTestSwing,
    canUseFreePlaySpace,
    galleryOpen,
    helpOpen,
    remoteQrOpen,
    webcam.qrOpen,
    closeConfirmOpen,
    restartConfirmOpen,
    pinataPickerOpen,
    triggerTestSwing,
  ]);

  const handleUpdateConfig = (patch: Partial<PinataConfig>) => {
    if (!roomState) return;
    if (patch.strikeZoneMode !== undefined) {
      manualShuffleBeforeTurnRef.current = false;
    }
    audioRef.current?.unlock();
    getSocket().emit('pinata:update_config', {
      roomCode: roomState.code,
      patch,
    });
  };

  const currentPresetIndex = findPresetIndex(roomState?.config.presetId);
  const currentPreset = PINATA_PRESETS[currentPresetIndex];
  const currentPresetText = getPresetText(currentPreset);
  const isDefaultLocalTurnSong =
    (roomState?.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;
  const isTurnRunning = Boolean(roomState?.turnActive) || turnStarting;
  const showStageBadge = Boolean(
    roomState && (isTurnRunning || roomState.damageStage > 0),
  );
  const activePlayerInfo = useMemo(
    () => roomState?.players.find((p) => p.id === roomState.activePlayerId) ?? null,
    [roomState?.players, roomState?.activePlayerId],
  );
  const currentTrackTitle = BG_PLAYLIST_TRACKS[currentTrackIndex]?.title ?? t('common.music');

  // Auto-close piñata dropdown and auto-hide QR & Strike Zone panel once on first turn start
  useEffect(() => {
    if (isTurnRunning && !prevTurnRunningRef.current) {
      setPinataPickerOpen(false);
      if (!hasAutoHiddenPanelsRef.current) {
        hasAutoHiddenPanelsRef.current = true;
        setQrHidden(true);
        setQrExpanded(false);
        setStrikePanelHidden(true);
      }
    }
    prevTurnRunningRef.current = isTurnRunning;
  }, [isTurnRunning]);

  const handleSelectPreset = (presetId: PinataPresetId) => {
    handleUpdateConfig({ presetId });
    setPinataPickerOpen(false);
  };

  const handleShuffleStrikeZones = () => {
    if (!roomState || roomState.turnActive) return;
    sceneRef.current?.shuffleStrikeZones();
    manualShuffleBeforeTurnRef.current = true;
  };

  const handleRestart = () => {
    if (!roomState) return;
    manualShuffleBeforeTurnRef.current = false;
    hasAutoHiddenPanelsRef.current = false;
    hadTimedTurnRef.current = false;
    lastCutoffTurnStartedAtRef.current = null;
    lastOutroEndedAtRef.current = null;
    setTurnStarting(false);
    audioRef.current?.unlock();
    audioRef.current?.stopCelebrationMusic();
    audioRef.current?.stopRoundIntro();
    stopTurnSongPlayback();
    setShowVictoryModal(false);
    getSocket().emit('game:restart', { roomCode: roomState.code });
  };

  // Safety timeout so turnStarting never gets stuck if socket state doesn't arrive
  useEffect(() => {
    if (!turnStarting) return;
    const id = window.setTimeout(() => setTurnStarting(false), 3000);
    return () => window.clearTimeout(id);
  }, [turnStarting]);

  // Keep background music in playlist mode (MIDI option hidden for now)
  useEffect(() => {
    audioRef.current?.setBgMusicMode('playlist');
  }, []);

  const isMusicLockedForTurn = Boolean(
    turnStarting ||
      (roomState &&
        (roomState.roundIntroEndsAt !== null ||
          roomState.turnSongOutro ||
          (roomState.turnActive &&
            roomState.turnEndsAt !== null &&
            roomState.phase === 'playing'))),
  );
  isMusicLockedForTurnRef.current = isMusicLockedForTurn;

  // Manage festive ambient background music:
  // - Loops all 4 tracks when activated by the host and not paused.
  // - Pauses during round intro and active turns so only "¡Dale, dale, dale!" plays.
  // - When a timed turn finishes, advances to the NEXT track in the list (from 0:00)
  //   and resumes ONLY if the host had already activated music and hadn't paused it.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (
      roomState?.turnActive &&
      roomState?.turnEndsAt !== null &&
      roomState?.phase === 'playing'
    ) {
      hadTimedTurnRef.current = true;
    }

    if (isMusicLockedForTurn) {
      setMusicHovered(false);
      audio.stopBackgroundMusic();
      return;
    }

    const isBroken = roomState?.phase === 'broken';
    if (hadTimedTurnRef.current) {
      hadTimedTurnRef.current = false;
      if (!isBroken) {
        audio.nextPlaylistTrack();
      }
    }

    if (bgMusicActivated && !bgMusicPaused && !isBroken) {
      audio.startBackgroundMusic();
    } else {
      audio.stopBackgroundMusic();
    }
  }, [
    bgMusicActivated,
    bgMusicPaused,
    isMusicLockedForTurn,
    roomState?.turnActive,
    roomState?.turnEndsAt,
    roomState?.phase,
  ]);

  // Sync background music state to any connected Host Remote mobile controller
  useEffect(() => {
    if (!roomState?.code) return;
    getSocket().emit('host:music_state', {
      roomCode: roomState.code,
      paused: bgMusicPaused,
      currentTrackIndex,
      unlocked: bgMusicActivated,
    });
  }, [roomState?.code, bgMusicPaused, currentTrackIndex, bgMusicActivated]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.onTrackChange(setCurrentTrackIndex);
    setCurrentTrackIndex(audio.getCurrentTrackIndex());
    return () => {
      audio.onTrackChange(null);
      audio.stopBackgroundMusic();
      audio.stopRoundIntro();
      audio.stopLocalTurnSong();
      audio.stopCelebrationMusic();
    };
  }, []);

  const handleStartRound = () => {
    if (!roomState) return;
    audioRef.current?.unlock();
    audioRef.current?.stopBackgroundMusic();
    getSocket().emit('round:start', { roomCode: roomState.code });
  };

  const handleStartTurn = () => {
    if (!roomState) return;
    setTurnStarting(true);
    const knownDuration = startTurnSongPlayback() ?? undefined;
    getSocket().emit('turn:start', {
      roomCode: roomState.code,
      durationSec: knownDuration,
    });
  };

  const handleEndTurn = () => {
    if (!roomState) return;
    setTurnStarting(false);
    stopTurnSongPlayback();
    getSocket().emit('turn:end', { roomCode: roomState.code, advance: true });
  };

  const handleSelectPlayer = (playerId: string) => {
    if (!roomState) return;
    setTurnStarting(false);
    stopTurnSongPlayback();
    getSocket().emit('turn:select_player', { roomCode: roomState.code, playerId });
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!roomState) return;
    if (roomState.activePlayerId === playerId && (roomState.turnActive || roomState.turnSongOutro)) {
      setTurnStarting(false);
      stopTurnSongPlayback();
    }
    getSocket().emit('turn:remove_player', { roomCode: roomState.code, playerId });
  };

  const handleSongDurationKnown = useCallback((durationSec: number) => {
    const current = roomStateRef.current;
    if (!current || !current.turnActive) return;
    getSocket().emit('turn:update_duration', {
      roomCode: current.code,
      durationSec,
    });
  }, []);

  const handleSongEnded = useCallback(() => {
    const current = roomStateRef.current;
    if (!current || (!current.turnActive && !current.turnSongOutro)) return;
    setSongProgress(null);
    getSocket().emit('turn:end', { roomCode: current.code, advance: true });
  }, []);

  const toggleBgMusicPaused = () => {
    if (isMusicLockedForTurn) return;
    if (!bgMusicActivated) {
      audioRef.current?.setMuted(false);
      audioRef.current?.setBgMusicMode('playlist');
      audioRef.current?.unlock();
      setBgMusicPaused(false);
      setBgMusicActivated(true);
      return;
    }
    setBgMusicPaused((v) => !v);
  };

  const handleNextBgTrack = () => {
    if (isMusicLockedForTurn) return;
    audioRef.current?.setMuted(false);
    audioRef.current?.setBgMusicMode('playlist');
    audioRef.current?.unlock();
    audioRef.current?.nextPlaylistTrack();
    setBgMusicPaused(false);
    setBgMusicActivated(true);
  };

  const openHostRemoteQr = () => {
    if (!roomState) return;
    setRemoteQrOpen(true);
    setRemoteQrLoading(true);
    setRemoteQrError(null);
    setRemoteQrDataUrl('');
    getSocket().emit(
      'host:create_remote_qr',
      { roomCode: roomState.code },
      (ack: HostRemotePairAck) => {
        if (!ack?.ok || !ack.pairToken) {
          setRemoteQrLoading(false);
          setRemoteQrError(ack?.error ? translateServerError(ack.error) : t('host.remoteQrFail'));
          return;
        }
        const remoteUrl = `${window.location.origin}/join/${roomState.code}?hostRemote=${encodeURIComponent(ack.pairToken)}`;
        void QRCode.toDataURL(remoteUrl, {
          width: 340,
          margin: 2,
          color: { dark: '#261A16', light: '#ffffff' },
        })
          .then((url) => {
            setRemoteQrDataUrl(url);
            setRemoteQrLoading(false);
          })
          .catch(() => {
            setRemoteQrLoading(false);
            setRemoteQrError(t('host.remoteQrRenderFail'));
          });
      },
    );
  };

  const toggleQuality = () => {
    const next = !highQuality;
    setHighQuality(next);
    sceneRef.current?.setHighQuality(next);
  };

  const handleCopyLink = async () => {
    if (!joinUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(joinUrl);
      } else {
        const input = document.createElement('input');
        input.value = joinUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  const handleShareLink = async () => {
    if (!joinUrl || !canNativeShare) return;
    try {
      await navigator.share({
        title: roomState?.title || t('home.title'),
        text: t('host.shareText', { pin: formattedPin }),
        url: joinUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const handleConfirmCloseRoom = () => {
    if (!roomState || closingRoom) return;
    setClosingRoom(true);
    webcam.stopCamera();
    audioRef.current?.stopBackgroundMusic();
    audioRef.current?.stopRoundIntro();
    audioRef.current?.stopCelebrationMusic();
    stopTurnSongPlayback();
    getSocket().emit('room:close', { roomCode: roomState.code }, (_ack: CloseRoomAck) => {
      removeHostSession(roomState.code);
      setClosingRoom(false);
      setCloseConfirmOpen(false);
      onNavigate('/', true);
    });
  };

  const connectedCount = roomState?.players.filter((p) => p.connected).length ?? 0;
  const stageBadge = DAMAGE_STAGE_BADGE[roomState?.damageStage ?? 0] ?? DAMAGE_STAGE_BADGE[0];

  if (hostStatus === 'loading') {
    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col">
        <PapelPicadoBanner variant="wide" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="loteria-card max-w-sm w-full">
            <div className="loteria-card-inner border-[#1E6FA8] p-7 text-center space-y-3">
              <div className="text-5xl animate-bounce">🪅</div>
              <h1 className="font-display text-2xl font-black">{t('host.connecting')}</h1>
              <p className="inline-block font-mono text-sm font-bold px-3 py-1 rounded bg-[#E5A91A] border-2 border-[#261A16]">
                PIN {formattedPin}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hostStatus === 'not_found') {
    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col">
        <PapelPicadoBanner variant="wide" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="loteria-card max-w-md w-full">
            <div className="loteria-card-inner border-[#C82829] p-7 text-center space-y-4">
              <div className="text-5xl">🪅</div>
              <h1 className="font-display text-2xl font-black">{t('host.notFoundTitle')}</h1>
              <p className="text-sm text-[#665249] leading-relaxed">
                {t('host.notFoundBodyBefore')}{' '}
                <strong className="font-mono text-[#261A16] bg-[#F6ECD6] px-1.5 py-0.5 rounded border border-[#261A16]/25">
                  {formattedPin}
                </strong>{' '}
                {t('host.notFoundBodyAfter')}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/', true)}
                className="loteria-btn px-6 py-3 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-sm font-extrabold uppercase tracking-wider"
              >
                {t('common.goHome')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (hostStatus === 'unauthorized') {
    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col">
        <PapelPicadoBanner variant="wide" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="loteria-card max-w-md w-full">
            <div className="loteria-card-inner border-[#1E6FA8] p-7 text-center space-y-4">
              <div className="text-5xl">🔒</div>
              <h1 className="font-display text-2xl font-black">{t('host.unauthorizedTitle')}</h1>
              <p className="text-sm text-[#665249] leading-relaxed">
                {t('host.unauthorizedBodyBefore')}{' '}
                <strong className="font-mono text-[#261A16] bg-[#F6ECD6] px-1.5 py-0.5 rounded border border-[#261A16]/25">
                  {formattedPin}
                </strong>{' '}
                {t('host.unauthorizedBodyAfter')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate(`/join/${normalizedCode}`, true)}
                  className="loteria-btn px-5 py-2.5 rounded-[4px] bg-[#1E6FA8] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wider"
                >
                  {t('host.joinAsPlayer')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/', true)}
                  className="loteria-btn px-5 py-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase tracking-wider"
                >
                  {t('common.backHome')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-screen h-dvh overflow-hidden bg-[#1C1412] select-none"
      onClick={() => {
        audioRef.current?.unlock();
      }}
    >
      {/* Dark grid layer for "Solo Puntos" camera mode */}
      {webcam.cameraStatus === 'active' && camDisplayMode === 'skeleton_only' && (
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

      {/* Persistent <video> element for local or WebRTC phone camera */}
      <video
        ref={camVideoRef}
        playsInline
        muted
        autoPlay
        className={
          webcam.cameraStatus === 'active' && camDisplayMode === 'ar_mirror'
            ? 'pointer-events-none absolute inset-0 h-full w-full object-cover -scale-x-100 opacity-100'
            : 'pointer-events-none fixed left-0 top-0 h-px w-px opacity-0'
        }
      />

      {webcam.cameraStatus === 'active' && camDisplayMode === 'ar_mirror' && (
        <div className="pointer-events-none absolute inset-0 bg-[#1C1412]/28" />
      )}

      {/* Full-bleed 3D Three.js Stage */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

      {/* Full-body 33-pt skeleton overlay (AR Mirror w/ skeleton or Solo Puntos) */}
      <canvas
        ref={skeletonCanvasRef}
        className={`pointer-events-none absolute inset-0 h-full w-full z-10 ${
          webcam.cameraStatus === 'active' &&
          (camDisplayMode === 'skeleton_only' ||
            (camDisplayMode === 'ar_mirror' && camProfile.showBodySkeleton))
            ? 'opacity-100'
            : 'opacity-0'
        }`}
      />

      {/* Top HUD Bar */}
      <header className="fixed top-3.5 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2.5 pointer-events-none">
        <div ref={pinataPickerRef} className="pointer-events-auto relative w-72 sm:w-80">
          {/* Combobox Piñata Selector Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPinataPickerOpen((v) => !v);
            }}
            disabled={!roomState}
            aria-expanded={pinataPickerOpen}
            title={t('host.choosePinataTitle')}
            className="loteria-btn w-full flex items-center gap-2.5 rounded-[6px] bg-[#FBF7EE] text-[#261A16] pl-1.5 pr-3 py-1.5 disabled:opacity-45"
          >
            <div className="w-9 h-9 rounded-[4px] bg-[#F6ECD6] border border-[#261A16]/20 overflow-hidden flex items-center justify-center shrink-0">
              {presetThumbs[currentPreset.id] && (
                <img
                  src={presetThumbs[currentPreset.id]}
                  alt={currentPresetText.name}
                  className="w-8 h-8 object-contain"
                />
              )}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#D91E63] leading-none">
                {t('host.choosePinata')}
              </div>
              <div className="text-xs sm:text-sm font-extrabold tracking-tight leading-tight text-[#261A16] truncate mt-0.5">
                {currentPresetText.name}
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#261A16] shrink-0 transition-transform ${
                pinataPickerOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {(showStageBadge || isTurnRunning) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-[6px] bg-[#FBF7EE] border-2 border-[#261A16] shadow-[2px_2px_0_#261A16] text-[11px] font-semibold text-[#665249]">
              {showStageBadge && (
                <span
                  className={`px-2 py-0.5 rounded-[4px] border-[1.5px] text-[10px] font-extrabold uppercase tracking-wide ${stageBadge.className}`}
                >
                  {t(stageBadge.labelKey)}
                </span>
              )}
              {isTurnRunning && (
                <>
                  <span
                    className={`inline-flex items-center gap-1.5 font-bold ${
                      inStrikeZone ? 'text-[#2A7B4F]' : 'text-[#C82829]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full border border-[#261A16]/40 ${
                        inStrikeZone ? 'bg-[#2A7B4F]' : 'bg-[#F08A1A]'
                      }`}
                    />
                    {isDodging
                      ? t('zone.dodging')
                      : inStrikeZone
                        ? t('zone.inZone')
                        : t('zone.moving')}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#261A16]">
                    <Users className="w-3 h-3" />
                    {connectedCount} {connectedCount === 1 ? t('host.stickOne') : t('host.stickMany')}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Piñata Picker Dropdown */}
          {pinataPickerOpen && roomState && (
            <div
              className="absolute left-0 top-full mt-2 z-30 w-full loteria-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="loteria-card-inner border-[#261A16] p-2.5 max-h-[65dvh] overflow-y-auto space-y-2">
                <div className="flex items-center justify-between px-0.5 pb-1.5 border-b border-[#261A16]/15">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#D91E63]">
                    {t('host.choosePinata')}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-[#665249]">
                    {t('common.designsCount', { count: PINATA_PRESETS.length })}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {PINATA_PRESETS.map((preset) => {
                    const selected = roomState.config.presetId === preset.id;
                    const pText = getPresetText(preset);
                    return (
                      <button
                        key={preset.id}
                        ref={selected ? selectedPresetBtnRef : undefined}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`relative flex flex-col items-center gap-1.5 p-2 rounded-[6px] border-[1.5px] transition ${
                          selected
                            ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                            : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/20 hover:bg-[#F6ECD6] hover:border-[#261A16]'
                        }`}
                      >
                        {selected && (
                          <span className="absolute top-1.5 right-1.5 z-10 w-5 h-5 rounded-full bg-[#E5A91A] border border-[#261A16] flex items-center justify-center text-[#261A16]">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                        <div
                          className={`w-full h-24 rounded-[5px] flex items-center justify-center overflow-hidden ${
                            selected ? 'bg-[#FBF7EE]' : 'bg-[#F6ECD6]'
                          }`}
                        >
                          {presetThumbs[preset.id] && (
                            <img
                              src={presetThumbs[preset.id]}
                              alt={pText.name}
                              className="h-20 w-20 object-contain drop-shadow-[0_4px_8px_rgba(38,26,22,0.18)]"
                            />
                          )}
                        </div>
                        <span className="text-xs font-extrabold leading-tight text-center w-full truncate">
                          {pText.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {roomState?.phase === 'broken' && (
            <button
              type="button"
              onClick={handleRestart}
              className="loteria-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[#2A7B4F] text-[#FBF7EE] hover:bg-[#389462] text-xs font-extrabold uppercase tracking-wide"
            >
              <RotateCcw className="w-4 h-4" />
              {t('host.newBtn')}
            </button>
          )}

          <div
            role="group"
            aria-label={t('host.musicGroupAria')}
            aria-disabled={isMusicLockedForTurn}
            onMouseEnter={() => {
              if (!isMusicLockedForTurn) setMusicHovered(true);
            }}
            onMouseLeave={() => setMusicHovered(false)}
            className={`loteria-btn inline-flex items-center justify-between gap-1 px-2 py-1.5 rounded-[6px] text-xs font-extrabold sm:w-[152px] min-h-[36px] overflow-hidden ${
              isMusicLockedForTurn
                ? 'opacity-50 cursor-not-allowed pointer-events-auto'
                : ''
            } ${
              !bgMusicActivated
                ? `bg-[#E5A91A] text-[#261A16] ${isMusicLockedForTurn ? '' : 'hover:bg-[#F3C54D] animate-pulse'}`
                : bgMusicPaused
                  ? `bg-[#FBF7EE] text-[#C82829] ${isMusicLockedForTurn ? '' : 'hover:bg-[#FCE2E2]'}`
                  : `bg-[#2A7B4F] text-[#FBF7EE] ${isMusicLockedForTurn ? '' : 'hover:bg-[#389462]'}`
            }`}
          >
            {!bgMusicActivated ? (
              <button
                type="button"
                disabled={isMusicLockedForTurn}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleBgMusicPaused();
                }}
                className="w-full inline-flex items-center justify-between gap-1.5 px-0.5 cursor-pointer disabled:cursor-not-allowed"
                title={isMusicLockedForTurn ? t('host.musicTurnLocked') : t('host.musicActivate')}
              >
                <span className="hidden sm:inline truncate">{t('common.music')}</span>
                <Volume2 className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isMusicLockedForTurn}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleBgMusicPaused();
                  }}
                  className="group/pause flex-1 min-w-0 inline-flex items-center justify-between gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                  title={
                    isMusicLockedForTurn
                      ? t('host.musicTurnLocked')
                      : t('host.musicTrackAction', {
                          title: currentTrackTitle,
                          action: bgMusicPaused ? t('host.actionResume') : t('host.actionPause'),
                        })
                  }
                  aria-label={
                    isMusicLockedForTurn
                      ? t('host.musicTurnLocked')
                      : bgMusicPaused
                        ? t('host.musicResume')
                        : t('host.musicPause')
                  }
                >
                  {!bgMusicPaused || (musicHovered && !isMusicLockedForTurn) ? (
                    <span className="flex-1 min-w-0 overflow-hidden text-left">
                      <span className="animate-music-marquee text-[11px] font-extrabold leading-none">
                        <span className="pr-4">{currentTrackTitle} ·</span>
                        <span className="pr-4">{currentTrackTitle} ·</span>
                      </span>
                    </span>
                  ) : (
                    <span className="hidden sm:inline truncate px-0.5">{t('common.music')}</span>
                  )}

                  {musicHovered && !isMusicLockedForTurn ? (
                    <span
                      className={`p-1 rounded-[4px] shrink-0 transition-colors ${
                        bgMusicPaused
                          ? 'bg-[#C82829]/12 text-[#C82829] group-hover/pause:bg-[#F5B8B8] group-hover/pause:text-[#7D1415]'
                          : 'bg-white/15 text-[#FBF7EE] group-hover/pause:bg-[#66CC94] group-hover/pause:text-[#12291C]'
                      }`}
                    >
                      {bgMusicPaused ? (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      )}
                    </span>
                  ) : bgMusicPaused || isMusicLockedForTurn ? (
                    <VolumeX className="w-4 h-4 shrink-0 mr-0.5" />
                  ) : (
                    <Volume2
                      className={`w-4 h-4 shrink-0 mr-0.5 ${
                        roomState?.phase !== 'broken' ? 'animate-music-blink' : ''
                      }`}
                    />
                  )}
                </button>

                {musicHovered && !isMusicLockedForTurn && (
                  <button
                    type="button"
                    disabled={isMusicLockedForTurn}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNextBgTrack();
                    }}
                    className={`p-1 rounded-[4px] shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      bgMusicPaused
                        ? 'bg-[#C82829]/12 text-[#C82829] hover:bg-[#F5B8B8] hover:text-[#7D1415]'
                        : 'bg-white/15 text-[#FBF7EE] hover:bg-[#66CC94] hover:text-[#12291C]'
                    }`}
                    title={t('common.nextTrack')}
                    aria-label={t('common.nextTrack')}
                  >
                    <SkipForward className="w-3.5 h-3.5 fill-current" />
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleQuality();
            }}
            className={`loteria-btn p-2 rounded-[6px] ${
              highQuality
                ? 'bg-[#E5A91A] text-[#261A16] hover:bg-[#F3C54D]'
                : 'bg-[#FBF7EE] text-[#665249] hover:bg-[#F7E3A6] hover:text-[#261A16]'
            }`}
            title={highQuality ? t('host.qualityHdOn') : t('host.qualityHdOff')}
            aria-label={highQuality ? t('host.qualityDisableAria') : t('host.qualityEnableAria')}
          >
            {highQuality ? <Lightbulb className="w-4 h-4" /> : <LightbulbOff className="w-4 h-4" />}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCameraMenuOpen((v) => !v);
              }}
              className={`loteria-btn inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[6px] text-xs font-extrabold ${
                webcam.cameraStatus === 'active'
                  ? 'bg-[#2A7B4F] text-[#FBF7EE] hover:bg-[#389462]'
                  : 'bg-[#FBF7EE] text-[#261A16] hover:bg-[#E3EFF5]'
              }`}
              title={t('host.cameraTitle')}
              aria-label={t('host.cameraTitle')}
            >
              <Camera className="w-4 h-4" />
              <span className="hidden md:inline">{t('host.cameraBtn')}</span>
              {webcam.cameraStatus === 'active' && (
                <span className="w-2 h-2 rounded-full bg-[#FBF7EE] animate-pulse" />
              )}
            </button>

            {cameraMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="loteria-card absolute right-0 top-full mt-2 w-72 z-40"
              >
                <div className="loteria-card-inner border-[#1E6FA8] p-3 space-y-2.5 text-[#261A16]">
                  <div className="flex items-center justify-between border-b border-[#261A16]/15 pb-1.5">
                    <span className="font-display text-sm font-black">{t('host.cameraMenuTitle')}</span>
                    <button
                      type="button"
                      onClick={() => setCameraMenuOpen(false)}
                      className="rounded border border-[#261A16] bg-[#EFE4CC] p-0.5"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Camera source */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                      {t('host.cameraSource')}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      <button
                        type="button"
                        onClick={() => void webcam.startLocalCamera()}
                        className={`loteria-btn inline-flex items-center justify-center gap-1.5 rounded-[4px] py-1.5 px-2 text-xs font-extrabold uppercase ${
                          webcam.cameraSource === 'local' && webcam.cameraStatus === 'active'
                            ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                            : 'bg-[#FBF7EE] text-[#261A16]'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        {t('host.cameraLocal')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCameraMenuOpen(false);
                          void webcam.startRemoteCamera();
                        }}
                        className={`loteria-btn inline-flex items-center justify-center gap-1.5 rounded-[4px] py-1.5 px-2 text-xs font-extrabold uppercase ${
                          webcam.cameraSource === 'remote' && webcam.cameraStatus === 'active'
                            ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                            : 'bg-[#E3EFF5] text-[#261A16]'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        {t('host.cameraPhoneQr')}
                      </button>
                      {webcam.cameraStatus !== 'idle' && (
                        <button
                          type="button"
                          onClick={webcam.stopCamera}
                          className="loteria-btn inline-flex items-center justify-center gap-1.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] py-1.5 px-2 text-xs font-extrabold uppercase"
                        >
                          <CameraOff className="w-3.5 h-3.5" />
                          {t('host.cameraOff')}
                        </button>
                      )}
                    </div>
                  </div>

                  {webcam.cameraError && (
                    <div className="rounded-[4px] border border-[#C82829] bg-[#C82829]/12 px-2 py-1.5 text-[11px] font-bold text-[#9B1C1C]">
                      {webcam.cameraError}
                    </div>
                  )}

                  {/* View mode selector */}
                  {webcam.cameraStatus === 'active' && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                        {t('host.cameraViewMode')}
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            { id: 'stick_only', label: 'Patio + Palo de piñata' },
                            { id: 'pip', label: 'Patio + PiP' },
                            { id: 'ar_mirror', label: 'Espejo AR' },
                            { id: 'skeleton_only', label: 'Solo Puntos' },
                          ] as Array<{ id: PreferredLabView; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCamDisplayMode(opt.id)}
                            className={`rounded-[3px] border border-[#261A16] py-1 text-[10px] font-extrabold uppercase ${
                              camDisplayMode === opt.id
                                ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                                : 'bg-[#FBF7EE] text-[#261A16]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Free-play timed mode toggle */}
                  {roomState && (
                    <label className="flex items-center justify-between gap-2 rounded-[4px] border border-[#261A16] bg-[#F6ECD6] px-2.5 py-1.5 text-[11px] font-bold cursor-pointer">
                      <span>{t('queue.freePlayBtn')}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(roomState.config.freePlayMode)}
                        onChange={(e) => handleUpdateConfig({ freePlayMode: e.target.checked })}
                        className="accent-[#2A7B4F]"
                      />
                    </label>
                  )}

                  {/* Calibration link (preserves active phone/local camera session!) */}
                  <button
                    type="button"
                    onClick={() => {
                      setCameraMenuOpen(false);
                      if (roomState?.code) {
                        onNavigate(
                          `/webcam-lab?returnTo=${encodeURIComponent(`/host/${roomState.code}`)}`,
                        );
                      } else {
                        onNavigate('/webcam-lab');
                      }
                    }}
                    className="loteria-btn w-full inline-flex items-center justify-center gap-1.5 rounded-[4px] bg-[#E5A91A] text-[#261A16] py-1.5 px-2 text-[11px] font-extrabold uppercase"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    {t('host.cameraCalibrate')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setStrikePanelHidden((v) => !v)}
            className={`loteria-btn p-2 rounded-[6px] ${
              !strikePanelHidden
                ? 'bg-[#2A7B4F] text-[#FBF7EE] hover:bg-[#389462]'
                : 'bg-[#FBF7EE] text-[#261A16] hover:bg-[#D4ECDF] hover:text-[#1F5F3D]'
            }`}
            title={t('host.toggleStrikeTitle')}
          >
            <Target className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setQrHidden((v) => !v)}
            className={`loteria-btn p-2 rounded-[6px] ${
              !qrHidden
                ? 'bg-[#1E6FA8] text-[#FBF7EE] hover:bg-[#338BC7]'
                : 'bg-[#FBF7EE] text-[#261A16] hover:bg-[#D5E9F7] hover:text-[#1E6FA8]'
            }`}
            title={t('host.toggleQrTitle')}
          >
            <QrCode className="w-4 h-4" />
          </button>

          <LanguageToggleButton variant="toolbar" />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHelpOpen(true);
            }}
            className="loteria-btn p-2 rounded-[6px] bg-[#FBF7EE] text-[#1E6FA8] hover:bg-[#D5E9F7]"
            title={t('host.helpTitle')}
            aria-label={t('host.helpTitle')}
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setGalleryOpen(true);
            }}
            className="loteria-btn p-2 rounded-[6px] bg-[#D91E63] text-[#FBF7EE] hover:bg-[#EB4783]"
            title={t('host.settingsTitle')}
            aria-label={t('host.settingsTitle')}
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCloseConfirmOpen(true);
            }}
            className="loteria-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] bg-[#FBF7EE] text-[#C82829] hover:bg-[#FCE2E2] text-xs font-extrabold"
            title={t('host.closeRoomTitle')}
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">{t('host.closeRoom')}</span>
          </button>
        </div>
      </header>

      {/* Center Floating Impact Callouts (Kermés & Lotería Stamps) */}
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        {callouts.map((c) => {
          const isDarkBg = c.color === '#C82829';
          return (
            <div
              key={c.id}
              className="animate-float-pop absolute left-1/2 top-[34%] text-center whitespace-nowrap"
            >
              <div
                className="inline-block font-display text-3xl sm:text-5xl font-black tracking-tight px-5 py-1.5 rounded-md border-[3px] border-[#261A16] shadow-[5px_5px_0_#261A16]"
                style={{
                  backgroundColor: c.color,
                  color: isDarkBg ? '#FBF7EE' : '#261A16',
                }}
              >
                {c.text}
              </div>
              <div className="block mt-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#261A16] bg-[#FBF7EE] border-2 border-[#261A16] px-3 py-0.5 rounded-[4px] shadow-[2px_2px_0_#261A16]">
                  {c.subtext}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating Round Intro Banner ("¡Listos! Vamos a comenzar!" + 5->0 countdown) */}
      {roomState && roomState.roundIntroEndsAt !== null && (
        <RoundIntroBanner
          roundIntroEndsAt={roomState.roundIntroEndsAt}
          firstPlayerName={activePlayerInfo?.name ?? null}
          firstPlayerColor={activePlayerInfo?.color ?? null}
        />
      )}

      {/* Custom YouTube Turn Song Player (mounted only when host selects a custom YouTube URL) */}
      {roomState && !isDefaultLocalTurnSong && (
        <YouTubeSongPlayer
          ref={ytPlayerRef}
          videoId={roomState.config.turnYoutubeVideoId}
          active={
            roomState.phase === 'playing' &&
            ((roomState.turnActive && roomState.turnEndsAt !== null) || roomState.turnSongOutro)
          }
          muted={false}
          onDurationKnown={handleSongDurationKnown}
          onProgress={(currentSec, durationSec) => setSongProgress({ currentSec, durationSec })}
          onSongEnded={handleSongEnded}
        />
      )}

      {/* Turn Queue & Participant Roster Overlay (bottom-left) */}
      {roomState && (
        <TurnOverlay
          roomState={roomState}
          songProgress={songProgress}
          onStartRound={handleStartRound}
          onStartTurn={handleStartTurn}
          onEndTurn={handleEndTurn}
          onSelectPlayer={handleSelectPlayer}
          onRemovePlayer={handleRemovePlayer}
          onRequestRestartRound={() => setRestartConfirmOpen(true)}
          onToggleFreePlay={(freePlayMode) => handleUpdateConfig({ freePlayMode })}
          cameraActive={webcam.cameraStatus === 'active'}
        />
      )}

      {/* Bottom-right Camera PiP & live clutch pill (avoids overlapping TurnOverlay on bottom-left) */}
      {webcam.cameraStatus === 'active' && (
        <div className="fixed bottom-5 right-5 z-20 flex flex-col items-end gap-2 pointer-events-none">
          {camDisplayMode === 'pip' && (
            <div className="loteria-card w-56 sm:w-64 pointer-events-auto">
              <div className="loteria-card-inner border-[#1E6FA8] p-1.5">
                <div className="relative overflow-hidden rounded-[2px] border border-[#261A16] bg-[#1C1412]">
                  <canvas ref={pipCanvasRef} width={320} height={240} className="block w-full h-auto" />
                  <div className="absolute bottom-1 right-1 rounded bg-[#261A16]/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#E5A91A]">
                    {webcam.telemetry.fps} FPS
                  </div>
                </div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[#261A16] px-2.5 py-1 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0_#261A16] ${
                webcam.telemetry.clutched
                  ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                  : 'bg-[#FBF7EE] text-[#665249]'
              }`}
            >
              {webcam.telemetry.clutched ? (
                <Unlock className="w-3 h-3" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              {webcam.telemetry.clutched ? 'PALO DE PIÑATA ACTIVO' : 'PALO DE PIÑATA BLOQUEADO'}
            </div>
            <div className="inline-flex items-center gap-1 rounded-[4px] border-2 border-[#261A16] bg-[#1E6FA8] px-2 py-1 font-mono text-[10px] font-bold uppercase text-[#FBF7EE] shadow-[2px_2px_0_#261A16]">
              <span>{webcam.cameraSource === 'remote' ? 'QR' : 'CAM'}</span>
              <span>{webcam.telemetry.fps}</span>
            </div>
          </div>
        </div>
      )}

      {/* Remote Phone Camera QR Modal (WebRTC) */}
      {webcam.qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1412]/70 p-4">
          <div className="loteria-card w-full max-w-sm">
            <div className="loteria-card-inner border-[#1E6FA8] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-black leading-tight text-[#261A16]">
                    {t('host.cameraPhoneQr')}
                  </h2>
                  <p className="text-[11px] font-bold text-[#665249]">
                    {webcam.remoteStatus === 'connecting'
                      ? 'Conectando video WebRTC...'
                      : webcam.remoteStatus === 'connected'
                        ? '¡Conectado! Cargando MediaPipe...'
                        : webcam.remoteStatus === 'error'
                          ? 'Revisa la conexión e intenta de nuevo.'
                          : 'Escanea este QR con tu iPhone o Android.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => webcam.setQrOpen(false)}
                  className="rounded border border-[#261A16] bg-[#EFE4CC] p-1 text-[#261A16]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col items-center justify-center rounded-[4px] border-2 border-[#261A16] bg-[#FBF7EE] p-3">
                {webcam.remoteQrDataUrl ? (
                  <img
                    src={webcam.remoteQrDataUrl}
                    alt="QR cámara remota"
                    className="h-48 w-48 rounded-[2px]"
                  />
                ) : (
                  <div className="flex h-48 w-48 items-center justify-center font-mono text-xs text-[#665249]">
                    Generando QR...
                  </div>
                )}
                {webcam.remoteSessionId && (
                  <div className="mt-2 font-mono text-xs font-bold tracking-widest text-[#1E6FA8]">
                    SESIÓN {webcam.remoteSessionId}
                  </div>
                )}
              </div>

              {webcam.qrNeedsHttpsWarning && (
                <div className="space-y-1.5 rounded-[4px] border-2 border-[#F08A1A] bg-[#F08A1A]/15 p-2.5 text-[11px]">
                  <div className="font-extrabold text-[#261A16]">
                    Safari exige HTTPS para usar la cámara
                  </div>
                  <p className="text-[#665249]">
                    Abre esta sala desde tu URL HTTPS o pégala aquí:
                  </p>
                  <input
                    type="url"
                    value={webcam.publicOrigin}
                    onChange={(e) => webcam.setPublicOrigin(e.target.value)}
                    placeholder="https://tu-tunel.trycloudflare.com"
                    className="w-full rounded-[3px] border border-[#261A16] bg-white px-2 py-1 font-mono text-[11px] text-[#261A16]"
                  />
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={webcam.handleCopySenderLink}
                  disabled={!webcam.remoteSenderUrl}
                  className="loteria-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-[4px] border-2 border-[#261A16] bg-[#EFE4CC] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#261A16] disabled:opacity-50"
                >
                  {webcam.linkCopied ? (
                    <Check className="h-3.5 w-3.5 text-[#2A7B4F]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {webcam.linkCopied ? 'Copiado' : 'Copiar link'}
                </button>
                <button
                  type="button"
                  onClick={webcam.stopCamera}
                  className="loteria-btn rounded-[4px] border-2 border-[#261A16] bg-[#C82829] px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-[#FBF7EE]"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top-Right Floating Stack: Strike Zone Panel + Compact QR Card */}
      {roomState && (
        <div className="fixed top-20 right-5 z-20 flex flex-col items-end gap-2.5 pointer-events-none max-h-[calc(100dvh-6rem)] overflow-y-auto">
          {roomState.phase !== 'broken' && !strikePanelHidden && (
            <StrikeZonePanel
              mode={roomState.config.strikeZoneMode ?? 'classic'}
              turnActive={roomState.turnActive}
              onChangeMode={(strikeZoneMode) => handleUpdateConfig({ strikeZoneMode })}
              onShufflePositions={handleShuffleStrikeZones}
              onClose={() => setStrikePanelHidden(true)}
            />
          )}

          {/* Compact QR Card — Lotería Card 54 · LA SALA */}
          {!qrHidden && !qrExpanded && (
            <aside className="w-56 loteria-card pointer-events-auto">
          <div className="loteria-card-inner border-[#1E6FA8] p-2.5 space-y-2 relative">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider leading-tight text-[#1E6FA8] flex items-center gap-1">
                <span className="font-mono text-[#261A16]">54</span>
                <Link2 className="w-3 h-3 shrink-0" />
                {t('host.qrCardTitle')}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setQrExpanded(true)}
                  className="p-1 rounded hover:bg-[#EFE4CC] text-[#261A16] shrink-0 transition"
                  title={t('host.qrExpand')}
                  aria-label={t('host.qrExpand')}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setQrHidden(true)}
                  className="p-1 rounded hover:bg-[#EFE4CC] text-[#261A16] shrink-0 transition"
                  title={t('host.qrHide')}
                  aria-label={t('host.qrHide')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {qrDataUrl && (
              <div className="bg-white rounded-[4px] border-[1.5px] border-[#261A16] p-1.5">
                <img
                  src={qrDataUrl}
                  alt={t('host.qrAlt')}
                  className="w-full h-auto"
                />
              </div>
            )}

            <div className="kermes-perf pt-1.5 text-center">
              <div className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#665249]">
                {t('host.qrPinLabel')}
              </div>
              <div className="text-xl font-bold font-mono tracking-[0.14em] text-[#261A16]">
                {formattedPin}
              </div>
              <div className="text-[10px] font-medium text-[#665249]">
                {t('host.qrSub')}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopyLink();
                }}
                className={`loteria-btn flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-[4px] text-[10px] font-extrabold uppercase tracking-wide ${
                  linkCopied
                    ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                    : 'bg-[#1E6FA8] text-[#FBF7EE]'
                }`}
              >
                {linkCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {linkCopied ? t('common.copied') : t('common.copyLink')}
              </button>
              {canNativeShare && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleShareLink();
                  }}
                  className="loteria-btn p-1.5 rounded-[4px] bg-[#E5A91A] text-[#261A16]"
                  title={t('host.shareTitle')}
                  aria-label={t('host.shareTitle')}
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openHostRemoteQr();
              }}
              className="loteria-btn w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-[10px] font-extrabold uppercase tracking-wide"
              title={t('host.remoteQrBtnTitle')}
            >
              <Smartphone className="w-3 h-3 text-[#D91E63]" />
              {t('host.remoteQrBtn')}
            </button>
          </div>
            </aside>
          )}
        </div>
      )}

      {/* Expanded Fullscreen QR Modal for Big TV / Party Room */}
      {roomState && qrExpanded && (
        <div
          className="fixed inset-0 z-40 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setQrExpanded(false)}
        >
          <div
            className="w-full max-w-sm loteria-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="loteria-card-inner border-[#1E6FA8] p-5 text-center space-y-4 relative">
              <span className="absolute top-2.5 left-3 font-mono text-xs font-bold text-[#261A16]">
                54
              </span>
              <div className="flex items-center justify-between gap-2 pl-6">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#1E6FA8] text-left leading-snug">
                  {t('host.qrModalTitle')}
                </span>
                <button
                  type="button"
                  onClick={() => setQrExpanded(false)}
                  className="p-1.5 rounded-[4px] bg-[#EFE4CC] hover:bg-[#E5A91A] border border-[#261A16] text-[#261A16] shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {qrDataUrl && (
                <div className="bg-white rounded-[6px] border-2 border-[#261A16] p-3">
                  <img src={qrDataUrl} alt={t('host.qrBigAlt')} className="w-full h-auto" />
                </div>
              )}
              <div className="kermes-perf pt-3">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#665249]">
                  {t('host.qrPinShort')}
                </div>
                <div className="text-4xl font-bold font-mono tracking-[0.16em] text-[#261A16] mt-0.5">
                  {formattedPin}
                </div>
                <div className="text-[11px] font-mono text-[#1E6FA8] mt-1.5 break-all">
                  {joinUrl}
                </div>
                <div className="text-[11px] font-semibold text-[#665249] mt-1">
                  {t('host.qrModalSub')}
                </div>
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className={`loteria-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] text-xs font-extrabold uppercase ${
                    linkCopied
                      ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                      : 'bg-[#1E6FA8] text-[#FBF7EE]'
                  }`}
                >
                  {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {linkCopied ? t('common.copied') : t('common.copyLink')}
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleShareLink()}
                    className="loteria-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {t('common.share')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQrExpanded(false)}
                  className="loteria-btn inline-flex items-center gap-1 px-3 py-2 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  {t('common.close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Private Single-Use Host Remote QR Modal (Option B) */}
      {roomState && remoteQrOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setRemoteQrOpen(false)}
        >
          <div
            className="w-full max-w-sm loteria-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="loteria-card-inner border-[#D91E63] p-5 text-center space-y-3.5 relative">
              <div className="flex items-start justify-between gap-2">
                <div className="text-left">
                  <span className="kermes-stamp inline-flex items-center gap-1 px-2 py-0.5 bg-[#D91E63] text-[#FBF7EE] text-[9px] font-extrabold uppercase tracking-wider mb-1">
                    <Smartphone className="w-3 h-3" />
                    {t('host.remoteModalBadge')}
                  </span>
                  <h3 className="font-display text-xl font-black text-[#261A16] leading-tight">
                    {t('host.remoteModalTitle')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRemoteQrOpen(false)}
                  className="p-1.5 rounded-[4px] bg-[#EFE4CC] hover:bg-[#E5A91A] border border-[#261A16] text-[#261A16] shrink-0 transition"
                  aria-label={t('host.remoteModalCloseAria')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[11px] text-[#665249] leading-relaxed text-left">
                {t('host.remoteModalDesc1')}{' '}
                <strong className="text-[#261A16]">{t('host.remoteModalDescStrong')}</strong>{' '}
                {t('host.remoteModalDesc2')}{' '}
                <strong className="text-[#C82829]">{t('host.remoteModalWarn')}</strong>
              </p>

              {remoteQrLoading ? (
                <div className="h-56 rounded-[6px] border-2 border-dashed border-[#261A16]/35 bg-[#F6ECD6] flex items-center justify-center text-xs font-bold text-[#665249]">
                  {t('host.remoteQrLoading')}
                </div>
              ) : remoteQrError ? (
                <div className="rounded-[6px] border-2 border-[#C82829] bg-[#C82829]/12 p-4 text-xs font-bold text-[#9B1C1C]">
                  {remoteQrError}
                </div>
              ) : remoteQrDataUrl ? (
                <div className="bg-white rounded-[6px] border-2 border-[#261A16] p-3">
                  <img
                    src={remoteQrDataUrl}
                    alt={t('host.remoteQrAlt')}
                    className="w-full h-auto"
                  />
                </div>
              ) : null}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={openHostRemoteQr}
                  disabled={remoteQrLoading}
                  className="loteria-btn flex-1 py-2 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase disabled:opacity-50"
                >
                  {t('host.remoteQrRegen')}
                </button>
                <button
                  type="button"
                  onClick={() => setRemoteQrOpen(false)}
                  className="loteria-btn px-4 py-2 rounded-[4px] bg-[#D91E63] text-[#FBF7EE] text-xs font-extrabold uppercase"
                >
                  {t('common.done')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Close Room Confirmation Modal */}
      {closeConfirmOpen && roomState && (
        <div
          className="fixed inset-0 z-50 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !closingRoom && setCloseConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm loteria-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="loteria-card-inner border-[#C82829] p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-md bg-[#C82829]/12 border-2 border-[#C82829] mx-auto flex items-center justify-center text-[#C82829]">
                <LogOut className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-black text-[#261A16]">
                  {t('host.closeModalTitle')}
                </h2>
                <p className="text-xs text-[#665249] leading-relaxed">
                  {t('host.closeModalBodyBefore')}{' '}
                  <strong className="font-mono text-[#261A16] bg-[#E5A91A]/40 px-1 rounded">
                    {formattedPin}
                  </strong>
                  {t('host.closeModalBodyAfter')}
                </p>
              </div>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={closingRoom}
                  onClick={() => setCloseConfirmOpen(false)}
                  className="loteria-btn flex-1 py-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase disabled:opacity-50"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={closingRoom}
                  onClick={handleConfirmCloseRoom}
                  className="loteria-btn flex-1 py-2.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase disabled:opacity-50"
                >
                  {closingRoom ? t('host.closing') : t('host.closeConfirm')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Piñata Styles & Rules Modal */}
      {galleryOpen && roomState && (
        <PinataGallery
          config={roomState.config}
          onUpdateConfig={handleUpdateConfig}
          onClose={() => setGalleryOpen(false)}
          bgMusicPaused={bgMusicPaused}
          bgMusicDisabled={isMusicLockedForTurn}
          onToggleBgMusicPaused={toggleBgMusicPaused}
          currentTrackIndex={currentTrackIndex}
          onSelectPlaylistTrack={(idx) => {
            if (isMusicLockedForTurn) return;
            audioRef.current?.setMuted(false);
            audioRef.current?.setBgMusicMode('playlist');
            audioRef.current?.unlock();
            audioRef.current?.selectPlaylistTrack(idx);
            setBgMusicPaused(false);
            setBgMusicActivated(true);
          }}
          onOpenRemoteQr={openHostRemoteQr}
        />
      )}

      {/* Victory Summary Modal after candy explosion */}
      {showVictoryModal && roomState && roomState.phase === 'broken' && (
        <VictoryModal
          roomState={roomState}
          onPlayAgain={handleRestart}
          onOpenGallery={() => {
            setShowVictoryModal(false);
            handleRestart();
            setGalleryOpen(true);
          }}
        />
      )}

      {/* Floating Help Guide Modal (Host) */}
      {helpOpen && <HelpGuideModal audience="host" onClose={() => setHelpOpen(false)} />}

      {/* Restart Round Confirmation Modal (Host) */}
      {restartConfirmOpen && roomState && (
        <RestartRoundConfirmModal
          onCancel={() => setRestartConfirmOpen(false)}
          onConfirm={() => {
            setRestartConfirmOpen(false);
            handleRestart();
          }}
        />
      )}
    </div>
  );
};
