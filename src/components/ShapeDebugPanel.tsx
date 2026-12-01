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
    <aside className="absolute bottom-4 left-4 z-30 w-72 rounded-xl bg-[#FCFBF8]/95 dark:bg-[#1C2522]/95 backdrop-blur-md border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl text-xs text-[#1A2420] dark:text-[#F5F0E6] select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#E5DEC9] dark:border-[#283530] bg-[#EFE9DC]/65 dark:bg-[#171F1D]/80">
        <div className="flex items-center gap-1.5 font-medium text-[11px]">
          <Bug className="w-3.5 h-3.5 text-[#C8B48A]" />
          <span>Shape Debug</span>
        </div>
        <div className="flex items-center gap-1">
          {debug && (
            <button
              type="button"
              onClick={onClearDebug}
              title="Clear overlay"
              className="px-1.5 py-0.5 rounded text-[10px] text-[#6B7870] dark:text-[#8E9B93] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] hover:bg-[#E4DCCB] dark:hover:bg-[#24302C]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Debug Mode"
            className="p-1 rounded text-[#6B7870] dark:text-[#8E9B93] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] hover:bg-[#E4DCCB] dark:hover:bg-[#24302C]"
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
                <div className="text-[10px] uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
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
                      ? 'bg-[#7F8C6A]/18 text-[#1E3B2F] dark:text-[#C8B48A] border border-[#7F8C6A]/35'
                      : 'bg-[#C8B48A]/18 text-[#6B5A38] dark:text-[#C8B48A] border border-[#C8B48A]/35'
                  }`}
                >
                  {debug.accepted ? 'Accepted' : 'Preserved'} · {Math.round(debug.confidence * 100)}%
                </span>
              </div>
            </div>

            {debug.rejectionReason && (
              <div className="text-[11px] px-2 py-1 rounded bg-[#C8B48A]/14 text-[#4B5850] dark:text-[#D5DBD6] border border-[#C8B48A]/25">
                {debug.rejectionReason}
              </div>
            )}

            {/* Geometric metrics */}
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-lg bg-[#EFE9DC] dark:bg-[#141A18] px-2 py-1.5">
                <div className="text-[10px] text-[#6B7870] dark:text-[#8E9B93]">Corners</div>
                <div className="font-mono font-semibold text-[#C8B48A]">
                  {debug.detectedCorners.length}
                </div>
              </div>
              <div className="rounded-lg bg-[#EFE9DC] dark:bg-[#141A18] px-2 py-1.5">
                <div className="text-[10px] text-[#6B7870] dark:text-[#8E9B93]">Segments</div>
                <div className="font-mono font-semibold text-[#7F8C6A]">
                  {debug.fittedSegments.length}
                </div>
              </div>
              <div className="rounded-lg bg-[#EFE9DC] dark:bg-[#141A18] px-2 py-1.5">
                <div className="text-[10px] text-[#6B7870] dark:text-[#8E9B93]">Closure</div>
                <div className="font-mono font-semibold">
                  {debug.isClosed ? `${Math.round(debug.closureRatio * 100)}%` : 'Open'}
                </div>
              </div>
            </div>

            {debug.ellipseFit && (
              <div className="flex items-center justify-between text-[10px] font-mono text-[#6B7870] dark:text-[#8E9B93] px-1">
                <span>Ell RMS: {debug.ellipseFit.rmsError.toFixed(3)}</span>
                <span>CurvU: {debug.ellipseFit.curvatureUniformity.toFixed(2)}</span>
                <span>CrnEv: {debug.ellipseFit.cornerEvidence.toFixed(2)}</span>
              </div>
            )}

            {/* Classification Scores */}
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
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
                          <span className={`capitalize ${isTop ? 'font-semibold' : 'text-[#4B5850] dark:text-[#B5BFB8]'}`}>
                            {cls}
                          </span>
                          <span className="font-mono tabular-nums text-[10px]">{pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#DFD7C5] dark:bg-[#25322D] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isTop
                                ? debug.accepted
                                  ? 'bg-[#7F8C6A]'
                                  : 'bg-[#C8B48A]'
                                : 'bg-[#7F8C6A]/55'
                            }`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-[#6B7870] dark:text-[#8E9B93] italic">No closed or straight-line score.</div>
              )}
            </div>

            {/* Canvas Overlay Legend */}
            <div className="flex items-center gap-3 text-[10px] text-[#6B7870] dark:text-[#8E9B93] pt-1 border-t border-[#E5DEC9] dark:border-[#283530]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#C8B48A]" /> Corners
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[#7F8C6A]" /> Segments
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[#1E3B2F] dark:bg-[#F5F0E6]" /> Quad
              </span>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-[#6B7870] dark:text-[#8E9B93] leading-relaxed">
            Draw a stroke to inspect detected corners, fitted lines, and shape scores.
          </div>
        )}

        {/* Configurable Recognition Thresholds */}
        <div className="pt-2.5 border-t border-[#E5DEC9] dark:border-[#283530] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
              Parameters
            </span>
            <button
              type="button"
              onClick={() => onChangeConfig(DEFAULT_SHAPE_RECOGNITION_CONFIG)}
              title="Reset to defaults"
              className="flex items-center gap-1 text-[10px] text-[#1E3B2F] dark:text-[#C8B48A] hover:underline"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Defaults
            </button>
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#4B5850] dark:text-[#B5BFB8]">Confidence Threshold</span>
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
              className="w-full accent-[#7F8C6A]"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#4B5850] dark:text-[#B5BFB8]">Angle Tolerance</span>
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
              className="w-full accent-[#7F8C6A]"
            />
          </label>
        </div>
      </div>
    </aside>
  );
};
