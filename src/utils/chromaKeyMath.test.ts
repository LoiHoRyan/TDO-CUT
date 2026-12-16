import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChromaKeyRgba,
  computeChromaAlphaPixel,
  parseKeyColor,
  rgbToHsl,
  rgbToYCbCr,
  suppressGreenSpillRgba,
} from './chromaKeyMath.ts';

test('rgbToHsl and rgbToYCbCr convert primary green and neutral grays accurately', () => {
  const hslGreen = rgbToHsl(0, 255, 0);
  assert.ok(Math.abs(hslGreen.h - 120) < 1e-4);
  assert.ok(Math.abs(hslGreen.s - 1) < 1e-4);
  assert.ok(Math.abs(hslGreen.l - 0.5) < 1e-4);

  const yccGray = rgbToYCbCr(128, 128, 128);
  assert.ok(Math.abs(yccGray.cb - 128) < 0.5);
  assert.ok(Math.abs(yccGray.cr - 128) < 0.5);

  assert.deepEqual(parseKeyColor('#0f0'), { r: 0, g: 255, b: 0 });
  assert.deepEqual(parseKeyColor('#0055ff'), { r: 0, g: 85, b: 255 });
});

test('computeChromaAlphaPixel keys bright and shadowed greenscreen while protecting skin tones and neutrals', () => {
  // Pure greenscreen -> alpha 0
  const pureGreen = computeChromaAlphaPixel(0, 255, 0);
  assert.equal(pureGreen.alpha, 0);
  assert.equal(pureGreen.isKeyed, true);

  // Dark shadowed greenscreen -> still keyed
  const shadowGreen = computeChromaAlphaPixel(14, 95, 18, { shadowTolerance: 0.7 });
  assert.ok(shadowGreen.alpha <= 20, `Expected shadowed green to be keyed, got alpha=${shadowGreen.alpha}`);

  // Human skin tone -> fully opaque
  const skin = computeChromaAlphaPixel(215, 165, 135);
  assert.equal(skin.alpha, 255);
  assert.equal(skin.isKeyed, false);

  // Neutral gray, white, and black -> fully opaque
  assert.equal(computeChromaAlphaPixel(130, 130, 130).alpha, 255);
  assert.equal(computeChromaAlphaPixel(252, 252, 252).alpha, 255);
  assert.equal(computeChromaAlphaPixel(5, 5, 5).alpha, 255);

  // Bluescreen keying when keyColor is blue
  const blueBg = computeChromaAlphaPixel(10, 45, 220, { keyColor: '#0000FF' });
  assert.ok(blueBg.alpha < 30, `Expected bluescreen pixel to be keyed, got alpha=${blueBg.alpha}`);
});

test('suppressGreenSpillRgba removes green spill without mutating input by default and validates buffer length', () => {
  assert.throws(() => suppressGreenSpillRgba(new Uint8ClampedArray([1, 2, 3])), RangeError);

  // Pixel 0: skin with green bounce spill (R=180, G=210, B=140)
  // Pixel 1: pure magenta foreground (R=200, G=40, B=190) - should stay untouched
  const src = new Uint8ClampedArray([
    180, 210, 140, 255,
    200, 40, 190, 255,
  ]);
  const out = suppressGreenSpillRgba(src, { strength: 0.9, preserveLuma: true });

  // Non-mutating by default
  assert.equal(src[1], 210);
  // Green channel significantly suppressed below original 210
  assert.ok(out[1] < 185, `Expected suppressed green < 185, got ${out[1]}`);
  // Untouched non-spill pixel stays identical
  assert.equal(out[4], 200);
  assert.equal(out[5], 40);
  assert.equal(out[6], 190);

  // Full RGBA pass keys green pixel and keeps skin pixel
  const frame = new Uint8ClampedArray([
    10, 240, 15, 255,
    210, 160, 130, 255,
  ]);
  const keyed = applyChromaKeyRgba(frame, { keyColor: '#00FF00' });
  assert.equal(keyed[3], 0);
  assert.equal(keyed[7], 255);
});
