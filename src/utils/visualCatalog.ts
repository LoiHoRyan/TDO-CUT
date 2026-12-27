import type { CSSProperties } from 'react';
import type { TransitionType, VisualEffectType, FilterPresetType } from './timelineEngine';
import { GL_TRANSITION_MANIFEST } from './glTransitionManifest';
import { CUSTOM_GL_TRANSITION_CATALOG, resolveCustomGlTransitionKey } from './glCustomTransitions';
import { GL_EFFECTS, resolveGlEffectId } from './glVisualEffects';

/**
 * Real CC0 daylight waterfront skyline photograph (Scene A) & secondary studio photograph (Scene B)
 * used for genuine photographic previews across Filters, Visual Effects, and Dual-Clip Transitions.
 */
export const NEW_YORK_MORNING_IMG = '/assets/filter-preview.jpg';
export const SCENE_B_PREVIEW_IMG = '/assets/filter-preview-b.jpg';

export interface VisualEffectCatalogEntry {
  id: VisualEffectType | string;
  uid: string;
  label: string;
  labelEn?: string;
  cat: 'all' | 'gpu' | 'camera' | 'blur' | 'glitch' | 'retro' | 'glow';
  badge: string;
  cssFilter?: string;
  transform?: string;
  tintOverlay?: string;
  splitGrid?: '2x2' | '1x2' | '1x2_h' | '3x1';
  /** Base runtime engine family so 150+ presets render identically in Preview & MP4 Export */
  runtimeFamily: string;
  /** Curated top-tier studio presets surfaced first in "⭐ Tinh túy" & "Tất cả" */
  featured?: boolean;
}

