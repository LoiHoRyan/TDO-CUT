import type {
  GlobalAdjustmentLayer,
  MaskShapeType,
  TimelineClip,
  HslChannelColor,
  TransitionPresetType,
  VisualEffectType,
} from './timelineEngine';
import {
  FILTER_CATALOG,
  TRANSITION_CATALOG,
  VISUAL_EFFECT_CATALOG,
} from './visualCatalog';
import { canRenderGlEffect, renderGlEffect } from './glVisualEffects';
import {
  canRenderGlColorPipeline,
  computeBrillianceDelta,
  hasGlColorPipelineWork,
  parseHexColorNormalized,
  renderGlColorPipelineToCanvas,
} from './glColorPipeline';
import type { Cube3dLut } from './lutPresets';
import { applyChromaKeyRgba, normalizeChromaKeyColorHex } from './chromaKeyMath';
import {
  buildMaskPathPoints,
  evaluateMaskBounds,
  type CanvasPathCommand,
  type MaskBoundsResult,
  type MaskGeometryConfig,
  type MaskShapeKind,
} from './maskGeometry';

const FILTER_CSS_MAP: Record<string, string> = Object.fromEntries(
  FILTER_CATALOG.map((f) => [f.id, f.cssFilter === 'none' ? '' : f.cssFilter])
);
const EFFECT_RUNTIME_FAMILY_MAP: Record<string, string> = Object.fromEntries(
  VISUAL_EFFECT_CATALOG.map((fx) => [fx.id, fx.runtimeFamily || fx.id])
);
const EFFECT_CSS_MAP: Record<string, string> = Object.fromEntries(
  VISUAL_EFFECT_CATALOG.filter((fx) => Boolean(fx.cssFilter)).map((fx) => [fx.id, fx.cssFilter!])
);
const TRANSITION_RUNTIME_FAMILY_MAP: Record<string, string> = Object.fromEntries(
  TRANSITION_CATALOG.map((tr) => [tr.id, tr.runtimeFamily || tr.id])
);

function resolveVisualEffectRuntimeFamily(id: string | undefined): string {
  const key = (id || 'none').trim();
  // A shader draws the whole look, so the Canvas 2D camera move and overlay must stay out of the way
  if (canRenderGlEffect(key)) return 'none';
  return EFFECT_RUNTIME_FAMILY_MAP[key] || key;
}

function resolveTransitionRuntimeFamily(id: string | undefined): string {
  const key = (id || 'none').trim();
  return TRANSITION_RUNTIME_FAMILY_MAP[key] || key;
}
// Legacy alias fallbacks
FILTER_CSS_MAP.noir = 'grayscale(100%) contrast(135%) brightness(95%)';
FILTER_CSS_MAP.noir_bw = 'grayscale(100%) contrast(135%) brightness(95%)';
FILTER_CSS_MAP.leica_mono = 'grayscale(100%) contrast(160%) brightness(92%)';
FILTER_CSS_MAP.ilford_hp5 = 'grayscale(100%) contrast(112%) brightness(104%) sepia(8%)';
FILTER_CSS_MAP.silver_selenium = 'grayscale(90%) contrast(128%) hue-rotate(185deg) brightness(98%)';
FILTER_CSS_MAP.food_warm = 'saturate(145%) contrast(108%) sepia(18%)';

/**
 * Parse a standard .cube 1D/3D LUT file into real color grading parameters
 * (brightness, contrast, saturation, warmth, tint) derived from RGB transfer deltas.
 */
export function parseCubeLutToAdjustment(cubeText: string): {
  title: string;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  tint: number;
} {
  let title = 'Custom .CUBE LUT';
  let size = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let minLum = 1;
  let maxLum = 0;
  let satAccum = 0;
  let count = 0;

  const lines = cubeText.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.toUpperCase().startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m && m[1]) title = m[1].trim();
      continue;
    }
    if (line.toUpperCase().startsWith('LUT_3D_SIZE') || line.toUpperCase().startsWith('LUT_1D_SIZE')) {
      const parts = line.split(/\s+/);
      size = Number(parts[1]) || 0;
      continue;
    }
    if (/^[A-Z_]+/i.test(line)) continue;
    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
      const [r, g, b] = parts;
      rSum += r;
      gSum += g;
      bSum += b;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      satAccum += maxC - minC;
      count++;
    }
  }

  if (count === 0) {
    return { title, brightness: 0, contrast: 8, saturation: 12, warmth: 0, tint: 0 };
  }

  const avgR = rSum / count;
  const avgG = gSum / count;
  const avgB = bSum / count;
  const avgLum = (avgR + avgG + avgB) / 3;
  // Compare against neutral 0.5 cube center
  const brightness = Math.max(-45, Math.min(45, Math.round((avgLum - 0.5) * 110)));
  const lumSpan = Math.max(0.2, maxLum - minLum);
  const contrast = Math.max(-35, Math.min(45, Math.round((lumSpan - 0.92) * 85)));
  const avgChroma = satAccum / count;
  const expectedNeutralChroma = size > 0 ? 0.34 : 0.25;
  const saturation = Math.max(-50, Math.min(60, Math.round((avgChroma - expectedNeutralChroma) * 160)));
  const warmth = Math.max(-45, Math.min(45, Math.round((avgR - avgB) * 140)));
  const tint = Math.max(-40, Math.min(40, Math.round((((avgR + avgB) / 2) - avgG) * 130)));

  return { title, brightness, contrast, saturation, warmth, tint };
}

export interface CinematicLutPreset {
  id: 'teal_orange' | 'kodak_2383' | 'fuji_eterna' | 'bleach_bypass' | 'cyber_neon' | 'warm_film';
  label: string;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  tint: number;
  swatchHex: string;
}

export const CINEMATIC_LUT_LOOKS: CinematicLutPreset[] = [
  { id: 'teal_orange', label: 'Teal & Orange', brightness: 2, contrast: 18, saturation: 16, warmth: 12, tint: -8, swatchHex: '#0EA5E9' },
  { id: 'kodak_2383', label: 'Kodak 2383 Print', brightness: 0, contrast: 22, saturation: 12, warmth: 10, tint: 4, swatchHex: '#F59E0B' },
  { id: 'fuji_eterna', label: 'Fuji Eterna', brightness: 4, contrast: 6, saturation: -8, warmth: -4, tint: -6, swatchHex: '#10B981' },
  { id: 'bleach_bypass', label: 'Bleach Bypass', brightness: -4, contrast: 32, saturation: -32, warmth: -6, tint: 2, swatchHex: '#94A3B8' },
  { id: 'cyber_neon', label: 'Cyber Neon', brightness: 0, contrast: 20, saturation: 28, warmth: -18, tint: 22, swatchHex: '#EC4899' },
  { id: 'warm_film', label: 'Warm Sunset 35mm', brightness: 5, contrast: 10, saturation: 14, warmth: 24, tint: -4, swatchHex: '#FB7185' },
];

/**
 * Generates an industry-standard Adobe/DaVinci `.cube` 3D LUT text file from a studio look preset.
 */
