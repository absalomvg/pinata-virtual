import React, { useEffect, useState } from 'react';
import { FastForward, Infinity as InfinityIcon, Music2, Play, Square, UserMinus, Users } from 'lucide-react';
import type { RoomState } from '../../../shared/types';

interface TurnOverlayProps {
  roomState: RoomState;
  songProgress: { currentSec: number; durationSec: number } | null;
  onStartTurn: () => void;
  onEndTurn: () => void;
  onSelectPlayer: (playerId: string) => void;
  onRemovePlayer: (playerId: string) => void;
  onToggleContinuous: (continuous: boolean) => void;
}

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const TurnOverlay: React.FC<TurnOverlayProps> = ({
  roomState,
  songProgress,
  onStartTurn,
  onEndTurn,
  onSelectPlayer,
  onRemovePlayer,
  onToggleContinuous,
}) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!roomState.turnActive) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [roomState.turnActive]);

  if (roomState.phase === 'broken') {
    return null;
  }

  const allPlayers = roomState.players;
  const connectedPlayers = allPlayers.filter((p) => p.connected);
  const activePlayer = connectedPlayers.find((p) => p.id === roomState.activePlayerId) ?? null;

  const durationSec = songProgress?.durationSec || roomState.turnDurationSec || roomState.config.turnSeconds;
  const elapsedSec = songProgress
    ? songProgress.currentSec
    : roomState.turnStartedAt
      ? (now - roomState.turnStartedAt) / 1000
      : 0;
  const remainingSec = Math.max(0, Math.ceil(durationSec - elapsedSec));
  const pct = durationSec > 0 ? Math.max(0, Math.min(100, (elapsedSec / durationSec) * 100)) : 0;

  return (
    <div className="fixed bottom-5 left-5 z-20 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-auto">
      <div className="loteria-card">
        <div className="loteria-card-inner border-[#2A7B4F] p-3.5 space-y-2.5">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-[#261A16] pb-2">
            <div className="flex items-center gap-1.5 font-display text-sm font-black text-[#261A16]">
              <Users className="w-4 h-4 text-[#2A7B4F]" />
              <span>La Fila ({connectedPlayers.length})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleContinuous(!roomState.config.continuousMode)}
                title="Cambiar entre turnos con canción o golpeo libre continuo"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10px] font-extrabold uppercase border-[1.5px] border-[#261A16] transition ${
                  roomState.config.continuousMode
                    ? 'bg-[#1E6FA8] text-[#FBF7EE]'
                    : 'bg-[#F6ECD6] text-[#261A16] hover:bg-[#E5A91A]'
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
              {activePlayer && roomState.turnActive && roomState.turnEndsAt !== null && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] bg-[#E5A91A] border-[1.5px] border-[#261A16] text-[11px] font-mono font-bold text-[#261A16]">
                  {formatTime(remainingSec)}
                </span>
              )}
            </div>
          </div>

          {/* Empty state waiting for QR scans */}
          {connectedPlayers.length === 0 ? (
            <div className="rounded-[4px] bg-[#F6ECD6] border-2 border-dashed border-[#261A16]/35 p-3 text-xs text-[#665249] leading-relaxed">
              Escanea el <strong className="text-[#261A16]">código QR</strong> o comparte el link
              para anotar fichas en <strong className="text-[#261A16]">La Fila</strong>.
            </div>
          ) : (
            <>
              {/* Registered Participants List */}
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {allPlayers.map((p, idx) => {
                  const isSelected = p.id === roomState.activePlayerId;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 rounded-[5px] px-2.5 py-1.5 border-[1.5px] transition ${
                        isSelected && roomState.turnActive
                          ? 'bg-[#E5A91A]/45 border-[#261A16]'
                          : isSelected
                            ? 'bg-[#F6ECD6] border-[#261A16]'
                            : 'bg-white/70 border-[#261A16]/15 hover:border-[#261A16]/45'
                      } ${!p.connected ? 'opacity-45' : ''}`}
                    >
                      <button
                        type="button"
                        disabled={!p.connected || roomState.turnActive}
                        onClick={() => onSelectPlayer(p.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left disabled:cursor-default"
                        title={
                          roomState.turnActive
                            ? 'Turno en curso'
                            : 'Clic para elegir como siguiente turno'
                        }
                      >
                        <span className="text-[11px] font-mono font-bold text-[#665249] w-5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className="frijol w-3.5 h-2.5 shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="text-sm font-bold text-[#261A16] truncate">{p.name}</span>
                        {isSelected && (
                          <span
                            className={`text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-[3px] border border-[#261A16] shrink-0 ${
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
                          className="p-1 rounded text-[#665249] hover:text-[#C82829] hover:bg-[#C82829]/10 transition"
                          title={`Sacar a ${p.name} del juego`}
                          aria-label={`Sacar a ${p.name}`}
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Song progress bar during active timed turn */}
              {roomState.turnActive && activePlayer && roomState.turnEndsAt !== null && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center justify-between text-[11px] text-[#665249]">
                    <span className="font-bold truncate">
                      Turno de <strong className="text-[#261A16]">{activePlayer.name}</strong>
                    </span>
                    <span className="font-mono font-bold text-[#261A16] shrink-0">
                      {formatTime(elapsedSec)} / {formatTime(durationSec)}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-[3px] bg-[#EFE4CC] overflow-hidden border-[1.5px] border-[#261A16]">
                    <div
                      className="h-full bg-[#C82829] transition-all duration-200 border-r-[1.5px] border-[#261A16]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Primary Start / Stop Turn Button */}
              {activePlayer && !roomState.config.continuousMode && (
                <div className="flex items-center gap-2 pt-0.5">
                  {!roomState.turnActive ? (
                    <button
                      type="button"
                      onClick={onStartTurn}
                      className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#C82829] text-[#FBF7EE]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Iniciar turno de {activePlayer.name}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onEndTurn}
                      className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-[4px] font-extrabold text-xs uppercase tracking-wide bg-[#F6ECD6] text-[#C82829]"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Terminar y pasar turno
                    </button>
                  )}

                  {!roomState.turnActive && connectedPlayers.length > 1 && (
                    <button
                      type="button"
                      onClick={onEndTurn}
                      title="Saltar al siguiente participante"
                      className="loteria-btn p-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16]"
                    >
                      <FastForward className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
