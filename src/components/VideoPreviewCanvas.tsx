import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getCutoutFrameSync } from '../utils/backgroundCutout';
import { analyzeFrameColorScopes } from '../utils/colorScopes';
import { toSafeMediaUrl } from '../utils/videoCompat';
import { renderMotifToCanvas2D } from '../utils/motifRenderer';
import { computeVfx3dCanvasLayout, disposeVfx3dInstancesForSurface, renderVfx3dClipToCanvas2D } from '../utils/vfx3dEngine';
import {
  formatCanvasFontDeclaration,
  needsCanvasFauxItalic,
  ensureStudioFontsLoaded,
  resolveColorWithAlpha,
} from '../utils/textStylePresets';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  Minimize2,
  Menu,
  RectangleHorizontal,
  Camera,
  Activity,
  Grid,
  ZoomIn,
  Volume2,
  X,
  Film,
  Crop,
  RotateCcw,
} from 'lucide-react';
import {
  PreviewMode,
  SourcePreviewMedia,
  ViewportZoomPreset,
  ViewportTransformState,
  DEFAULT_VIEWPORT_TRANSFORM,
  setViewportZoomPreset,
  zoomViewportAroundCursor,
  clampViewportPanOffset,
  computeTightLayerBoundingBox,
  InteractiveCropAspectPreset,
  InteractiveCropDragHandle,
  InteractiveCropRect,
  applyInteractiveCropDrag,
  applyInteractiveCropPreset,
  computeSafeVideoSeekTarget,
  createScrubSeekController,
  selectVideoDrawableCandidate,
} from '../utils/previewScrubEngine';
import {
  TimelineClip,
  GlobalAdjustmentLayer,
  formatTimecode,
  parseTimecodeInput,
  interpolateClipAtPlayhead,
  computeObjectFitContainRect,
  snapPreviewScaleToFrame,
  extractFlagIsoCode,
  getFlagGraphicDataUrl,
  getFlagAssetUrl,
  getEmojiAssetUrl,
  findGraphicBadgeByIconOrText,
  detectAspectRatioFromDimensions,
  resolveEffectiveClipAspectRatio,
  sampleSourceTimeWithSpeedCurve,
  computeTransitionPreRollSampleOffset,
  computeLoudnessTargetGain,
  computeAutoDuckingGainAtTime,
  filterAutoDuckingGuideClips,
  computeCrossfadeGainsAtSeam,
  computeClipSoloEffectiveMutedTracks,
  isAudioTimelineClip,
  isAudioTimelineTrackIndex,
  resolveHoldLastFrameClipAtPlayhead,
} from '../utils/timelineEngine';
import { computeMotionTrackingOverlayOffset } from '../utils/exportDiagnostics';
import {
  findActiveAdjustmentLayerClip,
  buildClipCanvasFilterString,
  applyMaskClipToContext,
  applyFeatheredMaskToOffscreenCanvas,
  renderColorAndVignetteOverlays,
  computeAnimationTransform,
  computeVisualEffectCameraTransform,
  computeTransitionFrameState,
  applyTransitionClipPath,
  renderTransitionOverlayAccent,
  renderVisualEffectOverlay,
  applyChromaKeyToOffscreenCanvas,
  applySelectiveColorGradingToOffscreenCanvas,
  applyBeautyRetouchToOffscreenCanvas,
  drawFilmGrainOverlay,
  applySplitBeforeAfterClip,
  computeStabilizeCropScale,
  applyPipRoundedCornerClip,
  drawPipBorderOutline,
  resolveVerticalSubtitleLanes,
} from '../utils/canvasEffects';
import {
  renderGlTransitionTo2dCanvas,
  resolveGlTransitionShaderName,
} from '../utils/glTransitionRenderer';
import { drawAnimatedText, needsLetterRendering } from '../utils/textAnimations';
import { webAudioEngine, connectAudioDspChain } from '../utils/webAudioSynthesizer';

interface MediaElementDspEntry {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  gainNode: GainNode;
  lastKey: string;
  cleanup?: () => void;
}

const mediaElementDspNodes = new WeakMap<HTMLMediaElement, MediaElementDspEntry>();
let sharedPreviewAudioCtx: AudioContext | null = null;

function getSharedPreviewAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedPreviewAudioCtx || sharedPreviewAudioCtx.state === 'closed') {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      sharedPreviewAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedPreviewAudioCtx;
}

function isSameOriginOrLocalMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('/')) return true;
  if (typeof window !== 'undefined' && url.startsWith(window.location.origin)) return true;
  return false;
}

function syncMediaElementDspChain(
  el: HTMLMediaElement,
  clip: TimelineClip | null | undefined,
  isPlayingNow: boolean,
  targetGain: number = 1
): void {
  const eqLow = clip?.eqLowDb ?? 0;
  const eqMid = clip?.eqMidDb ?? 0;
  const eqHigh = clip?.eqHighDb ?? 0;
  const noiseReduction = Boolean(clip?.noiseReduction);
  const enhanceVoice = Boolean(clip?.enhanceVoice);
  const vocalIsolation = clip?.vocalIsolation || 'off';
  const voiceEffect = clip?.voiceEffect || clip?.voiceChanger || 'none';
  const needsOverdriveGain = targetGain > 1.02;
  const hasDsp =
    needsOverdriveGain ||
    Math.abs(eqLow) >= 0.25 ||
    Math.abs(eqMid) >= 0.25 ||
    Math.abs(eqHigh) >= 0.25 ||
    noiseReduction ||
    enhanceVoice ||
    (vocalIsolation !== 'off' && vocalIsolation !== 'none') ||
    voiceEffect !== 'none';

  let entry = mediaElementDspNodes.get(el);
  if (!entry) {
    if (!hasDsp) return;
    if (!isSameOriginOrLocalMediaUrl(el.currentSrc || el.src)) return;
    const ctx = getSharedPreviewAudioCtx();
    if (!ctx) return;
    try {
      const source = ctx.createMediaElementSource(el);
      const gainNode = ctx.createGain();
      gainNode.gain.value = Math.max(0, Math.min(2, targetGain));
      source.connect(gainNode);
      gainNode.connect(ctx.destination);
      entry = { ctx, source, gainNode, lastKey: 'bypass' };
      mediaElementDspNodes.set(el, entry);
    } catch {
      return;
    }
  }

  if (entry.ctx.state === 'closed') {
    mediaElementDspNodes.delete(el);
    return;
  }

  entry.gainNode.gain.value = Math.max(0, Math.min(2, targetGain));
  if (targetGain > 1.0) {
    el.volume = 1;
  }

  if (isPlayingNow && entry.ctx.state === 'suspended') {
    entry.ctx.resume().catch(() => {});
  }

  const nextKey = `${eqLow}|${eqMid}|${eqHigh}|${noiseReduction}|${enhanceVoice}|${vocalIsolation}|${voiceEffect}|${hasDsp}`;
  if (entry.lastKey === nextKey) return;

  try {
    entry.cleanup?.();
    entry.source.disconnect();
    if (hasDsp) {
      const res = connectAudioDspChain(entry.ctx, entry.source, entry.gainNode, {
        eqLowDb: eqLow,
        eqMidDb: eqMid,
        eqHighDb: eqHigh,
        noiseReduction,
        enhanceVoice,
        vocalIsolation,
        voiceEffect,
      });
      entry.cleanup = res.cleanup;
    } else {
      entry.source.connect(entry.gainNode);
      entry.cleanup = undefined;
    }
    entry.lastKey = nextKey;
  } catch {
    try {
      entry.source.disconnect();
      entry.source.connect(entry.gainNode);
    } catch {
      // Ignore fallback disconnect errors
    }
    entry.cleanup = undefined;
    entry.lastKey = 'bypass';
  }
}

const MAX_PREVIEW_IMAGE_CACHE = 160;
const flagCanvasImageCache = new Map<string, HTMLImageElement>();
function getOrCreateFlagCanvasImage(
  isoOrEmoji: string,
  onLoadCallback?: () => void
): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const iso = (extractFlagIsoCode(isoOrEmoji) || isoOrEmoji || 'VN').toUpperCase().slice(0, 2);
  const existing = flagCanvasImageCache.get(iso);
  if (existing) {
    if (onLoadCallback && !existing.complete) {
      existing.addEventListener('load', onLoadCallback, { once: true });
    }
    return existing;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onerror = () => {
    if (img.dataset.fallbackUsed !== '1') {
      img.dataset.fallbackUsed = '1';
      img.src = getFlagGraphicDataUrl(iso);
    }
  };
  if (onLoadCallback) {
    img.addEventListener('load', onLoadCallback, { once: true });
  }
  img.src = getFlagAssetUrl(iso);
  if (flagCanvasImageCache.size >= MAX_PREVIEW_IMAGE_CACHE) {
    const oldest = flagCanvasImageCache.keys().next().value;
    if (oldest) flagCanvasImageCache.delete(oldest);
  }
  flagCanvasImageCache.set(iso, img);
  return img;
}

