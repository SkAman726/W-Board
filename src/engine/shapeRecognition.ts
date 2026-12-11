import type { ShapeObject, StrokeObject, StrokePoint } from '../types';

export interface Pt {
  x: number;
  y: number;
}

export interface ShapeRecognitionConfig {
  /** Maximum angle deviation from 90° / 0° parallelism in degrees (default 22°). */
  angleToleranceDeg: number;
  /** Minimum confidence in [0, 1] required to convert a stroke (default 0.65). */
  confidenceThreshold: number;
  /** Minimum margin between competing distinct shape families to avoid ambiguous conversions (default 0.06). */
  ambiguityMargin: number;
}

export const DEFAULT_SHAPE_RECOGNITION_CONFIG: ShapeRecognitionConfig = {
  angleToleranceDeg: 22,
  confidenceThreshold: 0.65,
  ambiguityMargin: 0.06,
};

export interface DetectedCorner {
  x: number;
  y: number;
  index: number;
  turnDeg: number;
  interiorDeg: number;
  strength: number;
}

export interface FittedSegment {
  start: Pt;
  end: Pt;
  dirX: number;
  dirY: number;
  /** Orthogonal RMS error normalized by segment length */
  rmsNormLen: number;
  /** Orthogonal RMS error normalized by overall shape diagonal */
  rmsNormDiag: number;
  straightness: number;
  length: number;
}

export type CandidateShapeClass =
  | 'square'
  | 'rectangle'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'polygon'
  | 'line'
  | 'arrow';

export interface ShapeClassificationDebug {
  strokeId: string;
  isClosed: boolean;
  closureRatio: number;
  detectedCorners: DetectedCorner[];
  fittedSegments: FittedSegment[];
  reconstructedQuad?: Pt[];
  ellipseFit?: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    angle: number;
    rmsError: number;
    maxError: number;
    curvatureUniformity: number;
    cornerEvidence: number;
  };
  scores: Record<CandidateShapeClass, number>;
  selectedShape: CandidateShapeClass | null;
  confidence: number;
  accepted: boolean;
  rejectionReason?: string;
}

export interface ShapeRecognitionResult {
  shape: ShapeObject | null;
  debug: ShapeClassificationDebug;
}

// ============================================================================
// Geometry Utilities
// ============================================================================

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function radToDeg(r: number): number {
  return (r * 180) / Math.PI;
}

function pointToSegmentDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(p, a);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function segmentIntersection(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-6) return null;
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const t = (dx * dby - dy * dbx) / denom;
  const u = (dx * day - dy * dax) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a1.x + t * dax, y: a1.y + t * day };
  }
  return null;
}

function pathLength(pts: Pt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += dist(pts[i - 1], pts[i]);
  }
  return total;
}

function signedPolygonArea(pts: Pt[]): number {
  let area2 = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2 * 0.5;
}

function turnAngleRad(a: Pt, b: Pt, c: Pt): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-5 || m2 < 1e-5) return 0;
  const dot = clamp((v1x * v2x + v1y * v2y) / (m1 * m2), -1, 1);
  return Math.acos(dot);
}

function signedTurnRad(a: Pt, b: Pt, c: Pt): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-5 || m2 < 1e-5) return 0;
  const cross = (v1x * v2y - v1y * v2x) / (m1 * m2);
  const dot = (v1x * v2x + v1y * v2y) / (m1 * m2);
  return Math.atan2(cross, dot);
}

/** Acute angle between two undirected lines in degrees [0, 90]. */
function lineParallelDiffDeg(d1x: number, d1y: number, d2x: number, d2y: number): number {
  const dot = clamp(Math.abs(d1x * d2x + d1y * d2y), 0, 1);
  return radToDeg(Math.acos(dot));
}

/** Deviation from perpendicularity (90°) between two undirected lines in degrees [0, 90]. */
function linePerpErrorDeg(d1x: number, d1y: number, d2x: number, d2y: number): number {
  const angle = lineParallelDiffDeg(d1x, d1y, d2x, d2y);
  return Math.abs(90 - angle);
}

function emptyScores(): Record<CandidateShapeClass, number> {
  return {
    square: 0,
    rectangle: 0,
    circle: 0,
    ellipse: 0,
    triangle: 0,
    diamond: 0,
    polygon: 0,
    line: 0,
    arrow: 0,
  };
}

function snapAngleToCardinals(angleRad: number, toleranceRad = 0.115): number {
  const step = Math.PI / 4;
  const nearest = Math.round(angleRad / step) * step;
  return Math.abs(angleRad - nearest) <= toleranceRad ? nearest : angleRad;
}

// ============================================================================
// Stage 1: Preprocessing, Self-Intersection Trimming & Uniform Closed Resampling
// ============================================================================

function deduplicatePoints(pts: Pt[], minSpacing: number): Pt[] {
  if (pts.length <= 2) return pts.map((p) => ({ x: p.x, y: p.y }));
  const out: Pt[] = [{ x: pts[0].x, y: pts[0].y }];
  for (let i = 1; i < pts.length - 1; i++) {
    if (dist(pts[i], out[out.length - 1]) >= minSpacing) {
      out.push({ x: pts[i].x, y: pts[i].y });
    }
  }
  const last = pts[pts.length - 1];
  if (dist(last, out[out.length - 1]) >= minSpacing * 0.35 || out.length === 1) {
    out.push({ x: last.x, y: last.y });
  } else {
    out[out.length - 1] = { x: last.x, y: last.y };
  }
  return out;
}

/**
 * Corner-preserving bilateral smoothing: dampens mouse/tablet micro-tremor along
 * edges while reducing smoothing weight at sharp corners so polygon vertices stay crisp.
 */
function smoothCornerPreserving(pts: Pt[], closed: boolean, passes = 2): Pt[] {
  let curr = pts.map((p) => ({ x: p.x, y: p.y }));
  const n = curr.length;
  if (n < 5) return curr;

  for (let pass = 0; pass < passes; pass++) {
    const next: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) {
        next[i] = { ...curr[i] };
        continue;
      }
      const prev = curr[(i - 1 + n) % n];
      const self = curr[i];
      const nxt = curr[(i + 1) % n];
      const turn = radToDeg(turnAngleRad(prev, self, nxt));
      const alpha = turn > 40 ? 0.06 : turn > 22 ? 0.2 : 0.42;
      const avgX = 0.5 * (prev.x + nxt.x);
      const avgY = 0.5 * (prev.y + nxt.y);
      next[i] = {
        x: self.x * (1 - alpha) + avgX * alpha,
        y: self.y * (1 - alpha) + avgY * alpha,
      };
    }
    curr = next;
  }
  return curr;
}

/**
 * Uniformly resample a closed contour around its full perimeter (closing last -> first
 * smoothly without duplicating index 0).
 */
function resampleClosed(pts: Pt[], count: number): Pt[] {
  const n = pts.length;
  if (n < 3) return pts.map((p) => ({ ...p }));

  const closedPts = [...pts, pts[0]];
  const total = pathLength(closedPts);
  if (total < 1e-3) return pts.map((p) => ({ ...p }));

  const step = total / count;
  const out: Pt[] = [{ ...closedPts[0] }];
  let accum = 0;
  let prev = closedPts[0];

  for (let i = 1; i < closedPts.length && out.length < count; i++) {
    const curr = closedPts[i];
    let d = dist(prev, curr);
    while (accum + d >= step && out.length < count) {
      const remain = step - accum;
      const t = remain / Math.max(1e-6, d);
      const np = {
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
      };
      out.push(np);
      prev = np;
      d = dist(prev, curr);
      accum = 0;
    }
    accum += d;
    prev = curr;
  }
  while (out.length < count) {
    out.push({ ...pts[n - 1] });
  }
  return out;
}

/**
 * Detect closure and accurately trim accidental overshoot/overlap tails at the start/end
 * of a fast loop using exact segment-segment intersection first, then closest approach.
 */
function analyzeAndTrimLoop(
  pts: Pt[],
  diag: number
): { isClosed: boolean; closureRatio: number; gapDist: number; loopPts: Pt[] } {
  const n = pts.length;
  const totalLen = pathLength(pts);
  if (n < 6 || totalLen < diag * 1.75) {
    return { isClosed: false, closureRatio: 0, gapDist: Infinity, loopPts: pts };
  }

  // Build cumulative arc length for fast sub-path length checks
  const cumLen = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    cumLen[i] = cumLen[i - 1] + dist(pts[i - 1], pts[i]);
  }

  const endDist = dist(pts[0], pts[n - 1]);
  const startSearchMax = Math.max(2, Math.floor(n * 0.24));
  const endSearchMin = Math.min(n - 2, Math.floor(n * 0.66));

  // 1. Check for exact self-intersection between prefix and suffix (cleanly removes overshoot tails!)
  let bestCross: { i: number; j: number; pt: Pt; loopLen: number } | null = null;
  for (let i = 0; i < startSearchMax && i < n - 1; i++) {
    for (let j = Math.max(endSearchMin, i + 4); j < n - 1; j++) {
      const inter = segmentIntersection(pts[i], pts[i + 1], pts[j], pts[j + 1]);
      if (!inter) continue;
      const loopLen = cumLen[j] - cumLen[i + 1] + dist(inter, pts[i + 1]) + dist(pts[j], inter);
      // Keep the largest valid closed body (>= 58% of stroke & >= 1.65 * diag)
      if (loopLen >= Math.max(totalLen * 0.58, diag * 1.65)) {
        if (!bestCross || loopLen > bestCross.loopLen) {
          bestCross = { i, j, pt: inter, loopLen };
        }
      }
    }
  }

  if (bestCross) {
    const trimmed = [bestCross.pt, ...pts.slice(bestCross.i + 1, bestCross.j + 1)];
    return {
      isClosed: trimmed.length >= 6,
      closureRatio: 1,
      gapDist: 0,
      loopPts: trimmed,
    };
  }

  // 2. Otherwise search for closest non-crossing approach (handles parallel overlap tails)
  let bestGap = endDist;
  let bestStartIdx = 0;
  let bestEndIdx = n - 1;

  for (let i = 0; i < startSearchMax; i++) {
    for (let j = Math.max(endSearchMin, i + 5); j < n; j++) {
      const subLen = cumLen[j] - cumLen[i];
      if (subLen < Math.max(totalLen * 0.64, diag * 1.7)) continue;
      const d = dist(pts[i], pts[j]);
      if (d < bestGap) {
        bestGap = d;
        bestStartIdx = i;
        bestEndIdx = j;
      }
    }
  }

  // Only trim to inner indices if it meaningfully improves closure over the raw endpoints
  if (bestGap >= endDist * 0.88) {
    bestGap = endDist;
    bestStartIdx = 0;
    bestEndIdx = n - 1;
  }

  const maxAllowedGap = diag * 0.44;
  const isClosed = bestGap <= maxAllowedGap;
  const closureRatio = clamp(1 - bestGap / (diag * 0.52), 0, 1);

  if (!isClosed) {
    return { isClosed: false, closureRatio, gapDist: bestGap, loopPts: pts };
  }

  const trimmed = pts.slice(bestStartIdx, bestEndIdx + 1);
  return {
    isClosed: trimmed.length >= 6 && pathLength(trimmed) >= diag * 1.7,
    closureRatio,
    gapDist: bestGap,
    loopPts: trimmed,
  };
}

