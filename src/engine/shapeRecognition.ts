import type { ShapeObject, ShapeType, StrokeObject, StrokePoint } from '../types';

export interface Pt {
  x: number;
  y: number;
}

export interface ShapeRecognitionConfig {
  /** Maximum angle deviation from 90° / 0° parallelism in degrees (default 20°). */
  angleToleranceDeg: number;
  /** Minimum confidence in [0, 1] required to convert a stroke (default 0.68). */
  confidenceThreshold: number;
  /** Minimum margin between competing distinct shape families to avoid ambiguous conversions (default 0.07). */
  ambiguityMargin: number;
}

export const DEFAULT_SHAPE_RECOGNITION_CONFIG: ShapeRecognitionConfig = {
  angleToleranceDeg: 20,
  confidenceThreshold: 0.68,
  ambiguityMargin: 0.07,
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

function pathLength(pts: Pt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += dist(pts[i - 1], pts[i]);
  }
  return total;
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

// ============================================================================
// Stage 1: Stroke Preprocessing, Noise Reduction, Overshoot Trimming & Resampling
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
  if (dist(last, out[out.length - 1]) >= minSpacing * 0.4 || out.length === 1) {
    out.push({ x: last.x, y: last.y });
  } else {
    out[out.length - 1] = { x: last.x, y: last.y };
  }
  return out;
}

/**
 * Corner-preserving bilateral smoothing: dampens graphic-tablet micro-tremor along
 * straight/curved edges while reducing smoothing weight at sharp corners so square
 * vertices stay crisp.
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
      // Preserve sharp corners (>32° local turn gets minimal smoothing)
      const alpha = turn > 42 ? 0.08 : turn > 24 ? 0.22 : 0.42;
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

function resampleOpen(pts: Pt[], count: number): Pt[] {
  const total = pathLength(pts);
  if (total < 1e-3 || pts.length < 2) return pts.map((p) => ({ ...p }));
  const step = total / (count - 1);
  const out: Pt[] = [{ ...pts[0] }];
  let accum = 0;
  let prev = pts[0];

  for (let i = 1; i < pts.length; i++) {
    const curr = pts[i];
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
    out.push({ ...pts[pts.length - 1] });
  }
  return out;
}

/**
 * Detect closure and trim accidental overshoot tails at the end of a fast tablet loop.
 */
