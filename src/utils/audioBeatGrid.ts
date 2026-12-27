/**
 * Pure PCM transient/beat detection, BPM estimation, and timeline beat-grid snapping for TDO-CUT.
 * Zero browser/DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, and main thread.
 */

export interface BeatDetectionOptions {
  /** Analysis window size in samples (default 1024). */
  windowSize?: number;
  /** Hop size between consecutive analysis windows in samples (default 512). */
  hopSize?: number;
  /** Adaptive local-mean multiplier threshold (default 1.6). */
  sensitivity?: number;
  /** Minimum refractory interval between detected beats in seconds (default 0.22). */
  minIntervalSec?: number;
  /** Minimum onset energy floor to reject silence/noise (default 0.015). */
  minEnergy?: number;
  /** Number of interleaved audio channels in `samples` (default 1). */
  channels?: number;
  /** Radius in analysis frames for local adaptive threshold window (default 16). */
  adaptiveRadiusFrames?: number;
}

export interface DetectedBeatMarker {
  timestampSec: number;
  strength: number;
  confidence: number;
}

export interface BpmEstimateOptions {
  /** Minimum plausible tempo in BPM for octave folding (default 60). */
  minBpm?: number;
  /** Maximum plausible tempo in BPM for octave folding (default 180). */
  maxBpm?: number;
  /** Relative tolerance when scoring IOI agreement around dominant BPM (default 0.05 = 5%). */
  toleranceRatio?: number;
}

export interface BpmEstimateResult {
  bpm: number;
  confidence: number;
  beatIntervalSec: number;
  medianIoiSec: number;
  sampleCount: number;
}

export interface BeatSnapClip {
  id?: string;
  trackIndex?: number;
  startTime: number;
  duration: number;
}

export interface BeatSnapOptions {
  /** Maximum distance in seconds from a beat to snap (default 0.15). */
  toleranceSec?: number;
  /** Subdivisions between adjacent beats, e.g. 2 for eighth-note grid (default 1). */
  subdivisions?: number;
  /** Snapping mode: 'move' shifts startTime keeping duration; 'trim_end' adjusts duration to snap clip end (default 'move'). */
  mode?: 'move' | 'trim_end';
  /** Minimum clip duration in seconds when mode is 'trim_end' (default 0.05). */
  minDurationSec?: number;
  /** Prevent snapped clips on the same track from overlapping previous clips (default true). */
  preventOverlap?: boolean;
}

export interface BeatSnapAdjustment {
  clipId?: string;
  originalStartTime: number;
  snappedStartTime: number;
  originalDuration: number;
  snappedDuration: number;
  deltaSec: number;
  beatTimestamp: number;
}

export interface BeatSnapResult<T extends BeatSnapClip> {
  clips: T[];
  snappedCount: number;
  adjustments: BeatSnapAdjustment[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeMedian(sortedValues: readonly number[]): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sortedValues[mid] : (sortedValues[mid - 1] + sortedValues[mid]) * 0.5;
}

function foldBpmIntoRange(rawBpm: number, minBpm: number, maxBpm: number): number {
  if (!Number.isFinite(rawBpm) || rawBpm <= 0) return 0;
  let bpm = rawBpm;
  let guard = 0;
  while (bpm < minBpm && guard < 12) {
    bpm *= 2;
    guard++;
  }
  while (bpm > maxBpm && guard < 24) {
    bpm *= 0.5;
    guard++;
  }
  return bpm;
}

function findNearestBeat(targetSec: number, grid: readonly number[]): { beat: number; distance: number } {
  let lo = 0;
  let hi = grid.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (grid[mid] < targetSec) lo = mid + 1;
    else hi = mid;
  }
  let bestBeat = grid[lo];
  let bestDist = Math.abs(bestBeat - targetSec);
  if (lo > 0) {
    const prevBeat = grid[lo - 1];
    const prevDist = Math.abs(prevBeat - targetSec);
    if (prevDist < bestDist) {
      bestBeat = prevBeat;
      bestDist = prevDist;
    }
  }
  return { beat: bestBeat, distance: bestDist };
}

/**
 * Detects transient/beat markers with strength and normalized confidence from raw PCM samples.
 */
