/**
 * GPU visual effects that really process pixels (lens distortion, painting, light rays...).
 *
 * Each effect is one fragment shader over the already composited frame. Preview and export call the
 * same function with the same timeline time, so both show the same picture.
 */

/** Must stay a plain string: visualCatalog imports this module and also runs outside the browser. */
const SAMPLE_IMAGE_URL = '/assets/filter-preview.jpg';

export interface GlEffectParamSchema {
  key: 'speed' | 'range' | 'angle';
  labelVi: string;
  labelEn: string;
  min: number;
  max: number;
  defaultValue: number;
  step?: number;
  unit?: string;
}

export interface GlEffectDefinition {
  id: string;
  label: string;
  labelEn: string;
  badge: string;
  /** Runs a 1/4-res separable Gaussian downsample blur pass bound to `bloomTex` before the main pass. */
  multiPassBloom?: boolean;
  /** Optional extra parameter knobs surfaced in PC/Mobile Effect inspector. */
  params?: GlEffectParamSchema[];
  /** Body of `vec4 effect(vec2 uv)`; see PRELUDE for the available helpers */
  glsl: string;
}

const VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

/** uv starts at the top left. `amt` is the user's intensity, 0..1. */
const PRELUDE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D src;
uniform sampler2D bloomTex;
uniform vec2 res;
uniform float time;
uniform float clipTime;
uniform float clipDuration;
uniform float amt;
uniform float uSpeed;
uniform float uRange;
uniform float uAngle;
const float PI = 3.14159265;
#define ASPECT (res.x / res.y)
/** Length unit that looks the same at every resolution: 1/1080 of the short side */
#define PX (min(res.x, res.y) / 1080.0)
vec3 tex(vec2 uv) { return texture(src, clamp(uv, 0.0, 1.0)).rgb; }
vec3 texMirror(vec2 uv) { return texture(src, 1.0 - abs(1.0 - mod(uv, 2.0))).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.17)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec2 centered(vec2 uv) { return (uv - 0.5) * vec2(ASPECT, 1.0); }
vec2 uncentered(vec2 p) { return p / vec2(ASPECT, 1.0) + 0.5; }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
vec3 blurDisc(vec2 uv, float radiusPx) {
  vec3 sum = tex(uv);
  float total = 1.0;
  for (int i = 1; i < 40; i++) {
    float r = sqrt(float(i) / 40.0);
    vec2 o = vec2(cos(float(i) * 2.39996), sin(float(i) * 2.39996)) * r * radiusPx / res;
    sum += tex(uv + o);
    total += 1.0;
  }
  return sum / total;
}
float sobel(vec2 uv, float stepPx) {
  vec2 e = stepPx / res;
  float tl = luma(tex(uv + e * vec2(-1, -1))), t = luma(tex(uv + e * vec2(0, -1))), tr = luma(tex(uv + e * vec2(1, -1)));
  float l = luma(tex(uv + e * vec2(-1, 0))), r = luma(tex(uv + e * vec2(1, 0)));
  float bl = luma(tex(uv + e * vec2(-1, 1))), b = luma(tex(uv + e * vec2(0, 1))), br = luma(tex(uv + e * vec2(1, 1)));
  return length(vec2(tr + 2.0 * r + br - tl - 2.0 * l - bl, bl + 2.0 * b + br - tl - 2.0 * t - tr));
}
`;

const MAIN = `
void main() {
  outColor = vec4(clamp(effect(vUv).rgb, 0.0, 1.0), 1.0);
}`;

/** Wraps effects that only recolour the picture, where intensity simply blends with the original. */
const blended = (body: string) => `
vec3 look(vec2 uv) {${body}}
vec4 effect(vec2 uv) { return vec4(mix(tex(uv), look(uv), amt), 1.0); }`;

export const GL_EFFECTS: GlEffectDefinition[] = [
  // ---- Lens and space ----
  {
    id: 'gpu_fisheye', label: 'Mắt cá siêu rộng', labelEn: 'Fisheye', badge: 'Fisheye',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float r2 = dot(p, p);
  vec2 q = p * (1.0 + amt * 1.5 * r2) / (1.0 + amt * 0.35);
  float edge = 1.0 - smoothstep(0.55, 1.05, length(p) * (0.55 + amt * 0.45));
  return vec4(texMirror(uncentered(q)) * mix(1.0, edge, amt * 0.7), 1.0);
}`,
  },
  {
    id: 'gpu_bulge', label: 'Phồng nhịp', labelEn: 'Bulge pulse', badge: 'Bulge',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float beat = 0.55 + 0.45 * sin(time * 5.0);
  float k = (1.0 - smoothstep(0.0, 0.55, length(p))) * amt * 0.65 * beat;
  return vec4(tex(uncentered(p * (1.0 - k))), 1.0);
}`,
  },
  {
    id: 'gpu_swirl', label: 'Xoáy nước', labelEn: 'Swirl', badge: 'Swirl',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float k = 1.0 - smoothstep(0.0, 0.62, length(p));
  return vec4(texMirror(uncentered(rot(k * k * amt * 4.5 * sin(time * 1.1)) * p)), 1.0);
}`,
  },
  {
    id: 'gpu_ripple', label: 'Gợn sóng giọt nước', labelEn: 'Water ripple', badge: 'Ripple',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float d = length(p);
  float wave = sin(d * 42.0 - time * 8.0) * exp(-d * 2.2);
  vec2 dir = p / max(d, 0.001);
  vec3 c = texMirror(uncentered(p + dir * wave * 0.022 * amt));
  return vec4(c + wave * 0.11 * amt, 1.0);
}`,
  },
  {
    id: 'gpu_heat', label: 'Hơi nóng sa mạc', labelEn: 'Heat haze', badge: 'Heat',
    glsl: `
vec4 effect(vec2 uv) {
  float n = noise(vec2(uv.x * 14.0, uv.y * 22.0 + time * 3.2)) + 0.5 * noise(vec2(uv.x * 34.0, uv.y * 50.0 + time * 6.0));
  float n2 = noise(vec2(uv.x * 18.0 + 40.0, uv.y * 26.0 + time * 3.6));
  float ground = 0.35 + 0.65 * uv.y;
  vec3 c = tex(uv + vec2(n - 0.75, (n2 - 0.5) * 0.6) * 0.017 * amt * ground);
  return vec4(mix(c, c * vec3(1.08, 1.0, 0.88), amt), 1.0);
}`,
  },
  {
    id: 'gpu_reflect', label: 'Phản chiếu mặt hồ', labelEn: 'Lake reflection', badge: 'Lake',
    glsl: `
vec4 effect(vec2 uv) {
  float horizon = 0.6;
  if (uv.y < horizon) return vec4(tex(vec2(uv.x, uv.y / horizon * mix(horizon, 0.86, amt))), 1.0);
  float depth = (uv.y - horizon) / (1.0 - horizon);
  float w = sin(depth * 60.0 / (0.35 + depth) + time * 3.0) * 0.006 * (0.3 + depth);
  float w2 = noise(vec2(uv.x * 9.0, depth * 34.0 - time * 1.6)) - 0.5;
  vec3 mirrored = tex(vec2(uv.x + (w + w2 * 0.02 * depth), 0.86 - depth * 0.55 + w));
  mirrored *= vec3(0.55, 0.72, 0.86) * (1.0 - depth * 0.35);
  return vec4(mix(tex(uv), mirrored, amt), 1.0);
}`,
  },
  {
    id: 'gpu_kaleido', label: 'Vạn hoa 6 cánh xoay', labelEn: 'Kaleidoscope 6x', badge: 'Kaleido',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float a = atan(p.y, p.x) + time * 0.25, r = length(p), seg = PI / 3.0;
  a = abs(mod(a, seg) - seg * 0.5);
  vec2 q = vec2(cos(a), sin(a)) * r + vec2(0.08 * sin(time * 0.4), 0.06 * cos(time * 0.3));
  return vec4(mix(tex(uv), texMirror(uncentered(q)), amt), 1.0);
}`,
  },
  {
    id: 'gpu_tunnel', label: 'Đường hầm vô tận', labelEn: 'Infinite tunnel', badge: 'Tunnel',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = (uv - 0.5) * 2.0;
  float d = max(max(abs(p.x), abs(p.y)), 0.0015);
  float ratio = 0.62;
  // Copies of the frame nested inside each other, endlessly zooming in
  float level = floor(log(d) / log(ratio) - time * 0.35);
  float size = pow(ratio, level + time * 0.35);
  vec3 c = tex(p / size * 0.5 + 0.5) * exp(-max(level + time * 0.35, 0.0) * 0.16);
  return vec4(mix(tex(uv), c, amt), 1.0);
}`,
  },
  {
    id: 'gpu_prism', label: 'Lăng kính ba bóng', labelEn: 'Prism triple', badge: 'Prism',
    glsl: `
