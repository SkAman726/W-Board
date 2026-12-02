import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Moon, RotateCcw, Sliders, Sun, X } from 'lucide-react';
import type {
  DrawingSettings,
  PageMeta,
  PageMode,
  PageOrientation,
  PageSize,
  PaperStyle,
  PressureCurvePreset,
  RenderingMode,
  ThemeMode,
} from '../types';
import { DEFAULT_DRAWING_SETTINGS } from '../lib/defaults';
import { PAPER_STYLE_OPTIONS, PaperPatternPreviewSvg } from './PaperPatternPreview';

export type PaperUpdatePatch = Partial<
  Pick<
    PageMeta,
    'paperStyle' | 'backgroundColor' | 'pageMode' | 'pageSize' | 'orientation' | 'customWidth' | 'customHeight'
  >
>;

interface DrawingSettingsModalProps {
  settings: DrawingSettings;
  activePage: PageMeta | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUpdatePaper: (patch: PaperUpdatePatch) => void;
  onChange: (next: DrawingSettings) => void;
  onRestoreDefaults: () => void;
  onSaveLocalBackup?: () => void;
  onClose: () => void;
}

const CM_TO_PX = 96 / 2.54;

const ARTBOARD_PRESETS: Array<{
  id: 'infinite' | PageSize;
  label: string;
}> = [
  { id: 'infinite', label: 'Infinite' },
  { id: 'A4', label: 'A4' },
  { id: 'A3', label: 'A3' },
  { id: '720p', label: '720p' },
  { id: '1080p', label: '1080p' },
  { id: 'custom', label: 'Custom' },
];

const CANVAS_BG_SWATCHES = ['#1A221F', '#121716', '#212B28', '#F5F0E6', '#FFFFFF'];

function pxToUnit(px: number, unit: 'px' | 'cm'): string {
  if (unit === 'cm') return (px / CM_TO_PX).toFixed(1);
  return String(Math.round(px));
}

function unitToPx(val: number, unit: 'px' | 'cm'): number {
  const raw = unit === 'cm' ? val * CM_TO_PX : val;
  return Math.max(240, Math.min(8000, Math.round(raw)));
}

