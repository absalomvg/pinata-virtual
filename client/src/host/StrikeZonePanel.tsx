import React from 'react';
import { Shuffle, Target, X } from 'lucide-react';
import type { StrikeZoneMode } from '../../../shared/types';

interface StrikeZonePanelProps {
  mode: StrikeZoneMode;
  turnActive: boolean;
  onChangeMode: (mode: StrikeZoneMode) => void;
  onShufflePositions: () => void;
  onClose: () => void;
}

const MODE_OPTIONS: Array<{ id: StrikeZoneMode; shortLabel: string; emoji: string }> = [
  { id: 'classic', shortLabel: 'Clásico', emoji: '🎯' },
  { id: 'small', shortLabel: 'Pequeño', emoji: '🔴' },
  { id: 'triple', shortLabel: '3 Puntos', emoji: '✨' },
];

export const StrikeZonePanel: React.FC<StrikeZonePanelProps> = ({
  mode,
  turnActive,
  onChangeMode,
  onShufflePositions,
  onClose,
}) => {
  const canShuffle = mode === 'triple' && !turnActive;

  return (
    <aside className="w-56 loteria-card pointer-events-auto">
      <div className="loteria-card-inner border-[#2A7B4F] p-2.5 space-y-2">
        {/* Header */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#2A7B4F] min-w-0">
            <Target className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Puntos de golpe</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#EFE4CC] text-[#665249] hover:text-[#C82829] shrink-0 transition"
            title="Cerrar"
            aria-label="Cerrar panel de puntos de golpe"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mode controls */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1">
            {MODE_OPTIONS.map((opt) => {
              const selected = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMode(opt.id)}
                  className={`px-1 py-1.5 rounded-[4px] border-[1.5px] text-center transition ${
                    selected
                      ? 'bg-[#2A7B4F] border-[#261A16] text-[#FBF7EE]'
                      : 'bg-[#F6ECD6] border-[#261A16]/25 text-[#261A16] hover:border-[#261A16]'
                  }`}
                >
                  <div className="text-sm leading-none">{opt.emoji}</div>
                  <div className="text-[10px] font-extrabold mt-1 leading-tight">{opt.shortLabel}</div>
                </button>
              );
            })}
          </div>

          {mode === 'triple' && (
            <button
              type="button"
              onClick={onShufflePositions}
              disabled={!canShuffle}
              className="loteria-btn w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-[4px] bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase disabled:opacity-40 disabled:cursor-not-allowed"
              title={
                canShuffle
                  ? 'Reubicar los 3 puntos aleatoriamente antes del turno'
                  : 'Espera a que termine el turno actual para reubicar manualmente'
              }
            >
              <Shuffle className="w-3.5 h-3.5" />
              {canShuffle ? 'Cambiar posición' : 'Bloqueado en turno'}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
