/**
 * Continuous, strictly monotonic speed-ramp curve integrators for non-linear retiming.
 * Uses C1 cosine-eased segments with exact closed-form analytical integrals so
 * source time mapping is smooth, drift-free, and strictly increasing.
 */

export type SpeedRampPresetId =
  | 'none'
  | 'montage'
  | 'hero'
  | 'bullet'
  | 'jump_cut'
  | 'flash_in'
  | 'flash_out';

export interface SpeedRampPoint {
  /** Normalized position along the output clip timeline [0..1]. */
  progress: number;
  /** Instantaneous playback multiplier (> 0, e.g. 0.35 for slow-mo, 3.0 for speed-up). */
  speed: number;
}

export interface SpeedRampPreset {
  id: string;
  label: string;
  description: string;
  points: SpeedRampPoint[];
}

export type SpeedRampInput = SpeedRampPresetId | SpeedRampPreset | SpeedRampPoint[];

const MIN_SPEED_MULTIPLIER = 0.05;
const MAX_SPEED_MULTIPLIER = 100.0;

export const SPEED_RAMP_PRESETS: Record<SpeedRampPresetId, SpeedRampPreset> = {
  none: {
    id: 'none',
    label: 'Constant 1.0x',
    description: 'Uniform playback speed across the full clip.',
    points: [
      { progress: 0, speed: 1.0 },
      { progress: 1, speed: 1.0 },
    ],
  },
  montage: {
    id: 'montage',
    label: 'Montage',
    description: 'Slow intro, punchy mid-clip acceleration, gentle slow exit.',
    points: [
      { progress: 0, speed: 0.55 },
      { progress: 0.25, speed: 0.65 },
      { progress: 0.45, speed: 2.8 },
      { progress: 0.65, speed: 2.8 },
      { progress: 0.85, speed: 0.65 },
      { progress: 1, speed: 0.55 },
    ],
  },
  hero: {
    id: 'hero',
    label: 'Hero Time',
    description: 'Fast entry into dramatic 0.35x slow-motion centerpiece, fast exit.',
    points: [
      { progress: 0, speed: 2.2 },
      { progress: 0.35, speed: 2.2 },
      { progress: 0.45, speed: 0.35 },
      { progress: 0.68, speed: 0.35 },
      { progress: 0.78, speed: 2.2 },
      { progress: 1, speed: 2.2 },
    ],
  },
  bullet: {
    id: 'bullet',
    label: 'Bullet Time',
    description: 'High-energy 3.2x whip-in, deep action freeze-slow, 3.2x whip-out.',
    points: [
      { progress: 0, speed: 3.2 },
      { progress: 0.25, speed: 2.8 },
      { progress: 0.4, speed: 0.35 },
      { progress: 0.62, speed: 0.35 },
      { progress: 0.76, speed: 3.0 },
      { progress: 1, speed: 3.2 },
    ],
  },
  jump_cut: {
    id: 'jump_cut',
    label: 'Jump Cut Surge',
    description: 'Steady 0.7x beat leading into a rapid 3.2x spike.',
    points: [
      { progress: 0, speed: 0.7 },
      { progress: 0.35, speed: 0.7 },
      { progress: 0.45, speed: 3.2 },
      { progress: 0.55, speed: 3.2 },
      { progress: 0.65, speed: 0.7 },
      { progress: 1, speed: 0.7 },
    ],
  },
  flash_in: {
    id: 'flash_in',
    label: 'Flash In',
    description: 'Rapid 3.0x whip entry easing smoothly down to 0.75x.',
    points: [
      { progress: 0, speed: 3.0 },
      { progress: 0.25, speed: 2.4 },
      { progress: 0.6, speed: 0.8 },
      { progress: 1, speed: 0.75 },
    ],
  },
  flash_out: {
    id: 'flash_out',
    label: 'Flash Out',
    description: 'Smooth 0.75x opening accelerating out into a 3.0x whip exit.',
    points: [
      { progress: 0, speed: 0.75 },
      { progress: 0.4, speed: 0.85 },
      { progress: 0.75, speed: 2.4 },
      { progress: 1, speed: 3.0 },
    ],
  },
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampSpeed(v: number): number {
  if (!Number.isFinite(v)) return 1.0;
  return Math.max(MIN_SPEED_MULTIPLIER, Math.min(MAX_SPEED_MULTIPLIER, v));
}

function resolveNormalizedPoints(input: SpeedRampInput): SpeedRampPoint[] {
  let rawPoints: SpeedRampPoint[];
  if (typeof input === 'string') {
    const preset = SPEED_RAMP_PRESETS[input];
    if (!preset) {
      throw new Error(`Unknown speed ramp preset: "${input}"`);
    }
    rawPoints = preset.points;
  } else if (Array.isArray(input)) {
    rawPoints = input;
  } else if (input && Array.isArray(input.points)) {
    rawPoints = input.points;
  } else {
    throw new Error('Invalid speed ramp curve input');
  }

  if (rawPoints.length === 0) {
    return [
      { progress: 0, speed: 1 },
      { progress: 1, speed: 1 },
    ];
  }

  const cleaned = rawPoints
    .map((pt) => ({
      progress: clamp01(pt.progress),
      speed: clampSpeed(pt.speed),
    }))
    .sort((a, b) => a.progress - b.progress);

  // Deduplicate identical progress values (keep latest sorted entry)
  const deduped: SpeedRampPoint[] = [];
  for (const pt of cleaned) {
    const last = deduped[deduped.length - 1];
    if (last && Math.abs(pt.progress - last.progress) < 1e-7) {
      last.speed = pt.speed;
    } else {
      deduped.push(pt);
    }
  }

  if (deduped[0].progress > 0) {
    deduped.unshift({ progress: 0, speed: deduped[0].speed });
  }
  if (deduped[deduped.length - 1].progress < 1) {
    deduped.push({ progress: 1, speed: deduped[deduped.length - 1].speed });
  }
  return deduped;
}

/**
 * Evaluates instantaneous speed multiplier at normalized timeline progress `u ∈ [0, 1]`
 * using C1-continuous raised-cosine easing between control points.
 */
export function evaluateSpeedMultiplierAtProgress(
  curveOrPreset: SpeedRampInput,
  progress: number
): number {
  const pts = resolveNormalizedPoints(curveOrPreset);
  const u = clamp01(progress);
  if (u <= pts[0].progress) return pts[0].speed;
  if (u >= pts[pts.length - 1].progress) return pts[pts.length - 1].speed;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (u <= p1.progress) {
      const span = p1.progress - p0.progress;
      if (span <= 1e-9) return p1.speed;
      const t = (u - p0.progress) / span;
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);
      return p0.speed + (p1.speed - p0.speed) * eased;
    }
  }

  return pts[pts.length - 1].speed;
}

