/**
 * Original WebGL2 GLSL transition shaders for TDOCUT Studio.
 * Every shader follows the standard transition interface:
 *   - vec4 getFromColor(vec2 uv)
 *   - vec4 getToColor(vec2 uv)
 *   - uniform float progress;   // 0.0 .. 1.0
 *   - uniform float ratio;      // width / height
 *   - uniform float uSoftness;  // 0.0 .. 1.0 (default 0.5)
 *   - uniform float uDirection; // radians (default 0.0)
 *
 * Written fresh for TDOCUT with zero external copyleft dependencies.
 */

export interface CustomGlTransitionDef {
  glsl: string;
  defaultSoftness?: number;
  defaultDirectionDeg?: number;
}

export interface CustomGlTransitionCatalogItem {
  id: string;
  shaderName: string;
  label: string;
  cat: 'basic' | 'camera' | 'mg' | 'glitch';
  icon: string;
  preview: number;
  dur: number;
  defaultSoftness: number;
  defaultDirectionDeg: number;
}

const GLSL_NOISE_HELPERS = `
float tdHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float tdNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(tdHash(i), tdHash(i + vec2(1.0, 0.0)), u.x),
    mix(tdHash(i + vec2(0.0, 1.0)), tdHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float tdFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * tdNoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}
vec2 tdDirVec(float angleRad) {
  return vec2(cos(angleRad), sin(angleRad));
}
vec4 tdSafeFrom(vec2 uv) {
  return getFromColor(clamp(uv, vec2(0.001), vec2(0.999)));
}
vec4 tdSafeTo(vec2 uv) {
  return getToColor(clamp(uv, vec2(0.001), vec2(0.999)));
}
`;

