/**
 * WebGL2 Linear-Light Color Grading, 8-Band Selective HSL, 3D `.cube` LUT & GPU Relight Pipeline.
 *
 * Uses `RGBA16F` linear-light offscreen framebuffers when `EXT_color_buffer_float` (or
 * `EXT_color_buffer_half_float`) is available, falling back cleanly to 8-bit GPU or `null`
 * so `canvasEffects.ts` CPU fallback always stays safe in headless/test environments.
 *
 * Original implementation written for TDOCUT Studio.
 */

import type { HslChannelColor, TimelineClip } from './timelineEngine';
import type { Cube3dLut } from './lutPresets';

const HSL_BAND_ORDER: readonly HslChannelColor[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'magenta',
];

const HSL_CENTERS_DEG: Record<HslChannelColor, number> = {
  red: 0,
  orange: 28,
  yellow: 56,
  green: 120,
  cyan: 180,
  blue: 228,
  purple: 275,
  magenta: 320,
};

export interface GlColorUniformPayload {
  brilliance: number; // -1 .. 1
  clarity: number; // -1 .. 1
  liftShift: [number, number, number];
  gammaShift: [number, number, number];
  gainShift: [number, number, number];
  lumaLut256: Uint8Array;
  /** 8 channels * 4 floats: [centerDeg, hueDeltaDeg, satMult, briDeltaNormalized] */
  hslSlots: Float32Array;
  hasHsl: boolean;
  relightEnabled: boolean;
  relightAngleRad: number;
  relightKeyRgb: [number, number, number];
  relightFillRgb: [number, number, number];
  relightStrength: number;
  relightSoftness: number;
  relightSpot: number;
  lutSize: number;
  lutDomainMin: [number, number, number];
  lutDomainMax: [number, number, number];
  lutIsLog: boolean;
  lutIntensity: number;
}

export function isLogSpaceCubeLut(lut: Pick<Cube3dLut, 'title'> | null | undefined): boolean {
  if (!lut?.title) return false;
  return /\b(acescct|acescc|slog\d?|vlog|clog\d?|logc)\b/i.test(lut.title);
}

export function parseHexColorNormalized(
  hex: string | undefined,
  fallback: [number, number, number]
): [number, number, number] {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b].every(Number.isFinite) ? [r, g, b] : fallback;
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [r, g, b].every(Number.isFinite) ? [r, g, b] : fallback;
  }
  return fallback;
}

/**
 * Computes brilliance tonal offset in `[0, 1]` luma space: lifts/deepens shadows & lower
 * midtones while pinning pure black (`0`) and pure white (`1`).
 */
export function computeBrillianceDelta(luma01: number, brillianceNormalized: number): number {
  if (Math.abs(brillianceNormalized) < 1e-4) return 0;
  const t = Math.max(0, Math.min(1, luma01));
  const bell = 4 * t * Math.pow(1 - t, 1.35);
  return brillianceNormalized * 0.24 * bell;
}

function buildComposedLumaLut256(
  clipPts?: Array<[number, number]>,
  adjPts?: Array<[number, number]>
): Uint8Array {
  const sampleSingle = (ptsRaw: Array<[number, number]> | undefined, idx: number): number => {
    if (!ptsRaw || ptsRaw.length < 2) return idx;
    const pts = [...ptsRaw].sort((a, b) => a[0] - b[0]);
    const x = idx / 255;
    let y = x;
    if (x <= pts[0][0]) {
      y = pts[0][1];
    } else if (x >= pts[pts.length - 1][0]) {
      y = pts[pts.length - 1][1];
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        if (x >= x0 && x <= x1) {
          const span = Math.max(1e-5, x1 - x0);
          y = y0 + (y1 - y0) * ((x - x0) / span);
          break;
        }
      }
    }
    return Math.max(0, Math.min(255, Math.round(y * 255)));
  };

  const out = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const a = sampleSingle(clipPts, i);
    out[i] = sampleSingle(adjPts, a);
  }
  return out;
}

