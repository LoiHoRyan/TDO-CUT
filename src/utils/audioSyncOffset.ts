/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure zero-dependency audio clap and multi-track synchronization alignment for TDO-CUT.
 * Extracts RMS energy envelopes from Float32Array PCM buffers and computes normalized
 * cross-correlation lag offsets with confidence scoring and parabolic sub-frame refinement.
 */

export interface RmsEnvelopeOptions {
  /** Audio sample rate in Hz (default 48000). */
  sampleRate?: number;
  /** Analysis window size in samples (default ~10ms at sampleRate, e.g. 480 at 48kHz). */
  windowSizeSamples?: number;
  /** Hop size between consecutive RMS frames in samples (default half of windowSizeSamples). */
  hopSizeSamples?: number;
  /** Normalize the resulting envelope by its peak RMS value into [0, 1] (default false). */
  normalize?: boolean;
}

export interface RmsEnvelopeResult {
  envelope: Float32Array;
  sampleRate: number;
  windowSizeSamples: number;
  hopSizeSamples: number;
  frameRateHz: number;
  peakRms: number;
  meanRms: number;
}

export interface ClapTransientDetectionOptions extends RmsEnvelopeOptions {
  /** Minimum multiplier above mean RMS to qualify as a transient clap (default 4.0). */
  thresholdMultiplier?: number;
  /** Minimum absolute peak RMS floor to reject near-silence (default 0.01). */
  minPeakRms?: number;
}

export interface ClapTransientPeak {
  frameIndex: number;
  sampleIndex: number;
  timestampSec: number;
  peakRms: number;
  snrDb: number;
}

export interface CrossCorrelationOptions {
  /** Audio sample rate in Hz (default 48000). */
  sampleRate?: number;
  /** Alignment mode: 'envelope' (polarity-invariant RMS energy) or 'waveform' (direct sample PCM). Default 'envelope'. */
  mode?: 'envelope' | 'waveform';
  /** Maximum search lag in milliseconds (default 5000ms). Overridden by `maxLagSamples` if provided. */
  maxLagMs?: number;
  /** Maximum search lag in samples (positive & negative). */
  maxLagSamples?: number;
  /** RMS envelope window size in samples (only used in 'envelope' mode). */
  windowSizeSamples?: number;
  /** RMS envelope hop size in samples (only used in 'envelope' mode). */
  hopSizeSamples?: number;
  /** Subtract local overlap mean (Pearson ZNCC) when computing correlation (default true). */
  zeroMean?: boolean;
  /** Apply 3-point parabolic interpolation around the peak lag (default true). */
  refineSubFrame?: boolean;
  /** Minimum signal RMS required to avoid treating silence as a match (default 1e-5). */
  minSignalRms?: number;
}

export interface AudioSyncOffsetResult {
  /**
   * Signed offset in samples (`target[i + lagSamples]` aligns with `reference[i]`).
   * Positive means `target` lags behind / occurs later than `reference`.
   */
  lagSamples: number;
  /** Offset in milliseconds (`(lagSamples / sampleRate) * 1000`). */
  offsetMs: number;
  /** Offset in seconds (`lagSamples / sampleRate`). */
  offsetSeconds: number;
  /**
   * Timeline shift to apply to `target` so it aligns with `reference` (`-offsetSeconds`).
   */
  recommendedTargetShiftSec: number;
  /** Peak normalized cross-correlation in [-1, 1]. */
  correlation: number;
  /** Match confidence score in [0, 1] combining correlation strength and peak uniqueness. */
  confidence: number;
  mode: 'envelope' | 'waveform';
  evaluatedLags: number;
}

export interface NamedAudioTrackInput {
  id: string;
  pcm: Float32Array;
}

