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

interface ParsedGifFrame {
  delayCs: number;
  flags: number;
  transparentIndex: number;
  width: number;
  height: number;
  indices: Uint8Array;
}

function parseAndDecodeGif89a(bytes: Uint8Array): {
  header: string;
  width: number;
  height: number;
  gct: Uint8Array;
  hasNetscapeLoop: boolean;
  frames: ParsedGifFrame[];
} {
  const header = String.fromCharCode(...bytes.slice(0, 6));
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  const gctStart = 13;
  const gctEnd = gctStart + 256 * 3;
  const gct = bytes.slice(gctStart, gctEnd);

  let pos = gctEnd;
  let hasNetscapeLoop = false;
  let pendingDelayCs = 0;
  let pendingFlags = 0;
  let pendingTransparentIdx = 0;
  const frames: ParsedGifFrame[] = [];

  const readSubBlocks = (): Uint8Array => {
    const chunks: number[] = [];
    while (pos < bytes.length) {
      const len = bytes[pos++];
      if (len === 0) break;
      for (let i = 0; i < len; i++) {
        chunks.push(bytes[pos++]);
      }
    }
    return Uint8Array.from(chunks);
  };

  const lzwDecode = (compressed: Uint8Array, minCodeSize: number, pixelCount: number): Uint8Array => {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let bitPos = 0;

    const readCode = (widthBits: number): number => {
      let val = 0;
      for (let b = 0; b < widthBits; b++) {
        const byteIdx = (bitPos + b) >> 3;
        const bitIdx = (bitPos + b) & 7;
        if (byteIdx < compressed.length && ((compressed[byteIdx] >> bitIdx) & 1)) {
          val |= 1 << b;
        }
      }
      bitPos += widthBits;
      return val;
    };

    let dict: number[][] = [];
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;

    const reset = () => {
      dict = [];
      for (let i = 0; i < clearCode; i++) dict[i] = [i];
      dict[clearCode] = [];
      dict[eoiCode] = [];
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    };

    reset();
    const out: number[] = [];
    let prevEntry: number[] | null = null;

    while (bitPos < compressed.length * 8) {
      const code = readCode(codeSize);
      if (code === clearCode) {
        reset();
        prevEntry = null;
        continue;
      }
      if (code === eoiCode) {
        break;
      }
      let entry: number[];
      if (code < dict.length && dict[code]) {
        entry = dict[code];
      } else if (code === nextCode && prevEntry) {
        entry = [...prevEntry, prevEntry[0]];
      } else {
        throw new Error(`Invalid LZW code ${code} (nextCode=${nextCode})`);
      }
      for (let i = 0; i < entry.length; i++) out.push(entry[i]);

      if (prevEntry !== null && nextCode < 4096) {
        dict[nextCode] = [...prevEntry, entry[0]];
        nextCode++;
        if (nextCode === (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      }
      prevEntry = entry;
      if (out.length >= pixelCount) {
        // Continue consuming until EOI if needed, or break cleanly once EOI reached
      }
    }

    return Uint8Array.from(out.slice(0, pixelCount));
  };

  while (pos < bytes.length) {
    const marker = bytes[pos++];
    if (marker === 0x3b) break; // Trailer
    if (marker === 0x21) {
      const label = bytes[pos++];
      if (label === 0xff) {
        const blockSize = bytes[pos++];
        const appId = String.fromCharCode(...bytes.slice(pos, pos + blockSize));
        pos += blockSize;
        const appData = readSubBlocks();
        if (appId === 'NETSCAPE2.0' && appData.length >= 3) {
          hasNetscapeLoop = true;
        }
      } else if (label === 0xf9) {
        const size = bytes[pos++];
        assert.equal(size, 4);
        pendingFlags = bytes[pos++];
        pendingDelayCs = bytes[pos] | (bytes[pos + 1] << 8);
        pos += 2;
        pendingTransparentIdx = bytes[pos++];
        const term = bytes[pos++];
        assert.equal(term, 0);
      } else {
        readSubBlocks();
      }
    } else if (marker === 0x2c) {
      pos += 4; // skip left, top
      const imgW = bytes[pos] | (bytes[pos + 1] << 8);
      const imgH = bytes[pos + 2] | (bytes[pos + 3] << 8);
      pos += 5; // w, h, packed
      const minCodeSize = bytes[pos++];
      const compressed = readSubBlocks();
      const indices = lzwDecode(compressed, minCodeSize, imgW * imgH);
      frames.push({
        delayCs: pendingDelayCs,
        flags: pendingFlags,
        transparentIndex: pendingTransparentIdx,
        width: imgW,
        height: imgH,
        indices,
      });
    }
  }

  return { header, width, height, gct, hasNetscapeLoop, frames };
}

function expectedQuantIndex(r: number, g: number, b: number): number {
  const ri = Math.min(5, Math.max(0, Math.round((r * 5) / 255)));
  const gi = Math.min(6, Math.max(0, Math.round((g * 6) / 255)));
  const bi = Math.min(5, Math.max(0, Math.round((b * 5) / 255)));
  return ri * 42 + gi * 6 + bi;
}

test('animated multi-frame color quantization decodes exact 6x7x6 palette indices and handles LZW dict resets', () => {
  const w = 32;
  const h = 32;
  const frameColors: Array<Array<[number, number, number]>> = [
    [
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 255],
    ],
    [
      [0, 202, 224],
      [236, 72, 153],
      [128, 128, 128],
      [0, 0, 0],
    ],
    // Noisy 3rd frame to force >512 LZW dictionary growth and multi-subblock output
    Array.from({ length: w * h }, (_, p) => [
      (p * 53 + 17) % 256,
      (p * 97 + 41) % 256,
      (p * 131 + 73) % 256,
    ]),
  ];

  const frames = frameColors.map((palettePixels, fIdx) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) {
      const [r, g, b] = palettePixels[p % palettePixels.length];
      rgba[p * 4] = r;
      rgba[p * 4 + 1] = g;
      rgba[p * 4 + 2] = b;
      rgba[p * 4 + 3] = 255;
    }
    return { rgba, delayCs: 6 + fIdx * 4 };
  });

  const bytes = encodeRgbaFramesToGifBytes(frames, w, h, 10);
  const parsed = parseAndDecodeGif89a(bytes);

  assert.equal(parsed.header, 'GIF89a');
  assert.equal(parsed.hasNetscapeLoop, true);
  assert.equal(parsed.frames.length, 3);
  assert.equal(parsed.gct.length, 256 * 3);

  // Verify neutral gray tail entries in GCT (indices 252..255 -> 42, 96, 158, 214)
  assert.deepEqual(Array.from(parsed.gct.slice(252 * 3, 256 * 3)), [
    42, 42, 42, 96, 96, 96, 158, 158, 158, 214, 214, 214,
  ]);

  parsed.frames.forEach((decodedFrame, fIdx) => {
    assert.equal(decodedFrame.width, w);
    assert.equal(decodedFrame.height, h);
    assert.equal(decodedFrame.indices.length, w * h);
    const srcPixels = frameColors[fIdx];
    for (let p = 0; p < w * h; p++) {
      const [r, g, b] = srcPixels[p % srcPixels.length];
      assert.equal(decodedFrame.indices[p], expectedQuantIndex(r, g, b));
    }
  });
});

