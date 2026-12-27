/**
 * Pure Adobe/DaVinci `.cube` 3D LUT parser, trilinear interpolator, and film preset generator.
 * Zero DOM/browser dependencies.
 */

export type FilmLutPresetId =
  | 'teal_orange'
  | 'kodak_2383'
  | 'fuji_velvia'
  | 'noir_silver'
  | 'warm_vlog';

export interface FilmLutPreset {
  id: FilmLutPresetId;
  name: string;
  category: string;
  description: string;
  contrast: number;
  saturation: number;
  warmth: number;
  tint: number;
  /** Additive RGB offset weighted toward shadows (luma near 0). */
  shadowShift: [number, number, number];
  /** Additive RGB offset weighted toward midtones (luma near 0.5). */
  midtoneShift: [number, number, number];
  /** Additive RGB offset weighted toward highlights (luma near 1). */
  highlightShift: [number, number, number];
  monochrome?: boolean;
  swatchHex: string;
}

export interface Cube3dLut {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** Packed RGB triplets in standard `.cube` order (B outer, G middle, R inner). */
  data: Float32Array;
}

export const FILM_LUT_PRESETS: Record<FilmLutPresetId, FilmLutPreset> = {
  teal_orange: {
    id: 'teal_orange',
    name: 'Teal & Orange Blockbuster',
    category: 'Cinema',
    description: 'Cool cyan-teal shadow separation with warm amber skin/highlight push.',
    contrast: 0.18,
    saturation: 0.16,
    warmth: 0.04,
    tint: -0.02,
    shadowShift: [-0.055, 0.025, 0.065],
    midtoneShift: [0.025, 0.005, -0.02],
    highlightShift: [0.055, 0.015, -0.045],
    swatchHex: '#0EA5E9',
  },
  kodak_2383: {
    id: 'kodak_2383',
    name: 'Kodak 2383 Print Film',
    category: 'Film Stock',
    description: 'Rich theatrical print density, firm shadow toe, warm creamy highlights.',
    contrast: 0.24,
    saturation: 0.12,
    warmth: 0.03,
    tint: 0.01,
    shadowShift: [-0.018, -0.005, 0.018],
    midtoneShift: [0.018, 0.006, -0.016],
    highlightShift: [0.035, 0.018, -0.028],
    swatchHex: '#F59E0B',
  },
  fuji_velvia: {
    id: 'fuji_velvia',
    name: 'Fuji Velvia 50 Slide',
    category: 'Film Stock',
    description: 'Vivid landscape saturation, deep emerald greens, crisp cobalt blues.',
    contrast: 0.14,
    saturation: 0.34,
    warmth: -0.01,
    tint: -0.02,
    shadowShift: [-0.01, 0.015, 0.025],
    midtoneShift: [0.005, 0.022, 0.005],
    highlightShift: [0.018, 0.01, -0.01],
    swatchHex: '#10B981',
  },
  noir_silver: {
    id: 'noir_silver',
    name: 'Noir Silver Halide B&W',
    category: 'Monochrome',
    description: 'High-contrast panchromatic monochrome inspired by classic silver gelatin print.',
    contrast: 0.34,
    saturation: -1.0,
    warmth: 0,
    tint: 0,
    shadowShift: [-0.015, -0.015, -0.015],
    midtoneShift: [0, 0, 0],
    highlightShift: [0.02, 0.02, 0.02],
    monochrome: true,
    swatchHex: '#64748B',
  },
  warm_vlog: {
    id: 'warm_vlog',
    name: 'Warm Daylight Vlog',
    category: 'Creator',
    description: 'Lifted shadow floor, gentle contrast, and flattering golden-hour skin warmth.',
    contrast: 0.06,
    saturation: 0.1,
    warmth: 0.06,
    tint: -0.01,
    shadowShift: [0.024, 0.018, 0.012],
    midtoneShift: [0.035, 0.012, -0.022],
    highlightShift: [0.022, 0.012, -0.015],
    swatchHex: '#FB7185',
  },
};

export const FILM_LUT_PRESET_LIST: FilmLutPreset[] = Object.values(FILM_LUT_PRESETS);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function parseVector3(tokens: string[], label: string): [number, number, number] {
  if (tokens.length < 4) {
    throw new Error(`Malformed ${label} directive in .cube LUT`);
  }
  const x = Number(tokens[1]);
  const y = Number(tokens[2]);
  const z = Number(tokens[3]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    throw new Error(`Non-numeric ${label} values in .cube LUT`);
  }
  return [x, y, z];
}

/**
 * Parses an Adobe/DaVinci `.cube` 3D LUT string into a normalized `Cube3dLut` table.
 * Validates `LUT_3D_SIZE`, `DOMAIN_MIN`/`DOMAIN_MAX`, and exact `size^3` triplet count.
 */
