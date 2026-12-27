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

    onSeekSettled(settledCurrentTimeSec: number, nowMs?: number): ScrubSeekDecision {
      const queued = pendingTarget;
      pendingTarget = null;
      if (
        queued !== null &&
        Math.abs((Number.isFinite(settledCurrentTimeSec) ? settledCurrentTimeSec : 0) - queued) >
          epsilonSec
      ) {
        lastSeekIssuedAtMs =
          typeof nowMs === 'number' && Number.isFinite(nowMs)
            ? nowMs
            : typeof performance !== 'undefined'
            ? performance.now()
            : Date.now();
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

export type ViewportZoomPreset = 'fit' | '50' | '100' | '200' | '400';

export interface ViewportTransformState {
  viewScale: number;
  viewOffsetX: number;
  viewOffsetY: number;
  preset: ViewportZoomPreset | 'custom';
}

export const DEFAULT_VIEWPORT_TRANSFORM: ViewportTransformState = {
  viewScale: 1,
  viewOffsetX: 0,
  viewOffsetY: 0,
  preset: 'fit',
};

export function clampViewportScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Number(Math.max(0.25, Math.min(4, scale)).toFixed(4));
}

export function clampViewportPanOffset(
  offsetX: number,
  offsetY: number,
  frameWidthPx: number,
  frameHeightPx: number,
  stageWidthPx: number,
  stageHeightPx: number,
  viewScale: number
): { viewOffsetX: number; viewOffsetY: number } {
  const safeFrameW = Number.isFinite(frameWidthPx) && frameWidthPx > 0 ? frameWidthPx : 1;
  const safeFrameH = Number.isFinite(frameHeightPx) && frameHeightPx > 0 ? frameHeightPx : 1;
  const safeStageW = Number.isFinite(stageWidthPx) && stageWidthPx > 0 ? stageWidthPx : 1;
  const safeStageH = Number.isFinite(stageHeightPx) && stageHeightPx > 0 ? stageHeightPx : 1;
  const safeScale = Number.isFinite(viewScale) && viewScale > 0 ? viewScale : 1;
  const scaledW = Math.max(1, safeFrameW * safeScale);
  const scaledH = Math.max(1, safeFrameH * safeScale);
  const maxX = Math.max(80, scaledW * 0.5 + safeStageW * 0.35);
  const maxY = Math.max(60, scaledH * 0.5 + safeStageH * 0.35);
  return {
    viewOffsetX: Number(Math.max(-maxX, Math.min(maxX, Number.isFinite(offsetX) ? offsetX : 0)).toFixed(2)),
    viewOffsetY: Number(Math.max(-maxY, Math.min(maxY, Number.isFinite(offsetY) ? offsetY : 0)).toFixed(2)),
  };
}

export function setViewportZoomPreset(preset: ViewportZoomPreset): ViewportTransformState {
  if (preset === 'fit') {
    return { viewScale: 1, viewOffsetX: 0, viewOffsetY: 0, preset: 'fit' };
  }
  const numericMap: Record<Exclude<ViewportZoomPreset, 'fit'>, number> = {
    '50': 0.5,
    '100': 1,
    '200': 2,
    '400': 4,
  };
  return {
    viewScale: numericMap[preset],
    viewOffsetX: 0,
    viewOffsetY: 0,
    preset,
  };
}

/**
 * Computes new viewport pan offset & zoom scale while keeping the cursor point
 * visually stationary inside the preview viewport.
 */
export function zoomViewportAroundCursor(opts: {
  current: ViewportTransformState;
  nextScale: number;
  cursorOffsetFromCenterX: number;
  cursorOffsetFromCenterY: number;
  frameWidthPx: number;
  frameHeightPx: number;
  stageWidthPx: number;
  stageHeightPx: number;
}): ViewportTransformState {
  const oldScale = clampViewportScale(opts.current.viewScale);
  const clampedNewScale = clampViewportScale(opts.nextScale);
  if (Math.abs(clampedNewScale - oldScale) < 1e-4) {
    return opts.current;
  }
  const ratio = clampedNewScale / oldScale;
  const rawOffsetX = opts.cursorOffsetFromCenterX - (opts.cursorOffsetFromCenterX - opts.current.viewOffsetX) * ratio;
  const rawOffsetY = opts.cursorOffsetFromCenterY - (opts.cursorOffsetFromCenterY - opts.current.viewOffsetY) * ratio;
  const clamped = clampViewportPanOffset(
    rawOffsetX,
    rawOffsetY,
    opts.frameWidthPx,
    opts.frameHeightPx,
    opts.stageWidthPx,
    opts.stageHeightPx,
    clampedNewScale
  );
  const matchedPreset: ViewportZoomPreset | 'custom' =
    Math.abs(clampedNewScale - 0.5) < 0.01
      ? '50'
      : Math.abs(clampedNewScale - 1) < 0.01 && Math.abs(clamped.viewOffsetX) < 1 && Math.abs(clamped.viewOffsetY) < 1
      ? '100'
      : Math.abs(clampedNewScale - 2) < 0.01
      ? '200'
      : Math.abs(clampedNewScale - 4) < 0.01
      ? '400'
      : 'custom';
  return {
    viewScale: clampedNewScale,
    viewOffsetX: clamped.viewOffsetX,
    viewOffsetY: clamped.viewOffsetY,
    preset: matchedPreset,
  };
}

export interface TightLayerBoundingBox {
  /** Normalized `[0..1]` center X relative to the composition frame */
  centerXFrac: number;
  /** Normalized `[0..1]` center Y relative to the composition frame */
  centerYFrac: number;
  /** Normalized `[0..1]` width relative to composition frame width (after scale & crop) */
  widthFrac: number;
  /** Normalized `[0..1]` height relative to composition frame height (after scale & crop) */
  heightFrac: number;
  /** Uncropped transformed center X normalized `[0..1]` for interactive full-layer crop grid */
  uncroppedCenterXFrac: number;
  /** Uncropped transformed center Y normalized `[0..1]` */
  uncroppedCenterYFrac: number;
  /** Uncropped transformed width normalized `[0..1]` */
  uncroppedWidthFrac: number;
  /** Uncropped transformed height normalized `[0..1]` */
  uncroppedHeightFrac: number;
  rotationDeg: number;
}

/**
 * Computes exact composition-relative bounding box for a video/image layer so the selection
 * border wraps strictly around visible content (e.g. a 9:16 portrait clip inside a 16:9 canvas)
 * rather than stretching across letterbox black bars.
 */
export function computeTightLayerBoundingBox(opts: {
  canvasWidth: number;
  canvasHeight: number;
  mediaWidth: number;
  mediaHeight: number;
  posX?: number;
  posY?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  uniformScale?: boolean;
  rotation?: number;
  cropRotateDeg?: number;
  flipH?: boolean;
  flipV?: boolean;
  cropLeft?: number;
  cropTop?: number;
  cropRight?: number;
  cropBottom?: number;
  stabilizeScaleMult?: number;
  /** Optional base frame multiplier for Picture-in-Picture / overlay layers (default 1.0) */
  overlayMaxSizeMult?: number;
}): TightLayerBoundingBox {
  const cW = Math.max(1, opts.canvasWidth);
  const cH = Math.max(1, opts.canvasHeight);
  const mW = Math.max(1, opts.mediaWidth);
  const mH = Math.max(1, opts.mediaHeight);

  const dstRatio = cW / cH;
  const srcRatio = mW / mH;
  const sizeMult = Math.max(0.05, opts.overlayMaxSizeMult ?? 1);

  let containWFrac: number;
  let containHFrac: number;
  if (srcRatio > dstRatio) {
    containWFrac = sizeMult;
    containHFrac = sizeMult * (dstRatio / srcRatio);
  } else {
    containHFrac = sizeMult;
    containWFrac = sizeMult * (srcRatio / dstRatio);
  }

  const uniform = opts.scale ?? 100;
  const stab = opts.stabilizeScaleMult ?? 1;
  const sx = (((opts.uniformScale === false ? opts.scaleX ?? uniform : uniform) / 100) * stab);
  const sy = (((opts.uniformScale === false ? opts.scaleY ?? uniform : uniform) / 100) * stab);

  const cLeft = Math.max(0, Math.min(85, opts.cropLeft ?? 0));
  const cTop = Math.max(0, Math.min(85, opts.cropTop ?? 0));
  const cRight = Math.max(0, Math.min(85, opts.cropRight ?? 0));
  const cBottom = Math.max(0, Math.min(85, opts.cropBottom ?? 0));

  const visWFrac = Math.max(0.05, (100 - cLeft - cRight) / 100);
  const visHFrac = Math.max(0.05, (100 - cTop - cBottom) / 100);

  const uncroppedWFrac = Math.max(0.02, containWFrac * sx);
  const uncroppedHFrac = Math.max(0.02, containHFrac * sy);

  const pivotXFrac = 0.5 + (opts.posX ?? 0) / 1920;
  const pivotYFrac = 0.5 + (opts.posY ?? 0) / 1080;
  const rotDeg = (opts.rotation ?? 0) + (opts.cropRotateDeg ?? 0);

  // Cropped center offset in local layer pixel units (relative to composition size [cW, cH])
  const localCenterFracX = ((cLeft - cRight) / 200) * containWFrac * sx * (opts.flipH ? -1 : 1);
  const localCenterFracY = ((cTop - cBottom) / 200) * containHFrac * sy * (opts.flipV ? -1 : 1);

  let rotOffsetXFrac = localCenterFracX;
  let rotOffsetYFrac = localCenterFracY;
  if (Math.abs(rotDeg) > 1e-4 && (Math.abs(localCenterFracX) > 1e-6 || Math.abs(localCenterFracY) > 1e-6)) {
    const rad = (rotDeg * Math.PI) / 180;
    const dxPx = localCenterFracX * cW;
    const dyPx = localCenterFracY * cH;
    const rxPx = dxPx * Math.cos(rad) - dyPx * Math.sin(rad);
    const ryPx = dxPx * Math.sin(rad) + dyPx * Math.cos(rad);
    rotOffsetXFrac = rxPx / cW;
    rotOffsetYFrac = ryPx / cH;
  }

  return {
    centerXFrac: Number((pivotXFrac + rotOffsetXFrac).toFixed(5)),
    centerYFrac: Number((pivotYFrac + rotOffsetYFrac).toFixed(5)),
    widthFrac: Number(Math.max(0.02, uncroppedWFrac * visWFrac).toFixed(5)),
    heightFrac: Number(Math.max(0.02, uncroppedHFrac * visHFrac).toFixed(5)),
    uncroppedCenterXFrac: Number(pivotXFrac.toFixed(5)),
    uncroppedCenterYFrac: Number(pivotYFrac.toFixed(5)),
    uncroppedWidthFrac: Number(uncroppedWFrac.toFixed(5)),
    uncroppedHeightFrac: Number(uncroppedHFrac.toFixed(5)),
    rotationDeg: Number(rotDeg.toFixed(2)),
  };
}

export type InteractiveCropAspectPreset = 'free' | '16:9' | '9:16' | '1:1' | '4:3' | '3:4';
export type InteractiveCropDragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

export interface InteractiveCropRect {
  cropLeft: number;
  cropTop: number;
  cropRight: number;
  cropBottom: number;
}

const CROP_RATIO_MAP: Record<Exclude<InteractiveCropAspectPreset, 'free'>, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
};