vec4 effect(vec2 uv) {
  vec3 c = tex(uv) * 0.5;
  float r = 0.1 * amt * (0.8 + 0.2 * sin(time * 1.3));
  for (int i = 0; i < 3; i++) {
    float a = time * 0.4 + float(i) * PI * 2.0 / 3.0;
    vec3 tint = 0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + float(i) * 2.094);
    c += tex(uv + vec2(cos(a) / ASPECT, sin(a)) * r) * tint * 0.42;
  }
  return vec4(mix(tex(uv), c, min(1.0, amt * 1.5)), 1.0);
}`,
  },

  // ---- Focus and motion ----
  {
    id: 'gpu_tilt_shift', label: 'Mô hình thu nhỏ', labelEn: 'Tilt-shift', badge: 'Mini',
    glsl: `
vec4 effect(vec2 uv) {
  float away = smoothstep(0.1, 0.42, abs(uv.y - 0.54));
  vec3 c = blurDisc(uv, away * 22.0 * PX * amt);
  c = mix(vec3(luma(c)), c, 1.0 + 0.4 * amt);
  return vec4((c - 0.5) * (1.0 + 0.12 * amt) + 0.5, 1.0);
}`,
  },
  {
    id: 'gpu_zoom_blur', label: 'Mờ hút tâm', labelEn: 'Zoom blur', badge: 'ZoomBlur',
    glsl: `
vec4 effect(vec2 uv) {
  float strength = 0.32 * amt * (0.75 + 0.25 * sin(time * 6.0));
  float shift = hash(uv * res) / 24.0;
  vec3 c = vec3(0.0);
  for (int i = 0; i < 24; i++) c += tex(0.5 + (uv - 0.5) * (1.0 - strength * (float(i) / 24.0 + shift)));
  return vec4(c / 24.0, 1.0);
}`,
  },
  {
    id: 'gpu_motion_blur', label: 'Vệt tốc độ ngang', labelEn: 'Speed streak', badge: 'Speed',
    glsl: `
vec4 effect(vec2 uv) {
  float edge = smoothstep(0.08, 0.5, abs(uv.x - 0.5));
  float reach = 0.13 * amt * (0.3 + edge);
  vec3 c = vec3(0.0);
  for (int i = 0; i < 28; i++) c += tex(uv + vec2((float(i) / 27.0 - 0.5) * reach, 0.0));
  return vec4(c / 28.0, 1.0);
}`,
  },
  {
    id: 'gpu_spin_blur', label: 'Mờ xoay tròn', labelEn: 'Spin blur', badge: 'Spin',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float reach = 0.32 * amt * smoothstep(0.05, 0.6, length(p));
  vec3 c = vec3(0.0);
  for (int i = 0; i < 26; i++) c += texMirror(uncentered(rot((float(i) / 25.0 - 0.5) * reach) * p));
  return vec4(c / 26.0, 1.0);
}`,
  },

  // ---- Digital ----
  {
    id: 'gpu_rgb', label: 'Tách màu RGB thật', labelEn: 'True RGB split', badge: 'RGB',
    glsl: `
vec4 effect(vec2 uv) {
  float kick = 0.35 + 0.65 * pow(abs(sin(time * 4.0)), 6.0);
  vec2 o = vec2(0.02, 0.004) * amt * kick;
  return vec4(tex(uv + o).r, tex(uv).g, tex(uv - o).b, 1.0);
}`,
  },
  {
    id: 'gpu_glitch', label: 'Glitch khối số', labelEn: 'Block glitch', badge: 'Glitch',
    glsl: `
vec4 effect(vec2 uv) {
  float t = floor(time * 12.0);
  float burst = step(0.45, hash(vec2(floor(time * 3.0), 3.0)));
  float row = floor(uv.y * 26.0);
  float on = step(0.72, hash(vec2(row, t))) * burst;
  vec2 block = floor(uv * vec2(14.0, 22.0));
  float blockOn = step(0.93, hash(block + t)) * burst;
  float shift = (hash(vec2(row, t + 7.0)) - 0.5) * 0.22 * on * amt + (hash(block + t + 3.0) - 0.5) * 0.3 * blockOn * amt;
  vec2 q = vec2(uv.x + shift, uv.y);
  float split = (0.004 + 0.018 * on) * amt * (0.4 + burst);
  vec3 c = vec3(tex(q + vec2(split, 0.0)).r, tex(q).g, tex(q - vec2(split, 0.0)).b);
  c = mix(c, c.brg * 1.25, blockOn * amt);
  return vec4(c - 0.05 * amt * step(0.5, fract(uv.y * res.y / (4.0 * max(PX, 0.5)))), 1.0);
}`,
  },
  {
    id: 'gpu_datamosh', label: 'Tan chảy điểm ảnh', labelEn: 'Pixel melt', badge: 'Melt',
    glsl: `
vec4 effect(vec2 uv) {
  float col = floor(uv.x * 160.0);
  float reach = (0.25 + 0.75 * hash(vec2(col, 1.0))) * (0.5 + 0.5 * sin(time * 0.9 + hash(vec2(col, 9.0)) * 2.0));
  float melt = reach * 0.42 * amt * smoothstep(0.15, 1.0, uv.y);
  vec2 q = vec2(uv.x, uv.y - melt);
  vec3 c = tex(q);
  return vec4(mix(c, max(c, tex(q - vec2(0.0, 0.03))), 0.5 * amt), 1.0);
}`,
  },
  {
    id: 'gpu_pixel', label: 'Pixel game 8-bit', labelEn: '8-bit pixels', badge: 'Pixel',
    glsl: `
vec4 effect(vec2 uv) {
  float size = max(1.0, mix(1.0, 13.0, amt) * PX);
  vec2 cell = floor(uv * res / size);
  vec3 c = tex((cell + 0.5) * size / res);
  // Brightness is stepped instead of each channel, so greys do not drift to purple or green
  float dither = (mod(cell.x + 2.0 * mod(cell.y, 2.0), 4.0) - 1.5) / 8.0;
  float l = max(luma(c), 0.001);
  vec3 stepped = mix(vec3(l), c, 1.25) * (floor(l * 9.0 + dither + 0.5) / 9.0) / l;
  return vec4(mix(c, clamp(stepped, 0.0, 1.0), amt), 1.0);
}`,
  },
  {
    id: 'gpu_led', label: 'Màn hình đèn LED', labelEn: 'LED wall', badge: 'LED',
    glsl: `
vec4 effect(vec2 uv) {
  float size = max(3.0, 11.0 * PX);
  vec2 g = uv * res / size;
  vec3 c = tex((floor(g) + 0.5) * size / res);
  float dot_ = 1.0 - smoothstep(0.32, 0.5, length(fract(g) - 0.5));
  return vec4(mix(tex(uv), c * dot_ * 1.6 + c * 0.06, amt), 1.0);
}`,
  },
  {
    id: 'gpu_ascii', label: 'Ma trận ký tự', labelEn: 'Code matrix', badge: 'Code',
    glsl: `
float glyphBit(vec2 cell, vec2 p, float seed) {
  vec2 g = floor(p * vec2(5.0, 7.0));
  if (g.x > 3.5 || g.y > 5.5) return 0.0;
  return step(0.5, hash(g + floor(seed * 64.0) * 3.7));
}
vec4 effect(vec2 uv) {
  vec2 size = max(vec2(6.0, 9.0), vec2(12.0, 18.0) * PX);
  vec2 g = uv * res / size, cell = floor(g);
  vec3 c = tex((cell + 0.5) * size / res);
  float l = luma(c);
  float seed = hash(cell + floor(time * (2.0 + 4.0 * hash(cell))));
  float fall = fract(hash(vec2(cell.x, 5.0)) + time * (0.15 + 0.2 * hash(vec2(cell.x, 8.0))) - uv.y);
  float trail = pow(1.0 - fract(1.0 - fall), 3.0);
  float on = glyphBit(cell, fract(g), seed);
  l = smoothstep(0.08, 0.85, l);
  vec3 ink = vec3(0.2, 1.0, 0.45) * (l * 1.25 + 0.05) * on + vec3(0.8, 1.0, 0.85) * on * trail * 0.45;
  ink += vec3(0.02, 0.32, 0.13) * l;
  return vec4(mix(tex(uv), ink, amt), 1.0);
}`,
  },
  {
    id: 'gpu_crt', label: 'Tivi CRT cong', labelEn: 'Curved CRT', badge: 'CRT',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  p *= 1.0 + amt * vec2(0.09, 0.12) * p.yx * p.yx;
  vec2 q = p * 0.5 + 0.5;
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  float s = 0.0018 * amt;
  vec3 c = vec3(tex(q + vec2(s, 0.0)).r, tex(q).g, tex(q - vec2(s, 0.0)).b);
  float lines = 0.5 + 0.5 * sin(q.y * 1080.0 / 3.0 * PI);
  c *= 1.0 - 0.38 * amt * lines;
  float mask = mod(floor(uv.x * res.x / max(1.0, PX * 1.5)), 3.0);
  c *= mix(vec3(1.0), vec3(mask == 0.0 ? 1.25 : 0.85, mask == 1.0 ? 1.25 : 0.85, mask == 2.0 ? 1.25 : 0.85), amt * 0.7);
  c *= 1.0 + 0.06 * amt * sin(q.y * 5.0 + time * 6.0);
  c *= mix(1.0, pow(max(0.0001, 16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y)), 0.22) * 1.15, amt);
  return vec4(c * inside, 1.0);
}`,
  },
  {
    id: 'gpu_vhs', label: 'Băng VHS nhão', labelEn: 'Worn VHS', badge: 'VHS',
    glsl: `