export const CUSTOM_GL_TRANSITIONS: Record<string, CustomGlTransitionDef> = {
  studio_cross_dissolve: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float edge = mix(0.32, 0.02, soft);
  float t = smoothstep(edge, 1.0 - edge, progress);
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  vec4 mixed = mix(a, b, t);
  float mid = sin(progress * 3.14159265);
  mixed.rgb += mixed.rgb * (0.08 * soft * mid);
  return clamp(mixed, 0.0, 1.0);
}`,
  },

  studio_black_fade: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float hold = mix(0.04, 0.22, soft);
  float midA = max(0.05, 0.5 - hold * 0.5);
  float midB = min(0.95, 0.5 + hold * 0.5);
  if (progress < 0.5) {
    float k = 1.0 - smoothstep(0.0, midA, progress);
    vec4 a = getFromColor(uv);
    return vec4(a.rgb * k, 1.0);
  }
  float k = smoothstep(midB, 1.0, progress);
  vec4 b = getToColor(uv);
  return vec4(b.rgb * k, 1.0);
}`,
  },

  studio_white_flash: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float bloom = sin(progress * 3.14159265);
  float radial = 1.0 - length((uv - 0.5) * vec2(max(ratio, 0.5), 1.0)) * mix(0.55, 0.15, soft);
  float flash = pow(max(0.0001, clamp(bloom, 0.0, 1.0)), mix(2.2, 1.15, soft)) * clamp(radial, 0.35, 1.0);
  vec4 base = progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  vec3 whiteOut = mix(base.rgb, vec3(1.0, 0.99, 0.97), clamp(flash * 1.12, 0.0, 1.0));
  return vec4(whiteOut, 1.0);
}`,
  },

  studio_film_burn: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = tdDirVec(uDirection + 0.55);
  float sweep = dot(uv - 0.5, dir) * 0.45 + 0.5;
  float n = tdFbm(uv * vec2(4.2 * max(ratio, 0.5), 4.2) + vec2(progress * 1.4, -progress * 0.9));
  float maskField = mix(n, sweep, 0.32);
  float feather = mix(0.06, 0.28, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = smoothstep(edge - feather, edge + feather, maskField);
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  float ember = 1.0 - smoothstep(0.0, max(0.01, feather * 1.5), abs(maskField - edge));
  vec3 emberCol = mix(vec3(1.0, 0.34, 0.05), vec3(1.0, 0.9, 0.45), ember);
  vec3 col = mix(b.rgb, a.rgb, t);
  col = 1.0 - (1.0 - col) * (1.0 - emberCol * ember * 0.85);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },

  studio_light_leak: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = tdDirVec(uDirection + 0.35);
  float proj = dot(uv - 0.5, dir) + 0.5;
  float n = tdFbm(uv * 3.0 + dir * progress * 2.0);
  float bandCenter = mix(-0.3, 1.3, progress);
  float width = mix(0.24, 0.55, soft);
  float lNorm = (proj - bandCenter) / max(0.08, width);
  float leak = exp(-(lNorm * lNorm)) * (0.65 + 0.55 * n);
  float cutPoint = smoothstep(bandCenter - width * 0.7, bandCenter + width * 0.7, proj);
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  vec3 base = mix(b.rgb, a.rgb, cutPoint);
  vec3 warmGlow = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.88, 0.48), clamp(leak, 0.0, 1.0));
  vec3 screened = 1.0 - (1.0 - base) * (1.0 - warmGlow * clamp(leak * 0.9, 0.0, 0.95));
  return vec4(clamp(screened, 0.0, 1.0), 1.0);
}`,
  },

  studio_flare_wipe: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  vec2 perp = vec2(-dir.y, dir.x);
  float p = dot(uv - 0.5, dir) + 0.5;
  float across = abs(dot(uv - 0.5, perp));
  float sweep = mix(-0.25, 1.25, progress);
  float feather = mix(0.03, 0.25, soft);
  float t = 1.0 - smoothstep(sweep - feather, sweep + feather, p);
  float dist = abs(p - sweep);
  float beam = exp(-dist / max(0.025, feather * 0.6)) * (0.55 + 0.45 * exp(-across * 3.5));
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  vec3 base = mix(a.rgb, b.rgb, t);
  vec3 flare = mix(vec3(0.22, 0.72, 1.0), vec3(0.92, 0.98, 1.0), clamp(beam, 0.0, 1.0));
  vec3 outRgb = 1.0 - (1.0 - base) * (1.0 - flare * clamp(beam * 0.95, 0.0, 0.95));
  return vec4(clamp(outRgb, 0.0, 1.0), 1.0);
}`,
  },

  studio_diagonal_wipe: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = normalize(vec2(cos(uDirection + 0.785398), sin(uDirection + 0.785398)));
  float proj = dot(uv - 0.5, dir) * 0.7071 + 0.5;
  float feather = mix(0.008, 0.22, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, proj);
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  float rim = (1.0 - smoothstep(0.0, feather * 0.9 + 0.01, abs(proj - edge))) * 0.16 * sin(progress * 3.14159265);
  return vec4(clamp(mix(a.rgb, b.rgb, t) + rim, 0.0, 1.0), 1.0);
}`,
  },

  studio_diagonal_wipe_rev: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = normalize(vec2(cos(uDirection + 2.356194), sin(uDirection + 2.356194)));
  float proj = dot(uv - 0.5, dir) * 0.7071 + 0.5;
  float feather = mix(0.008, 0.22, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, proj);
  return mix(getFromColor(uv), getToColor(uv), t);
}`,
  },

  studio_wipe_split: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float d = abs(dot(uv - 0.5, dir)) * 2.0;
  float feather = mix(0.01, 0.24, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, d);
  vec2 push = dir * (0.04 * (1.0 - t) * progress);
  vec4 a = getFromColor(clamp(uv + (dot(uv - 0.5, dir) >= 0.0 ? push : -push), 0.001, 0.999));
  vec4 b = getToColor(uv);
  float seam = (1.0 - smoothstep(0.0, 0.03 + feather * 0.4, abs(d - edge))) * 0.14 * sin(progress * 3.14159265);
  return vec4(clamp(mix(a.rgb, b.rgb, t) + seam, 0.0, 1.0), 1.0);
}`,
  },

  studio_split_horizontal: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection + 1.570796), sin(uDirection + 1.570796));
  float d = abs(dot(uv - 0.5, dir)) * 2.0;
  float feather = mix(0.01, 0.24, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, d);
  return mix(getFromColor(uv), getToColor(uv), t);
}`,
  },

  studio_iris_circle: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float maxR = length(vec2(0.5 * max(ratio, 0.5), 0.5)) * 1.05;
  float r = length(p);
  float feather = mix(0.01, 0.22, soft) * maxR;
  float edge = mix(-feather, maxR + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, r);
  float halo = (1.0 - smoothstep(0.0, feather * 1.2 + 0.015, abs(r - edge))) * 0.15 * sin(progress * 3.14159265);
  return vec4(clamp(mix(getFromColor(uv).rgb, getToColor(uv).rgb, t) + halo, 0.0, 1.0), 1.0);
}`,
  },

  studio_diamond_wipe: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float c = cos(uDirection);
  float s = sin(uDirection);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  float d = abs(rp.x) + abs(rp.y);
  float maxD = 0.5 * max(ratio, 0.5) + 0.5;
  float feather = mix(0.01, 0.22, soft) * maxD;
  float edge = mix(-feather, maxD + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, d);
  return mix(getFromColor(uv), getToColor(uv), t);
}`,
  },

  studio_clock_sweep: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 p = uv - 0.5;
  float a = atan(p.y, p.x) - uDirection + 1.5707963;
  float normA = fract(a / 6.2831853);
  float feather = mix(0.008, 0.12, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, normA);
  return mix(getFromColor(uv), getToColor(uv), t);
}`,
  },

  studio_blinds_venetian: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection + 1.5707963), sin(uDirection + 1.5707963));
  float coord = dot(uv - 0.5, dir) + 0.5;
  float count = 10.0;
  float local = fract(coord * count);
  float idx = floor(coord * count) / count;
  float localP = clamp((progress * 1.35) - idx * 0.35, 0.0, 1.0);
  float feather = mix(0.02, 0.22, soft);
  float t = 1.0 - smoothstep(localP - feather, localP + feather, local);
  float shade = mix(0.88, 1.0, smoothstep(0.0, 0.25, local));
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  return vec4(mix(a.rgb, b.rgb * shade, t), 1.0);
}`,
  },

  studio_blinds_vertical: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float coord = dot(uv - 0.5, dir) + 0.5;
  float count = 12.0;
  float local = fract(coord * count);
  float idx = floor(coord * count) / count;
  float localP = clamp((progress * 1.35) - idx * 0.35, 0.0, 1.0);
  float feather = mix(0.02, 0.22, soft);
  float t = 1.0 - smoothstep(localP - feather, localP + feather, local);
  return mix(getFromColor(uv), getToColor(uv), t);
}`,
  },

  studio_glitch_transition: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float burst = sin(progress * 3.14159265);
  float row = floor(uv.y * mix(28.0, 14.0, soft));
  float sliceN = tdHash(vec2(row, floor(progress * 18.0)));
  float gate = step(0.45, sliceN);
  float disp = (sliceN - 0.5) * 0.14 * burst * gate;
  float chroma = (0.012 + 0.03 * soft) * burst;
  vec2 uvr = clamp(uv + vec2(disp + chroma, 0.0), 0.001, 0.999);
  vec2 uvg = clamp(uv + vec2(disp, 0.0), 0.001, 0.999);
  vec2 uvb = clamp(uv + vec2(disp - chroma, 0.0), 0.001, 0.999);
  float blend = smoothstep(0.2, 0.8, progress + (sliceN - 0.5) * 0.25 * burst);
  vec3 ca = vec3(getFromColor(uvr).r, getFromColor(uvg).g, getFromColor(uvb).b);
  vec3 cb = vec3(getToColor(uvr).r, getToColor(uvg).g, getToColor(uvb).b);
  vec3 col = mix(ca, cb, blend);
  float scan = 1.0 - 0.12 * burst * (0.5 + 0.5 * sin(uv.y * 280.0));
  return vec4(col * scan, 1.0);
}`,
  },

  studio_rgb_split: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float peak = sin(progress * 3.14159265);
  float spread = mix(0.015, 0.065, soft) * peak;
  vec2 off = dir * spread;
  float blend = smoothstep(0.15, 0.85, progress);
  vec3 a = vec3(
    getFromColor(clamp(uv + off, 0.001, 0.999)).r,
    getFromColor(uv).g,
    getFromColor(clamp(uv - off, 0.001, 0.999)).b
  );
  vec3 b = vec3(
    getToColor(clamp(uv - off, 0.001, 0.999)).r,
    getToColor(uv).g,
    getToColor(clamp(uv + off, 0.001, 0.999)).b
  );
  return vec4(mix(a, b, blend), 1.0);
}`,
  },

  studio_crt_static: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float burst = pow(sin(progress * 3.14159265), 0.85);
  float wobble = sin(uv.y * 42.0 + progress * 35.0) * 0.025 * burst;
  vec2 warped = clamp(vec2(uv.x + wobble, uv.y), 0.001, 0.999);
  vec4 base = mix(getFromColor(warped), getToColor(warped), smoothstep(0.25, 0.75, progress));
  float snow = tdHash(uv * vec2(320.0, 180.0) + vec2(progress * 97.0, progress * 53.0));
  float scan = 0.84 + 0.16 * sin(uv.y * 360.0);
  vec3 snowRgb = vec3(snow * 0.92, snow, snow * 0.96);
  vec3 mixed = mix(base.rgb * scan, snowRgb, burst * mix(0.45, 0.8, soft));
  return vec4(clamp(mixed, 0.0, 1.0), 1.0);
}`,
  },

  studio_zoom_blur: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  float strength = mix(0.08, 0.28, soft) * peak;
  vec2 d = uv - 0.5;
  vec3 accA = vec3(0.0);
  vec3 accB = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float k = float(i) / 7.0;
    vec2 uA = clamp(0.5 + d * (1.0 - k * strength), 0.001, 0.999);
    vec2 uB = clamp(0.5 + d * (1.0 + (1.0 - k) * strength * 0.8), 0.001, 0.999);
    accA += getFromColor(uA).rgb;
    accB += getToColor(uB).rgb;
  }
  accA *= 0.125;
  accB *= 0.125;
  return vec4(mix(accA, accB, smoothstep(0.2, 0.8, progress)), 1.0);
}`,
  },

  studio_radial_blur: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  float maxAngle = mix(0.14, 0.42, soft) * peak * (cos(uDirection) >= 0.0 ? 1.0 : -1.0);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  vec3 accA = vec3(0.0);
  vec3 accB = vec3(0.0);
  for (int i = -3; i <= 4; i++) {
    float a = (float(i) / 7.0) * maxAngle;
    float c = cos(a);
    float s = sin(a);
    vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    vec2 ruv = clamp(rp / vec2(max(ratio, 0.5), 1.0) + 0.5, 0.001, 0.999);
    accA += getFromColor(ruv).rgb;
    accB += getToColor(ruv).rgb;
  }
  return vec4(mix(accA * 0.125, accB * 0.125, smoothstep(0.18, 0.82, progress)), 1.0);
}`,
  },

  studio_mix_blur: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  float rad = mix(0.006, 0.026, soft) * peak;
  vec3 accA = vec3(0.0);
  vec3 accB = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float ang = float(i) * 0.78539816;
    vec2 off = vec2(cos(ang) / max(ratio, 0.5), sin(ang)) * rad;
    vec2 suv = clamp(uv + off, 0.001, 0.999);
    accA += getFromColor(suv).rgb;
    accB += getToColor(suv).rgb;
  }
  vec3 a = mix(getFromColor(uv).rgb, accA * 0.125, peak);
  vec3 b = mix(getToColor(uv).rgb, accB * 0.125, peak);
  return vec4(mix(a, b, smoothstep(0.15, 0.85, progress)), 1.0);
}`,
  },

  studio_shatter_glass: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 grid = vec2(7.0 * max(ratio, 0.5), 7.0);
  vec2 p = uv * grid;
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float minD = 9.0;
  vec2 bestId = ip;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 neighbor = vec2(float(x), float(y));
      vec2 cellId = ip + neighbor;
      vec2 pt = neighbor + 0.18 + 0.64 * vec2(tdHash(cellId), tdHash(cellId + 19.3));
      float d = length(pt - fp);
      if (d < minD) {
        minD = d;
        bestId = cellId;
      }
    }
  }
  float cellRand = tdHash(bestId + 7.13);
  float reveal = smoothstep(cellRand * 0.55, cellRand * 0.55 + mix(0.15, 0.45, soft), progress);
  vec2 drift = tdDirVec(uDirection + cellRand * 6.2831853) * (0.12 * reveal * (1.0 - reveal));
  vec4 a = tdSafeFrom(uv + drift);
  vec4 b = tdSafeTo(uv - drift * 0.5);
  float facet = (1.0 - smoothstep(0.0, 0.45, minD)) * 0.12 * sin(progress * 3.14159265);
  return vec4(clamp(mix(a.rgb, b.rgb, reveal) + facet, 0.0, 1.0), 1.0);
}`,
  },

  studio_whip_pan: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - pow(-2.0 * progress + 2.0, 2.0) * 0.5;
  float peak = sin(progress * 3.14159265);
  float blurAmp = mix(0.02, 0.09, soft) * peak;
  vec3 acc = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float stepF = float(i) * 0.5 * blurAmp;
    vec2 uA = uv + dir * (e + stepF);
    vec2 uB = uv + dir * (e - 1.0 + stepF);
    float inA = step(0.0, uA.x) * step(uA.x, 1.0) * step(0.0, uA.y) * step(uA.y, 1.0);
    vec3 sampleCol = mix(tdSafeTo(uB).rgb, tdSafeFrom(uA).rgb, inA);
    acc += sampleCol;
  }
  return vec4(acc * 0.2, 1.0);
}`,
  },

  studio_whip_pan_right: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection + 3.14159265), sin(uDirection + 3.14159265));
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - pow(-2.0 * progress + 2.0, 2.0) * 0.5;
  float blurAmp = mix(0.02, 0.09, soft) * sin(progress * 3.14159265);
  vec3 acc = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float stepF = float(i) * 0.5 * blurAmp;
    vec2 uA = uv + dir * (e + stepF);
    vec2 uB = uv + dir * (e - 1.0 + stepF);
    float inA = step(0.0, uA.x) * step(uA.x, 1.0) * step(0.0, uA.y) * step(uA.y, 1.0);
    acc += mix(tdSafeTo(uB).rgb, tdSafeFrom(uA).rgb, inA);
  }
  return vec4(acc * 0.2, 1.0);
}`,
  },

  studio_whip_pan_up: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection + 1.5707963), sin(uDirection + 1.5707963));
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - pow(-2.0 * progress + 2.0, 2.0) * 0.5;
  float blurAmp = mix(0.02, 0.09, soft) * sin(progress * 3.14159265);
  vec3 acc = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float stepF = float(i) * 0.5 * blurAmp;
    vec2 uA = uv + dir * (e + stepF);
    vec2 uB = uv + dir * (e - 1.0 + stepF);
    float inA = step(0.0, uA.x) * step(uA.x, 1.0) * step(0.0, uA.y) * step(uA.y, 1.0);
    acc += mix(tdSafeTo(uB).rgb, tdSafeFrom(uA).rgb, inA);
  }
  return vec4(acc * 0.2, 1.0);
}`,
  },

  studio_whip_pan_down: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection - 1.5707963), sin(uDirection - 1.5707963));
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - pow(-2.0 * progress + 2.0, 2.0) * 0.5;
  float blurAmp = mix(0.02, 0.09, soft) * sin(progress * 3.14159265);
  vec3 acc = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float stepF = float(i) * 0.5 * blurAmp;
    vec2 uA = uv + dir * (e + stepF);
    vec2 uB = uv + dir * (e - 1.0 + stepF);
    float inA = step(0.0, uA.x) * step(uA.x, 1.0) * step(0.0, uA.y) * step(uA.y, 1.0);
    acc += mix(tdSafeTo(uB).rgb, tdSafeFrom(uA).rgb, inA);
  }
  return vec4(acc * 0.2, 1.0);
}`,
  },

  // --- 16 Brand-New Original TDOCUT WebGL2 Transitions ---

  custom_prism_refraction: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float p = dot(uv - 0.5, dir) + 0.5;
  float wavePos = mix(-0.22, 1.22, progress);
  float bNorm = (p - wavePos) / mix(0.08, 0.24, soft);
  float band = exp(-(bNorm * bNorm));
  vec2 refractOff = dir * (0.045 * band);
  float chroma = 0.025 * band;
  float t = 1.0 - smoothstep(wavePos - mix(0.02, 0.16, soft), wavePos + mix(0.02, 0.16, soft), p);
  vec3 colA = vec3(
    tdSafeFrom(uv + refractOff + dir * chroma).r,
    tdSafeFrom(uv + refractOff).g,
    tdSafeFrom(uv + refractOff - dir * chroma).b
  );
  vec3 colB = vec3(
    tdSafeTo(uv - refractOff + dir * chroma).r,
    tdSafeTo(uv - refractOff).g,
    tdSafeTo(uv - refractOff - dir * chroma).b
  );
  return vec4(clamp(mix(colA, colB, t) + band * 0.12, 0.0, 1.0), 1.0);
}`,
  },

  custom_anamorphic_streak: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  vec2 perp = vec2(-dir.y, dir.x);
  float p = dot(uv - 0.5, dir) + 0.5;
  float y = abs(dot(uv - 0.5, perp));
  float pos = mix(-0.25, 1.25, progress);
  float feather = mix(0.025, 0.2, soft);
  float t = 1.0 - smoothstep(pos - feather, pos + feather, p);
  float streak = exp(-abs(p - pos) / max(0.02, feather * 0.45)) * (0.4 + 0.9 * exp(-y * 10.0));
  vec3 base = mix(getFromColor(uv).rgb, getToColor(uv).rgb, t);
  vec3 lens = mix(vec3(0.35, 0.68, 1.0), vec3(1.0, 0.95, 0.85), clamp(streak, 0.0, 1.0));
  return vec4(clamp(base + lens * streak * 0.85, 0.0, 1.0), 1.0);
}`,
  },

  custom_directional_soft_wipe: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float p = dot(uv - 0.5, dir) * 0.85 + 0.5;
  float feather = mix(0.03, 0.36, soft);
  float edge = mix(-feather, 1.0 + feather, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, p);
  vec3 col = mix(getFromColor(uv).rgb, getToColor(uv).rgb, t);
  return vec4(col, 1.0);
}`,
  },

  custom_whirl_vortex: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 d = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float r = length(d);
  float peak = sin(progress * 3.14159265);
  float twist = mix(2.2, 5.2, soft) * peak * exp(-r * 2.2) * (cos(uDirection) >= 0.0 ? 1.0 : -1.0);
  float c = cos(twist);
  float s = sin(twist);
  vec2 rd = vec2(d.x * c - d.y * s, d.x * s + d.y * c) / vec2(max(ratio, 0.5), 1.0) + 0.5;
  float t = smoothstep(0.18, 0.82, progress);
  return vec4(mix(tdSafeFrom(rd).rgb, tdSafeTo(rd).rgb, t), 1.0);
}`,
  },

  custom_kaleido_morph: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float r = length(p);
  float a = atan(p.y, p.x) + uDirection + peak * 0.6;
  float seg = 6.2831853 / 6.0;
  float ka = abs(mod(a, seg) - seg * 0.5);
  vec2 kp = vec2(cos(ka), sin(ka)) * r / vec2(max(ratio, 0.5), 1.0) + 0.5;
  vec2 mixUv = mix(uv, kp, peak * mix(0.45, 0.9, soft));
  float t = smoothstep(0.22, 0.78, progress);
  return vec4(mix(tdSafeFrom(mixUv).rgb, tdSafeTo(mixUv).rgb, t), 1.0);
}`,
  },

  custom_crt_power_cut: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  if (progress < 0.5) {
    float p = progress * 2.0;
    float sy = max(0.015, 1.0 - pow(max(0.0001, p), 1.3));
    float sx = 1.0 + p * 0.15;
    vec2 q = vec2((uv.x - 0.5) / sx + 0.5, (uv.y - 0.5) / sy + 0.5);
    float inBox = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
    float beam = exp(-abs(uv.y - 0.5) * mix(48.0, 20.0, soft)) * p;
    vec3 col = tdSafeFrom(q).rgb * inBox * (1.0 - p * 0.6) + vec3(0.85, 0.95, 1.0) * beam;
    return vec4(clamp(col, 0.0, 1.0), 1.0);
  }
  float p = (progress - 0.5) * 2.0;
  float sy = max(0.015, pow(max(0.0001, p), 0.8));
  vec2 q = vec2(uv.x, (uv.y - 0.5) / sy + 0.5);
  float inBox = step(0.0, q.y) * step(q.y, 1.0);
  float beam = exp(-abs(uv.y - 0.5) * mix(48.0, 20.0, soft)) * (1.0 - p);
  vec3 col = tdSafeTo(q).rgb * inBox + vec3(0.85, 0.95, 1.0) * beam;
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },

  custom_water_ripple_wipe: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 c = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float d = length(c);
  float maxR = length(vec2(0.5 * max(ratio, 0.5), 0.5)) * 1.1;
  float front = mix(-0.15, maxR + 0.15, progress);
  float wNorm = (d - front) / mix(0.06, 0.2, soft);
  float band = exp(-(wNorm * wNorm));
  float ripple = sin((d - front) * 38.0) * 0.025 * band;
  vec2 nrm = d > 0.001 ? c / d : vec2(1.0, 0.0);
  vec2 ruv = uv + nrm * ripple;
  float feather = mix(0.015, 0.18, soft) * maxR;
  float t = 1.0 - smoothstep(front - feather, front + feather, d);
  return vec4(clamp(mix(tdSafeFrom(ruv).rgb, tdSafeTo(ruv).rgb, t) + band * 0.1, 0.0, 1.0), 1.0);
}`,
  },

  custom_film_gate_flash: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  float weave = (tdNoise(vec2(progress * 18.0, 3.1)) - 0.5) * 0.016 * peak;
  vec2 jUv = vec2(uv.x, clamp(uv.y + weave, 0.001, 0.999));
  float grain = tdHash(uv * 240.0 + progress * 31.0) * 0.08 * peak;
  vec3 base = mix(getFromColor(jUv).rgb, getToColor(jUv).rgb, smoothstep(0.28, 0.72, progress));
  float flare = pow(max(0.0001, peak), mix(2.1, 1.2, soft)) * (0.45 + 0.55 * tdNoise(uv * 2.5 + uDirection));
  vec3 gateCol = mix(vec3(1.0, 0.45, 0.15), vec3(1.0, 0.96, 0.85), flare);
  return vec4(clamp(base + gateCol * flare * 0.75 + grain, 0.0, 1.0), 1.0);
}`,
  },

  custom_radial_shutter: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float r = length(p);
  float a = atan(p.y, p.x) + uDirection + progress * 1.4;
  float poly = cos(floor(0.5 + a * 8.0 / 6.2831853) * (6.2831853 / 8.0) - a);
  float d = r * poly;
  float maxD = 0.78 * max(ratio, 0.6);
  float feather = mix(0.01, 0.16, soft);
  if (progress < 0.5) {
    float edge = mix(maxD, 0.0, progress * 2.0);
    float mask = 1.0 - smoothstep(edge - feather, edge + feather, d);
    return vec4(getFromColor(uv).rgb * mask, 1.0);
  }
  float edge = mix(0.0, maxD, (progress - 0.5) * 2.0);
  float mask = 1.0 - smoothstep(edge - feather, edge + feather, d);
  return vec4(getToColor(uv).rgb * mask, 1.0);
}`,
  },

  custom_pixel_dissolve: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  float cells = mix(120.0, mix(14.0, 26.0, soft), peak);
  vec2 grid = vec2(cells * max(ratio, 0.5), cells);
  vec2 pUv = (floor(uv * grid) + 0.5) / grid;
  float t = smoothstep(0.16, 0.84, progress);
  return mix(tdSafeFrom(pUv), tdSafeTo(pUv), t);
}`,
  },

  custom_swish_stretch: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  vec2 d = uv - 0.5;
  float along = dot(d, dir);
  float peak = sin(progress * 3.14159265);
  float stretch = 1.0 + peak * mix(0.45, 1.4, soft);
  vec2 warpedA = clamp(uv - dir * (along * (1.0 - 1.0 / stretch)) + dir * (progress * 0.35), 0.001, 0.999);
  vec2 warpedB = clamp(uv - dir * (along * (1.0 - 1.0 / stretch)) - dir * ((1.0 - progress) * 0.35), 0.001, 0.999);
  vec3 colA = (tdSafeFrom(warpedA).rgb + tdSafeFrom(warpedA + dir * 0.02 * peak).rgb) * 0.5;
  vec3 colB = (tdSafeTo(warpedB).rgb + tdSafeTo(warpedB - dir * 0.02 * peak).rgb) * 0.5;
  return vec4(mix(colA, colB, smoothstep(0.25, 0.75, progress)), 1.0);
}`,
  },

  custom_duotone_wash: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  vec4 a = getFromColor(uv);
  vec4 b = getToColor(uv);
  float lumA = dot(a.rgb, vec3(0.299, 0.587, 0.114));
  float lumB = dot(b.rgb, vec3(0.299, 0.587, 0.114));
  vec3 shadowCol = vec3(0.06, 0.28, 0.42);
  vec3 hiCol = vec3(1.0, 0.62, 0.28);
  vec3 duoA = mix(shadowCol, hiCol, lumA);
  vec3 duoB = mix(shadowCol, hiCol, lumB);
  float washAmt = peak * mix(0.5, 0.95, soft);
  vec3 mixA = mix(a.rgb, duoA, washAmt);
  vec3 mixB = mix(b.rgb, duoB, washAmt);
  return vec4(mix(mixA, mixB, smoothstep(0.15, 0.85, progress)), 1.0);
}`,
  },

  custom_scanline_wipe: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float p = dot(uv - 0.5, dir) + 0.5;
  float pos = mix(-0.15, 1.15, progress);
  float feather = mix(0.01, 0.14, soft);
  float t = 1.0 - smoothstep(pos - feather, pos + feather, p);
  float laser = exp(-abs(p - pos) / max(0.008, feather * 0.45));
  float scan = 0.7 + 0.3 * sin(uv.y * 260.0 + progress * 20.0);
  vec3 base = mix(getFromColor(uv).rgb, getToColor(uv).rgb, t);
  vec3 beam = vec3(0.18, 0.92, 0.98) * laser * scan;
  return vec4(clamp(base + beam * 0.9, 0.0, 1.0), 1.0);
}`,
  },

  custom_sunburst_bloom: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 c = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float r = length(c);
  float a = atan(c.y, c.x) + uDirection;
  float rays = 0.55 + 0.45 * pow(0.5 + 0.5 * cos(a * 12.0), 2.0);
  float peak = sin(progress * 3.14159265);
  float bloom = peak * rays * exp(-r * mix(2.2, 0.85, soft));
  vec3 base = mix(getFromColor(uv).rgb, getToColor(uv).rgb, smoothstep(0.18, 0.82, progress));
  vec3 sunCol = mix(vec3(1.0, 0.58, 0.18), vec3(1.0, 0.96, 0.82), clamp(bloom, 0.0, 1.0));
  return vec4(clamp(base + sunCol * bloom * 0.95, 0.0, 1.0), 1.0);
}`,
  },

  custom_ink_blot: {
    glsl: `${GLSL_NOISE_HELPERS}
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  float r = length(p);
  float n = tdFbm(p * 3.6 + vec2(cos(uDirection), sin(uDirection)));
  float field = r * 0.72 + n * 0.48;
  float feather = mix(0.015, 0.16, soft);
  float edge = mix(0.0, 1.18, progress);
  float t = 1.0 - smoothstep(edge - feather, edge + feather, field);
  float rim = (1.0 - smoothstep(0.0, 0.05 + feather, abs(field - edge))) * 0.25 * sin(progress * 3.14159265);
  vec3 col = mix(getFromColor(uv).rgb, getToColor(uv).rgb, t);
  col *= (1.0 - rim);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },

  custom_hex_mosaic: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  vec2 s = vec2(1.0, 1.7320508);
  vec2 p = uv * vec2(10.0 * max(ratio, 0.5), 10.0);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 cellUv = clamp((p - gv) / vec2(10.0 * max(ratio, 0.5), 10.0), 0.001, 0.999);
  float order = dot(cellUv - 0.5, dir) * 0.8 + 0.5;
  float feather = mix(0.04, 0.28, soft);
  float t = 1.0 - smoothstep(progress * (1.0 + feather) - feather, progress * (1.0 + feather), order);
  return mix(getFromColor(uv), getToColor(uv), t);
}`,
  },

  studio_zoom_in: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - 0.5 * (-2.0 * progress + 2.0) * (-2.0 * progress + 2.0);
  float peak = sin(progress * 3.14159265);
  float zoomAmt = mix(0.35, 0.8, soft);
  vec2 uvA = clamp((uv - 0.5) / (1.0 + e * zoomAmt) + 0.5, 0.001, 0.999);
  vec2 uvB = clamp((uv - 0.5) / mix(1.0 + zoomAmt * 0.55, 1.0, e) + 0.5, 0.001, 0.999);
  vec3 a = (getFromColor(uvA).rgb + getFromColor(clamp(0.5 + (uvA - 0.5) * (1.0 - 0.04 * peak), 0.001, 0.999)).rgb) * 0.5;
  vec3 b = (getToColor(uvB).rgb + getToColor(clamp(0.5 + (uvB - 0.5) * (1.0 + 0.04 * peak), 0.001, 0.999)).rgb) * 0.5;
  return vec4(mix(a, b, smoothstep(0.15, 0.85, progress)), 1.0);
}`,
  },

  studio_pull_out: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - 0.5 * (-2.0 * progress + 2.0) * (-2.0 * progress + 2.0);
  float zoomAmt = mix(0.28, 0.65, soft);
  vec2 uvA = clamp((uv - 0.5) * (1.0 + e * zoomAmt) + 0.5, 0.001, 0.999);
  vec2 uvB = clamp((uv - 0.5) * mix(1.0 - zoomAmt * 0.35, 1.0, e) + 0.5, 0.001, 0.999);
  return vec4(mix(getFromColor(uvA).rgb, getToColor(uvB).rgb, smoothstep(0.15, 0.85, progress)), 1.0);
}`,
  },

  studio_spin_ccw: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float peak = sin(progress * 3.14159265);
  float maxAngle = -mix(0.25, 0.65, soft) * peak * (cos(uDirection) >= 0.0 ? 1.0 : -1.0);
  vec2 p = (uv - 0.5) * vec2(max(ratio, 0.5), 1.0);
  vec3 accA = vec3(0.0);
  vec3 accB = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float a = (float(i) / 4.0) * maxAngle + (progress - 0.5) * 0.8 * peak;
    float c = cos(a);
    float s = sin(a);
    vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
    vec2 ruv = clamp(rp / vec2(max(ratio, 0.5), 1.0) + 0.5, 0.001, 0.999);
    accA += getFromColor(ruv).rgb;
    accB += getToColor(ruv).rgb;
  }
  return vec4(mix(accA * 0.2, accB * 0.2, smoothstep(0.18, 0.82, progress)), 1.0);
}`,
  },

  studio_slide_left: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection), sin(uDirection));
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - 0.5 * (-2.0 * progress + 2.0) * (-2.0 * progress + 2.0);
  vec2 uA = uv + dir * e;
  vec2 uB = uv + dir * (e - 1.0);
  float inA = step(0.0, uA.x) * step(uA.x, 1.0) * step(0.0, uA.y) * step(uA.y, 1.0);
  float blurAmt = mix(0.004, 0.025, soft) * sin(progress * 3.14159265);
  vec3 colA = (tdSafeFrom(uA).rgb + tdSafeFrom(uA - dir * blurAmt).rgb) * 0.5;
  vec3 colB = (tdSafeTo(uB).rgb + tdSafeTo(uB + dir * blurAmt).rgb) * 0.5;
  return vec4(mix(colB, colA, inA), 1.0);
}`,
  },

  studio_slide_right: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = vec2(cos(uDirection + 3.14159265), sin(uDirection + 3.14159265));
  float e = progress < 0.5 ? 2.0 * progress * progress : 1.0 - 0.5 * (-2.0 * progress + 2.0) * (-2.0 * progress + 2.0);
  vec2 uA = uv + dir * e;
  vec2 uB = uv + dir * (e - 1.0);
  float inA = step(0.0, uA.x) * step(uA.x, 1.0) * step(0.0, uA.y) * step(uA.y, 1.0);
  float blurAmt = mix(0.004, 0.025, soft) * sin(progress * 3.14159265);
  vec3 colA = (tdSafeFrom(uA).rgb + tdSafeFrom(uA - dir * blurAmt).rgb) * 0.5;
  vec3 colB = (tdSafeTo(uB).rgb + tdSafeTo(uB + dir * blurAmt).rgb) * 0.5;
  return vec4(mix(colB, colA, inA), 1.0);
}`,
  },

  studio_cube_3d: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  float persp = mix(0.25, 0.72, soft);
  float split = progress;
  if (uv.x < 1.0 - split) {
    float x = uv.x / max(0.001, 1.0 - split);
    float y = (uv.y - 0.5) / mix(1.0 - persp * split * (1.0 - x), 1.0, 0.5) + 0.5;
    float inY = step(0.0, y) * step(y, 1.0);
    float shade = mix(1.0, 0.48, split * 0.85);
    return vec4(tdSafeFrom(vec2(x, y)).rgb * shade * inY, 1.0);
  }
  float x = (uv.x - (1.0 - split)) / max(0.001, split);
  float y = (uv.y - 0.5) / mix(1.0 - persp * (1.0 - split) * x, 1.0, 0.5) + 0.5;
  float inY = step(0.0, y) * step(y, 1.0);
  float shade = mix(0.48, 1.0, split);
  return vec4(tdSafeTo(vec2(x, y)).rgb * shade * inY, 1.0);
}`,
  },

  studio_page_curl: {
    glsl: `
vec4 transition(vec2 uv) {
  float soft = clamp(uSoftness, 0.0, 1.0);
  vec2 dir = normalize(vec2(cos(uDirection + 0.42), sin(uDirection + 0.42)));
  float p = dot(uv - 0.5, dir) * 0.75 + 0.5;
  float fold = mix(1.15, -0.15, progress);
  float curlW = mix(0.06, 0.2, soft);
  if (p > fold) {
    return getToColor(uv);
  }
  float dist = fold - p;
  if (dist < curlW) {
    float a = dist / max(0.01, curlW);
    vec2 curledUv = clamp(uv - dir * (curlW * (1.0 - a) * 0.85), 0.001, 0.999);
    float sheen = 0.72 + 0.28 * sin(a * 3.14159265);
    return vec4(getFromColor(curledUv).rgb * sheen, 1.0);
  }
  float shadow = 1.0 - 0.25 * (1.0 - smoothstep(curlW, curlW * 2.2, dist));
  return vec4(getFromColor(uv).rgb * shadow, 1.0);
}`,
  },
};

