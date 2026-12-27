/**
 * Fast zero-dependency RGBA color scope analysis engine for NLE video grading.
 * Computes Rec.709 Luma/RGB 256-bin histograms, RGB Parade waveform columns,
 * YCbCr Vectorscope scatter points & targets, and broadcast/SDR clipping warnings.
 */

export interface ScopeAnalyzeOptions {
  /** Pixel sampling stride (>= 1). If omitted, auto-scales to stay within maxSamples. */
  stride?: number;
  /** Target maximum sampled pixels when stride is auto-selected. Default: 65536. */
  maxSamples?: number;
  /** Minimum alpha (0..255) for a pixel to be included. Default: 1 (skip fully transparent). */
  minAlpha?: number;
  /** Number of horizontal columns for the RGB Parade. Default: 64. */
  paradeColumns?: number;
  /** Number of vertical intensity bins per parade column. Default: 32. */
  paradeVerticalBins?: number;
  /** Maximum vectorscope scatter points returned for UI rendering. Default: 2048. */
  maxVectorPoints?: number;
  /** Shadow clipping threshold (0..255, inclusive). Default: 4. */
  shadowClipThreshold?: number;
  /** Highlight clipping threshold (0..255, inclusive). Default: 251. */
  highlightClipThreshold?: number;
  /** Warning ratio threshold (0..1 of sampled pixels). Default: 0.01 (1%). */
  clipWarningRatio?: number;
  /** Critical ratio threshold (0..1 of sampled pixels). Default: 0.05 (5%). */
  clipCriticalRatio?: number;
}

export interface ChannelStats {
  min: number;
  max: number;
  mean: number;
  median: number;
  stdDev: number;
  p01: number;
  p99: number;
}

export interface ColorHistogramResult {
  bins: 256;
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
  luma: Uint32Array;
  /** Normalized densities (0..1 relative to max bin count in each channel). */
  normalized: {
    red: Float32Array;
    green: Float32Array;
    blue: Float32Array;
    luma: Float32Array;
  };
  stats: {
    red: ChannelStats;
    green: ChannelStats;
    blue: ChannelStats;
    luma: ChannelStats;
  };
}

export interface ParadeColumnSample {
  columnIndex: number;
  sampleCount: number;
  min: number;
  max: number;
  mean: number;
  /** Normalized vertical density bins (bottom 0 -> top 255), length = paradeVerticalBins. */
  bins: Float32Array;
}

export interface RgbParadeResult {
  columns: number;
  verticalBins: number;
  red: ParadeColumnSample[];
  green: ParadeColumnSample[];
  blue: ParadeColumnSample[];
}

export interface VectorscopePoint {
  /** Normalized Cb in [-0.5, 0.5]. */
  cb: number;
  /** Normalized Cr in [-0.5, 0.5]. */
  cr: number;
  /** Unit-disk horizontal coordinate in [-1, 1] (2 * cb). */
  x: number;
  /** Unit-disk vertical coordinate in [-1, 1] (2 * cr, +up). */
  y: number;
  /** Canvas-oriented vertical coordinate (-y). */
  canvasY: number;
  /** Rec.709 Luma in [0, 1]. */
  luma: number;
  /** Polar angle in degrees [0, 360). */
  hueDeg: number;
  /** Chroma magnitude sqrt(x^2 + y^2). */
  magnitude: number;
  /** Original pixel color preview [r, g, b] in 0..255. */
  rgb: [number, number, number];
}

export interface VectorscopeTarget {
  id: 'R' | 'Yl' | 'G' | 'Cy' | 'B' | 'Mg';
  label: string;
  x: number;
  y: number;
  hueDeg: number;
}

export interface VectorscopeResult {
  points: VectorscopePoint[];
  /** Coarse 32x32 density map (row-major, y from +1 top to -1 bottom) normalized 0..1. */
  densityGridSize: 32;
  densityGrid: Float32Array;
  meanMagnitude: number;
  maxMagnitude: number;
  /** Percentage (0..100) of pixels near the Rec.709 skin-tone I-line (~123°). */
  skinToneAlignmentPct: number;
  /** Standard 75% Rec.709 color-bar target boxes. */
  targets75: VectorscopeTarget[];
  /** Standard skin-tone I-line angle in degrees. */
  skinToneLineDeg: number;
}