function analyzeAndTrimLoop(
  pts: Pt[],
  diag: number
): { isClosed: boolean; closureRatio: number; gapDist: number; loopPts: Pt[] } {
  const totalLen = pathLength(pts);
  if (pts.length < 6 || totalLen < diag * 1.85) {
    return { isClosed: false, closureRatio: 0, gapDist: Infinity, loopPts: pts };
  }

  const endDist = dist(pts[0], pts[pts.length - 1]);
  let bestGap = endDist;
  let bestStartIdx = 0;
  let bestEndIdx = pts.length - 1;

  // Check if the final 28% of points re-approach the initial 18% (overshoot / overlap)
  const startSearchMax = Math.max(1, Math.floor(pts.length * 0.16));
  const endSearchMin = Math.floor(pts.length * 0.72);
  for (let i = 0; i < startSearchMax; i++) {
    for (let j = endSearchMin; j < pts.length; j++) {
      const d = dist(pts[i], pts[j]);
      if (d < bestGap * 0.85 && d < diag * 0.18) {
        bestGap = d;
        bestStartIdx = i;
        bestEndIdx = j;
      }
    }
  }

  const maxAllowedGap = diag * 0.42;
  const isClosed = bestGap <= maxAllowedGap;
  const closureRatio = clamp(1 - bestGap / (diag * 0.5), 0, 1);

  if (!isClosed) {
    return { isClosed: false, closureRatio, gapDist: bestGap, loopPts: pts };
  }

  const trimmed = pts.slice(bestStartIdx, bestEndIdx + 1);
  return {
    isClosed: trimmed.length >= 6 && pathLength(trimmed) >= diag * 1.75,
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
  length: number;
}

/**
 * Fit an infinite line (orthogonal / PCA total least squares) to a set of points,
 * trimmed slightly at both ends so rounded corners or stylus deceleration don't skew
 * the fitted edge direction.
 */
function fitLineTLS(rawSegPts: Pt[], trimFraction = 0.1): FittedLine {
  let pts = rawSegPts;
  if (pts.length >= 8 && trimFraction > 0) {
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
  mx /= pts.length;
  my /= pts.length;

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

  // Principal eigenvector of covariance matrix
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let dirX = Math.cos(theta);
  let dirY = Math.sin(theta);

  // Align direction consistently from raw start -> raw end
  const first = rawSegPts[0];
  const last = rawSegPts[rawSegPts.length - 1];
  if ((last.x - first.x) * dirX + (last.y - first.y) * dirY < 0) {
    dirX = -dirX;
    dirY = -dirY;
  }

  const nx = -dirY;
  const ny = dirX;

  let errSqSum = 0;
  let minProj = Infinity;
  let maxProj = -Infinity;
  for (const p of rawSegPts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const perp = dx * nx + dy * ny;
    errSqSum += perp * perp;
    const proj = dx * dirX + dy * dirY;
    if (proj < minProj) minProj = proj;
    if (proj > maxProj) maxProj = proj;
  }

  const rmsDist = Math.sqrt(errSqSum / Math.max(1, rawSegPts.length));
  const start = { x: mx + dirX * minProj, y: my + dirY * minProj };
  const end = { x: mx + dirX * maxProj, y: my + dirY * maxProj };
  const length = Math.max(1, maxProj - minProj);

  return { cx: mx, cy: my, dirX, dirY, start, end, rmsDist, length };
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
// Stage 3: Multi-Scale Wrap-Around Direction-Change Corner Detection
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

/**
 * Multi-scale direction-change corner detector operating on a uniformly resampled
 * closed contour. Handles:
 * - Sharp corners AND rounded rectangle corners (via wider chord scales k=6, 9, 12)
 * - Seam / almost-closed gap corners (wraps smoothly around index 0)
 * - Tablet tremor & slightly curved/wobbly sides (filters false mid-side bumps by
 *   requiring real excess curvature above a smooth circle + adjacent line verification)
 */
function detectClosedCorners(
  loop: Pt[],
  diag: number,
  gapDist: number
): { corners: DetectedCorner[]; segments: FittedSegment[]; lines: FittedLine[] } {
  const n = loop.length;
  const scales = [4, 7, 10];
  const rawResponse = new Float64Array(n);
  const excessResponse = new Float64Array(n);
  const turnAtMidScale = new Float64Array(n);

  // Expected turning angle of a smooth circle sampled at n points for window k
  for (let i = 0; i < n; i++) {
    let weightedTurn = 0;
    let weightedExcess = 0;
    const weights = [0.22, 0.42, 0.36];

    for (let s = 0; s < scales.length; s++) {
      const k = scales[s];
      const prev = loop[(i - k + n) % n];
      const curr = loop[i];
      const next = loop[(i + k) % n];
      const deg = radToDeg(turnAngleRad(prev, curr, next));
      const circleBaseDeg = (360 * k) / n;
      // Only turns noticeably sharper than a uniform circle contribute to corner excess
      const excess = Math.max(0, deg - circleBaseDeg * 1.18);
      weightedTurn += deg * weights[s];
      weightedExcess += excess * weights[s];
      if (s === 1) turnAtMidScale[i] = deg;
    }

    rawResponse[i] = weightedTurn;
    excessResponse[i] = weightedExcess;
  }

  // Non-maximum suppression with circular wrap-around
  const minPeakSep = Math.max(7, Math.floor(n * 0.1));
  const candidates: Array<{ idx: number; score: number; turnDeg: number; excessDeg: number }> = [];

  for (let i = 0; i < n; i++) {
    const val = rawResponse[i];
    const exc = excessResponse[i];
    if (val < 33 || exc < 11) continue;

    // Must be local maximum within +-3 samples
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
      score: exc * 0.7 + val * 0.3,
      turnDeg: val,
      excessDeg: exc,
    });
  }

  // Sort strongest first and apply circular non-max suppression
  candidates.sort((a, b) => b.score - a.score);
  const picked: typeof candidates = [];
  for (const cand of candidates) {
    const tooClose = picked.some((p) => {
      const dIdx = Math.min(Math.abs(cand.idx - p.idx), n - Math.abs(cand.idx - p.idx));
      return dIdx < minPeakSep;
    });
    if (!tooClose) picked.push(cand);
    if (picked.length >= 8) break;
  }

  // For almost-closed strokes (visible gap between end and start), ensure the seam itself
  // is evaluated if the first and last leg meet at a real corner near index 0!
  if (gapDist > diag * 0.045) {
    const hasNearSeam = picked.some((p) => Math.min(p.idx, n - p.idx) < minPeakSep);
    if (!hasNearSeam) {
      const backPt = loop[n - 8];
      const seamPt = { x: (loop[0].x + loop[n - 1].x) * 0.5, y: (loop[0].y + loop[n - 1].y) * 0.5 };
      const fwdPt = loop[7];
      const seamTurn = radToDeg(turnAngleRad(backPt, seamPt, fwdPt));
      if (seamTurn >= 42) {
        picked.push({
          idx: 0,
          score: seamTurn,
          turnDeg: seamTurn,
          excessDeg: Math.max(0, seamTurn - 30),
        });
      }
    }
  }

  picked.sort((a, b) => a.idx - b.idx);

  // Refine & prune spurious mid-side bends using actual fitted lines!
  let cornerIndices = picked.map((p) => p.idx);
  const buildSegmentsAndLines = (indices: number[]) => {
    const lines: FittedLine[] = [];
    const segments: FittedSegment[] = [];
    if (indices.length < 3) return { lines, segments };
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i];
      const b = indices[(i + 1) % indices.length];
      const segPts = getSegmentPointsCyclic(loop, a, b);
      const line = fitLineTLS(segPts, 0.12);
      const rmsNormLen = line.rmsDist / Math.max(1, line.length);
      const rmsNormDiag = line.rmsDist / Math.max(1, diag);
      const straightness = clamp(1 - rmsNormLen / 0.14, 0, 1);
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
    return { lines, segments };
  };

  // Iteratively drop weak/nearly-collinear corners (e.g. a gentle bow or wobble in the middle of a square's side!)
  let pruning = true;
  while (pruning && cornerIndices.length > 3) {
    pruning = false;
    const { lines } = buildSegmentsAndLines(cornerIndices);
    let dropIdx = -1;
    let smallestTurn = Infinity;

    for (let i = 0; i < cornerIndices.length; i++) {
      const prevLine = lines[(i - 1 + lines.length) % lines.length];
      const nextLine = lines[i];
      const turnDeg = lineParallelDiffDeg(prevLine.dirX, prevLine.dirY, nextLine.dirX, nextLine.dirY);
      const segLenRatio = Math.min(prevLine.length, nextLine.length) / Math.max(1, diag);

      // Drop corner if adjacent fitted sides are nearly collinear (< 26°) or tiny artifact edge
      if (turnDeg < 26 || (segLenRatio < 0.1 && cornerIndices.length > 4)) {
        if (turnDeg < smallestTurn) {
          smallestTurn = turnDeg;
          dropIdx = i;
        }
      }
    }

    // If we have 5 corners and one is noticeably weaker (< 44° turn) while the other 4 are strong right-ish corners,
    // test whether dropping it improves/preserves clean 4-sided structure (handles bowed side!)
    if (dropIdx === -1 && cornerIndices.length === 5) {
      const turns = cornerIndices.map((_, i) => {
        const prevLine = lines[(i - 1 + lines.length) % lines.length];
        const nextLine = lines[i];
        return lineParallelDiffDeg(prevLine.dirX, prevLine.dirY, nextLine.dirX, nextLine.dirY);
      });
      const minTurn = Math.min(...turns);
      const minPos = turns.indexOf(minTurn);
      const others = turns.filter((_, idx) => idx !== minPos);
      const othersAvg = others.reduce((a, b) => a + b, 0) / others.length;
      if (minTurn < 46 && othersAvg > 65) {
        dropIdx = minPos;
      }
    }

    if (dropIdx !== -1) {
      cornerIndices.splice(dropIdx, 1);
      pruning = true;
    }
  }

  const { lines, segments } = buildSegmentsAndLines(cornerIndices);

  const corners: DetectedCorner[] = cornerIndices.map((idx, i) => {
    let turnDeg = rawResponse[idx];
    if (lines.length >= 3) {
      const prevLine = lines[(i - 1 + lines.length) % lines.length];
      const nextLine = lines[i];
      // Signed orientation-aware exterior turn between consecutive fitted lines
      const dot = clamp(prevLine.dirX * nextLine.dirX + prevLine.dirY * nextLine.dirY, -1, 1);
      turnDeg = radToDeg(Math.acos(dot));
    }
    const interiorDeg = clamp(180 - turnDeg, 0, 180);
    const strength = clamp((excessResponse[idx] + Math.max(0, turnDeg - 30) * 0.5) / 60, 0, 1);
    return {
      x: loop[idx].x,
      y: loop[idx].y,
      index: idx,
      turnDeg,
      interiorDeg,
      strength,
    };
  });

  return { corners, segments, lines };
}

