import React from 'react';
import { Globe } from 'lucide-react';
import { useI18n } from '../i18n';

interface LanguageToggleButtonProps {
  variant?: 'toolbar' | 'compact' | 'pill';
  className?: string;
}

export const LanguageToggleButton: React.FC<LanguageToggleButtonProps> = ({
  variant = 'toolbar',
  className = '',
}) => {
  const { locale, toggleLocale, t } = useI18n();
  const label = locale.toUpperCase();
  const title = t('lang.switchTo');

  const baseClass =
    variant === 'compact'
      ? 'inline-flex items-center gap-1 px-2 py-1.5 rounded-[4px] border-[1.5px] border-[#261A16] bg-[#FBF7EE] text-[#261A16] hover:bg-[#EFE4CC] text-[10px] font-extrabold uppercase shrink-0 transition'
      : variant === 'pill'
        ? 'loteria-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[5px] bg-[#FBF7EE] text-[#261A16] hover:bg-[#EFE4CC] text-[11px] font-extrabold shrink-0'
        : 'loteria-btn inline-flex items-center gap-1 px-2.5 py-2 rounded-[6px] bg-[#FBF7EE] text-[#261A16] hover:bg-[#EFE4CC] text-xs font-extrabold tracking-wide shrink-0';

  const iconClass = variant === 'compact' ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        toggleLocale();
      }}
      title={title}
      aria-label={title}
      className={`${baseClass} ${className}`.trim()}
    >
      <Globe className={iconClass} />
      <span>{label}</span>
    </button>
  );
};