const STUDIO_TRANSITION_ID_TO_SHADER = new Map<string, string>([
  ['cross_dissolve', 'studio_cross_dissolve'],
  ['soft_fade', 'studio_cross_dissolve'],
  ['film_dissolve', 'studio_cross_dissolve'],
  ['luma_fade', 'studio_cross_dissolve'],
  ['smooth_overlap', 'studio_cross_dissolve'],
  ['gentle_cross', 'studio_cross_dissolve'],
  ['black_fade', 'studio_black_fade'],
  ['black_cut_slow', 'studio_black_fade'],
  ['vignette_dip', 'studio_black_fade'],
  ['pulse_blink', 'studio_black_fade'],
  ['dramatic_fade', 'studio_black_fade'],
  ['ink_bleed_fade', 'custom_ink_blot'],
  ['cinema_fade_out', 'studio_black_fade'],
  ['white_flash', 'studio_white_flash'],
  ['flash_cut', 'studio_white_flash'],
  ['exposure_pop', 'studio_white_flash'],
  ['camera_flash_cut', 'studio_white_flash'],
  ['strobe_cut_3x', 'studio_white_flash'],
  ['snap_flash_white', 'studio_white_flash'],
  ['halftone_flash_cut', 'studio_white_flash'],
  ['film_burn', 'studio_film_burn'],
  ['film_burn_hot', 'studio_film_burn'],
  ['light_leak', 'studio_light_leak'],
  ['sunset_leak_cut', 'studio_light_leak'],
  ['fade_warm_glow', 'studio_light_leak'],
  ['flare_wipe', 'studio_flare_wipe'],
  ['blue_flare_sweep', 'studio_flare_wipe'],
  ['fade_cool_mist', 'studio_flare_wipe'],
  ['prism_flash', 'custom_prism_refraction'],
  ['electric_zap_cut', 'custom_scanline_wipe'],
  ['horizon_flare_cut', 'custom_anamorphic_streak'],
  ['diagonal_wipe', 'studio_diagonal_wipe'],
  ['diagonal_slide', 'studio_diagonal_wipe'],
  ['wipe_diagonal_rev', 'studio_diagonal_wipe_rev'],
  ['wipe_split', 'studio_wipe_split'],
  ['split_horizontal', 'studio_split_horizontal'],
  ['cinema_reveal', 'studio_split_horizontal'],
  ['curtain_open', 'studio_wipe_split'],
  ['barndoor_close', 'studio_wipe_split'],
  ['iris_circle', 'studio_iris_circle'],
  ['iris_oval_expand', 'studio_iris_circle'],
  ['circle_close_open', 'studio_iris_circle'],
  ['diamond_wipe', 'studio_diamond_wipe'],
  ['clock_sweep', 'studio_clock_sweep'],
  ['blinds_venetian', 'studio_blinds_venetian'],
  ['shutter_slice', 'studio_blinds_venetian'],
  ['blinds_vertical', 'studio_blinds_vertical'],
  ['page_curl', 'studio_page_curl'],
  ['cube_3d', 'studio_cube_3d'],
  ['orbit_turn', 'studio_cube_3d'],
  ['card_flip_h', 'studio_cube_3d'],
  ['glitch_transition', 'studio_glitch_transition'],
  ['cyber_skew_glitch', 'studio_glitch_transition'],
  ['rgb_split', 'studio_rgb_split'],
  ['data_corrupt_cut', 'studio_rgb_split'],
  ['invert_flash_cut', 'studio_rgb_split'],
  ['neon_rgb_burn', 'studio_rgb_split'],
  ['crt_static', 'studio_crt_static'],
  ['vhs_rewind_cut', 'studio_crt_static'],
  ['zoom_in', 'studio_zoom_in'],
  ['zoom_in_fast', 'studio_zoom_in'],
  ['dolly_push', 'studio_zoom_in'],
  ['elastic_zoom', 'studio_zoom_in'],
  ['mirror_zoom_in', 'studio_zoom_in'],
  ['heartbeat_zoom', 'studio_zoom_in'],
  ['pull_out', 'studio_pull_out'],
  ['pull_out_fast', 'studio_pull_out'],
  ['swish_zoom_out', 'studio_pull_out'],
  ['tilt_zoom_out', 'studio_pull_out'],
  ['zoom_blur', 'studio_zoom_blur'],
  ['warp_punch', 'studio_zoom_blur'],
  ['fly_through', 'studio_zoom_blur'],
  ['radial_blur', 'studio_radial_blur'],
  ['spin', 'studio_radial_blur'],
  ['roll_shutter', 'studio_radial_blur'],
  ['tilt_swing_in', 'studio_radial_blur'],
  ['vortex_spin_in', 'studio_radial_blur'],
  ['spin_ccw', 'studio_spin_ccw'],
  ['mix_blur', 'studio_mix_blur'],
  ['dream_dissolve', 'studio_mix_blur'],
  ['soft_defocus_cut', 'studio_mix_blur'],
  ['bokeh_fade', 'studio_mix_blur'],
  ['crossfade_glow', 'custom_sunburst_bloom'],
  ['golden_spark_cut', 'custom_sunburst_bloom'],
  ['shatter_glass', 'studio_shatter_glass'],
  ['whip_pan', 'studio_whip_pan'],
  ['handheld_cut', 'studio_whip_pan'],
  ['whip_snap_left', 'studio_whip_pan'],
  ['whip_pan_right', 'studio_whip_pan_right'],
  ['whip_pan_up', 'studio_whip_pan_up'],
  ['whip_pan_down', 'studio_whip_pan_down'],
  ['slide_left', 'studio_slide_left'],
  ['cover_left', 'studio_slide_left'],
  ['carousel_left', 'studio_slide_left'],
  ['smooth_wipe_left', 'studio_slide_left'],
  ['slide_push_left', 'studio_slide_left'],
  ['slide_right', 'studio_slide_right'],
  ['cover_right', 'studio_slide_right'],
  ['carousel_right', 'studio_slide_right'],
  ['slide_push_right', 'studio_slide_right'],
  ['push_up', 'studio_whip_pan_up'],
  ['cover_up', 'studio_whip_pan_up'],
  ['push_down', 'studio_whip_pan_down'],
  ['cover_down', 'studio_whip_pan_down'],
  ['drop_bounce_in', 'studio_whip_pan_down'],
]);

