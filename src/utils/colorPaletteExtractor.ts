/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure zero-dependency RGBA frame dominant color extractor and WCAG 2.1 caption legibility
 * helper for TDO-CUT. Supports quantized histogram and median-cut color quantization,
 * WCAG 2.1 contrast calculation, and accessible subtitle foreground/outline recommendation.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface DominantColorSwatch {
  rgb: RgbColor;
  hex: string;
  pixelCount: number;
  ratio: number;
  relativeLuminance: number;
}

export interface FrameRegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
  frameWidth: number;
  frameHeight: number;
}

export interface ExtractPaletteOptions {
  /** Maximum number of dominant colors to return (default 5). */
  maxColors?: number;
  /** Color extraction algorithm: 'median-cut' or 'quantized-histogram' (default 'median-cut'). */
  method?: 'median-cut' | 'quantized-histogram';
  /** Bits per channel for histogram binning (1..8; default 5 for median-cut, 4 for histogram). */
  quantizeBits?: number;
  /** Pixel sampling stride (>= 1). Auto-scaled against `maxSamples` when omitted. */
  stride?: number;
  /** Maximum sampled pixels when stride is auto-calculated (default 16384). */
  maxSamples?: number;
  /** Minimum alpha (0..255) for a pixel to be sampled (default 128). */
  minAlpha?: number;
  /** Optional sub-region of the frame to sample (e.g. lower subtitle band). */
  region?: FrameRegionRect;
}

export interface PaletteExtractionResult {
  colors: DominantColorSwatch[];
  averageRgb: RgbColor;
  averageHex: string;
  averageLuminance: number;
  sampledPixels: number;
  method: 'median-cut' | 'quantized-histogram';
}

export type WcagGrade = 'AAA' | 'AA' | 'AA-Large' | 'Fail';

export interface WcagLegibilityEvaluation {
  contrastRatio: number;
  passesAA: boolean;
  passesAALarge: boolean;
  passesAAA: boolean;
  passesAAALarge: boolean;
  grade: WcagGrade;
}

export interface SubtitleStyleRecommendationOptions {
  /** Candidate subtitle text hex colors evaluated in preference order. */
  candidateForegrounds?: readonly string[];
  /** Target WCAG conformance level (default 'AA'). */
  targetLevel?: 'AA' | 'AAA' | 'AA-Large';
  /** Whether the caption size meets WCAG large-text criteria (>=18pt or >=14pt bold). */
  isLargeText?: boolean;
  /** Color extraction method for background analysis (default 'median-cut'). */
  method?: 'median-cut' | 'quantized-histogram';
  /** Optional sub-region of the frame where captions will sit. */
  region?: FrameRegionRect;
  /** Optional sampling stride (>= 1). */
  stride?: number;
  /** Minimum alpha (0..255) for sampled frame pixels (default 128). */
  minAlpha?: number;
  /** Maximum dominant palette swatches to inspect (default 5). */
  maxPaletteColors?: number;
}

export interface SubtitleLegibilityRecommendation {
  foregroundHex: string;
  outlineHex: string;
  outlineWidthPx: number;
  backgroundBoxHex: string | null;
  backgroundBoxAlpha: number;
  minContrastAgainstPalette: number;
  contrastAgainstAverage: number;
  wcagGrade: WcagGrade;
  dominantBackgroundColors: DominantColorSwatch[];
  reason: string;
}

interface ColorBucketEntry {
  rSum: number;
  gSum: number;
  bSum: number;
  count: number;
  meanR: number;
  meanG: number;
  meanB: number;
}

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHexByte(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0').toUpperCase();
}

/**
 * Formats an RGB color object into `#RRGGBB` uppercase hex string.
 */
export function rgbToHex(rgb: RgbColor): string {
  return `#${toHexByte(rgb.r)}${toHexByte(rgb.g)}${toHexByte(rgb.b)}`;
}

