/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pure zero-dependency timeline clip bounds validator and sanitizer for TDO-CUT.
 * Validates and repairs clip timing, speed, source media bounds, Track 0 magnetic
 * overlaps/gaps, and linked audio/video clip pairs while emitting structured diagnostics.
 */

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export type ClipDiagnosticCode =
  | 'DUPLICATE_CLIP_ID'
  | 'NON_FINITE_NUMBER'
  | 'NEGATIVE_START_TIME'
  | 'NEGATIVE_OR_ZERO_DURATION'
  | 'TINY_DURATION'
  | 'NEGATIVE_SOURCE_IN'
  | 'INVALID_SPEED'
  | 'SOURCE_BOUNDS_EXCEEDED'
  | 'TRACK0_OVERLAP'
  | 'TRACK0_GAP'
  | 'LINKED_PAIR_MISSING'
  | 'LINKED_PAIR_START_MISMATCH'
  | 'LINKED_PAIR_DURATION_MISMATCH'
  | 'LINKED_PAIR_SPEED_MISMATCH';

export interface ValidatableClip {
  id: string;
  trackIndex: number;
  startTime: number;
  duration: number;
  sourceIn?: number;
  sourceDuration?: number;
  speed?: number;
  mediaKind?: 'video' | 'image' | 'audio';
  groupId?: string;
  linkedClipId?: string;
  disabled?: boolean;
  isFrozenFrame?: boolean;
}

export interface ClipDiagnostic {
  code: ClipDiagnosticCode;
  severity: DiagnosticSeverity;
  message: string;
  clipId: string;
  relatedClipId?: string;
  trackIndex?: number;
  field?: string;
  before?: number;
  after?: number;
  repaired: boolean;
}

export interface Track0Overlap {
  previousClipId: string;
  nextClipId: string;
  overlapStartSec: number;
  overlapEndSec: number;
  overlapDurationSec: number;
}

export interface Track0Gap {
  previousClipId: string;
  nextClipId: string;
  gapStartSec: number;
  gapEndSec: number;
  gapDurationSec: number;
}

export interface LinkedClipPair<T extends ValidatableClip = ValidatableClip> {
  videoClip: T;
  audioClip: T;
  linkSource: 'linkedClipId' | 'groupId' | 'track-aligned';
  startDeltaSec: number;
  durationDeltaSec: number;
  speedDelta: number;
}

export interface ClipValidationOptions {
  /** Minimum allowed timeline clip duration in seconds (default 0.05). */
  minDurationSec?: number;
  /** Minimum allowed playback speed multiplier (default 0.1). */
  minSpeed?: number;
  /** Maximum allowed playback speed multiplier (default 100). */
  maxSpeed?: number;
  /** Numeric tolerance for overlap/gap/bounds comparisons in seconds (default 0.001). */
  toleranceSec?: number;
  /** Primary magnetic video track index (default 0). */
  magneticTrackIndex?: number;
  /** How Track 0 overlaps should be repaired: 'ripple' pushes later clips right, 'trim' shortens earlier clip, 'none' leaves untouched (default 'ripple'). */
  repairTrack0Overlaps?: 'ripple' | 'trim' | 'none';
  /** Whether to close gaps between Track 0 clips (default false). */
  closeTrack0Gaps?: boolean;
  /** Maximum allowed start/duration drift between linked A/V clips before emitting a diagnostic (default 0.05). */
  linkedSyncToleranceSec?: number;
  /** Whether to infer linked pairs from aligned Track 0 video & Track 1 audio clips (default true). */
  detectAlignedTrackPairs?: boolean;
  /** Whether to repair mismatched linked audio clip timing/speed to match its linked video clip (default false). */
  repairLinkedPairs?: boolean;
}

export interface SanitizeClipResult<T extends ValidatableClip> {
  clip: T;
  diagnostics: ClipDiagnostic[];
  modified: boolean;
}

export interface Track0AnalysisResult {
  overlaps: Track0Overlap[];
  gaps: Track0Gap[];
  diagnostics: ClipDiagnostic[];
}

export interface Track0RepairResult<T extends ValidatableClip> {
  clips: T[];
  overlapsBefore: Track0Overlap[];
  gapsBefore: Track0Gap[];
  diagnostics: ClipDiagnostic[];
  modified: boolean;
}

export interface LinkedPairsValidationResult<T extends ValidatableClip> {
  pairs: LinkedClipPair<T>[];
  clips: T[];
  diagnostics: ClipDiagnostic[];
  modified: boolean;
}

export interface TimelineValidationResult<T extends ValidatableClip> {
  clips: T[];
  valid: boolean;
  modified: boolean;
  errorCount: number;
  warningCount: number;
  infoCount: number;
  overlaps: Track0Overlap[];
  gaps: Track0Gap[];
  linkedPairs: LinkedClipPair<T>[];
  diagnostics: ClipDiagnostic[];
}