export function generateCinematicCubeLut(
  lookId: CinematicLutPreset['id'],
  size: number = 9
): string {
  const preset = CINEMATIC_LUT_LOOKS.find((l) => l.id === lookId) || CINEMATIC_LUT_LOOKS[0];
  const n = Math.max(2, Math.min(33, Math.round(size)));
  const briShift = preset.brightness / 200;
  const conScale = 1 + preset.contrast / 120;
  const satScale = 1 + preset.saturation / 100;
  const warmShift = preset.warmth / 260;
  const tintShift = preset.tint / 260;

  const lines: string[] = [
    `TITLE "TDOCUT - ${preset.label}"`,
    `LUT_3D_SIZE ${n}`,
    `DOMAIN_MIN 0.0 0.0 0.0`,
    `DOMAIN_MAX 1.0 1.0 1.0`,
  ];

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  for (let bIdx = 0; bIdx < n; bIdx++) {
    const b0 = bIdx / (n - 1);
    for (let gIdx = 0; gIdx < n; gIdx++) {
      const g0 = gIdx / (n - 1);
      for (let rIdx = 0; rIdx < n; rIdx++) {
        const r0 = rIdx / (n - 1);
        let r = (r0 - 0.5) * conScale + 0.5 + briShift + warmShift + tintShift * 0.5;
        let g = (g0 - 0.5) * conScale + 0.5 + briShift - tintShift;
        let b = (b0 - 0.5) * conScale + 0.5 + briShift - warmShift + tintShift * 0.5;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = luma + (r - luma) * satScale;
        g = luma + (g - luma) * satScale;
        b = luma + (b - luma) * satScale;
        lines.push(`${clamp01(r).toFixed(6)} ${clamp01(g).toFixed(6)} ${clamp01(b).toFixed(6)}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Find an active Track 3 Adjustment Layer clip ("Adjustment: ...") at the current timeline time.
 */
export function findActiveAdjustmentLayerClip(
  clips: TimelineClip[],
  timeSec: number,
  trackHidden?: Record<number, boolean>
): TimelineClip | null {
  return (
    clips.find(
      (c) =>
        !c.disabled &&
        !trackHidden?.[c.trackIndex] &&
        c.trackIndex >= 3 &&
        c.name.startsWith('Adjustment:') &&
        timeSec >= c.startTime &&
        timeSec <= c.startTime + c.duration
    ) || null
  );
}

/**
 * Build unified CSS canvas filter string from clip properties, Global Adjustments,
 * Track 3 Adjustment Layers, and all 20+ Filter Catalog presets.
 */
export function buildClipCanvasFilterString(
  clip: TimelineClip,
  globalAdjustments?: GlobalAdjustmentLayer | null,
  track3AdjustClip?: TimelineClip | null,
  overrideFilterPreset?: string,
  overrideVisualEffect?: string
): string {
  const gBri = (globalAdjustments?.enabled ? globalAdjustments.brightness : 0) + (track3AdjustClip?.brightness || 0);
  const gCon = (globalAdjustments?.enabled ? globalAdjustments.contrast : 0) + (track3AdjustClip?.contrast || 0);
  const gSat = (globalAdjustments?.enabled ? globalAdjustments.saturation : 0) + (track3AdjustClip?.saturation || 0);
  const gWarmth = (globalAdjustments?.enabled ? globalAdjustments.warmth : 0) + (track3AdjustClip?.warmth || 0);
  const gSharpen = (globalAdjustments?.enabled ? globalAdjustments.sharpen : 0) + (track3AdjustClip?.sharpen || 0);

  const totalSharpen = (clip.sharpen || 0) + gSharpen + (clip.aiUpscale ? 30 : 0);
  const sharpenContrastBoost = Math.min(22, totalSharpen * 0.18);
  const sharpenSatBoost = Math.min(12, totalSharpen * 0.08);

  const highlightLift = ((clip.highlight || 0) + (track3AdjustClip?.highlight || 0)) * 0.18;
  const shadowLift = ((clip.shadow || 0) + (track3AdjustClip?.shadow || 0)) * 0.14;
  const bri =
    100 +
    (clip.brightness || 0) +
    (clip.retouchBrighten || clip.faceBrighten || 0) * 0.25 +
    (clip.hslBri || 0) * 0.4 +
    highlightLift +
    shadowLift * 0.6 +
    gBri;

  const hlConDelta = ((clip.highlight || 0) - (clip.shadow || 0)) * 0.15;
  const flickerConOffset = clip.removeFlicker ? -4 : 0;
  const flickerBriOffset = clip.removeFlicker ? 2 : 0;
  const con = 100 + (clip.contrast || 0) + gCon + sharpenContrastBoost + hlConDelta + flickerConOffset;
  const sat = 100 + (clip.saturation || 0) + (clip.hslSat || 0) * 0.5 + gSat + sharpenSatBoost;
  const warmth = (clip.warmth || 0) + gWarmth;
  const tint = (clip.tint || 0) + (track3AdjustClip?.tint || 0);
  const hslHue = (clip.hslHue || 0) + tint * 0.45;
  const motionBlurVal = clip.motionBlur ?? clip.motionBlurAmount ?? 0;

  const filterKey = overrideFilterPreset || clip.filterPreset || track3AdjustClip?.filterPreset || 'none';
  const presetCss = FILTER_CSS_MAP[filterKey] || '';
  const rawEffFx = overrideVisualEffect || clip.visualEffect || 'none';
  const effFx = resolveVisualEffectRuntimeFamily(rawEffFx);
  const catalogFxCss = canRenderGlEffect(rawEffFx) ? '' : EFFECT_CSS_MAP[rawEffFx] || '';

  const blurFilter = clip.blurBg
    ? 'blur(3px)'
    : effFx === 'mosaic_blur' || effFx === 'blur_dream'
    ? effFx === 'blur_dream'
      ? catalogFxCss || 'blur(2.4px) brightness(1.08) saturate(1.18)'
      : 'blur(6px)'
    : effFx === 'sketch_pencil'
    ? 'grayscale(100%) contrast(215%) brightness(128%)'
    : effFx === 'anamorphic_flare'
    ? 'contrast(108%) saturate(116%) brightness(105%)'
    : effFx === 'vhs_tracking'
    ? 'contrast(118%) saturate(126%) hue-rotate(-6deg)'
    : effFx === 'film_gate'
    ? 'contrast(112%) sepia(14%) saturate(108%)'
    : catalogFxCss
    ? catalogFxCss
    : motionBlurVal > 0
    ? `blur(${(motionBlurVal * 0.04).toFixed(1)}px)`
    : '';

  const sepiaWarmth =
    warmth > 0
      ? `sepia(${Math.min(60, warmth)}%)`
      : warmth < 0
      ? `hue-rotate(${(warmth * 0.8).toFixed(1)}deg)`
      : '';
  const hueFilter = Math.abs(hslHue) >= 0.5 ? `hue-rotate(${hslHue.toFixed(1)}deg)` : '';

  const effectiveBri = bri + flickerBriOffset;
  return [
    Math.abs(effectiveBri - 100) >= 0.5 ? `brightness(${Math.max(10, effectiveBri).toFixed(1)}%)` : '',
    Math.abs(con - 100) >= 0.5 ? `contrast(${Math.max(10, con).toFixed(1)}%)` : '',
    Math.abs(sat - 100) >= 0.5 ? `saturate(${Math.max(0, sat).toFixed(1)}%)` : '',
    sepiaWarmth,
    hueFilter,
    presetCss,
    blurFilter,
  ]
    .filter(Boolean)
    .join(' ');
}

export type ClipMaskConfigInput = Partial<
  Pick<
    TimelineClip,
    | 'maskType'
    | 'maskInvert'
    | 'maskFeather'
    | 'maskCenterX'
    | 'maskCenterY'
    | 'maskWidth'
    | 'maskHeight'
    | 'maskRotation'
    | 'maskCornerRadius'
  >
>;

/**
 * Translates a `TimelineClip`'s mask properties into a normalized `MaskGeometryConfig`
 * compatible with `maskGeometry.ts` (`buildMaskPathPoints` & `evaluateMaskBounds`).
 */
export function buildClipMaskGeometryConfig(
  maskTypeInput: MaskShapeType | string | undefined,
  maskInvertInput: boolean = false,
  clip?: ClipMaskConfigInput,
  compensateFlip?: { flipH?: boolean; flipV?: boolean }
): MaskGeometryConfig {
  const rawType = (maskTypeInput || clip?.maskType || 'none').trim();
  if (!rawType || rawType === 'none' || rawType === 'mirror') {
    return { shape: 'none', invert: false, feather: 0 };
  }

  let shape: MaskShapeKind = 'none';
  let defaultW = 0.72;
  let defaultH = 0.72;
  let defaultRot = 0;
  let defaultCorner = 0;

  switch (rawType) {
    case 'circle':
      shape = 'circle';
      defaultW = 0.76;
      defaultH = 0.76;
      break;
    case 'ellipse':
      shape = 'ellipse';
      defaultW = 0.8;
      defaultH = 0.56;
      break;
    case 'rectangle':
      shape = 'rectangle';
      defaultW = 0.72;
      defaultH = 0.72;
      defaultCorner = 0.04;
      break;
    case 'split':
      // Left-half divider by default (-90deg linear half-plane through center), rotatable 360deg
      shape = 'linear';
      defaultRot = -90;
      break;
    case 'linear':
      // Top-half divider by default (0deg linear half-plane through center), rotatable 360deg
      shape = 'linear';
      defaultRot = 0;
      break;
    case 'filmstrip':
      // Wide cinema band mask from maskGeometry 'split' shape
      shape = 'split';
      defaultW = 1.0;
      defaultH = 0.64;
      break;
    case 'star':
      shape = 'star';
      defaultW = 0.84;
      defaultH = 0.84;
      break;
    case 'heart':
      shape = 'heart';
      defaultW = 0.76;
      defaultH = 0.76;
      break;
    default:
      return { shape: 'none', invert: false, feather: 0 };
  }

  let centerX = Number.isFinite(clip?.maskCenterX) ? Number(clip!.maskCenterX) : 0.5;
  let centerY = Number.isFinite(clip?.maskCenterY) ? Number(clip!.maskCenterY) : 0.5;
  const width = Number.isFinite(clip?.maskWidth) ? Number(clip!.maskWidth) : defaultW;
  const height = Number.isFinite(clip?.maskHeight) ? Number(clip!.maskHeight) : defaultH;
  let rotationDeg = Number.isFinite(clip?.maskRotation)
    ? defaultRot + Number(clip!.maskRotation)
    : defaultRot;
  const cornerRadius = Number.isFinite(clip?.maskCornerRadius)
    ? Number(clip!.maskCornerRadius)
    : defaultCorner;
  const feather = Number.isFinite(clip?.maskFeather) ? Math.max(0, Number(clip!.maskFeather)) : 0;
  const invert = Boolean(maskInvertInput ?? clip?.maskInvert);

  if (compensateFlip?.flipH) {
    centerX = 1 - centerX;
    rotationDeg = -rotationDeg;
  }
  if (compensateFlip?.flipV) {
    centerY = 1 - centerY;
    rotationDeg = 180 - rotationDeg;
  }

  return {
    shape,
    centerX,
    centerY,
    width,
    height,
    rotationDeg,
    cornerRadius,
    feather,
    invert,
  };
}

export function evaluateClipMaskSummary(
  clip: ClipMaskConfigInput,
  canvasWidth = 1920,
  canvasHeight = 1080
): MaskBoundsResult {
  const cfg = buildClipMaskGeometryConfig(clip.maskType, Boolean(clip.maskInvert), clip);
  return evaluateMaskBounds(cfg, canvasWidth, canvasHeight);
}

function traceMaskCommandsToContext(
  ctx: CanvasRenderingContext2D,
  commands: readonly CanvasPathCommand[],
  offsetX = 0,
  offsetY = 0
): void {
  for (const cmd of commands) {
    switch (cmd.type) {
      case 'moveTo':
        ctx.moveTo(cmd.x + offsetX, cmd.y + offsetY);
        break;
      case 'lineTo':
        ctx.lineTo(cmd.x + offsetX, cmd.y + offsetY);
        break;
      case 'bezierCurveTo':
        ctx.bezierCurveTo(
          cmd.cp1x + offsetX,
          cmd.cp1y + offsetY,
          cmd.cp2x + offsetX,
          cmd.cp2y + offsetY,
          cmd.x + offsetX,
          cmd.y + offsetY
        );
        break;
      case 'closePath':
        ctx.closePath();
        break;
    }
  }
}

/**
 * Draw true geometric clip mask path (circle, ellipse, rectangle, split, linear, filmstrip, star, heart)
 * backed directly by `maskGeometry.ts` (`buildMaskPathPoints`).
 */
export function applyMaskClipToContext(
  ctx: CanvasRenderingContext2D,
  maskType: MaskShapeType | string | undefined,
  w: number,
  h: number,
  _dpiScale: number = 1,
  maskInvert: boolean = false,
  clipConfig?: ClipMaskConfigInput,
  offsetX: number = 0,
  offsetY: number = 0
): void {
  if (!maskType || maskType === 'none' || maskType === 'mirror') return;
  if (w <= 0 || h <= 0) return;

  const cfg = buildClipMaskGeometryConfig(maskType, maskInvert, clipConfig);
  if (cfg.shape === 'none') return;

  const pathRes = buildMaskPathPoints(cfg, w, h);
  if (pathRes.commands.length === 0) return;

  ctx.beginPath();
  if (cfg.invert) {
    ctx.rect(offsetX, offsetY, w, h);
  }
  traceMaskCommandsToContext(ctx, pathRes.commands, offsetX, offsetY);
  ctx.clip(cfg.invert ? 'evenodd' : 'nonzero');
}

const featheredMaskContentCanvases: Record<'main' | 'pip', HTMLCanvasElement | null> = {
  main: null,
  pip: null,
};
const featheredMaskMatteCanvases: Record<'main' | 'pip', HTMLCanvasElement | null> = {
  main: null,
  pip: null,
};

/**
 * Applies a soft Gaussian-feathered geometric mask (`maskFeather > 0`) on an isolated offscreen canvas
 * using `buildMaskPathPoints` & `evaluateMaskBounds` from `maskGeometry.ts`.
 * Returns `null` when no feathered mask is active so callers can use fast direct vector clipping.
 */
export function applyFeatheredMaskToOffscreenCanvas(
  source: CanvasImageSource,
  targetW: number,
  targetH: number,
  clip: ClipMaskConfigInput,
  slot: 'main' | 'pip' = 'main',
  compensateFlip?: { flipH?: boolean; flipV?: boolean }
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || targetW <= 0 || targetH <= 0) return null;
  const maskType = clip.maskType;
  if (!maskType || maskType === 'none' || maskType === 'mirror') return null;
  const featherVal = Number(clip.maskFeather ?? 0);
  if (!Number.isFinite(featherVal) || featherVal <= 0) return null;

  const maxWorkW = 1280;
  const scale = targetW > maxWorkW ? maxWorkW / targetW : 1;
  const cw = Math.max(2, Math.round(targetW * scale));
  const ch = Math.max(2, Math.round(targetH * scale));

  const cfg = buildClipMaskGeometryConfig(maskType, Boolean(clip.maskInvert), clip, compensateFlip);
  if (cfg.shape === 'none') return null;

  const bounds = evaluateMaskBounds(cfg, cw, ch);
  const pathRes = buildMaskPathPoints(cfg, cw, ch);
  if (pathRes.commands.length === 0) return null;

  let contentCanvas = featheredMaskContentCanvases[slot];
  if (!contentCanvas) {
    contentCanvas = document.createElement('canvas');
    featheredMaskContentCanvases[slot] = contentCanvas;
  }
  if (contentCanvas.width !== cw || contentCanvas.height !== ch) {
    contentCanvas.width = cw;
    contentCanvas.height = ch;
  }

  let matteCanvas = featheredMaskMatteCanvases[slot];
  if (!matteCanvas) {
    matteCanvas = document.createElement('canvas');
    featheredMaskMatteCanvases[slot] = matteCanvas;
  }
  if (matteCanvas.width !== cw || matteCanvas.height !== ch) {
    matteCanvas.width = cw;
    matteCanvas.height = ch;
  }

  const contentCtx = contentCanvas.getContext('2d');
  const matteCtx = matteCanvas.getContext('2d');
  if (!contentCtx || !matteCtx) return null;

  try {
    const blurPx = Math.max(0.5, bounds.featherPx);
    matteCtx.save();
    matteCtx.globalCompositeOperation = 'source-over';
    matteCtx.filter = 'none';
    matteCtx.clearRect(0, 0, cw, ch);

    if (cfg.invert) {
      // Fill full frame opaque, then punch out the blurred shape so outer canvas edges have zero blur halo
      matteCtx.fillStyle = '#FFFFFF';
      matteCtx.fillRect(0, 0, cw, ch);
      matteCtx.globalCompositeOperation = 'destination-out';
      matteCtx.filter = `blur(${blurPx.toFixed(2)}px)`;
      matteCtx.beginPath();
      traceMaskCommandsToContext(matteCtx, pathRes.commands);
      matteCtx.fill();
    } else {
      matteCtx.fillStyle = '#FFFFFF';
      matteCtx.filter = `blur(${blurPx.toFixed(2)}px)`;
      matteCtx.beginPath();
      traceMaskCommandsToContext(matteCtx, pathRes.commands);
      matteCtx.fill();
    }
    matteCtx.restore();

    contentCtx.save();
    contentCtx.globalCompositeOperation = 'source-over';
    contentCtx.clearRect(0, 0, cw, ch);
    contentCtx.drawImage(source, 0, 0, cw, ch);
    contentCtx.globalCompositeOperation = 'destination-in';
    contentCtx.drawImage(matteCanvas, 0, 0, cw, ch);
    contentCtx.restore();

    return contentCanvas;
  } catch {
    return null;
  }
}

/**
 * Draw tint, highlight/shadow, relight, and vignette overlays consistently on Preview and Export.
 */
export function renderColorAndVignetteOverlays(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  globalAdjustments: GlobalAdjustmentLayer | null | undefined,
  track3AdjustClip: TimelineClip | null | undefined,
  w: number,
  h: number,
  skipGpuRelight: boolean = canRenderGlColorPipeline() && hasGlColorPipelineWork(clip, track3AdjustClip)
): void {
  const tint = (clip.tint || 0) + (track3AdjustClip?.tint || 0);
  if (Math.abs(tint) >= 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle =
      tint > 0
        ? `rgba(236, 72, 153, ${Math.min(0.32, tint / 260).toFixed(3)})`
        : `rgba(16, 185, 129, ${Math.min(0.32, Math.abs(tint) / 260).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (!skipGpuRelight && clip.relightEnabled && clip.relightMode && clip.relightMode !== 'none') {
    ctx.save();
    const amt = Math.max(0.15, Math.min(0.85, (clip.relightIntensity ?? 60) / 100));
    const angleRad = ((clip.relightAngleDeg ?? -45) * Math.PI) / 180;
    const dx = Math.cos(angleRad) * (w * 0.5);
    const dy = Math.sin(angleRad) * (h * 0.5);
    const grad = ctx.createLinearGradient(w * 0.5 - dx, h * 0.5 - dy, w * 0.5 + dx, h * 0.5 + dy);
    const defaultKeyRgb: [number, number, number] =
      clip.relightMode === 'cool'
        ? [0.22, 0.74, 0.97]
        : clip.relightMode === 'neon_dual'
        ? [0.0, 0.79, 0.88]
        : [0.98, 0.45, 0.09];
    const [kr, kg, kb] = parseHexColorNormalized(clip.relightKeyColor, defaultKeyRgb);
    const kStr = `${Math.round(kr * 255)}, ${Math.round(kg * 255)}, ${Math.round(kb * 255)}`;
    grad.addColorStop(0, `rgba(${kStr}, ${amt.toFixed(2)})`);
    if (clip.relightFillColor || clip.relightMode === 'neon_dual') {
      const [fr, fg, fb] = parseHexColorNormalized(clip.relightFillColor, [0.93, 0.28, 0.6]);
      const fStr = `${Math.round(fr * 255)}, ${Math.round(fg * 255)}, ${Math.round(fb * 255)}`;
      grad.addColorStop(1, `rgba(${fStr}, ${(amt * 0.75).toFixed(2)})`);
    } else {
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    if ((clip.relightSpot ?? 0) > 2) {
      const spotAlpha = Math.min(0.65, amt * ((clip.relightSpot ?? 0) / 100));
      const spotGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.05, w * 0.5, h * 0.48, Math.max(w, h) * 0.45);
      spotGrad.addColorStop(0, `rgba(${kStr}, ${spotAlpha.toFixed(2)})`);
      spotGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  const totalVignette =
    (clip.vignette || 0) +
    (globalAdjustments?.enabled ? globalAdjustments.vignette : 0) +
    (track3AdjustClip?.vignette || 0);
  if (Math.abs(totalVignette) > 0.001) {
    const innerR = Math.min(w, h) * 0.25;
    const outerR = Math.hypot(w / 2, h / 2);
    const rad = ctx.createRadialGradient(w / 2, h / 2, innerR, w / 2, h / 2, outerR);
    const color = totalVignette > 0 ? '0,0,0' : '255,255,255';
    const alpha = Math.min(0.92, Math.abs(totalVignette) / 100);
    rad.addColorStop(0, `rgba(${color},0)`);
    rad.addColorStop(1, `rgba(${color},${alpha})`);
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }
}

export { computeAnimationTransform, type FrameAnimTransform } from './clipAnimations';

/**
 * Compute camera-transform offsets caused by Visual Effects (shake, zoom_pulse, ken_burns, etc.).
 */
export function computeVisualEffectCameraTransform(
  effectiveVisualEffect: VisualEffectType | string,
  playheadSec: number,
  clipElapsed: number,
  clipDuration: number,
  w: number,
  h: number
): { offsetX: number; offsetY: number; scaleMult: number } {
  let offsetX = 0;
  let offsetY = 0;
  let scaleMult = 1;
  const fx = resolveVisualEffectRuntimeFamily(effectiveVisualEffect);

  if (fx === 'shake') {
    offsetX += Math.sin((playheadSec + 0.2) * 42) * (w * 0.022);
    offsetY += Math.cos((playheadSec + 0.2) * 37) * (h * 0.022);
  } else if (fx === 'bass_impact' || fx === 'zoom_pulse') {
    const freq = fx === 'zoom_pulse' ? 10 : 14;
    const pulse = Math.abs(Math.sin((playheadSec + 0.25) * freq));
    scaleMult *= 1 + pulse * 0.16;
  } else if (fx === 'ken_burns') {
    const progress = Math.min(1, (clipElapsed + 0.4) / Math.max(0.5, clipDuration));
    scaleMult *= 1 + progress * 0.24;
  } else if (fx === 'dolly_zoom') {
    scaleMult *= 1.18 - Math.sin((playheadSec + 0.3) * 3.5) * 0.12;
  } else if (fx === 'anamorphic_flare') {
    offsetX += Math.sin((playheadSec + 0.15) * 2.2) * (w * 0.008);
    scaleMult *= 1.035;
  } else if (fx === 'vhs_tracking') {
    offsetX += (Math.sin(playheadSec * 57) > 0.78 ? 1 : -0.3) * (w * 0.011);
    offsetY += Math.cos(playheadSec * 19) * (h * 0.004);
  } else if (fx === 'film_gate') {
    const weave = Math.sin(playheadSec * 7.5) * (w * 0.003);
    offsetX += weave;
    scaleMult *= 1.045;
  }

  return { offsetX, offsetY, scaleMult };
}

export interface TransitionFrameState {
  outAlpha: number;
  outOffsetX: number;
  outOffsetY: number;
  outScale: number;
  outRotDeg: number;
  inAlpha: number;
  inOffsetX: number;
  inOffsetY: number;
  inScale: number;
  inRotDeg: number;
  clipMode:
    | 'none'
    | 'wipe_split'
    | 'split_horizontal'
    | 'curtain_open'
    | 'diagonal_wipe'
    | 'diamond_wipe'
    | 'iris_circle'
    | 'blinds_venetian'
    | 'clock_sweep';
}

/**
 * Unified Dual-Clip Transition state calculator covering all 36+ studio transitions.
 */
export function computeTransitionFrameState(
  rawType: TransitionPresetType | string,
  p: number,
  w: number,
  h: number,
  playheadSec: number,
  hasOutgoing: boolean
): TransitionFrameState {
  const tType = resolveTransitionRuntimeFamily(rawType);
  const state: TransitionFrameState = {
    outAlpha: 1,
    outOffsetX: 0,
    outOffsetY: 0,
    outScale: 1,
    outRotDeg: 0,
    inAlpha: 1,
    inOffsetX: 0,
    inOffsetY: 0,
    inScale: 1,
    inRotDeg: 0,
    clipMode: 'none',
  };

  if (tType === 'overlay' || tType === 'cross_dissolve') {
    state.inAlpha = p;
  } else if (tType === 'mix_blur' || tType === 'bokeh_fade') {
    state.inAlpha = p;
    state.outScale = 1 + (1 - p) * 0.04;
    state.inScale = 1.06 - p * 0.06;
  } else if (tType === 'black_fade') {
    state.outAlpha = p < 0.5 ? Math.max(0, 1 - p * 2) : 0;
    state.inAlpha = p < 0.5 ? 0 : Math.min(1, (p - 0.5) * 2);
  } else if (
    tType === 'white_flash' ||
    tType === 'light_flash' ||
    tType === 'flash_cut' ||
    tType === 'light_leak' ||
    tType === 'film_burn' ||
    tType === 'flare_wipe'
  ) {
    state.inAlpha = hasOutgoing ? Math.min(1, p * 1.15) : p;
  } else if (tType === 'slide' || tType === 'slide_left') {
    state.outOffsetX = -p * w;
    state.inOffsetX = (1 - p) * w * (hasOutgoing ? 1.0 : 0.55);
  } else if (tType === 'slide_right') {
    state.outOffsetX = p * w;
    state.inOffsetX = -(1 - p) * w * (hasOutgoing ? 1.0 : 0.55);
  } else if (tType === 'push_up') {
    state.outOffsetY = -p * h;
    state.inOffsetY = (1 - p) * h * (hasOutgoing ? 1.0 : 0.55);
  } else if (tType === 'push_down') {
    state.outOffsetY = p * h;
    state.inOffsetY = -(1 - p) * h * (hasOutgoing ? 1.0 : 0.55);
  } else if (tType === 'whip_pan') {
    state.outOffsetX = -p * w;
    state.inOffsetX = (1 - p) * w * 0.85;
    state.inScale = 1.08;
  } else if (tType === 'whip_pan_up') {
    state.outOffsetY = -p * h;
    state.inOffsetY = (1 - p) * h * 0.85;
    state.inScale = 1.08;
  } else if (tType === 'camera' || tType === 'zoom_in' || tType === 'zoom_blur' || tType === 'heartbeat_zoom') {
    const beatBump = tType === 'heartbeat_zoom' ? Math.sin(p * Math.PI * 3) * 0.14 : 0;
    state.outScale = 1 + p * 0.35 + beatBump;
    state.outAlpha = Math.max(0, 1 - p * 0.45);
    state.inScale = (tType === 'zoom_blur' ? 1.62 : 1.48) - p * (tType === 'zoom_blur' ? 0.62 : 0.48) + beatBump;
    if (hasOutgoing) state.inAlpha = p;
  } else if (tType === 'pull_out') {
    state.outScale = Math.max(0.5, 1 - p * 0.35);
    state.outAlpha = Math.max(0, 1 - p * 0.45);
    state.inScale = 0.58 + p * 0.42;
    if (hasOutgoing) state.inAlpha = p;
  } else if (tType === 'spin' || tType === 'radial_blur') {
    state.outRotDeg = p * 90;
    state.inRotDeg = (1 - p) * 145;
    state.inScale = 0.55 + p * 0.45;
    if (hasOutgoing) state.inAlpha = p;
  } else if (tType === 'roll_shutter' || tType === 'cube_3d') {
    state.inRotDeg = (1 - p) * -75;
    state.inOffsetY = (1 - p) * h * 0.22;
    if (tType === 'cube_3d') {
      state.outScale = Math.max(0.6, 1 - p * 0.4);
      state.inScale = 0.65 + p * 0.35;
      state.inAlpha = Math.min(1, p * 1.2);
    }
  } else if (tType === 'glitch' || tType === 'glitch_transition' || tType === 'rgb_split' || tType === 'crt_static') {
    state.inOffsetX = Math.sin((playheadSec + 0.15) * 95) * (w * 0.05) * (1 - p);
    if (hasOutgoing) state.inAlpha = Math.min(1, 0.35 + p * 0.65);
  } else if (tType === 'wipe_split') {
    state.clipMode = 'wipe_split';
  } else if (tType === 'split_horizontal') {
    state.clipMode = 'split_horizontal';
  } else if (tType === 'curtain_open') {
    state.clipMode = 'curtain_open';
  } else if (tType === 'diagonal_wipe') {
    state.clipMode = 'diagonal_wipe';
  } else if (tType === 'diamond_wipe') {
    state.clipMode = 'diamond_wipe';
  } else if (tType === 'iris_circle') {
    state.clipMode = 'iris_circle';
  } else if (tType === 'blinds_venetian') {
    state.clipMode = 'blinds_venetian';
  } else if (tType === 'clock_sweep') {
    state.clipMode = 'clock_sweep';
  } else if (tType === 'page_curl') {
    state.inOffsetX = (1 - p) * w * 0.35;
    state.inAlpha = Math.min(1, 0.3 + p * 0.7);
  } else if (tType === 'shatter_glass') {
    state.inScale = 1.18 - p * 0.18;
    state.inAlpha = p;
  }

  return state;
}

/**
 * Apply incoming clip clipping path for wipe/iris/blinds/diamond/diagonal transitions.
 */
export function applyTransitionClipPath(
  ctx: CanvasRenderingContext2D,
  clipMode: TransitionFrameState['clipMode'],
  transProgress: number,
  w: number,
  h: number
): void {
  if (clipMode === 'none') return;
  ctx.beginPath();
  if (clipMode === 'wipe_split') {
    const wipeW = Math.max(8, w * transProgress);
    ctx.rect((w - wipeW) / 2, 0, wipeW, h);
  } else if (clipMode === 'split_horizontal') {
    const wipeH = Math.max(8, h * transProgress);
    ctx.rect(0, (h - wipeH) / 2, w, wipeH);
  } else if (clipMode === 'curtain_open') {
    const marginX = (w / 2) * (1 - transProgress);
    ctx.rect(marginX, 0, Math.max(4, w - marginX * 2), h);
  } else if (clipMode === 'diagonal_wipe') {
    const d = (w + h) * transProgress;
    ctx.moveTo(0, 0);
    ctx.lineTo(d, 0);
    ctx.lineTo(0, d);
    ctx.closePath();
  } else if (clipMode === 'diamond_wipe') {
    const rx = (w * 0.75) * transProgress;
    const ry = (h * 0.75) * transProgress;
    ctx.moveTo(w / 2, h / 2 - ry);
    ctx.lineTo(w / 2 + rx, h / 2);
    ctx.lineTo(w / 2, h / 2 + ry);
    ctx.lineTo(w / 2 - rx, h / 2);
    ctx.closePath();
  } else if (clipMode === 'iris_circle') {
    const r = Math.max(12, Math.hypot(w / 2, h / 2) * transProgress);
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
  } else if (clipMode === 'blinds_venetian') {
    const bands = 8;
    const bandH = h / bands;
    for (let i = 0; i < bands; i++) {
      ctx.rect(0, i * bandH, w, Math.max(1, bandH * transProgress));
    }
  } else if (clipMode === 'clock_sweep') {
    ctx.moveTo(w / 2, h / 2);
    ctx.arc(
      w / 2,
      h / 2,
      Math.hypot(w, h),
      -Math.PI / 2,
      -Math.PI / 2 + transProgress * Math.PI * 2
    );
    ctx.closePath();
  }
  ctx.clip();
}

/**
 * Render foreground transition overlay accents (flash, film burn, light leak, bokeh, crt, flare, shatter lines, etc.).
 */
export function renderTransitionOverlayAccent(
  ctx: CanvasRenderingContext2D,
  rawType: TransitionPresetType | string,
  transProgress: number,
  w: number,
  h: number,
  dpiScale: number = 1
): void {
  const tType = resolveTransitionRuntimeFamily(rawType);
  const rem = 1 - transProgress;
  if (tType === 'black_fade') {
    ctx.fillStyle = `rgba(0, 0, 0, ${(rem * 0.92).toFixed(2)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (tType === 'white_flash' || tType === 'light_flash' || tType === 'flash_cut') {
    const bell = Math.sin(transProgress * Math.PI);
    ctx.fillStyle = `rgba(255, 255, 255, ${(Math.max(rem * 0.72, bell * 0.92)).toFixed(2)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (tType === 'bokeh_fade') {
    const bell = Math.sin(transProgress * Math.PI);
    if (bell > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const spots = [
        [0.24, 0.3, 0.14, 'rgba(253,224,71,0.35)'],
        [0.72, 0.38, 0.18, 'rgba(56,189,248,0.32)'],
        [0.48, 0.68, 0.16, 'rgba(244,114,182,0.28)'],
      ] as const;
      for (const [sx, sy, sr, col] of spots) {
        const g = ctx.createRadialGradient(w * sx, h * sy, 0, w * sx, h * sy, w * sr * (0.6 + bell * 0.5));
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }
  } else if (tType === 'film_burn' || tType === 'light_leak') {
    const burnGrad = ctx.createLinearGradient(0, 0, w, h);
    burnGrad.addColorStop(0, `rgba(239, 68, 68, ${(rem * 0.78).toFixed(2)})`);
    burnGrad.addColorStop(0.5, `rgba(249, 115, 22, ${(rem * 0.65).toFixed(2)})`);
    burnGrad.addColorStop(1, `rgba(250, 204, 21, ${(rem * 0.45).toFixed(2)})`);
    ctx.save();
    ctx.globalCompositeOperation = tType === 'light_leak' ? 'screen' : 'source-over';
    ctx.fillStyle = burnGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (tType === 'flare_wipe') {
    const fx = w * transProgress;
    const grad = ctx.createLinearGradient(fx - w * 0.2, 0, fx + w * 0.2, 0);
    grad.addColorStop(0, 'rgba(0, 202, 224, 0)');
    grad.addColorStop(0.5, `rgba(56, 189, 248, ${(Math.sin(transProgress * Math.PI) * 0.85).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(0, 202, 224, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (tType === 'whip_pan' || tType === 'whip_pan_up') {
    const streakGrad =
      tType === 'whip_pan_up'
        ? ctx.createLinearGradient(0, 0, 0, h)
        : ctx.createLinearGradient(0, 0, w, 0);
    const alpha = Math.sin(transProgress * Math.PI) * 0.34;
    streakGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    streakGrad.addColorStop(0.5, `rgba(226, 232, 240, ${alpha.toFixed(2)})`);
    streakGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = streakGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (tType === 'glitch' || tType === 'glitch_transition' || tType === 'rgb_split' || tType === 'crt_static') {
    const pulse = Math.sin(transProgress * Math.PI);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const rGrad = ctx.createLinearGradient(0, 0, w, 0);
    rGrad.addColorStop(0, `rgba(239, 68, 68, ${(pulse * 0.28).toFixed(2)})`);
    rGrad.addColorStop(0.45, 'rgba(0, 0, 0, 0)');
    rGrad.addColorStop(1, `rgba(6, 182, 212, ${(pulse * 0.28).toFixed(2)})`);
    ctx.fillStyle = rGrad;
    ctx.fillRect(0, 0, w, h);
    if (tType === 'crt_static') {
      ctx.fillStyle = `rgba(255,255,255,${(rem * 0.14).toFixed(2)})`;
      for (let y = 0; y < h; y += Math.max(4, Math.round(6 * dpiScale))) {
        ctx.fillRect(0, y, w, Math.max(1, dpiScale));
      }
    }
    ctx.restore();
  } else if (tType === 'page_curl') {
    const curlW = w * 0.22 * rem;
    const grad = ctx.createLinearGradient(w - curlW * 2, h - curlW * 2, w, h);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, `rgba(255,255,255,${(rem * 0.72).toFixed(2)})`);
    grad.addColorStop(1, `rgba(15,23,42,${(rem * 0.55).toFixed(2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (tType === 'shatter_glass') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const burst = Math.sin(transProgress * Math.PI);
    const prism = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.65);
    prism.addColorStop(0, `rgba(255, 255, 255, ${(burst * 0.72).toFixed(2)})`);
    prism.addColorStop(0.4, `rgba(186, 230, 253, ${(burst * 0.38).toFixed(2)})`);
    prism.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = prism;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

/**
 * Render ALL 38+ VisualEffectType effects cleanly onto any target 2D canvas
 * (shared 1:1 between VideoPreviewCanvas and ExportVideoModal).
 */
export function renderVisualEffectOverlay(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  rawVisualEffect: VisualEffectType | string,
  playheadSec: number,
  clipElapsed: number,
  w: number,
  h: number,
  dpiScale: number = 1,
  intensity: number = 100,
  options?: { clipDurationSec?: number; params?: Record<string, number | string> }
): void {
  if (!rawVisualEffect || rawVisualEffect === 'none') return;
  if (canRenderGlEffect(rawVisualEffect)) {
    const renderedGl = renderGlEffect(ctx, sourceCanvas, rawVisualEffect, {
      timeSec: playheadSec,
      clipTimeSec: clipElapsed,
      clipDurationSec: options?.clipDurationSec,
      intensity,
      params: options?.params,
      w,
      h,
    });
    if (renderedGl) return;
  }
  const effectiveVisualEffect = resolveVisualEffectRuntimeFamily(rawVisualEffect);
  if (!effectiveVisualEffect || effectiveVisualEffect === 'none') return;

  const hasDrawableSource =
    typeof ctx.drawImage === 'function' &&
    Boolean(sourceCanvas && (sourceCanvas as { width?: number }).width);

  if (effectiveVisualEffect === 'flash') {
    const flashAlpha = 0.2 + Math.abs(Math.sin((playheadSec + 0.15) * 20)) * 0.42;
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(2)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (effectiveVisualEffect === 'strobe_party') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const strobeIdx = Math.floor((playheadSec + 0.2) * 12) % 3;
    const col =
      strobeIdx === 0
        ? 'rgba(0, 229, 204, 0.24)'
        : strobeIdx === 1
        ? 'rgba(236, 72, 153, 0.24)'
        : 'rgba(250, 204, 21, 0.22)';
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.05, w * 0.5, h * 0.5, w * 0.72);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'vhs' || effectiveVisualEffect === 'glitch') {
    ctx.fillStyle = 'rgba(0, 229, 204, 0.1)';
    const stepY = Math.max(4, Math.round(5 * dpiScale));
    for (let y = 0; y < h; y += stepY) {
      ctx.fillRect(0, y, w, Math.max(1, 1.2 * dpiScale));
    }
    if (hasDrawableSource) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      const shift = Math.sin(playheadSec * 28) * Math.max(4, w * 0.008);
      ctx.drawImage(sourceCanvas, shift, 0, w, h);
      ctx.restore();
    }
    const bandY = h * 0.22 + (((playheadSec + 0.3) * 140 * dpiScale) % (h * 0.56));
    const bandGrad = ctx.createLinearGradient(0, bandY, 0, bandY + 18 * dpiScale);
    bandGrad.addColorStop(0, 'rgba(236, 72, 153, 0)');
    bandGrad.addColorStop(0.5, 'rgba(236, 72, 153, 0.22)');
    bandGrad.addColorStop(1, 'rgba(6, 182, 212, 0)');
    ctx.fillStyle = bandGrad;
    ctx.fillRect(0, bandY, w, 18 * dpiScale);
    if (effectiveVisualEffect === 'vhs') {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.88)';
      ctx.font = `700 ${Math.max(12, Math.round(20 * dpiScale))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText('PLAY ▶ VHS 1998', 28 * dpiScale, 42 * dpiScale);
    }
  } else if (effectiveVisualEffect === 'rgb_split' || effectiveVisualEffect === 'chromatic_pulse') {
    const shift = Math.max(5, Math.round(w * 0.011 * (0.65 + 0.45 * Math.sin(playheadSec * 14))));
    if (hasDrawableSource) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.26;
      ctx.drawImage(sourceCanvas, -shift, 0, w, h);
      ctx.drawImage(sourceCanvas, shift, 0, w, h);
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const edgeGrad = ctx.createLinearGradient(0, 0, w, 0);
    edgeGrad.addColorStop(0, 'rgba(239, 68, 68, 0.22)');
    edgeGrad.addColorStop(0.18, 'rgba(0, 0, 0, 0)');
    edgeGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0)');
    edgeGrad.addColorStop(1, 'rgba(6, 182, 212, 0.22)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'super8_grain') {
    ctx.save();
    const warmGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.12, w * 0.5, h * 0.5, w * 0.7);
    warmGrad.addColorStop(0, 'rgba(245, 158, 11, 0.14)');
    warmGrad.addColorStop(1, 'rgba(15, 10, 5, 0.58)');
    ctx.fillStyle = warmGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'old_tv') {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
    for (let y = 0; y < h; y += Math.max(3, Math.round(4 * dpiScale))) {
      ctx.fillRect(0, y, w, 1.1 * dpiScale);
    }
    const crtVig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.66);
    crtVig.addColorStop(0, 'rgba(0,0,0,0)');
    crtVig.addColorStop(0.72, 'rgba(0,0,0,0.32)');
    crtVig.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = crtVig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'dv_cam') {
    const m = 26 * dpiScale;
    const len = 24 * dpiScale;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1.5, 2 * dpiScale);
    ctx.beginPath();
    ctx.moveTo(m, m + len);
    ctx.lineTo(m, m);
    ctx.lineTo(m + len, m);
    ctx.moveTo(w - m - len, m);
    ctx.lineTo(w - m, m);
    ctx.lineTo(w - m, m + len);
    ctx.moveTo(m, h - m - len);
    ctx.lineTo(m, h - m);
    ctx.lineTo(m + len, h - m);
    ctx.moveTo(w - m - len, h - m);
    ctx.lineTo(w - m, h - m);
    ctx.lineTo(w - m, h - m - len);
    ctx.stroke();
    ctx.fillStyle = '#EF4444';
    ctx.font = `700 ${Math.max(12, Math.round(18 * dpiScale))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('● REC [DV CAM]', m + 12 * dpiScale, m + 22 * dpiScale);
  } else if (effectiveVisualEffect === 'fade_black') {
    const fadeProgress = Math.min(1, clipElapsed / 1.2);
    const alpha = Math.max(0.28, 1 - fadeProgress);
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(2)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (effectiveVisualEffect === 'dreamy_glow' || effectiveVisualEffect === 'blur_dream' || effectiveVisualEffect === 'halation_film') {
    ctx.save();
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = effectiveVisualEffect === 'halation_film' ? 0.34 : 0.28;
      ctx.filter =
        effectiveVisualEffect === 'halation_film'
          ? 'blur(12px) saturate(160%) sepia(28%)'
          : 'blur(10px) brightness(115%) saturate(135%)';
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      ctx.filter = 'none';
    }
    const aura = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.6);
    if (effectiveVisualEffect === 'halation_film') {
      aura.addColorStop(0, 'rgba(251, 146, 60, 0.16)');
      aura.addColorStop(0.55, 'rgba(239, 68, 68, 0.14)');
    } else {
      aura.addColorStop(0, 'rgba(244, 114, 182, 0.22)');
      aura.addColorStop(0.5, 'rgba(168, 85, 247, 0.14)');
    }
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'golden_rays' || effectiveVisualEffect === 'lens_flare_orb') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const sunX = w * (0.18 + Math.sin(playheadSec * 0.7) * 0.06);
    const sunY = h * 0.14;
    const sun = ctx.createRadialGradient(sunX, sunY, 8, sunX + w * 0.08, sunY + h * 0.1, w * 0.78);
    sun.addColorStop(0, 'rgba(254, 249, 195, 0.52)');
    sun.addColorStop(0.28, 'rgba(253, 224, 71, 0.28)');
    sun.addColorStop(0.58, 'rgba(249, 115, 22, 0.14)');
    sun.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'prism_rainbow') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const prism = ctx.createLinearGradient(0, 0, w, h);
    prism.addColorStop(0, 'rgba(236, 72, 153, 0.28)');
    prism.addColorStop(0.35, 'rgba(250, 204, 21, 0.22)');
    prism.addColorStop(0.68, 'rgba(16, 185, 129, 0.22)');
    prism.addColorStop(1, 'rgba(6, 182, 212, 0.28)');
    ctx.fillStyle = prism;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'cyber_holo') {
    ctx.save();
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.18;
      ctx.drawImage(sourceCanvas, -Math.max(3, w * 0.005), 0, w, h);
    }
    ctx.globalCompositeOperation = 'screen';
    const scanY = (playheadSec * 165 + 80) % h;
    const beam = ctx.createLinearGradient(0, scanY - 36 * dpiScale, 0, scanY + 36 * dpiScale);
    beam.addColorStop(0, 'rgba(0, 229, 204, 0)');
    beam.addColorStop(0.5, 'rgba(34, 211, 238, 0.34)');
    beam.addColorStop(1, 'rgba(0, 229, 204, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, scanY - 36 * dpiScale, w, 72 * dpiScale);
    ctx.restore();
  } else if (effectiveVisualEffect === 'clone_trail') {
    if (hasDrawableSource) {
      ctx.save();
      const trailOffsets = [
        { dx: -w * 0.075, dy: -h * 0.012, scale: 1.025, alpha: 0.28 },
        { dx: w * 0.075, dy: h * 0.012, scale: 1.025, alpha: 0.28 },
        { dx: -w * 0.13, dy: 0, scale: 1.05, alpha: 0.16 },
        { dx: w * 0.13, dy: 0, scale: 1.05, alpha: 0.16 },
      ];
      const phase = Math.sin(playheadSec * 5.5) * 0.38 + 0.82;
      ctx.globalCompositeOperation = 'screen';
      for (const tr of trailOffsets) {
        ctx.save();
        ctx.globalAlpha = tr.alpha;
        const tw = w * tr.scale;
        const th = h * tr.scale;
        ctx.drawImage(sourceCanvas, (w - tw) / 2 + tr.dx * phase, (h - th) / 2 + tr.dy * phase, tw, th);
        ctx.restore();
      }
      ctx.restore();
    }
  } else if (effectiveVisualEffect === 'soul_out') {
    if (hasDrawableSource) {
      ctx.save();
      const soulPhase = (playheadSec * 1.35) % 1;
      const scale1 = 1.05 + soulPhase * 0.32;
      const scale2 = 1.02 + ((soulPhase + 0.5) % 1) * 0.26;
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.max(0.1, (1 - soulPhase) * 0.45);
      ctx.drawImage(sourceCanvas, (w - w * scale1) / 2, (h - h * scale1) / 2, w * scale1, h * scale1);
      ctx.globalAlpha = Math.max(0.08, (1 - ((soulPhase + 0.5) % 1)) * 0.3);
      ctx.drawImage(sourceCanvas, (w - w * scale2) / 2, (h - h * scale2) / 2, w * scale2, h * scale2);
      ctx.restore();
    }
  } else if (effectiveVisualEffect === 'laser_eyes') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const flareY = h * (0.36 + Math.sin(playheadSec * 4) * 0.02);
    const streak = ctx.createLinearGradient(0, flareY - 18 * dpiScale, 0, flareY + 18 * dpiScale);
    streak.addColorStop(0, 'rgba(239, 68, 68, 0)');
    streak.addColorStop(0.5, 'rgba(248, 113, 113, 0.52)');
    streak.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, flareY - 18 * dpiScale, w, 36 * dpiScale);
    const core = ctx.createRadialGradient(w * 0.5, flareY, 2, w * 0.5, flareY, w * 0.34);
    core.addColorStop(0, 'rgba(254, 226, 226, 0.55)');
    core.addColorStop(0.35, 'rgba(239, 68, 68, 0.26)');
    core.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (
    effectiveVisualEffect === 'bass_impact' ||
    effectiveVisualEffect === 'dolly_zoom' ||
    effectiveVisualEffect === 'zoom_pulse'
  ) {
    // True optical radial impact / zoom-blur ghosts + edge vignette (ZERO boxes or stroked circles)
    const impactAmt = Math.abs(Math.sin((playheadSec + 0.15) * (effectiveVisualEffect === 'bass_impact' ? 14 : 9)));
    ctx.save();
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'screen';
      const s1 = 1.04 + impactAmt * 0.04;
      const s2 = 1.08 + impactAmt * 0.07;
      ctx.globalAlpha = 0.16 + impactAmt * 0.1;
      ctx.drawImage(sourceCanvas, (w - w * s1) / 2, (h - h * s1) / 2, w * s1, h * s1);
      ctx.globalAlpha = 0.09 + impactAmt * 0.06;
      ctx.drawImage(sourceCanvas, (w - w * s2) / 2, (h - h * s2) / 2, w * s2, h * s2);
      if (effectiveVisualEffect === 'bass_impact') {
        const abShift = Math.max(4, w * 0.008 * impactAmt);
        ctx.globalAlpha = 0.12;
        ctx.drawImage(sourceCanvas, -abShift, 0, w, h);
        ctx.drawImage(sourceCanvas, abShift, 0, w, h);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const impactVig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.68);
    impactVig.addColorStop(0, 'rgba(0,0,0,0)');
    impactVig.addColorStop(1, `rgba(0,0,0,${(0.28 + impactAmt * 0.26).toFixed(2)})`);
    ctx.fillStyle = impactVig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (
    effectiveVisualEffect === 'laser_body' ||
    effectiveVisualEffect === 'neon_aura' ||
    effectiveVisualEffect === 'neon_outline' ||
    effectiveVisualEffect === 'neon_glow'
  ) {
    // True optical neon bloom & ambient edge rim wash (ZERO boxes or stroked circles)
    ctx.save();
    const isPurple = effectiveVisualEffect === 'neon_outline';
    const isMagenta = effectiveVisualEffect === 'neon_aura' || effectiveVisualEffect === 'neon_glow';
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.32;
      ctx.filter = 'blur(12px) saturate(210%) brightness(120%)';
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      ctx.filter = 'none';
    }
    ctx.globalCompositeOperation = 'screen';
    const edgeRim = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.26, w * 0.5, h * 0.5, w * 0.68);
    edgeRim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    edgeRim.addColorStop(
      0.7,
      isPurple ? 'rgba(168, 85, 247, 0.14)' : isMagenta ? 'rgba(236, 72, 153, 0.16)' : 'rgba(6, 182, 212, 0.15)'
    );
    edgeRim.addColorStop(
      1,
      isPurple ? 'rgba(139, 92, 246, 0.34)' : isMagenta ? 'rgba(244, 63, 94, 0.32)' : 'rgba(14, 165, 233, 0.34)'
    );
    ctx.fillStyle = edgeRim;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'matrix_rain') {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 20, 8, 0.24)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#10B981';
    ctx.shadowColor = '#10B981';
    ctx.shadowBlur = 8 * dpiScale;
    const colW = Math.max(14, Math.round(22 * dpiScale));
    ctx.font = `700 ${Math.max(11, Math.round(15 * dpiScale))}px monospace`;
    const chars = '01TDOCUT98765XYZ#$%*+';
    const cols = Math.floor(w / colW);
    for (let c = 0; c < cols; c++) {
      const headY = ((playheadSec * (140 + (c % 5) * 45) + c * 97) % (h + 120)) - 60;
      for (let k = 0; k < 7; k++) {
        const cy = headY - k * colW;
        if (cy > 0 && cy < h) {
          ctx.globalAlpha = k === 0 ? 0.95 : Math.max(0.15, 0.8 - k * 0.11);
          ctx.fillStyle = k === 0 ? '#A7F3D0' : '#10B981';
          const ch = chars[(c * 7 + k + Math.floor(playheadSec * 12)) % chars.length];
          ctx.fillText(ch, c * colW + 4, cy);
        }
      }
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'fire_sparks' || effectiveVisualEffect === 'ember_bokeh') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const fireGrad = ctx.createLinearGradient(0, h, 0, h * 0.35);
    fireGrad.addColorStop(0, 'rgba(239, 68, 68, 0.42)');
    fireGrad.addColorStop(0.45, 'rgba(249, 115, 22, 0.2)');
    fireGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fireGrad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      const px = ((i * 89 + Math.sin(playheadSec * 2.5 + i) * 38) % w + w) % w;
      const py = h - ((playheadSec * (95 + (i % 4) * 34) + i * 53) % h);
      const r = Math.max(4, ((i % 4) + 2.5) * 2.2 * dpiScale);
      const orb = ctx.createRadialGradient(px, py, 0, px, py, r);
      orb.addColorStop(0, i % 2 === 0 ? 'rgba(254, 240, 138, 0.85)' : 'rgba(251, 146, 60, 0.8)');
      orb.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'snowfall' || effectiveVisualEffect === 'sakura_petals') {
    ctx.save();
    const isSakura = effectiveVisualEffect === 'sakura_petals';
    for (let i = 0; i < 36; i++) {
      const px = ((i * 71 + Math.sin(playheadSec * 2 + i) * 40 + playheadSec * 25) % w + w) % w;
      const py = (playheadSec * (85 + (i % 5) * 22) + i * 53) % h;
      const r = Math.max(3, ((i % 4) + 2.5) * dpiScale);
      const flake = ctx.createRadialGradient(px, py, 0, px, py, r * 1.4);
      flake.addColorStop(0, isSakura ? 'rgba(251, 207, 232, 0.88)' : 'rgba(255, 255, 255, 0.85)');
      flake.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = flake;
      ctx.beginPath();
      if (isSakura) {
        ctx.ellipse(px, py, r * 1.6, r * 0.85, (playheadSec * 2 + i) % Math.PI, 0, Math.PI * 2);
      } else {
        ctx.arc(px, py, r * 1.4, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'lightning_storm') {
    ctx.save();
    const flashAmt = Math.pow(Math.max(0, Math.sin(playheadSec * 13)), 7);
    const stormVig = ctx.createRadialGradient(w * 0.5, h * 0.2, w * 0.08, w * 0.5, h * 0.45, w * 0.8);
    if (flashAmt > 0.08) {
      stormVig.addColorStop(0, `rgba(224, 242, 254, ${(flashAmt * 0.58).toFixed(2)})`);
      stormVig.addColorStop(0.5, `rgba(125, 211, 252, ${(flashAmt * 0.26).toFixed(2)})`);
      stormVig.addColorStop(1, 'rgba(15, 23, 42, 0.25)');
    } else {
      stormVig.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      stormVig.addColorStop(1, 'rgba(2, 6, 23, 0.45)');
    }
    ctx.fillStyle = stormVig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'cinema_bars') {
    const barH = Math.round(h * 0.13);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
  } else if (effectiveVisualEffect === 'halftone_comic') {
    ctx.save();
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.24;
      ctx.filter = 'contrast(165%) saturate(135%)';
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      ctx.filter = 'none';
    }
    const comicVig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.3, w * 0.5, h * 0.5, w * 0.68);
    comicVig.addColorStop(0, 'rgba(250, 204, 21, 0.05)');
    comicVig.addColorStop(1, 'rgba(15, 23, 42, 0.42)');
    ctx.fillStyle = comicVig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'pixelate_8bit') {
    ctx.save();
    const blockPx = Math.max(10, Math.round(Math.min(w, h) / 48));
    const tinyW = Math.max(16, Math.round(w / blockPx));
    const tinyH = Math.max(16, Math.round(h / blockPx));
    const pixelateCanvas =
      gradingScratchCanvas ||
      (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (pixelateCanvas && hasDrawableSource) {
      if (!gradingScratchCanvas) gradingScratchCanvas = pixelateCanvas;
      if (pixelateCanvas.width !== tinyW) pixelateCanvas.width = tinyW;
      if (pixelateCanvas.height !== tinyH) pixelateCanvas.height = tinyH;
      const tCtx = pixelateCanvas.getContext('2d');
      if (tCtx) {
        tCtx.clearRect(0, 0, tinyW, tinyH);
        tCtx.imageSmoothingEnabled = false;
        tCtx.drawImage(sourceCanvas, 0, 0, tinyW, tinyH);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pixelateCanvas, 0, 0, tinyW, tinyH, 0, 0, w, h);
      }
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'sketch_pencil') {
    ctx.save();
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.22;
      ctx.filter = 'grayscale(100%) contrast(190%) brightness(115%)';
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      ctx.filter = 'none';
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'thermal_vision') {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    const thGrad = ctx.createRadialGradient(w / 2, h / 2, w * 0.05, w / 2, h / 2, w * 0.65);
    thGrad.addColorStop(0, 'rgba(254, 240, 138, 0.7)');
    thGrad.addColorStop(0.35, 'rgba(239, 68, 68, 0.58)');
    thGrad.addColorStop(0.7, 'rgba(147, 51, 234, 0.58)');
    thGrad.addColorStop(1, 'rgba(30, 58, 138, 0.68)');
    ctx.fillStyle = thGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'night_vision') {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
    ctx.fillRect(0, 0, w, h);
    const nvVig = ctx.createRadialGradient(w / 2, h / 2, w * 0.24, w / 2, h / 2, w * 0.58);
    nvVig.addColorStop(0, 'rgba(52, 211, 153, 0.06)');
    nvVig.addColorStop(0.7, 'rgba(0,0,0,0.28)');
    nvVig.addColorStop(1, 'rgba(0,0,0,0.82)');
    ctx.fillStyle = nvVig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'underwater') {
    ctx.save();
    ctx.fillStyle = 'rgba(2, 132, 199, 0.22)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen';
    for (let cIdx = 0; cIdx < 3; cIdx++) {
      const cx = w * (0.25 + cIdx * 0.26 + Math.sin(playheadSec * 1.3 + cIdx) * 0.08);
      const cy = h * (0.28 + Math.cos(playheadSec * 1.1 + cIdx * 2) * 0.14);
      const caustic = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.32);
      caustic.addColorStop(0, 'rgba(125, 211, 252, 0.22)');
      caustic.addColorStop(1, 'rgba(2, 132, 199, 0)');
      ctx.fillStyle = caustic;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'mirror_flip') {
    if (hasDrawableSource) {
      ctx.save();
      ctx.drawImage(sourceCanvas, 0, 0, w / 2, h, 0, 0, w / 2, h);
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(sourceCanvas, 0, 0, w / 2, h, 0, 0, w / 2, h);
      ctx.restore();
    }
  } else if (effectiveVisualEffect === 'split_screen_2') {
    if (hasDrawableSource) {
      ctx.save();
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, w / 2, h);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, w / 2, 0, w / 2, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(w / 2 - Math.max(1, dpiScale), 0, Math.max(2, 2 * dpiScale), h);
      ctx.restore();
    }
  } else if (effectiveVisualEffect === 'split_screen_4') {
    if (hasDrawableSource) {
      ctx.save();
      const hw = w / 2;
      const hh = h / 2;
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, hw, hh);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, hw, 0, hw, hh);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, hh, hw, hh);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, hw, hh, hw, hh);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(hw - Math.max(1, dpiScale), 0, Math.max(2, 2 * dpiScale), h);
      ctx.fillRect(0, hh - Math.max(1, dpiScale), w, Math.max(2, 2 * dpiScale));
      ctx.restore();
    }
  } else if (effectiveVisualEffect === 'kaleidoscope') {
    if (hasDrawableSource) {
      ctx.save();
      const hw = w / 2;
      const hh = h / 2;
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, hw, hh);
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, hw, hh);
      ctx.restore();
      ctx.save();
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, hw, hh);
      ctx.restore();
      ctx.save();
      ctx.translate(w, h);
      ctx.scale(-1, -1);
      ctx.drawImage(sourceCanvas, 0, 0, w, h, 0, 0, hw, hh);
      ctx.restore();
      ctx.restore();
    }
  } else if (effectiveVisualEffect === 'speed_lines') {
    ctx.save();
    if (hasDrawableSource) {
      ctx.globalCompositeOperation = 'screen';
      for (const [sc, al] of [
        [1.06, 0.16],
        [1.13, 0.11],
        [1.21, 0.06],
      ] as const) {
        ctx.globalAlpha = al;
        ctx.drawImage(sourceCanvas, (w - w * sc) / 2, (h - h * sc) / 2, w * sc, h * sc);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const speedVig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, w * 0.68);
    speedVig.addColorStop(0, 'rgba(0,0,0,0)');
    speedVig.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = speedVig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'confetti_party') {
    ctx.save();
    const colors = ['#EF4444', '#FACC15', '#10B981', '#38BDF8', '#A855F7', '#EC4899'];
    for (let i = 0; i < 45; i++) {
      const px = ((i * 59 + Math.sin(playheadSec * 3 + i) * 35) % w + w) % w;
      const py = (playheadSec * (110 + (i % 5) * 28) + i * 41) % h;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(playheadSec * 4 + i);
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(-5 * dpiScale, -2.5 * dpiScale, 10 * dpiScale, 5 * dpiScale);
      ctx.restore();
    }
    ctx.restore();
  } else if (effectiveVisualEffect === 'spotlight_stage') {
    ctx.save();
    const spotX = w * (0.5 + Math.sin(playheadSec * 2.2) * 0.22);
    const spotY = h * 0.48;
    const spot = ctx.createRadialGradient(spotX, spotY, w * 0.06, spotX, spotY, w * 0.45);
    spot.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    spot.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0.82)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'anamorphic_flare') {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const flareY = h * (0.38 + Math.sin(playheadSec * 1.4) * 0.04);
    const streakH = Math.max(8, h * 0.06);
    const streak = ctx.createLinearGradient(0, flareY, w, flareY);
    streak.addColorStop(0, 'rgba(14, 165, 233, 0)');
    streak.addColorStop(0.28, 'rgba(56, 189, 248, 0.38)');
    streak.addColorStop(0.5, 'rgba(224, 242, 254, 0.62)');
    streak.addColorStop(0.72, 'rgba(56, 189, 248, 0.38)');
    streak.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, flareY - streakH / 2, w, streakH);
    ctx.restore();
  } else if (effectiveVisualEffect === 'vhs_tracking') {
    ctx.save();
    const bandY = ((playheadSec * 95) % Math.max(1, h - 24 * dpiScale));
    const bandH = Math.max(10, 18 * dpiScale);
    ctx.fillStyle = 'rgba(6, 182, 212, 0.2)';
    ctx.fillRect(0, bandY, w, bandH * 0.45);
    ctx.fillStyle = 'rgba(236, 72, 153, 0.2)';
    ctx.fillRect(0, bandY + bandH * 0.45, w, bandH * 0.55);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(0, (bandY + bandH * 0.3) % h, w, Math.max(1, 2 * dpiScale));
    ctx.restore();
  } else if (effectiveVisualEffect === 'film_gate') {
    ctx.save();
    const barH = Math.round(h * 0.085);
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
    const gateGlow = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.68);
    gateGlow.addColorStop(0, 'rgba(0,0,0,0)');
    gateGlow.addColorStop(1, 'rgba(245, 158, 11, 0.16)');
    ctx.fillStyle = gateGlow;
    ctx.fillRect(0, barH, w, h - barH * 2);
    ctx.restore();
  } else if (effectiveVisualEffect === 'frost_vignette') {
    ctx.save();
    const frost = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.26, w * 0.5, h * 0.5, w * 0.68);
    frost.addColorStop(0, 'rgba(224, 242, 254, 0)');
    frost.addColorStop(0.7, 'rgba(186, 230, 253, 0.16)');
    frost.addColorStop(1, 'rgba(240, 249, 255, 0.42)');
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (effectiveVisualEffect === 'rain_streak') {
    ctx.save();
    const mist = ctx.createLinearGradient(0, 0, w * 0.2, h);
    mist.addColorStop(0, 'rgba(148, 163, 184, 0.18)');
    mist.addColorStop(0.5, 'rgba(100, 116, 139, 0.12)');
    mist.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}

const chromaKeyScratchCanvases: Record<'main' | 'pip', HTMLCanvasElement | null> = {
  main: null,
  pip: null,
};

/**
 * Key out green, blue, or custom hex screen on an isolated offscreen clip canvas using
 * hybrid YCbCr/HSL `applyChromaKeyRgba` (`chromaKeyMath.ts`) + luminance-preserving spill suppression.
 */
export function applyChromaKeyToOffscreenCanvas(
  source: CanvasImageSource,
  targetW: number,
  targetH: number,
  chromaColor: string = 'green',
  tolerance: number = 32,
  smoothness: number = 16,
  spillStrengthPct: number = 85,
  slot: 'main' | 'pip' = 'main'
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || targetW <= 0 || targetH <= 0) return null;
  const maxWorkW = 960;
  const scale = targetW > maxWorkW ? maxWorkW / targetW : 1;
  const cw = Math.max(2, Math.round(targetW * scale));
  const ch = Math.max(2, Math.round(targetH * scale));

  let scratchCanvas = chromaKeyScratchCanvases[slot];
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    chromaKeyScratchCanvases[slot] = scratchCanvas;
  }
  if (scratchCanvas.width !== cw || scratchCanvas.height !== ch) {
    scratchCanvas.width = cw;
    scratchCanvas.height = ch;
  }

  const cCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!cCtx) return null;

  try {
    cCtx.clearRect(0, 0, cw, ch);
    cCtx.drawImage(source, 0, 0, cw, ch);
    const imgData = cCtx.getImageData(0, 0, cw, ch);
    const keyHex = normalizeChromaKeyColorHex(chromaColor);
    const similarity = Math.max(0.02, Math.min(0.95, (Number.isFinite(tolerance) ? tolerance : 32) / 100));
    const smoothNorm = Math.max(0, Math.min(0.8, (Number.isFinite(smoothness) ? smoothness : 16) / 100));
    const spillNorm = Math.max(0, Math.min(1, (Number.isFinite(spillStrengthPct) ? spillStrengthPct : 85) / 100));

    applyChromaKeyRgba(imgData.data, {
      keyColor: keyHex,
      similarity,
      smoothness: smoothNorm,
      suppressSpill: spillNorm > 0.005,
      spillStrength: spillNorm,
      inPlace: true,
    });

    cCtx.putImageData(imgData, 0, 0);
    return scratchCanvas;
  } catch {
    return null;
  }
}

const HSL_CHANNEL_CENTERS_DEG: Record<HslChannelColor, number> = {
  red: 0,
  orange: 28,
  yellow: 56,
  green: 120,
  cyan: 180,
  blue: 228,
  purple: 275,
  magenta: 320,
};

function circularHueDistDeg(h1: number, h2: number): number {
  const diff = Math.abs(((h1 - h2 + 540) % 360) - 180);
  return diff;
}

export function hasClipPixelColorGrading(
  clip: TimelineClip,
  track3AdjustClip?: TimelineClip | null,
  customCubeLut?: Cube3dLut | null
): boolean {
  if (customCubeLut) return true;
  if (Math.abs((clip.brilliance || 0) + (track3AdjustClip?.brilliance || 0)) > 0.5) return true;
  if (Math.abs((clip.clarity || 0) + (track3AdjustClip?.clarity || 0)) > 0.5) return true;
  const checkClip = (c: TimelineClip | null | undefined): boolean => {
    if (!c) return false;
    if (c.hslChannels) {
      for (const ch of Object.values(c.hslChannels)) {
        if (ch && (Math.abs(ch.hue) > 0.1 || Math.abs(ch.sat) > 0.1 || Math.abs(ch.bri) > 0.1)) {
          return true;
        }
      }
    }
    if (c.colorWheels) {
      const { lift, gamma, gain } = c.colorWheels;
      if (lift && (Math.abs(lift[0]) > 0.01 || Math.abs(lift[1]) > 0.01)) return true;
      if (gamma && (Math.abs(gamma[0]) > 0.01 || Math.abs(gamma[1]) > 0.01)) return true;
      if (gain && (Math.abs(gain[0]) > 0.01 || Math.abs(gain[1]) > 0.01)) return true;
    }
    if (c.lumaCurvePoints && c.lumaCurvePoints.length >= 2) {
      for (const [x, y] of c.lumaCurvePoints) {
        if (Math.abs(x - y) > 0.015) return true;
      }
    }
    return false;
  };
  return checkClip(clip) || checkClip(track3AdjustClip);
}

function buildLumaCurveLut(points?: Array<[number, number]>): Uint8Array {
  const lut = new Uint8Array(256);
  const pts =
    points && points.length >= 2
      ? [...points].sort((a, b) => a[0] - b[0])
      : [
          [0, 0],
          [0.5, 0.5],
          [1, 1],
        ];
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let y = x;
    if (x <= pts[0][0]) {
      y = pts[0][1];
    } else if (x >= pts[pts.length - 1][0]) {
      y = pts[pts.length - 1][1];
    } else {
      for (let p = 0; p < pts.length - 1; p++) {
        const [x0, y0] = pts[p];
        const [x1, y1] = pts[p + 1];
        if (x >= x0 && x <= x1) {
          const span = Math.max(1e-5, x1 - x0);
          const t = (x - x0) / span;
          y = y0 + (y1 - y0) * t;
          break;
        }
      }
    }
    lut[i] = Math.max(0, Math.min(255, Math.round(y * 255)));
  }
  return lut;
}

