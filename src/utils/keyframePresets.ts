export type CubicBezierPoints = readonly [number, number, number, number];

export interface SpringEaseConfig {
  stiffness?: number;
  damping?: number;
  mass?: number;
  initialVelocity?: number;
  durationHintSec?: number;
}

export type EasingSpec =
  | 'linear'
  | 'hold'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'ease_in'
  | 'ease_out'
  | 'ease_in_out'
  | 's_curve'
  | { type: 'cubic-bezier'; points: CubicBezierPoints }
  | { type: 'spring'; config?: SpringEaseConfig };

export interface KeyframePoint {
  id?: string;
  timeOffset: number;
  scale: number;
  posX: number;
  posY: number;
  rotation: number;
  opacity: number;
  volume: number;
  easing: EasingSpec;
}

export interface SampledKeyframeTransform {
  scale: number;
  posX: number;
  posY: number;
  rotation: number;
  opacity: number;
  volume: number;
}

export type KenBurnsDirection =
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up-zoom'
  | 'diagonal-drift';

export interface KenBurnsOptions {
  durationSec: number;
  direction?: KenBurnsDirection;
  startScale?: number;
  endScale?: number;
  panDistancePx?: number;
  easing?: EasingSpec;
  baseOpacity?: number;
  baseVolume?: number;
}

export interface HandheldShakeOptions {
  durationSec: number;
  frequencyHz?: number;
  amplitudePx?: number;
  rotationAmplitudeDeg?: number;
  scalePulsePct?: number;
  seed?: number;
  decayOut?: boolean;
  baseScale?: number;
  baseOpacity?: number;
  baseVolume?: number;
}

export type KeyframePresetCategory = 'camera' | 'motion' | 'shake' | 'reveal' | 'zoom';

export interface KeyframePresetDefinition {
  id: string;
  name: string;
  description: string;
  category: KeyframePresetCategory;
  defaultEasing: EasingSpec;
  recommendedDurationSec: number;
  generate: (durationSec: number, intensity?: number) => KeyframePoint[];
}