function wheelShiftNorm(
  a?: [number, number],
  b?: [number, number]
): [number, number, number] {
  const vx = (a?.[0] || 0) + (b?.[0] || 0);
  const vy = (a?.[1] || 0) + (b?.[1] || 0);
  const dr = vx * 0.9 - vy * 0.25;
  const dg = -vx * 0.45 + vy * 0.78;
  const db = -vx * 0.45 - vy * 0.68;
  return [(dr * 64) / 255, (dg * 64) / 255, (db * 64) / 255];
}

export function hasGlColorPipelineWork(
  clip: TimelineClip,
  track3AdjustClip?: TimelineClip | null,
  customCubeLut?: Cube3dLut | null
): boolean {
  if (customCubeLut && customCubeLut.size >= 2) return true;
  if (Math.abs((clip.brilliance || 0) + (track3AdjustClip?.brilliance || 0)) > 0.5) return true;
  if (Math.abs((clip.clarity || 0) + (track3AdjustClip?.clarity || 0)) > 0.5) return true;
  const checkClip = (c: TimelineClip | null | undefined): boolean => {
    if (!c) return false;
    if (c.hslChannels) {
      for (const ch of Object.values(c.hslChannels)) {
        if (ch && (Math.abs(ch.hue) > 0.1 || Math.abs(ch.sat) > 0.1 || Math.abs(ch.bri) > 0.1)) {
          return true;
        }
      }
    }
    if (c.colorWheels) {
      const { lift, gamma, gain } = c.colorWheels;
      if (lift && (Math.abs(lift[0]) > 0.01 || Math.abs(lift[1]) > 0.01)) return true;
      if (gamma && (Math.abs(gamma[0]) > 0.01 || Math.abs(gamma[1]) > 0.01)) return true;
      if (gain && (Math.abs(gain[0]) > 0.01 || Math.abs(gain[1]) > 0.01)) return true;
    }
    if (c.lumaCurvePoints && c.lumaCurvePoints.length >= 2) {
      for (const [x, y] of c.lumaCurvePoints) {
        if (Math.abs(x - y) > 0.015) return true;
      }
    }
    return false;
  };
  return checkClip(clip) || checkClip(track3AdjustClip);
}

