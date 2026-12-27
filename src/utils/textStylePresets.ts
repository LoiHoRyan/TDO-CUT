/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TimelineClip } from './timelineEngine';
import {
  cleanupSubtitlePunctuation,
  wrapSubtitleLinesByMaxChars,
} from './whisperAutoCaptions';
import {
  autoHighlightVietnameseKeywords,
  segmentVietnamesePhraseLines,
  stripInlineKeywordMarkers,
} from './vietnameseCaptions';

export const MOBILE_STICKER_SCALE_MIN_PCT = 25;
export const MOBILE_STICKER_SCALE_MAX_PCT = 400;
export const MOBILE_STICKER_SCALE_STEP_PCT = 15;

/**
 * Normalizes a clip's scale to percentage (100 = 100%).
 * Backward-compatibly converts legacy multiplier values (0 < scale <= 4) into percentage.
 */
export function normalizeStickerScalePercent(rawScale?: number | null): number {
  if (rawScale === undefined || rawScale === null || !Number.isFinite(rawScale) || rawScale <= 0) {
    return 100;
  }
  const pct = rawScale <= 4 ? rawScale * 100 : rawScale;
  return Math.round(
    Math.max(MOBILE_STICKER_SCALE_MIN_PCT, Math.min(MOBILE_STICKER_SCALE_MAX_PCT, pct))
  );
}

/**
 * Computes the next mobile sticker scale percentage after applying a delta step (e.g. ±15%),
 * normalized and clamped to [25, 400].
 */
export function computeNextMobileStickerScalePercent(
  currentScale: number | undefined | null,
  deltaPct: number
): number {
  const basePct = normalizeStickerScalePercent(currentScale);
  const safeDelta = Number.isFinite(deltaPct) ? deltaPct : 0;
  return Math.round(
    Math.max(
      MOBILE_STICKER_SCALE_MIN_PCT,
      Math.min(MOBILE_STICKER_SCALE_MAX_PCT, basePct + safeDelta)
    )
  );
}

export type BatchSubtitleCleanupMode =
  | 'punctuation'
  | 'wrap'
  | 'vn_phrase_wrap'
  | 'vn_highlight_keywords'
  | 'vn_clear_keywords'
  | 'vn_karaoke_pill';

/**
 * Resolves the target maximum characters per subtitle line for a given canvas aspect ratio.
 */
export function resolveSubtitleWrapMaxChars(aspectRatio: string): number {
  if (aspectRatio === '9:16' || aspectRatio === '3:4' || aspectRatio === '5.8"') {
    return 22;
  }
  if (aspectRatio === '1:1' || aspectRatio === '4:3') {
    return 28;
  }
  return 34;
}

export interface BatchSubtitleEditResult {
  nextClips: TimelineClip[];
  updates: Array<{ id: string; patch: Partial<TimelineClip> }>;
  updatedCount: number;
  maxChars: number;
}

/**
 * Computes batched subtitle punctuation cleanup or line-wrap edits across all subtitle clips
 * without mutating input clips, enabling single-snapshot undo commits.
 */
export function computeBatchSubtitleEdits(
  clips: TimelineClip[],
  mode: BatchSubtitleCleanupMode,
  aspectRatio: string = '16:9'
): BatchSubtitleEditResult {
  const maxChars = resolveSubtitleWrapMaxChars(aspectRatio);
  const updates: Array<{ id: string; patch: Partial<TimelineClip> }> = [];
  const subtitleClips = clips.filter((c) => Boolean(c.subtitleText && c.subtitleText.trim()));
  const unifiedKaraokeTarget: 'capcut_pill' | 'none' =
    subtitleClips.length > 0 && subtitleClips.every((c) => c.karaokeStyle === 'capcut_pill')
      ? 'none'
      : 'capcut_pill';
  const nextClips = clips.map((clip) => {
    if (!clip.subtitleText || !clip.subtitleText.trim()) return clip;
    if (mode === 'vn_karaoke_pill') {
      const targetColor = clip.karaokeColor || '#FACC15';
      if (clip.karaokeStyle === unifiedKaraokeTarget && clip.karaokeColor === targetColor) {
        return clip;
      }
      const patch: Partial<TimelineClip> = {
        karaokeStyle: unifiedKaraokeTarget,
        karaokeColor: targetColor,
      };
      updates.push({ id: clip.id, patch });
      return { ...clip, ...patch };
    }
    let nextText = clip.subtitleText;
    if (mode === 'punctuation') {
      nextText = cleanupSubtitlePunctuation(clip.subtitleText);
    } else if (mode === 'wrap') {
      nextText = wrapSubtitleLinesByMaxChars(clip.subtitleText, maxChars);
    } else if (mode === 'vn_phrase_wrap') {
      nextText = segmentVietnamesePhraseLines(clip.subtitleText, {
        maxVisualUnitsPerLine: maxChars + 4,
        maxLines: 2,
      });
    } else if (mode === 'vn_highlight_keywords') {
      nextText = autoHighlightVietnameseKeywords(clip.subtitleText, { maxHighlightsPerCue: 2 });
    } else if (mode === 'vn_clear_keywords') {
      nextText = stripInlineKeywordMarkers(clip.subtitleText);
    }
    if (nextText === clip.subtitleText) return clip;
    updates.push({ id: clip.id, patch: { subtitleText: nextText } });
    return { ...clip, subtitleText: nextText };
  });
  return {
    nextClips,
    updates,
    updatedCount: updates.length,
    maxChars,
  };
}

