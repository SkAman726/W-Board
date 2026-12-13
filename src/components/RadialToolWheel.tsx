import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Brush,
  Eraser,
  Feather,
  Highlighter,
  Lasso,
  MousePointer2,
  PenTool,
  Pencil,
  Pipette,
  Redo2,
  Scissors,
  Sparkles,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import type { CanvasToolType, PenPreset, PenStrokeStyle } from '../types';

const WHEEL_POS_STORAGE_KEY = 'skribble_wheel_pos_v1';
const WHEEL_SIZE = 220;

function loadWheelPos(): { right: number; top: number } {
  try {
    const raw = localStorage.getItem(WHEEL_POS_STORAGE_KEY);
    if (!raw) return { right: 12, top: 12 };
    const parsed = JSON.parse(raw) as { right?: number; top?: number };
    if (typeof parsed.right === 'number' && typeof parsed.top === 'number') {
      return { right: Math.max(8, parsed.right), top: Math.max(8, parsed.top) };
    }
  } catch {
    // ignore storage errors
  }
  return { right: 12, top: 12 };
}

// Color conversion helpers for orbital HSL & RGB arc sliders
function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return { r: 245, g: 240, b: 230 };
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

// Concepts-inspired Copic-style curved swatch rings (neutrals + rich hue spokes)
const COPIC_NEUTRALS = [
  { code: 'N4', hex: '#7A7F87' },
  { code: 'N3', hex: '#969BA3' },
  { code: 'N2', hex: '#B4B8BF' },
  { code: 'N1', hex: '#D2D5DB' },
  { code: 'N0', hex: '#ECEEF2' },
  { code: 'W', hex: '#FFFFFF' },
  { code: 'C8', hex: '#434B54' },
  { code: 'C6', hex: '#68737E' },
  { code: 'C4', hex: '#94A0AC' },
  { code: 'C2', hex: '#C2CBD3' },
  { code: 'C0', hex: '#E5EBF0' },
  { code: 'BLK', hex: '#0F1115' },
];

const COPIC_HUE_SPOKES: Array<{ label: string; shades: Array<{ code: string; hex: string }> }> = [
  { label: 'B', shades: [{ code: 'B29', hex: '#0284C7' }, { code: 'B24', hex: '#38BDF8' }, { code: 'B02', hex: '#7DD3FC' }, { code: 'B00', hex: '#BAE6FD' }] },
  { label: 'BG', shades: [{ code: 'BG09', hex: '#0D9488' }, { code: 'BG05', hex: '#2DD4BF' }, { code: 'BG02', hex: '#5EEAD4' }, { code: 'BG00', hex: '#CCFBF1' }] },
  { label: 'G', shades: [{ code: 'G17', hex: '#16A34A' }, { code: 'G07', hex: '#4ADE80' }, { code: 'G02', hex: '#86EFAC' }, { code: 'G00', hex: '#DCFCE7' }] },
  { label: 'YG', shades: [{ code: 'YG09', hex: '#65A30D' }, { code: 'YG05', hex: '#A3E635' }, { code: 'YG03', hex: '#D9F99D' }, { code: 'YG00', hex: '#ECFCCB' }] },
  { label: 'Y', shades: [{ code: 'Y17', hex: '#EAB308' }, { code: 'Y13', hex: '#FDE047' }, { code: 'Y06', hex: '#FEF08A' }, { code: 'Y00', hex: '#FEF9C3' }] },
  { label: 'YR', shades: [{ code: 'YR09', hex: '#EA580C' }, { code: 'YR07', hex: '#FB923C' }, { code: 'YR04', hex: '#FDBA74' }, { code: 'YR00', hex: '#FFEDD5' }] },
  { label: 'R', shades: [{ code: 'R29', hex: '#DC2626' }, { code: 'R24', hex: '#F87171' }, { code: 'R20', hex: '#FCA5A5' }, { code: 'R00', hex: '#FEE2E2' }] },
  { label: 'RV', shades: [{ code: 'RV29', hex: '#DB2777' }, { code: 'RV14', hex: '#F472B6' }, { code: 'RV10', hex: '#FBCFE8' }, { code: 'RV00', hex: '#FCE7F3' }] },
  { label: 'V', shades: [{ code: 'V09', hex: '#7C3AED' }, { code: 'V06', hex: '#A78BFA' }, { code: 'V04', hex: '#C4B5FD' }, { code: 'V01', hex: '#EDE9FE' }] },
  { label: 'E', shades: [{ code: 'E29', hex: '#78350F' }, { code: 'E35', hex: '#B45309' }, { code: 'E31', hex: '#D6A87C' }, { code: 'E00', hex: '#F5E6D3' }] },
];

interface WheelSlot {
  id: string;
  tool: CanvasToolType;
  label: string;
  sizeLabel?: string;
  preset?: PenPreset;
}

interface RadialToolWheelProps {
  activeTool: CanvasToolType;
  penStrokeStyle: PenStrokeStyle;
  activePresetId: string | null;
  penPresets: PenPreset[];
  color: string;
  size: number;
  toolWidths: Record<string, number>;
  opacity: number;
  smoothness: number;
  pencilTextured: boolean;
  eraserSize: number;
  laserDurationMs: number;
  laserBlink: boolean;
  preferredEraserTool: 'stroke-eraser' | 'partial-eraser';
  canUndo: boolean;
  canRedo: boolean;
  recentColors: string[];
  favoriteColors: string[];
  customColors: string[];
  onSelectTool: (tool: CanvasToolType) => void;
  onChangePenStrokeStyle: (style: PenStrokeStyle) => void;
  onSelectPreset: (preset: PenPreset) => void;
  onChangeColor: (hex: string) => void;
  onChangeSize: (val: number) => void;
  onChangeOpacity: (val: number) => void;
  onChangeSmoothness: (val: number) => void;
  onChangeLaserDurationMs: (ms: number) => void;
  onChangeLaserBlink: (blink: boolean) => void;
  onOpenDrawingSettings?: () => void;
  onChangePencilTextured: (val: boolean) => void;
  onChangeEraserSize: (val: number) => void;
  onToggleFavoriteColor: (hex: string) => void;
  onAddCustomColor: (hex: string) => void;
  onSavePreset: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function arcSegmentPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const p1 = polarToCartesian(cx, cy, r, startDeg);
  const p2 = polarToCartesian(cx, cy, r, endDeg);
  const delta = endDeg - startDeg;
  const large = Math.abs(delta) > 180 ? 1 : 0;
  const sweep = delta >= 0 ? 1 : 0;
  return `M ${p1.x} ${p1.y} A ${r} ${r} 0 ${large} ${sweep} ${p2.x} ${p2.y}`;
}

