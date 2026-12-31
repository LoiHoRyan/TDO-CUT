/**
 * Pure Float32 PCM audio mastering DSP utilities for TDO-CUT.
 * Zero browser/DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, and main thread.
 */

export type FadeCurveType = 'linear' | 'equal_power' | 'scurve';

export interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a0: number;
  a1: number;
  a2: number;
}

export interface SoftClipLimiterOptions {
  /** Maximum output ceiling in dBFS (default -1.0 dBFS). */
  ceilingDbfs?: number;
  /** Input pre-gain drive in dB before limiting (default 0 dB). */
  driveDb?: number;
  /** Soft-knee transition width below ceiling in dB (default 3.0 dB). */
  kneeDb?: number;
  /** Mutate input Float32Array in place instead of allocating a copy (default false). */
  inPlace?: boolean;
}

export interface DialogueDuckingSegment {
  startSec: number;
  endSec: number;
  /** Optional per-segment override duck depth in dB (negative, e.g. -15). */
  duckDepthDb?: number;
}

export interface DialogueDuckingOptions {
  /** Target gain reduction in dB when dialogue is active (default -12 dB). */
  duckDepthDb?: number;
  /** Attack time constant in seconds for ducking down (default 0.08s). */
  attackSec?: number;
  /** Release time constant in seconds for recovering back to 0 dB (default 0.35s). */
  releaseSec?: number;
  /** Lookahead before dialogue start in seconds (default 0.04s). */
  lookaheadSec?: number;
  /** Number of interleaved channels (default 1). */
  channels?: number;
}

const MIN_LINEAR_LEVEL = 1e-12;

export function dbToLinear(db: number): number {
  if (Number.isNaN(db)) return 0;
  if (!Number.isFinite(db)) return db < 0 ? 0 : 1;
  return Math.pow(10, db / 20);
}

export function linearToDb(linear: number): number {
  const abs = Math.abs(linear);
  if (!Number.isFinite(abs) || abs <= MIN_LINEAR_LEVEL) return -Infinity;
  return 20 * Math.log10(abs);
}

/**
 * Computes sample-peak amplitude in dBFS (`20 * log10(max |x|)`).
 * Returns `-Infinity` for empty or silent buffers.
 */
export function computePeakDbfs(samples: Float32Array | ArrayLike<number>): number {
  if (!samples || samples.length === 0) return -Infinity;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (!Number.isFinite(s)) continue;
    const abs = s < 0 ? -s : s;
    if (abs > peak) peak = abs;
  }
  if (peak <= MIN_LINEAR_LEVEL) return -Infinity;
  return 20 * Math.log10(peak);
}

/**
 * Computes Robert Bristow-Johnson Audio EQ Cookbook low-shelf biquad coefficients,
 * normalized so `a0 === 1`.
 */
