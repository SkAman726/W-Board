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

  filter(raw: number, dtSec: number, minCutoff: number, beta: number, dCutoff = 1.0): number {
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
  /** Spatial Gaussian kernel standard deviation in world pixels along arc length */
  sigmaPx: number;
  /** Endpoint-preserving straight chord blend for very high smoothness (65..99%) */
  chordPull: number;
  /** Chaikin corner-cutting polish passes for silky curvature continuity */
  chaikinPasses: number;
}

/**
 * Map a 0..100 smoothness percentage continuously onto perceptually uniform
 * arc-length spatial fairing + low-latency real-time stabilization parameters.
 * - 0%   -> Complete bypass (raw stylus/mouse capture).
 * - 5%   -> Silky micro-jitter polish while preserving full wave amplitude.
 * - 10%  -> Clean, fluid handwriting & sketch smoothing.
 * - 25%  -> Graceful calligraphic curve fairing (melts jagged kinks into round arcs).
 * - 50%  -> Strong Concepts-style wave damping into broad, sweeping curves.
 * - 75%+ -> Architectural drafting glide progressively approaching a taut chord.
 * - 100% -> Perfectly straight line from start to end.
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
      sigmaPx: 0,
      chordPull: 0,
      chaikinPasses: 0,
    };
  }

  // Smooth continuous ramp from 1% (virtually raw with tiny micro-polish) to 99% (nearly taut straight line)
  const minCutoff = 55.0 * Math.pow(0.032, Math.pow(s, 0.65));
  const beta = 0.28 * Math.pow(1 - s, 1.8) + 0.002;
  const minDist = 0.15 + 2.2 * Math.pow(s, 1.35);
  const emaWeight = clamp(1 - 0.72 * Math.pow(s, 0.92), 0.28, 0.995);

  // Perceptually progressive Gaussian sigma in pixels along arc length:
  // 1% -> ~0.12px | 5% -> ~0.55px | 10% -> ~1.35px | 25% -> ~5.8px | 50% -> ~22px | 75% -> ~51px | 99% -> ~102px
  const sigmaPx = 0.08 + 34 * Math.pow(s, 1.55) + 68 * Math.pow(s, 2.75);

  // Smooth direct chord interpolation above 55% reaching 0.96 at 99% so 99% -> 100% has zero sudden snap
  const chordPull = s <= 0.55 ? 0 : clamp(Math.pow((s - 0.55) / 0.45, 1.35) * 0.96, 0, 0.96);

  // Progressive Chaikin corner-cutting: keep low smoothness (1-19%) razor-crisp for handwriting,
  // smoothly ramping into 1 pass at 20%+ and 2 passes at 45%+
  const chaikinPasses = sPct >= 45 ? 2 : sPct >= 20 ? 1 : 0;

  return {
    smoothness: sPct,
    minDist,
    minCutoff,
    beta,
    emaWeight,
    sigmaPx,
    chordPull,
    chaikinPasses,
  };
}

/**
 * Resample a stroke uniformly along arc length so spatial Gaussian fairing behaves identically
 * regardless of whether the user drew fast (sparse points) or slowly (dense points).
 */
function resampleUniformArc(pts: StrokePoint[], targetStep: number, maxSamples = 640): {
  pts: StrokePoint[];
  step: number;
  totalLen: number;
} {
  const n = pts.length;
  if (n <= 2) {
    const d = n === 2 ? Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) : 0;
    return { pts: pts.map((p) => ({ ...p })), step: Math.max(1, d), totalLen: d };
  }

  let totalLen = 0;
  for (let i = 1; i < n; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (totalLen < 0.5) {
    return { pts: pts.map((p) => ({ ...p })), step: 1, totalLen };
  }

  const count = clamp(Math.ceil(totalLen / Math.max(0.8, targetStep)) + 1, 3, maxSamples);
  const step = totalLen / (count - 1);

  const out: StrokePoint[] = [{ ...pts[0] }];
  let accum = 0;
  let prev = pts[0];

  for (let i = 1; i < n && out.length < count - 1; i++) {
    const curr = pts[i];
    let segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    while (accum + segLen >= step && out.length < count - 1) {
      const remain = step - accum;
      const t = remain / Math.max(1e-6, segLen);
      const np: StrokePoint = {
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
        p: prev.p + (curr.p - prev.p) * t,
        tx: prev.tx + (curr.tx - prev.tx) * t,
        ty: prev.ty + (curr.ty - prev.ty) * t,
        t: Math.round(prev.t + (curr.t - prev.t) * t),
      };
      out.push(np);
      prev = np;
      segLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      accum = 0;
    }
    accum += segLen;
    prev = curr;
  }

  out.push({ ...pts[n - 1] });
  return { pts: out, step, totalLen };
}