/**
 * Parses a CSS hex color (`#RGB`, `#RRGGBB`, or `#RRGGBBAA`) into `{ r, g, b }`.
 */
export function parseHexColor(hex: string): RgbColor {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned) || /^[0-9a-fA-F]{8}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  throw new Error(`Invalid hex color: "${hex}"`);
}

function resolveColor(color: RgbColor | string): RgbColor {
  if (typeof color === 'string') {
    return parseHexColor(color);
  }
  return {
    r: clampByte(color.r),
    g: clampByte(color.g),
    b: clampByte(color.b),
  };
}

function linearizeSrgbChannel(channel255: number): number {
  const srgb = clampByte(channel255) / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

/**
 * Computes the WCAG 2.1 relative luminance `L` in `[0, 1]` for an sRGB color or hex string.
 */
export function computeRelativeLuminance(color: RgbColor | string): number {
  const rgb = resolveColor(color);
  const r = linearizeSrgbChannel(rgb.r);
  const g = linearizeSrgbChannel(rgb.g);
  const b = linearizeSrgbChannel(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes the WCAG 2.1 contrast ratio `(L1 + 0.05) / (L2 + 0.05)` in `[1, 21]`.
 */
export function computeWcagContrastRatio(
  foreground: RgbColor | string,
  background: RgbColor | string
): number {
  const lumA = computeRelativeLuminance(foreground);
  const lumB = computeRelativeLuminance(background);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  const ratio = (lighter + 0.05) / (darker + 0.05);
  return Math.round(ratio * 100) / 100;
}

/**
 * Evaluates a foreground/background color pair against WCAG 2.1 AA and AAA thresholds.
 */
export function evaluateWcagLegibility(
  foreground: RgbColor | string,
  background: RgbColor | string
): WcagLegibilityEvaluation {
  const contrastRatio = computeWcagContrastRatio(foreground, background);
  const passesAA = contrastRatio >= 4.5;
  const passesAALarge = contrastRatio >= 3.0;
  const passesAAA = contrastRatio >= 7.0;
  const passesAAALarge = contrastRatio >= 4.5;

  let grade: WcagGrade = 'Fail';
  if (passesAAA) grade = 'AAA';
  else if (passesAA) grade = 'AA';
  else if (passesAALarge) grade = 'AA-Large';

  return {
    contrastRatio,
    passesAA,
    passesAALarge,
    passesAAA,
    passesAAALarge,
    grade,
  };
}

function collectSampledPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  options: ExtractPaletteOptions
): {
  buckets: ColorBucketEntry[];
  sampledPixels: number;
  totalR: number;
  totalG: number;
  totalB: number;
} {
  const totalPixelsInBuffer = Math.floor(rgba.length / 4);
  if (totalPixelsInBuffer <= 0) {
    return { buckets: [], sampledPixels: 0, totalR: 0, totalG: 0, totalB: 0 };
  }

  const method = options.method ?? 'median-cut';
  const defaultBits = method === 'quantized-histogram' ? 4 : 5;
  const quantizeBits =
    typeof options.quantizeBits === 'number' && Number.isInteger(options.quantizeBits)
      ? Math.max(1, Math.min(8, options.quantizeBits))
      : defaultBits;
  const shift = 8 - quantizeBits;
  const minAlpha =
    typeof options.minAlpha === 'number' && Number.isFinite(options.minAlpha)
      ? Math.max(0, Math.min(255, options.minAlpha))
      : 128;
  const maxSamples =
    typeof options.maxSamples === 'number' && options.maxSamples >= 1
      ? Math.floor(options.maxSamples)
      : 16384;

  const bucketMap = new Map<number, { rSum: number; gSum: number; bSum: number; count: number }>();
  let sampledPixels = 0;
  let totalR = 0;
  let totalG = 0;
  let totalB = 0;

  const addPixel = (offset: number) => {
    const a = rgba[offset + 3];
    if (a < minAlpha) return;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];

    sampledPixels++;
    totalR += r;
    totalG += g;
    totalB += b;

    const qr = r >> shift;
    const qg = g >> shift;
    const qb = b >> shift;
    const key = (qr << (quantizeBits * 2)) | (qg << quantizeBits) | qb;

    const existing = bucketMap.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count++;
    } else {
      bucketMap.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
    }
  };

  const region = options.region;
  if (region && region.frameWidth > 0 && region.frameHeight > 0) {
    const x0 = Math.max(0, Math.floor(region.x));
    const y0 = Math.max(0, Math.floor(region.y));
    const x1 = Math.min(region.frameWidth, Math.ceil(region.x + region.width));
    const y1 = Math.min(region.frameHeight, Math.ceil(region.y + region.height));
    const regionPixels = Math.max(0, (x1 - x0) * (y1 - y0));
    const stride =
      typeof options.stride === 'number' && options.stride >= 1
        ? Math.floor(options.stride)
        : Math.max(1, Math.floor(Math.sqrt(regionPixels / maxSamples)));

    for (let y = y0; y < y1; y += stride) {
      for (let x = x0; x < x1; x += stride) {
        const offset = (y * region.frameWidth + x) * 4;
        if (offset + 3 < rgba.length) {
          addPixel(offset);
        }
      }
    }
  } else {
    const stride =
      typeof options.stride === 'number' && options.stride >= 1
        ? Math.floor(options.stride)
        : Math.max(1, Math.floor(totalPixelsInBuffer / maxSamples));

    for (let p = 0; p < totalPixelsInBuffer; p += stride) {
      addPixel(p * 4);
    }
  }

  const buckets: ColorBucketEntry[] = [];
  for (const entry of bucketMap.values()) {
    buckets.push({
      rSum: entry.rSum,
      gSum: entry.gSum,
      bSum: entry.bSum,
      count: entry.count,
      meanR: entry.rSum / entry.count,
      meanG: entry.gSum / entry.count,
      meanB: entry.bSum / entry.count,
    });
  }

  return { buckets, sampledPixels, totalR, totalG, totalB };
}

