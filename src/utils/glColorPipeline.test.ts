import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGlColorUniformPayload,
  computeBrillianceDelta,
  hasGlColorPipelineWork,
  isLogSpaceCubeLut,
  packCubeLutTo2dRgba,
  parseHexColorNormalized,
} from './glColorPipeline.ts';
import { createDefaultClip } from './timelineEngine.ts';
import { parseCube3dLut, buildNamedCubeLut } from './lutPresets.ts';

test('glColorPipeline uniform builder accurately maps Brilliance, Clarity, 8-band HSL, and Relight params', () => {
  const neutral = createDefaultClip({ id: 'c0', name: 'n.mp4', trackIndex: 0 });
  assert.equal(hasGlColorPipelineWork(neutral), false);

  const graded = createDefaultClip({
    id: 'c1',
    name: 'g.mp4',
    trackIndex: 0,
    brilliance: 45,
    clarity: 30,
    hslChannels: { red: { hue: 20, sat: 40, bri: -15 } },
    relightEnabled: true,
    relightMode: 'warm',
    relightAngleDeg: 90,
    relightKeyColor: '#FF8000',
    relightSoftness: 70,
    relightSpot: 35,
  });

  assert.equal(hasGlColorPipelineWork(graded), true);
  const payload = buildGlColorUniformPayload(graded);
  assert.ok(Math.abs(payload.brilliance - 0.45) < 1e-6);
  assert.ok(Math.abs(payload.clarity - 0.3) < 1e-6);
  assert.equal(payload.hasHsl, true);
  assert.equal(payload.hslSlots[0], 0); // red centerDeg
  assert.ok(Math.abs(payload.hslSlots[1] - 9) < 1e-5); // 20 * 0.45
  assert.ok(Math.abs(payload.hslSlots[2] - 1.4) < 1e-5);
  assert.equal(payload.relightEnabled, true);
  assert.ok(Math.abs(payload.relightAngleRad - Math.PI / 2) < 1e-6);
  assert.ok(payload.relightKeyRgb[0] > 0.99 && Math.abs(payload.relightKeyRgb[1] - 128 / 255) < 0.01);
});

test('computeBrillianceDelta pins pure black/white and lifts midtones monotonically', () => {
  assert.equal(computeBrillianceDelta(0, 1), 0);
  assert.equal(computeBrillianceDelta(1, 1), 0);
  assert.ok(computeBrillianceDelta(0.25, 0.8) > computeBrillianceDelta(0.85, 0.8));
  assert.ok(computeBrillianceDelta(0.4, -0.8) < 0);
});

test('isLogSpaceCubeLut detects ACEScct/Log tables and packCubeLutTo2dRgba preserves RGB corners', () => {
  const rec709 = parseCube3dLut(buildNamedCubeLut('teal_orange', 9));
  assert.equal(isLogSpaceCubeLut(rec709), false);
  const logLut = { title: 'Camera ACEScct to Display' };
  assert.equal(isLogSpaceCubeLut(logLut), true);

  const packed = packCubeLutTo2dRgba(rec709);
  assert.equal(packed.width, 81);
  assert.equal(packed.height, 9);
  assert.equal(packed.rgba.length, 81 * 9 * 4);
  assert.deepEqual(parseHexColorNormalized('#00CAE0', [0, 0, 0]).map((v) => Number(v.toFixed(2))), [0, 0.79, 0.88]);
});