function rdpSimplify(pts: Pt[], epsilon: number): Pt[] {
  if (pts.length <= 2) return pts;
  let maxD = 0;
  let idx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i], first, last);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > epsilon) {
    const left = rdpSimplify(pts.slice(0, idx + 1), epsilon);
    const right = rdpSimplify(pts.slice(idx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

// ============================================================================
// Stage 2: Orthogonal Total Least-Squares Line Fitting & Line Intersections
// ============================================================================

interface FittedLine {
  cx: number;
  cy: number;
  dirX: number;
  dirY: number;
  start: Pt;
  end: Pt;
  rmsDist: number;
  maxDist: number;
  length: number;
}

/**
 * Fit an infinite line (orthogonal / PCA total least squares) to a set of points,
 * trimmed slightly at both ends so rounded corners or stylus deceleration don't skew
 * the fitted edge direction.
 */
function fitLineTLS(rawSegPts: Pt[], trimFraction = 0.12): FittedLine {
  let pts = rawSegPts;
  if (pts.length >= 7 && trimFraction > 0) {
    const trim = Math.max(1, Math.floor(pts.length * trimFraction));
    if (pts.length - trim * 2 >= 3) {
      pts = pts.slice(trim, pts.length - trim);
    }
  }

  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.x;
    my += p.y;
  }
  mx /= Math.max(1, pts.length);
  my /= Math.max(1, pts.length);

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let dirX = Math.cos(theta);
  let dirY = Math.sin(theta);

  const first = rawSegPts[0];
  const last = rawSegPts[rawSegPts.length - 1];
  if ((last.x - first.x) * dirX + (last.y - first.y) * dirY < 0) {
    dirX = -dirX;
    dirY = -dirY;
  }

  const nx = -dirY;
  const ny = dirX;

  let errSqSum = 0;
  let maxDist = 0;
  let minProj = Infinity;
  let maxProj = -Infinity;
  for (const p of rawSegPts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const perp = Math.abs(dx * nx + dy * ny);
    errSqSum += perp * perp;
    if (perp > maxDist) maxDist = perp;
    const proj = dx * dirX + dy * dirY;
    if (proj < minProj) minProj = proj;
    if (proj > maxProj) maxProj = proj;
  }

  const rmsDist = Math.sqrt(errSqSum / Math.max(1, rawSegPts.length));
  const start = { x: mx + dirX * minProj, y: my + dirY * minProj };
  const end = { x: mx + dirX * maxProj, y: my + dirY * maxProj };
  const length = Math.max(1, maxProj - minProj);

  return { cx: mx, cy: my, dirX, dirY, start, end, rmsDist, maxDist, length };
}

function intersectLines(a: FittedLine, b: FittedLine): Pt | null {
  const denom = a.dirX * b.dirY - a.dirY * b.dirX;
  if (Math.abs(denom) < 0.14) return null; // Nearly parallel (< ~8 deg)
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const t = (dx * b.dirY - dy * b.dirX) / denom;
  return {
    x: a.cx + t * a.dirX,
    y: a.cy + t * a.dirY,
  };
}

// ============================================================================
// Stage 3: Multi-Scale Curvature & Hybrid Optimal K-gon Fitting
// ============================================================================

function getSegmentPointsCyclic(loop: Pt[], startIdx: number, endIdx: number): Pt[] {
  const n = loop.length;
  const out: Pt[] = [];
  let i = startIdx;
  while (true) {
    out.push(loop[i]);
    if (i === endIdx) break;
    i = (i + 1) % n;
    if (out.length > n) break;
  }
  return out;
}

function cyclicIndexDist(a: number, b: number, n: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, n - d);
}

function computeCurvatureProfile(loop: Pt[]): {
  rawResponse: Float64Array;
  excessResponse: Float64Array;
} {
  const n = loop.length;
  const scales = [4, 7, 10];
  const weights = [0.22, 0.44, 0.34];
  const rawResponse = new Float64Array(n);
  const excessResponse = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    let weightedTurn = 0;
    let weightedExcess = 0;
    for (let s = 0; s < scales.length; s++) {
      const k = scales[s];
      const prev = loop[(i - k + n) % n];
      const curr = loop[i];
      const next = loop[(i + k) % n];
      const deg = radToDeg(turnAngleRad(prev, curr, next));
      const circleBaseDeg = (360 * k) / n;
      const excess = Math.max(0, deg - circleBaseDeg * 1.15);
      weightedTurn += deg * weights[s];
      weightedExcess += excess * weights[s];
    }
    rawResponse[i] = weightedTurn;
    excessResponse[i] = weightedExcess;
  }

  return { rawResponse, excessResponse };
}