// ============================================================================
// Stage 4: Ellipse Fitting & Smooth Curvature Analysis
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

  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of loop) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const u = dx * cos - dy * sin;
    const v = dx * sin + dy * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  let rx = Math.max(2, (maxU - minU) / 2);
  let ry = Math.max(2, (maxV - minV) / 2);
  const cu = (minU + maxU) / 2;
  const cv = (minV + maxV) / 2;
  const cosF = Math.cos(angle);
  const sinF = Math.sin(angle);
  const cx = mx + cu * cosF - cv * sinF;
  const cy = my + cu * sinF + cv * cosF;

  // Refine semi-axes scale so radial residual mean is zero (prevents outlier distortion)
  let sumRad = 0;
  const normRads: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const dx = loop[i].x - cx;
    const dy = loop[i].y - cy;
    const u = (dx * cos - dy * sin) / rx;
    const v = (dx * sin + dy * cos) / ry;
    const r = Math.hypot(u, v);
    normRads[i] = r;
    sumRad += r;
  }
  const meanRad = sumRad / n;
  if (meanRad > 0.5 && meanRad < 1.5) {
    rx *= meanRad;
    ry *= meanRad;
  }

  let errSq = 0;
  let maxError = 0;
  for (let i = 0; i < n; i++) {
    const e = Math.abs(normRads[i] / Math.max(1e-4, meanRad) - 1);
    errSq += e * e;
    if (e > maxError) maxError = e;
  }
  const rmsError = Math.sqrt(errSq / n);

  // Measure curvature uniformity in ellipse-normalized space:
  // Affine whitening maps ANY true ellipse (even 2.5:1 elongated) onto a unit circle with constant curvature,
  // whereas a square/rectangle (even with rounded corners!) STILL has 4 long flat zones + 4 sharp corner spikes!
  const normLoop: Pt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const dx = loop[i].x - cx;
    const dy = loop[i].y - cy;
    normLoop[i] = {
      x: (dx * cos - dy * sin) / rx,
      y: (dx * sin + dy * cos) / ry,
    };
  }

  const k = 6;
  const turns: number[] = [];
  let posCount = 0;
  let negCount = 0;
  let flatCount = 0;
  for (let i = 0; i < n; i++) {
    const a = normLoop[(i - k + n) % n];
    const b = normLoop[i];
    const c = normLoop[(i + k) % n];
    const st = radToDeg(signedTurnRad(a, b, c));
    const absT = Math.abs(st);
    turns.push(absT);
    if (st > 2) posCount++;
    else if (st < -2) negCount++;
    if (absT < 9) flatCount++;
  }

  const sortedTurns = [...turns].sort((a, b) => a - b);
  const p25 = sortedTurns[Math.floor(n * 0.25)];
  const p50 = sortedTurns[Math.floor(n * 0.5)];
  const p92 = sortedTurns[Math.floor(n * 0.92)];
  const flatFraction = flatCount / n; // High (> 0.35) on rectangles/squares/triangles; near 0 on circles & ellipses!
  const windingConsistency = Math.max(posCount, negCount) / Math.max(1, posCount + negCount);

  // Spikiness ratio in whitened space: on a circle/ellipse p92/p50 is ~1.1-1.8; on a rounded square/rect > 3.2!
  const spikiness = p92 / Math.max(2, p50);
  const flatnessPenalty = clamp((flatFraction - 0.16) / 0.36, 0, 1);
  const lowQuartileBoost = clamp(p25 / 13, 0, 1);
  const spikinessScore = clamp(1 - (spikiness - 1.85) / 2.4, 0, 1);

  const curvatureUniformity = clamp(
    0.35 * spikinessScore + 0.35 * (1 - flatnessPenalty) + 0.2 * lowQuartileBoost + 0.1 * windingConsistency,
    0,
    1
  );

  // Quantify strong corner + straight-side evidence that disqualifies ellipse classification.
  // Note: An elongated ellipse naturally has 2 gentle curvature maxima at its major-axis apices
  // (with 0 straight sides). True polygons have >= 3 corners or genuinely straight line segments.
  const strongCorners = corners.filter((c) => c.turnDeg >= 48 && c.strength >= 0.38).length;
  const sharpApexCorners = corners.filter((c) => c.turnDeg >= 72 && c.strength >= 0.52).length;
  const straightSides = segments.filter((s) => s.straightness >= 0.62 && s.length > 0).length;

  let cornerTerm = 0;
  if (strongCorners >= 3) {
    cornerTerm = 0.58 + Math.min(0.32, (strongCorners - 2) * 0.15);
  } else if (straightSides >= 2) {
    cornerTerm = strongCorners * 0.16;
  } else if (sharpApexCorners > 0) {
    // Pointed/cusped corners even without 3 corners
    cornerTerm = sharpApexCorners * 0.14;
  }

  const cornerEvidence = clamp(
    cornerTerm + (straightSides >= 3 ? 0.35 : straightSides * 0.10) + flatnessPenalty * 0.28,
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
  };
}

