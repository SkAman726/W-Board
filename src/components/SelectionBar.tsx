import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Crop,
  Group,
  RotateCw,
  Trash2,
  Undo2,
  Ungroup,
} from 'lucide-react';
import type { ImageObject, SelectedObjectRef, ShapeObject, StrokeObject } from '../types';

const QUICK_RECOLORS = ['#F5F4EE', '#FB923C', '#38BDF8', '#4ADE80', '#FDE047', '#F472B6', '#0F172A'];

interface SelectionBarProps {
  selectedRefs: SelectedObjectRef[];
  selectedImage: ImageObject | null;
  selectedConvertedShape?: ShapeObject | null;
  onRestoreOriginalStroke?: (shapeId: string) => void;
  selectedSmoothedStroke?: StrokeObject | null;
  onRestoreRawInk?: (strokeId: string) => void;
  onRecolor: (hex: string) => void;
  onResizeStroke: (size: number) => void;
  onFillShape: (fill: string) => void;
  onDuplicate: () => void;
  onRotate: (deg: number) => void;
  onGroup: () => void;
  onUngroup: () => void;
  onLayer: (dir: 'front' | 'back') => void;
  onUpdateImageCrop: (imageId: string, crop: ImageObject['crop']) => void;
  onDelete: () => void;
}