function runMedianCut(buckets: ColorBucketEntry[], maxColors: number): ColorBucketEntry[][] {
  if (buckets.length === 0) return [];
  let boxes: ColorBucketEntry[][] = [buckets.slice()];

  while (boxes.length < maxColors) {
    // Pick the splittable box with highest weighted color range * pixel count
    let bestBoxIndex = -1;
    let bestScore = -1;
    let bestChannel: 'meanR' | 'meanG' | 'meanB' = 'meanR';

    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.length < 2) continue;

      let minR = 255, maxR = 0;
      let minG = 255, maxG = 0;
      let minB = 255, maxB = 0;
      let totalCount = 0;

      for (const b of box) {
        if (b.meanR < minR) minR = b.meanR;
        if (b.meanR > maxR) maxR = b.meanR;
        if (b.meanG < minG) minG = b.meanG;
        if (b.meanG > maxG) maxG = b.meanG;
        if (b.meanB < minB) minB = b.meanB;
        if (b.meanB > maxB) maxB = b.meanB;
        totalCount += b.count;
      }

      const rangeR = maxR - minR;
      const rangeG = maxG - minG;
      const rangeB = maxB - minB;
      const maxRange = Math.max(rangeR, rangeG, rangeB);
      if (maxRange <= 0) continue;

      const score = maxRange * Math.sqrt(totalCount);
      if (score > bestScore) {
        bestScore = score;
        bestBoxIndex = i;
        bestChannel =
          rangeR >= rangeG && rangeR >= rangeB
            ? 'meanR'
            : rangeG >= rangeB
              ? 'meanG'
              : 'meanB';
      }
    }

    if (bestBoxIndex === -1) break;

    const target = boxes[bestBoxIndex].slice().sort((a, b) => a[bestChannel] - b[bestChannel]);
    let boxTotal = 0;
    for (const item of target) boxTotal += item.count;
    const halfWeight = boxTotal / 2;

    let acc = 0;
    let splitIdx = 1;
    for (let i = 0; i < target.length - 1; i++) {
      acc += target[i].count;
      splitIdx = i + 1;
      if (acc >= halfWeight) break;
    }

    const left = target.slice(0, splitIdx);
    const right = target.slice(splitIdx);
    boxes.splice(bestBoxIndex, 1, left, right);
  }

  return boxes;
}

