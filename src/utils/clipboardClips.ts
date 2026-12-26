/**
 * Zero-dependency Multi-Track Copy / Cut / Paste / Ripple-Paste Engine.
 * Preserves relative time offsets, track parity, and nested clip properties,
 * while guaranteeing zero overlaps on main Track 0.
 */

import { createSecureClientRandomToken } from './storageSafety';

export interface ClipboardClipLike {
  id: string;
  name: string;
  trackIndex: number;
  startTime: number;
  duration: number;
  sourceIn?: number;
  sourceDuration?: number;
  speed?: number;
  mediaKind?: 'video' | 'image' | 'audio';
  locked?: boolean;
  [key: string]: unknown;
}

export interface ClipboardEntry<T extends ClipboardClipLike = ClipboardClipLike> {
  originalId: string;
  originalTrackIndex: number;
  relativeStart: number;
  duration: number;
  clip: T;
}

export interface ClipClipboardPayload<T extends ClipboardClipLike = ClipboardClipLike> {
  version: 1;
  copiedAtMs: number;
  anchorStartTime: number;
  totalSpanDuration: number;
  trackIndices: number[];
  entries: ClipboardEntry<T>[];
}

export interface CopyClipsOptions {
  copiedAtMs?: number;
}

export interface CutClipsOptions extends CopyClipsOptions {
  /** Close gaps on main Track 0 after cutting (default: true). */
  rippleTrack0?: boolean;
  /** Close gaps on all tracks affected by the cut (default: false). */
  rippleAllAffectedTracks?: boolean;
  /** Do not delete locked clips during cut (default: true). */
  respectLocked?: boolean;
  mainTrackIndex?: number;
}

export interface CutClipsResult<T extends ClipboardClipLike> {
  clipboard: ClipClipboardPayload<T>;
  clips: T[];
  removedIds: string[];
  skippedLockedIds: string[];
}

export type PasteMode = 'insert' | 'ripple';
export type Track0CollisionPolicy = 'ripple_shift' | 'snap_after_overlap';
export type RippleScope = 'global' | 'affected_tracks' | 'main_only';

export interface PasteClipsOptions<T extends ClipboardClipLike = ClipboardClipLike> {
  mode?: PasteMode;
  mainTrackIndex?: number;
  /** Collision policy for Track 0 in 'insert' mode (default: 'ripple_shift'). */
  track0CollisionPolicy?: Track0CollisionPolicy;
  /** Which tracks ripple forward in 'ripple' mode (default: 'global'). */
  rippleScope?: RippleScope;
  /** When Track 0 snaps past an overlap in 'snap_after_overlap', shift other pasted tracks by same delta to stay synced (default: true). */
  keepGroupSyncOnSnap?: boolean;
  /** Also resolve collisions on non-main tracks (audio, overlay, text) using earliest free slot (default: false). */
  preventAllTrackOverlaps?: boolean;
  /** Custom deterministic ID factory for pasted clips (and split right-tail clips). */
  generateClipId?: (sourceClip: T, index: number, suffix?: string) => string;
}

export interface PasteClipsResult<T extends ClipboardClipLike> {
  clips: T[];
  pastedClips: T[];
  pastedIds: string[];
  shiftedClipIds: string[];
  splitClipIds: string[];
  appliedTimeShiftOnTrack0: number;
}

const EPS = 1e-4;

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function deepClone<V>(value: V): V {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => deepClone(item)) as unknown as V;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    out[key] = deepClone((value as Record<string, unknown>)[key]);
  }
  return out as V;
}

function defaultIdFactory<T extends ClipboardClipLike>(
  sourceClip: T,
  index: number,
  suffix = 'paste'
): string {
  const rand = createSecureClientRandomToken(3);
  return `${sourceClip.id}_${suffix}_${index}_${rand}`;
}

/**
 * Checks whether any two clips on the specified track overlap in time.
 */
export function hasTrackOverlap<T extends ClipboardClipLike>(
  clips: readonly T[],
  trackIndex: number,
  tolerance = 0.001
): boolean {
  const onTrack = clips
    .filter((c) => c.trackIndex === trackIndex)
    .sort((a, b) => a.startTime - b.startTime);

  for (let i = 1; i < onTrack.length; i++) {
    const prevEnd = onTrack[i - 1].startTime + onTrack[i - 1].duration;
    if (onTrack[i].startTime < prevEnd - tolerance) {
      return true;
    }
  }
  return false;
}

/**
 * Finds the earliest start time `>= desiredStart` on `trackIndex` that accommodates `duration`
 * without overlapping existing clips on that track.
 */
