import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, RotateCcw, Sliders, X } from 'lucide-react';
import type {
  BoardLayoutStyle,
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
import { THEME_DEFINITIONS, getThemeDefinition, isDarkTheme } from '../lib/themes';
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
  boardLayout: BoardLayoutStyle;
  onSelectTheme: (theme: ThemeMode) => void;
  onChangeBoardLayout: (layout: BoardLayoutStyle) => void;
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
  boardLayout,
  onSelectTheme,
  onChangeBoardLayout,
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

  const isDark = isDarkTheme(theme);
  const activeThemeDef = getThemeDefinition(theme);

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
        className="h-full w-full max-w-[410px] bg-th-surface border-l border-th-border shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-th-header text-th-header-fg border-b border-th-header-border shrink-0">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-th-header-fg" />
            <h2 className="font-display text-sm font-semibold">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-th-header-muted hover:text-th-header-fg hover:bg-th-header-hover transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Sections */}
        <div className="flex-1 overflow-y-auto px-6 divide-y divide-th-border/70 text-xs font-sans">
          {/* 0. Board Layout Toggle: Circular Tool vs Straight Bar */}
          <div className="py-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-th-fg">Toolbar Style</span>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-th-surface-2 border border-th-border">
                {(
                  [
                    { id: 'current' as const, label: 'Circular Tool' },
                    { id: 'new' as const, label: 'Straight Bar' },
                  ] as const
                ).map((opt) => {
                  const selected = boardLayout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeBoardLayout(opt.id)}
                      aria-pressed={selected}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-th-accent text-th-accent-fg shadow-xs'
                          : 'text-th-muted hover:text-th-fg'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="text-[11px] text-th-muted leading-snug">
              {boardLayout === 'new'
                ? 'Floating bottom bar with pop-up tool options and settings dock.'
                : 'Classic top bar with the draggable circular tool wheel.'}
            </p>
          </div>

          {/* 1. Theme Section (Visual Miniature Previews Only — No Theme Names) */}
          <div className="py-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-th-fg">Theme</span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {THEME_DEFINITIONS.map((t) => {
                const selected = theme === t.id;
                const p = t.preview;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTheme(t.id)}
                    aria-label={t.ariaLabel}
                    aria-pressed={selected}
                    className={`group relative rounded-xl overflow-hidden transition-all focus:outline-none ${
                      selected
                        ? 'ring-2 ring-th-accent ring-offset-2 ring-offset-th-surface scale-[1.03]'
                        : 'hover:scale-[1.04] opacity-90 hover:opacity-100'
                    }`}
                    style={{
                      border: `${p.hardShadow ? '1.5px' : '1px'} solid ${p.border}`,
                      boxShadow: p.hardShadow ? `2px 2px 0px ${p.border}` : undefined,
                    }}
                  >
                    {/* Miniature App Window Preview */}
                    <div className="h-11 w-full flex flex-col" style={{ backgroundColor: p.canvas }}>
                      {/* Mini Top Bar */}
                      <div
                        className="h-2.5 w-full flex items-center gap-0.5 px-1"
                        style={{
                          backgroundColor: p.header,
                          borderBottom: `1px solid ${p.border}`,
                        }}
                      >
                        <span
                          className="w-1 h-1 rounded-full"
                          style={{ backgroundColor: p.primary }}
                        />
                        <span
                          className="w-3 h-0.5 rounded-full opacity-65"
                          style={{ backgroundColor: p.secondary }}
                        />
                      </div>

                      {/* Mini Sidebar + Canvas */}
                      <div className="flex-1 flex overflow-hidden">
                        <div
                          className="w-3.5 h-full flex flex-col gap-0.5 p-0.5"
                          style={{
                            backgroundColor: p.sidebar,
                            borderRight: `1px solid ${p.border}`,
                          }}
                        >
                          <span
                            className="w-full h-1 rounded-[1px]"
                            style={{ backgroundColor: p.primary }}
                          />
                          <span
                            className="w-2/3 h-0.5 rounded-[1px] opacity-60"
                            style={{ backgroundColor: p.secondary }}
                          />
                        </div>
                        <div className="flex-1 p-1 flex flex-col justify-between">
                          <div
                            className="w-full h-3 rounded-[2px] flex items-center px-0.5 gap-0.5"
                            style={{
                              backgroundColor: p.card,
                              border: `0.75px solid ${p.border}`,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: p.primary }}
                            />
                            <span
                              className="flex-1 h-0.5 rounded-full"
                              style={{ backgroundColor: p.secondary }}
                            />
                          </div>
                          <div className="flex items-center justify-end gap-0.5">
                            <span
                              className="w-2.5 h-1 rounded-full"
                              style={{ backgroundColor: p.primary }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 4-Color Palette Bar */}
                    <div
                      className="h-2.5 w-full grid grid-cols-4"
                      style={{ borderTop: `1px solid ${p.border}` }}
                    >
                      {p.swatches.map((hex, i) => (
                        <span key={i} style={{ backgroundColor: hex }} />
                      ))}
                    </div>

                    {/* Active Check Indicator */}
                    {selected && (
                      <span
                        className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full flex items-center justify-center shadow-xs"
                        style={{
                          backgroundColor: p.primary,
                          color: t.isDark ? '#141918' : '#FFFFFF',
                        }}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Artboard Size */}
          {activePage && (
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-th-fg">Artboard Size</span>
                {isRotatablePreset && (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-th-surface-2 border border-th-border">
                    {(['portrait', 'landscape'] as PageOrientation[]).map((ori) => (
                      <button
                        key={ori}
                        type="button"
                        onClick={() => handleSelectOrientation(ori)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize transition-colors ${
                          activePage.orientation === ori
                            ? 'bg-th-accent text-th-accent-fg'
                            : 'text-th-muted hover:text-th-fg'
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
                          ? 'border-th-accent bg-th-accent text-th-accent-fg'
                          : 'border-th-border bg-th-surface-2 text-th-fg-2 hover:bg-th-hover'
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
                    <span className="text-[11px] text-th-muted">Units</span>
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-th-surface-2 border border-th-border">
                      {(['px', 'cm'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setUnit(u)}
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium transition-colors ${
                            unit === u
                              ? 'bg-th-accent text-th-accent-fg'
                              : 'text-th-muted hover:text-th-fg'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-th-muted">Width ({unit})</span>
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
                        className="w-full px-2.5 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg font-sans tabular-nums outline-none focus:border-th-accent"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-th-muted">Height ({unit})</span>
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
                        className="w-full px-2.5 py-1.5 rounded-lg bg-th-surface-2 border border-th-border text-th-fg font-sans tabular-nums outline-none focus:border-th-accent"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. Visual-Only Paper Templates */}
          {activePage && (
            <div className="py-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-th-fg">Paper</span>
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
                          ? 'border-th-accent bg-th-accent/14 ring-1 ring-th-accent/45'
                          : 'border-th-border bg-th-surface-2 hover:border-th-border-strong'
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

              {/* Theme-Coordinated Canvas Background Swatches */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-th-muted">Surface</span>
                <div className="flex items-center gap-2">
                  {activeThemeDef.canvasSwatches.map((hex) => {
                    const selected =
                      activePage.backgroundColor.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdatePaper({ backgroundColor: hex })}
                        aria-label={`Canvas color ${hex}`}
                        title={hex}
                        className={`w-6 h-6 rounded-full border border-th-border-strong transition-transform hover:scale-110 ${
                          selected
                            ? 'ring-2 ring-th-accent ring-offset-2 ring-offset-th-surface'
                            : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                  <label
                    title="Custom canvas color"
                    className="relative w-6 h-6 rounded-full cursor-pointer flex items-center justify-center bg-[conic-gradient(from_0deg,#EF4444,#F59E0B,#EAB308,#22C55E,#06B6D4,#3B82F6,#A855F7,#EC4899,#EF4444)] border border-th-border-strong hover:scale-110 transition-transform"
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
              <span className="font-semibold text-th-fg">Pressure Sensitivity</span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.pressureSensitivityEnabled}
                onClick={() =>
                  update({ pressureSensitivityEnabled: !settings.pressureSensitivityEnabled })
                }
                className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors ${
                  settings.pressureSensitivityEnabled
                    ? 'bg-th-accent'
                    : 'bg-th-surface-2 border border-th-border'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-th-surface shadow transition-transform ${
                    settings.pressureSensitivityEnabled ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {settings.pressureSensitivityEnabled && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-th-muted">Curve</span>
                <div className="inline-flex items-center p-0.5 rounded-lg bg-th-surface-2 border border-th-border">
                  {(['soft', 'balanced', 'firm'] as PressureCurvePreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update({ pressureCurve: preset })}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                        settings.pressureCurve === preset
                          ? 'bg-th-accent text-th-accent-fg'
                          : 'text-th-muted hover:text-th-fg'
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
            <span className="font-semibold text-th-fg">Rendering</span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-th-surface-2 border border-th-border">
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
                      ? 'bg-th-accent text-th-accent-fg'
                      : 'text-th-muted hover:text-th-fg'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-th-border flex items-center justify-between gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={() => {
              onChange(DEFAULT_DRAWING_SETTINGS);
              onRestoreDefaults();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-th-surface-2 hover:bg-th-hover text-th-fg border border-th-border font-medium whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          {onSaveLocalBackup && (
            <button
              type="button"
              onClick={onSaveLocalBackup}
              className="px-3.5 py-1.5 rounded-lg bg-th-accent hover:bg-th-accent-hover text-th-accent-fg font-medium whitespace-nowrap transition-colors th-btn-pop"
            >
              Save Snapshot
            </button>
          )}
        </div>
      </motion.aside>
    </motion.div>
  );
};
