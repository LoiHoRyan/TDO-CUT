/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MotifConfig, MotifPresetId, TimelineClip } from './timelineEngine';

export interface MotifPresetDef {
  id: MotifPresetId;
  labelVi: string;
  labelEn: string;
  descriptionVi: string;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultAccent: string;
  defaultPosition: MotifConfig['position'];
  defaultDurationSec: number;
}

export const MOTIF_PRESET_CATALOG: MotifPresetDef[] = [
  {
    id: 'countdown',
    labelVi: 'Đếm ngược Vòng Tròn (Countdown)',
    labelEn: 'Circular Countdown HUD',
    descriptionVi: 'Đếm ngược chính xác từng frame theo mốc thời gian timeline.',
    defaultTitle: 'CHUẨN BỊ...',
    defaultSubtitle: 'BẮT ĐẦU NGAY',
    defaultAccent: '#00CAE0',
    defaultPosition: 'center',
    defaultDurationSec: 5,
  },
  {
    id: 'lower_third',
    labelVi: 'Thẻ Giới Thiệu Nhân Vật (Lower Third)',
    labelEn: 'Broadcast Lower-Third',
    descriptionVi: 'Bảng tên trượt mượt với thanh nhấn neon & phụ đề phụ.',
    defaultTitle: 'TDOCUT STUDIO',
    defaultSubtitle: 'Creative Director · TDO-CUT',
    defaultAccent: '#00CAE0',
    defaultPosition: 'bottom',
    defaultDurationSec: 4.5,
  },
  {
    id: 'breaking_ticker',
    labelVi: 'Bản Tin Chạy Chữ (Scrolling Ticker)',
    labelEn: 'Scrolling News Ticker',
    descriptionVi: 'Chữ chạy ngang vô tận không giật khi xuất WebCodecs.',
    defaultTitle: 'TIN NÓNG 24H',
    defaultSubtitle: 'Đừng quên bấm Đăng Ký & Bật Chuông để không bỏ lỡ tập mới nhất!',
    defaultAccent: '#EF4444',
    defaultPosition: 'bottom',
    defaultDurationSec: 8,
  },
  {
    id: 'progress_bar',
    labelVi: 'Thanh Tiến Trình Chương (Progress Ribbon)',
    labelEn: 'Chapter Progress Bar',
    descriptionVi: 'Thanh tiến độ chạy đồng bộ từ 0% → 100% theo độ dài clip.',
    defaultTitle: 'PHẦN 1: MỞ ĐẦU',
    defaultSubtitle: 'TIMELINE PROGRESS',
    defaultAccent: '#10B981',
    defaultPosition: 'top',
    defaultDurationSec: 10,
  },
  {
    id: 'audio_visualizer',
    labelVi: 'Sóng Nhạc Động (Kinetic Equalizer)',
    labelEn: 'Deterministic Spectrum Bars',
    descriptionVi: '24 thanh phổ âm thanh đồng bộ theo thời gian thực khi render.',
    defaultTitle: 'NOW PLAYING',
    defaultSubtitle: '48kHz Studio Master',
    defaultAccent: '#A78BFA',
    defaultPosition: 'bottom',
    defaultDurationSec: 8,
  },
  {
    id: 'kpi_card',
    labelVi: 'Thẻ Đếm Số KPI (+% Metric)',
    labelEn: 'Animated KPI Counter Card',
    descriptionVi: 'Tăng số mượt theo hàm Ease-Out Cubic, cố định chuẩn từng frame.',
    defaultTitle: 'TỐC ĐỘ RENDER',
    defaultSubtitle: 'Tối ưu WebCodecs 60FPS',
    defaultAccent: '#FACC15',
    defaultPosition: 'top',
    defaultDurationSec: 4,
  },
];

export interface MotifFrameMetrics {
  localTimeSec: number;
  durationSec: number;
  progress: number;
  easedProgress: number;
  remainingSec: number;
  pct: number;
}

export function computeMotifFrameMetrics(localTimeSec: number, durationSec: number): MotifFrameMetrics {
  const safeDur = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 4);
  const safeT = Math.max(0, Math.min(safeDur, Number.isFinite(localTimeSec) ? localTimeSec : 0));
  const progress = Math.max(0, Math.min(1, safeT / safeDur));
  // Cubic ease-out for crisp broadcasts & KPI motion
  const easedProgress = 1 - Math.pow(1 - progress, 3);
  const remainingSec = Math.max(0, safeDur - safeT);
  return {
    localTimeSec: safeT,
    durationSec: safeDur,
    progress,
    easedProgress,
    remainingSec,
    pct: Math.round(progress * 100),
  };
}

