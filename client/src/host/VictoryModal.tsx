import React from 'react';
import { Palette, RotateCcw, Trophy, Zap } from 'lucide-react';
import type { RoomState } from '../../../shared/types';

interface VictoryModalProps {
  roomState: RoomState;
  onPlayAgain: () => void;
  onOpenGallery: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  roomState,
  onPlayAgain,
  onOpenGallery,
}) => {
  const { stats } = roomState;

  return (
    <div className="fixed inset-0 z-30 flex items-end sm:items-center justify-center p-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-3xl bg-[#160d2b]/90 backdrop-blur-xl border border-amber-400/35 p-6 text-center shadow-[0_0_60px_rgba(250,204,21,0.22)] space-y-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-extrabold uppercase tracking-wider">
            <Trophy className="w-3.5 h-3.5" />
            ¡Se rompió la piñata!
          </div>
          <h2 className="text-3xl font-black tracking-tight">
            ¡A recoger dulces! 🍬🎉
          </h2>
          <p className="text-sm text-white/75">
            El golpe final fue de{' '}
            <span className="font-black text-amber-300">
              {stats.breakerName || 'Anfitrión'}
            </span>
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
            <div className="text-2xl font-black text-emerald-300">{stats.totalHits}</div>
            <div className="text-[11px] text-white/60 font-semibold">Golpes acertados</div>
          </div>
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
            <div className="text-2xl font-black text-orange-300">{stats.totalMisses}</div>
            <div className="text-[11px] text-white/60 font-semibold">Esquivados</div>
          </div>
          <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3">
            <div className="text-2xl font-black text-cyan-300">
              {Math.round(stats.strongestHitPower * 100)}%
            </div>
            <div className="text-[11px] text-white/60 font-semibold">Golpe más fuerte</div>
          </div>
        </div>

        {stats.strongestHitPlayer && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-orange-500/15 border border-orange-400/30 text-xs text-orange-200">
            <Zap className="w-3.5 h-3.5 text-amber-300" />
            Golpe más potente: <strong>{stats.strongestHitPlayer}</strong>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl font-black text-sm bg-gradient-to-r from-[#F24E1E] via-[#A259FF] to-[#0ACF83] shadow-lg active:scale-95 transition"
          >
            <RotateCcw className="w-4 h-4" />
            ¡Colgar Otra Piñata!
          </button>
          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl font-bold text-sm bg-white/10 hover:bg-white/18 border border-white/15 transition"
          >
            <Palette className="w-4 h-4" />
            Cambiar Estilo
          </button>
        </div>
      </div>
    </div>
  );
};
