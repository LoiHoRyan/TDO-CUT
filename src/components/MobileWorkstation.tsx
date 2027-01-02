/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { warmUpBackgroundSegmenter } from '../utils/backgroundCutout';
import { supportsCustomGlTransitionParams } from '../utils/glCustomTransitions';
import {
  createDefaultVfx3dConfig,
  filterVfx3dCatalog,
  getDefaultVfx3dTimelineScale,
  VFX3D_CATEGORY_TABS,
  type Vfx3dBlendMode,
  type Vfx3dCategoryId,
} from '../utils/vfx3dCatalog';
import { Vfx3dInspectorSection } from './Vfx3dLibraryPanel';
import {
  X,
  Upload,
  Play,
  Pause,
  Undo2,
  Redo2,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Image as ImageIcon,
  Scissors,
  Music,
  Type,
  Smile,
  Film,
  Sparkles,
  ArrowRightLeft,
  Square,
  Sliders,
  Filter,
  Check,
  ChevronLeft,
  Trash2,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Wand2,
  Search,
  Plus,
  Sun,
  Moon,
  ChevronDown,
  ChevronRight,
  Gauge,
  Layers,
  FolderOpen,
  Split,
  Copy,
  Bold,
  Italic,
  Flag,
  Bot,
  Loader2,
  FileText,
  AlertTriangle,
} from 'lucide-react';
import {
  TimelineClip,
  TimelineMarker,
  TimelineTrackDef,
  TimelineDragPayload,
  TransitionPresetType,
  TransitionType,
  MaskType,
  SpeedCurvePreset,
  StudioThemeMode,
  AppLanguage,
  formatTimecode,
  isAudioTimelineClip,
  isAudioTimelineTrackIndex,
  isTextLikeTimelineClip,
  isStickerTimelineClip,
  packTrackClipsContiguously,
  WORLD_FLAG_STICKERS,
  FACE_ICON_STICKERS,
  TREND_EMOJI_STICKERS,
  NEON_SYMBOL_STICKERS,
  GRAPHIC_BADGE_STICKERS,
  StickerCatalogItem,
  getFlagGraphicDataUrl,
  getFlagAssetUrl,
  getEmojiAssetUrl,
  extractFlagIsoCode,
  resolveDefaultTextFontSizeByAspectRatio,
  computeClipWaveformBars,
  KeyframeMotionPresetId,
  buildKeyframePresetSequence,
  KEYFRAME_EASING_OPTIONS,
  buildKeyframeEasingSvgPath,
  updateClipKeyframesEasing,
  getClipSlipWindowBounds,
  slipClipSourceWindow,
  syncTransitionAutoSfxClips,
  computeSpeedCurveClipDuration,
  resolveClipSpeedRampInput,
  MotifPresetId,
} from '../utils/timelineEngine';
import { evaluateSpeedMultiplierAtProgress, SPEED_RAMP_PRESETS } from '../utils/speedRampCurves';
import { collectTimelineSnapPoints, snapRangeToTargets } from '../utils/snapGuides';
import { normalizeChromaKeyColorHex } from '../utils/chromaKeyMath';
import { evaluateClipMaskSummary } from '../utils/canvasEffects';
import { MOTIF_PRESET_CATALOG } from '../utils/motifRenderer';
import {
  autoHighlightVietnameseKeywords,
  hasInlineKeywordMarkup,
  segmentVietnamesePhraseLines,
  stripInlineKeywordMarkers,
} from '../utils/vietnameseCaptions';
import {
  SFX_LIBRARY,
  AUDIO_EQ_PRESETS,
  webAudioEngine,
} from '../utils/webAudioSynthesizer';
import {
  computeNextMobileStickerScalePercent,
  computeBatchSubtitleEdits,
  resolveSubtitleWrapMaxChars,
  MOBILE_STICKER_SCALE_STEP_PCT,
  TEXT_QUICK_STYLE_PRESETS,
} from '../utils/textStylePresets';
import {
  AspectRatioOption,
  PreviewQualityOption,
} from './VideoPreviewCanvas';
import { NyPreviewThumb } from './NyPreviewThumb';
import { AnimationPicker } from './AnimationPicker';
import { EffectIntensitySlider } from './EffectIntensitySlider';
import {
  VISUAL_EFFECT_CATALOG,
  TRANSITION_CATALOG,
  FILTER_CATALOG,
  FEATURED_VISUAL_EFFECT_IDS,
  FEATURED_TRANSITION_IDS,
  getVisualEffectPreview,
  getTransitionPreview,
  getFilterPreview,
} from '../utils/visualCatalog';
import {
  buildProceduralAudioCueUrl,
  resolveTransitionAutoSfxSpec,
} from '../utils/soundCueEngine';

export interface MobileWorkstationProps {
  clips: TimelineClip[];
  timelineTracks: TimelineTrackDef[];
  playheadSec: number;
  totalTimelineDuration: number;
  isPlaying: boolean;
  aspectRatio: AspectRatioOption;
  previewQuality: PreviewQualityOption;
  selectedClipId: string | null;
  selectedClipIds: string[];
  currentClip?: TimelineClip;
  historyPastLength: number;
  historyFutureLength: number;
  trackHidden: Record<number, boolean>;
  trackMuted: Record<number, boolean>;
  coverDataUrl?: string;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  onChangeLanguage?: (lang: AppLanguage) => void;
  projectName: string;
  onPlayheadChange: (sec: number) => void;
  onTogglePlay: () => void;
  onStepFrame: (delta: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSplitClip: () => void;
  onTrimStartToPlayhead?: () => void;
  onTrimEndToPlayhead?: () => void;
  onDeleteSelected: () => void;
  onSelectClip: (id: string | null) => void;
  onUpdateClipProp: (key: string, value: any, targetClipId?: string) => void;
  onBatchUpdateClipProps?: (updates: Partial<TimelineClip>, targetClipId?: string, commitKey?: string) => void;
  onBatchUpdateClips?: (updates: Array<{ id: string; patch: Partial<TimelineClip> }>, commitKey?: string) => void;
  onCommitBatchClips?: (updater: (prev: TimelineClip[]) => TimelineClip[], commitKey?: string) => void;
  onOpenAiDirector?: () => void;
  onFlipHorizontal: () => void;
  onSetAspectRatio: (ratio: AspectRatioOption) => void;
  onSetPreviewQuality: (q: PreviewQualityOption) => void;
  onToggleTheme: () => void;
  onExitToHome: () => void;
  onOpenExport: (res?: '480p' | '720p' | '1080p' | '2k' | '4k') => void;
  onAddMedia: (targetType?: 'video' | 'image' | 'audio' | 'all') => void;
  onAddOverlayMedia?: () => void;
  onDropResource: (
    payload: TimelineDragPayload,
    trackIdx: number,
    dropTimeSec: number,
    targetClipId?: string
  ) => void;
  onApplyTransitionToAll: (type: TransitionType, dur: number) => void;
  onOpenCropModal: () => void;
  onToggleTrackMute: (trackIdx: number) => void;
  onCaptureCover?: () => void;
  markers?: TimelineMarker[];
  onAddMarker?: () => void;
  renderPlayer: (helpers?: { openTextEditor?: (clipId: string) => void }) => React.ReactNode;
  onReorderClips?: (reorderedTrack0Clips: TimelineClip[]) => void;
  onDuplicateClip?: (clipId: string) => void;
  onToggleClipOverlay?: (clipId: string) => void;
  onGenerateAutoCaptions?: () => void;
  onStopAutoCaptions?: () => void;
  isGeneratingCaptions?: boolean;
  captionProgressPct?: number;
  captionProgressText?: string;
  captionErrorText?: string;
  isGeneratingTts?: boolean;
  ttsProgress?: { done: number; total: number };
  captionLanguage?: string;
  onChangeCaptionLanguage?: (lang: string) => void;
  bilingualSubtitles?: boolean;
  onToggleBilingualSubtitles?: (val: boolean) => void;
  bilingualTargetLang?: string;
  onChangeBilingualTargetLang?: (lang: string) => void;
  languageOptions?: Array<{ code: string; label: string }>;
  ttsSourceTrack?: 'primary' | 'bilingual';
  onChangeTtsSourceTrack?: (src: 'primary' | 'bilingual') => void;
  ttsLang?: string;
  onChangeTtsLang?: (lang: string) => void;
  ttsGender?: 'all' | 'male' | 'female';
  onChangeTtsGender?: (g: 'all' | 'male' | 'female') => void;
  ttsPresetId?: string;
  onChangeTtsPresetId?: (id: string) => void;
  ttsSyncMode?: 'fit' | 'natural';
  onChangeTtsSyncMode?: (mode: 'fit' | 'natural') => void;
  ttsPresets?: Array<{ id: string; label: string; gender: 'male' | 'female' }>;
  onRunBatchTts?: () => void;
  onStopTts?: () => void;
  onSpeakSubtitleTts?: (text: string, clipId?: string) => void;
  loadingNoteClipId?: string | null;
  speakingNoteClipId?: string | null;
  captionEngineMode?: 'auto' | 'local' | 'cloud' | 'live';
  onChangeCaptionEngineMode?: (mode: 'auto' | 'local' | 'cloud' | 'live') => void;
  removeFillerWords?: boolean;
  onToggleRemoveFillerWords?: (val: boolean) => void;
  onImportSrtFile?: () => void;
  externalToast?: { id: number; text: string } | null;
  requestedDrawer?: MobileDrawerType;
  onClearRequestedDrawer?: () => void;
  isAuthenticated?: boolean;
  onRequireAuth?: () => void;
  missingMediaClips?: Array<{
    clipId: string;
    name: string;
    byteSize?: number;
    mediaKind?: string;
    mediaStorageKey?: string;
    mediaCardId?: string;
  }>;
  onRelinkMediaFiles?: (
    files: FileList | File[],
    target?: { clipId?: string; mediaCardId?: string; mediaStorageKey?: string }
  ) => void;
  onScanDirectoryForRelink?: () => void;
  onRemoveMissingMedia?: () => void;
  onDismissMissingMedia?: () => void;
  onAutoBeats?: (mode?: 'beat1' | 'beat2' | 'clear') => void;
  onSnapClipsToBeats?: () => void;
}

export type MobileDrawerType =
  | 'audio'
  | 'text'
  | 'text_edit'
  | 'stickers'
  | 'effects'
  | 'vfx3d_edit'
  | 'transitions'
  | 'ratio'
  | 'filters'
  | 'mask'
  | 'chroma'
  | 'motif_edit'
  | 'animation'
  | 'pip_style'
  | 'adjust'
  | 'speed'
  | 'volume'
  | null;

function triggerHapticFeedback(durationMs: number = 12): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore haptic error on unsupported devices
  }
}