/**
 * Exact closed-form definite integral ∫_0^u speed(v) dv over normalized progress [0, 1].
 * Strictly monotonically increasing because speed(v) >= MIN_SPEED_MULTIPLIER > 0 everywhere.
 */
export function integrateNormalizedSpeedCurve(
  curveOrPreset: SpeedRampInput,
  progress: number
): number {
  const pts = resolveNormalizedPoints(curveOrPreset);
  const u = clamp01(progress);
  if (u <= 0) return 0;

  let integral = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (u <= p0.progress) break;
    const span = p1.progress - p0.progress;
    if (span <= 1e-9) continue;

    if (u >= p1.progress) {
      // Exact integral of r0 + (r1 - r0)*(0.5 - 0.5*cos(pi*t)) over t in [0, 1] is 0.5*(r0 + r1)*span
      integral += 0.5 * (p0.speed + p1.speed) * span;
    } else {
      const t = (u - p0.progress) / span;
      const delta = p1.speed - p0.speed;
      const antiderivative =
        p0.speed * t + delta * (0.5 * t - (0.5 / Math.PI) * Math.sin(Math.PI * t));
      integral += span * antiderivative;
      break;
    }
  }

  return integral;
}

/**
 * Returns the exact mean speed multiplier ∫_0^1 speed(u) du across the curve.
 */