/**
 * Chaikin's corner-cutting curve refinement (preserves exact start & end points).
 * Eliminates any remaining polygonal faceting for silky-smooth Bezier-like curvature.
 */
function chaikinRefine(pts: StrokePoint[], passes: number): StrokePoint[] {
  let curr = pts;
  for (let pass = 0; pass < passes; pass++) {
    const n = curr.length;
    if (n < 3) return curr;
    const next: StrokePoint[] = [{ ...curr[0] }];
    for (let i = 0; i < n - 1; i++) {
      const a = curr[i];
      const b = curr[i + 1];
      if (i > 0) {
        next.push({
          x: a.x * 0.75 + b.x * 0.25,
          y: a.y * 0.75 + b.y * 0.25,
          p: a.p * 0.75 + b.p * 0.25,
          tx: a.tx * 0.75 + b.tx * 0.25,
          ty: a.ty * 0.75 + b.ty * 0.25,
          t: Math.round(a.t * 0.75 + b.t * 0.25),
        });
      }
      if (i < n - 2) {
        next.push({
          x: a.x * 0.25 + b.x * 0.75,
          y: a.y * 0.25 + b.y * 0.75,
          p: a.p * 0.25 + b.p * 0.75,
          tx: a.tx * 0.25 + b.tx * 0.75,
          ty: a.ty * 0.25 + b.ty * 0.75,
          t: Math.round(a.t * 0.25 + b.t * 0.75),
        });
      }
    }
    next.push({ ...curr[n - 1] });
    curr = next;
  }
  return curr;
}

/**
 * True Arc-Length Spatial Gaussian Curve Fairing with:
 * - Reflected boundary padding + exact linear endpoint drift correction (zero tip kinks!)
 * - Spatial-windowed sharp-cusp protection (>96° corners only, never kinks smooth waves!)
 * - Progressive chord fairing at high smoothness (65–99%)
 * - Chaikin curvature polish for fluid liquid-ink flow
 */
