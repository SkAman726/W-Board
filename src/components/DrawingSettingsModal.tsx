import React, { useMemo } from 'react';
import { CheckCircle2, Cpu, RefreshCw, RotateCcw, Sliders, Sparkles, X } from 'lucide-react';
import type { DrawingSettings, PressureCurvePreset, RenderingMode } from '../types';
import { DEFAULT_DRAWING_SETTINGS } from '../lib/defaults';
import { detectGpuCapabilities } from '../engine/gpuCapabilities';
import type { UpdateStatus } from '../lib/updater';

interface DrawingSettingsModalProps {
  settings: DrawingSettings;
  onChange: (next: DrawingSettings) => void;
  onRestoreDefaults: () => void;
  onSaveLocalBackup?: () => void;
  currentVersion?: string;
  updateStatus?: UpdateStatus;
  latestUpdateVersion?: string;
  onOpenUpdates?: () => void;
  onClose: () => void;
}

const DEFAULT_PEN_SWATCHES = ['#F5F4EE', '#0F172A', '#38BDF8', '#FB923C', '#4ADE80', '#F472B6', '#FDE047'];
const SMOOTHNESS_PRESETS = [0, 5, 25, 50, 100];

function smoothnessModeLabel(value: number): string {
  if (value === 0) return 'Raw Handwriting (No Filtering)';
  if (value >= 100) return 'Straight-Line Mode';
  if (value <= 15) return 'Light Stabilization';
  if (value <= 55) return 'Balanced Stabilization';
  return 'Strong Stabilization & Straightening';
}

export const DrawingSettingsModal: React.FC<DrawingSettingsModalProps> = ({
  settings,
  onChange,
  onRestoreDefaults,
  onSaveLocalBackup,
  currentVersion = '1.0.0',
  updateStatus = 'idle',
  latestUpdateVersion,
  onOpenUpdates,
  onClose,
}) => {
  const gpu = useMemo(() => detectGpuCapabilities(), []);

  const update = (patch: Partial<DrawingSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#141824] border border-slate-200 dark:border-[#2A3144] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-[#252B3B]">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-500" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Settings → Drawing
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2536]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* 1. Smoothness (0% - 100%) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-800 dark:text-slate-100">
                Stroke Smoothness
              </label>
              <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-blue-400">
                {settings.smoothness}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.smoothness}
              onChange={(e) => update({ smoothness: Number(e.target.value) })}
              className="w-full accent-blue-500"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {smoothnessModeLabel(settings.smoothness)}
              </span>
              <div className="flex items-center gap-1">
                {SMOOTHNESS_PRESETS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => update({ smoothness: val })}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] transition-colors ${
                      settings.smoothness === val
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-[#1E2534] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#283144]'
                    }`}
                  >
                    {val}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Pressure Sensitivity ON/OFF Toggle */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#252B3B] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Pressure Sensitivity
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {settings.pressureSensitivityEnabled
                    ? 'Uses real pen pressure from Huion, XP-Pen, and Wacom styluses.'
                    : 'Disabled — draws consistent constant-width strokes like a mouse.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.pressureSensitivityEnabled}
                onClick={() =>
                  update({ pressureSensitivityEnabled: !settings.pressureSensitivityEnabled })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.pressureSensitivityEnabled
                    ? 'bg-blue-600'
                    : 'bg-slate-300 dark:bg-[#2D3548]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    settings.pressureSensitivityEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {settings.pressureSensitivityEnabled && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Pressure Response Curve
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['soft', 'balanced', 'firm'] as PressureCurvePreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update({ pressureCurve: preset })}
                      className={`py-1.5 rounded-lg border capitalize font-medium transition-colors ${
                        settings.pressureCurve === preset
                          ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                          : 'border-slate-200 dark:border-[#2D3548] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2130]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. Default Pen Settings */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#252B3B] space-y-3.5">
            <div className="font-semibold text-slate-800 dark:text-slate-100">Default Pen</div>

            {/* Default Thickness */}
            <div className="space-y-1">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Default Pen Thickness</span>
                <span className="font-mono tabular-nums font-medium">
                  {settings.defaultPenSize.toFixed(1)}
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={24}
                step={0.5}
                value={settings.defaultPenSize}
                onChange={(e) => update({ defaultPenSize: Number(e.target.value) })}
                className="w-full accent-blue-500"
              />
            </div>

            {/* Default Color */}
            <div className="space-y-1.5">
              <span className="text-slate-600 dark:text-slate-300 block">Default Pen Color</span>
              <div className="flex items-center gap-2 flex-wrap">
                {DEFAULT_PEN_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => update({ defaultPenColor: hex })}
                    className={`w-6 h-6 rounded-full border border-slate-300 dark:border-[#3A435B] transition-transform hover:scale-110 ${
                      settings.defaultPenColor.toUpperCase() === hex.toUpperCase()
                        ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-[#141824]'
                        : ''
                    }`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
                <input
                  type="color"
                  value={settings.defaultPenColor}
                  onChange={(e) => update({ defaultPenColor: e.target.value })}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  title="Custom default color"
                />
              </div>
            </div>

            {/* Default Opacity */}
            <div className="space-y-1">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Default Pen Opacity</span>
                <span className="font-mono tabular-nums font-medium">
                  {Math.round(settings.defaultPenOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.02}
                value={settings.defaultPenOpacity}
                onChange={(e) => update({ defaultPenOpacity: Number(e.target.value) })}
                className="w-full accent-blue-500"
              />
            </div>
          </div>

          {/* 4. Rendering & Hardware Acceleration */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#252B3B] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-emerald-500" />
                Rendering Engine
              </span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                {gpu.hardwareAccelerated ? 'GPU Accelerated' : '2D Fallback'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Hardware Auto (GPU)' },
                  { id: 'software-fallback', label: 'Software Fallback' },
                ] as Array<{ id: RenderingMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ renderingMode: opt.id })}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-colors ${
                    settings.renderingMode === opt.id
                      ? 'border-blue-500 bg-blue-600/15 text-blue-600 dark:text-blue-400'
                      : 'border-slate-200 dark:border-[#2D3548] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2130]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5. App Updates (Over-The-Air Hot Updates) */}
          {onOpenUpdates && (
            <div className="pt-4 border-t border-slate-200 dark:border-[#252B3B] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    {updateStatus === 'update-available' ? (
                      <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    )}
                    <span>App Updates</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {updateStatus === 'update-available' && latestUpdateVersion
                      ? `W Board v${latestUpdateVersion} is ready to install.`
                      : updateStatus === 'checking'
                        ? 'Checking for updates...'
                        : updateStatus === 'offline'
                          ? `v${currentVersion} · Offline`
                          : `v${currentVersion} · Up to date`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUpdates();
                  }}
                  className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                    updateStatus === 'update-available'
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-slate-100 dark:bg-[#1E2534] hover:bg-slate-200 dark:hover:bg-[#283144] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <RefreshCw className={`w-3 h-3 ${updateStatus === 'checking' ? 'animate-spin' : ''}`} />
                  {updateStatus === 'update-available' ? 'View Update' : 'Check / Refresh'}
                </button>
              </div>
            </div>
          )}

          {/* Footer actions */}
          <div className="pt-4 border-t border-slate-200 dark:border-[#252B3B] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onChange(DEFAULT_DRAWING_SETTINGS);
                onRestoreDefaults();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1E2534] hover:bg-slate-200 dark:hover:bg-[#283144] text-slate-700 dark:text-slate-200 font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Defaults
            </button>

            {onSaveLocalBackup && (
              <button
                type="button"
                onClick={onSaveLocalBackup}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors"
              >
                Save Local Snapshot
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
