/**
 * HSL/YCbCr chroma-key matte evaluation and luminance-preserving green/blue spill suppression for TDO-CUT.
 * Zero browser/DOM/Node-FS dependencies so it runs identically in Web Workers, Node tests, and main thread.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  /** Hue in [0, 360). */
  h: number;
  /** Saturation in [0, 1]. */
  s: number;
  /** Lightness in [0, 1]. */
  l: number;
}

export interface YCbCrColor {
  /** Luma in [0, 255]. */
  y: number;
  /** Blue-difference chroma centered at 128 ([0, 255]). */
  cb: number;
  /** Red-difference chroma centered at 128 ([0, 255]). */
  cr: number;
}

export interface ChromaKeyOptions {
  /** Target key color as '#RRGGBB' hex or RGB tuple (default '#00FF00'). */
  keyColor?: string | RgbColor;
  /** Inner distance cutoff below which pixels become fully transparent (0..1, default 0.32). */
  similarity?: number;
  /** Feather width above `similarity` for smooth alpha ramp (0..1, default 0.16). */
  smoothness?: number;
  /** Minimum HSL saturation required for keying to protect neutral grays/whites/blacks (0..1, default 0.18). */
  minSaturation?: number;
  /** Tolerance for dark shadow variations of the key color (0..1, default 0.65). */
  shadowTolerance?: number;
}

export interface ChromaPixelResult {
  /** Integer alpha in [0, 255]. */
  alpha: number;
  /** Normalized alpha in [0, 1]. */
  alphaNormalized: number;
  /** Combined YCbCr/HSL chroma distance from the key color in [0, 1]. */
  chromaDistance: number;
  /** Shortest circular hue difference in degrees [0, 180]. */
  hueDeltaDeg: number;
  /** True when pixel is partially or fully keyed (alpha < 255). */
  isKeyed: boolean;
}

export interface SpillSuppressionOptions {
  /** Spill suppression intensity in [0, 1] (default 0.85). */
  strength?: number;
  /** Target spill channel (default 'green'). */
  keyChannel?: 'green' | 'blue';
  /** Ceiling blend between average(otherTwo) (0) and max(otherTwo) (1) (default 0.5). */
  balance?: number;
  /** Compensate perceived luminance loss on suppressed pixels (default true). */
  preserveLuma?: boolean;
  /** Mutate input Uint8ClampedArray in place instead of allocating a copy (default false). */
  inPlace?: boolean;
}