const DEFAULT_MIN_DURATION_SEC = 0.05;
const DEFAULT_MIN_SPEED = 0.1;
const DEFAULT_MAX_SPEED = 100;
const DEFAULT_TOLERANCE_SEC = 0.001;
const DEFAULT_LINKED_TOLERANCE_SEC = 0.05;

function roundSec(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Computes the maximum timeline duration a clip can occupy given its `sourceIn`,
 * `sourceDuration`, and `speed` under NLE source-consumption physics:
 * `sourceIn + duration * speed <= sourceDuration`.
 * Returns `Infinity` when `sourceDuration` is unset, zero/negative, or the clip is an image/frozen frame.
 */
export function getMaxSourceBoundDuration(
  clip: Pick<ValidatableClip, 'sourceIn' | 'sourceDuration' | 'speed' | 'mediaKind' | 'isFrozenFrame'>,
  minSpeed: number = DEFAULT_MIN_SPEED,
  maxSpeed: number = DEFAULT_MAX_SPEED
): number {
  if (clip.mediaKind === 'image' || clip.isFrozenFrame) {
    return Infinity;
  }
  if (!isFiniteNumber(clip.sourceDuration) || clip.sourceDuration <= 0) {
    return Infinity;
  }
  const safeSourceIn = isFiniteNumber(clip.sourceIn) && clip.sourceIn > 0 ? clip.sourceIn : 0;
  const rawSpeed = isFiniteNumber(clip.speed) ? clip.speed : 1;
  const safeSpeed = Math.max(minSpeed, Math.min(maxSpeed, rawSpeed));
  const remainingSource = Math.max(0, clip.sourceDuration - safeSourceIn);
  return remainingSource / safeSpeed;
}

/**
 * Validates and sanitizes a single clip's numeric bounds (`startTime`, `duration`,
 * `sourceIn`, `speed`, and `sourceIn + duration * speed <= sourceDuration`).
 */
export function sanitizeClipBounds<T extends ValidatableClip>(
  clip: T,
  options: ClipValidationOptions = {}
): SanitizeClipResult<T> {
  const minDurationSec =
    isFiniteNumber(options.minDurationSec) && options.minDurationSec > 0
      ? options.minDurationSec
      : DEFAULT_MIN_DURATION_SEC;
  const minSpeed =
    isFiniteNumber(options.minSpeed) && options.minSpeed > 0 ? options.minSpeed : DEFAULT_MIN_SPEED;
  const maxSpeed =
    isFiniteNumber(options.maxSpeed) && options.maxSpeed >= minSpeed
      ? options.maxSpeed
      : DEFAULT_MAX_SPEED;
  const toleranceSec =
    isFiniteNumber(options.toleranceSec) && options.toleranceSec >= 0
      ? options.toleranceSec
      : DEFAULT_TOLERANCE_SEC;

  const diagnostics: ClipDiagnostic[] = [];
  const next: T = { ...clip };
  let modified = false;

  // 1. startTime
  if (!isFiniteNumber(next.startTime)) {
    diagnostics.push({
      code: 'NON_FINITE_NUMBER',
      severity: 'error',
      message: `Clip "${clip.id}" startTime was non-finite; reset to 0s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'startTime',
      before: clip.startTime,
      after: 0,
      repaired: true,
    });
    next.startTime = 0;
    modified = true;
  } else if (next.startTime < 0) {
    const rounded = 0;
    diagnostics.push({
      code: 'NEGATIVE_START_TIME',
      severity: 'warning',
      message: `Clip "${clip.id}" negative startTime (${next.startTime}s) clamped to 0s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'startTime',
      before: next.startTime,
      after: rounded,
      repaired: true,
    });
    next.startTime = rounded;
    modified = true;
  }

  // 2. speed
  const hasExplicitSpeed = clip.speed !== undefined;
  if (hasExplicitSpeed && !isFiniteNumber(clip.speed)) {
    diagnostics.push({
      code: 'NON_FINITE_NUMBER',
      severity: 'error',
      message: `Clip "${clip.id}" speed was non-finite; reset to 1.0x.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'speed',
      before: clip.speed,
      after: 1,
      repaired: true,
    });
    next.speed = 1;
    modified = true;
  } else if (hasExplicitSpeed && isFiniteNumber(next.speed)) {
    if (next.speed < minSpeed || next.speed > maxSpeed) {
      const clampedSpeed = Math.max(minSpeed, Math.min(maxSpeed, next.speed));
      diagnostics.push({
        code: 'INVALID_SPEED',
        severity: 'warning',
        message: `Clip "${clip.id}" speed (${next.speed}x) clamped to [${minSpeed}, ${maxSpeed}] -> ${clampedSpeed}x.`,
        clipId: clip.id,
        trackIndex: clip.trackIndex,
        field: 'speed',
        before: next.speed,
        after: clampedSpeed,
        repaired: true,
      });
      next.speed = clampedSpeed;
      modified = true;
    }
  }

  // 3. sourceIn
  if (clip.sourceIn !== undefined && !isFiniteNumber(clip.sourceIn)) {
    diagnostics.push({
      code: 'NON_FINITE_NUMBER',
      severity: 'error',
      message: `Clip "${clip.id}" sourceIn was non-finite; reset to 0s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'sourceIn',
      before: clip.sourceIn,
      after: 0,
      repaired: true,
    });
    next.sourceIn = 0;
    modified = true;
  } else if (isFiniteNumber(next.sourceIn) && next.sourceIn < 0) {
    diagnostics.push({
      code: 'NEGATIVE_SOURCE_IN',
      severity: 'warning',
      message: `Clip "${clip.id}" negative sourceIn (${next.sourceIn}s) clamped to 0s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'sourceIn',
      before: next.sourceIn,
      after: 0,
      repaired: true,
    });
    next.sourceIn = 0;
    modified = true;
  }

  // 4. duration (negative / zero / tiny)
  if (!isFiniteNumber(next.duration)) {
    diagnostics.push({
      code: 'NON_FINITE_NUMBER',
      severity: 'error',
      message: `Clip "${clip.id}" duration was non-finite; clamped to ${minDurationSec}s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'duration',
      before: clip.duration,
      after: minDurationSec,
      repaired: true,
    });
    next.duration = minDurationSec;
    modified = true;
  } else if (next.duration <= 0) {
    diagnostics.push({
      code: 'NEGATIVE_OR_ZERO_DURATION',
      severity: 'warning',
      message: `Clip "${clip.id}" non-positive duration (${next.duration}s) clamped to ${minDurationSec}s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'duration',
      before: next.duration,
      after: minDurationSec,
      repaired: true,
    });
    next.duration = minDurationSec;
    modified = true;
  } else if (next.duration < minDurationSec) {
    diagnostics.push({
      code: 'TINY_DURATION',
      severity: 'warning',
      message: `Clip "${clip.id}" tiny duration (${next.duration}s) clamped to ${minDurationSec}s.`,
      clipId: clip.id,
      trackIndex: clip.trackIndex,
      field: 'duration',
      before: next.duration,
      after: minDurationSec,
      repaired: true,
    });
    next.duration = minDurationSec;
    modified = true;
  }

  // 5. Source media upper bounds: sourceIn + duration * speed <= sourceDuration
  if (
    next.mediaKind !== 'image' &&
    !next.isFrozenFrame &&
    isFiniteNumber(next.sourceDuration) &&
    next.sourceDuration > 0
  ) {
    const effectiveSpeed = isFiniteNumber(next.speed) ? next.speed : 1;
    const rawSourceIn = isFiniteNumber(next.sourceIn) ? next.sourceIn : 0;

    if (rawSourceIn >= next.sourceDuration) {
      const clampedSourceIn = Math.max(0, roundSec(next.sourceDuration - minDurationSec * effectiveSpeed));
      diagnostics.push({
        code: 'SOURCE_BOUNDS_EXCEEDED',
        severity: 'warning',
        message: `Clip "${clip.id}" sourceIn (${rawSourceIn}s) >= sourceDuration (${next.sourceDuration}s); clamped sourceIn to ${clampedSourceIn}s.`,
        clipId: clip.id,
        trackIndex: clip.trackIndex,
        field: 'sourceIn',
        before: rawSourceIn,
        after: clampedSourceIn,
        repaired: true,
      });
      next.sourceIn = clampedSourceIn;
      modified = true;
    }

    const effectiveSourceIn = isFiniteNumber(next.sourceIn) ? next.sourceIn : 0;
    const maxBoundDuration = roundSec((next.sourceDuration - effectiveSourceIn) / effectiveSpeed);
    const consumedSource = effectiveSourceIn + next.duration * effectiveSpeed;

    if (consumedSource > next.sourceDuration + toleranceSec) {
      const clampedDur = Math.max(minDurationSec, roundSec(maxBoundDuration));
      const canFullySatisfy = clampedDur * effectiveSpeed + effectiveSourceIn <= next.sourceDuration + toleranceSec;
      diagnostics.push({
        code: 'SOURCE_BOUNDS_EXCEEDED',
        severity: canFullySatisfy ? 'warning' : 'error',
        message: `Clip "${clip.id}" consumes ${roundSec(consumedSource)}s exceeding sourceDuration (${next.sourceDuration}s) at ${effectiveSpeed}x; clamped duration from ${next.duration}s to ${clampedDur}s.`,
        clipId: clip.id,
        trackIndex: clip.trackIndex,
        field: 'duration',
        before: next.duration,
        after: clampedDur,
        repaired: true,
      });
      next.duration = clampedDur;
      modified = true;
    }
  }

  return {
    clip: next,
    diagnostics,
    modified,
  };
}

/**
 * Detects overlaps and gaps among active clips on Track 0 (or `magneticTrackIndex`).
 */
export function detectTrack0OverlapsAndGaps<T extends ValidatableClip>(
  clips: readonly T[],
  options: ClipValidationOptions = {}
): Track0AnalysisResult {
  const trackIndex =
    typeof options.magneticTrackIndex === 'number' ? options.magneticTrackIndex : 0;
  const toleranceSec =
    isFiniteNumber(options.toleranceSec) && options.toleranceSec >= 0
      ? options.toleranceSec
      : DEFAULT_TOLERANCE_SEC;

  const trackClips = clips
    .filter((c) => !c.disabled && c.trackIndex === trackIndex)
    .slice()
    .sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));

  const overlaps: Track0Overlap[] = [];
  const gaps: Track0Gap[] = [];
  const diagnostics: ClipDiagnostic[] = [];

  if (trackClips.length === 0) {
    return { overlaps, gaps, diagnostics };
  }

  // Leading gap before the first clip on Track 0
  if (trackClips[0].startTime > toleranceSec) {
    const gapDur = roundSec(trackClips[0].startTime);
    gaps.push({
      previousClipId: '__timeline_start__',
      nextClipId: trackClips[0].id,
      gapStartSec: 0,
      gapEndSec: roundSec(trackClips[0].startTime),
      gapDurationSec: gapDur,
    });
    diagnostics.push({
      code: 'TRACK0_GAP',
      severity: 'info',
      message: `Track ${trackIndex} has a leading gap of ${gapDur}s before clip "${trackClips[0].id}".`,
      clipId: trackClips[0].id,
      trackIndex,
      field: 'startTime',
      before: trackClips[0].startTime,
      repaired: false,
    });
  }

  for (let i = 1; i < trackClips.length; i++) {
    const prev = trackClips[i - 1];
    const curr = trackClips[i];
    const prevEnd = prev.startTime + prev.duration;
    const delta = curr.startTime - prevEnd;

    if (delta < -toleranceSec) {
      const overlapDur = roundSec(-delta);
      overlaps.push({
        previousClipId: prev.id,
        nextClipId: curr.id,
        overlapStartSec: roundSec(curr.startTime),
        overlapEndSec: roundSec(prevEnd),
        overlapDurationSec: overlapDur,
      });
      diagnostics.push({
        code: 'TRACK0_OVERLAP',
        severity: 'error',
        message: `Track ${trackIndex} overlap of ${overlapDur}s between "${prev.id}" and "${curr.id}".`,
        clipId: curr.id,
        relatedClipId: prev.id,
        trackIndex,
        field: 'startTime',
        before: curr.startTime,
        repaired: false,
      });
    } else if (delta > toleranceSec) {
      const gapDur = roundSec(delta);
      gaps.push({
        previousClipId: prev.id,
        nextClipId: curr.id,
        gapStartSec: roundSec(prevEnd),
        gapEndSec: roundSec(curr.startTime),
        gapDurationSec: gapDur,
      });
      diagnostics.push({
        code: 'TRACK0_GAP',
        severity: 'info',
        message: `Track ${trackIndex} gap of ${gapDur}s between "${prev.id}" and "${curr.id}".`,
        clipId: curr.id,
        relatedClipId: prev.id,
        trackIndex,
        field: 'startTime',
        before: curr.startTime,
        repaired: false,
      });
    }
  }

  return { overlaps, gaps, diagnostics };
}

/**
 * Repairs overlaps (and optionally closes gaps) on Track 0 while preserving all
 * clips on other tracks.
 */
export function repairTrack0Sequence<T extends ValidatableClip>(
  clips: readonly T[],
  options: ClipValidationOptions = {}
): Track0RepairResult<T> {
  const trackIndex =
    typeof options.magneticTrackIndex === 'number' ? options.magneticTrackIndex : 0;
  const toleranceSec =
    isFiniteNumber(options.toleranceSec) && options.toleranceSec >= 0
      ? options.toleranceSec
      : DEFAULT_TOLERANCE_SEC;
  const minDurationSec =
    isFiniteNumber(options.minDurationSec) && options.minDurationSec > 0
      ? options.minDurationSec
      : DEFAULT_MIN_DURATION_SEC;
  const overlapMode = options.repairTrack0Overlaps ?? 'ripple';
  const closeGaps = Boolean(options.closeTrack0Gaps);

  const beforeAnalysis = detectTrack0OverlapsAndGaps(clips, options);
  const diagnostics: ClipDiagnostic[] = [];
  let modified = false;

  const trackClips = clips
    .filter((c) => !c.disabled && c.trackIndex === trackIndex)
    .map((c) => ({ ...c }))
    .sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));

  if (trackClips.length > 0) {
    if (closeGaps && trackClips[0].startTime > toleranceSec) {
      const prevStart = trackClips[0].startTime;
      trackClips[0].startTime = 0;
      modified = true;
      diagnostics.push({
        code: 'TRACK0_GAP',
        severity: 'info',
        message: `Closed Track ${trackIndex} leading gap before "${trackClips[0].id}" (${prevStart}s -> 0s).`,
        clipId: trackClips[0].id,
        trackIndex,
        field: 'startTime',
        before: prevStart,
        after: 0,
        repaired: true,
      });
    }

    for (let i = 1; i < trackClips.length; i++) {
      const prev = trackClips[i - 1];
      const curr = trackClips[i];
      const prevEnd = roundSec(prev.startTime + prev.duration);
      const delta = curr.startTime - prevEnd;

      if (delta < -toleranceSec) {
        if (overlapMode === 'ripple') {
          const oldStart = curr.startTime;
          curr.startTime = prevEnd;
          modified = true;
          diagnostics.push({
            code: 'TRACK0_OVERLAP',
            severity: 'warning',
            message: `Repaired Track ${trackIndex} overlap by rippling "${curr.id}" from ${oldStart}s to ${prevEnd}s.`,
            clipId: curr.id,
            relatedClipId: prev.id,
            trackIndex,
            field: 'startTime',
            before: oldStart,
            after: prevEnd,
            repaired: true,
          });
        } else if (overlapMode === 'trim') {
          const available = roundSec(curr.startTime - prev.startTime);
          if (available >= minDurationSec) {
            const oldDur = prev.duration;
            prev.duration = available;
            modified = true;
            diagnostics.push({
              code: 'TRACK0_OVERLAP',
              severity: 'warning',
              message: `Repaired Track ${trackIndex} overlap by trimming "${prev.id}" duration from ${oldDur}s to ${available}s.`,
              clipId: prev.id,
              relatedClipId: curr.id,
              trackIndex,
              field: 'duration',
              before: oldDur,
              after: available,
              repaired: true,
            });
          } else {
            const oldStart = curr.startTime;
            const nextStart = roundSec(prev.startTime + minDurationSec);
            prev.duration = minDurationSec;
            curr.startTime = nextStart;
            modified = true;
            diagnostics.push({
              code: 'TRACK0_OVERLAP',
              severity: 'warning',
              message: `Repaired Track ${trackIndex} overlap by clamping "${prev.id}" to ${minDurationSec}s and shifting "${curr.id}" to ${nextStart}s.`,
              clipId: curr.id,
              relatedClipId: prev.id,
              trackIndex,
              field: 'startTime',
              before: oldStart,
              after: nextStart,
              repaired: true,
            });
          }
        } else {
          diagnostics.push({
            code: 'TRACK0_OVERLAP',
            severity: 'error',
            message: `Unrepaired Track ${trackIndex} overlap of ${roundSec(-delta)}s between "${prev.id}" and "${curr.id}".`,
            clipId: curr.id,
            relatedClipId: prev.id,
            trackIndex,
            field: 'startTime',
            before: curr.startTime,
            repaired: false,
          });
        }
      } else if (delta > toleranceSec) {
        if (closeGaps) {
          const oldStart = curr.startTime;
          curr.startTime = prevEnd;
          modified = true;
          diagnostics.push({
            code: 'TRACK0_GAP',
            severity: 'info',
            message: `Closed Track ${trackIndex} gap by shifting "${curr.id}" from ${oldStart}s to ${prevEnd}s.`,
            clipId: curr.id,
            relatedClipId: prev.id,
            trackIndex,
            field: 'startTime',
            before: oldStart,
            after: prevEnd,
            repaired: true,
          });
        } else {
          diagnostics.push({
            code: 'TRACK0_GAP',
            severity: 'info',
            message: `Track ${trackIndex} gap of ${roundSec(delta)}s between "${prev.id}" and "${curr.id}".`,
            clipId: curr.id,
            relatedClipId: prev.id,
            trackIndex,
            field: 'startTime',
            before: curr.startTime,
            repaired: false,
          });
        }
      }
    }
  }

  // Also emit leading gap info if not closed
  if (trackClips.length > 0 && !closeGaps && trackClips[0].startTime > toleranceSec) {
    diagnostics.unshift({
      code: 'TRACK0_GAP',
      severity: 'info',
      message: `Track ${trackIndex} has a leading gap of ${roundSec(trackClips[0].startTime)}s before clip "${trackClips[0].id}".`,
      clipId: trackClips[0].id,
      trackIndex,
      field: 'startTime',
      before: trackClips[0].startTime,
      repaired: false,
    });
  }

  const seenActiveIds = new Set<string>();
  const duplicateActiveIds = new Set<string>();
  const repairedById = new Map<string, T>();
  for (const c of trackClips) {
    if (seenActiveIds.has(c.id)) {
      duplicateActiveIds.add(c.id);
      continue;
    }
    seenActiveIds.add(c.id);
    repairedById.set(c.id, c);
  }

  let trackCursor = 0;
  const nextClips = clips.map((orig) => {
    if (!orig.disabled && orig.trackIndex === trackIndex) {
      if (duplicateActiveIds.has(orig.id)) {
        return { ...(trackClips[trackCursor++] ?? orig) };
      }
      return repairedById.get(orig.id) ?? { ...orig };
    }
    return { ...orig };
  });

  return {
    clips: nextClips,
    overlapsBefore: beforeAnalysis.overlaps,
    gapsBefore: beforeAnalysis.gaps,
    diagnostics,
    modified,
  };
}

/**
 * Validates linked audio/video clip pairs connected by `linkedClipId`, shared `groupId`,
 * or aligned Track 0 video / Track 1 audio placement. Optionally aligns mismatched audio clips.
 */
export function validateLinkedClipPairs<T extends ValidatableClip>(
  clips: readonly T[],
  options: ClipValidationOptions = {}
): LinkedPairsValidationResult<T> {
  const syncTol =
    isFiniteNumber(options.linkedSyncToleranceSec) && options.linkedSyncToleranceSec >= 0
      ? options.linkedSyncToleranceSec
      : DEFAULT_LINKED_TOLERANCE_SEC;
  const detectAligned = options.detectAlignedTrackPairs ?? true;
  const repair = Boolean(options.repairLinkedPairs);

  const nextClips = clips.map((c) => ({ ...c }));
  const byId = new Map<string, T>();
  for (const c of nextClips) {
    byId.set(c.id, c);
  }

  const diagnostics: ClipDiagnostic[] = [];
  const pairs: LinkedClipPair<T>[] = [];
  const pairedKeys = new Set<string>();
  let modified = false;

  const recordPair = (
    videoClip: T,
    audioClip: T,
    linkSource: LinkedClipPair<T>['linkSource']
  ) => {
    const key = `${videoClip.id}::${audioClip.id}`;
    if (pairedKeys.has(key)) return;
    pairedKeys.add(key);

    const startDelta = roundSec(audioClip.startTime - videoClip.startTime);
    const durDelta = roundSec(audioClip.duration - videoClip.duration);
    const vSpeed = isFiniteNumber(videoClip.speed) ? videoClip.speed : 1;
    const aSpeed = isFiniteNumber(audioClip.speed) ? audioClip.speed : 1;
    const speedDelta = roundSec(aSpeed - vSpeed);

    if (Math.abs(startDelta) > syncTol) {
      if (repair) {
        const before = audioClip.startTime;
        audioClip.startTime = videoClip.startTime;
        modified = true;
        diagnostics.push({
          code: 'LINKED_PAIR_START_MISMATCH',
          severity: 'warning',
          message: `Linked audio "${audioClip.id}" startTime (${before}s) synced to video "${videoClip.id}" (${videoClip.startTime}s).`,
          clipId: audioClip.id,
          relatedClipId: videoClip.id,
          trackIndex: audioClip.trackIndex,
          field: 'startTime',
          before,
          after: videoClip.startTime,
          repaired: true,
        });
      } else {
        diagnostics.push({
          code: 'LINKED_PAIR_START_MISMATCH',
          severity: 'warning',
          message: `Linked pair "${videoClip.id}" / "${audioClip.id}" startTime drift is ${startDelta}s (tolerance ${syncTol}s).`,
          clipId: audioClip.id,
          relatedClipId: videoClip.id,
          trackIndex: audioClip.trackIndex,
          field: 'startTime',
          before: audioClip.startTime,
          repaired: false,
        });
      }
    }

    if (Math.abs(durDelta) > syncTol) {
      if (repair) {
        const before = audioClip.duration;
        const targetSpeed = isFiniteNumber(audioClip.speed) && audioClip.speed > 0 ? audioClip.speed : vSpeed;
        const safeSrcIn = isFiniteNumber(audioClip.sourceIn) && audioClip.sourceIn >= 0 ? audioClip.sourceIn : 0;
        const maxTimelineDur =
          isFiniteNumber(audioClip.sourceDuration) && audioClip.sourceDuration > safeSrcIn
            ? roundSec((audioClip.sourceDuration - safeSrcIn) / Math.max(0.1, targetSpeed))
            : videoClip.duration;
        const nextDur = Math.max(0.05, Math.min(videoClip.duration, maxTimelineDur));
        audioClip.duration = nextDur;
        modified = true;
        diagnostics.push({
          code: 'LINKED_PAIR_DURATION_MISMATCH',
          severity: 'warning',
          message: `Linked audio "${audioClip.id}" duration (${before}s) synced to video "${videoClip.id}" (${nextDur}s).`,
          clipId: audioClip.id,
          relatedClipId: videoClip.id,
          trackIndex: audioClip.trackIndex,
          field: 'duration',
          before,
          after: nextDur,
          repaired: true,
        });
      } else {
        diagnostics.push({
          code: 'LINKED_PAIR_DURATION_MISMATCH',
          severity: 'warning',
          message: `Linked pair "${videoClip.id}" / "${audioClip.id}" duration drift is ${durDelta}s (tolerance ${syncTol}s).`,
          clipId: audioClip.id,
          relatedClipId: videoClip.id,
          trackIndex: audioClip.trackIndex,
          field: 'duration',
          before: audioClip.duration,
          repaired: false,
        });
      }
    }

    if (Math.abs(speedDelta) > 0.001) {
      if (repair) {
        const before = aSpeed;
        audioClip.speed = vSpeed;
        if (isFiniteNumber(audioClip.sourceDuration)) {
          const safeSrcIn = isFiniteNumber(audioClip.sourceIn) && audioClip.sourceIn >= 0 ? audioClip.sourceIn : 0;
          const avail = Math.max(0.05, audioClip.sourceDuration - safeSrcIn);
          const maxDurAtSpeed = roundSec(avail / Math.max(0.1, vSpeed));
          if (audioClip.duration > maxDurAtSpeed) {
            audioClip.duration = maxDurAtSpeed;
          }
        }
        modified = true;
        diagnostics.push({
          code: 'LINKED_PAIR_SPEED_MISMATCH',
          severity: 'warning',
          message: `Linked audio "${audioClip.id}" speed (${before}x) synced to video "${videoClip.id}" (${vSpeed}x).`,
          clipId: audioClip.id,
          relatedClipId: videoClip.id,
          trackIndex: audioClip.trackIndex,
          field: 'speed',
          before,
          after: vSpeed,
          repaired: true,
        });
      } else {
        diagnostics.push({
          code: 'LINKED_PAIR_SPEED_MISMATCH',
          severity: 'warning',
          message: `Linked pair "${videoClip.id}" / "${audioClip.id}" speed mismatch (${vSpeed}x vs ${aSpeed}x).`,
          clipId: audioClip.id,
          relatedClipId: videoClip.id,
          trackIndex: audioClip.trackIndex,
          field: 'speed',
          before: aSpeed,
          repaired: false,
        });
      }
    }

    const finalASpeed = isFiniteNumber(audioClip.speed) ? audioClip.speed : 1;
    pairs.push({
      videoClip,
      audioClip,
      linkSource,
      startDeltaSec: roundSec(audioClip.startTime - videoClip.startTime),
      durationDeltaSec: roundSec(audioClip.duration - videoClip.duration),
      speedDelta: roundSec(finalASpeed - vSpeed),
    });
  };

  // 1. Explicit linkedClipId references
  for (const clip of nextClips) {
    if (clip.disabled || !clip.linkedClipId) continue;
    const target = byId.get(clip.linkedClipId);
    if (!target || target.disabled) {
      diagnostics.push({
        code: 'LINKED_PAIR_MISSING',
        severity: 'error',
        message: `Clip "${clip.id}" references missing or disabled linkedClipId "${clip.linkedClipId}".`,
        clipId: clip.id,
        relatedClipId: clip.linkedClipId,
        trackIndex: clip.trackIndex,
        field: 'linkedClipId',
        repaired: false,
      });
      continue;
    }

    const isClipAudio = clip.mediaKind === 'audio' || clip.trackIndex === 1;
    const isTargetAudio = target.mediaKind === 'audio' || target.trackIndex === 1;
    if (!isClipAudio && isTargetAudio) {
      recordPair(clip, target, 'linkedClipId');
    } else if (isClipAudio && !isTargetAudio) {
      recordPair(target, clip, 'linkedClipId');
    } else if (clip.trackIndex <= target.trackIndex) {
      recordPair(clip, target, 'linkedClipId');
    } else {
      recordPair(target, clip, 'linkedClipId');
    }
  }

  // 2. Shared groupId A/V pairing
  const byGroup = new Map<string, T[]>();
  for (const clip of nextClips) {
    if (clip.disabled || !clip.groupId) continue;
    const list = byGroup.get(clip.groupId) ?? [];
    list.push(clip);
    byGroup.set(clip.groupId, list);
  }
  for (const groupClips of byGroup.values()) {
    const videos = groupClips.filter((c) => c.mediaKind !== 'audio' && c.trackIndex !== 1);
    const audios = groupClips.filter((c) => c.mediaKind === 'audio' || c.trackIndex === 1);
    for (const v of videos) {
      for (const a of audios) {
        recordPair(v, a, 'groupId');
      }
    }
  }

  // 3. Implicitly aligned Track 0 video & Track 1 audio clips
  if (detectAligned) {
    const explicitlyPairedAudioIds = new Set(pairs.map((p) => p.audioClip.id));
    const explicitlyPairedVideoIds = new Set(pairs.map((p) => p.videoClip.id));
    const track0Videos = nextClips.filter(
      (c) => !c.disabled && c.trackIndex === 0 && c.mediaKind !== 'audio'
    );
    const track1Audios = nextClips.filter(
      (c) => !c.disabled && c.trackIndex === 1
    );
    const usedAlignedAudioIds = new Set<string>();
    for (const v of track0Videos) {
      if (explicitlyPairedVideoIds.has(v.id)) continue;
      let bestAudio: T | null = null;
      let bestDelta = Infinity;
      for (const a of track1Audios) {
        if (explicitlyPairedAudioIds.has(a.id) || usedAlignedAudioIds.has(a.id)) continue;
        const alreadyLinked =
          pairedKeys.has(`${v.id}::${a.id}`) ||
          (v.linkedClipId !== undefined && v.linkedClipId !== a.id) ||
          (a.linkedClipId !== undefined && a.linkedClipId !== v.id);
        if (alreadyLinked) continue;
        const delta = Math.abs(a.startTime - v.startTime);
        if (delta <= 0.25 && delta < bestDelta) {
          bestDelta = delta;
          bestAudio = a;
        }
      }
      if (bestAudio) {
        usedAlignedAudioIds.add(bestAudio.id);
        recordPair(v, bestAudio, 'track-aligned');
      }
    }
  }

  return {
    pairs,
    clips: nextClips,
    diagnostics,
    modified,
  };
}

/**
 * Runs full timeline clip validation & sanitization:
 * 1) Duplicate clip ID checks
 * 2) Per-clip bounds & source-duration sanitization
 * 3) Track 0 overlap/gap detection & optional repair
 * 4) Linked audio/video pair validation & optional sync repair
 */
export function validateAndSanitizeTimeline<T extends ValidatableClip>(
  clips: readonly T[],
  options: ClipValidationOptions = {}
): TimelineValidationResult<T> {
  const diagnostics: ClipDiagnostic[] = [];
  const seenIds = new Set<string>();
  let modified = false;

  const sanitizedClips: T[] = [];
  for (const raw of clips) {
    if (seenIds.has(raw.id)) {
      diagnostics.push({
        code: 'DUPLICATE_CLIP_ID',
        severity: 'error',
        message: `Duplicate clip id "${raw.id}" detected on track ${raw.trackIndex}.`,
        clipId: raw.id,
        trackIndex: raw.trackIndex,
        field: 'id',
        repaired: false,
      });
    }
    seenIds.add(raw.id);

    const res = sanitizeClipBounds(raw, options);
    sanitizedClips.push(res.clip);
    diagnostics.push(...res.diagnostics);
    if (res.modified) modified = true;
  }

  const track0Result = repairTrack0Sequence(sanitizedClips, options);
  diagnostics.push(...track0Result.diagnostics);
  if (track0Result.modified) modified = true;

  const postTrack0Analysis = detectTrack0OverlapsAndGaps(track0Result.clips, options);

  const linkedResult = validateLinkedClipPairs(track0Result.clips, options);
  diagnostics.push(...linkedResult.diagnostics);
  if (linkedResult.modified) modified = true;

  let errorCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  for (const d of diagnostics) {
    if (d.severity === 'error') errorCount++;
    else if (d.severity === 'warning') warningCount++;
    else infoCount++;
  }

  return {
    clips: linkedResult.clips,
    valid: errorCount === 0,
    modified,
    errorCount,
    warningCount,
    infoCount,
    overlaps: postTrack0Analysis.overlaps,
    gaps: postTrack0Analysis.gaps,
    linkedPairs: linkedResult.pairs,
    diagnostics,
  };
}
