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
    <aside className="absolute bottom-4 left-4 z-30 w-72 rounded-xl bg-th-surface/95 backdrop-blur-md border border-th-border shadow-2xl th-card text-xs text-th-fg select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-th-header-border bg-th-header text-th-header-fg">
        <div className="flex items-center gap-1.5 font-medium text-[11px]">
          <Bug className="w-3.5 h-3.5" />
          <span>Shape Debug</span>
        </div>
        <div className="flex items-center gap-1">
          {debug && (
            <button
              type="button"
              onClick={onClearDebug}
              title="Clear overlay"
              className="px-1.5 py-0.5 rounded text-[10px] text-th-header-muted hover:text-th-header-fg hover:bg-th-header-hover transition-colors"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Debug Mode"
            className="p-1 rounded text-th-header-muted hover:text-th-header-fg hover:bg-th-header-hover transition-colors"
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
                <div className="text-[10px] uppercase tracking-wider text-th-muted">
                  Selected Shape
                </div>
                <div className="font-mono text-sm font-semibold capitalize truncate">
                  {debug.selectedShape ?? 'None'}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span
                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                    debug.accepted
                      ? 'bg-th-accent text-th-accent-fg border-th-accent'
                      : 'bg-th-surface-2 text-th-fg border-th-border'
                  }`}
                >
                  {debug.accepted ? 'Accepted' : 'Preserved'} · {Math.round(debug.confidence * 100)}%
                </span>
              </div>
            </div>

            {debug.rejectionReason && (
              <div className="text-[11px] px-2 py-1 rounded bg-th-surface-2 text-th-fg-2 border border-th-border">
                {debug.rejectionReason}
              </div>
            )}

            {/* Geometric metrics */}
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-lg bg-th-surface-2 border border-th-border/60 px-2 py-1.5">
                <div className="text-[10px] text-th-muted">Corners</div>
                <div className="font-mono font-semibold text-th-fg">
                  {debug.detectedCorners.length}
                </div>
              </div>
              <div className="rounded-lg bg-th-surface-2 border border-th-border/60 px-2 py-1.5">
                <div className="text-[10px] text-th-muted">Segments</div>
                <div className="font-mono font-semibold text-th-accent-2">
                  {debug.fittedSegments.length}
                </div>
              </div>
              <div className="rounded-lg bg-th-surface-2 border border-th-border/60 px-2 py-1.5">
                <div className="text-[10px] text-th-muted">Closure</div>
                <div className="font-mono font-semibold">
                  {debug.isClosed ? `${Math.round(debug.closureRatio * 100)}%` : 'Open'}
                </div>
              </div>
            </div>

            {debug.ellipseFit && (
              <div className="flex items-center justify-between text-[10px] font-mono text-th-muted px-1">
                <span>Ell RMS: {debug.ellipseFit.rmsError.toFixed(3)}</span>
                <span>CurvU: {debug.ellipseFit.curvatureUniformity.toFixed(2)}</span>
                <span>CrnEv: {debug.ellipseFit.cornerEvidence.toFixed(2)}</span>
              </div>
            )}

            {/* Classification Scores */}
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-th-muted">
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
                          <span className={`capitalize ${isTop ? 'font-semibold text-th-fg' : 'text-th-fg-2'}`}>
                            {cls}
                          </span>
                          <span className="font-mono tabular-nums text-[10px]">{pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-th-border overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isTop
                                ? debug.accepted
                                  ? 'bg-th-accent'
                                  : 'bg-th-accent-2'
                                : 'bg-th-muted/60'
                            }`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-th-muted italic">No closed or straight-line score.</div>
              )}
            </div>

            {/* Canvas Overlay Legend */}
            <div className="flex items-center gap-3 text-[10px] text-th-muted pt-1 border-t border-th-border">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-th-accent" /> Corners
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-th-accent-2" /> Segments
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-th-fg" /> Quad
              </span>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-th-muted leading-relaxed">
            Draw a stroke to inspect detected corners, fitted lines, and shape scores.
          </div>
        )}

        {/* Configurable Recognition Thresholds */}
        <div className="pt-2.5 border-t border-th-border space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-th-muted">
              Parameters
            </span>
            <button
              type="button"
              onClick={() => onChangeConfig(DEFAULT_SHAPE_RECOGNITION_CONFIG)}
              title="Reset to defaults"
              className="flex items-center gap-1 text-[10px] font-semibold text-th-fg underline decoration-th-accent underline-offset-2 hover:opacity-80"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Defaults
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-th-fg-2">Confidence Threshold</span>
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
              className="w-full accent-th-accent"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-th-fg-2">Angle Tolerance</span>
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
              className="w-full accent-th-accent"
            />
          </label>
        </div>
      </div>
    </aside>
  );
};
