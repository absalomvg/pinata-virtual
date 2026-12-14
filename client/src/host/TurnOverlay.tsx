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
    <div className="fixed bottom-5 left-5 z-20 w-[calc(100vw-2.5rem)] max-w-sm space-y-2.5 pointer-events-auto">
      <div className="rounded-3xl bg-[#160d29]/88 backdrop-blur-xl border border-white/15 p-4 shadow-2xl space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            <Users className="w-4 h-4" />
            <span>Participantes ({connectedPlayers.length})</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleContinuous(!roomState.config.continuousMode)}
              title="Cambiar entre turnos con canción o golpeo libre continuo"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition ${
                roomState.config.continuousMode
                  ? 'bg-cyan-400/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-white/8 border-white/15 text-white/70 hover:text-white'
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
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-[11px] font-bold text-emerald-200">
                {formatTime(remainingSec)}
              </span>
            )}
          </div>
        </div>

        {/* Empty state waiting for QR scans */}
        {connectedPlayers.length === 0 ? (
          <div className="rounded-2xl bg-white/[0.05] border border-dashed border-white/15 p-3 text-xs text-white/70 leading-relaxed">
            Escanea el <strong>código QR</strong> con los celulares para registrar a los
            participantes en la lista de turnos.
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
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 border transition ${
                      isSelected && roomState.turnActive
                        ? 'bg-emerald-500/20 border-emerald-400/60 shadow-md'
                        : isSelected
                          ? 'bg-amber-500/18 border-amber-400/50'
                          : 'bg-white/[0.04] border-white/8 hover:bg-white/[0.08]'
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
                      <span className="text-[11px] font-mono text-white/45 w-4 shrink-0">
                        #{idx + 1}
                      </span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="text-sm font-bold truncate">{p.name}</span>
                      {isSelected && (
                        <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-black/35 text-amber-300 shrink-0">
                          {roomState.turnActive ? 'Golpeando' : 'Sigue'}
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {p.hits > 0 && (
                        <span className="text-[10px] font-mono text-white/60">
                          {p.hits}💥
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemovePlayer(p.id)}
                        className="p-1.5 rounded-lg text-white/45 hover:text-red-300 hover:bg-red-500/20 transition"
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
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between text-[11px] text-white/75">
                  <span className="font-bold truncate">
                    🏏 Turno de <strong className="text-white">{activePlayer.name}</strong>
                  </span>
                  <span className="font-mono text-amber-300 shrink-0">
                    {formatTime(elapsedSec)} / {formatTime(durationSec)}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-black/45 overflow-hidden border border-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0ACF83] via-[#FACC15] to-[#F24E1E] transition-all duration-200"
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
                    className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl font-black text-sm bg-gradient-to-r from-[#0ACF83] via-[#1ABCFE] to-[#A259FF] text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 active:scale-[0.98] transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    ¡Iniciar turno de {activePlayer.name}!
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onEndTurn}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl font-bold text-xs bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-100 active:scale-[0.98] transition"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    Terminar turno y pasar al siguiente
                  </button>
                )}

                {!roomState.turnActive && connectedPlayers.length > 1 && (
                  <button
                    type="button"
                    onClick={onEndTurn}
                    title="Saltar al siguiente participante"
                    className="p-3 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/15 text-white/80 transition"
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
  );
};
