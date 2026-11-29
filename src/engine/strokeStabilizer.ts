import type { StrokePoint } from '../types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function alphaFromCutoff(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(0.01, cutoffHz));
  return 1 / (1 + tau / Math.max(1e-4, dtSec));
}

function turnAngleDeg(a: StrokePoint, b: StrokePoint, c: StrokePoint): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-4 || m2 < 1e-4) return 0;
  const cos = clamp((v1x * v2x + v1y * v2y) / (m1 * m2), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

class LowPass1D {
  private initialized = false;
  private y = 0;

  reset(initial?: number) {
    if (initial !== undefined) {
      this.initialized = true;
      this.y = initial;
    } else {
      this.initialized = false;
      this.y = 0;
    }
  }

  filter(x: number, alpha: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.y = x;
      return x;
    }
    this.y = alpha * x + (1 - alpha) * this.y;
    return this.y;
  }

  last(): number {
    return this.y;
  }
}

class OneEuroAxis {
  private xFilter = new LowPass1D();
  private dxFilter = new LowPass1D();
  private prevRaw: number | null = null;

  reset(initial?: number) {
    this.xFilter.reset(initial);
    this.dxFilter.reset(0);
    this.prevRaw = initial ?? null;
  }

  filter(raw: number, dtSec: number, minCutoff: number, beta: number, dCutoff = 1.2): number {
    if (this.prevRaw === null) {
      this.prevRaw = raw;
      return this.xFilter.filter(raw, 1);
    }
    const dx = (raw - this.prevRaw) / Math.max(1e-3, dtSec);
    this.prevRaw = raw;
    const edx = this.dxFilter.filter(dx, alphaFromCutoff(dCutoff, dtSec));
    const cutoff = minCutoff + beta * Math.abs(edx);
    return this.xFilter.filter(raw, alphaFromCutoff(cutoff, dtSec));
  }
}

export interface StabilizerParams {
  smoothness: number; // 0..100
  minDist: number;
  minCutoff: number;
  beta: number;
  emaWeight: number;
  wmaRadius: number;
  wmaBlend: number;
  straightenStrength: number;
  straightenPasses: number;
}

/**
 * Map a 0..100 smoothness percentage continuously onto adaptive low-latency filter parameters.
 * - 0%   -> Complete bypass (raw stylus capture).
 * - 1-99 -> Progressive One Euro + corner-preserving WMA + chord straightening.
 * - 100% -> Straight-line mode from initial pointer position to final pointer position.
 */
export function getStabilizerParams(smoothnessPercent: number): StabilizerParams {
  const sPct = clamp(Math.round(smoothnessPercent), 0, 100);
  const s = sPct / 100;

  if (sPct === 0) {
    return {
      smoothness: 0,
      minDist: 0,
      minCutoff: 999,
      beta: 10,
      emaWeight: 1,
      wmaRadius: 0,
      wmaBlend: 0,
      straightenStrength: 0,
      straightenPasses: 0,
    };
  }

  // Exponentially decreasing minCutoff so 5% is feather-light (~15Hz) and 50% is silky (~2.8Hz)
  const minCutoff = 18 * Math.pow(0.032, Math.pow(s, 0.85));
  // Velocity adaptation factor keeps fast writing responsive while still stabilizing slow jitter
  const beta = 0.42 * Math.pow(1 - s, 1.35) + 0.004;
  // Short-distance micro-jitter gate (0.2px at 1% -> ~2.6px at 99%)
  const minDist = 0.18 + 2.4 * Math.pow(s, 1.25);
  // Subtle exponential smoothing blend (high alpha = follow raw closely; lower alpha = steadier)
  const emaWeight = clamp(1 - 0.58 * Math.pow(s, 1.05), 0.34, 0.98);
  // Corner-preserving weighted moving average
  const wmaRadius = s < 0.12 ? 1 : s < 0.48 ? 2 : s < 0.78 ? 3 : 4;
  const wmaBlend = clamp(Math.pow(s, 0.9) * 0.78, 0.04, 0.78);
  // Progressive straightening pulls slightly wobbly/curved segments toward straighter chords
  // while anchoring detected sharp corners so corners don't round unnecessarily.
  const straightenStrength = s < 0.1 ? 0 : clamp(Math.pow((s - 0.1) / 0.9, 1.35) * 0.88, 0, 0.88);
  const straightenPasses = s < 0.15 ? 0 : Math.min(18, Math.round(1 + Math.pow(s, 1.55) * 16));

  return {
    smoothness: sPct,
    minDist,
    minCutoff,
    beta,
    emaWeight,
    wmaRadius,
    wmaBlend,
    straightenStrength,
    straightenPasses,
  };
}

