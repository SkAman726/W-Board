import type {
  BoundingBox,
  ImageObject,
  PageContentData,
  SelectedObjectRef,
  ShapeObject,
  StrokeObject,
  StrokePoint,
  TextBoxObject,
} from '../types';
import { computeStrokeBounds } from './inkRenderer';

// Grid-based spatial index for fast stroke/object queries on large pages
const CELL_SIZE = 128;

export class SpatialGridIndex {
  private cells = new Map<string, Set<string>>();
  private itemBoxes = new Map<string, BoundingBox>();

  clear() {
    this.cells.clear();
    this.itemBoxes.clear();
  }

  private getCellKeys(box: BoundingBox): string[] {
    const x0 = Math.floor(box.minX / CELL_SIZE);
    const y0 = Math.floor(box.minY / CELL_SIZE);
    const x1 = Math.floor(box.maxX / CELL_SIZE);
    const y1 = Math.floor(box.maxY / CELL_SIZE);
    const keys: string[] = [];
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        keys.push(`${x},${y}`);
      }
    }
    return keys;
  }

  insert(id: string, box: BoundingBox) {
    this.itemBoxes.set(id, box);
    for (const k of this.getCellKeys(box)) {
      let bucket = this.cells.get(k);
      if (!bucket) {
        bucket = new Set();
        this.cells.set(k, bucket);
      }
      bucket.add(id);
    }
  }

  rebuildFromPage(content: PageContentData) {
    this.clear();
    for (const s of content.strokes) {
      this.insert(`stroke:${s.id}`, s.bounds);
    }
    for (const sh of content.shapes) {
      this.insert(`shape:${sh.id}`, getShapeBoundingBox(sh));
    }
    for (const tb of content.textBoxes) {
      this.insert(`text:${tb.id}`, getRotatedRectBounds(tb.x, tb.y, tb.width, tb.height, tb.rotation || 0));
    }
    for (const im of content.images) {
      this.insert(`image:${im.id}`, getRotatedRectBounds(im.x, im.y, im.width, im.height, im.rotation || 0));
    }
  }

  queryRect(box: BoundingBox): Set<string> {
    const hits = new Set<string>();
    for (const k of this.getCellKeys(box)) {
      const bucket = this.cells.get(k);
      if (!bucket) continue;
      for (const id of bucket) {
        const b = this.itemBoxes.get(id);
        if (b && boxesIntersect(box, b)) {
          hits.add(id);
        }
      }
    }
    return hits;
  }
}

export function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Exact analytic circle-segment intersection helper (returns sorted t values in [0, 1] entering/exiting the circle)
function circleSegmentHitParams(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number
): number[] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-9) return [];
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  const t2 = (-b + disc) / (2 * a);
  const hits: number[] = [];
  if (t1 > 1e-5 && t1 < 1 - 1e-5) hits.push(t1);
  if (t2 > 1e-5 && t2 < 1 - 1e-5 && Math.abs(t2 - t1) > 1e-5) hits.push(t2);
  return hits;
}

function lerpStrokePoint(a: StrokePoint, b: StrokePoint, t: number): StrokePoint {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    p: a.p + (b.p - a.p) * t,
    tx: a.tx + (b.tx - a.tx) * t,
    ty: a.ty + (b.ty - a.ty) * t,
    t: a.t + (b.t - a.t) * t,
  };
}

export function strokeIntersectsCircle(
  stroke: StrokeObject,
  cx: number,
  cy: number,
  radius: number,
  sizeFactor = 0.45
): boolean {
  const hitR = radius + Math.max(0.5, stroke.size * sizeFactor);
  if (
    cx + hitR < stroke.bounds.minX ||
    cx - hitR > stroke.bounds.maxX ||
    cy + hitR < stroke.bounds.minY ||
    cy - hitR > stroke.bounds.maxY
  ) {
    return false;
  }
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(pts[0].x - cx, pts[0].y - cy) <= hitR;
  }
  for (let i = 1; i < pts.length; i++) {
    if (pointToSegmentDistance(cx, cy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= hitR) {
      return true;
    }
  }
  return false;
}

