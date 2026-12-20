import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Hand,
  HelpCircle,
  LogOut,
  Music2,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Sun,
  Users,
  Vibrate,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  ROUND_INTRO_COUNTDOWN_SEC,
  STICK_COLORS,
  formatRoomCode,
  normalizeRoomCode,
  type CheckRoomAck,
  type FeedbackSound,
  type HitResultPayload,
  type HostMusicControlPayload,
  type HostMusicStatePayload,
  type HostRemoteAuthAck,
  type JoinPlayerAck,
  type PinataConfig,
  type RoomClosedPayload,
  type RoomState,
  type SwingPayload,
} from '../../../shared/types';
import { getSocket } from '../lib/socket';
import { LoteriaStickArt, PapelPicadoBanner } from '../components/FestiveDecor';
import { HelpGuideModal } from '../components/HelpGuideModal';
import { LanguageToggleButton } from '../components/LanguageToggleButton';
import { useI18n, type TranslationKey } from '../i18n';
import { DesktopGuestStage } from './DesktopGuestStage';
import { HostRemoteView } from './HostRemoteView';
import { MobileFeedbackEngine } from './hapticAudio';
import {
  MobileSensorController,
  type SensorSensitivity,
  type SensorStatus,
} from './sensorEngine';
import { ScreenWakeLockManager } from './wakeLock';

interface MobileViewProps {
  initialRoomCode: string;
  initialPair?: { playerId: string; pairToken: string } | null;
  initialHostRemoteToken?: string | null;
  onNavigateHome?: () => void;
}

const SOUND_OPTIONS: Array<{ id: FeedbackSound; labelKey: TranslationKey; emoji: string }> = [
  { id: 'boxing_bell', labelKey: 'sound.bellLong', emoji: '🔔' },
  { id: 'party_horn', labelKey: 'sound.hornLong', emoji: '🎺' },
  { id: 'cowbell', labelKey: 'sound.cowbell', emoji: '🥁' },
];