export interface AlignedAudioTrackResult extends AudioSyncOffsetResult {
  id: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeBufferRms(pcm: Float32Array): number {
  if (pcm.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < pcm.length; i++) {
    const s = Number.isFinite(pcm[i]) ? pcm[i] : 0;
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / pcm.length);
}

/**
 * Extracts a windowed RMS energy envelope from a mono Float32Array PCM buffer.
 */
export function extractRmsEnvelope(
  pcm: Float32Array,
  options: RmsEnvelopeOptions = {}
): RmsEnvelopeResult {
  const sampleRate =
    typeof options.sampleRate === 'number' && Number.isFinite(options.sampleRate) && options.sampleRate > 0
      ? options.sampleRate
      : 48000;
  const defaultWin = Math.max(1, Math.round(sampleRate * 0.01));
  const windowSizeSamples =
    typeof options.windowSizeSamples === 'number' &&
    Number.isFinite(options.windowSizeSamples) &&
    options.windowSizeSamples >= 1
      ? Math.floor(options.windowSizeSamples)
      : defaultWin;
  const hopSizeSamples =
    typeof options.hopSizeSamples === 'number' &&
    Number.isFinite(options.hopSizeSamples) &&
    options.hopSizeSamples >= 1
      ? Math.floor(options.hopSizeSamples)
      : Math.max(1, Math.floor(windowSizeSamples / 2));

  if (pcm.length === 0) {
    return {
      envelope: new Float32Array(0),
      sampleRate,
      windowSizeSamples,
      hopSizeSamples,
      frameRateHz: sampleRate / hopSizeSamples,
      peakRms: 0,
      meanRms: 0,
    };
  }

  // Prefix sum of squares for O(N) windowed RMS
  const prefixSq = new Float64Array(pcm.length + 1);
  for (let i = 0; i < pcm.length; i++) {
    const v = Number.isFinite(pcm[i]) ? pcm[i] : 0;
    prefixSq[i + 1] = prefixSq[i] + v * v;
  }

  const frameCount =
    pcm.length <= windowSizeSamples
      ? 1
      : Math.floor((pcm.length - windowSizeSamples) / hopSizeSamples) + 1;
  const envelope = new Float32Array(frameCount);

  let peakRms = 0;
  let sumRms = 0;

  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSizeSamples;
    const end = Math.min(pcm.length, start + windowSizeSamples);
    const len = Math.max(1, end - start);
    const energy = Math.max(0, prefixSq[end] - prefixSq[start]);
    const rms = Math.sqrt(energy / len);
    envelope[f] = rms;
    if (rms > peakRms) peakRms = rms;
    sumRms += rms;
  }

  const meanRms = frameCount > 0 ? sumRms / frameCount : 0;

  if (options.normalize && peakRms > 0) {
    for (let f = 0; f < frameCount; f++) {
      envelope[f] /= peakRms;
    }
  }

  return {
    envelope,
    sampleRate,
    windowSizeSamples,
    hopSizeSamples,
    frameRateHz: sampleRate / hopSizeSamples,
    peakRms,
    meanRms,
  };
}

/**
 * Detects the strongest sharp clap/transient peak in a PCM buffer using its RMS energy envelope.
 */
export function detectClapTransient(
  pcm: Float32Array,
  options: ClapTransientDetectionOptions = {}
): ClapTransientPeak | null {
  const thresholdMultiplier =
    typeof options.thresholdMultiplier === 'number' && options.thresholdMultiplier > 0
      ? options.thresholdMultiplier
      : 4.0;
  const minPeakRms =
    typeof options.minPeakRms === 'number' && options.minPeakRms >= 0 ? options.minPeakRms : 0.01;

  const env = extractRmsEnvelope(pcm, { ...options, normalize: false });
  if (env.envelope.length === 0 || env.peakRms < minPeakRms) {
    return null;
  }

  let bestFrame = 0;
  let bestVal = -1;
  for (let i = 0; i < env.envelope.length; i++) {
    if (env.envelope[i] > bestVal) {
      bestVal = env.envelope[i];
      bestFrame = i;
    }
  }

  const baseline = Math.max(1e-9, env.meanRms);
  if (bestVal < baseline * thresholdMultiplier) {
    return null;
  }

  const sampleIndex = bestFrame * env.hopSizeSamples + Math.floor(env.windowSizeSamples / 2);
  const clampedSample = Math.min(Math.max(0, pcm.length - 1), sampleIndex);
  const snrDb = 20 * Math.log10(bestVal / baseline);

  return {
    frameIndex: bestFrame,
    sampleIndex: clampedSample,
    timestampSec: clampedSample / env.sampleRate,
    peakRms: bestVal,
    snrDb: Math.round(snrDb * 100) / 100,
  };
}

interface LagCorrelationSearchResult {
  bestLag: number;
  refinedLag: number;
  bestScore: number;
  secondNonAdjacentScore: number;
  evaluatedLags: number;
}