// Normal (Partial) Eraser: analytically cuts strokes right at the exact eraser circle boundary
export function splitStrokeByEraser(
  stroke: StrokeObject,
  cx: number,
  cy: number,
  radius: number
): { modified: boolean; replacements: StrokeObject[] } {
  const hitR = radius + Math.max(0.5, stroke.size * 0.35);
  if (!strokeIntersectsCircle(stroke, cx, cy, radius, 0.35)) {
    return { modified: false, replacements: [stroke] };
  }

  const pts = stroke.points;
  if (pts.length === 1) {
    return { modified: true, replacements: [] };
  }

  const segments: StrokePoint[][] = [];
  let current: StrokePoint[] = [];
  let removedAny = false;

  const isInside = (p: { x: number; y: number }) => Math.hypot(p.x - cx, p.y - cy) < hitR;

  const firstInside = isInside(pts[0]);
  if (firstInside) {
    removedAny = true;
  } else {
    current.push(pts[0]);
  }

  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const ts = circleSegmentHitParams(a.x, a.y, b.x, b.y, cx, cy, hitR);
    const breaks = [0, ...ts, 1];

    for (let k = 0; k < breaks.length - 1; k++) {
      const t0 = breaks[k];
      const t1 = breaks[k + 1];
      const tMid = (t0 + t1) * 0.5;
      const midX = a.x + (b.x - a.x) * tMid;
      const midY = a.y + (b.y - a.y) * tMid;
      const segInside = Math.hypot(midX - cx, midY - cy) <= hitR;

      if (segInside) {
        removedAny = true;
        if (current.length >= 2) {
          segments.push(current);
        }
        current = [];
      } else {
        const pStart = t0 === 0 ? a : lerpStrokePoint(a, b, t0);
        const pEnd = t1 === 1 ? b : lerpStrokePoint(a, b, t1);
        if (current.length === 0) {
          current.push(pStart);
        } else {
          const last = current[current.length - 1];
          if (Math.hypot(pStart.x - last.x, pStart.y - last.y) > 0.25) {
            current.push(pStart);
          }
        }
        const last = current[current.length - 1];
        if (Math.hypot(pEnd.x - last.x, pEnd.y - last.y) > 0.25) {
          current.push(pEnd);
        }
      }
    }
  }

  if (current.length >= 2) {
    segments.push(current);
  }

  if (!removedAny) {
    return { modified: false, replacements: [stroke] };
  }

  const stamp = Date.now().toString(36);
  const replacements: StrokeObject[] = segments.map((segPts, idx) => ({
    ...stroke,
    id: idx === 0 ? stroke.id : `${stroke.id}-p${stamp}${idx}`,
    points: segPts,
    bounds: computeStrokeBounds(segPts, stroke.size + 4),
  }));

  return { modified: true, replacements };
}

export function rotatePoint2D(
  x: number,
  y: number,
  cx: number,
  cy: number,
  angle: number
): { x: number; y: number } {
  if (!angle) return { x, y };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = x - cx;
  const dy = y - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

function getRotatedRectBounds(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
  extraPoints?: Array<{ x: number; y: number }>
): BoundingBox {
  const cx = x + width / 2;
  const cy = y + height / 2;
  const pts: Array<{ x: number; y: number }> = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
  if (extraPoints && extraPoints.length > 0) {
    pts.push(...extraPoints);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of pts) {
    const r = rotatePoint2D(pt.x, pt.y, cx, cy, rotation);
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x > maxX) maxX = r.x;
    if (r.y > maxY) maxY = r.y;
  }
  return { minX, minY, maxX, maxY };
}

export function getShapeBoundingBox(sh: ShapeObject): BoundingBox {
  const cx = sh.x + sh.width / 2;
  const cy = sh.y + sh.height / 2;
  const pad = sh.strokeWidth + (sh.shapeType === 'arrow' ? Math.max(14, sh.strokeWidth * 5) : 4);
  const basePts: Array<{ x: number; y: number }> = [
    { x: sh.x, y: sh.y },
    { x: sh.x + sh.width, y: sh.y },
    { x: sh.x + sh.width, y: sh.y + sh.height },
    { x: sh.x, y: sh.y + sh.height },
  ];
  if (sh.points && sh.points.length > 0) {
    basePts.push(...sh.points);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of basePts) {
    const r = rotatePoint2D(pt.x, pt.y, cx, cy, sh.rotation);
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x > maxX) maxX = r.x;
    if (r.y > maxY) maxY = r.y;
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
}

function samplePolylinePoints(
  vertices: Array<{ x: number; y: number }>,
  closed: boolean,
  step = 4
): StrokePoint[] {
  if (vertices.length < 2) return [];
  const pts: StrokePoint[] = [];
  const count = closed ? vertices.length : vertices.length - 1;
  let t = 0;

  for (let i = 0; i < count; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const segs = Math.max(1, Math.ceil(dist / step));
    const startJ = i === 0 ? 0 : 1;
    for (let j = startJ; j <= segs; j++) {
      const f = j / segs;
      pts.push({
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        p: 0.5,
        tx: 0,
        ty: 0,
        t: t++,
      });
    }
  }
  return pts;
}

function sampleRoundedRectOutline(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  step = 4
): Array<{ x: number; y: number }> {
  const rx = w >= 0 ? x : x + w;
  const ry = h >= 0 ? y : y + h;
  const rw = Math.abs(w);
  const rh = Math.abs(h);
  const r = Math.max(0, Math.min(radius, rw / 2, rh / 2));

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
  const arcSteps = Math.max(4, Math.ceil((Math.PI * r * 0.5) / step));
  for (const c of corners) {
    for (let i = 0; i <= arcSteps; i++) {
      const a = c.start + ((c.end - c.start) * i) / arcSteps;
      verts.push({ x: c.cx + Math.cos(a) * r, y: c.cy + Math.sin(a) * r });
    }
  }
  return verts;
}