/**
 * Updates non-destructive percentage crop values (`cropLeft`, `cropTop`, `cropRight`, `cropBottom`)
 * when dragging inside the crop box or pulling any of its 8 handles, honoring optional ratio locks.
 */
export function applyInteractiveCropDrag(opts: {
  startCrop: InteractiveCropRect;
  handle: InteractiveCropDragHandle;
  deltaFracX: number;
  deltaFracY: number;
  aspectPreset: InteractiveCropAspectPreset;
  layerWidthPx: number;
  layerHeightPx: number;
  minPercentSize?: number;
}): InteractiveCropRect {
  const minPct = Math.max(8, Math.min(30, opts.minPercentSize ?? 12));
  const dxPct = opts.deltaFracX * 100;
  const dyPct = opts.deltaFracY * 100;

  let l = Math.max(0, Math.min(85, opts.startCrop.cropLeft));
  let t = Math.max(0, Math.min(85, opts.startCrop.cropTop));
  let r = Math.max(0, Math.min(85, opts.startCrop.cropRight));
  let b = Math.max(0, Math.min(85, opts.startCrop.cropBottom));

  if (opts.handle === 'move') {
    const shiftX = Math.max(-l, Math.min(r, dxPct));
    const shiftY = Math.max(-t, Math.min(b, dyPct));
    l = l + shiftX;
    r = r - shiftX;
    t = t + shiftY;
    b = b - shiftY;
  } else {
    const hasW = opts.handle.includes('w');
    const hasE = opts.handle.includes('e');
    const hasN = opts.handle.includes('n');
    const hasS = opts.handle.includes('s');

    if (hasW) {
      l = Math.max(0, Math.min(100 - r - minPct, l + dxPct));
    }
    if (hasE) {
      r = Math.max(0, Math.min(100 - l - minPct, r - dxPct));
    }
    if (hasN) {
      t = Math.max(0, Math.min(100 - b - minPct, t + dyPct));
    }
    if (hasS) {
      b = Math.max(0, Math.min(100 - t - minPct, b - dyPct));
    }

    if (opts.aspectPreset !== 'free') {
      const targetRatio = CROP_RATIO_MAP[opts.aspectPreset];
      const layerW = Math.max(1, opts.layerWidthPx);
      const layerH = Math.max(1, opts.layerHeightPx);
      let visW = Math.max(minPct, 100 - l - r);
      let visH = Math.max(minPct, 100 - t - b);

      // Desired relation: ((visW/100)*layerW) / ((visH/100)*layerH) === targetRatio
      if (hasN || hasS) {
        if (!hasW && !hasE) {
          // Pure vertical edge drag -> adjust width symmetrically
          const desiredVisW = Math.max(minPct, Math.min(100, (visH * targetRatio * layerH) / layerW));
          const maxVisH = (100 * layerW) / (targetRatio * layerH);
          if (visH > maxVisH) {
            visH = maxVisH;
            if (hasN) t = Math.max(0, 100 - b - visH);
            else b = Math.max(0, 100 - t - visH);
          }
          const finalVisW = Math.max(minPct, Math.min(100, (visH * targetRatio * layerH) / layerW));
          const cx = (l + (100 - r)) / 2;
          let nl = cx - finalVisW / 2;
          let nr = 100 - (cx + finalVisW / 2);
          if (nl < 0) {
            nr += nl;
            nl = 0;
          }
          if (nr < 0) {
            nl += nr;
            nr = 0;
          }
          l = Math.max(0, nl);
          r = Math.max(0, nr);
        } else {
          // Corner drag -> adjust height or width keeping opposite anchor stationary
          const desiredVisH = Math.max(minPct, Math.min(100, (visW * layerW) / (targetRatio * layerH)));
          const maxHAvail = hasN ? 100 - b : 100 - t;
          if (desiredVisH <= maxHAvail) {
            if (hasN) t = 100 - b - desiredVisH;
            else b = 100 - t - desiredVisH;
          } else {
            const clampedH = maxHAvail;
            const cappedW = Math.max(minPct, Math.min(100, (clampedH * targetRatio * layerH) / layerW));
            if (hasN) t = 0;
            else b = 0;
            if (hasW) l = Math.max(0, 100 - r - cappedW);
            else r = Math.max(0, 100 - l - cappedW);
          }
        }
      } else if (hasW || hasE) {
        // Pure horizontal edge drag -> adjust height symmetrically
        const maxVisW = (100 * targetRatio * layerH) / layerW;
        if (visW > maxVisW) {
          visW = maxVisW;
          if (hasW) l = Math.max(0, 100 - r - visW);
          else r = Math.max(0, 100 - l - visW);
        }
        const finalVisH = Math.max(minPct, Math.min(100, (visW * layerW) / (targetRatio * layerH)));
        const cy = (t + (100 - b)) / 2;
        let nt = cy - finalVisH / 2;
        let nb = 100 - (cy + finalVisH / 2);
        if (nt < 0) {
          nb += nt;
          nt = 0;
        }
        if (nb < 0) {
          nt += nb;
          nb = 0;
        }
        t = Math.max(0, nt);
        b = Math.max(0, nb);
      }
    }
  }

  return {
    cropLeft: Number(Math.max(0, Math.min(85, l)).toFixed(1)),
    cropTop: Number(Math.max(0, Math.min(85, t)).toFixed(1)),
    cropRight: Number(Math.max(0, Math.min(85, r)).toFixed(1)),
    cropBottom: Number(Math.max(0, Math.min(85, b)).toFixed(1)),
  };
}