vec4 effect(vec2 uv) {
  float line = floor(uv.y * 240.0);
  float wobble = (noise(vec2(line * 0.06, time * 7.0)) - 0.5) * 0.008 + (hash(vec2(line, floor(time * 30.0))) - 0.5) * 0.0025;
  float band = 1.0 - smoothstep(0.0, 0.07, abs(uv.y - fract(time * 0.13)));
  float bottom = smoothstep(0.95, 1.0, uv.y);
  vec2 q = uv + vec2(wobble + band * 0.022 * sin(time * 40.0 + uv.y * 80.0) + bottom * 0.06 * sin(time * 9.0), 0.0) * amt;
  float y = luma(tex(q));
  vec3 smear = vec3(0.0);
  for (int i = 0; i < 10; i++) smear += tex(q + vec2((float(i) - 2.0) * 0.0026 * amt, 0.0));
  smear /= 10.0;
  vec3 c = y + (smear - luma(smear)) * 1.25;
  float grain = hash(vec2(uv * res / max(1.0, PX * 2.0)) + fract(time * 13.0) * 90.0) - 0.5;
  c += grain * (0.1 + band * 0.5) * amt;
  c = mix(c, c * vec3(1.04, 0.98, 0.94) + 0.03, amt);
  return vec4(c, 1.0);
}`,
  },

  // ---- Art ----
  {
    id: 'gpu_oil', label: 'Tranh sơn dầu', labelEn: 'Oil painting', badge: 'Oil',
    glsl: `
vec4 effect(vec2 uv) {
  // Kuwahara filter: every pixel takes the flattest of its four neighbourhoods
  vec2 e = max(1.0, PX * 1.9) * (0.4 + 0.6 * amt) / res;
  vec3 best = tex(uv);
  float bestVar = 1e9;
  for (int q = 0; q < 4; q++) {
    vec2 s = vec2(q % 2 == 0 ? -1.0 : 1.0, q < 2 ? -1.0 : 1.0);
    vec3 mean = vec3(0.0), sq = vec3(0.0);
    for (int y = 0; y < 5; y++) for (int x = 0; x < 5; x++) {
      vec3 c = tex(uv + s * vec2(x, y) * e);
      mean += c; sq += c * c;
    }
    mean /= 25.0;
    vec3 v = abs(sq / 25.0 - mean * mean);
    float total = v.r + v.g + v.b;
    if (total < bestVar) { bestVar = total; best = mean; }
  }
  best = mix(vec3(luma(best)), best, 1.0 + 0.35 * amt);
  float canvas = noise(uv * res / (PX * 3.0)) - 0.5;
  return vec4(best + canvas * 0.05 * amt, 1.0);
}`,
  },
  {
    id: 'gpu_cartoon', label: 'Hoạt hình viền mực', labelEn: 'Cartoon ink', badge: 'Toon',
    glsl: blended(`
  vec3 c = blurDisc(uv, 3.0 * PX);
  float l = luma(c);
  float level = floor(l * 5.0 + 0.5) / 5.0;
  c *= mix(1.0, (level + 0.06) / max(l, 0.04), 0.75);
  c = mix(vec3(luma(c)), c, 1.45);
  return c * (1.0 - smoothstep(0.28, 0.6, sobel(uv, 1.6 * PX)));`),
  },
  {
    id: 'gpu_pencil', label: 'Phác thảo bút chì', labelEn: 'Pencil sketch', badge: 'Sketch',
    glsl: blended(`
  vec2 wob = (vec2(noise(uv * 26.0 + floor(time * 7.0)), noise(uv * 26.0 + 9.0 + floor(time * 7.0))) - 0.5) * 0.0028;
  float l = luma(tex(uv + wob));
  float edge = smoothstep(0.08, 0.5, sobel(uv + wob, 1.5 * PX));
  vec2 p = uv * res / PX;
  float h1 = smoothstep(0.25, 0.75, abs(fract((p.x + p.y) / 11.0) - 0.5) * 2.0);
  float h2 = smoothstep(0.25, 0.75, abs(fract((p.x - p.y) / 11.0) - 0.5) * 2.0);
  float shade = 1.0 - (1.0 - h1) * (1.0 - smoothstep(0.2, 0.55, l)) * 0.55 - (1.0 - h2) * (1.0 - smoothstep(0.05, 0.32, l)) * 0.5;
  float paper = 0.96 - 0.05 * noise(p / 4.0);
  return vec3(paper, paper * 0.985, paper * 0.95) * shade * (1.0 - edge * 0.85);`),
  },
  {
    id: 'gpu_neon', label: 'Nét viền neon', labelEn: 'Neon edges', badge: 'Neon',
    glsl: blended(`
  float e = smoothstep(0.12, 0.7, sobel(uv, 1.6 * PX));
  float halo = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * PI / 6.0;
    halo += smoothstep(0.15, 0.8, sobel(uv + vec2(cos(a), sin(a)) * 7.0 * PX / res, 2.0 * PX));
  }
  vec3 hue = 0.55 + 0.45 * cos(vec3(0.0, 2.1, 4.2) + uv.x * 5.0 + uv.y * 3.0 - time * 1.6);
  return tex(uv) * 0.1 + hue * (e * 1.5 + halo / 12.0 * 0.95) + e * e * 0.35;`),
  },
  {
    id: 'gpu_halftone', label: 'Truyện tranh chấm mực', labelEn: 'Halftone print', badge: 'Comic',
    glsl: `
