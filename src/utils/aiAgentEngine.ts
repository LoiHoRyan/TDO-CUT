/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import {
  FACE_ICON_STICKERS,
  GRAPHIC_BADGE_STICKERS,
  TREND_EMOJI_STICKERS,
  WORLD_FLAG_STICKERS,
  allocateNonOverlappingAudioTrackIndex,
  allocateNonOverlappingTextTrackIndex,
  createDefaultClip,
  packTrackClipsContiguously,
  splitClipAtPlayhead,
  upsertKeyframePropertyAtTime,
  type FilterPresetType,
  type MotifPresetId,
  type StickerCatalogItem,
  type TimelineClip,
  type TimelineTack,
  type TransitionPresetType,
  type VisualEffectType,
} from './timelineEngine';
import { SFX_LIBRARY, SOUND_CUE_DEFAULTS, webAudioEngine, type SfxLibraryItem } from './webAudioSynthesizer';
import { MOTIF_PRESET_CATALOG } from './motifRenderer';
import { computeTimelineDiff, type TimelineDiffSummary } from './timelineDiff';
import { createSecureClientRandomToken } from './storageSafety';
import {
  GEMINI_LIVE_MODELS,
  isGeminiLiveModel,
  runGeminiLiveWithCascade,
  discoverLiveBidiModels,
} from './geminiLiveClient';
import { fetchCloudApi } from '../lib/apiBase';

export { GEMINI_LIVE_MODELS, isGeminiLiveModel, runGeminiLiveWithCascade, discoverLiveBidiModels };

export type AiProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'custom';

export interface AiProviderMeta {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  models: string[];
  placeholderKey: string;
  defaultBaseUrl: string;
  docsHint: string;
}

export const GEMINI_4_MODELS: string[] = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
];

export const GEMINI_3_MODELS: string[] = [
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-pro',
  'gemini-3.1-flash-lite',
];