const RAW_EFFECTS: Array<Omit<VisualEffectCatalogEntry, 'uid'>> = [
  { id: 'none', label: 'Không hiệu ứng (Gốc)', cat: 'all', badge: 'Gốc', runtimeFamily: 'none' },

  // 0. GPU shader effects (drawn by glVisualEffects.ts)
  ...GL_EFFECTS.map(({ id, label, labelEn, badge }) => ({
    id,
    label,
    ...(labelEn ? { labelEn } : {}),
    badge,
    cat: 'gpu' as const,
    runtimeFamily: 'none',
  })),

  // 1. Camera, Zoom & Split Motion (28 items)
  { id: 'zoom_pulse', label: 'Zoom Nhịp Beat', cat: 'camera', badge: 'Zoom', transform: 'scale(1.22)', runtimeFamily: 'zoom_pulse' },
  { id: 'dolly_zoom', label: 'Thu Phóng Vertigo (Dolly)', cat: 'camera', badge: 'Dolly', transform: 'scale(1.3)', cssFilter: 'contrast(1.08)', runtimeFamily: 'dolly_zoom' },
  { id: 'ken_burns', label: 'Trôi Zoom Chậm Điện Ảnh', cat: 'camera', badge: 'SlowZoom', transform: 'scale(1.16)', runtimeFamily: 'ken_burns' },
  { id: 'shake', label: 'Rung Lắc Máy Ảnh Cầm Tay', cat: 'camera', badge: 'Shake', transform: 'scale(1.1) rotate(-2deg)', runtimeFamily: 'shake' },
  { id: 'handheld_micro', label: 'Rung Nhẹ Tự Nhiên Vlog', cat: 'camera', badge: 'Handheld', transform: 'scale(1.06) rotate(1deg)', runtimeFamily: 'shake' },
  { id: 'earthquake_hit', label: 'Chấn Động Mạnh (Impact)', cat: 'camera', badge: 'Hit', transform: 'scale(1.18) rotate(-3deg)', cssFilter: 'contrast(1.18)', runtimeFamily: 'bass_impact' },
  { id: 'bass_impact', label: 'Đập Nhịp Bass Drop', cat: 'camera', badge: 'Bass', transform: 'scale(1.15)', cssFilter: 'contrast(1.16) saturate(1.15)', runtimeFamily: 'bass_impact' },
  { id: 'heartbeat_cam', label: 'Nhịp Tim Đập Thình Thịch', cat: 'camera', badge: 'Pulse', transform: 'scale(1.14)', tintOverlay: 'radial-gradient(circle, transparent 52%, rgba(225,29,72,0.28) 100%)', runtimeFamily: 'zoom_pulse' },
  { id: 'rebound_bounce', label: 'Nảy Đàn Hồi Khung Hình', cat: 'camera', badge: 'Bounce', transform: 'scale(1.12) translateY(-2px)', runtimeFamily: 'zoom_pulse' },
  { id: 'tilt_pendulum', label: 'Đung Đưa Quả Lắc Chậm', cat: 'camera', badge: 'Sway', transform: 'scale(1.12) rotate(3.5deg)', runtimeFamily: 'shake' },
  { id: 'horizon_roll', label: 'Xoay Nghiêng Chân Trời', cat: 'camera', badge: 'Roll', transform: 'scale(1.16) rotate(-5deg)', runtimeFamily: 'shake' },
  { id: 'speed_pan_left', label: 'Lia Máy Nhanh Sang Trái', cat: 'camera', badge: 'Pan L', transform: 'scale(1.18) translateX(-4px)', cssFilter: 'blur(0.7px)', runtimeFamily: 'shake' },
  { id: 'speed_pan_right', label: 'Lia Máy Nhanh Sang Phải', cat: 'camera', badge: 'Pan R', transform: 'scale(1.18) translateX(4px)', cssFilter: 'blur(0.7px)', runtimeFamily: 'shake' },
  { id: 'crash_zoom_in', label: 'Lao Nhanh Vào Tâm', cat: 'camera', badge: 'Crash', transform: 'scale(1.36)', cssFilter: 'contrast(1.1)', runtimeFamily: 'dolly_zoom' },
  { id: 'whip_snap_zoom', label: 'Bật Zoom Giật Cực Gắt', cat: 'camera', badge: 'Snap', transform: 'scale(1.28)', cssFilter: 'contrast(1.15)', runtimeFamily: 'bass_impact' },
  { id: 'mini_zoom_out', label: 'Thu Lùi Khung Rộng', cat: 'camera', badge: 'Pull', transform: 'scale(0.92)', runtimeFamily: 'ken_burns' },
  { id: 'split_screen_2', label: 'Chia Đôi Màn Hình Dọc', cat: 'camera', badge: 'Split 2', splitGrid: '1x2', runtimeFamily: 'split_screen_2' },
  { id: 'split_screen_2h', label: 'Chia Đôi Màn Hình Ngang', cat: 'camera', badge: 'Split H', splitGrid: '1x2_h', runtimeFamily: 'split_screen_2' },
  { id: 'split_screen_3', label: 'Chia 3 Cột Mạng Xã Hội', cat: 'camera', badge: 'Split 3', splitGrid: '3x1', runtimeFamily: 'split_screen_2' },
  { id: 'split_screen_4', label: 'Ghép 4 Ô Đồng Thời', cat: 'camera', badge: '4-Grid', splitGrid: '2x2', runtimeFamily: 'split_screen_4' },
  { id: 'mirror_flip', label: 'Lật Gương Đối Xứng', cat: 'camera', badge: 'Mirror', transform: 'scaleX(-1)', runtimeFamily: 'mirror_flip' },
  { id: 'mirror_vertical', label: 'Phản Chiếu Mặt Nước', cat: 'camera', badge: 'Reflect', transform: 'scaleY(-1)', runtimeFamily: 'mirror_flip' },
  { id: 'kaleidoscope', label: 'Kính Vạn Hoa 4 Góc', cat: 'camera', badge: 'Kaleid', splitGrid: '2x2', cssFilter: 'saturate(1.25)', runtimeFamily: 'kaleidoscope' },
  { id: 'fisheye_wide', label: 'Ống Kính Mắt Cá Góc Siêu Rộng', cat: 'camera', badge: 'Fisheye', transform: 'scale(1.12)', tintOverlay: 'radial-gradient(circle, transparent 58%, rgba(0,0,0,0.45) 100%)', runtimeFamily: 'dolly_zoom' },
  { id: 'tilt_shift_mini', label: 'Thu Nhỏ Mô Hình (Tilt-Shift)', cat: 'camera', badge: 'Mini', cssFilter: 'saturate(1.3) contrast(1.12)', runtimeFamily: 'blur_dream' },
  { id: 'cinema_bars', label: 'Khung Điện Ảnh 2.35:1', cat: 'camera', badge: '2.35:1', cssFilter: 'contrast(1.1)', tintOverlay: 'linear-gradient(180deg, rgba(0,0,0,0.92) 0% 14%, transparent 14% 86%, rgba(0,0,0,0.92) 86% 100%)', runtimeFamily: 'cinema_bars' },
  { id: 'anamorphic_crop', label: 'Khung Phim Rộng 2.39:1', cat: 'camera', badge: 'Scope', cssFilter: 'contrast(1.12) saturate(1.06)', tintOverlay: 'linear-gradient(180deg, rgba(0,0,0,0.95) 0% 17%, transparent 17% 83%, rgba(0,0,0,0.95) 83% 100%)', runtimeFamily: 'cinema_bars' },
  { id: 'speed_lines', label: 'Tăng Tốc Hành Động', cat: 'camera', badge: 'Action', transform: 'scale(1.16)', cssFilter: 'contrast(1.18) saturate(1.12)', runtimeFamily: 'speed_lines' },

  // 2. Blur, Focus & Optical Lens (26 items)
  { id: 'blur_dream', label: 'Mơ Màng Sương Sớm', cat: 'blur', badge: 'Dream', cssFilter: 'blur(2px) brightness(1.08) saturate(1.15)', runtimeFamily: 'blur_dream' },
  { id: 'soft_halo', label: 'Phủ Sương Mềm Da (Halo)', cat: 'blur', badge: 'Halo', cssFilter: 'blur(1px) brightness(1.1) contrast(0.94)', runtimeFamily: 'dreamy_glow' },
  { id: 'gaussian_soft', label: 'Làm Mờ Hậu Cảnh Nhẹ', cat: 'blur', badge: 'SoftBlur', cssFilter: 'blur(1.8px)', runtimeFamily: 'blur_dream' },
  { id: 'gaussian_heavy', label: 'Làm Mờ Sâu Làm Nền Chữ', cat: 'blur', badge: 'DeepBlur', cssFilter: 'blur(3.6px) brightness(0.88)', runtimeFamily: 'mosaic_blur' },
  { id: 'motion_blur_h', label: 'Mờ Chuyển Động Ngang', cat: 'blur', badge: 'Motion', cssFilter: 'blur(1.8px) contrast(1.05)', transform: 'scaleX(1.06)', runtimeFamily: 'blur_dream' },
  { id: 'radial_focus', label: 'Lấy Nét Tâm (Radial Focus)', cat: 'blur', badge: 'Focus', cssFilter: 'contrast(1.1)', tintOverlay: 'radial-gradient(circle, transparent 40%, rgba(15,23,42,0.45) 100%)', runtimeFamily: 'blur_dream' },
  { id: 'bokeh_soft', label: 'Xóa Phông Bokeh Nhẹ', cat: 'blur', badge: 'Bokeh', cssFilter: 'blur(1.5px) brightness(1.08) saturate(1.22)', runtimeFamily: 'dreamy_glow' },
  { id: 'mist_diffuser', label: 'Kính Lọc Black Pro-Mist 1/4', cat: 'blur', badge: 'ProMist', cssFilter: 'contrast(0.95) brightness(1.06) saturate(1.06)', tintOverlay: 'radial-gradient(circle at 60% 30%, rgba(255,244,225,0.22), transparent 65%)', runtimeFamily: 'dreamy_glow' },
  { id: 'black_mist_strong', label: 'Black Mist Đêm Điện Ảnh', cat: 'blur', badge: 'Mist 1/2', cssFilter: 'contrast(0.92) brightness(1.05)', tintOverlay: 'radial-gradient(circle at 50% 40%, rgba(255,255,255,0.2), rgba(0,0,0,0.35))', runtimeFamily: 'dreamy_glow' },
  { id: 'glamour_bloom', label: 'Sáng Hồng Rạng Rỡ (Bloom)', cat: 'blur', badge: 'Bloom', cssFilter: 'brightness(1.12) saturate(1.18) contrast(0.96)', runtimeFamily: 'dreamy_glow' },
  { id: 'frosted_glass', label: 'Kính Mờ Sương Lạnh', cat: 'blur', badge: 'Frost', cssFilter: 'blur(2.8px) brightness(1.06) saturate(0.8)', runtimeFamily: 'blur_dream' },
  { id: 'fade_intro_blur', label: 'Mờ Rõ Dần Mở Đầu', cat: 'blur', badge: 'FadeBlur', cssFilter: 'blur(1.4px) brightness(0.94)', runtimeFamily: 'blur_dream' },
  { id: 'underwater', label: 'Sóng Ánh Sáng Dưới Nước', cat: 'blur', badge: 'Ocean', cssFilter: 'hue-rotate(12deg) saturate(1.25) brightness(0.96)', tintOverlay: 'linear-gradient(180deg, rgba(6,182,212,0.12) 0%, rgba(14,116,144,0.32) 100%)', runtimeFamily: 'underwater' },
  { id: 'heat_haze', label: 'Ảo Ảnh Nhiệt Sa Mạc', cat: 'blur', badge: 'Mirage', cssFilter: 'sepia(0.18) saturate(1.3) brightness(1.06) blur(0.6px)', runtimeFamily: 'golden_rays' },
  { id: 'macro_clarity', label: 'Tăng Chi Tiết Sắc Nét HD', cat: 'blur', badge: 'Clarity', cssFilter: 'contrast(1.24) saturate(1.12) brightness(1.02)', runtimeFamily: 'none' },
  { id: 'crisp_4k', label: 'Nâng Nét Ultra HD Studio', cat: 'blur', badge: '4K Crisp', cssFilter: 'contrast(1.28) saturate(1.16)', runtimeFamily: 'none' },
  { id: 'mosaic_blur', label: 'Che Mờ Điểm Ảnh Censor', cat: 'blur', badge: 'Censor', cssFilter: 'blur(4px) contrast(0.9)', runtimeFamily: 'mosaic_blur' },
  { id: 'chromatic_edge', label: 'Tán Sắc Viền Ống Kính Cổ', cat: 'blur', badge: 'Chroma', cssFilter: 'contrast(1.12) saturate(1.15)', tintOverlay: 'radial-gradient(circle, transparent 58%, rgba(56,189,248,0.22) 95%)', runtimeFamily: 'rgb_split' },
  { id: 'defocus_out', label: 'Out Nét Nhẹ Cuối Cảnh', cat: 'blur', badge: 'Defocus', cssFilter: 'blur(2.4px) brightness(0.95)', runtimeFamily: 'blur_dream' },
  { id: 'vignette_blur', label: 'Mờ Viền Tập Trung Chủ Thể', cat: 'blur', badge: 'Vignette', cssFilter: 'contrast(1.1)', tintOverlay: 'radial-gradient(circle, transparent 45%, rgba(0,0,0,0.65) 100%)', runtimeFamily: 'spotlight_stage' },
  { id: 'dream_pastel', label: 'Mộng Mơ Pastel Nhẹ Nhàng', cat: 'blur', badge: 'Pastel', cssFilter: 'brightness(1.12) contrast(0.88) saturate(0.9)', runtimeFamily: 'dreamy_glow' },
  { id: 'tilt_blur_top', label: 'Mờ Dần Phía Trên (Header)', cat: 'blur', badge: 'TopFade', tintOverlay: 'linear-gradient(180deg, rgba(0,0,0,0.65) 0%, transparent 55%)', runtimeFamily: 'spotlight_stage' },
  { id: 'sub_safe_bottom', label: 'Tối Nhẹ Phần Dưới Cho Chữ', cat: 'blur', badge: 'SubSafe', tintOverlay: 'linear-gradient(0deg, rgba(0,0,0,0.72) 0%, transparent 50%)', runtimeFamily: 'spotlight_stage' },
  { id: 'mirror_soft', label: 'Mờ Mịn Phong Cách Hàn', cat: 'blur', badge: 'SoftK', cssFilter: 'brightness(1.08) contrast(0.92) saturate(0.95) blur(0.6px)', runtimeFamily: 'dreamy_glow' },

  // 3. Glitch, Cyber & Chromatic FX (28 items)
  { id: 'glitch', label: 'Nhiễu Sóng Kỹ Thuật Số', cat: 'glitch', badge: 'Glitch', cssFilter: 'contrast(1.28) saturate(1.38)', transform: 'translateX(-1.5px)', tintOverlay: 'linear-gradient(90deg, rgba(6,182,212,0.18), transparent 45%, rgba(236,72,153,0.18))', runtimeFamily: 'glitch' },
  { id: 'rgb_split', label: 'Tách Kênh Màu RGB 3D', cat: 'glitch', badge: 'RGB', cssFilter: 'contrast(1.22) saturate(1.42)', tintOverlay: 'linear-gradient(90deg, rgba(239,68,68,0.22) 0%, transparent 45%, rgba(6,182,212,0.24) 100%)', runtimeFamily: 'rgb_split' },
  { id: 'chromatic_aberration', label: 'Lệch Kênh Đỏ - Xanh', cat: 'glitch', badge: 'Aberr', cssFilter: 'contrast(1.18) saturate(1.35)', tintOverlay: 'linear-gradient(135deg, rgba(244,63,94,0.18), transparent, rgba(56,189,248,0.2))', runtimeFamily: 'rgb_split' },
  { id: 'cyber_holo', label: 'Ánh Sáng Hologram Tương Lai', cat: 'glitch', badge: 'Holo', cssFilter: 'hue-rotate(175deg) saturate(1.45) contrast(1.18)', runtimeFamily: 'cyber_holo' },
  { id: 'matrix_rain', label: 'Tông Xanh Ma Trận Matrix', cat: 'glitch', badge: 'Matrix', cssFilter: 'hue-rotate(80deg) saturate(1.45) contrast(1.25) brightness(0.9)', runtimeFamily: 'matrix_rain' },
  { id: 'pixelate_8bit', label: 'Điểm Ảnh Retro 8-Bit', cat: 'glitch', badge: '8-Bit', cssFilter: 'contrast(1.35) saturate(1.38)', runtimeFamily: 'pixelate_8bit' },
  { id: 'clone_trail', label: 'Vệt Bóng Chuyển Động (Trail)', cat: 'glitch', badge: 'Trail', cssFilter: 'contrast(1.15) saturate(1.2)', transform: 'translateX(-3px)', tintOverlay: 'linear-gradient(90deg, rgba(168,85,247,0.22), transparent 60%)', runtimeFamily: 'clone_trail' },
  { id: 'soul_out', label: 'Tách Bóng Phóng Hồn', cat: 'glitch', badge: 'Soul', cssFilter: 'contrast(1.18) brightness(1.04)', transform: 'scale(1.06)', tintOverlay: 'radial-gradient(circle, rgba(255,255,255,0.18), rgba(15,23,42,0.35))', runtimeFamily: 'soul_out' },
  { id: 'signal_dropout', label: 'Mất Tín Hiệu Truyền Hình', cat: 'glitch', badge: 'NoSig', cssFilter: 'grayscale(0.45) contrast(1.4) brightness(0.92)', runtimeFamily: 'glitch' },
  { id: 'scan_glitch_blue', label: 'Nhiễu Điện Tử Xanh Cyan', cat: 'glitch', badge: 'Cyber', cssFilter: 'contrast(1.25) saturate(1.3) hue-rotate(140deg)', runtimeFamily: 'cyber_holo' },
  { id: 'datamosh_shift', label: 'Biến Dạng Khung Datamosh', cat: 'glitch', badge: 'Mosh', cssFilter: 'contrast(1.32) saturate(1.5)', transform: 'skewX(-3deg) scale(1.05)', runtimeFamily: 'glitch' },
  { id: 'thermal_vision', label: 'Camera Tầm Nhiệt Đỏ Cam', cat: 'glitch', badge: 'Thermal', cssFilter: 'hue-rotate(190deg) saturate(2.2) contrast(1.4)', runtimeFamily: 'thermal_vision' },
  { id: 'xray_invert', label: 'Phim Âm Bản X-Quang', cat: 'glitch', badge: 'X-Ray', cssFilter: 'invert(1) hue-rotate(180deg) contrast(1.2)', runtimeFamily: 'thermal_vision' },
  { id: 'negative_bw', label: 'Âm Bản Đen Trắng Nghệ Thuật', cat: 'glitch', badge: 'Neg B&W', cssFilter: 'grayscale(1) invert(1) contrast(1.25)', runtimeFamily: 'none' },
  { id: 'laser_eyes', label: 'Ánh Đỏ Xanh Kinh Dị', cat: 'glitch', badge: 'Horror', cssFilter: 'contrast(1.35) saturate(1.45)', tintOverlay: 'radial-gradient(circle, rgba(239,68,68,0.28), rgba(30,58,138,0.3))', runtimeFamily: 'laser_eyes' },
  { id: 'night_vision', label: 'Ống Nhòm Đêm Quân Sự NVG', cat: 'glitch', badge: 'NVG', cssFilter: 'grayscale(1) sepia(1) hue-rotate(70deg) saturate(2.4) contrast(1.25)', runtimeFamily: 'night_vision' },
  { id: 'cyber_magenta', label: 'Đèn Neon Tím Đêm Cyber', cat: 'glitch', badge: 'NeonMag', cssFilter: 'contrast(1.24) saturate(1.6)', tintOverlay: 'linear-gradient(135deg, rgba(217,70,239,0.25), rgba(14,165,233,0.22))', runtimeFamily: 'neon_glow' },
  { id: 'electric_arc', label: 'Tia Điện Cao Thế', cat: 'glitch', badge: 'Volt', cssFilter: 'contrast(1.3) brightness(1.12) saturate(1.25)', tintOverlay: 'radial-gradient(circle at 30% 30%, rgba(125,211,252,0.32), transparent 65%)', runtimeFamily: 'lightning_storm' },
  { id: 'strobe_party', label: 'Đèn Sân Khấu Vũ Trường', cat: 'glitch', badge: 'Club', cssFilter: 'contrast(1.25) saturate(1.45)', tintOverlay: 'linear-gradient(135deg, rgba(139,92,246,0.26), rgba(236,72,153,0.26))', runtimeFamily: 'strobe_party' },
  { id: 'acid_pop', label: 'Màu Rực Pop Art Tương Phản', cat: 'glitch', badge: 'PopArt', cssFilter: 'saturate(2.0) contrast(1.38)', runtimeFamily: 'halftone_comic' },
  { id: 'prism_chromatic', label: 'Tán Sắc Cầu Vồng Lăng Kính', cat: 'glitch', badge: 'Prism', cssFilter: 'saturate(1.35)', tintOverlay: 'linear-gradient(125deg, rgba(236,72,153,0.24), rgba(250,204,21,0.18), rgba(6,182,212,0.24))', runtimeFamily: 'prism_rainbow' },
  { id: 'duotone_crimson', label: 'Hai Tông Đỏ Đen Drama', cat: 'glitch', badge: 'Crimson', cssFilter: 'grayscale(1) contrast(1.4)', tintOverlay: 'linear-gradient(180deg, rgba(220,38,38,0.38), rgba(0,0,0,0.4))', runtimeFamily: 'bass_impact' },
  { id: 'duotone_cobalt', label: 'Hai Tông Xanh Cobalt Lạnh', cat: 'glitch', badge: 'Cobalt', cssFilter: 'grayscale(1) contrast(1.3)', tintOverlay: 'linear-gradient(180deg, rgba(37,99,235,0.38), rgba(15,23,42,0.4))', runtimeFamily: 'anamorphic_flare' },
  { id: 'duotone_gold', label: 'Hai Tông Vàng Đen Sang Trọng', cat: 'glitch', badge: 'Gold', cssFilter: 'grayscale(1) sepia(0.85) contrast(1.28)', runtimeFamily: 'golden_rays' },

  // 4. Retro, VHS, Film 16mm/35mm & Sketch (32 items)
  { id: 'vhs', label: 'Băng VHS Thập Niên 90', cat: 'retro', badge: 'VHS', cssFilter: 'sepia(0.18) contrast(1.12) saturate(1.15)', runtimeFamily: 'vhs' },
  { id: 'vhs_tracking', label: 'Nhiễu Băng Từ VHS Tracking', cat: 'retro', badge: 'Track', cssFilter: 'contrast(1.18) saturate(1.22) sepia(0.14)', runtimeFamily: 'vhs_tracking' },
  { id: 'dv_cam', label: 'Máy Quay Cầm Tay DV 2000s', cat: 'retro', badge: 'DV 2000', cssFilter: 'contrast(1.12) saturate(1.18) brightness(0.98)', runtimeFamily: 'dv_cam' },
  { id: 'old_tv', label: 'Màn Hình Tivi Cổ CRT', cat: 'retro', badge: 'CRT', cssFilter: 'saturate(0.84) contrast(1.18)', tintOverlay: 'radial-gradient(circle, transparent 55%, rgba(0,0,0,0.58) 100%)', runtimeFamily: 'old_tv' },
  { id: 'super8_grain', label: 'Hạt Phim Nhựa 16mm Cổ', cat: 'retro', badge: '16mm', cssFilter: 'sepia(0.28) contrast(1.16) saturate(0.92)', runtimeFamily: 'super8_grain' },
  { id: 'film_gate', label: 'Phim Kodak 35mm Ấm Áp', cat: 'retro', badge: '35mm', cssFilter: 'sepia(0.15) contrast(1.12) saturate(1.08)', runtimeFamily: 'film_gate' },
  { id: 'fade_black', label: 'Mờ Đen Chuyển Màn Sân Khấu', cat: 'retro', badge: 'FadeOut', cssFilter: 'brightness(0.78) contrast(1.12)', tintOverlay: 'linear-gradient(180deg, transparent 20%, rgba(0,0,0,0.75) 100%)', runtimeFamily: 'fade_black' },
  { id: 'vintage_sepia', label: 'Ảnh Kỷ Niệm Nâu Cổ (Sepia)', cat: 'retro', badge: 'Sepia', cssFilter: 'sepia(0.75) contrast(1.08) brightness(0.96)', runtimeFamily: 'super8_grain' },
  { id: 'retro_1970', label: 'Phim Màu Thập Niên 1970', cat: 'retro', badge: '1970s', cssFilter: 'sepia(0.38) saturate(1.18) contrast(1.06)', runtimeFamily: 'film_gate' },
  { id: 'retro_1980', label: 'Phim Màu Thập Niên 1980', cat: 'retro', badge: '1980s', cssFilter: 'contrast(1.18) saturate(1.25) sepia(0.14)', runtimeFamily: 'vhs' },
  { id: 'retro_1998', label: 'Máy Ảnh Film KTS 1998', cat: 'retro', badge: '1998', cssFilter: 'sepia(0.2) contrast(1.12) brightness(1.04) saturate(1.12)', runtimeFamily: 'dv_cam' },
  { id: 'silent_1920', label: 'Phim Câm Cổ Điển 1920', cat: 'retro', badge: '1920s', cssFilter: 'grayscale(1) contrast(1.42) brightness(0.94)', tintOverlay: 'radial-gradient(circle, transparent 48%, rgba(0,0,0,0.68) 100%)', runtimeFamily: 'super8_grain' },
  { id: 'noir_detective', label: 'Trinh Thám Đen Trắng Tương Phản', cat: 'retro', badge: 'Noir', cssFilter: 'grayscale(1) contrast(1.52) brightness(0.9)', runtimeFamily: 'cinema_bars' },
  { id: 'faded_analog', label: 'Phim Phai Màu Mờ Bóng Đổ', cat: 'retro', badge: 'Faded', cssFilter: 'contrast(0.84) brightness(1.1) saturate(0.78) sepia(0.12)', runtimeFamily: 'film_gate' },
  { id: 'halftone_comic', label: 'Màu Truyện Tranh Tương Phản', cat: 'retro', badge: 'Comic', cssFilter: 'contrast(1.55) saturate(1.65)', runtimeFamily: 'halftone_comic' },
  { id: 'sketch_pencil', label: 'Nét Bút Chì Phác Thảo', cat: 'retro', badge: 'Sketch', cssFilter: 'grayscale(1) contrast(2.1) brightness(1.3)', runtimeFamily: 'sketch_pencil' },
  { id: 'oil_painting', label: 'Tranh Sơn Dầu Nghệ Thuật', cat: 'retro', badge: 'OilArt', cssFilter: 'saturate(1.45) contrast(1.22) blur(0.6px)', runtimeFamily: 'dreamy_glow' },
  { id: 'newspaper_ink', label: 'In Báo Đen Trắng Cổ', cat: 'retro', badge: 'Paper', cssFilter: 'grayscale(1) contrast(1.65) sepia(0.18)', runtimeFamily: 'sketch_pencil' },
  { id: 'kodachrome_feel', label: 'Màu Ký Ức Kodachrome', cat: 'retro', badge: 'Koda', cssFilter: 'contrast(1.22) saturate(1.15) sepia(0.16)', runtimeFamily: 'film_gate' },
  { id: 'lomo_vignette', label: 'Máy Ảnh Lomo Viền Tối', cat: 'retro', badge: 'Lomo', cssFilter: 'contrast(1.25) saturate(1.3)', tintOverlay: 'radial-gradient(circle, transparent 42%, rgba(0,0,0,0.7) 100%)', runtimeFamily: 'spotlight_stage' },
  { id: 'polaroid_fade', label: 'Ảnh Lấy Liền Polaroid', cat: 'retro', badge: 'Instant', cssFilter: 'contrast(0.92) brightness(1.08) sepia(0.18) saturate(0.85)', runtimeFamily: 'film_gate' },
  { id: 'amber_projection', label: 'Máy Chiếu Phim Hổ Phách', cat: 'retro', badge: 'Project', cssFilter: 'sepia(0.55) brightness(1.05) contrast(1.18)', runtimeFamily: 'golden_rays' },
  { id: 'dust_scratch_lite', label: 'Phim Bụi Thời Gian Nhẹ', cat: 'retro', badge: 'Dust', cssFilter: 'sepia(0.22) contrast(1.08) saturate(0.88)', runtimeFamily: 'super8_grain' },
  { id: 'tape_warble', label: 'Dao Động Băng Video Cổ', cat: 'retro', badge: 'Warble', cssFilter: 'contrast(1.14) saturate(1.12)', transform: 'skewX(-1.5deg)', runtimeFamily: 'vhs_tracking' },

  // 5. Light, Glow, Golden Hour & Weather (38 items)
  { id: 'flash', label: 'Chớp Sáng Trắng Chụp Ảnh', cat: 'glow', badge: 'Flash', cssFilter: 'brightness(1.38) contrast(1.08)', runtimeFamily: 'flash' },
  { id: 'neon_glow', label: 'Phát Sáng Đô Thị Neon', cat: 'glow', badge: 'Neon', cssFilter: 'brightness(1.14) saturate(1.52) contrast(1.18)', tintOverlay: 'radial-gradient(circle at 50% 45%, rgba(244,114,182,0.22), rgba(0,202,224,0.18))', runtimeFamily: 'neon_glow' },
  { id: 'neon_outline', label: 'Viền Sáng Chủ Thể Neon', cat: 'glow', badge: 'Outline', cssFilter: 'contrast(1.35) saturate(1.45)', runtimeFamily: 'neon_outline' },
  { id: 'dreamy_glow', label: 'Hào Quang Lung Linh', cat: 'glow', badge: 'Glow', cssFilter: 'brightness(1.16) saturate(1.28) contrast(0.96)', tintOverlay: 'radial-gradient(circle at 50% 40%, rgba(255,255,255,0.26), transparent 70%)', runtimeFamily: 'dreamy_glow' },
  { id: 'golden_rays', label: 'Tia Nắng Vàng Hoàng Hôn', cat: 'glow', badge: 'Sunset', cssFilter: 'sepia(0.25) saturate(1.35) brightness(1.08)', tintOverlay: 'radial-gradient(circle at 82% 18%, rgba(251,191,36,0.45), transparent 65%)', runtimeFamily: 'golden_rays' },
  { id: 'sunrise_warmth', label: 'Bình Minh Ấm Áp Sớm Mai', cat: 'glow', badge: 'Sunrise', cssFilter: 'brightness(1.1) saturate(1.25) sepia(0.18)', tintOverlay: 'radial-gradient(circle at 20% 25%, rgba(253,224,71,0.35), transparent 60%)', runtimeFamily: 'golden_rays' },
  { id: 'anamorphic_flare', label: 'Vệt Sáng Ống Kính Điện Ảnh', cat: 'glow', badge: 'Flare', cssFilter: 'contrast(1.12) saturate(1.16)', tintOverlay: 'linear-gradient(90deg, transparent 15%, rgba(56,189,248,0.34) 50%, transparent 85%)', runtimeFamily: 'anamorphic_flare' },
  { id: 'amber_flare', label: 'Vệt Sáng Cam Hollywood', cat: 'glow', badge: 'Amber', cssFilter: 'contrast(1.12) saturate(1.2)', tintOverlay: 'linear-gradient(120deg, rgba(249,115,22,0.36) 0%, transparent 55%)', runtimeFamily: 'golden_rays' },
  { id: 'spotlight_stage', label: 'Đèn Rọi Sân Khấu Trung Tâm', cat: 'glow', badge: 'Spot', cssFilter: 'contrast(1.18)', tintOverlay: 'radial-gradient(circle at 50% 45%, transparent 32%, rgba(0,0,0,0.72) 82%)', runtimeFamily: 'spotlight_stage' },
  { id: 'spotlight_warm', label: 'Đèn Sân Khấu Vàng Ấm', cat: 'glow', badge: 'WarmSpot', cssFilter: 'sepia(0.16) contrast(1.15)', tintOverlay: 'radial-gradient(circle at 50% 45%, rgba(253,224,71,0.16) 20%, rgba(0,0,0,0.72) 82%)', runtimeFamily: 'spotlight_stage' },
  { id: 'prism_rainbow', label: 'Cầu Vồng Lăng Kính Nhẹ', cat: 'glow', badge: 'Prism', cssFilter: 'saturate(1.28) brightness(1.06)', tintOverlay: 'linear-gradient(125deg, rgba(236,72,153,0.2), rgba(250,204,21,0.16), rgba(6,182,212,0.22))', runtimeFamily: 'prism_rainbow' },
  { id: 'lightning_storm', label: 'Chớp Sét Bầu Trời Đêm', cat: 'glow', badge: 'Storm', cssFilter: 'brightness(1.18) contrast(1.38) saturate(0.9)', tintOverlay: 'linear-gradient(135deg, transparent 35%, rgba(191,219,254,0.38) 50%, transparent 65%)', runtimeFamily: 'lightning_storm' },
  { id: 'fire_sparks', label: 'Đốm Lửa Ấm Áp Rực Cháy', cat: 'glow', badge: 'Fire', cssFilter: 'sepia(0.28) saturate(1.45) contrast(1.16)', tintOverlay: 'radial-gradient(circle at 50% 85%, rgba(249,115,22,0.42), transparent 65%)', runtimeFamily: 'fire_sparks' },
  { id: 'snowfall', label: 'Tuyết Rơi Mùa Đông Lạnh', cat: 'glow', badge: 'Snow', cssFilter: 'brightness(1.08) saturate(0.84) hue-rotate(8deg)', tintOverlay: 'radial-gradient(circle at 50% 20%, rgba(224,242,254,0.25), transparent 70%)', runtimeFamily: 'snowfall' },
  { id: 'sakura_petals', label: 'Ánh Hồng Hoa Anh Đào', cat: 'glow', badge: 'Sakura', cssFilter: 'saturate(1.22) brightness(1.06)', tintOverlay: 'radial-gradient(circle at 70% 30%, rgba(249,168,212,0.32), transparent 65%)', runtimeFamily: 'sakura_petals' },
  { id: 'confetti_party', label: 'Lễ Hội Pháo Giấy Sôi Động', cat: 'glow', badge: 'Party', cssFilter: 'saturate(1.32) brightness(1.06)', tintOverlay: 'linear-gradient(135deg, rgba(250,204,21,0.18), rgba(236,72,153,0.18))', runtimeFamily: 'confetti_party' },
  { id: 'rain_mood', label: 'Cơn Mưa Chiều Buồn Lạnh', cat: 'glow', badge: 'Rain', cssFilter: 'saturate(0.75) contrast(1.15) brightness(0.92)', tintOverlay: 'linear-gradient(180deg, rgba(30,58,138,0.25), rgba(15,23,42,0.35))', runtimeFamily: 'snowfall' },
  { id: 'moonlight_blue', label: 'Ánh Trăng Đêm Xanh Thẳm', cat: 'glow', badge: 'Moon', cssFilter: 'brightness(0.9) saturate(0.82) contrast(1.18)', tintOverlay: 'radial-gradient(circle at 75% 20%, rgba(147,197,253,0.28), rgba(15,23,42,0.45))', runtimeFamily: 'anamorphic_flare' },
  { id: 'angel_aura', label: 'Hào Quang Thiên Thần Sáng', cat: 'glow', badge: 'Angel', cssFilter: 'brightness(1.22) contrast(0.95) saturate(1.05)', tintOverlay: 'radial-gradient(circle at 50% 25%, rgba(255,255,255,0.45), transparent 68%)', runtimeFamily: 'dreamy_glow' },
  { id: 'candlelight', label: 'Ánh Nến Ấm Cúng Tối', cat: 'glow', badge: 'Candle', cssFilter: 'sepia(0.32) brightness(0.96) contrast(1.14)', tintOverlay: 'radial-gradient(circle at 50% 60%, rgba(251,146,60,0.35), rgba(0,0,0,0.55))', runtimeFamily: 'golden_rays' },
  { id: 'cyan_rimlight', label: 'Đèn Viền Xanh Neon Studio', cat: 'glow', badge: 'CyanRim', cssFilter: 'contrast(1.18) saturate(1.24)', tintOverlay: 'linear-gradient(90deg, rgba(6,182,212,0.32) 0%, transparent 45%)', runtimeFamily: 'anamorphic_flare' },
  { id: 'pink_sunset', label: 'Hoàng Hôn Hồng Tím Vapor', cat: 'glow', badge: 'Vapor', cssFilter: 'saturate(1.38) contrast(1.08)', tintOverlay: 'linear-gradient(135deg, rgba(244,114,182,0.3), rgba(56,189,248,0.24))', runtimeFamily: 'neon_glow' },
  { id: 'stardust_shimmer', label: 'Bụi Sao Lấp Lánh Nhẹ', cat: 'glow', badge: 'Stardust', cssFilter: 'brightness(1.1) contrast(1.08) saturate(1.15)', tintOverlay: 'radial-gradient(circle at 35% 35%, rgba(253,224,71,0.25), transparent 55%)', runtimeFamily: 'confetti_party' },
  { id: 'aurora_glow', label: 'Cực Quang Xanh Tím Bắc Cực', cat: 'glow', badge: 'Aurora', cssFilter: 'contrast(1.15) saturate(1.3)', tintOverlay: 'linear-gradient(160deg, rgba(16,185,129,0.28), rgba(139,92,246,0.25), transparent 70%)', runtimeFamily: 'neon_glow' },

  // 6. Extended Optical Cinema, Lens, Film Halation & Motion FX (80+ items -> 205+ total)
  { id: 'halation_35mm', label: 'Halation Ánh Đỏ Phim 35mm', cat: 'glow', badge: 'Halation', cssFilter: 'contrast(1.1) saturate(1.14)', tintOverlay: 'radial-gradient(circle at 60% 35%, rgba(239,68,68,0.26), transparent 65%)', runtimeFamily: 'halation_film' },
  { id: 'halation_cine_warm', label: 'Phủ Sáng Hổ Phách Phim Nhựa', cat: 'retro', badge: 'CineGlow', cssFilter: 'sepia(0.14) contrast(1.12) saturate(1.12)', tintOverlay: 'radial-gradient(circle at 40% 35%, rgba(249,115,22,0.26), transparent 65%)', runtimeFamily: 'halation_film' },
  { id: 'frost_halo_cold', label: 'Sương Giá Băng Viền Lạnh', cat: 'glow', badge: 'Frost', cssFilter: 'brightness(1.05) saturate(0.84) hue-rotate(8deg)', tintOverlay: 'radial-gradient(circle, transparent 48%, rgba(224,242,254,0.34) 100%)', runtimeFamily: 'frost_vignette' },
  { id: 'arctic_mist', label: 'Sương Mù Xanh Bắc Cực', cat: 'blur', badge: 'Arctic', cssFilter: 'blur(0.8px) brightness(1.08) saturate(0.82)', tintOverlay: 'radial-gradient(circle, transparent 42%, rgba(186,230,253,0.32) 100%)', runtimeFamily: 'frost_vignette' },
  { id: 'rain_streak_mood', label: 'Hơi Mưa Lất Phất Chiều Thu', cat: 'glow', badge: 'RainMist', cssFilter: 'contrast(1.12) saturate(0.82) brightness(0.94)', tintOverlay: 'linear-gradient(165deg, rgba(148,163,184,0.22), rgba(15,23,42,0.28))', runtimeFamily: 'rain_streak' },
  { id: 'ember_bokeh_warm', label: 'Bokeh Đốm Lửa Mờ Ảo', cat: 'glow', badge: 'Ember', cssFilter: 'sepia(0.18) saturate(1.26) brightness(1.04)', tintOverlay: 'radial-gradient(circle at 50% 80%, rgba(251,146,60,0.32), transparent 65%)', runtimeFamily: 'ember_bokeh' },
  { id: 'chromatic_pulse_fast', label: 'Tán Sắc Quang Học Theo Nhịp', cat: 'glitch', badge: 'Chroma', cssFilter: 'contrast(1.18) saturate(1.3)', tintOverlay: 'linear-gradient(90deg, rgba(239,68,68,0.18), transparent 50%, rgba(6,182,212,0.2))', runtimeFamily: 'chromatic_pulse' },
  { id: 'lens_flare_orb_sun', label: 'Quầng Sáng Mặt Trời Ống Kính', cat: 'glow', badge: 'SunOrb', cssFilter: 'brightness(1.1) saturate(1.22)', tintOverlay: 'radial-gradient(circle at 22% 20%, rgba(254,240,138,0.45), transparent 62%)', runtimeFamily: 'lens_flare_orb' },
  { id: 'lens_flare_anamorphic_gold', label: 'Tia Sáng Vàng Anamorphic', cat: 'glow', badge: 'GoldFlare', cssFilter: 'contrast(1.12) saturate(1.18)', tintOverlay: 'linear-gradient(90deg, transparent 10%, rgba(251,191,36,0.36) 50%, transparent 90%)', runtimeFamily: 'anamorphic_flare' },
  { id: 'micro_shake_cinema', label: 'Rung Cầm Tay Phim Tài Liệu', cat: 'camera', badge: 'DocCam', transform: 'scale(1.07)', runtimeFamily: 'shake' },
  { id: 'impact_punch_heavy', label: 'Giật Mạnh Va Chạm Cận Cảnh', cat: 'camera', badge: 'Punch', transform: 'scale(1.19)', cssFilter: 'contrast(1.16)', runtimeFamily: 'bass_impact' },
  { id: 'beat_zoom_smooth', label: 'Phóng Nhịp EDM Mềm Mại', cat: 'camera', badge: 'Beat', transform: 'scale(1.16)', runtimeFamily: 'zoom_pulse' },
  { id: 'vertigo_pull_back', label: 'Hiệu Ứng Vertigo Lùi Sâu', cat: 'camera', badge: 'Vertigo', transform: 'scale(1.26)', cssFilter: 'contrast(1.08)', runtimeFamily: 'dolly_zoom' },
  { id: 'drift_glide_right', label: 'Lướt Máy Phải Mượt Mà', cat: 'camera', badge: 'Glide R', transform: 'scale(1.12) translateX(3px)', runtimeFamily: 'ken_burns' },
  { id: 'drift_glide_left', label: 'Lướt Máy Trái Mượt Mà', cat: 'camera', badge: 'Glide L', transform: 'scale(1.12) translateX(-3px)', runtimeFamily: 'ken_burns' },
  { id: 'slow_zoom_portrait', label: 'Zoom Nhẹ Chân Dung Vlog', cat: 'camera', badge: 'VlogZoom', transform: 'scale(1.14)', runtimeFamily: 'ken_burns' },
  { id: 'cinema_scope_240', label: 'Khung Rộng 2.40:1 Panavision', cat: 'camera', badge: '2.40:1', cssFilter: 'contrast(1.14) saturate(1.06)', tintOverlay: 'linear-gradient(180deg, rgba(0,0,0,0.95) 0% 16%, transparent 16% 84%, rgba(0,0,0,0.95) 84% 100%)', runtimeFamily: 'cinema_bars' },
  { id: 'action_rush_zoom', label: 'Lao Tốc Độ Ánh Sáng', cat: 'camera', badge: 'Rush', transform: 'scale(1.22)', cssFilter: 'contrast(1.16)', runtimeFamily: 'speed_lines' },
  { id: 'kaleid_prism_soft', label: 'Gương Lăng Kính Đối Xứng', cat: 'camera', badge: 'Symm', splitGrid: '2x2', cssFilter: 'saturate(1.2)', runtimeFamily: 'kaleidoscope' },
  { id: 'soft_cinema_glow', label: 'Ánh Sáng Phim Hàn Mịn Da', cat: 'blur', badge: 'K-Glow', cssFilter: 'blur(0.7px) brightness(1.09) contrast(0.95)', runtimeFamily: 'dreamy_glow' },
  { id: 'pro_mist_1_8', label: 'Black Pro-Mist 1/8 Tự Nhiên', cat: 'blur', badge: 'Mist 1/8', cssFilter: 'contrast(0.97) brightness(1.04)', tintOverlay: 'radial-gradient(circle at 50% 35%, rgba(255,248,235,0.16), transparent 65%)', runtimeFamily: 'dreamy_glow' },
  { id: 'dreamy_orchard', label: 'Nắng Sáng Vườn Hoa Mơ Màng', cat: 'blur', badge: 'Orchard', cssFilter: 'blur(1px) brightness(1.12) saturate(1.16)', runtimeFamily: 'dreamy_glow' },
  { id: 'lens_blur_shallow', label: 'Khẩu Độ f/1.4 Xóa Phông Nhẹ', cat: 'blur', badge: 'f/1.4', cssFilter: 'blur(1.4px) saturate(1.12)', runtimeFamily: 'blur_dream' },
  { id: 'vintage_soft_lens', label: 'Ống Kính Cổ Helios Xoáy Mờ', cat: 'blur', badge: 'Helios', cssFilter: 'contrast(0.94) saturate(1.1) sepia(0.08)', tintOverlay: 'radial-gradient(circle, transparent 48%, rgba(15,23,42,0.42) 100%)', runtimeFamily: 'dreamy_glow' },
  { id: 'night_bokeh_haze', label: 'Sương Đêm Thành Phố Mờ Ảo', cat: 'blur', badge: 'NightHaze', cssFilter: 'blur(1.6px) contrast(1.08) saturate(1.22)', runtimeFamily: 'blur_dream' },
  { id: 'teal_mist_blur', label: 'Sương Xanh Điện Ảnh Mờ Viền', cat: 'blur', badge: 'TealMist', cssFilter: 'saturate(1.12) contrast(1.05)', tintOverlay: 'radial-gradient(circle, transparent 45%, rgba(13,148,136,0.34) 100%)', runtimeFamily: 'spotlight_stage' },
  { id: 'privacy_blur_pro', label: 'Che Mờ Bảo Mật Dịu Mắt', cat: 'blur', badge: 'Privacy', cssFilter: 'blur(5px) brightness(0.96)', runtimeFamily: 'mosaic_blur' },
  { id: 'sharp_studio_pop', label: 'Sắc Nét Ánh Sáng Studio', cat: 'blur', badge: 'StudioHD', cssFilter: 'contrast(1.24) brightness(1.04) saturate(1.12)', runtimeFamily: 'none' },
  { id: 'rgb_twitch_beat', label: 'Tách Màu RGB Nhẹ Cuối Beat', cat: 'glitch', badge: 'RGB Beat', cssFilter: 'contrast(1.2) saturate(1.28)', tintOverlay: 'linear-gradient(90deg, rgba(239,68,68,0.16), transparent 50%, rgba(56,189,248,0.16))', runtimeFamily: 'chromatic_pulse' },
  { id: 'cyber_emerald_pulse', label: 'Xung Ánh Sáng Xanh Ngọc Cyber', cat: 'glitch', badge: 'Emerald', cssFilter: 'contrast(1.22) saturate(1.38)', tintOverlay: 'radial-gradient(circle, transparent 45%, rgba(16,185,129,0.28) 100%)', runtimeFamily: 'neon_glow' },
  { id: 'cyber_crimson_glow', label: 'Ánh Đỏ Neon Tương Lai', cat: 'glitch', badge: 'RedCyber', cssFilter: 'contrast(1.24) saturate(1.42)', tintOverlay: 'radial-gradient(circle, transparent 45%, rgba(239,68,68,0.3) 100%)', runtimeFamily: 'neon_glow' },
  { id: 'hologram_ice', label: 'Phản Chiếu Hologram Băng Xanh', cat: 'glitch', badge: 'HoloIce', cssFilter: 'saturate(1.25) contrast(1.16) brightness(1.06)', runtimeFamily: 'cyber_holo' },
  { id: 'vaporwave_synth', label: 'Màu Synthwave Tím Hồng 80s', cat: 'glitch', badge: 'Synth80s', cssFilter: 'contrast(1.18) saturate(1.52)', tintOverlay: 'linear-gradient(135deg, rgba(236,72,153,0.24), rgba(56,189,248,0.24))', runtimeFamily: 'neon_aura' },
  { id: 'ultraviolet_club', label: 'Ánh Đèn UV Tím Đêm Nhạc', cat: 'glitch', badge: 'UV Club', cssFilter: 'contrast(1.24) saturate(1.45) hue-rotate(-14deg)', runtimeFamily: 'neon_outline' },
  { id: 'digital_interference', label: 'Sóng Nhiễu Tín Hiệu Kỹ Thuật', cat: 'glitch', badge: 'Signal', cssFilter: 'contrast(1.28) saturate(1.22)', runtimeFamily: 'glitch' },
  { id: 'double_vision_trail', label: 'Ảnh Bóng Kép Mơ Màng', cat: 'glitch', badge: 'Echo', cssFilter: 'contrast(1.14) saturate(1.2)', runtimeFamily: 'clone_trail' },
  { id: 'astral_projection', label: 'Xuất Hồn Ánh Sáng Trắng', cat: 'glitch', badge: 'Astral', cssFilter: 'brightness(1.08) contrast(1.12)', runtimeFamily: 'soul_out' },
  { id: 'arcade_16bit', label: 'Đồ Họa Game Cổ 16-Bit', cat: 'glitch', badge: '16-Bit', cssFilter: 'contrast(1.28) saturate(1.32)', runtimeFamily: 'pixelate_8bit' },
  { id: 'kodak_gold_vintage', label: 'Màu Kodak Gold Kỷ Niệm', cat: 'retro', badge: 'Gold200', cssFilter: 'sepia(0.2) contrast(1.1) saturate(1.14) brightness(1.03)', runtimeFamily: 'halation_film' },
  { id: 'fuji_pro_warm_film', label: 'Phim Cuộn Nắng Chiều Fuji', cat: 'retro', badge: 'FujiWarm', cssFilter: 'sepia(0.16) contrast(1.08) saturate(1.16)', runtimeFamily: 'film_gate' },
  { id: 'betamax_1985', label: 'Băng Hình Betamax 1985', cat: 'retro', badge: 'Beta85', cssFilter: 'contrast(1.18) saturate(1.15) sepia(0.16)', runtimeFamily: 'vhs_tracking' },
  { id: 'camcorder_hi8', label: 'Máy Quay Gia Đình Hi8', cat: 'retro', badge: 'Hi8', cssFilter: 'contrast(1.1) saturate(1.18) brightness(1.02)', runtimeFamily: 'dv_cam' },
  { id: 'retro_amber_crt', label: 'Màn Hình Phosphor Hổ Phách', cat: 'retro', badge: 'AmberCRT', cssFilter: 'grayscale(1) sepia(0.92) contrast(1.25)', runtimeFamily: 'old_tv' },
  { id: 'classic_monochrome_film', label: 'Phim Đen Trắng Bạc B&W', cat: 'retro', badge: 'SilverBW', cssFilter: 'grayscale(1) contrast(1.28) brightness(1.02)', runtimeFamily: 'super8_grain' },
  { id: 'sepia_memory_soft', label: 'Hồi Tưởng Nâu Nhạt Mềm', cat: 'retro', badge: 'Memory', cssFilter: 'sepia(0.45) contrast(0.96) brightness(1.04)', runtimeFamily: 'halation_film' },
  { id: 'charcoal_cinema', label: 'Phác Họa Than Chì Tối', cat: 'retro', badge: 'Charcoal', cssFilter: 'grayscale(1) contrast(1.85) brightness(1.12)', runtimeFamily: 'sketch_pencil' },
  { id: 'vivid_pop_ink', label: 'Truyện Tranh Màu Rực', cat: 'retro', badge: 'PopInk', cssFilter: 'contrast(1.38) saturate(1.52)', runtimeFamily: 'halftone_comic' },
  { id: 'cinema_fade_in_slow', label: 'Mở Cảnh Chậm Từ Bóng Tối', cat: 'retro', badge: 'FadeIn', cssFilter: 'brightness(0.88) contrast(1.12)', runtimeFamily: 'fade_black' },
  { id: 'warm_sunset_halation', label: 'Hoàng Hôn Cháy Nắng 35mm', cat: 'glow', badge: 'Sun35mm', cssFilter: 'sepia(0.22) saturate(1.32) brightness(1.06)', tintOverlay: 'radial-gradient(circle at 80% 22%, rgba(251,146,60,0.42), transparent 62%)', runtimeFamily: 'halation_film' },
  { id: 'studio_softbox', label: 'Ánh Sáng Đèn Softbox Sạch', cat: 'glow', badge: 'Softbox', cssFilter: 'brightness(1.14) contrast(1.04) saturate(1.08)', runtimeFamily: 'dreamy_glow' },
  { id: 'emerald_aurora_light', label: 'Ánh Sáng Bắc Cực Ngọc Lục Bảo', cat: 'glow', badge: 'Emerald', cssFilter: 'contrast(1.12) saturate(1.24)', tintOverlay: 'linear-gradient(150deg, rgba(16,185,129,0.28), rgba(6,182,212,0.2), transparent 72%)', runtimeFamily: 'neon_glow' },
  { id: 'rose_golden_glow', label: 'Hào Quang Vàng Hồng Sang Trọng', cat: 'glow', badge: 'RoseGold', cssFilter: 'brightness(1.08) saturate(1.22) sepia(0.1)', tintOverlay: 'radial-gradient(circle at 30% 30%, rgba(244,114,182,0.3), rgba(251,191,36,0.16), transparent 70%)', runtimeFamily: 'dreamy_glow' },
  { id: 'crimson_anamorphic_flare', label: 'Tia Sáng Đỏ Điện Ảnh Sci-Fi', cat: 'glow', badge: 'RedFlare', cssFilter: 'contrast(1.2) saturate(1.28)', tintOverlay: 'linear-gradient(90deg, transparent 15%, rgba(239,68,68,0.38) 50%, transparent 85%)', runtimeFamily: 'laser_eyes' },
  { id: 'spotlight_noir_mood', label: 'Đèn Chiếu Sân Khấu Tối Giản', cat: 'glow', badge: 'NoirSpot', cssFilter: 'contrast(1.26) saturate(0.86)', tintOverlay: 'radial-gradient(circle at 50% 45%, transparent 28%, rgba(0,0,0,0.78) 84%)', runtimeFamily: 'spotlight_stage' },
  { id: 'blizzard_snow_mist', label: 'Mưa Tuyết Bão Trắng Lạnh', cat: 'glow', badge: 'Blizzard', cssFilter: 'brightness(1.08) saturate(0.76) contrast(1.08)', runtimeFamily: 'snowfall' },
  { id: 'spring_sakura_breeze', label: 'Gió Xuân Cánh Đào Bay', cat: 'glow', badge: 'Spring', cssFilter: 'brightness(1.06) saturate(1.22)', runtimeFamily: 'sakura_petals' },
  { id: 'firefly_night_glow', label: 'Đom Đóm Đêm Vàng Mờ Ảo', cat: 'glow', badge: 'Firefly', cssFilter: 'brightness(0.96) contrast(1.12) saturate(1.2)', runtimeFamily: 'ember_bokeh' },
  { id: 'thunder_cloud_pulse', label: 'Ánh Chớp Mây Giông Thực Tế', cat: 'glow', badge: 'Thunder', cssFilter: 'contrast(1.24) saturate(0.88)', runtimeFamily: 'lightning_storm' },
  { id: 'champagne_confetti', label: 'Pháo Giấy Ánh Kim Tiệc Tùng', cat: 'glow', badge: 'Gala', cssFilter: 'brightness(1.08) saturate(1.26)', runtimeFamily: 'confetti_party' },
  { id: 'prism_sunset_leak', label: 'Lăng Kính Hoàng Hôn Cầu Vồng', cat: 'glow', badge: 'SunPrism', cssFilter: 'saturate(1.3) brightness(1.06)', tintOverlay: 'linear-gradient(125deg, rgba(251,146,60,0.26), rgba(244,114,182,0.22), rgba(56,189,248,0.18))', runtimeFamily: 'prism_rainbow' },
  { id: 'deep_ocean_caustics', label: 'Ánh Sáng Đáy Biển Sâu', cat: 'blur', badge: 'DeepSea', cssFilter: 'hue-rotate(10deg) saturate(1.2) brightness(0.92)', runtimeFamily: 'underwater' },
  { id: 'cyber_cyan_rim', label: 'Viền Sáng Cyan Tương Lai', cat: 'glow', badge: 'CyanGlow', cssFilter: 'contrast(1.18) saturate(1.3)', runtimeFamily: 'neon_aura' },
  { id: 'amber_lantern_night', label: 'Đèn Lồng Đêm Ấm Áp', cat: 'glow', badge: 'Lantern', cssFilter: 'sepia(0.24) saturate(1.28) brightness(0.96)', runtimeFamily: 'ember_bokeh' },
  { id: 'morning_dew_clarity', label: 'Sáng Trong Sương Mai HD', cat: 'blur', badge: 'DewHD', cssFilter: 'brightness(1.08) contrast(1.12) saturate(1.1)', runtimeFamily: 'lens_flare_orb' },
  { id: 'horizon_film_halation', label: 'Vầng Sáng Phim Chân Trời', cat: 'retro', badge: 'Horizon', cssFilter: 'contrast(1.14) saturate(1.12) sepia(0.1)', runtimeFamily: 'halation_film' },
  { id: 'midnight_indigo_bloom', label: 'Ánh Đêm Xanh Chàm Dịu', cat: 'glow', badge: 'Indigo', cssFilter: 'brightness(0.92) contrast(1.16) saturate(1.15)', tintOverlay: 'radial-gradient(circle, transparent 42%, rgba(49,46,129,0.44) 100%)', runtimeFamily: 'frost_vignette' },
  { id: 'soft_pastel_dream', label: 'Kẹo Ngọt Pastel Nhẹ Nhàng', cat: 'blur', badge: 'Sweet', cssFilter: 'brightness(1.12) contrast(0.92) saturate(1.06)', runtimeFamily: 'dreamy_glow' },
  { id: 'cinematic_drizzle', label: 'Mưa Nhẹ Điện Ảnh Đêm', cat: 'glow', badge: 'Drizzle', cssFilter: 'contrast(1.16) saturate(0.84) brightness(0.92)', runtimeFamily: 'rain_streak' },
  { id: 'ultra_sharp_punch', label: 'Tương Phản Sắc Nét Hành Động', cat: 'camera', badge: 'ActionHD', cssFilter: 'contrast(1.28) saturate(1.22)', runtimeFamily: 'none' },
  { id: 'warm_gold_bounce', label: 'Hắt Sáng Vàng Chân Dung', cat: 'glow', badge: 'Bounce', cssFilter: 'brightness(1.08) sepia(0.14) saturate(1.16)', runtimeFamily: 'golden_rays' },
  { id: 'cool_steel_lens', label: 'Ánh Thép Xanh Lạnh Điện Ảnh', cat: 'glow', badge: 'Steel', cssFilter: 'saturate(0.82) contrast(1.2) hue-rotate(12deg)', runtimeFamily: 'anamorphic_flare' },
  { id: 'analog_warm_dust', label: 'Phim Nhựa Hơi Bụi Ấm', cat: 'retro', badge: 'Analog', cssFilter: 'sepia(0.24) contrast(1.06) brightness(0.98)', runtimeFamily: 'super8_grain' },
  { id: 'night_club_strobe', label: 'Ánh Đèn Sàn Nhảy Sôi Động', cat: 'glitch', badge: 'EDM', cssFilter: 'contrast(1.24) saturate(1.4)', runtimeFamily: 'strobe_party' },
  { id: 'polar_frost_aura', label: 'Ánh Băng Giá Mùa Đông', cat: 'glow', badge: 'Polar', cssFilter: 'brightness(1.08) saturate(0.86) contrast(1.08)', runtimeFamily: 'frost_vignette' },
  { id: 'kinetic_shake_pro', label: 'Chấn Động Nhịp Mạnh Pro', cat: 'camera', badge: 'Kinetic', transform: 'scale(1.15)', runtimeFamily: 'bass_impact' },
  { id: 'steady_drift_pan', label: 'Chuyển Động Lia Mượt Gimbal', cat: 'camera', badge: 'Gimbal', transform: 'scale(1.12)', runtimeFamily: 'ken_burns' },
  { id: 'telephoto_compress', label: 'Tiêu Cự Xa Telephoto 85mm', cat: 'camera', badge: '85mm', transform: 'scale(1.18)', cssFilter: 'contrast(1.08)', runtimeFamily: 'zoom_pulse' },
];