export interface ApplyChromaKeyRgbaOptions extends ChromaKeyOptions {
  /** Also apply spill suppression on surviving edge/foreground pixels (default true). */
  suppressSpill?: boolean;
  spillStrength?: number;
  inPlace?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function normalizeChromaKeyColorHex(chromaColor?: string | null): string {
  const raw = String(chromaColor || '').trim().toLowerCase();
  if (!raw || raw === 'green') return '#00FF00';
  if (raw === 'blue') return '#0055FF';
  const parsed = parseKeyColor(raw);
  const toHex = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(parsed.r)}${toHex(parsed.g)}${toHex(parsed.b)}`;
}

export function parseKeyColor(keyColor: string | RgbColor | undefined): RgbColor {
  if (!keyColor) return { r: 0, g: 255, b: 0 };
  if (typeof keyColor !== 'string') {
    return {
      r: clampByte(keyColor.r),
      g: clampByte(keyColor.g),
      b: clampByte(keyColor.b),
    };
  }
  const clean = keyColor.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 0, g: 255, b: 0 };
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = clampByte(r) / 255;
  const gn = clampByte(g) / 255;
  const bn = clampByte(b) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  const d = max - min;

  if (d < 1e-6) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h *= 60;
  return { h: (h + 360) % 360, s, l };
}

/**
 * Converts 8-bit RGB to ITU-R BT.601 full-range YCbCr (Cb/Cr centered at 128).
 */
export function rgbToYCbCr(r: number, g: number, b: number): YCbCrColor {
  const rr = clampByte(r);
  const gg = clampByte(g);
  const bb = clampByte(b);
  const y = 0.299 * rr + 0.587 * gg + 0.114 * bb;
  const cb = 128 - 0.168736 * rr - 0.331264 * gg + 0.5 * bb;
  const cr = 128 + 0.5 * rr - 0.418688 * gg - 0.081312 * bb;
  return { y, cb, cr };
}

/**
 * Evaluates chroma-key matte alpha for a single RGB pixel using hybrid YCbCr chroma-angle + HSL distance.
 */
export function computeChromaAlphaPixel(
  r: number,
  g: number,
  b: number,
  options: ChromaKeyOptions = {}
): ChromaPixelResult {
  const key = parseKeyColor(options.keyColor);
  const similarity = clamp(Number.isFinite(options.similarity) ? options.similarity! : 0.32, 0.01, 0.95);
  const smoothness = clamp(Number.isFinite(options.smoothness) ? options.smoothness! : 0.16, 0, 0.8);
  const minSaturation = clamp(Number.isFinite(options.minSaturation) ? options.minSaturation! : 0.18, 0, 0.95);
  const shadowTolerance = clamp(Number.isFinite(options.shadowTolerance) ? options.shadowTolerance! : 0.65, 0, 1);

  const pxHsl = rgbToHsl(r, g, b);
  const keyHsl = rgbToHsl(key.r, key.g, key.b);

  const rawHueDiff = Math.abs(pxHsl.h - keyHsl.h);
  const hueDeltaDeg = rawHueDiff > 180 ? 360 - rawHueDiff : rawHueDiff;

  const pxYcc = rgbToYCbCr(r, g, b);
  const keyYcc = rgbToYCbCr(key.r, key.g, key.b);

  const pxCb = pxYcc.cb - 128;
  const pxCr = pxYcc.cr - 128;
  const keyCb = keyYcc.cb - 128;
  const keyCr = keyYcc.cr - 128;

  const pxMag = Math.hypot(pxCb, pxCr);
  const keyMag = Math.hypot(keyCb, keyCr);

  // Neutral grays/blacks/whites have near-zero saturation & chroma magnitude -> keep 100% opaque.
  if (pxHsl.s < minSaturation * 0.5 || pxMag < 6 || pxHsl.l < 0.03 || pxHsl.l > 0.97) {
    return {
      alpha: 255,
      alphaNormalized: 1,
      chromaDistance: 1,
      hueDeltaDeg: Math.round(hueDeltaDeg * 100) / 100,
      isKeyed: false,
    };
  }

  // Cosine similarity of (Cb, Cr) chroma vector stays invariant across shadows and highlights.
  const dot = pxCb * keyCb + pxCr * keyCr;
  const cosAngle = pxMag > 1e-6 && keyMag > 1e-6 ? clamp(dot / (pxMag * keyMag), -1, 1) : -1;
  const angularDist = (1 - cosAngle) * 0.5; // 0 = exact same chroma angle, 1 = opposite

  // Euclidean chroma distance normalized to max ~181, softened when shadowTolerance is high.
  const euclidChroma = Math.hypot(pxCb - keyCb, pxCr - keyCr) / 181.0;
  const hueNorm = hueDeltaDeg / 180;

  // Penalize low saturation near minSaturation smoothly so pastel skin/clothing doesn't pop.
  const satPenalty = pxHsl.s < minSaturation ? ((minSaturation - pxHsl.s) / Math.max(0.05, minSaturation)) * 0.65 : 0;

  // Blend shadow-invariant angular/hue distance with raw Euclidean YCbCr distance.
  const chromaWeight = 1 - shadowTolerance * 0.65;
  const chromaDistance = clamp(
    angularDist * 0.45 + hueNorm * 0.35 + euclidChroma * 0.45 * chromaWeight + satPenalty,
    0,
    1
  );

  const alphaNormalized = smoothstep(similarity, Math.min(1, similarity + smoothness), chromaDistance);
  const alpha = clampByte(alphaNormalized * 255);

  return {
    alpha,
    alphaNormalized: Math.round(alphaNormalized * 10000) / 10000,
    chromaDistance: Math.round(chromaDistance * 10000) / 10000,
    hueDeltaDeg: Math.round(hueDeltaDeg * 100) / 100,
    isKeyed: alpha < 255,
  };
}

/**
 * Suppresses green (or blue) color spill on an RGBA pixel buffer while preserving perceived foreground luminance.
 */
export function suppressGreenSpillRgba(
  rgba: Uint8ClampedArray | Uint8Array | ArrayLike<number>,
  options: SpillSuppressionOptions = {}
): Uint8ClampedArray {
  const len = rgba ? rgba.length : 0;
  if (len % 4 !== 0) {
    throw new RangeError(`RGBA buffer length must be a multiple of 4, got ${len}`);
  }

  const strength = clamp(Number.isFinite(options.strength) ? options.strength! : 0.85, 0, 1);
  const keyChannel = options.keyChannel ?? 'green';
  const balance = clamp(Number.isFinite(options.balance) ? options.balance! : 0.5, 0, 1);
  const preserveLuma = options.preserveLuma ?? true;

  const out =
    options.inPlace && rgba instanceof Uint8ClampedArray
      ? rgba
      : new Uint8ClampedArray(rgba);

  if (len === 0 || strength <= 0) return out;

  for (let i = 0; i < len; i += 4) {
    const a = out[i + 3];
    if (a === 0) continue;

    let r = out[i];
    let g = out[i + 1];
    let b = out[i + 2];

    if (keyChannel === 'green') {
      const avgOther = (r + b) * 0.5;
      const maxOther = Math.max(r, b);
      const limit = avgOther * (1 - balance) + maxOther * balance;
      if (g > limit) {
        const spill = (g - limit) * strength;
        g = g - spill;
        if (preserveLuma) {
          // Rec.709 green luma weight is ~0.7152; redistribute part of removed energy into R/B neutrally.
          const lumaComp = spill * 0.45;
          r = r + lumaComp * 0.6;
          b = b + lumaComp * 0.4;
        }
      }
    } else {
      const avgOther = (r + g) * 0.5;
      const maxOther = Math.max(r, g);
      const limit = avgOther * (1 - balance) + maxOther * balance;
      if (b > limit) {
        const spill = (b - limit) * strength;
        b = b - spill;
        if (preserveLuma) {
          const lumaComp = spill * 0.2;
          r = r + lumaComp * 0.5;
          g = g + lumaComp * 0.5;
        }
      }
    }

    out[i] = clampByte(r);
    out[i + 1] = clampByte(g);
    out[i + 2] = clampByte(b);
  }

  return out;
}

/**
 * Applies full chroma-key alpha matte extraction + optional spill suppression across an RGBA buffer.
 */
export function applyChromaKeyRgba(
  rgba: Uint8ClampedArray | Uint8Array | ArrayLike<number>,
  options: ApplyChromaKeyRgbaOptions = {}
): Uint8ClampedArray {
  const len = rgba ? rgba.length : 0;
  if (len % 4 !== 0) {
    throw new RangeError(`RGBA buffer length must be a multiple of 4, got ${len}`);
  }

  const out =
    options.inPlace && rgba instanceof Uint8ClampedArray
      ? rgba
      : new Uint8ClampedArray(rgba);

  if (len === 0) return out;

  const key = parseKeyColor(options.keyColor);
  const similarity = clamp(Number.isFinite(options.similarity) ? options.similarity! : 0.32, 0.01, 0.95);
  const smoothness = clamp(Number.isFinite(options.smoothness) ? options.smoothness! : 0.16, 0, 0.8);
  const minSaturation = clamp(Number.isFinite(options.minSaturation) ? options.minSaturation! : 0.18, 0, 0.95);
  const shadowTolerance = clamp(Number.isFinite(options.shadowTolerance) ? options.shadowTolerance! : 0.65, 0, 1);

  const keyHsl = rgbToHsl(key.r, key.g, key.b);
  const keyYcc = rgbToYCbCr(key.r, key.g, key.b);
  const keyCb = keyYcc.cb - 128;
  const keyCr = keyYcc.cr - 128;
  const keyMag = Math.hypot(keyCb, keyCr);
  const chromaWeight = 1 - shadowTolerance * 0.65;
  const smoothEdge1 = Math.min(1, similarity + smoothness);
  const halfMinSat = minSaturation * 0.5;
  const satDenom = Math.max(0.05, minSaturation);
  const keyChannel: 'green' | 'blue' | null =
    keyHsl.h >= 70 && keyHsl.h <= 170
      ? 'green'
      : keyHsl.h >= 195 && keyHsl.h <= 270
      ? 'blue'
      : null;

  for (let i = 0; i < len; i += 4) {
    const origA = out[i + 3];
    if (origA === 0) continue;

    const rr = out[i];
    const gg = out[i + 1];
    const bb = out[i + 2];

    const rn = rr / 255;
    const gn = gg / 255;
    const bn = bb / 255;
    const max = rn > gn ? (rn > bn ? rn : bn) : gn > bn ? gn : bn;
    const min = rn < gn ? (rn < bn ? rn : bn) : gn < bn ? gn : bn;
    const l = (max + min) * 0.5;
    const d = max - min;

    if (d < 1e-6 || l < 0.03 || l > 0.97) {
      continue;
    }

    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (s < halfMinSat) {
      continue;
    }

    const pxCb = -0.168736 * rr - 0.331264 * gg + 0.5 * bb;
    const pxCr = 0.5 * rr - 0.418688 * gg - 0.081312 * bb;
    const pxMag = Math.hypot(pxCb, pxCr);
    if (pxMag < 6) {
      continue;
    }

    let h = 0;
    if (max === rn) {
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
    } else if (max === gn) {
      h = (bn - rn) / d + 2;
    } else {
      h = (rn - gn) / d + 4;
    }
    h = (h * 60 + 360) % 360;

    const rawHueDiff = Math.abs(h - keyHsl.h);
    const hueDeltaDeg = rawHueDiff > 180 ? 360 - rawHueDiff : rawHueDiff;

    const dot = pxCb * keyCb + pxCr * keyCr;
    const cosAngle = pxMag > 1e-6 && keyMag > 1e-6 ? clamp(dot / (pxMag * keyMag), -1, 1) : -1;
    const angularDist = (1 - cosAngle) * 0.5;
    const euclidChroma = Math.hypot(pxCb - keyCb, pxCr - keyCr) / 181.0;
    const hueNorm = hueDeltaDeg / 180;
    const satPenalty = s < minSaturation ? ((minSaturation - s) / satDenom) * 0.65 : 0;

    const chromaDistance = clamp(
      angularDist * 0.45 + hueNorm * 0.35 + euclidChroma * 0.45 * chromaWeight + satPenalty,
      0,
      1
    );

    const alphaNormalized = smoothstep(similarity, smoothEdge1, chromaDistance);
    const alpha = clampByte(alphaNormalized * 255);
    out[i + 3] = clampByte((origA * alpha) / 255);
  }

  if (keyChannel && (options.suppressSpill ?? true)) {
    suppressGreenSpillRgba(out, {
      inPlace: true,
      keyChannel,
      strength: options.spillStrength ?? 0.85,
    });
  }

  return out;
}