/**
 * Extracts dominant color swatches from an RGBA frame buffer using either
 * `'median-cut'` (default) or `'quantized-histogram'` quantization.
 */
export function extractDominantColors(
  rgba: Uint8ClampedArray | Uint8Array,
  options: ExtractPaletteOptions = {}
): PaletteExtractionResult {
  const method = options.method ?? 'median-cut';
  const maxColors =
    typeof options.maxColors === 'number' && options.maxColors >= 1
      ? Math.min(64, Math.floor(options.maxColors))
      : 5;

  const { buckets, sampledPixels, totalR, totalG, totalB } = collectSampledPixels(rgba, options);

  if (sampledPixels === 0 || buckets.length === 0) {
    const fallbackRgb: RgbColor = { r: 0, g: 0, b: 0 };
    return {
      colors: [],
      averageRgb: fallbackRgb,
      averageHex: '#000000',
      averageLuminance: 0,
      sampledPixels: 0,
      method,
    };
  }

  const averageRgb: RgbColor = {
    r: clampByte(totalR / sampledPixels),
    g: clampByte(totalG / sampledPixels),
    b: clampByte(totalB / sampledPixels),
  };

  let swatches: DominantColorSwatch[] = [];

  if (method === 'quantized-histogram') {
    const sorted = buckets.slice().sort((a, b) => b.count - a.count).slice(0, maxColors);
    swatches = sorted.map((entry) => {
      const rgb: RgbColor = {
        r: clampByte(entry.meanR),
        g: clampByte(entry.meanG),
        b: clampByte(entry.meanB),
      };
      return {
        rgb,
        hex: rgbToHex(rgb),
        pixelCount: entry.count,
        ratio: Math.round((entry.count / sampledPixels) * 10000) / 10000,
        relativeLuminance: computeRelativeLuminance(rgb),
      };
    });
  } else {
    const boxes = runMedianCut(buckets, maxColors);
    swatches = boxes
      .map((box) => {
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;
        for (const item of box) {
          rSum += item.rSum;
          gSum += item.gSum;
          bSum += item.bSum;
          count += item.count;
        }
        const rgb: RgbColor = {
          r: clampByte(rSum / Math.max(1, count)),
          g: clampByte(gSum / Math.max(1, count)),
          b: clampByte(bSum / Math.max(1, count)),
        };
        return {
          rgb,
          hex: rgbToHex(rgb),
          pixelCount: count,
          ratio: Math.round((count / sampledPixels) * 10000) / 10000,
          relativeLuminance: computeRelativeLuminance(rgb),
        };
      })
      .sort((a, b) => b.pixelCount - a.pixelCount);
  }

  return {
    colors: swatches,
    averageRgb,
    averageHex: rgbToHex(averageRgb),
    averageLuminance: computeRelativeLuminance(averageRgb),
    sampledPixels,
    method,
  };
}

/**
 * Recommends an accessible WCAG 2.1 subtitle foreground color, contrasting outline color,
 * and optional translucent backdrop pill for a video frame (or subtitle safe-box region).
 */