export const FEATURED_VISUAL_EFFECT_IDS: readonly string[] = [
  'gpu_light_leak',
  'gpu_light_leak_warm',
  'gpu_halation_35mm',
  'gpu_anamorphic_streak',
  'gpu_soft_bloom_aura',
  'gpu_bloom',
  'gpu_prism_split',
  'gpu_zoom_blur',
  'gpu_zoom_trail',
  'gpu_motion_blur',
  'gpu_vortex_spin_blur',
  'gpu_rgb',
  'gpu_glitch',
  'gpu_vhs_tracking',
  'gpu_phosphor_crt',
  'gpu_film_burn_edge',
  'gpu_dust_scratches',
  'gpu_golden_dust',
  'gpu_god_rays',
  'gpu_rain_glass',
  'zoom_pulse',
  'dolly_zoom',
  'ken_burns',
  'shake',
  'handheld_micro',
  'earthquake_hit',
  'mist_diffuser',
  'cinema_bars',
];

const FEATURED_VISUAL_EFFECT_ORDER = new Map<string, number>(
  FEATURED_VISUAL_EFFECT_IDS.map((id, idx) => [id, idx])
);

export const VISUAL_EFFECT_CATALOG: VisualEffectCatalogEntry[] = RAW_EFFECTS.map((fx, idx) => ({
  ...fx,
  uid: fx.id === 'none' ? 'fx-none' : `fx-${idx}-${fx.id.replace(/_/g, '-')}`,
  ...(FEATURED_VISUAL_EFFECT_ORDER.has(fx.id) ? { featured: true } : {}),
})).sort((a, b) => {
  if (a.id === 'none') return -1;
  if (b.id === 'none') return 1;
  const orderA = FEATURED_VISUAL_EFFECT_ORDER.get(a.id);
  const orderB = FEATURED_VISUAL_EFFECT_ORDER.get(b.id);
  if (orderA !== undefined && orderB !== undefined) return orderA - orderB;
  if (orderA !== undefined) return -1;
  if (orderB !== undefined) return 1;
  return 0;
});

