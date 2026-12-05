import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Crop,
  Droplets,
  FlipHorizontal2,
  FlipVertical2,
  Group,
  Palette,
  RotateCw,
  Trash2,
  Undo2,
  Ungroup,
} from 'lucide-react';
import type {
  BoundingBox,
  ImageObject,
  SelectedObjectRef,
  ShapeFillPattern,
  ShapeObject,
  StrokeObject,
  ViewportTransform,
} from '../types';

const QUICK_RECOLORS = ['#F5F0E6', '#C8B48A', '#7F8C6A', '#1A2420', '#FB923C', '#38BDF8', '#F472B6'];
const QUICK_FILLS = [
  { label: 'No Fill', value: 'transparent' },
  { label: 'Sage', value: 'rgba(127, 140, 106, 0.24)' },
  { label: 'Sand', value: 'rgba(200, 180, 138, 0.24)' },
  { label: 'Forest', value: 'rgba(30, 59, 47, 0.34)' },
  { label: 'Sky', value: 'rgba(56, 189, 248, 0.22)' },
  { label: 'Amber', value: 'rgba(251, 146, 60, 0.22)' },
];

interface SelectionBarProps {
  selectedRefs: SelectedObjectRef[];
  selectionBounds: BoundingBox | null;
  viewport: ViewportTransform;
  selectedOpacity: number;
  selectedImage: ImageObject | null;
  selectedConvertedShape?: ShapeObject | null;
  onRestoreOriginalStroke?: (shapeId: string) => void;
  selectedSmoothedStroke?: StrokeObject | null;
  onRestoreRawInk?: (strokeId: string) => void;
  onRecolor: (hex: string) => void;
  onResizeStroke: (size: number) => void;
  onFillShape: (fill: string) => void;
  onPatternShape?: (pattern: ShapeFillPattern) => void;
  onChangeOpacity: (opacity: number) => void;
  onDuplicate: () => void;
  onRotate: (deg: number) => void;
  onFlip: (axis: 'horizontal' | 'vertical') => void;
  onGroup: () => void;
  onUngroup: () => void;
  onLayer: (dir: 'front' | 'back') => void;
  onUpdateImageCrop: (imageId: string, crop: ImageObject['crop']) => void;
  onDelete: () => void;
}

