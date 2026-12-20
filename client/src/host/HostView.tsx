import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  ChevronDown,
  Copy,
  Lightbulb,
  LightbulbOff,
  Link2,
  LogOut,
  Maximize2,
  Minimize2,
  QrCode,
  RotateCcw,
  Settings,
  Share2,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatRoomCode,
  normalizeRoomCode,
  type CloseRoomAck,
  type CreateRoomAck,
  type HitResultPayload,
  type PinataConfig,
  type PinataPoseSync,
  type PinataPresetId,
  type RoomState,
  type ServerSwingEvent,
} from '../../../shared/types';
import { HostAudio } from '../engine/HostAudio';
import { PinataScene } from '../engine/PinataScene';
import { generatePresetThumbnails, getCachedThumbnail } from '../engine/pinataThumbnails';
import { PapelPicadoBanner } from '../components/FestiveDecor';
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
import { YouTubeSongPlayer, type YouTubeSongPlayerHandle } from './YouTubeSongPlayer';

interface FloatingCallout {
  id: string;
  text: string;
  subtext: string;
  color: string;
}

const DAMAGE_STAGE_BADGE: Record<number, { label: string; className: string }> = {
  0: { label: 'Intacta', className: 'bg-[#2A7B4F] text-[#FBF7EE] border-[#261A16]' },
  1: { label: 'Maltratada', className: 'bg-[#E5A91A] text-[#261A16] border-[#261A16]' },
  2: { label: '¡Perdiendo piezas!', className: 'bg-[#F08A1A] text-[#261A16] border-[#261A16]' },
  3: { label: '¡A punto de romperse!', className: 'bg-[#C82829] text-[#FBF7EE] border-[#261A16] animate-pulse' },
  4: { label: '¡Buenas! Rota', className: 'bg-[#D91E63] text-[#FBF7EE] border-[#261A16]' },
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
  const normalizedCode = normalizeRoomCode(roomCode);
  const matchesInitial = Boolean(
    initialRoomState && normalizeRoomCode(initialRoomState.code) === normalizedCode,
  );

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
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
  const [pinataPickerOpen, setPinataPickerOpen] = useState(false);
  const [presetThumbs, setPresetThumbs] = useState<Partial<Record<PinataPresetId, string>>>(() => {
    const initial: Partial<Record<PinataPresetId, string>> = {};
    for (const preset of PINATA_PRESETS) {
      const cached = getCachedThumbnail(preset.id);
      if (cached) initial[preset.id] = cached;
    }
    return initial;
  });
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [bgMusicPaused, setBgMusicPaused] = useState(false);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [turnStarting, setTurnStarting] = useState(false);
  const [highQuality, setHighQuality] = useState(true);
  const [inStrikeZone, setInStrikeZone] = useState(true);
  const [isDodging, setIsDodging] = useState(false);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [closingRoom, setClosingRoom] = useState(false);

  const pinataPickerRef = useRef<HTMLDivElement | null>(null);
  const prevTurnRunningRef = useRef(false);
  const lastLoadedPresetKeyRef = useRef<string>('');
  const lastTurnStartedAtRef = useRef<number | null>(null);
  const manualShuffleBeforeTurnRef = useRef(false);
  const roomStateRef = useRef<RoomState | null>(null);
  roomStateRef.current = roomState;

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
    if (key !== lastLoadedPresetKeyRef.current) {
      lastLoadedPresetKeyRef.current = key;
      sceneRef.current.loadPinata(roomState.config.presetId, roomState.config.customData);
      sceneRef.current.setDamageStage(roomState.damageStage);
    }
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
    const id = `${result.swingId}-${Date.now()}`;
    let text = '¡DALE!';
    let color = '#E5A91A';

    if (result.outcome === 'miss') {
      text = '¡ESQUIVÓ!';
      color = '#E3EFF5';
    } else if (result.outcome === 'critical') {
      text = '¡GOLPAZO!';
      color = '#F08A1A';
    } else if (result.outcome === 'break') {
      text = '¡BUENAS!';
      color = '#C82829';
    } else {
      const words = ['¡TOMA!', '¡DALE!', '¡PUM!', '¡BUENAS!'];
      text = words[Math.floor(Math.random() * words.length)];
      color = '#E5A91A';
    }

    const subtext =
      result.outcome === 'miss'
        ? `${result.playerName} abanicó el aire`
        : `${result.playerName} · ${Math.round(result.power * 100)}% fuerza`;

    setCallouts((prev) => [...prev.slice(-3), { id, text, subtext, color }]);
    window.setTimeout(() => {
      setCallouts((prev) => prev.filter((c) => c.id !== id));
    }, 1100);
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
      audioRef.current?.unlock();
      setAudioUnlocked(true);
      audioRef.current?.stopBackgroundMusic();
      const dur = ytPlayerRef.current?.playFromStart() ?? null;
      if (dur) {
        setSongProgress({ currentSec: 0, durationSec: dur });
        const cur = roomStateRef.current;
        if (cur) {
          socket.emit('turn:update_duration', { roomCode: cur.code, durationSec: dur });
        }
      }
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
        ytPlayerRef.current?.stop();
        setSongProgress(null);
        window.setTimeout(() => setShowVictoryModal(true), 1700);
      }
    };

    const onRestarted = (next: RoomState) => {
      setTurnStarting(false);
      setShowVictoryModal(false);
      audioRef.current?.stopCelebrationMusic();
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
    socket.on('pinata:hit_result', onHitResult);
    socket.on('game:restarted', onRestarted);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      socket.off('connect', rejoinHost);
      socket.off('room:state', onRoomState);
      socket.off('host:evaluate_swing', onEvaluateSwing);
      socket.off('host:play_turn_song', onPlayTurnSong);
      socket.off('pinata:hit_result', onHitResult);
      socket.off('game:restarted', onRestarted);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [normalizedCode, matchesInitial, pushCallout]);

  const triggerTestSwing = useCallback(() => {
    const current = roomStateRef.current;
    if (!current || current.phase === 'broken') return;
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

  // Spacebar shortcut to test hitting the piñata directly on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !galleryOpen &&
        !pinataPickerOpen &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        triggerTestSwing();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [galleryOpen, pinataPickerOpen, triggerTestSwing]);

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
  const isTurnRunning = Boolean(roomState?.turnActive) || turnStarting;
  const showStageBadge = Boolean(
    roomState && (isTurnRunning || roomState.damageStage > 0),
  );

  // Auto-close piñata dropdown when a turn starts
  useEffect(() => {
    if (isTurnRunning && !prevTurnRunningRef.current) {
      setPinataPickerOpen(false);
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
    setTurnStarting(false);
    audioRef.current?.unlock();
    audioRef.current?.stopCelebrationMusic();
    ytPlayerRef.current?.stop();
    setSongProgress(null);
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

  // Manage festive ambient background music:
  // Plays softly whenever there is NO active YouTube turn song (and piñata isn't broken),
  // and turns off immediately when the YouTube turn song starts or host pauses it.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUnlocked || bgMusicPaused) {
      audio?.stopBackgroundMusic();
      return;
    }
    const isYoutubeTurnPlaying =
      turnStarting ||
      (Boolean(roomState?.turnActive) &&
        roomState?.turnEndsAt !== null &&
        roomState?.phase === 'playing');
    const isBroken = roomState?.phase === 'broken';

    if (isYoutubeTurnPlaying || isBroken) {
      audio.stopBackgroundMusic();
    } else {
      audio.startBackgroundMusic();
    }

    return () => {
      // keep playing across minor state updates; cleaned up on unmount below
    };
  }, [audioUnlocked, bgMusicPaused, turnStarting, roomState?.turnActive, roomState?.turnEndsAt, roomState?.phase]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.onTrackChange(setCurrentTrackIndex);
    setCurrentTrackIndex(audio.getCurrentTrackIndex());
    return () => {
      audio.onTrackChange(null);
      audio.stopBackgroundMusic();
      audio.stopCelebrationMusic();
    };
  }, []);

  const handleStartTurn = () => {
    if (!roomState) return;
    setTurnStarting(true);
    audioRef.current?.unlock();
    setAudioUnlocked(true);
    audioRef.current?.stopBackgroundMusic();
    const knownDuration = ytPlayerRef.current?.playFromStart() ?? undefined;
    setSongProgress(knownDuration ? { currentSec: 0, durationSec: knownDuration } : null);
    getSocket().emit('turn:start', {
      roomCode: roomState.code,
      durationSec: knownDuration,
    });
  };

  const handleEndTurn = () => {
    if (!roomState) return;
    setTurnStarting(false);
    ytPlayerRef.current?.stop();
    setSongProgress(null);
    getSocket().emit('turn:end', { roomCode: roomState.code, advance: true });
  };

  const handleSelectPlayer = (playerId: string) => {
    if (!roomState) return;
    setTurnStarting(false);
    ytPlayerRef.current?.stop();
    setSongProgress(null);
    getSocket().emit('turn:select_player', { roomCode: roomState.code, playerId });
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!roomState) return;
    if (roomState.activePlayerId === playerId && roomState.turnActive) {
      setTurnStarting(false);
      ytPlayerRef.current?.stop();
      setSongProgress(null);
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
    if (!current || !current.turnActive) return;
    setSongProgress(null);
    getSocket().emit('turn:end', { roomCode: current.code, advance: true });
  }, []);

  const toggleBgMusicPaused = () => {
    if (!audioUnlocked) {
      audioRef.current?.setMuted(false);
      audioRef.current?.setBgMusicMode('playlist');
      audioRef.current?.unlock();
      setBgMusicPaused(false);
      setAudioUnlocked(true);
      return;
    }
    setBgMusicPaused((v) => !v);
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
        title: roomState?.title || 'Piñata Virtual',
        text: `¡Únete a la piñata virtual! PIN: ${formattedPin}`,
        url: joinUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const handleConfirmCloseRoom = () => {
    if (!roomState || closingRoom) return;
    setClosingRoom(true);
    audioRef.current?.stopBackgroundMusic();
    audioRef.current?.stopCelebrationMusic();
    ytPlayerRef.current?.stop();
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
              <h1 className="font-display text-2xl font-black">Conectando con tu sala...</h1>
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
              <h1 className="font-display text-2xl font-black">Esta sala no existe o ya terminó</h1>
              <p className="text-sm text-[#665249] leading-relaxed">
                El PIN{' '}
                <strong className="font-mono text-[#261A16] bg-[#F6ECD6] px-1.5 py-0.5 rounded border border-[#261A16]/25">
                  {formattedPin}
                </strong>{' '}
                no tiene una sesión activa. Las salas se borran automáticamente al cerrarse.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/', true)}
                className="loteria-btn px-6 py-3 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-sm font-extrabold uppercase tracking-wider"
              >
                Ir al inicio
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
              <h1 className="font-display text-2xl font-black">Esta sala ya tiene anfitrión</h1>
              <p className="text-sm text-[#665249] leading-relaxed">
                Solo el navegador que creó la sala{' '}
                <strong className="font-mono text-[#261A16] bg-[#F6ECD6] px-1.5 py-0.5 rounded border border-[#261A16]/25">
                  {formattedPin}
                </strong>{' '}
                puede controlarla. Puedes entrar como jugador para golpear la piñata.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate(`/join/${normalizedCode}`, true)}
                  className="loteria-btn px-5 py-2.5 rounded-[4px] bg-[#1E6FA8] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wider"
                >
                  Entrar como jugador
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/', true)}
                  className="loteria-btn px-5 py-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase tracking-wider"
                >
                  Volver al inicio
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
        if (!audioUnlocked) setAudioUnlocked(true);
      }}
    >
      {/* Full-bleed 3D Three.js Stage */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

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
            title="Elegir piñata"
            className="loteria-btn w-full flex items-center gap-2.5 rounded-[6px] bg-[#FBF7EE] text-[#261A16] pl-1.5 pr-3 py-1.5 disabled:opacity-45"
          >
            <div className="w-9 h-9 rounded-[4px] bg-[#F6ECD6] border border-[#261A16]/20 overflow-hidden flex items-center justify-center shrink-0">
              {presetThumbs[currentPreset.id] && (
                <img
                  src={presetThumbs[currentPreset.id]}
                  alt={currentPreset.name}
                  className="w-8 h-8 object-contain"
                />
              )}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#D91E63] leading-none">
                Elige la piñata
              </div>
              <div className="text-xs sm:text-sm font-extrabold tracking-tight leading-tight text-[#261A16] truncate mt-0.5">
                {currentPreset.name}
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
                  {stageBadge.label}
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
                      ? '¡Esquivando arriba!'
                      : inStrikeZone
                        ? 'En zona de golpe'
                        : 'Moviéndose...'}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-[#261A16]">
                    <Users className="w-3 h-3" />
                    {connectedCount} {connectedCount === 1 ? 'palo de piñata' : 'palos de piñata'}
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
                    Elige la piñata
                  </span>
                  <span className="font-mono text-[10px] font-bold text-[#665249]">
                    {PINATA_PRESETS.length} diseños
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {PINATA_PRESETS.map((preset) => {
                    const selected = roomState.config.presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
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
                              alt={preset.name}
                              className="h-20 w-20 object-contain drop-shadow-[0_4px_8px_rgba(38,26,22,0.18)]"
                            />
                          )}
                        </div>
                        <span className="text-xs font-extrabold leading-tight text-center w-full truncate">
                          {preset.name}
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
          <button
            type="button"
            onClick={triggerTestSwing}
            disabled={!roomState || roomState.phase === 'broken'}
            title="Probar golpe desde la computadora (Barra Espaciadora)"
            className="loteria-btn hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] bg-[#FBF7EE] text-[#261A16] text-xs font-extrabold disabled:opacity-45"
          >
            🏏 Golpe de prueba{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-[#EFE4CC] border border-[#261A16]/30 text-[10px] font-mono">
              Espacio
            </kbd>
          </button>

          {roomState?.phase === 'broken' && (
            <button
              type="button"
              onClick={handleRestart}
              className="loteria-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[#2A7B4F] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wide"
            >
              <RotateCcw className="w-4 h-4" />
              Nueva
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleQuality();
            }}
            className={`loteria-btn p-2 rounded-[6px] ${
              highQuality
                ? 'bg-[#E5A91A] text-[#261A16]'
                : 'bg-[#FBF7EE] text-[#665249]'
            }`}
            title={
              highQuality
                ? 'Calidad HD con brillo activada (clic para modo ligero)'
                : 'Modo ligero activado (clic para activar calidad HD)'
            }
            aria-label={highQuality ? 'Desactivar calidad HD' : 'Activar calidad HD'}
          >
            {highQuality ? <Lightbulb className="w-4 h-4" /> : <LightbulbOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setStrikePanelHidden((v) => !v)}
            className={`loteria-btn p-2 rounded-[6px] ${
              !strikePanelHidden
                ? 'bg-[#2A7B4F] text-[#FBF7EE]'
                : 'bg-[#FBF7EE] text-[#261A16]'
            }`}
            title="Mostrar/ocultar control de puntos de golpe"
          >
            <Target className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setQrHidden((v) => !v)}
            className={`loteria-btn p-2 rounded-[6px] ${
              !qrHidden
                ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                : 'bg-[#FBF7EE] text-[#261A16]'
            }`}
            title="Mostrar/ocultar código QR"
          >
            <QrCode className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleBgMusicPaused();
            }}
            className={`loteria-btn inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[6px] text-xs font-extrabold ${
              !audioUnlocked
                ? 'bg-[#E5A91A] text-[#261A16] animate-pulse'
                : bgMusicPaused
                  ? 'bg-[#FBF7EE] text-[#C82829]'
                  : 'bg-[#2A7B4F] text-[#FBF7EE]'
            }`}
            title={
              !audioUnlocked
                ? 'Activar música de fondo'
                : bgMusicPaused
                  ? 'Reanudar música de fondo'
                  : 'Pausar música de fondo'
            }
          >
            {audioUnlocked && bgMusicPaused ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2
                className={`w-4 h-4 ${
                  audioUnlocked && !bgMusicPaused && !isTurnRunning && roomState?.phase !== 'broken'
                    ? 'animate-music-blink'
                    : ''
                }`}
              />
            )}
            <span className="hidden sm:inline">Música</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setGalleryOpen(true);
            }}
            className="loteria-btn p-2 rounded-[6px] bg-[#D91E63] text-[#FBF7EE]"
            title="Reglas y ajustes"
            aria-label="Reglas y ajustes"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCloseConfirmOpen(true);
            }}
            className="loteria-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-[6px] bg-[#FBF7EE] text-[#C82829] text-xs font-extrabold"
            title="Cerrar sala y borrar la sesión"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Cerrar sala</span>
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

      {/* YouTube Turn Song Player ("¡Dale, dale, dale!") */}
      {roomState && (
        <YouTubeSongPlayer
          ref={ytPlayerRef}
          videoId={roomState.config.turnYoutubeVideoId}
          active={roomState.turnActive && roomState.turnEndsAt !== null && roomState.phase === 'playing'}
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
          onStartTurn={handleStartTurn}
          onEndTurn={handleEndTurn}
          onSelectPlayer={handleSelectPlayer}
          onRemovePlayer={handleRemovePlayer}
          onToggleContinuous={(continuous) => handleUpdateConfig({ continuousMode: continuous })}
        />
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
                La Sala
              </span>
              <button
                type="button"
                onClick={() => setQrExpanded(true)}
                className="p-1 rounded hover:bg-[#EFE4CC] text-[#261A16] shrink-0 transition"
                title="Agrandar QR"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {qrDataUrl && (
              <div className="bg-white rounded-[4px] border-[1.5px] border-[#261A16] p-1.5">
                <img
                  src={qrDataUrl}
                  alt="Código QR para conectar celular"
                  className="w-full h-auto"
                />
              </div>
            )}

            <div className="kermes-perf pt-1.5 text-center">
              <div className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#665249]">
                Boleto · PIN de sala
              </div>
              <div className="text-xl font-bold font-mono tracking-[0.14em] text-[#261A16]">
                {formattedPin}
              </div>
              <div className="text-[10px] font-medium text-[#665249]">
                Presencial o remoto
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
                {linkCopied ? '¡Copiado!' : 'Copiar link'}
              </button>
              {canNativeShare && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleShareLink();
                  }}
                  className="loteria-btn p-1.5 rounded-[4px] bg-[#E5A91A] text-[#261A16]"
                  title="Compartir link"
                  aria-label="Compartir link"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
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
                  Escanea o comparte el link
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
                  <img src={qrDataUrl} alt="QR grande de sala" className="w-full h-auto" />
                </div>
              )}
              <div className="kermes-perf pt-3">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#665249]">
                  PIN de sala
                </div>
                <div className="text-4xl font-bold font-mono tracking-[0.16em] text-[#261A16] mt-0.5">
                  {formattedPin}
                </div>
                <div className="text-[11px] font-mono text-[#1E6FA8] mt-1.5 break-all">
                  {joinUrl}
                </div>
                <div className="text-[11px] font-semibold text-[#665249] mt-1">
                  Comparte el enlace en remoto o escanea presencial desde el celular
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
                  {linkCopied ? '¡Copiado!' : 'Copiar link'}
                </button>
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleShareLink()}
                    className="loteria-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Compartir
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQrExpanded(false)}
                  className="loteria-btn inline-flex items-center gap-1 px-3 py-2 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  Cerrar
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
                  ¿Cerrar la sala?
                </h2>
                <p className="text-xs text-[#665249] leading-relaxed">
                  Se desconectarán todos los jugadores y se borrará por completo la sesión{' '}
                  <strong className="font-mono text-[#261A16] bg-[#E5A91A]/40 px-1 rounded">
                    {formattedPin}
                  </strong>
                  . No se guarda ningún registro.
                </p>
              </div>
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={closingRoom}
                  onClick={() => setCloseConfirmOpen(false)}
                  className="loteria-btn flex-1 py-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={closingRoom}
                  onClick={handleConfirmCloseRoom}
                  className="loteria-btn flex-1 py-2.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase disabled:opacity-50"
                >
                  {closingRoom ? 'Cerrando...' : 'Cerrar y borrar'}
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
          onToggleBgMusicPaused={toggleBgMusicPaused}
          currentTrackIndex={currentTrackIndex}
          onSelectPlaylistTrack={(idx) => {
            audioRef.current?.setBgMusicMode('playlist');
            audioRef.current?.selectPlaylistTrack(idx);
            setBgMusicPaused(false);
            if (!audioUnlocked) {
              audioRef.current?.setMuted(false);
              audioRef.current?.unlock();
              setAudioUnlocked(true);
            }
          }}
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
    </div>
  );
};