/**
 * Computes WCAG 2.1 contrast ratio between two #RRGGBB hex colors.
 */
export function computeHexContrastRatio(fgHex: string, bgHex: string): number {
  const parseHex = (hex: string): [number, number, number] | null => {
    const m = hex.trim().match(/^#([0-9a-fA-F]{6})$/);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const relLum = (rgb: [number, number, number]): number => {
    const ch = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const fg = parseHex(fgHex);
  const bg = parseHex(bgHex);
  if (!fg || !bg) return 1;
  const l1 = relLum(fg);
  const l2 = relLum(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export interface StudioFontOption {
  id: string;
  label: string;
  cssFamily: string;
  tag: string;
}

export const STUDIO_FONT_CATALOG: StudioFontOption[] = [
  { id: 'plus-jakarta', label: 'Plus Jakarta Sans', cssFamily: '"Plus Jakarta Sans", sans-serif', tag: 'Modern' },
  { id: 'be-vietnam-pro', label: 'Be Vietnam Pro', cssFamily: '"Be Vietnam Pro", sans-serif', tag: 'Tiếng Việt' },
  { id: 'inter', label: 'Inter', cssFamily: '"Inter", sans-serif', tag: 'Clean' },
  { id: 'montserrat', label: 'Montserrat Black', cssFamily: '"Montserrat", sans-serif', tag: 'Viral' },
  { id: 'roboto', label: 'Roboto', cssFamily: '"Roboto", sans-serif', tag: 'Standard' },
  { id: 'lexend', label: 'Lexend', cssFamily: '"Lexend", sans-serif', tag: 'Subtitles' },
  { id: 'space-grotesk', label: 'Space Grotesk', cssFamily: '"Space Grotesk", sans-serif', tag: 'Trend' },
  { id: 'nunito', label: 'Nunito ExtraBold', cssFamily: '"Nunito", sans-serif', tag: 'Rounded' },
  { id: 'quicksand', label: 'Quicksand Bold', cssFamily: '"Quicksand", sans-serif', tag: 'Vlog' },
  { id: 'comfortaa', label: 'Comfortaa', cssFamily: '"Comfortaa", sans-serif', tag: 'Cute' },
  { id: 'oswald', label: 'Oswald Bold', cssFamily: '"Oswald", sans-serif', tag: 'Shorts' },
  { id: 'anton', label: 'Anton Impact', cssFamily: '"Anton", Impact, sans-serif', tag: 'Poster' },
  { id: 'archivo-black', label: 'Archivo Black', cssFamily: '"Archivo Black", sans-serif', tag: 'Headline' },
  { id: 'bebas', label: 'Bebas Neue', cssFamily: '"Bebas Neue", sans-serif', tag: 'Title' },
  { id: 'righteous', label: 'Righteous', cssFamily: '"Righteous", sans-serif', tag: 'Retro' },
  { id: 'chakra-petch', label: 'Chakra Petch', cssFamily: '"Chakra Petch", sans-serif', tag: 'Gaming' },
  { id: 'roboto-slab', label: 'Roboto Slab', cssFamily: '"Roboto Slab", serif', tag: 'News' },
  { id: 'playfair', label: 'Playfair Display', cssFamily: '"Playfair Display", serif', tag: 'Cinema' },
  { id: 'merriweather', label: 'Merriweather', cssFamily: '"Merriweather", serif', tag: 'Editorial' },
  { id: 'lora', label: 'Lora Serif', cssFamily: '"Lora", serif', tag: 'Story' },
  { id: 'cormorant', label: 'Cormorant Garamond', cssFamily: '"Cormorant Garamond", serif', tag: 'Luxury' },
  { id: 'pacifico', label: 'Pacifico Script', cssFamily: '"Pacifico", cursive', tag: 'Handwrite' },
  { id: 'dancing-script', label: 'Dancing Script', cssFamily: '"Dancing Script", cursive', tag: 'Script' },
  { id: 'patrick-hand', label: 'Patrick Hand', cssFamily: '"Patrick Hand", cursive', tag: 'Comic/VN' },
  { id: 'lobster', label: 'Lobster', cssFamily: '"Lobster", cursive', tag: 'Display' },
  { id: 'bangers', label: 'Bangers Comic', cssFamily: '"Bangers", cursive', tag: 'Pop Art' },
  { id: 'jetbrains', label: 'JetBrains Mono', cssFamily: '"JetBrains Mono", monospace', tag: 'HUD/Tech' },
];

const SINGLE_WEIGHT_OR_NO_ITALIC_FONTS = [
  'anton',
  'archivo black',
  'bangers',
  'bebas neue',
  'lobster',
  'pacifico',
  'patrick hand',
  'righteous',
  'oswald',
  'roboto slab',
];

/**
 * Resolves a stored clip fontFamily value into valid CSS font-family syntax without double-quoting.
 */
export function resolveCanvasFontFamily(rawFontFamily?: string | null): string {
  const clean = String(rawFontFamily || '').trim();
  if (!clean) return '"Plus Jakarta Sans", sans-serif';
  if (clean.includes(',') || clean.startsWith('"') || clean.startsWith("'")) {
    return clean;
  }
  const matchedCatalog = STUDIO_FONT_CATALOG.find(
    (f) => f.label.toLowerCase() === clean.toLowerCase() || f.id === clean.toLowerCase()
  );
  if (matchedCatalog) return matchedCatalog.cssFamily;
  return `"${clean.replace(/"/g, '')}", sans-serif`;
}

/**
 * Returns true if the selected font lacks a native italic @font-face and needs synthetic Canvas oblique skew.
 */
export function needsCanvasFauxItalic(rawFontFamily?: string | null): boolean {
  const low = String(rawFontFamily || '').toLowerCase();
  return SINGLE_WEIGHT_OR_NO_ITALIC_FONTS.some((name) => low.includes(name));
}

/**
 * Formats a valid HTML5 Canvas 2D ctx.font declaration honoring bold (normal 400 vs bold 700/800) and italic.
 */
export function formatCanvasFontDeclaration(options: {
  fontFamily?: string | null;
  fontSizePx: number;
  bold?: boolean;
  italic?: boolean;
  weightOverride?: string | number;
}): string {
  const size = Math.max(10, Number((options.fontSizePx || 16).toFixed(2)));
  const family = resolveCanvasFontFamily(options.fontFamily);
  const lowFam = family.toLowerCase();
  const isSingleWeight400 =
    lowFam.includes('anton') ||
    lowFam.includes('archivo black') ||
    lowFam.includes('bangers') ||
    lowFam.includes('bebas neue') ||
    lowFam.includes('lobster') ||
    lowFam.includes('pacifico') ||
    lowFam.includes('patrick hand') ||
    lowFam.includes('righteous');
  const weight =
    options.weightOverride !== undefined
      ? String(options.weightOverride)
      : options.bold === false
      ? '400'
      : isSingleWeight400
      ? '400'
      : '700';
  const style = options.italic ? 'italic' : 'normal';
  return `${style} ${weight} ${size}px ${family}`;
}

/**
 * Triggers asynchronous browser font loading so Canvas 2D renders downloaded webfonts cleanly.
 */
export async function ensureStudioFontsLoaded(fontFamilies?: Array<string | undefined | null>): Promise<void> {
  if (typeof document === 'undefined') return;
  const targets =
    fontFamilies && fontFamilies.length > 0
      ? fontFamilies.filter((f): f is string => Boolean(f && f.trim()))
      : STUDIO_FONT_CATALOG.map((f) => f.cssFamily);

  // Inject on-demand Google Fonts stylesheet for custom family names not statically bundled
  for (const rawFam of targets) {
    const firstPart = rawFam.split(',')[0].replace(/["']/g, '').trim();
    if (
      firstPart &&
      !['impact', 'georgia', 'times new roman', 'arial black', 'verdana', 'sans-serif', 'serif', 'monospace', 'cursive'].includes(
        firstPart.toLowerCase()
      )
    ) {
      const linkId = 'tdocut-gf-' + firstPart.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (!document.getElementById(linkId) && document.head) {
        const link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(firstPart)}:wght@400;600;700;800&display=swap`;
        document.head.appendChild(link);
      }
    }
  }

  if (!('fonts' in document) || !document.fonts?.load) return;
  await Promise.allSettled(
    targets.flatMap((rawFam) => {
      const cssFam = resolveCanvasFontFamily(rawFam);
      return [
        document.fonts.load(`400 28px ${cssFam}`),
        document.fonts.load(`700 28px ${cssFam}`),
        document.fonts.load(`italic 700 28px ${cssFam}`),
      ];
    })
  );
}

export const TEXT_COLOR_SWATCHES: string[] = [
  '#FFFFFF',
  '#FACC15',
  '#00CAE0',
  '#FB7185',
  '#34D399',
  '#A78BFA',
  '#F97316',
  '#EF4444',
  '#38BDF8',
  '#F472B6',
  '#A3E635',
  '#111827',
];

export interface TextQuickStylePreset {
  id: string;
  labelVi: string;
  labelEn: string;
  textColor: string;
  textStrokeColor: string;
  textStrokeWidth: number;
  textShadow: boolean;
  textShadowColor: string;
  textBgColor: string;
  textBgOpacity?: number;
  textBold?: boolean;
}

/**
 * CapCut-style quick "Aa" swatches showing exact fill color, stroke outline, glow, and backdrop.
 */
export const TEXT_QUICK_STYLE_PRESETS: TextQuickStylePreset[] = [
  {
    id: 'style_white_black',
    labelVi: 'Trắng viền đen',
    labelEn: 'White / Black Outline',
    textColor: '#FFFFFF',
    textStrokeColor: '#000000',
    textStrokeWidth: 3,
    textShadow: true,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_gold_black',
    labelVi: 'Vàng viền đen',
    labelEn: 'Yellow / Black Outline',
    textColor: '#FACC15',
    textStrokeColor: '#000000',
    textStrokeWidth: 4,
    textShadow: true,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_black_white',
    labelVi: 'Đen viền trắng',
    labelEn: 'Black / White Outline',
    textColor: '#090D12',
    textStrokeColor: '#FFFFFF',
    textStrokeWidth: 4,
    textShadow: false,
    textShadowColor: 'transparent',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_cyan_dark',
    labelVi: 'Cyan viền tối',
    labelEn: 'Cyan / Deep Outline',
    textColor: '#22D3EE',
    textStrokeColor: '#083344',
    textStrokeWidth: 3,
    textShadow: true,
    textShadowColor: '#06B6D4',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_red_white',
    labelVi: 'Đỏ viền trắng',
    labelEn: 'Red / White Outline',
    textColor: '#EF4444',
    textStrokeColor: '#FFFFFF',
    textStrokeWidth: 4,
    textShadow: true,
    textShadowColor: 'rgba(0,0,0,0.65)',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_pink_glow',
    labelVi: 'Hồng Neon viền tím',
    labelEn: 'Pink Neon Glow',
    textColor: '#F472B6',
    textStrokeColor: '#500724',
    textStrokeWidth: 3,
    textShadow: true,
    textShadowColor: '#EC4899',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_mint_outline',
    labelVi: 'Xanh ngọc viền đen',
    labelEn: 'Emerald / Black Outline',
    textColor: '#34D399',
    textStrokeColor: '#022C22',
    textStrokeWidth: 3,
    textShadow: true,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_orange_impact',
    labelVi: 'Cam cháy viền nâu',
    labelEn: 'Orange Impact',
    textColor: '#FB923C',
    textStrokeColor: '#431407',
    textStrokeWidth: 4,
    textShadow: true,
    textShadowColor: '#C2410C',
    textBgColor: '',
    textBold: true,
  },
  {
    id: 'style_pill_dark',
    labelVi: 'Trắng nền hộp đen',
    labelEn: 'White on Dark Box',
    textColor: '#FFFFFF',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    textShadow: false,
    textShadowColor: 'transparent',
    textBgColor: '#0F172A',
    textBgOpacity: 85,
    textBold: true,
  },
  {
    id: 'style_pill_yellow',
    labelVi: 'Đen nền hộp vàng',
    labelEn: 'Black on Yellow Box',
    textColor: '#111827',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    textShadow: false,
    textShadowColor: 'transparent',
    textBgColor: '#FACC15',
    textBgOpacity: 100,
    textBold: true,
  },
  {
    id: 'style_pill_red',
    labelVi: 'Trắng nền Breaking Red',
    labelEn: 'White on Red Tag',
    textColor: '#FFFFFF',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    textShadow: false,
    textShadowColor: 'transparent',
    textBgColor: '#DC2626',
    textBgOpacity: 100,
    textBold: true,
  },
  {
    id: 'style_clean_minimal',
    labelVi: 'Trắng tối giản (Không viền)',
    labelEn: 'Clean Shadow Only',
    textColor: '#FFFFFF',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    textShadow: true,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textBgColor: '',
    textBold: false,
  },
];

export interface TextBubblePreset {
  id: string;
  labelVi: string;
  labelEn: string;
  textBgColor: string;
  textColor: string;
  textStrokeColor: string;
  textStrokeWidth: number;
  previewBorder: string;
}

export const TEXT_BUBBLE_PRESETS: TextBubblePreset[] = [
  {
    id: 'bubble_none',
    labelVi: 'Trong suốt (Không nền)',
    labelEn: 'Transparent (None)',
    textBgColor: '',
    textColor: '#FFFFFF',
    textStrokeColor: '#000000',
    textStrokeWidth: 3,
    previewBorder: '#3F3F46',
  },
  {
    id: 'bubble_glass',
    labelVi: 'Kính Mờ Studio',
    labelEn: 'Dark Glass Box',
    textBgColor: 'rgba(15, 23, 42, 0.78)',
    textColor: '#FFFFFF',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    previewBorder: '#475569',
  },
  {
    id: 'bubble_cyan',
    labelVi: 'Thẻ Neon Cyan',
    labelEn: 'Neon Cyan Pill',
    textBgColor: '#00CAE0',
    textColor: '#090D12',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    previewBorder: '#00CAE0',
  },
  {
    id: 'bubble_yellow',
    labelVi: 'Bong Bóng Vàng Nổi',
    labelEn: 'Highlighter Gold',
    textBgColor: '#FACC15',
    textColor: '#111827',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    previewBorder: '#FACC15',
  },
  {
    id: 'bubble_crimson',
    labelVi: 'Bản Tin Đỏ (Breaking)',
    labelEn: 'Breaking Red Tag',
    textBgColor: '#DC2626',
    textColor: '#FFFFFF',
    textStrokeColor: '#450A0A',
    textStrokeWidth: 1,
    previewBorder: '#EF4444',
  },
  {
    id: 'bubble_violet',
    labelVi: 'Hộp Thoại Cyberpunk',
    labelEn: 'Cyberpunk Violet',
    textBgColor: '#6D28D9',
    textColor: '#F5F3FF',
    textStrokeColor: '#2E1065',
    textStrokeWidth: 1,
    previewBorder: '#A78BFA',
  },
  {
    id: 'bubble_white',
    labelVi: 'Bong Bóng iOS Trắng',
    labelEn: 'Clean White Pill',
    textBgColor: '#F8FAFC',
    textColor: '#0F172A',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    previewBorder: '#CBD5E1',
  },
  {
    id: 'bubble_emerald',
    labelVi: 'Nhãn Xanh Tươi',
    labelEn: 'Fresh Emerald Tag',
    textBgColor: '#059669',
    textColor: '#ECFDF5',
    textStrokeColor: 'transparent',
    textStrokeWidth: 0,
    previewBorder: '#34D399',
  },
];

export interface TextTypographyStyle {
  id: string;
  labelVi: string;
  labelEn: string;
  sampleText: string;
  patch: Partial<TimelineClip>;
}

export const TEXT_TYPOGRAPHY_STYLES: TextTypographyStyle[] = [
  {
    id: 'typo_clean_sub',
    labelVi: 'Phụ đề Chuẩn Sắc Nét',
    labelEn: 'Crisp Studio Subtitles',
    sampleText: 'Phụ đề rõ nét',
    patch: {
      fontFamily: '"Plus Jakarta Sans", sans-serif',
      fontSize: 34,
      textColor: '#FFFFFF',
      textStrokeColor: '#090D12',
      textStrokeWidth: 3,
      textShadow: true,
      textShadowColor: 'rgba(0,0,0,0.85)',
      textBgColor: '',
      textBold: true,
    },
  },
  {
    id: 'typo_cinema_gold',
    labelVi: 'Chữ Vàng Điện Ảnh',
    labelEn: 'Cinema Gold Serif',
    sampleText: 'CINEMA TITLE',
    patch: {
      fontFamily: '"Playfair Display", serif',
      fontSize: 42,
      textColor: '#FDE047',
      textStrokeColor: '#1C1917',
      textStrokeWidth: 2,
      textShadow: true,
      textShadowColor: '#78350F',
      textBgColor: '',
      textBold: true,
    },
  },
  {
    id: 'typo_neon_cyber',
    labelVi: 'Neon Glow Tương Lai',
    labelEn: 'Cyber Neon Glow',
    sampleText: 'NEON CYBER',
    patch: {
      fontFamily: '"Montserrat", sans-serif',
      fontSize: 40,
      textColor: '#22D3EE',
      textStrokeColor: '#083344',
      textStrokeWidth: 2,
      textShadow: true,
      textShadowColor: '#06B6D4',
      textBgColor: '',
      textBold: true,
    },
  },
  {
    id: 'typo_comic_pop',
    labelVi: 'Truyện Tranh Pop Art',
    labelEn: 'Comic Pop Art',
    sampleText: 'BOOM! WOW',
    patch: {
      fontFamily: '"Bangers", cursive',
      fontSize: 44,
      textColor: '#FACC15',
      textStrokeColor: '#000000',
      textStrokeWidth: 4,
      textShadow: true,
      textShadowColor: '#DC2626',
      textBgColor: '',
      textBold: true,
    },
  },
  {
    id: 'typo_doc_serif',
    labelVi: 'Tin Tức & Tài Liệu',
    labelEn: 'Documentary Slate',
    sampleText: 'BẢN TIN HÔM NAY',
    patch: {
      fontFamily: '"Roboto Slab", serif',
      fontSize: 36,
      textColor: '#F8FAFC',
      textStrokeColor: '#0F172A',
      textStrokeWidth: 2,
      textShadow: true,
      textShadowColor: '#020617',
      textBgColor: 'rgba(15, 23, 42, 0.72)',
      textBold: true,
    },
  },
  {
    id: 'typo_hand_vlog',
    labelVi: 'Chữ Viết Tay Vlog',
    labelEn: 'Handwritten Vlog',
    sampleText: 'Nhật ký du lịch',
    patch: {
      fontFamily: '"Pacifico", cursive',
      fontSize: 38,
      textColor: '#FBCFE8',
      textStrokeColor: '#831843',
      textStrokeWidth: 2,
      textShadow: true,
      textShadowColor: 'rgba(131,24,67,0.7)',
      textBgColor: '',
      textBold: false,
      textItalic: true,
    },
  },
];

/**
 * Applies an explicit opacity percentage (0-100) onto #RRGGBB or rgba(...) color strings.
 */
export function resolveColorWithAlpha(color?: string | null, opacityPct?: number): string {
  const raw = (color || '').trim();
  if (!raw || raw === 'transparent') return 'transparent';
  if (opacityPct === undefined || !Number.isFinite(opacityPct)) return raw;
  const alpha = Math.max(0, Math.min(1, opacityPct / 100));
  if (alpha <= 0) return 'transparent';
  const hex6 = raw.match(/^#([0-9a-fA-F]{6})$/);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha.toFixed(2)})`;
  }
  const rgba = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*[\d.]+)?\s*\)$/i);
  if (rgba) {
    return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${alpha.toFixed(2)})`;
  }
  return raw;
}