float dots(vec2 p, float angle, float value) {
  vec2 q = fract(rot(angle) * p) - 0.5;
  return smoothstep(-0.07, 0.07, sqrt(clamp(value, 0.0, 1.0)) * 0.72 - length(q));
}
vec4 effect(vec2 uv) {
  vec2 p = uv * res / (9.0 * PX);
  vec3 cmy = 1.0 - pow(tex(uv), vec3(0.7));
  float k = min(cmy.r, min(cmy.g, cmy.b)) * 0.6;
  vec3 ink = vec3(dots(p, 0.26, cmy.r - k), dots(p, 1.31, cmy.g - k), dots(p, 0.0, cmy.b - k));
  vec3 c = vec3(1.0, 0.985, 0.94) - ink * vec3(0.95, 0.9, 0.9);
  c *= 1.0 - dots(p, 0.785, k) * 0.92;
  return vec4(mix(tex(uv), c, amt), 1.0);
}`,
  },
  {
    id: 'gpu_crystal', label: 'Kính màu ghép mảnh', labelEn: 'Stained glass', badge: 'Glass',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv) * 26.0, ip = floor(p);
  float d1 = 9.0, d2 = 9.0;
  vec2 site = p;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 cell = ip + vec2(x, y);
    vec2 s = cell + 0.5 + 0.42 * sin(time * 0.7 + 6.2831 * hash2(cell));
    float d = distance(p, s);
    if (d < d1) { d2 = d1; d1 = d; site = s; } else if (d < d2) d2 = d;
  }
  vec3 c = tex(uncentered(site / 26.0));
  c = mix(vec3(luma(c)), c, 1.35) * (0.82 + 0.32 * (1.0 - smoothstep(0.0, 0.7, d1)));
  return vec4(mix(tex(uv), c * smoothstep(0.02, 0.09, d2 - d1), amt), 1.0);
}`,
  },

  // ---- Colour ----
  {
    id: 'gpu_thermal', label: 'Camera nhiệt thật', labelEn: 'Thermal camera', badge: 'Thermal',
    glsl: blended(`
  float l = smoothstep(0.03, 0.92, luma(blurDisc(uv, 4.0 * PX)));
  vec3 c = mix(vec3(0.02, 0.0, 0.18), vec3(0.42, 0.0, 0.6), smoothstep(0.0, 0.25, l));
  c = mix(c, vec3(0.92, 0.18, 0.25), smoothstep(0.25, 0.5, l));
  c = mix(c, vec3(1.0, 0.72, 0.1), smoothstep(0.5, 0.76, l));
  return mix(c, vec3(1.0, 1.0, 0.86), smoothstep(0.76, 1.0, l));`),
  },
  {
    id: 'gpu_xray', label: 'Phim X-quang', labelEn: 'X-ray film', badge: 'X-Ray',
    glsl: blended(`
  float l = 1.0 - luma(tex(uv));
  l = pow(l, 1.5) + sobel(uv, 1.5 * PX) * 0.45;
  return l * vec3(0.62, 0.88, 1.06) + vec3(0.0, 0.015, 0.05);`),
  },
  {
    id: 'gpu_duo_crimson', label: 'Hai tông đỏ - đen', labelEn: 'Crimson duotone', badge: 'Crimson',
    glsl: blended(`
  float l = smoothstep(0.08, 0.9, luma(tex(uv)));
  return mix(mix(vec3(0.05, 0.0, 0.03), vec3(0.86, 0.06, 0.12), smoothstep(0.0, 0.62, l)), vec3(1.0, 0.93, 0.86), smoothstep(0.62, 1.0, l));`),
  },
  {
    id: 'gpu_duo_cobalt', label: 'Hai tông xanh cobalt', labelEn: 'Cobalt duotone', badge: 'Cobalt',
    glsl: blended(`
  float l = smoothstep(0.08, 0.9, luma(tex(uv)));
  return mix(mix(vec3(0.02, 0.02, 0.12), vec3(0.1, 0.36, 0.95), smoothstep(0.0, 0.62, l)), vec3(0.9, 0.98, 1.0), smoothstep(0.62, 1.0, l));`),
  },
  {
    id: 'gpu_duo_gold', label: 'Hai tông vàng - đen', labelEn: 'Gold duotone', badge: 'Gold',
    glsl: blended(`
  float l = smoothstep(0.08, 0.9, luma(tex(uv)));
  return mix(mix(vec3(0.05, 0.03, 0.01), vec3(0.85, 0.58, 0.16), smoothstep(0.0, 0.62, l)), vec3(1.0, 0.96, 0.8), smoothstep(0.62, 1.0, l));`),
  },
  {
    id: 'gpu_duo_sunset', label: 'Hai tông tím - cam', labelEn: 'Sunset duotone', badge: 'Sunset',
    glsl: blended(`
  float l = smoothstep(0.05, 0.92, luma(tex(uv)));
  return mix(mix(vec3(0.16, 0.03, 0.36), vec3(0.95, 0.22, 0.48), smoothstep(0.0, 0.58, l)), vec3(1.0, 0.86, 0.5), smoothstep(0.55, 1.0, l));`),
  },

  // ---- Light and weather ----
  {
    id: 'gpu_bloom', label: 'Hào quang điện ảnh', labelEn: 'Cinematic bloom', badge: 'Bloom',
    glsl: `
vec4 effect(vec2 uv) {
  vec3 glow = vec3(0.0);
  for (int i = 1; i <= 56; i++) {
    float r = sqrt(float(i) / 56.0) * 74.0 * PX;
    vec3 c = tex(uv + vec2(cos(float(i) * 2.39996), sin(float(i) * 2.39996)) * r / res);
    glow += c * smoothstep(0.5, 0.95, luma(c));
  }
  vec3 base = tex(uv);
  glow = glow / 56.0 * vec3(1.12, 1.0, 0.9) * 1.7 * amt;
  return vec4(1.0 - (1.0 - base) * (1.0 - min(glow, 1.0)), 1.0);
}`,
  },
  {
    id: 'gpu_god_rays', label: 'Tia nắng xuyên khung', labelEn: 'God rays', badge: 'Rays',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 sun = vec2(0.72 + 0.04 * sin(time * 0.4), 0.02);
  vec2 stepUv = (uv - sun) / 48.0;
  vec2 q = uv;
  vec3 light = vec3(0.0);
  float decay = 1.0;
  for (int i = 0; i < 48; i++) {
    q -= stepUv;
    vec3 c = tex(q);
    light += c * smoothstep(0.42, 0.9, luma(c)) * decay;
    decay *= 0.965;
  }
  vec2 d = (uv - sun) * vec2(ASPECT, 1.0);
  float angle = atan(d.y, d.x);
  float shafts = 0.55 + 0.45 * noise(vec2(angle * 9.0, time * 0.35));
  light = light / 48.0 * vec3(1.2, 1.02, 0.76) * shafts * 2.4;
  light += vec3(1.0, 0.86, 0.6) * exp(-length(d) * 3.2) * 0.4;
  return vec4(tex(uv) * (1.0 - 0.14 * amt) + light * amt, 1.0);
}`,
  },
  {
    id: 'gpu_rain_glass', label: 'Mưa trên kính', labelEn: 'Rain on glass', badge: 'Rain',
    glsl: `
