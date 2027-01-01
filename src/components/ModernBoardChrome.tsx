import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Brush,
  Check,
  ChevronUp,
  Coffee,
  Copy,
  Download,
  Eraser,
  Grid3X3,
  GripVertical,
  Highlighter,
  Image as ImageIcon,
  Keyboard,
  Lasso,
  Lock,
  Magnet,
  Maximize2,
  PenTool,
  Pencil,
  Pipette,
  Redo2,
  RefreshCw,
  Scissors,
  Settings,
  Shapes,
  Sliders,
  Sparkles,
  Star,
  Type,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  CanvasToolType,
  PageMeta,
  PenStrokeStyle,
  PolygonConfig,
  ShapeFillPattern,
  ShapeType,
  ThemeMode,
} from '../types';
import { getThemeDefinition, isDarkTheme } from '../lib/themes';
import { PAPER_STYLE_OPTIONS, PaperPatternPreviewSvg } from './PaperPatternPreview';

const UPI_ID = 'skaman726@axl';
const COFFEE_QR_SRC = '/assets/aistudio/image_1bcd846e.png';
const ZOOM_PRESETS = [0.15, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5];

const TOP_BAR_PAPER_STYLES = (['blank', 'ruled', 'grid', 'dot'] as const).map(
  (id) => PAPER_STYLE_OPTIONS.find((opt) => opt.id === id)!
);

const MANUAL_SHAPES: Array<{ id: ShapeType; label: string }> = [
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'flowchart-process', label: 'Rounded Rectangle' },
  { id: 'circle', label: 'Circle' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'flowchart-io', label: 'Parallelogram' },
  { id: 'polygon', label: 'N-gon (Custom Polygon)' },
];

const QUICK_NGON_SIDES = [5, 6, 7, 8, 10, 12];

const CUSTOM_SLOTS_STORAGE_KEY = 'wboard_custom_slots_v1';
const DOCK_POS_STORAGE_KEY = 'wboard_dock_pos_v1';

// First 5 circles are PERMANENT (Black, White + 3 most-used drawing colors).
// None can be overwritten; selecting one lets the user adjust brightness of the active color.
const PERMANENT_SWATCHES = [
  '#141414',
  '#FFFFFF',
  '#38BDF8',
  '#EF4444',
  '#EAB308',
] as const;

// Last 3 circles are the ONLY user-customizable slots (slot 0 is the default target for HEX/RGB edits).
const DEFAULT_CUSTOM_SLOTS: [string, string, string] = [
  '#16A34A',
  '#FF9E00',
  '#7C3AED',
];

function loadCustomSlots(): [string, string, string] {
  try {
    const raw = localStorage.getItem(CUSTOM_SLOTS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_CUSTOM_SLOTS] as [string, string, string];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 3) {
      return [
        typeof parsed[0] === 'string' && parsed[0].startsWith('#') ? parsed[0].toUpperCase() : DEFAULT_CUSTOM_SLOTS[0],
        typeof parsed[1] === 'string' && parsed[1].startsWith('#') ? parsed[1].toUpperCase() : DEFAULT_CUSTOM_SLOTS[1],
        typeof parsed[2] === 'string' && parsed[2].startsWith('#') ? parsed[2].toUpperCase() : DEFAULT_CUSTOM_SLOTS[2],
      ];
    }
    return [...DEFAULT_CUSTOM_SLOTS] as [string, string, string];
  } catch {
    return [...DEFAULT_CUSTOM_SLOTS] as [string, string, string];
  }
}

function saveCustomSlots(slots: [string, string, string]) {
  try {
    localStorage.setItem(CUSTOM_SLOTS_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // ignore storage errors
  }
}

function loadDockOffset(): { x: number; y: number } {
  try {
    const raw = localStorage.getItem(DOCK_POS_STORAGE_KEY);
    if (!raw) return { x: 0, y: 0 };
    const parsed = JSON.parse(raw);
    if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
    return { x: 0, y: 0 };
  } catch {
    return { x: 0, y: 0 };
  }
}

function saveDockOffset(offset: { x: number; y: number }) {
  try {
    localStorage.setItem(DOCK_POS_STORAGE_KEY, JSON.stringify(offset));
  } catch {
    // ignore storage errors
  }
}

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
  if (!Number.isFinite(n)) return { r: 20, g: 20, b: 20 };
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

function getPolygonName(sides: number): string {
  const names: Record<number, string> = {
    3: 'Triangle',
    4: 'Quadrilateral',
    5: 'Pentagon',
    6: 'Hexagon',
    7: 'Heptagon',
    8: 'Octagon',
    9: 'Nonagon',
    10: 'Decagon',
    11: 'Hendecagon',
    12: 'Dodecagon',
  };
  return names[sides] ?? `${sides}-gon`;
}

function buildNgonSvgPoints(sides: number, cx: number, cy: number, r: number, angleDeg = 0): string {
  const n = Math.max(3, Math.min(24, Math.round(sides)));
  const offsetRad = (angleDeg * Math.PI) / 180 - Math.PI / 2;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + offsetRad;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
}

const ShapePreviewSvg: React.FC<{
  shape: ShapeType;
  polygonSides?: number;
  polygonAngleDeg?: number;
  fillPattern?: ShapeFillPattern;
}> = ({ shape, polygonSides = 6, polygonAngleDeg = 0, fillPattern = 'solid' }) => {
  const isClosed = shape !== 'line' && shape !== 'arrow';
  const showHatch = isClosed && (fillPattern === 'hatch' || fillPattern === 'cross-hatch');
  const patternId = `dock-shape-hatch-${shape}-${fillPattern}`;
  const common = {
    fill: showHatch ? `url(#${patternId})` : 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <svg viewBox="0 0 28 28" className="w-6 h-6" aria-hidden="true">
      {showHatch && (
        <defs>
          <pattern
            id={patternId}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="5" stroke="#EF4444" strokeWidth="0.8" strokeOpacity="0.55" />
            {fillPattern === 'cross-hatch' && (
              <line x1="0" y1="0" x2="5" y2="0" stroke="#EF4444" strokeWidth="0.8" strokeOpacity="0.5" />
            )}
          </pattern>
        </defs>
      )}
      {shape === 'line' && <line x1="5" y1="23" x2="23" y2="5" {...common} fill="none" />}
      {shape === 'arrow' && (
        <>
          <line x1="5" y1="23" x2="22" y2="6" {...common} fill="none" />
          <polyline points="14,6 22,6 22,14" {...common} fill="none" />
        </>
      )}
      {shape === 'rectangle' && <rect x="4" y="6.5" width="20" height="15" {...common} />}
      {shape === 'flowchart-process' && <rect x="4" y="6.5" width="20" height="15" rx="4.5" {...common} />}
      {shape === 'circle' && <circle cx="14" cy="14" r="9.2" {...common} />}
      {shape === 'triangle' && <polygon points="14,4.5 24,22.5 4,22.5" {...common} />}
      {(shape === 'diamond' || shape === 'flowchart-decision') && (
        <polygon points="14,4 24,14 14,24 4,14" {...common} />
      )}
      {shape === 'flowchart-io' && <polygon points="8.5,6.5 24.5,6.5 19.5,21.5 3.5,21.5" {...common} />}
      {shape === 'polygon' && (
        <polygon points={buildNgonSvgPoints(polygonSides, 14, 14, 9.6, polygonAngleDeg)} {...common} />
      )}
    </svg>
  );
};

const EditablePxValue: React.FC<{
  value: number;
  min: number;
  max: number;
  decimals?: number;
  onCommit: (next: number) => void;
}> = ({ value, min, max, decimals = 1, onCommit }) => {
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
          aria-label="Enter exact pixel width"
        />
        <span className="font-sans text-[10px] text-th-muted">px</span>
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
      title="Click to type exact px width"
      className="px-1.5 py-0.5 -mr-1 rounded font-sans tabular-nums font-semibold text-th-fg hover:bg-th-accent/15 hover:text-th-accent border border-transparent hover:border-th-accent/40 transition-colors cursor-text"
    >
      {decimals > 0 ? value.toFixed(decimals) : Math.round(value)} px
    </button>
  );
};