// Builds the exact world-space outline polylines matching inkRenderer.drawShape() pixel-for-pixel
export function getShapeOutlinePolylines(
  shape: ShapeObject
): Array<{ points: Array<{ x: number; y: number }>; closed: boolean }> {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const rx = Math.min(shape.x, shape.x + shape.width);
  const ry = Math.min(shape.y, shape.y + shape.height);
  const rw = Math.abs(shape.width);
  const rh = Math.abs(shape.height);

  const transformPt = (pt: { x: number; y: number }) => {
    const fx = shape.flipX ? 2 * cx - pt.x : pt.x;
    const fy = shape.flipY ? 2 * cy - pt.y : pt.y;
    return rotatePoint2D(fx, fy, cx, cy, shape.rotation);
  };

  if (shape.shapeType === 'line' || shape.shapeType === 'arrow') {
    const p1 = shape.points?.[0] ?? { x: shape.x, y: shape.y };
    const p2 = shape.points?.[1] ?? { x: shape.x + shape.width, y: shape.y + shape.height };
    const out: Array<{ points: Array<{ x: number; y: number }>; closed: boolean }> = [
      { points: [transformPt(p1), transformPt(p2)], closed: false },
    ];
    if (shape.shapeType === 'arrow') {
      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(12, shape.strokeWidth * 4.5);
      const leftPt = {
        x: p2.x - headLen * Math.cos(angle - Math.PI / 6),
        y: p2.y - headLen * Math.sin(angle - Math.PI / 6),
      };
      const rightPt = {
        x: p2.x - headLen * Math.cos(angle + Math.PI / 6),
        y: p2.y - headLen * Math.sin(angle + Math.PI / 6),
      };
      out.push({ points: [transformPt(leftPt), transformPt(p2)], closed: false });
      out.push({ points: [transformPt(rightPt), transformPt(p2)], closed: false });
    }
    return out;
  }

  let verts: Array<{ x: number; y: number }> = [];
  switch (shape.shapeType) {
    case 'rectangle':
    case 'square':
      verts = [
        { x: rx, y: ry },
        { x: rx + rw, y: ry },
        { x: rx + rw, y: ry + rh },
        { x: rx, y: ry + rh },
      ];
      break;
    case 'flowchart-process':
      verts = sampleRoundedRectOutline(rx, ry, rw, rh, 10);
      break;
    case 'flowchart-terminator':
      verts = sampleRoundedRectOutline(rx, ry, rw, rh, Math.min(rw, rh) * 0.5);
      break;
    case 'flowchart-io': {
      const skew = Math.min(rw * 0.2, 28);
      verts = [
        { x: rx + skew, y: ry },
        { x: rx + rw, y: ry },
        { x: rx + rw - skew, y: ry + rh },
        { x: rx, y: ry + rh },
      ];
      break;
    }
    case 'circle':
    case 'ellipse': {
      const radX = Math.max(1, rw / 2);
      const radY = Math.max(1, rh / 2);
      const approxPerimeter =
        Math.PI * (3 * (radX + radY) - Math.sqrt((3 * radX + radY) * (radX + 3 * radY)));
      const steps = Math.max(48, Math.min(360, Math.ceil(approxPerimeter / 4)));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        verts.push({ x: cx + Math.cos(a) * radX, y: cy + Math.sin(a) * radY });
      }
      break;
    }
    case 'triangle':
      if (shape.points && shape.points.length === 3) {
        verts = shape.points.map((p) => ({ x: p.x, y: p.y }));
      } else {
        verts = [
          { x: rx + rw / 2, y: ry },
          { x: rx + rw, y: ry + rh },
          { x: rx, y: ry + rh },
        ];
      }
      break;
    case 'diamond':
    case 'flowchart-decision':
      verts = [
        { x: rx + rw / 2, y: ry },
        { x: rx + rw, y: ry + rh / 2 },
        { x: rx + rw / 2, y: ry + rh },
        { x: rx, y: ry + rh / 2 },
      ];
      break;
    case 'polygon': {
      if (shape.points && shape.points.length >= 3) {
        verts = shape.points.map((p) => ({ x: p.x, y: p.y }));
      } else {
        const sides = Math.max(3, Math.min(32, Math.round(shape.sides ?? 6)));
        const radX = rw / 2;
        const radY = rh / 2;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
          verts.push({ x: cx + Math.cos(a) * radX, y: cy + Math.sin(a) * radY });
        }
      }
      break;
    }
  }

  return verts.length >= 2 ? [{ points: verts.map(transformPt), closed: true }] : [];
}

// Exact narrowphase circle-vs-shape intersection against the shape's true outline edges
// (and optional interior fill test ONLY for genuinely filled/hatched shapes — never empty bounding boxes)
export function shapeIntersectsCircle(
  shape: ShapeObject,
  cx: number,
  cy: number,
  radius: number,
  options?: { includeFill?: boolean; sizeFactor?: number }
): boolean {
  const sizeFactor = options?.sizeFactor ?? 0.45;
  const hitR = radius + Math.max(0.5, shape.strokeWidth * sizeFactor);

  // Fast broadphase bounding box rejection
  const box = getShapeBoundingBox(shape);
  if (
    cx + hitR < box.minX ||
    cx - hitR > box.maxX ||
    cy + hitR < box.minY ||
    cy - hitR > box.maxY
  ) {
    return false;
  }

  const polylines = getShapeOutlinePolylines(shape);
  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length === 1) {
      if (Math.hypot(pts[0].x - cx, pts[0].y - cy) <= hitR) return true;
      continue;
    }
    const segCount = poly.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (pointToSegmentDistance(cx, cy, a.x, a.y, b.x, b.y) <= hitR) {
        return true;
      }
    }
  }

  if (
    options?.includeFill &&
    shape.shapeType !== 'line' &&
    shape.shapeType !== 'arrow' &&
    ((shape.fillColor && shape.fillColor !== 'transparent') ||
      shape.fillPattern === 'hatch' ||
      shape.fillPattern === 'cross-hatch')
  ) {
    const closedPoly = polylines.find((p) => p.closed && p.points.length >= 3);
    if (closedPoly && pointInPolygon(cx, cy, closedPoly.points)) {
      return true;
    }
  }

  return false;
}

