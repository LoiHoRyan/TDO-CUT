/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type TrackKind = 'video' | 'audio' | 'overlay' | 'text' | 'effect';

export interface RoutableTrack {
  id: string;
  index: number;
  kind: TrackKind;
  name?: string;
  muted?: boolean;
  solo?: boolean;
  hidden?: boolean;
  locked?: boolean;
  armed?: boolean;
  targetPatch?: boolean;
}

export interface EffectiveTrackState {
  id: string;
  index: number;
  kind: TrackKind;
  explicitMuted: boolean;
  explicitSolo: boolean;
  explicitHidden: boolean;
  locked: boolean;
  armed: boolean;
  targetPatch: boolean;
  mutedBySolo: boolean;
  hiddenBySolo: boolean;
  effectivelyAudible: boolean;
  effectivelyVisible: boolean;
  editable: boolean;
}

export interface TrackStateMatrix {
  hasAnySolo: boolean;
  soloScope: 'global' | 'per-kind';
  tracks: EffectiveTrackState[];
  byTrackIndex: Record<number, EffectiveTrackState>;
  byTrackId: Record<string, EffectiveTrackState>;
  audibleTrackIndices: number[];
  visibleTrackIndices: number[];
}

export interface ResolveEffectiveTrackStatesOptions {
  soloScope?: 'global' | 'per-kind';
  soloAffectsVideo?: boolean;
}

export interface ResolveTargetTrackOptions {
  preferredKind?: TrackKind;
  preferredTrackIndex?: number;
  requireUnlocked?: boolean;
  fallbackToFirstUnlocked?: boolean;
}

export interface TrackClipSpan {
  id: string;
  trackIndex: number;
  startTime: number;
  duration: number;
  locked?: boolean;
}

export interface RippleCutRange {
  trackIndex: number;
  cutStartSec: number;
  cutDurationSec: number;
  removeClipId?: string;
}

export interface RippleShiftOptions {
  targetTrackIndices?: readonly number[];
  syncLockAllTracks?: boolean;
  respectLockedTracks?: boolean;
  lockedTrackIndices?: readonly number[];
  minStartTime?: number;
}

export interface RippleShiftChange {
  clipId: string;
  trackIndex: number;
  previousStartTime: number;
  nextStartTime: number;
  deltaSec: number;
}

export interface RippleShiftResult<T extends TrackClipSpan> {
  clips: T[];
  shiftedClips: RippleShiftChange[];
  removedClipIds: string[];
  shiftAmountSec: number;
  cutStartSec: number;
  cutEndSec: number;
}

function roundTimeSec(timeSec: number): number {
  return Math.round(timeSec * 1_000_000) / 1_000_000;
}

function isVisualTrackKind(kind: TrackKind): boolean {
  return kind === 'video' || kind === 'overlay' || kind === 'text' || kind === 'effect';
}

/**
 * Resolves the effective solo/mute/visibility/editability matrix across multi-track timelines.
 * Supports both global solo (classic DAW/NLE bus solo) and per-kind solo (audio vs visual).
 */
export function resolveEffectiveTrackStates(
  tracks: readonly RoutableTrack[],
  options: ResolveEffectiveTrackStatesOptions = {}
): TrackStateMatrix {
  const soloScope = options.soloScope ?? 'global';
  const soloAffectsVideo = options.soloAffectsVideo ?? false;

  const hasAnySolo = tracks.some((t) => Boolean(t.solo));
  const hasVisualSolo = tracks.some((t) => Boolean(t.solo) && isVisualTrackKind(t.kind));
  const soloedKinds = new Set<TrackKind>();
  for (const track of tracks) {
    if (track.solo) {
      soloedKinds.add(track.kind);
    }
  }

  const effectiveTracks: EffectiveTrackState[] = [];
  const byTrackIndex: Record<number, EffectiveTrackState> = {};
  const byTrackId: Record<string, EffectiveTrackState> = {};
  const audibleTrackIndices: number[] = [];
  const visibleTrackIndices: number[] = [];

  for (const track of tracks) {
    const explicitMuted = Boolean(track.muted);
    const explicitSolo = Boolean(track.solo);
    const explicitHidden = Boolean(track.hidden);
    const locked = Boolean(track.locked);
    const armed = Boolean(track.armed);
    const targetPatch = Boolean(track.targetPatch);

    const soloGroupActive =
      soloScope === 'global' ? hasAnySolo : soloedKinds.has(track.kind);

    const mutedBySolo = soloGroupActive && !explicitSolo;
    const effectivelyAudible = !explicitMuted && !mutedBySolo;

    const visualSoloActive =
      soloAffectsVideo &&
      (soloScope === 'global' ? hasVisualSolo : soloedKinds.has(track.kind) && isVisualTrackKind(track.kind));
    const hiddenBySolo = visualSoloActive && isVisualTrackKind(track.kind) && !explicitSolo;
    const effectivelyVisible = !explicitHidden && !hiddenBySolo;

    const state: EffectiveTrackState = {
      id: track.id,
      index: track.index,
      kind: track.kind,
      explicitMuted,
      explicitSolo,
      explicitHidden,
      locked,
      armed,
      targetPatch,
      mutedBySolo,
      hiddenBySolo,
      effectivelyAudible,
      effectivelyVisible,
      editable: !locked,
    };

    effectiveTracks.push(state);
    byTrackIndex[track.index] = state;
    byTrackId[track.id] = state;
    if (effectivelyAudible) audibleTrackIndices.push(track.index);
    if (effectivelyVisible) visibleTrackIndices.push(track.index);
  }

  return {
    hasAnySolo,
    soloScope,
    tracks: effectiveTracks,
    byTrackIndex,
    byTrackId,
    audibleTrackIndices,
    visibleTrackIndices,
  };
}