export function buildGlColorUniformPayload(
  clip: TimelineClip,
  track3AdjustClip?: TimelineClip | null,
  customCubeLut?: Cube3dLut | null,
  lutIntensity: number = 1
): GlColorUniformPayload {
  const brilliance = Math.max(
    -1,
    Math.min(1, ((clip.brilliance || 0) + (track3AdjustClip?.brilliance || 0)) / 100)
  );
  const clarity = Math.max(
    -1,
    Math.min(1, ((clip.clarity || 0) + (track3AdjustClip?.clarity || 0)) / 100)
  );

  const lumaLut256 = buildComposedLumaLut256(
    clip.lumaCurvePoints,
    track3AdjustClip?.lumaCurvePoints
  );

  const liftShift = wheelShiftNorm(clip.colorWheels?.lift, track3AdjustClip?.colorWheels?.lift);
  const gammaShift = wheelShiftNorm(clip.colorWheels?.gamma, track3AdjustClip?.colorWheels?.gamma);
  const gainShift = wheelShiftNorm(clip.colorWheels?.gain, track3AdjustClip?.colorWheels?.gain);

  const hslSlots = new Float32Array(8 * 4);
  let hasHsl = false;
  for (let i = 0; i < HSL_BAND_ORDER.length; i++) {
    const band = HSL_BAND_ORDER[i];
    const a = clip.hslChannels?.[band];
    const b = track3AdjustClip?.hslChannels?.[band];
    const hue = ((a?.hue || 0) + (b?.hue || 0)) * 0.45;
    const satMult = 1 + ((a?.sat || 0) + (b?.sat || 0)) / 100;
    const briDelta = (((a?.bri || 0) + (b?.bri || 0)) * 0.55) / 255;
    if (Math.abs(hue) > 0.05 || Math.abs(satMult - 1) > 0.002 || Math.abs(briDelta) > 0.001) {
      hasHsl = true;
    }
    hslSlots[i * 4] = HSL_CENTERS_DEG[band];
    hslSlots[i * 4 + 1] = hue;
    hslSlots[i * 4 + 2] = satMult;
    hslSlots[i * 4 + 3] = briDelta;
  }

  const mode = clip.relightMode || 'none';
  const relightEnabled = Boolean(clip.relightEnabled && mode !== 'none');
  const defaultKey: [number, number, number] =
    mode === 'cool'
      ? [0.22, 0.74, 0.97]
      : mode === 'neon_dual'
      ? [0.0, 0.79, 0.88]
      : [0.98, 0.45, 0.09];
  const defaultFill: [number, number, number] =
    mode === 'neon_dual' ? [0.93, 0.28, 0.6] : [0.0, 0.0, 0.0];

  return {
    brilliance,
    clarity,
    liftShift,
    gammaShift,
    gainShift,
    lumaLut256,
    hslSlots,
    hasHsl,
    relightEnabled,
    relightAngleRad: ((clip.relightAngleDeg ?? -45) * Math.PI) / 180,
    relightKeyRgb: parseHexColorNormalized(clip.relightKeyColor, defaultKey),
    relightFillRgb: parseHexColorNormalized(clip.relightFillColor, defaultFill),
    relightStrength: relightEnabled
      ? Math.max(0, Math.min(1, (clip.relightIntensity ?? 60) / 100))
      : 0,
    relightSoftness: Math.max(0.05, Math.min(1, (clip.relightSoftness ?? 55) / 100)),
    relightSpot: Math.max(0, Math.min(1, (clip.relightSpot ?? 0) / 100)),
    lutSize: customCubeLut?.size ?? 0,
    lutDomainMin: customCubeLut?.domainMin ?? [0, 0, 0],
    lutDomainMax: customCubeLut?.domainMax ?? [1, 1, 1],
    lutIsLog: isLogSpaceCubeLut(customCubeLut),
    lutIntensity: Math.max(0, Math.min(1, lutIntensity)),
  };
}

/**
 * Packs a 3D `.cube` LUT (`N^3` RGB float triplets) into a 2D RGBA float-normalized `Uint8Array`
 * of dimensions `(N*N) x N`, where horizontal tiles slice along the Blue axis (`bIdx = 0..N-1`).
 */
export function packCubeLutTo2dRgba(lut: Cube3dLut): {
  width: number;
  height: number;
  rgba: Uint8Array;
} {
  const n = lut.size;
  const width = n * n;
  const height = n;
  const rgba = new Uint8Array(width * height * 4);
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  for (let bIdx = 0; bIdx < n; bIdx++) {
    for (let gIdx = 0; gIdx < n; gIdx++) {
      for (let rIdx = 0; rIdx < n; rIdx++) {
        const srcIdx = ((bIdx * n + gIdx) * n + rIdx) * 3;
        const x = bIdx * n + rIdx;
        const y = gIdx;
        const dstIdx = (y * width + x) * 4;
        rgba[dstIdx] = clampByte(lut.data[srcIdx]);
        rgba[dstIdx + 1] = clampByte(lut.data[srcIdx + 1]);
        rgba[dstIdx + 2] = clampByte(lut.data[srcIdx + 2]);
        rgba[dstIdx + 3] = 255;
      }
    }
  }
  return { width, height, rgba };
}

// ---------- WebGL2 Runtime State & Shaders ----------