export function convertShapeToOutlineStrokes(
  shape: ShapeObject
): Array<{ stroke: StrokeObject; closed: boolean }> {
  const polylines = getShapeOutlinePolylines(shape);
  const stamp = Date.now().toString(36);
  return polylines.map((poly, idx) => {
    const sampled = samplePolylinePoints(poly.points, poly.closed, 4);
    const stroke: StrokeObject = {
      id: `${shape.id}-e${idx}-${stamp}`,
      tool: shape.strokeTool ?? 'pen',
      strokeStyle: shape.strokeStyle,
      textured: shape.textured,
      color: shape.strokeColor,
      size: shape.strokeWidth,
      opacity: shape.opacity,
      pressureSensitivity: 0,
      pressureEnabled: false,
      points: sampled,
      bounds: computeStrokeBounds(sampled, shape.strokeWidth + 4),
      zIndex: shape.zIndex,
      groupId: shape.groupId,
    };
    return { stroke, closed: poly.closed };
  });
}

// Partial Eraser for recognized / geometric shapes: checks exact outline touch FIRST, then cuts cleanly
export function splitShapeByEraser(
  shape: ShapeObject,
  cx: number,
  cy: number,
  radius: number
): { modified: boolean; replacements: StrokeObject[] } {
  if (!shapeIntersectsCircle(shape, cx, cy, radius, { includeFill: false, sizeFactor: 0.35 })) {
    return { modified: false, replacements: [] };
  }

  const outlines = convertShapeToOutlineStrokes(shape);
  if (outlines.length === 0) return { modified: false, replacements: [] };

  let anyModified = false;
  const replacements: StrokeObject[] = [];

  for (const { stroke, closed } of outlines) {
    let candidate = stroke;

    // For closed shapes, rotate the point ring so the first hit point sits at index 0.
    // This ensures erasing a gap anywhere on a circle/square yields a single continuous stroke instead of splitting at the seam.
    if (closed && stroke.points.length > 3) {
      const hitR = radius + Math.max(0.5, stroke.size * 0.35);
      const ring = stroke.points.slice(0, -1);
      const firstHitIdx = ring.findIndex((pt) => Math.hypot(pt.x - cx, pt.y - cy) <= hitR);
      if (firstHitIdx > 0) {
        const rotatedRing = [...ring.slice(firstHitIdx), ...ring.slice(0, firstHitIdx)];
        rotatedRing.push({ ...rotatedRing[0] });
        candidate = {
          ...stroke,
          points: rotatedRing,
        };
      }
    }

    const res = splitStrokeByEraser(candidate, cx, cy, radius);
    if (res.modified) {
      anyModified = true;
    }
    replacements.push(...res.replacements);
  }

  if (!anyModified) {
    return { modified: false, replacements: [] };
  }

  return { modified: true, replacements };
}

// Ray-casting point in polygon test for Lasso selection
export function pointInPolygon(x: number, y: number, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getObjectBounds(
  content: PageContentData,
  ref: SelectedObjectRef
): BoundingBox | null {
  if (ref.kind === 'stroke') {
    const s = content.strokes.find((o) => o.id === ref.id);
    return s ? s.bounds : null;
  }
  if (ref.kind === 'shape') {
    const sh = content.shapes.find((o) => o.id === ref.id);
    return sh
      ? getRotatedRectBounds(sh.x, sh.y, sh.width, sh.height, sh.rotation || 0, sh.points)
      : null;
  }
  if (ref.kind === 'text') {
    const tb = content.textBoxes.find((o) => o.id === ref.id);
    return tb
      ? getRotatedRectBounds(tb.x, tb.y, tb.width, tb.height, tb.rotation || 0)
      : null;
  }
  if (ref.kind === 'image') {
    const im = content.images.find((o) => o.id === ref.id);
    return im
      ? getRotatedRectBounds(im.x, im.y, im.width, im.height, im.rotation || 0)
      : null;
  }
  return null;
}

export interface SelectionFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  rotation: number;
  isOrientedSingle: boolean;
  worldBounds: BoundingBox;
}