function wheelVectorToRgbShift(vec?: [number, number]): [number, number, number] {
  if (!vec) return [0, 0, 0];
  const [vx, vy] = vec;
  // Color wheel circle mapping: Right (+x)=Red/Warm, Top-left=Green, Bottom-left=Blue/Cool
  const dr = vx * 0.9 - vy * 0.25;
  const dg = -vx * 0.45 + vy * 0.78;
  const db = -vx * 0.45 - vy * 0.68;
  return [dr * 64, dg * 64, db * 64];
}

export function applyColorGradingToRgbaBuffer(
  data: Uint8ClampedArray,
  clip: TimelineClip,
  track3AdjustClip?: TimelineClip | null
): void {
  // 1. Compose clip + Track 3 curve LUTs and 3-way color wheels into 3x 256-entry RGB LUTs (O(1) per pixel)
  const clipCurveLut =
    clip.lumaCurvePoints && clip.lumaCurvePoints.length >= 2
      ? buildLumaCurveLut(clip.lumaCurvePoints)
      : null;
  const track3CurveLut =
    track3AdjustClip?.lumaCurvePoints && track3AdjustClip.lumaCurvePoints.length >= 2
      ? buildLumaCurveLut(track3AdjustClip.lumaCurvePoints)
      : null;
  const curveLut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const afterClip = clipCurveLut ? clipCurveLut[i] : i;
    curveLut[i] = track3CurveLut ? track3CurveLut[afterClip] : afterClip;
  }

  const wSrc = clip.colorWheels || {};
  const wAdj = track3AdjustClip?.colorWheels || {};
  const liftV: [number, number] = [
    (wSrc.lift?.[0] || 0) + (wAdj.lift?.[0] || 0),
    (wSrc.lift?.[1] || 0) + (wAdj.lift?.[1] || 0),
  ];
  const gammaV: [number, number] = [
    (wSrc.gamma?.[0] || 0) + (wAdj.gamma?.[0] || 0),
    (wSrc.gamma?.[1] || 0) + (wAdj.gamma?.[1] || 0),
  ];
  const gainV: [number, number] = [
    (wSrc.gain?.[0] || 0) + (wAdj.gain?.[0] || 0),
    (wSrc.gain?.[1] || 0) + (wAdj.gain?.[1] || 0),
  ];

  const [lr, lg, lb] = wheelVectorToRgbShift(liftV);
  const [mr, mg, mb] = wheelVectorToRgbShift(gammaV);
  const [gr, gg, gb] = wheelVectorToRgbShift(gainV);

  const lutR = new Uint8Array(256);
  const lutG = new Uint8Array(256);
  const lutB = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const t = curveLut[i] / 255;
    const wLift = (1 - t) * (1 - t);
    const wGamma = 4 * t * (1 - t) * 0.55;
    const wGain = t * t;
    const base = t * 255;
    lutR[i] = Math.max(0, Math.min(255, Math.round(base + lr * wLift + mr * wGamma + gr * wGain)));
    lutG[i] = Math.max(0, Math.min(255, Math.round(base + lg * wLift + mg * wGamma + gg * wGain)));
    lutB[i] = Math.max(0, Math.min(255, Math.round(base + lb * wLift + mb * wGamma + gb * wGain)));
  }

  // 2. Collect non-zero Selective HSL channel adjustments
  const mergedHsl: Array<{ centerDeg: number; hueDelta: number; satMult: number; briDelta: number }> = [];
  const allColors = Object.keys(HSL_CHANNEL_CENTERS_DEG) as HslChannelColor[];
  for (const col of allColors) {
    const a = clip.hslChannels?.[col];
    const b = track3AdjustClip?.hslChannels?.[col];
    const hue = (a?.hue || 0) + (b?.hue || 0);
    const sat = (a?.sat || 0) + (b?.sat || 0);
    const bri = (a?.bri || 0) + (b?.bri || 0);
    if (Math.abs(hue) > 0.1 || Math.abs(sat) > 0.1 || Math.abs(bri) > 0.1) {
      mergedHsl.push({
        centerDeg: HSL_CHANNEL_CENTERS_DEG[col],
        hueDelta: hue * 0.45,
        satMult: 1 + sat / 100,
        briDelta: bri * 0.55,
      });
    }
  }
  const hasHsl = mergedHsl.length > 0;

  const brillianceNorm = Math.max(
    -1,
    Math.min(1, ((clip.brilliance || 0) + (track3AdjustClip?.brilliance || 0)) / 100)
  );
  const hasBrilliance = Math.abs(brillianceNorm) > 0.005;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    let r = lutR[data[i]];
    let g = lutG[data[i + 1]];
    let b = lutB[data[i + 2]];

    if (hasBrilliance) {
      const luma01 = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const delta255 = computeBrillianceDelta(luma01, brillianceNorm) * 255;
      r += delta255;
      g += delta255;
      b += delta255;
    }

    if (hasHsl) {
      const rf = r / 255;
      const gf = g / 255;
      const bf = b / 255;
      const maxC = Math.max(rf, gf, bf);
      const minC = Math.min(rf, gf, bf);
      const delta = maxC - minC;
      if (delta > 0.04) {
        let hDeg = 0;
        if (maxC === rf) hDeg = 60 * (((gf - bf) / delta) % 6);
        else if (maxC === gf) hDeg = 60 * ((bf - rf) / delta + 2);
        else hDeg = 60 * ((rf - gf) / delta + 4);
        if (hDeg < 0) hDeg += 360;

        let totalWeight = 0;
        let dHue = 0;
        let satSum = 0;
        let dBri = 0;
        for (let k = 0; k < mergedHsl.length; k++) {
          const ch = mergedHsl[k];
          const dist = circularHueDistDeg(hDeg, ch.centerDeg);
          if (dist < 38) {
            const w = 1 - dist / 38;
            totalWeight += w;
            dHue += w * ch.hueDelta;
            satSum += w * ch.satMult;
            dBri += w * ch.briDelta;
          }
        }
        if (totalWeight > 0.01) {
          const avgWeight = Math.min(1, totalWeight);
          const avgSatMult = satSum / totalWeight;
          const avgHue = dHue / totalWeight;
          const avgBri = dBri / totalWeight;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          const effSat = 1 + (avgSatMult - 1) * avgWeight;
          r = luma + (r - luma) * effSat + avgBri * avgWeight;
          g = luma + (g - luma) * effSat + avgBri * avgWeight;
          b = luma + (b - luma) * effSat + avgBri * avgWeight;
          if (Math.abs(avgHue) > 0.5) {
            const rad = ((avgHue * avgWeight) * Math.PI) / 180;
            const cosA = Math.cos(rad);
            const sinA = Math.sin(rad);
            const rr = r * (0.213 + 0.787 * cosA - 0.213 * sinA) + g * (0.715 - 0.715 * cosA - 0.715 * sinA) + b * (0.072 - 0.072 * cosA + 0.928 * sinA);
            const gg = r * (0.213 - 0.213 * cosA + 0.143 * sinA) + g * (0.715 + 0.285 * cosA + 0.140 * sinA) + b * (0.072 - 0.072 * cosA - 0.283 * sinA);
            const bb = r * (0.213 - 0.213 * cosA - 0.787 * sinA) + g * (0.715 - 0.715 * cosA + 0.715 * sinA) + b * (0.072 + 0.928 * cosA + 0.072 * sinA);
            r = rr;
            g = gg;
            b = bb;
          }
        }
      }
    }

    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, b));
  }
}