/**
 * Corner-preserving weighted moving average + progressive chord straightening.
 * Preserves endpoints exactly and reduces smoothing weight near sharp corners (> 36°).
 */
function applyCornerPreservingPostPass(pts: StrokePoint[], params: StabilizerParams): StrokePoint[] {
  const n = pts.length;
  if (n <= 2 || params.smoothness <= 0) return pts;

  // Detect sharp corners in the incoming stabilized polyline so we avoid rounding them
  const cornerProtection = new Float32Array(n);
  cornerProtection[0] = 1;
  cornerProtection[n - 1] = 1;
  const stride = n > 14 ? 2 : 1;
  for (let i = stride; i < n - stride; i++) {
    const turn = turnAngleDeg(pts[i - stride], pts[i], pts[i + stride]);
    // 32° -> 0 protection, 72°+ -> 0.92 protection (keeps corners crisp!)
    cornerProtection[i] = clamp((turn - 32) / 40, 0, 0.92);
  }

  let curr = pts.map((p) => ({ ...p }));

  // 1. Single pass of corner-preserving Gaussian-like weighted moving average
  if (params.wmaRadius > 0 && params.wmaBlend > 0.01) {
    const next = curr.map((p) => ({ ...p }));
    const R = params.wmaRadius;
    for (let i = 1; i < n - 1; i++) {
      const prot = cornerProtection[i];
      const localBlend = params.wmaBlend * (1 - prot * 0.85);
      if (localBlend <= 0.01) continue;

      let sumX = 0;
      let sumY = 0;
      let sumW = 0;
      for (let k = -R; k <= R; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        const w = R + 1 - Math.abs(k);
        sumX += curr[j].x * w;
        sumY += curr[j].y * w;
        sumW += w;
      }
      const avgX = sumX / sumW;
      const avgY = sumY / sumW;
      next[i].x = curr[i].x + (avgX - curr[i].x) * localBlend;
      next[i].y = curr[i].y + (avgY - curr[i].y) * localBlend;
    }
    curr = next;
  }

  // 2. Progressive chord straightening (higher smoothness => progressively straighter lines between corners)
  if (params.straightenPasses > 0 && params.straightenStrength > 0.01) {
    const alpha = clamp(0.18 + params.straightenStrength * 0.42, 0.12, 0.58);
    // At very high smoothness (70%-99%), also blend gently toward the anchor-to-anchor chord
    const globalChordPull =
      params.smoothness >= 55
        ? clamp(((params.smoothness - 55) / 44) * 0.55, 0, 0.55)
        : 0;

    for (let pass = 0; pass < params.straightenPasses; pass++) {
      const next = curr.map((p) => ({ ...p }));
      for (let i = 1; i < n - 1; i++) {
        const prot = cornerProtection[i];
        const pull = alpha * (1 - prot * 0.92);
        if (pull <= 0.005) continue;
        const midX = (curr[i - 1].x + curr[i + 1].x) * 0.5;
        const midY = (curr[i - 1].y + curr[i + 1].y) * 0.5;
        next[i].x = curr[i].x + (midX - curr[i].x) * pull;
        next[i].y = curr[i].y + (midY - curr[i].y) * pull;
      }
      curr = next;
    }

    if (globalChordPull > 0.01) {
      // Partition at strong corners (protection >= 0.65) and pull each span gently toward its straight chord
      const anchors: number[] = [0];
      for (let i = 2; i < n - 2; i++) {
        if (cornerProtection[i] >= 0.65 && i - anchors[anchors.length - 1] >= 4) {
          anchors.push(i);
        }
      }
      anchors.push(n - 1);

      for (let sIdx = 0; sIdx < anchors.length - 1; sIdx++) {
        const aIdx = anchors[sIdx];
        const bIdx = anchors[sIdx + 1];
        if (bIdx - aIdx < 2) continue;
        const aPt = curr[aIdx];
        const bPt = curr[bIdx];
        // Compute cumulative arc length inside span
        let spanLen = 0;
        const cum: number[] = [0];
        for (let i = aIdx + 1; i <= bIdx; i++) {
          spanLen += Math.hypot(curr[i].x - curr[i - 1].x, curr[i].y - curr[i - 1].y);
          cum.push(spanLen);
        }
        if (spanLen < 1e-3) continue;
        for (let i = aIdx + 1; i < bIdx; i++) {
          const u = cum[i - aIdx] / spanLen;
          const chordX = aPt.x + (bPt.x - aPt.x) * u;
          const chordY = aPt.y + (bPt.y - aPt.y) * u;
          const localPull = globalChordPull * (1 - cornerProtection[i]);
          curr[i].x = curr[i].x + (chordX - curr[i].x) * localPull;
          curr[i].y = curr[i].y + (chordY - curr[i].y) * localPull;
        }
      }
    }
  }

  return curr;
}