export const SelectionBar: React.FC<SelectionBarProps> = ({
  selectedRefs,
  selectedImage,
  selectedConvertedShape,
  onRestoreOriginalStroke,
  selectedSmoothedStroke,
  onRestoreRawInk,
  onRecolor,
  onResizeStroke,
  onFillShape,
  onDuplicate,
  onRotate,
  onGroup,
  onUngroup,
  onLayer,
  onUpdateImageCrop,
  onDelete,
}) => {
  const [cropOpen, setCropOpen] = useState(false);

  if (selectedRefs.length === 0) return null;

  const hasShape = selectedRefs.some((r) => r.kind === 'shape');
  const hasStrokeOrShape = selectedRefs.some((r) => r.kind === 'stroke' || r.kind === 'shape');

  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#1A202A]/95 backdrop-blur-md border border-slate-200 dark:border-[#2C3545] shadow-xl text-xs select-none">
      {/* Quick Recolor Dots */}
      <div className="flex items-center gap-1 pr-1.5 border-r border-slate-200 dark:border-[#2C3545]">
        {QUICK_RECOLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onRecolor(hex)}
            title={`Recolor ${hex}`}
            className="w-4 h-4 rounded-full border border-slate-300 dark:border-[#3D475C] hover:scale-110 transition-transform"
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>

      {/* Stroke width quick stepper */}
      {hasStrokeOrShape && (
        <div className="flex items-center gap-1 pr-1.5 border-r border-slate-200 dark:border-[#2C3545]">
          {[2, 4, 7, 12].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onResizeStroke(w)}
              title={`Stroke width ${w}px`}
              className="px-1.5 py-0.5 rounded font-mono text-[10px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
            >
              {w}
            </button>
          ))}
        </div>
      )}

      {/* Shape fill quick toggle */}
      {hasShape && (
        <div className="flex items-center gap-1 pr-1.5 border-r border-slate-200 dark:border-[#2C3545]">
          <button
            type="button"
            onClick={() => onFillShape('transparent')}
            title="Clear fill"
            className="px-1.5 py-0.5 rounded text-[10px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
          >
            No Fill
          </button>
          <button
            type="button"
            onClick={() => onFillShape('rgba(56, 189, 248, 0.18)')}
            title="Tint fill"
            className="w-4 h-4 rounded border border-sky-400 bg-sky-400/25 hover:scale-110 transition-transform"
          />
        </div>
      )}

      {/* Restore Original Handwritten Stroke (for converted shapes) */}
      {selectedConvertedShape && selectedConvertedShape.originalStroke && onRestoreOriginalStroke && (
        <div className="flex items-center pr-1.5 border-r border-slate-200 dark:border-[#2C3545]">
          <button
            type="button"
            onClick={() => onRestoreOriginalStroke(selectedConvertedShape.id)}
            title="Restore original handwritten stroke"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-3 h-3" />
            Restore Stroke
          </button>
        </div>
      )}

      {/* Non-destructive Restore Raw Ink (for stabilized strokes with preserved rawPoints) */}
      {selectedSmoothedStroke &&
        selectedSmoothedStroke.rawPoints &&
        selectedSmoothedStroke.rawPoints.length > 1 &&
        (selectedSmoothedStroke.smoothness ?? 0) > 0 &&
        onRestoreRawInk && (
          <div className="flex items-center pr-1.5 border-r border-slate-200 dark:border-[#2C3545]">
            <button
              type="button"
              onClick={() => onRestoreRawInk(selectedSmoothedStroke.id)}
              title="Restore untouched 0% raw stylus ink"
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3 h-3" />
              Raw Ink
            </button>
          </div>
        )}

      {/* Transform & Layer Actions */}
      <button
        type="button"
        onClick={onDuplicate}
        title="Duplicate"
        className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onRotate(15)}
        title="Rotate +15°"
        className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
      >
        <RotateCw className="w-3.5 h-3.5" />
      </button>
      {selectedRefs.length > 1 && (
        <button
          type="button"
          onClick={onGroup}
          title="Group"
          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
        >
          <Group className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={onUngroup}
        title="Ungroup"
        className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
      >
        <Ungroup className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onLayer('front')}
        title="Bring to Front"
        className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
      >
        <ArrowUpToLine className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onLayer('back')}
        title="Send to Back"
        className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]"
      >
        <ArrowDownToLine className="w-3.5 h-3.5" />
      </button>

      {/* Image Crop Popover */}
      {selectedImage && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setCropOpen((v) => !v)}
            title="Crop Image"
            className={`p-1.5 rounded-md ${
              cropOpen
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#262F3E]'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
          </button>
          {cropOpen && (
            <div className="absolute right-0 top-9 w-52 p-3 rounded-xl bg-white dark:bg-[#1A202A] border border-slate-200 dark:border-[#2C3545] shadow-2xl space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span>Crop Image</span>
                <button
                  type="button"
                  onClick={() => onUpdateImageCrop(selectedImage.id, { x: 0, y: 0, w: 1, h: 1 })}
                  className="text-blue-500 hover:underline"
                >
                  Reset
                </button>
              </div>
              <label className="block space-y-0.5 text-[10px] text-slate-500">
                <span>Left ({Math.round(selectedImage.crop.x * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={selectedImage.crop.x}
                  onChange={(e) => {
                    const x = Number(e.target.value);
                    onUpdateImageCrop(selectedImage.id, {
                      ...selectedImage.crop,
                      x,
                      w: Math.max(0.2, Math.min(selectedImage.crop.w, 1 - x)),
                    });
                  }}
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-0.5 text-[10px] text-slate-500">
                <span>Width ({Math.round(selectedImage.crop.w * 100)}%)</span>
                <input
                  type="range"
                  min={0.2}
                  max={1 - selectedImage.crop.x}
                  step={0.02}
                  value={selectedImage.crop.w}
                  onChange={(e) =>
                    onUpdateImageCrop(selectedImage.id, { ...selectedImage.crop, w: Number(e.target.value) })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-0.5 text-[10px] text-slate-500">
                <span>Top ({Math.round(selectedImage.crop.y * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={selectedImage.crop.y}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    onUpdateImageCrop(selectedImage.id, {
                      ...selectedImage.crop,
                      y,
                      h: Math.max(0.2, Math.min(selectedImage.crop.h, 1 - y)),
                    });
                  }}
                  className="w-full accent-blue-500"
                />
              </label>
              <label className="block space-y-0.5 text-[10px] text-slate-500">
                <span>Height ({Math.round(selectedImage.crop.h * 100)}%)</span>
                <input
                  type="range"
                  min={0.2}
                  max={1 - selectedImage.crop.y}
                  step={0.02}
                  value={selectedImage.crop.h}
                  onChange={(e) =>
                    onUpdateImageCrop(selectedImage.id, { ...selectedImage.crop, h: Number(e.target.value) })
                  }
                  className="w-full accent-blue-500"
                />
              </label>
            </div>
          )}
        </div>
      )}

      <span className="w-px h-4 bg-slate-200 dark:bg-[#2C3545]" />
      <button
        type="button"
        onClick={onDelete}
        title="Delete selection (Del)"
        className="p-1.5 rounded-md text-red-500 hover:bg-red-500/10"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