// ============================================================================
// Stage 5: Polygon / Quadrilateral Reconstruction & Multi-Class Scoring
// ============================================================================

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

function polygonFitRms(loop: Pt[], verts: Pt[], diag: number): number {
  let errSq = 0;
  for (const p of loop) {
    const d = distanceToPolygonPerimeter(p, verts);
    errSq += d * d;
  }
  return Math.sqrt(errSq / Math.max(1, loop.length)) / Math.max(1, diag);
}

interface QuadAnalysis {
  quadVerts: Pt[];
  sideLengths: [number, number, number, number];
  interiorAngles: [number, number, number, number];
  parallelErrDeg: number;
  perpMeanErrDeg: number;
  perpMaxErrDeg: number;
  fitRmsNorm: number;
  aspectRatio: number; // min/max in (0, 1]
  dominantAngleRad: number; // snapped or true orientation of top/bottom edges
  isAxisAligned: boolean;
  isDiamondOriented: boolean;
  center: Pt;
  width: number;
  height: number;
  squareScore: number;
  rectangleScore: number;
  diamondScore: number;
}

function analyzeQuadrilateral(
  loop: Pt[],
  corners: DetectedCorner[],
  segments: FittedSegment[],
  lines: FittedLine[],
  diag: number,
  closureRatio: number,
  config: ShapeRecognitionConfig
): QuadAnalysis | null {
  if (corners.length !== 4 || lines.length !== 4) return null;

  // Reconstruct clean quadrilateral by intersecting adjacent fitted lines
  const quadVerts: Pt[] = [];
  for (let i = 0; i < 4; i++) {
    const prevLine = lines[(i + 3) % 4];
    const currLine = lines[i];
    const inter = intersectLines(prevLine, currLine);
    // Reject wild intersections far outside bounding area (fallback to corner)
    if (inter && dist(inter, corners[i]) < diag * 0.45) {
      quadVerts.push(inter);
    } else {
      quadVerts.push({ x: corners[i].x, y: corners[i].y });
    }
  }

  const sideLengths: [number, number, number, number] = [
    dist(quadVerts[0], quadVerts[1]),
    dist(quadVerts[1], quadVerts[2]),
    dist(quadVerts[2], quadVerts[3]),
    dist(quadVerts[3], quadVerts[0]),
  ];

  // Reject degenerate tiny side
  const minSide = Math.min(...sideLengths);
  const maxSide = Math.max(...sideLengths);
  if (minSide < diag * 0.1) return null;

  // Interior angles of the reconstructed quad
  const interiorAngles: [number, number, number, number] = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const prev = quadVerts[(i + 3) % 4];
    const curr = quadVerts[i];
    const next = quadVerts[(i + 1) % 4];
    const turn = radToDeg(turnAngleRad(prev, curr, next));
    interiorAngles[i] = clamp(180 - turn, 0, 180);
  }

  // Opposite-side parallelism errors from reconstructed edges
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

  // Adjacent-side perpendicularity (right-angle) errors
  const perpErrors = [
    linePerpErrorDeg(d3.x, d3.y, d0.x, d0.y),
    linePerpErrorDeg(d0.x, d0.y, d1.x, d1.y),
    linePerpErrorDeg(d1.x, d1.y, d2.x, d2.y),
    linePerpErrorDeg(d2.x, d2.y, d3.x, d3.y),
  ];
  const perpMeanErrDeg = perpErrors.reduce((a, b) => a + b, 0) / 4;
  const perpMaxErrDeg = Math.max(...perpErrors);

  // Straightness across sides: reward strong median straightness so 1 curved/wobbly edge
  // among 3 crisp straight edges is straightened instead of turning into an ellipse!
  const sortedStraight = segments.map((s) => s.straightness).sort((a, b) => a - b);
  const meanStraight = sortedStraight.reduce((a, b) => a + b, 0) / 4;
  const bestThreeStraight = (sortedStraight[1] + sortedStraight[2] + sortedStraight[3]) / 3;
  const effectiveStraightness = bestThreeStraight * 0.65 + meanStraight * 0.35;

  const fitRmsNorm = polygonFitRms(loop, quadVerts, diag);
  const fitScore = clamp(1 - fitRmsNorm / 0.085, 0, 1);

  const tol = Math.max(8, config.angleToleranceDeg);
  const parallelScore = clamp(1 - parallelErrDeg / (tol * 1.45), 0, 1);
  // Tolerant to slightly uneven hand-drawn corners while enforcing real rectangular geometry
  const rightAngleScore =
    0.65 * clamp(1 - perpMeanErrDeg / (tol * 1.3), 0, 1) +
    0.35 * clamp(1 - perpMaxErrDeg / (tol * 1.75), 0, 1);

  // Determine orientation relative to horizontal/vertical axes using 4-fold circular mean
  // (avoids +45° and -45° edges cancelling to 0° on a diamond!)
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
  const avgAxisOffsetDeg = radToDeg(Math.atan2(sumSin4, sumCos4) / 4); // in [-45°, +45°]
  const isAxisAligned = Math.abs(avgAxisOffsetDeg) <= 18;
  const isDiamondOriented = Math.abs(Math.abs(avgAxisOffsetDeg) - 45) <= 16;

  // Compute width & height along quad's principal axes
  let edgeAngle0 = Math.atan2(d0.y, d0.x);
  // Ensure dominant edge aligns closest to horizontal when axis-aligned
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

  // Weighted base rectangular quality score
  const rectQuality =
    0.26 * rightAngleScore +
    0.20 * parallelScore +
    0.22 * effectiveStraightness +
    0.16 * fitScore +
    0.08 * oppositeLenRatio +
    0.08 * closureRatio;

  // Separate Square vs Rectangle vs Diamond scores
  // Square: equal width & height (aspectRatio >= 0.80 gets full square eligibility)
  const squareAspectFactor = clamp((aspectRatio - 0.72) / 0.16, 0, 1);
  const squareScore =
    !isDiamondOriented && rightAngleScore >= 0.35 && parallelScore >= 0.35
      ? clamp(rectQuality * (0.68 + 0.35 * squareAspectFactor), 0, 1)
      : 0;

  // Rectangle: four right angles; beats square whenever aspectRatio < 0.84
  const rectDistinctFactor = aspectRatio < 0.84 ? 1.02 : 0.94;
  const rectangleScore =
    !isDiamondOriented && rightAngleScore >= 0.35 && parallelScore >= 0.35
      ? clamp(rectQuality * rectDistinctFactor, 0, 1)
      : 0;

  // Diamond: 45°-oriented rhombus (4 equal-ish sides + parallel opposite sides + vertices on cardinal axes)
  let diamondScore = 0;
  if (isDiamondOriented) {
    const sideUniformity = minSide / Math.max(1, maxSide);
    diamondScore = clamp(
      0.3 * parallelScore +
        0.25 * effectiveStraightness +
        0.22 * fitScore +
        0.15 * sideUniformity +
        0.08 * closureRatio,
      0,
      1
    );
  }

  // Compute dominant rotation angle in radians (0 when axis-aligned)
  const dominantAngleRad = isAxisAligned ? 0 : (avgAxisOffsetDeg * Math.PI) / 180;

  return {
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
    squareScore,
    rectangleScore,
    diamondScore,
  };
}