export const GEMINI_MODEL_CASCADE: string[] = [
  ...GEMINI_4_MODELS,
  ...GEMINI_3_MODELS,
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

export interface GeminiModelCatalogInfo {
  id: string;
  label: string;
  role: string;
  freeTierQuota: string;
  category: 'balanced' | 'reasoning' | 'fast' | 'lite' | 'image' | 'live';
  requiresBillingOnFreeTier?: boolean;
}

export const GEMINI_MODEL_CATALOG_INFO: Record<string, GeminiModelCatalogInfo> = {
  'gemini-4-hydrogen': {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen — Cân bằng (Mặc định)',
    role: 'Chatbot AI Director, viết kịch bản, dịch phụ đề & cắt dựng thông minh hàng ngày.',
    freeTierQuota: 'Free Tier: 5 RPM · 250K TPM · 20 RPD (tự fallback sang 3.1 Flash Lite nếu hết 20 lượt/ngày)',
    category: 'balanced',
  },
  'gemini-4-neon': {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon — Tốc độ & Lập trình phức tạp',
    role: 'Tác vụ suy luận nhanh, tạo code Motif HTML/SVG phức tạp & điều phối nhiều rãnh timeline.',
    freeTierQuota: 'Free Tier: 0/0 (Cần bật Billing; nếu dùng Free Key hệ thống tự fallback sang model còn hạn mức)',
    category: 'reasoning',
    requiresBillingOnFreeTier: true,
  },
  'gemini-4-carbon': {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon — Suy luận sâu & Kiến trúc',
    role: 'Phân tích kịch bản dài, kiến trúc video nhiều cảnh & chỉnh màu/tách cảnh chuyên sâu.',
    freeTierQuota: 'Free Tier: 0/0 (Cần bật Billing; nếu dùng Free Key hệ thống tự fallback sang model còn hạn mức)',
    category: 'reasoning',
    requiresBillingOnFreeTier: true,
  },
  'gemini-3.8-flash': {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash — Flash tốc độ cao',
    role: 'Chat nhanh, nhận diện ngữ cảnh phụ đề & tạo prompt hình ảnh.',
    freeTierQuota: 'Free Tier: 5 RPM · 250K TPM · 20 RPD (nhanh chạm 20 lượt/ngày -> dễ gặp HTTP 429)',
    category: 'fast',
  },
  'gemini-3.7-flash': {
    id: 'gemini-3.7-flash',
    label: 'Gemini 3.7 Flash — Nhanh & Ổn định',
    role: 'Xử lý tác vụ dựng video & dịch thuật tốc độ cao.',
    freeTierQuota: 'Free Tier giới hạn RPD thấp — tự fallback khi vượt hạn mức',
    category: 'fast',
  },
  'gemini-3.6-flash': {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash — Flash 3.6',
    role: 'Chat trợ lý dựng phim & tóm tắt lời thoại.',
    freeTierQuota: 'Free Tier: 5 RPM · 250K TPM · 20 RPD',
    category: 'fast',
  },
  'gemini-3.5-flash': {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash — Tiêu chuẩn',
    role: 'Xử lý văn bản & phụ đề phổ thông.',
    freeTierQuota: 'Free Tier: giới hạn lượt/ngày chuẩn Flash',
    category: 'fast',
  },
  'gemini-3.5-flash-lite': {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite — Siêu nhẹ (500 RPD)',
    role: 'Nhận diện giọng nói & dịch phụ đề song ngữ số lượng lớn với chi phí/hạn mức rộng.',
    freeTierQuota: 'Free Tier: 15 RPM · 250K TPM · 500 RPD (Rất ổn định cho Key miễn phí)',
    category: 'lite',
  },
  'gemini-3.1-pro': {
    id: 'gemini-3.1-pro',
    label: 'Gemini 3.1 Pro — Suy luận chuyên sâu',
    role: 'Suy luận chuyên sâu, biên tập kịch bản dài & phân tích chi tiết.',
    freeTierQuota: 'Free Tier: 0/0 (Cần bật Billing; Key miễn phí sẽ báo 429 hoặc chuyển fallback)',
    category: 'reasoning',
    requiresBillingOnFreeTier: true,
  },
  'gemini-3.1-flash-lite': {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite — Hạn mức cao nhất Free Tier (500 RPD)',
    role: 'Khuyên dùng trên Key Free Tier: dịch phụ đề song ngữ rất chuẩn, chat mượt 500 lượt/ngày.',
    freeTierQuota: 'Free Tier: 15 RPM · 250K TPM · 500 RPD (Khuyên dùng cho tài khoản Free)',
    category: 'lite',
  },
  'gemini-2.5-pro': {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro — Suy luận ổn định',
    role: 'Model Pro thế hệ 2.5 ổn định cho kịch bản dài & phân tích video phức tạp.',
    freeTierQuota: 'Hỗ trợ theo gói AI Studio (có thể giới hạn RPD ở Free Tier)',
    category: 'reasoning',
  },
  'gemini-2.5-flash': {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash — Đa phương thức ổn định',
    role: 'Phân tích âm thanh/video & chat ổn định trên nhiều vùng máy chủ.',
    freeTierQuota: 'Free Tier hỗ trợ giới hạn tiêu chuẩn',
    category: 'fast',
  },
  'gemini-2.5-flash-lite': {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite — Siêu nhẹ dự phòng',
    role: 'Model dự phòng tốc độ cao khi các bản mới hết lượt.',
    freeTierQuota: 'Free Tier: 10 RPM · 250K TPM · 20 RPD',
    category: 'lite',
  },
  'gemini-3.1-flash-image-preview': {
    id: 'gemini-3.1-flash-image-preview',
    label: 'Nano Banana 2 (Gemini 3.1 Flash Image)',
    role: 'Tạo ảnh AI chuyên dụng (Text-to-Image / Image Out).',
    freeTierQuota: 'Free Tier AI Studio hiện tại: 0/0 (Cần Billing; tự dùng Pollinations AI miễn phí nếu 0/0)',
    category: 'image',
    requiresBillingOnFreeTier: true,
  },
  'gemini-4-live': {
    id: 'gemini-4-live',
    label: 'Gemini 4 Live — WebSocket (Unlimited RPD/RPM)',
    role: 'Chạy qua WebSocket 2 chiều BidiGenerateContent cho Chat AI & Tạo phụ đề Live PCM miễn phí không giới hạn số lượt ngày.',
    freeTierQuota: 'Live API: 0 / Unlimited RPD · 65K TPM · Kết nối WebSocket trực tiếp hoặc qua Ephemeral Token.',
    category: 'live',
  },
  'gemini-3.8-live': {
    id: 'gemini-3.8-live',
    label: 'Gemini 3.8 Live — WebSocket (Unlimited RPD/RPM)',
    role: 'Stream WebSocket 2 chiều thế hệ 3.8 cho nhận diện giọng nói & trợ lý dựng video.',
    freeTierQuota: 'Live API: Unlimited RPD · 65K TPM.',
    category: 'live',
  },
  'gemini-3-flash-live': {
    id: 'gemini-3-flash-live',
    label: 'Gemini 3 Flash Live — WebSocket (Unlimited RPD/RPM)',
    role: 'Phiên bản Live API Flash tốc độ cao qua WebSocket 2 chiều.',
    freeTierQuota: 'Live API: Unlimited RPD · 65K TPM.',
    category: 'live',
  },
  'gemini-transcribe-live-1': {
    id: 'gemini-transcribe-live-1',
    label: 'Gemini Transcribe Live 1 — Chép lời WebSocket',
    role: 'Chuyên biệt nhận diện giọng nói PCM 16kHz qua WebSocket BidiGenerateContent.',
    freeTierQuota: 'Live API: Unlimited RPD · 50K TPM.',
    category: 'live',
  },
  'gemini-4-live-translate': {
    id: 'gemini-4-live-translate',
    label: 'Gemini 4 Live Translate — Dịch Live WebSocket',
    role: 'Nhận diện & dịch thuật song ngữ theo luồng audio WebSocket.',
    freeTierQuota: 'Live API: Unlimited RPD · 20K TPM.',
    category: 'live',
  },
  'gemini-2.5-flash-native-audio-preview-12-2025': {
    id: 'gemini-2.5-flash-native-audio-preview-12-2025',
    label: 'Gemini 2.5 Flash Native Audio Dialog (Unlimited)',
    role: 'Native Audio WebSocket dialog (1M TPM) hỗ trợ nhận diện & phản hồi âm thanh trực tiếp.',
    freeTierQuota: 'Live API: Unlimited RPD · 1M TPM.',
    category: 'live',
  },
};

export function formatGeminiDiagnosticMessage(modelId: string, status: number, apiMessage: string): string {
  const cleanMsg = String(apiMessage || '').trim();
  const detailSuffix = cleanMsg ? ` (${cleanMsg})` : '';
  if (status === 401 || status === 403 || /api[_ ]?key|invalid.*key|permission[_ ]denied/i.test(cleanMsg)) {
    return `API Key không hợp lệ hoặc bị từ chối (${status})${detailSuffix}`;
  }
  if (status === 429) {
    if (/limit:\s*0|free[_ ]?tier.*0|billing|quota.*exceeded/i.test(cleanMsg) || /4-neon|4-carbon|3\.1-pro|image/i.test(modelId)) {
      return `HTTP 429: ${modelId} hết hạn mức hoặc Free Tier = 0/0 (cần bật Billing trên AI Studio)${detailSuffix}`;
    }
    return `HTTP 429: ${modelId} đã chạm giới hạn RPM/RPD hôm nay (vd: 20 lượt/ngày)${detailSuffix}`;
  }
  if (status === 404) {
    return `HTTP 404: ${modelId} chưa được mở cho API Key hoặc endpoint này${detailSuffix}`;
  }
  if (status === 503) {
    return `HTTP 503: Máy chủ Google tạm quá tải cho ${modelId}${detailSuffix}`;
  }
  return `HTTP ${status}${cleanMsg ? `: ${cleanMsg}` : ''}`;
}

export function normalizeGeminiModelId(raw?: string): string {
  const stripped = String(raw || '')
    .trim()
    .replace(/^models\//i, '');
  if (!stripped) return '';
  if (/^gemini-4-argon(?:$|[-_])/i.test(stripped)) {
    return 'gemini-4-carbon';
  }
  if (
    /^gemini-2\.0-/i.test(stripped) ||
    /^gemini-1\.5-/i.test(stripped) ||
    /^gemini-1\.0-/i.test(stripped) ||
    /^gemini-pro$/i.test(stripped)
  ) {
    return 'gemini-4-hydrogen';
  }
  return stripped;
}

export const AI_PROVIDER_CATALOG: AiProviderMeta[] = [
  {
    id: 'gemini',
    label: 'Google Gemini (Free / Pro)',
    defaultModel: 'gemini-4-hydrogen',
    models: [...GEMINI_4_MODELS, ...GEMINI_3_MODELS],
    placeholderKey: 'AQ.... / AIzaSy...',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    docsHint: 'aistudio.google.com/apikey',
  },
  {
    id: 'openai',
    label: 'OpenAI (GPT-4o / o3)',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    placeholderKey: 'sk-proj-...',
    defaultBaseUrl: 'https://api.openai.com/v1',
    docsHint: 'platform.openai.com/api-keys',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
    placeholderKey: 'sk-ant-...',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    docsHint: 'console.anthropic.com',
  },
  {
    id: 'groq',
    label: 'Groq Cloud (Llama 3.3 Fast)',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'mixtral-8x7b-32768'],
    placeholderKey: 'gsk_...',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    docsHint: 'console.groq.com/keys',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (All Models)',
    defaultModel: 'google/gemini-2.5-flash',
    models: [
      'google/gemini-2.5-flash',
      'anthropic/claude-3.5-sonnet',
      'deepseek/deepseek-chat',
    ],
    placeholderKey: 'sk-or-v1-...',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    docsHint: 'openrouter.ai/keys',
  },
  {
    id: 'custom',
    label: 'Custom / Ollama (OpenAI Compatible)',
    defaultModel: 'qwen2.5:14b',
    models: ['qwen2.5:14b', 'llama3.2', 'deepseek-chat'],
    placeholderKey: 'optional-api-key',
    defaultBaseUrl: 'http://localhost:11434/v1',
    docsHint: 'Local Ollama or custom OpenAI endpoint',
  },
];

function isRetiredGeminiModel(raw?: string): boolean {
  const id = String(raw || '')
    .trim()
    .replace(/^models\//i, '');
  return (
    !id ||
    /^gemini-(?:2\.0|1\.5|1\.0)-/i.test(id) ||
    /^gemini-pro$/i.test(id) ||
    /^gemini-4-argon(?:$|[-_])/i.test(id)
  );
}

export interface AiVaultConfig {
  activeProvider: AiProviderId;
  keys: Partial<Record<AiProviderId, string>>;
  models: Partial<Record<AiProviderId, string>>;
  workingModels?: Partial<Record<AiProviderId, string>>;
  discoveredGeminiModels?: string[];
  customBaseUrl?: string;
}

const VAULT_STORAGE_KEY = 'tdo_cut_ai_vault_v1';

export function loadAiVaultConfig(): AiVaultConfig {
  const defaults: AiVaultConfig = {
    activeProvider: 'gemini',
    keys: {},
    models: {},
    workingModels: {},
    discoveredGeminiModels: [],
    customBaseUrl: 'http://localhost:11434/v1',
  };
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const rawModels: Partial<Record<AiProviderId, string>> =
      parsed?.models && typeof parsed.models === 'object' ? { ...parsed.models } : {};
    if (typeof rawModels.gemini === 'string' && rawModels.gemini.trim()) {
      rawModels.gemini = normalizeGeminiModelId(rawModels.gemini) || 'gemini-4-hydrogen';
    }
    const rawWorkingModels: Partial<Record<AiProviderId, string>> =
      parsed?.workingModels && typeof parsed.workingModels === 'object'
        ? { ...parsed.workingModels }
        : {};
    if (typeof rawWorkingModels.gemini === 'string' && rawWorkingModels.gemini.trim()) {
      const cleanWorking = rawWorkingModels.gemini.trim().replace(/^models\//i, '');
      if (isRetiredGeminiModel(cleanWorking)) {
        delete rawWorkingModels.gemini;
      } else {
        rawWorkingModels.gemini = normalizeGeminiModelId(cleanWorking) || undefined;
      }
    }
    const rawDiscovered: string[] = Array.isArray(parsed?.discoveredGeminiModels)
      ? Array.from(
          new Set<string>(
            parsed.discoveredGeminiModels
              .map((m: unknown) => String(m || '').trim().replace(/^models\//i, ''))
              .filter((m: string) => Boolean(m) && !isRetiredGeminiModel(m))
          )
        )
      : [];
    return {
      activeProvider: parsed?.activeProvider || 'gemini',
      keys: parsed?.keys && typeof parsed.keys === 'object' ? parsed.keys : {},
      models: rawModels,
      workingModels: rawWorkingModels,
      discoveredGeminiModels: rawDiscovered,
      customBaseUrl:
        typeof parsed?.customBaseUrl === 'string' && parsed.customBaseUrl.trim()
          ? parsed.customBaseUrl.trim()
          : defaults.customBaseUrl,
    };
  } catch {
    return defaults;
  }
}

export function saveAiVaultConfig(cfg: AiVaultConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage limits
  }
}

/**
 * Persists a verified working Gemini model and/or live-discovered Gemini model list
 * into the stored vault ONLY when the stored Gemini API key matches `apiKey`.
 * Never overwrites the user's sticky `vault.models.gemini` choice.
 */
export function persistGeminiRuntimeDiscovery(
  apiKey: string,
  workingModel?: string,
  discoveredModels?: string[]
): void {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const current = loadAiVaultConfig();
    if ((current.keys?.gemini || '').trim() !== cleanKey) return;

    let changed = false;
    const nextWorking: Partial<Record<AiProviderId, string>> = { ...(current.workingModels || {}) };
    const rawWorking = String(workingModel || '')
      .trim()
      .replace(/^models\//i, '');
    if (rawWorking && !isRetiredGeminiModel(rawWorking)) {
      const normalized = normalizeGeminiModelId(rawWorking);
      if (normalized && nextWorking.gemini !== normalized) {
        nextWorking.gemini = normalized;
        changed = true;
      }
    }

    let nextDiscovered = Array.isArray(current.discoveredGeminiModels)
      ? [...current.discoveredGeminiModels]
      : [];
    if (Array.isArray(discoveredModels) && discoveredModels.length > 0) {
      const cleaned = Array.from(
        new Set<string>(
          discoveredModels
            .map((m) => String(m || '').trim().replace(/^models\//i, ''))
            .filter((m) => Boolean(m) && !isRetiredGeminiModel(m))
        )
      );
      if (cleaned.length > 0 && JSON.stringify(cleaned) !== JSON.stringify(nextDiscovered)) {
        nextDiscovered = cleaned;
        changed = true;
      }
    }

    if (changed) {
      saveAiVaultConfig({
        ...current,
        workingModels: nextWorking,
        discoveredGeminiModels: nextDiscovered,
      });
    }
  } catch {
    // ignore storage limits
  }
}

export function maskApiKey(key?: string): string {
  const clean = (key || '').trim();
  if (!clean) return 'Chưa gắn key';
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export type TimelineToolName =
  | 'split_clip'
  | 'split_equal_parts'
  | 'trim_clip'
  | 'delete_clips'
  | 'delete_time_range'
  | 'move_clip'
  | 'duplicate_clip'
  | 'pack_track'
  | 'add_text'
  | 'update_text'
  | 'add_sticker'
  | 'add_audio'
  | 'add_audio_batch'
  | 'add_effect'
  | 'apply_transitions_batch'
  | 'add_keyframe'
  | 'add_motif'
  | 'set_audio'
  | 'set_speed'
  | 'set_transform'
  | 'set_crop'
  | 'set_playback'
  | 'set_adjustments'
  | 'set_background_removal'
  | 'project_action'
  | 'add_tack';

export const RANDOM_TRANSITION_POOL: TransitionPresetType[] = [
  'cross_dissolve',
  'light_flash',
  'glitch_transition',
  'zoom_in',
  'slide_left',
  'spin',
  'whip_pan',
  'roll_shutter',
  'pull_out',
  'wipe_split',
  'clock_sweep',
  'push_up',
  'film_burn',
  'rgb_split',
  'blur',
  'black_fade',
];

export interface AiCaptionRequestOptions {
  bilingual?: boolean;
  targetLang?: string;
  sourceLang?: string;
  engineMode?: 'auto' | 'local' | 'cloud' | 'live';
  removeFillerWords?: boolean;
}

export interface AiProjectAction {
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:3' | 'original';
  runAutoCaptions?: boolean;
  captionOptions?: AiCaptionRequestOptions;
}

function mergeProjectActionFromArgs(
  prev: AiProjectAction | undefined,
  args: Record<string, any>
): AiProjectAction {
  const prevCap = prev?.captionOptions || {};
  const rawEngine = typeof args.engineMode === 'string' ? args.engineMode.trim().toLowerCase() : '';
  const resolvedEngine =
    rawEngine === 'cloud' || rawEngine === 'rest' || rawEngine === 'cloud_rest'
      ? 'cloud'
      : rawEngine === 'live' || rawEngine === 'local' || rawEngine === 'auto'
      ? (rawEngine as 'live' | 'local' | 'auto')
      : prevCap.engineMode;

  const hasCaptionOpts =
    typeof args.bilingual === 'boolean' ||
    Boolean(args.targetLang) ||
    Boolean(args.sourceLang) ||
    Boolean(resolvedEngine) ||
    typeof args.removeFillerWords === 'boolean';

  const nextCaptionOpts: AiCaptionRequestOptions | undefined = hasCaptionOpts
    ? {
        ...prevCap,
        ...(typeof args.bilingual === 'boolean' ? { bilingual: args.bilingual } : {}),
        ...(args.targetLang ? { targetLang: String(args.targetLang).trim() } : {}),
        ...(args.sourceLang ? { sourceLang: String(args.sourceLang).trim() } : {}),
        ...(resolvedEngine ? { engineMode: resolvedEngine } : {}),
        ...(typeof args.removeFillerWords === 'boolean'
          ? { removeFillerWords: args.removeFillerWords }
          : {}),
      }
    : prev?.captionOptions;

  return {
    ...(prev || {}),
    ...(args.aspectRatio ? { aspectRatio: args.aspectRatio } : {}),
    ...(typeof args.runAutoCaptions === 'boolean' ? { runAutoCaptions: args.runAutoCaptions } : {}),
    ...(nextCaptionOpts ? { captionOptions: nextCaptionOpts } : {}),
  };
}

export function extractCaptionOptionsFromPrompt(promptText: string): AiCaptionRequestOptions {
  const lower = String(promptText || '').toLowerCase();
  const wantsBilingual =
    lower.includes('song ngữ') ||
    lower.includes('2 ngôn ngữ') ||
    lower.includes('hai ngôn ngữ') ||
    lower.includes('bilingual') ||
    lower.includes('dịch phụ đề');
  const engineMode: AiCaptionRequestOptions['engineMode'] =
    lower.includes('cloud rest') ||
    lower.includes('rest api') ||
    lower.includes('mô hình cloud') ||
    /\bcloud\b/i.test(lower) ||
    /\brest\b/i.test(lower)
      ? 'cloud'
      : lower.includes('live api') || lower.includes('live ws') || /\blive\b/i.test(lower)
      ? 'live'
      : lower.includes('whisper') || lower.includes('local') || lower.includes('offline')
      ? 'local'
      : undefined;
  const targetLang =
    lower.includes('tiếng nhật') || lower.includes('japanese')
      ? 'ja'
      : lower.includes('tiếng hàn') || lower.includes('korean')
      ? 'ko'
      : lower.includes('tiếng trung') || lower.includes('chinese')
      ? 'zh'
      : lower.includes('tiếng việt') && !lower.includes('tiếng anh')
      ? 'vi'
      : lower.includes('tiếng anh') && !lower.includes('tiếng việt')
      ? 'en'
      : undefined;
  return {
    ...(wantsBilingual ? { bilingual: true } : {}),
    ...(engineMode ? { engineMode } : {}),
    ...(targetLang ? { targetLang } : {}),
  };
}

function enrichCaptionProjectActionFromPrompt(
  action: AiProjectAction | undefined,
  promptText: string
): AiProjectAction | undefined {
  if (!action?.runAutoCaptions) return action;
  const inferred = extractCaptionOptionsFromPrompt(promptText);
  const existing = action.captionOptions || {};
  const merged: AiCaptionRequestOptions = {
    ...(inferred.bilingual ? { bilingual: true } : {}),
    ...(inferred.engineMode ? { engineMode: inferred.engineMode } : {}),
    ...(inferred.targetLang ? { targetLang: inferred.targetLang } : {}),
    ...existing,
  };
  return {
    ...action,
    ...(Object.keys(merged).length > 0 ? { captionOptions: merged } : {}),
  };
}

function findBestStickerFromQuery(rawQuery?: string, rawEmoji?: string): StickerCatalogItem {
  const allStickers: StickerCatalogItem[] = [
    ...TREND_EMOJI_STICKERS,
    ...FACE_ICON_STICKERS,
    ...GRAPHIC_BADGE_STICKERS,
    ...WORLD_FLAG_STICKERS,
  ];
  const q = String(rawQuery || rawEmoji || '').trim().toLowerCase();
  const emoji = String(rawEmoji || '').trim();
  if (emoji) {
    const exactEmoji = allStickers.find((s) => s.icon === emoji);
    if (exactEmoji) return exactEmoji;
  }
  const keywordAliases: Array<[RegExp, string]> = [
    [/trái tim|tim|love|heart|yêu/i, '❤️'],
    [/lửa|cháy|hot|fire/i, '🔥'],
    [/cười|haha|lol|laugh/i, '😂'],
    [/ngầu|cool|kính râm/i, '😎'],
    [/vỗ tay|clap/i, '👏'],
    [/ngạc nhiên|shock|wow|sốc/i, '🤯'],
    [/sấm|sét|năng lượng|lightning/i, '⚡'],
    [/ngôi sao|star|lấp lánh/i, '✨'],
    [/tiền|đô la|rich|money/i, '💸'],
    [/đăng ký|subscribe|sub/i, '🔔'],
    [/like|thích|ngón tay/i, '👍'],
    [/việt nam|vietnam|cờ đỏ/i, '🇻🇳'],
    [/mỹ|hoa kỳ|usa/i, '🇺🇸'],
    [/nhật|japan/i, '🇯🇵'],
    [/hàn|korea/i, '🇰🇷'],
  ];
  if (q) {
    const directMatch = allStickers.find(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.badgeText && s.badgeText.toLowerCase().includes(q))
    );
    if (directMatch) return directMatch;
    for (const [rx, icon] of keywordAliases) {
      if (rx.test(q)) {
        const hit = allStickers.find((s) => s.icon === icon);
        if (hit) return hit;
      }
    }
  }
  if (emoji) {
    return {
      ...TREND_EMOJI_STICKERS[0],
      uid: `custom_emoji_${Date.now()}`,
      icon: emoji,
      label: emoji,
      cat: 'emoji',
    };
  }
  return TREND_EMOJI_STICKERS[0]; // '🔥'
}

function findBestAudioSfxFromQuery(rawQuery?: string, rawPresetId?: string): SfxLibraryItem {
  const idClean = String(rawPresetId || '').trim().toLowerCase();
  if (idClean) {
    const exact = SFX_LIBRARY.find((s) => s.id.toLowerCase() === idClean);
    if (exact) return exact;
  }
  const q = String(rawQuery || rawPresetId || '').trim().toLowerCase();
  if (q) {
    const direct = SFX_LIBRARY.find(
      (s) => s.label.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
    );
    if (direct) return direct;
    const aliases: Array<[RegExp, string]> = [
      [/vỗ tay|applause|cheer/i, 'crowd_cheer'],
      [/wow|ồ|ngạc nhiên/i, 'crowd_wow'],
      [/whoosh|vút|chuyển cảnh|gió/i, 'whoosh'],
      [/lofi|lo-fi|chill|cà phê|nhẹ nhàng|nhạc nền/i, 'bgm_lofi'],
      [/phonk|tiktok|bass căng/i, 'bgm_phonk'],
      [/điện ảnh|hùng tráng|epic|trailer/i, 'bgm_cinematic'],
      [/vlog|tươi sáng|du lịch/i, 'bgm_upbeat'],
      [/piano|buồn|cảm xúc/i, 'bgm_piano'],
      [/acoustic|guitar/i, 'bgm_acoustic'],
      [/nổ|boom|vine|bass|đập/i, 'vine_boom_hd'],
      [/chuông|ding|tinh|sáng kiến/i, 'idea_bell'],
      [/bíp|beep|censor|kiểm duyệt/i, 'censor_beep_hd'],
      [/click|chuột/i, 'mouse_click'],
      [/chụp ảnh|shutter|máy ảnh/i, 'camera_shutter'],
      [/pop|bong bóng|bật/i, 'pop_bubble'],
      [/tiền|cash|thu ngân|ting ting/i, 'cash_register'],
      [/đấm|punch|va chạm/i, 'punch_impact'],
      [/cốc|bonk|gõ đầu|hài/i, 'meme_bonk'],
      [/sai|lỗi|error|buzzer|nope/i, 'wrong_buzzer'],
      [/kiếm|sword|chém/i, 'sword_slash_hd'],
      [/glitch|nhiễu|điện tử/i, 'cyber_glitch_hd'],
      [/sấm|sét|thunder/i, 'thunder_clap'],
      [/cười|laugh/i, 'meme_laugh_crowd'],
      [/đồng hồ|tích tắc|tick|đếm ngược/i, 'timer_tick'],
      [/cao trào|riser|hồi hộp/i, 'cinematic_riser_hd'],
    ];
    for (const [rx, targetId] of aliases) {
      if (rx.test(q)) {
        const hit = SFX_LIBRARY.find((s) => s.id === targetId);
        if (hit) return hit;
      }
    }
  }
  return SFX_LIBRARY.find((s) => s.id === 'whoosh') || SFX_LIBRARY[0];
}

function resolveTargetClip(
  clips: TimelineClip[],
  rawClipId?: unknown,
  clipIndex?: unknown,
  trackIndex?: unknown
): TimelineClip | undefined {
  const idStr = rawClipId ? String(rawClipId).trim() : '';
  if (idStr) {
    const exact = clips.find((c) => c.id === idStr);
    if (exact) return exact;
    const byName = clips.find((c) => c.name.toLowerCase() === idStr.toLowerCase());
    if (byName) return byName;
  }
  if (typeof clipIndex === 'number' && Number.isFinite(clipIndex) && clipIndex >= 1) {
    const tIdx = typeof trackIndex === 'number' ? trackIndex : 0;
    const onTrack = clips
      .filter((c) => c.trackIndex === tIdx)
      .sort((a, b) => a.startTime - b.startTime);
    const byIdx = onTrack[Math.floor(clipIndex) - 1];
    if (byIdx) return byIdx;
  }
  return (
    clips.find((c) => c.trackIndex === 0 && !c.disabled) ||
    clips.find((c) => c.trackIndex === 0) ||
    clips[0]
  );
}

function resolveTargetClipIds(
  clips: TimelineClip[],
  args: Record<string, any>,
  preferAudio = false
): Set<string> {
  if (Array.isArray(args.clipIds) && args.clipIds.length > 0) {
    return new Set(args.clipIds.map(String));
  }
  const scope = String(args.targetScope || '').toLowerCase();
  const rawId = args.clipId ? String(args.clipId).trim() : '';
  if (scope === 'all' || rawId.toLowerCase() === 'all') {
    if (typeof args.trackIndex === 'number') {
      const onTrack = clips.filter((c) => !c.disabled && c.trackIndex === args.trackIndex);
      if (onTrack.length > 0) return new Set(onTrack.map((c) => c.id));
    }
    const main = clips.filter((c) => !c.disabled && c.trackIndex === 0);
    if (preferAudio) {
      const audio = clips.filter((c) => !c.disabled && (c.trackIndex === 0 || c.trackIndex === 1));
      if (audio.length > 0) return new Set(audio.map((c) => c.id));
    }
    if (main.length > 0) return new Set(main.map((c) => c.id));
    return new Set(clips.filter((c) => !c.disabled).map((c) => c.id));
  }
  const single = preferAudio
    ? (rawId || typeof args.clipIndex === 'number'
        ? resolveTargetClip(clips, rawId, args.clipIndex, args.trackIndex)
        : undefined) || clips.find((c) => c.trackIndex === 1 || c.trackIndex === 0)
    : resolveTargetClip(clips, rawId, args.clipIndex, args.trackIndex);
  return single ? new Set([single.id]) : new Set();
}

export interface TimelineToolCall {
  tool: TimelineToolName;
  args: Record<string, any>;
}

export interface AgentProposalResult {
  replyText: string;
  providerUsed: string;
  toolCalls: TimelineToolCall[];
  logs: string[];
  proposedClips: TimelineClip[];
  addedTacks: TimelineTack[];
  diff: TimelineDiffSummary;
  projectAction?: AiProjectAction;
}

const finiteNum = (raw: unknown, fallback: number): number => {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
};
const finiteClamp = (raw: unknown, fallback: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, finiteNum(raw, fallback)));

/**
 * Executes a single structured timeline mutation tool cleanly on immutable clips + tacks state.
 */
export function executeTimelineToolCall(
  clips: TimelineClip[],
  tacks: TimelineTack[],
  call: TimelineToolCall
): { clips: TimelineClip[]; tacks: TimelineTack[]; log: string; ok?: boolean } {
  const args = call.args || {};

  if (call.tool === 'split_equal_parts') {
    const requestedParts = Math.round(finiteClamp(args.parts, 2, 2, 50));
    const targetTrack = typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex) ? Number(args.trackIndex) : 0;
    const requestedClipId = args.clipId ? String(args.clipId).trim() : '';
    const minSeg = 0.08;

    let working = clips.map((c) => ({ ...c }));
    let totalCuts = 0;

    if (requestedClipId) {
      const targetClip = resolveTargetClip(working, requestedClipId, undefined, targetTrack);
      if (!targetClip || targetClip.duration < minSeg * 2) {
        return {
          clips,
          tacks,
          ok: false,
          log: 'split_equal_parts skipped (clip not found or too short)',
        };
      }
      const spanStart = targetClip.startTime;
      const spanDur = targetClip.duration;
      const maxFeasibleParts = Math.max(2, Math.min(requestedParts, Math.floor(spanDur / minSeg)));
      for (let i = 1; i < maxFeasibleParts; i++) {
        const t = Number((spanStart + (spanDur * i) / maxFeasibleParts).toFixed(2));
        const host = working.find(
          (c) =>
            !c.disabled &&
            c.trackIndex === targetClip.trackIndex &&
            t > c.startTime + minSeg &&
            t < c.startTime + c.duration - minSeg
        );
        if (host) {
          const splitRes = splitClipAtPlayhead(working, t, host.id);
          if (splitRes.splitCount > 0) {
            working = splitRes.clips;
            totalCuts += splitRes.splitCount;
          }
        }
      }
      const resultingCount = working.filter(
        (c) =>
          !c.disabled &&
          c.trackIndex === targetClip.trackIndex &&
          c.startTime >= spanStart - 0.02 &&
          c.startTime + c.duration <= spanStart + spanDur + 0.02
      ).length;
      return {
        clips: working,
        tacks,
        ok: totalCuts > 0,
        log: `split_equal_parts -> ${resultingCount} đoạn (${(spanDur / Math.max(1, resultingCount)).toFixed(2)}s/đoạn)`,
      };
    }

    const trackClips = working
      .filter((c) => !c.disabled && c.trackIndex === targetTrack)
      .sort((a, b) => a.startTime - b.startTime);
    if (trackClips.length === 0) {
      return {
        clips,
        tacks,
        ok: false,
        log: `split_equal_parts skipped (no clips on track ${targetTrack})`,
      };
    }
    const spanStart = trackClips[0].startTime;
    const lastClip = trackClips[trackClips.length - 1];
    const spanEnd = lastClip.startTime + lastClip.duration;
    const spanDur = Math.max(0, spanEnd - spanStart);
    if (spanDur < minSeg * 2) {
      return { clips, tacks, ok: false, log: 'split_equal_parts skipped (timeline too short)' };
    }

    const maxFeasibleParts = Math.max(2, Math.min(requestedParts, Math.floor(spanDur / minSeg)));
    for (let i = 1; i < maxFeasibleParts; i++) {
      const t = Number((spanStart + (spanDur * i) / maxFeasibleParts).toFixed(2));
      const host = working.find(
        (c) =>
          !c.disabled &&
          c.trackIndex === targetTrack &&
          t > c.startTime + minSeg &&
          t < c.startTime + c.duration - minSeg
      );
      if (host) {
        const splitRes = splitClipAtPlayhead(working, t, host.id);
        if (splitRes.splitCount > 0) {
          working = splitRes.clips;
          totalCuts += splitRes.splitCount;
        }
      }
    }

    // If some equal cut points landed on pre-existing clip seams, subdivide longest segments until desired segment count is reached
    let currentOnTrack = working
      .filter((c) => !c.disabled && c.trackIndex === targetTrack)
      .sort((a, b) => a.startTime - b.startTime);
    let safety = 0;
    while (currentOnTrack.length < maxFeasibleParts && safety < maxFeasibleParts) {
      safety++;
      const longest = [...currentOnTrack].sort((a, b) => b.duration - a.duration)[0];
      if (!longest || longest.duration < minSeg * 2.2) break;
      const mid = Number((longest.startTime + longest.duration * 0.5).toFixed(2));
      const splitRes = splitClipAtPlayhead(working, mid, longest.id);
      if (splitRes.splitCount <= 0) break;
      working = splitRes.clips;
      totalCuts += splitRes.splitCount;
      currentOnTrack = working
        .filter((c) => !c.disabled && c.trackIndex === targetTrack)
        .sort((a, b) => a.startTime - b.startTime);
    }

    return {
      clips: working,
      tacks,
      ok: currentOnTrack.length >= maxFeasibleParts || totalCuts > 0,
      log: `split_equal_parts -> ${currentOnTrack.length} đoạn trên Track ${targetTrack} (${(
        spanDur / Math.max(1, currentOnTrack.length)
      ).toFixed(2)}s/đoạn)`,
    };
  }

  if (call.tool === 'apply_transitions_batch') {
    const targetTrack = typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex) ? Number(args.trackIndex) : 0;
    const rawMode = String(args.mode || '').toLowerCase();
    const rawPreset = String(args.transitionType || '').trim();
    const isRandom = rawMode === 'random' || !rawPreset || rawPreset.toLowerCase() === 'random';
    const durationSec = Number(finiteClamp(args.durationSec, 0.5, 0.1, 3.0).toFixed(2));
    const trackClips = clips
      .filter((c) => !c.disabled && c.trackIndex === targetTrack && c.subtitleText === undefined)
      .sort((a, b) => a.startTime - b.startTime);

    if (trackClips.length === 0) {
      return { clips, tacks, ok: false, log: 'apply_transitions_batch skipped (no clips)' };
    }

    const explicitClipIdSet =
      Array.isArray(args.clipIds) && args.clipIds.length > 0
        ? new Set(args.clipIds.map(String))
        : null;
    const includeFirst = Boolean(args.includeFirst) || trackClips.length === 1;
    const targetIds = new Set<string>();
    trackClips.forEach((c, idx) => {
      if (explicitClipIdSet) {
        if (explicitClipIdSet.has(c.id)) targetIds.add(c.id);
      } else if (idx > 0 || includeFirst) {
        targetIds.add(c.id);
      }
    });

    if (targetIds.size === 0) {
      return { clips, tacks, ok: false, log: 'apply_transitions_batch skipped (no cut boundaries)' };
    }

    const shuffledPool = [...RANDOM_TRANSITION_POOL].sort(() => Math.random() - 0.5);
    let pickSeq = 0;
    const chosenSummary: string[] = [];
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      const chosenType: TransitionPresetType = isRandom
        ? shuffledPool[pickSeq++ % shuffledPool.length]
        : (rawPreset as TransitionPresetType);
      if (chosenSummary.length < 4 && !chosenSummary.includes(chosenType)) {
        chosenSummary.push(chosenType);
      }
      return {
        ...c,
        transitionType: chosenType,
        transitionDuration: durationSec,
      };
    });

    return {
      clips: next,
      tacks,
      ok: true,
      log: `apply_transitions_batch (${targetIds.size} đoạn: ${
        isRandom ? `ngẫu nhiên [${chosenSummary.join(', ')}...]` : rawPreset
      })`,
    };
  }

  if (call.tool === 'add_audio_batch') {
    const count = Math.round(finiteClamp(args.count, 1, 1, 40));
    const category = String(args.category || 'sfx').toLowerCase();
    const queries = Array.isArray(args.queries)
      ? args.queries.map((q) => String(q || '').trim()).filter(Boolean)
      : [];

    const mainTrack = clips
      .filter((c) => !c.disabled && c.trackIndex === 0)
      .sort((a, b) => a.startTime - b.startTime);
    const totalDur = mainTrack.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    const rawPlacement = String(args.placement || '').toLowerCase();
    const placement =
      rawPlacement ||
      (mainTrack.length >= 2 && count >= mainTrack.length - 1 ? 'at_cuts' : 'even');

    let pool = SFX_LIBRARY.filter((item) => {
      if (category === 'bgm') return item.subCat === 'bgm' || item.id.startsWith('bgm_');
      if (category === 'all' || category === 'random') return true;
      return item.subCat !== 'bgm' && !item.id.startsWith('bgm_');
    });
    if (pool.length === 0) pool = [...SFX_LIBRARY];
    const shuffledPool = [...pool].sort(() => Math.random() - 0.5);

    const anchorTimes: number[] = [];
    if (placement === 'sequential') {
      let cursor = Math.max(0, Number(args.startTime ?? 0));
      for (let i = 0; i < count; i++) {
        anchorTimes.push(Number(cursor.toFixed(2)));
        cursor += Math.max(0.5, Number(args.duration ?? 1.5));
      }
    } else if (placement === 'playhead') {
      const base = Math.max(0, Number(args.startTime ?? 0));
      for (let i = 0; i < count; i++) {
        anchorTimes.push(Number((base + i * 1.2).toFixed(2)));
      }
    } else if (placement === 'at_cuts' && mainTrack.length >= 2) {
      const cutStarts = mainTrack.map((c) => c.startTime);
      for (let i = 0; i < count; i++) {
        if (i < cutStarts.length) {
          anchorTimes.push(Number(cutStarts[i].toFixed(2)));
        } else {
          const span = Math.max(2, totalDur || count * 1.5);
          anchorTimes.push(Number(((span * i) / count).toFixed(2)));
        }
      }
      anchorTimes.sort((a, b) => a - b);
    } else {
      const span = Math.max(count * 1.2, totalDur || count * 1.5);
      for (let i = 0; i < count; i++) {
        anchorTimes.push(Number(((span * i) / count).toFixed(2)));
      }
    }

    const createdAudioClips: TimelineClip[] = [];
    const chosenLabels: string[] = [];
    const slotDurationCap =
      totalDur > 0 && count > 1 ? Math.max(0.6, Math.min(2.5, totalDur / count - 0.05)) : undefined;

    for (let i = 0; i < count; i++) {
      const sfx =
        queries[i]
          ? findBestAudioSfxFromQuery(queries[i], undefined)
          : shuffledPool[i % shuffledPool.length];
      const isBgm = sfx.subCat === 'bgm' || sfx.id.startsWith('bgm_');
      const rawDur =
        typeof args.duration === 'number'
          ? Math.max(0.3, args.duration)
          : slotDurationCap && !isBgm
            ? Math.min(sfx.durationSec || 1.5, slotDurationCap)
            : sfx.durationSec || 2.0;
      const duration = Number(Math.max(0.3, rawDur).toFixed(2));
      let mediaUrl = sfx.assetUrl || '';
      if (!mediaUrl && typeof window !== 'undefined') {
        try {
          mediaUrl = webAudioEngine.generateSfxWavBlobUrl(sfx.id);
        } catch {
          mediaUrl = '';
        }
      }
      const startTime = anchorTimes[i] ?? 0;
      const targetAudioTrack = allocateNonOverlappingAudioTrackIndex(
        [...clips, ...createdAudioClips],
        startTime,
        duration,
        1
      );
      if (chosenLabels.length < 4) chosenLabels.push(sfx.label);
      createdAudioClips.push(
        createDefaultClip({
          id: `sfx-ai-${Date.now()}-${i}_${createSecureClientRandomToken(2)}`,
          name: sfx.isRealAudio ? `${sfx.label}.mp3` : `SFX_${sfx.label}`,
          filePath: mediaUrl || sfx.assetUrl || '',
          mediaKind: 'audio',
          trackIndex: targetAudioTrack as any,
          startTime,
          duration,
          sourceDuration: Number((sfx.durationSec || duration).toFixed(2)),
          volume:
            typeof args.volume === 'number'
              ? Math.max(0, Math.min(200, args.volume))
              : isBgm
                ? 55
                : 95,
          colorHex: sfx.isRealAudio ? '#0EA5E9' : '#0284C7',
          ...(mediaUrl ? { mediaUrl } : {}),
          sfxType: (['whoosh', 'beep', 'bassdrop', 'ding'].includes(sfx.id)
            ? sfx.id
            : undefined) as 'whoosh' | 'beep' | 'bassdrop' | 'ding' | undefined,
          normalizeLoudness: true,
          loudnessTargetLufs: SOUND_CUE_DEFAULTS.targetMasterLufs as -14,
        })
      );
    }

    return {
      clips: [...clips, ...createdAudioClips],
      tacks,
      ok: createdAudioClips.length > 0,
      log: `add_audio_batch (${createdAudioClips.length} âm thanh: ${chosenLabels.join(', ')}${
        createdAudioClips.length > chosenLabels.length ? '...' : ''
      })`,
    };
  }

  if (call.tool === 'split_clip') {
    const requestedClipId = args.clipId ? String(args.clipId) : '';
    const requestedClip = requestedClipId ? resolveTargetClip(clips, requestedClipId) : undefined;
    const targetTrack =
      typeof args.trackIndex === 'number'
        ? Number(args.trackIndex)
        : requestedClip?.trackIndex ?? 0;

    let timeSec = Number(args.timeSec ?? 0);
    if ((!Number.isFinite(timeSec) || timeSec <= 0) && requestedClip && requestedClip.duration > 0.6) {
      timeSec = Number((requestedClip.startTime + requestedClip.duration * 0.5).toFixed(2));
    }
    if (!Number.isFinite(timeSec) || timeSec <= 0) {
      return { clips, tacks, ok: false, log: `split_clip skipped (invalid time ${timeSec})` };
    }

    const margin = 0.08;
    const clipContainsTime = (c: TimelineClip | undefined) =>
      Boolean(c && timeSec > c.startTime + margin && timeSec < c.startTime + c.duration - margin);

    // If a prior split_clip in the same batch already cut requestedClipId, pick the segment currently spanning timeSec.
    let effectiveClipId: string | null = null;
    if (clipContainsTime(requestedClip)) {
      effectiveClipId = requestedClip!.id;
    } else {
      const sameTrackMatch = clips.find(
        (c) => !c.disabled && c.trackIndex === targetTrack && clipContainsTime(c)
      );
      const anyTrackMatch = sameTrackMatch || clips.find((c) => !c.disabled && clipContainsTime(c));
      if (anyTrackMatch) {
        effectiveClipId = anyTrackMatch.id;
      } else if (requestedClipId) {
        effectiveClipId = requestedClipId;
      }
    }

    const splitRes = splitClipAtPlayhead(clips, timeSec, effectiveClipId);
    return {
      clips: splitRes.clips || clips,
      tacks,
      ok: splitRes.splitCount > 0,
      log: `split_clip @ ${timeSec.toFixed(2)}s (${splitRes.splitCount} cut)`,
    };
  }

  if (call.tool === 'trim_clip') {
    const targetClip = resolveTargetClip(clips, args.clipId, args.clipIndex, args.trackIndex);
    if (!targetClip) return { clips, tacks, ok: false, log: 'trim_clip skipped (no clip)' };
    const clipId = targetClip.id;
    const next = clips.map((c) => {
      if (c.id !== clipId) return c;
      const spd = c.speed > 0 ? c.speed : 1.0;
      const trimStartDelta = finiteNum(args.trimStartDeltaSec, 0);
      const trimEndDelta = finiteNum(args.trimEndDeltaSec, 0);
      const nextStart =
        typeof args.startTime === 'number' && Number.isFinite(args.startTime) && args.startTime >= 0
          ? Number(args.startTime.toFixed(2))
          : c.startTime;
      let nextDur =
        typeof args.duration === 'number' && Number.isFinite(args.duration) && args.duration >= 0.2
          ? Number(args.duration.toFixed(2))
          : c.duration;
      let nextSrcIn =
        typeof args.sourceIn === 'number' && Number.isFinite(args.sourceIn) && args.sourceIn >= 0
          ? Number(args.sourceIn.toFixed(2))
          : c.sourceIn;
      if (Number.isFinite(trimStartDelta) && trimStartDelta > 0 && trimStartDelta < nextDur - 0.3) {
        nextSrcIn = Number((nextSrcIn + trimStartDelta * spd).toFixed(2));
        nextDur = Number((nextDur - trimStartDelta).toFixed(2));
      }
      if (Number.isFinite(trimEndDelta) && trimEndDelta > 0 && trimEndDelta < nextDur - 0.3) {
        nextDur = Number((nextDur - trimEndDelta).toFixed(2));
      }
      return { ...c, startTime: nextStart, duration: nextDur, sourceIn: nextSrcIn };
    });
    const packed = targetClip.trackIndex === 0 ? packTrackClipsContiguously(next, 0) : next;
    return { clips: packed, tacks, log: `trim_clip ${clipId}` };
  }

  if (call.tool === 'delete_clips') {
    const ids = new Set(Array.isArray(args.clipIds) ? args.clipIds.map(String) : []);
    if (args.clipId) ids.add(String(args.clipId));
    if (typeof args.clipIndex === 'number' && args.clipIndex >= 1) {
      const resolvedByIdx = resolveTargetClip(clips, undefined, args.clipIndex, args.trackIndex);
      if (resolvedByIdx) ids.add(resolvedByIdx.id);
    }
    if (String(args.targetScope || '').toLowerCase() === 'all' && typeof args.trackIndex === 'number') {
      for (const c of clips) {
        if (c.trackIndex === args.trackIndex) ids.add(c.id);
      }
    }
    const matchedClips = clips.filter((c) => ids.has(c.id));
    if (matchedClips.length === 0) {
      return { clips, tacks, ok: false, log: 'delete_clips skipped (no matching clip)' };
    }
    const deletedTracks = new Set(matchedClips.map((c) => c.trackIndex));
    const filtered = clips.filter((c) => !ids.has(c.id));
    let packed = filtered;
    if (args.closeGaps !== false) {
      if (typeof args.trackIndex === 'number') {
        packed = packTrackClipsContiguously(filtered, Number(args.trackIndex) as any);
      } else if (deletedTracks.has(0)) {
        packed = packTrackClipsContiguously(filtered, 0);
      }
    }
    return { clips: packed, tacks, log: `delete_clips (${matchedClips.length} mục)` };
  }

  if (call.tool === 'delete_time_range') {
    const startSec = Math.max(0, Number(args.startSec ?? args.fromSec ?? 0));
    const endSec = Math.max(0, Number(args.endSec ?? args.toSec ?? 0));
    const targetTrack = typeof args.trackIndex === 'number' ? args.trackIndex : 0;
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec + 0.05) {
      return { clips, tacks, ok: false, log: `delete_time_range skipped (invalid range ${startSec}..${endSec})` };
    }
    let working = clips.map((c) => ({ ...c }));
    const cutStartIds = working
      .filter((c) => c.trackIndex === targetTrack && startSec > c.startTime + 0.05 && startSec < c.startTime + c.duration - 0.05)
      .map((c) => c.id);
    for (const cid of cutStartIds) {
      const splitRes = splitClipAtPlayhead(working, startSec, cid);
      if (splitRes.clips) working = splitRes.clips;
    }
    const cutEndIds = working
      .filter((c) => c.trackIndex === targetTrack && endSec > c.startTime + 0.05 && endSec < c.startTime + c.duration - 0.05)
      .map((c) => c.id);
    for (const cid of cutEndIds) {
      const splitRes = splitClipAtPlayhead(working, endSec, cid);
      if (splitRes.clips) working = splitRes.clips;
    }
    const beforeCount = working.length;
    const filtered = working.filter((c) => {
      if (c.trackIndex !== targetTrack) return true;
      const mid = c.startTime + c.duration * 0.5;
      return !(mid >= startSec - 0.01 && mid <= endSec + 0.01);
    });
    const removedCount = beforeCount - filtered.length;
    const packed = args.closeGaps !== false ? packTrackClipsContiguously(filtered, targetTrack) : filtered;
    return {
      clips: packed,
      tacks,
      log: `delete_time_range ${startSec.toFixed(1)}s–${endSec.toFixed(1)}s (-${removedCount} đoạn)`,
    };
  }

  if (call.tool === 'move_clip') {
    const target = resolveTargetClip(clips, args.clipId, args.clipIndex, args.trackIndex);
    if (!target) return { clips, tacks, ok: false, log: 'move_clip skipped (no clip)' };
    const nextStart = Math.max(0, finiteNum(args.startTime, target.startTime));
    const nextTrack =
      typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex)
        ? Math.max(0, Math.min(18, Math.round(args.trackIndex)))
        : target.trackIndex;
    const next = clips.map((c) =>
      c.id === target.id
        ? {
            ...c,
            startTime: Number(nextStart.toFixed(2)),
            trackIndex: nextTrack as any,
          }
        : c
    );
    const packed = nextTrack === 0 || target.trackIndex === 0 ? packTrackClipsContiguously(next, 0) : next;
    return { clips: packed, tacks, log: `move_clip ${target.id} -> ${nextStart.toFixed(2)}s` };
  }

  if (call.tool === 'duplicate_clip') {
    const src = resolveTargetClip(clips, args.clipId, args.clipIndex, args.trackIndex);
    if (!src) return { clips, tacks, ok: false, log: 'duplicate_clip skipped (no clip)' };
    const count = Math.floor(finiteClamp(args.count, 1, 1, 5));
    const nextTrack =
      typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex)
        ? (Math.max(0, Math.min(12, Math.round(args.trackIndex))) as any)
        : src.trackIndex;
    const clones: TimelineClip[] = [];
    for (let i = 0; i < count; i++) {
      const startTime =
        typeof args.startTime === 'number' && Number.isFinite(args.startTime) && i === 0
          ? Math.max(0, Number(args.startTime))
          : Number((src.startTime + src.duration * (i + 1)).toFixed(2));
      clones.push({
        ...src,
        id: `${src.id}-dup-${Date.now()}_${i}_${createSecureClientRandomToken(2)}`,
        name: `${src.name} (Copy)`,
        trackIndex: nextTrack,
        startTime,
      });
    }
    const merged = [...clips, ...clones];
    const packed = nextTrack === 0 ? packTrackClipsContiguously(merged, 0) : merged;
    return { clips: packed, tacks, log: `duplicate_clip ${src.name} (x${count})` };
  }

  if (call.tool === 'pack_track') {
    const trackIdx =
      typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex)
        ? Math.max(0, Math.min(12, Math.round(args.trackIndex)))
        : 0;
    const packed = packTrackClipsContiguously(clips, trackIdx as any);
    return { clips: packed, tacks, log: `pack_track ${trackIdx}` };
  }

  if (call.tool === 'add_text') {
    const text = String(args.text || 'Tiêu đề AI').trim();
    const startTime = Math.max(0, finiteNum(args.startTime, 0));
    const duration = Math.max(0.5, finiteNum(args.duration, 3.5));
    const targetTextTrack =
      typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex)
        ? Math.max(2, Math.min(16, Math.floor(args.trackIndex)))
        : allocateNonOverlappingTextTrackIndex(clips, startTime, duration, 2);
    const newClip = createDefaultClip({
      id: `ai-txt-${Date.now()}_${createSecureClientRandomToken(2)}`,
      name: text.slice(0, 28),
      trackIndex: targetTextTrack as any,
      startTime,
      duration,
      subtitleText: text,
      fontFamily: String(args.fontFamily || '"Plus Jakarta Sans", sans-serif'),
      fontSize: finiteClamp(args.fontSize, 32, 12, 180),
      textColor: String(args.textColor || '#FFFFFF'),
      textStrokeColor: String(args.textStrokeColor || '#000000'),
      textStrokeWidth: typeof args.textStrokeWidth === 'number' ? Number(args.textStrokeWidth) : 3,
      textBgColor: args.textBgColor ? String(args.textBgColor) : undefined,
      ...(typeof args.textBold === 'boolean' ? { textBold: args.textBold } : {}),
      ...(typeof args.textItalic === 'boolean' ? { textItalic: args.textItalic } : {}),
      ...(typeof args.posX === 'number' ? { posX: Number(args.posX) } : {}),
      ...(typeof args.posY === 'number' ? { posY: Number(args.posY) } : {}),
      ...(args.animIn ? { animIn: args.animIn as any, animationIn: args.animIn as any } : {}),
      ...(args.animOut ? { animationOut: args.animOut as any } : {}),
      colorHex: '#A45A49',
    });
    return {
      clips: [...clips, newClip],
      tacks,
      log: `add_text "${text.slice(0, 20)}" @ ${startTime.toFixed(1)}s`,
    };
  }

  if (call.tool === 'update_text') {
    const textClips = clips.filter(
      (c) => !c.stickerEmoji && (c.subtitleText !== undefined || c.trackIndex === 2)
    );
    if (textClips.length === 0) return { clips, tacks, ok: false, log: 'update_text skipped (no text clips)' };
    const scope = String(args.targetScope || '').toLowerCase();
    const matchText = typeof args.matchText === 'string' ? args.matchText.trim().toLowerCase() : '';
    const targetIds = new Set<string>();
    if (Array.isArray(args.clipIds) && args.clipIds.length > 0) {
      for (const id of args.clipIds) targetIds.add(String(id));
    } else if (scope === 'all') {
      for (const c of textClips) targetIds.add(c.id);
    } else if (args.clipId) {
      const found = textClips.find((c) => c.id === String(args.clipId));
      if (found) targetIds.add(found.id);
    } else if (matchText) {
      for (const c of textClips) {
        if ((c.subtitleText || c.name || '').toLowerCase().includes(matchText)) {
          targetIds.add(c.id);
        }
      }
    } else {
      targetIds.add(textClips[0].id);
    }
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'update_text skipped (no matching text)' };
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      const nextText = typeof args.text === 'string' && args.text.trim() ? args.text.trim() : c.subtitleText;
      return {
        ...c,
        ...(nextText !== undefined ? { subtitleText: nextText, name: nextText.slice(0, 28) } : {}),
        ...(typeof args.startTime === 'number' && args.startTime >= 0
          ? { startTime: Number(args.startTime.toFixed(2)) }
          : {}),
        ...(typeof args.duration === 'number' && args.duration >= 0.3
          ? { duration: Number(args.duration.toFixed(2)) }
          : {}),
        ...(typeof args.fontSize === 'number' ? { fontSize: Math.max(10, Math.min(140, args.fontSize)) } : {}),
        ...(args.fontFamily ? { fontFamily: String(args.fontFamily) } : {}),
        ...(args.textColor ? { textColor: String(args.textColor) } : {}),
        ...(args.textStrokeColor ? { textStrokeColor: String(args.textStrokeColor) } : {}),
        ...(args.textBgColor !== undefined
          ? { textBgColor: args.textBgColor ? String(args.textBgColor) : undefined }
          : {}),
        ...(typeof args.textBold === 'boolean' ? { textBold: args.textBold } : {}),
        ...(typeof args.textItalic === 'boolean' ? { textItalic: args.textItalic } : {}),
        ...(typeof args.posX === 'number' ? { posX: Number(args.posX) } : {}),
        ...(typeof args.posY === 'number' ? { posY: Number(args.posY) } : {}),
        ...(args.animIn ? { animIn: args.animIn as any, animationIn: args.animIn as any } : {}),
        ...(args.animOut ? { animationOut: args.animOut as any } : {}),
      };
    });
    return { clips: next, tacks, log: `update_text (${targetIds.size} text)` };
  }

  if (call.tool === 'add_effect') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'add_effect skipped (no clip)' };
    const rawTrans = String(args.transitionType || '').trim();
    const wantsRandomTrans = rawTrans.toLowerCase() === 'random' || String(args.transitionMode || '').toLowerCase() === 'random';
    const next = clips.map((c, idx) => {
      if (!targetIds.has(c.id)) return c;
      const resolvedTrans = wantsRandomTrans
        ? RANDOM_TRANSITION_POOL[idx % RANDOM_TRANSITION_POOL.length]
        : (rawTrans as TransitionPresetType);
      return {
        ...c,
        ...(args.visualEffect ? { visualEffect: args.visualEffect as VisualEffectType } : {}),
        ...(args.filterPreset ? { filterPreset: args.filterPreset as FilterPresetType } : {}),
        ...(rawTrans || wantsRandomTrans
          ? {
              transitionType: resolvedTrans,
              transitionDuration: typeof args.transitionDuration === 'number' ? Math.max(0.1, Math.min(3, args.transitionDuration)) : 0.6,
            }
          : {}),
      };
    });
    return { clips: next, tacks, ok: true, log: `add_effect (${targetIds.size} clip)` };
  }

  if (call.tool === 'add_keyframe') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'add_keyframe skipped (no clip)' };
    const relTimeSec = Math.max(0, finiteNum(args.relTimeSec, 0));
    const property = String(args.property || 'scale') as any;
    const value = finiteNum(args.value, 100);
    const next = clips.map((c) =>
      targetIds.has(c.id) ? upsertKeyframePropertyAtTime(c, property, value, c.startTime + relTimeSec) : c
    );
    return { clips: next, tacks, log: `add_keyframe ${property}=${value} @ +${relTimeSec}s (${targetIds.size} clip)` };
  }

  if (call.tool === 'set_speed') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_speed skipped (no clip)' };
    const nextSpeed = finiteClamp(args.speed, 1.0, 0.25, 4.0);
    let touchesMain = false;
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      if (c.trackIndex === 0) touchesMain = true;
      const oldSpeed = c.speed > 0 ? c.speed : 1.0;
      const ratio = oldSpeed / nextSpeed;
      const nextDuration = Number(Math.max(0.3, c.duration * ratio).toFixed(2));
      return {
        ...c,
        speed: Number(nextSpeed.toFixed(2)),
        duration: nextDuration,
        speedCurvePreset: 'none' as const,
        speedCurve: 'none' as const,
        speedCurveRange: undefined,
        speedRampPoints: undefined,
        speedCurveReversed: false,
      };
    });
    const packed = touchesMain ? packTrackClipsContiguously(next, 0) : next;
    return { clips: packed, tacks, log: `set_speed ${nextSpeed.toFixed(2)}x (${targetIds.size} clip)` };
  }

  if (call.tool === 'set_transform') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_transform skipped (no clip)' };
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      const hasScale = typeof args.scale === 'number' && Number.isFinite(args.scale);
      const nextScale = hasScale ? finiteClamp(args.scale, c.scale ?? 100, 10, 400) : c.scale;
      return {
        ...c,
        ...(hasScale ? { scale: nextScale, scaleX: nextScale, scaleY: nextScale } : {}),
        ...(typeof args.posX === 'number' && Number.isFinite(args.posX) ? { posX: Number(args.posX) } : {}),
        ...(typeof args.posY === 'number' && Number.isFinite(args.posY) ? { posY: Number(args.posY) } : {}),
        ...(typeof args.rotation === 'number' && Number.isFinite(args.rotation) ? { rotation: Number(args.rotation) } : {}),
        ...(typeof args.opacity === 'number' && Number.isFinite(args.opacity)
          ? { opacity: Math.max(0, Math.min(100, Number(args.opacity))) }
          : {}),
        ...(typeof args.flipH === 'boolean' ? { flipH: args.flipH } : {}),
        ...(typeof args.flipV === 'boolean' ? { flipV: args.flipV } : {}),
      };
    });
    return { clips: next, tacks, log: `set_transform (${targetIds.size} clip)` };
  }

  if (call.tool === 'set_crop') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_crop skipped (no clip)' };
    const clampCrop = (v: unknown) => finiteClamp(v, 0, 0, 45);
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      return {
        ...c,
        ...(typeof args.cropLeft === 'number' && Number.isFinite(args.cropLeft) ? { cropLeft: clampCrop(args.cropLeft) } : {}),
        ...(typeof args.cropTop === 'number' && Number.isFinite(args.cropTop) ? { cropTop: clampCrop(args.cropTop) } : {}),
        ...(typeof args.cropRight === 'number' && Number.isFinite(args.cropRight) ? { cropRight: clampCrop(args.cropRight) } : {}),
        ...(typeof args.cropBottom === 'number' && Number.isFinite(args.cropBottom) ? { cropBottom: clampCrop(args.cropBottom) } : {}),
        ...(typeof args.cropRotateDeg === 'number' && Number.isFinite(args.cropRotateDeg)
          ? { cropRotateDeg: Number(args.cropRotateDeg) }
          : {}),
        ...(args.cropAspectPreset ? { cropAspectPreset: args.cropAspectPreset as any } : {}),
      };
    });
    return { clips: next, tacks, log: `set_crop (${targetIds.size} clip)` };
  }

  if (call.tool === 'set_playback') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_playback skipped (no clip)' };
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      return {
        ...c,
        ...(typeof args.reversed === 'boolean' ? { reversed: args.reversed } : {}),
        ...(typeof args.disabled === 'boolean' ? { disabled: args.disabled } : {}),
        ...(typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex)
          ? { trackIndex: Math.max(0, Math.min(12, Math.round(args.trackIndex))) as any }
          : {}),
      };
    });
    return { clips: next, tacks, log: `set_playback (${targetIds.size} clip)` };
  }

  if (call.tool === 'set_adjustments') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_adjustments skipped (no clip)' };
    const clampAdj = (v: unknown, min = -100, max = 100) => finiteClamp(v, 0, min, max);
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      return {
        ...c,
        ...(typeof args.brightness === 'number' && Number.isFinite(args.brightness) ? { brightness: clampAdj(args.brightness) } : {}),
        ...(typeof args.contrast === 'number' && Number.isFinite(args.contrast) ? { contrast: clampAdj(args.contrast) } : {}),
        ...(typeof args.saturation === 'number' && Number.isFinite(args.saturation) ? { saturation: clampAdj(args.saturation) } : {}),
        ...(typeof args.temperature === 'number' && Number.isFinite(args.temperature) ? { warmth: clampAdj(args.temperature) } : {}),
        ...(typeof args.sharpness === 'number' && Number.isFinite(args.sharpness) ? { sharpen: clampAdj(args.sharpness, 0, 100) } : {}),
        ...(typeof args.vignette === 'number' && Number.isFinite(args.vignette) ? { vignette: clampAdj(args.vignette, 0, 100) } : {}),
        ...(args.filterPreset ? { filterPreset: args.filterPreset as FilterPresetType } : {}),
      };
    });
    return { clips: next, tacks, log: `set_adjustments (${targetIds.size} clip)` };
  }

  if (call.tool === 'set_background_removal') {
    const targetIds = resolveTargetClipIds(clips, args);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_background_removal skipped (no clip)' };
    const enabled = args.enabled !== false;
    const isGreenScreen = args.mode === 'green_screen';
    const next = clips.map((c) =>
      targetIds.has(c.id)
        ? {
            ...c,
            ...(enabled
              ? isGreenScreen
                ? { removeBg: true, autoCutout: false }
                : { autoCutout: true, removeBg: false }
              : { removeBg: false, autoCutout: false }),
          }
        : c
    );
    return { clips: next, tacks, log: `set_background_removal=${enabled} (${targetIds.size} clip)` };
  }

  if (call.tool === 'project_action') {
    const parts: string[] = [];
    if (args.aspectRatio) parts.push(`aspectRatio=${args.aspectRatio}`);
    if (args.runAutoCaptions) parts.push('runAutoCaptions=true');
    return { clips, tacks, log: `project_action (${parts.join(', ') || 'noop'})` };
  }

  if (call.tool === 'add_sticker') {
    const stk = findBestStickerFromQuery(args.query, args.stickerEmoji);
    const startTime = Math.max(0, finiteNum(args.startTime, 0));
    const duration = Math.max(0.5, finiteNum(args.duration, 3.5));
    const targetTrack =
      typeof args.trackIndex === 'number' && Number.isFinite(args.trackIndex)
        ? Math.max(2, Math.min(16, Math.floor(args.trackIndex)))
        : allocateNonOverlappingTextTrackIndex(clips, startTime, duration, 2);
    const stickerClip = createDefaultClip({
      id: `stk-ai-${Date.now()}_${createSecureClientRandomToken(2)}`,
      name: `${stk.icon} ${stk.label}`,
      trackIndex: targetTrack as any,
      startTime: Number(startTime.toFixed(2)),
      duration: Number(duration.toFixed(2)),
      scale: typeof args.scale === 'number' ? Math.max(20, Math.min(300, args.scale)) : 100,
      posX: typeof args.posX === 'number' ? Number(args.posX) : 0,
      posY: typeof args.posY === 'number' ? Number(args.posY) : -120,
      stickerType: stk.id,
      stickerEmoji: stk.icon,
      stickerText: String(args.stickerText || stk.badgeText || ''),
      stickerSubText: stk.badgeSubText || '',
      textColor: stk.badgeColor || '#FFFFFF',
      ...(stk.badgeBg ? { textBgColor: stk.badgeBg } : {}),
      colorHex: '#6D28D9',
    });
    return {
      clips: [...clips, stickerClip],
      tacks,
      log: `add_sticker ${stk.icon} ("${stk.label}") @ ${startTime.toFixed(1)}s`,
    };
  }

  if (call.tool === 'add_audio') {
    const sfx = findBestAudioSfxFromQuery(args.query, args.presetId);
    const startTime = Math.max(0, finiteNum(args.startTime, 0));
    const duration = Math.max(0.3, finiteNum(args.duration, finiteNum(sfx.durationSec, 2.0)));
    const isBgm = sfx.subCat === 'bgm' || sfx.id.startsWith('bgm_');
    let mediaUrl = sfx.assetUrl || '';
    if (!mediaUrl && typeof window !== 'undefined') {
      try {
        mediaUrl = webAudioEngine.generateSfxWavBlobUrl(sfx.id);
      } catch {
        mediaUrl = '';
      }
    }
    const targetAudioTrack = allocateNonOverlappingAudioTrackIndex(clips, startTime, duration, 1);
    const audioClip = createDefaultClip({
      id: `sfx-ai-${Date.now()}_${createSecureClientRandomToken(2)}`,
      name: sfx.isRealAudio ? `${sfx.label}.mp3` : `SFX_${sfx.label}`,
      filePath: mediaUrl || sfx.assetUrl || '',
      mediaKind: 'audio',
      trackIndex: targetAudioTrack as any,
      startTime: Number(startTime.toFixed(2)),
      duration: Number(duration.toFixed(2)),
      sourceDuration: Number((sfx.durationSec || duration).toFixed(2)),
      volume: typeof args.volume === 'number' ? Math.max(0, Math.min(200, args.volume)) : isBgm ? 55 : 100,
      colorHex: sfx.isRealAudio ? '#0EA5E9' : '#0284C7',
      ...(mediaUrl ? { mediaUrl } : {}),
      sfxType: (['whoosh', 'beep', 'bassdrop', 'ding'].includes(sfx.id)
        ? sfx.id
        : undefined) as 'whoosh' | 'beep' | 'bassdrop' | 'ding' | undefined,
      normalizeLoudness: true,
      loudnessTargetLufs: SOUND_CUE_DEFAULTS.targetMasterLufs as -14,
    });
    if (typeof window !== 'undefined' && args.playPreview !== false && mediaUrl) {
      try {
        webAudioEngine.playSfx(sfx.id, isBgm ? 0.55 : 0.85, mediaUrl);
      } catch {
        // Ignore headless preview error
      }
    }
    return {
      clips: [...clips, audioClip],
      tacks,
      log: `add_audio "${sfx.label}" @ ${startTime.toFixed(1)}s`,
    };
  }

  if (call.tool === 'add_motif') {
    const presetId = (args.presetId || 'lower_third') as MotifPresetId;
    const presetMeta = MOTIF_PRESET_CATALOG.find((p) => p.id === presetId) || MOTIF_PRESET_CATALOG[0];
    const startTime = Math.max(0, finiteNum(args.startTime, 0));
    const duration = Math.max(0.8, finiteNum(args.duration, presetMeta.defaultDurationSec));
    const title = String(args.title || presetMeta.defaultTitle);
    const subtitle = args.subtitle !== undefined ? String(args.subtitle) : presetMeta.defaultSubtitle;
    const accentColor = String(args.accentColor || presetMeta.defaultAccent);

    const motifClip = createDefaultClip({
      id: `ai-motif-${Date.now()}_${createSecureClientRandomToken(2)}`,
      name: `Motif: ${title}`,
      trackIndex: 4,
      startTime,
      duration,
      colorHex: '#7C3AED',
      motifConfig: {
        presetId,
        title,
        subtitle,
        accentColor,
        position: (args.position as any) || presetMeta.defaultPosition,
        paramValue: typeof args.paramValue === 'number' ? args.paramValue : undefined,
      },
    });
    return {
      clips: [...clips, motifClip],
      tacks,
      log: `add_motif ${presetId} ("${title}") @ ${startTime.toFixed(1)}s`,
    };
  }

  if (call.tool === 'set_audio') {
    const targetIds = resolveTargetClipIds(clips, args, true);
    if (targetIds.size === 0) return { clips, tacks, ok: false, log: 'set_audio skipped (no clip)' };
    const next = clips.map((c) => {
      if (!targetIds.has(c.id)) return c;
      return {
        ...c,
        ...(typeof args.volume === 'number' ? { volume: Math.max(0, Math.min(200, args.volume)) } : {}),
        ...(typeof args.muted === 'boolean' ? { muted: args.muted } : {}),
        ...(typeof args.normalizeLoudness === 'boolean' ? { normalizeLoudness: args.normalizeLoudness } : {}),
        ...(typeof args.fadeIn === 'number' ? { fadeIn: Math.max(0, Math.min(5, args.fadeIn)) } : {}),
        ...(typeof args.fadeOut === 'number' ? { fadeOut: Math.max(0, Math.min(5, args.fadeOut)) } : {}),
      };
    });
    return { clips: next, tacks, log: `set_audio (${targetIds.size} clip)` };
  }

  if (call.tool === 'add_tack') {
    const newTack: TimelineTack = {
      id: `tack_${Date.now()}_${createSecureClientRandomToken(3)}`,
      startTime: Math.max(0, finiteNum(args.startTime, 0)),
      endTime:
        args.endTime !== undefined && Number.isFinite(Number(args.endTime))
          ? Math.max(0, Number(args.endTime))
          : undefined,
      title: String(args.title || 'AI Review Note'),
      comment: String(args.comment || ''),
      author: 'assistant',
      status: 'pending',
      suggestedAction: args.suggestedAction ? String(args.suggestedAction) : undefined,
      clipId: args.clipId ? String(args.clipId) : undefined,
      color: String(args.color || '#F59E0B'),
      replies: [],
      createdAt: new Date().toISOString(),
    };
    return {
      clips,
      tacks: [...tacks, newTack].sort((a, b) => a.startTime - b.startTime),
      log: `add_tack "${newTack.title}" @ ${newTack.startTime.toFixed(1)}s`,
    };
  }

  return { clips, tacks, ok: false, log: `Unknown tool: ${String(call.tool)}` };
}