function detectClosedCorners(
  loop: Pt[],
  diag: number,
  gapDist: number,
  rawResponse: Float64Array,
  excessResponse: Float64Array
): { corners: DetectedCorner[]; segments: FittedSegment[]; lines: FittedLine[] } {
  const n = loop.length;
  const minPeakSep = Math.max(7, Math.floor(n * 0.095));
  const candidates: Array<{ idx: number; score: number; turnDeg: number; excessDeg: number }> = [];

  for (let i = 0; i < n; i++) {
    const val = rawResponse[i];
    const exc = excessResponse[i];
    if (val < 30 || exc < 9) continue;

    let isLocalMax = true;
    for (let off = -3; off <= 3; off++) {
      if (off === 0) continue;
      if (rawResponse[(i + off + n) % n] > val) {
        isLocalMax = false;
        break;
      }
    }
    if (!isLocalMax) continue;

    candidates.push({
      idx: i,
      score: exc * 0.72 + val * 0.28,
      turnDeg: val,
      excessDeg: exc,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  const picked: typeof candidates = [];
  for (const cand of candidates) {
    const tooClose = picked.some((p) => cyclicIndexDist(cand.idx, p.idx, n) < minPeakSep);
    if (!tooClose) picked.push(cand);
    if (picked.length >= 8) break;
  }

  // Evaluate seam corner if stroke wasn't tightly closed
  if (gapDist > diag * 0.04) {
    const hasNearSeam = picked.some((p) => Math.min(p.idx, n - p.idx) < minPeakSep);
    if (!hasNearSeam) {
      const backPt = loop[n - 8];
      const seamPt = { x: (loop[0].x + loop[n - 1].x) * 0.5, y: (loop[0].y + loop[n - 1].y) * 0.5 };
      const fwdPt = loop[7];
      const seamTurn = radToDeg(turnAngleRad(backPt, seamPt, fwdPt));
      if (seamTurn >= 40) {
        picked.push({
          idx: 0,
          score: seamTurn,
          turnDeg: seamTurn,
          excessDeg: Math.max(0, seamTurn - 28),
        });
      }
    }
  }

  picked.sort((a, b) => a.idx - b.idx);
  let cornerIndices = picked.map((p) => p.idx);

  const buildFromIndices = (indices: number[]) => buildPolygonFromIndices(loop, indices, diag, rawResponse, excessResponse);

  // Prune spurious nearly-collinear bends
  let pruning = true;
  while (pruning && cornerIndices.length > 3) {
    pruning = false;
    const { lines } = buildFromIndices(cornerIndices);
    let dropIdx = -1;
    let smallestTurn = Infinity;

    for (let i = 0; i < cornerIndices.length; i++) {
      const prevLine = lines[(i - 1 + lines.length) % lines.length];
      const nextLine = lines[i];
      const turnDeg = lineParallelDiffDeg(prevLine.dirX, prevLine.dirY, nextLine.dirX, nextLine.dirY);
      const segLenRatio = Math.min(prevLine.length, nextLine.length) / Math.max(1, diag);
      if (turnDeg < 25 || (segLenRatio < 0.095 && cornerIndices.length > 4)) {
        if (turnDeg < smallestTurn) {
          smallestTurn = turnDeg;
          dropIdx = i;
        }
      }
    }

    if (dropIdx !== -1) {
      cornerIndices.splice(dropIdx, 1);
      pruning = true;
    }
  }

  const built = buildFromIndices(cornerIndices);
  return { corners: built.corners, segments: built.segments, lines: built.lines };
}

interface PolygonFit {
  k: number;
  indices: number[];
  verts: Pt[];
  lines: FittedLine[];
  segments: FittedSegment[];
  corners: DetectedCorner[];
  fitRmsNorm: number;
  maxErrNorm: number;
  meanStraightness: number;
  minSideRatio: number;
  isConvex: boolean;
}

function distanceToPolygonPerimeter(p: Pt, verts: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const d = pointToSegmentDist(p, a, b);
    if (d < best) best = d;
  }
  return best;
}

function polygonFitMetrics(loop: Pt[], verts: Pt[], diag: number): { rmsNorm: number; maxNorm: number } {
  let errSq = 0;
  let maxErr = 0;
  for (const p of loop) {
    const d = distanceToPolygonPerimeter(p, verts);
    errSq += d * d;
    if (d > maxErr) maxErr = d;
  }
  const safeDiag = Math.max(1, diag);
  return {
    rmsNorm: Math.sqrt(errSq / Math.max(1, loop.length)) / safeDiag,
    maxNorm: maxErr / safeDiag,
  };
}

function isPolygonConvex(verts: Pt[]): boolean {
  const m = verts.length;
  if (m < 3) return false;
  let sign = 0;
  for (let i = 0; i < m; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % m];
    const c = verts[(i + 2) % m];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-3) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return sign !== 0;
}

function buildPolygonFromIndices(
  loop: Pt[],
  indices: number[],
  diag: number,
  rawResponse: Float64Array,
  excessResponse: Float64Array
): PolygonFit {
  const m = indices.length;
  const lines: FittedLine[] = [];
  const segments: FittedSegment[] = [];
  if (m < 3) {
    return {
      k: m,
      indices,
      verts: [],
      lines: [],
      segments: [],
      corners: [],
      fitRmsNorm: 1,
      maxErrNorm: 1,
      meanStraightness: 0,
      minSideRatio: 0,
      isConvex: false,
    };
  }

  for (let i = 0; i < m; i++) {
    const a = indices[i];
    const b = indices[(i + 1) % m];
    const segPts = getSegmentPointsCyclic(loop, a, b);
    // Trim 14% at each end so rounded corners do not skew straight edge slopes
    const line = fitLineTLS(segPts, 0.14);
    const rmsNormLen = line.rmsDist / Math.max(1, line.length);
    const rmsNormDiag = line.rmsDist / Math.max(1, diag);
    const straightness = clamp(1 - rmsNormLen / 0.13, 0, 1);
    lines.push(line);
    segments.push({
      start: line.start,
      end: line.end,
      dirX: line.dirX,
      dirY: line.dirY,
      rmsNormLen,
      rmsNormDiag,
      straightness,
      length: line.length,
    });
  }

  const verts: Pt[] = [];
  for (let i = 0; i < m; i++) {
    const prevLine = lines[(i - 1 + m) % m];
    const currLine = lines[i];
    const inter = intersectLines(prevLine, currLine);
    const anchor = loop[indices[i]];
    if (inter && dist(inter, anchor) < diag * 0.42) {
      verts.push(inter);
    } else {
      verts.push({ x: anchor.x, y: anchor.y });
    }
  }

  let minSide = Infinity;
  for (let i = 0; i < m; i++) {
    const s = dist(verts[i], verts[(i + 1) % m]);
    if (s < minSide) minSide = s;
  }

  const corners: DetectedCorner[] = indices.map((idx, i) => {
    const prevLine = lines[(i - 1 + m) % m];
    const nextLine = lines[i];
    const dot = clamp(prevLine.dirX * nextLine.dirX + prevLine.dirY * nextLine.dirY, -1, 1);
    const turnDeg = radToDeg(Math.acos(dot));
    const interiorDeg = clamp(180 - turnDeg, 0, 180);
    const strength = clamp((excessResponse[idx] + Math.max(0, turnDeg - 28) * 0.55) / 58, 0, 1);
    return {
      x: verts[i].x,
      y: verts[i].y,
      index: idx,
      turnDeg,
      interiorDeg,
      strength,
    };
  });

  const { rmsNorm, maxNorm } = polygonFitMetrics(loop, verts, diag);
  const meanStraightness = segments.reduce((a, s) => a + s.straightness, 0) / m;

  return {
    k: m,
    indices,
    verts,
    lines,
    segments,
    corners,
    fitRmsNorm: rmsNorm,
    maxErrNorm: maxNorm,
    meanStraightness,
    minSideRatio: minSide / Math.max(1, diag),
    isConvex: isPolygonConvex(verts),
  };
}

/**
 * Greedy closed farthest-deviation K-vertex seed: starts from the sharpest corner (or
 * diameter pair) and iteratively inserts the contour point farthest from current polygon edges.
 * Immune to rounded corners and seam placement!
 */
function seedKGonByMaxDeviation(loop: Pt[], k: number, rawResponse: Float64Array): number[] {
  const n = loop.length;
  // Pick initial vertex with maximum curvature
  let first = 0;
  let bestResp = -1;
  for (let i = 0; i < n; i++) {
    if (rawResponse[i] > bestResp) {
      bestResp = rawResponse[i];
      first = i;
    }
  }

  // Pick second vertex farthest in Euclidean distance from first
  let second = (first + Math.floor(n / 2)) % n;
  let bestD = -1;
  for (let i = 0; i < n; i++) {
    const d = dist(loop[first], loop[i]);
    if (d > bestD) {
      bestD = d;
      second = i;
    }
  }

  const chosen = [first, second].sort((a, b) => a - b);
  const minSep = Math.max(5, Math.floor(n / (k * 2.5)));

  while (chosen.length < k) {
    let bestIdx = -1;
    let bestErr = -1;
    for (let s = 0; s < chosen.length; s++) {
      const aIdx = chosen[s];
      const bIdx = chosen[(s + 1) % chosen.length];
      const aPt = loop[aIdx];
      const bPt = loop[bIdx];
      let idx = (aIdx + 1) % n;
      while (idx !== bIdx) {
        if (
          cyclicIndexDist(idx, aIdx, n) >= minSep &&
          cyclicIndexDist(idx, bIdx, n) >= minSep
        ) {
          const d = pointToSegmentDist(loop[idx], aPt, bPt);
          if (d > bestErr) {
            bestErr = d;
            bestIdx = idx;
          }
        }
        idx = (idx + 1) % n;
      }
    }
    if (bestIdx === -1) break;
    chosen.push(bestIdx);
    chosen.sort((a, b) => a - b);
  }
  return chosen;
}

/**
 * Seed 4 corners for a quadrilateral using PCA principal-axis diagonal extremes (+u+v, +u-v, -u-v, -u+v).
 * Recovers all 4 corners of rectangles, squares, and diamonds even when 2 corners are strongly rounded!
 */
function seedQuadByPcaExtremes(loop: Pt[]): number[][] {
  const n = loop.length;
  let mx = 0;
  let my = 0;
  for (const p of loop) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of loop) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const baseAngle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const seeds: number[][] = [];

  // Try both PCA axes (axis-aligned / rotated rect) and +45° rotated axes (diamond / square)
  for (const offset of [0, Math.PI / 4]) {
    const ang = baseAngle + offset;
    const cos = Math.cos(-ang);
    const sin = Math.sin(-ang);
    // Normalize u, v by their extents so elongated rectangles weigh both axes equally
    let maxU = 1e-4;
    let maxV = 1e-4;
    const uv: Array<{ u: number; v: number }> = new Array(n);
    for (let i = 0; i < n; i++) {
      const dx = loop[i].x - mx;
      const dy = loop[i].y - my;
      const u = dx * cos - dy * sin;
      const v = dx * sin + dy * cos;
      uv[i] = { u, v };
      if (Math.abs(u) > maxU) maxU = Math.abs(u);
      if (Math.abs(v) > maxV) maxV = Math.abs(v);
    }

    const dirs: Array<[number, number]> = [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ];
    const idxs: number[] = [];
    for (const [du, dv] of dirs) {
      let bestI = 0;
      let bestScore = -Infinity;
      for (let i = 0; i < n; i++) {
        const sc = (uv[i].u / maxU) * du + (uv[i].v / maxV) * dv;
        if (sc > bestScore) {
          bestScore = sc;
          bestI = i;
        }
      }
      idxs.push(bestI);
    }
    const unique = Array.from(new Set(idxs)).sort((a, b) => a - b);
    if (unique.length === 4) {
      const ok = unique.every((idx, i) => cyclicIndexDist(idx, unique[(i + 1) % 4], n) >= 6);
      if (ok) seeds.push(unique);
    }
  }
  return seeds;
}

/**
 * Top-K curvature peaks seed with circular non-maximum suppression.
 */
function seedKGonByCurvaturePeaks(
  loop: Pt[],
  k: number,
  rawResponse: Float64Array,
  excessResponse: Float64Array
): number[] | null {
  const n = loop.length;
  const minSep = Math.max(6, Math.floor(n / (k * 2.1)));
  const scored = Array.from({ length: n }, (_, i) => ({
    idx: i,
    score: excessResponse[i] * 0.7 + rawResponse[i] * 0.3,
  })).sort((a, b) => b.score - a.score);

  const picked: number[] = [];
  for (const item of scored) {
    if (picked.every((p) => cyclicIndexDist(item.idx, p, n) >= minSep)) {
      picked.push(item.idx);
      if (picked.length === k) break;
    }
  }
  if (picked.length !== k) return null;
  picked.sort((a, b) => a - b);
  return picked;
}

/**
 * Refine a K-gon split by alternating TLS edge line fitting -> corner intersection ->
 * snapping split indices to the nearest loop points around each reconstructed corner.
 */
