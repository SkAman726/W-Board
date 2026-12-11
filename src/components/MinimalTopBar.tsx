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
  RefreshCw,
  Settings,
  Shapes,
  Sliders,
  Unlock,
  X,
} from 'lucide-react';
import type { PageMeta, PolygonConfig, ShapeFillPattern, ShapeType, ThemeMode } from '../types';
import { getThemeDefinition, isDarkTheme } from '../lib/themes';
import { PAPER_STYLE_OPTIONS, PaperPatternPreviewSvg } from './PaperPatternPreview';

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

  const themeDef = getThemeDefinition(theme);
  const paperBgSwatches = themeDef.canvasSwatches;
  const darkTheme = isDarkTheme(theme);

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
    <header className="relative z-40 h-10 shrink-0 px-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-th-header text-th-header-fg border-b border-th-header-border select-none">
      {/* Left: Home Gallery + Hamburger for Pages + Active Page Title + Quick Paper/Shape/Image icons */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onGoHome}
          title="Back to Home Gallery"
          className="p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors shrink-0"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePagesDrawer}
          title="Notebooks & Pages"
          className="p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors shrink-0"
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
              className="px-2 py-0.5 text-xs font-semibold rounded bg-th-surface text-th-fg border border-th-border-strong outline-none w-40"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setTitleDraft(activePage.title);
                setEditingTitle(true);
              }}
              title="Click to rename page"
              className="text-xs font-semibold text-th-header-fg hover:bg-th-header-hover px-1.5 py-1 rounded truncate max-w-[180px] transition-colors"
            >
              {activePage.title}
            </button>
          )
        ) : (
          <span className="text-xs font-semibold text-th-header-fg px-1.5">
            W Board
          </span>
        )}

        <span className="w-px h-4 bg-th-header-border opacity-70 mx-0.5" />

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
                ? 'bg-th-header-hover text-th-header-fg'
                : snapToGrid && activePage && activePage.paperStyle !== 'blank'
                  ? 'bg-th-wheel-active text-th-wheel-active-fg'
                  : 'text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            {snapToGrid && activePage && activePage.paperStyle !== 'blank' && (
              <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-th-accent-2" />
            )}
          </button>

          {paperMenuOpen && activePage && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setPaperMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-60 p-3 rounded-xl bg-th-surface text-th-fg border border-th-border shadow-2xl th-card space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-th-muted">Paper Style</div>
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
                </div>

                {/* Snap to Grid toggle */}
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
                      <span className="text-[11px] font-medium leading-tight">Snap to Grid</span>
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
                      aria-label="Custom canvas color"
                      className={`relative w-7 h-7 rounded-full cursor-pointer shrink-0 flex items-center justify-center transition-transform hover:scale-105 bg-[conic-gradient(from_0deg,#EF4444,#F59E0B,#EAB308,#22C55E,#06B6D4,#3B82F6,#A855F7,#EC4899,#EF4444)] shadow-sm ${
                        !paperBgSwatches.some(
                          (hex) => hex.toUpperCase() === activePage.backgroundColor.toUpperCase()
                        )
                          ? 'ring-2 ring-th-accent ring-offset-1 ring-offset-th-surface'
                          : 'border border-th-border'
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
                ? 'bg-th-wheel-active text-th-wheel-active-fg'
                : 'text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg'
            }`}
          >
            <Shapes className="w-3.5 h-3.5" />
          </button>

          {shapeMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setShapeMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-60 p-2.5 rounded-xl bg-th-surface text-th-fg border border-th-border shadow-2xl th-card space-y-2.5 text-xs">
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
                            ? 'bg-th-accent text-th-accent-fg shadow-sm th-btn-pop'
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
                            className={`absolute bottom-1 right-1.5 text-[9px] font-sans tabular-nums font-bold leading-none ${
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

                {/* Inside Fill Design: Outline / Hatching / Cross-Hatch */}
                <div className="pt-2 border-t border-th-border space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-th-muted">
                    <span>Inside Design</span>
                    <span className="normal-case text-[10px] text-th-accent">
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
                              ? 'bg-th-accent text-th-accent-fg shadow-sm'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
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
                  <div className="pt-2.5 border-t border-th-border space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-th-fg">
                        {getPolygonName(polygonConfig.sides)}
                      </span>
                      <span className="text-[10px] font-sans tabular-nums text-th-muted">3–24</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-th-muted">Sides</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPolygonSides(polygonConfig.sides - 1)}
                          className="w-6 h-6 rounded-md bg-th-surface-2 hover:bg-th-hover font-semibold text-th-fg"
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
                          className="w-12 h-6 text-center rounded-md bg-th-bg border border-th-border font-sans tabular-nums text-xs text-th-fg outline-none focus:border-th-accent"
                          aria-label="Number of polygon sides"
                        />
                        <button
                          type="button"
                          onClick={() => setPolygonSides(polygonConfig.sides + 1)}
                          className="w-6 h-6 rounded-md bg-th-surface-2 hover:bg-th-hover font-semibold text-th-fg"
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
                              ? 'bg-th-accent text-th-accent-fg'
                              : 'bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-th-muted">
                        <span>Rotation</span>
                        <span className="font-sans tabular-nums text-th-fg">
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
                        className="w-full accent-th-accent"
                      />
                    </div>

                    <label className="flex items-center justify-between text-[11px] text-th-fg-2 cursor-pointer">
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
                        className="accent-th-accent"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectManualShape('polygon');
                        setShapeMenuOpen(false);
                      }}
                      className="w-full py-1.5 rounded-lg bg-th-accent hover:bg-th-accent-hover text-th-accent-fg font-medium text-[11px] transition-colors th-btn-pop"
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
          className="p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors"
        >
          <ImageIcon className="w-3.5 h-3.5" />
        </button>

        {/* New Page */}
        <button
          type="button"
          onClick={onCreatePage}
          title="New page"
          aria-label="New page"
          className="p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center: Support Pill */}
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
          className="flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-medium bg-th-wheel-active hover:opacity-90 text-th-wheel-active-fg border border-th-border/60 transition-all whitespace-nowrap shadow-xs th-btn-pop"
        >
          <Coffee className="w-3.5 h-3.5 shrink-0" />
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
                ? 'bg-th-wheel-active text-th-wheel-active-fg'
                : zoomMenuOpen
                  ? 'bg-th-header-hover text-th-header-fg'
                  : 'text-th-header-fg hover:bg-th-header-hover'
            }`}
          >
            <span>{Math.round(zoom * 100)}%</span>
            <ChevronDown className="w-3 h-3 opacity-75" />
          </button>

          {zoomMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setZoomMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-36 p-1 rounded-xl bg-th-surface text-th-fg border border-th-border shadow-2xl th-card text-xs space-y-0.5">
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
                    setZoomMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-th-fg-2 hover:bg-th-hover transition-colors whitespace-nowrap"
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
              ? 'bg-th-wheel-active text-th-wheel-active-fg'
              : 'text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg'
          }`}
        >
          {zoomLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          title="Export PNG / PDF / Backup or Import PDF"
          className="p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors"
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
            className="relative p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            {hasUpdateAvailable && (
              <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-th-wheel-active ring-2 ring-th-header" />
            )}
          </button>

          {settingsMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setSettingsMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-56 p-1.5 rounded-xl bg-th-surface text-th-fg border border-th-border shadow-2xl th-card text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onOpenDrawingSettings();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 font-medium text-th-fg hover:bg-th-hover transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5 text-th-accent" />
                  Drawing & Theme Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenUpdates();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 font-medium text-th-fg hover:bg-th-hover transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <RefreshCw className={`w-3.5 h-3.5 ${hasUpdateAvailable ? 'text-th-accent' : 'text-th-muted'}`} />
                    Updates
                  </span>
                  {hasUpdateAvailable ? (
                    <span className="text-[11px] font-sans tabular-nums font-medium text-th-accent">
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
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 text-th-fg-2 hover:bg-th-hover transition-colors"
                >
                  <Keyboard className="w-3.5 h-3.5 text-th-muted" />
                  Shortcuts
                </button>
                <div className="h-px bg-th-border my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onToggleShapeDebugMode();
                    setSettingsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 text-th-fg-2 hover:bg-th-hover transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Bug className="w-3.5 h-3.5 text-th-accent" />
                    Shape Debug
                  </span>
                  <span className="text-[11px] font-sans font-medium text-th-accent">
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
          className="p-1.5 rounded-md text-th-header-muted hover:bg-th-header-hover hover:text-th-header-fg transition-colors"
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
          <div className="w-full max-w-xs rounded-2xl bg-th-surface text-th-fg border border-th-border shadow-2xl th-card p-5 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-th-fg">
                <span className="w-7 h-7 rounded-lg bg-th-wheel-active text-th-wheel-active-fg flex items-center justify-center">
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
    </header>
  );
});