export function getSelectionFrame(
  content: PageContentData,
  selected: SelectedObjectRef[]
): SelectionFrame | null {
  if (selected.length === 0) return null;
  if (selected.length === 1 && selected[0].kind === 'shape') {
    const sh = content.shapes.find((o) => o.id === selected[0].id);
    if (!sh) return null;
    const rotation = sh.rotation || 0;
    return {
      x: sh.x,
      y: sh.y,
      width: sh.width,
      height: sh.height,
      cx: sh.x + sh.width / 2,
      cy: sh.y + sh.height / 2,
      rotation,
      isOrientedSingle: true,
      worldBounds: getRotatedRectBounds(sh.x, sh.y, sh.width, sh.height, rotation, sh.points),
    };
  }
  if (selected.length === 1 && selected[0].kind === 'image') {
    const im = content.images.find((o) => o.id === selected[0].id);
    if (!im) return null;
    const rotation = im.rotation || 0;
    return {
      x: im.x,
      y: im.y,
      width: im.width,
      height: im.height,
      cx: im.x + im.width / 2,
      cy: im.y + im.height / 2,
      rotation,
      isOrientedSingle: true,
      worldBounds: getRotatedRectBounds(im.x, im.y, im.width, im.height, rotation),
    };
  }
  const worldBounds = getSelectionBounds(content, selected);
  if (!worldBounds) return null;
  const width = worldBounds.maxX - worldBounds.minX;
  const height = worldBounds.maxY - worldBounds.minY;
  return {
    x: worldBounds.minX,
    y: worldBounds.minY,
    width,
    height,
    cx: worldBounds.minX + width / 2,
    cy: worldBounds.minY + height / 2,
    rotation: 0,
    isOrientedSingle: false,
    worldBounds,
  };
}

