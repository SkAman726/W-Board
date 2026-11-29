import type {
  BoundingBox,
  ImageObject,
  LaserTrail,
  PageContentData,
  PageMeta,
  ShapeObject,
  StrokeObject,
  StrokePoint,
  ViewportTransform,
} from '../types';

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

export function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return false;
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
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.55;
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

// Render a single vector stroke with fast GPU path for constant-width strokes & smooth variable-width ribbon tessellation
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
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (stroke.smoothness === 0 || pts.length === 2) {
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Single point tap -> draw dot
  if (pts.length === 1) {
    const r = getPointRadius(stroke, 0);
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Pencil with optional graphite texture
  if (stroke.tool === 'pencil' && stroke.textured !== false) {
    ctx.fillStyle = stroke.color;
    const baseAlpha = overrideAlpha !== undefined ? overrideAlpha : stroke.opacity;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const r = getPointRadius(stroke, i);
      const steps = Math.max(1, Math.ceil(dist / Math.max(1.2, r * 0.55)));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const cx = p0.x + (p1.x - p0.x) * t;
        const cy = p0.y + (p1.y - p0.y) * t;
        const grains = Math.max(3, Math.min(10, Math.ceil(r * 2.2)));
        for (let g = 0; g < grains; g++) {
          const seed = i * 97 + s * 31 + g * 13;
          const angle = hashFloat(seed) * Math.PI * 2;
          const rad = Math.sqrt(hashFloat(seed + 7)) * r;
          const gx = cx + Math.cos(angle) * rad;
          const gy = cy + Math.sin(angle) * rad;
          const dotSize = 0.65 + hashFloat(seed + 19) * Math.min(1.6, r * 0.5);
          ctx.globalAlpha = baseAlpha * (0.28 + 0.52 * hashFloat(seed + 41));
          ctx.fillRect(gx, gy, dotSize, dotSize);
        }
      }
    }
    ctx.restore();
    return;
  }

  const usePressure = isStrokePressureActive(stroke);
  const isRawMode = stroke.smoothness === 0;

  // Fast GPU-accelerated constant-width path (Pressure OFF on Pen / Brush / Smooth Pencil)
  // Zero polygon tessellation allocations & exact constant stroke thickness!
  if (!usePressure && stroke.tool !== 'fountain') {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = Math.max(1, stroke.size);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (isRawMode || pts.length === 2) {
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) * 0.5;
        const my = (pts[i].y + pts[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Variable-width outline ribbon tessellation (Pressure ON or Calligraphic Fountain)
  const leftEdge: Array<{ x: number; y: number }> = new Array(pts.length);
  const rightEdge: Array<{ x: number; y: number }> = new Array(pts.length);

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const curr = pts[i];
    const next = pts[Math.min(pts.length - 1, i + 1)];

    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    const nx = -dy;
    const ny = dx;
    const r = getPointRadius(stroke, i);

    leftEdge[i] = { x: curr.x + nx * r, y: curr.y + ny * r };
    rightEdge[i] = { x: curr.x - nx * r, y: curr.y - ny * r };
  }

  ctx.fillStyle = stroke.color;
  ctx.beginPath();
  ctx.moveTo(leftEdge[0].x, leftEdge[0].y);

  if (isRawMode || leftEdge.length === 2) {
    for (let i = 1; i < leftEdge.length; i++) {
      ctx.lineTo(leftEdge[i].x, leftEdge[i].y);
    }
  } else {
    for (let i = 1; i < leftEdge.length - 1; i++) {
      const mx = (leftEdge[i].x + leftEdge[i + 1].x) * 0.5;
      const my = (leftEdge[i].y + leftEdge[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(leftEdge[i].x, leftEdge[i].y, mx, my);
    }
    const lastL = leftEdge[leftEdge.length - 1];
    ctx.lineTo(lastL.x, lastL.y);
  }

  const lastL = leftEdge[leftEdge.length - 1];
  const lastPt = pts[pts.length - 1];
  const lastR = getPointRadius(stroke, pts.length - 1);
  const endAngle = Math.atan2(lastL.y - lastPt.y, lastL.x - lastPt.x);
  ctx.arc(lastPt.x, lastPt.y, lastR, endAngle, endAngle + Math.PI, true);

  if (isRawMode || rightEdge.length === 2) {
    for (let i = rightEdge.length - 2; i >= 0; i--) {
      ctx.lineTo(rightEdge[i].x, rightEdge[i].y);
    }
  } else {
    for (let i = rightEdge.length - 2; i >= 1; i--) {
      const mx = (rightEdge[i].x + rightEdge[i - 1].x) * 0.5;
      const my = (rightEdge[i].y + rightEdge[i - 1].y) * 0.5;
      ctx.quadraticCurveTo(rightEdge[i].x, rightEdge[i].y, mx, my);
    }
    const firstR = rightEdge[0];
    ctx.lineTo(firstR.x, firstR.y);
  }

  const firstR = rightEdge[0];
  const firstPt = pts[0];
  const firstRadius = getPointRadius(stroke, 0);
  const startAngle = Math.atan2(firstR.y - firstPt.y, firstR.x - firstPt.x);
  ctx.arc(firstPt.x, firstPt.y, firstRadius, startAngle, startAngle + Math.PI, true);

  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: ShapeObject) {
  ctx.save();
  ctx.globalAlpha = shape.opacity;
  ctx.strokeStyle = shape.strokeColor;
  ctx.lineWidth = shape.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;

  if (shape.rotation) {
    ctx.translate(cx, cy);
    ctx.rotate(shape.rotation);
    ctx.translate(-cx, -cy);
  }

  const shouldFill = shape.fillColor && shape.fillColor !== 'transparent';
  if (shouldFill) {
    ctx.fillStyle = shape.fillColor;
  }

  if (shape.shapeType === 'line' || shape.shapeType === 'arrow') {
    const p1 = shape.points?.[0] ?? { x: shape.x, y: shape.y };
    const p2 = shape.points?.[1] ?? { x: shape.x + shape.width, y: shape.y + shape.height };
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    if (shape.shapeType === 'arrow') {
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

  ctx.beginPath();
  const { x, y, width: w, height: h } = shape;

  switch (shape.shapeType) {
    case 'rectangle':
    case 'square':
      ctx.rect(x, y, w, h);
      break;
    case 'flowchart-process':
      ctx.roundRect(x, y, w, h, 8);
      break;
    case 'flowchart-terminator':
      ctx.roundRect(x, y, w, h, Math.min(Math.abs(w), Math.abs(h)) * 0.5);
      break;
    case 'flowchart-io': {
      const skew = Math.min(Math.abs(w) * 0.2, 28);
      ctx.moveTo(x + skew, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w - skew, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      break;
    }
    case 'circle':
    case 'ellipse':
      ctx.ellipse(cx, cy, Math.max(1, Math.abs(w) / 2), Math.max(1, Math.abs(h) / 2), 0, 0, Math.PI * 2);
      break;
    case 'triangle':
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      break;
    case 'diamond':
    case 'flowchart-decision':
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w / 2, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
      break;
    case 'polygon': {
      if (shape.points && shape.points.length >= 3) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        for (let i = 1; i < shape.points.length; i++) {
          ctx.lineTo(shape.points[i].x, shape.points[i].y);
        }
        ctx.closePath();
      } else {
        // Default hexagon
        const sides = 6;
        const rx = Math.abs(w) / 2;
        const ry = Math.abs(h) / 2;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
          const px = cx + Math.cos(a) * rx;
          const py = cy + Math.sin(a) * ry;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
      break;
    }
  }

  if (shouldFill) ctx.fill();
  ctx.stroke();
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

export function drawLaserTrail(ctx: CanvasRenderingContext2D, trail: LaserTrail, now: number, durationMs: number) {
  const pts = trail.points.filter((p) => now - p.t < durationMs);
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) {
    const age = (now - pts[i].t) / durationMs;
    const alpha = Math.max(0, 1 - age);
    // Outer glow
    ctx.strokeStyle = trail.color;
    ctx.globalAlpha = alpha * 0.35;
    ctx.lineWidth = trail.size * 2.8;
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    // Crisp bright core
    ctx.strokeStyle = '#FFFFFF';
    ctx.globalAlpha = alpha * 0.92;
    ctx.lineWidth = Math.max(1.5, trail.size * 0.75);
    ctx.beginPath();
    ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
    ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  page: PageMeta,
  viewport: ViewportTransform,
  canvasWidth: number,
  canvasHeight: number,
  appTheme: 'dark' | 'light'
) {
  const bg = page.backgroundColor || (appTheme === 'dark' ? '#1C2126' : '#FFFFFF');
  const lightPaper = isLightColor(bg);
  const patternColor = lightPaper ? 'rgba(15, 23, 42, 0.11)' : 'rgba(226, 232, 240, 0.11)';

  // Full-bleed infinite sketchpad background
  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.translate(viewport.x, viewport.y);
  ctx.scale(viewport.scale, viewport.scale);

  // Visible world bounds
  const minX = -viewport.x / viewport.scale;
  const minY = -viewport.y / viewport.scale;
  const maxX = (canvasWidth - viewport.x) / viewport.scale;
  const maxY = (canvasHeight - viewport.y) / viewport.scale;

  const spacing = 28;
  const startX = Math.floor(minX / spacing) * spacing;
  const startY = Math.floor(minY / spacing) * spacing;

  if (page.paperStyle === 'dot' && viewport.scale >= 0.25) {
    ctx.fillStyle = patternColor;
    const dotR = Math.max(0.85, 1.2 / Math.sqrt(viewport.scale));
    for (let x = startX; x <= maxX; x += spacing) {
      for (let y = startY; y <= maxY; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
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
  } else if (page.paperStyle === 'ruled' && viewport.scale >= 0.2) {
    const lineSpacing = 38;
    const sy = Math.floor(minY / lineSpacing) * lineSpacing;
    ctx.strokeStyle = patternColor;
    ctx.lineWidth = 0.9 / viewport.scale;
    ctx.beginPath();
    for (let y = sy; y <= maxY; y += lineSpacing) {
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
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
  onImageLoad?: () => void
) {
  ctx.clearRect(0, 0, width, height);
  highlighterCtx.clearRect(0, 0, width, height);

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
        drawShape(ctx, item.data);
      }
    }
    ctx.restore();
  }
}
