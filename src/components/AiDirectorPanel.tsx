/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { TimelineClip } from '../utils/timelineEngine';
import {
  AI_PROVIDER_CATALOG,
  GEMINI_3_MODELS,
  GEMINI_4_MODELS,
  GEMINI_LIVE_MODELS,
  GEMINI_MODEL_CATALOG_INFO,
  executeAgentToolPlan,
  generateAiImage,
  loadAiVaultConfig,
  maskApiKey,
  normalizeGeminiModelId,
  runAiDirectorAgent,
  saveAiVaultConfig,
  testAiProviderConnection,
  type AiCaptionRequestOptions,
  type AiImageGenerationResult,
  type AiProviderId,
  type AiVaultConfig,
} from '../utils/aiAgentEngine';

const GEMINI_MODEL_LABELS: Record<string, string> = {
  'gemini-4-hydrogen': 'Gemini 4 Hydrogen — Cân bằng (Mặc định)',
  'gemini-4-neon': 'Gemini 4 Neon — Tốc độ & Sáng tạo',
  'gemini-4-carbon': 'Gemini 4 Carbon — Chuyên sâu & Đa tác vụ',
  'gemini-3.8-flash': 'Gemini 3.8 Flash — Flash mới nhất',
  'gemini-3.7-flash': 'Gemini 3.7 Flash — Nhanh & Ổn định',
  'gemini-3.6-flash': 'Gemini 3.6 Flash — Flash 3.6',
  'gemini-3.5-flash': 'Gemini 3.5 Flash — Tiêu chuẩn',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite — Nhẹ & Tiết kiệm',
  'gemini-3.1-pro': 'Gemini 3.1 Pro — Suy luận chuyên sâu',
  'gemini-3.1-flash-lite': 'Gemini 3.1 Flash Lite — Siêu nhẹ',
  'gemini-2.5-flash': 'Gemini 2.5 Flash — Nhanh & Ổn định',
  'gemini-2.5-flash-lite': 'Gemini 2.5 Flash Lite — Siêu nhẹ',
  'gemini-2.5-pro': 'Gemini 2.5 Pro — Suy luận chuyên sâu',
  'gemini-4-live': 'Gemini 4 Live — WebSocket (Unlimited)',
  'gemini-3.8-live': 'Gemini 3.8 Live — WebSocket (Unlimited)',
  'gemini-3-flash-live': 'Gemini 3 Flash Live — WebSocket (Unlimited)',
  'gemini-transcribe-live-1': 'Gemini Transcribe Live 1 — Audio WebSocket',
  'gemini-4-live-translate': 'Gemini 4 Live Translate — Dịch WebSocket',
  'gemini-2.5-flash-native-audio-preview-12-2025': 'Gemini 2.5 Native Audio Dialog (Unlimited)',
};

function isRetiredGeminiOption(modelId: string): boolean {
  const id = String(modelId || '').trim().replace(/^models\//i, '');
  return (
    !id ||
    /^gemini-(?:2\.0|1\.5|1\.0)-/i.test(id) ||
    /^gemini-pro$/i.test(id) ||
    /^gemini-4-argon(?:$|[-_])/i.test(id)
  );
}

interface AiDirectorPanelProps {
  isOpen: boolean;
  onClose: () => void;
  clips: TimelineClip[];
  playheadSec: number;
  onCommitTimelineClips: (
    nextClipsOrUpdater: TimelineClip[] | ((prev: TimelineClip[]) => TimelineClip[]),
    label?: string
  ) => void;
  onChangeAspectRatio?: (ratio: '16:9' | '9:16' | '1:1' | '4:3' | 'original') => void;
  onRunAutoCaptions?: (
    options?: AiCaptionRequestOptions
  ) =>
    | Promise<{
        ok?: boolean;
        count?: number;
        engineUsed?: string;
        bilingual?: boolean;
        error?: string;
      } | void>
    | void;
  onInsertGeneratedImage?: (dataUrl: string, name: string) => void;
  onRemoveSilence?: () => Promise<void> | void;
  onGenerateContactSheet?: () => Promise<{ dataUrl: string; engine: string; totalDurationSec: number; frameTimestampsSec: number[] } | null>;
  onJumpToTime?: (sec: number) => void;
  projectAspectRatio?: string;
  language?: 'vi' | 'en';
  themeMode?: 'dark' | 'light';
  isAuthenticated?: boolean;
  onRequireAuth?: () => void;
  projectKey?: string;
  userScopeKey?: string;
  sessionEpoch?: number;
}

interface ChatLogItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  provider?: string;
  logs?: string[];
}