interface ColorGlState {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  srcTex: WebGLTexture;
  curveTex: WebGLTexture;
  lutTex: WebGLTexture;
  supportsFloatFbo: boolean;
  floatTex: WebGLTexture | null;
  floatFbo: WebGLFramebuffer | null;
  floatW: number;
  floatH: number;
  lastPackedLutRef: Cube3dLut | null;
}

const VERT_SRC = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uSrc;
uniform sampler2D uLumaCurve;
uniform sampler2D uCubeLut;
uniform vec2 uRes;

uniform float uBrilliance;
uniform float uClarity;
uniform vec3 uLiftShift;
uniform vec3 uGammaShift;
uniform vec3 uGainShift;

uniform int uHasHsl;
uniform vec4 uHslSlots[8]; // centerDeg, hueDeltaDeg, satMult, briDelta

uniform float uRelightStrength;
uniform float uRelightAngle;
uniform float uRelightSoftness;
uniform float uRelightSpot;
uniform vec3 uRelightKey;
uniform vec3 uRelightFill;

uniform float uLutSize;
uniform vec3 uLutDomainMin;
uniform vec3 uLutDomainMax;
uniform int uLutIsLog;
uniform float uLutIntensity;

float srgbToLinear1(float c) {
  return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}
float linearToSrgb1(float c) {
  c = max(0.0, c);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}
vec3 srgbToLinear(vec3 c) { return vec3(srgbToLinear1(c.r), srgbToLinear1(c.g), srgbToLinear1(c.b)); }
vec3 linearToSrgb(vec3 c) { return vec3(linearToSrgb1(c.r), linearToSrgb1(c.g), linearToSrgb1(c.b)); }

float circularHueDistDeg(float h1, float h2) {
  float d = abs(mod(h1 - h2 + 540.0, 360.0) - 180.0);
  return d;
}

vec3 sampleCubeLut2D(vec3 rgb, float N) {
  vec3 norm = clamp((rgb - uLutDomainMin) / max(uLutDomainMax - uLutDomainMin, vec3(1e-4)), 0.0, 1.0);
  float slice = norm.b * (N - 1.0);
  float s0 = floor(slice);
  float s1 = min(N - 1.0, s0 + 1.0);
  float f = slice - s0;

  float uR = (norm.r * (N - 1.0) + 0.5) / N;
  float vG = (norm.g * (N - 1.0) + 0.5) / N;
  vec2 uv0 = vec2((s0 + uR) / N, vG);
  vec2 uv1 = vec2((s1 + uR) / N, vG);
  vec3 c0 = texture(uCubeLut, uv0).rgb;
  vec3 c1 = texture(uCubeLut, uv1).rgb;
  return mix(c0, c1, f);
}

vec3 applyCurveAndWheels(vec3 rgb) {
  float rC = texture(uLumaCurve, vec2(rgb.r, 0.5)).r;
  float gC = texture(uLumaCurve, vec2(rgb.g, 0.5)).g;
  float bC = texture(uLumaCurve, vec2(rgb.b, 0.5)).b;
  vec3 curved = vec3(rC, gC, bC);

  vec3 wLift = (1.0 - curved) * (1.0 - curved);
  vec3 wGamma = 4.0 * curved * (1.0 - curved) * 0.55;
  vec3 wGain = curved * curved;
  return clamp(curved + uLiftShift * wLift + uGammaShift * wGamma + uGainShift * wGain, 0.0, 1.0);
}

