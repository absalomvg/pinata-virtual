import React from 'react';
import { RotateCcw, Settings, Trophy, Zap } from 'lucide-react';
import type { RoomState } from '../../../shared/types';
import { useI18n } from '../i18n';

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
  const { t } = useI18n();
  const { stats } = roomState;

  return (
    <div className="fixed inset-0 z-30 flex items-end sm:items-center justify-center p-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md loteria-card shadow-[0_18px_40px_rgba(38,26,22,0.5)]">
        <div className="loteria-card-inner border-[#C82829] p-5 text-center space-y-4 relative">
          <span className="absolute top-2.5 left-3 font-mono text-xs font-bold text-[#261A16]">
            00
          </span>

          <div className="space-y-2 pt-1">
            <div className="inline-flex items-center gap-1.5 px-4 py-1 bg-[#C82829] text-[#FBF7EE] font-display text-xl font-black uppercase tracking-wider border-[3px] border-double border-[#FBF7EE] outline-2 outline-[#261A16] -rotate-2 shadow-[3px_3px_0_#261A16]">
              <Trophy className="w-4 h-4" />
              {t('victory.stamp')}
            </div>
            <h2 className="font-display text-3xl font-black tracking-tight text-[#261A16]">
              {t('victory.headline')}
            </h2>
            <p className="text-sm text-[#665249]">
              {t('victory.finalHit')}{' '}
              <strong className="text-[#261A16] bg-[#E5A91A]/45 px-1.5 py-0.5 rounded-[3px]">
                {stats.breakerName || t('common.host')}
              </strong>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2.5">
              <div className="font-mono text-2xl font-bold text-[#2A7B4F]">{stats.totalHits}</div>
              <div className="text-[10px] text-[#665249] font-bold uppercase tracking-wide">
                {t('victory.hits')}
              </div>
            </div>
            <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2.5">
              <div className="font-mono text-2xl font-bold text-[#F08A1A]">{stats.totalMisses}</div>
              <div className="text-[10px] text-[#665249] font-bold uppercase tracking-wide">
                {t('victory.dodged')}
              </div>
            </div>
            <div className="rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] p-2.5">
              <div className="font-mono text-2xl font-bold text-[#1E6FA8]">
                {Math.round(stats.strongestHitPower * 100)}%
              </div>
              <div className="text-[10px] text-[#665249] font-bold uppercase tracking-wide">
                {t('victory.strongest')}
              </div>
            </div>
          </div>

          {stats.strongestHitPlayer && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[4px] bg-[#E5A91A]/35 border-[1.5px] border-[#261A16] text-xs font-bold text-[#261A16]">
              <Zap className="w-3.5 h-3.5 text-[#C82829]" />
              {t('victory.strongestBanner')} <strong>{stats.strongestHitPlayer}</strong>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onPlayAgain}
              className="loteria-btn flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#C82829] text-[#FBF7EE]"
            >
              <RotateCcw className="w-4 h-4" />
              {t('victory.playAgain')}
            </button>
            <button
              type="button"
              onClick={onOpenGallery}
              className="loteria-btn inline-flex items-center justify-center gap-2 py-3 px-4 rounded-[4px] font-extrabold text-xs uppercase tracking-wider bg-[#F6ECD6] text-[#261A16]"
            >
              <Settings className="w-4 h-4" />
              {t('common.settings')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