function searchNormalizedCrossCorrelation(
  ref: Float32Array,
  tgt: Float32Array,
  maxLag: number,
  zeroMean: boolean,
  refineSubFrame: boolean
): LagCorrelationSearchResult {
  const n = ref.length;
  const m = tgt.length;
  if (n === 0 || m === 0) {
    return {
      bestLag: 0,
      refinedLag: 0,
      bestScore: 0,
      secondNonAdjacentScore: 0,
      evaluatedLags: 0,
    };
  }

  const safeSample = (v: number) => (Number.isFinite(v) ? v : 0);
  // Compute global variance/energy around global mean to reject degenerate edge slivers
  let refSum = 0;
  let tgtSum = 0;
  for (let i = 0; i < n; i++) refSum += safeSample(ref[i]);
  for (let j = 0; j < m; j++) tgtSum += safeSample(tgt[j]);
  const refGlobalMean = zeroMean ? refSum / n : 0;
  const tgtGlobalMean = zeroMean ? tgtSum / m : 0;

  let refGlobalEnergy = 0;
  for (let i = 0; i < n; i++) {
    const d = safeSample(ref[i]) - refGlobalMean;
    refGlobalEnergy += d * d;
  }
  let tgtGlobalEnergy = 0;
  for (let j = 0; j < m; j++) {
    const d = safeSample(tgt[j]) - tgtGlobalMean;
    tgtGlobalEnergy += d * d;
  }

  if (refGlobalEnergy <= 1e-12 || tgtGlobalEnergy <= 1e-12) {
    return {
      bestLag: 0,
      refinedLag: 0,
      bestScore: 0,
      secondNonAdjacentScore: 0,
      evaluatedLags: 0,
    };
  }

  const effectiveMaxLag = Math.min(Math.max(0, Math.floor(maxLag)), Math.max(n, m) - 1);
  const minOverlap = Math.max(4, Math.min(n, m, Math.max(4, Math.floor(Math.min(n, m) * 0.2))));
  const minEnergyThresholdRef = refGlobalEnergy * 0.05;
  const minEnergyThresholdTgt = tgtGlobalEnergy * 0.05;

  const lagCount = effectiveMaxLag * 2 + 1;
  const scores = new Float64Array(lagCount);
  const validMask = new Uint8Array(lagCount);

  let bestIdx = effectiveMaxLag; // lag 0
  let bestScore = -Infinity;

  for (let idx = 0; idx < lagCount; idx++) {
    const lag = idx - effectiveMaxLag;
    const startRef = Math.max(0, -lag);
    const endRef = Math.min(n, m - lag);
    const overlapLen = endRef - startRef;

    if (overlapLen < minOverlap) {
      scores[idx] = 0;
      continue;
    }

    let meanA = 0;
    let meanB = 0;
    if (zeroMean) {
      for (let i = startRef; i < endRef; i++) {
        meanA += safeSample(ref[i]);
        meanB += safeSample(tgt[i + lag]);
      }
      meanA /= overlapLen;
      meanB /= overlapLen;
    }

    let num = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = startRef; i < endRef; i++) {
      const da = safeSample(ref[i]) - meanA;
      const db = safeSample(tgt[i + lag]) - meanB;
      num += da * db;
      energyA += da * da;
      energyB += db * db;
    }

    if (
      energyA < minEnergyThresholdRef ||
      energyB < minEnergyThresholdTgt ||
      energyA <= 1e-12 ||
      energyB <= 1e-12
    ) {
      scores[idx] = 0;
      continue;
    }

    const ncc = clamp(num / Math.sqrt(energyA * energyB), -1, 1);
    scores[idx] = ncc;
    validMask[idx] = 1;

    if (ncc > bestScore) {
      bestScore = ncc;
      bestIdx = idx;
    }
  }

  if (!Number.isFinite(bestScore)) {
    return {
      bestLag: 0,
      refinedLag: 0,
      bestScore: 0,
      secondNonAdjacentScore: 0,
      evaluatedLags: lagCount,
    };
  }

  const bestLag = bestIdx - effectiveMaxLag;
  let refinedLag = bestLag;

  if (
    refineSubFrame &&
    bestIdx > 0 &&
    bestIdx < lagCount - 1 &&
    validMask[bestIdx - 1] === 1 &&
    validMask[bestIdx + 1] === 1
  ) {
    const y0 = scores[bestIdx - 1];
    const y1 = scores[bestIdx];
    const y2 = scores[bestIdx + 1];
    const denom = 2 * (y0 - 2 * y1 + y2);
    if (denom < -1e-12) {
      const delta = clamp((y0 - y2) / denom, -0.5, 0.5);
      refinedLag = bestLag + delta;
    }
  }

  // Find strongest non-adjacent competing peak to measure uniqueness/confidence
  const refractory = Math.max(2, Math.round(lagCount * 0.02));
  let secondBest = 0;
  for (let idx = 0; idx < lagCount; idx++) {
    if (Math.abs(idx - bestIdx) <= refractory || validMask[idx] === 0) continue;
    if (scores[idx] > secondBest) {
      secondBest = scores[idx];
    }
  }

  return {
    bestLag,
    refinedLag,
    bestScore,
    secondNonAdjacentScore: secondBest,
    evaluatedLags: lagCount,
  };
}

/**
 * Finds the best alignment offset between `reference` and `target` PCM buffers using
 * normalized cross-correlation over either RMS energy envelopes (default) or raw waveforms.
 */