export const MobileWorkstation: React.FC<MobileWorkstationProps> = ({
  clips,
  timelineTracks,
  playheadSec,
  totalTimelineDuration,
  isPlaying,
  aspectRatio,
  previewQuality,
  selectedClipId,
  selectedClipIds,
  currentClip,
  historyPastLength,
  historyFutureLength,
  trackHidden,
  trackMuted,
  coverDataUrl,
  themeMode,
  language,
  onChangeLanguage,
  projectName,
  onPlayheadChange,
  onTogglePlay,
  onStepFrame,
  onUndo,
  onRedo,
  onSplitClip,
  onTrimStartToPlayhead,
  onTrimEndToPlayhead,
  onDeleteSelected,
  onSelectClip,
  onUpdateClipProp,
  onBatchUpdateClipProps,
  onBatchUpdateClips,
  onCommitBatchClips,
  onOpenAiDirector,
  onFlipHorizontal,
  onSetAspectRatio,
  onSetPreviewQuality,
  onToggleTheme,
  onExitToHome,
  onOpenExport,
  onAddMedia,
  onDropResource,
  onApplyTransitionToAll,
  onOpenCropModal,
  onToggleTrackMute,
  onCaptureCover,
  markers = [],
  onAddMarker,
  renderPlayer,
  onReorderClips,
  onDuplicateClip,
  onToggleClipOverlay,
  onAddOverlayMedia,
  onGenerateAutoCaptions,
  onStopAutoCaptions,
  isGeneratingCaptions = false,
  captionProgressPct = 0,
  captionProgressText = '',
  captionErrorText = '',
  isGeneratingTts = false,
  ttsProgress = { done: 0, total: 0 },
  captionLanguage = 'auto',
  onChangeCaptionLanguage,
  bilingualSubtitles = false,
  onToggleBilingualSubtitles,
  bilingualTargetLang = 'en',
  onChangeBilingualTargetLang,
  languageOptions = [],
  ttsSourceTrack = 'primary',
  onChangeTtsSourceTrack,
  ttsLang = 'vi',
  onChangeTtsLang,
  ttsGender = 'all',
  onChangeTtsGender,
  ttsPresetId = 'female_soft',
  onChangeTtsPresetId,
  ttsSyncMode = 'fit',
  onChangeTtsSyncMode,
  ttsPresets = [],
  onRunBatchTts,
  onStopTts,
  onSpeakSubtitleTts,
  loadingNoteClipId = null,
  speakingNoteClipId = null,
  captionEngineMode = 'auto',
  onChangeCaptionEngineMode,
  removeFillerWords = false,
  onToggleRemoveFillerWords,
  onImportSrtFile,
  externalToast = null,
  requestedDrawer = null,
  onClearRequestedDrawer,
  isAuthenticated = true,
  onRequireAuth,
  missingMediaClips = [],
  onRelinkMediaFiles,
  onScanDirectoryForRelink,
  onRemoveMissingMedia,
  onDismissMissingMedia,
  onAutoBeats,
  onSnapClipsToBeats,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [mobileToastMsg, setMobileToastMsg] = useState<string | null>(null);
  const [showMobileSafeZone, setShowMobileSafeZone] = useState(false);
  const mobileRelinkInputRef = useRef<HTMLInputElement | null>(null);
  const pendingMobileRelinkTargetRef = useRef<{
    clipId?: string;
    mediaCardId?: string;
    mediaStorageKey?: string;
  } | null>(null);
  const mobileToastTimerRef = useRef<number | null>(null);
  const triggerMobileToast = useCallback((msg: string) => {
    setMobileToastMsg(msg);
    if (mobileToastTimerRef.current) window.clearTimeout(mobileToastTimerRef.current);
    mobileToastTimerRef.current = window.setTimeout(() => {
      setMobileToastMsg(null);
      mobileToastTimerRef.current = null;
    }, 2400);
  }, []);
  useEffect(() => {
    return () => {
      if (mobileToastTimerRef.current) window.clearTimeout(mobileToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (externalToast?.text) {
      triggerMobileToast(externalToast.text);
    }
  }, [externalToast, triggerMobileToast]);

  // Active bottom drawer state
  const [activeDrawer, setActiveDrawer] = useState<MobileDrawerType>(null);
  const [textEditTab, setTextEditTab] = useState<'text' | 'font' | 'color' | 'stroke' | 'style' | 'animation'>('text');

  useEffect(() => {
    if (requestedDrawer) {
      setActiveDrawer(requestedDrawer);
      onClearRequestedDrawer?.();
    }
  }, [requestedDrawer, onClearRequestedDrawer]);

  const openTextEditDrawer = useCallback((clipId?: string) => {
    if (clipId) onSelectClip(clipId);
    setTextEditTab('text');
    setActiveDrawer('text_edit');
  }, [onSelectClip]);

  // Transition Target Clip ID (the clip that receives the transition at its start seam)
  const [targetTransitionClipId, setTargetTransitionClipId] = useState<string | null>(null);
  const [transitionCategory, setTransitionCategory] = useState<'featured' | 'all' | 'basic' | 'camera' | 'mg' | 'glitch'>('all');
  const [mobileAutoTransitionSfx, setMobileAutoTransitionSfx] = useState<boolean>(false);
  const [filterCategory, setFilterCategory] = useState<'all' | 'cinema' | 'film' | 'life' | 'retro'>('all');
  const [effectCategory, setEffectCategory] = useState<string>('all');
  const [vfx3dCategory, setVfx3dCategory] = useState<Vfx3dCategoryId>('featured');
  const [vfx3dSearch, setVfx3dSearch] = useState('');
  const [vfx3dLoadFilter, setVfx3dLoadFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');
  const [transitionDuration, setTransitionDuration] = useState<number>(0.6);
  const [transitionSoftness, setTransitionSoftness] = useState<number>(50);
  const [transitionDirectionDeg, setTransitionDirectionDeg] = useState<number>(0);
  const [transitionSearch, setTransitionSearch] = useState<string>('');
  const [transitionVisibleLimit, setTransitionVisibleLimit] = useState<number>(64);

  // Resolution Menu Dropdown
  const [exportRes, setExportRes] = useState<'480p' | '720p' | '1080p' | '2k' | '4k'>(() =>
    isAuthenticated ? '1080p' : '720p'
  );
  useEffect(() => {
    if (!isAuthenticated) {
      setExportRes((prev) => (prev === '480p' || prev === '720p' ? prev : '720p'));
    }
  }, [isAuthenticated]);
  const [isResolutionMenuOpen, setIsResolutionMenuOpen] = useState(false);

  // Sticker Drawer Category & Search
  const [stickerCategory, setStickerCategory] = useState<'all' | 'cta' | 'faces' | 'flags' | 'emoji' | 'neon'>('all');
  const [stickerSearch, setStickerSearch] = useState('');

  // Audio Drawer Category & Search & Active Playing SFX
  const [audioCategory, setAudioCategory] = useState<'all' | 'tiktok' | 'meme' | 'youtube' | 'bgm' | 'sfx' | 'synth'>('all');

  useEffect(() => {
    if (typeof document === 'undefined' || !activeDrawer) return;
    const resetMobileScroll = () => {
      document
        .querySelectorAll<HTMLElement>('.fixed.inset-0.z-50 [class*="overflow-y-auto"]')
        .forEach((el) => {
          el.scrollTop = 0;
        });
    };
    resetMobileScroll();
    const rafId = window.requestAnimationFrame(resetMobileScroll);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeDrawer, transitionCategory, filterCategory, stickerCategory, audioCategory, effectCategory, vfx3dCategory, textEditTab]);

  useEffect(() => {
    setActiveDrawer(null);
    setTargetTransitionClipId(null);
    setAudioCategory('all');
    setEffectCategory('all');
    setVfx3dCategory('featured');
    setVfx3dLoadFilter('all');
    setVfx3dSearch('');
    setFilterCategory('all');
    setStickerCategory('all');
    setTransitionCategory('all');
    setTransitionSearch('');
    setTransitionVisibleLimit(64);
  }, [projectName]);

  useEffect(() => {
    if (activeDrawer !== 'transitions') {
      setTargetTransitionClipId(null);
    }
  }, [activeDrawer]);
  const [audioSearch, setAudioSearch] = useState('');
  const [activePlayingAudioId, setActivePlayingAudioId] = useState<string | null>(null);
  const sfxPreviewTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (sfxPreviewTimerRef.current !== null) {
      window.clearTimeout(sfxPreviewTimerRef.current);
      sfxPreviewTimerRef.current = null;
    }
    webAudioEngine.stopSfxPreview();
    setActivePlayingAudioId(null);
    return () => {
      webAudioEngine.stopSfxPreview();
    };
  }, [activeDrawer, audioCategory]);
  const closeAudioDrawer = useCallback(() => {
    if (sfxPreviewTimerRef.current !== null) {
      window.clearTimeout(sfxPreviewTimerRef.current);
      sfxPreviewTimerRef.current = null;
    }
    webAudioEngine.stopSfxPreview();
    setActivePlayingAudioId(null);
    setActiveDrawer(null);
  }, []);

  // 500ms Long-press Active State for Audio & Text Timeline Clips
  const [activeLongPressClipId, setActiveLongPressClipId] = useState<string | null>(null);
  const [mobileSnapGuideTimeSec, setMobileSnapGuideTimeSec] = useState<number | null>(null);
  const lastMobileSnapRef = useRef<number | null>(null);
  const [foldedLaneGroups, setFoldedLaneGroups] = useState<{
    overlay: boolean;
    audio: boolean;
    text: boolean;
    sticker: boolean;
  }>({ overlay: false, audio: false, text: false, sticker: false });

  // Touch Timeline Drag Ref
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const isDraggingTimeline = useRef(false);
  const clipsRef = useRef(clips);
  clipsRef.current = clips;
  const isMomentumScrollingRef = useRef(false);
  const scrollIdleTimerRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef(false);
  const lastProgrammaticScrollTimeRef = useRef(0);
  const dragStartX = useRef(0);
  const dragStartScrollLeft = useRef(0);
  const dragStartPlayhead = useRef(0);
  const hasDragged = useRef(false);

  // Main video clips (Track 0) sorted chronologically
  const videoClips = useMemo(
    () => clips.filter((c) => c.trackIndex === 0).sort((a, b) => a.startTime - b.startTime),
    [clips]
  );

  // Audio clips (Track 1 + stacked TTS/audio tracks 7, 13, 14, 17, 18)
  const audioClips = useMemo(
    () =>
      clips
        .filter((c) => c.trackIndex === 1 || c.trackIndex === 7 || isAudioTimelineClip(c))
        .sort((a, b) => a.startTime - b.startTime),
    [clips]
  );

  // Overlay / PIP / Motif clips (Tracks 3, 4, 5, 15, 16)
  const overlayMediaClips = useMemo(
    () =>
      clips
        .filter(
          (c) =>
            (c.trackIndex === 3 ||
              c.trackIndex === 4 ||
              c.trackIndex === 5 ||
              c.trackIndex === 15 ||
              c.trackIndex === 16) &&
            !c.subtitleText &&
            !c.stickerEmoji &&
            !isAudioTimelineClip(c) &&
            !c.name?.startsWith('Adjustment') &&
            (Boolean(c.motifConfig) ||
              Boolean(c.vfx3dConfig) ||
              Boolean(c.mediaUrl) ||
              Boolean(c.thumbnailUrl))
        )
        .sort((a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime),
    [clips]
  );

  const packClipsIntoLanes = (items: TimelineClip[]): TimelineClip[][] => {
    const lanes: TimelineClip[][] = [];
    items.forEach((clip) => {
      let placed = false;
      for (const lane of lanes) {
        const lastClip = lane[lane.length - 1];
        if (lastClip.startTime + lastClip.duration <= clip.startTime + 0.05) {
          lane.push(clip);
          placed = true;
          break;
        }
      }
      if (!placed) {
        lanes.push([clip]);
      }
    });
    return lanes;
  };

  // Audio sub-track lanes to cleanly stack overlapping audio clips
  const audioLanes = useMemo(() => packClipsIntoLanes(audioClips), [audioClips]);

  // Text clips (Tracks 2, 6, 8..12), excluding pure stickers
  const textClips = useMemo(
    () =>
      clips
        .filter(
          (c) =>
            !c.stickerEmoji &&
            (!c.stickerType || c.stickerType === 'none') &&
            (c.trackIndex === 2 ||
              c.trackIndex === 6 ||
              (c.trackIndex >= 8 && c.trackIndex <= 12) ||
              Boolean(c.subtitleText))
        )
        .sort((a, b) => a.startTime - b.startTime),
    [clips]
  );

  // Text sub-track lanes to cleanly stack overlapping text clips
  const textLanes = useMemo(() => packClipsIntoLanes(textClips), [textClips]);

  // Sticker clips (pure sticker items, excluding PIP overlays, FX & Adjustment layers)
  const stickerClips = useMemo(
    () =>
      clips
        .filter(
          (c) =>
            Boolean(c.stickerEmoji) ||
            Boolean(c.stickerType && c.stickerType !== 'none') ||
            (c.trackIndex === 3 &&
              !c.mediaUrl &&
              !c.thumbnailUrl &&
              !c.motifConfig &&
              !c.vfx3dConfig &&
              !c.visualEffect &&
              !c.filterPreset &&
              !c.name?.startsWith('Adjustment') &&
              !c.name?.startsWith('FX:'))
        )
        .sort((a, b) => a.startTime - b.startTime),
    [clips]
  );

  const stickerLanes = useMemo(() => packClipsIntoLanes(stickerClips), [stickerClips]);

  const suppressTextClickRef = useRef(false);
  const formatMobileClock = (sec: number): string => {
    const formatted = formatTimecode(sec);
    return sec >= 3600 || totalTimelineDuration >= 3600 ? formatted : formatted.slice(3, 8);
  };

  // Modal to choose media from phone / Google library
  const [showAddMediaModal, setShowAddMediaModal] = useState(false);

  // Full Screen Canvas Mode (hides timeline for edge-to-edge full canvas preview)
  const [isFullCanvasMode, setIsFullCanvasMode] = useState(false);

  // Dynamic Pixels per second for mobile timeline scale (pinch-to-zoom support)
  const [pxPerSec, setPxPerSec] = useState<number>(45);
  const [showZoomTelemetry, setShowZoomTelemetry] = useState(false);
  const zoomTelemetryTimerRef = useRef<number | null>(null);
  const flashZoomTelemetry = useCallback(() => {
    setShowZoomTelemetry(true);
    if (zoomTelemetryTimerRef.current !== null) {
      window.clearTimeout(zoomTelemetryTimerRef.current);
    }
    zoomTelemetryTimerRef.current = window.setTimeout(() => {
      setShowZoomTelemetry(false);
      zoomTelemetryTimerRef.current = null;
    }, 950);
  }, []);
  useEffect(() => {
    return () => {
      if (zoomTelemetryTimerRef.current !== null) {
        window.clearTimeout(zoomTelemetryTimerRef.current);
      }
    };
  }, []);
  const isPinchingTimeline = useRef(false);
  const wasPinchingTimeline = useRef(false);
  const timelinePinchStartDist = useRef(0);
  const timelinePinchStartPx = useRef(45);

  // Measure timeline tracks container width to center 00:00:00:00 under the stationary playhead
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const halfWidth = Math.max(120, Math.round(containerWidth / 2));

  // Memoize Timeline Ruler Marks to prevent expensive JSX recreation on every playhead tick
  const rulerMarks = useMemo(() => {
    const maxSec = Math.ceil(totalTimelineDuration) + 12;
    return Array.from({ length: maxSec + 1 }).map((_, sec) => {
      const leftPos = halfWidth + sec * pxPerSec;
      const isMajor = pxPerSec >= 50 ? true : pxPerSec >= 24 ? sec % 2 === 0 : sec % 5 === 0;
      return (
        <div
          key={sec}
          style={{ left: `${leftPos}px` }}
          className="absolute top-0 bottom-0 flex flex-col items-center pointer-events-none"
        >
          <div
            className={`w-[1px] ${
              isMajor
                ? isLight
                  ? 'h-2 bg-slate-500'
                  : 'h-2 bg-white/40'
                : isLight
                ? 'h-1 bg-slate-300'
                : 'h-1 bg-white/20'
            }`}
          />
          {isMajor && (
            <span
              className={`text-[7.5px] font-mono -ml-3 mt-0.5 leading-none ${
                isLight ? 'text-slate-600' : 'text-[#94A3B8]'
              }`}
            >
              {formatMobileClock(sec)}
            </span>
          )}
        </div>
      );
    });
  }, [totalTimelineDuration, halfWidth, pxPerSec, isLight]);

  // Target clip for adjustments (visual selected clip, active adjustment layer, video clip under playhead, or first video clip)
  const activeAdjustmentClip = useMemo(() => {
    const isVisualClip = (c: TimelineClip) =>
      !isAudioTimelineClip(c) &&
      !isAudioTimelineTrackIndex(c.trackIndex) &&
      !isTextLikeTimelineClip(c) &&
      !isStickerTimelineClip(c) &&
      !c.subtitleText &&
      !c.vfx3dConfig &&
      !(c.trackIndex === 3 && !c.mediaUrl && !c.thumbnailUrl && !c.name?.startsWith('Adjustment'));

    if (selectedClipId) {
      const found = clips.find((c) => c.id === selectedClipId);
      if (found && isVisualClip(found)) return found;
    }
    const adjLayer = clips.find(
      (c) =>
        Boolean(c.name?.startsWith('Adjustment')) &&
        playheadSec >= c.startTime &&
        playheadSec <= c.startTime + c.duration
    );
    if (adjLayer) return adjLayer;
    return (
      videoClips.find(
        (c) => playheadSec >= c.startTime && playheadSec <= c.startTime + c.duration
      ) ||
      videoClips[0] ||
      (currentClip && isVisualClip(currentClip) ? currentClip : undefined)
    );
  }, [clips, selectedClipId, videoClips, playheadSec, currentClip]);

  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    const updateW = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    updateW();
    const ro = new ResizeObserver(updateW);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Ensure timeline starts at 00:00:00:00 upon initial open
  const initialPlayheadResetRef = useRef(false);
  useEffect(() => {
    if (!initialPlayheadResetRef.current) {
      initialPlayheadResetRef.current = true;
      if (playheadSec < 0 || playheadSec > 0.05) {
        onPlayheadChange(0);
        if (timelineScrollRef.current) {
          isProgrammaticScrollRef.current = true;
          lastProgrammaticScrollTimeRef.current = Date.now();
          timelineScrollRef.current.scrollLeft = 0;
        }
      }
    }
  }, []);

  // Selected Transition Clip (falls back to currentClip / videoClips when opened from bottom dock or after clip deletion)
  const transitionClip = useMemo(
    () =>
      (targetTransitionClipId ? clips.find((c) => c.id === targetTransitionClipId) : undefined) ||
      currentClip ||
      videoClips[1] ||
      videoClips[0] ||
      null,
    [clips, targetTransitionClipId, currentClip, videoClips]
  );

  // Keep transition parameters in sync with target clip
  useEffect(() => {
    if (transitionClip?.transitionDuration !== undefined) {
      setTransitionDuration(transitionClip.transitionDuration);
    }
    setTransitionSoftness(transitionClip?.transitionSoftness ?? 50);
    setTransitionDirectionDeg(transitionClip?.transitionDirectionDeg ?? 0);
  }, [transitionClip]);

  // Play toggle with direct hardware video/audio unlock to satisfy browser user gesture policy
  const handlePlayToggle = () => {
    const vids = document.querySelectorAll<HTMLVideoElement>('video[data-player-video="true"]');
    vids.forEach((v) => {
      if (!isPlaying) {
        v.muted = Boolean(trackMuted[0]);
        const p = v.play();
        if (p !== undefined) {
          p.catch(() => {
            v.muted = true;
            v.play().catch(() => {});
          });
        }
      } else {
        v.pause();
      }
    });
    const audios = document.querySelectorAll<HTMLAudioElement>('audio[data-player-audio="true"]');
    audios.forEach((a) => {
      if (!isPlaying) {
        const p = a.play();
        if (p !== undefined) {
          p.catch(() => {});
        }
      } else {
        a.pause();
      }
    });
    onTogglePlay();
  };

  // Synchronize playhead when timeline is scrolled (swiped, dragged, momentum flicked, or wheeled)
  const handleScroll = () => {
    // 1. During active playback, timeline scroll is driven strictly by playheadSec.
    // NEVER allow programmatic scroll events to overwrite playheadSec or stop playback!
    if (isPlaying) {
      return;
    }
    // 2. Programmatic scrolls (playhead updates, zoom changes, reset to 0) must NEVER overwrite playheadSec!
    if (isProgrammaticScrollRef.current || Date.now() - lastProgrammaticScrollTimeRef.current < 200) {
      isProgrammaticScrollRef.current = false;
      return;
    }
    // 3. Only sync from scroll to playhead when user is actively touching or dragging/momentum scrolling
    if (!isDraggingTimeline.current && !hasDragged.current && !isMomentumScrollingRef.current) {
      return;
    }
    if (scrollIdleTimerRef.current !== null) {
      window.clearTimeout(scrollIdleTimerRef.current);
    }
    scrollIdleTimerRef.current = window.setTimeout(() => {
      isDraggingTimeline.current = false;
      hasDragged.current = false;
      isMomentumScrollingRef.current = false;
      scrollIdleTimerRef.current = null;
    }, 220);
    const el = timelineScrollRef.current;
    if (!el) return;
    const currentScroll = el.scrollLeft;
    const targetSec = Math.max(0, Math.min(totalTimelineDuration, currentScroll / pxPerSec));
    const roundedSec = Number(targetSec.toFixed(2));
    if (Math.abs(roundedSec - playheadSec) >= 0.02) {
      onPlayheadChange(roundedSec);
    }
  };

  // Handle Touch Scrubbing & 2-finger Pinch-to-zoom on Timeline
  const handleTouchStart = (e: React.TouchEvent) => {
    if (scrollIdleTimerRef.current !== null) {
      window.clearTimeout(scrollIdleTimerRef.current);
      scrollIdleTimerRef.current = null;
    }
    isMomentumScrollingRef.current = false;
    if (e.touches.length === 2) {
      isDraggingTimeline.current = false;
      isPinchingTimeline.current = true;
      wasPinchingTimeline.current = true;
      lastProgrammaticScrollTimeRef.current = Date.now();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      timelinePinchStartDist.current = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      timelinePinchStartPx.current = pxPerSec;
      dragStartPlayhead.current = playheadSec;
      return;
    }
    if (isPlaying) {
      onTogglePlay();
    }
    isDraggingTimeline.current = true;
    hasDragged.current = false;
    dragStartX.current = e.touches[0].clientX;
    dragStartScrollLeft.current = timelineScrollRef.current?.scrollLeft || 0;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isPinchingTimeline.current && e.touches.length === 2) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const ratio = dist / Math.max(10, timelinePinchStartDist.current);
      const nextPx = Math.round(Math.max(12, Math.min(220, timelinePinchStartPx.current * ratio)));
      setPxPerSec(nextPx);
      flashZoomTelemetry();
      if (timelineScrollRef.current) {
        isProgrammaticScrollRef.current = true;
        lastProgrammaticScrollTimeRef.current = Date.now();
        timelineScrollRef.current.scrollLeft = Math.round(dragStartPlayhead.current * nextPx);
      }
      return;
    }
    if (wasPinchingTimeline.current || isPinchingTimeline.current) {
      return;
    }
    if (e.touches.length === 1) {
      const dx = e.touches[0].clientX - dragStartX.current;
      if (Math.abs(dx) > 3) {
        hasDragged.current = true;
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) {
      if (isPinchingTimeline.current) {
        lastProgrammaticScrollTimeRef.current = Date.now();
      }
      isPinchingTimeline.current = false;
    }
    if (e.touches.length === 0) {
      const endedAfterPinch = wasPinchingTimeline.current;
      if (wasPinchingTimeline.current) {
        wasPinchingTimeline.current = false;
        hasDragged.current = false;
      }
      if (!endedAfterPinch && hasDragged.current) {
        isMomentumScrollingRef.current = true;
      }
      // Allow inertial scroll momentum to finish before disarming drag state
      if (scrollIdleTimerRef.current !== null) {
        window.clearTimeout(scrollIdleTimerRef.current);
      }
      scrollIdleTimerRef.current = window.setTimeout(() => {
        isDraggingTimeline.current = false;
        hasDragged.current = false;
        isMomentumScrollingRef.current = false;
        scrollIdleTimerRef.current = null;
      }, 240);
    }
  };

  // Mobile Touch & Mouse Drag Trimming on Selected Clip Edge (Hard capped by source duration)
  const handleRightHandleTouchStart = (clip: TimelineClip, e: React.TouchEvent) => {
    e.stopPropagation();
    isDraggingTimeline.current = false;
    const startX = e.touches[0].clientX;
    const origDuration = clip.duration;
    const speed = clip.speed && clip.speed > 0 ? clip.speed : 1.0;
    const maxAllowedDur =
      clip.sourceDuration && clip.sourceDuration > 0
        ? Math.max(0.4, (clip.sourceDuration - (clip.sourceIn || 0)) / speed)
        : Math.max(origDuration + 120, 300);

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      if (ev.cancelable) ev.preventDefault();
      const dx = ev.touches[0].clientX - startX;
      const deltaSec = dx / pxPerSec;
      const desiredDur = origDuration + deltaSec;
      const clampedDur = Number(Math.max(0.4, Math.min(maxAllowedDur, desiredDur)).toFixed(2));
      onUpdateClipProp('duration', clampedDur, clip.id);
    };

    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
  };

  const handleRightHandleMouseDown = (clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    isDraggingTimeline.current = false;
    const startX = e.clientX;
    const origDuration = clip.duration;
    const speed = clip.speed && clip.speed > 0 ? clip.speed : 1.0;
    const maxAllowedDur =
      clip.sourceDuration && clip.sourceDuration > 0
        ? Math.max(0.4, (clip.sourceDuration - (clip.sourceIn || 0)) / speed)
        : Math.max(origDuration + 120, 300);

    const onMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const deltaSec = dx / pxPerSec;
      const desiredDur = origDuration + deltaSec;
      const clampedDur = Number(Math.max(0.4, Math.min(maxAllowedDur, desiredDur)).toFixed(2));
      onUpdateClipProp('duration', clampedDur, clip.id);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // State to smoothly visualize Track 0 clip indenting inward during left-handle drag
  const [activeLeftTrim, setActiveLeftTrim] = useState<{
    clipId: string;
    startOffsetSec: number;
    durationSec: number;
    sourceIn: number;
  } | null>(null);
  const activeLeftTrimRef = useRef<{
    clipId: string;
    startOffsetSec: number;
    durationSec: number;
    sourceIn: number;
  } | null>(null);

  const handleLeftHandleTouchStart = (clip: TimelineClip, e: React.TouchEvent) => {
    e.stopPropagation();
    isDraggingTimeline.current = false;
    const startX = e.touches[0].clientX;
    const origStartTime = clip.startTime;
    const origDuration = clip.duration;
    const sourceIn = clip.sourceIn || 0;
    const speed = clip.speed || 1.0;
    let hasMoved = false;
    let lastNewStart = origStartTime;
    let lastNewDur = origDuration;
    let lastNewSourceIn = sourceIn;

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      if (ev.cancelable) ev.preventDefault();
      const dx = ev.touches[0].clientX - startX;
      if (Math.abs(dx) > 3) hasMoved = true;
      const deltaSec = dx / pxPerSec;
      const maxDelta = origDuration - 0.3;
      const minDelta = Math.max(-origStartTime, -sourceIn / speed);
      const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
      lastNewStart = Number((origStartTime + clampedDelta).toFixed(2));
      lastNewDur = Number(Math.max(0.3, origDuration - clampedDelta).toFixed(2));
      lastNewSourceIn = Number(Math.max(0, sourceIn + clampedDelta * speed).toFixed(2));
      const trimState = {
        clipId: clip.id,
        startOffsetSec: lastNewStart,
        durationSec: lastNewDur,
        sourceIn: lastNewSourceIn,
      };
      activeLeftTrimRef.current = trimState;
      setActiveLeftTrim(trimState);
    };

    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      activeLeftTrimRef.current = null;
      setActiveLeftTrim(null);
      if (hasMoved) {
        if (clip.trackIndex === 0) {
          const latestClips = clipsRef.current.map((c) =>
            c.id === clip.id
              ? { ...c, startTime: lastNewStart, duration: lastNewDur, sourceIn: lastNewSourceIn }
              : c
          );
          const updatedClips = packTrackClipsContiguously(latestClips, 0);
          onReorderClips?.(updatedClips);
          const packedClip = updatedClips.find((c) => c.id === clip.id);
          const targetPlayhead = packedClip && packedClip.startTime > 0.08 ? Number(packedClip.startTime.toFixed(2)) : 0;
          onPlayheadChange(targetPlayhead);
          if (timelineScrollRef.current) {
            isProgrammaticScrollRef.current = true;
            lastProgrammaticScrollTimeRef.current = Date.now();
            timelineScrollRef.current.scrollLeft = Math.round(targetPlayhead * pxPerSec);
          }
        }
      }
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
  };

  const handleLeftHandleMouseDown = (clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    isDraggingTimeline.current = false;
    const startX = e.clientX;
    const origStartTime = clip.startTime;
    const origDuration = clip.duration;
    const sourceIn = clip.sourceIn || 0;
    const speed = clip.speed || 1.0;
    let hasMoved = false;
    let lastNewStart = origStartTime;
    let lastNewDur = origDuration;
    let lastNewSourceIn = sourceIn;

    const onMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 3) hasMoved = true;
      const deltaSec = dx / pxPerSec;
      const maxDelta = origDuration - 0.3;
      const minDelta = Math.max(-origStartTime, -sourceIn / speed);
      const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
      lastNewStart = Number((origStartTime + clampedDelta).toFixed(2));
      lastNewDur = Number(Math.max(0.3, origDuration - clampedDelta).toFixed(2));
      lastNewSourceIn = Number(Math.max(0, sourceIn + clampedDelta * speed).toFixed(2));
      const trimState = {
        clipId: clip.id,
        startOffsetSec: lastNewStart,
        durationSec: lastNewDur,
        sourceIn: lastNewSourceIn,
      };
      activeLeftTrimRef.current = trimState;
      setActiveLeftTrim(trimState);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      activeLeftTrimRef.current = null;
      setActiveLeftTrim(null);
      if (hasMoved) {
        if (clip.trackIndex === 0) {
          const latestClips = clipsRef.current.map((c) =>
            c.id === clip.id
              ? { ...c, startTime: lastNewStart, duration: lastNewDur, sourceIn: lastNewSourceIn }
              : c
          );
          const updatedClips = packTrackClipsContiguously(latestClips, 0);
          onReorderClips?.(updatedClips);
          const packedClip = updatedClips.find((c) => c.id === clip.id);
          const targetPlayhead = packedClip && packedClip.startTime > 0.08 ? Number(packedClip.startTime.toFixed(2)) : 0;
          onPlayheadChange(targetPlayhead);
          if (timelineScrollRef.current) {
            isProgrammaticScrollRef.current = true;
            lastProgrammaticScrollTimeRef.current = Date.now();
            timelineScrollRef.current.scrollLeft = Math.round(targetPlayhead * pxPerSec);
          }
        }
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Reorder mode states and handlers (1000ms long-press -> exact grabOffsetX + rAF translate3d)
  const [isReordering, setIsReordering] = useState(false);
  const [reorderDraggingClipId, setReorderDraggingClipId] = useState<string | null>(null);
  const [reorderClips, setReorderClips] = useState<TimelineClip[]>([]);
  const [reorderFingerOffsetX, setReorderFingerOffsetX] = useState<number>(0);
  const isReorderingRef = useRef(false);
  const reorderDraggingClipIdRef = useRef<string | null>(null);
  const reorderClipsRef = useRef<TimelineClip[]>([]);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const longPressStartPos = useRef<{ x: number; y: number } | null>(null);
  const reorderWindowCleanupRef = useRef<(() => void) | null>(null);
  const preReorderMouseUpCleanupRef = useRef<(() => void) | null>(null);
  const reorderGrabOffsetXRef = useRef<number>(24);
  const reorderSlotStartXRef = useRef<number>(0);
  const reorderRafIdRef = useRef<number | null>(null);
  const latestFingerClientXRef = useRef<number>(0);

  const startReorderTimer = (clip: TimelineClip, clientX: number, clientY: number, clipEl?: HTMLElement | null) => {
    if (isReorderingRef.current) return;
    longPressStartPos.current = { x: clientX, y: clientY };
    const clipRect = clipEl?.getBoundingClientRect();
    const rawGrab = clipRect ? clientX - clipRect.left : 24;
    reorderGrabOffsetXRef.current = Math.max(8, Math.min(40, rawGrab));

    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    preReorderMouseUpCleanupRef.current?.();
    const onPreTimerMouseUp = () => {
      cancelReorderTimer();
    };
    window.addEventListener('mouseup', onPreTimerMouseUp, { once: true });
    preReorderMouseUpCleanupRef.current = () => {
      window.removeEventListener('mouseup', onPreTimerMouseUp);
      preReorderMouseUpCleanupRef.current = null;
    };
    longPressTimerRef.current = setTimeout(() => {
      preReorderMouseUpCleanupRef.current?.();
      isDraggingTimeline.current = false;
      hasDragged.current = false;
      triggerHapticFeedback(30);
      isReorderingRef.current = true;
      setIsReordering(true);
      reorderDraggingClipIdRef.current = clip.id;
      setReorderDraggingClipId(clip.id);
      reorderClipsRef.current = [...videoClips];
      setReorderClips([...videoClips]);

      const idx = videoClips.findIndex((c) => c.id === clip.id);
      const scrollEl = timelineScrollRef.current;
      latestFingerClientXRef.current = clientX;
      window.requestAnimationFrame(() => {
        if (scrollEl) {
          const totalStripW = videoClips.length * 56;
          const centerScroll = Math.max(0, Math.round(totalStripW / 2 - 28));
          isProgrammaticScrollRef.current = true;
          lastProgrammaticScrollTimeRef.current = Date.now();
          scrollEl.scrollLeft = Math.min(centerScroll, Math.max(0, idx * 56 - 24));
        }
        const rect = scrollEl?.getBoundingClientRect();
        const cardLeftInViewport =
          (rect?.left || 0) + halfWidth - (scrollEl?.scrollLeft || 0) + Math.max(0, idx) * 56;
        reorderSlotStartXRef.current = cardLeftInViewport + reorderGrabOffsetXRef.current;
        setReorderFingerOffsetX(latestFingerClientXRef.current - reorderSlotStartXRef.current);
      });
      longPressTimerRef.current = null;

      const onWindowTouchMove = (ev: TouchEvent) => {
        if (ev.touches.length > 0) {
          if (ev.cancelable) ev.preventDefault();
          handleReorderMove(ev.touches[0].clientX);
        }
      };
      const onWindowPointerMove = (ev: PointerEvent) => {
        handleReorderMove(ev.clientX);
      };
      const onWindowEnd = () => {
        reorderWindowCleanupRef.current?.();
        handleReorderEnd();
      };
      reorderWindowCleanupRef.current?.();
      window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
      window.addEventListener('touchend', onWindowEnd);
      window.addEventListener('touchcancel', onWindowEnd);
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onWindowEnd);
      reorderWindowCleanupRef.current = () => {
        window.removeEventListener('touchmove', onWindowTouchMove);
        window.removeEventListener('touchend', onWindowEnd);
        window.removeEventListener('touchcancel', onWindowEnd);
        window.removeEventListener('pointermove', onWindowPointerMove);
        window.removeEventListener('pointerup', onWindowEnd);
        reorderWindowCleanupRef.current = null;
      };
    }, 1000);
  };

  const checkCancelReorderTimer = (clientX: number, clientY: number) => {
    if (!longPressTimerRef.current || !longPressStartPos.current) return;
    const dx = Math.abs(clientX - longPressStartPos.current.x);
    const dy = Math.abs(clientY - longPressStartPos.current.y);
    if (dx > 10 || dy > 10) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const cancelReorderTimer = () => {
    preReorderMouseUpCleanupRef.current?.();
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleReorderMove = (clientX: number) => {
    if (!isReorderingRef.current || !reorderDraggingClipIdRef.current) return;
    latestFingerClientXRef.current = clientX;

    if (reorderRafIdRef.current !== null) return;
    reorderRafIdRef.current = requestAnimationFrame(() => {
      reorderRafIdRef.current = null;
      if (!isReorderingRef.current || !reorderDraggingClipIdRef.current) return;

      const fx = latestFingerClientXRef.current;
      const scrollEl = timelineScrollRef.current;
      if (!scrollEl) return;
      const rect = scrollEl.getBoundingClientRect();
      // Edge auto-scroll when dragging near left/right edge of screen
      const edgeZone = 56;
      if (fx < rect.left + edgeZone) {
        const prevLeft = scrollEl.scrollLeft;
        scrollEl.scrollLeft = Math.max(0, prevLeft - 10);
        if (scrollEl.scrollLeft !== prevLeft) {
          reorderSlotStartXRef.current += prevLeft - scrollEl.scrollLeft;
          requestAnimationFrame(() => handleReorderMove(latestFingerClientXRef.current));
        }
      } else if (fx > rect.right - edgeZone) {
        const prevLeft = scrollEl.scrollLeft;
        scrollEl.scrollLeft = Math.min(scrollEl.scrollWidth - scrollEl.clientWidth, prevLeft + 10);
        if (scrollEl.scrollLeft !== prevLeft) {
          reorderSlotStartXRef.current += prevLeft - scrollEl.scrollLeft;
          requestAnimationFrame(() => handleReorderMove(latestFingerClientXRef.current));
        }
      }
      const cardStep = 56;
      const localX = fx - rect.left + scrollEl.scrollLeft - halfWidth - reorderGrabOffsetXRef.current + 24;
      const currentClips = reorderClipsRef.current;
      const targetIdx = Math.max(0, Math.min(currentClips.length - 1, Math.floor(localX / cardStep)));
      const currentIdx = currentClips.findIndex((c) => c.id === reorderDraggingClipIdRef.current);

      if (currentIdx !== -1 && currentIdx !== targetIdx) {
        const next = [...currentClips];
        const [removed] = next.splice(currentIdx, 1);
        next.splice(targetIdx, 0, removed);
        reorderClipsRef.current = next;
        setReorderClips(next);
        reorderSlotStartXRef.current =
          rect.left + halfWidth - scrollEl.scrollLeft + targetIdx * cardStep + reorderGrabOffsetXRef.current;
        triggerHapticFeedback(25);
      }
      setReorderFingerOffsetX(fx - reorderSlotStartXRef.current);
    });
  };

  const handleReorderEnd = () => {
    cancelReorderTimer();
    if (reorderRafIdRef.current !== null) {
      cancelAnimationFrame(reorderRafIdRef.current);
      reorderRafIdRef.current = null;
    }
    if (isReorderingRef.current) {
      let cursor = 0;
      const reorderedMap = new Map<string, TimelineClip>();
      for (const c of reorderClipsRef.current) {
        reorderedMap.set(c.id, {
          ...c,
          startTime: Number(cursor.toFixed(2)),
        });
        cursor += c.duration;
      }
      const finalClips = clipsRef.current.map((c) => reorderedMap.get(c.id) || c);
      onReorderClips?.(packTrackClipsContiguously(finalClips, 0));
      isReorderingRef.current = false;
      reorderDraggingClipIdRef.current = null;
      setIsReordering(false);
      setReorderDraggingClipId(null);
      setReorderFingerOffsetX(0);
    }
  };

  // Auto-scroll timeline when dragging Text or Audio clips near viewport edges (Requirement 3)
  const edgeAutoScrollRafRef = useRef<number | null>(null);
  const edgeAutoScrollStateRef = useRef<{
    active: boolean;
    speed: number;
    clipId: string;
    onScrollStep: (deltaPx: number) => void;
  } | null>(null);

  const stopEdgeAutoScroll = () => {
    if (edgeAutoScrollRafRef.current !== null) {
      cancelAnimationFrame(edgeAutoScrollRafRef.current);
      edgeAutoScrollRafRef.current = null;
    }
    edgeAutoScrollStateRef.current = null;
  };

  useEffect(() => {
    return () => {
      cancelReorderTimer();
      reorderWindowCleanupRef.current?.();
      stopEdgeAutoScroll();
      if (reorderRafIdRef.current !== null) {
        cancelAnimationFrame(reorderRafIdRef.current);
        reorderRafIdRef.current = null;
      }
    };
  }, []);

  const checkAndUpdateEdgeAutoScroll = (
    clientX: number,
    clipId: string,
    onScrollStep: (deltaPx: number) => void
  ) => {
    const scrollEl = timelineScrollRef.current;
    if (!scrollEl) return;
    const rect = scrollEl.getBoundingClientRect();
    const edgeMargin = 44;
    let speed = 0;

    if (clientX > rect.right - edgeMargin) {
      const dist = clientX - (rect.right - edgeMargin);
      speed = Math.min(16, Math.max(3, dist / 2.5));
    } else if (clientX < rect.left + edgeMargin) {
      const dist = rect.left + edgeMargin - clientX;
      speed = -Math.min(16, Math.max(3, dist / 2.5));
    }

    if (speed === 0) {
      stopEdgeAutoScroll();
      return;
    }

    edgeAutoScrollStateRef.current = {
      active: true,
      speed,
      clipId,
      onScrollStep,
    };

    if (edgeAutoScrollRafRef.current === null) {
      const loop = () => {
        const state = edgeAutoScrollStateRef.current;
        const el = timelineScrollRef.current;
        if (!state || !state.active || !el) {
          edgeAutoScrollRafRef.current = null;
          return;
        }

        const prevScroll = el.scrollLeft;
        isProgrammaticScrollRef.current = true;
        lastProgrammaticScrollTimeRef.current = Date.now();
        el.scrollLeft += state.speed;
        const actualDeltaPx = el.scrollLeft - prevScroll;

        if (actualDeltaPx !== 0) {
          state.onScrollStep(actualDeltaPx);
        }

        edgeAutoScrollRafRef.current = requestAnimationFrame(loop);
      };
      edgeAutoScrollRafRef.current = requestAnimationFrame(loop);
    }
  };

  const resolveSnappedMobileStart = (
    clip: TimelineClip,
    rawStartSec: number,
    snapTargets: ReturnType<typeof collectTimelineSnapPoints>,
    withHaptic: boolean
  ): number => {
    const res = snapRangeToTargets(rawStartSec, clip.duration, snapTargets, {
      pixelsPerSecond: pxPerSec,
      snapTolerancePx: 14,
      minStartSec: 0,
      snapEdges: 'both',
    });
    const nextGuide = res.snapped ? res.guideLineTimeSec : null;
    if (nextGuide !== lastMobileSnapRef.current) {
      lastMobileSnapRef.current = nextGuide;
      setMobileSnapGuideTimeSec(nextGuide);
      if (withHaptic && nextGuide !== null) {
        triggerHapticFeedback(12);
      }
    }
    return Number(res.snappedStartSec.toFixed(2));
  };

  // Audio Timeline Drag & Trim Handlers (with 500ms long-press guard, magnetic snapping & source duration clamp)
  const handleAudioDragTouchStart = (clip: TimelineClip, e: React.TouchEvent) => {
    // Note: Do not call e.stopPropagation() here so swipe gestures can scroll the timeline naturally!
    const startX = e.touches[0].clientX;
    const startY = e.touches[0].clientY;
    let accumulatedScrollDeltaPx = 0;
    let curFingerDx = 0;
    const origStartTime = clip.startTime;
    const snapTargets = collectTimelineSnapPoints({
      clips: clipsRef.current,
      excludeClipIds: [clip.id],
      playheadTimeSec: playheadSec,
      markers,
    });

    let isUnlocked = false;
    let timer: number | null = null;

    const cleanup = () => {
      stopEdgeAutoScroll();
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };

    timer = window.setTimeout(() => {
      isUnlocked = true;
      suppressTextClickRef.current = true;
      setActiveLongPressClipId(clip.id);
      isDraggingTimeline.current = false;
      triggerHapticFeedback(40);
    }, 500);

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      const curX = ev.touches[0].clientX;
      const curY = ev.touches[0].clientY;
      const dist = Math.hypot(curX - startX, curY - startY);

      if (!isUnlocked) {
        // If finger moved > 14px before 500ms, abort long-press and let timeline scroll
        if (dist > 14) {
          cleanup();
        }
        return;
      }

      // 500ms held: lock timeline scroll and drag clip
      if (ev.cancelable) ev.preventDefault();
      isDraggingTimeline.current = false;
      suppressTextClickRef.current = true;
      curFingerDx = curX - startX;
      const totalDx = curFingerDx + accumulatedScrollDeltaPx;
      const deltaSec = totalDx / pxPerSec;
      const newStart = resolveSnappedMobileStart(clip, Math.max(0, origStartTime + deltaSec), snapTargets, true);

      onUpdateClipProp('startTime', newStart, clip.id);

      checkAndUpdateEdgeAutoScroll(curX, clip.id, (deltaPx) => {
        accumulatedScrollDeltaPx += deltaPx;
        const scrollTotalDx = curFingerDx + accumulatedScrollDeltaPx;
        const scrollStart = resolveSnappedMobileStart(
          clip,
          Math.max(0, origStartTime + scrollTotalDx / pxPerSec),
          snapTargets,
          false
        );
        onUpdateClipProp('startTime', scrollStart, clip.id);
      });
    };

    const onTouchEnd = () => {
      cleanup();
      lastMobileSnapRef.current = null;
      setMobileSnapGuideTimeSec(null);
      if (isUnlocked) {
        setActiveLongPressClipId(null);
      }
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
  };

  const handleAudioDragMouseDown = (clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveLongPressClipId(clip.id);
    isDraggingTimeline.current = false;
    const startX = e.clientX;
    let accumulatedScrollDeltaPx = 0;
    let curMouseDx = 0;
    const origStartTime = clip.startTime;
    const snapTargets = collectTimelineSnapPoints({
      clips: clipsRef.current,
      excludeClipIds: [clip.id],
      playheadTimeSec: playheadSec,
      markers,
    });

    const onMouseMove = (ev: MouseEvent) => {
      curMouseDx = ev.clientX - startX;
      if (Math.abs(curMouseDx) > 4) {
        suppressTextClickRef.current = true;
      }
      const totalDx = curMouseDx + accumulatedScrollDeltaPx;
      const deltaSec = totalDx / pxPerSec;
      const newStart = resolveSnappedMobileStart(clip, Math.max(0, origStartTime + deltaSec), snapTargets, false);

      onUpdateClipProp('startTime', newStart, clip.id);

      checkAndUpdateEdgeAutoScroll(ev.clientX, clip.id, (deltaPx) => {
        accumulatedScrollDeltaPx += deltaPx;
        const scrollTotalDx = curMouseDx + accumulatedScrollDeltaPx;
        const scrollStart = resolveSnappedMobileStart(
          clip,
          Math.max(0, origStartTime + scrollTotalDx / pxPerSec),
          snapTargets,
          false
        );
        onUpdateClipProp('startTime', scrollStart, clip.id);
      });
    };

    const onMouseUp = () => {
      stopEdgeAutoScroll();
      lastMobileSnapRef.current = null;
      setMobileSnapGuideTimeSec(null);
      setActiveLongPressClipId(null);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Audio Left & Right Trim Handlers (clamps strictly up to maximum source duration)
  const handleAudioTrimTouchStart = (clip: TimelineClip, isLeft: boolean, e: React.TouchEvent) => {
    e.stopPropagation();
    isDraggingTimeline.current = false;
    const startX = e.touches[0].clientX;
    const origStartTime = clip.startTime;
    const origDuration = clip.duration;
    const sourceIn = clip.sourceIn || 0;
    const speed = clip.speed || 1.0;
    const maxAllowedDur =
      clip.sourceDuration && clip.sourceDuration > 0
        ? Math.max(0.3, (clip.sourceDuration - sourceIn) / speed)
        : Math.max(origDuration + 120, 300);
    const snapThreshold = 14 / pxPerSec;
    const snapPoints = [
      playheadSec,
      ...clips.filter((c) => c.id !== clip.id).flatMap((c) => [c.startTime, c.startTime + c.duration]),
    ];

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      if (ev.cancelable) ev.preventDefault();
      const dx = ev.touches[0].clientX - startX;
      const deltaSec = dx / pxPerSec;
      if (isLeft) {
        const maxDelta = origDuration - 0.3;
        const minDelta = Math.max(-origStartTime, -sourceIn / speed);
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
        let newStart = Math.max(0, origStartTime + clampedDelta);
        let newDur = Math.max(0.3, origDuration - clampedDelta);
        let newSourceIn = Math.max(0, sourceIn + clampedDelta * speed);

        for (const sp of snapPoints) {
          if (Math.abs(newStart - sp) <= snapThreshold) {
            const snapAdj = sp - origStartTime;
            if (snapAdj >= minDelta && snapAdj <= maxDelta) {
              newStart = sp;
              newDur = Math.max(0.3, origDuration - snapAdj);
              newSourceIn = Math.max(0, sourceIn + snapAdj * speed);
              triggerHapticFeedback(12);
            }
            break;
          }
        }

        const patch = {
          startTime: Number(newStart.toFixed(2)),
          duration: Number(newDur.toFixed(2)),
          sourceIn: Number(newSourceIn.toFixed(2)),
        };
        if (onBatchUpdateClipProps) {
          onBatchUpdateClipProps(patch, clip.id, `clip:${clip.id}:audio-left-trim`);
        } else {
          onUpdateClipProp('startTime', patch.startTime, clip.id);
          onUpdateClipProp('duration', patch.duration, clip.id);
          onUpdateClipProp('sourceIn', patch.sourceIn, clip.id);
        }
      } else {
        const desiredDur = origDuration + deltaSec;
        let clampedDur = Math.max(0.3, Math.min(maxAllowedDur, desiredDur));
        const targetEnd = clip.startTime + clampedDur;

        for (const sp of snapPoints) {
          if (Math.abs(targetEnd - sp) <= snapThreshold) {
            const snappedDur = sp - clip.startTime;
            if (snappedDur >= 0.3 && snappedDur <= maxAllowedDur) {
              clampedDur = snappedDur;
              triggerHapticFeedback(12);
            }
            break;
          }
        }

        onUpdateClipProp('duration', Number(clampedDur.toFixed(2)), clip.id);
      }
    };

    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
  };

  const handleAudioTrimMouseDown = (clip: TimelineClip, isLeft: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    isDraggingTimeline.current = false;
    const startX = e.clientX;
    const origStartTime = clip.startTime;
    const origDuration = clip.duration;
    const sourceIn = clip.sourceIn || 0;
    const speed = clip.speed || 1.0;
    const maxAllowedDur =
      clip.sourceDuration && clip.sourceDuration > 0
        ? Math.max(0.3, (clip.sourceDuration - sourceIn) / speed)
        : Math.max(origDuration + 120, 300);
    const snapThreshold = 14 / pxPerSec;
    const snapPoints = [
      playheadSec,
      ...clips.filter((c) => c.id !== clip.id).flatMap((c) => [c.startTime, c.startTime + c.duration]),
    ];

    const onMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const deltaSec = dx / pxPerSec;
      if (isLeft) {
        const maxDelta = origDuration - 0.3;
        const minDelta = Math.max(-origStartTime, -sourceIn / speed);
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
        let newStart = Math.max(0, origStartTime + clampedDelta);
        let newDur = Math.max(0.3, origDuration - clampedDelta);
        let newSourceIn = Math.max(0, sourceIn + clampedDelta * speed);

        for (const sp of snapPoints) {
          if (Math.abs(newStart - sp) <= snapThreshold) {
            const snapAdj = sp - origStartTime;
            if (snapAdj >= minDelta && snapAdj <= maxDelta) {
              newStart = sp;
              newDur = Math.max(0.3, origDuration - snapAdj);
              newSourceIn = Math.max(0, sourceIn + snapAdj * speed);
            }
            break;
          }
        }

        const patch = {
          startTime: Number(newStart.toFixed(2)),
          duration: Number(newDur.toFixed(2)),
          sourceIn: Number(newSourceIn.toFixed(2)),
        };
        if (onBatchUpdateClipProps) {
          onBatchUpdateClipProps(patch, clip.id, `clip:${clip.id}:audio-left-trim`);
        } else {
          onUpdateClipProp('startTime', patch.startTime, clip.id);
          onUpdateClipProp('duration', patch.duration, clip.id);
          onUpdateClipProp('sourceIn', patch.sourceIn, clip.id);
        }
      } else {
        const desiredDur = origDuration + deltaSec;
        let clampedDur = Math.max(0.3, Math.min(maxAllowedDur, desiredDur));
        const targetEnd = clip.startTime + clampedDur;

        for (const sp of snapPoints) {
          if (Math.abs(targetEnd - sp) <= snapThreshold) {
            const snappedDur = sp - clip.startTime;
            if (snappedDur >= 0.3 && snappedDur <= maxAllowedDur) {
              clampedDur = snappedDur;
            }
            break;
          }
        }

        onUpdateClipProp('duration', Number(clampedDur.toFixed(2)), clip.id);
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Text Timeline Drag & Trim Handlers (with 500ms long-press guard, magnetic snapping & edge auto-scroll)
  const handleTextDragTouchStart = (clip: TimelineClip, e: React.TouchEvent) => {
    // Note: Do not call e.stopPropagation() here so swipe gestures can scroll the timeline naturally!
    const startX = e.touches[0].clientX;
    const startY = e.touches[0].clientY;
    let accumulatedScrollDeltaPx = 0;
    let curFingerDx = 0;
    const origStartTime = clip.startTime;
    const snapTargets = collectTimelineSnapPoints({
      clips: clipsRef.current,
      excludeClipIds: [clip.id],
      playheadTimeSec: playheadSec,
      markers,
    });

    let isUnlocked = false;
    let timer: number | null = null;

    const cleanup = () => {
      stopEdgeAutoScroll();
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };

    timer = window.setTimeout(() => {
      isUnlocked = true;
      suppressTextClickRef.current = true;
      setActiveLongPressClipId(clip.id);
      isDraggingTimeline.current = false;
      triggerHapticFeedback(40);
    }, 500);

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      const curX = ev.touches[0].clientX;
      const curY = ev.touches[0].clientY;
      const dist = Math.hypot(curX - startX, curY - startY);

      if (!isUnlocked) {
        // If moved > 14px before 500ms, cancel long-press and allow normal timeline scrolling
        if (dist > 14) {
          cleanup();
        }
        return;
      }

      // 500ms held: lock timeline scroll and drag clip
      if (ev.cancelable) ev.preventDefault();
      isDraggingTimeline.current = false;
      suppressTextClickRef.current = true;
      curFingerDx = curX - startX;
      const totalDx = curFingerDx + accumulatedScrollDeltaPx;
      const deltaSec = totalDx / pxPerSec;
      const newStart = resolveSnappedMobileStart(clip, Math.max(0, origStartTime + deltaSec), snapTargets, true);

      onUpdateClipProp('startTime', newStart, clip.id);

      checkAndUpdateEdgeAutoScroll(curX, clip.id, (deltaPx) => {
        accumulatedScrollDeltaPx += deltaPx;
        const scrollTotalDx = curFingerDx + accumulatedScrollDeltaPx;
        const scrollStart = resolveSnappedMobileStart(
          clip,
          Math.max(0, origStartTime + scrollTotalDx / pxPerSec),
          snapTargets,
          false
        );
        onUpdateClipProp('startTime', scrollStart, clip.id);
      });
    };

    const onTouchEnd = () => {
      cleanup();
      lastMobileSnapRef.current = null;
      setMobileSnapGuideTimeSec(null);
      if (isUnlocked) {
        setActiveLongPressClipId(null);
      }
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
  };

  const handleTextDragMouseDown = (clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveLongPressClipId(clip.id);
    isDraggingTimeline.current = false;
    const startX = e.clientX;
    let accumulatedScrollDeltaPx = 0;
    let curMouseDx = 0;
    const origStartTime = clip.startTime;
    const snapTargets = collectTimelineSnapPoints({
      clips: clipsRef.current,
      excludeClipIds: [clip.id],
      playheadTimeSec: playheadSec,
      markers,
    });

    const onMouseMove = (ev: MouseEvent) => {
      curMouseDx = ev.clientX - startX;
      if (Math.abs(curMouseDx) > 4) {
        suppressTextClickRef.current = true;
      }
      const totalDx = curMouseDx + accumulatedScrollDeltaPx;
      const deltaSec = totalDx / pxPerSec;
      const newStart = resolveSnappedMobileStart(clip, Math.max(0, origStartTime + deltaSec), snapTargets, false);

      onUpdateClipProp('startTime', newStart, clip.id);

      checkAndUpdateEdgeAutoScroll(ev.clientX, clip.id, (deltaPx) => {
        accumulatedScrollDeltaPx += deltaPx;
        const scrollTotalDx = curMouseDx + accumulatedScrollDeltaPx;
        const scrollStart = resolveSnappedMobileStart(
          clip,
          Math.max(0, origStartTime + scrollTotalDx / pxPerSec),
          snapTargets,
          false
        );
        onUpdateClipProp('startTime', scrollStart, clip.id);
      });
    };

    const onMouseUp = () => {
      stopEdgeAutoScroll();
      lastMobileSnapRef.current = null;
      setMobileSnapGuideTimeSec(null);
      setActiveLongPressClipId(null);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleTextTrimTouchStart = (clip: TimelineClip, isLeft: boolean, e: React.TouchEvent) => {
    e.stopPropagation();
    isDraggingTimeline.current = false;
    const startX = e.touches[0].clientX;
    const origStartTime = clip.startTime;
    const origDuration = clip.duration;
    const snapThreshold = 14 / pxPerSec;
    const snapPoints = [
      playheadSec,
      ...clips.filter((c) => c.id !== clip.id).flatMap((c) => [c.startTime, c.startTime + c.duration]),
    ];

    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 0) return;
      if (ev.cancelable) ev.preventDefault();
      const dx = ev.touches[0].clientX - startX;
      const deltaSec = dx / pxPerSec;
      if (isLeft) {
        const maxDelta = origDuration - 0.3;
        const minDelta = -origStartTime;
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
        let newStart = Math.max(0, origStartTime + clampedDelta);
        let newDur = Math.max(0.3, origDuration - clampedDelta);

        for (const sp of snapPoints) {
          if (Math.abs(newStart - sp) <= snapThreshold) {
            const snapAdj = sp - origStartTime;
            if (snapAdj >= minDelta && snapAdj <= maxDelta) {
              newStart = sp;
              newDur = Math.max(0.3, origDuration - snapAdj);
              triggerHapticFeedback(12);
            }
            break;
          }
        }

        const patch = {
          startTime: Number(newStart.toFixed(2)),
          duration: Number(newDur.toFixed(2)),
        };
        if (onBatchUpdateClipProps) {
          onBatchUpdateClipProps(patch, clip.id, `clip:${clip.id}:text-left-trim`);
        } else {
          onUpdateClipProp('startTime', patch.startTime, clip.id);
          onUpdateClipProp('duration', patch.duration, clip.id);
        }
      } else {
        const desiredDur = origDuration + deltaSec;
        let clampedDur = Number(Math.max(0.3, desiredDur).toFixed(2));
        const targetEnd = clip.startTime + clampedDur;

        for (const sp of snapPoints) {
          if (Math.abs(targetEnd - sp) <= snapThreshold) {
            const snappedDur = sp - clip.startTime;
            if (snappedDur >= 0.3) {
              clampedDur = snappedDur;
              triggerHapticFeedback(12);
            }
            break;
          }
        }

        onUpdateClipProp('duration', Number(clampedDur.toFixed(2)), clip.id);
      }
    };

    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);
  };

  const handleTextTrimMouseDown = (clip: TimelineClip, isLeft: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    isDraggingTimeline.current = false;
    const startX = e.clientX;
    const origStartTime = clip.startTime;
    const origDuration = clip.duration;
    const snapThreshold = 14 / pxPerSec;
    const snapPoints = [
      playheadSec,
      ...clips.filter((c) => c.id !== clip.id).flatMap((c) => [c.startTime, c.startTime + c.duration]),
    ];

    const onMouseMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const deltaSec = dx / pxPerSec;
      if (isLeft) {
        const maxDelta = origDuration - 0.3;
        const minDelta = -origStartTime;
        const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec));
        let newStart = Math.max(0, origStartTime + clampedDelta);
        let newDur = Math.max(0.3, origDuration - clampedDelta);

        for (const sp of snapPoints) {
          if (Math.abs(newStart - sp) <= snapThreshold) {
            const snapAdj = sp - origStartTime;
            if (snapAdj >= minDelta && snapAdj <= maxDelta) {
              newStart = sp;
              newDur = Math.max(0.3, origDuration - snapAdj);
            }
            break;
          }
        }

        const patch = {
          startTime: Number(newStart.toFixed(2)),
          duration: Number(newDur.toFixed(2)),
        };
        if (onBatchUpdateClipProps) {
          onBatchUpdateClipProps(patch, clip.id, `clip:${clip.id}:text-left-trim`);
        } else {
          onUpdateClipProp('startTime', patch.startTime, clip.id);
          onUpdateClipProp('duration', patch.duration, clip.id);
        }
      } else {
        const desiredDur = origDuration + deltaSec;
        let clampedDur = Number(Math.max(0.3, desiredDur).toFixed(2));
        const targetEnd = clip.startTime + clampedDur;

        for (const sp of snapPoints) {
          if (Math.abs(targetEnd - sp) <= snapThreshold) {
            const snappedDur = sp - clip.startTime;
            if (snappedDur >= 0.3) {
              clampedDur = snappedDur;
            }
            break;
          }
        }

        onUpdateClipProp('duration', Number(clampedDur.toFixed(2)), clip.id);
      }
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Mouse dragging on desktop with window listeners so mouse release is never lost
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (isPlaying) {
      onTogglePlay();
    }
    isDraggingTimeline.current = true;
    hasDragged.current = false;
    dragStartX.current = e.clientX;
    dragStartScrollLeft.current = timelineScrollRef.current?.scrollLeft || 0;

    const handleWindowMouseMove = (moveEv: MouseEvent) => {
      if (!isDraggingTimeline.current) return;
      const dx = moveEv.clientX - dragStartX.current;
      if (Math.abs(dx) > 3) {
        hasDragged.current = true;
      }
      if (hasDragged.current && timelineScrollRef.current) {
        timelineScrollRef.current.scrollLeft = dragStartScrollLeft.current - dx;
      }
    };

    const handleWindowMouseUp = () => {
      isDraggingTimeline.current = false;
      hasDragged.current = false;
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
  };

  // Keep timeline scroll position strictly aligned with fixed center playhead
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    if (isDraggingTimeline.current || isPinchingTimeline.current || isMomentumScrollingRef.current) return;
    const targetScroll = Math.round(playheadSec * pxPerSec);
    if (Math.abs(el.scrollLeft - targetScroll) >= 1) {
      isProgrammaticScrollRef.current = true;
      lastProgrammaticScrollTimeRef.current = Date.now();
      el.scrollLeft = targetScroll;
    }
  }, [playheadSec, pxPerSec]);

  // Click on a Transition Seam button '|' between clip i and clip i+1
  const handleOpenTransitionSeam = (clipId: string, seamTime: number) => {
    setTargetTransitionClipId(clipId);
    onPlayheadChange(Number(seamTime.toFixed(2)));
    setActiveDrawer('transitions');
  };

  const resolveMobileTransitionAutoSfxAsset = useCallback(
    (trId: string) => {
      const spec = resolveTransitionAutoSfxSpec(trId);
      if (!spec) return null;
      const sfxMeta = SFX_LIBRARY.find((s) => s.id === spec.presetId);
      const mediaUrl =
        sfxMeta?.assetUrl || buildProceduralAudioCueUrl(spec.presetId, spec.labelVi, 0.8);
      return {
        presetId: spec.presetId,
        name: isEn ? spec.labelEn : spec.labelVi,
        mediaUrl,
        durationSec: sfxMeta?.durationSec || 0.8,
        peakOffsetSec: sfxMeta?.peakOffsetSec ?? 0.12,
        volume: spec.volume,
      };
    },
    [isEn]
  );

  // Apply Transition to Current Target Clip
  const handleSelectTransition = (type: TransitionPresetType) => {
    const resolvedTarget =
      (targetTransitionClipId ? clips.find((c) => c.id === targetTransitionClipId) : undefined) ||
      currentClip ||
      videoClips[1] ||
      videoClips[0];
    if (!resolvedTarget) {
      triggerMobileToast(
        isEn
          ? 'Add video clips to Track 0 first to add transitions'
          : 'Hãy thêm video vào rãnh chính trước khi chèn chuyển tiếp'
      );
      return;
    }
    setTargetTransitionClipId(resolvedTarget.id);
    onSelectClip(resolvedTarget.id);

    if (onCommitBatchClips && (mobileAutoTransitionSfx || type === 'none')) {
      onCommitBatchClips((prev) => {
        const updated = prev.map((c) =>
          c.id === resolvedTarget.id
            ? {
                ...c,
                transitionType: type,
                transitionDuration,
                transitionSoftness,
                transitionDirectionDeg,
              }
            : c
        );
        return syncTransitionAutoSfxClips(updated, [resolvedTarget.id], (trId) =>
          mobileAutoTransitionSfx ? resolveMobileTransitionAutoSfxAsset(trId) : null
        ).clips;
      }, `clip:${resolvedTarget.id}:transition`);
      return;
    }

    if (onBatchUpdateClipProps) {
      onBatchUpdateClipProps(
        { transitionType: type, transitionDuration, transitionSoftness, transitionDirectionDeg },
        resolvedTarget.id,
        `clip:${resolvedTarget.id}:transition`
      );
    } else {
      onUpdateClipProp('transitionType', type, resolvedTarget.id);
      onUpdateClipProp('transitionDuration', transitionDuration, resolvedTarget.id);
      onUpdateClipProp('transitionSoftness', transitionSoftness, resolvedTarget.id);
      onUpdateClipProp('transitionDirectionDeg', transitionDirectionDeg, resolvedTarget.id);
    }
  };

  const handleBatchSubtitleCleanup = useCallback(
    (mode: 'punctuation' | 'wrap') => {
      const result = computeBatchSubtitleEdits(clips, mode, aspectRatio);
      if (result.updatedCount === 0) {
        triggerMobileToast(
          mode === 'punctuation'
            ? isEn
              ? 'Subtitle punctuation is already clean'
              : 'Dấu câu phụ đề đã chuẩn'
            : isEn
            ? 'Subtitle lines already fit the frame'
            : 'Các dòng phụ đề đã vừa khung'
        );
        return;
      }
      const commitKey = `subtitles:${mode}`;
      if (onCommitBatchClips) {
        onCommitBatchClips(
          (prev) => computeBatchSubtitleEdits(prev, mode, aspectRatio).nextClips,
          commitKey
        );
      } else if (onBatchUpdateClips) {
        onBatchUpdateClips(result.updates, commitKey);
      } else if (onBatchUpdateClipProps) {
        result.updates.forEach(({ id, patch }) => {
          onBatchUpdateClipProps(patch, id, commitKey);
        });
      } else {
        result.updates.forEach(({ id, patch }) => {
          if (patch.subtitleText !== undefined) {
            onUpdateClipProp('subtitleText', patch.subtitleText, id);
          }
        });
      }
      triggerHapticFeedback(12);
      triggerMobileToast(
        mode === 'punctuation'
          ? isEn
            ? `Cleaned punctuation (${result.updatedCount} clips)`
            : `Đã chuẩn hóa dấu câu (${result.updatedCount} câu)`
          : isEn
          ? `Wrapped ${result.updatedCount} subtitles (≤${result.maxChars} chars)`
          : `Đã ngắt dòng gọn ${result.updatedCount} câu (≤${result.maxChars} ký tự)`
      );
    },
    [
      clips,
      aspectRatio,
      isEn,
      onCommitBatchClips,
      onBatchUpdateClips,
      onBatchUpdateClipProps,
      onUpdateClipProp,
      triggerMobileToast,
    ]
  );

  // Theme-aware reusable surfaces for sub-docks & drawers (light/dark contrast)
  const subDockTextCls = isLight ? 'text-[#0F172A]' : 'text-[#EDEDF0]';
  const subDockTileNeutralCls = isLight
    ? 'bg-slate-100/80 text-slate-700'
    : 'bg-white/[0.06] text-[#E4E4E7]';
  const subDockTileAccentCls = isLight
    ? 'bg-[#ECFEFF] text-[#0369A1]'
    : 'bg-[#00CAE0]/12 text-[#00CAE0]';
  const subDockBackCircleCls = isLight ? 'bg-slate-100 border border-slate-200' : 'bg-white/10 border border-white/10';
  const drawerCardSurfaceCls = isLight
    ? 'bg-slate-50 border-slate-200 text-[#0F172A]'
    : 'bg-white/[0.04] border-white/10 text-white';
  const drawerInputSurfaceCls = isLight
    ? 'bg-white border-slate-300 text-[#0F172A]'
    : 'bg-[#121318] border-white/15 text-white';
  const accentLabelCls = isLight ? 'text-[#0369A1]' : 'text-[#00CAE0]';
  const renderDockBtnCls = (active?: boolean, danger?: boolean) =>
    `flex flex-col items-center justify-center gap-1 min-w-[54px] px-2 py-1.5 rounded-xl cursor-pointer transition-all active:scale-90 shrink-0 ${
      danger
        ? 'text-rose-500 hover:bg-rose-500/10'
        : active
        ? isLight
          ? 'bg-[#00CAE0]/15 text-[#0369A1] font-bold'
          : 'bg-[#00CAE0]/15 text-[#00CAE0] font-bold'
        : isLight
        ? 'text-[#334155] hover:bg-slate-100 hover:text-[#0F172A]'
        : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
    }`;
  const renderTrimLeftSvg = () => (
    <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="4" x2="12" y2="20" />
      <path d="M5 7h3v10H5" strokeDasharray="2 2" strokeOpacity="0.45" />
      <path d="M19 7h-3v10h3" />
    </svg>
  );
  const renderTrimRightSvg = () => (
    <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="4" x2="12" y2="20" />
      <path d="M5 7h3v10H5" />
      <path d="M19 7h-3v10h3" strokeDasharray="2 2" strokeOpacity="0.45" />
    </svg>
  );

  // Sticker Catalog Items
  const allStickers = useMemo<StickerCatalogItem[]>(() => {
    const raw: StickerCatalogItem[] = [
      ...GRAPHIC_BADGE_STICKERS,
      { id: 'like_thumb', uid: 'stk-like-1', label: 'Nút Like', labelEn: 'Thumbs Up', icon: '👍', cat: 'cta' },
      { id: 'bell_sub', uid: 'stk-bell-1', label: 'Chuông Đăng ký', labelEn: 'Subscribe Bell', icon: '🔔', cat: 'cta' },
      { id: 'fire_trend', uid: 'stk-sub-btn', label: 'Nút Subscribe Đỏ', labelEn: 'Red Subscribe Button', icon: '▶️', cat: 'cta' },
      { id: 'heart_love', uid: 'stk-heart-follow', label: 'Thả Tim Follow', labelEn: 'Heart Follow', icon: '❤️', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-share-now', label: 'Chia Sẻ Video', labelEn: 'Share Video', icon: '↗️', cat: 'cta' },
      ...FACE_ICON_STICKERS,
      ...TREND_EMOJI_STICKERS,
      ...WORLD_FLAG_STICKERS,
      ...NEON_SYMBOL_STICKERS,
    ];
    const seen = new Set<string>();
    return raw.filter((item) => {
      if (seen.has(item.uid)) return false;
      seen.add(item.uid);
      return true;
    });
  }, []);

  const filteredStickers = useMemo(() => {
    return allStickers.filter((stk) => {
      const matchCat =
        stickerCategory === 'all' ||
        stk.cat === stickerCategory ||
        (stickerCategory === 'neon' && stk.cat === 'neon');
      if (!matchCat) return false;
      if (!stickerSearch.trim()) return true;
      const q = stickerSearch.trim().toLowerCase();
      return (
        stk.label.toLowerCase().includes(q) ||
        (stk.labelEn && stk.labelEn.toLowerCase().includes(q))
      );
    });
  }, [allStickers, stickerCategory, stickerSearch]);

  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col overflow-hidden overscroll-y-contain select-none touch-none ${
        isLight ? 'bg-[#F8FAFC] text-[#0F172A]' : 'bg-[#0E0F13] text-[#EDEDF0]'
      }`}
    >
      {/* FULL CANVAS MODE OVERLAY (User requested 100% canvas without timeline) */}
      {isFullCanvasMode && (
        <div
          data-keep-dark="true"
          className="fixed inset-0 z-50 bg-black flex flex-col select-none touch-none animate-in fade-in duration-200"
        >
          {/* Floating Top Header in Fullscreen */}
          <div className="absolute top-3 inset-x-3 z-30 flex items-center justify-between pointer-events-none">
            <button
              type="button"
              onClick={() => setIsFullCanvasMode(false)}
              title="Thu nhỏ về bàn dựng"
              aria-label="Thu nhỏ về bàn dựng"
              className="pointer-events-auto flex items-center justify-center w-8 h-8 rounded-full bg-black/60 backdrop-blur-md text-white border border-white/20 active:scale-95 shadow-lg cursor-pointer hover:bg-black/80"
            >
              <Minimize2 className="w-4 h-4 text-[#00CAE0]" />
            </button>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white/80 border border-white/10 text-[10px] font-mono">
                <span>{aspectRatio === 'original' ? (currentClip?.nativeAspectRatio || videoClips[0]?.nativeAspectRatio || 'Gốc') : aspectRatio}</span>
                <span className="text-[#00CAE0] font-bold">{exportRes.toUpperCase()}</span>
              </div>
            </div>
          </div>

          {/* Edge-to-edge full screen video preview */}
          <div className="flex-1 w-full h-full flex items-center justify-center p-0">
            {renderPlayer({ openTextEditor: openTextEditDrawer })}
          </div>

          {/* Floating Bottom Bar in Fullscreen */}
          <div className="absolute bottom-4 inset-x-0 z-30 flex justify-center pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-full bg-black/75 backdrop-blur-md border border-white/15 shadow-2xl">
              <button
                type="button"
                onClick={() => onPlayheadChange(0)}
                className="font-mono text-xs text-white font-semibold cursor-pointer active:scale-95"
                title="Bấm để về 00:00:00:00"
              >
                {formatTimecode(playheadSec)} / {formatTimecode(totalTimelineDuration)}
              </button>
              <button
                type="button"
                onClick={handlePlayToggle}
                aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
                className="w-9 h-9 rounded-full bg-white/10 text-[#E4E4E7] flex items-center justify-center active:scale-90 shadow-md transition-transform cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsFullCanvasMode(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-white/80 cursor-pointer active:scale-90"
                title="Thu nhỏ về bàn dựng"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. TOP MOBILE HEADER BAR (Pro CapCut Mobile Studio Top Bar) */}
      <header
        className={`flex items-center justify-between gap-2 px-2.5 sm:px-3.5 pt-[env(safe-area-inset-top)] min-h-12 h-auto py-1.5 shrink-0 border-b z-40 min-w-0 ${
          isLight ? 'bg-white/95 border-[#E2E8F0]' : 'bg-[#0F1015]/95 border-[#1E2028]'
        }`}
      >
        {/* Left: Close 'X' + subtle AI Assistant trigger */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onExitToHome}
            aria-label={isEn ? 'Close editor and return home' : 'Đóng bàn dựng về Trang chủ'}
            className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors active:scale-90 shrink-0 ${
              isLight ? 'hover:bg-slate-100 text-[#0F172A]' : 'hover:bg-white/10 text-white'
            }`}
          >
            <X className="w-5 h-5 stroke-[2.2]" />
          </button>
          {onOpenAiDirector && (
            <button
              type="button"
              onClick={onOpenAiDirector}
              aria-label={isEn ? 'Open TDOCUT AI' : 'Mở TDOCUT AI'}
              title="TDOCUT AI"
              className={`flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-bold border cursor-pointer active:scale-95 transition-all shrink-0 whitespace-nowrap ${
                isLight
                  ? 'bg-[#ECFEFF] border-[#7DD3FC] text-[#0369A1]'
                  : 'bg-[#00CAE0]/12 border-[#00CAE0]/40 text-[#00CAE0]'
              }`}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>AI</span>
            </button>
          )}
        </div>

        {/* Right group: Ratio + Theme + Resolution + Primary Export CTA */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setActiveDrawer('ratio')}
            aria-label={isEn ? 'Select aspect ratio' : 'Chọn nhanh tỷ lệ khung hình'}
            title="Chọn nhanh Tỉ lệ khung hình (9:16, 16:9, 1:1)"
            className={`h-7 px-2 rounded-full text-[11px] font-mono font-semibold border cursor-pointer active:scale-95 transition-all shrink-0 whitespace-nowrap ${
              isLight
                ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                : 'bg-[#1A1C24] border-[#2A2D39] text-[#E4E4E7]'
            }`}
          >
            {aspectRatio === 'original' ? (isEn ? 'Orig' : 'Gốc') : aspectRatio}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isEn ? 'Toggle light or dark theme' : 'Đổi giao diện Sáng / Tối'}
            className={`w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              isLight ? 'bg-[#F8FAFC] border-[#CBD5E1] text-sky-600' : 'bg-[#1A1C24] border-[#2A2D39] text-amber-400'
            }`}
          >
            {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          {/* Resolution Dropdown (1080P ▾) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsResolutionMenuOpen((p) => !p)}
              aria-label={isEn ? 'Select export resolution' : 'Chọn độ phân giải xuất'}
              aria-expanded={isResolutionMenuOpen}
              className={`flex items-center gap-0.5 h-7 px-2 rounded-full text-[11px] font-semibold cursor-pointer border active:scale-95 transition-all whitespace-nowrap ${
                isLight
                  ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#1A1C24] border-[#2A2D39] text-white'
              }`}
            >
              <span className="font-mono">
                {exportRes.toUpperCase()}
              </span>
              <ChevronDown className="w-3 h-3 text-[#00CAE0]" />
            </button>

            {/* Resolution Dropdown Popover */}
            {isResolutionMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-[124] bg-black/40 backdrop-blur-xs"
                  onClick={() => setIsResolutionMenuOpen(false)}
                />
                <div
                  className={`fixed right-2 top-[calc(env(safe-area-inset-top)+46px)] w-52 max-w-[calc(100vw-16px)] p-2 rounded-xl shadow-2xl z-[125] text-xs border ${
                    isLight
                      ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#1B1D26] border-[#313543] text-white'
                  }`}
                >
                  <div className="px-2 py-1 text-[10px] font-bold text-[#64748B] uppercase">
                    {isEn ? 'Export Quality' : 'Độ phân giải xuất'}
                  </div>
                  {(
                    [
                      { id: '480p', label: '480P (SD)' },
                      { id: '720p', label: '720P (HD 720)' },
                      { id: '1080p', label: isEn ? '1080P (Full HD Recommended)' : '1080P (Full HD Khuyên dùng)' },
                      { id: '2k', label: '2K (QHD 1440)' },
                      { id: '4k', label: '4K (Ultra HD 2160)' },
                    ] as const
                  ).map((q) => {
                    const locked = !isAuthenticated && q.id !== '720p' && q.id !== '480p';
                    return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        if (locked) {
                          setIsResolutionMenuOpen(false);
                          onRequireAuth?.();
                          return;
                        }
                        setExportRes(q.id);
                        setIsResolutionMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left cursor-pointer transition-colors ${
                        exportRes === q.id && !locked
                          ? 'bg-[#00CAE0]/20 text-[#0284C7] font-bold'
                          : locked
                          ? isLight
                            ? 'text-[#94A3B8] hover:bg-gray-50'
                            : 'text-[#71717A] hover:bg-white/5'
                          : isLight
                          ? 'hover:bg-gray-100 text-[#0F172A]'
                          : 'hover:bg-white/5 text-white'
                      }`}
                    >
                      <span>{locked ? `${q.label} 🔒` : q.label}</span>
                      {exportRes === q.id && !locked && <Check className="w-3.5 h-3.5 text-[#00CAE0]" />}
                    </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Export Button */}
          <button
            type="button"
            onClick={() => onOpenExport(exportRes)}
            aria-label={isEn ? 'Export video' : 'Xuất video'}
            className="flex items-center gap-1 h-7 px-3 rounded-full bg-[#00CAE0] hover:bg-[#00D8EE] active:bg-[#00B8CE] text-[#071013] font-extrabold text-[11.5px] shadow-sm cursor-pointer active:scale-95 transition-all shrink-0 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 stroke-[2.4]" />
            <span>{isEn ? 'Export' : 'Xuất'}</span>
          </button>
        </div>
      </header>

      {/* 2. REAL-TIME PLAYER CANVAS AREA (Edge-to-edge mobile cinema stage) */}
      <div
        className="flex-1 relative flex items-center justify-center min-h-0 overflow-hidden bg-[#07080B] w-full"
        onClick={(e) => {
          if (videoClips.length === 0) return;
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest('button, input, textarea, select, [data-canvas-interactive="true"]')) {
            return;
          }
          handlePlayToggle();
        }}
      >
        <div className="w-full h-full flex items-center justify-center p-1 sm:p-2">
          {videoClips.length === 0 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowAddMediaModal(true);
              }}
              className="flex flex-col items-center justify-center gap-2.5 text-center px-8 py-6 rounded-2xl border border-dashed border-white/15 bg-white/[0.03] hover:bg-white/[0.06] cursor-pointer max-w-[260px] active:scale-95 transition-all"
            >
              <div className="w-12 h-12 rounded-full bg-[#00CAE0] text-[#071013] flex items-center justify-center shadow-lg shadow-[#00CAE0]/25">
                <Plus className="w-6 h-6 stroke-[2.6]" />
              </div>
              <div className="text-white/90 font-semibold text-xs">
                {isEn ? 'Tap + to add video or photo' : 'Chạm + để thêm video hoặc ảnh'}
              </div>
            </button>
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
              {missingMediaClips.length > 0 && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute top-2 left-2 right-2 z-30 px-2.5 py-2 rounded-xl border shadow-lg backdrop-blur-md flex items-center justify-between gap-2 text-[11px] ${
                    isLight
                      ? 'bg-amber-50/95 border-amber-300 text-amber-950'
                      : 'bg-[#1D1710]/95 border-amber-500/45 text-amber-200'
                  }`}
                >
                  <input
                    ref={mobileRelinkInputRef}
                    type="file"
                    multiple
                    accept="video/*,audio/*,image/*,.mp4,.mov,.m4v,.webm,.mkv,.3gp,.mp3,.wav,.m4a,.aac,.jpg,.jpeg,.png,.webp"
                    className="sr-only"
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      const target = pendingMobileRelinkTargetRef.current ?? undefined;
                      pendingMobileRelinkTargetRef.current = null;
                      e.target.value = '';
                      if (picked.length > 0 && onRelinkMediaFiles) {
                        onRelinkMediaFiles(picked, target);
                      }
                    }}
                  />
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold truncate">
                        {isEn
                          ? `Missing media (${missingMediaClips.length}): ${missingMediaClips.map((m) => m.name).join(', ')}`
                          : `Thiếu tệp gốc (${missingMediaClips.length}): ${missingMediaClips.map((m) => m.name).join(', ')}`}
                      </div>
                      <div className="text-[9.5px] opacity-85 truncate">
                        {isEn
                          ? 'Tap Relink to choose original file(s) on this device'
                          : 'Chạm Chọn lại để chọn tệp gốc từ bộ nhớ máy'}
                      </div>
                      {missingMediaClips.length > 1 && onRelinkMediaFiles && (
                        <div className="flex items-center gap-1 mt-1 overflow-x-auto no-scrollbar">
                          {missingMediaClips.slice(0, 4).map((m) => (
                            <button
                              key={m.clipId}
                              type="button"
                              onClick={() => {
                                pendingMobileRelinkTargetRef.current = {
                                  clipId: m.clipId,
                                  mediaCardId: m.mediaCardId,
                                  mediaStorageKey: m.mediaStorageKey,
                                };
                                mobileRelinkInputRef.current?.click();
                              }}
                              className="px-1.5 py-0.5 rounded border border-amber-400/50 bg-amber-500/15 text-[9px] font-semibold truncate max-w-[110px] shrink-0 cursor-pointer"
                            >
                              {isEn ? `Pick: ${m.name}` : `Chọn: ${m.name}`}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {onRelinkMediaFiles && (
                      <button
                        type="button"
                        onClick={() => {
                          pendingMobileRelinkTargetRef.current = null;
                          mobileRelinkInputRef.current?.click();
                        }}
                        className="px-2 py-1 rounded-lg bg-[#00CAE0] text-[#071013] font-bold text-[10px] active:scale-95 cursor-pointer whitespace-nowrap"
                      >
                        {isEn ? 'Relink' : 'Chọn lại'}
                      </button>
                    )}
                    {onScanDirectoryForRelink && (
                      <button
                        type="button"
                        onClick={onScanDirectoryForRelink}
                        className="px-2 py-1 rounded-lg border border-[#00CAE0]/50 text-[#00CAE0] font-semibold text-[10px] active:scale-95 cursor-pointer whitespace-nowrap"
                      >
                        {isEn ? 'Scan Folder' : 'Quét thư mục'}
                      </button>
                    )}
                    {onRemoveMissingMedia && (
                      <button
                        type="button"
                        onClick={onRemoveMissingMedia}
                        className="px-2 py-1 rounded-lg bg-red-500/20 text-red-300 border border-red-400/35 font-semibold text-[10px] active:scale-95 cursor-pointer whitespace-nowrap"
                      >
                        {isEn ? 'Remove' : 'Xóa thiếu'}
                      </button>
                    )}
                    {onDismissMissingMedia && (
                      <button
                        type="button"
                        onClick={onDismissMissingMedia}
                        aria-label={isEn ? 'Dismiss missing media warning' : 'Ẩn cảnh báo thiếu tệp'}
                        className="px-1.5 py-1 rounded-lg border border-current/25 text-[10px] opacity-80 hover:opacity-100 cursor-pointer"
                      >
                        {isEn ? 'Hide' : 'Ẩn'}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!isFullCanvasMode && renderPlayer({ openTextEditor: openTextEditDrawer })}
              {showMobileSafeZone && (
                <div className="absolute inset-0 pointer-events-none z-20 select-none">
                  <div className="absolute right-2 top-[34%] bottom-[22%] w-10 border border-dashed border-rose-400/75 bg-rose-500/10 rounded flex flex-col items-center justify-around py-2 text-[9px] text-rose-300">
                    <span>♥</span>
                    <span>💬</span>
                    <span>↗</span>
                  </div>
                  <div className="absolute inset-x-4 bottom-2 h-[18%] border border-dashed border-[#00CAE0]/75 bg-[#00CAE0]/10 rounded flex items-center justify-center text-[9px] font-medium text-[#00CAE0]">
                    {isEn ? 'TikTok / Reels Safe Caption Area' : 'Vùng phụ đề an toàn (TikTok · Reels)'}
                  </div>
                </div>
              )}

              {/* Floating Preview Stage HUD (Safe Zone + Fullscreen tucked neatly in bottom-right corner) */}
              {!isFullCanvasMode && (
                <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowMobileSafeZone((s) => !s);
                      triggerHapticFeedback(10);
                      triggerMobileToast(
                        !showMobileSafeZone
                          ? isEn
                            ? 'Safe zone guide enabled'
                            : 'Đã bật khung an toàn TikTok/Reels'
                          : isEn
                          ? 'Safe zone guide hidden'
                          : 'Đã tắt khung an toàn'
                      );
                    }}
                    aria-label={isEn ? 'Toggle safe zone overlay' : 'Bật/tắt khung an toàn TikTok / Reels'}
                    title="Khung an toàn TikTok / Reels"
                    className={`w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
                      showMobileSafeZone
                        ? 'bg-[#00CAE0]/25 border-[#00CAE0] text-[#00CAE0]'
                        : 'bg-black/55 border-white/15 text-white/85 hover:text-white'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsFullCanvasMode(true);
                    }}
                    aria-label={isEn ? 'Fullscreen canvas preview' : 'Toàn màn hình canvas'}
                    title="Toàn màn hình canvas"
                    className="w-7 h-7 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white/90 hover:text-[#00CAE0] flex items-center justify-center cursor-pointer active:scale-90 transition-all"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. MOBILE TRANSPORT CONTROL ROW (3-column grid so Play button never collides at 360px+) */}
      <div
        className={`grid grid-cols-[1fr_auto_1fr] items-center h-11 px-2.5 sm:px-3 shrink-0 border-t border-b select-none min-w-0 ${
          isLight ? 'bg-white border-[#E2E8F0]' : 'bg-[#0F1015] border-[#1E2028]'
        }`}
      >
        {/* Left: Current Timecode & Marker Jump */}
        <div className="justify-self-start flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              onPlayheadChange(0);
              if (timelineScrollRef.current) {
                isProgrammaticScrollRef.current = true;
                lastProgrammaticScrollTimeRef.current = Date.now();
                timelineScrollRef.current.scrollLeft = 0;
              }
            }}
            aria-label={isEn ? 'Jump playhead to start' : 'Bấm để đưa đầu phát về 00:00'}
            title="Bấm để về 00:00"
            className="font-mono text-[11px] font-semibold cursor-pointer active:scale-95 transition-colors whitespace-nowrap"
          >
            <span className={isLight ? 'text-[#0F172A]' : 'text-white/95'}>
              {formatMobileClock(playheadSec)}
            </span>
            <span className="text-[#64748B] text-[10px] ml-1 inline">
              / {formatMobileClock(totalTimelineDuration)}
            </span>
          </button>
          {markers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
                const next = sorted.find((m) => m.timeSec > playheadSec + 0.08) || sorted[0];
                if (next) {
                  onPlayheadChange(next.timeSec);
                  if (timelineScrollRef.current) {
                    isProgrammaticScrollRef.current = true;
                    lastProgrammaticScrollTimeRef.current = Date.now();
                    timelineScrollRef.current.scrollLeft = Math.round(next.timeSec * pxPerSec);
                  }
                }
              }}
              title="Nhảy tới Cờ tiếp theo"
              className={`px-1.5 py-0.5 rounded-full border font-mono text-[9.5px] font-bold cursor-pointer shrink-0 ${
                isLight
                  ? 'bg-[#ECFEFF] border-[#67E8F9] text-[#0E7490]'
                  : 'bg-[#00CAE0]/15 border-[#00CAE0]/40 text-[#00CAE0]'
              }`}
            >
              ⚑{markers.length}
            </button>
          )}
        </div>

        {/* Center: Play / Pause Button - locked cleanly above stationary center playhead */}
        <div className="justify-self-center">
          <button
            type="button"
            onClick={handlePlayToggle}
            aria-label={isPlaying ? 'Tạm dừng video' : 'Phát video'}
            className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shadow-sm active:scale-90 transition-transform ${
              isLight
                ? 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
                : 'bg-white text-[#090B10] hover:bg-white/90'
            }`}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
        </div>

        {/* Right: Add Marker, Undo, Redo Controls */}
        <div className="justify-self-end flex items-center gap-0.5">
          {onAddMarker && (
            <button
              type="button"
              onClick={() => {
                onAddMarker();
                triggerHapticFeedback(10);
                triggerMobileToast(isEn ? 'Added timeline marker' : 'Đã cắm cờ mốc thời gian');
              }}
              aria-label="Cắm cờ mốc thời gian"
              title="Cắm cờ tại Playhead"
              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                isLight ? 'hover:bg-slate-100 text-amber-600' : 'hover:bg-white/10 text-amber-400'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onUndo();
              triggerHapticFeedback(10);
              triggerMobileToast(isEn ? 'Undone' : 'Đã hoàn tác');
            }}
            disabled={historyPastLength === 0}
            aria-label="Hoàn tác"
            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none ${
              isLight ? 'hover:bg-slate-100 text-[#0F172A]' : 'hover:bg-white/10 text-white'
            }`}
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onRedo();
              triggerHapticFeedback(10);
              triggerMobileToast(isEn ? 'Redone' : 'Đã làm lại');
            }}
            disabled={historyFutureLength === 0}
            aria-label="Làm lại"
            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors disabled:opacity-30 disabled:pointer-events-none ${
              isLight ? 'hover:bg-slate-100 text-[#0F172A]' : 'hover:bg-white/10 text-white'
            }`}
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4. TOUCH-OPTIMIZED MOBILE TIMELINE (CapCut Mobile style with Stationary Center Playhead) */}
      <div
        className={`relative min-h-[152px] max-h-[34dvh] shrink-0 border-b flex flex-col overflow-hidden select-none ${
          isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#0C0D12] border-[#1E2028]'
        }`}
      >
        {showZoomTelemetry && (
          <div className="absolute top-2 right-2 z-40 px-2 py-0.5 rounded-full bg-black/75 border border-[#00CAE0]/50 text-[10px] font-mono font-bold text-[#00CAE0] pointer-events-none shadow-md">
            Zoom {pxPerSec} px/s ({(pxPerSec / 45).toFixed(1)}x)
          </div>
        )}
        {/* Stationary Center Playhead Indicator */}
        <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center">
          <div
            data-playhead-cap="true"
            className={`w-2.5 h-3 rounded-t-sm rounded-b-full shadow-md ${
              isLight ? 'bg-[#0284C7]' : 'bg-white'
            }`}
          />
          <div
            data-playhead-line="true"
            className={`w-[2px] flex-1 shadow-sm ${isLight ? 'bg-[#0284C7]' : 'bg-white'}`}
          />
        </div>

        {/* Touch-Scrollable Horizontal Timeline Strip */}
        <div
          ref={timelineScrollRef}
          onScroll={handleScroll}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onMouseDown={handleMouseDown}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.15 : 0.87;
              const nextPx = Math.round(Math.max(12, Math.min(220, pxPerSec * factor)));
              setPxPerSec(nextPx);
              flashZoomTelemetry();
              if (timelineScrollRef.current) {
                isProgrammaticScrollRef.current = true;
                lastProgrammaticScrollTimeRef.current = Date.now();
                timelineScrollRef.current.scrollLeft = Math.round(playheadSec * nextPx);
              }
            }
          }}
          className="w-full h-full overflow-x-auto overflow-y-auto scrollbar-none relative py-1 pb-16 flex flex-col justify-start touch-pan-x touch-pan-y"
          style={{
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorX: 'contain',
            ...(isReordering ? { touchAction: 'none', overflowX: 'hidden', overflowY: 'hidden' } : {}),
          }}
        >
          {/* Scrollable Tracks Content Strip */}
          <div
            style={{
              width: `${Math.max(
                halfWidth + (totalTimelineDuration + 2) * pxPerSec + halfWidth,
                containerWidth + 100
              )}px`,
              minWidth: '100%',
            }}
            onClick={() => onSelectClip(null)}
            className="relative space-y-1.5 select-none flex flex-col"
          >
            {/* Live Magnetic Snap Guide Line during clip drag */}
            {mobileSnapGuideTimeSec !== null && (
              <div
                aria-hidden="true"
                style={{ left: `${halfWidth + mobileSnapGuideTimeSec * pxPerSec}px` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px border-l border-dashed border-[#00CAE0] shadow-[0_0_6px_rgba(0,202,224,0.8)] z-40"
              />
            )}
            {/* ROW 0: TIMELINE RULER STRIP (00:00 starts at halfWidth) */}
            <div
              data-track-ruler="true"
              className={`h-4 relative border-b select-none ${
                isLight ? 'border-slate-300' : 'border-white/10'
              }`}
            >
              {rulerMarks}
              {markers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlayheadChange(m.timeSec);
                  }}
                  style={{ left: `${halfWidth + m.timeSec * pxPerSec - 4}px` }}
                  title={m.label || `Mốc ${m.timeSec.toFixed(1)}s`}
                  className="absolute top-0.5 w-2 h-2 rotate-45 bg-amber-400 border border-black/40 cursor-pointer z-20"
                />
              ))}
            </div>

            {/* ROW 1: TRACK 0 (VIDEO TRACK) & LEFT RUNWAY (MUTE CLIP + COVER ON 1 ROW) */}
            <div className="h-12 relative flex items-center">
              {/* Left runway before 00:00: Mute Clip and Cover arranged on 1 row! */}
              <div
                style={{ width: `${halfWidth}px` }}
                className="absolute left-0 top-0 bottom-0 flex items-center justify-end pr-2 gap-2 z-20 pointer-events-auto"
              >
                {/* 1. Mute Clip Button (Unified studio tile) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleTrackMute(0);
                  }}
                  title={trackMuted[0] ? 'Bật tiếng video' : 'Tắt tiếng clip'}
                  className={`flex flex-col items-center justify-center w-10 h-10 rounded-lg border text-center cursor-pointer active:scale-95 transition-all ${
                    trackMuted[0]
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-400'
                      : isLight
                      ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      : 'border-white/10 bg-[#171922] hover:bg-[#1F222E] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {trackMuted[0] ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
                  )}
                  <span className="text-[7px] font-semibold mt-0.5 leading-none whitespace-nowrap">
                    {trackMuted[0] ? (isEn ? 'Muted' : 'Tắt tiếng') : (isEn ? 'Sound' : 'Âm thanh')}
                  </span>
                </button>

                {/* 2. Cover (Ảnh bìa) Button (Unified studio tile) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCaptureCover?.();
                  }}
                  title="Chụp khung hình hiện tại làm Ảnh bìa dự án"
                  className={`flex flex-col items-center justify-center w-10 h-10 rounded-lg border text-center cursor-pointer active:scale-95 transition-all ${
                    isLight
                      ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      : 'border-white/10 bg-[#171922] hover:bg-[#1F222E] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <div className="w-4 h-4 rounded overflow-hidden flex items-center justify-center bg-black/40 shrink-0 border border-white/15 relative">
                    {coverDataUrl ? (
                      <img src={coverDataUrl} alt="Cover" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-2.5 h-2.5 text-[#00CAE0]" />
                    )}
                  </div>
                  <span className="text-[7px] font-semibold mt-0.5 leading-none whitespace-nowrap">
                    {isEn ? 'Cover' : 'Ảnh bìa'}
                  </span>
                </button>
              </div>

              {/* Video Clips starting at halfWidth (00:00) */}
              {isReordering ? (
                /* Reorder Mode: Clips shrink into square blocks that can be dragged left/right across other clips */
                <div
                  style={{ left: `${halfWidth}px`, touchAction: "none", userSelect: "none" }} className="absolute inset-y-0 flex items-center gap-2 z-30 pointer-events-auto"
                >
                  {reorderClips.map((clip, idx) => {
                    const isDraggingThis = reorderDraggingClipId === clip.id;
                    return (
                      <div
                        key={clip.id}
                        onTouchStart={() => {
                          reorderDraggingClipIdRef.current = clip.id;
                          setReorderDraggingClipId(clip.id);
                        }}
                        onMouseDown={() => {
                          reorderDraggingClipIdRef.current = clip.id;
                          setReorderDraggingClipId(clip.id);
                        }}
                        style={{
                          backgroundImage: clip.thumbnailUrl ? `url(${clip.thumbnailUrl})` : undefined,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          touchAction: 'none',
                          userSelect: 'none',
                          willChange: 'transform',
                          transition: isDraggingThis ? 'none' : 'transform 0.2s ease',
                          transform: isDraggingThis
                            ? `translate3d(${reorderFingerOffsetX}px, -10px, 0) scale(1.15)`
                            : 'translate3d(0, 0, 0)',
                        }}
                        className={`w-12 h-12 aspect-square rounded-xl border-2 flex flex-col justify-between p-1 shrink-0 relative cursor-grab active:cursor-grabbing select-none ${
                          isDraggingThis
                            ? 'border-white ring-2 ring-[#00CAE0] shadow-2xl z-40'
                            : isLight
                            ? 'border-gray-300 bg-white text-gray-800 opacity-85'
                            : 'border-white/25 bg-[#1A1C24] text-white opacity-85'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[7.5px] font-bold px-1 rounded bg-black/75 text-[#00CAE0]">
                            #{idx + 1}
                          </span>
                        </div>
                        <span className="text-[7.5px] font-mono font-bold self-end px-1 rounded bg-black/75 text-white">
                          {clip.duration.toFixed(1)}s
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : videoClips.length === 0 ? (
                <button
                  type="button"
                  style={{ left: `${halfWidth}px` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowAddMediaModal(true);
                  }}
                  className={`absolute h-10 rounded-lg border flex items-center justify-center gap-1.5 text-[11px] font-semibold cursor-pointer active:scale-98 transition-all px-3.5 ${
                    isLight
                      ? 'border-slate-300 bg-white text-[#0369A1] hover:border-[#00CAE0]'
                      : 'border-white/15 bg-[#171922] text-[#00CAE0] hover:border-[#00CAE0]/60'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>{isEn ? 'Add clip' : 'Thêm clip'}</span>
                </button>
              ) : (
                <>
                  {videoClips.map((clip, idx) => {
                    const isTrimmingLeft = activeLeftTrim?.clipId === clip.id;
                    const displayStartSec = isTrimmingLeft ? activeLeftTrim.startOffsetSec : clip.startTime;
                    const displayDurSec = isTrimmingLeft ? activeLeftTrim.durationSec : clip.duration;
                    const clipLeft = halfWidth + displayStartSec * pxPerSec;
                    const clipWidth = Math.max(36, displayDurSec * pxPerSec);
                    const isSelected = selectedClipId === clip.id;
                    const nextClip = videoClips[idx + 1];

                    return (
                      <React.Fragment key={clip.id}>
                        {/* Video Clip Card (Long-press ~1s enters square block reorder mode) */}
                        <div
                          style={{
                            left: `${clipLeft}px`,
                            width: `${clipWidth}px`,
                            ...(clip.thumbnailUrl
                              ? {
                                  backgroundImage: `url(${clip.thumbnailUrl})`,
                                  backgroundRepeat: 'repeat-x',
                                  backgroundSize: 'auto 100%',
                                }
                              : {}),
                          }}
                          onTouchStart={(e) => {
                            if (e.touches.length === 1) {
                              startReorderTimer(clip, e.touches[0].clientX, e.touches[0].clientY, e.currentTarget);
                            } else {
                              cancelReorderTimer();
                            }
                          }}
                          onTouchMove={(e) => {
                            if (e.touches.length === 1) {
                              checkCancelReorderTimer(e.touches[0].clientX, e.touches[0].clientY);
                            } else {
                              cancelReorderTimer();
                            }
                          }}
                          onTouchEnd={cancelReorderTimer}
                          onTouchCancel={cancelReorderTimer}
                          onMouseDown={(e) => startReorderTimer(clip, e.clientX, e.clientY, e.currentTarget)}
                          onMouseMove={(e) => checkCancelReorderTimer(e.clientX, e.clientY)}
                          onMouseUp={cancelReorderTimer}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectClip(clip.id);
                          }}
                          data-clip-item="true"
                          className={`absolute h-11 rounded-lg overflow-hidden border flex items-center px-1.5 transition-all cursor-pointer shadow-xs ${
                            clip.disabled ? 'opacity-45 grayscale ' : ''
                          }${
                            isSelected
                              ? isLight
                                ? 'border-2 border-[#0284C7] ring-2 ring-[#0284C7]/40 bg-[#00CAE0]/25 z-10'
                                : 'border-2 border-white ring-2 ring-white/60 bg-[#00CAE0]/25 z-10'
                              : isLight
                              ? 'bg-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]'
                              : 'bg-[#1A1C24] border-[#2E313D] text-white'
                          }`}
                        >
                          {/* Left Trim Handle when selected (Magnetic start ripple to 00:00:00 on release) */}
                          {isSelected && (
                            <div
                              onTouchStart={(e) => handleLeftHandleTouchStart(clip, e)}
                              onMouseDown={(e) => handleLeftHandleMouseDown(clip, e)}
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                              title="Kéo đầu clip để cắt ngắn video (khi thả tay sẽ nhảy về 00:00:00)"
                              className="absolute left-0 inset-y-0 w-6 bg-white text-black flex items-center justify-center cursor-ew-resize z-30 shadow-md rounded-l-md touch-none select-none active:bg-[#00CAE0]"
                            >
                              <div className="flex gap-0.5 pointer-events-none">
                                <div className="w-[1px] h-3 bg-black/80" />
                                <div className="w-[1px] h-3 bg-black/80" />
                              </div>
                            </div>
                          )}

                          {/* Duration Badge & Title */}
                          <div className="min-w-0 flex-1 z-10 pointer-events-none flex items-center justify-between pl-3 pr-3 gap-1">
                            <span className="text-[8px] font-mono font-bold bg-black/70 backdrop-blur-xs text-[#00CAE0] px-1 py-0.5 rounded shadow-xs shrink-0 flex items-center gap-0.5">
                              {(clip.muted || trackMuted[0] || (clip.volume ?? 100) === 0) && (
                                <VolumeX className="w-2.5 h-2.5 text-rose-400" />
                              )}
                              {clip.duration.toFixed(1)}s
                            </span>
                            <span
                              className={`text-[9.5px] font-bold truncate max-w-[65%] ${
                                isLight && !clip.thumbnailUrl
                                  ? 'text-[#0F172A]'
                                  : 'text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'
                              }`}
                            >
                              {clip.name}
                            </span>
                          </div>

                          {/* Right Trim Handle when selected (Supports Touch Drag Trim) */}
                          {isSelected && (
                            <div
                              onTouchStart={(e) => handleRightHandleTouchStart(clip, e)}
                              onMouseDown={(e) => handleRightHandleMouseDown(clip, e)}
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                              title="Chạm ngón tay kéo mép phải để thu ngắn video cắt bỏ đoạn thừa"
                              className="absolute right-0 inset-y-0 w-6 bg-white text-black flex items-center justify-center cursor-ew-resize z-30 shadow-md rounded-r-md touch-none select-none active:bg-[#00CAE0]"
                            >
                              <div className="flex gap-0.5 pointer-events-none">
                                <div className="w-[1px] h-3 bg-black/80" />
                                <div className="w-[1px] h-3 bg-black/80" />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Transition Seam Button '|' */}
                        {nextClip && (
                          <div
                            style={{
                              left: `${halfWidth + (clip.startTime + clip.duration) * pxPerSec - 11}px`,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenTransitionSeam(nextClip.id, clip.startTime + clip.duration);
                            }}
                            title="Thêm hiệu ứng chuyển tiếp tại điểm cắt này"
                            className={`absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded bg-white text-black shadow-md border border-gray-300 flex items-center justify-center cursor-pointer active:scale-90 hover:bg-[#00CAE0] hover:text-black transition-all ${
                              isSelected || selectedClipId === nextClip.id
                                ? 'z-10 pointer-events-none opacity-25'
                                : 'z-20'
                            }`}
                          >
                            {nextClip.transitionType && nextClip.transitionType !== 'none' ? (
                              <ArrowRightLeft className="w-3 h-3 text-[#00B8CE]" />
                            ) : (
                              <span className="font-bold text-xs leading-none">|</span>
                            )}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {/* '+' Add Media Button at end of Track 0 */}
                  <button
                    type="button"
                    style={{
                      left: `${halfWidth + totalTimelineDuration * pxPerSec + 10}px`,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAddMediaModal(true);
                    }}
                    aria-label={isEn ? 'Append media clip' : 'Thêm video / ảnh vào dòng thời gian'}
                    title="Thêm video / ảnh vào dòng thời gian"
                    className={`absolute z-10 top-1/2 -translate-y-1/2 w-8 h-10 rounded-lg border flex items-center justify-center shadow-sm active:scale-95 transition-all cursor-pointer ${
                      isLight
                        ? 'bg-white border-slate-300 text-[#0F172A] hover:border-[#00CAE0] hover:text-[#0369A1]'
                        : 'bg-[#1D1F2A] border-white/15 text-white hover:bg-[#00CAE0] hover:text-[#071013]'
                    }`}
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </>
              )}
            </div>

            {/* OPTIONAL OVERLAY / PIP / MOTIF / VFX 3D LANE (Tracks 3, 4, 5, 15, 16) */}
            {overlayMediaClips.length > 0 && (
              <div className={`${foldedLaneGroups.overlay ? 'h-5' : 'h-8'} relative flex items-center`}>
                <div
                  style={{ width: `${halfWidth}px` }}
                  className="absolute left-0 top-0 bottom-0 flex items-center justify-end pr-2 z-20 pointer-events-auto"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFoldedLaneGroups((prev) => ({ ...prev, overlay: !prev.overlay }));
                    }}
                    title={isEn ? 'Collapse / expand PIP & 3D row' : 'Thu gọn / mở rộng hàng 3D & PIP'}
                    className={`px-1.5 py-0.5 rounded border text-[8.5px] font-bold flex items-center gap-0.5 cursor-pointer ${
                      isLight
                        ? 'border-[#0891B2]/45 bg-[#0891B2]/10 text-[#0E7490]'
                        : 'border-[#00CAE0]/35 bg-[#00CAE0]/10 text-[#00CAE0]'
                    }`}
                  >
                    {foldedLaneGroups.overlay ? <ChevronRight className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                    <span>3D / PIP ({overlayMediaClips.length})</span>
                  </button>
                </div>
                {foldedLaneGroups.overlay ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setFoldedLaneGroups((prev) => ({ ...prev, overlay: false }));
                    }}
                    style={{ left: `${halfWidth}px`, width: `${Math.max(120, totalTimelineDuration * pxPerSec)}px` }}
                    className={`absolute h-3.5 rounded-full border flex items-center px-2 cursor-pointer ${
                      isLight ? 'bg-cyan-50 border-cyan-300' : 'bg-[#0B2A35]/70 border-[#00CAE0]/40'
                    }`}
                  >
                    {overlayMediaClips.map((c) => (
                      <span
                        key={c.id}
                        style={{
                          left: `${c.startTime * pxPerSec}px`,
                          width: `${Math.max(10, c.duration * pxPerSec)}px`,
                        }}
                        className="absolute h-1.5 rounded-full bg-[#00CAE0]"
                      />
                    ))}
                  </div>
                ) : overlayMediaClips.map((clip) => {
                  const clipLeft = halfWidth + clip.startTime * pxPerSec;
                  const clipWidth = Math.max(38, clip.duration * pxPerSec);
                  const isSelected = selectedClipId === clip.id;
                  const isLongPressed = activeLongPressClipId === clip.id;
                  const isVfx3d = Boolean(clip.vfx3dConfig);
                  return (
                    <div
                      key={clip.id}
                      style={{ left: `${clipLeft}px`, width: `${clipWidth}px` }}
                      onTouchStart={(e) => handleTextDragTouchStart(clip, e)}
                      onMouseDown={(e) => handleTextDragMouseDown(clip, e)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (suppressTextClickRef.current) {
                          suppressTextClickRef.current = false;
                          return;
                        }
                        if (isSelected) {
                          setActiveDrawer(
                            clip.motifConfig ? 'motif_edit' : isVfx3d ? 'vfx3d_edit' : 'pip_style'
                          );
                        } else {
                          onSelectClip(clip.id);
                        }
                      }}
                      data-clip-item="true"
                      className={`absolute h-7 rounded-[4px] border px-1.5 flex items-center gap-1 text-[9px] font-bold cursor-grab active:cursor-grabbing select-none ${
                        isLongPressed
                          ? 'scale-[1.03] bg-[#00CAE0] text-[#071013] border-white ring-2 ring-[#00CAE0]/80 z-30'
                          : isSelected
                          ? 'bg-[#00CAE0] text-[#071013] border-2 border-white ring-2 ring-[#00CAE0]/50 z-20'
                          : isVfx3d
                          ? isLight
                            ? 'bg-cyan-50 text-cyan-800 border-cyan-400'
                            : 'bg-[#0B2A35] text-[#67E8F9] border-[#00CAE0]/70'
                          : isLight
                          ? 'bg-sky-50 text-sky-800 border-sky-300'
                          : 'bg-[#172536] text-[#93C5FD] border-[#38BDF8]/60'
                      }`}
                    >
                      {isSelected && (
                        <div
                          onTouchStart={(e) =>
                            clip.mediaKind !== 'image' && !isVfx3d && !clip.motifConfig
                              ? handleAudioTrimTouchStart(clip, true, e)
                              : handleTextTrimTouchStart(clip, true, e)
                          }
                          onMouseDown={(e) =>
                            clip.mediaKind !== 'image' && !isVfx3d && !clip.motifConfig
                              ? handleAudioTrimMouseDown(clip, true, e)
                              : handleTextTrimMouseDown(clip, true, e)
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="w-4 h-full shrink-0 -ml-1.5 bg-white text-black rounded-l-[3px] flex items-center justify-center cursor-ew-resize touch-none z-20"
                        >
                          <div className="w-[1px] h-2.5 bg-black/80 pointer-events-none" />
                        </div>
                      )}
                      {isVfx3d ? <Sparkles className="w-3 h-3 shrink-0" /> : <Layers className="w-3 h-3 shrink-0" />}
                      <span className="truncate flex-1">
                        {clip.vfx3dConfig
                          ? `3D: ${clip.vfx3dConfig.name}`
                          : clip.motifConfig
                          ? `Motif: ${clip.motifConfig.title}`
                          : clip.name}
                      </span>
                      {isSelected && (
                        <div
                          onTouchStart={(e) =>
                            clip.mediaKind !== 'image' && !isVfx3d && !clip.motifConfig
                              ? handleAudioTrimTouchStart(clip, false, e)
                              : handleTextTrimTouchStart(clip, false, e)
                          }
                          onMouseDown={(e) =>
                            clip.mediaKind !== 'image' && !isVfx3d && !clip.motifConfig
                              ? handleAudioTrimMouseDown(clip, false, e)
                              : handleTextTrimMouseDown(clip, false, e)
                          }
                          onClick={(e) => e.stopPropagation()}
                          className="w-4 h-full shrink-0 -mr-1.5 bg-white text-black rounded-r-[3px] flex items-center justify-center cursor-ew-resize touch-none z-20"
                        >
                          <div className="w-[1px] h-2.5 bg-black/80 pointer-events-none" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ROW 2: TRACK 1 (AUDIO TRACK - Multi-lane stacking & fold toggle) */}
            <div
              style={{
                height: `${
                  foldedLaneGroups.audio && audioLanes.length > 0
                    ? 24
                    : Math.max(34, audioLanes.length * 30 + 4)
                }px`,
              }}
              className="relative flex items-center"
            >
              {/* Left runway before 00:00: Audio Icon + Fold toggle */}
              <div
                style={{ width: `${halfWidth}px` }}
                className="absolute left-0 top-0 bottom-0 flex items-center justify-end pr-2 gap-1 z-20 pointer-events-auto"
              >
                {audioClips.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFoldedLaneGroups((prev) => ({ ...prev, audio: !prev.audio }));
                    }}
                    title={isEn ? 'Collapse / expand audio lanes' : 'Thu gọn / mở rộng các rãnh âm thanh'}
                    className={`px-1 py-0.5 rounded border text-[8px] font-bold flex items-center gap-0.5 cursor-pointer ${
                      isLight
                        ? 'border-sky-300 bg-sky-50 text-[#0369A1]'
                        : 'border-[#0284C7]/40 bg-[#0284C7]/15 text-[#38BDF8]'
                    }`}
                  >
                    {foldedLaneGroups.audio ? <ChevronRight className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                    <span>{audioClips.length}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDrawer('audio');
                  }}
                  title="Mở thư viện âm thanh"
                  className="w-7 h-7 rounded-lg border border-[#0284C7]/40 bg-[#0284C7]/15 flex items-center justify-center text-[#38BDF8] hover:bg-[#0284C7]/30 cursor-pointer active:scale-95 transition-all shadow-xs"
                >
                  <Music className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Audio Track Content starting at halfWidth (00:00) */}
              {foldedLaneGroups.audio && audioClips.length > 0 ? (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    setFoldedLaneGroups((prev) => ({ ...prev, audio: false }));
                  }}
                  style={{ left: `${halfWidth}px`, width: `${Math.max(120, totalTimelineDuration * pxPerSec)}px` }}
                  className={`absolute h-3.5 rounded-full border flex items-center cursor-pointer ${
                    isLight ? 'bg-sky-50 border-sky-300' : 'bg-[#0284C7]/15 border-[#0284C7]/40'
                  }`}
                >
                  {audioClips.map((c) => (
                    <span
                      key={c.id}
                      style={{
                        left: `${c.startTime * pxPerSec}px`,
                        width: `${Math.max(10, c.duration * pxPerSec)}px`,
                      }}
                      className="absolute h-1.5 rounded-full bg-[#38BDF8]"
                    />
                  ))}
                </div>
              ) : audioLanes.length > 0 ? (
                audioLanes.flatMap((lane, laneIdx) =>
                  lane.map((clip) => {
                    const clipLeft = halfWidth + clip.startTime * pxPerSec;
                    const clipWidth = Math.max(30, clip.duration * pxPerSec);
                    const isSelected = selectedClipId === clip.id;
                    const topPos = laneIdx * 30 + 2;
                    return (
                      <div
                        key={clip.id}
                        style={{
                          left: `${clipLeft}px`,
                          width: `${clipWidth}px`,
                          top: `${topPos}px`,
                        }}
                        onTouchStart={(e) => handleAudioDragTouchStart(clip, e)}
                        onMouseDown={(e) => handleAudioDragMouseDown(clip, e)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressTextClickRef.current) {
                            suppressTextClickRef.current = false;
                            return;
                          }
                          onSelectClip(clip.id);
                        }}
                        data-clip-item="true"
                        className={`overflow-hidden absolute h-7 rounded-[3px] border flex items-center px-1.5 gap-1.5 text-[9px] font-semibold truncate cursor-grab active:cursor-grabbing shadow-xs ${
                          clip.disabled || clip.muted || trackMuted[1] ? 'opacity-55 ' : ''
                        }${
                          activeLongPressClipId === clip.id
                            ? 'scale-[1.03] ring-2 ring-[#00CAE0] shadow-xl shadow-cyan-500/40 z-30 bg-[#0284C7] text-white transition-none'
                            : isSelected
                            ? 'bg-[#0284C7]/50 border-2 border-white ring-2 ring-[#0284C7]/60 text-white z-10 transition-transform duration-150'
                            : isLight
                            ? 'bg-[#0284C7]/15 border-[#0284C7] text-[#0369A1] transition-transform duration-150'
                            : 'bg-[#0284C7]/30 border-[#0284C7] text-[#38BDF8] transition-transform duration-150'
                        }`}
                      >
                        {/* Scaled Audio Amplitude Waveform Background */}
                        <div className="absolute inset-x-1 bottom-0.5 h-3 flex items-end gap-[1px] pointer-events-none opacity-65 overflow-hidden">
                          {(() => {
                            const barCount = Math.min(80, Math.max(8, Math.floor(clipWidth / 3)));
                            const isAudioMuted = Boolean(clip.muted || trackMuted[1] || (clip.volume ?? 100) === 0);
                            return computeClipWaveformBars(clip, barCount, isAudioMuted, 0, barCount).map(
                              (amp, bIdx) => (
                                <span
                                  key={bIdx}
                                  style={{ height: `${Math.max(10, Math.round(amp * 100))}%` }}
                                  className={`w-[1.5px] shrink-0 rounded-t-[0.5px] ${
                                    isAudioMuted ? 'bg-slate-400/45' : 'bg-sky-300'
                                  }`}
                                />
                              )
                            );
                          })()}
                        </div>

                        {/* Left Trim Handle for Audio */}
                        {isSelected && (
                          <div
                            onTouchStart={(e) => handleAudioTrimTouchStart(clip, true, e)}
                            onMouseDown={(e) => handleAudioTrimMouseDown(clip, true, e)}
                            onClick={(e) => e.stopPropagation()}
                            title="Kéo mép trái để cắt đầu âm thanh"
                            className="absolute left-0 inset-y-0 w-5 bg-white text-black flex items-center justify-center cursor-ew-resize z-20 shadow-md rounded-l-[3px] touch-none select-none active:bg-[#38BDF8]"
                          >
                            <div className="w-[1px] h-2.5 bg-black/80 pointer-events-none" />
                          </div>
                        )}

                        {clip.muted || trackMuted[1] || (clip.volume ?? 100) === 0 ? (
                          <VolumeX className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                        ) : (
                          <Music className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate flex-1">{clip.name}</span>

                        {/* Right Trim Handle for Audio */}
                        {isSelected && (
                          <div
                            onTouchStart={(e) => handleAudioTrimTouchStart(clip, false, e)}
                            onMouseDown={(e) => handleAudioTrimMouseDown(clip, false, e)}
                            onClick={(e) => e.stopPropagation()}
                            title="Kéo mép phải để thu ngắn / kéo dài âm thanh"
                            className="absolute right-0 inset-y-0 w-5 bg-white text-black flex items-center justify-center cursor-ew-resize z-20 shadow-md rounded-r-[3px] touch-none select-none active:bg-[#38BDF8]"
                          >
                            <div className="w-[1px] h-2.5 bg-black/80 pointer-events-none" />
                          </div>
                        )}
                      </div>
                    );
                  })
                )
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDrawer('audio');
                  }}
                  style={{
                    left: `${halfWidth}px`,
                    width: `${Math.max(150, totalTimelineDuration * pxPerSec)}px`,
                  }}
                  className={`absolute h-7 px-2.5 rounded-md border flex items-center gap-1.5 text-[10px] font-medium cursor-pointer transition-colors ${
                    isLight
                      ? 'border-slate-300/80 bg-slate-100/80 text-slate-600 hover:text-[#0369A1]'
                      : 'border-white/10 bg-white/[0.03] text-[#94A3B8] hover:text-[#38BDF8]'
                  }`}
                >
                  <Plus className="w-3 h-3 text-[#38BDF8] shrink-0" />
                  <span>{isEn ? 'Add audio' : 'Thêm âm thanh'}</span>
                </button>
              )}
            </div>

            {/* ROW 3: TRACK 2 (TEXT TRACK - Multi-lane stacking & fold toggle) */}
            <div
              style={{
                height: `${
                  foldedLaneGroups.text && textLanes.length > 0
                    ? 24
                    : Math.max(34, textLanes.length * 30 + 4)
                }px`,
              }}
              className="relative flex items-center"
            >
              {/* Left runway before 00:00: Text Icon + Fold toggle */}
              <div
                style={{ width: `${halfWidth}px` }}
                className="absolute left-0 top-0 bottom-0 flex items-center justify-end pr-2 gap-1 z-20 pointer-events-auto"
              >
                {textClips.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFoldedLaneGroups((prev) => ({ ...prev, text: !prev.text }));
                    }}
                    title={isEn ? 'Collapse / expand text lanes' : 'Thu gọn / mở rộng các rãnh chữ'}
                    className={`px-1 py-0.5 rounded border text-[8px] font-bold flex items-center gap-0.5 cursor-pointer ${
                      isLight
                        ? 'border-cyan-400/60 bg-cyan-50 text-[#0E7490]'
                        : 'border-[#00CAE0]/40 bg-[#00CAE0]/12 text-[#00CAE0]'
                    }`}
                  >
                    {foldedLaneGroups.text ? <ChevronRight className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                    <span>{textClips.length}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDrawer('text');
                  }}
                  title="Mở thư viện văn bản"
                  className="w-7 h-7 rounded-lg border border-[#00CAE0]/40 bg-[#00CAE0]/12 flex items-center justify-center text-[#00CAE0] hover:bg-[#00CAE0]/25 cursor-pointer active:scale-95 transition-all shadow-xs"
                >
                  <Type className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Text Track Content starting at halfWidth (00:00) */}
              {foldedLaneGroups.text && textClips.length > 0 ? (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    setFoldedLaneGroups((prev) => ({ ...prev, text: false }));
                  }}
                  style={{ left: `${halfWidth}px`, width: `${Math.max(120, totalTimelineDuration * pxPerSec)}px` }}
                  className={`absolute h-3.5 rounded-full border flex items-center cursor-pointer ${
                    isLight ? 'bg-cyan-50 border-cyan-300' : 'bg-[#00CAE0]/15 border-[#00CAE0]/40'
                  }`}
                >
                  {textClips.map((c) => (
                    <span
                      key={c.id}
                      style={{
                        left: `${c.startTime * pxPerSec}px`,
                        width: `${Math.max(10, c.duration * pxPerSec)}px`,
                      }}
                      className="absolute h-1.5 rounded-full bg-[#00CAE0]"
                    />
                  ))}
                </div>
              ) : textLanes.length > 0 ? (
                textLanes.flatMap((lane, laneIdx) =>
                  lane.map((clip) => {
                    const clipLeft = halfWidth + clip.startTime * pxPerSec;
                    const clipWidth = Math.max(34, clip.duration * pxPerSec);
                    const isSelected = selectedClipId === clip.id;
                    const topPos = laneIdx * 30 + 2;
                    return (
                      <div
                        key={clip.id}
                        style={{
                          left: `${clipLeft}px`,
                          width: `${clipWidth}px`,
                          top: `${topPos}px`,
                        }}
                        onTouchStart={(e) => handleTextDragTouchStart(clip, e)}
                        onMouseDown={(e) => handleTextDragMouseDown(clip, e)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suppressTextClickRef.current) {
                            suppressTextClickRef.current = false;
                            return;
                          }
                          if (isSelected) {
                            setTextEditTab('text');
                            setActiveDrawer('text_edit');
                          } else {
                            onSelectClip(clip.id);
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                          setTextEditTab('text');
                          setActiveDrawer('text_edit');
                        }}
                        data-clip-item="true"
                        className={`absolute h-7 rounded-[3px] border px-1.5 flex items-center gap-1.5 text-[9px] font-semibold truncate cursor-grab active:cursor-grabbing shadow-xs select-none ${
                          activeLongPressClipId === clip.id
                            ? 'scale-[1.02] ring-2 ring-[#00CAE0] shadow-xl shadow-cyan-500/40 z-30 bg-[#0E7490] text-white transition-none'
                            : isSelected
                            ? 'bg-[#0891B2] text-white border-2 border-white ring-2 ring-[#00CAE0]/50 z-10 transition-transform duration-150'
                            : isLight
                            ? 'bg-[#E0F2FE] text-[#0C4A6E] border-[#0284C7]/60 transition-transform duration-150'
                            : 'bg-[#16364A] text-[#BAE6FD] border-[#0891B2]/80 transition-transform duration-150'
                        }`}
                      >
                        {/* Left Trim Handle for Text */}
                        {isSelected && (
                          <div
                            onTouchStart={(e) => handleTextTrimTouchStart(clip, true, e)}
                            onMouseDown={(e) => handleTextTrimMouseDown(clip, true, e)}
                            onClick={(e) => e.stopPropagation()}
                            title="Kéo mép trái để chỉnh điểm bắt đầu văn bản"
                            className="absolute left-0 inset-y-0 w-5 bg-white text-black flex items-center justify-center cursor-ew-resize z-20 shadow-md rounded-l-[3px] touch-none select-none active:bg-[#00CAE0]"
                          >
                            <div className="w-[1px] h-2.5 bg-black/80 pointer-events-none" />
                          </div>
                        )}

                        <Type className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate flex-1">{clip.subtitleText || clip.name}</span>

                        {/* Right Trim Handle for Text */}
                        {isSelected && (
                          <div
                            onTouchStart={(e) => handleTextTrimTouchStart(clip, false, e)}
                            onMouseDown={(e) => handleTextTrimMouseDown(clip, false, e)}
                            onClick={(e) => e.stopPropagation()}
                            title="Kéo mép phải để kéo dài hoặc thu ngắn thời lượng văn bản"
                            className="absolute right-0 inset-y-0 w-5 bg-white text-black flex items-center justify-center cursor-ew-resize z-20 shadow-md rounded-r-[3px] touch-none select-none active:bg-[#00CAE0]"
                          >
                            <div className="w-[1px] h-2.5 bg-black/80 pointer-events-none" />
                          </div>
                        )}
                      </div>
                    );
                  })
                )
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveDrawer('text');
                  }}
                  style={{
                    left: `${halfWidth}px`,
                    width: `${Math.max(150, totalTimelineDuration * pxPerSec)}px`,
                  }}
                  className={`absolute h-7 px-2.5 rounded-md border flex items-center gap-1.5 text-[10px] font-medium cursor-pointer transition-colors ${
                    isLight
                      ? 'border-slate-300/80 bg-slate-100/80 text-slate-600 hover:text-[#0369A1]'
                      : 'border-white/10 bg-white/[0.03] text-[#94A3B8] hover:text-[#00CAE0]'
                  }`}
                >
                  <Plus className="w-3 h-3 text-[#00CAE0] shrink-0" />
                  <span>{isEn ? 'Add text' : 'Thêm văn bản'}</span>
                </button>
              )}
            </div>

            {/* ROW 4: TRACK 3 (STICKER TRACK - multi-lane stacking + fold toggle) */}
            {stickerClips.length > 0 && (
              <div
                style={{
                  height: `${
                    foldedLaneGroups.sticker && stickerLanes.length > 0
                      ? 24
                      : Math.max(32, stickerLanes.length * 30 + 2)
                  }px`,
                }}
                className="relative flex items-center"
              >
                <div
                  style={{ width: `${halfWidth}px` }}
                  className="absolute left-0 top-0 bottom-0 flex items-center justify-end pr-2 gap-1 z-20 pointer-events-auto"
                >
                  {stickerClips.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFoldedLaneGroups((prev) => ({ ...prev, sticker: !prev.sticker }));
                      }}
                      title={isEn ? 'Collapse / expand sticker lanes' : 'Thu gọn / mở rộng các rãnh nhãn dán'}
                      className={`px-1 py-0.5 rounded border text-[8px] font-bold flex items-center gap-0.5 cursor-pointer ${
                        isLight
                          ? 'border-cyan-400/60 bg-cyan-50 text-[#0E7490]'
                          : 'border-[#00CAE0]/40 bg-[#00CAE0]/12 text-[#00CAE0]'
                      }`}
                    >
                      {foldedLaneGroups.sticker ? (
                        <ChevronRight className="w-2.5 h-2.5" />
                      ) : (
                        <ChevronDown className="w-2.5 h-2.5" />
                      )}
                      <span>{stickerClips.length}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveDrawer('stickers');
                    }}
                    title={isEn ? 'Open stickers drawer' : 'Mở thư viện nhãn dán'}
                    className="w-7 h-7 rounded-lg border border-[#00CAE0]/40 bg-[#00CAE0]/12 flex items-center justify-center text-[#00CAE0] hover:bg-[#00CAE0]/25 cursor-pointer active:scale-95 transition-all shadow-xs"
                  >
                    <Smile className="w-3.5 h-3.5" />
                  </button>
                </div>

                {foldedLaneGroups.sticker ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setFoldedLaneGroups((prev) => ({ ...prev, sticker: false }));
                    }}
                    style={{ left: `${halfWidth}px`, width: `${Math.max(120, totalTimelineDuration * pxPerSec)}px` }}
                    className={`absolute h-3.5 rounded-full border flex items-center cursor-pointer ${
                      isLight ? 'bg-cyan-50 border-cyan-300' : 'bg-[#00CAE0]/15 border-[#00CAE0]/40'
                    }`}
                  >
                    {stickerClips.map((c) => (
                      <span
                        key={c.id}
                        style={{
                          left: `${c.startTime * pxPerSec}px`,
                          width: `${Math.max(10, c.duration * pxPerSec)}px`,
                        }}
                        className="absolute h-1.5 rounded-full bg-[#00CAE0]"
                      />
                    ))}
                  </div>
                ) : (
                  stickerLanes.flatMap((lane, laneIdx) =>
                    lane.map((clip) => {
                      const clipLeft = halfWidth + clip.startTime * pxPerSec;
                      const clipWidth = Math.max(36, clip.duration * pxPerSec);
                      const isSelected = selectedClipId === clip.id;
                      const isLongPressed = activeLongPressClipId === clip.id;
                      const topPos = laneIdx * 30 + 2;
                      return (
                        <div
                          key={clip.id}
                          style={{
                            left: `${clipLeft}px`,
                            width: `${clipWidth}px`,
                            top: `${topPos}px`,
                            transform: isLongPressed ? 'scale(1.03)' : undefined,
                          }}
                          onTouchStart={(e) => handleTextDragTouchStart(clip, e)}
                          onMouseDown={(e) => handleTextDragMouseDown(clip, e)}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressTextClickRef.current) {
                              suppressTextClickRef.current = false;
                              return;
                            }
                            onSelectClip(clip.id);
                          }}
                          className={`absolute h-7 rounded-[3px] border flex items-center gap-1 text-[9px] font-bold cursor-grab active:cursor-grabbing select-none touch-pan-x ${
                            isLongPressed
                              ? 'bg-[#00CAE0] text-[#071013] border-white ring-2 ring-[#00CAE0]/80 shadow-[0_0_16px_rgba(0,202,224,0.65)] z-30'
                              : isSelected
                              ? 'bg-[#00CAE0] text-[#071013] border-white ring-2 ring-[#00CAE0]/60 z-20'
                              : 'bg-[#00CAE0]/20 text-[#00CAE0] border-[#00CAE0]/70 hover:bg-[#00CAE0]/30'
                          }`}
                        >
                          {isSelected && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onTouchStart={(e) => handleTextTrimTouchStart(clip, true, e)}
                              onMouseDown={(e) => handleTextTrimMouseDown(clip, true, e)}
                              className="w-5 h-full shrink-0 bg-white text-black rounded-l-[2px] flex items-center justify-center cursor-ew-resize z-20 touch-none"
                            >
                              <div className="w-[1.5px] h-3 bg-black/80 rounded-full" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0 px-1.5 flex items-center gap-1 truncate">
                            <Smile className="w-3 h-3 shrink-0" />
                            <span className="truncate">{clip.stickerEmoji || clip.name}</span>
                          </div>
                          {isSelected && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onTouchStart={(e) => handleTextTrimTouchStart(clip, false, e)}
                              onMouseDown={(e) => handleTextTrimMouseDown(clip, false, e)}
                              className="w-5 h-full shrink-0 bg-white text-black rounded-r-[2px] flex items-center justify-center cursor-ew-resize z-20 touch-none"
                            >
                              <div className="w-[1.5px] h-3 bg-black/80 rounded-full" />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. MOBILE BOTTOM NAVIGATION DOCK (CapCut Mobile style) */}
      {mobileToastMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed top-13 left-1/2 -translate-x-1/2 z-[95] max-w-[calc(100vw-24px)] px-3.5 py-1.5 rounded-2xl text-center leading-snug text-[11px] font-semibold shadow-lg border ${
            isLight
              ? 'bg-white/95 border-[#0284C7]/40 text-[#0F172A]'
              : 'bg-[#090B10]/95 border-[#00CAE0]/50 text-[#00CAE0]'
          }`}
        >
          {mobileToastMsg}
        </div>
      )}
      <nav
        aria-label="Thanh công cụ chỉnh sửa điện thoại"
        className={`shrink-0 border-t flex items-center justify-start overflow-x-auto no-scrollbar px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] z-30 select-none ${
          isLight ? 'bg-white border-[#E2E8F0]' : 'bg-[#0F1015] border-[#1E2028]'
        }`}
      >
        {selectedClipId && currentClip ? (
          (() => {
            const isStickerSelected = Boolean(
              !currentClip.vfx3dConfig &&
                (currentClip.stickerEmoji ||
                  (currentClip.stickerType && currentClip.stickerType !== 'none'))
            );
            const isTextSelected = Boolean(
              !isStickerSelected &&
                (currentClip.trackIndex === 2 ||
                  currentClip.trackIndex === 6 ||
                  (currentClip.trackIndex >= 8 && currentClip.trackIndex <= 12) ||
                  currentClip.subtitleText)
            );
            const isAudioSelected = Boolean(
              currentClip.trackIndex === 1 ||
                currentClip.trackIndex === 7 ||
                isAudioTimelineClip(currentClip)
            );
            const isVfx3dSelected = Boolean(currentClip.vfx3dConfig);

            if (isVfx3dSelected && currentClip.vfx3dConfig) {
              const vfxCfg = currentClip.vfx3dConfig;
              const curScale = computeNextMobileStickerScalePercent(currentClip.scale, 0);
              const curRot = currentClip.rotation ?? 0;
              const blendOrder: Vfx3dBlendMode[] = ['screen', 'lighter', 'normal'];
              const curBlend = vfxCfg.blendMode || 'screen';
              const nextBlend = blendOrder[(blendOrder.indexOf(curBlend) + 1) % blendOrder.length];
              return (
                /* SUB-ACTION DOCK FOR 3D VFX CLIPS */
                <div className={`flex items-center gap-0.5 min-w-full ${subDockTextCls}`}>
                  <button
                    type="button"
                    onClick={() => onSelectClip(null)}
                    aria-label={isEn ? 'Back to main toolbar' : 'Quay lại thanh công cụ chính'}
                    className="flex flex-col items-center justify-center gap-1 px-2 py-1 min-w-[46px] active:scale-90 transition-transform cursor-pointer shrink-0"
                  >
                    <div className={`w-7 h-7 rounded-full ${subDockBackCircleCls} flex items-center justify-center`}>
                      <ChevronLeft className={`w-4 h-4 ${accentLabelCls}`} />
                    </div>
                    <span className={`text-[9.5px] font-semibold ${accentLabelCls} whitespace-nowrap`}>{isEn ? 'Back' : 'Quay lại'}</span>
                  </button>
                  <div className={`w-px h-7 mx-1 shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />

                  <button
                    type="button"
                    onClick={() => setActiveDrawer('vfx3d_edit')}
                    aria-label={isEn ? 'Customize 3D VFX' : 'Tùy chỉnh hiệu ứng 3D'}
                    className={renderDockBtnCls(true)}
                  >
                    <Sliders className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">
                      {isEn ? '3D Props' : 'Tùy chỉnh 3D'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUpdateClipProp('vfx3dConfig', { ...vfxCfg, blendMode: nextBlend }, currentClip.id);
                      triggerHapticFeedback(8);
                      triggerMobileToast(
                        isEn
                          ? `Blend: ${nextBlend}`
                          : `Hòa trộn: ${nextBlend === 'screen' ? 'Screen (Sáng)' : nextBlend === 'lighter' ? 'Add (Rực)' : 'Normal (Gốc)'}`
                      );
                    }}
                    aria-label={isEn ? 'Cycle 3D blend mode' : 'Đổi chế độ hòa trộn'}
                    className={renderDockBtnCls()}
                  >
                    <Sparkles className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">
                      {curBlend === 'lighter' ? 'Add' : curBlend === 'normal' ? 'Normal' : 'Screen'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextScale = computeNextMobileStickerScalePercent(currentClip.scale, -MOBILE_STICKER_SCALE_STEP_PCT);
                      onUpdateClipProp('scale', nextScale, currentClip.id);
                      triggerHapticFeedback(8);
                      triggerMobileToast(`${nextScale}%`);
                    }}
                    aria-label={isEn ? `Zoom out (${curScale}%)` : `Thu nhỏ (${curScale}%)`}
                    className={renderDockBtnCls()}
                  >
                    <ZoomOut className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Smaller' : 'Thu nhỏ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextScale = computeNextMobileStickerScalePercent(currentClip.scale, MOBILE_STICKER_SCALE_STEP_PCT);
                      onUpdateClipProp('scale', nextScale, currentClip.id);
                      triggerHapticFeedback(8);
                      triggerMobileToast(`${nextScale}%`);
                    }}
                    aria-label={isEn ? `Zoom in (${curScale}%)` : `Phóng to (${curScale}%)`}
                    className={renderDockBtnCls()}
                  >
                    <ZoomIn className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Larger' : 'Phóng to'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateClipProp('rotation', (curRot + 45) % 360, currentClip.id)}
                    aria-label={isEn ? 'Rotate 45 degrees' : 'Xoay 45 độ'}
                    className={renderDockBtnCls()}
                  >
                    <RotateCw className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Rotate 45°' : 'Xoay 45°'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateClipProp('flipH', !currentClip.flipH, currentClip.id)}
                    aria-label={isEn ? 'Flip horizontally' : 'Lật ngang'}
                    className={renderDockBtnCls(Boolean(currentClip.flipH))}
                  >
                    <FlipHorizontal2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Flip H' : 'Lật ngang'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onSplitClip}
                    aria-label={isEn ? 'Split 3D VFX clip' : 'Tách clip hiệu ứng'}
                    className={renderDockBtnCls()}
                  >
                    <Split className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Split' : 'Tách'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDuplicateClip?.(currentClip.id)}
                    aria-label={isEn ? 'Duplicate 3D VFX clip' : 'Nhân bản clip hiệu ứng'}
                    className={renderDockBtnCls()}
                  >
                    <Copy className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Duplicate' : 'Nhân bản'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label={isEn ? 'Delete 3D VFX clip' : 'Xóa clip hiệu ứng'}
                    className={renderDockBtnCls(false, true)}
                  >
                    <Trash2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Delete' : 'Xóa'}</span>
                  </button>
                </div>
              );
            }

            if (isTextSelected) {
              return (
                /* SUB-ACTION DOCK FOR TEXT CLIPS */
                <div className={`flex items-center gap-0.5 min-w-full ${subDockTextCls}`}>
                  <button
                    type="button"
                    onClick={() => onSelectClip(null)}
                    aria-label={isEn ? 'Back to main toolbar' : 'Quay lại thanh công cụ chính'}
                    className="flex flex-col items-center justify-center gap-1 px-2 py-1 min-w-[46px] active:scale-90 transition-transform cursor-pointer shrink-0"
                  >
                    <div className={`w-7 h-7 rounded-full ${subDockBackCircleCls} flex items-center justify-center`}>
                      <ChevronLeft className={`w-4 h-4 ${accentLabelCls}`} />
                    </div>
                    <span className={`text-[9.5px] font-semibold ${accentLabelCls} whitespace-nowrap`}>{isEn ? 'Back' : 'Quay lại'}</span>
                  </button>
                  <div className={`w-px h-7 mx-1 shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />

                  <button
                    type="button"
                    onClick={() => {
                      setTextEditTab('text');
                      setActiveDrawer('text_edit');
                    }}
                    aria-label={isEn ? 'Edit text content' : 'Sửa nội dung chữ'}
                    className={renderDockBtnCls(true)}
                  >
                    <Type className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Edit text' : 'Sửa chữ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTextEditTab('animation');
                      setActiveDrawer('text_edit');
                    }}
                    aria-label={isEn ? 'Text animation and karaoke' : 'Hoạt ảnh chữ và karaoke'}
                    className={renderDockBtnCls()}
                  >
                    <Sparkles className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Animate' : 'Hoạt ảnh'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTextEditTab('font');
                      setActiveDrawer('text_edit');
                    }}
                    aria-label={isEn ? 'Change font family' : 'Đổi phông chữ'}
                    className={renderDockBtnCls()}
                  >
                    <span className="w-[18px] h-[18px] flex items-center justify-center font-serif font-black text-sm leading-none">F</span>
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Font' : 'Phông chữ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTextEditTab('color');
                      setActiveDrawer('text_edit');
                    }}
                    aria-label={isEn ? 'Font size and color' : 'Cỡ chữ và màu sắc'}
                    className={renderDockBtnCls()}
                  >
                    <Sliders className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Size & Color' : 'Cỡ & Màu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTextEditTab('stroke');
                      setActiveDrawer('text_edit');
                    }}
                    aria-label={isEn ? 'Text stroke and background' : 'Viền chữ và nền'}
                    className={renderDockBtnCls()}
                  >
                    <Square className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Stroke' : 'Viền chữ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTextEditTab('style');
                      setActiveDrawer('text_edit');
                    }}
                    aria-label={isEn ? 'Text style options' : 'Kiểu dáng chữ'}
                    className={renderDockBtnCls()}
                  >
                    <Bold className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Style' : 'Kiểu dáng'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onSplitClip}
                    aria-label={isEn ? 'Split text clip' : 'Tách clip chữ'}
                    className={renderDockBtnCls()}
                  >
                    <Split className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Split' : 'Tách'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDuplicateClip?.(currentClip.id)}
                    aria-label={isEn ? 'Duplicate text clip' : 'Nhân bản clip chữ'}
                    className={renderDockBtnCls()}
                  >
                    <Copy className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Duplicate' : 'Nhân bản'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label={isEn ? 'Delete text clip' : 'Xóa clip chữ'}
                    className={renderDockBtnCls(false, true)}
                  >
                    <Trash2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Delete' : 'Xóa'}</span>
                  </button>
                </div>
              );
            }

            if (isAudioSelected) {
              return (
                /* SUB-ACTION DOCK FOR AUDIO CLIPS */
                <div className={`flex items-center gap-0.5 min-w-full ${subDockTextCls}`}>
                  <button
                    type="button"
                    onClick={() => onSelectClip(null)}
                    aria-label={isEn ? 'Back to main toolbar' : 'Quay lại thanh công cụ chính'}
                    className="flex flex-col items-center justify-center gap-1 px-2 py-1 min-w-[46px] active:scale-90 transition-transform cursor-pointer shrink-0"
                  >
                    <div className={`w-7 h-7 rounded-full ${subDockBackCircleCls} flex items-center justify-center`}>
                      <ChevronLeft className={`w-4 h-4 ${accentLabelCls}`} />
                    </div>
                    <span className={`text-[9.5px] font-semibold ${accentLabelCls} whitespace-nowrap`}>{isEn ? 'Back' : 'Quay lại'}</span>
                  </button>
                  <div className={`w-px h-7 mx-1 shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />

                  <button
                    type="button"
                    onClick={onSplitClip}
                    aria-label={isEn ? 'Split audio clip' : 'Tách clip âm thanh'}
                    className={renderDockBtnCls()}
                  >
                    <Split className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Split' : 'Tách'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTrimStartToPlayhead}
                    aria-label={isEn ? 'Trim audio start to playhead' : 'Xóa phần bên trái đầu phát'}
                    className={renderDockBtnCls()}
                  >
                    {renderTrimLeftSvg()}
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Trim Left' : 'Xóa trái'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTrimEndToPlayhead}
                    aria-label={isEn ? 'Trim audio end to playhead' : 'Xóa phần bên phải đầu phát'}
                    className={renderDockBtnCls()}
                  >
                    {renderTrimRightSvg()}
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Trim Right' : 'Xóa phải'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDrawer('volume')}
                    aria-label={isEn ? 'Adjust audio volume and EQ' : 'Chỉnh âm lượng và EQ'}
                    className={renderDockBtnCls(activeDrawer === 'volume')}
                  >
                    <Volume2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Volume' : 'Âm lượng'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDrawer('speed')}
                    aria-label={isEn ? 'Adjust audio speed' : 'Chỉnh tốc độ âm thanh'}
                    className={renderDockBtnCls(activeDrawer === 'speed')}
                  >
                    <Gauge className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Speed' : 'Tốc độ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDuplicateClip?.(currentClip.id)}
                    aria-label={isEn ? 'Duplicate audio clip' : 'Nhân bản clip âm thanh'}
                    className={renderDockBtnCls()}
                  >
                    <Copy className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Duplicate' : 'Nhân bản'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label={isEn ? 'Delete audio clip' : 'Xóa clip âm thanh'}
                    className={renderDockBtnCls(false, true)}
                  >
                    <Trash2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Delete' : 'Xóa'}</span>
                  </button>
                </div>
              );
            }

            if (isStickerSelected) {
              const curScale = computeNextMobileStickerScalePercent(currentClip.scale, 0);
              const curRot = currentClip.rotation ?? 0;
              return (
                /* SUB-ACTION DOCK FOR STICKERS */
                <div className={`flex items-center gap-0.5 min-w-full ${subDockTextCls}`}>
                  <button
                    type="button"
                    onClick={() => onSelectClip(null)}
                    aria-label={isEn ? 'Back to main toolbar' : 'Quay lại thanh công cụ chính'}
                    className="flex flex-col items-center justify-center gap-1 px-2 py-1 min-w-[46px] active:scale-90 transition-transform cursor-pointer shrink-0"
                  >
                    <div className={`w-7 h-7 rounded-full ${subDockBackCircleCls} flex items-center justify-center`}>
                      <ChevronLeft className={`w-4 h-4 ${accentLabelCls}`} />
                    </div>
                    <span className={`text-[9.5px] font-semibold ${accentLabelCls} whitespace-nowrap`}>{isEn ? 'Back' : 'Quay lại'}</span>
                  </button>
                  <div className={`w-px h-7 mx-1 shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />

                  <button
                    type="button"
                    onClick={() => setActiveDrawer('stickers')}
                    aria-label={isEn ? 'Add another sticker' : 'Thêm nhãn dán khác'}
                    className={renderDockBtnCls(activeDrawer === 'stickers')}
                  >
                    <Smile className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Stickers' : 'Thêm nhãn'}</span>
                  </button>

                  <button
                    type="button"
                    aria-label={isEn ? `Zoom out sticker (current ${curScale}%)` : `Thu nhỏ nhãn dán (hiện ${curScale}%)`}
                    title={`${curScale}%`}
                    onClick={() => {
                      const nextScale = computeNextMobileStickerScalePercent(
                        currentClip.scale,
                        -MOBILE_STICKER_SCALE_STEP_PCT
                      );
                      onUpdateClipProp('scale', nextScale, currentClip.id);
                      triggerHapticFeedback(8);
                      triggerMobileToast(isEn ? `Scale ${nextScale}%` : `Tỷ lệ nhãn dán ${nextScale}%`);
                    }}
                    className={renderDockBtnCls()}
                  >
                    <ZoomOut className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Smaller' : 'Thu nhỏ'}</span>
                  </button>

                  <button
                    type="button"
                    aria-label={isEn ? `Zoom in sticker (current ${curScale}%)` : `Phóng to nhãn dán (hiện ${curScale}%)`}
                    title={`${curScale}%`}
                    onClick={() => {
                      const nextScale = computeNextMobileStickerScalePercent(
                        currentClip.scale,
                        MOBILE_STICKER_SCALE_STEP_PCT
                      );
                      onUpdateClipProp('scale', nextScale, currentClip.id);
                      triggerHapticFeedback(8);
                      triggerMobileToast(isEn ? `Scale ${nextScale}%` : `Tỷ lệ nhãn dán ${nextScale}%`);
                    }}
                    className={renderDockBtnCls()}
                  >
                    <ZoomIn className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Larger' : 'Phóng to'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateClipProp('rotation', (curRot + 45) % 360, currentClip.id)}
                    aria-label={isEn ? 'Rotate sticker 45 degrees' : 'Xoay nhãn dán 45 độ'}
                    className={renderDockBtnCls()}
                  >
                    <RotateCw className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Rotate 45°' : 'Xoay 45°'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateClipProp('flipH', !currentClip.flipH, currentClip.id)}
                    aria-label={isEn ? 'Flip sticker horizontally' : 'Lật ngang nhãn dán'}
                    className={renderDockBtnCls(Boolean(currentClip.flipH))}
                  >
                    <FlipHorizontal2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Flip H' : 'Lật ngang'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateClipProp('flipV', !currentClip.flipV, currentClip.id)}
                    aria-label={isEn ? 'Flip sticker vertically' : 'Lật dọc nhãn dán'}
                    className={renderDockBtnCls(Boolean(currentClip.flipV))}
                  >
                    <FlipVertical2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Flip V' : 'Lật dọc'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onSplitClip}
                    aria-label={isEn ? 'Split sticker clip' : 'Tách clip nhãn dán'}
                    className={renderDockBtnCls()}
                  >
                    <Split className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Split' : 'Tách'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDuplicateClip?.(currentClip.id)}
                    aria-label={isEn ? 'Duplicate sticker clip' : 'Nhân bản nhãn dán'}
                    className={renderDockBtnCls()}
                  >
                    <Copy className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Duplicate' : 'Nhân bản'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    aria-label={isEn ? 'Delete sticker clip' : 'Xóa nhãn dán'}
                    className={renderDockBtnCls(false, true)}
                  >
                    <Trash2 className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Delete' : 'Xóa'}</span>
                  </button>
                </div>
              );
            }

            return (
              /* SUB-ACTION DOCK FOR VIDEO CLIPS */
              <div className={`flex items-center gap-0.5 min-w-full ${subDockTextCls}`}>
                <button
                  type="button"
                  onClick={() => onSelectClip(null)}
                  aria-label={isEn ? 'Back to main toolbar' : 'Quay lại thanh công cụ chính'}
                  className="flex flex-col items-center justify-center gap-1 px-2 py-1 min-w-[46px] active:scale-90 transition-transform cursor-pointer shrink-0"
                >
                  <div className={`w-7 h-7 rounded-full ${subDockBackCircleCls} flex items-center justify-center`}>
                    <ChevronLeft className={`w-4 h-4 ${accentLabelCls}`} />
                  </div>
                  <span className={`text-[9.5px] font-semibold ${accentLabelCls} whitespace-nowrap`}>Quay lại</span>
                </button>
                <div className={`w-px h-7 mx-1 shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />

                {/* Edit Motion Graphic Card when selected clip has motifConfig */}
                {currentClip.motifConfig && (
                  <button
                    type="button"
                    onClick={() => setActiveDrawer('motif_edit')}
                    aria-label={isEn ? 'Edit Motion Graphic' : 'Chỉnh sửa thẻ đồ họa'}
                    className={renderDockBtnCls(activeDrawer === 'motif_edit')}
                  >
                    <Type className="w-[18px] h-[18px] text-[#00CAE0]" />
                    <span className={`text-[10px] leading-tight whitespace-nowrap font-semibold ${isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'}`}>
                      {isEn ? 'Edit Graphic' : 'Sửa Đồ họa'}
                    </span>
                  </button>
                )}

                {/* Split (Tách) */}
                <button
                  type="button"
                  onClick={onSplitClip}
                  aria-label={isEn ? 'Split clip at playhead' : 'Tách clip tại đầu phát'}
                  className={renderDockBtnCls()}
                >
                  <Split className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">Tách</span>
                </button>

                {/* Ripple Trim Left (Xóa trái) */}
                <button
                  type="button"
                  onClick={onTrimStartToPlayhead}
                  aria-label={isEn ? 'Trim start to playhead' : 'Xóa trái tới đầu phát'}
                  className={renderDockBtnCls()}
                >
                  {renderTrimLeftSvg()}
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Trim Left' : 'Xóa trái'}</span>
                </button>

                {/* Ripple Trim Right (Xóa phải) */}
                <button
                  type="button"
                  onClick={onTrimEndToPlayhead}
                  aria-label={isEn ? 'Trim end to playhead' : 'Xóa phải tới đầu phát'}
                  className={renderDockBtnCls()}
                >
                  {renderTrimRightSvg()}
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Trim Right' : 'Xóa phải'}</span>
                </button>

                {/* Speed (Tốc độ) */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('speed')}
                  aria-label={isEn ? 'Adjust clip speed' : 'Chỉnh tốc độ clip'}
                  className={renderDockBtnCls(activeDrawer === 'speed')}
                >
                  <Gauge className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Speed' : 'Tốc độ'}</span>
                </button>

                {/* Volume (Âm lượng) */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('volume')}
                  aria-label={isEn ? 'Adjust clip volume' : 'Chỉnh âm lượng clip'}
                  className={renderDockBtnCls(activeDrawer === 'volume')}
                >
                  <Volume2 className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Volume' : 'Âm lượng'}</span>
                </button>

                {/* Clip animation (Hoạt ảnh) */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('animation')}
                  aria-label={isEn ? 'Clip animation' : 'Hoạt ảnh clip'}
                  className={renderDockBtnCls(activeDrawer === 'animation')}
                >
                  <Sparkles className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Animate' : 'Hoạt ảnh'}</span>
                </button>

                {/* Filters (Bộ lọc cho clip) */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('filters')}
                  aria-label={isEn ? 'Color LUT filters' : 'Bộ lọc màu clip'}
                  className={renderDockBtnCls(activeDrawer === 'filters')}
                >
                  <Filter className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Filters' : 'Bộ lọc'}</span>
                </button>

                {/* Auto Cutout (Xóa nền) */}
                <button
                  type="button"
                  onClick={() => {
                    if (!currentClip.autoCutout) warmUpBackgroundSegmenter();
                    onUpdateClipProp('autoCutout', !currentClip.autoCutout);
                  }}
                  aria-label={isEn ? 'Toggle background cutout' : 'Bật tắt xóa nền tự động'}
                  className={renderDockBtnCls(Boolean(currentClip.autoCutout))}
                >
                  <Wand2 className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Cutout' : 'Xóa nền'}</span>
                </button>

                {/* Chroma Key (Phông xanh) */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('chroma')}
                  aria-label={isEn ? 'Chroma Key Green Screen' : 'Tách phông xanh Chroma Key'}
                  className={renderDockBtnCls(Boolean(currentClip.removeBg))}
                >
                  <Sparkles className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Chroma' : 'Phông xanh'}</span>
                </button>

                {/* Switch between Main Track <-> Overlay (Lớp phủ) */}
                {onToggleClipOverlay && (
                  <button
                    type="button"
                    onClick={() => onToggleClipOverlay(currentClip.id)}
                    aria-label={
                      currentClip.trackIndex === 0
                        ? isEn ? 'Move to overlay track' : 'Chuyển thành lớp phủ'
                        : isEn ? 'Move to main track' : 'Chuyển về rãnh chính'
                    }
                    className={renderDockBtnCls(currentClip.trackIndex !== 0)}
                  >
                    <Layers className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">
                      {currentClip.trackIndex === 0
                        ? isEn ? 'Overlay' : 'Lớp phủ'
                        : isEn ? 'Main Track' : 'Rãnh chính'}
                    </span>
                  </button>
                )}

                {/* Crop (Cắt cúp) */}
                <button
                  type="button"
                  onClick={() => {
                    onOpenCropModal();
                    triggerMobileToast(
                      isEn
                        ? 'Drag corners/edges on video to crop · Tap Done when finished'
                        : 'Kéo các góc/cạnh trên video để cắt cúp · Bấm Xong khi hoàn tất'
                    );
                  }}
                  aria-label={isEn ? 'Crop video frame' : 'Cắt cúp khung hình'}
                  className={renderDockBtnCls()}
                >
                  <Crop className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Crop' : 'Cắt cúp'}</span>
                </button>

                {/* Flip Horizontal (Lật) */}
                <button
                  type="button"
                  onClick={onFlipHorizontal}
                  aria-label={isEn ? 'Flip horizontally' : 'Lật ngang khung hình'}
                  className={renderDockBtnCls(Boolean(currentClip.flipH))}
                >
                  <FlipHorizontal2 className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Flip' : 'Lật'}</span>
                </button>

                {/* Mask (Mặt nạ hình học) */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('mask')}
                  aria-label={isEn ? 'Clip shape mask' : 'Mặt nạ hình học'}
                  className={renderDockBtnCls(Boolean(currentClip.maskType && currentClip.maskType !== 'none'))}
                >
                  <Square className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Mask' : 'Mặt nạ'}</span>
                </button>

                {/* PIP Style: Corner Radius & Opacity */}
                <button
                  type="button"
                  onClick={() => setActiveDrawer('pip_style')}
                  aria-label={isEn ? 'Opacity and corner radius' : 'Độ mờ và bo góc'}
                  className={renderDockBtnCls((currentClip.cornerRadius ?? 0) > 0 || (currentClip.opacity ?? 100) < 100)}
                >
                  <Sliders className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Opacity & Radius' : 'Mờ & Bo góc'}</span>
                </button>

                {/* Duplicate Video Clip */}
                {onDuplicateClip && (
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateClip(currentClip.id);
                      triggerHapticFeedback(15);
                      triggerMobileToast(isEn ? 'Clip duplicated' : 'Đã nhân bản clip');
                    }}
                    aria-label={isEn ? 'Duplicate clip' : 'Nhân bản clip'}
                    className={renderDockBtnCls()}
                  >
                    <Copy className="w-[18px] h-[18px]" />
                    <span className="text-[10px] leading-tight whitespace-nowrap">{isEn ? 'Copy' : 'Nhân bản'}</span>
                  </button>
                )}

                {/* Delete (Xóa) */}
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  aria-label={isEn ? 'Delete selected clip' : 'Xóa clip đang chọn'}
                  className={renderDockBtnCls(false, true)}
                >
                  <Trash2 className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">Xóa</span>
                </button>
              </div>
            );
          })()
        ) : (
          /* ROOT DOCK WHEN NO CLIP IS SELECTED (CapCut Mobile style) */
          <div className="flex items-center gap-0.5 min-w-full">
            {(
              [
                { id: 'add_media', label: isEn ? 'Add' : 'Thêm tệp', icon: Plus },
                { id: 'edit', label: isEn ? 'Edit' : 'Chỉnh sửa', icon: Scissors },
                { id: 'audio', label: isEn ? 'Audio' : 'Âm thanh', icon: Music },
                { id: 'text', label: isEn ? 'Text' : 'Văn bản', icon: Type },
                { id: 'stickers', label: isEn ? 'Stickers' : 'Nhãn dán', icon: Smile },
                { id: 'overlay', label: isEn ? 'Overlay' : 'Lớp phủ', icon: Film },
                { id: 'effects', label: isEn ? 'Effects' : 'Hiệu ứng', icon: Sparkles },
                { id: 'transitions', label: isEn ? 'Transitions' : 'Chuyển tiếp', icon: ArrowRightLeft },
                { id: 'ratio', label: isEn ? 'Ratio' : 'Tỷ lệ', icon: Square },
                { id: 'filters', label: isEn ? 'Filters' : 'Bộ lọc', icon: Filter },
                { id: 'adjust', label: isEn ? 'Adjust' : 'Điều chỉnh', icon: Sliders },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              const isActive = activeDrawer === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  aria-label={tool.label}
                  onClick={() => {
                    if (tool.id === 'add_media') {
                      setShowAddMediaModal(true);
                      return;
                    }
                    if (tool.id === 'edit') {
                      const target = videoClips.find(
                        (c) => playheadSec >= c.startTime && playheadSec <= c.startTime + c.duration
                      ) || videoClips[0];
                      if (target) {
                        onSelectClip(target.id);
                      } else {
                        triggerHapticFeedback(10);
                        triggerMobileToast(
                          isEn
                            ? 'Tap "+ Add" to add a video or photo clip first'
                            : 'Hãy bấm "Thêm tệp" để thêm video/ảnh vào rãnh chính trước khi chỉnh sửa'
                        );
                      }
                      return;
                    }
                    if (tool.id === 'overlay') {
                      if (onAddOverlayMedia) {
                        onAddOverlayMedia();
                      } else {
                        setShowAddMediaModal(true);
                      }
                      return;
                    }
                    if (
                      videoClips.length === 0 &&
                      (tool.id === 'adjust' ||
                        tool.id === 'filters' ||
                        tool.id === 'effects' ||
                        tool.id === 'transitions')
                    ) {
                      triggerHapticFeedback(10);
                      const emptyTrackToastMap: Record<'adjust' | 'filters' | 'effects' | 'transitions', string> = {
                        adjust: isEn
                          ? 'Add a video or photo to Track 0 first to adjust color & light'
                          : 'Hãy thêm video/ảnh vào rãnh chính trước khi dùng Điều chỉnh màu',
                        filters: isEn
                          ? 'Add a video or photo to Track 0 first to apply LUT filters'
                          : 'Hãy thêm video/ảnh vào rãnh chính trước khi dùng Bộ lọc LUT',
                        effects: isEn
                          ? 'Add a video or photo to Track 0 first to apply video effects'
                          : 'Hãy thêm video/ảnh vào rãnh chính trước khi thêm Hiệu ứng',
                        transitions: isEn
                          ? 'Add video clips to Track 0 first to insert transitions'
                          : 'Hãy thêm video vào rãnh chính trước khi chèn Chuyển tiếp',
                      };
                      triggerMobileToast(emptyTrackToastMap[tool.id]);
                      return;
                    }
                    setActiveDrawer((prev) => (prev === tool.id ? null : tool.id));
                  }}
                  className={renderDockBtnCls(isActive)}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  <span className="text-[10px] leading-tight whitespace-nowrap">
                    {tool.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* 6. MODAL: MEDIA PICKER ACTION SHEET (Phone / Google Photos Library) */}
      {showAddMediaModal && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/30 animate-in fade-in"
            onClick={() => setShowAddMediaModal(false)}
          />
          <div
            className={`relative z-10 w-full p-4 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col gap-3 animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto -mt-1" />
            <div className="flex items-center justify-between pb-2 border-b border-inherit">
              <span className="font-bold text-sm">
                {isEn ? 'Import from Device' : 'Thêm phương tiện từ thiết bị'}
              </span>
              <button
                type="button"
                onClick={() => setShowAddMediaModal(false)}
                aria-label={isEn ? 'Close media picker' : 'Đóng chọn phương tiện'}
                className={`p-1 rounded-full cursor-pointer ${
                  isLight ? 'hover:bg-slate-100 text-[#0F172A]' : 'hover:bg-white/10 text-white'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  onAddMedia('video');
                  setShowAddMediaModal(false);
                }}
                aria-label={isEn ? 'Open video library' : 'Mở thư viện video'}
                className={`w-full p-3 rounded-2xl border flex items-center gap-3 active:scale-98 transition-all cursor-pointer text-left ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#0F172A]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 text-white'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-slate-200 text-slate-800' : 'bg-white/10 text-[#00CAE0]'
                }`}>
                  <Film className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs">{isEn ? 'Video Library' : 'Thư viện Video'}</div>
                  <div className="text-[10px] text-[#64748B] truncate">
                    {isEn ? 'Pick videos from Phone / Google Photos' : 'Mở video từ Thư viện điện thoại / Google Photos'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onAddMedia('image');
                  setShowAddMediaModal(false);
                }}
                aria-label={isEn ? 'Open image library' : 'Mở thư viện ảnh'}
                className={`w-full p-3 rounded-2xl border flex items-center gap-3 active:scale-98 transition-all cursor-pointer text-left ${
                  isLight
                    ? 'bg-sky-50 border-sky-200 hover:bg-sky-100 text-[#0F172A]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 text-[#E4E4E7]'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-[#00CAE0] text-[#090D12] flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs">{isEn ? 'Photo Library' : 'Thư viện Ảnh'}</div>
                  <div className="text-[10px] text-[#64748B] truncate">
                    {isEn ? 'Pick photos from your device' : 'Mở hình ảnh từ Thư viện điện thoại'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onAddMedia('audio');
                  setShowAddMediaModal(false);
                }}
                aria-label={isEn ? 'Open audio files' : 'Mở tệp âm thanh'}
                className={`w-full p-3 rounded-2xl border flex items-center gap-3 active:scale-98 transition-all cursor-pointer text-left ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-[#0F172A]'
                    : 'bg-white/5 border-white/10 hover:bg-white/10 text-white'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-slate-200 text-slate-800' : 'bg-white/10 text-[#38BDF8]'
                }`}>
                  <Music className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs">{isEn ? 'Audio Files' : 'Tệp Âm thanh'}</div>
                  <div className="text-[10px] text-[#64748B] truncate">
                    {isEn ? 'Open MP3, WAV, M4A files from device' : 'Mở file nhạc, MP3, WAV từ thiết bị'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onAddMedia('all');
                  setShowAddMediaModal(false);
                }}
                aria-label={isEn ? 'Open all media files' : 'Mở tất cả tệp đa phương tiện'}
                className={`w-full p-3 rounded-2xl border flex items-center gap-3 active:scale-98 transition-all cursor-pointer text-left ${
                  isLight ? 'bg-gray-100 border-gray-200 text-[#0F172A]' : 'bg-white/5 border-white/10 text-white'
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-white'
                }`}>
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs">{isEn ? 'All Media Files' : 'Tất cả tệp đa phương tiện'}</div>
                  <div className="text-[10px] text-[#64748B] truncate">
                    {isEn ? 'Browse any video, image, or audio file' : 'Chọn bất kỳ tệp video, ảnh, âm thanh nào'}
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. SLIDING BOTTOM SHEETS / DRAWERS */}

      {/* DRAWER 1: TRANSITION BOTTOM DRAWER */}
      {activeDrawer === 'transitions' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[82dvh] min-h-[240px] pb-[env(safe-area-inset-bottom)] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mt-2 shrink-0" />
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2 font-bold text-xs">
                <ArrowRightLeft className="w-4 h-4 text-[#00CAE0]" />
                <span>{isEn ? 'Transitions' : 'Chuyển cảnh'}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs cursor-pointer"
              >
                {isEn ? 'Done' : 'Xong'}
              </button>
            </div>
            {/* Search Bar + Category Tabs */}
            <div className="px-4 pt-2 pb-1 shrink-0">
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                  isLight ? 'bg-[#F1F5F9] border-[#CBD5E1]' : 'bg-[#101219] border-white/10'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                <input
                  type="text"
                  value={transitionSearch}
                  onChange={(e) => setTransitionSearch(e.target.value)}
                  placeholder={
                    isEn
                      ? `Search ${TRANSITION_CATALOG.length} GLSL transitions...`
                      : `Tìm trong ${TRANSITION_CATALOG.length} chuyển tiếp GLSL...`
                  }
                  className="bg-transparent border-none outline-none text-[11px] flex-1 min-w-0 text-inherit placeholder:text-[#94A3B8]"
                />
                {transitionSearch && (
                  <button type="button" onClick={() => setTransitionSearch('')} className="cursor-pointer">
                    <X className="w-3 h-3 text-[#94A3B8]" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 px-4 pt-1 pb-1.5 shrink-0">
              <label className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={mobileAutoTransitionSfx}
                  onChange={(e) => setMobileAutoTransitionSfx(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
                <span>{isEn ? '🔊 Auto-pair SFX' : '🔊 Tự gắn SFX'}</span>
              </label>
              {onCommitBatchClips && (
                <button
                  type="button"
                  onClick={() => {
                    const track0WithTr = clips.filter(
                      (c) =>
                        c.trackIndex === 0 &&
                        !c.disabled &&
                        c.transitionType &&
                        c.transitionType !== 'none'
                    );
                    if (track0WithTr.length === 0) {
                      triggerMobileToast(
                        isEn
                          ? 'Add at least 1 transition first'
                          : 'Hãy chọn chuyển cảnh cho clip trước khi gắn SFX'
                      );
                      return;
                    }
                    const track0Ids = clips.filter((c) => c.trackIndex === 0).map((c) => c.id);
                    const synced = syncTransitionAutoSfxClips(
                      clips,
                      track0Ids,
                      resolveMobileTransitionAutoSfxAsset
                    );
                    onCommitBatchClips(() => synced.clips, 'mobile:auto-transition-sfx');
                    triggerHapticFeedback(14);
                    triggerMobileToast(
                      isEn
                        ? `Paired ${synced.attachedCount} transition SFX!`
                        : `🔊 Đã gắn ${synced.attachedCount} SFX khớp chuyển cảnh!`
                    );
                  }}
                  className="px-2.5 py-1 rounded-full bg-[#00CAE0]/15 border border-[#00CAE0]/40 text-[#00CAE0] text-[10.5px] font-semibold cursor-pointer"
                >
                  {isEn ? '🔊 Pair All SFX' : '🔊 Gắn SFX mọi chuyển cảnh'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-4 py-1.5 border-b border-inherit shrink-0">
              {(
                [
                  { id: 'featured', label: isEn ? `⭐ Featured (${FEATURED_TRANSITION_IDS.length})` : `⭐ Nổi bật (${FEATURED_TRANSITION_IDS.length})` },
                  { id: 'all', label: isEn ? `All (${TRANSITION_CATALOG.length})` : `Tất cả (${TRANSITION_CATALOG.length})` },
                  { id: 'basic', label: isEn ? 'Basic & Dissolve' : 'Cơ bản & Mờ dần' },
                  { id: 'camera', label: isEn ? 'Camera & Zoom' : 'Máy ảnh & Zoom' },
                  { id: 'mg', label: isEn ? 'Slide & Wipe' : 'Trượt & Hình học' },
                  { id: 'glitch', label: isEn ? 'Glitch & Light' : 'Glitch & Ánh sáng' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setTransitionCategory(cat.id);
                    setTransitionVisibleLimit(64);
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    transitionCategory === cat.id
                      ? 'bg-[#00CAE0] text-[#071013]'
                      : isLight
                      ? 'bg-gray-100 text-[#475569]'
                      : 'bg-white/10 text-[#94A3B8]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Grid of Transition Cards */}
            {(() => {
              const filteredMobTrans = TRANSITION_CATALOG.filter((tr) => {
                if (transitionSearch.trim()) {
                  const q = transitionSearch.trim().toLowerCase();
                  return tr.label.toLowerCase().includes(q) || tr.id.toLowerCase().includes(q);
                }
                return (
                  transitionCategory === 'all' ||
                  tr.id === 'none' ||
                  (transitionCategory === 'featured'
                    ? Boolean(tr.featured)
                    : tr.cat === transitionCategory)
                );
              });
              const shownMobTrans = transitionSearch.trim()
                ? filteredMobTrans
                : filteredMobTrans.slice(0, transitionVisibleLimit);
              return (
            <div className="flex-1 overflow-y-auto touch-pan-y p-4 grid grid-cols-4 gap-2.5 content-start">
              {shownMobTrans.map((tr) => {
                const isSelected = (transitionClip?.transitionType || 'none') === tr.id;
                return (
                  <button
                    key={tr.uid}
                    type="button"
                    onClick={() => handleSelectTransition(tr.id as TransitionType)}
                    className="flex flex-col items-center text-center group cursor-pointer active:scale-95 transition-transform"
                  >
                    <div
                      className={`relative w-full aspect-square rounded-xl overflow-hidden shadow-sm border-2 transition-all ${
                        isSelected
                          ? 'border-[#00CAE0] ring-4 ring-[#00CAE0]/40 scale-105'
                          : isLight
                          ? 'border-[#CBD5E1]'
                          : 'border-white/10'
                      }`}
                    >
                      <NyPreviewThumb spec={getTransitionPreview(tr.id)} />
                      <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-black/70 text-[8.5px] font-bold text-[#00CAE0] flex items-center gap-0.5">
                        {tr.featured && <span className="text-amber-400">★</span>}
                        <span>{tr.icon}</span>
                      </span>
                      <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/70 text-[8.5px] font-mono text-white">
                        {tr.dur}s
                      </span>
                    </div>
                    <span className="text-[9.5px] mt-1 font-medium truncate w-full leading-tight text-inherit">
                      {tr.label}
                    </span>
                  </button>
                );
              })}
              {shownMobTrans.length < filteredMobTrans.length && (
                <div className="col-span-4 flex items-center justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setTransitionVisibleLimit((n) => n + 64)}
                    className="px-3.5 py-1.5 rounded-full bg-[#00CAE0]/15 border border-[#00CAE0]/40 text-[#00CAE0] text-xs font-semibold cursor-pointer"
                  >
                    {isEn
                      ? `Load more (${shownMobTrans.length}/${filteredMobTrans.length})`
                      : `Tải thêm (${shownMobTrans.length}/${filteredMobTrans.length})`}
                  </button>
                </div>
              )}
            </div>
              );
            })()}

            {/* Duration, Softness & Direction Sliders */}
            <div className="px-5 py-2 border-t border-inherit shrink-0 space-y-1.5">
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-mono text-[#94A3B8]">0.1s</span>
                <input
                  type="range"
                  min={0.1}
                  max={3.5}
                  step={0.1}
                  value={transitionDuration}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setTransitionDuration(val);
                    const targetId = transitionClip?.id;
                    if (targetId) {
                      onUpdateClipProp('transitionDuration', val, targetId);
                    }
                  }}
                  className="flex-1 accent-[#00CAE0] h-1.5 cursor-pointer"
                />
                <span className="text-[10px] font-mono text-[#94A3B8]">3.5s</span>
                <span className="font-mono text-xs text-[#00CAE0] font-bold w-10 text-right">
                  {transitionDuration.toFixed(1)}s
                </span>
              </div>
              {supportsCustomGlTransitionParams(transitionClip?.transitionType) && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#94A3B8] shrink-0">
                      {isEn ? 'Soft' : 'Độ mềm'}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={transitionSoftness}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTransitionSoftness(val);
                        const targetId = transitionClip?.id;
                        if (targetId) {
                          onUpdateClipProp('transitionSoftness', val, targetId);
                        }
                      }}
                      className="flex-1 accent-[#00CAE0] h-1 cursor-pointer min-w-0"
                    />
                    <span className="font-mono text-[10px] text-[#00CAE0] w-7 text-right">
                      {Math.round(transitionSoftness)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#94A3B8] shrink-0">
                      {isEn ? 'Angle' : 'Hướng'}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={transitionDirectionDeg}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTransitionDirectionDeg(val);
                        const targetId = transitionClip?.id;
                        if (targetId) {
                          onUpdateClipProp('transitionDirectionDeg', val, targetId);
                        }
                      }}
                      className="flex-1 accent-[#00CAE0] h-1 cursor-pointer min-w-0"
                    />
                    <span className="font-mono text-[10px] text-[#00CAE0] w-7 text-right">
                      {Math.round(transitionDirectionDeg)}°
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action Row: 'Tất cả' on left, 'Hiệu ứng chuyển tiếp' center, '✓' right (Image 3 right) */}
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-inherit shrink-0">
              <button
                type="button"
                onClick={() => {
                  const type = (transitionClip?.transitionType && transitionClip.transitionType !== 'none'
                    ? transitionClip.transitionType
                    : 'cross_dissolve') as TransitionType;
                  if (onCommitBatchClips) {
                    onCommitBatchClips((prev) => {
                      const updated = prev.map((c) =>
                        c.trackIndex === 0
                          ? {
                              ...c,
                              transitionType: type,
                              transitionDuration,
                              transitionSoftness,
                              transitionDirectionDeg,
                            }
                          : c
                      );
                      if (!mobileAutoTransitionSfx) return updated;
                      const track0Ids = updated.filter((c) => c.trackIndex === 0).map((c) => c.id);
                      return syncTransitionAutoSfxClips(
                        updated,
                        track0Ids,
                        resolveMobileTransitionAutoSfxAsset
                      ).clips;
                    }, 'mobile:transition-all');
                  } else {
                    onApplyTransitionToAll(type, transitionDuration);
                  }
                  triggerMobileToast(
                    isEn ? 'Applied transition to all cuts!' : 'Đã áp dụng chuyển cảnh cho tất cả điểm cắt!'
                  );
                }}
                className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold text-[#00CAE0] bg-[#00CAE0]/15 active:scale-95 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Tất cả</span>
              </button>

              <div className="font-bold text-xs tracking-tight">
                Hiệu ứng chuyển tiếp
              </div>

              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="w-8 h-8 rounded-full bg-[#00CAE0] text-black flex items-center justify-center font-bold active:scale-95 shadow-sm cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[3]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 2: STICKER BOTTOM SHEET (CapCut Mobile style - Image 6) */}
      {activeDrawer === 'stickers' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/20"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[82dvh] min-h-[240px] pb-[env(safe-area-inset-bottom)] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mt-2 shrink-0" />
            {/* Header with Search Bar */}
            <div className="p-3 border-b border-inherit shrink-0 flex items-center gap-2">
              <div
                className={`flex-1 flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                  isLight ? 'bg-[#F1F5F9] border-[#CBD5E1]' : 'bg-[#1F212C] border-[#313544]'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-[#94A3B8]" />
                <input
                  type="text"
                  placeholder="Tìm kiếm nhãn dán..."
                  value={stickerSearch}
                  onChange={(e) => setStickerSearch(e.target.value)}
                  onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest' })}
                  className="bg-transparent border-none outline-hidden text-xs flex-1 text-inherit placeholder:text-[#94A3B8]"
                />
                {stickerSearch && (
                  <button type="button" onClick={() => setStickerSearch('')}>
                    <X className="w-3.5 h-3.5 text-[#94A3B8]" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="p-1.5 rounded-full hover:bg-black/10 text-inherit cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Category Pills (Biểu cảm, Cờ thế giới, CTA Like/Subscribe, Khung neon) */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3 py-2 border-b border-inherit shrink-0">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'cta', label: '🔔 CTA / Subscribe' },
                  { id: 'faces', label: '😀 Biểu cảm' },
                  { id: 'flags', label: '🌐 Cờ thế giới' },
                  { id: 'emoji', label: '🔥 Xu hướng' },
                  { id: 'neon', label: '✨ Neon' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setStickerCategory(cat.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    stickerCategory === cat.id
                      ? 'bg-[#00CAE0] text-[#071013]'
                      : isLight
                      ? 'bg-gray-100 text-[#475569]'
                      : 'bg-white/10 text-[#94A3B8]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* 4-Column Rounded Square Sticker Cards (Image 6) */}
            <div key={`mob-stk-grid-${stickerCategory}`} className="flex-1 overflow-y-auto touch-pan-y p-3 grid grid-cols-4 gap-2">
              {filteredStickers.map((stk) => {
                const flagCode = stk.cat === 'flags' ? (stk.isoCode || extractFlagIsoCode(stk.icon)) : null;
                const flagUrl = flagCode ? (stk.flagAssetUrl || getFlagAssetUrl(flagCode)) : null;
                const emojiImgUrl = !flagUrl && !stk.badgeText ? (stk.emojiAssetUrl || getEmojiAssetUrl(stk.icon)) : null;
                const emojiMatch = stk.icon.match(/[\p{Emoji}\u200d]+/u);
                const emojiPart = emojiMatch ? emojiMatch[0] : '✨';
                const badgeText =
                  stk.badgeText ||
                  (stk.cat === 'cta' ? stk.icon.replace(/[\p{Emoji}\u200d]+/u, '').trim() : '');

                return (
                  <button
                    key={stk.uid}
                    type="button"
                    onClick={() => {
                      onDropResource(
                        {
                          kind: 'sticker',
                          name: stk.label,
                          duration: 3.5,
                          stickerEmoji: stk.icon,
                          stickerType: stk.id,
                        },
                        3,
                        playheadSec
                      );
                      setActiveDrawer(null);
                    }}
                    className={`aspect-square rounded-2xl border p-1.5 flex flex-col items-center justify-center text-center cursor-pointer active:scale-90 transition-transform shadow-xs ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#00CAE0]'
                        : 'bg-[#1E202B] border-[#2E3140] hover:border-[#00CAE0]'
                    }`}
                  >
                    {flagUrl ? (
                      <img
                        src={flagUrl}
                        alt={stk.label}
                        loading="lazy"
                        decoding="async"
                        onError={(ev) => {
                          if (!flagCode) return;
                          const fallback = getFlagGraphicDataUrl(flagCode);
                          if (ev.currentTarget.src !== fallback) {
                            ev.currentTarget.src = fallback;
                          }
                        }}
                        className="w-8 h-6 rounded object-cover shadow-xs"
                      />
                    ) : badgeText ? (
                      <div className="flex flex-col items-center justify-center gap-0.5 max-w-full">
                        <span className="text-lg leading-none">{emojiPart}</span>
                        <span
                          className="px-1.5 py-0.5 rounded text-[8px] font-black tracking-tight uppercase truncate max-w-[64px] leading-tight shadow-xs"
                          style={{
                            backgroundColor: stk.badgeBg || '#EF4444',
                            color: '#FFFFFF',
                          }}
                        >
                          {badgeText}
                        </span>
                      </div>
                    ) : emojiImgUrl ? (
                      <img
                        src={emojiImgUrl}
                        alt={stk.label}
                        loading="lazy"
                        decoding="async"
                        className="w-9 h-9 object-contain"
                      />
                    ) : (
                      <span className="text-2xl leading-none">{stk.icon}</span>
                    )}
                    <span className="text-[9px] font-medium truncate w-full mt-1 leading-tight text-inherit">
                      {stk.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 3: AUDIO & SOUND EFFECTS BOTTOM SHEET */}
      {activeDrawer === 'audio' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/20"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[82dvh] min-h-[240px] pb-[env(safe-area-inset-bottom)] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mt-2 shrink-0" />
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Music className="w-4 h-4 text-[#00CAE0]" />
                <span>{isEn ? 'Add Sound' : 'Thêm âm thanh'}</span>
              </div>
              <button
                type="button"
                onClick={closeAudioDrawer}
                className="p-1 rounded-full text-inherit hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Direct Device / Google Drive Audio Picker Button */}
            <div className="p-3 pb-1 shrink-0 space-y-2">
              <button
                type="button"
                onClick={() => {
                  onAddMedia('audio');
                  closeAudioDrawer();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#00CAE0] text-[#090D12] font-bold text-xs shadow-md active:scale-98 transition-transform cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{isEn ? 'Pick Audio from Device / Google Drive' : 'Chọn tệp âm thanh từ thiết bị / Google Drive'}</span>
              </button>
              {onAutoBeats && (
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onAutoBeats('beat1');
                      closeAudioDrawer();
                    }}
                    className="py-1.5 px-2 rounded-lg bg-amber-500/15 border border-amber-400/60 text-amber-400 font-semibold text-[11px] cursor-pointer"
                  >
                    ♪ Bắt nhịp Beat
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSnapClipsToBeats?.();
                      closeAudioDrawer();
                    }}
                    className="py-1.5 px-2 rounded-lg bg-[#00CAE0]/15 border border-[#00CAE0]/60 text-[#00CAE0] font-semibold text-[11px] cursor-pointer"
                  >
                    ⚡ Khớp nhịp
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAutoBeats('clear');
                      closeAudioDrawer();
                    }}
                    className="py-1.5 px-2 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-400 font-semibold text-[11px] cursor-pointer"
                  >
                    Xóa nhịp
                  </button>
                </div>
              )}
            </div>

            {/* Search Bar */}
            <div className="px-3 pt-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={audioSearch}
                  onChange={(e) => setAudioSearch(e.target.value)}
                  onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest' })}
                  placeholder={isEn ? 'Search sounds, SFX, BGM...' : 'Tìm nhạc nền, SFX, TikTok...'}
                  className={`w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border outline-none ${
                    isLight
                      ? 'bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#101219] border-[#2C2E3C] text-white'
                  }`}
                />
              </div>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3 py-2 border-b border-inherit shrink-0">
              {(
                [
                  { id: 'all', label: 'Âm thanh thật (MP3)' },
                  { id: 'device', label: '📱 Bộ nhớ máy' },
                  { id: 'tiktok', label: '🔥 Sound Hook & TikTok' },
                  { id: 'meme', label: '😂 Meme & Tiếng cười' },
                  { id: 'youtube', label: '▶️ YouTube / IG / FB' },
                  { id: 'sfx', label: 'Hiệu ứng SFX' },
                  { id: 'bgm', label: '🎵 Nhạc nền BGM' },
                  { id: 'synth', label: '🎹 Tự tạo (Synth)' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    if (cat.id === 'device') {
                      onAddMedia('audio');
                      closeAudioDrawer();
                    } else {
                      setAudioCategory(cat.id);
                    }
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    audioCategory === cat.id
                      ? 'bg-[#00CAE0] text-[#071013]'
                      : isLight
                      ? 'bg-gray-100 text-[#475569]'
                      : 'bg-white/10 text-[#94A3B8]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Audio Items List (Image 1 right) */}
            <div className="flex-1 overflow-y-auto touch-pan-y p-3 space-y-2">
              {SFX_LIBRARY.filter((s) => {
                const catMatch =
                  audioCategory === 'synth'
                    ? !s.isRealAudio
                    : Boolean(s.isRealAudio) && (audioCategory === 'all' || s.subCat === audioCategory);
                const q = audioSearch.trim().toLowerCase();
                if (!q) return catMatch;
                return (
                  catMatch &&
                  (s.label.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
                );
              }).map((sfx) => {
                const isPlayingThis = activePlayingAudioId === sfx.id;
                return (
                  <div
                    key={sfx.id}
                    className={`flex items-center justify-between p-2.5 rounded-xl border shadow-xs transition-colors ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#00CAE0]'
                        : 'bg-[#1E202B] border-[#2E3140] hover:border-[#00CAE0]'
                    }`}
                  >
                    {/* Play Preview Button */}
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (sfxPreviewTimerRef.current !== null) {
                            window.clearTimeout(sfxPreviewTimerRef.current);
                            sfxPreviewTimerRef.current = null;
                          }
                          if (isPlayingThis) {
                            webAudioEngine.stopSfxPreview();
                            setActivePlayingAudioId(null);
                          } else {
                            webAudioEngine.stopSfxPreview();
                            setActivePlayingAudioId(sfx.id);
                            webAudioEngine.playSfx(sfx.id, 0.7, sfx.assetUrl, () =>
                              setActivePlayingAudioId((cur) => (cur === sfx.id ? null : cur))
                            );
                            sfxPreviewTimerRef.current = window.setTimeout(() => {
                              setActivePlayingAudioId((cur) => (cur === sfx.id ? null : cur));
                              sfxPreviewTimerRef.current = null;
                            }, Math.max(400, Math.round((sfx.durationSec + 0.5) * 1000)));
                          }
                        }}
                        className="w-8 h-8 rounded-full bg-[#00CAE0] text-black flex items-center justify-center shrink-0 active:scale-90 transition-transform cursor-pointer"
                      >
                        {isPlayingThis ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span className="truncate">{sfx.label}</span>
                          {sfx.isRealAudio ? (
                            <span className={`px-1 py-0.2 rounded text-[9px] font-mono shrink-0 ${
                              isLight ? 'bg-emerald-100 text-emerald-700 font-semibold' : 'bg-emerald-500/20 text-emerald-400'
                            }`}>
                              MP3
                            </span>
                          ) : (
                            <span className={`px-1 py-0.2 rounded text-[9px] font-mono shrink-0 ${
                              isLight ? 'bg-amber-100 text-amber-800 font-semibold' : 'bg-amber-500/20 text-amber-400'
                            }`}>
                              Synth
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#94A3B8] font-mono">
                          {sfx.category} · {sfx.durationSec.toFixed(1)}s
                        </div>
                      </div>
                    </div>

                    {/* Use Audio Button */}
                    <button
                      type="button"
                      onClick={() => {
                        onDropResource(
                          {
                            kind: 'audio_sfx',
                            name: sfx.label,
                            duration: sfx.durationSec,
                            sourceDuration: sfx.durationSec,
                            sfxPresetId: sfx.id,
                            mediaUrl: sfx.assetUrl,
                          },
                          1,
                          playheadSec
                        );
                        closeAudioDrawer();
                      }}
                      className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs active:scale-95 transition-transform cursor-pointer"
                    >
                      Sử dụng
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 4: TEXT & SUBTITLES BOTTOM SHEET (Image 5) */}
      {activeDrawer === 'text' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/20"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[82dvh] min-h-[240px] pb-[env(safe-area-inset-bottom)] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mt-2 shrink-0" />
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Type className="w-4 h-4 text-[#00CAE0]" />
                <span>{isEn ? 'Add Text & Subtitles' : 'Thêm văn bản & Phụ đề'}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (sfxPreviewTimerRef.current !== null) {
                    window.clearTimeout(sfxPreviewTimerRef.current);
                    sfxPreviewTimerRef.current = null;
                  }
                  webAudioEngine.stopSfxPreview();
                  setActivePlayingAudioId(null);
                  setActiveDrawer(null);
                }}
                className="p-1 rounded-full text-inherit hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto touch-pan-y p-4 space-y-3">
              {/* Add Standard Text Box */}
              <button
                type="button"
                onClick={() => {
                  const initialFontSize = resolveDefaultTextFontSizeByAspectRatio(aspectRatio);
                  const safeFontSize = aspectRatio === '9:16' || aspectRatio === '5.8"' ? 22 : initialFontSize;
                  onDropResource(
                    {
                      kind: 'text',
                      name: 'Văn bản',
                      subtitleText: 'Nhập chữ của bạn',
                      fontSize: safeFontSize,
                      duration: 4.0,
                    },
                    2,
                    playheadSec
                  );
                  setActiveDrawer(null);
                }}
                className="w-full py-3 px-4 rounded-xl bg-[#00CAE0] text-black font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-98 transition-transform cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>{isEn ? 'Add Standard Text' : 'A+ Thêm chữ mặc định'}</span>
              </button>

              {/* TDOCUT AI Quick Launcher */}
              {onOpenAiDirector && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveDrawer(null);
                    onOpenAiDirector();
                  }}
                  aria-label={isEn ? 'Open TDOCUT AI' : 'Mở TDOCUT AI'}
                  className={`w-full p-3 rounded-xl border flex items-center justify-between gap-2 text-left cursor-pointer active:scale-98 transition-transform ${
                    isLight
                      ? 'bg-sky-50 border-sky-200 text-[#0F172A]'
                      : 'bg-[#00CAE0]/10 border-[#00CAE0]/35 text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#00CAE0] text-[#090D12] flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className={`text-xs font-bold truncate ${accentLabelCls}`}>
                        TDOCUT AI
                      </div>
                      <div className="text-[10px] text-[#64748B] truncate">
                        {isEn ? 'Edit timeline directly or generate AI images' : 'Chỉnh sửa video trực tiếp bằng AI & tạo ảnh'}
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-[#00CAE0] text-[#090D12] text-[10px] font-bold shrink-0">
                    {isEn ? 'Open' : 'Mở'}
                  </span>
                </button>
              )}

              {onGenerateAutoCaptions && (
                <div className={`p-3 rounded-xl border space-y-2.5 ${drawerCardSurfaceCls}`}>
                  <div className={`text-xs font-bold ${accentLabelCls}`}>
                    {isEn ? 'Auto Captions (Whisper AI)' : 'Phụ đề tự động (Whisper AI)'}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] min-w-0">
                    <span className="text-[#64748B] shrink-0">
                      {isEn ? 'Video language:' : 'Ngôn ngữ video:'}
                    </span>
                    <select
                      aria-label={isEn ? 'Caption recognition language' : 'Ngôn ngữ nhận diện phụ đề'}
                      value={captionLanguage}
                      onChange={(e) => onChangeCaptionLanguage?.(e.target.value)}
                      className={`min-w-0 max-w-[180px] flex-1 px-2 py-1 border rounded text-[11px] ${drawerInputSurfaceCls}`}
                    >
                      {languageOptions.map((l) => (
                        <option key={`m-cap-${l.code}`} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                  </div>
                  {onToggleBilingualSubtitles && (
                    <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bilingualSubtitles}
                        onChange={(e) => onToggleBilingualSubtitles(e.target.checked)}
                        className="accent-[#00CAE0]"
                      />
                      <span>
                        {isEn ? 'Bilingual captions (2 tracks)' : 'Phụ đề song ngữ (tách 2 Timeline)'}
                      </span>
                    </label>
                  )}
                  {bilingualSubtitles && (
                    <div className="flex items-center justify-between gap-2 text-[11px] pl-4 min-w-0">
                      <span className="text-[#64748B] shrink-0">
                        {isEn ? 'Translate to:' : 'Ngôn ngữ dịch:'}
                      </span>
                      <select
                        aria-label={isEn ? 'Bilingual target language' : 'Ngôn ngữ dịch phụ đề song ngữ'}
                        value={bilingualTargetLang}
                        onChange={(e) => onChangeBilingualTargetLang?.(e.target.value)}
                        className={`min-w-0 max-w-[170px] flex-1 px-2 py-1 border rounded text-[11px] ${drawerInputSurfaceCls}`}
                      >
                        {languageOptions.filter((l) => l.code !== 'auto').map((l) => (
                          <option key={`m-bi-${l.code}`} value={l.code}>{l.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {onToggleRemoveFillerWords && (
                    <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={removeFillerWords}
                        onChange={(e) => onToggleRemoveFillerWords(e.target.checked)}
                        className="accent-[#00CAE0]"
                      />
                      <span>
                        {isEn ? 'Remove filler words (um, uh...)' : 'Lọc từ thừa (ờ, à, ừm...)'}
                      </span>
                    </label>
                  )}
                  {onChangeCaptionEngineMode && (
                    <div className={`p-2 rounded-lg border space-y-1.5 ${
                      isLight ? 'bg-white border-slate-200' : 'bg-[#14141A] border-white/10'
                    }`}>
                      <div className="grid grid-cols-4 gap-1 text-[9.5px]">
                        {(
                          [
                            { id: 'auto', label: isEn ? 'Auto' : 'Tự động' },
                            { id: 'local', label: 'Whisper' },
                            { id: 'cloud', label: 'Cloud' },
                            { id: 'live', label: 'Live API' },
                          ] as const
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => onChangeCaptionEngineMode(mode.id)}
                            className={`py-1 px-1 rounded border font-semibold transition-colors cursor-pointer truncate ${
                              captionEngineMode === mode.id
                                ? `bg-[#00CAE0]/20 border-[#00CAE0] ${accentLabelCls}`
                                : isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-600'
                                : 'bg-[#1B1C24] border-white/10 text-[#9CA3AF]'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                      {onOpenAiDirector && (captionEngineMode === 'cloud' || captionEngineMode === 'live' || captionEngineMode === 'auto') && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDrawer(null);
                            onOpenAiDirector();
                          }}
                          className={`text-[10px] font-semibold hover:underline cursor-pointer ${accentLabelCls}`}
                        >
                          {isEn ? 'API Key & Gemini Model Settings →' : 'Cài đặt API Key / Đổi Model Gemini →'}
                        </button>
                      )}
                    </div>
                  )}
                  <div className={`h-10 rounded-lg border px-2.5 py-1.5 flex flex-col justify-between ${
                    isLight ? 'bg-white border-slate-200' : 'bg-[#14141A] border-white/10'
                  }`}>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      <span className={`truncate ${isGeneratingCaptions ? accentLabelCls : 'text-[#64748B]'}`}>
                        {isGeneratingCaptions
                          ? captionProgressText || (isEn ? 'Transcribing speech...' : 'Đang nhận diện giọng nói...')
                          : isEn ? 'Smart clause split & sync · Ready' : 'Tự động tách câu & khớp nhịp'}
                      </span>
                      <span className={`font-mono tabular-nums shrink-0 ${accentLabelCls}`}>
                        {isGeneratingCaptions ? `${captionProgressPct}%` : '—'}
                      </span>
                    </div>
                    <div className={`w-full h-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                      <div
                        className="h-full bg-[#00CAE0] transition-[width] duration-200"
                        style={{ width: `${isGeneratingCaptions ? Math.max(4, captionProgressPct) : 0}%` }}
                      />
                    </div>
                  </div>
                  {captionErrorText && (
                    <div className="text-[11px] text-rose-500 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2 py-1">
                      {captionErrorText}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isGeneratingCaptions}
                      onClick={onGenerateAutoCaptions}
                      className="flex-1 py-2 px-3 rounded-lg bg-[#00CAE0] disabled:opacity-50 text-[#090D12] font-bold text-xs cursor-pointer tabular-nums"
                    >
                      {isGeneratingCaptions
                        ? isEn ? `Transcribing (${captionProgressPct}%)` : `Đang nhận diện (${captionProgressPct}%)`
                        : isEn ? 'Generate Auto Captions' : 'Tạo phụ đề tự động'}
                    </button>
                    {isGeneratingCaptions && onStopAutoCaptions && (
                      <button
                        type="button"
                        onClick={onStopAutoCaptions}
                        className="py-2 px-3 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs cursor-pointer shrink-0"
                      >
                        {isEn ? 'Stop' : 'Dừng'}
                      </button>
                    )}
                    {onImportSrtFile && !isGeneratingCaptions && (
                      <button
                        type="button"
                        onClick={onImportSrtFile}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${
                          isLight
                            ? 'bg-white border-slate-300 text-[#0F172A] hover:bg-slate-100'
                            : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 text-[#00CAE0]" />
                        <span>.SRT</span>
                      </button>
                    )}
                  </div>
                  {clips.some((c) => Boolean(c.subtitleText?.trim())) && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleBatchSubtitleCleanup('punctuation')}
                        aria-label={isEn ? 'Clean subtitle punctuation for all clips' : 'Chuẩn hóa dấu câu cho tất cả phụ đề'}
                        className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                          isLight
                            ? 'bg-white border-slate-300 text-[#0F172A] hover:bg-slate-100'
                            : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                        }`}
                      >
                        Dọn dấu câu
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBatchSubtitleCleanup('wrap')}
                        aria-label={isEn ? 'Wrap subtitle lines neatly for all clips' : 'Ngắt dòng gọn cho tất cả phụ đề'}
                        className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                          isLight
                            ? 'bg-white border-slate-300 text-[#0F172A] hover:bg-slate-100'
                            : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                        }`}
                      >
                        Ngắt dòng gọn
                      </button>
                    </div>
                  )}
                </div>
              )}

              {onRunBatchTts && (
                <div className={`p-3 rounded-xl border space-y-2 ${drawerCardSurfaceCls}`}>
                  <div className="text-xs font-bold">Chuyển văn bản thành giọng nói (Dubbing)</div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onChangeTtsSourceTrack?.('primary')}
                      className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                        ttsSourceTrack === 'primary'
                          ? `bg-[#00CAE0]/20 border-[#00CAE0] ${accentLabelCls}`
                          : isLight
                          ? 'bg-white border-slate-200 text-slate-600'
                          : 'bg-[#141418] border-white/10 text-[#A1A1AA]'
                      }`}
                    >
                      1. Phụ đề gốc
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeTtsSourceTrack?.('bilingual')}
                      className={`py-1.5 px-2 rounded-lg border font-semibold cursor-pointer ${
                        ttsSourceTrack === 'bilingual'
                          ? `bg-[#00CAE0]/20 border-[#00CAE0] ${accentLabelCls}`
                          : isLight
                          ? 'bg-white border-slate-200 text-slate-600'
                          : 'bg-[#141418] border-white/10 text-[#A1A1AA]'
                      }`}
                    >
                      2. Phụ đề song ngữ
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <select
                      aria-label="Ngôn ngữ đọc TTS"
                      value={ttsLang}
                      onChange={(e) => onChangeTtsLang?.(e.target.value)}
                      className={`min-w-0 w-full px-2 py-1.5 border rounded ${drawerInputSurfaceCls}`}
                    >
                      {languageOptions.filter((l) => l.code !== 'auto').map((l) => (
                        <option key={`m-tts-l-${l.code}`} value={l.code}>{l.label}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Giới tính giọng đọc TTS"
                      value={ttsGender}
                      onChange={(e) => onChangeTtsGender?.(e.target.value as 'all' | 'male' | 'female')}
                      className={`min-w-0 w-full px-2 py-1.5 border rounded ${drawerInputSurfaceCls}`}
                    >
                      <option value="all">Tất cả giới tính</option>
                      <option value="female">Giọng Nữ</option>
                      <option value="male">Giọng Nam</option>
                    </select>
                  </div>
                  <select
                    aria-label="Chọn mẫu giọng đọc TTS"
                    value={ttsPresetId}
                    onChange={(e) => onChangeTtsPresetId?.(e.target.value)}
                    className={`w-full px-2 py-1.5 border rounded text-[11px] ${drawerInputSurfaceCls}`}
                  >
                    {ttsPresets
                      .filter((p) => ttsGender === 'all' || p.gender === ttsGender)
                      .map((p) => (
                        <option key={`m-vp-${p.id}`} value={p.id}>{p.label}</option>
                      ))}
                  </select>
                  {onChangeTtsSyncMode && (
                    <select
                      aria-label="Chế độ khớp thời lượng giọng đọc"
                      value={ttsSyncMode}
                      onChange={(e) => onChangeTtsSyncMode(e.target.value as 'fit' | 'natural')}
                      className={`w-full px-2 py-1.5 border rounded text-[11px] ${drawerInputSurfaceCls}`}
                    >
                      <option value="fit">Khớp theo chữ &amp; Không chồng câu (Tự chỉnh tốc độ)</option>
                      <option value="natural">Tốc độ gốc (1.0x)</option>
                    </select>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={isGeneratingTts}
                      onClick={onRunBatchTts}
                      className={`col-span-2 py-2 px-3 rounded-lg bg-[#00CAE0] text-[#090D12] font-bold text-xs ${
                        isGeneratingTts ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                      }`}
                    >
                      {isGeneratingTts
                        ? ttsProgress.total > 0
                          ? `Đang tạo (${ttsProgress.done}/${ttsProgress.total})...`
                          : 'Đang tạo file âm thanh...'
                        : 'Tạo giọng nói lên Timeline'}
                    </button>
                    <button
                      type="button"
                      disabled={!isGeneratingTts}
                      onClick={() => onStopTts?.()}
                      className={`py-2 px-2 rounded-lg border font-semibold text-xs cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isLight
                          ? 'bg-white text-[#0F172A] border-slate-300 hover:bg-slate-100'
                          : 'bg-[#25262C] text-white border-white/15'
                      }`}
                    >
                      Dừng
                    </button>
                  </div>
                </div>
              )}

              {/* Smart Vietnamese Captions & Word Karaoke 1-Tap Tools */}
              <div className={`p-3 rounded-xl border space-y-2 ${isLight ? 'bg-amber-50/70 border-amber-200' : 'bg-[#1B1A24] border-[#343048]'}`}>
                <div className={`text-[11px] font-bold ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                  🇻🇳 Phụ đề Tiếng Việt &amp; Karaoke 1-Chạm
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { mode: 'vn_phrase_wrap' as const, label: '✂️ Ngắt cụm nghĩa TV' },
                      { mode: 'vn_highlight_keywords' as const, label: '✨ Nhấn *Từ khóa*' },
                      { mode: 'vn_karaoke_pill' as const, label: '🎤 Karaoke Hộp Sáng' },
                      { mode: 'vn_clear_keywords' as const, label: '🧹 Gỡ dấu *' },
                    ]
                  ).map((tool) => (
                    <button
                      key={tool.mode}
                      type="button"
                      onClick={() => {
                        const hasSubtitles = clips.some((c) => Boolean(c.subtitleText?.trim()));
                        const res = computeBatchSubtitleEdits(clips, tool.mode, aspectRatio);
                        if (res.updatedCount === 0) {
                          triggerMobileToast(
                            hasSubtitles
                              ? 'Không có phụ đề nào cần thay đổi với tùy chọn này'
                              : 'Chưa có phụ đề nào trên Timeline để xử lý'
                          );
                          return;
                        }
                        if (onCommitBatchClips) {
                          onCommitBatchClips((prev) => computeBatchSubtitleEdits(prev, tool.mode, aspectRatio).nextClips);
                        } else {
                          for (const u of res.updates) {
                            if (u.patch.subtitleText !== undefined) {
                              onUpdateClipProp('subtitleText', u.patch.subtitleText, u.id);
                            }
                            if (u.patch.karaokeStyle !== undefined) {
                              onUpdateClipProp('karaokeStyle', u.patch.karaokeStyle, u.id);
                            }
                            if (u.patch.karaokeColor !== undefined) {
                              onUpdateClipProp('karaokeColor', u.patch.karaokeColor, u.id);
                            }
                          }
                        }
                        triggerMobileToast(`Đã áp dụng cho ${res.updatedCount} phụ đề!`);
                        setActiveDrawer(null);
                      }}
                      className={`py-2 px-2.5 rounded-lg border text-[11px] font-semibold text-left cursor-pointer ${
                        isLight
                          ? 'bg-white border-amber-300 text-slate-800'
                          : 'bg-white/5 border-white/10 text-[#E4E4E7]'
                      }`}
                    >
                      {tool.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Motion Graphic Templates Grid (13 Studio Presets) */}
              <div className="pt-1">
                <div className="text-xs font-bold text-[#00CAE0] mb-2 uppercase">
                  🎬 Thẻ Đồ Họa Động (Motion Graphics)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {MOTIF_PRESET_CATALOG.map((mg) => (
                    <button
                      key={mg.id}
                      type="button"
                      onClick={() => {
                        onDropResource(
                          {
                            kind: 'motif',
                            name: `Đồ họa: ${mg.labelVi}`,
                            duration: mg.defaultDurationSec,
                            colorHex: mg.defaultAccent,
                            motifConfig: {
                              presetId: mg.id,
                              title: mg.defaultTitle,
                              subtitle: mg.defaultSubtitle,
                              accentColor: mg.defaultAccent,
                              position: mg.defaultPosition,
                              ...(mg.defaultParamValue !== undefined ? { paramValue: mg.defaultParamValue } : {}),
                            },
                          },
                          3,
                          playheadSec
                        );
                        setActiveDrawer(null);
                      }}
                      className={`p-2.5 rounded-xl border text-left active:scale-95 transition-transform cursor-pointer ${
                        isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#1C1E2A] border-[#2F3346]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span
                          style={{ backgroundColor: `${mg.defaultAccent}26`, color: mg.defaultAccent }}
                          className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold"
                        >
                          {mg.badge}
                        </span>
                        <span className="text-[9.5px] font-mono text-[#94A3B8]">{mg.defaultDurationSec}s</span>
                      </div>
                      <div className="text-[11.5px] font-bold leading-snug line-clamp-1">{mg.labelVi}</div>
                      <div className="text-[10px] text-[#94A3B8] truncate font-mono mt-0.5">{mg.defaultTitle}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Templates Grid */}
              <div className="pt-2">
                <div className="text-xs font-bold text-[#94A3B8] mb-2 uppercase">
                  {isEn ? 'Viral Text Templates' : 'Mẫu chữ xu hướng'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { title: '🔥 TikTok Viral Hook', bg: 'linear-gradient(135deg, #FF0055 0%, #7000FF 100%)', text: 'XEM ĐẾN CUỐI NHÉ 🔥', textColor: '#FFFFFF', textBgColor: '#FF0055', textStrokeColor: '#111827' },
                      { title: '⚡ Cyberpunk Neon', bg: 'linear-gradient(135deg, #00CAE0 0%, #0284C7 100%)', text: 'NEON CYBERPUNK 2077', textColor: '#00CAE0', textBgColor: '#090D12', textStrokeColor: '#0284C7' },
                      { title: '🎬 Điện ảnh Cinema', bg: 'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)', text: 'CINEMATIC TRAILER', textColor: '#FDE68A', textBgColor: '#7C2D12', textStrokeColor: '#000000' },
                      { title: '📰 Tin tức Breaking', bg: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)', text: 'BREAKING NEWS 24/7', textColor: '#FFFFFF', textBgColor: '#DC2626', textStrokeColor: '#7F1D1D' },
                    ] as const
                  ).map((tpl) => (
                    <button
                      key={tpl.title}
                      type="button"
                      onClick={() => {
                        const initialFontSize = resolveDefaultTextFontSizeByAspectRatio(aspectRatio);
                        onDropResource(
                          {
                            kind: 'text',
                            name: tpl.title,
                            subtitleText: tpl.text,
                            fontSize: initialFontSize,
                            textColor: tpl.textColor,
                            textBgColor: tpl.textBgColor,
                            textStrokeColor: tpl.textStrokeColor,
                            textBold: true,
                            duration: 4.0,
                          },
                          2,
                          playheadSec
                        );
                        setActiveDrawer(null);
                      }}
                      style={{ background: tpl.bg }}
                      className="p-3 rounded-xl text-white font-bold text-xs text-center shadow-md active:scale-95 transition-transform cursor-pointer"
                    >
                      {tpl.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 4.5: TEXT EDIT DRAWER */}
      {activeDrawer === 'text_edit' && (() => {
        const targetTextClip = textClips.find((c) => c.id === selectedClipId) || textClips[0];

        if (!targetTextClip) return null;

        const currentSubtitle = targetTextClip.subtitleText ?? targetTextClip.name;
        const currentFontSize = targetTextClip.fontSize ?? resolveDefaultTextFontSizeByAspectRatio(aspectRatio);
        const currentFontFamily = targetTextClip.fontFamily || 'Plus Jakarta Sans';
        const currentTextColor = targetTextClip.textColor || '#FFFFFF';
        const currentStrokeColor = targetTextClip.textStrokeColor || 'rgba(0,0,0,0.95)';
        const currentStrokeWidth = targetTextClip.textStrokeWidth ?? 2;
        const currentBgColor = targetTextClip.textBgColor || 'transparent';
        const isBold = Boolean(targetTextClip.textBold);
        const isItalic = Boolean(targetTextClip.textItalic);
        const hasShadow = Boolean(targetTextClip.textShadow);
        const currentCurve = targetTextClip.textCurveDeg || 0;

        return (
          <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
            <div
              className="absolute inset-0 bg-transparent"
              onClick={() => setActiveDrawer(null)}
            />
            <div
              className={`relative z-10 w-full max-h-[76dvh] pb-[env(safe-area-inset-bottom)] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
                isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
              }`}
            >
              <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mt-2 shrink-0" />
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-inherit shrink-0">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Type className="w-4 h-4 text-[#00CAE0]" />
                  <span>{isEn ? 'Edit Text Style & Content' : 'Chỉnh sửa Văn bản & Kiểu chữ'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDrawer(null)}
                  className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs shadow-sm active:scale-95 cursor-pointer"
                >
                  Xong
                </button>
              </div>

              {/* Sub-tabs: Nội dung | Phông chữ | Cỡ & Màu | Viền & Nền | Kiểu dáng */}
              <div className="flex items-center gap-1 px-3 py-2 border-b border-inherit overflow-x-auto no-scrollbar shrink-0">
                {[
                  { id: 'text', label: 'Nội dung' },
                  { id: 'font', label: 'Phông chữ' },
                  { id: 'color', label: 'Cỡ & Màu' },
                  { id: 'stroke', label: 'Viền & Nền' },
                  { id: 'style', label: 'Kiểu dáng' },
                  { id: 'animation', label: isEn ? 'Animation' : 'Hoạt ảnh' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTextEditTab(tab.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      textEditTab === tab.id
                        ? 'bg-[#00CAE0] text-[#090D12] shadow-sm'
                        : isLight
                        ? 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        : 'bg-white/5 text-[#94A3B8] hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab Contents */}
              <div className="flex-1 overflow-y-auto touch-pan-y p-4 space-y-4">
                {textEditTab === 'animation' && (
                  <AnimationPicker
                    clip={targetTextClip}
                    supportsText={Boolean(targetTextClip.subtitleText)}
                    isLight={isLight}
                    isEn={isEn}
                    onPatch={(patch, commitKey) =>
                      onBatchUpdateClipProps?.(patch, targetTextClip.id, commitKey || `text-animation:${targetTextClip.id}`)
                    }
                    onApplyToAllText={
                      onCommitBatchClips &&
                      ((patch) => {
                        onCommitBatchClips((prev) =>
                          prev.map((c) => (c.subtitleText && !c.locked ? { ...c, ...patch } : c))
                        );
                        triggerMobileToast(isEn ? 'Applied to all captions' : 'Đã áp dụng cho mọi phụ đề');
                      })
                    }
                  />
                )}
                {/* 1. Tab Text Content */}
                {textEditTab === 'text' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#94A3B8] block">Nội dung văn bản</label>
                      {onSpeakSubtitleTts && (
                        <button
                          type="button"
                          onClick={() =>
                            onSpeakSubtitleTts(currentSubtitle || targetTextClip.name, targetTextClip.id)
                          }
                          disabled={!currentSubtitle.trim()}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border disabled:opacity-40 text-[10.5px] font-bold cursor-pointer active:scale-95 transition-transform ${
                            speakingNoteClipId === targetTextClip.id
                              ? 'bg-rose-500/20 border-rose-500/50 text-rose-500'
                              : `bg-[#00CAE0]/20 border-[#00CAE0]/50 ${accentLabelCls}`
                          }`}
                        >
                          {loadingNoteClipId === targetTextClip.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                          <span>
                            {loadingNoteClipId === targetTextClip.id
                              ? 'Đang tạo...'
                              : speakingNoteClipId === targetTextClip.id
                              ? 'Dừng TTS'
                              : 'Đọc thử TTS'}
                          </span>
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={currentSubtitle}
                      onChange={(e) => onUpdateClipProp('subtitleText', e.target.value, targetTextClip.id)}
                      onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest' })}
                      placeholder="Nhập chữ của bạn tại đây (bọc *từ* để tô nổi bật)..."
                      className={`w-full p-3 rounded-xl border text-sm font-semibold focus:outline-none focus:border-[#00CAE0] transition-colors resize-none ${
                        isLight ? 'bg-gray-50 border-gray-300 text-black' : 'bg-[#1C1E2A] border-[#2E3140] text-white'
                      }`}
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const wrapped = segmentVietnamesePhraseLines(currentSubtitle, {
                            maxVisualUnitsPerLine: resolveSubtitleWrapMaxChars(aspectRatio) + 4,
                            maxLines: 2,
                          });
                          onUpdateClipProp('subtitleText', wrapped, targetTextClip.id);
                          triggerHapticFeedback(10);
                        }}
                        className="py-1.5 px-2 rounded-lg bg-[#00CAE0]/15 border border-[#00CAE0]/50 text-[#00CAE0] text-[10.5px] font-bold cursor-pointer"
                      >
                        ✂️ Ngắt cụm TV
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = hasInlineKeywordMarkup(currentSubtitle)
                            ? stripInlineKeywordMarkers(currentSubtitle)
                            : autoHighlightVietnameseKeywords(currentSubtitle, { maxHighlightsPerCue: 2 });
                          onUpdateClipProp('subtitleText', next, targetTextClip.id);
                          triggerHapticFeedback(10);
                        }}
                        className="py-1.5 px-2 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-400 text-[10.5px] font-bold cursor-pointer"
                      >
                        {hasInlineKeywordMarkup(currentSubtitle) ? '🧹 Gỡ *từ*' : '✨ Nhấn *từ*'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const isPill = targetTextClip.karaokeStyle === 'capcut_pill';
                          onUpdateClipProp('karaokeStyle', isPill ? 'none' : 'capcut_pill', targetTextClip.id);
                          triggerHapticFeedback(10);
                        }}
                        className={`py-1.5 px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                          targetTextClip.karaokeStyle === 'capcut_pill'
                            ? isLight
                              ? 'bg-pink-100 border-pink-400 text-pink-800'
                              : 'bg-pink-500/25 border-pink-400 text-pink-300'
                            : isLight
                            ? 'bg-pink-50 border-pink-300 text-pink-700'
                            : 'bg-pink-500/10 border-pink-400/40 text-pink-400'
                        }`}
                      >
                        🎤 Karaoke Pill
                      </button>
                    </div>
                    <div className="text-xs font-bold text-[#94A3B8] pt-1">Mẫu chữ nhanh (Màu &amp; Viền sẵn Aa)</div>
                    <div className="grid grid-cols-4 gap-1.5 pb-1">
                      {TEXT_QUICK_STYLE_PRESETS.map((st) => {
                        const hasOutline = st.textStrokeWidth > 0 && st.textStrokeColor !== 'transparent';
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              const patch = {
                                textColor: st.textColor,
                                textStrokeColor: st.textStrokeColor,
                                textStrokeWidth: st.textStrokeWidth,
                                textShadow: st.textShadow,
                                textShadowColor: st.textShadowColor,
                                textBgColor: st.textBgColor,
                                textBgOpacity: st.textBgOpacity,
                                textBold: st.textBold,
                              };
                              if (onBatchUpdateClipProps) {
                                onBatchUpdateClipProps(patch, targetTextClip.id, `text-preset:${targetTextClip.id}`);
                              } else {
                                (Object.entries(patch) as Array<[keyof TimelineClip, TimelineClip[keyof TimelineClip]]>).forEach(
                                  ([k, v]) => onUpdateClipProp(k, v, targetTextClip.id)
                                );
                              }
                              triggerHapticFeedback(15);
                            }}
                            title={st.labelVi}
                            className="py-1.5 px-1 rounded-xl border border-white/15 bg-[#0F1218] flex items-center justify-center active:scale-95 cursor-pointer"
                          >
                            <span
                              style={{
                                color: st.textColor,
                                backgroundColor: st.textBgColor || 'transparent',
                                fontWeight: st.textBold === false ? 500 : 800,
                                WebkitTextStroke: hasOutline
                                  ? `${Math.max(1, Math.min(2, st.textStrokeWidth * 0.45))}px ${st.textStrokeColor}`
                                  : undefined,
                                paintOrder: 'stroke fill',
                                textShadow: st.textShadow ? `0 1px 4px ${st.textShadowColor}` : undefined,
                              }}
                              className="text-sm leading-none px-1.5 py-0.5 rounded"
                            >
                              Aa
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="text-xs font-bold text-[#94A3B8] pt-1">Gợi ý nhanh</div>
                    <div className="flex flex-wrap gap-1.5">
                      {['Tiêu đề video', 'Đăng ký kênh nhé', 'Like & Share', 'Cảm ơn các bạn!', 'Xem đến cuối nhé 🔥'].map((phrase) => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => onUpdateClipProp('subtitleText', phrase, targetTextClip.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs border active:scale-95 cursor-pointer ${
                            isLight
                              ? 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-[#0369A1]'
                              : 'bg-white/5 hover:bg-white/10 border-white/10 text-[#00CAE0]'
                          }`}
                        >
                          {phrase}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. Tab Font Family */}
                {textEditTab === 'font' && (
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#94A3B8] block">Chọn phông chữ</label>
                    <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto touch-pan-y pr-1">
                      {[
                        { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans' },
                        { id: 'Be Vietnam Pro', label: 'Be Vietnam Pro' },
                        { id: 'Montserrat', label: 'Montserrat' },
                        { id: 'Roboto', label: 'Roboto' },
                        { id: 'Open Sans', label: 'Open Sans' },
                        { id: 'Inter', label: 'Inter' },
                        { id: 'Poppins', label: 'Poppins' },
                        { id: 'Lato', label: 'Lato' },
                        { id: 'Nunito', label: 'Nunito' },
                        { id: 'Raleway', label: 'Raleway' },
                        { id: 'Ubuntu', label: 'Ubuntu' },
                        { id: 'Rubik', label: 'Rubik' },
                        { id: 'Work Sans', label: 'Work Sans' },
                        { id: 'DM Sans', label: 'DM Sans' },
                        { id: 'Manrope', label: 'Manrope' },
                        { id: 'Outfit', label: 'Outfit' },
                        { id: 'Space Grotesk', label: 'Space Grotesk' },
                        { id: 'Sora', label: 'Sora' },
                        { id: 'Lexend', label: 'Lexend' },
                        { id: 'Quicksand', label: 'Quicksand' },
                        { id: 'Mulish', label: 'Mulish' },
                        { id: 'Barlow', label: 'Barlow' },
                        { id: 'Cabin', label: 'Cabin' },
                        { id: 'Karla', label: 'Karla' },
                        { id: 'Jost', label: 'Jost' },
                        { id: 'Figtree', label: 'Figtree' },
                        { id: 'Urbanist', label: 'Urbanist' },
                        { id: 'Oswald', label: 'Oswald' },
                        { id: 'Bebas Neue', label: 'Bebas Neue' },
                        { id: 'Anton', label: 'Anton' },
                        { id: 'Teko', label: 'Teko' },
                        { id: 'Barlow Condensed', label: 'Barlow Condensed' },
                        { id: 'Roboto Condensed', label: 'Roboto Condensed' },
                        { id: 'Fjalla One', label: 'Fjalla One' },
                        { id: 'Righteous', label: 'Righteous' },
                        { id: 'Black Ops One', label: 'Black Ops One' },
                        { id: 'Bangers', label: 'Bangers' },
                        { id: 'Russo One', label: 'Russo One' },
                        { id: 'Chakra Petch', label: 'Chakra Petch' },
                        { id: 'Orbitron', label: 'Orbitron' },
                        { id: 'Audiowide', label: 'Audiowide' },
                        { id: 'Press Start 2P', label: 'Press Start 2P' },
                        { id: 'Silkscreen', label: 'Silkscreen' },
                        { id: 'Playfair Display', label: 'Playfair Display' },
                        { id: 'Merriweather', label: 'Merriweather' },
                        { id: 'Lora', label: 'Lora' },
                        { id: 'PT Serif', label: 'PT Serif' },
                        { id: 'Libre Baskerville', label: 'Libre Baskerville' },
                        { id: 'Crimson Text', label: 'Crimson Text' },
                        { id: 'EB Garamond', label: 'EB Garamond' },
                        { id: 'Cormorant Garamond', label: 'Cormorant Garamond' },
                        { id: 'Bodoni Moda', label: 'Bodoni Moda' },
                        { id: 'Cinzel', label: 'Cinzel' },
                        { id: 'Abril Fatface', label: 'Abril Fatface' },
                        { id: 'DM Serif Display', label: 'DM Serif Display' },
                        { id: 'Bitter', label: 'Bitter' },
                        { id: 'Arvo', label: 'Arvo' },
                        { id: 'Rokkitt', label: 'Rokkitt' },
                        { id: 'Caveat', label: 'Caveat' },
                        { id: 'Dancing Script', label: 'Dancing Script' },
                        { id: 'Pacifico', label: 'Pacifico' },
                        { id: 'Satisfy', label: 'Satisfy' },
                        { id: 'Great Vibes', label: 'Great Vibes' },
                        { id: 'Sacramento', label: 'Sacramento' },
                        { id: 'Allura', label: 'Allura' },
                        { id: 'Alex Brush', label: 'Alex Brush' },
                        { id: 'Kalam', label: 'Kalam' },
                        { id: 'Patrick Hand', label: 'Patrick Hand' },
                        { id: 'Indie Flower', label: 'Indie Flower' },
                        { id: 'Shadows Into Light', label: 'Shadows Into Light' },
                        { id: 'Amatic SC', label: 'Amatic SC' },
                        { id: 'Permanent Marker', label: 'Permanent Marker' },
                        { id: 'Rock Salt', label: 'Rock Salt' },
                        { id: 'Architects Daughter', label: 'Architects Daughter' },
                        { id: 'Gloria Hallelujah', label: 'Gloria Hallelujah' },
                        { id: 'Homemade Apple', label: 'Homemade Apple' },
                        { id: 'Yellowtail', label: 'Yellowtail' },
                        { id: 'Lobster', label: 'Lobster' },
                        { id: 'Lobster Two', label: 'Lobster Two' },
                        { id: 'Courgette', label: 'Courgette' },
                        { id: 'Kaushan Script', label: 'Kaushan Script' },
                        { id: 'Cookie', label: 'Cookie' },
                        { id: 'Marck Script', label: 'Marck Script' },
                        { id: 'Bad Script', label: 'Bad Script' },
                        { id: 'Handlee', label: 'Handlee' },
                        { id: 'Nothing You Could Do', label: 'Nothing You Could Do' },
                        { id: 'Covered By Your Grace', label: 'Covered By Your Grace' },
                        { id: 'JetBrains Mono', label: 'JetBrains Mono' },
                        { id: 'Fira Code', label: 'Fira Code' },
                        { id: 'Source Code Pro', label: 'Source Code Pro' },
                        { id: 'Roboto Mono', label: 'Roboto Mono' },
                        { id: 'Space Mono', label: 'Space Mono' },
                        { id: 'IBM Plex Mono', label: 'IBM Plex Mono' },
                        { id: 'Inconsolata', label: 'Inconsolata' },
                        { id: 'Courier Prime', label: 'Courier Prime' },
                        { id: 'Comfortaa', label: 'Comfortaa' },
                        { id: 'Fredoka', label: 'Fredoka' },
                        { id: 'Baloo 2', label: 'Baloo 2' },
                        { id: 'Signika', label: 'Signika' },
                        { id: 'Varela Round', label: 'Varela Round' },
                        { id: 'Josefin Sans', label: 'Josefin Sans' },
                        { id: 'Archivo Black', label: 'Archivo Black' },
                        { id: 'Syne', label: 'Syne' },
                        { id: 'Unbounded', label: 'Unbounded' },
                        { id: 'Bricolage Grotesque', label: 'Bricolage Grotesque' },
                        { id: 'Impact', label: 'Impact' },
                        { id: 'Georgia', label: 'Georgia' },
                        { id: 'Times New Roman', label: 'Times New Roman' },
                        { id: 'Arial Black', label: 'Arial Black' },
                        { id: 'Verdana', label: 'Verdana' }
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            if (typeof document !== 'undefined' && !['Impact', 'Georgia', 'Times New Roman', 'Arial Black', 'Verdana'].includes(f.id)) {
                              const lid = 'gf-' + f.id.replace(/\s+/g, '-').toLowerCase();
                              if (!document.getElementById(lid)) {
                                const link = document.createElement('link');
                                link.id = lid;
                                link.rel = 'stylesheet';
                                link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f.id)}:wght@400;700;800&display=swap`;
                                document.head.appendChild(link);
                              }
                            }
                            onUpdateClipProp('fontFamily', f.id, targetTextClip.id);
                          }}
                          style={{ fontFamily: f.id }}
                          className={`p-3 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer ${
                            currentFontFamily === f.id
                              ? 'border-[#00CAE0] bg-[#00CAE0]/20 text-[#00CAE0]'
                              : isLight
                              ? 'border-gray-200 bg-gray-50 text-gray-800'
                              : 'border-white/10 bg-[#1E202B] text-white hover:bg-white/5'
                          }`}
                        >
                          <div className="text-sm font-black mb-0.5">Aa Bb Cc</div>
                          <div className="text-[10px] opacity-75">{f.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3. Tab Font Size, Opacity & Text Color */}
                {textEditTab === 'color' && (
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-xs font-bold mb-2">
                        <span className="text-[#94A3B8]">Kích thước phông chữ</span>
                        <span className="font-mono text-[#00CAE0]">{currentFontSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={14}
                        max={120}
                        step={1}
                        value={currentFontSize}
                        onChange={(e) => onUpdateClipProp('fontSize', Number(e.target.value), targetTextClip.id)}
                        className="w-full accent-[#00CAE0] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold mb-2">
                        <span className="text-[#94A3B8]">Độ mờ chữ (Opacity)</span>
                        <span className="font-mono text-[#00CAE0]">{targetTextClip.opacity ?? 100}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={100}
                        step={5}
                        value={targetTextClip.opacity ?? 100}
                        onChange={(e) => onUpdateClipProp('opacity', Number(e.target.value), targetTextClip.id)}
                        className="w-full accent-[#00CAE0] cursor-pointer"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#94A3B8] block mb-2">Màu sắc chữ</label>
                      <div className="grid grid-cols-6 gap-2">
                        {[
                          '#FFFFFF', '#000000', '#00CAE0', '#FACC15',
                          '#F43F5E', '#38BDF8', '#A855F7', '#4ADE80',
                          '#FB923C', '#E2E8F0', '#EC4899', '#10B981',
                        ].map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Chọn màu chữ ${hex}`}
                            onClick={() => onUpdateClipProp('textColor', hex, targetTextClip.id)}
                            style={{ backgroundColor: hex }}
                            className={`w-full aspect-square rounded-xl border-2 transition-transform active:scale-90 cursor-pointer shadow-xs ${
                              currentTextColor.toLowerCase() === hex.toLowerCase()
                                ? 'border-[#00CAE0] scale-110 ring-2 ring-[#00CAE0]/60'
                                : isLight
                                ? 'border-slate-300'
                                : 'border-white/20'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. Tab Stroke & Background */}
                {textEditTab === 'stroke' && (
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-[#94A3B8] block mb-2">Màu viền chữ</label>
                      <div className="flex items-center gap-2 flex-wrap">
                        {[
                          { color: 'transparent', label: 'Không viền' },
                          { color: 'rgba(0,0,0,0.95)', label: 'Đen' },
                          { color: '#FFFFFF', label: 'Trắng' },
                          { color: '#EF4444', label: 'Đỏ' },
                          { color: '#10B981', label: 'Xanh' },
                          { color: '#3B82F6', label: 'Lam' },
                          { color: '#F59E0B', label: 'Vàng' },
                        ].map((sw) => (
                          <button
                            key={sw.color}
                            type="button"
                            onClick={() => onUpdateClipProp('textStrokeColor', sw.color, targetTextClip.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              currentStrokeColor === sw.color
                                ? `border-[#00CAE0] bg-[#00CAE0]/20 ${accentLabelCls}`
                                : isLight
                                ? 'border-slate-200 bg-slate-100 text-[#0F172A]'
                                : 'border-white/10 bg-white/5'
                            }`}
                          >
                            {sw.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold mb-2">
                        <span className="text-[#94A3B8]">Độ dày viền chữ</span>
                        <span className="font-mono text-[#00CAE0]">{currentStrokeWidth}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={currentStrokeWidth}
                        onChange={(e) => onUpdateClipProp('textStrokeWidth', Number(e.target.value), targetTextClip.id)}
                        className="w-full accent-[#00CAE0] cursor-pointer"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#94A3B8] block mb-2">Màu nền khung chữ</label>
                      <div className="flex items-center gap-2 flex-wrap">
                        {[
                          { bg: 'transparent', label: 'Không nền' },
                          { bg: 'rgba(0,0,0,0.85)', label: 'Nền đen mờ' },
                          { bg: 'rgba(255,255,255,0.9)', label: 'Nền trắng' },
                          { bg: 'rgba(220,38,38,0.9)', label: 'Nền đỏ' },
                          { bg: 'rgba(245,158,11,0.9)', label: 'Nền vàng' },
                          { bg: 'rgba(2,132,199,0.9)', label: 'Nền lam' },
                        ].map((bgItem) => (
                          <button
                            key={bgItem.bg}
                            type="button"
                            onClick={() => onUpdateClipProp('textBgColor', bgItem.bg, targetTextClip.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              currentBgColor === bgItem.bg
                                ? `border-[#00CAE0] bg-[#00CAE0]/20 ${accentLabelCls}`
                                : isLight
                                ? 'border-slate-200 bg-slate-100 text-[#0F172A]'
                                : 'border-white/10 bg-white/5'
                            }`}
                          >
                            {bgItem.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 5. Tab Styles */}
                {textEditTab === 'style' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateClipProp('textBold', !isBold, targetTextClip.id)}
                        className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1 font-bold text-xs cursor-pointer ${
                          isBold
                            ? `border-[#00CAE0] bg-[#00CAE0]/20 ${accentLabelCls}`
                            : isLight
                            ? 'border-slate-200 bg-slate-100 text-[#0F172A]'
                            : 'border-white/10 bg-white/5'
                        }`}
                      >
                        <Bold className="w-5 h-5 stroke-[3]" />
                        <span>In đậm</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onUpdateClipProp('textItalic', !isItalic, targetTextClip.id)}
                        className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1 font-bold text-xs cursor-pointer ${
                          isItalic
                            ? `border-[#00CAE0] bg-[#00CAE0]/20 ${accentLabelCls}`
                            : isLight
                            ? 'border-slate-200 bg-slate-100 text-[#0F172A]'
                            : 'border-white/10 bg-white/5'
                        }`}
                      >
                        <Italic className="w-5 h-5 stroke-[2.5]" />
                        <span>In nghiêng</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onUpdateClipProp('textShadow', !hasShadow, targetTextClip.id)}
                        className={`p-3 rounded-xl border flex flex-col items-center justify-center gap-1 font-bold text-xs cursor-pointer ${
                          hasShadow
                            ? `border-[#00CAE0] bg-[#00CAE0]/20 ${accentLabelCls}`
                            : isLight
                            ? 'border-slate-200 bg-slate-100 text-[#0F172A]'
                            : 'border-white/10 bg-white/5'
                        }`}
                      >
                        <Sparkles className="w-5 h-5" />
                        <span>Đổ bóng</span>
                      </button>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold mb-2">
                        <span className="text-[#94A3B8]">Độ cong chữ (Text Curve)</span>
                        <span className="font-mono text-[#00CAE0]">{currentCurve}°</span>
                      </div>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        step={5}
                        value={currentCurve}
                        onChange={(e) => onUpdateClipProp('textCurveDeg', Number(e.target.value), targetTextClip.id)}
                        className="w-full accent-[#00CAE0] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold mb-2">
                        <span className="text-[#94A3B8]">{isEn ? 'Letter Spacing' : 'Giãn chữ (Letter Spacing)'}</span>
                        <span className="font-mono text-[#00CAE0]">{targetTextClip.letterSpacing ?? 0}px</span>
                      </div>
                      <input
                        type="range"
                        min={-2}
                        max={24}
                        step={0.5}
                        value={targetTextClip.letterSpacing ?? 0}
                        onChange={(e) => onUpdateClipProp('letterSpacing', Number(e.target.value), targetTextClip.id)}
                        className="w-full accent-[#00CAE0] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs font-bold mb-2">
                        <span className="text-[#94A3B8]">{isEn ? 'Line Height' : 'Giãn dòng (Line Height)'}</span>
                        <span className="font-mono text-[#00CAE0]">{(targetTextClip.lineHeight ?? 1.25).toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={0.9}
                        max={2.4}
                        step={0.05}
                        value={targetTextClip.lineHeight ?? 1.25}
                        onChange={(e) => onUpdateClipProp('lineHeight', Number(e.target.value), targetTextClip.id)}
                        className="w-full accent-[#00CAE0] cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* DRAWER 5: ASPECT RATIO DRAWER */}
      {activeDrawer === 'ratio' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[66dvh] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mb-2 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <span className="font-bold text-sm">
                {isEn ? 'Select Aspect Ratio' : 'Chọn Tỷ lệ khung hình'}
              </span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label={isEn ? 'Close aspect ratio drawer' : 'Đóng chọn tỷ lệ khung hình'}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 pt-3 flex-1 min-h-0 overflow-y-auto touch-pan-y">
              {(
                [
                  { id: 'original', label: isEn ? 'Orig' : 'Gốc', sub: isEn ? 'Auto' : 'Tự động' },
                  { id: '9:16', label: '9:16', sub: 'TikTok/Reels' },
                  { id: '16:9', label: '16:9', sub: 'YouTube' },
                  { id: '1:1', label: '1:1', sub: 'Instagram' },
                  { id: '4:3', label: '4:3', sub: isEn ? 'Classic' : 'Cổ điển' },
                  { id: '3:4', label: '3:4', sub: isEn ? 'Portrait' : 'Chân dung' },
                  { id: '21:9', label: '21:9', sub: isEn ? 'Cinema' : 'Điện ảnh' },
                  { id: '2.35:1', label: '2.35:1', sub: 'Scope' },
                  { id: '1.85:1', label: '1.85:1', sub: isEn ? 'Theatrical' : 'Phim rạp' },
                  { id: '2:1', label: '2:1', sub: 'Netflix' },
                  { id: '5.8"', label: '5.8"', sub: isEn ? 'Full Screen' : 'Tràn viền' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onSetAspectRatio(r.id);
                    setActiveDrawer(null);
                  }}
                  className={`p-2.5 rounded-xl border flex flex-col items-center justify-center cursor-pointer active:scale-95 transition-transform ${
                    aspectRatio === r.id
                      ? 'border-[#00CAE0] bg-[#00CAE0]/15 text-[#00CAE0] font-bold'
                      : isLight
                      ? 'bg-gray-100 border-gray-200 text-[#0F172A]'
                      : 'bg-white/5 border-white/10 text-white'
                  }`}
                >
                  <span className="font-mono text-xs">{r.label}</span>
                  <span className="text-[9px] text-[#94A3B8]">{r.sub}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 6: SPEED ADJUSTMENT DRAWER */}
      {activeDrawer === 'speed' && currentClip && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[56dvh] overflow-y-auto touch-pan-y px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mb-2 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-inherit">
              <span className="font-bold text-sm">
                {isEn ? 'Clip Speed' : 'Chỉnh Tốc độ Clip'}
              </span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label={isEn ? 'Close speed drawer' : 'Đóng chỉnh tốc độ'}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="py-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#94A3B8]">Tốc độ hiện tại (0.25x – 4.0x):</span>
                <span className="font-mono text-sm font-bold text-[#00CAE0]">
                  {(currentClip.speed || 1.0).toFixed(2)}x
                </span>
              </div>
              {(() => {
                const applyMobileSpeed = (rawSpeed: number) => {
                  const clampedSpeed = Number(Math.max(0.25, Math.min(4.0, rawSpeed)).toFixed(2));
                  const oldSpeed = currentClip.speed && currentClip.speed > 0 ? currentClip.speed : 1.0;
                  let nextDur = Number(
                    Math.max(0.4, currentClip.duration * (oldSpeed / clampedSpeed)).toFixed(2)
                  );
                  if (currentClip.sourceDuration && currentClip.sourceDuration > 0) {
                    const maxDur = Math.max(
                      0.4,
                      (currentClip.sourceDuration - (currentClip.sourceIn || 0)) / clampedSpeed
                    );
                    nextDur = Number(Math.min(maxDur, nextDur).toFixed(2));
                  }
                  if (onBatchUpdateClipProps) {
                    onBatchUpdateClipProps(
                      {
                        speed: clampedSpeed,
                        duration: nextDur,
                        speedCurvePreset: 'none',
                        speedCurve: 'none',
                        speedCurveRange: undefined,
                        speedRampPoints: undefined,
                        speedCurveReversed: false,
                      },
                      currentClip.id,
                      `clip:${currentClip.id}:speed`
                    );
                  } else {
                    onUpdateClipProp('speed', clampedSpeed, currentClip.id);
                    onUpdateClipProp('duration', nextDur, currentClip.id);
                    onUpdateClipProp('speedCurvePreset', 'none', currentClip.id);
                    onUpdateClipProp('speedCurve', 'none', currentClip.id);
                    onUpdateClipProp('speedCurveRange', undefined, currentClip.id);
                    onUpdateClipProp('speedRampPoints', undefined, currentClip.id);
                    onUpdateClipProp('speedCurveReversed', false, currentClip.id);
                  }
                };
                return (
                  <>
                    <input
                      type="range"
                      min={0.25}
                      max={4.0}
                      step={0.05}
                      value={Math.max(0.25, Math.min(4.0, currentClip.speed || 1.0))}
                      onChange={(e) => applyMobileSpeed(Number(e.target.value))}
                      className="w-full accent-[#00CAE0] h-2 cursor-pointer"
                    />
                    <div className="grid grid-cols-6 gap-1.5 pt-1">
                      {[0.25, 0.5, 1.0, 1.5, 2.0, 4.0].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => applyMobileSpeed(s)}
                          className={`py-1.5 rounded-lg text-xs font-mono font-semibold border cursor-pointer ${
                            Math.abs((currentClip.speed || 1.0) - s) < 0.03
                              ? 'bg-[#00CAE0] text-black border-[#00CAE0]'
                              : isLight
                              ? 'bg-gray-100 text-[#0F172A]'
                              : 'bg-white/10 text-white'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>

                    <div className={`pt-2 border-t space-y-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#94A3B8] block">
                          Đường cong Tốc độ (Velocity Ramp)
                        </span>
                        {(currentClip.speedCurvePreset || currentClip.speedCurve || 'none') !== 'none' && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextRev = !currentClip.speedCurveReversed;
                              const activePreset = (currentClip.speedCurvePreset || currentClip.speedCurve || 'none') as SpeedCurvePreset;
                              const nextDur = computeSpeedCurveClipDuration(currentClip, activePreset, {
                                customPoints: currentClip.speedRampPoints,
                                reversed: nextRev,
                              });
                              if (onBatchUpdateClipProps) {
                                onBatchUpdateClipProps(
                                  { speedCurveReversed: nextRev, duration: nextDur },
                                  currentClip.id,
                                  `clip:${currentClip.id}:speed-curve-reverse`
                                );
                              } else {
                                onUpdateClipProp('speedCurveReversed', nextRev, currentClip.id);
                                onUpdateClipProp('duration', nextDur, currentClip.id);
                              }
                              triggerHapticFeedback(10);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                              currentClip.speedCurveReversed
                                ? isLight
                                  ? 'bg-[#ECFEFF] border-[#00CAE0] text-[#0E7490]'
                                  : 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : isLight
                                ? 'border-slate-300 text-slate-600'
                                : 'border-white/15 text-[#94A3B8]'
                            }`}
                          >
                            ⇄ {isEn ? 'Reverse Curve' : 'Đảo chiều'}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'none', label: 'Mặc định' },
                            { id: 'montage', label: 'Montage' },
                            { id: 'hero', label: 'Hero' },
                            { id: 'bullet', label: 'Bullet' },
                            { id: 'jump_cut', label: 'Jump Cut' },
                            { id: 'flash_in', label: 'Flash In' },
                            { id: 'flash_out', label: 'Flash Out' },
                          ] as Array<{ id: SpeedCurvePreset; label: string }>
                        ).map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              const nextRampDur = computeSpeedCurveClipDuration(currentClip, preset.id);
                              if (onBatchUpdateClipProps) {
                                onBatchUpdateClipProps(
                                  {
                                    speedCurvePreset: preset.id,
                                    speedCurve: preset.id,
                                    speedCurveRange: undefined,
                                    duration: nextRampDur,
                                  },
                                  currentClip.id,
                                  `clip:${currentClip.id}:speed-ramp`
                                );
                              } else {
                                onUpdateClipProp('speedCurvePreset', preset.id, currentClip.id);
                                onUpdateClipProp('speedCurve', preset.id, currentClip.id);
                                onUpdateClipProp('duration', nextRampDur, currentClip.id);
                              }
                              triggerHapticFeedback(10);
                            }}
                            className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                              (currentClip.speedCurvePreset || currentClip.speedCurve || 'none') === preset.id
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-700'
                                : 'bg-white/5 border-white/10 text-[#CBD5E1]'
                            }`}
                          >
                            📈 {preset.label}
                          </button>
                        ))}
                      </div>
                      {(currentClip.speedCurvePreset || currentClip.speedCurve || 'none') !== 'none' && (() => {
                        const curveInput = resolveClipSpeedRampInput(currentClip);
                        const sampleCount = 32;
                        const pts: string[] = [];
                        for (let i = 0; i <= sampleCount; i++) {
                          const u = i / sampleCount;
                          const s = evaluateSpeedMultiplierAtProgress(curveInput, u);
                          const x = (u * 220).toFixed(1);
                          const y = (46 - Math.min(42, Math.max(4, (s / 3.6) * 40))).toFixed(1);
                          pts.push(`${x},${y}`);
                        }
                        return (
                          <div className={`p-2 rounded-xl border space-y-1.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/10'}`}>
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-[#94A3B8] truncate pr-2">
                                {(SPEED_RAMP_PRESETS[(currentClip.speedCurvePreset || currentClip.speedCurve || 'none') as keyof typeof SPEED_RAMP_PRESETS]?.description) || ''}
                              </span>
                              <span className="font-mono font-bold text-[#00CAE0] shrink-0">
                                → {currentClip.duration.toFixed(2)}s
                              </span>
                            </div>
                            <svg viewBox="0 0 220 50" className="w-full h-11 overflow-visible">
                              <line x1="0" y1="35" x2="220" y2="35" stroke="#64748B" strokeOpacity="0.35" strokeDasharray="3 3" />
                              <polyline
                                fill="none"
                                stroke="#00CAE0"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={pts.join(' ')}
                              />
                            </svg>
                          </div>
                        );
                      })()}
                    </div>

                    {(() => {
                      const slipBounds = getClipSlipWindowBounds(currentClip);
                      if (!slipBounds.canSlip) return null;
                      return (
                        <div className={`pt-2.5 border-t space-y-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#00CAE0]">
                              {isEn ? '⇄ Slip Source Window' : '⇄ Trượt nguồn (Slip Edit)'}
                            </span>
                            <span className="font-mono text-[11px] text-[#94A3B8]">
                              {slipBounds.sourceIn.toFixed(2)}s → {slipBounds.sourceOut.toFixed(2)}s / {slipBounds.sourceDuration.toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="Mobile Slip Edit Source Window"
                            min={0}
                            max={slipBounds.maxSourceIn}
                            step={0.05}
                            value={Math.min(slipBounds.maxSourceIn, slipBounds.sourceIn)}
                            onChange={(e) => {
                              const desiredIn = Number(e.target.value);
                              const slipped = slipClipSourceWindow(
                                currentClip,
                                desiredIn - (currentClip.sourceIn || 0)
                              );
                              onUpdateClipProp('sourceIn', slipped.sourceIn, currentClip.id);
                            }}
                            className="w-full accent-[#00CAE0] h-2 cursor-pointer"
                          />
                        </div>
                      );
                    })()}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: PIP OPACITY & CORNER RADIUS */}
      {activeDrawer === 'pip_style' && currentClip && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => setActiveDrawer(null)}
          />
          <div
            className={`relative z-10 w-full max-h-[72dvh] overflow-y-auto touch-pan-y px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col gap-3 animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto shrink-0" />
            <div className="flex items-center justify-between pb-2 border-b border-inherit">
              <span className="font-bold text-sm">Độ mờ &amp; Bo góc PIP / Video</span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label={isEn ? 'Close PIP style drawer' : 'Đóng chỉnh độ mờ và bo góc'}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94A3B8]">Độ hiển thị (Opacity)</span>
                  <span className="font-mono font-bold text-[#00CAE0]">{currentClip.opacity ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={currentClip.opacity ?? 100}
                  onChange={(e) => onUpdateClipProp('opacity', Number(e.target.value), currentClip.id)}
                  className="w-full accent-[#00CAE0] h-1.5"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94A3B8]">Bo góc (Corner Radius)</span>
                  <span className="font-mono font-bold text-[#00CAE0]">{currentClip.cornerRadius ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={2}
                  value={currentClip.cornerRadius ?? 0}
                  onChange={(e) => onUpdateClipProp('cornerRadius', Number(e.target.value), currentClip.id)}
                  className="w-full accent-[#00CAE0] h-1.5"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94A3B8]">Viền khung PIP (Border Width)</span>
                  <span className="font-mono font-bold text-[#00CAE0]">{currentClip.borderWidth ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={1}
                  value={currentClip.borderWidth ?? 0}
                  onChange={(e) => onUpdateClipProp('borderWidth', Number(e.target.value), currentClip.id)}
                  className="w-full accent-[#00CAE0] h-1.5"
                />
              </div>
              {currentClip.stickerEmoji && (
                <div className="pt-2 border-t border-inherit space-y-2">
                  <div>
                    <span className="text-[11px] text-[#94A3B8] block mb-1">
                      {isEn ? 'Sticker caption text' : 'Chữ gắn kèm nhãn dán'}
                    </span>
                    <input
                      type="text"
                      value={currentClip.stickerText ?? ''}
                      onChange={(e) => onUpdateClipProp('stickerText', e.target.value, currentClip.id)}
                      placeholder={isEn ? 'Optional label under sticker...' : 'Nhập chữ hiển thị dưới nhãn dán...'}
                      className={`w-full p-2 rounded-lg border text-xs ${drawerInputSurfaceCls}`}
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-[#94A3B8] block mb-1">
                      {isEn ? 'Badge subtitle text' : 'Dòng phụ (Huy hiệu CTA)'}
                    </span>
                    <input
                      type="text"
                      value={currentClip.stickerSubText ?? ''}
                      onChange={(e) => onUpdateClipProp('stickerSubText', e.target.value, currentClip.id)}
                      placeholder={isEn ? 'Optional badge sub-text...' : 'Dòng phụ ngắn cho huy hiệu...'}
                      className={`w-full p-2 rounded-lg border text-xs ${drawerInputSurfaceCls}`}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: CLIP ANIMATION */}
      {activeDrawer === 'animation' && currentClip && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-transparent" onClick={() => setActiveDrawer(null)} />
          <div
            className={`relative z-10 w-full max-h-[62dvh] pb-[env(safe-area-inset-bottom)] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mt-2 shrink-0" />
            <div className="flex items-center justify-between p-3.5 border-b border-inherit shrink-0">
              <span className="font-bold text-sm">{isEn ? 'Clip Animation' : 'Hoạt ảnh clip'}</span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs cursor-pointer"
              >
                {isEn ? 'Done' : 'Xong'}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto touch-pan-y p-4 space-y-4">
              <AnimationPicker
                clip={currentClip}
                supportsText={false}
                isLight={isLight}
                isEn={isEn}
                onPatch={(patch, commitKey) =>
                  onBatchUpdateClipProps?.(patch, currentClip.id, commitKey || `clip-animation:${currentClip.id}`)
                }
              />

              <div className={`pt-3 border-t space-y-2.5 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    {isEn ? 'Keyframe Motion Presets' : 'Preset Keyframe Chuyển Động'}
                  </span>
                  {(currentClip.keyframes?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateClipProp('keyframes', [], currentClip.id);
                        triggerHapticFeedback(10);
                      }}
                      className="text-[11px] font-semibold text-rose-400 cursor-pointer"
                    >
                      {isEn
                        ? `Clear (${currentClip.keyframes?.length})`
                        : `Xóa (${currentClip.keyframes?.length} KF)`}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'ken_burns_in', label: 'Ken Burns Zoom Vào' },
                      { id: 'ken_burns_out', label: 'Ken Burns Zoom Ra' },
                      { id: 'punch_zoom', label: 'Punch Zoom Nhanh' },
                      { id: 'pan_left_right', label: 'Pan Trái → Phải' },
                      { id: 'bounce_pop', label: 'Nảy Bật (Bounce)' },
                    ] as Array<{ id: KeyframeMotionPresetId; label: string }>
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        const nextKfs = buildKeyframePresetSequence(
                          preset.id,
                          currentClip.duration,
                          currentClip.scale ?? 100,
                          currentClip.volume ?? 100
                        );
                        onUpdateClipProp('keyframes', nextKfs, currentClip.id);
                        triggerHapticFeedback(10);
                      }}
                      className={`py-1.5 px-2.5 rounded-lg text-[11px] font-semibold border text-left cursor-pointer ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-800'
                          : 'bg-white/5 border-white/10 text-[#E2E8F0]'
                      }`}
                    >
                      ◆ {preset.label}
                    </button>
                  ))}
                </div>

                {(currentClip.keyframes?.length ?? 0) > 0 && (() => {
                  const activeEasing =
                    currentClip.keyframes?.[currentClip.keyframes.length - 1]?.easing || 'ease_out';
                  return (
                    <div className={`p-2.5 rounded-xl border space-y-2 ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/10'
                    }`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#94A3B8]">
                          {isEn ? 'Keyframe Easing Curve' : 'Đường cong nội suy (Easing)'}
                        </span>
                        <svg width={56} height={20} viewBox="0 0 56 20" className="rounded bg-black/50 border border-white/10">
                          <path
                            d={buildKeyframeEasingSvgPath(activeEasing, 56, 20, 20)}
                            fill="none"
                            stroke="#00CAE0"
                            strokeWidth={1.75}
                            strokeLinecap="round"
                          />
                        </svg>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {KEYFRAME_EASING_OPTIONS.map((opt) => {
                          const isSelected = activeEasing === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                const updated = updateClipKeyframesEasing(currentClip, opt.id, {
                                  playheadSec,
                                  targetAll: true,
                                });
                                onUpdateClipProp('keyframes', updated.keyframes, currentClip.id);
                                triggerHapticFeedback(8);
                              }}
                              className={`py-1 px-1 rounded-md text-[10px] font-semibold border truncate cursor-pointer ${
                                isSelected
                                  ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                  : isLight
                                  ? 'bg-white border-slate-200 text-slate-600'
                                  : 'bg-white/5 border-white/10 text-[#94A3B8]'
                              }`}
                            >
                              {opt.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: MOTION GRAPHIC TEMPLATE EDITOR */}
      {activeDrawer === 'motif_edit' && currentClip?.motifConfig && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-transparent" onClick={() => setActiveDrawer(null)} />
          <div
            className={`relative z-10 w-full max-h-[72dvh] overflow-y-auto touch-pan-y px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col gap-3 animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto shrink-0" />
            <div className="flex items-center justify-between pb-2 border-b border-inherit">
              <span className="font-bold text-sm">🎬 Chỉnh sửa Thẻ Đồ Họa</span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs cursor-pointer"
              >
                Xong
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <span className="text-[#94A3B8] block mb-1">Kiểu mẫu đồ họa</span>
                <select
                  value={currentClip.motifConfig.presetId}
                  onChange={(e) =>
                    onUpdateClipProp(
                      'motifConfig',
                      { ...currentClip.motifConfig!, presetId: e.target.value as MotifPresetId },
                      currentClip.id
                    )
                  }
                  className={`w-full p-2.5 rounded-xl border ${
                    isLight ? 'bg-slate-50 border-slate-300 text-black' : 'bg-[#1C1E2A] border-[#2F3346] text-white'
                  }`}
                >
                  {MOTIF_PRESET_CATALOG.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.badge}] {p.labelVi}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="text-[#94A3B8] block mb-1">Tiêu đề chính</span>
                <input
                  type="text"
                  value={currentClip.motifConfig.title || ''}
                  onChange={(e) =>
                    onUpdateClipProp(
                      'motifConfig',
                      { ...currentClip.motifConfig!, title: e.target.value },
                      currentClip.id
                    )
                  }
                  className={`w-full p-2.5 rounded-xl border ${
                    isLight ? 'bg-slate-50 border-slate-300 text-black' : 'bg-[#1C1E2A] border-[#2F3346] text-white'
                  }`}
                />
              </div>

              <div>
                <span className="text-[#94A3B8] block mb-1">
                  {currentClip.motifConfig.presetId === 'pros_cons'
                    ? 'Danh sách mục (dùng dấu | tách dòng, + ưu / - nhược)'
                    : 'Dòng phụ / Mô tả'}
                </span>
                <textarea
                  rows={2}
                  value={currentClip.motifConfig.subtitle || ''}
                  onChange={(e) =>
                    onUpdateClipProp(
                      'motifConfig',
                      { ...currentClip.motifConfig!, subtitle: e.target.value },
                      currentClip.id
                    )
                  }
                  className={`w-full p-2.5 rounded-xl border resize-none ${
                    isLight ? 'bg-slate-50 border-slate-300 text-black' : 'bg-[#1C1E2A] border-[#2F3346] text-white'
                  }`}
                />
              </div>

              {(() => {
                const activeMotifMeta = MOTIF_PRESET_CATALOG.find(
                  (p) => p.id === currentClip.motifConfig?.presetId
                );
                if (!activeMotifMeta || activeMotifMeta.defaultParamValue === undefined) return null;
                return (
                  <div>
                    <span className="text-[#94A3B8] block mb-1">
                      Giá trị nổi bật (Số liệu / Giá / Điểm)
                    </span>
                    <input
                      type="number"
                      step={activeMotifMeta.id === 'rating_stars' ? 0.5 : 1}
                      value={currentClip.motifConfig?.paramValue ?? activeMotifMeta.defaultParamValue}
                      onChange={(e) =>
                        onUpdateClipProp(
                          'motifConfig',
                          { ...currentClip.motifConfig!, paramValue: Number(e.target.value) },
                          currentClip.id
                        )
                      }
                      className={`w-full p-2.5 rounded-xl border font-mono ${
                        isLight ? 'bg-slate-50 border-slate-300 text-black' : 'bg-[#1C1E2A] border-[#2F3346] text-white'
                      }`}
                    />
                  </div>
                );
              })()}

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'top', label: 'Trên' },
                    { id: 'center', label: 'Giữa' },
                    { id: 'bottom', label: 'Dưới' },
                  ] as const
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() =>
                      onUpdateClipProp(
                        'motifConfig',
                        { ...currentClip.motifConfig!, position: pos.id },
                        currentClip.id
                      )
                    }
                    className={`py-2 rounded-xl border font-semibold cursor-pointer ${
                      (currentClip.motifConfig?.position || 'bottom') === pos.id
                        ? isLight
                          ? 'bg-[#ECFEFF] border-[#00CAE0] text-[#0E7490]'
                          : 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                        : isLight
                        ? 'border-slate-300 text-slate-600'
                        : 'border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[#94A3B8]">Màu nhấn thương hiệu</span>
                <input
                  type="color"
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(currentClip.motifConfig.accentColor || '')
                      ? currentClip.motifConfig.accentColor
                      : '#00CAE0'
                  }
                  onChange={(e) =>
                    onUpdateClipProp(
                      'motifConfig',
                      { ...currentClip.motifConfig!, accentColor: e.target.value.toUpperCase() },
                      currentClip.id
                    )
                  }
                  className={`w-9 h-8 rounded border bg-transparent cursor-pointer ${
                    isLight ? 'border-slate-300' : 'border-white/20'
                  }`}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: CHROMA KEY (PHÔNG XANH) */}
      {activeDrawer === 'chroma' && currentClip && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div className="absolute inset-0 bg-transparent" onClick={() => setActiveDrawer(null)} />
          <div
            className={`relative z-10 w-full max-h-[72dvh] overflow-y-auto touch-pan-y px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col gap-3 animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto shrink-0" />
            <div className="flex items-center justify-between pb-2 border-b border-inherit">
              <span className="font-bold text-sm">{isEn ? 'Chroma Key (Green/Blue Screen)' : 'Tách phông nền (Chroma Key)'}</span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label={isEn ? 'Close chroma key drawer' : 'Đóng tách phông xanh'}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${drawerCardSurfaceCls}`}>
              <span className="text-xs font-semibold">{isEn ? 'Enable Chroma Key' : 'Bật tách phông màu'}</span>
              <input
                type="checkbox"
                checked={Boolean(currentClip.removeBg)}
                onChange={(e) => onUpdateClipProp('removeBg', e.target.checked, currentClip.id)}
                className="accent-[#00CAE0]"
              />
            </label>
            {currentClip.removeBg && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'green', label: 'Xanh lá', swatch: '#00FF00' },
                        { id: 'blue', label: 'Xanh dương', swatch: '#0055FF' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onUpdateClipProp('chromaColor', preset.id, currentClip.id)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                          (currentClip.chromaColor || 'green') === preset.id
                            ? isLight
                              ? 'border-[#00CAE0] bg-[#ECFEFF] text-[#0E7490]'
                              : 'border-[#00CAE0] bg-[#00CAE0]/15 text-[#00CAE0]'
                            : isLight
                            ? 'border-slate-300 text-slate-700'
                            : 'border-white/10 text-[#CBD5E1]'
                        }`}
                      >
                        <span style={{ backgroundColor: preset.swatch }} className="w-2.5 h-2.5 rounded-full" />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                  <input
                    type="color"
                    aria-label={isEn ? 'Custom key color' : 'Màu phông tùy chọn'}
                    value={normalizeChromaKeyColorHex(currentClip.chromaColor)}
                    onChange={(e) => onUpdateClipProp('chromaColor', e.target.value, currentClip.id)}
                    className={`w-8 h-7 rounded border bg-transparent cursor-pointer ${
                      isLight ? 'border-slate-300' : 'border-white/20'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">Độ tương đồng (Similarity)</span>
                    <span className="font-mono font-bold text-[#00CAE0]">{currentClip.chromaTolerance ?? 32}%</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={95}
                    value={currentClip.chromaTolerance ?? 32}
                    onChange={(e) => onUpdateClipProp('chromaTolerance', Number(e.target.value), currentClip.id)}
                    className="w-full accent-[#00CAE0] h-1.5"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">Độ mịn viền (Smoothness)</span>
                    <span className="font-mono font-bold text-[#00CAE0]">{currentClip.chromaSmoothness ?? 16}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={currentClip.chromaSmoothness ?? 16}
                    onChange={(e) => onUpdateClipProp('chromaSmoothness', Number(e.target.value), currentClip.id)}
                    className="w-full accent-[#00CAE0] h-1.5"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">Khử ám xanh viền (Spill)</span>
                    <span className="font-mono font-bold text-[#00CAE0]">{currentClip.chromaSpill ?? 85}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={currentClip.chromaSpill ?? 85}
                    onChange={(e) => onUpdateClipProp('chromaSpill', Number(e.target.value), currentClip.id)}
                    className="w-full accent-[#00CAE0] h-1.5"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAWER: MASK SHAPE DRAWER */}
      {activeDrawer === 'mask' && currentClip && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => setActiveDrawer(null)}
          />
          <div
            className={`relative z-10 w-full max-h-[68dvh] overflow-y-auto touch-pan-y px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col gap-3 animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto shrink-0" />
            <div className="flex items-center justify-between pb-2 border-b border-inherit">
              <span className="font-bold text-sm">Mặt nạ Khung hình (Mask)</span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label={isEn ? 'Close mask drawer' : 'Đóng mặt nạ khung hình'}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  { id: 'none', label: 'Tắt' },
                  { id: 'circle', label: 'Tròn' },
                  { id: 'ellipse', label: 'Elip' },
                  { id: 'rectangle', label: 'Chữ nhật' },
                  { id: 'split', label: 'Chia dọc' },
                  { id: 'linear', label: 'Chia ngang' },
                  { id: 'filmstrip', label: 'Dải phim' },
                  { id: 'mirror', label: 'Đối xứng' },
                  { id: 'star', label: 'Ngôi sao' },
                  { id: 'heart', label: 'Trái tim' },
                ] as Array<{ id: MaskType; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateClipProp('maskType', m.id, currentClip.id)}
                  className={`py-2 px-1 rounded-xl border text-[11px] font-semibold cursor-pointer ${
                    (currentClip.maskType || 'none') === m.id
                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                      : isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-700'
                      : 'bg-white/5 border-white/10 text-[#CBD5E1]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {currentClip.maskType && currentClip.maskType !== 'none' && currentClip.maskType !== 'mirror' && (() => {
              const maskSummary = evaluateClipMaskSummary(currentClip);
              return (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8]">
                    <span>Vùng che: {Math.round(maskSummary.coverageRatio * 100)}%</span>
                    <span>Feather: {maskSummary.featherPx.toFixed(1)}px</span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8]">Độ mềm viền (Feather)</span>
                      <span className="font-mono font-bold text-[#00CAE0]">{currentClip.maskFeather ?? 0}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={currentClip.maskFeather ?? 0}
                      onChange={(e) => onUpdateClipProp('maskFeather', Number(e.target.value), currentClip.id)}
                      className="w-full accent-[#00CAE0] h-1.5"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#94A3B8]">Rộng (Width)</span>
                        <span className="font-mono text-[#00CAE0]">{Math.round((currentClip.maskWidth ?? 0.72) * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={150}
                        value={Math.round((currentClip.maskWidth ?? 0.72) * 100)}
                        onChange={(e) => onUpdateClipProp('maskWidth', Number(e.target.value) / 100, currentClip.id)}
                        className="w-full accent-[#00CAE0] h-1.5"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#94A3B8]">Xoay (Rotate)</span>
                        <span className="font-mono text-[#00CAE0]">{currentClip.maskRotation ?? 0}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={currentClip.maskRotation ?? 0}
                        onChange={(e) => onUpdateClipProp('maskRotation', Number(e.target.value), currentClip.id)}
                        className="w-full accent-[#00CAE0] h-1.5"
                      />
                    </div>
                  </div>
                  <label className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${drawerCardSurfaceCls}`}>
                    <span className="text-xs font-medium">Đảo ngược vùng che (Invert)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(currentClip.maskInvert)}
                      onChange={(e) => onUpdateClipProp('maskInvert', e.target.checked, currentClip.id)}
                      className="accent-[#00CAE0]"
                    />
                  </label>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* DRAWER 7: VOLUME ADJUSTMENT DRAWER */}
      {activeDrawer === 'volume' && currentClip && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[72dvh] overflow-y-auto touch-pan-y px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mb-2 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-inherit">
              <span className="font-bold text-sm">Chỉnh Âm lượng Clip</span>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                aria-label={isEn ? 'Close volume drawer' : 'Đóng chỉnh âm lượng'}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="py-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#94A3B8]">Âm lượng:</span>
                <span className="font-mono text-sm font-bold text-[#00CAE0]">
                  {currentClip.volume ?? 100}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                step={5}
                value={currentClip.volume ?? 100}
                onChange={(e) => onUpdateClipProp('volume', Number(e.target.value), currentClip.id)}
                className="w-full accent-[#00CAE0] h-2 cursor-pointer"
              />
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onUpdateClipProp('volume', 0, currentClip.id)}
                  className="flex-1 py-2 rounded-xl bg-rose-500/15 text-rose-500 font-bold text-xs"
                >
                  Tắt tiếng (0%)
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClipProp('volume', 100, currentClip.id)}
                  className={`flex-1 py-2 rounded-xl font-bold text-xs cursor-pointer ${
                    isLight ? 'bg-slate-100 text-[#0F172A] hover:bg-slate-200' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  Mặc định (100%)
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClipProp('volume', 200, currentClip.id)}
                  className={`flex-1 py-2 rounded-xl font-bold text-xs cursor-pointer ${
                    isLight ? 'bg-[#00CAE0]/25 text-[#0F766E]' : 'bg-[#00CAE0]/20 text-[#00CAE0]'
                  }`}
                >
                  Tăng cực đại (200%)
                </button>
              </div>

              {/* 3-Band Equalizer & Auto-Ducking */}
              <div className={`p-3 rounded-2xl border space-y-2.5 ${
                isLight ? 'bg-slate-50 border-[#CBD5E1]' : 'bg-white/5 border-white/10'
              }`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Equalizer 3 Băng Tần</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (onBatchUpdateClipProps) {
                        onBatchUpdateClipProps({ eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 }, currentClip.id);
                      } else {
                        onUpdateClipProp('eqLowDb', 0, currentClip.id);
                        onUpdateClipProp('eqMidDb', 0, currentClip.id);
                        onUpdateClipProp('eqHighDb', 0, currentClip.id);
                      }
                    }}
                    className="text-[10px] text-[#00CAE0] font-semibold cursor-pointer"
                  >
                    Đặt lại 0dB
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AUDIO_EQ_PRESETS.map((preset) => {
                    const isPresetActive =
                      (currentClip.eqLowDb ?? 0) === preset.lowDb &&
                      (currentClip.eqMidDb ?? 0) === preset.midDb &&
                      (currentClip.eqHighDb ?? 0) === preset.highDb;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          if (onBatchUpdateClipProps) {
                            onBatchUpdateClipProps(
                              {
                                eqLowDb: preset.lowDb,
                                eqMidDb: preset.midDb,
                                eqHighDb: preset.highDb,
                              },
                              currentClip.id
                            );
                          } else {
                            onUpdateClipProp('eqLowDb', preset.lowDb, currentClip.id);
                            onUpdateClipProp('eqMidDb', preset.midDb, currentClip.id);
                            onUpdateClipProp('eqHighDb', preset.highDb, currentClip.id);
                          }
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                          isPresetActive
                            ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                            : isLight
                            ? 'bg-white border-slate-200 text-slate-600'
                            : 'bg-[#12131A] border-white/10 text-[#CBD5E1]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                {(
                  [
                    { key: 'eqLowDb', label: 'Bass' },
                    { key: 'eqMidDb', label: 'Mid' },
                    { key: 'eqHighDb', label: 'Treble' },
                  ] as const
                ).map((band) => {
                  const val = currentClip[band.key] ?? 0;
                  return (
                    <div key={band.key} className="flex items-center gap-2">
                      <span className="text-[10.5px] text-[#94A3B8] w-12 shrink-0">{band.label}</span>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={val}
                        onChange={(e) => onUpdateClipProp(band.key, Number(e.target.value), currentClip.id)}
                        className="flex-1 accent-[#00CAE0] h-1.5"
                      />
                      <span className="text-[10px] font-mono w-11 text-right">
                        {val > 0 ? `+${val}` : val}dB
                      </span>
                    </div>
                  );
                })}
                <label className={`flex items-center justify-between pt-1 border-t cursor-pointer ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                  <span className="text-[11px] font-medium">Tự động giảm nhạc nền (Ducking)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(currentClip.audioDucking)}
                    onChange={(e) => onUpdateClipProp('audioDucking', e.target.checked, currentClip.id)}
                    className="accent-[#00CAE0]"
                  />
                </label>
                {currentClip.audioDucking && (
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] text-[#94A3B8] w-20 shrink-0">{isEn ? 'Duck Depth' : 'Mức giảm nền'}</span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      step={5}
                      value={currentClip.duckingDepthPercent ?? 72}
                      onChange={(e) =>
                        onUpdateClipProp('duckingDepthPercent', Number(e.target.value), currentClip.id)
                      }
                      className="flex-1 accent-[#00CAE0] h-1.5"
                    />
                    <span className="text-[10px] font-mono w-9 text-right">
                      -{currentClip.duckingDepthPercent ?? 72}%
                    </span>
                  </div>
                )}
                {onCommitBatchClips && (
                  <button
                    type="button"
                    onClick={() => {
                      const depth = currentClip.duckingDepthPercent ?? 72;
                      let updatedCount = 0;
                      onCommitBatchClips(
                        (prev) =>
                          prev.map((c) => {
                            if (
                              isAudioTimelineTrackIndex(c.trackIndex) &&
                              c.trackIndex !== 7 &&
                              !(c.metadata as Record<string, unknown> | undefined)?.autoTransitionSfxForClipId
                            ) {
                              updatedCount++;
                              return { ...c, audioDucking: true, duckingDepthPercent: depth };
                            }
                            return c;
                          }),
                        'mobile:batch-ducking'
                      );
                      triggerHapticFeedback(12);
                      triggerMobileToast(
                        updatedCount === 0
                          ? (isEn ? 'No BGM clips found on audio tracks.' : 'Chưa có nhạc nền nào trên rãnh âm thanh.')
                          : isEn
                          ? `Enabled Auto Ducking (-${depth}%) on ${updatedCount} BGM clip(s)!`
                          : `🔉 Đã bật Auto Ducking (-${depth}%) cho ${updatedCount} clip nhạc nền!`
                      );
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg border border-[#00CAE0]/40 bg-[#00CAE0]/10 text-[#00CAE0] text-[11px] font-semibold cursor-pointer text-center"
                  >
                    {isEn ? '🔉 Auto-Duck All BGM Tracks' : '🔉 Bật Ducking cho toàn bộ nhạc nền'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 8: FILTERS DRAWER */}
      {/* DRAWER: EFFECTS (Hiệu ứng hình ảnh) */}
      {activeDrawer === 'effects' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => setActiveDrawer(null)}
          />
          <div className={`relative z-10 rounded-t-2xl border-t max-h-[68dvh] pb-[env(safe-area-inset-bottom)] flex flex-col overflow-hidden ${
            isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#181920] border-[#2D303B] text-white'
          }`}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Sparkles className="w-4 h-4 text-[#00CAE0]" />
                <span>{isEn ? 'Video Effects' : 'Hiệu ứng Video'}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs cursor-pointer"
              >
                {isEn ? 'Done' : 'Xong'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 px-4 py-2 overflow-x-auto no-scrollbar border-b border-inherit shrink-0">
              {[
                { id: 'featured', label: `⭐ Nổi bật (${FEATURED_VISUAL_EFFECT_IDS.length})` },
                { id: 'all', label: `Tất cả (${VISUAL_EFFECT_CATALOG.length})` },
                { id: 'gpu', label: 'GPU: Nghệ thuật' },
                { id: 'vfx3d', label: 'VFX 3D (100)' },
                { id: 'camera', label: 'Máy quay & Zoom' },
                { id: 'blur', label: 'Làm mờ & Ống kính' },
                { id: 'glitch', label: 'Glitch & Kĩ xảo số' },
                { id: 'retro', label: 'Cổ điển & Phim nhựa' },
                { id: 'glow', label: 'Ánh sáng & Thời tiết' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setEffectCategory(cat.id)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                    effectCategory === cat.id
                      ? 'bg-[#00CAE0] text-black'
                      : isLight
                      ? 'bg-gray-100 text-gray-700'
                      : 'bg-white/10 text-[#94A3B8]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            {effectCategory !== 'vfx3d' && (
              <EffectIntensitySlider
                clip={activeAdjustmentClip || videoClips[0]}
                isEn={isEn}
                className="px-4 pt-2"
                onChange={(value, clipId) => onUpdateClipProp('visualEffectIntensity', value, clipId)}
              />
            )}
            {effectCategory === 'vfx3d' && (
              <div className="px-3 pt-2 pb-1.5 space-y-1.5 border-b border-inherit shrink-0">
                <div className="flex items-center gap-1.5">
                  <div
                    className={`flex-1 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                      isLight ? 'bg-[#F1F5F9] border-[#CBD5E1]' : 'bg-[#101219] border-white/10'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                    <input
                      type="text"
                      value={vfx3dSearch}
                      onChange={(e) => setVfx3dSearch(e.target.value)}
                      placeholder={isEn ? 'Search 100 3D VFX...' : 'Tìm trong 100 hiệu ứng 3D...'}
                      className="bg-transparent border-none outline-none text-[11px] flex-1 min-w-0 text-inherit placeholder:text-[#94A3B8]"
                    />
                    {vfx3dSearch && (
                      <button type="button" onClick={() => setVfx3dSearch('')} className="cursor-pointer">
                        <X className="w-3 h-3 text-[#94A3B8]" />
                      </button>
                    )}
                  </div>
                  <select
                    aria-label="Lọc tải GPU VFX 3D"
                    value={vfx3dLoadFilter}
                    onChange={(e) => setVfx3dLoadFilter(e.target.value as 'all' | 'low' | 'medium' | 'high')}
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold outline-none ${drawerInputSurfaceCls}`}
                  >
                    <option value="all">{isEn ? 'All GPU' : 'Mọi GPU'}</option>
                    <option value="low">{isEn ? 'Light' : 'Nhẹ'}</option>
                    <option value="medium">{isEn ? 'Medium' : 'Vừa'}</option>
                    <option value="high">{isEn ? 'Heavy' : 'Nặng'}</option>
                  </select>
                </div>
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                  {VFX3D_CATEGORY_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setVfx3dCategory(tab.id)}
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap cursor-pointer border ${
                        vfx3dCategory === tab.id
                          ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                          : isLight
                          ? 'bg-slate-100 border-slate-200 text-slate-600'
                          : 'bg-white/5 border-white/10 text-[#94A3B8]'
                      }`}
                    >
                      {isEn ? tab.labelEn : tab.labelVi}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="p-3 flex-1 min-h-0 overflow-y-auto touch-pan-y grid grid-cols-4 gap-2">
              {effectCategory === 'vfx3d' ? (
                filterVfx3dCatalog(vfx3dSearch.trim() ? 'all' : vfx3dCategory, vfx3dSearch, vfx3dLoadFilter).map((fx3d) => (
                  <button
                    key={fx3d.id}
                    type="button"
                    onClick={() => {
                      onDropResource(
                        {
                          kind: 'vfx3d',
                          name: `3D: ${fx3d.nameEn}`,
                          duration: Math.max(2.0, Math.min(8.0, fx3d.defaultDuration || 4.0)),
                          scale: getDefaultVfx3dTimelineScale(fx3d.category),
                          colorHex: fx3d.defaultColor || '#00CAE0',
                          thumbnailUrl: fx3d.thumbUrl,
                          vfx3dConfig: createDefaultVfx3dConfig(fx3d.id),
                        },
                        4,
                        playheadSec
                      );
                      setActiveDrawer(null);
                      triggerMobileToast(
                        isEn ? `Added 3D VFX: ${fx3d.nameEn}` : `Đã thêm VFX 3D: ${fx3d.nameEn}`
                      );
                    }}
                    className="flex flex-col items-center text-center cursor-pointer active:scale-95 transition-transform min-w-0"
                  >
                    <div
                      className={`relative w-full aspect-square rounded-xl overflow-hidden border ${
                        isLight ? 'border-[#CBD5E1] bg-[#0F172A]' : 'border-white/15 bg-[#0D0F14]'
                      }`}
                    >
                      <img
                        src={fx3d.thumbUrl}
                        alt={fx3d.nameEn}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                      {fx3d.isFeatured && (
                        <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-[#00CAE0] text-[#071013] text-[7.5px] font-bold">
                          TOP
                        </span>
                      )}
                      <span
                        style={{ backgroundColor: fx3d.loadBadgeColor }}
                        className="absolute bottom-1 right-1 px-1 py-0.2 rounded text-[7.5px] font-semibold text-white"
                      >
                        {fx3d.loadLabelVi}
                      </span>
                    </div>
                    <span className="text-[9.5px] mt-1 font-medium truncate w-full leading-tight text-inherit">
                      {fx3d.nameEn}
                    </span>
                  </button>
                ))
              ) : VISUAL_EFFECT_CATALOG.filter(
                (fx) =>
                  effectCategory === 'all' ||
                  fx.id === 'none' ||
                  (effectCategory === 'featured'
                    ? Boolean(fx.featured)
                    : fx.cat === effectCategory)
              ).map((fx) => {
                const targetClip = activeAdjustmentClip || videoClips[0];
                const isSelectedFx = (targetClip?.visualEffect || 'none') === fx.id;
                return (
                  <button
                    key={fx.uid}
                    type="button"
                    onClick={() => {
                      if (targetClip) {
                        onUpdateClipProp('visualEffect', fx.id, targetClip.id);
                      } else {
                        triggerMobileToast(
                          isEn
                            ? 'Add a video or photo to Track 0 first to apply video effects'
                            : 'Hãy thêm video/ảnh vào rãnh chính trước khi thêm Hiệu ứng'
                        );
                      }
                    }}
                    className="flex flex-col items-center text-center cursor-pointer active:scale-95 transition-transform min-w-0"
                  >
                    <div
                      className={`relative w-full aspect-square rounded-xl overflow-hidden border-2 transition-all ${
                        isSelectedFx
                          ? 'border-[#00CAE0] ring-2 ring-[#00CAE0]/40 scale-105'
                          : isLight
                          ? 'border-[#CBD5E1]'
                          : 'border-white/10'
                      }`}
                    >
                      <NyPreviewThumb spec={getVisualEffectPreview(fx.id)} />
                      {fx.featured && (
                        <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-amber-400 text-[#090D12] text-[7.5px] font-bold">
                          ★ TOP
                        </span>
                      )}
                      <span className="absolute bottom-1 left-1 px-1 py-0.2 rounded bg-black/70 text-[8px] font-semibold text-white">
                        {fx.badge}
                      </span>
                    </div>
                    <span className={`text-[9.5px] mt-1 font-medium truncate w-full leading-tight ${isSelectedFx ? 'text-[#00CAE0] font-bold' : 'text-inherit'}`}>
                      {fx.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER: 3D VFX INSPECTOR */}
      {activeDrawer === 'vfx3d_edit' && currentClip?.vfx3dConfig && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => setActiveDrawer(null)}
          />
          <div
            className={`relative z-10 w-full max-h-[72dvh] px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mb-2 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm min-w-0">
                <Sparkles className="w-4 h-4 text-[#00CAE0] shrink-0" />
                <span className="truncate">{currentClip.vfx3dConfig.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDrawer(null)}
                className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs cursor-pointer shrink-0"
              >
                {isEn ? 'Done' : 'Xong'}
              </button>
            </div>
            <div className="pt-3 space-y-3 flex-1 min-h-0 overflow-y-auto touch-pan-y pr-0.5">
              <Vfx3dInspectorSection
                clip={currentClip}
                themeMode={themeMode}
                language={language}
                onUpdateConfig={(nextCfg) => onUpdateClipProp('vfx3dConfig', nextCfg, currentClip.id)}
              />
              <div className={`p-3 rounded-xl border space-y-2 ${drawerCardSurfaceCls}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#94A3B8]">{isEn ? 'Layer Opacity' : 'Độ mờ lớp 3D'}</span>
                  <span className="font-mono font-bold text-[#00CAE0]">{currentClip.opacity ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={currentClip.opacity ?? 100}
                  onChange={(e) => onUpdateClipProp('opacity', Number(e.target.value), currentClip.id)}
                  className="w-full accent-[#00CAE0] h-1.5 cursor-pointer"
                />
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-[#94A3B8]">{isEn ? 'Frame Scale' : 'Tỷ lệ trên khung hình'}</span>
                  <span className="font-mono font-bold text-[#00CAE0]">{Math.round(currentClip.scale ?? 100)}%</span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={250}
                  step={5}
                  value={Math.round(currentClip.scale ?? 100)}
                  onChange={(e) => onUpdateClipProp('scale', Number(e.target.value), currentClip.id)}
                  className="w-full accent-[#00CAE0] h-1.5 cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {activeDrawer === 'filters' && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[66dvh] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mb-2 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">
                  {isEn ? 'Color Filters (LUT)' : 'Kho Bộ lọc màu (LUT)'}
                </span>
                {activeAdjustmentClip?.filterPreset && activeAdjustmentClip.filterPreset !== 'none' && (
                  <span className="px-2 py-0.5 rounded-full bg-[#00CAE0]/15 text-[#00CAE0] text-[10px] font-bold">
                    {FILTER_CATALOG.find((x) => x.id === activeAdjustmentClip.filterPreset)?.label || activeAdjustmentClip.filterPreset}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = activeAdjustmentClip?.id || videoClips[0]?.id;
                    if (targetId) onUpdateClipProp('filterPreset', 'none', targetId);
                  }}
                  className="text-xs text-[#94A3B8] hover:text-[#00CAE0] font-medium cursor-pointer"
                >
                  Gốc
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer(null)}
                  className="px-3 py-1 rounded-full bg-[#00CAE0] text-black font-bold text-xs cursor-pointer"
                >
                  {isEn ? 'Done' : 'Xong'}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5 pb-1 shrink-0">
              {(
                [
                  { id: 'all', label: `Tất cả (${FILTER_CATALOG.length})` },
                  { id: 'cinema', label: 'Điện ảnh LUT' },
                  { id: 'film', label: 'Phim 35mm' },
                  { id: 'life', label: 'Đời thường' },
                  { id: 'retro', label: 'Retro & B&W' },
                ] as const
              ).map((fc) => (
                <button
                  key={fc.id}
                  type="button"
                  onClick={() => setFilterCategory(fc.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                    filterCategory === fc.id
                      ? 'bg-[#00CAE0] text-[#071013]'
                      : isLight
                      ? 'bg-gray-100 text-[#475569]'
                      : 'bg-white/10 text-[#94A3B8]'
                  }`}
                >
                  {fc.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2.5 pt-2 flex-1 min-h-0 overflow-y-auto touch-pan-y">
              {FILTER_CATALOG.filter(
                (f) => filterCategory === 'all' || f.id === 'none' || f.cat === filterCategory
              ).map((f) => {
                const targetFilterClip = activeAdjustmentClip || videoClips[0];
                const isSelectedFilter = (targetFilterClip?.filterPreset || 'none') === f.id;
                return (
                  <button
                    key={f.uid}
                    type="button"
                    onClick={() => {
                      const targetId = targetFilterClip?.id;
                      if (targetId) {
                        if (!selectedClipId) onSelectClip(targetId);
                        onUpdateClipProp('filterPreset', f.id, targetId);
                      } else {
                        triggerMobileToast(
                          isEn
                            ? 'Add a video or photo to Track 0 first to apply LUT filters'
                            : 'Hãy thêm video/ảnh vào rãnh chính trước khi dùng Bộ lọc LUT'
                        );
                      }
                    }}
                    className="flex flex-col items-center gap-1.5 cursor-pointer active:scale-95 transition-transform min-w-0"
                  >
                    <div
                      className={`w-full aspect-square rounded-xl overflow-hidden shadow-sm border-2 transition-all ${
                        isSelectedFilter
                          ? 'border-[#00CAE0] ring-2 ring-[#00CAE0]/40 scale-[1.03]'
                          : isLight
                          ? 'border-[#CBD5E1]'
                          : 'border-white/10'
                      }`}
                    >
                      <NyPreviewThumb spec={getFilterPreview(f.id)} />
                    </div>
                    <span
                      className={`text-[10px] truncate w-full text-center ${
                        isSelectedFilter ? 'text-[#00CAE0] font-bold' : 'font-medium'
                      }`}
                    >
                      {f.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* DRAWER 9: ADJUSTMENTS DRAWER */}
      {activeDrawer === 'adjust' && (activeAdjustmentClip || videoClips.length > 0) && (
        <div data-mobile-drawer-open="true" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-transparent"
            onClick={() => {
              if (sfxPreviewTimerRef.current !== null) {
                window.clearTimeout(sfxPreviewTimerRef.current);
                sfxPreviewTimerRef.current = null;
              }
              webAudioEngine.stopSfxPreview();
              setActivePlayingAudioId(null);
              setActiveDrawer(null);
            }}
          />
          <div
            className={`relative z-10 w-full max-h-[68dvh] px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] rounded-t-2xl border-t shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200 ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14151C] border-[#262936] text-white'
            }`}
          >
            <div className="w-9 h-1 rounded-full bg-current/20 mx-auto mb-2 shrink-0" />
            <div className="flex items-center justify-between pb-3 border-b border-inherit shrink-0">
              <span className="font-bold text-sm">
                {isEn ? 'Light & Color Adjustments' : 'Điều chỉnh ánh sáng & Màu sắc'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeAdjustmentClip;
                    if (target) {
                      if (!selectedClipId) onSelectClip(target.id);
                      const resetPatch: Partial<TimelineClip> = {
                        brightness: 0,
                        contrast: 0,
                        saturation: 0,
                        warmth: 0,
                        tint: 0,
                        highlight: 0,
                        shadow: 0,
                        sharpen: 0,
                        vignette: 0,
                        hslHue: 0,
                        hslSat: 0,
                        hslBri: 0,
                      };
                      if (onBatchUpdateClipProps) {
                        onBatchUpdateClipProps(resetPatch, target.id, `clip:${target.id}:adjust-reset`);
                      } else {
                        (Object.keys(resetPatch) as Array<keyof TimelineClip>).forEach((k) =>
                          onUpdateClipProp(k, 0, target.id)
                        );
                      }
                    }
                  }}
                  className="text-xs text-[#00CAE0] hover:underline font-medium cursor-pointer"
                >
                  Đặt lại màu
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawer(null)}
                  aria-label={isEn ? 'Close color adjustments drawer' : 'Đóng điều chỉnh màu'}
                  className={`p-1 rounded-full cursor-pointer ${
                    isLight ? 'hover:bg-slate-100 text-[#0F172A]' : 'hover:bg-white/10 text-white'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="py-3 space-y-3.5 flex-1 min-h-0 overflow-y-auto touch-pan-y pr-1">
              {activeAdjustmentClip && (
                <div className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                }`}>
                  <div>
                    <div className="text-xs font-bold">Chuyển động Ken Burns</div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {(activeAdjustmentClip.keyframes?.length ?? 0) > 0
                        ? `Đang bật (${activeAdjustmentClip.keyframes?.length} keyframe)`
                        : 'Zoom mượt suốt thời lượng clip'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const hasKf = (activeAdjustmentClip.keyframes?.length ?? 0) > 0;
                      const nextKfs = hasKf
                        ? []
                        : buildKeyframePresetSequence(
                            'ken_burns_in',
                            activeAdjustmentClip.duration,
                            activeAdjustmentClip.scale ?? 100,
                            activeAdjustmentClip.volume ?? 100
                          );
                      onUpdateClipProp('keyframes', nextKfs, activeAdjustmentClip.id);
                      triggerHapticFeedback(10);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      (activeAdjustmentClip.keyframes?.length ?? 0) > 0
                        ? 'bg-[#00CAE0] text-black border-[#00CAE0]'
                        : 'bg-[#00CAE0]/15 text-[#00CAE0] border-[#00CAE0]/40'
                    }`}
                  >
                    {(activeAdjustmentClip.keyframes?.length ?? 0) > 0 ? 'Đã bật ✓' : 'Bật Ken Burns'}
                  </button>
                </div>
              )}
              {[
                { key: 'brightness', label: 'Độ sáng (Brightness)', min: -100, max: 100 },
                { key: 'contrast', label: 'Độ tương phản (Contrast)', min: -100, max: 100 },
                { key: 'saturation', label: 'Độ bão hòa màu (Saturation)', min: -100, max: 100 },
                { key: 'warmth', label: 'Nhiệt độ màu (Warmth / Temp)', min: -100, max: 100 },
                { key: 'tint', label: 'Sắc thái màu (Tint)', min: -100, max: 100 },
                { key: 'highlight', label: 'Vùng sáng (Highlights)', min: -100, max: 100 },
                { key: 'shadow', label: 'Vùng tối (Shadows)', min: -100, max: 100 },
                { key: 'sharpen', label: 'Độ sắc nét (Sharpen)', min: -100, max: 100 },
                { key: 'vignette', label: 'Viền tối góc (Vignette)', min: -100, max: 100 },
                { key: 'hslHue', label: 'Tông màu HSL (Hue)', min: -100, max: 100 },
                { key: 'hslSat', label: 'Độ bão hòa HSL (Sat)', min: -100, max: 100 },
                { key: 'hslBri', label: 'Độ sáng HSL (Lightness)', min: -100, max: 100 },
              ].map((adj) => {
                const currentVal = (activeAdjustmentClip?.[adj.key as keyof TimelineClip] as number) ?? 0;
                return (
                  <div key={adj.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8]">{adj.label}</span>
                      <span className="font-mono text-[#00CAE0] font-bold">
                        {currentVal}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={adj.min}
                      max={adj.max}
                      value={currentVal}
                      onChange={(e) => {
                        const targetId = activeAdjustmentClip?.id;
                        if (targetId && !selectedClipId) {
                          onSelectClip(targetId);
                        }
                        onUpdateClipProp(adj.key, Number(e.target.value), targetId);
                      }}
                      className="w-full accent-[#00CAE0] h-1.5 cursor-pointer"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