const EditablePercentValue: React.FC<{
  value: number;
  min?: number;
  max?: number;
  onCommit: (next: number) => void;
}> = ({ value, min = 0, max = 100, onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const commit = () => {
    const parsed = Number(draft);
    if (draft.trim() !== '' && Number.isFinite(parsed)) {
      onCommit(Math.max(min, Math.min(max, Math.round(parsed))));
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
          step={1}
          value={draft}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="w-12 px-1.5 py-0.5 text-right rounded bg-th-surface-2 border border-th-accent font-sans tabular-nums text-[11px] font-semibold text-th-fg outline-none"
          aria-label="Enter exact smoothness percentage"
        />
        <span className="font-sans text-[10px] text-th-muted">%</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(String(Math.round(value)));
        setEditing(true);
      }}
      title="Click to type exact smoothness %"
      className="px-1.5 py-0.5 -mr-1 rounded font-sans tabular-nums font-semibold text-th-fg hover:bg-th-accent/15 hover:text-th-accent border border-transparent hover:border-th-accent/40 transition-colors cursor-text"
    >
      {Math.round(value)}%
    </button>
  );
};

const StrokeLivePreview: React.FC<{
  isEraser: boolean;
  eraserMode: CanvasToolType;
  size: number;
  eraserSize: number;
  color: string;
  opacity: number;
  activeTool: CanvasToolType;
  penStrokeStyle: PenStrokeStyle;
  laserBlink: boolean;
}> = ({
  isEraser,
  eraserMode,
  size,
  eraserSize,
  color,
  opacity,
  activeTool,
  penStrokeStyle,
  laserBlink,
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
      <div className="h-14 w-full rounded-xl bg-th-surface-2 border border-th-border flex items-center justify-center overflow-hidden">
        <div
          className="rounded-full transition-all duration-100"
          style={{
            width: visualRadius * 2,
            height: visualRadius * 2,
            border: `1.5px solid ${accent}`,
            backgroundColor:
              eraserMode === 'partial-eraser' ? 'rgba(200,180,138,0.18)' : 'rgba(224,122,95,0.18)',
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
      className={`h-14 w-full rounded-xl border flex items-center justify-center overflow-hidden ${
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

/**
 * Interactive 2D Fixed HSL Color Spectrum Palette Card:
 * - Fixed vivid 2D HSL spectrum canvas (X = Hue 0..360, Y = Saturation 96..8 at constant L=50)
 *   so selecting dark, light, or pastel colors NEVER washes out or darkens the spectrum.
 * - Bottom row: 5 PERMANENT swatches (Black, White, Blue, Red, Yellow — brightness adjustable for active color)
 *   + subtle divider + 3 permanent user-customizable slots (slot 1 is the default target for HEX/RGB inputs).
 * - Horizontal lightness slider beneath the swatches + Hex / RGB code editors.
 */
const ColorPalettePopupCard: React.FC<{
  color: string;
  onChangeColor: (hex: string) => void;
  onToggleFavoriteColor: (hex: string) => void;
  favoriteColors: string[];
}> = ({ color, favoriteColors, onChangeColor, onToggleFavoriteColor }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  const [hsl, setHsl] = useState(() => {
    const { r, g, b } = hexToRgb(color);
    return rgbToHsl(r, g, b);
  });
  const lastEmittedRef = useRef(color.toUpperCase());
  const [hexDraft, setHexDraft] = useState(color.toUpperCase());
  const [rgbDraft, setRgbDraft] = useState(() => {
    const { r, g, b } = hexToRgb(color);
    return `${r}, ${g}, ${b}`;
  });
  const [editingField, setEditingField] = useState<'none' | 'hex' | 'rgb'>('none');
  const [customSlots, setCustomSlots] = useState<[string, string, string]>(() => loadCustomSlots());
  const [editingSlotIdx, setEditingSlotIdx] = useState<0 | 1 | 2 | null>(null);

  useEffect(() => {
    const upper = color.toUpperCase();
    const { r, g, b } = hexToRgb(upper);
    if (editingField !== 'hex') setHexDraft(upper);
    if (editingField !== 'rgb') setRgbDraft(`${r}, ${g}, ${b}`);
    if (upper === lastEmittedRef.current) return;
    lastEmittedRef.current = upper;
    const nextHsl = rgbToHsl(r, g, b);
    setHsl((prev) => ({
      h: nextHsl.s < 1 ? prev.h : nextHsl.h,
      s: nextHsl.s,
      l: nextHsl.l,
    }));
  }, [color, editingField]);

  // Draw the 2D HSL spectrum ONCE at fixed L=50 so selecting black/white/pastel never shifts the palette
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const fixedL = 50;

    for (let y = 0; y < h; y++) {
      const ty = y / Math.max(1, h - 1);
      const sat = clamp(96 - ty * 88, 8, 96);
      for (let x = 0; x < w; x++) {
        const tx = x / Math.max(1, w - 1);
        const hue = tx * 360;
        const { r, g, b } = hslToRgb(hue, sat, fixedL);
        const idx = (y * w + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, []);

  const updateCustomSlot = (slotIdx: 0 | 1 | 2, hex: string) => {
    const up = hex.toUpperCase();
    setCustomSlots((prev) => {
      const next: [string, string, string] = [...prev] as [string, string, string];
      next[slotIdx] = up;
      saveCustomSlots(next);
      return next;
    });
  };

  const applySelectedHex = (hex: string, targetSlotOverride?: 0 | 1 | 2 | null) => {
    const up = hex.toUpperCase();
    lastEmittedRef.current = up;
    onChangeColor(up);
    const slotToUpdate =
      targetSlotOverride !== undefined ? targetSlotOverride : editingSlotIdx;
    if (slotToUpdate !== null) {
      updateCustomSlot(slotToUpdate, up);
    }
  };

  const emitHsl = (next: { h: number; s: number; l: number }) => {
    setHsl(next);
    const hex = hslToHex(next.h, next.s, next.l);
    applySelectedHex(hex);
  };

  const pickFromCanvas = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const tx = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const ty = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const nextH = tx * 360;
    const nextS = clamp(96 - ty * 88, 8, 96);
    // If previous color was extreme black/white, jump to vivid mid lightness so clicks match the spectrum
    const nextL = hsl.l < 14 || hsl.l > 88 ? 50 : hsl.l;
    emitHsl({ h: nextH, s: nextS, l: nextL });
  };

  const isFav = favoriteColors.some((c) => c.toUpperCase() === color.toUpperCase());
  const supportsEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  const handleEyeDropper = async () => {
    const win = window as Window & {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    };
    if (!win.EyeDropper) return;
    try {
      const res = await new win.EyeDropper().open();
      if (res?.sRGBHex) {
        const up = res.sRGBHex.toUpperCase();
        const { r, g, b } = hexToRgb(up);
        setHsl(rgbToHsl(r, g, b));
        applySelectedHex(up, editingSlotIdx ?? 0);
      }
    } catch {
      // cancelled
    }
  };

  const commitHex = () => {
    setEditingField('none');
    const clean = hexDraft.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean) || /^[0-9a-fA-F]{3}$/.test(clean)) {
      const full =
        clean.length === 3
          ? clean
              .split('')
              .map((c) => c + c)
              .join('')
          : clean;
      const up = `#${full.toUpperCase()}`;
      const { r, g, b } = hexToRgb(up);
      setHsl(rgbToHsl(r, g, b));
      // HEX edits always update the selected custom slot, or default to the FIRST of the last 3 slots (index 0)
      applySelectedHex(up, editingSlotIdx ?? 0);
    } else {
      setHexDraft(color.toUpperCase());
    }
  };

  const commitRgb = () => {
    setEditingField('none');
    const parts = rgbDraft
      .split(/[\s,]+/)
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n));
    if (parts.length >= 3) {
      const up = rgbToHex(parts[0], parts[1], parts[2]);
      const { r, g, b } = hexToRgb(up);
      setHsl(rgbToHsl(r, g, b));
      // RGB edits always update the selected custom slot, or default to the FIRST of the last 3 slots (index 0)
      applySelectedHex(up, editingSlotIdx ?? 0);
    } else {
      const { r, g, b } = hexToRgb(color);
      setRgbDraft(`${r}, ${g}, ${b}`);
    }
  };

  const reticleX = clamp((hsl.h / 360) * 100, 2, 98);
  const reticleY = clamp(((96 - hsl.s) / 88) * 100, 4, 96);

  return (
    <div className="w-[280px] p-3 rounded-2xl th-dock-popup space-y-3 select-none">
      {/* Fixed 2D HSL Spectrum Canvas */}
      <div className="relative w-full h-[142px] rounded-xl overflow-hidden border border-th-border/80 cursor-crosshair">
        <canvas
          ref={canvasRef}
          width={256}
          height={142}
          className="w-full h-full block"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            draggingRef.current = true;
            pickFromCanvas(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            e.stopPropagation();
            pickFromCanvas(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (!draggingRef.current) return;
            e.stopPropagation();
            draggingRef.current = false;
            pickFromCanvas(e.clientX, e.clientY);
          }}
          onPointerCancel={() => {
            draggingRef.current = false;
          }}
        />
        {/* Reticle indicator */}
        <span
          className="pointer-events-none absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.65)]"
          style={{
            left: `${reticleX}%`,
            top: `${reticleY}%`,
            backgroundColor: color,
          }}
        />
        {/* Subtle floating action icons (Favorite & Eyedropper) */}
        <div className="absolute top-2 right-2 flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavoriteColor(color);
            }}
            title={isFav ? 'Remove from favorites' : 'Save color to favorites'}
            className="w-6 h-6 rounded-md bg-black/45 hover:bg-black/65 text-white flex items-center justify-center backdrop-blur-[2px] transition-colors"
          >
            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>
          {supportsEyeDropper && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleEyeDropper();
              }}
              title="Pick color from screen"
              className="w-6 h-6 rounded-md bg-black/45 hover:bg-black/65 text-white flex items-center justify-center backdrop-blur-[2px] transition-colors"
            >
              <Pipette className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Swatch Row: 5 Permanent Colors + 3 Custom User Slots */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {PERMANENT_SWATCHES.map((hex) => {
            const active = editingSlotIdx === null && hex.toUpperCase() === color.toUpperCase();
            return (
              <button
                key={`perm-${hex}`}
                type="button"
                onClick={() => {
                  setEditingSlotIdx(null);
                  const { r, g, b } = hexToRgb(hex);
                  setHsl(rgbToHsl(r, g, b));
                  lastEmittedRef.current = hex.toUpperCase();
                  onChangeColor(hex);
                }}
                title={`${hex} (permanent — adjust brightness with slider)`}
                aria-label={`Permanent color ${hex}`}
                className={`w-6 h-6 rounded-full border transition-transform hover:scale-110 shrink-0 ${
                  active
                    ? 'ring-2 ring-th-accent ring-offset-2 ring-offset-th-surface border-th-border-strong scale-105'
                    : 'border-th-border-strong/80'
                }`}
                style={{ backgroundColor: hex }}
              />
            );
          })}
        </div>

        <span className="w-px h-5 bg-th-border shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-1.5">
          {customSlots.map((hex, idx) => {
            const slotIdx = idx as 0 | 1 | 2;
            const isEditingSlot = editingSlotIdx === slotIdx;
            const active = isEditingSlot || (editingSlotIdx === null && hex.toUpperCase() === color.toUpperCase());
            return (
              <button
                key={`slot-${slotIdx}`}
                type="button"
                onClick={() => {
                  if (isEditingSlot) {
                    setEditingSlotIdx(null);
                    return;
                  }
                  setEditingSlotIdx(slotIdx);
                  const { r, g, b } = hexToRgb(hex);
                  setHsl(rgbToHsl(r, g, b));
                  lastEmittedRef.current = hex.toUpperCase();
                  onChangeColor(hex);
                }}
                title={
                  slotIdx === 0
                    ? `Custom slot 1 (default for HEX/RGB): ${hex} — click to edit`
                    : `Custom slot ${slotIdx + 1}: ${hex} — click to edit`
                }
                aria-label={`Custom color slot ${slotIdx + 1}`}
                aria-pressed={isEditingSlot}
                className={`relative w-6 h-6 rounded-full border transition-transform hover:scale-110 shrink-0 ${
                  isEditingSlot
                    ? 'ring-2 ring-th-fg ring-offset-2 ring-offset-th-surface border-th-border-strong scale-110'
                    : active
                    ? 'ring-2 ring-th-accent ring-offset-2 ring-offset-th-surface border-th-border-strong scale-105'
                    : 'border-dashed border-th-border-strong'
                }`}
                style={{ backgroundColor: hex }}
              />
            );
          })}
        </div>
      </div>

      {/* Inline Custom Slot Save Indicator */}
      {editingSlotIdx !== null && (
        <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-th-surface-2 border border-th-border text-[10px] font-medium text-th-fg">
          <span>Editing custom slot {editingSlotIdx + 1}</span>
          <button
            type="button"
            onClick={() => setEditingSlotIdx(null)}
            className="px-1.5 py-0.5 rounded bg-th-accent text-th-accent-fg font-semibold hover:bg-th-accent-hover transition-colors"
          >
            Done
          </button>
        </div>
      )}

      {/* Horizontal Lightness / Tone Slider */}
      <div className="px-0.5 flex items-center">
        <input
          type="range"
          min={4}
          max={96}
          step={1}
          value={Math.round(hsl.l)}
          onChange={(e) => emitHsl({ ...hsl, l: Number(e.target.value) })}
          aria-label="Color brightness"
          className="w-full h-1.5 rounded-full cursor-pointer accent-th-fg"
          style={{
            background: `linear-gradient(to right, #0A0A0A, ${hslToHex(hsl.h, Math.max(hsl.s, 50), 50)}, #FFFFFF)`,
          }}
        />
      </div>

      {/* Hex Code & RGB Code Side-by-Side Inputs */}
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <div className="rounded-lg bg-th-surface-2 border border-th-border px-2 py-1.5 flex flex-col gap-0.5">
          <span className="text-[9px] uppercase tracking-wider text-th-muted font-medium">Hex Code</span>
          <input
            type="text"
            value={hexDraft}
            onFocus={() => setEditingField('hex')}
            onChange={(e) => setHexDraft(e.target.value)}
            onBlur={commitHex}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitHex();
              if (e.key === 'Escape') {
                setHexDraft(color.toUpperCase());
                setEditingField('none');
              }
            }}
            aria-label="Hex color code"
            className="w-full bg-transparent text-[11px] font-semibold font-mono tabular-nums text-th-fg outline-none uppercase"
          />
        </div>
        <div className="rounded-lg bg-th-surface-2 border border-th-border px-2 py-1.5 flex flex-col gap-0.5">
          <span className="text-[9px] uppercase tracking-wider text-th-muted font-medium">RGB Code</span>
          <input
            type="text"
            value={rgbDraft}
            onFocus={() => setEditingField('rgb')}
            onChange={(e) => setRgbDraft(e.target.value)}
            onBlur={commitRgb}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commitRgb();
              if (e.key === 'Escape') {
                const { r, g, b } = hexToRgb(color);
                setRgbDraft(`${r}, ${g}, ${b}`);
                setEditingField('none');
              }
            }}
            aria-label="RGB color code"
            className="w-full bg-transparent text-[11px] font-semibold font-mono tabular-nums text-th-fg outline-none"
          />
        </div>
      </div>
    </div>
  );
};

