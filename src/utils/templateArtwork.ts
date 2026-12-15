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