/**
 * Build a perfectly straight line stroke between start and end points (used at 100% smoothness).
 * Preserves pressure interpolation when pressure is enabled.
 */
function buildStraightLinePoints(
  start: StrokePoint,
  end: StrokePoint,
  pressureEnabled: boolean
): StrokePoint[] {
  const d = Math.hypot(end.x - start.x, end.y - start.y);
  if (d < 0.5) {
    return [{ ...start }, { ...end }];
  }
  if (!pressureEnabled) {
    return [
      { ...start, p: 0.5 },
      { ...end, p: 0.5 },
    ];
  }
  // Subdivide gently so pressure smoothly transitions along the straight line
  const steps = Math.max(2, Math.min(24, Math.ceil(d / 18)));
  const out: StrokePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
      p: start.p + (end.p - start.p) * t,
      tx: start.tx + (end.tx - start.tx) * t,
      ty: start.ty + (end.ty - start.ty) * t,
      t: Math.round(start.t + (end.t - start.t) * t),
    });
  }
  return out;
}

/**
 * Stateful real-time stroke stabilizer operating on incoming stylus/mouse points before rendering.
 * Keeps `rawPoints` intact separately from the stabilized `renderPoints`.
 */
export class RealtimeStrokeStabilizer {
  readonly smoothness: number;
  readonly pressureEnabled: boolean;
  private readonly params: StabilizerParams;
  private readonly xEuro = new OneEuroAxis();
  private readonly yEuro = new OneEuroAxis();
  private readonly pFilter = new LowPass1D();

  private rawPoints: StrokePoint[] = [];
  private streamPoints: StrokePoint[] = [];
  private renderPoints: StrokePoint[] = [];
  private emaX = 0;
  private emaY = 0;
  private lastT = 0;

  constructor(smoothnessPercent: number, pressureEnabled: boolean) {
    this.smoothness = clamp(Math.round(smoothnessPercent), 0, 100);
    this.pressureEnabled = pressureEnabled;
    this.params = getStabilizerParams(this.smoothness);
  }

  begin(pt: StrokePoint): StrokePoint[] {
    const startPt: StrokePoint = {
      ...pt,
      p: this.pressureEnabled ? pt.p : 0.5,
    };
    this.rawPoints = [startPt];
    this.streamPoints = [{ ...startPt }];
    this.renderPoints = [{ ...startPt }];
    this.xEuro.reset(startPt.x);
    this.yEuro.reset(startPt.y);
    this.pFilter.reset(startPt.p);
    this.emaX = startPt.x;
    this.emaY = startPt.y;
    this.lastT = startPt.t;
    return this.renderPoints;
  }

