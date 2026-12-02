import React from 'react';
import { PaperStyle } from '../types';

export interface PaperStyleOption {
  id: PaperStyle;
  label: string;
}

export const PAPER_STYLE_OPTIONS: PaperStyleOption[] = [
  { id: 'blank', label: 'Blank' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'dot', label: 'Dot Grid' },
  { id: 'grid', label: 'Square Grid' },
  { id: 'graph', label: 'Engineering Graph' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'cornell', label: 'Cornell Notes' },
  { id: 'music', label: 'Music Staff' },
];

interface PaperPatternPreviewProps {
  styleId: PaperStyle;
  dark?: boolean;
  className?: string;
}

/**
 * Crisp visual-only SVG preview of each paper template (no text labels).
 */
export const PaperPatternPreviewSvg: React.FC<PaperPatternPreviewProps> = ({
  styleId,
  dark = true,
  className = 'w-full h-9',
}) => {
  const stroke = dark ? 'rgba(245,240,230,0.42)' : 'rgba(30,59,47,0.38)';
  const subtle = dark ? 'rgba(245,240,230,0.18)' : 'rgba(30,59,47,0.15)';
  const accent = dark ? 'rgba(200,180,138,0.65)' : 'rgba(138,118,80,0.65)';

  return (
    <svg
      viewBox="0 0 64 40"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      {styleId === 'blank' && (
        <rect
          x="10"
          y="6"
          width="44"
          height="28"
          rx="2.5"
          stroke={subtle}
          strokeWidth="1.2"
          strokeDasharray="3 3"
        />
      )}

      {styleId === 'ruled' && (
        <>
          <line x1="6" y1="10" x2="58" y2="10" stroke={stroke} strokeWidth="1" />
          <line x1="6" y1="17" x2="58" y2="17" stroke={stroke} strokeWidth="1" />
          <line x1="6" y1="24" x2="58" y2="24" stroke={stroke} strokeWidth="1" />
          <line x1="6" y1="31" x2="58" y2="31" stroke={stroke} strokeWidth="1" />
        </>
      )}

      {styleId === 'dot' && (
        <>
          {[10, 20, 30, 40, 50].map((x) =>
            [9, 17, 25, 33].map((y) => (
              <circle
                key={`${x}-${y}`}
                cx={x + 2}
                cy={y}
                r="1.1"
                fill={stroke}
              />
            ))
          )}
        </>
      )}

      {styleId === 'grid' && (
        <>
          {[12, 22, 32, 42, 52].map((x) => (
            <line key={`v-${x}`} x1={x} y1="4" x2={x} y2="36" stroke={stroke} strokeWidth="0.9" />
          ))}
          {[10, 20, 30].map((y) => (
            <line key={`h-${y}`} x1="6" y1={y} x2="58" y2={y} stroke={stroke} strokeWidth="0.9" />
          ))}
        </>
      )}

      {styleId === 'graph' && (
        <>
          {/* Fine sub-grid */}
          {[10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((x) => (
            <line key={`gv-${x}`} x1={x} y1="4" x2={x} y2="36" stroke={subtle} strokeWidth="0.6" />
          ))}
          {[8, 13, 18, 23, 28, 33].map((y) => (
            <line key={`gh-${y}`} x1="6" y1={y} x2="58" y2={y} stroke={subtle} strokeWidth="0.6" />
          ))}
          {/* Major engineering divisions */}
          {[20, 40].map((x) => (
            <line key={`gmv-${x}`} x1={x} y1="4" x2={x} y2="36" stroke={accent} strokeWidth="1.05" />
          ))}
          {[18, 33].map((y) => (
            <line key={`gmh-${y}`} x1="6" y1={y} x2="58" y2={y} stroke={accent} strokeWidth="1.05" />
          ))}
        </>
      )}

      {styleId === 'isometric' && (
        <>
          <g stroke={stroke} strokeWidth="0.85">
            <line x1="8" y1="20" x2="32" y2="6" />
            <line x1="8" y1="34" x2="56" y2="6" />
            <line x1="32" y1="34" x2="56" y2="20" />
            <line x1="8" y1="20" x2="32" y2="34" />
            <line x1="8" y1="6" x2="56" y2="34" />
            <line x1="32" y1="6" x2="56" y2="20" />
            <line x1="20" y1="5" x2="20" y2="35" stroke={subtle} />
            <line x1="32" y1="5" x2="32" y2="35" stroke={subtle} />
            <line x1="44" y1="5" x2="44" y2="35" stroke={subtle} />
          </g>
        </>
      )}

      {styleId === 'cornell' && (
        <>
          {/* Header & margin rules */}
          <line x1="6" y1="11" x2="58" y2="11" stroke={accent} strokeWidth="1.15" />
          <line x1="21" y1="11" x2="21" y2="30" stroke={accent} strokeWidth="1.15" />
          <line x1="6" y1="30" x2="58" y2="30" stroke={accent} strokeWidth="1.15" />
          {/* Note area lines */}
          <line x1="25" y1="16" x2="56" y2="16" stroke={stroke} strokeWidth="0.85" />
          <line x1="25" y1="21" x2="56" y2="21" stroke={stroke} strokeWidth="0.85" />
          <line x1="25" y1="26" x2="56" y2="26" stroke={stroke} strokeWidth="0.85" />
        </>
      )}

      {styleId === 'music' && (
        <>
          {[7, 9.5, 12, 14.5, 17].map((y) => (
            <line key={`s1-${y}`} x1="7" y1={y} x2="57" y2={y} stroke={stroke} strokeWidth="0.75" />
          ))}
          {[23, 25.5, 28, 30.5, 33].map((y) => (
            <line key={`s2-${y}`} x1="7" y1={y} x2="57" y2={y} stroke={stroke} strokeWidth="0.75" />
          ))}
        </>
      )}
    </svg>
  );
};