export type ClippingSeverity = 'none' | 'warning' | 'critical';

export interface ClippingWarning {
  severity: ClippingSeverity;
  shadowThreshold: number;
  highlightThreshold: number;
  shadowClippedPixels: number;
  highlightClippedPixels: number;
  shadowClippedPct: number;
  highlightClippedPct: number;
  broadcastBelowLegalPct: number; // luma < 16
  broadcastAboveLegalPct: number; // luma > 235
  channelCrushPct: { red: number; green: number; blue: number };
  channelBlowoutPct: { red: number; green: number; blue: number };
  messages: string[];
}

export interface FrameColorScopesResult {
  width: number;
  height: number;
  totalPixels: number;
  sampledPixels: number;
  strideUsed: number;
  histogram: ColorHistogramResult;
  parade: RgbParadeResult;
  vectorscope: VectorscopeResult;
  clipping: ClippingWarning;
  summary: {
    averageLuma: number;
    dynamicRangeStops: number;
    saturationScore: number; // 0..100
    whiteBalanceBias: {
      warmth: number; // R - B normalized (-1..1)
      tint: number;   // G - (R+B)/2 normalized (-1..1)
    };
  };
}

const DEFAULT_OPTIONS: Required<ScopeAnalyzeOptions> = {
  stride: 0,
  maxSamples: 65536,
  minAlpha: 1,
  paradeColumns: 64,
  paradeVerticalBins: 32,
  maxVectorPoints: 2048,
  shadowClipThreshold: 4,
  highlightClipThreshold: 251,
  clipWarningRatio: 0.01,
  clipCriticalRatio: 0.05,
};

export const SKIN_TONE_LINE_DEG = 123;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function rgbToRec709Luma255(r: number, g: number, b: number): number {
  return clamp(Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b), 0, 255);
}

/**
 * Converts RGB (0..255) into Rec.709 YCbCr vectorscope coordinates.
 */
export function rgbToRec709VectorCoord(
  r: number,
  g: number,
  b: number
): Omit<VectorscopePoint, 'rgb'> {
  const rn = clamp(r / 255, 0, 1);
  const gn = clamp(g / 255, 0, 1);
  const bn = clamp(b / 255, 0, 1);

  const luma = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
  const cb = (bn - luma) / 1.8556;
  const cr = (rn - luma) / 1.5748;
  const x = clamp(cb * 2, -1, 1);
  const y = clamp(cr * 2, -1, 1);
  let hueDeg = (Math.atan2(y, x) * 180) / Math.PI;
  if (hueDeg < 0) hueDeg += 360;
  const magnitude = Math.hypot(x, y);

  return {
    cb,
    cr,
    x,
    y,
    canvasY: -y,
    luma,
    hueDeg,
    magnitude,
  };
}

export function getRec709VectorscopeTargets(amplitude = 0.75): VectorscopeTarget[] {
  const level = Math.round(clamp(amplitude, 0.1, 1) * 255);
  const primaries: Array<{ id: VectorscopeTarget['id']; label: string; rgb: [number, number, number] }> = [
    { id: 'R', label: 'Red', rgb: [level, 0, 0] },
    { id: 'Yl', label: 'Yellow', rgb: [level, level, 0] },
    { id: 'G', label: 'Green', rgb: [0, level, 0] },
    { id: 'Cy', label: 'Cyan', rgb: [0, level, level] },
    { id: 'B', label: 'Blue', rgb: [0, 0, level] },
    { id: 'Mg', label: 'Magenta', rgb: [level, 0, level] },
  ];

  return primaries.map((p) => {
    const coord = rgbToRec709VectorCoord(p.rgb[0], p.rgb[1], p.rgb[2]);
    return {
      id: p.id,
      label: p.label,
      x: Number(coord.x.toFixed(4)),
      y: Number(coord.y.toFixed(4)),
      hueDeg: Number(coord.hueDeg.toFixed(2)),
    };
  });
}

