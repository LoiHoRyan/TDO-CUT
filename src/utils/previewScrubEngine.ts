export type PreviewMode = 'TIMELINE' | 'SOURCE';

export interface SourcePreviewMedia {
  id: string;
  name: string;
  type: 'video' | 'image' | 'audio';
  mediaUrl?: string;
  thumbnailUrl?: string;
  gradient?: string;
  duration?: number;
  mediaWidth?: number;
  mediaHeight?: number;
  triggerNonce: number;
}

export interface SourcePreviewSessionState {
  mode: PreviewMode;
  media: SourcePreviewMedia | null;
}

export function enterSourcePreviewSession(
  item: Omit<SourcePreviewMedia, 'triggerNonce'>,
  triggerNonce: number = Date.now()
): SourcePreviewSessionState {
  return {
    mode: 'SOURCE',
    media: {
      ...item,
      triggerNonce,
    },
  };
}

export function exitSourcePreviewSession(): SourcePreviewSessionState {
  return {
    mode: 'TIMELINE',
    media: null,
  };
}

/**
 * Clamps a requested media seek time safely inside `[0.001, maxSeekable]` so scrubbing
 * near or right onto the end of a clip (`duration`) never stalls past the last decodable frame.
 */
export function computeSafeVideoSeekTarget(
  requestedTimeSec: number,
  mediaDurationSec?: number,
  endGuardSec: number = 0.01
): number {
  const cleanRequested = Number.isFinite(requestedTimeSec) ? Math.max(0.001, requestedTimeSec) : 0.001;
  if (
    typeof mediaDurationSec === 'number' &&
    Number.isFinite(mediaDurationSec) &&
    mediaDurationSec > 0.02
  ) {
    const safeGuard = Math.max(0.005, Math.min(0.05, endGuardSec));
    const maxSeek = Math.max(0.001, mediaDurationSec - safeGuard);
    return Number(Math.min(cleanRequested, maxSeek).toFixed(4));
  }
  return Number(cleanRequested.toFixed(4));
}

export interface ScrubSeekDecision {
  shouldSeekNow: boolean;
  seekTargetSec: number | null;
  pendingTargetSec: number | null;
}

export interface ScrubSeekController {
  requestSeek: (
    targetSec: number,
    isElementSeeking: boolean,
    nowMs: number,
    currentTimeSec?: number
  ) => ScrubSeekDecision;
  onSeekSettled: (settledCurrentTimeSec: number) => ScrubSeekDecision;
  getPendingTarget: () => number | null;
  clear: () => void;
}

/**
 * Coalesces rapid scrub requests so intermediate un-decoded timestamps are discarded
 * and only the latest playhead position is sent to `<video>.currentTime`.
 */
export function createScrubSeekController(
  watchdogMs: number = 140,
  epsilonSec: number = 0.02
): ScrubSeekController {
  let pendingTarget: number | null = null;
  let lastSeekIssuedAtMs = 0;

  return {
    requestSeek(
      targetSec: number,
      isElementSeeking: boolean,
      nowMs: number,
      currentTimeSec?: number
    ): ScrubSeekDecision {
      if (!Number.isFinite(targetSec) || targetSec < 0) {
        return { shouldSeekNow: false, seekTargetSec: null, pendingTargetSec: pendingTarget };
      }
      if (
        typeof currentTimeSec === 'number' &&
        Number.isFinite(currentTimeSec) &&
        Math.abs(currentTimeSec - targetSec) <= epsilonSec &&
        !isElementSeeking
      ) {
        pendingTarget = null;
        return { shouldSeekNow: false, seekTargetSec: null, pendingTargetSec: null };
      }

      const elapsedSinceLastSeek = nowMs - lastSeekIssuedAtMs;
      if (!isElementSeeking || elapsedSinceLastSeek >= watchdogMs) {
        pendingTarget = null;
        lastSeekIssuedAtMs = nowMs;
        return {
          shouldSeekNow: true,
          seekTargetSec: targetSec,
          pendingTargetSec: null,
        };
      }

      // Decoder is busy: overwrite stale queued target with newest cursor position
      pendingTarget = targetSec;
      return {
        shouldSeekNow: false,
        seekTargetSec: null,
        pendingTargetSec: pendingTarget,
      };
    },

    onSeekSettled(settledCurrentTimeSec: number): ScrubSeekDecision {
      const queued = pendingTarget;
      pendingTarget = null;
      if (
        queued !== null &&
        Math.abs((Number.isFinite(settledCurrentTimeSec) ? settledCurrentTimeSec : 0) - queued) >
          epsilonSec
      ) {
        lastSeekIssuedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        return {
          shouldSeekNow: true,
          seekTargetSec: queued,
          pendingTargetSec: null,
        };
      }
      return {
        shouldSeekNow: false,
        seekTargetSec: null,
        pendingTargetSec: null,
      };
    },

    getPendingTarget: () => pendingTarget,

    clear: () => {
      pendingTarget = null;
      lastSeekIssuedAtMs = 0;
    },
  };
}

export type DrawableCandidateKind = 'live_video' | 'cached_frame' | 'metadata_video' | 'fallback_thumb' | 'none';

/**
 * Resolves the highest-priority visual source for Preview Canvas so video scrubbing
 * holds the latest decoded frame instead of flashing back to a static `00:00` thumbnail
 * whenever `readyState` dips temporarily during an active seek.
 */
export function selectVideoDrawableCandidate(opts: {
  isImageClip: boolean;
  hasReadyLiveVideo: boolean;
  hasCachedFrame: boolean;
  hasMetadataVideo: boolean;
  hasFallbackThumb: boolean;
}): DrawableCandidateKind {
  if (opts.isImageClip) {
    return opts.hasFallbackThumb ? 'fallback_thumb' : 'none';
  }
  if (opts.hasReadyLiveVideo) return 'live_video';
  if (opts.hasCachedFrame) return 'cached_frame';
  if (opts.hasMetadataVideo) return 'metadata_video';
  if (opts.hasFallbackThumb) return 'fallback_thumb';
  return 'none';
}

/**
 * Resolves selected items strictly in the user's click order (`1 -> 2 -> 3...`),
 * rather than re-sorting by source grid position.
 */
export function orderItemsBySelectionSequence<T extends { id: string }>(
  orderedIds: string[],
  items: T[]
): T[] {
  if (!orderedIds.length || !items.length) return [];
  const byId = new Map<string, T>();
  for (const item of items) {
    byId.set(item.id, item);
  }
  const seen = new Set<string>();
  const ordered: T[] = [];
  for (const id of orderedIds) {
    if (seen.has(id)) continue;
    const match = byId.get(id);
    if (match) {
      seen.add(id);
      ordered.push(match);
    }
  }
  return ordered;
}
