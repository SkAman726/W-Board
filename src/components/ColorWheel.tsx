import React, { useEffect, useRef, useState } from 'react';
import { Plus, Star } from 'lucide-react';
import { COLOR_PALETTE_CATEGORIES } from '../lib/defaults';

interface ColorWheelProps {
  color: string;
  onChange: (hex: string) => void;
  recentColors: string[];
  favoriteColors: string[];
  customColors: string[];
  onToggleFavorite: (hex: string) => void;
  onAddCustomColor: (hex: string) => void;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 59, g: 130, b: 246 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (h < 60) [rn, gn, bn] = [c, x, 0];
  else if (h < 120) [rn, gn, bn] = [x, c, 0];
  else if (h < 180) [rn, gn, bn] = [0, c, x];
  else if (h < 240) [rn, gn, bn] = [0, x, c];
  else if (h < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

export const ColorWheel: React.FC<ColorWheelProps> = ({
  color,
  onChange,
  recentColors,
  favoriteColors,
  customColors,
  onToggleFavorite,
  onAddCustomColor,
}) => {
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draggingWheel, setDraggingWheel] = useState(false);
  const [activeCategory, setActiveCategory] = useState(COLOR_PALETTE_CATEGORIES[0].name);
  const [hexDraft, setHexDraft] = useState(color.toUpperCase());

  const rgb = hexToRgb(color);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);

  useEffect(() => {
    setHexDraft(color.toUpperCase());
  }, [color]);