vec3 dropLayer(vec2 uv, float scale, float t) {
  vec2 p = centered(uv) * scale * vec2(2.0, 1.0);
  float col = floor(p.x);
  p.y -= t * (0.35 + 0.3 * hash(vec2(col, 2.0))) + hash(vec2(col, 7.0)) * 9.0;
  vec2 id = vec2(col, floor(p.y)), f = fract(p) - 0.5;
  float h = hash(id);
  vec2 pos = vec2((h - 0.5) * 0.5, sin(t * 0.8 + h * 6.0) * 0.18);
  vec2 d = (f - pos) * vec2(0.5, 1.0);
  float drop = (1.0 - smoothstep(0.05, 0.13, length(d))) * step(0.35, h);
  float trail = (1.0 - smoothstep(0.0, 0.045, abs(d.x))) * (1.0 - smoothstep(-0.5, 0.02, d.y)) * step(d.y, 0.0) * step(0.35, h) * 0.45;
  return vec3(-d * drop * 3.2 / scale, max(drop, trail));
}
vec4 effect(vec2 uv) {
  vec3 a = dropLayer(uv, 7.0, time), b = dropLayer(uv + 0.37, 12.0, time * 1.25);
  float wet = clamp(a.z + b.z, 0.0, 1.0);
  vec3 foggy = blurDisc(uv, 17.0 * PX * amt) * mix(vec3(1.0), vec3(0.86, 0.93, 1.0), amt);
  vec3 clear = blurDisc(uv + (a.xy + b.xy) * amt, 1.5 * PX);
  vec3 c = mix(foggy, clear, wet * amt);
  c += smoothstep(0.55, 1.0, wet) * max(0.0, -(a.y * 7.0 + b.y * 12.0)) * 0.55 * amt;
  return vec4(c, 1.0);
}`,
  },
  {
    id: 'gpu_underwater', label: 'Lặn dưới đáy biển', labelEn: 'Underwater', badge: 'Dive',
    glsl: `
