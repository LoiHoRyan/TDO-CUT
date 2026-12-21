/**
 * Real-designer editorial cover layouts, palettes, and multi-scene template
 * storyboards for TDO-CUT Home Templates and Cover Studio.
 */

export type CoverLayoutId =
  | 'split_editorial'
  | 'creator_bold'
  | 'film_minimal'
  | 'versus_split'
  | 'tutorial_card'
  | 'shorts_hook';

export type CoverAspectRatio = '16:9' | '9:16' | '1:1';

export type CoverFontId = 'vietnam' | 'oswald' | 'serif' | 'montserrat' | 'mono';

export interface CoverPalettePreset {
  id: string;
  labelVi: string;
  labelEn: string;
  bgPrimary: string;
  bgSecondary: string;
  accent: string;
  accentText: string;
  textPrimary: string;
  textMuted: string;
  paperCard: string;
}

export interface CoverLayoutMeta {
  id: CoverLayoutId;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
  defaultRatio: CoverAspectRatio;
  defaultPaletteId: string;
  defaultFontId: CoverFontId;
  sampleEyebrow: string;
  sampleHeadline: string;
  sampleSubheadline: string;
  sampleBadge: string;
}

export interface EditorialCoverConfig {
  layoutId: CoverLayoutId;
  paletteId: string;
  fontId: CoverFontId;
  aspectRatio: CoverAspectRatio;
  eyebrow: string;
  headline: string;
  subheadline: string;
  badgeText: string;
  photoScrimOpacity?: number; // 0..0.85
  includeText?: boolean;
}

export const COVER_PALETTES: readonly CoverPalettePreset[] = [
  {
    id: 'sun_yellow',
    labelVi: 'Vàng Đen Nổi Bật',
    labelEn: 'Creator Yellow & Ink',
    bgPrimary: '#141519',
    bgSecondary: '#20222A',
    accent: '#FACC15',
    accentText: '#111827',
    textPrimary: '#FFFFFF',
    textMuted: '#D4D4D8',
    paperCard: '#FEF08A',
  },
  {
    id: 'editorial_paper',
    labelVi: 'Báo Giấy Trắng Đỏ',
    labelEn: 'Editorial Paper & Red',
    bgPrimary: '#F8F5EE',
    bgSecondary: '#EBE5D8',
    accent: '#DC2626',
    accentText: '#FFFFFF',
    textPrimary: '#111827',
    textMuted: '#4B5563',
    paperCard: '#FFFFFF',
  },
  {
    id: 'navy_gold',
    labelVi: 'Navy & Vàng Đồng',
    labelEn: 'Navy & Warm Brass',
    bgPrimary: '#0F1B2D',
    bgSecondary: '#1B2D47',
    accent: '#F59E0B',
    accentText: '#111827',
    textPrimary: '#F8FAFC',
    textMuted: '#CBD5E1',
    paperCard: '#16253B',
  },
  {
    id: 'mint_charcoal',
    labelVi: 'Than Chì & Bạc Hà',
    labelEn: 'Charcoal & Studio Teal',
    bgPrimary: '#16191F',
    bgSecondary: '#222731',
    accent: '#00CAE0',
    accentText: '#071013',
    textPrimary: '#F8FAFC',
    textMuted: '#CBD5E1',
    paperCard: '#1E242E',
  },
  {
    id: 'crimson_news',
    labelVi: 'Đỏ Tin Nóng',
    labelEn: 'Breaking Crimson',
    bgPrimary: '#1C0D12',
    bgSecondary: '#7F1D1D',
    accent: '#FFFFFF',
    accentText: '#991B1B',
    textPrimary: '#FFFFFF',
    textMuted: '#FECACA',
    paperCard: '#DC2626',
  },
  {
    id: 'warm_cream',
    labelVi: 'Kem Film Cổ Điển',
    labelEn: 'Warm 35mm Cream',
    bgPrimary: '#EFECE4',
    bgSecondary: '#DDD6C7',
    accent: '#9A3412',
    accentText: '#FFFFFF',
    textPrimary: '#1C1917',
    textMuted: '#57534E',
    paperCard: '#FAF8F4',
  },
];