let gradingScratchCanvas: HTMLCanvasElement | null = null;

export function applySelectiveColorGradingToOffscreenCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  clip: TimelineClip,
  track3AdjustClip?: TimelineClip | null,
  customCubeLut?: Cube3dLut | null,
  lutIntensity: number = 1
): HTMLCanvasElement | null {
  if (!hasClipPixelColorGrading(clip, track3AdjustClip, customCubeLut)) return null;
  if (typeof document === 'undefined' || width < 4 || height < 4) return null;
  const gpuCanvas = renderGlColorPipelineToCanvas(
    source,
    width,
    height,
    clip,
    track3AdjustClip,
    customCubeLut,
    lutIntensity
  );
  if (gpuCanvas) return gpuCanvas;
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const cw = Math.max(8, Math.round(width * scale));
  const ch = Math.max(8, Math.round(height * scale));
  if (!gradingScratchCanvas) {
    gradingScratchCanvas = document.createElement('canvas');
  }
  if (gradingScratchCanvas.width !== cw || gradingScratchCanvas.height !== ch) {
    gradingScratchCanvas.width = cw;
    gradingScratchCanvas.height = ch;
  }
  const ctx = gradingScratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(source, 0, 0, cw, ch);
    const imgData = ctx.getImageData(0, 0, cw, ch);
    applyColorGradingToRgbaBuffer(imgData.data, clip, track3AdjustClip);
    ctx.putImageData(imgData, 0, 0);
    return gradingScratchCanvas;
  } catch {
    return null;
  }
}