/**
 * Resolves the active destination track for clip insertion, paste, or recording based on
 * explicit track index, armed/targetPatch routing flags, track kind, and lock state.
 */
export function resolveTargetTrack(
  tracks: readonly RoutableTrack[],
  options: ResolveTargetTrackOptions = {}
): RoutableTrack | null {
  const requireUnlocked = options.requireUnlocked ?? true;
  const isEligible = (t: RoutableTrack): boolean => !requireUnlocked || !t.locked;

  if (
    typeof options.preferredTrackIndex === 'number' &&
    Number.isFinite(options.preferredTrackIndex)
  ) {
    const exact = tracks.find(
      (t) => t.index === options.preferredTrackIndex && isEligible(t)
    );
    if (exact) return exact;
  }

  const matchesKind = (t: RoutableTrack): boolean =>
    options.preferredKind === undefined || t.kind === options.preferredKind;

  const armedMatch = tracks.find(
    (t) => matchesKind(t) && isEligible(t) && Boolean(t.armed)
  );
  if (armedMatch) return armedMatch;

  const patchedMatch = tracks.find(
    (t) => matchesKind(t) && isEligible(t) && Boolean(t.targetPatch)
  );
  if (patchedMatch) return patchedMatch;

  const kindMatch = tracks.find((t) => matchesKind(t) && isEligible(t));
  if (kindMatch) return kindMatch;

  if (options.fallbackToFirstUnlocked) {
    return tracks.find((t) => isEligible(t)) ?? null;
  }

  return null;
}

/**
 * Immutably removes a cut clip (if `removeClipId` is given) and shifts all downstream clips
 * on the affected track(s) earlier to close the ripple gap without crossing `cutStartSec` or `minStartTime`.
 */
export function rippleShiftTrackAfterCut<T extends TrackClipSpan>(
  clips: readonly T[],
  cutRange: RippleCutRange,
  options: RippleShiftOptions = {}
): RippleShiftResult<T> {
  const cutStartSec = Math.max(
    0,
    Number.isFinite(cutRange.cutStartSec) ? cutRange.cutStartSec : 0
  );
  const shiftAmountSec = Math.max(
    0,
    Number.isFinite(cutRange.cutDurationSec) ? cutRange.cutDurationSec : 0
  );
  const cutEndSec = roundTimeSec(cutStartSec + shiftAmountSec);
  const minStartTime = Math.max(
    0,
    typeof options.minStartTime === 'number' && Number.isFinite(options.minStartTime)
      ? options.minStartTime
      : 0
  );

  const respectLockedTracks = options.respectLockedTracks ?? true;
  const lockedTracks = new Set(options.lockedTrackIndices ?? []);
  const syncLockAllTracks = options.syncLockAllTracks ?? false;
  const targetTracks = new Set<number>(
    options.targetTrackIndices && options.targetTrackIndices.length > 0
      ? options.targetTrackIndices
      : [cutRange.trackIndex]
  );

  const removedClipIds: string[] = [];
  const shiftedClips: RippleShiftChange[] = [];
  const nextClips: T[] = [];
  const thresholdEps = 1e-6;

  for (const clip of clips) {
    if (cutRange.removeClipId !== undefined && clip.id === cutRange.removeClipId) {
      removedClipIds.push(clip.id);
      continue;
    }

    const trackAffected = syncLockAllTracks || targetTracks.has(clip.trackIndex);
    const isLocked =
      respectLockedTracks && (Boolean(clip.locked) || lockedTracks.has(clip.trackIndex));

    if (
      shiftAmountSec > 0 &&
      trackAffected &&
      !isLocked &&
      clip.startTime >= cutStartSec - thresholdEps
    ) {
      // Shift downstream clips left by shiftAmountSec, clamping at cutStartSec and minStartTime
      const rawNext = clip.startTime - shiftAmountSec;
      const clampedNext = roundTimeSec(Math.max(minStartTime, cutStartSec, rawNext));
      if (Math.abs(clampedNext - clip.startTime) > thresholdEps) {
        shiftedClips.push({
          clipId: clip.id,
          trackIndex: clip.trackIndex,
          previousStartTime: clip.startTime,
          nextStartTime: clampedNext,
          deltaSec: roundTimeSec(clampedNext - clip.startTime),
        });
        nextClips.push({
          ...clip,
          startTime: clampedNext,
        });
        continue;
      }
    }

    nextClips.push(clip);
  }

  return {
    clips: nextClips,
    shiftedClips,
    removedClipIds,
    shiftAmountSec: roundTimeSec(shiftAmountSec),
    cutStartSec: roundTimeSec(cutStartSec),
    cutEndSec,
  };
}
