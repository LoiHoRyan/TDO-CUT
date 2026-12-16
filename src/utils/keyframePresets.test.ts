import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateCubicBezier,
  evaluateSpringEase,
  generateHandheldShakeKeyframes,
  generateKenBurnsKeyframes,
  KEYFRAME_PRESET_CATALOG,
  sampleKeyframeValue,
  type KeyframePoint,
} from './keyframePresets.ts';

test('evaluateCubicBezier handles endpoints, linear, ease-in-out, and overshoot curves accurately', () => {
  assert.equal(evaluateCubicBezier(-0.5, 0.42, 0, 0.58, 1), 0);
  assert.equal(evaluateCubicBezier(0, 0.42, 0, 0.58, 1), 0);
  assert.equal(evaluateCubicBezier(1, 0.42, 0, 0.58, 1), 1);
  assert.equal(evaluateCubicBezier(1.5, 0.42, 0, 0.58, 1), 1);

  // Linear identity
  assert.ok(Math.abs(evaluateCubicBezier(0.25, 0, 0, 1, 1) - 0.25) < 1e-5);
  assert.ok(Math.abs(evaluateCubicBezier(0.75, 0.25, 0.25, 0.75, 0.75) - 0.75) < 1e-5);

  // Ease-in-out symmetry at midpoint
  assert.ok(Math.abs(evaluateCubicBezier(0.5, 0.42, 0, 0.58, 1) - 0.5) < 1e-4);

  // Steep / flat-derivative curve (1, 0, 0, 1) must converge cleanly
  const steep = evaluateCubicBezier(0.5, 1, 0, 0, 1);
  assert.ok(Math.abs(steep - 0.5) < 1e-4);

  // Overshoot y2 > 1 produces > 1 before settling back to 1
  const backOut = evaluateCubicBezier(0.7, 0.34, 1.56, 0.64, 1);
  assert.ok(backOut > 1.0);
});

test('evaluateSpringEase hits boundaries, overshoots when underdamped, and stays monotonic when overdamped', () => {
  assert.equal(evaluateSpringEase(0), 0);
  assert.equal(evaluateSpringEase(1), 1);

  // Underdamped spring should overshoot > 1 during travel
  let maxUnderdamped = 0;
  for (let i = 1; i < 40; i++) {
    const val = evaluateSpringEase(i / 40, { stiffness: 220, damping: 10, mass: 1 });
    if (val > maxUnderdamped) maxUnderdamped = val;
  }
  assert.ok(maxUnderdamped > 1.05, `Expected overshoot > 1.05, got ${maxUnderdamped}`);

  // Overdamped spring should remain bounded in [0, 1] and increase monotonically
  let prev = 0;
  for (let i = 1; i <= 20; i++) {
    const val = evaluateSpringEase(i / 20, { stiffness: 120, damping: 45, mass: 1 });
    assert.ok(val >= prev - 1e-6 && val <= 1.0001);
    prev = val;
  }

  // Critically damped (zeta = 1 => damping = 2*sqrt(k*m))
  const critMid = evaluateSpringEase(0.5, { stiffness: 100, damping: 20, mass: 1 });
  assert.ok(critMid > 0 && critMid <= 1);
});

test('sampleKeyframeValue interpolates sorted/unsorted keyframes with cubic-bezier, spring, and hold easings', () => {
  assert.deepEqual(sampleKeyframeValue([], 1.5), {
    scale: 100,
    posX: 0,
    posY: 0,
    rotation: 0,
    opacity: 100,
    volume: 100,
  });

  const unsorted: KeyframePoint[] = [
    {
      timeOffset: 2,
      scale: 150,
      posX: 100,
      posY: 0,
      rotation: 90,
      opacity: 100,
      volume: 100,
      easing: 'linear',
    },
    {
      timeOffset: 0,
      scale: 100,
      posX: 0,
      posY: 0,
      rotation: 0,
      opacity: 0,
      volume: 50,
      easing: 'linear',
    },
    {
      timeOffset: 4,
      scale: 200,
      posX: 200,
      posY: 0,
      rotation: 180,
      opacity: 100,
      volume: 100,
      easing: 'hold',
    },
  ];

  // Before first
  assert.equal(sampleKeyframeValue(unsorted, -1).scale, 100);
  // Midpoint 0 -> 2 linear
  const mid1 = sampleKeyframeValue(unsorted, 1);
  assert.equal(mid1.scale, 125);
  assert.equal(mid1.posX, 50);
  assert.equal(mid1.opacity, 50);
  assert.equal(mid1.volume, 75);
  // Hold segment 2 -> 4 stays at keyframe 2 until t=4
  const held = sampleKeyframeValue(unsorted, 3.5);
  assert.equal(held.scale, 150);
  // At/after last keyframe
  assert.equal(sampleKeyframeValue(unsorted, 5).scale, 200);
});

test('generateKenBurnsKeyframes and generateHandheldShakeKeyframes produce valid deterministic keyframes', () => {
  const kb = generateKenBurnsKeyframes({
    durationSec: 4,
    direction: 'pan-left',
    panDistancePx: 60,
  });
  assert.equal(kb.length, 2);
  assert.equal(kb[0].timeOffset, 0);
  assert.equal(kb[0].posX, 60);
  assert.equal(kb[1].timeOffset, 4);
  assert.equal(kb[1].posX, -60);

  const shakeA = generateHandheldShakeKeyframes({
    durationSec: 2,
    frequencyHz: 5,
    amplitudePx: 12,
    seed: 99,
    decayOut: true,
  });
  const shakeB = generateHandheldShakeKeyframes({
    durationSec: 2,
    frequencyHz: 5,
    amplitudePx: 12,
    seed: 99,
    decayOut: true,
  });
  assert.deepEqual(shakeA, shakeB);
  assert.ok(shakeA.length >= 10);
  assert.equal(shakeA[0].timeOffset, 0);
  assert.equal(shakeA[shakeA.length - 1].timeOffset, 2);
  assert.equal(shakeA[shakeA.length - 1].posX, 0);
  assert.equal(shakeA[shakeA.length - 1].posY, 0);
  assert.equal(shakeA[shakeA.length - 1].rotation, 0);
});

test('KEYFRAME_PRESET_CATALOG contains distinct valid presets that generate usable curves', () => {
  assert.ok(KEYFRAME_PRESET_CATALOG.length >= 6);
  const ids = new Set(KEYFRAME_PRESET_CATALOG.map((p) => p.id));
  assert.equal(ids.size, KEYFRAME_PRESET_CATALOG.length);

  for (const preset of KEYFRAME_PRESET_CATALOG) {
    const kfs = preset.generate(preset.recommendedDurationSec, 1);
    assert.ok(kfs.length >= 2, `Preset ${preset.id} should produce at least 2 keyframes`);
    assert.equal(kfs[0].timeOffset, 0);
    const sampledMid = sampleKeyframeValue(kfs, preset.recommendedDurationSec * 0.5);
    assert.ok(Number.isFinite(sampledMid.scale) && Number.isFinite(sampledMid.opacity));
  }
});
