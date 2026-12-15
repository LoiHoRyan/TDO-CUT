/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface TemplateArtConfig {
  id: string;
  gradient: string;
  badgeText: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  title: string;
  subtitle?: string;
  sceneIndex?: number;
  totalScenes?: number;
}

export function parseHexStops(gradient: string): [string, string, string] {
  const matches = gradient.match(/#[0-9A-Fa-f]{6}/g) || [];
  const c1 = matches[0] || '#00CAE0';
  const c2 = matches[1] || '#1E1B4B';
  const c3 = matches[2] || matches[1] || '#0F172A';
  return [c1, c2, c3];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Renders a layered studio composition frame for Timeline scenes created from Templates or Poster Designs.
 */
export function renderTemplateSceneDataUrl(cfg: TemplateArtConfig): string {
  if (typeof document === 'undefined') return '';
  const cw = cfg.aspectRatio === '9:16' ? 540 : cfg.aspectRatio === '1:1' ? 640 : 960;
  const ch = cfg.aspectRatio === '9:16' ? 960 : cfg.aspectRatio === '1:1' ? 640 : 540;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const [c1, c2, c3] = parseHexStops(cfg.gradient);
  const sceneIdx = cfg.sceneIndex ?? 0;

  // 1. Deep studio dark base + rich multi-stop mesh gradient
  ctx.fillStyle = '#090B10';
  ctx.fillRect(0, 0, cw, ch);

  const baseGrad = ctx.createLinearGradient(0, 0, cw, ch);
  baseGrad.addColorStop(0, `${c1}D8`);
  baseGrad.addColorStop(0.55, `${c2}C0`);
  baseGrad.addColorStop(1, `${c3}EE`);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, cw, ch);

  // 2. Ambient radial light blooms (varied per scene index so slides feel distinct)
  const orbX = cw * (0.25 + ((sceneIdx * 0.27) % 0.6));
  const orbY = ch * (0.28 + ((sceneIdx * 0.19) % 0.45));
  const glow = ctx.createRadialGradient(orbX, orbY, cw * 0.02, orbX, orbY, cw * 0.55);
  glow.addColorStop(0, 'rgba(255,255,255,0.28)');
  glow.addColorStop(0.45, `${c1}44`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, cw, ch);

  // 3. Subtle architectural grid + safe-frame guides
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  const step = Math.round(cw / 10);
  for (let gx = step; gx < cw; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, ch);
    ctx.stroke();
  }
  for (let gy = step; gy < ch; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(cw, gy);
    ctx.stroke();
  }

  // 4. Inner glass card frame
  const padX = Math.round(cw * 0.08);
  const padY = Math.round(ch * 0.12);
  const boxW = cw - padX * 2;
  const boxH = ch - padY * 2;
  ctx.save();
  drawRoundedRect(ctx, padX, padY, boxW, boxH, 24);
  ctx.fillStyle = 'rgba(9, 12, 18, 0.46)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 5. Stylized audio spectrum / kinetic accent bars along bottom of inner card
  const barCount = 24;
  const barAreaW = boxW * 0.72;
  const barStartX = (cw - barAreaW) / 2;
  const barBaseY = padY + boxH - 28;
  for (let i = 0; i < barCount; i++) {
    const wave = 0.25 + 0.75 * Math.abs(Math.sin((i + sceneIdx * 2.1) * 0.55));
    const bh = Math.max(6, Math.round(28 * wave));
    const bw = Math.max(3, Math.floor(barAreaW / barCount) - 4);
    ctx.fillStyle = i % 3 === 0 ? c1 : 'rgba(255,255,255,0.45)';
    drawRoundedRect(ctx, barStartX + i * (barAreaW / barCount), barBaseY - bh, bw, bh, 2);
    ctx.fill();
  }

  // 6. Top pill badge (aspect + scene index)
  const pillText = cfg.totalScenes
    ? `${cfg.badgeText}  ·  SCENE ${sceneIdx + 1}/${cfg.totalScenes}`
    : `${cfg.badgeText}  ·  ${cfg.aspectRatio}`;
  ctx.font = `700 ${Math.round(cw * 0.024)}px "JetBrains Mono", monospace`;
  const pillW = Math.min(boxW * 0.85, ctx.measureText(pillText).width + 32);
  ctx.fillStyle = 'rgba(0, 202, 224, 0.18)';
  drawRoundedRect(ctx, (cw - pillW) / 2, padY + 26, pillW, 30, 15);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 202, 224, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#E0F7FA';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, cw / 2, padY + 41, pillW - 16);

  // 7. Crisp headline typography
  const headSize = Math.round(cw * (cfg.aspectRatio === '9:16' ? 0.068 : 0.052));
  ctx.font = `800 ${headSize}px "Inter", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 16;
  ctx.fillText(cfg.title.slice(0, 40), cw / 2, ch * 0.48, boxW * 0.86);
  ctx.shadowBlur = 0;

  if (cfg.subtitle) {
    ctx.font = `500 ${Math.round(headSize * 0.48)}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(228, 228, 231, 0.88)';
    ctx.fillText(cfg.subtitle.slice(0, 56), cw / 2, ch * 0.58, boxW * 0.8);
  }

  return canvas.toDataURL('image/png');
}