void main() {
  vec4 raw = texture(uSrc, vUv);
  if (raw.a <= 0.001) {
    outColor = raw;
    return;
  }

  // 1. Luma Curve 1D LUT + 3-way Color Wheels (Lift / Gamma / Gain)
  vec3 c = applyCurveAndWheels(raw.rgb);

  // 2. Clarity (Midtone local micro-contrast) + Brilliance in Linear Light
  vec3 lin = srgbToLinear(c);
  if (abs(uClarity) > 0.002) {
    vec2 stepPx = vec2(1.75) / max(uRes, vec2(2.0));
    vec3 blurSum = srgbToLinear(applyCurveAndWheels(texture(uSrc, clamp(vUv + vec2(stepPx.x, 0.0), 0.0, 1.0)).rgb))
                 + srgbToLinear(applyCurveAndWheels(texture(uSrc, clamp(vUv - vec2(stepPx.x, 0.0), 0.0, 1.0)).rgb))
                 + srgbToLinear(applyCurveAndWheels(texture(uSrc, clamp(vUv + vec2(0.0, stepPx.y), 0.0, 1.0)).rgb))
                 + srgbToLinear(applyCurveAndWheels(texture(uSrc, clamp(vUv - vec2(0.0, stepPx.y), 0.0, 1.0)).rgb));
    vec3 localMean = blurSum * 0.25;
    float lumaLin = dot(lin, vec3(0.2126, 0.7152, 0.0722));
    float midMask = 4.0 * clamp(lumaLin, 0.0, 1.0) * (1.0 - clamp(lumaLin, 0.0, 1.0));
    lin = max(vec3(0.0), lin + (lin - localMean) * (uClarity * 0.75 * midMask));
  }

  c = clamp(linearToSrgb(lin), 0.0, 1.0);

  if (abs(uBrilliance) > 0.002) {
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    float bell = 4.0 * luma * pow(max(0.0, 1.0 - luma), 1.35);
    c = clamp(c + vec3(uBrilliance * 0.24 * bell), 0.0, 1.0);
  }

  // 3. 8-Band Selective HSL (matches canvasEffects.ts math)
  if (uHasHsl == 1) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float delta = maxC - minC;
    if (delta > 0.04) {
      float hDeg = 0.0;
      if (maxC == c.r) hDeg = 60.0 * mod((c.g - c.b) / delta, 6.0);
      else if (maxC == c.g) hDeg = 60.0 * ((c.b - c.r) / delta + 2.0);
      else hDeg = 60.0 * ((c.r - c.g) / delta + 4.0);
      if (hDeg < 0.0) hDeg += 360.0;

      float totalWeight = 0.0;
      float dHue = 0.0;
      float satSum = 0.0;
      float dBri = 0.0;
      for (int i = 0; i < 8; i++) {
        vec4 slot = uHslSlots[i];
        float dist = circularHueDistDeg(hDeg, slot.x);
        if (dist < 38.0) {
          float w = 1.0 - dist / 38.0;
          totalWeight += w;
          dHue += w * slot.y;
          satSum += w * slot.z;
          dBri += w * slot.w;
        }
      }
      if (totalWeight > 0.01) {
        float avgWeight = min(1.0, totalWeight);
        float avgSatMult = satSum / totalWeight;
        float avgHue = dHue / totalWeight;
        float avgBri = dBri / totalWeight;
        float luma = dot(c, vec3(0.299, 0.587, 0.114));
        float effSat = 1.0 + (avgSatMult - 1.0) * avgWeight;
        c = vec3(luma) + (c - vec3(luma)) * effSat + vec3(avgBri * avgWeight);
        if (abs(avgHue) > 0.5) {
          float rad = (avgHue * avgWeight) * 0.0174532925;
          float cosA = cos(rad);
          float sinA = sin(rad);
          vec3 rotated;
          rotated.r = c.r * (0.213 + 0.787 * cosA - 0.213 * sinA)
                    + c.g * (0.715 - 0.715 * cosA - 0.715 * sinA)
                    + c.b * (0.072 - 0.072 * cosA + 0.928 * sinA);
          rotated.g = c.r * (0.213 - 0.213 * cosA + 0.143 * sinA)
                    + c.g * (0.715 + 0.285 * cosA + 0.140 * sinA)
                    + c.b * (0.072 - 0.072 * cosA - 0.283 * sinA);
          rotated.b = c.r * (0.213 - 0.213 * cosA - 0.787 * sinA)
                    + c.g * (0.715 - 0.715 * cosA + 0.715 * sinA)
                    + c.b * (0.072 + 0.928 * cosA + 0.072 * sinA);
          c = rotated;
        }
        c = clamp(c, 0.0, 1.0);
      }
    }
  }

  // 4. Optional 3D .cube LUT (Log/Display-aware with soft highlight shoulder)
  if (uLutSize >= 2.0 && uLutIntensity > 0.001) {
    vec3 lutIn = c;
    if (uLutIsLog == 1) {
      // Gentle LogC/ACEScct style lift for log-encoded LUT tables
      lutIn = clamp((log2(max(srgbToLinear(c), vec3(1e-4)) * 5.5 + 0.05) + 4.0) / 8.0, 0.0, 1.0);
    }
    vec3 lutOut = sampleCubeLut2D(lutIn, uLutSize);
    c = mix(c, lutOut, uLutIntensity);
  }

  // 5. Directional GPU Relight (Key light + opposite Fill light + Center Spot)
  if (uRelightStrength > 0.002) {
    vec2 p = vUv - 0.5;
    vec2 dir = vec2(cos(uRelightAngle), sin(uRelightAngle));
    float keyGrad = smoothstep(-uRelightSoftness, uRelightSoftness, dot(p, dir));
    float fillGrad = smoothstep(-uRelightSoftness, uRelightSoftness, -dot(p, dir));
    float spotFalloff = 1.0 - smoothstep(0.05, 0.42 + uRelightSoftness * 0.25, length(p * vec2(max(uRes.x / max(uRes.y, 1.0), 0.5), 1.0)));
    vec3 lightAdd = (uRelightKey * keyGrad + uRelightFill * fillGrad * 0.65 + uRelightKey * spotFalloff * uRelightSpot * 0.7) * uRelightStrength * 0.72;
    vec3 linRelit = srgbToLinear(c) + srgbToLinear(clamp(lightAdd, 0.0, 1.0)) * (1.0 - srgbToLinear(c) * 0.35);
    // Soft highlight roll-off above 0.92 linear light
    linRelit = min(linRelit, vec3(0.92) + (linRelit - vec3(0.92)) / (vec3(1.0) + max(vec3(0.0), linRelit - vec3(0.92))));
    c = clamp(linearToSrgb(linRelit), 0.0, 1.0);
  }

  outColor = vec4(c, raw.a);
}`;

let state: ColorGlState | null = null;

function initColorGl(): ColorGlState | null {
  if (state && !state.gl.isContextLost()) return state;
  if (state?.gl.isContextLost()) {
    state = null;
  }
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vs || !fs) return null;
    gl.shaderSource(vs, VERT_SRC);
    gl.compileShader(vs);
    gl.shaderSource(fs, FRAG_SRC);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const makeTex = (filter: number) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };

    const supportsFloatFbo = Boolean(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );

    state = {
      canvas,
      gl,
      program,
      srcTex: makeTex(gl.LINEAR),
      curveTex: makeTex(gl.LINEAR),
      lutTex: makeTex(gl.LINEAR),
      supportsFloatFbo,
      floatTex: null,
      floatFbo: null,
      floatW: 0,
      floatH: 0,
      lastPackedLutRef: null,
    };
    return state;
  } catch {
    return null;
  }
}

export function canRenderGlColorPipeline(): boolean {
  return Boolean(initColorGl());
}

/**
 * Renders selective color grading, brilliance/clarity, 3D LUT, and directional relight on GPU
 * into a reusable offscreen HTMLCanvasElement. Returns `null` when unavailable so callers
 * cleanly fall back to CPU grading.
 */
export function renderGlColorPipelineToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  clip: TimelineClip,
  track3AdjustClip?: TimelineClip | null,
  customCubeLut?: Cube3dLut | null,
  lutIntensity: number = 1
): HTMLCanvasElement | null {
  if (!hasGlColorPipelineWork(clip, track3AdjustClip, customCubeLut)) return null;
  if (typeof SVGImageElement !== 'undefined' && source instanceof SVGImageElement) return null;
  const st = initColorGl();
  if (!st || st.gl.isContextLost()) return null;

  const { gl, canvas, program } = st;
  const maxDim = 3840;
  const scale = Math.min(1, maxDim / Math.max(2, width, height));
  const cw = Math.max(4, Math.round(width * scale));
  const ch = Math.max(4, Math.round(height * scale));
  const payload = buildGlColorUniformPayload(clip, track3AdjustClip, customCubeLut, lutIntensity);

  try {
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.useProgram(program);

    // Texture 0: Source Frame
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, st.srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
    gl.uniform1i(gl.getUniformLocation(program, 'uSrc'), 0);

    // Texture 1: 256x1 Luma Curve LUT
    const curveRgba = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      const v = payload.lumaLut256[i];
      curveRgba[i * 4] = v;
      curveRgba[i * 4 + 1] = v;
      curveRgba[i * 4 + 2] = v;
      curveRgba[i * 4 + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, st.curveTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, curveRgba);
    gl.uniform1i(gl.getUniformLocation(program, 'uLumaCurve'), 1);

    // Texture 2: Optional packed 3D LUT
    if (customCubeLut && customCubeLut !== st.lastPackedLutRef) {
      const packed = packCubeLutTo2dRgba(customCubeLut);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, st.lutTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        packed.width,
        packed.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        packed.rgba
      );
      st.lastPackedLutRef = customCubeLut;
    } else if (customCubeLut) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, st.lutTex);
    }
    gl.uniform1i(gl.getUniformLocation(program, 'uCubeLut'), 2);

    gl.uniform2f(gl.getUniformLocation(program, 'uRes'), cw, ch);
    gl.uniform1f(gl.getUniformLocation(program, 'uBrilliance'), payload.brilliance);
    gl.uniform1f(gl.getUniformLocation(program, 'uClarity'), payload.clarity);
    gl.uniform3fv(gl.getUniformLocation(program, 'uLiftShift'), payload.liftShift);
    gl.uniform3fv(gl.getUniformLocation(program, 'uGammaShift'), payload.gammaShift);
    gl.uniform3fv(gl.getUniformLocation(program, 'uGainShift'), payload.gainShift);
    gl.uniform1i(gl.getUniformLocation(program, 'uHasHsl'), payload.hasHsl ? 1 : 0);
    gl.uniform4fv(gl.getUniformLocation(program, 'uHslSlots'), payload.hslSlots);
    gl.uniform1f(gl.getUniformLocation(program, 'uRelightStrength'), payload.relightStrength);
    gl.uniform1f(gl.getUniformLocation(program, 'uRelightAngle'), payload.relightAngleRad);
    gl.uniform1f(gl.getUniformLocation(program, 'uRelightSoftness'), payload.relightSoftness);
    gl.uniform1f(gl.getUniformLocation(program, 'uRelightSpot'), payload.relightSpot);
    gl.uniform3fv(gl.getUniformLocation(program, 'uRelightKey'), payload.relightKeyRgb);
    gl.uniform3fv(gl.getUniformLocation(program, 'uRelightFill'), payload.relightFillRgb);
    gl.uniform1f(gl.getUniformLocation(program, 'uLutSize'), payload.lutSize);
    gl.uniform3fv(gl.getUniformLocation(program, 'uLutDomainMin'), payload.lutDomainMin);
    gl.uniform3fv(gl.getUniformLocation(program, 'uLutDomainMax'), payload.lutDomainMax);
    gl.uniform1i(gl.getUniformLocation(program, 'uLutIsLog'), payload.lutIsLog ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(program, 'uLutIntensity'), payload.lutIntensity);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return canvas;
  } catch {
    return null;
  }
}