function refineKGon(
  loop: Pt[],
  seedIndices: number[],
  diag: number,
  rawResponse: Float64Array,
  excessResponse: Float64Array
): PolygonFit {
  const n = loop.length;
  const k = seedIndices.length;
  let indices = [...seedIndices].sort((a, b) => a - b);
  let best = buildPolygonFromIndices(loop, indices, diag, rawResponse, excessResponse);

  const minSep = Math.max(5, Math.floor(n / (k * 2.6)));
  for (let iter = 0; iter < 3; iter++) {
    const nextIndices: number[] = [];
    for (let i = 0; i < k; i++) {
      const targetVert = best.verts[i];
      const curIdx = indices[i];
      // Search within +-12 samples for the closest point on the contour to the reconstructed intersection
      let bestI = curIdx;
      let bestD = Infinity;
      for (let off = -12; off <= 12; off++) {
        const cand = (curIdx + off + n) % n;
        const d = dist(loop[cand], targetVert);
        if (d < bestD) {
          bestD = d;
          bestI = cand;
        }
      }
      nextIndices.push(bestI);
    }

    const unique = Array.from(new Set(nextIndices)).sort((a, b) => a - b);
    if (unique.length !== k) break;
    if (!unique.every((idx, i) => cyclicIndexDist(idx, unique[(i + 1) % k], n) >= minSep)) break;

    const candidate = buildPolygonFromIndices(loop, unique, diag, rawResponse, excessResponse);
    if (candidate.fitRmsNorm < best.fitRmsNorm - 1e-4) {
      best = candidate;
      indices = unique;
    } else {
      break;
    }
  }

  return best;
}

function fitOptimalKGon(
  loop: Pt[],
  k: number,
  diag: number,
  rawResponse: Float64Array,
  excessResponse: Float64Array,
  detectedCorners: DetectedCorner[]
): PolygonFit | null {
  const seeds: number[][] = [];

  if (detectedCorners.length === k) {
    seeds.push(detectedCorners.map((c) => c.index));
  }

  const devSeed = seedKGonByMaxDeviation(loop, k, rawResponse);
  if (devSeed.length === k) seeds.push(devSeed);

  const peakSeed = seedKGonByCurvaturePeaks(loop, k, rawResponse, excessResponse);
  if (peakSeed) seeds.push(peakSeed);

  if (k === 4) {
    seeds.push(...seedQuadByPcaExtremes(loop));
  }

  let best: PolygonFit | null = null;
  for (const seed of seeds) {
    const fit = refineKGon(loop, seed, diag, rawResponse, excessResponse);
    if (fit.verts.length !== k || fit.minSideRatio < 0.085) continue;
    if (!best || fit.fitRmsNorm < best.fitRmsNorm) {
      best = fit;
    }
  }

  return best;
}

// ============================================================================
// Stage 4: Moment-Initialized & Gauss-Newton Refined Ellipse / Circle Fitting
// ============================================================================

function analyzeEllipseFit(loop: Pt[], corners: DetectedCorner[], segments: FittedSegment[]) {
  const n = loop.length;
  let mx = 0;
  let my = 0;
  for (const p of loop) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of loop) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  sxx /= n;
  syy /= n;
  sxy /= n;

  // Principal axes and eigenvalues (for a uniform perimeter ellipse, lambda1 = rx^2 / 2, lambda2 = ry^2 / 2!)
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const trace = sxx + syy;
  const detTerm = Math.hypot(sxx - syy, 2 * sxy);
  const lam1 = Math.max(1, 0.5 * (trace + detTerm));
  const lam2 = Math.max(1, 0.5 * (trace - detTerm));

  let cx = mx;
  let cy = my;
  let rx = Math.max(2, Math.sqrt(2 * lam1));
  let ry = Math.max(2, Math.sqrt(2 * lam2));

  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const cosF = Math.cos(angle);
  const sinF = Math.sin(angle);

  // 6-iteration geometric center & semi-axes refinement (robust to slight hand bulges / flat spots)
  for (let iter = 0; iter < 6; iter++) {
    let shiftU = 0;
    let shiftV = 0;
    let sumRu = 0;
    let sumRv = 0;
    let wU = 0;
    let wV = 0;

    for (let i = 0; i < n; i++) {
      const dx = loop[i].x - cx;
      const dy = loop[i].y - cy;
      const u = dx * cos - dy * sin;
      const v = dx * sin + dy * cos;
      const nu = u / rx;
      const nv = v / ry;
      const r = Math.max(0.15, Math.hypot(nu, nv));
      const dr = r - 1;

      // Project signed radial residual back onto center & axis corrections
      shiftU += (dr * (nu / r)) * rx;
      shiftV += (dr * (nv / r)) * ry;

      const c2 = (nu * nu) / (r * r);
      const s2 = (nv * nv) / (r * r);
      sumRu += c2 * r;
      wU += c2;
      sumRv += s2 * r;
      wV += s2;
    }

    const du = (shiftU / n) * 0.85;
    const dv = (shiftV / n) * 0.85;
    cx += du * cosF - dv * sinF;
    cy += du * sinF + dv * cosF;

    if (wU > 1e-3) rx = Math.max(2, rx * clamp(sumRu / wU, 0.75, 1.35));
    if (wV > 1e-3) ry = Math.max(2, ry * clamp(sumRv / wV, 0.75, 1.35));
  }

  let errSq = 0;
  let maxError = 0;
  for (let i = 0; i < n; i++) {
    const dx = loop[i].x - cx;
    const dy = loop[i].y - cy;
    const u = (dx * cos - dy * sin) / rx;
    const v = (dx * sin + dy * cos) / ry;
    const e = Math.abs(Math.hypot(u, v) - 1);
    errSq += e * e;
    if (e > maxError) maxError = e;
  }
  const rmsError = Math.sqrt(errSq / n);

  // Measure curvature uniformity in affine-whitened unit-circle space across 2 chord scales
  // (smoother and much more tolerant to slow hand tremor while still catching polygon flat sides!)
  const normLoop: Pt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const dx = loop[i].x - cx;
    const dy = loop[i].y - cy;
    normLoop[i] = {
      x: (dx * cos - dy * sin) / rx,
      y: (dx * sin + dy * cos) / ry,
    };
  }

  const turns: number[] = [];
  let posCount = 0;
  let negCount = 0;
  let flatCount = 0;
  const k1 = 6;
  const k2 = 9;
  for (let i = 0; i < n; i++) {
    const st1 = radToDeg(signedTurnRad(normLoop[(i - k1 + n) % n], normLoop[i], normLoop[(i + k1) % n]));
    const st2 = radToDeg(signedTurnRad(normLoop[(i - k2 + n) % n], normLoop[i], normLoop[(i + k2) % n]));
    // Scale k2 turn down to k1 equivalent so both measure local turning rate consistently
    const avgTurn = 0.55 * Math.abs(st1) + 0.45 * (Math.abs(st2) * (k1 / k2));
    turns.push(avgTurn);
    if (st2 > 2.5) posCount++;
    else if (st2 < -2.5) negCount++;
    if (avgTurn < 8.2) flatCount++;
  }

  const sortedTurns = [...turns].sort((a, b) => a - b);
  const p25 = sortedTurns[Math.floor(n * 0.25)];
  const p50 = sortedTurns[Math.floor(n * 0.5)];
  const p92 = sortedTurns[Math.floor(n * 0.92)];
  const flatFraction = flatCount / n;
  const windingConsistency = Math.max(posCount, negCount) / Math.max(1, posCount + negCount);

  const spikiness = p92 / Math.max(2.5, p50);
  const flatnessPenalty = clamp((flatFraction - 0.18) / 0.36, 0, 1);
  const lowQuartileBoost = clamp(p25 / 12.5, 0, 1);
  const spikinessScore = clamp(1 - (spikiness - 2.0) / 2.4, 0, 1);

  const curvatureUniformity = clamp(
    0.34 * spikinessScore + 0.36 * (1 - flatnessPenalty) + 0.18 * lowQuartileBoost + 0.12 * windingConsistency,
    0,
    1
  );

  // Quantify strong corner + straight-side evidence
  const strongCorners = corners.filter((c) => c.turnDeg >= 50 && c.strength >= 0.4).length;
  const sharpApexCorners = corners.filter((c) => c.turnDeg >= 74 && c.strength >= 0.54).length;
  const straightSides = segments.filter((s) => s.straightness >= 0.65 && s.length > 0).length;

  let cornerTerm = 0;
  if (strongCorners >= 3) {
    cornerTerm = 0.55 + Math.min(0.32, (strongCorners - 2) * 0.14);
  } else if (straightSides >= 2) {
    cornerTerm = strongCorners * 0.15;
  } else if (sharpApexCorners > 0) {
    cornerTerm = sharpApexCorners * 0.13;
  }

  const cornerEvidence = clamp(
    cornerTerm + (straightSides >= 3 ? 0.34 : straightSides * 0.09) + flatnessPenalty * 0.26,
    0,
    1
  );

  return {
    cx,
    cy,
    rx,
    ry,
    angle,
    rmsError,
    maxError,
    curvatureUniformity,
    cornerEvidence,
    windingConsistency,
  };
}

// ============================================================================
// Stage 5: Specialized Scoring & Geometric Beautification
// ============================================================================

interface QuadAnalysis {
  fit: PolygonFit;
  quadVerts: Pt[];
  sideLengths: [number, number, number, number];
  interiorAngles: [number, number, number, number];
  parallelErrDeg: number;
  perpMeanErrDeg: number;
  perpMaxErrDeg: number;
  fitRmsNorm: number;
  aspectRatio: number;
  dominantAngleRad: number;
  isAxisAligned: boolean;
  isDiamondOriented: boolean;
  center: Pt;
  width: number;
  height: number;
  diamondSpanW: number;
  diamondSpanH: number;
  squareScore: number;
  rectangleScore: number;
  diamondScore: number;
}