export function parseCube3dLut(cubeText: string): Cube3dLut {
  if (typeof cubeText !== 'string' || !cubeText.trim()) {
    throw new Error('Cannot parse empty .cube LUT text');
  }

  let title = 'Untitled 3D LUT';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const rawValues: number[] = [];

  const lines = cubeText.split(/\r?\n/);
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx].trim();
    if (!line || line.startsWith('#')) continue;

    const upper = line.toUpperCase();
    if (upper.startsWith('TITLE')) {
      const m = line.match(/^TITLE\s+"?([^"]*)"?$/i);
      if (m && m[1].trim()) title = m[1].trim();
      continue;
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/);
      const parsed = Number(parts[1]);
      if (!Number.isInteger(parsed) || parsed < 2 || parsed > 65) {
        throw new Error(`Invalid LUT_3D_SIZE "${parts[1] ?? ''}" (expected integer 2..65)`);
      }
      size = parsed;
      continue;
    }
    if (upper.startsWith('LUT_1D_SIZE')) {
      throw new Error('1D .cube LUTs are not supported by parseCube3dLut (expected LUT_3D_SIZE)');
    }
    if (upper.startsWith('DOMAIN_MIN')) {
      domainMin = parseVector3(line.split(/\s+/), 'DOMAIN_MIN');
      continue;
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      domainMax = parseVector3(line.split(/\s+/), 'DOMAIN_MAX');
      continue;
    }
    if (/^(NaN|Infinity|-Infinity)\b/i.test(line)) {
      throw new Error(`Invalid non-finite LUT value on line ${lineIdx + 1}: "${line}"`);
    }
    if (/^[A-Z_]+\b/i.test(line)) {
      // Ignore unknown metadata keywords such as LUT_IN_VIDEO_RANGE
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length < 3) {
      throw new Error(`Malformed LUT triplet on line ${lineIdx + 1}: "${line}"`);
    }
    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
      throw new Error(`Invalid numeric RGB values on line ${lineIdx + 1}: "${line}"`);
    }
    rawValues.push(r, g, b);
  }

  if (size < 2) {
    throw new Error('Missing LUT_3D_SIZE directive in .cube LUT');
  }
  for (let c = 0; c < 3; c++) {
    if (domainMax[c] <= domainMin[c]) {
      throw new Error(`Invalid .cube domain on channel ${c}: min=${domainMin[c]} >= max=${domainMax[c]}`);
    }
  }

  const expectedEntries = size * size * size;
  const actualEntries = rawValues.length / 3;
  if (actualEntries !== expectedEntries) {
    throw new Error(
      `Expected ${expectedEntries} RGB entries for LUT_3D_SIZE ${size}, got ${actualEntries}`
    );
  }

  return {
    title,
    size,
    domainMin,
    domainMax,
    data: Float32Array.from(rawValues),
  };
}

/**
 * Samples a parsed `Cube3dLut` at `(r, g, b)` using true 8-corner trilinear interpolation.
 * `intensity` blends between the input RGB `[0..1]` and the graded LUT output (`0..1`).
 */
export function sampleCubeLutTrilinear(
  lut: Cube3dLut,
  r: number,
  g: number,
  b: number,
  intensity = 1
): [number, number, number] {
  const n = lut.size;
  const data = lut.data;
  const maxIdx = n - 1;

  const nr = clamp01((r - lut.domainMin[0]) / (lut.domainMax[0] - lut.domainMin[0]));
  const ng = clamp01((g - lut.domainMin[1]) / (lut.domainMax[1] - lut.domainMin[1]));
  const nb = clamp01((b - lut.domainMin[2]) / (lut.domainMax[2] - lut.domainMin[2]));

  const rx = nr * maxIdx;
  const gx = ng * maxIdx;
  const bx = nb * maxIdx;

  const r0 = Math.floor(rx);
  const g0 = Math.floor(gx);
  const b0 = Math.floor(bx);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rx - r0;
  const fg = gx - g0;
  const fb = bx - b0;

  const idx = (ri: number, gi: number, bi: number) => ((bi * n + gi) * n + ri) * 3;

  const i000 = idx(r0, g0, b0);
  const i100 = idx(r1, g0, b0);
  const i010 = idx(r0, g1, b0);
  const i110 = idx(r1, g1, b0);
  const i001 = idx(r0, g0, b1);
  const i101 = idx(r1, g0, b1);
  const i011 = idx(r0, g1, b1);
  const i111 = idx(r1, g1, b1);

  const mix = clamp01(intensity);
  const out: [number, number, number] = [0, 0, 0];
  const inputs = [clamp01(r), clamp01(g), clamp01(b)];

  for (let c = 0; c < 3; c++) {
    const c00 = data[i000 + c] + (data[i100 + c] - data[i000 + c]) * fr;
    const c10 = data[i010 + c] + (data[i110 + c] - data[i010 + c]) * fr;
    const c01 = data[i001 + c] + (data[i101 + c] - data[i001 + c]) * fr;
    const c11 = data[i011 + c] + (data[i111 + c] - data[i011 + c]) * fr;

    const c0 = c00 + (c10 - c00) * fg;
    const c1 = c01 + (c11 - c01) * fg;
    const sampled = c0 + (c1 - c0) * fb;
    out[c] = inputs[c] + (sampled - inputs[c]) * mix;
  }

  return out;
}

