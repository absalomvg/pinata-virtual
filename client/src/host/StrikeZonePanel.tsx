import React from 'react';
import { ChevronDown, ChevronUp, EyeOff, Shuffle, Target } from 'lucide-react';
import type { StrikeZoneMode } from '../../../shared/types';

interface StrikeZonePanelProps {
  mode: StrikeZoneMode;
  turnActive: boolean;
  minimized: boolean;
  onChangeMode: (mode: StrikeZoneMode) => void;
  onShufflePositions: () => void;
  onToggleMinimized: () => void;
  onHide: () => void;
}

const MODE_OPTIONS: Array<{ id: StrikeZoneMode; label: string; shortLabel: string; emoji: string }> = [
  { id: 'classic', label: 'Clásico', shortLabel: 'Clásico', emoji: '🎯' },
  { id: 'small', label: 'Precisión', shortLabel: 'Pequeño', emoji: '🔴' },
  { id: 'triple', label: '3 Puntos', shortLabel: '3 Puntos', emoji: '✨' },
];

export const StrikeZonePanel: React.FC<StrikeZonePanelProps> = ({
  mode,
  turnActive,
  minimized,
  onChangeMode,
  onShufflePositions,
  onToggleMinimized,
  onHide,
}) => {
  const activeOption = MODE_OPTIONS.find((opt) => opt.id === mode) ?? MODE_OPTIONS[0];
  const canShuffle = mode === 'triple' && !turnActive;

  return (
    <aside className="fixed top-20 right-5 z-20 w-56 rounded-3xl bg-[#160d29]/88 backdrop-blur-xl border border-white/15 p-3 shadow-2xl space-y-2.5 pointer-events-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={onToggleMinimized}
          className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 hover:text-emerald-200 transition text-left min-w-0"
          title={minimized ? 'Expandir puntos de golpe' : 'Minimizar puntos de golpe'}
        >
          <Target className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {minimized ? `${activeOption.emoji} ${activeOption.shortLabel}` : 'Puntos de golpe'}
          </span>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          {minimized && mode === 'triple' && (
            <button
              type="button"
              onClick={onShufflePositions}
              disabled={!canShuffle}
              className="p-1 rounded-lg hover:bg-white/15 text-amber-300 disabled:opacity-35 disabled:cursor-not-allowed transition"
              title={
                canShuffle
                  ? 'Cambiar posición de los 3 puntos'
                  : 'Disponible antes de iniciar el turno'
              }
              aria-label="Cambiar posición de los 3 puntos"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMinimized}
            className="p-1 rounded-lg hover:bg-white/15 text-white/70 hover:text-white transition"
            title={minimized ? 'Expandir panel' : 'Minimizar panel'}
            aria-label={minimized ? 'Expandir panel' : 'Minimizar panel'}
          >
            {minimized ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onHide}
            className="p-1 rounded-lg hover:bg-white/15 text-white/60 hover:text-white transition"
            title="Ocultar panel (puedes volver a mostrarlo arriba)"
            aria-label="Ocultar panel de puntos de golpe"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Expanded controls */}
      {!minimized && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1">
            {MODE_OPTIONS.map((opt) => {
              const selected = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMode(opt.id)}
                  className={`px-1.5 py-2 rounded-xl border text-center transition ${
                    selected
                      ? 'bg-emerald-400/20 border-emerald-400 text-emerald-100 shadow-sm'
                      : 'bg-white/5 border-white/10 text-white/65 hover:bg-white/10 hover:text-white'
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
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-amber-400/18 hover:bg-amber-400/28 border border-amber-400/45 text-amber-200 text-[11px] font-extrabold active:scale-[0.98] transition disabled:opacity-40 disabled:cursor-not-allowed"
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
      )}
    </aside>
  );
};