function analyzeQuadrilateralFit(
  quadFit: PolygonFit | null,
  diag: number,
  closureRatio: number,
  config: ShapeRecognitionConfig
): QuadAnalysis | null {
  if (!quadFit || quadFit.verts.length !== 4 || !quadFit.isConvex) return null;
  const quadVerts = quadFit.verts;
  const segments = quadFit.segments;

  const sideLengths: [number, number, number, number] = [
    dist(quadVerts[0], quadVerts[1]),
    dist(quadVerts[1], quadVerts[2]),
    dist(quadVerts[2], quadVerts[3]),
    dist(quadVerts[3], quadVerts[0]),
  ];

  const minSide = Math.min(...sideLengths);
  const maxSide = Math.max(...sideLengths);
  if (minSide < diag * 0.1) return null;

  const interiorAngles: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const prev = quadVerts[(i + 3) % 4];
    const curr = quadVerts[i];
    const next = quadVerts[(i + 1) % 4];
    const turn = radToDeg(turnAngleRad(prev, curr, next));
    interiorAngles[i] = clamp(180 - turn, 0, 180);
  }

  const edgeDir = (i: number) => {
    const a = quadVerts[i];
    const b = quadVerts[(i + 1) % 4];
    const len = Math.max(1e-5, dist(a, b));
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  const d0 = edgeDir(0);
  const d1 = edgeDir(1);
  const d2 = edgeDir(2);
  const d3 = edgeDir(3);

  const par02 = lineParallelDiffDeg(d0.x, d0.y, d2.x, d2.y);
  const par13 = lineParallelDiffDeg(d1.x, d1.y, d3.x, d3.y);
  const parallelErrDeg = (par02 + par13) * 0.5;

  const perpErrors = [
    linePerpErrorDeg(d3.x, d3.y, d0.x, d0.y),
    linePerpErrorDeg(d0.x, d0.y, d1.x, d1.y),
    linePerpErrorDeg(d1.x, d1.y, d2.x, d2.y),
    linePerpErrorDeg(d2.x, d2.y, d3.x, d3.y),
  ];
  const perpMeanErrDeg = perpErrors.reduce((a, b) => a + b, 0) / 4;
  const perpMaxErrDeg = Math.max(...perpErrors);

  const sortedStraight = segments.map((s) => s.straightness).sort((a, b) => a - b);
  const meanStraight = sortedStraight.reduce((a, b) => a + b, 0) / 4;
  const bestThreeStraight = (sortedStraight[1] + sortedStraight[2] + sortedStraight[3]) / 3;
  const effectiveStraightness = bestThreeStraight * 0.65 + meanStraight * 0.35;

  const fitRmsNorm = quadFit.fitRmsNorm;
  const fitScore = clamp(1 - fitRmsNorm / 0.08, 0, 1);

  const tol = Math.max(10, config.angleToleranceDeg);
  const parallelScore = clamp(1 - parallelErrDeg / (tol * 1.45), 0, 1);
  const rightAngleScore =
    0.65 * clamp(1 - perpMeanErrDeg / (tol * 1.3), 0, 1) +
    0.35 * clamp(1 - perpMaxErrDeg / (tol * 1.75), 0, 1);

  // 4-fold circular mean orientation
  const edgeAngles = [
    Math.atan2(d0.y, d0.x),
    Math.atan2(d1.y, d1.x),
    Math.atan2(d2.y, d2.x),
    Math.atan2(d3.y, d3.x),
  ];
  let sumCos4 = 0;
  let sumSin4 = 0;
  for (const ang of edgeAngles) {
    sumCos4 += Math.cos(4 * ang);
    sumSin4 += Math.sin(4 * ang);
  }
  const avgAxisOffsetDeg = radToDeg(Math.atan2(sumSin4, sumCos4) / 4); // [-45°, +45°]
  const isAxisAligned = Math.abs(avgAxisOffsetDeg) <= 15;
  const isDiamondOriented = Math.abs(Math.abs(avgAxisOffsetDeg) - 45) <= 15;

  const edgeAngle0 = Math.atan2(d0.y, d0.x);
  const isEdge0Horizontal = Math.abs(Math.cos(edgeAngle0)) >= Math.abs(Math.sin(edgeAngle0));
  const wAvg = isEdge0Horizontal
    ? (sideLengths[0] + sideLengths[2]) * 0.5
    : (sideLengths[1] + sideLengths[3]) * 0.5;
  const hAvg = isEdge0Horizontal
    ? (sideLengths[1] + sideLengths[3]) * 0.5
    : (sideLengths[0] + sideLengths[2]) * 0.5;

  const aspectRatio = Math.min(wAvg, hAvg) / Math.max(1, Math.max(wAvg, hAvg));
  const oppositeLenRatio =
    0.5 * (Math.min(sideLengths[0], sideLengths[2]) / Math.max(1, Math.max(sideLengths[0], sideLengths[2]))) +
    0.5 * (Math.min(sideLengths[1], sideLengths[3]) / Math.max(1, Math.max(sideLengths[1], sideLengths[3])));

  const center = {
    x: (quadVerts[0].x + quadVerts[1].x + quadVerts[2].x + quadVerts[3].x) / 4,
    y: (quadVerts[0].y + quadVerts[1].y + quadVerts[2].y + quadVerts[3].y) / 4,
  };

  // Vertex-to-vertex diagonals for clean symmetric diamond reconstruction
  const xs = quadVerts.map((v) => v.x);
  const ys = quadVerts.map((v) => v.y);
  const diamondSpanW = Math.max(4, Math.max(...xs) - Math.min(...xs));
  const diamondSpanH = Math.max(4, Math.max(...ys) - Math.min(...ys));

  const rectQuality =
    0.25 * rightAngleScore +
    0.20 * parallelScore +
    0.22 * effectiveStraightness +
    0.19 * fitScore +
    0.07 * oppositeLenRatio +
    0.07 * closureRatio;

  // Square wins cleanly whenever aspectRatio >= 0.82
  const squareAspectFactor = clamp((aspectRatio - 0.74) / 0.14, 0, 1);
  const squareScore =
    !isDiamondOriented && rightAngleScore >= 0.34 && parallelScore >= 0.34
      ? clamp(rectQuality * (0.68 + 0.35 * squareAspectFactor), 0, 1)
      : 0;

  const rectDistinctFactor = aspectRatio < 0.82 ? 1.02 : 0.93;
  const rectangleScore =
    !isDiamondOriented && rightAngleScore >= 0.34 && parallelScore >= 0.34
      ? clamp(rectQuality * rectDistinctFactor, 0, 1)
      : 0;

  let diamondScore = 0;
  if (isDiamondOriented) {
    const sideUniformity = minSide / Math.max(1, maxSide);
    diamondScore = clamp(
      0.28 * parallelScore +
        0.24 * effectiveStraightness +
        0.24 * fitScore +
        0.16 * sideUniformity +
        0.08 * closureRatio,
      0,
      1
    );
  }

  const dominantAngleRad = isAxisAligned ? 0 : (avgAxisOffsetDeg * Math.PI) / 180;

  return {
    fit: quadFit,
    quadVerts,
    sideLengths,
    interiorAngles,
    parallelErrDeg,
    perpMeanErrDeg,
    perpMaxErrDeg,
    fitRmsNorm,
    aspectRatio,
    dominantAngleRad,
    isAxisAligned,
    isDiamondOriented,
    center,
    width: wAvg,
    height: hAvg,
    diamondSpanW,
    diamondSpanH,
    squareScore,
    rectangleScore,
    diamondScore,
  };
}

/**
 * Gently beautify a triangle: snap nearly-horizontal/vertical bases, equilateral symmetry,
 * isosceles apex centering, or right-angle squaring while staying faithful to drawn position.
 */
function beautifyTriangleVerts(verts: Pt[]): Pt[] {
  const pts = verts.map((v) => ({ ...v }));
  const s0 = dist(pts[0], pts[1]);
  const s1 = dist(pts[1], pts[2]);
  const s2 = dist(pts[2], pts[0]);
  const meanS = (s0 + s1 + s2) / 3;

  // Check for near-equilateral triangle
  const maxSideDev = Math.max(Math.abs(s0 - meanS), Math.abs(s1 - meanS), Math.abs(s2 - meanS)) / Math.max(1, meanS);
  if (maxSideDev <= 0.13) {
    const cx = (pts[0].x + pts[1].x + pts[2].x) / 3;
    const cy = (pts[0].y + pts[1].y + pts[2].y) / 3;
    const r = (dist({ x: cx, y: cy }, pts[0]) + dist({ x: cx, y: cy }, pts[1]) + dist({ x: cx, y: cy }, pts[2])) / 3;
    // Find vertex closest to vertical axis (pointing up or down) and snap its angle if within 12°
    let topIdx = 0;
    let bestDelta = Infinity;
    let targetAngle = -Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(pts[i].y - cy, pts[i].x - cx);
      for (const cardinal of [-Math.PI / 2, Math.PI / 2, 0, Math.PI, -Math.PI]) {
        const d = Math.abs(Math.atan2(Math.sin(a - cardinal), Math.cos(a - cardinal)));
        if (d < bestDelta) {
          bestDelta = d;
          topIdx = i;
          targetAngle = cardinal;
        }
      }
    }
    const baseAngle = bestDelta <= 0.22 ? targetAngle : Math.atan2(pts[topIdx].y - cy, pts[topIdx].x - cx);
    const winding = signedPolygonArea(pts) >= 0 ? 1 : -1;
    return [0, 1, 2].map((k) => {
      const a = baseAngle + winding * k * ((Math.PI * 2) / 3);
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    });
  }

  // Otherwise check if any edge is nearly horizontal or vertical (<= 7.5°) and level it
  const out = pts.map((v) => ({ ...v }));
  for (let i = 0; i < 3; i++) {
    const a = out[i];
    const b = out[(i + 1) % 3];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const snapped = snapAngleToCardinals(ang, 0.13);
    if (snapped !== ang && (Math.abs(Math.sin(snapped)) < 0.01 || Math.abs(Math.cos(snapped)) < 0.01)) {
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const halfLen = dist(a, b) * 0.5;
      out[i] = { x: mx - Math.cos(snapped) * halfLen, y: my - Math.sin(snapped) * halfLen };
      out[(i + 1) % 3] = { x: mx + Math.cos(snapped) * halfLen, y: my + Math.sin(snapped) * halfLen };

      // Check right angle at either endpoint of this leveled base, or isosceles apex
      const oppIdx = (i + 2) % 3;
      const opp = out[oppIdx];
      const legA = dist(out[i], opp);
      const legB = dist(out[(i + 1) % 3], opp);
      const angA = radToDeg(turnAngleRad(out[(i + 1) % 3], out[i], opp));
      const angB = radToDeg(turnAngleRad(out[i], out[(i + 1) % 3], opp));
      if (Math.abs(180 - angA - 90) <= 8) {
        // Right angle at out[i]
        const nx = -Math.sin(snapped);
        const ny = Math.cos(snapped);
        const proj = (opp.x - out[i].x) * nx + (opp.y - out[i].y) * ny;
        out[oppIdx] = { x: out[i].x + nx * proj, y: out[i].y + ny * proj };
      } else if (Math.abs(180 - angB - 90) <= 8) {
        // Right angle at out[i+1]
        const nx = -Math.sin(snapped);
        const ny = Math.cos(snapped);
        const proj = (opp.x - out[(i + 1) % 3].x) * nx + (opp.y - out[(i + 1) % 3].y) * ny;
        out[oppIdx] = { x: out[(i + 1) % 3].x + nx * proj, y: out[(i + 1) % 3].y + ny * proj };
      } else if (Math.abs(legA - legB) / Math.max(1, Math.max(legA, legB)) <= 0.12) {
        // Symmetric isosceles apex centered over leveled base midpoint
        const nx = -Math.sin(snapped);
        const ny = Math.cos(snapped);
        const proj = (opp.x - mx) * nx + (opp.y - my) * ny;
        out[oppIdx] = { x: mx + nx * proj, y: my + ny * proj };
      }
      break;
    }
  }
  return out;
}

