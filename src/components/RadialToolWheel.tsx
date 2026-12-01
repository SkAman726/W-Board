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
  Redo2,
  Scissors,
  Sparkles,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import type { CanvasToolType, PenPreset } from '../types';
import { ColorWheel } from './ColorWheel';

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
  activePresetId: string | null;
  penPresets: PenPreset[];
  color: string;
  size: number;
  toolWidths: Record<string, number>;
  opacity: number;
  smoothness: number;
  pencilTextured: boolean;
  eraserSize: number;
  preferredEraserTool: 'stroke-eraser' | 'partial-eraser';
  canUndo: boolean;
  canRedo: boolean;
  recentColors: string[];
  favoriteColors: string[];
  customColors: string[];
  onSelectTool: (tool: CanvasToolType) => void;
  onSelectPreset: (preset: PenPreset) => void;
  onChangeColor: (hex: string) => void;
  onChangeSize: (val: number) => void;
  onChangeOpacity: (val: number) => void;
  onChangeSmoothness: (val: number) => void;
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
          className="w-14 px-1.5 py-0.5 text-right rounded bg-slate-100 dark:bg-[#11151E] border border-blue-500 font-mono tabular-nums text-[11px] font-semibold text-slate-900 dark:text-white outline-none"
          aria-label="Enter exact pixel width"
        />
        <span className="font-mono text-[10px] text-slate-400">px</span>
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
      className="px-1.5 py-0.5 -mr-1 rounded font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100 hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-blue-400 border border-transparent hover:border-blue-500/30 transition-colors cursor-text"
    >
      {decimals > 0 ? value.toFixed(decimals) : Math.round(value)} px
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
}> = ({ isEraser, eraserMode, size, eraserSize, color, opacity, activeTool }) => {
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
    const accent = eraserMode === 'partial-eraser' ? '#F59E0B' : '#EF4444';
    return (
      <div className="h-14 w-full rounded-xl bg-slate-100/90 dark:bg-[#11151E] border border-slate-200/80 dark:border-[#252D3D] flex items-center justify-center overflow-hidden relative">
        <div
          className="rounded-full transition-all duration-100"
          style={{
            width: visualRadius * 2,
            height: visualRadius * 2,
            border: `1.5px solid ${accent}`,
            backgroundColor: eraserMode === 'partial-eraser' ? 'rgba(245,158,11,0.14)' : 'rgba(239,68,68,0.14)',
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`h-14 w-full rounded-xl border flex items-center justify-center overflow-hidden relative ${
        isLightStroke
          ? 'bg-[#161B24] border-slate-700/80'
          : 'bg-slate-50 dark:bg-[#232A37] border-slate-200/80 dark:border-[#303A4D]'
      }`}
    >
      <svg viewBox="0 0 200 56" className="w-full h-full" aria-hidden="true">
        <path
          d="M 20 34 C 58 10, 96 46, 134 26 C 154 16, 168 24, 180 28"
          fill="none"
          stroke={color}
          strokeOpacity={opacity}
          strokeWidth={Math.max(0.5, size)}
          strokeLinecap={activeTool === 'highlighter' ? 'butt' : 'round'}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

export const RadialToolWheel: React.FC<RadialToolWheelProps> = React.memo(({
  activeTool,
  activePresetId,
  penPresets,
  color,
  size,
  toolWidths,
  opacity,
  smoothness,
  pencilTextured,
  eraserSize,
  preferredEraserTool,
  canUndo,
  canRedo,
  recentColors,
  favoriteColors,
  customColors,
  onSelectTool,
  onSelectPreset,
  onChangeColor,
  onChangeSize,
  onChangeOpacity,
  onChangeSmoothness,
  onOpenDrawingSettings,
  onChangePencilTextured,
  onChangeEraserSize,
  onToggleFavoriteColor,
  onAddCustomColor,
  onSavePreset,
  onUndo,
  onRedo,
}) => {
  const [colorFanOpen, setColorFanOpen] = useState(false);
  const [colorMode, setColorMode] = useState<'copic' | 'hsl' | 'rgb'>('copic');
  const [activePopover, setActivePopover] = useState<null | 'width' | 'smoothness' | 'opacity' | 'all'>(null);
  const [newPresetName, setNewPresetName] = useState('');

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
        // Cancel hold if user drags away quickly before hold completes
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

  // Build 8 radial tool slots around the Concepts-style wheel (from -144° around to +144°, leaving right side for Undo/Redo!)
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
      id: 'slot-fountain',
      tool: 'fountain',
      label: 'Fountain',
      sizeLabel: formatSlotWidth(toolWidths.fountain ?? penPresets.find((p) => p.tool === 'fountain')?.size ?? 5),
      preset: penPresets.find((p) => p.tool === 'fountain'),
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

  // Balanced wheel geometry (220px diameter — crisp spacing so every label & icon breathes cleanly)
  const W = WHEEL_SIZE;
  const cx = W / 2;
  const cy = W / 2;
  const rOut = 106;
  const rIn = 62;

  // Detect whether the radial wheel sits on the left half or right half of the workspace.
  // When on the left side, mirror the color palette fan, animation, card, and popovers downward to the RIGHT!
  const parentEl = rootRef.current?.offsetParent as HTMLElement | null;
  const workspaceW = parentEl?.clientWidth || parentSize.width;
  const workspaceH = parentEl?.clientHeight || parentSize.height;
  const wheelCenterX = workspaceW - wheelPos.right - WHEEL_SIZE / 2;
  const isOnLeftSide = wheelCenterX < workspaceW / 2;
  const openPopoverAbove = wheelPos.top > workspaceH - 340;

  const fanCx = isOnLeftSide ? cx : 580 - cx;
  const fanCy = cy;
  const fanBackingStart = isOnLeftSide ? 82 : 175;
  const fanBackingEnd = isOnLeftSide ? 185 : 278;
  const fanBaseStart = isOnLeftSide ? 85 : 178;
  const fanInitRotate = isOnLeftSide ? -24 : 24;

  // 8 slots arranged clockwise from 140° (bottom-right-ish) around left & top to 50° (top-right):
  // Leaving 52°..138° on the right rim for Undo (52°..94°) and Redo (96°..138°)!
  const slotAngles: Array<[number, number]> = [
    [12, 48],     // Top-right: Pen (active hero position just like Image 1!)
    [334, 370],   // Top: Pencil
    [296, 332],   // Top-left: Fountain
    [258, 294],   // Left-upper: Brush
    [220, 256],   // Left-lower: Lasso/Select
    [182, 218],   // Bottom-left: Eraser
    [144, 180],   // Bottom: Highlighter
    [108, 142],   // Bottom-right: Text (Aa)
  ];

  // Wait: let's place Undo at [50, 78] and Redo at [80, 106] right on the right edge like Image 1 & 2!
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
      {/* EXPANDING CONCEPTS-STYLE RADIAL COLOR WHEEL (with smooth bloom animation!) */}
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
            {colorMode === 'copic' ? (
              <motion.svg
                key={isOnLeftSide ? 'copic-arc-right' : 'copic-arc-left'}
                viewBox="0 0 580 560"
                initial={{ opacity: 0, scale: 0.36, rotate: fanInitRotate }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.36, rotate: fanInitRotate }}
                transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.75 }}
                style={{ transformOrigin: `${fanCx}px ${fanCy}px` }}
                className="w-full h-full pointer-events-none drop-shadow-2xl"
              >
                {/* Subtle translucent backing arc centered on the wheel hub */}
                <path
                  d={wedgePath(fanCx, fanCy, rOut + 6, 444, fanBackingStart, fanBackingEnd)}
                  fill="rgba(16, 20, 28, 0.86)"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth={1}
                  className="pointer-events-auto"
                />

                {/* Inner Neutrals Ring (N4..N0, White, C8..C0, Black) */}
                {COPIC_NEUTRALS.map((sw, idx) => {
                  const startA = fanBaseStart + idx * 8.1;
                  const endA = startA + 7.4;
                  const midA = (startA + endA) / 2;
                  const labelPt = polarToCartesian(fanCx, fanCy, 248, midA);
                  const selected = color.toUpperCase() === sw.hex.toUpperCase();
                  return (
                    <g
                      key={sw.code}
                      className="cursor-pointer pointer-events-auto"
                      onClick={() => onChangeColor(sw.hex)}
                    >
                      <path
                        d={wedgePath(fanCx, fanCy, 228, 268, startA, endA)}
                        fill={sw.hex}
                        stroke={selected ? '#3B82F6' : 'rgba(15,23,42,0.45)'}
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
                        className="pointer-events-none font-mono"
                      >
                        {sw.code}
                      </text>
                    </g>
                  );
                })}

                {/* Outer Concentric Hue Spokes (4 concentric shade bands × 10 hue families) */}
                {COPIC_HUE_SPOKES.map((spoke, sIdx) => {
                  const startA = fanBaseStart + sIdx * 9.8;
                  const endA = startA + 9.0;
                  const midA = (startA + endA) / 2;
                  return spoke.shades.map((sh, bandIdx) => {
                    const rInner = 280 + bandIdx * 38;
                    const rOuter = rInner + 35;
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
                          className="pointer-events-none font-mono"
                        >
                          {sh.code}
                        </text>
                      </g>
                    );
                  });
                })}
              </motion.svg>
            ) : (
              /* HSL / RGB Compact Floating Picker Card nestled right next to the wheel */
              <motion.div
                key="hsl-rgb-card"
                initial={{ opacity: 0, scale: 0.9, x: isOnLeftSide ? -18 : 18 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                exit={{ opacity: 0, scale: 0.9, x: isOnLeftSide ? -18 : 18 }}
                transition={{ type: 'spring', stiffness: 440, damping: 30 }}
                className={`pointer-events-auto absolute top-2 ${isOnLeftSide ? 'left-[204px]' : 'right-[204px]'} w-72 bg-white/95 dark:bg-[#161B24]/95 backdrop-blur-md border border-slate-200 dark:border-[#2C3445] rounded-2xl shadow-2xl p-4`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {colorMode === 'hsl' ? 'HSL Color Wheel' : 'RGB & Swatches'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setColorFanOpen(false)}
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <ColorWheel
                  color={color}
                  onChange={onChangeColor}
                  recentColors={recentColors}
                  favoriteColors={favoriteColors}
                  customColors={customColors}
                  onToggleFavorite={onToggleFavoriteColor}
                  onAddCustomColor={onAddCustomColor}
                />
              </motion.div>
            )}

            {/* COPIC / HSL / RGB mode selector floating inside the arc gap */}
            <motion.div
              initial={{ opacity: 0, scale: 0.85, x: isOnLeftSide ? -12 : 12 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.85, x: isOnLeftSide ? -12 : 12 }}
              transition={{ duration: 0.18, delay: 0.04 }}
              className={`pointer-events-auto absolute top-[128px] ${isOnLeftSide ? 'left-[204px] items-start' : 'right-[204px] items-end'} flex flex-col gap-1.5`}
            >
              {(['copic', 'hsl', 'rgb'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setColorMode(m)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold uppercase tracking-wide transition-colors ${
                    colorMode === m
                      ? 'bg-slate-700 dark:bg-[#2F3747] text-white shadow'
                      : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white/75 dark:bg-[#141821]/80'
                  }`}
                >
                  {m}
                </button>
              ))}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* FOCUSED SINGLE-SLIDER POPOVERS (Width / Pressure / Opacity) OR FULL SETTINGS */}
      {activePopover && (
        <>
          <div className="fixed inset-0 z-20" onMouseDown={() => setActivePopover(null)} />
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className={`absolute ${openPopoverAbove ? 'bottom-[200px]' : 'top-[200px]'} ${isOnLeftSide ? 'left-0' : 'right-0'} z-40 w-60 bg-white/95 dark:bg-[#171C26]/95 backdrop-blur-md border border-slate-200 dark:border-[#2C3445] rounded-2xl shadow-2xl p-3.5 space-y-3 text-xs`}
          >
            {activePopover === 'width' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="font-display font-semibold text-slate-900 dark:text-white">
                    {isEraserActive ? 'Eraser Size' : 'Pen Width'}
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
                />
                {isEraserActive ? (
                  <input
                    type="range"
                    min={6}
                    max={64}
                    value={Math.min(64, Math.max(6, eraserSize))}
                    onChange={(e) => onChangeEraserSize(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                ) : (
                  <input
                    type="range"
                    min={0.5}
                    max={activeTool === 'highlighter' ? 48 : 32}
                    step={0.5}
                    value={Math.min(activeTool === 'highlighter' ? 48 : 32, Math.max(0.5, size))}
                    onChange={(e) => onChangeSize(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                )}
              </div>
            ) : activePopover === 'smoothness' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="font-display font-semibold text-slate-900 dark:text-white">
                    Smoothness
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {smoothness}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={smoothness}
                  onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                  className="w-full accent-blue-500"
                />
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="text-slate-500 dark:text-slate-400">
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
                        className={`px-1.5 py-0.5 rounded font-mono transition-colors ${
                          smoothness === v
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-[#222938] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2C3546]'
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
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span className="font-display font-semibold text-slate-900 dark:text-white">
                    Opacity
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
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
                  className="w-full accent-blue-500"
                />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-display font-semibold text-slate-900 dark:text-white capitalize">
                    {activeTool.replace('-', ' ')} Settings
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isEraserActive ? (
              <>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#222938]">
                  <button
                    type="button"
                    onClick={() => onSelectTool('stroke-eraser')}
                    className={`py-1 rounded font-medium ${
                      activeTool === 'stroke-eraser'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Whole Stroke
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTool('partial-eraser')}
                    className={`py-1 rounded font-medium ${
                      activeTool === 'partial-eraser'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Partial Ink
                  </button>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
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
                    className="w-full accent-blue-500"
                  />
                </div>
              </>
            ) : (
              <>
                {/* Size with live preview & click-to-type exact px */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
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
                  />
                  <input
                    type="range"
                    min={0.5}
                    max={activeTool === 'highlighter' ? 48 : 32}
                    step={0.5}
                    value={Math.min(activeTool === 'highlighter' ? 48 : 32, Math.max(0.5, size))}
                    onChange={(e) => onChangeSize(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                {/* Opacity */}
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Opacity</span>
                    <span className="font-mono tabular-nums">{Math.round(opacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.02}
                    value={opacity}
                    onChange={(e) => onChangeOpacity(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                {/* Smoothness (0% Raw -> 100% Straight Line) */}
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>Smoothness</span>
                    <span className="font-mono tabular-nums">{smoothness}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={smoothness}
                    onChange={(e) => onChangeSmoothness(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                {onOpenDrawingSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePopover(null);
                      onOpenDrawingSettings();
                    }}
                    className="w-full py-1.5 px-2 rounded-lg bg-slate-100 dark:bg-[#222938] hover:bg-slate-200 dark:hover:bg-[#2C3546] text-[11px] font-medium text-slate-700 dark:text-slate-200 text-left flex items-center justify-between transition-colors"
                  >
                    <span>Drawing &amp; Pressure Settings</span>
                    <span className="text-[10px] text-blue-500">Open →</span>
                  </button>
                )}

                {activeTool === 'pencil' && (
                  <label className="flex items-center justify-between text-slate-700 dark:text-slate-300 cursor-pointer">
                    <span>Graphite Grain</span>
                    <input
                      type="checkbox"
                      checked={pencilTextured}
                      onChange={(e) => onChangePencilTextured(e.target.checked)}
                      className="accent-blue-500"
                    />
                  </label>
                )}

                {/* Quick extra tools (Laser / Select Box / Save Preset) */}
                <div className="pt-2 border-t border-slate-200 dark:border-[#2A3244] space-y-2">
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectTool('select')}
                      className={`py-1 rounded text-[11px] font-medium ${
                        activeTool === 'select'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-[#222938] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Select
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTool('partial-eraser')}
                      className="py-1 rounded text-[11px] font-medium bg-slate-100 dark:bg-[#222938] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2C3546]"
                    >
                      Part Erase
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectTool('laser')}
                      className={`py-1 rounded text-[11px] font-medium ${
                        activeTool === 'laser'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-[#222938] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Laser
                    </button>
                  </div>

                  {/* Quick Pen Presets */}
                  <div className="flex items-center gap-1 flex-wrap">
                    {penPresets.slice(0, 6).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectPreset(p)}
                        title={p.name}
                        className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                          activePresetId === p.id
                            ? 'ring-2 ring-blue-500 border-white'
                            : 'border-slate-300 dark:border-[#3A435B]'
                        }`}
                        style={{ backgroundColor: p.color, opacity: Math.max(0.45, p.opacity) }}
                      />
                    ))}
                  </div>

                  <div className="flex gap-1">
                    <input
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Save pen preset..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newPresetName.trim()) {
                          onSavePreset(newPresetName.trim());
                          setNewPresetName('');
                        }
                      }}
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-100 dark:bg-[#11151D] border border-slate-200 dark:border-[#2A3244] text-[11px] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newPresetName.trim()) {
                          onSavePreset(newPresetName.trim());
                          setNewPresetName('');
                        }
                      }}
                      className="px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-medium"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </>
            )}
              </>
            )}
          </div>
        </>
      )}

      {/* MAIN CONCEPTS-STYLE RADIAL TOOL WHEEL (press & hold to move anywhere!) */}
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
        <svg viewBox={`0 0 ${W} ${W}`} className="w-full h-full drop-shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
          {/* Outer dark translucent disc backing */}
          <circle
            cx={cx}
            cy={cy}
            r={rOut + 2}
            className={`fill-slate-100/95 dark:fill-[#1A2029]/95 transition-colors ${
              isDraggingWheel ? 'stroke-blue-500' : 'stroke-slate-300 dark:stroke-[#2D3646]'
            }`}
            strokeWidth={isDraggingWheel ? 2 : 1}
          />

          {/* 8 Radial Tool Wedges */}
          {slots.map((slot, idx) => {
            const [sA, eA] = slotAngles[idx];
            const midA = (sA + eA) / 2;
            const iconRadius = slot.sizeLabel ? rIn + 17.5 : (rIn + rOut) / 2;
            const iconPt = polarToCartesian(cx, cy, iconRadius, midA);
            const isActive =
              activeTool === slot.tool ||
              (slot.id === 'slot-eraser' && isEraserActive) ||
              (slot.tool === 'lasso' && activeTool === 'select');

            return (
              <g
                key={slot.id}
                className="cursor-pointer group"
                onClick={() => {
                  if (isActive) {
                    setActivePopover((v) => (v === 'all' ? null : 'all'));
                  } else {
                    onSelectTool(slot.tool);
                  }
                }}
              >
                <path
                  d={wedgePath(cx, cy, rIn, rOut, sA, eA)}
                  className={
                    isActive
                      ? 'fill-[#F5F5F0] dark:fill-[#F5F4EE] transition-colors'
                      : 'fill-white/90 dark:fill-[#222A35] hover:fill-slate-200 dark:hover:fill-[#2C3645] transition-colors'
                  }
                  stroke="rgba(15,23,42,0.28)"
                  strokeWidth={0.8}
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
                        ? 'fill-slate-900 font-mono pointer-events-none'
                        : 'fill-slate-500 dark:fill-slate-400 font-mono pointer-events-none'
                    }
                  >
                    {isActive ? formatSlotWidth(displaySize) : slot.sizeLabel}
                  </text>
                )}
                {/* Icon positioned inside wedge via foreignObject */}
                <foreignObject
                  x={iconPt.x - 8.5}
                  y={iconPt.y - 8.5}
                  width={17}
                  height={17}
                  className="pointer-events-none overflow-visible"
                >
                  <div className="w-full h-full flex items-center justify-center">
                    {(() => {
                      const Icon = slot.id === 'slot-eraser' ? Eraser : toolIconFor(slot.tool);
                      return (
                        <Icon
                          className={`w-4 h-4 ${
                            isActive
                              ? 'text-slate-900'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        />
                      );
                    })()}
                  </div>
                </foreignObject>
                <title>{slot.label}</title>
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
              className="fill-slate-200/80 dark:fill-[#1F2631] hover:fill-slate-300 dark:hover:fill-[#2C3645] transition-colors"
              stroke="rgba(15,23,42,0.28)"
              strokeWidth={0.8}
            />
            {(() => {
              const p = polarToCartesian(cx, cy, (rIn + rOut) / 2, (undoArc[0] + undoArc[1]) / 2);
              return (
                <foreignObject x={p.x - 8.5} y={p.y - 8.5} width={17} height={17} className="pointer-events-none">
                  <div className="w-full h-full flex items-center justify-center">
                    <Undo2 className="w-4 h-4 text-slate-700 dark:text-slate-200" />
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
              className="fill-slate-200/80 dark:fill-[#1F2631] hover:fill-slate-300 dark:hover:fill-[#2C3645] transition-colors"
              stroke="rgba(15,23,42,0.28)"
              strokeWidth={0.8}
            />
            {(() => {
              const p = polarToCartesian(cx, cy, (rIn + rOut) / 2, (redoArc[0] + redoArc[1]) / 2);
              return (
                <foreignObject x={p.x - 8.5} y={p.y - 8.5} width={17} height={17} className="pointer-events-none">
                  <div className="w-full h-full flex items-center justify-center">
                    <Redo2 className="w-4 h-4 text-slate-700 dark:text-slate-200" />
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
            className="fill-slate-200 dark:fill-[#2C3542] stroke-slate-300 dark:stroke-[#3A4556]"
            strokeWidth={1}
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
          className={`absolute top-[60px] left-1/2 -translate-x-1/2 px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold leading-none transition-colors whitespace-nowrap ${
            activePopover === 'width'
              ? 'bg-blue-600/20 text-blue-600 dark:text-blue-400'
              : 'text-slate-800 dark:text-slate-100 hover:bg-black/10 dark:hover:bg-white/10'
          }`}
        >
          {displaySize.toFixed(1)}
        </button>

        {/* Center Color Circle Button -> Blooms Radial COPIC/HSL/RGB Color Fan! */}
        <button
          type="button"
          onClick={() => {
            setActivePopover(null);
            setColorFanOpen((v) => !v);
          }}
          title="Open color palette (COPIC, HSL, RGB)"
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full border-2 transition-transform hover:scale-110 shadow-md ${
            colorFanOpen ? 'border-blue-500 scale-110' : 'border-white/90 dark:border-slate-200/80'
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
          className={`absolute top-[134px] left-[64px] w-[42px] py-0.5 rounded text-center text-[10px] font-mono tabular-nums font-semibold leading-none transition-colors whitespace-nowrap ${
            activePopover === 'smoothness'
              ? 'bg-blue-600/20 text-blue-600 dark:text-blue-400'
              : 'text-slate-700 dark:text-slate-200 hover:text-blue-400 hover:bg-black/10 dark:hover:bg-white/10'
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
          className={`absolute top-[134px] right-[64px] w-[42px] py-0.5 rounded text-center text-[10px] font-mono tabular-nums font-semibold leading-none transition-colors whitespace-nowrap ${
            activePopover === 'opacity'
              ? 'bg-blue-600/20 text-blue-600 dark:text-blue-400'
              : 'text-slate-700 dark:text-slate-200 hover:text-blue-400 hover:bg-black/10 dark:hover:bg-white/10'
          }`}
        >
          {Math.round(opacity * 100)}%
        </button>
      </div>
    </div>
  );
});