const DEFAULT_TRANSFORM: SampledKeyframeTransform = {
  scale: 100,
  posX: 0,
  posY: 0,
  rotation: 0,
  opacity: 100,
  volume: 100,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function roundTo(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

function sampleCubicCoord(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function sampleCubicDerivative(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return (
    3 * inv * inv * p1 +
    6 * inv * u * (p2 - p1) +
    3 * u * u * (1 - p2)
  );
}

/**
 * Evaluates a cubic-bezier timing curve P0=(0,0), P1=(x1,y1), P2=(x2,y2), P3=(1,1)
 * for normalized progress t in [0, 1]. Uses hybrid Newton-Raphson + bisection
 * to guarantee monotonic convergence even with steep slopes.
 */
export function evaluateCubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  epsilon = 1e-6
): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;

  const cx1 = clamp01(x1);
  const cx2 = clamp01(x2);
  const safeEps = Number.isFinite(epsilon) && epsilon > 0 ? epsilon : 1e-6;

  if (cx1 === y1 && cx2 === y2) {
    return t;
  }

  let lo = 0;
  let hi = 1;
  let u = t;

  for (let iter = 0; iter < 16; iter++) {
    const x = sampleCubicCoord(u, cx1, cx2);
    const err = x - t;
    if (Math.abs(err) <= safeEps) {
      break;
    }
    if (err < 0) {
      lo = u;
    } else {
      hi = u;
    }

    const dx = sampleCubicDerivative(u, cx1, cx2);
    const nextNewton = Math.abs(dx) > 1e-7 ? u - err / dx : (lo + hi) * 0.5;
    if (nextNewton > lo && nextNewton < hi) {
      u = nextNewton;
    } else {
      u = (lo + hi) * 0.5;
    }
  }

  return sampleCubicCoord(u, y1, y2);
}

/**
 * Analytical damped harmonic oscillator ease from 0 -> 1 over normalized progress t in [0, 1].
 * Supports underdamped (overshoot), critically damped, and overdamped regimes.
 */
export function evaluateSpringEase(t: number, config: SpringEaseConfig = {}): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;

  const k =
    typeof config.stiffness === 'number' && Number.isFinite(config.stiffness) && config.stiffness > 0
      ? config.stiffness
      : 180;
  const c =
    typeof config.damping === 'number' && Number.isFinite(config.damping) && config.damping >= 0
      ? config.damping
      : 14;
  const m =
    typeof config.mass === 'number' && Number.isFinite(config.mass) && config.mass > 0
      ? config.mass
      : 1;
  const v0 =
    typeof config.initialVelocity === 'number' && Number.isFinite(config.initialVelocity)
      ? config.initialVelocity
      : 0;

  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  // Choose an effective physical horizon so the spring settles cleanly near t = 1
  const naturalHorizon =
    zeta > 0.05 ? Math.max(0.65, Math.min(3.5, 5.5 / (zeta * omega0))) : 1.5;
  const horizonSec =
    typeof config.durationHintSec === 'number' &&
    Number.isFinite(config.durationHintSec) &&
    config.durationHintSec > 0
      ? config.durationHintSec
      : naturalHorizon;

  const tau = t * horizonSec;

  // Displacement from equilibrium x(tau) where x(0) = -1, x'(0) = v0, target x = 0 -> y = 1 + x
  let displacement: number;
  if (zeta < 1 - 1e-6) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const a = -1;
    const b = (v0 + zeta * omega0 * a) / omegaD;
    displacement =
      Math.exp(-zeta * omega0 * tau) *
      (a * Math.cos(omegaD * tau) + b * Math.sin(omegaD * tau));
  } else if (Math.abs(zeta - 1) <= 1e-6) {
    const a = -1;
    const b = v0 + omega0 * a;
    displacement = Math.exp(-omega0 * tau) * (a + b * tau);
  } else {
    const root = omega0 * Math.sqrt(zeta * zeta - 1);
    const r1 = -omega0 * zeta + root;
    const r2 = -omega0 * zeta - root;
    const c2 = (v0 - r1 * -1) / (r2 - r1);
    const c1 = -1 - c2;
    displacement = c1 * Math.exp(r1 * tau) + c2 * Math.exp(r2 * tau);
  }

  const rawY = 1 + displacement;
  // Smooth micro-taper in the final 6% so t=1 hits 1.0000 with C0 continuity
  if (t > 0.94) {
    const blend = (t - 0.94) / 0.06;
    const smoothBlend = blend * blend * (3 - 2 * blend);
    return rawY * (1 - smoothBlend) + smoothBlend;
  }
  return rawY;
}

export function evaluateEasingProgress(t: number, easing: EasingSpec): number {
  const u = clamp01(t);
  if (u <= 0) return 0;
  if (u >= 1) return 1;

  if (typeof easing === 'string') {
    switch (easing) {
      case 'hold':
        return 0;
      case 'ease-in':
      case 'ease_in':
        return evaluateCubicBezier(u, 0.42, 0, 1, 1);
      case 'ease-out':
      case 'ease_out':
        return evaluateCubicBezier(u, 0, 0, 0.58, 1);
      case 'ease-in-out':
      case 'ease_in_out':
      case 's_curve':
        return evaluateCubicBezier(u, 0.42, 0, 0.58, 1);
      case 'linear':
      default:
        return u;
    }
  }

  if (easing.type === 'cubic-bezier') {
    const [x1, y1, x2, y2] = easing.points;
    return evaluateCubicBezier(u, x1, y1, x2, y2);
  }

  if (easing.type === 'spring') {
    return evaluateSpringEase(u, easing.config);
  }

  return u;
}

export interface SampleKeyframeOptions {
  defaults?: Partial<SampledKeyframeTransform>;
  easingSource?: 'destination' | 'origin';
}

