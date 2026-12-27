/**
 * Zero-dependency audio waveform peak downsampling, dual RMS+peak envelope bars,
 * clipping region detection, and silence span finder for TDO-CUT.
 */

export type SampleBuffer = Float32Array | ArrayLike<number>;

export interface ChannelPeakBucket {
  index: number;
  startSample: number;
  endSample: number;
  min: number;
  max: number;
  absPeak: number;
}

export interface DownsampledPeaksResult {
  sampleCount: number;
  bucketCount: number;
  buckets: ChannelPeakBucket[];
  absPeaks: number[];
  minPeaks: number[];
  maxPeaks: number[];
}

export interface DownsampleChannelPeaksOptions {
  clampUnit?: boolean;
}

export interface DualEnvelopeBar {
  index: number;
  startSample: number;
  endSample: number;
  /** Normalized display peak in [0, 1] (or un-clamped if clampOutput=false). */
  peak: number;
  /** Normalized display RMS in [0, 1], guaranteed <= peak. */
  rms: number;
  rawPeak: number;
  rawRms: number;
  peakDbfs: number;
  rmsDbfs: number;
  isClipped: boolean;
}

export interface DualEnvelopeResult {
  sampleCount: number;
  barCount: number;
  maxRawPeak: number;
  globalRms: number;
  bars: DualEnvelopeBar[];
}

export interface BuildDualEnvelopeOptions {
  normalize?: boolean;
  gain?: number;
  scaleMode?: 'linear' | 'db';
  dbFloor?: number;
  clipThreshold?: number;
  minBarHeight?: number;
  clampOutput?: boolean;
}

export interface ClippingRegion {
  startSample: number;
  endSample: number;
  sampleCount: number;
  startSec: number;
  endSec: number;
  peakAmplitude: number;
}

export interface ClippingReport {
  hasClipping: boolean;
  totalClippedSamples: number;
  maxAbsSample: number;
  regions: ClippingRegion[];
}

export interface DetectClippingOptions {
  threshold?: number;
  sampleRate?: number;
  minConsecutiveSamples?: number;
  mergeGapSamples?: number;
}

export interface SilenceSpan {
  startSample: number;
  endSample: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  avgRmsDbfs: number;
}

export interface FindSilenceOptions {
  sampleRate?: number;
  thresholdDbfs?: number;
  thresholdLinear?: number;
  minDurationSec?: number;
  windowSizeSamples?: number;
  hopSizeSamples?: number;
}

const MIN_LEVEL = 1e-12;

function toDbfs(linear: number): number {
  const abs = Math.abs(linear);
  if (!Number.isFinite(abs) || abs <= MIN_LEVEL) return -Infinity;
  return 20 * Math.log10(abs);
}

