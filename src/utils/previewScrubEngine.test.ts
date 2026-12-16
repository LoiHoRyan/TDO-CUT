import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSafeVideoSeekTarget,
  createScrubSeekController,
  enterSourcePreviewSession,
  exitSourcePreviewSession,
  selectVideoDrawableCandidate,
  orderItemsBySelectionSequence,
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