export function sampleKeyframeValue(
  keyframes: readonly KeyframePoint[],
  timeOffsetSec: number,
  options: SampleKeyframeOptions | Partial<SampledKeyframeTransform> = {}
): SampledKeyframeTransform {
  const isOptionsObj =
    'defaults' in options || 'easingSource' in options;
  const resolvedDefaults = isOptionsObj
    ? (options as SampleKeyframeOptions).defaults
    : (options as Partial<SampledKeyframeTransform>);
  const easingSource = isOptionsObj
    ? (options as SampleKeyframeOptions).easingSource ?? 'destination'
    : 'destination';

  const base: SampledKeyframeTransform = {
    scale: resolvedDefaults?.scale ?? DEFAULT_TRANSFORM.scale,
    posX: resolvedDefaults?.posX ?? DEFAULT_TRANSFORM.posX,
    posY: resolvedDefaults?.posY ?? DEFAULT_TRANSFORM.posY,
    rotation: resolvedDefaults?.rotation ?? DEFAULT_TRANSFORM.rotation,
    opacity: resolvedDefaults?.opacity ?? DEFAULT_TRANSFORM.opacity,
    volume: resolvedDefaults?.volume ?? DEFAULT_TRANSFORM.volume,
  };

  if (!keyframes || keyframes.length === 0) {
    return base;
  }

  const valid = keyframes
    .filter((k) => Number.isFinite(k.timeOffset))
    .slice()
    .sort((a, b) => a.timeOffset - b.timeOffset);

  if (valid.length === 0) {
    return base;
  }

  const tSec = Number.isFinite(timeOffsetSec) ? timeOffsetSec : 0;

  if (valid.length === 1 || tSec <= valid[0].timeOffset) {
    const first = valid[0];
    return {
      scale: first.scale,
      posX: first.posX,
      posY: first.posY,
      rotation: first.rotation,
      opacity: first.opacity,
      volume: first.volume,
    };
  }

  const last = valid[valid.length - 1];
  if (tSec >= last.timeOffset) {
    return {
      scale: last.scale,
      posX: last.posX,
      posY: last.posY,
      rotation: last.rotation,
      opacity: last.opacity,
      volume: last.volume,
    };
  }

  for (let i = 0; i < valid.length - 1; i++) {
    const a = valid[i];
    const b = valid[i + 1];
    if (tSec >= a.timeOffset && tSec <= b.timeOffset) {
      const span = b.timeOffset - a.timeOffset;
      if (span <= 1e-9) {
        return {
          scale: b.scale,
          posX: b.posX,
          posY: b.posY,
          rotation: b.rotation,
          opacity: b.opacity,
          volume: b.volume,
        };
      }
      const rawProgress = (tSec - a.timeOffset) / span;
      const activeEasing = easingSource === 'origin' ? a.easing : b.easing;
      const eased = evaluateEasingProgress(rawProgress, activeEasing);
      const lerp = (v0: number, v1: number) => roundTo(v0 + (v1 - v0) * eased, 4);
      return {
        scale: lerp(a.scale, b.scale),
        posX: lerp(a.posX, b.posX),
        posY: lerp(a.posY, b.posY),
        rotation: lerp(a.rotation, b.rotation),
        opacity: Math.max(0, Math.min(100, lerp(a.opacity, b.opacity))),
        volume: Math.max(0, Math.min(200, lerp(a.volume, b.volume))),
      };
    }
  }

  return base;
}