float caustic(vec2 p) {
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    p = rot(0.9) * p * 1.35 + vec2(time * 0.35, -time * 0.22);
    v += pow(1.0 - abs(noise(p) * 2.0 - 1.0), 6.0);
  }
  return v / 3.0;
}
vec4 effect(vec2 uv) {
  vec2 q = uv + vec2(sin(uv.y * 13.0 + time * 1.7), cos(uv.x * 11.0 + time * 1.4)) * 0.006 * amt;
  vec3 c = tex(q);
  c = mix(c, c * vec3(0.4, 0.88, 1.02) + vec3(0.0, 0.05, 0.09), amt);
  c += caustic(centered(uv) * 6.5) * vec3(0.5, 0.95, 1.0) * 0.62 * amt * (1.0 - uv.y * 0.55);
  return vec4(c * mix(1.0, 1.05 - 0.4 * uv.y, amt), 1.0);
}`,
  },
  {
    id: 'gpu_light_leak', label: 'Lọt sáng phim', labelEn: 'Light leak', badge: 'Leak',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float a = noise(vec2(p.x * 1.4 + time * 0.55, p.y * 0.7 - time * 0.2));
  float b = noise(vec2(p.y * 1.7 - time * 0.4, p.x * 0.9 + 20.0));
  float edge = smoothstep(0.1, 0.95, length(p * vec2(0.8, 1.1)));
  vec3 leak = vec3(1.0, 0.36, 0.1) * pow(a, 2.2) + vec3(1.0, 0.72, 0.28) * pow(b, 3.0) + vec3(0.85, 0.1, 0.35) * pow(a * b, 1.5);
  leak *= (0.35 + edge) * 1.25 * amt;
  return vec4(1.0 - (1.0 - tex(uv)) * (1.0 - clamp(leak, 0.0, 1.0)), 1.0);
}`,
  },

  // ---- Light Leak, Anamorphic & Sunburst ----
  {
    id: 'gpu_light_leak_warm', label: 'Vệt sáng Hổ Phách', labelEn: 'Amber Light Leak', badge: 'Leak',
    params: [
      { key: 'speed', labelVi: 'Tốc độ', labelEn: 'Speed', min: 25, max: 300, defaultValue: 100, step: 5, unit: '%' },
      { key: 'angle', labelVi: 'Góc quét', labelEn: 'Angle', min: -180, max: 180, defaultValue: 0, step: 5, unit: '°' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = rot(uAngle) * centered(uv);
  float t = time * uSpeed;
  float wave = sin(p.x * 2.2 + t * 1.1) * 0.5 + 0.5;
  float diag = smoothstep(-0.35, 0.85, p.x * 0.75 - p.y * 0.6 + sin(t * 0.7) * 0.2);
  float n = noise(vec2(p.x * 2.4 + t * 0.45, p.y * 1.8));
  vec3 warm = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.82, 0.32), wave * n);
  vec3 glow = warm * diag * (0.45 + 0.7 * n) * amt;
  return vec4(1.0 - (1.0 - tex(uv)) * (1.0 - clamp(glow, 0.0, 1.0)), 1.0);
}`,
  },
  {
    id: 'gpu_anamorphic_streak', label: 'Tia sáng Anamorphic', labelEn: 'Anamorphic Flare', badge: 'Streak',
    params: [
      { key: 'range', labelVi: 'Độ dài tia', labelEn: 'Range', min: 10, max: 100, defaultValue: 50, step: 2, unit: '%' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec3 base = tex(uv);
  vec3 streak = vec3(0.0);
  float span = mix(4.0, 18.0, uRange) * amt;
  for (int i = -6; i <= 6; i++) {
    vec2 su = vec2(clamp(uv.x + float(i) * span / res.x, 0.0, 1.0), uv.y);
    vec3 s = tex(su);
    float hi = smoothstep(0.68, 0.98, max(s.r, max(s.g, s.b)));
    streak += s * hi * (1.0 - abs(float(i)) / 7.0);
  }
  streak = (streak / 4.5) * vec3(0.35, 0.78, 1.0) * amt;
  return vec4(1.0 - (1.0 - base) * (1.0 - clamp(streak, 0.0, 1.0)), 1.0);
}`,
  },
  {
    id: 'gpu_sunburst_rays', label: 'Tia nắng Mặt Trời', labelEn: 'Sunburst Rays', badge: 'Sun',
    params: [
      { key: 'speed', labelVi: 'Tốc độ', labelEn: 'Speed', min: 25, max: 300, defaultValue: 100, step: 5, unit: '%' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  float t = time * uSpeed;
  vec2 origin = vec2(0.22 + 0.08 * sin(t * 0.5), 0.18);
  vec2 d = uv - origin;
  float ang = atan(d.y, d.x);
  float dist = length(centered(uv) - centered(origin));
  float rays = pow(max(0.0001, 0.5 + 0.5 * sin(ang * 14.0 + t * 0.6)), 2.5);
  float att = exp(-dist * 1.45);
  vec3 sun = vec3(1.0, 0.84, 0.45) * rays * att * (0.9 * amt);
  return vec4(1.0 - (1.0 - tex(uv)) * (1.0 - clamp(sun, 0.0, 1.0)), 1.0);
}`,
  },

  // ---- 35mm Film Halation, Burn & Dust ----
  {
    id: 'gpu_halation_35mm', label: 'Quầng đỏ Phim 35mm', labelEn: '35mm Halation', badge: 'Halate',
    multiPassBloom: true,
    params: [
      { key: 'range', labelVi: 'Độ lan quầng', labelEn: 'Range', min: 10, max: 100, defaultValue: 55, step: 2, unit: '%' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec3 base = tex(uv);
  vec3 blur = texture(bloomTex, clamp(uv, 0.0, 1.0)).rgb;
  float hi = smoothstep(0.55 - 0.12 * uRange, 0.96, luma(blur));
  vec3 halo = vec3(1.0, 0.24, 0.08) * hi * (0.65 + 0.55 * uRange) * amt;
  return vec4(1.0 - (1.0 - base) * (1.0 - clamp(halo, 0.0, 1.0)), 1.0);
}`,
  },
  {
    id: 'gpu_film_burn_edge', label: 'Cháy viền Nhựa 16mm', labelEn: '16mm Film Burn', badge: '16mm',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float edge = smoothstep(0.32, 0.88, max(abs(p.x) / max(0.5, ASPECT * 0.5), abs(p.y) * 1.8));
  float n = noise(uv * vec2(5.5, 4.0) + vec2(time * 0.9, -time * 0.5));
  float ember = smoothstep(0.38, 0.86, edge * (0.65 + 0.75 * n)) * amt;
  vec3 burn = mix(vec3(0.95, 0.22, 0.04), vec3(1.0, 0.88, 0.38), ember);
  return vec4(1.0 - (1.0 - tex(uv)) * (1.0 - clamp(burn * ember, 0.0, 1.0)), 1.0);
}`,
  },
  {
    id: 'gpu_dust_scratches', label: 'Hạt bụi & Xước Phim', labelEn: 'Film Dust & Scratches', badge: 'Dust',
    glsl: `
vec4 effect(vec2 uv) {
  vec3 col = tex(uv);
  float f = floor(time * 16.0);
  float sx = hash(vec2(floor(uv.x * 180.0), f));
  float scratch = step(0.994 - 0.008 * amt, sx) * step(0.35, noise(vec2(uv.y * 6.0, f)));
  float speck = step(0.995 - 0.007 * amt, hash(floor(uv * res * 0.45) + f));
  vec3 marks = vec3(0.92, 0.88, 0.78) * clamp(scratch * 0.65 + speck, 0.0, 1.0) * amt;
  return vec4(clamp(col + marks, 0.0, 1.0), 1.0);
}`,
  },

  // ---- Prism, Kaleidoscope & Lens Vignette Glow ----
  {
    id: 'gpu_prism_split', label: 'Tách sắc Lăng Kính', labelEn: 'Prism Dispersion', badge: 'Prism',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float edge = pow(length(p), 1.4);
  vec2 dir = normalize(p + vec2(0.0001));
  float off = 0.028 * edge * amt;
  float r = tex(uv + dir * off).r;
  float g = tex(uv + dir * (off * 0.25)).g;
  float b = tex(uv - dir * off).b;
  return vec4(r, g, b, 1.0);
}`,
  },
  {
    id: 'gpu_kaleido_8', label: 'Kính vạn hoa 8 Cánh', labelEn: 'Kaleidoscope 8x', badge: 'Kaleid',
    params: [
      { key: 'speed', labelVi: 'Tốc độ xoay', labelEn: 'Spin speed', min: 0, max: 300, defaultValue: 100, step: 5, unit: '%' },
      { key: 'angle', labelVi: 'Góc khởi đầu', labelEn: 'Offset', min: -180, max: 180, defaultValue: 0, step: 5, unit: '°' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float r = length(p);
  float a = atan(p.y, p.x) + uAngle + time * 0.25 * uSpeed * amt;
  float sector = 2.0 * PI / 8.0;
  float ka = abs(mod(a, sector) - sector * 0.5);
  vec2 kuv = uncentered(vec2(cos(ka), sin(ka)) * r);
  return vec4(mix(tex(uv), texMirror(kuv), amt), 1.0);
}`,
  },
  {
    id: 'gpu_lens_vignette_glow', label: 'Tối góc & Sáng Tâm', labelEn: 'Center Spotlight', badge: 'Spot',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float d = length(p);
  float spot = 1.0 - smoothstep(0.18, 0.92, d);
  vec3 c = tex(uv);
  vec3 lit = c * (1.0 + 0.28 * spot * amt) * mix(1.0, 0.38 + 0.62 * spot, amt);
  return vec4(clamp(lit, 0.0, 1.0), 1.0);
}`,
  },

  // ---- VHS Tracking, Phosphor CRT & Cyber Scan ----
  {
    id: 'gpu_vhs_tracking', label: 'Nhiễu băng từ VHS', labelEn: 'VHS Tracking', badge: 'VHS',
    glsl: `
vec4 effect(vec2 uv) {
  float bandPos = fract(time * 0.22);
  float bandD = (uv.y - bandPos) / 0.07;
  float band = exp(-(bandD * bandD));
  float tear = (noise(vec2(uv.y * 42.0, time * 18.0)) - 0.5) * 0.045 * band * amt;
  float drift = sin(uv.y * 80.0 + time * 24.0) * 0.004 * amt;
  vec2 u = uv + vec2(tear + drift, 0.0);
  float chroma = 0.008 * amt;
  vec3 col = vec3(tex(u + vec2(chroma, 0.0)).r, tex(u).g, tex(u - vec2(chroma, 0.0)).b);
  float staticSnow = (hash(uv * res + time * 60.0) - 0.5) * 0.22 * band * amt;
  return vec4(clamp(col + staticSnow, 0.0, 1.0), 1.0);
}`,
  },
  {
    id: 'gpu_phosphor_crt', label: 'Màn hình CRT Phốt-pho', labelEn: 'CRT Phosphor', badge: 'CRT',
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  p *= 1.0 + dot(p, p) * 0.08 * amt;
  vec2 curv = p * 0.5 + 0.5;
  float inMask = step(0.0, curv.x) * step(curv.x, 1.0) * step(0.0, curv.y) * step(curv.y, 1.0);
  vec3 col = tex(curv);
  float scan = 1.0 - (0.28 * amt) * (0.5 + 0.5 * sin(curv.y * res.y * 0.75));
  float triad = 0.9 + 0.1 * sin(curv.x * res.x * 1.4);
  return vec4(col * scan * triad * inMask, 1.0);
}`,
  },
  {
    id: 'gpu_cyber_laser_scan', label: 'Quét tia Laser Cyber', labelEn: 'Cyber Laser Scan', badge: 'Laser',
    glsl: `
vec4 effect(vec2 uv) {
  vec3 col = tex(uv);
  float scanY = fract(time * 0.38);
  float beam = exp(-abs(uv.y - scanY) * mix(55.0, 26.0, amt));
  float edge = sobel(uv, 1.6 * PX);
  vec3 grid = vec3(0.1, 0.95, 1.0) * (beam * 0.85 + edge * beam * 1.8) * amt;
  return vec4(1.0 - (1.0 - col) * (1.0 - clamp(grid, 0.0, 1.0)), 1.0);
}`,
  },

  // ---- Spin Motion, Zoom Trail, Soft Bloom & Golden Dust ----
  {
    id: 'gpu_vortex_spin_blur', label: 'Mờ xoay Ly Tâm', labelEn: 'Centrifugal Spin Blur', badge: 'Vortex',
    params: [
      { key: 'range', labelVi: 'Độ xoay', labelEn: 'Spread', min: 10, max: 100, defaultValue: 50, step: 2, unit: '%' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec2 p = centered(uv);
  float r = length(p);
  float maxA = 0.24 * (0.4 + 1.2 * uRange) * r * amt;
  vec3 sum = vec3(0.0);
  for (int i = -4; i <= 4; i++) {
    float a = (float(i) / 4.0) * maxA;
    sum += tex(uncentered(rot(a) * p));
  }
  return vec4(sum / 9.0, 1.0);
}`,
  },
  {
    id: 'gpu_zoom_trail', label: 'Vệt tốc độ Zoom Trail', labelEn: 'Speed Zoom Trail', badge: 'Trail',
    params: [
      { key: 'range', labelVi: 'Độ kéo vệt', labelEn: 'Trail length', min: 10, max: 100, defaultValue: 50, step: 2, unit: '%' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec2 d = uv - 0.5;
  vec3 sum = vec3(0.0);
  float pull = mix(0.06, 0.28, uRange) * amt;
  for (int i = 0; i < 8; i++) {
    float k = float(i) / 7.0;
    vec2 su = 0.5 + d * (1.0 - k * pull);
    sum += tex(su);
  }
  return vec4(sum * 0.125, 1.0);
}`,
  },
  {
    id: 'gpu_soft_bloom_aura', label: 'Hào quang Sáng Mơ Màng', labelEn: 'Soft Bloom Aura', badge: 'Aura',
    multiPassBloom: true,
    params: [
      { key: 'range', labelVi: 'Độ tỏa sáng', labelEn: 'Glow radius', min: 10, max: 100, defaultValue: 55, step: 2, unit: '%' },
    ],
    glsl: `
vec4 effect(vec2 uv) {
  vec3 base = tex(uv);
  vec3 glow = texture(bloomTex, clamp(uv, 0.0, 1.0)).rgb;
  float mask = smoothstep(0.42 - 0.1 * uRange, 0.92, luma(glow));
  vec3 outCol = mix(base, 1.0 - (1.0 - base) * (1.0 - glow * mask * (0.65 + 0.55 * uRange)), amt);
  return vec4(clamp(outCol, 0.0, 1.0), 1.0);
}`,
  },
  {
    id: 'gpu_golden_dust', label: 'Hạt sáng Vàng Lấp Lánh', labelEn: 'Golden Sparkle Dust', badge: 'Sparkle',
    glsl: `
vec4 effect(vec2 uv) {
  vec3 base = tex(uv);
  vec2 grid = uv * vec2(18.0 * ASPECT, 18.0) + vec2(0.0, -time * 0.45);
  vec2 id = floor(grid);
  vec2 f = fract(grid) - 0.5;
  vec2 rnd = hash2(id);
  float twinkle = 0.5 + 0.5 * sin(time * (2.5 + rnd.x * 4.0) + rnd.y * 6.28);
  float dist = length(f - (rnd - 0.5) * 0.55);
  float particle = (1.0 - smoothstep(0.01, 0.16, dist)) * step(0.62, rnd.x) * twinkle * amt;
  vec3 dust = vec3(1.0, 0.84, 0.42) * particle * 1.25;
  return vec4(1.0 - (1.0 - base) * (1.0 - clamp(dust, 0.0, 1.0)), 1.0);
}`,
  },
];

const EFFECTS_BY_ID = new Map(GL_EFFECTS.map((effect) => [effect.id, effect]));

/** Older catalog effects whose name promised something their old renderer did not draw. */
const UPGRADED_EFFECTS: Record<string, string> = {
  fisheye_wide: 'gpu_fisheye',
  tilt_shift_mini: 'gpu_tilt_shift',
  heat_haze: 'gpu_heat',
  mirror_vertical: 'gpu_reflect',
  motion_blur_h: 'gpu_motion_blur',
  radial_focus: 'gpu_zoom_blur',
  xray_invert: 'gpu_xray',
  datamosh_shift: 'gpu_datamosh',
  duotone_crimson: 'gpu_duo_crimson',
  duotone_cobalt: 'gpu_duo_cobalt',
  duotone_gold: 'gpu_duo_gold',
};

/** Shader behind a catalog effect id, or null when the effect is drawn with Canvas 2D. */
export function resolveGlEffectId(effectId: string | undefined): string | null {
  if (!effectId) return null;
  if (EFFECTS_BY_ID.has(effectId)) return effectId;
  return Object.prototype.hasOwnProperty.call(UPGRADED_EFFECTS, effectId) ? UPGRADED_EFFECTS[effectId] : null;
}

/** Returns adjustable extra parameter descriptors (Speed, Range, Angle) for multi-param GPU shaders. */
export function getGlEffectParamSchemas(effectId: string | undefined): GlEffectParamSchema[] {
  const glId = resolveGlEffectId(effectId);
  const def = glId ? EFFECTS_BY_ID.get(glId) : undefined;
  return def?.params ? def.params : [];
}

const BLOOM_BLUR_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 sum = texture(uTex, clamp(vUv, 0.0, 1.0)).rgb * 0.227027;
  sum += texture(uTex, clamp(vUv + uDir * 1.384615, 0.0, 1.0)).rgb * 0.316216;
  sum += texture(uTex, clamp(vUv - uDir * 1.384615, 0.0, 1.0)).rgb * 0.316216;
  sum += texture(uTex, clamp(vUv + uDir * 3.230769, 0.0, 1.0)).rgb * 0.070270;
  sum += texture(uTex, clamp(vUv - uDir * 3.230769, 0.0, 1.0)).rgb * 0.070270;
  outColor = vec4(sum, 1.0);
}`;

interface GlState {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  vertexShader: WebGLShader;
  programs: Map<string, WebGLProgram | null>;
  srcTex: WebGLTexture;
  bloomTexA: WebGLTexture | null;
  bloomTexB: WebGLTexture | null;
  bloomFboA: WebGLFramebuffer | null;
  bloomFboB: WebGLFramebuffer | null;
  bloomW: number;
  bloomH: number;
  bloomBlurProgram: WebGLProgram | null;
}

let state: GlState | null = null;
let isUnavailable = false;

function createState(): GlState | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance',
  });
  if (!gl) {
    isUnavailable = true;
    return null;
  }
  const vertexShader = gl.createShader(gl.VERTEX_SHADER);
  if (!vertexShader) return null;
  gl.shaderSource(vertexShader, VERTEX_SHADER);
  gl.compileShader(vertexShader);
  if (!gl.getShaderParameter(vertexShader, gl.COMPILE_STATUS)) {
    gl.deleteShader(vertexShader);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const makeTex = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const srcTex = makeTex();

  let bloomBlurProgram: WebGLProgram | null = null;
  const bfs = gl.createShader(gl.FRAGMENT_SHADER);
  if (bfs) {
    gl.shaderSource(bfs, BLOOM_BLUR_SHADER);
    gl.compileShader(bfs);
    if (gl.getShaderParameter(bfs, gl.COMPILE_STATUS)) {
      const bp = gl.createProgram();
      if (bp) {
        gl.attachShader(bp, vertexShader);
        gl.attachShader(bp, bfs);
        gl.linkProgram(bp);
        if (gl.getProgramParameter(bp, gl.LINK_STATUS)) {
          bloomBlurProgram = bp;
        } else {
          gl.deleteProgram(bp);
        }
      }
    }
    gl.deleteShader(bfs);
  }

  return {
    canvas,
    gl,
    vertexShader,
    programs: new Map(),
    srcTex,
    bloomTexA: null,
    bloomTexB: null,
    bloomFboA: null,
    bloomFboB: null,
    bloomW: 0,
    bloomH: 0,
    bloomBlurProgram,
  };
}

