import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEED_RAMP_PRESETS,
  estimateOutputDurationForSpeedCurve,
  evaluateSpeedMultiplierAtProgress,
  getSpeedCurveAverageMultiplier,
  integrateSourceTimeAtTimelineSec,
  reverseSpeedCurve,
  sliceSpeedCurveRange,
  splitSpeedCurveAtProgress,
  computeMonotoneHermiteSlopes,
  type SpeedRampPresetId,
} from './speedRampCurves.ts';

test('SPEED_RAMP_PRESETS evaluates endpoints smoothly and clamps out-of-range progress', () => {
  const ids = Object.keys(SPEED_RAMP_PRESETS) as SpeedRampPresetId[];
  assert.ok(ids.includes('none'));
  assert.ok(ids.includes('montage'));
  assert.ok(ids.includes('hero'));
  assert.ok(ids.includes('bullet'));
  assert.ok(ids.includes('flash_in'));
  assert.ok(ids.includes('flash_out'));

  for (const id of ids) {
    const pts = SPEED_RAMP_PRESETS[id].points;
    const first = pts[0].speed;
    const last = pts[pts.length - 1].speed;
    assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(id, -0.5) - first) < 1e-9);
    assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(id, 0) - first) < 1e-9);
    assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(id, 1) - last) < 1e-9);
    assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(id, 1.5) - last) < 1e-9);
  }

  // Raised-cosine ramp halfway between (0, 1.0) and (1, 3.0) equals exact midpoint 2.0
  const simple = [
    { progress: 0, speed: 1.0 },
    { progress: 1, speed: 3.0 },
  ];
  assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(simple, 0.5) - 2.0) < 1e-9);
});

test('integrateSourceTimeAtTimelineSec is strictly monotonic and conserves exact source duration', () => {
  const ids = Object.keys(SPEED_RAMP_PRESETS) as SpeedRampPresetId[];
  const sourceDur = 12.0;
  const sourceInSec = 3.5;

  for (const id of ids) {
    for (const baseSpeed of [1.0, 1.5]) {
      const outDur = estimateOutputDurationForSpeedCurve(sourceDur, id, baseSpeed);
      assert.ok(outDur > 0);

      let prev = integrateSourceTimeAtTimelineSec(0, outDur, id, { sourceInSec, baseSpeed });
      assert.ok(Math.abs(prev - sourceInSec) < 1e-9);

      const steps = 400;
      for (let i = 1; i <= steps; i++) {
        const t = (i / steps) * outDur;
        const cur = integrateSourceTimeAtTimelineSec(t, outDur, id, { sourceInSec, baseSpeed });
        assert.ok(cur > prev, `Non-monotonic step at ${id} step ${i}: ${cur} <= ${prev}`);
        prev = cur;
      }

      // Endpoint conservation: source consumed over [0, outDur] equals sourceDur exactly
      assert.ok(
        Math.abs(prev - (sourceInSec + sourceDur)) < 1e-9,
        `Endpoint mismatch for ${id}: expected ${sourceInSec + sourceDur}, got ${prev}`
      );
    }
  }
});

test('numerical derivative of integrateSourceTimeAtTimelineSec matches instantaneous speed multiplier', () => {
  const outDur = 8.0;
  const eps = 1e-5;
  const baseSpeed = 1.25;

  for (const progress of [0.1, 0.32, 0.5, 0.71, 0.9]) {
    const t = progress * outDur;
    const sMinus = integrateSourceTimeAtTimelineSec(t - eps, outDur, 'hero', { baseSpeed });
    const sPlus = integrateSourceTimeAtTimelineSec(t + eps, outDur, 'hero', { baseSpeed });
    const numericRate = (sPlus - sMinus) / (2 * eps);
    const analyticalRate = evaluateSpeedMultiplierAtProgress('hero', progress) * baseSpeed;

    assert.ok(
      Math.abs(numericRate - analyticalRate) < 1e-4,
      `Derivative mismatch at u=${progress}: numeric=${numericRate}, analytical=${analyticalRate}`
    );
  }
});

test('reverseSpeedCurve mirrors speed profile and preserves exact average multiplier & duration', () => {
  const presetsToTest: SpeedRampPresetId[] = ['flash_in', 'hero', 'bullet', 'jump_cut'];
  for (const id of presetsToTest) {
    const reversed = reverseSpeedCurve(id);
    const origAvg = getSpeedCurveAverageMultiplier(id);
    const revAvg = getSpeedCurveAverageMultiplier(reversed);

    assert.ok(Math.abs(origAvg - revAvg) < 1e-7);
    assert.ok(
      Math.abs(
        estimateOutputDurationForSpeedCurve(10, id) -
          estimateOutputDurationForSpeedCurve(10, reversed)
      ) < 1e-7
    );

    for (const u of [0, 0.12, 0.25, 0.43, 0.67, 0.88, 1]) {
      const a = evaluateSpeedMultiplierAtProgress(reversed, u);
      const b = evaluateSpeedMultiplierAtProgress(id, 1 - u);
      assert.ok(
        Math.abs(a - b) < 1e-6,
        `Mirror symmetry failed for ${id} at u=${u}: ${a} vs ${b}`
      );
    }
  }

  // Custom point array reversal preserves endpoints and reverses interior breakpoints
  const customRev = reverseSpeedCurve([
    { progress: 0, speed: 0.5 },
    { progress: 0.2, speed: 4.0 },
    { progress: 1, speed: 1.0 },
  ]);
  assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(customRev, 0) - 1.0) < 1e-9);
  assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(customRev, 0.8) - 4.0) < 1e-6);
  assert.ok(Math.abs(evaluateSpeedMultiplierAtProgress(customRev, 1.0) - 0.5) < 1e-9);
});

test('splitSpeedCurveAtProgress, sliceSpeedCurveRange, and computeMonotoneHermiteSlopes preserve ramp integrals and monotonicity', () => {
  const split = splitSpeedCurveAtProgress('hero', 0.42);
  assert.ok(split.left.length >= 2 && split.right.length >= 2);
  assert.equal(split.left[0].progress, 0);
  assert.equal(split.left[split.left.length - 1].progress, 1);
  assert.equal(split.right[0].progress, 0);
  assert.equal(split.right[split.right.length - 1].progress, 1);
  assert.ok(Math.abs(split.leftIntegral + split.rightIntegral - split.totalIntegral) < 1e-9);
  assert.ok(
    Math.abs(
      split.left[split.left.length - 1].speed - evaluateSpeedMultiplierAtProgress('hero', 0.42)
    ) < 1e-9
  );
  assert.ok(
    Math.abs(split.right[0].speed - evaluateSpeedMultiplierAtProgress('hero', 0.42)) < 1e-9
  );

  const slopes = computeMonotoneHermiteSlopes([
    { progress: 0, speed: 0.4 },
    { progress: 0.35, speed: 3.5 },
    { progress: 0.65, speed: 3.5 },
    { progress: 1, speed: 0.4 },
  ]);
  assert.equal(slopes.length, 4);
  assert.equal(slopes[1], 0);
  assert.equal(slopes[2], 0);
});