export const COVER_FONTS: ReadonlyArray<{
  id: CoverFontId;
  label: string;
  cssFamily: string;
}> = [
  { id: 'vietnam', label: 'Be Vietnam Pro (Hiện đại)', cssFamily: '"Be Vietnam Pro", "Inter", system-ui, sans-serif' },
  { id: 'oswald', label: 'Oswald Condensed (Tiêu đề YouTube)', cssFamily: '"Oswald", "Arial Narrow", system-ui, sans-serif' },
  { id: 'serif', label: 'Playfair Display (Tạp chí / Film)', cssFamily: '"Playfair Display", Georgia, serif' },
  { id: 'montserrat', label: 'Montserrat ExtraBold (Quảng cáo)', cssFamily: '"Montserrat", "Inter", system-ui, sans-serif' },
  { id: 'mono', label: 'JetBrains Mono (Kỹ thuật / Tin tức)', cssFamily: '"JetBrains Mono", Consolas, monospace' },
];

export const COVER_LAYOUTS: readonly CoverLayoutMeta[] = [
  {
    id: 'creator_bold',
    labelVi: 'Review Đậm Nét',
    labelEn: 'Bold Creator Review',
    descVi: 'Chữ to nổi bật kèm thanh đánh dấu màu tương phản cao chuẩn YouTube',
    descEn: 'High-contrast marker highlight strip behind bold YouTube typography',
    defaultRatio: '16:9',
    defaultPaletteId: 'sun_yellow',
    defaultFontId: 'oswald',
    sampleEyebrow: 'TRẢI NGHIỆM 30 NGÀY',
    sampleHeadline: 'CẦN NÂNG CẤP HAY GIỮ NGUYÊN?',
    sampleSubheadline: 'Đánh giá ưu nhược điểm thực tế từ góc nhìn người dùng',
    sampleBadge: 'REVIEW 2026',
  },
  {
    id: 'split_editorial',
    labelVi: 'Tạp Chí Chia Đôi',
    labelEn: 'Split Editorial / Podcast',
    descVi: 'Bố cục tách 2 mảng bất đối xứng sạch sẽ cho Podcast và Video phân tích',
    descEn: 'Asymmetric 2-panel editorial layout built for podcasts and essays',
    defaultRatio: '16:9',
    defaultPaletteId: 'editorial_paper',
    defaultFontId: 'vietnam',
    sampleEyebrow: 'TẬP 18 · CHUYÊN ĐỀ',
    sampleHeadline: 'Tư duy dựng video giữ chân người xem 3 giây đầu',
    sampleSubheadline: 'Phân tích nhịp cắt, ánh sáng và cách kể chuyện trực diện',
    sampleBadge: 'PODCAST',
  },
  {
    id: 'film_minimal',
    labelVi: 'Vlog Film 35mm',
    labelEn: 'Minimalist 35mm Vlog',
    descVi: 'Viền khung ảnh triển lãm tối giản, tinh tế cho Travel Vlog & Lookbook',
    descEn: 'Gallery mat frame with wide-tracked editorial typography for travel vlogs',
    defaultRatio: '16:9',
    defaultPaletteId: 'warm_cream',
    defaultFontId: 'serif',
    sampleEyebrow: 'KYOTO · AUTUMN DIARY',
    sampleHeadline: 'Một ngày đi bộ qua những con phố cổ',
    sampleSubheadline: 'Nhật ký hành trình · Quay 4K 24fps',
    sampleBadge: 'KODAK 2383',
  },
  {
    id: 'versus_split',
    labelVi: 'So Sánh A / B (VS)',
    labelEn: 'Comparison VS Split',
    descVi: 'Chia đôi trái/phải với huy hiệu VS ở tâm cho video so sánh Trước/Sau',
    descEn: 'Dual side-by-side layout with center VS emblem for comparisons',
    defaultRatio: '16:9',
    defaultPaletteId: 'navy_gold',
    defaultFontId: 'montserrat',
    sampleEyebrow: 'SO SÁNH CHI TIẾT',
    sampleHeadline: 'BẢN TIÊU CHUẨN vs BẢN PRO',
    sampleSubheadline: 'Khác biệt thực sự nằm ở chi tiết nhỏ bên trong',
    sampleBadge: 'VS TEST',
  },
  {
    id: 'tutorial_card',
    labelVi: 'Hướng Dẫn Từng Bước',
    labelEn: 'Step Guide / Tutorial',
    descVi: 'Thẻ tiêu đề có số bước rõ ràng, sạch mắt cho video mẹo vặt & chia sẻ',
    descEn: 'Clean numbered guide card tailored for how-to and workflow videos',
    defaultRatio: '16:9',
    defaultPaletteId: 'mint_charcoal',
    defaultFontId: 'vietnam',
    sampleEyebrow: 'HƯỚNG DẪN NHANH · 03 BƯỚC',
    sampleHeadline: 'Chỉnh màu & Lọc tạp âm giọng nói trong 2 phút',
    sampleSubheadline: 'Áp dụng trực tiếp trên Timeline không cần plugin ngoài',
    sampleBadge: 'TIPS 01',
  },
  {
    id: 'shorts_hook',
    labelVi: 'Hook Shorts / Tin Nóng',
    labelEn: 'Shorts Tape Headline',
    descVi: 'Băng tiêu đề nền sáng trên đầu khung dọc 9:16 thu hút click ngay lập tức',
    descEn: 'Vertical top-paper hook banner designed for Shorts, Reels & TikTok',
    defaultRatio: '9:16',
    defaultPaletteId: 'crimson_news',
    defaultFontId: 'vietnam',
    sampleEyebrow: 'TIN CẬP NHẬT',
    sampleHeadline: 'Đừng mắc 3 lỗi cắt cảnh này khi đăng video dọc!',
    sampleSubheadline: 'Xem hết 15 giây để tránh tụt tương tác',
    sampleBadge: 'LƯU Ý',
  },
];

