/**
 * Video transition progress, easing, overlap seam window, and frame transform matrix calculator for TDO-CUT.
 * Zero browser/DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, and main thread.
 */

export type TransitionEasing =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'exponentialOut'
  | 'backOut'
  | 'snap';

export type TransitionCategory =
  | 'none'
  | 'dissolve'
  | 'fade'
  | 'slide'
  | 'zoom'
  | 'wipe'
  | 'stylized';

export type TransitionPresetId =
  | 'none'
  | 'cross_dissolve'
  | 'black_fade'
  | 'white_flash'
  | 'slide_left'
  | 'slide_right'
  | 'push_up'
  | 'push_down'
  | 'zoom_in'
  | 'pull_out'
  | 'spin'
  | 'whip_pan'
  | 'wipe_split'
  | 'clock_sweep'
  | 'glitch'
  | 'blur'
  | 'film_burn'
  | 'rgb_split';

export interface TransitionPresetDefinition {
  id: TransitionPresetId;
  label: string;
  category: TransitionCategory;
  defaultDurationSec: number;
  defaultEasing: TransitionEasing;
  defaultIntensity: number;
}

export const TRANSITION_PRESETS: Readonly<Record<TransitionPresetId, TransitionPresetDefinition>> = {
  none: {
    id: 'none',
    label: 'Cut (None)',
    category: 'none',
    defaultDurationSec: 0,
    defaultEasing: 'linear',
    defaultIntensity: 0,
  },
  cross_dissolve: {
    id: 'cross_dissolve',
    label: 'Cross Dissolve',
    category: 'dissolve',
    defaultDurationSec: 0.6,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  black_fade: {
    id: 'black_fade',
    label: 'Dip to Black',
    category: 'fade',
    defaultDurationSec: 0.8,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  white_flash: {
    id: 'white_flash',
    label: 'White Flash',
    category: 'fade',
    defaultDurationSec: 0.45,
    defaultEasing: 'easeOut',
    defaultIntensity: 1,
  },
  slide_left: {
    id: 'slide_left',
    label: 'Slide Left',
    category: 'slide',
    defaultDurationSec: 0.5,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  slide_right: {
    id: 'slide_right',
    label: 'Slide Right',
    category: 'slide',
    defaultDurationSec: 0.5,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  push_up: {
    id: 'push_up',
    label: 'Push Up',
    category: 'slide',
    defaultDurationSec: 0.5,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  push_down: {
    id: 'push_down',
    label: 'Push Down',
    category: 'slide',
    defaultDurationSec: 0.5,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  zoom_in: {
    id: 'zoom_in',
    label: 'Zoom In',
    category: 'zoom',
    defaultDurationSec: 0.5,
    defaultEasing: 'exponentialOut',
    defaultIntensity: 1,
  },
  pull_out: {
    id: 'pull_out',
    label: 'Pull Out',
    category: 'zoom',
    defaultDurationSec: 0.55,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  spin: {
    id: 'spin',
    label: 'Whip Spin',
    category: 'zoom',
    defaultDurationSec: 0.55,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  whip_pan: {
    id: 'whip_pan',
    label: 'Whip Pan',
    category: 'slide',
    defaultDurationSec: 0.35,
    defaultEasing: 'snap',
    defaultIntensity: 1,
  },
  wipe_split: {
    id: 'wipe_split',
    label: 'Center Split Wipe',
    category: 'wipe',
    defaultDurationSec: 0.6,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  clock_sweep: {
    id: 'clock_sweep',
    label: 'Clock Sweep',
    category: 'wipe',
    defaultDurationSec: 0.7,
    defaultEasing: 'linear',
    defaultIntensity: 1,
  },
  glitch: {
    id: 'glitch',
    label: 'Digital Glitch',
    category: 'stylized',
    defaultDurationSec: 0.4,
    defaultEasing: 'snap',
    defaultIntensity: 1,
  },
  blur: {
    id: 'blur',
    label: 'Gaussian Blur Dissolve',
    category: 'stylized',
    defaultDurationSec: 0.6,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  film_burn: {
    id: 'film_burn',
    label: 'Warm Film Burn',
    category: 'stylized',
    defaultDurationSec: 0.65,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
  rgb_split: {
    id: 'rgb_split',
    label: 'RGB Chromatic Split',
    category: 'stylized',
    defaultDurationSec: 0.45,
    defaultEasing: 'easeInOut',
    defaultIntensity: 1,
  },
};

export interface TransitionClipWindow {
  startTime: number;
  duration: number;
}

export type SeamAlignment = 'center' | 'start' | 'end';

export interface OverlapSeamWindowOptions {
  /** Desired transition duration in seconds (default 0.6). */
  requestedDurationSec?: number;
  /** Seam placement relative to the edit cut point (default 'center'). */
  alignment?: SeamAlignment;
  /** Maximum allowed gap between outgoing end and incoming start (default 0.05s). */
  maxGapSec?: number;
  /** Minimum meaningful transition duration in seconds (default 0.05s). */
  minDurationSec?: number;
}

export interface TransitionSeamWindow {
  isValid: boolean;
  reason?: string;
  cutPointSec: number;
  seamStartSec: number;
  seamEndSec: number;
  midpointSec: number;
  durationSec: number;
  maxAllowedDurationSec: number;
  outgoingTailSec: number;
  incomingHeadSec: number;
  clampedByClipBounds: boolean;
}

export interface LayerTransitionTransform {
  opacity: number;
  translateXNorm: number;
  translateYNorm: number;
  scale: number;
  rotationDeg: number;
  blurPx: number;
  brightness: number;
  clipInsetPct: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

export interface TransitionOverlayState {
  flashColor: 'black' | 'white' | 'warm' | null;
  flashAlpha: number;
  rgbSplitPx: number;
  wipeAngleDeg: number;
}

export interface TransitionFrameEvaluation {
  frameIndex: number;
  timeSec: number;
  rawProgress: number;
  easedProgress: number;
  presetId: TransitionPresetId;
  outgoing: LayerTransitionTransform;
  incoming: LayerTransitionTransform;
  overlay: TransitionOverlayState;
}

export interface EvaluateTransitionFramesOptions {
  /** Transition duration in seconds (defaults to preset defaultDurationSec or 0.6). */
  durationSec?: number;
  /** Frame rate used when neither frameCount nor timestampsSec is supplied (default 30). */
  fps?: number;
  /** Explicit number of frames to sample across [0, 1] (inclusive). */
  frameCount?: number;
  /** Explicit timestamps in seconds within [0, durationSec]. Overrides fps/frameCount. */
  timestampsSec?: readonly number[];
  /** Override easing curve. */
  easing?: TransitionEasing;
  /** Effect intensity multiplier (default 1.0, clamped to [0, 2]). */
  intensity?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round4(value: number): number {
  const r = Math.round(value * 10000) / 10000;
  return r === 0 ? 0 : r;
}

export function resolveTransitionPreset(presetId: string): TransitionPresetDefinition {
  const normalized = (presetId || 'cross_dissolve') as TransitionPresetId;
  if (Object.prototype.hasOwnProperty.call(TRANSITION_PRESETS, normalized)) {
    return TRANSITION_PRESETS[normalized];
  }
  return TRANSITION_PRESETS.cross_dissolve;
}

/**
 * Evaluates a normalized easing curve for `t` clamped to `[0, 1]`.
 */
export function evaluateTransitionEasing(t: number, easing: TransitionEasing = 'easeInOut'): number {
  const u = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  switch (easing) {
    case 'linear':
      return u;
    case 'easeIn':
      return u * u * u;
    case 'easeOut': {
      const inv = 1 - u;
      return 1 - inv * inv * inv;
    }
    case 'easeInOut':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'exponentialOut':
      return u === 1 ? 1 : 1 - Math.pow(2, -10 * u);
    case 'backOut': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    }
    case 'snap': {
      // Sigmoid-like sharp mid-cut transition curve
      const k = 10;
      const sig = (x: number) => 1 / (1 + Math.exp(-k * (x - 0.5)));
      const lo = sig(0);
      const hi = sig(1);
      return clamp((sig(u) - lo) / (hi - lo), 0, 1);
    }
    default:
      return u;
  }
}

function defaultLayerTransform(opacity = 1): LayerTransitionTransform {
  return {
    opacity,
    translateXNorm: 0,
    translateYNorm: 0,
    scale: 1,
    rotationDeg: 0,
    blurPx: 0,
    brightness: 1,
    clipInsetPct: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

/**
 * Computes the safe overlap seam window between two adjacent (or already overlapping) timeline clips.
 */
export function computeOverlapSeamWindow(
  outgoingClip: TransitionClipWindow,
  incomingClip: TransitionClipWindow,
  options: OverlapSeamWindowOptions = {}
): TransitionSeamWindow {
  const requested = Number.isFinite(options.requestedDurationSec) ? Math.max(0, options.requestedDurationSec!) : 0.6;
  const alignment: SeamAlignment = options.alignment ?? 'center';
  const maxGapSec = Number.isFinite(options.maxGapSec) ? Math.max(0, options.maxGapSec!) : 0.05;
  const minDurationSec = Number.isFinite(options.minDurationSec) ? Math.max(0.01, options.minDurationSec!) : 0.05;

  const outStart = Number.isFinite(outgoingClip.startTime) ? Math.max(0, outgoingClip.startTime) : 0;
  const outDur = Number.isFinite(outgoingClip.duration) ? Math.max(0, outgoingClip.duration) : 0;
  const inStart = Number.isFinite(incomingClip.startTime) ? Math.max(0, incomingClip.startTime) : 0;
  const inDur = Number.isFinite(incomingClip.duration) ? Math.max(0, incomingClip.duration) : 0;

  const outEnd = outStart + outDur;
  const cutPointSec = round4(outEnd);

  if (outDur < minDurationSec || inDur < minDurationSec) {
    return {
      isValid: false,
      reason: 'Clips are shorter than minimum transition duration.',
      cutPointSec,
      seamStartSec: cutPointSec,
      seamEndSec: cutPointSec,
      midpointSec: cutPointSec,
      durationSec: 0,
      maxAllowedDurationSec: 0,
      outgoingTailSec: 0,
      incomingHeadSec: 0,
      clampedByClipBounds: false,
    };
  }

  const gap = inStart - outEnd;
  if (gap > maxGapSec) {
    return {
      isValid: false,
      reason: `Gap between clips (${round4(gap)}s) exceeds maxGapSec (${maxGapSec}s).`,
      cutPointSec,
      seamStartSec: cutPointSec,
      seamEndSec: cutPointSec,
      midpointSec: cutPointSec,
      durationSec: 0,
      maxAllowedDurationSec: 0,
      outgoingTailSec: 0,
      incomingHeadSec: 0,
      clampedByClipBounds: false,
    };
  }

  // Ensure neither clip loses more than its own length (and max 50% per side when centered).
  const maxAllowed =
    alignment === 'center'
      ? Math.min(outDur, inDur)
      : Math.min(outDur, inDur);

  if (requested <= 0) {
    return {
      isValid: false,
      reason: 'Requested transition duration must be positive.',
      cutPointSec,
      seamStartSec: cutPointSec,
      seamEndSec: cutPointSec,
      midpointSec: cutPointSec,
      durationSec: 0,
      maxAllowedDurationSec: round4(maxAllowed),
      outgoingTailSec: 0,
      incomingHeadSec: 0,
      clampedByClipBounds: false,
    };
  }

  const durationSec = round4(clamp(requested, minDurationSec, maxAllowed));
  const clampedByClipBounds = requested > maxAllowed + 1e-6;

  // Pivot around natural cut midpoint when clips already overlap slightly.
  const naturalPivot = gap < 0 ? (outEnd + inStart) * 0.5 : outEnd;

  let seamStartSec: number;
  let seamEndSec: number;
  if (alignment === 'start') {
    seamStartSec = naturalPivot;
    seamEndSec = seamStartSec + durationSec;
  } else if (alignment === 'end') {
    seamEndSec = naturalPivot;
    seamStartSec = Math.max(outStart, seamEndSec - durationSec);
    seamEndSec = seamStartSec + durationSec;
  } else {
    seamStartSec = Math.max(outStart, naturalPivot - durationSec * 0.5);
    seamEndSec = seamStartSec + durationSec;
  }

  // Clamp within combined span [outStart, inStart + inDur]
  const inEnd = inStart + inDur;
  if (seamEndSec > inEnd) {
    seamEndSec = inEnd;
    seamStartSec = Math.max(outStart, seamEndSec - durationSec);
  }

  const finalDur = round4(Math.max(0, seamEndSec - seamStartSec));
  const midpointSec = round4((seamStartSec + seamEndSec) * 0.5);
  const clampedPivot = clamp(naturalPivot, seamStartSec, seamEndSec);

  return {
    isValid: finalDur >= minDurationSec - 1e-6,
    cutPointSec: round4(clampedPivot),
    seamStartSec: round4(seamStartSec),
    seamEndSec: round4(seamEndSec),
    midpointSec,
    durationSec: finalDur,
    maxAllowedDurationSec: round4(maxAllowed),
    outgoingTailSec: round4(Math.max(0, seamEndSec - clampedPivot)),
    incomingHeadSec: round4(Math.max(0, clampedPivot - seamStartSec)),
    clampedByClipBounds,
  };
}

/**
 * Evaluates outgoing/incoming layer transforms and overlay state at a single normalized progress `t ∈ [0, 1]`.
 */
export function evaluateTransitionAtProgress(
  presetId: string,
  rawProgress: number,
  options: { easing?: TransitionEasing; intensity?: number; frameIndex?: number; timeSec?: number } = {}
): TransitionFrameEvaluation {
  const preset = resolveTransitionPreset(presetId);
  const t = clamp(Number.isFinite(rawProgress) ? rawProgress : 0, 0, 1);
  const easing = options.easing ?? preset.defaultEasing;
  const p = preset.id === 'none' ? (t >= 1 ? 1 : 0) : evaluateTransitionEasing(t, easing);
  const intensity = clamp(
    Number.isFinite(options.intensity) ? options.intensity! : preset.defaultIntensity,
    0,
    2
  );

  const outgoing = defaultLayerTransform(1);
  const incoming = defaultLayerTransform(0);
  const overlay: TransitionOverlayState = {
    flashColor: null,
    flashAlpha: 0,
    rgbSplitPx: 0,
    wipeAngleDeg: 0,
  };

  // Triangular peak at midpoint (0 at ends, 1 at t=0.5) for mid-seam effects (blur, flash, RGB split).
  const midBell = Math.sin(Math.PI * t);

  switch (preset.id) {
    case 'none':
      outgoing.opacity = t < 1 ? 1 : 0;
      incoming.opacity = t >= 1 ? 1 : 0;
      break;

    case 'cross_dissolve':
      outgoing.opacity = round4(1 - p);
      incoming.opacity = round4(p);
      break;

    case 'black_fade':
      outgoing.opacity = t < 0.5 ? round4(1 - evaluateTransitionEasing(t * 2, easing)) : 0;
      incoming.opacity = t >= 0.5 ? round4(evaluateTransitionEasing((t - 0.5) * 2, easing)) : 0;
      overlay.flashColor = 'black';
      overlay.flashAlpha = round4(midBell * intensity);
      break;

    case 'white_flash':
      outgoing.opacity = t < 0.5 ? 1 : 0;
      incoming.opacity = t >= 0.5 ? 1 : 0;
      outgoing.brightness = round4(1 + midBell * 1.4 * intensity);
      incoming.brightness = round4(1 + midBell * 1.4 * intensity);
      overlay.flashColor = 'white';
      overlay.flashAlpha = round4(Math.pow(midBell, 1.3) * intensity);
      break;

    case 'slide_left':
      outgoing.opacity = 1;
      incoming.opacity = 1;
      outgoing.translateXNorm = round4(-p);
      incoming.translateXNorm = round4(1 - p);
      break;

    case 'slide_right':
      outgoing.opacity = 1;
      incoming.opacity = 1;
      outgoing.translateXNorm = round4(p);
      incoming.translateXNorm = round4(-(1 - p));
      break;

    case 'push_up':
      outgoing.opacity = 1;
      incoming.opacity = 1;
      outgoing.translateYNorm = round4(-p);
      incoming.translateYNorm = round4(1 - p);
      break;

    case 'push_down':
      outgoing.opacity = 1;
      incoming.opacity = 1;
      outgoing.translateYNorm = round4(p);
      incoming.translateYNorm = round4(-(1 - p));
      break;

    case 'zoom_in':
      outgoing.opacity = round4(1 - p);
      outgoing.scale = round4(1 + p * 0.85 * intensity);
      incoming.opacity = round4(p);
      incoming.scale = round4(0.65 + 0.35 * p);
      outgoing.blurPx = round4(midBell * 8 * intensity);
      incoming.blurPx = round4((1 - p) * 6 * intensity);
      break;

    case 'pull_out':
      outgoing.opacity = round4(1 - p);
      outgoing.scale = round4(1 - p * 0.45 * intensity);
      incoming.opacity = round4(p);
      incoming.scale = round4(1.45 - 0.45 * p);
      break;

    case 'spin':
      outgoing.opacity = round4(1 - p);
      outgoing.rotationDeg = round4(p * 180 * intensity);
      outgoing.scale = round4(1 - midBell * 0.25);
      incoming.opacity = round4(p);
      incoming.rotationDeg = round4((p - 1) * 180 * intensity);
      incoming.scale = round4(1 - midBell * 0.25);
      outgoing.blurPx = round4(midBell * 10 * intensity);
      incoming.blurPx = round4(midBell * 10 * intensity);
      break;

    case 'whip_pan':
      outgoing.opacity = t < 0.55 ? 1 : 0;
      incoming.opacity = t >= 0.45 ? 1 : 0;
      outgoing.translateXNorm = round4(-p * 1.15);
      incoming.translateXNorm = round4((1 - p) * 1.15);
      outgoing.blurPx = round4(midBell * 18 * intensity);
      incoming.blurPx = round4(midBell * 18 * intensity);
      break;

    case 'wipe_split': {
      outgoing.opacity = 1;
      incoming.opacity = 1;
      const closedPct = round4((1 - p) * 50);
      incoming.clipInsetPct = { top: 0, right: closedPct, bottom: 0, left: closedPct };
      break;
    }

    case 'clock_sweep':
      outgoing.opacity = 1;
      incoming.opacity = round4(p > 0 ? 1 : 0);
      overlay.wipeAngleDeg = round4(p * 360);
      break;

    case 'glitch': {
      const jitter = Math.sin(t * 47.1) * midBell * 0.08 * intensity;
      outgoing.opacity = t < 0.5 ? 1 : round4(Math.max(0, 1 - (p - 0.4) * 1.8));
      incoming.opacity = t >= 0.35 ? round4(Math.min(1, p * 1.25)) : 0;
      outgoing.translateXNorm = round4(jitter);
      incoming.translateXNorm = round4(-jitter);
      overlay.rgbSplitPx = round4(midBell * 16 * intensity);
      break;
    }

    case 'blur':
      outgoing.opacity = round4(1 - p);
      incoming.opacity = round4(p);
      outgoing.blurPx = round4(p * 20 * intensity);
      incoming.blurPx = round4((1 - p) * 20 * intensity);
      break;

    case 'film_burn':
      outgoing.opacity = round4(1 - p);
      incoming.opacity = round4(p);
      outgoing.brightness = round4(1 + midBell * 0.9 * intensity);
      incoming.brightness = round4(1 + midBell * 0.9 * intensity);
      overlay.flashColor = 'warm';
      overlay.flashAlpha = round4(midBell * 0.75 * intensity);
      break;

    case 'rgb_split':
      outgoing.opacity = round4(1 - p);
      incoming.opacity = round4(p);
      overlay.rgbSplitPx = round4(midBell * 22 * intensity);
      break;
  }

  outgoing.opacity = round4(clamp(outgoing.opacity, 0, 1));
  incoming.opacity = round4(clamp(incoming.opacity, 0, 1));
  overlay.flashAlpha = round4(clamp(overlay.flashAlpha, 0, 1));

  return {
    frameIndex: options.frameIndex ?? 0,
    timeSec: round4(options.timeSec ?? 0),
    rawProgress: round4(t),
    easedProgress: round4(clamp(p, 0, 1.5)),
    presetId: preset.id,
    outgoing,
    incoming,
    overlay,
  };
}

/**
 * Evaluates a complete sequence of transition frames across a duration, frame count, or custom timestamp list.
 */
export function evaluateTransitionFrames(
  presetId: string,
  options: EvaluateTransitionFramesOptions = {}
): TransitionFrameEvaluation[] {
  const preset = resolveTransitionPreset(presetId);
  const durationSec = Number.isFinite(options.durationSec)
    ? Math.max(0, options.durationSec!)
    : preset.defaultDurationSec;

  if (options.timestampsSec && options.timestampsSec.length > 0) {
    return options.timestampsSec.map((rawTime, idx) => {
      const timeSec = Number.isFinite(rawTime) ? clamp(rawTime, 0, Math.max(0, durationSec)) : 0;
      const progress = durationSec > 0 ? timeSec / durationSec : 1;
      return evaluateTransitionAtProgress(preset.id, progress, {
        easing: options.easing,
        intensity: options.intensity,
        frameIndex: idx,
        timeSec,
      });
    });
  }

  let frameCount: number;
  if (Number.isFinite(options.frameCount) && options.frameCount! >= 1) {
    frameCount = Math.floor(options.frameCount!);
  } else {
    const fps = Number.isFinite(options.fps) && options.fps! > 0 ? options.fps! : 30;
    frameCount = durationSec <= 0 ? 1 : Math.max(2, Math.round(durationSec * fps) + 1);
  }

  const frames: TransitionFrameEvaluation[] = [];
  for (let i = 0; i < frameCount; i++) {
    const progress = frameCount === 1 ? 1 : i / (frameCount - 1);
    const timeSec = progress * durationSec;
    frames.push(
      evaluateTransitionAtProgress(preset.id, progress, {
        easing: options.easing,
        intensity: options.intensity,
        frameIndex: i,
        timeSec,
      })
    );
  }
  return frames;
}