function getState(): GlState | null {
  if (state && !state.gl.isContextLost()) return state;
  if (isUnavailable || typeof document === 'undefined') return null;
  // A lost context (driver reset, sleep) is replaced; only a failed WebGL2 context creation is final
  state = createState();
  return state;
}

function getProgram({ gl, vertexShader, programs }: GlState, effect: GlEffectDefinition): WebGLProgram | null {
  const cached = programs.get(effect.id);
  if (cached !== undefined) return cached;
  let program: WebGLProgram | null = null;
  const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
  if (fragmentShader) {
    gl.shaderSource(fragmentShader, PRELUDE + effect.glsl + MAIN);
    gl.compileShader(fragmentShader);
    if (!gl.getShaderParameter(fragmentShader, gl.COMPILE_STATUS)) {
      console.warn(`[GL effect] ${effect.id} fragment compile failed:`, gl.getShaderInfoLog(fragmentShader));
      gl.deleteShader(fragmentShader);
      if (!gl.isContextLost()) programs.set(effect.id, null);
      return null;
    }
    program = gl.createProgram();
    if (!program) {
      gl.deleteShader(fragmentShader);
      return null;
    }
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn(`[GL effect] ${effect.id} program link failed:`, gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      program = null;
    }
    gl.deleteShader(fragmentShader);
  }
  if (!gl.isContextLost()) programs.set(effect.id, program);
  return program;
}