export function executeAgentToolPlan(
  baselineClips: TimelineClip[],
  baselineTacks: TimelineTack[],
  toolCalls: TimelineToolCall[],
  replyText: string,
  providerUsed: string
): AgentProposalResult {
  let workingClips = baselineClips.map((c) => ({ ...c }));
  let workingTacks = baselineTacks.map((t) => ({ ...t }));
  const logs: string[] = [];
  let projectAction: AiProjectAction | undefined;

  for (const call of toolCalls) {
    if (call.tool === 'project_action') {
      const args = call.args || {};
      projectAction = mergeProjectActionFromArgs(projectAction, args);
    }
    const res = executeTimelineToolCall(workingClips, workingTacks, call);
    workingClips = res.clips;
    workingTacks = res.tacks;
    logs.push(res.log);
  }

  const baselineTackIds = new Set(baselineTacks.map((t) => t.id));
  const diff = computeTimelineDiff(baselineClips, workingClips);
  return {
    replyText,
    providerUsed,
    toolCalls,
    logs,
    proposedClips: workingClips,
    addedTacks: workingTacks.filter((t) => !baselineTackIds.has(t.id)),
    diff,
    ...(projectAction ? { projectAction } : {}),
  };
}

function parseTimestampToken(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  if (clean.includes(':')) {
    const parts = clean.split(':').map(Number);
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n))) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  const num = Number(clean);
  return Number.isFinite(num) ? num : 0;
}