function applySpatialCurveFairing(
  rawInput: StrokePoint[],
  params: StabilizerParams,
  isLivePreview = false
): StrokePoint[] {
  if (rawInput.length <= 2 || params.smoothness <= 0) return rawInput;

  const firstPt = rawInput[0];
  const lastPt = rawInput[rawInput.length - 1];

  // Continuous arc-length resampling step across 1..99% (no abrupt jump at any integer threshold)
  const s = clamp(params.smoothness / 100, 0, 1);
  const lowBlend = clamp(s / 0.25, 0, 1);
  const baseStep = 1.15 + lowBlend * (isLivePreview ? 1.45 : 1.15);
  const targetStep = clamp(Math.max(baseStep, params.sigmaPx * (isLivePreview ? 0.18 : 0.16)), 1.15, isLivePreview ? 3.4 : 3.2);
  const { pts, step } = resampleUniformArc(rawInput, targetStep, isLivePreview ? 420 : 680);
  const n = pts.length;
  if (n <= 2) return pts;

  // Preserve crisp handwriting corners (v, w, m, n, z, 2, 7) at low-to-medium smoothness (1–36%)
  // with smooth continuous ramp so every 1% step behaves predictably.
  const cuspLock = new Float32Array(n);
  const cuspMaxLock = params.smoothness >= 36 ? 0 : clamp(0.84 * (1 - params.smoothness / 36), 0, 0.84);
  if (cuspMaxLock > 0.02 && n >= 5) {
    const cornerT = clamp(params.smoothness / 36, 0, 1);
    const cornerDegThreshold = 62 + cornerT * 28;
    const winPx = 5.2 + cornerT * 3.8;
    const win = clamp(Math.round(winPx / step), 1, Math.floor((n - 1) / 3));
    for (let i = win; i < n - win; i++) {
      const turn = turnAngleDeg(pts[i - win], pts[i], pts[i + win]);
      if (turn > cornerDegThreshold) {
        cuspLock[i] = clamp((turn - cornerDegThreshold) / 34, 0, 1) * cuspMaxLock;
      }
    }
  }

  // Spatial Gaussian convolution with reflected boundary extension
  const sigmaSamples = Math.max(0.35, params.sigmaPx / Math.max(0.5, step));
  const radius = clamp(Math.ceil(sigmaSamples * 2.5), 1, Math.min(isLivePreview ? 48 : 96, n - 1));
  const invTwoSigmaSq = 1 / (2 * sigmaSamples * sigmaSamples);

  const weights = new Float64Array(radius * 2 + 1);
  let weightSum = 0;
  for (let k = -radius; k <= radius; k++) {
    const w = Math.exp(-(k * k) * invTwoSigmaSq);
    weights[k + radius] = w;
    weightSum += w;
  }
  for (let k = 0; k < weights.length; k++) {
    weights[k] /= weightSum;
  }

  const sampleReflected = (idx: number): { x: number; y: number; p: number } => {
    if (idx >= 0 && idx < n) {
      return pts[idx];
    }
    if (idx < 0) {
      const m = Math.min(n - 1, -idx);
      // Point-reflection across start point preserves tangent direction cleanly!
      return {
        x: 2 * pts[0].x - pts[m].x,
        y: 2 * pts[0].y - pts[m].y,
        p: pts[0].p,
      };
    }
    const m = Math.max(0, 2 * (n - 1) - idx);
    // Point-reflection across end point preserves tangent direction cleanly!
    return {
      x: 2 * pts[n - 1].x - pts[m].x,
      y: 2 * pts[n - 1].y - pts[m].y,
      p: pts[n - 1].p,
    };
  };

  const smoothed: StrokePoint[] = new Array(n);
  for (let i = 0; i < n; i++) {
    let sx = 0;
    let sy = 0;
    let sp = 0;
    for (let k = -radius; k <= radius; k++) {
      const w = weights[k + radius];
      const spPt = sampleReflected(i + k);
      sx += spPt.x * w;
      sy += spPt.y * w;
      sp += spPt.p * w;
    }

    const lock = cuspLock[i];
    const fx = lock > 0 ? sx + (pts[i].x - sx) * lock : sx;
    const fy = lock > 0 ? sy + (pts[i].y - sy) * lock : sy;

    smoothed[i] = {
      x: fx,
      y: fy,
      p: sp,
      tx: pts[i].tx,
      ty: pts[i].ty,
      t: pts[i].t,
    };
  }

  // Exact endpoint-preserving linear drift correction (guarantees exact start & end with ZERO boundary kink!)
  const driftStartX = firstPt.x - smoothed[0].x;
  const driftStartY = firstPt.y - smoothed[0].y;
  const driftEndX = lastPt.x - smoothed[n - 1].x;
  const driftEndY = lastPt.y - smoothed[n - 1].y;

  const invSpan = 1 / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const u = i * invSpan;
    smoothed[i].x += driftStartX * (1 - u) + driftEndX * u;
    smoothed[i].y += driftStartY * (1 - u) + driftEndY * u;

    // Progressive chord pull for high smoothness (65%..99%) so transition toward 100% is effortless
    if (params.chordPull > 0.005) {
      const chordX = firstPt.x + (lastPt.x - firstPt.x) * u;
      const chordY = firstPt.y + (lastPt.y - firstPt.y) * u;
      const pull = params.chordPull * (1 - cuspLock[i] * 0.5);
      smoothed[i].x += (chordX - smoothed[i].x) * pull;
      smoothed[i].y += (chordY - smoothed[i].y) * pull;
    }
  }

  // Chaikin curvature polish (skip extra pass during live preview to stay lightweight)
  const passes = isLivePreview ? Math.min(1, params.chaikinPasses) : params.chaikinPasses;
  const refined = passes > 0 && smoothed.length <= 420 ? chaikinRefine(smoothed, passes) : smoothed;

  // Decimate collinear / ultra-dense micro-points smoothly so rendered paths stay fast & crisp
  const out: StrokePoint[] = [refined[0]];
  const keepStep = 1.12 + lowBlend * (isLivePreview ? 0.88 : 0.42);
  for (let i = 1; i < refined.length - 1; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(refined[i].x - prev.x, refined[i].y - prev.y) >= keepStep) {
      out.push(refined[i]);
    }
  }
  const finalTip = { ...refined[refined.length - 1], x: lastPt.x, y: lastPt.y };
  if (out.length > 1 && Math.hypot(finalTip.x - out[out.length - 1].x, finalTip.y - out[out.length - 1].y) < keepStep * 0.45) {
    out[out.length - 1] = finalTip;
  } else {
    out.push(finalTip);
  }
  out[0] = { ...out[0], x: firstPt.x, y: firstPt.y };

  return out;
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
  pressureEnabled: boolean;
  private readonly params: StabilizerParams;
  private readonly invScale: number;
  private readonly appendOnly: boolean;
  private readonly xEuro = new OneEuroAxis();
  private readonly yEuro = new OneEuroAxis();
  private readonly pFilter = new LowPass1D();

  private rawPoints: StrokePoint[] = [];
  private streamPoints: StrokePoint[] = [];
  private renderPoints: StrokePoint[] = [];
  private emaX = 0;
  private emaY = 0;
  private lastT = 0;

  constructor(
    smoothnessPercent: number,
    pressureEnabled: boolean,
    viewportScale = 1,
    appendOnly = false
  ) {
    this.smoothness = clamp(Math.round(smoothnessPercent), 0, 100);
    this.pressureEnabled = pressureEnabled;
    this.invScale = 1 / Math.max(0.5, Math.min(6, viewportScale));
    this.appendOnly = appendOnly;
    this.params = getStabilizerParams(this.smoothness);
  }

  enablePressure() {
    this.pressureEnabled = true;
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
    const minWorldDeadzone = 0.35 * this.invScale;

    // 0% — Authentic pen-on-paper: direct 1:1 tracking with zero corner rounding or rubbery lag,
    // using only an ultra-light high-cutoff One Euro guard for stationary sub-pixel digitizer noise.
    if (this.smoothness === 0) {
      if (rawDist < minWorldDeadzone) return this.renderPoints;
      this.rawPoints.push(pt);
      const rawDt = (pt.t - this.lastT) / 1000;
      const dtSec = rawDt > 0 ? clamp(rawDt, 0.002, 0.06) : 0.008;
      this.lastT = pt.t;

      const euroX = this.xEuro.filter(pt.x, dtSec, 22.0, 0.35, 2.0);
      const euroY = this.yEuro.filter(pt.y, dtSec, 22.0, 0.35, 2.0);
      const smoothP = this.pressureEnabled ? this.pFilter.filter(pt.p, 0.62) : 0.5;

      this.streamPoints.push({
        x: euroX,
        y: euroY,
        p: smoothP,
        tx: pt.tx,
        ty: pt.ty,
        t: pt.t,
      });

      this.renderPoints = this.streamPoints;
      return this.renderPoints;
    }

    if (rawDist >= 0.05) {
      this.rawPoints.push(pt);
    }

    // 100% — Straight-line mode: live responsive line from start to current pointer
    if (this.smoothness >= 100) {
      const start = this.rawPoints[0];
      this.renderPoints = buildStraightLinePoints(start, pt, this.pressureEnabled);
      return this.renderPoints;
    }

    // 1% to 99% — True instant real-time smoothing while writing!
    // Keeps low smoothness (1-10%) crisp and paper-like while ramping into silky curves at higher values.
    const lastStream = this.streamPoints[this.streamPoints.length - 1];
    const scaledMinDist = Math.max(
      minWorldDeadzone,
      Math.min(1.5, this.params.minDist * 0.65) * Math.min(1, this.invScale)
    );
    if (Math.hypot(pt.x - lastStream.x, pt.y - lastStream.y) < scaledMinDist) {
      return this.renderPoints;
    }

    const rawDt = (pt.t - this.lastT) / 1000;
    const dtSec = rawDt > 0 ? clamp(rawDt, 0.002, 0.06) : 0.008;
    this.lastT = pt.t;

    const euroX = this.xEuro.filter(
      pt.x,
      dtSec,
      Math.max(2.4, this.params.minCutoff),
      Math.max(0.015, this.params.beta),
      1.8
    );
    const euroY = this.yEuro.filter(
      pt.y,
      dtSec,
      Math.max(2.4, this.params.minCutoff),
      Math.max(0.015, this.params.beta),
      1.8
    );

    const liveEma = this.params.emaWeight;
    this.emaX = this.emaX + (euroX - this.emaX) * liveEma;
    this.emaY = this.emaY + (euroY - this.emaY) * liveEma;

    const smoothP = this.pressureEnabled ? this.pFilter.filter(pt.p, 0.55) : 0.5;

    this.streamPoints.push({
      x: this.emaX,
      y: this.emaY,
      p: smoothP,
      tx: pt.tx,
      ty: pt.ty,
      t: pt.t,
    });

    // For dotted/dashed strokes, never re-resample or shift earlier points retroactively;
    // real-time One-Euro + EMA streamPoints stay smooth while keeping every placed dot/dash locked in place.
    if (this.appendOnly) {
      this.renderPoints = this.streamPoints;
      return this.renderPoints;
    }

    if (this.streamPoints.length <= 2) {
      this.renderPoints = this.streamPoints.map((p) => ({ ...p }));
    } else {
      // Live arc-length Gaussian + chord fairing: exact smoothness visible immediately while writing!
      this.renderPoints = applySpatialCurveFairing(this.streamPoints, this.params, true);
    }
    return this.renderPoints;
  }

  /**
   * Finalize stroke on pointer-up while keeping the exact curve the user saw while writing
   * (zero surprise snap/reshaping after lifting the pen).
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
      // Feed final endpoint through the same live path if moved meaningfully
      if (this.smoothness < 100 && this.streamPoints.length > 0) {
        const lastStream = this.streamPoints[this.streamPoints.length - 1];
        if (Math.hypot(endPt.x - lastStream.x, endPt.y - lastStream.y) >= 0.5 * this.invScale) {
          this.addPoint(endPt);
        }
      }
    }

    if (this.rawPoints.length === 0) {
      return { points: [], rawPoints: [] };
    }

    const firstRaw = this.rawPoints[0];
    const lastRaw = this.rawPoints[this.rawPoints.length - 1];

    // 100% — perfectly straight line
    if (this.smoothness >= 100) {
      const straight = buildStraightLinePoints(firstRaw, lastRaw, this.pressureEnabled);
      this.renderPoints = straight;
      return {
        points: straight,
        rawPoints: this.rawPoints.map((p) => ({ ...p })),
      };
    }

    // 0% to 99% — Commit the exact live smoothed stroke; at high smoothness (>55%), anchor final tip smoothly to lastRaw
    if (this.smoothness > 55 && !this.appendOnly && this.streamPoints.length >= 2) {
      const anchoredStream = [...this.streamPoints.slice(0, -1), { ...lastRaw }];
      const committed = applySpatialCurveFairing(anchoredStream, this.params, false);
      this.renderPoints = committed;
      return {
        points: committed,
        rawPoints: this.rawPoints.map((p) => ({ ...p })),
      };
    }

    const committed = this.renderPoints.map((p) => ({ ...p }));
    this.renderPoints = committed;
    return {
      points: committed,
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