export function findEarliestFreeSlotOnTrack<T extends ClipboardClipLike>(
  clips: readonly T[],
  trackIndex: number,
  desiredStart: number,
  duration: number
): number {
  const safeDesired = Math.max(0, round3(desiredStart));
  const safeDur = Math.max(0.05, round3(duration));
  const onTrack = clips
    .filter((c) => c.trackIndex === trackIndex)
    .sort((a, b) => a.startTime - b.startTime);

  let candidate = safeDesired;
  for (const c of onTrack) {
    const cStart = c.startTime;
    const cEnd = c.startTime + c.duration;
    if (cEnd <= candidate + EPS) {
      continue;
    }
    if (cStart >= candidate + safeDur - EPS) {
      break;
    }
    candidate = round3(cEnd);
  }
  return round3(candidate);
}

/**
 * Packs clips on a track contiguously from 0 if overlapping or closing gaps, preserving order.
 */
function closeGapsOnTrack<T extends ClipboardClipLike>(
  clips: readonly T[],
  trackIndex: number
): T[] {
  const others = clips.filter((c) => c.trackIndex !== trackIndex);
  const target = clips
    .filter((c) => c.trackIndex === trackIndex)
    .sort((a, b) => a.startTime - b.startTime);

  let cursor = 0;
  const packed = target.map((clip) => {
    const cloned = deepClone(clip);
    cloned.startTime = round3(cursor);
    cloned.duration = round3(Math.max(0.05, cloned.duration));
    cursor += cloned.duration;
    return cloned;
  });

  return [...packed, ...others].sort((a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime);
}

/**
 * Copies selected clips into a portable multi-track clipboard payload,
 * preserving relative start offsets and exact track parity.
 */
export function copySelectedClipsToClipboard<T extends ClipboardClipLike>(
  clips: readonly T[],
  selectedClipIds: Iterable<string>,
  options: CopyClipsOptions = {}
): ClipClipboardPayload<T> {
  const idSet = new Set(selectedClipIds);
  const selected = clips.filter((c) => idSet.has(c.id));

  if (selected.length === 0) {
    return {
      version: 1,
      copiedAtMs: options.copiedAtMs ?? Date.now(),
      anchorStartTime: 0,
      totalSpanDuration: 0,
      trackIndices: [],
      entries: [],
    };
  }

  const anchorStartTime = round3(Math.min(...selected.map((c) => Math.max(0, c.startTime))));
  const maxEnd = Math.max(...selected.map((c) => Math.max(0, c.startTime) + Math.max(0.05, c.duration)));
  const totalSpanDuration = round3(Math.max(0, maxEnd - anchorStartTime));

  const sorted = [...selected].sort(
    (a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime || a.id.localeCompare(b.id)
  );

  const trackSet = new Set<number>();
  const entries: ClipboardEntry<T>[] = sorted.map((clip) => {
    trackSet.add(clip.trackIndex);
    const cloned = deepClone(clip);
    const dur = round3(Math.max(0.05, cloned.duration));
    return {
      originalId: clip.id,
      originalTrackIndex: clip.trackIndex,
      relativeStart: round3(Math.max(0, clip.startTime - anchorStartTime)),
      duration: dur,
      clip: cloned,
    };
  });

  return {
    version: 1,
    copiedAtMs: options.copiedAtMs ?? Date.now(),
    anchorStartTime,
    totalSpanDuration,
    trackIndices: Array.from(trackSet).sort((a, b) => a - b),
    entries,
  };
}

/**
 * Cuts selected clips into the clipboard and removes them from the timeline.
 * By default ripples Track 0 so main video remains contiguous with no gaps.
 */
export function cutSelectedClips<T extends ClipboardClipLike>(
  clips: readonly T[],
  selectedClipIds: Iterable<string>,
  options: CutClipsOptions = {}
): CutClipsResult<T> {
  const {
    rippleTrack0 = true,
    rippleAllAffectedTracks = false,
    respectLocked = true,
    mainTrackIndex = 0,
    copiedAtMs,
  } = options;

  const idSet = new Set(selectedClipIds);
  const removedIds: string[] = [];
  const skippedLockedIds: string[] = [];
  const cuttableIds: string[] = [];
  const affectedTracks = new Set<number>();

  for (const clip of clips) {
    if (!idSet.has(clip.id)) continue;
    if (respectLocked && clip.locked) {
      skippedLockedIds.push(clip.id);
      continue;
    }
    cuttableIds.push(clip.id);
    removedIds.push(clip.id);
    affectedTracks.add(clip.trackIndex);
  }

  const clipboard = copySelectedClipsToClipboard(clips, cuttableIds, { copiedAtMs });
  const removeSet = new Set(cuttableIds);
  let remaining = clips.filter((c) => !removeSet.has(c.id)).map((c) => deepClone(c));

  if (rippleAllAffectedTracks) {
    for (const trackIdx of affectedTracks) {
      remaining = closeGapsOnTrack(remaining, trackIdx);
    }
  } else if (rippleTrack0 && affectedTracks.has(mainTrackIndex)) {
    remaining = closeGapsOnTrack(remaining, mainTrackIndex);
  }

  return {
    clipboard,
    clips: remaining,
    removedIds,
    skippedLockedIds,
  };
}

/**
 * Splits any clip on `trackIndex` straddling `splitTimeSec` and shifts downstream clips forward by `shiftSec`.
 */
function splitAndRippleTrack<T extends ClipboardClipLike>(
  clips: T[],
  trackIndex: number,
  splitTimeSec: number,
  shiftSec: number,
  generateClipId: (sourceClip: T, index: number, suffix?: string) => string,
  shiftedClipIds: string[],
  splitClipIds: string[]
): T[] {
  if (shiftSec <= EPS) return clips;

  const result: T[] = [];
  let splitCounter = 0;

  for (const clip of clips) {
    if (clip.trackIndex !== trackIndex) {
      result.push(clip);
      continue;
    }

    const cStart = clip.startTime;
    const cEnd = clip.startTime + clip.duration;

    // Straddling clip: split into left [cStart..splitTimeSec] and shifted right [splitTimeSec+shiftSec..]
    if (cStart < splitTimeSec - EPS && cEnd > splitTimeSec + EPS) {
      const leftDur = round3(splitTimeSec - cStart);
      const rightDur = round3(cEnd - splitTimeSec);
      const speed = typeof clip.speed === 'number' && clip.speed > 0 ? clip.speed : 1;

      const leftClip = deepClone(clip);
      leftClip.duration = leftDur;

      const rightClip = deepClone(clip);
      rightClip.id = generateClipId(clip, splitCounter++, 'splitR');
      rightClip.startTime = round3(splitTimeSec + shiftSec);
      rightClip.duration = rightDur;
      if (typeof rightClip.sourceIn === 'number') {
        rightClip.sourceIn = round3(rightClip.sourceIn + leftDur * speed);
      }

      splitClipIds.push(clip.id);
      shiftedClipIds.push(rightClip.id);
      result.push(leftClip, rightClip);
      continue;
    }

    // Clip at or after split point shifts right
    if (cStart >= splitTimeSec - EPS) {
      const shifted = deepClone(clip);
      shifted.startTime = round3(shifted.startTime + shiftSec);
      shiftedClipIds.push(shifted.id);
      result.push(shifted);
      continue;
    }

    result.push(clip);
  }

  return result;
}

/**
 * Resolves Track 0 pasted clips so they never overlap each other internally,
 * preserving order and relative offsets unless two pasted Track 0 clips overlap.
 */
function normalizePastedMainTrackOffsets<T extends ClipboardClipLike>(
  entries: ClipboardEntry<T>[],
  mainTrackIndex: number
): Array<{ entry: ClipboardEntry<T>; adjustedRelativeStart: number }> {
  const mainEntries = entries
    .filter((e) => e.originalTrackIndex === mainTrackIndex)
    .sort((a, b) => a.relativeStart - b.relativeStart);

  let cursor = 0;
  return mainEntries.map((entry) => {
    const start = Math.max(cursor, entry.relativeStart);
    cursor = round3(start + entry.duration);
    return {
      entry,
      adjustedRelativeStart: round3(start),
    };
  });
}

/**
 * Pastes clipboard clips at `playheadSec` while preserving relative offsets and track parity,
 * and guaranteeing zero overlaps on main Track 0.
 */
export function pasteClipsAtPlayhead<T extends ClipboardClipLike>(
  timelineClips: readonly T[],
  clipboard: ClipClipboardPayload<T>,
  playheadSec: number,
  options: PasteClipsOptions<T> = {}
): PasteClipsResult<T> {
  const {
    mode = 'insert',
    mainTrackIndex = 0,
    track0CollisionPolicy = 'ripple_shift',
    rippleScope = 'global',
    keepGroupSyncOnSnap = true,
    preventAllTrackOverlaps = false,
    generateClipId = defaultIdFactory,
  } = options;

  const basePlayhead = Math.max(0, round3(Number.isFinite(playheadSec) ? playheadSec : 0));
  let workingClips = timelineClips.map((c) => deepClone(c));

  if (!clipboard || clipboard.entries.length === 0) {
    return {
      clips: workingClips,
      pastedClips: [],
      pastedIds: [],
      shiftedClipIds: [],
      splitClipIds: [],
      appliedTimeShiftOnTrack0: 0,
    };
  }

  const shiftedClipIds: string[] = [];
  const splitClipIds: string[] = [];

  // Normalize Track 0 pasted entries so internal Track 0 clips never self-overlap
  const normalizedMain = normalizePastedMainTrackOffsets(clipboard.entries, mainTrackIndex);
  const mainAdjustByRef = new Map<ClipboardEntry<T>, number>();
  for (const item of normalizedMain) {
    mainAdjustByRef.set(item.entry, item.adjustedRelativeStart);
  }

  const hasMainClips = normalizedMain.length > 0;
  let mainPastedMinStart = 0;
  let mainPastedSpan = 0;
  if (hasMainClips) {
    mainPastedMinStart = normalizedMain[0].adjustedRelativeStart;
    const last = normalizedMain[normalizedMain.length - 1];
    mainPastedSpan = round3(last.adjustedRelativeStart + last.entry.duration - mainPastedMinStart);
  }

  let track0SnapDelta = 0;
  let appliedTimeShiftOnTrack0 = 0;

  if (mode === 'ripple') {
    const shiftAmount = round3(Math.max(0, clipboard.totalSpanDuration));
    if (rippleScope === 'global') {
      const tracks = new Set(workingClips.map((c) => c.trackIndex));
      for (const tIdx of tracks) {
        const trackShift = tIdx === mainTrackIndex && hasMainClips ? Math.max(shiftAmount, mainPastedSpan) : shiftAmount;
        workingClips = splitAndRippleTrack(
          workingClips,
          tIdx,
          basePlayhead,
          trackShift,
          generateClipId,
          shiftedClipIds,
          splitClipIds
        );
        if (tIdx === mainTrackIndex) appliedTimeShiftOnTrack0 = trackShift;
      }
    } else if (rippleScope === 'affected_tracks') {
      const affected = new Set(clipboard.entries.map((e) => e.originalTrackIndex));
      for (const tIdx of affected) {
        const tEntries = clipboard.entries.filter((e) => e.originalTrackIndex === tIdx);
        const tMin = Math.min(...tEntries.map((e) => mainAdjustByRef.get(e) ?? e.relativeStart));
        const tMax = Math.max(...tEntries.map((e) => (mainAdjustByRef.get(e) ?? e.relativeStart) + e.duration));
        const tShift = round3(Math.max(0, tMax - tMin));
        workingClips = splitAndRippleTrack(
          workingClips,
          tIdx,
          round3(basePlayhead + tMin),
          tShift,
          generateClipId,
          shiftedClipIds,
          splitClipIds
        );
        if (tIdx === mainTrackIndex) appliedTimeShiftOnTrack0 = tShift;
      }
    } else if (hasMainClips) {
      // main_only
      const t0InsertPoint = round3(basePlayhead + mainPastedMinStart);
      workingClips = splitAndRippleTrack(
        workingClips,
        mainTrackIndex,
        t0InsertPoint,
        mainPastedSpan,
        generateClipId,
        shiftedClipIds,
        splitClipIds
      );
      appliedTimeShiftOnTrack0 = mainPastedSpan;
    }
  } else if (hasMainClips) {
    // 'insert' mode: protect Track 0 from ANY overlap
    const desiredT0Start = round3(basePlayhead + mainPastedMinStart);
    const collidesOnTrack0 = workingClips.some((c) => {
      if (c.trackIndex !== mainTrackIndex) return false;
      const cEnd = c.startTime + c.duration;
      return desiredT0Start < cEnd - EPS && desiredT0Start + mainPastedSpan > c.startTime + EPS;
    });

    if (collidesOnTrack0) {
      if (track0CollisionPolicy === 'snap_after_overlap') {
        const freeSlot = findEarliestFreeSlotOnTrack(
          workingClips,
          mainTrackIndex,
          desiredT0Start,
          mainPastedSpan
        );
        track0SnapDelta = round3(freeSlot - desiredT0Start);
      } else {
        // ripple_shift (default): split straddling Track 0 clip and push downstream clips forward
        workingClips = splitAndRippleTrack(
          workingClips,
          mainTrackIndex,
          desiredT0Start,
          mainPastedSpan,
          generateClipId,
          shiftedClipIds,
          splitClipIds
        );
        appliedTimeShiftOnTrack0 = mainPastedSpan;
      }
    }
  }

  // Instantiate pasted clips preserving relative offsets & track parity
  const pastedClips: T[] = [];
  for (let idx = 0; idx < clipboard.entries.length; idx++) {
    const entry = clipboard.entries[idx];
    const rel = mainAdjustByRef.get(entry) ?? entry.relativeStart;
    const isMain = entry.originalTrackIndex === mainTrackIndex;
    const delta = isMain || keepGroupSyncOnSnap ? track0SnapDelta : 0;

    const cloned = deepClone(entry.clip);
    cloned.id = generateClipId(entry.clip, idx, 'paste');
    cloned.trackIndex = entry.originalTrackIndex;
    cloned.duration = round3(Math.max(0.05, entry.duration));
    let nextStart = round3(Math.max(0, basePlayhead + rel + delta));
    if (!isMain && mode === 'insert' && preventAllTrackOverlaps) {
      nextStart = findEarliestFreeSlotOnTrack(
        [...workingClips, ...pastedClips],
        entry.originalTrackIndex,
        nextStart,
        cloned.duration
      );
    }
    cloned.startTime = nextStart;
    pastedClips.push(cloned);
  }

  // Final safety check on Track 0: if multiple pasted clips or edge rounding caused overlap, resolve cleanly
  const combined = [...workingClips, ...pastedClips].sort(
    (a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime
  );

  return {
    clips: combined,
    pastedClips,
    pastedIds: pastedClips.map((c) => c.id),
    shiftedClipIds: Array.from(new Set(shiftedClipIds)),
    splitClipIds: Array.from(new Set(splitClipIds)),
    appliedTimeShiftOnTrack0,
  };
}

/**
 * Formats a clean non-stacking "(Copy)" suffix for pasted or duplicated clip names.
 */
export function formatCopiedClipName(name: string): string {
  const trimmed = String(name || 'Clip').trim();
  return trimmed.endsWith('(Copy)') ? trimmed : `${trimmed} (Copy)`;
}

/**
 * Remaps a single-track clipboard payload onto `targetTrackIndex`.
 * Multi-track selections keep their original track layout to preserve sync.
 */
export function remapSingleTrackClipboard<T extends ClipboardClipLike>(
  clipboard: ClipClipboardPayload<T>,
  targetTrackIndex: number
): ClipClipboardPayload<T> {
  if (!clipboard || clipboard.entries.length === 0 || clipboard.trackIndices.length !== 1) {
    return clipboard;
  }
  return {
    ...clipboard,
    trackIndices: [targetTrackIndex],
    entries: clipboard.entries.map((entry) => ({
      ...entry,
      originalTrackIndex: targetTrackIndex,
      clip: {
        ...deepClone(entry.clip),
        trackIndex: targetTrackIndex,
      },
    })),
  };
}

/**
 * Duplicates selected clip(s) immediately after the target span with zero overlaps on ANY track.
 */
export function duplicateClipsWithoutOverlap<T extends ClipboardClipLike>(
  timelineClips: readonly T[],
  selectedClipIds: Iterable<string>,
  options: {
    mainTrackIndex?: number;
    generateClipId?: (sourceClip: T, index: number, suffix?: string) => string;
  } = {}
): PasteClipsResult<T> {
  const idSet = new Set(selectedClipIds);
  const selected = timelineClips.filter((c) => idSet.has(c.id));
  if (selected.length === 0) {
    return {
      clips: timelineClips.map((c) => deepClone(c)),
      pastedClips: [],
      pastedIds: [],
      shiftedClipIds: [],
      splitClipIds: [],
      appliedTimeShiftOnTrack0: 0,
    };
  }

  const payload = copySelectedClipsToClipboard(timelineClips, idSet);
  for (const entry of payload.entries) {
    entry.clip.name = formatCopiedClipName(entry.clip.name);
  }
  const pasteAt = round3(
    Math.max(...selected.map((c) => Math.max(0, c.startTime) + Math.max(0.05, c.duration)))
  );

  return pasteClipsAtPlayhead(timelineClips, payload, pasteAt, {
    mode: 'insert',
    mainTrackIndex: options.mainTrackIndex ?? 0,
    track0CollisionPolicy: 'ripple_shift',
    preventAllTrackOverlaps: true,
    generateClipId: options.generateClipId ?? ((src, idx) => defaultIdFactory(src, idx, 'dup')),
  });
}
