import type {
  BoundingBox,
  ImageObject,
  LaserTrail,
  PageContentData,
  PageMeta,
  ShapeObject,
  StrokeObject,
  StrokePoint,
  ThemeMode,
  ViewportTransform,
} from '../types';
import { getThemeDefinition } from '../lib/themes';

// Image element cache to avoid reloading during 60fps redraws
const imageCache = new Map<string, HTMLImageElement>();

export function getCachedImage(url: string, onLoad?: () => void): HTMLImageElement | null {
  if (!url) return null;
  let img = imageCache.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      onLoad?.();
    };
    img.src = url;
    imageCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function computeStrokeBounds(points: StrokePoint[], pad = 6): BoundingBox {
  if (points.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  return { r, g, b };
}

export function isLightColor(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return lum > 0.55;
}

/**
 * Ensure ink remains clearly visible when the canvas background color changes.
 * Light/white inks automatically switch to crisp black on light canvases, and dark/black inks
 * switch to crisp white on dark canvases, while preserving already-visible colored inks.
 */
export function adaptInkColorForCanvas(inkHex: string, canvasBgHex: string): string {
  const ink = parseHexRgb(inkHex);
  const bg = parseHexRgb(canvasBgHex);
  if (!ink || !bg) return inkHex;

  const inkLum = (0.299 * ink.r + 0.587 * ink.g + 0.114 * ink.b) / 255;
  const bgLum = (0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b) / 255;
  const inkSat = (Math.max(ink.r, ink.g, ink.b) - Math.min(ink.r, ink.g, ink.b)) / 255;
  const rgbDist = Math.hypot(ink.r - bg.r, ink.g - bg.g, ink.b - bg.b);

  const lightCanvas = bgLum > 0.55;
  const isNeutral = inkSat < 0.25;

  if (lightCanvas) {
    // On a light/white canvas, flip light neutral inks (or inks nearly identical to canvas) to black
    if ((isNeutral && inkLum > 0.62) || rgbDist < 52) {
      return '#111111';
    }
  } else {
    // On a dark/black canvas, flip dark neutral inks (or inks nearly identical to canvas) to white
    if ((isNeutral && inkLum < 0.38) || rgbDist < 52) {
      return '#FFFFFF';
    }
  }
  return inkHex;
}

// Deterministic pseudo-random for pencil grain texture (zero flicker)
function hashFloat(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function applyPressureCurve(p: number, curve: StrokeObject['pressureCurve']): number {
  const clamped = Math.max(0.02, Math.min(1, p));
  if (curve === 'soft') return Math.pow(clamped, 0.72);
  if (curve === 'firm') return Math.pow(clamped, 1.38);
  return clamped;
}

function isStrokePressureActive(stroke: StrokeObject): boolean {
  if (stroke.tool === 'highlighter') return false;
  if (stroke.pressureEnabled !== undefined) return stroke.pressureEnabled;
  return stroke.pressureSensitivity > 0;
}

// Compute pressure + tilt modulated radius at point i
function getPointRadius(stroke: StrokeObject, i: number): number {
  const pts = stroke.points;
  const pt = pts[i];
  const baseRadius = Math.max(0.5, stroke.size * 0.5);
  const usePressure = isStrokePressureActive(stroke);

  // When Pressure Sensitivity is OFF: draw with exact constant thickness throughout the stroke
  if (!usePressure) {
    if (stroke.tool === 'fountain') {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
      const nibAngle = -Math.PI / 4;
      const cross = Math.abs(Math.sin(angle - nibAngle));
      return Math.max(0.45, baseRadius * (0.45 + 0.55 * cross));
    }
    return baseRadius;
  }

  // When Pressure Sensitivity is ON: use selected thickness as max/base thickness with configurable pressure curve
  const curvedP = applyPressureCurve(pt.p ?? 0.5, stroke.pressureCurve);
  let factor = 0.22 + 0.78 * curvedP;

  // Gentle natural taper only at stroke tips when pressure is enabled
  let taper = 1;
  if (pts.length > 5 && stroke.smoothness !== 100) {
    if (i === 0) taper = 0.72;
    else if (i === pts.length - 1) taper = 0.65;
  }

  if (stroke.tool === 'fountain') {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const nibAngle = -Math.PI / 4;
    const cross = Math.abs(Math.sin(angle - nibAngle));
    factor *= 0.42 + 0.72 * cross;
  } else if (stroke.tool === 'brush') {
    const prev = pts[Math.max(0, i - 1)];
    const d = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    const dt = Math.max(1, pt.t - prev.t);
    const velocity = d / dt;
    const velMod = Math.max(0.65, Math.min(1.15, 1.1 - velocity * 0.16));
    factor *= (0.28 + 0.88 * curvedP) * velMod;
  } else if (stroke.tool === 'pencil') {
    const tiltMag = Math.min(1, Math.hypot(pt.tx || 0, pt.ty || 0) / 60);
    factor *= 0.85 + tiltMag * 0.65;
  }

  return Math.max(0.4, baseRadius * factor * taper);
}

// Remove sub-pixel clustered samples generated while writing slowly so tangent normals
// and quadratic segments never stair-step or self-intersect.
function dedupeRenderPoints(pts: StrokePoint[], minSpacing: number): StrokePoint[] {
  if (pts.length <= 2 || minSpacing <= 0) return pts;
  const out: StrokePoint[] = [pts[0]];
  let last = pts[0];
  const minSq = minSpacing * minSpacing;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const dx = p.x - last.x;
    const dy = p.y - last.y;
    if (dx * dx + dy * dy >= minSq) {
      out.push(p);
      last = p;
    }
  }
  const end = pts[pts.length - 1];
  const edx = end.x - last.x;
  const edy = end.y - last.y;
  const endDistSq = edx * edx + edy * edy;
  const mergeTipSq = Math.max(1e-4, minSq * 0.16);
  if (out.length === 1) {
    if (endDistSq > 1e-4) out.push(end);
  } else if (endDistSq >= mergeTipSq) {
    out.push(end);
  } else {
    out[out.length - 1] = end;
  }
  return out;
}

// Strictly forward-only deduplication for dotted/dashed strokes: never mutates or shifts
// any previously emitted vertex, keeping cumulative path arc length 100% frozen behind the pen tip.
function dedupeAppendOnlyPoints(pts: StrokePoint[], minSpacing = 0.25): StrokePoint[] {
  if (pts.length <= 2) return pts;
  const minSq = minSpacing * minSpacing;
  const out: StrokePoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (dx * dx + dy * dy >= minSq) {
      out.push(curr);
    }
  }
  return out;
}

// Eliminate 1px integer pointer-quantization staircasing at 100% zoom while preserving
// exact handwriting geometry: merges sub-threshold pixel steps and applies a strictly
// clamped sub-pixel fairing pass (max displacement <= ~0.75 world px) so edges at 100%
// zoom render as clean and smooth as strokes drawn at 500% zoom.
function dequantizeRenderPoints(
  pts: StrokePoint[],
  minSpacing: number,
  crispPaperMode = false
): StrokePoint[] {
  const deduped = dedupeRenderPoints(pts, crispPaperMode ? Math.min(minSpacing, 0.72) : minSpacing);
  const n = deduped.length;
  if (n < 3) return deduped;

  const maxShift = crispPaperMode
    ? 0.22
    : Math.min(0.65, Math.max(0.35, minSpacing * 0.38));
  const passes = crispPaperMode ? 1 : 2;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = deduped[i].x;
    ys[i] = deduped[i].y;
  }

  const nextX = new Float64Array(n);
  const nextY = new Float64Array(n);
  nextX[0] = xs[0];
  nextY[0] = ys[0];
  nextX[n - 1] = xs[n - 1];
  nextY[n - 1] = ys[n - 1];

  for (let pass = 0; pass < passes; pass++) {
    for (let i = 1; i < n - 1; i++) {
      let sx = 0.25 * xs[i - 1] + 0.5 * xs[i] + 0.25 * xs[i + 1];
      let sy = 0.25 * ys[i - 1] + 0.5 * ys[i] + 0.25 * ys[i + 1];
      const ox = deduped[i].x;
      const oy = deduped[i].y;
      const dx = sx - ox;
      const dy = sy - oy;
      const shift = Math.hypot(dx, dy);
      if (shift > maxShift) {
        const ratio = maxShift / shift;
        sx = ox + dx * ratio;
        sy = oy + dy * ratio;
      }
      nextX[i] = sx;
      nextY[i] = sy;
    }
    xs.set(nextX);
    ys.set(nextY);
  }

  const smoothed: StrokePoint[] = new Array(n);
  smoothed[0] = deduped[0];
  for (let i = 1; i < n - 1; i++) {
    const src = deduped[i];
    smoothed[i] = { ...src, x: xs[i], y: ys[i] };
  }
  smoothed[n - 1] = deduped[n - 1];
  return smoothed;
}