function analyzeTriangle(
  loop: Pt[],
  corners: DetectedCorner[],
  segments: FittedSegment[],
  lines: FittedLine[],
  diag: number,
  closureRatio: number
): { verts: Pt[]; score: number } | null {
  if (corners.length !== 3 || lines.length !== 3) return null;

  const verts: Pt[] = [];
  for (let i = 0; i < 3; i++) {
    const prevLine = lines[(i + 2) % 3];
    const currLine = lines[i];
    const inter = intersectLines(prevLine, currLine);
    if (inter && dist(inter, corners[i]) < diag * 0.45) {
      verts.push(inter);
    } else {
      verts.push({ x: corners[i].x, y: corners[i].y });
    }
  }

  const sides = [dist(verts[0], verts[1]), dist(verts[1], verts[2]), dist(verts[2], verts[0])];
  if (Math.min(...sides) < diag * 0.14) return null;

  const meanStraight = segments.reduce((a, s) => a + s.straightness, 0) / 3;
  const fitRms = polygonFitRms(loop, verts, diag);
  const fitScore = clamp(1 - fitRms / 0.085, 0, 1);
  const avgCornerStr = corners.reduce((a, c) => a + c.strength, 0) / 3;

  const score = clamp(
    0.34 * fitScore + 0.30 * meanStraight + 0.24 * avgCornerStr + 0.12 * closureRatio,
    0,
    1
  );
  return { verts, score };
}