export const AiDirectorPanel: React.FC<AiDirectorPanelProps> = ({
  isOpen,
  onClose,
  clips,
  playheadSec,
  onCommitTimelineClips,
  onChangeAspectRatio,
  onRunAutoCaptions,
  onInsertGeneratedImage,
  onRemoveSilence,
  onGenerateContactSheet,
  onJumpToTime,
  projectAspectRatio = '9:16',
  language = 'vi',
  themeMode = 'dark',
  isAuthenticated = true,
  onRequireAuth,
  projectKey = 'default',
  userScopeKey = 'guest',
  sessionEpoch = 0,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [tab, setTab] = useState<'agent' | 'image' | 'keys'>('agent');
  const [promptInput, setPromptInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [runningStatusText, setRunningStatusText] = useState('');
  const makeInitialWelcomeItem = (en: boolean): ChatLogItem => ({
    id: `welcome-${Date.now()}`,
    role: 'assistant',
    text: en
      ? 'TDOCUT AI ready. Ask anything (hooks, scripts, editing advice), command direct timeline edits (cut, speed, color, audio), or generate AI images in the Image tab.'
      : 'TDOCUT AI đã sẵn sàng! Bạn có thể trò chuyện viết hook/kịch bản, ra lệnh chỉnh sửa video trực tiếp lên Timeline (cắt đoạn, đổi tốc độ, chỉnh màu, tắt tiếng, đổi tỷ lệ), hoặc tạo ảnh ở tab Tạo ảnh.',
    provider: 'TDOCUT AI',
  });
  const effectiveUserScope = isAuthenticated ? (userScopeKey || 'signed') : 'guest';
  // Keep chat history alive across 'blank' -> saved activeProjectId transitions in the same session
  const sessionProjectKeyRef = useRef<string>(projectKey || 'default');
  if (projectKey && projectKey !== 'blank') {
    sessionProjectKeyRef.current = projectKey;
  }
  const chatStorageKey = `tdocut_ai_chat_v1:${effectiveUserScope}:${sessionProjectKeyRef.current}`;
  const prevStorageKeyRef = useRef<string>(chatStorageKey);
  const imageHistoryStorageKey = `tdocut_ai_image_history_v1:${effectiveUserScope}`;
  const [chatHistory, setChatHistory] = useState<ChatLogItem[]>(() => {
    if (!isAuthenticated) return [makeInitialWelcomeItem(isEn)];
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(chatStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(-30);
        }
      } catch {
        // Fallback to welcome item
      }
    }
    return [makeInitialWelcomeItem(isEn)];
  });
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const agentAbortRef = useRef<AbortController | null>(null);
  const requestEpochRef = useRef(0);
  const loadedStorageKeyRef = useRef<string>(chatStorageKey);
  const loadedImageStorageKeyRef = useRef<string>(imageHistoryStorageKey);
  const keyNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isAuthenticated || typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    if (loadedStorageKeyRef.current !== chatStorageKey) return;
    try {
      localStorage.setItem(chatStorageKey, JSON.stringify(chatHistory.slice(-30)));
    } catch {
      // Ignore storage quota errors
    }
  }, [chatHistory, chatStorageKey, isAuthenticated]);

  // Abort inflight AI requests and reset transient UI only when switching to a genuinely different project/user
  useEffect(() => {
    const prevKey = prevStorageKeyRef.current;
    prevStorageKeyRef.current = chatStorageKey;
    const isBlankPromotion =
      prevKey.startsWith(`tdocut_ai_chat_v1:${effectiveUserScope}:blank`) &&
      !chatStorageKey.endsWith(':blank');
    if (isBlankPromotion) {
      loadedStorageKeyRef.current = chatStorageKey;
      try {
        if (isAuthenticated && typeof localStorage !== 'undefined') {
          localStorage.setItem(chatStorageKey, JSON.stringify(chatHistory.slice(-30)));
        }
      } catch {
        // Ignore storage errors
      }
      return;
    }
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    requestEpochRef.current += 1;
    setIsRunning(false);
    setPromptInput('');
    setImagePrompt('');
    setImageError(null);
    setIsGeneratingImage(false);
    setContactSheetPreview(null);
    setIsAnalyzingSheet(false);
    setIsRemovingSilence(false);
    setTestingProvider(null);
    setTestResults({});
    loadedStorageKeyRef.current = chatStorageKey;
    loadedImageStorageKeyRef.current = imageHistoryStorageKey;
    if (!isAuthenticated) {
      setGeneratedImages([]);
      setChatHistory([makeInitialWelcomeItem(isEn)]);
      return;
    }
    setGeneratedImages(loadStoredAiImages(imageHistoryStorageKey));
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(chatStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setChatHistory(parsed.slice(-30));
            return;
          }
        }
      } catch {
        // Ignore parse failure
      }
    }
    setChatHistory([makeInitialWelcomeItem(isEn)]);
  }, [chatStorageKey, imageHistoryStorageKey, sessionEpoch, isAuthenticated]);

  useEffect(() => {
    return () => {
      agentAbortRef.current?.abort();
      if (keyNoticeTimerRef.current !== null) {
        window.clearTimeout(keyNoticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleClearChatHistory = () => {
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    setIsRunning(false);
    setChatHistory([makeInitialWelcomeItem(isEn)]);
    setPromptInput('');
    try {
      localStorage.removeItem(chatStorageKey);
    } catch {
      // Ignore
    }
  };

  // Vault state
  const [vault, setVault] = useState<AiVaultConfig>(() => loadAiVaultConfig());
  const vaultRef = useRef<AiVaultConfig>(vault);
  vaultRef.current = vault;
  const [keySaveNotice, setKeySaveNotice] = useState<string | null>(null);
  const [testingProvider, setTestingProvider] = useState<AiProviderId | null>(null);
  const [testResults, setTestResults] = useState<
    Partial<Record<AiProviderId, { ok: boolean; message: string; workingModel?: string }>>
  >({});

  const commitVault = (next: AiVaultConfig) => {
    setVault(next);
    saveAiVaultConfig(next);
  };

  const handleTestProviderKey = async (providerId: AiProviderId) => {
    if (testingProvider) return;
    const meta = AI_PROVIDER_CATALOG.find((item) => item.id === providerId);
    const apiKey = (vault.keys[providerId] || '').trim();
    const rawStoredModel = vault.models[providerId];
    const currentModel =
      providerId === 'gemini'
        ? normalizeGeminiModelId(rawStoredModel) || meta?.defaultModel
        : rawStoredModel || meta?.defaultModel;
    const epochAtStart = requestEpochRef.current;
    const testedKey = apiKey;
    setTestingProvider(providerId);
    setTestResults((prev) => {
      const next = { ...prev };
      delete next[providerId];
      return next;
    });
    try {
      const res = await testAiProviderConnection(
        providerId,
        apiKey,
        currentModel,
        vault.customBaseUrl
      );
      if (requestEpochRef.current !== epochAtStart) return;
      const incomingGemini =
        providerId === 'gemini'
          ? [
              ...(Array.isArray(res.discoveredModels) ? res.discoveredModels : []),
              ...(res.ok && res.workingModel ? [res.workingModel] : []),
            ].filter((m) => Boolean(m) && !isRetiredGeminiOption(m))
          : [];
      const vaultUpdated = (res.ok && Boolean(res.workingModel)) || incomingGemini.length > 0;
      if (vaultUpdated) {
        // Only apply updates if the user did not clear/change the tested key while waiting
        setVault((prev) => {
          if ((prev.keys[providerId] || '').trim() !== testedKey) return prev;
          const nextWorking = {
            ...(prev.workingModels || {}),
            ...(res.ok && res.workingModel ? { [providerId]: res.workingModel } : {}),
          };
          const prevDisc = Array.isArray(prev.discoveredGeminiModels) ? prev.discoveredGeminiModels : [];
          const mergedDisc =
            providerId === 'gemini'
              ? Array.from(new Set([...incomingGemini, ...prevDisc]))
              : prev.discoveredGeminiModels;
          const nextVault: AiVaultConfig = {
            ...prev,
            workingModels: nextWorking,
            ...(providerId === 'gemini' ? { discoveredGeminiModels: mergedDisc } : {}),
          };
          saveAiVaultConfig(nextVault);
          return nextVault;
        });
      }

      const resolvedModel = res.workingModel || currentModel;
      if ((vaultRef.current.keys[providerId] || '').trim() !== testedKey) return;
      const displayMessage = res.ok
        ? resolvedModel !== currentModel
          ? res.message
          : isEn
          ? `✓ Working: ${resolvedModel}`
          : `✓ Hoạt động: ${resolvedModel}`
        : res.message;
      setTestResults((prev) => ({
        ...prev,
        [providerId]: {
          ok: res.ok,
          message: displayMessage,
          ...(res.ok && resolvedModel ? { workingModel: resolvedModel } : {}),
        },
      }));
    } finally {
      if (requestEpochRef.current === epochAtStart) {
        setTestingProvider(null);
      }
    }
  };

  // AI Image Studio state
type StoredGeneratedImage = AiImageGenerationResult & { id: string; prompt: string; ratio: string };

function loadStoredAiImages(storageKey: string): StoredGeneratedImage[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item: any) => item && typeof item.id === 'string' && typeof item.dataUrl === 'string'
    );
  } catch {
    return [];
  }
}

function saveStoredAiImages(storageKey: string, items: StoredGeneratedImage[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(storageKey);
      return;
    }
    localStorage.setItem(storageKey, JSON.stringify(items.slice(0, 8)));
  } catch {
    // Ignore localStorage quota exceeded for large base64 images
  }
}

  const normalizedDefaultRatio: '9:16' | '16:9' | '1:1' =
    projectAspectRatio === '16:9' || projectAspectRatio === '1:1' ? projectAspectRatio : '9:16';
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageAspectRatio, setImageAspectRatio] = useState<'9:16' | '16:9' | '1:1'>(normalizedDefaultRatio);
  const [imageStyle, setImageStyle] = useState('Cinematic');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [generatedImages, setGeneratedImages] = useState<StoredGeneratedImage[]>(() =>
    isAuthenticated ? loadStoredAiImages(imageHistoryStorageKey) : []
  );
  const [isAnalyzingSheet, setIsAnalyzingSheet] = useState(false);
  const [isRemovingSilence, setIsRemovingSilence] = useState(false);
  const [contactSheetError, setContactSheetError] = useState<string | null>(null);
  const [contactSheetPreview, setContactSheetPreview] = useState<{
    dataUrl: string;
    engine: string;
    totalDurationSec: number;
    frameTimestampsSec: number[];
  } | null>(null);

  const updateGeneratedImages = (updater: (prev: StoredGeneratedImage[]) => StoredGeneratedImage[]) => {
    setGeneratedImages((prev) => {
      const next = updater(prev);
      if (isAuthenticated && loadedImageStorageKeyRef.current === imageHistoryStorageKey) {
        saveStoredAiImages(imageHistoryStorageKey, next);
      }
      return next;
    });
  };

  useEffect(() => {
    setImageAspectRatio(normalizedDefaultRatio);
  }, [normalizedDefaultRatio]);

  useEffect(() => {
    if (tab === 'agent') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [chatHistory.length, isRunning, tab]);

  const handleGenerateAiImage = async () => {
    const clean = imagePrompt.trim();
    if (!clean || isGeneratingImage) return;
    const epochAtStart = requestEpochRef.current;
    setIsGeneratingImage(true);
    setImageError(null);
    try {
      const res = await generateAiImage({
        prompt: clean,
        aspectRatio: imageAspectRatio,
        style: imageStyle,
        vault,
      });
      if (requestEpochRef.current !== epochAtStart) return;
      if (res.ok && res.dataUrl) {
        updateGeneratedImages((prev) => [
          { id: `img_${Date.now()}`, prompt: clean, ratio: imageAspectRatio, ...res },
          ...prev.slice(0, 7),
        ]);
      } else {
        setImageError(
          res.note ||
            (isEn
              ? 'Image generation returned an empty result. Please check your API key or try a different prompt.'
              : 'Không tạo được ảnh AI (dữ liệu trả về trống). Vui lòng kiểm tra API key hoặc thử mô tả khác.')
        );
      }
    } catch (err) {
      if (requestEpochRef.current !== epochAtStart) return;
      setImageError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to generate image due to an unexpected error.'
          : 'Lỗi khi tạo ảnh AI. Vui lòng thử lại.'
      );
    } finally {
      if (requestEpochRef.current === epochAtStart) {
        setIsGeneratingImage(false);
      }
    }
  };

  if (!isOpen) return null;

  const handleRunPrompt = async (customPrompt?: string) => {
    const q = (customPrompt ?? promptInput).trim();
    if (!q || isRunning) return;
    agentAbortRef.current?.abort();
    const ac = new AbortController();
    agentAbortRef.current = ac;
    const capturedEpoch = requestEpochRef.current;
    const capturedGeminiKey = (vaultRef.current.keys?.gemini || '').trim();

    const capturedClips = clips;
    setPromptInput('');
    setChatHistory((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text: q }]);
    setIsRunning(true);

    try {
      const result = await runAiDirectorAgent(
        q,
        capturedClips,
        [],
        vault,
        playheadSec,
        chatHistory.map((m) => ({ role: m.role, text: m.text })),
        ac.signal
      );
      if (ac.signal.aborted || capturedEpoch !== requestEpochRef.current) {
        return;
      }
      const refreshedVault = loadAiVaultConfig();
      const geminiKeyStillSame =
        (refreshedVault.keys?.gemini || '').trim() === capturedGeminiKey &&
        (vaultRef.current.keys?.gemini || '').trim() === capturedGeminiKey;
      if (
        geminiKeyStillSame &&
        (refreshedVault.workingModels?.gemini !== vault.workingModels?.gemini ||
          (refreshedVault.discoveredGeminiModels?.length || 0) !== (vault.discoveredGeminiModels?.length || 0))
      ) {
        setVault((prev) => ({
          ...prev,
          workingModels: { ...(prev.workingModels || {}), ...(refreshedVault.workingModels || {}) },
          discoveredGeminiModels: refreshedVault.discoveredGeminiModels || prev.discoveredGeminiModels || [],
        }));
      }

      if (result.projectAction?.aspectRatio) {
        onChangeAspectRatio?.(result.projectAction.aspectRatio);
      }
      if (result.diff.hasChanges || result.toolCalls.some((tc) => tc.tool !== 'project_action')) {
        onCommitTimelineClips((latestClips) => {
          if (latestClips === capturedClips || result.toolCalls.length === 0) {
            return result.proposedClips;
          }
          return executeAgentToolPlan(latestClips, [], result.toolCalls, '', '').proposedClips;
        }, `tdocut-ai:${Date.now()}`);
      }

      let finalAssistantText = result.replyText;
      const finalLogs = [...result.logs];

      if (result.projectAction?.runAutoCaptions && onRunAutoCaptions) {
        const capOpts = result.projectAction.captionOptions;
        setRunningStatusText(
          isEn
            ? `Running Auto Captions${capOpts?.bilingual ? ' (Bilingual)' : ''}${
                capOpts?.engineMode ? ` [${capOpts.engineMode}]` : ''
              }...`
            : `Đang tạo phụ đề${capOpts?.bilingual ? ' song ngữ' : ''}${
                capOpts?.engineMode === 'cloud'
                  ? ' (Cloud REST)'
                  : capOpts?.engineMode === 'live'
                  ? ' (Live API)'
                  : capOpts?.engineMode === 'local'
                  ? ' (Whisper Local)'
                  : ''
              } lên Timeline...`
        );
        const capOutcome = await onRunAutoCaptions(capOpts);
        if (ac.signal.aborted || capturedEpoch !== requestEpochRef.current) {
          return;
        }
        if (capOutcome && capOutcome.ok === false) {
          finalAssistantText = isEn
            ? `Auto-captions did not complete: ${capOutcome.error || 'Unknown error'}`
            : `Tạo phụ đề chưa hoàn tất: ${capOutcome.error || 'Không xác định'}`;
          finalLogs.push(`autoCaptions failed: ${capOutcome.error || 'error'}`);
        } else if (capOutcome && capOutcome.ok === true) {
          const engLabel = capOutcome.engineUsed || capOpts?.engineMode || 'Auto';
          finalAssistantText = isEn
            ? `Generated ${capOutcome.count} caption clip(s)${
                capOutcome.bilingual ? ' with bilingual translation' : ''
              } via ${engLabel}.`
            : `Đã tạo xong ${capOutcome.count} câu phụ đề${
                capOutcome.bilingual ? ' song ngữ' : ''
              } lên Timeline (Engine: ${engLabel}).`;
          finalLogs.push(
            `autoCaptions completed (${capOutcome.count} clips, engine=${engLabel}, bilingual=${Boolean(
              capOutcome.bilingual
            )})`
          );
        }
      }

      setChatHistory((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: finalAssistantText,
          provider: result.providerUsed,
          logs: finalLogs,
        },
      ]);
    } catch (err) {
      if (ac.signal.aborted || capturedEpoch !== requestEpochRef.current) {
        return;
      }
      const errMsg = err instanceof Error ? err.message : String(err);
      setChatHistory((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: isEn
            ? `TDOCUT AI encountered an error: ${errMsg}`
            : `TDOCUT AI gặp lỗi khi xử lý: ${errMsg}`,
          provider: 'Error Recovery',
        },
      ]);
    } finally {
      if (agentAbortRef.current === ac) {
        agentAbortRef.current = null;
      }
      if (capturedEpoch === requestEpochRef.current) {
        setIsRunning(false);
        setRunningStatusText('');
      }
    }
  };

  const handleCancelRunningPrompt = () => {
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    setIsRunning(false);
    setRunningStatusText('');
    setChatHistory((prev) => [
      ...prev,
      {
        id: `cancel_${Date.now()}`,
        role: 'assistant',
        text: isEn ? 'Request cancelled.' : 'Đã dừng xử lý yêu cầu AI.',
        provider: 'Cancelled',
      },
    ]);
  };

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/40 z-[64] md:hidden"
      />
      <aside
        aria-label="TDOCUT AI"
        className={`fixed inset-y-0 right-0 md:static w-full sm:w-[min(100vw,24rem)] md:w-80 lg:w-96 shrink-0 border-l flex flex-col min-h-0 h-full text-xs select-text z-[65] md:z-40 shadow-2xl md:shadow-none ${
          isLight
          ? 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A]'
          : 'bg-[#14151C] border-[#282B38] text-[#E4E4E7]'
      }`}
    >
      {/* Header */}
      <div className={`px-3 py-2.5 border-b flex items-center justify-between ${
        isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#191B24] border-[#282B38]'
      }`}>
        <div className={`flex items-center gap-2 font-bold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
          <Bot className="w-4 h-4 text-[#00CAE0]" />
          <span>TDOCUT AI</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`p-1 rounded cursor-pointer ${
            isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
          }`}
          aria-label={isEn ? 'Close TDOCUT AI' : 'Đóng TDOCUT AI'}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className={`flex items-center overflow-x-auto scrollbar-none border-b text-[10px] ${
        isLight ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-[#252834] bg-[#121319]'
      }`}>
        {(
          [
            { id: 'agent', label: 'Chatbot', icon: Sparkles },
            { id: 'image', label: isEn ? 'Image' : 'Tạo ảnh', icon: ImageIcon },
            { id: 'keys', label: 'API Key', icon: KeyRound },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`shrink-0 flex-1 min-w-[58px] py-2 px-2 flex flex-col items-center justify-center gap-0.5 border-b-2 cursor-pointer transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#00CAE0] text-[#00CAE0] bg-[#00CAE0]/10 font-semibold'
                  : isLight
                  ? 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  : 'border-transparent text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Guest Lock Screen for AI Tools */}
      {!isAuthenticated && (
        <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#00CAE0]/15 border border-[#00CAE0]/40 flex items-center justify-center">
            <Bot className="w-5 h-5 text-[#00CAE0]" />
          </div>
          <div className={`text-sm font-bold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
            {isEn ? 'Sign in to unlock TDOCUT AI' : 'Đăng nhập để sử dụng TDOCUT AI'}
          </div>
          <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
            {isEn
              ? 'Guest mode restricts AI Chatbot, Image Generation, and Auto Captions. Sign in free with Google or Email OTP to unlock all AI tools and Neon Cloud Sync.'
              : 'Chế độ khách khóa tính năng Chatbot AI, Tạo ảnh AI và Phụ đề tự động. Đăng nhập miễn phí để mở khóa toàn bộ công cụ AI và đồng bộ Neon DB.'}
          </p>
          <button
            type="button"
            onClick={() => onRequireAuth?.()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs cursor-pointer transition-colors"
          >
            {isEn ? 'Sign In Free to Unlock AI' : 'Đăng nhập miễn phí để mở khóa AI'}
          </button>
        </div>
      )}

      {/* TAB 1: AI AGENT CHATBOT */}
      {isAuthenticated && tab === 'agent' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className={`px-3 py-2 border-b space-y-1.5 ${
            isLight ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-[#232632] bg-[#161822]'
          }`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-semibold uppercase tracking-wide ${
                isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'
              }`}>
                {isEn ? 'Quick Commands' : 'Gợi ý nhanh'}
              </span>
              <button
                type="button"
                onClick={handleClearChatHistory}
                disabled={isRunning || chatHistory.length <= 1}
                title={isEn ? 'Clear chat history' : 'Xóa lịch sử trò chuyện AI'}
                className={`px-2 py-0.5 rounded border text-[10px] flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                  isLight
                    ? 'bg-white hover:bg-rose-50 hover:text-rose-700 border-[#CBD5E1] text-[#64748B]'
                    : 'bg-[#222534] hover:bg-rose-500/20 hover:text-rose-300 border-[#303448] text-[#9CA3AF]'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>{isEn ? 'Clear history' : 'Xóa lịch sử'}</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {(isEn
                ? [
                    'Hello, what can you help with?',
                    'Split clip at playhead & slight zoom',
                    'Speed up 1.25x & cinematic grade',
                    'Cut 0s to 2s & sharpen',
                  ]
                : [
                    'Xin chào, bạn có thể làm gì?',
                    'Cắt đôi clip tại playhead & zoom nhẹ',
                    'Tăng tốc 1.25x & chỉnh màu điện ảnh',
                    'Cắt bỏ từ 0s đến 2s & làm nét',
                  ]
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleRunPrompt(chip)}
                  className={`px-2 py-0.5 rounded-full border text-[10px] cursor-pointer ${
                    isLight
                      ? 'bg-white hover:bg-[#ECFEFF] hover:text-[#0E7490] border-[#CBD5E1] text-[#334155]'
                      : 'bg-[#222534] hover:bg-[#00CAE0]/20 hover:text-[#00CAE0] border-[#303448] text-[#D4D4D8]'
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
            {(onRemoveSilence || onGenerateContactSheet) && (
              <div className={`flex flex-wrap gap-1.5 pt-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-white/10'}`}>
                {onRemoveSilence && (
                  <button
                    type="button"
                    disabled={isRunning || isRemovingSilence || clips.length === 0}
                    onClick={async () => {
                      if (isRemovingSilence) return;
                      const epochAtStart = requestEpochRef.current;
                      setIsRemovingSilence(true);
                      try {
                        await onRemoveSilence();
                      } catch {
                        // Errors are surfaced via studio toast in parent handler
                      } finally {
                        if (requestEpochRef.current === epochAtStart) {
                          setIsRemovingSilence(false);
                        }
                      }
                    }}
                    className={`px-2 py-1 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-40 ${
                      isLight
                        ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                        : 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    {isRemovingSilence
                      ? (isEn ? 'Cutting silence...' : 'Đang cắt...')
                      : (isEn ? '✂ Smart Silence Cut' : '✂ Cắt khoảng lặng')}
                  </button>
                )}
                {onGenerateContactSheet && (
                  <button
                    type="button"
                    disabled={isAnalyzingSheet || clips.length === 0}
                    onClick={async () => {
                      const epochAtStart = requestEpochRef.current;
                      setIsAnalyzingSheet(true);
                      setContactSheetError(null);
                      try {
                        const res = await onGenerateContactSheet();
                        if (requestEpochRef.current === epochAtStart) {
                          if (res) {
                            setContactSheetPreview(res);
                          } else {
                            setContactSheetError(
                              isEn
                                ? 'Could not generate contact sheet for current clips.'
                                : 'Không tạo được bảng khung hình cho clip hiện tại.'
                            );
                          }
                        }
                      } catch (sheetErr) {
                        if (requestEpochRef.current === epochAtStart) {
                          setContactSheetPreview(null);
                          setContactSheetError(
                            sheetErr instanceof Error
                              ? sheetErr.message
                              : isEn
                              ? 'Contact sheet analysis failed.'
                              : 'Lỗi quét bảng khung hình.'
                          );
                        }
                      } finally {
                        if (requestEpochRef.current === epochAtStart) {
                          setIsAnalyzingSheet(false);
                        }
                      }
                    }}
                    className={`px-2 py-1 rounded border text-[10px] font-semibold cursor-pointer disabled:opacity-40 ${
                      isLight
                        ? 'bg-cyan-50 border-cyan-300 text-cyan-800 hover:bg-cyan-100'
                        : 'bg-[#00CAE0]/10 border-[#00CAE0]/40 text-[#00CAE0] hover:bg-[#00CAE0]/20'
                    }`}
                  >
                    {isAnalyzingSheet
                      ? (isEn ? 'Scanning frames...' : 'Đang quét khung...')
                      : (isEn ? '🎞 Contact Sheet' : '🎞 Bảng khung hình')}
                  </button>
                )}
              </div>
            )}
            {contactSheetError && (
              <div
                className={`p-2 rounded-lg border text-[10.5px] flex items-center justify-between gap-2 ${
                  isLight
                    ? 'bg-rose-50 border-rose-300 text-rose-700'
                    : 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                }`}
              >
                <span>{contactSheetError}</span>
                <button
                  type="button"
                  onClick={() => setContactSheetError(null)}
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}
            {contactSheetPreview && (
              <div className={`p-2 rounded-lg border space-y-1.5 ${
                isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#0F1118] border-[#2C2F3E]'
              }`}>
                <div className="flex items-center justify-between text-[9.5px]">
                  <span className={`font-semibold font-mono truncate ${isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'}`}>
                    {contactSheetPreview.engine} · {contactSheetPreview.totalDurationSec.toFixed(1)}s
                  </span>
                  <button
                    type="button"
                    onClick={() => setContactSheetPreview(null)}
                    className={`cursor-pointer ${
                      isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    ✕
                  </button>
                </div>
                <img
                  src={contactSheetPreview.dataUrl}
                  alt="Video contact sheet"
                  className={`w-full rounded border object-contain ${isLight ? 'border-[#E2E8F0]' : 'border-white/10'}`}
                />
                {onJumpToTime && contactSheetPreview.frameTimestampsSec.length > 0 && (
                  <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
                    {contactSheetPreview.frameTimestampsSec.map((ts, idx) => (
                      <button
                        key={`${ts}-${idx}`}
                        type="button"
                        onClick={() => onJumpToTime(ts)}
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-mono cursor-pointer ${
                          isLight
                            ? 'bg-slate-50 hover:bg-[#ECFEFF] border-slate-200 text-slate-700 hover:text-[#0E7490]'
                            : 'bg-white/5 hover:bg-[#00CAE0]/20 border-white/10 text-[#CBD5E1] hover:text-[#00CAE0]'
                        }`}
                      >
                        {String(Math.floor(ts / 60)).padStart(2, '0')}:{(ts % 60).toFixed(1).padStart(4, '0')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {chatHistory.map((m) => (
              <div
                key={m.id}
                className={`p-2.5 rounded-lg border ${
                  m.role === 'user'
                    ? isLight
                      ? 'bg-[#ECFEFF] border-[#67E8F9] text-[#0F172A] ml-6'
                      : 'bg-[#00CAE0]/15 border-[#00CAE0]/30 text-white ml-6'
                    : isLight
                    ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A] mr-2'
                    : 'bg-[#1B1D27] border-[#2C2F3E] text-[#E4E4E7] mr-2'
                }`}
              >
                {m.provider && (
                  <div className="text-[9.5px] font-mono text-[#00CAE0] mb-1">{m.provider}</div>
                )}
                <div className="leading-relaxed whitespace-pre-wrap">{m.text}</div>
                {m.logs && m.logs.length > 0 && (
                  <div className={`mt-2 pt-1.5 border-t space-y-0.5 font-mono text-[10px] ${
                    isLight ? 'border-[#E2E8F0] text-emerald-700' : 'border-white/10 text-emerald-300'
                  }`}>
                    {m.logs.map((l, idx) => (
                      <div key={idx} className="flex items-start gap-1.5">
                        <span className="shrink-0">-</span>
                        <span>{l}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {isRunning && (
              <div className={`p-2.5 rounded-lg border mr-2 flex items-center gap-2 ${
                isLight ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#475569]' : 'bg-[#1B1D27] border-[#2C2F3E] text-[#9CA3AF]'
              }`}>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00CAE0] shrink-0" />
                <span>
                  {runningStatusText ||
                    (isEn ? 'AI Agent is thinking...' : 'AI Agent đang phân tích & phản hồi...')}
                </span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className={`p-2.5 border-t flex items-center gap-1.5 ${
            isLight ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-[#252834] bg-[#161822]'
          }`}>
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleRunPrompt();
                }
              }}
              placeholder={
                isEn
                  ? 'Chat with AI, brainstorm hooks, or edit timeline...'
                  : 'Trò chuyện với AI, viết hook, hoặc ra lệnh cắt timeline...'
              }
              className={`flex-1 border focus:border-[#00CAE0] rounded px-2.5 py-1.5 text-xs outline-hidden ${
                isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#0F1016] border-[#2E3240] text-white'
              }`}
            />
            {isRunning ? (
              <button
                type="button"
                onClick={handleCancelRunningPrompt}
                className="px-2.5 py-2 rounded bg-rose-500 hover:bg-rose-600 text-white font-semibold cursor-pointer"
                title={isEn ? 'Stop AI request' : 'Dừng xử lý AI'}
              >
                {isEn ? 'Stop' : 'Dừng'}
              </button>
            ) : (
              <button
                type="button"
                disabled={!promptInput.trim()}
                onClick={() => void handleRunPrompt()}
                className="p-2 rounded bg-[#00CAE0] disabled:opacity-50 text-[#090D12] cursor-pointer"
                title={isEn ? 'Send command to AI' : 'Gửi lệnh tới AI'}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* TAB: AI IMAGE STUDIO (GENERATE IMAGES FOR TIMELINE & THUMBNAILS) */}
      {isAuthenticated && tab === 'image' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className={`p-2.5 rounded-lg border space-y-2.5 ${
            isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1A1C26] border-[#2B2E3C]'
          }`}>
            <div className="flex items-center justify-between">
              <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                <Wand2 className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span>{isEn ? 'AI Image Generator' : 'Tạo ảnh AI đưa vào Timeline'}</span>
              </span>
              <span className={`text-[9.5px] font-mono ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                {vault.keys.gemini
                  ? 'GEMINI'
                  : vault.keys.openai
                  ? 'OPENAI'
                  : 'Pollinations Free / Offline'}
              </span>
            </div>

            <textarea
              rows={3}
              value={imagePrompt}
              onChange={(e) => setImagePrompt(e.target.value)}
              placeholder={
                isEn
                  ? 'Describe the scene, thumbnail, or B-roll image...'
                  : 'Mô tả hình ảnh bạn muốn tạo (VD: Cậu bé dễ thương trong phòng bếp ấm áp, ánh sáng điện ảnh)...'
              }
              className={`w-full px-2.5 py-1.5 rounded border focus:border-[#00CAE0] text-xs outline-hidden resize-none ${
                isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#101118] border-[#2E3242] text-white'
              }`}
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={`block text-[10px] mb-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  {isEn ? 'Aspect Ratio' : 'Tỷ lệ khung hình'}
                </label>
                <select
                  value={imageAspectRatio}
                  onChange={(e) => setImageAspectRatio(e.target.value as '9:16' | '16:9' | '1:1')}
                  className={`w-full px-2 py-1 rounded border text-[11px] outline-hidden ${
                    isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#101118] border-[#2E3242] text-white'
                  }`}
                >
                  <option value="9:16">9:16 (Dọc / TikTok)</option>
                  <option value="16:9">16:9 (Ngang / YouTube)</option>
                  <option value="1:1">1:1 (Vuông)</option>
                </select>
              </div>
              <div>
                <label className={`block text-[10px] mb-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  {isEn ? 'Visual Style' : 'Phong cách'}
                </label>
                <select
                  value={imageStyle}
                  onChange={(e) => setImageStyle(e.target.value)}
                  className={`w-full px-2 py-1 rounded border text-[11px] outline-hidden ${
                    isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#101118] border-[#2E3242] text-white'
                  }`}
                >
                  <option value="Cinematic">Điện ảnh (Cinematic)</option>
                  <option value="Anime">Anime / Hoạt hình</option>
                  <option value="3D Pixar">3D Render / Pixar</option>
                  <option value="YouTube Thumbnail">Thumbnail Nổi bật</option>
                  <option value="Realistic">Ảnh chụp chân thực</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={isGeneratingImage || !imagePrompt.trim()}
              onClick={() => void handleGenerateAiImage()}
              className="w-full py-2 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] disabled:opacity-50 text-[#071013] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{isGeneratingImage ? 'Đang vẽ ảnh AI...' : 'Tạo ảnh AI ngay'}</span>
            </button>

            {imageError && (
              <div
                role="alert"
                className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                  isLight
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                <div className="flex items-start gap-1.5 min-w-0">
                  <AlertCircle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${isLight ? 'text-rose-600' : 'text-rose-400'}`} />
                  <span className="break-words leading-snug">{imageError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setImageError(null)}
                  aria-label="Dismiss error"
                  className={`shrink-0 cursor-pointer ${
                    isLight ? 'text-rose-600 hover:text-rose-900' : 'text-rose-300 hover:text-white'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {generatedImages.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className={`text-[10.5px] font-semibold ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                  {isEn ? `Generated History (${generatedImages.length})` : `Lịch sử tạo ảnh (${generatedImages.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => updateGeneratedImages(() => [])}
                  title={isEn ? 'Clear AI image history' : 'Xóa toàn bộ lịch sử tạo ảnh AI'}
                  className={`px-2 py-0.5 rounded border text-[10px] flex items-center gap-1 cursor-pointer transition-colors ${
                    isLight
                      ? 'bg-white hover:bg-rose-50 hover:text-rose-700 border-[#CBD5E1] text-[#64748B]'
                      : 'bg-[#222534] hover:bg-rose-500/20 hover:text-rose-300 border-[#303448] text-[#9CA3AF]'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isEn ? 'Clear history' : 'Xóa lịch sử'}</span>
                </button>
              </div>
              {generatedImages.map((img) => (
                <div
                  key={img.id}
                  className={`p-2 rounded-lg border space-y-2 ${
                    isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1A1C26] border-[#2B2E3C]'
                  }`}
                >
                  <div className={`flex items-center justify-between gap-1 text-[10px] ${
                    isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'
                  }`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[#00CAE0] truncate">{img.providerUsed}</span>
                      {img.isOfflineFallback && (
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold shrink-0 ${
                          isLight
                            ? 'bg-amber-100 border-amber-300 text-amber-800'
                            : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                        }`}>
                          Offline Fallback
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span>{img.ratio}</span>
                      <button
                        type="button"
                        onClick={() => updateGeneratedImages((prev) => prev.filter((item) => item.id !== img.id))}
                        aria-label={isEn ? 'Delete image from history' : 'Xóa ảnh khỏi lịch sử'}
                        title={isEn ? 'Remove this image' : 'Xóa ảnh này khỏi lịch sử'}
                        className={`p-0.5 rounded cursor-pointer transition-colors ${
                          isLight
                            ? 'text-[#64748B] hover:text-rose-700 hover:bg-rose-50'
                            : 'text-[#9CA3AF] hover:text-rose-300 hover:bg-rose-500/15'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <img
                    src={img.dataUrl}
                    alt={img.prompt}
                    className="w-full max-h-56 object-contain rounded bg-black/50 border border-white/10"
                  />
                  {img.translatedPrompt &&
                    img.translatedPrompt.trim().toLowerCase() !== img.prompt.trim().toLowerCase() && (
                      <div className={`text-[10px] leading-snug ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                        <span className="text-[#00CAE0] font-semibold">EN:</span> {img.translatedPrompt}
                      </div>
                    )}
                  {img.note && (
                    <div className={`text-[10px] leading-snug ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>{img.note}</div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onInsertGeneratedImage?.(img.dataUrl, `AI_${img.prompt.slice(0, 24)}`)}
                      className="py-1.5 px-2 rounded bg-[#00CAE0]/20 hover:bg-[#00CAE0]/30 border border-[#00CAE0]/50 text-[#00CAE0] font-semibold text-[11px] cursor-pointer"
                    >
                      + Đưa vào Timeline
                    </button>
                    <a
                      href={img.dataUrl}
                      download={`tdocut-ai-${img.id}.${
                        /^data:image\/(jpeg|jpg)/i.test(img.dataUrl)
                          ? 'jpg'
                          : /^data:image\/webp/i.test(img.dataUrl)
                          ? 'webp'
                          : /^data:image\/svg/i.test(img.dataUrl)
                          ? 'svg'
                          : 'png'
                      }`}
                      className={`py-1.5 px-2 rounded font-semibold text-[11px] flex items-center justify-center gap-1 border ${
                        isLight
                          ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                          : 'bg-[#252836] hover:bg-[#313548] text-white border-[#363C54]'
                      }`}
                    >
                      <Download className="w-3 h-3" />
                      <span>Tải ảnh</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BYO API KEYS (MULTI-PROVIDER AI VAULT) */}
      {isAuthenticated && tab === 'keys' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className={`text-[11px] ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
            Gắn API key của riêng bạn (lưu cục bộ trên trình duyệt). Hỗ trợ Gemini, OpenAI GPT, Claude, Groq, OpenRouter &amp; Ollama.
          </div>

          <div className="space-y-2">
            <label className={`block text-[11px] font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>Nhà cung cấp AI đang chọn:</label>
            <select
              value={vault.activeProvider}
              onChange={(e) => {
                commitVault({ ...vault, activeProvider: e.target.value as AiProviderId });
              }}
              className={`w-full px-2.5 py-1.5 rounded border text-xs ${
                isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
              }`}
            >
              {AI_PROVIDER_CATALOG.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — ({maskApiKey(vault.keys[p.id])})
                </option>
              ))}
            </select>
          </div>

          {AI_PROVIDER_CATALOG.map((p) => {
            const isSelected = vault.activeProvider === p.id;
            const rawStoredModel = vault.models[p.id];
            const currentModel =
              p.id === 'gemini'
                ? normalizeGeminiModelId(rawStoredModel) || p.defaultModel
                : rawStoredModel || p.defaultModel;
            const verifiedGeminiModels =
              p.id === 'gemini'
                ? Array.from(
                    new Set([
                      ...(vault.workingModels?.gemini
                        ? [normalizeGeminiModelId(vault.workingModels.gemini)]
                        : []),
                      ...((vault.discoveredGeminiModels || []).map((m) => normalizeGeminiModelId(m))),
                    ])
                  ).filter((m) => Boolean(m) && !isRetiredGeminiOption(m))
                : [];
            const verifiedGeminiSet = new Set(verifiedGeminiModels);
            const remainingGemini4 =
              p.id === 'gemini' ? GEMINI_4_MODELS.filter((m) => !verifiedGeminiSet.has(m)) : [];
            const remainingGemini3 =
              p.id === 'gemini' ? GEMINI_3_MODELS.filter((m) => !verifiedGeminiSet.has(m)) : [];
            const remainingGeminiLive =
              p.id === 'gemini' ? GEMINI_LIVE_MODELS.filter((m) => !verifiedGeminiSet.has(m)) : [];
            const allListedGeminiSet = new Set([
              ...verifiedGeminiModels,
              ...remainingGemini4,
              ...remainingGemini3,
              ...remainingGeminiLive,
              'gemini-2.5-flash',
              'gemini-2.5-flash-lite',
              'gemini-2.5-pro',
            ]);
            const extraCurrentGemini =
              p.id === 'gemini' && currentModel && !allListedGeminiSet.has(currentModel) && !isRetiredGeminiOption(currentModel)
                ? [currentModel]
                : [];
            const modelOptions =
              p.id === 'gemini'
                ? [...verifiedGeminiModels, ...remainingGemini4, ...remainingGemini3, ...extraCurrentGemini]
                : p.models.includes(currentModel)
                ? p.models
                : [currentModel, ...p.models];
            const testResult = testResults[p.id];
            const savedWorkingModel = vault.workingModels?.[p.id];
            const isTesting = testingProvider === p.id;
            const hasKeyOrLocal = Boolean((vault.keys[p.id] || '').trim()) || p.id === 'custom';
            const bannerOk = testResult ? testResult.ok : Boolean(hasKeyOrLocal && savedWorkingModel);
            const bannerWorkingModel = testResult?.ok
              ? testResult.workingModel
              : hasKeyOrLocal
              ? savedWorkingModel
              : undefined;
            const bannerMessage = testResult
              ? testResult.message
              : bannerWorkingModel
              ? `✓ Đã xác minh: ${bannerWorkingModel}`
              : '';
            return (
              <div
                key={p.id}
                className={`p-2.5 rounded-lg border space-y-2 ${
                  isSelected
                    ? isLight
                      ? 'bg-[#ECFEFF] border-[#00CAE0]/70'
                      : 'bg-[#181B27] border-[#00CAE0]/50'
                    : isLight
                    ? 'bg-white border-[#E2E8F0]'
                    : 'bg-[#14151C] border-[#252834]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-semibold text-[11px] ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{p.label}</span>
                  <span className="text-[9.5px] font-mono text-[#00CAE0]">
                    {maskApiKey(vault.keys[p.id])}
                  </span>
                </div>
                <input
                  type="password"
                  value={vault.keys[p.id] || ''}
                  onChange={(e) => {
                    const nextWorking = { ...(vault.workingModels || {}) };
                    delete nextWorking[p.id];
                    commitVault({
                      ...vault,
                      keys: { ...vault.keys, [p.id]: e.target.value },
                      workingModels: nextWorking,
                      ...(p.id === 'gemini' ? { discoveredGeminiModels: [] } : {}),
                    });
                    if (testResult) {
                      setTestResults((prev) => {
                        const next = { ...prev };
                        delete next[p.id];
                        return next;
                      });
                    }
                  }}
                  placeholder={`API Key (${p.placeholderKey}) — ${p.docsHint}`}
                  className={`w-full px-2 py-1 rounded border font-mono text-[11px] ${
                    isLight
                      ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#0E0F14] border-[#2E3240] text-white'
                  }`}
                />
                <div className="flex items-center gap-1.5">
                  <select
                    value={currentModel}
                    onChange={(e) =>
                      commitVault({
                        ...vault,
                        models: { ...vault.models, [p.id]: e.target.value },
                      })
                    }
                    className={`flex-1 min-w-0 px-2 py-1 rounded border text-[11px] ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#0E0F14] border-[#2E3240] text-[#D4D4D8]'
                    }`}
                  >
                    {p.id === 'gemini' ? (
                      <>
                        {verifiedGeminiModels.length > 0 && (
                          <optgroup label="✓ Đã xác minh trên Key của bạn">
                            {verifiedGeminiModels.map((m) => (
                              <option key={m} value={m}>
                                ✓ {GEMINI_MODEL_LABELS[m] || m}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {remainingGemini4.length > 0 && (
                          <optgroup label="Gemini 4 (Mới nhất)">
                            {remainingGemini4.map((m) => (
                              <option key={m} value={m}>
                                {GEMINI_MODEL_LABELS[m] || m}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {(() => {
                          const remainingGemini3And25 = Array.from(
                            new Set(
                              [
                                ...remainingGemini3,
                                'gemini-2.5-flash',
                                'gemini-2.5-flash-lite',
                                'gemini-2.5-pro',
                              ].filter((m) => !verifiedGeminiSet.has(m))
                            )
                          );
                          return (
                            remainingGemini3And25.length > 0 && (
                              <optgroup label="Gemini 3.x & 2.5">
                                {remainingGemini3And25.map((m) => (
                                  <option key={m} value={m}>
                                    {GEMINI_MODEL_LABELS[m] || m}
                                  </option>
                                ))}
                              </optgroup>
                            )
                          );
                        })()}
                        {remainingGeminiLive.length > 0 && (
                          <optgroup label="Live API (WebSocket · Unlimited)">
                            {remainingGeminiLive.map((m) => (
                              <option key={m} value={m}>
                                {GEMINI_MODEL_LABELS[m] || m}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {extraCurrentGemini.length > 0 && (
                          <optgroup label="Model khác">
                            {extraCurrentGemini.map((m) => (
                              <option key={m} value={m}>
                                {GEMINI_MODEL_LABELS[m] || m}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    ) : (
                      modelOptions.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleTestProviderKey(p.id)}
                    disabled={Boolean(testingProvider) || !hasKeyOrLocal}
                    className={`shrink-0 px-2.5 py-1 rounded border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                      isLight
                        ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#222638] hover:bg-[#2B3047] border-[#363C54] text-[#E4E4E7]'
                    }`}
                  >
                    {isTesting ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-[#00CAE0]" />
                        <span>Đang thử...</span>
                      </>
                    ) : (
                      <span>Kiểm tra Key</span>
                    )}
                  </button>
                </div>
                {p.id === 'gemini' && (
                  <div className={`rounded border px-2 py-1.5 text-[10px] space-y-0.5 leading-snug ${
                    isLight
                      ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#0E1017] border-[#232736] text-[#CBD5E1]'
                  }`}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-[#00CAE0]">
                        {GEMINI_MODEL_CATALOG_INFO[currentModel]?.label || currentModel}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-mono ${
                          GEMINI_MODEL_CATALOG_INFO[currentModel]?.requiresBillingOnFreeTier
                            ? isLight
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : GEMINI_MODEL_CATALOG_INFO[currentModel]?.category === 'live'
                            ? isLight
                              ? 'bg-[#ECFEFF] text-[#0E7490] border border-[#0891B2]'
                              : 'bg-[#00CAE0]/20 text-[#00CAE0] border border-[#00CAE0]/40'
                            : GEMINI_MODEL_CATALOG_INFO[currentModel]?.category === 'lite'
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : isLight
                            ? 'bg-sky-100 text-sky-800 border border-sky-300'
                            : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        }`}
                      >
                        {GEMINI_MODEL_CATALOG_INFO[currentModel]?.requiresBillingOnFreeTier
                          ? 'Free: 0/0 · Cần Billing'
                          : GEMINI_MODEL_CATALOG_INFO[currentModel]?.category === 'live'
                          ? 'Live WS · Unlimited'
                          : GEMINI_MODEL_CATALOG_INFO[currentModel]?.category === 'lite'
                          ? '500 RPD · Khuyên dùng Free'
                          : '20 RPD Free'}
                      </span>
                    </div>
                    <p className={isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}>
                      <span className={isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'}>Chức năng:</span>{' '}
                      {GEMINI_MODEL_CATALOG_INFO[currentModel]?.role ||
                        'Model Gemini trực tiếp từ Google AI Studio cho Chat, Dựng video & Phụ đề.'}
                    </p>
                    <p className={isLight ? 'text-[#64748B]' : 'text-[#94A3B8]'}>
                      {GEMINI_MODEL_CATALOG_INFO[currentModel]?.freeTierQuota ||
                        'Hạn mức phụ thuộc gói AI Studio của API Key (429 = hết lượt/cần Billing; 404 = key chưa mở model; 503 = Google tạm quá tải).'}
                    </p>
                  </div>
                )}
                {bannerMessage && (
                  <div
                    className={`flex items-center justify-between gap-2 flex-wrap text-[10.5px] leading-snug rounded px-2 py-1 border ${
                      bannerOk
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : isLight
                        ? 'bg-rose-50 border-rose-300 text-rose-800'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {bannerOk ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                      )}
                      <span className="break-words">{bannerMessage}</span>
                    </div>
                    {bannerOk && bannerWorkingModel && bannerWorkingModel !== currentModel && (
                      <button
                        type="button"
                        onClick={() =>
                          commitVault({
                            ...vault,
                            models: { ...vault.models, [p.id]: bannerWorkingModel },
                          })
                        }
                        className={`shrink-0 px-2 py-0.5 rounded-full border font-semibold text-[10px] cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-emerald-100 hover:bg-emerald-200 border-emerald-400 text-emerald-900'
                            : 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/50 text-emerald-200'
                        }`}
                      >
                        Dùng {bannerWorkingModel}
                      </button>
                    )}
                  </div>
                )}
                {p.id === 'custom' && (
                  <input
                    type="text"
                    value={vault.customBaseUrl || ''}
                    onChange={(e) =>
                      commitVault({ ...vault, customBaseUrl: e.target.value })
                    }
                    placeholder="http://localhost:11434/v1"
                    className={`w-full px-2 py-1 rounded border font-mono text-[10.5px] ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#0E0F14] border-[#2E3240] text-white'
                    }`}
                  />
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              saveAiVaultConfig(vault);
              setKeySaveNotice(
                isEn
                  ? 'Local API Key configuration saved safely!'
                  : 'Đã lưu cấu hình API Key cục bộ an toàn!'
              );
              if (keyNoticeTimerRef.current !== null) {
                window.clearTimeout(keyNoticeTimerRef.current);
              }
              keyNoticeTimerRef.current = window.setTimeout(() => {
                setKeySaveNotice(null);
                keyNoticeTimerRef.current = null;
              }, 3000);
            }}
            className="w-full py-2 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isEn ? 'Save Local API Keys' : 'Lưu API Keys Cục Bộ'}</span>
          </button>
          {keySaveNotice && (
            <div className="text-[11px] text-emerald-500 text-center font-medium">
              {keySaveNotice}
            </div>
          )}

          <div
            className={`p-2.5 rounded-lg border text-[10px] leading-relaxed space-y-1.5 ${
              isLight
                ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
                : 'bg-[#11131C] border-[#252836] text-[#CBD5E1]'
            }`}
          >
            <div className="font-semibold text-[#00CAE0]">
              {isEn ? 'Connection notes' : 'Ghi chú kết nối'}
            </div>
            <div className="flex items-start gap-2">
              <span className="shrink-0 text-[#00CAE0] font-semibold">-</span>
              <span>
                {isEn
                  ? 'REST (3.1 Flash Lite, 4 Hydrogen, 2.5 Flash) powers chat and chunked captions; Live API uses WebSocket for Unlimited audio streaming.'
                  : 'REST (3.1 Flash Lite, 4 Hydrogen, 2.5 Flash) dùng cho chat và phụ đề theo đoạn; Live API dùng WebSocket cho luồng âm thanh Unlimited.'}
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="shrink-0 text-[#00CAE0] font-semibold">-</span>
              <span>
                {isEn
                  ? 'Custom keys stay in your browser localStorage. When GEMINI_API_KEY is configured on the backend, /api/ai-proxy issues short-lived tokens for signed-in users.'
                  : 'Key tự nhập lưu cục bộ trên trình duyệt (localStorage). Khi cấu hình GEMINI_API_KEY trên backend, /api/ai-proxy sẽ cấp token ngắn hạn cho tài khoản đã đăng nhập.'}
              </span>
            </div>
          </div>
        </div>
      )}
    </aside>
    </>
  );
};