export const SelectionBar: React.FC<SelectionBarProps> = React.memo(({
  selectedRefs,
  selectionBounds,
  viewport,
  selectedOpacity,
  selectedImage,
  selectedConvertedShape,
  onRestoreOriginalStroke,
  selectedSmoothedStroke,
  onRestoreRawInk,
  onRecolor,
  onResizeStroke,
  onFillShape,
  onPatternShape,
  onChangeOpacity,
  onDuplicate,
  onRotate,
  onFlip,
  onGroup,
  onUngroup,
  onLayer,
  onUpdateImageCrop,
  onDelete,
}) => {
  const [openPopover, setOpenPopover] = useState<null | 'opacity' | 'style' | 'crop'>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  // Close nested popovers whenever selection changes
  const selKey = selectedRefs.map((r) => `${r.kind}:${r.id}`).join(',');
  useEffect(() => {
    setOpenPopover(null);
  }, [selKey]);

  if (selectedRefs.length === 0) return null;
  if (selectedRefs.every((r) => r.kind === 'text')) return null;

  const hasShape = selectedRefs.some((r) => r.kind === 'shape');
  const hasStrokeOrShape = selectedRefs.some((r) => r.kind === 'stroke' || r.kind === 'shape');

  let stylePos: React.CSSProperties = {
    top: 12,
    left: '50%',
    transform: 'translateX(-50%)',
  };

  if (selectionBounds) {
    const parentEl = barRef.current?.parentElement;
    const containerW = parentEl?.clientWidth || window.innerWidth;
    const containerH = parentEl?.clientHeight || window.innerHeight;
    const barW = barRef.current?.offsetWidth || 340;

    const screenCx = ((selectionBounds.minX + selectionBounds.maxX) / 2) * viewport.scale + viewport.x;
    const screenTop = selectionBounds.minY * viewport.scale + viewport.y;
    const screenBottom = selectionBounds.maxY * viewport.scale + viewport.y;

    const halfW = barW / 2;
    const clampedLeft = Math.max(halfW + 12, Math.min(containerW - halfW - 12, screenCx));
    const preferredTop = screenTop - 64;
    const fallbackBottom = Math.min(containerH - 56, screenBottom + 18);
    const finalTop = preferredTop >= 10 ? preferredTop : fallbackBottom;

    stylePos = {
      top: Math.max(10, Math.min(containerH - 56, finalTop)),
      left: clampedLeft,
      transform: 'translateX(-50%)',
    };
  }

  return (
    <div
      ref={barRef}
      style={stylePos}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-30 flex items-center gap-0.5 px-2 py-1 rounded-xl bg-[#FCFBF8]/95 dark:bg-[#1C2522]/95 backdrop-blur-md border border-[#DFD7C5] dark:border-[#2E3C37] shadow-xl text-xs select-none"
    >
      {/* Core Shape / Object Quick Actions */}
      <button
        type="button"
        onClick={onDuplicate}
        title="Copy / Duplicate"
        className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] transition-colors"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>

      {/* Opacity Popover */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenPopover((v) => (v === 'opacity' ? null : 'opacity'))}
          title="Opacity"
          className={`flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-sans tabular-nums font-medium transition-colors ${
            openPopover === 'opacity'
              ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
              : 'text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
          }`}
        >
          <Droplets className="w-3.5 h-3.5" />
          <span>{Math.round(selectedOpacity * 100)}%</span>
        </button>
        {openPopover === 'opacity' && (
          <div className="absolute left-1/2 -translate-x-1/2 top-10 w-44 p-2.5 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl space-y-1.5 z-40">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5850] dark:text-[#B5BFB8]">
              <span>Opacity</span>
              <span className="font-sans tabular-nums text-[10px]">{Math.round(selectedOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={selectedOpacity}
              onChange={(e) => onChangeOpacity(Number(e.target.value))}
              className="w-full accent-[#7F8C6A] cursor-pointer"
            />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => onRotate(15)}
        title="Rotate +15°"
        className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] transition-colors"
      >
        <RotateCw className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onFlip('horizontal')}
        title="Flip Horizontal"
        className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] transition-colors"
      >
        <FlipHorizontal2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onFlip('vertical')}
        title="Flip Vertical"
        className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C] transition-colors"
      >
        <FlipVertical2 className="w-3.5 h-3.5" />
      </button>

      {/* Style Popover (Color, Width, Fill) */}
      {hasStrokeOrShape && (
        <>
          <span className="w-px h-4 mx-0.5 bg-[#DFD7C5] dark:bg-[#2E3C37]" />
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenPopover((v) => (v === 'style' ? null : 'style'))}
              title="Color, Width & Fill"
              className={`p-1.5 rounded-lg transition-colors ${
                openPopover === 'style'
                  ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                  : 'text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
            </button>
            {openPopover === 'style' && (
              <div className="absolute left-1/2 -translate-x-1/2 top-10 w-52 p-2.5 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl space-y-2.5 z-40">
                <div className="space-y-1">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
                    Stroke Color
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    {QUICK_RECOLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onRecolor(hex)}
                        title={`Color ${hex}`}
                        className="w-5 h-5 rounded-full border border-[#CFC6B3] dark:border-[#3A4A44] hover:scale-110 transition-transform"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-medium uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
                    Width
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[2, 4, 7, 12].map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => onResizeStroke(w)}
                        className="py-1 rounded-md font-sans tabular-nums text-[11px] font-medium bg-[#EFE9DC] dark:bg-[#24312C] text-[#1A2420] dark:text-[#F5F0E6] hover:bg-[#1E3B2F] dark:hover:bg-[#C8B48A] hover:text-[#F5F0E6] dark:hover:text-[#141918] transition-colors"
                      >
                        {w}px
                      </button>
                    ))}
                  </div>
                </div>
                {hasShape && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
                      Fill
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      {QUICK_FILLS.map((f) => (
                        <button
                          key={f.label}
                          type="button"
                          onClick={() => onFillShape(f.value)}
                          title={f.label}
                          className="w-6 h-6 rounded-md border border-[#CFC6B3] dark:border-[#3A4A44] flex items-center justify-center text-[9px] text-[#6B7870] dark:text-[#8E9B93] hover:scale-105 transition-transform"
                          style={{
                            backgroundColor: f.value === 'transparent' ? undefined : f.value,
                          }}
                        >
                          {f.value === 'transparent' ? '∅' : ''}
                        </button>
                      ))}
                    </div>
                    {onPatternShape && (
                      <div className="pt-1.5 space-y-1">
                        <div className="text-[10px] font-medium uppercase tracking-wider text-[#6B7870] dark:text-[#8E9B93]">
                          Hatching
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'solid' as const, label: 'None' },
                              { id: 'hatch' as const, label: 'Hatch' },
                              { id: 'cross-hatch' as const, label: 'Cross' },
                            ] as const
                          ).map((pat) => (
                            <button
                              key={pat.id}
                              type="button"
                              onClick={() => onPatternShape(pat.id)}
                              className="py-1 rounded-md text-[10px] font-medium bg-[#EFE9DC] dark:bg-[#24312C] text-[#1A2420] dark:text-[#F5F0E6] hover:bg-[#1E3B2F] dark:hover:bg-[#C8B48A] hover:text-[#F5F0E6] dark:hover:text-[#141918] transition-colors"
                            >
                              {pat.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Restore Original Handwritten Stroke */}
      {selectedConvertedShape && selectedConvertedShape.originalStroke && onRestoreOriginalStroke && (
        <button
          type="button"
          onClick={() => onRestoreOriginalStroke(selectedConvertedShape.id)}
          title="Restore original handwritten stroke"
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#1E3B2F] dark:text-[#C8B48A] bg-[#C8B48A]/18 hover:bg-[#C8B48A]/28 transition-colors whitespace-nowrap"
        >
          <Undo2 className="w-3 h-3" />
          Restore
        </button>
      )}

      {/* Non-destructive Restore Raw Ink */}
      {selectedSmoothedStroke &&
        selectedSmoothedStroke.rawPoints &&
        selectedSmoothedStroke.rawPoints.length > 1 &&
        (selectedSmoothedStroke.smoothness ?? 0) > 0 &&
        onRestoreRawInk && (
          <button
            type="button"
            onClick={() => onRestoreRawInk(selectedSmoothedStroke.id)}
            title="Restore raw ink"
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#1E3B2F] dark:text-[#B5BFB8] bg-[#7F8C6A]/18 hover:bg-[#7F8C6A]/28 transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-3 h-3" />
            Raw Ink
          </button>
        )}

      {/* Multi-object Group / Layer controls */}
      {selectedRefs.length > 1 && (
        <>
          <button
            type="button"
            onClick={onGroup}
            title="Group"
            className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
          >
            <Group className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onUngroup}
            title="Ungroup"
            className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
          >
            <Ungroup className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => onLayer('front')}
        title="Bring to Front"
        className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
      >
        <ArrowUpToLine className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onLayer('back')}
        title="Send to Back"
        className="p-1.5 rounded-lg text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]"
      >
        <ArrowDownToLine className="w-3.5 h-3.5" />
      </button>

      {/* Image Crop Popover */}
      {selectedImage && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenPopover((v) => (v === 'crop' ? null : 'crop'))}
            title="Crop Image"
            className={`p-1.5 rounded-lg ${
              openPopover === 'crop'
                ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                : 'text-[#4B5850] dark:text-[#D5DBD6] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
          </button>
          {openPopover === 'crop' && (
            <div className="absolute right-0 top-10 w-52 p-3 rounded-xl bg-[#FCFBF8] dark:bg-[#1C2522] border border-[#DFD7C5] dark:border-[#2E3C37] shadow-2xl space-y-2 z-40">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5850] dark:text-[#B5BFB8]">
                <span>Crop Image</span>
                <button
                  type="button"
                  onClick={() => onUpdateImageCrop(selectedImage.id, { x: 0, y: 0, w: 1, h: 1 })}
                  className="text-[#1E3B2F] dark:text-[#C8B48A] hover:underline"
                >
                  Reset
                </button>
              </div>
              <label className="block space-y-0.5 text-[10px] text-[#6B7870] dark:text-[#8E9B93]">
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
                  className="w-full accent-[#7F8C6A]"
                />
              </label>
              <label className="block space-y-0.5 text-[10px] text-[#6B7870] dark:text-[#8E9B93]">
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
                  className="w-full accent-[#7F8C6A]"
                />
              </label>
              <label className="block space-y-0.5 text-[10px] text-[#6B7870] dark:text-[#8E9B93]">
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
                  className="w-full accent-[#7F8C6A]"
                />
              </label>
              <label className="block space-y-0.5 text-[10px] text-[#6B7870] dark:text-[#8E9B93]">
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
                  className="w-full accent-[#7F8C6A]"
                />
              </label>
            </div>
          )}
        </div>
      )}

      <span className="w-px h-4 mx-0.5 bg-[#DFD7C5] dark:bg-[#2E3C37]" />
      <button
        type="button"
        onClick={onDelete}
        title="Delete (Del)"
        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
});
