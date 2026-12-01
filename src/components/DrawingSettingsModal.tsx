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

const DEFAULT_PEN_SWATCHES = ['#F5F0E6', '#C8B48A', '#7F8C6A', '#1E3B2F', '#1A2420', '#38BDF8', '#FB923C'];
const SMOOTHNESS_PRESETS = [0, 5, 25, 50, 100];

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
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5DEC9] dark:border-[#283530]">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#1E3B2F] dark:text-[#C8B48A]" />
            <h2 className="font-display text-sm font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
              Drawing Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-[#6B7870] dark:text-[#8E9B93] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* 1. Smoothness */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">
                Smoothness
              </label>
              <span className="font-mono tabular-nums font-semibold text-[#1E3B2F] dark:text-[#C8B48A]">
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
              className="w-full accent-[#7F8C6A] cursor-pointer"
            />
            <div className="grid grid-cols-5 gap-1.5">
              {SMOOTHNESS_PRESETS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => update({ smoothness: val })}
                  className={`py-1 rounded-md font-mono text-[11px] transition-colors ${
                    settings.smoothness === val
                      ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                      : 'bg-[#EFE9DC] dark:bg-[#24312C] text-[#4B5850] dark:text-[#B5BFB8] hover:bg-[#E4DCCB] dark:hover:bg-[#2C3B36]'
                  }`}
                >
                  {val}%
                </button>
              ))}
            </div>
          </div>

          {/* 2. Pressure Sensitivity */}
          <div className="pt-4 border-t border-[#E5DEC9] dark:border-[#283530] space-y-3">
            <div className="flex items-center justify-between gap-3">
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
              <div className="space-y-1.5">
                <label className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">
                  Curve
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['soft', 'balanced', 'firm'] as PressureCurvePreset[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update({ pressureCurve: preset })}
                      className={`py-1.5 rounded-lg border capitalize transition-colors ${
                        settings.pressureCurve === preset
                          ? 'border-[#1E3B2F] dark:border-[#C8B48A] bg-[#1E3B2F]/10 dark:bg-[#C8B48A]/15 text-[#1E3B2F] dark:text-[#F5F0E6]'
                          : 'border-[#DFD7C5] dark:border-[#2E3C37] text-[#4B5850] dark:text-[#B5BFB8] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. Default Pen */}
          <div className="pt-4 border-t border-[#E5DEC9] dark:border-[#283530] space-y-3.5">
            <div className="font-semibold text-[#1A2420] dark:text-[#F5F0E6]">Default Pen</div>

            <div className="space-y-1">
              <div className="flex justify-between text-[#4B5850] dark:text-[#B5BFB8]">
                <span>Thickness</span>
                <span className="font-mono tabular-nums text-[#1A2420] dark:text-[#F5F0E6]">
                  {settings.defaultPenSize.toFixed(1)} px
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={24}
                step={0.5}
                value={settings.defaultPenSize}
                onChange={(e) => update({ defaultPenSize: Number(e.target.value) })}
                className="w-full accent-[#7F8C6A] cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-[#4B5850] dark:text-[#B5BFB8] block">Color</span>
              <div className="flex items-center gap-2 flex-wrap">
                {DEFAULT_PEN_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => update({ defaultPenColor: hex })}
                    className={`w-6 h-6 rounded-full border border-[#CFC6B3] dark:border-[#3A4A44] transition-transform hover:scale-110 ${
                      settings.defaultPenColor.toUpperCase() === hex.toUpperCase()
                        ? 'ring-2 ring-[#C8B48A] ring-offset-2 ring-offset-[#FCFBF8] dark:ring-offset-[#1C2522]'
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
                  title="Custom color"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[#4B5850] dark:text-[#B5BFB8]">
                <span>Opacity</span>
                <span className="font-mono tabular-nums text-[#1A2420] dark:text-[#F5F0E6]">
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
                className="w-full accent-[#7F8C6A] cursor-pointer"
              />
            </div>
          </div>

          {/* 4. Rendering */}
          <div className="pt-4 border-t border-[#E5DEC9] dark:border-[#283530] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#1A2420] dark:text-[#F5F0E6] flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#7F8C6A]" />
                Rendering
              </span>
              <span className="text-[10px] font-mono text-[#6B7870] dark:text-[#8E9B93]">
                {gpu.hardwareAccelerated ? 'GPU' : '2D'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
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
                  className={`py-1.5 px-2 rounded-lg border text-[11px] transition-colors ${
                    settings.renderingMode === opt.id
                      ? 'border-[#1E3B2F] dark:border-[#C8B48A] bg-[#1E3B2F]/10 dark:bg-[#C8B48A]/15 text-[#1E3B2F] dark:text-[#F5F0E6]'
                      : 'border-[#DFD7C5] dark:border-[#2E3C37] text-[#4B5850] dark:text-[#B5BFB8] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Updates */}
          {onOpenUpdates && (
            <div className="pt-4 border-t border-[#E5DEC9] dark:border-[#283530]">
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-semibold text-[#1A2420] dark:text-[#F5F0E6] flex items-center gap-1.5">
                    {updateStatus === 'update-available' ? (
                      <Sparkles className="w-3.5 h-3.5 text-[#C8B48A]" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#7F8C6A]" />
                    )}
                    <span>Updates</span>
                  </div>
                  <p className="text-[11px] font-mono text-[#6B7870] dark:text-[#8E9B93]">
                    {updateStatus === 'update-available' && latestUpdateVersion
                      ? `v${latestUpdateVersion} available`
                      : updateStatus === 'checking'
                        ? 'Checking...'
                        : updateStatus === 'offline'
                          ? `v${currentVersion} · Offline`
                          : `v${currentVersion}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUpdates();
                  }}
                  className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap transition-colors ${
                    updateStatus === 'update-available'
                      ? 'bg-[#1E3B2F] hover:bg-[#284D3E] dark:bg-[#C8B48A] dark:hover:bg-[#D5C198] text-[#F5F0E6] dark:text-[#141918]'
                      : 'bg-[#EFE9DC] dark:bg-[#24312C] hover:bg-[#E4DCCB] dark:hover:bg-[#2C3B36] text-[#1A2420] dark:text-[#F5F0E6]'
                  }`}
                >
                  <RefreshCw className={`w-3 h-3 ${updateStatus === 'checking' ? 'animate-spin' : ''}`} />
                  {updateStatus === 'update-available' ? 'Update' : 'Check'}
                </button>
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="pt-4 border-t border-[#E5DEC9] dark:border-[#283530] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onChange(DEFAULT_DRAWING_SETTINGS);
                onRestoreDefaults();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EFE9DC] dark:bg-[#24312C] hover:bg-[#E4DCCB] dark:hover:bg-[#2C3B36] text-[#1A2420] dark:text-[#F5F0E6] whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>

            {onSaveLocalBackup && (
              <button
                type="button"
                onClick={onSaveLocalBackup}
                className="px-3.5 py-1.5 rounded-lg bg-[#1E3B2F] hover:bg-[#284D3E] dark:bg-[#C8B48A] dark:hover:bg-[#D5C198] text-[#F5F0E6] dark:text-[#141918] whitespace-nowrap transition-colors"
              >
                Save Snapshot
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