export function getSelectionBounds(
  content: PageContentData,
  selected: SelectedObjectRef[]
): BoundingBox | null {
  if (selected.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const ref of selected) {
    const b = getObjectBounds(content, ref);
    if (!b) continue;
    found = true;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return found ? { minX, minY, maxX, maxY } : null;
}

export function getPageContentBounds(content: PageContentData): BoundingBox | null {
  const allRefs: SelectedObjectRef[] = [
    ...content.strokes.map((s) => ({ kind: 'stroke' as const, id: s.id })),
    ...content.shapes.map((s) => ({ kind: 'shape' as const, id: s.id })),
    ...content.textBoxes.map((t) => ({ kind: 'text' as const, id: t.id })),
    ...content.images.map((i) => ({ kind: 'image' as const, id: i.id })),
  ];
  return getSelectionBounds(content, allRefs);
}

// Expand selection to include all members of any selected group
export function expandGroupSelection(
  content: PageContentData,
  refs: SelectedObjectRef[]
): SelectedObjectRef[] {
  const groupIds = new Set<string>();
  const seen = new Set<string>();
  const out: SelectedObjectRef[] = [];

  const add = (r: SelectedObjectRef) => {
    const key = `${r.kind}:${r.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(r);
    }
  };

  for (const r of refs) {
    add(r);
    let gid: string | undefined;
    if (r.kind === 'stroke') gid = content.strokes.find((o) => o.id === r.id)?.groupId;
    else if (r.kind === 'shape') gid = content.shapes.find((o) => o.id === r.id)?.groupId;
    else if (r.kind === 'text') gid = content.textBoxes.find((o) => o.id === r.id)?.groupId;
    else if (r.kind === 'image') gid = content.images.find((o) => o.id === r.id)?.groupId;
    if (gid) groupIds.add(gid);
  }

  if (groupIds.size > 0) {
    content.strokes.forEach((s) => s.groupId && groupIds.has(s.groupId) && add({ kind: 'stroke', id: s.id }));
    content.shapes.forEach((s) => s.groupId && groupIds.has(s.groupId) && add({ kind: 'shape', id: s.id }));
    content.textBoxes.forEach((t) => t.groupId && groupIds.has(t.groupId) && add({ kind: 'text', id: t.id }));
    content.images.forEach((i) => i.groupId && groupIds.has(i.groupId) && add({ kind: 'image', id: i.id }));
  }

  return out;
}

export function hitTestTopObject(
  content: PageContentData,
  x: number,
  y: number,
  tolerance = 10
): SelectedObjectRef | null {
  type HitCandidate = { ref: SelectedObjectRef; z: number };
  const hits: HitCandidate[] = [];

  for (const tb of content.textBoxes) {
    if (x >= tb.x && x <= tb.x + tb.width && y >= tb.y && y <= tb.y + tb.height) {
      hits.push({ ref: { kind: 'text', id: tb.id }, z: tb.zIndex + 1000 });
    }
  }
  for (const sh of content.shapes) {
    if (shapeIntersectsCircle(sh, x, y, tolerance, { includeFill: true })) {
      hits.push({ ref: { kind: 'shape', id: sh.id }, z: sh.zIndex });
    }
  }
  for (const s of content.strokes) {
    if (strokeIntersectsCircle(s, x, y, tolerance)) {
      hits.push({ ref: { kind: 'stroke', id: s.id }, z: s.zIndex });
    }
  }
  for (const im of content.images) {
    const icx = im.x + im.width / 2;
    const icy = im.y + im.height / 2;
    const lp = im.rotation ? rotatePoint2D(x, y, icx, icy, -im.rotation) : { x, y };
    if (lp.x >= im.x && lp.x <= im.x + im.width && lp.y >= im.y && lp.y <= im.y + im.height) {
      hits.push({ ref: { kind: 'image', id: im.id }, z: im.zIndex - (im.isPdfBackground ? 500 : 0) });
    }
  }

  if (hits.length === 0) return null;
  hits.sort((a, b) => b.z - a.z);
  return hits[0].ref;
}

export function selectObjectsInPolygon(
  content: PageContentData,
  poly: Array<{ x: number; y: number }>
): SelectedObjectRef[] {
  if (poly.length < 3) return [];
  const selected: SelectedObjectRef[] = [];

  for (const s of content.strokes) {
    // Select stroke if >= 40% of sampled points fall inside lasso polygon
    let insideCount = 0;
    const step = Math.max(1, Math.floor(s.points.length / 20));
    let total = 0;
    for (let i = 0; i < s.points.length; i += step) {
      total++;
      if (pointInPolygon(s.points[i].x, s.points[i].y, poly)) insideCount++;
    }
    if (total > 0 && insideCount / total >= 0.4) {
      selected.push({ kind: 'stroke', id: s.id });
    }
  }

  for (const sh of content.shapes) {
    const cx = sh.x + sh.width / 2;
    const cy = sh.y + sh.height / 2;
    if (pointInPolygon(cx, cy, poly)) {
      selected.push({ kind: 'shape', id: sh.id });
    }
  }

  for (const tb of content.textBoxes) {
    const cx = tb.x + tb.width / 2;
    const cy = tb.y + tb.height / 2;
    if (pointInPolygon(cx, cy, poly)) {
      selected.push({ kind: 'text', id: tb.id });
    }
  }

  for (const im of content.images) {
    if (im.isPdfBackground) continue;
    const cx = im.x + im.width / 2;
    const cy = im.y + im.height / 2;
    if (pointInPolygon(cx, cy, poly)) {
      selected.push({ kind: 'image', id: im.id });
    }
  }

  return expandGroupSelection(content, selected);
}

// Transform selected objects (translate, scale around anchor, or rotate around center)
export function translateSelectedObjects(
  content: PageContentData,
  selected: SelectedObjectRef[],
  dx: number,
  dy: number
): PageContentData {
  const idMap = new Set(selected.map((s) => `${s.kind}:${s.id}`));
  return {
    ...content,
    strokes: content.strokes.map((s) => {
      if (!idMap.has(`stroke:${s.id}`)) return s;
      const points = s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }));
      return { ...s, points, bounds: computeStrokeBounds(points, s.size + 4) };
    }),
    shapes: content.shapes.map((sh) => {
      if (!idMap.has(`shape:${sh.id}`)) return sh;
      return {
        ...sh,
        x: sh.x + dx,
        y: sh.y + dy,
        points: sh.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    }),
    textBoxes: content.textBoxes.map((tb) =>
      idMap.has(`text:${tb.id}`) ? { ...tb, x: tb.x + dx, y: tb.y + dy } : tb
    ),
    images: content.images.map((im) =>
      idMap.has(`image:${im.id}`) ? { ...im, x: im.x + dx, y: im.y + dy } : im
    ),
  };
}

export function scaleSelectedObjects(
  content: PageContentData,
  selected: SelectedObjectRef[],
  originX: number,
  originY: number,
  scaleX: number,
  scaleY: number
): PageContentData {
  const idMap = new Set(selected.map((s) => `${s.kind}:${s.id}`));
  const sx = Math.max(0.05, scaleX);
  const sy = Math.max(0.05, scaleY);

  const scaleBox = (x: number, y: number, w: number, h: number, minW: number, minH: number) => {
    const x1 = originX + (x - originX) * sx;
    const x2 = originX + (x + w - originX) * sx;
    const y1 = originY + (y - originY) * sy;
    const y2 = originY + (y + h - originY) * sy;

    let nx = Math.min(x1, x2);
    let nw = Math.abs(x2 - x1);
    if (nw < minW) {
      nw = minW;
      // Keep box anchored to originX side
      nx = Math.abs(x - originX) < Math.abs(x + w - originX) ? originX : originX - minW;
    }

    let ny = Math.min(y1, y2);
    let nh = Math.abs(y2 - y1);
    if (nh < minH) {
      nh = minH;
      ny = Math.abs(y - originY) < Math.abs(y + h - originY) ? originY : originY - minH;
    }

    return { x: nx, y: ny, width: nw, height: nh };
  };

  return {
    ...content,
    strokes: content.strokes.map((s) => {
      if (!idMap.has(`stroke:${s.id}`)) return s;
      const points = s.points.map((p) => ({
        ...p,
        x: originX + (p.x - originX) * sx,
        y: originY + (p.y - originY) * sy,
      }));
      return { ...s, points, bounds: computeStrokeBounds(points, s.size + 4) };
    }),
    shapes: content.shapes.map((sh) => {
      if (!idMap.has(`shape:${sh.id}`)) return sh;
      const box = scaleBox(sh.x, sh.y, sh.width, sh.height, 8, 8);
      return {
        ...sh,
        ...box,
        points: sh.points?.map((p) => ({
          x: originX + (p.x - originX) * sx,
          y: originY + (p.y - originY) * sy,
        })),
      };
    }),
    textBoxes: content.textBoxes.map((tb) => {
      if (!idMap.has(`text:${tb.id}`)) return tb;
      const box = scaleBox(tb.x, tb.y, tb.width, tb.height, 80, 36);
      return {
        ...tb,
        ...box,
      };
    }),
    images: content.images.map((im) => {
      if (!idMap.has(`image:${im.id}`)) return im;
      const box = scaleBox(im.x, im.y, im.width, im.height, 24, 24);
      return {
        ...im,
        ...box,
      };
    }),
  };
}

export function scaleOrientedObject(
  content: PageContentData,
  ref: SelectedObjectRef,
  initialFrame: SelectionFrame,
  handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w',
  localTargetX: number,
  localTargetY: number,
  lockAspect: boolean
): PageContentData {
  const { x: x0, y: y0, width: rawW0, height: rawH0, cx: cx0, cy: cy0, rotation } = initialFrame;
  const w0 = Math.max(2, rawW0);
  const h0 = Math.max(2, rawH0);

  let sx = 1;
  let sy = 1;
  if (handle === 'se') {
    sx = (localTargetX - x0) / w0;
    sy = (localTargetY - y0) / h0;
  } else if (handle === 'nw') {
    sx = (x0 + w0 - localTargetX) / w0;
    sy = (y0 + h0 - localTargetY) / h0;
  } else if (handle === 'ne') {
    sx = (localTargetX - x0) / w0;
    sy = (y0 + h0 - localTargetY) / h0;
  } else if (handle === 'sw') {
    sx = (x0 + w0 - localTargetX) / w0;
    sy = (localTargetY - y0) / h0;
  } else if (handle === 'e') {
    sx = (localTargetX - x0) / w0;
    sy = 1;
  } else if (handle === 'w') {
    sx = (x0 + w0 - localTargetX) / w0;
    sy = 1;
  } else if (handle === 's') {
    sx = 1;
    sy = (localTargetY - y0) / h0;
  } else if (handle === 'n') {
    sx = 1;
    sy = (y0 + h0 - localTargetY) / h0;
  }

  if (lockAspect) {
    const uniform = Math.max(0.05, Math.max(sx, sy));
    sx = uniform;
    sy = uniform;
  } else {
    sx = Math.max(0.05, sx);
    sy = Math.max(0.05, sy);
  }

  const resizesX = handle !== 'n' && handle !== 's';
  const resizesY = handle !== 'e' && handle !== 'w';
  const movesLeft = handle === 'nw' || handle === 'w' || handle === 'sw';
  const movesTop = handle === 'nw' || handle === 'n' || handle === 'ne';

  const computeFinalRect = (minW: number, minH: number) => {
    const newW = resizesX ? Math.max(minW, w0 * sx) : rawW0;
    const newH = resizesY ? Math.max(minH, h0 * sy) : rawH0;
    const newLocalX = movesLeft ? x0 + rawW0 - newW : x0;
    const newLocalY = movesTop ? y0 + rawH0 - newH : y0;
    const newLocalCx = newLocalX + newW / 2;
    const newLocalCy = newLocalY + newH / 2;
    const newWorldCenter = rotatePoint2D(newLocalCx, newLocalCy, cx0, cy0, rotation);
    return {
      x: newWorldCenter.x - newW / 2,
      y: newWorldCenter.y - newH / 2,
      width: newW,
      height: newH,
    };
  };

  if (ref.kind === 'shape') {
    return {
      ...content,
      shapes: content.shapes.map((sh) => {
        if (sh.id !== ref.id) return sh;
        const isLine = sh.shapeType === 'line' || sh.shapeType === 'arrow';
        const rect = computeFinalRect(isLine ? 2 : 8, isLine ? 2 : 8);
        return {
          ...sh,
          ...rect,
          points: sh.points?.map((p) => {
            const u = rawW0 > 1e-3 ? (p.x - x0) / rawW0 : 0.5;
            const v = rawH0 > 1e-3 ? (p.y - y0) / rawH0 : 0.5;
            return {
              x: rect.x + u * rect.width,
              y: rect.y + v * rect.height,
            };
          }),
        };
      }),
    };
  }

  if (ref.kind === 'image') {
    const rect = computeFinalRect(24, 24);
    return {
      ...content,
      images: content.images.map((im) => (im.id === ref.id ? { ...im, ...rect } : im)),
    };
  }

  return content;
}

export function rotateSelectedObjects(
  content: PageContentData,
  selected: SelectedObjectRef[],
  cx: number,
  cy: number,
  deltaRad: number
): PageContentData {
  const idMap = new Set(selected.map((s) => `${s.kind}:${s.id}`));
  const cos = Math.cos(deltaRad);
  const sin = Math.sin(deltaRad);
  const rotPt = (x: number, y: number) => ({
    x: cx + (x - cx) * cos - (y - cy) * sin,
    y: cy + (x - cx) * sin + (y - cy) * cos,
  });

  return {
    ...content,
    strokes: content.strokes.map((s) => {
      if (!idMap.has(`stroke:${s.id}`)) return s;
      const points = s.points.map((p) => {
        const rp = rotPt(p.x, p.y);
        return { ...p, x: rp.x, y: rp.y };
      });
      return { ...s, points, bounds: computeStrokeBounds(points, s.size + 4) };
    }),
    shapes: content.shapes.map((sh) => {
      if (!idMap.has(`shape:${sh.id}`)) return sh;
      const scx = sh.x + sh.width / 2;
      const scy = sh.y + sh.height / 2;
      const nc = rotPt(scx, scy);
      const dx = nc.x - scx;
      const dy = nc.y - scy;
      return {
        ...sh,
        x: sh.x + dx,
        y: sh.y + dy,
        points: sh.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
        rotation: (sh.rotation || 0) + deltaRad,
      };
    }),
    textBoxes: content.textBoxes.map((tb) => {
      if (!idMap.has(`text:${tb.id}`)) return tb;
      const tcx = tb.x + tb.width / 2;
      const tcy = tb.y + tb.height / 2;
      const nc = rotPt(tcx, tcy);
      return {
        ...tb,
        x: nc.x - tb.width / 2,
        y: nc.y - tb.height / 2,
        rotation: (tb.rotation || 0) + deltaRad,
      };
    }),
    images: content.images.map((im) => {
      if (!idMap.has(`image:${im.id}`)) return im;
      const icx = im.x + im.width / 2;
      const icy = im.y + im.height / 2;
      const nc = rotPt(icx, icy);
      return {
        ...im,
        x: nc.x - im.width / 2,
        y: nc.y - im.height / 2,
        rotation: (im.rotation || 0) + deltaRad,
      };
    }),
  };
}

export function flipSelectedObjects(
  content: PageContentData,
  selected: SelectedObjectRef[],
  axis: 'horizontal' | 'vertical'
): PageContentData {
  const bounds = getSelectionBounds(content, selected);
  if (!bounds) return content;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const idMap = new Set(selected.map((s) => `${s.kind}:${s.id}`));
  const isH = axis === 'horizontal';

  const flipPt = (x: number, y: number) => ({
    x: isH ? 2 * cx - x : x,
    y: isH ? y : 2 * cy - y,
  });

  return {
    ...content,
    strokes: content.strokes.map((s) => {
      if (!idMap.has(`stroke:${s.id}`)) return s;
      const points = s.points.map((p) => {
        const fp = flipPt(p.x, p.y);
        return { ...p, x: fp.x, y: fp.y };
      });
      return { ...s, points, bounds: computeStrokeBounds(points, s.size + 4) };
    }),
    shapes: content.shapes.map((sh) => {
      if (!idMap.has(`shape:${sh.id}`)) return sh;
      const scx = sh.x + sh.width / 2;
      const scy = sh.y + sh.height / 2;
      const nc = flipPt(scx, scy);
      const dx = nc.x - scx;
      const dy = nc.y - scy;
      return {
        ...sh,
        x: sh.x + dx,
        y: sh.y + dy,
        points: sh.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
        rotation: -(sh.rotation || 0),
        flipX: isH ? !sh.flipX : sh.flipX,
        flipY: isH ? sh.flipY : !sh.flipY,
      };
    }),
    textBoxes: content.textBoxes.map((tb) => {
      if (!idMap.has(`text:${tb.id}`)) return tb;
      const tcx = tb.x + tb.width / 2;
      const tcy = tb.y + tb.height / 2;
      const nc = flipPt(tcx, tcy);
      return {
        ...tb,
        x: nc.x - tb.width / 2,
        y: nc.y - tb.height / 2,
        rotation: -(tb.rotation || 0),
      };
    }),
    images: content.images.map((im) => {
      if (!idMap.has(`image:${im.id}`)) return im;
      const icx = im.x + im.width / 2;
      const icy = im.y + im.height / 2;
      const nc = flipPt(icx, icy);
      return {
        ...im,
        x: nc.x - im.width / 2,
        y: nc.y - im.height / 2,
        rotation: -(im.rotation || 0),
      };
    }),
  };
}

export function getMaxZIndex(content: PageContentData): number {
  let maxZ = 0;
  for (const s of content.strokes) if (s.zIndex > maxZ) maxZ = s.zIndex;
  for (const sh of content.shapes) if (sh.zIndex > maxZ) maxZ = sh.zIndex;
  for (const tb of content.textBoxes) if (tb.zIndex > maxZ) maxZ = tb.zIndex;
  for (const im of content.images) if (im.zIndex > maxZ) maxZ = im.zIndex;
  return maxZ;
}

export function extractObjectsByRefs(content: PageContentData, refs: SelectedObjectRef[]) {
  const idSet = new Set(refs.map((r) => `${r.kind}:${r.id}`));
  return {
    strokes: content.strokes.filter((s) => idSet.has(`stroke:${s.id}`)) as StrokeObject[],
    shapes: content.shapes.filter((s) => idSet.has(`shape:${s.id}`)) as ShapeObject[],
    textBoxes: content.textBoxes.filter((t) => idSet.has(`text:${t.id}`)) as TextBoxObject[],
    images: content.images.filter((i) => idSet.has(`image:${i.id}`)) as ImageObject[],
  };
}
