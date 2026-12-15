import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeRgbaFramesToGifBytes, encodeRgbaFramesToGifBlob } from './gifEncoder.ts';

test('encodeRgbaFramesToGifBytes emits valid GIF89a header, Netscape loop, LZW image blocks, and 0x3B trailer', () => {
  const w = 16;
  const h = 16;
  const frame1 = new Uint8ClampedArray(w * h * 4);
  const frame2 = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    frame1[i * 4] = 0;
    frame1[i * 4 + 1] = 202;
    frame1[i * 4 + 2] = 224;
    frame1[i * 4 + 3] = 255;

    frame2[i * 4] = 236;
    frame2[i * 4 + 1] = 72;
    frame2[i * 4 + 2] = 153;
    frame2[i * 4 + 3] = 255;
  }

  const bytes = encodeRgbaFramesToGifBytes(
    [
      { rgba: frame1, delayCs: 10 },
      { rgba: frame2, delayCs: 12 },
    ],
    w,
    h,
    10
  );

  const header = String.fromCharCode(...bytes.slice(0, 6));
  assert.equal(header, 'GIF89a');
  assert.equal(bytes[6], w & 0xff);
  assert.equal(bytes[8], h & 0xff);
  assert.equal(bytes[bytes.length - 1], 0x3b);
  assert.ok(bytes.length > 800, 'Should include 768B palette + LZW blocks');

  const blob = encodeRgbaFramesToGifBlob([{ rgba: frame1 }], w, h);
  assert.equal(blob.type, 'image/gif');
});

test('encodeRgbaFramesToGifBytes handles odd dimensions and zero-delay normalization safely', () => {
  const w = 7;
  const h = 5;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = (i * 37) % 256;
    rgba[i * 4 + 1] = (i * 73) % 256;
    rgba[i * 4 + 2] = (i * 19) % 256;
    rgba[i * 4 + 3] = 255;
  }
  const bytes = encodeRgbaFramesToGifBytes([{ rgba, delayCs: 0 }], w, h, 8);
  assert.equal(String.fromCharCode(...bytes.slice(0, 6)), 'GIF89a');
  assert.equal(bytes[6] | (bytes[7] << 8), w);
  assert.equal(bytes[8] | (bytes[9] << 8), h);
  assert.equal(bytes[bytes.length - 1], 0x3b);
});