function replaceJavascriptScheme(input: string): string {
  const lower = input.toLowerCase();
  const token = 'javascript';
  let out = '';
  let pos = 0;
  while (pos < input.length) {
    const idx = lower.indexOf(token, pos);
    if (idx === -1) {
      out += input.slice(pos);
      break;
    }
    let j = idx + token.length;
    while (j < input.length && /\s/.test(input[j])) j += 1;
    if (j < input.length && input[j] === ':') {
      out += `${input.slice(pos, idx)}blocked:`;
      pos = j + 1;
    } else {
      out += input.slice(pos, idx + token.length);
      pos = idx + token.length;
    }
  }
  return out;
}

function stripDisallowedAttributesInTag(tagContent: string): string {
  let out = '';
  let i = 0;
  const len = tagContent.length;
  // Preserve leading tag name (e.g. "svg" or "/rect")
  while (i < len && !/\s/.test(tagContent[i])) {
    out += tagContent[i];
    i += 1;
  }
  while (i < len) {
    while (i < len && /\s/.test(tagContent[i])) {
      out += tagContent[i];
      i += 1;
    }
    if (i >= len) break;
    if (tagContent[i] === '/') {
      out += '/';
      i += 1;
      continue;
    }
    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(tagContent[i])) {
      i += 1;
    }
    const attrName = tagContent.slice(nameStart, i);
    while (i < len && /\s/.test(tagContent[i])) i += 1;
    let attrRaw = attrName;
    if (i < len && tagContent[i] === '=') {
      i += 1;
      while (i < len && /\s/.test(tagContent[i])) i += 1;
      let val = '';
      const q = tagContent[i];
      if (q === '"' || q === "'") {
        const endQ = tagContent.indexOf(q, i + 1);
        const closePos = endQ === -1 ? len : endQ + 1;
        val = tagContent.slice(i, closePos);
        i = closePos;
      } else {
        const vStart = i;
        while (i < len && !/[\s>]/.test(tagContent[i])) i += 1;
        val = tagContent.slice(vStart, i);
      }
      attrRaw = `${attrName}=${val}`;
    }
    const lowerName = attrName.toLowerCase();
    if (/^on[a-z0-9_-]+$/.test(lowerName)) {
      continue;
    }
    out += replaceJavascriptScheme(attrRaw);
  }
  return out.trimEnd();
}

const BLOCKED_CONTAINER_TAGS = new Set(['script', 'foreignobject']);
const BLOCKED_ALL_TAGS = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed']);

/**
 * Strips script/iframe/foreignObject tags, inline event handlers, and javascript: URIs from user/AI Motif templates.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  let out = rawSvg;
  let prev: string;
  do {
    prev = out;
    let rebuilt = '';
    let i = 0;
    while (i < out.length) {
      const lt = out.indexOf('<', i);
      if (lt === -1) {
        rebuilt += out.slice(i);
        break;
      }
      rebuilt += out.slice(i, lt);

      // Scan closing '>' while respecting quotes and noticing unquoted nested '<'
      let j = lt + 1;
      let quoteChar: string | null = null;
      let nestedLt = -1;
      let gt = -1;
      while (j < out.length) {
        const c = out[j];
        if (quoteChar) {
          if (c === quoteChar) quoteChar = null;
        } else {
          if (c === '"' || c === "'") {
            quoteChar = c;
          } else if (c === '<') {
            nestedLt = j;
            break;
          } else if (c === '>') {
            gt = j;
            break;
          }
        }
        j += 1;
      }

      if (nestedLt !== -1) {
        rebuilt += out.slice(lt, nestedLt);
        i = nestedLt;
        continue;
      }
      if (gt === -1) {
        rebuilt += out.slice(lt);
        break;
      }

      const rawTagInner = out.slice(lt + 1, gt);
      const trimmedInner = rawTagInner.trim();
      const isClosing = trimmedInner.startsWith('/');
      const nameSlice = (isClosing ? trimmedInner.slice(1) : trimmedInner).trimStart();
      let nameEnd = 0;
      while (nameEnd < nameSlice.length && /[a-zA-Z0-9:_-]/.test(nameSlice[nameEnd])) {
        nameEnd += 1;
      }
      const tagNameLower = nameSlice.slice(0, nameEnd).toLowerCase();

      if (BLOCKED_ALL_TAGS.has(tagNameLower)) {
        if (!isClosing && BLOCKED_CONTAINER_TAGS.has(tagNameLower)) {
          const lowerTail = out.toLowerCase();
          const closeTagStart = lowerTail.indexOf(`</${tagNameLower}`, gt + 1);
          if (closeTagStart !== -1) {
            const closeTagEnd = out.indexOf('>', closeTagStart);
            i = closeTagEnd !== -1 ? closeTagEnd + 1 : out.length;
            continue;
          }
        }
        i = gt + 1;
        continue;
      }

      rebuilt += `<${stripDisallowedAttributesInTag(trimmedInner)}>`;
      i = gt + 1;
    }
    out = replaceJavascriptScheme(rebuilt);
  } while (out !== prev);
  return out.trim();
}

/**
 * Deterministic declarative token replacement ($t, $progress, $rem, $pct) for Motif templates.
 */