export type StockArtworkAspectRatio = '16:9' | '9:16' | '1:1';

export type StockArtworkVariant =
  | 'greenscreen'
  | 'countdown'
  | 'cinema'
  | 'glitch'
  | 'bokeh'
  | 'brand'
  | 'cloud'
  | 'studio';

export interface StockArtworkSpec {
  width: number;
  height: number;
  variant: StockArtworkVariant;
  palette: [string, string, string];
  accent: string;
  badge: string;
  cleanTitle: string;
  cleanCategory: string;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolveStockArtworkSpec(
  itemId: string,
  title: string,
  category: string,
  aspectRatio: StockArtworkAspectRatio = '16:9'
): StockArtworkSpec {
  const width = aspectRatio === '9:16' ? 720 : aspectRatio === '1:1' ? 960 : 1280;
  const height = aspectRatio === '9:16' ? 1280 : aspectRatio === '1:1' ? 960 : 720;
  const haystack = `${itemId} ${title} ${category}`.toLowerCase();

  let variant: StockArtworkVariant = 'studio';
  let palette: [string, string, string] = ['#00CAE0', '#1E1B4B', '#090D16'];
  let accent = '#00CAE0';

  if (haystack.includes('greenscreen') || haystack.includes('phông xanh') || haystack.includes('chroma')) {
    variant = 'greenscreen';
    palette = ['#00B14F', '#065F46', '#042F2E'];
    accent = '#34D399';
  } else if (haystack.includes('countdown') || haystack.includes('đếm ngược')) {
    variant = 'countdown';
    palette = ['#0D9488', '#0F172A', '#1E1B4B'];
    accent = '#2DD4BF';
  } else if (haystack.includes('glitch') || haystack.includes('cyberpunk') || haystack.includes('neon') || haystack.includes('rgb')) {
    variant = 'glitch';
    palette = ['#7C3AED', '#0F172A', '#0284C7'];
    accent = '#F43F5E';
  } else if (haystack.includes('bokeh') || haystack.includes('particle') || haystack.includes('film') || haystack.includes('burn')) {
    variant = 'bokeh';
    palette = ['#F59E0B', '#451A03', '#111827'];
    accent = '#FBBF24';
  } else if (haystack.includes('cinema') || haystack.includes('anamorphic') || haystack.includes('viewfinder') || haystack.includes('rec') || haystack.includes('overlay')) {
    variant = 'cinema';
    palette = ['#4F46E5', '#1E293B', '#090B10'];
    accent = '#EF4444';
  } else if (itemId.startsWith('brand-') || haystack.includes('brand') || haystack.includes('logo') || haystack.includes('lowerthird') || haystack.includes('badge') || haystack.includes('banner')) {
    variant = 'brand';
    palette = ['#2563EB', '#1E1B4B', '#0F172A'];
    accent = '#38BDF8';
  } else if (itemId.startsWith('cloud-') || haystack.includes('cloud') || haystack.includes('podcast') || haystack.includes('drone') || haystack.includes('voiceover')) {
    variant = 'cloud';
    palette = ['#0891B2', '#164E63', '#090D16'];
    accent = '#22D3EE';
  } else {
    const seed = hashSeed(`${itemId}:${title}`);
    const palettes: Array<[string, string, string]> = [
      ['#00CAE0', '#1E293B', '#090D16'],
      ['#EC4899', '#3B0764', '#0F172A'],
      ['#10B981', '#064E3B', '#090D16'],
      ['#F97316', '#431407', '#0F172A'],
    ];
    palette = palettes[seed % palettes.length];
    accent = palette[0];
  }

  const cleanTitle = (title || itemId || 'TDO CUT Stock Asset').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_-]+/g, ' ').trim();
  const cleanCategory = (category || 'STUDIO STOCK').trim();
  const badge = cleanCategory.toUpperCase().slice(0, 20);

  return {
    width,
    height,
    variant,
    palette,
    accent,
    badge,
    cleanTitle,
    cleanCategory,
  };
}