export function getSpeedCurveAverageMultiplier(curveOrPreset: SpeedRampInput): number {
  return integrateNormalizedSpeedCurve(curveOrPreset, 1.0);
}

/**
 * Estimates output timeline duration (in seconds) required to consume `sourceDurationSec`
 * under the speed curve (and optional uniform `baseSpeed` scale).
 */
export function estimateOutputDurationForSpeedCurve(
  sourceDurationSec: number,
  curveOrPreset: SpeedRampInput,
  baseSpeed = 1.0
): number {
  if (!Number.isFinite(sourceDurationSec) || sourceDurationSec < 0) {
    throw new RangeError(`sourceDurationSec must be non-negative, got ${sourceDurationSec}`);
  }
  if (!Number.isFinite(baseSpeed) || baseSpeed <= 0) {
    throw new RangeError(`baseSpeed must be positive, got ${baseSpeed}`);
  }
  if (sourceDurationSec === 0) return 0;
  const avgMultiplier = Math.max(MIN_SPEED_MULTIPLIER, getSpeedCurveAverageMultiplier(curveOrPreset));
  return sourceDurationSec / (avgMultiplier * baseSpeed);
}

export interface IntegrateSourceTimeOptions {
  /** Starting source media offset in seconds (default 0). */
  sourceInSec?: number;
  /** Additional constant base speed scale applied on top of the curve (default 1.0). */
  baseSpeed?: number;
}

/**
 * Computes the continuous, strictly monotonic source media timestamp (seconds)
 * at a given `timelineSec` within a clip of `timelineDurationSec`.
 */
export function integrateSourceTimeAtTimelineSec(
  timelineSec: number,
  timelineDurationSec: number,
  curveOrPreset: SpeedRampInput,
  options: IntegrateSourceTimeOptions = {}
): number {
  const sourceInSec = options.sourceInSec ?? 0;
  const baseSpeed = options.baseSpeed ?? 1.0;

  if (!Number.isFinite(timelineDurationSec) || timelineDurationSec <= 0) {
    return sourceInSec;
  }
  if (!Number.isFinite(baseSpeed) || baseSpeed <= 0) {
    throw new RangeError(`baseSpeed must be positive, got ${baseSpeed}`);
  }

  const u = clamp01(timelineSec / timelineDurationSec);
  const normalizedSourceElapsed = integrateNormalizedSpeedCurve(curveOrPreset, u);
  return sourceInSec + timelineDurationSec * baseSpeed * normalizedSourceElapsed;
}

/**
 * Reverses a speed-ramp curve in normalized time (`progress -> 1 - progress`),
 * preserving exact average speed multiplier and mirror symmetry.
 */
export function reverseSpeedCurve(curveOrPreset: SpeedRampInput): SpeedRampPreset {
  const pts = resolveNormalizedPoints(curveOrPreset);
  const reversedPoints = pts
    .map((pt) => ({
      progress: Number((1 - pt.progress).toFixed(8)),
      speed: pt.speed,
    }))
    .sort((a, b) => a.progress - b.progress);

  if (typeof curveOrPreset === 'string') {
    const base = SPEED_RAMP_PRESETS[curveOrPreset];
    return {
      id: `${base.id}_reversed`,
      label: `${base.label} (Reversed)`,
      description: `Time-reversed mirror of ${base.label}.`,
      points: reversedPoints,
    };
  }

  if (!Array.isArray(curveOrPreset)) {
    return {
      id: `${curveOrPreset.id}_reversed`,
      label: `${curveOrPreset.label} (Reversed)`,
      description: `Time-reversed mirror of ${curveOrPreset.label}.`,
      points: reversedPoints,
    };
  }

  return {
    id: 'custom_reversed',
    label: 'Custom Curve (Reversed)',
    description: 'Time-reversed mirror of custom speed ramp.',
    points: reversedPoints,
  };
}