export function resolveCoverPalette(paletteId: string): CoverPalettePreset {
  return COVER_PALETTES.find((p) => p.id === paletteId) || COVER_PALETTES[0];
}

export function resolveCoverLayout(layoutId: CoverLayoutId): CoverLayoutMeta {
  return COVER_LAYOUTS.find((l) => l.id === layoutId) || COVER_LAYOUTS[0];
}

export function resolveCoverDimensions(aspectRatio: CoverAspectRatio): { width: number; height: number } {
  if (aspectRatio === '9:16') return { width: 1080, height: 1920 };
  if (aspectRatio === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines) break;
      }
    }
    if (lines.length < maxLines && current) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

function drawRectRounded(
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

function drawCoverPhoto(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  imgW: number,
  imgH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  scrimOpacity: number
) {
  if (imgW <= 0 || imgH <= 0 || dw <= 0 || dh <= 0) return;
  const scale = Math.max(dw / imgW, dh / imgH);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (imgW - sw) * 0.5;
  const sy = (imgH - sh) * 0.5;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  if (scrimOpacity > 0.01) {
    ctx.fillStyle = `rgba(9, 11, 16, ${Math.min(0.88, Math.max(0, scrimOpacity)).toFixed(2)})`;
    ctx.fillRect(dx, dy, dw, dh);
  }
}

/**
 * Renders a crisp, human-designer editorial cover or thumbnail to a PNG data URL.
 * Returns `''` safely under SSR / non-DOM environments.
 */
export function renderEditorialCoverDataUrl(
  cfg: EditorialCoverConfig,
  photo?: { element: CanvasImageSource; width: number; height: number } | null
): string {
  if (typeof document === 'undefined') return '';
  const { width: w, height: h } = resolveCoverDimensions(cfg.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette = resolveCoverPalette(cfg.paletteId);
  const fontSpec = COVER_FONTS.find((f) => f.id === cfg.fontId) || COVER_FONTS[0];
  const includeText = cfg.includeText !== false;
  const scrim = cfg.photoScrimOpacity ?? 0.42;
  const isVertical = cfg.aspectRatio === '9:16';

  // Base clean fill
  ctx.fillStyle = palette.bgPrimary;
  ctx.fillRect(0, 0, w, h);

  if (cfg.layoutId === 'split_editorial') {
    const splitX = isVertical ? w : Math.round(w * 0.54);
    const splitY = isVertical ? Math.round(h * 0.54) : h;

    // Left / Top Editorial Block
    ctx.fillStyle = palette.bgPrimary;
    ctx.fillRect(0, 0, splitX, splitY);

    // Right / Bottom Photo or Secondary Editorial Panel
    if (isVertical) {
      ctx.fillStyle = palette.bgSecondary;
      ctx.fillRect(0, splitY, w, h - splitY);
      if (photo) {
        drawCoverPhoto(ctx, photo.element, photo.width, photo.height, 0, splitY, w, h - splitY, scrim * 0.6);
      } else {
        // Architectural diagonal bands (clean graphic editorial)
        ctx.fillStyle = palette.accent;
        ctx.fillRect(0, splitY, w, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(Math.round(w * 0.1), splitY + 80, Math.round(w * 0.8), Math.round((h - splitY) * 0.68));
      }
    } else {
      ctx.fillStyle = palette.bgSecondary;
      ctx.fillRect(splitX, 0, w - splitX, h);
      if (photo) {
        drawCoverPhoto(ctx, photo.element, photo.width, photo.height, splitX, 0, w - splitX, h, scrim * 0.5);
      } else {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(splitX, 0, 10, h);
        ctx.strokeStyle = `${palette.textMuted}33`;
        ctx.lineWidth = 2;
        ctx.strokeRect(splitX + 42, 48, w - splitX - 84, h - 96);
      }
    }

    if (includeText) {
      const pad = Math.round(w * 0.065);
      const maxTextW = (isVertical ? w : splitX) - pad * 1.8;
      // Accent bar
      ctx.fillStyle = palette.accent;
      ctx.fillRect(pad, pad, 64, 8);

      if (cfg.eyebrow.trim()) {
        ctx.font = `700 ${Math.round(w * 0.022)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = palette.accent;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(cfg.eyebrow.trim().toUpperCase().slice(0, 36), pad, pad + 26);
      }

      const headPx = Math.round(w * (isVertical ? 0.062 : 0.048));
      ctx.font = `800 ${headPx}px ${fontSpec.cssFamily}`;
      ctx.fillStyle = palette.textPrimary;
      const lines = wrapTextLines(ctx, cfg.headline || 'TDOCUT STUDIO', maxTextW, 4);
      let curY = pad + 78;
      for (const ln of lines) {
        ctx.fillText(ln, pad, curY);
        curY += Math.round(headPx * 1.18);
      }

      if (cfg.subheadline.trim()) {
        const subPx = Math.round(w * 0.023);
        ctx.font = `500 ${subPx}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = palette.textMuted;
        const subLines = wrapTextLines(ctx, cfg.subheadline, maxTextW, 2);
        let subY = curY + 18;
        for (const sl of subLines) {
          ctx.fillText(sl, pad, subY);
          subY += Math.round(subPx * 1.3);
        }
      }

      if (cfg.badgeText.trim()) {
        const bText = cfg.badgeText.trim().toUpperCase().slice(0, 20);
        ctx.font = `800 ${Math.round(w * 0.02)}px ${fontSpec.cssFamily}`;
        const bw = ctx.measureText(bText).width + 32;
        const bx = isVertical ? pad : w - bw - 36;
        const by = isVertical ? h - 84 : h - 76;
        ctx.fillStyle = palette.accent;
        drawRectRounded(ctx, bx, by, bw, 40, 6);
        ctx.fill();
        ctx.fillStyle = palette.accentText;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bText, bx + bw / 2, by + 20);
      }
    }
  } else if (cfg.layoutId === 'film_minimal') {
    const framePad = Math.round(Math.min(w, h) * 0.065);
    ctx.fillStyle = palette.bgPrimary;
    ctx.fillRect(0, 0, w, h);

    // Gallery mat frame inner area
    const innerX = framePad;
    const innerY = framePad;
    const innerW = w - framePad * 2;
    const innerH = h - framePad * 2;
    ctx.fillStyle = palette.bgSecondary;
    ctx.fillRect(innerX, innerY, innerW, innerH);
    if (photo) {
      drawCoverPhoto(ctx, photo.element, photo.width, photo.height, innerX, innerY, innerW, innerH, scrim);
    }
    ctx.strokeStyle = `${palette.textMuted}55`;
    ctx.lineWidth = 2;
    ctx.strokeRect(innerX, innerY, innerW, innerH);

    if (includeText) {
      const textOnPhotoColor = photo ? '#FFFFFF' : palette.textPrimary;
      const mutedOnPhotoColor = photo ? '#E2E8F0' : palette.textMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (cfg.eyebrow.trim()) {
        ctx.font = `600 ${Math.round(w * 0.02)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = photo ? '#FDE68A' : palette.accent;
        ctx.fillText(cfg.eyebrow.trim().toUpperCase().slice(0, 42), w / 2, innerY + innerH * 0.3);
      }

      const headPx = Math.round(w * (isVertical ? 0.062 : 0.052));
      ctx.font = `800 ${headPx}px ${fontSpec.cssFamily}`;
      ctx.fillStyle = textOnPhotoColor;
      const lines = wrapTextLines(ctx, cfg.headline || 'NHẬT KÝ HÀNH TRÌNH', innerW * 0.82, 3);
      const blockStart = h * 0.48 - ((lines.length - 1) * headPx * 1.15) / 2;
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, w / 2, blockStart + idx * headPx * 1.18);
      });

      if (cfg.subheadline.trim()) {
        ctx.font = `500 ${Math.round(w * 0.022)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = mutedOnPhotoColor;
        ctx.fillText(cfg.subheadline.trim().slice(0, 60), w / 2, innerY + innerH * 0.74, innerW * 0.85);
      }

      if (cfg.badgeText.trim()) {
        ctx.font = `700 ${Math.round(w * 0.017)}px "JetBrains Mono", monospace`;
        ctx.fillStyle = mutedOnPhotoColor;
        ctx.fillText(`35MM  ·  ${cfg.badgeText.trim().toUpperCase()}`, w / 2, h - framePad * 0.48);
      }
    }
  } else if (cfg.layoutId === 'versus_split') {
    // Crisp 50/50 split with VS divider
    const halfW = Math.round(w / 2);
    ctx.fillStyle = palette.bgPrimary;
    ctx.fillRect(0, 0, halfW, h);
    ctx.fillStyle = palette.bgSecondary;
    ctx.fillRect(halfW, 0, w - halfW, h);

    if (photo) {
      drawCoverPhoto(ctx, photo.element, photo.width, photo.height, 0, 0, w, h, scrim * 0.9);
    }

    // Center crisp dividing line + VS medallion
    ctx.fillStyle = palette.accent;
    ctx.fillRect(halfW - 3, 0, 6, h);

    const medR = Math.round(Math.min(w, h) * 0.075);
    const medY = Math.round(h * 0.44);
    ctx.beginPath();
    ctx.arc(halfW, medY, medR, 0, Math.PI * 2);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = palette.bgPrimary;
    ctx.stroke();

    ctx.font = `900 ${Math.round(medR * 0.82)}px ${fontSpec.cssFamily}`;
    ctx.fillStyle = palette.accentText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', halfW, medY + 2);

    if (includeText) {
      const bandH = Math.round(h * 0.28);
      const bandY = h - bandH;
      ctx.fillStyle = 'rgba(9, 11, 16, 0.86)';
      ctx.fillRect(0, bandY, w, bandH);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, bandY, w, 4);

      if (cfg.badgeText.trim()) {
        ctx.font = `800 ${Math.round(w * 0.02)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = palette.accent;
        ctx.textAlign = 'left';
        ctx.fillText(cfg.badgeText.trim().toUpperCase(), 38, 44);
      }

      const headPx = Math.round(w * (isVertical ? 0.056 : 0.044));
      ctx.font = `900 ${headPx}px ${fontSpec.cssFamily}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText((cfg.headline || 'A vs B').slice(0, 44), w / 2, bandY + bandH * 0.4, w * 0.9);

      if (cfg.subheadline.trim()) {
        ctx.font = `500 ${Math.round(w * 0.022)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = '#D4D4D8';
        ctx.fillText(cfg.subheadline.trim().slice(0, 64), w / 2, bandY + bandH * 0.72, w * 0.88);
      }
    }
  } else if (cfg.layoutId === 'tutorial_card') {
    if (photo) {
      drawCoverPhoto(ctx, photo.element, photo.width, photo.height, 0, 0, w, h, Math.max(0.45, scrim));
    } else {
      ctx.fillStyle = palette.bgPrimary;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = palette.bgSecondary;
      ctx.fillRect(Math.round(w * 0.06), Math.round(h * 0.08), Math.round(w * 0.88), Math.round(h * 0.84));
    }

    const pad = Math.round(w * 0.09);
    // Clean solid vertical rule on left
    ctx.fillStyle = palette.accent;
    ctx.fillRect(pad, Math.round(h * 0.14), 10, Math.round(h * 0.72));

    if (includeText) {
      const tx = pad + 34;
      const maxTW = w - tx - pad;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      if (cfg.badgeText.trim()) {
        const bTxt = cfg.badgeText.trim().toUpperCase().slice(0, 18);
        ctx.font = `800 ${Math.round(w * 0.022)}px "JetBrains Mono", monospace`;
        const bw = ctx.measureText(bTxt).width + 28;
        ctx.fillStyle = palette.accent;
        drawRectRounded(ctx, tx, Math.round(h * 0.15), bw, 38, 6);
        ctx.fill();
        ctx.fillStyle = palette.accentText;
        ctx.fillText(bTxt, tx + 14, Math.round(h * 0.15) + 9);
      }

      if (cfg.eyebrow.trim()) {
        ctx.font = `700 ${Math.round(w * 0.022)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = photo ? '#FDE68A' : palette.accent;
        ctx.fillText(cfg.eyebrow.trim().toUpperCase().slice(0, 38), tx, Math.round(h * 0.27));
      }

      const headPx = Math.round(w * (isVertical ? 0.062 : 0.05));
      ctx.font = `800 ${headPx}px ${fontSpec.cssFamily}`;
      ctx.fillStyle = photo ? '#FFFFFF' : palette.textPrimary;
      const lines = wrapTextLines(ctx, cfg.headline || 'Hướng dẫn chi tiết', maxTW, 3);
      let curY = Math.round(h * 0.36);
      for (const ln of lines) {
        ctx.fillText(ln, tx, curY);
        curY += Math.round(headPx * 1.18);
      }

      if (cfg.subheadline.trim()) {
        ctx.font = `500 ${Math.round(w * 0.023)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = photo ? '#E2E8F0' : palette.textMuted;
        const subLines = wrapTextLines(ctx, cfg.subheadline, maxTW, 2);
        let sy = curY + 18;
        for (const sl of subLines) {
          ctx.fillText(`• ${sl}`, tx, sy);
          sy += Math.round(w * 0.032);
        }
      }
    }
  } else if (cfg.layoutId === 'shorts_hook') {
    if (photo) {
      drawCoverPhoto(ctx, photo.element, photo.width, photo.height, 0, 0, w, h, scrim * 0.55);
    } else {
      ctx.fillStyle = palette.bgSecondary;
      ctx.fillRect(0, 0, w, h);
    }

    // Crisp top paper banner (classic viral Shorts / Reels top header card)
    const bannerH = Math.round(h * (isVertical ? 0.28 : 0.38));
    ctx.fillStyle = palette.paperCard === palette.bgPrimary ? '#FFFFFF' : palette.paperCard;
    if (palette.id === 'sun_yellow' || palette.id === 'editorial_paper' || palette.id === 'warm_cream') {
      ctx.fillStyle = palette.id === 'sun_yellow' ? '#FACC15' : '#FFFFFF';
    } else {
      ctx.fillStyle = '#FFFFFF';
    }
    ctx.fillRect(0, 0, w, bannerH);
    ctx.fillStyle = palette.accent === '#FFFFFF' ? '#DC2626' : palette.accent;
    ctx.fillRect(0, bannerH - 8, w, 8);

    if (includeText) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (cfg.eyebrow.trim()) {
        ctx.font = `800 ${Math.round(w * 0.024)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = '#DC2626';
        ctx.fillText(cfg.eyebrow.trim().toUpperCase().slice(0, 34), w / 2, bannerH * 0.24);
      }

      const headPx = Math.round(w * (isVertical ? 0.062 : 0.048));
      ctx.font = `900 ${headPx}px ${fontSpec.cssFamily}`;
      ctx.fillStyle = '#0F172A';
      const lines = wrapTextLines(ctx, cfg.headline || 'CHÚ Ý KHI DỰNG VIDEO!', w * 0.86, 3);
      const startY = bannerH * 0.58 - ((lines.length - 1) * headPx * 1.12) / 2;
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, w / 2, startY + idx * headPx * 1.15);
      });

      if (cfg.subheadline.trim()) {
        const pillW = Math.min(w * 0.86, w * 0.78);
        const pillY = h - Math.round(h * 0.14);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
        drawRectRounded(ctx, (w - pillW) / 2, pillY, pillW, 56, 10);
        ctx.fill();
        ctx.font = `700 ${Math.round(w * 0.024)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(cfg.subheadline.trim().slice(0, 50), w / 2, pillY + 28, pillW - 30);
      }
    }
  } else {
    // creator_bold (Default YouTube Creator Bold with angled marker highlight strip)
    if (photo) {
      drawCoverPhoto(ctx, photo.element, photo.width, photo.height, 0, 0, w, h, scrim);
    } else {
      ctx.fillStyle = palette.bgPrimary;
      ctx.fillRect(0, 0, w, h);
      // Clean geometric diagonal accent panel
      ctx.fillStyle = palette.bgSecondary;
      ctx.beginPath();
      ctx.moveTo(w * 0.58, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(w * 0.42, h);
      ctx.closePath();
      ctx.fill();
    }

    if (includeText) {
      const pad = Math.round(w * 0.07);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      if (cfg.badgeText.trim()) {
        const bTxt = cfg.badgeText.trim().toUpperCase().slice(0, 20);
        ctx.font = `900 ${Math.round(w * 0.023)}px ${fontSpec.cssFamily}`;
        const bw = ctx.measureText(bTxt).width + 32;
        ctx.fillStyle = palette.accent;
        drawRectRounded(ctx, pad, pad, bw, 42, 6);
        ctx.fill();
        ctx.fillStyle = palette.accentText;
        ctx.fillText(bTxt, pad + 16, pad + 10);
      }

      if (cfg.eyebrow.trim()) {
        ctx.font = `700 ${Math.round(w * 0.024)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = photo ? '#FDE68A' : palette.accent;
        ctx.fillText(cfg.eyebrow.trim().toUpperCase().slice(0, 36), pad, pad + 62);
      }

      const headPx = Math.round(w * (isVertical ? 0.074 : 0.064));
      ctx.font = `900 ${headPx}px ${fontSpec.cssFamily}`;
      const lines = wrapTextLines(ctx, cfg.headline || 'REVIEW THỰC TẾ', w - pad * 2, 3);
      let curY = Math.round(h * 0.34);

      lines.forEach((ln, idx) => {
        if (idx === lines.length - 1) {
          // Highlight tape behind punchline
          const tw = Math.min(w - pad * 2, ctx.measureText(ln).width + 28);
          ctx.save();
          ctx.translate(pad + tw / 2, curY + headPx * 0.56);
          ctx.rotate(-0.015);
          ctx.fillStyle = palette.accent;
          ctx.fillRect(-tw / 2, -headPx * 0.56, tw, headPx * 1.16);
          ctx.restore();
          ctx.fillStyle = palette.accentText;
          ctx.fillText(ln, pad + 12, curY);
        } else {
          ctx.fillStyle = photo ? '#FFFFFF' : palette.textPrimary;
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 10;
          ctx.fillText(ln, pad, curY);
          ctx.shadowBlur = 0;
        }
        curY += Math.round(headPx * 1.24);
      });

      if (cfg.subheadline.trim()) {
        ctx.font = `600 ${Math.round(w * 0.024)}px ${fontSpec.cssFamily}`;
        ctx.fillStyle = photo ? '#F1F5F9' : palette.textMuted;
        ctx.fillText(cfg.subheadline.trim().slice(0, 58), pad, Math.min(h - 62, curY + 18), w - pad * 2);
      }
    }
  }

  return canvas.toDataURL('image/png');
}

export interface StoryboardSceneInput {
  sceneIndex: number;
  totalScenes: number;
  aspectRatio: CoverAspectRatio;
  paletteId: string;
  layoutId: CoverLayoutId;
  sceneTitle: string;
  sceneHint: string;
  templateTag: string;
}

/**
 * Generates distinct per-scene storyboard images for template timelines so each slot
 * represents a real editable story beat rather than identical repeated artwork.
 */
export function renderTemplateStoryboardSlideDataUrl(input: StoryboardSceneInput): string {
  const numTag = `CẢNH ${String(input.sceneIndex + 1).padStart(2, '0')}/${String(input.totalScenes).padStart(2, '0')}`;
  return renderEditorialCoverDataUrl({
    layoutId: input.sceneIndex === 0 ? input.layoutId : input.sceneIndex % 2 === 1 ? 'split_editorial' : 'tutorial_card',
    paletteId: input.paletteId,
    fontId: input.layoutId === 'film_minimal' ? 'serif' : 'vietnam',
    aspectRatio: input.aspectRatio,
    eyebrow: `${input.templateTag} · ${numTag}`,
    headline: input.sceneTitle,
    subheadline: input.sceneHint,
    badgeText: numTag,
    includeText: true,
  });
}
