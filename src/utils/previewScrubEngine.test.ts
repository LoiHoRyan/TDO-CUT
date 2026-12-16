import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSafeVideoSeekTarget,
  createScrubSeekController,
  enterSourcePreviewSession,
  exitSourcePreviewSession,
  selectVideoDrawableCandidate,
  orderItemsBySelectionSequence,
  DEFAULT_VIEWPORT_TRANSFORM,
  setViewportZoomPreset,
  zoomViewportAroundCursor,
  computeTightLayerBoundingBox,
  applyInteractiveCropDrag,
  applyInteractiveCropPreset,
  computeViewportScrollbarMetrics,
  scrollbarThumbDeltaToOffset,
} from './previewScrubEngine';

test('computeSafeVideoSeekTarget clamps near end-of-video to avoid EOF decoder stall', () => {
  assert.equal(computeSafeVideoSeekTarget(-2, 15.5), 0.001);
  assert.equal(computeSafeVideoSeekTarget(0, 15.5), 0.001);
  assert.equal(computeSafeVideoSeekTarget(7.25, 15.5), 7.25);
  // Dragging to exact duration (or past it) clamps cleanly to duration - 0.01
  assert.equal(computeSafeVideoSeekTarget(15.5, 15.5, 0.01), 15.49);
  assert.equal(computeSafeVideoSeekTarget(18.0, 15.5, 0.01), 15.49);
});

test('createScrubSeekController drops stale queued timestamps and flushes only the latest on seeked', () => {
  const ctrl = createScrubSeekController(140, 0.02);

  // First scrub starts immediately
  const first = ctrl.requestSeek(1.2, false, 1000, 0);
  assert.equal(first.shouldSeekNow, true);
  assert.equal(first.seekTargetSec, 1.2);

  // Rapid mousemove events while video is still seeking discard older timestamps
  const queuedA = ctrl.requestSeek(3.5, true, 1016, 0);
  assert.equal(queuedA.shouldSeekNow, false);
  const queuedB = ctrl.requestSeek(8.9, true, 1032, 0);
  assert.equal(queuedB.shouldSeekNow, false);
  assert.equal(ctrl.getPendingTarget(), 8.9);

  // When hardware seek finishes at 1.2s, controller immediately jumps straight to latest 8.9s
  const flushed = ctrl.onSeekSettled(1.2);
  assert.equal(flushed.shouldSeekNow, true);
  assert.equal(flushed.seekTargetSec, 8.9);
  assert.equal(ctrl.getPendingTarget(), null);

  // Watchdog breaks deadlock if browser drops seeked callback for >= 140ms
  const stuckRecovered = ctrl.requestSeek(12.4, true, 1200, 8.9);
  assert.equal(stuckRecovered.shouldSeekNow, true);
  assert.equal(stuckRecovered.seekTargetSec, 12.4);
});

test('selectVideoDrawableCandidate avoids static thumbnail flash while video seeks', () => {
  // While seeking, readyState drops below 2 -> prefer cached_frame over static 00:00 fallback_thumb
  assert.equal(
    selectVideoDrawableCandidate({
      isImageClip: false,
      hasReadyLiveVideo: false,
      hasCachedFrame: true,
      hasMetadataVideo: true,
      hasFallbackThumb: true,
    }),
    'cached_frame'
  );
  // Even without cached canvas yet, prefer video element with videoWidth > 0 over static thumb
  assert.equal(
    selectVideoDrawableCandidate({
      isImageClip: false,
      hasReadyLiveVideo: false,
      hasCachedFrame: false,
      hasMetadataVideo: true,
      hasFallbackThumb: true,
    }),
    'metadata_video'
  );
  // Live decoded video wins over everything
  assert.equal(
    selectVideoDrawableCandidate({
      isImageClip: false,
      hasReadyLiveVideo: true,
      hasCachedFrame: true,
      hasMetadataVideo: true,
      hasFallbackThumb: true,
    }),
    'live_video'
  );
  // Image clips always draw fallback_thumb (the image itself)
  assert.equal(
    selectVideoDrawableCandidate({
      isImageClip: true,
      hasReadyLiveVideo: false,
      hasCachedFrame: true,
      hasMetadataVideo: false,
      hasFallbackThumb: true,
    }),
    'fallback_thumb'
  );
});