function isExplicitTextOverlayCommand(prompt: string): boolean {
  const lower = prompt.toLowerCase();
  if (
    lower.includes('thêm chữ') ||
    lower.includes('viết chữ') ||
    lower.includes('chèn chữ') ||
    lower.includes('tạo chữ') ||
    lower.includes('thêm text') ||
    lower.includes('viết text') ||
    lower.includes('chèn text') ||
    lower.includes('tạo text') ||
    lower.includes('đổi text') ||
    lower.includes('thêm tiêu đề') ||
    lower.includes('viết tiêu đề') ||
    lower.includes('chèn tiêu đề') ||
    lower.includes('tạo tiêu đề') ||
    lower.includes('add text') ||
    lower.includes('insert text')
  ) {
    return true;
  }
  return /(?:^|[\s,.;:!?("'“])(tiêu đề|hook)(?=$|[\s,.;:!?"'”\-:])/i.test(lower);
}

function extractRequestedTextColor(prompt: string): string | undefined {
  const hexMatch = prompt.match(/#[0-9a-fA-F]{6}\b/);
  if (hexMatch) return hexMatch[0].toUpperCase();
  const lower = prompt.toLowerCase();
  if (lower.includes('màu trắng') || lower.includes('chữ trắng') || lower.includes('white')) return '#FFFFFF';
  if (lower.includes('màu vàng') || lower.includes('chữ vàng') || lower.includes('yellow')) return '#FDE047';
  if (lower.includes('màu đỏ') || lower.includes('chữ đỏ') || lower.includes('red')) return '#EF4444';
  if (lower.includes('màu xanh dương') || lower.includes('xanh lam') || lower.includes('blue')) return '#3B82F6';
  if (lower.includes('màu xanh lá') || lower.includes('green')) return '#22C55E';
  if (lower.includes('màu xanh') || lower.includes('cyan')) return '#06B6D4';
  if (lower.includes('màu đen') || lower.includes('chữ đen') || lower.includes('black')) return '#111827';
  if (lower.includes('màu hồng') || lower.includes('pink')) return '#EC4899';
  if (lower.includes('màu cam') || lower.includes('orange')) return '#F97316';
  if (lower.includes('màu tím') || lower.includes('purple')) return '#A855F7';
  return undefined;
}

function hasExplicitVideoColorCommand(prompt: string, isTextOverlay: boolean): boolean {
  const lower = prompt.toLowerCase();
  const strongColorTerms =
    lower.includes('điện ảnh') ||
    lower.includes('cinematic') ||
    lower.includes('đen trắng') ||
    lower.includes('bộ lọc') ||
    lower.includes('lọc màu') ||
    lower.includes('chỉnh màu') ||
    lower.includes('tông màu') ||
    lower.includes('màu phim') ||
    lower.includes('vivid') ||
    lower.includes('vintage') ||
    lower.includes('cổ điển') ||
    lower.includes('tương phản') ||
    lower.includes('làm đẹp') ||
    /(?:^|[\s,.;])(filter|bw|warm|cool)(?=$|[\s,.;])/i.test(lower);

  if (isTextOverlay) {
    // Only grade the video when user asks for text AND explicitly mentions video color/filter terms.
    return (
      strongColorTerms ||
      lower.includes('chỉnh màu video') ||
      lower.includes('màu video') ||
      lower.includes('sáng video') ||
      lower.includes('làm nét video')
    );
  }

  return (
    strongColorTerms ||
    lower.includes('màu sắc') ||
    lower.includes('chỉnh màu') ||
    lower.includes('độ bão hòa') ||
    lower.includes('bão hòa') ||
    lower.includes('chỉnh sáng') ||
    lower.includes('ánh sáng') ||
    lower.includes('độ sáng') ||
    lower.includes('sáng hơn') ||
    lower.includes('tối hơn') ||
    lower.includes('làm nét') ||
    lower.includes('rõ nét') ||
    lower.includes('độ nét') ||
    /(?:^|[\s,.;])(color\s*grade|saturation|brightness|contrast|sharpen|vignette|temperature|lut)(?=$|[\s,.;])/i.test(
      lower
    )
  );
}

function isToolCallPermittedForPrompt(
  call: TimelineToolCall,
  prompt: string
): { allowed: boolean; reason?: string } {
  if (call.tool === 'set_adjustments') {
    const wantsText = isExplicitTextOverlayCommand(prompt);
    if (!hasExplicitVideoColorCommand(prompt, wantsText)) {
      return {
        allowed: false,
        reason:
          'Rejected set_adjustments: user did not request color grading or filter presets. Use apply_transitions_batch/add_effect for transitions or visual effects.',
      };
    }
  }
  return { allowed: true };
}

function reconcileAgentReplyWithExecution(
  rawReplyText: string,
  baselineClips: TimelineClip[],
  workingClips: TimelineClip[],
  executedCalls: TimelineToolCall[],
  executedLogs: string[],
  modelLabel: string
): string {
  const beforeVideo = baselineClips.filter((c) => c.trackIndex === 0 && !c.disabled).length;
  const afterVideo = workingClips.filter((c) => c.trackIndex === 0 && !c.disabled).length;
  const beforeAudio = baselineClips.filter(
    (c) => !c.disabled && (c.trackIndex === 1 || c.mediaKind === 'audio')
  ).length;
  const afterAudio = workingClips.filter(
    (c) => !c.disabled && (c.trackIndex === 1 || c.mediaKind === 'audio')
  ).length;
  const addedAudioCount = Math.max(0, afterAudio - beforeAudio);
  const transitionCount = workingClips.filter(
    (c) => c.trackIndex === 0 && !c.disabled && c.transitionType && c.transitionType !== 'none'
  ).length;

  const cleanRaw = String(rawReplyText || '').trim();
  const claimedPartsMatch = cleanRaw.match(/(?:chia|cắt|tách)[^.\n]{0,40}?(\d+)\s*(?:đoạn|phần)/i);
  const claimedParts = claimedPartsMatch ? Number(claimedPartsMatch[1]) : 0;
  const claimedAudioMatch = cleanRaw.match(/(?:thêm|chèn)[^.\n]{0,40}?(\d+)\s*(?:đoạn\s*)?(?:âm thanh|sfx|nhạc)/i);
  const claimedAudio = claimedAudioMatch ? Number(claimedAudioMatch[1]) : 0;
  const claimsAudioText = /(?:đã|hoàn tất)[^.\n]{0,50}(?:thêm|chèn)[^.\n]{0,30}(?:âm thanh|sfx|nhạc)/i.test(cleanRaw);

  const hasMismatch =
    (claimedParts >= 2 && afterVideo !== claimedParts) ||
    (claimedAudio >= 1 && addedAudioCount !== claimedAudio) ||
    (claimsAudioText && addedAudioCount === 0);

  if (cleanRaw && !hasMismatch) {
    return cleanRaw;
  }

  const summaryParts: string[] = [];
  if (afterVideo !== beforeVideo) {
    summaryParts.push(`chia Track chính thành ${afterVideo} đoạn`);
  }
  if (
    executedCalls.some((c) => c.tool === 'apply_transitions_batch' || (c.tool === 'add_effect' && c.args?.transitionType)) &&
    transitionCount > 0
  ) {
    summaryParts.push(`gắn chuyển tiếp cho ${transitionCount} đoạn`);
  }
  if (addedAudioCount > 0) {
    summaryParts.push(`thêm ${addedAudioCount} âm thanh lên Track Audio`);
  }
  const otherTools = executedCalls.filter(
    (c) =>
      !['split_equal_parts', 'split_clip', 'apply_transitions_batch', 'add_audio_batch', 'add_audio'].includes(
        c.tool
      )
  );
  if (summaryParts.length === 0 && executedLogs.length > 0) {
    return `TDOCUT AI (${modelLabel}) đã thực hiện: ${executedLogs.join('; ')}.`;
  }
  if (otherTools.length > 0) {
    summaryParts.push(`${otherTools.length} thao tác khác`);
  }
  if (summaryParts.length === 0) {
    return cleanRaw || `TDOCUT AI (${modelLabel}) chưa thực hiện thay đổi nào trên Timeline.`;
  }
  return `TDOCUT AI (${modelLabel}) đã thực hiện thực tế trên Timeline: ${summaryParts.join(', ')}.`;
}

function extractRequestedSplitPartCount(prompt: string): number {
  const partsMatch = prompt.match(
    /(?:cắt|chia|tách)(?:\s+(?:video|clip|ra|làm|thành|vào))*?\s*(\d+)\s*(?:đoạn|phần|khúc|clip|mảnh|miếng|part|parts|segment|segments|piece|pieces)(?=$|[\s,.;:!?])/i
  );
  if (partsMatch) {
    const n = Number(partsMatch[1]);
    if (Number.isFinite(n) && n >= 2) return Math.min(24, Math.floor(n));
  }
  const cutsMatch = prompt.match(
    /(?:cắt|chia|tách)(?:\s+(?:làm|thành|ra|thêm))?\s*(\d+)\s*(?:nhát|lần)(?=$|[\s,.;:!?])/i
  );
  if (cutsMatch) {
    const cuts = Number(cutsMatch[1]);
    if (Number.isFinite(cuts) && cuts >= 1) return Math.min(25, Math.floor(cuts) + 1);
  }
  return 0;
}

/**
 * Deterministic smart local planner (works offline or rescues malformed responses so TDOCUT AI obeys exact edits).
 */
export function planTimelineEditsOffline(
  prompt: string,
  clips: TimelineClip[],
  playheadSec: number = 0
): { replyText: string; toolCalls: TimelineToolCall[] } {
  const lower = prompt.toLowerCase();
  const toolCalls: TimelineToolCall[] = [];
  const mainClips = clips.filter((c) => !c.disabled && c.trackIndex === 0);
  const activeClips = mainClips.length > 0 ? mainClips : clips.filter((c) => !c.disabled);
  const primaryClip =
    activeClips.find((c) => playheadSec >= c.startTime && playheadSec < c.startTime + c.duration) ||
    activeClips[0] ||
    clips[0];
  const wantsExplicitTextOverlay = isExplicitTextOverlayCommand(prompt);
  const applyAll =
    /(?<![\p{L}\p{N}])(?:tất cả|toàn bộ|hết clip|all clips|every clip)(?![\p{L}\p{N}])/iu.test(prompt) ||
    mainClips.length > 1;
  const targetClipArgs = applyAll
    ? { targetScope: 'all' }
    : primaryClip
    ? { clipId: primaryClip.id }
    : {};

  // 1. Project-level actions (Aspect Ratio / Auto Captions)
  const ratioMatch = lower.match(/\b(9:16|16:9|1:1|4:3)\b/);
  if (
    ratioMatch ||
    lower.includes('khung dọc') ||
    lower.includes('video dọc') ||
    lower.includes('tiktok') ||
    lower.includes('khung ngang') ||
    lower.includes('youtube') ||
    lower.includes('khung vuông')
  ) {
    const chosenRatio = ratioMatch
      ? (ratioMatch[1] as '9:16' | '16:9' | '1:1' | '4:3')
      : lower.includes('vuông')
      ? '1:1'
      : lower.includes('ngang') || lower.includes('youtube')
      ? '16:9'
      : '9:16';
    toolCalls.push({ tool: 'project_action', args: { aspectRatio: chosenRatio } });
  }
  if (
    lower.includes('tạo phụ đề') ||
    lower.includes('phụ đề tự động') ||
    lower.includes('phụ đề song ngữ') ||
    lower.includes('auto caption')
  ) {
    const inferredCapOpts = extractCaptionOptionsFromPrompt(prompt);
    toolCalls.push({
      tool: 'project_action',
      args: {
        runAutoCaptions: true,
        ...inferredCapOpts,
      },
    });
  }

  // 2. Exact time range cut / trim / multi-cut / split
  const rangeMatch = prompt.match(
    /(?:từ|đoạn|khoảng)\s*(\d+(?::\d{1,2}){0,2}(?:[.,]\d+)?)\s*(?:s|giây|g)?\s*(?:đến|tới|-|->)\s*(\d+(?::\d{1,2}){0,2}(?:[.,]\d+)?)\s*(?:s|giây|g)?/i
  );
  if (
    rangeMatch &&
    (lower.includes('cắt') || lower.includes('bỏ') || lower.includes('xóa'))
  ) {
    const startSec = parseTimestampToken(rangeMatch[1]);
    const endSec = parseTimestampToken(rangeMatch[2]);
    if (endSec > startSec + 0.05) {
      toolCalls.push({
        tool: 'delete_time_range',
        args: { startSec, endSec, trackIndex: 0, closeGaps: true },
      });
    }
  } else if (lower.includes('cắt') || lower.includes('chia') || lower.includes('split') || lower.includes('trim') || lower.includes('bỏ đầu') || lower.includes('bỏ cuối')) {
    const isConversationalQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|viết|hãy viết|tạo kịch bản|lên ý tưởng|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (isConversationalQuestion && toolCalls.length === 0) {
      return {
        replyText:
          'Để tôi giải đáp chi tiết theo yêu cầu của bạn, hãy kiểm tra API Key trong tab "API Keys & Model" nhé.\n' +
          'Ngoài ra, nếu muốn cắt trực tiếp trên Timeline, bạn có thể ra lệnh như: "Cắt làm 3 đoạn", "Cắt từ 2s đến 5s", hoặc "Cắt tại 4s".',
        toolCalls: [],
      };
    }

    const sortedActive = [...activeClips].sort((a, b) => a.startTime - b.startTime);
    const requestedParts = extractRequestedSplitPartCount(prompt);

    if (requestedParts >= 2 && sortedActive.length > 0) {
      const cutsDesired = requestedParts - 1;
      const targetSingleClip =
        (lower.includes('clip này') || lower.includes('đoạn này')) && primaryClip && primaryClip.duration > 0.5
          ? primaryClip
          : null;

      if (targetSingleClip || sortedActive.length === 1) {
        const clipToDivide = targetSingleClip || sortedActive[0];
        const minSeg = 0.15;
        if (clipToDivide.duration > minSeg * 2) {
          for (let i = 1; i <= cutsDesired; i++) {
            const t = Number((clipToDivide.startTime + (clipToDivide.duration * i) / requestedParts).toFixed(2));
            if (
              t > clipToDivide.startTime + minSeg &&
              t < clipToDivide.startTime + clipToDivide.duration - minSeg
            ) {
              toolCalls.push({
                tool: 'split_clip',
                args: { timeSec: t, trackIndex: clipToDivide.trackIndex },
              });
            }
          }
        }
      } else {
        const spanStart = sortedActive[0].startTime;
        const lastClip = sortedActive[sortedActive.length - 1];
        const spanEnd = lastClip.startTime + lastClip.duration;
        const spanDur = spanEnd - spanStart;
        const minMargin = 0.12;
        const plannedTimes: number[] = [];

        for (let i = 1; i <= cutsDesired; i++) {
          const t = Number((spanStart + (spanDur * i) / requestedParts).toFixed(2));
          const hitsInside = sortedActive.some(
            (c) => t > c.startTime + minMargin && t < c.startTime + c.duration - minMargin
          );
          if (hitsInside && !plannedTimes.some((p) => Math.abs(p - t) < minMargin)) {
            plannedTimes.push(t);
          }
        }

        // If some even divisions landed directly on existing clip seams, subdivide longest segments to honor cut count.
        if (plannedTimes.length < cutsDesired) {
          const workingSegments = sortedActive.map((c) => ({
            start: c.startTime,
            end: c.startTime + c.duration,
            trackIndex: c.trackIndex,
          }));
          for (const t of plannedTimes) {
            const idx = workingSegments.findIndex((s) => t > s.start + minMargin && t < s.end - minMargin);
            if (idx >= 0) {
              const seg = workingSegments[idx];
              workingSegments.splice(
                idx,
                1,
                { start: seg.start, end: t, trackIndex: seg.trackIndex },
                { start: t, end: seg.end, trackIndex: seg.trackIndex }
              );
            }
          }
          while (plannedTimes.length < cutsDesired) {
            const longestIdx = workingSegments
              .map((s, idx) => ({ idx, dur: s.end - s.start }))
              .sort((a, b) => b.dur - a.dur)[0];
            if (!longestIdx || longestIdx.dur <= minMargin * 2.5) break;
            const seg = workingSegments[longestIdx.idx];
            const mid = Number(((seg.start + seg.end) * 0.5).toFixed(2));
            plannedTimes.push(mid);
            workingSegments.splice(
              longestIdx.idx,
              1,
              { start: seg.start, end: mid, trackIndex: seg.trackIndex },
              { start: mid, end: seg.end, trackIndex: seg.trackIndex }
            );
          }
        }

        for (const t of plannedTimes.sort((a, b) => a - b)) {
          toolCalls.push({
            tool: 'split_clip',
            args: { timeSec: t, trackIndex: sortedActive[0].trackIndex },
          });
        }
      }
    } else if (primaryClip) {
      const trimSecMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:s|giây)\b/i);
      const trimSec = trimSecMatch ? Math.max(0.5, Number(trimSecMatch[1].replace(',', '.'))) : 2;
      if ((lower.includes('cắt đầu') || lower.includes('bỏ đầu')) && primaryClip.duration > trimSec + 0.5) {
        toolCalls.push({
          tool: 'trim_clip',
          args: { clipId: primaryClip.id, trimStartDeltaSec: trimSec },
        });
      } else if ((lower.includes('cắt đuôi') || lower.includes('cắt cuối') || lower.includes('bỏ cuối')) && primaryClip.duration > trimSec + 0.5) {
        toolCalls.push({
          tool: 'trim_clip',
          args: { clipId: primaryClip.id, trimEndDeltaSec: trimSec },
        });
      } else {
        const atMatch = prompt.match(/(?:tại|ở)\s*(\d+(?::\d{1,2}){0,2}(?:[.,]\d+)?)\s*(?:s|giây)?/i);
        const explicitSec = atMatch ? parseTimestampToken(atMatch[1]) : 0;
        const isFollowUpMoreCut = /(?:cắt\s*(?:nữa|tiếp|thêm)|chia\s*(?:nữa|tiếp|thêm)|cut\s*(?:again|more))/i.test(
          lower
        );
        const clipUnderPlayhead = sortedActive.find(
          (c) => playheadSec > c.startTime + 0.25 && playheadSec < c.startTime + c.duration - 0.25
        );
        const longestClip = [...sortedActive]
          .filter((c) => c.duration > 0.5)
          .sort((a, b) => b.duration - a.duration)[0];

        if (explicitSec > 0) {
          const explicitTarget = sortedActive.find(
            (c) => explicitSec > c.startTime + 0.15 && explicitSec < c.startTime + c.duration - 0.15
          );
          if (explicitTarget) {
            toolCalls.push({
              tool: 'split_clip',
              args: { timeSec: Number(explicitSec.toFixed(2)), clipId: explicitTarget.id },
            });
          }
        } else if (!isFollowUpMoreCut && clipUnderPlayhead) {
          toolCalls.push({
            tool: 'split_clip',
            args: { timeSec: Number(playheadSec.toFixed(2)), clipId: clipUnderPlayhead.id },
          });
        } else if (longestClip) {
          const midSec = Number((longestClip.startTime + longestClip.duration * 0.5).toFixed(2));
          toolCalls.push({
            tool: 'split_clip',
            args: { timeSec: midSec, clipId: longestClip.id },
          });
        }
      }
    }
  } else if (
    (lower.includes('xóa chữ') || lower.includes('xóa phụ đề')) &&
    clips.some((c) => !c.stickerEmoji && (Boolean(c.subtitleText) || c.trackIndex === 2))
  ) {
    const txtIds = clips
      .filter((c) => !c.stickerEmoji && (Boolean(c.subtitleText) || c.trackIndex === 2))
      .map((c) => c.id);
    if (txtIds.length > 0) {
      toolCalls.push({ tool: 'delete_clips', args: { clipIds: txtIds, closeGaps: false } });
    }
  }

  // 3. Speed
  if (
    lower.includes('tốc độ') ||
    lower.includes('tăng tốc') ||
    lower.includes('chạy nhanh') ||
    lower.includes('nhanh hơn') ||
    lower.includes('chậm lại') ||
    lower.includes('chậm hơn') ||
    lower.includes('slow') ||
    lower.includes('speed')
  ) {
    const isConversationalQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|viết|hãy viết|tạo kịch bản|lên ý tưởng|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (isConversationalQuestion && toolCalls.length === 0) {
      return {
        replyText:
          'Để tôi viết nội dung / giải đáp chi tiết theo yêu cầu của bạn, hãy kết nối hoặc kiểm tra API Key trong tab "API Keys & Model" nhé.\n' +
          'Ngoài ra, nếu muốn chỉnh sửa trực tiếp lên Timeline ở chế độ Local, bạn có thể ra lệnh cụ thể như: "Cắt làm 3 đoạn", "Cắt từ 2s đến 5s", "Tăng tốc 1.25x", "Đổi sang 9:16", "Tắt tiếng", hoặc "Thêm text Xin chào".',
        toolCalls: [],
      };
    }
    if (primaryClip) {
      const spdMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*x\b/i);
      const speedVal = spdMatch
        ? Number(spdMatch[1].replace(',', '.'))
        : lower.includes('chậm') || lower.includes('slow')
        ? 0.75
        : 1.25;
      toolCalls.push({
        tool: 'set_speed',
        args: { ...targetClipArgs, speed: Math.max(0.25, Math.min(4.0, speedVal)) },
      });
    }
  }

  // 4. Audio (mute, unmute, volume, fade)
  if (
    lower.includes('tắt tiếng') ||
    lower.includes('bật tiếng') ||
    lower.includes('mở tiếng') ||
    lower.includes('mute') ||
    lower.includes('âm lượng') ||
    lower.includes('âm thanh') ||
    lower.includes('volume') ||
    lower.includes('fade')
  ) {
    const isConversationalQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|viết|hãy viết|tạo kịch bản|lên ý tưởng|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (isConversationalQuestion && toolCalls.length === 0) {
      return {
        replyText:
          'Để tôi viết nội dung / giải đáp chi tiết theo yêu cầu của bạn, hãy kết nối hoặc kiểm tra API Key trong tab "API Keys & Model" nhé.\n' +
          'Ngoài ra, nếu muốn chỉnh sửa trực tiếp lên Timeline ở chế độ Local, bạn có thể ra lệnh cụ thể như: "Cắt làm 3 đoạn", "Cắt từ 2s đến 5s", "Tăng tốc 1.25x", "Đổi sang 9:16", "Tắt tiếng", hoặc "Thêm text Xin chào".',
        toolCalls: [],
      };
    }
    if (primaryClip) {
      const volMatch = prompt.match(/(\d{1,3})\s*%/);
      const isMute = lower.includes('tắt tiếng') || lower.includes('mute');
      const isUnmute = lower.includes('bật tiếng') || lower.includes('mở tiếng');
      toolCalls.push({
        tool: 'set_audio',
        args: {
          ...targetClipArgs,
          ...(isMute ? { muted: true } : isUnmute ? { muted: false, volume: volMatch ? Number(volMatch[1]) : 100 } : { volume: volMatch ? Number(volMatch[1]) : 80 }),
          ...(lower.includes('fade') ? { fadeIn: 0.6, fadeOut: 0.8 } : {}),
        },
      });
    }
  }

  // 5. Transform (flip, rotate, scale)
  if (lower.includes('lật') || lower.includes('flip') || lower.includes('xoay') || lower.includes('rotate') || lower.includes('phóng to') || lower.includes('thu nhỏ')) {
    const isConversationalQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|viết|hãy viết|tạo kịch bản|lên ý tưởng|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (isConversationalQuestion && toolCalls.length === 0) {
      return {
        replyText:
          'Để tôi viết nội dung / giải đáp chi tiết theo yêu cầu của bạn, hãy kết nối hoặc kiểm tra API Key trong tab "API Keys & Model" nhé.\n' +
          'Ngoài ra, nếu muốn chỉnh sửa trực tiếp lên Timeline ở chế độ Local, bạn có thể ra lệnh cụ thể như: "Cắt từ 2s đến 5s", "Tăng tốc 1.25x", "Đổi sang 9:16", "Tắt tiếng", hoặc "Thêm chữ Xin chào".',
        toolCalls: [],
      };
    }
    if (primaryClip) {
      const rotMatch = prompt.match(/(\d{1,3})\s*(?:độ|deg)/i);
      const scaleMatch = prompt.match(/(\d{2,3})\s*%/);
      const nextScale = scaleMatch
        ? Number(scaleMatch[1])
        : lower.includes('thu nhỏ')
        ? 85
        : lower.includes('phóng to')
        ? 120
        : undefined;
      toolCalls.push({
        tool: 'set_transform',
        args: {
          ...targetClipArgs,
          ...(lower.includes('lật ngang') || lower.includes('flip') ? { flipH: true } : {}),
          ...(lower.includes('lật dọc') ? { flipV: true } : {}),
          ...(rotMatch ? { rotation: Number(rotMatch[1]) } : {}),
          ...(typeof nextScale === 'number' ? { scale: nextScale } : {}),
        },
      });
    }
  }

  // 6. Background removal
  if (lower.includes('xóa nền') || lower.includes('tách nền') || lower.includes('xóa phông')) {
    const isConversationalQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|viết|hãy viết|tạo kịch bản|lên ý tưởng|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (isConversationalQuestion && toolCalls.length === 0) {
      return {
        replyText:
          'Để tôi viết nội dung / giải đáp chi tiết theo yêu cầu của bạn, hãy kết nối hoặc kiểm tra API Key trong tab "API Keys & Model" nhé.\n' +
          'Ngoài ra, nếu muốn chỉnh sửa trực tiếp lên Timeline ở chế độ Local, bạn có thể ra lệnh cụ thể như: "Cắt từ 2s đến 5s", "Tăng tốc 1.25x", "Đổi sang 9:16", "Tắt tiếng", hoặc "Thêm chữ Xin chào".',
        toolCalls: [],
      };
    }
    if (primaryClip) {
      toolCalls.push({
        tool: 'set_background_removal',
        args: {
          ...targetClipArgs,
          enabled: !lower.includes('tắt xóa nền') && !lower.includes('hủy'),
          mode: lower.includes('xanh') ? 'green_screen' : 'smart',
        },
      });
    }
  }

  // 7. Explicit text overlay (only when explicitly commanded)
  if (wantsExplicitTextOverlay) {
    const isConversationalTextQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|hãy gợi ý|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (!isConversationalTextQuestion) {
      const quotedMatch = prompt.match(/[""'「]([^""'」]{1,100})[""'」]/);
      const extractedText = quotedMatch
        ? quotedMatch[1].trim()
        : prompt
            .replace(
              /^.*?(?:thêm|viết|chèn|tạo|đổi)\s*(?:chữ|text|tiêu\s*đề)\s*(?:là|nội\s*dung)?\s*[:\-]?\s*/i,
              ''
            )
            .replace(/^.*?(?:add|insert)\s*text\s*[:\-]?\s*/i, '')
            .replace(/^.*?(?:tiêu\s*đề)\s*[:\-]?\s*/i, '')
            .trim() || 'TIÊU ĐỀ NỔI BẬT';
      const requestedColor = extractRequestedTextColor(prompt);
      toolCalls.push({
        tool: 'add_text',
        args: {
          text: extractedText,
          startTime: Number(Math.max(0, playheadSec).toFixed(2)),
          duration: 3.5,
          fontSize: 34,
          textColor: requestedColor || '#FFFFFF',
          textBgColor: 'rgba(15, 23, 42, 0.72)',
        },
      });
    }
  }

  // 7.5. Explicit Sticker or Audio / SFX / BGM insertion
  if (
    lower.includes('nhãn dán') ||
    lower.includes('nhan dan') ||
    lower.includes('sticker') ||
    lower.includes('emoji') ||
    lower.includes('biểu tượng')
  ) {
    const emojiMatch = prompt.match(/[\p{Extended_Pictographic}]/u);
    toolCalls.push({
      tool: 'add_sticker',
      args: {
        query: prompt,
        ...(emojiMatch ? { stickerEmoji: emojiMatch[0] } : {}),
        startTime: Number(Math.max(0, playheadSec).toFixed(2)),
        duration: 3.5,
      },
    });
  }

  if (
    lower.includes('chèn âm thanh') ||
    lower.includes('thêm âm thanh') ||
    lower.includes('âm thanh ngẫu nhiên') ||
    lower.includes('chèn nhạc') ||
    lower.includes('thêm nhạc') ||
    lower.includes('hiệu ứng âm thanh') ||
    lower.includes('sfx') ||
    lower.includes('sound effect') ||
    lower.includes('bgm')
  ) {
    const audioCountMatch = prompt.match(/(\d+)\s*(?:đoạn\s*)?(?:âm thanh|sfx|tiếng động|sound)/i);
    const requestedAudioCount = audioCountMatch ? Math.max(1, Math.min(40, Number(audioCountMatch[1]))) : 0;
    if (requestedAudioCount >= 2 || lower.includes('ngẫu nhiên')) {
      toolCalls.push({
        tool: 'add_audio_batch',
        args: {
          count: Math.max(1, requestedAudioCount || extractRequestedSplitPartCount(prompt) || 3),
          category: lower.includes('nhạc nền') || lower.includes('bgm') ? 'bgm' : 'sfx',
          placement: 'at_cuts',
        },
      });
    } else {
      toolCalls.push({
        tool: 'add_audio',
        args: {
          query: prompt,
          startTime: Number(Math.max(0, playheadSec).toFixed(2)),
        },
      });
    }
  }

  // 8. Color, filter, sharpness, transition, keyframe zoom (ONLY when video color/filter/effect is explicitly requested)
  const wantsVideoColor = hasExplicitVideoColorCommand(prompt, wantsExplicitTextOverlay);
  const wantsTransitionOrVisualFx =
    lower.includes('chuyển tiếp') ||
    lower.includes('transition') ||
    lower.includes('dissolve') ||
    (!wantsExplicitTextOverlay && !lower.includes('âm thanh') && lower.includes('hiệu ứng'));
  const wantsZoomKeyframe = lower.includes('zoom') || lower.includes('keyframe');

  if (wantsVideoColor || wantsTransitionOrVisualFx || wantsZoomKeyframe) {
    const isConversationalQuestion =
      /\?$/.test(prompt.trim()) ||
      /^(?:gợi ý|viết|hãy viết|tạo kịch bản|lên ý tưởng|viết hộ|giải thích|hướng dẫn|tại sao|như thế nào|làm sao|có thể)/i.test(
        prompt.trim()
      );
    if (isConversationalQuestion && toolCalls.length === 0) {
      return {
        replyText:
          'Để tôi viết nội dung / giải đáp chi tiết theo yêu cầu của bạn, hãy kết nối hoặc kiểm tra API Key trong tab "API Keys & Model" nhé.\n' +
          'Ngoài ra, nếu muốn chỉnh sửa trực tiếp lên Timeline ở chế độ Local, bạn có thể ra lệnh cụ thể như: "Cắt làm 3 đoạn", "Cắt từ 2s đến 5s", "Tăng tốc 1.25x", "Đổi sang 9:16", "Tắt tiếng", hoặc "Thêm text Xin chào".',
        toolCalls: [],
      };
    }
    if (primaryClip) {
      if (wantsTransitionOrVisualFx && !wantsVideoColor) {
        if (lower.includes('chuyển tiếp') || lower.includes('transition')) {
          toolCalls.push({
            tool: 'apply_transitions_batch',
            args: {
              mode: lower.includes('ngẫu nhiên') || lower.includes('random') ? 'random' : 'preset',
              ...(lower.includes('ngẫu nhiên') || lower.includes('random')
                ? {}
                : { transitionType: 'cross_dissolve' }),
              durationSec: 0.5,
              trackIndex: 0,
            },
          });
        } else {
          const vfx =
            lower.includes('glitch') || lower.includes('nhiễu')
              ? 'glitch'
              : lower.includes('mờ') || lower.includes('blur')
              ? 'blur'
              : lower.includes('sáng') || lower.includes('glow') || lower.includes('bloom')
              ? 'glow'
              : lower.includes('rung') || lower.includes('shake')
              ? 'shake'
              : lower.includes('retro') || lower.includes('vhs')
              ? 'retro'
              : 'glitch';
          toolCalls.push({
            tool: 'add_effect',
            args: { ...targetClipArgs, visualEffect: vfx },
          });
        }
      } else if (wantsVideoColor) {
        const preset = lower.includes('điện ảnh') || lower.includes('cinematic')
          ? 'cinematic'
          : lower.includes('đen trắng') || /\bbw\b/i.test(lower)
          ? 'bw'
          : lower.includes('ấm') || /\bwarm\b/i.test(lower)
          ? 'warm'
          : lower.includes('lạnh') || /\bcool\b/i.test(lower)
          ? 'cool'
          : lower.includes('cổ điển') || lower.includes('vintage')
          ? 'vintage'
          : 'vivid';
        toolCalls.push({
          tool: 'set_adjustments',
          args: {
            ...targetClipArgs,
            filterPreset: preset,
            brightness: lower.includes('tối hơn') ? -14 : lower.includes('sáng') ? 16 : 6,
            contrast: lower.includes('tương phản') ? 22 : 12,
            saturation: preset === 'bw' ? -100 : 18,
            sharpness: lower.includes('nét') ? 35 : 15,
          },
        });
      }
      if (wantsZoomKeyframe) {
        toolCalls.push({
          tool: 'add_keyframe',
          args: { clipId: primaryClip.id, relTimeSec: 0, property: 'scale', value: 100 },
        });
        toolCalls.push({
          tool: 'add_keyframe',
          args: {
            clipId: primaryClip.id,
            relTimeSec: Number(Math.min(3, primaryClip.duration).toFixed(2)),
            property: 'scale',
            value: 112,
          },
        });
      }
    }
  }

  // Conversational Q&A / greeting without edit command -> respond helpfully without forcing unsolicited timeline edits
  const hasExplicitEditIntent =
    toolCalls.length > 0 ||
    wantsExplicitTextOverlay ||
    wantsVideoColor ||
    wantsTransitionOrVisualFx ||
    wantsZoomKeyframe ||
    /(?:cắt|chia|split|trim|tốc độ|tăng tốc|chậm|speed|âm lượng|tắt tiếng|bật tiếng|mute|fade|lật|xoay|tách nền|xóa nền|tỷ lệ|xóa)/i.test(
      prompt
    );

  const isConversationalQuestion =
    !hasExplicitEditIntent &&
    (/(?:xin chào|chào bạn|hello|hi|hey|bạn là ai|làm được gì|có thể làm gì|giúp gì|hướng dẫn|tư vấn|kịch bản|ý tưởng)/i.test(
      prompt
    ) ||
      prompt.trim().endsWith('?'));

  if (isConversationalQuestion) {
    return {
      replyText:
        'Xin chào! Tôi là **TDOCUT AI**. Tôi có thể:\n' +
        '- Trò chuyện, lên kịch bản, viết hook mở đầu & tiêu đề YouTube/TikTok.\n' +
        '- Chỉnh sửa trực tiếp lên Timeline: `Cắt làm 3 đoạn`, `Cắt nữa`, cắt đoạn `từ Xs đến Ys`, `Thêm text ...`, đổi tốc độ (`1.25x`), chỉnh màu/độ sáng/nét, tắt tiếng/fade, xoay/lật/zoom, xóa nền, đổi tỷ lệ `9:16` / `16:9`.\n' +
        '- Tạo ảnh AI trong tab **Tạo ảnh** để đưa thẳng vào Timeline.\n\nHãy nhập yêu cầu chỉnh sửa bạn muốn nhé!',
      toolCalls: [],
    };
  }

  if (toolCalls.length === 0) {
    if (!primaryClip) {
      return {
        replyText:
          'Timeline hiện chưa có clip video nào để chỉnh sửa. Hãy thêm hoặc kéo video vào dòng thời gian trước rồi ra lệnh lại nhé!',
        toolCalls: [],
      };
    }
    return {
      replyText:
        'TDOCUT AI chưa áp dụng thay đổi tự động để tránh làm lệch ý của bạn. Hãy nêu rõ thao tác muốn làm (ví dụ: "Cắt làm 3 đoạn", "Cắt nữa", "Cắt từ 2s đến 5s", "Thêm text Xin chào", "Tăng tốc 1.5x", hoặc "Chỉnh màu điện ảnh").',
      toolCalls: [],
    };
  }

  return {
    replyText: `TDOCUT AI đã thực hiện ${toolCalls.length} thao tác trực tiếp lên Timeline (${clips.length} clip). Nhấn Ctrl+Z nếu muốn hoàn tác.`,
    toolCalls,
  };
}

function buildTimelineSummaryForPrompt(clips: TimelineClip[], tacks: TimelineTack[]): string {
  const mainTrack = clips.filter((c) => !c.disabled && c.trackIndex === 0);
  const totalDurationSec = Number(
    clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0).toFixed(2)
  );
  const briefClips = clips.slice(0, 50).map((c) => ({
    id: c.id,
    name: c.name,
    trackIndex: c.trackIndex,
    mediaKind:
      c.mediaKind || (c.subtitleText !== undefined ? 'text' : c.trackIndex === 1 ? 'audio' : 'video'),
    startTime: Number(c.startTime.toFixed(2)),
    endTime: Number((c.startTime + c.duration).toFixed(2)),
    duration: Number(c.duration.toFixed(2)),
    speed: c.speed,
    ...(c.reversed ? { reversed: true } : {}),
    ...(c.disabled ? { disabled: true } : {}),
    volume: c.volume,
    ...(c.muted ? { muted: true } : {}),
    scale: c.scale,
    ...(c.posX ? { posX: c.posX } : {}),
    ...(c.posY ? { posY: c.posY } : {}),
    ...(c.rotation ? { rotation: c.rotation } : {}),
    ...(c.opacity !== undefined && c.opacity !== 100 ? { opacity: c.opacity } : {}),
    ...(c.flipH ? { flipH: true } : {}),
    ...(c.flipV ? { flipV: true } : {}),
    ...(c.brightness ? { brightness: c.brightness } : {}),
    ...(c.contrast ? { contrast: c.contrast } : {}),
    ...(c.saturation ? { saturation: c.saturation } : {}),
    ...(c.warmth ? { warmth: c.warmth } : {}),
    ...(c.sharpen ? { sharpen: c.sharpen } : {}),
    ...(c.vignette ? { vignette: c.vignette } : {}),
    filterPreset: c.filterPreset,
    visualEffect: c.visualEffect,
    ...(c.transitionType && c.transitionType !== 'none' ? { transitionType: c.transitionType } : {}),
    ...(c.cropLeft || c.cropRight || c.cropTop || c.cropBottom
      ? {
          crop: {
            left: c.cropLeft || 0,
            top: c.cropTop || 0,
            right: c.cropRight || 0,
            bottom: c.cropBottom || 0,
          },
        }
      : {}),
    ...(c.subtitleText !== undefined
      ? {
          subtitleText: c.subtitleText,
          fontSize: c.fontSize,
          textColor: c.textColor,
          ...(c.textBold ? { textBold: true } : {}),
          ...(c.textItalic ? { textItalic: true } : {}),
        }
      : {}),
    ...(c.keyframes?.length ? { keyframesCount: c.keyframes.length } : {}),
  }));
  return JSON.stringify({
    totalDurationSec,
    mainTrackCount: mainTrack.length,
    clipCount: clips.length,
    clips: briefClips,
    tacksCount: tacks.length,
  });
}

export const GEMINI_TIMELINE_FUNCTION_DECLARATIONS: Array<Record<string, any>> = [
  {
    name: 'split_equal_parts',
    description:
      'Divide a clip or the entire continuous track cleanly into N equal segments in ONE atomic call. ALWAYS use this whenever the user asks to split/cut/divide into N equal parts ("cắt làm 10 đoạn", "chia 5 phần bằng nhau").',
    parameters: {
      type: 'OBJECT',
      properties: {
        parts: { type: 'NUMBER', description: 'Number of equal parts (2 to 50).' },
        clipId: { type: 'STRING', description: 'Optional clip ID to subdivide; omit to split across entire Track 0.' },
        trackIndex: { type: 'NUMBER', description: 'Target track index (default 0).' },
      },
      required: ['parts'],
    },
  },
  {
    name: 'apply_transitions_batch',
    description:
      'Apply transitions across all cut segments on Track 0 (or specific clipIds) in ONE call. Use mode="random" for varied random transitions across cuts, or mode="preset" with a transitionType.',
    parameters: {
      type: 'OBJECT',
      properties: {
        mode: { type: 'STRING', description: 'random | preset' },
        transitionType: {
          type: 'STRING',
          description:
            'Optional transition preset when mode="preset": cross_dissolve, light_flash, glitch_transition, zoom_in, slide_left, spin, whip_pan, roll_shutter, pull_out, wipe_split, clock_sweep, push_up, film_burn, rgb_split, blur, black_fade.',
        },
        durationSec: { type: 'NUMBER', description: 'Transition duration in seconds (default 0.5).' },
        trackIndex: { type: 'NUMBER', description: 'Target track index (default 0).' },
        clipIds: { type: 'ARRAY', items: { type: 'STRING' } },
        includeFirst: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'add_audio_batch',
    description:
      'Insert N playable SFX or background audio clips onto Audio Track 1 in ONE call. ALWAYS use this when asked to insert multiple or random sounds ("thêm 10 âm thanh ngẫu nhiên", "chèn hiệu ứng âm thanh vào các đoạn cắt"). NEVER use set_audio to insert new sounds.',
    parameters: {
      type: 'OBJECT',
      properties: {
        count: { type: 'NUMBER', description: 'Number of audio clips to insert (1 to 40).' },
        category: { type: 'STRING', description: 'sfx | bgm | all | random (default sfx).' },
        placement: {
          type: 'STRING',
          description: 'at_cuts (align with video cut points) | even (spread across timeline) | sequential | playhead.',
        },
        queries: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Optional list of sound descriptions.' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        volume: { type: 'NUMBER' },
      },
      required: ['count'],
    },
  },
  {
    name: 'split_clip',
    description:
      'Split a clip cleanly at an exact timeline timestamp (seconds). Omit clipId when issuing multiple splits in a batch so sequential cuts succeed on newly split segments.',
    parameters: {
      type: 'OBJECT',
      properties: {
        timeSec: { type: 'NUMBER', description: 'Timeline timestamp in seconds where the cut occurs.' },
        clipId: { type: 'STRING', description: 'Optional clip ID to split.' },
        trackIndex: { type: 'NUMBER', description: 'Target track index (default 0 for main video track).' },
      },
      required: ['timeSec'],
    },
  },
  {
    name: 'trim_clip',
    description: 'Trim clip start/end deltas or directly adjust startTime, duration, or sourceIn.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER', description: '1-based index on track if clipId unknown.' },
        trimStartDeltaSec: { type: 'NUMBER', description: 'Seconds to cut from the start of the clip.' },
        trimEndDeltaSec: { type: 'NUMBER', description: 'Seconds to cut from the end of the clip.' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        sourceIn: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'delete_clips',
    description: 'Delete one or more clips by clipIds, clipId, or 1-based clipIndex and optionally close gaps.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipIds: { type: 'ARRAY', items: { type: 'STRING' } },
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER', description: '1-based clip index on trackIndex (e.g. 2 for 2nd clip).' },
        trackIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING', description: 'Use "all" with trackIndex to delete all clips on a track.' },
        closeGaps: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'delete_time_range',
    description: 'Cut and remove everything between startSec and endSec on target track, closing gaps by default.',
    parameters: {
      type: 'OBJECT',
      properties: {
        startSec: { type: 'NUMBER' },
        endSec: { type: 'NUMBER' },
        trackIndex: { type: 'NUMBER' },
        closeGaps: { type: 'BOOLEAN' },
      },
      required: ['startSec', 'endSec'],
    },
  },
  {
    name: 'move_clip',
    description: 'Move a clip to a new startTime or trackIndex.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        startTime: { type: 'NUMBER' },
        trackIndex: { type: 'NUMBER' },
      },
      required: ['clipId', 'startTime'],
    },
  },
  {
    name: 'duplicate_clip',
    description: 'Duplicate an existing clip one or more times.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        count: { type: 'NUMBER' },
        startTime: { type: 'NUMBER' },
        trackIndex: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'pack_track',
    description: 'Close all empty timeline gaps on a track by packing clips contiguously.',
    parameters: {
      type: 'OBJECT',
      properties: {
        trackIndex: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'add_text',
    description: 'Add a new on-screen text/title clip on Track 2 ONLY when explicitly asked to add text.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        fontSize: { type: 'NUMBER' },
        fontFamily: { type: 'STRING' },
        textColor: { type: 'STRING' },
        textBgColor: { type: 'STRING' },
        textStrokeColor: { type: 'STRING' },
        textBold: { type: 'BOOLEAN' },
        textItalic: { type: 'BOOLEAN' },
        posX: { type: 'NUMBER' },
        posY: { type: 'NUMBER' },
        animIn: { type: 'STRING' },
        animOut: { type: 'STRING' },
      },
      required: ['text'],
    },
  },
  {
    name: 'update_text',
    description: 'Edit content, timing, size, color, bold/italic, or position of existing text/subtitle clip(s).',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        matchText: { type: 'STRING', description: 'Case-insensitive substring to match existing text clip.' },
        targetScope: { type: 'STRING', description: 'Set "all" to update all text clips.' },
        text: { type: 'STRING' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        fontSize: { type: 'NUMBER' },
        textColor: { type: 'STRING' },
        textBgColor: { type: 'STRING' },
        textBold: { type: 'BOOLEAN' },
        textItalic: { type: 'BOOLEAN' },
        posX: { type: 'NUMBER' },
        posY: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'set_speed',
    description: 'Change playback speed (0.25x to 4.0x) on target clip(s).',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING', description: 'Set "all" for all main track clips.' },
        speed: { type: 'NUMBER' },
      },
      required: ['speed'],
    },
  },
  {
    name: 'set_transform',
    description: 'Adjust scale (10..400%), posX, posY, rotation, opacity (0..100), flipH, flipV.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING' },
        scale: { type: 'NUMBER' },
        posX: { type: 'NUMBER' },
        posY: { type: 'NUMBER' },
        rotation: { type: 'NUMBER' },
        opacity: { type: 'NUMBER' },
        flipH: { type: 'BOOLEAN' },
        flipV: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'set_crop',
    description: 'Non-destructively crop edges (0..45%) or set crop aspect preset.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING' },
        cropLeft: { type: 'NUMBER' },
        cropTop: { type: 'NUMBER' },
        cropRight: { type: 'NUMBER' },
        cropBottom: { type: 'NUMBER' },
        cropRotateDeg: { type: 'NUMBER' },
        cropAspectPreset: { type: 'STRING' },
      },
    },
  },
  {
    name: 'set_playback',
    description: 'Toggle reversed playback, disabled state, or move clip between tracks (e.g. 0 main, 3 overlay).',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING' },
        reversed: { type: 'BOOLEAN' },
        disabled: { type: 'BOOLEAN' },
        trackIndex: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'set_adjustments',
    description: 'Adjust color grading (brightness, contrast, saturation, temperature, sharpness, vignette, filterPreset) ONLY when requested.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING' },
        brightness: { type: 'NUMBER' },
        contrast: { type: 'NUMBER' },
        saturation: { type: 'NUMBER' },
        temperature: { type: 'NUMBER' },
        sharpness: { type: 'NUMBER' },
        vignette: { type: 'NUMBER' },
        filterPreset: { type: 'STRING' },
      },
    },
  },
  {
    name: 'add_effect',
    description: 'Apply visualEffect (blur, glitch, glow, retro, shake, etc.), filterPreset, or transitionType.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING' },
        visualEffect: { type: 'STRING' },
        filterPreset: { type: 'STRING' },
        transitionType: { type: 'STRING' },
        transitionDuration: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'add_keyframe',
    description: 'Insert/update an animation keyframe at relative time relTimeSec inside clip.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        targetScope: { type: 'STRING' },
        relTimeSec: { type: 'NUMBER' },
        property: { type: 'STRING', description: 'scale | posX | posY | rotation | opacity' },
        value: { type: 'NUMBER' },
      },
      required: ['relTimeSec', 'property', 'value'],
    },
  },
  {
    name: 'set_background_removal',
    description: 'Enable or disable smart portrait cutout or green-screen chroma removal.',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        targetScope: { type: 'STRING' },
        enabled: { type: 'BOOLEAN' },
        mode: { type: 'STRING', description: 'smart | green_screen' },
      },
      required: ['enabled'],
    },
  },
  {
    name: 'set_audio',
    description:
      'ONLY adjust volume (0..200), mute/unmute, or fadeIn/fadeOut of EXISTING clips. NEVER use this to insert/add new sounds (use add_audio or add_audio_batch instead).',
    parameters: {
      type: 'OBJECT',
      properties: {
        clipId: { type: 'STRING' },
        clipIndex: { type: 'NUMBER' },
        targetScope: { type: 'STRING' },
        volume: { type: 'NUMBER' },
        muted: { type: 'BOOLEAN' },
        fadeIn: { type: 'NUMBER' },
        fadeOut: { type: 'NUMBER' },
        normalizeLoudness: { type: 'BOOLEAN' },
      },
    },
  },
  {
    name: 'add_sticker',
    description:
      'Insert a sticker / emoji / flag / badge overlay onto Track 2/8. ALWAYS use this (NEVER add_motif or add_text) when user asks to add a sticker / nhãn dán / emoji.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Sticker name or description (e.g. "trái tim", "lửa", "cờ Việt Nam", "cười", "subscribe").' },
        stickerEmoji: { type: 'STRING', description: 'Optional emoji character (e.g. "🔥", "❤️", "😂", "🇻🇳").' },
        stickerText: { type: 'STRING', description: 'Optional badge text.' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        scale: { type: 'NUMBER' },
        posX: { type: 'NUMBER' },
        posY: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'add_audio',
    description:
      'Insert a playable SFX or background music audio clip onto Audio Track 1. ALWAYS use this (NEVER add_motif) when user asks to add audio / âm thanh / SFX / nhạc nền.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Sound description (e.g. "vỗ tay", "whoosh", "nhạc nền lofi", "tiếng chuông", "vine boom").' },
        presetId: { type: 'STRING', description: 'Optional preset ID from SFX_LIBRARY (e.g. whoosh, crowd_cheer, bgm_lofi, vine_boom_hd, idea_bell).' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        volume: { type: 'NUMBER' },
      },
    },
  },
  {
    name: 'add_motif',
    description: 'Add animated HUD graphic motif (countdown, lower_third, breaking_ticker, progress_bar, audio_visualizer, kpi_card) ONLY when explicitly asked for a countdown/lower-third/HUD.',
    parameters: {
      type: 'OBJECT',
      properties: {
        presetId: { type: 'STRING' },
        startTime: { type: 'NUMBER' },
        duration: { type: 'NUMBER' },
        title: { type: 'STRING' },
        subtitle: { type: 'STRING' },
        accentColor: { type: 'STRING' },
      },
      required: ['presetId'],
    },
  },
  {
    name: 'project_action',
    description:
      'Change project aspectRatio OR trigger AI Auto Captions. When user asks for bilingual captions ("song ngữ") or a specific engine ("cloud rest" -> engineMode="cloud", "live" -> "live", "local/whisper" -> "local"), pass those options explicitly!',
    parameters: {
      type: 'OBJECT',
      properties: {
        aspectRatio: { type: 'STRING' },
        runAutoCaptions: { type: 'BOOLEAN' },
        bilingual: { type: 'BOOLEAN', description: 'True when user asks for bilingual / song ngữ / dịch phụ đề.' },
        targetLang: { type: 'STRING', description: 'Target translation language code ("vi", "en", "zh", "ja", "ko").' },
        sourceLang: { type: 'STRING', description: 'Spoken audio language code ("auto", "vi", "en", "zh", "ja", "ko").' },
        engineMode: { type: 'STRING', description: 'cloud (for Cloud REST), live, local, or auto.' },
        removeFillerWords: { type: 'BOOLEAN' },
      },
    },
  },
];

