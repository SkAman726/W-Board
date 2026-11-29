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
      this.insert(`shape:${sh.id}`, {
        minX: sh.x - sh.strokeWidth,
        minY: sh.y - sh.strokeWidth,
        maxX: sh.x + sh.width + sh.strokeWidth,
        maxY: sh.y + sh.height + sh.strokeWidth,
      });
    }
    for (const tb of content.textBoxes) {
      this.insert(`text:${tb.id}`, {
        minX: tb.x,
        minY: tb.y,
        maxX: tb.x + tb.width,
        maxY: tb.y + tb.height,
      });
    }
    for (const im of content.images) {
      this.insert(`image:${im.id}`, {
        minX: im.x,
        minY: im.y,
        maxX: im.x + im.width,
        maxY: im.y + im.height,
      });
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

export function strokeIntersectsCircle(stroke: StrokeObject, cx: number, cy: number, radius: number): boolean {
  const hitR = radius + stroke.size * 0.5;
  if (
    cx + hitR < stroke.bounds.minX ||
    cx - hitR > stroke.bounds.maxX ||
    cy + hitR < stroke.bounds.minY ||
    cy - hitR > stroke.bounds.maxY
  ) {
    return false;
  }
  const pts = stroke.points;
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

// Normal (Partial) Eraser: geometrically removes points inside eraser radius and splits remaining segments cleanly
export function splitStrokeByEraser(
  stroke: StrokeObject,
  cx: number,
  cy: number,
  radius: number
): { modified: boolean; replacements: StrokeObject[] } {
  const hitR = radius + stroke.size * 0.35;
  if (!strokeIntersectsCircle(stroke, cx, cy, radius)) {
    return { modified: false, replacements: [stroke] };
  }

  // Subdivide long segments first so erasing through a fast stroke cuts cleanly at exact eraser boundary
  const dense: StrokePoint[] = [];
  const stepMax = Math.max(3, radius * 0.45);
  for (let i = 0; i < stroke.points.length; i++) {
    const curr = stroke.points[i];
    if (i > 0) {
      const prev = stroke.points[i - 1];
      const d = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      if (d > stepMax) {
        const count = Math.ceil(d / stepMax);
        for (let s = 1; s < count; s++) {
          const t = s / count;
          dense.push({
            x: prev.x + (curr.x - prev.x) * t,
            y: prev.y + (curr.y - prev.y) * t,
            p: prev.p + (curr.p - prev.p) * t,
            tx: prev.tx + (curr.tx - prev.tx) * t,
            ty: prev.ty + (curr.ty - prev.ty) * t,
            t: prev.t + (curr.t - prev.t) * t,
          });
        }
      }
    }
    dense.push(curr);
  }

  const segments: StrokePoint[][] = [];
  let current: StrokePoint[] = [];
  let removedAny = false;

  for (const pt of dense) {
    const inside = Math.hypot(pt.x - cx, pt.y - cy) <= hitR;
    if (inside) {
      removedAny = true;
      if (current.length >= 2) {
        segments.push(current);
      }
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) {
    segments.push(current);
  }

  if (!removedAny) {
    return { modified: false, replacements: [stroke] };
  }

  const replacements: StrokeObject[] = segments.map((pts, idx) => ({
    ...stroke,
    id: idx === 0 ? stroke.id : `${stroke.id}-p${Date.now().toString(36)}${idx}`,
    points: pts,
    bounds: computeStrokeBounds(pts, stroke.size + 4),
  }));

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
    return sh ? { minX: sh.x, minY: sh.y, maxX: sh.x + sh.width, maxY: sh.y + sh.height } : null;
  }
  if (ref.kind === 'text') {
    const tb = content.textBoxes.find((o) => o.id === ref.id);
    return tb ? { minX: tb.x, minY: tb.y, maxX: tb.x + tb.width, maxY: tb.y + tb.height } : null;
  }
  if (ref.kind === 'image') {
    const im = content.images.find((o) => o.id === ref.id);
    return im ? { minX: im.x, minY: im.y, maxX: im.x + im.width, maxY: im.y + im.height } : null;
  }
  return null;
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
    if (
      x >= sh.x - tolerance &&
      x <= sh.x + sh.width + tolerance &&
      y >= sh.y - tolerance &&
      y <= sh.y + sh.height + tolerance
    ) {
      hits.push({ ref: { kind: 'shape', id: sh.id }, z: sh.zIndex });
    }
  }
  for (const s of content.strokes) {
    if (strokeIntersectsCircle(s, x, y, tolerance)) {
      hits.push({ ref: { kind: 'stroke', id: s.id }, z: s.zIndex });
    }
  }
  for (const im of content.images) {
    if (x >= im.x && x <= im.x + im.width && y >= im.y && y <= im.y + im.height) {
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
      if (sh.points && (sh.shapeType === 'line' || sh.shapeType === 'arrow' || sh.shapeType === 'polygon')) {
        const pts = sh.points.map((p) => rotPt(p.x, p.y));
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        return {
          ...sh,
          points: pts,
          x: Math.min(...xs),
          y: Math.min(...ys),
          width: Math.max(2, Math.max(...xs) - Math.min(...xs)),
          height: Math.max(2, Math.max(...ys) - Math.min(...ys)),
        };
      }
      const scx = sh.x + sh.width / 2;
      const scy = sh.y + sh.height / 2;
      const nc = rotPt(scx, scy);
      return {
        ...sh,
        x: nc.x - sh.width / 2,
        y: nc.y - sh.height / 2,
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
