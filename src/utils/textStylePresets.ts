/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TimelineClip } from './timelineEngine';

export interface StudioFontOption {
  id: string;
  label: string;
  cssFamily: string;
  tag: string;
}

export const STUDIO_FONT_CATALOG: StudioFontOption[] = [
  { id: 'plus-jakarta', label: 'Plus Jakarta Sans', cssFamily: '"Plus Jakarta Sans", sans-serif', tag: 'Modern' },
  { id: 'montserrat', label: 'Montserrat Black', cssFamily: '"Montserrat", sans-serif', tag: 'Viral' },
  { id: 'oswald', label: 'Oswald Bold', cssFamily: '"Oswald", sans-serif', tag: 'Shorts' },
  { id: 'anton', label: 'Anton Impact', cssFamily: '"Anton", Impact, sans-serif', tag: 'Poster' },
  { id: 'bebas', label: 'Bebas Neue', cssFamily: '"Bebas Neue", sans-serif', tag: 'Title' },
  { id: 'roboto-slab', label: 'Roboto Slab', cssFamily: '"Roboto Slab", serif', tag: 'News' },
  { id: 'playfair', label: 'Playfair Display', cssFamily: '"Playfair Display", serif', tag: 'Cinema' },
  { id: 'pacifico', label: 'Pacifico Script', cssFamily: '"Pacifico", cursive', tag: 'Vlog' },
  { id: 'bangers', label: 'Bangers Comic', cssFamily: '"Bangers", cursive', tag: 'Comic' },
  { id: 'jetbrains', label: 'JetBrains Mono', cssFamily: '"JetBrains Mono", monospace', tag: 'HUD/Tech' },
];

export const TEXT_COLOR_SWATCHES: string[] = [
  '#FFFFFF',
  '#FACC15',
  '#00CAE0',
  '#FB7185',
  '#34D399',
  '#A78BFA',
  '#F97316',
  '#111827',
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
      textColor: '#FACC15',
      textStrokeColor: '#000000',
      textStrokeWidth: 5,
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
      textColor: '#FBCFE8',
      textStrokeColor: '#831843',
      textStrokeWidth: 2,
      textShadow: true,
      textShadowColor: 'rgba(131,24,67,0.7)',
      textBgColor: '',
      textBold: false,
    },
  },
];