export function extractGeminiFunctionCalls(data: any): TimelineToolCall[] {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return [];
  return parts
    .filter((p: any) => p?.functionCall && typeof p.functionCall.name === 'string')
    .map((p: any) => ({
      tool: p.functionCall.name as TimelineToolName,
      args: p.functionCall.args && typeof p.functionCall.args === 'object' ? p.functionCall.args : {},
    }));
}

export function extractGeminiNonThoughtText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  const nonThought = parts
    .filter((p: any) => p && !p.thought && typeof p.text === 'string')
    .map((p: any) => p.text)
    .join('\n')
    .trim();
  if (nonThought) return nonThought;
  return parts
    .filter((p: any) => p && typeof p.text === 'string')
    .map((p: any) => p.text)
    .join('\n')
    .trim();
}

function parseJsonToolResponse(rawText: string): { replyText: string; toolCalls: TimelineToolCall[] } {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { replyText: cleaned, toolCalls: [] };
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const toolCalls: TimelineToolCall[] = Array.isArray(parsed?.toolCalls)
      ? parsed.toolCalls
          .filter((tc: any) => tc && typeof tc.tool === 'string')
          .map((tc: any) => ({ tool: tc.tool as TimelineToolName, args: tc.args || {} }))
      : [];
    return {
      replyText: String(parsed?.replyText || parsed?.message || 'TDOCUT AI đã cập nhật Timeline.'),
      toolCalls,
    };
  } catch {
    return { replyText: cleaned, toolCalls: [] };
  }
}