/**
 * True when the effect will be drawn by a shader on this device. When false, callers keep the older
 * Canvas 2D look, so upgraded effects still show something without WebGL2.
 */
export function canRenderGlEffect(effectId: string | undefined): boolean {
  const glId = resolveGlEffectId(effectId);
  const effect = glId ? EFFECTS_BY_ID.get(glId) : undefined;
  const current = effect ? getState() : null;
  return Boolean(effect && current && getProgram(current, effect));
}

function ensureBloomPassTargets(st: GlState, bw: number, bh: number): boolean {
  const { gl } = st;
  if (!st.bloomBlurProgram) return false;
  if (!st.bloomTexA) {
    const mkTarget = () => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer()!;
      return { tex, fbo };
    };
    const a = mkTarget();
    const b = mkTarget();
    st.bloomTexA = a.tex;
    st.bloomFboA = a.fbo;
    st.bloomTexB = b.tex;
    st.bloomFboB = b.fbo;
  }
  if (st.bloomW !== bw || st.bloomH !== bh) {
    for (const [tex, fbo] of [
      [st.bloomTexA!, st.bloomFboA!],
      [st.bloomTexB!, st.bloomFboB!],
    ] as const) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    st.bloomW = bw;
    st.bloomH = bh;
  }
  return true;
}

/** Runs the shader over `source` and replaces the w×h area of `ctx`. Returns false if nothing was drawn. */
export function renderGlEffect(
  ctx: CanvasRenderingContext2D,
  source: TexImageSource,
  effectId: string,
  options: {
    timeSec: number;
    clipTimeSec?: number;
    clipDurationSec?: number;
    intensity?: number;
    params?: Record<string, number | string>;
    w: number;
    h: number;
  }
): boolean {
  const glId = resolveGlEffectId(effectId);
  const effect = glId ? EFFECTS_BY_ID.get(glId) : undefined;
  const current = effect ? getState() : null;
  const program = effect && current ? getProgram(current, effect) : null;
  if (!current || !program) return false;

  const { canvas, gl } = current;
  const rawW = Number.isFinite(options.w) ? options.w : 640;
  const rawH = Number.isFinite(options.h) ? options.h : 360;
  const w = Math.max(2, Math.round(rawW));
  const h = Math.max(2, Math.round(rawH));
  const safeTime = Number.isFinite(options.timeSec) ? options.timeSec : 0;
  const safeClipTime = Number.isFinite(options.clipTimeSec) ? options.clipTimeSec! : safeTime;
  const safeClipDuration = Number.isFinite(options.clipDurationSec) ? Math.max(0, options.clipDurationSec!) : 0;
  const safeIntensity = Number.isFinite(options.intensity) ? options.intensity! : 100;
  const speedNorm = Math.max(0, Math.min(4, Number(options.params?.speed ?? 100) / 100));
  const rangeNorm = Math.max(0, Math.min(1, Number(options.params?.range ?? 50) / 100));
  const angleRad = (Number(options.params?.angle ?? 0) * Math.PI) / 180;
  try {
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, current.srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    let activeBloomTex: WebGLTexture = current.srcTex;
    if (effect?.multiPassBloom && current.bloomBlurProgram) {
      const bw = Math.max(16, Math.round(w / 4));
      const bh = Math.max(16, Math.round(h / 4));
      if (ensureBloomPassTargets(current, bw, bh)) {
        const radiusScale = 0.6 + rangeNorm * 1.8;
        gl.viewport(0, 0, bw, bh);
        gl.useProgram(current.bloomBlurProgram);
        gl.bindFramebuffer(gl.FRAMEBUFFER, current.bloomFboA);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, current.srcTex);
        gl.uniform1i(gl.getUniformLocation(current.bloomBlurProgram, 'uTex'), 0);
        gl.uniform2f(gl.getUniformLocation(current.bloomBlurProgram, 'uDir'), radiusScale / bw, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, current.bloomFboB);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, current.bloomTexA);
        gl.uniform2f(gl.getUniformLocation(current.bloomBlurProgram, 'uDir'), 0, radiusScale / bh);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        activeBloomTex = current.bloomTexB!;
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, current.srcTex);
    gl.uniform1i(gl.getUniformLocation(program, 'src'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, activeBloomTex);
    gl.uniform1i(gl.getUniformLocation(program, 'bloomTex'), 1);
    gl.uniform2f(gl.getUniformLocation(program, 'res'), w, h);
    gl.uniform1f(gl.getUniformLocation(program, 'time'), safeTime);
    gl.uniform1f(gl.getUniformLocation(program, 'clipTime'), safeClipTime);
    gl.uniform1f(gl.getUniformLocation(program, 'clipDuration'), safeClipDuration);
    gl.uniform1f(gl.getUniformLocation(program, 'amt'), Math.max(0, Math.min(100, safeIntensity)) / 100);
    gl.uniform1f(gl.getUniformLocation(program, 'uSpeed'), speedNorm);
    gl.uniform1f(gl.getUniformLocation(program, 'uRange'), rangeNorm);
    gl.uniform1f(gl.getUniformLocation(program, 'uAngle'), angleRad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.drawImage(canvas, 0, 0, rawW, rawH);
    ctx.restore();
    return true;
  } catch (error) {
    console.warn(`[GL effect] ${effectId} could not be drawn:`, error);
    return false;
  }
}

// ---------- Library thumbnails ----------
const THUMB_W = 160;
const THUMB_H = 120;
/** Moment that shows most animated effects clearly */
const THUMB_TIME_SEC = 1.3;
const thumbUrls = new Map<string, Promise<string | null>>();
let sampleImage: Promise<HTMLImageElement | null> | null = null;
let thumbQueue: Promise<unknown> = Promise.resolve();

function loadSampleImage(): Promise<HTMLImageElement | null> {
  sampleImage ??= new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      sampleImage = null;
      resolve(null);
    };
    image.src = SAMPLE_IMAGE_URL;
  });
  return sampleImage;
}

/** Renders a still of the effect on the sample photo. Work is queued so opening the library stays smooth. */
export function getGlEffectThumbUrl(effectId: string): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const cached = thumbUrls.get(effectId);
  if (cached) return cached;
  const task = thumbQueue.then(async () => {
    const image = await loadSampleImage();
    if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) return null;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_W;
    canvas.height = THUMB_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const scale = Math.max(THUMB_W / image.naturalWidth, THUMB_H / image.naturalHeight);
    const drawW = image.naturalWidth * scale;
    const drawH = image.naturalHeight * scale;
    ctx.drawImage(image, (THUMB_W - drawW) / 2, (THUMB_H - drawH) / 2, drawW, drawH);
    const drawn = renderGlEffect(ctx, canvas, effectId, { timeSec: THUMB_TIME_SEC, w: THUMB_W, h: THUMB_H });
    const url = drawn ? canvas.toDataURL('image/jpeg', 0.86) : null;
    if (!url) thumbUrls.delete(effectId);
    return url;
  });
  thumbQueue = task.catch(() => null);
  thumbUrls.set(effectId, task);
  return task;
}
