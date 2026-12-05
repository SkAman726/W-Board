import React, { useState } from 'react';
import {
  Bug,
  Check,
  ChevronDown,
  Coffee,
  Copy,
  Download,
  FilePlus2,
  Grid3X3,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  Lock,
  Magnet,
  Maximize2,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Shapes,
  Sliders,
  Sun,
  Unlock,
  X,
} from 'lucide-react';
import type { PageMeta, PolygonConfig, ShapeFillPattern, ShapeType, ThemeMode } from '../types';
import { PAPER_STYLE_OPTIONS, PaperPatternPreviewSvg } from './PaperPatternPreview';

const PAPER_BG_SWATCHES = ['#1A221F', '#121716', '#F5F0E6', '#FFFFFF'];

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
}> = ({
  shape,
  polygonSides = 6,
  polygonAngleDeg = 0,
  fillPattern = 'solid',
}) => {
  const isClosed = shape !== 'line' && shape !== 'arrow';
  const showHatch = isClosed && (fillPattern === 'hatch' || fillPattern === 'cross-hatch');
  const patternId = `shape-hatch-${shape}-${fillPattern}`;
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

interface MinimalTopBarProps {
  activePage: PageMeta | null;
  zoom: number;
  zoomLocked: boolean;
  theme: ThemeMode;
  manualShapeType: ShapeType;
  polygonConfig: PolygonConfig;
  shapeFillPattern: ShapeFillPattern;
  isShapeToolActive: boolean;
  onGoHome: () => void;
  onTogglePagesDrawer: () => void;
  onRenamePageTitle: (title: string) => void;
  onUpdatePaper: (patch: Partial<Pick<PageMeta, 'paperStyle' | 'backgroundColor'>>) => void;
  snapToGrid: boolean;
  onToggleSnapToGrid: () => void;
  onSelectManualShape: (shape: ShapeType) => void;
  onUpdatePolygonConfig: (next: PolygonConfig) => void;
  onChangeShapeFillPattern: (pattern: ShapeFillPattern) => void;
  onTriggerImageUpload: () => void;
  onSelectZoom: (scale: number) => void;
  onZoomReset: () => void;
  onToggleZoomLock: () => void;
  onFitToContent: () => void;
  onCreatePage: () => void;
  onOpenExport: () => void;
  onOpenDrawingSettings: () => void;
  onOpenShortcuts: () => void;
  onToggleTheme: () => void;
  onToggleFullscreen: () => void;
  shapeDebugMode: boolean;
  onToggleShapeDebugMode: () => void;
  hasUpdateAvailable?: boolean;
  updateVersionLabel?: string;
  onOpenUpdates: () => void;
}

const ZOOM_PRESETS = [0.15, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5];

const UPI_ID = 'skaman726@axl';
const COFFEE_QR_SRC = '/assets/aistudio/image_1bcd846e.png';

export const MinimalTopBar: React.FC<MinimalTopBarProps> = React.memo(({
  activePage,
  zoom,
  zoomLocked,
  theme,
  manualShapeType,
  polygonConfig,
  shapeFillPattern,
  isShapeToolActive,
  onGoHome,
  onTogglePagesDrawer,
  onRenamePageTitle,
  onUpdatePaper,
  snapToGrid,
  onToggleSnapToGrid,
  onSelectManualShape,
  onUpdatePolygonConfig,
  onChangeShapeFillPattern,
  onTriggerImageUpload,
  onSelectZoom,
  onZoomReset,
  onToggleZoomLock,
  onFitToContent,
  onCreatePage,
  onOpenExport,
  onOpenDrawingSettings,
  onOpenShortcuts,
  onToggleTheme,
  onToggleFullscreen,
  shapeDebugMode,
  onToggleShapeDebugMode,
  hasUpdateAvailable = false,
  updateVersionLabel,
  onOpenUpdates,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [sidesDraft, setSidesDraft] = useState(String(polygonConfig.sides));
  const [paperMenuOpen, setPaperMenuOpen] = useState(false);
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [coffeeModalOpen, setCoffeeModalOpen] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);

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

  const commitTitle = () => {
    if (activePage && titleDraft.trim() && titleDraft.trim() !== activePage.title) {
      onRenamePageTitle(titleDraft.trim());
    }
    setEditingTitle(false);
  };

  return (
    <header className="relative z-40 h-10 shrink-0 px-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-[#FCFBF8]/95 dark:bg-[#19211F]/95 border-b border-[#DFD7C5] dark:border-[#26322E] select-none">
      {/* Left: Home Gallery + Hamburger for Pages + Active Page Title + Quick Paper/Shape/Image icons */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onGoHome}
          title="Back to Home Gallery"
          className="p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors shrink-0"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePagesDrawer}
          title="Notebooks & Pages"
          className="p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        {activePage ? (
          editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              className="px-2 py-0.5 text-xs font-semibold rounded bg-[#EFE9DC] dark:bg-[#141A18] text-[#1A2420] dark:text-[#F5F0E6] border border-[#7F8C6A] outline-none w-40"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(activePage.title);
                setEditingTitle(true);
              }}
              title="Click to rename page"
              className="text-xs font-semibold text-[#1A2420] dark:text-[#F5F0E6] hover:text-[#1E3B2F] dark:hover:text-[#C8B48A] px-1.5 py-1 rounded truncate max-w-[180px] transition-colors"
            >
              {activePage.title}
            </button>
          )
        ) : (
          <span className="text-xs font-semibold text-[#1A2420] dark:text-[#F5F0E6] px-1.5">
            W Board
          </span>
        )}

        <span className="w-px h-4 bg-[#DFD7C5] dark:bg-[#2C3934] mx-0.5" />

        {/* Paper Grid/Ruled/Dot/Blank & Background Color Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setPaperMenuOpen((v) => !v);
              setShapeMenuOpen(false);
              setZoomMenuOpen(false);
              setSettingsMenuOpen(false);
            }}
            title={
              snapToGrid && activePage && activePage.paperStyle !== 'blank'
                ? 'Paper pattern & background (Snap to Grid ON)'
                : 'Paper pattern & background'
            }
            className={`relative p-1.5 rounded-md transition-colors ${
              paperMenuOpen
                ? 'bg-[#E6DEC9] dark:bg-[#293632] text-[#1A2420] dark:text-[#F5F0E6]'
                : snapToGrid && activePage && activePage.paperStyle !== 'blank'
                  ? 'bg-[#1E3B2F]/12 dark:bg-[#C8B48A]/15 text-[#1E3B2F] dark:text-[#C8B48A]'
                  : 'text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            {snapToGrid && activePage && activePage.paperStyle !== 'blank' && (
              <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[#7F8C6A] dark:bg-[#C8B48A]" />
            )}
          </button>

          {paperMenuOpen && activePage && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setPaperMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-60 p-3 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#647268] dark:text-[#96A29A]">Paper Style</div>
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
                            ? 'bg-[#1E3B2F]/12 dark:bg-[#C8B48A]/18 border-[#1E3B2F] dark:border-[#C8B48A] ring-1 ring-[#1E3B2F]/35 dark:ring-[#C8B48A]/45'
                            : 'bg-[#F5F0E6] dark:bg-[#232F2B] border-[#DFD7C5] dark:border-[#32413B] hover:bg-[#EAE2D1] dark:hover:bg-[#2B3A35]'
                        }`}
                      >
                        <PaperPatternPreviewSvg styleId={st.id} dark={theme === 'dark'} className="w-full h-8" />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Snap to Grid toggle */}
                {activePage.paperStyle !== 'blank' && (
                  <button
                    type="button"
                    onClick={onToggleSnapToGrid}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                      snapToGrid
                        ? 'bg-[#1E3B2F]/10 dark:bg-[#7F8C6A]/18 border-[#7F8C6A]/45 text-[#1E3B2F] dark:text-[#DFCFA8]'
                        : 'bg-[#F5F0E6] dark:bg-[#232F2B] border-[#DFD7C5] dark:border-[#32413B] text-[#45534B] dark:text-[#C5CFC8] hover:bg-[#EAE2D1] dark:hover:bg-[#2B3A35]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Magnet className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[11px] font-medium leading-tight">Snap to Grid</span>
                    </span>
                    <span
                      className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        snapToGrid ? 'bg-[#7F8C6A] justify-end' : 'bg-[#CFC6B2] dark:bg-[#384741] justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-[#FCFBF8] shadow-sm" />
                    </span>
                  </button>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#647268] dark:text-[#96A29A]">Canvas Color</div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {PAPER_BG_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          title={hex}
                          aria-label={`Canvas color ${hex}`}
                          onClick={() => onUpdatePaper({ backgroundColor: hex })}
                          className={`w-7 h-7 rounded-md border border-[#CFC6B2] dark:border-[#3A4A44] transition-transform hover:scale-105 ${
                            activePage.backgroundColor.toUpperCase() === hex.toUpperCase()
                              ? 'ring-2 ring-[#C8B48A] ring-offset-1 ring-offset-[#FCFBF8] dark:ring-offset-[#1C2522]'
                              : ''
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <label
                      title="Custom canvas color"
                      aria-label="Custom canvas color"
                      className={`relative w-7 h-7 rounded-full cursor-pointer shrink-0 flex items-center justify-center transition-transform hover:scale-105 bg-[conic-gradient(from_0deg,#EF4444,#F59E0B,#EAB308,#22C55E,#06B6D4,#3B82F6,#A855F7,#EC4899,#EF4444)] shadow-sm ${
                        !PAPER_BG_SWATCHES.some(
                          (hex) => hex.toUpperCase() === activePage.backgroundColor.toUpperCase()
                        )
                          ? 'ring-2 ring-[#C8B48A] ring-offset-1 ring-offset-[#FCFBF8] dark:ring-offset-[#1C2522]'
                          : 'border border-white/60 dark:border-[#141918]/60'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/90 shadow-inner pointer-events-none"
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
            </>
          )}
        </div>

        {/* Manual Shape Picker Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShapeMenuOpen((v) => !v);
              setPaperMenuOpen(false);
              setZoomMenuOpen(false);
              setSettingsMenuOpen(false);
            }}
            title="Draw manual shape"
            className={`p-1.5 rounded-md transition-colors ${
              isShapeToolActive || shapeMenuOpen
                ? 'bg-[#1E3B2F]/12 dark:bg-[#C8B48A]/15 text-[#1E3B2F] dark:text-[#C8B48A]'
                : 'text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
            }`}
          >
            <Shapes className="w-3.5 h-3.5" />
          </button>

          {shapeMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setShapeMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-60 p-2.5 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl space-y-2.5 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  {MANUAL_SHAPES.map((s) => {
                    const isPolygonTile = s.id === 'polygon';
                    const tileActive = isShapeToolActive && manualShapeType === s.id;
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
                          if (!isPolygonTile) {
                            setShapeMenuOpen(false);
                          }
                        }}
                        className={`relative h-12 rounded-lg flex items-center justify-center transition-colors ${
                          tileActive
                            ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918] shadow-sm'
                            : 'bg-[#F5F0E6] dark:bg-[#232F2B] text-[#45534B] dark:text-[#D5DCD6] hover:bg-[#EAE2D1] dark:hover:bg-[#2C3B36]'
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
                            className={`absolute bottom-1 right-1.5 text-[9px] font-sans tabular-nums font-bold leading-none ${
                              tileActive ? 'text-[#F5F0E6]/90 dark:text-[#141918]/90' : 'text-[#647268] dark:text-[#96A29A]'
                            }`}
                          >
                            {polygonConfig.sides}n
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Inside Fill Design: Outline / Hatching / Cross-Hatch */}
                <div className="pt-2 border-t border-[#DFD7C5] dark:border-[#2C3934] space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-[#647268] dark:text-[#96A29A]">
                    <span>Inside Design</span>
                    <span className="normal-case text-[10px] text-[#7F8C6A]">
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
                    ).map((opt) => {
                      const active = shapeFillPattern === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeShapeFillPattern(opt.id)}
                          className={`flex items-center justify-center gap-1.5 py-1.5 px-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                            active
                              ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918] shadow-sm'
                              : 'bg-[#F5F0E6] dark:bg-[#232F2B] text-[#45534B] dark:text-[#C5CFC8] hover:bg-[#EAE2D1] dark:hover:bg-[#2E3E38]'
                          }`}
                        >
                          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                            <rect x="1.5" y="1.5" width="13" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
                            {opt.id !== 'solid' && (
                              <>
                                <line x1="2" y1="9" x2="9" y2="2" stroke="currentColor" strokeWidth="1.15" />
                                <line x1="2" y1="14" x2="14" y2="2" stroke="currentColor" strokeWidth="1.15" />
                                <line x1="7" y1="14" x2="14" y2="7" stroke="currentColor" strokeWidth="1.15" />
                              </>
                            )}
                            {opt.id === 'cross-hatch' && (
                              <>
                                <line x1="7" y1="2" x2="14" y2="9" stroke="currentColor" strokeWidth="1.15" />
                                <line x1="2" y1="2" x2="14" y2="14" stroke="currentColor" strokeWidth="1.15" />
                                <line x1="2" y1="7" x2="9" y2="14" stroke="currentColor" strokeWidth="1.15" />
                              </>
                            )}
                          </svg>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom N-gon Settings */}
                {manualShapeType === 'polygon' && (
                  <div className="pt-2.5 border-t border-[#DFD7C5] dark:border-[#2C3934] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
                        {getPolygonName(polygonConfig.sides)}
                      </span>
                      <span className="text-[10px] font-sans tabular-nums text-[#7F8C6A]">3–24</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#647268] dark:text-[#96A29A]">Sides</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPolygonSides(polygonConfig.sides - 1)}
                          className="w-6 h-6 rounded-md bg-[#EFE9DC] dark:bg-[#232F2B] hover:bg-[#E4DCCB] dark:hover:bg-[#2E3E38] font-semibold text-[#1A2420] dark:text-[#F5F0E6]"
                          aria-label="Decrease sides"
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
                            setPolygonSides(Number.isFinite(val) && sidesDraft !== '' ? val : polygonConfig.sides);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const val = Number(sidesDraft);
                              setPolygonSides(Number.isFinite(val) && sidesDraft !== '' ? val : polygonConfig.sides);
                            }
                          }}
                          className="w-12 h-6 text-center rounded-md bg-[#F5F0E6] dark:bg-[#141A18] border border-[#DFD7C5] dark:border-[#32413B] font-sans tabular-nums text-xs text-[#1A2420] dark:text-[#F5F0E6] outline-none focus:border-[#7F8C6A]"
                          aria-label="Number of polygon sides"
                        />
                        <button
                          type="button"
                          onClick={() => setPolygonSides(polygonConfig.sides + 1)}
                          className="w-6 h-6 rounded-md bg-[#EFE9DC] dark:bg-[#232F2B] hover:bg-[#E4DCCB] dark:hover:bg-[#2E3E38] font-semibold text-[#1A2420] dark:text-[#F5F0E6]"
                          aria-label="Increase sides"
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
                          title={getPolygonName(n)}
                          onClick={() => setPolygonSides(n)}
                          className={`py-1 rounded font-sans tabular-nums text-[11px] font-medium transition-colors ${
                            polygonConfig.sides === n
                              ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                              : 'bg-[#F5F0E6] dark:bg-[#232F2B] text-[#45534B] dark:text-[#C5CFC8] hover:bg-[#EAE2D1] dark:hover:bg-[#2E3E38]'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#647268] dark:text-[#96A29A]">
                        <span>Rotation</span>
                        <span className="font-sans tabular-nums text-[#1A2420] dark:text-[#F5F0E6]">
                          {polygonConfig.angleDeg}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={180}
                        step={5}
                        value={polygonConfig.angleDeg}
                        onChange={(e) =>
                          onUpdatePolygonConfig({
                            ...polygonConfig,
                            angleDeg: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#7F8C6A]"
                      />
                    </div>

                    <label className="flex items-center justify-between text-[11px] text-[#45534B] dark:text-[#C5CFC8] cursor-pointer">
                      <span>Equal sides</span>
                      <input
                        type="checkbox"
                        checked={polygonConfig.regular}
                        onChange={(e) =>
                          onUpdatePolygonConfig({
                            ...polygonConfig,
                            regular: e.target.checked,
                          })
                        }
                        className="accent-[#7F8C6A]"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectManualShape('polygon');
                        setShapeMenuOpen(false);
                      }}
                      className="w-full py-1.5 rounded-lg bg-[#1E3B2F] dark:bg-[#C8B48A] hover:opacity-90 text-[#F5F0E6] dark:text-[#141918] font-medium text-[11px] transition-opacity"
                    >
                      Draw {getPolygonName(polygonConfig.sides)}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Insert Image */}
        <button
          type="button"
          onClick={onTriggerImageUpload}
          title="Insert image"
          className="p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
        >
          <ImageIcon className="w-3.5 h-3.5" />
        </button>

        {/* New Page */}
        <button
          type="button"
          onClick={onCreatePage}
          title="New page"
          aria-label="New page"
          className="p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center: Warm Sand "Buy me a coffee" Pill */}
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={() => {
            setCoffeeModalOpen(true);
            setPaperMenuOpen(false);
            setShapeMenuOpen(false);
            setZoomMenuOpen(false);
            setSettingsMenuOpen(false);
          }}
          title="Support with a coffee"
          className="flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-medium bg-[#D5C198] hover:bg-[#E0CEA8] dark:bg-[#D5C198] dark:hover:bg-[#E0CEA8] text-[#141918] border border-[#BFA87C]/60 transition-colors whitespace-nowrap shadow-xs"
        >
          <Coffee className="w-3.5 h-3.5 text-[#1E3B2F] shrink-0" />
          <span>Buy me a coffee</span>
        </button>
      </div>

      {/* Right: Zoom % Dropdown + Zoom Lock, Export/Import, Settings gear, Fullscreen */}
      <div className="flex items-center justify-end gap-1 shrink-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setZoomMenuOpen((v) => !v);
              setPaperMenuOpen(false);
              setShapeMenuOpen(false);
              setSettingsMenuOpen(false);
            }}
            onDoubleClick={(e) => {
              e.preventDefault();
              setZoomMenuOpen(false);
              onZoomReset();
            }}
            title={
              zoomLocked
                ? 'Zoom is locked (unlock to change zoom)'
                : 'Click for zoom presets · Double-click to reset to 100%'
            }
            className={`relative z-40 flex items-center gap-1 px-2 py-1 rounded text-xs font-sans font-medium tabular-nums whitespace-nowrap transition-colors ${
              zoomLocked
                ? 'text-[#1E3B2F] dark:text-[#C8B48A] bg-[#C8B48A]/20'
                : zoomMenuOpen
                  ? 'bg-[#E6DEC9] dark:bg-[#293632] text-[#1A2420] dark:text-[#F5F0E6]'
                  : 'text-[#546259] dark:text-[#D3DBD5] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
            }`}
          >
            <span>{Math.round(zoom * 100)}%</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {zoomMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setZoomMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-36 p-1 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl text-xs space-y-0.5">
                {ZOOM_PRESETS.map((preset) => {
                  const pct = Math.round(preset * 100);
                  const isCurrent = Math.abs(zoom - preset) < 0.015;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        onSelectZoom(preset);
                        setZoomMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg font-sans tabular-nums transition-colors ${
                        isCurrent
                          ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918] font-semibold'
                          : 'text-[#2C3A33] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
                      }`}
                    >
                      <span>{pct}%</span>
                      {isCurrent && <Check className="w-3 h-3" />}
                    </button>
                  );
                })}
                <div className="border-t border-[#E5DEC9] dark:border-[#283530] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onFitToContent();
                    setZoomMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[#2C3A33] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] transition-colors whitespace-nowrap"
                >
                  <span>Fit to Content</span>
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleZoomLock}
          title={zoomLocked ? 'Unlock page zoom' : 'Lock page zoom'}
          aria-label={zoomLocked ? 'Unlock page zoom' : 'Lock page zoom'}
          aria-pressed={zoomLocked}
          className={`p-1.5 rounded-md transition-colors ${
            zoomLocked
              ? 'bg-[#C8B48A]/20 text-[#1E3B2F] dark:text-[#C8B48A] hover:bg-[#C8B48A]/30'
              : 'text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
          }`}
        >
          {zoomLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          title="Export PNG / PDF / Backup or Import PDF"
          className="p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setSettingsMenuOpen((v) => !v);
              setPaperMenuOpen(false);
              setShapeMenuOpen(false);
              setZoomMenuOpen(false);
            }}
            title={hasUpdateAvailable ? 'Settings (Update available)' : 'Settings'}
            className="relative p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            {hasUpdateAvailable && (
              <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-[#C8B48A] ring-2 ring-[#FCFBF8] dark:ring-[#19211F]" />
            )}
          </button>

          {settingsMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setSettingsMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-52 p-1.5 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenDrawingSettings();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 font-medium text-[#1A2420] dark:text-[#F5F0E6] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E] transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5 text-[#7F8C6A] dark:text-[#C8B48A]" />
                  Drawing Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenUpdates();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 font-medium text-[#1A2420] dark:text-[#F5F0E6] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E] transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <RefreshCw className={`w-3.5 h-3.5 ${hasUpdateAvailable ? 'text-[#C8B48A]' : 'text-[#7F8C6A]'}`} />
                    Updates
                  </span>
                  {hasUpdateAvailable ? (
                    <span className="text-[11px] font-sans tabular-nums font-medium text-[#1E3B2F] dark:text-[#C8B48A]">
                      {updateVersionLabel ? `v${updateVersionLabel}` : 'New'}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#7A877E]">Check</span>
                  )}
                </button>
                <div className="h-px bg-[#E5DEC9] dark:bg-[#2B3733] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onToggleTheme();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 text-[#36443D] dark:text-[#D5DCD6] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E] transition-colors"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#C8B48A]" /> : <Moon className="w-3.5 h-3.5 text-[#1E3B2F]" />}
                  {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenShortcuts();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 text-[#36443D] dark:text-[#D5DCD6] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E] transition-colors"
                >
                  <Keyboard className="w-3.5 h-3.5 text-[#7F8C6A]" />
                  Shortcuts
                </button>
                <div className="h-px bg-[#E5DEC9] dark:bg-[#2B3733] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onToggleShapeDebugMode();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-[#36443D] dark:text-[#D5DCD6] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E] transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Bug className="w-3.5 h-3.5 text-[#C8B48A]" />
                    Shape Debug
                  </span>
                  <span className="text-[11px] font-sans font-medium text-[#7F8C6A] dark:text-[#C8B48A]">
                    {shapeDebugMode ? 'On' : 'Off'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen"
          className="p-1.5 rounded-md text-[#546259] dark:text-[#B8C2BB] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Buy me a coffee QR Modal */}
      {coffeeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCoffeeModalOpen(false);
          }}
        >
          <div className="w-full max-w-xs rounded-2xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl p-5 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
                <span className="w-7 h-7 rounded-lg bg-[#C8B48A]/20 text-[#1E3B2F] dark:text-[#C8B48A] flex items-center justify-center">
                  <Coffee className="w-4 h-4" />
                </span>
                <span>Buy me a coffee</span>
              </div>
              <button
                type="button"
                onClick={() => setCoffeeModalOpen(false)}
                title="Close"
                className="p-1 rounded-lg text-[#7A877E] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] hover:bg-[#EFE9DC] dark:hover:bg-[#26332E] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mx-auto w-fit p-3 rounded-2xl bg-white border border-[#DFD7C5] shadow-sm">
              <img
                src={COFFEE_QR_SRC}
                alt="UPI QR Code for Buy me a coffee"
                className="w-56 h-56 object-contain block rounded-lg"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#647268] dark:text-[#96A29A]">
                UPI ID
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F5F0E6] dark:bg-[#141A18] border border-[#DFD7C5] dark:border-[#2B3733]">
                <span className="font-mono text-xs font-medium text-[#1A2420] dark:text-[#F5F0E6] select-all truncate">
                  {UPI_ID}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                    upiCopied
                      ? 'bg-[#7F8C6A] text-[#141918]'
                      : 'bg-[#FCFBF8] dark:bg-[#24312C] text-[#1A2420] dark:text-[#F5F0E6] border border-[#DFD7C5] dark:border-[#364740] hover:bg-[#EFE9DC] dark:hover:bg-[#2E3E38]'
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
    </header>
  );
});