  addPoint(raw: StrokePoint): StrokePoint[] {
    const pt: StrokePoint = {
      ...raw,
      p: this.pressureEnabled ? raw.p : 0.5,
    };

    if (this.rawPoints.length === 0) {
      return this.begin(pt);
    }

    const prevRaw = this.rawPoints[this.rawPoints.length - 1];
    const rawDist = Math.hypot(pt.x - prevRaw.x, pt.y - prevRaw.y);

    // 0% — Raw handwriting: bypass ALL filtering and decimation (skip only identical 0-px duplicates)
    if (this.smoothness === 0) {
      if (rawDist < 0.05) return this.renderPoints;
      this.rawPoints.push(pt);
      this.renderPoints.push({ ...pt });
      return this.renderPoints;
    }

    // Always store raw point for non-destructive editing / raw handwriting restoration
    if (rawDist >= 0.05) {
      this.rawPoints.push(pt);
    }

    // 100% — Straight-line mode: live responsive line from initial pointer position to current pointer position
    if (this.smoothness >= 100) {
      const start = this.rawPoints[0];
      this.renderPoints = buildStraightLinePoints(start, pt, this.pressureEnabled);
      return this.renderPoints;
    }

    // 1% to 99% — Real-time adaptive One Euro + EMA filter
    const lastStream = this.streamPoints[this.streamPoints.length - 1];
    if (Math.hypot(pt.x - lastStream.x, pt.y - lastStream.y) < this.params.minDist) {
      return this.renderPoints;
    }

    const dtSec = clamp((pt.t - this.lastT) / 1000, 0.002, 0.1);
    this.lastT = pt.t;

    const euroX = this.xEuro.filter(pt.x, dtSec, this.params.minCutoff, this.params.beta);
    const euroY = this.yEuro.filter(pt.y, dtSec, this.params.minCutoff, this.params.beta);

    // Gentle EMA stage blended on top of One Euro output
    this.emaX = this.emaX + (euroX - this.emaX) * this.params.emaWeight;
    this.emaY = this.emaY + (euroY - this.emaY) * this.params.emaWeight;

    // Preserve sharp corners in real time: if instantaneous direction bends sharply,
    // snap closer to the actual stylus coordinate to avoid sluggish corner lag.
    let outX = this.emaX;
    let outY = this.emaY;
    if (this.streamPoints.length >= 2) {
      const pPrev = this.streamPoints[this.streamPoints.length - 2];
      const turn = turnAngleDeg(pPrev, lastStream, pt);
      if (turn > 42) {
        const snap = clamp((turn - 42) / 55, 0, 0.65);
        outX = outX + (pt.x - outX) * snap;
        outY = outY + (pt.y - outY) * snap;
        this.emaX = outX;
        this.emaY = outY;
      }
    }

    const smoothP = this.pressureEnabled
      ? this.pFilter.filter(pt.p, 0.55)
      : 0.5;

    this.streamPoints.push({
      x: outX,
      y: outY,
      p: smoothP,
      tx: pt.tx,
      ty: pt.ty,
      t: pt.t,
    });

    // Apply lightweight local smoothing to the live preview so straightening is visible while drawing
    if (this.smoothness >= 20 && this.streamPoints.length >= 4) {
      // During live drawing keep pass count modest for guaranteed 120fps responsiveness
      const liveParams: StabilizerParams = {
        ...this.params,
        straightenPasses: Math.min(4, this.params.straightenPasses),
      };
      this.renderPoints = applyCornerPreservingPostPass(this.streamPoints, liveParams);
    } else {
      this.renderPoints = this.streamPoints;
    }

    return this.renderPoints;
  }

