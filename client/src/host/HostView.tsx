import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Link2,
  Maximize2,
  Minimize2,
  Palette,
  QrCode,
  RotateCcw,
  Target,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CreateRoomAck,
  HitResultPayload,
  PinataConfig,
  RoomState,
  ServerSwingEvent,
} from '../../../shared/types';
import { HostAudio } from '../engine/HostAudio';
import { PinataScene } from '../engine/PinataScene';
import { getSocket } from '../lib/socket';
import { PinataGallery } from './PinataGallery';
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

const PRESET_LABELS: Record<string, string> = {
  figma: 'Figma 3D',
  star7: 'Estrella 7 Picos',
  burrito: 'Burrito',
  taco: 'Taco',
  heart: 'Corazón',
  custom: 'Personalizada',
};

const DAMAGE_STAGE_BADGE: Record<number, { label: string; className: string }> = {
  0: { label: 'Intacta', className: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30' },
  1: { label: 'Maltratada', className: 'bg-amber-500/20 text-amber-200 border-amber-400/35' },
  2: { label: '¡Perdiendo piezas!', className: 'bg-orange-500/25 text-orange-200 border-orange-400/45' },
  3: { label: '🔥 ¡A punto de romperse!', className: 'bg-red-500/30 text-red-100 border-red-400/55 animate-pulse' },
  4: { label: '🎉 ¡Rota!', className: 'bg-yellow-400/25 text-yellow-200 border-yellow-300/50' },
};

export const HostView: React.FC = () => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PinataScene | null>(null);
  const ytPlayerRef = useRef<YouTubeSongPlayerHandle | null>(null);
  const audioRef = useRef<HostAudio | null>(null);
  if (!audioRef.current) {
    audioRef.current = new HostAudio();
  }

  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [songProgress, setSongProgress] = useState<{ currentSec: number; durationSec: number } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrExpanded, setQrExpanded] = useState(false);
  const [qrHidden, setQrHidden] = useState(false);
  const [strikePanelHidden, setStrikePanelHidden] = useState(false);
  const [strikePanelMinimized, setStrikePanelMinimized] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [turnStarting, setTurnStarting] = useState(false);
  const [highQuality, setHighQuality] = useState(true);
  const [inStrikeZone, setInStrikeZone] = useState(true);
  const [isDodging, setIsDodging] = useState(false);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [showVictoryModal, setShowVictoryModal] = useState(false);

  const lastLoadedPresetKeyRef = useRef<string>('');
  const lastTurnStartedAtRef = useRef<number | null>(null);
  const manualShuffleBeforeTurnRef = useRef(false);
  const roomStateRef = useRef<RoomState | null>(null);
  roomStateRef.current = roomState;

  const joinUrl = useMemo(() => {
    if (!roomState?.code) return '';
    return `${window.location.origin}/play/${roomState.code}`;
  }, [roomState?.code]);

  // Mount Three.js 3D scene
  useEffect(() => {
    if (!canvasHostRef.current) return;
    const scene = new PinataScene(canvasHostRef.current, {
      onStrikeZoneChange: (inZone, dodging) => {
        setInStrikeZone(inZone);
        setIsDodging(dodging);
      },
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Generate QR code whenever joinUrl changes
  useEffect(() => {
    if (!joinUrl) return;
    void QRCode.toDataURL(joinUrl, {
      width: 340,
      margin: 2,
      color: { dark: '#140a24', light: '#ffffff' },
    }).then(setQrDataUrl);
  }, [joinUrl]);

  // Sync piñata model, evasion difficulty & strike zone mode when room config updates
  useEffect(() => {
    if (!roomState || !sceneRef.current) return;
    const key = `${roomState.config.presetId}|${roomState.config.customData?.imageDataUrl?.slice(0, 48) ?? ''}|${roomState.config.customData?.shape ?? ''}`;
    if (key !== lastLoadedPresetKeyRef.current) {
      lastLoadedPresetKeyRef.current = key;
      sceneRef.current.loadPinata(roomState.config.presetId, roomState.config.customData);
      sceneRef.current.setDamageStage(roomState.damageStage);
    }
    sceneRef.current.setEvasionDifficulty(roomState.config.evasion);
    sceneRef.current.setStrikeZoneMode(roomState.config.strikeZoneMode ?? 'classic');
  }, [roomState]);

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
    let color = result.playerColor || '#0ACF83';

    if (result.outcome === 'miss') {
      text = '¡ESQUIVÓ! 💨';
      color = '#94A3B8';
    } else if (result.outcome === 'critical') {
      text = '🔥 ¡GOLPAZO CRÍTICO!';
      color = '#F24E1E';
    } else if (result.outcome === 'break') {
      text = '🎉 ¡SE ROMPIÓ!';
      color = '#FACC15';
    } else {
      const words = ['¡TOMA!', '¡DALE!', '¡PUM!', '¡DURO!'];
      text = words[Math.floor(Math.random() * words.length)];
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

    const createOrRejoin = () => {
      const savedCode = sessionStorage.getItem('pinata_host_room_code');
      if (savedCode) {
        socket.emit('room:rejoin_host', savedCode, (ack: CreateRoomAck) => {
          if (ack?.ok && ack.state) {
            sessionStorage.setItem('pinata_host_room_code', ack.state.code);
            setRoomState(ack.state);
          }
        });
      } else {
        socket.emit('room:create', undefined, (ack: CreateRoomAck) => {
          if (ack?.ok && ack.state) {
            sessionStorage.setItem('pinata_host_room_code', ack.state.code);
            setRoomState(ack.state);
          }
        });
      }
    };

    if (socket.connected) {
      createOrRejoin();
    }
    socket.on('connect', createOrRejoin);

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
        if (socket.connected) createOrRejoin();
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
      socket.off('connect', createOrRejoin);
      socket.off('room:state', onRoomState);
      socket.off('host:evaluate_swing', onEvaluateSwing);
      socket.off('host:play_turn_song', onPlayTurnSong);
      socket.off('pinata:hit_result', onHitResult);
      socket.off('game:restarted', onRestarted);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pushCallout]);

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

  // Spacebar shortcut to test hitting the piñata directly on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !galleryOpen && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        triggerTestSwing();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [galleryOpen, triggerTestSwing]);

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

  // Manage festive ambient background music:
  // Plays softly whenever there is NO active YouTube turn song (and piñata isn't broken),
  // and turns off immediately when the YouTube turn song starts!
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUnlocked || muted) {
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
  }, [audioUnlocked, muted, turnStarting, roomState?.turnActive, roomState?.turnEndsAt, roomState?.phase]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.stopBackgroundMusic();
      audio?.stopCelebrationMusic();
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

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
    if (!next) {
      audioRef.current?.unlock();
      setAudioUnlocked(true);
    }
  };

  const toggleQuality = () => {
    const next = !highQuality;
    setHighQuality(next);
    sceneRef.current?.setHighQuality(next);
  };

  const connectedCount = roomState?.players.filter((p) => p.connected).length ?? 0;
  const stageBadge = DAMAGE_STAGE_BADGE[roomState?.damageStage ?? 0] ?? DAMAGE_STAGE_BADGE[0];

  return (
    <div
      className="relative w-screen h-dvh overflow-hidden bg-gradient-to-b from-[#0b0716] via-[#170c2b] to-[#110820] select-none"
      onClick={() => {
        audioRef.current?.unlock();
        if (!audioUnlocked) setAudioUnlocked(true);
      }}
    >
      {/* Full-bleed 3D Three.js Stage */}
      <div ref={canvasHostRef} className="absolute inset-0 w-full h-full" />

      {/* Top HUD Bar */}
      <header className="fixed top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-3 bg-[#150c28]/80 backdrop-blur-md border border-white/12 rounded-2xl px-4 py-2.5 shadow-xl">
          <div className="text-2xl leading-none">🪅</div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black tracking-tight leading-none">
                Piñata Virtual
              </h1>
              {roomState && (
                <>
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[11px] font-bold text-amber-300">
                    {PRESET_LABELS[roomState.config.presetId] || '3D'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${stageBadge.className}`}
                  >
                    {stageBadge.label}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-white/65">
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  inStrikeZone ? 'text-emerald-300' : 'text-orange-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    inStrikeZone ? 'bg-emerald-400' : 'bg-orange-400'
                  }`}
                />
                {isDodging
                  ? '¡Esquivando arriba!'
                  : inStrikeZone
                    ? 'En zona de golpe'
                    : 'Moviéndose...'}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3 h-3" />
                {connectedCount} {connectedCount === 1 ? 'palo' : 'palos'}
              </span>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={triggerTestSwing}
            disabled={!roomState || roomState.phase === 'broken'}
            title="Probar golpe desde la computadora (Barra Espaciadora)"
            className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-bold backdrop-blur-md transition disabled:opacity-40"
          >
            🏏 Golpe de prueba <kbd className="px-1.5 py-0.5 rounded bg-black/40 text-[10px]">Espacio</kbd>
          </button>

          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#F24E1E] to-[#A259FF] text-xs sm:text-sm font-extrabold shadow-lg shadow-purple-600/25 hover:brightness-110 active:scale-95 transition"
          >
            <Palette className="w-4 h-4" />
            Estilos / Foto
          </button>

          {roomState?.phase === 'broken' && (
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-emerald-500 text-black text-xs sm:text-sm font-black shadow-lg active:scale-95 transition"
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
            className={`px-2.5 py-2.5 rounded-2xl border backdrop-blur-md text-[11px] font-extrabold transition ${
              highQuality
                ? 'bg-white/12 border-amber-400/35 text-amber-200'
                : 'bg-[#150c28]/80 border-white/12 text-white/60'
            }`}
            title="Cambiar calidad gráfica (HD con Bloom / Ligero)"
          >
            {highQuality ? 'HD' : 'Ligero'}
          </button>

          <button
            type="button"
            onClick={() => setStrikePanelHidden((v) => !v)}
            className={`p-2.5 rounded-2xl border backdrop-blur-md transition ${
              !strikePanelHidden
                ? 'bg-white/15 border-emerald-400/35 text-emerald-300'
                : 'bg-[#150c28]/80 border-white/12 text-white/70'
            }`}
            title="Mostrar/ocultar control de puntos de golpe"
          >
            <Target className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setQrHidden((v) => !v)}
            className={`p-2.5 rounded-2xl border backdrop-blur-md transition ${
              !qrHidden
                ? 'bg-white/15 border-white/25 text-amber-300'
                : 'bg-[#150c28]/80 border-white/12 text-white/70'
            }`}
            title="Mostrar/ocultar código QR"
          >
            <QrCode className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!audioUnlocked) {
                setMuted(false);
                audioRef.current?.setMuted(false);
                audioRef.current?.unlock();
                setAudioUnlocked(true);
              } else {
                toggleMute();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl border backdrop-blur-md transition text-xs font-bold ${
              !audioUnlocked && !muted
                ? 'bg-amber-400/20 border-amber-400/50 text-amber-200 animate-pulse'
                : 'bg-[#150c28]/80 border-white/12 text-white/85 hover:bg-white/15'
            }`}
            title={muted ? 'Activar sonido' : !audioUnlocked ? 'Activar música festiva' : 'Silenciar'}
          >
            {muted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}
            {!audioUnlocked && !muted && <span className="hidden sm:inline">Música</span>}
          </button>
        </div>
      </header>

      {/* Center Floating Impact Callouts */}
      <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
        {callouts.map((c) => (
          <div
            key={c.id}
            className="animate-float-pop absolute left-1/2 top-[34%] text-center whitespace-nowrap"
          >
            <div
              className="text-3xl sm:text-5xl font-black tracking-tight drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
              style={{ color: c.color }}
            >
              {c.text}
            </div>
            <div className="text-xs sm:text-sm font-bold text-white/90 bg-black/55 px-3 py-0.5 rounded-full inline-block mt-1">
              {c.subtext}
            </div>
          </div>
        ))}
      </div>

      {/* YouTube Turn Song Player ("¡Dale, dale, dale!") */}
      {roomState && (
        <YouTubeSongPlayer
          ref={ytPlayerRef}
          videoId={roomState.config.turnYoutubeVideoId}
          active={roomState.turnActive && roomState.turnEndsAt !== null && roomState.phase === 'playing'}
          muted={muted}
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

      {/* Floating Strike Zone Control Panel (top-right) */}
      {roomState && roomState.phase !== 'broken' && !strikePanelHidden && (
        <StrikeZonePanel
          mode={roomState.config.strikeZoneMode ?? 'classic'}
          turnActive={roomState.turnActive}
          minimized={strikePanelMinimized}
          onChangeMode={(strikeZoneMode) => handleUpdateConfig({ strikeZoneMode })}
          onShufflePositions={handleShuffleStrikeZones}
          onToggleMinimized={() => setStrikePanelMinimized((v) => !v)}
          onHide={() => setStrikePanelHidden(true)}
        />
      )}

      {/* Compact QR Card (bottom-right) */}
      {roomState && !qrHidden && !qrExpanded && (
        <aside className="fixed bottom-5 right-5 z-20 w-56 rounded-3xl bg-[#160d29]/88 backdrop-blur-xl border border-white/15 p-3.5 shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider leading-tight text-amber-300 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              Vincula tu palo de piñata
            </span>
            <button
              type="button"
              onClick={() => setQrExpanded(true)}
              className="p-1 rounded-lg hover:bg-white/15 text-white/70 shrink-0"
              title="Agrandar QR"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {qrDataUrl && (
            <div className="bg-white rounded-2xl p-2 shadow-inner">
              <img src={qrDataUrl} alt="Código QR para conectar celular" className="w-full h-auto rounded-lg" />
            </div>
          )}

          <div className="text-center">
            <div className="text-[10px] uppercase tracking-widest text-white/55">Código de sala</div>
            <div className="text-xl font-black tracking-[0.28em] text-white">{roomState.code}</div>
          </div>
        </aside>
      )}

      {/* Expanded Fullscreen QR Modal for Big TV / Party Room */}
      {roomState && qrExpanded && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setQrExpanded(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#180e2e] border border-white/20 p-6 text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black text-amber-300 text-left leading-snug">
                Escanea para usar tu celular como palo de piñata 🏏
              </span>
              <button
                type="button"
                onClick={() => setQrExpanded(false)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {qrDataUrl && (
              <div className="bg-white rounded-2xl p-3">
                <img src={qrDataUrl} alt="QR grande de sala" className="w-full h-auto" />
              </div>
            )}
            <div>
              <div className="text-xs uppercase tracking-widest text-white/55">Código de sala</div>
              <div className="text-4xl font-black tracking-[0.35em] mt-1">{roomState.code}</div>
              <div className="text-[11px] text-white/50 mt-2 break-all">{joinUrl}</div>
            </div>
            <button
              type="button"
              onClick={() => setQrExpanded(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 text-xs font-bold"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Minimizar QR
            </button>
          </div>
        </div>
      )}

      {/* Piñata Style & Image Upload Modal */}
      {galleryOpen && roomState && (
        <PinataGallery
          config={roomState.config}
          aiStylizeAvailable={roomState.aiStylizeAvailable}
          onUpdateConfig={handleUpdateConfig}
          onClose={() => setGalleryOpen(false)}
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