test('enterSourcePreviewSession and exitSourcePreviewSession handle replay nonce and clean return to TIMELINE', () => {
  const firstClick = enterSourcePreviewSession(
    { id: 'm1', name: 'clip.mp4', type: 'video', mediaUrl: 'blob:1', duration: 12 },
    1001
  );
  assert.equal(firstClick.mode, 'SOURCE');
  assert.equal(firstClick.media?.triggerNonce, 1001);

  const exited = exitSourcePreviewSession();
  assert.equal(exited.mode, 'TIMELINE');
  assert.equal(exited.media, null);

  // Re-clicking same item yields fresh triggerNonce so player resets currentTime = 0 & autoplays
  const replayClick = enterSourcePreviewSession(
    { id: 'm1', name: 'clip.mp4', type: 'video', mediaUrl: 'blob:1', duration: 12 },
    2050
  );
  assert.equal(replayClick.mode, 'SOURCE');
  assert.equal(replayClick.media?.triggerNonce, 2050);
});

test('orderItemsBySelectionSequence preserves 1->2->3 click order across grid items', () => {
  const grid = [
    { id: 'v1', name: 'Clip 1' },
    { id: 'v2', name: 'Clip 2' },
    { id: 'v3', name: 'Clip 3' },
  ];
  const ordered = orderItemsBySelectionSequence(['v3', 'v1', 'v2'], grid);
  assert.deepEqual(
    ordered.map((c) => c.id),
    ['v3', 'v1', 'v2']
  );
  // Ignores stale/missing IDs and deduplicates
  assert.deepEqual(
    orderItemsBySelectionSequence(['v2', 'missing', 'v2', 'v1'], grid).map((c) => c.id),
    ['v2', 'v1']
  );
});

test('zoomViewportAroundCursor preserves cursor anchor and setViewportZoomPreset resets Fit cleanly', () => {
  const initial = DEFAULT_VIEWPORT_TRANSFORM;
  const zoomed = zoomViewportAroundCursor({
    current: initial,
    nextScale: 2,
    cursorOffsetFromCenterX: 100,
    cursorOffsetFromCenterY: -50,
    frameWidthPx: 640,
    frameHeightPx: 360,
    stageWidthPx: 800,
    stageHeightPx: 450,
  });
  assert.equal(zoomed.viewScale, 2);
  // P - (P - 0) * 2 = -P -> (-100, +50) keeps point (100, -50) directly under the cursor
  assert.equal(zoomed.viewOffsetX, -100);
  assert.equal(zoomed.viewOffsetY, 50);

  const reset = setViewportZoomPreset('fit');
  assert.equal(reset.viewScale, 1);
  assert.equal(reset.viewOffsetX, 0);
  assert.equal(reset.viewOffsetY, 0);
  assert.equal(reset.preset, 'fit');
});

test('computeTightLayerBoundingBox wraps 9:16 portrait video strictly inside 16:9 canvas + crop shift', () => {
  const portraitInWide = computeTightLayerBoundingBox({
    canvasWidth: 1920,
    canvasHeight: 1080,
    mediaWidth: 1080,
    mediaHeight: 1920,
  });
  // Uncropped 9:16 inside 16:9 fills full height (1.0) and (9/16)/(16/9) = 0.3164 width
  assert.ok(Math.abs(portraitInWide.heightFrac - 1.0) < 0.001);
  assert.ok(Math.abs(portraitInWide.widthFrac - 0.3164) < 0.002);
  assert.equal(portraitInWide.centerXFrac, 0.5);
  assert.equal(portraitInWide.centerYFrac, 0.5);

  const cropped = computeTightLayerBoundingBox({
    canvasWidth: 1920,
    canvasHeight: 1080,
    mediaWidth: 1920,
    mediaHeight: 1080,
    cropLeft: 20,
    cropRight: 0,
    cropTop: 10,
    cropBottom: 10,
  });
  assert.ok(Math.abs(cropped.widthFrac - 0.8) < 0.001);
  assert.ok(Math.abs(cropped.heightFrac - 0.8) < 0.001);
  // Center shifts right by +10% because 20% left was cut
  assert.ok(Math.abs(cropped.centerXFrac - 0.6) < 0.001);
  assert.ok(Math.abs(cropped.centerYFrac - 0.5) < 0.001);
});

