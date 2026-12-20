/**
 * Pure TypeScript Animated GIF89a Encoder (6x7x6 uniform RGB palette + variable-bit LZW).
 * Zero external dependencies — runs client-side in browsers and Node tests.
 */

export interface GifFrameInput {
  rgba: Uint8ClampedArray;
  delayCs?: number; // centiseconds (100 = 1.0s)
}

function buildPalette256(): { palette: Uint8Array; mapRgb: (r: number, g: number, b: number) => number } {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  // 6 x 7 x 6 = 252 color cube
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx * 3] = Math.round((r * 255) / 5);
        palette[idx * 3 + 1] = Math.round((g * 255) / 6);
        palette[idx * 3 + 2] = Math.round((b * 255) / 5);
        idx++;
      }
    }
  }
  // Remaining 4 neutral gray steps
  const grays = [42, 96, 158, 214];
  for (const v of grays) {
    palette[idx * 3] = v;
    palette[idx * 3 + 1] = v;
    palette[idx * 3 + 2] = v;
    idx++;
  }

  const mapRgb = (r: number, g: number, b: number): number => {
    const ri = Math.min(5, Math.max(0, Math.round((r * 5) / 255)));
    const gi = Math.min(6, Math.max(0, Math.round((g * 6) / 255)));
    const bi = Math.min(5, Math.max(0, Math.round((b * 5) / 255)));
    return ri * 42 + gi * 6 + bi;
  };

  return { palette, mapRgb };
}

function lzwCompressIndices(
  indices: Uint8Array,
  minCodeSize = 8,
  sharedDict?: Int32Array
): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const outBytes: number[] = [];

  let curByte = 0;
  let curBits = 0;
  const emitBits = (code: number, width: number) => {
    curByte |= code << curBits;
    curBits += width;
    while (curBits >= 8) {
      outBytes.push(curByte & 0xff);
      curByte >>= 8;
      curBits -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const dict = sharedDict && sharedDict.length === 4096 * 256 ? sharedDict : new Int32Array(4096 * 256);

  const resetTable = () => {
    dict.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  resetTable();
  emitBits(clearCode, codeSize);

  let prefix = indices.length > 0 ? indices[0] : 0;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = dict[key];
    if (hit !== -1) {
      prefix = hit;
    } else {
      emitBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict[key] = nextCode;
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
        nextCode++;
      } else {
        emitBits(clearCode, codeSize);
        resetTable();
      }
      prefix = k;
    }
  }

  emitBits(prefix, codeSize);
  emitBits(eoiCode, codeSize);
  if (curBits > 0) {
    outBytes.push(curByte & 0xff);
  }

  return Uint8Array.from(outBytes);
}

export function encodeRgbaFramesToGifBytes(
  frames: GifFrameInput[],
  width: number,
  height: number,
  defaultDelayCs: number = 10
): Uint8Array {
  const safeW = Math.max(2, Math.min(4096, Math.round(width)));
  const safeH = Math.max(2, Math.min(4096, Math.round(height)));
  const { palette, mapRgb } = buildPalette256();
  const out: number[] = [];

  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const pushU16LE = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // GIF89a Header
  pushStr('GIF89a');
  // Logical Screen Descriptor
  pushU16LE(safeW);
  pushU16LE(safeH);
  out.push(0xf7); // Global Color Table Flag (1), Color Res (7), Sort (0), Size of GCT (7 -> 256 colors)
  out.push(0); // Background Color Index
  out.push(0); // Pixel Aspect Ratio
  for (let i = 0; i < palette.length; i++) {
    out.push(palette[i]);
  }

  // Netscape 2.0 Infinite Loop Application Extension
  out.push(0x21, 0xff, 11);
  pushStr('NETSCAPE2.0');
  out.push(3, 1, 0, 0, 0);

  const pixelCount = safeW * safeH;
  const indices = new Uint8Array(pixelCount);
  const sharedDict = new Int32Array(4096 * 256);

  for (const frame of frames) {
    const delayCs = Math.max(2, Math.round(frame.delayCs ?? defaultDelayCs));

    // Graphic Control Extension
    out.push(0x21, 0xf9, 4, 0x04);
    pushU16LE(delayCs);
    out.push(0, 0);

    // Image Descriptor
    out.push(0x2c);
    pushU16LE(0);
    pushU16LE(0);
    pushU16LE(safeW);
    pushU16LE(safeH);
    out.push(0);

    const rgba = frame.rgba;
    for (let p = 0; p < pixelCount; p++) {
      const off = p * 4;
      indices[p] = mapRgb(rgba[off] ?? 0, rgba[off + 1] ?? 0, rgba[off + 2] ?? 0);
    }

    const minCodeSize = 8;
    out.push(minCodeSize);
    const compressed = lzwCompressIndices(indices, minCodeSize, sharedDict);
    let pos = 0;
    while (pos < compressed.length) {
      const chunkLen = Math.min(255, compressed.length - pos);
      out.push(chunkLen);
      for (let i = 0; i < chunkLen; i++) {
        out.push(compressed[pos + i]);
      }
      pos += chunkLen;
    }
    out.push(0); // Block Terminator
  }

  out.push(0x3b); // GIF Trailer
  return Uint8Array.from(out);
}

export function encodeRgbaFramesToGifBlob(
  frames: GifFrameInput[],
  width: number,
  height: number,
  defaultDelayCs: number = 10
): Blob {
  const bytes = encodeRgbaFramesToGifBytes(frames, width, height, defaultDelayCs);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'image/gif' });
}
