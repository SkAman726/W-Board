import React from 'react';
import { Bug, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_SHAPE_RECOGNITION_CONFIG,
  type CandidateShapeClass,
  type ShapeClassificationDebug,
  type ShapeRecognitionConfig,
} from '../engine/shapeRecognition';

interface ShapeDebugPanelProps {
  debug: ShapeClassificationDebug | null;
  config: ShapeRecognitionConfig;
  onChangeConfig: (next: ShapeRecognitionConfig) => void;
  onClearDebug: () => void;
  onClose: () => void;
}

const SCORE_ORDER: CandidateShapeClass[] = [
  'square',
  'rectangle',
  'circle',
  'ellipse',
  'triangle',
  'diamond',
  'polygon',
  'line',
  'arrow',
];

export const ShapeDebugPanel: React.FC<ShapeDebugPanelProps> = ({
  debug,
  config,
  onChangeConfig,
  onClearDebug,
  onClose,
}) => {
  const rankedScores = debug
    ? SCORE_ORDER.map((cls) => ({ cls, score: debug.scores[cls] ?? 0 }))
        .filter((item) => item.score > 0.005)
        .sort((a, b) => b.score - a.score)
    : [];

  return (
    <aside className="absolute bottom-4 left-4 z-30 w-72 rounded-xl bg-white/95 dark:bg-[#141820]/95 backdrop-blur-md border border-slate-200 dark:border-[#2C3545] shadow-2xl text-xs text-slate-800 dark:text-slate-100 select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-[#262E3D] bg-slate-50/80 dark:bg-[#1A202A]/80">
        <div className="flex items-center gap-1.5 font-medium text-[11px]">
          <Bug className="w-3.5 h-3.5 text-amber-500" />
          <span>Shape Recognition Debug</span>
        </div>
        <div className="flex items-center gap-1">
          {debug && (
            <button
              type="button"
              onClick={onClearDebug}
              title="Clear overlay"
              className="px-1.5 py-0.5 rounded text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#273040]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Debug Mode"
            className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#273040]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-3 space-y-3">
        {/* Live Recognition Result */}
        {debug ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Selected Shape
                </div>
                <div className="font-mono text-sm font-semibold capitalize truncate">
                  {debug.selectedShape ?? 'None'}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span
                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                    debug.accepted
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {debug.accepted ? 'Accepted' : 'Preserved'} · {Math.round(debug.confidence * 100)}%
                </span>
              </div>
            </div>

            {debug.rejectionReason && (
              <div className="text-[11px] px-2 py-1 rounded bg-amber-500/10 text-amber-800 dark:text-amber-200 border border-amber-500/20">
                {debug.rejectionReason}
              </div>
            )}

            {/* Geometric metrics */}
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-lg bg-slate-100 dark:bg-[#1E2532] px-2 py-1.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Corners</div>
                <div className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                  {debug.detectedCorners.length}
                </div>
              </div>
              <div className="rounded-lg bg-slate-100 dark:bg-[#1E2532] px-2 py-1.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Segments</div>
                <div className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                  {debug.fittedSegments.length}
                </div>
              </div>
              <div className="rounded-lg bg-slate-100 dark:bg-[#1E2532] px-2 py-1.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Closure</div>
                <div className="font-mono font-semibold">
                  {debug.isClosed ? `${Math.round(debug.closureRatio * 100)}%` : 'Open'}
                </div>
              </div>
            </div>

            {debug.ellipseFit && (
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 px-1">
                <span>Ell RMS: {debug.ellipseFit.rmsError.toFixed(3)}</span>
                <span>CurvU: {debug.ellipseFit.curvatureUniformity.toFixed(2)}</span>
                <span>CrnEv: {debug.ellipseFit.cornerEvidence.toFixed(2)}</span>
              </div>
            )}

            {/* Classification Scores */}
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Classification Scores
              </div>
              {rankedScores.length > 0 ? (
                <div className="space-y-1">
                  {rankedScores.map(({ cls, score }) => {
                    const pct = Math.round(score * 100);
                    const isTop = debug.selectedShape === cls;
                    return (
                      <div key={cls} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={`capitalize ${isTop ? 'font-semibold' : 'text-slate-600 dark:text-slate-300'}`}>
                            {cls}
                          </span>
                          <span className="font-mono tabular-nums text-[10px]">{pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#232B3A] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isTop
                                ? debug.accepted
                                  ? 'bg-emerald-500'
                                  : 'bg-amber-500'
                                : 'bg-sky-500/70'
                            }`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 italic">No closed or straight-line score.</div>
              )}
            </div>

            {/* Canvas Overlay Legend */}
            <div className="flex items-center gap-3 text-[10px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-[#242C3B]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Corners
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-cyan-400" /> Segments
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-emerald-400" /> Quad
              </span>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Draw any stroke (or draw and hold to snap) to inspect detected corners, fitted lines, and shape scores.
          </div>
        )}

        {/* Configurable Recognition Thresholds */}
        <div className="pt-2.5 border-t border-slate-200 dark:border-[#262E3D] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Parameters
            </span>
            <button
              type="button"
              onClick={() => onChangeConfig(DEFAULT_SHAPE_RECOGNITION_CONFIG)}
              title="Reset to defaults"
              className="flex items-center gap-1 text-[10px] text-blue-500 hover:underline"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Defaults
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600 dark:text-slate-300">Confidence Threshold</span>
              <span className="font-mono tabular-nums font-medium">
                {Math.round(config.confidenceThreshold * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={0.9}
              step={0.02}
              value={config.confidenceThreshold}
              onChange={(e) =>
                onChangeConfig({ ...config, confidenceThreshold: Number(e.target.value) })
              }
              className="w-full accent-blue-500"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-600 dark:text-slate-300">Angle Tolerance</span>
              <span className="font-mono tabular-nums font-medium">{config.angleToleranceDeg}°</span>
            </div>
            <input
              type="range"
              min={10}
              max={35}
              step={1}
              value={config.angleToleranceDeg}
              onChange={(e) =>
                onChangeConfig({ ...config, angleToleranceDeg: Number(e.target.value) })
              }
              className="w-full accent-blue-500"
            />
          </label>
        </div>
      </div>
    </aside>
  );
};
