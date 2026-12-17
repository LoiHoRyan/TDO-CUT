/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Download,
  GitCompare,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  MessageSquare,
  Pin,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  createDefaultClip,
  type MotifPresetId,
  type TimelineClip,
  type TimelineTack,
} from '../utils/timelineEngine';
import { MOTIF_PRESET_CATALOG } from '../utils/motifRenderer';
import {
  computeTimelineDiff,
  revertSingleDiffEntry,
  type TimelineDiffSummary,
} from '../utils/timelineDiff';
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
  type AgentProposalResult,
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
  tacks: TimelineTack[];
  onChangeTacks: (nextTacks: TimelineTack[]) => void;
  onJumpToTime: (sec: number) => void;
  onCommitTimelineClips: (nextClips: TimelineClip[], label?: string) => void;
  onInsertGeneratedImage?: (dataUrl: string, name: string) => void;
  projectAspectRatio?: string;
  stagedBaselineClips: TimelineClip[] | null;
  stagedProposal: AgentProposalResult | null;
  onStageProposal: (baseline: TimelineClip[], proposal: AgentProposalResult) => void;
  onApproveStaged: () => void;
  onRevertStaged: () => void;
  onUpdateStagedProposal?: (updatedProposal: AgentProposalResult) => void;
  language?: 'vi' | 'en';
  themeMode?: 'dark' | 'light';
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
  tacks,
  onChangeTacks,
  onJumpToTime,
  onCommitTimelineClips,
  onInsertGeneratedImage,
  projectAspectRatio = '9:16',
  stagedBaselineClips,
  stagedProposal,
  onStageProposal,
  onApproveStaged,
  onRevertStaged,
  onUpdateStagedProposal,
  language = 'vi',
  themeMode = 'dark',
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [tab, setTab] = useState<'agent' | 'image' | 'diff' | 'tacks' | 'motif' | 'keys'>('agent');
  const [promptInput, setPromptInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const initialWelcomeItem = (): ChatLogItem => ({
    id: `welcome-${Date.now()}`,
    role: 'assistant',
    text: isEn
      ? 'TDO CUT AI Chatbot & Director ready. Ask anything (hooks, scripts, editing advice), command timeline cuts/Motifs, or generate AI images in the Image tab.'
      : 'Trợ lý AI Chatbot & Timeline Director đã sẵn sàng! Bạn có thể trò chuyện hỏi đáp, nhờ viết hook/kịch bản, ra lệnh cắt ghép & thêm Motif (duyệt qua Timeline Diff), hoặc tạo ảnh AI ở tab Tạo ảnh.',
    provider: 'TDO CUT Protocol',
  });
  const [chatHistory, setChatHistory] = useState<ChatLogItem[]>(() => [initialWelcomeItem()]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const handleClearChatHistory = () => {
    setChatHistory([initialWelcomeItem()]);
    setPromptInput('');
  };

  // Vault state
  const [vault, setVault] = useState<AiVaultConfig>(() => loadAiVaultConfig());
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
      const nextWorkingModels: Partial<Record<AiProviderId, string>> = {
        ...(vault.workingModels || {}),
      };
      let nextDiscovered = Array.isArray(vault.discoveredGeminiModels)
        ? [...vault.discoveredGeminiModels]
        : [];
      let vaultUpdated = false;

      if (res.ok && res.workingModel) {
        nextWorkingModels[providerId] = res.workingModel;
        vaultUpdated = true;
      }
      if (providerId === 'gemini') {
        const incoming = [
          ...(Array.isArray(res.discoveredModels) ? res.discoveredModels : []),
          ...(res.ok && res.workingModel ? [res.workingModel] : []),
        ].filter((m) => Boolean(m) && !isRetiredGeminiOption(m));
        if (incoming.length > 0) {
          nextDiscovered = Array.from(new Set([...incoming, ...nextDiscovered]));
          vaultUpdated = true;
        }
      }
      if (vaultUpdated) {
        // Keep latest vault state cleanly via functional update so concurrent UI changes aren't overwritten.
        setVault((prev) => {
          const nextWorking = { ...(prev.workingModels || {}), ...(res.ok && res.workingModel ? { [providerId]: res.workingModel } : {}) };
          const prevDisc = Array.isArray(prev.discoveredGeminiModels) ? prev.discoveredGeminiModels : [];
          const mergedDisc =
            providerId === 'gemini'
              ? Array.from(new Set([...nextDiscovered, ...prevDisc]))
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
      const displayMessage = res.ok
        ? resolvedModel !== currentModel
          ? res.message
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
      setTestingProvider(null);
    }
  };

  // Tacks composer state
  const [newTackTitle, setNewTackTitle] = useState('');
  const [newTackComment, setNewTackComment] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Motif state
  const [selectedMotif, setSelectedMotif] = useState<MotifPresetId>('lower_third');
  const [motifTitle, setMotifTitle] = useState('TDO CUT STUDIO');
  const [motifSubtitle, setMotifSubtitle] = useState('Creative Director · TDO-CUT');
  const [motifAccent, setMotifAccent] = useState('#00CAE0');
  const [motifDuration, setMotifDuration] = useState(4.5);

  // AI Image Studio state
const AI_IMAGE_HISTORY_STORAGE_KEY = 'tdocut_ai_image_history_v1';

type StoredGeneratedImage = AiImageGenerationResult & { id: string; prompt: string; ratio: string };

function loadStoredAiImages(): StoredGeneratedImage[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(AI_IMAGE_HISTORY_STORAGE_KEY);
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

function saveStoredAiImages(items: StoredGeneratedImage[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(AI_IMAGE_HISTORY_STORAGE_KEY);
      return;
    }
    localStorage.setItem(AI_IMAGE_HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 8)));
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
  const [generatedImages, setGeneratedImages] = useState<StoredGeneratedImage[]>(() => loadStoredAiImages());

  const updateGeneratedImages = (updater: (prev: StoredGeneratedImage[]) => StoredGeneratedImage[]) => {
    setGeneratedImages((prev) => {
      const next = updater(prev);
      saveStoredAiImages(next);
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
    setIsGeneratingImage(true);
    setImageError(null);
    try {
      const res = await generateAiImage({
        prompt: clean,
        aspectRatio: imageAspectRatio,
        style: imageStyle,
        vault,
      });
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
      setImageError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to generate image due to an unexpected error.'
          : 'Lỗi khi tạo ảnh AI. Vui lòng thử lại.'
      );
    } finally {
      setIsGeneratingImage(false);
    }
  };

  if (!isOpen) return null;

  const activeDiff: TimelineDiffSummary | null = stagedProposal?.diff || null;
  const pendingTackCount = tacks.filter((t) => t.status === 'pending').length;

  const handleRunPrompt = async (customPrompt?: string) => {
    const q = (customPrompt ?? promptInput).trim();
    if (!q || isRunning) return;
    setPromptInput('');
    setChatHistory((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text: q }]);
    setIsRunning(true);

    try {
      const baseClips = stagedBaselineClips || clips;
      const workingInput = stagedProposal ? stagedProposal.proposedClips : clips;
      const result = await runAiDirectorAgent(
        q,
        workingInput,
        tacks,
        vault,
        playheadSec,
        chatHistory.map((m) => ({ role: m.role, text: m.text }))
      );
      const refreshedVault = loadAiVaultConfig();
      if (
        refreshedVault.workingModels?.gemini !== vault.workingModels?.gemini ||
        (refreshedVault.discoveredGeminiModels?.length || 0) !== (vault.discoveredGeminiModels?.length || 0)
      ) {
        setVault((prev) => ({
          ...prev,
          workingModels: { ...(prev.workingModels || {}), ...(refreshedVault.workingModels || {}) },
          discoveredGeminiModels: refreshedVault.discoveredGeminiModels || prev.discoveredGeminiModels || [],
        }));
      }

      if (result.addedTacks.length > 0) {
        onChangeTacks([...tacks, ...result.addedTacks]);
      }
      const mergedProposal = stagedProposal
        ? {
            ...result,
            toolCalls: [...stagedProposal.toolCalls, ...result.toolCalls],
            logs: [...stagedProposal.logs, ...result.logs],
            proposedClips: result.proposedClips,
            addedTacks: [...stagedProposal.addedTacks, ...result.addedTacks],
            diff: computeTimelineDiff(baseClips, result.proposedClips),
          }
        : result;

      if (mergedProposal.toolCalls.length > 0 || mergedProposal.diff.hasChanges) {
        onStageProposal(baseClips, mergedProposal);
      }
      setChatHistory((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: result.replyText,
          provider: result.providerUsed,
          logs: result.logs,
        },
      ]);
      if (mergedProposal.diff.hasChanges) {
        setTab('diff');
      } else if (result.addedTacks.length > 0) {
        setTab('tacks');
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setChatHistory((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: isEn
            ? `AI Agent encountered an error: ${errMsg}`
            : `AI Agent gặp lỗi khi xử lý: ${errMsg}`,
          provider: 'Error Recovery',
        },
      ]);
    } finally {
      setIsRunning(false);
    }
  };

  const handleInsertMotifClip = () => {
    const presetMeta =
      MOTIF_PRESET_CATALOG.find((p) => p.id === selectedMotif) || MOTIF_PRESET_CATALOG[0];
    const newClip = createDefaultClip({
      id: `motif_${Date.now()}`,
      name: `Motif: ${motifTitle || presetMeta.defaultTitle}`,
      trackIndex: 4,
      startTime: Number(playheadSec.toFixed(2)),
      duration: Math.max(1, motifDuration),
      colorHex: '#7C3AED',
      motifConfig: {
        presetId: selectedMotif,
        title: motifTitle || presetMeta.defaultTitle,
        subtitle: motifSubtitle || presetMeta.defaultSubtitle,
        accentColor: motifAccent || presetMeta.defaultAccent,
        position: presetMeta.defaultPosition,
        paramValue: 100,
      },
    });
    onCommitTimelineClips([...clips, newClip], `motif:${selectedMotif}`);
  };

  const handleAddManualTack = () => {
    const title = newTackTitle.trim() || `Ghi chú @ ${playheadSec.toFixed(1)}s`;
    const comment = newTackComment.trim() || 'Kiểm tra nhịp cắt hoặc thêm hiệu ứng tại mốc này.';
    const next: TimelineTack = {
      id: `tack_${Date.now()}`,
      startTime: Number(playheadSec.toFixed(2)),
      title,
      comment,
      author: 'user',
      status: 'pending',
      color: '#00CAE0',
      replies: [],
      createdAt: new Date().toISOString(),
    };
    onChangeTacks([...tacks, next].sort((a, b) => a.startTime - b.startTime));
    setNewTackTitle('');
    setNewTackComment('');
  };

  return (
    <aside
      aria-label="AI Director & Timeline Agent"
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
          <span>{isEn ? 'AI Director & MCP' : 'AI Agent & Motif'}</span>
          {activeDiff?.hasChanges && (
            <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
              isLight ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-amber-500/20 text-amber-300'
            }`}>
              Diff: {activeDiff.entries.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`p-1 rounded cursor-pointer ${
            isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
          }`}
          aria-label="Đóng AI Director"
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
            {
              id: 'diff',
              label: activeDiff?.hasChanges ? `Diff (${activeDiff.entries.length})` : 'Diff',
              icon: GitCompare,
            },
            {
              id: 'tacks',
              label: pendingTackCount > 0 ? `Tacks (${pendingTackCount})` : 'Tacks',
              icon: Pin,
            },
            { id: 'motif', label: 'Motif', icon: Code2 },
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

      {/* TAB 1: AI AGENT CHATBOT */}
      {tab === 'agent' && (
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
              {[
                'Xin chào, bạn có thể làm gì?',
                'Cắt đôi clip tại playhead & zoom nhẹ',
                'Tăng tốc 1.25x & chỉnh màu điện ảnh',
                'Thêm bảng tên Lower Third giới thiệu',
              ].map((chip) => (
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
                <span>{isEn ? 'AI Agent is thinking...' : 'AI Agent đang phân tích & phản hồi...'}</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Pending Staged Banner */}
          {activeDiff?.hasChanges && (
            <div className={`px-3 py-2 border-t flex items-center justify-between gap-2 ${
              isLight ? 'bg-amber-50 border-amber-300' : 'bg-amber-500/10 border-amber-500/30'
            }`}>
              <span className={`text-[10.5px] font-semibold truncate ${
                isLight ? 'text-amber-800' : 'text-amber-300'
              }`}>
                Đang chờ duyệt {activeDiff.entries.length} thay đổi
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onRevertStaged}
                  className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                    isLight
                      ? 'bg-rose-100 hover:bg-rose-200 text-rose-800'
                      : 'bg-[#272A36] hover:bg-rose-500/20 text-rose-300'
                  }`}
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={onApproveStaged}
                  className="px-2 py-1 rounded bg-[#00CAE0] text-[#090D12] text-[10px] font-bold cursor-pointer"
                >
                  Approve
                </button>
              </div>
            </div>
          )}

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
            <button
              type="button"
              disabled={isRunning || !promptInput.trim()}
              onClick={() => void handleRunPrompt()}
              className="p-2 rounded bg-[#00CAE0] disabled:opacity-50 text-[#090D12] cursor-pointer"
              title="Gửi lệnh tới AI Agent"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB: AI IMAGE STUDIO (GENERATE IMAGES FOR TIMELINE & THUMBNAILS) */}
      {tab === 'image' && (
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
                {vault.keys[vault.activeProvider] ? vault.activeProvider.toUpperCase() : 'Free / Offline'}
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
                      className="py-1.5 px-2 rounded bg-[#252836] hover:bg-[#313548] text-white font-semibold text-[11px] flex items-center justify-center gap-1"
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

      {/* TAB 2: TIMELINE DIFF (APPROVE / REVERT) */}
      {tab === 'diff' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {!activeDiff || !activeDiff.hasChanges ? (
            <div className={`p-6 rounded-xl border border-dashed text-center space-y-2 ${
              isLight ? 'border-[#CBD5E1] text-[#64748B]' : 'border-[#2C2F3D] text-[#9CA3AF]'
            }`}>
              <GitCompare className={`w-7 h-7 mx-auto ${isLight ? 'text-[#94A3B8]' : 'text-[#52525B]'}`} />
              <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>Không có Timeline Diff đang chờ</div>
              <p className="text-[11px]">
                Khi AI Agent thực hiện cắt, thêm chữ hoặc Motif, mọi khác biệt sẽ hiện tại đây để bạn Approve hoặc Revert chỉ với 1 click.
              </p>
            </div>
          ) : (
            <>
              <div className={`p-2.5 rounded-lg border space-y-2 ${
                isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1B1D27] border-[#2C2F3E]'
              }`}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className={`font-bold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>Tổng quan thay đổi</span>
                  <span className="font-mono text-[#00CAE0]">
                    {activeDiff.totalDurationBefore}s → {activeDiff.totalDurationAfter}s
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                  <div className={`py-1 rounded ${isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/15 text-emerald-300'}`}>
                    +{activeDiff.addedCount} Thêm
                  </div>
                  <div className={`py-1 rounded ${isLight ? 'bg-amber-100 text-amber-800' : 'bg-amber-500/15 text-amber-300'}`}>
                    ~{activeDiff.modifiedCount} Sửa
                  </div>
                  <div className={`py-1 rounded ${isLight ? 'bg-rose-100 text-rose-800' : 'bg-rose-500/15 text-rose-300'}`}>
                    -{activeDiff.removedCount} Xóa
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onRevertStaged}
                    className={`py-1.5 rounded border font-bold flex items-center justify-center gap-1 cursor-pointer ${
                      isLight
                        ? 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-700'
                        : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revert Tất Cả</span>
                  </button>
                  <button
                    type="button"
                    onClick={onApproveStaged}
                    className="py-1.5 rounded bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve Tất Cả</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {activeDiff.entries.map((entry) => {
                  const badgeStyle =
                    entry.kind === 'added'
                      ? isLight
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : entry.kind === 'removed'
                      ? isLight
                        ? 'bg-rose-100 border-rose-300 text-rose-800'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : isLight
                      ? 'bg-amber-100 border-amber-300 text-amber-800'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-300';
                  return (
                    <div
                      key={`${entry.kind}-${entry.clipId}`}
                      className={`p-2.5 rounded-lg border space-y-1.5 ${
                        isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1A1C26] border-[#2B2E3C]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${badgeStyle}`}>
                          {entry.kind}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onJumpToTime(entry.startTime)}
                            className="text-[10px] font-mono text-[#00CAE0] hover:underline cursor-pointer"
                          >
                            @{entry.startTime.toFixed(1)}s
                          </button>
                          {stagedBaselineClips && stagedProposal && onUpdateStagedProposal && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextProposed = revertSingleDiffEntry(
                                  stagedBaselineClips,
                                  stagedProposal.proposedClips,
                                  entry.clipId
                                );
                                onUpdateStagedProposal({
                                  ...stagedProposal,
                                  proposedClips: nextProposed,
                                  diff: computeTimelineDiff(stagedBaselineClips, nextProposed),
                                });
                              }}
                              className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                                isLight
                                  ? 'bg-[#E2E8F0] hover:bg-rose-100 text-[#0F172A]'
                                  : 'bg-[#272A36] hover:bg-rose-500/20 text-[#D4D4D8]'
                              }`}
                            >
                              Hoàn tác mục
                            </button>
                          )}
                        </div>
                      </div>
                      <div className={`text-[11px] font-medium ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{entry.summary}</div>
                      {entry.changedFields.length > 0 && (
                        <div className={`space-y-0.5 font-mono text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                          {entry.changedFields.slice(0, 4).map((d) => (
                            <div key={d.field} className="truncate">
                              {d.field}: {String(d.before ?? '∅')} → <span className={isLight ? 'text-amber-700 font-semibold' : 'text-amber-300'}>{String(d.after ?? '∅')}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: TACKS (PINNED REVIEW NOTES & REPLIES) */}
      {tab === 'tacks' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className={`p-2.5 rounded-lg border space-y-2 ${
            isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1A1C26] border-[#2B2E3C]'
          }`}>
            <div className="text-[11px] font-bold text-[#00CAE0] flex items-center justify-between">
              <span>Ghim Tack mới tại {playheadSec.toFixed(2)}s</span>
            </div>
            <input
              type="text"
              value={newTackTitle}
              onChange={(e) => setNewTackTitle(e.target.value)}
              placeholder="Tiêu đề (ví dụ: Cắt đoạn ấp úng)"
              className={`w-full px-2 py-1 rounded border text-xs ${
                isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
              }`}
            />
            <textarea
              rows={2}
              value={newTackComment}
              onChange={(e) => setNewTackComment(e.target.value)}
              placeholder="Ghi chú đề xuất cắt / thêm hiệu ứng..."
              className={`w-full px-2 py-1 rounded border text-xs resize-none ${
                isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
              }`}
            />
            <button
              type="button"
              onClick={handleAddManualTack}
              className="w-full py-1.5 rounded bg-[#00CAE0] text-[#090D12] font-bold cursor-pointer"
            >
              + Ghim Tack vào Timeline
            </button>
          </div>

          {tacks.length === 0 ? (
            <div className={`p-4 rounded-lg border border-dashed text-center ${
              isLight ? 'border-[#CBD5E1] text-[#64748B]' : 'border-[#2C2F3D] text-[#9CA3AF]'
            }`}>
              Chưa có Tack nào trên Timeline.
            </div>
          ) : (
            <div className="space-y-2">
              {tacks.map((tk) => (
                <div
                  key={tk.id}
                  className={`p-2.5 rounded-lg border space-y-2 ${
                    isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1B1D27] border-[#2C2F3E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToTime(tk.startTime)}
                      className={`font-bold hover:text-[#00CAE0] flex items-center gap-1 cursor-pointer truncate ${
                        isLight ? 'text-[#0F172A]' : 'text-white'
                      }`}
                    >
                      <Pin className="w-3 h-3 text-amber-500 shrink-0" />
                      <span className="truncate">{tk.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToTime(tk.startTime)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] shrink-0 cursor-pointer ${
                        isLight ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#111218] text-[#00CAE0]'
                      }`}
                    >
                      {tk.startTime.toFixed(1)}s
                    </button>
                  </div>
                  <p className={`text-[11px] leading-snug ${isLight ? 'text-[#334155]' : 'text-[#D4D4D8]'}`}>{tk.comment}</p>
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                        tk.status === 'approved'
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-emerald-500/20 text-emerald-300'
                          : tk.status === 'rejected'
                          ? isLight
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-rose-500/20 text-rose-300'
                          : isLight
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {tk.status}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onChangeTacks(
                            tacks.map((item) =>
                              item.id === tk.id ? { ...item, status: 'approved' } : item
                            )
                          )
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                          isLight
                            ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                            : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300'
                        }`}
                      >
                        Duyệt
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeTacks(
                            tacks.map((item) =>
                              item.id === tk.id ? { ...item, status: 'rejected' } : item
                            )
                          )
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                          isLight
                            ? 'bg-rose-100 hover:bg-rose-200 text-rose-800'
                            : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300'
                        }`}
                      >
                        Từ chối
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeTacks(tacks.filter((item) => item.id !== tk.id))}
                        className={`p-1 hover:text-rose-500 cursor-pointer ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}
                        title="Xóa Tack"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  {tk.replies.length > 0 && (
                    <div className={`pt-1 border-t space-y-1 text-[10.5px] ${
                      isLight ? 'border-[#E2E8F0]' : 'border-white/10'
                    }`}>
                      {tk.replies.map((r) => (
                        <div key={r.id} className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>
                          <strong className={isLight ? 'text-[#0F172A]' : 'text-white'}>{r.author === 'user' ? 'Bạn' : 'AI'}:</strong> {r.text}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-1 pt-0.5">
                    <input
                      type="text"
                      value={replyDrafts[tk.id] || ''}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                      placeholder="Trả lời Tack..."
                      className={`flex-1 px-2 py-1 rounded border text-[10.5px] ${
                        isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const txt = (replyDrafts[tk.id] || '').trim();
                        if (!txt) return;
                        onChangeTacks(
                          tacks.map((item) =>
                            item.id === tk.id
                              ? {
                                  ...item,
                                  replies: [
                                    ...item.replies,
                                    {
                                      id: `rep_${Date.now()}`,
                                      author: 'user',
                                      text: txt,
                                      createdAt: new Date().toISOString(),
                                    },
                                  ],
                                }
                              : item
                          )
                        );
                        setReplyDrafts((prev) => ({ ...prev, [tk.id]: '' }));
                      }}
                      className="p-1.5 rounded bg-[#272A36] hover:bg-[#00CAE0] hover:text-black cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MOTIF (CODE AS VIDEO FRAME-ACCURATE OVERLAYS) */}
      {tab === 'motif' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <p className={`text-[11px] ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
            Motif render đồ họa theo từng frame cố định — không bao giờ lệch khi xuất MP4 WebCodecs.
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {MOTIF_PRESET_CATALOG.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setSelectedMotif(preset.id);
                  setMotifTitle(preset.defaultTitle);
                  setMotifSubtitle(preset.defaultSubtitle);
                  setMotifAccent(preset.defaultAccent);
                  setMotifDuration(preset.defaultDurationSec);
                }}
                className={`p-2 rounded-lg border text-left cursor-pointer transition-colors ${
                  selectedMotif === preset.id
                    ? isLight
                      ? 'bg-[#ECFEFF] border-[#0891B2] text-[#0F172A]'
                      : 'bg-[#00CAE0]/20 border-[#00CAE0] text-white'
                    : isLight
                    ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:border-[#0891B2]'
                    : 'bg-[#1A1C26] border-[#2B2E3C] text-[#D4D4D8] hover:border-[#00CAE0]'
                }`}
              >
                <div className="font-bold text-[11px] truncate">{preset.labelVi}</div>
                <div className={`text-[9.5px] line-clamp-2 mt-0.5 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  {preset.descriptionVi}
                </div>
              </button>
            ))}
          </div>

          <div className={`p-2.5 rounded-lg border space-y-2 ${
            isLight ? 'bg-[#F8FAFC] border-[#CBD5E1]' : 'bg-[#1A1C26] border-[#2B2E3C]'
          }`}>
            <div>
              <label className={`block text-[10px] mb-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>Tiêu đề chính (Title)</label>
              <input
                type="text"
                value={motifTitle}
                onChange={(e) => setMotifTitle(e.target.value)}
                className={`w-full px-2 py-1 rounded border text-xs ${
                  isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
                }`}
              />
            </div>
            <div>
              <label className={`block text-[10px] mb-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>Phụ đề / Nội dung (Subtitle)</label>
              <input
                type="text"
                value={motifSubtitle}
                onChange={(e) => setMotifSubtitle(e.target.value)}
                className={`w-full px-2 py-1 rounded border text-xs ${
                  isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
                }`}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={`block text-[10px] mb-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>Màu nhấn (Accent)</label>
                <input
                  type="color"
                  value={motifAccent}
                  onChange={(e) => setMotifAccent(e.target.value)}
                  className={`w-full h-7 border rounded cursor-pointer ${
                    isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#111218] border-[#2E3240]'
                  }`}
                />
              </div>
              <div>
                <label className={`block text-[10px] mb-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>Thời lượng (giây)</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  step={0.5}
                  value={motifDuration}
                  onChange={(e) => setMotifDuration(Math.max(0.5, Number(e.target.value)))}
                  className={`w-full px-2 py-1 rounded border font-mono text-xs ${
                    isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#111218] border-[#2E3240] text-white'
                  }`}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleInsertMotifClip}
              className="w-full py-2 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold cursor-pointer"
            >
              + Thêm Motif tại {playheadSec.toFixed(1)}s
            </button>
          </div>
        </div>
      )}

      {/* TAB 5: BYO API KEYS (MULTI-PROVIDER AI VAULT) */}
      {tab === 'keys' && (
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
                  isSelected ? 'bg-[#181B27] border-[#00CAE0]/50' : 'bg-[#14151C] border-[#252834]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white text-[11px]">{p.label}</span>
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
                  className="w-full px-2 py-1 rounded bg-[#0E0F14] border border-[#2E3240] text-white font-mono text-[11px]"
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
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0E0F14] border border-[#2E3240] text-[#D4D4D8] text-[11px]"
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
                        {remainingGemini3.length > 0 && (
                          <optgroup label="Gemini 3.x">
                            {remainingGemini3.map((m) => (
                              <option key={m} value={m}>
                                {GEMINI_MODEL_LABELS[m] || m}
                              </option>
                            ))}
                          </optgroup>
                        )}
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
                    className="shrink-0 px-2.5 py-1 rounded bg-[#222638] hover:bg-[#2B3047] border border-[#363C54] text-[#E4E4E7] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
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
                    className="w-full px-2 py-1 rounded bg-[#0E0F14] border border-[#2E3240] text-white font-mono text-[10.5px]"
                  />
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              saveAiVaultConfig(vault);
              setKeySaveNotice('Đã lưu cấu hình API Key cục bộ an toàn!');
              setTimeout(() => setKeySaveNotice(null), 3000);
            }}
            className="w-full py-2 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Lưu API Keys Cục Bộ</span>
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
              Ghi chú kết nối
            </div>
            <div className="flex items-start gap-2">
              <span className="shrink-0 text-[#00CAE0] font-semibold">-</span>
              <span>
                REST (3.1 Flash Lite, 4 Hydrogen, 2.5 Flash) dùng cho chat và phụ đề theo đoạn; Live API dùng WebSocket cho luồng âm thanh Unlimited.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="shrink-0 text-[#00CAE0] font-semibold">-</span>
              <span>
                Key tự nhập lưu cục bộ trên trình duyệt (localStorage). Khi cấu hình GEMINI_API_KEY trên backend, /api/ai-proxy sẽ cấp token ngắn hạn thay vì gửi key xuống client.
              </span>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
