import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Hand,
  LogOut,
  Music2,
  Play,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Sun,
  Vibrate,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  STICK_COLORS,
  type FeedbackSound,
  type HitResultPayload,
  type JoinPlayerAck,
  type RoomState,
  type SwingPayload,
} from '../../../shared/types';
import { getSocket } from '../lib/socket';
import { MobileFeedbackEngine } from './hapticAudio';
import {
  MobileSensorController,
  type SensorSensitivity,
  type SensorStatus,
} from './sensorEngine';
import { ScreenWakeLockManager } from './wakeLock';

interface MobileViewProps {
  initialRoomCode: string;
}

const SOUND_OPTIONS: Array<{ id: FeedbackSound; label: string; emoji: string }> = [
  { id: 'boxing_bell', label: 'Campana de box', emoji: '🔔' },
  { id: 'wood_whack', label: 'Palo clásico', emoji: '🪵' },
  { id: 'cartoon_bonk', label: 'Bonk festivo', emoji: '🥁' },
];

export const MobileView: React.FC<MobileViewProps> = ({ initialRoomCode }) => {
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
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

    setSocketConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('pinata:hit_result', onHitResult);
    socket.on('game:restarted', onRestarted);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('pinata:hit_result', onHitResult);
      socket.off('game:restarted', onRestarted);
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
    const cleanCode = roomCode.trim().toUpperCase();
    if (cleanCode.length < 3) {
      setJoinError('Ingresa el código de 4 letras que aparece en pantalla.');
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

  const handleStartMyTurn = () => {
    if (!roomState) return;
    feedbackRef.current?.unlock();
    void wakeLockRef.current?.enable();
    if (sensorStatus !== 'active') {
      void activateSensors();
    } else {
      sensorRef.current?.refreshListener();
    }
    getSocket().emit('turn:start', {
      roomCode: roomState.code,
      fromMobile: true,
    });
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
      <div className="min-h-dvh w-full bg-gradient-to-b from-[#170c2b] via-[#10091e] to-[#0a0614] text-white flex flex-col justify-between p-5 overflow-y-auto">
        <div className="max-w-md w-full mx-auto space-y-5 pt-2">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-amber-300">
              <Smartphone className="w-3.5 h-3.5" />
              Controlador "El Palo"
            </div>
            <h1 className="text-3xl font-black tracking-tight">
              ¡Dale a la Piñata! 🪅
            </h1>
            <p className="text-sm text-white/65">
              Tu celular se convertirá en el palo usando el giroscopio.
            </p>
          </div>

          <form
            onSubmit={handleJoin}
            className="bg-white/[0.06] border border-white/12 rounded-3xl p-5 space-y-4 backdrop-blur-md shadow-2xl"
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-white/60">
                Código de Sala
              </label>
              <input
                type="text"
                maxLength={6}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="ABCD"
                className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3 text-center text-2xl font-black tracking-[0.35em] uppercase focus:outline-none focus:border-orange-400"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-white/60">
                Tu Nombre
              </label>
              <input
                type="text"
                maxLength={18}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Carlos, Sofi..."
                className="w-full rounded-2xl bg-black/40 border border-white/15 px-4 py-3 text-base font-semibold focus:outline-none focus:border-orange-400"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-white/60">
                Color de tu palo
              </label>
              <div className="flex items-center justify-between gap-2 pt-1">
                {STICK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-9 h-9 rounded-full transition-transform ${
                      color === c ? 'scale-115 ring-3 ring-white shadow-lg' : 'opacity-70'
                    }`}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-white/60">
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
                    className={`rounded-xl px-2 py-2.5 text-xs font-semibold border transition ${
                      feedbackSound === opt.id
                        ? 'bg-orange-500/25 border-orange-400 text-white'
                        : 'bg-white/5 border-white/10 text-white/65'
                    }`}
                  >
                    <div className="text-base mb-0.5">{opt.emoji}</div>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {joinError && (
              <div className="rounded-xl bg-red-500/20 border border-red-400/40 px-3 py-2 text-xs text-red-200">
                {joinError}
              </div>
            )}

            <button
              type="submit"
              disabled={joining}
              className="w-full py-4 rounded-2xl font-black text-lg bg-gradient-to-r from-[#F24E1E] via-[#A259FF] to-[#1ABCFE] shadow-lg shadow-purple-500/30 active:scale-[0.98] transition disabled:opacity-50"
            >
              {joining ? 'Conectando...' : '¡Tomar el Palo y Activar Giroscopio!'}
            </button>
          </form>

          <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3 text-xs text-amber-100/90">
            <ShieldAlert className="w-4 h-4 shrink-0 text-amber-300 mt-0.5" />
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

  return (
    <div
      className="relative h-dvh w-full flex flex-col justify-between p-4 overflow-hidden select-none transition-colors duration-300"
      style={{
        background: isBroken
          ? 'radial-gradient(circle at top, #522909, #14091f 75%)'
          : isMyTurn
            ? `radial-gradient(circle at top, ${color}55, #120922 72%)`
            : 'linear-gradient(180deg, #160c28 0%, #0b0615 100%)',
      }}
    >
      {/* Impact flash overlay */}
      {flashColor && (
        <div
          className="pointer-events-none fixed inset-0 z-50 transition-opacity duration-200"
          style={{ backgroundColor: flashColor }}
        />
      )}

      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2 bg-white/10 rounded-full pl-2 pr-3 py-1.5 border border-white/10">
          <span
            className="w-3.5 h-3.5 rounded-full shrink-0"
            style={{ backgroundColor: color }}
          />
          <span className="text-xs font-bold truncate max-w-[100px]">{name}</span>
          <span className="text-[10px] font-mono text-white/50">#{roomState.code}</span>
          {!socketConnected ? (
            <WifiOff className="w-3.5 h-3.5 text-red-400 animate-pulse" />
          ) : wakeLockActive ? (
            <span title="Pantalla encendida activa">
              <Sun className="w-3.5 h-3.5 text-amber-300" />
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`p-2 rounded-full border ${
              soundEnabled
                ? 'bg-white/12 border-white/20 text-white'
                : 'bg-black/30 border-white/10 text-white/40'
            }`}
            aria-label="Alternar sonido"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setVibrateEnabled((v) => !v)}
            className={`p-2 rounded-full border ${
              vibrateEnabled
                ? 'bg-white/12 border-white/20 text-white'
                : 'bg-black/30 border-white/10 text-white/40'
            }`}
            aria-label="Alternar vibración"
          >
            <Vibrate className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next: FeedbackSound =
                feedbackSound === 'boxing_bell'
                  ? 'wood_whack'
                  : feedbackSound === 'wood_whack'
                    ? 'cartoon_bonk'
                    : 'boxing_bell';
              setFeedbackSound(next);
              feedbackRef.current?.unlock();
              feedbackRef.current?.playHitFeedback('hit', next, 0.85);
            }}
            className="px-2.5 py-1.5 rounded-full bg-white/12 border border-white/20 text-[11px] font-semibold flex items-center gap-1"
          >
            <Bell className="w-3.5 h-3.5 text-amber-300" />
            {feedbackSound === 'boxing_bell'
              ? 'Campana'
              : feedbackSound === 'wood_whack'
                ? 'Palo'
                : 'Bonk'}
          </button>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="p-2 rounded-full bg-white/10 hover:bg-red-500/30 border border-white/15 text-white/75"
            aria-label="Salir y volver al inicio"
            title="Salir y volver al inicio"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center hero */}
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 my-2 z-10">
        {isBroken ? (
          <div className="space-y-3 px-3">
            <div className="text-6xl animate-bounce">{isWinner ? '🏆' : '🍬'}</div>
            <h2 className="text-3xl font-black text-amber-300">
              {isWinner ? '¡TÚ LA ROMPISTE!' : '¡SE ROMPIÓ LA PIÑATA!'}
            </h2>
            <p className="text-sm text-white/80">
              Golpe final por <strong>{roomState.stats.breakerName}</strong>. Espera en esta
              pantalla para la siguiente piñata.
            </p>
          </div>
        ) : isMyTurn ? (
          <>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-xs font-bold">
                <Zap className="w-3.5 h-3.5" />
                ¡ES TU TURNO!
              </div>
              <h2 className="text-3xl font-black tracking-tight">¡DALE, DALE, DALE!</h2>
              <p className="text-xs text-white/75">
                {sensorStatus === 'active'
                  ? 'Agita el celular con fuerza como un palo hacia la pantalla'
                  : 'Desliza rápido o toca el botón de abajo para golpear'}
              </p>
            </div>

            {/* Live song countdown progress bar (or continuous badge) */}
            {roomState.turnEndsAt !== null ? (
              <div className="w-full max-w-xs space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-amber-300">
                    <Music2 className="w-3.5 h-3.5 animate-pulse" />
                    ¡Mientras suena la canción!
                  </span>
                  {secondsRemaining !== null && (
                    <span className="font-mono text-white">{secondsRemaining}s</span>
                  )}
                </div>
                <div className="w-full h-2.5 rounded-full bg-black/45 overflow-hidden border border-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-orange-500 transition-all duration-200"
                    style={{ width: `${songProgressPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-400/15 border border-cyan-300/35 text-cyan-200 text-xs font-bold">
                ♾️ Modo libre · ¡Golpea sin límite hasta romperla!
              </div>
            )}

            {/* Interactive Swipe/Tap Strike Pad + Live Gyro Gauge */}
            <div
              onPointerDown={handlePadPointerDown}
              onPointerUp={handlePadPointerUp}
              className="relative w-full max-w-xs aspect-[4/3] rounded-[2rem] bg-white/[0.08] border-2 border-white/25 flex flex-col items-center justify-center gap-2 active:scale-95 transition touch-none shadow-2xl"
            >
              <div
                className="absolute inset-3 rounded-[1.5rem] border border-white/20 animate-pulse-ring pointer-events-none"
                style={{ borderColor: color }}
              />
              <div className="text-5xl">🏏</div>
              <div className="text-base font-extrabold">
                {sensorStatus === 'active' ? 'AGITA O DESLIZA AQUÍ' : 'DESLIZA O TOCA PARA PEGAR'}
              </div>
              {/* Live gyro activity bar */}
              <div className="w-40 h-2 rounded-full bg-black/40 overflow-hidden mt-1">
                <div
                  className="h-full rounded-full transition-all duration-75"
                  style={{
                    width: `${Math.round(Math.max(8, motionLevel * 100))}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
              {lastOutcome && (
                <div
                  className={`mt-1 text-xs font-black uppercase px-3 py-0.5 rounded-full ${
                    lastOutcome.outcome === 'miss'
                      ? 'bg-slate-500/40 text-slate-200'
                      : lastOutcome.outcome === 'critical'
                        ? 'bg-orange-500/40 text-amber-200'
                        : 'bg-emerald-500/35 text-emerald-100'
                  }`}
                >
                  {lastOutcome.outcome === 'miss'
                    ? '¡Esquivó! Intenta de nuevo'
                    : lastOutcome.outcome === 'critical'
                      ? `🔥 ¡CRÍTICO! (${Math.round(lastOutcome.power * 100)}%)`
                      : `💥 ¡GOLPE! (${Math.round(lastOutcome.power * 100)}%)`}
                </div>
              )}
            </div>

            {/* Sensor status banner if HTTPS/permission is missing */}
            {sensorStatus !== 'active' && (
              <div className="w-full max-w-xs rounded-2xl bg-amber-500/15 border border-amber-400/35 px-3 py-2 text-[11px] text-amber-100 flex items-center justify-between gap-2">
                <span>
                  {sensorStatus === 'insecure'
                    ? 'Giroscopio requiere HTTPS. Usa el panel táctil arriba.'
                    : sensorStatus === 'denied'
                      ? 'Permiso de giroscopio denegado. Usa el panel táctil.'
                      : 'Giroscopio no activo. Toca para activar o usa el panel táctil.'}
                </span>
                {sensorStatus !== 'insecure' && (
                  <button
                    type="button"
                    onClick={() => void activateSensors()}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-400 text-black font-bold"
                  >
                    Activar
                  </button>
                )}
              </div>
            )}
          </>
        ) : isSelectedNext ? (
          <div className="space-y-4 max-w-xs w-full">
            <div className="w-20 h-20 rounded-full bg-amber-400/20 border-2 border-amber-300/60 mx-auto flex items-center justify-center text-4xl animate-pulse">
              🏏
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                ¡Eres el siguiente!
              </p>
              <h2 className="text-3xl font-black">Prepárate 🎵</h2>
              <p className="text-sm text-white/80 leading-relaxed">
                Presiona abajo para iniciar tu turno con la canción o espera a que lo inicien desde
                la pantalla principal.
              </p>
            </div>
            <button
              type="button"
              onClick={handleStartMyTurn}
              className="w-full py-4 px-5 rounded-2xl font-black text-base bg-gradient-to-r from-[#0ACF83] via-[#1ABCFE] to-[#A259FF] text-slate-950 shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition inline-flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5 fill-current" />
              ¡Iniciar mi turno ahora!
            </button>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="text-xs font-semibold text-white/55 hover:text-white underline underline-offset-4"
            >
              Volver al inicio / cambiar ajustes
            </button>
          </div>
        ) : (
          <div className="space-y-4 max-w-xs">
            <div className="w-20 h-20 rounded-full bg-white/10 border border-white/20 mx-auto flex items-center justify-center text-3xl">
              <Hand className="w-9 h-9 text-purple-300" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-widest text-purple-300">
                Registrado en la lista · Posición #{Math.max(1, queuePosition + 1)}
              </p>
              <h2 className="text-2xl font-black">Espera tu turno</h2>
              <p className="text-sm text-white/70">
                {roomState.turnActive ? (
                  <>
                    Ahora está golpeando <strong>{activePlayerName || 'otro jugador'}</strong>{' '}
                    mientras suena la canción.
                  </>
                ) : (
                  <>
                    Sigue <strong>{activePlayerName || 'el primer participante'}</strong>. Tu
                    celular vibrará cuando te toque.
                  </>
                )}
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 text-xs text-white/80">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Golpes acertados en la sala: <strong>{roomState.totalHitsReceived}</strong>
            </div>
          </div>
        )}
      </div>

      {/* Bottom controls: Sensitivity & Pass Phone */}
      <div className="space-y-2 z-10">
        {isMyTurn && sensorStatus === 'active' && (
          <div className="flex items-center justify-between bg-white/[0.06] border border-white/10 rounded-2xl px-3 py-2 text-xs">
            <span className="text-white/65 font-medium">Sensibilidad giroscopio:</span>
            <div className="flex gap-1">
              {(['soft', 'normal', 'hard'] as SensorSensitivity[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSensitivity(lvl)}
                  className={`px-2.5 py-1 rounded-lg font-bold transition ${
                    sensitivity === lvl
                      ? 'bg-white text-black'
                      : 'bg-white/10 text-white/70'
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
            className="w-full py-2.5 rounded-2xl bg-white/10 border border-white/15 text-xs font-bold text-white/85 flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {connectedPlayers.length > 1 ? 'Ceder turno al siguiente' : 'Pasar el teléfono al siguiente jugador'}
          </button>
        )}
      </div>
    </div>
  );
};