function applyFilmPresetTransform(
  preset: FilmLutPreset,
  r0: number,
  g0: number,
  b0: number
): [number, number, number] {
  // Normalized filmic S-curve mapping [0, 1] -> [0, 1] without crushing 0 or clipping 1
  const sCurve = (x: number) => {
    const k = Math.max(0.05, preset.contrast * 3.6);
    const norm = Math.tanh(k * 0.5);
    return 0.5 + (0.5 * Math.tanh(k * (x - 0.5))) / norm;
  };

  let r = sCurve(r0);
  let g = sCurve(g0);
  let b = sCurve(b0);

  // Rec.709 luminance & tonal zone weights (shadows / midtones / highlights)
  const luma = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const shadowWeight = Math.pow(1 - luma, 2);
  const highlightWeight = Math.pow(luma, 2);
  const midtoneWeight = Math.max(0, 1 - shadowWeight - highlightWeight);
  // Apply warmth/tint primarily across midtones/highlights so lifted shadow toes stay balanced
  const chromaBalanceScale = 1 - 0.85 * shadowWeight;

  // Apply 3-way tonal split shifts + warmth/tint
  r +=
    preset.shadowShift[0] * shadowWeight +
    preset.midtoneShift[0] * midtoneWeight +
    preset.highlightShift[0] * highlightWeight +
    (preset.warmth + preset.tint * 0.4) * chromaBalanceScale;
  g +=
    preset.shadowShift[1] * shadowWeight +
    preset.midtoneShift[1] * midtoneWeight +
    preset.highlightShift[1] * highlightWeight -
    preset.tint * 0.8 * chromaBalanceScale;
  b +=
    preset.shadowShift[2] * shadowWeight +
    preset.midtoneShift[2] * midtoneWeight +
    preset.highlightShift[2] * highlightWeight +
    (-preset.warmth + preset.tint * 0.4) * chromaBalanceScale;

  // Saturation / monochrome silver-halide conversion
  if (preset.monochrome) {
    // Classic red-weighted panchromatic response for richer skies & clean skin
    const mono = clamp01(0.32 * r + 0.56 * g + 0.12 * b);
    const monoContrast = clamp01(0.5 + (mono - 0.5) * (1 + preset.contrast * 0.35));
    return [monoContrast, monoContrast, monoContrast];
  }

  const gradedLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const satScale = 1 + preset.saturation;
  r = gradedLuma + (r - gradedLuma) * satScale;
  g = gradedLuma + (g - gradedLuma) * satScale;
  b = gradedLuma + (b - gradedLuma) * satScale;

  return [clamp01(r), clamp01(g), clamp01(b)];
}

/**
 * Generates an industry-standard `.cube` 3D LUT file string for one of `FILM_LUT_PRESETS`.
 */
export function buildNamedCubeLut(presetId: FilmLutPresetId, size = 17): string {
  const preset = FILM_LUT_PRESETS[presetId];
  if (!preset) {
    throw new Error(`Unknown film LUT preset: "${String(presetId)}"`);
  }
  const n = Math.max(2, Math.min(65, Math.round(size)));
  const lines: string[] = [
    `TITLE "TDO-CUT - ${preset.name}"`,
    `LUT_3D_SIZE ${n}`,
    `DOMAIN_MIN 0.0 0.0 0.0`,
    `DOMAIN_MAX 1.0 1.0 1.0`,
  ];

  const denom = n - 1;
  for (let bIdx = 0; bIdx < n; bIdx++) {
    const b0 = bIdx / denom;
    for (let gIdx = 0; gIdx < n; gIdx++) {
      const g0 = gIdx / denom;
      for (let rIdx = 0; rIdx < n; rIdx++) {
        const r0 = rIdx / denom;
        const [r, g, b] = applyFilmPresetTransform(preset, r0, g0, b0);
        lines.push(`${r.toFixed(6)} ${g.toFixed(6)} ${b.toFixed(6)}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Applies a parsed `Cube3dLut` to an 8-bit RGBA pixel buffer, preserving alpha.
 */
export function applyCubeLutToRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  lut: Cube3dLut,
  intensity = 1
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const [r, g, b] = sampleCubeLutTrilinear(
      lut,
      rgba[i] / 255,
      rgba[i + 1] / 255,
      rgba[i + 2] / 255,
      intensity
    );
    out[i] = Math.round(clamp01(r) * 255);
    out[i + 1] = Math.round(clamp01(g) * 255);
    out[i + 2] = Math.round(clamp01(b) * 255);
    out[i + 3] = rgba[i + 3];
  }
  return out;
}