export function applyInteractiveCropPreset(
  preset: InteractiveCropAspectPreset,
  layerWidthPx: number,
  layerHeightPx: number
): InteractiveCropRect {
  if (preset === 'free') {
    return { cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0 };
  }
  const targetRatio = CROP_RATIO_MAP[preset];
  const srcRatio = Math.max(1, layerWidthPx) / Math.max(1, layerHeightPx);
  if (Math.abs(srcRatio - targetRatio) < 0.01) {
    return { cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0 };
  }
  if (srcRatio > targetRatio) {
    // Source is wider -> crop left/right evenly
    const keepW = targetRatio / srcRatio;
    const padLR = Number(Math.max(0, Math.min(42, ((1 - keepW) / 2) * 100)).toFixed(1));
    return { cropLeft: padLR, cropTop: 0, cropRight: padLR, cropBottom: 0 };
  }
  // Source is taller -> crop top/bottom evenly
  const keepH = srcRatio / targetRatio;
  const padTB = Number(Math.max(0, Math.min(42, ((1 - keepH) / 2) * 100)).toFixed(1));
  return { cropLeft: 0, cropTop: padTB, cropRight: 0, cropBottom: padTB };
}

export interface ViewportScrollbarAxisMetrics {
  visible: boolean;
  thumbRatio: number;
  thumbStartRatio: number;
  maxOffsetPx: number;
}