export interface ModernBoardChromeProps {
  activePage: PageMeta | null;
  activeTool: CanvasToolType;
  penStrokeStyle: PenStrokeStyle;
  color: string;
  size: number;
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
  zoom: number;
  zoomLocked: boolean;
  theme: ThemeMode;
  manualShapeType: ShapeType;
  polygonConfig: PolygonConfig;
  shapeFillPattern: ShapeFillPattern;
  snapToGrid: boolean;
  hasUpdateAvailable?: boolean;
  updateVersionLabel?: string;
  onTogglePagesDrawer: () => void;
  onSelectTool: (tool: CanvasToolType) => void;
  onChangePenStrokeStyle: (style: PenStrokeStyle) => void;
  onChangeColor: (hex: string) => void;
  onChangeSize: (val: number) => void;
  onChangeOpacity: (val: number) => void;
  onChangeSmoothness: (val: number) => void;
  onChangeLaserDurationMs: (ms: number) => void;
  onChangeLaserBlink: (blink: boolean) => void;
  onChangePencilTextured: (val: boolean) => void;
  onChangeEraserSize: (val: number) => void;
  onToggleFavoriteColor: (hex: string) => void;
  onUpdatePaper: (patch: Partial<Pick<PageMeta, 'paperStyle' | 'backgroundColor'>>) => void;
  onToggleSnapToGrid: () => void;
  onSelectManualShape: (shape: ShapeType) => void;
  onUpdatePolygonConfig: (next: PolygonConfig) => void;
  onChangeShapeFillPattern: (pattern: ShapeFillPattern) => void;
  onTriggerImageUpload: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelectZoom: (scale: number) => void;
  onZoomReset: () => void;
  onToggleZoomLock: () => void;
  onFitToContent: () => void;
  onOpenExport: () => void;
  onOpenDrawingSettings: () => void;
  onOpenShortcuts: () => void;
  onToggleFullscreen: () => void;
  onOpenUpdates: () => void;
}