  /**
   * Finalize stroke on pointer-up.
   * Guarantees the final stroke endpoint ALWAYS reaches the exact actual pointer-up position.
   */
  finalize(finalRaw?: StrokePoint): { points: StrokePoint[]; rawPoints: StrokePoint[] } {
    if (finalRaw) {
      const endPt: StrokePoint = {
        ...finalRaw,
        p: this.pressureEnabled ? finalRaw.p : 0.5,
      };
      if (this.rawPoints.length === 0) {
        this.rawPoints.push(endPt);
      } else {
        const lastRaw = this.rawPoints[this.rawPoints.length - 1];
        if (Math.hypot(endPt.x - lastRaw.x, endPt.y - lastRaw.y) >= 0.05) {
          this.rawPoints.push(endPt);
        }
      }
    }

    if (this.rawPoints.length === 0) {
      return { points: [], rawPoints: [] };
    }

    // 0% — exact raw points untouched
    if (this.smoothness === 0) {
      const exact = this.rawPoints.map((p) => ({ ...p }));
      this.renderPoints = exact;
      return { points: exact, rawPoints: exact.map((p) => ({ ...p })) };
    }

    const firstRaw = this.rawPoints[0];
    const lastRaw = this.rawPoints[this.rawPoints.length - 1];

    // 100% — perfectly straight line from initial pointer position to final pointer position
    if (this.smoothness >= 100) {
      const straight = buildStraightLinePoints(firstRaw, lastRaw, this.pressureEnabled);
      this.renderPoints = straight;
      return {
        points: straight,
        rawPoints: this.rawPoints.map((p) => ({ ...p })),
      };
    }

    // 1% to 99% — catch up smoothly to exact final pointer-up endpoint, then run corner-preserving post-pass
    const pts = this.streamPoints.map((p) => ({ ...p }));
    const lastStream = pts[pts.length - 1];
    const gapToEnd = Math.hypot(lastRaw.x - lastStream.x, lastRaw.y - lastStream.y);

    if (gapToEnd > 0.25) {
      if (gapToEnd > 6) {
        // Insert one smooth bridge point so catch-up doesn't kink
        pts.push({
          x: lastStream.x + (lastRaw.x - lastStream.x) * 0.55,
          y: lastStream.y + (lastRaw.y - lastStream.y) * 0.55,
          p: this.pressureEnabled ? (lastStream.p + lastRaw.p) * 0.5 : 0.5,
          tx: lastRaw.tx,
          ty: lastRaw.ty,
          t: Math.round((lastStream.t + lastRaw.t) * 0.5),
        });
      }
      pts.push({ ...lastRaw });
    } else if (pts.length > 0) {
      // Snap final vertex directly to exact pointer-up coordinate
      pts[pts.length - 1] = { ...pts[pts.length - 1], x: lastRaw.x, y: lastRaw.y };
    }

    const finalized = applyCornerPreservingPostPass(pts, this.params);
    // Guarantee exact start & end coordinates
    if (finalized.length > 0) {
      finalized[0] = { ...finalized[0], x: firstRaw.x, y: firstRaw.y };
      finalized[finalized.length - 1] = {
        ...finalized[finalized.length - 1],
        x: lastRaw.x,
        y: lastRaw.y,
      };
    }

    this.renderPoints = finalized;
    return {
      points: finalized,
      rawPoints: this.rawPoints.map((p) => ({ ...p })),
    };
  }

  getRawPoints(): StrokePoint[] {
    return this.rawPoints;
  }
}

/**
 * Recompute stabilized rendering points from preserved original raw points at any smoothness (0–100%).
 * Allows restoring raw handwriting (0%) or re-smoothing existing strokes non-destructively.
 */
export function recomputeStabilizedStroke(
  rawPoints: StrokePoint[],
  smoothnessPercent: number,
  pressureEnabled = true
): StrokePoint[] {
  if (rawPoints.length === 0) return [];
  const stab = new RealtimeStrokeStabilizer(smoothnessPercent, pressureEnabled);
  stab.begin(rawPoints[0]);
  for (let i = 1; i < rawPoints.length; i++) {
    stab.addPoint(rawPoints[i]);
  }
  return stab.finalize(rawPoints[rawPoints.length - 1]).points;
}