test('applyInteractiveCropDrag & applyInteractiveCropPreset support free, locked ratio, and interior pan', () => {
  const locked = applyInteractiveCropPreset('1:1', 1920, 1080);
  // Keep height = 1080 -> width = 1080 -> 1080/1920 = 56.25% -> pad each side ~21.9%
  assert.ok(locked.cropLeft > 21 && locked.cropLeft < 22.5);
  assert.equal(locked.cropLeft, locked.cropRight);
  assert.equal(locked.cropTop, 0);

  // Moving interior shifts left/right without changing cropped span
  const moved = applyInteractiveCropDrag({
    startCrop: locked,
    handle: 'move',
    deltaFracX: 0.1,
    deltaFracY: 0,
    aspectPreset: '1:1',
    layerWidthPx: 1920,
    layerHeightPx: 1080,
  });
  assert.ok(moved.cropLeft > locked.cropLeft);
  assert.ok(moved.cropRight < locked.cropRight);
  assert.ok(Math.abs((100 - moved.cropLeft - moved.cropRight) - (100 - locked.cropLeft - locked.cropRight)) < 0.25);

  // Corner drag with 16:9 lock preserves 16:9 ratio on 1920x1080 layer
  const dragged = applyInteractiveCropDrag({
    startCrop: { cropLeft: 0, cropTop: 0, cropRight: 0, cropBottom: 0 },
    handle: 'se',
    deltaFracX: -0.25,
    deltaFracY: -0.25,
    aspectPreset: '16:9',
    layerWidthPx: 1920,
    layerHeightPx: 1080,
  });
  assert.ok(Math.abs(dragged.cropRight - 25) < 0.2);
  assert.ok(Math.abs(dragged.cropBottom - 25) < 0.2);
});

test('computeViewportScrollbarMetrics and scrollbarThumbDeltaToOffset map pan bar drags accurately', () => {
  const fitScrollbars = computeViewportScrollbarMetrics({
    frameWidthPx: 640,
    frameHeightPx: 360,
    stageWidthPx: 720,
    stageHeightPx: 420,
    viewScale: 1,
    viewOffsetX: 0,
    viewOffsetY: 0,
  });
  assert.equal(fitScrollbars.horizontal.visible, false);
  assert.equal(fitScrollbars.vertical.visible, false);

  const zoomedScrollbars = computeViewportScrollbarMetrics({
    frameWidthPx: 640,
    frameHeightPx: 360,
    stageWidthPx: 720,
    stageHeightPx: 420,
    viewScale: 2,
    viewOffsetX: 0,
    viewOffsetY: 0,
  });
  assert.equal(zoomedScrollbars.horizontal.visible, true);
  assert.equal(zoomedScrollbars.vertical.visible, true);

  // Dragging horizontal scrollbar thumb right moves viewOffsetX negative (panning to right edge)
  const pannedX = scrollbarThumbDeltaToOffset({
    startOffsetPx: 0,
    deltaTrackPx: 100,
    trackLengthPx: 500,
    thumbRatio: zoomedScrollbars.horizontal.thumbRatio,
    maxOffsetPx: zoomedScrollbars.horizontal.maxOffsetPx,
  });
  assert.ok(pannedX < 0);
});
