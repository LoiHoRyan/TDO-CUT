/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MotifConfig, MotifPresetId, TimelineClip } from './timelineEngine';

export type MotifTemplateCategory = 'editorial' | 'commerce' | 'social' | 'hud';

export interface MotifPresetDef {
  id: MotifPresetId;
  category: MotifTemplateCategory;
  badge: string;
  labelVi: string;
  labelEn: string;
  descriptionVi: string;
  defaultTitle: string;
  defaultSubtitle: string;
  defaultAccent: string;
  defaultPosition: MotifConfig['position'];
  defaultDurationSec: number;
  defaultParamValue?: number;
}

export const MOTIF_PRESET_CATALOG: MotifPresetDef[] = [
  {
    id: 'lower_third',
    category: 'editorial',
    badge: 'Lower-Third',
    labelVi: 'Thanh Tên Nhân Vật (Lower Third)',
    labelEn: 'Broadcast Lower-Third',
    descriptionVi: 'Bảng tên trượt mượt với thanh nhấn neon & chức danh phụ.',
    defaultTitle: 'TDOCUT STUDIO',
    defaultSubtitle: 'Đạo diễn hình ảnh · TDO-CUT',
    defaultAccent: '#00CAE0',
    defaultPosition: 'bottom',
    defaultDurationSec: 4.5,
  },
  {
    id: 'price_tag',
    category: 'commerce',
    badge: 'Thẻ Giá',
    labelVi: 'Thẻ Giá & Flash Sale (Price CTA)',
    labelEn: 'Flash Sale Price Tag',
    descriptionVi: 'Huy hiệu giảm giá nảy mượt kèm giá chốt đơn & lời kêu gọi.',
    defaultTitle: '299.000đ',
    defaultSubtitle: 'Ưu đãi hôm nay · Miễn phí giao hàng',
    defaultAccent: '#F43F5E',
    defaultPosition: 'bottom',
    defaultDurationSec: 4.5,
    defaultParamValue: 35,
  },
  {
    id: 'pros_cons',
    category: 'editorial',
    badge: 'Ưu/Nhược',
    labelVi: 'Bảng Ưu / Nhược Điểm (Review Card)',
    labelEn: 'Pros & Cons Checklist',
    descriptionVi: 'Tách từng dòng bằng dấu | (dùng + cho ưu điểm, - cho nhược điểm).',
    defaultTitle: 'ĐÁNH GIÁ NHANH',
    defaultSubtitle: '+ Quay 4K chống rung mượt|+ Pin trâu 12 tiếng|- Giá hơi cao',
    defaultAccent: '#10B981',
    defaultPosition: 'center',
    defaultDurationSec: 5.5,
  },
  {
    id: 'kpi_card',
    category: 'editorial',
    badge: 'Số Liệu',
    labelVi: 'Số Liệu Nổi Bật (+% KPI Metric)',
    labelEn: 'Animated KPI Counter Card',
    descriptionVi: 'Đếm số mượt theo hàm Ease-Out Cubic, nổi bật thông số quan trọng.',
    defaultTitle: 'TỐC ĐỘ RENDER',
    defaultSubtitle: 'Tối ưu WebCodecs 60FPS',
    defaultAccent: '#FACC15',
    defaultPosition: 'top',
    defaultDurationSec: 4,
    defaultParamValue: 100,
  },
  {
    id: 'rec_hud',
    category: 'hud',
    badge: '● REC',
    labelVi: 'Khung Máy Quay ● REC (Camera HUD)',
    labelEn: 'Cinema Viewfinder REC HUD',
    descriptionVi: '4 góc ngắm máy quay, đèn REC chớp đỏ & timecode chạy thật.',
    defaultTitle: 'REC · 4K 60FPS',
    defaultSubtitle: 'ISO 400 · F1.8 · RAW',
    defaultAccent: '#EF4444',
    defaultPosition: 'center',
    defaultDurationSec: 6,
  },
  {
    id: 'callout_box',
    category: 'commerce',
    badge: 'Chú Thích',
    labelVi: 'Chú Thích Điểm Nhấn (Pointer Callout)',
    labelEn: 'Target Callout Pointer',
    descriptionVi: 'Vòng tâm ngắm phát sóng + đường chỉ dẫn vào chi tiết sản phẩm.',
    defaultTitle: 'Vật liệu Titan siêu nhẹ',
    defaultSubtitle: 'Chống trầy xước & tản nhiệt nhanh',
    defaultAccent: '#38BDF8',
    defaultPosition: 'center',
    defaultDurationSec: 4.5,
  },
  {
    id: 'rating_stars',
    category: 'commerce',
    badge: '5★ Review',
    labelVi: 'Thẻ Chấm Sao Đánh Giá (5-Star Rating)',
    labelEn: '5-Star Verdict Card',
    descriptionVi: 'Dàn sao vàng bật nảy tuần tự kèm điểm số tổng kết review.',
    defaultTitle: 'ĐÁNG MUA NHẤT TẦM GIÁ',
    defaultSubtitle: 'Tổng kết trải nghiệm thực tế sau 30 ngày',
    defaultAccent: '#F59E0B',
    defaultPosition: 'bottom',
    defaultDurationSec: 4.5,
    defaultParamValue: 5,
  },
  {
    id: 'social_cta',
    category: 'social',
    badge: 'Đăng Ký',
    labelVi: 'Nút Đăng Ký & Theo Dõi (Social CTA)',
    labelEn: 'Social Subscribe Pill',
    descriptionVi: 'Thẻ kêu gọi Follow / Đăng ký kênh với hiệu ứng bấm nút tự động.',
    defaultTitle: '@TDOCUT.OFFICIAL',
    defaultSubtitle: 'Bấm Đăng Ký & Thả Tim ủng hộ kênh nhé!',
    defaultAccent: '#EC4899',
    defaultPosition: 'bottom',
    defaultDurationSec: 4.5,
  },
  {
    id: 'chapter_card',
    category: 'editorial',
    badge: 'Chương 01',
    labelVi: 'Tiêu Đề Chương Tạp Chí (Chapter Title)',
    labelEn: 'Editorial Chapter Opener',
    descriptionVi: 'Số thứ tự chương phong cách tạp chí hiện đại kèm đường kẻ quét.',
    defaultTitle: 'BÍ QUYẾT DỰNG VIDEO TRIỆU VIEW',
    defaultSubtitle: 'Phần mở đầu & cách giữ chân người xem 3 giây đầu',
    defaultAccent: '#00CAE0',
    defaultPosition: 'center',
    defaultDurationSec: 4.5,
    defaultParamValue: 1,
  },
  {
    id: 'progress_bar',
    category: 'hud',
    badge: 'Tiến Trình',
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
    id: 'breaking_ticker',
    category: 'editorial',
    badge: 'Bản Tin',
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
    id: 'countdown',
    category: 'hud',
    badge: 'Đếm Ngược',
    labelVi: 'Đếm Ngược Vòng Tròn (Countdown)',
    labelEn: 'Circular Countdown HUD',
    descriptionVi: 'Đếm ngược chính xác từng frame theo mốc thời gian timeline.',
    defaultTitle: 'CHUẨN BỊ...',
    defaultSubtitle: 'BẮT ĐẦU NGAY',
    defaultAccent: '#00CAE0',
    defaultPosition: 'center',
    defaultDurationSec: 5,
  },
  {
    id: 'audio_visualizer',
    category: 'social',
    badge: 'Sóng Nhạc',
    labelVi: 'Sóng Nhạc Động (Kinetic Equalizer)',
    labelEn: 'Deterministic Spectrum Bars',
    descriptionVi: '28 thanh phổ âm thanh đồng bộ theo thời gian thực khi render.',
    defaultTitle: 'NOW PLAYING',
    defaultSubtitle: '48kHz Studio Master',
    defaultAccent: '#A78BFA',
    defaultPosition: 'bottom',
    defaultDurationSec: 8,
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
  // Smooth 0.22s fade in & out
  const envAlpha = Math.min(1, m.localTimeSec / 0.22, Math.max(0.05, m.remainingSec / 0.22));
  ctx.globalAlpha = clipOpacity * envAlpha;

  // Apply optional user pan & scale overrides from clip transform
  const userShiftX = ((clip.posX || 0) / 1920) * canvasW;
  const userShiftY = ((clip.posY || 0) / 1080) * canvasH;
  const userScale = Math.max(0.2, Math.min(4.0, (clip.scale ?? 100) / 100));
  if (Math.abs(userShiftX) > 0.5 || Math.abs(userShiftY) > 0.5 || Math.abs(userScale - 1) > 0.01) {
    ctx.translate(canvasW / 2 + userShiftX, canvasH / 2 + userShiftY);
    ctx.scale(userScale, userScale);
    ctx.translate(-canvasW / 2, -canvasH / 2);
  }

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
  } else if (motif.presetId === 'price_tag') {
    const enter = Math.min(1, m.localTimeSec / 0.32);
    const pop = 0.86 + 0.14 * (1 - Math.pow(1 - enter, 3));
    const cardW = Math.min(canvasW * 0.86, Math.max(250, minDim * 0.58));
    const cardH = Math.max(72, Math.round(minDim * 0.155));
    const cx = canvasW / 2;
    const cy =
      motif.position === 'top'
        ? Math.round(canvasH * 0.15)
        : motif.position === 'center'
        ? canvasH / 2
        : canvasH - cardH / 2 - Math.round(canvasH * 0.09);
    const discountPct = Math.round(Number.isFinite(motif.paramValue) ? Number(motif.paramValue) : 35);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    const x = -cardW / 2;
    const y = -cardH / 2;

    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Discount badge block on left
    const badgeW = Math.round(cardW * 0.26);
    drawRoundedRect(ctx, x + 8, y + 8, badgeW, cardH - 16, 11);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(cardH * 0.34)}px "JetBrains Mono", monospace`;
    ctx.fillText(discountPct > 0 ? `-${discountPct}%` : 'SALE', x + 8 + badgeW / 2, y + cardH * 0.5, badgeW - 8);

    // Price & CTA text on right
    const textX = x + badgeW + 22;
    const maxTextW = cardW - badgeW - 34;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FACC15';
    ctx.font = `900 ${Math.round(cardH * 0.4)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.title || '299.000đ').slice(0, 24), textX, y + cardH * 0.37, maxTextW);

    ctx.fillStyle = textColor;
    ctx.font = `600 ${Math.round(cardH * 0.21)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.subtitle || 'Mua ngay hôm nay').slice(0, 46), textX, y + cardH * 0.74, maxTextW);
    ctx.restore();
  } else if (motif.presetId === 'pros_cons') {
    const rawItems = (motif.subtitle || '+ Ưu điểm nổi bật|- Điểm cần lưu ý')
      .split(/\||\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    const rowH = Math.max(28, Math.round(minDim * 0.056));
    const headerH = Math.max(34, Math.round(minDim * 0.068));
    const cardW = Math.min(canvasW * 0.86, Math.max(260, minDim * 0.64));
    const cardH = headerH + rawItems.length * rowH + 20;
    const x = (canvasW - cardW) / 2;
    const y =
      motif.position === 'top'
        ? Math.round(canvasH * 0.08)
        : motif.position === 'bottom'
        ? canvasH - cardH - Math.round(canvasH * 0.08)
        : (canvasH - cardH) / 2;

    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header bar
    drawRoundedRect(ctx, x + 8, y + 8, cardW - 16, headerH - 6, 10);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = '#071013';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(headerH * 0.46)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.title || 'ĐÁNH GIÁ NHANH').slice(0, 34), canvasW / 2, y + 8 + (headerH - 6) / 2, cardW - 32);

    rawItems.forEach((item, idx) => {
      const rowAppear = Math.max(0, Math.min(1, (m.localTimeSec - idx * 0.12) / 0.25));
      if (rowAppear <= 0.02) return;
      const isCon = item.startsWith('-') || item.startsWith('✗') || item.startsWith('×');
      const cleanLabel = item.replace(/^[+\-✓✗×]\s*/, '');
      const rowY = y + headerH + 10 + idx * rowH + rowH / 2;

      ctx.save();
      ctx.globalAlpha *= rowAppear;
      const pillR = Math.max(8, Math.round(rowH * 0.3));
      const pillCx = x + 22;
      ctx.beginPath();
      ctx.arc(pillCx, rowY, pillR, 0, Math.PI * 2);
      ctx.fillStyle = isCon ? '#EF4444' : '#10B981';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(pillR * 1.15)}px "Inter", sans-serif`;
      ctx.fillText(isCon ? '−' : '✓', pillCx, rowY + 0.5);

      ctx.fillStyle = textColor;
      ctx.textAlign = 'left';
      ctx.font = `600 ${Math.round(rowH * 0.52)}px "Plus Jakarta Sans", "Inter", sans-serif`;
      ctx.fillText(cleanLabel.slice(0, 46), x + 22 + pillR + 12, rowY, cardW - 56);
      ctx.restore();
    });
  } else if (motif.presetId === 'rec_hud') {
    const padX = Math.round(canvasW * 0.055);
    const padY = Math.round(canvasH * 0.06);
    const arm = Math.max(18, Math.round(minDim * 0.045));
    const thick = Math.max(2, Math.round(minDim * 0.0045));
    const right = canvasW - padX;
    const bottom = canvasH - padY;

    // 4 L-shaped viewfinder corner brackets using fillRect (universal across browsers & mock tests)
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fillRect(padX, padY, arm, thick);
    ctx.fillRect(padX, padY, thick, arm);
    ctx.fillRect(right - arm, padY, arm, thick);
    ctx.fillRect(right - thick, padY, thick, arm);
    ctx.fillRect(padX, bottom - thick, arm, thick);
    ctx.fillRect(padX, bottom - arm, thick, arm);
    ctx.fillRect(right - arm, bottom - thick, arm, thick);
    ctx.fillRect(right - thick, bottom - arm, thick, arm);

    // Center subtle crosshair
    const chArm = Math.max(8, Math.round(minDim * 0.016));
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(canvasW / 2 - chArm, canvasH / 2 - 1, chArm * 2, 2);
    ctx.fillRect(canvasW / 2 - 1, canvasH / 2 - chArm, 2, chArm * 2);

    // Blinking REC dot + label top-left
    const blinkOn = Math.sin(m.localTimeSec * Math.PI * 3.2) >= -0.25;
    const dotR = Math.max(5, Math.round(minDim * 0.011));
    const hudY = padY + arm * 0.62;
    if (blinkOn) {
      ctx.beginPath();
      ctx.arc(padX + arm * 0.55, hudY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }
    ctx.fillStyle = textColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(baseFont * 0.72)}px "JetBrains Mono", monospace`;
    ctx.fillText((motif.title || 'REC · 4K 60FPS').slice(0, 28), padX + arm * 0.55 + dotR * 2.4, hudY);

    // Live running timecode bottom-left & spec badge top-right
    const totalFrames = Math.floor(m.localTimeSec * 30);
    const mm = String(Math.floor(totalFrames / 1800)).padStart(2, '0');
    const ss = String(Math.floor((totalFrames % 1800) / 30)).padStart(2, '0');
    const ff = String(totalFrames % 30).padStart(2, '0');
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = `700 ${Math.round(baseFont * 0.68)}px "JetBrains Mono", monospace`;
    ctx.fillText(`00:${mm}:${ss}:${ff}`, padX + arm * 0.4, bottom - arm * 0.55);

    if (motif.subtitle) {
      ctx.textAlign = 'right';
      ctx.fillStyle = accent;
      ctx.fillText(motif.subtitle.slice(0, 32), right - arm * 0.4, hudY);
    }
  } else if (motif.presetId === 'callout_box') {
    const enter = Math.min(1, m.localTimeSec / 0.35);
    const ease = 1 - Math.pow(1 - enter, 3);
    const targetX = Math.round(canvasW * 0.34);
    const targetY =
      motif.position === 'top'
        ? Math.round(canvasH * 0.32)
        : motif.position === 'bottom'
        ? Math.round(canvasH * 0.72)
        : Math.round(canvasH * 0.54);
    const ringR = Math.max(10, Math.round(minDim * 0.022));
    const pulseR = ringR * (1 + 0.55 * ((m.localTimeSec * 1.4) % 1));

    // Target beacon
    ctx.beginPath();
    ctx.arc(targetX, targetY, pulseR, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(targetX, targetY, Math.max(4, Math.round(ringR * 0.48)), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();

    // Floating callout card
    const boxW = Math.min(canvasW * 0.52, Math.max(190, minDim * 0.44));
    const boxH = Math.max(56, Math.round(minDim * 0.125));
    const boxX = Math.min(canvasW - boxW - 16, targetX + Math.round(minDim * 0.08));
    const boxY = Math.max(16, targetY - boxH - Math.round(minDim * 0.04));

    // Connector bar
    ctx.fillStyle = accent;
    ctx.fillRect(targetX, targetY - 1, Math.max(4, (boxX - targetX) * ease), 2.5);
    ctx.fillRect(boxX, boxY + boxH * 0.5, 4, Math.max(2, (targetY - (boxY + boxH * 0.5)) * ease));

    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = `800 ${Math.round(boxH * 0.31)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.title || 'Điểm nhấn sản phẩm').slice(0, 32), boxX + 14, boxY + boxH * 0.36, boxW - 24);

    ctx.fillStyle = accent;
    ctx.font = `500 ${Math.round(boxH * 0.23)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.subtitle || '').slice(0, 44), boxX + 14, boxY + boxH * 0.72, boxW - 24);
  } else if (motif.presetId === 'rating_stars') {
    const rating = Math.max(1, Math.min(5, Number.isFinite(motif.paramValue) ? Number(motif.paramValue) : 5));
    const cardW = Math.min(canvasW * 0.84, Math.max(240, minDim * 0.56));
    const cardH = Math.max(76, Math.round(minDim * 0.165));
    const x = (canvasW - cardW) / 2;
    const y =
      motif.position === 'top'
        ? Math.round(canvasH * 0.08)
        : motif.position === 'center'
        ? (canvasH - cardH) / 2
        : canvasH - cardH - Math.round(canvasH * 0.09);

    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const starsText = Array.from({ length: 5 }, (_, idx) => {
      const shown = m.localTimeSec >= idx * 0.08;
      return shown && idx < Math.round(rating) ? '★' : '☆';
    }).join(' ');

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `900 ${Math.round(cardH * 0.32)}px "Inter", sans-serif`;
    ctx.fillText(`${starsText}  ${rating.toFixed(1)}`, canvasW / 2, y + cardH * 0.32, cardW - 24);

    ctx.fillStyle = textColor;
    ctx.font = `800 ${Math.round(cardH * 0.23)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.title || 'ĐÁNG MUA NHẤT').slice(0, 36), canvasW / 2, y + cardH * 0.63, cardW - 28);

    if (motif.subtitle) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = `500 ${Math.round(cardH * 0.17)}px "Plus Jakarta Sans", "Inter", sans-serif`;
      ctx.fillText(motif.subtitle.slice(0, 48), canvasW / 2, y + cardH * 0.85, cardW - 28);
    }
  } else if (motif.presetId === 'social_cta') {
    const enter = Math.min(1, m.localTimeSec / 0.34);
    const slideY = (1 - Math.pow(1 - enter, 3)) * Math.round(minDim * 0.08);
    const cardW = Math.min(canvasW * 0.86, Math.max(255, minDim * 0.6));
    const cardH = Math.max(62, Math.round(minDim * 0.135));
    const x = (canvasW - cardW) / 2;
    const baseY =
      motif.position === 'top'
        ? Math.round(canvasH * 0.08)
        : motif.position === 'center'
        ? (canvasH - cardH) / 2
        : canvasH - cardH - Math.round(canvasH * 0.09);
    const y = baseY + slideY;

    drawRoundedRect(ctx, x, y, cardW, cardH, cardH / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Avatar circle
    const avR = Math.round((cardH - 16) / 2);
    const avCx = x + 10 + avR;
    const avCy = y + cardH / 2;
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(avR * 0.95)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    const initial = ((motif.title || 'T').replace(/^@/, '')[0] || 'T').toUpperCase();
    ctx.fillText(initial, avCx, avCy + 1);

    // Subscribe button on right with click-pulse at t=0.85s
    const clicked = m.localTimeSec >= 0.95;
    const clickPulse = 1 - 0.1 * Math.exp(-Math.pow((m.localTimeSec - 0.92) / 0.09, 2));
    const btnW = Math.round(cardW * 0.28);
    const btnH = Math.round(cardH * 0.62);
    const btnCx = x + cardW - 12 - btnW / 2;
    ctx.save();
    ctx.translate(btnCx, avCy);
    ctx.scale(clickPulse, clickPulse);
    drawRoundedRect(ctx, -btnW / 2, -btnH / 2, btnW, btnH, btnH / 2);
    ctx.fillStyle = clicked ? '#10B981' : accent;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(btnH * 0.42)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText(clicked ? 'ĐÃ ĐĂNG KÝ ✓' : 'ĐĂNG KÝ', 0, 1, btnW - 12);
    ctx.restore();

    // Handle & subtitle
    const tx = avCx + avR + 12;
    const maxTw = Math.max(60, cardW - (avR * 2 + 36) - btnW - 12);
    ctx.textAlign = 'left';
    ctx.fillStyle = textColor;
    ctx.font = `800 ${Math.round(cardH * 0.3)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.title || '@TDOCUT').slice(0, 26), tx, y + cardH * 0.37, maxTw);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `500 ${Math.round(cardH * 0.21)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.subtitle || 'Follow kênh ngay!').slice(0, 42), tx, y + cardH * 0.71, maxTw);
  } else if (motif.presetId === 'chapter_card') {
    const chNum = Math.max(1, Math.round(Number.isFinite(motif.paramValue) ? Number(motif.paramValue) : 1));
    const chLabel = `CHƯƠNG ${String(chNum).padStart(2, '0')}`;
    const cardW = Math.min(canvasW * 0.84, Math.max(250, minDim * 0.62));
    const cardH = Math.max(86, Math.round(minDim * 0.19));
    const x = (canvasW - cardW) / 2;
    const y =
      motif.position === 'top'
        ? Math.round(canvasH * 0.1)
        : motif.position === 'bottom'
        ? canvasH - cardH - Math.round(canvasH * 0.1)
        : (canvasH - cardH) / 2;

    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = bg;
    ctx.fill();

    // Sweeping editorial accent rule
    const ruleW = Math.max(24, (cardW - 40) * m.easedProgress);
    ctx.fillStyle = accent;
    ctx.fillRect(x + 20, y + cardH * 0.34, ruleW, 3);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(cardH * 0.19)}px "JetBrains Mono", monospace`;
    ctx.fillText(chLabel, x + 20, y + cardH * 0.2);

    ctx.fillStyle = textColor;
    ctx.font = `900 ${Math.round(cardH * 0.27)}px "Plus Jakarta Sans", "Inter", sans-serif`;
    ctx.fillText((motif.title || 'TIÊU ĐỀ CHƯƠNG').slice(0, 38), x + 20, y + cardH * 0.56, cardW - 40);

    if (motif.subtitle) {
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = `500 ${Math.round(cardH * 0.18)}px "Plus Jakarta Sans", "Inter", sans-serif`;
      ctx.fillText(motif.subtitle.slice(0, 52), x + 20, y + cardH * 0.81, cardW - 40);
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