function wedgePath(cx: number, cy: number, rIn: number, rOut: number, startDeg: number, endDeg: number): string {
  const p1 = polarToCartesian(cx, cy, rOut, startDeg);
  const p2 = polarToCartesian(cx, cy, rOut, endDeg);
  const p3 = polarToCartesian(cx, cy, rIn, endDeg);
  const p4 = polarToCartesian(cx, cy, rIn, startDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOut} ${rOut} 0 ${large} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rIn} ${rIn} 0 ${large} 0 ${p4.x} ${p4.y}`,
    'Z',
  ].join(' ');
}

function shortestAngleDiff(a: number, b: number): number {
  let diff = ((a - b + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

/**
 * Interactive curved orbital arc slider (Concepts-style) rendered inside the 580x560 SVG fan.
 * Maps pointer position to a smooth [0..1] parameter along the arc between startAngle (t=0) and endAngle (t=1).
 */
const OrbitalArcSlider: React.FC<{
  svgRef: React.RefObject<SVGSVGElement | null>;
  cx: number;
  cy: number;
  radius: number;
  /** Compass angle where t = 0 */
  startAngle: number;
  /** Compass angle where t = 1 */
  endAngle: number;
  /** Normalized value in [0..1] */
  valueT: number;
  segments: number;
  colorAtT: (t: number) => string;
  thumbColor: string;
  badgeText: string;
  badgeRadiusOffset?: number;
  onChangeT: (nextT: number) => void;
}> = ({
  svgRef,
  cx,
  cy,
  radius,
  startAngle,
  endAngle,
  valueT,
  segments,
  colorAtT,
  thumbColor,
  badgeText,
  badgeRadiusOffset = 38,
  onChangeT,
}) => {
  const draggingRef = useRef(false);

  const computeTFromPointer = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const mx = ((clientX - rect.left) / rect.width) * 580;
    const my = ((clientY - rect.top) / rect.height) * 560;
    const angle = ((Math.atan2(my - cy, mx - cx) * 180) / Math.PI + 90 + 360) % 360;

    const span = endAngle - startAngle;
    const midAngle = startAngle + span * 0.5;
    // Project pointer angle relative to arc midpoint so wrap-around near 0/360 is continuous
    const relFromMid = shortestAngleDiff(angle, midAngle);
    const halfSpan = Math.abs(span) * 0.5;
    const signedDir = span >= 0 ? 1 : -1;
    const rawT = 0.5 + (relFromMid * signedDir) / Math.max(1, halfSpan * 2);
    onChangeT(clamp(rawT, 0, 1));
  };

  const clampedT = clamp(valueT, 0, 1);
  const thumbAngle = startAngle + (endAngle - startAngle) * clampedT;
  const thumbPt = polarToCartesian(cx, cy, radius, thumbAngle);
  const badgePt = polarToCartesian(cx, cy, radius + badgeRadiusOffset, thumbAngle);

  const segItems: Array<{ d: string; stroke: string; key: number }> = [];
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const a0 = startAngle + (endAngle - startAngle) * t0;
    const a1 = startAngle + (endAngle - startAngle) * t1;
    // Slight angular overlap prevents hairline gaps between segments
    const pad = i < segments - 1 ? (endAngle - startAngle) * (0.18 / segments) : 0;
    segItems.push({
      key: i,
      d: arcSegmentPath(cx, cy, radius, a0, a1 + pad),
      stroke: colorAtT((t0 + t1) * 0.5),
    });
  }

  return (
    <g className="pointer-events-auto">
      {/* Subtle dark halo behind gradient track for contrast on both light and dark canvases */}
      <path
        d={arcSegmentPath(cx, cy, radius, startAngle, endAngle)}
        fill="none"
        stroke="rgba(16, 22, 20, 0.72)"
        strokeWidth={12}
        strokeLinecap="round"
      />

      {/* Smooth multi-segment color gradient track */}
      {segItems.map((seg) => (
        <path
          key={seg.key}
          d={seg.d}
          fill="none"
          stroke={seg.stroke}
          strokeWidth={7.5}
          strokeLinecap={seg.key === 0 || seg.key === segments - 1 ? 'round' : 'butt'}
        />
      ))}

      {/* Wide transparent pointer capture hit arc */}
      <path
        d={arcSegmentPath(cx, cy, radius, startAngle, endAngle)}
        fill="none"
        stroke="transparent"
        strokeWidth={30}
        strokeLinecap="round"
        className="cursor-pointer"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          computeTFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          computeTFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
      />

      {/* Draggable circular color thumb */}
      <circle
        cx={thumbPt.x}
        cy={thumbPt.y}
        r={8.5}
        fill={thumbColor}
        stroke="#FCFBF8"
        strokeWidth={2.2}
        className="pointer-events-none"
        style={{ filter: 'drop-shadow(0 2px 5px rgba(0,0,0,0.45))' }}
      />

      {/* Floating readout badge in Nunito Sans */}
      <g className="pointer-events-none">
        <rect
          x={badgePt.x - 22}
          y={badgePt.y - 12}
          width={44}
          height={24}
          rx={6}
          fill="rgba(25, 33, 31, 0.88)"
          stroke="rgba(200, 180, 138, 0.34)"
          strokeWidth={1}
        />
        <text
          x={badgePt.x}
          y={badgePt.y + 0.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="11"
          fontWeight="600"
          fill="#F5F0E6"
          className="font-sans tabular-nums"
        >
          {badgeText}
        </text>
      </g>
    </g>
  );
};

function toolIconFor(tool: CanvasToolType) {
  switch (tool) {
    case 'pen':
      return PenTool;
    case 'pencil':
      return Pencil;
    case 'fountain':
      return Feather;
    case 'brush':
      return Brush;
    case 'highlighter':
      return Highlighter;
    case 'laser':
      return Sparkles;
    case 'stroke-eraser':
      return Eraser;
    case 'partial-eraser':
      return Scissors;
    case 'lasso':
      return Lasso;
    case 'select':
      return MousePointer2;
    case 'text':
      return Type;
    default:
      return PenTool;
  }
}

const EditablePxValue: React.FC<{
  value: number;
  min: number;
  max: number;
  decimals?: number;
  unit?: string;
  onCommit: (next: number) => void;
}> = ({ value, min, max, decimals = 1, unit = 'px', onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const commit = () => {
    const parsed = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(parsed)) {
      const clamped = Math.max(min, Math.min(max, Number(parsed.toFixed(decimals))));
      onCommit(clamped);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <span className="inline-flex items-center gap-0.5">
        <input
          autoFocus
          type="number"
          min={min}
          max={max}
          step={decimals > 0 ? 0.1 : 1}
          value={draft}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="w-14 px-1.5 py-0.5 text-right rounded bg-th-surface-2 border border-th-accent font-sans tabular-nums text-[11px] font-semibold text-th-fg outline-none"
          aria-label={`Enter exact ${unit} value`}
        />
        <span className="font-sans text-[10px] text-th-muted">{unit}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(decimals > 0 ? value.toFixed(decimals) : String(Math.round(value)));
        setEditing(true);
      }}
      title={`Click to type exact ${unit} value`}
      className="px-1.5 py-0.5 -mr-1 rounded font-sans tabular-nums font-semibold text-th-fg hover:bg-th-accent/15 hover:text-th-accent border border-transparent hover:border-th-accent/40 transition-colors cursor-text"
    >
      {decimals > 0 ? value.toFixed(decimals) : Math.round(value)}
      {unit === '%' ? '%' : ` ${unit}`}
    </button>
  );
};

const WidthStrokePreview: React.FC<{
  isEraser: boolean;
  eraserMode: CanvasToolType;
  size: number;
  eraserSize: number;
  color: string;
  opacity: number;
  activeTool: CanvasToolType;
  penStrokeStyle?: PenStrokeStyle;
  laserBlink?: boolean;
}> = ({
  isEraser,
  eraserMode,
  size,
  eraserSize,
  color,
  opacity,
  activeTool,
  penStrokeStyle = 'solid',
  laserBlink = false,
}) => {
  const isLightStroke = (() => {
    const clean = color.replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
  })();

  if (isEraser) {
    const visualRadius = Math.min(22, Math.max(3, eraserSize * 0.5));
    const accent = eraserMode === 'partial-eraser' ? '#C8B48A' : '#E07A5F';
    return (
      <div className="h-14 w-full rounded-xl bg-th-surface-2 border border-th-border flex items-center justify-center overflow-hidden relative">
        <div
          className="rounded-full transition-all duration-100"
          style={{
            width: visualRadius * 2,
            height: visualRadius * 2,
            border: `1.5px solid ${accent}`,
            backgroundColor: eraserMode === 'partial-eraser' ? 'rgba(200,180,138,0.16)' : 'rgba(224,122,95,0.16)',
          }}
        />
      </div>
    );
  }

  const isLaser = activeTool === 'laser';
  const strokeW = Math.max(0.5, size);
  const dashArray =
    activeTool === 'pen' && penStrokeStyle === 'dotted'
      ? `0.01 ${Math.max(4.5, strokeW * 2.25)}`
      : activeTool === 'pen' && penStrokeStyle === 'dashed'
        ? `${Math.max(8, strokeW * 3.1)} ${Math.max(6, strokeW * 2.1)}`
        : undefined;

  return (
    <div
      className={`h-14 w-full rounded-xl border flex items-center justify-center overflow-hidden relative ${
        isLightStroke || isLaser
          ? 'bg-[#12161E] border-th-border'
          : 'bg-th-surface-2 border-th-border'
      }`}
    >
      <svg viewBox="0 0 200 56" className="w-full h-full" aria-hidden="true">
        {isLaser ? (
          (() => {
            const beamW = Math.min(13, Math.max(2.6, strokeW));
            const laserStrokeColor = color || '#EF4444';
            const pathD = 'M 24 34 C 60 12, 98 44, 136 26 C 154 18, 166 23, 176 28';
            return (
              <g className={laserBlink ? 'animate-laser-blink' : undefined}>
                <path
                  d={pathD}
                  fill="none"
                  stroke={laserStrokeColor}
                  strokeOpacity={0.28}
                  strokeWidth={beamW * 2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ filter: `drop-shadow(0 0 ${Math.max(4, beamW * 1.1)}px ${laserStrokeColor})` }}
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={laserStrokeColor}
                  strokeOpacity={1}
                  strokeWidth={beamW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ filter: `drop-shadow(0 0 ${Math.max(2, beamW * 0.6)}px ${laserStrokeColor})` }}
                />
              </g>
            );
          })()
        ) : (
          <path
            d="M 20 34 C 58 10, 96 46, 134 26 C 154 16, 168 24, 180 28"
            fill="none"
            stroke={color}
            strokeOpacity={opacity}
            strokeWidth={strokeW}
            strokeDasharray={dashArray}
            strokeLinecap={activeTool === 'highlighter' ? 'butt' : 'round'}
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
};

export const RadialToolWheel: React.FC<RadialToolWheelProps> = React.memo(({
  activeTool,
  penStrokeStyle,
  penPresets,
  color,
  size,
  toolWidths,
  opacity,
  smoothness,
  pencilTextured,
  eraserSize,
  laserDurationMs,
  laserBlink,
  preferredEraserTool,
  canUndo,
  canRedo,
  onSelectTool,
  onChangePenStrokeStyle,
  onChangeColor,
  onChangeSize,
  onChangeOpacity,
  onChangeSmoothness,
  onChangeLaserDurationMs,
  onChangeLaserBlink,
  onChangePencilTextured,
  onChangeEraserSize,
  onUndo,
  onRedo,
}) => {
  const [colorFanOpen, setColorFanOpen] = useState(false);
  const [colorMode, setColorMode] = useState<'copic' | 'hsl' | 'rgb'>('copic');
  const [activePopover, setActivePopover] = useState<null | 'width' | 'smoothness' | 'opacity' | 'all'>(null);

  // Preserve Hue smoothly even when S=0% or L=0%/100% while dragging orbital HSL sliders
  const [hslState, setHslState] = useState(() => {
    const { r, g, b } = hexToRgb(color);
    return rgbToHsl(r, g, b);
  });
  const lastEmittedHexRef = useRef<string>(color.toUpperCase());
  const colorFanSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const upper = color.toUpperCase();
    if (upper === lastEmittedHexRef.current) return;
    lastEmittedHexRef.current = upper;
    const { r, g, b } = hexToRgb(color);
    const next = rgbToHsl(r, g, b);
    setHslState((prev) => ({
      h: next.s < 1 ? prev.h : next.h,
      s: next.s,
      l: next.l,
    }));
  }, [color]);

  const rgbState = hexToRgb(color);

  const emitHslChange = (next: { h: number; s: number; l: number }) => {
    setHslState(next);
    const hex = hslToHex(next.h, next.s, next.l);
    lastEmittedHexRef.current = hex;
    onChangeColor(hex);
  };

  const emitRgbChange = (next: { r: number; g: number; b: number }) => {
    const hex = rgbToHex(next.r, next.g, next.b);
    lastEmittedHexRef.current = hex;
    const hslNext = rgbToHsl(next.r, next.g, next.b);
    setHslState((prev) => ({
      h: hslNext.s < 1 ? prev.h : hslNext.h,
      s: hslNext.s,
      l: hslNext.l,
    }));
    onChangeColor(hex);
  };

  const handleEyeDropper = async () => {
    const win = window as Window & {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    };
    if (!win.EyeDropper) return;
    try {
      const dropper = new win.EyeDropper();
      const res = await dropper.open();
      if (res?.sRGBHex) {
        onChangeColor(res.sRGBHex.toUpperCase());
      }
    } catch {
      // user cancelled eyedropper
    }
  };

  const supportsEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  // Press-and-hold drag state for repositioning the radial wheel anywhere on canvas
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [wheelPos, setWheelPos] = useState<{ right: number; top: number }>(loadWheelPos);
  const [parentSize, setParentSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [isDraggingWheel, setIsDraggingWheel] = useState(false);
  const dragRef = useRef<{
    holdTimer: number | null;
    dragging: boolean;
    startClientX: number;
    startClientY: number;
    origRight: number;
    origTop: number;
  }>({
    holdTimer: null,
    dragging: false,
    startClientX: 0,
    startClientY: 0,
    origRight: 12,
    origTop: 12,
  });
  const suppressClickRef = useRef(false);

  // Persist wheel position and keep it clamped inside viewport on window resize
  useEffect(() => {
    try {
      localStorage.setItem(WHEEL_POS_STORAGE_KEY, JSON.stringify(wheelPos));
    } catch {
      // ignore storage errors
    }
  }, [wheelPos]);

  useEffect(() => {
    const clampToParent = () => {
      const parent = rootRef.current?.offsetParent as HTMLElement | null;
      if (!parent) return;
      setParentSize({ width: parent.clientWidth, height: parent.clientHeight });
      const maxRight = Math.max(8, parent.clientWidth - WHEEL_SIZE - 8);
      const maxTop = Math.max(8, parent.clientHeight - WHEEL_SIZE - 8);
      setWheelPos((prev) => ({
        right: Math.min(maxRight, Math.max(8, prev.right)),
        top: Math.min(maxTop, Math.max(8, prev.top)),
      }));
    };
    clampToParent();
    window.addEventListener('resize', clampToParent);
    return () => window.removeEventListener('resize', clampToParent);
  }, []);

  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const d = dragRef.current;
    if (d.holdTimer !== null) clearTimeout(d.holdTimer);

    d.dragging = false;
    d.startClientX = e.clientX;
    d.startClientY = e.clientY;
    d.origRight = wheelPos.right;
    d.origTop = wheelPos.top;

    // Activate drag mode after holding cursor down for 220ms
    d.holdTimer = window.setTimeout(() => {
      d.dragging = true;
      setIsDraggingWheel(true);
      setColorFanOpen(false);
      setActivePopover(null);
    }, 220);

    const onWindowMove = (me: PointerEvent) => {
      const dx = me.clientX - d.startClientX;
      const dy = me.clientY - d.startClientY;

      if (!d.dragging) {
        if (Math.hypot(dx, dy) > 10 && d.holdTimer !== null) {
          clearTimeout(d.holdTimer);
          d.holdTimer = null;
        }
        return;
      }

      const parent = rootRef.current?.offsetParent as HTMLElement | null;
      const maxRight = parent ? Math.max(8, parent.clientWidth - WHEEL_SIZE - 8) : 1200;
      const maxTop = parent ? Math.max(8, parent.clientHeight - WHEEL_SIZE - 8) : 800;

      setWheelPos({
        right: Math.min(maxRight, Math.max(8, d.origRight - dx)),
        top: Math.min(maxTop, Math.max(8, d.origTop + dy)),
      });
    };

    const onWindowUp = () => {
      if (d.holdTimer !== null) {
        clearTimeout(d.holdTimer);
        d.holdTimer = null;
      }
      if (d.dragging) {
        d.dragging = false;
        setIsDraggingWheel(false);
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };

    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
  };

  const formatSlotWidth = (val: number) =>
    Number.isInteger(val) ? String(val) : val.toFixed(1);

  const slots: WheelSlot[] = [
    {
      id: 'slot-pen',
      tool: 'pen',
      label: 'Pen',
      sizeLabel: formatSlotWidth(toolWidths.pen ?? penPresets[0]?.size ?? 3.5),
      preset: penPresets.find((p) => p.tool === 'pen'),
    },
    {
      id: 'slot-pencil',
      tool: 'pencil',
      label: 'Pencil',
      sizeLabel: formatSlotWidth(toolWidths.pencil ?? penPresets.find((p) => p.tool === 'pencil')?.size ?? 4),
      preset: penPresets.find((p) => p.tool === 'pencil'),
    },
    {
      id: 'slot-laser',
      tool: 'laser',
      label: 'Laser',
      sizeLabel: formatSlotWidth(toolWidths.laser ?? 5),
    },
    {
      id: 'slot-brush',
      tool: 'brush',
      label: 'Brush',
      sizeLabel: formatSlotWidth(toolWidths.brush ?? penPresets.find((p) => p.tool === 'brush')?.size ?? 10),
      preset: penPresets.find((p) => p.tool === 'brush'),
    },
    {
      id: 'slot-select',
      tool: 'lasso',
      label: 'Lasso',
    },
    {
      id: 'slot-eraser',
      tool: preferredEraserTool,
      label: preferredEraserTool === 'partial-eraser' ? 'Partial Eraser' : 'Stroke Eraser',
      sizeLabel: `${eraserSize}`,
    },
    {
      id: 'slot-highlighter',
      tool: 'highlighter',
      label: 'Highlight',
      sizeLabel: formatSlotWidth(toolWidths.highlighter ?? penPresets.find((p) => p.tool === 'highlighter')?.size ?? 22),
      preset: penPresets.find((p) => p.tool === 'highlighter'),
    },
    {
      id: 'slot-text',
      tool: 'text',
      label: 'Text',
    },
  ];

  // Wheel geometry (220px diameter)
  const W = WHEEL_SIZE;
  const cx = W / 2;
  const cy = W / 2;
  const rOut = 106;
  const rIn = 62;

  // Detect left vs right side to mirror color arcs & popovers cleanly
  const parentEl = rootRef.current?.offsetParent as HTMLElement | null;
  const workspaceW = parentEl?.clientWidth || parentSize.width;
  const workspaceH = parentEl?.clientHeight || parentSize.height;
  const wheelCenterX = workspaceW - wheelPos.right - WHEEL_SIZE / 2;
  const isOnLeftSide = wheelCenterX < workspaceW / 2;
  const openPopoverAbove = wheelPos.top > workspaceH - 360;

  const fanCx = isOnLeftSide ? cx : 580 - cx;
  const fanCy = cy;
  const fanBackingStart = isOnLeftSide ? 81 : 179;
  const fanBackingEnd = isOnLeftSide ? 181 : 279;
  const fanBaseStart = isOnLeftSide ? 85.5 : 183;
  const fanInitRotate = isOnLeftSide ? -24 : 24;

  // Mirror any compass angle across the vertical axis when wheel is on left side
  const mirrorAngle = (deg: number) => (isOnLeftSide ? 360 - deg : deg);

  // Inner orbital mode buttons positioned along r = 168 (clear of tool wheel & arcs, shifted neatly left)
  const modeButtonRadius = 168;
  const modeButtons: Array<{ id: 'copic' | 'hsl' | 'rgb'; label: string; angle: number }> = [
    { id: 'copic', label: 'COPIC', angle: mirrorAngle(256) },
    { id: 'hsl', label: 'HSL', angle: mirrorAngle(232) },
    { id: 'rgb', label: 'RGB', angle: mirrorAngle(208) },
  ];
  const eyedropperPt = polarToCartesian(fanCx, fanCy, modeButtonRadius, mirrorAngle(186));

  const slotAngles: Array<[number, number]> = [
    [12, 48],     // Top-right: Pen
    [334, 370],   // Top: Pencil
    [296, 332],   // Top-left: Laser
    [258, 294],   // Left-upper: Brush
    [220, 256],   // Left-lower: Lasso/Select
    [182, 218],   // Bottom-left: Eraser
    [144, 180],   // Bottom: Highlighter
    [108, 142],   // Bottom-right: Text (Aa)
  ];

  const undoArc: [number, number] = [50, 77];
  const redoArc: [number, number] = [79, 106];

  const isEraserActive = activeTool === 'stroke-eraser' || activeTool === 'partial-eraser';
  const displaySize = isEraserActive ? eraserSize : size;

  return (
    <div
      ref={rootRef}
      style={{ top: wheelPos.top, right: wheelPos.right }}
      className="absolute z-30 select-none"
    >
      {/* EXPANDING CONCEPTS-STYLE RADIAL COLOR WHEEL (COPIC + Curved HSL + Curved RGB) */}
      <AnimatePresence>
        {colorFanOpen && (
          <motion.div
            key="color-fan-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-20"
            onMouseDown={() => setColorFanOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {colorFanOpen && (
          <div
            key="color-fan-container"
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute top-0 ${isOnLeftSide ? 'left-0' : 'right-0'} z-30 pointer-events-none`}
            style={{ width: 580, height: 560 }}
          >
            <motion.svg
              ref={colorFanSvgRef}
              key={`${colorMode}-${isOnLeftSide ? 'right' : 'left'}`}
              viewBox="0 0 580 560"
              initial={{ opacity: 0, scale: 0.55, rotate: fanInitRotate * 0.6 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.55, rotate: fanInitRotate * 0.6 }}
              transition={{ type: 'spring', stiffness: 430, damping: 30, mass: 0.72 }}
              style={{ transformOrigin: `${fanCx}px ${fanCy}px` }}
              className="w-full h-full pointer-events-none drop-shadow-2xl"
            >
              {colorMode === 'copic' && (
                <>
                  {/* Translucent orbital backing arc */}
                  <path
                    d={wedgePath(fanCx, fanCy, rOut + 6, 438, fanBackingStart, fanBackingEnd)}
                    fill="rgba(20, 26, 24, 0.90)"
                    stroke="rgba(200, 180, 138, 0.16)"
                    strokeWidth={1}
                    className="pointer-events-auto"
                  />

                  {/* Inner Neutrals Ring */}
                  {COPIC_NEUTRALS.map((sw, idx) => {
                    const startA = fanBaseStart + idx * 7.65;
                    const endA = startA + 7.0;
                    const midA = (startA + endA) / 2;
                    const labelPt = polarToCartesian(fanCx, fanCy, 245, midA);
                    const selected = color.toUpperCase() === sw.hex.toUpperCase();
                    return (
                      <g
                        key={sw.code}
                        className="cursor-pointer pointer-events-auto"
                        onClick={() => onChangeColor(sw.hex)}
                      >
                        <path
                          d={wedgePath(fanCx, fanCy, 226, 264, startA, endA)}
                          fill={sw.hex}
                          stroke={selected ? '#C8B48A' : 'rgba(15,23,20,0.45)'}
                          strokeWidth={selected ? 2.5 : 0.8}
                        />
                        <text
                          x={labelPt.x}
                          y={labelPt.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="8"
                          fontWeight="600"
                          fill={['W', 'N0', 'N1', 'N2', 'C0', 'C2'].includes(sw.code) ? '#0F172A' : '#F8FAFC'}
                          className="pointer-events-none font-sans tabular-nums"
                        >
                          {sw.code}
                        </text>
                      </g>
                    );
                  })}

                  {/* Outer Concentric Hue Spokes */}
                  {COPIC_HUE_SPOKES.map((spoke, sIdx) => {
                    const startA = fanBaseStart + sIdx * 9.15;
                    const endA = startA + 8.4;
                    const midA = (startA + endA) / 2;
                    return spoke.shades.map((sh, bandIdx) => {
                      const rInner = 276 + bandIdx * 37;
                      const rOuter = rInner + 34;
                      const labelPt = polarToCartesian(fanCx, fanCy, (rInner + rOuter) / 2, midA);
                      const selected = color.toUpperCase() === sh.hex.toUpperCase();
                      return (
                        <g
                          key={sh.code}
                          className="cursor-pointer pointer-events-auto"
                          onClick={() => onChangeColor(sh.hex)}
                        >
                          <path
                            d={wedgePath(fanCx, fanCy, rInner, rOuter, startA, endA)}
                            fill={sh.hex}
                            stroke={selected ? '#FFFFFF' : 'rgba(15,23,42,0.35)'}
                            strokeWidth={selected ? 2.5 : 0.7}
                          />
                          <text
                            x={labelPt.x}
                            y={labelPt.y}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize="7.5"
                            fontWeight="600"
                            fill={bandIdx >= 2 ? '#0F172A' : '#FFFFFF'}
                            className="pointer-events-none font-sans tabular-nums"
                          >
                            {sh.code}
                          </text>
                        </g>
                      );
                    });
                  })}
                </>
              )}

              {colorMode === 'hsl' && (
                <>
                  {/* Soft orbital scrim enclosing all curved HSL arcs and value badges */}
                  <path
                    d={wedgePath(fanCx, fanCy, rOut + 10, 396, fanBackingStart - 3, fanBackingEnd + 2)}
                    fill="rgba(20, 26, 24, 0.62)"
                    stroke="rgba(200, 180, 138, 0.14)"
                    strokeWidth={1}
                    className="pointer-events-auto"
                  />

                  {/* Inner Rainbow Hue Arc (0° -> 360°) */}
                  <OrbitalArcSlider
                    svgRef={colorFanSvgRef}
                    cx={fanCx}
                    cy={fanCy}
                    radius={240}
                    startAngle={mirrorAngle(272)}
                    endAngle={mirrorAngle(182)}
                    valueT={hslState.h / 360}
                    segments={48}
                    colorAtT={(t) => `hsl(${Math.round(t * 360)}, 100%, 50%)`}
                    thumbColor={`hsl(${Math.round(hslState.h)}, 100%, 50%)`}
                    badgeText={`${Math.round(hslState.h)}°`}
                    badgeRadiusOffset={34}
                    onChangeT={(t) => emitHslChange({ ...hslState, h: t * 360 })}
                  />

                  {/* Outer Upper Saturation Arc (0% gray bottom -> 100% vivid top) */}
                  <OrbitalArcSlider
                    svgRef={colorFanSvgRef}
                    cx={fanCx}
                    cy={fanCy}
                    radius={310}
                    startAngle={mirrorAngle(232)}
                    endAngle={mirrorAngle(272)}
                    valueT={hslState.s / 100}
                    segments={20}
                    colorAtT={(t) => `hsl(${Math.round(hslState.h)}, ${Math.round(t * 100)}%, 48%)`}
                    thumbColor={`hsl(${Math.round(hslState.h)}, ${Math.round(hslState.s)}%, 48%)`}
                    badgeText={`${Math.round(hslState.s)}%`}
                    badgeRadiusOffset={38}
                    onChangeT={(t) => emitHslChange({ ...hslState, s: t * 100 })}
                  />

                  {/* Outer Lower Lightness Arc (0% black bottom -> 100% white top) */}
                  <OrbitalArcSlider
                    svgRef={colorFanSvgRef}
                    cx={fanCx}
                    cy={fanCy}
                    radius={310}
                    startAngle={mirrorAngle(182)}
                    endAngle={mirrorAngle(222)}
                    valueT={hslState.l / 100}
                    segments={24}
                    colorAtT={(t) =>
                      `hsl(${Math.round(hslState.h)}, ${Math.round(Math.max(hslState.s, 15))}%, ${Math.round(t * 100)}%)`
                    }
                    thumbColor={color}
                    badgeText={`${Math.round(hslState.l)}%`}
                    badgeRadiusOffset={38}
                    onChangeT={(t) => emitHslChange({ ...hslState, l: t * 100 })}
                  />
                </>
              )}

              {colorMode === 'rgb' && (
                <>
                  {/* Soft orbital scrim enclosing all RGB arcs and value badges */}
                  <path
                    d={wedgePath(fanCx, fanCy, rOut + 10, 364, fanBackingStart - 3, fanBackingEnd + 2)}
                    fill="rgba(20, 26, 24, 0.62)"
                    stroke="rgba(200, 180, 138, 0.14)"
                    strokeWidth={1}
                    className="pointer-events-auto"
                  />

                  {/* Blue Channel Arc (0 black -> 255 pure blue) */}
                  <OrbitalArcSlider
                    svgRef={colorFanSvgRef}
                    cx={fanCx}
                    cy={fanCy}
                    radius={268}
                    startAngle={mirrorAngle(248)}
                    endAngle={mirrorAngle(272)}
                    valueT={rgbState.b / 255}
                    segments={18}
                    colorAtT={(t) => `rgb(0, 0, ${Math.round(t * 255)})`}
                    thumbColor={`rgb(0, 0, ${Math.max(40, rgbState.b)})`}
                    badgeText={`${rgbState.b}`}
                    badgeRadiusOffset={38}
                    onChangeT={(t) => emitRgbChange({ ...rgbState, b: Math.round(t * 255) })}
                  />

                  {/* Green Channel Arc (0 black -> 255 pure green) */}
                  <OrbitalArcSlider
                    svgRef={colorFanSvgRef}
                    cx={fanCx}
                    cy={fanCy}
                    radius={268}
                    startAngle={mirrorAngle(215)}
                    endAngle={mirrorAngle(239)}
                    valueT={rgbState.g / 255}
                    segments={18}
                    colorAtT={(t) => `rgb(0, ${Math.round(t * 255)}, 0)`}
                    thumbColor={`rgb(0, ${Math.max(40, rgbState.g)}, 0)`}
                    badgeText={`${rgbState.g}`}
                    badgeRadiusOffset={38}
                    onChangeT={(t) => emitRgbChange({ ...rgbState, g: Math.round(t * 255) })}
                  />

                  {/* Red Channel Arc (0 black -> 255 pure red) */}
                  <OrbitalArcSlider
                    svgRef={colorFanSvgRef}
                    cx={fanCx}
                    cy={fanCy}
                    radius={268}
                    startAngle={mirrorAngle(182)}
                    endAngle={mirrorAngle(206)}
                    valueT={rgbState.r / 255}
                    segments={18}
                    colorAtT={(t) => `rgb(${Math.round(t * 255)}, 0, 0)`}
                    thumbColor={`rgb(${Math.max(40, rgbState.r)}, 0, 0)`}
                    badgeText={`${rgbState.r}`}
                    badgeRadiusOffset={38}
                    onChangeT={(t) => emitRgbChange({ ...rgbState, r: Math.round(t * 255) })}
                  />
                </>
              )}
            </motion.svg>

            {/* COPIC / HSL / RGB mode selector orbiting clearly inside the gap (NEVER behind the tool wheel!) */}
            {modeButtons.map((btn) => {
              const pt = polarToCartesian(fanCx, fanCy, modeButtonRadius, btn.angle);
              const active = colorMode === btn.id;
              return (
                <motion.button
                  key={btn.id}
                  type="button"
                  initial={{ opacity: 0, scale: 0.78 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.78 }}
                  transition={{ duration: 0.16, delay: 0.03 }}
                  style={{ left: pt.x, top: pt.y }}
                  onClick={() => setColorMode(btn.id)}
                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md text-[11px] font-sans font-semibold uppercase tracking-wide whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-th-accent text-th-accent-fg shadow-md'
                      : 'text-th-fg hover:text-th-accent bg-th-surface/92 border border-th-border'
                  }`}
                >
                  {btn.label}
                </motion.button>
              );
            })}

            {/* Subtle Eyedropper button along the inner arc when supported */}
            {supportsEyeDropper && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.78 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ duration: 0.16, delay: 0.05 }}
                style={{ left: eyedropperPt.x, top: eyedropperPt.y }}
                onClick={() => void handleEyeDropper()}
                title="Pick color from screen"
                aria-label="Pick color from screen"
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 p-1.5 rounded-md bg-th-surface/92 border border-th-border text-th-fg hover:text-th-accent transition-colors"
              >
                <Pipette className="w-3.5 h-3.5" />
              </motion.button>
            )}
          </div>
        )}
      </AnimatePresence>

      {/* FOCUSED SINGLE-SLIDER POPOVERS (Width / Smoothness / Opacity) OR FULL SETTINGS */}
      {activePopover && (
        <>
          <div className="fixed inset-0 z-40" onMouseDown={() => setActivePopover(null)} />
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute ${openPopoverAbove ? 'bottom-[232px]' : 'top-[232px]'} ${isOnLeftSide ? 'left-0' : 'right-0'} z-50 w-64 bg-th-surface/96 backdrop-blur-md border border-th-border rounded-2xl th-elevated th-card p-3.5 space-y-3 text-xs font-sans`}
          >
            {activePopover === 'width' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-th-muted">
                  <span className="font-display font-semibold text-th-fg">
                    {isEraserActive ? 'Eraser Size' : activeTool === 'laser' ? 'Laser Size' : 'Pen Width'}
                  </span>
                  {isEraserActive ? (
                    <EditablePxValue
                      value={eraserSize}
                      min={4}
                      max={100}
                      decimals={0}
                      onCommit={onChangeEraserSize}
                    />
                  ) : (
                    <EditablePxValue
                      value={size}
                      min={0.5}
                      max={activeTool === 'highlighter' ? 64 : 48}
                      decimals={1}
                      onCommit={onChangeSize}
                    />
                  )}
                </div>
                <WidthStrokePreview
                  isEraser={isEraserActive}
                  eraserMode={activeTool}
                  size={size}
                  eraserSize={eraserSize}
                  color={color}
                  opacity={opacity}
                  activeTool={activeTool}
                  penStrokeStyle={penStrokeStyle}
                  laserBlink={laserBlink}
                />
                {isEraserActive ? (
                  <input
                    type="range"
                    min={6}
                    max={64}
                    value={Math.min(64, Math.max(6, eraserSize))}
                    onChange={(e) => onChangeEraserSize(Number(e.target.value))}
                    className="w-full accent-th-accent"
                  />
                ) : (
                  <input
                    type="range"
                    min={0.5}
                    max={activeTool === 'highlighter' ? 48 : 32}
                    step={0.5}
                    value={Math.min(activeTool === 'highlighter' ? 48 : 32, Math.max(0.5, size))}
                    onChange={(e) => onChangeSize(Number(e.target.value))}
                    className="w-full accent-th-accent"
                  />
                )}
              </div>
            ) : activePopover === 'smoothness' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-th-muted">
                  <span className="font-display font-semibold text-th-fg">
                    Smoothness
                  </span>
                  <EditablePxValue
                    value={smoothness}
                    min={0}
                    max={100}
                    decimals={0}
                    unit="%"
                    onCommit={onChangeSmoothness}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={smoothness}
                  onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                  className="w-full accent-th-accent"
                />
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="text-th-muted">
                    {smoothness === 0
                      ? 'Raw Ink'
                      : smoothness >= 100
                        ? 'Straight Line'
                        : 'Stabilized'}
                  </span>
                  <div className="flex items-center gap-1">
                    {[0, 5, 50, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => onChangeSmoothness(v)}
                        className={`px-1.5 py-0.5 rounded font-sans tabular-nums font-medium transition-colors ${
                          smoothness === v
                            ? 'bg-th-accent text-th-accent-fg'
                            : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                        }`}
                      >
                        {v}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : activePopover === 'opacity' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-th-muted">
                  <span className="font-display font-semibold text-th-fg">
                    Opacity
                  </span>
                  <span className="font-sans tabular-nums font-semibold text-th-fg">
                    {Math.round(opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  value={opacity}
                  onChange={(e) => onChangeOpacity(Number(e.target.value))}
                  className="w-full accent-th-accent"
                />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-display font-semibold text-th-fg capitalize">
                    {activeTool.replace('-', ' ')} Settings
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    className="text-th-muted hover:text-th-fg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isEraserActive ? (
                  <>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-th-surface-2 border border-th-border">
                      <button
                        type="button"
                        onClick={() => onSelectTool('stroke-eraser')}
                        className={`py-1 rounded font-medium transition-colors ${
                          activeTool === 'stroke-eraser'
                            ? 'bg-th-accent text-th-accent-fg'
                            : 'text-th-fg-2 hover:bg-th-hover'
                        }`}
                      >
                        Whole Stroke
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectTool('partial-eraser')}
                        className={`py-1 rounded font-medium transition-colors ${
                          activeTool === 'partial-eraser'
                            ? 'bg-th-accent text-th-accent-fg'
                            : 'text-th-fg-2 hover:bg-th-hover'
                        }`}
                      >
                        Partial Ink
                      </button>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-th-muted">
                        <span>Eraser Size</span>
                        <EditablePxValue
                          value={eraserSize}
                          min={4}
                          max={100}
                          decimals={0}
                          onCommit={onChangeEraserSize}
                        />
                      </div>
                      <WidthStrokePreview
                        isEraser
                        eraserMode={activeTool}
                        size={size}
                        eraserSize={eraserSize}
                        color={color}
                        opacity={opacity}
                        activeTool={activeTool}
                      />
                      <input
                        type="range"
                        min={6}
                        max={64}
                        value={Math.min(64, Math.max(6, eraserSize))}
                        onChange={(e) => onChangeEraserSize(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                    </div>
                  </>
                ) : activeTool === 'laser' ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-th-muted">
                        <span>Beam Width</span>
                        <EditablePxValue
                          value={size}
                          min={1.5}
                          max={24}
                          decimals={1}
                          onCommit={onChangeSize}
                        />
                      </div>
                      <WidthStrokePreview
                        isEraser={false}
                        eraserMode={activeTool}
                        size={size}
                        eraserSize={eraserSize}
                        color={color}
                        opacity={1}
                        activeTool="laser"
                        laserBlink={laserBlink}
                      />
                      <input
                        type="range"
                        min={2}
                        max={16}
                        step={0.5}
                        value={Math.min(16, Math.max(2, size))}
                        onChange={(e) => onChangeSize(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                    </div>

                    <div className="space-y-2 pt-1 border-t border-th-border/70">
                      <div className="flex items-center justify-between text-th-muted">
                        <span>Screen Time</span>
                        <span className="font-sans tabular-nums font-semibold text-th-fg">
                          {(laserDurationMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={500}
                        max={5000}
                        step={100}
                        value={Math.min(5000, Math.max(500, laserDurationMs))}
                        onChange={(e) => onChangeLaserDurationMs(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                      <div className="grid grid-cols-4 gap-1">
                        {[800, 1500, 3000, 5000].map((ms) => {
                          const active = Math.abs(laserDurationMs - ms) < 100;
                          return (
                            <button
                              key={ms}
                              type="button"
                              onClick={() => onChangeLaserDurationMs(ms)}
                              className={`py-1 rounded-md text-[10px] font-sans tabular-nums font-semibold transition-colors ${
                                active
                                  ? 'bg-th-accent text-th-accent-fg'
                                  : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                              }`}
                            >
                              {(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)}s
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1 pt-1 border-t border-th-border/70">
                      <div className="flex items-center justify-between text-th-muted">
                        <span>Smoothness</span>
                        <EditablePxValue
                          value={smoothness}
                          min={0}
                          max={100}
                          decimals={0}
                          unit="%"
                          onCommit={onChangeSmoothness}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={smoothness}
                        onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-th-border/70">
                      <span className="font-medium text-th-fg">Blinking Laser</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={laserBlink}
                        onClick={() => onChangeLaserBlink(!laserBlink)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          laserBlink ? 'bg-th-accent' : 'bg-th-surface-2 border border-th-border'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-th-surface shadow transition-transform ${
                            laserBlink ? 'translate-x-4.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {activeTool === 'pen' && (
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          title="Solid"
                          aria-label="Solid"
                          onClick={() => {
                            onSelectTool('pen');
                            onChangePenStrokeStyle('solid');
                          }}
                          className={`flex items-center justify-center py-2 px-2 rounded-lg transition-colors ${
                            penStrokeStyle === 'solid'
                              ? 'bg-th-accent text-th-accent-fg'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                          }`}
                        >
                          <svg viewBox="0 0 32 10" className="w-8 h-2.5 shrink-0" aria-hidden="true">
                            <line x1="2" y1="5" x2="30" y2="5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          title="Dotted"
                          aria-label="Dotted"
                          onClick={() => {
                            onSelectTool('pen');
                            onChangePenStrokeStyle('dotted');
                          }}
                          className={`flex items-center justify-center py-2 px-2 rounded-lg transition-colors ${
                            penStrokeStyle === 'dotted'
                              ? 'bg-th-accent text-th-accent-fg'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                          }`}
                        >
                          <svg viewBox="0 0 32 10" className="w-8 h-2.5 shrink-0" aria-hidden="true">
                            <line x1="3" y1="5" x2="29" y2="5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 6" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          title="Dashed"
                          aria-label="Dashed"
                          onClick={() => {
                            onSelectTool('pen');
                            onChangePenStrokeStyle('dashed');
                          }}
                          className={`flex items-center justify-center py-2 px-2 rounded-lg transition-colors ${
                            penStrokeStyle === 'dashed'
                              ? 'bg-th-accent text-th-accent-fg'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                          }`}
                        >
                          <svg viewBox="0 0 32 10" className="w-8 h-2.5 shrink-0" aria-hidden="true">
                            <line x1="2" y1="5" x2="30" y2="5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="6 4.5" />
                          </svg>
                        </button>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-th-muted">
                        <span>Width</span>
                        <EditablePxValue
                          value={size}
                          min={0.5}
                          max={activeTool === 'highlighter' ? 64 : 48}
                          decimals={1}
                          onCommit={onChangeSize}
                        />
                      </div>
                      <WidthStrokePreview
                        isEraser={false}
                        eraserMode={activeTool}
                        size={size}
                        eraserSize={eraserSize}
                        color={color}
                        opacity={opacity}
                        activeTool={activeTool}
                        penStrokeStyle={penStrokeStyle}
                      />
                      <input
                        type="range"
                        min={0.5}
                        max={activeTool === 'highlighter' ? 48 : 32}
                        step={0.5}
                        value={Math.min(activeTool === 'highlighter' ? 48 : 32, Math.max(0.5, size))}
                        onChange={(e) => onChangeSize(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-th-muted">
                        <span>Opacity</span>
                        <span className="font-sans tabular-nums font-medium text-th-fg">{Math.round(opacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.02}
                        value={opacity}
                        onChange={(e) => onChangeOpacity(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-th-muted">
                        <span>Smoothness</span>
                        <EditablePxValue
                          value={smoothness}
                          min={0}
                          max={100}
                          decimals={0}
                          unit="%"
                          onCommit={onChangeSmoothness}
                        />
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={smoothness}
                        onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                        className="w-full accent-th-accent"
                      />
                    </div>

                    {activeTool === 'pencil' && (
                      <label className="flex items-center justify-between text-th-fg cursor-pointer">
                        <span>Graphite Grain</span>
                        <input
                          type="checkbox"
                          checked={pencilTextured}
                          onChange={(e) => onChangePencilTextured(e.target.checked)}
                          className="accent-th-accent"
                        />
                      </label>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </>
      )}

      {/* MAIN CONCEPTS-STYLE RADIAL TOOL WHEEL */}
      <div
        onPointerDown={handleWheelPointerDown}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        className={`relative z-40 touch-none transition-transform duration-150 ${
          isDraggingWheel ? 'scale-[1.04] cursor-grabbing' : ''
        }`}
        style={{ width: W, height: W }}
        title="Press and hold to move toolbar"
      >
        <svg viewBox={`0 0 ${W} ${W}`} className="w-full h-full drop-shadow-[0_12px_30px_rgba(0,0,0,0.42)]">
          {/* Outer themed wheel backing */}
          <circle
            cx={cx}
            cy={cy}
            r={rOut + 2}
            className={`fill-th-wheel-bg transition-colors ${
              isDraggingWheel ? 'stroke-th-accent' : 'stroke-th-wheel-stroke'
            }`}
            strokeWidth={isDraggingWheel ? 2 : 1.25}
          />

          {/* 8 Radial Tool Wedges */}
          {slots.map((slot, idx) => {
            const [sA, eA] = slotAngles[idx];
            const midA = (sA + eA) / 2;
            const iconRadius = slot.sizeLabel ? rIn + 17.5 : (rIn + rOut) / 2;
            const iconPt = polarToCartesian(cx, cy, iconRadius, midA);
            const isPenSlot = slot.id === 'slot-pen';
            const isLaserSlot = slot.id === 'slot-laser';
            const isActive =
              activeTool === slot.tool ||
              (slot.id === 'slot-eraser' && isEraserActive) ||
              (slot.tool === 'lasso' && activeTool === 'select');

            return (
              <g
                key={slot.id}
                className="cursor-pointer group"
                onClick={() => {
                  const targetTool = isPenSlot ? 'pen' : isLaserSlot ? 'laser' : slot.tool;
                  if (isActive) {
                    setActivePopover((v) => (v === 'all' ? null : 'all'));
                  } else {
                    onSelectTool(targetTool);
                    setActivePopover(null);
                  }
                }}
              >
                <path
                  d={wedgePath(cx, cy, rIn, rOut, sA, eA)}
                  className={
                    isActive
                      ? 'fill-th-wheel-active transition-colors'
                      : 'fill-th-wheel-wedge hover:fill-th-hover transition-colors'
                  }
                  stroke="var(--th-wheel-stroke)"
                  strokeWidth={0.9}
                />
                {slot.sizeLabel && (
                  <text
                    x={polarToCartesian(cx, cy, rOut - 9.5, midA).x}
                    y={polarToCartesian(cx, cy, rOut - 9.5, midA).y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="8.5"
                    fontWeight="600"
                    className={
                      isActive
                        ? 'fill-th-wheel-active-fg font-sans tabular-nums pointer-events-none'
                        : 'fill-th-muted font-sans tabular-nums pointer-events-none'
                    }
                  >
                    {isActive ? formatSlotWidth(displaySize) : slot.sizeLabel}
                  </text>
                )}
                <foreignObject
                  x={iconPt.x - 8.5}
                  y={iconPt.y - 8.5}
                  width={17}
                  height={17}
                  className="pointer-events-none overflow-visible"
                >
                  <div className="w-full h-full flex items-center justify-center relative">
                    {(() => {
                      const Icon =
                        slot.id === 'slot-eraser'
                          ? Eraser
                          : toolIconFor(slot.tool);
                      return (
                        <Icon
                          className={`w-4 h-4 ${
                            isActive
                              ? 'text-th-wheel-active-fg'
                              : 'text-th-fg-2'
                          }`}
                        />
                      );
                    })()}
                    {isPenSlot && activeTool === 'pen' && penStrokeStyle !== 'solid' && (
                      <span
                        className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-3.5 border-b-[1.5px] border-th-wheel-active-fg"
                        style={{
                          borderBottomStyle: penStrokeStyle === 'dotted' ? 'dotted' : 'dashed',
                        }}
                      />
                    )}
                  </div>
                </foreignObject>
                <title>
                  {isPenSlot
                    ? penStrokeStyle === 'dotted'
                      ? 'Dotted Pen'
                      : penStrokeStyle === 'dashed'
                        ? 'Dashed Pen'
                        : 'Pen (Solid / Dotted / Dashed)'
                    : slot.label}
                </title>
              </g>
            );
          })}

          {/* Right Rim: Undo Wedge */}
          <g
            className={canUndo ? 'cursor-pointer' : 'opacity-35'}
            onClick={() => canUndo && onUndo()}
          >
            <path
              d={wedgePath(cx, cy, rIn, rOut, undoArc[0], undoArc[1])}
              className="fill-th-surface-2 hover:fill-th-hover transition-colors"
              stroke="var(--th-wheel-stroke)"
              strokeWidth={0.9}
            />
            {(() => {
              const p = polarToCartesian(cx, cy, (rIn + rOut) / 2, (undoArc[0] + undoArc[1]) / 2);
              return (
                <foreignObject x={p.x - 8.5} y={p.y - 8.5} width={17} height={17} className="pointer-events-none">
                  <div className="w-full h-full flex items-center justify-center">
                    <Undo2 className="w-4 h-4 text-th-fg-2" />
                  </div>
                </foreignObject>
              );
            })()}
            <title>Undo (Ctrl+Z)</title>
          </g>

          {/* Right Rim: Redo Wedge */}
          <g
            className={canRedo ? 'cursor-pointer' : 'opacity-35'}
            onClick={() => canRedo && onRedo()}
          >
            <path
              d={wedgePath(cx, cy, rIn, rOut, redoArc[0], redoArc[1])}
              className="fill-th-surface-2 hover:fill-th-hover transition-colors"
              stroke="var(--th-wheel-stroke)"
              strokeWidth={0.9}
            />
            {(() => {
              const p = polarToCartesian(cx, cy, (rIn + rOut) / 2, (redoArc[0] + redoArc[1]) / 2);
              return (
                <foreignObject x={p.x - 8.5} y={p.y - 8.5} width={17} height={17} className="pointer-events-none">
                  <div className="w-full h-full flex items-center justify-center">
                    <Redo2 className="w-4 h-4 text-th-fg-2" />
                  </div>
                </foreignObject>
              );
            })()}
            <title>Redo (Ctrl+Shift+Z)</title>
          </g>

          {/* Inner Hub Background Circle */}
          <circle
            cx={cx}
            cy={cy}
            r={rIn - 1}
            className="fill-th-wheel-hub stroke-th-wheel-stroke"
            strokeWidth={1.1}
          />
        </svg>

        {/* Inner Hub Interactive Controls (Width top, Color center, Smoothness bottom-left, Opacity bottom-right) */}
        <button
          type="button"
          onClick={() => {
            setColorFanOpen(false);
            setActivePopover((v) => (v === 'width' ? null : 'width'));
          }}
          title="Adjust pen width"
          className={`absolute top-[60px] left-1/2 -translate-x-1/2 px-2 py-0.5 rounded text-[11px] font-sans tabular-nums font-semibold leading-none transition-colors whitespace-nowrap ${
            activePopover === 'width'
              ? 'bg-th-accent/18 text-th-accent'
              : 'text-th-fg hover:bg-th-hover/60'
          }`}
        >
          {displaySize.toFixed(1)}
        </button>

        {/* Center Color Circle Button -> Blooms Radial COPIC/HSL/RGB Color Fan */}
        <button
          type="button"
          onClick={() => {
            setActivePopover(null);
            setColorFanOpen((v) => !v);
          }}
          title="Open color palette (COPIC, HSL, RGB)"
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full border-2 transition-transform hover:scale-110 shadow-md ${
            colorFanOpen ? 'border-th-accent scale-110' : 'border-th-border-strong'
          }`}
          style={{ backgroundColor: color }}
        />

        {/* Bottom-left of Hub: Smoothness % */}
        <button
          type="button"
          onClick={() => {
            setColorFanOpen(false);
            setActivePopover((v) => (v === 'smoothness' ? null : 'smoothness'));
          }}
          title="Adjust smoothness (0% raw — 100% straight line)"
          className={`absolute top-[134px] left-[64px] w-[42px] py-0.5 rounded text-center text-[10px] font-sans tabular-nums font-semibold leading-none transition-colors whitespace-nowrap ${
            activePopover === 'smoothness'
              ? 'bg-th-accent/18 text-th-accent'
              : 'text-th-fg-2 hover:text-th-accent hover:bg-th-hover/60'
          }`}
        >
          {smoothness}%
        </button>

        {/* Bottom-right of Hub: Opacity % */}
        <button
          type="button"
          onClick={() => {
            setColorFanOpen(false);
            setActivePopover((v) => (v === 'opacity' ? null : 'opacity'));
          }}
          title="Adjust opacity"
          className={`absolute top-[134px] right-[64px] w-[42px] py-0.5 rounded text-center text-[10px] font-sans tabular-nums font-semibold leading-none transition-colors whitespace-nowrap ${
            activePopover === 'opacity'
              ? 'bg-th-accent/18 text-th-accent'
              : 'text-th-fg-2 hover:text-th-accent hover:bg-th-hover/60'
          }`}
        >
          {Math.round(opacity * 100)}%
        </button>
      </div>
    </div>
  );
});