export interface AiConnectionTestResult {
  ok: boolean;
  workingModel?: string;
  discoveredModels?: string[];
  message: string;
}

function scoreDiscoveredGeminiModel(modelId: string): number {
  let score = 0;
  if (/^gemini-4-hydrogen/i.test(modelId)) score += 155;
  else if (/^gemini-4-neon/i.test(modelId)) score += 150;
  else if (/^gemini-4-carbon/i.test(modelId)) score += 145;
  else if (/^gemini-4/i.test(modelId)) score += 140;
  else if (/^gemini-3\.8/i.test(modelId)) score += 120;
  else if (/^gemini-3\.7/i.test(modelId)) score += 116;
  else if (/^gemini-3\.6/i.test(modelId)) score += 113;
  else if (/^gemini-3\.5/i.test(modelId)) score += 110;
  else if (/^gemini-3\.1/i.test(modelId)) score += 105;
  else if (/^gemini-3/i.test(modelId)) score += 100;
  else if (/^gemini-2\.5/i.test(modelId)) score += 60;
  else if (/^gemini-/i.test(modelId)) score += 20;

  if (/flash/i.test(modelId)) score += 50;
  if (!/lite/i.test(modelId)) score += 10;
  if (/preview|exp/i.test(modelId)) score -= 5;
  return score;
}

const geminiLiveModelsCache = new Map<string, string[]>();

/**
 * Discovers active Gemini models supporting generateContent for the given API key
 * via GET /v1beta/models, preferring Gemini 4, Gemini 3.x, and Flash variants.
 */
export async function discoverLiveGeminiModels(apiKey: string): Promise<string[]> {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) return [];
  const cached = geminiLiveModelsCache.get(cleanKey);
  if (cached && cached.length > 0) return cached;
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!resp.ok) return [];
    const data: any = await resp.json().catch(() => null);
    if (!Array.isArray(data?.models)) return [];

    const names = data.models
      .filter((m: any) => {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (!methods.includes('generateContent')) return false;
        const id = String(m?.name || '').trim().replace(/^models\//i, '');
        if (!id) return false;
        if (/embedding|imagen|veo|tts|aqa|bison|gecko|image-generation|native-audio|lyria|-image(?:$|[-_])/i.test(id)) {
          return false;
        }
        if (isRetiredGeminiModel(id)) return false;
        return true;
      })
      .map((m: any) => String(m.name).trim().replace(/^models\//i, ''));

    const sorted = Array.from(new Set<string>(names)).sort(
      (a, b) => scoreDiscoveredGeminiModel(b) - scoreDiscoveredGeminiModel(a)
    );
    if (sorted.length > 0) {
      geminiLiveModelsCache.set(cleanKey, sorted);
      persistGeminiRuntimeDiscovery(cleanKey, undefined, sorted);
    }
    return sorted;
  } catch {
    return [];
  }
}

/**
 * Verifies a provider API key & model live without silently falling back to offline mode.
 * Never direct-fetches Anthropic from the browser (always routes through /api/ai-proxy).
 */
export async function testAiProviderConnection(
  provider: AiProviderId,
  apiKey: string,
  model?: string,
  customBaseUrl?: string
): Promise<AiConnectionTestResult> {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey && provider !== 'custom') {
    return { ok: false, message: 'Vui lòng nhập API Key trước khi kiểm tra.' };
  }

  const providerMeta = AI_PROVIDER_CATALOG.find((p) => p.id === provider) || AI_PROVIDER_CATALOG[0];
  const requestedModel = (model || providerMeta.defaultModel).trim().replace(/^models\//i, '');

  if (provider === 'gemini') {
    const startModel = normalizeGeminiModelId(requestedModel) || 'gemini-4-hydrogen';
    const storedVault = loadAiVaultConfig();
    const vaultKeyMatches = (storedVault.keys?.gemini || '').trim() === cleanKey;
    const knownWorking = vaultKeyMatches ? normalizeGeminiModelId(storedVault.workingModels?.gemini) : '';
    const vaultDiscovered =
      vaultKeyMatches && Array.isArray(storedVault.discoveredGeminiModels)
        ? storedVault.discoveredGeminiModels.filter((m) => Boolean(m) && !isRetiredGeminiModel(m))
        : [];

    let primaryError = '';
    let lastError = 'Không thể kết nối Gemini API';
    let consecutiveTimeouts = 0;
    const startedAt = Date.now();
    const tried = new Set<string>();

    // 0. If user selected a Gemini Live API model, stay strictly within Live WebSocket Unlimited cascade (never downgrade to quota-limited REST)
    if (isGeminiLiveModel(startModel)) {
      const liveAttempt = await runGeminiLiveWithCascade({
        apiKey: cleanKey,
        primaryModel: startModel,
        userPrompt: 'Ping. Reply OK only.',
        timeoutMs: 12000,
      });
      const liveDisc = await discoverLiveBidiModels(cleanKey);
      if (liveAttempt.ok) {
        persistGeminiRuntimeDiscovery(
          cleanKey,
          liveAttempt.model,
          Array.from(new Set([liveAttempt.model, ...liveDisc, ...vaultDiscovered]))
        );
        return {
          ok: true,
          workingModel: liveAttempt.model,
          ...(liveDisc.length > 0 ? { discoveredModels: liveDisc } : {}),
          message:
            liveAttempt.model !== startModel
              ? `✓ Đang chạy Live Unlimited qua ${liveAttempt.model} (tự định tuyến từ ${startModel})`
              : `✓ Live WebSocket hoạt động: ${liveAttempt.model} (Unlimited RPD/RPM)`,
        };
      }
      return {
        ok: false,
        ...(liveDisc.length > 0 ? { discoveredModels: liveDisc } : {}),
        message: liveAttempt.error || 'Không thể kết nối Gemini Live API WebSocket.',
      };
    }

    // Discover real models supported by this API key in parallel (fast 4000ms timeout)
    const discoveryPromise = discoverLiveGeminiModels(cleanKey);

    const tryGeminiPing = async (candidateModel: string) => {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        candidateModel
      )}:generateContent?key=${encodeURIComponent(cleanKey)}`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Ping. Reply OK.' }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        }),
        signal: AbortSignal.timeout(4500),
      });
      const data: any = await resp.json().catch(() => null);
      return { resp, data };
    };

    const probeCandidate = async (
      candidateModel: string
    ): Promise<{ hit?: AiConnectionTestResult; fatal?: AiConnectionTestResult }> => {
      if (!candidateModel || tried.has(candidateModel)) return {};
      tried.add(candidateModel);
      try {
        const { resp, data } = await tryGeminiPing(candidateModel);
        consecutiveTimeouts = 0;
        if (resp.ok) {
          const discoveredModels = await discoveryPromise;
          const mergedDiscovered = Array.from(
            new Set([
              ...(discoveredModels.length > 0 ? discoveredModels : vaultDiscovered),
              candidateModel,
            ])
          ).filter((m) => Boolean(m) && !isRetiredGeminiModel(m));
          persistGeminiRuntimeDiscovery(cleanKey, candidateModel, mergedDiscovered);
          return {
            hit: {
              ok: true,
              workingModel: candidateModel,
              ...(discoveredModels.length > 0 ? { discoveredModels } : {}),
              message:
                primaryError && candidateModel !== startModel
                  ? `⚠️ ${startModel} lỗi (${primaryError}) -> Đang chạy dự phòng qua: ${candidateModel}`
                  : `✓ Hoạt động tốt: ${candidateModel}`,
            },
          };
        }
        const apiMsg = data?.error?.message || '';
        const errMsg = formatGeminiDiagnosticMessage(candidateModel, resp.status, apiMsg);
        if (!primaryError) primaryError = errMsg;
        lastError = errMsg;
        if (resp.status === 404 || resp.status === 429 || resp.status === 503) {
          return {};
        }
        const discoveredModels = await discoveryPromise;
        if (discoveredModels.length > 0) {
          persistGeminiRuntimeDiscovery(cleanKey, undefined, discoveredModels);
        }
        return {
          fatal: {
            ok: false,
            ...(discoveredModels.length > 0 ? { discoveredModels } : {}),
            message: primaryError || lastError,
          },
        };
      } catch (err: any) {
        const netMsg = err?.message || 'Lỗi mạng khi gọi Gemini API';
        if (!primaryError) primaryError = netMsg;
        lastError = netMsg;
        if (/timed out|abort|timeout/i.test(netMsg)) {
          consecutiveTimeouts++;
        }
        return {};
      }
    };

    // 1. Try selected model first (fast 4500ms timeout)
    const primaryAttempt = await probeCandidate(startModel);
    if (primaryAttempt.hit) return primaryAttempt.hit;
    if (primaryAttempt.fatal) return primaryAttempt.fatal;

    // 2. Immediately prioritize live-discovered models & previously verified working model before static preview IDs
    const discoveredModels = await discoveryPromise;
    if (discoveredModels.length > 0) {
      persistGeminiRuntimeDiscovery(cleanKey, undefined, discoveredModels);
    }

    const fastFallbackQueue = Array.from(
      new Set([
        ...(knownWorking ? [knownWorking] : []),
        ...discoveredModels.slice(0, 4),
        ...vaultDiscovered.slice(0, 4),
        ...GEMINI_MODEL_CASCADE,
      ])
    ).filter((m) => Boolean(m) && !tried.has(m));

    for (const candidateModel of fastFallbackQueue) {
      if (consecutiveTimeouts >= 2 || Date.now() - startedAt > 16000) break;
      const attempt = await probeCandidate(candidateModel);
      if (attempt.hit) return attempt.hit;
      if (attempt.fatal) return attempt.fatal;
    }

    // 3. Server-side proxy rescue when browser direct connection to Google stalls/times out
    if (typeof window !== 'undefined') {
      try {
        const proxyResp = await fetchCloudApi('/api/ai-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: 'gemini',
            apiKey: cleanKey,
            model: startModel,
            ...(knownWorking ? { workingModel: knownWorking } : {}),
            ...(discoveredModels.length > 0 ? { discoveredModels } : {}),
            systemPrompt: 'Reply OK only.',
            userPrompt: 'Ping',
          }),
          signal: AbortSignal.timeout(18000),
        });
        const pj: any = await proxyResp.json().catch(() => null);
        if (proxyResp.ok && pj?.ok) {
          const resolvedModel = pj.model || startModel;
          const resolvedDiscovered = Array.isArray(pj.discoveredModels)
            ? pj.discoveredModels
            : discoveredModels;
          persistGeminiRuntimeDiscovery(cleanKey, resolvedModel, resolvedDiscovered);
          return {
            ok: true,
            workingModel: resolvedModel,
            ...(resolvedDiscovered.length > 0 ? { discoveredModels: resolvedDiscovered } : {}),
            message:
              primaryError && resolvedModel !== startModel
                ? `⚠️ ${startModel} lỗi (${primaryError}) -> Đang chạy dự phòng qua: ${resolvedModel}`
                : `✓ Hoạt động tốt: ${resolvedModel}`,
          };
        }
        if (pj?.error && !primaryError) primaryError = pj.error;
      } catch {
        // Keep primaryError
      }
    }

    return {
      ok: false,
      ...(discoveredModels.length > 0 ? { discoveredModels } : {}),
      message: primaryError || lastError,
    };
  }

  const baseUrl = (provider === 'custom' ? customBaseUrl : providerMeta.defaultBaseUrl) || providerMeta.defaultBaseUrl;
  const isLocalCustomEndpoint =
    provider === 'custom' &&
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(
      baseUrl.trim()
    );
  const shouldUseProxy =
    provider === 'anthropic' ||
    (typeof window !== 'undefined' && Boolean(cleanKey) && !isLocalCustomEndpoint);

  if (shouldUseProxy) {
    try {
      const proxyResp = await fetchCloudApi('/api/ai-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: cleanKey,
          model: requestedModel,
          ...(provider === 'custom' ? { baseUrl } : {}),
          systemPrompt: 'Reply OK only.',
          userPrompt: 'Ping',
        }),
        signal: AbortSignal.timeout(15000),
      });
      const pj: any = await proxyResp.json().catch(() => null);
      if (proxyResp.ok && pj?.ok) {
        return {
          ok: true,
          workingModel: pj.model || requestedModel,
          message: `OK (${pj.model || requestedModel})`,
        };
      }
      if (!proxyResp.ok) {
        const errMsg = pj?.error || `HTTP ${proxyResp.status}`;
        if (provider === 'anthropic' || (proxyResp.status >= 400 && proxyResp.status < 500 && pj !== null)) {
          return { ok: false, message: errMsg };
        }
      } else if (pj && !pj.ok) {
        return { ok: false, message: pj.error || 'AI proxy error' };
      }
    } catch (err: any) {
      if (provider === 'anthropic') {
        return {
          ok: false,
          message: err?.message || 'Không thể kết nối /api/ai-proxy cho Anthropic.',
        };
      }
    }
  }

  if (provider === 'anthropic') {
    return { ok: false, message: 'Anthropic yêu cầu /api/ai-proxy (trình duyệt chặn CORS).' };
  }

  try {
    const directResp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cleanKey ? { Authorization: `Bearer ${cleanKey}` } : {}),
      },
      body: JSON.stringify({
        model: requestedModel,
        temperature: 0,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Ping. Reply OK.' }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const dj: any = await directResp.json().catch(() => null);
    if (!directResp.ok) {
      return {
        ok: false,
        message: dj?.error?.message || `API HTTP ${directResp.status}`,
      };
    }
    return {
      ok: true,
      workingModel: requestedModel,
      message: `OK (${requestedModel})`,
    };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Lỗi mạng khi kiểm tra API Key' };
  }
}

/**
 * Runs an AI Agent turn using user's connected LLM provider (or falls back to smart local planner).
 */
export async function runAiDirectorAgent(
  prompt: string,
  clips: TimelineClip[],
  tacks: TimelineTack[],
  vault: AiVaultConfig,
  playheadSec: number = 0,
  chatHistory: Array<{ role: 'user' | 'assistant'; text: string }> = [],
  abortSignal?: AbortSignal
): Promise<AgentProposalResult> {
  if (abortSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const withTimeoutAndAbort = (timeoutMs: number): AbortSignal => {
    const tSig = AbortSignal.timeout(timeoutMs);
    if (!abortSignal) return tSig;
    if (typeof AbortSignal.any === 'function') {
      return AbortSignal.any([tSig, abortSignal]);
    }
    const ac = new AbortController();
    const relay = () => ac.abort();
    abortSignal.addEventListener('abort', relay, { once: true });
    tSig.addEventListener('abort', relay, { once: true });
    return ac.signal;
  };
  const provider = vault.activeProvider || 'gemini';
  const apiKey = (vault.keys?.[provider] || '').trim();
  const providerMeta = AI_PROVIDER_CATALOG.find((p) => p.id === provider) || AI_PROVIDER_CATALOG[0];
  const rawModel = (vault.models?.[provider] || providerMeta.defaultModel).trim();
  const model =
    provider === 'gemini'
      ? normalizeGeminiModelId(rawModel) || providerMeta.defaultModel
      : rawModel;

  if (!apiKey && provider !== 'custom') {
    const localPlan = planTimelineEditsOffline(prompt, clips, playheadSec);
    return executeAgentToolPlan(clips, tacks, localPlan.toolCalls, localPlan.replyText, 'Local Smart Director');
  }

  const recentContext = chatHistory
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text.slice(0, 280)}`)
    .join('\n');

  const agentDirectiveCore = `You are TDOCUT AI, the autonomous MCP-style Video Timeline Editor & AI Assistant inside TDOCUT.
When the user asks to edit the timeline, directly invoke the appropriate timeline tool(s) to execute EVERY part of their instruction accurately!
For multi-step instructions (e.g. "cắt làm 3 đoạn rồi xóa đoạn giữa", "tách video ra rồi tăng tốc đoạn sau"), invoke the split/create tools first, inspect the updated clip IDs/timestamps returned in the tool response, and then execute the follow-up operations on the exact target clip IDs!

CRITICAL RULES:
1. STRICTLY OBEY the user's exact request. Execute EVERY part requested and NEVER invent unrequested edits (NEVER call set_adjustments / filterPreset "vivid" unless the user explicitly asks to grade color, brightness, contrast, saturation, sharpness, or color LUTs; transitions use apply_transitions_batch/add_effect, NOT set_adjustments).
2. COMPOSABLE BATCH TOOLS (ALWAYS PREFER THESE FOR MULTI-ITEM OPS):
   - Splitting into N equal parts ("cắt làm 10 đoạn", "chia đều N phần"): ALWAYS call split_equal_parts({"parts": N}) instead of emitting N-1 separate split_clip calls.
   - Adding transitions across cuts ("hiệu ứng chuyển tiếp ngẫu nhiên", "gắn transition cho các đoạn"): ALWAYS call apply_transitions_batch({"mode": "random"}) or apply_transitions_batch({"mode": "preset", "transitionType": "..."}).
   - Adding multiple or random sounds ("thêm 10 âm thanh ngẫu nhiên"): ALWAYS call add_audio_batch({"count": 10, "category": "sfx", "placement": "at_cuts"}). For a single named sound use add_audio. NEVER use set_audio to add new sound files — set_audio ONLY edits volume/mute on existing clips!
3. STICKERS & AUDIO REQUESTS:
   - When asked to insert a sticker / nhãn dán / emoji: ALWAYS call add_sticker (NEVER add_motif, NEVER create empty Track 3/4 overlay clips).
   - When asked to insert audio / âm thanh / SFX / nhạc nền: ALWAYS call add_audio or add_audio_batch onto Track 1 (NEVER add_motif, NEVER set_audio).
4. AUTO CAPTIONS REQUESTS ("tạo phụ đề", "song ngữ", "cloud rest"): Call project_action with runAutoCaptions: true, PLUS bilingual: true if "song ngữ"/"dịch", engineMode: "cloud" if "cloud rest"/"rest"/"cloud" ("live" if "live", "local" if "whisper"/"local"), and targetLang/sourceLang if mentioned!
5. TEXT REQUESTS ("thêm text", "thêm chữ", "sửa chữ", "đổi màu chữ"): Use add_text to create new text, or update_text to modify existing text clip(s) on Track 2. NEVER attach set_adjustments to video clips when the user only asked for text! Conversely, NEVER emit add_text unless the user asked for on-screen text/title.
6. FOLLOW-UP CUTS ("cắt nữa", "cắt tiếp"): Cut the clip strictly containing playheadSec (>= 0.25s margin from edges) or split the longest Track 0 clip at its midpoint (startTime + duration / 2). Never split on an existing seam.
7. NEVER report an edit as completed unless the tool response returned ok: true and the timeline state reflects it. For pure greetings/questions/chat without edit intent, do not call edit tools and reply helpfully in concise Vietnamese.
Available playhead: ${playheadSec.toFixed(2)}s.
Current timeline: ${buildTimelineSummaryForPrompt(clips, tacks)}${recentContext ? `\nRecent conversation:\n${recentContext}` : ''}`;

  const systemInstruction = `${agentDirectiveCore}

Respond ONLY with valid JSON:
{
  "replyText": "concise Vietnamese confirmation of edits ACTUALLY applied or conversational reply",
  "toolCalls": [ ... ]
}
Exact tool schemas:
- split_equal_parts: {"parts": number, "clipId"?: string, "trackIndex"?: number}
- apply_transitions_batch: {"mode"?: "random"|"preset", "transitionType"?: string, "durationSec"?: number, "trackIndex"?: number, "clipIds"?: string[], "includeFirst"?: boolean}
- add_audio_batch: {"count": number, "category"?: "sfx"|"bgm"|"all"|"random", "placement"?: "at_cuts"|"even"|"sequential"|"playhead", "queries"?: string[], "startTime"?: number, "duration"?: number, "volume"?: number}
- split_clip: {"clipId"?: string, "timeSec": number, "trackIndex"?: number}
- trim_clip: {"clipId"?: string, "clipIndex"?: number, "trimStartDeltaSec"?: number, "trimEndDeltaSec"?: number, "startTime"?: number, "duration"?: number}
- delete_time_range: {"startSec": number, "endSec": number, "trackIndex"?: number, "closeGaps"?: boolean}
- delete_clips: {"clipIds"?: string[], "clipId"?: string, "clipIndex"?: number, "trackIndex"?: number, "closeGaps"?: boolean}
- move_clip: {"clipId": string, "startTime": number, "trackIndex"?: number}
- duplicate_clip: {"clipId"?: string, "clipIndex"?: number, "count"?: number, "startTime"?: number, "trackIndex"?: number}
- pack_track: {"trackIndex"?: number}
- add_text: {"text": string, "startTime": number, "duration": number, "fontSize"?: number, "textColor"?: string, "textBold"?: boolean, "textItalic"?: boolean, "posX"?: number, "posY"?: number}
- update_text: {"clipId"?: string, "matchText"?: string, "targetScope"?: "all", "text"?: string, "startTime"?: number, "duration"?: number, "fontSize"?: number, "textColor"?: string, "textBold"?: boolean, "textItalic"?: boolean, "posX"?: number, "posY"?: number}
- set_speed: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "speed": number}
- set_transform: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "scale"?: number, "posX"?: number, "posY"?: number, "rotation"?: number, "opacity"?: number, "flipH"?: boolean, "flipV"?: boolean}
- set_crop: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "cropLeft"?: number, "cropTop"?: number, "cropRight"?: number, "cropBottom"?: number}
- set_playback: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "reversed"?: boolean, "disabled"?: boolean, "trackIndex"?: number}
- set_adjustments: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "brightness"?: number, "contrast"?: number, "saturation"?: number, "temperature"?: number, "sharpness"?: number, "vignette"?: number, "filterPreset"?: "vivid"|"cinematic"|"bw"|"warm"|"cool"|"vintage"|"none"}
- set_background_removal: {"clipId"?: string, "targetScope"?: "all", "enabled": boolean, "mode"?: "smart"|"green_screen"}
- add_effect: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "visualEffect"?: string, "filterPreset"?: string, "transitionType"?: string, "transitionDuration"?: number}
- add_keyframe: {"clipId"?: string, "targetScope"?: "all", "relTimeSec": number, "property": "scale"|"posX"|"posY"|"rotation"|"opacity", "value": number}
- set_audio: {"clipId"?: string, "clipIndex"?: number, "targetScope"?: "all", "volume"?: number, "muted"?: boolean, "fadeIn"?: number, "fadeOut"?: number, "normalizeLoudness"?: boolean}
- add_sticker: {"query"?: string, "stickerEmoji"?: string, "startTime"?: number, "duration"?: number, "scale"?: number, "posX"?: number, "posY"?: number}
- add_audio: {"query"?: string, "presetId"?: string, "startTime"?: number, "duration"?: number, "volume"?: number}
- add_motif: {"presetId": string, "startTime"?: number, "duration"?: number, "title"?: string, "subtitle"?: string, "accentColor"?: string}
- project_action: {"aspectRatio"?: "9:16"|"16:9"|"1:1"|"4:3"|"original", "runAutoCaptions"?: boolean, "bilingual"?: boolean, "targetLang"?: string, "sourceLang"?: string, "engineMode"?: "cloud"|"live"|"local"|"auto"}`;

  const finalizeModelPlan = (
    parsed: { replyText: string; toolCalls: TimelineToolCall[] },
    providerLabel: string
  ): AgentProposalResult => {
    const wantsTextOverlay = isExplicitTextOverlayCommand(prompt);
    const wantsVideoColor = hasExplicitVideoColorCommand(prompt, wantsTextOverlay);
    const wantsCut = /(?:cắt|chia|split|trim|bỏ\s*(?:đầu|cuối|đuôi)|tách)/i.test(prompt);
    const wantsNonTextEdit =
      wantsCut ||
      wantsVideoColor ||
      /(?:zoom|keyframe|tốc độ|tăng tốc|chậm|speed|âm lượng|tắt tiếng|bật tiếng|mute|fade|lật|xoay|xóa nền|tách nền|9:16|16:9|1:1|4:3|tỷ lệ|phụ đề|crop|cắt khung|đảo ngược|reverse|nhân đôi|duplicate|xóa)/i.test(
        prompt
      ) ||
      /(?:từ|đoạn)\s*\d+(?::\d{1,2})?\s*(?:s|giây|g)?\s*(?:đến|tới|-)/i.test(prompt);

    let finalCalls = parsed.toolCalls.filter((tc) => isToolCallPermittedForPrompt(tc, prompt).allowed);
    let finalReply = parsed.replyText;

    // Only strip hallucinated video effects/keyframes when the user specifically asked ONLY for text overlay
    if (wantsTextOverlay && !wantsVideoColor && !wantsNonTextEdit) {
      finalCalls = finalCalls.filter(
        (tc) => tc.tool !== 'set_adjustments' && tc.tool !== 'add_effect' && tc.tool !== 'add_keyframe'
      );
    }

    // If user asked to add text and model emitted nothing usable, apply clean add_text
    if (
      wantsTextOverlay &&
      !finalCalls.some((tc) => tc.tool === 'add_text' || tc.tool === 'update_text')
    ) {
      const localPlan = planTimelineEditsOffline(prompt, clips, playheadSec);
      const localTextCalls = localPlan.toolCalls.filter((tc) => tc.tool === 'add_text');
      if (localTextCalls.length > 0) {
        finalCalls = [...finalCalls, ...localTextCalls];
        if (!finalReply) finalReply = localPlan.replyText;
      }
    }

    // Rescue incomplete multi-cuts ("cắt làm 3 đoạn" -> 1 cut) or follow-up cuts ("cắt nữa" hitting a seam)
    const requestedParts = extractRequestedSplitPartCount(prompt);
    if (wantsCut && clips.length > 0) {
      const splitCalls = finalCalls.filter((tc) => tc.tool === 'split_clip' || tc.tool === 'split_equal_parts');
      const hasCutTools = finalCalls.some(
        (tc) =>
          tc.tool === 'split_clip' ||
          tc.tool === 'split_equal_parts' ||
          tc.tool === 'trim_clip' ||
          tc.tool === 'delete_time_range' ||
          tc.tool === 'delete_clips'
      );
      const simulatedCutExec =
        splitCalls.length > 0
          ? executeAgentToolPlan(clips, tacks, finalCalls, finalReply, providerLabel)
          : null;
      const producedClipDelta = simulatedCutExec ? simulatedCutExec.proposedClips.length - clips.length : 0;
      const needsMultiCutRescue = requestedParts >= 3 && producedClipDelta < requestedParts - 1;
      const needsFollowUpCutRescue =
        !hasCutTools ||
        (splitCalls.length > 0 && producedClipDelta <= 0 && !finalCalls.some((tc) => tc.tool !== 'split_clip' && tc.tool !== 'split_equal_parts'));

      if (needsMultiCutRescue || needsFollowUpCutRescue) {
        const localPlan = planTimelineEditsOffline(prompt, clips, playheadSec);
        if (localPlan.toolCalls.length > 0) {
          const preservedNonCutCalls = finalCalls.filter(
            (tc) => tc.tool !== 'split_clip' && tc.tool !== 'split_equal_parts'
          );
          const rescuedCutCalls = localPlan.toolCalls.filter(
            (tc) => tc.tool === 'split_clip' || tc.tool === 'split_equal_parts'
          );
          finalCalls =
            rescuedCutCalls.length > 0
              ? [...rescuedCutCalls, ...preservedNonCutCalls]
              : localPlan.toolCalls;
          finalReply = parsed.replyText || localPlan.replyText;
        }
      }
    } else if (
      wantsNonTextEdit &&
      !wantsTextOverlay &&
      (clips.length > 0 || /(?:9:16|16:9|1:1|4:3|phụ đề)/i.test(prompt)) &&
      finalCalls.length === 0
    ) {
      const localPlan = planTimelineEditsOffline(prompt, clips, playheadSec);
      if (localPlan.toolCalls.length > 0) {
        finalCalls = localPlan.toolCalls;
        finalReply = parsed.replyText || localPlan.replyText;
      }
    }

    const plannedResult = executeAgentToolPlan(clips, tacks, finalCalls, finalReply, providerLabel);
    plannedResult.replyText = reconcileAgentReplyWithExecution(
      plannedResult.replyText,
      clips,
      plannedResult.proposedClips,
      finalCalls,
      plannedResult.logs,
      providerLabel
    );
    if (plannedResult.projectAction?.runAutoCaptions) {
      plannedResult.projectAction = enrichCaptionProjectActionFromPrompt(
        plannedResult.projectAction,
        prompt
      );
    }
    return plannedResult;
  };

  try {
    if (provider === 'gemini') {
      if (isGeminiLiveModel(model)) {
        const storedForLive = loadAiVaultConfig();
        const storedLiveWorking =
          (storedForLive.keys?.gemini || '').trim() === apiKey &&
          storedForLive.workingModels?.gemini &&
          isGeminiLiveModel(storedForLive.workingModels.gemini)
            ? storedForLive.workingModels.gemini
            : '';
        const livePrimary =
          storedLiveWorking &&
          (!storedForLive.discoveredGeminiModels?.length || !storedForLive.discoveredGeminiModels.includes(model))
            ? storedLiveWorking
            : model;
        const liveRes = await runGeminiLiveWithCascade({
          apiKey,
          primaryModel: livePrimary,
          systemInstruction,
          userPrompt: prompt,
          timeoutMs: 24000,
          signal: abortSignal,
        });
        if (liveRes.ok && liveRes.text) {
          persistGeminiRuntimeDiscovery(apiKey, liveRes.model, [liveRes.model]);
          const parsedLive = parseJsonToolResponse(liveRes.text);
          return finalizeModelPlan(parsedLive, `Gemini Live WS (${liveRes.model})`);
        }
        return executeAgentToolPlan(
          clips,
          tacks,
          [],
          `Lỗi Gemini Live API (${liveRes.model || livePrimary}): ${
            liveRes.error || 'WebSocket chưa phản hồi'
          }. Chế độ Unlimited không tự chuyển về model REST có giới hạn RPD.`,
          `Gemini Live WS · Lỗi (${liveRes.model || livePrimary})`
        );
      }

      const storedVault = loadAiVaultConfig();
      const storedMatchesKey = (storedVault.keys?.gemini || '').trim() === apiKey;
      const workingModelHint = normalizeGeminiModelId(
        vault.workingModels?.gemini || (storedMatchesKey ? storedVault.workingModels?.gemini : '')
      );
      const vaultDiscovered = Array.from(
        new Set([
          ...(Array.isArray(vault.discoveredGeminiModels) ? vault.discoveredGeminiModels : []),
          ...(storedMatchesKey && Array.isArray(storedVault.discoveredGeminiModels)
            ? storedVault.discoveredGeminiModels
            : []),
          ...(geminiLiveModelsCache.get(apiKey) || []),
        ])
      )
        .map((m) => normalizeGeminiModelId(m))
        .filter((m) => Boolean(m) && !isRetiredGeminiModel(m));

      const verifiedSet = new Set<string>([
        ...(workingModelHint ? [workingModelHint] : []),
        ...vaultDiscovered,
      ]);

      let primaryError = '';
      let lastGeminiError = 'Gemini API error';
      let saw404 = false;
      let consecutiveTimeouts = 0;
      const tried = new Set<string>();
      const startedAt = Date.now();
      let liveDiscoveredModels: string[] = [...vaultDiscovered];

      const callGeminiAgent = async (
        candidateModel: string,
        timeoutMs: number,
        payloadBody: Record<string, any>
      ) => {
        if (abortSignal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          candidateModel
        )}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payloadBody),
          signal: withTimeoutAndAbort(timeoutMs),
        });
        const data: any = await resp.json().catch(() => null);
        return { resp, data };
      };

      const attemptCandidate = async (
        candidateModel: string,
        timeoutMs: number
      ): Promise<AgentProposalResult | null> => {
        if (!candidateModel || tried.has(candidateModel)) return null;
        tried.add(candidateModel);
        try {
          const isGemmaModel = /^gemma-/i.test(candidateModel);
          let useNativeTools = !isGemmaModel;
          const mcpTurns: Array<{ role: string; parts: any[] }> = [
            { role: 'user', parts: [{ text: prompt }] },
          ];
          let workingClips = clips.map((c) => ({ ...c }));
          let workingTacks = tacks.map((t) => ({ ...t }));
          const executedCalls: TimelineToolCall[] = [];
          const executedLogs: string[] = [];
          let executedProjectAction: AiProjectAction | undefined;
          let finalReplyText = '';

          for (let turn = 0; turn < 6; turn++) {
            const payloadBody = useNativeTools
              ? {
                  systemInstruction: { parts: [{ text: agentDirectiveCore }] },
                  contents: mcpTurns,
                  tools: [{ functionDeclarations: GEMINI_TIMELINE_FUNCTION_DECLARATIONS }],
                  toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
                  generationConfig: { temperature: 0.2 },
                }
              : {
                  contents: [
                    { role: 'user', parts: [{ text: `${systemInstruction}\n\nUser request: ${prompt}` }] },
                  ],
                  generationConfig: { temperature: 0.25 },
                };

            let { resp, data } = await callGeminiAgent(candidateModel, timeoutMs, payloadBody);
            if (resp.status === 503 && candidateModel === model && turn === 0) {
              await new Promise((r) => setTimeout(r, 550));
              ({ resp, data } = await callGeminiAgent(candidateModel, timeoutMs, payloadBody));
            }
            consecutiveTimeouts = 0;

            // If model rejects native tools / systemInstruction with HTTP 400 (e.g. Gemma), retry same model in plain JSON mode
            if (!resp.ok && resp.status === 400 && useNativeTools) {
              const apiMsg = String(data?.error?.message || '');
              if (/tool|function|developer instruction|system instruction|json|mime/i.test(apiMsg)) {
                useNativeTools = false;
                const retryRes = await callGeminiAgent(candidateModel, timeoutMs, {
                  contents: [
                    { role: 'user', parts: [{ text: `${systemInstruction}\n\nUser request: ${prompt}` }] },
                  ],
                  generationConfig: { temperature: 0.25 },
                });
                resp = retryRes.resp;
                data = retryRes.data;
              }
            }

            if (!resp.ok) {
              const apiMsg = data?.error?.message || '';
              const errMsg = `Gemini HTTP ${resp.status}${apiMsg ? `: ${apiMsg}` : ''}`;
              if (!primaryError) primaryError = errMsg;
              lastGeminiError = errMsg;
              const isModelNotSupported =
                resp.status === 404 ||
                (resp.status === 400 &&
                  /model.*not\s*(found|supported)|unknown model|invalid model/i.test(apiMsg));
              if (isModelNotSupported) saw404 = true;
              if (isModelNotSupported || resp.status === 429 || resp.status === 503) {
                return null;
              }
              throw new Error(primaryError || lastGeminiError);
            }

            const fnCalls = extractGeminiFunctionCalls(data);
            const rawText = extractGeminiNonThoughtText(data);

            if (fnCalls.length > 0 && useNativeTools) {
              const modelContent = data?.candidates?.[0]?.content;
              if (modelContent && Array.isArray(modelContent.parts)) {
                mcpTurns.push({ role: 'model', parts: modelContent.parts });
              }
              const responseParts: any[] = [];
              for (let idx = 0; idx < fnCalls.length; idx++) {
                const fc = fnCalls[idx];
                const isLastCallInTurn = idx === fnCalls.length - 1;
                const permission = isToolCallPermittedForPrompt(fc, prompt);
                if (!permission.allowed) {
                  responseParts.push({
                    functionResponse: {
                      name: fc.tool,
                      response: {
                        ok: false,
                        error: permission.reason || 'Tool call rejected for this prompt.',
                        ...(isLastCallInTurn
                          ? { timeline: JSON.parse(buildTimelineSummaryForPrompt(workingClips, workingTacks)) }
                          : {}),
                      },
                    },
                  });
                  continue;
                }
                if (fc.tool === 'project_action') {
                  executedProjectAction = mergeProjectActionFromArgs(executedProjectAction, fc.args || {});
                }
                const stepRes = executeTimelineToolCall(workingClips, workingTacks, fc);
                const stepOk = stepRes.ok !== false;
                if (stepOk) {
                  workingClips = stepRes.clips;
                  workingTacks = stepRes.tacks;
                  executedCalls.push(fc);
                  executedLogs.push(stepRes.log);
                }
                responseParts.push({
                  functionResponse: {
                    name: fc.tool,
                    response: {
                      ok: stepOk,
                      ...(stepOk ? { log: stepRes.log } : { error: stepRes.log }),
                      ...(isLastCallInTurn
                        ? { timeline: JSON.parse(buildTimelineSummaryForPrompt(workingClips, workingTacks)) }
                        : {}),
                    },
                  },
                });
              }
              mcpTurns.push({ role: 'user', parts: responseParts });
              continue;
            }

            if (executedCalls.length > 0) {
              finalReplyText = reconcileAgentReplyWithExecution(
                rawText,
                clips,
                workingClips,
                executedCalls,
                executedLogs,
                candidateModel
              );
              persistGeminiRuntimeDiscovery(
                apiKey,
                candidateModel,
                liveDiscoveredModels.length > 0 ? liveDiscoveredModels : [candidateModel]
              );
              const baselineTackIds = new Set(tacks.map((t) => t.id));
              const enrichedAction = enrichCaptionProjectActionFromPrompt(executedProjectAction, prompt);
              return {
                replyText: finalReplyText,
                providerUsed: `Gemini (${candidateModel})`,
                toolCalls: executedCalls,
                logs: executedLogs,
                proposedClips: workingClips,
                addedTacks: workingTacks.filter((t) => !baselineTackIds.has(t.id)),
                diff: computeTimelineDiff(clips, workingClips),
                ...(enrichedAction ? { projectAction: enrichedAction } : {}),
              };
            }

            // Single-turn JSON or plain conversational response
            const parsed = parseJsonToolResponse(rawText);
            persistGeminiRuntimeDiscovery(
              apiKey,
              candidateModel,
              liveDiscoveredModels.length > 0 ? liveDiscoveredModels : [candidateModel]
            );
            return finalizeModelPlan(parsed, `Gemini (${candidateModel})`);
          }

          // Max turns reached after executing MCP function calls
          persistGeminiRuntimeDiscovery(
            apiKey,
            candidateModel,
            liveDiscoveredModels.length > 0 ? liveDiscoveredModels : [candidateModel]
          );
          const baselineTackIds = new Set(tacks.map((t) => t.id));
          const enrichedMaxTurnAction = enrichCaptionProjectActionFromPrompt(
            executedProjectAction,
            prompt
          );
          return {
            replyText:
              finalReplyText ||
              `TDOCUT AI (${candidateModel}) đã hoàn tất ${executedCalls.length} thao tác chỉnh sửa Timeline.`,
            providerUsed: `Gemini (${candidateModel})`,
            toolCalls: executedCalls,
            logs: executedLogs,
            proposedClips: workingClips,
            addedTacks: workingTacks.filter((t) => !baselineTackIds.has(t.id)),
            diff: computeTimelineDiff(clips, workingClips),
            ...(enrichedMaxTurnAction ? { projectAction: enrichedMaxTurnAction } : {}),
          };
        } catch (attemptErr: any) {
          if (abortSignal?.aborted || attemptErr?.name === 'AbortError') {
            throw attemptErr;
          }
          const msg = attemptErr?.message || 'Gemini timeout';
          if (!primaryError) primaryError = msg;
          lastGeminiError = msg;
          if (/Gemini HTTP/i.test(msg)) {
            throw attemptErr;
          }
          if (/timed out|abort|timeout/i.test(msg)) {
            consecutiveTimeouts++;
            return null;
          }
          // Network/CORS failure -> jump directly to proxy
          consecutiveTimeouts = 99;
          return null;
        }
      };

      // 1. Try selected model first (generous 20s for verified, 12s for unverified thinking models)
      const primaryHit = await attemptCandidate(model, verifiedSet.has(model) ? 20000 : 12000);
      if (primaryHit) return primaryHit;

      // 2. Immediately jump to verified workingModel & known discovered models before touching dead preview IDs
      const priorityQueue = Array.from(
        new Set([
          ...(workingModelHint ? [workingModelHint] : []),
          ...vaultDiscovered.slice(0, 4),
        ])
      ).filter((m) => Boolean(m) && !tried.has(m));

      for (const m of priorityQueue) {
        if (consecutiveTimeouts >= 2 || Date.now() - startedAt > 28000) break;
        const hit = await attemptCandidate(m, 16000);
        if (hit) return hit;
      }

      // 3. On first 404/timeout without a working hit, immediately discover real key-supported models (4000ms timeout)
      if ((saw404 || consecutiveTimeouts > 0) && consecutiveTimeouts < 99 && Date.now() - startedAt < 28000) {
        const discovered = await discoverLiveGeminiModels(apiKey);
        if (discovered.length > 0) {
          liveDiscoveredModels = Array.from(new Set([...discovered, ...liveDiscoveredModels]));
          persistGeminiRuntimeDiscovery(apiKey, undefined, liveDiscoveredModels);
          for (const rescueModel of discovered.filter((m) => !tried.has(m)).slice(0, 3)) {
            if (consecutiveTimeouts >= 2 || Date.now() - startedAt > 28000) break;
            const hit = await attemptCandidate(rescueModel, 14000);
            if (hit) return hit;
          }
        }
      }

      // 4. Static cascade fallback with fast 8000ms per-probe timeout
      for (const fallbackModel of GEMINI_MODEL_CASCADE) {
        if (consecutiveTimeouts >= 2 || Date.now() - startedAt > 28000) break;
        const hit = await attemptCandidate(fallbackModel, 8000);
        if (hit) return hit;
      }

      // 5. Server-side edge proxy rescue when browser direct call stalls or times out
      if (typeof window !== 'undefined') {
        try {
          const proxyResp = await fetchCloudApi('/api/ai-proxy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: 'gemini',
              apiKey,
              model,
              ...(workingModelHint ? { workingModel: workingModelHint } : {}),
              ...(liveDiscoveredModels.length > 0 ? { discoveredModels: liveDiscoveredModels } : {}),
              systemPrompt: systemInstruction,
              userPrompt: prompt,
            }),
            signal: withTimeoutAndAbort(24000),
          });
          const pj: any = await proxyResp.json().catch(() => null);
          if (proxyResp.ok && pj?.ok && (pj.text || (Array.isArray(pj.functionCalls) && pj.functionCalls.length > 0))) {
            const parsed =
              Array.isArray(pj.functionCalls) && pj.functionCalls.length > 0
                ? {
                    replyText: pj.text || `TDOCUT AI đã thực hiện ${pj.functionCalls.length} thao tác trực tiếp lên Timeline.`,
                    toolCalls: pj.functionCalls as TimelineToolCall[],
                  }
                : parseJsonToolResponse(String(pj.text || ''));
            const resolvedModel = pj.model || model;
            const resolvedDiscovered = Array.isArray(pj.discoveredModels)
              ? pj.discoveredModels
              : liveDiscoveredModels;
            persistGeminiRuntimeDiscovery(apiKey, resolvedModel, resolvedDiscovered);
            return finalizeModelPlan(parsed, `Gemini (${resolvedModel})`);
          }
          if (pj?.error && !primaryError) primaryError = pj.error;
        } catch {
          // Keep primaryError
        }
      }

      throw new Error(primaryError || lastGeminiError);
    }

    const customBase = (provider === 'custom' ? vault.customBaseUrl : providerMeta.defaultBaseUrl) || '';
    const isLocalCustom =
      provider === 'custom' &&
      /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(
        customBase.trim()
      );
    // Use /api/ai-proxy for Anthropic / public OpenAI / Groq / OpenRouter (skip for local loopback Ollama)
    const useProxy =
      provider === 'anthropic' ||
      (typeof window !== 'undefined' && Boolean(apiKey) && !isLocalCustom);
    if (useProxy) {
      let proxyResp: Response | null = null;
      let pj: any = null;
      try {
        proxyResp = await fetchCloudApi('/api/ai-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            apiKey,
            model,
            ...(provider === 'custom' ? { baseUrl: vault.customBaseUrl } : {}),
            systemPrompt: systemInstruction,
            userPrompt: prompt,
          }),
            signal: withTimeoutAndAbort(25000),
          });
        pj = await proxyResp.json().catch(() => null);
      } catch (proxyNetErr: any) {
        if (abortSignal?.aborted || proxyNetErr?.name === 'AbortError') {
          throw proxyNetErr;
        }
        if (provider === 'anthropic') {
          throw new Error(proxyNetErr?.message || 'Anthropic proxy unreachable');
        }
      }

      if (proxyResp) {
        if (proxyResp.ok && pj?.ok && pj.text) {
          const parsed = parseJsonToolResponse(pj.text);
          return finalizeModelPlan(parsed, `${provider} (${model})`);
        }
        if (!proxyResp.ok) {
          if (
            pj?.error ||
            (proxyResp.status >= 400 && proxyResp.status < 500 && pj !== null) ||
            provider === 'anthropic'
          ) {
            throw new Error(pj?.error || `API HTTP ${proxyResp.status}`);
          }
        } else if (pj && !pj.ok) {
          throw new Error(pj.error || 'AI proxy error');
        }
      }
    }

    if (provider === 'anthropic') {
      throw new Error('Anthropic requires /api/ai-proxy (browser CORS blocked)');
    }

    const baseUrl = (provider === 'custom' ? vault.customBaseUrl : providerMeta.defaultBaseUrl) || '';
    const directResp = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: prompt },
        ],
      }),
      signal: withTimeoutAndAbort(25000),
    });
    const dj: any = await directResp.json().catch(() => null);
    if (!directResp.ok) {
      throw new Error(dj?.error?.message || `API HTTP ${directResp.status}`);
    }
    const content = dj?.choices?.[0]?.message?.content || '';
    const parsed = parseJsonToolResponse(content);
    return finalizeModelPlan(parsed, `${provider} (${model})`);
  } catch (err: any) {
    if (abortSignal?.aborted || err?.name === 'AbortError') {
      throw err;
    }
    const errMsg = String(err?.message || 'network');
    if (/401|403|api[_ ]?key|invalid.*key|unauthorized|permission[_ ]denied/i.test(errMsg)) {
      return executeAgentToolPlan(
        clips,
        tacks,
        [],
        `❌ Lỗi xác thực API Key ${provider.toUpperCase()} (${errMsg}). Vui lòng mở tab "API Keys & Model" kiểm tra lại Key.`,
        `${provider} (Auth Error)`
      );
    }
    if (apiKey) {
      return executeAgentToolPlan(
        clips,
        tacks,
        [],
        `⚠️ Không thể gọi ${provider.toUpperCase()} (${errMsg}). Hệ thống không tự ý sửa Timeline sai yêu cầu — hãy thử đổi sang model còn hạn mức (như Gemini 3.1 Flash Lite / Gemini 4 Hydrogen) hoặc bấm "Kiểm tra Key" trong tab API Key.`,
        `${provider} (API Error)`
      );
    }
    const fallback = planTimelineEditsOffline(prompt, clips, playheadSec);
    return executeAgentToolPlan(
      clips,
      tacks,
      fallback.toolCalls,
      `⚠️ Kết nối ${provider} lỗi (${errMsg}), đã chuyển sang Local Director:\n${fallback.replyText}`,
      `${provider} -> Local Fallback`
    );
  }
}