export function resolveNormalizedRetouchParams(clip: TimelineClip | null | undefined): {
  smoothSkin: number;
  brighten: number;
  whiteTeeth: number;
  faceSlim: number;
  bodySlim: number;
} {
  if (!clip) {
    return { smoothSkin: 0, brighten: 0, whiteTeeth: 0, faceSlim: 0, bodySlim: 0 };
  }
  return {
    smoothSkin: Math.max(0, Math.min(100, clip.smoothSkin || 0)),
    brighten: Math.max(0, Math.min(100, clip.faceBrighten ?? clip.retouchBrighten ?? 0)),
    whiteTeeth: Math.max(0, Math.min(100, clip.whiteTeeth ?? clip.retouchWhiteTeeth ?? 0)),
    faceSlim: Math.max(0, Math.min(100, clip.faceSlim ?? clip.retouchVLine ?? 0)),
    bodySlim: Math.max(0, Math.min(100, clip.bodySlim ?? clip.retouchSlimBody ?? 0)),
  };
}

let beautyMainCanvas: HTMLCanvasElement | null = null;
let beautyBlurCanvas: HTMLCanvasElement | null = null;

export function applyBeautyRetouchToOffscreenCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  clip: TimelineClip
): HTMLCanvasElement | null {
  const { smoothSkin, brighten, whiteTeeth, faceSlim, bodySlim } =
    resolveNormalizedRetouchParams(clip);
  const protectSkinTone = Boolean(clip.protectSkinTone);
  const effSmooth = protectSkinTone ? Math.max(smoothSkin, 22) : smoothSkin;
  if (effSmooth <= 0 && brighten <= 0 && whiteTeeth <= 0 && faceSlim <= 0 && bodySlim <= 0 && !protectSkinTone) {
    return null;
  }
  if (typeof document === 'undefined' || width < 4 || height < 4) return null;

  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const cw = Math.max(8, Math.round(width * scale));
  const ch = Math.max(8, Math.round(height * scale));

  if (!beautyMainCanvas) beautyMainCanvas = document.createElement('canvas');
  if (!beautyBlurCanvas) beautyBlurCanvas = document.createElement('canvas');
  if (beautyMainCanvas.width !== cw || beautyMainCanvas.height !== ch) {
    beautyMainCanvas.width = cw;
    beautyMainCanvas.height = ch;
  }
  if (beautyBlurCanvas.width !== cw || beautyBlurCanvas.height !== ch) {
    beautyBlurCanvas.width = cw;
    beautyBlurCanvas.height = ch;
  }

  const mCtx = beautyMainCanvas.getContext('2d', { willReadFrequently: true });
  const bCtx = beautyBlurCanvas.getContext('2d');
  if (!mCtx || !bCtx) return null;

  try {
    mCtx.clearRect(0, 0, cw, ch);
    mCtx.save();
    const scaleX = 1 - (faceSlim / 100) * 0.045 - (bodySlim / 100) * 0.055;
    const scaleY = 1 + (bodySlim / 100) * 0.04;
    if (Math.abs(scaleX - 1) > 0.002 || Math.abs(scaleY - 1) > 0.002) {
      mCtx.translate(cw / 2, ch / 2);
      mCtx.scale(scaleX, scaleY);
      mCtx.drawImage(source, -cw / 2, -ch / 2, cw, ch);
    } else {
      mCtx.drawImage(source, 0, 0, cw, ch);
    }
    mCtx.restore();

    if (effSmooth > 0) {
      const blurPx = (1.5 + (effSmooth / 100) * 5.0).toFixed(1);
      bCtx.clearRect(0, 0, cw, ch);
      bCtx.save();
      bCtx.filter = `blur(${blurPx}px) brightness(${100 + Math.round(brighten * 0.08)}%)`;
      bCtx.drawImage(beautyMainCanvas, 0, 0, cw, ch);
      bCtx.restore();

      mCtx.save();
      mCtx.globalAlpha = Math.min(0.58, (effSmooth / 100) * 0.52);
      mCtx.drawImage(beautyBlurCanvas, 0, 0, cw, ch);
      mCtx.globalCompositeOperation = 'soft-light';
      mCtx.globalAlpha = Math.min(0.24, (effSmooth / 100) * 0.2);
      mCtx.drawImage(beautyBlurCanvas, 0, 0, cw, ch);
      mCtx.restore();
    }

    if (whiteTeeth > 0 || brighten > 0 || protectSkinTone) {
      const imgData = mCtx.getImageData(0, 0, cw, ch);
      const px = imgData.data;
      const whiteStrength = whiteTeeth / 100;
      const brightGain = 1 + (brighten / 100) * 0.14;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] === 0) continue;
        let r = px[i] * brightGain;
        let g = px[i + 1] * brightGain;
        let b = px[i + 2] * brightGain;
        if (protectSkinTone && r > g && g > b * 0.85) {
          r += (245 - r) * 0.04;
          g += (220 - g) * 0.025;
          b *= 0.96;
        }
        if (whiteStrength > 0.02) {
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          if (luma > 165) {
            const hiMask = Math.min(1, (luma - 165) / 80) * whiteStrength;
            r += (250 - r) * hiMask * 0.25;
            g += (250 - g) * hiMask * 0.25;
            b += (255 - b) * hiMask * 0.34;
          }
        }
        px[i] = Math.max(0, Math.min(255, r));
        px[i + 1] = Math.max(0, Math.min(255, g));
        px[i + 2] = Math.max(0, Math.min(255, b));
      }
      mCtx.putImageData(imgData, 0, 0);
    }

    return beautyMainCanvas;
  } catch {
    return null;
  }
}