function computeChannelStatsFromBins(bins: Uint32Array, count: number): ChannelStats {
  if (count <= 0) {
    return { min: 0, max: 0, mean: 0, median: 0, stdDev: 0, p01: 0, p99: 0 };
  }

  let min = 255;
  let max = 0;
  let sum = 0;
  let sumSq = 0;

  for (let i = 0; i < 256; i++) {
    const c = bins[i];
    if (c === 0) continue;
    if (i < min) min = i;
    if (i > max) max = i;
    sum += i * c;
    sumSq += i * i * c;
  }

  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  const stdDev = Math.sqrt(variance);

  const p01Rank = Math.max(1, Math.ceil(count * 0.01));
  const medianRank = Math.max(1, Math.ceil(count * 0.5));
  const p99Rank = Math.max(1, Math.ceil(count * 0.99));

  let cumulative = 0;
  let p01 = min;
  let median = mean;
  let p99 = max;
  let foundP01 = false;
  let foundMedian = false;
  let foundP99 = false;

  for (let i = 0; i < 256; i++) {
    cumulative += bins[i];
    if (!foundP01 && cumulative >= p01Rank) {
      p01 = i;
      foundP01 = true;
    }
    if (!foundMedian && cumulative >= medianRank) {
      median = i;
      foundMedian = true;
    }
    if (!foundP99 && cumulative >= p99Rank) {
      p99 = i;
      foundP99 = true;
      break;
    }
  }

  return {
    min,
    max,
    mean: Number(mean.toFixed(2)),
    median,
    stdDev: Number(stdDev.toFixed(2)),
    p01,
    p99,
  };
}

function normalizeBins(bins: Uint32Array): Float32Array {
  const out = new Float32Array(256);
  let peak = 0;
  for (let i = 0; i < 256; i++) {
    if (bins[i] > peak) peak = bins[i];
  }
  if (peak === 0) return out;
  for (let i = 0; i < 256; i++) {
    out[i] = bins[i] / peak;
  }
  return out;
}

function angularDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function createEmptyParadeChannel(columns: number, verticalBins: number): ParadeColumnSample[] {
  const list: ParadeColumnSample[] = [];
  for (let c = 0; c < columns; c++) {
    list.push({
      columnIndex: c,
      sampleCount: 0,
      min: 255,
      max: 0,
      mean: 0,
      bins: new Float32Array(verticalBins),
    });
  }
  return list;
}

function finalizeParadeChannel(
  columns: ParadeColumnSample[],
  sums: Float64Array,
  verticalBins: number
): ParadeColumnSample[] {
  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    if (col.sampleCount === 0) {
      col.min = 0;
      col.max = 0;
      col.mean = 0;
      continue;
    }
    col.mean = Number((sums[c] / col.sampleCount).toFixed(2));
    let maxBin = 0;
    for (let b = 0; b < verticalBins; b++) {
      if (col.bins[b] > maxBin) maxBin = col.bins[b];
    }
    if (maxBin > 0) {
      for (let b = 0; b < verticalBins; b++) {
        col.bins[b] = col.bins[b] / maxBin;
      }
    }
  }
  return columns;
}

/**
 * Analyzes an RGBA pixel buffer (Uint8ClampedArray or Uint8Array) to compute
 * Rec.709 Luma & RGB histograms, RGB Parade columns, YCbCr Vectorscope coordinates,
 * and clipping warnings in a single fast pass.
 */