export interface AiImageGenerationResult {
  ok: boolean;
  dataUrl: string;
  providerUsed: string;
  note?: string;
  translatedPrompt?: string;
  isOfflineFallback?: boolean;
}

const VI_VISUAL_GLOSSARY: Array<[RegExp, string]> = [
  [/cậu bé|bé trai/gi, 'cute young boy'],
  [/cô bé|bé gái/gi, 'cute young girl'],
  [/cô gái|thiếu nữ/gi, 'young woman'],
  [/chàng trai|thanh niên/gi, 'young man'],
  [/phòng bếp|nhà bếp|gian bếp/gi, 'cozy kitchen interior'],
  [/ấm áp/gi, 'warm cozy lighting'],
  [/dễ thương/gi, 'adorable charming'],
  [/hoàng hôn/gi, 'golden sunset'],
  [/bình minh/gi, 'sunrise morning glow'],
  [/bãi biển|biển cả|đại dương/gi, 'scenic ocean beach'],
  [/núi non|ngọn núi/gi, 'majestic mountains'],
  [/rừng cây|khu rừng/gi, 'lush forest'],
  [/thành phố|đô thị/gi, 'vibrant city skyline'],
  [/ban đêm|đêm khuya/gi, 'night scene'],
  [/ánh sáng điện ảnh|điện ảnh/gi, 'cinematic lighting'],
  [/con mèo|chú mèo/gi, 'cute cat'],
  [/con chó|chú chó/gi, 'cute dog'],
  [/đồng hồ/gi, 'wristwatch clock'],
  [/bầu trời/gi, 'dramatic sky'],
];

function translateVietnameseGlossaryFallback(prompt: string): string {
  let text = prompt;
  let matched = false;
  for (const [re, en] of VI_VISUAL_GLOSSARY) {
    if (re.test(text)) {
      text = text.replace(re, en);
      matched = true;
    }
  }
  return matched ? text.replace(/\s+/g, ' ').trim() : prompt;
}

function isAuthOrKeyError(status: number, message: string): boolean {
  if (status === 401 || status === 403) return true;
  return /api[_ ]?key|invalid.*key|incorrect.*key|unauthorized|permission[_ ]denied|authentication/i.test(
    message
  );
}