export function detectAudioBeatMarkers(
  samples: Float32Array | ArrayLike<number>,
  sampleRate: number,
  options: BeatDetectionOptions = {}
): DetectedBeatMarker[] {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be positive, got ${sampleRate}`);
  }
  if (!samples || samples.length === 0) return [];

  const channels = Math.max(1, Math.floor(options.channels ?? 1));
  const totalFrames = Math.floor(samples.length / channels);
  if (totalFrames === 0) return [];

  const windowSize = Math.max(32, Math.floor(options.windowSize ?? 1024));
  const hopSize = Math.max(16, Math.floor(options.hopSize ?? Math.floor(windowSize / 2)));
  const sensitivity = Number.isFinite(options.sensitivity) ? Math.max(1.0, options.sensitivity!) : 1.6;
  const minIntervalSec = Number.isFinite(options.minIntervalSec) ? Math.max(0.04, options.minIntervalSec!) : 0.22;
  const minEnergy = Number.isFinite(options.minEnergy) ? Math.max(0, options.minEnergy!) : 0.015;
  const adaptiveRadius = Math.max(2, Math.floor(options.adaptiveRadiusFrames ?? 16));

  const frameCount = Math.max(1, Math.ceil(Math.max(1, totalFrames - windowSize) / hopSize) + 1);
  const rms = new Float64Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const startFrame = f * hopSize;
    const endFrame = Math.min(totalFrames, startFrame + windowSize);
    if (startFrame >= totalFrames) break;
    let sumSq = 0;
    let count = 0;
    for (let frameIdx = startFrame; frameIdx < endFrame; frameIdx++) {
      const base = frameIdx * channels;
      let mono = 0;
      for (let ch = 0; ch < channels; ch++) {
        const s = samples[base + ch];
        if (Number.isFinite(s)) mono += s;
      }
      mono /= channels;
      sumSq += mono * mono;
      count++;
    }
    rms[f] = count > 0 ? Math.sqrt(sumSq / count) : 0;
  }

  // Half-wave rectified energy flux highlights sharp attacks while ignoring steady tones.
  const flux = new Float64Array(frameCount);
  let maxFlux = 0;
  for (let f = 0; f < frameCount; f++) {
    const prev = f === 0 ? 0 : rms[f - 1];
    const delta = rms[f] - prev;
    const val = delta > 0 ? delta : 0;
    flux[f] = val;
    if (val > maxFlux) maxFlux = val;
  }

  if (maxFlux <= minEnergy) return [];

  const candidates: Array<{ frameIndex: number; timestampSec: number; strength: number; threshold: number }> = [];

  for (let f = 0; f < frameCount; f++) {
    const cur = flux[f];
    if (cur < minEnergy) continue;

    const left = f > 0 ? flux[f - 1] : 0;
    const right = f + 1 < frameCount ? flux[f + 1] : 0;
    if (cur < left || cur < right) continue;
    if (cur === left && cur === right) continue;

    const winStart = Math.max(0, f - adaptiveRadius);
    const winEnd = Math.min(frameCount - 1, f + adaptiveRadius);
    let localSum = 0;
    let localCount = 0;
    for (let k = winStart; k <= winEnd; k++) {
      localSum += flux[k];
      localCount++;
    }
    const localMean = localCount > 0 ? localSum / localCount : 0;
    const threshold = Math.max(minEnergy, localMean * sensitivity);

    if (cur >= threshold) {
      // Parabolic sub-frame refinement around [left, cur, right].
      const denom = left - 2 * cur + right;
      const offset = denom < -1e-12 ? clamp(0.5 * (left - right) / denom, -0.5, 0.5) : 0;
      const centerSample = (f + offset) * hopSize + Math.min(hopSize, windowSize * 0.25);
      const timestampSec = Math.max(0, Math.round((centerSample / sampleRate) * 10000) / 10000);
      candidates.push({ frameIndex: f, timestampSec, strength: cur, threshold });
    }
  }

  // Enforce refractory period while preserving the stronger transient if two peaks collide.
  const filtered: typeof candidates = [];
  for (const cand of candidates) {
    const prev = filtered[filtered.length - 1];
    if (prev && cand.timestampSec - prev.timestampSec < minIntervalSec) {
      if (cand.strength > prev.strength) {
        filtered[filtered.length - 1] = cand;
      }
      continue;
    }
    filtered.push(cand);
  }

  return filtered.map((c) => ({
    timestampSec: c.timestampSec,
    strength: Math.round(c.strength * 100000) / 100000,
    confidence: Math.round(clamp((c.strength - c.threshold) / Math.max(1e-6, maxFlux - c.threshold * 0.5), 0.1, 1) * 1000) / 1000,
  }));
}

/**
 * Detects transient/beat timestamps (in seconds, sorted ascending) from PCM audio samples.
 */
export function detectAudioBeatTimestamps(
  samples: Float32Array | ArrayLike<number>,
  sampleRate: number,
  options: BeatDetectionOptions = {}
): number[] {
  return detectAudioBeatMarkers(samples, sampleRate, options).map((m) => m.timestampSec);
}

/**
 * Estimates dominant musical tempo (BPM) from detected beat timestamps using octave-folded IOI clustering.
 */
export function estimateBpmFromPeaks(
  beatTimestamps: readonly number[],
  options: BpmEstimateOptions = {}
): BpmEstimateResult {
  const minBpm = Number.isFinite(options.minBpm) ? Math.max(20, options.minBpm!) : 60;
  const maxBpm = Number.isFinite(options.maxBpm) ? Math.max(minBpm + 1, options.maxBpm!) : 180;
  const toleranceRatio = Number.isFinite(options.toleranceRatio) ? clamp(options.toleranceRatio!, 0.01, 0.25) : 0.05;

  const clean = beatTimestamps
    .filter((t) => Number.isFinite(t) && t >= 0)
    .slice()
    .sort((a, b) => a - b);

  // Deduplicate near-simultaneous peaks (< 40 ms).
  const peaks: number[] = [];
  for (const t of clean) {
    if (peaks.length === 0 || t - peaks[peaks.length - 1] >= 0.04) {
      peaks.push(t);
    }
  }

  if (peaks.length < 2) {
    return {
      bpm: 0,
      confidence: 0,
      beatIntervalSec: 0,
      medianIoiSec: 0,
      sampleCount: peaks.length,
    };
  }

  const iois: number[] = [];
  for (let i = 1; i < peaks.length; i++) {
    const dt = peaks[i] - peaks[i - 1];
    if (dt > 0.04) iois.push(dt);
  }

  if (iois.length === 0) {
    return {
      bpm: 0,
      confidence: 0,
      beatIntervalSec: 0,
      medianIoiSec: 0,
      sampleCount: peaks.length,
    };
  }

  const sortedIois = iois.slice().sort((a, b) => a - b);
  const medianIoiSec = Math.round(computeMedian(sortedIois) * 10000) / 10000;
  const foldedBpms = iois.map((dt) => foldBpmIntoRange(60 / dt, minBpm, maxBpm));

  // Score every candidate BPM via triangular kernel density voting across all octave-folded IOIs.
  let bestCandidate = foldedBpms[0];
  let bestScore = -1;

  for (let i = 0; i < foldedBpms.length; i++) {
    const center = foldedBpms[i];
    const band = Math.max(1.5, center * toleranceRatio);
    let score = 0;
    for (let j = 0; j < foldedBpms.length; j++) {
      const diff = Math.abs(foldedBpms[j] - center);
      if (diff <= band) {
        score += 1 - diff / band;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = center;
    }
  }

  const band = Math.max(1.5, bestCandidate * toleranceRatio);
  let weightedSum = 0;
  let weightTotal = 0;
  let matches = 0;

  for (const bpm of foldedBpms) {
    const diff = Math.abs(bpm - bestCandidate);
    if (diff <= band) {
      const w = 1 - diff / (band * 1.5);
      weightedSum += bpm * w;
      weightTotal += w;
      matches++;
    }
  }

  const refinedBpm = weightTotal > 0 ? weightedSum / weightTotal : bestCandidate;
  const roundedBpm = Math.round(refinedBpm * 100) / 100;
  const confidence = Math.round((matches / foldedBpms.length) * 1000) / 1000;
  const beatIntervalSec = roundedBpm > 0 ? Math.round((60 / roundedBpm) * 10000) / 10000 : 0;

  return {
    bpm: roundedBpm,
    confidence,
    beatIntervalSec,
    medianIoiSec,
    sampleCount: peaks.length,
  };
}

/**
 * Expands beat timestamps with optional linear subdivisions (e.g. 2 = half-beat grid) sorted ascending.
 */
function buildSubdividedBeatGrid(beatTimestamps: readonly number[], subdivisions: number): number[] {
  const sorted = beatTimestamps
    .filter((t) => Number.isFinite(t) && t >= 0)
    .slice()
    .sort((a, b) => a - b);

  if (sorted.length === 0) return [];
  if (subdivisions <= 1 || sorted.length === 1) return sorted;

  const grid: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    grid.push(cur);
    if (i + 1 < sorted.length) {
      const next = sorted[i + 1];
      const step = (next - cur) / subdivisions;
      for (let s = 1; s < subdivisions; s++) {
        grid.push(Math.round((cur + step * s) * 10000) / 10000);
      }
    }
  }
  return grid;
}

/**
 * Snaps timeline clips to the nearest beat timestamp within `toleranceSec` without mutating inputs.
 */
export function snapClipsToBeatGrid<T extends BeatSnapClip>(
  clips: readonly T[],
  beatTimestamps: readonly number[],
  options: BeatSnapOptions = {}
): BeatSnapResult<T> {
  const toleranceSec = Number.isFinite(options.toleranceSec) ? Math.max(0, options.toleranceSec!) : 0.15;
  const subdivisions = Math.max(1, Math.floor(options.subdivisions ?? 1));
  const mode = options.mode ?? 'move';
  const minDurationSec = Number.isFinite(options.minDurationSec) ? Math.max(0.01, options.minDurationSec!) : 0.05;
  const preventOverlap = options.preventOverlap ?? true;

  const grid = buildSubdividedBeatGrid(beatTimestamps, subdivisions);
  if (clips.length === 0 || grid.length === 0) {
    return {
      clips: clips.map((c) => ({ ...c })),
      snappedCount: 0,
      adjustments: [],
    };
  }

  // Track-ordered processing preserves non-overlapping layout per track when preventOverlap is enabled.
  const indexed = clips.map((clip, idx) => ({ clip, idx }));
  indexed.sort((a, b) => {
    const trackA = a.clip.trackIndex ?? 0;
    const trackB = b.clip.trackIndex ?? 0;
    if (trackA !== trackB) return trackA - trackB;
    if (a.clip.startTime !== b.clip.startTime) return a.clip.startTime - b.clip.startTime;
    return a.idx - b.idx;
  });

  const trackEndMap = new Map<number, number>();
  const outClips = new Array<T>(clips.length);
  const adjustments: BeatSnapAdjustment[] = [];

  for (const { clip, idx } of indexed) {
    const track = clip.trackIndex ?? 0;
    const origStart = Number.isFinite(clip.startTime) ? Math.max(0, clip.startTime) : 0;
    const origDuration = Number.isFinite(clip.duration) ? Math.max(minDurationSec, clip.duration) : minDurationSec;
    const prevEnd = trackEndMap.get(track) ?? 0;

    let nextStart = origStart;
    let nextDuration = origDuration;
    let snappedBeat: number | null = null;

    if (mode === 'move') {
      const { beat, distance } = findNearestBeat(origStart, grid);
      if (distance <= toleranceSec) {
        const candidateStart = Math.max(0, beat);
        if (!preventOverlap || candidateStart >= prevEnd - 1e-9) {
          nextStart = candidateStart;
          snappedBeat = beat;
        }
      }
      if (preventOverlap && nextStart < prevEnd) {
        nextStart = origStart >= prevEnd ? origStart : prevEnd;
        snappedBeat = null;
      }
    } else {
      const origEnd = origStart + origDuration;
      const { beat, distance } = findNearestBeat(origEnd, grid);
      if (distance <= toleranceSec) {
        let candidateDuration = beat - origStart;
        if (preventOverlap) {
          const nextOnSameTrack = indexed.find(
            (other) =>
              other.idx !== idx &&
              (other.clip.trackIndex ?? 0) === track &&
              other.clip.startTime > origStart + 1e-6
          );
          if (nextOnSameTrack) {
            candidateDuration = Math.min(candidateDuration, nextOnSameTrack.clip.startTime - origStart);
          }
        }
        if (candidateDuration >= minDurationSec) {
          nextDuration = Math.round(candidateDuration * 10000) / 10000;
          snappedBeat = beat;
        }
      }
    }

    const changed = Math.abs(nextStart - origStart) > 1e-6 || Math.abs(nextDuration - origDuration) > 1e-6;
    if (changed && snappedBeat !== null) {
      adjustments.push({
        clipId: clip.id,
        originalStartTime: origStart,
        snappedStartTime: nextStart,
        originalDuration: origDuration,
        snappedDuration: nextDuration,
        deltaSec: Math.round(((mode === 'move' ? nextStart - origStart : nextDuration - origDuration)) * 10000) / 10000,
        beatTimestamp: snappedBeat,
      });
    }

    trackEndMap.set(track, Math.max(prevEnd, nextStart + nextDuration));
    outClips[idx] = {
      ...clip,
      startTime: nextStart,
      duration: nextDuration,
    };
  }

  return {
    clips: outClips,
    snappedCount: adjustments.length,
    adjustments,
  };
}