export const CUSTOM_GL_TRANSITION_CATALOG: CustomGlTransitionCatalogItem[] = [
  { id: 'gl_custom_prism_refraction', shaderName: 'custom_prism_refraction', label: 'Khúc xạ lăng kính', cat: 'light' as never, icon: '◈', preview: 0.48, dur: 0.65, defaultSoftness: 55, defaultDirectionDeg: 0 },
  { id: 'gl_custom_anamorphic_streak', shaderName: 'custom_anamorphic_streak', label: 'Vệt sáng Anamorphic', cat: 'camera', icon: '✦', preview: 0.5, dur: 0.6, defaultSoftness: 45, defaultDirectionDeg: 0 },
  { id: 'gl_custom_directional_soft_wipe', shaderName: 'custom_directional_soft_wipe', label: 'Quét mềm đa hướng', cat: 'basic', icon: '◫', preview: 0.48, dur: 0.6, defaultSoftness: 75, defaultDirectionDeg: 0 },
  { id: 'gl_custom_whirl_vortex', shaderName: 'custom_whirl_vortex', label: 'Xoáy lốc Vortex', cat: 'camera', icon: '◐', preview: 0.5, dur: 0.65, defaultSoftness: 50, defaultDirectionDeg: 0 },
  { id: 'gl_custom_kaleido_morph', shaderName: 'custom_kaleido_morph', label: 'Kính vạn hoa', cat: 'mg', icon: '✧', preview: 0.5, dur: 0.7, defaultSoftness: 55, defaultDirectionDeg: 0 },
  { id: 'gl_custom_crt_power_cut', shaderName: 'custom_crt_power_cut', label: 'Tắt mở CRT', cat: 'glitch', icon: '⚡', preview: 0.45, dur: 0.55, defaultSoftness: 50, defaultDirectionDeg: 0 },
  { id: 'gl_custom_water_ripple_wipe', shaderName: 'custom_water_ripple_wipe', label: 'Sóng nước gợn', cat: 'camera', icon: '◎', preview: 0.5, dur: 0.7, defaultSoftness: 50, defaultDirectionDeg: 0 },
  { id: 'gl_custom_film_gate_flash', shaderName: 'custom_film_gate_flash', label: 'Nháy cửa phim 16mm', cat: 'basic', icon: '✶', preview: 0.5, dur: 0.55, defaultSoftness: 60, defaultDirectionDeg: 0 },
  { id: 'gl_custom_radial_shutter', shaderName: 'custom_radial_shutter', label: 'Cửa chớp khẩu độ', cat: 'camera', icon: '⬢', preview: 0.35, dur: 0.6, defaultSoftness: 30, defaultDirectionDeg: 0 },
  { id: 'gl_custom_pixel_dissolve', shaderName: 'custom_pixel_dissolve', label: 'Tan điểm ảnh', cat: 'glitch', icon: '▦', preview: 0.5, dur: 0.6, defaultSoftness: 60, defaultDirectionDeg: 0 },
  { id: 'gl_custom_swish_stretch', shaderName: 'custom_swish_stretch', label: 'Kéo giãn tốc độ', cat: 'camera', icon: '⇄', preview: 0.48, dur: 0.45, defaultSoftness: 65, defaultDirectionDeg: 0 },
  { id: 'gl_custom_duotone_wash', shaderName: 'custom_duotone_wash', label: 'Phủ màu Duotone', cat: 'basic', icon: '◐', preview: 0.5, dur: 0.65, defaultSoftness: 60, defaultDirectionDeg: 0 },
  { id: 'gl_custom_scanline_wipe', shaderName: 'custom_scanline_wipe', label: 'Quét tia Scanline', cat: 'glitch', icon: '◫', preview: 0.5, dur: 0.55, defaultSoftness: 45, defaultDirectionDeg: 0 },
  { id: 'gl_custom_sunburst_bloom', shaderName: 'custom_sunburst_bloom', label: 'Bùng sáng mặt trời', cat: 'mg', icon: '☼', preview: 0.5, dur: 0.65, defaultSoftness: 60, defaultDirectionDeg: 0 },
  { id: 'gl_custom_ink_blot', shaderName: 'custom_ink_blot', label: 'Loang mực hữu cơ', cat: 'mg', icon: '◉', preview: 0.5, dur: 0.7, defaultSoftness: 55, defaultDirectionDeg: 0 },
  { id: 'gl_custom_hex_mosaic', shaderName: 'custom_hex_mosaic', label: 'Lưới tổ ong lục giác', cat: 'mg', icon: '⬡', preview: 0.5, dur: 0.65, defaultSoftness: 45, defaultDirectionDeg: 0 },
];

