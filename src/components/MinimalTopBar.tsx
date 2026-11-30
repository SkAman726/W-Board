import React, { useState } from 'react';
import {
  Bug,
  Check,
  Coffee,
  Copy,
  Download,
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
  Search,
  Settings,
  Shapes,
  Sliders,
  Sun,
  Unlock,
  X,
} from 'lucide-react';
import type { PageMeta, PaperStyle, PolygonConfig, ShapeType, ThemeMode } from '../types';

const PAPER_BG_SWATCHES = ['#1C2126', '#0E1117', '#FFFFFF', '#FAF8F5'];

const PAPER_STYLES: Array<{ id: PaperStyle; label: string }> = [
  { id: 'ruled', label: 'Ruled Paper' },
  { id: 'dot', label: 'Dot Grid' },
  { id: 'grid', label: 'Square Grid' },
  { id: 'blank', label: 'Blank Paper' },
];

const PaperPatternPreviewSvg: React.FC<{ style: PaperStyle }> = ({ style }) => {
  return (
    <svg viewBox="0 0 64 36" className="w-full h-full" aria-hidden="true">
      {style === 'ruled' && (
        <>
          <line x1="14" y1="3" x2="14" y2="33" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
          <line x1="6" y1="9" x2="58" y2="9" stroke="currentColor" strokeOpacity="0.8" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="6" y1="15.5" x2="58" y2="15.5" stroke="currentColor" strokeOpacity="0.8" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="6" y1="22" x2="58" y2="22" stroke="currentColor" strokeOpacity="0.8" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="6" y1="28.5" x2="58" y2="28.5" stroke="currentColor" strokeOpacity="0.8" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {style === 'dot' && (
        <>
          {[10, 21, 32, 43, 54].map((x) =>
            [8, 18, 28].map((y) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="1.45" fill="currentColor" fillOpacity="0.85" />
            ))
          )}
        </>
      )}
      {style === 'grid' && (
        <>
          {[12, 22, 32, 42, 52].map((x) => (
            <line key={`v-${x}`} x1={x} y1="4" x2={x} y2="32" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1" />
          ))}
          {[9, 18, 27].map((y) => (
            <line key={`h-${y}`} x1="6" y1={y} x2="58" y2={y} stroke="currentColor" strokeOpacity="0.65" strokeWidth="1" />
          ))}
        </>
      )}
      {style === 'blank' && (
        <>
          <path
            d="M21 5 H37 L43 11 V31 H21 Z"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.75"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path
            d="M37 5 V11 H43"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.75"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
};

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

const ShapePreviewSvg: React.FC<{ shape: ShapeType; polygonSides?: number; polygonAngleDeg?: number }> = ({
  shape,
  polygonSides = 6,
  polygonAngleDeg = 0,
}) => {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  return (
    <svg viewBox="0 0 28 28" className="w-6 h-6" aria-hidden="true">
      {shape === 'line' && <line x1="5" y1="23" x2="23" y2="5" {...common} />}
      {shape === 'arrow' && (
        <>
          <line x1="5" y1="23" x2="22" y2="6" {...common} />
          <polyline points="14,6 22,6 22,14" {...common} />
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
  isShapeToolActive: boolean;
  onGoHome: () => void;
  onTogglePagesDrawer: () => void;
  onRenamePageTitle: (title: string) => void;
  onUpdatePaper: (patch: Partial<Pick<PageMeta, 'paperStyle' | 'backgroundColor'>>) => void;
  snapToGrid: boolean;
  onToggleSnapToGrid: () => void;
  onSelectManualShape: (shape: ShapeType) => void;
  onUpdatePolygonConfig: (next: PolygonConfig) => void;
  onTriggerImageUpload: () => void;
  onZoomReset: () => void;
  onToggleZoomLock: () => void;
  onFitToContent: () => void;
  onOpenSearch: () => void;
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

const UPI_ID = 'skaman726@axl';
const COFFEE_QR_SRC = '/assets/aistudio/image_1bcd846e.png';

export const MinimalTopBar: React.FC<MinimalTopBarProps> = React.memo(({
  activePage,
  zoom,
  zoomLocked,
  theme,
  manualShapeType,
  polygonConfig,
  isShapeToolActive,
  onGoHome,
  onTogglePagesDrawer,
  onRenamePageTitle,
  onUpdatePaper,
  snapToGrid,
  onToggleSnapToGrid,
  onSelectManualShape,
  onUpdatePolygonConfig,
  onTriggerImageUpload,
  onZoomReset,
  onToggleZoomLock,
  onFitToContent,
  onOpenSearch,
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
    <header className="relative z-40 h-10 shrink-0 px-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-white/95 dark:bg-[#171B22]/95 border-b border-slate-200 dark:border-[#242A35] select-none">
      {/* Left: Home Gallery + Hamburger for Pages + Active Page Title + Quick Paper/Shape/Image icons */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onGoHome}
          title="Back to Home Gallery"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors shrink-0"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePagesDrawer}
          title="Notebooks & Pages"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors shrink-0"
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
              className="px-2 py-0.5 text-xs font-medium rounded bg-slate-100 dark:bg-[#232934] text-slate-900 dark:text-white border border-blue-500 outline-none w-40"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(activePage.title);
                setEditingTitle(true);
              }}
              title="Click to rename page"
              className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-500 px-1.5 py-1 rounded truncate max-w-[180px] transition-colors"
            >
              {activePage.title}
            </button>
          )
        ) : (
          <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 px-1.5">
            W Board
          </span>
        )}

        <span className="w-px h-4 bg-slate-200 dark:bg-[#2A313E] mx-0.5" />

        {/* Paper Grid/Ruled/Dot/Blank & Background Color Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setPaperMenuOpen((v) => !v);
              setShapeMenuOpen(false);
              setSettingsMenuOpen(false);
            }}
            title={
              snapToGrid && activePage && activePage.paperStyle !== 'blank'
                ? 'Paper pattern & background (Snap to Grid ON)'
                : 'Paper pattern & background'
            }
            className={`relative p-1.5 rounded-md transition-colors ${
              paperMenuOpen
                ? 'bg-slate-200 dark:bg-[#2A3241] text-slate-900 dark:text-white'
                : snapToGrid && activePage && activePage.paperStyle !== 'blank'
                  ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            {snapToGrid && activePage && activePage.paperStyle !== 'blank' && (
              <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-blue-500" />
            )}
          </button>

          {paperMenuOpen && activePage && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setPaperMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-60 p-3 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Infinite Paper</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PAPER_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        title={st.label}
                        aria-label={st.label}
                        onClick={() => onUpdatePaper({ paperStyle: st.id })}
                        className={`h-11 px-1.5 py-1 rounded-lg flex items-center justify-center border transition-colors ${
                          activePage.paperStyle === st.id
                            ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                            : 'bg-slate-100 dark:bg-[#232A36] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#313B4D] hover:bg-slate-200 dark:hover:bg-[#2C3444]'
                        }`}
                      >
                        <PaperPatternPreviewSvg style={st.id} />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Snap to Grid toggle (available on Ruled, Dot Grid, and Square Grid pages) */}
                {activePage.paperStyle !== 'blank' && (
                  <button
                    type="button"
                    onClick={onToggleSnapToGrid}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                      snapToGrid
                        ? 'bg-blue-600/12 border-blue-500/40 text-blue-600 dark:text-blue-400'
                        : 'bg-slate-50 dark:bg-[#232A36] border-slate-200 dark:border-[#313B4D] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#2C3444]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Magnet className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-left">
                        <span className="block text-[11px] font-semibold leading-tight">Snap to Grid</span>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                          Align shapes when moving
                        </span>
                      </span>
                    </span>
                    <span
                      className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        snapToGrid ? 'bg-blue-600 justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
                    </span>
                  </button>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Canvas Color</div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {PAPER_BG_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          title={hex}
                          aria-label={`Canvas color ${hex}`}
                          onClick={() => onUpdatePaper({ backgroundColor: hex })}
                          className={`w-7 h-7 rounded-md border border-slate-300 dark:border-[#3A4459] transition-transform hover:scale-105 ${
                            activePage.backgroundColor.toUpperCase() === hex.toUpperCase()
                              ? 'ring-2 ring-blue-500 ring-offset-1 ring-offset-white dark:ring-offset-[#1A202A]'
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
                          ? 'ring-2 ring-blue-500 ring-offset-1 ring-offset-white dark:ring-offset-[#1A202A]'
                          : 'border border-white/60 dark:border-slate-900/60'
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
              setSettingsMenuOpen(false);
            }}
            title="Draw manual shape (or just draw and hold with any pen)"
            className={`p-1.5 rounded-md transition-colors ${
              isShapeToolActive || shapeMenuOpen
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934]'
            }`}
          >
            <Shapes className="w-3.5 h-3.5" />
          </button>

          {shapeMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setShapeMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-60 p-2.5 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl space-y-2.5 text-xs">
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
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'bg-slate-50 dark:bg-[#222936] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#2B3445]'
                        }`}
                      >
                        <ShapePreviewSvg
                          shape={s.id}
                          polygonSides={polygonConfig.sides}
                          polygonAngleDeg={polygonConfig.angleDeg}
                        />
                        {isPolygonTile && (
                          <span
                            className={`absolute bottom-1 right-1.5 text-[9px] font-mono font-bold leading-none ${
                              tileActive ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {polygonConfig.sides}n
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Custom N-gon Settings (visible when N-gon is selected) */}
                {manualShapeType === 'polygon' && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-[#2A3241] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display font-semibold text-slate-800 dark:text-slate-100">
                        N-gon · {getPolygonName(polygonConfig.sides)}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">3–24 sides</span>
                    </div>

                    {/* Side Count Stepper + Number Input */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">Sides (n)</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPolygonSides(polygonConfig.sides - 1)}
                          className="w-6 h-6 rounded-md bg-slate-100 dark:bg-[#232A36] hover:bg-slate-200 dark:hover:bg-[#2E3748] font-bold text-slate-700 dark:text-slate-200"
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
                          className="w-12 h-6 text-center rounded-md bg-slate-100 dark:bg-[#131720] border border-slate-200 dark:border-[#313B4D] font-mono text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
                          aria-label="Number of polygon sides"
                        />
                        <button
                          type="button"
                          onClick={() => setPolygonSides(polygonConfig.sides + 1)}
                          className="w-6 h-6 rounded-md bg-slate-100 dark:bg-[#232A36] hover:bg-slate-200 dark:hover:bg-[#2E3748] font-bold text-slate-700 dark:text-slate-200"
                          aria-label="Increase sides"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Quick Side Presets */}
                    <div className="grid grid-cols-6 gap-1">
                      {QUICK_NGON_SIDES.map((n) => (
                        <button
                          key={n}
                          type="button"
                          title={getPolygonName(n)}
                          onClick={() => setPolygonSides(n)}
                          className={`py-1 rounded font-mono text-[11px] font-medium transition-colors ${
                            polygonConfig.sides === n
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-[#232A36] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2D3647]'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>

                    {/* Start Rotation Angle */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Rotation</span>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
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
                        className="w-full accent-blue-500"
                      />
                    </div>

                    {/* Regular (Equal Sides) Toggle */}
                    <label className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                      <span>Regular (equal sides)</span>
                      <input
                        type="checkbox"
                        checked={polygonConfig.regular}
                        onChange={(e) =>
                          onUpdatePolygonConfig({
                            ...polygonConfig,
                            regular: e.target.checked,
                          })
                        }
                        className="accent-blue-500"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectManualShape('polygon');
                        setShapeMenuOpen(false);
                      }}
                      className="w-full py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-[11px] transition-colors"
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
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors"
        >
          <ImageIcon className="w-3.5 h-3.5" />
        </button>

        {/* Search */}
        <button
          type="button"
          onClick={onOpenSearch}
          title="Search notes (Ctrl+K)"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors"
        >
          <Search className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center: Buy me a coffee button */}
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={() => {
            setCoffeeModalOpen(true);
            setPaperMenuOpen(false);
            setShapeMenuOpen(false);
            setSettingsMenuOpen(false);
          }}
          title="Support with a coffee"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/25 transition-colors whitespace-nowrap"
        >
          <Coffee className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>Buy me a coffee</span>
        </button>
      </div>

      {/* Right: Zoom % + Zoom Lock, Export/Import, Settings gear (Theme & Shortcuts), Fullscreen */}
      <div className="flex items-center justify-end gap-1 shrink-0">
        <button
          type="button"
          onClick={onZoomReset}
          onDoubleClick={onFitToContent}
          title={
            zoomLocked
              ? 'Zoom is locked (unlock to change zoom)'
              : 'Click for 100% zoom · Double-click to fit content'
          }
          className={`px-2 py-1 rounded text-xs font-mono tabular-nums whitespace-nowrap transition-colors ${
            zoomLocked
              ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934]'
          }`}
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={onToggleZoomLock}
          title={zoomLocked ? 'Unlock page zoom' : 'Lock page zoom'}
          aria-label={zoomLocked ? 'Unlock page zoom' : 'Lock page zoom'}
          aria-pressed={zoomLocked}
          className={`p-1.5 rounded-md transition-colors ${
            zoomLocked
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934]'
          }`}
        >
          {zoomLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          title="Export PNG / PDF / Backup or Import PDF"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors"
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
            }}
            title={hasUpdateAvailable ? 'Settings (Update available)' : 'Settings'}
            className="relative p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            {hasUpdateAvailable && (
              <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-blue-500 ring-2 ring-white dark:ring-[#15181C]" />
            )}
          </button>

          {settingsMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setSettingsMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-56 p-1.5 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenDrawingSettings();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#252D3B]"
                >
                  <Sliders className="w-3.5 h-3.5 text-blue-500" />
                  Drawing Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenUpdates();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#252D3B]"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className={`w-3.5 h-3.5 ${hasUpdateAvailable ? 'text-blue-500' : 'text-emerald-500'}`} />
                    Software Updates
                  </span>
                  {hasUpdateAvailable ? (
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[10px] font-semibold">
                      {updateVersionLabel ? `v${updateVersionLabel}` : 'New'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">Check</span>
                  )}
                </button>
                <div className="h-px bg-slate-200 dark:bg-[#2A3241] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onToggleTheme();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252D3B]"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenShortcuts();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252D3B]"
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  Keyboard &amp; Tablet Keys
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onFitToContent();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252D3B]"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fit View to Content
                </button>
                <div className="h-px bg-slate-200 dark:bg-[#2A3241] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onToggleShapeDebugMode();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252D3B]"
                >
                  <span className="flex items-center gap-2">
                    <Bug className="w-3.5 h-3.5 text-amber-500" />
                    Shape Debug Mode
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      shapeDebugMode ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFullscreen}
          title="Toggle Fullscreen"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Buy me a coffee QR Modal */}
      {coffeeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCoffeeModalOpen(false);
          }}
        >
          <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-[#171C24] border border-slate-200 dark:border-[#2C3545] shadow-2xl p-5 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                <span className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Coffee className="w-4 h-4" />
                </span>
                <span>Buy me a coffee</span>
              </div>
              <button
                type="button"
                onClick={() => setCoffeeModalOpen(false)}
                title="Close"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#242C3A] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mx-auto w-fit p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
              <img
                src={COFFEE_QR_SRC}
                alt="UPI QR Code for Buy me a coffee"
                className="w-56 h-56 object-contain block rounded-lg"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                UPI ID
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#11151C] border border-slate-200 dark:border-[#2A3342]">
                <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-100 select-all truncate">
                  {UPI_ID}
                </span>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                    upiCopied
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-[#202734] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#323D50] hover:bg-slate-50 dark:hover:bg-[#2A3446]'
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