// Compute a stable unit tangent at index i over an arc-length window so closely spaced
// slow-writing points never produce quantized 0°/45°/90° jagged ribbon normals.
function computeWindowTangent(
  pts: StrokePoint[],
  i: number,
  windowDist: number
): { dx: number; dy: number } {
  const curr = pts[i];
  let backIdx = i;
  let accBack = 0;
  while (backIdx > 0 && accBack < windowDist) {
    const a = pts[backIdx];
    const b = pts[backIdx - 1];
    accBack += Math.hypot(a.x - b.x, a.y - b.y);
    backIdx--;
  }
  let fwdIdx = i;
  let accFwd = 0;
  while (fwdIdx < pts.length - 1 && accFwd < windowDist) {
    const a = pts[fwdIdx];
    const b = pts[fwdIdx + 1];
    accFwd += Math.hypot(b.x - a.x, b.y - a.y);
    fwdIdx++;
  }
  const dx = pts[fwdIdx].x - pts[backIdx].x;
  const dy = pts[fwdIdx].y - pts[backIdx].y;
  const len = Math.hypot(dx, dy);
  if (len > 1e-4) {
    return { dx: dx / len, dy: dy / len };
  }
  const fallbackNext = pts[Math.min(pts.length - 1, i + 1)];
  const fallbackPrev = pts[Math.max(0, i - 1)];
  const fdx = fallbackNext.x - fallbackPrev.x;
  const fdy = fallbackNext.y - fallbackPrev.y;
  const flen = Math.hypot(fdx, fdy);
  if (flen > 1e-4) return { dx: fdx / flen, dy: fdy / flen };
  // Ultimate fallback: non-zero unit vector so radius never collapses
  return { dx: 1, dy: 0 };
}

interface CachedStrokePath {
  len: number;
  size: number;
  tool: string;
  strokeStyle: string;
  pressure: boolean;
  smoothness: number | undefined;
  mode: 'fill' | 'stroke';
  path: Path2D;
}

const strokePathCache =
  typeof WeakMap !== 'undefined' ? new WeakMap<StrokePoint[], CachedStrokePath>() : null;

interface CachedPencilGrain {
  processedLen: number;
  size: number;
  pressure: boolean;
  firstX: number;
  firstY: number;
  buckets: [Path2D, Path2D, Path2D];
}

const pencilGrainCache = new WeakMap<StrokePoint[], CachedPencilGrain>();

const dotPatternCache = new Map<string, HTMLCanvasElement>();

function getDotTileCanvas(spacing: number, dotR: number, color: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const rBucket = Math.round(dotR * 10) / 10;
  const key = `${spacing}:${rBucket}:${color}`;
  const existing = dotPatternCache.get(key);
  if (existing) return existing;

  const scale = 2;
  const tile = document.createElement('canvas');
  tile.width = spacing * scale;
  tile.height = spacing * scale;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.scale(scale, scale);
  tctx.fillStyle = color;
  tctx.beginPath();
  tctx.arc(spacing * 0.5, spacing * 0.5, rBucket, 0, Math.PI * 2);
  tctx.fill();

  if (dotPatternCache.size > 32) {
    const firstKey = dotPatternCache.keys().next().value;
    if (firstKey !== undefined) dotPatternCache.delete(firstKey);
  }
  dotPatternCache.set(key, tile);
  return tile;
}