function dbToLinear(db: number): number {
  if (!Number.isFinite(db)) return db < 0 ? 0 : 1;
  return Math.pow(10, db / 20);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mapDbToUnit(linear: number, dbFloor: number): number {
  if (linear <= MIN_LEVEL) return 0;
  const db = toDbfs(linear);
  if (db <= dbFloor) return 0;
  if (db >= 0) return 1;
  return (db - dbFloor) / (0 - dbFloor);
}

export function downsampleChannelPeaks(
  samples: SampleBuffer,
  targetBuckets: number,
  options: DownsampleChannelPeaksOptions = {},
): DownsampledPeaksResult {
  const sampleCount = samples?.length ?? 0;
  const requested = Math.floor(targetBuckets);

  if (sampleCount <= 0 || !Number.isFinite(requested) || requested <= 0) {
    return {
      sampleCount: Math.max(0, sampleCount),
      bucketCount: 0,
      buckets: [],
      absPeaks: [],
      minPeaks: [],
      maxPeaks: [],
    };
  }

  const bucketCount = requested;
  const clampUnit = options.clampUnit ?? false;
  const buckets: ChannelPeakBucket[] = new Array(bucketCount);
  const absPeaks: number[] = new Array(bucketCount);
  const minPeaks: number[] = new Array(bucketCount);
  const maxPeaks: number[] = new Array(bucketCount);

  for (let i = 0; i < bucketCount; i++) {
    const startSample = Math.min(
      sampleCount - 1,
      Math.floor((i * sampleCount) / bucketCount),
    );
    const rawEnd = Math.floor(((i + 1) * sampleCount) / bucketCount);
    const endSample = Math.min(sampleCount, Math.max(startSample + 1, rawEnd));

    let min = Infinity;
    let max = -Infinity;
    let hasFinite = false;

    for (let s = startSample; s < endSample; s++) {
      const v = samples[s];
      if (!Number.isFinite(v)) continue;
      hasFinite = true;
      if (v < min) min = v;
      if (v > max) max = v;
    }

    if (!hasFinite) {
      min = 0;
      max = 0;
    }

    if (clampUnit) {
      min = clamp(min, -1, 1);
      max = clamp(max, -1, 1);
    }

    const absPeak = Math.max(Math.abs(min), Math.abs(max));

    buckets[i] = {
      index: i,
      startSample,
      endSample,
      min,
      max,
      absPeak,
    };
    minPeaks[i] = min;
    maxPeaks[i] = max;
    absPeaks[i] = absPeak;
  }

  return {
    sampleCount,
    bucketCount,
    buckets,
    absPeaks,
    minPeaks,
    maxPeaks,
  };
}

export function buildDualEnvelopeBars(
  samples: SampleBuffer,
  barCount: number,
  options: BuildDualEnvelopeOptions = {},
): DualEnvelopeResult {
  const sampleCount = samples?.length ?? 0;
  const requestedBars = Math.floor(barCount);

  if (sampleCount <= 0 || !Number.isFinite(requestedBars) || requestedBars <= 0) {
    return {
      sampleCount: Math.max(0, sampleCount),
      barCount: 0,
      maxRawPeak: 0,
      globalRms: 0,
      bars: [],
    };
  }

  const normalize = options.normalize ?? true;
  const gain = Number.isFinite(options.gain) ? (options.gain as number) : 1;
  const scaleMode = options.scaleMode ?? 'linear';
  const dbFloor = Number.isFinite(options.dbFloor) ? (options.dbFloor as number) : -60;
  const clipThreshold = options.clipThreshold ?? 0.999;
  const minBarHeight = Math.max(0, options.minBarHeight ?? 0);
  const clampOutput = options.clampOutput ?? true;

  let totalSq = 0;
  let totalFinite = 0;
  let maxRawPeak = 0;

  interface RawBar {
    index: number;
    startSample: number;
    endSample: number;
    rawPeak: number;
    rawRms: number;
  }

  const rawBars: RawBar[] = new Array(requestedBars);

  for (let i = 0; i < requestedBars; i++) {
    const startSample = Math.min(
      sampleCount - 1,
      Math.floor((i * sampleCount) / requestedBars),
    );
    const rawEnd = Math.floor(((i + 1) * sampleCount) / requestedBars);
    const endSample = Math.min(sampleCount, Math.max(startSample + 1, rawEnd));

    let peak = 0;
    let sumSq = 0;
    let count = 0;

    for (let s = startSample; s < endSample; s++) {
      const v = samples[s];
      if (!Number.isFinite(v)) continue;
      const g = v * gain;
      const abs = Math.abs(g);
      if (abs > peak) peak = abs;
      sumSq += g * g;
      count++;
      totalSq += g * g;
      totalFinite++;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (peak > maxRawPeak) maxRawPeak = peak;

    rawBars[i] = {
      index: i,
      startSample,
      endSample,
      rawPeak: peak,
      rawRms: rms,
    };
  }

  const normFactor = normalize && maxRawPeak > MIN_LEVEL ? 1 / maxRawPeak : 1;
  const bars: DualEnvelopeBar[] = rawBars.map((rb) => {
    const scaledPeak = rb.rawPeak * normFactor;
    const scaledRms = Math.min(scaledPeak, rb.rawRms * normFactor);

    let peak =
      scaleMode === 'db' ? mapDbToUnit(scaledPeak, dbFloor) : scaledPeak;
    let rms =
      scaleMode === 'db' ? mapDbToUnit(scaledRms, dbFloor) : scaledRms;

    if (clampOutput) {
      peak = clamp(peak, 0, 1);
      rms = clamp(rms, 0, 1);
    }

    if (minBarHeight > 0 && rb.rawPeak > MIN_LEVEL) {
      peak = Math.max(minBarHeight, peak);
    }
    rms = Math.min(rms, peak);

    return {
      index: rb.index,
      startSample: rb.startSample,
      endSample: rb.endSample,
      peak,
      rms,
      rawPeak: rb.rawPeak,
      rawRms: rb.rawRms,
      peakDbfs: toDbfs(rb.rawPeak),
      rmsDbfs: toDbfs(rb.rawRms),
      isClipped: rb.rawPeak >= clipThreshold,
    };
  });

  const globalRms = totalFinite > 0 ? Math.sqrt(totalSq / totalFinite) : 0;

  return {
    sampleCount,
    barCount: requestedBars,
    maxRawPeak,
    globalRms,
    bars,
  };
}

export function detectClippingRegions(
  samples: SampleBuffer,
  options: DetectClippingOptions = {},
): ClippingReport {
  const sampleCount = samples?.length ?? 0;
  const threshold = options.threshold ?? 0.999;
  const sampleRate =
    Number.isFinite(options.sampleRate) && (options.sampleRate ?? 0) > 0
      ? (options.sampleRate as number)
      : 48000;
  const minConsecutive = Math.max(1, Math.floor(options.minConsecutiveSamples ?? 1));
  const mergeGap = Math.max(0, Math.floor(options.mergeGapSamples ?? 0));

  if (sampleCount === 0) {
    return {
      hasClipping: false,
      totalClippedSamples: 0,
      maxAbsSample: 0,
      regions: [],
    };
  }

  let maxAbsSample = 0;
  interface RawRun {
    startSample: number;
    endSample: number; // inclusive
    peakAmplitude: number;
  }
  const rawRuns: RawRun[] = [];
  let currentRun: RawRun | null = null;

  for (let i = 0; i < sampleCount; i++) {
    const v = samples[i];
    if (!Number.isFinite(v)) {
      if (currentRun) {
        rawRuns.push(currentRun);
        currentRun = null;
      }
      continue;
    }
    const abs = Math.abs(v);
    if (abs > maxAbsSample) maxAbsSample = abs;

    if (abs >= threshold) {
      if (!currentRun) {
        currentRun = { startSample: i, endSample: i, peakAmplitude: abs };
      } else {
        currentRun.endSample = i;
        if (abs > currentRun.peakAmplitude) currentRun.peakAmplitude = abs;
      }
    } else if (currentRun) {
      rawRuns.push(currentRun);
      currentRun = null;
    }
  }
  if (currentRun) {
    rawRuns.push(currentRun);
  }

  const mergedRuns: RawRun[] = [];
  for (const run of rawRuns) {
    const prev = mergedRuns[mergedRuns.length - 1];
    if (prev && run.startSample - prev.endSample - 1 <= mergeGap) {
      prev.endSample = run.endSample;
      if (run.peakAmplitude > prev.peakAmplitude) {
        prev.peakAmplitude = run.peakAmplitude;
      }
    } else {
      mergedRuns.push({ ...run });
    }
  }

  const regions: ClippingRegion[] = [];
  let totalClippedSamples = 0;

  for (const run of mergedRuns) {
    const count = run.endSample - run.startSample + 1;
    if (count < minConsecutive) continue;

    // Count actual clipped samples inside merged region
    let clippedInRun = 0;
    for (let i = run.startSample; i <= run.endSample; i++) {
      const v = samples[i];
      if (Number.isFinite(v) && Math.abs(v) >= threshold) {
        clippedInRun++;
      }
    }
    totalClippedSamples += clippedInRun;

    regions.push({
      startSample: run.startSample,
      endSample: run.endSample + 1, // exclusive
      sampleCount: count,
      startSec: run.startSample / sampleRate,
      endSec: (run.endSample + 1) / sampleRate,
      peakAmplitude: run.peakAmplitude,
    });
  }

  return {
    hasClipping: regions.length > 0,
    totalClippedSamples,
    maxAbsSample,
    regions,
  };
}

export function findSilenceSpans(
  samples: SampleBuffer,
  options: FindSilenceOptions = {},
): SilenceSpan[] {
  const sampleCount = samples?.length ?? 0;
  if (sampleCount === 0) return [];

  const sampleRate =
    Number.isFinite(options.sampleRate) && (options.sampleRate ?? 0) > 0
      ? (options.sampleRate as number)
      : 48000;
  const thresholdLinear =
    options.thresholdLinear !== undefined
      ? Math.max(0, options.thresholdLinear)
      : dbToLinear(options.thresholdDbfs ?? -45);
  const minDurationSec = Math.max(0, options.minDurationSec ?? 0.25);
  const windowSize = Math.max(
    1,
    Math.min(
      sampleCount,
      Math.floor(options.windowSizeSamples ?? Math.round(sampleRate * 0.02)),
    ),
  );
  const hopSize = Math.max(
    1,
    Math.floor(options.hopSizeSamples ?? Math.max(1, Math.floor(windowSize / 2))),
  );

  interface SilentWindow {
    start: number;
    end: number;
  }

  const silentWindows: SilentWindow[] = [];
  let pos = 0;
  while (pos < sampleCount) {
    const end = Math.min(sampleCount, pos + windowSize);
    let sumSq = 0;
    let count = 0;
    for (let i = pos; i < end; i++) {
      const v = samples[i];
      if (!Number.isFinite(v)) continue;
      sumSq += v * v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    if (rms <= thresholdLinear) {
      silentWindows.push({ start: pos, end });
    }
    if (end === sampleCount) break;
    pos += hopSize;
  }

  if (silentWindows.length === 0) return [];

  const merged: SilentWindow[] = [];
  for (const win of silentWindows) {
    const prev = merged[merged.length - 1];
    if (prev && win.start <= prev.end) {
      prev.end = Math.max(prev.end, win.end);
    } else {
      merged.push({ ...win });
    }
  }

  const spans: SilenceSpan[] = [];
  for (const span of merged) {
    const durationSec = (span.end - span.start) / sampleRate;
    if (durationSec + 1e-9 < minDurationSec) continue;

    let sumSq = 0;
    let count = 0;
    for (let i = span.start; i < span.end; i++) {
      const v = samples[i];
      if (!Number.isFinite(v)) continue;
      sumSq += v * v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;

    spans.push({
      startSample: span.start,
      endSample: span.end,
      startSec: span.start / sampleRate,
      endSec: span.end / sampleRate,
      durationSec,
      avgRmsDbfs: toDbfs(rms),
    });
  }

  return spans;
}
