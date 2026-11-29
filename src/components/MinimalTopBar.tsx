import React, { useState } from 'react';
import {
  Bug,
  Download,
  Grid3X3,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Menu,
  Moon,
  Search,
  Settings,
  Shapes,
  Sliders,
  Sun,
} from 'lucide-react';
import type { PageMeta, PaperStyle, ShapeType, ThemeMode } from '../types';

const PAPER_BG_SWATCHES = ['#1C2126', '#13171D', '#0E1117', '#FFFFFF', '#FAF8F5', '#F4F6F9', '#FEFCE8'];

const MANUAL_SHAPES: Array<{ id: ShapeType; label: string }> = [
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'flowchart-process', label: 'Rounded Rectangle' },
  { id: 'circle', label: 'Circle' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'flowchart-io', label: 'Parallelogram' },
  { id: 'polygon', label: 'Hexagon' },
];

const ShapePreviewSvg: React.FC<{ shape: ShapeType }> = ({ shape }) => {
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
        <polygon points="14,4.2 22.5,9.1 22.5,18.9 14,23.8 5.5,18.9 5.5,9.1" {...common} />
      )}
    </svg>
  );
};

interface MinimalTopBarProps {
  activePage: PageMeta | null;
  zoom: number;
  theme: ThemeMode;
  manualShapeType: ShapeType;
  isShapeToolActive: boolean;
  onGoHome: () => void;
  onTogglePagesDrawer: () => void;
  onRenamePageTitle: (title: string) => void;
  onUpdatePaper: (patch: Partial<Pick<PageMeta, 'paperStyle' | 'backgroundColor'>>) => void;
  onSelectManualShape: (shape: ShapeType) => void;
  onTriggerImageUpload: () => void;
  onZoomReset: () => void;
  onFitToContent: () => void;
  onOpenSearch: () => void;
  onOpenExport: () => void;
  onOpenDrawingSettings: () => void;
  onOpenShortcuts: () => void;
  onToggleTheme: () => void;
  onToggleFullscreen: () => void;
  shapeDebugMode: boolean;
  onToggleShapeDebugMode: () => void;
}

export const MinimalTopBar: React.FC<MinimalTopBarProps> = ({
  activePage,
  zoom,
  theme,
  manualShapeType,
  isShapeToolActive,
  onGoHome,
  onTogglePagesDrawer,
  onRenamePageTitle,
  onUpdatePaper,
  onSelectManualShape,
  onTriggerImageUpload,
  onZoomReset,
  onFitToContent,
  onOpenSearch,
  onOpenExport,
  onOpenDrawingSettings,
  onOpenShortcuts,
  onToggleTheme,
  onToggleFullscreen,
  shapeDebugMode,
  onToggleShapeDebugMode,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [paperMenuOpen, setPaperMenuOpen] = useState(false);
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);

  const commitTitle = () => {
    if (activePage && titleDraft.trim() && titleDraft.trim() !== activePage.title) {
      onRenamePageTitle(titleDraft.trim());
    }
    setEditingTitle(false);
  };

  return (
    <header className="relative z-40 h-10 shrink-0 px-2.5 flex items-center justify-between gap-4 bg-white/95 dark:bg-[#171B22]/95 border-b border-slate-200 dark:border-[#242A35] select-none">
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
            Skribble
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
            title="Paper pattern & background"
            className={`p-1.5 rounded-md transition-colors ${
              paperMenuOpen
                ? 'bg-slate-200 dark:bg-[#2A3241] text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>

          {paperMenuOpen && activePage && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setPaperMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-40 w-56 p-3 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Infinite Paper</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['ruled', 'dot', 'grid', 'blank'] as PaperStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdatePaper({ paperStyle: st })}
                        className={`py-1.5 rounded-md capitalize font-medium ${
                          activePage.paperStyle === st
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-[#232A36] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#2C3444]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Canvas Color</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PAPER_BG_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdatePaper({ backgroundColor: hex })}
                        className={`w-6 h-6 rounded-md border border-slate-300 dark:border-[#3A4459] ${
                          activePage.backgroundColor.toUpperCase() === hex.toUpperCase()
                            ? 'ring-2 ring-blue-500'
                            : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={activePage.backgroundColor}
                      onChange={(e) => onUpdatePaper({ backgroundColor: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                    />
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
              <div className="absolute left-0 top-9 z-40 w-52 p-2.5 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl grid grid-cols-3 gap-2">
                {MANUAL_SHAPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    onClick={() => {
                      onSelectManualShape(s.id);
                      setShapeMenuOpen(false);
                    }}
                    className={`h-12 rounded-lg flex items-center justify-center transition-colors ${
                      isShapeToolActive && manualShapeType === s.id
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'bg-slate-50 dark:bg-[#222936] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#2B3445]'
                    }`}
                  >
                    <ShapePreviewSvg shape={s.id} />
                  </button>
                ))}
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

      {/* Right: Zoom %, Export/Import, Settings gear (Theme & Shortcuts), Fullscreen */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onZoomReset}
          onDoubleClick={onFitToContent}
          title="Click for 100% zoom · Double-click to fit content"
          className="px-2 py-1 rounded text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] whitespace-nowrap"
        >
          {Math.round(zoom * 100)}%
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
            title="Settings"
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#232934] transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {settingsMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onMouseDown={() => setSettingsMenuOpen(false)} />
              <div className="absolute right-0 top-9 z-40 w-52 p-1.5 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl text-xs space-y-0.5">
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
    </header>
  );
};