export interface TransitionCatalogEntry {
  id: TransitionType | string;
  uid: string;
  label: string;
  cat: 'all' | 'basic' | 'camera' | 'mg' | 'glitch';
  dur: number;
  icon: string;
  /** Pure photographic Scene B preview transform/opacity/clipPath (zero ugly drawn boxes/SVG!) */
  sceneBMode: 'dissolve' | 'dip_black' | 'dip_white' | 'slide_l' | 'slide_r' | 'push_u' | 'push_d' | 'zoom_in' | 'pull_out' | 'spin' | 'whip' | 'wipe_v' | 'wipe_h' | 'wipe_diag' | 'iris' | 'glitch' | 'burn' | 'flare';
  runtimeFamily: string;
  glShaderName?: string;
  glPreview?: number;
  tags?: string[];
  /** Curated top-tier cinematic presets surfaced first in "⭐ Tinh túy" & "Tất cả" */
  featured?: boolean;
}

const RAW_TRANSITIONS: Array<Omit<TransitionCatalogEntry, 'uid'>> = [
  { id: 'none', label: 'Cắt Thẳng (Không chuyển tiếp)', cat: 'all', dur: 0.4, icon: '⊘', sceneBMode: 'dissolve', runtimeFamily: 'none' },

  // 1. Basic & Smooth Dissolves (24 items)
  { id: 'cross_dissolve', label: 'Hòa Tan Mượt (Cross Dissolve)', cat: 'basic', dur: 0.7, icon: '⋈', sceneBMode: 'dissolve', runtimeFamily: 'cross_dissolve' },
  { id: 'soft_fade', label: 'Mờ Tan Nhẹ Nhàng (Soft Fade)', cat: 'basic', dur: 0.9, icon: '⋈', sceneBMode: 'dissolve', runtimeFamily: 'cross_dissolve' },
  { id: 'film_dissolve', label: 'Hòa Tan Kiểu Phim (Film Mix)', cat: 'basic', dur: 0.8, icon: '⋈', sceneBMode: 'burn', runtimeFamily: 'cross_dissolve' },
  { id: 'black_fade', label: 'Chuyển Đen Điện Ảnh (Dip Black)', cat: 'basic', dur: 0.8, icon: '◐', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },
  { id: 'black_cut_slow', label: 'Tối Dần Rồi Mở Cảnh (Slow Dip)', cat: 'basic', dur: 1.2, icon: '◐', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },
  { id: 'white_flash', label: 'Chuyển Trắng (Dip White)', cat: 'basic', dur: 0.5, icon: '◑', sceneBMode: 'dip_white', runtimeFamily: 'white_flash' },
  { id: 'flash_cut', label: 'Chớp Sáng Cắt Nhanh (Flash Cut)', cat: 'basic', dur: 0.35, icon: '⚡', sceneBMode: 'dip_white', runtimeFamily: 'flash_cut' },
  { id: 'mix_blur', label: 'Hòa Tan Làm Mờ (Blur Mix)', cat: 'basic', dur: 0.6, icon: '◈', sceneBMode: 'dissolve', runtimeFamily: 'mix_blur' },
  { id: 'dream_dissolve', label: 'Hòa Tan Hồi Tưởng (Dream)', cat: 'basic', dur: 1.0, icon: '✦', sceneBMode: 'dissolve', runtimeFamily: 'bokeh_fade' },
  { id: 'bokeh_fade', label: 'Chuyển Cảnh Bokeh Ánh Sáng', cat: 'basic', dur: 0.7, icon: '✦', sceneBMode: 'flare', runtimeFamily: 'bokeh_fade' },
  { id: 'luma_fade', label: 'Chuyển Sáng Dần (Luma Fade)', cat: 'basic', dur: 0.75, icon: '◐', sceneBMode: 'dissolve', runtimeFamily: 'cross_dissolve' },
  { id: 'vignette_dip', label: 'Đóng Khung Đen Tối Viền', cat: 'basic', dur: 0.8, icon: '◉', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },
  { id: 'smooth_overlap', label: 'Chồng Mờ Đều Đặn (Additive)', cat: 'basic', dur: 0.65, icon: '⋈', sceneBMode: 'dissolve', runtimeFamily: 'cross_dissolve' },
  { id: 'fade_warm_glow', label: 'Hòa Tan Vàng Ấm Áp', cat: 'basic', dur: 0.8, icon: '✧', sceneBMode: 'burn', runtimeFamily: 'light_leak' },
  { id: 'fade_cool_mist', label: 'Hòa Tan Sương Xanh Lạnh', cat: 'basic', dur: 0.8, icon: '✧', sceneBMode: 'flare', runtimeFamily: 'flare_wipe' },
  { id: 'pulse_blink', label: 'Chớp Mắt Đổi Cảnh (Blink)', cat: 'basic', dur: 0.5, icon: '◑', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },
  { id: 'soft_defocus_cut', label: 'Out Nét Nhẹ Rồi Lấy Nét', cat: 'basic', dur: 0.65, icon: '◈', sceneBMode: 'dissolve', runtimeFamily: 'mix_blur' },
  { id: 'exposure_pop', label: 'Tăng Sáng Đột Ngột (Overexpose)', cat: 'basic', dur: 0.45, icon: '⚡', sceneBMode: 'dip_white', runtimeFamily: 'white_flash' },
  { id: 'gentle_cross', label: 'Chuyển Êm Cho Vlog / Podcast', cat: 'basic', dur: 0.55, icon: '⋈', sceneBMode: 'dissolve', runtimeFamily: 'cross_dissolve' },
  { id: 'dramatic_fade', label: 'Ngắt Hồi Hộp Chuyển Đen', cat: 'basic', dur: 1.0, icon: '◐', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },

  // 2. Camera, Zoom, Spin & Whip (28 items)
  { id: 'zoom_in', label: 'Phóng Gần Vào Cảnh Sau (Zoom In)', cat: 'camera', dur: 0.5, icon: '⊕', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_in' },
  { id: 'zoom_in_fast', label: 'Phóng Gần Cực Nhanh (Snap Zoom)', cat: 'camera', dur: 0.35, icon: '⊕', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_blur' },
  { id: 'pull_out', label: 'Thu Xa Ra Cảnh Sau (Pull Out)', cat: 'camera', dur: 0.5, icon: '⊖', sceneBMode: 'pull_out', runtimeFamily: 'pull_out' },
  { id: 'pull_out_fast', label: 'Thu Lùi Nhanh Cắt Nhịp', cat: 'camera', dur: 0.35, icon: '⊖', sceneBMode: 'pull_out', runtimeFamily: 'pull_out' },
  { id: 'zoom_blur', label: 'Zoom Mờ Tốc Độ (Hyper Zoom)', cat: 'camera', dur: 0.45, icon: '◎', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_blur' },
  { id: 'dolly_push', label: 'Đẩy Ống Kính Điện Ảnh (Dolly)', cat: 'camera', dur: 0.65, icon: '⊕', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_in' },
  { id: 'whip_pan', label: 'Lia Ngang Tốc Độ (Whip Left)', cat: 'camera', dur: 0.4, icon: '⇄', sceneBMode: 'whip', runtimeFamily: 'whip_pan' },
  { id: 'whip_pan_right', label: 'Lia Sang Phải (Whip Right)', cat: 'camera', dur: 0.4, icon: '⇄', sceneBMode: 'slide_r', runtimeFamily: 'slide_right' },
  { id: 'whip_pan_up', label: 'Lia Dọc Lên Trên (Whip Up)', cat: 'camera', dur: 0.4, icon: '⇅', sceneBMode: 'push_u', runtimeFamily: 'whip_pan_up' },
  { id: 'whip_pan_down', label: 'Lia Dọc Xuống Dưới (Whip Down)', cat: 'camera', dur: 0.4, icon: '⇅', sceneBMode: 'push_d', runtimeFamily: 'push_down' },
  { id: 'spin', label: 'Xoay Vòng 360° Thuận', cat: 'camera', dur: 0.65, icon: '↻', sceneBMode: 'spin', runtimeFamily: 'spin' },
  { id: 'spin_ccw', label: 'Xoay Vòng Ngược Chiều', cat: 'camera', dur: 0.65, icon: '⟲', sceneBMode: 'spin', runtimeFamily: 'spin' },
  { id: 'radial_blur', label: 'Xoáy Mờ Tốc Độ Tâm', cat: 'camera', dur: 0.5, icon: '✺', sceneBMode: 'spin', runtimeFamily: 'radial_blur' },
  { id: 'roll_shutter', label: 'Cuộn Ống Kính Nghiêng', cat: 'camera', dur: 0.6, icon: '⟲', sceneBMode: 'spin', runtimeFamily: 'roll_shutter' },
  { id: 'heartbeat_zoom', label: 'Nhịp Đập Beat Zoom 2 Nhịp', cat: 'camera', dur: 0.55, icon: '❖', sceneBMode: 'zoom_in', runtimeFamily: 'heartbeat_zoom' },
  { id: 'cube_3d', label: 'Xoay Khối Lập Phương 3D', cat: 'camera', dur: 0.7, icon: '⬡', sceneBMode: 'spin', runtimeFamily: 'cube_3d' },
  { id: 'tilt_swing_in', label: 'Lắc Góc Nghiêng Đổi Cảnh', cat: 'camera', dur: 0.55, icon: '↻', sceneBMode: 'spin', runtimeFamily: 'roll_shutter' },
  { id: 'warp_punch', label: 'Đấm Mạnh Trung Tâm (Punch)', cat: 'camera', dur: 0.4, icon: '⊕', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_blur' },
  { id: 'elastic_zoom', label: 'Phóng Đàn Hồi Mềm Mại', cat: 'camera', dur: 0.6, icon: '⊕', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_in' },
  { id: 'orbit_turn', label: 'Quay Quỹ Đạo Camera 90°', cat: 'camera', dur: 0.65, icon: '↻', sceneBMode: 'spin', runtimeFamily: 'cube_3d' },
  { id: 'handheld_cut', label: 'Rung Chuyển Tự Nhiên Vlog', cat: 'camera', dur: 0.45, icon: '⇄', sceneBMode: 'whip', runtimeFamily: 'whip_pan' },
  { id: 'fly_through', label: 'Bay Xuyên Qua Khung Hình', cat: 'camera', dur: 0.55, icon: '◎', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_blur' },
  { id: 'drop_bounce_in', label: 'Rơi Nảy Vào Khung Hình', cat: 'camera', dur: 0.55, icon: '⇅', sceneBMode: 'push_d', runtimeFamily: 'push_down' },
  { id: 'swish_zoom_out', label: 'Lùi Xa Kèm Mờ Tốc Độ', cat: 'camera', dur: 0.5, icon: '⊖', sceneBMode: 'pull_out', runtimeFamily: 'pull_out' },

  // 3. Motion Graphics Slides, Pushes & Wipes (36 items)
  { id: 'slide_left', label: 'Trượt Sang Trái (Slide Left)', cat: 'mg', dur: 0.55, icon: '◧', sceneBMode: 'slide_l', runtimeFamily: 'slide_left' },
  { id: 'slide_right', label: 'Trượt Sang Phải (Slide Right)', cat: 'mg', dur: 0.55, icon: '◨', sceneBMode: 'slide_r', runtimeFamily: 'slide_right' },
  { id: 'push_up', label: 'Đẩy Lên Trên (Push Up)', cat: 'mg', dur: 0.5, icon: '⬒', sceneBMode: 'push_u', runtimeFamily: 'push_up' },
  { id: 'push_down', label: 'Đẩy Xuống Dưới (Push Down)', cat: 'mg', dur: 0.5, icon: '⬓', sceneBMode: 'push_d', runtimeFamily: 'push_down' },
  { id: 'cover_left', label: 'Trượt Đè Từ Phải Sang', cat: 'mg', dur: 0.55, icon: '◧', sceneBMode: 'slide_l', runtimeFamily: 'slide_left' },
  { id: 'cover_right', label: 'Trượt Đè Từ Trái Sang', cat: 'mg', dur: 0.55, icon: '◨', sceneBMode: 'slide_r', runtimeFamily: 'slide_right' },
  { id: 'cover_up', label: 'Kéo Lên Che Cảnh Cũ', cat: 'mg', dur: 0.55, icon: '⬒', sceneBMode: 'push_u', runtimeFamily: 'push_up' },
  { id: 'cover_down', label: 'Kéo Xuống Che Cảnh Cũ', cat: 'mg', dur: 0.55, icon: '⬓', sceneBMode: 'push_d', runtimeFamily: 'push_down' },
  { id: 'wipe_split', label: 'Mở Tách Đôi Từ Giữa (Split V)', cat: 'mg', dur: 0.6, icon: '◫', sceneBMode: 'wipe_v', runtimeFamily: 'wipe_split' },
  { id: 'split_horizontal', label: 'Mở Tách Đôi Ngang (Split H)', cat: 'mg', dur: 0.6, icon: '⊟', sceneBMode: 'wipe_h', runtimeFamily: 'split_horizontal' },
  { id: 'curtain_open', label: 'Mở Rèm Hai Bên (Curtain)', cat: 'mg', dur: 0.65, icon: '▥', sceneBMode: 'wipe_v', runtimeFamily: 'curtain_open' },
  { id: 'diagonal_wipe', label: 'Quét Chéo Góc 45°', cat: 'mg', dur: 0.55, icon: '◩', sceneBMode: 'wipe_diag', runtimeFamily: 'diagonal_wipe' },
  { id: 'diagonal_slide', label: 'Trượt Chéo Góc Phải', cat: 'mg', dur: 0.55, icon: '◩', sceneBMode: 'wipe_diag', runtimeFamily: 'diagonal_wipe' },
  { id: 'diamond_wipe', label: 'Mở Hình Thoi Trung Tâm', cat: 'mg', dur: 0.6, icon: '◆', sceneBMode: 'iris', runtimeFamily: 'diamond_wipe' },
  { id: 'iris_circle', label: 'Vòng Tròn Mở Rộng (Iris)', cat: 'mg', dur: 0.6, icon: '◉', sceneBMode: 'iris', runtimeFamily: 'iris_circle' },
  { id: 'clock_sweep', label: 'Quét Kim Đồng Hồ 360°', cat: 'mg', dur: 0.7, icon: '◷', sceneBMode: 'wipe_diag', runtimeFamily: 'clock_sweep' },
  { id: 'blinds_venetian', label: 'Cửa Chớp Ngang Mượt', cat: 'mg', dur: 0.6, icon: '☰', sceneBMode: 'wipe_h', runtimeFamily: 'blinds_venetian' },
  { id: 'page_curl', label: 'Lật Trang Sách Góc Phải', cat: 'mg', dur: 0.7, icon: '◪', sceneBMode: 'wipe_diag', runtimeFamily: 'page_curl' },
  { id: 'barndoor_close', label: 'Đóng Cửa Đẩy Khung', cat: 'mg', dur: 0.6, icon: '◫', sceneBMode: 'wipe_v', runtimeFamily: 'curtain_open' },
  { id: 'cinema_reveal', label: 'Mở Màn Hình Rộng Điện Ảnh', cat: 'mg', dur: 0.7, icon: '⊟', sceneBMode: 'wipe_h', runtimeFamily: 'split_horizontal' },
  { id: 'carousel_left', label: 'Băng Chuyền Trượt Trái', cat: 'mg', dur: 0.6, icon: '◧', sceneBMode: 'slide_l', runtimeFamily: 'slide_left' },
  { id: 'carousel_right', label: 'Băng Chuyền Trượt Phải', cat: 'mg', dur: 0.6, icon: '◨', sceneBMode: 'slide_r', runtimeFamily: 'slide_right' },
  { id: 'card_flip_h', label: 'Lật Thẻ Ngang Đổi Cảnh', cat: 'mg', dur: 0.6, icon: '⬡', sceneBMode: 'spin', runtimeFamily: 'cube_3d' },
  { id: 'shutter_slice', label: 'Cắt Lá Chắn Tốc Độ', cat: 'mg', dur: 0.5, icon: '☰', sceneBMode: 'wipe_h', runtimeFamily: 'blinds_venetian' },
  { id: 'circle_close_open', label: 'Thu Tròn Rồi Bung Rộng', cat: 'mg', dur: 0.7, icon: '◉', sceneBMode: 'iris', runtimeFamily: 'iris_circle' },
  { id: 'smooth_wipe_left', label: 'Quét Mềm Từ Phải Qua Trái', cat: 'mg', dur: 0.6, icon: '◧', sceneBMode: 'wipe_v', runtimeFamily: 'slide_left' },

  // 4. Glitch, Light Leaks, Film Burn & VFX (28 items)
  { id: 'glitch_transition', label: 'Nhiễu Sóng Kỹ Thuật Số (Glitch)', cat: 'glitch', dur: 0.45, icon: '▤', sceneBMode: 'glitch', runtimeFamily: 'glitch_transition' },
  { id: 'rgb_split', label: 'Tách Kênh RGB Chuyển Cảnh', cat: 'glitch', dur: 0.45, icon: '◈', sceneBMode: 'glitch', runtimeFamily: 'rgb_split' },
  { id: 'crt_static', label: 'Tivi Nhiễu Sóng Cổ CRT', cat: 'glitch', dur: 0.5, icon: '▦', sceneBMode: 'glitch', runtimeFamily: 'crt_static' },
  { id: 'cyber_skew_glitch', label: 'Giật Lệch Khung Cyberpunk', cat: 'glitch', dur: 0.4, icon: '▤', sceneBMode: 'glitch', runtimeFamily: 'glitch_transition' },
  { id: 'data_corrupt_cut', label: 'Nhiễu Dữ Liệu Ngắn (Tech)', cat: 'glitch', dur: 0.35, icon: '▤', sceneBMode: 'glitch', runtimeFamily: 'rgb_split' },
  { id: 'film_burn', label: 'Cháy Sáng Cuộn Phim 35mm', cat: 'glitch', dur: 0.65, icon: '✧', sceneBMode: 'burn', runtimeFamily: 'film_burn' },
  { id: 'film_burn_hot', label: 'Cháy Phim Đỏ Cam Cực Mạnh', cat: 'glitch', dur: 0.55, icon: '✧', sceneBMode: 'burn', runtimeFamily: 'film_burn' },
  { id: 'light_leak', label: 'Lóe Sáng Nắng Lăng Kính', cat: 'glitch', dur: 0.6, icon: '✦', sceneBMode: 'burn', runtimeFamily: 'light_leak' },
  { id: 'sunset_leak_cut', label: 'Lóe Nắng Hoàng Hôn Mềm', cat: 'glitch', dur: 0.7, icon: '✦', sceneBMode: 'burn', runtimeFamily: 'light_leak' },
  { id: 'flare_wipe', label: 'Quét Tia Sáng Anamorphic', cat: 'glitch', dur: 0.55, icon: '━', sceneBMode: 'flare', runtimeFamily: 'flare_wipe' },
  { id: 'blue_flare_sweep', label: 'Quét Sáng Xanh Sci-Fi', cat: 'glitch', dur: 0.5, icon: '━', sceneBMode: 'flare', runtimeFamily: 'flare_wipe' },
  { id: 'shatter_glass', label: 'Vỡ Kính Chuyển Cảnh', cat: 'glitch', dur: 0.6, icon: '❖', sceneBMode: 'glitch', runtimeFamily: 'shatter_glass' },
  { id: 'camera_flash_cut', label: 'Chớp Đèn Flash Máy Ảnh', cat: 'glitch', dur: 0.35, icon: '⚡', sceneBMode: 'dip_white', runtimeFamily: 'flash_cut' },
  { id: 'strobe_cut_3x', label: 'Nháy Chớp Đèn Nhạc EDM', cat: 'glitch', dur: 0.45, icon: '⚡', sceneBMode: 'dip_white', runtimeFamily: 'flash_cut' },
  { id: 'prism_flash', label: 'Lóe Sáng Cầu Vồng Chuyển Cảnh', cat: 'glitch', dur: 0.55, icon: '✦', sceneBMode: 'flare', runtimeFamily: 'flare_wipe' },
  { id: 'vhs_rewind_cut', label: 'Tua Băng VHS Đổi Cảnh', cat: 'glitch', dur: 0.5, icon: '▦', sceneBMode: 'glitch', runtimeFamily: 'crt_static' },
  { id: 'invert_flash_cut', label: 'Đảo Màu Âm Bản Chuyển Nhanh', cat: 'glitch', dur: 0.35, icon: '◈', sceneBMode: 'glitch', runtimeFamily: 'rgb_split' },
  { id: 'ink_bleed_fade', label: 'Loang Mực Tối Điện Ảnh', cat: 'glitch', dur: 0.75, icon: '◐', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },
  { id: 'electric_zap_cut', label: 'Tia Sét Chớp Đổi Cảnh', cat: 'glitch', dur: 0.4, icon: '⚡', sceneBMode: 'flare', runtimeFamily: 'flare_wipe' },
  { id: 'golden_spark_cut', label: 'Bụi Vàng Tỏa Sáng Chuyển Cảnh', cat: 'glitch', dur: 0.7, icon: '✦', sceneBMode: 'burn', runtimeFamily: 'bokeh_fade' },
  { id: 'crossfade_glow', label: 'Hòa Tan Ánh Sáng Dịu (Glow Mix)', cat: 'basic', dur: 0.75, icon: '✧', sceneBMode: 'dissolve', runtimeFamily: 'bokeh_fade' },
  { id: 'cinema_fade_out', label: 'Đóng Màn Chuyển Đen Chậm', cat: 'basic', dur: 1.1, icon: '◐', sceneBMode: 'dip_black', runtimeFamily: 'black_fade' },
  { id: 'snap_flash_white', label: 'Nháy Trắng Siêu Tốc', cat: 'basic', dur: 0.3, icon: '⚡', sceneBMode: 'dip_white', runtimeFamily: 'flash_cut' },
  { id: 'mirror_zoom_in', label: 'Phóng Gần Có Chiều Sâu 3D', cat: 'camera', dur: 0.5, icon: '⊕', sceneBMode: 'zoom_in', runtimeFamily: 'zoom_in' },
  { id: 'tilt_zoom_out', label: 'Thu Lùi Kèm Nghiêng Góc', cat: 'camera', dur: 0.55, icon: '⊖', sceneBMode: 'pull_out', runtimeFamily: 'pull_out' },
  { id: 'vortex_spin_in', label: 'Xoáy Tròn Hút Tâm Nhanh', cat: 'camera', dur: 0.5, icon: '✺', sceneBMode: 'spin', runtimeFamily: 'radial_blur' },
  { id: 'whip_snap_left', label: 'Vung Nhanh Sang Trái', cat: 'camera', dur: 0.35, icon: '⇄', sceneBMode: 'whip', runtimeFamily: 'whip_pan' },
  { id: 'slide_push_left', label: 'Đẩy Trượt Khung Trái (Push L)', cat: 'mg', dur: 0.5, icon: '◧', sceneBMode: 'slide_l', runtimeFamily: 'slide_left' },
  { id: 'slide_push_right', label: 'Đẩy Trượt Khung Phải (Push R)', cat: 'mg', dur: 0.5, icon: '◨', sceneBMode: 'slide_r', runtimeFamily: 'slide_right' },
  { id: 'wipe_diagonal_rev', label: 'Quét Chéo Góc Ngược Lại', cat: 'mg', dur: 0.55, icon: '◩', sceneBMode: 'wipe_diag', runtimeFamily: 'diagonal_wipe' },
  { id: 'iris_oval_expand', label: 'Mở Khung Tròn Điện Ảnh', cat: 'mg', dur: 0.6, icon: '◉', sceneBMode: 'iris', runtimeFamily: 'iris_circle' },
  { id: 'blinds_vertical', label: 'Rèm Sọc Dọc Mềm Mại', cat: 'mg', dur: 0.6, icon: '▥', sceneBMode: 'wipe_v', runtimeFamily: 'curtain_open' },
  { id: 'neon_rgb_burn', label: 'Cháy Sáng Kênh Màu RGB', cat: 'glitch', dur: 0.45, icon: '◈', sceneBMode: 'glitch', runtimeFamily: 'rgb_split' },
  { id: 'horizon_flare_cut', label: 'Lóe Tia Sáng Chân Trời', cat: 'glitch', dur: 0.55, icon: '━', sceneBMode: 'flare', runtimeFamily: 'flare_wipe' },
  { id: 'halftone_flash_cut', label: 'Nháy Chớp Đèn Sân Khấu', cat: 'glitch', dur: 0.4, icon: '⚡', sceneBMode: 'dip_white', runtimeFamily: 'flash_cut' },
];

const STUDIO_TRANSITIONS: TransitionCatalogEntry[] = RAW_TRANSITIONS.map((tr, idx) => {
  const customShader = resolveCustomGlTransitionKey(tr.id);
  return {
    ...tr,
    uid: tr.id === 'none' ? 'tr-none' : `tr-${idx}-${tr.id.replace(/_/g, '-')}`,
    ...(customShader ? { glShaderName: customShader, glPreview: 0.48 } : {}),
  };
});

const CUSTOM_SHADER_TRANSITIONS: TransitionCatalogEntry[] = CUSTOM_GL_TRANSITION_CATALOG.map((g, idx) => {
  const sceneBMode: TransitionCatalogEntry['sceneBMode'] =
    g.cat === 'glitch'
      ? 'glitch'
      : g.cat === 'camera'
      ? 'zoom_in'
      : g.cat === 'basic'
      ? 'dissolve'
      : 'wipe_diag';
  const runtimeFamily =
    g.cat === 'glitch'
      ? 'glitch_transition'
      : g.cat === 'camera'
      ? 'zoom_in'
      : g.cat === 'basic'
      ? 'cross_dissolve'
      : 'diagonal_wipe';
  return {
    id: g.id,
    uid: `tr-custom-${idx}-${g.shaderName.replace(/_/g, '-')}`,
    label: g.label,
    cat: g.cat,
    dur: g.dur,
    icon: g.icon,
    sceneBMode,
    runtimeFamily,
    glShaderName: g.shaderName,
    glPreview: g.preview,
    tags: ['gpu', 'shader', 'studio'],
  };
});

const GL_SHADER_TRANSITIONS: TransitionCatalogEntry[] = GL_TRANSITION_MANIFEST.map((g, idx) => {
  const sceneBMode: TransitionCatalogEntry['sceneBMode'] =
    g.cat === 'glitch'
      ? 'glitch'
      : g.cat === 'camera'
      ? 'zoom_in'
      : g.cat === 'basic'
      ? 'dissolve'
      : 'wipe_diag';
  const runtimeFamily =
    g.cat === 'glitch'
      ? 'glitch_transition'
      : g.cat === 'camera'
      ? 'zoom_in'
      : g.cat === 'basic'
      ? 'cross_dissolve'
      : 'diagonal_wipe';
  return {
    id: `gl_${g.shaderName}`,
    uid: `tr-gl-${idx}-${g.shaderName.toLowerCase()}`,
    label: g.label,
    cat: g.cat,
    dur: 0.7,
    icon: g.icon,
    sceneBMode,
    runtimeFamily,
    glShaderName: g.shaderName,
    glPreview: g.preview,
    tags: g.tags,
  };
});

export const FEATURED_TRANSITION_IDS: readonly string[] = [
  'cross_dissolve',
  'black_fade',
  'white_flash',
  'flash_cut',
  'mix_blur',
  'bokeh_fade',
  'zoom_in_fast',
  'zoom_blur',
  'pull_out',
  'whip_pan',
  'whip_pan_right',
  'whip_pan_up',
  'spin',
  'radial_blur',
  'cube_3d',
  'gl_custom_anamorphic_streak',
  'gl_custom_prism_refraction',
  'gl_custom_swish_stretch',
  'gl_custom_film_gate_flash',
  'film_burn',
  'light_leak',
  'flare_wipe',
  'glitch_transition',
  'rgb_split',
  'camera_flash_cut',
  'slide_left',
  'push_up',
  'wipe_split',
  'iris_circle',
  'page_curl',
];

const FEATURED_TRANSITION_ORDER = new Map<string, number>(
  FEATURED_TRANSITION_IDS.map((id, idx) => [id, idx])
);

export const TRANSITION_CATALOG: TransitionCatalogEntry[] = [
  ...STUDIO_TRANSITIONS,
  ...CUSTOM_SHADER_TRANSITIONS,
  ...GL_SHADER_TRANSITIONS,
]
  .map((tr) =>
    FEATURED_TRANSITION_ORDER.has(tr.id)
      ? { ...tr, featured: true }
      : tr
  )
  .sort((a, b) => {
    if (a.id === 'none') return -1;
    if (b.id === 'none') return 1;
    const orderA = FEATURED_TRANSITION_ORDER.get(a.id);
    const orderB = FEATURED_TRANSITION_ORDER.get(b.id);
    if (orderA !== undefined && orderB !== undefined) return orderA - orderB;
    if (orderA !== undefined) return -1;
    if (orderB !== undefined) return 1;
    return 0;
  });

export interface FilterCatalogEntry {
  id: FilterPresetType | string;
  uid: string;
  label: string;
  cat: 'all' | 'cinema' | 'film' | 'life' | 'retro';
  swatch: string;
  cssFilter: string;
  lutUrl?: string;
}

export const FILTER_CATALOG: FilterCatalogEntry[] = [
  { id: 'none', uid: 'lut-none', label: 'Màu gốc (Original)', cat: 'all', swatch: 'linear-gradient(135deg,#334155,#64748B)', cssFilter: 'none' },

  // Cinema LUT (3D Print + Hollywood)
  { id: 'teal_orange', uid: 'lut-teal-orange', label: 'Teal & Orange Blockbuster', cat: 'cinema', swatch: 'linear-gradient(135deg,#0D9488,#EA580C)', cssFilter: 'contrast(1.16) saturate(1.22) sepia(0.14) hue-rotate(-8deg)' },
  { id: 'kodak_2383', uid: 'lut-kodak-2383', label: 'Kodak 2383 Print Film', cat: 'cinema', swatch: 'linear-gradient(135deg,#1E3A8A,#D97706)', cssFilter: 'contrast(1.22) saturate(1.08) sepia(0.12)', lutUrl: '/assets/luts/kodak_2383.cube' },
  { id: 'kodak_2393', uid: 'lut-kodak-2393', label: 'Kodak 2393 Theatrical', cat: 'cinema', swatch: 'linear-gradient(135deg,#0F172A,#B45309)', cssFilter: 'contrast(1.26) saturate(1.04) brightness(0.96)', lutUrl: '/assets/luts/kodak_2393.cube' },
  { id: 'fuji_3510', uid: 'lut-fuji-3510', label: 'Fuji 3510 Eterna Print', cat: 'cinema', swatch: 'linear-gradient(135deg,#064E3B,#D97706)', cssFilter: 'contrast(1.14) saturate(0.95) brightness(0.98)', lutUrl: '/assets/luts/fuji_3510.cube' },
  { id: 'fuji_3513', uid: 'lut-fuji-3513', label: 'Fuji 3513 Cinema Rich', cat: 'cinema', swatch: 'linear-gradient(135deg,#0F766E,#CA8A04)', cssFilter: 'contrast(1.18) saturate(1.05)', lutUrl: '/assets/luts/fuji_3513.cube' },
  { id: 'cinematic', uid: 'lut-cinematic', label: 'Hollywood Moody Teal', cat: 'cinema', swatch: 'linear-gradient(135deg,#0F766E,#1E293B)', cssFilter: 'contrast(1.2) saturate(1.06) brightness(0.95)' },
  { id: 'anamorphic_blue', uid: 'lut-anamorphic-blue', label: 'Anamorphic Lạnh Blue', cat: 'cinema', swatch: 'linear-gradient(135deg,#0F172A,#38BDF8)', cssFilter: 'contrast(1.18) saturate(1.08) hue-rotate(8deg) brightness(0.96)' },
  { id: 'imax_hdr', uid: 'lut-imax-hdr', label: 'IMAX Blockbuster HDR', cat: 'cinema', swatch: 'linear-gradient(135deg,#7C2D12,#F59E0B)', cssFilter: 'contrast(1.28) saturate(1.28) brightness(1.04)' },
  { id: 'cyberpunk', uid: 'lut-cyberpunk', label: 'Neon Cyber Night', cat: 'cinema', swatch: 'linear-gradient(135deg,#06B6D4,#D946EF)', cssFilter: 'contrast(1.24) saturate(1.45) brightness(0.98)' },
  { id: 'matrix_green', uid: 'lut-matrix-green', label: 'Emerald Sci-Fi Tone', cat: 'cinema', swatch: 'linear-gradient(135deg,#064E3B,#10B981)', cssFilter: 'contrast(1.22) saturate(1.12) sepia(0.15) hue-rotate(65deg)' },
  { id: 'bleach_bypass', uid: 'lut-bleach-bypass', label: 'Bleach Bypass Phim Chiến Tranh', cat: 'cinema', swatch: 'linear-gradient(135deg,#334155,#94A3B8)', cssFilter: 'contrast(1.38) saturate(0.62) brightness(0.96)' },
  { id: 'moonlit_thriller', uid: 'lut-moonlit-thriller', label: 'Moonlit Thriller Xanh Đêm', cat: 'cinema', swatch: 'linear-gradient(135deg,#0F172A,#1D4ED8)', cssFilter: 'contrast(1.22) saturate(0.85) brightness(0.9) hue-rotate(14deg)' },
  { id: 'blockbuster_amber', uid: 'lut-blockbuster-amber', label: 'Sa Mạc Vàng Nóng (Dune)', cat: 'cinema', swatch: 'linear-gradient(135deg,#92400E,#FBBF24)', cssFilter: 'sepia(0.32) contrast(1.22) saturate(1.18)' },
  { id: 'noir_slate', uid: 'lut-noir-slate', label: 'Tối Giản Slate Điện Ảnh', cat: 'cinema', swatch: 'linear-gradient(135deg,#1E293B,#64748B)', cssFilter: 'contrast(1.18) saturate(0.74) brightness(0.97)' },

  // Authentic Film Stock (56 MIT .cube 3D LUTs)
  { id: 'kodak_portra_400', uid: 'lut-portra-400', label: 'Kodak Portra 400', cat: 'film', swatch: 'linear-gradient(135deg,#F59E0B,#FDE68A)', cssFilter: 'brightness(1.05) contrast(1.04) saturate(0.92) sepia(0.12)', lutUrl: '/assets/luts/kodak_portra_400.cube' },
  { id: 'kodak_portra_160', uid: 'lut-portra-160', label: 'Kodak Portra 160 Pastel', cat: 'film', swatch: 'linear-gradient(135deg,#FDBA74,#FEF3C7)', cssFilter: 'brightness(1.06) contrast(1.0) saturate(0.88) sepia(0.1)', lutUrl: '/assets/luts/kodak_portra_160.cube' },
  { id: 'kodak_portra_800', uid: 'lut-portra-800', label: 'Kodak Portra 800 Gold', cat: 'film', swatch: 'linear-gradient(135deg,#EA580C,#FBBF24)', cssFilter: 'brightness(1.04) contrast(1.08) saturate(1.05) sepia(0.14)', lutUrl: '/assets/luts/kodak_portra_800.cube' },
  { id: 'kodak_portra_800_hc', uid: 'lut-portra-800-hc', label: 'Kodak Portra 800 Contrast', cat: 'film', swatch: 'linear-gradient(135deg,#C2410C,#F59E0B)', cssFilter: 'contrast(1.18) saturate(1.08) sepia(0.12)', lutUrl: '/assets/luts/kodak_portra_800_hc.cube' },
  { id: 'kodak_ektar_100', uid: 'lut-ektar-100', label: 'Kodak Ektar 100 Vivid', cat: 'film', swatch: 'linear-gradient(135deg,#DC2626,#F97316)', cssFilter: 'contrast(1.16) saturate(1.25)', lutUrl: '/assets/luts/kodak_ektar_100.cube' },
  { id: 'kodak_kodachrome_25', uid: 'lut-kodachrome-25', label: 'Kodak Kodachrome 25', cat: 'film', swatch: 'linear-gradient(135deg,#9A3412,#FCD34D)', cssFilter: 'contrast(1.2) saturate(1.12) sepia(0.14)', lutUrl: '/assets/luts/kodak_kodachrome_25.cube' },
  { id: 'kodak_kodachrome_64', uid: 'lut-kodachrome-64', label: 'Kodak Kodachrome 64', cat: 'film', swatch: 'linear-gradient(135deg,#B45309,#FBBF24)', cssFilter: 'contrast(1.18) saturate(1.08) sepia(0.16)', lutUrl: '/assets/luts/kodak_kodachrome_64.cube' },
  { id: 'kodak_kodachrome_200', uid: 'lut-kodachrome-200', label: 'Kodak Kodachrome 200', cat: 'film', swatch: 'linear-gradient(135deg,#7C2D12,#D97706)', cssFilter: 'contrast(1.22) saturate(1.14) sepia(0.18)', lutUrl: '/assets/luts/kodak_kodachrome_200.cube' },
  { id: 'kodak_ektachrome_vs', uid: 'lut-ektachrome-vs', label: 'Kodak Ektachrome 100VS', cat: 'film', swatch: 'linear-gradient(135deg,#1D4ED8,#F59E0B)', cssFilter: 'contrast(1.2) saturate(1.25)', lutUrl: '/assets/luts/kodak_ektachrome_vs.cube' },
  { id: 'kodak_elite_chrome_200', uid: 'lut-elite-200', label: 'Kodak Elite Chrome 200', cat: 'film', swatch: 'linear-gradient(135deg,#0284C7,#EAB308)', cssFilter: 'contrast(1.14) saturate(1.15)', lutUrl: '/assets/luts/kodak_elite_chrome_200.cube' },
  { id: 'kodak_elite_chrome_400', uid: 'lut-elite-400', label: 'Kodak Elite Chrome 400', cat: 'film', swatch: 'linear-gradient(135deg,#2563EB,#F97316)', cssFilter: 'contrast(1.18) saturate(1.2)', lutUrl: '/assets/luts/kodak_elite_chrome_400.cube' },
  { id: 'fuji_classic_chrome', uid: 'lut-classic-chrome', label: 'Fuji Classic Chrome', cat: 'film', swatch: 'linear-gradient(135deg,#334155,#0D9488)', cssFilter: 'contrast(1.12) saturate(0.76) brightness(1.02)', lutUrl: '/assets/luts/fuji_classic_chrome.cube' },
  { id: 'fuji_velvia', uid: 'lut-fuji-velvia', label: 'Fuji Velvia 50 Slide', cat: 'film', swatch: 'linear-gradient(135deg,#065F46,#10B981)', cssFilter: 'contrast(1.18) saturate(1.32)', lutUrl: '/assets/luts/fuji_velvia_x.cube' },
  { id: 'fuji_astia', uid: 'lut-fuji-astia', label: 'Fuji Astia Soft Skin', cat: 'film', swatch: 'linear-gradient(135deg,#FB7185,#FDE047)', cssFilter: 'brightness(1.05) contrast(1.04) saturate(0.95)', lutUrl: '/assets/luts/fuji_astia.cube' },
  { id: 'fuji_pro_neg', uid: 'lut-fuji-pro-neg', label: 'Fuji Pro Neg Hi', cat: 'film', swatch: 'linear-gradient(135deg,#475569,#94A3B8)', cssFilter: 'contrast(1.08) saturate(0.86) brightness(1.04)', lutUrl: '/assets/luts/fuji_pro_neg.cube' },
  { id: 'fuji_pro_neg_std', uid: 'lut-fuji-pro-neg-std', label: 'Fuji Pro Neg Std', cat: 'film', swatch: 'linear-gradient(135deg,#64748B,#CBD5E1)', cssFilter: 'contrast(1.02) saturate(0.82) brightness(1.06)', lutUrl: '/assets/luts/fuji_pro_neg_std.cube' },
  { id: 'fuji_400h', uid: 'lut-fuji-400h', label: 'Fujifilm Pro 400H Pastel', cat: 'film', swatch: 'linear-gradient(135deg,#10B981,#A7F3D0)', cssFilter: 'brightness(1.08) contrast(0.96) saturate(0.88)', lutUrl: '/assets/luts/fuji_400h.cube' },
  { id: 'fuji_160c', uid: 'lut-fuji-160c', label: 'Fujicolor Pro 160C', cat: 'film', swatch: 'linear-gradient(135deg,#14B8A6,#99F6E4)', cssFilter: 'brightness(1.05) contrast(1.04) saturate(0.9)', lutUrl: '/assets/luts/fuji_160c.cube' },
  { id: 'fuji_800z', uid: 'lut-fuji-800z', label: 'Fujicolor Pro 800Z', cat: 'film', swatch: 'linear-gradient(135deg,#0D9488,#FDE047)', cssFilter: 'contrast(1.08) saturate(0.95) brightness(1.03)', lutUrl: '/assets/luts/fuji_800z.cube' },
  { id: 'fuji_provia_100f', uid: 'lut-provia-100f', label: 'Fuji Provia 100F', cat: 'film', swatch: 'linear-gradient(135deg,#0284C7,#34D399)', cssFilter: 'contrast(1.12) saturate(1.1)', lutUrl: '/assets/luts/fuji_provia_100f.cube' },
  { id: 'fuji_provia_400x', uid: 'lut-provia-400x', label: 'Fuji Provia 400X', cat: 'film', swatch: 'linear-gradient(135deg,#0369A1,#6EE7B7)', cssFilter: 'contrast(1.14) saturate(1.12)', lutUrl: '/assets/luts/fuji_provia_400x.cube' },
  { id: 'fuji_sensia_100', uid: 'lut-sensia-100', label: 'Fuji Sensia 100 Natural', cat: 'film', swatch: 'linear-gradient(135deg,#2563EB,#F472B6)', cssFilter: 'contrast(1.08) saturate(1.06)', lutUrl: '/assets/luts/fuji_sensia_100.cube' },
  { id: 'fuji_fp_100c', uid: 'lut-fp-100c', label: 'Fuji FP-100C Instant', cat: 'film', swatch: 'linear-gradient(135deg,#059669,#FBBF24)', cssFilter: 'contrast(1.1) saturate(0.92) sepia(0.1)', lutUrl: '/assets/luts/fuji_fp_100c.cube' },
  { id: 'fuji_superia_200', uid: 'lut-superia-200', label: 'Fuji Superia 200', cat: 'film', swatch: 'linear-gradient(135deg,#16A34A,#FACC15)', cssFilter: 'contrast(1.1) saturate(1.05) sepia(0.1)', lutUrl: '/assets/luts/fuji_superia_200.cube' },
  { id: 'fuji_superia_reala', uid: 'lut-superia-reala', label: 'Fuji Superia Reala 100', cat: 'film', swatch: 'linear-gradient(135deg,#15803D,#86EFAC)', cssFilter: 'contrast(1.08) saturate(1.04)', lutUrl: '/assets/luts/fuji_superia_reala.cube' },
  { id: 'fuji_superia_800', uid: 'lut-superia-800', label: 'Fuji Superia X-TRA 800', cat: 'film', swatch: 'linear-gradient(135deg,#047857,#34D399)', cssFilter: 'contrast(1.14) saturate(1.08)', lutUrl: '/assets/luts/fuji_superia_800.cube' },
  { id: 'fuji_superia_1600', uid: 'lut-superia-1600', label: 'Fuji Superia 1600 Night', cat: 'film', swatch: 'linear-gradient(135deg,#065F46,#FBBF24)', cssFilter: 'contrast(1.18) saturate(1.02)', lutUrl: '/assets/luts/fuji_superia_1600.cube' },
  { id: 'agfa_vista_200', uid: 'lut-agfa-vista', label: 'Agfa Vista 200 Warm', cat: 'film', swatch: 'linear-gradient(135deg,#B91C1C,#F59E0B)', cssFilter: 'contrast(1.14) saturate(1.12) sepia(0.14)', lutUrl: '/assets/luts/agfa_vista_200.cube' },
  { id: 'agfa_ultra_100', uid: 'lut-agfa-ultra', label: 'Agfa Ultra Color 100', cat: 'film', swatch: 'linear-gradient(135deg,#E11D48,#FACC15)', cssFilter: 'contrast(1.18) saturate(1.3)', lutUrl: '/assets/luts/agfa_ultra_100.cube' },
  { id: 'agfa_precisa_100', uid: 'lut-agfa-precisa', label: 'Agfa Precisa Cool Slide', cat: 'film', swatch: 'linear-gradient(135deg,#1D4ED8,#38BDF8)', cssFilter: 'contrast(1.15) saturate(0.92)', lutUrl: '/assets/luts/agfa_precisa_100.cube' },

  // Life, Portrait, Food & Travel
  { id: 'vivid', uid: 'lut-vivid', label: 'Rực rỡ Sắc nét (Vivid)', cat: 'life', swatch: 'linear-gradient(135deg,#DC2626,#FACC15)', cssFilter: 'contrast(1.14) saturate(1.42) brightness(1.04)' },
  { id: 'vibrant', uid: 'lut-vibrant', label: 'Mạng Xã Hội Sáng Rõ', cat: 'life', swatch: 'linear-gradient(135deg,#BE185D,#38BDF8)', cssFilter: 'contrast(1.1) saturate(1.32) brightness(1.05)' },
  { id: 'golden_hour', uid: 'lut-golden-hour', label: 'Nắng chiều Hoàng hôn', cat: 'life', swatch: 'linear-gradient(135deg,#9A3412,#FDE047)', cssFilter: 'sepia(0.28) saturate(1.28) brightness(1.04) hue-rotate(-8deg)' },
  { id: 'cafe_latte', uid: 'lut-cafe-latte', label: 'Tone Hàn Quốc (Latte)', cat: 'life', swatch: 'linear-gradient(135deg,#78716C,#F5F5F4)', cssFilter: 'brightness(1.07) contrast(0.94) saturate(0.84) sepia(0.12)' },
  { id: 'tropical_vibe', uid: 'lut-tropical-vibe', label: 'Biển xanh Nhiệt đới', cat: 'life', swatch: 'linear-gradient(135deg,#0284C7,#2DD4BF)', cssFilter: 'saturate(1.3) brightness(1.05) contrast(1.06)' },
  { id: 'warm', uid: 'lut-warm', label: 'Ấm áp Tự nhiên (Warm)', cat: 'life', swatch: 'linear-gradient(135deg,#C2410C,#FBBF24)', cssFilter: 'sepia(0.22) saturate(1.18) brightness(1.03)' },
  { id: 'cool', uid: 'lut-cool', label: 'Mát lạnh Sáng trong', cat: 'life', swatch: 'linear-gradient(135deg,#1D4ED8,#38BDF8)', cssFilter: 'saturate(1.05) hue-rotate(8deg) brightness(1.03) contrast(1.05)' },
  { id: 'tokyo_pastel', uid: 'lut-tokyo-pastel', label: 'Sáng Mịn Nhật Bản', cat: 'life', swatch: 'linear-gradient(135deg,#BAE6FD,#FBCFE8)', cssFilter: 'brightness(1.1) contrast(0.92) saturate(0.92)' },
  { id: 'food_delicious', uid: 'lut-food-delicious', label: 'Ẩm Thực Nóng Hổi Ngon Mắt', cat: 'life', swatch: 'linear-gradient(135deg,#DC2626,#FB923C)', cssFilter: 'saturate(1.38) contrast(1.1) brightness(1.05) sepia(0.1)' },
  { id: 'forest_fresh', uid: 'lut-forest-fresh', label: 'Thiên Nhiên Xanh Mát', cat: 'life', swatch: 'linear-gradient(135deg,#047857,#A7F3D0)', cssFilter: 'saturate(1.24) contrast(1.08) brightness(1.02)' },
  { id: 'milk_tea_skin', uid: 'lut-milk-tea', label: 'Trà Sữa Mịn Da Chân Dung', cat: 'life', swatch: 'linear-gradient(135deg,#FDE68A,#FCA5A5)', cssFilter: 'brightness(1.08) contrast(0.95) saturate(0.9) sepia(0.08)' },
  { id: 'nordic_clean', uid: 'lut-nordic-clean', label: 'Bắc Âu Sạch Sẽ Tối Giản', cat: 'life', swatch: 'linear-gradient(135deg,#475569,#E2E8F0)', cssFilter: 'saturate(0.78) contrast(1.08) brightness(1.06)' },

  // Retro, Polaroid, Cross-Process & B&W Film
  { id: 'polaroid_warm', uid: 'lut-polaroid-warm', label: 'Polaroid SX-70 Warm', cat: 'retro', swatch: 'linear-gradient(135deg,#B45309,#FDE047)', cssFilter: 'sepia(0.28) contrast(0.96) brightness(1.06) saturate(0.75)', lutUrl: '/assets/luts/polaroid_warm.cube' },
  { id: 'polaroid_cold', uid: 'lut-polaroid-cold', label: 'Polaroid 680 Cool', cat: 'retro', swatch: 'linear-gradient(135deg,#334155,#7DD3FC)', cssFilter: 'contrast(0.98) brightness(1.05) saturate(0.65) sepia(0.12)', lutUrl: '/assets/luts/polaroid_cold.cube' },
  { id: 'polaroid_669', uid: 'lut-polaroid-669', label: 'Polaroid 669 Vintage', cat: 'retro', swatch: 'linear-gradient(135deg,#92400E,#D6D3D1)', cssFilter: 'sepia(0.3) contrast(0.94) brightness(1.06)', lutUrl: '/assets/luts/polaroid_669.cube' },
  { id: 'polaroid_690', uid: 'lut-polaroid-690', label: 'Polaroid 690 Studio', cat: 'retro', swatch: 'linear-gradient(135deg,#78350F,#FDE68A)', cssFilter: 'sepia(0.22) contrast(1.02) brightness(1.04)', lutUrl: '/assets/luts/polaroid_690.cube' },
  { id: 'polaroid_polachrome', uid: 'lut-polachrome', label: 'Polaroid Polachrome Grain', cat: 'retro', swatch: 'linear-gradient(135deg,#57534E,#A8A29E)', cssFilter: 'contrast(1.16) saturate(0.68) sepia(0.2)', lutUrl: '/assets/luts/polaroid_polachrome.cube' },
  { id: 'fuji_superia_xpro', uid: 'lut-superia-xpro', label: 'Cross-Process Cyan 90s', cat: 'retro', swatch: 'linear-gradient(135deg,#0891B2,#10B981)', cssFilter: 'contrast(1.18) saturate(1.05) hue-rotate(14deg)', lutUrl: '/assets/luts/fuji_superia_xpro.cube' },
  { id: 'kodak_elite_xpro', uid: 'lut-elite-xpro', label: 'Kodak Elite X-Pro Vintage', cat: 'retro', swatch: 'linear-gradient(135deg,#047857,#FACC15)', cssFilter: 'contrast(1.22) saturate(1.12) sepia(0.16)', lutUrl: '/assets/luts/kodak_elite_xpro.cube' },
  { id: 'lomography_redscale', uid: 'lut-lomo-redscale', label: 'Lomo Redscale Sunset', cat: 'retro', swatch: 'linear-gradient(135deg,#7F1D1D,#F97316)', cssFilter: 'sepia(0.65) contrast(1.2) saturate(1.3) hue-rotate(-18deg)', lutUrl: '/assets/luts/lomography_redscale.cube' },
  { id: 'fuji_sepia_film', uid: 'lut-fuji-sepia', label: 'Fuji Sepia Phim Nâu', cat: 'retro', swatch: 'linear-gradient(135deg,#78350F,#D6D3D1)', cssFilter: 'grayscale(1) sepia(0.55) contrast(1.1)', lutUrl: '/assets/luts/fuji_sepia_film.cube' },
  { id: 'vintage', uid: 'lut-vintage', label: 'Hoài cổ (Vintage)', cat: 'retro', swatch: 'linear-gradient(135deg,#78350F,#FBBF24)', cssFilter: 'sepia(0.45) contrast(1.06) brightness(0.97)' },
  { id: 'polaroid_90s', uid: 'lut-polaroid', label: 'Ảnh Polaroid 90s', cat: 'retro', swatch: 'linear-gradient(135deg,#7C2D12,#A8A29E)', cssFilter: 'sepia(0.28) contrast(0.96) brightness(1.06) saturate(0.86)' },
  { id: 'ilford_hp5_film', uid: 'lut-ilford-hp5', label: 'Ilford HP5 Plus 400 B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#18181B,#A1A1AA)', cssFilter: 'grayscale(1) contrast(1.18) brightness(1.04)', lutUrl: '/assets/luts/ilford_hp5_film.cube' },
  { id: 'ilford_delta_400', uid: 'lut-ilford-delta', label: 'Ilford Delta 400 B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#09090B,#71717A)', cssFilter: 'grayscale(1) contrast(1.22) brightness(1.02)', lutUrl: '/assets/luts/ilford_delta_400.cube' },
  { id: 'ilford_fp4_125', uid: 'lut-ilford-fp4', label: 'Ilford FP4 125 Classic B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#27272A,#D4D4D8)', cssFilter: 'grayscale(1) contrast(1.14) brightness(1.05)', lutUrl: '/assets/luts/ilford_fp4_125.cube' },
  { id: 'ilford_xp2', uid: 'lut-ilford-xp2', label: 'Ilford XP2 Super Soft B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#3F3F46,#E4E4E7)', cssFilter: 'grayscale(1) contrast(1.08) brightness(1.06)', lutUrl: '/assets/luts/ilford_xp2.cube' },
  { id: 'fuji_acros', uid: 'lut-fuji-acros', label: 'Fuji Neopan Acros 100', cat: 'retro', swatch: 'linear-gradient(135deg,#09090B,#71717A)', cssFilter: 'grayscale(1) contrast(1.28) brightness(1.02)', lutUrl: '/assets/luts/fuji_acros.cube' },
  { id: 'fuji_neopan_1600', uid: 'lut-fuji-neopan1600', label: 'Fuji Neopan 1600 High ISO', cat: 'retro', swatch: 'linear-gradient(135deg,#000000,#71717A)', cssFilter: 'grayscale(1) contrast(1.36) brightness(0.98)', lutUrl: '/assets/luts/fuji_neopan_1600.cube' },
  { id: 'kodak_trix_400', uid: 'lut-kodak-trix', label: 'Kodak Tri-X 400 Grain', cat: 'retro', swatch: 'linear-gradient(135deg,#000000,#52525B)', cssFilter: 'grayscale(1) contrast(1.38) brightness(1.05)', lutUrl: '/assets/luts/kodak_trix_400.cube' },
  { id: 'kodak_tmax_3200', uid: 'lut-kodak-tmax3200', label: 'Kodak T-Max P3200 B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#09090B,#52525B)', cssFilter: 'grayscale(1) contrast(1.34) brightness(1.0)', lutUrl: '/assets/luts/kodak_tmax_3200.cube' },
  { id: 'kodak_bw_400cn', uid: 'lut-kodak-400cn', label: 'Kodak BW400CN Smooth', cat: 'retro', swatch: 'linear-gradient(135deg,#27272A,#A1A1AA)', cssFilter: 'grayscale(1) contrast(1.12) brightness(1.05)', lutUrl: '/assets/luts/kodak_bw_400cn.cube' },
  { id: 'kodak_hie_infra', uid: 'lut-kodak-hie', label: 'Kodak Infrared HIE B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#18181B,#F4F4F5)', cssFilter: 'grayscale(1) contrast(1.48) brightness(1.12)', lutUrl: '/assets/luts/kodak_hie_infra.cube' },
  { id: 'agfa_apx_100', uid: 'lut-agfa-apx100', label: 'Agfa APX 100 Fine B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#18181B,#A1A1AA)', cssFilter: 'grayscale(1) contrast(1.24)', lutUrl: '/assets/luts/agfa_apx_100.cube' },
  { id: 'rollei_retro_100', uid: 'lut-rollei-100', label: 'Rollei Retro 100 Tonal', cat: 'retro', swatch: 'linear-gradient(135deg,#000000,#71717A)', cssFilter: 'grayscale(1) contrast(1.28) sepia(0.08)', lutUrl: '/assets/luts/rollei_retro_100.cube' },
  { id: 'rollei_ir_400', uid: 'lut-rollei-ir400', label: 'Rollei Infrared 400 B&W', cat: 'retro', swatch: 'linear-gradient(135deg,#09090B,#D4D4D8)', cssFilter: 'grayscale(1) contrast(1.44) brightness(1.08)', lutUrl: '/assets/luts/rollei_ir_400.cube' },
  { id: 'bw', uid: 'lut-bw', label: 'Đen trắng Noir Cinema', cat: 'retro', swatch: 'linear-gradient(135deg,#18181B,#71717A)', cssFilter: 'grayscale(1) contrast(1.34)' },
];

export interface VisualPreviewSpec {
  imgStyle: CSSProperties;
  overlayStyle?: CSSProperties;
  splitGrid?: '2x2' | '1x2' | '1x2_h' | '3x1';
  dualScene?: {
    sceneBStyle: CSSProperties;
    sceneAStyle?: CSSProperties;
  };
  lutUrl?: string;
  glShaderName?: string;
  glPreview?: number;
  /** Catalog effect id whose thumbnail is rendered by its shader */
  glEffectId?: string;
}

export function getVisualEffectPreview(id: string): VisualPreviewSpec {
  const found = VISUAL_EFFECT_CATALOG.find((e) => e.id === id);
  if (!found || found.id === 'none') return { imgStyle: {} };
  return {
    ...(resolveGlEffectId(found.id) ? { glEffectId: found.id } : {}),
    imgStyle: {
      filter: found.cssFilter || undefined,
      transform: found.transform || undefined,
    },
    overlayStyle: found.tintOverlay ? { background: found.tintOverlay } : undefined,
    splitGrid: found.splitGrid,
  };
}

export function getTransitionPreview(id: string): VisualPreviewSpec {
  const found = TRANSITION_CATALOG.find((t) => t.id === id);
  if (!found || found.id === 'none') {
    return { imgStyle: {} };
  }
  const glExtras = found.glShaderName
    ? { glShaderName: found.glShaderName, glPreview: found.glPreview }
    : {};
  switch (found.sceneBMode) {
    case 'dissolve':
      return {
        imgStyle: {},
        dualScene: { sceneBStyle: { opacity: 0.55 } },
        ...glExtras,
      };
    case 'dip_black':
      return {
        imgStyle: { filter: 'brightness(0.45)' },
        dualScene: {
          sceneBStyle: { opacity: 0.55, clipPath: 'inset(0 0 0 46%)', filter: 'brightness(0.68)' },
        },
        overlayStyle: {
          background: 'linear-gradient(90deg, transparent 15%, rgba(0,0,0,0.72) 50%, transparent 85%)',
        },
        ...glExtras,
      };
    case 'dip_white':
      return {
        imgStyle: { filter: 'brightness(1.22)' },
        dualScene: {
          sceneBStyle: { opacity: 0.6, clipPath: 'inset(0 0 0 46%)', filter: 'brightness(1.25)' },
        },
        overlayStyle: {
          background: 'radial-gradient(circle, rgba(255,255,255,0.68) 0%, transparent 65%)',
        },
        ...glExtras,
      };
    case 'slide_l':
      return {
        imgStyle: { transform: 'translateX(-18%)' },
        dualScene: { sceneBStyle: { clipPath: 'inset(0 0 0 48%)' } },
        ...glExtras,
      };
    case 'slide_r':
      return {
        imgStyle: { transform: 'translateX(18%)' },
        dualScene: { sceneBStyle: { clipPath: 'inset(0 48% 0 0)' } },
        ...glExtras,
      };
    case 'push_u':
      return {
        imgStyle: { transform: 'translateY(-16%)' },
        dualScene: { sceneBStyle: { clipPath: 'inset(48% 0 0 0)' } },
        ...glExtras,
      };
    case 'push_d':
      return {
        imgStyle: { transform: 'translateY(16%)' },
        dualScene: { sceneBStyle: { clipPath: 'inset(0 0 48% 0)' } },
        ...glExtras,
      };
    case 'zoom_in':
      return {
        imgStyle: { transform: 'scale(1.28)' },
        dualScene: { sceneBStyle: { opacity: 0.52, transform: 'scale(1.16)' } },
        ...glExtras,
      };
    case 'pull_out':
      return {
        imgStyle: { transform: 'scale(0.86)' },
        dualScene: { sceneBStyle: { opacity: 0.5, transform: 'scale(0.95)' } },
        ...glExtras,
      };
    case 'spin':
      return {
        imgStyle: { transform: 'scale(1.15) rotate(-8deg)' },
        dualScene: { sceneBStyle: { opacity: 0.55, transform: 'scale(1.12) rotate(10deg)' } },
        ...glExtras,
      };
    case 'whip':
      return {
        imgStyle: { transform: 'scaleX(1.22)', filter: 'blur(1.8px)' },
        dualScene: { sceneBStyle: { clipPath: 'inset(0 0 0 44%)', filter: 'blur(1.4px)' } },
        ...glExtras,
      };
    case 'wipe_v':
      return {
        imgStyle: {},
        dualScene: { sceneBStyle: { clipPath: 'inset(0 24% 0 24%)' } },
        ...glExtras,
      };
    case 'wipe_h':
      return {
        imgStyle: {},
        dualScene: { sceneBStyle: { clipPath: 'inset(24% 0 24% 0)' } },
        ...glExtras,
      };
    case 'wipe_diag':
      return {
        imgStyle: {},
        dualScene: { sceneBStyle: { clipPath: 'polygon(0 0, 100% 0, 0 100%)' } },
        ...glExtras,
      };
    case 'iris':
      return {
        imgStyle: {},
        dualScene: { sceneBStyle: { clipPath: 'circle(36% at 50% 50%)' } },
        ...glExtras,
      };
    case 'glitch':
      return {
        imgStyle: { filter: 'contrast(1.24) saturate(1.35)' },
        dualScene: { sceneBStyle: { opacity: 0.62, clipPath: 'inset(18% 0 22% 0)', transform: 'translateX(4px)' } },
        overlayStyle: { background: 'linear-gradient(90deg, rgba(239,68,68,0.18), transparent 50%, rgba(6,182,212,0.2))' },
        ...glExtras,
      };
    case 'burn':
      return {
        imgStyle: { filter: 'sepia(0.24) saturate(1.25)' },
        dualScene: { sceneBStyle: { opacity: 0.58 } },
        overlayStyle: { background: 'radial-gradient(circle at 28% 28%, rgba(249,115,22,0.52), transparent 68%)', mixBlendMode: 'screen' },
        ...glExtras,
      };
    case 'flare':
      return {
        imgStyle: { filter: 'contrast(1.1) saturate(1.15)' },
        dualScene: { sceneBStyle: { opacity: 0.56 } },
        overlayStyle: { background: 'linear-gradient(90deg, transparent 15%, rgba(56,189,248,0.48) 50%, transparent 85%)', mixBlendMode: 'screen' },
        ...glExtras,
      };
  }
}

export function getFilterPreview(id: string): VisualPreviewSpec {
  const found = FILTER_CATALOG.find((f) => f.id === id);
  return {
    imgStyle: { filter: found?.cssFilter && found.cssFilter !== 'none' ? found.cssFilter : undefined },
    lutUrl: found?.lutUrl,
  };
}
