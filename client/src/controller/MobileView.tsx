import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Hand,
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
  STICK_COLORS,
  formatRoomCode,
  normalizeRoomCode,
  type CheckRoomAck,
  type FeedbackSound,
  type HitResultPayload,
  type JoinPlayerAck,
  type RoomClosedPayload,
  type RoomState,
  type SwingPayload,
} from '../../../shared/types';
import { getSocket } from '../lib/socket';
import { LoteriaStickArt, PapelPicadoBanner } from '../components/FestiveDecor';
import { MobileFeedbackEngine } from './hapticAudio';
import {
  MobileSensorController,
  type SensorSensitivity,
  type SensorStatus,
} from './sensorEngine';
import { ScreenWakeLockManager } from './wakeLock';

interface MobileViewProps {
  initialRoomCode: string;
  onNavigateHome?: () => void;
}

const SOUND_OPTIONS: Array<{ id: FeedbackSound; label: string; emoji: string }> = [
  { id: 'boxing_bell', label: 'Campana de box', emoji: '🔔' },
  { id: 'party_horn', label: 'Corneta fiesta', emoji: '🎺' },
  { id: 'cowbell', label: 'Cencerro', emoji: '🥁' },
];

export const MobileView: React.FC<MobileViewProps> = ({ initialRoomCode, onNavigateHome }) => {
  const [roomCode, setRoomCode] = useState(() => normalizeRoomCode(initialRoomCode).slice(0, 8));
  const [roomPreview, setRoomPreview] = useState<CheckRoomAck | null>(null);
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
  const [motionLevel, setMotionLevel] = useState(0);
  const [lastOutcome, setLastOutcome] = useState<HitResultPayload | null>(null);
  const [flashColor, setFlashColor] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [socketConnected, setSocketConnected] = useState(() => getSocket().connected);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const feedbackRef = useRef<MobileFeedbackEngine | null>(null);
  const sensorRef = useRef<MobileSensorController | null>(null);
  const wakeLockRef = useRef<ScreenWakeLockManager | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastSpaceSwingRef = useRef(0);
  const prevIsMyTurnRef = useRef(false);
  const sessionRef = useRef<{
    roomCode: string;
    playerId: string;
    name: string;
    color: string;
  } | null>(null);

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

  useEffect(() => {
    if (!isMyTurn) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [isMyTurn]);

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

  // Desktop / Meet-Zoom Spacebar swing handler when it is this player's turn
  useEffect(() => {
    if (!isMyTurn) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const now = performance.now();
      if (now - lastSpaceSwingRef.current < 280) return;
      lastSpaceSwingRef.current = now;
      e.preventDefault();
      feedbackRef.current?.unlock();
      const power = Number((0.62 + Math.random() * 0.36).toFixed(2));
      const dirX = Math.random() > 0.5 ? 0.82 : -0.82;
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMyTurn]);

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
        },
        (ack: JoinPlayerAck) => {
          if (!ack?.ok || !ack.state || !ack.playerId) {
            // Room no longer exists (e.g., host restarted) -> return cleanly to Join screen
            sessionRef.current = null;
            void wakeLockRef.current?.disable();
            sensorRef.current?.stop();
            setSensorStatus('idle');
            setPlayerId(null);
            setRoomState(null);
            setJoinError(
              ack?.error || 'La sala anterior se cerró. Escanea el QR nuevamente para entrar.',
            );
            return;
          }
          sessionRef.current = { ...sess, playerId: ack.playerId };
          setPlayerId(ack.playerId);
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
      // If this player was removed by the host, cleanly exit to join screen
      const sess = sessionRef.current;
      if (sess && !next.players.some((p) => p.id === sess.playerId)) {
        sessionRef.current = null;
        void wakeLockRef.current?.disable();
        sensorRef.current?.stop();
        setSensorStatus('idle');
        setPlayerId(null);
        setRoomState(null);
        setJoinError('Saliste de la lista de participantes. Puedes volver a entrar cuando gustes.');
      }
    };

    const onHitResult = (result: HitResultPayload) => {
      if (!playerId || result.playerId !== playerId) return;
      setLastOutcome(result);
      feedbackRef.current?.playHitFeedback(result.outcome, feedbackSound, result.power);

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
      void wakeLockRef.current?.disable();
      sensorRef.current?.stop();
      setSensorStatus('idle');
      setPlayerId(null);
      setRoomState(null);
      setRoomPreview({ exists: false });
      setLastOutcome(null);
      setJoinError(payload?.reason || 'El anfitrión cerró la sala.');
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
      });
      sensorRef.current.setSensitivity(sensitivity);
    }
    const status = await sensorRef.current.start();
    setSensorStatus(status);
    return status;
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeRoomCode(roomCode);
    if (cleanCode.length < 4) {
      setJoinError('Ingresa el PIN de 6 dígitos que aparece en pantalla.');
      return;
    }

    setJoining(true);
    setJoinError(null);

    // Must request iOS sensor permission, wake lock & unlock audio directly inside user tap!
    await activateSensors();
    void wakeLockRef.current?.enable();

    const cleanName = name.trim() || `Jugador ${Math.floor(10 + Math.random() * 89)}`;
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
          setJoinError(ack?.error || 'No pudimos conectarte a la sala.');
          return;
        }
        sessionRef.current = {
          roomCode: ack.state.code,
          playerId: ack.playerId,
          name: cleanName,
          color,
        };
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
    void wakeLockRef.current?.disable();
    sensorRef.current?.stop();
    setSensorStatus('idle');
    setPlayerId(null);
    setRoomState(null);
    setLastOutcome(null);
    setJoinError(null);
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

  // ---------------- JOIN SCREEN ----------------
  if (!playerId || !roomState) {
    return (
      <div className="min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col overflow-x-hidden">
        <PapelPicadoBanner variant="compact" />

        <div className="max-w-md w-full mx-auto space-y-4 px-4 pt-3 pb-10 flex-1 flex flex-col justify-center">
          {onNavigateHome && (
            <button
              type="button"
              onClick={onNavigateHome}
              className="self-start inline-flex items-center gap-1.5 text-xs font-extrabold text-[#665249] hover:text-[#261A16] transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver al inicio
            </button>
          )}

          <div className="text-center space-y-1.5">
            <div className="kermes-stamp inline-flex items-center gap-1.5 px-3 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-[0.1em]">
              <Smartphone className="w-3 h-3" />
              Controlador · Palo de piñata
            </div>
            <h1 className="font-display text-3xl font-black tracking-tight text-[#261A16]">
              ¡Dale a la Piñata!
            </h1>
            <p className="text-xs text-[#665249] leading-relaxed">
              Usa el giroscopio en celular, o toca / presiona{' '}
              <strong className="text-[#261A16]">Espacio</strong> desde tu computadora.
            </p>
          </div>

          <form onSubmit={handleJoin} className="loteria-card">
            <div className="loteria-card-inner border-[#1E6FA8] p-4 sm:p-5 space-y-4 relative">
              <span className="absolute top-2 left-2.5 font-mono text-xs font-bold text-[#261A16]">
                02
              </span>
              <span className="absolute top-2 right-2.5 text-[9px] font-extrabold uppercase tracking-wider text-[#1E6FA8]">
                Boleto
              </span>

              <div className="space-y-1.5 pt-3">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  PIN de Sala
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
                          {roomPreview.title || 'Sala activa'} · {roomPreview.playerCount ?? 0}{' '}
                          {(roomPreview.playerCount ?? 0) === 1 ? 'conectado' : 'conectados'}
                        </span>
                      </>
                    ) : (
                      <span>No encontramos una sala activa con ese PIN.</span>
                    )}
                  </div>
                )}
              </div>

              <div className="kermes-perf pt-3 space-y-1.5">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  Tu Nombre
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Carlos, Sofi..."
                  className="w-full rounded-[4px] bg-white border-2 border-[#261A16] px-3 py-2.5 text-base font-bold text-[#261A16] placeholder:text-[#665249]/45 focus:outline-none focus:shadow-[3px_3px_0_#C82829]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  Ficha / Color de tu palo de piñata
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
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#665249]">
                  Sonido de golpe en tu celular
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
                      {opt.label}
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
                {joining ? 'Conectando...' : '¡Tomar el palo de piñata y activar giroscopio!'}
              </button>
            </div>
          </form>

          <div className="flex items-start gap-2.5 rounded-[6px] bg-[#F6ECD6] border-[1.5px] border-[#261A16]/35 p-3 text-xs text-[#261A16]">
            <ShieldAlert className="w-4 h-4 shrink-0 text-[#C82829] mt-0.5" />
            <span>
              <strong>Tip de fiesta:</strong> Sujeta firme tu celular con la mano al agitarlo para
              no lanzarlo a la pantalla.
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- CONTROLLER SCREEN ----------------
  const isBroken = roomState.phase === 'broken';
  const isWinner = isBroken && roomState.stats.breakerPlayerId === playerId;
  const connectedPlayers = roomState.players.filter((p) => p.connected);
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
                  <span title="Pantalla encendida activa" className="shrink-0">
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
                  aria-label="Alternar sonido"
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
                  aria-label="Alternar vibración"
                >
                  <Vibrate className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: FeedbackSound =
                      feedbackSound === 'boxing_bell'
                        ? 'party_horn'
                        : feedbackSound === 'party_horn'
                          ? 'cowbell'
                          : 'boxing_bell';
                    setFeedbackSound(next);
                    feedbackRef.current?.unlock();
                    feedbackRef.current?.playHitFeedback('hit', next, 0.85);
                  }}
                  className="px-2 py-1.5 rounded-[4px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] text-[10px] font-extrabold flex items-center gap-1"
                >
                  <Bell className="w-3 h-3 text-[#C82829]" />
                  {feedbackSound === 'boxing_bell'
                    ? 'Campana'
                    : feedbackSound === 'party_horn'
                      ? 'Corneta'
                      : 'Cencerro'}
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
                    {isWinner ? '¡Tú ganaste!' : '¡Buenas!'}
                  </div>
                  <p className="text-sm text-[#665249]">
                    Golpe final por{' '}
                    <strong className="text-[#261A16] bg-[#E5A91A]/45 px-1.5 py-0.5 rounded-[3px]">
                      {roomState.stats.breakerName}
                    </strong>
                    . Espera en esta pantalla para la siguiente piñata.
                  </p>
                </div>
              ) : isMyTurn ? (
                <>
                  <div className="space-y-1.5">
                    <div className="kermes-stamp inline-flex items-center gap-1 px-3 py-0.5 bg-[#C82829] text-[#FBF7EE] text-[10px] font-extrabold uppercase tracking-wider">
                      <Zap className="w-3 h-3" />
                      ¡Es tu turno!
                    </div>
                    <h2 className="font-display text-3xl font-black tracking-tight text-[#261A16] leading-none">
                      ¡Dale, dale, dale!
                    </h2>
                    <p className="text-xs text-[#665249]">
                      {sensorStatus === 'active'
                        ? 'Agita el celular con fuerza hacia la pantalla'
                        : 'Toca, desliza o presiona Espacio para golpear'}
                    </p>
                  </div>

                  {/* Live song countdown progress bar (or continuous badge) */}
                  {roomState.turnEndsAt !== null ? (
                    <div className="w-full max-w-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-extrabold">
                        <span className="inline-flex items-center gap-1 text-[#C82829]">
                          <Music2 className="w-3.5 h-3.5 animate-pulse" />
                          Mientras suena la canción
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
                      ♾️ Modo libre · ¡Golpea hasta romperla!
                    </div>
                  )}

                  {/* Interactive Swipe/Tap Strike Pad + Live Gyro Gauge */}
                  <div
                    onPointerDown={handlePadPointerDown}
                    onPointerUp={handlePadPointerUp}
                    className="relative w-full max-w-xs aspect-[4/3] rounded-[8px] bg-[#F6ECD6] border-[2.5px] border-[#261A16] shadow-[inset_0_0_0_3px_#FBF7EE,0_5px_0_#261A16] flex flex-col items-center justify-center gap-1.5 active:translate-y-[3px] active:shadow-[inset_0_0_0_3px_#FBF7EE,0_2px_0_#261A16] transition touch-none cursor-pointer"
                  >
                    <div
                      className="absolute inset-3 rounded-[5px] border-2 border-dashed animate-pulse-ring pointer-events-none"
                      style={{ borderColor: color }}
                    />
                    <LoteriaStickArt className="w-16 h-14" />
                    <div className="loteria-banner text-sm px-3 py-0.5">
                      {sensorStatus === 'active'
                        ? 'Agita o desliza'
                        : 'Toca o Espacio'}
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
                          ? '¡Esquivó! Intenta de nuevo'
                          : lastOutcome.outcome === 'critical'
                            ? `¡Golpazo! (${Math.round(lastOutcome.power * 100)}%)`
                            : `¡Golpe! (${Math.round(lastOutcome.power * 100)}%)`}
                      </div>
                    )}
                  </div>

                  {/* Sensor status banner if HTTPS/permission is missing */}
                  {sensorStatus !== 'active' && (
                    <div className="w-full max-w-xs rounded-[5px] bg-[#E5A91A]/25 border-[1.5px] border-[#261A16] px-2.5 py-2 text-[11px] text-[#261A16] flex items-center justify-between gap-2">
                      <span className="font-semibold text-left leading-tight">
                        {sensorStatus === 'insecure'
                          ? 'Giroscopio requiere HTTPS. Usa el panel o Espacio.'
                          : sensorStatus === 'denied'
                            ? 'Permiso denegado. Usa el panel o Espacio.'
                            : 'Giroscopio inactivo. Actívalo o toca arriba.'}
                      </span>
                      {sensorStatus !== 'insecure' && (
                        <button
                          type="button"
                          onClick={() => void activateSensors()}
                          className="loteria-btn shrink-0 px-2.5 py-1 rounded-[4px] bg-[#E5A91A] text-[#261A16] font-extrabold text-[10px] uppercase"
                        >
                          Activar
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
                      ¡Eres el siguiente!
                    </span>
                    <h2 className="font-display text-3xl font-black text-[#261A16]">Prepárate</h2>
                    <p className="text-xs text-[#665249] leading-relaxed">
                      Tu palo de piñata se activará automáticamente cuando inicien tu turno y comience la
                      canción en la pantalla principal.
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#F6ECD6] border border-[#261A16]/35 text-[11px] font-bold text-[#261A16]">
                    <Music2 className="w-3.5 h-3.5 text-[#C82829]" />
                    Mantén esta pantalla abierta
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5 max-w-xs">
                  <div className="w-18 h-18 rounded-lg bg-[#E3EFF5] border-2 border-[#1E6FA8] mx-auto flex items-center justify-center">
                    <Hand className="w-8 h-8 text-[#1E6FA8]" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1E6FA8]">
                      En la fila · Posición #{Math.max(1, queuePosition + 1)}
                    </p>
                    <h2 className="font-display text-2xl font-black text-[#261A16]">
                      Espera tu turno
                    </h2>
                    <p className="text-xs text-[#665249] leading-relaxed">
                      {roomState.turnActive ? (
                        <>
                          Ahora golpea{' '}
                          <strong className="text-[#261A16]">
                            {activePlayerName || 'otro jugador'}
                          </strong>{' '}
                          mientras suena la canción.
                        </>
                      ) : (
                        <>
                          Sigue{' '}
                          <strong className="text-[#261A16]">
                            {activePlayerName || 'el primer participante'}
                          </strong>
                          . Tu celular vibrará cuando te toque.
                        </>
                      )}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-[#F6ECD6] border border-[#261A16]/30 text-[11px] font-bold text-[#261A16]">
                    <Sparkles className="w-3.5 h-3.5 text-[#F08A1A]" />
                    Golpes en la sala: <strong className="font-mono">{roomState.totalHitsReceived}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom controls: Sensitivity & Pass Phone */}
            <div className="space-y-2 z-10 kermes-perf pt-2.5">
              {isMyTurn && sensorStatus === 'active' && (
                <div className="flex items-center justify-between bg-[#F6ECD6] border-[1.5px] border-[#261A16]/30 rounded-[4px] px-2.5 py-1.5 text-[11px]">
                  <span className="text-[#665249] font-bold">Sensibilidad:</span>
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
                        {lvl === 'soft' ? 'Suave' : lvl === 'normal' ? 'Normal' : 'Fuerte'}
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
                    ? 'Ceder turno al siguiente'
                    : 'Pasar el teléfono al siguiente'}
                </button>
              )}

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="loteria-btn w-full py-2 rounded-[4px] bg-[#F6ECD6] text-[#C82829] text-[11px] font-extrabold uppercase tracking-wide flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Salir del juego
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