export function findAudioSyncOffset(
  reference: Float32Array,
  target: Float32Array,
  options: CrossCorrelationOptions = {}
): AudioSyncOffsetResult {
  const sampleRate =
    typeof options.sampleRate === 'number' && Number.isFinite(options.sampleRate) && options.sampleRate > 0
      ? options.sampleRate
      : 48000;
  const mode = options.mode ?? 'envelope';
  const zeroMean = options.zeroMean ?? true;
  const refineSubFrame = options.refineSubFrame ?? true;
  const minSignalRms =
    typeof options.minSignalRms === 'number' && options.minSignalRms >= 0 ? options.minSignalRms : 1e-5;

  const refRms = computeBufferRms(reference);
  const tgtRms = computeBufferRms(target);

  if (
    reference.length === 0 ||
    target.length === 0 ||
    refRms < minSignalRms ||
    tgtRms < minSignalRms
  ) {
    return {
      lagSamples: 0,
      offsetMs: 0,
      offsetSeconds: 0,
      recommendedTargetShiftSec: 0,
      correlation: 0,
      confidence: 0,
      mode,
      evaluatedLags: 0,
    };
  }

  const safeMaxLagMs =
    typeof options.maxLagMs === 'number' && Number.isFinite(options.maxLagMs) && options.maxLagMs >= 0
      ? options.maxLagMs
      : 5000;
  const maxLagSamples =
    typeof options.maxLagSamples === 'number' && Number.isFinite(options.maxLagSamples) && options.maxLagSamples >= 0
      ? Math.floor(options.maxLagSamples)
      : Math.round((safeMaxLagMs / 1000) * sampleRate);

  if (mode === 'waveform') {
    const search = searchNormalizedCrossCorrelation(
      reference,
      target,
      maxLagSamples,
      zeroMean,
      refineSubFrame
    );
    const lagSamples = Math.round(search.refinedLag * 1000) / 1000;
    const offsetSeconds = lagSamples / sampleRate;
    const offsetMs = offsetSeconds * 1000;
    const margin = clamp(search.bestScore - search.secondNonAdjacentScore, 0, 1);
    const strength = clamp(search.bestScore, 0, 1);
    const confidence = clamp(strength * (0.65 + 0.35 * Math.min(1, margin * 2)), 0, 1);

    return {
      lagSamples,
      offsetMs: Math.round(offsetMs * 1000) / 1000,
      offsetSeconds: Math.round(offsetSeconds * 1_000_000) / 1_000_000,
      recommendedTargetShiftSec: Math.round(-offsetSeconds * 1_000_000) / 1_000_000,
      correlation: Math.round(search.bestScore * 10000) / 10000,
      confidence: Math.round(confidence * 10000) / 10000,
      mode,
      evaluatedLags: search.evaluatedLags,
    };
  }

  const envRef = extractRmsEnvelope(reference, {
    sampleRate,
    windowSizeSamples: options.windowSizeSamples,
    hopSizeSamples: options.hopSizeSamples,
  });
  const envTgt = extractRmsEnvelope(target, {
    sampleRate,
    windowSizeSamples: envRef.windowSizeSamples,
    hopSizeSamples: envRef.hopSizeSamples,
  });

  const maxLagFrames = Math.ceil(maxLagSamples / envRef.hopSizeSamples);
  const search = searchNormalizedCrossCorrelation(
    envRef.envelope,
    envTgt.envelope,
    maxLagFrames,
    zeroMean,
    refineSubFrame
  );

  const lagSamples = Math.round(search.refinedLag * envRef.hopSizeSamples);
  const offsetSeconds = lagSamples / sampleRate;
  const offsetMs = offsetSeconds * 1000;
  const margin = clamp(search.bestScore - search.secondNonAdjacentScore, 0, 1);
  const strength = clamp(search.bestScore, 0, 1);
  const confidence =
    search.evaluatedLags === 0
      ? 0
      : clamp(strength * (0.6 + 0.4 * Math.min(1, margin * 2.5)), 0, 1);

  return {
    lagSamples,
    offsetMs: Math.round(offsetMs * 1000) / 1000,
    offsetSeconds: Math.round(offsetSeconds * 1_000_000) / 1_000_000,
    recommendedTargetShiftSec: Math.round(-offsetSeconds * 1_000_000) / 1_000_000,
    correlation: Math.round(search.bestScore * 10000) / 10000,
    confidence: Math.round(confidence * 10000) / 10000,
    mode,
    evaluatedLags: search.evaluatedLags,
  };
}

/**
 * Aligns multiple secondary audio tracks against a shared reference PCM buffer.
 */
export function alignMultipleAudioTracks(
  reference: Float32Array,
  tracks: readonly NamedAudioTrackInput[],
  options: CrossCorrelationOptions = {}
): AlignedAudioTrackResult[] {
  return tracks.map((track) => ({
    id: track.id,
    ...findAudioSyncOffset(reference, track.pcm, options),
  }));
}