export function interpolateMotifTemplate(
  template: string,
  cfg: MotifConfig,
  metrics: MotifFrameMetrics
): string {
  const safeTpl = sanitizeSvgMarkup(template);
  return safeTpl
    .replace(/\{\{\s*t\s*\}\}/g, metrics.localTimeSec.toFixed(2))
    .replace(/\{\{\s*duration\s*\}\}/g, metrics.durationSec.toFixed(2))
    .replace(/\{\{\s*progress\s*\}\}/g, metrics.progress.toFixed(4))
    .replace(/\{\{\s*pct\s*\}\}/g, String(metrics.pct))
    .replace(/\{\{\s*rem\s*\}\}/g, Math.ceil(metrics.remainingSec).toString())
    .replace(/\{\{\s*title\s*\}\}/g, cfg.title || '')
    .replace(/\{\{\s*subtitle\s*\}\}/g, cfg.subtitle || '')
    .replace(/\{\{\s*accent\s*\}\}/g, cfg.accentColor || '#00CAE0');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Frame-accurate Canvas2D renderer shared identically between live Preview and WebCodecs Export.
 */
export function renderMotifToCanvas2D(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  clip: TimelineClip,
  timelineSec: number
): void {
  const motif = clip.motifConfig;
  if (!motif || clip.disabled) return;
  const localT = timelineSec - clip.startTime;
  if (localT < 0 || localT > clip.duration) return;

  const m = computeMotifFrameMetrics(localT, clip.duration);
  const accent = motif.accentColor || '#00CAE0';
  const bg = motif.bgColor || 'rgba(10, 14, 22, 0.84)';
  const textColor = motif.textColor || '#FFFFFF';
  const minDim = Math.min(canvasW, canvasH);
  const baseFont = Math.max(14, Math.round(minDim * 0.036));

  ctx.save();
  const clipOpacity = Math.max(0, Math.min(1, (clip.opacity ?? 100) / 100));
  // Smooth 0.25s fade in & out
  const envAlpha = Math.min(1, m.localTimeSec / 0.22, Math.max(0.05, m.remainingSec / 0.22));
  ctx.globalAlpha = clipOpacity * envAlpha;

  if (motif.presetId === 'countdown') {
    const cx = canvasW / 2;
    const cy = motif.position === 'top' ? canvasH * 0.24 : motif.position === 'bottom' ? canvasH * 0.74 : canvasH * 0.5;
    const radius = Math.max(36, Math.round(minDim * 0.14));
    const secCeil = Math.max(0, Math.ceil(m.remainingSec));
    const pulse = 1 + 0.06 * Math.exp(-((m.remainingSec % 1) * 6));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // Track ring
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(4, radius * 0.12);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.stroke();

    // Sweeping progress ring
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + (1 - m.progress) * Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(radius * 0.9)}px "JetBrains Mono", monospace`;
    ctx.fillText(String(secCeil), 0, 2);

    if (motif.title) {
      ctx.font = `700 ${Math.round(baseFont * 0.85)}px "Inter", sans-serif`;
      ctx.fillStyle = accent;
      ctx.fillText(motif.title, 0, radius + baseFont * 1.15);
    }
    ctx.restore();
  } else if (motif.presetId === 'breaking_ticker') {
    const barH = Math.max(38, Math.round(minDim * 0.08));
    const barY = motif.position === 'top' ? Math.round(canvasH * 0.04) : canvasH - barH - Math.round(canvasH * 0.05);
    ctx.fillStyle = bg;
    ctx.fillRect(0, barY, canvasW, barH);
    ctx.fillStyle = accent;
    ctx.fillRect(0, barY, Math.round(minDim * 0.24), barH);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(barH * 0.44)}px "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((motif.title || 'LIVE').slice(0, 14), Math.round(minDim * 0.12), barY + barH / 2, Math.round(minDim * 0.22));

    const msg = `${motif.subtitle || ''}   •   ${motif.subtitle || ''}`;
    const startX = Math.round(minDim * 0.26);
    ctx.save();
    ctx.beginPath();
    ctx.rect(startX, barY, canvasW - startX, barH);
    ctx.clip();
    ctx.font = `600 ${Math.round(barH * 0.42)}px "Inter", sans-serif`;
    const msgW = Math.max(canvasW * 0.6, ctx.measureText(msg).width);
    const offset = ((m.localTimeSec * Math.max(90, canvasW * 0.16)) % msgW);
    ctx.fillStyle = textColor;
    ctx.textAlign = 'left';
    ctx.fillText(msg, canvasW - offset, barY + barH / 2);
    ctx.restore();
  } else if (motif.presetId === 'progress_bar') {
    const padX = Math.round(canvasW * 0.06);
    const barW = canvasW - padX * 2;
    const barH = Math.max(10, Math.round(minDim * 0.02));
    const y = motif.position === 'bottom' ? canvasH - Math.round(canvasH * 0.08) : Math.round(canvasH * 0.05);

    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    drawRoundedRect(ctx, padX, y, barW, barH, barH / 2);
    ctx.fill();

    ctx.fillStyle = accent;
    drawRoundedRect(ctx, padX, y, Math.max(barH, barW * m.progress), barH, barH / 2);
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.font = `700 ${Math.round(baseFont * 0.78)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(motif.title || 'CHAPTER', padX, y - 6);
    ctx.textAlign = 'right';
    ctx.fillText(`${m.pct}%`, padX + barW, y - 6);
  } else if (motif.presetId === 'lower_third') {
    const enter = Math.min(1, m.localTimeSec / 0.35);
    const slideX = (1 - Math.pow(1 - enter, 3)) * -Math.round(canvasW * 0.12);
    const cardW = Math.min(canvasW * 0.82, Math.max(240, minDim * 0.56));
    const cardH = Math.max(58, Math.round(minDim * 0.135));
    const x = Math.round(canvasW * 0.06) + slideX;
    const y = motif.position === 'top' ? Math.round(canvasH * 0.08) : canvasH - cardH - Math.round(canvasH * 0.09);

    drawRoundedRect(ctx, x, y, cardW, cardH, 12);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Accent pill bar
    drawRoundedRect(ctx, x + 8, y + 8, 6, cardH - 16, 3);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = `800 ${Math.round(cardH * 0.34)}px "Inter", sans-serif`;
    ctx.fillText((motif.title || 'SPEAKER').slice(0, 32), x + 26, y + cardH * 0.36, cardW - 40);

    ctx.fillStyle = accent;
    ctx.font = `500 ${Math.round(cardH * 0.24)}px "Inter", sans-serif`;
    ctx.fillText((motif.subtitle || '').slice(0, 44), x + 26, y + cardH * 0.72, cardW - 40);
  } else if (motif.presetId === 'audio_visualizer') {
    const bars = 28;
    const areaW = canvasW * 0.76;
    const startX = (canvasW - areaW) / 2;
    const baseY = motif.position === 'top' ? Math.round(canvasH * 0.24) : canvasH - Math.round(canvasH * 0.09);
    const maxBarH = Math.max(36, Math.round(minDim * 0.14));
    const stepW = areaW / bars;
    const bw = Math.max(3, stepW * 0.58);

    for (let i = 0; i < bars; i++) {
      const hNorm =
        0.2 +
        0.42 * Math.abs(Math.sin(m.localTimeSec * 6.5 + i * 0.55)) +
        0.38 * Math.abs(Math.cos(m.localTimeSec * 4.2 - i * 0.31));
      const bh = Math.max(6, Math.round(maxBarH * hNorm));
      ctx.fillStyle = i % 2 === 0 ? accent : 'rgba(255,255,255,0.82)';
      drawRoundedRect(ctx, startX + i * stepW, baseY - bh, bw, bh, bw / 2);
      ctx.fill();
    }
    if (motif.title) {
      ctx.fillStyle = textColor;
      ctx.font = `700 ${Math.round(baseFont * 0.78)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(motif.title, canvasW / 2, baseY + baseFont * 1.1);
    }
  } else {
    // kpi_card or custom_svg declarative fallback card
    const targetVal = Number.isFinite(motif.paramValue) ? Number(motif.paramValue) : 100;
    const currentVal = Math.round(targetVal * m.easedProgress);
    const cardW = Math.min(canvasW * 0.78, Math.max(210, minDim * 0.42));
    const cardH = Math.max(76, Math.round(minDim * 0.17));
    const x = (canvasW - cardW) / 2;
    const y = motif.position === 'top' ? Math.round(canvasH * 0.08) : motif.position === 'bottom' ? canvasH - cardH - Math.round(canvasH * 0.1) : (canvasH - cardH) / 2;

    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `900 ${Math.round(cardH * 0.42)}px "JetBrains Mono", monospace`;
    ctx.fillText(`${currentVal}%`, canvasW / 2, y + cardH * 0.36);

    ctx.fillStyle = textColor;
    ctx.font = `700 ${Math.round(cardH * 0.22)}px "Inter", sans-serif`;
    ctx.fillText((motif.title || 'METRIC').slice(0, 32), canvasW / 2, y + cardH * 0.74, cardW - 24);
  }

  ctx.restore();
}
