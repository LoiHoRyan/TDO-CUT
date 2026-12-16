import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRANSITION_PRESETS,
  computeOverlapSeamWindow,
  evaluateTransitionAtProgress,
  evaluateTransitionEasing,
  evaluateTransitionFrames,
} from './transitionMatrix.ts';

test('TRANSITION_PRESETS contains expected NLE presets and easing curves stay bounded at endpoints', () => {
  assert.ok(TRANSITION_PRESETS.cross_dissolve);
  assert.ok(TRANSITION_PRESETS.wipe_split);
  assert.ok(TRANSITION_PRESETS.rgb_split);
  assert.equal(TRANSITION_PRESETS.none.defaultDurationSec, 0);

  const easings = ['linear', 'easeIn', 'easeOut', 'easeInOut', 'exponentialOut', 'backOut', 'snap'] as const;
  for (const easing of easings) {
    assert.ok(Math.abs(evaluateTransitionEasing(0, easing)) < 1e-6, `${easing}(0) should be 0`);
    assert.ok(Math.abs(evaluateTransitionEasing(1, easing) - 1) < 1e-6, `${easing}(1) should be 1`);
  }
  // Clamping out-of-range inputs
  assert.equal(evaluateTransitionEasing(-0.5, 'linear'), 0);
  assert.equal(evaluateTransitionEasing(1.5, 'linear'), 1);
});

test('computeOverlapSeamWindow computes centered/aligned seams and rejects gapped or degenerate clips', () => {
  const outClip = { startTime: 0, duration: 4 };
  const inClip = { startTime: 4, duration: 4 };

  const centered = computeOverlapSeamWindow(outClip, inClip, { requestedDurationSec: 1.0, alignment: 'center' });
  assert.equal(centered.isValid, true);
  assert.equal(centered.durationSec, 1.0);
  assert.equal(centered.seamStartSec, 3.5);
  assert.equal(centered.seamEndSec, 4.5);
  assert.equal(centered.midpointSec, 4.0);
  assert.equal(centered.clampedByClipBounds, false);

  // Duration longer than shorter clip gets clamped safely
  const shortIn = { startTime: 4, duration: 0.4 };
  const clamped = computeOverlapSeamWindow(outClip, shortIn, { requestedDurationSec: 1.2 });
  assert.equal(clamped.isValid, true);
  assert.equal(clamped.durationSec, 0.4);
  assert.equal(clamped.clampedByClipBounds, true);

  // Gap larger than maxGapSec invalidates seam
  const gapped = computeOverlapSeamWindow(outClip, { startTime: 5.5, duration: 3 }, { maxGapSec: 0.05 });
  assert.equal(gapped.isValid, false);
  assert.equal(gapped.durationSec, 0);

  // Alignment 'start' & 'end'
  const startAligned = computeOverlapSeamWindow(outClip, inClip, { requestedDurationSec: 0.8, alignment: 'start' });
  assert.equal(startAligned.seamStartSec, 4);
  assert.equal(startAligned.seamEndSec, 4.8);

  const endAligned = computeOverlapSeamWindow(outClip, inClip, { requestedDurationSec: 0.8, alignment: 'end' });
  assert.equal(endAligned.seamStartSec, 3.2);
  assert.equal(endAligned.seamEndSec, 4);
});

test('evaluateTransitionFrames generates deterministic frame sequence for dissolve, slide, wipe, and flash presets', () => {
  const dissolveFrames = evaluateTransitionFrames('cross_dissolve', { durationSec: 0.5, frameCount: 11 });
  assert.equal(dissolveFrames.length, 11);
  assert.equal(dissolveFrames[0].outgoing.opacity, 1);
  assert.equal(dissolveFrames[0].incoming.opacity, 0);
  assert.equal(dissolveFrames[5].rawProgress, 0.5);
  assert.equal(dissolveFrames[5].outgoing.opacity, 0.5);
  assert.equal(dissolveFrames[5].incoming.opacity, 0.5);
  assert.equal(dissolveFrames[10].outgoing.opacity, 0);
  assert.equal(dissolveFrames[10].incoming.opacity, 1);

  // Slide left translates outgoing from 0 -> -1 and incoming from +1 -> 0
  const slideFrames = evaluateTransitionFrames('slide_left', { frameCount: 5, easing: 'linear' });
  assert.equal(slideFrames[0].outgoing.translateXNorm, 0);
  assert.equal(slideFrames[0].incoming.translateXNorm, 1);
  assert.equal(slideFrames[2].outgoing.translateXNorm, -0.5);
  assert.equal(slideFrames[2].incoming.translateXNorm, 0.5);
  assert.equal(slideFrames[4].outgoing.translateXNorm, -1);
  assert.equal(slideFrames[4].incoming.translateXNorm, 0);

  // Wipe split opens clipInsetPct from 50% down to 0%
  const wipeMid = evaluateTransitionAtProgress('wipe_split', 0.5, { easing: 'linear' });
  assert.equal(wipeMid.incoming.clipInsetPct.left, 25);
  assert.equal(wipeMid.incoming.clipInsetPct.right, 25);

  // Dip to black peaks flashAlpha at midpoint
  const blackMid = evaluateTransitionAtProgress('black_fade', 0.5);
  assert.equal(blackMid.overlay.flashColor, 'black');
  assert.ok(blackMid.overlay.flashAlpha > 0.95);

  // Custom timestamps evaluation & unknown preset fallback
  const customFrames = evaluateTransitionFrames('unknown_preset_fallback', {
    durationSec: 1.0,
    timestampsSec: [0, 0.25, 1.0],
  });
  assert.equal(customFrames.length, 3);
  assert.equal(customFrames[0].presetId, 'cross_dissolve');
  assert.equal(customFrames[1].timeSec, 0.25);
  assert.equal(customFrames[2].incoming.opacity, 1);
});
