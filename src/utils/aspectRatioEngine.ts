/**
 * Zero-dependency NLE aspect ratio presets, letterbox/cover geometry math,
 * title/subtitle safe-zone bounds, and codec-aligned resolution scaling.
 */

export type AspectRatioId = '9:16' | '16:9' | '1:1' | '4:3' | '4:5' | '21:9';

export type AspectOrientation = 'portrait' | 'landscape' | 'square';

export type AspectScaleMode = 'fit' | 'fill' | 'contain' | 'cover' | 'stretch';

export type ResolutionTier = '480p' | '540p' | '720p' | '1080p' | '1440p' | '4k';

export type PlatformSafeOverlay =
  | 'default'
  | 'tiktok'
  | 'youtube_shorts'
  | 'instagram_reels';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AspectRatioPreset {
  id: AspectRatioId;
  label: string;
  widthRatio: number;
  heightRatio: number;
  ratio: number;
  orientation: AspectOrientation;
  defaultResolution: { width: number; height: number };
  platforms: readonly string[];
}

export interface AspectFitFillOptions {
  anchorX?: number;
  anchorY?: number;
}

export interface AspectFitFillResult {
  mode: 'fit' | 'fill' | 'stretch';
  drawRect: Rect;
  sourceCropRect: Rect;
  visibleRect: Rect;
  letterboxBars: Rect[];
  scaleX: number;
  scaleY: number;
}

export interface SafeZoneOptions {
  actionMarginPct?: number;
  titleMarginPct?: number;
  platformOverlay?: PlatformSafeOverlay;
}

export interface SafeZoneResult {
  canvas: Rect;
  actionSafe: Rect;
  titleSafe: Rect;
  subtitleSafe: Rect;
  uiObstructions: Rect[];
}

export interface ExportDimensionsOptions {
  alignment?: number;
  orientationOverride?: 'portrait' | 'landscape';
}

export interface ResolvedExportDimensions {
  width: number;
  height: number;
  aspectRatio: number;
  shortEdge: number;
  longEdge: number;
  orientation: AspectOrientation;
}

export const ASPECT_RATIO_PRESETS: Readonly<Record<AspectRatioId, AspectRatioPreset>> = {
  '9:16': {
    id: '9:16',
    label: '9:16 Vertical',
    widthRatio: 9,
    heightRatio: 16,
    ratio: 9 / 16,
    orientation: 'portrait',
    defaultResolution: { width: 1080, height: 1920 },
    platforms: ['TikTok', 'YouTube Shorts', 'Instagram Reels'],
  },
  '16:9': {
    id: '16:9',
    label: '16:9 Widescreen',
    widthRatio: 16,
    heightRatio: 9,
    ratio: 16 / 9,
    orientation: 'landscape',
    defaultResolution: { width: 1920, height: 1080 },
    platforms: ['YouTube', 'TV', 'Desktop'],
  },
  '1:1': {
    id: '1:1',
    label: '1:1 Square',
    widthRatio: 1,
    heightRatio: 1,
    ratio: 1,
    orientation: 'square',
    defaultResolution: { width: 1080, height: 1080 },
    platforms: ['Instagram Feed', 'LinkedIn', 'Facebook'],
  },
  '4:3': {
    id: '4:3',
    label: '4:3 Classic',
    widthRatio: 4,
    heightRatio: 3,
    ratio: 4 / 3,
    orientation: 'landscape',
    defaultResolution: { width: 1440, height: 1080 },
    platforms: ['Retro TV', 'iPad', 'Presentation'],
  },
  '4:5': {
    id: '4:5',
    label: '4:5 Social Portrait',
    widthRatio: 4,
    heightRatio: 5,
    ratio: 4 / 5,
    orientation: 'portrait',
    defaultResolution: { width: 1080, height: 1350 },
    platforms: ['Instagram Feed', 'Facebook Ads'],
  },
  '21:9': {
    id: '21:9',
    label: '21:9 Cinema Ultrawide',
    widthRatio: 21,
    heightRatio: 9,
    ratio: 21 / 9,
    orientation: 'landscape',
    defaultResolution: { width: 2520, height: 1080 },
    platforms: ['Cinema Scope', 'Ultrawide Monitor'],
  },
};

export const ASPECT_RATIO_LIST: readonly AspectRatioPreset[] = [
  ASPECT_RATIO_PRESETS['9:16'],
  ASPECT_RATIO_PRESETS['16:9'],
  ASPECT_RATIO_PRESETS['1:1'],
  ASPECT_RATIO_PRESETS['4:3'],
  ASPECT_RATIO_PRESETS['4:5'],
  ASPECT_RATIO_PRESETS['21:9'],
];

const RESOLUTION_TIER_SHORT_EDGE: Record<ResolutionTier, number> = {
  '480p': 480,
  '540p': 540,
  '720p': 720,
  '1080p': 1080,
  '1440p': 1440,
  '4k': 2160,
};

