/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createDefaultClip,
  packTrackClipsContiguously,
  splitClipAtPlayhead,
  upsertKeyframePropertyAtTime,
  type FilterPresetType,
  type MotifPresetId,
  type TimelineClip,
  type TimelineTack,
  type TransitionPresetType,
  type VisualEffectType,
} from './timelineEngine';
import { MOTIF_PRESET_CATALOG } from './motifRenderer';
import { computeTimelineDiff, type TimelineDiffSummary } from './timelineDiff';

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

export const GEMINI_MODEL_CASCADE: string[] = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-pro',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

export function normalizeGeminiModelId(raw?: string): string {
  const stripped = String(raw || '')
    .trim()
    .replace(/^models\//i, '');
  if (!stripped) return '';
  if (
    /^gemini-2\.0-/i.test(stripped) ||
    /^gemini-1\.5-/i.test(stripped) ||
    /^gemini-2\.5-flash/i.test(stripped)
  ) {
    return 'gemini-3.8-flash';
  }
  return stripped;
}

export const AI_PROVIDER_CATALOG: AiProviderMeta[] = [
  {
    id: 'gemini',
    label: 'Google Gemini (Free / Pro)',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-pro', 'gemini-2.5-flash'],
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

export interface AiVaultConfig {
  activeProvider: AiProviderId;
  keys: Partial<Record<AiProviderId, string>>;
  models: Partial<Record<AiProviderId, string>>;
  customBaseUrl?: string;
}

const VAULT_STORAGE_KEY = 'tdo_cut_ai_vault_v1';

export function loadAiVaultConfig(): AiVaultConfig {
  const defaults: AiVaultConfig = {
    activeProvider: 'gemini',
    keys: {},
    models: {},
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
      rawModels.gemini = normalizeGeminiModelId(rawModels.gemini) || 'gemini-3.8-flash';
    }
    return {
      activeProvider: parsed?.activeProvider || 'gemini',
      keys: parsed?.keys && typeof parsed.keys === 'object' ? parsed.keys : {},
      models: rawModels,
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

export function maskApiKey(key?: string): string {
  const clean = (key || '').trim();
  if (!clean) return 'Chưa gắn key';
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export type TimelineToolName =
  | 'split_clip'
  | 'trim_clip'
  | 'delete_clips'
  | 'move_clip'
  | 'add_text'
  | 'add_effect'
  | 'add_keyframe'
  | 'add_motif'
  | 'set_audio'
  | 'add_tack';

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
}

/**
 * Executes a single structured timeline mutation tool cleanly on immutable clips + tacks state.
 */
export function executeTimelineToolCall(
  clips: TimelineClip[],
  tacks: TimelineTack[],
  call: TimelineToolCall
): { clips: TimelineClip[]; tacks: TimelineTack[]; log: string } {
  const args = call.args || {};

  if (call.tool === 'split_clip') {
    const timeSec = Number(args.timeSec ?? 0);
    if (!Number.isFinite(timeSec) || timeSec <= 0) {
      return { clips, tacks, log: `split_clip skipped (invalid time ${timeSec})` };
    }
    const targetClipId = args.clipId ? String(args.clipId) : null;
    const splitRes = splitClipAtPlayhead(clips, timeSec, targetClipId);
    return {
      clips: splitRes.clips || clips,
      tacks,
      log: `split_clip @ ${timeSec.toFixed(2)}s (${splitRes.splitCount} cut)`,
    };
  }

  if (call.tool === 'trim_clip') {
    const clipId = String(args.clipId || '');
    const next = clips.map((c) => {
      if (c.id !== clipId) return c;
      const nextDur =
        typeof args.duration === 'number' && args.duration >= 0.2
          ? Number(args.duration.toFixed(2))
          : c.duration;
      const nextStart =
        typeof args.startTime === 'number' && args.startTime >= 0
          ? Number(args.startTime.toFixed(2))
          : c.startTime;
      const nextSrcIn =
        typeof args.sourceIn === 'number' && args.sourceIn >= 0
          ? Number(args.sourceIn.toFixed(2))
          : c.sourceIn;
      return { ...c, startTime: nextStart, duration: nextDur, sourceIn: nextSrcIn };
    });
    return { clips: next, tacks, log: `trim_clip ${clipId}` };
  }

  if (call.tool === 'delete_clips') {
    const ids = new Set(Array.isArray(args.clipIds) ? args.clipIds.map(String) : []);
    if (args.clipId) ids.add(String(args.clipId));
    const filtered = clips.filter((c) => !ids.has(c.id));
    const packed = args.closeGaps !== false ? packTrackClipsContiguously(filtered, 0) : filtered;
    return { clips: packed, tacks, log: `delete_clips (${ids.size} items)` };
  }

  if (call.tool === 'move_clip') {
    const clipId = String(args.clipId || '');
    const nextStart = Math.max(0, Number(args.startTime ?? 0));
    const nextTrack =
      typeof args.trackIndex === 'number' ? Math.max(0, Math.min(7, args.trackIndex)) : undefined;
    const next = clips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            startTime: Number(nextStart.toFixed(2)),
            trackIndex: (nextTrack ?? c.trackIndex) as any,
          }
        : c
    );
    return { clips: next, tacks, log: `move_clip ${clipId} -> ${nextStart.toFixed(2)}s` };
  }

  if (call.tool === 'add_text') {
    const text = String(args.text || 'Tiêu đề AI').trim();
    const startTime = Math.max(0, Number(args.startTime ?? 0));
    const duration = Math.max(0.5, Number(args.duration ?? 3.5));
    const newClip = createDefaultClip({
      id: `ai-txt-${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: text.slice(0, 28),
      trackIndex: 2,
      startTime,
      duration,
      subtitleText: text,
      fontFamily: String(args.fontFamily || '"Plus Jakarta Sans", sans-serif'),
      fontSize: Number(args.fontSize ?? 32),
      textColor: String(args.textColor || '#FFFFFF'),
      textStrokeColor: String(args.textStrokeColor || '#000000'),
      textStrokeWidth: 3,
      textBgColor: args.textBgColor ? String(args.textBgColor) : undefined,
      colorHex: '#A45A49',
    });
    return {
      clips: [...clips, newClip],
      tacks,
      log: `add_text "${text.slice(0, 20)}" @ ${startTime.toFixed(1)}s`,
    };
  }

  if (call.tool === 'add_effect') {
    const clipId = String(args.clipId || clips.find((c) => c.trackIndex === 0)?.id || '');
    const next = clips.map((c) => {
      if (c.id !== clipId) return c;
      return {
        ...c,
        ...(args.visualEffect ? { visualEffect: args.visualEffect as VisualEffectType } : {}),
        ...(args.filterPreset ? { filterPreset: args.filterPreset as FilterPresetType } : {}),
        ...(args.transitionType
          ? { transitionType: args.transitionType as TransitionPresetType, transitionDuration: 0.6 }
          : {}),
      };
    });
    return { clips: next, tacks, log: `add_effect on ${clipId}` };
  }

  if (call.tool === 'add_keyframe') {
    const clipId = String(args.clipId || clips.find((c) => c.trackIndex === 0)?.id || '');
    const relTimeSec = Math.max(0, Number(args.relTimeSec ?? 0));
    const property = String(args.property || 'scale') as any;
    const value = Number(args.value ?? 100);
    const next = clips.map((c) =>
      c.id === clipId ? upsertKeyframePropertyAtTime(c, property, value, relTimeSec) : c
    );
    return { clips: next, tacks, log: `add_keyframe ${property}=${value} @ +${relTimeSec}s` };
  }

  if (call.tool === 'add_motif') {
    const presetId = (args.presetId || 'lower_third') as MotifPresetId;
    const presetMeta = MOTIF_PRESET_CATALOG.find((p) => p.id === presetId) || MOTIF_PRESET_CATALOG[0];
    const startTime = Math.max(0, Number(args.startTime ?? 0));
    const duration = Math.max(0.8, Number(args.duration ?? presetMeta.defaultDurationSec));
    const title = String(args.title || presetMeta.defaultTitle);
    const subtitle = args.subtitle !== undefined ? String(args.subtitle) : presetMeta.defaultSubtitle;
    const accentColor = String(args.accentColor || presetMeta.defaultAccent);

    const motifClip = createDefaultClip({
      id: `ai-motif-${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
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
    const clipId = String(args.clipId || clips.find((c) => c.trackIndex === 1 || c.trackIndex === 0)?.id || '');
    const next = clips.map((c) => {
      if (c.id !== clipId) return c;
      return {
        ...c,
        ...(typeof args.volume === 'number' ? { volume: Math.max(0, Math.min(200, args.volume)) } : {}),
        ...(typeof args.muted === 'boolean' ? { muted: args.muted } : {}),
        ...(typeof args.normalizeLoudness === 'boolean' ? { normalizeLoudness: args.normalizeLoudness } : {}),
        ...(typeof args.fadeIn === 'number' ? { fadeIn: Math.max(0, Math.min(5, args.fadeIn)) } : {}),
        ...(typeof args.fadeOut === 'number' ? { fadeOut: Math.max(0, Math.min(5, args.fadeOut)) } : {}),
      };
    });
    return { clips: next, tacks, log: `set_audio on ${clipId}` };
  }

  if (call.tool === 'add_tack') {
    const newTack: TimelineTack = {
      id: `tack_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      startTime: Math.max(0, Number(args.startTime ?? 0)),
      endTime: typeof args.endTime === 'number' ? Math.max(0, args.endTime) : undefined,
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

  return { clips, tacks, log: `Unknown tool: ${String(call.tool)}` };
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

  for (const call of toolCalls) {
    const res = executeTimelineToolCall(workingClips, workingTacks, call);
    workingClips = res.clips;
    workingTacks = res.tacks;
    logs.push(res.log);
  }

  const diff = computeTimelineDiff(baselineClips, workingClips);
  return {
    replyText,
    providerUsed,
    toolCalls,
    logs,
    proposedClips: workingClips,
    addedTacks: workingTacks.slice(baselineTacks.length),
    diff,
  };
}

/**
 * Deterministic smart local planner (works offline / without API key so AI Agent tab is immediately useful).
 */
export function planTimelineEditsOffline(
  prompt: string,
  clips: TimelineClip[],
  playheadSec: number = 0
): { replyText: string; toolCalls: TimelineToolCall[] } {
  const lower = prompt.toLowerCase();
  const toolCalls: TimelineToolCall[] = [];
  const primaryClip = clips.find((c) => c.trackIndex === 0);
  const totalDur = clips.reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

  if (lower.includes('đếm ngược') || lower.includes('countdown')) {
    toolCalls.push({
      tool: 'add_motif',
      args: {
        presetId: 'countdown',
        startTime: playheadSec,
        duration: 5,
        title: 'BẮT ĐẦU SAU',
        accentColor: '#00CAE0',
        position: 'center',
      },
    });
  }

  if (lower.includes('lower') || lower.includes('bảng tên') || lower.includes('giới thiệu')) {
    toolCalls.push({
      tool: 'add_motif',
      args: {
        presetId: 'lower_third',
        startTime: playheadSec,
        duration: 4.5,
        title: 'TDO-CUT DIRECTOR',
        subtitle: 'Editor & Creative Producer',
        accentColor: '#00CAE0',
        position: 'bottom',
      },
    });
  }

  if (lower.includes('ticker') || lower.includes('chữ chạy') || lower.includes('tin nóng')) {
    toolCalls.push({
      tool: 'add_motif',
      args: {
        presetId: 'breaking_ticker',
        startTime: 0,
        duration: Math.max(6, totalDur || 8),
        title: 'TIN NÓNG 24H',
        subtitle: 'Theo dõi kênh để cập nhật những video mới nhất ngay hôm nay!',
        accentColor: '#EF4444',
        position: 'bottom',
      },
    });
  }

  if (lower.includes('cắt') || lower.includes('split') || lower.includes('trim')) {
    if (primaryClip && primaryClip.duration > 3) {
      const cutAt = playheadSec > primaryClip.startTime + 0.5 && playheadSec < primaryClip.startTime + primaryClip.duration - 0.5
        ? playheadSec
        : Number((primaryClip.startTime + primaryClip.duration * 0.5).toFixed(2));
      toolCalls.push({
        tool: 'split_clip',
        args: { timeSec: cutAt, trackIndex: 0 },
      });
      toolCalls.push({
        tool: 'add_tack',
        args: {
          startTime: cutAt,
          title: 'Đề xuất điểm cắt nhịp',
          comment: `Đã tách clip "${primaryClip.name}" tại ${cutAt.toFixed(1)}s để tăng nhịp độ dựng.`,
          suggestedAction: 'Approve Timeline Diff nếu thấy mượt',
        },
      });
    }
  }

  if (lower.includes('chữ') || lower.includes('hook') || lower.includes('tiêu đề') || lower.includes('text')) {
    toolCalls.push({
      tool: 'add_text',
      args: {
        text: 'XEM ĐẾN CUỐI NHÉ 🔥',
        startTime: 0,
        duration: 3.5,
        fontSize: 36,
        textColor: '#FDE047',
        textBgColor: 'rgba(15, 23, 42, 0.78)',
      },
    });
  }

  if (lower.includes('zoom') || lower.includes('keyframe') || lower.includes('màu') || lower.includes('filter')) {
    if (primaryClip) {
      toolCalls.push({
        tool: 'add_effect',
        args: { clipId: primaryClip.id, filterPreset: 'vivid' },
      });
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

  // Always offer an intelligent Tack audit when reviewing or when no explicit command matched
  if (toolCalls.length === 0) {
    if (primaryClip) {
      toolCalls.push({
        tool: 'add_tack',
        args: {
          startTime: Number((primaryClip.startTime + Math.min(2, primaryClip.duration * 0.25)).toFixed(2)),
          title: 'Gợi ý tối ưu mở đầu 3s',
          comment:
            'Đoạn mở đầu nên thêm Hook Text + zoom nhẹ 100% → 110% để giữ chân người xem tốt hơn.',
          clipId: primaryClip.id,
        },
      });
      toolCalls.push({
        tool: 'add_motif',
        args: {
          presetId: 'progress_bar',
          startTime: 0,
          duration: Math.max(4, primaryClip.duration),
          title: 'TIẾN ĐỘ VIDEO',
          accentColor: '#00CAE0',
          position: 'top',
        },
      });
    } else {
      toolCalls.push({
        tool: 'add_text',
        args: {
          text: prompt.slice(0, 48) || 'TIÊU ĐỀ MỞ ĐẦU',
          startTime: playheadSec,
          duration: 4.0,
        },
      });
    }
  }

  return {
    replyText: `Đã phân tích Timeline (${clips.length} clip) và tạo ${toolCalls.length} thao tác đề xuất. Hãy xem bảng Timeline Diff / Tacks bên dưới để Approve hoặc Revert!`,
    toolCalls,
  };
}

function buildTimelineSummaryForPrompt(clips: TimelineClip[], tacks: TimelineTack[]): string {
  const briefClips = clips.slice(0, 40).map((c) => ({
    id: c.id,
    name: c.name,
    trackIndex: c.trackIndex,
    startTime: c.startTime,
    duration: c.duration,
    subtitleText: c.subtitleText,
    filterPreset: c.filterPreset,
    visualEffect: c.visualEffect,
    volume: c.volume,
    muted: c.muted,
    motifPreset: c.motifConfig?.presetId,
  }));
  return JSON.stringify({ clipCount: clips.length, clips: briefClips, tacksCount: tacks.length });
}

function parseJsonToolResponse(rawText: string): { replyText: string; toolCalls: TimelineToolCall[] } {
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { replyText: rawText.trim(), toolCalls: [] };
  }
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const toolCalls: TimelineToolCall[] = Array.isArray(parsed?.toolCalls)
      ? parsed.toolCalls
          .filter((tc: any) => tc && typeof tc.tool === 'string')
          .map((tc: any) => ({ tool: tc.tool as TimelineToolName, args: tc.args || {} }))
      : [];
    return {
      replyText: String(parsed?.replyText || parsed?.message || 'Đã chuẩn bị đề xuất chỉnh sửa Timeline.'),
      toolCalls,
    };
  } catch {
    return { replyText: rawText.trim(), toolCalls: [] };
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
  if (/^gemini-3\.8/i.test(modelId)) score += 120;
  else if (/^gemini-3\.5/i.test(modelId)) score += 110;
  else if (/^gemini-3/i.test(modelId)) score += 100;
  else if (/^gemini-2\.5/i.test(modelId)) score += 60;
  else if (/^gemini-/i.test(modelId)) score += 20;

  if (/flash/i.test(modelId)) score += 50;
  if (!/lite/i.test(modelId)) score += 10;
  if (/preview|exp/i.test(modelId)) score -= 5;
  return score;
}

/**
 * Discovers active Gemini models supporting generateContent for the given API key
 * via GET /v1beta/models, preferring Gemini 3.x and Flash variants.
 */
export async function discoverLiveGeminiModels(apiKey: string): Promise<string[]> {
  const cleanKey = (apiKey || '').trim();
  if (!cleanKey) return [];
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(12000),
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
        if (/embedding|imagen|veo|tts|aqa|bison|gecko/i.test(id)) return false;
        return true;
      })
      .map((m: any) => String(m.name).trim().replace(/^models\//i, ''));

    return Array.from(new Set<string>(names)).sort(
      (a, b) => scoreDiscoveredGeminiModel(b) - scoreDiscoveredGeminiModel(a)
    );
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
    const startModel = normalizeGeminiModelId(requestedModel) || 'gemini-3.8-flash';
    const candidates = Array.from(new Set([startModel, ...GEMINI_MODEL_CASCADE]));
    let primaryError = '';
    let lastError = 'Không thể kết nối Gemini API';
    let saw404 = false;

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
        signal: AbortSignal.timeout(15000),
      });
      const data: any = await resp.json().catch(() => null);
      return { resp, data };
    };

    for (let i = 0; i < candidates.length; i++) {
      const candidateModel = candidates[i];
      try {
        const { resp, data } = await tryGeminiPing(candidateModel);
        if (resp.ok) {
          return {
            ok: true,
            workingModel: candidateModel,
            message: `OK (${candidateModel})`,
          };
        }
        const apiMsg = data?.error?.message || '';
        const errMsg = `Gemini HTTP ${resp.status}${apiMsg ? `: ${apiMsg}` : ''}`;
        if (!primaryError) primaryError = errMsg;
        lastError = errMsg;
        if (resp.status === 404) saw404 = true;
        if (resp.status === 404 || resp.status === 429 || resp.status === 503) {
          continue;
        }
        return { ok: false, message: primaryError || lastError };
      } catch (err: any) {
        const netMsg = err?.message || 'Lỗi mạng khi gọi Gemini API';
        if (!primaryError) primaryError = netMsg;
        lastError = netMsg;
      }
    }

    if (saw404) {
      const discoveredModels = await discoverLiveGeminiModels(cleanKey);
      const rescueCandidates = discoveredModels.filter((m) => !candidates.includes(m)).slice(0, 4);
      for (const rescueModel of rescueCandidates) {
        try {
          const { resp, data } = await tryGeminiPing(rescueModel);
          if (resp.ok) {
            return {
              ok: true,
              workingModel: rescueModel,
              discoveredModels,
              message: `OK (${rescueModel})`,
            };
          }
          const apiMsg = data?.error?.message || '';
          const errMsg = `Gemini HTTP ${resp.status}${apiMsg ? `: ${apiMsg}` : ''}`;
          if (!primaryError) primaryError = errMsg;
          lastError = errMsg;
          if (resp.status !== 404 && resp.status !== 429 && resp.status !== 503) {
            return {
              ok: false,
              discoveredModels,
              message: primaryError || lastError,
            };
          }
        } catch (err: any) {
          lastError = err?.message || lastError;
        }
      }
      return {
        ok: false,
        ...(discoveredModels.length > 0 ? { discoveredModels } : {}),
        message: primaryError || lastError,
      };
    }

    return { ok: false, message: primaryError || lastError };
  }

  const baseUrl = (provider === 'custom' ? customBaseUrl : providerMeta.defaultBaseUrl) || providerMeta.defaultBaseUrl;
  const shouldUseProxy = provider === 'anthropic' || (typeof window !== 'undefined' && Boolean(cleanKey));

  if (shouldUseProxy) {
    try {
      const proxyResp = await fetch('/api/ai-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: cleanKey,
          model: requestedModel,
          baseUrl,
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
        if (provider === 'anthropic' || pj !== null) {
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
  playheadSec: number = 0
): Promise<AgentProposalResult> {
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

  const systemInstruction = `You are the TDO-CUT Timeline Agent (inspired by WeftCut MCP).
You control the user's multi-track video timeline with real tools.
Given the user's request and current timeline state JSON, respond ONLY with valid JSON:
{
  "replyText": "concise Vietnamese response explaining proposed edits",
  "toolCalls": [
    { "tool": "split_clip"|"trim_clip"|"delete_clips"|"move_clip"|"add_text"|"add_effect"|"add_keyframe"|"add_motif"|"set_audio"|"add_tack", "args": { ... } }
  ]
}
Available Motif presets: countdown, lower_third, breaking_ticker, progress_bar, audio_visualizer, kpi_card.
Timeline playhead is at ${playheadSec.toFixed(2)}s.
Current timeline: ${buildTimelineSummaryForPrompt(clips, tacks)}`;

  try {
    if (provider === 'gemini') {
      const candidates = Array.from(new Set([model, ...GEMINI_MODEL_CASCADE]));
      let primaryError = '';
      let lastGeminiError = 'Gemini API error';
      let saw404 = false;

      const callGeminiAgent = async (candidateModel: string) => {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          candidateModel
        )}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `${systemInstruction}\n\nUser request: ${prompt}` }] }],
            generationConfig: { temperature: 0.25, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(25000),
        });
        const data: any = await resp.json().catch(() => null);
        return { resp, data };
      };

      for (let i = 0; i < candidates.length; i++) {
        const candidateModel = candidates[i];
        const { resp, data } = await callGeminiAgent(candidateModel);
        if (!resp.ok) {
          const apiMsg = data?.error?.message || '';
          const errMsg = `Gemini HTTP ${resp.status}${apiMsg ? `: ${apiMsg}` : ''}`;
          if (!primaryError) primaryError = errMsg;
          lastGeminiError = errMsg;
          if (resp.status === 404) saw404 = true;
          if (resp.status === 404 || resp.status === 429 || resp.status === 503) {
            continue;
          }
          throw new Error(primaryError || lastGeminiError);
        }
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = parseJsonToolResponse(rawText);
        return executeAgentToolPlan(clips, tacks, parsed.toolCalls, parsed.replyText, `Gemini (${candidateModel})`);
      }

      if (saw404) {
        const discoveredModels = await discoverLiveGeminiModels(apiKey);
        const rescueCandidates = discoveredModels.filter((m) => !candidates.includes(m)).slice(0, 4);
        for (const rescueModel of rescueCandidates) {
          const { resp, data } = await callGeminiAgent(rescueModel);
          if (!resp.ok) {
            const apiMsg = data?.error?.message || '';
            const errMsg = `Gemini HTTP ${resp.status}${apiMsg ? `: ${apiMsg}` : ''}`;
            if (!primaryError) primaryError = errMsg;
            lastGeminiError = errMsg;
            if (resp.status === 404 || resp.status === 429 || resp.status === 503) {
              continue;
            }
            throw new Error(primaryError || lastGeminiError);
          }
          const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = parseJsonToolResponse(rawText);
          return executeAgentToolPlan(clips, tacks, parsed.toolCalls, parsed.replyText, `Gemini (${rescueModel})`);
        }
      }

      throw new Error(primaryError || lastGeminiError);
    }

    // Use /api/ai-proxy for Anthropic / OpenAI / Groq / OpenRouter (avoids browser CORS issues with Claude)
    const useProxy = provider === 'anthropic' || (typeof window !== 'undefined' && Boolean(apiKey));
    if (useProxy) {
      let proxyResp: Response | null = null;
      let pj: any = null;
      try {
        proxyResp = await fetch('/api/ai-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            apiKey,
            model,
            baseUrl: provider === 'custom' ? vault.customBaseUrl : providerMeta.defaultBaseUrl,
            systemPrompt: systemInstruction,
            userPrompt: prompt,
          }),
          signal: AbortSignal.timeout(25000),
        });
        pj = await proxyResp.json().catch(() => null);
      } catch (proxyNetErr: any) {
        if (provider === 'anthropic') {
          throw new Error(proxyNetErr?.message || 'Anthropic proxy unreachable');
        }
      }

      if (proxyResp) {
        if (proxyResp.ok && pj?.ok && pj.text) {
          const parsed = parseJsonToolResponse(pj.text);
          return executeAgentToolPlan(clips, tacks, parsed.toolCalls, parsed.replyText, `${provider} (${model})`);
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
      signal: AbortSignal.timeout(25000),
    });
    const dj: any = await directResp.json().catch(() => null);
    if (!directResp.ok) {
      throw new Error(dj?.error?.message || `API HTTP ${directResp.status}`);
    }
    const content = dj?.choices?.[0]?.message?.content || '';
    const parsed = parseJsonToolResponse(content);
    return executeAgentToolPlan(clips, tacks, parsed.toolCalls, parsed.replyText, `${provider} (${model})`);
  } catch (err: any) {
    const fallback = planTimelineEditsOffline(prompt, clips, playheadSec);
    return executeAgentToolPlan(
      clips,
      tacks,
      fallback.toolCalls,
      `⚠️ Kết nối ${provider} lỗi (${err?.message || 'network'}), đã chuyển sang Local Director:\n${fallback.replyText}`,
      `${provider} -> Local Fallback`
    );
  }
}
