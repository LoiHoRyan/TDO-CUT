// Web Audio API Synthesizer for real-time SFX/BGM preview, WAV Blob generation, and MediaRecorder audio stream

export type SfxPresetType = string;
export type SfxPresetId = SfxPresetType;

export interface SfxLibraryItem {
  id: SfxPresetType;
  label: string;
  category: string;
  subCat: 'bgm' | 'sfx' | 'tiktok' | 'meme' | 'youtube';
  durationSec: number;
  assetUrl?: string;
  peakOffsetSec?: number;
  defaultLufsDb?: number;
  isRealAudio?: boolean;
}

export const SFX_LIBRARY: SfxLibraryItem[] = [
  // REAL BUNDLED ACOUSTIC & CREATOR FOLEY PACK (/assets/sfx/*.mp3)
  { id: 'pop_bubble', label: 'Pop Bong Bóng Thật (Crisp Pop)', category: 'Real Foley', subCat: 'sfx', durationSec: 0.48, assetUrl: '/assets/sfx/pop-bubble.mp3', peakOffsetSec: 0.04, defaultLufsDb: -9, isRealAudio: true },
  { id: 'mouse_click', label: 'Click Chuột Cơ Thật (Mouse Click)', category: 'Real Foley', subCat: 'sfx', durationSec: 0.42, assetUrl: '/assets/sfx/mouse-click.mp3', peakOffsetSec: 0.03, defaultLufsDb: -9, isRealAudio: true },
  { id: 'camera_shutter', label: 'Chụp Ảnh Máy Cơ Thật (Shutter)', category: 'Real Foley', subCat: 'sfx', durationSec: 0.55, assetUrl: '/assets/sfx/camera-shutter.mp3', peakOffsetSec: 0.06, defaultLufsDb: -9, isRealAudio: true },
  { id: 'whoosh', label: 'Whoosh Gió Mịn (Crisp Air Whoosh)', category: 'Transition SFX', subCat: 'sfx', durationSec: 0.72, assetUrl: '/assets/sfx/whoosh-fast.mp3', peakOffsetSec: 0.28, defaultLufsDb: -10, isRealAudio: true },
  { id: 'swish_fast', label: 'Vút Chuyển Cảnh Sâu (Deep Whoosh)', category: 'Transition SFX', subCat: 'sfx', durationSec: 1.15, assetUrl: '/assets/sfx/whoosh-deep.mp3', peakOffsetSec: 0.42, defaultLufsDb: -10, isRealAudio: true },
  { id: 'whoosh_air', label: 'Whoosh Xoáy Khí (Air Swish)', category: 'Transition SFX', subCat: 'sfx', durationSec: 0.85, assetUrl: '/assets/sfx/whoosh-air.mp3', peakOffsetSec: 0.34, defaultLufsDb: -10, isRealAudio: true },
  { id: 'paper_slide', label: 'Lật Giấy Sột Soạt (Paper Turn)', category: 'Real Foley', subCat: 'sfx', durationSec: 1.35, assetUrl: '/assets/sfx/paper-slide.mp3', peakOffsetSec: 0.18, defaultLufsDb: -11, isRealAudio: true },
  { id: 'paper_fold', label: 'Gấp Giấy Nhanh (Paper Snap)', category: 'Real Foley', subCat: 'sfx', durationSec: 0.78, assetUrl: '/assets/sfx/paper-fold.mp3', peakOffsetSec: 0.12, defaultLufsDb: -10, isRealAudio: true },
  { id: 'finger_snap', label: 'Búng Tay Chuyển Cảnh (Snap)', category: 'Real Foley', subCat: 'sfx', durationSec: 0.45, assetUrl: '/assets/sfx/finger-snap.mp3', peakOffsetSec: 0.04, defaultLufsDb: -8, isRealAudio: true },
  { id: 'pc_boot', label: 'Bật Nguồn Máy Tính (PC Boot Chime)', category: 'Tech SFX', subCat: 'sfx', durationSec: 0.72, assetUrl: '/assets/sfx/pc-boot.mp3', peakOffsetSec: 0.08, defaultLufsDb: -10, isRealAudio: true },
  { id: 'loading_ui', label: 'Tải Dữ Liệu UI (Digital Loading)', category: 'Tech SFX', subCat: 'sfx', durationSec: 1.65, assetUrl: '/assets/sfx/loading-ui.mp3', peakOffsetSec: 0.35, defaultLufsDb: -11, isRealAudio: true },
  { id: 'timer_tick', label: 'Kim Đồng Hồ Tích Tắc (Real Clock)', category: 'Real Foley', subCat: 'sfx', durationSec: 1.65, assetUrl: '/assets/sfx/clock-tick.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'cash_register', label: 'Tiền Về Tài Khoản (ATM Withdraw)', category: 'Viral / Sales', subCat: 'tiktok', durationSec: 0.75, assetUrl: '/assets/sfx/cash-register.mp3', peakOffsetSec: 0.12, defaultLufsDb: -9, isRealAudio: true },
  { id: 'punch_impact', label: 'Cú Đấm Va Chạm Mạnh (Punch Hit)', category: 'Action SFX', subCat: 'sfx', durationSec: 0.65, assetUrl: '/assets/sfx/punch-impact.mp3', peakOffsetSec: 0.03, defaultLufsDb: -8, isRealAudio: true },
  { id: 'meme_bonk', label: 'Cốc Tre Hài Hước (Bamboo Bonk)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 0.95, assetUrl: '/assets/sfx/bamboo-bonk.mp3', peakOffsetSec: 0.05, defaultLufsDb: -9, isRealAudio: true },
  { id: 'wrong_buzzer', label: 'Nope! Từ Chối Hài (Nope SFX)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 1.05, assetUrl: '/assets/sfx/nope-buzzer.mp3', peakOffsetSec: 0.08, defaultLufsDb: -9, isRealAudio: true },
  { id: 'bottle_cork', label: 'Bật Nút Chai Pop (Bottle Cork)', category: 'Real Foley', subCat: 'meme', durationSec: 0.85, assetUrl: '/assets/sfx/bottle-cork.mp3', peakOffsetSec: 0.1, defaultLufsDb: -9, isRealAudio: true },
  { id: 'cartoon_swish', label: 'Vút Hoạt Hình (Cartoon Zip)', category: 'Transition SFX', subCat: 'tiktok', durationSec: 0.85, assetUrl: '/assets/sfx/cartoon-swish.mp3', peakOffsetSec: 0.25, defaultLufsDb: -9, isRealAudio: true },
  { id: 'crowd_cheer', label: 'Vỗ Tay Khán Giả Thật (Applause)', category: 'Show / Viral', subCat: 'tiktok', durationSec: 2.35, assetUrl: '/assets/sfx/crowd-applause.mp3', peakOffsetSec: 0.35, defaultLufsDb: -12, isRealAudio: true },
  { id: 'crowd_wow', label: 'Khán Giả Ồ Ngạc Nhiên (Wow Crowd)', category: 'Show / Viral', subCat: 'meme', durationSec: 1.75, assetUrl: '/assets/sfx/crowd-wow.mp3', peakOffsetSec: 0.22, defaultLufsDb: -11, isRealAudio: true },
  // YOUTUBE, TIKTOK, IG, FB & UI SFX (REAL CC0 RECORDED PACK)
  { id: 'youtube_subscribe_bell', label: 'Chuông Đăng Ký YouTube (Sub & Bell)', category: 'YouTube / Social', subCat: 'youtube', durationSec: 1.71, assetUrl: '/assets/sfx/youtube-sub-bell.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'youtube_like_pop', label: 'Thả Tim / Like Pop (TikTok / IG / FB)', category: 'TikTok / IG / FB', subCat: 'youtube', durationSec: 0.25, assetUrl: '/assets/sfx/youtube-like-pop.mp3', peakOffsetSec: 0.04, defaultLufsDb: -11, isRealAudio: true },
  { id: 'notification_ig', label: 'Thông Báo Tin Nhắn (IG / Messenger)', category: 'Social Ping', subCat: 'youtube', durationSec: 0.55, assetUrl: '/assets/sfx/notification-ig.mp3', peakOffsetSec: 0.06, defaultLufsDb: -11, isRealAudio: true },
  { id: 'ding', label: 'Chuông Tinh! (Crystal Ding)', category: 'UI / Pop', subCat: 'sfx', durationSec: 0.81, assetUrl: '/assets/sfx/crystal-ding.mp3', peakOffsetSec: 0.03, defaultLufsDb: -11, isRealAudio: true },
  { id: 'beep', label: 'Tiếng Bíp Kiểm Duyệt (Censor Beep)', category: 'Broadcast', subCat: 'sfx', durationSec: 0.63, assetUrl: '/assets/sfx/censor-beep.mp3', peakOffsetSec: 0.02, defaultLufsDb: -11, isRealAudio: true },
  { id: 'keyboard_type', label: 'Gõ Bàn Phím Cơ (Mechanical Typing)', category: 'Tech SFX', subCat: 'sfx', durationSec: 6.0, assetUrl: '/assets/sfx/mech-keyboard.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'sword_slash', label: 'Chém Kiếm Kim Loại (Sword Slash)', category: 'Action SFX', subCat: 'sfx', durationSec: 0.47, assetUrl: '/assets/sfx/sword-slash-fx.mp3', peakOffsetSec: 0.08, defaultLufsDb: -10, isRealAudio: true },
  { id: 'glitch_cyber', label: 'Nhiễu Sóng Điện Tử (Cyber Glitch)', category: 'Sci-Fi SFX', subCat: 'sfx', durationSec: 1.39, assetUrl: '/assets/sfx/cyber-glitch.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'victory_chime', label: 'Chiến Thắng / Level Up (Game Chime)', category: 'Gaming SFX', subCat: 'youtube', durationSec: 1.53, assetUrl: '/assets/sfx/victory-chime.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },

  // MEME & PHẢN ỨNG (REAL AUDIO)
  { id: 'bassdrop', label: 'Vine Boom / Bass Drop Cực Mạnh', category: 'Meme / TikTok', subCat: 'meme', durationSec: 1.25, assetUrl: '/assets/sfx/vine-boom.mp3', peakOffsetSec: 0.04, defaultLufsDb: -10, isRealAudio: true },
  { id: 'meme_laugh_crowd', label: 'Vỗ Tay & Hò Reo Khán Giả (Crowd Cheer)', category: 'Show / Meme', subCat: 'meme', durationSec: 2.35, assetUrl: '/assets/sfx/crowd-applause.mp3', peakOffsetSec: 0.25, defaultLufsDb: -11, isRealAudio: true },
  { id: 'meme_bruh', label: 'Bruh! Trầm Lắng Hài Hước', category: 'Meme Voice FX', subCat: 'meme', durationSec: 0.82, assetUrl: '/assets/sfx/bruh-sfx.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'meme_rimshot', label: 'Bắn Pháo Giấy Hài Kịch (Popper!)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 0.95, assetUrl: '/assets/sfx/celebration-popper.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'meme_sad_trombone', label: 'Thất Bại Hụt Hẫng (Fail Fall)', category: 'Meme / Fail', subCat: 'meme', durationSec: 1.32, assetUrl: '/assets/sfx/sad-trombone-fail.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'meme_crickets', label: 'Dế Kêu Im Lặng (Awkward Crickets)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 4.44, assetUrl: '/assets/sfx/awkward-crickets.mp3', peakOffsetSec: 0.15, defaultLufsDb: -12, isRealAudio: true },
  { id: 'funny_boing', label: 'Nảy Đàn Hồi Hài Hước (Bounce Boing)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 0.93, assetUrl: '/assets/sfx/funny-boing.mp3', peakOffsetSec: 0.06, defaultLufsDb: -11, isRealAudio: true },
  { id: 'horn_air', label: 'Kèn Cổ Vũ MLG (Air Horn)', category: 'Hype / Meme', subCat: 'tiktok', durationSec: 3.11, assetUrl: '/assets/sfx/air-horn-mlg.mp3', peakOffsetSec: 0.05, defaultLufsDb: -10, isRealAudio: true },
  { id: 'record_scratch', label: 'Chà Đĩa Đứng Hình (Record Scratch)', category: 'Comedy Cut', subCat: 'tiktok', durationSec: 1.28, assetUrl: '/assets/sfx/record-scratch-stop.mp3', peakOffsetSec: 0.08, defaultLufsDb: -10, isRealAudio: true },

  // SOUND HOOK & CAO TRÀO MỞ ĐẦU VIDEO
  { id: 'suspense_riser', label: 'Cao Trào Hook (Cinematic Riser)', category: 'Sound Hook', subCat: 'tiktok', durationSec: 2.31, assetUrl: '/assets/sfx/cinematic-riser.mp3', peakOffsetSec: 2.15, defaultLufsDb: -10, isRealAudio: true },
  { id: 'hook_sub_impact', label: 'Cú Đập Mở Đầu Hook (Sub Impact)', category: 'Sound Hook', subCat: 'tiktok', durationSec: 5.59, assetUrl: '/assets/sfx/sub-drop-impact.mp3', peakOffsetSec: 0.06, defaultLufsDb: -10, isRealAudio: true },
  { id: 'hook_reverse_cymbal', label: 'Chũm Chọe Ngược (Reverse Cymbal)', category: 'Sound Hook', subCat: 'tiktok', durationSec: 2.74, assetUrl: '/assets/sfx/reverse-crash.mp3', peakOffsetSec: 2.55, defaultLufsDb: -10, isRealAudio: true },
  { id: 'hook_siren', label: 'Cảnh Báo Khẩn Cấp (Alert Alarm)', category: 'Sound Hook', subCat: 'tiktok', durationSec: 2.31, assetUrl: '/assets/sfx/alert-siren.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'dramatic_dun', label: 'Đập Kịch Tính Điện Ảnh (Dramatic Slam)', category: 'Sound Hook', subCat: 'meme', durationSec: 2.23, assetUrl: '/assets/sfx/dramatic-dun.mp3', peakOffsetSec: 0.06, defaultLufsDb: -10, isRealAudio: true },

  // CC0 WYZOWL & KENNEY CREATOR SFX PACK (/assets/sfx/*.mp3)
  { id: 'whoosh_wipe', label: 'Gió Quét Chuyển Cảnh (Whoosh Wipe)', category: 'Transition SFX', subCat: 'sfx', durationSec: 0.55, assetUrl: '/assets/sfx/whoosh-wipe.mp3', peakOffsetSec: 0.22, defaultLufsDb: -11, isRealAudio: true },
  { id: 'swish_hard', label: 'Vút Nhanh Hiện Chữ (Sharp Swish)', category: 'Transition SFX', subCat: 'tiktok', durationSec: 0.17, assetUrl: '/assets/sfx/swish-hard.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'zip_in_hard', label: 'Lao Vào Khung Hình (Zip In)', category: 'Motion UI', subCat: 'tiktok', durationSec: 0.28, assetUrl: '/assets/sfx/zip-in-hard.mp3', peakOffsetSec: 0.19, defaultLufsDb: -11, isRealAudio: true },
  { id: 'zip_out_hard', label: 'Lao Ra Khỏi Khung (Zip Out)', category: 'Motion UI', subCat: 'tiktok', durationSec: 0.2, assetUrl: '/assets/sfx/zip-out-hard.mp3', peakOffsetSec: 0.02, defaultLufsDb: -11, isRealAudio: true },
  { id: 'swipe_card', label: 'Vuốt Thẻ Màn Hình (Screen Swipe)', category: 'Motion UI', subCat: 'youtube', durationSec: 0.2, assetUrl: '/assets/sfx/swipe-card.mp3', peakOffsetSec: 0.02, defaultLufsDb: -11, isRealAudio: true },
  { id: 'reverse_whoosh_short', label: 'Hút Ngược Vào Cảnh (Reverse Whoosh)', category: 'Transition SFX', subCat: 'tiktok', durationSec: 0.5, assetUrl: '/assets/sfx/reverse-whoosh-short.mp3', peakOffsetSec: 0.34, defaultLufsDb: -11, isRealAudio: true },
  { id: 'shimmer_sparkle', label: 'Ánh Sáng Lấp Lánh (Magic Shimmer)', category: 'Sparkle & Reveal', subCat: 'youtube', durationSec: 1.8, assetUrl: '/assets/sfx/shimmer-sparkle.mp3', peakOffsetSec: 0.25, defaultLufsDb: -11, isRealAudio: true },
  { id: 'money_coin_drop', label: 'Đồng Xu Rơi Keng (Coin Drop)', category: 'Sales / Gaming', subCat: 'tiktok', durationSec: 0.68, assetUrl: '/assets/sfx/money-coin-drop.mp3', peakOffsetSec: 0.04, defaultLufsDb: -11, isRealAudio: true },
  { id: 'celebration_confetti', label: 'Tung Hoa Giấy Chúc Mừng (Confetti)', category: 'Show / Viral', subCat: 'youtube', durationSec: 2.05, assetUrl: '/assets/sfx/celebration-confetti.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'celebration_fireworks', label: 'Pháo Hoa Nổ Rực Rỡ (Fireworks)', category: 'Show / Viral', subCat: 'tiktok', durationSec: 3.33, assetUrl: '/assets/sfx/celebration-fireworks.mp3', peakOffsetSec: 0.25, defaultLufsDb: -11, isRealAudio: true },
  { id: 'countdown_beep', label: 'Đếm Ngược 3-2-1 (Countdown)', category: 'Broadcast / Game', subCat: 'youtube', durationSec: 3.6, assetUrl: '/assets/sfx/countdown-beep.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'digital_breach', label: 'Mở Khóa Kỹ Thuật Số (Digital Breach)', category: 'Sci-Fi SFX', subCat: 'sfx', durationSec: 0.92, assetUrl: '/assets/sfx/digital-breach.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'appear_burst', label: 'Xuất Hiện Bùng Nổ (Appear Burst)', category: 'Reveal SFX', subCat: 'tiktok', durationSec: 1.0, assetUrl: '/assets/sfx/appear-burst.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'sting_bold_short', label: 'Nhạc Dạo Intro Ngắn (Bold Sting)', category: 'Intro / Outro', subCat: 'youtube', durationSec: 1.71, assetUrl: '/assets/sfx/sting-bold-short.mp3', peakOffsetSec: 0.1, defaultLufsDb: -11, isRealAudio: true },
  { id: 'impact_deep_hard', label: 'Va Chạm Trầm Mạnh (Deep Impact)', category: 'Action SFX', subCat: 'sfx', durationSec: 1.21, assetUrl: '/assets/sfx/impact-deep-hard.mp3', peakOffsetSec: 0.04, defaultLufsDb: -11, isRealAudio: true },
  { id: 'props_scissors', label: 'Cắt Kéo Sắc Gọn (Scissors Snip)', category: 'Real Foley', subCat: 'sfx', durationSec: 0.19, assetUrl: '/assets/sfx/props-scissors.mp3', peakOffsetSec: 0.04, defaultLufsDb: -11, isRealAudio: true },
  { id: 'kenney_ui_switch', label: 'Công Tắc UI Gọn (Kenney Switch)', category: 'Tech & UI SFX', subCat: 'sfx', durationSec: 0.15, assetUrl: '/assets/sfx/kenney-ui-switch.mp3', peakOffsetSec: 0.02, defaultLufsDb: -11, isRealAudio: true },
  { id: 'kenney_confirm', label: 'Xác Nhận Thành Công (Kenney Confirm)', category: 'Tech & UI SFX', subCat: 'youtube', durationSec: 0.45, assetUrl: '/assets/sfx/kenney-confirm.mp3', peakOffsetSec: 0.03, defaultLufsDb: -11, isRealAudio: true },
  { id: 'kenney_pop_drop', label: 'Bật Bong Bóng Nhẹ (Kenney Drop)', category: 'UI / Pop', subCat: 'sfx', durationSec: 0.25, assetUrl: '/assets/sfx/kenney-pop-drop.mp3', peakOffsetSec: 0.02, defaultLufsDb: -11, isRealAudio: true },
  { id: 'kenney_glass_chime', label: 'Chuông Pha Lê Trong Trẻo (Kenney Glass)', category: 'UI / Pop', subCat: 'youtube', durationSec: 0.55, assetUrl: '/assets/sfx/kenney-glass-chime.mp3', peakOffsetSec: 0.03, defaultLufsDb: -11, isRealAudio: true },
  { id: 'kenney_glitch_fx', label: 'Lỗi Tín Hiệu Ngắn (Kenney Glitch)', category: 'Sci-Fi SFX', subCat: 'sfx', durationSec: 0.35, assetUrl: '/assets/sfx/kenney-glitch-fx.mp3', peakOffsetSec: 0.02, defaultLufsDb: -11, isRealAudio: true },

  // CURATED HD STUDIO & CREATOR STINGER PACK (/assets/sfx/*.mp3)
  { id: 'cinematic_boom', label: 'Nổ Chấn Động Điện Ảnh (Cinematic Boom)', category: 'Cinematic Hits', subCat: 'sfx', durationSec: 6.5, assetUrl: '/assets/sfx/cinematic-boom.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'sub_drop_impact', label: 'Sub Bass Rơi Sâu (Sub Drop Impact)', category: 'Cinematic Hits', subCat: 'tiktok', durationSec: 5.59, assetUrl: '/assets/sfx/sub-drop-impact.mp3', peakOffsetSec: 0.06, defaultLufsDb: -11, isRealAudio: true },
  { id: 'metal_slam', label: 'Va Đập Kim Loại Nặng (Metal Slam)', category: 'Cinematic Hits', subCat: 'sfx', durationSec: 6.91, assetUrl: '/assets/sfx/metal-slam.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'glass_shatter', label: 'Vỡ Kính Choang (Glass Shatter)', category: 'Cinematic Hits', subCat: 'sfx', durationSec: 3.27, assetUrl: '/assets/sfx/glass-shatter.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'inception_fog_horn', label: 'Kèn Trầm Trailer Sử Thi (Inception Horn)', category: 'Cinematic Hits', subCat: 'tiktok', durationSec: 5.83, assetUrl: '/assets/sfx/inception-fog-horn.mp3', peakOffsetSec: 0.15, defaultLufsDb: -11, isRealAudio: true },
  { id: 'cinematic_riser_hd', label: 'Cao Trào Điện Ảnh Sắc Nét (Sharp Riser)', category: 'Risers & Buildup', subCat: 'tiktok', durationSec: 2.31, assetUrl: '/assets/sfx/cinematic-riser.mp3', peakOffsetSec: 2.15, defaultLufsDb: -11, isRealAudio: true },
  { id: 'reverse_crash_hd', label: 'Chũm Chọe Đảo Ngược (Reverse Crash)', category: 'Risers & Buildup', subCat: 'tiktok', durationSec: 2.74, assetUrl: '/assets/sfx/reverse-crash.mp3', peakOffsetSec: 2.55, defaultLufsDb: -11, isRealAudio: true },
  { id: 'drum_roll_hd', label: 'Trống Dồn Hồi Hộp (Drum Roll)', category: 'Risers & Buildup', subCat: 'youtube', durationSec: 4.75, assetUrl: '/assets/sfx/drum-roll.mp3', peakOffsetSec: 4.2, defaultLufsDb: -11, isRealAudio: true },
  { id: 'whip_whoosh', label: 'Vút Roi Siêu Nhanh (Whip Whoosh)', category: 'Transition SFX', subCat: 'tiktok', durationSec: 0.32, assetUrl: '/assets/sfx/whip-whoosh.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'fire_whoosh', label: 'Lửa Quét Chuyển Cảnh (Fire Whoosh)', category: 'Transition SFX', subCat: 'sfx', durationSec: 4.55, assetUrl: '/assets/sfx/fire-whoosh.mp3', peakOffsetSec: 0.45, defaultLufsDb: -11, isRealAudio: true },
  { id: 'tape_rewind', label: 'Tua Ngược Băng Từ (Tape Rewind)', category: 'Transition SFX', subCat: 'youtube', durationSec: 1.92, assetUrl: '/assets/sfx/tape-rewind.mp3', peakOffsetSec: 0.2, defaultLufsDb: -11, isRealAudio: true },
  { id: 'sword_slash_hd', label: 'Vung Kiếm Sắc Lẹm (Sword Slash FX)', category: 'Action SFX', subCat: 'sfx', durationSec: 0.47, assetUrl: '/assets/sfx/sword-slash-fx.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'cyber_glitch_hd', label: 'Nhiễu Kỹ Thuật Số Thật (Cyber Glitch)', category: 'Tech & UI SFX', subCat: 'sfx', durationSec: 1.39, assetUrl: '/assets/sfx/cyber-glitch.mp3', peakOffsetSec: 0.1, defaultLufsDb: -11, isRealAudio: true },
  { id: 'mech_keyboard_hd', label: 'Gõ Bàn Phím Cơ Liên Thanh (Mech Keyboard)', category: 'Tech & UI SFX', subCat: 'youtube', durationSec: 6.0, assetUrl: '/assets/sfx/mech-keyboard.mp3', peakOffsetSec: 0.1, defaultLufsDb: -11, isRealAudio: true },
  { id: 'discord_ping', label: 'Tin Nhắn Discord Ping (Discord Ping)', category: 'Tech & UI SFX', subCat: 'youtube', durationSec: 0.48, assetUrl: '/assets/sfx/discord-ping.mp3', peakOffsetSec: 0.03, defaultLufsDb: -11, isRealAudio: true },
  { id: 'correct_chime', label: 'Đáp Án Đúng (Correct Answer Chime)', category: 'Tech & UI SFX', subCat: 'youtube', durationSec: 0.91, assetUrl: '/assets/sfx/correct-chime.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'system_error', label: 'Lỗi Hệ Thống Kinh Điển (System Error)', category: 'Tech & UI SFX', subCat: 'meme', durationSec: 3.07, assetUrl: '/assets/sfx/system-error.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'retro_coin', label: 'Ăn Xu Cổ Điển (Retro Coin Collect)', category: 'Gaming SFX', subCat: 'youtube', durationSec: 1.78, assetUrl: '/assets/sfx/retro-coin.mp3', peakOffsetSec: 0.04, defaultLufsDb: -11, isRealAudio: true },
  { id: 'censor_beep_hd', label: 'Bíp Kiểm Duyệt Thật (Censor Beep)', category: 'Broadcast', subCat: 'youtube', durationSec: 0.63, assetUrl: '/assets/sfx/censor-beep.mp3', peakOffsetSec: 0.03, defaultLufsDb: -11, isRealAudio: true },
  { id: 'vine_boom_hd', label: 'Vine Boom Chấn Động (Vine Boom)', category: 'Meme / TikTok', subCat: 'meme', durationSec: 1.25, assetUrl: '/assets/sfx/vine-boom.mp3', peakOffsetSec: 0.04, defaultLufsDb: -11, isRealAudio: true },
  { id: 'bruh_meme_hd', label: 'Bruh! Meme Kinh Điển (Bruh SFX)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 0.82, assetUrl: '/assets/sfx/bruh-sfx.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'emotional_damage', label: 'Sát Thương Tâm Lý (Emotional Damage)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 3.32, assetUrl: '/assets/sfx/emotional-damage.mp3', peakOffsetSec: 0.12, defaultLufsDb: -11, isRealAudio: true },
  { id: 'losing_horn', label: 'Kèn Thua Cuộc Hài Hước (Losing Horn)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 6.04, assetUrl: '/assets/sfx/losing-horn.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'awkward_crickets_hd', label: 'Dế Kêu Ngượng Ngùng (Awkward Crickets)', category: 'Meme / Comedy', subCat: 'meme', durationSec: 4.44, assetUrl: '/assets/sfx/awkward-crickets.mp3', peakOffsetSec: 0.15, defaultLufsDb: -11, isRealAudio: true },
  { id: 'dj_record_stop', label: 'Chà Đĩa Dừng Nhạc (Record Scratch Stop)', category: 'Comedy Cut', subCat: 'tiktok', durationSec: 1.28, assetUrl: '/assets/sfx/record-scratch-stop.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'air_horn_hd', label: 'Kèn Cổ Vũ Cực Căng (MLG Air Horn)', category: 'Hype / Meme', subCat: 'tiktok', durationSec: 3.11, assetUrl: '/assets/sfx/air-horn-mlg.mp3', peakOffsetSec: 0.05, defaultLufsDb: -11, isRealAudio: true },
  { id: 'thunder_clap', label: 'Sấm Sét Bầu Trời (Thunder Clap)', category: 'Nature / Horror', subCat: 'sfx', durationSec: 3.03, assetUrl: '/assets/sfx/thunder-clap.mp3', peakOffsetSec: 0.08, defaultLufsDb: -11, isRealAudio: true },
  { id: 'spooky_wind', label: 'Gió Rùng Rợn Kinh Dị (Spooky Wind)', category: 'Nature / Horror', subCat: 'sfx', durationSec: 7.0, assetUrl: '/assets/sfx/spooky-wind.mp3', peakOffsetSec: 0.8, defaultLufsDb: -11, isRealAudio: true },
  { id: 'idea_bell', label: 'Chuông Sáng Kiến (Idea Ding Bell)', category: 'Bell & Fanfare', subCat: 'youtube', durationSec: 2.23, assetUrl: '/assets/sfx/idea-bell.mp3', peakOffsetSec: 0.06, defaultLufsDb: -11, isRealAudio: true },
  { id: 'fanfare_trumpet', label: 'Kèn Chào Mừng Chiến Thắng (Trumpet Fanfare)', category: 'Bell & Fanfare', subCat: 'youtube', durationSec: 6.44, assetUrl: '/assets/sfx/fanfare-trumpet.mp3', peakOffsetSec: 0.1, defaultLufsDb: -11, isRealAudio: true },


  // BUNDLE MỞ RỘNG (Wyzowl Creator SFX Kit & Kenney CC0 Audio)
  { id: 'wyz_appear_dissolve', label: 'Appear Dissolve', category: 'Appear & Vanish', subCat: 'sfx', durationSec: 1.15, assetUrl: '/assets/sfx/wyz-appear-dissolve.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_appear_flip_quick', label: 'Appear Flip Quick', category: 'Appear & Vanish', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-appear-flip-quick.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_appear_flip_slow', label: 'Appear Flip Slow', category: 'Appear & Vanish', subCat: 'sfx', durationSec: 0.44, assetUrl: '/assets/sfx/wyz-appear-flip-slow.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_appear_materialise', label: 'Appear Materialise', category: 'Appear & Vanish', subCat: 'sfx', durationSec: 1.21, assetUrl: '/assets/sfx/wyz-appear-materialise.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_appear_poof', label: 'Appear Poof', category: 'Appear & Vanish', subCat: 'sfx', durationSec: 0.62, assetUrl: '/assets/sfx/wyz-appear-poof.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_bass_808_long', label: 'Bass 808 Long', category: 'Booms & Sub Bass', subCat: 'tiktok', durationSec: 2.55, assetUrl: '/assets/sfx/wyz-bass-808-long.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_bass_808_medium', label: 'Bass 808 Medium', category: 'Booms & Sub Bass', subCat: 'tiktok', durationSec: 1.47, assetUrl: '/assets/sfx/wyz-bass-808-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_bass_808_short', label: 'Bass 808 Short', category: 'Booms & Sub Bass', subCat: 'tiktok', durationSec: 0.68, assetUrl: '/assets/sfx/wyz-bass-808-short.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_bass_rumble_long', label: 'Bass Rumble Long', category: 'Booms & Sub Bass', subCat: 'tiktok', durationSec: 4.68, assetUrl: '/assets/sfx/wyz-bass-rumble-long.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_bass_rumble_medium', label: 'Bass Rumble Medium', category: 'Booms & Sub Bass', subCat: 'tiktok', durationSec: 2.8, assetUrl: '/assets/sfx/wyz-bass-rumble-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_move_bounce', label: 'Move Bounce', category: 'Motion & Zoom SFX', subCat: 'sfx', durationSec: 0.93, assetUrl: '/assets/sfx/wyz-move-bounce.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_move_spin', label: 'Move Spin', category: 'Motion & Zoom SFX', subCat: 'sfx', durationSec: 1.14, assetUrl: '/assets/sfx/wyz-move-spin.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_move_spring', label: 'Move Spring', category: 'Motion & Zoom SFX', subCat: 'sfx', durationSec: 0.9, assetUrl: '/assets/sfx/wyz-move-spring.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_move_zoom_in', label: 'Move Zoom In', category: 'Motion & Zoom SFX', subCat: 'sfx', durationSec: 0.57, assetUrl: '/assets/sfx/wyz-move-zoom-in.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_move_zoom_out', label: 'Move Zoom Out', category: 'Motion & Zoom SFX', subCat: 'sfx', durationSec: 0.55, assetUrl: '/assets/sfx/wyz-move-zoom-out.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_celebration_applause_big', label: 'Celebration Applause Big', category: 'Celebration & Applause', subCat: 'youtube', durationSec: 4.58, assetUrl: '/assets/sfx/wyz-celebration-applause-big.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_celebration_applause_small', label: 'Celebration Applause Small', category: 'Celebration & Applause', subCat: 'youtube', durationSec: 2.94, assetUrl: '/assets/sfx/wyz-celebration-applause-small.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_cinematic_drum_big', label: 'Cinematic Drum Big', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.18, assetUrl: '/assets/sfx/wyz-cinematic-drum-big.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_cinematic_drum_massive', label: 'Cinematic Drum Massive', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.33, assetUrl: '/assets/sfx/wyz-cinematic-drum-massive.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_cinematic_metal_big', label: 'Cinematic Metal Big', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.11, assetUrl: '/assets/sfx/wyz-cinematic-metal-big.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_cinematic_metal_massive', label: 'Cinematic Metal Massive', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.22, assetUrl: '/assets/sfx/wyz-cinematic-metal-massive.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_cinematic_slam_big', label: 'Cinematic Slam Big', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.23, assetUrl: '/assets/sfx/wyz-cinematic-slam-big.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_data_bar_grow', label: 'Data Bar Grow', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.35, assetUrl: '/assets/sfx/wyz-data-bar-grow.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_data_chart_reveal', label: 'Data Chart Reveal', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.83, assetUrl: '/assets/sfx/wyz-data-chart-reveal.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_data_countup_long', label: 'Data Countup Long', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.22, assetUrl: '/assets/sfx/wyz-data-countup-long.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_data_countup_medium', label: 'Data Countup Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.22, assetUrl: '/assets/sfx/wyz-data-countup-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_data_countup_short', label: 'Data Countup Short', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.62, assetUrl: '/assets/sfx/wyz-data-countup-short.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_digital_blip_clear', label: 'Digital Blip Clear', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-digital-blip-clear.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_digital_blip_subtle', label: 'Digital Blip Subtle', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-digital-blip-subtle.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_digital_corrupt', label: 'Digital Corrupt', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.65, assetUrl: '/assets/sfx/wyz-digital-corrupt.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_digital_decrypt', label: 'Digital Decrypt', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.26, assetUrl: '/assets/sfx/wyz-digital-decrypt.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_digital_denied', label: 'Digital Denied', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.35, assetUrl: '/assets/sfx/wyz-digital-denied.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_props_book_close', label: 'Props Book Close', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-props-book-close.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_props_box_open', label: 'Props Box Open', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.69, assetUrl: '/assets/sfx/wyz-props-box-open.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_props_doorbell', label: 'Props Doorbell', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.71, assetUrl: '/assets/sfx/wyz-props-doorbell.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_props_drip', label: 'Props Drip', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.42, assetUrl: '/assets/sfx/wyz-props-drip.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_props_page_turn', label: 'Props Page Turn', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.54, assetUrl: '/assets/sfx/wyz-props-page-turn.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_foley_card_slide', label: 'Foley Card Slide', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.36, assetUrl: '/assets/sfx/wyz-foley-card-slide.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_foley_card_touch', label: 'Foley Card Touch', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-foley-card-touch.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_foley_fabric_slide', label: 'Foley Fabric Slide', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.44, assetUrl: '/assets/sfx/wyz-foley-fabric-slide.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_foley_fabric_touch', label: 'Foley Fabric Touch', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.27, assetUrl: '/assets/sfx/wyz-foley-fabric-touch.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_foley_glass_slide', label: 'Foley Glass Slide', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.65, assetUrl: '/assets/sfx/wyz-foley-glass-slide.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_impact_deep_firm', label: 'Impact Deep Firm', category: 'Impacts & Hits', subCat: 'tiktok', durationSec: 1.15, assetUrl: '/assets/sfx/wyz-impact-deep-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_impact_deep_soft', label: 'Impact Deep Soft', category: 'Impacts & Hits', subCat: 'tiktok', durationSec: 1.28, assetUrl: '/assets/sfx/wyz-impact-deep-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_impact_heavy_firm', label: 'Impact Heavy Firm', category: 'Impacts & Hits', subCat: 'tiktok', durationSec: 0.3, assetUrl: '/assets/sfx/wyz-impact-heavy-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_impact_heavy_hard', label: 'Impact Heavy Hard', category: 'Impacts & Hits', subCat: 'tiktok', durationSec: 0.3, assetUrl: '/assets/sfx/wyz-impact-heavy-hard.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_impact_heavy_soft', label: 'Impact Heavy Soft', category: 'Impacts & Hits', subCat: 'tiktok', durationSec: 0.32, assetUrl: '/assets/sfx/wyz-impact-heavy-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_click_button_firm', label: 'Click Button Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-click-button-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_click_button_medium', label: 'Click Button Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-click-button-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_click_button_soft', label: 'Click Button Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-click-button-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_click_clap_firm', label: 'Click Clap Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-click-clap-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_click_clap_medium', label: 'Click Clap Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-click-clap-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_keyboard_letter_firm', label: 'Keyboard Letter Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-keyboard-letter-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_keyboard_letter_medium', label: 'Keyboard Letter Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-keyboard-letter-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_keyboard_letter_soft', label: 'Keyboard Letter Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-keyboard-letter-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_keyboard_return_firm', label: 'Keyboard Return Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-keyboard-return-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_keyboard_return_medium', label: 'Keyboard Return Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-keyboard-return-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_sting_airy_long', label: 'Sting Airy Long', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 4.65, assetUrl: '/assets/sfx/wyz-sting-airy-long.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_sting_airy_short', label: 'Sting Airy Short', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.14, assetUrl: '/assets/sfx/wyz-sting-airy-short.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_sting_bold_long', label: 'Sting Bold Long', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.63, assetUrl: '/assets/sfx/wyz-sting-bold-long.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_sting_bright_long', label: 'Sting Bright Long', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.21, assetUrl: '/assets/sfx/wyz-sting-bright-long.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_sting_bright_short', label: 'Sting Bright Short', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.53, assetUrl: '/assets/sfx/wyz-sting-bright-short.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_mechanical_latch_heavy', label: 'Mechanical Latch Heavy', category: 'Mechanical & Shutters', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-mechanical-latch-heavy.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_mechanical_latch_light', label: 'Mechanical Latch Light', category: 'Mechanical & Shutters', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-mechanical-latch-light.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_mechanical_lock_heavy', label: 'Mechanical Lock Heavy', category: 'Mechanical & Shutters', subCat: 'sfx', durationSec: 0.46, assetUrl: '/assets/sfx/wyz-mechanical-lock-heavy.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_mechanical_lock_light', label: 'Mechanical Lock Light', category: 'Mechanical & Shutters', subCat: 'sfx', durationSec: 0.29, assetUrl: '/assets/sfx/wyz-mechanical-lock-light.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_mechanical_ratchet_heavy', label: 'Mechanical Ratchet Heavy', category: 'Mechanical & Shutters', subCat: 'sfx', durationSec: 0.53, assetUrl: '/assets/sfx/wyz-mechanical-ratchet-heavy.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_money_card_tap', label: 'Money Card Tap', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.27, assetUrl: '/assets/sfx/wyz-money-card-tap.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_money_coin_spin', label: 'Money Coin Spin', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.06, assetUrl: '/assets/sfx/wyz-money-coin-spin.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_money_coin_stack', label: 'Money Coin Stack', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.87, assetUrl: '/assets/sfx/wyz-money-coin-stack.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_money_coins_pour', label: 'Money Coins Pour', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.13, assetUrl: '/assets/sfx/wyz-money-coins-pour.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_money_notes', label: 'Money Notes', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.81, assetUrl: '/assets/sfx/wyz-money-notes.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_notification_alert_clear', label: 'Notification Alert Clear', category: 'Notifications & Alerts', subCat: 'youtube', durationSec: 0.66, assetUrl: '/assets/sfx/wyz-notification-alert-clear.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_notification_alert_soft', label: 'Notification Alert Soft', category: 'Notifications & Alerts', subCat: 'youtube', durationSec: 0.46, assetUrl: '/assets/sfx/wyz-notification-alert-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_notification_attention_clear', label: 'Notification Attention Clear', category: 'Notifications & Alerts', subCat: 'youtube', durationSec: 0.55, assetUrl: '/assets/sfx/wyz-notification-attention-clear.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_notification_attention_soft', label: 'Notification Attention Soft', category: 'Notifications & Alerts', subCat: 'youtube', durationSec: 0.33, assetUrl: '/assets/sfx/wyz-notification-attention-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_notification_error_clear', label: 'Notification Error Clear', category: 'Notifications & Alerts', subCat: 'meme', durationSec: 0.9, assetUrl: '/assets/sfx/wyz-notification-error-clear.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_phone_keypad', label: 'Phone Keypad', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.12, assetUrl: '/assets/sfx/wyz-phone-keypad.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_phone_ring_classic', label: 'Phone Ring Classic', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.91, assetUrl: '/assets/sfx/wyz-phone-ring-classic.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_phone_ring_modern', label: 'Phone Ring Modern', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.08, assetUrl: '/assets/sfx/wyz-phone-ring-modern.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_phone_vibrate_hand', label: 'Phone Vibrate Hand', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.34, assetUrl: '/assets/sfx/wyz-phone-vibrate-hand.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_phone_vibrate_table', label: 'Phone Vibrate Table', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.12, assetUrl: '/assets/sfx/wyz-phone-vibrate-table.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_pop_large_bubble', label: 'Pop Large Bubble', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.21, assetUrl: '/assets/sfx/wyz-pop-large-bubble.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_pop_large_in', label: 'Pop Large In', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-pop-large-in.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_pop_large_out', label: 'Pop Large Out', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-pop-large-out.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_pop_medium_bubble', label: 'Pop Medium Bubble', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-pop-medium-bubble.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_pop_medium_in', label: 'Pop Medium In', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-pop-medium-in.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_reverse_whoosh_long_soft', label: 'Reverse Whoosh Long Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.35, assetUrl: '/assets/sfx/wyz-reverse-whoosh-long-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_reverse_whoosh_long_strong', label: 'Reverse Whoosh Long Strong', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.36, assetUrl: '/assets/sfx/wyz-reverse-whoosh-long-strong.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_reverse_whoosh_medium_soft', label: 'Reverse Whoosh Medium Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.86, assetUrl: '/assets/sfx/wyz-reverse-whoosh-medium-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_reverse_whoosh_medium_strong', label: 'Reverse Whoosh Medium Strong', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.84, assetUrl: '/assets/sfx/wyz-reverse-whoosh-medium-strong.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_reverse_whoosh_short_soft', label: 'Reverse Whoosh Short Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.51, assetUrl: '/assets/sfx/wyz-reverse-whoosh-short-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_faller_1s_soft', label: 'Faller 1S Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.86, assetUrl: '/assets/sfx/wyz-faller-1s-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_faller_1s_strong', label: 'Faller 1S Strong', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.88, assetUrl: '/assets/sfx/wyz-faller-1s-strong.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_faller_2s_soft', label: 'Faller 2S Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.83, assetUrl: '/assets/sfx/wyz-faller-2s-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_faller_2s_strong', label: 'Faller 2S Strong', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.88, assetUrl: '/assets/sfx/wyz-faller-2s-strong.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_faller_4s_soft', label: 'Faller 4S Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.86, assetUrl: '/assets/sfx/wyz-faller-4s-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_transform_deflate', label: 'Transform Deflate', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.89, assetUrl: '/assets/sfx/wyz-transform-deflate.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_transform_empty', label: 'Transform Empty', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.95, assetUrl: '/assets/sfx/wyz-transform-empty.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_transform_fill', label: 'Transform Fill', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.22, assetUrl: '/assets/sfx/wyz-transform-fill.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_transform_grow', label: 'Transform Grow', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.69, assetUrl: '/assets/sfx/wyz-transform-grow.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_transform_inflate', label: 'Transform Inflate', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.89, assetUrl: '/assets/sfx/wyz-transform-inflate.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_shimmer_long_bright', label: 'Shimmer Long Bright', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.07, assetUrl: '/assets/sfx/wyz-shimmer-long-bright.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_shimmer_long_soft', label: 'Shimmer Long Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.92, assetUrl: '/assets/sfx/wyz-shimmer-long-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_shimmer_long_sparkle', label: 'Shimmer Long Sparkle', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.85, assetUrl: '/assets/sfx/wyz-shimmer-long-sparkle.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_shimmer_medium_bright', label: 'Shimmer Medium Bright', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.11, assetUrl: '/assets/sfx/wyz-shimmer-medium-bright.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_shimmer_medium_soft', label: 'Shimmer Medium Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.13, assetUrl: '/assets/sfx/wyz-shimmer-medium-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swipe_fast_firm', label: 'Swipe Fast Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-swipe-fast-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swipe_fast_soft', label: 'Swipe Fast Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.21, assetUrl: '/assets/sfx/wyz-swipe-fast-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swipe_medium_firm', label: 'Swipe Medium Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.28, assetUrl: '/assets/sfx/wyz-swipe-medium-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swipe_medium_soft', label: 'Swipe Medium Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.29, assetUrl: '/assets/sfx/wyz-swipe-medium-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swipe_slow_firm', label: 'Swipe Slow Firm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.41, assetUrl: '/assets/sfx/wyz-swipe-slow-firm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swish_medium', label: 'Swish Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/wyz-swish-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_swish_soft', label: 'Swish Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.22, assetUrl: '/assets/sfx/wyz-swish-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_zip_in_medium', label: 'Zip In Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.35, assetUrl: '/assets/sfx/wyz-zip-in-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_zip_in_soft', label: 'Zip In Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.41, assetUrl: '/assets/sfx/wyz-zip-in-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_zip_out_medium', label: 'Zip Out Medium', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.26, assetUrl: '/assets/sfx/wyz-zip-out-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_time_alarm', label: 'Time Alarm', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.31, assetUrl: '/assets/sfx/wyz-time-alarm.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_time_clock_fast', label: 'Time Clock Fast', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 2.53, assetUrl: '/assets/sfx/wyz-time-clock-fast.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_time_clock', label: 'Time Clock', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.04, assetUrl: '/assets/sfx/wyz-time-clock.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_time_countdown', label: 'Time Countdown', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 3.6, assetUrl: '/assets/sfx/wyz-time-countdown.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_time_stopwatch', label: 'Time Stopwatch', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.63, assetUrl: '/assets/sfx/wyz-time-stopwatch.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_tone_ding_high', label: 'Tone Ding High', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.81, assetUrl: '/assets/sfx/wyz-tone-ding-high.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_tone_ding_low', label: 'Tone Ding Low', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.14, assetUrl: '/assets/sfx/wyz-tone-ding-low.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_tone_ding_mid', label: 'Tone Ding Mid', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.06, assetUrl: '/assets/sfx/wyz-tone-ding-mid.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_tone_step_1', label: 'Tone Step 1', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.51, assetUrl: '/assets/sfx/wyz-tone-step-1.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_tone_step_2', label: 'Tone Step 2', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.45, assetUrl: '/assets/sfx/wyz-tone-step-2.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_whoosh_fast_hard', label: 'Whoosh Fast Hard', category: 'Whooshes & Air', subCat: 'sfx', durationSec: 0.25, assetUrl: '/assets/sfx/wyz-whoosh-fast-hard.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_whoosh_fast_medium', label: 'Whoosh Fast Medium', category: 'Whooshes & Air', subCat: 'sfx', durationSec: 0.25, assetUrl: '/assets/sfx/wyz-whoosh-fast-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_whoosh_fast_soft', label: 'Whoosh Fast Soft', category: 'Whooshes & Air', subCat: 'sfx', durationSec: 0.25, assetUrl: '/assets/sfx/wyz-whoosh-fast-soft.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_whoosh_medium_hard', label: 'Whoosh Medium Hard', category: 'Whooshes & Air', subCat: 'sfx', durationSec: 0.55, assetUrl: '/assets/sfx/wyz-whoosh-medium-hard.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_whoosh_medium_medium', label: 'Whoosh Medium Medium', category: 'Whooshes & Air', subCat: 'sfx', durationSec: 0.52, assetUrl: '/assets/sfx/wyz-whoosh-medium-medium.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_writing_chalk_draw', label: 'Writing Chalk Draw', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.01, assetUrl: '/assets/sfx/wyz-writing-chalk-draw.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_writing_chalk_tick', label: 'Writing Chalk Tick', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.24, assetUrl: '/assets/sfx/wyz-writing-chalk-tick.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_writing_chalk_write', label: 'Writing Chalk Write', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 1.37, assetUrl: '/assets/sfx/wyz-writing-chalk-write.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_writing_eraser', label: 'Writing Eraser', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.76, assetUrl: '/assets/sfx/wyz-writing-eraser.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'wyz_writing_highlighter', label: 'Writing Highlighter', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.38, assetUrl: '/assets/sfx/wyz-writing-highlighter.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_back_01', label: 'UI Back Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-back-01.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_click_01', label: 'UI Click Crisp', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-click-01.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_click_04', label: 'UI Click Modern', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-click-04.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_close_01', label: 'UI Window Close', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-close-01.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_confirm_02', label: 'UI Confirm Double', category: 'UI & Interface SFX', subCat: 'youtube', durationSec: 0.56, assetUrl: '/assets/sfx/kenney-confirm-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_drop_02', label: 'Bubble Drop Soft', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-drop-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_error_02', label: 'Alert Error Buzz', category: 'UI & Interface SFX', subCat: 'meme', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-error-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_error_06', label: 'Wrong Answer Tone', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.52, assetUrl: '/assets/sfx/kenney-error-06.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_glass_03', label: 'Crystal Glass Ping', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-glass-03.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_max_04', label: 'Zoom Maximize Pop', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.43, assetUrl: '/assets/sfx/kenney-max-04.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_min_04', label: 'Zoom Minimize Pop', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.43, assetUrl: '/assets/sfx/kenney-min-04.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_open_02', label: 'Menu Open Swoosh', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.32, assetUrl: '/assets/sfx/kenney-open-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_pluck_01', label: 'String Pluck Notification', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-pluck-01.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_question_02', label: 'Quiz Question Tone', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.34, assetUrl: '/assets/sfx/kenney-question-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_scratch_02', label: 'Vinyl Scratch Brief', category: 'UI & Interface SFX', subCat: 'meme', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-scratch-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_select_03', label: 'Cursor Select Ding', category: 'UI & Interface SFX', subCat: 'youtube', durationSec: 0.38, assetUrl: '/assets/sfx/kenney-select-03.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_switch_04', label: 'Mechanical Switch Snap', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.5, assetUrl: '/assets/sfx/kenney-switch-04.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_tick_01', label: 'Clock Tick Sharp', category: 'UI & Interface SFX', subCat: 'youtube', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-tick-01.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_toggle_02', label: 'Soft UI Toggle', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-toggle-02.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },
  { id: 'kenney_bong_01', label: 'Deep Gong Bell', category: 'UI & Interface SFX', subCat: 'sfx', durationSec: 0.2, assetUrl: '/assets/sfx/kenney-bong-01.mp3', peakOffsetSec: 0.06, defaultLufsDb: -14, isRealAudio: true },

  // BGM — NHẠC NỀN STUDIO (8-BAR EVOLVING CHORD PROGRESSIONS)
  { id: 'bgm_lofi', label: 'BGM Lo-Fi Chill Quán Cà Phê', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 12.0, defaultLufsDb: -20 },
  { id: 'bgm_phonk', label: 'BGM Drift Phonk Bass Căng (TikTok)', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 10.0, defaultLufsDb: -18 },
  { id: 'bgm_cinematic', label: 'BGM Điện Ảnh Hùng Tráng (Epic Trailer)', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 12.0, defaultLufsDb: -18 },
  { id: 'bgm_upbeat', label: 'BGM Vlog Du Lịch Tươi Sáng', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 11.0, defaultLufsDb: -19 },
  { id: 'bgm_cyber', label: 'BGM Cyberpunk Synthwave 2077', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 12.0, defaultLufsDb: -19 },
  { id: 'bgm_corporate', label: 'BGM Công Nghệ & Review Sản Phẩm', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 11.0, defaultLufsDb: -21 },
  { id: 'bgm_piano', label: 'BGM Piano Cảm Xúc Sâu Lắng', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 12.0, defaultLufsDb: -21 },
  { id: 'bgm_trap', label: 'BGM Trap Beat Năng Động (Shorts/Reels)', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 10.5, defaultLufsDb: -18 },
  { id: 'bgm_acoustic', label: 'BGM Acoustic Guitar Nhẹ Nhàng (Vlog)', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 12.0, defaultLufsDb: -21 },
  { id: 'bgm_podcast', label: 'BGM Podcast Trò Chuyện Ấm Áp', category: 'Nhạc nền BGM', subCat: 'bgm', durationSec: 12.0, defaultLufsDb: -23 },
];

// Deterministic pseudo-random noise helper so every synthesis is reproducible and crisp
function fastNoise(idx: number): number {
  const x = Math.sin(idx * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

export function synthesizeSamples(
  type: SfxPresetType,
  sampleRate: number,
  duration: number,
  variationSeed: number = 0
): Float32Array {
  const safeRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.floor(sampleRate) : 24000;
  const safeDuration = Number.isFinite(duration) ? Math.max(0.01, duration) : 1.0;
  const numSamples = Math.max(1, Math.floor(safeRate * safeDuration));
  const out = new Float32Array(numSamples);

  // Subtle natural pitch & timbre jitter across repeated triggers (eliminates robotic uniformity)
  const seedMod = variationSeed % 7;
  const pitchRatio = variationSeed === 0 ? 1 : 0.96 + seedMod * 0.014;

  // Pre-track phase accumulators for smooth FM / pitch sweeps
  let phase1 = 0;
  let lpState = 0;
  let bpState = 0;
  const roomDelaySamples = Math.max(120, Math.round(safeRate * 0.028));
  const roomBuf = new Float32Array(roomDelaySamples);
  let roomIdx = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / safeRate;
    const progress = t / safeDuration;
    let s = 0;

    if (type === 'beep') {
      const env = t < 0.01 ? t / 0.01 : t > safeDuration - 0.04 ? Math.max(0, (safeDuration - t) / 0.04) : 1;
      s = Math.sin(2 * Math.PI * 1000 * t) * 0.65 * env;
    } else if (type === 'ding') {
      const env = Math.exp(-t * 4.5);
      s = (Math.sin(2 * Math.PI * 1318.5 * t) * 0.7 + Math.sin(2 * Math.PI * 2637 * t) * 0.25) * env;
    } else if (type === 'youtube_subscribe_bell') {
      if (t < 0.14) {
        const e = Math.exp(-t * 25);
        s = fastNoise(i) * 0.25 * e + Math.sin(2 * Math.PI * 520 * t) * 0.4 * e;
      } else {
        const dt = t - 0.14;
        const f = dt < 0.18 ? 1567.98 : 2093.0;
        const e = Math.exp(-(dt % 0.18) * 6);
        s = (Math.sin(2 * Math.PI * f * dt) * 0.65 + Math.sin(2 * Math.PI * f * 2 * dt) * 0.2) * e;
      }
    } else if (type === 'youtube_like_pop') {
      const freq = 360 + 780 * Math.min(1, t / 0.14);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const e = Math.exp(-t * 14);
      s = Math.sin(phase1) * 0.75 * e;
    } else if (type === 'notification_ig') {
      const n1 = t < 0.14 ? Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 12) : 0;
      const n2 = t >= 0.11 ? Math.sin(2 * Math.PI * 1318.5 * (t - 0.11)) * Math.exp(-(t - 0.11) * 8) : 0;
      s = (n1 + n2) * 0.6;
    } else if (type === 'cash_register') {
      const drawer = t < 0.12 ? fastNoise(i) * Math.exp(-t * 20) * 0.35 : 0;
      const b1 = t >= 0.12 ? Math.sin(2 * Math.PI * 1975.5 * (t - 0.12)) * Math.exp(-(t - 0.12) * 7) * 0.55 : 0;
      const b2 = t >= 0.22 ? Math.sin(2 * Math.PI * 2637.0 * (t - 0.22)) * Math.exp(-(t - 0.22) * 5) * 0.55 : 0;
      s = drawer + b1 + b2;
    } else if (type === 'victory_chime') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const idx = Math.min(3, Math.floor(t / 0.14));
      const dt = t - idx * 0.14;
      const freq = notes[idx];
      const e = idx === 3 ? Math.exp(-dt * 3) : Math.exp(-dt * 9);
      s = (Math.sin(2 * Math.PI * freq * dt) * 0.6 + Math.sin(2 * Math.PI * freq * 1.5 * dt) * 0.2) * e;
    } else if (type === 'pop_bubble') {
      const freq = 260 + 920 * Math.pow(Math.min(1, t / 0.12), 1.5);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      s = Math.sin(phase1) * Math.exp(-t * 16) * 0.75;
    } else if (type === 'mouse_click') {
      const click1 = t < 0.03 ? fastNoise(i) * Math.exp(-t * 140) * 0.7 + Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-t * 120) * 0.5 : 0;
      const click2 = t >= 0.12 && t < 0.16 ? fastNoise(i) * Math.exp(-(t - 0.12) * 140) * 0.7 + Math.sin(2 * Math.PI * 2100 * (t - 0.12)) * Math.exp(-(t - 0.12) * 120) * 0.5 : 0;
      s = click1 + click2;
    } else if (type === 'camera_shutter') {
      const s1 = t < 0.05 ? fastNoise(i) * Math.exp(-t * 60) * 0.75 : 0;
      const s2 = t >= 0.08 && t < 0.16 ? fastNoise(i) * Math.exp(-(t - 0.08) * 45) * 0.65 + Math.sin(2 * Math.PI * 900 * (t - 0.08)) * Math.exp(-(t - 0.08) * 60) * 0.3 : 0;
      s = s1 + s2;
    } else if (type === 'keyboard_type') {
      const slot = Math.floor(t / 0.11);
      const dt = t - slot * 0.11;
      if (dt < 0.03 && slot < 12) {
        const pitch = 1100 + ((slot * 211) % 700);
        s = (fastNoise(i) * 0.55 + Math.sin(2 * Math.PI * pitch * dt) * 0.45) * Math.exp(-dt * 110);
      }
    } else if (type === 'timer_tick') {
      const beat = Math.floor(t / 0.4);
      const dt = t - beat * 0.4;
      if (dt < 0.06) {
        const pitch = beat % 2 === 0 ? 1400 : 1050;
        s = Math.sin(2 * Math.PI * pitch * dt) * Math.exp(-dt * 70) * 0.65;
      }
    } else if (type === 'bassdrop') {
      const freq = 135 * Math.exp(-t * 4.5) + 32;
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const dist = Math.tanh(Math.sin(phase1) * 2.2);
      s = dist * Math.exp(-t * 1.9) * 0.85;
    } else if (type === 'meme_laugh_chuckle') {
      // Rhythmic "ha-ha-ha-ha" formant bursts descending slightly
      const pulse = Math.floor(t / 0.17);
      const dt = t - pulse * 0.17;
      if (pulse < 6 && dt < 0.12) {
        const f0 = 260 - pulse * 14 - dt * 120;
        const mod = Math.sin(2 * Math.PI * f0 * dt) + 0.5 * Math.sin(2 * Math.PI * f0 * 2.1 * dt);
        const env = Math.sin((Math.PI * dt) / 0.12);
        s = mod * env * 0.42;
      }
    } else if (type === 'meme_laugh_crowd') {
      // Dense chorus laughter bursts
      const burst = Math.sin(2 * Math.PI * 5.2 * t) > -0.2 ? 1 : 0.25;
      const noise = fastNoise(i) * 0.45;
      lpState = lpState * 0.82 + noise * 0.18;
      const formant = Math.sin(2 * Math.PI * (340 + 40 * Math.sin(2 * Math.PI * 6 * t)) * t) * 0.3;
      s = (lpState * 2.1 + formant) * burst * Math.sin(Math.PI * progress) * 0.7;
    } else if (type === 'meme_bruh') {
      const freq = 145 - 55 * Math.min(1, t / 0.6);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const saw = ((phase1 / (2 * Math.PI)) % 1) * 2 - 1;
      lpState = lpState * 0.88 + saw * 0.12;
      const env = t < 0.04 ? t / 0.04 : Math.exp(-t * 2.8);
      s = lpState * 1.6 * env;
    } else if (type === 'meme_bonk') {
      const freq = 520 * Math.exp(-t * 12) + 180;
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const env = Math.exp(-t * 11);
      s = (Math.sin(phase1) * 0.75 + Math.sin(phase1 * 2.4) * 0.25) * env;
    } else if (type === 'meme_rimshot') {
      if (t < 0.16) {
        s = (fastNoise(i) * 0.5 + Math.sin(2 * Math.PI * 190 * t) * 0.5) * Math.exp(-t * 24);
      } else if (t >= 0.18 && t < 0.34) {
        const dt = t - 0.18;
        s = (fastNoise(i) * 0.55 + Math.sin(2 * Math.PI * 220 * dt) * 0.45) * Math.exp(-dt * 24);
      } else if (t >= 0.36) {
        const dt = t - 0.36;
        s = fastNoise(i) * Math.exp(-dt * 3.8) * 0.6;
      }
    } else if (type === 'meme_sad_trombone') {
      const freqs = [233.08, 220.0, 207.65, 196.0];
      const idx = t < 0.4 ? 0 : t < 0.8 ? 1 : t < 1.2 ? 2 : 3;
      const segStart = idx * 0.4;
      const dt = t - segStart;
      const vibrato = idx === 3 ? Math.sin(2 * Math.PI * 5.5 * dt) * 8 - dt * 28 : 0;
      const freq = freqs[idx] + vibrato;
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const brass = Math.sin(phase1) * 0.6 + Math.sin(phase1 * 2) * 0.3 + Math.sin(phase1 * 3) * 0.15;
      const env = idx === 3 ? Math.exp(-dt * 1.8) : Math.sin(Math.min(1, dt / 0.36) * Math.PI);
      s = brass * env * 0.55;
    } else if (type === 'meme_crickets') {
      const cycle = t % 0.6;
      if (cycle < 0.24) {
        const chirp = (cycle % 0.06) < 0.035 ? 1 : 0;
        s = Math.sin(2 * Math.PI * 4200 * t) * chirp * 0.35;
      }
    } else if (type === 'wrong_buzzer') {
      const saw1 = ((t * 110) % 1) * 2 - 1;
      const saw2 = ((t * 116) % 1) * 2 - 1;
      const env = t < 0.02 ? t / 0.02 : Math.exp(-t * 2.5);
      s = (saw1 + saw2) * 0.35 * env;
    } else if (type === 'funny_boing') {
      const freq = 280 + 180 * Math.sin(2 * Math.PI * 7.5 * t) * Math.exp(-t * 2.2);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      s = Math.sin(phase1) * Math.exp(-t * 2.8) * 0.7;
    } else if (type === 'horn_air') {
      const pulse = t < 0.2 ? 1 : t < 0.28 ? 0.1 : t < 0.48 ? 1 : t < 0.56 ? 0.1 : 1;
      const s1 = ((t * 440) % 1) * 2 - 1;
      const s2 = ((t * 554.37) % 1) * 2 - 1;
      const s3 = ((t * 443) % 1) * 2 - 1;
      s = (s1 + s2 + s3) * 0.24 * pulse * Math.exp(-t * 1.2);
    } else if (type === 'record_scratch') {
      const scrub = Math.sin(2 * Math.PI * 9 * t) * 420 + 620;
      phase1 += (2 * Math.PI * Math.max(80, scrub)) / sampleRate;
      s = (Math.sin(phase1) * 0.6 + fastNoise(i) * 0.25) * Math.exp(-t * 2.2);
    } else if (type === 'crowd_cheer') {
      const n = fastNoise(i);
      bpState = bpState * 0.78 + n * 0.22;
      const clap = Math.sin(2 * Math.PI * 14 * t) > 0.3 ? 1.3 : 0.7;
      s = bpState * 2.0 * clap * Math.sin(Math.PI * progress) * 0.65;
    } else if (type === 'dramatic_dun') {
      const idx = t < 0.35 ? 0 : t < 0.7 ? 1 : 2;
      const dt = t - idx * 0.35;
      const freqs = [110, 103.83, 98.0];
      const f = freqs[idx];
      const saw = ((dt * f) % 1) * 2 - 1;
      const env = idx === 2 ? Math.exp(-dt * 2.2) : Math.exp(-dt * 6);
      s = (saw * 0.45 + Math.sin(2 * Math.PI * f * dt) * 0.45) * env;
    } else if (type === 'sword_slash') {
      const ring = Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-t * 9) * 0.35;
      const slash = fastNoise(i) * Math.exp(-t * 14) * 0.65;
      s = ring + slash;
    } else if (type === 'glitch_cyber') {
      const step = Math.floor(t * 24);
      const freq = 180 + ((step * 373) % 1400);
      const sq = Math.sin(2 * Math.PI * freq * t) >= 0 ? 0.5 : -0.5;
      s = (sq * 0.6 + fastNoise(i) * 0.3) * (1 - progress * 0.7);
    } else if (type === 'suspense_riser') {
      const freq = 110 + 950 * Math.pow(progress, 2);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      s = (Math.sin(phase1) * 0.5 + fastNoise(i) * 0.3 * progress) * Math.min(1, progress * 1.4);
    } else if (type === 'hook_sub_impact') {
      const freq = 180 * Math.exp(-t * 9) + 36;
      phase1 += (2 * Math.PI * freq) / sampleRate;
      const boom = Math.sin(phase1) * Math.exp(-t * 2.3) * 0.85;
      const crack = t < 0.08 ? fastNoise(i) * Math.exp(-t * 35) * 0.5 : 0;
      s = boom + crack;
    } else if (type === 'hook_reverse_cymbal') {
      const swell = Math.pow(progress, 2.6);
      const shimmer = fastNoise(i) * 0.6 + Math.sin(2 * Math.PI * 3200 * t) * 0.15;
      s = shimmer * swell * (t > duration - 0.12 ? Math.exp(-(t - (duration - 0.12)) * 20) : 1);
    } else if (type === 'hook_heartbeat') {
      const cyc = t % 0.85;
      const lub = cyc < 0.14 ? Math.sin(2 * Math.PI * 58 * cyc) * Math.exp(-cyc * 22) : 0;
      const dub = cyc >= 0.2 && cyc < 0.36 ? Math.sin(2 * Math.PI * 48 * (cyc - 0.2)) * Math.exp(-(cyc - 0.2) * 20) : 0;
      s = (lub + dub) * 0.9;
    } else if (type === 'hook_siren') {
      const freq = 620 + 280 * Math.sin(2 * Math.PI * 2.5 * t);
      phase1 += (2 * Math.PI * freq) / sampleRate;
      s = Math.sin(phase1) * 0.55 * (1 - progress * 0.3);
    } else if (type === 'swish_fast' || type === 'whoosh') {
      const peak = type === 'swish_fast' ? 0.25 : 0.45;
      const env = Math.exp(-Math.pow((progress - peak) * 3.4, 2));
      const n = fastNoise(i);
      lpState = lpState * 0.72 + n * 0.28;
      s = lpState * 1.9 * env;
    } else if (type.startsWith('bgm_')) {
      // Non-repeating 8-bar evolving studio BGM engine (A/B section harmony + counter-melody + room tail)
      const beatLen =
        type === 'bgm_phonk' || type === 'bgm_trap'
          ? 0.42
          : type === 'bgm_cyber' || type === 'bgm_upbeat'
          ? 0.48
          : 0.58;
      const beatIdx = Math.floor(t / beatLen);
      const dt = t - beatIdx * beatLen;
      const barIdx = Math.floor(beatIdx / 4) % 8; // 8-bar phrase so motif does not loop rigidly every bar
      const chordIdx = barIdx % 4;
      const isSectionB = barIdx >= 4;

      const progA =
        type === 'bgm_phonk'
          ? [130.81, 155.56, 116.54, 130.81]
          : type === 'bgm_cinematic'
          ? [110.0, 87.31, 98.0, 110.0]
          : type === 'bgm_piano' || type === 'bgm_acoustic'
          ? [261.63, 220.0, 174.61, 196.0]
          : type === 'bgm_cyber'
          ? [146.83, 174.61, 196.0, 220.0]
          : [220.0, 174.61, 261.63, 196.0];
      const progB =
        type === 'bgm_piano' || type === 'bgm_acoustic'
          ? [293.66, 246.94, 196.0, 261.63]
          : [progA[0] * 1.122, progA[1] * 1.122, progA[2], progA[3] * 1.059];

      const root = (isSectionB ? progB[chordIdx] : progA[chordIdx]) * pitchRatio;
      const groove = (beatIdx % 4 === 0 || beatIdx % 4 === 2) || (isSectionB && beatIdx % 4 === 3);
      const kick =
        (type === 'bgm_phonk' || type === 'bgm_trap' || type === 'bgm_cyber' || type === 'bgm_upbeat') &&
        groove &&
        dt < 0.14
          ? Math.sin(2 * Math.PI * (112 * Math.exp(-dt * 24) + 38) * dt) * Math.exp(-dt * 15) * 0.48
          : 0;
      const hat =
        (type === 'bgm_trap' || type === 'bgm_phonk' || type === 'bgm_cyber') &&
        (dt % (beatLen / 2)) < 0.028
          ? fastNoise(i + seedMod * 37) * 0.11 * (beatIdx % 2 === 0 ? 1 : 0.65)
          : 0;

      // Warm detuned harmonic voicing + passing tone melody
      const filterSwirl = 0.72 + 0.28 * Math.sin(2 * Math.PI * (t / Math.max(2, duration)));
      const pad =
        (Math.sin(2 * Math.PI * root * t) * 0.55 +
          Math.sin(2 * Math.PI * root * 1.498 * t) * 0.35 +
          Math.sin(2 * Math.PI * root * (isSectionB ? 1.189 : 1.2599) * t) * 0.25) *
        0.15 *
        filterSwirl;

      const scaleMultipliers = isSectionB ? [2, 2.5, 3, 2.25] : [2, 2.25, 2.67, 3];
      const melodyMul = scaleMultipliers[(beatIdx + barIdx) % scaleMultipliers.length];
      const arpFreq = root * melodyMul;
      const arp = Math.sin(2 * Math.PI * arpFreq * t) * Math.exp(-dt * 5.8) * 0.2;

      const dry = kick + hat + pad + arp;
      const wet = roomBuf[roomIdx] * 0.22;
      roomBuf[roomIdx] = dry * 0.65 + roomBuf[roomIdx] * 0.32;
      roomIdx = (roomIdx + 1) % roomDelaySamples;

      const fade = t < 0.15 ? t / 0.15 : t > duration - 0.35 ? Math.max(0, (duration - t) / 0.35) : 1;
      s = (dry + wet) * fade;
    } else {
      const env = Math.sin(Math.PI * progress);
      s = fastNoise(i + seedMod * 19) * 0.45 * env;
    }

    out[i] = Math.max(-0.98, Math.min(0.98, s));
  }

  return out;
}

/**
 * Sound cue timing & LUFS mix constants aligned with AnimationStudio reference levels.
 */
export const SOUND_CUE_DEFAULTS = {
  targetMasterLufs: -14,
  sfxGainDb: -9,
  musicBedGainDb: -22,
  minSpeechGapSec: 0.25,
};

/**
 * Computes exact timeline startTime for an SFX so its transient peak (rather than silent lead-in onset)
 * aligns squarely with a visual cut or animation impact frame.
 */
export function alignSfxStartToImpactTime(
  impactTimeSec: number,
  item: Pick<SfxLibraryItem, 'peakOffsetSec'>
): number {
  const peakOffset = Math.max(0, item.peakOffsetSec ?? 0);
  return Math.max(0, Number((impactTimeSec - peakOffset).toFixed(3)));
}

export interface AudioDspOptions {
  noiseReduction?: boolean;
  enhanceVoice?: boolean;
  loudnessNormalize?: boolean;
  normalizeLoudness?: boolean;
  loudnessTargetLufs?: -14 | -16 | -23;
  eqLowDb?: number;
  eqMidDb?: number;
  eqHighDb?: number;
  vocalIsolation?: 'none' | 'off' | 'keep_vocal' | 'remove_vocal';
  voiceEffect?: 'none' | 'chipmunk' | 'robot' | 'deep' | 'echo' | 'megaphone';
  voiceChanger?: 'none' | 'chipmunk' | 'robot' | 'deep' | 'echo' | 'megaphone';
}

export const AUDIO_EQ_PRESETS: Array<{
  id: 'flat' | 'podcast' | 'broadcast' | 'bass_boost' | 'treble_air';
  label: string;
  lowDb: number;
  midDb: number;
  highDb: number;
}> = [
  { id: 'flat', label: 'Mặc định (Flat)', lowDb: 0, midDb: 0, highDb: 0 },
  { id: 'podcast', label: 'Podcast Rõ Giọng', lowDb: -3, midDb: 4, highDb: 2 },
  { id: 'broadcast', label: 'Phát Thanh (Warm)', lowDb: 4, midDb: 2, highDb: 3 },
  { id: 'bass_boost', label: 'Trầm Mạnh (Bass+)', lowDb: 7, midDb: -1, highDb: 1 },
  { id: 'treble_air', label: 'Sáng Trong (Air+)', lowDb: -2, midDb: 1, highDb: 6 },
];

/**
 * Shared Web Audio DSP chain usable on both real-time AudioContext and OfflineAudioContext.
 * Connects inputNode -> requested DSP filters/effects -> outputNode.
 */
export function connectAudioDspChain(
  ctx: BaseAudioContext,
  inputNode: AudioNode,
  outputNode: AudioNode,
  opts: AudioDspOptions
): { cleanup?: () => void } {
  let tail: AudioNode = inputNode;
  const createdOscs: OscillatorNode[] = [];
  const createdNodes: AudioNode[] = [];
  const track = <T extends AudioNode>(node: T): T => {
    createdNodes.push(node);
    return node;
  };

  if (opts.noiseReduction) {
    const hp = track(ctx.createBiquadFilter());
    hp.type = 'highpass';
    hp.frequency.value = 95;
    const lp = track(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 8200;
    tail.connect(hp);
    hp.connect(lp);
    tail = lp;
  }

  if (opts.enhanceVoice) {
    const hp = track(ctx.createBiquadFilter());
    hp.type = 'highpass';
    hp.frequency.value = 115;
    const presence = track(ctx.createBiquadFilter());
    presence.type = 'peaking';
    presence.frequency.value = 2800;
    presence.Q.value = 1.1;
    presence.gain.value = 5.5;
    tail.connect(hp);
    hp.connect(presence);
    tail = presence;
  }

  if (opts.vocalIsolation === 'keep_vocal') {
    const bp = track(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 0.65;
    tail.connect(bp);
    tail = bp;
  } else if (opts.vocalIsolation === 'remove_vocal') {
    const notch = track(ctx.createBiquadFilter());
    notch.type = 'notch';
    notch.frequency.value = 1200;
    notch.Q.value = 0.8;
    tail.connect(notch);
    tail = notch;
  }

  const eqLow = Math.max(-12, Math.min(12, opts.eqLowDb ?? 0));
  if (Math.abs(eqLow) >= 0.25) {
    const lowFilter = track(ctx.createBiquadFilter());
    lowFilter.type = 'lowshelf';
    lowFilter.frequency.value = 120;
    lowFilter.gain.value = eqLow;
    tail.connect(lowFilter);
    tail = lowFilter;
  }

  const eqMid = Math.max(-12, Math.min(12, opts.eqMidDb ?? 0));
  if (Math.abs(eqMid) >= 0.25) {
    const midFilter = track(ctx.createBiquadFilter());
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 1.0;
    midFilter.gain.value = eqMid;
    tail.connect(midFilter);
    tail = midFilter;
  }

  const eqHigh = Math.max(-12, Math.min(12, opts.eqHighDb ?? 0));
  if (Math.abs(eqHigh) >= 0.25) {
    const highFilter = track(ctx.createBiquadFilter());
    highFilter.type = 'highshelf';
    highFilter.frequency.value = 6000;
    highFilter.gain.value = eqHigh;
    tail.connect(highFilter);
    tail = highFilter;
  }

  const vFx = (opts.voiceEffect || opts.voiceChanger || 'none') as string;
  if (vFx === 'chipmunk') {
    const bright = track(ctx.createBiquadFilter());
    bright.type = 'highshelf';
    bright.frequency.value = 1400;
    bright.gain.value = 8;
    tail.connect(bright);
    tail = bright;
  } else if (vFx === 'deep') {
    const bass = track(ctx.createBiquadFilter());
    bass.type = 'lowshelf';
    bass.frequency.value = 190;
    bass.gain.value = 8.5;
    const lp = track(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    tail.connect(bass);
    bass.connect(lp);
    tail = lp;
  } else if (vFx === 'robot') {
    const bp = track(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.value = 720;
    bp.Q.value = 2.5;
    const modGain = track(ctx.createGain());
    modGain.gain.value = 0.65;
    const lfo = ctx.createOscillator();
    lfo.type = 'sawtooth';
    lfo.frequency.value = 46;
    const lfoDepth = track(ctx.createGain());
    lfoDepth.gain.value = 0.35;
    lfo.connect(lfoDepth);
    lfoDepth.connect(modGain.gain);
    lfo.start();
    createdOscs.push(lfo);
    tail.connect(bp);
    bp.connect(modGain);
    tail = modGain;
  } else if (vFx === 'megaphone') {
    const bp = track(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.value = 1650;
    bp.Q.value = 1.8;
    const shaper = track(ctx.createWaveShaper());
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = Math.tanh(x * 3.5);
    }
    shaper.curve = curve;
    tail.connect(bp);
    bp.connect(shaper);
    tail = shaper;
  } else if (vFx === 'echo') {
    const delay = track(ctx.createDelay(1.0));
    delay.delayTime.value = 0.24;
    const feedback = track(ctx.createGain());
    feedback.gain.value = 0.38;
    const wetMix = track(ctx.createGain());
    wetMix.gain.value = 1.0;
    tail.connect(wetMix);
    tail.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wetMix);
    tail = wetMix;
  }

  if (opts.loudnessNormalize || opts.normalizeLoudness) {
    const targetLufs = opts.loudnessTargetLufs ?? -14;
    const comp = track(ctx.createDynamicsCompressor());
    comp.threshold.value = targetLufs;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.16;
    const makeup = track(ctx.createGain());
    const rawGain = Math.pow(10, (targetLufs - -16) / 20) * 1.15;
    makeup.gain.value = Math.max(0.45, Math.min(1.6, rawGain));
    tail.connect(comp);
    comp.connect(makeup);
    tail = makeup;
  }

  tail.connect(outputNode);
  return {
    cleanup: () => {
      createdOscs.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // Ignore
        }
      });
      createdNodes.forEach((node) => {
        try {
          node.disconnect();
        } catch {
          // Ignore
        }
      });
    },
  };
}

/**
 * Encode a stereo/mono AudioBuffer into a downloadable 16-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const length = audioBuffer.length;
  const blockAlign = numChannels * 2;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
  let offset = 44;
  for (let i = 0; i < length; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

class WebAudioEngine {
  private ctx: AudioContext | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private analyser: AnalyserNode | null = null;
  private meterBytes: Uint8Array<ArrayBuffer> | null = null;
  private latestExternalPeakPct: number = 0;
  private latestExternalPeakTs: number = 0;

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.dest = null;
      this.analyser = null;
      this.meterBytes = null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.meterBytes = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    return this.ctx;
  }

  public reportExternalAudioLevel(levelPct: number): void {
    this.latestExternalPeakPct = Math.max(0, Math.min(100, levelPct));
    this.latestExternalPeakTs = Date.now();
  }

  public getRealtimeMeterLevels(): { leftPct: number; rightPct: number } {
    if (this.analyser && this.meterBytes) {
      try {
        this.analyser.getByteTimeDomainData(this.meterBytes);
        let sumSqL = 0;
        let sumSqR = 0;
        const half = Math.max(1, Math.floor(this.meterBytes.length / 2));
        for (let i = 0; i < this.meterBytes.length; i++) {
          const norm = (this.meterBytes[i] - 128) / 128;
          if (i < half) sumSqL += norm * norm;
          else sumSqR += norm * norm;
        }
        const rmsL = Math.sqrt(sumSqL / half);
        const rmsR = Math.sqrt(sumSqR / Math.max(1, this.meterBytes.length - half));
        const pctL = Math.min(100, Math.round(rmsL * 320));
        const pctR = Math.min(100, Math.round(rmsR * 320));
        if (pctL > 1 || pctR > 1) {
          return { leftPct: pctL, rightPct: pctR };
        }
      } catch {
        // Fallback to external clip level
      }
    }
    if (Date.now() - this.latestExternalPeakTs < 450 && this.latestExternalPeakPct > 0) {
      const l = Math.round(this.latestExternalPeakPct);
      const r = Math.max(0, Math.min(100, Math.round(this.latestExternalPeakPct * 0.94)));
      return { leftPct: l, rightPct: r };
    }
    return { leftPct: 0, rightPct: 0 };
  }

  public getAudioStream(): MediaStream | null {
    try {
      const ctx = this.ensureContext();
      if (!this.dest) {
        this.dest = ctx.createMediaStreamDestination();
      }
      return this.dest.stream;
    } catch {
      return null;
    }
  }

  public startExportAudioKeepAlive(): () => void {
    try {
      const ctx = this.ensureContext();
      if (!this.dest) {
        this.dest = ctx.createMediaStreamDestination();
      }
      const osc = ctx.createOscillator();
      const silentGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      silentGain.gain.setValueAtTime(0.00001, ctx.currentTime);
      osc.connect(silentGain);
      silentGain.connect(this.dest);
      osc.start();
      return () => {
        try {
          osc.stop();
          osc.disconnect();
          silentGain.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return () => {};
    }
  }

  private sfxBlobUrlCache = new Map<string, string>();
  private decodedBufferCache = new Map<string, AudioBuffer>();
  private activeSfxSource: AudioBufferSourceNode | null = null;
  private activeSfxGain: GainNode | null = null;
  private triggerVariationCounter = 0;
  private previewRequestId = 0;
  private previewAbortController: AbortController | null = null;
  private activePreviewEndedCallback: (() => void) | null = null;

  public stopSfxPreview(): void {
    this.previewRequestId++;
    if (this.previewAbortController) {
      try {
        this.previewAbortController.abort();
      } catch {
        // Ignore abort errors
      }
      this.previewAbortController = null;
    }
    if (this.activeSfxSource) {
      try {
        this.activeSfxSource.onended = null;
        this.activeSfxSource.stop();
        this.activeSfxSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.activeSfxSource = null;
    }
    if (this.activeSfxGain) {
      try {
        this.activeSfxGain.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.activeSfxGain = null;
    }
    if (this.activePreviewEndedCallback) {
      const cb = this.activePreviewEndedCallback;
      this.activePreviewEndedCallback = null;
      try {
        cb();
      } catch {
        // Ignore UI callback error
      }
    }
  }

  private playAudioBuffer(
    ctx: AudioContext,
    buf: AudioBuffer,
    volumeRatioOrPercent: number,
    onEnded?: () => void
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    this.activeSfxSource = src;
    this.activePreviewEndedCallback = onEnded || null;
    const gain = ctx.createGain();
    this.activeSfxGain = gain;
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      if (this.activeSfxGain === gain) {
        this.activeSfxGain = null;
      }
      if (this.activeSfxSource === src) {
        this.activeSfxSource = null;
        const cb = this.activePreviewEndedCallback;
        this.activePreviewEndedCallback = null;
        if (cb) cb();
      }
    };
    const safeVol = Number.isFinite(volumeRatioOrPercent) ? volumeRatioOrPercent : 1;
    const normalized = safeVol > 2 ? safeVol / 100 : safeVol;
    gain.gain.setValueAtTime(Math.max(0, Math.min(2, normalized)) * 0.8, ctx.currentTime);

    src.connect(gain);
    gain.connect(ctx.destination);
    if (this.analyser) {
      gain.connect(this.analyser);
    }
    if (this.dest) {
      gain.connect(this.dest);
    }
    src.start(ctx.currentTime);
  }

  public playSfx(
    type: SfxPresetType,
    volumeRatioOrPercent: number = 1,
    directAssetUrl?: string,
    onEnded?: () => void
  ): void {
    try {
      this.stopSfxPreview();
      const requestId = this.previewRequestId;
      const ctx = this.ensureContext();
      const item = SFX_LIBRARY.find((s) => s.id === type);
      const assetUrl = directAssetUrl || item?.assetUrl;

      if (assetUrl) {
        const cachedBuf = this.decodedBufferCache.get(assetUrl);
        if (cachedBuf) {
          this.playAudioBuffer(ctx, cachedBuf, volumeRatioOrPercent, onEnded);
          return;
        }
        if (typeof fetch === 'function') {
          const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
          this.previewAbortController = ac;
          this.activePreviewEndedCallback = onEnded || null;
          fetch(assetUrl, ac ? { signal: ac.signal } : undefined)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP error'))))
            .then((ab) => ctx.decodeAudioData(ab))
            .then((decoded) => {
              this.decodedBufferCache.set(assetUrl, decoded);
              if (this.previewRequestId !== requestId) return;
              this.playAudioBuffer(ctx, decoded, volumeRatioOrPercent, onEnded);
            })
            .catch(() => {
              if (this.previewRequestId !== requestId) return;
              // Fallback to synthesized buffer if fetch/decode fails (ignore intentional aborts)
              try {
                const rawDur = item && Number.isFinite(item.durationSec) ? item.durationSec : 1.0;
                const previewDur = Math.min(4.0, Math.max(0.45, rawDur));
                const sr = 24000;
                const samples = synthesizeSamples(type, sr, previewDur, ++this.triggerVariationCounter);
                const audioBuf = ctx.createBuffer(1, samples.length, sr);
                audioBuf.getChannelData(0).set(samples);
                this.playAudioBuffer(ctx, audioBuf, volumeRatioOrPercent, onEnded);
              } catch {
                // Ignore synth fallback errors
              }
            });
          return;
        }
      }

      const rawDur = item && Number.isFinite(item.durationSec) ? item.durationSec : 1.0;
      const previewDur = Math.min(4.5, Math.max(0.45, rawDur));
      const sampleRate = 24000;
      const samples = synthesizeSamples(type, sampleRate, previewDur, ++this.triggerVariationCounter);
      const audioBuf = ctx.createBuffer(1, samples.length, sampleRate);
      audioBuf.getChannelData(0).set(samples);
      this.playAudioBuffer(ctx, audioBuf, volumeRatioOrPercent, onEnded);
    } catch {
      // Ignore audio errors if blocked by autoplay policy
    }
  }

  public generateSfxWavBlobUrl(type: SfxPresetType): string {
    const item = SFX_LIBRARY.find((s) => s.id === type);
    if (item?.assetUrl) {
      return item.assetUrl;
    }
    const cached = this.sfxBlobUrlCache.get(type);
    if (cached) return cached;
    const sampleRate = 24000;
    const rawDur = item && Number.isFinite(item.durationSec) ? item.durationSec : 1.0;
    const duration = Math.min(12.0, Math.max(0.45, rawDur));
    const samples = synthesizeSamples(type, sampleRate, duration, ++this.triggerVariationCounter);
    const numSamples = samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);

    const writeStr = (offset: number, s: string) => {
      for (let i = 0; i < s.length; i++) {
        view.setUint8(offset + i, s.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);

    for (let i = 0; i < numSamples; i++) {
      view.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, samples[i] * 32767)), true);
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    this.sfxBlobUrlCache.set(type, url);
    return url;
  }
}

export const webAudioEngine = new WebAudioEngine();