/**
 * If a 5-gon or 6-gon is near-regular, snap it into a clean regular polygon at its fitted
 * center, radius, and orientation; otherwise return its fitted TLS intersection vertices.
 */
function beautifyRegularPolygonVerts(verts: Pt[]): Pt[] {
  const m = verts.length;
  if (m < 5) return verts;

  let cx = 0;
  let cy = 0;
  for (const v of verts) {
    cx += v.x;
    cy += v.y;
  }
  cx /= m;
  cy /= m;

  const radii = verts.map((v) => dist({ x: cx, y: cy }, v));
  const meanR = radii.reduce((a, b) => a + b, 0) / m;
  const maxRDev = Math.max(...radii.map((r) => Math.abs(r - meanR))) / Math.max(1, meanR);

  const sides = verts.map((v, i) => dist(v, verts[(i + 1) % m]));
  const meanS = sides.reduce((a, b) => a + b, 0) / m;
  const maxSDev = Math.max(...sides.map((s) => Math.abs(s - meanS))) / Math.max(1, meanS);

  if (maxRDev <= 0.2 && maxSDev <= 0.24) {
    // Average circular phase of vertices relative to regular spacing
    const winding = signedPolygonArea(verts) >= 0 ? 1 : -1;
    let sumCos = 0;
    let sumSin = 0;
    for (let i = 0; i < m; i++) {
      const a = Math.atan2(verts[i].y - cy, verts[i].x - cx) - winding * i * ((Math.PI * 2) / m);
      sumCos += Math.cos(a);
      sumSin += Math.sin(a);
    }
    let startAngle = Math.atan2(sumSin, sumCos);
    // Snap vertex or flat-top orientation within 10° of upright (-PI/2)
    const step = Math.PI / m;
    const rel = startAngle + Math.PI / 2;
    const snappedRel = Math.round(rel / step) * step;
    if (Math.abs(rel - snappedRel) <= 0.17) {
      startAngle = snappedRel - Math.PI / 2;
    }

    return Array.from({ length: m }, (_, i) => {
      const a = startAngle + winding * i * ((Math.PI * 2) / m);
      return { x: cx + Math.cos(a) * meanR, y: cy + Math.sin(a) * meanR };
    });
  }

  return verts;
}

function analyzeTriangleFit(
  triFit: PolygonFit | null,
  diag: number,
  closureRatio: number
): { fit: PolygonFit; verts: Pt[]; score: number } | null {
  if (!triFit || triFit.verts.length !== 3 || !triFit.isConvex) return null;
  if (triFit.minSideRatio < 0.14) return null;

  // Reject ultra-flat sliver triangles (collapsed lines/loops)
  const minInterior = Math.min(...triFit.corners.map((c) => c.interiorDeg));
  if (minInterior < 16) return null;

  const fitScore = clamp(1 - triFit.fitRmsNorm / 0.08, 0, 1);
  const avgCornerStr = triFit.corners.reduce((a, c) => a + c.strength, 0) / 3;
  const sortedStraight = triFit.segments.map((s) => s.straightness).sort((a, b) => a - b);
  const effectiveStraight = (sortedStraight[1] + sortedStraight[2]) * 0.35 + triFit.meanStraightness * 0.3;

  const score = clamp(
    0.36 * fitScore + 0.30 * effectiveStraight + 0.22 * avgCornerStr + 0.12 * closureRatio,
    0,
    1
  );
  return { fit: triFit, verts: beautifyTriangleVerts(triFit.verts), score };
}

function analyzeHigherPolygonFit(
  polyFit: PolygonFit | null,
  quadRms: number,
  triRms: number,
  ellipseRms: number,
  closureRatio: number
): { fit: PolygonFit; verts: Pt[]; score: number } | null {
  if (!polyFit || !polyFit.isConvex || polyFit.k < 5 || polyFit.k > 6) return null;
  if (polyFit.minSideRatio < 0.11) return null;

  // Parsimony guard: a 5-gon or 6-gon must meaningfully beat simpler 3/4-gons AND beat an ellipse
  const bestSimplerRms = Math.min(quadRms, triRms);
  const improvesOverSimpler = polyFit.fitRmsNorm < bestSimplerRms * 0.76;
  const beatsEllipse = polyFit.fitRmsNorm < ellipseRms * 0.85;
  if (!improvesOverSimpler) return null;

  const strongSides = polyFit.segments.filter((s) => s.straightness >= 0.68).length;
  if (strongSides < polyFit.k - 1) return null;

  const fitScore = clamp(1 - polyFit.fitRmsNorm / 0.062, 0, 1);
  const avgCornerStr = polyFit.corners.reduce((a, c) => a + c.strength, 0) / polyFit.k;
  const ellipseBonus = beatsEllipse ? 1.0 : 0.82;

  const score = clamp(
    ellipseBonus *
      (0.36 * fitScore + 0.32 * polyFit.meanStraightness + 0.22 * avgCornerStr + 0.10 * closureRatio),
    0,
    1
  );
  return {
    fit: polyFit,
    verts: beautifyRegularPolygonVerts(polyFit.verts),
    score,
  };
}

// ============================================================================
// Stage 6: Open-Stroke Line & Single-Stroke Arrow Detection
// ============================================================================