export const DrawingSettingsModal: React.FC<DrawingSettingsModalProps> = ({
  settings,
  activePage,
  theme,
  onToggleTheme,
  onUpdatePaper,
  onChange,
  onRestoreDefaults,
  onSaveLocalBackup,
  onClose,
}) => {
  const [unit, setUnit] = useState<'px' | 'cm'>('px');
  const [customWDraft, setCustomWDraft] = useState(() =>
    pxToUnit(activePage?.customWidth || 1280, 'px')
  );
  const [customHDraft, setCustomHDraft] = useState(() =>
    pxToUnit(activePage?.customHeight || 900, 'px')
  );

  useEffect(() => {
    setCustomWDraft(pxToUnit(activePage?.customWidth || 1280, unit));
    setCustomHDraft(pxToUnit(activePage?.customHeight || 900, unit));
  }, [activePage?.customWidth, activePage?.customHeight, unit]);

  const update = (patch: Partial<DrawingSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const currentArtboardId: 'infinite' | PageSize =
    !activePage || activePage.pageMode === 'infinite' ? 'infinite' : activePage.pageSize;

  const isRotatablePreset =
    currentArtboardId === 'A4' || currentArtboardId === 'A3' || currentArtboardId === 'Letter';

  const handleSelectArtboard = (id: 'infinite' | PageSize) => {
    if (!activePage) return;
    if (id === 'infinite') {
      onUpdatePaper({ pageMode: 'infinite' as PageMode });
    } else if (id === 'custom') {
      onUpdatePaper({
        pageMode: 'fixed' as PageMode,
        pageSize: 'custom',
        customWidth: activePage.customWidth || 1280,
        customHeight: activePage.customHeight || 900,
      });
    } else {
      onUpdatePaper({
        pageMode: 'fixed' as PageMode,
        pageSize: id,
      });
    }
  };

  const commitCustomSize = (axis: 'w' | 'h', raw: string) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setCustomWDraft(pxToUnit(activePage?.customWidth || 1280, unit));
      setCustomHDraft(pxToUnit(activePage?.customHeight || 900, unit));
      return;
    }
    const pxVal = unitToPx(parsed, unit);
    if (axis === 'w') {
      onUpdatePaper({ pageMode: 'fixed', pageSize: 'custom', customWidth: pxVal });
    } else {
      onUpdatePaper({ pageMode: 'fixed', pageSize: 'custom', customHeight: pxVal });
    }
  };

  const handleSelectOrientation = (orientation: PageOrientation) => {
    if (!activePage) return;
    onUpdatePaper({ orientation });
  };

  const handleSelectPaper = (paperStyle: PaperStyle) => {
    if (!activePage) return;
    onUpdatePaper({ paperStyle });
  };

  const isDark = theme === 'dark';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex justify-end"
      onMouseDown={onClose}
    >
      <motion.aside
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        onMouseDown={(e) => e.stopPropagation()}
        className="h-full w-full max-w-[400px] bg-[#FCFBF8] dark:bg-[#19211F] border-l border-[#DFD7C5] dark:border-[#2B3733] shadow-2xl flex flex-col"
      >
        {/* Minimal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5DEC9] dark:border-[#26322E] shrink-0">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-[#1E3B2F] dark:text-[#C8B48A]" />
            <h2 className="font-display text-sm font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-[#6B7870] dark:text-[#8E9B93] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] hover:bg-[#EFE9DC] dark:hover:bg-[#24312C] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean 2-Column Row Sections (inspired by reference layout, styled in Forest/Sage/Sand/Cream) */}
        <div className="flex-1 overflow-y-auto px-6 divide-y divide-[#E5DEC9] dark:divide-[#26322E] text-xs font-sans">
          {/* 1. Theme Row */}
          <div className="py-4 flex items-center justify-between gap-4">
            <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">Theme</span>
            <div className="inline-flex items-center p-1 rounded-xl bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733]">
              <button
                type="button"
                onClick={() => {
                  if (isDark) onToggleTheme();
                }}
                aria-label="Light theme"
                title="Light theme"
                className={`p-1.5 rounded-lg transition-colors ${
                  !isDark
                    ? 'bg-[#FCFBF8] text-[#1E3B2F] shadow-xs border border-[#DFD7C5]'
                    : 'text-[#8E9B93] hover:text-[#F5F0E6]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isDark) onToggleTheme();
                }}
                aria-label="Dark theme"
                title="Dark theme"
                className={`p-1.5 rounded-lg transition-colors ${
                  isDark
                    ? 'bg-[#24312C] text-[#C8B48A] shadow-xs border border-[#34463F]'
                    : 'text-[#6B7870] hover:text-[#1A2420]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 2. Artboard Size */}
          {activePage && (
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
                  Artboard Size
                </span>
                {isRotatablePreset && (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733]">
                    {(['portrait', 'landscape'] as PageOrientation[]).map((ori) => (
                      <button
                        key={ori}
                        type="button"
                        onClick={() => handleSelectOrientation(ori)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize transition-colors ${
                          activePage.orientation === ori
                            ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                            : 'text-[#5A675F] dark:text-[#96A29A] hover:text-[#1A2420] dark:hover:text-[#F5F0E6]'
                        }`}
                      >
                        {ori}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {ARTBOARD_PRESETS.map((preset) => {
                  const selected = currentArtboardId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectArtboard(preset.id)}
                      className={`py-2 px-2 rounded-lg border text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap ${
                        selected
                          ? 'border-[#1E3B2F] dark:border-[#C8B48A] bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                          : 'border-[#DFD7C5] dark:border-[#2B3733] bg-[#F5F0E6] dark:bg-[#212B28] text-[#36443D] dark:text-[#D5DBD6] hover:bg-[#EAE2D1] dark:hover:bg-[#2A3732]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Custom Dimensions with px / cm unit switcher */}
              {currentArtboardId === 'custom' && (
                <div className="pt-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">Units</span>
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733]">
                      {(['px', 'cm'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setUnit(u)}
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                            unit === u
                              ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                              : 'text-[#5A675F] dark:text-[#96A29A] hover:text-[#1A2420] dark:hover:text-[#F5F0E6]'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">
                        Width ({unit})
                      </span>
                      <input
                        type="number"
                        step={unit === 'cm' ? 0.5 : 10}
                        min={unit === 'cm' ? 5 : 240}
                        max={unit === 'cm' ? 210 : 8000}
                        value={customWDraft}
                        onChange={(e) => setCustomWDraft(e.target.value)}
                        onBlur={() => commitCustomSize('w', customWDraft)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitCustomSize('w', customWDraft);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733] text-[#1A2420] dark:text-[#F5F0E6] font-sans tabular-nums outline-none focus:border-[#7F8C6A] dark:focus:border-[#C8B48A]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">
                        Height ({unit})
                      </span>
                      <input
                        type="number"
                        step={unit === 'cm' ? 0.5 : 10}
                        min={unit === 'cm' ? 5 : 240}
                        max={unit === 'cm' ? 210 : 8000}
                        value={customHDraft}
                        onChange={(e) => setCustomHDraft(e.target.value)}
                        onBlur={() => commitCustomSize('h', customHDraft)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitCustomSize('h', customHDraft);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733] text-[#1A2420] dark:text-[#F5F0E6] font-sans tabular-nums outline-none focus:border-[#7F8C6A] dark:focus:border-[#C8B48A]"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. Visual-Only Paper Templates (Icon/SVG previews, zero text labels) */}
          {activePage && (
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">Paper</span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {PAPER_STYLE_OPTIONS.map((opt) => {
                  const selected = activePage.paperStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      aria-label={opt.label}
                      onClick={() => handleSelectPaper(opt.id)}
                      className={`h-12 p-1 rounded-xl border flex items-center justify-center transition-all ${
                        selected
                          ? 'border-[#1E3B2F] dark:border-[#C8B48A] bg-[#1E3B2F]/12 dark:bg-[#C8B48A]/18 ring-1 ring-[#1E3B2F]/35 dark:ring-[#C8B48A]/45'
                          : 'border-[#DFD7C5] dark:border-[#2B3733] bg-[#F5F0E6] dark:bg-[#212B28] hover:border-[#7F8C6A] dark:hover:border-[#53645B]'
                      }`}
                    >
                      <PaperPatternPreviewSvg
                        styleId={opt.id}
                        dark={isDark}
                        className="w-full h-9"
                      />
                    </button>
                  );
                })}
              </div>

              {/* Compact Canvas Background Swatches */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">Surface</span>
                <div className="flex items-center gap-2">
                  {CANVAS_BG_SWATCHES.map((hex) => {
                    const selected =
                      activePage.backgroundColor.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdatePaper({ backgroundColor: hex })}
                        aria-label={`Canvas color ${hex}`}
                        title={hex}
                        className={`w-6 h-6 rounded-full border border-[#CFC6B3] dark:border-[#3A4A44] transition-transform hover:scale-110 ${
                          selected
                            ? 'ring-2 ring-[#C8B48A] ring-offset-2 ring-offset-[#FCFBF8] dark:ring-offset-[#19211F]'
                            : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                  <label
                    title="Custom canvas color"
                    className="relative w-6 h-6 rounded-full cursor-pointer flex items-center justify-center bg-[conic-gradient(from_0deg,#EF4444,#F59E0B,#EAB308,#22C55E,#06B6D4,#3B82F6,#A855F7,#EC4899,#EF4444)] border border-white/60 dark:border-[#141918]/60 hover:scale-110 transition-transform"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/90 pointer-events-none"
                      style={{ backgroundColor: activePage.backgroundColor }}
                    />
                    <input
                      type="color"
                      value={activePage.backgroundColor}
                      onChange={(e) => onUpdatePaper({ backgroundColor: e.target.value })}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* 4. Pressure Sensitivity Row */}
          <div className="py-4 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
                Pressure Sensitivity
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.pressureSensitivityEnabled}
                onClick={() =>
                  update({ pressureSensitivityEnabled: !settings.pressureSensitivityEnabled })
                }
                className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                  settings.pressureSensitivityEnabled
                    ? 'bg-[#7F8C6A]'
                    : 'bg-[#D8D0BE] dark:bg-[#2B3733]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#FCFBF8] shadow transition-transform ${
                    settings.pressureSensitivityEnabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {settings.pressureSensitivityEnabled && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">Curve</span>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733]">
                  {(['soft', 'balanced', 'firm'] as PressureCurvePreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update({ pressureCurve: preset })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                        settings.pressureCurve === preset
                          ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                          : 'text-[#5A675F] dark:text-[#96A29A] hover:text-[#1A2420] dark:hover:text-[#F5F0E6]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 5. Rendering Row */}
          <div className="py-4 flex items-center justify-between gap-4">
            <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">Rendering</span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#141918] border border-[#DFD7C5] dark:border-[#2B3733]">
              {(
                [
                  { id: 'auto', label: 'Auto (GPU)' },
                  { id: 'software-fallback', label: 'Software' },
                ] as Array<{ id: RenderingMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ renderingMode: opt.id })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    settings.renderingMode === opt.id
                      ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                      : 'text-[#5A675F] dark:text-[#96A29A] hover:text-[#1A2420] dark:hover:text-[#F5F0E6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Clean Minimal Footer */}
        <div className="px-6 py-4 border-t border-[#E5DEC9] dark:border-[#26322E] flex items-center justify-between gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={() => {
              onChange(DEFAULT_DRAWING_SETTINGS);
              onRestoreDefaults();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFE9DC] dark:bg-[#24312C] hover:bg-[#E4DCCB] dark:hover:bg-[#2C3B36] text-[#1A2420] dark:text-[#F5F0E6] font-medium whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          {onSaveLocalBackup && (
            <button
              type="button"
              onClick={onSaveLocalBackup}
              className="px-3.5 py-1.5 rounded-lg bg-[#1E3B2F] hover:bg-[#284D3E] dark:bg-[#C8B48A] dark:hover:bg-[#D5C198] text-[#F5F0E6] dark:text-[#141918] font-medium whitespace-nowrap transition-colors"
            >
              Save Snapshot
            </button>
          )}
        </div>
      </motion.aside>
    </motion.div>
  );
};