export function computeBiquadLowShelfCoeffs(
  sampleRate: number,
  freqHz: number,
  gainDb: number,
  shelfSlope = Math.SQRT1_2
): BiquadCoeffs {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be positive, got ${sampleRate}`);
  }
  if (!Number.isFinite(freqHz) || freqHz <= 0) {
    throw new RangeError(`freqHz must be positive, got ${freqHz}`);
  }
  if (!Number.isFinite(gainDb)) {
    throw new RangeError(`gainDb must be finite, got ${gainDb}`);
  }
  if (!Number.isFinite(shelfSlope) || shelfSlope <= 0) {
    throw new RangeError(`shelfSlope must be positive, got ${shelfSlope}`);
  }

  if (Math.abs(gainDb) < 1e-9) {
    return { b0: 1, b1: 0, b2: 0, a0: 1, a1: 0, a2: 0 };
  }

  const clampedFreq = Math.min(freqHz, sampleRate * 0.49);
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const radicand = Math.max(0, (A + 1 / A) * (1 / shelfSlope - 1) + 2);
  const alpha = (sinW0 / 2) * Math.sqrt(radicand);
  const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;

  const a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
  const b0 = (A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha)) / a0;
  const b1 = (2 * A * (A - 1 - (A + 1) * cosW0)) / a0;
  const b2 = (A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha)) / a0;
  const a1 = (-2 * (A - 1 + (A + 1) * cosW0)) / a0;
  const a2 = (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha) / a0;

  return { b0, b1, b2, a0: 1, a1, a2 };
}

/**
 * Applies a Direct Form II Transposed biquad filter across mono or interleaved multichannel PCM.
 */
export function applyBiquadFilter(
  samples: Float32Array,
  coeffs: BiquadCoeffs,
  channels = 1
): Float32Array {
  const chCount = Math.max(1, Math.floor(channels));
  const out = new Float32Array(samples.length);
  const norm = coeffs.a0 !== 0 && coeffs.a0 !== 1 ? coeffs.a0 : 1;
  const b0 = coeffs.b0 / norm;
  const b1 = coeffs.b1 / norm;
  const b2 = coeffs.b2 / norm;
  const a1 = coeffs.a1 / norm;
  const a2 = coeffs.a2 / norm;

  const z1 = new Float64Array(chCount);
  const z2 = new Float64Array(chCount);

  for (let i = 0; i < samples.length; i++) {
    const ch = i % chCount;
    const x = Number.isFinite(samples[i]) ? samples[i] : 0;
    const y = b0 * x + z1[ch];
    z1[ch] = b1 * x - a1 * y + z2[ch];
    z2[ch] = b2 * x - a2 * y;
    out[i] = y;
  }
  return out;
}

function buildBs1770KWeightingStages(sampleRate: number): [BiquadCoeffs, BiquadCoeffs] {
  // Stage 1: +4 dB high-shelf pre-filter modeling acoustic head effects (ITU-R BS.1770-4)
  const f1 = 1681.974450955533;
  const g1 = 3.999843853973347;
  const q1 = 0.7071752369554196;
  const k1 = Math.tan((Math.PI * Math.min(f1, sampleRate * 0.45)) / sampleRate);
  const vh = Math.pow(10, g1 / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const a0_1 = 1 + k1 / q1 + k1 * k1;
  const stage1: BiquadCoeffs = {
    b0: (vh + (vb * k1) / q1 + k1 * k1) / a0_1,
    b1: (2 * (k1 * k1 - vh)) / a0_1,
    b2: (vh - (vb * k1) / q1 + k1 * k1) / a0_1,
    a0: 1,
    a1: (2 * (k1 * k1 - 1)) / a0_1,
    a2: (1 - k1 / q1 + k1 * k1) / a0_1,
  };

  // Stage 2: RLB high-pass weighting filter (~38.14 Hz)
  const f2 = 38.13547087602444;
  const q2 = 0.5003270373238773;
  const k2 = Math.tan((Math.PI * Math.min(f2, sampleRate * 0.45)) / sampleRate);
  const a0_2 = 1 + k2 / q2 + k2 * k2;
  const stage2: BiquadCoeffs = {
    b0: 1 / a0_2,
    b1: -2 / a0_2,
    b2: 1 / a0_2,
    a0: 1,
    a1: (2 * (k2 * k2 - 1)) / a0_2,
    a2: (1 - k2 / q2 + k2 * k2) / a0_2,
  };

  return [stage1, stage2];
}

/**
 * Approximates ITU-R BS.1770-4 integrated loudness in LUFS using two-stage K-weighting,
 * 400 ms overlapping blocks (100 ms step), and -70 LUFS / -10 LU dual gating.
 *
 * Accepts either a mono `Float32Array` or an array of planar channel `Float32Array[]`.
 */
export function measureIntegratedLufsApprox(
  pcm: Float32Array | Float32Array[],
  sampleRate = 48000
): number {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be positive, got ${sampleRate}`);
  }

  const channels = Array.isArray(pcm) ? pcm : [pcm];
  if (channels.length === 0) return -Infinity;
  const numFrames = channels.reduce((min, ch) => Math.min(min, ch.length), Infinity);
  if (!Number.isFinite(numFrames) || numFrames <= 0) return -Infinity;

  const [stage1, stage2] = buildBs1770KWeightingStages(sampleRate);

  // K-weight each channel
  const weightedChannels = channels.map((ch) => {
    const sliced = ch.length === numFrames ? ch : ch.subarray(0, numFrames);
    return applyBiquadFilter(applyBiquadFilter(sliced, stage1, 1), stage2, 1);
  });

  // Compute summed instantaneous power per frame (channel weight = 1.0 for L/R/C)
  const framePower = new Float64Array(numFrames);
  let totalPower = 0;
  for (let i = 0; i < numFrames; i++) {
    let sumSq = 0;
    for (let c = 0; c < weightedChannels.length; c++) {
      const s = weightedChannels[c][i];
      sumSq += s * s;
    }
    framePower[i] = sumSq;
    totalPower += sumSq;
  }

  if (totalPower <= MIN_LINEAR_LEVEL * MIN_LINEAR_LEVEL) {
    return -Infinity;
  }

  const blockSamples = Math.max(1, Math.round(0.4 * sampleRate));
  const hopSamples = Math.max(1, Math.round(0.1 * sampleRate));

  // Short buffer fallback (< 400ms): measure ungated integrated energy directly
  if (numFrames < blockSamples) {
    const meanSq = totalPower / numFrames;
    return meanSq <= MIN_LINEAR_LEVEL * MIN_LINEAR_LEVEL
      ? -Infinity
      : -0.691 + 10 * Math.log10(meanSq);
  }

  // Prefix sums allow O(1) exact block energy calculation
  const prefix = new Float64Array(numFrames + 1);
  for (let i = 0; i < numFrames; i++) {
    prefix[i + 1] = prefix[i] + framePower[i];
  }

  const blockMeans: number[] = [];
  const absGateThresholdPower = Math.pow(10, (-70 + 0.691) / 10);

  for (let start = 0; start + blockSamples <= numFrames; start += hopSamples) {
    const meanSq = (prefix[start + blockSamples] - prefix[start]) / blockSamples;
    if (meanSq > absGateThresholdPower) {
      blockMeans.push(meanSq);
    }
  }

  if (blockMeans.length === 0) return -Infinity;

  let ungatedSum = 0;
  for (let i = 0; i < blockMeans.length; i++) ungatedSum += blockMeans[i];
  const ungatedMean = ungatedSum / blockMeans.length;
  const ungatedLufs = -0.691 + 10 * Math.log10(ungatedMean);
  const relGateThresholdPower = Math.pow(10, (ungatedLufs - 10 + 0.691) / 10);

  let gatedSum = 0;
  let gatedCount = 0;
  for (let i = 0; i < blockMeans.length; i++) {
    if (blockMeans[i] > relGateThresholdPower) {
      gatedSum += blockMeans[i];
      gatedCount++;
    }
  }

  if (gatedCount === 0) return -Infinity;
  return -0.691 + 10 * Math.log10(gatedSum / gatedCount);
}