function analyzeGeneralPolygon(
  loop: Pt[],
  corners: DetectedCorner[],
  segments: FittedSegment[],
  lines: FittedLine[],
  diag: number,
  closureRatio: number
): { verts: Pt[]; score: number } | null {
  const m = corners.length;
  if (m < 4 || m > 8 || lines.length !== m) return null;

  const verts: Pt[] = [];
  for (let i = 0; i < m; i++) {
    const prevLine = lines[(i - 1 + m) % m];
    const currLine = lines[i];
    const inter = intersectLines(prevLine, currLine);
    if (inter && dist(inter, corners[i]) < diag * 0.4) {
      verts.push(inter);
    } else {
      verts.push({ x: corners[i].x, y: corners[i].y });
    }
  }

  const meanStraight = segments.reduce((a, s) => a + s.straightness, 0) / m;
  const fitRms = polygonFitRms(loop, verts, diag);
  const fitScore = clamp(1 - fitRms / 0.075, 0, 1);
  const avgCornerStr = corners.reduce((a, c) => a + c.strength, 0) / m;

  // For m === 4, polygon is a fallback for non-rectangular quadrilaterals (trapezoids etc.)
  const countFactor = m === 4 ? 0.86 : 0.92;
  const score = clamp(
    countFactor * (0.34 * fitScore + 0.32 * meanStraight + 0.24 * avgCornerStr + 0.10 * closureRatio),
    0,
    1
  );
  return { verts, score };
}

// ============================================================================
// Main Classifier Entry Points
// ============================================================================