function detectOpenLineOrArrow(
  deduped: Pt[],
  diag: number,
  baseShape: Omit<ShapeObject, 'shapeType' | 'x' | 'y' | 'width' | 'height'>,
  config: ShapeRecognitionConfig,
  scores: Record<CandidateShapeClass, number>,
  baseDebug: ShapeClassificationDebug
): ShapeRecognitionResult | null {
  const totalLen = pathLength(deduped);
  const start = deduped[0];
  const end = deduped[deduped.length - 1];
  const endDist = dist(start, end);

  // 1. Straight Line using trimmed TLS fit (ignores tiny pen-pause hooks at start/end!)
  const trimFrac = deduped.length >= 14 ? 0.05 : 0;
  const lineFit = fitLineTLS(deduped, trimFrac);
  const straightRatio = totalLen / Math.max(1, endDist);

  if (
    endDist > diag * 0.72 &&
    straightRatio < 1.15 &&
    lineFit.rmsDist < Math.max(4.5, lineFit.length * 0.042) &&
    lineFit.maxDist < Math.max(11, diag * 0.088)
  ) {
    const rmsScore = clamp(1 - lineFit.rmsDist / Math.max(6, lineFit.length * 0.055), 0, 1);
    const devScore = clamp(1 - lineFit.maxDist / Math.max(13, diag * 0.105), 0, 1);
    const ratioScore = clamp(1 - (straightRatio - 1) / 0.18, 0, 1);
    const lineScore = clamp(0.45 * rmsScore + 0.3 * devScore + 0.25 * ratioScore, 0, 1);

    scores.line = lineScore;
    baseDebug.selectedShape = 'line';
    baseDebug.confidence = lineScore;

    if (lineScore >= config.confidenceThreshold) {
      const p1 = lineFit.start;
      let p2 = lineFit.end;
      const rawAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const snappedAngle = snapAngleToCardinals(rawAngle, 0.115);
      if (snappedAngle !== rawAngle) {
        const len = dist(p1, p2);
        p2 = {
          x: p1.x + Math.cos(snappedAngle) * len,
          y: p1.y + Math.sin(snappedAngle) * len,
        };
      }

      const finalLen = Math.max(1, dist(p1, p2));
      baseDebug.accepted = true;
      baseDebug.fittedSegments = [
        {
          start: p1,
          end: p2,
          dirX: (p2.x - p1.x) / finalLen,
          dirY: (p2.y - p1.y) / finalLen,
          rmsNormLen: lineFit.rmsDist / Math.max(1, lineFit.length),
          rmsNormDiag: lineFit.rmsDist / diag,
          straightness: lineScore,
          length: finalLen,
        },
      ];
      return {
        shape: {
          ...baseShape,
          shapeType: 'line',
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: Math.max(2, Math.abs(p2.x - p1.x)),
          height: Math.max(2, Math.abs(p2.y - p1.y)),
          points: [p1, p2],
        },
        debug: baseDebug,
      };
    }
  }

  // 2. Single-Stroke Arrow (supports both single-barb hook and double-barb continuous arrows)
  const simplifiedOpen = rdpSimplify(deduped, Math.max(5.5, diag * 0.044));
  if (endDist > diag * 0.32 && simplifiedOpen.length >= 3 && simplifiedOpen.length <= 7) {
    // Locate tip index on the raw deduped stroke (point farthest from start before the final turnback)
    let tipIdxRaw = 0;
    let maxFromStart = 0;
    const minTailIdx = Math.floor(deduped.length * 0.45);
    const maxTailIdx = deduped.length - 2;
    for (let i = minTailIdx; i <= maxTailIdx; i++) {
      const d = dist(start, deduped[i]);
      if (d > maxFromStart) {
        maxFromStart = d;
        tipIdxRaw = i;
      }
    }

    if (tipIdxRaw >= 4 && tipIdxRaw < deduped.length - 2) {
      const shaftPts = deduped.slice(0, tipIdxRaw + 1);
      const headPts = deduped.slice(tipIdxRaw);
      const tip = deduped[tipIdxRaw];
      const shaftLen = dist(start, tip);
      const shaftPathLen = pathLength(shaftPts);
      const shaftLine = fitLineTLS(shaftPts, 0.06);

      // Verify shaft is genuinely straight
      const shaftIsStraight =
        shaftLen > diag * 0.54 &&
        shaftPathLen / Math.max(1, shaftLen) < 1.15 &&
        shaftLine.rmsDist < Math.max(6, shaftLen * 0.055);

      if (shaftIsStraight) {
        // Verify arrowhead stays near tip and folds sharply backward
        const simplifiedHead = rdpSimplify(headPts, Math.max(4, diag * 0.035));
        if (simplifiedHead.length >= 2 && simplifiedHead.length <= 5) {
          const barb1End = simplifiedHead[1];
          const barb1Len = dist(tip, barb1End);
          const maxHeadSpan = Math.max(...headPts.map((p) => dist(tip, p)));
          const turnDeg = radToDeg(turnAngleRad(start, tip, barb1End));

          if (
            barb1Len > diag * 0.075 &&
            maxHeadSpan < shaftLen * 0.52 &&
            turnDeg >= 106 &&
            turnDeg <= 172
          ) {
            const shaftStraightScore = clamp(1 - shaftLine.rmsDist / Math.max(8, shaftLen * 0.07), 0, 1);
            const arrowScore = clamp(
              0.72 + 0.16 * shaftStraightScore + Math.min(0.12, (turnDeg - 106) / 140),
              0,
              1
            );
            scores.arrow = arrowScore;
            baseDebug.selectedShape = 'arrow';
            baseDebug.confidence = arrowScore;

            if (arrowScore >= config.confidenceThreshold) {
              const p1 = shaftLine.start;
              let p2 = tip;
              const rawAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
              const snappedAngle = snapAngleToCardinals(rawAngle, 0.115);
              if (snappedAngle !== rawAngle) {
                const len = dist(p1, p2);
                p2 = {
                  x: p1.x + Math.cos(snappedAngle) * len,
                  y: p1.y + Math.sin(snappedAngle) * len,
                };
              }
              baseDebug.accepted = true;
              return {
                shape: {
                  ...baseShape,
                  shapeType: 'arrow',
                  x: Math.min(p1.x, p2.x),
                  y: Math.min(p1.y, p2.y),
                  width: Math.max(2, Math.abs(p2.x - p1.x)),
                  height: Math.max(2, Math.abs(p2.y - p1.y)),
                  points: [p1, p2],
                },
                debug: baseDebug,
              };
            }
          }
        }
      }
    }
  }

  return null;
}

// ============================================================================
// Main Classifier Entry Points
// ============================================================================

function shapeFamily(
  cls: CandidateShapeClass
): 'rect' | 'ellipse' | 'triangle' | 'diamond' | 'polygon' | 'line' | 'arrow' {
  if (cls === 'square' || cls === 'rectangle') return 'rect';
  if (cls === 'circle' || cls === 'ellipse') return 'ellipse';
  return cls;
}