/**
 * Applies a smooth soft-knee `tanh` brickwall limiter so output never exceeds `ceilingDbfs`
 * while preserving linear transparency below the knee threshold.
 */
export function applySoftClipLimiter(
  samples: Float32Array,
  options: SoftClipLimiterOptions = {}
): Float32Array {
  const ceilingDbfs = options.ceilingDbfs ?? -1.0;
  const driveDb = options.driveDb ?? 0;
  const kneeDb = Math.max(0.25, options.kneeDb ?? 3.0);

  const ceiling = dbToLinear(ceilingDbfs);
  const drive = dbToLinear(driveDb);
  const kneeRatio = dbToLinear(-kneeDb); // fraction of ceiling where soft limiting begins
  const threshold = ceiling * kneeRatio;
  const headroom = Math.max(1e-6, ceiling - threshold);

  const out = options.inPlace ? samples : new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i];
    const x = Number.isFinite(raw) ? raw * drive : 0;
    const absX = x < 0 ? -x : x;
    if (absX <= threshold) {
      out[i] = x;
    } else {
      const sign = x < 0 ? -1 : 1;
      const excess = (absX - threshold) / headroom;
      // tanh maps [0, +inf) strictly into [0, 1), preserving C1 slope = 1 at threshold
      const limited = threshold + headroom * Math.tanh(excess);
      out[i] = sign * Math.min(ceiling, limited);
    }
  }
  return out;
}

function evaluateFadeGain(progress: number, curve: FadeCurveType): number {
  const u = Math.max(0, Math.min(1, progress));
  if (curve === 'linear') return u;
  if (curve === 'scurve') return 0.5 - 0.5 * Math.cos(Math.PI * u);
  return Math.sin(u * Math.PI * 0.5);
}