export const MobileView: React.FC<MobileViewProps> = ({
  initialRoomCode,
  initialPair = null,
  initialHostRemoteToken = null,
  onNavigateHome,
}) => {
  const { t, translateServerError } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const translateServerErrorRef = useRef(translateServerError);
  translateServerErrorRef.current = translateServerError;
  const isTouchDevice = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    [],
  );

  const [roomCode, setRoomCode] = useState(() => normalizeRoomCode(initialRoomCode).slice(0, 8));
  const [roomPreview, setRoomPreview] = useState<CheckRoomAck | null>(null);
  const [activePair, setActivePair] = useState<{ playerId: string; pairToken: string } | null>(
    initialPair,
  );
  const [pairToken, setPairToken] = useState<string | null>(initialPair?.pairToken ?? null);
  // True when this device joined through a personal QR (it acts as the phone controller)
  const [pairedAsMobile, setPairedAsMobile] = useState(false);
  const [name, setName] = useState(() => localStorage.getItem('pinata_player_name') || '');
  const [color, setColor] = useState(
    () => localStorage.getItem('pinata_player_color') || STICK_COLORS[Math.floor(Math.random() * STICK_COLORS.length)],
  );
  const [feedbackSound, setFeedbackSound] = useState<FeedbackSound>('boxing_bell');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrateEnabled, setVibrateEnabled] = useState(true);
  const [sensitivity, setSensitivity] = useState<SensorSensitivity>('normal');

  const [playerId, setPlayerId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [sensorStatus, setSensorStatus] = useState<SensorStatus>('idle');
  const [hasGyroSignal, setHasGyroSignal] = useState(false);
  const [spacePulse, setSpacePulse] = useState(false);
  const [motionLevel, setMotionLevel] = useState(0);
  const [lastOutcome, setLastOutcome] = useState<HitResultPayload | null>(null);
  const [flashColor, setFlashColor] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [socketConnected, setSocketConnected] = useState(() => getSocket().connected);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const remoteStorageKey = useMemo(() => {
    const clean = normalizeRoomCode(roomCode);
    return clean ? `pinata_host_remote_${clean}` : '';
  }, [roomCode]);
  const [isHostRemote, setIsHostRemote] = useState(false);
  const [hostRemoteLoading, setHostRemoteLoading] = useState(() => {
    if (initialHostRemoteToken) return true;
    const clean = normalizeRoomCode(initialRoomCode);
    if (!clean || typeof window === 'undefined') return false;
    try {
      return Boolean(window.sessionStorage.getItem(`pinata_host_remote_${clean}`));
    } catch {
      return false;
    }
  });
  const [hostRemoteError, setHostRemoteError] = useState<string | null>(null);
  const [hostMusicState, setHostMusicState] = useState<HostMusicStatePayload>(() => ({
    roomCode: normalizeRoomCode(initialRoomCode),
    paused: false,
    currentTrackIndex: 0,
    unlocked: false,
  }));
  const pendingHostPairTokenRef = useRef<string | null>(initialHostRemoteToken);
  const hostRemoteTokenRef = useRef<string | null>(
    (() => {
      if (typeof window === 'undefined') return null;
      const clean = normalizeRoomCode(initialRoomCode);
      if (!clean) return null;
      try {
        return window.sessionStorage.getItem(`pinata_host_remote_${clean}`);
      } catch {
        return null;
      }
    })(),
  );
  const isHostRemoteRef = useRef(false);
  isHostRemoteRef.current = isHostRemote;

  const feedbackRef = useRef<MobileFeedbackEngine | null>(null);
  const sensorRef = useRef<MobileSensorController | null>(null);
  const wakeLockRef = useRef<ScreenWakeLockManager | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastSpaceSwingRef = useRef(0);
  const spacePulseTimerRef = useRef<number | null>(null);
  const prevIsMyTurnRef = useRef(false);
  const sessionRef = useRef<{
    roomCode: string;
    playerId: string;
    pairToken: string;
    name: string;
    color: string;
  } | null>(null);
  const myLinkedDevicesRef = useRef(1);
  const hasGyroSignalRef = useRef(false);
  hasGyroSignalRef.current = hasGyroSignal;

  const showGyroControls = hasGyroSignal || isTouchDevice;
  // Desktop guests see the live 3D patio; phones keep the fixed lightweight controller
  const desktopStageMode = !isTouchDevice && !pairedAsMobile;
  const desktopStageModeRef = useRef(desktopStageMode);
  desktopStageModeRef.current = desktopStageMode;

  const myLinkedDevices = useMemo(() => {
    if (!roomState || !playerId) return 1;
    return roomState.players.find((p) => p.id === playerId)?.linkedDevices ?? 1;
  }, [roomState, playerId]);
  myLinkedDevicesRef.current = myLinkedDevices;

  const pairUrl = useMemo(() => {
    if (!roomState?.code || !playerId || !pairToken || typeof window === 'undefined') return '';
    return `${window.location.origin}/join/${roomState.code}?pair=${encodeURIComponent(
      `${playerId}.${pairToken}`,
    )}`;
  }, [roomState?.code, playerId, pairToken]);

  if (!feedbackRef.current) {
    feedbackRef.current = new MobileFeedbackEngine();
  }
  if (!wakeLockRef.current) {
    wakeLockRef.current = new ScreenWakeLockManager((active) => setWakeLockActive(active));
  }

  const isSelectedNext = useMemo(() => {
    if (!roomState || !playerId) return false;
    return roomState.phase !== 'broken' && roomState.activePlayerId === playerId;
  }, [roomState, playerId]);

  const isMyTurn = useMemo(() => {
    if (!roomState || !playerId) return false;
    return roomState.phase === 'playing' && roomState.activePlayerId === playerId && roomState.turnActive;
  }, [roomState, playerId]);
  const isMyTurnRef = useRef(isMyTurn);
  isMyTurnRef.current = isMyTurn;

  useEffect(() => {
    if (!isMyTurn && !roomState?.roundIntroEndsAt && !roomState?.turnSongOutro) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [isMyTurn, roomState?.roundIntroEndsAt, roomState?.turnSongOutro]);

  const queuePosition = useMemo(() => {
    if (!roomState || !playerId) return -1;
    const connected = roomState.players.filter((p) => p.connected);
    const activeIdx = connected.findIndex((p) => p.id === roomState.activePlayerId);
    const myIdx = connected.findIndex((p) => p.id === playerId);
    if (myIdx === -1) return -1;
    if (activeIdx === -1) return myIdx;
    return (myIdx - activeIdx + connected.length) % connected.length;
  }, [roomState, playerId]);

  const activePlayerName = useMemo(() => {
    if (!roomState?.activePlayerId) return null;
    return roomState.players.find((p) => p.id === roomState.activePlayerId)?.name ?? null;
  }, [roomState]);

  const secondsRemaining = useMemo(() => {
    if (!roomState?.turnEndsAt || !roomState.turnActive) return null;
    return Math.max(0, Math.ceil((roomState.turnEndsAt - clockNow) / 1000));
  }, [roomState?.turnEndsAt, roomState?.turnActive, clockNow]);

  const songProgressPct = useMemo(() => {
    if (!roomState?.turnStartedAt || !roomState.turnEndsAt || !roomState.turnActive) return 0;
    const total = Math.max(1000, roomState.turnEndsAt - roomState.turnStartedAt);
    const elapsed = Math.max(0, clockNow - roomState.turnStartedAt);
    return Math.min(100, (elapsed / total) * 100);
  }, [roomState?.turnStartedAt, roomState?.turnEndsAt, roomState?.turnActive, clockNow]);

  const sendSwingRef = useRef<(swing: SwingPayload) => void>(() => {});
  sendSwingRef.current = (swing: SwingPayload) => {
    if (!roomState || !playerId || roomState.phase !== 'playing') return;
    if (roomState.activePlayerId !== playerId || !roomState.turnActive) return;

    const socket = getSocket();
    socket.emit('controller:swing', {
      roomCode: roomState.code,
      playerId,
      swing,
    });
  };

  useEffect(() => {
    feedbackRef.current?.setPreferences({ soundEnabled, vibrateEnabled });
  }, [soundEnabled, vibrateEnabled]);

  useEffect(() => {
    sensorRef.current?.setSensitivity(sensitivity);
  }, [sensitivity]);

  // Notify player when it becomes their turn
  useEffect(() => {
    if (isMyTurn && !prevIsMyTurnRef.current) {
      feedbackRef.current?.playTurnReady();
    }
    prevIsMyTurnRef.current = isMyTurn;
  }, [isMyTurn]);

  // Live room check preview on the Join screen
  useEffect(() => {
    if (playerId && roomState) return;
    const clean = normalizeRoomCode(roomCode);
    if (clean.length < 4) {
      setRoomPreview(null);
      return;
    }

    let cancelled = false;
    const socket = getSocket();
    const timer = window.setTimeout(() => {
      if (!socket.connected) socket.connect();
      const runCheck = () => {
        socket.emit('room:check', clean, (ack: CheckRoomAck) => {
          if (!cancelled) {
            setRoomPreview(ack);
          }
        });
      };
      if (socket.connected) {
        runCheck();
      } else {
        socket.once('connect', runCheck);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [roomCode, playerId, roomState]);

  // Keyboard / on-screen strike shared by the Spacebar and the desktop strike button
  const triggerKeyboardStrikeRef = useRef<() => void>(() => {});
  triggerKeyboardStrikeRef.current = () => {
    if (!isMyTurnRef.current) return;
    const now = performance.now();
    if (now - lastSpaceSwingRef.current < 280) return;
    lastSpaceSwingRef.current = now;
    feedbackRef.current?.unlock();
    const power = Number((0.62 + Math.random() * 0.36).toFixed(2));
    const dirX = Math.random() > 0.5 ? 0.82 : -0.82;
    setSpacePulse(true);
    setMotionLevel(Math.min(1, power));
    if (spacePulseTimerRef.current !== null) {
      window.clearTimeout(spacePulseTimerRef.current);
    }
    spacePulseTimerRef.current = window.setTimeout(() => {
      setSpacePulse(false);
      setMotionLevel(0);
      spacePulseTimerRef.current = null;
    }, 160);
    sendSwingRef.current({
      power,
      dirX,
      dirY: -0.15,
      peakOmega: Math.round(power * 620),
      peakAccel: Number((power * 27).toFixed(1)),
      source: 'keyboard',
      timestamp: now,
    });
  };

  // Desktop / Meet-Zoom Spacebar swing handler when it is this player's turn
  useEffect(() => {
    if (!isMyTurn || helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
      e.preventDefault();
      if (e.repeat) return;
      triggerKeyboardStrikeRef.current();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isMyTurn, helpOpen]);

  // Authenticate Host Remote when arriving via private ?hostRemote=... QR or saved sessionStorage token
  useEffect(() => {
    const cleanCode = normalizeRoomCode(roomCode);
    if (!cleanCode) return;
    const pairTok = pendingHostPairTokenRef.current;
    const savedTok = hostRemoteTokenRef.current;
    if (!pairTok && !savedTok) return;

    const socket = getSocket();
    const authenticate = () => {
      const nextPair = pendingHostPairTokenRef.current;
      const nextSaved = hostRemoteTokenRef.current;
      if (!nextPair && !nextSaved) return;
      socket.emit(
        'host:auth_remote',
        {
          roomCode: cleanCode,
          pairToken: nextPair || undefined,
          remoteToken: nextPair ? undefined : nextSaved || undefined,
        },
        (ack: HostRemoteAuthAck) => {
          setHostRemoteLoading(false);
          if (!ack?.ok || !ack.state || !ack.remoteToken) {
            pendingHostPairTokenRef.current = null;
            hostRemoteTokenRef.current = null;
            try {
              if (remoteStorageKey) window.sessionStorage.removeItem(remoteStorageKey);
            } catch {
              // ignore
            }
            setIsHostRemote(false);
            setHostRemoteError(
              ack?.error
                ? translateServerErrorRef.current(ack.error)
                : tRef.current('mobile.hostAuthFail'),
            );
            if (initialHostRemoteToken) {
              window.history.replaceState({}, '', `/join/${cleanCode}`);
            }
            return;
          }
          pendingHostPairTokenRef.current = null;
          hostRemoteTokenRef.current = ack.remoteToken;
          try {
            if (remoteStorageKey) {
              window.sessionStorage.setItem(remoteStorageKey, ack.remoteToken);
            }
          } catch {
            // ignore
          }
          setHostRemoteError(null);
          setIsHostRemote(true);
          setRoomState(ack.state);
          if (ack.musicState) setHostMusicState(ack.musicState);
          void wakeLockRef.current?.enable();
          if (initialHostRemoteToken) {
            window.history.replaceState({}, '', `/join/${ack.state.code}`);
          }
        },
      );
    };

    const onMusicState = (next: HostMusicStatePayload) => {
      setHostMusicState(next);
    };

    socket.on('connect', authenticate);
    socket.on('host:music_state', onMusicState);
    if (!socket.connected) {
      socket.connect();
    } else {
      authenticate();
    }

    return () => {
      socket.off('connect', authenticate);
      socket.off('host:music_state', onMusicState);
    };
  }, [roomCode, remoteStorageKey, initialHostRemoteToken]);

  // Socket listeners + automatic resync when phone unlocks / reconnects
  useEffect(() => {
    const socket = getSocket();

    const syncSession = () => {
      const sess = sessionRef.current;
      if (!sess || !socket.connected) return;
      socket.emit(
        'player:join',
        {
          roomCode: sess.roomCode,
          name: sess.name,
          color: sess.color,
          existingPlayerId: sess.playerId,
          pairToken: sess.pairToken,
        },
        (ack: JoinPlayerAck) => {
          if (!ack?.ok || !ack.state || !ack.playerId) {
            // Room no longer exists (e.g., host restarted) -> return cleanly to Join screen
            sessionRef.current = null;
            setPairToken(null);
            setPairedAsMobile(false);
            void wakeLockRef.current?.disable();
            sensorRef.current?.stop();
            setSensorStatus('idle');
            setHasGyroSignal(false);
            setPlayerId(null);
            setRoomState(null);
            setJoinError(
              ack?.error
                ? translateServerErrorRef.current(ack.error)
                : tRef.current('mobile.roomClosedRescan'),
            );
            return;
          }
          const nextToken = ack.pairToken || sess.pairToken;
          sessionRef.current = {
            ...sess,
            playerId: ack.playerId,
            pairToken: nextToken,
            name: ack.playerName || sess.name,
            color: ack.playerColor || sess.color,
          };
          setPairToken(nextToken);
          setPlayerId(ack.playerId);
          if (ack.playerName) setName(ack.playerName);
          if (ack.playerColor) setColor(ack.playerColor);
          setRoomState(ack.state);
        },
      );
    };

    const onConnect = () => {
      setSocketConnected(true);
      syncSession();
    };

    const onDisconnect = () => {
      setSocketConnected(false);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && sessionRef.current) {
        sensorRef.current?.refreshListener();
        if (socket.connected) {
          syncSession();
        } else {
          socket.connect();
        }
      }
    };

    const onRoomState = (next: RoomState) => {
      setRoomState(next);
      // If this player was removed by the host, exit player role cleanly (keeping Host Remote active!)
      const sess = sessionRef.current;
      if (sess && !next.players.some((p) => p.id === sess.playerId)) {
        sessionRef.current = null;
        setPairToken(null);
        setPairedAsMobile(false);
        sensorRef.current?.stop();
        setSensorStatus('idle');
        setHasGyroSignal(false);
        setPlayerId(null);
        if (!isHostRemoteRef.current) {
          void wakeLockRef.current?.disable();
          setRoomState(null);
          setJoinError(tRef.current('mobile.removedNotice'));
        }
      }
    };

    const onHitResult = (result: HitResultPayload) => {
      if (!playerId || result.playerId !== playerId) return;
      setLastOutcome(result);

      // Avoid double audio echo when both laptop and mobile are linked to the same turn.
      // In desktop stage mode the 3D stage plays the piñata impact sound itself.
      let shouldPlayAudio = !desktopStageModeRef.current;
      if (shouldPlayAudio && myLinkedDevicesRef.current > 1) {
        if (result.source === 'keyboard' && isTouchDevice) {
          shouldPlayAudio = false;
        } else if (
          (result.source === 'gyro' || result.source === 'touch') &&
          !isTouchDevice &&
          !hasGyroSignalRef.current
        ) {
          shouldPlayAudio = false;
        }
      }
      if (shouldPlayAudio) {
        feedbackRef.current?.playHitFeedback(result.outcome, feedbackSound, result.power);
      }

      const flash =
        result.outcome === 'break'
          ? 'rgba(250, 204, 21, 0.55)'
          : result.outcome === 'critical'
            ? 'rgba(242, 78, 30, 0.5)'
            : result.outcome === 'hit'
              ? 'rgba(10, 207, 131, 0.42)'
              : 'rgba(148, 163, 184, 0.3)';
      setFlashColor(flash);
      window.setTimeout(() => setFlashColor(null), 240);
    };

    const onRestarted = (next: RoomState) => {
      setRoomState(next);
      setLastOutcome(null);
    };

    const onRoomClosed = (payload: RoomClosedPayload) => {
      sessionRef.current = null;
      hostRemoteTokenRef.current = null;
      pendingHostPairTokenRef.current = null;
      try {
        if (remoteStorageKey) window.sessionStorage.removeItem(remoteStorageKey);
      } catch {
        // ignore
      }
      setIsHostRemote(false);
      setPairToken(null);
      setPairedAsMobile(false);
      void wakeLockRef.current?.disable();
      sensorRef.current?.stop();
      setSensorStatus('idle');
      setHasGyroSignal(false);
      setPlayerId(null);
      setRoomState(null);
      setRoomPreview({ exists: false });
      setLastOutcome(null);
      setJoinError(payload?.reason ? translateServerErrorRef.current(payload.reason) : tRef.current('mobile.roomClosedDefault'));
    };

    setSocketConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('pinata:hit_result', onHitResult);
    socket.on('game:restarted', onRestarted);
    socket.on('room:closed', onRoomClosed);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('pinata:hit_result', onHitResult);
      socket.off('game:restarted', onRestarted);
      socket.off('room:closed', onRoomClosed);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [playerId, feedbackSound]);

  // Cleanup sensors & wake lock on unmount
  useEffect(() => {
    return () => {
      if (spacePulseTimerRef.current !== null) {
        window.clearTimeout(spacePulseTimerRef.current);
      }
      sensorRef.current?.stop();
      void wakeLockRef.current?.disable();
    };
  }, []);

  const lastMeterUpdateRef = useRef(0);

  const activateSensors = async () => {
    feedbackRef.current?.unlock();
    if (!sensorRef.current) {
      sensorRef.current = new MobileSensorController({
        onSwing: (swing) => sendSwingRef.current(swing),
        onMotionLevel: (lvl) => {
          const now = performance.now();
          if (now - lastMeterUpdateRef.current >= 80) {
            lastMeterUpdateRef.current = now;
            setMotionLevel(lvl);
          }
        },
        onSensorSignal: () => setHasGyroSignal(true),
      });
      sensorRef.current.setSensitivity(sensitivity);
    }
    const status = await sensorRef.current.start();
    setSensorStatus(status);
    return status;
  };

  const handlePairJoin = async () => {
    if (!activePair) return;
    const cleanCode = normalizeRoomCode(roomCode);
    if (cleanCode.length < 4) {
      setJoinError(t('mobile.pairNoPin'));
      return;
    }

    setJoining(true);
    setJoinError(null);
    await activateSensors();
    void wakeLockRef.current?.enable();

    const socket = getSocket();
    if (!socket.connected) {
      socket.connect();
    }
    socket.emit(
      'player:join',
      {
        roomCode: cleanCode,
        name: '',
        color: '',
        existingPlayerId: activePair.playerId,
        pairToken: activePair.pairToken,
      },
      (ack: JoinPlayerAck) => {
        setJoining(false);
        if (!ack?.ok || !ack.state || !ack.playerId) {
          void wakeLockRef.current?.disable();
          setJoinError(
            ack?.error ? translateServerError(ack.error) : t('mobile.pairExpired'),
          );
          return;
        }
        const resolvedName = ack.playerName || name || t('common.player');
        const resolvedColor = ack.playerColor || color;
        const resolvedToken = ack.pairToken || activePair.pairToken;
        sessionRef.current = {
          roomCode: ack.state.code,
          playerId: ack.playerId,
          pairToken: resolvedToken,
          name: resolvedName,
          color: resolvedColor,
        };
        setName(resolvedName);
        setColor(resolvedColor);
        setPairToken(resolvedToken);
        setPairedAsMobile(true);
        setActivePair(null);
        setPlayerId(ack.playerId);
        setRoomState(ack.state);
        setFeedbackSound(ack.state.config.defaultSound);
        feedbackRef.current?.playTurnReady();
        window.history.replaceState({}, '', `/join/${ack.state.code}`);
      },
    );
  };

  const handleCycleSound = () => {
    const next: FeedbackSound =
      feedbackSound === 'boxing_bell'
        ? 'party_horn'
        : feedbackSound === 'party_horn'
          ? 'cowbell'
          : 'boxing_bell';
    setFeedbackSound(next);
    feedbackRef.current?.unlock();
    feedbackRef.current?.playHitFeedback('hit', next, 0.85);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeRoomCode(roomCode);
    if (cleanCode.length < 4) {
      setJoinError(t('mobile.joinInvalidPin'));
      return;
    }

    setJoining(true);
    setJoinError(null);

    // Must request iOS sensor permission, wake lock & unlock audio directly inside user tap!
    if (isTouchDevice) {
      await activateSensors();
    } else {
      feedbackRef.current?.unlock();
    }
    void wakeLockRef.current?.enable();

    const cleanName = name.trim() || `${t('common.player')} ${Math.floor(10 + Math.random() * 89)}`;
    localStorage.setItem('pinata_player_name', cleanName);
    localStorage.setItem('pinata_player_color', color);

    const socket = getSocket();
    if (!socket.connected) {
      socket.connect();
    }
    socket.emit(
      'player:join',
      {
        roomCode: cleanCode,
        name: cleanName,
        color,
        existingPlayerId: playerId || undefined,
      },
      (ack: JoinPlayerAck) => {
        setJoining(false);
        if (!ack?.ok || !ack.state || !ack.playerId) {
          void wakeLockRef.current?.disable();
          setJoinError(ack?.error ? translateServerError(ack.error) : t('mobile.joinFail'));
          return;
        }
        const resolvedToken = ack.pairToken || '';
        sessionRef.current = {
          roomCode: ack.state.code,
          playerId: ack.playerId,
          pairToken: resolvedToken,
          name: cleanName,
          color,
        };
        setPairToken(resolvedToken || null);
        setPlayerId(ack.playerId);
        setRoomState(ack.state);
        setFeedbackSound(ack.state.config.defaultSound);
        feedbackRef.current?.playTurnReady();
      },
    );
  };

  const handlePassTurn = () => {
    if (!roomState) return;
    getSocket().emit('turn:next', { roomCode: roomState.code });
  };

  const handleLeaveRoom = () => {
    if (roomState && playerId) {
      getSocket().emit('player:leave', {
        roomCode: roomState.code,
        playerId,
      });
    }
    sessionRef.current = null;
    setPairToken(null);
    setPairedAsMobile(false);
    sensorRef.current?.stop();
    setSensorStatus('idle');
    setHasGyroSignal(false);
    setPlayerId(null);
    setLastOutcome(null);
    setJoinError(null);
    if (!isHostRemoteRef.current) {
      void wakeLockRef.current?.disable();
      setRoomState(null);
    }
  };

  const handleExitHostRemote = () => {
    if (roomState && playerId) {
      getSocket().emit('player:leave', {
        roomCode: roomState.code,
        playerId,
      });
    }
    sessionRef.current = null;
    hostRemoteTokenRef.current = null;
    pendingHostPairTokenRef.current = null;
    try {
      if (remoteStorageKey) window.sessionStorage.removeItem(remoteStorageKey);
    } catch {
      // ignore
    }
    setIsHostRemote(false);
    setPlayerId(null);
    setRoomState(null);
    setPairToken(null);
    setPairedAsMobile(false);
    sensorRef.current?.stop();
    void wakeLockRef.current?.disable();
    onNavigateHome?.();
  };

  // Fallback touch/swipe strike handler
  const handlePadPointerDown = (e: React.PointerEvent) => {
    feedbackRef.current?.unlock();
    swipeStartRef.current = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  const handlePadPointerUp = (e: React.PointerEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(40, performance.now() - start.t);
    const dist = Math.hypot(dx, dy);

    const speed = dist / dt; // px/ms
    const power = dist < 16 ? 0.72 : Math.max(0.35, Math.min(1, 0.35 + speed * 0.45));
    const dirX = dist < 16 ? (Math.random() > 0.5 ? 0.8 : -0.8) : dx / Math.max(1, dist);
    const dirY = dist < 16 ? -0.2 : -dy / Math.max(1, dist);

    sendSwingRef.current({
      power: Number(power.toFixed(2)),
      dirX: Number(dirX.toFixed(2)),
      dirY: Number(dirY.toFixed(2)),
      peakOmega: Math.round(power * 620),
      peakAccel: Number((power * 26).toFixed(1)),
      source: 'touch',
      timestamp: performance.now(),
    });
  };

  // ---------------- HOST REMOTE MOBILE CONTROLLER (OPTION B, NO 3D) ----------------
  if (hostRemoteLoading) {
    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col">
        <PapelPicadoBanner variant="compact" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="loteria-card max-w-sm w-full">
            <div className="loteria-card-inner border-[#D91E63] p-6 text-center space-y-3">
              <div className="text-4xl animate-bounce">🪅</div>
              <h1 className="font-display text-2xl font-black">{t('mobile.hostConnecting')}</h1>
              <p className="font-mono text-xs font-bold text-[#665249]">PIN {formatRoomCode(roomCode)}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isHostRemote && roomState) {
    return (
      <HostRemoteView
        roomState={roomState}
        musicState={hostMusicState}
        socketConnected={socketConnected}
        wakeLockActive={wakeLockActive}
        clockNow={clockNow}
        playerId={playerId}
        playerName={name}
        onChangePlayerName={setName}
        playerColor={color}
        onChangePlayerColor={setColor}
        feedbackSound={feedbackSound}
        onSelectFeedbackSound={(id) => {
          setFeedbackSound(id);
          feedbackRef.current?.unlock();
          feedbackRef.current?.playHitFeedback('hit', id, 0.85);
        }}
        onCycleSound={handleCycleSound}
        joiningAsPlayer={joining}
        joinError={joinError}
        onJoinAsPlayer={handleJoin}
        onLeaveAsPlayer={handleLeaveRoom}
        isMyTurn={isMyTurn}
        isSelectedNext={isSelectedNext}
        queuePosition={queuePosition}
        showGyroControls={showGyroControls}
        sensorStatus={sensorStatus}
        onActivateSensors={() => void activateSensors()}
        sensitivity={sensitivity}
        onChangeSensitivity={setSensitivity}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        vibrateEnabled={vibrateEnabled}
        onToggleVibrate={() => setVibrateEnabled((v) => !v)}
        motionLevel={motionLevel}
        lastOutcome={lastOutcome}
        flashColor={flashColor}
        onPadPointerDown={handlePadPointerDown}
        onPadPointerUp={handlePadPointerUp}
        onPassTurn={handlePassTurn}
        onStartRound={() => getSocket().emit('round:start', { roomCode: roomState.code })}
        onStartTurn={() => getSocket().emit('turn:start', { roomCode: roomState.code })}
        onEndTurn={() => getSocket().emit('turn:end', { roomCode: roomState.code, advance: true })}
        onSelectPlayer={(pid) => getSocket().emit('turn:select_player', { roomCode: roomState.code, playerId: pid })}
        onRemovePlayer={(pid) => getSocket().emit('turn:remove_player', { roomCode: roomState.code, playerId: pid })}
        onUpdateConfig={(patch: Partial<PinataConfig>) =>
          getSocket().emit('pinata:update_config', { roomCode: roomState.code, patch })
        }
        onRestartRound={() => getSocket().emit('game:restart', { roomCode: roomState.code })}
        onMusicControl={(action: HostMusicControlPayload['action'], trackIndex?: number) =>
          getSocket().emit('host:music_control', { roomCode: roomState.code, action, trackIndex })
        }
        onShuffleStrikeZones={() => getSocket().emit('host:strike_shuffle', { roomCode: roomState.code })}
        onExitRemote={handleExitHostRemote}
      />
    );
  }

  if (hostRemoteError && (!playerId || !roomState)) {
    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col">
        <PapelPicadoBanner variant="compact" />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="loteria-card max-w-sm w-full">
            <div className="loteria-card-inner border-[#C82829] p-6 text-center space-y-4">
              <div className="text-4xl">🔒</div>
              <h1 className="font-display text-2xl font-black">{t('mobile.hostQrInvalid')}</h1>
              <p className="text-xs text-[#665249] leading-relaxed">{translateServerError(hostRemoteError)}</p>
              <button
                type="button"
                onClick={() => {
                  setHostRemoteError(null);
                  if (onNavigateHome) onNavigateHome();
                }}
                className="loteria-btn px-5 py-2.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase"
              >
                {t('common.backHome')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- 1-TAP MOBILE PAIRING SCREEN ----------------
  if (!playerId || !roomState) {
    if (activePair) {
      return (
        <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col overflow-x-hidden">
          <PapelPicadoBanner variant="compact" />
          <div className="max-w-md w-full mx-auto space-y-4 px-4 pt-3 pb-10 flex-1 flex flex-col justify-center">
            <div className="loteria-card">
              <div className="loteria-card-inner border-[#2A7B4F] p-5 text-center space-y-4">
                <div className="w-14 h-14 rounded-lg bg-[#2A7B4F]/15 border-2 border-[#2A7B4F] mx-auto flex items-center justify-center text-[#2A7B4F]">
                  <Smartphone className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <span className="kermes-stamp inline-block px-2.5 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-wider">
                    {t('mobile.pairBadge', { code: formatRoomCode(roomCode) })}
                  </span>
                  <h1 className="font-display text-2xl sm:text-3xl font-black text-[#261A16] leading-tight">
                    {t('mobile.pairTitle')}
                  </h1>
                  <p className="text-xs text-[#665249] leading-relaxed">
                    {t('mobile.pairDescBefore')}{' '}
                    <strong className="text-[#261A16]">{t('common.spaceKey')}</strong>{' '}
                    {t('mobile.pairDescAfter')}
                  </p>
                </div>

                {roomPreview?.exists && roomPreview.title && (
                  <div className="inline-flex items-center gap-1.5 rounded-[4px] px-3 py-1 bg-[#F6ECD6] border border-[#261A16]/25 text-[11px] font-bold text-[#261A16]">
                    <Users className="w-3.5 h-3.5 text-[#1E6FA8]" />
                    <span>{roomPreview.title}</span>
                  </div>
                )}

                {joinError && (
                  <div className="rounded-[4px] bg-[#C82829]/12 border-2 border-[#C82829] px-3 py-2 text-xs font-bold text-[#9B1C1C]">
                    {joinError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={joining}
                  onClick={() => void handlePairJoin()}
                  className="loteria-btn w-full py-3.5 px-4 rounded-[4px] font-extrabold text-sm uppercase tracking-wider bg-[#2A7B4F] text-[#FBF7EE] disabled:opacity-50"
                >
                  {joining ? t('mobile.pairing') : t('mobile.pairBtn')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActivePair(null);
                    setPairToken(null);
                    setJoinError(null);
                    window.history.replaceState({}, '', `/join/${normalizeRoomCode(roomCode)}`);
                  }}
                  className="text-xs font-bold text-[#665249] hover:text-[#261A16] underline underline-offset-2 transition"
                >
                  {t('mobile.pairNewPlayer')}
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col overflow-x-hidden">
        <PapelPicadoBanner variant="compact" />

        <div className="max-w-md w-full mx-auto space-y-4 px-4 pt-3 pb-10 flex-1 flex flex-col justify-center">
          <div className="flex items-center justify-between gap-2">
            {onNavigateHome ? (
              <button
                type="button"
                onClick={onNavigateHome}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#665249] hover:text-[#261A16] transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t('common.backHome')}
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5 shrink-0">
              <LanguageToggleButton variant="pill" />
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="loteria-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] bg-[#FBF7EE] text-[#1E6FA8] text-[11px] font-extrabold"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {t('mobile.howToPlayBtn')}
              </button>
            </div>
          </div>

          <div className="text-center space-y-1.5">
            <div className="kermes-stamp inline-flex items-center gap-1.5 px-3 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-[0.1em]">
              <Smartphone className="w-3 h-3" />
              {t('mobile.badge')}
            </div>
            <h1 className="font-display text-3xl font-black tracking-tight text-[#261A16]">
              {t('mobile.title')}
            </h1>
            <p className="text-xs text-[#665249] leading-relaxed">
              {t('mobile.subtitleBefore')}{' '}
              <strong className="text-[#261A16]">{t('common.spaceKey')}</strong>{' '}
              {t('mobile.subtitleAfter')}
            </p>
          </div>

          <form onSubmit={handleJoin} className="loteria-card">
            <div className="loteria-card-inner border-[#1E6FA8] p-4 sm:p-5 space-y-4 relative">
              <span className="absolute top-2 left-2.5 font-mono text-xs font-bold text-[#261A16]">
                02
              </span>
              <span className="absolute top-2 right-2.5 text-[9px] font-extrabold uppercase tracking-wider text-[#1E6FA8]">
                {t('mobile.ticket')}
              </span>

              <div className="space-y-1.5 pt-3">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  {t('mobile.pinLabel')}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={formatRoomCode(roomCode)}
                  onChange={(e) => {
                    setRoomCode(normalizeRoomCode(e.target.value).slice(0, 8));
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="482 915"
                  className="w-full rounded-[4px] bg-white border-2 border-dashed border-[#261A16] px-3 py-2.5 text-center font-mono text-2xl font-bold tracking-[0.18em] text-[#1E6FA8] uppercase focus:outline-none focus:border-solid focus:shadow-[3px_3px_0_#1E6FA8]"
                />
                {roomPreview && (
                  <div
                    className={`flex items-center justify-center gap-1.5 rounded-[4px] px-3 py-1.5 text-[11px] font-bold border-[1.5px] ${
                      roomPreview.exists
                        ? 'bg-[#2A7B4F]/15 border-[#2A7B4F] text-[#1F5F3D]'
                        : 'bg-[#F08A1A]/20 border-[#F08A1A] text-[#7A3F00]'
                    }`}
                  >
                    {roomPreview.exists ? (
                      <>
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {roomPreview.title || t('mobile.activeRoom')} · {roomPreview.playerCount ?? 0}{' '}
                          {(roomPreview.playerCount ?? 0) === 1
                            ? t('mobile.connectedOne')
                            : t('mobile.connectedMany')}
                        </span>
                      </>
                    ) : (
                      <span>{t('home.pinNotFound')}</span>
                    )}
                  </div>
                )}
              </div>

              <div className="kermes-perf pt-3 space-y-1.5">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  {t('remote.nameLabel')}
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('mobile.namePlaceholder')}
                  className="w-full rounded-[4px] bg-white border-2 border-[#261A16] px-3 py-2.5 text-base font-bold text-[#261A16] placeholder:text-[#665249]/45 focus:outline-none focus:shadow-[3px_3px_0_#C82829]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  {t('mobile.colorLabel')}
                </label>
                <div className="flex items-center justify-between gap-2 pt-1">
                  {STICK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      style={{ backgroundColor: c }}
                      className={`frijol w-9 h-7 transition-transform ${
                        color === c
                          ? 'scale-120 ring-2 ring-[#261A16] ring-offset-2 ring-offset-[#FBF7EE]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                      aria-label={t('mobile.colorAria', { color: c })}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  {t('mobile.soundLabel')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {SOUND_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFeedbackSound(opt.id);
                        feedbackRef.current?.unlock();
                        feedbackRef.current?.playHitFeedback('hit', opt.id, 0.85);
                      }}
                      className={`rounded-[4px] px-1.5 py-2 text-[11px] font-extrabold border-[1.5px] transition ${
                        feedbackSound === opt.id
                          ? 'bg-[#E5A91A] border-[#261A16] text-[#261A16] shadow-[2px_2px_0_#261A16]'
                          : 'bg-[#F6ECD6] border-[#261A16]/25 text-[#665249]'
                      }`}
                    >
                      <div className="text-base mb-0.5">{opt.emoji}</div>
                      {t(opt.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {joinError && (
                <div className="rounded-[4px] bg-[#C82829]/12 border-2 border-[#C82829] px-3 py-2 text-xs font-bold text-[#9B1C1C]">
                  {joinError}
                </div>
              )}

              <button
                type="submit"
                disabled={joining}
                className="loteria-btn w-full py-3.5 px-4 rounded-[4px] font-extrabold text-sm uppercase tracking-wider bg-[#C82829] text-[#FBF7EE] disabled:opacity-50"
              >
                {joining
                  ? t('mobile.connecting')
                  : isTouchDevice
                    ? t('mobile.joinTouch')
                    : t('mobile.joinDesktop')}
              </button>
            </div>
          </form>

          <div className="flex items-start gap-2.5 rounded-[6px] bg-[#F6ECD6] border-[1.5px] border-[#261A16]/35 p-3 text-xs text-[#261A16]">
            <ShieldAlert className="w-4 h-4 shrink-0 text-[#C82829] mt-0.5" />
            <span>
              <strong>{t('mobile.tipTitle')}</strong> {t('mobile.tipBody')}
            </span>
          </div>
        </div>
        {helpOpen && <HelpGuideModal audience="guest" onClose={() => setHelpOpen(false)} />}
      </div>
    );
  }

  // ---------------- CONTROLLER SCREEN ----------------
  const isBroken = roomState.phase === 'broken';
  const isWinner = isBroken && roomState.stats.breakerPlayerId === playerId;
  const connectedPlayers = roomState.players.filter((p) => p.connected);

  // Desktop guests (not joined as a paired phone) watch the live 3D patio
  if (desktopStageMode) {
    return (
      <DesktopGuestStage
        roomState={roomState}
        playerId={playerId}
        playerName={name || t('common.player')}
        playerColor={color}
        pairUrl={pairUrl}
        myLinkedDevices={myLinkedDevices}
        isMyTurn={isMyTurn}
        isSelectedNext={isSelectedNext}
        queuePosition={queuePosition}
        activePlayerName={activePlayerName}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        feedbackSound={feedbackSound}
        onCycleSound={handleCycleSound}
        spacePulse={spacePulse}
        lastOutcome={lastOutcome}
        flashColor={flashColor}
        socketConnected={socketConnected}
        onTriggerKeyboardStrike={() => triggerKeyboardStrikeRef.current()}
        onPassTurn={handlePassTurn}
        onLeaveRoom={handleLeaveRoom}
      />
    );
  }

  const frameBorderColor = isBroken
    ? '#E5A91A'
    : isMyTurn
      ? '#C82829'
      : isSelectedNext
        ? '#E5A91A'
        : '#1E6FA8';

  return (
    <div className="relative min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col overflow-x-hidden select-none">
      {/* Impact flash overlay */}
      {flashColor && (
        <div
          className="pointer-events-none fixed inset-0 z-50 transition-opacity duration-200"
          style={{ backgroundColor: flashColor }}
        />
      )}

      <PapelPicadoBanner variant="compact" />

      <div className="flex-1 p-2.5 sm:p-3 pb-6 flex flex-col">
        <div className="loteria-card flex-1 flex flex-col max-w-md w-full mx-auto">
          <div
            className="loteria-card-inner flex-1 p-3.5 sm:p-4 flex flex-col justify-between gap-3"
            style={{ borderColor: frameBorderColor }}
          >
            {/* Top bar */}
            <div className="flex items-center justify-between gap-1.5 z-10 border-b-[1.5px] border-[#261A16] pb-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="frijol w-3.5 h-2.5 shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="text-xs font-extrabold truncate max-w-[92px] text-[#261A16]">
                  {name}
                </span>
                <span className="text-[10px] font-mono font-bold bg-[#E5A91A] border border-[#261A16] px-1.5 py-0.5 rounded-[3px] shrink-0">
                  {formatRoomCode(roomState.code)}
                </span>
                {!socketConnected ? (
                  <WifiOff className="w-3.5 h-3.5 text-[#C82829] animate-pulse shrink-0" />
                ) : wakeLockActive ? (
                  <span title={t('mobile.wakeLockTitle')} className="shrink-0">
                    <Sun className="w-3.5 h-3.5 text-[#F08A1A]" />
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSoundEnabled((v) => !v)}
                  className={`p-1.5 rounded-[4px] border-[1.5px] border-[#261A16] ${
                    soundEnabled
                      ? 'bg-[#F6ECD6] text-[#261A16]'
                      : 'bg-white text-[#665249]/55'
                  }`}
                  aria-label={t('remote.toggleSoundAria')}
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setVibrateEnabled((v) => !v)}
                  className={`p-1.5 rounded-[4px] border-[1.5px] border-[#261A16] ${
                    vibrateEnabled
                      ? 'bg-[#F6ECD6] text-[#261A16]'
                      : 'bg-white text-[#665249]/55'
                  }`}
                  aria-label={t('remote.toggleVibrateAria')}
                >
                  <Vibrate className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCycleSound}
                  className="px-2 py-1.5 rounded-[4px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] text-[10px] font-extrabold flex items-center gap-1"
                >
                  <Bell className="w-3 h-3 text-[#C82829]" />
                  <span className="hidden sm:inline">
                    {feedbackSound === 'boxing_bell'
                      ? t('sound.bell')
                      : feedbackSound === 'party_horn'
                        ? t('sound.horn')
                        : t('sound.cowbell')}
                  </span>
                </button>
                <LanguageToggleButton variant="compact" />
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  className="p-1.5 rounded-[4px] border-[1.5px] border-[#261A16] bg-[#FBF7EE] text-[#1E6FA8]"
                  title={t('guest.helpTitle')}
                  aria-label={t('guest.helpTitle')}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {roomState.title && (
              <div className="text-center text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#665249] -mt-1">
                {roomState.title}
              </div>
            )}

            {/* Center hero */}
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3.5 my-1 z-10">
              {isBroken ? (
                <div className="space-y-3 px-2">
                  <div className="text-5xl animate-bounce">{isWinner ? '🏆' : '🍬'}</div>
                  <div className="inline-block px-4 py-1 bg-[#C82829] text-[#FBF7EE] font-display text-2xl font-black uppercase tracking-wider border-[3px] border-double border-[#FBF7EE] outline-2 outline-[#261A16] -rotate-2">
                    {isWinner ? t('mobile.youWon') : t('victory.stamp')}
                  </div>
                  <p className="text-sm text-[#665249]">
                    {t('victory.finalHitShort')}{' '}
                    <strong className="text-[#261A16] bg-[#E5A91A]/45 px-1.5 py-0.5 rounded-[3px]">
                      {roomState.stats.breakerName}
                    </strong>
                    {t('mobile.brokenWait')}
                  </p>
                </div>
              ) : roomState.roundIntroEndsAt !== null ? (
                <div className="space-y-3.5 max-w-xs w-full">
                  <div className="kermes-stamp inline-flex items-center gap-1.5 px-3 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-wider">
                    <Music2 className="w-3.5 h-3.5 animate-bounce" />
                    {t('mobile.introBadge')}
                  </div>
                  <h2 className="font-display text-3xl font-black text-[#261A16] leading-tight">
                    {t('intro.title')}
                  </h2>
                  {(() => {
                    const rem = Math.max(0, (roomState.roundIntroEndsAt - clockNow) / 1000);
                    const showNum = rem <= ROUND_INTRO_COUNTDOWN_SEC;
                    const digit = rem <= 0.35 ? 0 : Math.min(ROUND_INTRO_COUNTDOWN_SEC, Math.ceil(rem));
                    return showNum ? (
                      <div
                        key={digit}
                        className="animate-countdown-pop mx-auto w-24 h-24 rounded-full bg-[#C82829] text-[#FBF7EE] border-[3.5px] border-[#261A16] shadow-[4px_4px_0_#261A16] flex items-center justify-center font-display text-6xl font-black"
                      >
                        {digit}
                      </div>
                    ) : (
                      <p className="text-xs font-bold text-[#1F5F3D] bg-[#2A7B4F]/12 border border-[#2A7B4F] rounded-[4px] px-3 py-2">
                        {isSelectedNext
                          ? t('mobile.introYouFirst')
                          : t('mobile.introFirst', { name: activePlayerName || t('common.player') })}
                      </p>
                    );
                  })()}
                </div>
              ) : roomState.turnSongOutro ? (
                <div className="space-y-3 max-w-xs w-full">
                  <div className="text-4xl animate-pulse">🎵</div>
                  <h2 className="font-display text-2xl font-black text-[#261A16]">
                    {t('queue.timesUpSong')}
                  </h2>
                  <p className="text-xs text-[#665249]">
                    {t('mobile.outroDesc')}
                  </p>
                </div>
              ) : isMyTurn ? (
                <>
                  <div className="space-y-1.5">
                    <div className="kermes-stamp inline-flex items-center gap-1 px-3 py-0.5 bg-[#C82829] text-[#FBF7EE] text-[10px] font-extrabold uppercase tracking-wider">
                      <Zap className="w-3 h-3" />
                      {t('guest.headlineMyTurn')}
                    </div>
                    <h2 className="font-display text-3xl font-black tracking-tight text-[#261A16] leading-none">
                      {t('remote.turnTitle')}
                    </h2>
                    <p className="text-xs text-[#665249]">
                      {showGyroControls && sensorStatus === 'active'
                        ? t('mobile.myTurnShake')
                        : t('mobile.myTurnClick')}
                    </p>
                  </div>

                  {/* Live song countdown progress bar (or continuous badge) */}
                  {roomState.turnEndsAt !== null ? (
                    <div className="w-full max-w-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-extrabold">
                        <span className="inline-flex items-center gap-1 text-[#C82829]">
                          <Music2 className="w-3.5 h-3.5 animate-pulse" />
                          {t('mobile.duringSong')}
                        </span>
                        {secondsRemaining !== null && (
                          <span className="font-mono text-[#261A16]">{secondsRemaining}s</span>
                        )}
                      </div>
                      <div className="w-full h-3 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-2 border-[#261A16]">
                        <div
                          className="h-full bg-[#C82829] transition-all duration-200 border-r-2 border-[#261A16]"
                          style={{ width: `${songProgressPct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-[#E3EFF5] border-[1.5px] border-[#1E6FA8] text-[#1E6FA8] text-[11px] font-extrabold">
                      {t('mobile.freeModeBadge')}
                    </div>
                  )}

                  {/* Interactive Swipe/Tap Strike Pad + Live Gyro Gauge */}
                  <div
                    onPointerDown={handlePadPointerDown}
                    onPointerUp={handlePadPointerUp}
                    className={`relative w-full max-w-xs aspect-[4/3] rounded-[8px] bg-[#F6ECD6] border-[2.5px] border-[#261A16] flex flex-col items-center justify-center gap-1.5 transition touch-none cursor-pointer ${
                      spacePulse
                        ? 'translate-y-[3px] shadow-[inset_0_0_0_3px_#FBF7EE,0_2px_0_#261A16]'
                        : 'shadow-[inset_0_0_0_3px_#FBF7EE,0_5px_0_#261A16] active:translate-y-[3px] active:shadow-[inset_0_0_0_3px_#FBF7EE,0_2px_0_#261A16]'
                    }`}
                  >
                    <div
                      className="absolute inset-3 rounded-[5px] border-2 border-dashed animate-pulse-ring pointer-events-none"
                      style={{ borderColor: color }}
                    />
                    <LoteriaStickArt className="w-16 h-14" />
                    <div className="loteria-banner text-sm px-3 py-0.5 flex items-center gap-1.5">
                      {showGyroControls && sensorStatus === 'active' ? (
                        t('remote.shakeOrSwipe')
                      ) : (
                        <>
                          <kbd className="font-mono text-[11px] bg-[#EFE4CC] border border-[#261A16] rounded px-1.5 py-0.5">
                            {t('common.spaceKey')}
                          </kbd>
                          <span>{t('mobile.orClick')}</span>
                        </>
                      )}
                    </div>
                    {/* Live gyro activity bar */}
                    <div className="w-36 h-2 rounded-full bg-white border border-[#261A16] overflow-hidden mt-1">
                      <div
                        className="h-full transition-all duration-75"
                        style={{
                          width: `${Math.round(Math.max(8, motionLevel * 100))}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                    {lastOutcome && (
                      <div
                        className={`mt-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-[3px] border-[1.5px] border-[#261A16] ${
                          lastOutcome.outcome === 'miss'
                            ? 'bg-[#E3EFF5] text-[#261A16]'
                            : lastOutcome.outcome === 'critical'
                              ? 'bg-[#F08A1A] text-[#261A16]'
                              : 'bg-[#2A7B4F] text-[#FBF7EE]'
                        }`}
                      >
                        {lastOutcome.outcome === 'miss'
                          ? t('guest.outcomeMiss')
                          : lastOutcome.outcome === 'critical'
                            ? t('guest.outcomeCrit', { power: Math.round(lastOutcome.power * 100) })
                            : t('guest.outcomeHit', { power: Math.round(lastOutcome.power * 100) })}
                      </div>
                    )}
                  </div>

                  {/* Sensor status banner only on mobile/touch devices when inactive */}
                  {showGyroControls && sensorStatus !== 'active' && (
                    <div className="w-full max-w-xs rounded-[5px] bg-[#E5A91A]/25 border-[1.5px] border-[#261A16] px-2.5 py-2 text-[11px] text-[#261A16] flex items-center justify-between gap-2">
                      <span className="font-semibold text-left leading-tight">
                        {sensorStatus === 'insecure'
                          ? t('mobile.sensorInsecure')
                          : sensorStatus === 'denied'
                            ? t('mobile.sensorDenied')
                            : t('mobile.sensorIdle')}
                      </span>
                      {sensorStatus !== 'insecure' && (
                        <button
                          type="button"
                          onClick={() => void activateSensors()}
                          className="loteria-btn shrink-0 px-2.5 py-1 rounded-[4px] bg-[#E5A91A] text-[#261A16] font-extrabold text-[10px] uppercase"
                        >
                          {t('mobile.activateBtn')}
                        </button>
                      )}
                    </div>
                  )}
                </>
              ) : isSelectedNext ? (
                <div className="space-y-3.5 max-w-xs w-full">
                  <div className="w-20 h-20 rounded-lg bg-[#E5A91A]/35 border-2 border-[#261A16] mx-auto flex items-center justify-center shadow-[3px_3px_0_#261A16] animate-pulse">
                    <LoteriaStickArt className="w-14 h-12" />
                  </div>
                  <div className="space-y-1">
                    <span className="kermes-stamp inline-block px-2.5 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-wider">
                      {t('guest.headlineNext')}
                    </span>
                    <h2 className="font-display text-3xl font-black text-[#261A16]">
                      {t('mobile.nextReadyTitle')}
                    </h2>
                    <p className="text-xs text-[#665249] leading-relaxed">
                      {t('mobile.nextReadyBody')}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#F6ECD6] border border-[#261A16]/35 text-[11px] font-bold text-[#261A16]">
                    <Music2 className="w-3.5 h-3.5 text-[#C82829]" />
                    {t('mobile.keepOpen')}
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 max-w-xs">
                  <div className="w-18 h-18 rounded-lg bg-[#E3EFF5] border-2 border-[#1E6FA8] mx-auto flex items-center justify-center">
                    <Hand className="w-8 h-8 text-[#1E6FA8]" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1E6FA8]">
                      {t('mobile.queuePos', { pos: Math.max(1, queuePosition + 1) })}
                    </p>
                    <h2 className="font-display text-2xl font-black text-[#261A16]">
                      {t('mobile.waitTurnTitle')}
                    </h2>
                    <p className="text-xs text-[#665249] leading-relaxed">
                      {roomState.turnActive ? (
                        <>
                          {t('mobile.waitActiveBefore')}{' '}
                          <strong className="text-[#261A16]">
                            {activePlayerName || t('mobile.waitOtherPlayer')}
                          </strong>{' '}
                          {t('mobile.waitActiveAfter')}
                        </>
                      ) : (
                        <>
                          {t('mobile.waitIdleBefore')}{' '}
                          <strong className="text-[#261A16]">
                            {activePlayerName || t('mobile.waitFirstParticipant')}
                          </strong>
                          {t('mobile.waitIdleAfter')}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-[#F6ECD6] border border-[#261A16]/30 text-[11px] font-bold text-[#261A16]">
                    <Sparkles className="w-3.5 h-3.5 text-[#F08A1A]" />
                    {t('mobile.roomHits')} <strong className="font-mono">{roomState.totalHitsReceived}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom controls: Sensitivity, Pair Mobile QR & Pass Phone */}
            <div className="space-y-2 z-10 kermes-perf pt-2.5">
              {isMyTurn && showGyroControls && sensorStatus === 'active' && (
                <div className="flex items-center justify-between bg-[#F6ECD6] border-[1.5px] border-[#261A16]/30 rounded-[4px] px-2.5 py-1.5 text-[11px]">
                  <span className="text-[#665249] font-bold">{t('sens.label')}</span>
                  <div className="flex gap-1">
                    {(['soft', 'normal', 'hard'] as SensorSensitivity[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSensitivity(lvl)}
                        className={`px-2 py-0.5 rounded-[3px] font-extrabold border transition ${
                          sensitivity === lvl
                            ? 'bg-[#261A16] border-[#261A16] text-[#FBF7EE]'
                            : 'bg-white border-[#261A16]/25 text-[#261A16]'
                        }`}
                      >
                        {lvl === 'soft' ? t('sens.soft') : lvl === 'normal' ? t('sens.normal') : t('sens.hard')}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isMyTurn && (roomState.config.turnMode === 'pass_phone' || connectedPlayers.length > 1) && (
                <button
                  type="button"
                  onClick={handlePassTurn}
                  className="loteria-btn w-full py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-[11px] font-extrabold uppercase tracking-wide flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {connectedPlayers.length > 1
                    ? t('mobile.passTurnNext')
                    : t('mobile.passPhoneNext')}
                </button>
              )}

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="loteria-btn w-full py-2 rounded-[4px] bg-[#F6ECD6] text-[#C82829] text-[11px] font-extrabold uppercase tracking-wide flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t('mobile.leaveGame')}
              </button>
            </div>
          </div>
        </div>
      </div>
      {helpOpen && <HelpGuideModal audience="guest" onClose={() => setHelpOpen(false)} />}
    </div>
  );
};