export function analyzeStrokeShape(
  stroke: StrokeObject,
  userConfig?: Partial<ShapeRecognitionConfig>
): ShapeRecognitionResult {
  const config: ShapeRecognitionConfig = {
    ...DEFAULT_SHAPE_RECOGNITION_CONFIG,
    ...(userConfig || {}),
  };

  const scores = emptyScores();
  const baseDebug: ShapeClassificationDebug = {
    strokeId: stroke.id,
    isClosed: false,
    closureRatio: 0,
    detectedCorners: [],
    fittedSegments: [],
    scores,
    selectedShape: null,
    confidence: 0,
    accepted: false,
  };

  const rawPts: StrokePoint[] = stroke.points;
  if (rawPts.length < 5) {
    baseDebug.rejectionReason = 'Too few points';
    return { shape: null, debug: baseDebug };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of rawPts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const diag = Math.hypot(bboxW, bboxH);
  if (diag < 22) {
    baseDebug.rejectionReason = 'Stroke too small';
    return { shape: null, debug: baseDebug };
  }

  const baseShape = {
    id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    strokeColor: stroke.color,
    strokeWidth: Math.max(1.5, stroke.size),
    strokeStyle: stroke.strokeStyle && stroke.strokeStyle !== 'solid' ? stroke.strokeStyle : undefined,
    strokeTool: stroke.tool === 'pencil' ? ('pencil' as const) : undefined,
    textured: stroke.tool === 'pencil' ? stroke.textured : undefined,
    fillColor: 'transparent',
    opacity: stroke.opacity,
    rotation: 0,
    zIndex: stroke.zIndex,
    originalStroke: stroke,
  };

  const deduped = deduplicatePoints(rawPts, Math.max(1.1, diag * 0.0045));

  // --------------------------------------------------------------------------
  // 1. Open-stroke Line & Arrow Detection
  // --------------------------------------------------------------------------
  const openRes = detectOpenLineOrArrow(deduped, diag, baseShape, config, scores, baseDebug);
  if (openRes) return openRes;

  // --------------------------------------------------------------------------
  // 2. Closed-Shape Pipeline: Exact Trim -> Corner-Preserving Smooth -> Closed Resample
  // --------------------------------------------------------------------------
  const loopInfo = analyzeAndTrimLoop(deduped, diag);
  baseDebug.isClosed = loopInfo.isClosed;
  baseDebug.closureRatio = loopInfo.closureRatio;

  if (!loopInfo.isClosed) {
    baseDebug.rejectionReason = 'Stroke is not closed';
    return { shape: null, debug: baseDebug };
  }

  const smoothed = smoothCornerPreserving(loopInfo.loopPts, false, 2);
  const loop = resampleClosed(smoothed, 96);

  // Reject figure-8s or collapsed scribbles with tiny enclosed area
  const enclosedArea = Math.abs(signedPolygonArea(loop));
  const bboxArea = Math.max(1, bboxW * bboxH);
  if (enclosedArea / bboxArea < 0.16) {
    baseDebug.rejectionReason = 'Self-crossing or collapsed loop';
    return { shape: null, debug: baseDebug };
  }

  // --------------------------------------------------------------------------
  // 3. Multi-Scale Curvature & Multi-Hypothesis Optimal K-gon Fitting (K = 3..6)
  // --------------------------------------------------------------------------
  const { rawResponse, excessResponse } = computeCurvatureProfile(loop);
  const { corners, segments } = detectClosedCorners(
    loop,
    diag,
    loopInfo.gapDist,
    rawResponse,
    excessResponse
  );
  baseDebug.detectedCorners = corners;
  baseDebug.fittedSegments = segments;

  const triFit = fitOptimalKGon(loop, 3, diag, rawResponse, excessResponse, corners);
  const quadFit = fitOptimalKGon(loop, 4, diag, rawResponse, excessResponse, corners);
  const pentFit = fitOptimalKGon(loop, 5, diag, rawResponse, excessResponse, corners);
  const hexFit = fitOptimalKGon(loop, 6, diag, rawResponse, excessResponse, corners);

  // --------------------------------------------------------------------------
  // 4. Separate Geometric Scoring for Every Candidate Class
  // --------------------------------------------------------------------------

  // 4a. Ellipse & Circle
  const ellipse = analyzeEllipseFit(loop, corners, segments);
  baseDebug.ellipseFit = {
    cx: ellipse.cx,
    cy: ellipse.cy,
    rx: ellipse.rx,
    ry: ellipse.ry,
    angle: ellipse.angle,
    rmsError: ellipse.rmsError,
    maxError: ellipse.maxError,
    curvatureUniformity: ellipse.curvatureUniformity,
    cornerEvidence: ellipse.cornerEvidence,
  };

  // Reject strongly non-monotonic winding (figure-8 / curly scribble)
  if (ellipse.windingConsistency < 0.72) {
    baseDebug.rejectionReason = 'Inconsistent contour winding';
    return { shape: null, debug: baseDebug };
  }

  // 4b. Quadrilateral (Square / Rectangle / Diamond)
  const quad = analyzeQuadrilateralFit(quadFit, diag, loopInfo.closureRatio, config);
  if (quad) {
    baseDebug.reconstructedQuad = quad.quadVerts;
    scores.square = quad.squareScore;
    scores.rectangle = quad.rectangleScore;
    scores.diamond = quad.diamondScore;
  }

  // 4c. Triangle
  const tri = analyzeTriangleFit(triFit, diag, loopInfo.closureRatio);
  if (tri) {
    scores.triangle = tri.score;
  }

  // 4d. Pentagon / Hexagon (must genuinely beat simpler 3/4-gons and ellipse!)
  const triRms = triFit ? triFit.fitRmsNorm : 1;
  const quadRms = quadFit ? quadFit.fitRmsNorm : 1;
  const ellipseWorldRms = ellipse.rmsError * ((ellipse.rx + ellipse.ry) * 0.5 / Math.max(1, diag));

  const pent = analyzeHigherPolygonFit(pentFit, quadRms, triRms, ellipseWorldRms, loopInfo.closureRatio);
  const hex = analyzeHigherPolygonFit(hexFit, quadRms, triRms, ellipseWorldRms, loopInfo.closureRatio);
  const bestPoly =
    pent && hex ? (pent.score >= hex.score ? pent : hex) : pent || hex;
  if (bestPoly) {
    scores.polygon = bestPoly.score;
  }

  // 4e. Circle & Ellipse scoring with direct head-to-head RMS comparison against polygons!
  const ellipseFitQuality = clamp(1 - ellipse.rmsError / 0.19, 0, 1);
  const ellipseMaxErrQuality = clamp(1 - ellipse.maxError / 0.4, 0, 1);

  const bestQuadScore = quad ? Math.max(quad.squareScore, quad.rectangleScore, quad.diamondScore) : 0;
  const bestTriScore = tri ? tri.score : 0;
  const bestHigherPolyScore = bestPoly ? bestPoly.score : 0;
  const bestHigherPolyRms = bestPoly ? bestPoly.fit.fitRmsNorm : 1;
  const bestPolyRms = Math.min(triRms, quadRms, bestHigherPolyScore >= 0.68 ? bestHigherPolyRms : 1);

  // If a clean polygon (3/4/5/6-gon) fits noticeably tighter than the ellipse, penalize ellipse decisively;
  // conversely if the ellipse fits much tighter than every valid polygon, trust the ellipse even if slow
  // hand tremor created minor local curvature bumps!
  let polyVsEllipseFactor = 1;
  if (bestQuadScore >= 0.62 && quadRms < ellipseWorldRms * 0.92) {
    polyVsEllipseFactor = 0.25;
  } else if (bestTriScore >= 0.65 && triRms < ellipseWorldRms * 0.92) {
    polyVsEllipseFactor = 0.28;
  } else if (bestHigherPolyScore >= 0.72 && bestHigherPolyRms < ellipseWorldRms * 0.8) {
    polyVsEllipseFactor = 0.45;
  } else if (ellipseWorldRms < bestPolyRms * 0.72 && ellipse.rmsError < 0.13) {
    // Clearly smooth circular/elliptical contour — suppress noisy corner penalty
    polyVsEllipseFactor = 1.05;
  } else {
    polyVsEllipseFactor = clamp(1 - ellipse.cornerEvidence * 0.72, 0.24, 1);
  }

  const rawEllipseBase = clamp(
    (0.48 * ellipseFitQuality +
      0.16 * ellipseMaxErrQuality +
      0.26 * ellipse.curvatureUniformity +
      0.10 * loopInfo.closureRatio) *
      polyVsEllipseFactor,
    0,
    1
  );

  const ellAspect = Math.min(ellipse.rx, ellipse.ry) / Math.max(1, Math.max(ellipse.rx, ellipse.ry));
  // Natural circle tolerance: hand-drawn circles with aspect >= 0.80 snap cleanly to circle
  const circleAspectFactor = clamp((ellAspect - 0.72) / 0.12, 0, 1);
  scores.circle = clamp(rawEllipseBase * (0.66 + 0.37 * circleAspectFactor), 0, 1);
  scores.ellipse = clamp(rawEllipseBase * (ellAspect < 0.80 ? 1.02 : 0.91), 0, 1);

  // --------------------------------------------------------------------------
  // 5. Select Strongest Geometric Evidence with Confidence & Ambiguity Guards
  // --------------------------------------------------------------------------
  const ranked = (Object.entries(scores) as Array<[CandidateShapeClass, number]>)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1]);

  if (ranked.length === 0) {
    baseDebug.rejectionReason = 'No geometric candidate matched';
    return { shape: null, debug: baseDebug };
  }

  const [bestClass, bestScore] = ranked[0];
  const bestFamily = shapeFamily(bestClass);

  const rivalEntry = ranked.find(([cls]) => shapeFamily(cls) !== bestFamily);
  const rivalScore = rivalEntry ? rivalEntry[1] : 0;

  baseDebug.selectedShape = bestClass;
  baseDebug.confidence = bestScore;

  // Populate debug corners/segments from the winning polygon fit when applicable
  if ((bestClass === 'square' || bestClass === 'rectangle' || bestClass === 'diamond') && quad) {
    baseDebug.detectedCorners = quad.fit.corners;
    baseDebug.fittedSegments = quad.fit.segments;
  } else if (bestClass === 'triangle' && tri) {
    baseDebug.detectedCorners = tri.fit.corners;
    baseDebug.fittedSegments = tri.fit.segments;
  } else if (bestClass === 'polygon' && bestPoly) {
    baseDebug.detectedCorners = bestPoly.fit.corners;
    baseDebug.fittedSegments = bestPoly.fit.segments;
  }

  if (bestScore < config.confidenceThreshold) {
    baseDebug.accepted = false;
    baseDebug.rejectionReason = `Confidence ${(bestScore * 100).toFixed(0)}% below threshold ${(
      config.confidenceThreshold * 100
    ).toFixed(0)}%`;
    return { shape: null, debug: baseDebug };
  }

  if (rivalEntry && bestScore - rivalScore < config.ambiguityMargin) {
    // Allow rect <-> polygon (5/6-gon already passed strict 24% RMS parsimony gate over 4-gon),
    // while keeping strict ambiguity guards between polygon/rect and circle/ellipse!
    const isPolyVsQuad =
      (bestFamily === 'rect' && rivalEntry[0] === 'polygon') ||
      (bestClass === 'polygon' && (shapeFamily(rivalEntry[0]) === 'rect' || rivalEntry[0] === 'diamond'));
    if (!isPolyVsQuad) {
      baseDebug.accepted = false;
      baseDebug.rejectionReason = `Ambiguous between ${bestClass} (${(bestScore * 100).toFixed(
        0
      )}%) and ${rivalEntry[0]} (${(rivalScore * 100).toFixed(0)}%)`;
      return { shape: null, debug: baseDebug };
    }
  }

  // --------------------------------------------------------------------------
  // 6. Construct Clean Final ShapeObject
  // --------------------------------------------------------------------------
  baseDebug.accepted = true;

  if ((bestClass === 'square' || bestClass === 'rectangle') && quad) {
    const isSq = bestClass === 'square';
    const side = (quad.width + quad.height) * 0.5;
    const finalW = isSq ? side : quad.width;
    const finalH = isSq ? side : quad.height;
    return {
      shape: {
        ...baseShape,
        shapeType: isSq ? 'square' : 'rectangle',
        x: quad.center.x - finalW / 2,
        y: quad.center.y - finalH / 2,
        width: finalW,
        height: finalH,
        rotation: quad.dominantAngleRad,
      },
      debug: baseDebug,
    };
  }

  if (bestClass === 'diamond' && quad) {
    return {
      shape: {
        ...baseShape,
        shapeType: 'diamond',
        x: quad.center.x - quad.diamondSpanW / 2,
        y: quad.center.y - quad.diamondSpanH / 2,
        width: quad.diamondSpanW,
        height: quad.diamondSpanH,
        rotation: 0,
      },
      debug: baseDebug,
    };
  }

  if (bestClass === 'circle') {
    const r = (ellipse.rx + ellipse.ry) * 0.5;
    return {
      shape: {
        ...baseShape,
        shapeType: 'circle',
        x: ellipse.cx - r,
        y: ellipse.cy - r,
        width: r * 2,
        height: r * 2,
        rotation: 0,
      },
      debug: baseDebug,
    };
  }

  if (bestClass === 'ellipse') {
    let rot = ellipse.angle;
    let rx = ellipse.rx;
    let ry = ellipse.ry;
    // Snap near-horizontal or near-vertical ellipses to crisp axis alignment using fitted radii
    if (Math.abs(rot) < 0.17) {
      rot = 0;
    } else if (Math.abs(Math.abs(rot) - Math.PI / 2) < 0.17) {
      rot = 0;
      const tmp = rx;
      rx = ry;
      ry = tmp;
    }
    return {
      shape: {
        ...baseShape,
        shapeType: 'ellipse',
        x: ellipse.cx - rx,
        y: ellipse.cy - ry,
        width: rx * 2,
        height: ry * 2,
        rotation: rot,
      },
      debug: baseDebug,
    };
  }

  if (bestClass === 'triangle' && tri) {
    const xs = tri.verts.map((v) => v.x);
    const ys = tri.verts.map((v) => v.y);
    return {
      shape: {
        ...baseShape,
        shapeType: 'polygon',
        sides: 3,
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(4, Math.max(...xs) - Math.min(...xs)),
        height: Math.max(4, Math.max(...ys) - Math.min(...ys)),
        points: tri.verts,
      },
      debug: baseDebug,
    };
  }

  if (bestClass === 'polygon' && bestPoly) {
    const xs = bestPoly.verts.map((v) => v.x);
    const ys = bestPoly.verts.map((v) => v.y);
    return {
      shape: {
        ...baseShape,
        shapeType: 'polygon',
        sides: bestPoly.verts.length,
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(4, Math.max(...xs) - Math.min(...xs)),
        height: Math.max(4, Math.max(...ys) - Math.min(...ys)),
        points: bestPoly.verts,
      },
      debug: baseDebug,
    };
  }

  baseDebug.accepted = false;
  baseDebug.rejectionReason = 'Shape geometry construction failed';
  return { shape: null, debug: baseDebug };
}

/** Convenience wrapper returning only the accepted ShapeObject (or null if uncertain). */
export function recognizeStrokeShape(
  stroke: StrokeObject,
  config?: Partial<ShapeRecognitionConfig>
): ShapeObject | null {
  return analyzeStrokeShape(stroke, config).shape;
}