async function translateViaConnectedLlm(
  prompt: string,
  style: string,
  vault: AiVaultConfig
): Promise<string> {
  const ordered: AiProviderId[] = [
    ...(vault.activeProvider ? [vault.activeProvider] : []),
    'gemini',
    'openai',
    'groq',
    'openrouter',
    'anthropic',
    'custom',
  ];
  const seen = new Set<AiProviderId>();
  const systemPrompt =
    'Translate and enrich the user image description into one crisp, vivid English visual prompt (max 55 words) suitable for AI image generation. Preserve every concrete subject, pose, setting, lighting, and mood. Output ONLY the English prompt text without quotes or explanations.';
  const userPrompt = `Style: ${style}\nDescription: ${prompt}`;

  for (const p of ordered) {
    if (seen.has(p)) continue;
    seen.add(p);
    const key = (vault.keys?.[p] || '').trim();
    if (!key && p !== 'custom') continue;
    const meta = AI_PROVIDER_CATALOG.find((item) => item.id === p) || AI_PROVIDER_CATALOG[0];
    const configuredModel = (vault.models?.[p] || meta.defaultModel).trim();
    const model = p === 'gemini' ? normalizeGeminiModelId(configuredModel) || meta.defaultModel : configuredModel;

    if (typeof window !== 'undefined' && (p !== 'custom' || key)) {
      const baseForProxy = p === 'custom' ? vault.customBaseUrl : meta.defaultBaseUrl;
      const isLocalLoopback =
        p === 'custom' &&
        /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)/i.test((baseForProxy || '').trim());
      if (!isLocalLoopback) {
        try {
          const proxyResp = await fetchCloudApi('/api/ai-proxy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'chat',
              provider: p,
              apiKey: key,
              model,
              ...(p === 'gemini' && vault.workingModels?.gemini
                ? { workingModel: normalizeGeminiModelId(vault.workingModels.gemini) }
                : {}),
              ...(p === 'gemini' && Array.isArray(vault.discoveredGeminiModels)
                ? { discoveredModels: vault.discoveredGeminiModels }
                : {}),
              baseUrl: baseForProxy,
              systemPrompt,
              userPrompt,
            }),
            signal: AbortSignal.timeout(15000),
          });
          const pj: any = await proxyResp.json().catch(() => null);
          const text = String(pj?.text || '').trim().replace(/^["']|["']$/g, '');
          if (proxyResp.ok && pj?.ok && text && !/[^\x00-\x7F]/.test(text)) {
            return text;
          }
        } catch {
          // Fall through to direct LLM call
        }
      }
    }

    if (p === 'gemini' && key) {
      const workingHint = normalizeGeminiModelId(vault.workingModels?.gemini);
      const discoveredHints = Array.isArray(vault.discoveredGeminiModels)
        ? vault.discoveredGeminiModels.slice(0, 2)
        : [];
      for (const gm of Array.from(
        new Set([
          model,
          ...(workingHint ? [workingHint] : []),
          ...discoveredHints,
          'gemini-2.5-flash',
          ...GEMINI_MODEL_CASCADE.slice(0, 2),
        ])
      )) {
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
              gm
            )}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 120 },
              }),
              signal: AbortSignal.timeout(5000),
            }
          );
          const data: any = await resp.json().catch(() => null);
          const text = extractGeminiNonThoughtText(data)
            .trim()
            .replace(/^["']|["']$/g, '');
          if (resp.ok && text && !/[^\x00-\x7F]/.test(text)) return text;
          if (isAuthOrKeyError(resp.status, data?.error?.message || '')) break;
        } catch {
          // Try next model
        }
      }
    } else if (p !== 'anthropic') {
      const base = (p === 'custom' ? vault.customBaseUrl : meta.defaultBaseUrl) || '';
      if (!base) continue;
      try {
        const resp = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(key ? { Authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 120,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
          }),
          signal: AbortSignal.timeout(8000),
        });
        const dj: any = await resp.json().catch(() => null);
        const text = String(dj?.choices?.[0]?.message?.content || '')
          .trim()
          .replace(/^["']|["']$/g, '');
        if (resp.ok && text && !/[^\x00-\x7F]/.test(text)) return text;
      } catch {
        // Try next provider
      }
    }
  }
  return '';
}

async function translateViaPublicGtx(prompt: string): Promise<string> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(
      prompt
    )}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!resp.ok) return '';
    const data: any = await resp.json().catch(() => null);
    if (Array.isArray(data?.[0])) {
      const joined = data[0]
        .map((part: any) => (Array.isArray(part) ? part[0] || '' : ''))
        .join('')
        .trim();
      if (joined) return joined;
    }
  } catch {
    // Ignore translation network error
  }
  return '';
}

export async function prepareEnglishImagePrompt(
  prompt: string,
  style: string,
  vault: AiVaultConfig
): Promise<{ englishPrompt: string; translatedPrompt: string; usedTranslation: boolean }> {
  const clean = prompt.trim();
  const hasNonAscii = /[^\x00-\x7F]/.test(clean);
  if (!hasNonAscii) {
    return { englishPrompt: clean, translatedPrompt: clean, usedTranslation: false };
  }

  const llmTranslated = await translateViaConnectedLlm(clean, style, vault);
  if (llmTranslated) {
    return { englishPrompt: llmTranslated, translatedPrompt: llmTranslated, usedTranslation: true };
  }

  const gtxTranslated = await translateViaPublicGtx(clean);
  if (gtxTranslated) {
    return { englishPrompt: gtxTranslated, translatedPrompt: gtxTranslated, usedTranslation: true };
  }

  const glossaryText = translateVietnameseGlossaryFallback(clean);
  return {
    englishPrompt: glossaryText,
    translatedPrompt: glossaryText,
    usedTranslation: glossaryText !== clean,
  };
}

type SceneMotif = 'sunset' | 'ocean' | 'forest' | 'city' | 'indoor' | 'portrait' | 'studio';

function detectImageSceneMotif(combinedPrompt: string): SceneMotif {
  const lower = combinedPrompt.toLowerCase();
  if (/(ocean|sea|beach|wave|biển|sóng|bãi biển)/.test(lower)) return 'ocean';
  if (/(sunset|sunrise|dawn|dusk|hoàng hôn|bình minh|mặt trời)/.test(lower)) return 'sunset';
  if (/(forest|tree|mountain|nature|jungle|rừng|núi|cây|thiên nhiên)/.test(lower)) return 'forest';
  if (/(kitchen|room|home|cozy|cafe|food|bếp|phòng|nhà|ấm áp|cà phê)/.test(lower)) return 'indoor';
  if (/(city|cyber|neon|night|skyline|thành phố|đêm|đèn|futuristic)/.test(lower)) return 'city';
  if (/(boy|girl|person|man|woman|child|cat|dog|portrait|cậu bé|cô gái|mèo|chó)/.test(lower)) {
    return 'portrait';
  }
  return 'studio';
}

function getMotifColors(motif: SceneMotif): { bg1: string; bg2: string; accent: string; horizon: string } {
  switch (motif) {
    case 'sunset':
      return { bg1: '#231336', bg2: '#9a3412', accent: '#fbbf24', horizon: '#ea580c' };
    case 'ocean':
      return { bg1: '#082f49', bg2: '#0e7490', accent: '#38bdf8', horizon: '#0284c7' };
    case 'forest':
      return { bg1: '#052e16', bg2: '#14532d', accent: '#4ade80', horizon: '#166534' };
    case 'indoor':
      return { bg1: '#27170d', bg2: '#78350f', accent: '#f59e0b', horizon: '#92400e' };
    case 'city':
      return { bg1: '#090d1f', bg2: '#1e1b4b', accent: '#00cae0', horizon: '#312e81' };
    case 'portrait':
      return { bg1: '#181826', bg2: '#312e59', accent: '#a78bfa', horizon: '#4c1d95' };
    default:
      return { bg1: '#0f172a', bg2: '#1e293b', accent: '#00cae0', horizon: '#334155' };
  }
}

export function renderLocalStudioArtworkDataUrl(
  prompt: string,
  aspectRatio: '9:16' | '16:9' | '1:1',
  style: string,
  translatedPrompt?: string
): string {
  const width = aspectRatio === '9:16' ? 720 : aspectRatio === '16:9' ? 1280 : 960;
  const height = aspectRatio === '9:16' ? 1280 : aspectRatio === '16:9' ? 720 : 960;
  const subject = (translatedPrompt && translatedPrompt.trim()) || prompt.trim();
  const motif = detectImageSceneMotif(`${prompt} ${subject}`);
  const palette = getMotifColors(motif);

  if (typeof document === 'undefined') {
    const safeTitle = prompt.slice(0, 42).replace(/[<>&"]/g, '');
    const safeEn = subject !== prompt ? subject.slice(0, 48).replace(/[<>&"]/g, '') : '';
    const horizonY = Math.round(height * 0.62);
    const motifSvg =
      motif === 'sunset' || motif === 'ocean'
        ? `<circle cx="${Math.round(width * 0.5)}" cy="${horizonY - 40}" r="${Math.round(Math.min(width, height) * 0.14)}" fill="${palette.accent}" opacity="0.75"/><rect x="0" y="${horizonY}" width="${width}" height="${height - horizonY}" fill="${palette.horizon}" opacity="0.65"/>`
        : motif === 'forest'
        ? `<polygon points="0,${height} ${Math.round(width * 0.28)},${horizonY - 90} ${Math.round(width * 0.6)},${height}" fill="${palette.horizon}" opacity="0.85"/><polygon points="${Math.round(width * 0.35)},${height} ${Math.round(width * 0.72)},${horizonY - 120} ${width},${height}" fill="${palette.bg2}" opacity="0.9"/>`
        : motif === 'city'
        ? `<rect x="${Math.round(width * 0.12)}" y="${horizonY - 110}" width="${Math.round(width * 0.14)}" height="${height - horizonY + 110}" fill="#0f172a" opacity="0.85"/><rect x="${Math.round(width * 0.32)}" y="${horizonY - 170}" width="${Math.round(width * 0.16)}" height="${height - horizonY + 170}" fill="#1e293b" opacity="0.9"/><rect x="${Math.round(width * 0.54)}" y="${horizonY - 130}" width="${Math.round(width * 0.18)}" height="${height - horizonY + 130}" fill="#0f172a" opacity="0.85"/>`
        : `<rect x="${Math.round(width * 0.15)}" y="${Math.round(height * 0.2)}" width="${Math.round(width * 0.7)}" height="${Math.round(height * 0.45)}" rx="18" fill="none" stroke="${palette.accent}" stroke-width="3" opacity="0.45"/>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${palette.bg1}"/><stop offset="100%" stop-color="${palette.bg2}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>${motifSvg}<rect x="40" y="${height - 210}" width="${width - 80}" height="150" rx="14" fill="rgba(0,0,0,0.55)" stroke="${palette.accent}" stroke-width="2"/><text x="64" y="${height - 160}" fill="${palette.accent}" font-family="sans-serif" font-size="22" font-weight="bold">OFFLINE STUDIO PREVIEW · ${style.toUpperCase()} (${motif.toUpperCase()})</text><text x="64" y="${height - 115}" fill="#ffffff" font-family="sans-serif" font-size="28" font-weight="bold">${safeTitle}</text>${safeEn ? `<text x="64" y="${height - 78}" fill="#cbd5e1" font-family="sans-serif" font-size="18">${safeEn}</text>` : ''}</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(1, palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const horizonY = height * 0.6;
  if (motif === 'sunset' || motif === 'ocean') {
    const sunGrad = ctx.createRadialGradient(width * 0.5, horizonY - 30, 10, width * 0.5, horizonY - 30, width * 0.25);
    sunGrad.addColorStop(0, palette.accent);
    sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = palette.horizon;
    ctx.globalAlpha = 0.6;
    ctx.fillRect(0, horizonY, width, height - horizonY);
    ctx.globalAlpha = 1;
  } else if (motif === 'forest') {
    ctx.fillStyle = palette.horizon;
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(width * 0.3, horizonY - 100);
    ctx.lineTo(width * 0.65, height);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.bg1;
    ctx.beginPath();
    ctx.moveTo(width * 0.35, height);
    ctx.lineTo(width * 0.74, horizonY - 130);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  } else if (motif === 'city') {
    const towers = [0.1, 0.24, 0.38, 0.54, 0.7, 0.82];
    towers.forEach((tx, idx) => {
      const tw = width * 0.1;
      const th = height * (0.25 + (idx % 3) * 0.1);
      ctx.fillStyle = idx % 2 === 0 ? '#0b1120' : '#172554';
      ctx.fillRect(width * tx, horizonY - th + height * 0.15, tw, th + height * 0.25);
    });
  } else if (motif === 'indoor') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.fillRect(width * 0.18, height * 0.14, width * 0.28, height * 0.32);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(width * 0.18, height * 0.14, width * 0.28, height * 0.32);
  } else if (motif === 'portrait') {
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.34, Math.min(width, height) * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(width * 0.5, height * 0.58, Math.min(width, height) * 0.18, Math.min(width, height) * 0.14, 0, Math.PI, 0);
    ctx.fill();
  } else {
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    ctx.strokeRect(width * 0.12, height * 0.14, width * 0.76, height * 0.52);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = 'rgba(0,0,0,0.62)';
  ctx.fillRect(36, height - 220, width - 72, 168);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(36, height - 220, width - 72, 168);

  ctx.fillStyle = palette.accent;
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`OFFLINE STUDIO PREVIEW · ${style.toUpperCase()} (${motif.toUpperCase()})`, 60, height - 174);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(prompt.slice(0, 42), 60, height - 124);

  if (subject && subject.toLowerCase() !== prompt.toLowerCase()) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '18px sans-serif';
    ctx.fillText(`EN: ${subject.slice(0, 52)}`, 60, height - 82);
  }

  return canvas.toDataURL('image/png');
}

async function fetchImageUrlAsDataUrl(url: string): Promise<string> {
  const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!resp.ok) return '';
  const mime = resp.headers.get('content-type') || 'image/png';
  const buf = await resp.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Generates an AI image using configured Gemini/Imagen/OpenAI keys via /api/ai-proxy,
 * direct cloud endpoints, Pollinations public endpoint (with translated English prompt),
 * or honest offline Studio Artwork fallback when no cloud key is active.
 */
export async function generateAiImage(options: {
  prompt: string;
  aspectRatio?: '9:16' | '16:9' | '1:1';
  style?: string;
  vault: AiVaultConfig;
}): Promise<AiImageGenerationResult> {
  const cleanPrompt = options.prompt.trim();
  const aspectRatio = options.aspectRatio || '9:16';
  const style = options.style || 'Cinematic';
  const vault = options.vault;

  const { englishPrompt, translatedPrompt } = await prepareEnglishImagePrompt(cleanPrompt, style, vault);
  const fullVisualPrompt = `${englishPrompt}, ${style} style, detailed composition, ${aspectRatio} aspect ratio.`;

  const preferredOrder: AiProviderId[] = [
    ...(vault.activeProvider === 'gemini' || vault.activeProvider === 'openai'
      ? [vault.activeProvider]
      : []),
    'gemini',
    'openai',
  ];
  const uniqueProviders = Array.from(new Set(preferredOrder));
  const configuredImageProviders = uniqueProviders.filter((p) => Boolean((vault.keys?.[p] || '').trim()));
  const hasCloudImageKey = configuredImageProviders.length > 0;

  let cloudNote = '';
  let lastFailedProvider = '';
  let hadInvalidCloudAuth = false;
  let quotaOrTierBlocked = false;

  for (const p of configuredImageProviders) {
    const key = (vault.keys?.[p] || '').trim();
    lastFailedProvider = p.toUpperCase();
    let skipDirectOnAuthError = false;
    let providerQuotaBlocked = false;

    if (typeof window !== 'undefined') {
      try {
        const resp = await fetchCloudApi('/api/ai-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'image',
            provider: p,
            apiKey: key,
            model: vault.models?.[p],
            userPrompt: englishPrompt,
            imageAspectRatio: aspectRatio,
            imageStyle: style,
          }),
          signal: AbortSignal.timeout(28000),
        });
        const j: any = await resp.json().catch(() => null);
        if (resp.ok && j?.ok && j.imageBase64) {
          return {
            ok: true,
            dataUrl: `data:${j.mimeType || 'image/png'};base64,${j.imageBase64}`,
            providerUsed: `${p.toUpperCase()} (${j.model || 'Image'})`,
            translatedPrompt,
            isOfflineFallback: false,
          };
        }
        const proxyErr = j?.error || (resp.status >= 400 && resp.status !== 404 ? `HTTP ${resp.status}` : '');
        if (proxyErr) cloudNote = proxyErr;
        if (resp.status === 429 || /quota|limit:\s*0|billing/i.test(proxyErr)) {
          providerQuotaBlocked = true;
          quotaOrTierBlocked = true;
        }
        if (isAuthOrKeyError(resp.status, proxyErr)) {
          skipDirectOnAuthError = true;
          hadInvalidCloudAuth = true;
        }
      } catch (err: any) {
        if (!cloudNote && err?.message) cloudNote = err.message;
      }
    }

    if (skipDirectOnAuthError || (p === 'gemini' && providerQuotaBlocked)) continue;

    if (p === 'gemini') {
      const configuredGeminiModel = String(vault.models?.gemini || '').trim();
      const customImageModel = /image|imagen/i.test(configuredGeminiModel) ? [configuredGeminiModel] : [];
      const geminiGenerateContentModels = Array.from(
        new Set([
          ...customImageModel.filter((m) => !/imagen/i.test(m)),
          'gemini-3.1-flash-image-preview',
          'gemini-3.1-flash-lite-image-preview',
          'gemini-3-pro-image-preview',
          'gemini-2.5-flash-image',
          'gemini-2.0-flash-exp-image-generation',
        ])
      );
      const imagenPredictModels = Array.from(
        new Set([
          ...customImageModel.filter((m) => /imagen/i.test(m)),
          'imagen-3.0-generate-002',
          'imagen-3.0-fast-generate-001',
        ])
      );

      let geminiKeyInvalid = false;
      let geminiTierQuotaZero = false;
      for (const m of geminiGenerateContentModels) {
        try {
          const supportsImageConfig = !/gemini-2\.0-flash-exp/i.test(m);
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
              m
            )}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: fullVisualPrompt }] }],
                generationConfig: {
                  responseModalities: ['IMAGE', 'TEXT'],
                  ...(supportsImageConfig ? { imageConfig: { aspectRatio } } : {}),
                },
              }),
              signal: AbortSignal.timeout(22000),
            }
          );
          const data: any = await resp.json().catch(() => null);
          const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find((part) => part?.inlineData?.data);
          if (resp.ok && imgPart?.inlineData?.data) {
            return {
              ok: true,
              dataUrl: `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`,
              providerUsed: `Gemini (${m})`,
              translatedPrompt,
              isOfflineFallback: false,
            };
          }
          const msg = data?.error?.message || `Gemini Image HTTP ${resp.status}`;
          cloudNote = msg;
          if (resp.status === 429 || resp.status === 404 || /quota|limit:\s*0|billing/i.test(msg)) {
            quotaOrTierBlocked = true;
          }
          if (isAuthOrKeyError(resp.status, msg)) {
            geminiKeyInvalid = true;
            hadInvalidCloudAuth = true;
            break;
          }
          if (resp.status === 429 && /limit:\s*0|free_tier|billing/i.test(msg)) {
            geminiTierQuotaZero = true;
            break;
          }
        } catch (err: any) {
          cloudNote = err?.message || cloudNote;
        }
      }

      if (!geminiKeyInvalid && !geminiTierQuotaZero) {
        for (const im of imagenPredictModels) {
          try {
            const resp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                im
              )}:predict?key=${encodeURIComponent(key)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  instances: [{ prompt: fullVisualPrompt }],
                  parameters: { sampleCount: 1, aspectRatio },
                }),
                signal: AbortSignal.timeout(25000),
              }
            );
            const data: any = await resp.json().catch(() => null);
            const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
            if (resp.ok && b64) {
              return {
                ok: true,
                dataUrl: `data:${data?.predictions?.[0]?.mimeType || 'image/png'};base64,${b64}`,
                providerUsed: `Gemini (${im})`,
                translatedPrompt,
                isOfflineFallback: false,
              };
            }
            const msg = data?.error?.message || `Imagen HTTP ${resp.status}`;
            cloudNote = msg;
            if (resp.status === 429 || resp.status === 404 || /quota|limit:\s*0|billing/i.test(msg)) {
              quotaOrTierBlocked = true;
            }
            if (isAuthOrKeyError(resp.status, msg)) {
              hadInvalidCloudAuth = true;
              break;
            }
            if (resp.status === 429 && /limit:\s*0|free_tier|billing/i.test(msg)) {
              break;
            }
          } catch (err: any) {
            cloudNote = err?.message || cloudNote;
          }
        }
      }
    }

    if (p === 'openai') {
      const openaiAttempts: Array<{ model: string; size: string; includeResponseFormat: boolean }> = [
        {
          model: 'gpt-image-1',
          size: aspectRatio === '9:16' ? '1024x1536' : aspectRatio === '16:9' ? '1536x1024' : '1024x1024',
          includeResponseFormat: false,
        },
        {
          model: 'dall-e-3',
          size: aspectRatio === '9:16' ? '1024x1792' : aspectRatio === '16:9' ? '1792x1024' : '1024x1024',
          includeResponseFormat: true,
        },
      ];
      for (const cfg of openaiAttempts) {
        try {
          const resp = await fetch('https://api.openai.com/v1/images/generations', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${key}`,
            },
            body: JSON.stringify({
              model: cfg.model,
              prompt: fullVisualPrompt,
              n: 1,
              size: cfg.size,
              ...(cfg.includeResponseFormat ? { response_format: 'b64_json' } : {}),
            }),
            signal: AbortSignal.timeout(25000),
          });
          const oj: any = await resp.json().catch(() => null);
          const b64 = oj?.data?.[0]?.b64_json;
          if (resp.ok && b64) {
            return {
              ok: true,
              dataUrl: `data:image/png;base64,${b64}`,
              providerUsed: `OPENAI (${cfg.model})`,
              translatedPrompt,
              isOfflineFallback: false,
            };
          }
          const imgUrl = oj?.data?.[0]?.url;
          if (resp.ok && imgUrl) {
            const dataUrl = await fetchImageUrlAsDataUrl(imgUrl).catch(() => '');
            if (dataUrl) {
              return {
                ok: true,
                dataUrl,
                providerUsed: `OPENAI (${cfg.model})`,
                translatedPrompt,
                isOfflineFallback: false,
              };
            }
          }
          const msg = oj?.error?.message || `OpenAI Image HTTP ${resp.status}`;
          cloudNote = msg;
          if (isAuthOrKeyError(resp.status, msg)) {
            hadInvalidCloudAuth = true;
            break;
          }
        } catch (err: any) {
          cloudNote = err?.message || cloudNote;
        }
      }
    }
  }

  // If API Key was invalid (401/403), fail loudly so the user knows the key itself is bad.
  if (hasCloudImageKey && hadInvalidCloudAuth && !quotaOrTierBlocked) {
    return {
      ok: false,
      dataUrl: '',
      providerUsed: lastFailedProvider || 'Cloud AI Image',
      note: cloudNote
        ? `Không tạo được ảnh qua ${lastFailedProvider || 'Cloud AI'}: ${cloudNote}. Vui lòng kiểm tra API Key.`
        : `API Key ${lastFailedProvider || 'Cloud AI'} không hợp lệ hoặc thiếu quyền Image API.`,
      translatedPrompt,
      isOfflineFallback: false,
    };
  }

  // Try free Pollinations AI endpoint in browser (both when no key is configured AND when Free-Tier Gemini Image quota is 0/0)
  if (typeof window !== 'undefined') {
    const w = aspectRatio === '9:16' ? 768 : aspectRatio === '16:9' ? 1280 : 1024;
    const h = aspectRatio === '9:16' ? 1344 : aspectRatio === '16:9' ? 720 : 1024;
    try {
      const polUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(
        `${style} style, ${englishPrompt}`
      )}?width=${w}&height=${h}&nologo=true&seed=${Date.now() % 100000}`;
      const pResp = await fetch(polUrl, { signal: AbortSignal.timeout(18000) });
      if (pResp.ok && (pResp.headers.get('content-type') || '').startsWith('image/')) {
        const dataUrl =
          typeof FileReader !== 'undefined'
            ? await new Promise<string>((resolve, reject) => {
                pResp
                  .blob()
                  .then((blob) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result || ''));
                    reader.onerror = () => reject(new Error('FileReader error'));
                    reader.readAsDataURL(blob);
                  })
                  .catch(reject);
              })
            : await (async () => {
                const ab = await pResp.arrayBuffer();
                const bytes = new Uint8Array(ab);
                let bin = '';
                for (let i = 0; i < bytes.length; i += 0x8000) {
                  bin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + 0x8000)));
                }
                return `data:${pResp.headers.get('content-type') || 'image/png'};base64,${btoa(bin)}`;
              })();
        if (dataUrl.startsWith('data:image/')) {
          return {
            ok: true,
            dataUrl,
            providerUsed: 'Pollinations Free AI',
            translatedPrompt,
            isOfflineFallback: false,
            ...(hasCloudImageKey
              ? {
                  note: `${lastFailedProvider} Free Tier hiện có hạn mức Tạo ảnh = 0/0 (Nano Banana/Imagen yêu cầu gắn Billing trên AI Studio). Đã tự động chuyển sang tạo ảnh miễn phí qua Pollinations AI.`,
                }
              : {}),
          };
        }
      }
    } catch {
      // Fall through
    }
  }

  if (hasCloudImageKey) {
    return {
      ok: false,
      dataUrl: '',
      providerUsed: lastFailedProvider || 'Cloud AI Image',
      note: cloudNote
        ? `Không tạo được ảnh qua ${lastFailedProvider || 'Cloud AI'}: ${cloudNote}. (Lưu ý: các model tạo ảnh Nano Banana / Imagen trên Gemini Free Tier thường có hạn mức 0/0, cần gắn Billing hoặc thử lại sau).`
        : `Không thể kết nối dịch vụ tạo ảnh ${lastFailedProvider || 'Cloud AI'}. Vui lòng kiểm tra kết nối mạng hoặc hạn mức Image API.`,
      translatedPrompt,
      isOfflineFallback: false,
    };
  }

  return {
    ok: true,
    dataUrl: renderLocalStudioArtworkDataUrl(cleanPrompt, aspectRatio, style, translatedPrompt),
    providerUsed: 'TDOCUT Studio Canvas (Offline)',
    isOfflineFallback: true,
    translatedPrompt,
    note:
      typeof window !== 'undefined'
        ? 'Dịch vụ tạo ảnh miễn phí tạm thời không phản hồi — đang hiển thị khung minh họa Offline khớp chủ đề. Gắn Gemini hoặc OpenAI API Key để tạo ảnh AI thật.'
        : 'Offline Studio Artwork preview (no Cloud AI key)',
  };
}