const emojiCanvasImageCache = new Map<string, HTMLImageElement>();
function getOrCreateEmojiCanvasImage(
  emoji: string,
  onLoadCallback?: () => void
): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const assetUrl = getEmojiAssetUrl(emoji);
  if (!assetUrl) return null;
  const existing = emojiCanvasImageCache.get(assetUrl);
  if (existing) {
    if (onLoadCallback && !existing.complete) {
      existing.addEventListener('load', onLoadCallback, { once: true });
    }
    return existing;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  if (onLoadCallback) {
    img.addEventListener('load', onLoadCallback, { once: true });
  }
  img.src = assetUrl;
  if (emojiCanvasImageCache.size >= MAX_PREVIEW_IMAGE_CACHE) {
    const oldest = emojiCanvasImageCache.keys().next().value;
    if (oldest) emojiCanvasImageCache.delete(oldest);
  }
  emojiCanvasImageCache.set(assetUrl, img);
  return img;
}

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp|svg|avif)(?:[?#].*)?$/i;

function isImageMediaUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('data:image') || IMAGE_EXT_REGEX.test(url);
}

function isImageMediaClip(clip?: TimelineClip | null): boolean {
  if (!clip) return false;
  return (
    clip.mediaKind === 'image' ||
    isImageMediaUrl(clip.mediaUrl) ||
    IMAGE_EXT_REGEX.test(clip.name || '') ||
    IMAGE_EXT_REGEX.test(clip.filePath || '')
  );
}

function applySafeMediaPlaybackRate(
  el: HTMLMediaElement,
  targetRate: number,
  preservePitch: boolean
): void {
  const safeRate = Math.max(0.25, Math.min(4.0, Number.isFinite(targetRate) ? targetRate : 1));
  if (Math.abs(el.playbackRate - safeRate) > 0.005) {
    try {
      el.playbackRate = safeRate;
    } catch {
      // Ignore rate change error before media metadata loads
    }
  }
  try {
    const ext = el as HTMLMediaElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ('preservesPitch' in ext) ext.preservesPitch = preservePitch;
    if ('webkitPreservesPitch' in ext) ext.webkitPreservesPitch = preservePitch;
  } catch {
    // Ignore unsupported pitch-lock error on Safari/iOS
  }
}

export type AspectRatioOption =
  | 'original'
  | '16:9'
  | '9:16'
  | '1:1'
  | '4:3'
  | '3:4'
  | '21:9'
  | '2.35:1'
  | '1.85:1'
  | '2:1'
  | '5.8"';
export type PreviewQualityOption = 'full' | 'half' | 'quarter';

export const ASPECT_RATIO_PRESETS: Array<{
  id: AspectRatioOption;
  label: string;
  badge: string;
}> = [
  { id: 'original', label: 'Tỉ lệ gốc', badge: 'Gốc' },
  { id: '16:9', label: '16:9 (YouTube / Màn hình ngang)', badge: 'HD' },
  { id: '9:16', label: '9:16 (TikTok / Shorts / Reels)', badge: 'Viral' },
  { id: '1:1', label: '1:1 (Vuông Instagram / FB)', badge: 'Square' },
  { id: '4:3', label: '4:3 (TV Cổ điển / IMAX)', badge: 'Classic' },
  { id: '3:4', label: '3:4 (Chân dung Xiaohongshu)', badge: 'Portrait' },
  { id: '21:9', label: '21:9 (Điện ảnh UltraWide)', badge: 'Cinema' },
  { id: '2.35:1', label: '2.35:1 (Anamorphic Widescreen)', badge: 'Scope' },
  { id: '1.85:1', label: '1.85:1 (Phim chiếu rạp Hollywood)', badge: 'Flat' },
  { id: '2:1', label: '2:1 (Netflix Univisium)', badge: 'Stream' },
  { id: '5.8"', label: '5.8" (Toàn màn hình iPhone)', badge: 'Mobile' },
];

interface VideoPreviewCanvasProps {
  isMobile?: boolean;
  hideTopBar?: boolean;
  hideBottomControls?: boolean;
  playheadSec: number;
  totalDurationSec: number;
  fps: number;
  isPlaying: boolean;
  playbackRate?: number;
  onPlaybackRateChange?: (rate: number) => void;
  aspectRatio: AspectRatioOption;
  previewQuality?: PreviewQualityOption;
  proxyEnabled?: boolean;
  selectedClipId?: string | null;
  selectedClip?: TimelineClip | null;
  activeVideoClip?: TimelineClip;
  prevVideoClip?: TimelineClip;
  nextVideoClip?: TimelineClip;
  activeSubtitleClip?: TimelineClip;
  activeAudioClip?: TimelineClip;
  activeOverlayClip?: TimelineClip;
  activeClipsAtPlayhead?: TimelineClip[];
  allClips?: TimelineClip[];
  videoTrackHidden?: boolean;
  videoTrackMuted?: boolean;
  textTrackHidden?: boolean;
  overlayTrackHidden?: boolean;
  audioTrackMuted?: boolean;
  trackMutedMap?: Record<number, boolean>;
  trackHiddenMap?: Record<number, boolean>;
  soloTrackIdx?: number | null;
  globalAdjustments?: GlobalAdjustmentLayer;
  blurredPadding916?: boolean;
  onTogglePlay: () => void;
  onStepFrame: (deltaFrames: number) => void;
  onSeekPlayhead?: (sec: number) => void;
  onJumpToTimecode?: (sec: number) => void;
  onAspectRatioChange: (ratio: AspectRatioOption) => void;
  onDetectedClipDimensions?: (
    clipId: string,
    width: number,
    height: number,
    detectedRatio: AspectRatioOption
  ) => void;
  onPreviewQualityChange?: (quality: PreviewQualityOption) => void;
  onSelectClipFromCanvas?: (clipId: string) => void;
  onUpdateClipPosition?: (posX: number, posY: number) => void;
  onDirectTransformChange?: (
    posX: number,
    posY: number,
    scale?: number,
    rotation?: number,
    flipH?: boolean,
    flipV?: boolean
  ) => void;
  onUpdateSpecificClipTransform?: (
    clipId: string,
    posX: number,
    posY: number,
    scale?: number,
    rotation?: number,
    flipH?: boolean,
    flipV?: boolean
  ) => void;
  onCanvasDragStart?: () => void;
  onExportStillFrame?: () => void;
  onUpdateClipText?: (clipId: string, newText: string, newSubText?: string) => void;
  onSplitAtPlayhead?: () => void;
  onDeleteSelected?: () => void;
  onQuickFlipH?: () => void;
  onQuickFlipV?: () => void;
  onQuickRotate90?: () => void;
  onQuickAddText?: () => void;
  onQuickAddSticker?: (badgeIcon?: string, label?: string) => void;
  onOpenTextEditor?: (clipId: string) => void;
  language?: 'vi' | 'en';
  canvasRefExternal?: React.RefObject<HTMLCanvasElement | null>;
  exportDimensionsOverride?: { width: number; height: number } | null;
  previewMode?: PreviewMode;
  sourcePreviewMedia?: SourcePreviewMedia | null;
  onExitSourcePreview?: () => void;
  themeMode?: 'dark' | 'light';
  isCropMode?: boolean;
  onToggleCropMode?: (next?: boolean) => void;
  onUpdateClipCrop?: (
    clipId: string,
    crop: {
      cropLeft: number;
      cropTop: number;
      cropRight: number;
      cropBottom: number;
      cropAspectPreset?: InteractiveCropAspectPreset;
    }
  ) => void;
  onMediaLoadError?: (clipId: string, clipName: string) => void;
}

export const VideoPreviewCanvas: React.FC<VideoPreviewCanvasProps> = ({
  isMobile = false,
  hideTopBar = false,
  hideBottomControls = false,
  playheadSec,
  totalDurationSec,
  fps,
  isPlaying,
  playbackRate,
  onPlaybackRateChange,
  aspectRatio,
  previewQuality = 'full',
  proxyEnabled = false,
  selectedClipId,
  selectedClip,
  activeVideoClip: activeVideoClipProp,
  prevVideoClip,
  nextVideoClip,
  activeSubtitleClip: activeSubtitleClipProp,
  activeAudioClip,
  activeOverlayClip: activeOverlayClipProp,
  activeClipsAtPlayhead: activeClipsAtPlayheadProp = [],
  allClips = [],
  videoTrackHidden = false,
  videoTrackMuted = false,
  textTrackHidden = false,
  overlayTrackHidden = false,
  audioTrackMuted = false,
  trackMutedMap,
  trackHiddenMap,
  soloTrackIdx = null,
  globalAdjustments,
  blurredPadding916 = false,
  onTogglePlay,
  onStepFrame,
  onSeekPlayhead,
  onJumpToTimecode,
  onAspectRatioChange,
  onDetectedClipDimensions,
  onPreviewQualityChange,
  onSelectClipFromCanvas,
  onUpdateClipPosition,
  onDirectTransformChange,
  onUpdateSpecificClipTransform,
  onCanvasDragStart,
  onExportStillFrame,
  onUpdateClipText,
  onSplitAtPlayhead,
  onDeleteSelected,
  onQuickFlipH,
  onQuickFlipV,
  onQuickRotate90,
  onQuickAddText,
  onQuickAddSticker,
  onOpenTextEditor,
  language = 'vi',
  canvasRefExternal,
  exportDimensionsOverride = null,
  previewMode = 'TIMELINE',
  sourcePreviewMedia = null,
  onExitSourcePreview,
  themeMode = 'dark',
  isCropMode: isCropModeProp,
  onToggleCropMode,
  onUpdateClipCrop,
  onMediaLoadError,
}) => {
  const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = canvasRefExternal || internalCanvasRef;

  // Hold the final frame at the end of the timeline ([lastClipEnd - 0.08, lastClipEnd + 0.08])
  // when no later visual clip exists, preventing a black gap screen when playback finishes.
  const endHoldResolution = useMemo(() => {
    if (activeVideoClipProp && activeClipsAtPlayheadProp.length > 0) {
      return null;
    }
    return resolveHoldLastFrameClipAtPlayhead(allClips, playheadSec);
  }, [activeVideoClipProp, activeClipsAtPlayheadProp.length, allClips, playheadSec]);

  const activeVideoClip = activeVideoClipProp ?? endHoldResolution?.videoClip;
  const activeOverlayClip = activeOverlayClipProp ?? endHoldResolution?.overlayClip;
  const activeSubtitleClip = activeSubtitleClipProp ?? endHoldResolution?.subtitleClip;
  const activeClipsAtPlayhead =
    activeClipsAtPlayheadProp.length > 0
      ? activeClipsAtPlayheadProp
      : endHoldResolution?.activeClips ?? activeClipsAtPlayheadProp;
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const nextVideoElRef = useRef<HTMLVideoElement | null>(null);
  const pipVideoElRef = useRef<HTMLVideoElement | null>(null);
  const extraPipVideoMapRef = useRef<Map<string, { el: HTMLVideoElement; url: string }>>(new Map());
  const slowMoPreviewTrailRef = useRef<{ clipId: string; canvas: HTMLCanvasElement } | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const [canvasContextMenu, setCanvasContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [flagTick, setFlagTick] = useState(0);
  const [vfx3dLoadTick, setVfx3dLoadTick] = useState(0);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasFrameRef = useRef<HTMLDivElement | null>(null);
  const wipeCleanupRef = useRef<(() => void) | null>(null);
  const canvasItemsBoundsRef = useRef<
    Array<{
      clipId: string;
      x: number;
      y: number;
      w: number;
      h: number;
      origPosX: number;
      origPosY: number;
      origScale: number;
    }>
  >([]);
  const overlayBoundsRef = useRef<{
    clipId: string;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const overlayBoundsListRef = useRef<
    Array<{
      clipId: string;
      x: number;
      y: number;
      w: number;
      h: number;
      origPosX: number;
      origPosY: number;
      origScale: number;
    }>
  >([]);

  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 640, h: 360 });
  const [loadedUrl, setLoadedUrl] = useState<string>('');
  const [loadedNextUrl, setLoadedNextUrl] = useState<string>('');
  const [loadedPipUrl, setLoadedPipUrl] = useState<string>('');
  const [loadedAudioUrl, setLoadedAudioUrl] = useState<string>('');
  const loadedUrlRef = useRef<string>('');
  const loadedPipUrlRef = useRef<string>('');
  const activeOverlayClipRef = useRef<TimelineClip | undefined>(activeOverlayClip);
  loadedUrlRef.current = loadedUrl;
  loadedPipUrlRef.current = loadedPipUrl;
  activeOverlayClipRef.current = activeOverlayClip;
  const outgoingClipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outgoingClipIdRef = useRef<string>('');
  const outgoingClipIsRawRef = useRef<boolean>(false);
  const currentClipIdRef = useRef<string>('');
  const [showRatioMenu, setShowRatioMenu] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showPlayerMenu, setShowPlayerMenu] = useState(false);
  const [showZoomMenu, setShowZoomMenu] = useState(false);

  // CapCut PC Player Overlays & Zoom
  const [showSafeArea, setShowSafeArea] = useState(false);
  const [showGridOverlay, setShowGridOverlay] = useState(false);
  const [showBeforeAfterSplit, setShowBeforeAfterSplit] = useState(false);
  const [splitComparePercent, setSplitComparePercent] = useState(50);
  const [showScopes, setShowScopes] = useState(false);
  const [internalMonitorSpeed, setInternalMonitorSpeed] = useState<0.5 | 1 | 1.5 | 2>(1);
  const monitorSpeed: number =
    playbackRate !== undefined && Number.isFinite(playbackRate) && playbackRate > 0
      ? Math.max(0.25, Math.min(4.0, playbackRate))
      : internalMonitorSpeed;

  useEffect(() => {
    if (
      playbackRate === 0.5 ||
      playbackRate === 1 ||
      playbackRate === 1.5 ||
      playbackRate === 2
    ) {
      setInternalMonitorSpeed(playbackRate);
    }
  }, [playbackRate]);

  const zoomMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const qualityMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const ratioMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const playerMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const desiredVideoRateRef = useRef<{ rate: number; preservePitch: boolean }>({
    rate: 1,
    preservePitch: true,
  });
  const prevPlayheadSecRef = useRef<number>(playheadSec);
  const mainScrubControllerRef = useRef(createScrubSeekController(140, 0.02));
  const pendingNextVideoSeekRef = useRef<number | null>(null);
  const pendingPipVideoSeekRef = useRef<number | null>(null);
  const activeScrubUntilMsRef = useRef<number>(0);
  const scrubPumpRafRef = useRef<number | null>(null);
  const latestScrubSecRef = useRef<number>(playheadSec);
  const liveScrubSecRef = useRef<number | null>(null);
  const scrubRenderBusyRef = useRef<boolean>(false);
  const scrubCatchupRafRef = useRef<number | null>(null);
  const scrubTimecodeElRef = useRef<HTMLSpanElement | null>(null);
  const sourceVideoElRef = useRef<HTMLVideoElement | null>(null);
  const sourceAudioElRef = useRef<HTMLAudioElement | null>(null);
  const [sourceCurrentSec, setSourceCurrentSec] = useState(0);
  const [sourceDurationSec, setSourceDurationSec] = useState(0);
  const [isSourcePlaying, setIsSourcePlaying] = useState(false);
  const [isPreviewFullscreen, setIsPreviewFullscreen] = useState(false);
  const [fsControlsVisible, setFsControlsVisible] = useState(true);
  const fsControlsVisibleRef = useRef(true);
  fsControlsVisibleRef.current = fsControlsVisible;
  const fsHideTimerRef = useRef<number | null>(null);
  const viewportPresetRef = useRef<ViewportTransformState['preset']>('fit');

  const clearFsHideTimer = () => {
    if (fsHideTimerRef.current !== null) {
      window.clearTimeout(fsHideTimerRef.current);
      fsHideTimerRef.current = null;
    }
  };

  const wakeFullscreenControls = (playingOverride?: boolean) => {
    setFsControlsVisible(true);
    clearFsHideTimer();
    const activePlay = playingOverride !== undefined ? playingOverride : isPlaying;
    if (isPreviewFullscreen && activePlay) {
      fsHideTimerRef.current = window.setTimeout(() => {
        setFsControlsVisible(false);
      }, 3500);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      const el = previewContainerRef.current;
      const fsEl = document.fullscreenElement;
      const active = Boolean(
        fsEl && el && (fsEl === el || el.contains(fsEl) || fsEl === document.documentElement)
      );
      setIsPreviewFullscreen(active);
      if (!active) {
        clearFsHideTimer();
        setFsControlsVisible(true);
      }
    };
    onFsChange();
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      clearFsHideTimer();
    };
  }, []);

  useEffect(() => {
    if (!isPreviewFullscreen || !isPlaying) {
      clearFsHideTimer();
      setFsControlsVisible(true);
      return;
    }
    setFsControlsVisible(true);
    clearFsHideTimer();
    fsHideTimerRef.current = window.setTimeout(() => {
      setFsControlsVisible(false);
    }, 3500);
    return () => clearFsHideTimer();
  }, [isPreviewFullscreen, isPlaying]);
  const [isEditingTimecode, setIsEditingTimecode] = useState(false);
  const [timecodeInputVal, setTimecodeInputVal] = useState('');

  useEffect(() => {
    if (!showZoomMenu && !showQualityMenu && !showRatioMenu && !showPlayerMenu && !canvasContextMenu && !isEditingTimecode) return;
    const closeAllPopovers = () => {
      setShowZoomMenu(false);
      setShowQualityMenu(false);
      setShowRatioMenu(false);
      setShowPlayerMenu(false);
      setCanvasContextMenu(null);
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const inZoom = zoomMenuContainerRef.current?.contains(target);
      const inQuality = qualityMenuContainerRef.current?.contains(target);
      const inRatio = ratioMenuContainerRef.current?.contains(target);
      const inPlayer = playerMenuContainerRef.current?.contains(target);
      if (!inZoom && !inQuality && !inRatio && !inPlayer) {
        closeAllPopovers();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAllPopovers();
        setIsEditingTimecode(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showZoomMenu, showQualityMenu, showRatioMenu, showPlayerMenu, canvasContextMenu, isEditingTimecode]);
  const [shuttleHudText, setShuttleHudText] = useState<string | null>(null);
  const shuttleHudTimerRef = useRef<number | null>(null);
  const flashShuttleHud = (label: string) => {
    setShuttleHudText(label);
    if (shuttleHudTimerRef.current) window.clearTimeout(shuttleHudTimerRef.current);
    shuttleHudTimerRef.current = window.setTimeout(() => {
      setShuttleHudText(null);
      shuttleHudTimerRef.current = null;
    }, 1100);
  };
  useEffect(() => {
    return () => {
      if (shuttleHudTimerRef.current) window.clearTimeout(shuttleHudTimerRef.current);
    };
  }, []);
  const scopeSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastCanvasDragAtMsRef = useRef<number>(0);
  const scopeBarElsRef = useRef<Array<HTMLDivElement | null>>([]);
  const scopeIreLabelRef = useRef<HTMLSpanElement | null>(null);
  const [viewportState, setViewportState] = useState<ViewportTransformState>(DEFAULT_VIEWPORT_TRANSFORM);
  const [isSpacePanHeld, setIsSpacePanHeld] = useState(false);
  const isSpacePanHeldRef = useRef(false);
  const [isPanningViewport, setIsPanningViewport] = useState(false);
  const viewportPanDragRef = useRef<{
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);
  const [internalCropMode, setInternalCropMode] = useState(false);
  const effectiveCropMode = typeof isCropModeProp === 'boolean' ? isCropModeProp : internalCropMode;
  const toggleCropMode = (next?: boolean) => {
    const targetVal = typeof next === 'boolean' ? next : !effectiveCropMode;
    if (onToggleCropMode) {
      onToggleCropMode(targetVal);
    } else {
      setInternalCropMode(targetVal);
    }
  };
  const [cropAspectPreset, setCropAspectPreset] = useState<InteractiveCropAspectPreset>('free');
  const [liveCropRect, setLiveCropRect] = useState<InteractiveCropRect | null>(null);
  const [cropDragState, setCropDragState] = useState<{
    clipId: string;
    handle: InteractiveCropDragHandle;
    startX: number;
    startY: number;
    startCrop: InteractiveCropRect;
    layerBoxWidthPx: number;
    layerBoxHeightPx: number;
    layerWidthPx: number;
    layerHeightPx: number;
    aspectPreset: InteractiveCropAspectPreset;
  } | null>(null);
  const [showCanvasBoundingBox, setShowCanvasBoundingBox] = useState(false);
  const [draggingCanvasObj, setDraggingCanvasObj] = useState<{
    clipId: string;
    mode: 'move' | 'resize' | 'rotate';
    handle?: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
    startX: number;
    startY: number;
    origPosX: number;
    origPosY: number;
    origScale: number;
    origRotation?: number;
  } | null>(null);
  const [liveDragTransform, setLiveDragTransform] = useState<{
    clipId: string;
    posX: number;
    posY: number;
    scale: number;
    rotation?: number;
  } | null>(null);
  const pendingDragTransformRef = useRef<{
    clipId: string;
    posX: number;
    posY: number;
    scale: number;
    rotation?: number;
  } | null>(null);
  const lastAutoDetectedUrlRef = useRef<string>('');
  const dragRafIdRef = useRef<number | null>(null);
  const bgCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCacheKeyRef = useRef<string>('');
  const lastValidVideoFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastValidVideoUrlRef = useRef<string>('');
  const mediaThumbImageCacheRef = useRef<Record<string, HTMLImageElement>>({});
  const [videoFrameReadyTick, setVideoFrameReadyTick] = useState(0);
  const [fontLoadTick, setFontLoadTick] = useState(0);

  useEffect(() => {
    void ensureStudioFontsLoaded().then(() => {
      setFontLoadTick((t) => (t + 1) % 100000);
    });
    const fontsApi = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fontsApi || !fontsApi.addEventListener) return;
    const onFontsLoaded = () => setFontLoadTick((t) => (t + 1) % 100000);
    fontsApi.addEventListener('loadingdone', onFontsLoaded);
    return () => {
      fontsApi.removeEventListener('loadingdone', onFontsLoaded);
    };
  }, []);
  const [showCenterCrosshair, setShowCenterCrosshair] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });
  const [isSnappedToFrame, setIsSnappedToFrame] = useState(false);
  const snapFlashTimerRef = useRef<number | null>(null);

  const allActiveTrackIndices = useMemo(
    () =>
      Array.from(
        new Set([
          0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
          ...(allClips || []).map((c) => c.trackIndex),
          ...Object.keys(trackMutedMap || {}).map(Number).filter(Number.isFinite),
        ])
      ),
    [allClips, trackMutedMap]
  );

  const effectiveTrackMutedMap = computeClipSoloEffectiveMutedTracks(
    {
      0: Boolean(videoTrackMuted),
      1: Boolean(audioTrackMuted),
      ...(trackMutedMap || {}),
    },
    soloTrackIdx,
    allActiveTrackIndices
  );

  const getOrLoadMediaImage = (
    url?: string,
    onLoadedDims?: (naturalWidth: number, naturalHeight: number) => void
  ): HTMLImageElement | null => {
    if (!url) return null;
    const cached = mediaThumbImageCacheRef.current[url];
    if (cached) {
      if (cached.complete && cached.naturalWidth > 0) {
        onLoadedDims?.(cached.naturalWidth, cached.naturalHeight);
        return cached;
      }
      return null;
    }
    const img = new Image();
    const isExternalHttp =
      (url.startsWith('http://') || url.startsWith('https://')) &&
      (typeof window === 'undefined' || !url.startsWith(window.location.origin));
    if (isExternalHttp) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (img.naturalWidth > 0) {
        onLoadedDims?.(img.naturalWidth, img.naturalHeight);
      }
      setVideoFrameReadyTick((t) => t + 1);
    };
    img.onerror = () => {
      if (img.crossOrigin) {
        img.removeAttribute('crossorigin');
        img.src = url;
      }
    };
    img.src = url;
    const cacheKeys = Object.keys(mediaThumbImageCacheRef.current);
    if (cacheKeys.length >= MAX_PREVIEW_IMAGE_CACHE) {
      delete mediaThumbImageCacheRef.current[cacheKeys[0]];
    }
    mediaThumbImageCacheRef.current[url] = img;
    if (img.complete && img.naturalWidth > 0) {
      onLoadedDims?.(img.naturalWidth, img.naturalHeight);
      return img;
    }
    return null;
  };

  const triggerSnapFrameFeedback = (active: boolean) => {
    setIsSnappedToFrame(active);
    if (snapFlashTimerRef.current) {
      window.clearTimeout(snapFlashTimerRef.current);
      snapFlashTimerRef.current = null;
    }
    if (active) {
      snapFlashTimerRef.current = window.setTimeout(() => {
        setIsSnappedToFrame(false);
      }, 1500);
    }
  };

  useEffect(() => {
    return () => {
      if (snapFlashTimerRef.current) {
        window.clearTimeout(snapFlashTimerRef.current);
        snapFlashTimerRef.current = null;
      }
      disposeVfx3dInstancesForSurface('preview');
    };
  }, []);

  // Hide the canvas scale/resize bounding box when no clip is selected
  useEffect(() => {
    if (!selectedClipId) {
      setShowCanvasBoundingBox(false);
      setIsSnappedToFrame(false);
    }
  }, [selectedClipId]);

  // Close canvas bounding box & handles when clicking/tapping outside the canvas stage (e.g. timeline, toolbar, inspector)
  useEffect(() => {
    if (!showCanvasBoundingBox) return;
    const handleOutsidePointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (stageRef.current && target && !stageRef.current.contains(target)) {
        setShowCanvasBoundingBox(false);
      }
    };
    window.addEventListener('mousedown', handleOutsidePointer, true);
    window.addEventListener('touchstart', handleOutsidePointer, true);
    return () => {
      window.removeEventListener('mousedown', handleOutsidePointer, true);
      window.removeEventListener('touchstart', handleOutsidePointer, true);
    };
  }, [showCanvasBoundingBox]);

  // Observe stage container size to lock exact aspect ratio without stretching on maximize/fullscreen
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setStageSize((prev) =>
          Math.abs(prev.w - rect.width) > 0.5 || Math.abs(prev.h - rect.height) > 0.5
            ? { w: rect.width, h: rect.height }
            : prev
        );
      }
    };
    updateSize();
    const rafId = requestAnimationFrame(updateSize);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 20 && entry.contentRect.height > 20) {
        const { width, height } = entry.contentRect;
        setStageSize((prev) =>
          Math.abs(prev.w - width) > 0.5 || Math.abs(prev.h - height) > 0.5
            ? { w: width, h: height }
            : prev
        );
      } else {
        updateSize();
      }
    });
    observer.observe(el);
    let fsResizeRafId: number | null = null;
    const handleFsOrResize = () => {
      updateSize();
      if (fsResizeRafId !== null) cancelAnimationFrame(fsResizeRafId);
      fsResizeRafId = requestAnimationFrame(updateSize);
    };
    window.addEventListener('resize', handleFsOrResize);
    document.addEventListener('fullscreenchange', handleFsOrResize);
    return () => {
      cancelAnimationFrame(rafId);
      if (fsResizeRafId !== null) cancelAnimationFrame(fsResizeRafId);
      observer.disconnect();
      window.removeEventListener('resize', handleFsOrResize);
      document.removeEventListener('fullscreenchange', handleFsOrResize);
    };
  }, []);

  // Snapshot outgoing clip frame whenever activeVideoClip.id changes across a concat seam
  useEffect(() => {
    const newId = activeVideoClip?.id || '';
    if (newId && currentClipIdRef.current && currentClipIdRef.current !== newId) {
      const hasRawFrame = Boolean(
        lastValidVideoFrameCanvasRef.current &&
          lastValidVideoUrlRef.current &&
          lastValidVideoFrameCanvasRef.current.width > 0
      );
      const srcCanvas = hasRawFrame ? lastValidVideoFrameCanvasRef.current : bgCacheCanvasRef.current;
      if (srcCanvas && srcCanvas.width > 0 && srcCanvas.height > 0) {
        if (!outgoingClipCanvasRef.current) {
          outgoingClipCanvasRef.current = document.createElement('canvas');
        }
        const outC = outgoingClipCanvasRef.current;
        outC.width = srcCanvas.width;
        outC.height = srcCanvas.height;
        const oCtx = outC.getContext('2d');
        if (oCtx) {
          oCtx.drawImage(srcCanvas, 0, 0);
          outgoingClipIdRef.current = currentClipIdRef.current;
          outgoingClipIsRawRef.current = hasRawFrame;
        }
      }
    }
    if (newId) {
      currentClipIdRef.current = newId;
    }
  }, [activeVideoClip?.id]);

  // Sync offscreen <video> element with real uploaded video blob URL
  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    const isImageClip = isImageMediaClip(activeVideoClip);
    const url = isImageClip ? '' : activeVideoClip?.mediaUrl || '';
    if (url !== loadedUrl) {
      setLoadedUrl(url);
      const safeVidUrl = toSafeMediaUrl(url);
      if (safeVidUrl) {
        if (safeVidUrl.startsWith('blob:') || safeVidUrl.startsWith('data:')) {
          vid.removeAttribute('crossorigin');
        } else {
          vid.crossOrigin = 'anonymous';
        }
        vid.preload = 'auto';
        vid.src = safeVidUrl;
        vid.load();
      } else {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      }
    }
  }, [activeVideoClip, loadedUrl]);

  // Pre-buffer upcoming nextVideoClip on Track 0 for zero-latency concat cuts
  useEffect(() => {
    const nextVid = nextVideoElRef.current;
    if (!nextVid) return;
    const isImageClip = isImageMediaClip(nextVideoClip);
    const nextUrl = isImageClip ? '' : nextVideoClip?.mediaUrl || '';
    if (nextUrl !== loadedNextUrl) {
      setLoadedNextUrl(nextUrl);
      const safeNextUrl = toSafeMediaUrl(nextUrl);
      if (safeNextUrl) {
        if (safeNextUrl.startsWith('blob:') || safeNextUrl.startsWith('data:')) {
          nextVid.removeAttribute('crossorigin');
        } else {
          nextVid.crossOrigin = 'anonymous';
        }
        nextVid.preload = 'auto';
        nextVid.muted = true;
        nextVid.src = safeNextUrl;
        nextVid.load();
      } else {
        nextVid.pause();
        nextVid.removeAttribute('src');
        nextVid.load();
      }
    }
    if (nextUrl && nextVideoClip && nextVid.readyState >= 1 && !nextVid.seeking) {
      const targetIn = Math.max(0, nextVideoClip.sourceIn || 0);
      if (Math.abs(nextVid.currentTime - targetIn) > 0.08) {
        try {
          nextVid.currentTime = targetIn;
        } catch {
          // Ignore seek before metadata ready
        }
      }
    }
  }, [nextVideoClip, loadedNextUrl]);

  // Sync dedicated <video> element for PIP Overlay Track (trackIndex >= 3)
  useEffect(() => {
    const pipVid = pipVideoElRef.current;
    if (!pipVid) return;
    const isImageOverlay = isImageMediaClip(activeOverlayClip);
    const pipUrl = isImageOverlay ? '' : activeOverlayClip?.mediaUrl || '';
    if (pipUrl !== loadedPipUrl) {
      setLoadedPipUrl(pipUrl);
      const safePipUrl = toSafeMediaUrl(pipUrl);
      if (safePipUrl) {
        if (safePipUrl.startsWith('blob:') || safePipUrl.startsWith('data:')) {
          pipVid.removeAttribute('crossorigin');
        } else {
          pipVid.crossOrigin = 'anonymous';
        }
        pipVid.preload = 'auto';
        pipVid.src = safePipUrl;
        pipVid.load();
      } else {
        pipVid.pause();
        pipVid.removeAttribute('src');
        pipVid.load();
      }
    }
    const isOverlayClipHidden = Boolean(
      activeOverlayClip &&
        (trackHiddenMap ? trackHiddenMap[activeOverlayClip.trackIndex] : overlayTrackHidden)
    );
    if (!pipUrl || !activeOverlayClip || isOverlayClipHidden || activeOverlayClip.disabled) {
      if (!pipVid.paused) pipVid.pause();
      return;
    }
    const pipElapsed = Math.min(
      Math.max(0, playheadSec - activeOverlayClip.startTime),
      Math.max(0, activeOverlayClip.duration - 0.016)
    );
    const { targetMediaTime: pipTargetTime, instantaneousRate: pipSpd } =
      sampleSourceTimeWithSpeedCurve(activeOverlayClip, pipElapsed);
    applySafeMediaPlaybackRate(
      pipVid,
      (pipSpd || 1) * monitorSpeed,
      activeOverlayClip.keepPitch !== false
    );
    const pipVol = Math.max(0, Math.min(1, (activeOverlayClip.volume ?? 100) / 100));
    const isPipTrackMuted = trackMutedMap
      ? Boolean(trackMutedMap[activeOverlayClip.trackIndex])
      : Boolean(videoTrackMuted);
    pipVid.muted = Boolean(isPipTrackMuted || activeOverlayClip.muted || pipVol <= 0.001);
    pipVid.volume = pipVol;
    const pipTol = isPlaying ? Math.max(0.45, 0.35 * monitorSpeed) : 0.08;
    if (!pipVid.seeking && Math.abs(pipVid.currentTime - pipTargetTime) > pipTol) {
      try {
        pipVid.currentTime = pipTargetTime;
      } catch {
        // Ignore seek error
      }
    }
    if (isPlaying && pipVid.paused) {
      pipVid.play().catch(() => {});
    } else if (!isPlaying && !pipVid.paused) {
      pipVid.pause();
    }
  }, [playheadSec, isPlaying, activeOverlayClip, overlayTrackHidden, trackHiddenMap, trackMutedMap, videoTrackMuted, loadedPipUrl, monitorSpeed]);

  // Sync extra offscreen <video> elements when multiple Track 3+ PIP overlays are active simultaneously
  useEffect(() => {
    const isRealPipItem = (c: TimelineClip) =>
      c.trackIndex >= 3 &&
      !c.disabled &&
      !(trackHiddenMap ? trackHiddenMap[c.trackIndex] : overlayTrackHidden) &&
      c.id !== activeVideoClip?.id &&
      c.id !== activeOverlayClip?.id &&
      !c.motifConfig &&
      !c.vfx3dConfig &&
      !isAudioTimelineClip(c) &&
      !isAudioTimelineTrackIndex(c.trackIndex) &&
      !c.id.startsWith('tts-aud-') &&
      !c.subtitleText &&
      !c.stickerEmoji &&
      !isImageMediaClip(c) &&
      Boolean(c.mediaUrl) &&
      !/\.(mp3|wav|m4a|aac|ogg|opus)$/i.test(c.filePath || c.name || '');

    const extraPipClips = activeClipsAtPlayhead.filter(isRealPipItem);
    const activeIds = new Set(extraPipClips.map((c) => c.id));
    const map = extraPipVideoMapRef.current;

    for (const [id, entry] of Array.from(map.entries())) {
      if (!activeIds.has(id)) {
        try {
          entry.el.pause();
          entry.el.removeAttribute('src');
          entry.el.load();
        } catch {
          // Ignore cleanup errors
        }
        map.delete(id);
      }
    }

    for (const clip of extraPipClips) {
      const safeUrl = toSafeMediaUrl(clip.mediaUrl || '');
      if (!safeUrl) continue;
      let entry = map.get(clip.id);
      if (!entry) {
        const el = document.createElement('video');
        el.playsInline = true;
        el.preload = 'auto';
        el.onloadeddata = () => setVideoFrameReadyTick((t) => (t + 1) % 1000000);
        entry = { el, url: '' };
        map.set(clip.id, entry);
      }
      if (entry.url !== safeUrl) {
        entry.url = safeUrl;
        if (safeUrl.startsWith('blob:') || safeUrl.startsWith('data:')) {
          entry.el.removeAttribute('crossorigin');
        } else {
          entry.el.crossOrigin = 'anonymous';
        }
        entry.el.src = safeUrl;
        entry.el.load();
      }
      const elapsed = Math.min(
        Math.max(0, playheadSec - clip.startTime),
        Math.max(0, clip.duration - 0.016)
      );
      const videoSampleElapsed = computeTransitionPreRollSampleOffset(clip, elapsed);
      const { targetMediaTime, instantaneousRate } = sampleSourceTimeWithSpeedCurve(
        clip,
        videoSampleElapsed
      );
      applySafeMediaPlaybackRate(entry.el, (instantaneousRate || 1) * monitorSpeed, clip.keepPitch !== false);
      const vol = Math.max(0, Math.min(1, (clip.volume ?? 100) / 100));
      const trMuted = trackMutedMap ? Boolean(trackMutedMap[clip.trackIndex]) : Boolean(videoTrackMuted);
      entry.el.muted = Boolean(trMuted || clip.muted || vol <= 0.001);
      entry.el.volume = vol;
      const tol = isPlaying ? Math.max(0.45, 0.35 * monitorSpeed) : 0.08;
      if (!entry.el.seeking && Math.abs(entry.el.currentTime - targetMediaTime) > tol) {
        try {
          entry.el.currentTime = targetMediaTime;
        } catch {
          // Ignore seek errors
        }
      }
      if (isPlaying && entry.el.paused && previewMode !== 'SOURCE') {
        entry.el.play().catch(() => {});
      } else if ((!isPlaying || previewMode === 'SOURCE') && !entry.el.paused) {
        entry.el.pause();
      }
    }
  }, [activeClipsAtPlayhead, activeVideoClip?.id, activeOverlayClip?.id, playheadSec, isPlaying, overlayTrackHidden, trackHiddenMap, trackMutedMap, videoTrackMuted, monitorSpeed, previewMode]);

  useEffect(() => {
    return () => {
      for (const [, entry] of extraPipVideoMapRef.current.entries()) {
        try {
          entry.el.pause();
          entry.el.removeAttribute('src');
          entry.el.load();
        } catch {
          // Ignore cleanup errors
        }
      }
      extraPipVideoMapRef.current.clear();
    };
  }, []);

  // Preload and cache active clip thumbnail or image mediaUrl immediately and report image dimensions
  useEffect(() => {
    if (activeVideoClip?.thumbnailUrl) {
      getOrLoadMediaImage(activeVideoClip.thumbnailUrl);
    }
    if (activeVideoClip && isImageMediaClip(activeVideoClip) && activeVideoClip.mediaUrl) {
      const targetUrl = activeVideoClip.mediaUrl;
      getOrLoadMediaImage(targetUrl, (natW, natH) => {
        if (natW > 0 && natH > 0 && lastAutoDetectedUrlRef.current !== targetUrl) {
          lastAutoDetectedUrlRef.current = targetUrl;
          const detected = detectAspectRatioFromDimensions(natW, natH) as AspectRatioOption;
          onDetectedClipDimensions?.(activeVideoClip.id, natW, natH, detected);
        }
      });
    }
  }, [activeVideoClip, onDetectedClipDimensions]);

  // Direct decoupled scrubbing listener: dispatches latest video seek immediately on pointermove
  // with true frame-dropping when the previous WebGL2/2D frame is still rendering, zero blocking.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isSourceActive = previewMode === 'SOURCE' && Boolean(sourcePreviewMedia);

    const handleScrubEvent = (ev: Event) => {
      if (isPlaying || isSourceActive) return;
      const customEv = ev as CustomEvent<{ timeSec?: number; isScrubbing?: boolean }>;
      const targetPlayhead = customEv.detail?.timeSec;
      if (typeof targetPlayhead !== 'number' || !Number.isFinite(targetPlayhead)) return;
      latestScrubSecRef.current = targetPlayhead;
      if (scrubTimecodeElRef.current) {
        scrubTimecodeElRef.current.textContent = formatTimecode(targetPlayhead, fps);
      }

      const vid = videoElRef.current;
      const candidateClip =
        (allClips || []).find(
          (c) =>
            c.trackIndex === 0 &&
            !c.disabled &&
            targetPlayhead >= c.startTime - 0.005 &&
            targetPlayhead <= c.startTime + c.duration + 0.08
        ) ||
        (allClips || []).find(
          (c) =>
            (c.trackIndex === 3 || c.trackIndex === 4 || c.trackIndex === 5 || c.trackIndex === 15 || c.trackIndex === 16) &&
            !c.disabled &&
            Boolean(c.mediaUrl) &&
            !c.subtitleText &&
            !c.stickerEmoji &&
            !isAudioTimelineClip(c) &&
            targetPlayhead >= c.startTime - 0.005 &&
            targetPlayhead <= c.startTime + c.duration + 0.08
        ) ||
        activeVideoClip;

      if (candidateClip?.mediaUrl && !isImageMediaClip(candidateClip)) {
        const useMainVid =
          Boolean(vid && candidateClip.mediaUrl === loadedUrlRef.current && vid.readyState >= 1);
        const pipVid = pipVideoElRef.current;
        const curOverlayClip = activeOverlayClipRef.current;
        const usePipVid =
          !useMainVid &&
          Boolean(
            pipVid &&
              curOverlayClip &&
              candidateClip.id === curOverlayClip.id &&
              candidateClip.mediaUrl === loadedPipUrlRef.current &&
              pipVid.readyState >= 1
          );
        const extraEntry = !useMainVid && !usePipVid ? extraPipVideoMapRef.current.get(candidateClip.id) : undefined;
        const useExtraPipVid = Boolean(
          extraEntry &&
            extraEntry.url === candidateClip.mediaUrl &&
            extraEntry.el.readyState >= 1
        );
        const targetEl = useMainVid ? vid : usePipVid ? pipVid : useExtraPipVid ? extraEntry?.el || null : null;
        if (targetEl) {
          const clipElapsed = Math.min(
            Math.max(0, targetPlayhead - candidateClip.startTime),
            Math.max(0, candidateClip.duration - 0.01)
          );
          const { targetMediaTime: rawOffset } = sampleSourceTimeWithSpeedCurve(candidateClip, clipElapsed);
          const safeTarget = computeSafeVideoSeekTarget(rawOffset, targetEl.duration, 0.01);
          const nowMs = performance.now();
          if (usePipVid || useExtraPipVid) {
            if (!targetEl.seeking && Math.abs(targetEl.currentTime - safeTarget) > 0.03) {
              try {
                targetEl.currentTime = safeTarget;
              } catch {
                // Ignore seek errors
              }
            }
          } else {
            const decision = mainScrubControllerRef.current.requestSeek(
              safeTarget,
              targetEl.seeking,
              nowMs,
              targetEl.currentTime
            );
            if (decision.shouldSeekNow && decision.seekTargetSec !== null) {
              try {
                targetEl.currentTime = decision.seekTargetSec;
              } catch {
                // Ignore seek errors before metadata stabilizes
              }
            }
          }
        }
      }

      if (customEv.detail?.isScrubbing) {
        liveScrubSecRef.current = targetPlayhead;
        // Frame-dropping: if previous canvas/WebGL2 draw hasn't settled, skip intermediate tick
        if (!scrubRenderBusyRef.current) {
          scrubRenderBusyRef.current = true;
          React.startTransition(() => {
            setVideoFrameReadyTick((t) => (t + 1) % 1000000);
          });
        }
      } else {
        liveScrubSecRef.current = null;
        scrubRenderBusyRef.current = false;
        setVideoFrameReadyTick((t) => (t + 1) % 1000000);
      }
    };

    window.addEventListener('tdocut:scrub-playhead', handleScrubEvent);
    return () => {
      window.removeEventListener('tdocut:scrub-playhead', handleScrubEvent);
      if (scrubPumpRafRef.current !== null) {
        window.cancelAnimationFrame(scrubPumpRafRef.current);
        scrubPumpRafRef.current = null;
      }
      if (scrubCatchupRafRef.current !== null) {
        window.cancelAnimationFrame(scrubCatchupRafRef.current);
        scrubCatchupRafRef.current = null;
      }
    };
  }, [isPlaying, previewMode, sourcePreviewMedia, allClips, activeVideoClip, fps]);

  // Manage SOURCE Preview playback session (resets currentTime = 0 & autoplays on every selection nonce)
  useEffect(() => {
    const sVid = sourceVideoElRef.current;
    const sAud = sourceAudioElRef.current;
    const isSourceActive = previewMode === 'SOURCE' && Boolean(sourcePreviewMedia);

    if (!isSourceActive || !sourcePreviewMedia) {
      if (sVid) {
        try {
          sVid.pause();
          sVid.currentTime = 0;
          if (sVid.hasAttribute('src')) {
            sVid.removeAttribute('src');
            sVid.load();
          }
        } catch {
          // Ignore
        }
      }
      if (sAud) {
        try {
          sAud.pause();
          sAud.currentTime = 0;
          if (sAud.hasAttribute('src')) {
            sAud.removeAttribute('src');
            sAud.load();
          }
        } catch {
          // Ignore
        }
      }
      setIsSourcePlaying(false);
      setSourceCurrentSec(0);
      return;
    }

    try {
      videoElRef.current?.pause();
      audioElRef.current?.pause();
      pipVideoElRef.current?.pause();
      for (const [, entry] of extraPipVideoMapRef.current.entries()) {
        entry.el.pause();
      }
    } catch {
      // Ignore
    }

    setSourceCurrentSec(0);
    setSourceDurationSec(Math.max(0.1, sourcePreviewMedia.duration || 0));

    if (sourcePreviewMedia.type === 'image') {
      setIsSourcePlaying(false);
      return;
    }

    const mediaUrl = sourcePreviewMedia.mediaUrl || '';
    if (sourcePreviewMedia.type === 'audio' && sAud) {
      if (mediaUrl) {
        if (sAud.src !== mediaUrl) {
          sAud.src = mediaUrl;
          sAud.load();
        }
        try {
          sAud.currentTime = 0;
        } catch {
          // Ignore before metadata
        }
        const p = sAud.play();
        setIsSourcePlaying(true);
        if (p) {
          p.catch(() => {
            setIsSourcePlaying(false);
          });
        }
      } else {
        setIsSourcePlaying(false);
      }
      return;
    }

    if (sourcePreviewMedia.type === 'video' && sVid) {
      if (mediaUrl) {
        if (sVid.src !== mediaUrl) {
          sVid.src = mediaUrl;
          sVid.load();
        }
        try {
          sVid.currentTime = 0;
        } catch {
          // Ignore before metadata
        }
        sVid.muted = false;
        const p = sVid.play();
        setIsSourcePlaying(true);
        if (p) {
          p.catch(() => {
            try {
              sVid.muted = true;
              sVid.play().catch(() => setIsSourcePlaying(false));
            } catch {
              setIsSourcePlaying(false);
            }
          });
        }
      } else {
        setIsSourcePlaying(false);
      }
    }
  }, [previewMode, sourcePreviewMedia?.id, sourcePreviewMedia?.triggerNonce, sourcePreviewMedia?.mediaUrl]);

  // Continuous 60-FPS video / PIP / 3D VFX / Motion Graphics / Animated Karaoke text frame repaint while playing
  const hasActiveAnimatedLayer =
    Boolean(activeOverlayClip?.mediaUrl && !isImageMediaClip(activeOverlayClip)) ||
    activeClipsAtPlayhead.some(
      (c) =>
        !c.disabled &&
        (Boolean(c.vfx3dConfig) ||
          Boolean(c.motifConfig) ||
          (Boolean(c.subtitleText) && needsLetterRendering(c)) ||
          (c.trackIndex >= 3 && Boolean(c.mediaUrl) && !isImageMediaClip(c)))
    );
  useEffect(() => {
    if (previewMode === 'SOURCE') return;
    if ((!isPlaying && !exportDimensionsOverride) || (!activeVideoClip?.mediaUrl && !hasActiveAnimatedLayer)) return;
    let rafId = 0;
    const loop = () => {
      setVideoFrameReadyTick((t) => (t + 1) % 1000000);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, exportDimensionsOverride, activeVideoClip?.mediaUrl, hasActiveAnimatedLayer, previewMode]);

  // Sync hidden <video> time, speed, and audio volume
  useEffect(() => {
    const vid = videoElRef.current;
    if (previewMode === 'SOURCE') {
      if (vid && !vid.paused) vid.pause();
      return;
    }
    if (!vid || !activeVideoClip?.mediaUrl || isImageMediaClip(activeVideoClip)) {
      prevPlayheadSecRef.current = playheadSec;
      return;
    }

    const clipElapsed = Math.min(
      Math.max(0, playheadSec - activeVideoClip.startTime),
      Math.max(0, activeVideoClip.duration - 0.01)
    );
    const isFrozen = Boolean(activeVideoClip.isFrozenFrame);
    const audioSampleElapsed = clipElapsed;
    const videoSampleElapsed = computeTransitionPreRollSampleOffset(activeVideoClip, clipElapsed);
    const { targetMediaTime: rawOffset } = sampleSourceTimeWithSpeedCurve(
      activeVideoClip,
      videoSampleElapsed
    );
    const { instantaneousRate: curvedBaseSpeed } = sampleSourceTimeWithSpeedCurve(
      activeVideoClip,
      audioSampleElapsed
    );

    const voiceFx = activeVideoClip.voiceEffect || activeVideoClip.voiceChanger || 'none';
    const voicePitchMult = voiceFx === 'chipmunk' ? 1.32 : voiceFx === 'deep' ? 0.82 : 1.0;
    const effectiveRate = Math.max(
      0.25,
      Math.min(4.0, (curvedBaseSpeed || 1) * voicePitchMult * monitorSpeed)
    );
    const preservePitch = activeVideoClip.keepPitch !== false && voiceFx === 'none';
    desiredVideoRateRef.current = { rate: effectiveRate, preservePitch };
    applySafeMediaPlaybackRate(vid, effectiveRate, preservePitch);

    const interpolated = interpolateClipAtPlayhead(activeVideoClip, playheadSec);
    let vol = (interpolated.volume ?? 100) / 100;
    const videoDuckGuides = filterAutoDuckingGuideClips(
      allClips && allClips.length > 0
        ? allClips
        : activeSubtitleClip
        ? [...activeClipsAtPlayhead, activeSubtitleClip]
        : activeClipsAtPlayhead,
      effectiveTrackMutedMap
    );
    vol *= computeAutoDuckingGainAtTime(activeVideoClip, playheadSec, videoDuckGuides);
    if (
      activeVideoClip.fadeIn &&
      activeVideoClip.fadeIn > 0 &&
      clipElapsed < activeVideoClip.fadeIn
    ) {
      vol *= clipElapsed / activeVideoClip.fadeIn;
    } else if (
      activeVideoClip.transitionType &&
      activeVideoClip.transitionType !== 'none' &&
      activeVideoClip.equalPowerCrossfade !== false
    ) {
      const trDur = Math.max(0.1, activeVideoClip.transitionDuration || 0.8);
      if (clipElapsed < trDur) {
        vol *= computeCrossfadeGainsAtSeam(clipElapsed / trDur, true).incomingGain;
      }
    }
    const remaining = activeVideoClip.duration - clipElapsed;
    if (
      activeVideoClip.fadeOut &&
      activeVideoClip.fadeOut > 0 &&
      remaining < activeVideoClip.fadeOut
    ) {
      vol *= Math.max(0, remaining / activeVideoClip.fadeOut);
    } else if (
      nextVideoClip &&
      nextVideoClip.transitionType &&
      nextVideoClip.transitionType !== 'none' &&
      nextVideoClip.equalPowerCrossfade !== false
    ) {
      const trDur = Math.max(0.1, nextVideoClip.transitionDuration || 0.8);
      if (remaining < trDur) {
        vol *= computeCrossfadeGainsAtSeam(1 - remaining / trDur, true).outgoingGain;
      }
    }
    if (activeVideoClip.vocalIsolation === 'remove_vocal') {
      vol *= 0.45;
    }
    if (activeVideoClip.loudnessNormalize || activeVideoClip.normalizeLoudness) {
      vol = Math.min(2, vol * computeLoudnessTargetGain(true, activeVideoClip.loudnessTargetLufs));
    }
    if (isFrozen) vol = 0;
    const isTrack0Muted = Boolean(effectiveTrackMutedMap[activeVideoClip.trackIndex] ?? videoTrackMuted);
    vid.muted = Boolean(isTrack0Muted || activeVideoClip.muted || vol <= 0.001 || isFrozen);
    vid.volume = Math.max(0, Math.min(1, vol));
    syncMediaElementDspChain(vid, activeVideoClip, isPlaying && !vid.muted, vol);
    if (isPlaying && !vid.muted) {
      const envPulse = 0.65 + 0.35 * Math.abs(Math.sin(playheadSec * 9.5));
      webAudioEngine.reportExternalAudioLevel(Math.round(Math.min(100, vol * 78 * envPulse)));
    }

    const targetOffset = computeSafeVideoSeekTarget(rawOffset, vid.duration, 0.01);

    const playheadJump = Math.abs(playheadSec - prevPlayheadSecRef.current);
    prevPlayheadSecRef.current = playheadSec;
    const isDiscontinuousSeek = playheadJump > Math.max(0.35, 0.25 * effectiveRate);

    const isExportPlaying = vid.dataset.exportPlaying === 'true';
    if ((isPlaying || isExportPlaying) && !isFrozen && !activeVideoClip.reversed) {
      // During continuous RAF playback, tighten drift tolerance to prevent >350ms A/V lip-sync drift.
      const driftTolerance = isDiscontinuousSeek
        ? 0.1
        : Math.min(0.45, Math.max(0.28, effectiveRate * 0.35));
      if (!vid.seeking && Math.abs(vid.currentTime - targetOffset) > driftTolerance) {
        mainScrubControllerRef.current.clear();
        try {
          vid.currentTime = targetOffset;
        } catch {
          // Ignore seek before metadata ready
        }
      }
    } else {
      // When paused, scrubbing, or frozen frame, route through ScrubSeekController to cancel stale queued seeks
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const decision = mainScrubControllerRef.current.requestSeek(
        targetOffset,
        vid.seeking,
        nowMs,
        vid.currentTime
      );
      if (decision.shouldSeekNow && decision.seekTargetSec !== null) {
        try {
          vid.currentTime = decision.seekTargetSec;
        } catch {
          // Ignore seek before metadata ready
        }
      }
    }

    if ((isPlaying || isExportPlaying) && vid.paused && !activeVideoClip.reversed && !isFrozen) {
      const p = vid.play();
      if (p !== undefined) {
        p.catch((err: any) => {
          if (err && err.name === 'NotAllowedError') {
            vid.muted = true;
            vid.play().catch(() => {});
          }
        });
      }
    } else if ((!isPlaying && !isExportPlaying || activeVideoClip.reversed || isFrozen) && !vid.paused) {
      vid.pause();
    }
  }, [playheadSec, isPlaying, previewMode, activeVideoClip, nextVideoClip, activeClipsAtPlayhead, videoTrackMuted, monitorSpeed, trackMutedMap, soloTrackIdx]);

  // Ambient animation loop removed: stickers and flags are clean and static for maximum performance

  // Sync hidden <audio> element for Audio Track (trackIndex === 1) + Audio Ducking
  useEffect(() => {
    const aud = audioElRef.current;
    if (!aud) return;
    if (previewMode === 'SOURCE') {
      if (!aud.paused) aud.pause();
      return;
    }
    const url = activeAudioClip?.mediaUrl || '';
    if (url !== loadedAudioUrl) {
      setLoadedAudioUrl(url);
      const safeAudioSrc = toSafeMediaUrl(url);
      if (safeAudioSrc) {
        aud.src = safeAudioSrc;
        aud.load();
      } else {
        aud.removeAttribute('src');
      }
    }
    if (!url || !activeAudioClip) {
      if (!aud.paused) aud.pause();
      return;
    }
    const elapsed = Math.max(0, playheadSec - activeAudioClip.startTime);
    const { targetMediaTime: targetTime, instantaneousRate: curvedAudioRate } =
      sampleSourceTimeWithSpeedCurve(activeAudioClip, elapsed);
    const audioVoiceFx = activeAudioClip.voiceEffect || activeAudioClip.voiceChanger || 'none';
    const audioPitchMult = audioVoiceFx === 'chipmunk' ? 1.32 : audioVoiceFx === 'deep' ? 0.82 : 1.0;
    const rate = (curvedAudioRate || activeAudioClip.speed || 1) * audioPitchMult * monitorSpeed;
    applySafeMediaPlaybackRate(aud, rate, activeAudioClip.keepPitch !== false && audioVoiceFx === 'none');
    const isPrimaryAudioTrackMuted = Boolean(
      effectiveTrackMutedMap[activeAudioClip.trackIndex] ?? audioTrackMuted
    );
    aud.muted = Boolean(isPrimaryAudioTrackMuted || activeAudioClip.muted);
    const audInterp = interpolateClipAtPlayhead(activeAudioClip, playheadSec);
    let vol = (audInterp.volume ?? activeAudioClip.volume ?? 100) / 100;
    if (activeAudioClip.fadeIn && activeAudioClip.fadeIn > 0 && elapsed < activeAudioClip.fadeIn) {
      vol *= elapsed / activeAudioClip.fadeIn;
    }
    const rem = activeAudioClip.duration - elapsed;
    if (activeAudioClip.fadeOut && activeAudioClip.fadeOut > 0 && rem < activeAudioClip.fadeOut) {
      vol *= Math.max(0, rem / activeAudioClip.fadeOut);
    }
    if (activeAudioClip.vocalIsolation === 'remove_vocal') {
      vol *= 0.45;
    }
    if (activeAudioClip.loudnessNormalize || activeAudioClip.normalizeLoudness) {
      vol = Math.min(2, vol * computeLoudnessTargetGain(true, activeAudioClip.loudnessTargetLufs));
    }
    // Smooth Audio Ducking around dialogue/Voiceover/TTS/subtitle clips
    const duckGuides = filterAutoDuckingGuideClips(
      allClips && allClips.length > 0
        ? allClips
        : activeSubtitleClip
        ? [...activeClipsAtPlayhead, activeSubtitleClip]
        : activeClipsAtPlayhead,
      effectiveTrackMutedMap
    );
    vol *= computeAutoDuckingGainAtTime(activeAudioClip, playheadSec, duckGuides);
    aud.volume = Math.max(0, Math.min(1, vol));
    syncMediaElementDspChain(aud, activeAudioClip, isPlaying && !aud.muted, vol);
    if (isPlaying && !aud.muted && vol > 0.01) {
      const envPulse = 0.65 + 0.35 * Math.abs(Math.cos(playheadSec * 11.2));
      webAudioEngine.reportExternalAudioLevel(Math.round(Math.min(100, vol * 82 * envPulse)));
    }
    if (!aud.seeking && aud.readyState >= 1 && !activeAudioClip.reversed && Math.abs(aud.currentTime - targetTime) > 0.13) {
      try {
        aud.currentTime = targetTime;
      } catch {
        // Ignore seek error
      }
    }
    if (isPlaying && !activeAudioClip.reversed && aud.paused) {
      aud.play().catch(() => {});
    } else if ((!isPlaying || activeAudioClip.reversed) && !aud.paused) {
      aud.pause();
    }
  }, [playheadSec, isPlaying, activeAudioClip, activeSubtitleClip, activeClipsAtPlayhead, audioTrackMuted, loadedAudioUrl, monitorSpeed, trackMutedMap, soloTrackIdx]);

  // Multi-Track Secondary Audio Pool: plays all simultaneous audio/TTS tracks (e.g. background music + Track 7/13+ TTS) in sync
  const extraAudioPoolRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  useEffect(() => {
    return () => {
      extraAudioPoolRef.current.forEach((el) => {
        try {
          el.pause();
          const dsp = mediaElementDspNodes.get(el);
          dsp?.cleanup?.();
          mediaElementDspNodes.delete(el);
          el.removeAttribute('src');
          el.load();
        } catch {
          // Ignore
        }
      });
      extraAudioPoolRef.current.clear();
      wipeCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    const pool = extraAudioPoolRef.current;
    const isSourceActive = previewMode === 'SOURCE' && Boolean(sourcePreviewMedia);
    if (isSourceActive) {
      pool.forEach((el) => {
        try {
          if (!el.paused) el.pause();
        } catch {
          // Ignore
        }
      });
      return;
    }

    const secondaryClips = activeClipsAtPlayhead.filter(
      (c) =>
        !c.disabled &&
        Boolean(c.mediaUrl) &&
        c.id !== activeAudioClip?.id &&
        c.id !== activeVideoClip?.id &&
        c.id !== activeOverlayClip?.id &&
        (isAudioTimelineClip(c) || (c.trackIndex >= 3 && !c.subtitleText && !c.stickerEmoji && !isImageMediaClip(c)))
    );
    const activeIds = new Set(secondaryClips.map((c) => c.id));

    pool.forEach((el, id) => {
      if (!activeIds.has(id)) {
        try {
          el.pause();
          const dsp = mediaElementDspNodes.get(el);
          dsp?.cleanup?.();
          mediaElementDspNodes.delete(el);
          el.removeAttribute('src');
        } catch {
          // Ignore
        }
        pool.delete(id);
      }
    });

    const speechClips = filterAutoDuckingGuideClips(
      allClips && allClips.length > 0 ? allClips : activeClipsAtPlayhead,
      effectiveTrackMutedMap
    );

    secondaryClips.forEach((clip) => {
      let el = pool.get(clip.id);
      if (el && clip.mediaUrl && el.getAttribute('src') !== clip.mediaUrl) {
        try {
          el.pause();
          el.src = clip.mediaUrl;
          el.load();
        } catch {
          // Ignore
        }
      }
      if (!el && clip.mediaUrl) {
        el = new Audio(clip.mediaUrl);
        el.preload = 'auto';
        pool.set(clip.id, el);
      }
      if (!el) return;
      const elapsed = Math.max(0, playheadSec - clip.startTime);
      const { targetMediaTime: targetTime, instantaneousRate: curvedRate } =
        sampleSourceTimeWithSpeedCurve(clip, elapsed);
      const speed = curvedRate || clip.speed || 1;
      const vFx = clip.voiceEffect || clip.voiceChanger || 'none';
      const voicePitchMult = vFx === 'chipmunk' ? 1.32 : vFx === 'deep' ? 0.82 : 1.0;

      const interp = interpolateClipAtPlayhead(clip, playheadSec);
      let clipVol = (interp.volume ?? clip.volume ?? 100) / 100;
      clipVol *= computeAutoDuckingGainAtTime(clip, playheadSec, speechClips);
      if (clip.fadeIn && clip.fadeIn > 0 && elapsed < clip.fadeIn) {
        clipVol *= elapsed / clip.fadeIn;
      }
      const rem = clip.duration - elapsed;
      if (clip.fadeOut && clip.fadeOut > 0 && rem < clip.fadeOut) {
        clipVol *= Math.max(0, rem / clip.fadeOut);
      }
      if (clip.vocalIsolation === 'remove_vocal') {
        clipVol *= 0.45;
      }
      if (clip.loudnessNormalize || clip.normalizeLoudness) {
        clipVol = Math.min(2, clipVol * computeLoudnessTargetGain(true, clip.loudnessTargetLufs));
      }

      const isClipTrackMuted = Boolean(
        effectiveTrackMutedMap[clip.trackIndex] ?? (clip.trackIndex === 1 && audioTrackMuted)
      );
      el.muted = Boolean(isClipTrackMuted || clip.muted || clipVol <= 0.001);
      el.volume = Math.max(0, Math.min(1, clipVol));
      applySafeMediaPlaybackRate(
        el,
        speed * voicePitchMult * monitorSpeed,
        clip.keepPitch !== false && vFx === 'none'
      );
      syncMediaElementDspChain(el, clip, isPlaying && !el.muted, clipVol);
      if (!el.seeking && el.readyState >= 1 && !clip.reversed && Math.abs(el.currentTime - targetTime) > 0.13) {
        try {
          el.currentTime = targetTime;
        } catch {
          // Ignore
        }
      }
      if (isPlaying && !el.muted) {
        const envPulse = 0.6 + 0.4 * Math.abs(Math.sin(playheadSec * 8.2));
        webAudioEngine.reportExternalAudioLevel(Math.round(Math.min(100, clipVol * 72 * envPulse)));
      }
      if (isPlaying && !clip.reversed && el.paused) {
        el.play().catch(() => {});
      } else if ((!isPlaying || clip.reversed) && !el.paused) {
        el.pause();
      }
    });
  }, [playheadSec, isPlaying, previewMode, sourcePreviewMedia, activeClipsAtPlayhead, activeAudioClip?.id, activeVideoClip?.id, audioTrackMuted, monitorSpeed, trackMutedMap, soloTrackIdx, effectiveTrackMutedMap]);

  const primaryTrack0Clip =
    (allClips || []).find(
      (c) =>
        c.trackIndex === 0 &&
        !c.disabled &&
        ((c.mediaWidth && c.mediaHeight) || (c.nativeAspectRatio && c.nativeAspectRatio !== 'original') || Boolean(c.mediaUrl))
    ) ||
    activeClipsAtPlayhead.find(
      (c) =>
        c.trackIndex === 0 &&
        !c.disabled &&
        ((c.mediaWidth && c.mediaHeight) || (c.nativeAspectRatio && c.nativeAspectRatio !== 'original'))
    ) ||
    activeVideoClip;

  const effectiveAspectRatio = resolveEffectiveClipAspectRatio(
    aspectRatio,
    primaryTrack0Clip,
    activeClipsAtPlayhead
  );

  const getCanvasDimensions = () => {
    if (
      exportDimensionsOverride &&
      exportDimensionsOverride.width >= 320 &&
      exportDimensionsOverride.height >= 240
    ) {
      return {
        width: exportDimensionsOverride.width,
        height: exportDimensionsOverride.height,
      };
    }
    const rawScaleMult = previewQuality === 'full' ? 1.0 : previewQuality === 'half' ? 0.65 : 0.45;
    const scaleMult = proxyEnabled ? Math.min(rawScaleMult, 0.5) : rawScaleMult;
    const ratioAnchorClip = primaryTrack0Clip || activeVideoClip;
    if (
      aspectRatio === 'original' &&
      ratioAnchorClip &&
      typeof ratioAnchorClip.mediaWidth === 'number' &&
      ratioAnchorClip.mediaWidth > 0 &&
      typeof ratioAnchorClip.mediaHeight === 'number' &&
      ratioAnchorClip.mediaHeight > 0
    ) {
      const natRatio = ratioAnchorClip.mediaWidth / ratioAnchorClip.mediaHeight;
      const toEven = (n: number) => Math.max(2, Math.round(n / 2) * 2);
      const baseShort = 1080 * scaleMult;
      if (natRatio >= 1) {
        return { width: toEven(baseShort * natRatio), height: toEven(baseShort) };
      } else {
        return { width: toEven(baseShort), height: toEven(baseShort / natRatio) };
      }
    }
    switch (effectiveAspectRatio) {
      case '9:16':
        return { width: Math.round(1080 * scaleMult), height: Math.round(1920 * scaleMult) };
      case '1:1':
        return { width: Math.round(1080 * scaleMult), height: Math.round(1080 * scaleMult) };
      case '4:3':
        return { width: Math.round(1440 * scaleMult), height: Math.round(1080 * scaleMult) };
      case '3:4':
        return { width: Math.round(1080 * scaleMult), height: Math.round(1440 * scaleMult) };
      case '21:9':
        return { width: Math.round(2520 * scaleMult), height: Math.round(1080 * scaleMult) };
      case '2.35:1':
        return { width: Math.round(2538 * scaleMult), height: Math.round(1080 * scaleMult) };
      case '1.85:1':
        return { width: Math.round(1998 * scaleMult), height: Math.round(1080 * scaleMult) };
      case '2:1':
        return { width: Math.round(2160 * scaleMult), height: Math.round(1080 * scaleMult) };
      case '5.8"':
        return { width: Math.round(1080 * scaleMult), height: Math.round(2340 * scaleMult) };
      case '16:9':
      default:
        return { width: Math.round(1920 * scaleMult), height: Math.round(1080 * scaleMult) };
    }
  };

  const { width: canvasW, height: canvasH } = getCanvasDimensions();
  const stagePadPx = isMobile || hideTopBar ? 0 : 40;
  const availW = Math.max(120, stageSize.w - stagePadPx);
  const availH = Math.max(90, stageSize.h - stagePadPx);
  const containedStageRect = computeObjectFitContainRect(availW, availH, canvasW, canvasH);
  const fittedBoxW = Math.max(64, containedStageRect.width);
  const fittedBoxH = Math.max(36, containedStageRect.height);
  const viewScale = viewportState.preset === 'fit' ? 1 : viewportState.viewScale;
  const viewOffsetX = viewportState.preset === 'fit' ? 0 : viewportState.viewOffsetX;
  const viewOffsetY = viewportState.preset === 'fit' ? 0 : viewportState.viewOffsetY;
  viewportPresetRef.current = viewportState.preset;

  useEffect(() => {
    if (viewportState.preset === 'fit' && (viewportState.viewOffsetX !== 0 || viewportState.viewOffsetY !== 0 || viewportState.viewScale !== 1)) {
      setViewportState(DEFAULT_VIEWPORT_TRANSFORM);
    }
  }, [stageSize.w, stageSize.h, canvasW, canvasH, viewportState.preset, viewportState.viewOffsetX, viewportState.viewOffsetY, viewportState.viewScale]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isEditingText) return;
      if (e.code === 'Space') {
        isSpacePanHeldRef.current = true;
        if (viewportPresetRef.current !== 'fit') {
          e.preventDefault();
          setIsSpacePanHeld(true);
        }
      } else if ((e.key === 'Escape' || e.key === 'Enter') && effectiveCropMode) {
        e.preventDefault();
        toggleCropMode(false);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePanHeldRef.current = false;
        setIsSpacePanHeld(false);
      }
    };
    const onWindowBlur = () => {
      isSpacePanHeldRef.current = false;
      setIsSpacePanHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [effectiveCropMode]);

  // Render real-time frame onto <canvas> at full native / export pixel density
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpiScale = Math.max(0.5, Math.max(w, h) / 1920);
    const isHighResExport = Boolean(exportDimensionsOverride);

    const activeScrubSec = liveScrubSecRef.current;
    const drawSec = activeScrubSec !== null ? activeScrubSec : playheadSec;
    const drawActiveClips =
      activeScrubSec !== null && allClips
        ? allClips.filter(
            (c) =>
              !c.disabled &&
              drawSec >= c.startTime &&
              drawSec < c.startTime + c.duration
          )
        : activeClipsAtPlayhead;
    const drawSubtitleClip =
      activeScrubSec !== null
        ? drawActiveClips.find(
            (c) =>
              !c.disabled &&
              (c.trackIndex === 2 ||
                c.trackIndex === 6 ||
                (c.trackIndex >= 8 && c.trackIndex <= 12) ||
                Boolean(c.subtitleText))
          ) ?? null
        : activeSubtitleClip;

    const isDraggingOverlayOrText = Boolean(
      liveDragTransform &&
        activeVideoClip &&
        liveDragTransform.clipId !== activeVideoClip.id
    );
    // Discover any Effect or Filter clips on overlay tracks (Track 3+) active at playhead
    const isTrackVisibleForClip = (c: TimelineClip) =>
      !(trackHiddenMap ? trackHiddenMap[c.trackIndex] : overlayTrackHidden);
    const overlayEffectClip = drawActiveClips.find(
      (c) =>
        c.trackIndex >= 3 &&
        isTrackVisibleForClip(c) &&
        !c.disabled &&
        c.visualEffect &&
        c.visualEffect !== 'none'
    );
    const overlayFilterClip = drawActiveClips.find(
      (c) =>
        c.trackIndex >= 3 &&
        isTrackVisibleForClip(c) &&
        !c.disabled &&
        c.filterPreset &&
        c.filterPreset !== 'none'
    );

    const effectiveVisualEffect =
      overlayEffectClip?.visualEffect ||
      (activeVideoClip?.visualEffect && activeVideoClip.visualEffect !== 'none'
        ? activeVideoClip.visualEffect
        : 'none');
    const effectiveFilterPreset =
      overlayFilterClip?.filterPreset ||
      (activeVideoClip?.filterPreset && activeVideoClip.filterPreset !== 'none'
        ? activeVideoClip.filterPreset
        : 'none');

    const track3AdjustClip = findActiveAdjustmentLayerClip(
      allClips || drawActiveClips,
      drawSec,
      trackHiddenMap || { 3: overlayTrackHidden }
    );
    const track3Key = track3AdjustClip
      ? `${track3AdjustClip.id}_${track3AdjustClip.brightness || 0}_${track3AdjustClip.contrast || 0}_${track3AdjustClip.saturation || 0}_${track3AdjustClip.warmth || 0}_${track3AdjustClip.tint || 0}_${track3AdjustClip.sharpen || 0}_${track3AdjustClip.vignette || 0}`
      : '0';

    const currentBgKey = `${w}x${h}:${drawSec.toFixed(3)}:${activeVideoClip?.id || 'none'}:` + `${
      activeVideoClip?.mediaUrl || ''
    }:${activeVideoClip?.posX || 0
    }:${activeVideoClip?.posY || 0}:${activeVideoClip?.scale ?? 100}:${
      activeVideoClip?.rotation || 0
    }:${activeVideoClip?.cropLeft || 0}:${activeVideoClip?.cropTop || 0}:${
      activeVideoClip?.cropRight || 0
    }:${activeVideoClip?.cropBottom || 0}:${activeVideoClip?.cropRotateDeg || 0}:${
      activeVideoClip?.flipH ? 1 : 0
    }:${activeVideoClip?.flipV ? 1 : 0}:${activeVideoClip?.brightness || 0}:${
      activeVideoClip?.contrast || 0
    }:${activeVideoClip?.saturation || 0}:${activeVideoClip?.opacity ?? 100}:${
      activeVideoClip?.blendMode || 'normal'
    }:${activeVideoClip?.maskType || 'none'}:${activeVideoClip?.maskInvert ? 1 : 0}:${
      activeVideoClip?.maskFeather || 0
    }:${activeVideoClip?.maskCenterX ?? 0.5}:${activeVideoClip?.maskCenterY ?? 0.5}:${
      activeVideoClip?.maskWidth ?? -1
    }:${activeVideoClip?.maskHeight ?? -1}:${activeVideoClip?.maskRotation || 0}:${
      activeVideoClip?.maskCornerRadius ?? -1
    }:${
      activeVideoClip?.blurBg ? 1 : 0
    }:${activeVideoClip?.removeBg ? 1 : 0}:${activeVideoClip?.chromaColor || 'green'}:${
      activeVideoClip?.chromaTolerance ?? 32
    }:${activeVideoClip?.chromaSmoothness ?? 16}:${activeVideoClip?.chromaSpill ?? 85}:${
      activeVideoClip?.autoCutout ? 1 : 0
    }:${
      activeVideoClip?.warmth || 0
    }:${activeVideoClip?.tint || 0}:${activeVideoClip?.hslHue || 0}:${
      activeVideoClip?.hslSat || 0
    }:${activeVideoClip?.hslBri || 0}:${activeVideoClip?.vignette || 0}:${
      activeVideoClip?.hslChannels ? JSON.stringify(activeVideoClip.hslChannels) : ''
    }:${activeVideoClip?.colorWheels ? JSON.stringify(activeVideoClip.colorWheels) : ''}:${
      activeVideoClip?.lumaCurvePoints ? JSON.stringify(activeVideoClip.lumaCurvePoints) : ''
    }:${activeVideoClip?.smoothSkin || 0}:${
      activeVideoClip?.faceBrighten ?? activeVideoClip?.retouchBrighten ?? 0
    }:${activeVideoClip?.whiteTeeth ?? activeVideoClip?.retouchWhiteTeeth ?? 0}:${
      activeVideoClip?.faceSlim ?? activeVideoClip?.retouchVLine ?? 0
    }:${activeVideoClip?.bodySlim ?? activeVideoClip?.retouchSlimBody ?? 0}:${
      activeVideoClip?.reversed ? 1 : 0
    }:${blurredPadding916 ? 1 : 0}:${videoFrameReadyTick}:${
      globalAdjustments?.enabled ? `${globalAdjustments.brightness}_${globalAdjustments.contrast}_${globalAdjustments.saturation}_${globalAdjustments.warmth}_${globalAdjustments.vignette}` : '0'
    }:${effectiveFilterPreset}:${effectiveVisualEffect}:${
      activeVideoClip?.transitionType || 'none'
    }:${videoTrackHidden ? 1 : 0}:${activeVideoClip?.filmGrain || 0}:${activeVideoClip?.halation || 0}:${
      activeVideoClip?.stabilizeLevel || 'none'
    }:${activeVideoClip?.relightEnabled ? 1 : 0}:${activeVideoClip?.relightMode || 'none'}:${
      activeVideoClip?.aiUpscale ? 1 : 0
    }:${activeVideoClip?.motionBlur ? 1 : 0}:${activeVideoClip?.removeFlicker ? 1 : 0}:${
      activeVideoClip?.highlight || 0
    }:${activeVideoClip?.shadow || 0}:${activeVideoClip?.sharpen || 0}:${
      activeVideoClip?.uniformScale === false ? 0 : 1
    }:${activeVideoClip?.scaleX ?? ''}:${activeVideoClip?.scaleY ?? ''}:${
      activeVideoClip?.motionTracking || activeVideoClip?.motionTrackingActive || activeVideoClip?.motionTrackingEnabled ? 1 : 0
    }:${track3Key}:${
      showBeforeAfterSplit ? Math.round(splitComparePercent) : -1
    }`;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = isDraggingOverlayOrText || isMobile ? 'low' : 'high';

    if (
      isDraggingOverlayOrText &&
      bgCacheCanvasRef.current &&
      bgCacheKeyRef.current === currentBgKey &&
      bgCacheCanvasRef.current.width === w &&
      bgCacheCanvasRef.current.height === h
    ) {
      ctx.drawImage(bgCacheCanvasRef.current, 0, 0);
    } else {
      ctx.fillStyle = '#07080B';
      ctx.fillRect(0, 0, w, h);

      if (activeVideoClip && !videoTrackHidden && !activeVideoClip.disabled) {
      const clipElapsed = Math.min(
        Math.max(0, drawSec - activeVideoClip.startTime),
        Math.max(0, activeVideoClip.duration - 0.016)
      );
      const interpolated = interpolateClipAtPlayhead(activeVideoClip, drawSec);

      const gSharpen =
        (globalAdjustments?.enabled ? globalAdjustments.sharpen : 0) +
        (track3AdjustClip?.sharpen || 0);
      const totalSharpen =
        (activeVideoClip.sharpen || 0) +
        gSharpen +
        (activeVideoClip.aiUpscale ? 30 : 0);

      const combinedFilter = buildClipCanvasFilterString(
        activeVideoClip,
        globalAdjustments,
        track3AdjustClip,
        effectiveFilterPreset,
        effectiveVisualEffect
      );

      const vid = videoElRef.current;
      const nextVid = nextVideoElRef.current;
      const isMainV1ImageClip = isImageMediaClip(activeVideoClip);

      const hasRealVideoFrame = Boolean(
        !isMainV1ImageClip && activeVideoClip.mediaUrl && vid && vid.readyState >= 2 && vid.videoWidth > 0
      );
      const hasPrebufferedNextFrame = Boolean(
        !hasRealVideoFrame &&
          !isMainV1ImageClip &&
          activeVideoClip.mediaUrl &&
          nextVid &&
          loadedNextUrl === activeVideoClip.mediaUrl &&
          nextVid.readyState >= 2 &&
          nextVid.videoWidth > 0
      );

      const activeVidSource = hasRealVideoFrame
        ? vid
        : hasPrebufferedNextFrame
        ? nextVid
        : null;

      if (activeVidSource && activeVidSource.readyState >= 2 && activeVideoClip.mediaUrl) {
        try {
          const vw = Math.max(1, activeVidSource.videoWidth);
          const vh = Math.max(1, activeVidSource.videoHeight);
          if (!lastValidVideoFrameCanvasRef.current) {
            lastValidVideoFrameCanvasRef.current = document.createElement('canvas');
          }
          const cacheCanvas = lastValidVideoFrameCanvasRef.current;
          if (cacheCanvas.width !== vw || cacheCanvas.height !== vh) {
            cacheCanvas.width = vw;
            cacheCanvas.height = vh;
          }
          const cCtx = cacheCanvas.getContext('2d');
          if (cCtx) {
            cCtx.drawImage(activeVidSource, 0, 0, vw, vh);
            lastValidVideoUrlRef.current = activeVideoClip.mediaUrl;
          }
        } catch {
          // Ignore frame cache errors
        }
      }

      const cachedVideoFrame =
        !activeVidSource &&
        activeVideoClip.mediaUrl &&
        lastValidVideoUrlRef.current === activeVideoClip.mediaUrl &&
        lastValidVideoFrameCanvasRef.current &&
        lastValidVideoFrameCanvasRef.current.width > 0
          ? lastValidVideoFrameCanvasRef.current
          : null;

      const primaryImageSource = isMainV1ImageClip
        ? getOrLoadMediaImage(activeVideoClip.mediaUrl)
        : null;
      const fallbackThumbImg =
        primaryImageSource ||
        getOrLoadMediaImage(
          activeVideoClip.thumbnailUrl ||
            activeVideoClip.thumbnailDataUrl ||
            (isMainV1ImageClip ? activeVideoClip.mediaUrl : undefined)
        );

      const candidateKind = selectVideoDrawableCandidate({
        isImageClip: isMainV1ImageClip,
        hasReadyLiveVideo: Boolean(activeVidSource && activeVidSource.readyState >= 2),
        hasCachedFrame: Boolean(cachedVideoFrame),
        hasMetadataVideo: Boolean(
          activeVidSource && activeVidSource.readyState >= 1 && activeVidSource.videoWidth > 0
        ),
        hasFallbackThumb: Boolean(fallbackThumbImg),
      });
      const drawableMediaSource: CanvasImageSource | null =
        candidateKind === 'live_video' && activeVidSource
          ? activeVidSource
          : candidateKind === 'cached_frame' && cachedVideoFrame
          ? cachedVideoFrame
          : candidateKind === 'metadata_video' && activeVidSource
          ? activeVidSource
          : candidateKind === 'fallback_thumb' && fallbackThumbImg
          ? fallbackThumbImg
          : null;

      const drawableMediaWidth =
        activeVidSource
          ? activeVidSource.videoWidth || w
          : fallbackThumbImg
          ? fallbackThumbImg.naturalWidth || w
          : cachedVideoFrame
          ? cachedVideoFrame.width
          : activeVideoClip.mediaWidth || w;

      const drawableMediaHeight =
        activeVidSource
          ? activeVidSource.videoHeight || h
          : fallbackThumbImg
          ? fallbackThumbImg.naturalHeight || h
          : cachedVideoFrame
          ? cachedVideoFrame.height
          : activeVideoClip.mediaHeight || h;

      // Render blurred backdrop ONLY when explicitly enabled by the user (blurredPadding916 or clip.blurBg)
      if (blurredPadding916 || activeVideoClip.blurBg) {
        ctx.save();
        ctx.filter = `${combinedFilter} blur(${Math.round(14 * dpiScale)}px) brightness(65%)`.trim();
        if (drawableMediaSource) {
          const coverScale = Math.max(
            (w * 1.12) / Math.max(1, drawableMediaWidth),
            (h * 1.12) / Math.max(1, drawableMediaHeight)
          );
          const bgW = drawableMediaWidth * coverScale;
          const bgH = drawableMediaHeight * coverScale;
          ctx.drawImage(drawableMediaSource, (w - bgW) / 2, (h - bgH) / 2, bgW, bgH);
        } else {
          const bgGrad = ctx.createLinearGradient(0, 0, w, h);
          bgGrad.addColorStop(0, '#090D16');
          bgGrad.addColorStop(0.55, activeVideoClip.colorHex || '#0D9488');
          bgGrad.addColorStop(1, '#111827');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
      }

      // Transition & Animation In/Out/Combo alpha, offset, scale & rotation
      let transAlpha = 1;
      let transOffsetX = 0;
      let transOffsetY = 0;
      let transScale = 1;
      let animRotationDeg = 0;
      let dualClipTransProgress = 1;
      const transDur = activeVideoClip.transitionDuration || 0.6;
      const tType = activeVideoClip.transitionType || 'none';
      const isDualClipTransActive = tType !== 'none' && clipElapsed < transDur;

      // Resolve outgoing clip frame source (either cached canvas from previous clip or prevVideoClip thumbnail)
      const usedLiveOutgoingCanvas = Boolean(
        isDualClipTransActive &&
          outgoingClipCanvasRef.current &&
          outgoingClipCanvasRef.current.width > 0 &&
          (!prevVideoClip || outgoingClipIdRef.current === prevVideoClip.id)
      );
      const outgoingSource: CanvasImageSource | null =
        isDualClipTransActive
          ? usedLiveOutgoingCanvas
            ? outgoingClipCanvasRef.current
            : prevVideoClip
            ? getOrLoadMediaImage(
                (isImageMediaClip(prevVideoClip) ? prevVideoClip.mediaUrl : undefined) ||
                  prevVideoClip.thumbnailUrl ||
                  prevVideoClip.thumbnailDataUrl ||
                  (isImageMediaUrl(prevVideoClip.mediaUrl) ? prevVideoClip.mediaUrl : undefined)
              )
            : null
          : null;

      const glTransShader = isDualClipTransActive ? resolveGlTransitionShaderName(tType) : null;
      const incomingRawSource = drawableMediaSource || fallbackThumbImg;
      let usedGlShaderTransition = false;

      if (isDualClipTransActive) {
        // Match ExportVideoModal transition progress formula for 1:1 Preview <-> Export parity
        const p = Math.max(0.05, Math.min(1, clipElapsed / Math.max(0.15, transDur)));
        dualClipTransProgress = p;
        const hasUnsupportedGlTransGeom = (c: TimelineClip | null | undefined): boolean => {
          if (!c) return false;
          if ((c.cropLeft || 0) > 0 || (c.cropTop || 0) > 0 || (c.cropRight || 0) > 0 || (c.cropBottom || 0) > 0) {
            return true;
          }
          if (c.maskType && c.maskType !== 'none') return true;
          if (c.uniformScale === false) {
            const baseS = c.scale ?? 100;
            if (Math.abs((c.scaleX ?? baseS) - (c.scaleY ?? baseS)) > 0.01) return true;
          }
          return false;
        };
        const outgoingNeedsClipTransforms =
          !usedLiveOutgoingCanvas || outgoingClipIsRawRef.current;
        const glGeomCompatible =
          !hasUnsupportedGlTransGeom(activeVideoClip) &&
          (!outgoingNeedsClipTransforms || !hasUnsupportedGlTransGeom(prevVideoClip));
        if (glTransShader && incomingRawSource && glGeomCompatible) {
          const prevGlInterp =
            outgoingNeedsClipTransforms && prevVideoClip
              ? interpolateClipAtPlayhead(
                  prevVideoClip,
                  Math.max(prevVideoClip.startTime, prevVideoClip.startTime + prevVideoClip.duration - 0.001)
                )
              : null;
          const prepareTransitionClipSource = (
            rawSrc: CanvasImageSource,
            clipForFx: TimelineClip,
            slotKey: 'main' | 'pip'
          ): CanvasImageSource => {
            const natW =
              rawSrc instanceof HTMLVideoElement
                ? rawSrc.videoWidth || w
                : rawSrc instanceof HTMLImageElement
                ? rawSrc.naturalWidth || w
                : 'width' in rawSrc && typeof rawSrc.width === 'number'
                ? rawSrc.width
                : w;
            const natH =
              rawSrc instanceof HTMLVideoElement
                ? rawSrc.videoHeight || h
                : rawSrc instanceof HTMLImageElement
                ? rawSrc.naturalHeight || h
                : 'height' in rawSrc && typeof rawSrc.height === 'number'
                ? rawSrc.height
                : h;
            let cur: CanvasImageSource = rawSrc;
            if (clipForFx.autoCutout && !(cur instanceof HTMLCanvasElement)) {
              const cutW = Math.min(640, Math.max(2, Math.round(natW)));
              const cutH = Math.max(2, Math.round((cutW / Math.max(1, natW)) * natH));
              const cut = getCutoutFrameSync(
                clipForFx.id,
                Math.round(drawSec * 20),
                cur as HTMLVideoElement | HTMLImageElement | ImageBitmap,
                cutW,
                cutH
              );
              if (cut) cur = cut;
            }
            if (clipForFx.removeBg) {
              const ch = applyChromaKeyToOffscreenCanvas(
                cur,
                natW,
                natH,
                clipForFx.chromaColor || 'green',
                clipForFx.chromaTolerance ?? 32,
                clipForFx.chromaSmoothness ?? 16,
                clipForFx.chromaSpill ?? 85,
                slotKey
              );
              if (ch) cur = ch;
            }
            const graded = applySelectiveColorGradingToOffscreenCanvas(
              cur,
              natW,
              natH,
              clipForFx,
              track3AdjustClip
            );
            if (graded) cur = graded;
            const retouched = applyBeautyRetouchToOffscreenCanvas(cur, natW, natH, clipForFx);
            return retouched || cur;
          };
          const glFromSource =
            outgoingSource && outgoingNeedsClipTransforms && prevVideoClip
              ? prepareTransitionClipSource(outgoingSource, prevVideoClip, 'pip')
              : outgoingSource;
          const glToSource = prepareTransitionClipSource(incomingRawSource, activeVideoClip, 'main');
          const toAnimTf = computeAnimationTransform(activeVideoClip, drawSec, clipElapsed, w, h);
          const toFxCam = computeVisualEffectCameraTransform(
            effectiveVisualEffect,
            drawSec,
            clipElapsed,
            activeVideoClip.duration,
            w,
            h
          );
          const toStabScale = computeStabilizeCropScale(activeVideoClip.stabilizeLevel);
          const fromStabScale =
            outgoingNeedsClipTransforms && prevVideoClip
              ? computeStabilizeCropScale(prevVideoClip.stabilizeLevel)
              : 1;
          const fromFilterCss =
            outgoingNeedsClipTransforms && prevVideoClip
              ? buildClipCanvasFilterString(prevVideoClip, globalAdjustments, track3AdjustClip)
              : '';
          const fromRot =
            outgoingNeedsClipTransforms && prevVideoClip
              ? (prevGlInterp?.rotation ?? prevVideoClip.rotation ?? 0) + (prevVideoClip.cropRotateDeg || 0)
              : 0;
          const toRot =
            (interpolated.rotation ?? activeVideoClip.rotation ?? 0) +
            (activeVideoClip.cropRotateDeg || 0) +
            toAnimTf.rotDeg;
          usedGlShaderTransition = renderGlTransitionTo2dCanvas(
            ctx,
            glTransShader,
            glFromSource,
            glToSource,
            p,
            w,
            h,
            {
              fromFilterCss: fromFilterCss || undefined,
              toFilterCss: combinedFilter || undefined,
              softness: activeVideoClip.transitionSoftness,
              directionDeg: activeVideoClip.transitionDirectionDeg,
              fromRotationDeg: fromRot,
              toRotationDeg: toRot,
              ...(outgoingNeedsClipTransforms && prevVideoClip
                ? {
                    fromScale: ((prevGlInterp?.scale ?? prevVideoClip.scale ?? 100) / 100) * fromStabScale,
                    fromPosX: prevGlInterp?.posX ?? prevVideoClip.posX ?? 0,
                    fromPosY: prevGlInterp?.posY ?? prevVideoClip.posY ?? 0,
                    fromFlipH: Boolean(prevVideoClip.flipH),
                    fromFlipV: Boolean(prevVideoClip.flipV),
                    fromOpacity: (prevGlInterp?.opacity ?? prevVideoClip.opacity ?? 100) / 100,
                  }
                : {}),
              toScale: ((interpolated.scale ?? activeVideoClip.scale ?? 100) / 100) * toAnimTf.scaleMult * toStabScale,
              toPosX: (interpolated.posX ?? activeVideoClip.posX ?? 0) + ((toAnimTf.offsetX + toFxCam.offsetX) / Math.max(1, w)) * 1920,
              toPosY: (interpolated.posY ?? activeVideoClip.posY ?? 0) + ((toAnimTf.offsetY + toFxCam.offsetY) / Math.max(1, h)) * 1080,
              toFlipH: Boolean(activeVideoClip.flipH),
              toFlipV: Boolean(activeVideoClip.flipV),
              toOpacity: ((interpolated.opacity ?? activeVideoClip.opacity ?? 100) / 100) * toAnimTf.alphaMult,
            }
          );
        }

      if (!usedGlShaderTransition) {
          const tState = computeTransitionFrameState(
            tType,
            p,
            w,
            h,
            drawSec,
            Boolean(outgoingSource)
          );

          // Draw Outgoing Clip underneath / alongside Incoming Clip before applying incoming filter
          if (outgoingSource) {
            ctx.save();
            if (outgoingNeedsClipTransforms && prevVideoClip) {
              const prevEndSec = Math.max(
                prevVideoClip.startTime,
                prevVideoClip.startTime + prevVideoClip.duration - 0.001
              );
              const prev2dInterp = interpolateClipAtPlayhead(prevVideoClip, prevEndSec);
              const prevFilterCss = buildClipCanvasFilterString(
                prevVideoClip,
                globalAdjustments,
                track3AdjustClip
              );
              if (prevFilterCss) ctx.filter = prevFilterCss;
              ctx.globalAlpha =
                Math.max(0, Math.min(1, (prev2dInterp.opacity ?? prevVideoClip.opacity ?? 100) / 100)) *
                tState.outAlpha;
              const pPosXOff = ((prev2dInterp.posX ?? prevVideoClip.posX ?? 0) / 1920) * w;
              const pPosYOff = ((prev2dInterp.posY ?? prevVideoClip.posY ?? 0) / 1080) * h;
              ctx.translate(w / 2 + pPosXOff + tState.outOffsetX, h / 2 + pPosYOff + tState.outOffsetY);
              const pRot =
                (prev2dInterp.rotation ?? prevVideoClip.rotation ?? 0) +
                (prevVideoClip.cropRotateDeg || 0) +
                tState.outRotDeg;
              if (pRot !== 0) ctx.rotate((pRot * Math.PI) / 180);
              const pBaseScale = prev2dInterp.scale ?? prevVideoClip.scale ?? 100;
              const pScaleX =
                ((prevVideoClip.uniformScale === false ? prevVideoClip.scaleX ?? pBaseScale : pBaseScale) / 100) *
                tState.outScale *
                (prevVideoClip.flipH ? -1 : 1);
              const pScaleY =
                ((prevVideoClip.uniformScale === false ? prevVideoClip.scaleY ?? pBaseScale : pBaseScale) / 100) *
                tState.outScale *
                (prevVideoClip.flipV ? -1 : 1);
              ctx.scale(pScaleX, pScaleY);
            } else {
              ctx.globalAlpha = tState.outAlpha;
              ctx.translate(w / 2 + tState.outOffsetX, h / 2 + tState.outOffsetY);
              if (tState.outRotDeg !== 0) {
                ctx.rotate((tState.outRotDeg * Math.PI) / 180);
              }
              ctx.scale(tState.outScale, tState.outScale);
            }
            const outNatW =
              outgoingSource instanceof HTMLCanvasElement
                ? outgoingSource.width
                : outgoingSource instanceof HTMLImageElement
                ? outgoingSource.naturalWidth || w
                : w;
            const outNatH =
              outgoingSource instanceof HTMLCanvasElement
                ? outgoingSource.height
                : outgoingSource instanceof HTMLImageElement
                ? outgoingSource.naturalHeight || h
                : h;
            const outRect = computeObjectFitContainRect(w, h, outNatW, outNatH);
            if (outgoingNeedsClipTransforms && prevVideoClip) {
              const pL = Math.max(0, Math.min(85, prevVideoClip.cropLeft || 0));
              const pT = Math.max(0, Math.min(85, prevVideoClip.cropTop || 0));
              const pR = Math.max(0, Math.min(85, prevVideoClip.cropRight || 0));
              const pB = Math.max(0, Math.min(85, prevVideoClip.cropBottom || 0));
              if (pL > 0 || pT > 0 || pR > 0 || pB > 0) {
                ctx.beginPath();
                ctx.rect(
                  -outRect.width / 2 + (pL / 100) * outRect.width,
                  -outRect.height / 2 + (pT / 100) * outRect.height,
                  Math.max(16, outRect.width * (1 - (pL + pR) / 100)),
                  Math.max(16, outRect.height * (1 - (pT + pB) / 100))
                );
                ctx.clip();
              }
            }
            ctx.drawImage(
              outgoingSource,
              -outRect.width / 2,
              -outRect.height / 2,
              outRect.width,
              outRect.height
            );
            ctx.restore();
          }

          ctx.save();
          if (combinedFilter) {
            ctx.filter = combinedFilter;
          }
          transAlpha = tState.inAlpha;
          transOffsetX = tState.inOffsetX;
          transOffsetY = tState.inOffsetY;
          transScale = tState.inScale;
          animRotationDeg += tState.inRotDeg;
          if (tState.clipMode !== 'none') {
            applyTransitionClipPath(ctx, tState.clipMode, p, w, h);
          }
        }
      } else {
        ctx.save();
        if (combinedFilter) {
          ctx.filter = combinedFilter;
        }
      }

      let posXOffset = 0;
      let posYOffset = 0;
      let totalRotDeg = 0;
      let scaleXFactor = 1;
      let scaleYFactor = 1;
      let flipX = 1;
      let flipY = 1;
      let drawW = w;
      let drawH = h;

      if (!usedGlShaderTransition) {
        const animTf = computeAnimationTransform(
          activeVideoClip,
          drawSec,
          clipElapsed,
          w,
          h
        );
        transAlpha *= animTf.alphaMult;
        transOffsetX += animTf.offsetX;
        transOffsetY += animTf.offsetY;
        transScale *= animTf.scaleMult;
        animRotationDeg += animTf.rotDeg;

        ctx.globalAlpha =
          Math.max(0, Math.min(1, (interpolated.opacity ?? 100) / 100)) * transAlpha;
        const rawBlend = activeVideoClip.blendMode || 'normal';
        ctx.globalCompositeOperation = (
          rawBlend === 'normal' ? 'source-over' : rawBlend
        ) as GlobalCompositeOperation;

        const fxCam = computeVisualEffectCameraTransform(
          effectiveVisualEffect,
          drawSec,
          clipElapsed,
          activeVideoClip.duration,
          w,
          h
        );
        const fxOffsetX = transOffsetX + fxCam.offsetX;
        const fxOffsetY = transOffsetY + fxCam.offsetY;
        const fxScaleMult = transScale * fxCam.scaleMult;

        const vDrag =
          liveDragTransform && liveDragTransform.clipId === activeVideoClip.id
            ? liveDragTransform
            : null;
        const effVideoPosX = vDrag ? vDrag.posX : interpolated.posX || 0;
        const effVideoPosY = vDrag ? vDrag.posY : interpolated.posY || 0;
        const effVideoScale = vDrag ? vDrag.scale : interpolated.scale;

        posXOffset = (effVideoPosX / 1920) * w + fxOffsetX;
        posYOffset = (effVideoPosY / 1080) * h + fxOffsetY;
        ctx.translate(w / 2 + posXOffset, h / 2 + posYOffset);

        totalRotDeg =
          (interpolated.rotation || 0) + (activeVideoClip.cropRotateDeg || 0) + animRotationDeg;
        if (totalRotDeg !== 0) {
          ctx.rotate((totalRotDeg * Math.PI) / 180);
        }

        const stabScale = computeStabilizeCropScale(activeVideoClip.stabilizeLevel);
        scaleXFactor =
          ((activeVideoClip.uniformScale === false
            ? activeVideoClip.scaleX ?? effVideoScale
            : effVideoScale) /
            100) *
          fxScaleMult *
          animTf.scaleXMult *
          stabScale;
        scaleYFactor =
          ((activeVideoClip.uniformScale === false
            ? activeVideoClip.scaleY ?? effVideoScale
            : effVideoScale) /
            100) *
          fxScaleMult *
          animTf.scaleYMult *
          stabScale;
        flipX =
          (activeVideoClip.flipH ? -1 : 1) *
          ((activeVideoClip.maskType || 'none') === 'mirror' ? -1 : 1);
        flipY = activeVideoClip.flipV ? -1 : 1;
        ctx.scale(scaleXFactor, scaleYFactor);

        // Apply Real CapCut PC Spatial Cropping (cropLeft, cropTop, cropRight, cropBottom in %)
        // relative to the actual drawn video frame bounds (drawW × drawH)
        const cLeftPct = Math.max(0, Math.min(85, activeVideoClip.cropLeft || 0));
        const cTopPct = Math.max(0, Math.min(85, activeVideoClip.cropTop || 0));
        const cRightPct = Math.max(0, Math.min(85, activeVideoClip.cropRight || 0));
        const cBottomPct = Math.max(0, Math.min(85, activeVideoClip.cropBottom || 0));

        const vw = Math.max(1, drawableMediaWidth);
        const vh = Math.max(1, drawableMediaHeight);
        const containedMedia = computeObjectFitContainRect(w, h, vw, vh);
        drawW = containedMedia.width;
        drawH = containedMedia.height;

        const isCroppingActiveVideo = effectiveCropMode && activeVideoClip.id === getActiveSelectedCanvasClip()?.id;
        if (!isCroppingActiveVideo && (cLeftPct > 0 || cTopPct > 0 || cRightPct > 0 || cBottomPct > 0)) {
          const cropX = -drawW / 2 + (cLeftPct / 100) * drawW;
          const cropY = -drawH / 2 + (cTopPct / 100) * drawH;
          const cropW = Math.max(16, drawW * (1 - (cLeftPct + cRightPct) / 100));
          const cropH = Math.max(16, drawH * (1 - (cTopPct + cBottomPct) / 100));
          ctx.beginPath();
          ctx.rect(cropX, cropY, cropW, cropH);
          ctx.clip();
        }

        // Apply clip-local Mask clipping when feather === 0 so coordinates match applyFeatheredMaskToOffscreenCanvas
        if ((activeVideoClip.maskFeather ?? 0) <= 0) {
          applyMaskClipToContext(
            ctx,
            activeVideoClip.maskType,
            drawW,
            drawH,
            dpiScale,
            Boolean(activeVideoClip.maskInvert),
            activeVideoClip,
            -drawW / 2,
            -drawH / 2
          );
        }
        ctx.scale(flipX, flipY);

        const cutSourceToCheck = drawableMediaSource || fallbackThumbImg;
        let activeCutoutCanvas: HTMLCanvasElement | null = null;
        if (
          activeVideoClip.autoCutout &&
          cutSourceToCheck &&
          !(cutSourceToCheck instanceof HTMLCanvasElement)
        ) {
          const cutW = Math.min(640, Math.max(2, Math.round(drawW)));
          const cutH = Math.max(2, Math.round((cutW / Math.max(1, drawW)) * drawH));
          activeCutoutCanvas = getCutoutFrameSync(
            activeVideoClip.id,
            Math.round(drawSec * 20),
            cutSourceToCheck as HTMLVideoElement | HTMLImageElement | ImageBitmap,
            cutW,
            cutH
          );
        }

        const activeClipRawSource = activeCutoutCanvas || drawableMediaSource || fallbackThumbImg;
        const chromaKeyedCanvas =
          activeVideoClip.removeBg && activeClipRawSource
            ? applyChromaKeyToOffscreenCanvas(
                activeClipRawSource,
                drawW,
                drawH,
                activeVideoClip.chromaColor || 'green',
                activeVideoClip.chromaTolerance ?? 32,
                activeVideoClip.chromaSmoothness ?? 16,
                activeVideoClip.chromaSpill ?? 85,
                'main'
              )
            : null;
        const baseGradeSource = chromaKeyedCanvas || activeCutoutCanvas || drawableMediaSource || fallbackThumbImg;
        const gradedCanvas = baseGradeSource
          ? applySelectiveColorGradingToOffscreenCanvas(
              baseGradeSource,
              drawW,
              drawH,
              activeVideoClip,
              track3AdjustClip
            )
          : null;
        const retouchInputSource = gradedCanvas || baseGradeSource;
        const retouchedCanvas = retouchInputSource
          ? applyBeautyRetouchToOffscreenCanvas(retouchInputSource, drawW, drawH, activeVideoClip)
          : null;
        const preMaskMainSource =
          retouchedCanvas ||
          gradedCanvas ||
          chromaKeyedCanvas ||
          activeCutoutCanvas ||
          drawableMediaSource ||
          fallbackThumbImg;
        const featheredMaskMainCanvas =
          preMaskMainSource && (activeVideoClip.maskFeather ?? 0) > 0
            ? applyFeatheredMaskToOffscreenCanvas(
                preMaskMainSource,
                drawW,
                drawH,
                activeVideoClip,
                'main',
                { flipH: flipX < 0, flipV: flipY < 0 }
              )
            : null;

        if (featheredMaskMainCanvas) {
          ctx.drawImage(featheredMaskMainCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        } else if (retouchedCanvas) {
          ctx.drawImage(retouchedCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        } else if (gradedCanvas) {
          ctx.drawImage(gradedCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        } else if (chromaKeyedCanvas) {
          ctx.drawImage(chromaKeyedCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        } else if (activeCutoutCanvas) {
          ctx.drawImage(activeCutoutCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
        } else {
          if (fallbackThumbImg && drawableMediaSource !== fallbackThumbImg) {
            ctx.drawImage(fallbackThumbImg, -drawW / 2, -drawH / 2, drawW, drawH);
          }
          if (drawableMediaSource) {
            ctx.drawImage(drawableMediaSource, -drawW / 2, -drawH / 2, drawW, drawH);
          }
        }
        const slowMoMode = activeVideoClip.smoothSlowMo || 'none';
        const instSlowRate = sampleSourceTimeWithSpeedCurve(activeVideoClip, clipElapsed).instantaneousRate;
        const crispSource =
          featheredMaskMainCanvas ||
          retouchedCanvas ||
          gradedCanvas ||
          chromaKeyedCanvas ||
          drawableMediaSource ||
          fallbackThumbImg;
        if (
          slowMoMode !== 'none' &&
          instSlowRate < 0.95 &&
          !isImageMediaClip(activeVideoClip) &&
          crispSource &&
          typeof document !== 'undefined'
        ) {
          const targetTw = Math.max(2, Math.round(drawW));
          const targetTh = Math.max(2, Math.round(drawH));
          const prevTrail = slowMoPreviewTrailRef.current;
          if (!prevTrail || prevTrail.clipId !== activeVideoClip.id) {
            const tCanvas = document.createElement('canvas');
            tCanvas.width = targetTw;
            tCanvas.height = targetTh;
            const tCtx = tCanvas.getContext('2d');
            if (tCtx) {
              tCtx.drawImage(crispSource, 0, 0, targetTw, targetTh);
              slowMoPreviewTrailRef.current = { clipId: activeVideoClip.id, canvas: tCanvas };
            }
          } else {
            if (prevTrail.canvas.width !== targetTw || prevTrail.canvas.height !== targetTh) {
              prevTrail.canvas.width = targetTw;
              prevTrail.canvas.height = targetTh;
            }
            ctx.save();
            ctx.globalAlpha = slowMoMode === 'optical_flow' ? 0.42 : 0.32;
            if (slowMoMode === 'optical_flow') {
              ctx.filter = 'blur(0.6px)';
            }
            ctx.drawImage(prevTrail.canvas, -drawW / 2, -drawH / 2, drawW, drawH);
            ctx.restore();
            const tCtx = prevTrail.canvas.getContext('2d');
            if (tCtx) {
              tCtx.clearRect(0, 0, targetTw, targetTh);
              tCtx.drawImage(crispSource, 0, 0, targetTw, targetTh);
            }
          }
        }
        if (drawableMediaSource || fallbackThumbImg) {
          if (totalSharpen > 10 && crispSource) {
            ctx.save();
            ctx.globalCompositeOperation = 'overlay';
            ctx.globalAlpha = Math.min(0.22, totalSharpen / 260);
            ctx.filter =
              combinedFilter && combinedFilter !== 'none'
                ? `${combinedFilter} contrast(145%) saturate(108%)`
                : 'contrast(145%) saturate(108%)';
            ctx.drawImage(crispSource, -drawW / 2, -drawH / 2, drawW, drawH);
            ctx.restore();
          }
        } else {
          const skyGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
          skyGrad.addColorStop(0, '#0B0F17');
          skyGrad.addColorStop(0.5, '#111827');
          skyGrad.addColorStop(1, '#090D14');
          ctx.fillStyle = skyGrad;
          ctx.fillRect(-w / 2, -h / 2, w, h);

          const containedScene = computeObjectFitContainRect(w, h, 1920, 1080);
          const sceneW = containedScene.width;
          const sceneH = containedScene.height;

          const glow = ctx.createRadialGradient(
            0,
            0,
            sceneW * 0.04,
            0,
            0,
            Math.max(w, h) * 0.52
          );
          glow.addColorStop(0, 'rgba(0, 229, 204, 0.14)');
          glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(-w / 2, -h / 2, w, h);

          if (!activeVideoClip.mediaUrl) {
            const titleFontPx = Math.max(14, Math.round(24 * dpiScale));
            const metaFontPx = Math.max(10, Math.round(14 * dpiScale));
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#E4E4E7';
            ctx.font = `700 ${titleFontPx}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillText(activeVideoClip.name, 0, -sceneH * 0.03);

            ctx.fillStyle = '#00CAE0';
            ctx.font = `600 ${metaFontPx}px "JetBrains Mono", monospace`;
            ctx.fillText(
              `${w}×${h} · ${formatTimecode(drawSec, fps)}`,
              0,
              sceneH * 0.04
            );
          }
        }

        ctx.restore();
      }

      // Transition Overlays + All Visual Effects + Color Tint/Relight/Vignette
      const transDurOverlay = activeVideoClip.transitionDuration || 0.6;
      const activeTransType = activeVideoClip.transitionType || 'none';
      const inTransitionWindow =
        activeTransType !== 'none' && clipElapsed < transDurOverlay;
      const transProgress = inTransitionWindow
        ? Math.max(0.05, Math.min(1, clipElapsed / Math.max(0.15, transDurOverlay)))
        : 1;

      if (inTransitionWindow && !usedGlShaderTransition) {
        renderTransitionOverlayAccent(ctx, activeTransType, transProgress, w, h, dpiScale);
      }

      const scopeEffectToMainClip = Boolean(!overlayEffectClip && !usedGlShaderTransition && drawableMediaSource && drawW > 0 && drawH > 0);
      if (scopeEffectToMainClip) {
        ctx.save();
        ctx.translate(w / 2 + posXOffset, h / 2 + posYOffset);
        if (totalRotDeg !== 0) {
          ctx.rotate((totalRotDeg * Math.PI) / 180);
        }
        ctx.scale(scaleXFactor, scaleYFactor);
        ctx.beginPath();
        ctx.rect(-drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
        ctx.save();
        ctx.clip();
      }
      renderVisualEffectOverlay(
        ctx,
        canvas,
        effectiveVisualEffect,
        drawSec,
        clipElapsed,
        w,
        h,
        dpiScale,
        (overlayEffectClip || activeVideoClip).visualEffectIntensity,
        {
          clipDurationSec: (overlayEffectClip || activeVideoClip).duration,
          params: (overlayEffectClip || activeVideoClip).visualEffectParams,
        }
      );
      if (scopeEffectToMainClip) {
        ctx.restore();
      }

      renderColorAndVignetteOverlays(
        ctx,
        activeVideoClip,
        globalAdjustments,
        track3AdjustClip,
        w,
        h
      );

      drawFilmGrainOverlay(
        ctx,
        w,
        h,
        activeVideoClip.filmGrain || 0,
        activeVideoClip.halation || 0,
        drawSec
      );

      // Interactive Before/After Color Grading wipe (Left = original ungraded, Right = graded)
      if (showBeforeAfterSplit && !isHighResExport && !usedGlShaderTransition && drawableMediaSource) {
        ctx.save();
        applySplitBeforeAfterClip(ctx, w, h, splitComparePercent, 'before');
        ctx.fillStyle = '#07080B';
        ctx.fillRect(0, 0, w, h);
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
        ctx.translate(w / 2 + posXOffset, h / 2 + posYOffset);
        if (totalRotDeg !== 0) {
          ctx.rotate((totalRotDeg * Math.PI) / 180);
        }
        ctx.scale(scaleXFactor * flipX, scaleYFactor * flipY);
        const beforeCLeft = Math.max(0, Math.min(85, activeVideoClip.cropLeft || 0));
        const beforeCTop = Math.max(0, Math.min(85, activeVideoClip.cropTop || 0));
        const beforeCRight = Math.max(0, Math.min(85, activeVideoClip.cropRight || 0));
        const beforeCBottom = Math.max(0, Math.min(85, activeVideoClip.cropBottom || 0));
        if (beforeCLeft > 0 || beforeCTop > 0 || beforeCRight > 0 || beforeCBottom > 0) {
          const bCropX = -drawW / 2 + (beforeCLeft / 100) * drawW;
          const bCropY = -drawH / 2 + (beforeCTop / 100) * drawH;
          const bCropW = Math.max(16, drawW * (1 - (beforeCLeft + beforeCRight) / 100));
          const bCropH = Math.max(16, drawH * (1 - (beforeCTop + beforeCBottom) / 100));
          ctx.beginPath();
          ctx.rect(bCropX, bCropY, bCropW, bCropH);
          ctx.clip();
        }
        ctx.drawImage(drawableMediaSource, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      // Motion Tracking Yellow Target Box
      if (activeVideoClip.motionTracking || activeVideoClip.motionTrackingActive || activeVideoClip.motionTrackingEnabled) {
        const tx = w / 2 + (activeVideoClip.trackingTargetX || 0) * dpiScale;
        const ty = h / 2 + (activeVideoClip.trackingTargetY || 0) * dpiScale;
        const boxHalf = 48 * dpiScale;
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = Math.max(1.5, 2 * dpiScale);
        ctx.strokeRect(tx - boxHalf, ty - boxHalf, boxHalf * 2, boxHalf * 2);
        ctx.beginPath();
        ctx.arc(tx, ty, 6 * dpiScale, 0, Math.PI * 2);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#090B10';
      ctx.fillRect(0, 0, w, h);
      if (!exportDimensionsOverride) {
        const hasAnyClips = (allClips || []).length > 0;
        ctx.fillStyle = '#A1A1AA';
        ctx.font = `600 ${Math.max(12, Math.round(16 * dpiScale))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(
          hasAnyClips
            ? language === 'en'
              ? 'Timeline Gap — Move Playhead to Preview'
              : 'Khoảng trống trên dòng thời gian'
            : language === 'en'
            ? 'TDOCUT — No Clips Yet. Import or Drag Media to Timeline'
            : 'TDOCUT — Chưa có clip. Nhập video hoặc bấm + để đưa xuống Timeline',
          w / 2,
          hasAnyClips ? h / 2 : h / 2 - Math.round(10 * dpiScale)
        );
        if (!hasAnyClips) {
          ctx.fillStyle = '#71717A';
          ctx.font = `500 ${Math.max(10, Math.round(12 * dpiScale))}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(
            language === 'en'
              ? 'Supports MP4, MOV, WebM, Images & Audio'
              : 'Hỗ trợ kéo thả video, hình ảnh và tệp âm thanh',
            w / 2,
            h / 2 + Math.round(14 * dpiScale)
          );
        }
      }
      }

      // Save rendered video background into offscreen cache so dragging Text/PIP is instantaneous
      if (!isHighResExport && typeof document !== 'undefined') {
        if (!bgCacheCanvasRef.current) {
          bgCacheCanvasRef.current = document.createElement('canvas');
        }
        const cacheC = bgCacheCanvasRef.current;
        if (cacheC.width !== w || cacheC.height !== h) {
          cacheC.width = w;
          cacheC.height = h;
        }
        const cacheCtx = cacheC.getContext('2d', { alpha: false });
        if (cacheCtx) {
          cacheCtx.drawImage(canvas, 0, 0);
          bgCacheKeyRef.current = currentBgKey;
        }
      }
    }
    ctx.restore();

    // Render ALL active PIP Overlay Clips (Track 3+, sorted ascending) for Preview/Export parity
    overlayBoundsRef.current = null;
    overlayBoundsListRef.current = [];
    const isRealPipClip = (c: TimelineClip | undefined): c is TimelineClip => {
      if (!c) return false;
      const isHidden = Boolean(
        trackHiddenMap ? trackHiddenMap[c.trackIndex] : overlayTrackHidden
      );
      return Boolean(
        c.trackIndex >= 3 &&
          !isHidden &&
          !c.disabled &&
          c.id !== activeVideoClip?.id &&
          !c.motifConfig &&
          !c.vfx3dConfig &&
          !isAudioTimelineClip(c) &&
          !isAudioTimelineTrackIndex(c.trackIndex) &&
          !c.id.startsWith('tts-aud-') &&
          !/\.(mp3|wav|m4a|aac|ogg|opus)$/i.test(c.filePath || c.name || '') &&
          !c.stickerEmoji &&
          !c.subtitleText &&
          (Boolean(c.mediaUrl) || Boolean(c.mediaStorageKey) || Boolean(c.mediaWidth)) &&
          !(
            !c.mediaUrl &&
            ((c.visualEffect && c.visualEffect !== 'none') ||
              (c.filterPreset && c.filterPreset !== 'none') ||
              c.name.startsWith('Adjustment:'))
          )
      );
    };

    const pipCandidates = new Map<string, TimelineClip>();
    for (const c of drawActiveClips) {
      if (isRealPipClip(c)) pipCandidates.set(c.id, c);
    }
    if (isRealPipClip(activeOverlayClip)) {
      pipCandidates.set(activeOverlayClip.id, activeOverlayClip);
    }
    const orderedPipClips = Array.from(pipCandidates.values()).sort(
      (a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime
    );

    for (const curPipClip of orderedPipClips) {
      ctx.save();
      const extraVidEntry = extraPipVideoMapRef.current.get(curPipClip.id);
      const pipVid =
        curPipClip.id === activeOverlayClip?.id
          ? pipVideoElRef.current
          : extraVidEntry?.el || null;
      const hasPipVideoFrame = Boolean(
        pipVid &&
          (curPipClip.id === activeOverlayClip?.id
            ? loadedPipUrl && loadedPipUrl === curPipClip.mediaUrl
            : Boolean(extraVidEntry?.url)) &&
          pipVid.readyState >= 2 &&
          pipVid.videoWidth > 0
      );
      const isOverlayImageClip = isImageMediaClip(curPipClip);
      const pipImg = !hasPipVideoFrame
        ? (isOverlayImageClip ? getOrLoadMediaImage(curPipClip.mediaUrl) : null) ||
          getOrLoadMediaImage(
            curPipClip.thumbnailUrl ||
              curPipClip.thumbnailDataUrl ||
              (isImageMediaUrl(curPipClip.mediaUrl) ||
              curPipClip.mediaUrl?.startsWith('blob:')
                ? curPipClip.mediaUrl
                : undefined)
          )
        : null;

      const pipSrcW = hasPipVideoFrame && pipVid
        ? pipVid.videoWidth || w
        : pipImg
        ? pipImg.naturalWidth || w
        : curPipClip.mediaWidth || w;
      const pipSrcH = hasPipVideoFrame && pipVid
        ? pipVid.videoHeight || h
        : pipImg
        ? pipImg.naturalHeight || h
        : curPipClip.mediaHeight || h;

      const ovInterp = interpolateClipAtPlayhead(curPipClip, drawSec);
      const ovDrag =
        liveDragTransform && liveDragTransform.clipId === curPipClip.id
          ? liveDragTransform
          : null;
      const ovScale = ((ovDrag ? ovDrag.scale : ovInterp.scale) ?? 48) / 100;
      const scaledFactor = Math.min(5.0, Math.max(0.08, ovScale <= 1 ? ovScale * 0.55 : 0.55 + (ovScale - 1) * 1.1125));
      const ovMaxW = w * scaledFactor;
      const ovMaxH = h * scaledFactor;
      const pipContained = computeObjectFitContainRect(ovMaxW, ovMaxH, Math.max(1, pipSrcW), Math.max(1, pipSrcH));
      const ovW = pipContained.width;
      const ovH = pipContained.height;

      const ovElapsed = Math.max(0, drawSec - curPipClip.startTime);
      const ovAnim = computeAnimationTransform(curPipClip, drawSec, ovElapsed, ovW, ovH);
      const pipMotionOffset = computeMotionTrackingOverlayOffset(
        curPipClip,
        activeVideoClip,
        dpiScale
      );
      const ovPosX = ovDrag ? ovDrag.posX : ovInterp.posX ?? curPipClip.posX ?? 380;
      const ovPosY = ovDrag ? ovDrag.posY : ovInterp.posY ?? curPipClip.posY ?? -220;
      const ovCenterX = w / 2 + (ovPosX / 1920) * w + ovAnim.offsetX + pipMotionOffset.offsetX;
      const ovCenterY = h / 2 + (ovPosY / 1080) * h + ovAnim.offsetY + pipMotionOffset.offsetY;

      const pipBoundEntry = {
        clipId: curPipClip.id,
        x: (ovCenterX - ovW / 2) / w,
        y: (ovCenterY - ovH / 2) / h,
        w: ovW / w,
        h: ovH / h,
        origPosX: ovPosX,
        origPosY: ovPosY,
        origScale: ovDrag ? ovDrag.scale : ovInterp.scale ?? curPipClip.scale ?? 48,
      };
      overlayBoundsListRef.current.push(pipBoundEntry);
      if (!overlayBoundsRef.current || curPipClip.id === selectedClipId) {
        overlayBoundsRef.current = {
          clipId: pipBoundEntry.clipId,
          x: pipBoundEntry.x,
          y: pipBoundEntry.y,
          w: pipBoundEntry.w,
          h: pipBoundEntry.h,
        };
      }

      ctx.globalAlpha = Math.max(
        0,
        Math.min(1, ((ovInterp.opacity ?? curPipClip.opacity ?? 100) / 100) * ovAnim.alphaMult)
      );
      const rawPipBlend = curPipClip.blendMode || 'normal';
      ctx.globalCompositeOperation = (
        rawPipBlend === 'normal' ? 'source-over' : rawPipBlend
      ) as GlobalCompositeOperation;
      ctx.translate(ovCenterX, ovCenterY);
      const ovRotDeg = (ovInterp.rotation ?? curPipClip.rotation ?? 0) + ovAnim.rotDeg;
      if (ovRotDeg !== 0) {
        ctx.rotate((ovRotDeg * Math.PI) / 180);
      }
      const pipStabScale = computeStabilizeCropScale(curPipClip.stabilizeLevel);
      const pipNonUniformX =
        curPipClip.uniformScale === false && (curPipClip.scale ?? 100) > 0
          ? (curPipClip.scaleX ?? (curPipClip.scale ?? 100)) / (curPipClip.scale ?? 100)
          : 1;
      const pipNonUniformY =
        curPipClip.uniformScale === false && (curPipClip.scale ?? 100) > 0
          ? (curPipClip.scaleY ?? (curPipClip.scale ?? 100)) / (curPipClip.scale ?? 100)
          : 1;
      const ovAnimScaleX = ovAnim.scaleMult * ovAnim.scaleXMult * pipNonUniformX * pipStabScale;
      const ovAnimScaleY = ovAnim.scaleMult * ovAnim.scaleYMult * pipNonUniformY * pipStabScale;
      if (ovAnimScaleX !== 1 || ovAnimScaleY !== 1) {
        ctx.scale(ovAnimScaleX, ovAnimScaleY);
      }

      // Spatial crop + user Corner Radius Mask clip on PIP overlay
      const oL = curPipClip.cropLeft || 0;
      const oT = curPipClip.cropTop || 0;
      const oR = curPipClip.cropRight || 0;
      const oB = curPipClip.cropBottom || 0;
      const cropX = -ovW / 2 + (oL / 100) * ovW;
      const cropY = -ovH / 2 + (oT / 100) * ovH;
      const cropW = Math.max(12, ovW * (1 - (oL + oR) / 100));
      const cropH = Math.max(12, ovH * (1 - (oT + oB) / 100));
      const pipCorner =
        curPipClip.cornerRadius !== undefined
          ? curPipClip.cornerRadius * dpiScale
          : 6 * dpiScale;
      if (pipCorner > 0.5) {
        applyPipRoundedCornerClip(ctx, cropX, cropY, cropW, cropH, pipCorner);
      } else {
        ctx.beginPath();
        ctx.rect(cropX, cropY, cropW, cropH);
        ctx.clip();
      }

      const ovFilter = buildClipCanvasFilterString(curPipClip, globalAdjustments, track3AdjustClip);
      if (ovFilter) ctx.filter = ovFilter;
      const pipFlipX =
        (curPipClip.flipH ? -1 : 1) *
        ((curPipClip.maskType || 'none') === 'mirror' ? -1 : 1);
      const pipFlipY = curPipClip.flipV ? -1 : 1;
      if ((curPipClip.maskFeather ?? 0) <= 0) {
        applyMaskClipToContext(
          ctx,
          curPipClip.maskType,
          ovW,
          ovH,
          dpiScale,
          Boolean(curPipClip.maskInvert),
          curPipClip,
          -ovW / 2,
          -ovH / 2
        );
      }
      ctx.scale(pipFlipX, pipFlipY);

      const pipRawSource = hasPipVideoFrame && pipVid ? pipVid : pipImg;
      let pipCutoutCanvas: HTMLCanvasElement | null = null;
      if (
        curPipClip.autoCutout &&
        pipRawSource &&
        !(pipRawSource instanceof HTMLCanvasElement)
      ) {
        const cutW = Math.min(512, Math.max(2, Math.round(ovW)));
        const cutH = Math.max(2, Math.round((cutW / Math.max(1, ovW)) * ovH));
        pipCutoutCanvas = getCutoutFrameSync(
          curPipClip.id,
          Math.round(drawSec * 20),
          pipRawSource as HTMLVideoElement | HTMLImageElement | ImageBitmap,
          cutW,
          cutH
        );
      }

      const pipBaseSource: CanvasImageSource | null =
        pipCutoutCanvas || (hasPipVideoFrame && pipVid ? pipVid : pipImg);
      const pipChromaCanvas =
        curPipClip.removeBg && pipBaseSource
          ? applyChromaKeyToOffscreenCanvas(
              pipBaseSource,
              ovW,
              ovH,
              curPipClip.chromaColor || 'green',
              curPipClip.chromaTolerance ?? 32,
              curPipClip.chromaSmoothness ?? 16,
              curPipClip.chromaSpill ?? 85,
              'pip'
            )
          : null;
      const pipPostChromaSource = pipChromaCanvas || pipBaseSource;
      const pipGradedCanvas = pipPostChromaSource
        ? applySelectiveColorGradingToOffscreenCanvas(
            pipPostChromaSource,
            ovW,
            ovH,
            curPipClip,
            track3AdjustClip
          )
        : null;
      const pipRetouchInput = pipGradedCanvas || pipPostChromaSource;
      const pipRetouchedCanvas = pipRetouchInput
        ? applyBeautyRetouchToOffscreenCanvas(pipRetouchInput, ovW, ovH, curPipClip)
        : null;
      const pipColorSource = pipRetouchedCanvas || pipGradedCanvas || pipPostChromaSource;
      const pipFeatheredCanvas =
        pipColorSource && (curPipClip.maskFeather ?? 0) > 0
          ? applyFeatheredMaskToOffscreenCanvas(
              pipColorSource,
              ovW,
              ovH,
              curPipClip,
              'pip',
              { flipH: pipFlipX < 0, flipV: pipFlipY < 0 }
            )
          : null;
      const finalPipPreviewSource = pipFeatheredCanvas || pipColorSource;

      if (finalPipPreviewSource) {
        ctx.drawImage(finalPipPreviewSource, -ovW / 2, -ovH / 2, ovW, ovH);
        ctx.save();
        ctx.translate(-ovW / 2, -ovH / 2);
        renderColorAndVignetteOverlays(
          ctx,
          curPipClip,
          globalAdjustments,
          track3AdjustClip,
          ovW,
          ovH
        );
        drawFilmGrainOverlay(
          ctx,
          ovW,
          ovH,
          curPipClip.filmGrain || 0,
          curPipClip.halation || 0,
          drawSec
        );
        ctx.restore();
      } else {
        const ovGrad = ctx.createLinearGradient(-ovW / 2, -ovH / 2, ovW / 2, ovH / 2);
        ovGrad.addColorStop(0, '#0f172a');
        ovGrad.addColorStop(0.55, curPipClip.colorHex || '#EC4899');
        ovGrad.addColorStop(1, '#311042');
        ctx.fillStyle = ovGrad;
        ctx.fillRect(-ovW / 2, -ovH / 2, ovW, ovH);

        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.font = `700 ${Math.max(10, Math.round(ovH * 0.13))}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`▣ PIP: ${curPipClip.name}`, 0, 4 * dpiScale);
      }

      if ((curPipClip.borderWidth || 0) > 0) {
        drawPipBorderOutline(
          ctx,
          cropX,
          cropY,
          cropW,
          cropH,
          pipCorner,
          (curPipClip.borderWidth || 0) * dpiScale,
          curPipClip.borderColor || '#FFFFFF'
        );
      }

      ctx.restore();
    }

    // Render ALL Active Subtitles, Text Clips, and Stickers at Playhead (plus any sticker attached directly to activeVideoClip)
    canvasItemsBoundsRef.current = [];

    const textAndStickerClipsToDraw: TimelineClip[] = [];
    const seenIds = new Set<string>();

    // 0. Render Motif & 3D Procedural VFX (honoring per-track hidden state)
    drawActiveClips.forEach((mc) => {
      if (mc.disabled) return;
      if (trackHiddenMap?.[mc.trackIndex]) return;
      if (mc.motifConfig) {
        renderMotifToCanvas2D(ctx, w, h, mc, drawSec);
      }
      if (mc.vfx3dConfig) {
        const vfxInterp = interpolateClipAtPlayhead(mc, drawSec);
        const vfxDragOverride =
          liveDragTransform && liveDragTransform.clipId === mc.id
            ? liveDragTransform
            : {
                posX: vfxInterp.posX ?? mc.posX,
                posY: vfxInterp.posY ?? mc.posY,
                scale: vfxInterp.scale ?? mc.scale,
                rotation: vfxInterp.rotation ?? mc.rotation,
              };
        const vfxLayout = computeVfx3dCanvasLayout(w, h, mc, mc.vfx3dConfig, vfxDragOverride);
        canvasItemsBoundsRef.current.push({
          clipId: mc.id,
          x: vfxLayout.xNorm,
          y: vfxLayout.yNorm,
          w: vfxLayout.wNorm,
          h: vfxLayout.hNorm,
          origPosX: vfxInterp.posX ?? mc.posX ?? 0,
          origPosY: vfxInterp.posY ?? mc.posY ?? 0,
          origScale: vfxInterp.scale ?? mc.scale ?? 100,
        });
        renderVfx3dClipToCanvas2D(
          ctx,
          w,
          h,
          mc,
          drawSec,
          () => setVfx3dLoadTick((t) => (t + 1) % 1000000),
          'preview',
          vfxDragOverride
        );
      }
    });

    // 1. All active text/sticker clips from drawActiveClips (respecting per-track hidden state)
    drawActiveClips.forEach((c) => {
      if (c.disabled) return;
      const isTextOrSticker =
        c.trackIndex === 2 ||
        c.trackIndex === 6 ||
        (c.trackIndex >= 8 && c.trackIndex <= 12) ||
        Boolean(c.subtitleText) ||
        Boolean(c.stickerEmoji);
      if (!isTextOrSticker) return;
      const isHiddenForTrack =
        trackHiddenMap?.[c.trackIndex] ?? (c.trackIndex === 2 ? Boolean(textTrackHidden) : false);
      if (isHiddenForTrack) return;
      if (c.trackIndex === 0 && !c.subtitleText) return;
      seenIds.add(c.id);
      textAndStickerClipsToDraw.push(c);
    });

    if (textAndStickerClipsToDraw.length > 0 || (drawSubtitleClip && !textTrackHidden) || activeVideoClip?.stickerEmoji) {

      // 2. Fallback if drawSubtitleClip was passed separately
      const fallbackHiddenForTrack = drawSubtitleClip
        ? (trackHiddenMap?.[drawSubtitleClip.trackIndex] ?? (drawSubtitleClip.trackIndex === 2 && textTrackHidden))
        : false;
      if (
        drawSubtitleClip &&
        !drawSubtitleClip.disabled &&
        !fallbackHiddenForTrack &&
        !seenIds.has(drawSubtitleClip.id)
      ) {
        seenIds.add(drawSubtitleClip.id);
        textAndStickerClipsToDraw.push(drawSubtitleClip);
      }

      // 3. Also if activeVideoClip has a stickerEmoji attached directly to it (and stickerType !== 'none')
      if (
        activeVideoClip &&
        !activeVideoClip.disabled &&
        activeVideoClip.stickerEmoji &&
        activeVideoClip.stickerType &&
        activeVideoClip.stickerType !== 'none'
      ) {
        textAndStickerClipsToDraw.push({
          ...activeVideoClip,
          id: activeVideoClip.id,
          posX: activeVideoClip.posX || 0,
          posY: activeVideoClip.posY || 0,
          scale: activeVideoClip.scale ?? 100,
        });
      }

      let stickerCounter = 0;
      textAndStickerClipsToDraw.sort((a, b) => (a.posY ?? 0) - (b.posY ?? 0));

      // Pass 1: Measure exact wrapped heights for all active subtitle items & solve non-overlapping vertical lanes bottom-up
      const subtitleLaneInputs: Array<{ id: string; desiredCenterY: number; halfH: number }> = [];
      for (const itemClip of textAndStickerClipsToDraw) {
        const isStickerOnly = Boolean(itemClip.stickerEmoji && !itemClip.subtitleText);
        if (isStickerOnly) continue;
        const interpolatedItem = interpolateClipAtPlayhead(itemClip, drawSec);
        const itemDrag =
          liveDragTransform && liveDragTransform.clipId === itemClip.id ? liveDragTransform : null;
        const itemPosY = itemDrag
          ? itemDrag.posY
          : interpolatedItem.posY ?? itemClip.posY ?? 0;
        const rawScalePct =
          itemClip.uniformScale === false
            ? (itemDrag ? itemDrag.scale : itemClip.scaleY ?? interpolatedItem.scale ?? itemClip.scale) ?? 100
            : (itemDrag ? itemDrag.scale : interpolatedItem.scale ?? itemClip.scale) ?? 100;
        const scaleMult = Math.max(0.2, rawScalePct / 100);
        const desiredTy = h - Math.max(26, h * 0.1) + (itemPosY / 1080) * h;

        const rawTxt = itemClip.subtitleText || itemClip.stickerText || itemClip.name || '';
        const mFont = Math.max(14, Math.round(((itemClip.fontSize || 28) / 450) * h));
        ctx.font = formatCanvasFontDeclaration({
          fontFamily: itemClip.fontFamily,
          fontSizePx: mFont,
          bold: itemClip.textBold,
          italic: itemClip.textItalic,
        });
        const pass1LsPx = (itemClip.letterSpacing ?? 0) * dpiScale;
        const pass1CtxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
        if ('letterSpacing' in ctx) {
          pass1CtxWithSpacing.letterSpacing = Math.abs(pass1LsPx) > 0.05 ? `${pass1LsPx.toFixed(1)}px` : '0px';
        }
        const mMaxW = Math.max(120, w * 0.82);
        let lineCount = 0;
        let maxMeasuredW = 0;
        for (const para of rawTxt.split('\n')) {
          const words = para.split(/\s+/).filter(Boolean);
          if (words.length <= 1) {
            if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(para) && ctx.measureText(para).width > mMaxW) {
              let cLine = '';
              for (const ch of Array.from(para)) {
                const cand = cLine + ch;
                if (cLine && ctx.measureText(cand).width > mMaxW) {
                  maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(cLine).width);
                  lineCount++;
                  cLine = ch;
                } else {
                  cLine = cand;
                }
              }
              if (cLine) {
                maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(cLine).width);
                lineCount++;
              }
            } else {
              maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(para).width);
              lineCount++;
            }
          } else {
            let cur = words[0];
            for (let wi = 1; wi < words.length; wi++) {
              const cand = cur + ' ' + words[wi];
              if (ctx.measureText(cand).width <= mMaxW) {
                cur = cand;
              } else {
                maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(cur).width);
                lineCount++;
                cur = words[wi];
              }
            }
            maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(cur).width);
            lineCount++;
          }
        }
        lineCount = Math.max(1, lineCount);
        if ('letterSpacing' in ctx) {
          pass1CtxWithSpacing.letterSpacing = '0px';
        }
        const effScale = maxMeasuredW > mMaxW && maxMeasuredW > 0 ? mMaxW / maxMeasuredW : 1;
        const effFont = Math.max(12, Math.round(mFont * effScale));
        const lh = Math.round(effFont * Math.max(0.8, Math.min(2.5, itemClip.lineHeight ?? 1.25)));
        const realHalfH = ((lineCount * lh) / 2 + Math.round(8 * dpiScale) + 3) * scaleMult;

        subtitleLaneInputs.push({
          id: itemClip.id,
          desiredCenterY: desiredTy,
          halfH: realHalfH,
        });
      }
      const solvedSubtitleCenterY = resolveVerticalSubtitleLanes(subtitleLaneInputs, h, {
        minGap: Math.max(12, Math.round(h * 0.024)),
        topMargin: 10,
        bottomMargin: Math.max(16, Math.round(h * 0.032)),
      });

      textAndStickerClipsToDraw.forEach((itemClip) => {
        ctx.save();
        const interpolatedItem = interpolateClipAtPlayhead(itemClip, drawSec);
        const itemDrag =
          liveDragTransform && liveDragTransform.clipId === itemClip.id
            ? liveDragTransform
            : null;
        const itemPosX = itemDrag
          ? itemDrag.posX
          : interpolatedItem.posX ?? itemClip.posX ?? 0;
        const itemPosY = itemDrag
          ? itemDrag.posY
          : interpolatedItem.posY ?? itemClip.posY ?? 0;
        const isStickerOnly = Boolean(itemClip.stickerEmoji && !itemClip.subtitleText);
        // Only offset centered unpositioned stickers (posX === 0 && posY === 0) so dragged stickers never shift centered ones
        const isCenteredUnpositioned = itemPosX === 0 && itemPosY === 0;
        const autoOffsetIdx = isStickerOnly && isCenteredUnpositioned ? stickerCounter++ : 0;
        const autoOffsetX =
          isStickerOnly && isCenteredUnpositioned && autoOffsetIdx > 0
            ? (autoOffsetIdx % 2 === 1 ? 1 : -1) * Math.ceil(autoOffsetIdx / 2) * 95 * dpiScale
            : 0;
        const autoOffsetY =
          isStickerOnly && isCenteredUnpositioned && autoOffsetIdx > 0
            ? Math.floor(autoOffsetIdx / 3) * 75 * dpiScale
            : 0;

        const ovItemMotion = computeMotionTrackingOverlayOffset(
          itemClip,
          activeVideoClip,
          dpiScale
        );
        const tx = w / 2 + (itemPosX / 1920) * w + autoOffsetX + ovItemMotion.offsetX;
        let ty =
          (isStickerOnly ? h * 0.42 : h - Math.max(26, h * 0.1)) +
          (itemPosY / 1080) * h +
          autoOffsetY +
          ovItemMotion.offsetY;
        if (!isStickerOnly && solvedSubtitleCenterY[itemClip.id] !== undefined) {
          ty = solvedSubtitleCenterY[itemClip.id] + ovItemMotion.offsetY;
        }
        const rawScalePct =
          itemClip.uniformScale === false
            ? (itemDrag ? itemDrag.scale : itemClip.scaleY ?? interpolatedItem.scale ?? itemClip.scale) ?? 100
            : (itemDrag ? itemDrag.scale : interpolatedItem.scale ?? itemClip.scale) ?? 100;
        const textScale = Math.max(0.1, rawScalePct / 100);
        const scaleXFactor =
          ((itemClip.uniformScale === false
            ? itemClip.scaleX ?? rawScalePct
            : rawScalePct) /
            100) *
          (itemClip.flipH ? -1 : 1);
        const scaleYFactor =
          ((itemClip.uniformScale === false
            ? itemClip.scaleY ?? rawScalePct
            : rawScalePct) /
            100) *
          (itemClip.flipV ? -1 : 1);
        const itemElapsed = Math.max(0, drawSec - itemClip.startTime);
        const itemAnim = computeAnimationTransform(itemClip, drawSec, itemElapsed, w, h);
        const rotDeg =
          (itemDrag && itemDrag.rotation !== undefined
            ? itemDrag.rotation
            : interpolatedItem.rotation ?? itemClip.rotation ?? 0) + itemAnim.rotDeg;
        const itemAlpha = Math.max(
          0,
          Math.min(1, ((interpolatedItem.opacity ?? itemClip.opacity ?? 100) / 100) * itemAnim.alphaMult)
        );

        ctx.globalAlpha = itemAlpha;
        const ovBlend = itemClip.blendMode || 'normal';
        ctx.globalCompositeOperation = (ovBlend === 'normal' ? 'source-over' : ovBlend) as GlobalCompositeOperation;

        ctx.translate(tx + itemAnim.offsetX, ty + itemAnim.offsetY);
        if (rotDeg) {
          ctx.rotate((rotDeg * Math.PI) / 180);
        }
        ctx.scale(
          scaleXFactor * itemAnim.scaleMult * itemAnim.scaleXMult,
          scaleYFactor * itemAnim.scaleMult * itemAnim.scaleYMult
        );

        if (isStickerOnly && itemClip.stickerEmoji) {
          const emojiSize = Math.max(
            38,
            Math.round(((itemClip.fontSize || 64) / 450) * h)
          );

          // 1. Check if this sticker is a Country Flag (render real waving graphic flag image, NEVER 2-letter text, NO white border!)
          const flagIso =
            extractFlagIsoCode(itemClip.stickerEmoji) ||
            (itemClip.stickerType === 'world_flag'
              ? extractFlagIsoCode(itemClip.name) || 'VN'
              : null);
          const badgeDef =
            !flagIso
              ? findGraphicBadgeByIconOrText(itemClip.stickerEmoji) ||
                findGraphicBadgeByIconOrText(itemClip.name)
              : null;

          // Stickers, badges, and country flags are rendered clean & static (đứng yên) for zero stutter/lag
          let hitBoxW = emojiSize * 1.5;
          let hitBoxH = emojiSize * 1.5;

          if (flagIso) {
            const flagW = Math.round(emojiSize * 1.55);
            const flagH = Math.round(emojiSize * 1.04);
            hitBoxW = flagW * 1.15;
            hitBoxH = flagH * 1.15;
            const flagImg = getOrCreateFlagCanvasImage(flagIso, () =>
              setFlagTick((t) => t + 1)
            );
            ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
            ctx.shadowBlur = Math.max(4, Math.round(8 * dpiScale));
            if (flagImg && flagImg.complete && flagImg.naturalWidth > 0) {
              // Clean static SVG graphic without broken waving slices
              ctx.drawImage(flagImg, -flagW / 2, -flagH / 2, flagW, flagH);
            } else {
              ctx.fillStyle = '#DA251D';
              ctx.beginPath();
              ctx.roundRect(-flagW / 2, -flagH / 2, flagW, flagH, 8 * dpiScale);
              ctx.fill();
              ctx.fillStyle = '#FFFF00';
              ctx.beginPath();
              ctx.arc(0, 0, flagH * 0.24, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.shadowBlur = 0;

            // Optional custom text caption below flag sticker when user edits stickerText
            const customFlagText = (itemClip.stickerText || '').trim();
            if (customFlagText) {
              const capFontPx = Math.max(13, Math.round(emojiSize * 0.32));
              ctx.font = formatCanvasFontDeclaration({
                fontFamily: itemClip.fontFamily,
                fontSizePx: capFontPx,
                bold: true,
                weightOverride: '800',
              });
              const capW = ctx.measureText(customFlagText).width + capFontPx * 1.2;
              const capH = capFontPx * 1.45;
              const capY = flagH / 2 + capH * 0.62;
              ctx.fillStyle =
                itemClip.textBgColor && itemClip.textBgColor !== 'transparent'
                  ? itemClip.textBgColor
                  : 'rgba(15, 23, 42, 0.88)';
              ctx.beginPath();
              ctx.roundRect(-capW / 2, capY - capH / 2, capW, capH, 6 * dpiScale);
              ctx.fill();
              ctx.fillStyle = itemClip.textColor || '#FFFFFF';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(customFlagText, 0, capY);
              hitBoxW = Math.max(hitBoxW, capW * 1.08);
              hitBoxH = flagH + capH * 1.4;
            }
          } else if (badgeDef) {
            // 2. Render Rich Graphic CTA / YouTube / Social Banner Badge with editable stickerText & stickerSubText
            const mainTextToDraw =
              itemClip.stickerText !== undefined
                ? itemClip.stickerText
                : badgeDef.badgeText || badgeDef.icon;
            const subTextToDraw =
              itemClip.stickerSubText !== undefined
                ? itemClip.stickerSubText
                : badgeDef.badgeSubText || '';
            const mainFontPx = Math.max(16, Math.round(emojiSize * 0.42));
            const subFontPx = Math.max(11, Math.round(emojiSize * 0.24));
            ctx.font = formatCanvasFontDeclaration({
              fontFamily: itemClip.fontFamily,
              fontSizePx: mainFontPx,
              weightOverride: '900',
            });
            const mainW = ctx.measureText(mainTextToDraw || ' ').width;
            const subW = subTextToDraw ? subFontPx * subTextToDraw.length * 0.62 : 0;
            const pillW = Math.max(mainW, subW) + mainFontPx * 2.2;
            const pillH = subTextToDraw ? mainFontPx * 2.15 : mainFontPx * 1.65;
            hitBoxW = pillW * 1.08;
            hitBoxH = pillH * 1.12;

            ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
            ctx.shadowBlur = Math.max(8, Math.round(14 * dpiScale));
            ctx.fillStyle =
              itemClip.textBgColor && itemClip.textBgColor !== 'transparent'
                ? itemClip.textBgColor
                : badgeDef.badgeBg || '#E11D48';
            ctx.beginPath();
            ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, Math.min(pillH / 2, 14 * dpiScale));
            ctx.fill();

            ctx.shadowBlur = 0;
            ctx.strokeStyle = itemClip.textStrokeColor || badgeDef.badgeAccent || '#FFFFFF';
            ctx.lineWidth = Math.max(2, 3 * dpiScale);
            ctx.beginPath();
            ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, Math.min(pillH / 2, 14 * dpiScale));
            ctx.stroke();

            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = itemClip.textColor || '#FFFFFF';
            ctx.font = formatCanvasFontDeclaration({
              fontFamily: itemClip.fontFamily,
              fontSizePx: mainFontPx,
              weightOverride: '900',
            });
            ctx.fillText(
              mainTextToDraw,
              0,
              subTextToDraw ? -pillH * 0.16 : 0
            );

            if (subTextToDraw) {
              ctx.fillStyle = badgeDef.badgeAccent || '#FDE047';
              ctx.font = formatCanvasFontDeclaration({
                fontFamily: itemClip.fontFamily,
                fontSizePx: subFontPx,
                weightOverride: '800',
              });
              ctx.fillText(subTextToDraw, 0, pillH * 0.24);
            }
          } else {
            // 3. Standard Emoji / Face Icon / Symbol Sticker (+ optional editable stickerText badge)
            const emojiImg = getOrCreateEmojiCanvasImage(itemClip.stickerEmoji, () =>
              setFlagTick((t) => t + 1)
            );
            ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
            ctx.shadowBlur = Math.max(6, Math.round(12 * dpiScale));
            if (emojiImg && emojiImg.complete && emojiImg.naturalWidth > 0) {
              ctx.drawImage(emojiImg, -emojiSize / 2, -emojiSize / 2, emojiSize, emojiSize);
            } else {
              ctx.font = `${emojiSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(itemClip.stickerEmoji, 0, 0);
            }

            const customEmojiText = (itemClip.stickerText || '').trim();
            if (customEmojiText) {
              ctx.shadowBlur = 0;
              const capFontPx = Math.max(14, Math.round(emojiSize * 0.34));
              ctx.font = formatCanvasFontDeclaration({
                fontFamily: itemClip.fontFamily,
                fontSizePx: capFontPx,
                weightOverride: '800',
              });
              const capW = ctx.measureText(customEmojiText).width + capFontPx * 1.25;
              const capH = capFontPx * 1.5;
              const capY = emojiSize * 0.64;
              ctx.fillStyle =
                itemClip.textBgColor && itemClip.textBgColor !== 'transparent'
                  ? itemClip.textBgColor
                  : 'rgba(15, 23, 42, 0.9)';
              ctx.beginPath();
              ctx.roundRect(-capW / 2, capY - capH / 2, capW, capH, 7 * dpiScale);
              ctx.fill();
              ctx.strokeStyle = itemClip.textStrokeColor || '#00CAE0';
              ctx.lineWidth = Math.max(1.5, 2 * dpiScale);
              ctx.stroke();
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = itemClip.textColor || '#FFFFFF';
              ctx.fillText(customEmojiText, 0, capY);
              hitBoxW = Math.max(hitBoxW, capW * 1.08);
              hitBoxH = emojiSize * 1.5 + capH;
            }
          }

          const boxW = hitBoxW * textScale;
          const boxH = hitBoxH * textScale;
          const boundEntry = {
            clipId: itemClip.id,
            x: (tx - boxW / 2) / w,
            y: (ty - boxH / 2) / h,
            w: boxW / w,
            h: boxH / h,
            origPosX: itemClip.posX || 0,
            origPosY: itemClip.posY || 0,
            origScale: itemClip.scale ?? 100,
          };
          canvasItemsBoundsRef.current.push(boundEntry);
        } else if (itemClip.subtitleText && needsLetterRendering(itemClip)) {
          if (itemClip.fontFamily) {
            void ensureStudioFontsLoaded([itemClip.fontFamily]);
          }
          const layout = drawAnimatedText(ctx, itemClip, { w, h, dpiScale, elapsedSec: itemElapsed });
          const animatedBoxW = layout.boxW * textScale;
          const animatedBoxH = layout.boxH * textScale;
          canvasItemsBoundsRef.current.push({
            clipId: itemClip.id,
            x: (tx - animatedBoxW / 2) / w,
            y: (ty - animatedBoxH / 2) / h,
            w: animatedBoxW / w,
            h: animatedBoxH / h,
            origPosX: itemClip.posX || 0,
            origPosY: itemClip.posY || 0,
            origScale: itemClip.scale ?? 100,
          });
        } else {
          if (itemClip.fontFamily) {
            void ensureStudioFontsLoaded([itemClip.fontFamily]);
          }
          const fontSize = Math.max(
            14,
            Math.round(((itemClip.fontSize || 28) / 450) * h)
          );
          ctx.font = formatCanvasFontDeclaration({
            fontFamily: itemClip.fontFamily,
            fontSizePx: fontSize,
            bold: itemClip.textBold,
            italic: itemClip.textItalic,
          });
          const resolvedAlign: 'left' | 'center' | 'right' = itemClip.textAlign || 'center';
          ctx.textAlign = resolvedAlign;
          ctx.lineJoin = 'round';
          ctx.miterLimit = 2;
          const textStr = itemClip.subtitleText || itemClip.stickerText || itemClip.name;
          const maxSafeTextW = Math.max(120, w * 0.82);
          const lsPx = (itemClip.letterSpacing ?? 0) * dpiScale;
          const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
          if ('letterSpacing' in ctx) {
            ctxWithSpacing.letterSpacing = Math.abs(lsPx) > 0.05 ? `${lsPx.toFixed(1)}px` : '0px';
          }

          // Multi-line auto-wrap bounded by viewport safe zone
          const rawParas = textStr.split('\n');
          const lines: string[] = [];
          for (const para of rawParas) {
            const words = para.split(/\s+/).filter(Boolean);
            if (words.length <= 1) {
              if (
                /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(para) &&
                ctx.measureText(para).width > maxSafeTextW
              ) {
                let cLine = '';
                for (const ch of Array.from(para)) {
                  const cand = cLine + ch;
                  if (cLine && ctx.measureText(cand).width > maxSafeTextW) {
                    lines.push(cLine);
                    cLine = ch;
                  } else {
                    cLine = cand;
                  }
                }
                if (cLine) lines.push(cLine);
              } else {
                lines.push(para);
              }
              continue;
            }
            let cur = words[0];
            for (let i = 1; i < words.length; i++) {
              const word = words[i];
              const test = cur + ' ' + word;
              if (ctx.measureText(test).width <= maxSafeTextW) {
                cur = test;
              } else {
                lines.push(cur);
                cur = word;
              }
            }
            lines.push(cur);
          }
          const activeLines = lines.length > 0 ? lines : [textStr];
          let maxLineW = Math.max(...activeLines.map((l) => ctx.measureText(l).width));

          // Auto-scale font size down if text exceeds viewport width
          let activeFontSize = fontSize;
          if (maxLineW > maxSafeTextW && maxLineW > 0) {
            const scaleDown = maxSafeTextW / maxLineW;
            activeFontSize = Math.max(12, Math.round(activeFontSize * scaleDown));
            ctx.font = formatCanvasFontDeclaration({
              fontFamily: itemClip.fontFamily,
              fontSizePx: activeFontSize,
              bold: itemClip.textBold,
              italic: itemClip.textItalic,
            });
            maxLineW = Math.max(...activeLines.map((l) => ctx.measureText(l).width));
          }

          const lineHeightMult = Math.max(0.8, Math.min(2.5, itemClip.lineHeight ?? 1.25));
          const lineHeight = Math.round(activeFontSize * lineHeightMult);
          const totalTextH = activeLines.length * lineHeight;
          const padX = Math.round(14 * dpiScale);
          const padY = Math.round(8 * dpiScale);
          const boxW = maxLineW + padX * 2;
          const boxH = totalTextH + padY * 2;

          const resolvedTextBg = resolveColorWithAlpha(itemClip.textBgColor, itemClip.textBgOpacity);
          if (resolvedTextBg !== 'transparent') {
            ctx.fillStyle = resolvedTextBg;
            ctx.beginPath();
            ctx.roundRect(
              -boxW / 2,
              -boxH / 2,
              boxW,
              boxH,
              6 * dpiScale
            );
            ctx.fill();
          }

          if (itemClip.textShadow !== false) {
            ctx.shadowColor = itemClip.textShadowColor || 'rgba(0,0,0,0.9)';
            ctx.shadowBlur = Math.max(2, Math.round((itemClip.textShadowBlur ?? 7) * dpiScale));
            ctx.shadowOffsetY = Math.max(1.5, Math.round(2.5 * dpiScale));
          }

          const strokeW =
            itemClip.textStrokeWidth !== undefined
              ? itemClip.textStrokeWidth === 0
                ? 0
                : Math.max(0.5, itemClip.textStrokeWidth * dpiScale)
              : Math.max(2.5, Math.round(activeFontSize * 0.16));
          const hasStroke = strokeW > 0 && itemClip.textStrokeColor !== 'transparent';
          ctx.lineWidth = strokeW;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = itemClip.textStrokeColor || 'rgba(0,0,0,0.95)';
          ctx.fillStyle = itemClip.textColor || '#FFFFFF';

          const useFauxItalicSkew =
            Boolean(itemClip.textItalic) && needsCanvasFauxItalic(itemClip.fontFamily);
          ctx.save();
          if (useFauxItalicSkew) {
            ctx.transform(1, 0, -0.2, 1, 0, 0);
          }
          const startY = -boxH / 2 + padY + activeFontSize * 0.85;
          const drawX =
            resolvedAlign === 'left'
              ? -maxLineW / 2
              : resolvedAlign === 'right'
              ? maxLineW / 2
              : 0;
          activeLines.forEach((l, idx) => {
            const lineY = startY + idx * lineHeight;
            if (hasStroke) ctx.strokeText(l, drawX, lineY);
            ctx.fillText(l, drawX, lineY);
            if (itemClip.textUnderline) {
              const lw = ctx.measureText(l).width;
              const ulY = lineY + Math.max(2, activeFontSize * 0.12);
              const ulStartX =
                resolvedAlign === 'left'
                  ? drawX
                  : resolvedAlign === 'right'
                  ? drawX - lw
                  : -lw / 2;
              ctx.save();
              ctx.fillRect(ulStartX, ulY, lw, Math.max(1.5, activeFontSize * 0.08));
              ctx.restore();
            }
          });
          ctx.restore();

          const totalBoxW = boxW * textScale;
          const totalBoxH = boxH * textScale;
          const boundEntry = {
            clipId: itemClip.id,
            x: (tx - totalBoxW / 2) / w,
            y: (ty - totalBoxH / 2) / h,
            w: totalBoxW / w,
            h: totalBoxH / h,
            origPosX: itemClip.posX || 0,
            origPosY: itemClip.posY || 0,
            origScale: itemClip.scale ?? 100,
          };
          canvasItemsBoundsRef.current.push(boundEntry);
        }
        ctx.restore();
      });
    }

    // Center Alignment Laser Crosshair Guides when dragging overlays near center (0, 0)
    if ((showCenterCrosshair.x || showCenterCrosshair.y) && !isHighResExport) {
      ctx.save();
      ctx.setLineDash([6 * dpiScale, 4 * dpiScale]);
      ctx.lineWidth = Math.max(1.2, 1.6 * dpiScale);
      if (showCenterCrosshair.x) {
        ctx.strokeStyle = '#00E5CC';
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.stroke();
      }
      if (showCenterCrosshair.y) {
        ctx.strokeStyle = '#00E5CC';
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();
      }
      if (showCenterCrosshair.x && showCenterCrosshair.y) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 5 * dpiScale, 0, Math.PI * 2);
        ctx.fillStyle = '#00E5CC';
        ctx.fill();
      }
      ctx.restore();
    }

    // Real pixel-sampled RGB Parade & Luminance IRE when Scopes HUD is active
    if (showScopes && !isHighResExport) {
      try {
        if (!scopeSampleCanvasRef.current) {
          scopeSampleCanvasRef.current = document.createElement('canvas');
          scopeSampleCanvasRef.current.width = 48;
          scopeSampleCanvasRef.current.height = 27;
        }
        const sc = scopeSampleCanvasRef.current;
        const sCtx = sc.getContext('2d', { willReadFrequently: true });
        if (sCtx) {
          sCtx.drawImage(canvas, 0, 0, sc.width, sc.height);
          const pixels = sCtx.getImageData(0, 0, sc.width, sc.height).data;
          const scopeRes = analyzeFrameColorScopes(pixels, sc.width, sc.height, {
            stride: 1,
            paradeColumns: 8,
            maxVectorPoints: 64,
          });
          const bins = new Float32Array(24);
          for (let i = 0; i < 8; i++) {
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            for (let k = 0; k < 32; k++) {
              const binIdx = i * 32 + k;
              rSum += scopeRes.histogram.red[binIdx] || 0;
              gSum += scopeRes.histogram.green[binIdx] || 0;
              bSum += scopeRes.histogram.blue[binIdx] || 0;
            }
            bins[i] = rSum;
            bins[8 + i] = gSum;
            bins[16 + i] = bSum;
          }
          const maxBin = Math.max(1, ...bins);
          for (let bIdx = 0; bIdx < 24; bIdx++) {
            const barEl = scopeBarElsRef.current[bIdx];
            if (barEl) {
              const pct = Math.max(6, Math.min(100, Math.round((bins[bIdx] / maxBin) * 100)));
              barEl.style.height = `${pct}%`;
            }
          }
          if (scopeIreLabelRef.current) {
            const avgIre = Math.max(0, Math.min(100, Math.round((scopeRes.histogram.stats.luma.mean / 255) * 100)));
            const clipPct = Math.round(scopeRes.clipping.highlightClippedPct);
            const crushPct = Math.round(scopeRes.clipping.shadowClippedPct);
            scopeIreLabelRef.current.textContent = `IRE ${avgIre} · C:${clipPct}% · B:${crushPct}%`;
          }
        }
      } catch {
        // Ignore cross-origin canvas read errors
      }
    }

    // Release frame-drop scrub gate and catch up once if cursor moved while this frame was drawing
    if (scrubRenderBusyRef.current) {
      scrubRenderBusyRef.current = false;
      const latestPending = liveScrubSecRef.current;
      if (
        latestPending !== null &&
        Math.abs(latestPending - drawSec) > 0.004 &&
        scrubCatchupRafRef.current === null &&
        typeof window !== 'undefined' &&
        typeof window.requestAnimationFrame === 'function'
      ) {
        scrubCatchupRafRef.current = window.requestAnimationFrame(() => {
          scrubCatchupRafRef.current = null;
          if (liveScrubSecRef.current !== null && !scrubRenderBusyRef.current) {
            scrubRenderBusyRef.current = true;
            React.startTransition(() => {
              setVideoFrameReadyTick((t) => (t + 1) % 1000000);
            });
          }
        });
      }
    }
  }, [
    playheadSec,
    selectedClipId,
    activeVideoClip,
    activeSubtitleClip,
    activeOverlayClip,
    activeClipsAtPlayhead,
    aspectRatio,
    previewQuality,
    proxyEnabled,
    videoTrackHidden,
    textTrackHidden,
    overlayTrackHidden,
    trackHiddenMap,
    allClips,
    globalAdjustments,
    blurredPadding916,
    showCenterCrosshair,
    showCanvasBoundingBox,
    showScopes,
    showBeforeAfterSplit,
    splitComparePercent,
    liveDragTransform,
    fontLoadTick,
    canvasW,
    canvasH,
    exportDimensionsOverride,
    effectiveCropMode,
    fps,
    isPlaying,
    videoFrameReadyTick,
    flagTick,
    vfx3dLoadTick,
  ]);

  const handleCaptureStillFrame = () => {
    if (onExportStillFrame) {
      onExportStillFrame();
      return;
    }
    const cvs = canvasRef.current;
    if (!cvs) return;
    try {
      const dataUrl = cvs.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `tdocut-frame-${formatTimecode(playheadSec, fps).replace(/:/g, '-')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // Ignore cross-origin tainted canvas error
    }
  };

  const handleFullscreen = () => {
    const el = previewContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  const applyClipTransform = (
    targetClipId: string | undefined,
    nextPosX: number,
    nextPosY: number,
    nextScale?: number,
    nextRotation?: number,
    nextFlipH?: boolean,
    nextFlipV?: boolean
  ) => {
    if (targetClipId && onUpdateSpecificClipTransform) {
      onUpdateSpecificClipTransform(
        targetClipId,
        nextPosX,
        nextPosY,
        nextScale,
        nextRotation,
        nextFlipH,
        nextFlipV
      );
    } else if (onDirectTransformChange) {
      onDirectTransformChange(nextPosX, nextPosY, nextScale, nextRotation, nextFlipH, nextFlipV);
    } else if (onUpdateClipPosition) {
      onUpdateClipPosition(nextPosX, nextPosY);
    }
  };

  const scheduleDragTransformUpdate = (
    clipId: string,
    posX: number,
    posY: number,
    scale: number,
    rotation?: number
  ) => {
    const payload = { clipId, posX, posY, scale, rotation };
    pendingDragTransformRef.current = payload;
    if (dragRafIdRef.current === null) {
      dragRafIdRef.current = window.requestAnimationFrame(() => {
        dragRafIdRef.current = null;
        const latest = pendingDragTransformRef.current;
        if (latest) {
          setLiveDragTransform(latest);
        }
      });
    }
  };

  const seekPlayheadTo = (sec: number) => {
    if (onSeekPlayhead) onSeekPlayhead(sec);
    else if (onJumpToTimecode) onJumpToTimecode(sec);
  };

  const getActiveSelectedCanvasClip = (): TimelineClip | undefined => {
    if (selectedClip && (!selectedClipId || selectedClip.id === selectedClipId)) {
      return selectedClip;
    }
    if (selectedClipId && activeClipsAtPlayhead && activeClipsAtPlayhead.length > 0) {
      const fromActive = activeClipsAtPlayhead.find((c) => c.id === selectedClipId);
      if (fromActive) return fromActive;
    }
    if (selectedClipId && activeSubtitleClip?.id === selectedClipId) return activeSubtitleClip;
    if (selectedClipId && activeOverlayClip?.id === selectedClipId) return activeOverlayClip;
    return selectedClip || activeVideoClip || activeSubtitleClip || activeOverlayClip;
  };

  // Mobile Touch Gestures on Canvas: Pinch-to-zoom & pan video, 1-finger drag reposition, tap to play
  const lastTextTapRef = useRef<{
    clipId: string;
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const canvasTouchStateRef = useRef<{
    isPinch: boolean;
    initialPinchDist: number;
    initialScale: number;
    initialPosX: number;
    initialPosY: number;
    initialCenterX: number;
    initialCenterY: number;
    targetClipId?: string;
    targetClipRotation?: number;
    tappedTextClipId?: string;
    startX: number;
    startY: number;
    startTime: number;
    hasMoved: boolean;
  }>({
    isPinch: false,
    initialPinchDist: 0,
    initialScale: 100,
    initialPosX: 0,
    initialPosY: 0,
    initialCenterX: 0,
    initialCenterY: 0,
    startX: 0,
    startY: 0,
    startTime: 0,
    hasMoved: false,
  });

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (effectiveCropMode) {
      return;
    }
    const target = getActiveSelectedCanvasClip();
    if (e.touches.length === 2) {
      // 2 fingers: Pinch to zoom video scale + pan
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const cx = (t0.clientX + t1.clientX) / 2;
      const cy = (t0.clientY + t1.clientY) / 2;
      canvasTouchStateRef.current = {
        isPinch: true,
        initialPinchDist: Math.max(10, dist),
        initialScale: target?.scale ?? 100,
        initialPosX: target?.posX ?? 0,
        initialPosY: target?.posY ?? 0,
        initialCenterX: cx,
        initialCenterY: cy,
        targetClipId: target?.id,
        targetClipRotation: target?.rotation ?? 0,
        startX: cx,
        startY: cy,
        startTime: Date.now(),
        hasMoved: false,
      };
      if (target) {
        onSelectClipFromCanvas?.(target.id);
        setShowCanvasBoundingBox(true);
      }
    } else if (e.touches.length === 1) {
      // 1 finger: Check if user touched any Text/Sticker item on canvas first
      const t0 = e.touches[0];
      const canvas = canvasRef.current;
      let matchedItem = false;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const nx = (t0.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (t0.clientY - rect.top) / Math.max(1, rect.height);

        for (let i = canvasItemsBoundsRef.current.length - 1; i >= 0; i--) {
          const b = canvasItemsBoundsRef.current[i];
          const matchedClip = activeClipsAtPlayhead.find((c) => c.id === b.clipId);
          const rotRad = ((matchedClip?.rotation ?? 0) * Math.PI) / 180;
          const cx = b.x + b.w / 2;
          const cy = b.y + b.h / 2;
          const rdx = nx - cx;
          const rdy = ny - cy;
          const localNx = cx + rdx * Math.cos(-rotRad) - rdy * Math.sin(-rotRad);
          const localNy = cy + rdx * Math.sin(-rotRad) + rdy * Math.cos(-rotRad);
          const cornerList: Array<{
            handle: 'nw' | 'ne' | 'sw' | 'se';
            cx: number;
            cy: number;
          }> = [
            { handle: 'nw', cx: b.x, cy: b.y },
            { handle: 'ne', cx: b.x + b.w, cy: b.y },
            { handle: 'sw', cx: b.x, cy: b.y + b.h },
            { handle: 'se', cx: b.x + b.w, cy: b.y + b.h },
          ];
          let hitCorner: 'nw' | 'ne' | 'sw' | 'se' | null = null;
          for (const corner of cornerList) {
            if (Math.hypot(localNx - corner.cx, localNy - corner.cy) <= 0.055) {
              hitCorner = corner.handle;
              break;
            }
          }
          if (hitCorner) {
            onCanvasDragStart?.();
            onSelectClipFromCanvas?.(b.clipId);
            setShowCanvasBoundingBox(true);
            setLiveDragTransform({
              clipId: b.clipId,
              posX: b.origPosX,
              posY: b.origPosY,
              scale: b.origScale,
              rotation: matchedClip?.rotation,
            });
            setDraggingCanvasObj({
              clipId: b.clipId,
              mode: 'resize',
              handle: hitCorner,
              startX: t0.clientX,
              startY: t0.clientY,
              origPosX: b.origPosX,
              origPosY: b.origPosY,
              origScale: b.origScale,
              origRotation: matchedClip?.rotation,
            });
            matchedItem = true;
            break;
          }

          if (
            localNx >= b.x - 0.04 &&
            localNx <= b.x + b.w + 0.04 &&
            localNy >= b.y - 0.04 &&
            localNy <= b.y + b.h + 0.04
          ) {
            onCanvasDragStart?.();
            onSelectClipFromCanvas?.(b.clipId);
            setShowCanvasBoundingBox(true);
            const isEditableTextLayer = Boolean(
              matchedClip &&
                !matchedClip.stickerEmoji &&
                matchedClip.trackIndex !== 6 &&
                (matchedClip.subtitleText || matchedClip.trackIndex === 2)
            );
            canvasTouchStateRef.current = {
              isPinch: false,
              initialPinchDist: 0,
              initialScale: b.origScale,
              initialPosX: b.origPosX,
              initialPosY: b.origPosY,
              initialCenterX: t0.clientX,
              initialCenterY: t0.clientY,
              targetClipId: b.clipId,
              targetClipRotation: matchedClip?.rotation ?? 0,
              tappedTextClipId: isEditableTextLayer ? b.clipId : undefined,
              startX: t0.clientX,
              startY: t0.clientY,
              startTime: Date.now(),
              hasMoved: false,
            };
            setLiveDragTransform({
              clipId: b.clipId,
              posX: b.origPosX,
              posY: b.origPosY,
              scale: b.origScale,
              rotation: matchedClip?.rotation,
            });
            setDraggingCanvasObj({
              clipId: b.clipId,
              mode: 'move',
              startX: t0.clientX,
              startY: t0.clientY,
              origPosX: b.origPosX,
              origPosY: b.origPosY,
              origScale: b.origScale,
              origRotation: matchedClip?.rotation,
            });
            matchedItem = true;
            break;
          }
        }
      }

      if (!matchedItem && canvas) {
        const rect = canvas.getBoundingClientRect();
        const nx = (t0.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (t0.clientY - rect.top) / Math.max(1, rect.height);
        for (let i = overlayBoundsListRef.current.length - 1; i >= 0; i--) {
          const ovBox = overlayBoundsListRef.current[i];
          if (
            nx >= ovBox.x - 0.02 &&
            nx <= ovBox.x + ovBox.w + 0.02 &&
            ny >= ovBox.y - 0.02 &&
            ny <= ovBox.y + ovBox.h + 0.02
          ) {
            const pipClip = activeClipsAtPlayhead.find((c) => c.id === ovBox.clipId);
            onCanvasDragStart?.();
            onSelectClipFromCanvas?.(ovBox.clipId);
            setShowCanvasBoundingBox(true);
            canvasTouchStateRef.current = {
              isPinch: false,
              initialPinchDist: 0,
              initialScale: ovBox.origScale,
              initialPosX: ovBox.origPosX,
              initialPosY: ovBox.origPosY,
              initialCenterX: t0.clientX,
              initialCenterY: t0.clientY,
              targetClipId: ovBox.clipId,
              targetClipRotation: pipClip?.rotation ?? 0,
              startX: t0.clientX,
              startY: t0.clientY,
              startTime: Date.now(),
              hasMoved: false,
            };
            matchedItem = true;
            break;
          }
        }
      }

      if (!matchedItem) {
        canvasTouchStateRef.current = {
          isPinch: false,
          initialPinchDist: 0,
          initialScale: target?.scale ?? 100,
          initialPosX: target?.posX ?? 0,
          initialPosY: target?.posY ?? 0,
          initialCenterX: t0.clientX,
          initialCenterY: t0.clientY,
          targetClipId: target?.id,
          targetClipRotation: target?.rotation ?? 0,
          startX: t0.clientX,
          startY: t0.clientY,
          startTime: Date.now(),
          hasMoved: false,
        };
        if (!target && selectedClipId) {
          onSelectClipFromCanvas?.('');
          setShowCanvasBoundingBox(false);
        }
      }
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (draggingCanvasObj) return;
    const st = canvasTouchStateRef.current;
    if (e.touches.length === 2 && st.isPinch && st.targetClipId) {
      if (e.cancelable) e.preventDefault();
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const cx = (t0.clientX + t1.clientX) / 2;
      const cy = (t0.clientY + t1.clientY) / 2;

      const scaleRatio = dist / Math.max(10, st.initialPinchDist);
      const newScale = Math.round(Math.max(15, Math.min(500, st.initialScale * scaleRatio)));

      const zoomDiv = Math.max(0.25, viewScale);
      const dx = (cx - st.initialCenterX) / zoomDiv;
      const dy = (cy - st.initialCenterY) / zoomDiv;
      const scaleRatioX = 1920 / Math.max(120, fittedBoxW);
      const scaleRatioY = 1080 / Math.max(90, fittedBoxH);
      const nextX = Math.round(st.initialPosX + dx * scaleRatioX);
      const nextY = Math.round(st.initialPosY + dy * scaleRatioY);

      st.hasMoved = true;
      scheduleDragTransformUpdate(st.targetClipId, nextX, nextY, newScale, st.targetClipRotation);
    } else if (e.touches.length === 1 && !st.isPinch && st.targetClipId) {
      const t0 = e.touches[0];
      const zoomDiv = Math.max(0.25, viewScale);
      const dx = (t0.clientX - st.startX) / zoomDiv;
      const dy = (t0.clientY - st.startY) / zoomDiv;
      if (Math.hypot(dx, dy) > 8) {
        if (e.cancelable) e.preventDefault();
        st.hasMoved = true;
        const scaleRatioX = 1920 / Math.max(120, fittedBoxW);
        const scaleRatioY = 1080 / Math.max(90, fittedBoxH);
        const nextX = Math.round(st.initialPosX + dx * scaleRatioX);
        const nextY = Math.round(st.initialPosY + dy * scaleRatioY);
        scheduleDragTransformUpdate(st.targetClipId, nextX, nextY, st.initialScale, st.targetClipRotation);
      }
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (draggingCanvasObj) {
      const st = canvasTouchStateRef.current;
      if (!st.hasMoved && st.tappedTextClipId && Date.now() - st.startTime < 350) {
        onSelectClipFromCanvas?.(st.tappedTextClipId);
        onOpenTextEditor?.(st.tappedTextClipId);
      }
      canvasTouchStateRef.current.isPinch = false;
      canvasTouchStateRef.current.hasMoved = false;
      canvasTouchStateRef.current.targetClipId = undefined;
      canvasTouchStateRef.current.tappedTextClipId = undefined;
      return;
    }
    const st = canvasTouchStateRef.current;
    if (st.hasMoved && st.targetClipId) {
      const finalDrag = pendingDragTransformRef.current;
      if (finalDrag) {
        applyClipTransform(
          finalDrag.clipId,
          finalDrag.posX,
          finalDrag.posY,
          finalDrag.scale,
          finalDrag.rotation
        );
      }
      pendingDragTransformRef.current = null;
      if (dragRafIdRef.current !== null) {
        window.cancelAnimationFrame(dragRafIdRef.current);
        dragRafIdRef.current = null;
      }
      setLiveDragTransform(null);
      setShowCenterCrosshair({ x: false, y: false });
    } else if (!st.hasMoved && Date.now() - st.startTime < 350) {
      // Tap without moving -> select/focus clip on canvas and open text editor directly on single tap for text clips
      if (e.cancelable) e.preventDefault();
      setShowCanvasBoundingBox(true);
      if (st.tappedTextClipId) {
        onSelectClipFromCanvas?.(st.tappedTextClipId);
        onOpenTextEditor?.(st.tappedTextClipId);
      } else {
        const target = getActiveSelectedCanvasClip();
        if (target) {
          onSelectClipFromCanvas?.(target.id);
        }
      }
    }
    canvasTouchStateRef.current.isPinch = false;
    canvasTouchStateRef.current.hasMoved = false;
    canvasTouchStateRef.current.targetClipId = undefined;
    canvasTouchStateRef.current.tappedTextClipId = undefined;
  };

  // Direct Canvas Mouse Dragging: Hit-test Text/Subtitle, Sticker, Overlay PIP, or Main Video to select, move, resize, or rotate
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || (e.button === 0 && isSpacePanHeldRef.current)) {
      e.preventDefault();
      e.stopPropagation();
      viewportPanDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origOffsetX: viewOffsetX,
        origOffsetY: viewOffsetY,
      };
      setIsPanningViewport(true);
      return;
    }
    if (effectiveCropMode) {
      return;
    }
    const canvas = canvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);

      // 1. Check if user clicked on any visible Sticker or Text/Subtitle overlay on canvas (top-most first)
      for (let i = canvasItemsBoundsRef.current.length - 1; i >= 0; i--) {
        const b = canvasItemsBoundsRef.current[i];
        const matchedClip = activeClipsAtPlayhead.find((c) => c.id === b.clipId);
        const rotRad = ((matchedClip?.rotation ?? 0) * Math.PI) / 180;
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        const dx = nx - cx;
        const dy = ny - cy;
        const localNx = cx + dx * Math.cos(-rotRad) - dy * Math.sin(-rotRad);
        const localNy = cy + dx * Math.sin(-rotRad) + dy * Math.cos(-rotRad);
        // Check top rotation handle above item box in item-local rotated coordinates
        const rotHandleX = b.x + b.w / 2;
        const rotHandleY = b.y - 0.032;
        if (Math.hypot(localNx - rotHandleX, localNy - rotHandleY) <= 0.038) {
          onCanvasDragStart?.();
          onSelectClipFromCanvas?.(b.clipId);
          setShowCanvasBoundingBox(true);
          const origRot = matchedClip?.rotation ?? 0;
          setLiveDragTransform({
            clipId: b.clipId,
            posX: b.origPosX,
            posY: b.origPosY,
            scale: b.origScale,
            rotation: origRot,
          });
          setDraggingCanvasObj({
            clipId: b.clipId,
            mode: 'rotate',
            startX: e.clientX,
            startY: e.clientY,
            origPosX: b.origPosX,
            origPosY: b.origPosY,
            origScale: b.origScale,
            origRotation: origRot,
          });
          return;
        }

        // Check 4 corner resize handles of item box
        const cornerList: Array<{
          handle: 'nw' | 'ne' | 'sw' | 'se';
          cx: number;
          cy: number;
        }> = [
          { handle: 'nw', cx: b.x, cy: b.y },
          { handle: 'ne', cx: b.x + b.w, cy: b.y },
          { handle: 'sw', cx: b.x, cy: b.y + b.h },
          { handle: 'se', cx: b.x + b.w, cy: b.y + b.h },
        ];
        for (const corner of cornerList) {
          if (Math.hypot(localNx - corner.cx, localNy - corner.cy) <= 0.036) {
            onCanvasDragStart?.();
            onSelectClipFromCanvas?.(b.clipId);
            setShowCanvasBoundingBox(true);
            setLiveDragTransform({
              clipId: b.clipId,
              posX: b.origPosX,
              posY: b.origPosY,
              scale: b.origScale,
              rotation: matchedClip?.rotation,
            });
            setDraggingCanvasObj({
              clipId: b.clipId,
              mode: 'resize',
              handle: corner.handle,
              startX: e.clientX,
              startY: e.clientY,
              origPosX: b.origPosX,
              origPosY: b.origPosY,
              origScale: b.origScale,
              origRotation: matchedClip?.rotation,
            });
            return;
          }
        }

        if (
          localNx >= b.x - 0.03 &&
          localNx <= b.x + b.w + 0.03 &&
          localNy >= b.y - 0.03 &&
          localNy <= b.y + b.h + 0.03
        ) {
          onCanvasDragStart?.();
          onSelectClipFromCanvas?.(b.clipId);
          setShowCanvasBoundingBox(true);
          setLiveDragTransform({
            clipId: b.clipId,
            posX: b.origPosX,
            posY: b.origPosY,
            scale: b.origScale,
            rotation: matchedClip?.rotation,
          });
          setDraggingCanvasObj({
            clipId: b.clipId,
            mode: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origPosX: b.origPosX,
            origPosY: b.origPosY,
            origScale: b.origScale,
            origRotation: matchedClip?.rotation,
          });
          return;
        }
      }

      // 2. Check if user clicked on any visible PIP Overlay clip on canvas (top-most first)
      for (let i = overlayBoundsListRef.current.length - 1; i >= 0; i--) {
        const ovBox = overlayBoundsListRef.current[i];
        if (
          nx >= ovBox.x - 0.02 &&
          nx <= ovBox.x + ovBox.w + 0.02 &&
          ny >= ovBox.y - 0.02 &&
          ny <= ovBox.y + ovBox.h + 0.02
        ) {
          const matchedPip = activeClipsAtPlayhead.find((c) => c.id === ovBox.clipId) || activeOverlayClip;
          onCanvasDragStart?.();
          onSelectClipFromCanvas?.(ovBox.clipId);
          setShowCanvasBoundingBox(true);
          setLiveDragTransform({
            clipId: ovBox.clipId,
            posX: ovBox.origPosX,
            posY: ovBox.origPosY,
            scale: ovBox.origScale,
            rotation: matchedPip?.rotation,
          });
          setDraggingCanvasObj({
            clipId: ovBox.clipId,
            mode: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origPosX: ovBox.origPosX,
            origPosY: ovBox.origPosY,
            origScale: ovBox.origScale,
            origRotation: matchedPip?.rotation,
          });
          return;
        }
      }
    }

    if (!activeCanvasTarget) {
      if (selectedClipId) {
        onSelectClipFromCanvas?.('');
      }
      setShowCanvasBoundingBox(false);
      return;
    }

    setShowCanvasBoundingBox(true);
    const currentSelected = getActiveSelectedCanvasClip();
    const isSelectedMainVideo = Boolean(currentSelected && activeVideoClip && currentSelected.id === activeVideoClip.id);
    const targetClip = isSelectedMainVideo ? currentSelected : activeVideoClip || currentSelected;
    if (!targetClip) return;
    onCanvasDragStart?.();
    onSelectClipFromCanvas?.(targetClip.id);
    const isTargetPip = Boolean(activeOverlayClip && targetClip.id === activeOverlayClip.id);
    const origPosX = targetClip.posX ?? (isTargetPip ? 380 : 0);
    const origPosY = targetClip.posY ?? (isTargetPip ? -220 : 0);
    const origScale = targetClip.scale ?? (isTargetPip ? 48 : 100);
    setLiveDragTransform({
      clipId: targetClip.id,
      posX: origPosX,
      posY: origPosY,
      scale: origScale,
      rotation: targetClip.rotation,
    });
    setDraggingCanvasObj({
      clipId: targetClip.id,
      mode: 'move',
      startX: e.clientX,
      startY: e.clientY,
      origPosX,
      origPosY,
      origScale,
      origRotation: targetClip.rotation,
    });
  };

  const handleStartResizeHandle = (
    e: React.MouseEvent | React.TouchEvent,
    handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
  ) => {
    e.stopPropagation();
    if ('cancelable' in e && e.cancelable) e.preventDefault();
    const clientX = 'touches' in e && e.touches.length > 0 ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e && e.touches.length > 0 ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const targetClip = getActiveSelectedCanvasClip();
    if (!targetClip) return;
    onCanvasDragStart?.();
    const isTargetPip = Boolean(
      (activeOverlayClip && targetClip.id === activeOverlayClip.id) ||
        (targetClip.trackIndex >= 3 &&
          targetClip.subtitleText === undefined &&
          !targetClip.stickerEmoji &&
          !isAudioTimelineClip(targetClip))
    );
    const origPosX = targetClip.posX ?? (isTargetPip ? 380 : 0);
    const origPosY = targetClip.posY ?? (isTargetPip ? -220 : 0);
    const origScale = targetClip.scale ?? (isTargetPip ? 48 : 100);
    setLiveDragTransform({
      clipId: targetClip.id,
      posX: origPosX,
      posY: origPosY,
      scale: origScale,
      rotation: targetClip.rotation,
    });
    setDraggingCanvasObj({
      clipId: targetClip.id,
      mode: 'resize',
      handle,
      startX: clientX,
      startY: clientY,
      origPosX,
      origPosY,
      origScale,
      origRotation: targetClip.rotation,
    });
  };

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!draggingCanvasObj) return;
    const zoomDiv = Math.max(0.25, viewScale);
    const dx = (e.clientX - draggingCanvasObj.startX) / zoomDiv;
    const dy = (e.clientY - draggingCanvasObj.startY) / zoomDiv;

    if (draggingCanvasObj.mode === 'rotate') {
      const nextRot = Math.max(
        -360,
        Math.min(360, Math.round((draggingCanvasObj.origRotation || 0) + dx * 0.85))
      );
      scheduleDragTransformUpdate(
        draggingCanvasObj.clipId,
        draggingCanvasObj.origPosX,
        draggingCanvasObj.origPosY,
        draggingCanvasObj.origScale,
        nextRot
      );
      return;
    }

    if (draggingCanvasObj.mode === 'resize') {
      const h = draggingCanvasObj.handle || 'se';
      let delta = 0;
      if (h === 'se' || h === 'e' || h === 's') {
        delta = dx + dy;
      } else if (h === 'nw' || h === 'w' || h === 'n') {
        delta = -(dx + dy);
      } else if (h === 'ne') {
        delta = dx - dy;
      } else if (h === 'sw') {
        delta = -dx + dy;
      }
      const baseDim = Math.max(80, Math.min(fittedBoxW, fittedBoxH));
      const deltaScale = (delta / baseDim) * 360;
      const rawNextScale = Math.max(
        10,
        Math.min(500, Math.round(draggingCanvasObj.origScale + deltaScale))
      );
      const snapped = snapPreviewScaleToFrame(
        rawNextScale,
        draggingCanvasObj.origPosX,
        draggingCanvasObj.origPosY,
        7,
        24
      );
      setIsSnappedToFrame(snapped.snappedScale);
      setShowCenterCrosshair({
        x: snapped.snappedScale,
        y: snapped.snappedScale,
      });
      scheduleDragTransformUpdate(
        draggingCanvasObj.clipId,
        draggingCanvasObj.origPosX,
        draggingCanvasObj.origPosY,
        snapped.scale,
        draggingCanvasObj.origRotation
      );
      return;
    }

    const scaleRatioX = 1920 / Math.max(120, fittedBoxW);
    const scaleRatioY = 1080 / Math.max(90, fittedBoxH);
    let nextX = Math.round(draggingCanvasObj.origPosX + dx * scaleRatioX);
    let nextY = Math.round(draggingCanvasObj.origPosY + dy * scaleRatioY);

    const snapX = Math.abs(nextX) < 18;
    const snapY = Math.abs(nextY) < 18;
    if (snapX) nextX = 0;
    if (snapY) nextY = 0;
    const curScale = draggingCanvasObj.origScale;
    setIsSnappedToFrame(curScale === 100 && snapX && snapY);
    setShowCenterCrosshair({ x: snapX, y: snapY });
    lastCanvasDragAtMsRef.current = performance.now();
    scheduleDragTransformUpdate(
      draggingCanvasObj.clipId,
      nextX,
      nextY,
      curScale,
      draggingCanvasObj.origRotation
    );
  };

  const handleCanvasMouseUp = () => {
    if (dragRafIdRef.current !== null) {
      window.cancelAnimationFrame(dragRafIdRef.current);
      dragRafIdRef.current = null;
    }
    if (pendingDragTransformRef.current) {
      const finalDrag = pendingDragTransformRef.current;
      pendingDragTransformRef.current = null;
      lastCanvasDragAtMsRef.current = performance.now();
      applyClipTransform(
        finalDrag.clipId,
        finalDrag.posX,
        finalDrag.posY,
        finalDrag.scale,
        finalDrag.rotation
      );
    }
    setDraggingCanvasObj(null);
    setLiveDragTransform(null);
    setShowCenterCrosshair({ x: false, y: false });
    if (isSnappedToFrame) {
      triggerSnapFrameFeedback(true);
    }
  };

  const handleStageMouseMoveRef = useRef(handleStageMouseMove);
  handleStageMouseMoveRef.current = handleStageMouseMove;
  const handleCanvasMouseUpRef = useRef(handleCanvasMouseUp);
  handleCanvasMouseUpRef.current = handleCanvasMouseUp;

  useEffect(() => {
    if (!draggingCanvasObj) return;
    const onWindowMouseMove = (e: MouseEvent) => {
      handleStageMouseMoveRef.current(e as unknown as React.MouseEvent<HTMLDivElement>);
    };
    const onWindowMouseUp = () => {
      handleCanvasMouseUpRef.current();
    };
    const onWindowTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      if (e.cancelable) e.preventDefault();
      const t = e.touches[0];
      handleStageMouseMoveRef.current({
        clientX: t.clientX,
        clientY: t.clientY,
      } as unknown as React.MouseEvent<HTMLDivElement>);
    };
    const onWindowTouchEnd = () => {
      handleCanvasMouseUpRef.current();
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', onWindowTouchEnd);
    window.addEventListener('touchcancel', onWindowTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
    };
  }, [draggingCanvasObj]);

  // Viewport Pan drag listener (Middle Mouse or Space + Drag)
  useEffect(() => {
    if (!isPanningViewport) return;
    const onMove = (e: MouseEvent) => {
      const drag = viewportPanDragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      setViewportState((prev) => {
        const clamped = clampViewportPanOffset(
          drag.origOffsetX + dx,
          drag.origOffsetY + dy,
          fittedBoxW,
          fittedBoxH,
          stageSize.w,
          stageSize.h,
          prev.viewScale
        );
        return {
          ...prev,
          preset: prev.preset === 'fit' ? '100' : prev.preset,
          viewOffsetX: clamped.viewOffsetX,
          viewOffsetY: clamped.viewOffsetY,
        };
      });
    };
    const onUp = () => {
      viewportPanDragRef.current = null;
      setIsPanningViewport(false);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isPanningViewport, fittedBoxW, fittedBoxH, stageSize.w, stageSize.h]);

  // Interactive Crop drag listener (8 handles + interior move)
  useEffect(() => {
    if (!cropDragState) return;
    let latestRect: InteractiveCropRect | null = null;
    const applyCrop = (clientX: number, clientY: number) => {
      const zoomDiv = Math.max(0.25, viewScale);
      const dxPx = (clientX - cropDragState.startX) / zoomDiv;
      const dyPx = (clientY - cropDragState.startY) / zoomDiv;
      const next = applyInteractiveCropDrag({
        startCrop: cropDragState.startCrop,
        handle: cropDragState.handle,
        deltaFracX: dxPx / Math.max(24, cropDragState.layerBoxWidthPx),
        deltaFracY: dyPx / Math.max(24, cropDragState.layerBoxHeightPx),
        aspectPreset: cropDragState.aspectPreset,
        layerWidthPx: cropDragState.layerWidthPx,
        layerHeightPx: cropDragState.layerHeightPx,
      });
      latestRect = next;
      setLiveCropRect(next);
    };
    const onMove = (e: MouseEvent) => applyCrop(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      if (e.cancelable) e.preventDefault();
      applyCrop(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onUp = () => {
      if (latestRect) {
        lastCanvasDragAtMsRef.current = performance.now();
        onUpdateClipCrop?.(cropDragState.clipId, {
          ...latestRect,
          cropAspectPreset: cropDragState.aspectPreset,
        });
      }
      setCropDragState(null);
      setLiveCropRect(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onUp);
    };
  }, [cropDragState, viewScale, onUpdateClipCrop]);

  // Viewport Zoom (Ctrl/Cmd + Wheel around cursor) & 2-finger trackpad Pan (plus Alt+Wheel for layer scale)
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const handleNativeWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = stageEl.getBoundingClientRect();
        const cx = e.clientX - (rect.left + rect.width / 2);
        const cy = e.clientY - (rect.top + rect.height / 2);
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        setViewportState((prev) =>
          zoomViewportAroundCursor({
            current: prev,
            nextScale: prev.viewScale * factor,
            cursorOffsetFromCenterX: cx,
            cursorOffsetFromCenterY: cy,
            frameWidthPx: fittedBoxW,
            frameHeightPx: fittedBoxH,
            stageWidthPx: rect.width,
            stageHeightPx: rect.height,
          })
        );
        return;
      }

      if (e.altKey) {
        const targetClip = getActiveSelectedCanvasClip();
        if (!targetClip) return;
        e.preventDefault();
        const curScale = targetClip.scale ?? 100;
        const step = e.deltaY < 0 ? 5 : -5;
        const rawNextScale = Math.max(10, Math.min(500, curScale + step));
        const snapped = snapPreviewScaleToFrame(
          rawNextScale,
          targetClip.posX || 0,
          targetClip.posY || 0,
          8,
          24
        );
        setShowCanvasBoundingBox(true);
        triggerSnapFrameFeedback(snapped.snappedScale);
        applyClipTransform(
          targetClip.id,
          snapped.posX,
          snapped.posY,
          snapped.scale,
          targetClip.rotation
        );
        return;
      }

      if (viewportState.viewScale > 1.01 || Math.abs(e.deltaX) > 2) {
        e.preventDefault();
        const rect = stageEl.getBoundingClientRect();
        setViewportState((prev) => {
          const clamped = clampViewportPanOffset(
            prev.viewOffsetX - e.deltaX,
            prev.viewOffsetY - e.deltaY,
            fittedBoxW,
            fittedBoxH,
            rect.width,
            rect.height,
            prev.viewScale
          );
          return {
            ...prev,
            preset: prev.preset === 'fit' ? '100' : prev.preset,
            viewOffsetX: clamped.viewOffsetX,
            viewOffsetY: clamped.viewOffsetY,
          };
        });
      }
    };
    stageEl.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      stageEl.removeEventListener('wheel', handleNativeWheel);
    };
  }, [fittedBoxW, fittedBoxH, viewportState.viewScale, selectedClipId, selectedClip, activeVideoClip, activeSubtitleClip, activeOverlayClip, activeClipsAtPlayhead]);

  const qualityLabel =
    previewQuality === 'full' ? 'Đầy đủ' : previewQuality === 'half' ? '1/2' : '1/4';

  const isLightMode = themeMode === 'light' && !isPreviewFullscreen;
  const activeCanvasTarget = getActiveSelectedCanvasClip();
  const cropTargetClip =
    activeCanvasTarget &&
    !activeCanvasTarget.subtitleText &&
    !activeCanvasTarget.stickerEmoji &&
    !activeCanvasTarget.vfx3dConfig &&
    activeCanvasTarget.trackIndex !== 2 &&
    activeCanvasTarget.trackIndex !== 6
      ? activeCanvasTarget
      : activeVideoClip;

  return (
    <section
      ref={previewContainerRef}
      data-preview-fullscreen-root="true"
      data-preview-crop-active={effectiveCropMode ? 'true' : undefined}
      aria-label="Màn hình Xem Trước (Player)"
      onMouseMove={() => {
        if (isPreviewFullscreen && isPlaying) {
          wakeFullscreenControls(true);
        }
      }}
      onPointerDownCapture={(e) => {
        if (isPreviewFullscreen && isPlaying) {
          if (!fsControlsVisibleRef.current) {
            wakeFullscreenControls(true);
            e.stopPropagation();
            return;
          }
          wakeFullscreenControls(true);
        }
      }}
      className={`relative flex flex-col w-full h-full overflow-hidden select-none transition-colors ${
        isPreviewFullscreen
          ? 'bg-black border-0 rounded-none'
          : isMobile || hideTopBar
          ? isLightMode
            ? 'bg-[#F1F5F9] border-0 rounded-none'
            : 'bg-black border-0 rounded-none'
          : isLightMode
          ? 'bg-[#FFFFFF] border border-[#CBD5E1] rounded'
          : 'bg-[#18181C] border border-[#2B2B30] rounded'
      }`}
    >
      <audio
        ref={audioElRef}
        data-player-audio="true"
        className="hidden"
        preload="auto"
      />

      {/* Top Player Header Bar + Quick Crop + ≡ Hamburger Menu (Desktop only) */}
      {!hideTopBar && !isMobile && (
        <div
          ref={playerMenuContainerRef}
          className={`flex items-center justify-between px-3 h-7 border-b shrink-0 transition-opacity duration-200 ${
            isPreviewFullscreen
              ? `absolute top-0 left-0 right-0 z-40 bg-[#15161A]/90 backdrop-blur-md border-[#2B2B30]/80 text-[#E4E4EA] ${
                  fsControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`
              : `relative ${
                  isLightMode
                    ? 'bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
                    : 'bg-[#18181C] border-[#2B2B30] text-[#D4D4D8]'
                }`
          }`}
        >
          <span className={`text-[11px] font-medium truncate ${isLightMode ? 'text-[#334155]' : 'text-[#D4D4D8]'}`}>
            {language === 'en' ? 'Player · Timeline 01' : 'Trình phát · Dòng thời gian 01'}
          </span>
          <div className="flex items-center gap-2">
            {cropTargetClip && previewMode !== 'SOURCE' && (
              <button
                type="button"
                data-testid="preview-interactive-crop-toggle"
                onClick={() => {
                  const entering = !effectiveCropMode;
                  if (entering) {
                    setCropAspectPreset((cropTargetClip.cropAspectPreset as InteractiveCropAspectPreset) || 'free');
                    setShowCanvasBoundingBox(false);
                  }
                  toggleCropMode(entering);
                }}
                title="Cắt khung hình trực tiếp trên Preview Canvas"
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                  effectiveCropMode
                    ? 'bg-[#00CAE0] text-[#071013] border-[#00CAE0]'
                    : isLightMode
                    ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#334155]'
                    : 'bg-[#22242B] hover:bg-[#2C2F39] border-[#343844] text-[#D4D4D8]'
                }`}
              >
                <Crop className="w-3 h-3" />
                <span>{effectiveCropMode ? 'Đang cắt' : 'Cắt khung'}</span>
              </button>
            )}
            <span className="w-2 h-2 rounded-full bg-[#00CAE0]" />
            <button
              type="button"
              onClick={() => setShowPlayerMenu((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={showPlayerMenu}
              aria-label={language === 'en' ? 'Player options menu' : 'Mở menu tùy chọn màn hình Player'}
              title="Menu Màn hình Player (≡)"
              className={`p-1 rounded cursor-pointer ${
                isLightMode ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Menu className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Player Dropdown Menu */}
          {showPlayerMenu && (
            <div
              role="menu"
              aria-label={language === 'en' ? 'Player Display Options' : 'Tùy chọn hiển thị Player'}
              className="absolute top-7 right-2 z-40 w-60 bg-[#1F212A] border border-[#363948] rounded-md shadow-2xl py-1 text-xs text-[#E4E4E7]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  handleCaptureStillFrame();
                  setShowPlayerMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2B2E3B] flex items-center gap-2 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span>Export still frame (Chụp ảnh tĩnh .PNG)</span>
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showScopes}
                onClick={() => {
                  setShowScopes((s) => !s);
                  setShowPlayerMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2B2E3B] flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Activity className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>Show scopes (Biểu đồ sóng màu)</span>
                </span>
                {showScopes && <span className="text-[#00CAE0] font-bold">✓</span>}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showSafeArea}
                onClick={() => {
                  setShowSafeArea((s) => !s);
                  setShowPlayerMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2B2E3B] flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Grid className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{language === 'en' ? 'Show Safe Zone HUD' : 'Khung an toàn (TikTok · Broadcast)'}</span>
                </span>
                {showSafeArea && <span className="text-[#00CAE0] font-bold">✓</span>}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showGridOverlay}
                onClick={() => {
                  setShowGridOverlay((g) => !g);
                  setShowPlayerMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2B2E3B] flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Grid className="w-3.5 h-3.5 text-amber-400" />
                  <span>{language === 'en' ? 'Rule of Thirds Grid (3×3)' : 'Lưới bố cục 1/3 & Tâm (+)'}</span>
                </span>
                {showGridOverlay && <span className="text-[#00CAE0] font-bold">✓</span>}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={showBeforeAfterSplit}
                onClick={() => {
                  setShowBeforeAfterSplit((b) => !b);
                  setShowPlayerMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#2B2E3B] flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <RectangleHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{language === 'en' ? 'Split Compare (Before / After)' : 'So sánh Trước / Sau chỉnh màu'}</span>
                </span>
                {showBeforeAfterSplit && <span className="text-[#00CAE0] font-bold">✓</span>}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Canvas Stage with Viewport Zoom/Pan, Direct Object Drag, and Right-Click Context Menu */}
      <div
        ref={stageRef}
        data-testid="preview-viewport-stage"
        data-viewport-zoomed={viewportState.preset !== 'fit' ? 'true' : undefined}
        onMouseDown={(e) => {
          if (e.button !== 2) setCanvasContextMenu(null);
          if (e.button === 1 || (e.button === 0 && isSpacePanHeldRef.current)) {
            e.preventDefault();
            e.stopPropagation();
            viewportPanDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origOffsetX: viewOffsetX,
              origOffsetY: viewOffsetY,
            };
            setIsPanningViewport(true);
            return;
          }
          if (e.target === e.currentTarget) setShowCanvasBoundingBox(false);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const rect = stageRef.current?.getBoundingClientRect();
          const relX = rect ? Math.min(rect.width - 210, Math.max(8, e.clientX - rect.left)) : 24;
          const relY = rect ? Math.min(rect.height - 260, Math.max(8, e.clientY - rect.top)) : 24;
          setCanvasContextMenu({ x: relX, y: relY });
        }}
        onMouseMove={undefined}
        onMouseUp={undefined}
        style={{
          cursor: isPanningViewport
            ? 'grabbing'
            : isSpacePanHeld
            ? 'grab'
            : undefined,
        }}
        className={`relative flex-1 w-full h-full overflow-hidden min-h-0 min-w-0 group transition-colors ${
          isPreviewFullscreen
            ? 'bg-black'
            : isLightMode
            ? 'bg-[#F1F5F9]'
            : isMobile || hideTopBar
            ? 'bg-black'
            : 'bg-[#111318]'
        }`}
      >
        {/* Right-Click Context Menu on Video Canvas */}
        {canvasContextMenu && (
          <div
            role="menu"
            aria-label={language === 'en' ? 'Preview Canvas Context Menu' : 'Menu ngữ cảnh khung xem trước'}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ left: `${canvasContextMenu.x}px`, top: `${canvasContextMenu.y}px` }}
            className="absolute z-50 w-56 bg-[#1C1D24]/95 backdrop-blur-md border border-[#383A48] rounded-md shadow-2xl py-1 text-[11px] text-[#E4E4E7]"
          >
            <button
              type="button"
              onClick={() => {
                onTogglePlay();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{isPlaying ? (language === 'en' ? '⏸ Pause Video' : '⏸ Tạm dừng phát') : (language === 'en' ? '▶ Play Video' : '▶ Phát Video')}</span>
              <span className="text-[9px] text-[#71717A] font-mono">Space</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSplitAtPlayhead?.();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '✂ Split Clip at Playhead' : '✂ Tách đôi Clip tại Playhead'}</span>
              <span className="text-[9px] text-[#71717A] font-mono">Ctrl+B</span>
            </button>
            <div className="my-1 border-t border-[#2E303C]" />
            <button
              type="button"
              onClick={() => {
                onQuickFlipH?.();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '⇋ Flip Horizontal (Mirror)' : '⇋ Lật ngang (Mirror)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onQuickFlipV?.();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '⇅ Flip Vertical' : '⇅ Lật dọc khung hình'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onQuickRotate90?.();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '↻ Rotate +90°' : '↻ Xoay góc +90°'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const target = getActiveSelectedCanvasClip();
                if (target) applyClipTransform(target.id, 0, 0, 100);
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '⊡ Fit to Frame (Reset 100%)' : '⊡ Vừa khít khung hình (100%)'}</span>
            </button>
            <div className="my-1 border-t border-[#2E303C]" />
            <button
              type="button"
              onClick={() => {
                onQuickAddText?.();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '＋ Add Text Overlay Here' : '＋ Thêm chữ tại Playhead'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onQuickAddSticker?.('▶️ SUBSCRIBE', 'SUBSCRIBE');
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '🔔 Add SUBSCRIBE Sticker' : '🔔 Dán nhãn SUBSCRIBE Đỏ'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleCaptureStillFrame();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '📷 Capture Still Frame (.PNG)' : '📷 Chụp ảnh khung hình (.PNG)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowSafeArea((s) => !s);
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '⊞ Toggle Safe Zone HUD' : '⊞ Khung an toàn (Safe Zone)'}</span>
              {showSafeArea && <span className="text-[#00CAE0] font-bold">✓</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowGridOverlay((g) => !g);
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '⌗ Toggle Grid Overlay (3×3)' : '⌗ Lưới bố cục 1/3 (3×3)'}</span>
              {showGridOverlay && <span className="text-[#00CAE0] font-bold">✓</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                const tc = formatTimecode(playheadSec, fps);
                navigator.clipboard?.writeText(tc).catch(() => {});
                flashShuttleHud(`Copied ${tc}`);
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '📋 Copy Current Timecode' : '📋 Chép mốc thời gian (Timecode)'}</span>
            </button>
            <div className="my-1 border-t border-[#2E303C]" />
            <button
              type="button"
              onClick={() => {
                onDeleteSelected?.();
                setCanvasContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-rose-400 hover:bg-rose-500/15 flex items-center justify-between cursor-pointer"
            >
              <span>{language === 'en' ? '🗑 Delete Selected Clip' : '🗑 Xóa Clip đang chọn'}</span>
              <span className="text-[9px] font-mono">Del</span>
            </button>
          </div>
        )}
        {/* Video Scopes Overlay (Real sampled RGB histogram & average IRE) */}
        {shuttleHudText && !isMobile && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-full bg-black/80 border border-[#00CAE0]/60 text-[10.5px] font-mono font-bold text-[#00CAE0] shadow-lg">
            {shuttleHudText}
          </div>
        )}
        {(viewportState.preset !== 'fit' || Math.abs(viewOffsetX) > 2 || Math.abs(viewOffsetY) > 2) && !isMobile && (
          <button
            type="button"
            data-testid="preview-zoom-reset-btn"
            onClick={() => setViewportState(DEFAULT_VIEWPORT_TRANSFORM)}
            aria-label={language === 'en' ? 'Reset preview zoom to Fit' : 'Đặt lại thu phóng về vừa khung'}
            title="Nhấn để trả về vừa khung (Fit)"
            className="absolute top-3 right-3 z-30 flex items-center gap-1 px-2 py-1 rounded bg-black/80 hover:bg-[#00CAE0]/20 border border-[#00CAE0]/50 text-[10px] font-mono text-[#00CAE0] cursor-pointer shadow-md"
          >
            <span>{Math.round(viewScale * 100)}% · Fit ↺</span>
          </button>
        )}
        {showScopes && (
          <div className="absolute top-3 left-3 z-20 w-44 p-2 bg-black/85 border border-[#323646] rounded text-[10px] space-y-1 pointer-events-none">
            <div className="flex items-center justify-between text-[#00CAE0] font-semibold">
              <span>RGB Parade &amp; Luma</span>
              <span ref={scopeIreLabelRef}>IRE 0</span>
            </div>
            <div className="flex items-end gap-0.5 h-12">
              {Array.from({ length: 24 }).map((_, i) => {
                const color =
                  i < 8 ? 'bg-red-500/80' : i < 16 ? 'bg-emerald-400/80' : 'bg-sky-400/80';
                return (
                  <div
                    key={i}
                    ref={(el) => {
                      scopeBarElsRef.current[i] = el;
                    }}
                    style={{ height: '12%' }}
                    className={`flex-1 ${color} rounded-t-xs transition-[height] duration-75`}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Absolute inset container decouples fittedBoxW/H from stageRef's flex layout with generous breathing padding */}
        <div
          onMouseDown={(e) => {
            if (e.button === 1 || (e.button === 0 && isSpacePanHeldRef.current)) return;
            if (e.target === e.currentTarget) setShowCanvasBoundingBox(false);
          }}
          className={`absolute flex items-center justify-center overflow-hidden ${
            isMobile || hideTopBar ? 'inset-0' : 'inset-4'
          }`}
        >
          <div
            ref={canvasFrameRef}
            data-testid="preview-composition-frame"
            data-keep-dark="true"
            style={{
              width: `${fittedBoxW}px`,
              height: `${fittedBoxH}px`,
              aspectRatio: `${canvasW} / ${canvasH}`,
              transform: `translate3d(${viewOffsetX}px, ${viewOffsetY}px, 0) scale(${viewScale})`,
              transformOrigin: 'center center',
              backgroundColor: '#000000',
              boxShadow:
                isMobile || hideTopBar
                  ? undefined
                  : isLightMode
                  ? '0 10px 28px rgba(15, 23, 42, 0.16)'
                  : '0 12px 34px rgba(0, 0, 0, 0.55)',
            }}
            className={`relative flex items-center justify-center bg-black ${
              isMobile || hideTopBar
                ? 'border-0 rounded-none shadow-none'
                : isLightMode
                ? 'rounded-sm border border-[#CBD5E1]'
                : 'rounded-sm border border-[#2A2E37]'
            }`}
          >
            {/* Real Hardware Video Element - mounted in active viewport so GPU decodes at native rate without blackout */}
            <video
              ref={videoElRef}
              data-player-video="true"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
                zIndex: 0,
              }}
              playsInline={true}
              preload="auto"
              muted={Boolean(
                (effectiveTrackMutedMap[activeVideoClip?.trackIndex ?? 0] ?? videoTrackMuted) ||
                  activeVideoClip?.muted
              )}
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                applySafeMediaPlaybackRate(
                  vid,
                  desiredVideoRateRef.current.rate,
                  desiredVideoRateRef.current.preservePitch
                );
                if (activeVideoClip) {
                  const clipElapsed = Math.min(
                    Math.max(0, playheadSec - activeVideoClip.startTime),
                    Math.max(0, activeVideoClip.duration - 0.016)
                  );
                  const videoSampleElapsed = computeTransitionPreRollSampleOffset(
                    activeVideoClip,
                    clipElapsed
                  );
                  const { targetMediaTime: rawOffset } = sampleSourceTimeWithSpeedCurve(
                    activeVideoClip,
                    videoSampleElapsed
                  );
                  const targetOffset =
                    Number.isFinite(vid.duration) && vid.duration > 0
                      ? Math.max(0, Math.min(rawOffset, Math.max(0, vid.duration - 0.04)))
                      : Math.max(0, rawOffset);
                  try {
                    vid.currentTime = Math.max(0.001, targetOffset);
                  } catch {
                    // Ignore initial seek error
                  }
                  if (isPlaying && !activeVideoClip.reversed && vid.paused) {
                    const p = vid.play();
                    if (p !== undefined) {
                      p.catch(() => {
                        vid.muted = true;
                        vid.play().catch(() => {});
                      });
                    }
                  }
                }
                if (
                  vid.videoWidth > 0 &&
                  vid.videoHeight > 0 &&
                  activeVideoClip?.mediaUrl &&
                  lastAutoDetectedUrlRef.current !== activeVideoClip.mediaUrl
                ) {
                  lastAutoDetectedUrlRef.current = activeVideoClip.mediaUrl;
                  const detected = detectAspectRatioFromDimensions(
                    vid.videoWidth,
                    vid.videoHeight
                  ) as AspectRatioOption;
                  onDetectedClipDimensions?.(
                    activeVideoClip.id,
                    vid.videoWidth,
                    vid.videoHeight,
                    detected
                  );
                }
                setVideoFrameReadyTick((t) => t + 1);
              }}
              onLoadedData={(e) => {
                applySafeMediaPlaybackRate(
                  e.currentTarget,
                  desiredVideoRateRef.current.rate,
                  desiredVideoRateRef.current.preservePitch
                );
                setVideoFrameReadyTick((t) => t + 1);
              }}
              onCanPlay={() => setVideoFrameReadyTick((t) => t + 1)}
              onCanPlayThrough={() => setVideoFrameReadyTick((t) => t + 1)}
              onSeeked={(e) => {
                const vidEl = e.currentTarget;
                if (
                  vidEl.readyState >= 2 &&
                  vidEl.videoWidth > 0 &&
                  activeVideoClip?.mediaUrl
                ) {
                  try {
                    if (!lastValidVideoFrameCanvasRef.current) {
                      lastValidVideoFrameCanvasRef.current = document.createElement('canvas');
                    }
                    const cc = lastValidVideoFrameCanvasRef.current;
                    if (cc.width !== vidEl.videoWidth || cc.height !== vidEl.videoHeight) {
                      cc.width = vidEl.videoWidth;
                      cc.height = vidEl.videoHeight;
                    }
                    const cCtx = cc.getContext('2d');
                    if (cCtx) {
                      cCtx.drawImage(vidEl, 0, 0, cc.width, cc.height);
                      lastValidVideoUrlRef.current = activeVideoClip.mediaUrl;
                    }
                  } catch {
                    // Ignore transient GPU upload error
                  }
                }
                const nextDecision = mainScrubControllerRef.current.onSeekSettled(vidEl.currentTime);
                if (liveScrubSecRef.current !== null) {
                  if (!scrubRenderBusyRef.current) {
                    scrubRenderBusyRef.current = true;
                    React.startTransition(() => {
                      setVideoFrameReadyTick((t) => (t + 1) % 1000000);
                    });
                  }
                } else {
                  setVideoFrameReadyTick((t) => (t + 1) % 1000000);
                }
                if (nextDecision.shouldSeekNow && nextDecision.seekTargetSec !== null && !isPlaying) {
                  try {
                    vidEl.currentTime = nextDecision.seekTargetSec;
                  } catch {
                    // Ignore seek before ready
                  }
                }
              }}
              onTimeUpdate={() => setVideoFrameReadyTick((t) => t + 1)}
              onPlaying={(e) => {
                applySafeMediaPlaybackRate(
                  e.currentTarget,
                  desiredVideoRateRef.current.rate,
                  desiredVideoRateRef.current.preservePitch
                );
                setVideoFrameReadyTick((t) => t + 1);
              }}
              onError={() => {
                if (activeVideoClip?.id && activeVideoClip?.mediaUrl) {
                  onMediaLoadError?.(activeVideoClip.id, activeVideoClip.name || 'Media');
                }
              }}
            />

            {/* Pre-buffer Next Video Element for gapless concat */}
            <video
              ref={nextVideoElRef}
              data-player-next-video="true"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
                opacity: 0,
                zIndex: 0,
              }}
              playsInline={true}
              muted
              preload="auto"
              onLoadedMetadata={(e) => {
                if (nextVideoClip) {
                  try {
                    e.currentTarget.currentTime = Math.max(0.001, nextVideoClip.sourceIn || 0);
                  } catch {
                    // Ignore seek error
                  }
                }
                setVideoFrameReadyTick((t) => t + 1);
              }}
              onLoadedData={() => setVideoFrameReadyTick((t) => t + 1)}
              onCanPlay={() => setVideoFrameReadyTick((t) => t + 1)}
              onSeeked={(e) => {
                const pendingTarget = pendingNextVideoSeekRef.current;
                if (
                  pendingTarget !== null &&
                  !isPlaying &&
                  Math.abs(e.currentTarget.currentTime - pendingTarget) > 0.04
                ) {
                  pendingNextVideoSeekRef.current = null;
                  try {
                    e.currentTarget.currentTime = pendingTarget;
                    return;
                  } catch {
                    // Fall through to redraw current frame
                  }
                }
                pendingNextVideoSeekRef.current = null;
                setVideoFrameReadyTick((t) => (t + 1) % 1000000);
              }}
              onTimeUpdate={() => setVideoFrameReadyTick((t) => t + 1)}
              onError={() => {
                if (nextVideoClip?.id && nextVideoClip?.mediaUrl) {
                  onMediaLoadError?.(nextVideoClip.id, nextVideoClip.name || 'Media');
                }
              }}
            />

            {/* Dedicated PIP Overlay Video Element */}
            <video
              ref={pipVideoElRef}
              data-player-pip-video="true"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
                opacity: 0,
                zIndex: 0,
              }}
              playsInline={true}
              preload="auto"
              onLoadedData={() => setVideoFrameReadyTick((t) => t + 1)}
              onSeeked={(e) => {
                const pendingTarget = pendingPipVideoSeekRef.current;
                if (
                  pendingTarget !== null &&
                  !isPlaying &&
                  Math.abs(e.currentTarget.currentTime - pendingTarget) > 0.04
                ) {
                  pendingPipVideoSeekRef.current = null;
                  try {
                    e.currentTarget.currentTime = pendingTarget;
                    return;
                  } catch {
                    // Fall through to redraw current frame
                  }
                }
                pendingPipVideoSeekRef.current = null;
                setVideoFrameReadyTick((t) => (t + 1) % 1000000);
              }}
              onTimeUpdate={() => setVideoFrameReadyTick((t) => t + 1)}
              onError={() => {
                if (activeOverlayClip?.id && activeOverlayClip?.mediaUrl) {
                  onMediaLoadError?.(activeOverlayClip.id, activeOverlayClip.name || 'Media');
                }
              }}
            />

            <canvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              onClick={(e) => {
                if (
                  draggingCanvasObj ||
                  cropDragState ||
                  performance.now() - lastCanvasDragAtMsRef.current < 350
                ) {
                  e.stopPropagation();
                }
              }}
              onMouseDown={handleCanvasMouseDown}
              onTouchStart={handleCanvasTouchStart}
              onTouchMove={handleCanvasTouchMove}
              onTouchEnd={handleCanvasTouchEnd}
              onTouchCancel={handleCanvasTouchEnd}
              onDoubleClick={() => {
                const target = getActiveSelectedCanvasClip();
                if (
                  target &&
                  !target.stickerEmoji &&
                  target.trackIndex !== 6 &&
                  (target.subtitleText ||
                    target.trackIndex === 2 ||
                    (target.trackIndex >= 8 && target.trackIndex <= 12))
                ) {
                  onSelectClipFromCanvas?.(target.id);
                  onOpenTextEditor?.(target.id);
                }
              }}
              style={{
                position: 'relative',
                zIndex: 1,
                width: '100%',
                height: '100%',
                aspectRatio: `${canvasW} / ${canvasH}`,
                objectFit: 'contain',
                touchAction: 'none',
              }}
              className="w-full h-full block cursor-move select-none"
            />

          {/* Cyan Magnetic Snap Selection Frame & Corner + Edge Resize Handles (tightly wraps visible layer) */}
          {!effectiveCropMode && showCanvasBoundingBox && selectedClipId && activeCanvasTarget && previewMode !== 'SOURCE' && (() => {
            const isTextOrSticker = Boolean(
              activeCanvasTarget.subtitleText ||
                activeCanvasTarget.trackIndex === 2 ||
                activeCanvasTarget.trackIndex === 6 ||
                activeCanvasTarget.stickerEmoji ||
                activeCanvasTarget.vfx3dConfig
            );
            const bBoxScale = (liveDragTransform?.clipId === activeCanvasTarget.id ? liveDragTransform.scale : activeCanvasTarget.scale) ?? 100;
            const bBoxPosX = (liveDragTransform?.clipId === activeCanvasTarget.id ? liveDragTransform.posX : activeCanvasTarget.posX) || 0;
            const bBoxPosY = (liveDragTransform?.clipId === activeCanvasTarget.id ? liveDragTransform.posY : activeCanvasTarget.posY) || 0;
            const bBoxRot = (liveDragTransform?.clipId === activeCanvasTarget.id ? liveDragTransform.rotation : activeCanvasTarget.rotation) || 0;

            const bound = isTextOrSticker
              ? canvasItemsBoundsRef.current.find((b) => b.clipId === activeCanvasTarget.id)
              : null;

            if (isTextOrSticker) {
              if (!bound) return null;
              const bLeft = `${bound.x * 100}%`;
              const bTop = `${bound.y * 100}%`;
              const bWidth = `${Math.max(0.04, bound.w) * 100}%`;
              const bHeight = `${Math.max(0.03, bound.h) * 100}%`;

              return (
                <div
                  data-testid="canvas-selection-bbox"
                  data-canvas-interactive="true"
                  style={{
                    position: 'absolute',
                    left: bLeft,
                    top: bTop,
                    width: bWidth,
                    height: bHeight,
                    pointerEvents: 'none',
                    transform: bBoxRot ? `rotate(${bBoxRot}deg)` : undefined,
                    transformOrigin: 'center center',
                  }}
                  className={`${
                    activeCanvasTarget.vfx3dConfig
                      ? 'border border-dashed border-[#00CAE0]/25'
                      : 'border-[1.5px] border-[#00CAE0]'
                  } z-20`}
                >
                  {/* Single clean top rotation stem */}
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-[1.5px] h-4 bg-[#00CAE0] pointer-events-none">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#00CAE0] -translate-x-[4px] -translate-y-1.5 shadow-sm" />
                  </div>
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'nw')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'nw')}
                    title="Kéo góc để thu phóng văn bản"
                    className="pointer-events-auto absolute -top-1.25 -left-1.25 w-2.5 h-2.5 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-nwse-resize hover:scale-125 active:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'ne')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'ne')}
                    title="Kéo góc để thu phóng văn bản"
                    className="pointer-events-auto absolute -top-1.25 -right-1.25 w-2.5 h-2.5 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-nesw-resize hover:scale-125 active:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'sw')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'sw')}
                    title="Kéo góc để thu phóng văn bản"
                    className="pointer-events-auto absolute -bottom-1.25 -left-1.25 w-2.5 h-2.5 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-nesw-resize hover:scale-125 active:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'se')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'se')}
                    title="Kéo góc để thu phóng văn bản"
                    className="pointer-events-auto absolute -bottom-1.25 -right-1.25 w-2.5 h-2.5 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-nwse-resize hover:scale-125 active:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                </div>
              );
            }

            const ovBox =
              overlayBoundsRef.current && overlayBoundsRef.current.clipId === activeCanvasTarget.id
                ? overlayBoundsRef.current
                : null;
            if (ovBox) {
              return (
                <div
                  data-testid="canvas-selection-bbox"
                  data-canvas-interactive="true"
                  style={{
                    position: 'absolute',
                    left: `${ovBox.x * 100}%`,
                    top: `${ovBox.y * 100}%`,
                    width: `${Math.max(0.04, ovBox.w) * 100}%`,
                    height: `${Math.max(0.04, ovBox.h) * 100}%`,
                    transform: bBoxRot ? `rotate(${bBoxRot}deg)` : undefined,
                    transformOrigin: 'center center',
                  }}
                  className="pointer-events-none border-2 border-[#00CAE0] shadow-sm z-20"
                >
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'nw')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'nw')}
                    className="pointer-events-auto absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nwse-resize touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'ne')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'ne')}
                    className="pointer-events-auto absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nesw-resize touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'sw')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'sw')}
                    className="pointer-events-auto absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nesw-resize touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                  <div
                    onMouseDown={(e) => handleStartResizeHandle(e, 'se')}
                    onTouchStart={(e) => handleStartResizeHandle(e, 'se')}
                    className="pointer-events-auto absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nwse-resize touch-none after:absolute after:-inset-2.5 after:content-['']"
                  />
                </div>
              );
            }

            const activeMediaW =
              activeCanvasTarget.mediaWidth ||
              (activeCanvasTarget.id === activeVideoClip?.id && videoElRef.current?.videoWidth) ||
              canvasW;
            const activeMediaH =
              activeCanvasTarget.mediaHeight ||
              (activeCanvasTarget.id === activeVideoClip?.id && videoElRef.current?.videoHeight) ||
              canvasH;
            const tightBox = computeTightLayerBoundingBox({
              canvasWidth: canvasW,
              canvasHeight: canvasH,
              mediaWidth: activeMediaW,
              mediaHeight: activeMediaH,
              posX: bBoxPosX,
              posY: bBoxPosY,
              scale: bBoxScale,
              scaleX: activeCanvasTarget.scaleX,
              scaleY: activeCanvasTarget.scaleY,
              uniformScale: activeCanvasTarget.uniformScale,
              rotation: bBoxRot,
              cropRotateDeg: activeCanvasTarget.cropRotateDeg,
              flipH: activeCanvasTarget.flipH,
              flipV: activeCanvasTarget.flipV,
              cropLeft: activeCanvasTarget.cropLeft,
              cropTop: activeCanvasTarget.cropTop,
              cropRight: activeCanvasTarget.cropRight,
              cropBottom: activeCanvasTarget.cropBottom,
              stabilizeScaleMult: computeStabilizeCropScale(activeCanvasTarget.stabilizeLevel),
            });

            return (
              <div
                data-testid="canvas-selection-bbox"
                data-canvas-interactive="true"
                style={{
                  position: 'absolute',
                  left: `${tightBox.centerXFrac * 100}%`,
                  top: `${tightBox.centerYFrac * 100}%`,
                  width: `${tightBox.widthFrac * 100}%`,
                  height: `${tightBox.heightFrac * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${tightBox.rotationDeg}deg)`,
                  transformOrigin: 'center center',
                }}
                className={`pointer-events-none z-20 ${
                  isSnappedToFrame
                    ? 'border-2 border-[#00CAE0] shadow-[inset_0_0_18px_rgba(0,229,204,0.45),0_0_16px_rgba(0,229,204,0.65)]'
                    : 'border-2 border-[#00CAE0] shadow-sm'
                }`}
              >
                {/* 4 Corner Round Handles */}
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'nw')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'nw')}
                  title="Kéo góc để thu phóng video"
                  className="pointer-events-auto absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nwse-resize hover:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                />
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'ne')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'ne')}
                  title="Kéo góc để thu phóng video"
                  className="pointer-events-auto absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nesw-resize hover:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                />
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'sw')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'sw')}
                  title="Kéo góc để thu phóng video"
                  className="pointer-events-auto absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nesw-resize hover:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                />
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'se')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'se')}
                  title="Kéo góc để thu phóng video"
                  className="pointer-events-auto absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#00CAE0] shadow-md cursor-nwse-resize hover:scale-125 transition-transform touch-none after:absolute after:-inset-2.5 after:content-['']"
                />

                {/* 4 Edge Anchor Handles */}
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'n')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'n')}
                  title="Kéo cạnh trên để thu phóng video"
                  className="pointer-events-auto absolute -top-1.5 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-ns-resize hover:scale-125 transition-transform touch-none"
                />
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 's')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 's')}
                  title="Kéo cạnh dưới để thu phóng video"
                  className="pointer-events-auto absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-ns-resize hover:scale-125 transition-transform touch-none"
                />
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'w')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'w')}
                  title="Kéo cạnh trái để thu phóng video"
                  className="pointer-events-auto absolute top-1/2 -left-1.5 -translate-y-1/2 w-2 h-6 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-ew-resize hover:scale-125 transition-transform touch-none"
                />
                <div
                  onMouseDown={(e) => handleStartResizeHandle(e, 'e')}
                  onTouchStart={(e) => handleStartResizeHandle(e, 'e')}
                  title="Kéo cạnh phải để thu phóng video"
                  className="pointer-events-auto absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-6 rounded-full bg-white border border-[#00CAE0] shadow-sm cursor-ew-resize hover:scale-125 transition-transform touch-none"
                />
              </div>
            );
          })()}

          {/* Interactive 8-Handle Non-Destructive Crop Grid directly inside Preview Canvas */}
          {effectiveCropMode && cropTargetClip && previewMode !== 'SOURCE' && (() => {
            const layerW = cropTargetClip.mediaWidth || (cropTargetClip.id === activeVideoClip?.id && videoElRef.current?.videoWidth) || canvasW;
            const layerH = cropTargetClip.mediaHeight || (cropTargetClip.id === activeVideoClip?.id && videoElRef.current?.videoHeight) || canvasH;
            const uncroppedBox = computeTightLayerBoundingBox({
              canvasWidth: canvasW,
              canvasHeight: canvasH,
              mediaWidth: layerW,
              mediaHeight: layerH,
              posX: cropTargetClip.posX || 0,
              posY: cropTargetClip.posY || 0,
              scale: cropTargetClip.scale ?? 100,
              scaleX: cropTargetClip.scaleX,
              scaleY: cropTargetClip.scaleY,
              uniformScale: cropTargetClip.uniformScale,
              rotation: cropTargetClip.rotation || 0,
              cropRotateDeg: cropTargetClip.cropRotateDeg || 0,
              cropLeft: 0,
              cropTop: 0,
              cropRight: 0,
              cropBottom: 0,
              stabilizeScaleMult: computeStabilizeCropScale(cropTargetClip.stabilizeLevel),
            });
            const rawRect: InteractiveCropRect = liveCropRect || {
              cropLeft: cropTargetClip.cropLeft ?? 0,
              cropTop: cropTargetClip.cropTop ?? 0,
              cropRight: cropTargetClip.cropRight ?? 0,
              cropBottom: cropTargetClip.cropBottom ?? 0,
            };
            const cRect: InteractiveCropRect = {
              cropLeft: cropTargetClip.flipH ? rawRect.cropRight : rawRect.cropLeft,
              cropRight: cropTargetClip.flipH ? rawRect.cropLeft : rawRect.cropRight,
              cropTop: cropTargetClip.flipV ? rawRect.cropBottom : rawRect.cropTop,
              cropBottom: cropTargetClip.flipV ? rawRect.cropTop : rawRect.cropBottom,
            };
            const layerBoxWidthPx = Math.max(24, uncroppedBox.uncroppedWidthFrac * fittedBoxW);
            const layerBoxHeightPx = Math.max(24, uncroppedBox.uncroppedHeightFrac * fittedBoxH);
            const startCropHandleDrag = (e: React.MouseEvent | React.TouchEvent, handle: InteractiveCropDragHandle) => {
              e.stopPropagation();
              if ('cancelable' in e && e.cancelable) e.preventDefault();
              onCanvasDragStart?.();
              const clientX = 'touches' in e && e.touches.length > 0 ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
              const clientY = 'touches' in e && e.touches.length > 0 ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
              const effectiveHandle: InteractiveCropDragHandle = cropTargetClip.flipH || cropTargetClip.flipV
                ? (handle
                    .replace('e', 'X_E')
                    .replace('w', cropTargetClip.flipH ? 'e' : 'w')
                    .replace('X_E', cropTargetClip.flipH ? 'w' : 'e')
                    .replace('n', cropTargetClip.flipV ? 'X_S' : 'n')
                    .replace('s', cropTargetClip.flipV ? 'n' : 's')
                    .replace('X_S', 's') as InteractiveCropDragHandle)
                : handle;
              setCropDragState({
                clipId: cropTargetClip.id,
                handle: effectiveHandle,
                startX: clientX,
                startY: clientY,
                startCrop: { ...rawRect },
                layerBoxWidthPx,
                layerBoxHeightPx,
                layerWidthPx: layerW,
                layerHeightPx: layerH,
                aspectPreset: cropAspectPreset,
              });
            };

            return (
              <div
                data-testid="canvas-interactive-crop-overlay"
                data-canvas-interactive="true"
                style={{
                  position: 'absolute',
                  left: `${uncroppedBox.uncroppedCenterXFrac * 100}%`,
                  top: `${uncroppedBox.uncroppedCenterYFrac * 100}%`,
                  width: `${uncroppedBox.uncroppedWidthFrac * 100}%`,
                  height: `${uncroppedBox.uncroppedHeightFrac * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${uncroppedBox.rotationDeg}deg)`,
                  transformOrigin: 'center center',
                }}
                className="z-30 overflow-visible"
              >
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                  <div style={{ top: 0, left: 0, right: 0, height: `${cRect.cropTop}%` }} className="absolute bg-black/65" />
                  <div style={{ bottom: 0, left: 0, right: 0, height: `${cRect.cropBottom}%` }} className="absolute bg-black/65" />
                  <div style={{ top: `${cRect.cropTop}%`, bottom: `${cRect.cropBottom}%`, left: 0, width: `${cRect.cropLeft}%` }} className="absolute bg-black/65" />
                  <div style={{ top: `${cRect.cropTop}%`, bottom: `${cRect.cropBottom}%`, right: 0, width: `${cRect.cropRight}%` }} className="absolute bg-black/65" />
                </div>

                <div
                  style={{
                    left: `${cRect.cropLeft}%`,
                    top: `${cRect.cropTop}%`,
                    right: `${cRect.cropRight}%`,
                    bottom: `${cRect.cropBottom}%`,
                  }}
                  onMouseDown={(e) => startCropHandleDrag(e, 'move')}
                  onTouchStart={(e) => startCropHandleDrag(e, 'move')}
                  className="absolute border-2 border-[#00CAE0] cursor-move touch-none"
                >
                  <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
                    {Array.from({ length: 9 }).map((_, idx) => (
                      <div key={idx} className="border border-white/25" />
                    ))}
                  </div>
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'nw')} onTouchStart={(e) => startCropHandleDrag(e, 'nw')} className="absolute -top-2 -left-2 w-4 h-4 rounded-sm bg-white border-2 border-[#00CAE0] shadow cursor-nwse-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'ne')} onTouchStart={(e) => startCropHandleDrag(e, 'ne')} className="absolute -top-2 -right-2 w-4 h-4 rounded-sm bg-white border-2 border-[#00CAE0] shadow cursor-nesw-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'sw')} onTouchStart={(e) => startCropHandleDrag(e, 'sw')} className="absolute -bottom-2 -left-2 w-4 h-4 rounded-sm bg-white border-2 border-[#00CAE0] shadow cursor-nesw-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'se')} onTouchStart={(e) => startCropHandleDrag(e, 'se')} className="absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-white border-2 border-[#00CAE0] shadow cursor-nwse-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'n')} onTouchStart={(e) => startCropHandleDrag(e, 'n')} className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-7 h-2 rounded-full bg-white border border-[#00CAE0] shadow cursor-ns-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 's')} onTouchStart={(e) => startCropHandleDrag(e, 's')} className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-7 h-2 rounded-full bg-white border border-[#00CAE0] shadow cursor-ns-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'w')} onTouchStart={(e) => startCropHandleDrag(e, 'w')} className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2 h-7 rounded-full bg-white border border-[#00CAE0] shadow cursor-ew-resize touch-none" />
                  <div onMouseDown={(e) => startCropHandleDrag(e, 'e')} onTouchStart={(e) => startCropHandleDrag(e, 'e')} className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-7 rounded-full bg-white border border-[#00CAE0] shadow cursor-ew-resize touch-none" />
                </div>
              </div>
            );
          })()}

          {/* Interactive Split-Screen Before / After Wipe Divider */}
          {showBeforeAfterSplit && (
            <div
              onMouseDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                const frameEl = canvasFrameRef.current;
                if (!frameEl) return;
                const handleMove = (ev: MouseEvent) => {
                  const rect = frameEl.getBoundingClientRect();
                  const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
                  setSplitComparePercent(Math.max(5, Math.min(95, pct)));
                };
                const handleUp = () => {
                  window.removeEventListener('mousemove', handleMove);
                  window.removeEventListener('mouseup', handleUp);
                  wipeCleanupRef.current = null;
                };
                wipeCleanupRef.current?.();
                wipeCleanupRef.current = handleUp;
                window.addEventListener('mousemove', handleMove);
                window.addEventListener('mouseup', handleUp);
              }}
              style={{ left: `${splitComparePercent}%` }}
              className="absolute inset-y-0 w-0.5 bg-[#00E5CC] shadow-[0_0_8px_rgba(0,229,204,0.85)] z-30 cursor-ew-resize group"
            >
              <div className="absolute top-2 -left-12 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-semibold text-[#D4D4D8] pointer-events-none">
                {language === 'en' ? 'Before' : 'Gốc'}
              </div>
              <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#00E5CC]/90 text-[9px] font-bold text-[#090B10] pointer-events-none">
                {language === 'en' ? 'After' : 'Đã chỉnh'}
              </div>
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#00E5CC] text-[#090B10] flex items-center justify-center text-[10px] font-bold shadow-md">
                ↔
              </div>
            </div>
          )}

          {/* Rule of Thirds (3x3) + Center Crosshair Composition Grid */}
          {showGridOverlay && (
            <div className="absolute inset-0 pointer-events-none select-none z-10">
              <div className="w-full h-full grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/20" />
                ))}
              </div>
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center">
                <div className="w-full h-[1px] bg-amber-300/75" />
                <div className="absolute h-full w-[1px] bg-amber-300/75" />
              </div>
            </div>
          )}

          {/* Platform-aware Safe Area Overlay (TikTok/Reels 9:16 + Broadcast 16:9 Action/Title Safe) */}
          {showSafeArea && (
            <div className="absolute inset-0 pointer-events-none select-none z-10">
              {canvasH > canvasW ? (
                <>
                  {/* Top Header / Following Bar Margin */}
                  <div className="absolute inset-x-3 top-2 h-[10%] border border-dashed border-amber-400/60 bg-amber-500/10 rounded flex items-center justify-center text-[8px] font-semibold text-amber-300">
                    {language === 'en' ? 'Top UI Zone (Avoid)' : 'Vùng Header TikTok / Reels'}
                  </div>
                  {/* Right-Side Action Icons Strip (Like / Comment / Share) */}
                  <div className="absolute right-2 top-[38%] bottom-[22%] w-[16%] border border-dashed border-rose-400/70 bg-rose-500/10 rounded flex flex-col items-center justify-around py-2 text-[8px] text-rose-300">
                    <span>♥</span>
                    <span>💬</span>
                    <span>↗</span>
                  </div>
                  {/* Bottom Caption & Sound Bar Zone */}
                  <div className="absolute inset-x-3 bottom-2 h-[20%] border border-dashed border-[#00CAE0]/70 bg-[#00CAE0]/10 rounded flex items-center justify-center text-[9px] font-medium text-[#00CAE0]">
                    {language === 'en'
                      ? 'Caption / Subtitles Safe Boundary (9:16)'
                      : 'Vùng Caption / Phụ đề an toàn (TikTok · Reels · Shorts)'}
                  </div>
                </>
              ) : (
                <>
                  {/* Action Safe 93% */}
                  <div className="absolute inset-[3.5%] border border-dashed border-amber-400/55 rounded" />
                  {/* Title Safe 90% */}
                  <div className="absolute inset-[7.5%] border border-dashed border-[#00CAE0]/70 rounded flex items-end justify-center pb-1">
                    <span className="px-1.5 py-0.5 rounded bg-black/60 text-[8px] font-semibold text-[#00CAE0]">
                      {language === 'en' ? 'Broadcast Title Safe (90%)' : 'Khung an toàn Tiêu đề (90%) & Hành động (93%)'}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
          </div>
        </div>
        {/* Dedicated SOURCE PREVIEW overlay when inspecting a Media Bin item before placing it on Timeline */}
        {previewMode === 'SOURCE' && sourcePreviewMedia && (
          <div
            data-source-preview-stage="true"
            data-keep-source-preview="true"
            data-keep-dark="true"
            className="absolute inset-0 z-40 bg-[#080A0F]/98 flex flex-col justify-between p-2.5 select-none"
          >
            <div className="flex items-center justify-between gap-2 z-10">
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#00CAE0]/15 border border-[#00CAE0]/50 text-[#00CAE0] text-[10px] font-semibold truncate max-w-[72%]">
                <Film className="w-3 h-3 shrink-0" />
                <span className="uppercase tracking-wide font-bold">SOURCE</span>
                <span className="text-white/90 truncate">{sourcePreviewMedia.name}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onExitSourcePreview?.();
                }}
                className="px-2 py-0.5 rounded bg-[#1B1E28] hover:bg-[#00CAE0] text-[#E4E4E7] hover:text-[#071013] border border-[#2D3242] text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <X className="w-3 h-3" />
                <span>{language === 'en' ? 'Back to Timeline' : 'Về Timeline'}</span>
              </button>
            </div>

            <div className="relative flex-1 min-h-0 my-1.5 flex items-center justify-center rounded-md overflow-hidden bg-black/75 border border-[#222632]">
              {sourcePreviewMedia.type === 'video' && sourcePreviewMedia.mediaUrl ? (
                <video
                  ref={sourceVideoElRef}
                  data-source-preview-video="true"
                  src={sourcePreviewMedia.mediaUrl}
                  playsInline={true}
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    if (Number.isFinite(dur) && dur > 0) setSourceDurationSec(dur);
                    try {
                      e.currentTarget.currentTime = 0;
                    } catch {
                      // Ignore
                    }
                  }}
                  onTimeUpdate={(e) => setSourceCurrentSec(e.currentTarget.currentTime)}
                  onPlay={() => setIsSourcePlaying(true)}
                  onPause={() => setIsSourcePlaying(false)}
                  onEnded={() => setIsSourcePlaying(false)}
                  className="max-w-full max-h-full object-contain"
                />
              ) : sourcePreviewMedia.type === 'image' && (sourcePreviewMedia.mediaUrl || sourcePreviewMedia.thumbnailUrl) ? (
                <img
                  src={sourcePreviewMedia.mediaUrl || sourcePreviewMedia.thumbnailUrl}
                  alt={sourcePreviewMedia.name}
                  className="max-w-full max-h-full object-contain"
                />
              ) : sourcePreviewMedia.type === 'audio' ? (
                <div className="flex flex-col items-center justify-center gap-2.5 px-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-[#00CAE0]/15 border border-[#00CAE0]/50 flex items-center justify-center text-[#00CAE0]">
                    <Volume2 className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-semibold text-white max-w-xs truncate">
                    {sourcePreviewMedia.name}
                  </div>
                  <div className="flex items-end gap-1 h-7">
                    {Array.from({ length: 16 }).map((_, idx) => (
                      <div
                        key={idx}
                        style={{
                          height: `${25 + ((idx * 37 + (isSourcePlaying ? Math.round(sourceCurrentSec * 12) : 0)) % 75)}%`,
                        }}
                        className="w-1 rounded-full bg-[#00CAE0]/80 transition-all duration-100"
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  style={{ background: sourcePreviewMedia.gradient || 'linear-gradient(135deg,#0F172A,#0E7490)' }}
                  className="w-full h-full flex flex-col items-center justify-center p-4 text-center"
                >
                  <Film className="w-8 h-8 text-[#00CAE0] mb-1.5" />
                  <span className="text-xs font-bold text-white">{sourcePreviewMedia.name}</span>
                  <span className="text-[10px] text-white/75 mt-0.5">
                    {language === 'en' ? 'Sample placeholder — import a local file to play video' : 'Mục mẫu — hãy nhập tệp từ máy để phát video thật'}
                  </span>
                </div>
              )}

              <audio
                ref={sourceAudioElRef}
                data-source-preview-audio="true"
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration;
                  if (Number.isFinite(dur) && dur > 0) setSourceDurationSec(dur);
                }}
                onTimeUpdate={(e) => setSourceCurrentSec(e.currentTarget.currentTime)}
                onPlay={() => setIsSourcePlaying(true)}
                onPause={() => setIsSourcePlaying(false)}
                onEnded={() => setIsSourcePlaying(false)}
                className="hidden"
              />
            </div>

            {sourcePreviewMedia.type !== 'image' && sourcePreviewMedia.mediaUrl && (
              <div className="flex items-center gap-2 px-1 z-10">
                <button
                  type="button"
                  onClick={() => {
                    const el = sourcePreviewMedia.type === 'audio' ? sourceAudioElRef.current : sourceVideoElRef.current;
                    if (!el) return;
                    if (el.paused) {
                      if (sourceDurationSec > 0 && el.currentTime >= sourceDurationSec - 0.05) {
                        el.currentTime = 0;
                      }
                      el.play().catch(() => {});
                    } else {
                      el.pause();
                    }
                  }}
                  aria-label={isSourcePlaying ? 'Tạm dừng xem trước nguồn' : 'Phát xem trước nguồn'}
                  className="w-7 h-7 rounded-full bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  {isSourcePlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
                </button>
                <span className="text-[10px] font-mono text-[#00CAE0] shrink-0">
                  {formatTimecode(sourceCurrentSec, fps)}
                </span>
                <input
                  type="range"
                  aria-label="Thanh tua xem trước nguồn"
                  min={0}
                  max={Math.max(0.1, sourceDurationSec || sourcePreviewMedia.duration || 1)}
                  step={0.05}
                  value={Math.min(Math.max(0, sourceCurrentSec), Math.max(0.1, sourceDurationSec || sourcePreviewMedia.duration || 1))}
                  onChange={(e) => {
                    const nextT = Number(e.target.value);
                    const el = sourcePreviewMedia.type === 'audio' ? sourceAudioElRef.current : sourceVideoElRef.current;
                    if (el) {
                      try {
                        el.currentTime = nextT;
                      } catch {
                        // Ignore
                      }
                    }
                    setSourceCurrentSec(nextT);
                  }}
                  className="flex-1 min-w-0 accent-[#00CAE0] cursor-pointer"
                />
                <span className="text-[10px] font-mono text-[#9CA3AF] shrink-0">
                  {formatTimecode(sourceDurationSec || sourcePreviewMedia.duration || 0, fps)}
                </span>
              </div>
            )}
          </div>
        )}

      {/* Floating Interactive Crop Ratio Bar inside Preview Stage */}
      {effectiveCropMode && cropTargetClip && previewMode !== 'SOURCE' && (
        <div
          data-testid="preview-crop-toolbar"
          className="absolute bottom-2 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-16px)] flex flex-wrap items-center justify-center gap-1 px-2.5 py-1.5 rounded-2xl sm:rounded-full bg-[#14171F]/95 border border-[#00CAE0]/50 shadow-2xl backdrop-blur-md text-[11px] text-white whitespace-nowrap"
        >
          {(['free', '16:9', '9:16', '1:1', '4:3', '3:4'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setCropAspectPreset(preset);
                const layerW = cropTargetClip.mediaWidth || (cropTargetClip.id === activeVideoClip?.id && videoElRef.current?.videoWidth) || canvasW;
                const layerH = cropTargetClip.mediaHeight || (cropTargetClip.id === activeVideoClip?.id && videoElRef.current?.videoHeight) || canvasH;
                const next = applyInteractiveCropPreset(preset, layerW, layerH);
                onCanvasDragStart?.();
                onUpdateClipCrop?.(cropTargetClip.id, { ...next, cropAspectPreset: preset });
              }}
              className={`px-2 py-0.5 rounded-full font-medium cursor-pointer transition-colors ${
                cropAspectPreset === preset
                  ? 'bg-[#00CAE0] text-[#071013] font-semibold'
                  : 'text-[#CBD5E1] hover:bg-white/10'
              }`}
            >
              {preset === 'free' ? (language === 'en' ? 'Free' : 'Tự do') : preset}
            </button>
          ))}
          <span className="w-px h-3.5 bg-white/20 mx-0.5" />
          <button
            type="button"
            onClick={() => {
              setCropAspectPreset('free');
              onCanvasDragStart?.();
              onUpdateClipCrop?.(cropTargetClip.id, {
                cropLeft: 0,
                cropTop: 0,
                cropRight: 0,
                cropBottom: 0,
                cropAspectPreset: 'free',
              });
            }}
            title={language === 'en' ? 'Reset crop' : 'Đặt lại cắt khung'}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full text-amber-300 hover:bg-amber-400/15 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{language === 'en' ? 'Reset' : 'Đặt lại'}</span>
          </button>
          <button
            type="button"
            onClick={() => toggleCropMode(false)}
            className="px-2.5 py-0.5 rounded-full bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold cursor-pointer"
          >
            {language === 'en' ? 'Done' : 'Xong'}
          </button>
        </div>
      )}
      </div>

      {/* Bottom Controls: Clean classic bar outside Fullscreen; scrubber + auto-hide overlay inside Fullscreen */}
      {!hideBottomControls && (
        <div
          className={
            isPreviewFullscreen
              ? `absolute bottom-0 left-0 right-0 z-40 shrink-0 transition-opacity duration-200 bg-[#121318]/92 backdrop-blur-md border-t border-[#24262C] text-[#E4E4EA] ${
                  fsControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`
              : 'shrink-0'
          }
        >
          {isPreviewFullscreen && previewMode !== 'SOURCE' && totalDurationSec > 0 && (
            <div className="px-3 pt-1.5 pb-0.5 flex items-center gap-2 select-none">
              <input
                type="range"
                data-testid="preview-video-scrubber"
                aria-label={language === 'en' ? 'Scrub preview playback position' : 'Kéo tua thời lượng video trên Preview'}
                min={0}
                max={Math.max(0.1, totalDurationSec)}
                step={0.01}
                value={Math.min(Math.max(0, playheadSec), Math.max(0.1, totalDurationSec))}
                onChange={(e) => {
                  seekPlayheadTo(Number(e.target.value));
                  wakeFullscreenControls();
                }}
                style={{
                  background: `linear-gradient(to right, #00CAE0 ${
                    totalDurationSec > 0 ? Math.min(100, Math.max(0, (playheadSec / totalDurationSec) * 100)) : 0
                  }%, #2C303A ${
                    totalDurationSec > 0 ? Math.min(100, Math.max(0, (playheadSec / totalDurationSec) * 100)) : 0
                  }%)`,
                }}
                className="w-full h-1.5 rounded-full appearance-none cursor-pointer accent-[#00CAE0]"
              />
            </div>
          )}

          <div
            role="region"
            aria-label={language === 'en' ? 'Preview Transport Controls' : 'Điều khiển phát và tỷ lệ màn hình'}
            className={`flex items-center justify-between px-3 h-10 shrink-0 relative select-none ${
              isPreviewFullscreen
                ? 'bg-transparent text-[#E4E4EA]'
                : isLightMode
                ? 'border-t bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
                : 'border-t bg-[#15161A] border-[#24262C] text-[#E4E4EA]'
            }`}
          >
        {/* Left: Double-click Editable Timecode */}
        <div className="flex items-center gap-1.5 font-mono text-xs tracking-tight whitespace-nowrap">
          {isEditingTimecode ? (
            <input
              type="text"
              autoFocus
              aria-label={language === 'en' ? 'Jump to timecode (HH:MM:SS:FF)' : 'Nhập mốc thời gian nhảy tới (HH:MM:SS:FF)'}
              value={timecodeInputVal}
              onChange={(e) => setTimecodeInputVal(e.target.value)}
              placeholder="HH:MM:SS:FF"
              onBlur={() => {
                const parsed = parseTimecodeInput(timecodeInputVal, fps);
                if (parsed !== null) seekPlayheadTo(parsed);
                setIsEditingTimecode(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  const parsed = parseTimecodeInput(timecodeInputVal, fps);
                  if (parsed !== null) seekPlayheadTo(parsed);
                  setIsEditingTimecode(false);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsEditingTimecode(false);
                }
              }}
              className="w-24 px-1.5 py-0.5 text-xs font-mono bg-[#121317] border border-[#00CAE0] rounded text-[#00CAE0]"
            />
          ) : (
            <span
              ref={scrubTimecodeElRef}
              tabIndex={0}
              role="button"
              aria-label={
                language === 'en'
                  ? `Current timecode ${formatTimecode(playheadSec, fps)}, double click or press Enter to edit`
                  : `Thời gian hiện tại ${formatTimecode(playheadSec, fps)}, nhấp đúp hoặc nhấn Enter để nhập mốc thời gian`
              }
              onDoubleClick={() => {
                setTimecodeInputVal(formatTimecode(playheadSec, fps));
                setIsEditingTimecode(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  setTimecodeInputVal(formatTimecode(playheadSec, fps));
                  setIsEditingTimecode(true);
                }
              }}
              title="Nhấp đúp để gõ số giây / Timecode nhảy đến vị trí bất kỳ"
              className="text-[#00CAE0] font-semibold cursor-pointer hover:underline focus:outline-none rounded px-0.5"
            >
              {formatTimecode(playheadSec, fps)}
            </span>
          )}
          <span className={isLightMode ? 'text-[#94A3B8]' : 'text-[#6B7280]'}>/</span>
          <span className={isLightMode ? 'text-[#64748B]' : 'text-[#A1A1AA]'}>
            {formatTimecode(totalDurationSec, fps)}
          </span>
        </div>

        {/* Center: Precision Transport Controls (Step Back, Play/Pause, Step Forward) */}
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onStepFrame(-1);
              flashShuttleHud('« -1 Frame');
            }}
            aria-label={language === 'en' ? 'Step backward 1 frame (Left / J)' : 'Lùi 1 khung hình (Phím Trái / J)'}
            title="Lùi 1 khung hình (Phím Trái / J)"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              isLightMode
                ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                : 'text-[#A1A1AA] hover:text-white hover:bg-[#252830]'
            }`}
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePlay();
            }}
            aria-pressed={isPlaying}
            aria-label={
              isPlaying
                ? language === 'en'
                  ? 'Pause Preview (Space / K)'
                  : 'Tạm dừng phát (Space / K)'
                : language === 'en'
                ? 'Play Preview (Space / K)'
                : 'Phát xem trước (Space / K)'
            }
            title={isPlaying ? 'Tạm dừng (Space / K)' : 'Phát (Space / K)'}
            className={`p-2 rounded-full transition-all cursor-pointer shadow-xs ${
              isPlaying
                ? 'bg-[#00CAE0] text-black hover:bg-[#00D8EE]'
                : isLightMode
                ? 'bg-[#F1F5F9] text-[#0F172A] hover:bg-[#E2E8F0] hover:text-[#0284C7] border border-[#CBD5E1]'
                : 'bg-[#22242B] text-white hover:bg-[#2A2D36] hover:text-[#00CAE0] border border-[#323642]'
            }`}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onStepFrame(1);
              flashShuttleHud('+1 Frame »');
            }}
            aria-label={language === 'en' ? 'Step forward 1 frame (Right / L)' : 'Tiến 1 khung hình (Phím Phải / L)'}
            title="Tiến 1 khung hình (Phím Phải / L)"
            className={`p-1.5 rounded transition-colors cursor-pointer ${
              isLightMode
                ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                : 'text-[#A1A1AA] hover:text-white hover:bg-[#252830]'
            }`}
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Monitor Speed (0.5x-2x), Player Zoom, Preview Quality, Aspect Ratio & Fullscreen */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="canvas-monitor-speed-btn"
            onClick={() => {
              const order = [0.5, 1, 1.5, 2] as const;
              const currentIdx = order.findIndex((r) => Math.abs(r - monitorSpeed) < 0.05);
              const next = order[((currentIdx >= 0 ? currentIdx : 1) + 1) % order.length];
              setInternalMonitorSpeed(next);
              onPlaybackRateChange?.(next);
              flashShuttleHud(`Monitor ${next}x`);
            }}
            aria-label={
              language === 'en'
                ? `Preview playback speed ${monitorSpeed}x`
                : `Tốc độ xem thử trên Player hiện tại ${monitorSpeed}x`
            }
            title="Tốc độ xem thử trên Player (0.5x / 1x / 1.5x / 2x - không làm đổi dữ liệu clip)"
            className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border cursor-pointer transition-colors ${
              Math.abs(monitorSpeed - 1) > 0.01
                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                : isLightMode
                ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:text-[#0F172A]'
                : 'bg-[#1C1D22] border-[#2A2C34] text-[#A1A1AA] hover:text-white'
            }`}
          >
            {monitorSpeed}x
          </button>
          {/* Player Zoom Selector */}
          <div ref={zoomMenuContainerRef} className="relative">
            <button
              type="button"
              data-testid="preview-zoom-menu-btn"
              onClick={() => {
                setShowZoomMenu((v) => !v);
                setShowQualityMenu(false);
                setShowRatioMenu(false);
              }}
              aria-haspopup="menu"
              aria-expanded={showZoomMenu}
              aria-label={
                language === 'en'
                  ? `Preview zoom (${viewportState.preset === 'fit' ? 'Fit' : `${Math.round(viewScale * 100)}%`})`
                  : `Thu phóng màn hình xem trước (${viewportState.preset === 'fit' ? 'Vừa khung' : `${Math.round(viewScale * 100)}%`})`
              }
              title="Thu phóng góc nhìn Preview (Ctrl + Lăn chuột · Space + Kéo để trượt)"
              className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded cursor-pointer transition-all ${
                isLightMode
                  ? 'text-[#334155] hover:text-[#0F172A] bg-[#F8FAFC] border-[#CBD5E1] hover:border-[#94A3B8]'
                  : 'text-[#D1D5DB] hover:text-white bg-[#1C1D22] border-[#2A2C34] hover:border-[#383C48]'
              }`}
            >
              <ZoomIn className="w-3 h-3 text-[#00CAE0]" />
              <span>{viewportState.preset === 'fit' ? 'Fit' : `${Math.round(viewScale * 100)}%`}</span>
            </button>
            {showZoomMenu && (
              <div
                role="menu"
                aria-label={language === 'en' ? 'Preview Zoom Presets' : 'Tỷ lệ thu phóng màn hình Player'}
                className={`absolute bottom-8 right-0 z-30 border rounded-lg shadow-xl py-1 min-w-[130px] ${
                  isLightMode
                    ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#181920] border-[#2D303B] text-[#D1D5DB]'
                }`}
              >
                {(['fit', '50', '100', '200', '400'] as ViewportZoomPreset[]).map((z) => (
                  <button
                    key={z}
                    type="button"
                    role="menuitemradio"
                    aria-checked={viewportState.preset === z}
                    onClick={() => {
                      setViewportState(setViewportZoomPreset(z));
                      setShowZoomMenu(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs cursor-pointer ${
                      isLightMode ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                    } ${
                      viewportState.preset === z
                        ? 'text-[#00CAE0] font-semibold'
                        : isLightMode
                        ? 'text-[#334155]'
                        : 'text-[#D1D5DB]'
                    }`}
                  >
                    {z === 'fit' ? 'Fit (Vừa khung)' : `${z}%`}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Preview Quality Selector */}
          <div ref={qualityMenuContainerRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setShowQualityMenu((v) => !v);
                setShowRatioMenu(false);
                setShowZoomMenu(false);
              }}
              aria-haspopup="menu"
              aria-expanded={showQualityMenu}
              aria-label={language === 'en' ? `Preview quality (${qualityLabel})` : `Chất lượng xem trước (${qualityLabel})`}
              title="Chất lượng xem trước"
              className={`px-1.5 py-0.5 text-[10px] font-medium border rounded whitespace-nowrap cursor-pointer ${
                isLightMode
                  ? 'text-[#334155] hover:text-[#0F172A] bg-[#F8FAFC] border-[#CBD5E1]'
                  : 'text-[#D4D4D8] hover:text-white bg-[#242429] border-[#383840]'
              }`}
            >
              {qualityLabel}
            </button>
            {showQualityMenu && (
              <div
                role="menu"
                aria-label={language === 'en' ? 'Preview Quality Options' : 'Tùy chọn chất lượng xem trước'}
                className={`absolute bottom-7 right-0 z-30 border rounded shadow-xl py-1 min-w-[115px] ${
                  isLightMode
                    ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#1F1F26] border-[#383842] text-[#D4D4D8]'
                }`}
              >
                {(
                  [
                    { id: 'full', label: 'Đầy đủ (High)' },
                    { id: 'half', label: '1/2 (Mượt)' },
                    { id: 'quarter', label: '1/4 (Performance)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={previewQuality === opt.id}
                    onClick={() => {
                      onPreviewQualityChange?.(opt.id);
                      setShowQualityMenu(false);
                    }}
                    className={`w-full text-left px-2.5 py-1 text-[11px] cursor-pointer ${
                      isLightMode ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2C2C35]'
                    } ${
                      previewQuality === opt.id
                        ? 'text-[#00CAE0] font-semibold'
                        : isLightMode
                        ? 'text-[#334155]'
                        : 'text-[#D4D4D8]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Expanded 11-Format Cinema & Social Aspect Ratio Selector */}
          <div ref={ratioMenuContainerRef} className="relative">
            <button
              type="button"
              data-testid="canvas-aspect-ratio-btn"
              onClick={() => {
                setShowRatioMenu((v) => !v);
                setShowQualityMenu(false);
                setShowZoomMenu(false);
              }}
              aria-haspopup="menu"
              aria-expanded={showRatioMenu}
              aria-label={language === 'en' ? `Aspect ratio (${aspectRatio})` : `Tỉ lệ khung hình (${aspectRatio === 'original' ? 'Gốc' : aspectRatio})`}
              title="Tỉ lệ khung hình (Mặc định: Tỉ lệ gốc độc lập từng video)"
              className={`flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium border rounded cursor-pointer whitespace-nowrap ${
                isLightMode
                  ? 'text-[#334155] hover:text-[#0F172A] bg-[#F8FAFC] border-[#CBD5E1]'
                  : 'text-[#D4D4D8] hover:text-white bg-[#242429] border-[#383840]'
              }`}
            >
              <RectangleHorizontal className="w-3 h-3 text-[#00CAE0]" />
              <span>
                {aspectRatio === 'original'
                  ? language === 'en'
                    ? 'Ratio'
                    : 'Tỉ lệ'
                  : aspectRatio}
              </span>
            </button>
            {showRatioMenu && (
              <div
                role="menu"
                aria-label={language === 'en' ? 'Aspect Ratio Presets' : 'Chọn tỉ lệ khung hình'}
                data-testid="canvas-aspect-ratio-menu"
                className={`absolute bottom-7 right-0 z-40 border rounded-md shadow-2xl py-1 min-w-[240px] max-h-64 overflow-y-auto ${
                  isLightMode
                    ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#1F1F26] border-[#383842] text-[#D4D4D8]'
                }`}
              >
                <div className={`px-2.5 py-1 text-[9px] font-bold uppercase border-b ${
                  isLightMode ? 'text-[#64748B] border-[#E2E8F0]' : 'text-[#9CA3AF] border-[#2C2C35]'
                }`}>
                  Tỉ lệ khung hình (Aspect Ratio)
                </div>
                {ASPECT_RATIO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={aspectRatio === preset.id}
                    data-testid={`ratio-option-${preset.id}`}
                    onClick={() => {
                      onAspectRatioChange(preset.id);
                      setShowRatioMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      isLightMode ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2C2C35]'
                    } ${
                      aspectRatio === preset.id
                        ? 'text-[#00CAE0] font-semibold bg-[#00CAE0]/10'
                        : isLightMode
                        ? 'text-[#334155]'
                        : 'text-[#D4D4D8]'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className={`text-[9px] font-mono px-1 py-0.2 rounded ${
                      isLightMode ? 'bg-[#E2E8F0] text-[#475569]' : 'bg-[#2B2B36] text-[#A1A1AA]'
                    }`}>
                      {preset.badge}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              handleFullscreen();
            }}
            aria-label={
              isPreviewFullscreen
                ? language === 'en'
                  ? 'Exit Fullscreen Preview'
                  : 'Thu nhỏ khỏi toàn màn hình'
                : language === 'en'
                ? 'Toggle Fullscreen Preview (Ctrl+F)'
                : 'Phóng to toàn màn hình (Ctrl+F)'
            }
            title={isPreviewFullscreen ? 'Thu nhỏ (Esc / Ctrl+F)' : 'Phóng to toàn màn hình (Ctrl+F)'}
            className={`p-1 rounded cursor-pointer ${
              isLightMode && !isPreviewFullscreen ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            {isPreviewFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
          </div>
        </div>
      )}
    </section>
  );
};