function assertPositiveDimension(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive finite number, got ${value}`);
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

function roundPx(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function getAspectRatioPreset(id: AspectRatioId): AspectRatioPreset {
  return ASPECT_RATIO_PRESETS[id];
}

export function computeAspectFitFillRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  mode: AspectScaleMode = 'fit',
  options: AspectFitFillOptions = {},
): AspectFitFillResult {
  assertPositiveDimension(sourceWidth, 'sourceWidth');
  assertPositiveDimension(sourceHeight, 'sourceHeight');
  assertPositiveDimension(targetWidth, 'targetWidth');
  assertPositiveDimension(targetHeight, 'targetHeight');

  const anchorX = clamp01(options.anchorX ?? 0.5);
  const anchorY = clamp01(options.anchorY ?? 0.5);

  const normalizedMode: 'fit' | 'fill' | 'stretch' =
    mode === 'contain' ? 'fit' : mode === 'cover' ? 'fill' : mode;

  if (normalizedMode === 'stretch') {
    const rect: Rect = { x: 0, y: 0, width: targetWidth, height: targetHeight };
    return {
      mode: 'stretch',
      drawRect: rect,
      sourceCropRect: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
      visibleRect: { ...rect },
      letterboxBars: [],
      scaleX: targetWidth / sourceWidth,
      scaleY: targetHeight / sourceHeight,
    };
  }

  const ratioX = targetWidth / sourceWidth;
  const ratioY = targetHeight / sourceHeight;
  const scale = normalizedMode === 'fit' ? Math.min(ratioX, ratioY) : Math.max(ratioX, ratioY);

  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;

  if (normalizedMode === 'fit') {
    const slackX = Math.max(0, targetWidth - drawWidth);
    const slackY = Math.max(0, targetHeight - drawHeight);
    const drawX = slackX * anchorX;
    const drawY = slackY * anchorY;

    const drawRect: Rect = {
      x: roundPx(drawX),
      y: roundPx(drawY),
      width: roundPx(drawWidth),
      height: roundPx(drawHeight),
    };

    const letterboxBars: Rect[] = [];
    const eps = 1e-4;
    if (slackY > eps) {
      if (drawY > eps) {
        letterboxBars.push({ x: 0, y: 0, width: targetWidth, height: roundPx(drawY) });
      }
      const bottomH = targetHeight - (drawY + drawHeight);
      if (bottomH > eps) {
        letterboxBars.push({
          x: 0,
          y: roundPx(drawY + drawHeight),
          width: targetWidth,
          height: roundPx(bottomH),
        });
      }
    }
    if (slackX > eps) {
      if (drawX > eps) {
        letterboxBars.push({ x: 0, y: 0, width: roundPx(drawX), height: targetHeight });
      }
      const rightW = targetWidth - (drawX + drawWidth);
      if (rightW > eps) {
        letterboxBars.push({
          x: roundPx(drawX + drawWidth),
          y: 0,
          width: roundPx(rightW),
          height: targetHeight,
        });
      }
    }

    return {
      mode: 'fit',
      drawRect,
      sourceCropRect: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
      visibleRect: { ...drawRect },
      letterboxBars,
      scaleX: scale,
      scaleY: scale,
    };
  }

  // 'fill' (cover)
  const overflowX = Math.max(0, drawWidth - targetWidth);
  const overflowY = Math.max(0, drawHeight - targetHeight);
  const drawX = -overflowX * anchorX;
  const drawY = -overflowY * anchorY;

  const cropWidth = targetWidth / scale;
  const cropHeight = targetHeight / scale;
  const cropX = Math.max(0, sourceWidth - cropWidth) * anchorX;
  const cropY = Math.max(0, sourceHeight - cropHeight) * anchorY;

  return {
    mode: 'fill',
    drawRect: {
      x: roundPx(drawX),
      y: roundPx(drawY),
      width: roundPx(drawWidth),
      height: roundPx(drawHeight),
    },
    sourceCropRect: {
      x: roundPx(cropX),
      y: roundPx(cropY),
      width: roundPx(cropWidth),
      height: roundPx(cropHeight),
    },
    visibleRect: { x: 0, y: 0, width: targetWidth, height: targetHeight },
    letterboxBars: [],
    scaleX: scale,
    scaleY: scale,
  };
}

function insetRect(width: number, height: number, leftPct: number, topPct: number, rightPct: number, bottomPct: number): Rect {
  const x = roundPx(width * leftPct);
  const y = roundPx(height * topPct);
  const w = roundPx(Math.max(0, width * (1 - leftPct - rightPct)));
  const h = roundPx(Math.max(0, height * (1 - topPct - bottomPct)));
  return { x, y, width: w, height: h };
}

export function computeSafeZoneRects(
  canvasWidth: number,
  canvasHeight: number,
  aspectRatioId?: AspectRatioId,
  options: SafeZoneOptions = {},
): SafeZoneResult {
  assertPositiveDimension(canvasWidth, 'canvasWidth');
  assertPositiveDimension(canvasHeight, 'canvasHeight');

  const actionPct = clamp01(options.actionMarginPct ?? 0.05);
  const titlePct = clamp01(options.titleMarginPct ?? 0.1);
  const isVertical =
    aspectRatioId === '9:16' ||
    aspectRatioId === '4:5' ||
    canvasHeight > canvasWidth;

  const overlay: PlatformSafeOverlay =
    options.platformOverlay ?? (aspectRatioId === '9:16' ? 'tiktok' : 'default');

  const canvas: Rect = { x: 0, y: 0, width: canvasWidth, height: canvasHeight };
  const actionSafe = insetRect(canvasWidth, canvasHeight, actionPct, actionPct, actionPct, actionPct);
  const titleSafe = insetRect(canvasWidth, canvasHeight, titlePct, titlePct, titlePct, titlePct);

  const uiObstructions: Rect[] = [];
  let subtitleSafe: Rect;

  if (overlay === 'tiktok' || overlay === 'youtube_shorts' || overlay === 'instagram_reels') {
    const topBarPct = overlay === 'tiktok' ? 0.11 : 0.1;
    const bottomBarPct = overlay === 'instagram_reels' ? 0.24 : 0.22;
    const rightRailPct = 0.14;
    const leftPadPct = 0.06;

    uiObstructions.push(
      { x: 0, y: 0, width: canvasWidth, height: roundPx(canvasHeight * topBarPct) },
      {
        x: 0,
        y: roundPx(canvasHeight * (1 - bottomBarPct)),
        width: canvasWidth,
        height: roundPx(canvasHeight * bottomBarPct),
      },
      {
        x: roundPx(canvasWidth * (1 - rightRailPct)),
        y: roundPx(canvasHeight * 0.38),
        width: roundPx(canvasWidth * rightRailPct),
        height: roundPx(canvasHeight * (0.62 - bottomBarPct)),
      },
    );

    const subTopPct = 0.56;
    const subBottomPct = bottomBarPct + 0.02;
    subtitleSafe = insetRect(
      canvasWidth,
      canvasHeight,
      leftPadPct,
      subTopPct,
      rightRailPct + 0.02,
      subBottomPct,
    );
  } else if (isVertical) {
    subtitleSafe = insetRect(canvasWidth, canvasHeight, 0.08, 0.62, 0.08, 0.16);
  } else {
    // Landscape / square lower-third subtitle band inside title-safe bounds
    subtitleSafe = insetRect(canvasWidth, canvasHeight, titlePct, 0.72, titlePct, 0.08);
  }

  return {
    canvas,
    actionSafe,
    titleSafe,
    subtitleSafe,
    uiObstructions,
  };
}

function alignDimension(value: number, alignment: number): number {
  const step = Math.max(1, Math.round(alignment));
  const rounded = Math.round(value / step) * step;
  return Math.max(step, rounded);
}

export function resolveExportDimensionsForRatio(
  ratioInput: AspectRatioId | { widthRatio: number; heightRatio: number },
  targetTier: ResolutionTier | number = '1080p',
  options: ExportDimensionsOptions = {},
): ResolvedExportDimensions {
  const alignment = options.alignment ?? 2;
  if (!Number.isFinite(alignment) || alignment < 1) {
    throw new Error(`alignment must be >= 1, got ${alignment}`);
  }

  let wRatio: number;
  let hRatio: number;
  if (typeof ratioInput === 'string') {
    const preset = ASPECT_RATIO_PRESETS[ratioInput];
    if (!preset) {
      throw new Error(`Unknown aspect ratio preset: "${ratioInput}"`);
    }
    wRatio = preset.widthRatio;
    hRatio = preset.heightRatio;
  } else {
    assertPositiveDimension(ratioInput.widthRatio, 'widthRatio');
    assertPositiveDimension(ratioInput.heightRatio, 'heightRatio');
    wRatio = ratioInput.widthRatio;
    hRatio = ratioInput.heightRatio;
  }

  const baseShortEdge =
    typeof targetTier === 'number'
      ? targetTier
      : RESOLUTION_TIER_SHORT_EDGE[targetTier];
  assertPositiveDimension(baseShortEdge, 'targetTier');

  let orientation: AspectOrientation =
    wRatio > hRatio ? 'landscape' : wRatio < hRatio ? 'portrait' : 'square';

  if (options.orientationOverride && orientation !== 'square') {
    if (options.orientationOverride !== orientation) {
      const tmp = wRatio;
      wRatio = hRatio;
      hRatio = tmp;
      orientation = options.orientationOverride;
    }
  }

  const shortEdge = alignDimension(baseShortEdge, alignment);
  const ratioScalar = Math.max(wRatio, hRatio) / Math.min(wRatio, hRatio);
  const longEdge = alignDimension(shortEdge * ratioScalar, alignment);

  const width = orientation === 'portrait' ? shortEdge : longEdge;
  const height = orientation === 'portrait' ? longEdge : shortEdge;

  return {
    width,
    height,
    aspectRatio: Math.round((width / height) * 10000) / 10000,
    shortEdge,
    longEdge,
    orientation,
  };
}