function shapeFamily(cls: CandidateShapeClass): 'rect' | 'ellipse' | 'triangle' | 'diamond' | 'polygon' | 'line' | 'arrow' {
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
    fillColor: 'transparent',
    opacity: stroke.opacity,
    rotation: 0,
    zIndex: stroke.zIndex,
    originalStroke: stroke,
  };

  // Preprocess raw points (deduplicate + gentle noise reduction)
  const deduped = deduplicatePoints(rawPts, Math.max(1.2, diag * 0.005));
  const totalLen = pathLength(deduped);
  const start = deduped[0];
  const end = deduped[deduped.length - 1];
  const endDist = dist(start, end);

  // --------------------------------------------------------------------------
  // 1. Open-stroke Line & Arrow Detection
  // --------------------------------------------------------------------------
  let maxLineDev = 0;
  for (const p of deduped) {
    const d = pointToSegmentDist(p, start, end);
    if (d > maxLineDev) maxLineDev = d;
  }
  const straightRatio = totalLen / Math.max(1, endDist);
  if (endDist > diag * 0.72 && straightRatio < 1.14 && maxLineDev < Math.max(10, diag * 0.08)) {
    const lineScore = clamp(
      0.5 * (1 - (straightRatio - 1) / 0.16) + 0.5 * (1 - maxLineDev / Math.max(12, diag * 0.1)),
      0,
      1
    );
    scores.line = lineScore;
    baseDebug.selectedShape = 'line';
    baseDebug.confidence = lineScore;

    if (lineScore >= config.confidenceThreshold) {
      let x2 = end.x;
      let y2 = end.y;
      const rawAngle = Math.atan2(end.y - start.y, end.x - start.x);
      const snapAngles = [
        0,
        Math.PI / 4,
        Math.PI / 2,
        (3 * Math.PI) / 4,
        Math.PI,
        -Math.PI,
        -(3 * Math.PI) / 4,
        -Math.PI / 2,
        -Math.PI / 4,
      ];
      for (const sa of snapAngles) {
        if (Math.abs(rawAngle - sa) < 0.095) {
          const len = dist(start, end);
          x2 = start.x + Math.cos(sa) * len;
          y2 = start.y + Math.sin(sa) * len;
          break;
        }
      }
      baseDebug.accepted = true;
      baseDebug.fittedSegments = [
        {
          start,
          end: { x: x2, y: y2 },
          dirX: (x2 - start.x) / Math.max(1, dist(start, { x: x2, y: y2 })),
          dirY: (y2 - start.y) / Math.max(1, dist(start, { x: x2, y: y2 })),
          rmsNormLen: maxLineDev / Math.max(1, endDist),
          rmsNormDiag: maxLineDev / diag,
          straightness: lineScore,
          length: dist(start, { x: x2, y: y2 }),
        },
      ];
      return {
        shape: {
          ...baseShape,
          shapeType: 'line',
          x: Math.min(start.x, x2),
          y: Math.min(start.y, y2),
          width: Math.max(2, Math.abs(x2 - start.x)),
          height: Math.max(2, Math.abs(y2 - start.y)),
          points: [
            { x: start.x, y: start.y },
            { x: x2, y: y2 },
          ],
        },
        debug: baseDebug,
      };
    }
  }

  // Single-stroke arrow check
  const simplifiedOpen = rdpSimplify(deduped, Math.max(6, diag * 0.048));
  if (endDist > diag * 0.35 && simplifiedOpen.length >= 3 && simplifiedOpen.length <= 6) {
    let tipIdx = 1;
    let maxFromStart = 0;
    for (let i = 1; i < simplifiedOpen.length - 1; i++) {
      const d = dist(simplifiedOpen[0], simplifiedOpen[i]);
      if (d > maxFromStart) {
        maxFromStart = d;
        tipIdx = i;
      }
    }
    const tip = simplifiedOpen[tipIdx];
    const shaftLen = dist(start, tip);
    const barbLen = dist(tip, simplifiedOpen[tipIdx + 1]);
    if (shaftLen > diag * 0.58 && barbLen > diag * 0.07 && barbLen < shaftLen * 0.55) {
      const turn = radToDeg(turnAngleRad(start, tip, simplifiedOpen[tipIdx + 1]));
      if (turn > 106) {
        const arrowScore = clamp(0.75 + Math.min(0.2, (turn - 106) / 140), 0, 1);
        scores.arrow = arrowScore;
        baseDebug.selectedShape = 'arrow';
        baseDebug.confidence = arrowScore;
        if (arrowScore >= config.confidenceThreshold) {
          baseDebug.accepted = true;
          return {
            shape: {
              ...baseShape,
              shapeType: 'arrow',
              x: Math.min(start.x, tip.x),
              y: Math.min(start.y, tip.y),
              width: Math.max(2, Math.abs(tip.x - start.x)),
              height: Math.max(2, Math.abs(tip.y - start.y)),
              points: [
                { x: start.x, y: start.y },
                { x: tip.x, y: tip.y },
              ],
            },
            debug: baseDebug,
          };
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. Closed-Shape Pipeline: Trim -> Corner-Preserving Smooth -> Uniform Resample
  // --------------------------------------------------------------------------
  const loopInfo = analyzeAndTrimLoop(deduped, diag);
  baseDebug.isClosed = loopInfo.isClosed;
  baseDebug.closureRatio = loopInfo.closureRatio;

  if (!loopInfo.isClosed) {
    baseDebug.rejectionReason = 'Stroke is not closed';
    return { shape: null, debug: baseDebug };
  }

  // Smooth gently without rounding corners, then resample uniformly around closed contour
  const smoothed = smoothCornerPreserving(loopInfo.loopPts, false, 2);
  // Append start to close perimeter for uniform resampling (for almost-closed strokes, resample open and treat cyclically)
  const closedInput =
    loopInfo.gapDist > diag * 0.05 ? [...smoothed, smoothed[0]] : smoothed;
  const loop = resampleOpen(closedInput, 96).slice(0, 95);

  // --------------------------------------------------------------------------
  // 3. Corner Detection & Line Segment Fitting
  // --------------------------------------------------------------------------
  const { corners, segments, lines } = detectClosedCorners(loop, diag, loopInfo.gapDist);
  baseDebug.detectedCorners = corners;
  baseDebug.fittedSegments = segments;

  // --------------------------------------------------------------------------
  // 4. Separate Geometric Scoring for Every Candidate Class
  // --------------------------------------------------------------------------

  // 4a. Square / Rectangle / Diamond via reconstructed quadrilateral
  const quad = analyzeQuadrilateral(loop, corners, segments, lines, diag, loopInfo.closureRatio, config);
  if (quad) {
    baseDebug.reconstructedQuad = quad.quadVerts;
    scores.square = quad.squareScore;
    scores.rectangle = quad.rectangleScore;
    scores.diamond = quad.diamondScore;
  }

  // 4b. Triangle
  const tri = analyzeTriangle(loop, corners, segments, lines, diag, loopInfo.closureRatio);
  if (tri) {
    scores.triangle = tri.score;
  }

  // 4c. General Polygon (5–8 sides, or non-rectangular 4-gon fallback)
  const poly = analyzeGeneralPolygon(loop, corners, segments, lines, diag, loopInfo.closureRatio);
  if (poly) {
    scores.polygon = poly.score;
  }

  // 4d. Circle & Ellipse (strictly requires smooth continuous curvature & low corner evidence!)
  const ellipse = analyzeEllipseFit(loop, corners, segments);
  baseDebug.ellipseFit = ellipse;

  const ellipseFitQuality = clamp(1 - ellipse.rmsError / 0.175, 0, 1);
  const ellipseMaxErrQuality = clamp(1 - ellipse.maxError / 0.36, 0, 1);

  // Strong corner/straight-side veto: a square/rectangle with 4 corners & straight sides
  // MUST NOT be classified as an ellipse just because one side bends slightly!
  const hasStrongQuadEvidence = Boolean(quad && (quad.squareScore >= 0.58 || quad.rectangleScore >= 0.58));
  const cornerPenalty = hasStrongQuadEvidence
    ? 0.22
    : clamp(1 - ellipse.cornerEvidence * 0.82, 0.18, 1);

  const rawEllipseBase =
    (0.46 * ellipseFitQuality +
      0.16 * ellipseMaxErrQuality +
      0.28 * ellipse.curvatureUniformity +
      0.10 * loopInfo.closureRatio) *
    cornerPenalty;

  const ellAspect = Math.min(ellipse.rx, ellipse.ry) / Math.max(1, Math.max(ellipse.rx, ellipse.ry));
  const circleAspectFactor = clamp((ellAspect - 0.76) / 0.14, 0, 1);

  scores.circle = clamp(rawEllipseBase * (0.65 + 0.38 * circleAspectFactor), 0, 1);
  scores.ellipse = clamp(rawEllipseBase * (ellAspect < 0.85 ? 1.02 : 0.92), 0, 1);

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

  // Find strongest rival from a DIFFERENT geometric family (e.g. rect vs ellipse)
  const rivalEntry = ranked.find(([cls]) => shapeFamily(cls) !== bestFamily);
  const rivalScore = rivalEntry ? rivalEntry[1] : 0;

  baseDebug.selectedShape = bestClass;
  baseDebug.confidence = bestScore;

  if (bestScore < config.confidenceThreshold) {
    baseDebug.accepted = false;
    baseDebug.rejectionReason = `Confidence ${(bestScore * 100).toFixed(0)}% below threshold ${(
      config.confidenceThreshold * 100
    ).toFixed(0)}%`;
    return { shape: null, debug: baseDebug };
  }

  if (rivalEntry && bestScore - rivalScore < config.ambiguityMargin) {
    // Allow rect vs polygon fallback to favor rect cleanly when rect wins, but block rect vs ellipse ties
    if (!(bestFamily === 'rect' && rivalEntry[0] === 'polygon')) {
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
        x: minX,
        y: minY,
        width: bboxW,
        height: bboxH,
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
    if (Math.abs(rot) < 0.14 || Math.abs(Math.abs(rot) - Math.PI / 2) < 0.14) {
      rot = 0;
      return {
        shape: {
          ...baseShape,
          shapeType: 'ellipse',
          x: minX,
          y: minY,
          width: bboxW,
          height: bboxH,
          rotation: 0,
        },
        debug: baseDebug,
      };
    }
    return {
      shape: {
        ...baseShape,
        shapeType: 'ellipse',
        x: ellipse.cx - ellipse.rx,
        y: ellipse.cy - ellipse.ry,
        width: ellipse.rx * 2,
        height: ellipse.ry * 2,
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
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(4, Math.max(...xs) - Math.min(...xs)),
        height: Math.max(4, Math.max(...ys) - Math.min(...ys)),
        points: tri.verts,
      },
      debug: baseDebug,
    };
  }

  if (bestClass === 'polygon' && poly) {
    const xs = poly.verts.map((v) => v.x);
    const ys = poly.verts.map((v) => v.y);
    return {
      shape: {
        ...baseShape,
        shapeType: 'polygon',
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(4, Math.max(...xs) - Math.min(...xs)),
        height: Math.max(4, Math.max(...ys) - Math.min(...ys)),
        points: poly.verts,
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
