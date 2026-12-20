import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FastForward,
  HelpCircle,
  Infinity as InfinityIcon,
  LogOut,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Shuffle,
  SkipForward,
  Smartphone,
  Square,
  Sun,
  UserMinus,
  Users,
  Vibrate,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_YOUTUBE_VIDEO_ID,
  ROUND_INTRO_COUNTDOWN_SEC,
  STICK_COLORS,
  formatRoomCode,
  type DurabilityPreset,
  type EvasionDifficulty,
  type FeedbackSound,
  type HitResultPayload,
  type HostMusicControlPayload,
  type HostMusicStatePayload,
  type PinataConfig,
  type PinataPresetId,
  type RoomState,
  type StrikeZoneMode,
  type TurnMode,
} from '../../../shared/types';
import { LoteriaStickArt, PapelPicadoBanner } from '../components/FestiveDecor';
import { HelpGuideModal } from '../components/HelpGuideModal';
import { BG_PLAYLIST_TRACKS } from '../engine/HostAudio';
import { PINATA_PRESETS } from '../host/pinataPresets';
import { extractYouTubeVideoId } from '../host/YouTubeSongPlayer';
import type { SensorSensitivity, SensorStatus } from './sensorEngine';

interface HostRemoteViewProps {
  roomState: RoomState;
  musicState: HostMusicStatePayload;
  socketConnected: boolean;
  wakeLockActive: boolean;
  clockNow: number;
  // Player dual-role props
  playerId: string | null;
  playerName: string;
  onChangePlayerName: (v: string) => void;
  playerColor: string;
  onChangePlayerColor: (c: string) => void;
  feedbackSound: FeedbackSound;
  onSelectFeedbackSound: (s: FeedbackSound) => void;
  onCycleSound: () => void;
  joiningAsPlayer: boolean;
  joinError: string | null;
  onJoinAsPlayer: (e: React.FormEvent) => void;
  onLeaveAsPlayer: () => void;
  isMyTurn: boolean;
  isSelectedNext: boolean;
  queuePosition: number;
  showGyroControls: boolean;
  sensorStatus: SensorStatus;
  onActivateSensors: () => void;
  sensitivity: SensorSensitivity;
  onChangeSensitivity: (s: SensorSensitivity) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  vibrateEnabled: boolean;
  onToggleVibrate: () => void;
  motionLevel: number;
  lastOutcome: HitResultPayload | null;
  flashColor: string | null;
  onPadPointerDown: (e: React.PointerEvent) => void;
  onPadPointerUp: (e: React.PointerEvent) => void;
  onPassTurn: () => void;
  // Host control actions
  onStartRound: () => void;
  onStartTurn: () => void;
  onEndTurn: () => void;
  onSelectPlayer: (playerId: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onUpdateConfig: (patch: Partial<PinataConfig>) => void;
  onRestartRound: () => void;
  onMusicControl: (action: HostMusicControlPayload['action'], trackIndex?: number) => void;
  onShuffleStrikeZones: () => void;
  onExitRemote: () => void;
}

const SOUND_OPTIONS: Array<{ id: FeedbackSound; label: string; emoji: string }> = [
  { id: 'boxing_bell', label: 'Campana', emoji: '🔔' },
  { id: 'party_horn', label: 'Corneta', emoji: '🎺' },
  { id: 'cowbell', label: 'Cencerro', emoji: '🥁' },
];

export const HostRemoteView: React.FC<HostRemoteViewProps> = ({
  roomState,
  musicState,
  socketConnected,
  wakeLockActive,
  clockNow,
  playerId,
  playerName,
  onChangePlayerName,
  playerColor,
  onChangePlayerColor,
  feedbackSound,
  onSelectFeedbackSound,
  onCycleSound,
  joiningAsPlayer,
  joinError,
  onJoinAsPlayer,
  onLeaveAsPlayer,
  isMyTurn,
  isSelectedNext,
  queuePosition,
  showGyroControls,
  sensorStatus,
  onActivateSensors,
  sensitivity,
  onChangeSensitivity,
  soundEnabled,
  onToggleSound,
  vibrateEnabled,
  onToggleVibrate,
  motionLevel,
  lastOutcome,
  flashColor,
  onPadPointerDown,
  onPadPointerUp,
  onPassTurn,
  onStartRound,
  onStartTurn,
  onEndTurn,
  onSelectPlayer,
  onRemovePlayer,
  onUpdateConfig,
  onRestartRound,
  onMusicControl,
  onShuffleStrikeZones,
  onExitRemote,
}) => {
  const [activeTab, setActiveTab] = useState<'turns' | 'stick' | 'pinata' | 'settings'>('turns');
  const [helpOpen, setHelpOpen] = useState(false);
  const selectedPresetBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (activeTab !== 'pinata') return;
    selectedPresetBtnRef.current?.scrollIntoView({ block: 'center', behavior: 'auto' });
  }, [activeTab]);
  const [ytDraft, setYtDraft] = useState(() =>
    roomState.config.turnYoutubeVideoId === DEFAULT_YOUTUBE_VIDEO_ID
      ? ''
      : `https://www.youtube.com/watch?v=${roomState.config.turnYoutubeVideoId}`,
  );
  const [ytError, setYtError] = useState<string | null>(null);

  const connectedPlayers = useMemo(
    () => roomState.players.filter((p) => p.connected),
    [roomState.players],
  );
  const activePlayer = connectedPlayers.find((p) => p.id === roomState.activePlayerId) ?? null;
  const currentTrack = BG_PLAYLIST_TRACKS[musicState.currentTrackIndex] ?? BG_PLAYLIST_TRACKS[0];
  const isBroken = roomState.phase === 'broken';
  const isIntroRunning = roomState.roundIntroEndsAt !== null;
  const isOutroRunning = roomState.turnSongOutro;
  const isMusicLockedForTurn =
    isIntroRunning ||
    isOutroRunning ||
    (roomState.turnActive && roomState.turnEndsAt !== null && roomState.phase === 'playing');
  const isDefaultSong =
    (roomState.config.turnYoutubeVideoId || DEFAULT_YOUTUBE_VIDEO_ID) === DEFAULT_YOUTUBE_VIDEO_ID;

  const introCountdownSec = isIntroRunning && roomState.roundIntroEndsAt
    ? Math.max(0, (roomState.roundIntroEndsAt - clockNow) / 1000)
    : null;

  const secondsRemaining =
    roomState.turnActive && roomState.turnEndsAt
      ? Math.max(0, Math.ceil((roomState.turnEndsAt - clockNow) / 1000))
      : null;

  const songProgressPct =
    roomState.turnActive && roomState.turnStartedAt && roomState.turnEndsAt
      ? Math.min(
          100,
          (Math.max(0, clockNow - roomState.turnStartedAt) /
            Math.max(1000, roomState.turnEndsAt - roomState.turnStartedAt)) *
            100,
        )
      : 0;

  const handleSaveYoutube = () => {
    const id = extractYouTubeVideoId(ytDraft);
    if (!id) {
      setYtError('Pega un link o ID válido de YouTube.');
      return;
    }
    setYtError(null);
    onUpdateConfig({ turnYoutubeVideoId: id });
  };

  return (
    <div className="relative min-h-dvh w-full bg-[#EFE4CC] paper-grain text-[#261A16] flex flex-col overflow-x-hidden select-none">
      {flashColor && (
        <div
          className="pointer-events-none fixed inset-0 z-50 transition-opacity duration-200"
          style={{ backgroundColor: flashColor }}
        />
      )}

      <PapelPicadoBanner variant="compact" />

      {/* Sticky Compact Host Header + Quick Music Bar */}
      <header className="sticky top-0 z-20 px-3 pt-2 pb-2 bg-[#EFE4CC]/95 backdrop-blur-xs border-b-2 border-[#261A16] space-y-2">
        <div className="flex items-center justify-between gap-2 max-w-md mx-auto">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="kermes-stamp px-2 py-0.5 bg-[#D91E63] text-[#FBF7EE] text-[9px] font-extrabold uppercase tracking-wider shrink-0">
              Anfitrión
            </span>
            <span className="font-mono text-xs font-bold bg-[#E5A91A] border-[1.5px] border-[#261A16] px-1.5 py-0.5 rounded-[3px] shrink-0">
              {formatRoomCode(roomState.code)}
            </span>
            {!socketConnected ? (
              <WifiOff className="w-3.5 h-3.5 text-[#C82829] animate-pulse shrink-0" />
            ) : wakeLockActive ? (
              <Sun className="w-3.5 h-3.5 text-[#F08A1A] shrink-0" />
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="p-1.5 rounded-[4px] bg-[#FBF7EE] border-[1.5px] border-[#261A16] text-[#1E6FA8]"
              title="Guía y cómo se juega"
              aria-label="Guía y cómo se juega"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onExitRemote}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-[#FBF7EE] border-[1.5px] border-[#261A16] text-[10px] font-extrabold text-[#C82829] uppercase"
            >
              <LogOut className="w-3 h-3" />
              Salir
            </button>
          </div>
        </div>

        {/* Quick Music Control Strip */}
        <div className="max-w-md mx-auto flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-[#261A16] text-[#FBF7EE]">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <Music2 className={`w-3.5 h-3.5 shrink-0 ${!musicState.paused ? 'text-[#E5A91A] animate-pulse' : 'text-[#FBF7EE]/50'}`} />
            <span className="text-[11px] font-bold truncate">{currentTrack.title}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={isMusicLockedForTurn}
              onClick={() => onMusicControl('toggle_pause')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-[#2A7B4F] text-[#FBF7EE] text-[10px] font-extrabold uppercase border border-[#FBF7EE]/25 disabled:opacity-45 disabled:cursor-not-allowed"
              aria-label={musicState.paused ? 'Reanudar música' : 'Pausar música'}
              title={isMusicLockedForTurn ? 'Pausada durante el turno' : undefined}
            >
              {musicState.paused || !musicState.unlocked ? (
                <Play className="w-3 h-3 fill-current" />
              ) : (
                <Pause className="w-3 h-3 fill-current" />
              )}
              {musicState.paused || !musicState.unlocked ? 'Play' : 'Pausa'}
            </button>
            <button
              type="button"
              disabled={isMusicLockedForTurn}
              onClick={() => onMusicControl('next_track')}
              className="p-1.5 rounded-[4px] bg-[#E5A91A] text-[#261A16] border border-[#261A16] disabled:opacity-45 disabled:cursor-not-allowed"
              aria-label="Siguiente pista"
              title={isMusicLockedForTurn ? 'Pausada durante el turno' : 'Siguiente pista'}
            >
              <SkipForward className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area (no 3D canvas) */}
      <main className="flex-1 px-3 pt-3 pb-24 max-w-md w-full mx-auto space-y-3">
        {/* === TAB 1: TURNOS (LA FILA) === */}
        {activeTab === 'turns' && (
          <div className="loteria-card">
            <div className="loteria-card-inner border-[#2A7B4F] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-[#261A16] pb-2">
                <div className="flex items-center gap-1.5 font-display text-base font-black text-[#261A16]">
                  <Users className="w-4 h-4 text-[#2A7B4F]" />
                  <span>La Fila ({connectedPlayers.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ continuousMode: !roomState.config.continuousMode })}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] text-[10px] font-extrabold uppercase border-[1.5px] border-[#261A16] ${
                    roomState.config.continuousMode
                      ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                      : 'bg-[#F6ECD6] text-[#261A16]'
                  }`}
                >
                  {roomState.config.continuousMode ? (
                    <>
                      <InfinityIcon className="w-3 h-3" />
                      Libre
                    </>
                  ) : (
                    <>
                      <Music2 className="w-3 h-3" />
                      Canción
                    </>
                  )}
                </button>
              </div>

              {isBroken ? (
                <div className="text-center space-y-3 py-4">
                  <div className="text-4xl">🎉</div>
                  <h2 className="font-display text-2xl font-black text-[#261A16]">
                    ¡Piñata rota!
                  </h2>
                  <p className="text-xs text-[#665249]">
                    Ganó <strong className="text-[#261A16]">{roomState.stats.breakerName || 'Jugador'}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={onRestartRound}
                    className="loteria-btn w-full inline-flex items-center justify-center gap-2 py-3 rounded-[4px] bg-[#2A7B4F] text-[#FBF7EE] text-sm font-extrabold uppercase tracking-wider"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Nueva piñata
                  </button>
                </div>
              ) : (
                <>
                  {isIntroRunning && introCountdownSec !== null && (
                    <div className="rounded-[6px] bg-[#E5A91A]/25 border-2 border-[#261A16] p-3 text-center space-y-1">
                      <div className="font-display text-lg font-black text-[#261A16]">
                        ¡Listos! Vamos a comenzar!
                      </div>
                      <div className="font-mono text-sm font-bold text-[#C82829]">
                        {introCountdownSec <= ROUND_INTRO_COUNTDOWN_SEC
                          ? `Iniciando en ${introCountdownSec <= 0.35 ? 0 : Math.ceil(introCountdownSec)}...`
                          : 'Reproduciendo intro...'}
                      </div>
                    </div>
                  )}

                  {roomState.turnActive && activePlayer && roomState.turnEndsAt !== null && (
                    <div className="space-y-1.5 rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2.5">
                      <div className="flex items-center justify-between text-xs font-extrabold">
                        <span className="truncate">Turno de {activePlayer.name}</span>
                        <span className="font-mono text-[#C82829]">{secondsRemaining ?? 0}s</span>
                      </div>
                      <div className="w-full h-2.5 rounded-[3px] bg-white overflow-hidden border-[1.5px] border-[#261A16]">
                        <div
                          className="h-full bg-[#C82829] transition-all duration-150"
                          style={{ width: `${songProgressPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {isOutroRunning && (
                    <div className="rounded-[5px] bg-[#E5A91A]/30 border-[1.5px] border-[#261A16] px-3 py-2 text-center text-xs font-extrabold text-[#7A3F00]">
                      ¡Tiempo! Terminando canción...
                    </div>
                  )}

                  {activePlayer && !roomState.config.continuousMode && (
                    <div className="flex items-center gap-2">
                      {isIntroRunning ? (
                        <button
                          type="button"
                          disabled
                          className="loteria-btn flex-1 py-3 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase opacity-90"
                        >
                          ¡Iniciando ronda!
                        </button>
                      ) : !roomState.roundStarted ? (
                        <button
                          type="button"
                          onClick={onStartRound}
                          className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-3.5 rounded-[4px] bg-[#2A7B4F] text-[#FBF7EE] text-sm font-extrabold uppercase tracking-wider"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          Iniciar ronda
                        </button>
                      ) : isOutroRunning ? (
                        <>
                          <button
                            type="button"
                            disabled
                            className="loteria-btn flex-1 py-3 rounded-[4px] bg-[#E5A91A]/80 text-[#261A16] text-xs font-extrabold uppercase"
                          >
                            Terminando pista...
                          </button>
                          <button
                            type="button"
                            onClick={onEndTurn}
                            className="loteria-btn p-3 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                            title="Pasar turno ahora"
                          >
                            <FastForward className="w-4 h-4" />
                          </button>
                        </>
                      ) : !roomState.turnActive ? (
                        <button
                          type="button"
                          onClick={onStartTurn}
                          className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-3.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase tracking-wider"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          Iniciar turno de {activePlayer.name}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onEndTurn}
                          className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-[4px] bg-[#F6ECD6] text-[#C82829] text-xs font-extrabold uppercase tracking-wide"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          Terminar y pasar turno
                        </button>
                      )}

                      {!roomState.turnActive && !isIntroRunning && !isOutroRunning && connectedPlayers.length > 1 && (
                        <button
                          type="button"
                          onClick={onEndTurn}
                          className="loteria-btn p-3.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                          title="Saltar al siguiente"
                        >
                          <FastForward className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}

                  {connectedPlayers.length === 0 ? (
                    <div className="rounded-[5px] bg-[#F6ECD6] border-2 border-dashed border-[#261A16]/35 p-4 text-center text-xs text-[#665249] space-y-2">
                      <p>Aún no hay jugadores registrados en la fila.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('stick')}
                        className="loteria-btn px-3 py-1.5 rounded-[4px] bg-[#1E6FA8] text-[#FBF7EE] text-[11px] font-extrabold uppercase"
                      >
                        Anotarme en Mi Palo
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      {roomState.players.map((p, idx) => {
                        const isSelected = p.id === roomState.activePlayerId;
                        return (
                          <div
                            key={p.id}
                            className={`flex items-center justify-between gap-2 rounded-[5px] px-2.5 py-2 border-[1.5px] ${
                              isSelected && roomState.turnActive
                                ? 'bg-[#E5A91A]/45 border-[#261A16]'
                                : isSelected
                                  ? 'bg-[#F6ECD6] border-[#261A16]'
                                  : 'bg-white/80 border-[#261A16]/15'
                            } ${!p.connected ? 'opacity-45' : ''}`}
                          >
                            <button
                              type="button"
                              disabled={!p.connected || roomState.turnActive}
                              onClick={() => onSelectPlayer(p.id)}
                              className="flex items-center gap-2 min-w-0 flex-1 text-left"
                            >
                              <span className="text-[11px] font-mono font-bold text-[#665249] w-5 shrink-0">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span
                                className="frijol w-3.5 h-2.5 shrink-0"
                                style={{ backgroundColor: p.color }}
                              />
                              <span className="text-sm font-bold text-[#261A16] truncate">
                                {p.name}
                                {p.id === playerId && (
                                  <span className="text-[10px] font-extrabold text-[#1E6FA8]"> (tú)</span>
                                )}
                              </span>
                              {isSelected && (
                                <span
                                  className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-[3px] border border-[#261A16] shrink-0 ${
                                    roomState.turnActive
                                      ? 'bg-[#C82829] text-[#FBF7EE]'
                                      : 'bg-[#E5A91A] text-[#261A16]'
                                  }`}
                                >
                                  {roomState.turnActive ? 'Ahora' : 'Sigue'}
                                </span>
                              )}
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              {p.hits > 0 && (
                                <span className="text-[10px] font-mono font-bold text-[#665249]">
                                  {p.hits}💥
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => onRemovePlayer(p.id)}
                                className="p-1.5 rounded text-[#665249] hover:text-[#C82829]"
                                aria-label={`Sacar a ${p.name}`}
                              >
                                <UserMinus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* === TAB 2: MI PALO (HOST PLAYING AS PARTICIPANT) === */}
        {activeTab === 'stick' && (
          <div className="loteria-card">
            <div className="loteria-card-inner border-[#1E6FA8] p-4 space-y-4">
              {!playerId ? (
                <form onSubmit={onJoinAsPlayer} className="space-y-3.5">
                  <div className="text-center space-y-1">
                    <span className="kermes-stamp inline-block px-2.5 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-wider">
                      Jugar como anfitrión
                    </span>
                    <h2 className="font-display text-2xl font-black text-[#261A16]">
                      Anotarme en la fila
                    </h2>
                    <p className="text-xs text-[#665249]">
                      Conservas el control total de la sala mientras esperas tu turno.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                      Tu Nombre
                    </label>
                    <input
                      type="text"
                      maxLength={18}
                      value={playerName}
                      onChange={(e) => onChangePlayerName(e.target.value)}
                      placeholder="Ej. Absa"
                      className="w-full rounded-[4px] bg-white border-2 border-[#261A16] px-3 py-2 text-base font-bold text-[#261A16] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                      Color de tu ficha
                    </label>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      {STICK_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onChangePlayerColor(c)}
                          style={{ backgroundColor: c }}
                          className={`frijol w-8 h-6 transition-transform ${
                            playerColor === c
                              ? 'scale-120 ring-2 ring-[#261A16] ring-offset-2 ring-offset-[#FBF7EE]'
                              : 'opacity-75'
                          }`}
                          aria-label={`Color ${c}`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-extrabold uppercase tracking-wider text-[#665249]">
                      Sonido en tu celular
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {SOUND_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onSelectFeedbackSound(opt.id)}
                          className={`rounded-[4px] py-2 px-1 text-[11px] font-extrabold border-[1.5px] ${
                            feedbackSound === opt.id
                              ? 'bg-[#E5A91A] border-[#261A16] text-[#261A16]'
                              : 'bg-[#F6ECD6] border-[#261A16]/25 text-[#665249]'
                          }`}
                        >
                          {opt.emoji} {opt.label}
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
                    disabled={joiningAsPlayer}
                    className="loteria-btn w-full py-3 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-sm font-extrabold uppercase tracking-wider disabled:opacity-50"
                  >
                    {joiningAsPlayer ? 'Registrando...' : 'Registrarme y activar giroscopio'}
                  </button>
                </form>
              ) : (
                <div className="space-y-3 text-center">
                  <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-[#261A16] pb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="frijol w-3.5 h-2.5 shrink-0"
                        style={{ backgroundColor: playerColor }}
                      />
                      <span className="text-xs font-extrabold truncate">{playerName}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={onToggleSound}
                        className={`p-1.5 rounded-[4px] border-[1.5px] border-[#261A16] ${
                          soundEnabled ? 'bg-[#F6ECD6]' : 'bg-white opacity-50'
                        }`}
                        aria-label="Alternar sonido"
                      >
                        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleVibrate}
                        className={`p-1.5 rounded-[4px] border-[1.5px] border-[#261A16] ${
                          vibrateEnabled ? 'bg-[#F6ECD6]' : 'bg-white opacity-50'
                        }`}
                        aria-label="Alternar vibración"
                      >
                        <Vibrate className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={onCycleSound}
                        className="px-2 py-1 rounded-[4px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] text-[10px] font-extrabold"
                      >
                        {feedbackSound === 'boxing_bell' ? '🔔' : feedbackSound === 'party_horn' ? '🎺' : '🥁'}
                      </button>
                    </div>
                  </div>

                  {isMyTurn ? (
                    <>
                      <div className="space-y-1">
                        <span className="kermes-stamp inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#C82829] text-[#FBF7EE] text-[10px] font-extrabold uppercase">
                          <Zap className="w-3 h-3" /> ¡Es tu turno!
                        </span>
                        <h3 className="font-display text-2xl font-black text-[#261A16]">
                          ¡Dale, dale, dale!
                        </h3>
                      </div>

                      <div
                        onPointerDown={onPadPointerDown}
                        onPointerUp={onPadPointerUp}
                        className="relative w-full aspect-[4/3] rounded-[8px] bg-[#F6ECD6] border-[2.5px] border-[#261A16] flex flex-col items-center justify-center gap-1.5 touch-none cursor-pointer shadow-[inset_0_0_0_3px_#FBF7EE,0_5px_0_#261A16] active:translate-y-[3px]"
                      >
                        <LoteriaStickArt className="w-16 h-14" />
                        <div className="loteria-banner text-sm px-3 py-0.5">
                          {showGyroControls && sensorStatus === 'active'
                            ? 'Agita o desliza'
                            : 'Toca o desliza'}
                        </div>
                        <div className="w-36 h-2 rounded-full bg-white border border-[#261A16] overflow-hidden mt-1">
                          <div
                            className="h-full transition-all duration-75"
                            style={{
                              width: `${Math.round(Math.max(8, motionLevel * 100))}%`,
                              backgroundColor: playerColor,
                            }}
                          />
                        </div>
                        {lastOutcome && (
                          <span className="mt-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-[3px] border border-[#261A16] bg-[#2A7B4F] text-[#FBF7EE]">
                            {lastOutcome.outcome === 'miss'
                              ? '¡Esquivó!'
                              : lastOutcome.outcome === 'critical'
                                ? `¡Golpazo! ${Math.round(lastOutcome.power * 100)}%`
                                : `¡Golpe! ${Math.round(lastOutcome.power * 100)}%`}
                          </span>
                        )}
                      </div>

                      {showGyroControls && sensorStatus !== 'active' && (
                        <button
                          type="button"
                          onClick={onActivateSensors}
                          className="loteria-btn w-full py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase"
                        >
                          Activar giroscopio
                        </button>
                      )}

                      {showGyroControls && sensorStatus === 'active' && (
                        <div className="flex items-center justify-between bg-[#F6ECD6] border-[1.5px] border-[#261A16]/30 rounded-[4px] px-2.5 py-1.5 text-[11px]">
                          <span className="text-[#665249] font-bold">Sensibilidad:</span>
                          <div className="flex gap-1">
                            {(['soft', 'normal', 'hard'] as SensorSensitivity[]).map((lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => onChangeSensitivity(lvl)}
                                className={`px-2 py-0.5 rounded-[3px] font-extrabold border ${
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

                      {connectedPlayers.length > 1 && (
                        <button
                          type="button"
                          onClick={onPassTurn}
                          className="loteria-btn w-full py-2 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-xs font-extrabold uppercase inline-flex items-center justify-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Ceder turno
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="py-5 space-y-2">
                      <div className="text-4xl">{isSelectedNext ? '⚡' : '✋'}</div>
                      <h3 className="font-display text-2xl font-black text-[#261A16]">
                        {isSelectedNext ? '¡Eres el siguiente!' : `Posición #${Math.max(1, queuePosition + 1)}`}
                      </h3>
                      <p className="text-xs text-[#665249]">
                        {isOutroRunning
                          ? '¡Tiempo! Esperando fin de canción...'
                          : isIntroRunning
                            ? '¡Listos! Vamos a comenzar!'
                            : 'Puedes controlar la sala en las otras pestañas mientras esperas.'}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onLeaveAsPlayer}
                    className="loteria-btn w-full py-2 rounded-[4px] bg-[#F6ECD6] text-[#C82829] text-[11px] font-extrabold uppercase"
                  >
                    Salir de la fila (mantener control remoto)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* === TAB 3: PIÑATA PICKER (LIGHTWEIGHT, NO 3D) === */}
        {activeTab === 'pinata' && (
          <div className="loteria-card">
            <div className="loteria-card-inner border-[#D91E63] p-3 space-y-2.5">
              <div className="flex items-center justify-between border-b-[1.5px] border-[#261A16] pb-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#D91E63]">
                  Elegir piñata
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
                      ref={selected ? selectedPresetBtnRef : undefined}
                      type="button"
                      onClick={() => onUpdateConfig({ presetId: preset.id as PinataPresetId })}
                      className={`relative text-left p-2.5 rounded-[6px] border-[1.5px] transition space-y-1.5 ${
                        selected
                          ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                      }`}
                    >
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#E5A91A] border border-[#261A16] flex items-center justify-center text-[#261A16]">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-xl leading-none">{preset.emoji}</span>
                        <div className="flex gap-0.5 mr-5">
                          {preset.colors.slice(0, 3).map((hex) => (
                            <span
                              key={hex}
                              className="w-2.5 h-2.5 rounded-full border border-black/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="text-xs font-extrabold leading-tight truncate">
                        {preset.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* === TAB 4: AJUSTES === */}
        {activeTab === 'settings' && (
          <div className="loteria-card">
            <div className="loteria-card-inner border-[#261A16] p-3.5 space-y-4">
              {/* Music playlist */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    Música de fondo
                  </label>
                  <button
                    type="button"
                    disabled={isMusicLockedForTurn}
                    onClick={() => onMusicControl('toggle_pause')}
                    className={`px-2 py-1 rounded-[4px] border-[1.5px] border-[#261A16] text-[10px] font-extrabold uppercase disabled:opacity-45 disabled:cursor-not-allowed ${
                      musicState.paused ? 'bg-[#FBF7EE] text-[#C82829]' : 'bg-[#2A7B4F] text-[#FBF7EE]'
                    }`}
                  >
                    {musicState.paused ? 'Reanudar' : 'Pausar'}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {BG_PLAYLIST_TRACKS.map((track, idx) => {
                    const active = musicState.currentTrackIndex === idx && !musicState.paused;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        disabled={isMusicLockedForTurn}
                        onClick={() => onMusicControl('select_track', idx)}
                        className={`text-left px-3 py-2 rounded-[4px] border-[1.5px] text-xs font-bold truncate disabled:opacity-45 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#2A7B4F] text-[#FBF7EE] border-[#261A16]'
                            : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                        }`}
                      >
                        {idx + 1}. {track.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Strike zone */}
              <div className="kermes-perf pt-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    Puntos de golpe
                  </label>
                  {roomState.config.strikeZoneMode === 'triple' && !roomState.turnActive && (
                    <button
                      type="button"
                      onClick={onShuffleStrikeZones}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-[#E5A91A] border-[1.5px] border-[#261A16] text-[10px] font-extrabold uppercase"
                    >
                      <Shuffle className="w-3 h-3" />
                      Cambiar
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'classic', label: '🎯 Clásico' },
                      { id: 'small', label: '🔴 Precisión' },
                      { id: 'triple', label: '✨ 3 Puntos' },
                    ] as Array<{ id: StrikeZoneMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ strikeZoneMode: opt.id })}
                      className={`py-2 px-1 rounded-[4px] border-[1.5px] text-[11px] font-extrabold ${
                        roomState.config.strikeZoneMode === opt.id
                          ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Movement */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                  Movimiento de cuerda
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'off', label: 'Quieta' },
                      { id: 'easy', label: 'Suave' },
                      { id: 'normal', label: 'Fiesta' },
                      { id: 'hard', label: 'Difícil' },
                    ] as Array<{ id: EvasionDifficulty; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ evasion: opt.id })}
                      className={`py-2 rounded-[4px] border-[1.5px] text-[11px] font-extrabold ${
                        roomState.config.evasion === opt.id
                          ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Durability */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                  Resistencia
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'quick', label: 'Rápida' },
                      { id: 'classic', label: 'Clásica' },
                      { id: 'epic', label: 'Épica' },
                    ] as Array<{ id: DurabilityPreset; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ durability: opt.id })}
                      className={`py-2 rounded-[4px] border-[1.5px] text-xs font-extrabold ${
                        roomState.config.durability === opt.id
                          ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Turn mode */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                  Modo de turnos
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'queue', label: 'Varios celulares' },
                      { id: 'pass_phone', label: 'Pasar un celular' },
                    ] as Array<{ id: TurnMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ turnMode: opt.id })}
                      className={`py-2 px-2 rounded-[4px] border-[1.5px] text-xs font-extrabold ${
                        roomState.config.turnMode === opt.id
                          ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Default sound */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                  Sonido por defecto
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {SOUND_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ defaultSound: opt.id })}
                      className={`py-2 px-1 rounded-[4px] border-[1.5px] text-[11px] font-extrabold ${
                        roomState.config.defaultSound === opt.id
                          ? 'bg-[#261A16] text-[#FBF7EE] border-[#261A16]'
                          : 'bg-[#FBF7EE] text-[#261A16] border-[#261A16]/25'
                      }`}
                    >
                      {opt.emoji} {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Turn Song */}
              <div className="kermes-perf pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#665249]">
                    Canción por turno
                  </label>
                  {!isDefaultSong && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateConfig({ turnYoutubeVideoId: DEFAULT_YOUTUBE_VIDEO_ID });
                        setYtDraft('');
                        setYtError(null);
                      }}
                      className="text-[10px] font-extrabold text-[#1E6FA8] underline"
                    >
                      Usar pista local
                    </button>
                  )}
                </div>
                <div className="text-[11px] font-bold text-[#261A16] bg-[#F6ECD6] border border-[#261A16]/25 rounded-[4px] px-2.5 py-1.5">
                  {isDefaultSong
                    ? '🎵 ¡Dale, dale, dale! (Local · 0:19 turno / 0:24 cierre)'
                    : `▶️ YouTube: ${roomState.config.turnYoutubeVideoId}`}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={ytDraft}
                    onChange={(e) => {
                      setYtDraft(e.target.value);
                      if (ytError) setYtError(null);
                    }}
                    placeholder="Link opcional de YouTube..."
                    className="flex-1 min-w-0 rounded-[4px] bg-white border-[1.5px] border-[#261A16] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleSaveYoutube}
                    className="loteria-btn px-3 py-1.5 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase shrink-0"
                  >
                    Usar
                  </button>
                </div>
                {ytError && <p className="text-[11px] font-bold text-[#C82829]">{ytError}</p>}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom 4-Tab Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-[#FBF7EE] border-t-[2.5px] border-[#261A16] px-2 py-1.5">
        <div className="max-w-md mx-auto grid grid-cols-4 gap-1">
          {(
            [
              { id: 'turns', label: 'Turnos', icon: Users },
              { id: 'stick', label: 'Mi Palo', icon: Smartphone, alert: isMyTurn },
              { id: 'pinata', label: 'Piñata', icon: Zap },
              { id: 'settings', label: 'Ajustes', icon: Settings },
            ] as Array<{ id: 'turns' | 'stick' | 'pinata' | 'settings'; label: string; icon: React.ComponentType<{ className?: string }>; alert?: boolean }>
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[5px] text-[10px] font-extrabold uppercase transition ${
                  selected
                    ? 'bg-[#261A16] text-[#FBF7EE]'
                    : 'text-[#665249] hover:bg-[#EFE4CC]'
                }`}
              >
                {tab.alert && (
                  <span className="absolute top-1 right-2 w-2.5 h-2.5 rounded-full bg-[#C82829] border border-[#FBF7EE] animate-ping" />
                )}
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {helpOpen && <HelpGuideModal audience="host" onClose={() => setHelpOpen(false)} />}
    </div>
  );
};