export function generateKenBurnsKeyframes(options: KenBurnsOptions): KeyframePoint[] {
  const duration =
    Number.isFinite(options.durationSec) && options.durationSec > 0.05
      ? roundTo(options.durationSec, 4)
      : 0.05;
  const direction = options.direction ?? 'zoom-in';
  const pan =
    typeof options.panDistancePx === 'number' && Number.isFinite(options.panDistancePx)
      ? options.panDistancePx
      : 48;
  const easing = options.easing ?? { type: 'cubic-bezier', points: [0.22, 0.0, 0.25, 1.0] };
  const opacity = options.baseOpacity ?? 100;
  const volume = options.baseVolume ?? 100;

  let startScale = options.startScale ?? 100;
  let endScale = options.endScale ?? 116;
  let startX = 0;
  let endX = 0;
  let startY = 0;
  let endY = 0;

  switch (direction) {
    case 'zoom-out':
      startScale = options.startScale ?? 118;
      endScale = options.endScale ?? 100;
      break;
    case 'pan-left':
      startScale = options.startScale ?? 112;
      endScale = options.endScale ?? 112;
      startX = pan;
      endX = -pan;
      break;
    case 'pan-right':
      startScale = options.startScale ?? 112;
      endScale = options.endScale ?? 112;
      startX = -pan;
      endX = pan;
      break;
    case 'pan-up-zoom':
      startScale = options.startScale ?? 106;
      endScale = options.endScale ?? 118;
      startY = pan * 0.75;
      endY = -pan * 0.75;
      break;
    case 'diagonal-drift':
      startScale = options.startScale ?? 105;
      endScale = options.endScale ?? 118;
      startX = -pan * 0.7;
      endX = pan * 0.7;
      startY = pan * 0.45;
      endY = -pan * 0.45;
      break;
    case 'zoom-in':
    default:
      startScale = options.startScale ?? 100;
      endScale = options.endScale ?? 116;
      break;
  }

  return [
    {
      id: 'kb_start',
      timeOffset: 0,
      scale: roundTo(startScale, 2),
      posX: roundTo(startX, 2),
      posY: roundTo(startY, 2),
      rotation: 0,
      opacity,
      volume,
      easing: 'linear',
    },
    {
      id: 'kb_end',
      timeOffset: duration,
      scale: roundTo(endScale, 2),
      posX: roundTo(endX, 2),
      posY: roundTo(endY, 2),
      rotation: 0,
      opacity,
      volume,
      easing,
    },
  ];
}