export function recommendSubtitleColors(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: SubtitleStyleRecommendationOptions = {}
): SubtitleLegibilityRecommendation {
  const candidates =
    options.candidateForegrounds && options.candidateForegrounds.length > 0
      ? options.candidateForegrounds
      : ['#FFFFFF', '#FFD95A', '#111827', '#000000'];
  const targetLevel = options.targetLevel ?? 'AA';
  const requiredRatio =
    targetLevel === 'AAA'
      ? options.isLargeText
        ? 4.5
        : 7.0
      : targetLevel === 'AA-Large' || options.isLargeText
        ? 3.0
        : 4.5;

  const region: FrameRegionRect | undefined =
    options.region ??
    (width > 0 && height > 0
      ? {
          x: 0,
          y: Math.floor(height * 0.65),
          width,
          height: Math.max(1, height - Math.floor(height * 0.65)),
          frameWidth: width,
          frameHeight: height,
        }
      : undefined);

  const palette = extractDominantColors(rgba, {
    maxColors: options.maxPaletteColors ?? 5,
    method: options.method ?? 'median-cut',
    stride: options.stride,
    minAlpha: options.minAlpha,
    region,
  });

  const swatches =
    palette.colors.length > 0
      ? palette.colors
      : [
          {
            rgb: palette.averageRgb,
            hex: palette.averageHex,
            pixelCount: 1,
            ratio: 1,
            relativeLuminance: palette.averageLuminance,
          },
        ];

  let bestCandidate = candidates[0];
  let bestMinContrast = -1;
  let bestWeightedContrast = -1;

  for (const hex of candidates) {
    let minContrast = Infinity;
    let weightedContrast = 0;

    for (const swatch of swatches) {
      const ratio = computeWcagContrastRatio(hex, swatch.rgb);
      if (ratio < minContrast) minContrast = ratio;
      weightedContrast += ratio * swatch.ratio;
    }

    // Prefer the first candidate that meets the target threshold across all dominant swatches;
    // otherwise pick the candidate with highest worst-case contrast (tie-broken by weighted contrast).
    const bestAlreadyPasses = bestMinContrast >= requiredRatio;
    const currentPasses = minContrast >= requiredRatio;

    if (
      (!bestAlreadyPasses && currentPasses) ||
      (bestAlreadyPasses === currentPasses &&
        (minContrast > bestMinContrast + 0.05 ||
          (Math.abs(minContrast - bestMinContrast) <= 0.05 &&
            weightedContrast > bestWeightedContrast)))
    ) {
      bestCandidate = hex;
      bestMinContrast = minContrast;
      bestWeightedContrast = weightedContrast;
    }
  }

  const fgHex = rgbToHex(parseHexColor(bestCandidate));
  const fgLum = computeRelativeLuminance(fgHex);
  const outlineHex = fgLum >= 0.45 ? '#000000' : '#FFFFFF';
  const contrastAgainstAverage = computeWcagContrastRatio(fgHex, palette.averageRgb);
  const evalAvg = evaluateWcagLegibility(fgHex, palette.averageRgb);

  const needsBackdrop = bestMinContrast < requiredRatio;
  const backgroundBoxHex = needsBackdrop ? (fgLum >= 0.45 ? '#0B0F17' : '#F8FAFC') : null;
  const backgroundBoxAlpha = needsBackdrop ? 0.78 : 0;
  const outlineWidthPx = needsBackdrop ? 2 : bestMinContrast < 7.0 ? 3 : 2;

  const evalEffective = needsBackdrop && backgroundBoxHex
    ? evaluateWcagLegibility(fgHex, backgroundBoxHex)
    : evalAvg;

  const reason = needsBackdrop
    ? `Mixed frame luminance (min contrast ${bestMinContrast.toFixed(2)}:1 < ${requiredRatio}:1); pairing ${fgHex} with ${outlineHex} outline and translucent ${backgroundBoxHex} backdrop.`
    : `${fgHex} achieves >= ${bestMinContrast.toFixed(2)}:1 contrast against all dominant swatches with ${outlineHex} outline.`;

  return {
    foregroundHex: fgHex,
    outlineHex,
    outlineWidthPx,
    backgroundBoxHex,
    backgroundBoxAlpha,
    minContrastAgainstPalette: Math.round(bestMinContrast * 100) / 100,
    contrastAgainstAverage,
    wcagGrade: evalEffective.grade,
    dominantBackgroundColors: palette.colors,
    reason,
  };
}