export function buildStockArtworkSvg(
  itemId: string,
  title: string,
  category: string,
  aspectRatio: StockArtworkAspectRatio = '16:9'
): string {
  const spec = resolveStockArtworkSpec(itemId, title, category, aspectRatio);
  const { width, height, variant, palette, accent, badge, cleanTitle } = spec;
  const [c1, c2, c3] = palette;
  const seed = hashSeed(`${itemId}:${title}:${category}`);
  const cx = Math.round(width * 0.5);
  const cy = Math.round(height * 0.46);
  const headSize = Math.round(Math.min(width, height) * 0.058);
  const subSize = Math.round(headSize * 0.48);

  const circles: string[] = [];
  for (let i = 0; i < 6; i++) {
    const px = Math.round((((seed >> (i * 4)) & 0xff) / 255) * width);
    const py = Math.round((((seed >> ((i * 5) % 24)) & 0xff) / 255) * height);
    const r = Math.round(Math.min(width, height) * (0.06 + (i % 3) * 0.045));
    circles.push(`<circle cx="${px}" cy="${py}" r="${r}" fill="${i % 2 === 0 ? accent : c1}" fill-opacity="${variant === 'bokeh' ? '0.26' : '0.14'}"/>`);
  }

  let motifSvg = '';
  if (variant === 'countdown') {
    const rOuter = Math.round(Math.min(width, height) * 0.24);
    const rInner = Math.round(rOuter * 0.72);
    motifSvg = `
      <circle cx="${cx}" cy="${cy - 20}" r="${rOuter}" fill="none" stroke="${accent}" stroke-opacity="0.65" stroke-width="5" stroke-dasharray="18 10"/>
      <circle cx="${cx}" cy="${cy - 20}" r="${rInner}" fill="${c2}" fill-opacity="0.45" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="2"/>
      <text x="${cx}" y="${cy - 4}" fill="#FFFFFF" font-family="Inter, system-ui, sans-serif" font-size="${Math.round(rOuter * 0.65)}" font-weight="900" text-anchor="middle">03</text>
    `;
  } else if (variant === 'cinema') {
    const barH = Math.round(height * 0.11);
    motifSvg = `
      <rect x="0" y="0" width="${width}" height="${barH}" fill="#040507"/>
      <rect x="0" y="${height - barH}" width="${width}" height="${barH}" fill="#040507"/>
      <circle cx="${Math.round(width * 0.12)}" cy="${Math.round(barH + 42)}" r="9" fill="#EF4444"/>
      <text x="${Math.round(width * 0.12) + 20}" y="${Math.round(barH + 48)}" fill="#FCA5A5" font-family="monospace" font-size="22" font-weight="700">REC · 4K 60FPS</text>
    `;
  } else if (variant === 'glitch') {
    motifSvg = `
      <rect x="${Math.round(width * 0.1)}" y="${Math.round(height * 0.26)}" width="${Math.round(width * 0.8)}" height="6" fill="#00CAE0" fill-opacity="0.7"/>
      <rect x="${Math.round(width * 0.14)}" y="${Math.round(height * 0.29)}" width="${Math.round(width * 0.68)}" height="4" fill="#F43F5E" fill-opacity="0.75"/>
      <rect x="${Math.round(width * 0.18)}" y="${Math.round(height * 0.74)}" width="${Math.round(width * 0.64)}" height="5" fill="#A855F7" fill-opacity="0.65"/>
    `;
  } else if (variant === 'greenscreen') {
    motifSvg = `
      <rect x="${Math.round(width * 0.08)}" y="${Math.round(height * 0.12)}" width="${Math.round(width * 0.84)}" height="${Math.round(height * 0.76)}" rx="24" fill="#00B14F" fill-opacity="0.28" stroke="#34D399" stroke-opacity="0.6" stroke-width="3" stroke-dasharray="14 10"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="bloom" cx="50%" cy="42%" r="60%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <rect width="${width}" height="${height}" fill="url(#bloom)"/>
  ${circles.join('\n  ')}
  ${motifSvg}
  <rect x="${Math.round(width * 0.07)}" y="${Math.round(height * 0.13)}" width="${Math.round(width * 0.86)}" height="${Math.round(height * 0.74)}" rx="22" fill="#090C14" fill-opacity="0.48" stroke="#FFFFFF" stroke-opacity="0.22" stroke-width="2"/>
  <rect x="${cx - 125}" y="${Math.round(height * 0.19)}" width="250" height="38" rx="19" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-opacity="0.8" stroke-width="1.5"/>
  <text x="${cx}" y="${Math.round(height * 0.19) + 25}" fill="#FFFFFF" font-family="monospace" font-size="18" font-weight="700" text-anchor="middle">${escapeXml(badge)} · ${aspectRatio}</text>
  <text x="${cx}" y="${Math.round(height * 0.62)}" fill="#FFFFFF" font-family="Inter, system-ui, sans-serif" font-size="${headSize}" font-weight="800" text-anchor="middle">${escapeXml(cleanTitle.slice(0, 38))}</text>
  <text x="${cx}" y="${Math.round(height * 0.62) + subSize + 18}" fill="#E4E4E7" fill-opacity="0.88" font-family="Inter, system-ui, sans-serif" font-size="${subSize}" font-weight="500" text-anchor="middle">TDO CUT STUDIO STOCK · ${escapeXml(itemId.toUpperCase())}</text>
</svg>`;
}

/**
 * Generates crisp procedural stock artwork / poster template data URLs for Studio Stock items
 * (high-res PNG via HTML5 Canvas in browser, deterministic SVG data URL under Node SSR).
 */
export function synthesizeStockArtworkDataUrl(
  itemId: string,
  title: string,
  category: string,
  aspectRatio: StockArtworkAspectRatio = '16:9'
): string {
  const svgFallback = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    buildStockArtworkSvg(itemId, title, category, aspectRatio)
  )}`;
  if (typeof document === 'undefined') {
    return svgFallback;
  }

  const spec = resolveStockArtworkSpec(itemId, title, category, aspectRatio);
  const { width: cw, height: ch, variant, palette, accent, badge, cleanTitle } = spec;
  const [c1, c2, c3] = palette;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return svgFallback;

  const grad = ctx.createLinearGradient(0, 0, cw, ch);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, c3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  const seed = hashSeed(`${itemId}:${title}:${category}`);
  const bloom = ctx.createRadialGradient(cw * 0.5, ch * 0.42, cw * 0.03, cw * 0.5, ch * 0.42, Math.max(cw, ch) * 0.55);
  bloom.addColorStop(0, `${accent}66`);
  bloom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, cw, ch);

  for (let i = 0; i < 8; i++) {
    const px = (((seed >> (i * 3)) & 0xff) / 255) * cw;
    const py = (((seed >> ((i * 5) % 24)) & 0xff) / 255) * ch;
    const r = Math.min(cw, ch) * (0.04 + (i % 4) * 0.035);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = variant === 'bokeh' ? `${accent}44` : 'rgba(255,255,255,0.08)';
    ctx.fill();
  }

  // Subtle architectural studio grid
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  const step = Math.round(cw / 12);
  for (let gx = step; gx < cw; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, ch);
    ctx.stroke();
  }
  for (let gy = step; gy < ch; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(cw, gy);
    ctx.stroke();
  }

  // Variant-specific studio overlays
  if (variant === 'cinema') {
    const barH = Math.round(ch * 0.11);
    ctx.fillStyle = '#040507';
    ctx.fillRect(0, 0, cw, barH);
    ctx.fillRect(0, ch - barH, cw, barH);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(cw * 0.1, barH + 36, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FCA5A5';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('REC · 4K 60FPS', cw * 0.1 + 18, barH + 43);
  } else if (variant === 'countdown') {
    const rad = Math.min(cw, ch) * 0.21;
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.setLineDash([18, 10]);
    ctx.beginPath();
    ctx.arc(cw / 2, ch * 0.42, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (variant === 'glitch') {
    ctx.fillStyle = 'rgba(0,202,224,0.65)';
    ctx.fillRect(cw * 0.1, ch * 0.25, cw * 0.8, 6);
    ctx.fillStyle = 'rgba(244,63,94,0.7)';
    ctx.fillRect(cw * 0.14, ch * 0.28, cw * 0.68, 4);
  }

  // Glass frame
  const padX = Math.round(cw * 0.07);
  const padY = Math.round(ch * 0.13);
  const boxW = cw - padX * 2;
  const boxH = ch - padY * 2;
  ctx.save();
  drawRoundedRect(ctx, padX, padY, boxW, boxH, 22);
  ctx.fillStyle = 'rgba(9, 12, 20, 0.46)';
  ctx.fill();
  ctx.strokeStyle = variant === 'greenscreen' ? 'rgba(52, 211, 153, 0.65)' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Category badge pill
  const pillText = `${badge} · ${aspectRatio}`;
  ctx.font = `700 ${Math.round(cw * 0.018)}px "JetBrains Mono", monospace`;
  const pillW = Math.min(boxW * 0.8, ctx.measureText(pillText).width + 38);
  ctx.fillStyle = `${accent}33`;
  drawRoundedRect(ctx, (cw - pillW) / 2, padY + 28, pillW, 34, 17);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, cw / 2, padY + 45, pillW - 18);

  // Crisp title + subtitle
  const headSize = Math.round(Math.min(cw, ch) * 0.062);
  ctx.font = `800 ${headSize}px "Inter", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 16;
  ctx.fillText(cleanTitle.slice(0, 38), cw / 2, ch * 0.56, boxW * 0.86);
  ctx.shadowBlur = 0;

  ctx.font = `500 ${Math.round(headSize * 0.45)}px "Inter", system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(228, 228, 231, 0.88)';
  ctx.fillText(`TDO CUT STUDIO STOCK · ${itemId.toUpperCase()}`, cw / 2, ch * 0.66, boxW * 0.82);

  return canvas.toDataURL('image/png');
}