export function analyzeFrameColorScopes(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: ScopeAnalyzeOptions = {}
): FrameColorScopesResult {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid frame dimensions: ${width}x${height}`);
  }
  const totalPixels = width * height;
  if (rgba.length < totalPixels * 4) {
    throw new Error(
      `RGBA buffer length (${rgba.length}) is smaller than required ${totalPixels * 4} bytes for ${width}x${height}`
    );
  }

  const numOpt = (v: number | undefined, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const opts: Required<ScopeAnalyzeOptions> = {
    maxSamples: numOpt(options.maxSamples, DEFAULT_OPTIONS.maxSamples),
    stride: numOpt(options.stride, DEFAULT_OPTIONS.stride),
    paradeColumns: numOpt(options.paradeColumns, DEFAULT_OPTIONS.paradeColumns),
    paradeVerticalBins: numOpt(options.paradeVerticalBins, DEFAULT_OPTIONS.paradeVerticalBins),
    maxVectorPoints: numOpt(options.maxVectorPoints, DEFAULT_OPTIONS.maxVectorPoints),
    shadowClipThreshold: numOpt(options.shadowClipThreshold, DEFAULT_OPTIONS.shadowClipThreshold),
    highlightClipThreshold: numOpt(options.highlightClipThreshold, DEFAULT_OPTIONS.highlightClipThreshold),
    clipWarningRatio: numOpt(options.clipWarningRatio, DEFAULT_OPTIONS.clipWarningRatio),
    clipCriticalRatio: numOpt(options.clipCriticalRatio, DEFAULT_OPTIONS.clipCriticalRatio),
    minAlpha: numOpt(options.minAlpha, DEFAULT_OPTIONS.minAlpha),
  };

  const paradeColumns = clamp(Math.round(opts.paradeColumns), 8, 256);
  const paradeVerticalBins = clamp(Math.round(opts.paradeVerticalBins), 8, 128);
  const maxVectorPoints = clamp(Math.round(opts.maxVectorPoints), 16, 16384);
  const shadowThresh = clamp(Math.round(opts.shadowClipThreshold), 0, 127);
  const highlightThresh = clamp(Math.round(opts.highlightClipThreshold), 128, 255);
  const minAlpha = clamp(Math.round(opts.minAlpha), 0, 255);

  const strideUsed =
    opts.stride >= 1
      ? Math.round(opts.stride)
      : Math.max(1, Math.floor(Math.sqrt(totalPixels / Math.max(1, opts.maxSamples))));

  const rBins = new Uint32Array(256);
  const gBins = new Uint32Array(256);
  const bBins = new Uint32Array(256);
  const yBins = new Uint32Array(256);

  const paradeR = createEmptyParadeChannel(paradeColumns, paradeVerticalBins);
  const paradeG = createEmptyParadeChannel(paradeColumns, paradeVerticalBins);
  const paradeB = createEmptyParadeChannel(paradeColumns, paradeVerticalBins);
  const sumParadeR = new Float64Array(paradeColumns);
  const sumParadeG = new Float64Array(paradeColumns);
  const sumParadeB = new Float64Array(paradeColumns);

  const densityGridSize = 32 as const;
  const densityGrid = new Float32Array(densityGridSize * densityGridSize);
  const rawVectorSamples: VectorscopePoint[] = [];

  const estimatedSamples = Math.ceil(width / strideUsed) * Math.ceil(height / strideUsed);
  const vectorSampleEvery = Math.max(1, Math.ceil(estimatedSamples / maxVectorPoints));

  let sampledPixels = 0;
  let shadowClippedPixels = 0;
  let highlightClippedPixels = 0;
  let belowLegalCount = 0;
  let aboveLegalCount = 0;
  let rCrush = 0;
  let gCrush = 0;
  let bCrush = 0;
  let rBlow = 0;
  let gBlow = 0;
  let bBlow = 0;

  let totalMagnitude = 0;
  let maxMagnitude = 0;
  let skinAlignedCount = 0;
  let totalR = 0;
  let totalG = 0;
  let totalB = 0;
  let totalLuma = 0;

  for (let py = 0; py < height; py += strideUsed) {
    const rowBase = py * width;
    for (let px = 0; px < width; px += strideUsed) {
      const idx = (rowBase + px) * 4;
      const a = rgba[idx + 3];
      if (a < minAlpha) continue;

      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const y = rgbToRec709Luma255(r, g, b);

      rBins[r]++;
      gBins[g]++;
      bBins[b]++;
      yBins[y]++;

      totalR += r;
      totalG += g;
      totalB += b;
      totalLuma += y;

      // Clipping counters
      if (y <= shadowThresh || (r <= shadowThresh && g <= shadowThresh && b <= shadowThresh)) {
        shadowClippedPixels++;
      }
      if (y >= highlightThresh || (r >= highlightThresh && g >= highlightThresh && b >= highlightThresh)) {
        highlightClippedPixels++;
      }
      if (y < 16) belowLegalCount++;
      if (y > 235) aboveLegalCount++;

      if (r <= shadowThresh) rCrush++;
      if (g <= shadowThresh) gCrush++;
      if (b <= shadowThresh) bCrush++;
      if (r >= highlightThresh) rBlow++;
      if (g >= highlightThresh) gBlow++;
      if (b >= highlightThresh) bBlow++;

      // RGB Parade accumulation
      const colIdx = Math.min(paradeColumns - 1, Math.floor((px / width) * paradeColumns));
      const binR = Math.min(paradeVerticalBins - 1, Math.floor((r / 256) * paradeVerticalBins));
      const binG = Math.min(paradeVerticalBins - 1, Math.floor((g / 256) * paradeVerticalBins));
      const binB = Math.min(paradeVerticalBins - 1, Math.floor((b / 256) * paradeVerticalBins));

      const pR = paradeR[colIdx];
      pR.sampleCount++;
      if (r < pR.min) pR.min = r;
      if (r > pR.max) pR.max = r;
      pR.bins[binR] += 1;
      sumParadeR[colIdx] += r;

      const pG = paradeG[colIdx];
      pG.sampleCount++;
      if (g < pG.min) pG.min = g;
      if (g > pG.max) pG.max = g;
      pG.bins[binG] += 1;
      sumParadeG[colIdx] += g;

      const pB = paradeB[colIdx];
      pB.sampleCount++;
      if (b < pB.min) pB.min = b;
      if (b > pB.max) pB.max = b;
      pB.bins[binB] += 1;
      sumParadeB[colIdx] += b;

      // Vectorscope math
      const vec = rgbToRec709VectorCoord(r, g, b);
      totalMagnitude += vec.magnitude;
      if (vec.magnitude > maxMagnitude) maxMagnitude = vec.magnitude;
      if (vec.magnitude >= 0.06 && angularDistanceDeg(vec.hueDeg, SKIN_TONE_LINE_DEG) <= 14) {
        skinAlignedCount++;
      }

      const gx = clamp(Math.floor(((vec.x + 1) * 0.5) * densityGridSize), 0, densityGridSize - 1);
      const gy = clamp(Math.floor(((1 - vec.y) * 0.5) * densityGridSize), 0, densityGridSize - 1);
      densityGrid[gy * densityGridSize + gx] += 1;

      if (sampledPixels % vectorSampleEvery === 0 && rawVectorSamples.length < maxVectorPoints) {
        rawVectorSamples.push({
          ...vec,
          rgb: [r, g, b],
        });
      }

      sampledPixels++;
    }
  }

  // Normalize density grid
  let maxDensity = 0;
  for (let i = 0; i < densityGrid.length; i++) {
    if (densityGrid[i] > maxDensity) maxDensity = densityGrid[i];
  }
  if (maxDensity > 0) {
    for (let i = 0; i < densityGrid.length; i++) {
      densityGrid[i] = densityGrid[i] / maxDensity;
    }
  }

  const lumaStats = computeChannelStatsFromBins(yBins, sampledPixels);
  const redStats = computeChannelStatsFromBins(rBins, sampledPixels);
  const greenStats = computeChannelStatsFromBins(gBins, sampledPixels);
  const blueStats = computeChannelStatsFromBins(bBins, sampledPixels);

  const safeDiv = sampledPixels > 0 ? sampledPixels : 1;
  const shadowRatio = shadowClippedPixels / safeDiv;
  const highlightRatio = highlightClippedPixels / safeDiv;
  const maxClipRatio = Math.max(shadowRatio, highlightRatio);

  let severity: ClippingSeverity = 'none';
  if (maxClipRatio >= opts.clipCriticalRatio) {
    severity = 'critical';
  } else if (maxClipRatio >= opts.clipWarningRatio) {
    severity = 'warning';
  }

  const messages: string[] = [];
  if (shadowRatio >= opts.clipWarningRatio) {
    messages.push(
      `Shadow crush detected on ${(shadowRatio * 100).toFixed(2)}% of pixels (<= ${shadowThresh})`
    );
  }
  if (highlightRatio >= opts.clipWarningRatio) {
    messages.push(
      `Highlight clipping detected on ${(highlightRatio * 100).toFixed(2)}% of pixels (>= ${highlightThresh})`
    );
  }
  if (sampledPixels > 0 && belowLegalCount / safeDiv >= opts.clipCriticalRatio) {
    messages.push(`Broadcast sub-black (<16 luma): ${((belowLegalCount / safeDiv) * 100).toFixed(1)}%`);
  }
  if (sampledPixels > 0 && aboveLegalCount / safeDiv >= opts.clipCriticalRatio) {
    messages.push(`Broadcast super-white (>235 luma): ${((aboveLegalCount / safeDiv) * 100).toFixed(1)}%`);
  }

  const avgR = sampledPixels > 0 ? totalR / sampledPixels : 0;
  const avgG = sampledPixels > 0 ? totalG / sampledPixels : 0;
  const avgB = sampledPixels > 0 ? totalB / sampledPixels : 0;
  const averageLuma = sampledPixels > 0 ? Number((totalLuma / sampledPixels).toFixed(2)) : 0;
  const meanMagnitude = sampledPixels > 0 ? totalMagnitude / sampledPixels : 0;

  const p01Norm = Math.max(1 / 255, lumaStats.p01 / 255);
  const p99Norm = Math.max(p01Norm, lumaStats.p99 / 255);
  const dynamicRangeStops =
    sampledPixels > 0 ? Number(Math.log2(p99Norm / p01Norm).toFixed(2)) : 0;

  return {
    width,
    height,
    totalPixels,
    sampledPixels,
    strideUsed,
    histogram: {
      bins: 256,
      red: rBins,
      green: gBins,
      blue: bBins,
      luma: yBins,
      normalized: {
        red: normalizeBins(rBins),
        green: normalizeBins(gBins),
        blue: normalizeBins(bBins),
        luma: normalizeBins(yBins),
      },
      stats: {
        red: redStats,
        green: greenStats,
        blue: blueStats,
        luma: lumaStats,
      },
    },
    parade: {
      columns: paradeColumns,
      verticalBins: paradeVerticalBins,
      red: finalizeParadeChannel(paradeR, sumParadeR, paradeVerticalBins),
      green: finalizeParadeChannel(paradeG, sumParadeG, paradeVerticalBins),
      blue: finalizeParadeChannel(paradeB, sumParadeB, paradeVerticalBins),
    },
    vectorscope: {
      points: rawVectorSamples,
      densityGridSize,
      densityGrid,
      meanMagnitude: Number(meanMagnitude.toFixed(4)),
      maxMagnitude: Number(maxMagnitude.toFixed(4)),
      skinToneAlignmentPct: Number(((skinAlignedCount / safeDiv) * 100).toFixed(2)),
      targets75: getRec709VectorscopeTargets(0.75),
      skinToneLineDeg: SKIN_TONE_LINE_DEG,
    },
    clipping: {
      severity,
      shadowThreshold: shadowThresh,
      highlightThreshold: highlightThresh,
      shadowClippedPixels,
      highlightClippedPixels,
      shadowClippedPct: Number((shadowRatio * 100).toFixed(2)),
      highlightClippedPct: Number((highlightRatio * 100).toFixed(2)),
      broadcastBelowLegalPct: Number(((belowLegalCount / safeDiv) * 100).toFixed(2)),
      broadcastAboveLegalPct: Number(((aboveLegalCount / safeDiv) * 100).toFixed(2)),
      channelCrushPct: {
        red: Number(((rCrush / safeDiv) * 100).toFixed(2)),
        green: Number(((gCrush / safeDiv) * 100).toFixed(2)),
        blue: Number(((bCrush / safeDiv) * 100).toFixed(2)),
      },
      channelBlowoutPct: {
        red: Number(((rBlow / safeDiv) * 100).toFixed(2)),
        green: Number(((gBlow / safeDiv) * 100).toFixed(2)),
        blue: Number(((bBlow / safeDiv) * 100).toFixed(2)),
      },
      messages,
    },
    summary: {
      averageLuma,
      dynamicRangeStops,
      saturationScore: Number(clamp(meanMagnitude * 100, 0, 100).toFixed(2)),
      whiteBalanceBias: {
        warmth: Number(((avgR - avgB) / 255).toFixed(4)),
        tint: Number(((avgG - (avgR + avgB) / 2) / 255).toFixed(4)),
      },
    },
  };
}