function createMulberry32(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateHandheldShakeKeyframes(
  options: HandheldShakeOptions
): KeyframePoint[] {
  const duration =
    Number.isFinite(options.durationSec) && options.durationSec > 0.05
      ? roundTo(options.durationSec, 4)
      : 0.05;
  const frequencyHz =
    typeof options.frequencyHz === 'number' &&
    Number.isFinite(options.frequencyHz) &&
    options.frequencyHz > 0
      ? Math.min(24, options.frequencyHz)
      : 4;
  const amplitudePx =
    typeof options.amplitudePx === 'number' && Number.isFinite(options.amplitudePx)
      ? Math.max(0, options.amplitudePx)
      : 10;
  const rotationAmplitudeDeg =
    typeof options.rotationAmplitudeDeg === 'number' &&
    Number.isFinite(options.rotationAmplitudeDeg)
      ? Math.max(0, options.rotationAmplitudeDeg)
      : 1.4;
  const scalePulsePct =
    typeof options.scalePulsePct === 'number' && Number.isFinite(options.scalePulsePct)
      ? Math.max(0, options.scalePulsePct)
      : 1.8;
  const seed = typeof options.seed === 'number' && Number.isFinite(options.seed) ? options.seed : 42;
  const decayOut = options.decayOut ?? true;
  const baseScale = options.baseScale ?? 104;
  const baseOpacity = options.baseOpacity ?? 100;
  const baseVolume = options.baseVolume ?? 100;

  const rng = createMulberry32(Math.trunc(seed));
  const phaseX1 = rng() * Math.PI * 2;
  const phaseX2 = rng() * Math.PI * 2;
  const phaseY1 = rng() * Math.PI * 2;
  const phaseY2 = rng() * Math.PI * 2;
  const phaseR = rng() * Math.PI * 2;

  const steps = Math.max(2, Math.min(240, Math.round(duration * frequencyHz * 2)));
  const keyframes: KeyframePoint[] = [];

  for (let i = 0; i <= steps; i++) {
    const progress = i / steps;
    const timeOffset = roundTo(progress * duration, 4);

    // Smoothly ramp in over first 10% and optionally settle to zero at the end
    const attack = progress < 0.1 ? progress / 0.1 : 1;
    const release = decayOut && progress > 0.85 ? (1 - progress) / 0.15 : 1;
    const envelope =
      i === steps && decayOut ? 0 : Math.max(0, Math.min(1, attack * release));

    const jitterX = (rng() - 0.5) * 0.3;
    const jitterY = (rng() - 0.5) * 0.3;

    const waveX =
      0.65 * Math.sin(2 * Math.PI * frequencyHz * timeOffset + phaseX1) +
      0.35 * Math.cos(2 * Math.PI * frequencyHz * 1.73 * timeOffset + phaseX2) +
      jitterX;
    const waveY =
      0.65 * Math.cos(2 * Math.PI * frequencyHz * 1.15 * timeOffset + phaseY1) +
      0.35 * Math.sin(2 * Math.PI * frequencyHz * 2.11 * timeOffset + phaseY2) +
      jitterY;
    const waveRot = Math.sin(2 * Math.PI * frequencyHz * 0.85 * timeOffset + phaseR);
    const waveScale = Math.cos(2 * Math.PI * frequencyHz * 0.5 * timeOffset + phaseX1);

    keyframes.push({
      id: `shake_${i}`,
      timeOffset,
      scale: roundTo(baseScale + waveScale * scalePulsePct * envelope, 2),
      posX: roundTo(waveX * amplitudePx * envelope, 2),
      posY: roundTo(waveY * amplitudePx * 0.85 * envelope, 2),
      rotation: roundTo(waveRot * rotationAmplitudeDeg * envelope, 2),
      opacity: baseOpacity,
      volume: baseVolume,
      easing: 'ease_in_out',
    });
  }

  return keyframes;
}

export const KEYFRAME_PRESET_CATALOG: readonly KeyframePresetDefinition[] = [
  {
    id: 'ken-burns-in',
    name: 'Ken Burns Push-In',
    description: 'Smooth cinematic slow zoom-in ideal for talking heads and B-roll photos.',
    category: 'camera',
    defaultEasing: { type: 'cubic-bezier', points: [0.22, 0.0, 0.25, 1.0] },
    recommendedDurationSec: 5,
    generate: (durationSec, intensity = 1) =>
      generateKenBurnsKeyframes({
        durationSec,
        direction: 'zoom-in',
        startScale: 100,
        endScale: 100 + 16 * intensity,
      }),
  },
  {
    id: 'ken-burns-out',
    name: 'Ken Burns Pull-Out',
    description: 'Slow reveal pull-back from tight framing to full scene.',
    category: 'camera',
    defaultEasing: { type: 'cubic-bezier', points: [0.22, 0.0, 0.25, 1.0] },
    recommendedDurationSec: 5,
    generate: (durationSec, intensity = 1) =>
      generateKenBurnsKeyframes({
        durationSec,
        direction: 'zoom-out',
        startScale: 100 + 18 * intensity,
        endScale: 100,
      }),
  },
  {
    id: 'ken-burns-diagonal',
    name: 'Ken Burns Diagonal Drift',
    description: 'Combined subtle zoom and diagonal pan across landscape stills.',
    category: 'camera',
    defaultEasing: { type: 'cubic-bezier', points: [0.25, 0.1, 0.25, 1.0] },
    recommendedDurationSec: 6,
    generate: (durationSec, intensity = 1) =>
      generateKenBurnsKeyframes({
        durationSec,
        direction: 'diagonal-drift',
        panDistancePx: 48 * intensity,
      }),
  },
  {
    id: 'handheld-subtle',
    name: 'Handheld Documentary Micro-Jitter',
    description: 'Organic low-amplitude camera breathing to make static shots feel alive.',
    category: 'shake',
    defaultEasing: 'ease_in_out',
    recommendedDurationSec: 4,
    generate: (durationSec, intensity = 1) =>
      generateHandheldShakeKeyframes({
        durationSec,
        frequencyHz: 2.5,
        amplitudePx: 6 * intensity,
        rotationAmplitudeDeg: 0.7 * intensity,
        scalePulsePct: 1.0 * intensity,
        seed: 101,
      }),
  },
  {
    id: 'handheld-action',
    name: 'Handheld Action Cam',
    description: 'High-energy camera shake with stronger positional and rotational jitter.',
    category: 'shake',
    defaultEasing: 'ease_in_out',
    recommendedDurationSec: 2,
    generate: (durationSec, intensity = 1) =>
      generateHandheldShakeKeyframes({
        durationSec,
        frequencyHz: 7.5,
        amplitudePx: 18 * intensity,
        rotationAmplitudeDeg: 2.8 * intensity,
        scalePulsePct: 3.2 * intensity,
        seed: 707,
      }),
  },
  {
    id: 'spring-pop-in',
    name: 'Spring Pop-In',
    description: 'Snappy bouncy entrance with subtle overshoot for overlays and stickers.',
    category: 'zoom',
    defaultEasing: { type: 'spring', config: { stiffness: 220, damping: 14, mass: 1 } },
    recommendedDurationSec: 0.8,
    generate: (durationSec, intensity = 1) => {
      const dur = Math.max(0.1, durationSec);
      const peak = Math.min(dur, Math.max(0.1, dur * 0.55));
      return [
        {
          id: 'pop_0',
          timeOffset: 0,
          scale: Math.max(10, 100 - 65 * intensity),
          posX: 0,
          posY: roundTo(24 * intensity, 2),
          rotation: 0,
          opacity: 0,
          volume: 100,
          easing: 'linear',
        },
        {
          id: 'pop_1',
          timeOffset: roundTo(peak, 4),
          scale: 100,
          posX: 0,
          posY: 0,
          rotation: 0,
          opacity: 100,
          volume: 100,
          easing: { type: 'spring', config: { stiffness: 220, damping: 14, mass: 1 } },
        },
      ];
    },
  },
  {
    id: 'whip-zoom-in',
    name: 'Whip Zoom Punch',
    description: 'Fast exponential zoom-in punch for beat drops and transitions.',
    category: 'zoom',
    defaultEasing: { type: 'cubic-bezier', points: [0.16, 1, 0.3, 1] },
    recommendedDurationSec: 0.6,
    generate: (durationSec, intensity = 1) => {
      const dur = Math.max(0.1, durationSec);
      return [
        {
          id: 'whip_0',
          timeOffset: 0,
          scale: 100,
          posX: 0,
          posY: 0,
          rotation: 0,
          opacity: 100,
          volume: 100,
          easing: 'linear',
        },
        {
          id: 'whip_1',
          timeOffset: roundTo(dur, 4),
          scale: roundTo(100 + 35 * intensity, 2),
          posX: 0,
          posY: 0,
          rotation: roundTo(2.5 * intensity, 2),
          opacity: 100,
          volume: 100,
          easing: { type: 'cubic-bezier', points: [0.16, 1, 0.3, 1] },
        },
      ];
    },
  },
  {
    id: 'fade-drift-up',
    name: 'Title Fade Drift Up',
    description: 'Gentle upward float with opacity fade-in for captions and lower-thirds.',
    category: 'reveal',
    defaultEasing: { type: 'cubic-bezier', points: [0.19, 1, 0.22, 1] },
    recommendedDurationSec: 1.2,
    generate: (durationSec, intensity = 1) => {
      const dur = Math.max(0.1, durationSec);
      return [
        {
          id: 'drift_0',
          timeOffset: 0,
          scale: 100,
          posX: 0,
          posY: roundTo(32 * intensity, 2),
          rotation: 0,
          opacity: 0,
          volume: 100,
          easing: 'linear',
        },
        {
          id: 'drift_1',
          timeOffset: roundTo(dur * 0.45, 4),
          scale: 100,
          posX: 0,
          posY: 0,
          rotation: 0,
          opacity: 100,
          volume: 100,
          easing: { type: 'cubic-bezier', points: [0.19, 1, 0.22, 1] },
        },
      ];
    },
  },
];