let grainTileCanvas: HTMLCanvasElement | null = null;
let grainTileSeed = -1;

function getGrainTileCanvas(seedBucket: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!grainTileCanvas) {
    grainTileCanvas = document.createElement('canvas');
    grainTileCanvas.width = 96;
    grainTileCanvas.height = 96;
  }
  if (grainTileSeed === seedBucket) return grainTileCanvas;
  const gCtx = grainTileCanvas.getContext('2d');
  if (!gCtx) return null;
  const img = gCtx.createImageData(96, 96);
  const d = img.data;
  let state = (seedBucket * 2654435761 + 1013904223) >>> 0;
  for (let i = 0; i < d.length; i += 4) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const v = state >>> 24;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 28;
  }
  gCtx.putImageData(img, 0, 0);
  grainTileSeed = seedBucket;
  return grainTileCanvas;
}

/**
 * Draws lightweight analog cinema grain & warm highlight halation onto a render context.
 */
export function drawFilmGrainOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  grainAmount: number,
  halationAmount: number,
  timeSec: number
): void {
  const gVal = Math.max(0, Math.min(100, grainAmount || 0));
  const hVal = Math.max(0, Math.min(100, halationAmount || 0));
  if (gVal <= 0 && hVal <= 0) return;

  if (hVal > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.1,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    const alpha = Math.min(0.28, (hVal / 100) * 0.24);
    grad.addColorStop(0, `rgba(255, 165, 110, ${alpha.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 85, 45, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (gVal > 0) {
    const seedBucket = Math.floor(Math.max(0, timeSec) * 24) % 12;
    const tile = getGrainTileCanvas(seedBucket);
    if (tile) {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(0.65, (gVal / 100) * 0.55);
      const pattern = ctx.createPattern(tile, 'repeat');
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }
  }
}

export interface SplitCompareRect {
  dividerX: number;
  leftWidth: number;
  rightX: number;
  rightWidth: number;
}

export function computeSplitCompareClipRect(
  canvasWidth: number,
  splitPercent: number
): SplitCompareRect {
  const safeW = Math.max(1, canvasWidth);
  const ratio = Math.max(0.05, Math.min(0.95, (Number.isFinite(splitPercent) ? splitPercent : 50) / 100));
  const dividerX = Math.round(safeW * ratio);
  return {
    dividerX,
    leftWidth: dividerX,
    rightX: dividerX,
    rightWidth: Math.max(0, safeW - dividerX),
  };
}

/**
 * Clips canvas region for Left (original ungraded) or Right (graded) split-view wipe comparison.
 */
export function applySplitBeforeAfterClip(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  splitPercent: number,
  side: 'before' | 'after'
): void {
  const rect = computeSplitCompareClipRect(canvasWidth, splitPercent);
  ctx.beginPath();
  if (side === 'before') {
    ctx.rect(0, 0, rect.leftWidth, canvasHeight);
  } else {
    ctx.rect(rect.rightX, 0, rect.rightWidth, canvasHeight);
  }
  ctx.clip();
}

/**
 * Computes overscan zoom compensation factor for digital video stabilization presets.
 */
export function computeStabilizeCropScale(
  stabilizeLevel?: TimelineClip['stabilizeLevel']
): number {
  switch (stabilizeLevel) {
    case 'minimum_cut':
      return 1.03;
    case 'recommended':
      return 1.06;
    case 'most_stable':
      return 1.12;
    default:
      return 1.0;
  }
}

export function clampPipCornerRadius(width: number, height: number, cornerRadius: number): number {
  const maxRadius = Math.max(0, Math.min(width, height) / 2);
  return Math.max(0, Math.min(maxRadius, Number.isFinite(cornerRadius) ? cornerRadius : 0));
}

/**
 * Clips a rectangular overlay (PIP / image card) with rounded corners and optionally strokes a border.
 */
export function applyPipRoundedCornerClip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  cornerRadius: number
): void {
  const r = clampPipCornerRadius(width, height, cornerRadius);
  if (r <= 0.5) return;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, r);
  ctx.clip();
}

export function drawPipBorderOutline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  cornerRadius: number,
  borderWidth: number,
  borderColor: string = '#FFFFFF'
): void {
  const bw = Math.max(0, Math.min(24, Number.isFinite(borderWidth) ? borderWidth : 0));
  if (bw <= 0) return;
  const r = clampPipCornerRadius(width, height, cornerRadius);
  ctx.save();
  ctx.strokeStyle = borderColor || '#FFFFFF';
  ctx.lineWidth = bw;
  ctx.beginPath();
  if (r > 0.5) {
    ctx.roundRect(x, y, width, height, r);
  } else {
    ctx.rect(x, y, width, height);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Downsamples raw Float32 PCM channel samples into normalized hybrid Peak+RMS waveform peaks [0.03 .. 1.0].
 * Supports mixing extra channels (stereo/surround) and gates true silence to a flat low baseline.
 */
export function generateWaveformPeaksFromChannelData(
  samples: ArrayLike<number>,
  targetBars: number = 96,
  extraChannels?: ReadonlyArray<ArrayLike<number>>
): number[] {
  const len = samples.length;
  const bars = Math.max(4, Math.min(4000, Math.round(targetBars)));
  if (len === 0) {
    return Array.from({ length: bars }, () => 0.03);
  }

  const rawEnv = new Float64Array(bars);
  const step = len / bars;
  let peakMax = 0;

  for (let b = 0; b < bars; b++) {
    const start = Math.floor(b * step);
    const end = Math.max(start + 1, Math.min(len, Math.floor((b + 1) * step)));
    const stride = Math.max(1, Math.floor((end - start) / 64));
    let sumSq = 0;
    let localPeak = 0;
    let count = 0;
    for (let i = start; i < end; i += stride) {
      let s = Number(samples[i]) || 0;
      if (extraChannels && extraChannels.length > 0) {
        let sum = s;
        let chTotal = 1;
        for (let chIdx = 0; chIdx < extraChannels.length; chIdx++) {
          const chArr = extraChannels[chIdx];
          if (i < chArr.length) {
            sum += Number(chArr[i]) || 0;
            chTotal++;
          }
        }
        s = sum / chTotal;
      }
      const absS = Math.abs(s);
      if (absS > localPeak) localPeak = absS;
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const env = localPeak * 0.55 + rms * 0.45;
    rawEnv[b] = env;
    if (env > peakMax) peakMax = env;
  }

  if (peakMax <= 0.0015) {
    return Array.from({ length: bars }, () => 0.03);
  }

  const out: number[] = new Array(bars);
  for (let b = 0; b < bars; b++) {
    const norm = rawEnv[b] / peakMax;
    out[b] = norm < 0.012 ? 0.03 : Number(Math.max(0.04, Math.min(1, norm)).toFixed(3));
  }
  return out;
}

export interface SubtitleLaneBox {
  id: string;
  desiredCenterY: number;
  halfH: number;
}

/**
 * Two-pass bottom-up vertical solver guaranteeing multiple simultaneous captions (e.g. bilingual
 * original + translated tracks) never overlap each other and never overflow past the viewport bottom.
 */
export function resolveVerticalSubtitleLanes(
  boxes: SubtitleLaneBox[],
  viewportH: number,
  options: { minGap?: number; topMargin?: number; bottomMargin?: number } = {}
): Record<string, number> {
  const result: Record<string, number> = {};
  if (boxes.length === 0) return result;

  const minGap = Math.max(4, options.minGap ?? Math.round(viewportH * 0.022));
  const topMargin = Math.max(6, options.topMargin ?? 10);
  const bottomMargin = Math.max(10, options.bottomMargin ?? Math.round(viewportH * 0.03));

  const sorted = boxes
    .map((b) => ({
      id: b.id,
      centerY: b.desiredCenterY,
      halfH: Math.max(8, b.halfH),
    }))
    .sort((a, b) => a.centerY - b.centerY);

  // Clamp bottom-most caption cleanly inside viewport safe area first
  const lastIdx = sorted.length - 1;
  sorted[lastIdx].centerY = Math.min(
    viewportH - bottomMargin - sorted[lastIdx].halfH,
    Math.max(topMargin + sorted[lastIdx].halfH, sorted[lastIdx].centerY)
  );

  // Bottom-up pass: push overlapping upper boxes upward so upper & lower lanes keep >= minGap
  for (let i = lastIdx - 1; i >= 0; i--) {
    const upper = sorted[i];
    const lower = sorted[i + 1];
    const maxAllowedCenter = lower.centerY - lower.halfH - minGap - upper.halfH;
    if (upper.centerY > maxAllowedCenter) {
      upper.centerY = maxAllowedCenter;
    }
  }

  // Clamp top-most caption above top margin and cascade gently only if tall stack exceeds viewport
  if (sorted[0].centerY < topMargin + sorted[0].halfH) {
    sorted[0].centerY = topMargin + sorted[0].halfH;
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      cur.centerY = Math.max(cur.centerY, prev.centerY + prev.halfH + minGap + cur.halfH);
    }
  }

  for (const item of sorted) {
    result[item.id] = item.centerY;
  }
  return result;
}

const FILTER_ALIAS_MAP: Record<string, string> = {
  noir: 'bw',
  noir_bw: 'bw',
  leica_mono: 'bw',
  ilford_hp5: 'vintage',
  silver_selenium: 'cool',
  food_warm: 'warm',
  original: 'none',
};

const TRANSITION_ALIAS_MAP: Record<string, string> = {
  overlay: 'cross_dissolve',
  dissolve: 'cross_dissolve',
  slide: 'slide_left',
  camera: 'zoom_in',
  light_flash: 'white_flash',
  glitch: 'glitch_transition',
};

const VISUAL_EFFECT_ALIAS_MAP: Record<string, string> = {
  laser_body: 'neon_outline',
  neon_aura: 'neon_glow',
};

const CAMERA_MOTION_EFFECT_IDS = new Set([
  'shake',
  'bass_impact',
  'zoom_pulse',
  'ken_burns',
  'dolly_zoom',
  'anamorphic_flare',
  'vhs_tracking',
  'film_gate',
]);

export function validateFilterPreset(filterId: string | undefined): {
  valid: boolean;
  normalizedId: string;
  cssFilter: string;
  catalogEntry: (typeof FILTER_CATALOG)[number] | null;
} {
  const raw = (filterId || 'none').trim();
  const canonical = FILTER_ALIAS_MAP[raw] || raw;
  const direct = FILTER_CATALOG.find((f) => f.id === raw);
  const entry = direct || FILTER_CATALOG.find((f) => f.id === canonical) || null;
  const cssFilter = FILTER_CSS_MAP[raw] ?? FILTER_CSS_MAP[canonical] ?? '';
  return {
    valid: Boolean(entry || raw in FILTER_CSS_MAP || raw === 'none'),
    normalizedId: entry ? entry.id : raw in FILTER_CSS_MAP ? raw : 'none',
    cssFilter,
    catalogEntry: entry,
  };
}

export function validateTransitionPreset(
  transitionId: string | undefined,
  durationSec?: number
): {
  valid: boolean;
  normalizedId: string;
  clampedDurationSec: number;
  catalogEntry: (typeof TRANSITION_CATALOG)[number] | null;
} {
  const raw = (transitionId || 'none').trim();
  const canonical = TRANSITION_ALIAS_MAP[raw] || raw;
  const entry =
    TRANSITION_CATALOG.find((t) => t.id === raw) ||
    TRANSITION_CATALOG.find((t) => t.id === canonical) ||
    null;
  const fallbackDur = entry?.dur ?? 0.6;
  const clampedDurationSec = Number(
    Math.max(0.15, Math.min(3.0, Number.isFinite(durationSec) && (durationSec || 0) > 0 ? durationSec! : fallbackDur)).toFixed(2)
  );
  return {
    valid: Boolean(entry),
    normalizedId: entry ? entry.id : 'none',
    clampedDurationSec,
    catalogEntry: entry,
  };
}

export function validateVisualEffectPreset(effectId: string | undefined): {
  valid: boolean;
  normalizedId: string;
  hasCameraMotion: boolean;
  hasOverlay: boolean;
  catalogEntry: (typeof VISUAL_EFFECT_CATALOG)[number] | null;
} {
  const raw = (effectId || 'none').trim();
  const canonical = VISUAL_EFFECT_ALIAS_MAP[raw] || raw;
  const entry =
    VISUAL_EFFECT_CATALOG.find((fx) => fx.id === raw) ||
    VISUAL_EFFECT_CATALOG.find((fx) => fx.id === canonical) ||
    null;
  const normalizedId = entry ? entry.id : 'none';
  const runtimeFamily = resolveVisualEffectRuntimeFamily(normalizedId);
  return {
    valid: Boolean(entry),
    normalizedId,
    hasCameraMotion: CAMERA_MOTION_EFFECT_IDS.has(runtimeFamily),
    hasOverlay: normalizedId !== 'none',
    catalogEntry: entry,
  };
}

export function resolveColorGradeSummary(
  clip: TimelineClip,
  globalAdjustments?: GlobalAdjustmentLayer | null,
  track3AdjustClip?: TimelineClip | null
): {
  hasAnyGrade: boolean;
  cssFilter: string;
  hasPixelGrading: boolean;
  hasVignetteOrTint: boolean;
  normalizedFilterId: string;
} {
  const filterInfo = validateFilterPreset(
    clip.filterPreset || track3AdjustClip?.filterPreset || 'none'
  );
  const cssFilter = buildClipCanvasFilterString(clip, globalAdjustments, track3AdjustClip);
  const hasPixelGrading = hasClipPixelColorGrading(clip, track3AdjustClip);
  const totalVignette =
    (clip.vignette || 0) +
    (globalAdjustments?.enabled ? globalAdjustments.vignette : 0) +
    (track3AdjustClip?.vignette || 0);
  const totalTint = (clip.tint || 0) + (track3AdjustClip?.tint || 0);
  const hasVignetteOrTint =
    Math.abs(totalVignette) > 0.001 ||
    Math.abs(totalTint) >= 2 ||
    Boolean(clip.relightEnabled && clip.relightMode && clip.relightMode !== 'none');

  return {
    hasAnyGrade: Boolean(cssFilter || hasPixelGrading || hasVignetteOrTint),
    cssFilter,
    hasPixelGrading,
    hasVignetteOrTint,
    normalizedFilterId: filterInfo.normalizedId,
  };
}