export interface ViewportScrollbarMetrics {
  horizontal: ViewportScrollbarAxisMetrics;
  vertical: ViewportScrollbarAxisMetrics;
}

export function computeViewportScrollbarMetrics(opts: {
  frameWidthPx: number;
  frameHeightPx: number;
  stageWidthPx: number;
  stageHeightPx: number;
  viewScale: number;
  viewOffsetX: number;
  viewOffsetY: number;
}): ViewportScrollbarMetrics {
  const safeFrameW = Number.isFinite(opts.frameWidthPx) && opts.frameWidthPx > 0 ? opts.frameWidthPx : 1;
  const safeFrameH = Number.isFinite(opts.frameHeightPx) && opts.frameHeightPx > 0 ? opts.frameHeightPx : 1;
  const safeScale = Number.isFinite(opts.viewScale) && opts.viewScale > 0 ? opts.viewScale : 1;
  const scaledW = Math.max(1, safeFrameW * safeScale);
  const scaledH = Math.max(1, safeFrameH * safeScale);
  const safeStageW = Math.max(1, Number.isFinite(opts.stageWidthPx) ? opts.stageWidthPx : 1);
  const safeStageH = Math.max(1, Number.isFinite(opts.stageHeightPx) ? opts.stageHeightPx : 1);

  const computeAxis = (scaledSize: number, stageSize: number, currentOffset: number): ViewportScrollbarAxisMetrics => {
    const safeOffset = Number.isFinite(currentOffset) ? currentOffset : 0;
    const isZoomedOrOverflowing = safeScale > 1.02 || scaledSize > stageSize * 0.96 || Math.abs(safeOffset) > 2;
    const maxOffsetPx = Math.max(80, scaledSize * 0.5 + stageSize * 0.35);
    if (!isZoomedOrOverflowing) {
      return { visible: false, thumbRatio: 1, thumbStartRatio: 0, maxOffsetPx };
    }
    const totalScrollSpan = scaledSize + maxOffsetPx;
    const thumbRatio = Number(Math.max(0.14, Math.min(0.85, stageSize / Math.max(stageSize + 40, totalScrollSpan))).toFixed(4));
    const maxStart = Math.max(0.01, 1 - thumbRatio);
    // Moving thumb right (progress -> 1) shifts viewOffset negatively to reveal the right side of the zoomed canvas
    const normalizedProgress = Math.max(0, Math.min(1, (-safeOffset + maxOffsetPx) / (2 * maxOffsetPx)));
    const thumbStartRatio = Number((normalizedProgress * maxStart).toFixed(4));
    return {
      visible: true,
      thumbRatio,
      thumbStartRatio,
      maxOffsetPx: Number(maxOffsetPx.toFixed(2)),
    };
  };

  return {
    horizontal: computeAxis(scaledW, safeStageW, opts.viewOffsetX),
    vertical: computeAxis(scaledH, safeStageH, opts.viewOffsetY),
  };
}

export function scrollbarThumbDeltaToOffset(opts: {
  startOffsetPx: number;
  deltaTrackPx: number;
  trackLengthPx: number;
  thumbRatio: number;
  maxOffsetPx: number;
}): number {
  const scrollableTrackPx = Math.max(12, opts.trackLengthPx * (1 - opts.thumbRatio));
  const deltaRatio = opts.deltaTrackPx / scrollableTrackPx;
  const nextOffset = opts.startOffsetPx - deltaRatio * (2 * opts.maxOffsetPx);
  return Number(Math.max(-opts.maxOffsetPx, Math.min(opts.maxOffsetPx, nextOffset)).toFixed(2));
}
