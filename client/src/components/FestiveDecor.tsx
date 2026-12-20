import React from 'react';

const WIDE_COLORS = [
  '#C82829',
  '#E5A91A',
  '#1E6FA8',
  '#2A7B4F',
  '#D91E63',
  '#F08A1A',
  '#C82829',
  '#E5A91A',
  '#1E6FA8',
  '#2A7B4F',
  '#D91E63',
  '#F08A1A',
];

const COMPACT_COLORS = ['#C82829', '#E5A91A', '#1E6FA8', '#2A7B4F', '#D91E63'];

interface PapelPicadoBannerProps {
  variant?: 'wide' | 'compact';
  className?: string;
}

export const PapelPicadoBanner: React.FC<PapelPicadoBannerProps> = ({
  variant = 'wide',
  className = '',
}) => {
  const colors = variant === 'compact' ? COMPACT_COLORS : WIDE_COLORS;
  const flagW = 96;
  const totalW = colors.length * flagW + 12;
  const height = variant === 'compact' ? 38 : 48;

  return (
    <svg
      viewBox={`0 0 ${totalW} 60`}
      width="100%"
      height={height}
      preserveAspectRatio="xMidYMin slice"
      aria-hidden="true"
      className={`block shrink-0 pointer-events-none select-none ${className}`}
    >
      <line x1="0" y1="4" x2={totalW} y2="4" stroke="#261A16" strokeWidth="2.5" />
      {colors.map((c, i) => {
        const x = i * flagW + 6;
        return (
          <g key={`${c}-${i}`} className="picado-flag">
            <path
              d={`M${x} 4 H${x + 84} V48 L${x + 72} 40 L${x + 60} 50 L${x + 48} 40 L${x + 36} 50 L${x + 24} 40 L${x + 12} 50 L${x} 40 Z`}
              fill={c}
              stroke="#261A16"
              strokeWidth="2"
            />
            <polygon
              points={`${x + 42},13 ${x + 50},21 ${x + 42},29 ${x + 34},21`}
              fill="#EFE4CC"
            />
            <circle cx={x + 20} cy="19" r="3.5" fill="#EFE4CC" />
            <circle cx={x + 64} cy="19" r="3.5" fill="#EFE4CC" />
            <path
              d={`M${x + 24} 32 L${x + 33} 37 L${x + 42} 32 L${x + 51} 37 L${x + 60} 32`}
              fill="none"
              stroke="#EFE4CC"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </svg>
  );
};

export const LoteriaPinataArt: React.FC<{ className?: string }> = ({ className = 'w-20 h-20' }) => (
  <svg viewBox="0 0 90 82" aria-hidden="true" className={className}>
    <line x1="45" y1="0" x2="45" y2="20" stroke="#261A16" strokeWidth="2.2" />
    <polygon points="45,8 36,28 54,28" fill="#C82829" stroke="#261A16" strokeWidth="2" />
    <polygon points="9,35 30,35 28,50" fill="#E5A91A" stroke="#261A16" strokeWidth="2" />
    <polygon points="81,35 60,35 62,50" fill="#1E6FA8" stroke="#261A16" strokeWidth="2" />
    <polygon points="23,72 37,54 27,47" fill="#2A7B4F" stroke="#261A16" strokeWidth="2" />
    <polygon points="67,72 53,54 63,47" fill="#D91E63" stroke="#261A16" strokeWidth="2" />
    <circle cx="45" cy="44" r="19" fill="#FBF7EE" stroke="#261A16" strokeWidth="2.4" />
    <circle cx="45" cy="44" r="11" fill="#F08A1A" stroke="#261A16" strokeWidth="2" />
    <circle cx="45" cy="44" r="4.2" fill="#C82829" />
    <path d="M23 72 Q19 78 24 81" stroke="#D91E63" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <path d="M67 72 Q71 78 66 81" stroke="#F08A1A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
  </svg>
);

export const LoteriaStickArt: React.FC<{ className?: string }> = ({ className = 'w-20 h-20' }) => (
  <svg viewBox="0 0 90 82" aria-hidden="true" className={className}>
    <g transform="rotate(-32 45 42)">
      <rect x="38" y="8" width="14" height="68" rx="7" fill="#1E6FA8" stroke="#261A16" strokeWidth="2.4" />
      <path d="M38 24 H52 M38 38 H52 M38 52 H52" stroke="#FBF7EE" strokeWidth="3.5" />
    </g>
    <path d="M58 18 L66 12 M64 28 L74 26 M52 12 L54 4" stroke="#C82829" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="26" cy="58" r="7" fill="#E5A91A" stroke="#261A16" strokeWidth="2" />
  </svg>
);