  // Draw crisp Concepts-inspired circular hue-saturation disc
  useEffect(() => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const size = 164;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 4;

    ctx.clearRect(0, 0, size, size);

    // Draw 360 hue wedges with radial saturation gradient
    for (let angle = 0; angle < 360; angle += 1) {
      const startRad = ((angle - 1) * Math.PI) / 180;
      const endRad = ((angle + 1) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startRad, endRad);
      ctx.closePath();

      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, `hsl(${angle}, 0%, ${Math.round(hsl.l)}%)`);
      grad.addColorStop(1, `hsl(${angle}, 100%, ${Math.round(Math.max(25, Math.min(75, hsl.l)))}%)`);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Subtle outer hairline
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Active indicator dot
    const rad = (hsl.h * Math.PI) / 180;
    const dist = (hsl.s / 100) * radius;
    const px = cx + Math.cos(rad) * dist;
    const py = cy + Math.sin(rad) * dist;

    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, 7.5, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.stroke();
  }, [color, hsl.h, hsl.s, hsl.l]);

  const pickFromWheel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const dx = e.clientX - rect.left - cx;
    const dy = e.clientY - rect.top - cy;
    const radius = rect.width / 2 - 4;
    const dist = Math.min(radius, Math.hypot(dx, dy));
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const sat = (dist / radius) * 100;
    const targetL = hsl.l < 12 || hsl.l > 92 ? 52 : hsl.l;
    const nextRgb = hslToRgb(deg, sat, targetL);
    onChange(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
  };

  const isFavorite = favoriteColors.some((c) => c.toUpperCase() === color.toUpperCase());
  const categoryColors =
    COLOR_PALETTE_CATEGORIES.find((c) => c.name === activeCategory)?.colors ||
    COLOR_PALETTE_CATEGORIES[0].colors;

  return (
    <div className="space-y-3">
      {/* Circular Wheel + Lightness Slider */}
      <div className="flex flex-col items-center gap-2.5">
        <canvas
          ref={wheelCanvasRef}
          style={{ width: 164, height: 164 }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDraggingWheel(true);
            pickFromWheel(e);
          }}
          onPointerMove={(e) => {
            if (draggingWheel) pickFromWheel(e);
          }}
          onPointerUp={() => setDraggingWheel(false)}
          className="cursor-crosshair rounded-full canvas-no-touch"
        />

        <div className="w-full space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#6B7870] dark:text-[#8E9B93]">
            <span>Lightness</span>
            <span className="font-sans tabular-nums">{Math.round(hsl.l)}%</span>
          </div>
          <input
            type="range"
            min={5}
            max={98}
            value={Math.round(hsl.l)}
            onChange={(e) => {
              const nextL = Number(e.target.value);
              const nextRgb = hslToRgb(hsl.h, hsl.s, nextL);
              onChange(rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b));
            }}
            className="w-full h-2 rounded-lg appearance-none cursor-pointer accent-[#7F8C6A]"
            style={{
              background: `linear-gradient(to right, #000000, hsl(${Math.round(hsl.h)}, ${Math.round(
                hsl.s
              )}%, 50%), #ffffff)`,
            }}
          />
        </div>
      </div>

      {/* HEX & RGB Inputs + Favorite / Save Custom */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5">
          <span
            className="w-7 h-7 rounded-md border border-[#CFC6B3] dark:border-[#3A4A44] shrink-0"
            style={{ backgroundColor: color }}
          />
          <input
            value={hexDraft}
            onChange={(e) => setHexDraft(e.target.value)}
            onBlur={() => {
              if (/^#[0-9A-Fa-f]{6}$/.test(hexDraft.trim())) {
                onChange(hexDraft.trim().toUpperCase());
              } else {
                setHexDraft(color.toUpperCase());
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && /^#[0-9A-Fa-f]{6}$/.test(hexDraft.trim())) {
                onChange(hexDraft.trim().toUpperCase());
              }
            }}
            aria-label="HEX color"
            className="flex-1 min-w-0 px-2 py-1 text-xs font-sans tabular-nums rounded-md bg-[#EFE9DC] dark:bg-[#141A18] border border-[#DFD7C5] dark:border-[#2E3C37] text-[#1A2420] dark:text-[#F5F0E6] outline-none focus:border-[#7F8C6A] dark:focus:border-[#C8B48A]"
          />
          <button
            type="button"
            onClick={() => onToggleFavorite(color.toUpperCase())}
            title={isFavorite ? 'Remove from favorites' : 'Add to favorite colors'}
            className={`p-1.5 rounded-md border transition-colors ${
              isFavorite
                ? 'border-[#C8B48A]/60 bg-[#C8B48A]/18 text-[#C8B48A]'
                : 'border-[#DFD7C5] dark:border-[#2E3C37] text-[#6B7870] dark:text-[#8E9B93] hover:text-[#1A2420] dark:hover:text-[#F5F0E6]'
            }`}
          >
            <Star className="w-3.5 h-3.5" fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            onClick={() => onAddCustomColor(color.toUpperCase())}
            title="Save to custom swatches"
            className="p-1.5 rounded-md border border-[#DFD7C5] dark:border-[#2E3C37] text-[#6B7870] dark:text-[#8E9B93] hover:text-[#1A2420] dark:hover:text-[#F5F0E6] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(['r', 'g', 'b'] as const).map((ch) => (
            <label key={ch} className="flex items-center gap-1 px-1.5 py-1 rounded bg-[#EFE9DC] dark:bg-[#141A18] border border-[#DFD7C5] dark:border-[#283530]">
              <span className="text-[10px] font-sans uppercase text-[#6B7870] dark:text-[#8E9B93]">{ch}</span>
              <input
                type="number"
                min={0}
                max={255}
                value={rgb[ch]}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, Number(e.target.value) || 0));
                  const next = { ...rgb, [ch]: val };
                  onChange(rgbToHex(next.r, next.g, next.b));
                }}
                className="w-full min-w-0 bg-transparent text-xs font-sans tabular-nums text-[#1A2420] dark:text-[#F5F0E6] outline-none"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Palette Categories */}
      <div className="space-y-2 pt-2 border-t border-[#E5DEC9] dark:border-[#283530]">
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {COLOR_PALETTE_CATEGORIES.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setActiveCategory(cat.name)}
              className={`px-2 py-1 rounded text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                activeCategory === cat.name
                  ? 'bg-[#1E3B2F] dark:bg-[#C8B48A] text-[#F5F0E6] dark:text-[#141918]'
                  : 'text-[#6B7870] dark:text-[#8E9B93] hover:bg-[#EFE9DC] dark:hover:bg-[#24302C]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-8 gap-1.5">
          {categoryColors.map((sw) => (
            <button
              key={sw}
              type="button"
              onClick={() => onChange(sw)}
              title={sw}
              className={`w-6 h-6 rounded-md border border-black/15 dark:border-white/15 transition-transform hover:scale-110 ${
                color.toUpperCase() === sw.toUpperCase()
                  ? 'ring-2 ring-[#C8B48A] ring-offset-1 ring-offset-[#FCFBF8] dark:ring-offset-[#1C2522]'
                  : ''
              }`}
              style={{ backgroundColor: sw }}
            />
          ))}
        </div>
      </div>

      {/* Favorites, Recent, Custom Swatches */}
      {favoriteColors.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">Favorites</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {favoriteColors.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => onChange(sw)}
                className="w-5 h-5 rounded-full border border-black/15 dark:border-white/15 hover:scale-110 transition-transform"
                style={{ backgroundColor: sw }}
                title={sw}
              />
            ))}
          </div>
        </div>
      )}

      {recentColors.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">Recent</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {recentColors.slice(0, 8).map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => onChange(sw)}
                className="w-5 h-5 rounded border border-black/15 dark:border-white/15 hover:scale-110 transition-transform"
                style={{ backgroundColor: sw }}
                title={sw}
              />
            ))}
          </div>
        </div>
      )}

      {customColors.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] text-[#6B7870] dark:text-[#8E9B93]">Custom</div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {customColors.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => onChange(sw)}
                className="w-5 h-5 rounded border border-black/15 dark:border-white/15 hover:scale-110 transition-transform"
                style={{ backgroundColor: sw }}
                title={sw}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
