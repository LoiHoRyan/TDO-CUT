import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFrameColorScopes,
  getRec709VectorscopeTargets,
  rgbToRec709VectorCoord,
} from './colorScopes.ts';

function makeSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

test('analyzeFrameColorScopes computes exact Rec.709 luma and RGB 256-bin histogram', () => {
  // 8x2 frame: left half pure green (0,255,0), right half pure blue (0,0,255)
  const width = 8;
  const height = 2;
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (x < 4) {
        buf[idx] = 0;
        buf[idx + 1] = 255;
        buf[idx + 2] = 0;
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 255;
      }
      buf[idx + 3] = 255;
    }
  }

  const res = analyzeFrameColorScopes(buf, width, height, {
    stride: 1,
    paradeColumns: 8,
    paradeVerticalBins: 16,
  });

  assert.equal(res.sampledPixels, 16);
  assert.equal(res.histogram.bins, 256);
  assert.equal(res.histogram.red[0], 16);
  assert.equal(res.histogram.green[255], 8);
  assert.equal(res.histogram.green[0], 8);
  assert.equal(res.histogram.blue[255], 8);
  assert.equal(res.histogram.blue[0], 8);

  // Rec.709 luma: green = round(0.7152 * 255) = 182, blue = round(0.0722 * 255) = 18
  assert.equal(res.histogram.luma[182], 8);
  assert.equal(res.histogram.luma[18], 8);
  assert.equal(res.histogram.stats.luma.mean, 100);
  assert.equal(res.histogram.normalized.green[255], 1);

  // Parade left columns (0..3) are green=255, right columns (4..7) are blue=255
  assert.equal(res.parade.columns, 8);
  assert.equal(res.parade.green[0].mean, 255);
  assert.equal(res.parade.green[7].mean, 0);
  assert.equal(res.parade.blue[0].mean, 0);
  assert.equal(res.parade.blue[7].mean, 255);
});

test('analyzeFrameColorScopes detects shadow crush and highlight blowout warnings', () => {
  // 100 pixels: 10 crushed black, 10 blown white, 80 mid-gray (128,128,128)
  const width = 10;
  const height = 10;
  const buf = makeSolidFrame(width, height, 128, 128, 128);
  for (let i = 0; i < 10; i++) {
    const idx = i * 4;
    buf[idx] = 1;
    buf[idx + 1] = 1;
    buf[idx + 2] = 1;
  }
  for (let i = 10; i < 20; i++) {
    const idx = i * 4;
    buf[idx] = 254;
    buf[idx + 1] = 254;
    buf[idx + 2] = 254;
  }

  const res = analyzeFrameColorScopes(buf, width, height, {
    stride: 1,
    shadowClipThreshold: 4,
    highlightClipThreshold: 251,
  });

  assert.equal(res.clipping.shadowClippedPixels, 10);
  assert.equal(res.clipping.highlightClippedPixels, 10);
  assert.equal(res.clipping.shadowClippedPct, 10);
  assert.equal(res.clipping.highlightClippedPct, 10);
  assert.equal(res.clipping.severity, 'critical');
  assert.ok(res.clipping.messages.some((m) => m.includes('Shadow crush')));
  assert.ok(res.clipping.messages.some((m) => m.includes('Highlight clipping')));
});

test('vectorscope maps neutral gray to origin and matches Rec.709 targets & skin line', () => {
  const gray = rgbToRec709VectorCoord(128, 128, 128);
  assert.ok(Math.abs(gray.x) < 1e-6);
  assert.ok(Math.abs(gray.y) < 1e-6);
  assert.ok(gray.magnitude < 1e-6);

  const targets = getRec709VectorscopeTargets(0.75);
  assert.equal(targets.length, 6);
  const redTarget = targets.find((t) => t.id === 'R')!;
  assert.ok(redTarget.hueDeg > 95 && redTarget.hueDeg < 110);

  // Warm peach skin tone (~215, 165, 130) sits near ~123 deg I-line
  const skinFrame = makeSolidFrame(8, 8, 215, 165, 130);
  const scopes = analyzeFrameColorScopes(skinFrame, 8, 8, { stride: 1 });
  assert.ok(scopes.vectorscope.skinToneAlignmentPct > 90);
  assert.ok(scopes.summary.whiteBalanceBias.warmth > 0.2);
});

test('analyzeFrameColorScopes skips transparent pixels, auto-strides large frames, and validates bounds', () => {
  const frame = makeSolidFrame(320, 240, 180, 120, 90, 255);
  // Make top half fully transparent
  for (let i = 0; i < (320 * 120) * 4; i += 4) {
    frame[i + 3] = 0;
  }

  const res = analyzeFrameColorScopes(frame, 320, 240, {
    maxSamples: 2000,
    maxVectorPoints: 120,
  });

  assert.ok(res.strideUsed > 1);
  assert.ok(res.sampledPixels > 0 && res.sampledPixels <= 2500);
  assert.ok(res.vectorscope.points.length <= 120);
  assert.equal(res.clipping.severity, 'none');

  assert.throws(() => analyzeFrameColorScopes(new Uint8ClampedArray(10), 4, 4), /smaller than required/i);
  assert.throws(() => analyzeFrameColorScopes(new Uint8ClampedArray(16), 0, 4), /Invalid frame dimensions/i);
});