// Normalize category cleanly to match GlTransitionManifestEntry allowed cats ('basic' | 'camera' | 'mg' | 'glitch')
CUSTOM_GL_TRANSITION_CATALOG[0].cat = 'mg';

const CUSTOM_ID_TO_SHADER = new Map<string, string>(
  CUSTOM_GL_TRANSITION_CATALOG.map((item) => [item.id, item.shaderName])
);

/**
 * Resolves either a studio preset ID (`cross_dissolve`, `film_burn`, ...)
 * or a built-in `gl_custom_*` / `gl_*` transition ID to its custom shader key, if one exists.
 */
export function resolveCustomGlTransitionKey(transitionId: string | undefined): string | null {
  if (!transitionId) return null;
  const trimmed = transitionId.trim();
  const studioKey = STUDIO_TRANSITION_ID_TO_SHADER.get(trimmed);
  if (studioKey) return studioKey;
  const customKey = CUSTOM_ID_TO_SHADER.get(trimmed);
  if (customKey) return customKey;
  if (trimmed.startsWith('gl_') && Object.prototype.hasOwnProperty.call(CUSTOM_GL_TRANSITIONS, trimmed.slice(3))) {
    return trimmed.slice(3);
  }
  if (Object.prototype.hasOwnProperty.call(CUSTOM_GL_TRANSITIONS, trimmed)) {
    return trimmed;
  }
  return null;
}

export function getCustomGlTransitionShader(shaderName: string): CustomGlTransitionDef | null {
  if (!shaderName || !Object.prototype.hasOwnProperty.call(CUSTOM_GL_TRANSITIONS, shaderName)) {
    return null;
  }
  return CUSTOM_GL_TRANSITIONS[shaderName];
}