/**
 * Applies smooth fade-in and fade-out gain envelopes to mono or interleaved multichannel PCM.
 */
export function applyFadeEnvelope(
  samples: Float32Array,
  sampleRate: number,
  fadeInSec: number,
  fadeOutSec: number,
  curve: FadeCurveType = 'equal_power',
  channels = 1
): Float32Array {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be positive, got ${sampleRate}`);
  }
  const chCount = Math.max(1, Math.floor(channels));
  const totalFrames = Math.floor(samples.length / chCount);
  const out = new Float32Array(samples.length);
  if (totalFrames === 0) return out;

  const fadeInFrames = Math.min(totalFrames, Math.max(0, Math.round(fadeInSec * sampleRate)));
  const fadeOutFrames = Math.min(totalFrames, Math.max(0, Math.round(fadeOutSec * sampleRate)));

  for (let f = 0; f < totalFrames; f++) {
    let gain = 1;
    if (fadeInFrames > 0 && f < fadeInFrames) {
      const denom = Math.max(1, fadeInFrames - 1);
      gain *= evaluateFadeGain(f / denom, curve);
    }
    if (fadeOutFrames > 0 && f >= totalFrames - fadeOutFrames) {
      const fromEnd = totalFrames - 1 - f;
      const denom = Math.max(1, fadeOutFrames - 1);
      gain *= evaluateFadeGain(fromEnd / denom, curve);
    }
    const base = f * chCount;
    for (let c = 0; c < chCount; c++) {
      const s = samples[base + c];
      out[base + c] = (Number.isFinite(s) ? s : 0) * gain;
    }
  }

  return out;
}

/**
 * Applies automatic sidechain-style music ducking over speech intervals using lookahead
 * and asymmetric exponential attack/release smoothing.
 */
export function applyDialogueDuckingEnvelope(
  musicSamples: Float32Array,
  sampleRate: number,
  dialogueSegments: DialogueDuckingSegment[],
  options: DialogueDuckingOptions = {}
): Float32Array {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be positive, got ${sampleRate}`);
  }
  const chCount = Math.max(1, Math.floor(options.channels ?? 1));
  const totalFrames = Math.floor(musicSamples.length / chCount);
  const out = new Float32Array(musicSamples.length);
  if (totalFrames === 0) return out;

  const defaultDuckDb = options.duckDepthDb ?? -12;
  const attackSec = Math.max(0.002, options.attackSec ?? 0.08);
  const releaseSec = Math.max(0.005, options.releaseSec ?? 0.35);
  const lookaheadSec = Math.max(0, options.lookaheadSec ?? 0.04);

  // Target gain per frame starts at 1.0 (0 dB); overlapping dialogue segments pick deepest duck
  const targetGain = new Float32Array(totalFrames);
  targetGain.fill(1);

  for (const seg of dialogueSegments) {
    if (!Number.isFinite(seg.startSec) || !Number.isFinite(seg.endSec) || seg.endSec <= seg.startSec) {
      continue;
    }
    const segDuckDb = seg.duckDepthDb ?? defaultDuckDb;
    const duckLinear = Math.max(0.01, Math.min(1, dbToLinear(segDuckDb <= 0 ? segDuckDb : -segDuckDb)));
    const startFrame = Math.max(0, Math.floor((seg.startSec - lookaheadSec) * sampleRate));
    const endFrame = Math.min(totalFrames, Math.ceil(seg.endSec * sampleRate));
    for (let f = startFrame; f < endFrame; f++) {
      if (duckLinear < targetGain[f]) {
        targetGain[f] = duckLinear;
      }
    }
  }

  const attackCoeff = Math.exp(-1 / (attackSec * sampleRate));
  const releaseCoeff = Math.exp(-1 / (releaseSec * sampleRate));

  let env = targetGain[0];
  for (let f = 0; f < totalFrames; f++) {
    const tgt = targetGain[f];
    const coeff = tgt < env ? attackCoeff : releaseCoeff;
    env = tgt + coeff * (env - tgt);
    const base = f * chCount;
    for (let c = 0; c < chCount; c++) {
      const s = musicSamples[base + c];
      out[base + c] = (Number.isFinite(s) ? s : 0) * env;
    }
  }

  return out;
}