// Render a single vector stroke with cached Path2D GPU acceleration & smooth variable-width ribbon tessellation
export function drawStroke(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  stroke: StrokeObject,
  overrideAlpha?: number
) {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.globalAlpha = overrideAlpha !== undefined ? overrideAlpha : stroke.opacity;

  // Highlighter uses crisp flat rectangular chisel ends (composited on its own layer)
  if (stroke.tool === 'highlighter') {
    const first = pts[0];
    const last = pts[pts.length - 1];
    const span = pts.length <= 1 ? 0 : Math.hypot(last.x - first.x, last.y - first.y);

    if (pts.length === 1 || (pts.length <= 3 && span < 1.5)) {
      const rectW = Math.max(4, stroke.size * 0.32);
      const rectH = stroke.size;
      ctx.fillStyle = stroke.color;
      ctx.fillRect(first.x - rectW * 0.5, first.y - rectH * 0.5, rectW, rectH);
      ctx.restore();
      return;
    }

    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'bevel';

    if (typeof Path2D !== 'undefined' && strokePathCache) {
      const cached = strokePathCache.get(pts);
      if (
        cached &&
        cached.len === pts.length &&
        cached.size === stroke.size &&
        cached.tool === 'highlighter' &&
        cached.mode === 'stroke'
      ) {
        ctx.stroke(cached.path);
        ctx.restore();
        return;
      }
      const hlSpacing = Math.max(1.6, Math.min(3.8, stroke.size * 0.2));
      const renderPts = dequantizeRenderPoints(pts, hlSpacing);
      const p2d = new Path2D();
      p2d.moveTo(renderPts[0].x, renderPts[0].y);
      if (renderPts.length === 2) {
        p2d.lineTo(renderPts[1].x, renderPts[1].y);
      } else {
        for (let i = 1; i < renderPts.length - 1; i++) {
          const mx = (renderPts[i].x + renderPts[i + 1].x) * 0.5;
          const my = (renderPts[i].y + renderPts[i + 1].y) * 0.5;
          p2d.quadraticCurveTo(renderPts[i].x, renderPts[i].y, mx, my);
        }
        p2d.lineTo(renderPts[renderPts.length - 1].x, renderPts[renderPts.length - 1].y);
      }
      strokePathCache.set(pts, {
        len: pts.length,
        size: stroke.size,
        tool: 'highlighter',
        strokeStyle: 'solid',
        pressure: false,
        smoothness: stroke.smoothness,
        mode: 'stroke',
        path: p2d,
      });
      ctx.stroke(p2d);
      ctx.restore();
      return;
    }

    const hlSpacing = Math.max(1.6, Math.min(3.8, stroke.size * 0.2));
    const renderPts = dequantizeRenderPoints(pts, hlSpacing);
    ctx.beginPath();
    ctx.moveTo(renderPts[0].x, renderPts[0].y);
    if (renderPts.length === 2) {
      ctx.lineTo(renderPts[1].x, renderPts[1].y);
    } else {
      for (let i = 1; i < renderPts.length - 1; i++) {
        const mx = (renderPts[i].x + renderPts[i + 1].x) * 0.5;
        const my = (renderPts[i].y + renderPts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(renderPts[i].x, renderPts[i].y, mx, my);
      }
      ctx.lineTo(renderPts[renderPts.length - 1].x, renderPts[renderPts.length - 1].y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Single point tap -> draw dot
  if (pts.length === 1) {
    const isPatternedTap = stroke.strokeStyle === 'dotted' || stroke.strokeStyle === 'dashed';
    const r = isPatternedTap ? Math.max(0.25, stroke.size * 0.5) : getPointRadius(stroke, 0);
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Pencil with rock-steady world-anchored graphite grain, incrementally cached in 3 Path2D alpha buckets
  if (stroke.tool === 'pencil' && stroke.textured !== false) {
    ctx.fillStyle = stroke.color;
    const baseAlpha = overrideAlpha !== undefined ? overrideAlpha : stroke.opacity;
    const bucketAlphas = [baseAlpha * 0.34, baseAlpha * 0.56, baseAlpha * 0.78];

    const appendPencilSegments = (
      startIdx: number,
      endIdx: number,
      buckets: [Path2D, Path2D, Path2D] | null
    ) => {
      for (let i = Math.max(1, startIdx); i < endIdx; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.05) continue;
        const r = getPointRadius(stroke, i);
        const stepSize = Math.max(1.25, r * 0.55);
        const steps = Math.max(1, Math.ceil(dist / stepSize));
        const grains = Math.max(3, Math.min(9, Math.ceil(r * 2.1)));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          const cx = p0.x + dx * t;
          const cy = p0.y + dy * t;
          // Anchor grain hash to quantized world paper coordinates so graphite never crawls or wriggles
          const qx = Math.round(cx * 2);
          const qy = Math.round(cy * 2);
          const cellSeed = ((qx * 73856093) ^ (qy * 19349663)) >>> 0;
          for (let g = 0; g < grains; g++) {
            const seed = (cellSeed + g * 83492791) >>> 0;
            const angle = hashFloat(seed) * Math.PI * 2;
            const rad = Math.sqrt(hashFloat(seed + 7)) * r;
            const gx = cx + Math.cos(angle) * rad;
            const gy = cy + Math.sin(angle) * rad;
            const dotSize = 0.68 + hashFloat(seed + 19) * Math.min(1.55, r * 0.48);
            const alphaPick = hashFloat(seed + 41);
            const bucketIdx = alphaPick < 0.34 ? 0 : alphaPick < 0.68 ? 1 : 2;
            if (buckets) {
              buckets[bucketIdx].rect(gx, gy, dotSize, dotSize);
            } else {
              ctx.globalAlpha = bucketAlphas[bucketIdx];
              ctx.fillRect(gx, gy, dotSize, dotSize);
            }
          }
        }
      }
    };

    if (typeof Path2D !== 'undefined') {
      let cached = pencilGrainCache.get(pts);
      const canAppend =
        cached &&
        cached.size === stroke.size &&
        cached.pressure === isStrokePressureActive(stroke) &&
        cached.processedLen <= pts.length &&
        cached.firstX === pts[0].x &&
        cached.firstY === pts[0].y;

      if (!canAppend) {
        const buckets: [Path2D, Path2D, Path2D] = [new Path2D(), new Path2D(), new Path2D()];
        appendPencilSegments(1, pts.length, buckets);
        cached = {
          processedLen: pts.length,
          size: stroke.size,
          pressure: isStrokePressureActive(stroke),
          firstX: pts[0].x,
          firstY: pts[0].y,
          buckets,
        };
        pencilGrainCache.set(pts, cached);
      } else if (cached && cached.processedLen < pts.length) {
        appendPencilSegments(cached.processedLen, pts.length, cached.buckets);
        cached.processedLen = pts.length;
      }

      if (cached) {
        for (let b = 0; b < 3; b++) {
          ctx.globalAlpha = bucketAlphas[b];
          ctx.fill(cached.buckets[b]);
        }
      }
    } else {
      appendPencilSegments(1, pts.length, null);
    }

    ctx.restore();
    return;
  }

  const usePressure = isStrokePressureActive(stroke);
  const strokeStyle = stroke.strokeStyle ?? 'solid';
  const isPatternedPen = strokeStyle === 'dotted' || strokeStyle === 'dashed';
  const crispPaperMode = (stroke.smoothness ?? 0) <= 10;
  const strokeDeqSpacing = Math.max(0.95, Math.min(1.65, stroke.size * 0.22));

  // Fast GPU-accelerated constant-width path (Pressure OFF on Pen / Brush / Smooth Pencil,
  // OR Dotted / Dashed Pen styles for crisp uniform spacing along curves)
  // Cached in Path2D WeakMap so scrolling/panning/zooming does zero geometry recomputation.
  if (isPatternedPen || (!usePressure && stroke.tool !== 'fountain')) {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = Math.max(0.5, stroke.size);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (strokeStyle === 'dotted') {
      ctx.setLineDash([0.01, Math.max(4.5, stroke.size * 2.25)]);
    } else if (strokeStyle === 'dashed') {
      ctx.setLineDash([Math.max(8, stroke.size * 3.1), Math.max(6, stroke.size * 2.1)]);
    }

    if (typeof Path2D !== 'undefined' && strokePathCache) {
      const cached = strokePathCache.get(pts);
      if (
        cached &&
        cached.len === pts.length &&
        cached.size === stroke.size &&
        cached.tool === stroke.tool &&
        cached.strokeStyle === strokeStyle &&
        cached.pressure === false &&
        cached.smoothness === stroke.smoothness &&
        cached.mode === 'stroke'
      ) {
        ctx.stroke(cached.path);
        ctx.restore();
        return;
      }

      const renderPts = isPatternedPen
        ? dedupeAppendOnlyPoints(pts, 0.25)
        : dequantizeRenderPoints(pts, strokeDeqSpacing, crispPaperMode);
      if (renderPts.length === 1) {
        ctx.fillStyle = stroke.color;
        ctx.beginPath();
        ctx.arc(renderPts[0].x, renderPts[0].y, Math.max(0.25, stroke.size * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }
      const p2d = new Path2D();
      p2d.moveTo(renderPts[0].x, renderPts[0].y);
      if (renderPts.length === 2) {
        p2d.lineTo(renderPts[1].x, renderPts[1].y);
      } else {
        for (let i = 1; i < renderPts.length - 1; i++) {
          const mx = (renderPts[i].x + renderPts[i + 1].x) * 0.5;
          const my = (renderPts[i].y + renderPts[i + 1].y) * 0.5;
          p2d.quadraticCurveTo(renderPts[i].x, renderPts[i].y, mx, my);
        }
        p2d.lineTo(renderPts[renderPts.length - 1].x, renderPts[renderPts.length - 1].y);
      }
      strokePathCache.set(pts, {
        len: pts.length,
        size: stroke.size,
        tool: stroke.tool,
        strokeStyle,
        pressure: false,
        smoothness: stroke.smoothness,
        mode: 'stroke',
        path: p2d,
      });
      ctx.stroke(p2d);
      ctx.restore();
      return;
    }

    const renderPts = isPatternedPen
      ? dedupeAppendOnlyPoints(pts, 0.25)
      : dequantizeRenderPoints(pts, strokeDeqSpacing, crispPaperMode);
    if (renderPts.length === 1) {
      ctx.fillStyle = stroke.color;
      ctx.beginPath();
      ctx.arc(renderPts[0].x, renderPts[0].y, Math.max(0.25, stroke.size * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(renderPts[0].x, renderPts[0].y);
    if (renderPts.length === 2) {
      ctx.lineTo(renderPts[1].x, renderPts[1].y);
    } else {
      for (let i = 1; i < renderPts.length - 1; i++) {
        const mx = (renderPts[i].x + renderPts[i + 1].x) * 0.5;
        const my = (renderPts[i].y + renderPts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(renderPts[i].x, renderPts[i].y, mx, my);
      }
      ctx.lineTo(renderPts[renderPts.length - 1].x, renderPts[renderPts.length - 1].y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Variable-width outline ribbon tessellation (Pressure ON or Calligraphic Fountain)
  // Check Path2D cache first — eliminates 100% of tangent/ribbon math on committed strokes during pan/scroll/zoom!
  if (typeof Path2D !== 'undefined' && strokePathCache) {
    const cached = strokePathCache.get(pts);
    if (
      cached &&
      cached.len === pts.length &&
      cached.size === stroke.size &&
      cached.tool === stroke.tool &&
      cached.strokeStyle === strokeStyle &&
      cached.pressure === usePressure &&
      cached.smoothness === stroke.smoothness &&
      cached.mode === 'fill'
    ) {
      ctx.fillStyle = stroke.color;
      ctx.fill(cached.path);
      ctx.restore();
      return;
    }
  }

  // Dequantize integer-grid steps so ribbon edges stay smooth without rounding crisp paper-like corners.
  const minRibbonSpacing = Math.max(1.05, Math.min(1.8, stroke.size * 0.24));
  const renderPts = dequantizeRenderPoints(pts, minRibbonSpacing, crispPaperMode);
  const renderStroke = renderPts === pts ? stroke : { ...stroke, points: renderPts };

  if (renderPts.length === 1) {
    const r = getPointRadius(renderStroke, 0);
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(renderPts[0].x, renderPts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Compute raw radii and apply a light 3-tap smoothing pass so slow pressure jitter never notches edges
  const rawRadii = new Array<number>(renderPts.length);
  for (let i = 0; i < renderPts.length; i++) {
    rawRadii[i] = getPointRadius(renderStroke, i);
  }
  const smoothRadii = new Array<number>(renderPts.length);
  for (let i = 0; i < renderPts.length; i++) {
    if (i === 0) {
      smoothRadii[i] = rawRadii[i];
    } else if (i === renderPts.length - 1) {
      // Smooth the live tip radius lightly against the previous point so slow pressure jitter doesn't pulse the tip
      smoothRadii[i] = 0.35 * rawRadii[i - 1] + 0.65 * rawRadii[i];
    } else {
      smoothRadii[i] = 0.25 * rawRadii[i - 1] + 0.5 * rawRadii[i] + 0.25 * rawRadii[i + 1];
    }
  }

  // Compute arc-length windowed tangents and smooth consecutive unit vectors to prevent normal flipping
  const tangentWindow = Math.max(4.5, stroke.size * 1.1);
  const rawTangents = new Array<{ dx: number; dy: number }>(renderPts.length);
  for (let i = 0; i < renderPts.length; i++) {
    rawTangents[i] = computeWindowTangent(renderPts, i, tangentWindow);
  }

  const leftEdge: Array<{ x: number; y: number }> = new Array(renderPts.length);
  const rightEdge: Array<{ x: number; y: number }> = new Array(renderPts.length);

  for (let i = 0; i < renderPts.length; i++) {
    let tx = rawTangents[i].dx;
    let ty = rawTangents[i].dy;
    if (i > 0 && i < renderPts.length - 1) {
      tx = 0.25 * rawTangents[i - 1].dx + 0.5 * tx + 0.25 * rawTangents[i + 1].dx;
      ty = 0.25 * rawTangents[i - 1].dy + 0.5 * ty + 0.25 * rawTangents[i + 1].dy;
      const tLen = Math.hypot(tx, ty);
      if (tLen > 1e-4) {
        tx /= tLen;
        ty /= tLen;
      } else {
        tx = rawTangents[i].dx;
        ty = rawTangents[i].dy;
      }
    } else if (i === renderPts.length - 1 && i > 0) {
      // Damp the end-cap tangent slightly against the preceding tangent so slow tip micro-deltas never snap cap orientation
      tx = 0.35 * rawTangents[i - 1].dx + 0.65 * tx;
      ty = 0.35 * rawTangents[i - 1].dy + 0.65 * ty;
      const tLen = Math.hypot(tx, ty);
      if (tLen > 1e-4) {
        tx /= tLen;
        ty /= tLen;
      } else {
        tx = rawTangents[i].dx;
        ty = rawTangents[i].dy;
      }
    }

    const nx = -ty;
    const ny = tx;
    const r = smoothRadii[i];
    const curr = renderPts[i];

    leftEdge[i] = { x: curr.x + nx * r, y: curr.y + ny * r };
    rightEdge[i] = { x: curr.x - nx * r, y: curr.y - ny * r };
  }

  // Light 1-pass edge fairing on interior ribbon boundary points (skipped in 0-5% crisp paper mode)
  if (!crispPaperMode && renderPts.length >= 4) {
    const smoothLeftX = new Float64Array(renderPts.length);
    const smoothLeftY = new Float64Array(renderPts.length);
    const smoothRightX = new Float64Array(renderPts.length);
    const smoothRightY = new Float64Array(renderPts.length);
    for (let i = 1; i < renderPts.length - 1; i++) {
      smoothLeftX[i] = 0.25 * leftEdge[i - 1].x + 0.5 * leftEdge[i].x + 0.25 * leftEdge[i + 1].x;
      smoothLeftY[i] = 0.25 * leftEdge[i - 1].y + 0.5 * leftEdge[i].y + 0.25 * leftEdge[i + 1].y;
      smoothRightX[i] = 0.25 * rightEdge[i - 1].x + 0.5 * rightEdge[i].x + 0.25 * rightEdge[i + 1].x;
      smoothRightY[i] = 0.25 * rightEdge[i - 1].y + 0.5 * rightEdge[i].y + 0.25 * rightEdge[i + 1].y;
    }
    for (let i = 1; i < renderPts.length - 1; i++) {
      leftEdge[i] = { x: smoothLeftX[i], y: smoothLeftY[i] };
      rightEdge[i] = { x: smoothRightX[i], y: smoothRightY[i] };
    }
  }

  const buildRibbonInto = (target: Path2D | CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => {
    target.moveTo(leftEdge[0].x, leftEdge[0].y);

    if (leftEdge.length === 2) {
      target.lineTo(leftEdge[1].x, leftEdge[1].y);
    } else {
      for (let i = 1; i < leftEdge.length - 1; i++) {
        const mx = (leftEdge[i].x + leftEdge[i + 1].x) * 0.5;
        const my = (leftEdge[i].y + leftEdge[i + 1].y) * 0.5;
        target.quadraticCurveTo(leftEdge[i].x, leftEdge[i].y, mx, my);
      }
      const lastL = leftEdge[leftEdge.length - 1];
      target.lineTo(lastL.x, lastL.y);
    }

    const lastL = leftEdge[leftEdge.length - 1];
    const lastPt = renderPts[renderPts.length - 1];
    const lastR = smoothRadii[renderPts.length - 1];
    const endAngle = Math.atan2(lastL.y - lastPt.y, lastL.x - lastPt.x);
    target.arc(lastPt.x, lastPt.y, lastR, endAngle, endAngle + Math.PI, true);

    if (rightEdge.length === 2) {
      target.lineTo(rightEdge[0].x, rightEdge[0].y);
    } else {
      for (let i = rightEdge.length - 2; i >= 1; i--) {
        const mx = (rightEdge[i].x + rightEdge[i - 1].x) * 0.5;
        const my = (rightEdge[i].y + rightEdge[i - 1].y) * 0.5;
        target.quadraticCurveTo(rightEdge[i].x, rightEdge[i].y, mx, my);
      }
      const firstR = rightEdge[0];
      target.lineTo(firstR.x, firstR.y);
    }

    const firstR = rightEdge[0];
    const firstPt = renderPts[0];
    const firstRadius = smoothRadii[0];
    const startAngle = Math.atan2(firstR.y - firstPt.y, firstR.x - firstPt.x);
    target.arc(firstPt.x, firstPt.y, firstRadius, startAngle, startAngle + Math.PI, true);
    target.closePath();
  };

  ctx.fillStyle = stroke.color;
  if (typeof Path2D !== 'undefined' && strokePathCache) {
    const p2d = new Path2D();
    buildRibbonInto(p2d);
    strokePathCache.set(pts, {
      len: pts.length,
      size: stroke.size,
      tool: stroke.tool,
      strokeStyle,
      pressure: usePressure,
      smoothness: stroke.smoothness,
      mode: 'fill',
      path: p2d,
    });
    ctx.fill(p2d);
  } else {
    ctx.beginPath();
    buildRibbonInto(ctx);
    ctx.fill();
  }
  ctx.restore();
}

function addRoundedRectToPath(
  path: Path2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const rx = Math.min(x, x + w);
  const ry = Math.min(y, y + h);
  const rw = Math.abs(w);
  const rh = Math.abs(h);
  const r = Math.max(0, Math.min(radius, rw * 0.5, rh * 0.5));
  if (typeof path.roundRect === 'function') {
    path.roundRect(rx, ry, rw, rh, r);
    return;
  }
  path.moveTo(rx + r, ry);
  path.lineTo(rx + rw - r, ry);
  path.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
  path.lineTo(rx + rw, ry + rh - r);
  path.quadraticCurveTo(rx + rw, ry + rh, rx + rw - r, ry + rh);
  path.lineTo(rx + r, ry + rh);
  path.quadraticCurveTo(rx, ry + rh, rx, ry + rh - r);
  path.lineTo(rx, ry + r);
  path.quadraticCurveTo(rx, ry, rx + r, ry);
  path.closePath();
}

function hashStringSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getDefaultHatchColor(canvasBackground?: string): string {
  if (canvasBackground) {
    const rgb = parseHexRgb(canvasBackground);
    if (rgb) {
      const lightBg = isLightColor(canvasBackground);
      // If canvas background itself is strongly red, pivot to a prominent blue/cyan for visibility
      const isRedBg = rgb.r > 150 && rgb.r - Math.max(rgb.g, rgb.b) > 55;
      if (isRedBg) {
        return lightBg ? '#2563EB' : '#38BDF8';
      }
      // Prominent architectural red tuned for high contrast on light or dark paper
      return lightBg ? '#DC2626' : '#F04848';
    }
  }
  return '#EF4444';
}

function resolveHatchColor(
  fillColor: string | undefined,
  isCrossHatch: boolean,
  canvasBackground?: string
): { color: string; alphaScale: number } {
  const baseAlpha = isCrossHatch ? 0.30 : 0.36;
  if (!fillColor || fillColor === 'transparent') {
    return { color: getDefaultHatchColor(canvasBackground), alphaScale: baseAlpha };
  }
  // If user explicitly chose a translucent rgba(...) fill tint, keep hatch lines subtle
  const rgbaMatch = fillColor.match(
    /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/i
  );
  if (rgbaMatch) {
    return {
      color: `rgb(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]})`,
      alphaScale: isCrossHatch ? 0.30 : 0.35,
    };
  }
  return { color: fillColor, alphaScale: isCrossHatch ? 0.32 : 0.38 };
}

function applyShapeLineDash(ctx: CanvasRenderingContext2D, shape: ShapeObject) {
  if (shape.strokeStyle === 'dotted') {
    ctx.setLineDash([0.01, Math.max(4.5, shape.strokeWidth * 2.25)]);
  } else if (shape.strokeStyle === 'dashed') {
    ctx.setLineDash([Math.max(8, shape.strokeWidth * 3.1), Math.max(6, shape.strokeWidth * 2.1)]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawPencilPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  closed: boolean,
  color: string,
  radius: number,
  baseAlpha: number,
  seedBase: number
) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.fillStyle = color;
  const count = closed ? pts.length : pts.length - 1;
  const grains = Math.max(3, Math.min(10, Math.ceil(radius * 2.2)));
  const stepDist = Math.max(1.2, radius * 0.55);

  for (let i = 0; i < count; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const steps = Math.max(1, Math.ceil(dist / stepDist));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const px = p0.x + (p1.x - p0.x) * t;
      const py = p0.y + (p1.y - p0.y) * t;
      for (let g = 0; g < grains; g++) {
        const seed = seedBase + i * 131 + s * 31 + g * 13;
        const angle = hashFloat(seed) * Math.PI * 2;
        const rad = Math.sqrt(hashFloat(seed + 7)) * radius;
        const gx = px + Math.cos(angle) * rad;
        const gy = py + Math.sin(angle) * rad;
        const dotSize = 0.65 + hashFloat(seed + 19) * Math.min(1.6, radius * 0.5);
        ctx.globalAlpha = baseAlpha * (0.28 + 0.52 * hashFloat(seed + 41));
        ctx.fillRect(gx, gy, dotSize, dotSize);
      }
    }
  }
  ctx.restore();
}

function sampleClosedShapeOutline(
  shape: ShapeObject,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  cx: number,
  cy: number
): Array<{ x: number; y: number }> {
  switch (shape.shapeType) {
    case 'rectangle':
    case 'square':
      return [
        { x: rx, y: ry },
        { x: rx + rw, y: ry },
        { x: rx + rw, y: ry + rh },
        { x: rx, y: ry + rh },
      ];
    case 'flowchart-process':
    case 'flowchart-terminator': {
      const r =
        shape.shapeType === 'flowchart-terminator'
          ? Math.min(rw, rh) * 0.5
          : Math.max(0, Math.min(10, rw * 0.5, rh * 0.5));
      if (r < 0.5) {
        return [
          { x: rx, y: ry },
          { x: rx + rw, y: ry },
          { x: rx + rw, y: ry + rh },
          { x: rx, y: ry + rh },
        ];
      }
      const corners = [
        { cx: rx + rw - r, cy: ry + r, start: -Math.PI / 2, end: 0 },
        { cx: rx + rw - r, cy: ry + rh - r, start: 0, end: Math.PI / 2 },
        { cx: rx + r, cy: ry + rh - r, start: Math.PI / 2, end: Math.PI },
        { cx: rx + r, cy: ry + r, start: Math.PI, end: (Math.PI * 3) / 2 },
      ];
      const verts: Array<{ x: number; y: number }> = [];
      const arcSteps = Math.max(4, Math.ceil((Math.PI * r * 0.5) / 4));
      for (const c of corners) {
        for (let i = 0; i <= arcSteps; i++) {
          const a = c.start + ((c.end - c.start) * i) / arcSteps;
          verts.push({ x: c.cx + Math.cos(a) * r, y: c.cy + Math.sin(a) * r });
        }
      }
      return verts;
    }
    case 'flowchart-io': {
      const skew = Math.min(rw * 0.2, 28);
      return [
        { x: rx + skew, y: ry },
        { x: rx + rw, y: ry },
        { x: rx + rw - skew, y: ry + rh },
        { x: rx, y: ry + rh },
      ];
    }
    case 'circle':
    case 'ellipse': {
      const radX = Math.max(1, rw / 2);
      const radY = Math.max(1, rh / 2);
      const approxPerim = Math.PI * (3 * (radX + radY) - Math.sqrt((3 * radX + radY) * (radX + 3 * radY)));
      const steps = Math.max(36, Math.min(240, Math.ceil(approxPerim / 5)));
      const verts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        verts.push({ x: cx + Math.cos(a) * radX, y: cy + Math.sin(a) * radY });
      }
      return verts;
    }
    case 'triangle':
      return [
        { x: rx + rw / 2, y: ry },
        { x: rx + rw, y: ry + rh },
        { x: rx, y: ry + rh },
      ];
    case 'diamond':
    case 'flowchart-decision':
      return [
        { x: rx + rw / 2, y: ry },
        { x: rx + rw, y: ry + rh / 2 },
        { x: rx + rw / 2, y: ry + rh },
        { x: rx, y: ry + rh / 2 },
      ];
    case 'polygon': {
      if (shape.points && shape.points.length >= 3) {
        return shape.points;
      }
      const sides = Math.max(3, Math.min(32, Math.round(shape.sides ?? 6)));
      const radX = rw / 2;
      const radY = rh / 2;
      const verts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
        verts.push({ x: cx + Math.cos(a) * radX, y: cy + Math.sin(a) * radY });
      }
      return verts;
    }
    default:
      return [];
  }
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: ShapeObject,
  canvasBackground?: string
) {
  ctx.save();
  ctx.globalAlpha = shape.opacity;
  ctx.strokeStyle = shape.strokeColor;
  ctx.lineWidth = shape.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;

  if (shape.rotation || shape.flipX || shape.flipY) {
    ctx.translate(cx, cy);
    if (shape.rotation) ctx.rotate(shape.rotation);
    if (shape.flipX || shape.flipY) {
      ctx.scale(shape.flipX ? -1 : 1, shape.flipY ? -1 : 1);
    }
    ctx.translate(-cx, -cy);
  }

  const shouldFill = Boolean(shape.fillColor && shape.fillColor !== 'transparent');
  const isHatched = shape.fillPattern === 'hatch' || shape.fillPattern === 'cross-hatch';
  const isTexturedPencil = shape.strokeTool === 'pencil' && shape.textured !== false;

  if (shape.shapeType === 'line' || shape.shapeType === 'arrow') {
    const p1 = shape.points?.[0] ?? { x: shape.x, y: shape.y };
    const p2 = shape.points?.[1] ?? { x: shape.x + shape.width, y: shape.y + shape.height };

    if (isTexturedPencil) {
      const r = Math.max(0.75, shape.strokeWidth * 0.5);
      const seed = hashStringSeed(shape.id || 'pencil-line') % 10000;
      drawPencilPolyline(ctx, [p1, p2], false, shape.strokeColor, r, shape.opacity, seed);
      if (shape.shapeType === 'arrow') {
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const headLen = Math.max(12, shape.strokeWidth * 4.5);
        const leftWing = {
          x: p2.x - headLen * Math.cos(angle - Math.PI / 6),
          y: p2.y - headLen * Math.sin(angle - Math.PI / 6),
        };
        const rightWing = {
          x: p2.x - headLen * Math.cos(angle + Math.PI / 6),
          y: p2.y - headLen * Math.sin(angle + Math.PI / 6),
        };
        drawPencilPolyline(ctx, [leftWing, p2], false, shape.strokeColor, r, shape.opacity, seed + 503);
        drawPencilPolyline(ctx, [rightWing, p2], false, shape.strokeColor, r, shape.opacity, seed + 997);
      }
      ctx.restore();
      return;
    }

    applyShapeLineDash(ctx, shape);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    if (shape.shapeType === 'arrow') {
      // Keep arrowhead wings crisp solid so arrow direction stays legible on dotted/dashed shafts
      ctx.setLineDash([]);
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(12, shape.strokeWidth * 4.5);
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle - Math.PI / 6),
        p2.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle + Math.PI / 6),
        p2.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Build the closed shape boundary in an isolated Path2D so clipping & hatching
  // never overwrite the outer border path.
  const shapePath = new Path2D();
  const { x, y, width: w, height: h } = shape;
  const rx = Math.min(x, x + w);
  const ry = Math.min(y, y + h);
  const rw = Math.abs(w);
  const rh = Math.abs(h);

  switch (shape.shapeType) {
    case 'rectangle':
    case 'square':
      shapePath.rect(rx, ry, rw, rh);
      break;
    case 'flowchart-process':
      addRoundedRectToPath(shapePath, rx, ry, rw, rh, 10);
      break;
    case 'flowchart-terminator':
      addRoundedRectToPath(shapePath, rx, ry, rw, rh, Math.min(rw, rh) * 0.5);
      break;
    case 'flowchart-io': {
      const skew = Math.min(rw * 0.2, 28);
      shapePath.moveTo(rx + skew, ry);
      shapePath.lineTo(rx + rw, ry);
      shapePath.lineTo(rx + rw - skew, ry + rh);
      shapePath.lineTo(rx, ry + rh);
      shapePath.closePath();
      break;
    }
    case 'circle':
    case 'ellipse':
      shapePath.ellipse(cx, cy, Math.max(1, rw / 2), Math.max(1, rh / 2), 0, 0, Math.PI * 2);
      break;
    case 'triangle':
      shapePath.moveTo(rx + rw / 2, ry);
      shapePath.lineTo(rx + rw, ry + rh);
      shapePath.lineTo(rx, ry + rh);
      shapePath.closePath();
      break;
    case 'diamond':
    case 'flowchart-decision':
      shapePath.moveTo(rx + rw / 2, ry);
      shapePath.lineTo(rx + rw, ry + rh / 2);
      shapePath.lineTo(rx + rw / 2, ry + rh);
      shapePath.lineTo(rx, ry + rh / 2);
      shapePath.closePath();
      break;
    case 'polygon': {
      if (shape.points && shape.points.length >= 3) {
        shapePath.moveTo(shape.points[0].x, shape.points[0].y);
        for (let i = 1; i < shape.points.length; i++) {
          shapePath.lineTo(shape.points[i].x, shape.points[i].y);
        }
        shapePath.closePath();
      } else {
        const sides = Math.max(3, Math.min(32, Math.round(shape.sides ?? 6)));
        const radX = rw / 2;
        const radY = rh / 2;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
          const px = cx + Math.cos(a) * radX;
          const py = cy + Math.sin(a) * radY;
          if (i === 0) shapePath.moveTo(px, py);
          else shapePath.lineTo(px, py);
        }
        shapePath.closePath();
      }
      break;
    }
  }

  // Solid interior fill (skipped when hatched so diagonal lines remain crisp on clean paper)
  if (shouldFill && !isHatched) {
    ctx.fillStyle = shape.fillColor;
    ctx.fill(shapePath);
  }

  // Architectural diagonal hatching / cross-hatching clipped strictly inside shapePath
  if (isHatched) {
    let minX = rx;
    let maxX = rx + rw;
    let minY = ry;
    let maxY = ry + rh;
    if (shape.shapeType === 'polygon' && shape.points && shape.points.length >= 3) {
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
      for (const p of shape.points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    const isCrossHatch = shape.fillPattern === 'cross-hatch';
    const rawStep = Math.max(8, Math.min(13, shape.strokeWidth * 2.3 + 5.2));
    const hatchStep = Math.max(rawStep, (bw + bh) / 260);
    const hatchStyle = resolveHatchColor(shape.fillColor, isCrossHatch, canvasBackground);
    const baseLineWidth = Math.max(0.65, Math.min(1.25, shape.strokeWidth * 0.27));
    const baseAlpha = shape.opacity * hatchStyle.alphaScale;
    const rand = createSeededRandom(hashStringSeed(shape.id || 'hatch'));

    // Bucket sketchy lines into 3 subtle weight/opacity layers for organic hand-hatched feel with minimal draw calls
    const buckets: Array<{ widthMult: number; alphaMult: number; path: Path2D }> = [
      { widthMult: 0.78, alphaMult: 0.74, path: new Path2D() },
      { widthMult: 1.0, alphaMult: 1.0, path: new Path2D() },
      { widthMult: 1.16, alphaMult: 1.18, path: new Path2D() },
    ];

    const addSketchyHatchLine = (x1: number, y1: number, x2: number, y2: number) => {
      const bucket = buckets[Math.floor(rand() * buckets.length)];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      // Subtle hand-drawn bow/waviness perpendicular to line direction
      const bow = (rand() - 0.5) * Math.min(4.5, Math.max(1.4, len * 0.018));
      const midT = 0.35 + rand() * 0.3;
      const cpx = x1 + dx * midT + nx * bow;
      const cpy = y1 + dy * midT + ny * bow;
      bucket.path.moveTo(x1, y1);
      bucket.path.quadraticCurveTo(cpx, cpy, x2, y2);
    };

    // Primary ~45° diagonal organic hatch lines (/)
    let d = -hatchStep * (0.5 + rand() * 0.8);
    while (d <= bw + bh + hatchStep) {
      const topJitter = (rand() - 0.5) * hatchStep * 0.9;
      const botJitter = (rand() - 0.5) * hatchStep * 0.9;
      addSketchyHatchLine(
        minX + d + topJitter,
        minY - 2,
        minX + d - bh + botJitter,
        maxY + 2
      );
      d += hatchStep * (0.72 + rand() * 0.58);
    }

    // Secondary ~-45° cross-hatch lines (\)
    if (isCrossHatch) {
      const crossStep = hatchStep * 1.12;
      let dc = -bh - crossStep * (0.4 + rand() * 0.8);
      while (dc <= bw + crossStep) {
        const topJitter = (rand() - 0.5) * crossStep * 0.9;
        const botJitter = (rand() - 0.5) * crossStep * 0.9;
        addSketchyHatchLine(
          minX + dc + topJitter,
          minY - 2,
          minX + dc + bh + botJitter,
          maxY + 2
        );
        dc += crossStep * (0.74 + rand() * 0.56);
      }
    }

    ctx.save();
    ctx.clip(shapePath);
    ctx.strokeStyle = hatchStyle.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const b of buckets) {
      ctx.globalAlpha = Math.min(1, baseAlpha * b.alphaMult);
      ctx.lineWidth = baseLineWidth * b.widthMult;
      ctx.stroke(b.path);
    }
    ctx.restore();
  }

  // Crisp outer shape border rendered cleanly above the clipped hatch lines
  if (isTexturedPencil) {
    const outlinePts = sampleClosedShapeOutline(shape, rx, ry, rw, rh, cx, cy);
    const r = Math.max(0.75, shape.strokeWidth * 0.5);
    const seed = hashStringSeed(shape.id || 'pencil-shape') % 10000;
    drawPencilPolyline(ctx, outlinePts, true, shape.strokeColor, r, shape.opacity, seed);
  } else {
    applyShapeLineDash(ctx, shape);
    ctx.stroke(shapePath);
  }
  ctx.restore();
}

export function drawImageObject(
  ctx: CanvasRenderingContext2D,
  imgObj: ImageObject,
  onImageLoad?: () => void
) {
  const img = getCachedImage(imgObj.assetUrl, onImageLoad);
  ctx.save();
  ctx.globalAlpha = imgObj.opacity;

  const cx = imgObj.x + imgObj.width / 2;
  const cy = imgObj.y + imgObj.height / 2;
  if (imgObj.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(imgObj.rotation);
    ctx.translate(-cx, -cy);
  }

  if (!img) {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(imgObj.x, imgObj.y, imgObj.width, imgObj.height);
    ctx.strokeRect(imgObj.x, imgObj.y, imgObj.width, imgObj.height);
    ctx.restore();
    return;
  }

  const sx = imgObj.crop.x * img.naturalWidth;
  const sy = imgObj.crop.y * img.naturalHeight;
  const sw = Math.max(1, imgObj.crop.w * img.naturalWidth);
  const sh = Math.max(1, imgObj.crop.h * img.naturalHeight);

  ctx.drawImage(img, sx, sy, sw, sh, imgObj.x, imgObj.y, imgObj.width, imgObj.height);
  ctx.restore();
}

export function drawLaserTrail(
  ctx: CanvasRenderingContext2D,
  trail: LaserTrail,
  now: number,
  durationMs: number,
  blink = false
) {
  const safeDuration = Math.max(300, durationMs);
  const rawPts = trail.points.filter((p) => now - p.t < safeDuration);
  if (rawPts.length === 0) return;

  const firstPt = rawPts[0];
  const headPt = rawPts[rawPts.length - 1];
  const headLife = Math.max(0, Math.min(1, 1 - (now - headPt.t) / safeDuration));
  if (headLife <= 0.005) return;

  // Smooth fade curve: stay vibrant for most of duration, then glide out symmetrically
  const fadeAlpha =
    headLife >= 0.32 ? 1 : Math.pow(headLife / 0.32, 0.85);

  const shouldBlink = Boolean(blink || trail.blink);
  let blinkAlpha = 1;
  let blinkBoost = 1;
  if (shouldBlink) {
    // Slower, smoother pulse (~1.2s cycle)
    const wave = 0.5 + 0.5 * Math.cos((now - firstPt.t) * 0.0052);
    blinkAlpha = 0.2 + 0.8 * Math.pow(wave, 1.25);
    blinkBoost = 0.85 + 0.35 * wave;
  }

  const finalAlpha = Math.max(0, Math.min(1, fadeAlpha * blinkAlpha));
  if (finalAlpha <= 0.005) return;

  // Uniform stroke width along the entire beam so start and end caps are perfectly symmetric
  const strokeW = Math.max(3.6, trail.size);
  const laserColor = trail.color || '#EF4444';

  // Deduplicate near-coincident points so smooth curves stay crisp and jitter-free
  const deduped: Array<{ x: number; y: number; t: number }> = [rawPts[0]];
  for (let i = 1; i < rawPts.length - 1; i++) {
    const prev = deduped[deduped.length - 1];
    const dx = rawPts[i].x - prev.x;
    const dy = rawPts[i].y - prev.y;
    if (dx * dx + dy * dy >= 0.64) {
      deduped.push(rawPts[i]);
    }
  }
  if (rawPts.length > 1) {
    const last = rawPts[rawPts.length - 1];
    const prev = deduped[deduped.length - 1];
    if ((last.x - prev.x) ** 2 + (last.y - prev.y) ** 2 >= 0.04) {
      deduped.push(last);
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Single-point solid glowing laser dot (solid color core + outer bloom, no white center)
  if (deduped.length < 2) {
    const r = strokeW * 0.5;
    // Outer soft halo
    ctx.globalAlpha = finalAlpha * 0.26;
    ctx.fillStyle = laserColor;
    ctx.shadowColor = laserColor;
    ctx.shadowBlur = Math.max(8, strokeW * 2.0 * blinkBoost);
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Solid saturated core
    ctx.globalAlpha = finalAlpha;
    ctx.shadowBlur = Math.max(4, strokeW * 0.8 * blinkBoost);
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    return;
  }

  // Respect per-tool smoothness: at 0% draw raw points directly; otherwise add subtle quadratic fairing
  let pts = deduped.map((p) => ({ x: p.x, y: p.y }));
  const smoothPasses = trail.smoothness === 0 ? 0 : 1;
  for (let pass = 0; pass < smoothPasses && pts.length >= 3; pass++) {
    const smoothed = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      smoothed.push({
        x: pts[i - 1].x * 0.25 + pts[i].x * 0.5 + pts[i + 1].x * 0.25,
        y: pts[i - 1].y * 0.25 + pts[i].y * 0.5 + pts[i + 1].y * 0.25,
      });
    }
    smoothed.push(pts[pts.length - 1]);
    pts = smoothed;
  }

  const traceSmoothBeam = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 2) {
      ctx.lineTo(pts[1].x, pts[1].y);
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) * 0.5;
        const midY = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    }
  };

  // Layer 1: Wide outer atmospheric glow halo
  ctx.globalAlpha = finalAlpha * 0.24;
  ctx.strokeStyle = laserColor;
  ctx.lineWidth = strokeW * 2.05;
  ctx.shadowColor = laserColor;
  ctx.shadowBlur = Math.max(9, strokeW * 2.1 * blinkBoost);
  traceSmoothBeam();
  ctx.stroke();

  // Layer 2: Solid saturated laser beam body (no white core)
  ctx.globalAlpha = finalAlpha;
  ctx.strokeStyle = laserColor;
  ctx.lineWidth = strokeW;
  ctx.shadowColor = laserColor;
  ctx.shadowBlur = Math.max(3, strokeW * 0.75 * blinkBoost);
  traceSmoothBeam();
  ctx.stroke();

  ctx.restore();
}

export const PAPER_GRID_SPACING = 28;
export const PAPER_GRAPH_SPACING = 16;
export const PAPER_RULED_SPACING = 38;

export function getArtboardDimensionsPx(page: PageMeta): { width: number; height: number } | null {
  if (page.pageMode !== 'fixed') return null;
  let w = 794;
  let h = 1123;
  switch (page.pageSize) {
    case 'A4':
      w = 794;
      h = 1123;
      break;
    case 'A3':
      w = 1123;
      h = 1587;
      break;
    case '720p':
      w = 1280;
      h = 720;
      break;
    case '1080p':
      w = 1920;
      h = 1080;
      break;
    case 'Letter':
      w = 816;
      h = 1056;
      break;
    case 'custom':
      w = Math.max(200, Math.min(8000, Math.round(page.customWidth || 1200)));
      h = Math.max(200, Math.min(8000, Math.round(page.customHeight || 900)));
      return { width: w, height: h };
  }
  if (page.pageSize !== '720p' && page.pageSize !== '1080p' && page.orientation === 'landscape') {
    return { width: h, height: w };
  }
  return { width: w, height: h };
}

export function getPaperGridStep(
  paperStyle: PageMeta['paperStyle']
): { stepX: number; stepY: number } | null {
  if (paperStyle === 'grid' || paperStyle === 'dot') {
    return { stepX: PAPER_GRID_SPACING, stepY: PAPER_GRID_SPACING };
  }
  if (paperStyle === 'graph') {
    return { stepX: PAPER_GRAPH_SPACING, stepY: PAPER_GRAPH_SPACING };
  }
  if (paperStyle === 'isometric') {
    return { stepX: 32, stepY: 18.475 };
  }
  if (paperStyle === 'ruled' || paperStyle === 'cornell') {
    return { stepX: 0, stepY: PAPER_RULED_SPACING };
  }
  return null;
}

export const ARTBOARD_ORIGIN_X = 60;
export const ARTBOARD_ORIGIN_Y = 40;

export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  page: PageMeta,
  viewport: ViewportTransform,
  canvasWidth: number,
  canvasHeight: number,
  appTheme: ThemeMode,
  showArtboardGuide = true
) {
  const bg = page.backgroundColor || getThemeDefinition(appTheme).defaultCanvasBg;
  const lightPaper = isLightColor(bg);
  const patternColor = lightPaper ? 'rgba(30, 59, 47, 0.11)' : 'rgba(245, 240, 230, 0.09)';
  const strongPatternColor = lightPaper ? 'rgba(30, 59, 47, 0.22)' : 'rgba(200, 180, 138, 0.20)';
  const artboard = getArtboardDimensionsPx(page);

  ctx.save();

  // Always fill full infinite canvas background so paper patterns extend seamlessly
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.scale, viewport.scale);

  // Full visible world bounds across the infinite canvas
  const minX = -viewport.x / viewport.scale;
  const minY = -viewport.y / viewport.scale;
  const maxX = (canvasWidth - viewport.x) / viewport.scale;
  const maxY = (canvasHeight - viewport.y) / viewport.scale;

  const spacing = PAPER_GRID_SPACING;
  const startX = Math.floor(minX / spacing) * spacing;
  const startY = Math.floor(minY / spacing) * spacing;

  if (page.paperStyle === 'dot' && viewport.scale >= 0.25) {
    const dotColor = lightPaper ? 'rgba(30, 59, 47, 0.25)' : 'rgba(245, 240, 230, 0.19)';
    const dotR = Math.max(0.95, 1.35 / Math.sqrt(viewport.scale));
    const tile = getDotTileCanvas(spacing, dotR, dotColor);
    const pat = tile ? ctx.createPattern(tile, 'repeat') : null;
    if (pat) {
      if (typeof DOMMatrix !== 'undefined' && pat.setTransform) {
        pat.setTransform(new DOMMatrix().translate(-spacing * 0.5, -spacing * 0.5).scale(0.5));
      }
      ctx.fillStyle = pat;
      ctx.fillRect(startX - spacing, startY - spacing, maxX - startX + spacing * 2, maxY - startY + spacing * 2);
    } else {
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      for (let x = startX; x <= maxX; x += spacing) {
        for (let y = startY; y <= maxY; y += spacing) {
          ctx.moveTo(x + dotR, y);
          ctx.arc(x, y, dotR, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }
  } else if (page.paperStyle === 'grid' && viewport.scale >= 0.2) {
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 0.85 / viewport.scale;
    ctx.beginPath();
    for (let x = startX; x <= maxX; x += spacing) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = startY; y <= maxY; y += spacing) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  } else if (page.paperStyle === 'graph' && viewport.scale >= 0.2) {
    // Classic light-opacity blue engineering graph paper: whisper-soft 1mm minor lines + crisp 5x5 major lines
    const minor = PAPER_GRAPH_SPACING;
    const major = minor * 5;
    const gx0 = Math.floor(minX / minor) * minor;
    const gy0 = Math.floor(minY / minor) * minor;

    if (viewport.scale >= 0.35) {
      ctx.strokeStyle = lightPaper ? 'rgba(59, 130, 200, 0.075)' : 'rgba(245, 240, 230, 0.075)';
      ctx.lineWidth = 0.65 / viewport.scale;
      ctx.beginPath();
      for (let x = gx0; x <= maxX; x += minor) {
        if (Math.round(x / minor) % 5 === 0) continue;
        ctx.moveTo(x, minY);
        ctx.lineTo(x, maxY);
      }
      for (let y = gy0; y <= maxY; y += minor) {
        if (Math.round(y / minor) % 5 === 0) continue;
        ctx.moveTo(minX, y);
        ctx.lineTo(maxX, y);
      }
      ctx.stroke();
    }

    const mx0 = Math.floor(minX / major) * major;
    const my0 = Math.floor(minY / major) * major;
    ctx.strokeStyle = lightPaper ? 'rgba(59, 130, 200, 0.19)' : 'rgba(200, 180, 138, 0.17)';
    ctx.lineWidth = 0.9 / viewport.scale;
    ctx.beginPath();
    for (let x = mx0; x <= maxX; x += major) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    for (let y = my0; y <= maxY; y += major) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  } else if (page.paperStyle === 'isometric' && viewport.scale >= 0.25) {
    // 30° / 150° / vertical isometric drafting grid
    const step = 36;
    const tan30 = Math.tan(Math.PI / 6); // ~0.57735
    const dx = step * Math.cos(Math.PI / 6);
    const dy = step;
    const ix0 = Math.floor(minX / dx) * dx;

    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 0.8 / viewport.scale;
    ctx.beginPath();

    // Vertical lines
    for (let x = ix0; x <= maxX; x += dx) {
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }

    // +30° diagonals (y = tan30 * x + c)
    const spanX = maxX - minX;
    const cMin1 = Math.floor((minY - tan30 * maxX) / dy) * dy;
    const cMax1 = Math.ceil((maxY - tan30 * minX) / dy) * dy;
    for (let c = cMin1; c <= cMax1; c += dy) {
      ctx.moveTo(minX, tan30 * minX + c);
      ctx.lineTo(minX + spanX, tan30 * (minX + spanX) + c);
    }

    // -30° diagonals (y = -tan30 * x + c)
    const cMin2 = Math.floor((minY + tan30 * minX) / dy) * dy;
    const cMax2 = Math.ceil((maxY + tan30 * maxX) / dy) * dy;
    for (let c = cMin2; c <= cMax2; c += dy) {
      ctx.moveTo(minX, -tan30 * minX + c);
      ctx.lineTo(minX + spanX, -tan30 * (minX + spanX) + c);
    }
    ctx.stroke();
  } else if (page.paperStyle === 'ruled' && viewport.scale >= 0.2) {
    const lineSpacing = PAPER_RULED_SPACING;
    const sy = Math.floor(minY / lineSpacing) * lineSpacing;
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 0.9 / viewport.scale;
    ctx.beginPath();
    for (let y = sy; y <= maxY; y += lineSpacing) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  } else if (page.paperStyle === 'cornell' && viewport.scale >= 0.2) {
    // Cornell notes: ruled body + left cue margin + top title header divider
    const lineSpacing = PAPER_RULED_SPACING;
    const headerY = artboard ? 40 + 114 : 114;
    const cueX = artboard ? 60 + 210 : 240;
    const sy = Math.max(headerY + lineSpacing, Math.floor(minY / lineSpacing) * lineSpacing);

    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 0.85 / viewport.scale;
    ctx.beginPath();
    for (let y = sy; y <= maxY; y += lineSpacing) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();

    ctx.strokeStyle = strongPatternColor;
    ctx.lineWidth = 1.4 / viewport.scale;
    ctx.beginPath();
    if (headerY >= minY && headerY <= maxY) {
      ctx.moveTo(minX, headerY);
      ctx.lineTo(maxX, headerY);
    }
    if (cueX >= minX && cueX <= maxX) {
      ctx.moveTo(cueX, Math.max(minY, headerY));
      ctx.lineTo(cueX, maxY);
    }
    ctx.stroke();
  } else if (page.paperStyle === 'music' && viewport.scale >= 0.2) {
    // 5-line musical staves with comfortable inter-staff spacing
    const lineGap = 11;
    const staffBlock = 124;
    const firstBlock = Math.floor(minY / staffBlock) * staffBlock;
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 0.9 / viewport.scale;
    ctx.beginPath();
    for (let baseY = firstBlock; baseY <= maxY; baseY += staffBlock) {
      for (let s = 0; s < 5; s++) {
        const y = baseY + 34 + s * lineGap;
        if (y < minY || y > maxY) continue;
        ctx.moveTo(minX, y);
        ctx.lineTo(maxX, y);
      }
    }
    ctx.stroke();
  }

  // Concepts-style crisp light Artboard boundary border overlay (works on all paper styles & custom sizes)
  if (artboard && showArtboardGuide) {
    const ax = ARTBOARD_ORIGIN_X;
    const ay = ARTBOARD_ORIGIN_Y;
    const aw = artboard.width;
    const ah = artboard.height;

    ctx.save();
    // Ultra-subtle interior wash so artboard boundary is unmistakable even on blank paper
    ctx.fillStyle = lightPaper ? 'rgba(30, 59, 47, 0.018)' : 'rgba(245, 240, 230, 0.022)';
    ctx.fillRect(ax, ay, aw, ah);

    // Clean, sharp light artboard border hairline
    ctx.strokeStyle = lightPaper ? 'rgba(30, 59, 47, 0.36)' : 'rgba(220, 232, 228, 0.44)';
    ctx.lineWidth = 1.15 / viewport.scale;
    ctx.strokeRect(ax, ay, aw, ah);
    ctx.restore();
  }

  ctx.restore();
}

// Render all committed page objects in proper layer order with viewport culling:
// 1. PDF/background & regular images -> 2. Highlighters (isolated buffer behind ink) -> 3. Ink strokes & Shapes by zIndex
export function renderCommittedPage(
  ctx: CanvasRenderingContext2D,
  highlighterCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  content: PageContentData,
  viewport: ViewportTransform,
  width: number,
  height: number,
  onImageLoad?: () => void,
  canvasBackground?: string
) {
  ctx.clearRect(0, 0, width, height);

  // Visible world-space frustum with safety margin for thick strokes & rotated items
  const margin = 80 / Math.max(0.15, viewport.scale);
  const visMinX = -viewport.x / viewport.scale - margin;
  const visMinY = -viewport.y / viewport.scale - margin;
  const visMaxX = (width - viewport.x) / viewport.scale + margin;
  const visMaxY = (height - viewport.y) / viewport.scale + margin;

  const intersectsView = (minX: number, minY: number, maxX: number, maxY: number) =>
    maxX >= visMinX && minX <= visMaxX && maxY >= visMinY && minY <= visMaxY;

  // 1. Background images & regular images sorted by zIndex
  const visibleImages = content.images
    .filter((im) => intersectsView(im.x, im.y, im.x + im.width, im.y + im.height))
    .sort((a, b) => a.zIndex - b.zIndex);
  if (visibleImages.length > 0) {
    ctx.save();
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.scale, viewport.scale);
    for (const img of visibleImages) {
      drawImageObject(ctx, img, onImageLoad);
    }
    ctx.restore();
  }

  // 2. Highlighters grouped by color+opacity & drawn on reusable offscreen buffer
  const visibleHighlighters = content.strokes.filter(
    (s) =>
      s.tool === 'highlighter' &&
      intersectsView(s.bounds.minX, s.bounds.minY, s.bounds.maxX, s.bounds.maxY)
  );
  if (visibleHighlighters.length > 0) {
    const groups = new Map<string, StrokeObject[]>();
    for (const h of visibleHighlighters) {
      const key = `${h.color}:${h.opacity.toFixed(2)}`;
      const arr = groups.get(key);
      if (arr) arr.push(h);
      else groups.set(key, [h]);
    }
    for (const group of groups.values()) {
      highlighterCtx.clearRect(0, 0, width, height);
      highlighterCtx.save();
      highlighterCtx.translate(viewport.x, viewport.y);
      highlighterCtx.scale(viewport.scale, viewport.scale);
      for (const stroke of group) {
        drawStroke(highlighterCtx, stroke, 1.0);
      }
      highlighterCtx.restore();

      ctx.save();
      ctx.globalAlpha = group[0].opacity;
      ctx.drawImage(highlighterCtx.canvas as CanvasImageSource, 0, 0, width, height);
      ctx.restore();
    }
  }

  // 3. Normal ink strokes & geometric shapes sorted by zIndex (viewport-culled)
  const renderItems: Array<
    { kind: 'stroke'; z: number; data: StrokeObject } | { kind: 'shape'; z: number; data: ShapeObject }
  > = [];

  for (const s of content.strokes) {
    if (
      s.tool !== 'highlighter' &&
      intersectsView(s.bounds.minX, s.bounds.minY, s.bounds.maxX, s.bounds.maxY)
    ) {
      renderItems.push({ kind: 'stroke', z: s.zIndex, data: s });
    }
  }
  for (const sh of content.shapes) {
    const pad = Math.max(sh.strokeWidth * 2, 16);
    if (intersectsView(sh.x - pad, sh.y - pad, sh.x + sh.width + pad, sh.y + sh.height + pad)) {
      renderItems.push({ kind: 'shape', z: sh.zIndex, data: sh });
    }
  }
  renderItems.sort((a, b) => a.z - b.z);

  if (renderItems.length > 0) {
    ctx.save();
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.scale, viewport.scale);
    for (const item of renderItems) {
      if (item.kind === 'stroke') {
        drawStroke(ctx, item.data);
      } else {
        drawShape(ctx, item.data, canvasBackground);
      }
    }
    ctx.restore();
  }
}
