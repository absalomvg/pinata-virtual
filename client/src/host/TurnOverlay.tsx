import React, { useEffect, useState } from 'react';
import { FastForward, Users } from 'lucide-react';
import type { RoomState } from '../../../shared/types';

interface TurnOverlayProps {
  roomState: RoomState;
  onNextTurn: () => void;
}

export const TurnOverlay: React.FC<TurnOverlayProps> = ({ roomState, onNextTurn }) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!roomState.turnEndsAt || roomState.phase !== 'playing') return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [roomState.turnEndsAt, roomState.phase]);

  const connectedPlayers = roomState.players.filter((p) => p.connected);
  const activePlayer = connectedPlayers.find((p) => p.id === roomState.activePlayerId) ?? null;

  if (connectedPlayers.length === 0 || roomState.phase === 'broken') {
    return null;
  }

  const secondsLeft = roomState.turnEndsAt
    ? Math.max(0, Math.ceil((roomState.turnEndsAt - now) / 1000))
    : roomState.config.turnSeconds;

  const upcoming = connectedPlayers.filter((p) => p.id !== activePlayer?.id);

  return (
    <div className="fixed bottom-5 left-5 z-20 max-w-sm w-[calc(100vw-2.5rem)] sm:w-auto space-y-2 pointer-events-auto">
      {activePlayer && (
        <div className="rounded-3xl bg-[#160d29]/85 backdrop-blur-md border border-white/15 px-4 py-3.5 shadow-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-4 h-4 rounded-full shrink-0 ring-3 ring-white/30"
                style={{ backgroundColor: activePlayer.color }}
              />
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                  Turno actual · ¡Dale, dale!
                </div>
                <div className="text-lg font-black truncate">{activePlayer.name}</div>
              </div>
            </div>

            {connectedPlayers.length > 1 && (
              <div className="text-right shrink-0">
                <div className="text-xs font-mono font-bold text-white/80">{secondsLeft}s</div>
                <button
                  type="button"
                  onClick={onNextTurn}
                  className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 hover:text-cyan-200"
                >
                  <FastForward className="w-3 h-3" />
                  Siguiente
                </button>
              </div>
            )}
          </div>

          {/* Swings remaining dots */}
          <div className="flex items-center gap-1.5">
            {Array.from({ length: roomState.config.swingsPerTurn }).map((_, idx) => (
              <div
                key={idx}
                className={`h-2 flex-1 rounded-full transition-all ${
                  idx < roomState.swingsLeftInTurn
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                    : 'bg-white/15'
                }`}
              />
            ))}
          </div>

          {upcoming.length > 0 && (
            <div className="flex items-center gap-1.5 pt-0.5 overflow-x-auto">
              <Users className="w-3.5 h-3.5 text-white/45 shrink-0" />
              <span className="text-[11px] text-white/50 shrink-0">Siguen:</span>
              {upcoming.slice(0, 4).map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/8 text-[11px] font-semibold text-white/80 shrink-0"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  {p.name}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
