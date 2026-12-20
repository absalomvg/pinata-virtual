import React, { useEffect, useState } from 'react';
import { Music2, Sparkles } from 'lucide-react';
import { ROUND_INTRO_COUNTDOWN_SEC } from '../../../shared/types';
import { useI18n } from '../i18n';

interface RoundIntroBannerProps {
  roundIntroEndsAt: number | null;
  firstPlayerName: string | null;
  firstPlayerColor?: string | null;
}

export const RoundIntroBanner: React.FC<RoundIntroBannerProps> = ({
  roundIntroEndsAt,
  firstPlayerName,
  firstPlayerColor,
}) => {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (roundIntroEndsAt === null) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [roundIntroEndsAt]);

  if (roundIntroEndsAt === null) return null;

  const remainingMs = Math.max(0, roundIntroEndsAt - now);
  const remainingSec = remainingMs / 1000;
  const showCountdown = remainingSec <= ROUND_INTRO_COUNTDOWN_SEC;
  const countdownDigit = remainingMs <= 350 ? 0 : Math.min(ROUND_INTRO_COUNTDOWN_SEC, Math.ceil(remainingSec));

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center p-4">
      <div className="loteria-card w-full max-w-md shadow-[0_18px_40px_rgba(38,26,22,0.5)]">
        <div className="loteria-card-inner border-[#C82829] bg-[#FBF7EE]/98 px-6 py-5 text-center space-y-3">
          <div className="kermes-stamp inline-flex items-center gap-1.5 px-3 py-0.5 bg-[#E5A91A] text-[#261A16] text-[10px] font-extrabold uppercase tracking-[0.12em]">
            <Music2 className="w-3.5 h-3.5 animate-bounce" />
            {t('intro.stamp')}
          </div>

          <h2 className="font-display text-3xl sm:text-4xl font-black text-[#261A16] leading-tight">
            {t('intro.title')}
          </h2>

          {firstPlayerName && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-[5px] bg-[#F6ECD6] border-[1.5px] border-[#261A16] text-xs sm:text-sm font-extrabold text-[#261A16]">
              <span>{t('intro.firstTurn')}</span>
              {firstPlayerColor && (
                <span
                  className="frijol w-3.5 h-2.5 shrink-0"
                  style={{ backgroundColor: firstPlayerColor }}
                />
              )}
              <span className="text-[#C82829] truncate max-w-[180px]">{firstPlayerName}</span>
            </div>
          )}

          {showCountdown ? (
            <div className="pt-1 flex flex-col items-center gap-1">
              <div
                key={countdownDigit}
                className="animate-countdown-pop w-24 h-24 rounded-full bg-[#C82829] text-[#FBF7EE] border-[3.5px] border-[#261A16] shadow-[4px_4px_0_#261A16] flex items-center justify-center font-display text-6xl font-black leading-none"
              >
                {countdownDigit}
              </div>
              <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#665249] mt-1">
                {countdownDigit === 0 ? t('intro.swingNow') : t('intro.getReady')}
              </span>
            </div>
          ) : (
            <div className="pt-1 inline-flex items-center gap-2 px-4 py-2 rounded-[5px] bg-[#2A7B4F]/12 border-[1.5px] border-[#2A7B4F] text-[#1F5F3D] text-xs sm:text-sm font-extrabold animate-pulse">
              <Sparkles className="w-4 h-4 shrink-0" />
              {t('intro.grabStick')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