type DockPopupType =
  | null
  | 'color'
  | 'pen'
  | 'pencil'
  | 'laser'
  | 'brush'
  | 'highlighter'
  | 'eraser'
  | 'shape'
  | 'paper'
  | 'zoom'
  | 'settings';

export const ModernBoardChrome: React.FC<ModernBoardChromeProps> = React.memo(({
  activePage,
  activeTool,
  penStrokeStyle,
  color,
  size,
  opacity,
  smoothness,
  pencilTextured,
  eraserSize,
  laserDurationMs,
  laserBlink,
  preferredEraserTool,
  canUndo,
  canRedo,
  recentColors,
  favoriteColors,
  zoom,
  zoomLocked,
  theme,
  manualShapeType,
  polygonConfig,
  shapeFillPattern,
  snapToGrid,
  hasUpdateAvailable = false,
  updateVersionLabel,
  onTogglePagesDrawer,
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
  onToggleFavoriteColor,
  onUpdatePaper,
  onToggleSnapToGrid,
  onSelectManualShape,
  onUpdatePolygonConfig,
  onChangeShapeFillPattern,
  onTriggerImageUpload,
  onUndo,
  onRedo,
  onSelectZoom,
  onZoomReset,
  onToggleZoomLock,
  onFitToContent,
  onOpenExport,
  onOpenDrawingSettings,
  onOpenShortcuts,
  onToggleFullscreen,
  onOpenUpdates,
}) => {
  const [activePopup, setActivePopup] = useState<DockPopupType>(null);
  const [coffeeModalOpen, setCoffeeModalOpen] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const [sidesDraft, setSidesDraft] = useState(String(polygonConfig.sides));
  const [dockOffset, setDockOffset] = useState<{ x: number; y: number }>(() => loadDockOffset());
  const dockBarRef = useRef<HTMLDivElement | null>(null);
  const dockDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  useEffect(() => {
    setSidesDraft(String(polygonConfig.sides));
  }, [polygonConfig.sides]);

  useEffect(() => {
    const clampOnResize = () => {
      const bar = dockBarRef.current;
      const barW = bar?.offsetWidth || 520;
      const baseLeft = window.innerWidth >= 640 ? 56 : 20;
      const minX = -baseLeft + 8;
      const maxX = Math.max(minX, window.innerWidth - baseLeft - barW - 8);
      const minY = -(window.innerHeight - 110);
      const maxY = 8;
      setDockOffset((prev) => {
        const nx = clamp(prev.x, minX, maxX);
        const ny = clamp(prev.y, minY, maxY);
        if (nx === prev.x && ny === prev.y) return prev;
        saveDockOffset({ x: nx, y: ny });
        return { x: nx, y: ny };
      });
    };
    window.addEventListener('resize', clampOnResize);
    return () => window.removeEventListener('resize', clampOnResize);
  }, []);

  const handleDockDragStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const bar = dockBarRef.current;
    const barW = bar?.offsetWidth || 520;
    const baseLeft = window.innerWidth >= 640 ? 56 : 20;
    const minX = -baseLeft + 8;
    const maxX = Math.max(minX, window.innerWidth - baseLeft - barW - 8);
    const minY = -(window.innerHeight - 110);
    const maxY = 8;
    dockDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: dockOffset.x,
      origY: dockOffset.y,
      minX,
      maxX,
      minY,
      maxY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDockDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dockDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const nx = clamp(drag.origX + (e.clientX - drag.startX), drag.minX, drag.maxX);
    const ny = clamp(drag.origY + (e.clientY - drag.startY), drag.minY, drag.maxY);
    setDockOffset({ x: nx, y: ny });
  };

  const handleDockDragEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dockDragRef.current) return;
    e.stopPropagation();
    dockDragRef.current = null;
    setDockOffset((latest) => {
      saveDockOffset(latest);
      return latest;
    });
  };

  const handleResetDockOffset = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const zero = { x: 0, y: 0 };
    setDockOffset(zero);
    saveDockOffset(zero);
  };

  const themeDef = getThemeDefinition(theme);
  const darkTheme = isDarkTheme(theme);
  const paperBgSwatches = themeDef.canvasSwatches;

  const isEraserActive = activeTool === 'stroke-eraser' || activeTool === 'partial-eraser';

  const handleCopyUpi = () => {
    const markCopied = () => {
      setUpiCopied(true);
      window.setTimeout(() => setUpiCopied(false), 2000);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(UPI_ID).then(markCopied).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = UPI_ID;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        markCopied();
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = UPI_ID;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      markCopied();
    }
  };

  const setPolygonSides = (n: number) => {
    const clamped = Math.max(3, Math.min(24, Math.round(n)));
    setSidesDraft(String(clamped));
    onUpdatePolygonConfig({ ...polygonConfig, sides: clamped });
  };

  const handleDockToolClick = (tool: CanvasToolType, popupId: DockPopupType) => {
    const isSameGroup =
      popupId === 'eraser'
        ? isEraserActive
        : activeTool === tool;
    if (!isSameGroup) {
      onSelectTool(tool);
      setActivePopup(null);
      return;
    }
    if (popupId) {
      setActivePopup((prev) => (prev === popupId ? null : popupId));
    } else {
      setActivePopup(null);
    }
  };

  const dockBtnClass = (active: boolean) =>
    `relative h-9 w-9 rounded-lg flex items-center justify-center transition-all duration-150 shrink-0 ${
      active
        ? 'bg-[var(--th-dock-active-bg)] text-[var(--th-dock-active-fg)] shadow-xs scale-[1.03]'
        : 'text-[var(--th-dock-fg)] hover:bg-[var(--th-dock-hover)]'
    }`;

  const isLeftPopup =
    activePopup !== null && activePopup !== 'zoom' && activePopup !== 'settings';

  return (
    <>
      {/* Transparent click-away backdrop when any bottom-bar popup is open */}
      {activePopup && (
        <div
          className="fixed inset-0 z-20"
          onPointerDown={() => setActivePopup(null)}
        />
      )}

      {/* MINIMAL FLOATING TOP BAR: Hamburger (left) + Buy me a coffee (center) */}
      <div className="pointer-events-none absolute top-0 inset-x-0 z-30 px-4 pt-3.5 grid grid-cols-[1fr_auto_1fr] items-center select-none">
        {/* Top-Left: Hamburger Menu (opens Go to Home + Notebooks & Pages drawer) */}
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={() => {
              setActivePopup(null);
              onTogglePagesDrawer();
            }}
            title="Home, Notebooks & Pages"
            aria-label="Open menu for Home, Notebooks and Pages"
            className="pointer-events-auto p-2 rounded-xl hover:bg-black/8 active:scale-95 transition-all"
          >
            <span className="flex flex-col gap-[4.5px] w-6">
              <span
                className="block h-[3px] w-full rounded-full"
                style={{ backgroundColor: 'var(--th-hamburger)' }}
              />
              <span
                className="block h-[3px] w-full rounded-full"
                style={{ backgroundColor: 'var(--th-hamburger)' }}
              />
              <span
                className="block h-[3px] w-full rounded-full"
                style={{ backgroundColor: 'var(--th-hamburger)' }}
              />
            </span>
          </button>
        </div>

        {/* Top-Center: Buy me a coffee */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => {
              setActivePopup(null);
              setCoffeeModalOpen(true);
            }}
            title="Support with a coffee"
            className="pointer-events-auto th-dock rounded-lg px-4 py-1.5 text-xs font-semibold tracking-tight flex items-center gap-1.5 whitespace-nowrap hover:-translate-y-0.5 active:translate-y-0 transition-transform"
          >
            <Coffee className="w-3.5 h-3.5 shrink-0" />
            <span>Buy me a coffee</span>
          </button>
        </div>

        {/* Right spacer to keep coffee button centered */}
        <div />
      </div>

      {/* BOTTOM-LEFT: DRAGGABLE FLOATING TOOL & MENU BAR + ANIMATED UPWARD POPUPS */}
      <div
        className="pointer-events-none absolute bottom-5 left-5 sm:left-14 z-30 flex flex-col items-start gap-3 max-w-[calc(100vw-276px)] select-none will-change-transform"
        style={{ transform: `translate3d(${dockOffset.x}px, ${dockOffset.y}px, 0)` }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Animated Upward Popup Card above Tool Bar */}
        <AnimatePresence mode="wait">
          {isLeftPopup && (
            <motion.div
              key={activePopup}
              initial={{ opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.72 }}
              className="pointer-events-auto origin-bottom-left"
            >
              {/* COLOR PALETTE POPUP */}
              {activePopup === 'color' && (
                <ColorPalettePopupCard
                  color={color}
                  favoriteColors={favoriteColors}
                  onChangeColor={onChangeColor}
                  onToggleFavoriteColor={onToggleFavoriteColor}
                />
              )}

              {/* PEN / PENCIL / LASER / BRUSH / HIGHLIGHTER OPTIONS POPUP */}
              {(activePopup === 'pen' ||
                activePopup === 'pencil' ||
                activePopup === 'laser' ||
                activePopup === 'brush' ||
                activePopup === 'highlighter') && (
                <div className="w-[272px] p-3.5 rounded-2xl th-dock-popup space-y-3 text-xs font-sans">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-semibold text-th-fg capitalize">
                      {activePopup === 'laser' ? 'Laser Pointer' : activePopup}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePopup(null)}
                      aria-label="Close tool options"
                      className="p-1 rounded-md text-th-muted hover:text-th-fg hover:bg-th-hover transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Pen stroke styles: visual SVG-only buttons (no text names) */}
                  {activePopup === 'pen' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['solid', 'dotted', 'dashed'] as PenStrokeStyle[]).map((styleId) => {
                        const active = penStrokeStyle === styleId;
                        return (
                          <button
                            key={styleId}
                            type="button"
                            onClick={() => onChangePenStrokeStyle(styleId)}
                            aria-label={`${styleId} line`}
                            aria-pressed={active}
                            className={`h-9 rounded-lg flex items-center justify-center border transition-colors ${
                              active
                                ? 'bg-th-accent text-th-accent-fg border-th-border-strong shadow-xs'
                                : 'bg-th-surface-2 text-th-fg border-th-border hover:bg-th-hover'
                            }`}
                          >
                            <svg viewBox="0 0 46 14" className="w-10 h-3.5" aria-hidden="true">
                              {styleId === 'solid' && (
                                <line
                                  x1="4"
                                  y1="7"
                                  x2="42"
                                  y2="7"
                                  stroke="currentColor"
                                  strokeWidth="2.8"
                                  strokeLinecap="round"
                                />
                              )}
                              {styleId === 'dotted' && (
                                <line
                                  x1="5"
                                  y1="7"
                                  x2="41"
                                  y2="7"
                                  stroke="currentColor"
                                  strokeWidth="3.1"
                                  strokeLinecap="round"
                                  strokeDasharray="0.01 7.2"
                                />
                              )}
                              {styleId === 'dashed' && (
                                <line
                                  x1="4"
                                  y1="7"
                                  x2="42"
                                  y2="7"
                                  stroke="currentColor"
                                  strokeWidth="2.8"
                                  strokeLinecap="round"
                                  strokeDasharray="8 6"
                                />
                              )}
                            </svg>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Live Stroke Preview */}
                  <StrokeLivePreview
                    isEraser={false}
                    eraserMode={activeTool}
                    size={size}
                    eraserSize={eraserSize}
                    color={color}
                    opacity={opacity}
                    activeTool={activeTool}
                    penStrokeStyle={penStrokeStyle}
                    laserBlink={laserBlink}
                  />

                  {/* Width Slider */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-th-muted">
                      <span>{activePopup === 'laser' ? 'Beam Width' : 'Width'}</span>
                      <EditablePxValue
                        value={size}
                        min={0.5}
                        max={activePopup === 'highlighter' ? 64 : 48}
                        decimals={1}
                        onCommit={onChangeSize}
                      />
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={activePopup === 'highlighter' ? 64 : 48}
                      step={0.5}
                      value={size}
                      onChange={(e) => onChangeSize(Number(e.target.value))}
                      className="w-full accent-th-accent cursor-pointer"
                    />
                  </div>

                  {/* Laser-specific Screen Time + Blinking Controls */}
                  {activePopup === 'laser' ? (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-th-muted">
                          <span>Screen Time</span>
                          <span className="font-sans tabular-nums font-semibold text-th-fg">
                            {(laserDurationMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={800}
                          max={5000}
                          step={100}
                          value={laserDurationMs}
                          onChange={(e) => onChangeLaserDurationMs(Number(e.target.value))}
                          className="w-full accent-th-accent cursor-pointer"
                        />
                        <div className="grid grid-cols-4 gap-1 pt-0.5">
                          {[800, 1500, 3000, 5000].map((ms) => {
                            const selected = Math.abs(laserDurationMs - ms) < 60;
                            return (
                              <button
                                key={ms}
                                type="button"
                                onClick={() => onChangeLaserDurationMs(ms)}
                                className={`py-1 rounded-md text-[11px] font-medium tabular-nums transition-colors ${
                                  selected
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

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-th-muted">
                          <span>Smoothness</span>
                          <EditablePercentValue value={smoothness} onCommit={onChangeSmoothness} />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={smoothness}
                          onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                          className="w-full accent-th-accent cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-th-fg-2 font-medium">Blinking Laser</span>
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
                      {/* Opacity Slider */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-th-muted">
                          <span>Opacity</span>
                          <span className="tabular-nums font-semibold text-th-fg">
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
                          className="w-full accent-th-accent cursor-pointer"
                        />
                      </div>

                      {/* Smoothness Slider (precise 1% increments + clickable value) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-th-muted">
                          <span>Smoothness</span>
                          <EditablePercentValue value={smoothness} onCommit={onChangeSmoothness} />
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={smoothness}
                          onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                          className="w-full accent-th-accent cursor-pointer"
                        />
                      </div>

                      {/* Pencil Graphite Grain */}
                      {activePopup === 'pencil' && (
                        <label className="flex items-center justify-between pt-0.5 text-th-fg-2 cursor-pointer">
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
                </div>
              )}

              {/* ERASER OPTIONS POPUP */}
              {activePopup === 'eraser' && (
                <div className="w-[264px] p-3.5 rounded-2xl th-dock-popup space-y-3 text-xs font-sans">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-semibold text-th-fg">Eraser</span>
                    <button
                      type="button"
                      onClick={() => setActivePopup(null)}
                      aria-label="Close eraser options"
                      className="p-1 rounded-md text-th-muted hover:text-th-fg hover:bg-th-hover transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectTool('stroke-eraser')}
                      className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-medium border transition-colors ${
                        activeTool === 'stroke-eraser'
                          ? 'bg-th-accent text-th-accent-fg border-th-border-strong'
                          : 'bg-th-surface-2 text-th-fg-2 border-th-border hover:bg-th-hover'
                      }`}
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      Whole
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTool('partial-eraser')}
                      className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-medium border transition-colors ${
                        activeTool === 'partial-eraser'
                          ? 'bg-th-accent text-th-accent-fg border-th-border-strong'
                          : 'bg-th-surface-2 text-th-fg-2 border-th-border hover:bg-th-hover'
                      }`}
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      Partial
                    </button>
                  </div>

                  <StrokeLivePreview
                    isEraser
                    eraserMode={activeTool}
                    size={size}
                    eraserSize={eraserSize}
                    color={color}
                    opacity={opacity}
                    activeTool={activeTool}
                    penStrokeStyle={penStrokeStyle}
                    laserBlink={laserBlink}
                  />

                  <div className="space-y-1.5">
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
                    <input
                      type="range"
                      min={4}
                      max={100}
                      step={1}
                      value={eraserSize}
                      onChange={(e) => onChangeEraserSize(Number(e.target.value))}
                      className="w-full accent-th-accent cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {/* SHAPES PICKER POPUP */}
              {activePopup === 'shape' && (
                <div className="w-[264px] p-3 rounded-2xl th-dock-popup space-y-2.5 text-xs font-sans">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-semibold text-th-fg">Shapes</span>
                    <button
                      type="button"
                      onClick={() => setActivePopup(null)}
                      aria-label="Close shapes menu"
                      className="p-1 rounded-md text-th-muted hover:text-th-fg hover:bg-th-hover transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {MANUAL_SHAPES.map((s) => {
                      const isPolygonTile = s.id === 'polygon';
                      const tileActive = activeTool === 'shape' && manualShapeType === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          title={
                            isPolygonTile
                              ? `N-gon (${polygonConfig.sides} sides — ${getPolygonName(polygonConfig.sides)})`
                              : s.label
                          }
                          aria-label={isPolygonTile ? `N-gon ${polygonConfig.sides} sides` : s.label}
                          onClick={() => {
                            onSelectManualShape(s.id);
                            if (!isPolygonTile) setActivePopup(null);
                          }}
                          className={`relative h-11 rounded-lg flex items-center justify-center transition-colors ${
                            tileActive
                              ? 'bg-th-accent text-th-accent-fg shadow-xs'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                          }`}
                        >
                          <ShapePreviewSvg
                            shape={s.id}
                            polygonSides={polygonConfig.sides}
                            polygonAngleDeg={polygonConfig.angleDeg}
                            fillPattern={shapeFillPattern}
                          />
                          {isPolygonTile && (
                            <span
                              className={`absolute bottom-1 right-1.5 text-[9px] tabular-nums font-bold leading-none ${
                                tileActive ? 'text-th-accent-fg opacity-90' : 'text-th-muted'
                              }`}
                            >
                              {polygonConfig.sides}n
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Inside Design */}
                  <div className="pt-2 border-t border-th-border space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-th-muted">
                      <span>Inside Design</span>
                      <span className="normal-case text-[10px] font-semibold text-th-fg">
                        {shapeFillPattern === 'hatch'
                          ? 'Hatching'
                          : shapeFillPattern === 'cross-hatch'
                            ? 'Cross-Hatch'
                            : 'Outline'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'solid' as const, label: 'Outline' },
                          { id: 'hatch' as const, label: 'Hatch' },
                          { id: 'cross-hatch' as const, label: 'Cross' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeShapeFillPattern(opt.id)}
                          className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                            shapeFillPattern === opt.id
                              ? 'bg-th-accent text-th-accent-fg'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* N-gon Settings */}
                  {manualShapeType === 'polygon' && (
                    <div className="pt-2 border-t border-th-border space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-th-fg">
                          {getPolygonName(polygonConfig.sides)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPolygonSides(polygonConfig.sides - 1)}
                            className="w-6 h-6 rounded-md bg-th-surface-2 hover:bg-th-hover font-semibold text-th-fg"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={3}
                            max={24}
                            value={sidesDraft}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setSidesDraft(raw);
                              const val = Number(raw);
                              if (raw !== '' && Number.isFinite(val) && val >= 3 && val <= 24) {
                                onUpdatePolygonConfig({ ...polygonConfig, sides: Math.round(val) });
                              }
                            }}
                            onBlur={() => {
                              const val = Number(sidesDraft);
                              setPolygonSides(
                                Number.isFinite(val) && sidesDraft !== '' ? val : polygonConfig.sides
                              );
                            }}
                            className="w-10 h-6 text-center rounded-md bg-th-bg border border-th-border tabular-nums text-xs text-th-fg outline-none focus:border-th-accent"
                          />
                          <button
                            type="button"
                            onClick={() => setPolygonSides(polygonConfig.sides + 1)}
                            className="w-6 h-6 rounded-md bg-th-surface-2 hover:bg-th-hover font-semibold text-th-fg"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-6 gap-1">
                        {QUICK_NGON_SIDES.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setPolygonSides(n)}
                            className={`py-1 rounded tabular-nums text-[11px] font-medium transition-colors ${
                              polygonConfig.sides === n
                                ? 'bg-th-accent text-th-accent-fg'
                                : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* PAPER & GRID POPUP */}
              {activePopup === 'paper' && activePage && (
                <div className="w-[260px] p-3.5 rounded-2xl th-dock-popup space-y-3 text-xs font-sans">
                  <div className="flex items-center justify-between">
                    <span className="font-display font-semibold text-th-fg">Paper &amp; Grid</span>
                    <button
                      type="button"
                      onClick={() => setActivePopup(null)}
                      aria-label="Close paper menu"
                      className="p-1 rounded-md text-th-muted hover:text-th-fg hover:bg-th-hover transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {TOP_BAR_PAPER_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        title={st.label}
                        aria-label={st.label}
                        onClick={() => onUpdatePaper({ paperStyle: st.id })}
                        className={`h-11 px-1.5 py-1 rounded-lg flex items-center justify-center border transition-colors ${
                          activePage.paperStyle === st.id
                            ? 'bg-th-active border-th-accent ring-1 ring-th-accent/40'
                            : 'bg-th-surface-2 border-th-border hover:bg-th-hover'
                        }`}
                      >
                        <PaperPatternPreviewSvg styleId={st.id} dark={darkTheme} className="w-full h-8" />
                      </button>
                    ))}
                  </div>

                  {activePage.paperStyle !== 'blank' && (
                    <button
                      type="button"
                      onClick={onToggleSnapToGrid}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                        snapToGrid
                          ? 'bg-th-active border-th-accent text-th-fg'
                          : 'bg-th-surface-2 border-th-border text-th-fg-2 hover:bg-th-hover'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Magnet className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-[11px] font-medium">Snap to Grid</span>
                      </span>
                      <span
                        className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          snapToGrid ? 'bg-th-accent justify-end' : 'bg-th-border-strong justify-start'
                        }`}
                      >
                        <span className="w-3.5 h-3.5 rounded-full bg-th-surface shadow-sm" />
                      </span>
                    </button>
                  )}

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-th-muted">Canvas Color</div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {paperBgSwatches.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            title={hex}
                            aria-label={`Canvas color ${hex}`}
                            onClick={() => onUpdatePaper({ backgroundColor: hex })}
                            className={`w-7 h-7 rounded-md border border-th-border-strong transition-transform hover:scale-105 ${
                              activePage.backgroundColor.toUpperCase() === hex.toUpperCase()
                                ? 'ring-2 ring-th-accent ring-offset-1 ring-offset-th-surface'
                                : ''
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <label
                        title="Custom canvas color"
                        className="relative w-7 h-7 rounded-full cursor-pointer shrink-0 flex items-center justify-center transition-transform hover:scale-105 bg-[conic-gradient(from_0deg,#EF4444,#F59E0B,#EAB308,#22C55E,#06B6D4,#3B82F6,#A855F7,#EC4899,#EF4444)] border border-th-border-strong"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/90 pointer-events-none"
                          style={{ backgroundColor: activePage.backgroundColor }}
                        />
                        <input
                          type="color"
                          value={activePage.backgroundColor}
                          onChange={(e) => onUpdatePaper({ backgroundColor: e.target.value })}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom-Left Floating Tool Bar (draggable via left grip handle) */}
        <div
          ref={dockBarRef}
          className="pointer-events-auto th-dock rounded-xl pl-1 pr-2 py-1.5 flex items-center gap-1 overflow-x-auto max-w-full"
        >
          <button
            type="button"
            onPointerDown={handleDockDragStart}
            onPointerMove={handleDockDragMove}
            onPointerUp={handleDockDragEnd}
            onPointerCancel={handleDockDragEnd}
            onDoubleClick={handleResetDockOffset}
            title="Drag to move toolbar (double-click to reset)"
            aria-label="Drag to move toolbar"
            className="h-9 w-5 rounded-md flex items-center justify-center text-[var(--th-dock-muted)] hover:text-[var(--th-dock-fg)] hover:bg-[var(--th-dock-hover)] cursor-grab active:cursor-grabbing shrink-0 touch-none"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>

          {/* Separate Color Swatch Button (leftmost, aligned with the Color Palette Popup) */}
          <button
            type="button"
            onClick={() => setActivePopup((prev) => (prev === 'color' ? null : 'color'))}
            title="Color palette"
            aria-label="Open color palette"
            aria-expanded={activePopup === 'color'}
            className={`h-9 w-9 rounded-lg flex items-center justify-center transition-transform shrink-0 ${
              activePopup === 'color'
                ? 'bg-[var(--th-dock-active-bg)] scale-105'
                : 'hover:bg-[var(--th-dock-hover)]'
            }`}
          >
            <span
              className="w-5 h-5 rounded-full border-2 shadow-xs"
              style={{
                backgroundColor: color,
                borderColor:
                  activePopup === 'color' ? 'var(--th-dock-active-fg)' : 'var(--th-dock-fg)',
              }}
            />
          </button>

          <span className="w-px h-5 bg-current opacity-20 mx-0.5 shrink-0" />

          {/* Pen */}
          <button
            type="button"
            onClick={() => handleDockToolClick('pen', 'pen')}
            title="Pen"
            aria-label="Pen"
            className={dockBtnClass(activeTool === 'pen')}
          >
            <PenTool className="w-4 h-4" />
            {penStrokeStyle !== 'solid' && (
              <span className="absolute bottom-1 w-3.5 h-[2px] flex items-center justify-between">
                {penStrokeStyle === 'dotted' ? (
                  <>
                    <span className="w-[2px] h-[2px] rounded-full bg-current" />
                    <span className="w-[2px] h-[2px] rounded-full bg-current" />
                    <span className="w-[2px] h-[2px] rounded-full bg-current" />
                  </>
                ) : (
                  <>
                    <span className="w-1.5 h-[2px] rounded-full bg-current" />
                    <span className="w-1.5 h-[2px] rounded-full bg-current" />
                  </>
                )}
              </span>
            )}
          </button>

          {/* Pencil */}
          <button
            type="button"
            onClick={() => handleDockToolClick('pencil', 'pencil')}
            title="Pencil"
            aria-label="Pencil"
            className={dockBtnClass(activeTool === 'pencil')}
          >
            <Pencil className="w-4 h-4" />
          </button>

          {/* Laser */}
          <button
            type="button"
            onClick={() => handleDockToolClick('laser', 'laser')}
            title="Laser pointer"
            aria-label="Laser pointer"
            className={dockBtnClass(activeTool === 'laser')}
          >
            <Sparkles className="w-4 h-4" />
          </button>

          {/* Brush */}
          <button
            type="button"
            onClick={() => handleDockToolClick('brush', 'brush')}
            title="Brush"
            aria-label="Brush"
            className={dockBtnClass(activeTool === 'brush')}
          >
            <Brush className="w-4 h-4" />
          </button>

          {/* Highlighter */}
          <button
            type="button"
            onClick={() => handleDockToolClick('highlighter', 'highlighter')}
            title="Highlighter"
            aria-label="Highlighter"
            className={dockBtnClass(activeTool === 'highlighter')}
          >
            <Highlighter className="w-4 h-4" />
          </button>

          {/* Eraser */}
          <button
            type="button"
            onClick={() => handleDockToolClick(preferredEraserTool, 'eraser')}
            title="Eraser"
            aria-label="Eraser"
            className={dockBtnClass(isEraserActive)}
          >
            {preferredEraserTool === 'partial-eraser' ? (
              <Scissors className="w-4 h-4" />
            ) : (
              <Eraser className="w-4 h-4" />
            )}
          </button>

          {/* Lasso / Select */}
          <button
            type="button"
            onClick={() => handleDockToolClick('lasso', null)}
            title="Lasso & Select"
            aria-label="Lasso and Select"
            className={dockBtnClass(activeTool === 'lasso' || activeTool === 'select')}
          >
            <Lasso className="w-4 h-4" />
          </button>

          {/* Text */}
          <button
            type="button"
            onClick={() => handleDockToolClick('text', null)}
            title="Text"
            aria-label="Text"
            className={dockBtnClass(activeTool === 'text')}
          >
            <Type className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-current opacity-20 mx-0.5 shrink-0" />

          {/* Shapes */}
          <button
            type="button"
            onClick={() => handleDockToolClick('shape', 'shape')}
            title="Shapes"
            aria-label="Shapes"
            className={dockBtnClass(activeTool === 'shape' || activePopup === 'shape')}
          >
            <Shapes className="w-4 h-4" />
          </button>

          {/* Paper / Grid */}
          <button
            type="button"
            onClick={() => setActivePopup((prev) => (prev === 'paper' ? null : 'paper'))}
            title="Paper & Grid"
            aria-label="Paper and Grid"
            className={dockBtnClass(
              activePopup === 'paper' ||
                Boolean(snapToGrid && activePage && activePage.paperStyle !== 'blank')
            )}
          >
            <Grid3X3 className="w-4 h-4" />
          </button>

          {/* Insert Image */}
          <button
            type="button"
            onClick={() => {
              setActivePopup(null);
              onTriggerImageUpload();
            }}
            title="Insert image"
            aria-label="Insert image"
            className={dockBtnClass(false)}
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-current opacity-20 mx-0.5 shrink-0" />

          {/* Undo */}
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo"
            aria-label="Undo"
            className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
              canUndo
                ? 'text-[var(--th-dock-fg)] hover:bg-[var(--th-dock-hover)]'
                : 'text-[var(--th-dock-fg)] opacity-35 cursor-not-allowed'
            }`}
          >
            <Undo2 className="w-4 h-4" />
          </button>

          {/* Redo */}
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo"
            aria-label="Redo"
            className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
              canRedo
                ? 'text-[var(--th-dock-fg)] hover:bg-[var(--th-dock-hover)]'
                : 'text-[var(--th-dock-fg)] opacity-35 cursor-not-allowed'
            }`}
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM-RIGHT: FLOATING SETTINGS BAR (Zoom, Settings, Export, Full Screen) */}
      <div
        className="pointer-events-none absolute bottom-5 right-5 z-30 flex flex-col items-end gap-3 select-none"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Animated Upward Popups above Settings Bar */}
        <AnimatePresence mode="wait">
          {activePopup === 'zoom' && (
            <motion.div
              key="zoom-popup"
              initial={{ opacity: 0, y: 14, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.72 }}
              className="pointer-events-auto origin-bottom-right w-40 p-1.5 rounded-2xl th-dock-popup text-xs space-y-0.5"
            >
              {ZOOM_PRESETS.map((preset) => {
                const pct = Math.round(preset * 100);
                const isCurrent = Math.abs(zoom - preset) < 0.015;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      onSelectZoom(preset);
                      setActivePopup(null);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg tabular-nums transition-colors ${
                      isCurrent
                        ? 'bg-th-accent text-th-accent-fg font-semibold'
                        : 'text-th-fg-2 hover:bg-th-hover'
                    }`}
                  >
                    <span>{pct}%</span>
                    {isCurrent && <Check className="w-3 h-3" />}
                  </button>
                );
              })}
              <div className="border-t border-th-border my-1" />
              <button
                type="button"
                onClick={() => {
                  onFitToContent();
                  setActivePopup(null);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-th-fg-2 hover:bg-th-hover transition-colors whitespace-nowrap"
              >
                <span>Fit to Content</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleZoomLock();
                  setActivePopup(null);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-th-fg-2 hover:bg-th-hover transition-colors whitespace-nowrap"
              >
                <span>{zoomLocked ? 'Unlock Zoom' : 'Lock Zoom'}</span>
                {zoomLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              </button>
            </motion.div>
          )}

          {activePopup === 'settings' && (
            <motion.div
              key="settings-popup"
              initial={{ opacity: 0, y: 14, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.72 }}
              className="pointer-events-auto origin-bottom-right w-56 p-1.5 rounded-2xl th-dock-popup text-xs space-y-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  onOpenDrawingSettings();
                  setActivePopup(null);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 font-medium text-th-fg hover:bg-th-hover transition-colors"
              >
                <Sliders className="w-3.5 h-3.5 text-th-accent" />
                Drawing &amp; Theme Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenUpdates();
                  setActivePopup(null);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 font-medium text-th-fg hover:bg-th-hover transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${hasUpdateAvailable ? 'text-th-accent' : 'text-th-muted'}`}
                  />
                  Updates
                </span>
                {hasUpdateAvailable ? (
                  <span className="text-[11px] tabular-nums font-semibold text-th-fg underline decoration-th-accent underline-offset-2">
                    {updateVersionLabel ? `v${updateVersionLabel}` : 'New'}
                  </span>
                ) : (
                  <span className="text-[11px] text-th-muted">Check</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenShortcuts();
                  setActivePopup(null);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 text-th-fg-2 hover:bg-th-hover transition-colors"
              >
                <Keyboard className="w-3.5 h-3.5 text-th-muted" />
                Shortcuts
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom-Right Floating Settings Bar */}
        <div className="pointer-events-auto th-dock rounded-xl px-2 py-1.5 flex items-center gap-1">
          {/* 1. Zoom */}
          <button
            type="button"
            onClick={() => setActivePopup((prev) => (prev === 'zoom' ? null : 'zoom'))}
            onDoubleClick={(e) => {
              e.preventDefault();
              setActivePopup(null);
              onZoomReset();
            }}
            title={
              zoomLocked
                ? 'Zoom locked · Click for options'
                : 'Zoom options · Double-click to reset 100%'
            }
            className={`h-9 px-2.5 rounded-lg flex items-center gap-1 text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
              activePopup === 'zoom' || zoomLocked
                ? 'bg-[var(--th-dock-active-bg)] text-[var(--th-dock-active-fg)]'
                : 'text-[var(--th-dock-fg)] hover:bg-[var(--th-dock-hover)]'
            }`}
          >
            {zoomLocked && <Lock className="w-3 h-3 shrink-0" />}
            <span>{Math.round(zoom * 100)}%</span>
            <ChevronUp className="w-3 h-3 opacity-80" />
          </button>

          <span className="w-px h-5 bg-current opacity-20 mx-0.5 shrink-0" />

          {/* 2. Settings */}
          <button
            type="button"
            onClick={() => setActivePopup((prev) => (prev === 'settings' ? null : 'settings'))}
            title={hasUpdateAvailable ? 'Settings (Update available)' : 'Settings'}
            aria-label="Settings"
            className={dockBtnClass(activePopup === 'settings')}
          >
            <Settings className="w-4 h-4" />
            {hasUpdateAvailable && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-[var(--th-dock-bg)]" />
            )}
          </button>

          {/* 3. Export */}
          <button
            type="button"
            onClick={() => {
              setActivePopup(null);
              onOpenExport();
            }}
            title="Export PNG / PDF / Backup"
            aria-label="Export"
            className={dockBtnClass(false)}
          >
            <Download className="w-4 h-4" />
          </button>

          {/* 4. Full Screen */}
          <button
            type="button"
            onClick={() => {
              setActivePopup(null);
              onToggleFullscreen();
            }}
            title="Toggle Fullscreen"
            aria-label="Toggle Fullscreen"
            className={dockBtnClass(false)}
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Buy me a coffee QR Modal */}
      {coffeeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCoffeeModalOpen(false);
          }}
        >
          <div className="w-full max-w-xs rounded-2xl bg-th-surface text-th-fg border border-th-border shadow-2xl th-card p-5 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-th-fg">
                <span className="w-7 h-7 rounded-lg bg-th-accent text-th-accent-fg flex items-center justify-center">
                  <Coffee className="w-4 h-4" />
                </span>
                <span>Buy me a coffee</span>
              </div>
              <button
                type="button"
                onClick={() => setCoffeeModalOpen(false)}
                title="Close"
                className="p-1 rounded-lg text-th-muted hover:text-th-fg hover:bg-th-hover transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mx-auto w-fit p-3 rounded-2xl bg-white border border-th-border shadow-sm">
              <img
                src={COFFEE_QR_SRC}
                alt="UPI QR Code for Buy me a coffee"
                className="w-56 h-56 object-contain block rounded-lg"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <div className="text-[11px] font-medium uppercase tracking-wider text-th-muted">
                UPI ID
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-th-surface-2 border border-th-border">
                <span className="font-mono text-xs font-medium text-th-fg select-all truncate">
                  {UPI_ID}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                    upiCopied
                      ? 'bg-th-accent text-th-accent-fg'
                      : 'bg-th-surface text-th-fg border border-th-border hover:bg-th-hover'
                  }`}
                >
                  {upiCopied ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