/**
 * Computes Fritsch–Carlson monotone cubic Hermite slopes for a sorted list of
 * speed-ramp control points so smooth splines never overshoot or dip below MIN_SPEED_MULTIPLIER.
 */
export function computeMonotoneHermiteSlopes(curveOrPreset: SpeedRampInput): number[] {
  const pts = resolveNormalizedPoints(curveOrPreset);
  const n = pts.length;
  if (n === 0) return [];
  if (n === 1) return [0];

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = Math.max(1e-7, pts[i + 1].progress - pts[i].progress);
    const diff = pts[i + 1].speed - pts[i].speed;
    dx.push(h);
    dy.push(diff);
    m.push(diff / h);
  }

  const slopes = new Array<number>(n).fill(0);
  slopes[0] = m[0];
  slopes[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      slopes[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      slopes[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }

  // Enforce strict overshoot guard (alpha^2 + beta^2 <= 9)
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-9) {
      slopes[i] = 0;
      slopes[i + 1] = 0;
      continue;
    }
    const alpha = slopes[i] / m[i];
    const beta = slopes[i + 1] / m[i];
    const magSq = alpha * alpha + beta * beta;
    if (magSq > 9) {
      const tau = 3 / Math.sqrt(magSq);
      slopes[i] = tau * alpha * m[i];
      slopes[i + 1] = tau * beta * m[i];
    }
  }
  return slopes;
}

/**
 * Slices `[fromProgress, toProgress]` from an existing speed-ramp curve and remaps
 * control points into a standalone `[0, 1]` curve preserving speeds at the cut boundaries.
 */
export function sliceSpeedCurveRange(
  curveOrPreset: SpeedRampInput,
  fromProgress: number,
  toProgress: number
): SpeedRampPoint[] {
  const from = clamp01(fromProgress);
  const to = clamp01(toProgress);
  if (to - from <= 1e-7) {
    const s = evaluateSpeedMultiplierAtProgress(curveOrPreset, from);
    return [
      { progress: 0, speed: s },
      { progress: 1, speed: s },
    ];
  }
  const pts = resolveNormalizedPoints(curveOrPreset);
  const span = to - from;
  const sliced: SpeedRampPoint[] = [
    { progress: 0, speed: evaluateSpeedMultiplierAtProgress(pts, from) },
  ];
  for (const pt of pts) {
    if (pt.progress > from + 1e-6 && pt.progress < to - 1e-6) {
      sliced.push({
        progress: clamp01((pt.progress - from) / span),
        speed: pt.speed,
      });
    }
  }
  sliced.push({ progress: 1, speed: evaluateSpeedMultiplierAtProgress(pts, to) });
  return sliced;
}

/**
 * Splits a speed-ramp curve cleanly at `splitProgress` into two standalone `[0..1]` curves
 * (`left` and `right`) while conserving total integrated source span:
 * `u * avg(left) + (1 - u) * avg(right) ≈ avg(curve)`.
 */
export function splitSpeedCurveAtProgress(
  curveOrPreset: SpeedRampInput,
  splitProgress: number
): {
  left: SpeedRampPoint[];
  right: SpeedRampPoint[];
  leftIntegral: number;
  rightIntegral: number;
  totalIntegral: number;
} {
  const u = Math.max(1e-4, Math.min(1 - 1e-4, clamp01(splitProgress)));
  const totalIntegral = integrateNormalizedSpeedCurve(curveOrPreset, 1.0);
  const leftIntegral = integrateNormalizedSpeedCurve(curveOrPreset, u);
  const rightIntegral = Math.max(0, totalIntegral - leftIntegral);

  const left = sliceSpeedCurveRange(curveOrPreset, 0, u);
  const right = sliceSpeedCurveRange(curveOrPreset, u, 1);

  return {
    left,
    right,
    leftIntegral,
    rightIntegral,
    totalIntegral,
  };
}
