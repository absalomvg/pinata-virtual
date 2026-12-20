import React, { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n';

interface RestartRoundConfirmModalProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export const RestartRoundConfirmModal: React.FC<RestartRoundConfirmModalProps> = ({
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#261A16]/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-label={t('restart.title')}
    >
      <div
        className="w-full max-w-sm loteria-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="loteria-card-inner border-[#C82829] p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-md bg-[#E5A91A]/20 border-2 border-[#261A16] mx-auto flex items-center justify-center text-[#C82829]">
            <RotateCcw className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-black text-[#261A16]">
              {t('restart.title')}
            </h2>
            <p className="text-xs text-[#665249] leading-relaxed">
              {t('restart.bodyStart')}{' '}
              <strong className="text-[#261A16]">{t('restart.bodyLine')}</strong>.
            </p>
          </div>
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="loteria-btn flex-1 py-2.5 rounded-[4px] bg-[#F6ECD6] text-[#261A16] text-xs font-extrabold uppercase"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="loteria-btn flex-1 py-2.5 rounded-[4px] bg-[#C82829] text-[#FBF7EE] text-xs font-extrabold uppercase"
            >
              {t('restart.confirm')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