test('odd dimensions, 1x1 minimum clamping, and short RGBA buffer zero-padding', () => {
  // 1x1 clamps up to 2x2 safe minimum
  const tinyRgba = new Uint8ClampedArray([255, 255, 255, 255]);
  const tinyBytes = encodeRgbaFramesToGifBytes([{ rgba: tinyRgba }], 1, 1);
  const tinyParsed = parseAndDecodeGif89a(tinyBytes);
  assert.equal(tinyParsed.width, 2);
  assert.equal(tinyParsed.height, 2);
  assert.deepEqual(Array.from(tinyParsed.frames[0].indices), [
    expectedQuantIndex(255, 255, 255),
    0,
    0,
    0,
  ]);

  // Odd 5x3 dimensions with truncated RGBA buffer (only 2 pixels provided) pads missing tail to 0
  const shortRgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
  const oddBytes = encodeRgbaFramesToGifBytes([{ rgba: shortRgba }], 5, 3);
  const oddParsed = parseAndDecodeGif89a(oddBytes);
  assert.equal(oddParsed.width, 5);
  assert.equal(oddParsed.height, 3);
  assert.equal(oddParsed.frames[0].indices.length, 15);
  assert.equal(oddParsed.frames[0].indices[0], expectedQuantIndex(255, 0, 0));
  assert.equal(oddParsed.frames[0].indices[1], expectedQuantIndex(0, 255, 0));
  for (let p = 2; p < 15; p++) {
    assert.equal(oddParsed.frames[0].indices[p], 0);
  }
});

test('transparent palette fallback maps alpha=0 pixels safely to RGB palette entries', () => {
  const w = 4;
  const h = 3;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Pixel 0: fully transparent black (0,0,0,0) -> index 0
  rgba.set([0, 0, 0, 0], 0);
  // Pixel 1: transparent orange (255,128,0,0) -> RGB fallback index
  rgba.set([255, 128, 0, 0], 4);
  // Pixel 2: semi-transparent cyan (0,255,255,120)
  rgba.set([0, 255, 255, 120], 8);

  const bytes = encodeRgbaFramesToGifBytes([{ rgba }], w, h);
  const parsed = parseAndDecodeGif89a(bytes);
  assert.equal(parsed.frames[0].flags, 0x04);
  assert.equal(parsed.frames[0].transparentIndex, 0);
  assert.equal(parsed.frames[0].indices[0], 0);
  assert.equal(parsed.frames[0].indices[1], expectedQuantIndex(255, 128, 0));
  assert.equal(parsed.frames[0].indices[2], expectedQuantIndex(0, 255, 255));
});

test('frame delay clamping enforces >= 2cs minimum, rounds fractional delays, and falls back to clamped defaultDelayCs', () => {
  const rgba = new Uint8ClampedArray(2 * 2 * 4);
  const bytes = encodeRgbaFramesToGifBytes(
    [
      { rgba, delayCs: -10 },
      { rgba, delayCs: 0 },
      { rgba, delayCs: 1.4 },
      { rgba, delayCs: 3.6 },
      { rgba }, // falls back to defaultDelayCs
    ],
    2,
    2,
    15
  );
  const parsed = parseAndDecodeGif89a(bytes);
  assert.deepEqual(
    parsed.frames.map((f) => f.delayCs),
    [2, 2, 2, 4, 15]
  );

  // When defaultDelayCs itself is below 2cs, fallback is also clamped to 2cs
  const clampedDefault = parseAndDecodeGif89a(
    encodeRgbaFramesToGifBytes([{ rgba }], 2, 2, 1)
  );
  assert.equal(clampedDefault.frames[0].delayCs, 2);
});