/**
 * Normalizes a PCM buffer toward `targetLufs` while respecting a soft-clip brickwall `ceilingDbfs`.
 */
export function normalizePcmToTargetLufs(
  samples: Float32Array,
  sampleRate = 48000,
  targetLufs = -14,
  ceilingDbfs = -1.0
): { samples: Float32Array; measuredInputLufs: number; appliedGainDb: number; outputPeakDbfs: number } {
  const measuredInputLufs = measureIntegratedLufsApprox(samples, sampleRate);
  if (!Number.isFinite(measuredInputLufs)) {
    return {
      samples: new Float32Array(samples),
      measuredInputLufs,
      appliedGainDb: 0,
      outputPeakDbfs: -Infinity,
    };
  }
  const appliedGainDb = Math.max(-24, Math.min(24, targetLufs - measuredInputLufs));
  const limited = applySoftClipLimiter(samples, {
    driveDb: appliedGainDb,
    ceilingDbfs,
    kneeDb: 3.0,
  });
  return {
    samples: limited,
    measuredInputLufs,
    appliedGainDb,
    outputPeakDbfs: computePeakDbfs(limited),
  };
}

/**
 * Pitch-preserving WSOLA time-stretch for mono Float32 PCM (`speed > 1` compresses duration, `< 1` expands).
 */
export function timeStretchChannelKeepPitch(
  samples: Float32Array,
  sampleRate: number,
  speed: number
): Float32Array {
  const safeSpeed = Math.max(0.25, Math.min(4.0, Number.isFinite(speed) ? speed : 1.0));
  if (samples.length === 0 || Math.abs(safeSpeed - 1.0) <= 0.02) {
    return new Float32Array(samples);
  }

  const outLen = Math.max(1, Math.round(samples.length / safeSpeed));
  const out = new Float32Array(outLen);
  const winLen = Math.max(256, Math.min(4096, (Math.round(sampleRate * 0.042) & ~1) || 1024));
  if (samples.length < winLen) {
    for (let i = 0; i < outLen; i++) {
      const idx = Math.min(samples.length - 1, Math.floor(i * safeSpeed));
      out[i] = samples[idx] ?? 0;
    }
    return out;
  }

  const hs = Math.floor(winLen / 2);
  const hann = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    // Centered periodic Hann avoids zero weight at hann[0] while summing to 1.0 under 50% overlap-add
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * (i + 0.5)) / winLen));
  }

  const norm = new Float32Array(outLen);
  const searchRadius = Math.max(0, Math.min(Math.floor(hs * 0.4), Math.floor(winLen * 0.25)));
  const corrStep = Math.max(1, Math.floor(hs / 96));

  let prevNaturalPos = 0;
  for (let outPos = 0; outPos < outLen; outPos += hs) {
    const nominalIn = Math.min(
      Math.max(0, samples.length - winLen),
      Math.round(outPos * safeSpeed)
    );
    let bestPos = nominalIn;
    if (outPos > 0 && searchRadius > 0 && prevNaturalPos + hs < samples.length) {
      let bestScore = -Infinity;
      const minCand = Math.max(0, nominalIn - searchRadius);
      const maxCand = Math.min(samples.length - winLen, nominalIn + searchRadius);
      for (let cand = minCand; cand <= maxCand; cand += 2) {
        let dot = 0;
        for (let j = 0; j < hs && cand + j < samples.length && prevNaturalPos + j < samples.length; j += corrStep) {
          dot += samples[cand + j] * samples[prevNaturalPos + j];
        }
        if (dot > bestScore) {
          bestScore = dot;
          bestPos = cand;
        }
      }
    }

    for (let j = 0; j < winLen; j++) {
      const dstIdx = outPos + j;
      if (dstIdx >= outLen) break;
      const srcIdx = bestPos + j;
      if (srcIdx >= samples.length) break;
      const w = hann[j];
      out[dstIdx] += samples[srcIdx] * w;
      norm[dstIdx] += w;
    }
    prevNaturalPos = bestPos + hs;
  }

  for (let i = 0; i < outLen; i++) {
    if (norm[i] > 1e-6) {
      out[i] /= norm[i];
    }
  }
  return out;
}
