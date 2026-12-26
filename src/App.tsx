/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  Film,
  Layers,
  Music,
  Type,
  Sparkles,
  Sliders,
  Filter,
  Folder,
  Search,
  RotateCcw,
  Diamond,
  AlignLeft,
  AlignCenterHorizontal,
  AlignRight,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  FlipHorizontal2,
  FlipVertical2,
  Upload,
  Code2,
  Video,
  Trash2,
  Check,
  Volume2,
  FileText,
  RotateCw,
  Home,
  Keyboard,
  Settings,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Smile,
  ArrowRightLeft,
  Subtitles,
  Scissors,
  Sun,
  Moon,
  Download,
  FolderOpen,
  Undo2,
  Redo2,
  Zap,
  FileCode,
  Info,
  Play,
  Pause,
  Square,
  X,
  Bot,
  Box,
  Loader2,
} from 'lucide-react';
import {
  TimelineClip,
  TimelineMarker,
  TimelineTrackDef,
  DEFAULT_TIMELINE_TRACKS,
  createDefaultClip,
  TimelineDragPayload,
  AntiDetectConfig,
  BlendMode,
  VisualEffectType,
  FilterPresetType,
  MaskType,
  TransitionType,
  SpeedCurvePreset,
  HslChannelColor,
  ClipboardClipAttributes,
  GlobalAdjustmentLayer,
  SubProjectItem,
  naturalSortByName,
  splitClipAtPlayhead,
  trimClipStartToPlayhead,
  trimClipEndToPlayhead,
  freezeFrameAtPlayhead,
  shuffleVideoClipsInRange,
  batchTrimClips,
  packTrackClipsContiguously,
  isAudioTimelineClip,
  isImageMediaClip,
  isTextTimelineTrackIndex,
  allocateNonOverlappingTextTrackIndex,
  allocateNonOverlappingOverlayTrackIndex,
  STACKED_VIDEO_TRACK_CANDIDATES,
  generateCapCutDraftJson,
  buildFfmpegMatrixCommand,
  extractAudioFromVideoClip,
  copyClipAttributes,
  pasteClipAttributes,
  addOrToggleKeyframeAtTime,
  upsertKeyframePropertyAtTime,
  computeSpeedCurveClipDuration,
  KeyframeableClipProperty,
  ClipKeyframe,
  generateAutoBeatsForAudioClip,
  exportTimelineToXml,
  exportTimelineToEdl,
  exportSubtitlesToVtt,
  exportMarkersToYouTubeChapters,
  moveSelectedClipsByDelta,
  closeGapAtTimeOnTrack,
  closeAllGapsOnTrack,
  ResourceItemBounds,
  MarqueeRect2D,
  getResourceItemsInMarqueeRect,
  stepTimelineZoom,
  resolveZoneSelectAll,
  computeActiveTimelineDurationSec,
  formatHumanDuration,
  generateUniqueProjectName,
  resolveMediaClipDuration,
  resolveTransitionTargetClip,
  shouldCoalesceUndoCommit,
  rippleTrimTimelineRange,
  removeTimelineDeadAirAndSilence,
  syncVideoClipsToBeats,
  serializeTdoCutProject,
  parseTdoCutProject,
  AppLanguage,
  StudioThemeMode,
  resolveInitialAppLanguage,
  getStudioTranslations,
  applyDomLanguageTranslation,
  translateViToEnText,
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
  findGraphicBadgeByIconOrText,
  detectAspectRatioFromDimensions,
  resolveDefaultTextFontSizeByAspectRatio,
  deleteMediaCardsAndLinkedClips,
  formatTimecode,
  getProjectFullDirPath,
  setProjectInstallDir,
  resolveDefaultProjectTitle,
  repairOverlappingTrackClips,
  computeClipSoloEffectiveMutedTracks,
  nudgeClipsByFrames,
  compactSequenceRemoveGaps,
  resolveNonDestructiveTrackOverlaps,
  resolveOverlappingSubtitles,
  KeyframeMotionPresetId,
  buildKeyframePresetSequence,
  computeSequenceDiagnostics,
  MotifConfig,
} from './utils/timelineEngine';
import {
  copySelectedClipsToClipboard,
  cutSelectedClips,
  pasteClipsAtPlayhead,
  remapSingleTrackClipboard,
  duplicateClipsWithoutOverlap,
  formatCopiedClipName,
  type ClipboardClipLike,
} from './utils/clipboardClips';
import {
  PreviewMode,
  SourcePreviewMedia,
  enterSourcePreviewSession,
  exitSourcePreviewSession,
  orderItemsBySelectionSequence,
} from './utils/previewScrubEngine';
import {
  extractTimelineAudio16kHzMono,
  transcribeAudioSmart,
  translateSubtitlesBatch,
  pickCloudSttCredentials,
  pickAllCloudSttCredentials,
  WHISPER_243_LANGUAGES,
  TTS_VOICE_PRESETS,
  synthesizeCaptionToAudioClip,
  computeDubbingClipTiming,
  type DubbingSyncMode,
  wrapSubtitleLinesByMaxChars,
  searchAndReplaceSubtitles,
  cleanupSubtitlePunctuation,
  parseSrtOrVttToTextClips,
} from './utils/whisperAutoCaptions';
import {
  VideoPreviewCanvas,
  AspectRatioOption,
  PreviewQualityOption,
} from './components/VideoPreviewCanvas';
import {
  parseCubeLutToAdjustment,
  CINEMATIC_LUT_LOOKS,
  generateWaveformPeaksFromChannelData,
} from './utils/canvasEffects';
import { isTrackedObjectUrl, registerObjectUrl, revokeDetachedBlobUrls } from './utils/objectUrlRegistry';
import { warmUpBackgroundSegmenter } from './utils/backgroundCutout';
import { MultiTrackTimeline } from './components/MultiTrackTimeline';
import type { MobileDrawerType } from './components/MobileWorkstation';
import { NyPreviewThumb } from './components/NyPreviewThumb';
import { AnimationPicker } from './components/AnimationPicker';
import { EffectIntensitySlider } from './components/EffectIntensitySlider';
import { Vfx3dLibraryPanel, Vfx3dInspectorSection } from './components/Vfx3dLibraryPanel';
import {
  VFX3D_CATEGORY_TABS,
  VFX3D_CATALOG_ITEMS,
  createDefaultVfx3dConfig,
  getDefaultVfx3dTimelineScale,
  type Vfx3dCatalogItem,
} from './utils/vfx3dCatalog';
import {
  VISUAL_EFFECT_CATALOG,
  TRANSITION_CATALOG,
  FILTER_CATALOG,
  getVisualEffectPreview,
  getTransitionPreview,
  getFilterPreview,
} from './utils/visualCatalog';
import {
  HomeLauncherView,
  ShortcutsWindowModal,
  SystemSettingsModal,
  HomeQuickToolId,
  HomeTemplatePreset,
} from './components/HomeLauncherAndModals';
import {
  SFX_LIBRARY,
  SfxPresetId,
  AUDIO_EQ_PRESETS,
  SOUND_CUE_DEFAULTS,
  alignSfxStartToImpactTime,
  webAudioEngine,
} from './utils/webAudioSynthesizer';
import {
  saveProject,
  getAllProjects,
  deleteProjectPermanently,
  deleteProjectsBulkPermanently,
  setProjectTrashStatus,
  duplicateProject as duplicateDbProject,
  ensureInitialProjects,
  restoreProjectMediaBlobs,
  restoreMediaBlobUrlByKeys,
  persistSingleMediaBlob,
  isUsableMediaUrl,
  inspectMissingProjectMedia,
  relinkProjectMediaFiles,
  type MissingProjectMediaInfo,
  type RelinkMediaOptions,
  getLocalCacheStats,
  getBrowserStorageEstimate,
  getPostgresDbStatus,
  getLastCloudProjectsSyncOk,
  resetPostgresAvailability,
  syncLocalProjectsToPostgres,
  isDesktopManualCloudOnlyMode,
  registerWorkspaceUserProfile,
  saveLocalWorkspaceProfile,
  setProjectDbAuthUser,
  getProjectDbAuthUserId,
  resetWorkspaceIdentityOnSignOut,
  purgeSignedInUserLocalCache,
  GUEST_MAX_LOCAL_PROJECTS,
  saveStudioSetting,
  loadStudioSetting,
  fetchMyAdminAccess,
  type AdminAccessInfo,
  type PendingAdminActionItem,
  StoredProject,
} from './utils/projectDatabase';
import {
  authClient,
  buildDesktopDeepLinkUrl,
  clearStoredAuthBearerToken,
  isDesktopAuthFlowRequested,
  markDesktopAuthFlowPending,
  parseTdocutDeepLinkTokenFromLocation,
  setStoredAuthBearerToken,
  type StudioAuthUser,
} from './lib/authClient';
import {
  isDesktopAppShell,
  sendDesktopHostCommand,
  setDesktopRuntimeCapabilities,
} from './lib/apiBase';
import {
  checkForDesktopUpdates,
  getDesktopUpdateStatus,
  installDownloadedDesktopUpdate,
  startDesktopUpdateDownload,
  type DesktopUpdateDownloadState,
} from './utils/localDesktopEngine';
import {
  isAllowedDesktopUpdateUrl,
  type DesktopUpdateCheckResult,
} from './utils/desktopReleaseManifest';
import { DesktopFramelessTitleBar } from './components/DesktopFramelessTitleBar';
import { LegalPagesView, type LegalPageType } from './components/LegalPagesView';
import {
  AuthScreenModal,
  isAdminAccountEmail,
  parseAuthRouteFromLocation,
  StudioAuthNavbarControl,
  syncAuthUrlPath,
  type AuthViewMode,
} from './components/AuthViews';
import type { AiCaptionRequestOptions } from './utils/aiAgentEngine';
import {
  detectBeatsViaLocalPython,
  detectScenesViaLocalPython,
  detectSilenceViaLocalPython,
} from './utils/localDesktopEngine';
import {
  probeBrowserVideoFile,
  resolvePlayableVideoImport,
  toSafeMediaUrl,
  toSafePlaybackUrl,
  transcodeVideoCompatOnLocalEngine,
  type ProbedBrowserVideoMeta,
} from './utils/videoCompat';

const MobileWorkstation = lazy(() =>
  import('./components/MobileWorkstation').then((m) => ({ default: m.MobileWorkstation }))
);
const ExportVideoModal = lazy(() =>
  import('./components/ExportVideoModal').then((m) => ({ default: m.ExportVideoModal }))
);
const MatrixBatchGeneratorModal = lazy(() =>
  import('./components/ExportVideoModal').then((m) => ({ default: m.MatrixBatchGeneratorModal }))
);
const AiSceneCutModal = lazy(() =>
  import('./components/ExportVideoModal').then((m) => ({ default: m.AiSceneCutModal }))
);
const PythonCodeExplorer = lazy(() =>
  import('./components/PythonCodeExplorer').then((m) => ({ default: m.PythonCodeExplorer }))
);
const AiDirectorPanel = lazy(() =>
  import('./components/AiDirectorPanel').then((m) => ({ default: m.AiDirectorPanel }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { synthesizeStockArtworkDataUrl } from './utils/templateArtwork';
import {
  COVER_FONTS,
  renderEditorialCoverDataUrl,
  renderTemplateStoryboardSlideDataUrl,
} from './utils/editorialDesigns';
import {
  buildProceduralAudioCueUrl,
  hydrateSfxLibraryWithProceduralCues,
} from './utils/soundCueEngine';
import {
  STUDIO_FONT_CATALOG,
  TEXT_COLOR_SWATCHES,
  TEXT_QUICK_STYLE_PRESETS,
  TEXT_BUBBLE_PRESETS,
  TEXT_TYPOGRAPHY_STYLES,
  ensureStudioFontsLoaded,
} from './utils/textStylePresets';
import {
  serializeSubtitlesToSrt,
  serializeBilingualAss,
} from './utils/subtitleExporter';
import {
  generateKenBurnsKeyframes,
  generateHandheldShakeKeyframes,
  type KeyframePoint,
} from './utils/keyframePresets';
import {
  FILM_LUT_PRESETS,
  buildNamedCubeLut,
  type FilmLutPresetId,
} from './utils/lutPresets';

const KNOWN_LOCAL_SFX_ASSETS = new Set(
  SFX_LIBRARY.map((s) => s.assetUrl).filter(
    (u): u is string => typeof u === 'string' && u.startsWith('/assets/sfx/')
  )
);
const HYDRATED_SFX_LIBRARY = hydrateSfxLibraryWithProceduralCues(
  SFX_LIBRARY,
  KNOWN_LOCAL_SFX_ASSETS
);

const INITIAL_CLIPS: TimelineClip[] = [];

interface MediaCardItem {
  id: string;
  name: string;
  duration: number;
  timeLabel: string;
  type: 'video' | 'audio' | 'folder';
  added: boolean;
  gradient: string;
  mediaUrl?: string;
  mediaStorageKey?: string;
  thumbnailUrl?: string;
  mediaKind?: 'video' | 'image' | 'audio';
  motifConfig?: MotifConfig;
  mediaWidth?: number;
  mediaHeight?: number;
  nativeAspectRatio?: AspectRatioOption;
  fileSizeBytes?: number;
  waveformPeaks?: number[];
  isTranscoding?: boolean;
}

const INITIAL_MEDIA_CARDS: MediaCardItem[] = [];

const STORAGE_KEY_PROJECT = 'tdo_cut_project_clean_v5';

interface NumericBoxWithSteppersProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  prefix?: string;
  widthClass?: string;
  ariaLabel?: string;
  onChange: (nextVal: number) => void;
}

function NumericBoxWithSteppers({
  value,
  min = -9999,
  max = 9999,
  step = 1,
  unit = '',
  prefix,
  widthClass = 'w-16',
  ariaLabel,
  onChange,
}: NumericBoxWithSteppersProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [textBuffer, setTextBuffer] = useState<string>(() =>
    step < 1 ? String(Number(value.toFixed(2))) : String(Math.round(value))
  );

  useEffect(() => {
    if (!isFocused) {
      setTextBuffer(step < 1 ? String(Number(value.toFixed(2))) : String(Math.round(value)));
    }
  }, [value, step, isFocused]);

  const clampVal = (v: number) => {
    const clamped = Math.max(min, Math.min(max, v));
    return step < 1 ? Number(clamped.toFixed(2)) : Math.round(clamped);
  };

  const commitBuffer = () => {
    const trimmed = textBuffer.trim().replace(/%/g, '');
    const parsed = parseFloat(trimmed);
    const safeVal = Number.isNaN(parsed) ? value : parsed;
    const clamped = clampVal(safeVal);
    setTextBuffer(step < 1 ? String(Number(clamped.toFixed(2))) : String(Math.round(clamped)));
    onChange(clamped);
  };

  return (
    <div
      className={`tdo-numeric-stepper flex items-center justify-between bg-[#222228] border border-[#32323C] focus-within:border-[#00CAE0] rounded px-1 py-0.5 ${widthClass} shrink-0`}
    >
      {prefix && <span className="text-[10px] text-[#71717A] mr-0.5 select-none">{prefix}</span>}
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={textBuffer}
        onFocus={(e) => {
          setIsFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          // Allow free text editing without premature clamping while typing
          setTextBuffer(e.target.value);
        }}
        onBlur={() => {
          setIsFocused(false);
          commitBuffer();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitBuffer();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setTextBuffer(step < 1 ? String(Number(value.toFixed(2))) : String(Math.round(value)));
            setIsFocused(false);
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const next = clampVal(value + step);
            setTextBuffer(step < 1 ? String(Number(next.toFixed(2))) : String(Math.round(next)));
            onChange(next);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const next = clampVal(value - step);
            setTextBuffer(step < 1 ? String(Number(next.toFixed(2))) : String(Math.round(next)));
            onChange(next);
          }
        }}
        className="w-full min-w-0 bg-transparent text-right font-mono text-[11px] text-white focus:outline-none"
      />
      {unit && (
        <span className="text-[9.5px] font-mono text-[#9CA3AF] ml-0.5 select-none">{unit}</span>
      )}
      <div className="flex flex-col ml-1 border-l border-[#343440] pl-1 leading-none shrink-0">
        <button
          type="button"
          title="Tăng thông số"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const next = clampVal(value + step);
            setTextBuffer(step < 1 ? String(Number(next.toFixed(2))) : String(Math.round(next)));
            onChange(next);
          }}
          className="text-[8px] text-[#9CA3AF] hover:text-[#00CAE0] leading-[8px] cursor-pointer select-none"
        >
          ▴
        </button>
        <button
          type="button"
          title="Giảm thông số"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const next = clampVal(value - step);
            setTextBuffer(step < 1 ? String(Number(next.toFixed(2))) : String(Math.round(next)));
            onChange(next);
          }}
          className="text-[8px] text-[#9CA3AF] hover:text-[#00CAE0] leading-[8px] cursor-pointer select-none"
        >
          ▾
        </button>
      </div>
    </div>
  );
}

type CropRatioPreset = 'free' | '1:1' | '3:4' | '4:3' | '16:9' | '9:16';

interface CapCutCropModalProps {
  clip: TimelineClip | null;
  themeMode?: StudioThemeMode;
  onClose: () => void;
  onConfirm: (cropData: {
    cropLeft: number;
    cropTop: number;
    cropRight: number;
    cropBottom: number;
    cropRotateDeg: number;
    cropAspectPreset: CropRatioPreset;
  }) => void;
}

function CapCutCropModal({ clip, themeMode = 'dark', onClose, onConfirm }: CapCutCropModalProps) {
  const isLight = themeMode === 'light';
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cropVideoRef = useRef<HTMLVideoElement | null>(null);
  const [cropLeft, setCropLeft] = useState<number>(clip?.cropLeft ?? 0);
  const [cropTop, setCropTop] = useState<number>(clip?.cropTop ?? 0);
  const [cropRight, setCropRight] = useState<number>(clip?.cropRight ?? 0);
  const [cropBottom, setCropBottom] = useState<number>(clip?.cropBottom ?? 0);
  const [cropRotateDeg, setCropRotateDeg] = useState<number>(clip?.cropRotateDeg ?? 0);
  const [cropAspectPreset, setCropAspectPreset] = useState<CropRatioPreset>(
    clip?.cropAspectPreset ?? 'free'
  );
  const [ratioMenuOpen, setRatioMenuOpen] = useState<boolean>(false);
  const [cropPlayheadSec, setCropPlayheadSec] = useState<number>(0);
  const [isCropPlaying, setIsCropPlaying] = useState<boolean>(false);
  const [nativeVideoDims, setNativeVideoDims] = useState<{ width: number; height: number }>(() => {
    if (clip?.mediaWidth && clip?.mediaHeight && clip.mediaWidth > 0 && clip.mediaHeight > 0) {
      return { width: clip.mediaWidth, height: clip.mediaHeight };
    }
    if (clip?.nativeAspectRatio === '9:16') return { width: 1080, height: 1920 };
    if (clip?.nativeAspectRatio === '1:1') return { width: 1080, height: 1080 };
    if (clip?.nativeAspectRatio === '4:3') return { width: 1440, height: 1080 };
    return { width: 1920, height: 1080 };
  });

  const [dragHandle, setDragHandle] = useState<{
    mode: 'move' | 'tl' | 'tr' | 'bl' | 'br' | 't' | 'b' | 'l' | 'r';
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    origRight: number;
    origBottom: number;
  } | null>(null);

  useEffect(() => {
    if (!clip) return;
    setCropLeft(clip.cropLeft ?? 0);
    setCropTop(clip.cropTop ?? 0);
    setCropRight(clip.cropRight ?? 0);
    setCropBottom(clip.cropBottom ?? 0);
    setCropRotateDeg(clip.cropRotateDeg ?? 0);
    setCropAspectPreset(clip.cropAspectPreset ?? 'free');
    setCropPlayheadSec(0);
    setIsCropPlaying(false);
    if (clip.mediaWidth && clip.mediaHeight && clip.mediaWidth > 0 && clip.mediaHeight > 0) {
      setNativeVideoDims({ width: clip.mediaWidth, height: clip.mediaHeight });
    } else if (clip.nativeAspectRatio === '9:16') {
      setNativeVideoDims({ width: 1080, height: 1920 });
    } else if (clip.nativeAspectRatio === '1:1') {
      setNativeVideoDims({ width: 1080, height: 1080 });
    } else if (clip.nativeAspectRatio === '4:3') {
      setNativeVideoDims({ width: 1440, height: 1080 });
    } else {
      setNativeVideoDims({ width: 1920, height: 1080 });
    }
  }, [clip]);

  useEffect(() => {
    if (!clip) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [clip, onClose]);

  useEffect(() => {
    if (!dragHandle) return;
    const resolveClientPoint = (ev: MouseEvent | TouchEvent): { x: number; y: number } | null => {
      if ('touches' in ev) {
        const touch = ev.touches[0] || ev.changedTouches[0];
        return touch ? { x: touch.clientX, y: touch.clientY } : null;
      }
      return { x: ev.clientX, y: ev.clientY };
    };
    const onMouseMove = (e: MouseEvent | TouchEvent) => {
      const stage = stageRef.current;
      if (!stage) return;
      const pt = resolveClientPoint(e);
      if (!pt) return;
      if ('touches' in e && e.cancelable) {
        e.preventDefault();
      }
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = ((pt.x - dragHandle.startX) / rect.width) * 100;
      const dyPct = ((pt.y - dragHandle.startY) / rect.height) * 100;

      let nextL = dragHandle.origLeft;
      let nextT = dragHandle.origTop;
      let nextR = dragHandle.origRight;
      let nextB = dragHandle.origBottom;

      if (dragHandle.mode === 'move') {
        const effDx = clip?.flipH ? -dxPct : dxPct;
        const effDy = clip?.flipV ? -dyPct : dyPct;
        const wPct = 100 - dragHandle.origLeft - dragHandle.origRight;
        const hPct = 100 - dragHandle.origTop - dragHandle.origBottom;
        nextL = Math.max(0, Math.min(100 - wPct, dragHandle.origLeft + effDx));
        nextR = Math.max(0, Math.min(100 - wPct, 100 - wPct - nextL));
        nextT = Math.max(0, Math.min(100 - hPct, dragHandle.origTop + effDy));
        nextB = Math.max(0, Math.min(100 - hPct, 100 - hPct - nextT));
      } else {
        const effDx = clip?.flipH ? -dxPct : dxPct;
        const effDy = clip?.flipV ? -dyPct : dyPct;
        const rawMode = dragHandle.mode;
        const hasVisL = rawMode.includes('l');
        const hasVisR = rawMode.includes('r');
        const hasVisT = rawMode.includes('t');
        const hasVisB = rawMode.includes('b');
        const editL = clip?.flipH ? hasVisR : hasVisL;
        const editR = clip?.flipH ? hasVisL : hasVisR;
        const editT = clip?.flipV ? hasVisB : hasVisT;
        const editB = clip?.flipV ? hasVisT : hasVisB;
        if (editL) {
          nextL = Math.max(0, Math.min(85 - nextR, dragHandle.origLeft + effDx));
        }
        if (editR) {
          nextR = Math.max(0, Math.min(85 - nextL, dragHandle.origRight - effDx));
        }
        if (editT) {
          nextT = Math.max(0, Math.min(85 - nextB, dragHandle.origTop + effDy));
        }
        if (editB) {
          nextB = Math.max(0, Math.min(85 - nextT, dragHandle.origBottom - effDy));
        }
      }

      setCropLeft(Number(nextL.toFixed(1)));
      setCropTop(Number(nextT.toFixed(1)));
      setCropRight(Number(nextR.toFixed(1)));
      setCropBottom(Number(nextB.toFixed(1)));
    };

    const onMouseUp = () => {
      setDragHandle(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onMouseMove, { passive: false });
    window.addEventListener('touchend', onMouseUp);
    window.addEventListener('touchcancel', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onMouseMove);
      window.removeEventListener('touchend', onMouseUp);
      window.removeEventListener('touchcancel', onMouseUp);
    };
  }, [dragHandle]);

  // Fallback timer for crop preview scrubbing when clip has no HTMLVideoElement mediaUrl
  useEffect(() => {
    if (!isCropPlaying || !clip) return;
    const vid = cropVideoRef.current;
    if (vid && clip.mediaUrl && !clip.mediaUrl.startsWith('data:image')) {
      vid.play().catch(() => {});
      return () => {
        vid.pause();
      };
    }
    const clipMaxDur = Math.max(0.5, clip.duration || 5);
    const timer = window.setInterval(() => {
      setCropPlayheadSec((prev) => {
        const next = prev + 0.05;
        return next >= clipMaxDur ? 0 : Number(next.toFixed(2));
      });
    }, 50);
    return () => window.clearInterval(timer);
  }, [isCropPlaying, clip]);

  if (!clip) return null;

  const clipTotalDuration = Math.max(0.5, Number((clip.duration || 5).toFixed(2)));
  const stageAspect = Math.max(
    0.25,
    Math.min(4.0, (nativeVideoDims.width || 1920) / Math.max(1, nativeVideoDims.height || 1080))
  );

  // Compute exact stage width & height that fit cleanly on both desktop and mobile while preserving native aspect ratio
  const maxStageW = typeof window !== 'undefined' ? Math.max(240, Math.min(640, window.innerWidth - 36)) : 640;
  const maxStageH = typeof window !== 'undefined' ? Math.max(180, Math.min(360, Math.round(window.innerHeight * 0.42))) : 360;
  let stageWidthPx = maxStageW;
  let stageHeightPx = Math.round(maxStageW / stageAspect);
  if (stageHeightPx > maxStageH) {
    stageHeightPx = maxStageH;
    stageWidthPx = Math.round(maxStageH * stageAspect);
  }

  const seekCropVideoTo = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(clipTotalDuration, targetSec));
    setCropPlayheadSec(Number(clamped.toFixed(3)));
    const vid = cropVideoRef.current;
    if (vid && clip.mediaUrl && !clip.mediaUrl.startsWith('data:image')) {
      try {
        const sourceOffset = (clip.sourceIn || 0) + clamped * (clip.speed || 1);
        vid.currentTime = Math.max(0, sourceOffset);
      } catch {
        // Ignore seek errors before metadata is ready
      }
    }
  };

  const applyAspectPreset = (preset: CropRatioPreset) => {
    setCropAspectPreset(preset);
    setRatioMenuOpen(false);
    if (preset === 'free') {
      return;
    }
    const targetAspect =
      preset === '1:1'
        ? 1
        : preset === '3:4'
        ? 3 / 4
        : preset === '4:3'
        ? 4 / 3
        : preset === '16:9'
        ? 16 / 9
        : 9 / 16;

    if (targetAspect >= stageAspect) {
      const hFrac = stageAspect / targetAspect;
      const padTB = Number((((1 - hFrac) / 2) * 100).toFixed(1));
      setCropLeft(0);
      setCropRight(0);
      setCropTop(padTB);
      setCropBottom(padTB);
    } else {
      const wFrac = targetAspect / stageAspect;
      const padLR = Number((((1 - wFrac) / 2) * 100).toFixed(1));
      setCropTop(0);
      setCropBottom(0);
      setCropLeft(padLR);
      setCropRight(padLR);
    }
  };

  const ratioLabels: Record<CropRatioPreset, string> = {
    free: 'Tự do',
    '1:1': '1:1',
    '3:4': '3:4',
    '4:3': '4:3',
    '16:9': '16:9',
    '9:16': '9:16',
  };

  const startDrag = (
    e: React.MouseEvent | React.TouchEvent,
    mode: 'move' | 'tl' | 'tr' | 'bl' | 'br' | 't' | 'b' | 'l' | 'r'
  ) => {
    e.stopPropagation();
    const pt =
      'touches' in e
        ? e.touches[0] || e.changedTouches[0]
        : { clientX: e.clientX, clientY: e.clientY };
    if (!pt) return;
    setDragHandle({
      mode,
      startX: pt.clientX,
      startY: pt.clientY,
      origLeft: cropLeft,
      origTop: cropTop,
      origRight: cropRight,
      origBottom: cropBottom,
    });
  };

  const isVideoMedia = Boolean(clip.mediaUrl && !clip.mediaUrl.startsWith('data:image'));
  const fallbackPosterUrl =
    clip.thumbnailUrl ||
    clip.thumbnailDataUrl ||
    (clip.mediaUrl?.startsWith('data:image') ? clip.mediaUrl : undefined);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cửa sổ Cắt xén Video"
      className={`fixed inset-0 z-[110] flex items-center justify-center backdrop-blur-xs select-none ${
        isLight ? 'bg-slate-900/45' : 'bg-black/75'
      }`}
    >
      <div
        className={`w-[820px] max-w-[95vw] max-h-[92vh] border rounded-lg shadow-2xl flex flex-col overflow-hidden ${
          isLight
            ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
            : 'bg-[#16161B] border-[#2C2C35] text-[#E4E4E7]'
        }`}
      >
        {/* Top Modal Header */}
        <div
          className={`flex items-center justify-between px-4 h-10 border-b ${
            isLight
              ? 'bg-[#F8FAFC] border-[#E2E8F0]'
              : 'bg-[#1B1B22] border-[#2A2A34]'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold ${isLight ? 'text-[#0F172A]' : 'text-[#E4E4E7]'}`}>
              Cắt xén
            </span>
            <span className={`text-[10.5px] font-mono ${isLight ? 'text-[#64748B]' : 'text-[#71717A]'}`}>
              ({nativeVideoDims.width}×{nativeVideoDims.height})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`text-base leading-none cursor-pointer px-1 ${
              isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            ×
          </button>
        </div>

        {/* Center Interactive Crop Stage matching the Original Video's Exact Aspect Ratio */}
        <div
          className={`p-3 sm:p-6 flex flex-col items-center justify-center relative ${
            isLight ? 'bg-[#E2E8F0]' : 'bg-[#0C0D10]'
          }`}
        >
          <div
            ref={stageRef}
            data-keep-dark="true"
            data-testid="crop-stage-container"
            data-native-width={nativeVideoDims.width}
            data-native-height={nativeVideoDims.height}
            style={{
              width: `${stageWidthPx}px`,
              height: `${stageHeightPx}px`,
            }}
            className="relative rounded border border-[#272730] bg-[#090B10] select-none shadow-inner touch-none"
          >
            {/* Original Video / Frame inside stage */}
            <div className="absolute inset-0 overflow-hidden rounded pointer-events-none flex items-center justify-center bg-black">
              {isVideoMedia ? (
                <video
                  ref={cropVideoRef}
                  data-testid="crop-modal-video"
                  src={toSafePlaybackUrl(clip.mediaUrl) || undefined}
                  poster={toSafeMediaUrl(fallbackPosterUrl) || undefined}
                  playsInline
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setNativeVideoDims({ width: v.videoWidth, height: v.videoHeight });
                    }
                    try {
                      v.currentTime = Math.max(0.05, clip.sourceIn || 0);
                    } catch {
                      // Ignore initial seek error
                    }
                  }}
                  onTimeUpdate={(e) => {
                    if (!isCropPlaying) return;
                    const v = e.currentTarget;
                    const rel = Math.max(
                      0,
                      (v.currentTime - (clip.sourceIn || 0)) / Math.max(0.25, clip.speed || 1)
                    );
                    if (rel >= clipTotalDuration) {
                      v.currentTime = clip.sourceIn || 0;
                      setCropPlayheadSec(0);
                    } else {
                      setCropPlayheadSec(Number(rel.toFixed(3)));
                    }
                  }}
                  onEnded={() => setIsCropPlaying(false)}
                  style={{
                    transform: `rotate(${cropRotateDeg}deg) scale(${clip.flipH ? -1 : 1}, ${
                      clip.flipV ? -1 : 1
                    })`,
                  }}
                  className="w-full h-full object-contain transition-transform duration-75"
                />
              ) : fallbackPosterUrl ? (
                <img
                  src={toSafeMediaUrl(fallbackPosterUrl) || undefined}
                  alt={clip.name}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                      setNativeVideoDims({
                        width: img.naturalWidth,
                        height: img.naturalHeight,
                      });
                    }
                  }}
                  style={{
                    transform: `rotate(${cropRotateDeg}deg) scale(${clip.flipH ? -1 : 1}, ${
                      clip.flipV ? -1 : 1
                    })`,
                  }}
                  className="w-full h-full object-contain transition-transform duration-75"
                />
              ) : (
                <div
                  style={{
                    transform: `rotate(${cropRotateDeg}deg)`,
                  }}
                  className="w-full h-full bg-[#0E131D] flex flex-col items-center justify-center transition-transform duration-75"
                >
                  <span className="text-xs font-medium text-[#A1A1AA]">{clip.name}</span>
                </div>
              )}
            </div>

            {/* Darkened Exterior Mask outside Crop Box (flip-aware parity with VideoPreviewCanvas) */}
            {(() => {
              const dispLeft = clip.flipH ? cropRight : cropLeft;
              const dispRight = clip.flipH ? cropLeft : cropRight;
              const dispTop = clip.flipV ? cropBottom : cropTop;
              const dispBottom = clip.flipV ? cropTop : cropBottom;
              return (
                <>
                  <div
                    style={{ height: `${dispTop}%` }}
                    className="absolute top-0 left-0 right-0 bg-black/65 pointer-events-none"
                  />
                  <div
                    style={{ height: `${dispBottom}%` }}
                    className="absolute bottom-0 left-0 right-0 bg-black/65 pointer-events-none"
                  />
                  <div
                    style={{
                      top: `${dispTop}%`,
                      bottom: `${dispBottom}%`,
                      width: `${dispLeft}%`,
                    }}
                    className="absolute left-0 bg-black/65 pointer-events-none"
                  />
                  <div
                    style={{
                      top: `${dispTop}%`,
                      bottom: `${dispBottom}%`,
                      width: `${dispRight}%`,
                    }}
                    className="absolute right-0 bg-black/65 pointer-events-none"
                  />

                  {/* Active Draggable Crop Box with 3x3 Grid, 4 Corner Circles, and 4 Edge Pills */}
                  <div
                    onMouseDown={(e) => startDrag(e, 'move')}
                    onTouchStart={(e) => startDrag(e, 'move')}
                    style={{
                      left: `${dispLeft}%`,
                      top: `${dispTop}%`,
                      right: `${dispRight}%`,
                      bottom: `${dispBottom}%`,
                    }}
                    className="absolute border-2 border-white cursor-move touch-none"
                  >
              {/* 3x3 Dashed Rule-of-Thirds Grid */}
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                <div className="border-r border-b border-dashed border-white/60" />
                <div className="border-r border-b border-dashed border-white/60" />
                <div className="border-b border-dashed border-white/60" />
                <div className="border-r border-b border-dashed border-white/60" />
                <div className="border-r border-b border-dashed border-white/60" />
                <div className="border-b border-dashed border-white/60" />
                <div className="border-r border-dashed border-white/60" />
                <div className="border-r border-dashed border-white/60" />
                <div />
              </div>

              {/* 4 White Circular Corner Handles */}
              <div
                onMouseDown={(e) => startDrag(e, 'tl')}
                onTouchStart={(e) => startDrag(e, 'tl')}
                className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white shadow-md cursor-nwse-resize touch-none"
              />
              <div
                onMouseDown={(e) => startDrag(e, 'tr')}
                onTouchStart={(e) => startDrag(e, 'tr')}
                className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white shadow-md cursor-nesw-resize touch-none"
              />
              <div
                onMouseDown={(e) => startDrag(e, 'bl')}
                onTouchStart={(e) => startDrag(e, 'bl')}
                className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white shadow-md cursor-nesw-resize touch-none"
              />
              <div
                onMouseDown={(e) => startDrag(e, 'br')}
                onTouchStart={(e) => startDrag(e, 'br')}
                className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white shadow-md cursor-nwse-resize touch-none"
              />

              {/* 4 White Pill Edge Handles */}
              <div
                onMouseDown={(e) => startDrag(e, 't')}
                onTouchStart={(e) => startDrag(e, 't')}
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-8 h-3 rounded-full bg-white shadow-md cursor-ns-resize touch-none"
              />
              <div
                onMouseDown={(e) => startDrag(e, 'b')}
                onTouchStart={(e) => startDrag(e, 'b')}
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-8 h-3 rounded-full bg-white shadow-md cursor-ns-resize touch-none"
              />
              <div
                onMouseDown={(e) => startDrag(e, 'l')}
                onTouchStart={(e) => startDrag(e, 'l')}
                className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-8 rounded-full bg-white shadow-md cursor-ew-resize touch-none"
              />
                <div
                  onMouseDown={(e) => startDrag(e, 'r')}
                  onTouchStart={(e) => startDrag(e, 'r')}
                  className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-8 rounded-full bg-white shadow-md cursor-ew-resize touch-none"
                />
              </div>
                </>
              );
            })()}
          </div>

          {/* Interactive Playback & Scrubber Bar below Stage */}
          <div
            className={`mt-4 px-4 py-2 rounded-md border flex items-center gap-3 text-[11px] font-mono w-[560px] max-w-full ${
              isLight
                ? 'bg-white border-[#CBD5E1] shadow-xs'
                : 'bg-[#14151A] border-[#24252E]'
            }`}
          >
            <button
              type="button"
              data-testid="crop-modal-play-toggle"
              title={isCropPlaying ? 'Tạm dừng' : 'Phát thử video'}
              onClick={() => setIsCropPlaying((p) => !p)}
              className={`w-6 h-6 rounded hover:bg-[#00CAE0] hover:text-black flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#232530] text-white'
              }`}
            >
              {isCropPlaying ? '⏸' : '▶'}
            </button>
            <span data-testid="crop-modal-current-timecode" className="text-[#00CAE0] shrink-0">
              {formatTimecode(cropPlayheadSec, 30)}
            </span>
            <span className={`shrink-0 ${isLight ? 'text-[#94A3B8]' : 'text-[#52525B]'}`}>/</span>
            <span
              data-testid="crop-modal-total-timecode"
              className={`shrink-0 ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}
            >
              {formatTimecode(clipTotalDuration, 30)}
            </span>
            <input
              type="range"
              data-testid="crop-modal-scrubber"
              aria-label="Thanh kéo thời gian xem video cắt xén"
              min={0}
              max={clipTotalDuration}
              step={0.01}
              value={Math.min(clipTotalDuration, cropPlayheadSec)}
              onChange={(e) => {
                if (isCropPlaying) setIsCropPlaying(false);
                seekCropVideoTo(Number(e.target.value));
              }}
              className={`flex-1 h-1.5 accent-[#00CAE0] rounded-lg cursor-pointer ${
                isLight ? 'bg-[#CBD5E1]' : 'bg-[#272730]'
              }`}
            />
          </div>
        </div>

        {/* Bottom Controls Bar (Xoay slider + stepper | Cắt xén Ratio Dropdown | Đặt lại | Xác nhận) */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 min-h-12 border-t text-xs ${
            isLight
              ? 'bg-[#F8FAFC] border-[#E2E8F0]'
              : 'bg-[#1B1B22] border-[#2A2A34]'
          }`}
        >
          {/* Left: Xoay Slider + Degree Stepper Input */}
          <div className="flex items-center gap-2.5">
            <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>Xoay</span>
            <input
              type="range"
              aria-label="Xoay khung cắt xén"
              min={-180}
              max={180}
              value={cropRotateDeg}
              onChange={(e) => setCropRotateDeg(Number(e.target.value))}
              className="w-32 accent-[#00CAE0] h-1 cursor-pointer"
            />
            <NumericBoxWithSteppers
              value={cropRotateDeg}
              min={-180}
              max={180}
              step={1}
              unit="°"
              widthClass="w-16"
              ariaLabel="Số độ xoay cắt xén"
              onChange={setCropRotateDeg}
            />
          </div>

          {/* Center: Aspect Ratio Selector (Tự do, 1:1, 3:4, 4:3, 16:9, 9:16) */}
          <div className="relative flex items-center gap-2">
            <span className={isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}>Cắt xén</span>
            <button
              type="button"
              onClick={() => setRatioMenuOpen((o) => !o)}
              className={`flex items-center justify-between gap-2 px-3 py-1 border rounded text-xs min-w-24 cursor-pointer ${
                isLight
                  ? 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#262630] hover:bg-[#30303C] border-[#383846] text-white'
              }`}
            >
              <span>{ratioLabels[cropAspectPreset]}</span>
              <span className="text-[10px] text-[#9CA3AF]">▴</span>
            </button>

            {ratioMenuOpen && (
              <div
                className={`absolute bottom-9 right-0 w-28 border rounded-md shadow-xl py-1 z-30 ${
                  isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#22222A] border-[#383846]'
                }`}
              >
                {(['free', '1:1', '3:4', '4:3', '16:9', '9:16'] as CropRatioPreset[]).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyAspectPreset(preset)}
                      className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between cursor-pointer ${
                        isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2E2E3A]'
                      } ${
                        cropAspectPreset === preset
                          ? 'text-[#00CAE0] font-semibold'
                          : isLight
                          ? 'text-[#0F172A]'
                          : 'text-[#E4E4E7]'
                      }`}
                    >
                      <span>{ratioLabels[preset]}</span>
                      {cropAspectPreset === preset && <span>✓</span>}
                    </button>
                  )
                )}
              </div>
            )}
          </div>

          {/* Right: Đặt lại (Reset) & Xác nhận (Confirm) */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCropLeft(0);
                setCropTop(0);
                setCropRight(0);
                setCropBottom(0);
                setCropRotateDeg(0);
                setCropAspectPreset('free');
              }}
              className={`px-3.5 py-1 rounded font-medium cursor-pointer border ${
                isLight
                  ? 'bg-white hover:bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]'
                  : 'bg-[#2A2A34] hover:bg-[#343440] text-[#D4D4D8] border-transparent'
              }`}
            >
              Đặt lại
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  cropLeft,
                  cropTop,
                  cropRight,
                  cropBottom,
                  cropRotateDeg,
                  cropAspectPreset,
                })
              }
              className="px-4 py-1 bg-[#00CAE0] hover:bg-[#00D8EE] text-[#090D12] font-bold rounded cursor-pointer"
            >
              Xác nhận
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioFolderInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const [localSfxPack, setLocalSfxPack] = useState<
    Array<{ id: string; label: string; category: string; durationSec: number; url: string }>
  >([]);
  const overlayInputRef = useRef<HTMLInputElement | null>(null);
  const tdoCutProjectInputRef = useRef<HTMLInputElement | null>(null);
  const lutInputRef = useRef<HTMLInputElement | null>(null);

  // Studio Theme Mode ('dark' | 'light') & Bilingual Language ('vi' | 'en')
  const [themeMode, setThemeMode] = useState<StudioThemeMode>(() => {
    try {
      const saved = localStorage.getItem('tdo_cut_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage error
    }
    return 'dark';
  });

  const [language, setLanguage] = useState<AppLanguage>(() => resolveInitialAppLanguage());
  const [isDesktopApp, setIsDesktopApp] = useState<boolean>(() => isDesktopAppShell());
  const [desktopDeepLinkHandoffUrl, setDesktopDeepLinkHandoffUrl] = useState<string | null>(null);
  const [legalPage, setLegalPage] = useState<LegalPageType | null>(() => {
    if (typeof window === 'undefined') return null;
    const path = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
    if (path === '/terms') return 'terms';
    if (path === '/privacy') return 'privacy';
    if (path === '/licenses') return 'licenses';
    return null;
  });

  const uiText = useMemo(() => getStudioTranslations(language), [language]);
  const [captionFindText, setCaptionFindText] = useState<string>('');
  const [captionReplaceText, setCaptionReplaceText] = useState<string>('');
  const [speakingNoteClipId, setSpeakingNoteClipId] = useState<string | null>(null);
  const [loadingNoteClipId, setLoadingNoteClipId] = useState<string | null>(null);
  const [insertingAudioNoteId, setInsertingAudioNoteId] = useState<string | null>(null);
  const [noteFilterTab, setNoteFilterTab] = useState<'all' | 'primary' | 'bilingual'>('all');
  const [noteSearchQuery, setNoteSearchQuery] = useState<string>('');
  const ttsPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsPreviewBlobUrlRef = useRef<string | null>(null);
  const ttsSpeakSeqRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.setItem('tdo_cut_theme', themeMode);
    } catch {
      // Ignore storage error
    }
    document.documentElement.classList.toggle('dark', themeMode === 'dark');
    document.documentElement.classList.toggle('light', themeMode === 'light');
    document.documentElement.setAttribute('data-theme', themeMode);
  }, [themeMode]);

  useEffect(() => {
    const applyIncomingDesktopToken = (token: string) => {
      const clean = token.trim();
      if (!clean) return;
      setStoredAuthBearerToken(clean);
      setAuthModalView(null);
      resetPostgresAvailability();
      void refetchAuthSession();
      showToast(
        language === 'en'
          ? 'Signed in to TDOCUT Desktop!'
          : 'Đã đăng nhập thành công trên TDOCUT Desktop!'
      );
    };

    const deepLinkToken = parseTdocutDeepLinkTokenFromLocation();
    if (deepLinkToken) {
      applyIncomingDesktopToken(deepLinkToken);
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('tdocut_token');
        cleanUrl.searchParams.delete('desktop_token');
        cleanUrl.hash = '';
        window.history.replaceState({}, '', `${cleanUrl.pathname}${cleanUrl.search}`);
      }
    }

    const onCustomAuthEvent = (e: Event) => {
      const tok = (e as CustomEvent<{ token?: string }>)?.detail?.token;
      if (typeof tok === 'string' && tok.trim()) applyIncomingDesktopToken(tok);
    };
    const onWebViewMessage = (e: any) => {
      const msg = e?.data;
      if (msg && typeof msg === 'object' && msg.type === 'auth-token' && typeof msg.token === 'string') {
        applyIncomingDesktopToken(msg.token);
      }
    };
    window.addEventListener('tdocut-desktop-auth-token', onCustomAuthEvent);
    const wv = (window as unknown as { chrome?: { webview?: any } }).chrome?.webview;
    wv?.addEventListener?.('message', onWebViewMessage);
    (window as unknown as { __onTdocutDesktopAuthToken?: (t: string) => void }).__onTdocutDesktopAuthToken =
      applyIncomingDesktopToken;

    return () => {
      window.removeEventListener('tdocut-desktop-auth-token', onCustomAuthEvent);
      wv?.removeEventListener?.('message', onWebViewMessage);
    };
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    let updateCheckTimer: number | null = null;
    fetch('/api/app-info', { signal: ctrl.signal })
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json();
      })
      .then((data) => {
        if (!data) return;
        setDesktopRuntimeCapabilities(data);
        if (typeof data.version === 'string' && data.version.trim()) {
          setDesktopAppVersion(data.version.trim());
        }
        const desktopShellActive = Boolean(data.isDesktopApp || isDesktopAppShell());
        if (desktopShellActive) {
          setIsDesktopApp(true);
          updateCheckTimer = window.setTimeout(() => {
            void checkForDesktopUpdates(false).then((info) => {
              if (info?.hasUpdate) {
                setDesktopUpdateInfo(info);
              }
            });
          }, 2500);
        }
        if (data?.projectsDir) {
          setProjectInstallDir(data.projectsDir);
        }
        if (typeof data?.desktopAuthToken === 'string' && data.desktopAuthToken.trim()) {
          setStoredAuthBearerToken(data.desktopAuthToken.trim());
          void refetchAuthSession();
        }
      })
      .catch(() => {});
    return () => {
      ctrl.abort();
      if (updateCheckTimer !== null) {
        window.clearTimeout(updateCheckTimer);
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('tdo_cut_lang', language);
    } catch {
      // Ignore storage error
    }
    applyDomLanguageTranslation(document, language);
    if (language !== 'en') return;
    let raf = 0;
    const observer = new MutationObserver(() => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        applyDomLanguageTranslation(document, 'en');
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [language]);

  // In/Out Range Markers ([I] / [O]) & Range Loop State
  const [markInSec, setMarkInSec] = useState<number | null>(null);
  const [markOutSec, setMarkOutSec] = useState<number | null>(null);
  const [loopRangeEnabled, setLoopRangeEnabled] = useState<boolean>(false);

  // Dual Workspace Navigation ('home' = Home Screen Launcher, 'workstation' = 4-Zone Editor, 'pyqt_source' = Python Engine Code, 'admin' = Admin Console)
  const [activeView, setActiveView] = useState<'home' | 'workstation' | 'pyqt_source' | 'admin'>(() => {
    if (typeof window !== 'undefined' && (window.location.pathname || '').toLowerCase().replace(/\/+$/, '') === '/admin') {
      return 'admin';
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'workstation') return 'workstation';
    if (params.get('view') === 'pyqt_source') return 'pyqt_source';
    return 'home';
  });

  // Top Header Menu & Modals
  const [isTopMenuOpen, setIsTopMenuOpen] = useState(false);
  const topMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const topMenuPopoverRef = useRef<HTMLDivElement | null>(null);
  const topMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!isTopMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (topMenuButtonRef.current && topMenuButtonRef.current.contains(target)) {
        return;
      }
      if (topMenuPopoverRef.current && !topMenuPopoverRef.current.contains(target)) {
        setIsTopMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [isTopMenuOpen]);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'project' | 'performance' | 'cache' | 'env' | 'about'>('project');
  const [desktopAppVersion, setDesktopAppVersion] = useState('1.0.0');
  const [desktopUpdateInfo, setDesktopUpdateInfo] = useState<DesktopUpdateCheckResult | null>(null);
  const [desktopUpdateJobState, setDesktopUpdateJobState] = useState<DesktopUpdateDownloadState | null>(null);
  const [isCheckingDesktopUpdate, setIsCheckingDesktopUpdate] = useState(false);
  const [isUpdateBannerDismissed, setIsUpdateBannerDismissed] = useState(false);

  const handleCheckDesktopUpdates = async (force = true) => {
    setIsCheckingDesktopUpdate(true);
    try {
      const info = await checkForDesktopUpdates(force);
      if (info) {
        setDesktopUpdateInfo(info);
        if (info.hasUpdate) {
          setIsUpdateBannerDismissed(false);
        }
      }
    } finally {
      setIsCheckingDesktopUpdate(false);
    }
  };

  const handleDownloadDesktopUpdate = async () => {
    if (!desktopUpdateInfo?.manifest || !desktopUpdateInfo.canAutoInstall) return;
    const started = await startDesktopUpdateDownload(desktopUpdateInfo.manifest);
    if (started) {
      setDesktopUpdateJobState(started);
    }
  };

  const handleInstallDesktopUpdate = async () => {
    const res = await installDownloadedDesktopUpdate();
    if (!res.ok) {
      showToast(res.error || (language === 'en' ? 'Failed to start update installer.' : 'Không thể khởi chạy bộ cài cập nhật.'));
    }
  };

  useEffect(() => {
    const st = desktopUpdateJobState?.status;
    if (st !== 'downloading' && st !== 'verifying') return;
    const timer = window.setInterval(() => {
      void getDesktopUpdateStatus().then((next) => {
        if (next) {
          setDesktopUpdateJobState(next);
        }
      });
    }, 600);
    return () => window.clearInterval(timer);
  }, [desktopUpdateJobState?.status]);

  // Better Auth Session & Route-Synced Auth Views (/login, /register, /verify-otp, /forgot-password, /reset-password, /profile, /admin)
  const initialAuthRoute = parseAuthRouteFromLocation();
  const [authModalView, setAuthModalView] = useState<AuthViewMode | null>(initialAuthRoute.view);
  const [authResetToken, setAuthResetToken] = useState<string>(initialAuthRoute.resetToken);
  const [authOtpEmail, setAuthOtpEmail] = useState<string>(initialAuthRoute.otpEmail);
  const [authOtpCode, setAuthOtpCode] = useState<string>(initialAuthRoute.otpCode);
  const [authOtpType, setAuthOtpType] = useState<string>(initialAuthRoute.otpType);
  const [authUrlError, setAuthUrlError] = useState<string>(initialAuthRoute.urlError);
  const [authFocusPassword, setAuthFocusPassword] = useState<boolean>(initialAuthRoute.focusPassword);
  const [adminUrlAction, setAdminUrlAction] = useState<{
    acceptInvite?: string;
    confirmTransfer?: string;
    side?: 'source' | 'target';
    otp?: string;
  } | null>(
    initialAuthRoute.acceptInvite || initialAuthRoute.confirmTransfer
      ? {
          acceptInvite: initialAuthRoute.acceptInvite || undefined,
          confirmTransfer: initialAuthRoute.confirmTransfer || undefined,
          side: initialAuthRoute.transferSide || undefined,
          otp: initialAuthRoute.adminOtp || undefined,
        }
      : null
  );
  const [adminAccess, setAdminAccess] = useState<AdminAccessInfo | null>(null);
  const [pendingAdminActionsForMe, setPendingAdminActionsForMe] = useState<PendingAdminActionItem[]>([]);
  const [isAdminAccessResolved, setIsAdminAccessResolved] = useState<boolean>(false);
  const [authFormEpoch, setAuthFormEpoch] = useState<number>(0);
  const [isCloudSyncingProjects, setIsCloudSyncingProjects] = useState<boolean>(false);
  const [missingMediaClips, setMissingMediaClips] = useState<MissingProjectMediaInfo[]>([]);
  const relinkMediaInputRef = useRef<HTMLInputElement | null>(null);
  const pendingRelinkTargetRef = useRef<RelinkMediaOptions | null>(null);

  const {
    data: authSessionData,
    isPending: isAuthPending,
    refetch: refetchAuthSession,
  } = authClient.useSession();
  const currentAuthUser: StudioAuthUser | null = authSessionData?.user
    ? {
        id: authSessionData.user.id,
        name: authSessionData.user.name || authSessionData.user.email || 'Creator',
        email: authSessionData.user.email || '',
        emailVerified: Boolean(authSessionData.user.emailVerified),
        image: authSessionData.user.image ?? null,
      }
    : null;
  const inflightProjectSavesRef = useRef<Set<Promise<unknown>>>(new Set());
  const trackProjectSave = <T,>(promise: Promise<T>): Promise<T> => {
    inflightProjectSavesRef.current.add(promise);
    return promise.finally(() => {
      inflightProjectSavesRef.current.delete(promise);
    });
  };

  const openLegalPage = (page: LegalPageType) => {
    setAuthModalView(null);
    setLegalPage(page);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', page === 'terms' ? '/terms' : page === 'privacy' ? '/privacy' : '/licenses');
    }
  };

  const closeLegalPage = () => {
    setLegalPage(null);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', '/');
    }
  };

  const openAuthView = (view: AuthViewMode, focusPassword: boolean = false) => {
    setLegalPage(null);
    if (view !== 'verify-otp' && view !== 'forgot-password') {
      setAuthOtpEmail('');
      setAuthOtpCode('');
      setAuthOtpType('');
    }
    setAuthModalView(view);
    setAuthFocusPassword(focusPassword);
    setAuthUrlError('');
    syncAuthUrlPath(view, focusPassword);
  };

  const closeAuthView = () => {
    setAuthModalView(null);
    setAuthFocusPassword(false);
    setAuthOtpEmail('');
    setAuthOtpCode('');
    setAuthOtpType('');
    setAuthUrlError('');
    syncAuthUrlPath(null);
  };

  const isEffectiveAdmin = Boolean(
    currentAuthUser && (adminAccess !== null ? adminAccess.isAdmin : isAdminAccountEmail(currentAuthUser.email))
  );

  const refreshLiveAdminAccess = async () => {
    if (!currentAuthUser?.id) {
      setAdminAccess(null);
      setPendingAdminActionsForMe([]);
      setIsAdminAccessResolved(true);
      return;
    }
    const res = await fetchMyAdminAccess().catch(() => null);
    if (res?.ok && res.access) {
      setAdminAccess(res.access);
      setPendingAdminActionsForMe(res.pendingActionsForMe || []);
    }
    setIsAdminAccessResolved(true);
  };

  useEffect(() => {
    if (!currentAuthUser?.id) {
      setAdminAccess(null);
      setPendingAdminActionsForMe([]);
      setIsAdminAccessResolved(true);
      return;
    }
    setIsAdminAccessResolved(false);
    void refreshLiveAdminAccess();
  }, [currentAuthUser?.id, currentAuthUser?.email]);

  const openAdminDashboard = () => {
    if (!currentAuthUser || !isEffectiveAdmin) {
      showToast(
        language === 'en'
          ? 'Restricted: Admin access only.'
          : 'Khu vực hạn chế: Chỉ tài khoản quản trị viên mới được phép truy cập.'
      );
      return;
    }
    setActiveView('admin');
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', '/admin');
    }
  };

  const handleAuthSignOut = async () => {
    const signingOutUserId = currentAuthUser?.id || null;
    const openProjId = activeProjectIdRef.current;
    const openProjName = projectName.trim();
    const openClips = clipsRef.current;

    // 1. Flush any in-flight save & active project edits BEFORE invalidating server session / clearing token
    try {
      if (inflightProjectSavesRef.current.size > 0) {
        await Promise.allSettled(Array.from(inflightProjectSavesRef.current));
      }
      if (openProjId && (openProjName || openClips.length > 0)) {
        const existingProj = subProjects.find((p) => p.id === openProjId);
        await saveProject({
          id: openProjId,
          name: openProjName || existingProj?.name || 'Dự án 1',
          createdAt: existingProj?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          aspectRatio,
          durationSec: computeActiveTimelineDurationSec(openClips),
          thumbnailUrl: existingProj?.thumbnailUrl || coverDataUrl || undefined,
          clips: openClips,
          metadata: {
            ...(existingProj?.metadata || {}),
            markers,
            mediaCards: serializeMediaCardsForMetadata(mediaCards),
            ...(signingOutUserId ? { userId: signingOutUserId } : {}),
          },
          version: 1,
        }).catch(() => {});
      }
      if (signingOutUserId && !isDesktopApp && !isDesktopManualCloudOnlyMode()) {
        resetPostgresAvailability();
        await syncLocalProjectsToPostgres().catch(() => null);
      }
    } catch {
      // Never block sign-out if network flush fails; unsynced IDs remain safe in IndexedDB
    }

    try {
      await authClient.signOut();
    } catch {
      // Proceed cleanly even if remote signOut request fails
    }
    clearStoredAuthBearerToken();
    setAdminAccess(null);
    setPendingAdminActionsForMe([]);
    setIsAdminAccessResolved(true);
    resetWorkspaceIdentityOnSignOut();
    setAuthFormEpoch((n) => n + 1);
    setIsPlaying(false);
    resetAiDirectorSession();
    exitSourcePreview();
    setActiveProjectId('');
    setProjectName('');
    setClips([]);
    setMediaCards([]);
    setMarkers([]);
    setMissingMediaClips([]);
    setSelectedClipId(null);
    setSelectedClipIds([]);
    await purgeSignedInUserLocalCache(signingOutUserId);
    const guestProjects = await getAllProjects().catch(() => []);
    setSubProjects(
      guestProjects.map((p) => ({
        id: p.id,
        name: p.name,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        aspectRatio: p.aspectRatio,
        durationSec: p.durationSec,
        clips: p.clips,
        metadata: p.metadata,
        isDeletedInTrash: p.isDeletedInTrash,
      }))
    );
    await refetchAuthSession().catch(() => null);
    if (activeView === 'admin' || activeView === 'workstation') {
      setActiveView('home');
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', '/');
      }
    }
    showToast(language === 'en' ? 'Signed out of TDOCUT.' : 'Đã đăng xuất khỏi tài khoản TDOCUT.');
  };

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseAuthRouteFromLocation();
      setAuthModalView(parsed.view);
      setAuthResetToken(parsed.resetToken);
      setAuthOtpEmail(parsed.otpEmail);
      setAuthOtpCode(parsed.otpCode);
      setAuthOtpType(parsed.otpType);
      setAuthUrlError(parsed.urlError);
      setAuthFocusPassword(parsed.focusPassword);
      setAdminUrlAction(
        parsed.acceptInvite || parsed.confirmTransfer
          ? {
              acceptInvite: parsed.acceptInvite || undefined,
              confirmTransfer: parsed.confirmTransfer || undefined,
              side: parsed.transferSide || undefined,
              otp: parsed.adminOtp || undefined,
            }
          : null
      );
      if (parsed.isAdminRoute) {
        setLegalPage(null);
        setActiveView('admin');
      } else {
        const curPath = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
        if (curPath === '/terms') {
          setLegalPage('terms');
        } else if (curPath === '/privacy') {
          setLegalPage('privacy');
        } else if (curPath === '/licenses') {
          setLegalPage('licenses');
        } else {
          setLegalPage(null);
          if (activeView === 'admin') {
            setActiveView('home');
          }
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeView]);

  // Strict route guard for /admin (Primary Admin OR Verified Co-Admin)
  useEffect(() => {
    if (activeView !== 'admin' || isAuthPending) return;
    if (currentAuthUser && !isAdminAccessResolved) return;
    if (!currentAuthUser || !isEffectiveAdmin) {
      setActiveView('home');
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState({}, '', '/');
      }
    }
  }, [activeView, isAuthPending, isAdminAccessResolved, isEffectiveAdmin, currentAuthUser?.id, currentAuthUser?.email]);

  // Sync authenticated userId & session bearer token into projectDatabase & Neon DB
  useEffect(() => {
    const sessionToken = (authSessionData?.session as { token?: string } | undefined)?.token;
    if (currentAuthUser?.id && typeof sessionToken === 'string' && sessionToken.trim()) {
      setStoredAuthBearerToken(sessionToken.trim());
      if (isDesktopAuthFlowRequested() && !isDesktopApp && typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search || '');
        if (
          searchParams.get('desktop') === '1' ||
          searchParams.get('desktop_auth_callback') === '1' ||
          searchParams.get('desktop_auth') === '1'
        ) {
          markDesktopAuthFlowPending(false);
          const deepLink = buildDesktopDeepLinkUrl(sessionToken.trim());
          setDesktopDeepLinkHandoffUrl(deepLink);
          searchParams.delete('desktop');
          searchParams.delete('desktop_auth');
          searchParams.delete('desktop_auth_callback');
          const remaining = searchParams.toString();
          if (window.history?.replaceState) {
            window.history.replaceState({}, '', `${window.location.pathname}${remaining ? `?${remaining}` : ''}`);
          }
          window.location.assign(deepLink);
        }
      }
    }
    setProjectDbAuthUser(currentAuthUser?.id || null);
    if (!currentAuthUser?.id) {
      setIsCloudSyncingProjects(false);
      return;
    }

    resetPostgresAvailability();
    if (currentAuthUser.email) {
      saveLocalWorkspaceProfile({
        displayName: currentAuthUser.name,
        email: currentAuthUser.email,
      });
      void registerWorkspaceUserProfile({
        displayName: currentAuthUser.name,
        email: currentAuthUser.email,
      }).catch(() => null);
    }

    let cancelled = false;
    const isDesktopLocalFirst = isDesktopApp || isDesktopManualCloudOnlyMode();
    if (isDesktopLocalFirst) {
      setIsCloudSyncingProjects(false);
      void getAllProjects()
        .then((list) => {
          if (cancelled) return;
          setSubProjects(
            list.map((p) => ({
              id: p.id,
              name: p.name,
              createdAt: p.createdAt,
              updatedAt: p.updatedAt,
              aspectRatio: p.aspectRatio,
              durationSec: p.durationSec,
              clips: p.clips,
              metadata: p.metadata,
              isDeletedInTrash: p.isDeletedInTrash,
            }))
          );
          const currentOpenId = activeProjectIdRef.current;
          if (currentOpenId) {
            const localCurrent = list.find((p) => p.id === currentOpenId);
            if (localCurrent?.clips?.length) {
              const localCards = Array.isArray(localCurrent.metadata?.mediaCards)
                ? (localCurrent.metadata.mediaCards as MediaCardItem[])
                : [];
              void restoreProjectMediaBlobs(
                localCurrent.clips.map((c) => ({ ...c })),
                localCurrent.id
              ).then((hydrated) => {
                if (!cancelled) applyHydratedCloudClips(localCurrent.id, hydrated, localCards);
              });
            }
          }
        })
        .catch(() => null);
      return () => {
        cancelled = true;
      };
    }

    setIsCloudSyncingProjects(true);
    void syncLocalProjectsToPostgres()
      .then(async () => {
        let list = await getAllProjects();
        if (!cancelled && !getLastCloudProjectsSyncOk()) {
          await new Promise((r) => setTimeout(r, 900));
          resetPostgresAvailability();
          list = await getAllProjects();
        }
        return list;
      })
      .then((list) => {
        if (cancelled) return;
        setSubProjects(
          list.map((p) => ({
            id: p.id,
            name: p.name,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
            aspectRatio: p.aspectRatio,
            durationSec: p.durationSec,
            clips: p.clips,
            metadata: p.metadata,
            isDeletedInTrash: p.isDeletedInTrash,
          }))
        );
        if (!getLastCloudProjectsSyncOk() && list.length === 0) {
          showToast(
            language === 'en'
              ? 'Could not reach Cloud DB yet. Tap "Sync Now" in Cloud Storage to retry.'
              : 'Mạng chậm khi tải dự án từ đám mây. Hãy vào "Bộ nhớ đám mây" bấm "Đồng bộ ngay" để tải lại.'
          );
        }
        const currentOpenId = activeProjectIdRef.current;
        if (currentOpenId) {
          const syncedCurrent = list.find((p) => p.id === currentOpenId);
          if (syncedCurrent?.clips?.length) {
            const syncedCards = Array.isArray(syncedCurrent.metadata?.mediaCards)
              ? (syncedCurrent.metadata.mediaCards as MediaCardItem[])
              : [];
            void restoreProjectMediaBlobs(
              syncedCurrent.clips.map((c) => ({ ...c })),
              syncedCurrent.id
            ).then((hydrated) => {
              if (!cancelled) applyHydratedCloudClips(syncedCurrent.id, hydrated, syncedCards);
            });
          }
        }
      })
      .catch(() => null)
      .finally(() => {
        if (!cancelled) setIsCloudSyncingProjects(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentAuthUser?.id,
    currentAuthUser?.name,
    currentAuthUser?.email,
    (authSessionData?.session as { token?: string } | undefined)?.token,
  ]);

  // Zone 1: 10 Resource Tabs (Media, Audio, Text, Stickers, Effects, 3D VFX, Transitions, Captions, Filters, Adjustment)
  const [topLeftCategory, setTopLeftCategory] = useState<
    | 'media'
    | 'audio'
    | 'text'
    | 'stickers'
    | 'effects'
    | 'vfx3d'
    | 'transitions'
    | 'captions'
    | 'filters'
    | 'adjust'
  >('media');
  const [sidebarFolder, setSidebarFolder] = useState<
    'all' | 'timeline' | 'subproject' | 'brand' | 'cloud' | 'library'
  >('all');
  const [mediaFilterUsage, setMediaFilterUsage] = useState<'all' | 'used' | 'unused'>('all');

  // Zone 3: Right Context-Aware Inspector States
  const [inspectorMode, setInspectorMode] = useState<'clip' | 'project_details'>('clip');
  const [inspectorTab, setInspectorTab] = useState<
    'video' | 'audio' | 'speed' | 'animation' | 'adjust'
  >('video');
  const [textSubTab, setTextSubTab] = useState<'basic' | 'bubble' | 'effects' | 'tts'>('basic');
  const leftPanelScrollRef = useRef<HTMLDivElement | null>(null);
  const [videoSubTab, setVideoSubTab] = useState<'basic' | 'cutout' | 'mask' | 'enhance'>('basic');
  const [speedSubTab, setSpeedSubTab] = useState<'standard' | 'curve'>('standard');
  const [adjustSubTab, setAdjustSubTab] = useState<'basic' | 'hsl' | 'curves' | 'wheel'>('basic');
  const [activeHslColor, setActiveHslColor] = useState<HslChannelColor>('red');
  const [quickTextFontFamily, setQuickTextFontFamily] = useState<string>(
    STUDIO_FONT_CATALOG[0]?.cssFamily || '"Plus Jakarta Sans", sans-serif'
  );
  const [quickTextFontSize, setQuickTextFontSize] = useState<number>(34);
  const [quickTextBold, setQuickTextBold] = useState<boolean>(false);
  const [quickTextItalic, setQuickTextItalic] = useState<boolean>(false);
  const [quickTextUnderline, setQuickTextUnderline] = useState<boolean>(false);
  const [quickTextShadow, setQuickTextShadow] = useState<boolean>(false);
  const [quickTextShadowColor, setQuickTextShadowColor] = useState<string>('rgba(0,0,0,0.88)');
  const [quickTextColor, setQuickTextColor] = useState<string>('#FFFFFF');
  const [quickTextStrokeColor, setQuickTextStrokeColor] = useState<string>('#000000');
  const [quickTextStrokeWidth, setQuickTextStrokeWidth] = useState<number>(0);
  const [playingPreviewAudioId, setPlayingPreviewAudioId] = useState<string | null>(null);
  const [quickTextOpacity, setQuickTextOpacity] = useState<number>(100);
  const [quickTextBgColor, setQuickTextBgColor] = useState<string>('');
  const [quickTextBgOpacity, setQuickTextBgOpacity] = useState<number>(85);
  const [quickTextAlign, setQuickTextAlign] = useState<'left' | 'center' | 'right'>('center');
  const inspectorScrollRef = useRef<HTMLDivElement | null>(null);

  // Project Name & Inline Edit (Saved to LocalStorage)
  const [projectName, setProjectName] = useState<string>(() => {
    try {
      localStorage.removeItem('tdo_cut_project_v1');
      localStorage.removeItem('tdo_cut_project_v2');
      localStorage.removeItem('tdo_cut_project_v3');
      localStorage.removeItem('tdo_cut_project_v4');
      const saved = localStorage.getItem(STORAGE_KEY_PROJECT);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.projectName === 'string') {
          const trimmed = parsed.projectName.trim();
          const lower = trimmed.toLowerCase();
          if (
            !lower ||
            lower === '1' ||
            lower === '0421-sao chép' ||
            lower === '0421-sao chep' ||
            lower === '0421-copy' ||
            lower === 'chưa có dự án' ||
            lower === 'untitled project' ||
            lower === 'dự án mẫu tdo-cut 4k' ||
            lower === 'du an mau tdo-cut 4k' ||
            lower === 'nhập tên dự án' ||
            lower === 'enter project name'
          ) {
            return 'Dự án 1';
          }
          return trimmed || 'Dự án 1';
        }
      }
    } catch {
      // Ignore storage error
    }
    return 'Dự án 1';
  });
  const [isEditingProjectName, setIsEditingProjectName] = useState(false);

  // Project Modify Settings (Proxy & Color Space)
  const [proxyEnabled, setProxyEnabled] = useState(false);
  const [defaultImageDuration, setDefaultImageDuration] = useState<number>(4.0);
  const [projectColorSpace, setProjectColorSpace] = useState<'Rec.709 SDR' | 'Rec.2020 HDR'>(
    'Rec.709 SDR'
  );

  // Timeline, Markers, Clipboard & Full Workspace History States
  const [clips, setClips] = useState<TimelineClip[]>(INITIAL_CLIPS);
  const clipsRef = useRef<TimelineClip[]>(clips);
  clipsRef.current = clips;
  const dragSessionInitialClipsRef = useRef<TimelineClip[] | null>(null);
  const [markers, setMarkers] = useState<TimelineMarker[]>([]);
  const [clipboardAttrs, setClipboardAttrs] = useState<ClipboardClipAttributes | null>(null);
  const [clipboardClips, setClipboardClips] = useState<TimelineClip[]>([]);
  const [toolMode, setToolMode] = useState<'select' | 'razor'>('select');
  const [autoSnapEdge, setAutoSnapEdge] = useState<boolean>(true);
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('all');
  const pendingSubCategoryFilterRef = useRef<string | null>(null);
  const pendingReplaceClipIdRef = useRef<string | null>(null);
  const pendingQuickTimelineImportRef = useRef<boolean>(false);
  const [stickerSearchQuery, setStickerSearchQuery] = useState<string>('');
  const [effectSearchQuery, setEffectSearchQuery] = useState<string>('');
  const [transitionSearchQuery, setTransitionSearchQuery] = useState<string>('');
  const [transitionVisibleLimit, setTransitionVisibleLimit] = useState<number>(72);

  // Mobile-first responsive detection (< 768px)
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  interface WorkspaceSnapshot {
    clips: TimelineClip[];
    tracks: TimelineTrackDef[];
    trackLocks: Record<number, boolean>;
    trackHidden: Record<number, boolean>;
    trackMuted: Record<number, boolean>;
    aspectRatio: AspectRatioOption;
    globalAdjustments: GlobalAdjustmentLayer;
    antiDetect: AntiDetectConfig;
    blurredPadding916: boolean;
    projectColorSpace: 'Rec.709 SDR' | 'Rec.2020 HDR';
    markers: TimelineMarker[];
    mediaCards: MediaCardItem[];
    selectedClipId: string | null;
    selectedClipIds: string[];
  }

  const [historyPast, setHistoryPast] = useState<WorkspaceSnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<WorkspaceSnapshot[]>([]);
  const lastUndoCommitRef = useRef<{ key: string | null; ts: number }>({
    key: null,
    ts: 0,
  });
  const [mediaCards, setMediaCards] = useState<MediaCardItem[]>(INITIAL_MEDIA_CARDS);
  const [subProjects, setSubProjects] = useState<SubProjectItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const activeProjectIdRef = useRef<string>('');
  activeProjectIdRef.current = activeProjectId;
  const [selectedTransitionItem, setSelectedTransitionItem] = useState<{
    id: TransitionType;
    label: string;
    dur: number;
  } | null>(null);

  // Load persisted projects from IndexedDB on startup (only while auth scope hasn't switched)
  useEffect(() => {
    let isMounted = true;
    const mountAuthScope = getProjectDbAuthUserId();
    ensureInitialProjects()
      .then((list) => {
        if (!isMounted || getProjectDbAuthUserId() !== mountAuthScope) return;
        const subItems: SubProjectItem[] = list.map((p) => ({
          id: p.id,
          name: p.name,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          aspectRatio: p.aspectRatio,
          durationSec: p.durationSec,
          clips: p.clips,
          metadata: p.metadata,
          isDeletedInTrash: p.isDeletedInTrash,
        }));
        setSubProjects(subItems);
        const activeProj = list.find((p) => !p.isDeletedInTrash);
        if (activeProj) {
          setActiveProjectId(activeProj.id);
          const resolvedName = resolveDefaultProjectTitle(activeProj.name, language);
          setProjectName(resolvedName);
          setAspectRatio(
            (activeProj.clips?.length ?? 0) === 0 && activeProj.aspectRatio === '16:9'
              ? 'original'
              : ((activeProj.aspectRatio as AspectRatioOption) || 'original')
          );
          if (Array.isArray(activeProj.metadata?.markers)) {
            setMarkers(activeProj.metadata.markers as TimelineMarker[]);
          } else {
            setMarkers([]);
          }
          restoreProjectMediaBlobs(activeProj.clips.map((c) => ({ ...c })), activeProj.id).then(async (restored) => {
            if (!isMounted || activeProjectIdRef.current !== activeProj.id) return;
            const integrity = repairOverlappingTrackClips(restored);
            setClips(integrity.clips);
            setMissingMediaClips(inspectMissingProjectMedia(integrity.clips));
            const savedMetaCards = Array.isArray(activeProj.metadata?.mediaCards)
              ? (activeProj.metadata.mediaCards as MediaCardItem[])
              : [];
            const cards = await buildRestoredMediaCards(integrity.clips, savedMetaCards);
            if (!isMounted || activeProjectIdRef.current !== activeProj.id) return;
            setMediaCards(cards);
          });
        } else {
          setActiveProjectId('');
          if (!projectName || projectName === '1') {
            const uniqueInitName = generateUniqueProjectName(
              list.filter((p) => !p.isDeletedInTrash).map((p) => p.name),
              undefined,
              language
            );
            setProjectName(uniqueInitName);
            setClips([]);
          }
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, []);

  const [timelineTracks, setTimelineTracks] = useState<TimelineTrackDef[]>(DEFAULT_TIMELINE_TRACKS);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [selectedResourceIds, setSelectedResourceIds] = useState<string[]>([]);
  const [activeZoneFocus, setActiveZoneFocus] = useState<'resource_pool' | 'timeline'>('timeline');
  const [resourceMarqueeBox, setResourceMarqueeBox] = useState<MarqueeRect2D | null>(null);
  const [resourceTimelineDragGhost, setResourceTimelineDragGhost] = useState<{
    x: number;
    y: number;
    count: number;
    label: string;
  } | null>(null);
  const resourcePaneRef = useRef<HTMLDivElement | null>(null);
  const topTabsScrollRef = useRef<HTMLDivElement | null>(null);
  const resourceDragSessionRef = useRef<{
    mode: 'marquee' | 'timeline_drag';
    startClientX: number;
    startClientY: number;
    startLocalX: number;
    startLocalY: number;
    anchorId: string | null;
    initialSelectedIds: string[];
    hasMoved: boolean;
  } | null>(null);
  const suppressNextResourceClickRef = useRef<boolean>(false);

  const [playheadSec, setPlayheadSec] = useState<number>(0.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('TIMELINE');
  const [sourcePreviewMedia, setSourcePreviewMedia] = useState<SourcePreviewMedia | null>(null);
  const isDraggingMediaCardRef = useRef<boolean>(false);
  const singleClickPreviewTimerRef = useRef<number | null>(null);
  const lastResourceAnchorIdRef = useRef<string | null>(null);
  const exitSourcePreview = () => {
    const next = exitSourcePreviewSession();
    setPreviewMode(next.mode);
    setSourcePreviewMedia(next.media);
  };
  useEffect(() => {
    if (previewMode !== 'SOURCE') return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('[data-source-preview-stage]') ||
        target.closest('[data-keep-source-preview]') ||
        target.closest('[data-media-preview-card="true"]')
      ) {
        return;
      }
      exitSourcePreview();
      if (!target.closest('[data-no-marquee="true"]')) {
        setSelectedResourceIds([]);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitSourcePreview();
      }
    };
    document.addEventListener('mousedown', handleOutsideClick, true);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick, true);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, [previewMode]);
  const [monitorSpeed, setMonitorSpeed] = useState<number>(1);
  const monitorSpeedRef = useRef<number>(1);
  monitorSpeedRef.current = monitorSpeed;
  const [storageStats, setStorageStats] = useState<{
    usageMb: number;
    quotaMb?: number;
    usagePercent?: number;
    mediaBlobCount?: number;
    estimatedMb?: number;
  }>({
    usageMb: 0,
    quotaMb: 1024,
    usagePercent: 0,
    mediaBlobCount: 0,
    estimatedMb: 0,
  });
  const [autoCloudBackup, setAutoCloudBackup] = useState<boolean>(true);
  const autoCloudBackupRef = useRef<boolean>(true);
  autoCloudBackupRef.current = autoCloudBackup;
  const refreshStorageStats = async () => {
    try {
      const [est, idb] = await Promise.all([
        getBrowserStorageEstimate(),
        getLocalCacheStats(),
      ]);
      setStorageStats({
        usageMb: est.usageMb,
        quotaMb: est.quotaMb,
        usagePercent: est.usagePercent,
        mediaBlobCount: idb.mediaBlobCount,
        estimatedMb: idb.estimatedMb,
      });
    } catch {
      // Ignore storage estimate errors in restricted contexts
    }
  };
  useEffect(() => {
    let active = true;
    loadStudioSetting<boolean>('auto_cloud_backup')
      .then((val) => {
        if (active && typeof val === 'boolean') {
          setAutoCloudBackup(val);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('original');
  const [previewQuality, setPreviewQuality] = useState<PreviewQualityOption>('full');
  const [pixelsPerSecond, setPixelsPerSecond] = useState<number>(28);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const workspaceMainRef = useRef<HTMLElement | null>(null);
  const workspaceZoneRowRef = useRef<HTMLDivElement | null>(null);
  const [workspaceTopPct, setWorkspaceTopPct] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage?.getItem('tdocut_workspace_top_pct'));
      if (Number.isFinite(saved) && saved >= 40 && saved <= 76) return saved;
    } catch {
      // Ignore storage error
    }
    return 60;
  });
  const [workspaceCols, setWorkspaceCols] = useState<{ leftPct: number; rightPct: number }>(() => {
    try {
      const raw = window.localStorage?.getItem('tdocut_workspace_cols');
      if (raw) {
        const parsed = JSON.parse(raw) as { leftPct?: number; rightPct?: number };
        const leftPct = Number(parsed?.leftPct);
        const rightPct = Number(parsed?.rightPct);
        if (
          Number.isFinite(leftPct) &&
          Number.isFinite(rightPct) &&
          leftPct >= 20 &&
          leftPct <= 48 &&
          rightPct >= 18 &&
          rightPct <= 40 &&
          100 - leftPct - rightPct >= 26
        ) {
          return { leftPct, rightPct };
        }
      }
    } catch {
      // Ignore storage error
    }
    return { leftPct: 33.3, rightPct: 25 };
  });
  const saveWorkspaceCols = (next: { leftPct: number; rightPct: number }) => {
    setWorkspaceCols(next);
    try {
      window.localStorage?.setItem('tdocut_workspace_cols', JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  };
  const applyWorkspaceLayoutPreset = (preset: 'balanced' | 'focus_preview' | 'edit_timeline') => {
    const map = {
      balanced: { topPct: 60, leftPct: 33.3, rightPct: 25 },
      focus_preview: { topPct: 66, leftPct: 24, rightPct: 22 },
      edit_timeline: { topPct: 50, leftPct: 36, rightPct: 26 },
    }[preset];
    setWorkspaceTopPct(map.topPct);
    saveWorkspaceCols({ leftPct: map.leftPct, rightPct: map.rightPct });
    try {
      window.localStorage?.setItem('tdocut_workspace_top_pct', String(map.topPct));
    } catch {
      // Ignore storage error
    }
  };
  const handleStartWorkspaceSplitDrag = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const mainEl = workspaceMainRef.current;
    if (!mainEl) return;
    const rect = mainEl.getBoundingClientRect();
    if (rect.height <= 0) return;

    const updateFromClientY = (clientY: number) => {
      const rawPct = ((clientY - rect.top) / rect.height) * 100;
      const clamped = Math.round(Math.max(40, Math.min(76, rawPct)) * 10) / 10;
      setWorkspaceTopPct(clamped);
      try {
        window.localStorage?.setItem('tdocut_workspace_top_pct', String(clamped));
      } catch {
        // Ignore storage error
      }
    };

    const onMove = (ev: MouseEvent) => updateFromClientY(ev.clientY);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  };
  const handleStartHorizontalZoneSplit = (
    side: 'left' | 'right',
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    const rowEl = workspaceZoneRowRef.current;
    if (!rowEl) return;
    const rect = rowEl.getBoundingClientRect();
    if (rect.width <= 0) return;

    const updateFromClientX = (clientX: number) => {
      const pctFromLeft = ((clientX - rect.left) / rect.width) * 100;
      setWorkspaceCols((prev) => {
        let nextLeft = prev.leftPct;
        let nextRight = prev.rightPct;
        if (side === 'left') {
          const maxLeft = Math.min(48, 100 - prev.rightPct - 26);
          nextLeft = Math.round(Math.max(20, Math.min(maxLeft, pctFromLeft)) * 10) / 10;
        } else {
          const pctFromRight = 100 - pctFromLeft;
          const maxRight = Math.min(40, 100 - prev.leftPct - 26);
          nextRight = Math.round(Math.max(18, Math.min(maxRight, pctFromRight)) * 10) / 10;
        }
        const next = { leftPct: nextLeft, rightPct: nextRight };
        try {
          window.localStorage?.setItem('tdocut_workspace_cols', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
    };

    const onMove = (ev: MouseEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
  };

  // Track Controls & Timeline Toggles
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [audioLinked, setAudioLinked] = useState<boolean>(true);
  const [trackLocks, setTrackLocks] = useState<Record<number, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });
  const [trackHidden, setTrackHidden] = useState<Record<number, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });
  const [trackMuted, setTrackMuted] = useState<Record<number, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });
  const [soloTrackIdx, setSoloTrackIdx] = useState<number | null>(null);
  const effectiveTrackMuted = useMemo(
    () =>
      computeClipSoloEffectiveMutedTracks(
        trackMuted,
        soloTrackIdx,
        timelineTracks.map((t) => t.index)
      ),
    [trackMuted, soloTrackIdx, timelineTracks]
  );
  const sequenceDiagnostics = useMemo(() => computeSequenceDiagnostics(clips), [clips]);
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);

  // Range X..Y & Target Duration Đích(s)
  const [rangeStartIndex, setRangeStartIndex] = useState<number>(1);
  const [rangeEndIndex, setRangeEndIndex] = useState<number>(1);
  const [targetDurationSec, setTargetDurationSec] = useState<number>(0);

  // Global Adjustment Layer (Tab 8)
  const [globalAdjustments, setGlobalAdjustments] = useState<GlobalAdjustmentLayer>({
    enabled: true,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    sharpen: 0,
    warmth: 0,
    vignette: 0,
    lutName: 'None',
  });

  // Anti-Detect & Lách BQ States
  const [blurredPadding916, setBlurredPadding916] = useState<boolean>(false);
  const [antiDetect, setAntiDetect] = useState<AntiDetectConfig>({
    spoofIphoneMeta: true,
    injectMicroNoise: true,
    audioPitchShift: true,
    variantCount: 10,
    gpuEncoder: 'hevc_nvenc',
    crf: 18,
    preset: 'slow',
  });

  // Modals & Screen Recording
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [exportDimensionsOverride, setExportDimensionsOverride] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isMatrixModalOpen, setIsMatrixModalOpen] = useState<boolean>(false);
  const [isAiDirectorOpen, setIsAiDirectorOpen] = useState<boolean>(false);
  const [isSceneCutModalOpen, setIsSceneCutModalOpen] = useState<boolean>(false);
  const [cropModalClipId, setCropModalClipId] = useState<string | null>(null);
  const [isPreviewCropMode, setIsPreviewCropMode] = useState<boolean>(false);
  const [isRecordingMedia, setIsRecordingMedia] = useState<boolean>(false);
  const activeRecorderRef = useRef<MediaRecorder | null>(null);
  const [isRecordingVoiceover, setIsRecordingVoiceover] = useState<boolean>(false);
  const voiceoverRecorderRef = useRef<MediaRecorder | null>(null);
  const [mobileExportRes, setMobileExportRes] = useState<
    '480p' | '720p' | '1080p' | '2K' | '4K'
  >('1080p');

  // AI Captions & Prompt State
  const [bilingualSubtitles, setBilingualSubtitles] = useState<boolean>(false);
  const [bilingualTargetLang, setBilingualTargetLang] = useState<string>('en');
  const [ttsSourceTrack, setTtsSourceTrack] = useState<'primary' | 'bilingual'>('primary');
  const [ttsLang, setTtsLang] = useState<string>('vi');
  const [ttsGender, setTtsGender] = useState<'all' | 'male' | 'female'>('all');
  const [ttsPresetId, setTtsPresetId] = useState<string>('female_soft');
  const [ttsSyncMode, setTtsSyncMode] = useState<DubbingSyncMode>('fit');
  const [removeFillerWords, setRemoveFillerWords] = useState<boolean>(false);
  const [captionLanguage, setCaptionLanguage] = useState<string>('auto');
  const [captionEngineMode, setCaptionEngineMode] = useState<'auto' | 'local' | 'cloud' | 'live'>('auto');
  const [isGeneratingCaptions, setIsGeneratingCaptions] = useState<boolean>(false);
  const [captionProgressText, setCaptionProgressText] = useState<string>('');
  const [captionProgressPct, setCaptionProgressPct] = useState<number>(0);
  const [captionErrorText, setCaptionErrorText] = useState<string>('');
  const [isGeneratingTts, setIsGeneratingTts] = useState<boolean>(false);
  const [ttsProgress, setTtsProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });

  const resetAiDirectorSession = () => {
    setIsAiDirectorOpen(false);
  };

  useEffect(() => {
    if (activeView === 'home') {
      setIsAiDirectorOpen(false);
    }
  }, [activeView]);

  // Track indices reserved for stacked layers (V2/V3, A2/A3, T2/T3)
  const STACKED_OVERLAY_TRACK_INDICES = [3, 4, 5, 15, 16];
  const STACKED_AUDIO_TRACK_INDICES = [7, 13, 14, 17, 18];

  const resolveDynamicTrackKind = (
    idx: number,
    sample?: TimelineClip
  ): 'text' | 'overlay' | 'audio' | null => {
    if (idx === 0 || idx === 1 || idx === 2) return null;
    if (STACKED_AUDIO_TRACK_INDICES.includes(idx)) return 'audio';
    if (STACKED_OVERLAY_TRACK_INDICES.includes(idx)) return 'overlay';
    if (idx < 4) return null;
    if (sample) {
      if (sample.subtitleText !== undefined && !sample.stickerEmoji) return 'text';
      if (
        sample.mediaKind === 'audio' ||
        (Boolean(sample.waveformPeaks) && !sample.thumbnailUrl && !sample.mediaWidth)
      ) {
        return 'audio';
      }
      return 'overlay';
    }
    return idx >= 6 ? 'text' : 'overlay';
  };

  const buildDynamicTrackDef = (
    idx: number,
    kind: 'text' | 'overlay' | 'audio',
    existing: TimelineTrackDef[]
  ): TimelineTrackDef => {
    const sameKindCount = existing.filter((t) => t.kind === kind).length;
    let label: string;
    if (kind === 'text') {
      label = idx === 6 ? 'Phụ đề Song ngữ' : `Chữ T${sameKindCount + 1}`;
    } else if (kind === 'audio') {
      const slotPos = STACKED_AUDIO_TRACK_INDICES.indexOf(idx);
      const aNum = slotPos >= 0 ? slotPos + 2 : sameKindCount + 1;
      label = `Âm thanh A${aNum}`;
    } else {
      const slotPos = STACKED_OVERLAY_TRACK_INDICES.indexOf(idx);
      const vNum = slotPos >= 0 ? slotPos + 2 : sameKindCount + 2;
      label = idx === 3 ? 'Lớp phủ / PIP' : `Lớp video V${vNum}`;
    }
    return {
      id: idx,
      index: idx,
      name: label,
      label,
      type: kind,
      kind,
      heightPx: kind === 'text' ? 26 : kind === 'audio' ? 34 : idx === 3 ? 36 : 28,
    };
  };

  const ensureTracksForClips = (clipList: TimelineClip[]) => {
    setTimelineTracks((prev) => {
      const next = [...prev];
      let changed = false;
      const ensureTrack = (def: TimelineTrackDef) => {
        if (!next.some((t) => t.index === def.index)) {
          next.push(def);
          changed = true;
        }
      };
      for (const base of DEFAULT_TIMELINE_TRACKS) {
        ensureTrack(base);
      }
      const sortedIndices = Array.from(new Set(clipList.map((c) => c.trackIndex))).sort(
        (a, b) => a - b
      );
      for (const idx of sortedIndices) {
        if (idx === 0 || idx === 1 || idx === 2) continue;
        if (next.some((t) => t.index === idx)) continue;
        const sample = clipList.find((c) => c.trackIndex === idx);
        const kind = resolveDynamicTrackKind(idx, sample);
        if (!kind) continue;
        const def = buildDynamicTrackDef(idx, kind, next);
        if (idx === 6) {
          const idx2 = next.findIndex((t) => t.index === 2);
          if (idx2 >= 0) next.splice(idx2 + 1, 0, def);
          else next.unshift(def);
        } else if (kind === 'audio') {
          next.push(def);
        } else {
          next.unshift(def);
        }
        changed = true;
      }
      return changed ? next : prev;
    });
  };

  const writeTimelineDragPayload = (
    e: React.DragEvent<HTMLElement>,
    payload: TimelineDragPayload
  ) => {
    resourceDragSessionRef.current = null;
    setResourceMarqueeBox(null);
    setResourceTimelineDragGhost(null);
    const serialized = JSON.stringify(payload);
    e.dataTransfer.setData('application/x-tdocut-drag', serialized);
    e.dataTransfer.setData('application/json', serialized);
    e.dataTransfer.setData('text/plain', serialized);
    e.dataTransfer.effectAllowed = 'copyMove';
  };
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [mobileExternalToast, setMobileExternalToast] = useState<{ id: number; text: string } | null>(null);
  const [requestedMobileDrawer, setRequestedMobileDrawer] = useState<MobileDrawerType>(null);

  const panelDragCleanupRef = useRef<(() => void) | null>(null);
  const showToast = (msg: string) => {
    setStatusToast(msg);
    setMobileExternalToast({ id: Date.now(), text: msg });
    setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const serializeMediaCardsForMetadata = (cards: MediaCardItem[]): MediaCardItem[] =>
    cards
      .filter((card) => card.type !== 'folder' && !card.motifConfig)
      .slice(0, 80)
      .map((card) => ({
        id: card.id,
        name: card.name,
        duration: card.duration,
        timeLabel: card.timeLabel,
        type: card.type,
        added: card.added,
        gradient: card.gradient,
        mediaStorageKey: card.mediaStorageKey || `card_${card.id}`,
        mediaUrl: card.mediaUrl && card.mediaUrl.startsWith('data:') && card.mediaUrl.length <= 64 * 1024 ? card.mediaUrl : undefined,
        thumbnailUrl:
          card.thumbnailUrl && (!card.thumbnailUrl.startsWith('data:') || card.thumbnailUrl.length <= 48 * 1024)
            ? card.thumbnailUrl
            : undefined,
        mediaKind: card.mediaKind,
        mediaWidth: card.mediaWidth,
        mediaHeight: card.mediaHeight,
        nativeAspectRatio: card.nativeAspectRatio,
        fileSizeBytes: card.fileSizeBytes,
      }));

  const buildRestoredMediaCards = async (
    restoredClips: TimelineClip[],
    savedMetaCards: MediaCardItem[] = []
  ): Promise<MediaCardItem[]> => {
    const cards: MediaCardItem[] = [];
    const seenCardKeys = new Set<string>();
    const activeCardIds = new Set<string>();

    for (const c of restoredClips) {
      if (c.subtitleText || c.stickerEmoji || c.motifConfig || c.vfx3dConfig) continue;
      const cAny = c as TimelineClip & { mediaCardId?: string };
      if (!c.mediaUrl && !cAny.mediaStorageKey && !c.filePath) continue;
      if (cAny.mediaCardId) activeCardIds.add(cAny.mediaCardId);

      const dedupKey =
        cAny.mediaStorageKey ||
        cAny.mediaCardId ||
        `${c.name}:${c.fileSizeBytes || 0}:${c.mediaKind || ''}`;
      if (seenCardKeys.has(dedupKey)) continue;
      seenCardKeys.add(dedupKey);

      const metaCard = savedMetaCards.find(
        (m) =>
          (cAny.mediaCardId && m.id === cAny.mediaCardId) ||
          (cAny.mediaStorageKey && m.mediaStorageKey === cAny.mediaStorageKey)
      );
      const storageKey = cAny.mediaStorageKey || metaCard?.mediaStorageKey || `media_${c.id}`;
      const usableUrl = isUsableMediaUrl(c.mediaUrl, storageKey, [
        storageKey,
        `media_${c.id}`,
        cAny.mediaCardId ? `card_${cAny.mediaCardId}` : undefined,
      ])
        ? c.mediaUrl
        : undefined;

      cards.push({
        id: cAny.mediaCardId || metaCard?.id || `restored-${c.id}`,
        name: c.name,
        duration: c.sourceDuration || c.duration || metaCard?.duration || 5,
        timeLabel: formatTimecode(c.sourceDuration || c.duration || metaCard?.duration || 5).slice(3, 8),
        type: c.trackIndex === 1 || c.mediaKind === 'audio' ? 'audio' : 'video',
        mediaKind: c.mediaKind || metaCard?.mediaKind,
        added: true,
        gradient: metaCard?.gradient || 'linear-gradient(135deg, #00CAE0 0%, #0F172A 100%)',
        mediaUrl: usableUrl,
        mediaStorageKey: storageKey,
        thumbnailUrl: c.thumbnailUrl || metaCard?.thumbnailUrl,
        mediaWidth: c.mediaWidth || metaCard?.mediaWidth,
        mediaHeight: c.mediaHeight || metaCard?.mediaHeight,
        nativeAspectRatio: (c.nativeAspectRatio || metaCard?.nativeAspectRatio) as AspectRatioOption | undefined,
        fileSizeBytes: c.fileSizeBytes ?? metaCard?.fileSizeBytes,
      });
    }

    for (const m of savedMetaCards) {
      if (!m || m.type === 'folder' || m.motifConfig) continue;
      const dedupKey = m.mediaStorageKey || m.id || `${m.name}:${m.fileSizeBytes || 0}:${m.mediaKind || ''}`;
      if (activeCardIds.has(m.id) || seenCardKeys.has(dedupKey)) continue;
      seenCardKeys.add(dedupKey);
      let hydratedUrl = isUsableMediaUrl(m.mediaUrl, m.mediaStorageKey, [
        m.mediaStorageKey,
        `card_${m.id}`,
        `media_${m.id}`,
      ])
        ? m.mediaUrl
        : undefined;
      let resolvedKey = m.mediaStorageKey || `card_${m.id}`;
      if (!hydratedUrl) {
        const recovered = await restoreMediaBlobUrlByKeys([
          m.mediaStorageKey,
          `card_${m.id}`,
          `media_${m.id}`,
        ]).catch(() => null);
        if (recovered) {
          hydratedUrl = recovered.mediaUrl;
          resolvedKey = recovered.storageKey;
        }
      }
      cards.push({
        ...m,
        added: false,
        mediaStorageKey: resolvedKey,
        mediaUrl: hydratedUrl,
      });
    }

    return cards;
  };

  const applyHydratedCloudClips = (
    targetProjectId: string,
    hydratedClips: TimelineClip[],
    savedMetaCards: MediaCardItem[] = []
  ) => {
    if (!targetProjectId || activeProjectIdRef.current !== targetProjectId) return;
    const urlByClipId = new Map<string, { mediaUrl?: string; mediaStorageKey?: string }>();
    for (const hc of hydratedClips) {
      if (hc.mediaUrl) {
        urlByClipId.set(hc.id, { mediaUrl: hc.mediaUrl, mediaStorageKey: hc.mediaStorageKey });
      }
    }
    let nextMergedClips = clipsRef.current;
    if (urlByClipId.size > 0) {
      setClips((prev) => {
        let changed = false;
        const next = prev.map((c) => {
          const patch = urlByClipId.get(c.id);
          if (patch?.mediaUrl && patch.mediaUrl !== c.mediaUrl) {
            changed = true;
            return {
              ...c,
              mediaUrl: patch.mediaUrl,
              ...(patch.mediaStorageKey ? { mediaStorageKey: patch.mediaStorageKey } : {}),
            };
          }
          return c;
        });
        if (changed) {
          clipsRef.current = next;
          nextMergedClips = next;
          setMissingMediaClips(inspectMissingProjectMedia(next));
        }
        return changed ? next : prev;
      });
    }
    void buildRestoredMediaCards(nextMergedClips, savedMetaCards).then((rebuiltCards) => {
      if (activeProjectIdRef.current !== targetProjectId) return;
      if (rebuiltCards.length > 0) {
        setMediaCards(rebuiltCards);
      }
    });
  };

  const handleRelinkProjectMediaFiles = async (
    files: FileList | null,
    explicitTarget?: RelinkMediaOptions | null
  ) => {
    const activeTarget = explicitTarget ?? pendingRelinkTargetRef.current ?? undefined;
    pendingRelinkTargetRef.current = null;
    if (!files || files.length === 0) return;

    const currentClips = clipsRef.current;
    const { clips: relinkedClips, relinkedCount } = await relinkProjectMediaFiles(
      currentClips,
      files,
      {
        ...(activeTarget || {}),
        allowCompatibleFallback: true,
      }
    );

    const fileArr = Array.from(files);
    const updatedCardNames: string[] = [];
    let cardOnlyRelinkedCount = 0;

    // Build updated Media Pool cards (also handles unused missing cards not currently on timeline)
    const nextMediaCards: MediaCardItem[] = [];
    for (const card of mediaCards) {
      const matchedClip = relinkedClips.find((rc) => {
        const rcAny = rc as TimelineClip & { mediaCardId?: string; mediaStorageKey?: string };
        return (
          rcAny.mediaCardId === card.id ||
          (card.mediaStorageKey && rcAny.mediaStorageKey === card.mediaStorageKey) ||
          (rc.name === card.name && isUsableMediaUrl(rc.mediaUrl, rcAny.mediaStorageKey))
        );
      });
      if (matchedClip?.mediaUrl && isUsableMediaUrl(matchedClip.mediaUrl, matchedClip.mediaStorageKey)) {
        nextMediaCards.push({
          ...card,
          mediaUrl: matchedClip.mediaUrl,
          mediaStorageKey: matchedClip.mediaStorageKey || card.mediaStorageKey,
          fileSizeBytes: matchedClip.fileSizeBytes ?? card.fileSizeBytes,
        });
        continue;
      }

      const isTargetCard = Boolean(
        (activeTarget?.targetCardId && card.id === activeTarget.targetCardId) ||
          (activeTarget?.targetStorageKey && card.mediaStorageKey === activeTarget.targetStorageKey)
      );
      const isCardMissing = card.type !== 'folder' && !isUsableMediaUrl(card.mediaUrl, card.mediaStorageKey);
      if (isTargetCard || (!activeTarget && isCardMissing)) {
        const cleanCardName = card.name.toLowerCase().trim();
        const cardStem = cleanCardName.replace(/\.[^/.]+$/, '').trim();
        const matchedFile =
          fileArr.find((f) => f.name.toLowerCase().trim() === cleanCardName) ||
          (card.fileSizeBytes ? fileArr.find((f) => f.size === card.fileSizeBytes) : undefined) ||
          fileArr.find((f) => {
            const stem = f.name.replace(/\.[^/.]+$/, '').toLowerCase().trim();
            return Boolean(stem && (cleanCardName.includes(stem) || (cardStem.length >= 2 && stem.includes(cardStem))));
          }) ||
          (isTargetCard || mediaCards.filter((m) => m.type !== 'folder' && !isUsableMediaUrl(m.mediaUrl, m.mediaStorageKey)).length === 1
            ? fileArr.find((f) => {
                const mime = String(f.type || '').toLowerCase();
                if (card.type === 'audio') return mime.startsWith('audio/');
                if (card.mediaKind === 'image') return mime.startsWith('image/');
                return mime.startsWith('video/') || mime.startsWith('image/');
              })
            : undefined);

        if (matchedFile) {
          const freshUrl = URL.createObjectURL(matchedFile);
          registerObjectUrl(freshUrl);
          const nextKey = card.mediaStorageKey || `card_${card.id}_${Date.now().toString(36)}`;
          await persistSingleMediaBlob(nextKey, matchedFile, freshUrl);
          cardOnlyRelinkedCount++;
          updatedCardNames.push(card.name);
          nextMediaCards.push({
            ...card,
            mediaUrl: freshUrl,
            mediaStorageKey: nextKey,
            fileSizeBytes: matchedFile.size,
          });
          continue;
        }
      }

      nextMediaCards.push(card);
    }

    const totalRelinked = relinkedCount + cardOnlyRelinkedCount;
    if (totalRelinked > 0) {
      clipsRef.current = relinkedClips;
      setClips(relinkedClips);
      setMediaCards(nextMediaCards);
      setMissingMediaClips(inspectMissingProjectMedia(relinkedClips));

      const pid = activeProjectIdRef.current;
      if (pid) {
        const dur = computeActiveTimelineDurationSec(relinkedClips);
        const existingProj = subProjects.find((p) => p.id === pid);
        const updatedAtIso = new Date().toISOString();
        const savedPayload: StoredProject = {
          id: pid,
          name: projectName.trim() || existingProj?.name || 'Dự án 1',
          createdAt: existingProj?.createdAt || updatedAtIso,
          updatedAt: updatedAtIso,
          aspectRatio,
          durationSec: dur,
          clips: relinkedClips,
          metadata: {
            ...(existingProj?.metadata || {}),
            markers,
            mediaCards: serializeMediaCardsForMetadata(nextMediaCards),
          },
          version: 1,
        };
        setSubProjects((prev) =>
          prev.map((p) =>
            p.id === pid
              ? {
                  ...p,
                  clips: relinkedClips,
                  durationSec: dur,
                  updatedAt: updatedAtIso,
                  metadata: savedPayload.metadata,
                }
              : p
          )
        );
        void trackProjectSave(saveProject(savedPayload).then(() => refreshStorageStats())).catch(() => {});
      }

      showToast(
        language === 'en'
          ? `Relinked ${totalRelinked} media item(s)!`
          : `Đã liên kết lại ${totalRelinked} tệp media thành công!`
      );
    } else {
      showToast(
        language === 'en'
          ? 'Could not match selected file with missing media type.'
          : 'Không khớp định dạng tệp media đang thiếu. Hãy chọn đúng tệp video/âm thanh/ảnh gốc.'
      );
    }
  };

  const handleRemoveMissingProjectMedia = () => {
    const missingClipIdSet = new Set(missingMediaClips.map((m) => m.clipId));
    const currentClips = clipsRef.current;
    const nextClips = currentClips.filter((c) => {
      if (c.subtitleText !== undefined || c.motifConfig || c.vfx3dConfig || c.stickerEmoji) return true;
      if (missingClipIdSet.has(c.id)) return false;
      const cAny = c as TimelineClip & { mediaCardId?: string; mediaStorageKey?: string };
      if (
        (cAny.mediaStorageKey || c.filePath || String(c.mediaUrl || '').startsWith('blob:')) &&
        !isUsableMediaUrl(c.mediaUrl, cAny.mediaStorageKey || `media_${c.id}`, [
          cAny.mediaStorageKey,
          `media_${c.id}`,
          cAny.mediaCardId ? `card_${cAny.mediaCardId}` : undefined,
        ])
      ) {
        return false;
      }
      return true;
    });
    const packedClips = snapEnabled ? packTrackClipsContiguously(nextClips, 0) : nextClips;
    const nextCards = mediaCards.filter(
      (card) => card.type === 'folder' || isUsableMediaUrl(card.mediaUrl, card.mediaStorageKey)
    );

    if (previewMode === 'SOURCE' && sourcePreviewMedia && !isUsableMediaUrl(sourcePreviewMedia.mediaUrl)) {
      exitSourcePreview();
    }

    commitClips(packedClips);
    setMediaCards(nextCards);
    setMissingMediaClips([]);

    const pid = activeProjectIdRef.current;
    if (pid) {
      const dur = computeActiveTimelineDurationSec(packedClips);
      const existingProj = subProjects.find((p) => p.id === pid);
      const updatedAtIso = new Date().toISOString();
      const savedPayload: StoredProject = {
        id: pid,
        name: projectName.trim() || existingProj?.name || 'Dự án 1',
        createdAt: existingProj?.createdAt || updatedAtIso,
        updatedAt: updatedAtIso,
        aspectRatio,
        durationSec: dur,
        clips: packedClips,
        metadata: {
          ...(existingProj?.metadata || {}),
          markers,
          mediaCards: serializeMediaCardsForMetadata(nextCards),
        },
        version: 1,
      };
      setSubProjects((prev) =>
        prev.map((p) =>
          p.id === pid
            ? { ...p, clips: packedClips, durationSec: dur, updatedAt: updatedAtIso, metadata: savedPayload.metadata }
            : p
        )
      );
      void trackProjectSave(saveProject(savedPayload).then(() => refreshStorageStats())).catch(() => {});
    }

    showToast(
      language === 'en'
        ? 'Removed unlinked missing media from project.'
        : 'Đã xóa các tệp bị thiếu khỏi Tệp phương tiện & Timeline.'
    );
  };

  // Auto-assign a persistent project ID as soon as the user starts editing
  useEffect(() => {
    if (!activeProjectId && clips.length > 0) {
      const newId = `proj-${Date.now()}`;
      const existingNames = subProjects
        .filter((p) => !p.isDeletedInTrash)
        .map((p) => p.name);
      const rawTitle = projectName.trim();
      const resolved =
        rawTitle && !existingNames.some((n) => n.trim().toLowerCase() === rawTitle.toLowerCase())
          ? rawTitle
          : generateUniqueProjectName(existingNames, rawTitle || undefined, language);
      if (resolved !== projectName) {
        setProjectName(resolved);
      }
      setActiveProjectId(newId);
      setSubProjects((prev) => [
        {
          id: newId,
          name: resolved,
          createdAt: new Date().toISOString(),
          aspectRatio,
          clips,
        },
        ...prev,
      ]);
    }
  }, [activeProjectId, clips.length]);

  // Persist project changes to IndexedDB permanently
  useEffect(() => {
    if (!activeProjectId || !projectName.trim()) return;
    const timer = setTimeout(() => {
      const dur = computeActiveTimelineDurationSec(clips);
      const existingProj = subProjects.find((p) => p.id === activeProjectId);
      const createdAtIso = existingProj?.createdAt || new Date().toISOString();
      const updatedAtIso = new Date().toISOString();
      const serializedCards = serializeMediaCardsForMetadata(mediaCards);
      const nextMetadata = {
        ...(existingProj?.metadata || {}),
        markers,
        mediaCards: serializedCards,
      };
      void trackProjectSave(
        saveProject({
          id: activeProjectId,
          name: projectName,
          createdAt: createdAtIso,
          updatedAt: updatedAtIso,
          aspectRatio,
          durationSec: dur,
          thumbnailUrl: existingProj?.thumbnailUrl || coverDataUrl || undefined,
          clips,
          metadata: nextMetadata,
          version: 1,
        }).then(() => {
          setSubProjects((prev) => {
            const exists = prev.some((p) => p.id === activeProjectId);
            if (exists) {
              return prev.map((p) =>
                p.id === activeProjectId
                  ? {
                      ...p,
                      name: projectName,
                      aspectRatio,
                      clips,
                      durationSec: dur,
                      updatedAt: updatedAtIso,
                      metadata: nextMetadata,
                    }
                  : p
              );
            }
            return [
              {
                id: activeProjectId,
                name: projectName,
                createdAt: createdAtIso,
                updatedAt: updatedAtIso,
                aspectRatio,
                durationSec: dur,
                clips,
                metadata: nextMetadata,
              },
              ...prev,
            ];
          });
          void refreshStorageStats();
        })
      ).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [activeProjectId, projectName, aspectRatio, clips, markers, mediaCards]);

  useEffect(() => {
    void refreshStorageStats();
  }, [subProjects.length, clips.length, activeView]);

  const effectiveTimelineClips = clips;

  const cloneSnapshotData = <T,>(val: T): T => {
    try {
      if (typeof structuredClone === 'function') {
        return structuredClone(val);
      }
    } catch {
      // Fallback to JSON clone below
    }
    try {
      return JSON.parse(JSON.stringify(val)) as T;
    } catch {
      return val;
    }
  };

  const makeWorkspaceSnapshot = (overrideClips?: TimelineClip[]): WorkspaceSnapshot => {
    const sourceClips = overrideClips ?? clipsRef.current;
    return {
      clips: cloneSnapshotData(sourceClips),
      tracks: cloneSnapshotData(timelineTracks),
      trackLocks: { ...trackLocks },
      trackHidden: { ...trackHidden },
      trackMuted: { ...trackMuted },
      aspectRatio,
      globalAdjustments: cloneSnapshotData(globalAdjustments),
      antiDetect: cloneSnapshotData(antiDetect),
      blurredPadding916,
      projectColorSpace,
      markers: cloneSnapshotData(markers),
      mediaCards: cloneSnapshotData(mediaCards),
      selectedClipId,
      selectedClipIds: [...selectedClipIds],
    };
  };

  const rehydrateSnapshotMediaBlobs = (snapClips: TimelineClip[], snapCards: MediaCardItem[]) => {
    const keys = new Set<string>();
    for (const c of snapClips) {
      if (c.mediaStorageKey && (!c.mediaUrl || (c.mediaUrl.startsWith('blob:') && !isTrackedObjectUrl(c.mediaUrl)))) {
        keys.add(c.mediaStorageKey);
      }
    }
    for (const m of snapCards) {
      if (m.mediaStorageKey && (!m.mediaUrl || (m.mediaUrl.startsWith('blob:') && !isTrackedObjectUrl(m.mediaUrl)))) {
        keys.add(m.mediaStorageKey);
      }
    }
    if (keys.size === 0) return;
    void Promise.all(
      Array.from(keys).map(async (k) => {
        const hit = await restoreMediaBlobUrlByKeys([k]).catch(() => null);
        return hit?.mediaUrl ? ([k, hit.mediaUrl] as const) : null;
      })
    )
      .then((entries) => {
        const restoredMap = new Map<string, string>();
        for (const entry of entries) {
          if (entry) {
            registerObjectUrl(entry[1]);
            restoredMap.set(entry[0], entry[1]);
          }
        }
        if (restoredMap.size === 0) return;
        setClips((cur) => {
          let changed = false;
          const next = cur.map((c) => {
            if (!c.mediaStorageKey) return c;
            const fresh = restoredMap.get(c.mediaStorageKey);
            if (!fresh || fresh === c.mediaUrl) return c;
            if (!c.mediaUrl || (c.mediaUrl.startsWith('blob:') && !isTrackedObjectUrl(c.mediaUrl))) {
              changed = true;
              return { ...c, mediaUrl: fresh };
            }
            return c;
          });
          if (changed) clipsRef.current = next;
          return changed ? next : cur;
        });
        setMediaCards((cur) => {
          let changed = false;
          const next = cur.map((m) => {
            if (!m.mediaStorageKey) return m;
            const fresh = restoredMap.get(m.mediaStorageKey);
            if (!fresh || fresh === m.mediaUrl) return m;
            if (!m.mediaUrl || (m.mediaUrl.startsWith('blob:') && !isTrackedObjectUrl(m.mediaUrl))) {
              changed = true;
              return { ...m, mediaUrl: fresh };
            }
            return m;
          });
          return changed ? next : cur;
        });
      })
      .catch(() => {});
  };

  // Helper to push current workspace state into Undo history (coalesces continuous slider/drag ticks on the same commitKey)
  const pushUndoSnapshot = (overrideClips?: TimelineClip[], commitKey?: string) => {
    const now = Date.now();
    if (
      commitKey &&
      shouldCoalesceUndoCommit(
        lastUndoCommitRef.current.key,
        lastUndoCommitRef.current.ts,
        commitKey,
        now,
        750
      )
    ) {
      lastUndoCommitRef.current.ts = now;
      return;
    }
    lastUndoCommitRef.current = { key: commitKey ?? null, ts: now };
    const snap = makeWorkspaceSnapshot(overrideClips);
    setHistoryPast((h) => [...h.slice(-39), snap]);
    setHistoryFuture([]);
  };

  // Helper to commit clip changes with Undo/Redo history (pure updater outside React state callbacks)
  const commitClips = (
    updater: TimelineClip[] | ((prev: TimelineClip[]) => TimelineClip[]),
    commitKey?: string
  ) => {
    const now = Date.now();
    const isActiveResizeDrag = Boolean(
      dragSessionInitialClipsRef.current !== null && commitKey?.includes(':resize:')
    );
    const shouldCoalesce = Boolean(
      isActiveResizeDrag ||
        (commitKey &&
          shouldCoalesceUndoCommit(
            lastUndoCommitRef.current.key,
            lastUndoCommitRef.current.ts,
            commitKey,
            now,
            750
          ))
    );
    lastUndoCommitRef.current = { key: commitKey ?? null, ts: now };

    const prevClips = clipsRef.current;
    if (!shouldCoalesce) {
      const snap = makeWorkspaceSnapshot(prevClips);
      setHistoryPast((h) => [...h.slice(-39), snap]);
      setHistoryFuture([]);
    }

    const next = typeof updater === 'function' ? updater(prevClips) : updater;
    clipsRef.current = next;
    setClips(next);
    const activeTrackIndices = new Set(next.map((c) => c.trackIndex));
    setTimelineTracks((prevTracks) => {
      const pruned = prevTracks.filter(
        (tr) => tr.index <= 3 || Boolean(tr.userCreated) || activeTrackIndices.has(tr.index)
      );
      return pruned.length === prevTracks.length ? prevTracks : pruned;
    });
  };

  // Add a new Layer/Track to Timeline (Recorded in Undo History so Ctrl+Z undoes it)
  const handleAddTrackLayer = (kind: 'overlay' | 'text' | 'audio' = 'overlay') => {
    pushUndoSnapshot();
    const nextIndex =
      timelineTracks.reduce((max, t) => Math.max(max, t.index), 3) + 1;
    const labelStr =
      kind === 'text'
        ? `Văn bản #${nextIndex}`
        : kind === 'audio'
        ? `Âm thanh #${nextIndex}`
        : `Lớp phủ / PIP #${nextIndex - 2}`;
    const newTrack: TimelineTrackDef = {
      id: nextIndex,
      index: nextIndex,
      name: labelStr,
      label: labelStr,
      type: kind,
      kind,
      heightPx: 26,
      userCreated: true,
    };
    setTimelineTracks((prev) =>
      kind === 'audio' ? [...prev, newTrack] : [newTrack, ...prev]
    );
  };

  // Delete a custom Layer/Track from Timeline (Recorded in Undo History)
  const handleDeleteTrackLayer = (trackIndex: number) => {
    if (trackIndex < 4) return;
    pushUndoSnapshot();
    const remainingClips = clipsRef.current.filter((c) => c.trackIndex !== trackIndex);
    clipsRef.current = remainingClips;
    setTimelineTracks((prev) => prev.filter((t) => t.index !== trackIndex));
    setClips(remainingClips);
    showToast(`Đã xóa tầng Layer #${trackIndex} (Bấm Ctrl+Z để khôi phục)!`);
  };

  // Move Track Order Up/Down (Recorded in Undo History)
  const handleMoveTrackOrder = (trackIndex: number, direction: 'up' | 'down') => {
    pushUndoSnapshot();
    setTimelineTracks((prev) => {
      const pos = prev.findIndex((t) => t.index === trackIndex);
      if (pos === -1) return prev;
      const targetPos = direction === 'up' ? pos - 1 : pos + 1;
      if (targetPos < 0 || targetPos >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(pos, 1);
      copy.splice(targetPos, 0, moved);
      return copy;
    });
    showToast(
      direction === 'up'
        ? 'Đã di chuyển tầng Timeline lên trên (Ctrl+Z để hoàn tác)!'
        : 'Đã di chuyển tầng Timeline xuống dưới (Ctrl+Z để hoàn tác)!'
    );
  };

  // Drag-and-Drop any Resource or Attribute (single or batch) from Zone 1 onto Timeline Tracks or Clips
  const handleDropResourceOnTimeline = (
    payload: TimelineDragPayload,
    targetTrackIndex: number,
    dropTimeSec: number,
    targetClipId?: string
  ) => {
    const startSec = Number(Math.max(0, dropTimeSec).toFixed(2));
    const targetIds =
      targetClipId
        ? [targetClipId]
        : selectedClipIds.length > 0
        ? selectedClipIds
        : selectedClipId
        ? [selectedClipId]
        : [];

    if (payload.batchItems && payload.batchItems.length > 1) {
      const trackCursors = new Map<number, number>();
      const nextTrackCursor = (tIdx: number) => trackCursors.get(tIdx) ?? startSec;
      const advanceTrackCursor = (tIdx: number, dur: number) => {
        trackCursors.set(tIdx, Number((nextTrackCursor(tIdx) + dur).toFixed(3)));
      };
      const batchClips: TimelineClip[] = [];
      const batchIds: string[] = [];

      payload.batchItems.forEach((item, idx) => {
        if (item.kind === 'media') {
          const newId = `drop-batch-media-${Date.now()}-${idx}`;
          const rawDur = item.duration ?? defaultImageDuration;
          const dur = resolveMediaClipDuration(rawDur, defaultImageDuration);
          const trackToUse = item.mediaType === 'audio' ? 1 : targetTrackIndex;
          const itemStart = Number(nextTrackCursor(trackToUse).toFixed(2));
          const isImageBatch =
            item.mediaKind === 'image' ||
            Boolean(item.mediaUrl?.startsWith('data:image')) ||
            /\.(png|jpe?g|webp|gif|bmp|svg|avif)(?:[?#].*)?$/i.test(item.name || '');
          const inferredKind =
            item.mediaType === 'audio'
              ? 'audio'
              : isImageBatch
              ? 'image'
              : item.mediaKind;
          const itemMediaCardId = item.mediaCardId;
          batchIds.push(newId);
          batchClips.push({
            id: newId,
            name: item.name,
            filePath: `media://${item.name}`,
            mediaKind: inferredKind,
            mediaCardId: itemMediaCardId,
            ...(item.mediaStorageKey ? { mediaStorageKey: item.mediaStorageKey } : {}),
            ...(typeof item.fileSizeBytes === 'number' ? { fileSizeBytes: item.fileSizeBytes } : {}),
            trackIndex: trackToUse,
            startTime: itemStart,
            duration: dur,
            sourceDuration: isImageBatch ? undefined : dur,
            sourceIn: 0,
            speed: 1.0,
            volume: 100,
            flipH: false,
            cropRatio: 1.0,
            scale: 100,
            colorHex: item.colorHex || (item.mediaType === 'audio' ? '#164E63' : '#0D9488'),
            mediaUrl: item.mediaUrl,
            thumbnailUrl: item.thumbnailUrl,
            motifConfig: item.motifConfig,
            mediaWidth: item.mediaWidth,
            mediaHeight: item.mediaHeight,
            nativeAspectRatio: item.nativeAspectRatio,
            waveformPeaks: (item as TimelineDragPayload & { waveformPeaks?: number[] }).waveformPeaks,
          } as TimelineClip);
          advanceTrackCursor(trackToUse, dur);
        } else if (item.kind === 'audio_sfx') {
          const sfxItem = HYDRATED_SFX_LIBRARY.find((s) => s.id === item.sfxPresetId);
          const wavUrl =
            sfxItem?.mediaUrl ||
            (sfxItem ? webAudioEngine.generateSfxWavBlobUrl(sfxItem.id) : undefined);
          const newId = `drop-batch-sfx-${Date.now()}-${idx}`;
          const dur = item.duration || 2.0;
          const trackToUse = targetTrackIndex === 0 ? 1 : targetTrackIndex;
          const itemStart = Number(nextTrackCursor(trackToUse).toFixed(2));
          batchIds.push(newId);
          batchClips.push({
            id: newId,
            name: `SFX_${item.name}.wav`,
            filePath: `audio/SFX_${item.name}.wav`,
            trackIndex: trackToUse,
            startTime: itemStart,
            duration: dur,
            sourceDuration: dur,
            sourceIn: 0,
            speed: 1.0,
            volume: 110,
            flipH: false,
            cropRatio: 1.0,
            colorHex: '#0284C7',
            mediaUrl: wavUrl,
          });
          advanceTrackCursor(trackToUse, dur);
        } else if (item.kind === 'text') {
          const newId = `drop-batch-txt-${Date.now()}-${idx}`;
          const dur = item.duration || 4.0;
          const trackToUse =
            targetTrackIndex === 0 || targetTrackIndex === 1 ? 2 : targetTrackIndex;
          const itemStart = Number(nextTrackCursor(trackToUse).toFixed(2));
          batchIds.push(newId);
          batchClips.push({
            id: newId,
            name: item.subtitleText || item.name,
            filePath: '',
            trackIndex: trackToUse,
            startTime: itemStart,
            duration: dur,
            sourceIn: 0,
            speed: 1.0,
            volume: 100,
            flipH: false,
            cropRatio: 1.0,
            subtitleText: item.subtitleText || item.name,
            fontSize: 28,
            textColor: '#FFFFFF',
            textStrokeColor: '#000000',
            colorHex: '#A45A49',
          });
          advanceTrackCursor(trackToUse, dur);
        } else if (item.kind === 'sticker') {
          const newId = `drop-batch-stk-${Date.now()}-${idx}`;
          const dur = item.duration || 3.5;
          const preferredOverlay = STACKED_VIDEO_TRACK_CANDIDATES.includes(targetTrackIndex)
            ? targetTrackIndex
            : 3;
          const itemStart = Number(startSec.toFixed(2));
          const trackToUse = allocateNonOverlappingOverlayTrackIndex(
            [...clips, ...batchClips],
            itemStart,
            dur,
            preferredOverlay
          );
          const badgeMatch = findGraphicBadgeByIconOrText(item.stickerEmoji, item.name);
          batchIds.push(newId);
          batchClips.push({
            id: newId,
            name: item.name,
            filePath: '',
            trackIndex: trackToUse,
            startTime: itemStart,
            duration: dur,
            sourceIn: 0,
            speed: 1.0,
            volume: 100,
            flipH: false,
            cropRatio: 1.0,
            scale: 100,
            posX: idx === 0 ? 0 : (idx % 2 === 1 ? -120 : 120),
            posY: idx < 2 ? -35 : 45,
            stickerType: item.stickerType,
            stickerEmoji: item.stickerEmoji || '🔥',
            stickerText: item.stickerText ?? badgeMatch?.badgeText ?? '',
            stickerSubText: item.stickerSubText ?? badgeMatch?.badgeSubText ?? '',
            textColor: badgeMatch?.badgeColor,
            textBgColor: badgeMatch?.badgeBg,
            colorHex: '#6D28D9',
          });
        }
      });

      if (batchClips.length > 0) {
        ensureTracksForClips(batchClips);
        commitClips((prev) => {
          const updated = [...prev, ...batchClips];
          return snapEnabled && targetTrackIndex === 0
            ? packTrackClipsContiguously(updated, 0)
            : updated;
        });
        setSelectedClipIds(batchIds);
        setSelectedClipId(batchIds[0] ?? null);
        showToast(
          `Đã kéo thả hàng loạt ${batchClips.length} mục đã chọn vào Timeline tại ${startSec}s!`
        );
        return;
      }
    }

    if (payload.kind === 'media') {
      const newId = `drop-media-${Date.now()}`;
      const rawDur = payload.duration ?? defaultImageDuration;
      const dur = resolveMediaClipDuration(rawDur, defaultImageDuration);
      const trackToUse =
        payload.mediaType === 'audio'
          ? 1
          : targetTrackIndex === 0 || targetTrackIndex === 3 || targetTrackIndex >= 4
          ? targetTrackIndex
          : 0;
      const isImageDrop =
        payload.mediaKind === 'image' ||
        Boolean(payload.mediaUrl?.startsWith('data:image')) ||
        /\.(png|jpe?g|webp|gif|bmp|svg|avif)(?:[?#].*)?$/i.test(payload.name || '');
      const inferredKind =
        payload.mediaType === 'audio'
          ? 'audio'
          : isImageDrop
          ? 'image'
          : payload.mediaKind;

      const payloadMediaCardId = (payload as TimelineDragPayload & { mediaCardId?: string }).mediaCardId;
      const newClip: TimelineClip = {
        id: newId,
        name: payload.name,
        filePath: `media/${payload.name}`,
        mediaKind: inferredKind,
        mediaCardId: payloadMediaCardId,
        ...(payload.mediaStorageKey ? { mediaStorageKey: payload.mediaStorageKey } : {}),
        ...(typeof payload.fileSizeBytes === 'number' ? { fileSizeBytes: payload.fileSizeBytes } : {}),
        trackIndex: trackToUse,
        startTime: startSec,
        duration: dur,
        sourceDuration: isImageDrop ? undefined : dur,
        sourceIn: 0,
        speed: 1.0,
        volume: 100,
        flipH: false,
        cropRatio: 1.0,
        scale: 100,
        colorHex: payload.colorHex || (payload.mediaType === 'audio' ? '#164E63' : '#0D9488'),
        mediaUrl: payload.mediaUrl,
        thumbnailUrl: payload.thumbnailUrl,
        motifConfig: payload.motifConfig,
        mediaWidth: payload.mediaWidth,
        mediaHeight: payload.mediaHeight,
        nativeAspectRatio: payload.nativeAspectRatio,
        waveformPeaks: (payload as TimelineDragPayload & { waveformPeaks?: number[] }).waveformPeaks,
      } as TimelineClip;
      commitClips((prev) => {
        const updated = [...prev, newClip];
        return snapEnabled && trackToUse === 0
          ? packTrackClipsContiguously(updated, 0)
          : updated;
      });
      if (!isMobile) {
        setSelectedClipId(newId);
        setSelectedClipIds([newId]);
      } else {
        setSelectedClipId(null);
        setSelectedClipIds([]);
      }
      return;
    }

    if (payload.kind === 'audio_sfx' || payload.kind === 'audio') {
      const sfxItem = HYDRATED_SFX_LIBRARY.find((s) => s.id === payload.sfxPresetId);
      const wavUrl =
        sfxItem?.mediaUrl ||
        (sfxItem ? webAudioEngine.generateSfxWavBlobUrl(sfxItem.id) : payload.mediaUrl);
      if (sfxItem) webAudioEngine.playSfx(sfxItem.id, 0.7);
      const newId = `drop-sfx-${Date.now()}`;
      commitClips((prev) => [
        ...prev,
        {
          id: newId,
          name: sfxItem?.isRealAudio ? `${payload.name}.mp3` : `SFX_${payload.name}`,
          filePath: wavUrl || `media://audio/${payload.name}`,
          trackIndex: targetTrackIndex === 0 ? 1 : targetTrackIndex,
          startTime: startSec,
          duration: payload.duration || 2.0,
          sourceIn: 0,
          sourceDuration: payload.duration || 2.0,
          speed: 1.0,
          volume: 110,
          flipH: false,
          cropRatio: 1.0,
          colorHex: '#0284C7',
          mediaUrl: wavUrl,
        },
      ]);
      setSelectedClipId(newId);
      setSelectedClipIds([newId]);
      return;
    }

    if (payload.kind === 'vfx3d' && payload.vfx3dConfig) {
      const newId = `drop-vfx3d-${Date.now()}`;
      const trackToUse = targetTrackIndex >= 3 ? targetTrackIndex : 4;
      setTimelineTracks((prev) => {
        if (prev.some((t) => t.index === trackToUse)) return prev;
        return [
          {
            id: trackToUse,
            index: trackToUse,
            name: 'VFX 3D / Lớp phủ',
            label: 'VFX 3D / Lớp phủ',
            type: 'overlay',
            kind: 'overlay',
            heightPx: 30,
          },
          ...prev,
        ];
      });
      const initialScale =
        payload.scale ?? getDefaultVfx3dTimelineScale(payload.vfx3dConfig.category);
      commitClips((prev) => [
        ...prev,
        createDefaultClip({
          id: newId,
          name: payload.name || `3D: ${payload.vfx3dConfig!.name}`,
          trackIndex: trackToUse,
          startTime: startSec,
          duration: payload.duration || 4.0,
          scale: initialScale,
          scaleX: initialScale,
          scaleY: initialScale,
          cropRatio: Number((initialScale / 100).toFixed(2)),
          colorHex: payload.colorHex || '#0891B2',
          thumbnailUrl: payload.thumbnailUrl,
          vfx3dConfig: payload.vfx3dConfig,
        }),
      ]);
      setSelectedClipId(newId);
      setSelectedClipIds([newId]);
      setInspectorMode('clip');
      setInspectorTab('video');
      setVideoSubTab('basic');
      return;
    }

    if (payload.kind === 'motif' && payload.motifConfig) {
      const newId = `drop-motif-${Date.now()}`;
      commitClips((prev) => [
        ...prev,
        createDefaultClip({
          id: newId,
          name: payload.name || `Motif: ${payload.motifConfig!.title}`,
          trackIndex: targetTrackIndex === 0 || targetTrackIndex === 1 ? 4 : targetTrackIndex,
          startTime: startSec,
          duration: payload.duration || 4.5,
          colorHex: '#7C3AED',
          motifConfig: payload.motifConfig,
        }),
      ]);
      setSelectedClipId(newId);
      setSelectedClipIds([newId]);
      return;
    }

    if (payload.kind === 'text') {
      const newId = `drop-txt-${Date.now()}`;
      const textDur = payload.duration || 4.0;
      const preferredTrack = isTextTimelineTrackIndex(targetTrackIndex) ? targetTrackIndex : 2;
      const allocatedTrack = allocateNonOverlappingTextTrackIndex(
        clipsRef.current,
        startSec,
        textDur,
        preferredTrack
      );
      const newTextClip: TimelineClip = {
        id: newId,
        name: payload.subtitleText || payload.name,
        filePath: '',
        trackIndex: allocatedTrack,
        startTime: startSec,
        duration: textDur,
        sourceIn: 0,
        speed: 1.0,
        volume: 100,
        flipH: false,
        cropRatio: 1.0,
        subtitleText: payload.subtitleText || payload.name,
        fontSize:
          payload.fontSize || resolveDefaultTextFontSizeByAspectRatio(aspectRatio),
        textColor: payload.textColor || '#FFFFFF',
        textStrokeColor: payload.textStrokeColor || '#000000',
        ...(payload.textStrokeWidth !== undefined ? { textStrokeWidth: payload.textStrokeWidth } : {}),
        fontFamily: payload.fontFamily || '"Plus Jakarta Sans", sans-serif',
        textBold: payload.textBold !== undefined ? Boolean(payload.textBold) : false,
        ...(payload.textItalic !== undefined ? { textItalic: payload.textItalic } : {}),
        ...(payload.textShadow !== undefined ? { textShadow: payload.textShadow } : {}),
        ...(payload.textShadowColor ? { textShadowColor: payload.textShadowColor } : {}),
        ...(payload.textBgColor ? { textBgColor: payload.textBgColor } : {}),
        colorHex: '#A45A49',
      };
      ensureTracksForClips([newTextClip]);
      commitClips((prev) => {
        const finalTrack = allocateNonOverlappingTextTrackIndex(prev, startSec, textDur, preferredTrack);
        const placed = finalTrack === newTextClip.trackIndex ? newTextClip : { ...newTextClip, trackIndex: finalTrack };
        return [...prev, placed];
      });
      setSelectedClipId(newId);
      setSelectedClipIds([newId]);
      return;
    }

    if (payload.kind === 'sticker') {
      const newId = `drop-stk-${Date.now()}`;
      const preferredOverlay = STACKED_VIDEO_TRACK_CANDIDATES.includes(targetTrackIndex)
        ? targetTrackIndex
        : 3;
      const trackToUse = allocateNonOverlappingOverlayTrackIndex(
        clips,
        startSec,
        3.5,
        preferredOverlay
      );
      const overlappingStks = clips.filter(
        (c) =>
          Boolean(c.stickerEmoji) &&
          startSec < c.startTime + c.duration &&
          startSec + 3.5 > c.startTime
      ).length;
      const offsetPresets = [
        { x: 0, y: -35 },
        { x: -120, y: -35 },
        { x: 120, y: -35 },
        { x: -120, y: 45 },
        { x: 120, y: 45 },
        { x: 0, y: 45 },
      ];
      const chosenOffset = offsetPresets[overlappingStks % offsetPresets.length];

      const badgeMatch = findGraphicBadgeByIconOrText(payload.stickerEmoji, payload.name);
      const newStkClip: TimelineClip = {
        id: newId,
        name: payload.name,
        filePath: '',
        trackIndex: trackToUse,
        startTime: startSec,
        duration: 3.5,
        sourceIn: 0,
        speed: 1.0,
        volume: 100,
        flipH: false,
        cropRatio: 1.0,
        scale: 100,
        posX: chosenOffset.x,
        posY: chosenOffset.y,
        stickerType: payload.stickerType || 'fire_trend',
        stickerEmoji: payload.stickerEmoji || '🔥',
        stickerText: payload.stickerText ?? badgeMatch?.badgeText ?? '',
        stickerSubText: payload.stickerSubText ?? badgeMatch?.badgeSubText ?? '',
        textColor: badgeMatch?.badgeColor,
        textBgColor: badgeMatch?.badgeBg,
        colorHex: '#6D28D9',
      };
      ensureTracksForClips([newStkClip]);
      commitClips((prev) => {
        const finalTrack = allocateNonOverlappingOverlayTrackIndex(
          prev,
          startSec,
          3.5,
          preferredOverlay
        );
        return [...prev, finalTrack === newStkClip.trackIndex ? newStkClip : { ...newStkClip, trackIndex: finalTrack }];
      });
      setSelectedClipId(newId);
      setSelectedClipIds([newId]);
      setPlayheadSec(startSec);
      setInspectorMode('clip');
      setInspectorTab('video');
      return;
    }

    if (payload.kind === 'effect' && payload.visualEffect) {
      const videoClips = clips.filter((c) => c.trackIndex === 0);
      const clipAtDrop =
        (targetClipId ? clips.find((c) => c.id === targetClipId) : undefined) ||
        videoClips.find((c) => startSec >= c.startTime && startSec <= c.startTime + c.duration) ||
        videoClips.find((c) => targetIds.includes(c.id)) ||
        videoClips[0];
      const chosenClipId = clipAtDrop?.id;

      commitClips((prev) => {
        const next = prev.map((c) =>
          (chosenClipId && c.id === chosenClipId) || (!chosenClipId && c.trackIndex === 0)
            ? { ...c, visualEffect: payload.visualEffect }
            : c
        );
        if (targetTrackIndex >= 3) {
          next.push({
            id: `drop-fx-${Date.now()}`,
            name: `FX: ${payload.name}`,
            filePath: '',
            trackIndex: targetTrackIndex,
            startTime: startSec,
            duration: payload.duration || 3.0,
            sourceIn: 0,
            speed: 1.0,
            volume: 100,
            flipH: false,
            cropRatio: 1.0,
            visualEffect: payload.visualEffect,
            colorHex: '#7C3AED',
          });
        }
        return next;
      });
      if (clipAtDrop) {
        setSelectedClipId(clipAtDrop.id);
        setSelectedClipIds([clipAtDrop.id]);
        if (playheadSec < clipAtDrop.startTime || playheadSec >= clipAtDrop.startTime + clipAtDrop.duration) {
          setPlayheadSec(Number((clipAtDrop.startTime + 0.2).toFixed(2)));
        }
      }
      return;
    }

    if (payload.kind === 'transition' && payload.transitionType) {
      const videoClips = clips
        .filter((c) => c.trackIndex === 0)
        .sort((a, b) => a.startTime - b.startTime);

      const targetClip = resolveTransitionTargetClip(videoClips, startSec, targetClipId);
      const chosenClipId = targetClip?.id;
      const transDur = payload.duration || 0.6;

      commitClips((prev) =>
        prev.map((c) =>
          (chosenClipId && c.id === chosenClipId) || (!chosenClipId && c.trackIndex === 0)
            ? {
                ...c,
                transitionType: payload.transitionType,
                transitionDuration: transDur,
              }
            : c
        )
      );

      if (targetClip) {
        setSelectedClipId(targetClip.id);
        setSelectedClipIds([targetClip.id]);
        setPlayheadSec(Number((targetClip.startTime + Math.min(0.2, transDur * 0.35)).toFixed(2)));
      }
      showToast(
        language === 'en'
          ? `Applied transition "${payload.name}" (${transDur}s) to cut joint!`
          : `Đã áp dụng chuyển cảnh "${payload.name}" (${transDur}s) vào điểm nối clip!`
      );
      return;
    }

    if (payload.kind === 'filter' && payload.filterPreset) {
      const videoClips = clips.filter((c) => c.trackIndex === 0);
      const clipAtDrop =
        (targetClipId ? clips.find((c) => c.id === targetClipId) : undefined) ||
        videoClips.find((c) => startSec >= c.startTime && startSec <= c.startTime + c.duration) ||
        videoClips.find((c) => targetIds.includes(c.id)) ||
        videoClips[0];
      const chosenClipId = clipAtDrop?.id;

      commitClips((prev) => {
        const next = prev.map((c) =>
          (chosenClipId && c.id === chosenClipId) || (!chosenClipId && c.trackIndex === 0)
            ? { ...c, filterPreset: payload.filterPreset }
            : c
        );
        if (targetTrackIndex >= 3) {
          next.push({
            id: `drop-lut-${Date.now()}`,
            name: `LUT: ${payload.name}`,
            filePath: '',
            trackIndex: targetTrackIndex,
            startTime: startSec,
            duration: payload.duration || 3.5,
            sourceIn: 0,
            speed: 1.0,
            volume: 100,
            flipH: false,
            cropRatio: 1.0,
            filterPreset: payload.filterPreset,
            colorHex: '#0D9488',
          });
        }
        return next;
      });
      if (clipAtDrop) {
        setSelectedClipId(clipAtDrop.id);
        setSelectedClipIds([clipAtDrop.id]);
        if (playheadSec < clipAtDrop.startTime || playheadSec >= clipAtDrop.startTime + clipAtDrop.duration) {
          setPlayheadSec(Number((clipAtDrop.startTime + 0.2).toFixed(2)));
        }
      }
      return;
    }

    if (payload.kind === 'adjust') {
      const newId = `drop-adj-${Date.now()}`;
      const trackToUse = targetTrackIndex === 0 ? 3 : targetTrackIndex;
      commitClips((prev) => [
        ...prev,
        {
          id: newId,
          name: `Adjustment: ${payload.name}`,
          filePath: '',
          trackIndex: trackToUse,
          startTime: startSec,
          duration: 5.0,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          colorHex: '#0E7490',
        },
      ]);
      setSelectedClipId(newId);
      setSelectedClipIds([newId]);
    }
  };

  const handleUndo = () => {
    if (historyPast.length === 0) {
      return;
    }
    lastUndoCommitRef.current = { key: null, ts: 0 };
    const previous = historyPast[historyPast.length - 1];
    const currentSnap = makeWorkspaceSnapshot();
    setHistoryPast((h) => h.slice(0, -1));
    setHistoryFuture((f) => [currentSnap, ...f]);
    const restoredClips = cloneSnapshotData(previous.clips);
    const restoredCards = cloneSnapshotData(previous.mediaCards);
    clipsRef.current = restoredClips;
    setClips(restoredClips);
    setTimelineTracks(cloneSnapshotData(previous.tracks));
    setTrackLocks({ ...previous.trackLocks });
    setTrackHidden({ ...previous.trackHidden });
    setTrackMuted({ ...previous.trackMuted });
    setAspectRatio(previous.aspectRatio);
    setGlobalAdjustments(cloneSnapshotData(previous.globalAdjustments));
    setAntiDetect(cloneSnapshotData(previous.antiDetect));
    setBlurredPadding916(previous.blurredPadding916);
    setProjectColorSpace(previous.projectColorSpace);
    setMarkers(cloneSnapshotData(previous.markers));
    setMediaCards(restoredCards);
    setSelectedClipId(previous.selectedClipId);
    setSelectedClipIds([...previous.selectedClipIds]);
    rehydrateSnapshotMediaBlobs(restoredClips, restoredCards);
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) {
      return;
    }
    lastUndoCommitRef.current = { key: null, ts: 0 };
    const next = historyFuture[0];
    const currentSnap = makeWorkspaceSnapshot();
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((h) => [...h, currentSnap]);
    const restoredClips = cloneSnapshotData(next.clips);
    const restoredCards = cloneSnapshotData(next.mediaCards);
    clipsRef.current = restoredClips;
    setClips(restoredClips);
    setTimelineTracks(cloneSnapshotData(next.tracks));
    setTrackLocks({ ...next.trackLocks });
    setTrackHidden({ ...next.trackHidden });
    setTrackMuted({ ...next.trackMuted });
    setAspectRatio(next.aspectRatio);
    setGlobalAdjustments(cloneSnapshotData(next.globalAdjustments));
    setAntiDetect(cloneSnapshotData(next.antiDetect));
    setBlurredPadding916(next.blurredPadding916);
    setProjectColorSpace(next.projectColorSpace);
    setMarkers(cloneSnapshotData(next.markers));
    setMediaCards(restoredCards);
    setSelectedClipId(next.selectedClipId);
    setSelectedClipIds([...next.selectedClipIds]);
    rehydrateSnapshotMediaBlobs(restoredClips, restoredCards);
  };

  // Copy / Cut / Paste / Duplicate / Split / Trim / Save / Disable / Group Clip Handlers
  const generateClipboardClipId = (sourceClip: ClipboardClipLike, index: number, suffix = 'paste') =>
    `${sourceClip.id}-${suffix}-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;

  const handleSaveCurrentProject = () => {
    const targetId = activeProjectIdRef.current || `proj-${Date.now()}`;
    if (!activeProjectIdRef.current) {
      setActiveProjectId(targetId);
    }
    const existingProj = subProjects.find((p) => p.id === targetId);
    const otherNames = subProjects
      .filter((p) => p.id !== targetId && !p.isDeletedInTrash)
      .map((p) => p.name);
    const trimmedName = projectName.trim();
    const resolvedName =
      trimmedName && !otherNames.some((n) => n.trim().toLowerCase() === trimmedName.toLowerCase())
        ? trimmedName
        : generateUniqueProjectName(otherNames, trimmedName || undefined, language);
    if (resolvedName !== projectName) setProjectName(resolvedName);
    const dur = computeActiveTimelineDurationSec(clipsRef.current);
    const updatedAtIso = new Date().toISOString();
    const savedPayload: StoredProject = {
      id: targetId,
      name: resolvedName,
      createdAt: existingProj?.createdAt || updatedAtIso,
      updatedAt: updatedAtIso,
      aspectRatio,
      durationSec: dur,
      thumbnailUrl: existingProj?.thumbnailUrl || coverDataUrl || undefined,
      clips: clipsRef.current,
      metadata: {
        ...(existingProj?.metadata || {}),
        markers,
        mediaCards: serializeMediaCardsForMetadata(mediaCards),
      },
      version: 1,
    };
    setSubProjects((prev) =>
      prev.some((p) => p.id === targetId)
        ? prev.map((p) => (p.id === targetId ? { ...p, ...savedPayload } : p))
        : [savedPayload, ...prev]
    );
    void trackProjectSave(saveProject(savedPayload).then(() => refreshStorageStats())).catch(() => {});
    showToast(
      language === 'en'
        ? `Saved project "${resolvedName}" (Ctrl+S)`
        : `Đã lưu dự án "${resolvedName}" (Ctrl+S)!`
    );
  };

  const handleCopySelectedClips = (fallbackClipId?: string) => {
    const targetIds = new Set(
      selectedClipIds.length > 0 && (!fallbackClipId || selectedClipIds.includes(fallbackClipId))
        ? selectedClipIds
        : fallbackClipId
        ? [fallbackClipId]
        : selectedClipId
        ? [selectedClipId]
        : []
    );
    const payload = copySelectedClipsToClipboard(
      clipsRef.current as unknown as ClipboardClipLike[],
      targetIds
    );
    if (payload.entries.length === 0) return;
    setClipboardClips(payload.entries.map((entry) => ({ ...(entry.clip as unknown as TimelineClip) })));
    showToast(
      language === 'en'
        ? `Copied ${payload.entries.length} clip(s) (Ctrl+C)`
        : `Đã sao chép ${payload.entries.length} clip (Ctrl+C)`
    );
  };

  const handleCutSelectedClips = (fallbackClipId?: string) => {
    const targetIds = new Set(
      selectedClipIds.length > 0 && (!fallbackClipId || selectedClipIds.includes(fallbackClipId))
        ? selectedClipIds
        : fallbackClipId
        ? [fallbackClipId]
        : selectedClipId
        ? [selectedClipId]
        : []
    );
    if (targetIds.size === 0) return;
    const current = clipsRef.current;
    const unlockedIds = new Set(
      current
        .filter((c) => targetIds.has(c.id) && !c.locked && !trackLocks[c.trackIndex])
        .map((c) => c.id)
    );
    if (unlockedIds.size === 0) {
      showToast(
        language === 'en'
          ? 'Selected clip or track is locked and cannot be cut.'
          : 'Clip hoặc rãnh đang khóa, không thể cắt!'
      );
      return;
    }
    const cutResult = cutSelectedClips(current as unknown as ClipboardClipLike[], unlockedIds, {
      rippleTrack0: snapEnabled,
      respectLocked: true,
    });
    if (cutResult.removedIds.length === 0) return;
    setClipboardClips(cutResult.clipboard.entries.map((entry) => ({ ...(entry.clip as unknown as TimelineClip) })));
    commitClips(cutResult.clips as unknown as TimelineClip[]);
    setSelectedClipId(null);
    setSelectedClipIds([]);
  };

  const handlePasteClipboardClips = (targetTimeSec?: number, targetTrackIndex?: number) => {
    if (clipboardClips.length === 0) {
      return;
    }
    const destStart = targetTimeSec !== undefined ? targetTimeSec : playheadSec;
    const payload = copySelectedClipsToClipboard(
      clipboardClips as unknown as ClipboardClipLike[],
      clipboardClips.map((c) => c.id)
    );
    for (const entry of payload.entries) {
      entry.clip.name = formatCopiedClipName(entry.clip.name);
    }
    const effectivePayload =
      targetTrackIndex !== undefined && payload.trackIndices.length === 1
        ? remapSingleTrackClipboard(payload, targetTrackIndex)
        : payload;

    const lockedTargetTracks = effectivePayload.trackIndices.filter((idx) => Boolean(trackLocks[idx]));
    if (lockedTargetTracks.length === effectivePayload.trackIndices.length) {
      showToast(
        language === 'en'
          ? 'Destination track is locked. Unlock the track before pasting.'
          : 'Rãnh đích đang bị khóa! Hãy mở khóa rãnh trước khi dán.'
      );
      return;
    }

    const pasteResult = pasteClipsAtPlayhead(
      clipsRef.current as unknown as ClipboardClipLike[],
      effectivePayload,
      destStart,
      {
        mode: 'insert',
        mainTrackIndex: 0,
        track0CollisionPolicy: 'ripple_shift',
        preventAllTrackOverlaps: true,
        generateClipId: generateClipboardClipId,
      }
    );
    if (pasteResult.pastedIds.length === 0) return;

    commitClips(pasteResult.clips as unknown as TimelineClip[]);
    setSelectedClipIds(pasteResult.pastedIds);
    setSelectedClipId(pasteResult.pastedIds[0] ?? null);
    setInspectorMode('clip');
    if (targetTimeSec === undefined && pasteResult.pastedClips.length > 0) {
      const nextEnd = Math.max(
        ...pasteResult.pastedClips.map((c) => Number((c.startTime + c.duration).toFixed(3)))
      );
      setPlayheadSec(nextEnd);
    }
  };

  const handleDuplicateSelectedClips = (fallbackClipId?: string, selectDuplicated = true) => {
    const requestedIds =
      selectedClipIds.length > 0 && (!fallbackClipId || selectedClipIds.includes(fallbackClipId))
        ? selectedClipIds
        : fallbackClipId
        ? [fallbackClipId]
        : selectedClipId
        ? [selectedClipId]
        : [];
    if (requestedIds.length === 0) return;

    const unlockedIds = clipsRef.current
      .filter((c) => requestedIds.includes(c.id) && !c.locked && !trackLocks[c.trackIndex])
      .map((c) => c.id);
    if (unlockedIds.length === 0) {
      showToast(
        language === 'en'
          ? 'Clip or track is locked and cannot be duplicated.'
          : 'Clip hoặc rãnh đang khóa, không thể nhân bản!'
      );
      return;
    }

    const dupResult = duplicateClipsWithoutOverlap(
      clipsRef.current as unknown as ClipboardClipLike[],
      unlockedIds,
      {
        mainTrackIndex: 0,
        generateClipId: generateClipboardClipId,
      }
    );
    if (dupResult.pastedIds.length === 0) return;
    commitClips(dupResult.clips as unknown as TimelineClip[]);
    if (selectDuplicated) {
      setSelectedClipIds(dupResult.pastedIds);
      setSelectedClipId(dupResult.pastedIds[0] ?? null);
      setInspectorMode('clip');
    }
  };

  const handleSplitAtTime = (
    timeSec: number,
    splitAllTracks = false,
    explicitClipId?: string
  ) => {
    const unlockedIds = new Set(
      clipsRef.current
        .filter((c) => !c.locked && !trackLocks[c.trackIndex])
        .map((c) => c.id)
    );
    if (unlockedIds.size === 0) {
      showToast(
        language === 'en'
          ? 'All target tracks/clips are locked.'
          : 'Các rãnh hoặc clip đang bị khóa, không thể tách!'
      );
      return;
    }

    let splitRes: ReturnType<typeof splitClipAtPlayhead>;
    if (splitAllTracks) {
      splitRes = splitClipAtPlayhead(clipsRef.current, timeSec, Array.from(unlockedIds));
    } else if (explicitClipId) {
      if (!unlockedIds.has(explicitClipId)) {
        showToast(
          language === 'en'
            ? 'This clip or track is locked.'
            : 'Clip hoặc rãnh này đang khóa, không thể tách!'
        );
        return;
      }
      splitRes = splitClipAtPlayhead(clipsRef.current, timeSec, explicitClipId);
    } else {
      const selectedUnlocked = (selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : [])
        .filter((id) => unlockedIds.has(id));
      splitRes =
        selectedUnlocked.length > 0
          ? splitClipAtPlayhead(clipsRef.current, timeSec, selectedUnlocked)
          : splitClipAtPlayhead(clipsRef.current, timeSec, Array.from(unlockedIds));

      // If selected clip(s) didn't straddle the playhead, split the primary unlocked clip under playhead instead of silently no-oping
      if (splitRes.splitCount === 0 && selectedUnlocked.length > 0) {
        const underUnlocked = clipsRef.current
          .filter(
            (c) =>
              unlockedIds.has(c.id) &&
              timeSec > c.startTime + 0.08 &&
              timeSec < c.startTime + c.duration - 0.08
          )
          .sort((a, b) => a.trackIndex - b.trackIndex);
        if (underUnlocked.length > 0) {
          splitRes = splitClipAtPlayhead(clipsRef.current, timeSec, underUnlocked[0].id);
        }
      }
    }

    if (splitRes.splitCount === 0) {
      showToast(
        language === 'en'
          ? 'Move the Playhead inside a clip (>0.08s from edges) to split.'
          : 'Đưa vạch Playhead vào giữa clip (cách mép >0.08s) để tách đôi!'
      );
      return;
    }

    commitClips(splitRes.clips);
  };

  const handleTrimClipEdgeToPlayhead = (side: 'left' | 'right') => {
    const unlockedIds = new Set(
      clipsRef.current
        .filter((c) => !c.locked && !trackLocks[c.trackIndex])
        .map((c) => c.id)
    );
    if (unlockedIds.size === 0) return;

    const selectedUnlocked = (selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : [])
      .filter((id) => unlockedIds.has(id));
    const straddlingSelected = selectedUnlocked.filter((id) => {
      const c = clipsRef.current.find((item) => item.id === id);
      return Boolean(c && playheadSec > c.startTime + 0.05 && playheadSec < c.startTime + c.duration - 0.05);
    });

    let targetIds = straddlingSelected;
    if (targetIds.length === 0) {
      const underUnlocked = clipsRef.current
        .filter(
          (c) =>
            unlockedIds.has(c.id) &&
            playheadSec > c.startTime + 0.05 &&
            playheadSec < c.startTime + c.duration - 0.05
        )
        .sort((a, b) => a.trackIndex - b.trackIndex);
      if (underUnlocked.length > 0) {
        targetIds = [underUnlocked[0].id];
      }
    }
    if (targetIds.length === 0) return;

    const nextClips =
      side === 'left'
        ? trimClipStartToPlayhead(clipsRef.current, playheadSec, targetIds, snapEnabled)
        : trimClipEndToPlayhead(clipsRef.current, playheadSec, targetIds, snapEnabled);
    commitClips(nextClips);
  };

  const handleFreezeFrameSafe = () => {
    const activeUnlockedV1 = clipsRef.current.find(
      (c) =>
        c.trackIndex === 0 &&
        !c.locked &&
        !trackLocks[0] &&
        playheadSec >= c.startTime &&
        playheadSec <= c.startTime + c.duration
    );
    if (!activeUnlockedV1) {
      showToast(
        language === 'en'
          ? 'Place Playhead over an unlocked main video clip to freeze frame.'
          : 'Đặt vạch Playhead lên clip Video chính (đã mở khóa) để đóng băng khung hình!'
      );
      return false;
    }
    commitClips((prev) => freezeFrameAtPlayhead(prev, playheadSec));
    return true;
  };

  const handleToggleDisableClip = (targetClipId?: string) => {
    const targetIds = new Set(
      selectedClipIds.length > 0 && (!targetClipId || selectedClipIds.includes(targetClipId))
        ? selectedClipIds
        : targetClipId
        ? [targetClipId]
        : selectedClipId
        ? [selectedClipId]
        : []
    );
    if (targetIds.size === 0) return;
    commitClips((prev) =>
      prev.map((c) => (targetIds.has(c.id) ? { ...c, disabled: !c.disabled } : c))
    );
  };

  const handleGroupSelectedClips = () => {
    const ids =
      selectedClipIds.length > 1
        ? selectedClipIds
        : clips.filter((c) => c.trackIndex === 0 || c.trackIndex === 1).slice(0, 2).map((c) => c.id);
    if (ids.length === 0) return;
    const gid = `grp-${Date.now()}`;
    const idSet = new Set(ids);
    commitClips((prev) => prev.map((c) => (idSet.has(c.id) ? { ...c, groupId: gid } : c)));
  };

  const handleUngroupSelectedClips = () => {
    const idSet = new Set(
      selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : []
    );
    const groupIdsToClear = new Set(
      clips.filter((c) => idSet.has(c.id) && c.groupId).map((c) => c.groupId as string)
    );
    commitClips((prev) =>
      prev.map((c) =>
        idSet.has(c.id) || (c.groupId && groupIdsToClear.has(c.groupId))
          ? { ...c, groupId: undefined }
          : c
      )
    );
  };

  // Smooth 60-FPS Hardware-Synced Playback Loop via requestAnimationFrame (Zero interval drift / lag)
  const maxPlaybackEndSec = useMemo(() => {
    const activeEnd = clips
      .filter((c) => !c.disabled)
      .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    return activeEnd > 0.2 ? Number(activeEnd.toFixed(3)) : 15;
  }, [clips]);

  const playheadSecRef = useRef<number>(playheadSec);
  playheadSecRef.current = playheadSec;
  const maxPlaybackEndSecRef = useRef<number>(maxPlaybackEndSec);
  maxPlaybackEndSecRef.current = maxPlaybackEndSec;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  const handleTogglePlay = () => {
    if (isPlayingRef.current) {
      isPlayingRef.current = false;
      setIsPlaying(false);
    } else {
      if (playheadSecRef.current >= maxPlaybackEndSecRef.current - 0.05) {
        playheadSecRef.current = 0;
        setPlayheadSec(0);
      }
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    let rawAccumMs = 0;
    let scaledAccumMs = 0;
    const stepThresholdMs = 1000 / 30; // 30 FPS timeline playhead state sync for smooth UI without excessive React re-renders

    const tick = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTs));
      lastTs = now;
      rawAccumMs += dt;
      scaledAccumMs += dt * monitorSpeedRef.current;
      if (rawAccumMs >= stepThresholdMs) {
        const deltaSec = scaledAccumMs / 1000;
        rawAccumMs = 0;
        scaledAccumMs = 0;
        const current = playheadSecRef.current;
        const next = current + deltaSec;
        const hasMarkLoop =
          loopRangeEnabled &&
          markInSec !== null &&
          markOutSec !== null &&
          markOutSec > markInSec + 0.1;

        if (hasMarkLoop) {
          const looped =
            next >= markOutSec || next < markInSec
              ? Number(markInSec.toFixed(3))
              : Number(next.toFixed(3));
          playheadSecRef.current = looped;
          setPlayheadSec(looped);
        } else if (loopRangeEnabled && next >= maxPlaybackEndSec) {
          playheadSecRef.current = 0;
          setPlayheadSec(0);
        } else if (!loopRangeEnabled && next >= maxPlaybackEndSec) {
          // Hold slightly before the exact end boundary so the preview canvas stays on the last frame
          const holdEnd = Math.max(0, Number((maxPlaybackEndSec - 0.02).toFixed(3)));
          playheadSecRef.current = holdEnd;
          setPlayheadSec(holdEnd);
          isPlayingRef.current = false;
          setIsPlaying(false);
          return;
        } else {
          const clampedNext = Number(next.toFixed(3));
          playheadSecRef.current = clampedNext;
          setPlayheadSec(clampedNext);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, maxPlaybackEndSec, loopRangeEnabled, markInSec, markOutSec]);

  // Unified Core Deletion for Media Cards (Tệp phương tiện) & Timeline Clips
  const handleDeleteMediaCardsAndClips = (
    explicitIds?: string[],
    removeCardWhenClipDeleted = false
  ) => {
    const combinedIds =
      explicitIds && explicitIds.length > 0
        ? explicitIds
        : [
            ...selectedResourceIds,
            ...selectedClipIds,
            ...(selectedClipId ? [selectedClipId] : []),
          ];
    const uniqueIds = Array.from(new Set(combinedIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const currentClips = clipsRef.current;
    const uniqueIdSet = new Set(uniqueIds);
    const directlyDeletedCardIds = new Set(
      mediaCards.filter((m) => uniqueIdSet.has(m.id)).map((m) => m.id)
    );
    const extraCardLinkedClipIds =
      directlyDeletedCardIds.size > 0
        ? currentClips
            .filter((c) => {
              const cid = (c as TimelineClip & { mediaCardId?: string }).mediaCardId;
              return Boolean(cid && directlyDeletedCardIds.has(cid));
            })
            .map((c) => c.id)
        : [];
    const expandedTargetIds = Array.from(new Set([...uniqueIds, ...extraCardLinkedClipIds]));

    const {
      remainingMediaCards,
      remainingClips,
      deletedCardCount,
      deletedClipCount,
    } = deleteMediaCardsAndLinkedClips(
      mediaCards,
      currentClips,
      expandedTargetIds,
      snapEnabled,
      removeCardWhenClipDeleted
    );

    if (deletedCardCount === 0 && deletedClipCount === 0) return;

    // Keep detached blob URLs alive during active editing session so Undo (Ctrl+Z) restores playable media/thumbnails
    if (previewMode === 'SOURCE' && sourcePreviewMedia?.mediaUrl) {
      const stillInCards = remainingMediaCards.some((m) => m.mediaUrl === sourcePreviewMedia.mediaUrl);
      const stillInClips = remainingClips.some((c) => c.mediaUrl === sourcePreviewMedia.mediaUrl);
      if (!stillInCards && !stillInClips) {
        exitSourcePreview();
      }
    }

    const remainingClipCardIds = new Set(
      remainingClips
        .map((c) => (c as TimelineClip & { mediaCardId?: string }).mediaCardId)
        .filter((v): v is string => Boolean(v))
    );
    const syncedMediaCards = remainingMediaCards.map((m) =>
      remainingClipCardIds.has(m.id) && !m.added ? { ...m, added: true } : m
    );

    setMediaCards(syncedMediaCards);
    commitClips(remainingClips);
    setMissingMediaClips(inspectMissingProjectMedia(remainingClips));

    if (remainingClips.length === 0) {
      setIsPlaying(false);
      setPlayheadSec(0);
    }

    setSelectedResourceIds([]);
    setSelectedClipId(null);
    setSelectedClipIds([]);
    setInspectorMode('project_details');

    if (deletedCardCount > 0 && deletedClipCount > 0) {
      showToast(
        language === 'en'
          ? `Deleted ${deletedCardCount} media file(s) & ${deletedClipCount} linked clip(s) from Timeline!`
          : `Đã xóa ${deletedCardCount} tệp phương tiện và ${deletedClipCount} clip liên kết trên Timeline!`
      );
    } else if (deletedCardCount > 0) {
      showToast(
        language === 'en'
          ? `Deleted ${deletedCardCount} media file(s) from Media Pool!`
          : `Đã xóa ${deletedCardCount} tệp khỏi kho Tệp phương tiện!`
      );
    } else {
      showToast(
        language === 'en'
          ? `Deleted ${deletedClipCount} clip(s) from Timeline!`
          : `Đã xóa ${deletedClipCount} clip khỏi Timeline!`
      );
    }
  };

  // Global Keyboard Shortcuts (NLE PC Standard) — bound once in capture phase via ref so 30fps playback never drops Spacebar
  const globalKeyDownHandlerRef = useRef<((e: KeyboardEvent) => void) | null>(null);
  globalKeyDownHandlerRef.current = (e: KeyboardEvent) => {
    if (activeView !== 'workstation' || Boolean(legalPage)) return;
    const targetEl = e.target as HTMLElement | null;
    const tag = targetEl?.tagName?.toLowerCase();
    const inputType = (targetEl as HTMLInputElement | null)?.type?.toLowerCase();
    const isTextTypingInput =
      Boolean(targetEl?.isContentEditable) ||
      Boolean(targetEl?.closest?.('[role="textbox"]')) ||
      tag === 'textarea' ||
      (tag === 'input' &&
        (inputType === 'text' ||
          inputType === 'search' ||
          inputType === 'url' ||
          inputType === 'password' ||
          inputType === 'email' ||
          inputType === 'tel' ||
          inputType === 'number'));

    const hasModalOpen =
      Boolean(document.querySelector('[role="dialog"]')) ||
      Boolean(authModalView) ||
      isExportModalOpen ||
      isSettingsModalOpen ||
      isSceneCutModalOpen ||
      isMatrixModalOpen ||
      isShortcutsModalOpen ||
      isAiDirectorOpen;

    const isCanvasZoomPanHover = Boolean(
      typeof document !== 'undefined' &&
        document.querySelector('[data-testid="preview-viewport-stage"][data-viewport-zoomed="true"]:hover')
    );

    if (
      e.code === 'Space' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !hasModalOpen &&
      !isCanvasZoomPanHover &&
      !isTextTypingInput &&
      tag !== 'select' &&
      inputType !== 'checkbox' &&
      inputType !== 'radio'
    ) {
      if (e.defaultPrevented) return;
      if (e.repeat) return;
      e.preventDefault();
      if (
        targetEl &&
        (tag === 'button' || inputType === 'range' || targetEl.getAttribute('role') === 'button')
      ) {
        targetEl.blur?.();
      }
      if (previewMode === 'SOURCE') exitSourcePreview();
      handleTogglePlay();
      return;
    }

    // Always allow Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z to undo/redo technical parameter changes even when a slider, number spinbutton, checkbox, or select dropdown has focus!
    if (!isTextTypingInput && !hasModalOpen) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyZ') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ') {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
        e.preventDefault();
        handleRedo();
        return;
      }
    }

    if (hasModalOpen) return;
    if (isTextTypingInput || tag === 'input' || tag === 'textarea' || tag === 'select' || targetEl?.isContentEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyN') {
        e.preventDefault();
        exitSourcePreview();
        const newId = `project_${Date.now()}`;
        const newName = generateUniqueProjectName(
          subProjects.map((p) => p.name),
          undefined,
          language
        );
        const newProj: StoredProject = {
          id: newId,
          name: newName,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          aspectRatio: 'original',
          durationSec: 0,
          clips: [],
          version: 1,
        };
        saveProject(newProj).then(() => refreshStorageStats()).catch(() => {});
        setActiveProjectId(newId);
        setProjectName(newName);
        setAspectRatio('original');
        setClips([]);
        setMediaCards([]);
        setMarkers([]);
        setHistoryPast([]);
        setHistoryFuture([]);
        setSelectedClipId(null);
        setSelectedClipIds([]);
        setSelectedResourceIds([]);
        setPlayheadSec(0);
        setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
        resetAiDirectorSession();
        setSubProjects((prev) => [newProj, ...prev.filter((p) => p.id !== newProj.id)]);
        setActiveView('workstation');
        showToast(
          language === 'en'
            ? `Created new project "${newName}"!`
            : `Đã tạo dự án mới "${newName}"!`
        );
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyE') {
        e.preventDefault();
        setIsExportModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyI') {
        e.preventDefault();
        mediaInputRef.current?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault();
        const targetClip = currentClip || clips[0];
        if (targetClip) {
          setClipboardAttrs(copyClipAttributes(targetClip));
          showToast(
            language === 'en'
              ? `Copied attributes from "${targetClip.name}" (Ctrl+Shift+C)`
              : `Đã sao chép thuộc tính của "${targetClip.name}" (Ctrl+Shift+C)`
          );
        }
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyV') {
        e.preventDefault();
        if (clipboardAttrs && (selectedClipId || selectedClipIds.length > 0)) {
          const targetSet = new Set(
            selectedClipIds.length > 0 ? selectedClipIds : selectedClipId ? [selectedClipId] : []
          );
          commitClips((prev) =>
            prev.map((c) => (targetSet.has(c.id) ? pasteClipAttributes(c, clipboardAttrs) : c))
          );
          showToast(
            language === 'en'
              ? 'Pasted clip attributes (Ctrl+Shift+V)'
              : 'Đã dán thuộc tính clip (Ctrl+Shift+V)'
          );
        }
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyS') {
        e.preventDefault();
        if (selectedClipId) {
          const targetClip = clipsRef.current.find((c) => c.id === selectedClipId);
          if (targetClip && (targetClip.locked || trackLocks[targetClip.trackIndex] || trackLocks[1])) {
            showToast(
              language === 'en'
                ? 'Unlock both the video and audio tracks before extracting audio.'
                : 'Hãy mở khóa rãnh Video & Âm thanh trước khi tách âm thanh!'
            );
            return;
          }
          commitClips((prev) => extractAudioFromVideoClip(prev, selectedClipId));
          showToast('Đã trích xuất âm thanh rời xuống Track Âm thanh (Ctrl+Shift+S)!');
        }
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyS') {
        e.preventDefault();
        handleSaveCurrentProject();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyC') {
        e.preventDefault();
        handleCopySelectedClips();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyX') {
        e.preventDefault();
        handleCutSelectedClips();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyV') {
        e.preventDefault();
        handlePasteClipboardClips();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyG') {
        e.preventDefault();
        handleUngroupSelectedClips();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyG') {
        e.preventDefault();
        handleGroupSelectedClips();
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
        e.preventDefault();
        const allResourceIds: string[] = [];
        if (resourcePaneRef.current) {
          const nodes =
            resourcePaneRef.current.querySelectorAll<HTMLElement>('[data-resource-id]');
          nodes.forEach((n) => {
            const rid = n.getAttribute('data-resource-id');
            if (rid) allResourceIds.push(rid);
          });
        }
        const syncResourceToClips =
          (topLeftCategory === 'media' && sidebarFolder === 'timeline') ||
          topLeftCategory === 'captions';
        const result = resolveZoneSelectAll(
          activeZoneFocus,
          allResourceIds,
          clips,
          trackLocks,
          syncResourceToClips
        );
        setSelectedResourceIds(result.selectedResourceIds);
        setSelectedClipIds(result.selectedClipIds);
        setSelectedClipId(result.selectedClipId);
        if (result.activeZone === 'resource_pool') {
          showToast(
            result.selectedResourceIds.length > 0
              ? `Đã chọn tất cả ${result.selectedResourceIds.length} mục trong khu vực Tệp / Tài nguyên (Ctrl+A)!`
              : 'Không có mục nào trong khu vực Tệp / Tài nguyên hiện tại để chọn!'
          );
        } else {
          if (result.selectedClipIds.length > 0) setInspectorMode('clip');
          showToast(
            `Đã chọn tất cả ${result.selectedClipIds.length} clip trong khu vực Timeline (Ctrl+A)!`
          );
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyV') {
        e.preventDefault();
        handleToggleDisableClip();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyP') {
        e.preventDefault();
        setSnapEnabled((s) => {
          const next = !s;
          if (next) {
            commitClips((prev) => packTrackClipsContiguously(prev, 0));
          }
          return next;
        });
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyN') {
        e.preventDefault();
        setAutoSnapEdge((n) => {
          const next = !n;
          showToast(
            next
              ? 'Đã BẬT Tự động bắt dính mép clip (Auto Snapping - Phím N)!'
              : 'Đã TẮT Tự động bắt dính mép clip (Phím N)!'
          );
          return next;
        });
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        setToolMode('select');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyB') {
        e.preventDefault();
        setToolMode((m) => (m === 'razor' ? 'select' : 'razor'));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.code === 'KeyC') {
        e.preventDefault();
        setToolMode((m) => (m === 'razor' ? 'select' : 'razor'));
      } else if (e.code === 'Escape') {
        e.preventDefault();
        setSelectedClipId(null);
        setSelectedClipIds([]);
        setSelectedResourceIds([]);
        setInspectorMode('project_details');
      } else if (e.altKey && e.code === 'KeyK') {
        e.preventDefault();
        handleToggleKeyframe('Biến đổi (Transform)');
      } else if (e.altKey && e.code === 'KeyG') {
        e.preventDefault();
        const targetIds = new Set(
          selectedClipIds.length > 0
            ? selectedClipIds
            : selectedClipId
            ? [selectedClipId]
            : []
        );
        if (targetIds.size > 0) {
          commitClips((prev) =>
            prev.map((c) =>
              targetIds.has(c.id)
                ? { ...c, isCompoundClip: !c.isCompoundClip, colorHex: '#4F46E5' }
                : c
            )
          );
        }
      } else if (e.code === 'KeyB' && (e.ctrlKey || e.metaKey) && e.shiftKey) {
        e.preventDefault();
        handleSplitAtTime(playheadSec, true);
      } else if (e.code === 'KeyB' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleSplitAtTime(playheadSec, false);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.shiftKey && e.code === 'KeyB') {
        e.preventDefault();
        if (handleFreezeFrameSafe()) {
          showToast('Đã đóng băng khung hình (Freeze Frame) tại Playhead!');
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        setPlayheadSec((s) => Math.max(0, Number((s - step / 30).toFixed(3))));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        setPlayheadSec((s) => Number((s + step / 30).toFixed(3)));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyJ') {
        e.preventDefault();
        setIsPlaying(false);
        setPlayheadSec((s) => Math.max(0, Number((s - 1).toFixed(2))));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyK') {
        e.preventDefault();
        if (previewMode === 'SOURCE') exitSourcePreview();
        handleTogglePlay();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyL') {
        e.preventDefault();
        setIsPlaying(false);
        setPlayheadSec((s) => Number((s + 1).toFixed(2)));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyQ') {
        e.preventDefault();
        handleTrimClipEdgeToPlayhead('left');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyW') {
        e.preventDefault();
        handleTrimClipEdgeToPlayhead('right');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyM') {
        e.preventDefault();
        const newMarker: TimelineMarker = {
          id: `mk-${Date.now()}`,
          timeSec: Number(playheadSec.toFixed(2)),
          label: `Dấu mốc ${markers.length + 1}`,
          color: '#00CAE0',
        };
        setMarkers((prev) => [...prev, newMarker]);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'BracketLeft') {
        if (markers.length > 0) {
          e.preventDefault();
          const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
          const prev = [...sorted].reverse().find((m) => m.timeSec < playheadSec - 0.05);
          setPlayheadSec((prev ?? sorted[sorted.length - 1]).timeSec);
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'BracketRight') {
        if (markers.length > 0) {
          e.preventDefault();
          const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
          const next = sorted.find((m) => m.timeSec > playheadSec + 0.05);
          setPlayheadSec((next ?? sorted[0]).timeSec);
        }
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyI') {
        e.preventDefault();
        const pt = Number(playheadSec.toFixed(2));
        setMarkInSec(pt);
        showToast(
          language === 'en'
            ? `TDOCUT: Set Mark In [I] at ${pt}s`
            : `TDOCUT: Đã đặt Điểm vào [In] tại ${pt}s (Phím I)`
        );
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyO') {
        e.preventDefault();
        const pt = Number(playheadSec.toFixed(2));
        setMarkOutSec(pt);
        showToast(
          language === 'en'
            ? `TDOCUT: Set Mark Out [O] at ${pt}s`
            : `TDOCUT: Đã đặt Điểm ra [Out] tại ${pt}s (Phím O)`
        );
      } else if (
        (e.code === 'Delete' || e.code === 'Backspace') &&
        (selectedClipIds.length > 0 || selectedClipId || selectedResourceIds.length > 0)
      ) {
        e.preventDefault();
        handleDeleteMediaCardsAndClips();
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'Equal' || e.code === 'NumpadAdd')) {
        e.preventDefault();
        setPixelsPerSecond((prev) => stepTimelineZoom(prev, 'in'));
      } else if ((e.ctrlKey || e.metaKey) && (e.code === 'Minus' || e.code === 'NumpadSubtract')) {
        e.preventDefault();
        setPixelsPerSecond((prev) => stepTimelineZoom(prev, 'out'));
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        e.preventDefault();
        setIsShortcutsModalOpen((s) => !s);
      }
  };

  useEffect(() => {
    void ensureStudioFontsLoaded();
    return () => {
      panelDragCleanupRef.current?.();
      panelDragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      globalKeyDownHandlerRef.current?.(e);
    };
    const onPointerClickBlurButton = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.('button, [role="button"], summary') as HTMLElement | null;
      if (!btn) return;
      requestAnimationFrame(() => {
        if (
          document.activeElement instanceof HTMLElement &&
          (document.activeElement === btn || btn.contains(document.activeElement))
        ) {
          document.activeElement.blur();
        }
      });
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    window.addEventListener('mouseup', onPointerClickBlurButton, true);
    return () => {
      window.removeEventListener('keydown', onGlobalKeyDown, true);
      window.removeEventListener('mouseup', onPointerClickBlurButton, true);
    };
  }, []);

  const activeClipsAtPlayhead = useMemo(() => {
    return clips.filter(
      (c) =>
        !c.disabled &&
        playheadSec >= c.startTime &&
        playheadSec < c.startTime + c.duration
    );
  }, [clips, playheadSec]);

  const activeVideoClip = useMemo(() => {
    const primary = effectiveTimelineClips.find(
      (c) =>
        !c.disabled &&
        c.trackIndex === 0 &&
        playheadSec >= c.startTime &&
        playheadSec < c.startTime + c.duration
    );
    if (primary) return primary;
    return effectiveTimelineClips.find(
      (c) =>
        !c.disabled &&
        !trackHidden[c.trackIndex] &&
        c.trackIndex !== 1 &&
        !isAudioTimelineClip(c) &&
        !timelineTracks.some((t) => t.index === c.trackIndex && t.kind === 'audio') &&
        Boolean(c.mediaUrl) &&
        !c.subtitleText &&
        !c.stickerEmoji &&
        playheadSec >= c.startTime &&
        playheadSec < c.startTime + c.duration
    );
  }, [effectiveTimelineClips, playheadSec, trackHidden, timelineTracks]);

  const sortedTrack0VideoClips = useMemo(
    () =>
      effectiveTimelineClips
        .filter((c) => !c.disabled && c.trackIndex === 0)
        .sort((a, b) => a.startTime - b.startTime),
    [effectiveTimelineClips]
  );

  const prevVideoClip = useMemo(() => {
    if (!activeVideoClip) return undefined;
    const idx = sortedTrack0VideoClips.findIndex((c) => c.id === activeVideoClip.id);
    if (idx > 0) {
      return sortedTrack0VideoClips[idx - 1];
    }
    return undefined;
  }, [sortedTrack0VideoClips, activeVideoClip]);

  const nextVideoClip = useMemo(() => {
    if (activeVideoClip) {
      const idx = sortedTrack0VideoClips.findIndex((c) => c.id === activeVideoClip.id);
      if (idx >= 0 && idx + 1 < sortedTrack0VideoClips.length) {
        return sortedTrack0VideoClips[idx + 1];
      }
    }
    return sortedTrack0VideoClips.find((c) => c.startTime > playheadSec);
  }, [sortedTrack0VideoClips, activeVideoClip, playheadSec]);

  const activeOverlayClip = useMemo(
    () =>
      effectiveTimelineClips.find((c) => {
        const tKind = timelineTracks.find((t) => t.index === c.trackIndex)?.kind;
        if (tKind === 'audio' || c.trackIndex === 7 || c.id.startsWith('tts-aud-')) return false;
        if (/\.(mp3|wav|m4a|aac|ogg|opus)$/i.test(c.filePath || c.name || '')) return false;
        if (c.motifConfig || c.vfx3dConfig) return false;
        const hasRenderableMedia =
          Boolean(c.mediaUrl) || Boolean(c.mediaStorageKey) || Boolean(c.mediaWidth);
        if (!hasRenderableMedia) return false;
        return (
          !c.disabled &&
          c.trackIndex >= 3 &&
          !c.subtitleText &&
          !c.stickerEmoji &&
          !(
            !c.mediaUrl &&
            (Boolean(c.visualEffect && c.visualEffect !== 'none') ||
              Boolean(c.filterPreset && c.filterPreset !== 'none') ||
              c.name.startsWith('Adjustment:') ||
              c.name.startsWith('FX:') ||
              c.name.startsWith('LUT:'))
          ) &&
          playheadSec >= c.startTime &&
          playheadSec < c.startTime + c.duration
        );
      }),
    [effectiveTimelineClips, playheadSec, timelineTracks]
  );

  const activeSubtitleClip = useMemo(
    () =>
      effectiveTimelineClips.find(
        (c) =>
          !c.disabled &&
          (Boolean(c.subtitleText) ||
            ((c.trackIndex === 2 || c.trackIndex === 6) &&
              !c.stickerEmoji &&
              (!c.stickerType || c.stickerType === 'none'))) &&
          playheadSec >= c.startTime &&
          playheadSec < c.startTime + c.duration
      ),
    [effectiveTimelineClips, playheadSec]
  );

  const activeAudioClip = useMemo(
    () =>
      effectiveTimelineClips.find(
        (c) =>
          !c.disabled &&
          c.trackIndex === 1 &&
          playheadSec >= c.startTime &&
          playheadSec < c.startTime + c.duration
      ),
    [effectiveTimelineClips, playheadSec]
  );

  const currentClip = useMemo(
    () =>
      effectiveTimelineClips.find((c) => c.id === selectedClipId) ||
      activeOverlayClip ||
      activeVideoClip ||
      effectiveTimelineClips[0],
    [effectiveTimelineClips, selectedClipId, activeOverlayClip, activeVideoClip]
  );

  const cropModalClip = useMemo(
    () => (cropModalClipId ? effectiveTimelineClips.find((c) => c.id === cropModalClipId) ?? null : null),
    [effectiveTimelineClips, cropModalClipId]
  );

  const handleAddOverlayClip = () => {
    overlayInputRef.current?.click();
  };

  const totalTimelineDuration = useMemo(() => {
    const activeDur = computeActiveTimelineDurationSec(clips);
    if (activeDur > 0 || clips.length === 0) return activeDur;
    return Number(
      clips.reduce((acc, c) => Math.max(acc, (c.startTime || 0) + (c.duration || 0)), 0).toFixed(2)
    );
  }, [clips]);

  const patchCurrentClip = (patch: Partial<TimelineClip>, commitKey?: string) => {
    if (!currentClip) return;
    const targetId = currentClip.id;
    commitClips((prev) => prev.map((c) => (c.id === targetId ? { ...c, ...patch } : c)), commitKey);
  };

  const applyTextAnimationToAll = (patch: Partial<TimelineClip>) => {
    const count = clips.filter((c) => c.subtitleText && !c.locked).length;
    commitClips((prev) => prev.map((c) => (c.subtitleText && !c.locked ? { ...c, ...patch } : c)));
    showToast(
      language === 'en' ? `Applied to ${count} captions` : `Đã áp dụng cho ${count} phụ đề`
    );
  };

  const updateSelectedClipProp = <K extends keyof TimelineClip>(
    prop: K,
    val: TimelineClip[K]
  ) => {
    if (!currentClip) return;
    const commitKey = `clip:${currentClip.id}:${String(prop)}`;
    const keyframeableProps = new Set<KeyframeableClipProperty>([
      'scale',
      'posX',
      'posY',
      'rotation',
      'opacity',
      'volume',
    ]);
    let touchedTrack0Duration = false;
    commitClips((prev) => {
      const mapped = prev.map((c) => {
        if (c.id !== currentClip.id) return c;
        let nextClip: TimelineClip;
        if (prop === 'speed') {
          const newSpeed = Math.max(0.25, Math.min(4.0, Number(val)));
          const rawLen = c.duration * (c.speed || 1);
          nextClip = {
            ...c,
            speed: newSpeed,
            duration: Number(Math.max(0.4, rawLen / newSpeed).toFixed(2)),
          };
          if (c.trackIndex === 0) touchedTrack0Duration = true;
        } else if (prop === 'speedCurve' || prop === 'speedCurvePreset') {
          const nextPreset = (val as SpeedCurvePreset) || 'none';
          const nextDur = computeSpeedCurveClipDuration(c, nextPreset);
          nextClip = {
            ...c,
            speedCurve: nextPreset,
            speedCurvePreset: nextPreset,
            speedCurveRange: undefined,
            duration: nextDur,
          };
          if (c.trackIndex === 0) touchedTrack0Duration = true;
        } else if (prop === 'scale') {
          const newScale = Number(val);
          nextClip = {
            ...c,
            scale: newScale,
            ...(c.uniformScale !== false ? { scaleX: newScale, scaleY: newScale } : {}),
            cropRatio: Number((newScale / 100).toFixed(2)),
          };
        } else if (prop === 'faceBrighten' || prop === 'retouchBrighten') {
          nextClip = { ...c, faceBrighten: Number(val), retouchBrighten: Number(val) };
        } else if (prop === 'whiteTeeth' || prop === 'retouchWhiteTeeth') {
          nextClip = { ...c, whiteTeeth: Number(val), retouchWhiteTeeth: Number(val) };
        } else if (prop === 'faceSlim' || prop === 'retouchVLine') {
          nextClip = { ...c, faceSlim: Number(val), retouchVLine: Number(val) };
        } else if (prop === 'bodySlim' || prop === 'retouchSlimBody') {
          nextClip = { ...c, bodySlim: Number(val), retouchSlimBody: Number(val) };
        } else if (prop === 'loudnessNormalize' || prop === 'normalizeLoudness') {
          const nextNorm = Boolean(val);
          nextClip = {
            ...c,
            loudnessNormalize: nextNorm,
            normalizeLoudness: nextNorm,
          };
        } else {
          nextClip = { ...c, [prop]: val };
        }
        if (keyframeableProps.has(prop as KeyframeableClipProperty) && nextClip.keyframes?.length) {
          nextClip = upsertKeyframePropertyAtTime(
            nextClip,
            prop as KeyframeableClipProperty,
            Number(val),
            playheadSec
          );
        }
        return nextClip;
      });
      return touchedTrack0Duration ? packTrackClipsContiguously(mapped, 0) : mapped;
    }, commitKey);
  };

  // Toggle Keyframe Diamond (◇) on Current Clip at Playhead
  const handleToggleKeyframe = (
    propertyLabel: string
  ) => {
    if (!currentClip) return;
    commitClips((prev) =>
      prev.map((c) => (c.id === currentClip.id ? addOrToggleKeyframeAtTime(c, playheadSec) : c))
    );
  };

  type Wave4MotionPresetId =
    | 'kb_zoom_in'
    | 'kb_zoom_out'
    | 'kb_drift'
    | 'shake_subtle'
    | 'shake_action';

  const WAVE4_MOTION_PRESETS: ReadonlyArray<{
    id: Wave4MotionPresetId;
    label: string;
    labelEn: string;
    title: string;
  }> = [
    {
      id: 'kb_zoom_in',
      label: 'Ken Burns Zoom Vào',
      labelEn: 'Ken Burns Push-In',
      title: 'Tạo keyframe Ken Burns zoom-in mượt trên clip',
    },
    {
      id: 'kb_zoom_out',
      label: 'Ken Burns Zoom Ra',
      labelEn: 'Ken Burns Pull-Out',
      title: 'Tạo keyframe Ken Burns zoom-out mượt trên clip',
    },
    {
      id: 'kb_drift',
      label: 'Ken Burns Trôi Chéo',
      labelEn: 'Ken Burns Drift',
      title: 'Tạo keyframe pan + zoom chéo điện ảnh',
    },
    {
      id: 'shake_subtle',
      label: 'Rung Cầm Tay Nhẹ',
      labelEn: 'Handheld Subtle',
      title: 'Tạo keyframe rung máy cầm tay tự nhiên (micro-jitter)',
    },
    {
      id: 'shake_action',
      label: 'Rung Hành Động',
      labelEn: 'Handheld Action',
      title: 'Tạo keyframe rung máy cầm tay mạnh cho cảnh hành động',
    },
  ];

  const mapEasingToClipKeyframeEasing = (
    easing: KeyframePoint['easing']
  ): ClipKeyframe['easing'] => {
    if (easing === 'linear') return 'linear';
    if (easing === 'ease_in' || easing === 'ease-in') return 'ease_in';
    if (easing === 'ease_out' || easing === 'ease-out') return 'ease_out';
    if (typeof easing === 'object' && easing.type === 'spring') return 'bounce';
    return 's_curve';
  };

  const handleApplyMotionKeyframePreset = (presetId: Wave4MotionPresetId) => {
    if (!currentClip) return;
    if (currentClip.mediaKind === 'audio' || currentClip.trackIndex === 1) {
      showToast(
        language === 'en'
          ? 'Select a video or image clip to apply motion keyframes.'
          : 'Vui lòng chọn clip video hoặc ảnh để áp dụng keyframe chuyển động.'
      );
      return;
    }
    const baseScale = currentClip.scale ?? 100;
    const baseOpacity = currentClip.opacity ?? 100;
    const baseVolume = currentClip.volume ?? 100;
    const dur = Math.max(0.2, currentClip.duration || 3);

    let generated: KeyframePoint[];
    switch (presetId) {
      case 'kb_zoom_in':
        generated = generateKenBurnsKeyframes({
          durationSec: dur,
          direction: 'zoom-in',
          startScale: baseScale,
          endScale: Math.round(baseScale * 1.16),
          baseOpacity,
          baseVolume,
        });
        break;
      case 'kb_zoom_out':
        generated = generateKenBurnsKeyframes({
          durationSec: dur,
          direction: 'zoom-out',
          startScale: Math.round(baseScale * 1.18),
          endScale: baseScale,
          baseOpacity,
          baseVolume,
        });
        break;
      case 'kb_drift':
        generated = generateKenBurnsKeyframes({
          durationSec: dur,
          direction: 'diagonal-drift',
          startScale: Math.round(baseScale * 1.05),
          endScale: Math.round(baseScale * 1.18),
          baseOpacity,
          baseVolume,
        });
        break;
      case 'shake_subtle':
        generated = generateHandheldShakeKeyframes({
          durationSec: dur,
          frequencyHz: 2.5,
          amplitudePx: 6,
          rotationAmplitudeDeg: 0.7,
          scalePulsePct: 1.0,
          baseScale: Math.max(103, baseScale),
          baseOpacity,
          baseVolume,
          seed: 101,
        });
        break;
      case 'shake_action':
        generated = generateHandheldShakeKeyframes({
          durationSec: dur,
          frequencyHz: 6.5,
          amplitudePx: 14,
          rotationAmplitudeDeg: 2.0,
          scalePulsePct: 2.2,
          baseScale: Math.max(106, baseScale),
          baseOpacity,
          baseVolume,
          seed: 707,
        });
        break;
    }

    const mappedKfs: ClipKeyframe[] = generated.map((pt, idx) => ({
      id: pt.id ? `${presetId}_${pt.id}` : `${presetId}_${idx}_${Math.round(pt.timeOffset * 1000)}`,
      timeOffset: pt.timeOffset,
      offsetSec: pt.timeOffset,
      scale: pt.scale,
      posX: pt.posX,
      posY: pt.posY,
      rotation: pt.rotation,
      opacity: pt.opacity,
      volume: pt.volume,
      easing: mapEasingToClipKeyframeEasing(pt.easing),
    }));

    commitClips(
      (prev) =>
        prev.map((c) => (c.id === currentClip.id ? { ...c, keyframes: mappedKfs } : c)),
      `clip:${currentClip.id}:motion-kf:${presetId}`
    );
    const meta = WAVE4_MOTION_PRESETS.find((p) => p.id === presetId);
    const presetLabel = language === 'en' ? meta?.labelEn ?? presetId : meta?.label ?? presetId;
    showToast(
      language === 'en'
        ? `Applied ${mappedKfs.length} keyframes (${presetLabel})`
        : `Đã áp dụng ${mappedKfs.length} keyframe (${presetLabel})`
    );
  };

  const renderWave4KeyframePresetsStrip = (compactHeading: string) => {
    if (!currentClip || currentClip.mediaKind === 'audio' || currentClip.trackIndex === 1) {
      return null;
    }
    return (
      <div className="pt-2 border-t border-[#2B2B30] space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-semibold text-[#D4D4D8]">{compactHeading}</span>
          {(currentClip.keyframes?.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() =>
                commitClips(
                  (prev) =>
                    prev.map((c) => (c.id === currentClip.id ? { ...c, keyframes: [] } : c)),
                  `clip:${currentClip.id}:kf-clear`
                )
              }
              className="text-[10px] text-rose-400 hover:underline cursor-pointer"
            >
              {language === 'en'
                ? `Clear ${currentClip.keyframes?.length} KF`
                : `Xóa ${currentClip.keyframes?.length} KF`}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          {WAVE4_MOTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.title}
              onClick={() => handleApplyMotionKeyframePreset(preset.id)}
              className="px-2 py-1 rounded border border-[#30303A] bg-[#222228] hover:border-[#00CAE0] hover:text-[#00CAE0] text-[10px] text-[#D4D4D8] cursor-pointer transition-colors"
            >
              ◆ {language === 'en' ? preset.labelEn : preset.label}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const handleApplyFilmLutPreset = (presetId: FilmLutPresetId) => {
    if (!currentClip) return;
    const preset = FILM_LUT_PRESETS[presetId];
    const cubeText = buildNamedCubeLut(presetId, 9);
    const parsed = parseCubeLutToAdjustment(cubeText);
    const tagId = `3d_${presetId}`;
    commitClips(
      (prev) =>
        prev.map((c) =>
          c.id === currentClip.id
            ? {
                ...c,
                lutLookId: tagId,
                brightness: parsed.brightness,
                contrast: parsed.contrast,
                saturation: parsed.saturation,
                warmth: parsed.warmth,
                tint: parsed.tint,
              }
            : c
        ),
      `clip:${currentClip.id}:3d-lut:${presetId}`
    );
    showToast(
      language === 'en'
        ? `Applied 3D Film LUT: ${preset.name}`
        : `Đã áp dụng 3D Film LUT: ${preset.name}`
    );
  };

  // Real File Upload Handler with Natural Sort & Real Video Metadata + Thumbnail Extraction
  const handleImportRealFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const autoAppendToTimeline = pendingQuickTimelineImportRef.current;
    pendingQuickTimelineImportRef.current = false;

    const rawFiles = Array.from(fileList);
    const sortedFiles = naturalSortByName(rawFiles);

    const newMediaItems: MediaCardItem[] = [];
    const newTimelineClips: TimelineClip[] = [];

    const existingClips = clipsRef.current;
    let currentVideoEnd = existingClips
      .filter((c) => c.trackIndex === 0)
      .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    let currentAudioEnd = existingClips
      .filter((c) => c.trackIndex === 1)
      .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    let sharedAudioCtx: AudioContext | null = null;
    const isDesktopLocal = isDesktopApp || isDesktopManualCloudOnlyMode();
    const pendingDesktopTranscodes: Array<{
      cardId: string;
      cardStorageKey: string;
      origFile: File;
      strictForce: boolean;
      fallbackDuration: number;
    }> = [];

    try {
    for (let i = 0; i < sortedFiles.length; i++) {
      let file = sortedFiles[i];
      let objectUrl = URL.createObjectURL(file);
      registerObjectUrl(objectUrl);
      const isAudioInput = e.target === audioInputRef.current;
      const isAudio =
        isAudioInput ||
        file.type.startsWith('audio/') ||
        /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma|amr|3gp|3gpp)$/i.test(file.name);
      const isImage =
        !isAudio &&
        (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name));

      let meta: ProbedBrowserVideoMeta;
      let queuedDesktopTranscode = false;
      if (isImage || isAudio) {
        meta = await new Promise<ProbedBrowserVideoMeta>((resolve) => {
          let settled = false;
          const safeResolve = (val: ProbedBrowserVideoMeta) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            resolve(val);
          };
          const timeoutId = setTimeout(
            () => safeResolve(isImage ? { duration: defaultImageDuration || 5.0, thumb: objectUrl, width: 1920, height: 1080 } : { duration: 12.0 }),
            3200
          );
          const safeObjectUrl = toSafePlaybackUrl(objectUrl);
          if (isImage) {
            const img = new Image();
            img.onload = () =>
              safeResolve({
                duration: defaultImageDuration || 5.0,
                thumb: safeObjectUrl || undefined,
                width: img.naturalWidth || 1920,
                height: img.naturalHeight || 1080,
              });
            img.onerror = () =>
              safeResolve({
                duration: defaultImageDuration || 5.0,
                thumb: safeObjectUrl || undefined,
                width: 1920,
                height: 1080,
              });
            if (safeObjectUrl) img.src = safeObjectUrl;
            else safeResolve({ duration: defaultImageDuration || 5.0, width: 1920, height: 1080 });
          } else {
            const aud = document.createElement('audio');
            aud.preload = 'metadata';
            if (safeObjectUrl) {
              aud.src = safeObjectUrl;
            } else {
              safeResolve({ duration: 12.0 });
            }
            aud.onloadedmetadata = () => {
              safeResolve({
                duration: Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 12.0,
              });
            };
            aud.onerror = () => safeResolve({ duration: 12.0 });
          }
        });
      } else if (isDesktopLocal) {
        meta = await probeBrowserVideoFile(objectUrl, 8000);
        if (meta.needsCompatTranscode) {
          queuedDesktopTranscode = true;
        }
      } else {
        const resolved = await resolvePlayableVideoImport({
          file,
          objectUrl,
          registerObjectUrl,
          onTranscodeStart: () =>
            showToast(
              language === 'en'
                ? `Auto-transcoding HEVC/H.265 "${file.name}" to H.264 for playback...`
                : `Đang chuyển mã "${file.name}" (HEVC/H.265 -> H.264) để hiển thị...`
            ),
        });
        file = resolved.file;
        objectUrl = resolved.objectUrl;
        meta = resolved.meta;
        if (resolved.codecWarning) {
          showToast(
            language === 'en'
              ? `"${file.name}" uses an unsupported video codec (HEVC/H.265) in browser. Use TDOCUT Desktop for auto-transcode.`
              : `Tệp "${file.name}" dùng codec HEVC/H.265 chưa giải mã được trên trình duyệt. Hãy dùng TDOCUT Desktop hoặc kiểm tra FFmpeg.`
          );
        }
      }

      // Extract real audio amplitude peaks inline only for lightweight audio/video (<= 8 MB)
      // so importing large desktop videos adds immediately to the Media Pool without freezing.
      let extractedPeaks: number[] | undefined;
      try {
        if (AudioCtx && file.size > 0 && (isAudio ? file.size <= 120 * 1024 * 1024 : file.size <= 8 * 1024 * 1024)) {
          if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
            sharedAudioCtx = new AudioCtx();
          }
          const arrBuf = await file.arrayBuffer();
          const audioBuf = await sharedAudioCtx.decodeAudioData(arrBuf);
          extractedPeaks = generateWaveformPeaksFromChannelData(audioBuf.getChannelData(0), 120);
        }
      } catch {
        // Fallback to deterministic multi-harmonic waveform if media has no audio stream
      }

      const durRounded = Number(Math.max(1.0, meta.duration).toFixed(2));
      const mm = String(Math.floor(durRounded / 60)).padStart(2, '0');
      const ss = String(Math.floor(durRounded % 60)).padStart(2, '0');
      const detectedAspect: AspectRatioOption | undefined = !isAudio
        ? (detectAspectRatioFromDimensions(
            meta.width || 1920,
            meta.height || 1080
          ) as AspectRatioOption)
        : undefined;

      const cardId = `media-${Date.now()}-${i}`;
      const cardStorageKey = `card_${cardId}`;
      void persistSingleMediaBlob(cardStorageKey, file, objectUrl);
      if (queuedDesktopTranscode) {
        pendingDesktopTranscodes.push({
          cardId,
          cardStorageKey,
          origFile: file,
          strictForce: Boolean(meta.decodeFailed),
          fallbackDuration: durRounded,
        });
      }
      newMediaItems.push({
        id: cardId,
        name: file.name,
        duration: durRounded,
        timeLabel: `${mm}:${ss}`,
        type: isAudio ? 'audio' : 'video',
        mediaKind: isImage ? 'image' : isAudio ? 'audio' : 'video',
        added: true,
        gradient: 'linear-gradient(135deg, #00CAE0 0%, #1E293B 100%)',
        mediaUrl: objectUrl,
        mediaStorageKey: cardStorageKey,
        thumbnailUrl: meta.thumb,
        mediaWidth: meta.width && meta.width > 0 ? meta.width : 1920,
        mediaHeight: meta.height && meta.height > 0 ? meta.height : 1080,
        nativeAspectRatio: detectedAspect,
        fileSizeBytes: file.size,
        waveformPeaks: extractedPeaks,
        isTranscoding: queuedDesktopTranscode && Boolean(meta.decodeFailed),
      });

      const clipId = `clip-${Date.now()}-${i}`;
      if (isAudio) {
        newTimelineClips.push({
          id: clipId,
          name: file.name,
          filePath: `imports/${file.name}`,
          mediaCardId: cardId,
          mediaStorageKey: cardStorageKey,
          mediaKind: 'audio',
          trackIndex: 1,
          startTime: Number(currentAudioEnd.toFixed(2)),
          duration: durRounded,
          sourceDuration: durRounded,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          colorHex: '#164E63',
          mediaUrl: objectUrl,
          fileSizeBytes: file.size,
          waveformPeaks: extractedPeaks,
        } as TimelineClip);
        currentAudioEnd += durRounded;
      } else {
        newTimelineClips.push({
          id: clipId,
          name: file.name,
          filePath: `imports/${file.name}`,
          mediaCardId: cardId,
          mediaStorageKey: cardStorageKey,
          mediaKind: isImage ? 'image' : undefined,
          trackIndex: 0,
          startTime: Number(currentVideoEnd.toFixed(2)),
          duration: durRounded,
          sourceDuration: isImage ? undefined : durRounded,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          scale: 100,
          posX: 0,
          posY: 0,
          rotation: 0,
          opacity: 100,
          blendMode: 'source-over',
          colorHex: '#0D9488',
          mediaUrl: objectUrl,
          thumbnailUrl: meta.thumb,
          mediaWidth: meta.width,
          mediaHeight: meta.height,
          nativeAspectRatio: detectedAspect,
          fileSizeBytes: file.size,
          waveformPeaks: extractedPeaks,
        } as TimelineClip);
        currentVideoEnd += durRounded;
      }
    }
    } finally {
      if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
        await sharedAudioCtx.close().catch(() => {});
      }
    }

    const firstVideoItem = newMediaItems.find((m) => m.type === 'video' && m.nativeAspectRatio);
    // Preserve explicit user aspect ratio choices (e.g. 9:16 from Quick Tools); stay 'original' if already 'original'.
    const hasExistingTrack0Video = clipsRef.current.some((c) => c.trackIndex === 0 && !c.disabled);
    if (!hasExistingTrack0Video && firstVideoItem?.nativeAspectRatio && aspectRatio === 'original') {
      setAspectRatio('original');
    }

    setMediaCards((prev) => [...newMediaItems, ...prev]);

    // Non-blocking background compat check/transcode for Desktop imports that flagged decode uncertainty
    for (const job of pendingDesktopTranscodes) {
      void (async () => {
        if (job.strictForce) {
          showToast(
            language === 'en'
              ? `Auto-transcoding HEVC/H.265 "${job.origFile.name}" to H.264 in background...`
              : `Đang chuyển mã "${job.origFile.name}" (HEVC/H.265 -> H.264) trong nền...`
          );
        }
        const compatFile = await transcodeVideoCompatOnLocalEngine(job.origFile, job.strictForce);
        if (!compatFile) {
          setMediaCards((prev) =>
            prev.map((m) => (m.id === job.cardId ? { ...m, isTranscoding: false } : m))
          );
          return;
        }
        const compatUrl = URL.createObjectURL(compatFile);
        registerObjectUrl(compatUrl);
        const compatMeta = await probeBrowserVideoFile(compatUrl, 6000);
        const nextDur =
          compatMeta.duration > 0 ? Number(Math.max(1.0, compatMeta.duration).toFixed(2)) : job.fallbackDuration;
        const nextW = compatMeta.width && compatMeta.width > 0 ? compatMeta.width : 1920;
        const nextH = compatMeta.height && compatMeta.height > 0 ? compatMeta.height : 1080;
        const nextAspect = detectAspectRatioFromDimensions(nextW, nextH) as AspectRatioOption;
        void persistSingleMediaBlob(job.cardStorageKey, compatFile, compatUrl);
        setMediaCards((prev) =>
          prev.map((m) =>
            m.id === job.cardId
              ? {
                  ...m,
                  mediaUrl: compatUrl,
                  thumbnailUrl: compatMeta.thumb || m.thumbnailUrl,
                  mediaWidth: nextW,
                  mediaHeight: nextH,
                  nativeAspectRatio: nextAspect,
                  fileSizeBytes: compatFile.size,
                  duration: nextDur,
                  isTranscoding: false,
                }
              : m
          )
        );
        setClips((prev) =>
          prev.map((c) =>
            c.mediaCardId === job.cardId || c.mediaStorageKey === job.cardStorageKey
              ? {
                  ...c,
                  mediaUrl: compatUrl,
                  thumbnailUrl: compatMeta.thumb || c.thumbnailUrl,
                  mediaWidth: nextW,
                  mediaHeight: nextH,
                  nativeAspectRatio: nextAspect,
                  fileSizeBytes: compatFile.size,
                  sourceDuration: nextDur,
                }
              : c
          )
        );
      })();
    }

    const replaceClipId = pendingReplaceClipIdRef.current;
    pendingReplaceClipIdRef.current = null;
    if (replaceClipId && newTimelineClips[0]) {
      const replacement = newTimelineClips[0];
      commitClips((prev) => {
        const replaced = prev.map((c) => {
          if (c.id !== replaceClipId) return c;
          const nextSourceDur = replacement.sourceDuration ?? replacement.duration;
          const nextDur = Number(
            Math.max(0.4, Math.min(nextSourceDur, c.duration || replacement.duration)).toFixed(2)
          );
          return {
            ...c,
            name: replacement.name,
            filePath: replacement.filePath,
            mediaUrl: replacement.mediaUrl,
            thumbnailUrl: replacement.thumbnailUrl,
            mediaWidth: replacement.mediaWidth,
            mediaHeight: replacement.mediaHeight,
            nativeAspectRatio: replacement.nativeAspectRatio,
            fileSizeBytes: replacement.fileSizeBytes,
            waveformPeaks: replacement.waveformPeaks,
            sourceDuration: nextSourceDur,
            sourceIn: 0,
            duration: nextDur,
          };
        });
        return snapEnabled ? packTrackClipsContiguously(replaced, 0) : replaced;
      });
      setSelectedClipId(replaceClipId);
      setSelectedClipIds([replaceClipId]);
      showToast(`Đã thay thế nội dung clip bằng "${replacement.name}"!`);
      e.target.value = '';
      return;
    }
    if (isMobile) {
      commitClips((prev) => {
        const newVideos = newTimelineClips.filter((c) => c.trackIndex === 0);
        const newOthers = newTimelineClips.filter((c) => c.trackIndex !== 0);
        let merged = [...prev, ...newOthers];
        if (newVideos.length > 0) {
          const t0 = prev.filter((c) => c.trackIndex === 0).sort((a, b) => a.startTime - b.startTime);
          const cutPoints = [0, ...t0.flatMap((c) => [c.startTime, c.startTime + c.duration])];
          const nearestCut = cutPoints.reduce(
            (best, pt) => (Math.abs(pt - playheadSec) < Math.abs(best - playheadSec) ? pt : best),
            t0.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0)
          );
          const totalAddDur = newVideos.reduce((acc, c) => acc + c.duration, 0);
          let cursor = nearestCut;
          const placedNew = newVideos.map((nv) => {
            const out = { ...nv, startTime: Number(cursor.toFixed(2)) };
            cursor += nv.duration;
            return out;
          });
          merged = merged.map((c) =>
            c.trackIndex === 0 && c.startTime >= nearestCut - 0.02
              ? { ...c, startTime: Number((c.startTime + totalAddDur).toFixed(2)) }
              : c
          );
          merged = [...merged, ...placedNew];
        }
        const vCount = merged.filter((c) => c.trackIndex === 0).length;
        setRangeEndIndex(Math.max(1, vCount));
        return snapEnabled ? packTrackClipsContiguously(merged, 0) : merged;
      });
      ensureTracksForClips(newTimelineClips);
      if (newTimelineClips[0] && clipsRef.current.length === 0) {
        setSelectedClipId(null);
        setPlayheadSec(newTimelineClips[0].startTime);
      }
    } else if (autoAppendToTimeline && newTimelineClips.length > 0) {
      commitClips((prev) => {
        const merged = [...prev, ...newTimelineClips];
        const vCount = merged.filter((c) => c.trackIndex === 0).length;
        setRangeEndIndex(Math.max(1, vCount));
        return snapEnabled ? packTrackClipsContiguously(merged, 0) : merged;
      });
      ensureTracksForClips(newTimelineClips);
    }
    showToast(
      firstVideoItem?.nativeAspectRatio
        ? `Đã nhập ${sortedFiles.length} tệp (Giữ nguyên Tỉ lệ gốc độc lập ${firstVideoItem.nativeAspectRatio})!`
        : `Đã nhập & sắp xếp tự nhiên ${sortedFiles.length} tệp vào Timeline!`
    );
    e.target.value = '';
  };

  // Native File Explorer Handler for "Thêm Lớp Phủ" (Inserts user-selected video/image onto Overlay Track 3)
  const handleImportOverlayFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const rawFiles = Array.from(fileList);
    const sortedFiles = naturalSortByName(rawFiles);
    const newMediaItems: MediaCardItem[] = [];
    const newOverlayClips: TimelineClip[] = [];
    let startCursor = Number(playheadSec.toFixed(2));

    for (let i = 0; i < sortedFiles.length; i++) {
      let file = sortedFiles[i];
      let objectUrl = registerObjectUrl(URL.createObjectURL(file)) || URL.createObjectURL(file);
      const isImage =
        file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);

      let meta: { duration: number; thumb?: string };
      if (isImage) {
        meta = { duration: defaultImageDuration, thumb: objectUrl };
      } else {
        const resolved = await resolvePlayableVideoImport({
          file,
          objectUrl,
          registerObjectUrl,
          onTranscodeStart: () =>
            showToast(
              language === 'en'
                ? `Auto-transcoding overlay "${file.name}" to H.264...`
                : `Đang chuyển mã lớp phủ "${file.name}" sang H.264...`
            ),
        });
        file = resolved.file;
        objectUrl = resolved.objectUrl;
        meta = resolved.meta;
      }

      const durRounded = Number(Math.max(1.0, meta.duration).toFixed(2));
      const mm = String(Math.floor(durRounded / 60)).padStart(2, '0');
      const ss = String(Math.floor(durRounded % 60)).padStart(2, '0');

      const ovCardId = `media-ov-${Date.now()}-${i}`;
      const ovStorageKey = `card_${ovCardId}`;
      void persistSingleMediaBlob(ovStorageKey, file, objectUrl);
      newMediaItems.push({
        id: ovCardId,
        name: file.name,
        duration: durRounded,
        timeLabel: `${mm}:${ss}`,
        type: 'video',
        mediaKind: isImage ? 'image' : 'video',
        added: true,
        gradient: 'linear-gradient(135deg, #EC4899 0%, #1E293B 100%)',
        mediaUrl: objectUrl,
        mediaStorageKey: ovStorageKey,
        thumbnailUrl: meta.thumb,
        fileSizeBytes: file.size,
      });

      const clipId = `ov-${Date.now()}-${i}`;
      newOverlayClips.push({
        id: clipId,
        name: file.name,
        filePath: `imports/${file.name}`,
        mediaCardId: ovCardId,
        mediaStorageKey: ovStorageKey,
        mediaKind: isImage ? 'image' : undefined,
        trackIndex: 3,
        startTime: Number(startCursor.toFixed(2)),
        duration: durRounded,
        sourceIn: 0,
        speed: 1.0,
        volume: 100,
        flipH: false,
        cropRatio: 0.85,
        scale: 85,
        posX: 0,
        posY: 0,
        rotation: 0,
        opacity: 100,
        blendMode: 'source-over',
        colorHex: '#EC4899',
        mediaUrl: objectUrl,
        thumbnailUrl: meta.thumb,
        fileSizeBytes: file.size,
      } as TimelineClip);
      startCursor += durRounded;
    }

    setTimelineTracks((prev) => {
      if (prev.some((t) => t.index === 3)) return prev;
      return [
        {
          id: 3,
          index: 3,
          name: 'Lớp phủ / PIP',
          label: 'Lớp phủ / PIP',
          type: 'overlay',
          kind: 'overlay',
          heightPx: 26,
        },
        ...prev,
      ];
    });
    setMediaCards((prev) => [...newMediaItems, ...prev]);
    commitClips((prev) => [...prev, ...newOverlayClips]);
    if (newOverlayClips[0]) {
      if (!isMobile) {
        setSelectedClipId(newOverlayClips[0].id);
        setSelectedClipIds([newOverlayClips[0].id]);
        setInspectorMode('clip');
        setInspectorTab('video');
      } else {
        setSelectedClipId(null);
        setSelectedClipIds([]);
      }
    }
    e.target.value = '';
  };

  // Screen / Webcam Recording ("Ghi" button)
  const handleToggleRecordMedia = async () => {
    if (isRecordingMedia && activeRecorderRef.current) {
      activeRecorderRef.current.stop();
      setIsRecordingMedia(false);
      return;
    }

    try {
      let stream: MediaStream;
      if (navigator.mediaDevices?.getDisplayMedia) {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      activeRecorderRef.current = recorder;
      const startTs = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        registerObjectUrl(url);
        const dur = Number(Math.max(2.0, (Date.now() - startTs) / 1000).toFixed(1));
        const name = `ScreenRecord_${new Date().toLocaleTimeString('vi-VN').replace(/:/g, '')}.webm`;

        const recCardId = `rec-${Date.now()}`;
        const recStorageKey = `card_${recCardId}`;
        void persistSingleMediaBlob(recStorageKey, blob, url);

        setMediaCards((prev) => [
          {
            id: recCardId,
            name,
            duration: dur,
            timeLabel: `00:${String(Math.round(dur)).padStart(2, '0')}`,
            type: 'video',
            added: true,
            gradient: 'linear-gradient(135deg, #EF4444 0%, #1E293B 100%)',
            mediaUrl: url,
            mediaStorageKey: recStorageKey,
            fileSizeBytes: blob.size,
          },
          ...prev,
        ]);

        commitClips((prev) => {
          const endV = prev
            .filter((c) => c.trackIndex === 0)
            .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
          return [
            ...prev,
            {
              id: `v-rec-${Date.now()}`,
              name,
              filePath: `captures/${name}`,
              mediaCardId: recCardId,
              mediaStorageKey: recStorageKey,
              trackIndex: 0,
              startTime: endV,
              duration: dur,
              sourceIn: 0,
              speed: 1.0,
              volume: 100,
              flipH: false,
              cropRatio: 1.0,
              scale: 100,
              colorHex: '#DC2626',
              mediaUrl: url,
              fileSizeBytes: blob.size,
            },
          ];
        });
        showToast(`Đã lưu bản ghi "${name}" (${dur}s) vào Media & Timeline!`);
      };

      recorder.start(200);
      setIsRecordingMedia(true);
    } catch {
    }
  };

  // Clear all sample data / Create blank project
  const handleClearAllSampleData = () => {
    exitSourcePreview();
    resetAiDirectorSession();
    setActiveProjectId('');
    setHistoryPast([]);
    setHistoryFuture([]);
    clipsRef.current = [];
    setClips([]);
    setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
    setMediaCards([]);
    setProjectName('');
    setSelectedClipId(null);
    setSelectedClipIds([]);
    setSelectedResourceIds([]);
    setMarkers([]);
    setPlayheadSec(0);
    setRangeStartIndex(1);
    setRangeEndIndex(1);
    try {
      localStorage.removeItem(STORAGE_KEY_PROJECT);
    } catch {
      // Ignore storage error
    }
  };

  // Push media card to timeline
  const handlePushCardToTimeline = (card: MediaCardItem) => {
    const isAudio = card.type === 'audio';
    const isImage =
      card.mediaKind === 'image' ||
      Boolean(card.mediaUrl?.startsWith('data:image')) ||
      /\.(png|jpe?g|webp|gif|bmp|svg|avif)(?:[?#].*)?$/i.test(card.name || '');
    const targetTrack = isAudio ? 1 : 0;
    const maxEnd = clips
      .filter((c) => c.trackIndex === targetTrack)
      .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);
    const clipDur = resolveMediaClipDuration(card.duration, defaultImageDuration);
    const newId = `clip-${Date.now()}`;

    commitClips((prev) => {
      const next = [
        ...prev,
        {
          id: newId,
          name: card.name,
          filePath: `media/${card.name}`,
          mediaCardId: card.id,
          ...(card.mediaStorageKey ? { mediaStorageKey: card.mediaStorageKey } : {}),
          mediaKind: isImage ? 'image' : isAudio ? 'audio' : card.mediaKind,
          trackIndex: targetTrack as 0 | 1,
          startTime: Number(maxEnd.toFixed(2)),
          duration: clipDur,
          sourceDuration: isImage ? undefined : clipDur,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          scale: 100,
          colorHex: isAudio ? '#164E63' : '#0D9488',
          mediaUrl: card.mediaUrl,
          thumbnailUrl: card.thumbnailUrl,
          mediaWidth: card.mediaWidth,
          mediaHeight: card.mediaHeight,
          nativeAspectRatio: card.nativeAspectRatio,
          fileSizeBytes: card.fileSizeBytes,
          waveformPeaks: card.waveformPeaks,
        } as TimelineClip,
      ];
      const vCount = next.filter((c) => c.trackIndex === 0).length;
      setRangeEndIndex(Math.max(1, vCount));
      return snapEnabled && targetTrack === 0
        ? packTrackClipsContiguously(next, 0)
        : next;
    });
    setSelectedClipId(newId);
    setSelectedClipIds([newId]);
    setMediaCards((prev) => prev.map((m) => (m.id === card.id ? { ...m, added: true } : m)));
  };

  // Add Web Audio / Real MP3 SFX to Audio Track (peak-aligned to cut/playhead)
  const handleAddSynthesizedSfx = (
    presetId: SfxPresetId,
    label: string,
    durationSec: number,
    directMediaUrl?: string
  ) => {
    const sfxMeta = HYDRATED_SFX_LIBRARY.find((s) => s.id === presetId);
    const wavUrl =
      directMediaUrl || sfxMeta?.mediaUrl || webAudioEngine.generateSfxWavBlobUrl(presetId);
    webAudioEngine.playSfx(presetId, 0.85, wavUrl);
    const basePlayhead = Number(playheadSec.toFixed(2));
    const cueStart =
      basePlayhead > 0 && sfxMeta?.peakOffsetSec
        ? alignSfxStartToImpactTime(basePlayhead, sfxMeta)
        : basePlayhead;
    const isBgm = presetId.startsWith('bgm_');

    commitClips((prev) => [
      ...prev,
      {
        id: `sfx-${Date.now()}`,
        name: sfxMeta?.isRealAudio ? `${label}.mp3` : `SFX_${label}`,
        filePath: directMediaUrl || wavUrl,
        mediaKind: 'audio',
        trackIndex: 1,
        startTime: Number(Math.max(0, cueStart).toFixed(2)),
        duration: durationSec,
        sourceIn: 0,
        sourceDuration: durationSec,
        speed: 1.0,
        volume: isBgm ? 55 : 100,
        flipH: false,
        cropRatio: 1.0,
        colorHex: sfxMeta?.isRealAudio ? '#0EA5E9' : '#0284C7',
        mediaUrl: wavUrl,
        sfxType: (['whoosh', 'beep', 'bassdrop', 'ding'].includes(presetId) ? presetId : undefined) as any,
        normalizeLoudness: true,
        loudnessTargetLufs: SOUND_CUE_DEFAULTS.targetMasterLufs as -14,
      },
    ]);
  };

  const downloadTextSidecarFile = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import real .SRT or .VTT file onto Subtitle Track
  const handleImportSrtFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsedSubs = parseSrtOrVttToTextClips(text);
    if (parsedSubs.length > 0) {
      ensureTracksForClips(parsedSubs);
      setTrackHidden((prev) => ({ ...prev, 2: false }));
      commitClips((prev) => [...prev, ...parsedSubs]);
      setSelectedClipId(parsedSubs[0].id);
      setSelectedClipIds([parsedSubs[0].id]);
    }
    e.target.value = '';
  };

  // Real Browser-Side Auto Captions via OfflineAudioContext (16kHz mono) + @huggingface/transformers (Whisper WebGPU/WASM)
  const handleGenerateAutoCaptions = async (
    modeOverride?: 'all' | 'bilingual' | 'lyrics' | 'filler',
    bilingualOverride?: boolean,
    fillerOverride?: boolean,
    captionOptionsOverride?: AiCaptionRequestOptions
  ): Promise<{
    ok: boolean;
    count: number;
    engineUsed?: string;
    bilingual?: boolean;
    error?: string;
  }> => {
    if (!currentAuthUser) {
      const authMsg =
        language === 'en'
          ? 'Sign in free to use AI Auto Captions.'
          : 'Đăng nhập miễn phí để sử dụng Phụ đề tự động AI!';
      showToast(authMsg);
      openAuthView('login');
      return { ok: false, count: 0, error: authMsg };
    }
    if (isGeneratingCaptions) {
      return {
        ok: false,
        count: 0,
        error:
          language === 'en'
            ? 'Another caption generation task is already running.'
            : 'Đang có một tiến trình tạo phụ đề khác đang chạy.',
      };
    }

    const activeMode =
      modeOverride ||
      (topLeftCategory === 'captions' &&
      (subCategoryFilter === 'bilingual' ||
        subCategoryFilter === 'lyrics' ||
        subCategoryFilter === 'filler')
        ? (subCategoryFilter as 'bilingual' | 'lyrics' | 'filler')
        : 'all');

    const effectiveEngineMode = captionOptionsOverride?.engineMode ?? captionEngineMode;
    const effectiveSourceLang = captionOptionsOverride?.sourceLang ?? captionLanguage;
    const effectiveTargetLangSetting = captionOptionsOverride?.targetLang ?? bilingualTargetLang;

    const useFillerFilter =
      captionOptionsOverride?.removeFillerWords ??
      (fillerOverride !== undefined
        ? fillerOverride
        : activeMode === 'filler'
        ? true
        : removeFillerWords);

    const effectiveBilingual =
      captionOptionsOverride?.bilingual ??
      (bilingualOverride !== undefined
        ? bilingualOverride
        : activeMode === 'bilingual' || bilingualSubtitles);

    if (captionOptionsOverride) {
      if (captionOptionsOverride.engineMode) {
        setCaptionEngineMode(captionOptionsOverride.engineMode);
      }
      if (typeof captionOptionsOverride.bilingual === 'boolean') {
        setBilingualSubtitles(captionOptionsOverride.bilingual);
      }
      if (captionOptionsOverride.targetLang) {
        setBilingualTargetLang(captionOptionsOverride.targetLang);
      }
      if (captionOptionsOverride.sourceLang) {
        setCaptionLanguage(captionOptionsOverride.sourceLang);
      }
      if (typeof captionOptionsOverride.removeFillerWords === 'boolean') {
        setRemoveFillerWords(captionOptionsOverride.removeFillerWords);
      }
    }

    // Always read live timeline clips so all audible tracks (Video 0, Audio 1, Overlay 3, Custom 4+)
    // are captured even if an image, text clip, or muted clip is currently selected.
    const targetClips = clipsRef.current.length > 0 ? clipsRef.current : clips;

    if (captionAbortRef.current) {
      captionAbortRef.current.abort();
    }
    const captionCtrl = new AbortController();
    captionAbortRef.current = captionCtrl;

    setCaptionErrorText('');
    setIsGeneratingCaptions(true);
    setCaptionProgressPct(5);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const unlockCtx = new AudioCtx();
        await unlockCtx.resume().catch(() => {});
        await unlockCtx.close().catch(() => {});
      }
    } catch {
      // Ignore unlock error
    }
    setCaptionProgressText(
      language === 'en' ? 'Preparing audio...' : 'Đang chuẩn bị tách âm thanh...'
    );

    try {
      const { audio, startTimeOffset } = await extractTimelineAudio16kHzMono(
        targetClips,
        (pct, msg) => {
          setCaptionProgressPct(pct);
          setCaptionProgressText(msg);
        },
        captionCtrl.signal
      );
      if (captionCtrl.signal.aborted) {
        return {
          ok: false,
          count: 0,
          error: language === 'en' ? 'Auto-captions stopped.' : 'Đã dừng tạo phụ đề.',
        };
      }
      const maxTargetClipEndSec = targetClips.reduce(
        (acc, clip) => Math.max(acc, clip.startTime + clip.duration),
        0
      );
      const totalAudibleEndSec = Number(
        Math.min(
          maxTargetClipEndSec > 0 ? maxTargetClipEndSec : Number.POSITIVE_INFINITY,
          startTimeOffset + audio.length / 16000
        ).toFixed(3)
      );

      const srcLangBase = (effectiveSourceLang || 'auto').toLowerCase().split('-')[0];
      let targetBilingualCode = effectiveTargetLangSetting || (srcLangBase === 'vi' ? 'en' : 'vi');
      const tgtLangBase = targetBilingualCode.toLowerCase().split('-')[0];
      if (srcLangBase !== 'auto' && tgtLangBase === srcLangBase) {
        targetBilingualCode = srcLangBase === 'vi' ? 'en' : 'vi';
      }
      const { segments, engineUsed, cloudError } = await transcribeAudioSmart(audio, startTimeOffset, {
        language: effectiveSourceLang,
        isMobile,
        engineMode: effectiveEngineMode,
        whisperModelSize: 'auto',
        bilingual: effectiveBilingual,
        translateToLang: effectiveBilingual ? targetBilingualCode : undefined,
        signal: captionCtrl.signal,
        onProgress: (pct, msg) => {
          setCaptionProgressPct(pct);
          setCaptionProgressText(msg);
        },
      });
      if (captionCtrl.signal.aborted) {
        return {
          ok: false,
          count: 0,
          error: language === 'en' ? 'Auto-captions stopped.' : 'Đã dừng tạo phụ đề.',
        };
      }

      if (cloudError) {
        const cloudWarn =
          language === 'en'
            ? `Cloud API failed (${cloudError}). Fell back to ${engineUsed}.`
            : `Cloud API lỗi (${cloudError}). Đã chuyển sang ${engineUsed}.`;
        setCaptionErrorText(cloudWarn);
        showToast(cloudWarn);
      }

      if (!segments || segments.length === 0) {
        const noSpeechMsg =
          language === 'en'
            ? 'No speech detected in the selected audio.'
            : 'Không phát hiện thấy giọng nói rõ ràng trong video.';
        setCaptionErrorText(noSpeechMsg);
        showToast(noSpeechMsg);
        return { ok: false, count: 0, engineUsed, error: noSpeechMsg };
      }

      const normalizeSubForHygiene = (text: string): string =>
        text
          .replace(
            /([\u3040-\u30ff\u3400-\u9fff])\s+(?=[\u3040-\u30ff\u3400-\u9fff，。！？；：、])/g,
            '$1'
          )
          .replace(/[\s\p{P}\p{S}]+/gu, '')
          .toLowerCase();

      const normalizeDisplayCjk = (text: string): string =>
        text
          .replace(
            /([\u3040-\u30ff\u3400-\u9fff])\s+(?=[\u3040-\u30ff\u3400-\u9fff，。！？；：、])/g,
            '$1'
          )
          .trim();

      const rawCleanedEntries = segments
        .map((seg) => {
          const stripped = useFillerFilter
            ? seg.text.replace(/\b(ờ|à|ừm|uh|um)\b/gi, '').replace(/\s{2,}/g, ' ')
            : seg.text;
          return {
            seg: { ...seg },
            cleanedText: normalizeDisplayCjk(stripped),
          };
        })
        .filter((e) => normalizeSubForHygiene(e.cleanedText).length > 0);

      // Final defensive hygiene pass: collapse consecutive identical normalized subtitles within 1.5s
      const cleanedEntries: typeof rawCleanedEntries = [];
      for (const entry of rawCleanedEntries) {
        const prev = cleanedEntries[cleanedEntries.length - 1];
        if (prev) {
          const prevEnd = prev.seg.startTime + prev.seg.duration;
          const gap = entry.seg.startTime - prevEnd;
          if (
            gap <= 1.5 &&
            normalizeSubForHygiene(prev.cleanedText) === normalizeSubForHygiene(entry.cleanedText)
          ) {
            const mergedEnd = Math.max(prevEnd, entry.seg.startTime + entry.seg.duration);
            prev.seg = {
              ...prev.seg,
              duration: Number(Math.max(0.1, mergedEnd - prev.seg.startTime).toFixed(3)),
              translatedText: prev.seg.translatedText || entry.seg.translatedText,
            };
            continue;
          }
        }
        cleanedEntries.push(entry);
      }

      let resolvedTargetBilingualCode = targetBilingualCode;
      if (effectiveBilingual && srcLangBase === 'auto' && cleanedEntries.length > 0) {
        const sampleText = cleanedEntries
          .slice(0, 5)
          .map((e) => e.cleanedText)
          .join(' ');
        const hasViChars = /[\u0102\u0103\u00C2\u00E2\u0110\u0111\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/.test(sampleText);
        const hasCjkOrKo = /[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(sampleText);
        const detectedBase = hasViChars ? 'vi' : !hasCjkOrKo && /[a-zA-Z]{3,}/.test(sampleText) ? 'en' : '';
        if (detectedBase && resolvedTargetBilingualCode.toLowerCase().split('-')[0] === detectedBase) {
          resolvedTargetBilingualCode = detectedBase === 'vi' ? 'en' : 'vi';
        }
      }

      let translatedList: string[] = [];
      if (effectiveBilingual && cleanedEntries.length > 0) {
        const targetWasAutoSwapped =
          resolvedTargetBilingualCode.toLowerCase().split('-')[0] !==
          targetBilingualCode.toLowerCase().split('-')[0];
        const hasAllDistinctInline =
          !targetWasAutoSwapped &&
          cleanedEntries.every((e) => {
            const tr = String(e.seg.translatedText || '').trim();
            if (!tr) return false;
            return tr.toLowerCase() !== e.cleanedText.trim().toLowerCase();
          });
        if (hasAllDistinctInline) {
          translatedList = cleanedEntries.map((e) => String(e.seg.translatedText).trim());
        } else {
          setCaptionProgressPct(98);
          setCaptionProgressText(
            `Đang dịch song ngữ theo ngữ cảnh (${cleanedEntries.length} câu)...`
          );
          try {
            translatedList = await translateSubtitlesBatch(
              cleanedEntries.map((e) => e.cleanedText),
              resolvedTargetBilingualCode,
              effectiveSourceLang,
              (done, total) => {
                const p = total > 0 ? Math.min(99, 96 + Math.round((done / total) * 3)) : 98;
                setCaptionProgressPct(p);
                setCaptionProgressText(`Đang dịch song ngữ (${done}/${total} câu)...`);
              },
              captionCtrl.signal
            );
          } catch (err) {
            if (captionCtrl.signal.aborted || (err instanceof Error && err.message === 'CANCELLED_BY_USER')) {
              return {
                ok: false,
                count: 0,
                engineUsed,
                error: language === 'en' ? 'Auto-captions stopped.' : 'Đã dừng tạo phụ đề.',
              };
            }
            translatedList = cleanedEntries.map(
              (e) => String(e.seg.translatedText || e.cleanedText).trim()
            );
          }
        }
      }
      if (captionCtrl.signal.aborted) {
        return {
          ok: false,
          count: 0,
          engineUsed,
          error: language === 'en' ? 'Auto-captions stopped.' : 'Đã dừng tạo phụ đề.',
        };
      }

      const BILINGUAL_TRACK_IDX = 6;
      const batchStamp = Date.now();
      const generated: TimelineClip[] = [];
      let lastTrack6Clip: TimelineClip | null = null;
      for (let idx = 0; idx < cleanedEntries.length; idx++) {
        const { seg } = cleanedEntries[idx];
        const cleanedText = cleanedEntries[idx].cleanedText;
        const clampedStart = Number(Math.max(0, seg.startTime).toFixed(3));
        if (totalAudibleEndSec > 0 && clampedStart >= totalAudibleEndSec - 0.05) {
          continue;
        }
        const rawEnd = clampedStart + Math.max(0.08, seg.duration);
        const clampedEnd =
          totalAudibleEndSec > 0 ? Math.min(rawEnd, totalAudibleEndSec) : rawEnd;
        const clampedDuration = Number(Math.max(0.08, clampedEnd - clampedStart).toFixed(3));
        if (clampedDuration <= 0.05) continue;

        // Track 2: Original text (positioned upper on screen when bilingual is active)
        generated.push({
          id: `auto-sub-${batchStamp}-${idx}`,
          name: cleanedText,
          filePath: '',
          trackIndex: 2,
          startTime: clampedStart,
          duration: clampedDuration,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          posY: effectiveBilingual ? -230 : 0,
          subtitleText: cleanedText,
          fontSize: effectiveBilingual ? 18 : activeMode === 'lyrics' ? 30 : 26,
          textColor: '#FFFFFF',
          textStrokeColor: '#000000',
          colorHex: '#7A483B',
        } as TimelineClip);

        // Track 6: Separate second Text timeline for bilingual translated subtitle (positioned lower)
        if (effectiveBilingual) {
          const candidateTranslated = normalizeDisplayCjk(
            translatedList[idx] || seg.translatedText || ''
          );
          const translated =
            candidateTranslated && normalizeSubForHygiene(candidateTranslated).length > 0
              ? candidateTranslated
              : cleanedText;
          if (
            lastTrack6Clip &&
            clampedStart - (lastTrack6Clip.startTime + lastTrack6Clip.duration) <= 1.5 &&
            normalizeSubForHygiene(lastTrack6Clip.subtitleText || '') ===
              normalizeSubForHygiene(translated)
          ) {
            const rawMergedEnd = Math.max(
              lastTrack6Clip.startTime + lastTrack6Clip.duration,
              clampedStart + clampedDuration
            );
            const boundedMergedEnd =
              totalAudibleEndSec > 0 ? Math.min(rawMergedEnd, totalAudibleEndSec) : rawMergedEnd;
            lastTrack6Clip.duration = Number(
              Math.max(0.08, boundedMergedEnd - lastTrack6Clip.startTime).toFixed(3)
            );
          } else {
            const track6Clip = {
              id: `auto-sub-bi-${batchStamp}-${idx}`,
              name: translated,
              filePath: '',
              trackIndex: BILINGUAL_TRACK_IDX,
              startTime: clampedStart,
              duration: clampedDuration,
              sourceIn: 0,
              speed: 1.0,
              volume: 100,
              flipH: false,
              cropRatio: 1.0,
              posY: -70,
              subtitleText: translated,
              fontSize: activeMode === 'lyrics' ? 20 : 17,
              textColor: '#FFD95A',
              textStrokeColor: '#000000',
              colorHex: '#6E4135',
            } as TimelineClip;
            generated.push(track6Clip);
            lastTrack6Clip = track6Clip;
          }
        }
      }

      if (generated.length === 0) {
        const emptyGenMsg =
          language === 'en'
            ? 'No valid captions generated.'
            : 'Không tạo được câu phụ đề hợp lệ từ giọng nói.';
        setCaptionErrorText(emptyGenMsg);
        showToast(emptyGenMsg);
        return { ok: false, count: 0, engineUsed, error: emptyGenMsg };
      }

      // Guarantee Track 2 (primary captions) and Track 6 (bilingual captions) exist and are unhidden
      setTimelineTracks((prev) => {
        const next = [...prev];
        if (!next.some((t) => t.index === 2)) {
          const idx0 = next.findIndex((t) => t.index === 0);
          const textTrack: TimelineTrackDef = {
            id: 2,
            index: 2,
            name: 'Văn bản / Phụ đề',
            label: 'Văn bản / Phụ đề',
            type: 'text',
            kind: 'text',
            heightPx: 26,
          };
          if (idx0 >= 0) next.splice(idx0, 0, textTrack);
          else next.unshift(textTrack);
        }
        if (effectiveBilingual && !next.some((t) => t.index === BILINGUAL_TRACK_IDX)) {
          const idx2 = next.findIndex((t) => t.index === 2);
          const newTrack: TimelineTrackDef = {
            id: BILINGUAL_TRACK_IDX,
            index: BILINGUAL_TRACK_IDX,
            name: 'Phụ đề Song ngữ',
            label: 'Phụ đề Song ngữ',
            type: 'text',
            kind: 'text',
            heightPx: 26,
          };
          if (idx2 >= 0) {
            next.splice(idx2 + 1, 0, newTrack);
          } else {
            next.unshift(newTrack);
          }
        }
        return next;
      });
      setTrackHidden((prev) => {
        const next: Record<number, boolean> = { ...prev, 2: false };
        if (effectiveBilingual) {
          next[BILINGUAL_TRACK_IDX] = false;
        }
        return next;
      });
      commitClips((prev) => [
        ...prev.filter(
          (c) =>
            !(
              (c.trackIndex === 2 || c.trackIndex === BILINGUAL_TRACK_IDX) &&
              (c.id.startsWith('cap-') ||
                c.id.startsWith('sub-') ||
                c.id.startsWith('bi-') ||
                c.id.startsWith('auto-sub-')) &&
              !c.stickerEmoji &&
              (!c.stickerType || c.stickerType === 'none')
            )
        ),
        ...generated,
      ]);
      setSelectedClipId(generated[0].id);
      setSelectedClipIds([generated[0].id]);
      setPlayheadSec(generated[0].startTime);
      showToast(
        language === 'en'
          ? `Generated ${generated.length} captions via ${engineUsed}!`
          : `Đã tạo ${generated.length} câu phụ đề (${engineUsed})!`
      );
      return {
        ok: true,
        count: generated.length,
        engineUsed,
        bilingual: effectiveBilingual,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/CANCELLED_BY_USER|AbortError/i.test(msg) || captionCtrl.signal.aborted) {
        const stoppedMsg = language === 'en' ? 'Auto-captions stopped.' : 'Đã dừng tạo phụ đề.';
        showToast(stoppedMsg);
        return { ok: false, count: 0, error: stoppedMsg };
      }
      setCaptionErrorText(
        language === 'en' ? `Auto-caption error: ${msg}` : `Lỗi nhận diện phụ đề: ${msg}`
      );
      showToast(
        language === 'en' ? `Auto-caption error: ${msg}` : `Lỗi nhận diện phụ đề: ${msg}`
      );
      return { ok: false, count: 0, error: msg };
    } finally {
      if (captionAbortRef.current === captionCtrl) {
        captionAbortRef.current = null;
        setIsGeneratingCaptions(false);
        setCaptionProgressPct(0);
        setCaptionProgressText('');
      }
    }
  };

  const captionAbortRef = useRef<AbortController | null>(null);

  const handleStopAutoCaptions = () => {
    if (captionAbortRef.current) {
      captionAbortRef.current.abort();
      captionAbortRef.current = null;
    }
    setIsGeneratingCaptions(false);
    setCaptionProgressPct(0);
    setCaptionProgressText('');
  };

  const batchTtsAbortRef = useRef<AbortController | null>(null);
  const singleNoteTtsAbortRef = useRef<AbortController | null>(null);

  const handleStopBatchTts = () => {
    if (batchTtsAbortRef.current) {
      batchTtsAbortRef.current.abort();
      batchTtsAbortRef.current = null;
    }
    if (singleNoteTtsAbortRef.current) {
      singleNoteTtsAbortRef.current.abort();
      singleNoteTtsAbortRef.current = null;
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // Ignore Web Speech API cancellation errors
    }
    setIsGeneratingTts(false);
    setTtsProgress({ done: 0, total: 0 });
  };

  // Batch Text-to-Audio (Dubbing): generates real MP3/WAV Audio Clips onto Audio Track anchored at each caption's startTime
  const handleRunBatchTts = async () => {
    if (isGeneratingTts) return;
    const targetTrack = ttsSourceTrack === 'bilingual' ? 6 : 2;
    const selectedSubClips = clips
      .filter((c) => c.trackIndex === targetTrack && Boolean(c.subtitleText?.trim()))
      .sort((a, b) => a.startTime - b.startTime);

    if (selectedSubClips.length === 0) {
      showToast(
        ttsSourceTrack === 'bilingual'
          ? 'Chưa có phụ đề song ngữ để chuyển thành giọng nói!'
          : 'Chưa có phụ đề gốc trên Timeline để chuyển thành giọng nói!'
      );
      return;
    }

    const abortController = new AbortController();
    batchTtsAbortRef.current = abortController;
    setIsGeneratingTts(true);
    setTtsProgress({ done: 0, total: selectedSubClips.length });
    try {
      const results = new Array<{
        mediaUrl: string;
        duration: number;
        sourceDuration: number;
        sourceIn: number;
        waveformPeaks: number[];
        speed: number;
      } | null>(selectedSubClips.length).fill(null);
      let nextIdx = 0;
      let doneCount = 0;
      let firstError: unknown = null;
      const MAX_TTS_CONCURRENCY = Math.min(5, selectedSubClips.length);

      const runWorker = async () => {
        while (nextIdx < selectedSubClips.length && !abortController.signal.aborted) {
          const curIdx = nextIdx++;
          const sub = selectedSubClips[curIdx];
          const text = sub.subtitleText!.trim();
          try {
            const cueLang =
              ttsSourceTrack === 'bilingual'
                ? detectCueTtsLanguage(text).shortLang
                : ttsLang === 'auto'
                ? detectCueTtsLanguage(text).shortLang
                : ttsLang;
            const synth = await synthesizeCaptionToAudioClip(
              text,
              cueLang,
              ttsPresetId,
              abortController.signal
            );
            results[curIdx] = synth;
          } catch (err) {
            if (
              abortController.signal.aborted ||
              (err instanceof DOMException && err.name === 'AbortError')
            ) {
              break;
            }
            if (!firstError) firstError = err;
          } finally {
            doneCount += 1;
            if (!abortController.signal.aborted) {
              setTtsProgress({ done: doneCount, total: selectedSubClips.length });
            }
          }
        }
      };

      await Promise.all(Array.from({ length: MAX_TTS_CONCURRENCY }, () => runWorker()));

      const createdAudioClips: TimelineClip[] = [];
      const candidateAudioTracks = [1, 7, ...STACKED_AUDIO_TRACK_INDICES];
      const existingNonTtsSpans = clips
        .filter((c) => !c.disabled && !c.id.startsWith('tts-aud-'))
        .map((c) => ({ trackIndex: c.trackIndex, start: c.startTime, end: c.startTime + c.duration }));
      const trackBusyEndMap = new Map<number, number>();
      const usedExtraTracks = new Set<number>();
      let failedCount = 0;
      const batchStamp = Date.now();

      for (let i = 0; i < selectedSubClips.length; i++) {
        const synth = results[i];
        if (!synth) {
          failedCount += 1;
          continue;
        }
        const sub = selectedSubClips[i];
        const nextSub = i + 1 < selectedSubClips.length ? selectedSubClips[i + 1] : null;
        const text = sub.subtitleText!.trim();
        const { mediaUrl, duration: speechDur, sourceDuration, sourceIn, waveformPeaks } = synth;
        const timing = computeDubbingClipTiming(
          sub.startTime,
          sub.duration,
          nextSub ? nextSub.startTime : null,
          speechDur,
          ttsSyncMode
        );
        const clipDuration = timing.duration;
        const clipSpeed = timing.speed;

        let assignedTrack = candidateAudioTracks.find((trIdx) => {
          const busyEnd = trackBusyEndMap.get(trIdx) ?? -1;
          if (sub.startTime < busyEnd - 0.015) return false;
          return !existingNonTtsSpans.some(
            (s) =>
              s.trackIndex === trIdx &&
              sub.startTime < s.end - 0.015 &&
              sub.startTime + clipDuration > s.start + 0.015
          );
        });
        if (assignedTrack === undefined) {
          assignedTrack = candidateAudioTracks[candidateAudioTracks.length - 1];
        }
        trackBusyEndMap.set(
          assignedTrack,
          Math.max(trackBusyEndMap.get(assignedTrack) ?? 0, sub.startTime + clipDuration)
        );
        if (assignedTrack !== 1) usedExtraTracks.add(assignedTrack);

        createdAudioClips.push({
          id: `tts-aud-${batchStamp}-${i}`,
          name: `TTS: ${text.slice(0, 24)}`,
          filePath: `tts/${text.slice(0, 20)}.mp3`,
          mediaKind: 'audio',
          trackIndex: assignedTrack,
          startTime: sub.startTime,
          duration: clipDuration,
          sourceDuration,
          sourceIn,
          speed: clipSpeed,
          keepPitch: true,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          colorHex: '#1E4D5C',
          mediaUrl,
          waveformPeaks,
        });
      }

      if (createdAudioClips.length === 0 && firstError && !abortController.signal.aborted) {
        throw firstError;
      }

      const oldTtsUrls = clipsRef.current
        .filter((c) => c.id.startsWith('tts-aud-') && c.mediaUrl)
        .map((c) => c.mediaUrl);

      if (batchTtsAbortRef.current !== abortController) {
        revokeDetachedBlobUrls(createdAudioClips.map((c) => c.mediaUrl), []);
        return;
      }

      if (abortController.signal.aborted) {
        revokeDetachedBlobUrls(createdAudioClips.map((c) => c.mediaUrl), []);
        showToast('Đã dừng quá trình tạo giọng nói AI.');
        return;
      }

      if (usedExtraTracks.size > 0) {
        ensureTracksForClips(createdAudioClips);
      }
      const nextTtsUrls = createdAudioClips.map((c) => {
        registerObjectUrl(c.mediaUrl);
        return c.mediaUrl;
      });
      revokeDetachedBlobUrls(oldTtsUrls, nextTtsUrls);

      commitClips((prev) => [
        ...prev.filter((c) => !c.id.startsWith('tts-aud-')),
        ...createdAudioClips,
      ]);
      showToast(
        failedCount > 0
          ? `Đã tạo ${createdAudioClips.length}/${selectedSubClips.length} thanh giọng đọc (${failedCount} đoạn lỗi).`
          : `Đã tạo ${createdAudioClips.length} thanh âm thanh giọng đọc lên Timeline!`
      );
    } catch (err) {
      if (abortController.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        showToast('Đã dừng quá trình tạo giọng nói AI.');
      } else {
        showToast(`Lỗi tạo giọng đọc: ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      if (batchTtsAbortRef.current === abortController) {
        batchTtsAbortRef.current = null;
        setIsGeneratingTts(false);
        setTtsProgress({ done: 0, total: 0 });
      }
    }
  };

  const stopSubtitleTtsPreview = () => {
    ttsSpeakSeqRef.current += 1;
    if (ttsPreviewAudioRef.current) {
      try {
        ttsPreviewAudioRef.current.pause();
        ttsPreviewAudioRef.current.src = '';
      } catch {
        // Ignore audio element cleanup errors
      }
      ttsPreviewAudioRef.current = null;
    }
    if (ttsPreviewBlobUrlRef.current) {
      URL.revokeObjectURL(ttsPreviewBlobUrlRef.current);
      ttsPreviewBlobUrlRef.current = null;
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore Web Speech cancellation errors
    }
    setLoadingNoteClipId(null);
    setSpeakingNoteClipId(null);
  };

  useEffect(() => {
    return () => {
      stopSubtitleTtsPreview();
    };
  }, []);

  const detectCueTtsLanguage = (text: string): { bcp47: string; shortLang: string } => {
    if (/[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF]/.test(text)) {
      return { bcp47: 'ja-JP', shortLang: 'ja' };
    }
    if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(text)) {
      return { bcp47: 'ko-KR', shortLang: 'ko' };
    }
    if (/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(text)) {
      return { bcp47: 'zh-CN', shortLang: 'zh' };
    }
    if (/[\u0102\u0103\u00C2\u00E2\u0110\u0111\u00CA\u00EA\u00D4\u00F4\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/i.test(text)) {
      return { bcp47: 'vi-VN', shortLang: 'vi' };
    }
    const bcp47Map: Record<string, string> = {
      vi: 'vi-VN',
      en: 'en-US',
      ja: 'ja-JP',
      ko: 'ko-KR',
      zh: 'zh-CN',
      fr: 'fr-FR',
      es: 'es-ES',
      de: 'de-DE',
      th: 'th-TH',
      id: 'id-ID',
    };
    const rawLang = (ttsLang || '').trim();
    const baseLang = rawLang.split('-')[0].toLowerCase();
    if (!rawLang || baseLang === 'auto') {
      return { bcp47: 'en-US', shortLang: 'en' };
    }
    return {
      bcp47: rawLang.includes('-') ? rawLang : bcp47Map[baseLang] || 'en-US',
      shortLang: baseLang || 'en',
    };
  };

  const waitForSpeechVoices = async (): Promise<SpeechSynthesisVoice[]> => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const existing = window.speechSynthesis.getVoices();
    if (existing.length > 0) return existing;
    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
        window.clearTimeout(timer);
        resolve(window.speechSynthesis.getVoices());
      };
      const timer = window.setTimeout(finish, 850);
      window.speechSynthesis.addEventListener?.('voiceschanged', finish, { once: true });
    });
  };

  const speakViaBrowserSpeechSynthesis = async (
    cleanText: string,
    bcp47: string,
    shortLang: string,
    preset: (typeof TTS_VOICE_PRESETS)[number],
    targetKey: string,
    seqId: number
  ) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setLoadingNoteClipId(null);
      setSpeakingNoteClipId(null);
      showToast(
        language === 'en'
          ? 'This browser does not support Web Speech synthesis and /api/tts is unavailable.'
          : 'Trình duyệt không hỗ trợ đọc giọng nói và dịch vụ /api/tts chưa sẵn sàng.'
      );
      return;
    }

    const voices = await waitForSpeechVoices();
    if (ttsSpeakSeqRef.current !== seqId) return;

    if (voices.length === 0) {
      setLoadingNoteClipId(null);
      setSpeakingNoteClipId(null);
      showToast(
        language === 'en'
          ? 'No speech voices installed in this browser. Install OS TTS voices or connect /api/tts.'
          : 'Trình duyệt chưa có giọng đọc (Speech Voices). Hãy cài giọng đọc hệ thống hoặc kết nối /api/tts.'
      );
      return;
    }

    const lowerBcp = bcp47.toLowerCase();
    const exactLangVoices = voices.filter((v) => v.lang.toLowerCase() === lowerBcp);
    const prefixLangVoices =
      exactLangVoices.length > 0
        ? exactLangVoices
        : voices.filter((v) => v.lang.toLowerCase().startsWith(shortLang));
    const pool = prefixLangVoices.length > 0 ? prefixLangVoices : voices;
    const genderMatch = pool.find((v) => {
      const n = v.name.toLowerCase();
      return preset.gender === 'female'
        ? n.includes('female') ||
            n.includes('nu') ||
            n.includes('hoaimy') ||
            n.includes('xiaoxiao') ||
            n.includes('nanami') ||
            n.includes('sunhi') ||
            n.includes('aria') ||
            n.includes('zira') ||
            n.includes('samantha') ||
            n.includes('linh') ||
            n.includes('mai')
        : n.includes('male') ||
            n.includes('nam') ||
            n.includes('namminh') ||
            n.includes('yunxi') ||
            n.includes('keita') ||
            n.includes('injoon') ||
            n.includes('guy') ||
            n.includes('david') ||
            n.includes('alex');
    });
    const chosenVoice = genderMatch || pool[0];

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = chosenVoice?.lang || bcp47;
      if (chosenVoice) utter.voice = chosenVoice;
      utter.rate = preset ? preset.rate : 1.05;
      utter.pitch = preset ? preset.pitch : 1.0;
      utter.onstart = () => {
        if (ttsSpeakSeqRef.current === seqId) {
          setLoadingNoteClipId(null);
          setSpeakingNoteClipId(targetKey);
        }
      };
      utter.onend = () => {
        if (ttsSpeakSeqRef.current === seqId) {
          setLoadingNoteClipId(null);
          setSpeakingNoteClipId(null);
        }
      };
      utter.onerror = () => {
        if (ttsSpeakSeqRef.current === seqId) {
          setLoadingNoteClipId(null);
          setSpeakingNoteClipId(null);
        }
      };
      setLoadingNoteClipId(null);
      setSpeakingNoteClipId(targetKey);
      window.speechSynthesis.speak(utter);
    } catch {
      if (ttsSpeakSeqRef.current === seqId) {
        setLoadingNoteClipId(null);
        setSpeakingNoteClipId(null);
        showToast(
          language === 'en'
            ? 'Unable to start browser speech playback.'
            : 'Không thể phát giọng đọc trên trình duyệt.'
        );
      }
    }
  };

  // Text-to-Speech (TTS): Neural /api/tts first -> HTMLAudioElement -> Web Speech API fallback
  const handleSpeakSubtitleTts = async (textToSpeak: string, clipId?: string) => {
    const cleanText = textToSpeak.trim();
    const targetKey = clipId || '__inline_tts__';
    if (speakingNoteClipId === targetKey || loadingNoteClipId === targetKey) {
      stopSubtitleTtsPreview();
      return;
    }
    if (!cleanText) return;

    stopSubtitleTtsPreview();
    const seqId = ttsSpeakSeqRef.current;
    const detected = detectCueTtsLanguage(cleanText);
    const preset = TTS_VOICE_PRESETS.find((p) => p.id === ttsPresetId) || TTS_VOICE_PRESETS[0];

    setLoadingNoteClipId(targetKey);

    let neuralBlob: Blob | null = null;
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 4500);
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          lang: detected.shortLang,
          gender: preset.gender,
          rate: preset.ssmlRate || '+0%',
          pitch: preset.ssmlPitch || '+0Hz',
          style: preset.style || 'warm',
        }),
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      if (resp.ok && (resp.headers.get('content-type') || '').includes('audio')) {
        const b = await resp.blob();
        if (b.size > 200) neuralBlob = b;
      }
    } catch {
      // Fallback to browser SpeechSynthesis
    }

    if (ttsSpeakSeqRef.current !== seqId) return;

    if (neuralBlob) {
      const blobUrl = URL.createObjectURL(neuralBlob);
      ttsPreviewBlobUrlRef.current = blobUrl;
      const audio = new Audio(blobUrl);
      ttsPreviewAudioRef.current = audio;
      audio.onended = () => {
        if (ttsSpeakSeqRef.current === seqId) {
          stopSubtitleTtsPreview();
        }
      };
      audio.onerror = () => {
        if (ttsSpeakSeqRef.current === seqId) {
          stopSubtitleTtsPreview();
          void speakViaBrowserSpeechSynthesis(
            cleanText,
            detected.bcp47,
            detected.shortLang,
            preset,
            targetKey,
            seqId
          );
        }
      };
      try {
        setLoadingNoteClipId(null);
        setSpeakingNoteClipId(targetKey);
        await audio.play();
        return;
      } catch {
        if (ttsSpeakSeqRef.current !== seqId) return;
        stopSubtitleTtsPreview();
      }
    }

    await speakViaBrowserSpeechSynthesis(
      cleanText,
      detected.bcp47,
      detected.shortLang,
      preset,
      targetKey,
      seqId
    );
  };

  // Insert generated TTS audio clip for a single timeline note/caption at the current playhead
  const handleInsertSingleNoteTtsAudio = async (sub: TimelineClip) => {
    const cleanText = (sub.subtitleText || sub.name || '').trim();
    if (!cleanText) return;
    if (singleNoteTtsAbortRef.current) {
      singleNoteTtsAbortRef.current.abort();
    }
    const noteAbort = new AbortController();
    singleNoteTtsAbortRef.current = noteAbort;
    const insertStartSec = Number(Math.max(0, playheadSecRef.current).toFixed(2));
    setInsertingAudioNoteId(sub.id);
    try {
      const detected = detectCueTtsLanguage(cleanText);
      const { mediaUrl, duration, sourceDuration, sourceIn, waveformPeaks, speed } = await synthesizeCaptionToAudioClip(
        cleanText,
        detected.shortLang,
        ttsPresetId,
        noteAbort.signal
      );
      if (noteAbort.signal.aborted || singleNoteTtsAbortRef.current !== noteAbort) {
        if (mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(mediaUrl);
        return;
      }
      registerObjectUrl(mediaUrl);

      const currentClips = clipsRef.current;
      const audioTrackIndices = timelineTracks
        .filter((t) => t.kind === 'audio')
        .map((t) => t.index)
        .sort((a, b) => a - b);
      const hasOverlapOnTrack = (trackIdx: number) =>
        currentClips.some(
          (c) =>
            c.trackIndex === trackIdx &&
            insertStartSec < c.startTime + c.duration - 0.05 &&
            insertStartSec + duration > c.startTime + 0.05
        );

      let assignedTrack = audioTrackIndices.find((idx) => !hasOverlapOnTrack(idx));
      if (assignedTrack === undefined) {
        const existingIndices = new Set(timelineTracks.map((t) => t.index));
        const nextCandidate = STACKED_AUDIO_TRACK_INDICES.find((idx) => !existingIndices.has(idx));
        assignedTrack =
          nextCandidate ??
          Math.max(18, ...timelineTracks.map((t) => t.index)) + 1;
        const newAudioTrackIndex = assignedTrack;
        setTimelineTracks((prev) => {
          if (prev.some((t) => t.index === newAudioTrackIndex)) return prev;
          return [...prev, buildDynamicTrackDef(newAudioTrackIndex, 'audio', prev)];
        });
      }

      const newClipId = `tts-note-aud-${Date.now()}`;
      const newAudioClip: TimelineClip = {
        id: newClipId,
        name: `TTS: ${cleanText.slice(0, 24)}`,
        filePath: `TTS/${cleanText.slice(0, 20)}.mp3`,
        mediaKind: 'audio',
        trackIndex: assignedTrack,
        startTime: insertStartSec,
        duration,
        sourceIn,
        sourceDuration,
        speed,
        keepPitch: true,
        volume: 100,
        flipH: false,
        cropRatio: 1.0,
        colorHex: '#1E4D5C',
        mediaUrl,
        waveformPeaks,
      };
      commitClips((prev) => [...prev, newAudioClip]);
      showToast(
        language === 'en'
          ? `Added TTS audio clip at ${insertStartSec.toFixed(2)}s!`
          : `Đã chèn giọng đọc TTS tại ${insertStartSec.toFixed(2)}s trên rãnh Âm thanh!`
      );
    } catch (err) {
      if (noteAbort.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      showToast(
        language === 'en'
          ? `TTS insert error: ${err instanceof Error ? err.message : String(err)}`
          : `Lỗi tạo audio TTS: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      if (singleNoteTtsAbortRef.current === noteAbort) {
        singleNoteTtsAbortRef.current = null;
      }
      setInsertingAudioNoteId((curr) => (curr === sub.id ? null : curr));
    }
  };

  // Resize clip left/right edge by dragging handles (Strictly capped by original source media duration)
  const handleResizeClipEdge = (
    clipId: string,
    edge: 'left' | 'right',
    deltaSec: number
  ) => {
    commitClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        const speed = c.speed && c.speed > 0 ? c.speed : 1.0;
        const isStillImage = isImageMediaClip(c);
        const effectiveSourceDur = isStillImage
          ? Infinity
          : c.sourceDuration && c.sourceDuration > 0
          ? c.sourceDuration
          : c.trackIndex === 0
          ? c.duration
          : Infinity;
        const maxTimelineDur = Math.max(0.4, (effectiveSourceDur - (c.sourceIn || 0)) / speed);

        if (edge === 'left') {
          const maxDelta = c.duration - 0.4;
          const minLeftDelta =
            !isStillImage && c.sourceDuration && c.sourceDuration > 0
              ? -(c.sourceIn || 0) / speed
              : -Infinity;
          const clamped = Math.max(-c.startTime, minLeftDelta, Math.min(maxDelta, deltaSec));
          return {
            ...c,
            startTime: Number((c.startTime + clamped).toFixed(2)),
            sourceIn: Number(Math.max(0, (c.sourceIn || 0) + clamped * speed).toFixed(2)),
            duration: Number((c.duration - clamped).toFixed(2)),
          };
        } else {
          const desiredDur = Number((c.duration + deltaSec).toFixed(2));
          const newDur = Math.max(0.4, Math.min(maxTimelineDur, desiredDur));
          return { ...c, duration: newDur };
        }
      }),
      `clip:${clipId}:resize:${edge}`
    );
  };

  // Capture Cover Frame ("Ảnh bìa") & Add Snapshot to Media Pool
  const handleCaptureCover = () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    try {
      const fullPngUrl = canvas.toDataURL('image/png');
      let thumbJpegUrl = fullPngUrl;
      const maxEdge = 720;
      if (canvas.width > 0 && canvas.height > 0) {
        const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = Math.max(2, Math.round(canvas.width * scale));
        thumbCanvas.height = Math.max(2, Math.round(canvas.height * scale));
        const tCtx = thumbCanvas.getContext('2d');
        if (tCtx) {
          tCtx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
          thumbJpegUrl = thumbCanvas.toDataURL('image/jpeg', 0.84);
        }
      }
      setCoverDataUrl(thumbJpegUrl);
      const snapName = `Snapshot_${playheadSec.toFixed(1)}s.png`;
      setMediaCards((prev) => [
        {
          id: `snap-${Date.now()}`,
          name: snapName,
          duration: defaultImageDuration,
          timeLabel: `00:0${Math.round(defaultImageDuration)}`,
          type: 'video',
          added: false,
          gradient: 'linear-gradient(135deg, #00CAE0 0%, #0284C7 100%)',
          mediaUrl: fullPngUrl,
          thumbnailUrl: thumbJpegUrl,
        },
        ...prev,
      ]);
      const a = document.createElement('a');
      a.href = fullPngUrl;
      a.download = `${projectName.replace(/\s+/g, '_')}_${snapName}`;
      a.click();
      showToast('Đã chụp ảnh tĩnh .PNG, lưu vào Kho Phương tiện và tải xuống!');
    } catch {
      showToast('Không thể chụp ảnh bìa từ khung hình hiện tại (thử bật video trước).');
    }
  };

  // TDOCUT Project JSON Export & Import (.tdocut.json)
  const handleExportTdoCutProject = () => {
    const json = serializeTdoCutProject(
      projectName,
      aspectRatio,
      clips,
      markInSec,
      markOutSec
    );
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.replace(/\s+/g, '_')}.tdocut.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      language === 'en'
        ? 'Exported TDOCUT project file (.tdocut.json)!'
        : 'Đã xuất dự án chuẩn TDOCUT (.tdocut.json)!'
    );
  };

  const handleImportTdoCutProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseTdoCutProject(text);
      if (parsed && parsed.clips.length > 0) {
        const repaired = repairOverlappingTrackClips(parsed.clips);
        resetAiDirectorSession();
        ensureTracksForClips(repaired.clips);
        commitClips(repaired.clips);
        setProjectName(parsed.projectName);
        if (parsed.aspectRatio) {
          setAspectRatio(parsed.aspectRatio as AspectRatioOption);
        }
        setMarkInSec(parsed.markInSec);
        setMarkOutSec(parsed.markOutSec);
        showToast(
          language === 'en'
            ? `Loaded TDOCUT project "${parsed.projectName}" (${parsed.clips.length} clips)!`
            : `Đã mở dự án TDOCUT "${parsed.projectName}" (${parsed.clips.length} clips)!`
        );
      } else {
        showToast(
          language === 'en'
            ? 'Selected .tdocut.json file contains no clips or is invalid.'
            : 'Tệp .tdocut.json không hợp lệ hoặc chưa có clip nào.'
        );
      }
    } catch {
      showToast(
        language === 'en'
          ? 'Could not read .tdocut.json project file.'
          : 'Không thể đọc tệp dự án .tdocut.json (sai định dạng JSON).'
      );
    }
    e.target.value = '';
  };

  // Range Ripple Trim ([In .. Out])
  const handleRippleTrimRange = (mode: 'keep_inside' | 'ripple_delete_inside') => {
    const inT = markInSec ?? 0;
    const outT = markOutSec ?? Math.max(inT + 2, playheadSec);
    if (Math.abs(outT - inT) < 0.1) {
      return;
    }
    commitClips((prev) => rippleTrimTimelineRange(prev, inT, outT, mode, trackLocks));
    setPlayheadSec(mode === 'keep_inside' ? 0 : Math.min(inT, outT));
    setMarkInSec(null);
    setMarkOutSec(null);
    showToast(
      mode === 'keep_inside'
        ? `TDOCUT: Đã cắt gọn Timeline chỉ giữ vùng [${inT.toFixed(1)}s .. ${outT.toFixed(1)}s]!`
        : `TDOCUT: Đã xóa vùng [${inT.toFixed(1)}s .. ${outT.toFixed(1)}s] và tự động khép khoảng trống!`
    );
  };

  // Smart Silence & Dead-Air Remover (Self-hosted FFmpeg/Python waveform silencedetect + heuristic fallback)
  const handleRemoveDeadAirSilence = async () => {
    const primaryMediaClip = clips.find(
      (c) =>
        (c.trackIndex === 0 || c.trackIndex === 1) &&
        !c.disabled &&
        !c.muted &&
        Boolean(c.mediaUrl) &&
        c.mediaKind !== 'image'
    );

    if (primaryMediaClip?.mediaUrl) {
      try {
        const silRes = await detectSilenceViaLocalPython(primaryMediaClip.mediaUrl, {
          noiseDb: -34,
          minSilenceSec: 0.45,
          minKeepSec: 0.25,
        });
        if (silRes) {
          const clipSrcStart = primaryMediaClip.sourceIn || 0;
          const clipSpd = Math.max(0.25, Math.min(4.0, primaryMediaClip.speed || 1));
          const clipSrcEnd = clipSrcStart + primaryMediaClip.duration * clipSpd;
          const clippedKeeps = silRes.keepSegments
            .map((k) => {
              const s = Math.max(clipSrcStart, k.start_sec);
              const e = Math.min(clipSrcEnd, k.end_sec);
              return { s, e, dur: Number(((e - s) / clipSpd).toFixed(2)) };
            })
            .filter((k) => k.dur >= 0.25);

          if (silRes.silenceSegments.length > 0 && clippedKeeps.length > 0 && clippedKeeps.length > 1) {
            let cursor = primaryMediaClip.startTime;
            const splitParts: TimelineClip[] = clippedKeeps.map((k, idx) => {
              const part: TimelineClip = {
                ...primaryMediaClip,
                id: `${primaryMediaClip.id}-sil-${idx + 1}`,
                name: `${primaryMediaClip.name} (${idx + 1})`,
                startTime: Number(cursor.toFixed(2)),
                duration: k.dur,
                sourceIn: Number(k.s.toFixed(2)),
              };
              cursor += k.dur;
              return part;
            });
            const removedSec = Number(
              Math.max(0, primaryMediaClip.duration - (cursor - primaryMediaClip.startTime)).toFixed(2)
            );
            if (removedSec >= 0.15) {
              commitClips((prev) =>
                packTrackClipsContiguously(
                  prev.flatMap((c) => (c.id === primaryMediaClip.id ? splitParts : [c])),
                  primaryMediaClip.trackIndex
                )
              );
              showToast(
                `TDOCUT Engine (FFmpeg/Python): Đã cắt bỏ ${removedSec}s khoảng lặng âm thanh thật (${splitParts.length} đoạn)!`
              );
              return;
            }
          } else if (silRes.silenceSegments.length === 0) {
            showToast('TDOCUT Engine (FFmpeg): Không phát hiện khoảng lặng thừa trên clip.');
            return;
          }
        }
      } catch {
        // Fallback smoothly to timeline heuristic
      }
    }

    const res = removeTimelineDeadAirAndSilence(clips, 0.14);
    if (res.trimmedClipsCount === 0 && res.removedSec === 0) {
      showToast('Không có khoảng lặng thừa nào cần cắt bỏ.');
      return;
    }
    commitClips(res.clips);
    showToast(
      `TDOCUT AI: Đã cắt bỏ ${res.removedSec}s khoảng lặng trên ${res.trimmedClipsCount} cảnh video!`
    );
  };

  // Auto-Beat Sync (Self-hosted Python/FFmpeg BPM beat detection when markers are empty)
  const handleSyncVideoClipsToBeats = async () => {
    let beatTimes = markers.map((m) => m.timeSec);
    let detectedBpmMsg = '';

    if (beatTimes.length < 2) {
      const audioSourceClip =
        clips.find((c) => c.trackIndex === 1 && !c.disabled && Boolean(c.mediaUrl)) ||
        clips.find((c) => c.trackIndex === 0 && !c.disabled && Boolean(c.mediaUrl));
      if (audioSourceClip?.mediaUrl) {
        try {
          const beatRes = await detectBeatsViaLocalPython(audioSourceClip.mediaUrl, {
            sensitivity: 1.35,
            minIntervalSec: 0.28,
          });
          if (beatRes && beatRes.beatTimestampsSec.length >= 2) {
            beatTimes = beatRes.beatTimestampsSec;
            const autoMarkers: TimelineMarker[] = beatTimes.slice(0, 64).map((t, idx) => ({
              id: `beat-py-${Date.now()}-${idx}`,
              timeSec: Number(t.toFixed(2)),
              label: `Beat ${idx + 1}`,
              color: '#00CAE0',
            }));
            setMarkers((prev) => [...prev, ...autoMarkers]);
            if (beatRes.estimatedBpm > 0) {
              detectedBpmMsg = ` (${Math.round(beatRes.estimatedBpm)} BPM · Python/FFmpeg)`;
            }
          }
        } catch {
          // Fall back to default fixed beat grid inside syncVideoClipsToBeats
        }
      }
    }

    const res = syncVideoClipsToBeats(clips, beatTimes);
    commitClips(res.clips);
    showToast(
      `TDOCUT Beat Sync: Đã khớp ${res.syncedCount} điểm cắt video theo nhịp ${res.beatStepSec}s${detectedBpmMsg}!`
    );
  };

  // Save current timeline as a Sub-project ("Dự án con")
  const handleSaveSubProject = (customName?: string) => {
    const nowIso = new Date().toISOString();
    const activeCount = subProjects.filter((s) => !s.isDeletedInTrash).length;
    const newSub: SubProjectItem = {
      id: `sub-${Date.now()}`,
      name:
        customName ||
        `Dự án #${activeCount + 1} (${clips.filter((c) => c.trackIndex === 0).length} clips)`,
      createdAt: nowIso,
      updatedAt: nowIso,
      aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
      durationSec: totalTimelineDuration,
      thumbnailUrl: coverDataUrl || undefined,
      clips: clips.map((c) => ({ ...c })),
      metadata: {
        markers,
        mediaCards: serializeMediaCardsForMetadata(mediaCards),
      },
    };
    setSubProjects((prev) => [newSub, ...prev]);
    void trackProjectSave(
      saveProject(newSub as StoredProject).then(() => refreshStorageStats())
    ).catch(() => {});
    showToast(`Đã lưu "${newSub.name}" vào danh sách Dự án!`);
  };

  // Matrix Batch Generator handler
  const handleGenerateMatrixBatch = (cfg: {
    startOrder: number;
    endOrder: number;
    targetDurationSec: number;
    enableSubClipSlicing: boolean;
    minSliceSec: number;
    maxSliceSec: number;
    variantCount: number;
  }) => {
    const generatedSubs: SubProjectItem[] = [];
    let latestTimeline = clips;

    for (let i = 1; i <= cfg.variantCount; i++) {
      let working = clips.map((c) => ({ ...c }));
      if (cfg.enableSubClipSlicing) {
        working = batchTrimClips(working, [cfg.minSliceSec, cfg.maxSliceSec]);
      }
      working = shuffleVideoClipsInRange(
        working,
        cfg.startOrder,
        cfg.endOrder,
        i * 97 + Date.now(),
        cfg.targetDurationSec
      );
      latestTimeline = working;
      generatedSubs.push({
        id: `batch-var-${Date.now()}-${i}`,
        name: `Biến thể AI #${i} (${cfg.targetDurationSec}s · Clip ${cfg.startOrder}-${cfg.endOrder})`,
        createdAt: new Date().toLocaleTimeString('vi-VN'),
        aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
        clips: working,
      });
    }

    commitClips(latestTimeline);
    setSubProjects((prev) => [...generatedSubs, ...prev]);
    setSidebarFolder('subproject');
    setTopLeftCategory('media');
  };

  // Live Microphone Voiceover Recorder (Track 1 Audio)
  const handleToggleVoiceoverRecording = async () => {
    if (isRecordingVoiceover && voiceoverRecorderRef.current) {
      voiceoverRecorderRef.current.stop();
      setIsRecordingVoiceover(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Trình duyệt không hỗ trợ thu âm trực tiếp từ Micro!');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      voiceoverRecorderRef.current = recorder;
      const startTs = Date.now();
      const insertAtSec = Number(playheadSec.toFixed(2));

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        registerObjectUrl(url);
        const dur = Number(Math.max(1.0, (Date.now() - startTs) / 1000).toFixed(2));
        const name = `Voiceover_${new Date().toLocaleTimeString('vi-VN').replace(/:/g, '')}.webm`;

        setMediaCards((prev) => [
          {
            id: `vo-card-${Date.now()}`,
            name,
            duration: dur,
            timeLabel: formatTimecode(dur),
            type: 'audio',
            added: true,
            gradient: 'linear-gradient(135deg, #0284C7 0%, #0EA5E9 100%)',
            mediaUrl: url,
          },
          ...prev,
        ]);

        commitClips((prev) => [
          ...prev,
          {
            id: `vo-${Date.now()}`,
            name,
            filePath: `audio/${name}`,
            trackIndex: 1,
            mediaKind: 'audio',
            startTime: insertAtSec,
            duration: dur,
            sourceDuration: dur,
            sourceIn: 0,
            speed: 1.0,
            volume: 100,
            flipH: false,
            cropRatio: 1.0,
            scale: 100,
            colorHex: '#0EA5E9',
            mediaUrl: url,
          },
        ]);
        showToast(`Đã lưu bản thu âm "${name}" (${dur.toFixed(1)}s) vào rãnh Âm thanh!`);
      };

      recorder.start(200);
      setIsRecordingVoiceover(true);
      showToast('Đang thu âm lồng tiếng từ Micro... Bấm nút Micro lần nữa để dừng.');
    } catch {
      setIsRecordingVoiceover(false);
      showToast('Không thể truy cập Microphone — vui lòng cấp quyền Micro trong trình duyệt.');
    }
  };

  // AI Scene Cut handler ("Bắt đầu cắt clip" - Pixel histogram delta detection + interval fallback)
  const handleRunAiSceneSplit = async (cfg: {
    mode: 'auto_scene' | 'fixed_interval';
    sensitivity: number;
    intervalSec: number;
    randomRange: boolean;
    minSec: number;
    maxSec: number;
  }) => {
    const baseClip =
      currentClip && currentClip.trackIndex === 0
        ? currentClip
        : clips.find((c) => c.trackIndex === 0);

    const sourceName = baseClip ? baseClip.name.replace(/\.[^.]+$/, '') : 'Movie_Master';
    const palette = ['#0D9488', '#0E7490', '#0284C7', '#115E59', '#0369A1', '#0891B2'];
    const totalDur = Math.max(3, baseClip?.sourceDuration || baseClip?.duration || 16);

    const detectedBoundaries: Array<{ startIn: number; dur: number }> = [];

    let sceneEngineUsed = '';
    if (
      cfg.mode === 'auto_scene' &&
      baseClip?.mediaUrl &&
      baseClip.mediaKind !== 'image' &&
      !(/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(baseClip.name))
    ) {
      // Self-Hosted Desktop Fast Path: PySceneDetect / FFmpeg native scene-cut via Python bridge
      try {
        const mappedThreshold = Number(
          Math.max(0.12, Math.min(0.65, 0.58 - cfg.sensitivity * 0.0045)).toFixed(3)
        );
        const pyScenes = await detectScenesViaLocalPython(baseClip.mediaUrl, {
          threshold: mappedThreshold,
          minSceneLenSec: 0.9,
        });
        if (pyScenes && pyScenes.scenes.length > 1) {
          for (const sc of pyScenes.scenes) {
            if (sc.duration_sec >= 0.4) {
              detectedBoundaries.push({
                startIn: Number(sc.start_sec.toFixed(2)),
                dur: Number(sc.duration_sec.toFixed(2)),
              });
            }
          }
          sceneEngineUsed = pyScenes.engine;
        }
      } catch {
        // Fallback to browser <video> pixel probe below
      }
    }

    if (
      detectedBoundaries.length === 0 &&
      cfg.mode === 'auto_scene' &&
      baseClip?.mediaUrl &&
      baseClip.mediaKind !== 'image' &&
      !(/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(baseClip.name))
    ) {
      try {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.crossOrigin = 'anonymous';
        video.src = baseClip.mediaUrl;
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => reject(new Error('timeout')), 4500);
          video.onloadedmetadata = () => {
            window.clearTimeout(timer);
            resolve();
          };
          video.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error('load_error'));
          };
        });

        const probeDur = Math.min(video.duration || totalDur, 120);
        const canvas = document.createElement('canvas');
        canvas.width = 48;
        canvas.height = 27;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx && probeDur > 1.2) {
          const sampleStep = Math.max(0.4, Math.min(1.2, probeDur / 32));
          const cutThreshold = Math.max(14, 54 - cfg.sensitivity * 0.38);
          let prevData: Uint8ClampedArray | null = null;
          const cutPoints: number[] = [0];

          for (let t = 0.2; t < probeDur - 0.5; t += sampleStep) {
            video.currentTime = t;
            await new Promise<void>((res) => {
              const tid = window.setTimeout(res, 220);
              video.onseeked = () => {
                window.clearTimeout(tid);
                res();
              };
            });
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const curr = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            if (prevData) {
              let diffSum = 0;
              const pxCount = canvas.width * canvas.height;
              for (let k = 0; k < curr.length; k += 4) {
                diffSum +=
                  (Math.abs(curr[k] - prevData[k]) +
                    Math.abs(curr[k + 1] - prevData[k + 1]) +
                    Math.abs(curr[k + 2] - prevData[k + 2])) /
                  3;
              }
              const meanDiff = diffSum / pxCount;
              const lastCut = cutPoints[cutPoints.length - 1];
              if (meanDiff >= cutThreshold && t - lastCut >= 1.2) {
                cutPoints.push(Number(t.toFixed(2)));
              }
            }
            prevData = new Uint8ClampedArray(curr);
          }

          if (cutPoints.length > 1) {
            cutPoints.push(Number(probeDur.toFixed(2)));
            for (let i = 0; i < cutPoints.length - 1; i++) {
              const d = Number((cutPoints[i + 1] - cutPoints[i]).toFixed(2));
              if (d >= 0.6) {
                detectedBoundaries.push({ startIn: cutPoints[i], dur: d });
              }
            }
          }
        }
        video.src = '';
      } catch {
        // Fallback below if video seeking fails
      }
    }

    if (detectedBoundaries.length === 0) {
      const targetCount =
        cfg.mode === 'auto_scene' ? Math.max(3, Math.round(cfg.sensitivity / 12)) : 6;
      let srcCursor = 0;
      for (let i = 1; i <= targetCount; i++) {
        const sliceDur =
          cfg.mode === 'auto_scene'
            ? Number(Math.max(1.5, totalDur / targetCount).toFixed(2))
            : cfg.randomRange
            ? Number(
                (cfg.minSec + Math.random() * Math.max(0.2, cfg.maxSec - cfg.minSec)).toFixed(1)
              )
            : cfg.intervalSec;
        detectedBoundaries.push({
          startIn: Number((srcCursor % totalDur).toFixed(2)),
          dur: sliceDur,
        });
        srcCursor += sliceDur;
      }
    }

    let cursor = clips
      .filter((c) => c.trackIndex === 0)
      .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

    const newClips: TimelineClip[] = detectedBoundaries.map((seg, idx) => {
      const clipObj: TimelineClip = {
        id: `scene-${Date.now()}-${idx + 1}`,
        name: `${sourceName}_Scene_${String(idx + 1).padStart(2, '0')}.mp4`,
        filePath: baseClip?.filePath || `scenes/${sourceName}_Scene_${String(idx + 1).padStart(2, '0')}.mp4`,
        trackIndex: 0,
        startTime: Number(cursor.toFixed(2)),
        duration: seg.dur,
        sourceIn: seg.startIn,
        sourceDuration: baseClip?.sourceDuration || totalDur,
        speed: 1.0,
        volume: 100,
        flipH: false,
        cropRatio: 1.0,
        scale: 100,
        colorHex: palette[idx % palette.length],
        mediaUrl: baseClip?.mediaUrl,
        thumbnailUrl: baseClip?.thumbnailUrl,
        mediaWidth: baseClip?.mediaWidth,
        mediaHeight: baseClip?.mediaHeight,
        nativeAspectRatio: baseClip?.nativeAspectRatio,
      };
      cursor += seg.dur;
      return clipObj;
    });

    commitClips((prev) => {
      const next = [...prev, ...newClips];
      setRangeEndIndex(next.filter((c) => c.trackIndex === 0).length);
      return next;
    });
    showToast(
      sceneEngineUsed
        ? `Đã tách ${newClips.length} phân cảnh tự động (${sceneEngineUsed}) lên Timeline!`
        : `Đã tách ${newClips.length} phân cảnh tự động lên Timeline!`
    );
  };

  // CapCut Draft JSON & FFmpeg Command previews
  const ratioForDraft: '16:9' | '9:16' = aspectRatio === '9:16' ? '9:16' : '16:9';
  const capcutDraftJson = useMemo(
    () => generateCapCutDraftJson(clips, projectName, ratioForDraft),
    [clips, projectName, ratioForDraft]
  );

  const ffmpegCommandPreview = useMemo(
    () => buildFfmpegMatrixCommand(clips, antiDetect, ratioForDraft, false),
    [clips, antiDetect, ratioForDraft]
  );

  const handleDownloadCapCutDraft = () => {
    const blob = new Blob([JSON.stringify(capcutDraftJson, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tdo_project.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      language === 'en'
        ? 'Exported TDOCUT project file (tdo_project.json)!'
        : 'Đã xuất file tdo_project.json chuẩn TDOCUT!'
    );
  };

  const filteredMediaCards = useMemo(() => {
    return mediaCards.filter((c) => {
      if (
        searchQuery.trim() &&
        !c.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      if (mediaFilterUsage === 'used' && !c.added) return false;
      if (mediaFilterUsage === 'unused' && c.added) return false;
      return true;
    });
  }, [mediaCards, searchQuery, mediaFilterUsage]);

  const videoClipsCount = useMemo(
    () => clips.filter((c) => c.trackIndex === 0).length,
    [clips]
  );

  const stockArtRatio: '16:9' | '9:16' | '1:1' =
    aspectRatio === '9:16' || aspectRatio === '3:4' || aspectRatio === '5.8"'
      ? '9:16'
      : aspectRatio === '1:1'
      ? '1:1'
      : '16:9';

  const STOCK_LIBRARY_ITEMS = useMemo(() => {
    const baseItems: Array<{
      id: string;
      name: string;
      dur: number;
      color: string;
      folder: 'library' | 'brand' | 'cloud';
      tag: string;
      mediaUrl?: string;
      motifConfig?: MotifConfig;
    }> = [
      // Library (Thư viện Phông xanh, Đếm ngược & Intro/Outro)
      {
        id: 'stock-0',
        name: 'Intro_Countdown_321_Neon.mp4',
        dur: 3.0,
        color: '#0D9488',
        folder: 'library',
        tag: 'Đếm ngược',
        motifConfig: {
          presetId: 'countdown',
          title: '3 · 2 · 1 · GO!',
          subtitle: 'TDOCUT STUDIO INTRO',
          accentColor: '#0D9488',
          position: 'center',
        },
      },
      { id: 'stock-1', name: 'GreenScreen_Subscribe_Bell_4K.mp4', dur: 4.0, color: '#10B981', folder: 'library', tag: 'Phông xanh' },
      { id: 'stock-2', name: 'Cinema_Anamorphic_Bars_Overlay.mp4', dur: 6.0, color: '#6366F1', folder: 'library', tag: 'Overlay' },
      { id: 'stock-3', name: 'Outro_ThanksForWatching_Glow.mp4', dur: 5.0, color: '#EC4899', folder: 'library', tag: 'Outro' },
      { id: 'stock-4', name: 'Transition_FilmBurn_Super8.mp4', dur: 2.5, color: '#F59E0B', folder: 'library', tag: 'Film Burn' },
      { id: 'stock-5', name: 'GreenScreen_Like_Share_Follow.mp4', dur: 3.5, color: '#059669', folder: 'library', tag: 'Phông xanh' },
      { id: 'stock-6', name: 'Glitch_Static_TV_NoSignal.mp4', dur: 2.0, color: '#8B5CF6', folder: 'library', tag: 'Hiệu ứng' },
      { id: 'stock-7', name: 'Bokeh_Golden_Particles_Loop.mp4', dur: 8.0, color: '#D97706', folder: 'library', tag: 'Background' },
      {
        id: 'stock-8',
        name: 'Rec_Camera_Viewfinder_Frame.mp4',
        dur: 6.0,
        color: '#EF4444',
        folder: 'library',
        tag: 'Overlay',
        motifConfig: {
          presetId: 'progress_bar',
          title: 'REC · 4K 60FPS',
          subtitle: 'CAMERA VIEWFINDER',
          accentColor: '#EF4444',
          position: 'top',
        },
      },
      { id: 'stock-9', name: 'Cyberpunk_Grid_Tunnel_Loop.mp4', dur: 7.0, color: '#0284C7', folder: 'library', tag: 'Background' },
      { id: 'stock-10', name: 'GreenScreen_Explosion_Meme.mp4', dur: 2.8, color: '#EA580C', folder: 'library', tag: 'Phông xanh' },
      { id: 'stock-11', name: 'Paper_Rip_StopMotion_Intro.mp4', dur: 3.2, color: '#64748B', folder: 'library', tag: 'Intro' },
      // Brand Assets (Tài sản thương hiệu)
      { id: 'brand-0', name: 'TDOCUT_Watermark_Corner.png', dur: 5.0, color: '#0D9488', folder: 'brand', tag: 'Logo Kênh' },
      { id: 'brand-1', name: 'Brand_Intro_Stinger_Pro.mp4', dur: 3.5, color: '#0284C7', folder: 'brand', tag: 'Intro Kênh' },
      {
        id: 'brand-2',
        name: 'LowerThird_Creator_Socials.mp4',
        dur: 4.5,
        color: '#7C3AED',
        folder: 'brand',
        tag: 'Lower Third',
        motifConfig: {
          presetId: 'lower_third',
          title: '@TDOCUT_CREATOR',
          subtitle: 'Subscribe · Like · Follow',
          accentColor: '#7C3AED',
          position: 'bottom',
        },
      },
      {
        id: 'brand-3',
        name: 'Sponsor_Banner_Callout_9x16.mp4',
        dur: 4.0,
        color: '#10B981',
        folder: 'brand',
        tag: 'Banner',
        motifConfig: {
          presetId: 'breaking_ticker',
          title: 'SPONSOR SPOTLIGHT',
          subtitle: 'TDOCUT STUDIO · OFFICIAL CREATOR PARTNER',
          accentColor: '#10B981',
          position: 'bottom',
        },
      },
      { id: 'brand-4', name: 'Outro_EndScreen_2Videos.mp4', dur: 6.0, color: '#E11D48', folder: 'brand', tag: 'End Screen' },
      {
        id: 'brand-5',
        name: 'Official_Badge_Verified_Loop.mp4',
        dur: 4.0,
        color: '#2563EB',
        folder: 'brand',
        tag: 'Huy hiệu',
        motifConfig: {
          presetId: 'kpi_card',
          title: 'VERIFIED CREATOR',
          subtitle: '100% HD STUDIO ASSET',
          accentColor: '#2563EB',
          position: 'top',
          paramValue: 100,
        },
      },
      // Cloud Workspace (Không gian đám mây)
      { id: 'cloud-0', name: 'Cloud_Backup_ProductReview_A.mp4', dur: 6.5, color: '#0891B2', folder: 'cloud', tag: 'Cloud Sync' },
      { id: 'cloud-1', name: 'Cloud_Podcast_CamA_4K.mp4', dur: 8.0, color: '#4F46E5', folder: 'cloud', tag: 'Multi-Cam' },
      { id: 'cloud-2', name: 'Cloud_Podcast_CamB_CloseUp.mp4', dur: 7.5, color: '#7C3AED', folder: 'cloud', tag: 'Multi-Cam' },
      { id: 'cloud-3', name: 'Cloud_BRoll_City_Night_Drone.mp4', dur: 5.5, color: '#0D9488', folder: 'cloud', tag: 'B-Roll 4K' },
      { id: 'cloud-4', name: 'Cloud_Voiceover_Studio_Master.wav', dur: 6.0, color: '#059669', folder: 'cloud', tag: 'Voiceover' },
      { id: 'cloud-5', name: 'Cloud_Thumbnail_Pack_2026.png', dur: 4.0, color: '#D97706', folder: 'cloud', tag: 'Thumbnail' },
      // Real Bundled Stock Photos (24 CC0 high-res studio photographs)
      { id: 'stock-photo-01', name: 'Stock_City_Skyline_Sunset.jpg', dur: 5.0, color: '#0EA5E9', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_01.jpg' },
      { id: 'stock-photo-02', name: 'Stock_Ocean_Coastline_Aerial.jpg', dur: 5.0, color: '#0284C7', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_02.jpg' },
      { id: 'stock-photo-03', name: 'Stock_Mountain_Peak_Mist.jpg', dur: 5.0, color: '#0D9488', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_03.jpg' },
      { id: 'stock-photo-04', name: 'Stock_Forest_Sunlight_Rays.jpg', dur: 5.0, color: '#059669', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_04.jpg' },
      { id: 'stock-photo-05', name: 'Stock_Urban_Architecture_Modern.jpg', dur: 5.0, color: '#475569', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_05.jpg' },
      { id: 'stock-photo-06', name: 'Stock_Workspace_Minimal_Desk.jpg', dur: 5.0, color: '#334155', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_06.jpg' },
      { id: 'stock-photo-07', name: 'Stock_Coffee_Shop_Warm.jpg', dur: 5.0, color: '#B45309', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_07.jpg' },
      { id: 'stock-photo-08', name: 'Stock_Street_Night_Neon.jpg', dur: 5.0, color: '#7C3AED', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_08.jpg' },
      { id: 'stock-photo-09', name: 'Stock_Travel_Road_Horizon.jpg', dur: 5.0, color: '#D97706', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_09.jpg' },
      { id: 'stock-photo-10', name: 'Stock_Autumn_Leaves_Park.jpg', dur: 5.0, color: '#EA580C', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_10.jpg' },
      { id: 'stock-photo-11', name: 'Stock_Lake_Mirror_Reflection.jpg', dur: 5.0, color: '#0891B2', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_11.jpg' },
      { id: 'stock-photo-12', name: 'Stock_Culinary_Gourmet_Plate.jpg', dur: 5.0, color: '#DC2626', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_12.jpg' },
      { id: 'stock-photo-13', name: 'Stock_Portrait_Studio_Soft.jpg', dur: 5.0, color: '#EC4899', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_13.jpg' },
      { id: 'stock-photo-14', name: 'Stock_Technology_Circuit_Dark.jpg', dur: 5.0, color: '#2563EB', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_14.jpg' },
      { id: 'stock-photo-15', name: 'Stock_Minimal_Interior_Room.jpg', dur: 5.0, color: '#64748B', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_15.jpg' },
      { id: 'stock-photo-16', name: 'Stock_Floral_Macro_Spring.jpg', dur: 5.0, color: '#E11D48', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_16.jpg' },
      { id: 'stock-photo-17', name: 'Stock_Desert_Dunes_Golden.jpg', dur: 5.0, color: '#CA8A04', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_17.jpg' },
      { id: 'stock-photo-18', name: 'Stock_Waterfront_Harbor_Day.jpg', dur: 5.0, color: '#0284C7', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_18.jpg' },
      { id: 'stock-photo-19', name: 'Stock_Music_Studio_Gear.jpg', dur: 5.0, color: '#4F46E5', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_19.jpg' },
      { id: 'stock-photo-20', name: 'Stock_Fitness_Morning_Run.jpg', dur: 5.0, color: '#16A34A', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_20.jpg' },
      { id: 'stock-photo-21', name: 'Stock_Bridge_Aerial_Fog.jpg', dur: 5.0, color: '#0F766E', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_21.jpg' },
      { id: 'stock-photo-22', name: 'Stock_Fashion_Editorial_Clean.jpg', dur: 5.0, color: '#9333EA', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_22.jpg' },
      { id: 'stock-photo-23', name: 'Stock_Night_Stars_MilkyWay.jpg', dur: 5.0, color: '#1E3A8A', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_23.jpg' },
      { id: 'stock-photo-24', name: 'Stock_Abstract_Light_Bokeh.jpg', dur: 5.0, color: '#DB2777', folder: 'library', tag: 'Ảnh Stock', mediaUrl: '/assets/stock/stock_24.jpg' },
    ];

    return baseItems.map((item) => {
      const isAudio = item.name.endsWith('.wav');
      const isPhoto = Boolean(item.mediaUrl && item.mediaUrl.endsWith('.jpg'));
      const itemRatio: '16:9' | '9:16' | '1:1' = item.name.includes('9x16')
        ? '9:16'
        : stockArtRatio;
      const artworkUrl = item.mediaUrl || synthesizeStockArtworkDataUrl(
        item.id,
        item.name,
        item.folder,
        itemRatio
      );
      const mediaUrl = isAudio
        ? buildProceduralAudioCueUrl(item.id, item.name, item.dur)
        : artworkUrl;
      return {
        ...item,
        mediaKind: (isAudio ? 'audio' : isPhoto ? 'image' : 'image') as 'audio' | 'image',
        mediaUrl,
        thumbnailUrl: artworkUrl,
      };
    });
  }, [stockArtRatio]);

  const TEXT_TEMPLATE_ITEMS = useMemo<
    Array<{
      id: string;
      label: string;
      text: string;
      subCat: 'templates' | 'bubbles' | 'effects';
      color: string;
      stroke: string;
      badge: string;
      fontFamily?: string;
      fontSize?: number;
      textBold?: boolean;
      textItalic?: boolean;
      textStrokeWidth?: number;
      textShadowColor?: string;
      textBgColor?: string;
    }>
  >(
    () => [
      // Mẫu chữ Viral (templates)
      { id: 'tpl-0', label: 'Tiêu đề Viral TikTok', text: 'BÍ MẬT ĐẰNG SAU...', subCat: 'templates', color: '#FFFFFF', stroke: '#000000', badge: 'Viral', fontFamily: '"Montserrat", sans-serif', fontSize: 38, textBold: true, textStrokeWidth: 3 },
      { id: 'tpl-1', label: 'Phụ đề Vàng Điện Ảnh', text: 'PHỤ ĐỀ ĐIỆN ẢNH', subCat: 'templates', color: '#FACC15', stroke: '#000000', badge: 'Cinema', fontFamily: '"Playfair Display", serif', fontSize: 38, textBold: true, textStrokeWidth: 2, textShadowColor: '#78350F' },
      { id: 'tpl-2', label: 'Nút Đăng Ký Kênh', text: 'ĐĂNG KÝ & BẬT CHUÔNG 🔔', subCat: 'templates', color: '#FFFFFF', stroke: '#9F1239', badge: 'CTA', fontFamily: '"Montserrat", sans-serif', fontSize: 34, textBold: true, textBgColor: '#E11D48', textStrokeWidth: 1 },
      { id: 'tpl-3', label: 'Bản Quyền Kênh', text: '© TDOCUT Official', subCat: 'templates', color: '#38BDF8', stroke: '#0F172A', badge: 'Brand', fontFamily: '"Plus Jakarta Sans", sans-serif', fontSize: 32, textBold: true },
      { id: 'tpl-4', label: 'Hook 3 Giây Đầu Video', text: 'ĐỪNG LƯỚT QUA VIDEO NÀY!', subCat: 'templates', color: '#FDE047', stroke: '#DC2626', badge: 'Hook', fontFamily: '"Anton", Impact, sans-serif', fontSize: 42, textBold: true, textStrokeWidth: 4 },
      { id: 'tpl-5', label: 'Top 1 Xu Hướng Hôm Nay', text: '#1 TRENDING NGAY LÚC NÀY 🔥', subCat: 'templates', color: '#34D399', stroke: '#064E3B', badge: 'Trend', fontFamily: '"Oswald", sans-serif', fontSize: 38, textBold: true },
      { id: 'tpl-6', label: 'Breaking News Bản Tin', text: 'TIN NÓNG 24H: CẬP NHẬT MỚI', subCat: 'templates', color: '#FFFFFF', stroke: '#7F1D1D', badge: 'News', fontFamily: '"Roboto Slab", serif', fontSize: 34, textBold: true, textBgColor: '#DC2626', textStrokeWidth: 1 },
      { id: 'tpl-7', label: 'Review Chấm Điểm 10/10', text: 'ĐÁNH GIÁ: 9.8/10 ⭐ ĐÁNG MUA', subCat: 'templates', color: '#FBBF24', stroke: '#1E293B', badge: 'Review', fontFamily: '"Montserrat", sans-serif', fontSize: 36, textBold: true },
      // Bong bóng chữ (bubbles)
      { id: 'tpl-8', label: 'Bong Bóng Tin Nhắn iOS', text: '💬 Bạn đã xem tập mới chưa?', subCat: 'bubbles', color: '#0F172A', stroke: 'transparent', badge: 'Bubble', fontFamily: '"Plus Jakarta Sans", sans-serif', fontSize: 32, textBold: true, textBgColor: '#F8FAFC', textStrokeWidth: 0 },
      { id: 'tpl-9', label: 'Hộp Thoại Truyện Tranh', text: '💥 KHÔNG THỂ TIN ĐƯỢC!!', subCat: 'bubbles', color: '#111827', stroke: 'transparent', badge: 'Comic', fontFamily: '"Bangers", cursive', fontSize: 42, textBold: true, textBgColor: '#FACC15', textStrokeWidth: 0 },
      { id: 'tpl-10', label: 'Khung Bình Luận Nổi Bật', text: '📌 @user: Video quá đỉnh luôn!', subCat: 'bubbles', color: '#F8FAFC', stroke: '#0D9488', badge: 'Comment', fontFamily: '"Plus Jakarta Sans", sans-serif', fontSize: 32, textBold: true, textBgColor: 'rgba(15, 23, 42, 0.85)', textStrokeWidth: 1 },
      { id: 'tpl-11', label: 'Ghi Chú Sticker Vàng', text: '📝 Lưu ý quan trọng cần nhớ', subCat: 'bubbles', color: '#1E293B', stroke: 'transparent', badge: 'Note', fontFamily: '"Roboto Slab", serif', fontSize: 34, textBold: true, textBgColor: '#FEF08A', textStrokeWidth: 0 },
      { id: 'tpl-12', label: 'Bong Bóng Hỏi Đáp Q&A', text: '❓ Câu hỏi: Làm sao xuất 4K nét?', subCat: 'bubbles', color: '#F5F3FF', stroke: '#2E1065', badge: 'Q&A', fontFamily: '"Montserrat", sans-serif', fontSize: 32, textBold: true, textBgColor: '#6D28D9', textStrokeWidth: 1 },
      { id: 'tpl-13', label: 'Thông Báo Livestream', text: '🔴 ĐANG PHÁT TRỰC TIẾP', subCat: 'bubbles', color: '#FFFFFF', stroke: '#450A0A', badge: 'Live', fontFamily: '"Oswald", sans-serif', fontSize: 36, textBold: true, textBgColor: '#DC2626', textStrokeWidth: 1 },
      // Chữ nghệ thuật & Hiệu ứng (effects)
      { id: 'tpl-14', label: 'Chữ Neon Cyberpunk', text: 'CYBERPUNK NIGHT 2077', subCat: 'effects', color: '#22D3EE', stroke: '#083344', badge: 'Neon', fontFamily: '"Montserrat", sans-serif', fontSize: 42, textBold: true, textShadowColor: '#06B6D4', textStrokeWidth: 2 },
      { id: 'tpl-15', label: 'Chữ Karaoke Đổi Màu', text: '🎤 Hát cùng giai điệu sôi động', subCat: 'effects', color: '#F472B6', stroke: '#500724', badge: 'Karaoke', fontFamily: '"Pacifico", cursive', fontSize: 38, textBold: false, textItalic: true, textShadowColor: '#EC4899', textStrokeWidth: 2 },
      { id: 'tpl-16', label: 'Chữ 3D Kim Loại Vàng', text: 'SUPER SALE 50% OFF', subCat: 'effects', color: '#FDE047', stroke: '#1C1917', badge: '3D Gold', fontFamily: '"Bebas Neue", sans-serif', fontSize: 46, textBold: true, textShadowColor: '#B45309', textStrokeWidth: 3 },
      { id: 'tpl-17', label: 'Chữ Glitch Tương Lai', text: 'AI MATRIX RENDER ENGINE', subCat: 'effects', color: '#2DD4BF', stroke: '#0F172A', badge: 'Glitch', fontFamily: '"JetBrains Mono", monospace', fontSize: 36, textBold: true, textShadowColor: '#00CAE0', textStrokeWidth: 2 },
    ],
    []
  );

  const STICKER_CATALOG_ITEMS = useMemo<StickerCatalogItem[]>(() => {
    const raw: StickerCatalogItem[] = [
      { id: 'none', uid: 'stk-none', label: 'Không nhãn dán', labelEn: 'No Sticker', icon: '✕', cat: 'all' },
      // Graphic CTA & Viral Badges (SUBSCRIBE, THANK YOU FOR WATCHING!!!, LIKE & SHARE, FOLLOW, etc.)
      ...GRAPHIC_BADGE_STICKERS,
      // Nút Subscribe / Like / Mạng xã hội bổ sung (cta)
      { id: 'like_thumb', uid: 'stk-like-1', label: 'Nút Like (Thumbs Up)', labelEn: 'Thumbs Up Like', icon: '👍', cat: 'cta' },
      { id: 'bell_sub', uid: 'stk-bell-1', label: 'Chuông Đăng ký Kênh', labelEn: 'Subscribe Bell', icon: '🔔', cat: 'cta' },
      { id: 'fire_trend', uid: 'stk-sub-btn', label: 'Nút Subscribe Đỏ', labelEn: 'Red Subscribe Button', icon: '▶️', cat: 'cta' },
      { id: 'heart_love', uid: 'stk-heart-follow', label: 'Thả Tim Follow Ngay', labelEn: 'Heart Follow Now', icon: '❤️', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-share-now', label: 'Chia Sẻ Video (Share)', labelEn: 'Share Video', icon: '↗️', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-comment-cta', label: 'Bình Luận Bên Dưới', labelEn: 'Comment Below', icon: '💬', cat: 'cta' },
      { id: 'circle_focus', uid: 'stk-save-bookmark', label: 'Lưu Video Này Lại', labelEn: 'Bookmark & Save', icon: '🔖', cat: 'cta' },
      { id: 'arrow_neon', uid: 'stk-link-bio', label: 'Link Trong Tiểu Sử (Bio)', labelEn: 'Link in Bio', icon: '🔗', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-live-badge', label: 'Đang Phát Trực Tiếp (LIVE)', labelEn: 'LIVE Stream Badge', icon: '🔴', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-shop-cart', label: 'Giỏ Hàng Mua Ngay', labelEn: 'Shop Now Cart', icon: '🛒', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-location-pin', label: 'Ghim Vị Trí Check-in', labelEn: 'Location Pin', icon: '📍', cat: 'cta' },
      { id: 'social_badge', uid: 'stk-cta-gift-box', label: 'Hộp Quà Tặng Đặc Biệt', labelEn: 'Special Gift Box', icon: '🎁', cat: 'cta' },
      // Mặt biểu cảm (faces - Google Noto full color)
      ...FACE_ICON_STICKERS,
      // Biểu tượng cảm xúc & Xu hướng (emoji - Google Noto full color)
      ...TREND_EMOJI_STICKERS,
      // Quốc kỳ tất cả các nước trên thế giới (flags - 257 countries with full SVG graphics)
      ...WORLD_FLAG_STICKERS,
      // Khung & Mũi tên (neon - Google Noto full color)
      ...NEON_SYMBOL_STICKERS,
    ];
    const seen = new Set<string>();
    return raw.filter((item) => {
      if (seen.has(item.uid)) return false;
      seen.add(item.uid);
      return true;
    });
  }, []);

  const VISUAL_EFFECT_CATALOG_ITEMS = useMemo(
    () =>
      VISUAL_EFFECT_CATALOG as Array<{
        id: VisualEffectType;
        uid: string;
        label: string;
        cat: string;
        badge: string;
      }>,
    []
  );

  const TRANSITION_CATALOG_ITEMS = useMemo(
    () =>
      TRANSITION_CATALOG as Array<{
        id: TransitionType;
        uid: string;
        label: string;
        cat: string;
        dur: number;
        icon: string;
      }>,
    []
  );

  const FILTER_CATALOG_ITEMS = useMemo(
    () =>
      FILTER_CATALOG as Array<{
        id: FilterPresetType;
        uid: string;
        label: string;
        cat: string;
        swatch: string;
        cssFilter: string;
      }>,
    []
  );

  // Reset resource selection when switching Zone 1 tab or folder
  useEffect(() => {
    setSelectedResourceIds([]);
    if (pendingSubCategoryFilterRef.current) {
      setSubCategoryFilter(pendingSubCategoryFilterRef.current);
      pendingSubCategoryFilterRef.current = null;
    } else if (topLeftCategory === 'vfx3d') {
      setSubCategoryFilter('featured');
    } else {
      setSubCategoryFilter('all');
    }
    setResourceMarqueeBox(null);
    setResourceTimelineDragGhost(null);
    setTransitionVisibleLimit(72);
  }, [topLeftCategory, sidebarFolder]);

  // Stop any playing SFX/audio preview as soon as the user leaves the Audio tab or switches folder/subcategory
  useEffect(() => {
    webAudioEngine.stopSfxPreview();
    setPlayingPreviewAudioId(null);
    return () => {
      webAudioEngine.stopSfxPreview();
    };
  }, [topLeftCategory, sidebarFolder, subCategoryFilter]);

  useEffect(() => {
    const resetLeftScroll = () => {
      if (leftPanelScrollRef.current) {
        leftPanelScrollRef.current.scrollTop = 0;
      }
      const paneEl = resourcePaneRef.current;
      if (paneEl) {
        paneEl.scrollTop = 0;
        paneEl.querySelectorAll<HTMLElement>('[class*="overflow-y-auto"]').forEach((el) => {
          el.scrollTop = 0;
        });
      }
    };
    resetLeftScroll();
    const rafId = window.requestAnimationFrame(resetLeftScroll);
    return () => window.cancelAnimationFrame(rafId);
  }, [topLeftCategory, sidebarFolder, subCategoryFilter]);

  useEffect(() => {
    if (inspectorScrollRef.current) {
      inspectorScrollRef.current.scrollTop = 0;
    }
  }, [selectedClipId, inspectorTab, textSubTab]);

  // Select all visible items in the active Zone 1 resource pane
  const handleSelectAllCurrentResources = () => {
    const paneEl = resourcePaneRef.current;
    if (!paneEl) return;
    const nodes = paneEl.querySelectorAll<HTMLElement>('[data-resource-id]');
    const allIds: string[] = [];
    nodes.forEach((n) => {
      const rid = n.getAttribute('data-resource-id');
      if (rid) allIds.push(rid);
    });
    setSelectedResourceIds(allIds);
    if (
      (topLeftCategory === 'media' && sidebarFolder === 'timeline') ||
      topLeftCategory === 'captions'
    ) {
      setSelectedClipIds(allIds);
      setSelectedClipId(allIds[0] ?? null);
    }
    if (allIds.length > 0) {
    }
  };

  // Push multiple MediaCardItems sequentially onto the Timeline
  const handlePushMultipleCardsToTimeline = (
    cardsToPush: MediaCardItem[],
    targetTrackIdx?: number,
    dropStartTimeSec?: number
  ) => {
    if (cardsToPush.length === 0) return;

    const normalizedVideoTrack =
      targetTrackIdx !== undefined && (targetTrackIdx === 0 || targetTrackIdx >= 4)
        ? targetTrackIdx
        : 0;

    const insertAtPlayhead =
      targetTrackIdx === undefined && dropStartTimeSec === undefined && normalizedVideoTrack === 0;
    let videoCursor =
      dropStartTimeSec !== undefined
        ? dropStartTimeSec
        : insertAtPlayhead
        ? Number(Math.max(0, playheadSec).toFixed(2))
        : clips
            .filter((c) => c.trackIndex === normalizedVideoTrack)
            .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

    let audioCursor =
      dropStartTimeSec !== undefined
        ? dropStartTimeSec
        : clips
            .filter((c) => c.trackIndex === 1)
            .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), 0);

    const newClips: TimelineClip[] = [];
    const newIds: string[] = [];
    const pushedCardIds = new Set(cardsToPush.map((c) => c.id));

    cardsToPush.forEach((card, idx) => {
      const isAudio = card.type === 'audio';
      const trackToUse = isAudio ? 1 : normalizedVideoTrack;
      const clipDur = resolveMediaClipDuration(card.duration, defaultImageDuration);
      const newId = `clip-batch-${Date.now()}-${idx}`;
      newIds.push(newId);

      const startSec = isAudio ? audioCursor : videoCursor;
      if (isAudio) {
        audioCursor += clipDur;
      } else {
        videoCursor += clipDur;
      }

      const isImageCard =
        card.mediaKind === 'image' ||
        Boolean(card.mediaUrl?.startsWith('data:image')) ||
        /\.(png|jpe?g|webp|gif|bmp|svg|avif)(?:[?#].*)?$/i.test(card.name || '');
      newClips.push({
        id: newId,
        name: card.name,
        filePath: `media/${card.name}`,
        mediaCardId: card.id,
        ...(card.mediaStorageKey ? { mediaStorageKey: card.mediaStorageKey } : {}),
        mediaKind: isImageCard ? 'image' : isAudio ? 'audio' : card.mediaKind,
        trackIndex: trackToUse,
        startTime: Number(startSec.toFixed(2)),
        duration: clipDur,
        sourceDuration: isImageCard ? undefined : clipDur,
        sourceIn: 0,
        speed: 1.0,
        volume: 100,
        flipH: false,
        cropRatio: 1.0,
        scale: 100,
        colorHex: isAudio ? '#164E63' : '#0D9488',
        mediaUrl: card.mediaUrl,
        thumbnailUrl: card.thumbnailUrl,
        motifConfig: card.motifConfig,
        mediaWidth: card.mediaWidth,
        mediaHeight: card.mediaHeight,
        nativeAspectRatio: card.nativeAspectRatio,
        fileSizeBytes: card.fileSizeBytes,
        waveformPeaks: card.waveformPeaks,
      } as TimelineClip);
    });

    const hadTrack0Before = clips.some((c) => c.trackIndex === 0 && !c.disabled);
    const firstPushedVisual = newClips.find((c) => c.trackIndex === 0);
    if (!hadTrack0Before && firstPushedVisual && !aspectRatio) {
      setAspectRatio('original');
    }
    commitClips((prev) => {
      const next = [...prev, ...newClips];
      const vCount = next.filter((c) => c.trackIndex === 0).length;
      setRangeEndIndex(Math.max(1, vCount));
      return snapEnabled && (targetTrackIdx === undefined || targetTrackIdx === 0)
        ? packTrackClipsContiguously(next, 0)
        : next;
    });
    setSelectedClipIds(newIds);
    setSelectedClipId(newIds[0] ?? null);
    setMediaCards((prev) =>
      prev.map((m) => (pushedCardIds.has(m.id) ? { ...m, added: true } : m))
    );
  };

  // Push or apply any set of selected resource IDs from the active Zone 1 tab onto the Timeline
  const handlePushResourceIdsToTimeline = (
    idsToPush: string[],
    targetTrackIdx?: number,
    dropStartTimeSec?: number
  ) => {
    if (idsToPush.length === 0) return;
    const idSet = new Set(idsToPush);

    if (topLeftCategory === 'media') {
      if (sidebarFolder === 'all') {
        const matchedCards = orderItemsBySelectionSequence(idsToPush, filteredMediaCards);
        handlePushMultipleCardsToTimeline(matchedCards, targetTrackIdx, dropStartTimeSec);
        return;
      }
      if (
        sidebarFolder === 'library' ||
        sidebarFolder === 'brand' ||
        sidebarFolder === 'cloud'
      ) {
        const matchedStock = orderItemsBySelectionSequence(idsToPush, STOCK_LIBRARY_ITEMS);
        const asMediaCards: MediaCardItem[] = matchedStock.map((s) => ({
          id: s.id,
          name: s.name,
          duration: s.dur,
          timeLabel: `00:${String(Math.round(s.dur)).padStart(2, '0')}`,
          type: s.name.endsWith('.wav') ? 'audio' : 'video',
          added: true,
          gradient: `linear-gradient(135deg, ${s.color} 0%, #0F172A 100%)`,
          mediaUrl: s.mediaUrl,
          thumbnailUrl: s.thumbnailUrl,
          mediaKind: s.mediaKind,
          motifConfig: s.motifConfig,
        }));
        handlePushMultipleCardsToTimeline(asMediaCards, targetTrackIdx, dropStartTimeSec);
        return;
      }
      if (sidebarFolder === 'subproject') {
        const matchedSubs = subProjects.filter((s) => idSet.has(s.id));
        if (matchedSubs.length > 0) {
          const mergedClips = matchedSubs.flatMap((sub, sIdx) =>
            sub.clips.map((c, cIdx) => ({
              ...c,
              id: `sub-import-${Date.now()}-${sIdx}-${cIdx}`,
            }))
          );
          commitClips(mergedClips);
        }
        return;
      }
      if (sidebarFolder === 'timeline') {
        setSelectedClipIds(idsToPush);
        setSelectedClipId(idsToPush[0] ?? null);
        return;
      }
    }

    if (topLeftCategory === 'audio') {
      const matchedSfx = orderItemsBySelectionSequence(idsToPush, HYDRATED_SFX_LIBRARY);
      if (matchedSfx.length === 0) return;
      webAudioEngine.playSfx(matchedSfx[0].id, 0.75, matchedSfx[0].mediaUrl);
      let cursor =
        dropStartTimeSec !== undefined
          ? dropStartTimeSec
          : clips
              .filter((c) => c.trackIndex === 1)
              .reduce((acc, c) => Math.max(acc, c.startTime + c.duration), playheadSec);
      const newIds: string[] = [];
      const newAudioClips: TimelineClip[] = matchedSfx.map((sfx, idx) => {
        const id = `sfx-batch-${Date.now()}-${idx}`;
        newIds.push(id);
        const start = Number(cursor.toFixed(2));
        cursor += sfx.durationSec;
        return {
          id,
          name: `SFX_${sfx.label}.wav`,
          filePath: `audio/SFX_${sfx.label}.wav`,
          mediaKind: 'audio',
          trackIndex: targetTrackIdx && targetTrackIdx !== 0 ? targetTrackIdx : 1,
          startTime: start,
          duration: sfx.durationSec,
          sourceDuration: sfx.durationSec,
          sourceIn: 0,
          speed: 1.0,
          volume: 110,
          flipH: false,
          cropRatio: 1.0,
          colorHex: '#0284C7',
          mediaUrl: sfx.mediaUrl || webAudioEngine.generateSfxWavBlobUrl(sfx.id),
        };
      });
      commitClips((prev) => [...prev, ...newAudioClips]);
      setSelectedClipIds(newIds);
      setSelectedClipId(newIds[0] ?? null);
      return;
    }

    if (topLeftCategory === 'text') {
      const matchedTpls = orderItemsBySelectionSequence(idsToPush, TEXT_TEMPLATE_ITEMS);
      if (matchedTpls.length === 0) return;
      let cursor = dropStartTimeSec !== undefined ? dropStartTimeSec : playheadSec;
      const newIds: string[] = [];
      const simulatedClips: TimelineClip[] = [...clipsRef.current];
      const preferredTrack =
        targetTrackIdx !== undefined && isTextTimelineTrackIndex(targetTrackIdx)
          ? targetTrackIdx
          : 2;
      const newTextClips: TimelineClip[] = matchedTpls.map((tpl, idx) => {
        const id = `txt-batch-${Date.now()}-${idx}`;
        newIds.push(id);
        const start = Number(cursor.toFixed(2));
        cursor += 4.0;
        if (tpl.fontFamily) {
          void ensureStudioFontsLoaded([tpl.fontFamily]);
        }
        const trackIndex = allocateNonOverlappingTextTrackIndex(
          simulatedClips,
          start,
          4.0,
          preferredTrack
        );
        const built: TimelineClip = {
          id,
          name: tpl.label,
          filePath: '',
          trackIndex,
          startTime: start,
          duration: 4.0,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          subtitleText: tpl.text,
          fontFamily: tpl.fontFamily || '"Plus Jakarta Sans", sans-serif',
          fontSize: tpl.fontSize ?? Math.max(32, resolveDefaultTextFontSizeByAspectRatio(aspectRatio)),
          textColor: tpl.color || '#FFFFFF',
          textStrokeColor: tpl.stroke || '#000000',
          ...(tpl.textStrokeWidth !== undefined ? { textStrokeWidth: tpl.textStrokeWidth } : {}),
          textBold: tpl.textBold !== undefined ? Boolean(tpl.textBold) : false,
          ...(tpl.textItalic !== undefined ? { textItalic: tpl.textItalic } : {}),
          ...(tpl.textShadowColor ? { textShadow: true, textShadowColor: tpl.textShadowColor } : {}),
          ...(tpl.textBgColor ? { textBgColor: tpl.textBgColor } : {}),
          colorHex: '#A45A49',
        };
        simulatedClips.push(built);
        return built;
      });
      ensureTracksForClips(newTextClips);
      commitClips((prev) => [...prev, ...newTextClips]);
      setSelectedClipIds(newIds);
      setSelectedClipId(newIds[0] ?? null);
      return;
    }

    if (
      topLeftCategory === 'stickers' ||
      idsToPush.some((id) => id.startsWith('stk-'))
    ) {
      const normalizedStkIds = idsToPush.map((id) => (id.startsWith('stk-') ? id.slice(4) : id));
      const stkSet = new Set([...idsToPush, ...normalizedStkIds]);
      const matchedOrdered = orderItemsBySelectionSequence(
        normalizedStkIds,
        STICKER_CATALOG_ITEMS.map((s) => ({ ...s, id: s.id }))
      );
      const matchedStks = (
        matchedOrdered.length > 0
          ? matchedOrdered
          : STICKER_CATALOG_ITEMS.filter((s) => stkSet.has(s.uid) || stkSet.has(s.id))
      ).filter((s) => s.id !== 'none');
      if (matchedStks.length === 0) return;
      const baseStart = Number((dropStartTimeSec !== undefined ? dropStartTimeSec : playheadSec).toFixed(2));
      const newIds: string[] = [];
      const preferredOverlay =
        targetTrackIdx !== undefined && STACKED_VIDEO_TRACK_CANDIDATES.includes(targetTrackIdx)
          ? targetTrackIdx
          : 3;
      const existingStksAtBase = clips.filter(
        (c) =>
          Boolean(c.stickerEmoji) &&
          baseStart < c.startTime + c.duration &&
          baseStart + 3.5 > c.startTime
      ).length;
      const offsetPresets = [
        { x: 0, y: -35 },
        { x: -120, y: -35 },
        { x: 120, y: -35 },
        { x: -120, y: 45 },
        { x: 120, y: 45 },
        { x: 0, y: 45 },
      ];

      const simulatedStkClips: TimelineClip[] = [];
      const newStkClips: TimelineClip[] = matchedStks.map((stk, idx) => {
        const id = `stk-batch-${Date.now()}-${idx}`;
        newIds.push(id);
        const start = baseStart;
        const allocatedOverlayTrack = allocateNonOverlappingOverlayTrackIndex(
          [...clips, ...simulatedStkClips],
          start,
          3.5,
          preferredOverlay
        );
        const chosenOffset =
          offsetPresets[(existingStksAtBase + idx) % offsetPresets.length];
        const built: TimelineClip = {
          id,
          name: `${stk.icon} ${stk.label}`,
          filePath: '',
          trackIndex: allocatedOverlayTrack,
          startTime: start,
          duration: 3.5,
          sourceIn: 0,
          speed: 1.0,
          volume: 100,
          flipH: false,
          cropRatio: 1.0,
          scale: 100,
          posX: chosenOffset.x,
          posY: chosenOffset.y,
          stickerType: stk.id,
          stickerEmoji: stk.icon,
          stickerText: stk.badgeText || '',
          stickerSubText: stk.badgeSubText || '',
          textColor: stk.badgeColor || '#FFFFFF',
          textBgColor: stk.badgeBg,
          colorHex: '#6D28D9',
        };
        simulatedStkClips.push(built);
        return built;
      });
      ensureTracksForClips(newStkClips);
      commitClips((prev) => {
        const placed: TimelineClip[] = [];
        for (const item of newStkClips) {
          const finalTrack = allocateNonOverlappingOverlayTrackIndex(
            [...prev, ...placed],
            item.startTime,
            item.duration,
            item.trackIndex
          );
          placed.push(finalTrack === item.trackIndex ? item : { ...item, trackIndex: finalTrack });
        }
        return [...prev, ...placed];
      });
      setSelectedClipIds(newIds);
      setSelectedClipId(newIds[0] ?? null);
      setPlayheadSec(baseStart);
      setInspectorMode('clip');
      setInspectorTab('video');
      return;
    }

    if (topLeftCategory === 'vfx3d') {
      const matchedVfx = VFX3D_CATALOG_ITEMS.filter(
        (v) => idSet.has(`vfx3d:${v.id}`) || idSet.has(v.id)
      );
      if (matchedVfx.length > 0) {
        const trackToUse = targetTrackIdx && targetTrackIdx >= 3 ? targetTrackIdx : 4;
        setTimelineTracks((prev) => {
          if (prev.some((t) => t.index === trackToUse)) return prev;
          return [
            {
              id: trackToUse,
              index: trackToUse,
              name: 'VFX 3D / Lớp phủ',
              label: 'VFX 3D / Lớp phủ',
              type: 'overlay',
              kind: 'overlay',
              heightPx: 30,
            },
            ...prev,
          ];
        });
        let cursor = dropStartTimeSec ?? playheadSec;
        const newIds: string[] = [];
        const newClips = matchedVfx.map((item, idx) => {
          const id = `vfx3d-batch-${Date.now()}-${idx}`;
          newIds.push(id);
          const dur = Math.max(2.0, Math.min(8.0, item.defaultDuration || 4.0));
          const initScale = getDefaultVfx3dTimelineScale(item.category);
          const clip = createDefaultClip({
            id,
            name: `3D: ${item.nameEn}`,
            trackIndex: trackToUse,
            startTime: Number(cursor.toFixed(2)),
            duration: dur,
            scale: initScale,
            scaleX: initScale,
            scaleY: initScale,
            cropRatio: Number((initScale / 100).toFixed(2)),
            colorHex: item.defaultColor || '#0891B2',
            thumbnailUrl: item.thumbUrl,
            vfx3dConfig: createDefaultVfx3dConfig(item.id),
          });
          cursor += dur;
          return clip;
        });
        commitClips((prev) => [...prev, ...newClips]);
        setSelectedClipIds(newIds);
        setSelectedClipId(newIds[0] ?? null);
        setInspectorMode('clip');
        setInspectorTab('video');
        setVideoSubTab('basic');
        setSelectedResourceIds([]);
      }
      return;
    }

    if (topLeftCategory === 'effects') {
      const matchedFx = VISUAL_EFFECT_CATALOG_ITEMS.filter(
        (fx) => idSet.has(fx.uid) || idSet.has(fx.id)
      );
      if (matchedFx.length > 0) {
        const chosen = matchedFx[0];
        handleDropResourceOnTimeline(
          {
            kind: 'effect',
            name: chosen.label,
            duration: 3.0,
            visualEffect: chosen.id,
          },
          targetTrackIdx ?? 0,
          dropStartTimeSec ?? playheadSec
        );
      }
      return;
    }

    if (topLeftCategory === 'transitions') {
      const matchedTr = TRANSITION_CATALOG_ITEMS.filter(
        (tr) => idSet.has(tr.uid) || idSet.has(tr.id)
      );
      if (matchedTr.length > 0) {
        const chosen = matchedTr[0];
        handleDropResourceOnTimeline(
          {
            kind: 'transition',
            name: chosen.label,
            duration: chosen.dur,
            transitionType: chosen.id,
          },
          0,
          dropStartTimeSec ?? playheadSec
        );
      }
      return;
    }

    if (topLeftCategory === 'filters') {
      const matchedLut = FILTER_CATALOG_ITEMS.filter(
        (lut) => idSet.has(lut.uid) || idSet.has(lut.id)
      );
      if (matchedLut.length > 0) {
        const chosen = matchedLut[0];
        handleDropResourceOnTimeline(
          {
            kind: 'filter',
            name: chosen.label,
            duration: 3.5,
            filterPreset: chosen.id,
          },
          targetTrackIdx ?? 0,
          dropStartTimeSec ?? playheadSec
        );
      }
      return;
    }

    if (topLeftCategory === 'adjust') {
      handleDropResourceOnTimeline(
        { kind: 'adjust', name: 'Adjustment Layer', duration: 5.0 },
        3,
        dropStartTimeSec ?? playheadSec
      );
    }
  };

  // Start 2D Marquee Selection (on empty background) or Drag-to-Timeline (when clicking/dragging a card) inside Zone 1 Resource Pane
  const handleMouseDownResourcePane = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setActiveZoneFocus('resource_pool');

    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;
    if (
      targetEl.closest(
        'button, input, select, textarea, label, [data-no-marquee="true"]'
      )
    ) {
      return;
    }

    const paneEl = resourcePaneRef.current;
    if (!paneEl) return;
    const paneRect = paneEl.getBoundingClientRect();
    const startLocalX = e.clientX - paneRect.left;
    const startLocalY = e.clientY - paneRect.top;

    const itemEl = targetEl.closest('[data-resource-id]') as HTMLElement | null;
    const clickedId = itemEl?.getAttribute('data-resource-id') || null;

    if ((e.ctrlKey || e.metaKey || e.shiftKey) && clickedId) {
      // Handled once by the card's own onClick so Ctrl+Click doesn't double-toggle on mousedown + click
      resourceDragSessionRef.current = null;
      return;
    }

    // Let native HTML5 draggable cards handle drag-to-timeline cleanly without conflicting mousemove sessions
    if (targetEl.closest('[draggable="true"]')) {
      resourceDragSessionRef.current = null;
      return;
    }

    // Clicking/dragging directly on a non-draggable resource item selects it and enters timeline_drag mode
    // so dragging an item drags it to the Timeline instead of drawing a marquee box over it!
    if (clickedId) {
      const nextSelected = selectedResourceIds.includes(clickedId)
        ? [...selectedResourceIds]
        : [clickedId];
      if (!selectedResourceIds.includes(clickedId)) {
        setSelectedResourceIds([clickedId]);
      }
      resourceDragSessionRef.current = {
        mode: 'timeline_drag',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startLocalX,
        startLocalY,
        anchorId: clickedId,
        initialSelectedIds: nextSelected,
        hasMoved: false,
      };
      return;
    }

    // Clicking/dragging on empty background space starts the 2D Cyan Marquee Selection Box
    resourceDragSessionRef.current = {
      mode: 'marquee',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLocalX,
      startLocalY,
      anchorId: null,
      initialSelectedIds: [],
      hasMoved: false,
    };

    setSelectedResourceIds([]);
    setResourceMarqueeBox({
      startX: startLocalX,
      startY: startLocalY,
      currX: startLocalX,
      currY: startLocalY,
    });
  };

  // Global mousemove / mouseup / dragend listeners for Zone 1 Marquee Selection & Batch Timeline Drop
  useEffect(() => {
    const onWindowMouseMove = (e: MouseEvent) => {
      const session = resourceDragSessionRef.current;
      if (!session) return;
      const paneEl = resourcePaneRef.current;
      if (!paneEl) return;
      const paneRect = paneEl.getBoundingClientRect();

      const distPx = Math.hypot(
        e.clientX - session.startClientX,
        e.clientY - session.startClientY
      );
      if (distPx < 5 && !session.hasMoved) {
        return;
      }
      session.hasMoved = true;

      // If dragging a card (or multi-selection) OR dragging out of Zone 1 down toward the Timeline
      const isOutsideBelowZone1 = e.clientY > paneRect.bottom + 10;
      if (
        session.mode === 'timeline_drag' ||
        (isOutsideBelowZone1 && (session.anchorId !== null || selectedResourceIds.length > 0))
      ) {
        const activeCount =
          session.mode === 'timeline_drag'
            ? Math.max(1, session.initialSelectedIds.length)
            : Math.max(1, selectedResourceIds.length);
        setResourceMarqueeBox(null);
        setResourceTimelineDragGhost({
          x: e.clientX,
          y: e.clientY,
          count: activeCount,
          label: `🎬 Thả ${activeCount} mục đã chọn vào Timeline`,
        });
        return;
      }

      setResourceTimelineDragGhost(null);
      const currLocalX = Math.max(0, Math.min(paneRect.width, e.clientX - paneRect.left));
      const currLocalY = Math.max(0, Math.min(paneRect.height, e.clientY - paneRect.top));
      const nextBox: MarqueeRect2D = {
        startX: session.startLocalX,
        startY: session.startLocalY,
        currX: currLocalX,
        currY: currLocalY,
      };
      setResourceMarqueeBox(nextBox);

      const nodeList = paneEl.querySelectorAll<HTMLElement>('[data-resource-id]');
      const boundsList: ResourceItemBounds[] = [];
      nodeList.forEach((node) => {
        const id = node.getAttribute('data-resource-id');
        if (!id) return;
        const r = node.getBoundingClientRect();
        boundsList.push({
          id,
          left: r.left - paneRect.left,
          top: r.top - paneRect.top,
          right: r.right - paneRect.left,
          bottom: r.bottom - paneRect.top,
        });
      });

      const matchedIds = getResourceItemsInMarqueeRect(boundsList, nextBox, 5);
      setSelectedResourceIds(matchedIds);
      if (
        (topLeftCategory === 'media' && sidebarFolder === 'timeline') ||
        topLeftCategory === 'captions'
      ) {
        setSelectedClipIds(matchedIds);
        setSelectedClipId(matchedIds[0] ?? null);
      }
    };

    const onWindowMouseUp = (e: MouseEvent) => {
      const session = resourceDragSessionRef.current;
      if (!session) return;
      resourceDragSessionRef.current = null;
      setResourceMarqueeBox(null);
      setResourceTimelineDragGhost(null);

      if (session.hasMoved) {
        suppressNextResourceClickRef.current = true;
        window.setTimeout(() => {
          suppressNextResourceClickRef.current = false;
        }, 0);

        const timelineScrollEl = document.querySelector<HTMLElement>(
          '[data-timeline-scroll="true"]'
        );
        if (timelineScrollEl) {
          const tlRect = timelineScrollEl.getBoundingClientRect();
          const isOverTimeline =
            e.clientX >= tlRect.left &&
            e.clientX <= tlRect.right &&
            e.clientY >= tlRect.top &&
            e.clientY <= tlRect.bottom;

          if (isOverTimeline) {
            const idsToDrop =
              session.mode === 'timeline_drag'
                ? session.initialSelectedIds
                : selectedResourceIds.length > 0
                ? selectedResourceIds
                : session.anchorId
                ? [session.anchorId]
                : [];

            if (idsToDrop.length > 0) {
              let targetTrackIdx: number | undefined = undefined;
              const trackEls =
                timelineScrollEl.querySelectorAll<HTMLElement>('[data-track-index]');
              trackEls.forEach((trEl) => {
                const r = trEl.getBoundingClientRect();
                if (e.clientY >= r.top && e.clientY <= r.bottom) {
                  const parsed = Number(trEl.getAttribute('data-track-index'));
                  if (!Number.isNaN(parsed)) targetTrackIdx = parsed;
                }
              });

              const xInTrack = e.clientX - tlRect.left + timelineScrollEl.scrollLeft - 136;
              const dropTimeSec = Math.max(0, Number((xInTrack / pixelsPerSecond).toFixed(2)));
              handlePushResourceIdsToTimeline(idsToDrop, targetTrackIdx, dropTimeSec);
            }
          }
        }
      } else {
        if (session.anchorId) {
          setSelectedResourceIds([session.anchorId]);
        } else {
          setSelectedResourceIds([]);
        }
      }
    };

    const onWindowDragEndOrDrop = () => {
      resourceDragSessionRef.current = null;
      setResourceMarqueeBox(null);
      setResourceTimelineDragGhost(null);
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('dragend', onWindowDragEndOrDrop);
    window.addEventListener('drop', onWindowDragEndOrDrop);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('dragend', onWindowDragEndOrDrop);
      window.removeEventListener('drop', onWindowDragEndOrDrop);
    };
  }, [selectedResourceIds, topLeftCategory, sidebarFolder, pixelsPerSecond]);

  const renderAiDirectorPanel = () => (
    <Suspense fallback={null}>
      <AiDirectorPanel
        isOpen={isAiDirectorOpen}
        onClose={() => setIsAiDirectorOpen(false)}
        clips={clips}
        playheadSec={playheadSec}
        projectAspectRatio={aspectRatio}
        language={language}
        themeMode={themeMode}
        isAuthenticated={Boolean(currentAuthUser)}
        onRequireAuth={() => openAuthView('login')}
        projectKey={activeProjectId || projectName || 'blank'}
        sessionEpoch={authFormEpoch}
      onChangeAspectRatio={(nextRatio) => {
        setAspectRatio(nextRatio as AspectRatioOption);
      }}
      onRunAutoCaptions={(captionOptions) =>
        handleGenerateAutoCaptions(
          undefined,
          captionOptions?.bilingual,
          captionOptions?.removeFillerWords,
          captionOptions
        )
      }
      onInsertGeneratedImage={(dataUrl, label) => {
        const cleanName = `${label.replace(/[^\w\s-]/g, '').trim() || 'AI_Image'}.png`;
        const nowId = Date.now();
        const newMedia = {
          id: `media-ai-img-${nowId}`,
          name: cleanName,
          duration: 5.0,
          timeLabel: '00:05',
          type: 'video' as const,
          mediaKind: 'image' as const,
          added: true,
          gradient: 'linear-gradient(135deg, #00CAE0 0%, #0F172A 100%)',
          mediaUrl: dataUrl,
          thumbnailUrl: dataUrl,
        };
        const hasMainVideo = effectiveTimelineClips.some((c) => c.trackIndex === 0);
        const targetTrackIdx = hasMainVideo ? 3 : 0;
        const clipId = `ai-img-${nowId}`;
        const newClip = createDefaultClip({
          id: clipId,
          name: cleanName,
          mediaKind: 'image',
          trackIndex: targetTrackIdx,
          startTime: Number(playheadSec.toFixed(2)),
          duration: 5.0,
          sourceDuration: undefined,
          mediaUrl: dataUrl,
          thumbnailUrl: dataUrl,
          scale: 100,
          colorHex: targetTrackIdx === 3 ? '#EC4899' : '#00CAE0',
        });
        setMediaCards((prev) => [newMedia, ...prev]);
        ensureTracksForClips([newClip]);
        commitClips((prev) => [...prev, newClip], 'ai:insert-image');
        setSelectedClipId(clipId);
        setSelectedClipIds([clipId]);
        setInspectorMode('clip');
        showToast(`Đã thêm ảnh AI "${cleanName}" vào Thư viện & Timeline!`);
      }}
      onCommitTimelineClips={(nextClips, commitKey) => {
        ensureTracksForClips(nextClips);
        commitClips(nextClips, commitKey);
      }}
    />
    </Suspense>
  );

  return (
    <div
      data-theme={themeMode}
      className={`flex flex-col h-screen h-[100dvh] max-h-[100dvh] w-screen max-w-[100vw] font-sans overflow-hidden select-none transition-colors duration-150 ${
        themeMode === 'light'
          ? 'bg-[#F1F5F9] text-[#0F172A]'
          : 'bg-[#111114] text-[#E4E4E7]'
      }`}
    >
      {/* Hidden File Inputs */}
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,image/*"
        onChange={handleImportRealFiles}
        className="hidden"
      />
      <input
        ref={videoInputRef}
        type="file"
        multiple
        accept="video/*,video/mp4,video/quicktime,video/webm,video/3gpp,video/x-matroska,.mp4,.mov,.webm,.m4v,.3gp,.mkv"
        onChange={handleImportRealFiles}
        className="hidden"
      />
      <input
        ref={imageInputRef}
        type="file"
        multiple
        accept="image/*,image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp"
        onChange={handleImportRealFiles}
        className="hidden"
      />
      <input
        ref={audioInputRef}
        type="file"
        multiple
        accept="audio/*,audio/mpeg,audio/wav,audio/aac,audio/mp4,audio/ogg,.mp3,.wav,.m4a,.aac,.ogg"
        onChange={handleImportRealFiles}
        className="hidden"
      />
      <input
        ref={audioFolderInputRef}
        type="file"
        multiple
        // @ts-expect-error non-standard webkitdirectory allows importing entire local SFX folders
        webkitdirectory=""
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []).filter((f) =>
            /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(f.name)
          );
          if (files.length === 0) return;
          const loaded = files.slice(0, 120).map((f, idx) => {
            const url = URL.createObjectURL(f);
            registerObjectUrl(url);
            const rel = (f as any).webkitRelativePath || f.name;
            const folder = rel.includes('/') ? rel.split('/').slice(-2, -1)[0] : 'Local Pack';
            return {
              id: `local-sfx-${Date.now()}-${idx}`,
              label: f.name.replace(/\.[^.]+$/, ''),
              category: folder,
              durationSec: 2.0,
              url,
            };
          });
          setLocalSfxPack((prev) => {
            const combined = [...loaded, ...prev];
            const kept = combined.slice(0, 240);
            const evicted = combined.slice(240);
            if (evicted.length > 0) {
              const retainedUrls = [
                ...kept.map((item) => item.url),
                ...clipsRef.current.map((c) => c.mediaUrl),
              ];
              revokeDetachedBlobUrls(
                evicted.map((item) => item.url),
                retainedUrls
              );
            }
            return kept;
          });
          showToast(`Đã nạp ${loaded.length} tệp âm thanh từ thư mục máy!`);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        onChange={handleImportSrtFile}
        className="hidden"
      />
      <input
        ref={overlayInputRef}
        type="file"
        multiple
        accept="video/*,image/*"
        onChange={handleImportOverlayFiles}
        className="hidden"
      />
      <input
        ref={tdoCutProjectInputRef}
        type="file"
        accept=".json,.tdocut.json"
        onChange={handleImportTdoCutProjectFile}
        className="hidden"
      />
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube,.txt"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const text = await file.text();
            const parsed = parseCubeLutToAdjustment(text);
            pushUndoSnapshot(undefined, 'global:cube-upload');
            setGlobalAdjustments({
              enabled: true,
              brightness: parsed.brightness,
              contrast: parsed.contrast,
              saturation: parsed.saturation,
              sharpen: 12,
              warmth: parsed.warmth,
              vignette: 0,
              lutName: file.name,
            });
            showToast(`Đã nạp file 3D LUT "${file.name}" vào Lớp Điều Chỉnh!`);
          } catch {
            showToast(`Không thể đọc tệp .cube "${file.name}".`);
          } finally {
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* UNIFIED CAPCUT-STYLE DESKTOP TITLE BAR (replaces double web header when inside Desktop App) */}
      {isDesktopApp && (
        <DesktopFramelessTitleBar
          themeMode={themeMode}
          language={language}
          activeView={activeView}
          projectName={projectName}
          onChangeProjectName={setProjectName}
          statusToast={statusToast ? (language === 'en' ? translateViToEnText(statusToast) : statusToast) : null}
          isSyncingProjects={isCloudSyncingProjects || (isAuthPending && !currentAuthUser)}
          isAuthenticated={Boolean(currentAuthUser)}
          isAiDirectorOpen={isAiDirectorOpen}
          hasProjects={subProjects.some((p) => !p.isDeletedInTrash)}
          appVersion={desktopAppVersion}
          availableUpdateVersion={desktopUpdateInfo?.hasUpdate ? desktopUpdateInfo.latestVersion : null}
          onOpenUpdatePrompt={() => {
            setIsUpdateBannerDismissed(false);
            setSettingsInitialTab('about');
            setIsSettingsModalOpen(true);
          }}
          authNavbarNode={
            <StudioAuthNavbarControl
              user={currentAuthUser}
              isPending={isAuthPending}
              isAdminOverride={isEffectiveAdmin}
              themeMode={themeMode}
              language={language}
              compact
              onOpenAuthView={openAuthView}
              onOpenAdmin={openAdminDashboard}
              onSignOut={handleAuthSignOut}
            />
          }
          onGoHome={() => {
            exitSourcePreview();
            resetAiDirectorSession();
            setLegalPage(null);
            setActiveView('home');
          }}
          onOpenEditor={() => {
            setLegalPage(null);
            setActiveView('workstation');
          }}
          onNewProject={async () => {
            exitSourcePreview();
            const newId = `project_${Date.now()}`;
            const newName = generateUniqueProjectName(
              subProjects.map((p) => p.name),
              undefined,
              language
            );
            const newProj: StoredProject = {
              id: newId,
              name: newName,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              aspectRatio: 'original',
              durationSec: 0,
              clips: [],
              version: 1,
            };
            void trackProjectSave(saveProject(newProj).then(() => refreshStorageStats())).catch(() => {});
            setActiveProjectId(newId);
            setProjectName(newName);
            setAspectRatio('original');
            setClips([]);
            setMediaCards([]);
            setMarkers([]);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedClipId(null);
            setSelectedClipIds([]);
            setSelectedResourceIds([]);
            setPlayheadSec(0);
            setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
            resetAiDirectorSession();
            setSubProjects((prev) => [newProj, ...prev.filter((p) => p.id !== newProj.id)]);
            setLegalPage(null);
            setActiveView('workstation');
          }}
          onImportMedia={() => {
            setLegalPage(null);
            setActiveView('workstation');
            setTimeout(() => mediaInputRef.current?.click(), 50);
          }}
          onSaveProject={handleExportTdoCutProject}
          onExportVideo={() => {
            setLegalPage(null);
            setActiveView('workstation');
            setIsExportModalOpen(true);
          }}
          onUndo={handleUndo}
          onToggleTheme={() => setThemeMode((t) => (t === 'dark' ? 'light' : 'dark'))}
          onToggleAiDirector={() => setIsAiDirectorOpen((v) => !v)}
          onOpenMatrixBatch={() => {
            setActiveView('workstation');
            setIsMatrixModalOpen(true);
          }}
          onOpenProjectDetails={() => {
            setActiveView('workstation');
            setInspectorMode('project_details');
          }}
          onOpenSettings={() => {
            setSettingsInitialTab('project');
            setIsSettingsModalOpen(true);
          }}
          onOpenShortcuts={() => setIsShortcutsModalOpen(true)}
          onOpenLegalPage={openLegalPage}
        />
      )}

      {/* Desktop App New Release Notification Banner */}
      {isDesktopApp && desktopUpdateInfo?.hasUpdate && !isUpdateBannerDismissed && (
        <div className="w-full bg-[#0F1B24] border-b border-[#00CAE0]/35 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white z-[125]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold text-[10px] shrink-0">
              v{desktopUpdateInfo.latestVersion}
            </span>
            <span className="truncate">
              {language === 'en'
                ? `A new version of TDOCUT Desktop (v${desktopUpdateInfo.latestVersion}) is available (installed: v${desktopAppVersion}).`
                : `Đã có phiên bản TDOCUT Desktop mới (v${desktopUpdateInfo.latestVersion}) — bản hiện tại: v${desktopAppVersion}.`}
            </span>
            {(desktopUpdateJobState?.status === 'downloading' || desktopUpdateJobState?.status === 'verifying') && (
              <span className="font-mono text-[#00CAE0] shrink-0">
                {desktopUpdateJobState.status === 'verifying'
                  ? 'SHA-256...'
                  : `${desktopUpdateJobState.progressPct}%`}
              </span>
            )}
            {desktopUpdateJobState?.status === 'error' && desktopUpdateJobState.error && (
              <span className="text-rose-400 truncate max-w-[260px]">
                {desktopUpdateJobState.error}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {desktopUpdateJobState?.status === 'ready' ? (
              <button
                type="button"
                onClick={() => void handleInstallDesktopUpdate()}
                className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-[#071013] font-bold cursor-pointer"
              >
                {language === 'en' ? 'Install & Restart' : 'Cài đặt & Khởi động lại'}
              </button>
            ) : desktopUpdateInfo.canAutoInstall ? (
              <button
                type="button"
                disabled={desktopUpdateJobState?.status === 'downloading' || desktopUpdateJobState?.status === 'verifying'}
                onClick={() => void handleDownloadDesktopUpdate()}
                className="px-2.5 py-1 rounded bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold cursor-pointer disabled:opacity-60"
              >
                {desktopUpdateJobState?.status === 'downloading' || desktopUpdateJobState?.status === 'verifying'
                  ? language === 'en'
                    ? 'Downloading...'
                    : 'Đang tải...'
                  : language === 'en'
                  ? 'Update Now'
                  : 'Cập nhật ngay'}
              </button>
            ) : (
              isAllowedDesktopUpdateUrl(desktopUpdateInfo.releasePageUrl) && (
                <button
                  type="button"
                  onClick={() => sendDesktopHostCommand('open-external-url', { url: desktopUpdateInfo.releasePageUrl })}
                  className="px-2.5 py-1 rounded bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold cursor-pointer"
                >
                  {language === 'en' ? 'Open Release Page' : 'Tải bản mới'}
                </button>
              )
            )}
            <button
              type="button"
              onClick={() => {
                setSettingsInitialTab('about');
                setIsSettingsModalOpen(true);
              }}
              className="px-2 py-1 rounded border border-white/15 text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              {language === 'en' ? 'Details' : 'Chi tiết'}
            </button>
            <button
              type="button"
              onClick={() => setIsUpdateBannerDismissed(true)}
              className="px-2 py-1 rounded border border-white/15 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              {language === 'en' ? 'Later' : 'Để sau'}
            </button>
          </div>
        </div>
      )}

      {/* Browser Google OAuth -> Desktop Deep Link Banner when signed in via ?desktop=1 */}
      {desktopDeepLinkHandoffUrl && !isDesktopApp && (
        <div className="w-full bg-[#131722] border-b border-[#2A3145] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white z-[130]">
          <span>
            {language === 'en'
              ? 'Google sign-in complete! Opening TDOCUT Desktop with your session...'
              : 'Đăng nhập Google thành công! Đang chuyển phiên đăng nhập về TDOCUT Desktop...'}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={desktopDeepLinkHandoffUrl}
              className="px-3 py-1 rounded bg-[#00CAE0] text-[#071013] font-bold hover:bg-[#00D8EE]"
            >
              {language === 'en' ? 'Open TDOCUT Desktop' : 'Mở TDOCUT Desktop ngay'}
            </a>
            <button
              type="button"
              onClick={() => setDesktopDeepLinkHandoffUrl(null)}
              className="px-2 py-1 rounded border border-white/20 text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              {language === 'en' ? 'Dismiss' : 'Đóng'}
            </button>
          </div>
        </div>
      )}

      {/* TOP TDOCUT APPLICATION TITLE BAR (Web Workstation & Admin only — hidden on Desktop where DesktopFramelessTitleBar is unified) */}
      {!isDesktopApp && !legalPage && activeView !== 'home' && !isMobile && (
        <header className={`relative flex items-center justify-between px-3 h-11 border-b shrink-0 z-[90] select-none ${
          themeMode === 'light'
            ? 'bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
            : 'bg-[#131418] border-[#24262E] text-[#E4E4E7]'
        }`}>
        {/* Left Brand, Logo & Editor Menu (hidden on Admin view) */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-bold text-xs tracking-tight">
            <img
              src="/assets/logo.png"
              alt="TDOCUT Logo"
              className="w-6 h-6 rounded-md object-contain bg-white/95 p-0.5 shadow-xs shrink-0"
            />
            <span className={`font-extrabold tracking-tight text-[13px] ${
              themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
            }`}>TDOCUT</span>
            {activeView === 'admin' && (
              <span className="px-2 py-0.5 rounded-md bg-[#00CAE0]/15 text-[#00CAE0] border border-[#00CAE0]/30 text-[10px] font-bold uppercase tracking-wider">
                Admin
              </span>
            )}
          </div>

          {/* TDOCUT "Menu ▾" Dropdown (Workstation / Source viewer only) */}
          {activeView !== 'admin' && (
          <div ref={topMenuContainerRef} className="relative">
            <button
              ref={topMenuButtonRef}
              type="button"
              onClick={() => setIsTopMenuOpen((o) => !o)}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded cursor-pointer transition-all border ${
                themeMode === 'light'
                  ? 'text-[#0F172A] bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#CBD5E1]'
                  : 'text-[#D1D5DB] hover:text-white bg-[#1A1B22] hover:bg-[#242630] border-[#2D303C] hover:border-[#383C48]'
              }`}
            >
              <span>{uiText.menu}</span>
              <ChevronDown className="w-3 h-3 text-[#9CA3AF]" />
            </button>

            {isTopMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-[90] bg-black/10"
                  onClick={() => setIsTopMenuOpen(false)}
                  onTouchStart={() => setIsTopMenuOpen(false)}
                />
                <div
                  ref={topMenuPopoverRef}
                  className={`absolute left-0 top-9 w-64 max-h-[calc(100dvh-64px)] overflow-y-auto overscroll-contain rounded-lg shadow-2xl py-1.5 z-[95] text-xs backdrop-blur-md border ${
                    themeMode === 'light'
                      ? 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#181920] border-[#2D303B] text-[#E5E7EB]'
                  }`}
                >
                <button
                  type="button"
                  onClick={() => {
                    if (activeProjectId && projectName.trim()) {
                      const currentDur = totalTimelineDuration;
                      const existingProj = subProjects.find((p) => p.id === activeProjectId);
                      const nowIso = new Date().toISOString();
                      const snapshot: StoredProject = {
                        id: activeProjectId,
                        name: projectName,
                        createdAt: existingProj?.createdAt || nowIso,
                        updatedAt: nowIso,
                        aspectRatio,
                        durationSec: currentDur,
                        thumbnailUrl: existingProj?.thumbnailUrl || coverDataUrl || undefined,
                        clips,
                        metadata: {
                          ...(existingProj?.metadata || {}),
                          markers,
                          mediaCards: serializeMediaCardsForMetadata(mediaCards),
                        },
                        version: 1,
                      };
                      void saveProject(snapshot).then(() => refreshStorageStats()).catch(() => {});
                      setSubProjects((prev) =>
                        prev.map((p) =>
                          p.id === activeProjectId
                            ? { ...p, name: projectName, aspectRatio, clips, durationSec: currentDur, updatedAt: nowIso }
                            : p
                        )
                      );
                    }
                    exitSourcePreview();
                    resetAiDirectorSession();
                    setActiveView('home');
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-left text-[#00CAE0] hover:bg-[#00CAE0]/15 font-semibold cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Home className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{language === 'en' ? 'Back to Home Hub' : 'Về màn hình Trang chủ'}</span>
                  </span>
                </button>
                <div className="my-1 border-t border-[#2E2E3A]" />
                <div className="px-3 py-1 text-[9px] font-bold uppercase text-[#71717A]">
                  {language === 'en' ? 'File & Project' : 'Tệp & Dự án TDOCUT'}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    exitSourcePreview();
                    const newId = `project_${Date.now()}`;
                    const newName = generateUniqueProjectName(
                      subProjects.map((p) => p.name),
                      undefined,
                      language
                    );
                    const newProj: StoredProject = {
                      id: newId,
                      name: newName,
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                      aspectRatio: 'original',
                      durationSec: 0,
                      clips: [],
                      version: 1,
                    };
                    void trackProjectSave(saveProject(newProj).then(() => refreshStorageStats())).catch(() => {});
                    setActiveProjectId(newId);
                    setProjectName(newName);
                    setAspectRatio('original');
                    setClips([]);
                    setMediaCards([]);
                    setMarkers([]);
                    setHistoryPast([]);
                    setHistoryFuture([]);
                    setSelectedClipId(null);
                    setSelectedClipIds([]);
                    setSelectedResourceIds([]);
                    setPlayheadSec(0);
                    setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
                    resetAiDirectorSession();
                    setSubProjects((prev) => [newProj, ...prev.filter((p) => p.id !== newProj.id)]);
                    setActiveView('workstation');
                    setIsTopMenuOpen(false);
                    showToast(
                      language === 'en'
                        ? `Created new project "${newName}"!`
                        : `Đã khởi tạo dự án mới "${newName}"!`
                    );
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{language === 'en' ? 'New Project' : 'Dự án mới (New project)'}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#71717A]">Ctrl+N</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    mediaInputRef.current?.click();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{language === 'en' ? 'Import Media' : 'Nhập tệp (Import media)'}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#71717A]">Ctrl+I</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportTdoCutProject();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{uiText.saveProjectJson}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    tdoCutProjectInputRef.current?.click();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{uiText.loadProjectJson}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsExportModalOpen(true);
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{language === 'en' ? 'Export Video' : 'Xuất video (Export)'}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#71717A]">Ctrl+E</span>
                </button>
                <div className="px-3 pt-1 pb-0.5 text-[9px] font-bold uppercase text-[#71717A]">
                  {language === 'en' ? 'Quick Sidecar Exports' : 'Xuất nhanh XML / EDL / Phụ đề'}
                </div>
                <div className="px-2.5 pb-1 grid grid-cols-5 gap-1">
                  <button
                    type="button"
                    title={language === 'en' ? 'Export Premiere / DaVinci XML' : 'Xuất XML (Premiere / DaVinci)'}
                    onClick={() => {
                      const xml = exportTimelineToXml(clips, projectName, 30);
                      downloadTextSidecarFile(
                        `${projectName.replace(/\s+/g, '_')}_Premiere.xml`,
                        xml,
                        'application/xml;charset=utf-8'
                      );
                      setIsTopMenuOpen(false);
                      showToast('Đã xuất file XML tương thích Adobe Premiere & DaVinci Resolve!');
                    }}
                    className={`py-1 rounded text-[10px] font-semibold border cursor-pointer text-center ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] text-[#334155] border-[#CBD5E1] hover:border-[#00CAE0]'
                        : 'bg-[#22222A] hover:bg-[#00CAE0]/15 text-[#D4D4D8] border-[#32323E] hover:border-[#00CAE0]'
                    }`}
                  >
                    XML
                  </button>
                  <button
                    type="button"
                    title={language === 'en' ? 'Export CMX 3600 EDL' : 'Xuất EDL (CMX 3600)'}
                    onClick={() => {
                      const edl = exportTimelineToEdl(clips, projectName, 30);
                      downloadTextSidecarFile(
                        `${projectName.replace(/\s+/g, '_')}.edl`,
                        edl,
                        'text/plain;charset=utf-8'
                      );
                      setIsTopMenuOpen(false);
                      showToast('Đã xuất file CMX 3600 EDL!');
                    }}
                    className={`py-1 rounded text-[10px] font-semibold border cursor-pointer text-center ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] text-[#334155] border-[#CBD5E1] hover:border-[#00CAE0]'
                        : 'bg-[#22222A] hover:bg-[#00CAE0]/15 text-[#D4D4D8] border-[#32323E] hover:border-[#00CAE0]'
                    }`}
                  >
                    EDL
                  </button>
                  <button
                    type="button"
                    title={language === 'en' ? 'Export Subtitles (.SRT)' : 'Xuất phụ đề (.SRT)'}
                    onClick={() => {
                      const srt = serializeSubtitlesToSrt(clips);
                      setIsTopMenuOpen(false);
                      if (!srt.trim()) {
                        showToast(
                          language === 'en'
                            ? 'No subtitle clips found on Track 2/6 to export .SRT.'
                            : 'Chưa có phụ đề nào trên Track 2/6 để xuất .SRT!'
                        );
                        return;
                      }
                      downloadTextSidecarFile(
                        `${projectName.replace(/\s+/g, '_')}_subtitles.srt`,
                        srt,
                        'text/plain;charset=utf-8'
                      );
                      showToast(
                        language === 'en'
                          ? 'Exported UTF-8 SubRip subtitles (.srt)!'
                          : 'Đã xuất phụ đề SubRip (.srt) chuẩn UTF-8!'
                      );
                    }}
                    className={`py-1 rounded text-[10px] font-semibold border cursor-pointer text-center ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] text-[#334155] border-[#CBD5E1] hover:border-[#00CAE0]'
                        : 'bg-[#22222A] hover:bg-[#00CAE0]/15 text-[#D4D4D8] border-[#32323E] hover:border-[#00CAE0]'
                    }`}
                  >
                    SRT
                  </button>
                  <button
                    type="button"
                    title={language === 'en' ? 'Export Bilingual Subtitles (.ASS)' : 'Xuất phụ đề song ngữ (.ASS)'}
                    onClick={() => {
                      const hasSubtitles = clips.some(
                        (c) =>
                          !c.stickerEmoji &&
                          Boolean(c.subtitleText?.trim()) &&
                          (c.trackIndex === 2 || c.trackIndex === 6)
                      );
                      setIsTopMenuOpen(false);
                      if (!hasSubtitles) {
                        showToast(
                          language === 'en'
                            ? 'No subtitle clips found on Track 2/6 to export .ASS.'
                            : 'Chưa có phụ đề nào trên Track 2/6 để xuất .ASS!'
                        );
                        return;
                      }
                      const ass = serializeBilingualAss(clips, { title: projectName });
                      downloadTextSidecarFile(
                        `${projectName.replace(/\s+/g, '_')}_bilingual.ass`,
                        ass,
                        'text/plain;charset=utf-8'
                      );
                      showToast(
                        language === 'en'
                          ? 'Exported Bilingual SubStation Alpha (.ass)!'
                          : 'Đã xuất phụ đề song ngữ SubStation Alpha (.ass)!'
                      );
                    }}
                    className={`py-1 rounded text-[10px] font-semibold border cursor-pointer text-center ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] text-[#334155] border-[#CBD5E1] hover:border-[#00CAE0]'
                        : 'bg-[#22222A] hover:bg-[#00CAE0]/15 text-[#D4D4D8] border-[#32323E] hover:border-[#00CAE0]'
                    }`}
                  >
                    ASS
                  </button>
                  <button
                    type="button"
                    title={language === 'en' ? 'Export Subtitles (.VTT)' : 'Xuất phụ đề (.VTT)'}
                    onClick={() => {
                      const vtt = exportSubtitlesToVtt(clips);
                      downloadTextSidecarFile(
                        `${projectName.replace(/\s+/g, '_')}_subtitles.vtt`,
                        vtt,
                        'text/vtt;charset=utf-8'
                      );
                      setIsTopMenuOpen(false);
                      showToast('Đã xuất phụ đề WebVTT (.vtt)!');
                    }}
                    className={`py-1 rounded text-[10px] font-semibold border cursor-pointer text-center ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] text-[#334155] border-[#CBD5E1] hover:border-[#00CAE0]'
                        : 'bg-[#22222A] hover:bg-[#00CAE0]/15 text-[#D4D4D8] border-[#32323E] hover:border-[#00CAE0]'
                    }`}
                  >
                    VTT
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const chapters = exportMarkersToYouTubeChapters(markers, clips);
                    setIsTopMenuOpen(false);
                    if (!chapters.trim()) {
                      showToast(
                        language === 'en'
                          ? 'Add at least 1 marker or Track 0 video clip before copying chapters.'
                          : 'Hãy thêm ít nhất 1 Marker hoặc clip trên rãnh chính trước khi sao chép Chapters.'
                      );
                      return;
                    }
                    navigator.clipboard?.writeText(chapters).catch(() => {});
                    showToast(
                      language === 'en'
                        ? 'Copied YouTube Chapters to Clipboard!'
                        : 'Đã sao chép mục lục YouTube Chapters vào Clipboard!'
                    );
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{language === 'en' ? 'Copy YouTube Chapters' : 'Sao chép YouTube Chapters'}</span>
                </button>

                <div className="my-1 border-t border-[#2E2E3A]" />
                <div className="px-3 py-1 text-[9px] font-bold uppercase text-[#71717A]">
                  {language === 'en' ? 'Workspace Layout' : 'Bố cục Không gian'}
                </div>
                <div className="px-2.5 pb-1.5 grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'balanced', label: language === 'en' ? 'Balanced' : 'Cân bằng' },
                      { id: 'focus_preview', label: language === 'en' ? 'Preview' : 'Xem rộng' },
                      { id: 'edit_timeline', label: language === 'en' ? 'Timeline' : 'Dựng dài' },
                    ] as const
                  ).map((lay) => (
                    <button
                      key={lay.id}
                      type="button"
                      onClick={() => {
                        applyWorkspaceLayoutPreset(lay.id);
                        setIsTopMenuOpen(false);
                      }}
                      className={`px-1.5 py-1 rounded text-[10px] font-medium border cursor-pointer text-center transition-colors ${
                        themeMode === 'light'
                          ? 'bg-[#F8FAFC] hover:bg-[#E0FBF8] text-[#334155] border-[#CBD5E1] hover:border-[#00CAE0]'
                          : 'bg-[#22222A] hover:bg-[#00CAE0]/15 text-[#D4D4D8] border-[#32323E] hover:border-[#00CAE0]'
                      }`}
                    >
                      {lay.label}
                    </button>
                  ))}
                </div>

                <div className="my-1 border-t border-[#2E2E3A]" />
                <div className="px-3 py-1 text-[9px] font-bold uppercase text-[#71717A]">
                  {language === 'en' ? 'Studio Tools & System' : 'Công cụ & Hệ thống'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const { clips: repaired, adjustedCount } = resolveNonDestructiveTrackOverlaps(
                      clips,
                      trackLocks
                    );
                    setIsTopMenuOpen(false);
                    if (adjustedCount === 0) {
                      showToast(
                        language === 'en'
                          ? 'No overlapping clips detected on unlocked tracks.'
                          : 'Không có clip nào bị chồng lấn trên các rãnh đang mở khóa.'
                      );
                      return;
                    }
                    commitClips(repaired, 'repair-overlaps');
                    showToast(
                      language === 'en'
                        ? `Resolved ${adjustedCount} overlapping clip(s) across tracks!`
                        : `Đã tách & căn lại ${adjustedCount} clip bị chồng lấn trên các rãnh!`
                    );
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{language === 'en' ? 'Fix Track Overlaps' : 'Dọn chồng lấn các rãnh'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveDeadAirSilence();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{uiText.removeSilence}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSyncVideoClipsToBeats();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <Music className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{uiText.autoBeatSync}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleUndo();
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Undo2 className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{language === 'en' ? 'Undo' : 'Hoàn tác (Undo)'}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#71717A]">Ctrl+Z</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsModalOpen(true);
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>
                    {language === 'en'
                      ? 'Settings & Language (VI / EN)'
                      : 'Cài đặt Hệ thống & Ngôn ngữ (VI / EN)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('workstation');
                    setIsMatrixModalOpen(true);
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>
                    {language === 'en'
                      ? 'Matrix Batch Generator'
                      : 'Công cụ AI hàng loạt (Matrix Batch)'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('workstation');
                    setInspectorMode('project_details');
                    setIsTopMenuOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#00CAE0]/15 hover:text-[#00CAE0] flex items-center gap-1.5 cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{language === 'en' ? 'Project Info' : 'Chi tiết dự án (Project Info)'}</span>
                </button>
              </div>
            </>
          )}
          </div>
          )}
        </div>

        {/* Center Inline Editable Project Title (Workstation only) */}
        <div className="flex items-center gap-2">
          {activeView !== 'admin' && (
            isEditingProjectName ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  value={projectName}
                  placeholder={language === 'en' ? 'Enter project name' : 'Nhập tên dự án'}
                  onChange={(e) => setProjectName(e.target.value)}
                  onBlur={() => setIsEditingProjectName(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setIsEditingProjectName(false);
                  }}
                  aria-label="Sửa tên dự án"
                  className={`px-2 py-0.5 text-xs rounded font-medium w-44 text-center border ${
                    themeMode === 'light'
                      ? 'bg-white border-[#00B8CE] text-[#0F172A]'
                      : 'bg-[#111114] border-[#00CAE0] text-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setIsEditingProjectName(false)}
                  className="p-1 text-[#00CAE0] cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingProjectName(true)}
                title={
                  language === 'en'
                    ? 'Click to rename project (Auto-saved to LocalStorage)'
                    : 'Bấm để đổi tên dự án (Tự động lưu vào LocalStorage)'
                }
                className={`flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded cursor-pointer transition-colors ${
                  themeMode === 'light'
                    ? 'text-[#0F172A] hover:bg-[#F1F5F9] border border-transparent hover:border-[#CBD5E1]'
                    : 'text-[#D4D4D8] hover:text-white hover:bg-[#25252C]'
                }`}
              >
                <span data-testid="top-header-project-title">
                  {projectName || (language === 'en' ? 'Enter project name' : 'Nhập tên dự án')}
                </span>
              </button>
            )
          )}

          {statusToast && (
            <span className={`px-2 py-0.5 text-[10px] font-medium border rounded ${
              themeMode === 'light'
                ? 'bg-[#ECFEFF] text-[#0F766E] border-[#A5F3FC]'
                : 'bg-[#25262C] text-[#D4D4D8] border-[#343640]'
            }`}>
              {language === 'en' ? translateViToEnText(statusToast) : statusToast}
            </span>
          )}
        </div>

        {/* Right Actions: Theme Toggle (Light/Dark), Shortcuts, Settings — Save Project & Export ONLY shown in Workstation Editor */}
        <div className="flex items-center gap-1.5">
          {/* LIGHT / DARK STUDIO THEME TOGGLE BUTTON */}
          <button
            type="button"
            onClick={() => {
              const nextTheme: StudioThemeMode = themeMode === 'dark' ? 'light' : 'dark';
              setThemeMode(nextTheme);
              showToast(
                nextTheme === 'light'
                  ? language === 'en'
                    ? 'Switched to Light Studio Theme'
                    : 'Đã chuyển sang Giao diện Sáng (Light Mode)!'
                  : language === 'en'
                  ? 'Switched to Dark Studio Theme'
                  : 'Đã chuyển sang Giao diện Tối (Dark Mode)!'
              );
            }}
            title={uiText.switchThemeTitle}
            aria-label="Đổi giao diện Sáng / Tối"
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-semibold transition-all cursor-pointer ${
              themeMode === 'light'
                ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                : 'bg-[#1A1B22] hover:bg-[#242630] text-[#D1D5DB] hover:text-white border-[#2D303C] hover:border-[#383C48]'
            }`}
          >
            {themeMode === 'light' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span className="hidden md:inline">
                  {language === 'en' ? 'Light' : 'Sáng'}
                </span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span className="hidden md:inline">
                  {language === 'en' ? 'Dark' : 'Tối'}
                </span>
              </>
            )}
          </button>

          {activeView !== 'admin' && (
            <>
              <button
                type="button"
                onClick={() => setIsShortcutsModalOpen(true)}
                title={uiText.shortcuts}
                aria-label="Phím tắt"
                className={`p-1.5 rounded border transition-all cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#475569] hover:text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#1A1B22] hover:bg-[#242630] text-[#D1D5DB] hover:text-white border-[#2D303C] hover:border-[#383C48]'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <StudioAuthNavbarControl
            user={currentAuthUser}
            isPending={isAuthPending}
            isAdminOverride={isEffectiveAdmin}
            themeMode={themeMode}
            language={language}
            compact
            onOpenAuthView={openAuthView}
            onOpenAdmin={openAdminDashboard}
            onSignOut={handleAuthSignOut}
          />

          {activeView !== 'admin' && (
            <>
              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(true)}
                title={uiText.settings}
                aria-label="Cài đặt hệ thống"
                className={`p-1.5 rounded border transition-all cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#475569] hover:text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#1A1B22] hover:bg-[#242630] text-[#D1D5DB] hover:text-white border-[#2D303C] hover:border-[#383C48]'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setIsAiDirectorOpen((v) => !v)}
                title="Mở TDOCUT AI (Chatbot, Chỉnh sửa Timeline, Tạo ảnh & API Key)"
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-all cursor-pointer ${
                  isAiDirectorOpen
                    ? themeMode === 'light'
                      ? 'bg-[#00CAE0] border-[#00B4CC] text-[#071013] shadow-xs'
                      : 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                    : themeMode === 'light'
                    ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#1E2028] hover:bg-[#262832] text-[#E4E4E7] border-[#2E313C]'
                }`}
              >
                <Bot
                  className={`w-3.5 h-3.5 ${
                    isAiDirectorOpen && themeMode === 'light'
                      ? 'text-[#071013]'
                      : 'text-[#00CAE0]'
                  }`}
                />
                <span className="hidden sm:inline">TDOCUT AI</span>
              </button>

              <button
                type="button"
                onClick={handleExportTdoCutProject}
                title={uiText.saveProjectJson}
                className={`hidden md:flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded border transition-all cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#1E2028] hover:bg-[#262832] text-[#E4E4E7] border-[#2E313C]'
                }`}
              >
                <Download className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span>{language === 'en' ? 'Save Project' : 'Lưu Dự án'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsExportModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-1 text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] active:bg-[#00B8CE] text-[#071013] rounded transition-all shadow-xs cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{language === 'en' ? 'Export' : 'Xuất'}</span>
              </button>
            </>
          )}
        </div>
      </header>
      )}

      {/* MAIN BODY (LEGAL PAGES vs HOME SCREEN LAUNCHER vs ADMIN vs 4-ZONE EDITOR) */}
      {legalPage ? (
        <LegalPagesView
          page={legalPage}
          language={language}
          themeMode={themeMode}
          onChangeLanguage={setLanguage}
          onToggleTheme={() => setThemeMode((t) => (t === 'dark' ? 'light' : 'dark'))}
          onNavigatePage={(p) => openLegalPage(p)}
          onBackToApp={closeLegalPage}
        />
      ) : activeView === 'admin' && currentAuthUser && isEffectiveAdmin ? (
        <Suspense fallback={null}>
          <AdminDashboardView
            currentUser={currentAuthUser}
            themeMode={themeMode}
            language={language}
            initialAccess={adminAccess}
            initialUrlAction={adminUrlAction}
            onAdminAccessChanged={refreshLiveAdminAccess}
            onBackHome={() => {
              setActiveView('home');
              if (typeof window !== 'undefined' && window.history?.pushState) {
                window.history.pushState({}, '', '/');
              }
            }}
            onToast={showToast}
          />
        </Suspense>
      ) : activeView === 'home' ? (
        <HomeLauncherView
          projects={subProjects}
          activeProjectName={projectName}
          autoCloudBackup={autoCloudBackup}
          authUserId={currentAuthUser?.id || null}
          isAuthenticated={Boolean(currentAuthUser)}
          isAdmin={isEffectiveAdmin}
          adminAccess={adminAccess}
          pendingAdminActionsForMe={pendingAdminActionsForMe}
          currentAuthUser={currentAuthUser}
          initialAdminUrlAction={adminUrlAction}
          onRefreshAdminAccess={refreshLiveAdminAccess}
          isSyncingProjects={isCloudSyncingProjects || (isAuthPending && !currentAuthUser)}
          isDesktopApp={isDesktopApp}
          onRequireAuth={() => openAuthView('login')}
          onOpenAdmin={openAdminDashboard}
          onOpenLegalPage={openLegalPage}
          authNavbarNode={
            <StudioAuthNavbarControl
              user={currentAuthUser}
              isPending={isAuthPending}
              isAdminOverride={isEffectiveAdmin}
              themeMode={themeMode}
              language={language}
              onOpenAuthView={openAuthView}
              onOpenAdmin={openAdminDashboard}
              onSignOut={handleAuthSignOut}
            />
          }
          onCreateNewProject={async () => {
            const activeLocalCount = subProjects.filter((p) => !p.isDeletedInTrash).length;
            if (!currentAuthUser && activeLocalCount >= GUEST_MAX_LOCAL_PROJECTS) {
              showToast(
                language === 'en'
                  ? `Guest mode allows up to ${GUEST_MAX_LOCAL_PROJECTS} local projects. Sign in free for unlimited projects & Neon sync!`
                  : `Chế độ khách chỉ tạo tối đa ${GUEST_MAX_LOCAL_PROJECTS} dự án tạm dưới máy. Đăng nhập để lưu đám mây!`
              );
              openAuthView('login');
              return;
            }
            exitSourcePreview();
            const newId = `project_${Date.now()}`;
            const newName = generateUniqueProjectName(
              subProjects.map((p) => p.name),
              undefined,
              language
            );
            const newProj: StoredProject = {
              id: newId,
              name: newName,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              aspectRatio: 'original',
              durationSec: 0,
              clips: [],
              version: 1,
            };
            void trackProjectSave(saveProject(newProj).then(() => refreshStorageStats())).catch(() => {});
            setActiveProjectId(newId);
            setProjectName(newName);
            setAspectRatio('original');
            setClips([]);
            setMediaCards([]);
            setMarkers([]);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedClipId(null);
            setSelectedClipIds([]);
            setSelectedResourceIds([]);
            setTopLeftCategory('media');
            setSidebarFolder('all');
            setSubCategoryFilter('all');
            setSearchQuery('');
            setInspectorMode('project_details');
            setInspectorTab('video');
            setTextSubTab('basic');
            setPlayheadSec(0);
            setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
            resetAiDirectorSession();
            setSubProjects((prev) => [newProj, ...prev.filter((p) => p.id !== newProj.id)]);
            setActiveView('workstation');
            showToast(
              language === 'en'
                ? `Created new project "${newName}"!`
                : `Đã khởi tạo dự án mới "${newName}"!`
            );
          }}
          onOpenProject={async (sub) => {
            exitSourcePreview();
            resetAiDirectorSession();
            setActiveProjectId(sub.id);
            activeProjectIdRef.current = sub.id;
            let restored = sub.clips.map((c) => ({ ...c }));
            const subMeta = (sub as SubProjectItem & {
              metadata?: { markers?: TimelineMarker[]; mediaCards?: MediaCardItem[] };
            }).metadata;
            const savedMetaCards = Array.isArray(subMeta?.mediaCards) ? subMeta.mediaCards : [];
            let fastResolved = false;
            const hydratePromise = restoreProjectMediaBlobs(restored, sub.id);
            void hydratePromise
              .then((lateRestored) => {
                if (!fastResolved && activeProjectIdRef.current === sub.id) {
                  applyHydratedCloudClips(sub.id, lateRestored, savedMetaCards);
                  setMissingMediaClips(inspectMissingProjectMedia(lateRestored));
                }
              })
              .catch(() => undefined);
            try {
              restored = await Promise.race([
                hydratePromise.then((resClips) => {
                  fastResolved = true;
                  return resClips;
                }),
                new Promise<TimelineClip[]>((resolve) =>
                  window.setTimeout(() => resolve(restored), 6000)
                ),
              ]);
            } catch {
              // Keep raw clip list if blob restore fails
            }
            const integrity = repairOverlappingTrackClips(restored);
            setClips(integrity.clips);
            setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
            ensureTracksForClips(integrity.clips);
            const restoredCards = await buildRestoredMediaCards(integrity.clips, savedMetaCards);
            if (activeProjectIdRef.current === sub.id) {
              setMediaCards(restoredCards);
            }
            setMarkers(Array.isArray(subMeta?.markers) ? subMeta.markers : []);
            const missingMedia = fastResolved ? inspectMissingProjectMedia(integrity.clips) : [];
            setMissingMediaClips(missingMedia);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedClipId(null);
            setSelectedClipIds([]);
            setSelectedResourceIds([]);
            setTopLeftCategory('media');
            setSidebarFolder('all');
            setSubCategoryFilter('all');
            setSearchQuery('');
            setInspectorMode('project_details');
            setInspectorTab('video');
            setTextSubTab('basic');
            setPlayheadSec(0);
            setProjectName(sub.name);
            setAspectRatio(
              (sub.clips?.length ?? 0) === 0 && sub.aspectRatio === '16:9'
                ? 'original'
                : ((sub.aspectRatio as AspectRatioOption) || 'original')
            );
            setActiveView('workstation');
            if (!fastResolved) {
              showToast(
                language === 'en'
                  ? `Opened "${sub.name}" — syncing cloud media in background...`
                  : `Đã mở "${sub.name}" — đang tải media đồng bộ từ đám mây...`
              );
            } else if (missingMedia.length > 0) {
              showToast(
                language === 'en'
                  ? `Opened "${sub.name}" (${missingMedia.length} large media file(s) need relinking on this device).`
                  : `Đã mở "${sub.name}" (${missingMedia.length} tệp nặng cần chọn lại trên thiết bị này).`
              );
            } else {
              showToast(
                language === 'en'
                  ? `Opened project "${sub.name}"!`
                  : `Đã mở dự án "${sub.name}"!`
              );
            }
          }}
          onDeleteProject={async (id) => {
            await setProjectTrashStatus(id, true);
            setSubProjects((prev) =>
              prev.map((s) => (s.id === id ? { ...s, isDeletedInTrash: true } : s))
            );
            if (id === activeProjectId) {
              exitSourcePreview();
              setActiveProjectId('');
              setClips([]);
              setMediaCards([]);
              setMarkers([]);
              setProjectName('');
            }
            showToast(
              language === 'en'
                ? 'Moved project to Trash (30-day retention)!'
                : 'Đã chuyển dự án vào Thùng rác (lưu trữ 30 ngày)!'
            );
          }}
          onRestoreProject={async (id) => {
            await setProjectTrashStatus(id, false);
            setSubProjects((prev) =>
              prev.map((s) => (s.id === id ? { ...s, isDeletedInTrash: false } : s))
            );
            showToast(
              language === 'en'
                ? 'Restored project from Trash!'
                : 'Đã khôi phục dự án từ Thùng rác!'
            );
          }}
          onPermanentDeleteProject={async (id) => {
            await deleteProjectPermanently(id);
            setSubProjects((prev) => prev.filter((s) => s.id !== id));
            if (id === activeProjectId) {
              exitSourcePreview();
              setActiveProjectId('');
              setClips([]);
              setMediaCards([]);
              setMarkers([]);
              setProjectName('');
            }
            void refreshStorageStats();
            showToast(
              language === 'en'
                ? 'Permanently deleted project from database!'
                : 'Đã xóa vĩnh viễn dự án khỏi hệ thống!'
            );
          }}
          onEmptyTrash={async () => {
            const trashList = subProjects.filter((s) => s.isDeletedInTrash);
            const trashIds = new Set(trashList.map((s) => s.id));
            await deleteProjectsBulkPermanently(trashList.map((s) => s.id));
            setSubProjects((prev) => prev.filter((s) => !s.isDeletedInTrash));
            if (activeProjectId && trashIds.has(activeProjectId)) {
              exitSourcePreview();
              setActiveProjectId('');
              setClips([]);
              setMediaCards([]);
              setMarkers([]);
              setProjectName('');
            }
            void refreshStorageStats();
            showToast(
              language === 'en'
                ? 'Emptied Trash completely!'
                : 'Đã dọn sạch thùng rác thành công!'
            );
          }}
          onDuplicateProject={async (id) => {
            const activeLocalCount = subProjects.filter((p) => !p.isDeletedInTrash).length;
            if (!currentAuthUser && activeLocalCount >= GUEST_MAX_LOCAL_PROJECTS) {
              showToast(
                language === 'en'
                  ? `Guest mode allows up to ${GUEST_MAX_LOCAL_PROJECTS} local projects. Sign in free to duplicate more!`
                  : `Chế độ khách chỉ cho phép tối đa ${GUEST_MAX_LOCAL_PROJECTS} dự án. Đăng nhập miễn phí để nhân bản thêm!`
              );
              openAuthView('login');
              return;
            }
            const sourceProj = subProjects.find((p) => p.id === id);
            const copySuffix = language === 'en' ? 'Copy' : 'Bản sao';
            const suggestedCopyName = sourceProj
              ? generateUniqueProjectName(
                  subProjects.map((p) => p.name),
                  `${sourceProj.name} (${copySuffix})`,
                  language
                )
              : undefined;
            const finalCopy = await duplicateDbProject(id, copySuffix, suggestedCopyName);
            if (!finalCopy) return;
            setSubProjects((prev) => [finalCopy, ...prev]);
            void refreshStorageStats();
            showToast(
              language === 'en'
                ? `Duplicated project "${finalCopy.name}"!`
                : `Đã nhân bản dự án "${finalCopy.name}"!`
            );
          }}
          onRenameProject={async (id, newName) => {
            const uniqueName = generateUniqueProjectName(
              subProjects.filter((s) => s.id !== id).map((s) => s.name),
              newName,
              language
            );
            const target = subProjects.find((s) => s.id === id);
            if (target) {
              await saveProject({
                ...target,
                name: uniqueName,
                updatedAt: new Date().toISOString(),
                durationSec: computeActiveTimelineDurationSec(target.clips),
                version: 1,
              });
            }
            setSubProjects((prev) =>
              prev.map((s) => (s.id === id ? { ...s, name: uniqueName } : s))
            );
            if (activeProjectId === id) {
              setProjectName(uniqueName);
            }
            void refreshStorageStats();
            showToast(
              language === 'en'
                ? `Renamed project to "${uniqueName}"!`
                : `Đã đổi tên dự án thành "${uniqueName}"!`
            );
          }}
          onStartRecordScreen={() => {
            resetAiDirectorSession();
            setActiveView('workstation');
            handleToggleRecordMedia();
          }}
          onOpenMatrixBatch={() => {
            resetAiDirectorSession();
            setActiveView('workstation');
            setIsMatrixModalOpen(true);
          }}
          onOpenQuickTool={(tool: HomeQuickToolId) => {
            resetAiDirectorSession();
            setActiveView('workstation');
            const hasVideo = clips.some((c) => c.trackIndex === 0);
            if (tool === 'long_to_shorts') {
              setAspectRatio('9:16');
              if (hasVideo) {
                setIsSceneCutModalOpen(true);
                showToast(
                  language === 'en'
                    ? 'Opened AI Scene Split (Long Video to 9:16 Shorts)!'
                    : 'Đã mở Công cụ Cắt Phim Dài thành Shorts 9:16!'
                );
              } else {
                setTopLeftCategory('media');
                mediaInputRef.current?.click();
                showToast(
                  language === 'en'
                    ? 'Switched to 9:16 Shorts canvas — select a video to auto-split!'
                    : 'Đã đặt khung 9:16 Shorts — hãy chọn video để cắt nhanh!'
                );
              }
            } else if (tool === 'script_to_video') {
              pendingSubCategoryFilterRef.current = 'bilingual';
              setTopLeftCategory('captions');
              setSubCategoryFilter('bilingual');
              setBilingualSubtitles(true);
              if (isMobile) setRequestedMobileDrawer('text');
              if (hasVideo) {
                handleGenerateAutoCaptions('bilingual', true);
              } else {
                showToast(
                  language === 'en'
                    ? 'Captions Studio ready — import a video first, then click Auto Captions.'
                    : 'Đã mở tab Phụ đề — hãy nhập video hoặc tệp .SRT để tạo phụ đề!'
                );
              }
            } else if ((tool as string) === 'tts' || (tool as string) === 'tts_ai') {
              setTopLeftCategory('text');
              if (isMobile) setRequestedMobileDrawer('text');
              const existingTextClip = clips.find(
                (c) => c.trackIndex === 2 || Boolean(c.subtitleText)
              );
              if (existingTextClip) {
                setSelectedClipId(existingTextClip.id);
                setSelectedClipIds([existingTextClip.id]);
                setInspectorMode('clip');
                setTextSubTab('tts');
              } else {
                const newId = `txt-tts-${Date.now()}`;
                const starterText =
                  language === 'en'
                    ? 'Welcome to TDOCUT Studio!'
                    : 'Chào mừng bạn đến với TDOCUT Studio!';
                commitClips((prev) => [
                  ...prev,
                  {
                    id: newId,
                    name: 'Lồng tiếng AI',
                    filePath: '',
                    trackIndex: 2,
                    startTime: 0,
                    duration: 4.5,
                    sourceIn: 0,
                    speed: 1,
                    volume: 100,
                    flipH: false,
                    cropRatio: 1,
                    subtitleText: starterText,
                    fontSize: resolveDefaultTextFontSizeByAspectRatio(aspectRatio),
                    textColor: '#FFFFFF',
                    textStrokeColor: '#000000',
                    textStrokeWidth: 2,
                    colorHex: '#A45A49',
                  },
                ]);
                setSelectedClipId(newId);
                setSelectedClipIds([newId]);
                setInspectorMode('clip');
                setTextSubTab('tts');
              }
              showToast(
                language === 'en'
                  ? 'Text-to-Speech studio ready — edit script & choose expressive voice!'
                  : 'Đã mở Trình Lồng tiếng AI — sửa lời thoại và chọn giọng đọc diễn cảm!'
              );
            } else if (tool === 'auto_cutout') {
              const firstVid = clips.find((c) => c.trackIndex === 0);
              if (firstVid) {
                setSelectedClipId(firstVid.id);
                setSelectedClipIds([firstVid.id]);
                commitClips((prev) =>
                  prev.map((c) =>
                    c.id === firstVid.id ? { ...c, autoCutout: true } : c
                  )
                );
                setInspectorMode('clip');
                setInspectorTab('video');
                setVideoSubTab('cutout');
                if (isMobile) setRequestedMobileDrawer('overlay');
                showToast(
                  language === 'en'
                    ? 'Enabled AI Auto Cutout on active video clip!'
                    : 'Đã bật Tách nền nhân vật AI (Auto Cutout) cho clip!'
                );
              } else {
                setTopLeftCategory('media');
                setInspectorTab('video');
                setVideoSubTab('cutout');
                if (isMobile) setRequestedMobileDrawer('overlay');
                mediaInputRef.current?.click();
                showToast(
                  language === 'en'
                    ? 'Cutout workspace ready — import a clip to remove background.'
                    : 'Đã mở tab Tách nền — hãy nhập video hoặc ảnh để tách phông!'
                );
              }
            } else if (tool === 'batch_edit') {
              setIsMatrixModalOpen(true);
            }
          }}
          onUseTemplatePreset={(tpl: HomeTemplatePreset) => {
            const activeLocalCount = subProjects.filter((p) => !p.isDeletedInTrash).length;
            if (!currentAuthUser && activeLocalCount >= GUEST_MAX_LOCAL_PROJECTS) {
              showToast(
                language === 'en'
                  ? `Guest mode allows up to ${GUEST_MAX_LOCAL_PROJECTS} local projects. Sign in to unlock templates cloud sync!`
                  : `Chế độ khách chỉ tạo tối đa ${GUEST_MAX_LOCAL_PROJECTS} dự án. Đăng nhập để dùng kho mẫu không giới hạn!`
              );
              openAuthView('login');
              return;
            }
            exitSourcePreview();
            const rawTplName = tpl.name || (language === 'en' ? tpl.titleEn : tpl.titleVi);
            const tplName = generateUniqueProjectName(
              subProjects.map((p) => p.name),
              rawTplName,
              language
            );
            const scenes = tpl.scenes && tpl.scenes.length > 0 ? tpl.scenes : [];
            const slotsCount = scenes.length > 0 ? scenes.length : Math.max(1, Math.min(12, tpl.clipsCount || 4));
            const totalTplDur =
              scenes.length > 0
                ? Number(scenes.reduce((sum, s) => sum + s.durationSec, 0).toFixed(2))
                : Math.max(3, tpl.durationSec || 12);
            const perClipDur = Number((totalTplDur / slotsCount).toFixed(2));
            const baseTs = Date.now();
            const newProjId = `project_tpl_${baseTs}`;
            const titleText = language === 'en' ? tpl.titleEn : tpl.titleVi;
            const lowerThirdText = language === 'en' ? tpl.lowerThirdEn : tpl.lowerThirdVi;
            const starterTitle: TimelineClip = {
              id: `tpl-txt-${baseTs}`,
              name: `Tiêu đề: ${rawTplName}`,
              subtitleText: titleText,
              filePath: '',
              trackIndex: 2,
              startTime: 0,
              duration: scenes.length > 0 ? scenes[0].durationSec : Math.min(totalTplDur, Math.max(3.0, Number((totalTplDur * 0.4).toFixed(2)))),
              sourceIn: 0,
              speed: 1.0,
              volume: 0,
              flipH: false,
              cropRatio: 1.0,
              scale: 100,
              posY: -12,
              colorHex: '#00CAE0',
              textColor: '#FFFFFF',
              textBold: true,
              fontSize: resolveDefaultTextFontSizeByAspectRatio(tpl.aspectRatio),
              textStrokeWidth: 3,
              textStrokeColor: '#000000',
              animIn: 'zoom_in',
            };
            const lowerThirdClip: TimelineClip = {
              id: `tpl-lt-${baseTs}`,
              name: 'Lower-Third Ghi chú',
              subtitleText: lowerThirdText,
              filePath: '',
              trackIndex: 2,
              startTime: scenes.length > 0 ? scenes[0].durationSec : 3.5,
              duration: Math.max(2.5, Number((totalTplDur * 0.35).toFixed(2))),
              sourceIn: 0,
              speed: 1.0,
              volume: 0,
              flipH: false,
              cropRatio: 1.0,
              scale: 100,
              posY: 30,
              colorHex: '#0EA5E9',
              textColor: '#FFFFFF',
              textBgColor: 'rgba(15, 23, 42, 0.78)',
              fontSize: Math.max(20, resolveDefaultTextFontSizeByAspectRatio(tpl.aspectRatio) - 8),
              textStrokeWidth: 0,
            };
            let cursorSec = 0;
            const tplMarkers: TimelineMarker[] = [];
            const templateScenes: TimelineClip[] = Array.from({ length: slotsCount }).map((_, idx) => {
              const slot = scenes[idx];
              const segDur = slot ? slot.durationSec : perClipDur;
              const startT = Number(cursorSec.toFixed(2));
              cursorSec += segDur;
              const sceneTitle = slot ? (language === 'en' ? slot.titleEn : slot.titleVi) : `${tpl.badgeText} · ${idx + 1}`;
              const sceneHint = slot ? (language === 'en' ? slot.hintEn : slot.hintVi) : rawTplName;
              tplMarkers.push({
                id: `tpl-mk-${baseTs}-${idx}`,
                timeSec: startT,
                label: sceneTitle,
                color: '#00CAE0',
              });
              const cardUrl = renderTemplateStoryboardSlideDataUrl({
                sceneIndex: idx,
                totalScenes: slotsCount,
                aspectRatio: tpl.aspectRatio,
                paletteId: tpl.paletteId || 'mint_charcoal',
                layoutId: tpl.layoutId || 'creator_bold',
                sceneTitle,
                sceneHint,
                templateTag: tpl.badgeText,
              });
              return {
                id: `tpl-scene-${baseTs}-${idx}`,
                name: sceneTitle,
                filePath: cardUrl,
                mediaKind: 'image',
                mediaUrl: cardUrl,
                thumbnailUrl: cardUrl,
                trackIndex: 0,
                startTime: startT,
                duration: segDur,
                sourceIn: 0,
                speed: 1.0,
                volume: 0,
                flipH: false,
                cropRatio: 1.0,
                scale: 100,
                colorHex: '#00CAE0',
                visualEffect: idx === 0 && tpl.effect && tpl.effect !== 'none' ? tpl.effect : undefined,
                filterPreset: tpl.filter,
                transitionType: idx > 0 ? ((slot?.transition as any) || tpl.transition) : 'none',
                transitionDuration: 0.5,
              };
            });
            const sfxClips: TimelineClip[] = (tpl.sfxCues || []).map((cue, cIdx) => {
              const sfxItem = HYDRATED_SFX_LIBRARY.find((s) => s.id === cue.presetId) || HYDRATED_SFX_LIBRARY[0];
              const wavUrl =
                sfxItem?.mediaUrl ||
                (sfxItem ? webAudioEngine.generateSfxWavBlobUrl(sfxItem.id) : undefined);
              const cueDur = sfxItem?.durationSec || 1.2;
              return {
                id: `tpl-sfx-${baseTs}-${cIdx}`,
                name: `SFX_${cue.label}.wav`,
                filePath: `audio/SFX_${cue.label}.wav`,
                trackIndex: 1,
                startTime: Number(Math.max(0, Math.min(totalTplDur - 0.5, cue.offsetSec)).toFixed(2)),
                duration: cueDur,
                sourceDuration: cueDur,
                sourceIn: 0,
                speed: 1.0,
                volume: 90,
                flipH: false,
                cropRatio: 1.0,
                colorHex: '#0284C7',
                mediaUrl: wavUrl,
              };
            });
            const tplCoverUrl = renderEditorialCoverDataUrl({
              layoutId: tpl.layoutId || 'creator_bold',
              paletteId: tpl.paletteId || 'mint_charcoal',
              fontId: tpl.layoutId === 'film_minimal' ? 'serif' : 'vietnam',
              aspectRatio: tpl.aspectRatio,
              eyebrow: language === 'en' ? tpl.eyebrowEn : tpl.eyebrowVi,
              headline: titleText,
              subheadline: lowerThirdText,
              badgeText: tpl.badgeText,
              includeText: true,
            });
            const tplClips = [...templateScenes, ...sfxClips, starterTitle, lowerThirdClip];
            const newProj: StoredProject = {
              id: newProjId,
              name: tplName,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              aspectRatio: tpl.aspectRatio,
              durationSec: computeActiveTimelineDurationSec(tplClips),
              clips: tplClips,
              thumbnailUrl: tplCoverUrl || undefined,
              metadata: { markers: tplMarkers },
              version: 1,
            };
            setActiveProjectId(newProjId);
            setProjectName(tplName);
            setAspectRatio(tpl.aspectRatio);
            setClips(tplClips);
            setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
            ensureTracksForClips(tplClips);
            setMediaCards([]);
            setMarkers(tplMarkers);
            setCoverDataUrl(tplCoverUrl || null);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedClipId(starterTitle.id);
            setSelectedClipIds([starterTitle.id]);
            setSelectedResourceIds([]);
            setPlayheadSec(0);
            setSubProjects((prev) => [newProj, ...prev]);
            void trackProjectSave(saveProject(newProj).then(() => refreshStorageStats())).catch(() => {});
            resetAiDirectorSession();
            setActiveView('workstation');
            showToast(
              language === 'en'
                ? `Created template "${tplName}" (${slotsCount} editable scenes · ${totalTplDur}s · ${tpl.aspectRatio})!`
                : `Đã tạo mẫu "${tplName}" (${slotsCount} cảnh riêng biệt · ${totalTplDur}s · ${tpl.aspectRatio}) — nhấp phải lên cảnh Track 0 để thay video thật!`
            );
          }}
          onSetCurrentProjectCover={(newCoverUrl) => {
            setCoverDataUrl(newCoverUrl);
            if (activeProjectId) {
              const nowIso = new Date().toISOString();
              const existingProj = subProjects.find((p) => p.id === activeProjectId);
              setSubProjects((prev) =>
                prev.map((p) =>
                  p.id === activeProjectId
                    ? { ...p, thumbnailUrl: newCoverUrl, updatedAt: nowIso }
                    : p
                )
              );
              const coverSnap: StoredProject = {
                id: activeProjectId,
                name: projectName || existingProj?.name || 'Dự án 1',
                createdAt: existingProj?.createdAt || nowIso,
                updatedAt: nowIso,
                aspectRatio,
                durationSec: totalTimelineDuration,
                thumbnailUrl: newCoverUrl,
                clips,
                metadata: {
                  ...(existingProj?.metadata || {}),
                  markers,
                  mediaCards: serializeMediaCardsForMetadata(mediaCards),
                },
                version: 1,
              };
              void trackProjectSave(
                saveProject(coverSnap).then(() => refreshStorageStats())
              ).catch(() => {});
            }
            setActiveView('workstation');
            showToast(
              language === 'en'
                ? 'Applied custom cover thumbnail to the current project!'
                : 'Đã gắn ảnh bìa vừa thiết kế làm Ảnh bìa dự án hiện tại!'
            );
          }}
          onCaptureProjectFrame={() => {
            const track0Thumb =
              clips.find((c) => c.trackIndex === 0 && !c.disabled && (c.thumbnailUrl || c.thumbnailDataUrl || (c.mediaKind === 'image' && c.mediaUrl))) ||
              clips.find((c) => c.trackIndex === 0);
            const candidate =
              track0Thumb?.thumbnailUrl ||
              track0Thumb?.thumbnailDataUrl ||
              (track0Thumb?.mediaKind === 'image' ? track0Thumb.mediaUrl : undefined) ||
              coverDataUrl;
            if (!candidate) {
              showToast(
                language === 'en'
                  ? 'Open a video/image clip in your project first to pull its frame.'
                  : 'Hãy thêm video hoặc ảnh vào dự án hiện tại để lấy ảnh nền.'
              );
              return null;
            }
            showToast(
              language === 'en'
                ? 'Loaded frame thumbnail from the current project!'
                : 'Đã lấy hình nền từ dự án hiện tại vào trình thiết kế ảnh bìa!'
            );
            return candidate;
          }}
          onApplyPosterDesign={(poster) => {
            const activeLocalCount = subProjects.filter((p) => !p.isDeletedInTrash).length;
            if (!currentAuthUser && activeLocalCount >= GUEST_MAX_LOCAL_PROJECTS) {
              showToast(
                language === 'en'
                  ? `Guest mode allows up to ${GUEST_MAX_LOCAL_PROJECTS} local projects. Sign in free to continue!`
                  : `Chế độ khách chỉ cho phép tối đa ${GUEST_MAX_LOCAL_PROJECTS} dự án tạm!`
              );
              openAuthView('login');
              return;
            }
            exitSourcePreview();
            const nowTs = Date.now();
            const posterProjName = generateUniqueProjectName(
              subProjects.map((p) => p.name),
              poster.headline || 'Cover Design',
              language
            );
            const newProjId = `project_poster_${nowTs}`;
            const backdropUrl =
              poster.cleanBackdropDataUrl ||
              renderEditorialCoverDataUrl({
                layoutId: poster.layoutId || 'creator_bold',
                paletteId: poster.paletteId || 'sun_yellow',
                fontId: poster.fontId || 'vietnam',
                aspectRatio: poster.ratio,
                eyebrow: poster.eyebrow || '',
                headline: poster.headline || 'TDOCUT',
                subheadline: poster.subheadline || '',
                badgeText: poster.badgeText || '',
                includeText: false,
              });
            const fontSpec = COVER_FONTS.find((f) => f.id === poster.fontId) || COVER_FONTS[0];
            const backdropClip: TimelineClip = {
              id: `poster-bg-${nowTs}`,
              name: `Nền Bìa (${poster.ratio})`,
              filePath: backdropUrl,
              mediaKind: 'image',
              mediaUrl: backdropUrl,
              thumbnailUrl: backdropUrl,
              trackIndex: 0,
              startTime: 0,
              duration: 5.0,
              sourceIn: 0,
              speed: 1.0,
              volume: 0,
              flipH: false,
              cropRatio: 1.0,
              scale: 100,
              colorHex: '#00CAE0',
            };
            const posterClip: TimelineClip = {
              id: `poster-txt-${nowTs}`,
              name: `Tiêu đề: ${poster.headline}`,
              subtitleText: poster.headline,
              filePath: '',
              trackIndex: 2,
              startTime: 0,
              duration: 5.0,
              sourceIn: 0,
              speed: 1.0,
              volume: 0,
              flipH: false,
              cropRatio: 1.0,
              scale: 100,
              colorHex: '#EC4899',
              fontFamily: fontSpec.cssFamily,
              textColor: '#FFFFFF',
              textBold: true,
              fontSize: resolveDefaultTextFontSizeByAspectRatio(poster.ratio) + 4,
              textStrokeWidth: 3,
              textStrokeColor: '#000000',
              textShadow: true,
              animIn: 'zoom_in',
            };
            const eyebrowClip: TimelineClip | null = poster.eyebrow?.trim()
              ? {
                  id: `poster-eye-${nowTs}`,
                  name: `Nhãn: ${poster.eyebrow}`,
                  subtitleText: poster.eyebrow.trim().toUpperCase(),
                  filePath: '',
                  trackIndex: 2,
                  startTime: 0.2,
                  duration: 4.8,
                  sourceIn: 0,
                  speed: 1.0,
                  volume: 0,
                  flipH: false,
                  cropRatio: 1.0,
                  scale: 100,
                  posY: -26,
                  colorHex: '#00CAE0',
                  fontFamily: fontSpec.cssFamily,
                  textColor: '#FACC15',
                  textBold: true,
                  fontSize: Math.max(20, resolveDefaultTextFontSizeByAspectRatio(poster.ratio) - 8),
                  textStrokeWidth: 2,
                  textStrokeColor: '#000000',
                }
              : null;
            const posterClips = eyebrowClip ? [backdropClip, posterClip, eyebrowClip] : [backdropClip, posterClip];
            const newProj: StoredProject = {
              id: newProjId,
              name: posterProjName,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              aspectRatio: poster.ratio,
              durationSec: 5.0,
              clips: posterClips,
              thumbnailUrl: poster.coverDataUrl || backdropUrl,
              version: 1,
            };
            setActiveProjectId(newProjId);
            setProjectName(posterProjName);
            setAspectRatio(poster.ratio);
            setClips(posterClips);
            setTimelineTracks(DEFAULT_TIMELINE_TRACKS);
            setMediaCards([]);
            setMarkers([]);
            setCoverDataUrl(poster.coverDataUrl || backdropUrl || null);
            setHistoryPast([]);
            setHistoryFuture([]);
            setSelectedClipId(posterClip.id);
            setSelectedClipIds([posterClip.id]);
            setSelectedResourceIds([]);
            setPlayheadSec(0);
            setInspectorMode('clip');
            setSubProjects((prev) => [newProj, ...prev]);
            void trackProjectSave(saveProject(newProj).then(() => refreshStorageStats())).catch(() => {});
            resetAiDirectorSession();
            setActiveView('workstation');
            showToast(`Đã tạo dự án "${posterProjName}" (${poster.ratio}) với nền tách lớp và chữ chỉnh sửa được!`);
          }}
          onBackupProjectsJson={() => {
            const backupPayload = {
              exportedAt: new Date().toISOString(),
              app: 'TDOCUT',
              version: 1,
              projects: subProjects,
            };
            const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
              type: 'application/json;charset=utf-8',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `TDO_CUT_Workspace_Backup_${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            showToast(`Đã xuất sao lưu ${subProjects.length} dự án thành tệp JSON!`);
          }}
          onImportProjectFile={() => tdoCutProjectInputRef.current?.click()}
          storageStats={storageStats}
          onSyncProjectToCloud={async (proj) => {
            const durationSec = computeActiveTimelineDurationSec(proj.clips);
            const now = new Date().toISOString();
            const payload: StoredProject = {
              id: proj.id,
              name: proj.name,
              createdAt: proj.createdAt || now,
              updatedAt: now,
              aspectRatio: proj.aspectRatio || '16:9',
              durationSec,
              clips: proj.clips,
              metadata: proj.metadata,
              isDeletedInTrash: Boolean(proj.isDeletedInTrash),
              version: 1,
            };
            await saveProject(payload, { manualSync: true }).catch(() => {});
            await refreshStorageStats();
            const pgStatus = await getPostgresDbStatus().catch(() => null);
            if (!pgStatus?.connected) {
              return {
                ok: false,
                message:
                  language === 'en'
                    ? 'Cloud DB offline (saved locally on your device).'
                    : 'Chưa kết nối Cloud DB (đã lưu an toàn trên máy).',
              };
            }
            const syncRes = await syncLocalProjectsToPostgres({ manual: true }).catch(() => ({
              uploaded: 0,
              skipped: 0,
              failed: 1,
            }));
            if (syncRes.failed > 0 && syncRes.uploaded === 0) {
              return {
                ok: false,
                message:
                  language === 'en'
                    ? `Cloud sync failed for ${syncRes.failed} project(s).`
                    : `Đồng bộ lên PostgreSQL bị lỗi (${syncRes.failed} dự án).`,
              };
            }
            return {
              ok: true,
              message:
                language === 'en'
                  ? `Synced "${proj.name}" to Cloud Space (${syncRes.uploaded} uploaded).`
                  : `Đã đồng bộ "${proj.name}" lên Cloud Space (${syncRes.uploaded} tải lên).`,
            };
          }}
          onPullProjectsFromCloud={async () => {
            const pulled = await getAllProjects({ forceCloudSync: true }).catch(() => []);
            if (pulled.length > 0) {
              setSubProjects(
                pulled.map((p) => ({
                  id: p.id,
                  name: p.name,
                  createdAt: p.createdAt,
                  updatedAt: p.updatedAt,
                  aspectRatio: p.aspectRatio,
                  durationSec: p.durationSec,
                  clips: p.clips,
                  metadata: p.metadata,
                  isDeletedInTrash: p.isDeletedInTrash,
                }))
              );
            }
            return pulled.length;
          }}
          onAutoCloudBackupChange={(enabled) => {
            setAutoCloudBackup(enabled);
            void saveStudioSetting('auto_cloud_backup', enabled);
            if (enabled && !isDesktopApp && !isDesktopManualCloudOnlyMode()) {
              void syncLocalProjectsToPostgres()
                .then(() => refreshStorageStats())
                .catch(() => {});
            }
          }}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          onBackToEditor={() => {
            resetAiDirectorSession();
            setActiveView('workstation');
          }}
          language={language}
          onChangeLanguage={setLanguage}
          themeMode={themeMode}
          onToggleTheme={() => setThemeMode((t) => (t === 'dark' ? 'light' : 'dark'))}
        />
      ) : activeView === 'pyqt_source' ? (
        <main className={`flex-1 flex flex-col min-h-0 overflow-y-auto p-4 ${
          themeMode === 'light' ? 'bg-[#F1F5F9]' : 'bg-[#111114]'
        }`}>
          <div className="max-w-6xl w-full mx-auto flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className={`text-sm font-bold flex items-center gap-2 ${
                  themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                }`}>
                  <Code2 className="w-4 h-4 text-[#00CAE0]" />
                  <span>Kiến trúc Mã nguồn C++ / C# / Python Desktop &amp; FFmpeg Filter Complex</span>
                </h2>
                <p className={`text-xs ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
                  Đồng bộ trực tiếp cấu hình Timeline hiện tại sang JSON dự án TDOCUT và lệnh CLI FFmpeg chuyên dụng.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveView('workstation')}
                className={`px-3 py-1.5 text-xs font-semibold border border-[#00CAE0]/40 rounded cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-white hover:bg-[#F8FAFC] text-[#0F766E]'
                    : 'bg-[#222228] hover:bg-[#2C2C36] text-[#00CAE0]'
                }`}
              >
                ← Quay lại Bàn dựng Timeline
              </button>
            </div>
            <Suspense fallback={null}>
              <PythonCodeExplorer
                capcutDraftJson={capcutDraftJson}
                ffmpegCommandPreview={ffmpegCommandPreview}
              />
            </Suspense>
          </div>
        </main>
      ) : isMobile ? (
        <>
          <Suspense fallback={null}>
            <MobileWorkstation
          clips={effectiveTimelineClips}
          timelineTracks={timelineTracks}
          playheadSec={playheadSec}
          totalTimelineDuration={totalTimelineDuration}
          isPlaying={isPlaying}
          aspectRatio={aspectRatio}
          previewQuality={previewQuality}
          selectedClipId={selectedClipId}
          selectedClipIds={selectedClipIds}
          currentClip={currentClip}
          historyPastLength={historyPast.length}
          historyFutureLength={historyFuture.length}
          trackHidden={trackHidden}
          trackMuted={trackMuted}
          coverDataUrl={coverDataUrl || undefined}
          themeMode={themeMode}
          language={language}
          onChangeLanguage={setLanguage}
          projectName={projectName}
          onPlayheadChange={(sec) => {
            setActiveZoneFocus('timeline');
            setPlayheadSec(sec);
          }}
          onTogglePlay={handleTogglePlay}
          onStepFrame={(delta) =>
            setPlayheadSec((s) => Math.max(0, s + delta / 30))
          }
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSplitClip={() => handleSplitAtTime(playheadSec, false)}
          onDeleteSelected={() => handleDeleteMediaCardsAndClips()}
          onSelectClip={(id) => {
            setActiveZoneFocus('timeline');
            setSelectedClipId(id);
            setSelectedClipIds(id ? [id] : []);
            if (id) setInspectorMode('clip');
          }}
          onUpdateClipProp={(key, value, targetClipId) => {
            const targetId = targetClipId || selectedClipId || (currentClip && currentClip.id) || (clips[0] && clips[0].id);
            if (!targetId) return;
            const commitKey = `clip:${targetId}:${String(key)}`;
            commitClips((prev) => {
              const updated = prev.map((c) => {
                if (c.id !== targetId) return c;
                if (key === 'loudnessNormalize' || key === 'normalizeLoudness') {
                  const nextNorm = Boolean(value);
                  return { ...c, loudnessNormalize: nextNorm, normalizeLoudness: nextNorm };
                }
                return { ...c, [key]: value };
              });
              const target = updated.find((c) => c.id === targetId);
              if (target && target.trackIndex === 0 && key === 'duration') {
                return packTrackClipsContiguously(updated, 0);
              }
              return updated;
            },
            commitKey
            );
          }}
          onBatchUpdateClipProps={(updates, targetClipId, commitKey) => {
            const targetId = targetClipId || selectedClipId || (currentClip && currentClip.id) || (clips[0] && clips[0].id);
            if (!targetId) return;
            commitClips((prev) => {
              const updated = prev.map((c) => (c.id === targetId ? { ...c, ...updates } : c));
              const target = updated.find((c) => c.id === targetId);
              if (target && target.trackIndex === 0 && 'duration' in updates) {
                return packTrackClipsContiguously(updated, 0);
              }
              return updated;
            }, commitKey || `clip:${targetId}:batch`);
          }}
          onCommitBatchClips={commitClips}
          onOpenAiDirector={() => setIsAiDirectorOpen(true)}
          onFlipHorizontal={() => {
            if (currentClip) {
              updateSelectedClipProp('flipH', !currentClip.flipH);
              showToast(language === 'en' ? 'Flipped video horizontally!' : 'Đã lật ngang khung hình!');
            }
          }}
          onReorderClips={(newClips) => commitClips(newClips)}
          markers={markers}
          onAddMarker={() => {
            const newMarker: TimelineMarker = {
              id: `m-${Date.now()}`,
              timeSec: Number(playheadSec.toFixed(2)),
              label: `Mốc ${markers.length + 1}`,
              color: '#F59E0B',
            };
            setMarkers((prev) => [...prev, newMarker]);
          }}
          onDuplicateClip={(clipId) => handleDuplicateSelectedClips(clipId, false)}
          onSetAspectRatio={setAspectRatio}
          onSetPreviewQuality={setPreviewQuality}
          onToggleTheme={() => {
            const nextTheme: StudioThemeMode = themeMode === 'dark' ? 'light' : 'dark';
            setThemeMode(nextTheme);
          }}
          onExitToHome={() => {
            exitSourcePreview();
            const targetId = activeProjectId || (clips.length > 0 ? `proj-${Date.now()}` : '');
            if (targetId) {
              if (!activeProjectId) setActiveProjectId(targetId);
              const otherProjectNames = subProjects
                .filter((p) => p.id !== targetId && !p.isDeletedInTrash)
                .map((p) => p.name);
              const trimmedName = projectName.trim();
              const resolvedName =
                trimmedName &&
                !otherProjectNames.some((n) => n.trim().toLowerCase() === trimmedName.toLowerCase())
                  ? trimmedName
                  : generateUniqueProjectName(otherProjectNames, trimmedName || undefined, language);
              const dur = totalTimelineDuration;
              const existingSavedProj = subProjects.find((p) => p.id === targetId);
              const snapProj: StoredProject = {
                id: targetId,
                name: resolvedName,
                createdAt: existingSavedProj?.createdAt || new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                aspectRatio,
                durationSec: dur,
                thumbnailUrl: existingSavedProj?.thumbnailUrl || coverDataUrl || undefined,
                clips,
                metadata: {
                  ...(existingSavedProj?.metadata || {}),
                  markers,
                  mediaCards: serializeMediaCardsForMetadata(mediaCards),
                },
                version: 1,
              };
              void trackProjectSave(
                saveProject(snapProj).then(async () => {
                  await refreshStorageStats();
                  if (!isDesktopApp && !isDesktopManualCloudOnlyMode() && autoCloudBackupRef.current && getProjectDbAuthUserId()) {
                    await syncLocalProjectsToPostgres().catch(() => null);
                  }
                })
              ).catch(() => {});
              setSubProjects((prev) =>
                prev.some((p) => p.id === targetId)
                  ? prev.map((p) =>
                      p.id === targetId
                        ? { ...p, name: resolvedName, aspectRatio, clips, durationSec: dur }
                        : p
                    )
                  : [snapProj, ...prev]
              );
            }
            resetAiDirectorSession();
            setActiveView('home');
          }}
          onOpenExport={(res) => {
            if (res) {
              setMobileExportRes(res === '2k' ? '2K' : res === '4k' ? '4K' : res);
            }
            setIsExportModalOpen(true);
          }}
          isAuthenticated={Boolean(currentAuthUser)}
          onRequireAuth={() => openAuthView('login')}
          onToggleClipOverlay={(clipId) => {
            commitClips((prev) =>
              prev.map((c) =>
                c.id === clipId
                  ? { ...c, trackIndex: c.trackIndex === 0 ? 3 : 0 }
                  : c
              )
            );
            showToast(
              language === 'en'
                ? 'Moved clip between Main Track and Overlay!'
                : 'Đã chuyển clip giữa Rãnh chính và Lớp phủ!'
            );
          }}
          onAddMedia={(targetType) => {
            if (targetType === 'video') videoInputRef.current?.click();
            else if (targetType === 'image') imageInputRef.current?.click();
            else if (targetType === 'audio') audioInputRef.current?.click();
            else mediaInputRef.current?.click();
          }}
          onAddOverlayMedia={handleAddOverlayClip}
          onTrimStartToPlayhead={() => handleTrimClipEdgeToPlayhead('left')}
          onTrimEndToPlayhead={() => handleTrimClipEdgeToPlayhead('right')}
          onDropResource={handleDropResourceOnTimeline}
          onApplyTransitionToAll={(type, dur) => {
            commitClips((prev) =>
              prev.map((c) =>
                c.trackIndex === 0
                  ? { ...c, transitionType: type, transitionDuration: dur }
                  : c
              )
            );
            showToast(
              language === 'en'
                ? `Applied "${type}" transition to all clips!`
                : `Đã áp dụng chuyển tiếp "${type}" cho TẤT CẢ điểm cắt!`
            );
          }}
          onOpenCropModal={() => {
            const targetId = selectedClipId || currentClip?.id || activeVideoClip?.id;
            if (targetId) {
              setSelectedClipId(targetId);
              setSelectedClipIds([targetId]);
              setIsPreviewCropMode((prev) => !prev);
            }
          }}
          onToggleTrackMute={(trackIdx) => {
            setTrackMuted((prev) => ({
              ...prev,
              [trackIdx]: !prev[trackIdx],
            }));
          }}
          onCaptureCover={handleCaptureCover}
          onGenerateAutoCaptions={() => handleGenerateAutoCaptions('all')}
          onStopAutoCaptions={handleStopAutoCaptions}
          isGeneratingCaptions={isGeneratingCaptions}
          captionProgressPct={captionProgressPct}
          captionProgressText={captionProgressText}
          captionErrorText={captionErrorText}
          isGeneratingTts={isGeneratingTts}
          ttsProgress={ttsProgress}
          captionLanguage={captionLanguage}
          onChangeCaptionLanguage={setCaptionLanguage}
          bilingualSubtitles={bilingualSubtitles}
          onToggleBilingualSubtitles={setBilingualSubtitles}
          bilingualTargetLang={bilingualTargetLang}
          onChangeBilingualTargetLang={setBilingualTargetLang}
          languageOptions={WHISPER_243_LANGUAGES}
          ttsSourceTrack={ttsSourceTrack}
          onChangeTtsSourceTrack={setTtsSourceTrack}
          ttsLang={ttsLang}
          onChangeTtsLang={setTtsLang}
          ttsGender={ttsGender}
          onChangeTtsGender={(g) => {
            setTtsGender(g);
            const firstMatch = TTS_VOICE_PRESETS.find((p) => g === 'all' || p.gender === g);
            if (firstMatch) setTtsPresetId(firstMatch.id);
          }}
          ttsPresetId={ttsPresetId}
          onChangeTtsPresetId={setTtsPresetId}
          ttsSyncMode={ttsSyncMode}
          onChangeTtsSyncMode={setTtsSyncMode}
          ttsPresets={TTS_VOICE_PRESETS}
          onRunBatchTts={handleRunBatchTts}
          onStopTts={handleStopBatchTts}
          onSpeakSubtitleTts={handleSpeakSubtitleTts}
          loadingNoteClipId={loadingNoteClipId}
          speakingNoteClipId={speakingNoteClipId}
          captionEngineMode={captionEngineMode}
          onChangeCaptionEngineMode={setCaptionEngineMode}
          removeFillerWords={removeFillerWords}
          onToggleRemoveFillerWords={setRemoveFillerWords}
          onImportSrtFile={() => srtInputRef.current?.click()}
          externalToast={mobileExternalToast}
          requestedDrawer={requestedMobileDrawer}
          onClearRequestedDrawer={() => setRequestedMobileDrawer(null)}
          missingMediaClips={missingMediaClips}
          onRelinkMediaFiles={(files) => {
            pendingRelinkTargetRef.current = null;
            void handleRelinkProjectMediaFiles(files);
          }}
          onRemoveMissingMedia={handleRemoveMissingProjectMedia}
          onDismissMissingMedia={() => setMissingMediaClips([])}
          renderPlayer={(helpers) => (
            <VideoPreviewCanvas
              canvasRefExternal={previewCanvasRef}
              isMobile={true}
              hideTopBar={true}
              hideBottomControls={true}
              themeMode={themeMode}
              isCropMode={isPreviewCropMode}
              onToggleCropMode={(next) =>
                setIsPreviewCropMode((prev) => (typeof next === 'boolean' ? next : !prev))
              }
              onUpdateClipCrop={(clipId, crop) => {
                commitClips(
                  (prev) =>
                    prev.map((c) =>
                      c.id === clipId
                        ? {
                            ...c,
                            cropLeft: crop.cropLeft,
                            cropTop: crop.cropTop,
                            cropRight: crop.cropRight,
                            cropBottom: crop.cropBottom,
                            ...(crop.cropAspectPreset ? { cropAspectPreset: crop.cropAspectPreset } : {}),
                          }
                        : c
                    ),
                  `canvas-crop:${clipId}`
                );
              }}
              playheadSec={playheadSec}
              totalDurationSec={totalTimelineDuration}
              fps={30}
              isPlaying={isPlaying}
              playbackRate={monitorSpeed}
              onPlaybackRateChange={setMonitorSpeed}
              aspectRatio={aspectRatio}
              previewQuality={previewQuality}
              proxyEnabled={proxyEnabled}
              selectedClipId={selectedClipId}
              selectedClip={currentClip}
              activeVideoClip={activeVideoClip}
              prevVideoClip={prevVideoClip}
              nextVideoClip={nextVideoClip}
              activeOverlayClip={activeOverlayClip}
              activeSubtitleClip={activeSubtitleClip}
              activeAudioClip={activeAudioClip}
              activeClipsAtPlayhead={activeClipsAtPlayhead}
              allClips={effectiveTimelineClips}
              videoTrackHidden={trackHidden[0]}
              videoTrackMuted={effectiveTrackMuted[0]}
              overlayTrackHidden={trackHidden[3]}
              textTrackHidden={trackHidden[2]}
              audioTrackMuted={effectiveTrackMuted[1]}
              trackMutedMap={effectiveTrackMuted}
              trackHiddenMap={trackHidden}
              soloTrackIdx={soloTrackIdx}
              globalAdjustments={globalAdjustments}
              blurredPadding916={blurredPadding916}
              previewMode={previewMode}
              sourcePreviewMedia={sourcePreviewMedia}
              onExitSourcePreview={exitSourcePreview}
              onCanvasDragStart={() => pushUndoSnapshot(undefined, 'mobile-canvas-transform')}
              onTogglePlay={() => {
                if (previewMode === 'SOURCE') exitSourcePreview();
                handleTogglePlay();
              }}
              onMediaLoadError={(clipId, clipName) => {
                setMissingMediaClips((prev) =>
                  prev.some((m) => m.clipId === clipId)
                    ? prev
                    : [...prev, { clipId, name: clipName }]
                );
              }}
              onAspectRatioChange={setAspectRatio}
              onOpenTextEditor={helpers?.openTextEditor}
              onDetectedClipDimensions={(clipId, width, height, detectedRatio) => {
                setClips((prev) =>
                  prev.map((c) =>
                    c.id === clipId && (!c.mediaWidth || !c.mediaHeight || !c.nativeAspectRatio)
                      ? {
                          ...c,
                          mediaWidth: c.mediaWidth || width,
                          mediaHeight: c.mediaHeight || height,
                          nativeAspectRatio: c.nativeAspectRatio || detectedRatio,
                        }
                      : c
                  )
                );
              }}
              onStepFrame={(delta) =>
                setPlayheadSec((s) => Math.max(0, s + delta / 30))
              }
              onSelectClipFromCanvas={(clipId) => {
                const normId = clipId || null;
                setSelectedClipId(normId);
                setSelectedClipIds(normId ? [normId] : []);
                if (normId) setInspectorMode('clip');
              }}
              onDirectTransformChange={(posX, posY, scale, rotation, flipH, flipV) => {
                const targetId = selectedClipId || activeVideoClip?.id;
                if (!targetId) return;
                commitClips((prev) =>
                  prev.map((c) =>
                    c.id === targetId
                      ? {
                          ...c,
                          posX,
                          posY,
                          ...(scale !== undefined ? { scale } : {}),
                          ...(rotation !== undefined ? { rotation } : {}),
                          ...(flipH !== undefined ? { flipH } : {}),
                          ...(flipV !== undefined ? { flipV } : {}),
                        }
                      : c
                  )
                );
              }}
              onUpdateSpecificClipTransform={(clipId, posX, posY, scale, rotation) => {
                commitClips((prev) =>
                  prev.map((c) =>
                    c.id === clipId
                      ? {
                          ...c,
                          posX,
                          posY,
                          ...(scale !== undefined
                            ? {
                                scale,
                                scaleX: scale,
                                scaleY: scale,
                                cropRatio: Number((scale / 100).toFixed(2)),
                              }
                            : {}),
                          ...(rotation !== undefined ? { rotation } : {}),
                        }
                      : c
                  )
                );
              }}
              onUpdateClipText={(clipId, newText, newSubText) => {
                commitClips(
                  (prev) =>
                    prev.map((c) => {
                      if (c.id !== clipId) return c;
                      if (c.stickerEmoji) {
                        return {
                          ...c,
                          stickerText: newText,
                          ...(newSubText !== undefined ? { stickerSubText: newSubText } : {}),
                          name: newText ? `${c.stickerEmoji} ${newText}` : c.name,
                        };
                      }
                      return { ...c, subtitleText: newText, name: newText || 'Phụ đề' };
                    }),
                  `inline-text:${clipId}`
                );
              }}
            />
          )}
        />
          </Suspense>
        {renderAiDirectorPanel()}
        </>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
        <main
          ref={workspaceMainRef}
          style={
            {
              '--tdocut-top-pct': String(workspaceTopPct),
              '--tdocut-bottom-pct': String(Number((100 - workspaceTopPct).toFixed(1))),
            } as React.CSSProperties
          }
          className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
        >
          {/* UPPER HALF: 3 ZONES (Resource Pool | 60 FPS Preview Player | Context Inspector) */}
          <div
            ref={workspaceZoneRowRef}
            style={
              {
                '--tdocut-left-pct': String(workspaceCols.leftPct),
                '--tdocut-right-pct': String(workspaceCols.rightPct),
              } as React.CSSProperties
            }
            className="flex flex-col tdocut-split-top tdocut-zone-row gap-1 p-1 md:p-1.5 min-h-0 overflow-hidden shrink-0 md:shrink"
          >
            {/* ZONE 1: TOP-LEFT RESOURCE PANEL (Resizable — 9 Tabs) */}
            <section
              aria-label="Kho Tài Nguyên và Công cụ AI"
              data-zone-focus={activeZoneFocus === 'resource_pool' ? 'active' : 'inactive'}
              onMouseDownCapture={() => setActiveZoneFocus('resource_pool')}
              className={`hidden md:flex md:shrink-0 md:min-w-0 tdocut-zone-left flex-col rounded overflow-hidden min-h-0 transition-colors border ${
                themeMode === 'light'
                  ? 'bg-[#FFFFFF] border-[#E2E8F0]'
                  : 'bg-[#18181C] border-[#2B2B30]'
              }`}
            >
              {/* Top 9 Category Icon Tabs with Left/Right Scroll Steppers (Bilingual VI / EN) */}
              <div className={`relative flex items-center border-b shrink-0 ${
                themeMode === 'light'
                  ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                  : 'bg-[#141418] border-[#2B2B30]'
              }`}>
                <button
                  type="button"
                  aria-label={language === 'en' ? 'Scroll tabs left' : 'Cuộn danh mục sang trái'}
                  onClick={() => topTabsScrollRef.current?.scrollBy({ left: -140, behavior: 'smooth' })}
                  className={`px-1 py-2 shrink-0 cursor-pointer border-r ${
                    themeMode === 'light'
                      ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0] border-[#E2E8F0]'
                      : 'text-[#8E929E] hover:text-white hover:bg-[#22222B] border-[#26262E]'
                  }`}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <div
                  ref={topTabsScrollRef}
                  className="flex-1 flex items-center justify-between gap-0.5 px-1 py-1 overflow-x-auto no-scrollbar"
                >
                {(
                  [
                    {
                      id: 'media',
                      label: language === 'en' ? 'Media' : 'Tệp phương tiện',
                      icon: Film,
                    },
                    {
                      id: 'audio',
                      label: language === 'en' ? 'Audio' : 'Âm thanh',
                      icon: Music,
                    },
                    {
                      id: 'text',
                      label: language === 'en' ? 'Text' : 'Văn bản',
                      icon: Type,
                    },
                    {
                      id: 'stickers',
                      label: language === 'en' ? 'Stickers' : 'Nhãn dán',
                      icon: Smile,
                    },
                    {
                      id: 'effects',
                      label: language === 'en' ? 'Effects' : 'Hiệu ứng',
                      icon: Sparkles,
                    },
                    {
                      id: 'vfx3d',
                      label: language === 'en' ? '3D VFX' : 'VFX 3D',
                      icon: Box,
                    },
                    {
                      id: 'transitions',
                      label: language === 'en' ? 'Transitions' : 'Chuyển tiếp',
                      icon: ArrowRightLeft,
                    },
                    {
                      id: 'captions',
                      label: language === 'en' ? 'Captions' : 'Phụ đề',
                      icon: Subtitles,
                    },
                    {
                      id: 'filters',
                      label: language === 'en' ? 'Filters' : 'Bộ lọc',
                      icon: Filter,
                    },
                    {
                      id: 'adjust',
                      label: language === 'en' ? 'Adjust' : 'Điều chỉnh',
                      icon: Sliders,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = topLeftCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTopLeftCategory(tab.id)}
                      className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-md text-[10px] font-medium transition-colors duration-75 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? themeMode === 'light'
                            ? 'text-[#00A89A] font-semibold bg-[#E6FFFA] shadow-xs border border-[#99F6E4]'
                            : 'text-[#00CAE0] font-semibold bg-[#1C1D24] shadow-xs border border-[#2A2C38]'
                          : themeMode === 'light'
                          ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                          : 'text-[#9CA3AF] hover:text-white hover:bg-[#1A1B22]'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#00CAE0]' : 'text-[#8E929E]'}`} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
                </div>
                <button
                  type="button"
                  aria-label={language === 'en' ? 'Scroll tabs right' : 'Cuộn danh mục sang phải'}
                  onClick={() => topTabsScrollRef.current?.scrollBy({ left: 140, behavior: 'smooth' })}
                  className={`px-1 py-2 shrink-0 cursor-pointer border-l ${
                    themeMode === 'light'
                      ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0] border-[#E2E8F0]'
                      : 'text-[#8E929E] hover:text-white hover:bg-[#22222B] border-[#26262E]'
                  }`}
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Inner Split: Dynamic Context-Aware Far-Left Tree Sidebar + Content Area */}
              <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* Far-Left Tree Sidebar (Dynamically changes for each of the 9 tabs — never frozen!) */}
                <div className={`w-29 border-r p-1.5 flex flex-col space-y-2 text-[11px] shrink-0 overflow-y-auto no-scrollbar ${
                  themeMode === 'light'
                    ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A]'
                    : 'bg-[#141418] border-[#2B2B30] text-[#D4D4D8]'
                }`}>
                  {topLeftCategory === 'media' ? (
                    <>
                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={() => setSidebarFolder('all')}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded font-semibold text-[11px] cursor-pointer ${
                            themeMode === 'light'
                              ? 'bg-[#E2E8F0] text-[#0F172A]'
                              : 'bg-[#23252C] text-[#00CAE0]'
                          }`}
                        >
                          <span>Nhập</span>
                          <span className="text-[9px]">⌃</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSidebarFolder('all')}
                          className={`w-full text-left px-2 py-1.5 rounded whitespace-nowrap transition-colors cursor-pointer ${
                            sidebarFolder === 'all'
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                              : 'text-[#D4D4D8] hover:text-white'
                          }`}
                        >
                          Tệp phương tiện
                        </button>

                        <button
                          type="button"
                          onClick={() => setSidebarFolder('timeline')}
                          className={`w-full text-left px-2 py-1.5 rounded whitespace-nowrap transition-colors cursor-pointer ${
                            sidebarFolder === 'timeline'
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                              : 'text-[#D4D4D8] hover:text-white'
                          }`}
                        >
                          Dòng thời gian
                        </button>

                        <button
                          type="button"
                          onClick={() => setSidebarFolder('subproject')}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded whitespace-nowrap transition-colors cursor-pointer ${
                            sidebarFolder === 'subproject'
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                              : 'text-[#D4D4D8] hover:text-white'
                          }`}
                        >
                          <span>Dự án con</span>
                          <span className={`text-[9px] font-mono px-1 rounded ${
                            themeMode === 'light' ? 'bg-[#E2E8F0] text-[#0F766E]' : 'bg-[#272730] text-[#00CAE0]'
                          }`}>
                            {subProjects.filter((s) => !s.isDeletedInTrash).length}
                          </span>
                        </button>
                      </div>

                      <div className={`space-y-1.5 pt-2 border-t ${
                        themeMode === 'light' ? 'border-[#E2E8F0]' : 'border-[#23232B]'
                      }`}>
                        <button
                          type="button"
                          onClick={() => setSidebarFolder('brand')}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-[10.5px] cursor-pointer ${
                            sidebarFolder === 'brand'
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]'
                              : 'bg-[#2A2B32] hover:bg-[#34353E] text-[#E4E4E7]'
                          }`}
                        >
                          <span className="truncate">Tài sản thương hiệu</span>
                          <span className="text-[9px] text-[#9CA3AF]">▾</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsMatrixModalOpen(true)}
                          className={`relative w-full flex items-center justify-between px-2 py-1.5 rounded text-[10.5px] cursor-pointer ${
                            themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]'
                              : 'bg-[#2A2B32] hover:bg-[#34353E] text-[#E4E4E7]'
                          }`}
                        >
                          <span>Tạo</span>
                          <span className="text-[9px] text-[#9CA3AF]">▾</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSidebarFolder('cloud')}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-[10.5px] cursor-pointer ${
                            sidebarFolder === 'cloud'
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]'
                              : 'bg-[#2A2B32] hover:bg-[#34353E] text-[#E4E4E7]'
                          }`}
                        >
                          <span>Không gian</span>
                          <span className="text-[9px] text-[#9CA3AF]">▾</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSidebarFolder('library')}
                          className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-[10.5px] cursor-pointer ${
                            sidebarFolder === 'library'
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]'
                              : 'bg-[#2A2B32] hover:bg-[#34353E] text-[#E4E4E7]'
                          }`}
                        >
                          <span>Thư viện</span>
                          <span className="text-[9px] text-[#9CA3AF]">▾</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1">
                      <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#00CAE0]">
                        {topLeftCategory === 'audio'
                          ? 'Danh mục Âm thanh'
                          : topLeftCategory === 'text'
                          ? 'Danh mục Văn bản'
                          : topLeftCategory === 'stickers'
                          ? 'Kho Nhãn dán'
                          : topLeftCategory === 'effects'
                          ? 'Kho Hiệu ứng'
                          : topLeftCategory === 'vfx3d'
                          ? 'Kỹ xảo 3D (Three.js)'
                          : topLeftCategory === 'transitions'
                          ? 'Chuyển tiếp'
                          : topLeftCategory === 'captions'
                          ? 'Phụ đề (Subtitles)'
                          : topLeftCategory === 'filters'
                          ? 'Bộ lọc màu'
                          : 'Điều chỉnh'}
                      </div>
                      {(topLeftCategory === 'audio'
                        ? [
                            { id: 'all', label: 'Âm thanh thật (MP3)' },
                            { id: 'sfx', label: 'Hiệu ứng tiếng động' },
                            { id: 'tiktok', label: 'Sound Hook & TikTok' },
                            { id: 'meme', label: 'Meme & Tiếng cười' },
                            { id: 'youtube', label: 'YouTube / IG / FB' },
                            { id: 'bgm', label: 'Nhạc nền BGM (MP3)' },
                            { id: 'synth', label: 'Âm thanh tự tạo (Synth)' },
                            { id: 'extract', label: 'Đã trích xuất' },
                          ]
                        : topLeftCategory === 'text'
                        ? [
                            { id: 'all', label: 'Thêm văn bản' },
                            { id: 'templates', label: 'Mẫu chữ Viral' },
                            { id: 'bubbles', label: 'Bong bóng chữ' },
                            { id: 'effects', label: 'Chữ nghệ thuật 3D' },
                            { id: 'srt', label: 'Nhập phụ đề .SRT' },
                          ]
                        : topLeftCategory === 'stickers'
                        ? [
                            { id: 'all', label: 'Tất cả Nhãn dán' },
                            { id: 'faces', label: 'Mặt biểu cảm (Icons)' },
                            { id: 'flags', label: 'Cờ các nước (World Flags)' },
                            { id: 'emoji', label: 'Biểu tượng cảm xúc' },
                            { id: 'cta', label: 'Nút Subscribe/Like' },
                            { id: 'neon', label: 'Khung & Mũi tên' },
                          ]
                        : topLeftCategory === 'effects'
                        ? [
                            { id: 'all', label: `Tất cả (${VISUAL_EFFECT_CATALOG_ITEMS.length})` },
                            { id: 'gpu', label: 'GPU: Biến dạng & Nghệ thuật' },
                            { id: 'camera', label: 'Máy quay & Zoom' },
                            { id: 'blur', label: 'Làm mờ & Ống kính' },
                            { id: 'glitch', label: 'Glitch & Kĩ xảo số' },
                            { id: 'retro', label: 'Cổ điển & Phim nhựa' },
                            { id: 'glow', label: 'Ánh sáng & Thời tiết' },
                          ]
                        : topLeftCategory === 'vfx3d'
                        ? VFX3D_CATEGORY_TABS.map((t) => ({
                            id: t.id,
                            label: language === 'en' ? t.labelEn : t.labelVi,
                          }))
                        : topLeftCategory === 'transitions'
                        ? [
                            { id: 'all', label: `Tất cả (${TRANSITION_CATALOG_ITEMS.length})` },
                            { id: 'basic', label: 'Cơ bản & Mờ dần' },
                            { id: 'camera', label: 'Máy ảnh & Zoom' },
                            { id: 'mg', label: 'Trượt & Hình học' },
                            { id: 'glitch', label: 'Glitch & Ánh sáng' },
                          ]
                        : topLeftCategory === 'captions'
                        ? [
                            { id: 'all', label: 'Phụ đề tự động' },
                          ]
                        : topLeftCategory === 'filters'
                        ? [
                            { id: 'all', label: `Tất cả (${FILTER_CATALOG_ITEMS.length})` },
                            { id: 'cinema', label: 'Điện ảnh 3D LUT' },
                            { id: 'film', label: 'Phim 35mm (Film)' },
                            { id: 'life', label: 'Đời thường & Du lịch' },
                            { id: 'retro', label: 'Retro & Đen trắng' },
                          ]
                        : [
                            { id: 'all', label: 'Lớp điều chỉnh' },
                            { id: 'lut', label: 'Nhập LUT (.cube)' },
                            { id: 'hsl', label: 'Chuẩn màu HSL' },
                          ]
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setSubCategoryFilter(item.id);
                            setSelectedResourceIds([]);
                            setResourceMarqueeBox(null);
                            if (topLeftCategory === 'text' && item.id === 'srt') {
                              srtInputRef.current?.click();
                            } else if (topLeftCategory === 'adjust' && item.id === 'hsl') {
                              setInspectorMode('clip');
                              setInspectorTab('adjust');
                              setAdjustSubTab('hsl');
                            }
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded transition-colors cursor-pointer ${
                            subCategoryFilter === item.id
                              ? themeMode === 'light'
                                ? 'bg-[#CCFBF1] text-[#0F766E] font-semibold border border-[#5EEAD4]'
                                : 'bg-[#26272E] text-[#00CAE0] font-semibold'
                              : themeMode === 'light'
                              ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                              : 'text-[#D4D4D8] hover:text-white hover:bg-[#22222A]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Content Pane inside Zone 1 (Supports 2D Cyan Marquee Selection & Batch Drag to Timeline) */}
                <div
                  ref={resourcePaneRef}
                  onMouseDown={handleMouseDownResourcePane}
                  onClickCapture={(e) => {
                    const targetEl = e.target as HTMLElement | null;
                    if (targetEl?.closest('[data-no-marquee="true"]')) {
                      suppressNextResourceClickRef.current = false;
                      return;
                    }
                    if (suppressNextResourceClickRef.current) {
                      suppressNextResourceClickRef.current = false;
                      e.stopPropagation();
                      e.preventDefault();
                    }
                  }}
                  className="relative flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden select-none"
                >
                  {/* Floating Selection Bar when 1+ resource items are selected (Docked cleanly at bottom edge so it never covers cards mid-panel) */}
                  {selectedResourceIds.length > 0 && (
                    <div
                      data-no-marquee="true"
                      className={`absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1 px-2 py-1 backdrop-blur-xs border border-[#00CAE0]/60 rounded-md shadow-lg z-30 ${
                        themeMode === 'light' ? 'bg-white/95' : 'bg-[#18181C]/95'
                      }`}
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#00CAE0] text-[#071013] rounded whitespace-nowrap shrink-0">
                          Đã chọn {selectedResourceIds.length}
                        </span>
                        <button
                          type="button"
                          onClick={handleSelectAllCurrentResources}
                          className={`px-1.5 py-0.5 text-[10px] font-medium border border-[#00CAE0]/30 rounded cursor-pointer whitespace-nowrap shrink-0 ${
                            themeMode === 'light'
                              ? 'bg-[#ECFEFF] hover:bg-[#CFFAFE] text-[#0F766E]'
                              : 'bg-[#25262C] hover:bg-[#2F3038] text-[#00CAE0]'
                          }`}
                        >
                          Tất cả
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedResourceIds([])}
                          className={`px-1.5 py-0.5 text-[10px] rounded cursor-pointer whitespace-nowrap shrink-0 ${
                            themeMode === 'light'
                              ? 'text-[#64748B] hover:text-[#0F172A] bg-[#F1F5F9]'
                              : 'text-[#A1A1AA] hover:text-white bg-[#1B1B22]'
                          }`}
                        >
                          Bỏ
                        </button>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {topLeftCategory === 'media' &&
                          (sidebarFolder === 'all' || sidebarFolder === 'timeline') && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMediaCardsAndClips(selectedResourceIds, true)}
                              title="Xóa các tệp và clip đã chọn (Delete)"
                              className="px-1.5 py-0.5 text-[10px] font-semibold bg-[#EF4444]/20 hover:bg-[#EF4444] text-[#FCA5A5] hover:text-white border border-[#EF4444]/40 rounded cursor-pointer whitespace-nowrap"
                            >
                              Xóa
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => handlePushResourceIdsToTimeline(selectedResourceIds)}
                          className="px-2 py-0.5 text-[10px] font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] rounded shadow cursor-pointer whitespace-nowrap"
                        >
                          + Thêm vào Timeline ({selectedResourceIds.length})
                        </button>
                      </div>
                    </div>
                  )}

                  {/* TAB 1: MEDIA POOL / TIMELINE LIST / SUB-PROJECTS / BRAND / CLOUD / LIBRARY */}
                  {topLeftCategory === 'media' && (
                    <>
                      {/* Action Row: + Nhập, Ghi, Tìm kiếm, Filter Usage, Xóa mẫu */}
                      <div
                        data-no-marquee="true"
                        className={`flex items-center gap-1.5 p-2 border-b shrink-0 ${
                          themeMode === 'light' ? 'border-[#E2E8F0] bg-[#FFFFFF]' : 'border-[#26262E] bg-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => mediaInputRef.current?.click()}
                          className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded whitespace-nowrap cursor-pointer border ${
                            themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                              : 'bg-[#25252D] hover:bg-[#30303B] text-white border-[#383844]'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full bg-[#00CAE0] text-[#090D12] flex items-center justify-center font-black text-[10px]">
                            +
                          </span>
                          <span>Nhập</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleRecordMedia}
                          className={`flex items-center gap-1 px-2 py-1 text-[11px] font-medium border rounded whitespace-nowrap cursor-pointer ${
                            isRecordingMedia
                              ? 'bg-[#DC2626] text-white border-[#EF4444] animate-pulse'
                              : themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]'
                              : 'bg-[#25252D] hover:bg-[#30303B] text-[#D4D4D8] border-[#383844]'
                          }`}
                        >
                          <Video className="w-3.5 h-3.5 text-[#00CAE0]" />
                          <span>{isRecordingMedia ? 'Đang ghi...' : 'Ghi'}</span>
                        </button>

                        <div className="relative flex-1 min-w-0">
                          <Search className="w-3 h-3 text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={language === 'en' ? 'Search media files...' : 'Tìm kiếm tệp phương tiện...'}
                            aria-label="Tìm kiếm tệp phương tiện"
                            className={`w-full pl-6 pr-2 py-1 text-[11px] rounded border ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder-[#94A3B8]'
                                : 'bg-[#121216] border-[#2C2C34] text-white placeholder-[#71717A]'
                            }`}
                          />
                        </div>

                        <select
                          aria-label="Lọc trạng thái sử dụng"
                          value={mediaFilterUsage}
                          onChange={(e) =>
                            setMediaFilterUsage(e.target.value as 'all' | 'used' | 'unused')
                          }
                          className={`px-1.5 py-1 text-[10px] rounded border ${
                            themeMode === 'light'
                              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                              : 'bg-[#25252D] border-[#383844] text-[#D4D4D8]'
                          }`}
                        >
                          <option value="all">Tất cả</option>
                          <option value="used">Đã dùng</option>
                          <option value="unused">Chưa dùng</option>
                        </select>

                        {mediaCards.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearAllSampleData}
                            title="Xóa tất cả dữ liệu mẫu / Tạo dự án trắng"
                            className={`p-1 rounded border cursor-pointer ${
                              themeMode === 'light'
                                ? 'bg-white hover:bg-rose-50 text-[#64748B] hover:text-[#EF4444] border-[#CBD5E1]'
                                : 'bg-[#25252D] hover:text-[#F87171] text-[#A1A1AA] border-[#383844]'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {sidebarFolder === 'subproject' ? (
                        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className={`text-[11px] font-semibold ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                              Danh sách Dự án con ({subProjects.length})
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleSelectAllCurrentResources}
                                className={`px-2 py-1 text-[10px] font-medium border rounded cursor-pointer ${
                                  themeMode === 'light'
                                    ? 'bg-white hover:bg-[#F1F5F9] text-[#0F766E] border-[#CBD5E1]'
                                    : 'bg-[#25252E] hover:bg-[#30303C] text-[#00CAE0] border-[#383846]'
                                }`}
                              >
                                Chọn tất cả
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveSubProject()}
                                className="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-[#00CAE0] text-black rounded cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Lưu Timeline hiện tại</span>
                              </button>
                            </div>
                          </div>

                          {subProjects.filter((sub) => !sub.isDeletedInTrash).map((sub) => {
                            const isSubSelected = selectedResourceIds.includes(sub.id);
                            return (
                              <div
                                key={sub.id}
                                data-resource-id={sub.id}
                                onClick={(e) => {
                                  if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                    setSelectedResourceIds((prev) =>
                                      prev.includes(sub.id)
                                        ? prev.filter((id) => id !== sub.id)
                                        : [...prev, sub.id]
                                    );
                                  } else {
                                    setSelectedResourceIds([sub.id]);
                                  }
                                }}
                                className={`p-2 rounded flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                  isSubSelected
                                    ? 'bg-[#00CAE0]/15 border-2 border-[#00CAE0] shadow-sm'
                                    : themeMode === 'light'
                                      ? 'bg-white border border-[#E2E8F0] hover:border-[#00CAE0]/70'
                                      : 'bg-[#22222A] border border-[#32323E] hover:border-[#00CAE0]/50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className={`text-xs font-medium truncate ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                                    {sub.name}
                                  </div>
                                  <div className={`text-[10px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                                    {sub.clips.filter((c) => c.trackIndex === 0).length} video clips ·{' '}
                                    {sub.createdAt}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const cloned = sub.clips.map((c) => ({ ...c }));
                                    const hydrated = await restoreProjectMediaBlobs(cloned, sub.id).catch(() => cloned);
                                    const repaired = repairOverlappingTrackClips(hydrated);
                                    resetAiDirectorSession();
                                    ensureTracksForClips(repaired.clips);
                                    commitClips(repaired.clips);
                                    setActiveProjectId(sub.id);
                                    setProjectName(sub.name);
                                    if (sub.aspectRatio) {
                                      setAspectRatio(sub.aspectRatio as AspectRatioOption);
                                    }
                                    if (sub.thumbnailUrl) {
                                      setCoverDataUrl(sub.thumbnailUrl);
                                    }
                                    const restoredCards = await buildRestoredMediaCards(
                                      repaired.clips,
                                      Array.isArray(sub.metadata?.mediaCards)
                                        ? (sub.metadata!.mediaCards as MediaCardItem[])
                                        : []
                                    );
                                    if (restoredCards.length > 0) setMediaCards(restoredCards);
                                    if (Array.isArray(sub.metadata?.markers)) {
                                      setMarkers(sub.metadata!.markers);
                                    }
                                    setMissingMediaClips(inspectMissingProjectMedia(repaired.clips));
                                    showToast(`Đã nạp dự án "${sub.name}"!`);
                                  }}
                                  className="px-2.5 py-1 text-[10px] font-semibold bg-[#00CAE0] text-black rounded shrink-0 cursor-pointer"
                                >
                                  Nạp
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : sidebarFolder === 'timeline' ? (
                        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-semibold text-[#A1A1AA]">
                              Các clip đang nằm trên Timeline ({clips.length})
                            </span>
                            <button
                              type="button"
                              onClick={handleSelectAllCurrentResources}
                              className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                            >
                              Chọn tất cả
                            </button>
                          </div>
                          {clips.map((c, idx) => {
                            const isClipItemSelected =
                              selectedResourceIds.includes(c.id) ||
                              selectedClipIds.includes(c.id) ||
                              c.id === selectedClipId;
                            return (
                              <div
                                key={c.id}
                                data-resource-id={c.id}
                                onClick={(e) => {
                                  if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                    const nextIds = selectedClipIds.includes(c.id)
                                      ? selectedClipIds.filter((id) => id !== c.id)
                                      : [...selectedClipIds, c.id];
                                    setSelectedClipIds(nextIds);
                                    setSelectedResourceIds(nextIds);
                                    setSelectedClipId(nextIds[0] ?? null);
                                  } else {
                                    setSelectedClipId(c.id);
                                    setSelectedClipIds([c.id]);
                                    setSelectedResourceIds([c.id]);
                                    setPlayheadSec(c.startTime);
                                  }
                                }}
                                className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs cursor-pointer ${
                                  isClipItemSelected
                                    ? 'bg-[#00CAE0]/15 border border-[#00CAE0] text-white'
                                    : 'bg-[#22222A] text-[#D4D4D8] hover:bg-[#2A2A34]'
                                }`}
                              >
                                <span className="truncate flex-1">
                                  #{idx + 1} · {c.name} (Layer {c.trackIndex})
                                </span>
                                <div className="flex items-center gap-1.5 ml-2 shrink-0">
                                  <span className="font-mono text-[10px] text-[#00CAE0]">
                                    {c.duration.toFixed(1)}s
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteMediaCardsAndClips([c.id], false);
                                    }}
                                    title="Xóa clip này khỏi Timeline"
                                    className="w-4 h-4 rounded-full bg-black/60 hover:bg-[#EF4444] text-[#FCA5A5] hover:text-white flex items-center justify-center text-[10px] cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : sidebarFolder === 'library' ||
                        sidebarFolder === 'brand' ||
                        sidebarFolder === 'cloud' ? (
                        <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className={`font-semibold ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                              {sidebarFolder === 'brand'
                                ? 'Bộ Tài sản Thương hiệu Kênh (Logo, Intro, Lower Third)'
                                : sidebarFolder === 'cloud'
                                ? 'Không gian Đám mây Đồng bộ (Cloud Multi-Cam & B-Roll)'
                                : 'Thư viện Phông xanh, Đếm ngược & Intro/Outro'}
                            </span>
                            <button
                              type="button"
                              onClick={handleSelectAllCurrentResources}
                              className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                            >
                              Chọn tất cả
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 pb-14">
                            {STOCK_LIBRARY_ITEMS.filter(
                              (s) =>
                                s.folder === sidebarFolder &&
                                (!searchQuery.trim() ||
                                  s.name.toLowerCase().includes(searchQuery.trim().toLowerCase()))
                            ).map((stock) => {
                              const isStockSelected = selectedResourceIds.includes(stock.id);
                              return (
                                <div
                                  key={stock.id}
                                  data-resource-id={stock.id}
                                  draggable={true}
                                  onDragStart={(e) => {
                                    const activeIds = isStockSelected
                                      ? selectedResourceIds
                                      : [stock.id];
                                    const batchPayloads: TimelineDragPayload[] =
                                      STOCK_LIBRARY_ITEMS.filter((s) =>
                                        activeIds.includes(s.id)
                                      ).map((s) => ({
                                        kind: 'media',
                                        name: s.name,
                                        duration: s.dur,
                                        mediaType: s.name.endsWith('.wav') ? 'audio' : 'video',
                                        colorHex: s.color,
                                        mediaUrl: s.mediaUrl,
                                        thumbnailUrl: s.thumbnailUrl,
                                        motifConfig: s.motifConfig,
                                      }));
                                    const payload: TimelineDragPayload = {
                                      kind: 'media',
                                      name: stock.name,
                                      duration: stock.dur,
                                      mediaType: stock.name.endsWith('.wav') ? 'audio' : 'video',
                                      colorHex: stock.color,
                                      mediaUrl: stock.mediaUrl,
                                      thumbnailUrl: stock.thumbnailUrl,
                                      motifConfig: stock.motifConfig,
                                      batchItems:
                                        batchPayloads.length > 1 ? batchPayloads : undefined,
                                    };
                                    writeTimelineDragPayload(e, payload);
                                  }}
                                  onClick={(e) => {
                                    if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                      setSelectedResourceIds((prev) =>
                                        prev.includes(stock.id)
                                          ? prev.filter((id) => id !== stock.id)
                                          : [...prev, stock.id]
                                      );
                                      return;
                                    }
                                    setSelectedResourceIds([stock.id]);
                                  }}
                                  onDoubleClick={() => {
                                    const idsToPush =
                                      isStockSelected && selectedResourceIds.length > 1
                                        ? selectedResourceIds
                                        : [stock.id];
                                    handlePushResourceIdsToTimeline(idsToPush);
                                  }}
                                  className={`relative p-2.5 rounded text-left cursor-grab active:cursor-grabbing transition-all ${
                                    isStockSelected
                                      ? 'bg-[#00CAE0]/15 border-2 border-[#00CAE0] shadow-sm'
                                      : themeMode === 'light'
                                        ? 'bg-white hover:border-[#00CAE0] border border-[#E2E8F0]'
                                        : 'bg-[#22222A] hover:border-[#00CAE0] border border-[#32323E]'
                                  }`}
                                >
                                  {isStockSelected && (
                                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#00CAE0] text-[#071013] font-black text-[10px] flex items-center justify-center shadow z-10">
                                      ✓
                                    </span>
                                  )}
                                  <div className={`relative mb-1.5 h-12 w-full rounded overflow-hidden border ${
                                    themeMode === 'light' ? 'bg-[#F1F5F9] border-[#E2E8F0]' : 'bg-[#14141A] border-[#2C2C38]'
                                  }`}>
                                    <img
                                      src={stock.thumbnailUrl}
                                      alt={stock.name}
                                      className="w-full h-full object-cover"
                                    />
                                    {stock.mediaKind === 'audio' && (
                                      <span className="absolute bottom-1 left-1 px-1 py-0.2 rounded bg-black/75 text-emerald-300 text-[8px] font-bold">
                                        WAV
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 mb-1">
                                    <span
                                      style={{ backgroundColor: stock.color }}
                                      className="w-2 h-2 rounded-full shrink-0"
                                    />
                                    <span className={`text-[9px] uppercase font-bold ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                                      {stock.tag}
                                    </span>
                                  </div>
                                  <div
                                    title={stock.name}
                                    className={`font-medium text-[11px] leading-snug line-clamp-2 pr-3 ${
                                      themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                                    }`}
                                  >
                                    {stock.name}
                                  </div>
                                  <div className="flex items-center justify-between mt-1.5">
                                    <span className="text-[10px] font-mono text-[#00CAE0]">
                                      {stock.dur}s
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const idsToPush =
                                          isStockSelected && selectedResourceIds.length > 1
                                            ? selectedResourceIds
                                            : [stock.id];
                                        handlePushResourceIdsToTimeline(idsToPush);
                                      }}
                                      className="px-1.5 py-0.5 text-[10px] font-bold bg-[#00CAE0] text-[#071013] rounded cursor-pointer"
                                    >
                                      + Thêm
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        /* Sub-view 1C: Default Media Card Grid (Supports 2D Cyan Marquee Selection & Single/Batch Drag to Timeline) */
                        <div className="flex-1 overflow-y-auto p-2.5">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <span className={`text-[11px] font-semibold ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-[#D4D4D8]'}`}>
                                Tất cả ({filteredMediaCards.length})
                              </span>
                              {filteredMediaCards.length > 0 && (
                                <button
                                  type="button"
                                  data-no-marquee="true"
                                  onClick={handleSelectAllCurrentResources}
                                  className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                                >
                                  Chọn tất cả
                                </button>
                              )}
                            </div>
                            <span className="text-[10px] text-[#00CAE0] truncate">
                              Nhấp kéo tệp xuống Timeline hoặc kéo vùng trống để quét chọn
                            </span>
                          </div>

                          {filteredMediaCards.length === 0 ? (
                            <div
                              onClick={() => mediaInputRef.current?.click()}
                              className={`h-40 border border-dashed rounded flex flex-col items-center justify-center gap-2 text-center p-4 cursor-pointer hover:border-[#00CAE0] ${
                                themeMode === 'light' ? 'border-[#CBD5E1] bg-white' : 'border-[#383844]'
                              }`}
                            >
                              <Upload className="w-6 h-6 text-[#00CAE0]" />
                              <span className={`text-xs ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#D4D4D8]'}`}>
                                Bấm &ldquo;+ Nhập&rdquo; để tải nhiều file Video / Audio thật từ máy tính
                              </span>
                            </div>
                          ) : (
                            <div className="grid grid-cols-3 gap-2 pb-6">
                              {filteredMediaCards.map((card) => {
                                const isCardSelected = selectedResourceIds.includes(card.id);
                                const isCardMissing =
                                  card.type !== 'folder' &&
                                  !isUsableMediaUrl(card.mediaUrl, card.mediaStorageKey);
                                return (
                                  <div
                                    key={card.id}
                                    data-resource-id={card.id}
                                    data-media-preview-card={
                                      card.type !== 'folder' && !isCardMissing ? 'true' : undefined
                                    }
                                    draggable={card.type !== 'folder' && !isCardMissing}
                                    onDragStart={(e) => {
                                      isDraggingMediaCardRef.current = true;
                                      if (card.type === 'folder') {
                                        e.preventDefault();
                                        isDraggingMediaCardRef.current = false;
                                        return;
                                      }
                                      const activeIds =
                                        isCardSelected && selectedResourceIds.length > 0
                                          ? selectedResourceIds
                                          : [card.id];
                                      const orderedCards = orderItemsBySelectionSequence(
                                        activeIds,
                                        filteredMediaCards
                                      ).filter((c) => c.type !== 'folder');
                                      const selectedCards =
                                        orderedCards.length > 0 ? orderedCards : [card];
                                      const batchPayloads: TimelineDragPayload[] = selectedCards.map(
                                        (c) =>
                                          ({
                                            kind: 'media',
                                            name: c.name,
                                            duration: c.duration,
                                            mediaType: c.type === 'audio' ? 'audio' : 'video',
                                            mediaKind: c.mediaKind,
                                            mediaUrl: c.mediaUrl,
                                            mediaStorageKey: c.mediaStorageKey,
                                            fileSizeBytes: c.fileSizeBytes,
                                            thumbnailUrl: c.thumbnailUrl,
                                            mediaWidth: c.mediaWidth,
                                            mediaHeight: c.mediaHeight,
                                            nativeAspectRatio: c.nativeAspectRatio,
                                            waveformPeaks: c.waveformPeaks,
                                            colorHex: '#0D9488',
                                            mediaCardId: c.id,
                                          }) as TimelineDragPayload
                                      );
                                      const payload: TimelineDragPayload = {
                                        kind: 'media',
                                        name: card.name,
                                        duration: card.duration,
                                        mediaType: card.type === 'audio' ? 'audio' : 'video',
                                        mediaKind: card.mediaKind,
                                        mediaUrl: card.mediaUrl,
                                        mediaStorageKey: card.mediaStorageKey,
                                        fileSizeBytes: card.fileSizeBytes,
                                        thumbnailUrl: card.thumbnailUrl,
                                        mediaWidth: card.mediaWidth,
                                        mediaHeight: card.mediaHeight,
                                        nativeAspectRatio: card.nativeAspectRatio,
                                        waveformPeaks: card.waveformPeaks,
                                        mediaCardId: card.id,
                                        colorHex: '#0D9488',
                                        batchItems:
                                          batchPayloads.length > 1 ? batchPayloads : undefined,
                                      } as TimelineDragPayload;
                                      writeTimelineDragPayload(e, payload);
                                    }}
                                    onDragEnd={() => {
                                      setTimeout(() => {
                                        isDraggingMediaCardRef.current = false;
                                      }, 60);
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isDraggingMediaCardRef.current) return;
                                      if (singleClickPreviewTimerRef.current !== null) {
                                        clearTimeout(singleClickPreviewTimerRef.current);
                                        singleClickPreviewTimerRef.current = null;
                                      }
                                      setActiveZoneFocus('resource_pool');
                                      if (e.shiftKey && lastResourceAnchorIdRef.current) {
                                        const anchorIdx = filteredMediaCards.findIndex(
                                          (m) => m.id === lastResourceAnchorIdRef.current
                                        );
                                        const currIdx = filteredMediaCards.findIndex((m) => m.id === card.id);
                                        if (anchorIdx >= 0 && currIdx >= 0) {
                                          const step = anchorIdx <= currIdx ? 1 : -1;
                                          const rangeIds: string[] = [];
                                          for (let idx = anchorIdx; ; idx += step) {
                                            rangeIds.push(filteredMediaCards[idx].id);
                                            if (idx === currIdx) break;
                                          }
                                          setSelectedResourceIds((prev) =>
                                            Array.from(new Set([...prev, ...rangeIds]))
                                          );
                                          return;
                                        }
                                      }
                                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                        lastResourceAnchorIdRef.current = card.id;
                                        setSelectedResourceIds((prev) =>
                                          prev.includes(card.id)
                                            ? prev.filter((id) => id !== card.id)
                                            : [...prev, card.id]
                                        );
                                        return;
                                      }
                                      lastResourceAnchorIdRef.current = card.id;
                                      const startSourcePreview = () => {
                                        setSelectedResourceIds([card.id]);
                                        if (isCardMissing) {
                                          pendingRelinkTargetRef.current = {
                                            targetCardId: card.id,
                                            targetStorageKey: card.mediaStorageKey,
                                          };
                                          relinkMediaInputRef.current?.click();
                                          return;
                                        }
                                        if (card.type !== 'folder') {
                                          setIsPlaying(false);
                                          const session = enterSourcePreviewSession(
                                            {
                                              id: card.id,
                                              name: card.name,
                                              type: card.type,
                                              mediaUrl: card.mediaUrl,
                                              thumbnailUrl: card.thumbnailUrl,
                                              gradient: card.gradient,
                                              duration: card.duration,
                                              mediaWidth: card.mediaWidth,
                                              mediaHeight: card.mediaHeight,
                                            },
                                            Date.now()
                                          );
                                          setSourcePreviewMedia(session.media);
                                          setPreviewMode(session.mode);
                                        }
                                      };
                                      // Preserve multi-select when user double-clicks a selected card without Ctrl
                                      if (isCardSelected && selectedResourceIds.length > 1) {
                                        singleClickPreviewTimerRef.current = window.setTimeout(() => {
                                          singleClickPreviewTimerRef.current = null;
                                          startSourcePreview();
                                        }, 210);
                                        return;
                                      }
                                      startSourcePreview();
                                    }}
                                    onDoubleClick={() => {
                                      if (singleClickPreviewTimerRef.current !== null) {
                                        clearTimeout(singleClickPreviewTimerRef.current);
                                        singleClickPreviewTimerRef.current = null;
                                      }
                                      if (isCardMissing) {
                                        pendingRelinkTargetRef.current = {
                                          targetCardId: card.id,
                                          targetStorageKey: card.mediaStorageKey,
                                        };
                                        relinkMediaInputRef.current?.click();
                                        return;
                                      }
                                      if (isCardSelected && selectedResourceIds.length > 1) {
                                        const cardsToPush = orderItemsBySelectionSequence(
                                          selectedResourceIds,
                                          filteredMediaCards
                                        );
                                        handlePushMultipleCardsToTimeline(cardsToPush);
                                      } else {
                                        handlePushCardToTimeline(card);
                                      }
                                    }}
                                      title={
                                        isCardMissing
                                          ? `${card.name} — Thiếu tệp gốc trên thiết bị. Nhấp để chọn lại tệp gốc hoặc bấm × để xóa`
                                          : `${card.name} — Kéo thả trực tiếp xuống Timeline hoặc nhấp đúp để thêm`
                                      }
                                      className={`group relative flex flex-col ${
                                        isCardMissing
                                          ? 'cursor-pointer'
                                          : 'cursor-grab active:cursor-grabbing'
                                      }`}
                                    >
                                      <div
                                        style={
                                          card.thumbnailUrl
                                            ? {
                                                backgroundImage: `url(${card.thumbnailUrl})`,
                                                backgroundSize: 'cover',
                                                backgroundPosition: 'center',
                                              }
                                            : { background: card.gradient || '#2A2B32' }
                                        }
                                        className={`relative aspect-video rounded overflow-hidden transition-all flex items-center justify-center ${
                                          isCardMissing
                                            ? 'border-2 border-amber-500/80 ring-1 ring-amber-500/40'
                                            : isCardSelected
                                              ? 'border-2 border-[#00CAE0] ring-2 ring-[#00CAE0]/40 shadow-sm'
                                              : 'border border-[#2E2E38] group-hover:border-[#00CAE0]'
                                        }`}
                                      >
                                        {isCardMissing && (
                                          <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-1 p-1 z-10">
                                            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-[#0A0E12] font-bold text-[9px] leading-none">
                                              {language === 'en' ? 'Missing File' : 'Thiếu tệp'}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                pendingRelinkTargetRef.current = {
                                                  targetCardId: card.id,
                                                  targetStorageKey: card.mediaStorageKey,
                                                };
                                                relinkMediaInputRef.current?.click();
                                              }}
                                              className="px-1.5 py-0.5 rounded bg-[#00CAE0] hover:bg-[#1BE3F5] text-[#071013] font-bold text-[9px] cursor-pointer"
                                            >
                                              {language === 'en' ? 'Relink' : 'Chọn lại'}
                                            </button>
                                          </div>
                                        )}
                                        {card.type === 'folder' && (
                                          <Folder className="w-9 h-9 text-[#EAB308] fill-[#EAB308]" />
                                        )}
                                        {card.added && !isCardMissing && !card.isTranscoding && (
                                          <span className="absolute top-1 left-1 px-1 py-0.2 bg-black/75 text-[9px] text-white rounded">
                                            Đã thêm
                                          </span>
                                        )}
                                        {card.isTranscoding && (
                                          <span className="absolute top-1 left-1 px-1.5 py-0.5 bg-[#00CAE0] text-[#090D12] font-bold text-[9px] rounded flex items-center gap-1 z-20">
                                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                            <span>{language === 'en' ? 'Transcoding...' : 'Đang chuyển mã...'}</span>
                                          </span>
                                        )}
                                        {isCardSelected && (
                                          <span
                                            data-testid={`selected-badge-${card.id}`}
                                            className="absolute bottom-1 left-1 min-w-4 h-4 px-1 rounded-full bg-[#00CAE0] text-[#071013] font-black text-[10px] flex items-center justify-center shadow pointer-events-none z-20"
                                          >
                                            {Math.max(1, selectedResourceIds.indexOf(card.id) + 1)}
                                          </span>
                                        )}
                                        {card.type !== 'folder' && (
                                          <span className="absolute top-1 right-1 px-1 py-0.2 bg-black/70 font-mono text-[9px] text-white rounded z-20">
                                            {card.timeLabel}
                                          </span>
                                        )}

                                        <button
                                          type="button"
                                          data-testid={`delete-media-card-${card.id}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDeleteMediaCardsAndClips([card.id], true);
                                          }}
                                          title="Xóa tệp này khỏi Kho phương tiện & Timeline"
                                          className={`${
                                            isCardMissing ? 'opacity-100 right-1.5' : 'opacity-0 group-hover:opacity-100 right-7'
                                          } absolute bottom-1 w-4 h-4 rounded-full bg-black/80 hover:bg-[#EF4444] text-white flex items-center justify-center text-[10px] transition-opacity cursor-pointer z-20`}
                                        >
                                          ×
                                        </button>

                                      {!isCardMissing && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (isCardSelected && selectedResourceIds.length > 1) {
                                              const cardsToPush = orderItemsBySelectionSequence(
                                                selectedResourceIds,
                                                filteredMediaCards
                                              );
                                              handlePushMultipleCardsToTimeline(cardsToPush);
                                            } else {
                                              handlePushCardToTimeline(card);
                                            }
                                          }}
                                          title={
                                            isCardSelected && selectedResourceIds.length > 1
                                              ? `Đẩy tất cả ${selectedResourceIds.length} tệp đang chọn xuống Timeline`
                                              : 'Đẩy xuống cuối Timeline'
                                          }
                                          className="opacity-0 group-hover:opacity-100 absolute bottom-1 right-1 w-5 h-5 rounded-full bg-[#00CAE0] text-[#0A0E12] flex items-center justify-center shadow transition-opacity cursor-pointer"
                                        >
                                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                        </button>
                                      )}
                                    </div>
                                    <span
                                      title={card.name}
                                      className={`mt-1 text-[10.5px] leading-tight line-clamp-2 ${
                                        isCardSelected
                                          ? 'text-[#00CAE0] font-semibold'
                                          : themeMode === 'light'
                                            ? 'text-[#475569] group-hover:text-[#0F172A]'
                                            : 'text-[#A1A1AA] group-hover:text-white'
                                      }`}
                                    >
                                      {card.name}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Bottom Auto Clipper Banner */}
                      <div
                        data-no-marquee="true"
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 border-t shrink-0 ${
                          themeMode === 'light' ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#1D2228] border-[#2B313A]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Scissors className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
                          <span className="text-[11px] font-semibold text-[#00CAE0] truncate">
                            Công cụ cắt clip tự động
                          </span>
                          <span className={`text-[10px] truncate hidden xl:inline ${
                            themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'
                          }`}>
                            Chọn tệp phương tiệ...
                          </span>
                        </div>
                        <div className="shrink-0">
                          <button
                            type="button"
                            onClick={() => setIsSceneCutModalOpen(true)}
                            className="px-2.5 py-1 text-[11px] font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#0A0E12] rounded whitespace-nowrap cursor-pointer"
                          >
                            Bắt đầu cắt clip
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {/* TAB 2: AUDIO & WEB AUDIO SYNTHESIZER SFX (Supports 2D Marquee Selection & Batch Add) */}
                  {topLeftCategory === 'audio' && (
                    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                      <div data-no-marquee="true" className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => audioInputRef.current?.click()}
                          className="py-2 px-1.5 bg-[#00CAE0] hover:bg-[#00D8EE] text-black font-semibold rounded flex items-center justify-center gap-1 cursor-pointer text-[11px]"
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Tải MP3</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => audioFolderInputRef.current?.click()}
                          title="Chọn thư mục chứa tệp âm thanh SFX trên máy tính (.mp3, .wav, .ogg)"
                          className={`py-2 px-1.5 border border-[#00CAE0]/40 font-semibold rounded flex items-center justify-center gap-1 cursor-pointer text-[11px] ${
                            themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#0F766E]'
                              : 'bg-[#25252E] hover:bg-[#30303C] text-[#00CAE0]'
                          }`}
                        >
                          <Folder className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Nạp thư mục</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const targetVid =
                              (currentClip && currentClip.trackIndex === 0 ? currentClip : null) ||
                              clips.find((c) => c.trackIndex === 0 && !c.disabled);
                            if (!targetVid) {
                              showToast('Chưa có video trên Timeline để tách tiếng.');
                              return;
                            }
                            commitClips((prev) => extractAudioFromVideoClip(prev, targetVid.id));
                            showToast(
                              `Đã trích xuất âm thanh rời từ "${targetVid.name}" xuống Track Âm thanh!`
                            );
                          }}
                          className={`py-2 px-1.5 border font-medium rounded flex items-center justify-center gap-1 cursor-pointer text-[11px] ${
                            themeMode === 'light'
                              ? 'bg-white hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                              : 'bg-[#25252E] hover:bg-[#30303C] text-white border-[#383846]'
                          }`}
                        >
                          <Volume2 className="w-3.5 h-3.5 text-[#00CAE0] shrink-0" />
                          <span className="truncate">Tách tiếng</span>
                        </button>
                      </div>

                      {localSfxPack.length > 0 && (
                        <div className={`space-y-1.5 p-2 rounded-lg border border-[#00CAE0]/30 ${
                          themeMode === 'light' ? 'bg-white' : 'bg-[#161922]'
                        }`}>
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#00CAE0] text-[11px]">
                              Kho SFX Từ Máy ({localSfxPack.length} tệp thật)
                            </span>
                            <button
                              type="button"
                              onClick={() => webAudioEngine.stopSfxPreview()}
                              className={`text-[10px] cursor-pointer ${
                                themeMode === 'light'
                                  ? 'text-[#64748B] hover:text-[#0F172A]'
                                  : 'text-[#9CA3AF] hover:text-white'
                              }`}
                            >
                              Dừng phát
                            </button>
                          </div>
                          <div className="max-h-44 overflow-y-auto space-y-1">
                            {localSfxPack
                              .filter((item) =>
                                !searchQuery.trim() ||
                                item.label.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
                                item.category.toLowerCase().includes(searchQuery.trim().toLowerCase())
                              )
                              .map((item) => (
                                <div
                                  key={item.id}
                                  className={`p-1.5 rounded border flex items-center justify-between gap-2 ${
                                    themeMode === 'light'
                                      ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                                      : 'bg-[#22222A] border-[#30303C]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className={`font-medium truncate text-[11px] ${
                                      themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                                    }`}>{item.label}</div>
                                    <div className={`text-[9.5px] truncate ${
                                      themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'
                                    }`}>{item.category}</div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (playingPreviewAudioId === item.id) {
                                          webAudioEngine.stopSfxPreview();
                                          setPlayingPreviewAudioId(null);
                                        } else {
                                          setPlayingPreviewAudioId(item.id);
                                          webAudioEngine.playSfx(item.id, 0.9, item.url, () =>
                                            setPlayingPreviewAudioId((cur) => (cur === item.id ? null : cur))
                                          );
                                        }
                                      }}
                                      className={`px-2 py-0.5 text-[10px] rounded cursor-pointer ${
                                        playingPreviewAudioId === item.id
                                          ? 'bg-[#00CAE0]/20 border border-[#00CAE0] text-[#00CAE0] font-semibold'
                                          : themeMode === 'light'
                                          ? 'bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#0F172A]'
                                          : 'bg-[#2E2E3A] hover:bg-[#3A3A48] text-white'
                                      }`}
                                    >
                                      {playingPreviewAudioId === item.id ? '■ Dừng' : 'Nghe'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAddSynthesizedSfx(item.id, item.label, item.durationSec, item.url)
                                      }
                                      className="px-2 py-0.5 text-[10px] font-semibold bg-[#00CAE0] text-black rounded cursor-pointer"
                                    >
                                      + Thêm
                                    </button>
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}

                      {subCategoryFilter === 'extract' ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className={`font-semibold ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                              Âm thanh trên Timeline &amp; Đã trích xuất (
                              {clips.filter((c) => c.trackIndex === 1).length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const firstVid = clips.find((c) => c.trackIndex === 0);
                                if (!firstVid) return;
                                commitClips((prev) => extractAudioFromVideoClip(prev, firstVid.id));
                                showToast(
                                  `Đã tách âm thanh từ "${firstVid.name}" xuống Track ♫!`
                                );
                              }}
                              className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                            >
                              + Tách từ Video chính
                            </button>
                          </div>
                          {clips
                            .filter((c) => c.trackIndex === 1)
                            .map((aud) => (
                              <div
                                key={aud.id}
                                data-resource-id={aud.id}
                                onClick={() => {
                                  setSelectedClipId(aud.id);
                                  setSelectedClipIds([aud.id]);
                                  setPlayheadSec(aud.startTime);
                                }}
                                className={`p-2 rounded border hover:border-[#00CAE0] flex items-center justify-between gap-2 cursor-pointer ${
                                  themeMode === 'light'
                                    ? 'bg-white border-[#E2E8F0]'
                                    : 'bg-[#22222A] border-[#30303C]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className={`font-medium truncate ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                                    ♫ {aud.name}
                                  </div>
                                  <div className={`text-[10px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                                    Bắt đầu: {aud.startTime.toFixed(1)}s · Thời lượng:{' '}
                                    {aud.duration.toFixed(1)}s · Âm lượng: {aud.volume}%
                                  </div>
                                </div>
                                <span className={`px-2 py-0.5 text-[10px] font-mono rounded ${
                                  themeMode === 'light' ? 'bg-[#ECFEFF] text-[#0F766E]' : 'bg-[#26272E] text-[#00CAE0]'
                                }`}>
                                  Track 1
                                </span>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <>
                          {(() => {
                            const filteredAudioItems = HYDRATED_SFX_LIBRARY.filter((sfx) => {
                              if (subCategoryFilter === 'synth') return !sfx.isRealAudio;
                              if (!sfx.isRealAudio) return false;
                              if (subCategoryFilter === 'all') return true;
                              return sfx.subCat === subCategoryFilter;
                            });
                            return (
                              <>
                          <div className="flex items-center justify-between pt-1">
                            <span className={`font-semibold ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                              {subCategoryFilter === 'bgm'
                                ? `Nhạc Nền BGM (MP3 Thật · ${filteredAudioItems.length})`
                                : subCategoryFilter === 'sfx'
                                ? `Hiệu Ứng Tiếng Động Thật (${filteredAudioItems.length})`
                                : subCategoryFilter === 'tiktok'
                                ? `Sound Hook & TikTok (${filteredAudioItems.length})`
                                : subCategoryFilter === 'meme'
                                ? `Meme, Tiếng Cười & Phản Ứng Hài (${filteredAudioItems.length})`
                                : subCategoryFilter === 'youtube'
                                ? `Âm Thanh YouTube, IG, Facebook (${filteredAudioItems.length})`
                                : subCategoryFilter === 'synth'
                                ? `Âm Thanh Tự Tạo (WebAudio Synth · ${filteredAudioItems.length})`
                                : `Kho Âm Thanh Thật MP3 (${filteredAudioItems.length} mẫu)`}
                            </span>
                            <button
                              type="button"
                              onClick={handleSelectAllCurrentResources}
                              className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                            >
                              Chọn tất cả
                            </button>
                          </div>
                          {filteredAudioItems.length === 0 ? (
                            <div className={`p-4 rounded border text-center space-y-2 text-[11px] ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                : 'bg-[#1D1E26] border-[#2C2E3C] text-[#9CA3AF]'
                            }`}>
                              <div>Chưa có file nhạc nền MP3 thật nào trong danh mục này.</div>
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSubCategoryFilter('synth')}
                                  className="px-2.5 py-1 rounded bg-[#00CAE0]/15 text-[#00CAE0] border border-[#00CAE0]/40 font-semibold cursor-pointer"
                                >
                                  Mở Âm thanh tự tạo (Synth)
                                </button>
                              </div>
                            </div>
                          ) : (
                          <div className="space-y-1.5 pb-4">
                            {filteredAudioItems.map((sfx) => {
                              const isSfxSelected = selectedResourceIds.includes(sfx.id);
                              return (
                                <div
                                  key={sfx.id}
                                  data-resource-id={sfx.id}
                                  draggable={true}
                                  onDragStart={(e) => {
                                    const activeIds = isSfxSelected
                                      ? selectedResourceIds
                                      : [sfx.id];
                                    const batchPayloads: TimelineDragPayload[] =
                                      HYDRATED_SFX_LIBRARY.filter((s) => activeIds.includes(s.id)).map(
                                        (s) => ({
                                          kind: 'audio_sfx',
                                          name: s.label,
                                          duration: s.durationSec,
                                          sfxPresetId: s.id,
                                          mediaUrl: s.mediaUrl,
                                        })
                                      );
                                    const payload: TimelineDragPayload = {
                                      kind: 'audio_sfx',
                                      name: sfx.label,
                                      duration: sfx.durationSec,
                                      sfxPresetId: sfx.id,
                                      mediaUrl: sfx.mediaUrl,
                                      batchItems:
                                        batchPayloads.length > 1 ? batchPayloads : undefined,
                                    };
                                    writeTimelineDragPayload(e, payload);
                                  }}
                                  onClick={(e) => {
                                    if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                      setSelectedResourceIds((prev) =>
                                        prev.includes(sfx.id)
                                          ? prev.filter((id) => id !== sfx.id)
                                          : [...prev, sfx.id]
                                      );
                                    } else {
                                      setSelectedResourceIds([sfx.id]);
                                    }
                                  }}
                                  className={`p-2 rounded flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition-all ${
                                    isSfxSelected
                                      ? 'bg-[#00CAE0]/15 border-2 border-[#00CAE0] shadow-sm'
                                      : themeMode === 'light'
                                        ? 'bg-white hover:border-[#00CAE0] border border-[#E2E8F0]'
                                        : 'bg-[#22222A] hover:border-[#00CAE0] border border-[#30303C]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className={`font-medium leading-snug flex items-center gap-1.5 flex-wrap ${
                                      themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'
                                    }`}>
                                      <span>{isSfxSelected ? `✓ ${sfx.label}` : sfx.label}</span>
                                      {sfx.isRealAudio ? (
                                        <span className={`px-1 py-0.2 rounded text-[9px] font-mono ${
                                          themeMode === 'light' ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500/20 text-emerald-300'
                                        }`}>
                                          HD MP3
                                        </span>
                                      ) : (
                                        <span className={`px-1 py-0.2 rounded text-[9px] font-mono ${
                                          themeMode === 'light' ? 'bg-amber-100 text-amber-800' : 'bg-amber-500/20 text-amber-300'
                                        }`}>
                                          Synth
                                        </span>
                                      )}
                                    </div>
                                    <div className={`text-[10px] ${themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                                      {sfx.category} · {sfx.durationSec}s
                                      {sfx.peakOffsetSec ? ` · Peak ${sfx.peakOffsetSec}s` : ''} · Kéo thả vào Track ♫
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (playingPreviewAudioId === sfx.id) {
                                          webAudioEngine.stopSfxPreview();
                                          setPlayingPreviewAudioId(null);
                                        } else {
                                          setPlayingPreviewAudioId(sfx.id);
                                          webAudioEngine.playSfx(sfx.id, 0.85, sfx.mediaUrl, () =>
                                            setPlayingPreviewAudioId((cur) => (cur === sfx.id ? null : cur))
                                          );
                                        }
                                      }}
                                      className={`px-2 py-1 text-[10px] rounded cursor-pointer ${
                                        playingPreviewAudioId === sfx.id
                                          ? 'bg-[#00CAE0]/20 border border-[#00CAE0] text-[#00CAE0] font-semibold'
                                          : themeMode === 'light'
                                          ? 'bg-[#F8FAFC] border border-[#CBD5E1] hover:bg-[#F1F5F9] text-[#0F172A]'
                                          : 'bg-[#2E2E3A] hover:bg-[#3A3A48] text-white'
                                      }`}
                                    >
                                      {playingPreviewAudioId === sfx.id ? '■ Dừng' : 'Nghe thử'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isSfxSelected && selectedResourceIds.length > 1) {
                                          handlePushResourceIdsToTimeline(selectedResourceIds);
                                        } else {
                                          handleAddSynthesizedSfx(
                                            sfx.id,
                                            sfx.label,
                                            sfx.durationSec,
                                            sfx.mediaUrl
                                          );
                                        }
                                      }}
                                      className="px-2 py-1 text-[10px] font-semibold bg-[#00CAE0] text-black rounded cursor-pointer"
                                    >
                                      + Thêm
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          )}
                              </>
                            );
                          })()}
                        </>
                      )}
                    </div>
                  )}

                  {/* TAB 3: TEXT, AUTO CAPTIONS & SUBTITLES (.SRT) (Supports 2D Marquee Selection) */}
                  {topLeftCategory === 'text' && (
                    <div ref={leftPanelScrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                      <div data-no-marquee="true" className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          draggable={true}
                          onDragStart={(e) => {
                            const payload: TimelineDragPayload = {
                              kind: 'text',
                              name: 'Văn bản mặc định',
                              duration: 4.5,
                              subtitleText: 'Nhập văn bản mới...',
                              fontFamily: quickTextFontFamily,
                              textBold: quickTextBold,
                              textItalic: quickTextItalic,
                              textShadow: quickTextShadow,
                              textColor: quickTextColor,
                            };
                            writeTimelineDragPayload(e, payload);
                          }}
                          onClick={() => {
                            const newId = `txt-${Date.now()}`;
                            const startAt = Number(playheadSec.toFixed(2));
                            const allocatedTrack = allocateNonOverlappingTextTrackIndex(
                              clipsRef.current,
                              startAt,
                              4.5,
                              2
                            );
                            const newClip: TimelineClip = {
                              id: newId,
                              name: 'Phụ đề mới',
                              filePath: '',
                              trackIndex: allocatedTrack,
                              startTime: startAt,
                              duration: 4.5,
                              sourceIn: 0,
                              speed: 1,
                              volume: 100,
                              opacity: quickTextOpacity,
                              flipH: false,
                              cropRatio: 1,
                              subtitleText: 'Nhập phụ đề tại đây...',
                              fontFamily: quickTextFontFamily,
                              fontSize: Math.max(
                                18,
                                quickTextFontSize || resolveDefaultTextFontSizeByAspectRatio(aspectRatio)
                              ),
                              textColor: quickTextColor,
                              textStrokeColor: quickTextStrokeColor,
                              textStrokeWidth: quickTextStrokeWidth,
                              textBgColor: quickTextBgColor,
                              textBgOpacity: quickTextBgOpacity,
                              textAlign: quickTextAlign,
                              textBold: quickTextBold,
                              textItalic: quickTextItalic,
                              textUnderline: quickTextUnderline,
                              textShadow: quickTextShadow,
                              textShadowColor: quickTextShadowColor,
                              colorHex: '#A45A49',
                            };
                            ensureTracksForClips([newClip]);
                            commitClips((prev) => {
                              const safeTrack = allocateNonOverlappingTextTrackIndex(prev, startAt, 4.5, 2);
                              return [...prev, safeTrack === newClip.trackIndex ? newClip : { ...newClip, trackIndex: safeTrack }];
                            });
                            setSelectedClipId(newId);
                            setSelectedClipIds([newId]);
                            setInspectorMode('clip');
                          }}
                          className="py-2 px-2 bg-[#00CAE0] text-black font-semibold rounded flex items-center justify-center gap-1 cursor-grab active:cursor-grabbing"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Thêm / Kéo thả chữ</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => srtInputRef.current?.click()}
                          className="py-2 px-2 bg-[#25252E] hover:bg-[#30303C] text-white border border-[#383846] font-medium rounded flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#00CAE0]" />
                        <span>Nhập file .SRT</span>
                        </button>
                      </div>

                      {/* Inline Font, Color, Style & Speech Bubble Customizer */}
                      {(() => {
                        const activeTextClip = clips.find(
                          (c) =>
                            c.id === selectedClipId &&
                            (isTextTimelineTrackIndex(c.trackIndex) || Boolean(c.subtitleText))
                        );

                        const applyDraftOrSelectedTextPatch = (patch: Partial<TimelineClip>) => {
                          if (patch.fontFamily) {
                            void ensureStudioFontsLoaded([patch.fontFamily]);
                            setQuickTextFontFamily(patch.fontFamily);
                          }
                          if (patch.fontSize !== undefined) setQuickTextFontSize(patch.fontSize);
                          if (patch.textBold !== undefined) setQuickTextBold(Boolean(patch.textBold));
                          if (patch.textItalic !== undefined) setQuickTextItalic(Boolean(patch.textItalic));
                          if (patch.textUnderline !== undefined) setQuickTextUnderline(Boolean(patch.textUnderline));
                          if (patch.textShadow !== undefined) setQuickTextShadow(Boolean(patch.textShadow));
                          if (patch.textShadowColor !== undefined) setQuickTextShadowColor(patch.textShadowColor);
                          if (patch.textColor !== undefined) setQuickTextColor(patch.textColor);
                          if (patch.textStrokeColor !== undefined) setQuickTextStrokeColor(patch.textStrokeColor);
                          if (patch.textStrokeWidth !== undefined) setQuickTextStrokeWidth(patch.textStrokeWidth);
                          if (patch.opacity !== undefined) setQuickTextOpacity(patch.opacity);
                          if (patch.textBgColor !== undefined) setQuickTextBgColor(patch.textBgColor);
                          if (patch.textBgOpacity !== undefined) setQuickTextBgOpacity(patch.textBgOpacity);
                          if (patch.textAlign !== undefined) setQuickTextAlign(patch.textAlign);
                          if (!activeTextClip) {
                            // Never auto-create a text clip when user only adjusts style controls
                            return;
                          }
                          commitClips((prev) =>
                            prev.map((c) =>
                              c.id === activeTextClip.id ? { ...c, ...patch } : c
                            )
                          );
                          setSelectedClipId(activeTextClip.id);
                          setSelectedClipIds([activeTextClip.id]);
                          setInspectorMode('clip');
                        };

                        const applyOrCreateTextPatch = (patch: Partial<TimelineClip>, fallbackText?: string) => {
                          if (patch.fontFamily) {
                            void ensureStudioFontsLoaded([patch.fontFamily]);
                          }
                          if (patch.textColor !== undefined) setQuickTextColor(patch.textColor);
                          if (patch.textStrokeColor !== undefined) setQuickTextStrokeColor(patch.textStrokeColor);
                          if (patch.textStrokeWidth !== undefined) setQuickTextStrokeWidth(patch.textStrokeWidth);
                          if (patch.textBgColor !== undefined) setQuickTextBgColor(patch.textBgColor);
                          if (patch.textBgOpacity !== undefined) setQuickTextBgOpacity(patch.textBgOpacity);
                          if (patch.textShadow !== undefined) setQuickTextShadow(Boolean(patch.textShadow));
                          if (patch.textShadowColor !== undefined) setQuickTextShadowColor(patch.textShadowColor);
                          if (patch.textBold !== undefined) setQuickTextBold(Boolean(patch.textBold));
                          if (activeTextClip) {
                            const boostedPatch =
                              patch.fontSize && (activeTextClip.fontSize ?? 28) < patch.fontSize
                                ? patch
                                : { ...patch };
                            commitClips((prev) =>
                              prev.map((c) =>
                                c.id === activeTextClip.id ? { ...c, ...boostedPatch } : c
                              )
                            );
                            setSelectedClipId(activeTextClip.id);
                            setSelectedClipIds([activeTextClip.id]);
                            setInspectorMode('clip');
                          } else {
                            const newId = `txt-${Date.now()}`;
                            const startAt = Number(playheadSec.toFixed(2));
                            const allocatedTrack = allocateNonOverlappingTextTrackIndex(
                              clipsRef.current,
                              startAt,
                              4.0,
                              2
                            );
                            const defaultBaseSize = Math.max(
                              28,
                              quickTextFontSize || resolveDefaultTextFontSizeByAspectRatio(aspectRatio)
                            );
                            const newClip: TimelineClip = {
                              id: newId,
                              name: fallbackText || 'Văn bản mới',
                              filePath: '',
                              trackIndex: allocatedTrack,
                              startTime: startAt,
                              duration: 4.0,
                              sourceIn: 0,
                              speed: 1,
                              volume: 0,
                              opacity: quickTextOpacity,
                              flipH: false,
                              cropRatio: 1,
                              subtitleText: fallbackText || 'Nhập chữ của bạn...',
                              fontFamily: quickTextFontFamily,
                              fontSize: patch.fontSize ?? defaultBaseSize,
                              textColor: quickTextColor,
                              textStrokeColor: quickTextStrokeColor,
                              textStrokeWidth: quickTextStrokeWidth,
                              textBgColor: quickTextBgColor,
                              textBgOpacity: quickTextBgOpacity,
                              textAlign: quickTextAlign,
                              textBold: quickTextBold,
                              textItalic: quickTextItalic,
                              textUnderline: quickTextUnderline,
                              textShadow: quickTextShadow,
                              textShadowColor: quickTextShadowColor,
                              colorHex: '#A45A49',
                              ...patch,
                            };
                            ensureTracksForClips([newClip]);
                            commitClips((prev) => {
                              const safeTrack = allocateNonOverlappingTextTrackIndex(prev, startAt, 4.0, 2);
                              return [...prev, safeTrack === newClip.trackIndex ? newClip : { ...newClip, trackIndex: safeTrack }];
                            });
                            setSelectedClipId(newId);
                            setSelectedClipIds([newId]);
                            setInspectorMode('clip');
                          }
                        };

                        const effectiveFont = activeTextClip?.fontFamily || quickTextFontFamily;
                        const effectiveFontSize = activeTextClip?.fontSize ?? quickTextFontSize;
                        const effectiveOpacity = activeTextClip?.opacity ?? quickTextOpacity;
                        const effectiveBold = activeTextClip ? Boolean(activeTextClip.textBold) : quickTextBold;
                        const effectiveItalic = activeTextClip ? Boolean(activeTextClip.textItalic) : quickTextItalic;
                        const effectiveUnderline = activeTextClip ? Boolean(activeTextClip.textUnderline) : quickTextUnderline;
                        const effectiveShadow = activeTextClip ? activeTextClip.textShadow !== false : quickTextShadow;
                        const effectiveShadowColor = activeTextClip?.textShadowColor || quickTextShadowColor;
                        const effectiveColor = (activeTextClip?.textColor || quickTextColor).toUpperCase();
                        const effectiveStrokeColor = activeTextClip?.textStrokeColor ?? quickTextStrokeColor;
                        const effectiveStrokeWidth = activeTextClip?.textStrokeWidth ?? quickTextStrokeWidth;
                        const effectiveBgColor = activeTextClip?.textBgColor ?? quickTextBgColor;
                        const effectiveBgOpacity = activeTextClip?.textBgOpacity ?? quickTextBgOpacity;
                        const effectiveAlign = activeTextClip?.textAlign || quickTextAlign;

                        return (
                          <div
                            data-no-marquee="true"
                            className={`p-2.5 rounded-lg border space-y-2.5 ${
                              themeMode === 'light'
                                ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                                : 'bg-[#1A1B23] border-[#2D303D]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-[#00CAE0]">
                                Bộ chỉnh Chữ &amp; Kiểu dáng Chuẩn
                              </span>
                              <span className="text-[10px] text-[#71717A] font-mono truncate max-w-28">
                                {activeTextClip ? activeTextClip.name : 'Cài đặt mặc định'}
                              </span>
                            </div>

                            {/* Live Font Preview + 27-Font Selector */}
                            <div className="space-y-1.5">
                              <div
                                data-keep-dark="true"
                                className="px-2.5 py-2 rounded bg-[#101218] border border-[#2B2E3C] text-center overflow-hidden"
                              >
                                <span
                                  style={{
                                    fontFamily: effectiveFont,
                                    fontWeight: effectiveBold ? 800 : 500,
                                    fontStyle: effectiveItalic ? 'italic' : 'normal',
                                    textDecoration: effectiveUnderline ? 'underline' : 'none',
                                    color: effectiveColor,
                                    opacity: effectiveOpacity / 100,
                                    textShadow: [
                                      effectiveStrokeWidth > 0 && effectiveStrokeColor !== 'transparent'
                                        ? `0 0 1px ${effectiveStrokeColor}, 1px 0 0 ${effectiveStrokeColor}, -1px 0 0 ${effectiveStrokeColor}, 0 1px 0 ${effectiveStrokeColor}, 0 -1px 0 ${effectiveStrokeColor}`
                                        : '',
                                      effectiveShadow ? `0 2px 5px ${effectiveShadowColor}` : '',
                                    ]
                                      .filter(Boolean)
                                      .join(', ') || undefined,
                                    backgroundColor:
                                      effectiveBgColor && effectiveBgColor !== 'transparent'
                                        ? effectiveBgColor
                                        : 'transparent',
                                    WebkitFontSmoothing: 'antialiased',
                                  }}
                                  className="inline-block px-2 py-0.5 rounded text-[16px] leading-snug tracking-normal truncate max-w-full"
                                >
                                  TDOCUT · Mẫu chữ Tiếng Việt Aa
                                </span>
                              </div>
                              <select
                                aria-label="Chọn phông chữ nhanh"
                                value={effectiveFont}
                                onChange={(e) => applyDraftOrSelectedTextPatch({ fontFamily: e.target.value })}
                                style={{ fontFamily: effectiveFont }}
                                className={`w-full border rounded px-2 py-1.5 text-[11px] font-medium cursor-pointer ${
                                  themeMode === 'light'
                                    ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                    : 'bg-[#111218] border-[#303341] text-white'
                                }`}
                              >
                                {STUDIO_FONT_CATALOG.map((f) => (
                                  <option key={f.id} value={f.cssFamily} style={{ fontFamily: f.cssFamily }}>
                                    {f.label} — {f.tag}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Format Toggles + Alignment Row */}
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => applyDraftOrSelectedTextPatch({ textBold: !effectiveBold })}
                                  className={`px-2 py-1 rounded border text-[11px] font-bold cursor-pointer ${
                                    effectiveBold
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                      : themeMode === 'light'
                                      ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                      : 'bg-[#111218] border-[#303341] text-[#A1A1AA]'
                                  }`}
                                  title="In đậm (Bold)"
                                >
                                  B
                                </button>
                                <button
                                  type="button"
                                  onClick={() => applyDraftOrSelectedTextPatch({ textItalic: !effectiveItalic })}
                                  className={`px-2 py-1 rounded border text-[11px] italic font-serif cursor-pointer ${
                                    effectiveItalic
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                      : themeMode === 'light'
                                      ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                      : 'bg-[#111218] border-[#303341] text-[#A1A1AA]'
                                  }`}
                                  title="In nghiêng (Italic)"
                                >
                                  I
                                </button>
                                <button
                                  type="button"
                                  onClick={() => applyDraftOrSelectedTextPatch({ textUnderline: !effectiveUnderline })}
                                  className={`px-2 py-1 rounded border text-[11px] underline cursor-pointer ${
                                    effectiveUnderline
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                      : themeMode === 'light'
                                      ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                      : 'bg-[#111218] border-[#303341] text-[#A1A1AA]'
                                  }`}
                                  title="Gạch chân (Underline)"
                                >
                                  U
                                </button>
                                <button
                                  type="button"
                                  onClick={() => applyDraftOrSelectedTextPatch({ textShadow: !effectiveShadow })}
                                  className={`px-2 py-1 rounded border text-[10px] font-semibold cursor-pointer ${
                                    effectiveShadow
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                      : themeMode === 'light'
                                      ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                      : 'bg-[#111218] border-[#303341] text-[#A1A1AA]'
                                  }`}
                                  title="Đổ bóng chữ"
                                >
                                  S
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5">
                                {(
                                  [
                                    { id: 'left', label: 'Trái', text: '⫷' },
                                    { id: 'center', label: 'Giữa', text: '≡' },
                                    { id: 'right', label: 'Phải', text: '⫸' },
                                  ] as const
                                ).map((al) => (
                                  <button
                                    key={al.id}
                                    type="button"
                                    title={`Căn ${al.label}`}
                                    onClick={() => applyDraftOrSelectedTextPatch({ textAlign: al.id })}
                                    className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer ${
                                      effectiveAlign === al.id
                                        ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                        : themeMode === 'light'
                                        ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                        : 'bg-[#111218] border-[#303341] text-[#A1A1AA]'
                                    }`}
                                  >
                                    {al.text}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Size & Opacity Sliders */}
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-[#9CA3AF] w-14 shrink-0">Cỡ chữ</span>
                                <input
                                  type="range"
                                  min={14}
                                  max={120}
                                  value={effectiveFontSize}
                                  onChange={(e) => applyDraftOrSelectedTextPatch({ fontSize: Number(e.target.value) })}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1 cursor-pointer"
                                />
                                <span className="text-[10px] font-mono text-[#00CAE0] w-9 text-right">
                                  {effectiveFontSize}px
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-[#9CA3AF] w-14 shrink-0">Độ mờ</span>
                                <input
                                  type="range"
                                  min={5}
                                  max={100}
                                  value={effectiveOpacity}
                                  onChange={(e) => applyDraftOrSelectedTextPatch({ opacity: Number(e.target.value) })}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1 cursor-pointer"
                                />
                                <span className="text-[10px] font-mono text-[#00CAE0] w-9 text-right">
                                  {effectiveOpacity}%
                                </span>
                              </div>
                            </div>

                            {/* Text Color Swatches + Custom Color Picker */}
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] text-[#9CA3AF] shrink-0">Màu chữ:</span>
                              <div className="flex items-center gap-1 flex-wrap flex-1">
                                {TEXT_COLOR_SWATCHES.map((hex) => (
                                  <button
                                    key={hex}
                                    type="button"
                                    aria-label={`Chọn màu chữ ${hex}`}
                                    onClick={() => applyDraftOrSelectedTextPatch({ textColor: hex })}
                                    style={{ backgroundColor: hex }}
                                    className={`w-4 h-4 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                                      effectiveColor === hex
                                        ? 'border-[#00CAE0] ring-2 ring-[#00CAE0]/40'
                                        : 'border-white/25'
                                    }`}
                                  />
                                ))}
                                <input
                                  type="color"
                                  aria-label="Chọn màu chữ tùy chỉnh"
                                  value={/^#[0-9a-fA-F]{6}$/.test(effectiveColor) ? effectiveColor : '#FFFFFF'}
                                  onChange={(e) => applyDraftOrSelectedTextPatch({ textColor: e.target.value.toUpperCase() })}
                                  className="w-5 h-4 p-0 border-0 bg-transparent cursor-pointer"
                                  title="Chọn bảng màu chữ tự do"
                                />
                              </div>
                            </div>

                            {/* Outline (Viền chữ) Color + Width + Background Opacity */}
                            <div className="grid grid-cols-2 gap-2 pt-0.5">
                              <div className="p-1.5 rounded bg-[#121319] border border-[#2B2E3C] space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-[#9CA3AF]">Viền chữ</span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        applyDraftOrSelectedTextPatch({
                                          textStrokeWidth: effectiveStrokeWidth > 0 ? 0 : 3,
                                          textStrokeColor: effectiveStrokeWidth > 0 ? 'transparent' : '#000000',
                                        })
                                      }
                                      className={`px-1 py-0.2 rounded text-[9px] cursor-pointer ${
                                        effectiveStrokeWidth === 0 ? 'bg-rose-500/20 text-rose-300' : 'bg-[#252836] text-[#94A3B8]'
                                      }`}
                                    >
                                      {effectiveStrokeWidth === 0 ? 'Tắt' : 'Bật'}
                                    </button>
                                    <input
                                      type="color"
                                      aria-label="Màu viền chữ"
                                      value={/^#[0-9a-fA-F]{6}$/.test(effectiveStrokeColor) ? effectiveStrokeColor : '#000000'}
                                      onChange={(e) =>
                                        applyDraftOrSelectedTextPatch({
                                          textStrokeColor: e.target.value,
                                          textStrokeWidth: Math.max(1, effectiveStrokeWidth),
                                        })
                                      }
                                      className="w-5 h-4 bg-transparent cursor-pointer"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="range"
                                    min={0}
                                    max={16}
                                    step={0.5}
                                    value={effectiveStrokeWidth}
                                    onChange={(e) =>
                                      applyDraftOrSelectedTextPatch({
                                        textStrokeWidth: Number(e.target.value),
                                        textStrokeColor:
                                          Number(e.target.value) === 0
                                            ? 'transparent'
                                            : effectiveStrokeColor === 'transparent'
                                            ? '#000000'
                                            : effectiveStrokeColor,
                                      })
                                    }
                                    className="flex-1 min-w-0 accent-[#00CAE0] h-1 cursor-pointer"
                                  />
                                  <span className="text-[9.5px] font-mono text-[#00CAE0] w-7 text-right">
                                    {effectiveStrokeWidth}
                                  </span>
                                </div>
                              </div>

                              <div className="p-1.5 rounded bg-[#121319] border border-[#2B2E3C] space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-[#9CA3AF]">Nền hộp</span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        applyDraftOrSelectedTextPatch({
                                          textBgColor: effectiveBgColor && effectiveBgColor !== 'transparent' ? '' : '#0F172A',
                                        })
                                      }
                                      className={`px-1 py-0.2 rounded text-[9px] cursor-pointer ${
                                        !effectiveBgColor || effectiveBgColor === 'transparent'
                                          ? 'bg-rose-500/20 text-rose-300'
                                          : 'bg-[#252836] text-[#94A3B8]'
                                      }`}
                                    >
                                      {!effectiveBgColor || effectiveBgColor === 'transparent' ? 'Tắt' : 'Bật'}
                                    </button>
                                    <input
                                      type="color"
                                      aria-label="Màu nền chữ"
                                      value={/^#[0-9a-fA-F]{6}$/.test(effectiveBgColor) ? effectiveBgColor : '#0F172A'}
                                      onChange={(e) =>
                                        applyDraftOrSelectedTextPatch({ textBgColor: e.target.value })
                                      }
                                      className="w-5 h-4 bg-transparent cursor-pointer"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={effectiveBgOpacity}
                                    onChange={(e) =>
                                      applyDraftOrSelectedTextPatch({
                                        textBgOpacity: Number(e.target.value),
                                        textBgColor:
                                          effectiveBgColor && effectiveBgColor !== 'transparent'
                                            ? effectiveBgColor
                                            : '#0F172A',
                                      })
                                    }
                                    className="flex-1 min-w-0 accent-[#00CAE0] h-1 cursor-pointer"
                                  />
                                  <span className="text-[9.5px] font-mono text-[#00CAE0] w-8 text-right">
                                    {effectiveBgOpacity}%
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Quick Aa Presets (Text Color + Border Outline Visible on Aa) */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="text-[10.5px] font-semibold text-[#D4D4D8]">
                                  Mẫu chữ nhanh (Màu &amp; Viền sẵn):
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1.5">
                                {TEXT_QUICK_STYLE_PRESETS.map((st) => {
                                  const hasOutline = st.textStrokeWidth > 0 && st.textStrokeColor !== 'transparent';
                                  const isMatch =
                                    effectiveColor === st.textColor.toUpperCase() &&
                                    (effectiveStrokeColor || '').toUpperCase() === st.textStrokeColor.toUpperCase() &&
                                    (effectiveBgColor || '') === (st.textBgColor || '');
                                  return (
                                    <button
                                      key={st.id}
                                      type="button"
                                      data-keep-dark="true"
                                      title={st.labelVi}
                                      onClick={() =>
                                        applyOrCreateTextPatch({
                                          textColor: st.textColor,
                                          textStrokeColor: st.textStrokeColor,
                                          textStrokeWidth: st.textStrokeWidth,
                                          textShadow: st.textShadow,
                                          textShadowColor: st.textShadowColor,
                                          textBgColor: st.textBgColor,
                                          textBgOpacity: st.textBgOpacity,
                                          textBold: st.textBold,
                                        })
                                      }
                                      className={`py-1.5 px-1 rounded-md border bg-[#121319] flex items-center justify-center cursor-pointer transition-all hover:scale-[1.03] ${
                                        isMatch ? 'border-[#00CAE0] ring-1 ring-[#00CAE0]/50' : 'border-[#2C2F3D] hover:border-[#00CAE0]/60'
                                      }`}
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
                                          textShadow: st.textShadow
                                            ? `0 1px 4px ${st.textShadowColor}`
                                            : undefined,
                                        }}
                                        className="text-[14px] leading-none px-1.5 py-0.5 rounded"
                                      >
                                        Aa
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Speech Bubbles Grid */}
                            <div className="space-y-1">
                              <div className="text-[10.5px] text-[#9CA3AF]">Hiệu ứng Bong bóng (Bubbles):</div>
                              <div className="grid grid-cols-4 gap-1">
                                {TEXT_BUBBLE_PRESETS.map((b) => (
                                  <button
                                    key={b.id}
                                    type="button"
                                    onClick={() =>
                                      applyOrCreateTextPatch(
                                        {
                                          textBgColor: b.textBgColor,
                                          textBgOpacity: 100,
                                          textColor: b.textColor,
                                          textStrokeColor: b.textStrokeColor,
                                          textStrokeWidth: b.textStrokeWidth,
                                        },
                                        b.labelVi
                                      )
                                    }
                                    title={b.labelVi}
                                    style={{
                                      backgroundColor: b.textBgColor || '#14151C',
                                      color: b.textColor,
                                      borderColor:
                                        (activeTextClip?.textBgColor || '') === b.textBgColor
                                          ? '#00CAE0'
                                          : b.previewBorder,
                                      WebkitTextStroke:
                                        b.textStrokeWidth > 0 && b.textStrokeColor !== 'transparent'
                                          ? `1px ${b.textStrokeColor}`
                                          : undefined,
                                      paintOrder: 'stroke fill',
                                    }}
                                    className="px-1.5 py-1 rounded border text-[11px] font-extrabold truncate cursor-pointer text-center"
                                  >
                                    Aa
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Typography Styles Showcase */}
                            <div className="space-y-1">
                              <div className="text-[10.5px] text-[#9CA3AF]">Kiểu chữ nghệ thuật:</div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {TEXT_TYPOGRAPHY_STYLES.map((st) => (
                                  <button
                                    key={st.id}
                                    type="button"
                                    data-keep-dark="true"
                                    onClick={() => applyOrCreateTextPatch(st.patch, st.sampleText)}
                                    className="p-1.5 rounded border border-[#2C2F3D] hover:border-[#00CAE0] bg-[#121319] text-center cursor-pointer transition-colors"
                                  >
                                    <div
                                      style={{
                                        fontFamily: st.patch.fontFamily,
                                        color: st.patch.textColor,
                                        backgroundColor: st.patch.textBgColor || 'transparent',
                                        WebkitTextStroke:
                                          st.patch.textStrokeWidth && st.patch.textStrokeColor
                                            ? `1px ${st.patch.textStrokeColor}`
                                            : undefined,
                                        paintOrder: 'stroke fill',
                                        textShadow: st.patch.textShadowColor
                                          ? `0 1px 4px ${st.patch.textShadowColor}`
                                          : undefined,
                                      }}
                                      className="text-[11px] font-bold truncate px-1 rounded"
                                    >
                                      {st.sampleText}
                                    </div>
                                    <div className="text-[9px] text-[#71717A] truncate mt-0.5">
                                      {st.labelVi}
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {subCategoryFilter === 'templates'
                            ? 'Mẫu Chữ Viral & Tiêu Đề Kênh (8 mẫu)'
                            : subCategoryFilter === 'bubbles'
                            ? 'Bong Bóng Chữ & Hộp Thoại Mạng Xã Hội (6 mẫu)'
                            : subCategoryFilter === 'effects'
                            ? 'Chữ Nghệ Thuật 3D, Neon & Karaoke (4 mẫu)'
                            : 'Kho Mẫu Chữ, Bong Bóng & Tiêu Đề (18 mẫu)'}
                        </span>
                        <button
                          type="button"
                          onClick={handleSelectAllCurrentResources}
                          className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                        >
                          Chọn tất cả
                        </button>
                      </div>

                      {/* Draggable & Marquee-Selectable Text Templates */}
                      <div className="grid grid-cols-2 gap-2">
                        {TEXT_TEMPLATE_ITEMS.filter(
                          (tpl) =>
                            subCategoryFilter === 'all' ||
                            subCategoryFilter === 'srt' ||
                            tpl.subCat === subCategoryFilter
                        ).map((tpl) => {
                          const isTplSelected = selectedResourceIds.includes(tpl.id);
                          return (
                            <div
                              key={tpl.id}
                              data-resource-id={tpl.id}
                              draggable={true}
                              onDragStart={(e) => {
                                const activeIds = isTplSelected ? selectedResourceIds : [tpl.id];
                                const batchPayloads: TimelineDragPayload[] =
                                  TEXT_TEMPLATE_ITEMS.filter((t) => activeIds.includes(t.id)).map(
                                    (t) => ({
                                      kind: 'text',
                                      name: t.label,
                                      duration: 4.0,
                                      subtitleText: t.text,
                                      fontFamily: t.fontFamily,
                                      fontSize: t.fontSize,
                                      textColor: t.color,
                                      textStrokeColor: t.stroke,
                                      textStrokeWidth: t.textStrokeWidth,
                                      textBold: t.textBold,
                                      textItalic: t.textItalic,
                                      textShadowColor: t.textShadowColor,
                                      textBgColor: t.textBgColor,
                                    })
                                  );
                                const payload: TimelineDragPayload = {
                                  kind: 'text',
                                  name: tpl.label,
                                  duration: 4.0,
                                  subtitleText: tpl.text,
                                  fontFamily: tpl.fontFamily,
                                  fontSize: tpl.fontSize,
                                  textColor: tpl.color,
                                  textStrokeColor: tpl.stroke,
                                  textStrokeWidth: tpl.textStrokeWidth,
                                  textBold: tpl.textBold,
                                  textItalic: tpl.textItalic,
                                  textShadowColor: tpl.textShadowColor,
                                  textBgColor: tpl.textBgColor,
                                  batchItems:
                                    batchPayloads.length > 1 ? batchPayloads : undefined,
                                };
                                writeTimelineDragPayload(e, payload);
                              }}
                              onClick={(e) => {
                                if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                  setSelectedResourceIds((prev) =>
                                    prev.includes(tpl.id)
                                      ? prev.filter((id) => id !== tpl.id)
                                      : [...prev, tpl.id]
                                  );
                                  return;
                                }
                                setSelectedResourceIds([tpl.id]);
                              }}
                              onDoubleClick={() => {
                                const idsToPush =
                                  isTplSelected && selectedResourceIds.length > 1
                                    ? selectedResourceIds
                                    : [tpl.id];
                                handlePushResourceIdsToTimeline(idsToPush);
                              }}
                              className={`relative p-2.5 rounded cursor-grab active:cursor-grabbing transition-all ${
                                isTplSelected
                                  ? 'bg-[#00CAE0]/15 border-2 border-[#00CAE0] shadow-sm'
                                  : 'bg-[#22222A] hover:border-[#00CAE0] border border-[#30303C]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-[#26272E] text-[#00CAE0]">
                                  {tpl.badge}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handlePushResourceIdsToTimeline([tpl.id]);
                                  }}
                                  className="px-1.5 py-0.5 text-[9px] font-bold bg-[#00CAE0] text-[#071013] rounded cursor-pointer"
                                >
                                  + Thêm
                                </button>
                              </div>
                              <div className="font-semibold text-white text-[11px] leading-snug line-clamp-2">
                                {tpl.label}
                              </div>
                              <div className="text-[10px] text-[#00CAE0] truncate mt-0.5">
                                &ldquo;{tpl.text}&rdquo;
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Text-to-Audio (Chuyển văn bản thành giọng nói) */}
                      <div
                        data-no-marquee="true"
                        className={`p-2.5 border rounded space-y-2 ${
                          themeMode === 'light'
                            ? 'bg-[#F8FAFC] border-[#CBD5E1]'
                            : 'bg-[#22222A] border-[#32323E]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#00CAE0]">
                            Chuyển văn bản thành giọng nói (Dubbing)
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setTtsSourceTrack('primary')}
                            className={`py-1 px-2 rounded border font-semibold cursor-pointer ${
                              ttsSourceTrack === 'primary'
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                : 'bg-[#141418] border-[#32323C] text-[#A1A1AA]'
                            }`}
                          >
                            1. Phụ đề gốc
                          </button>
                          <button
                            type="button"
                            onClick={() => setTtsSourceTrack('bilingual')}
                            className={`py-1 px-2 rounded border font-semibold cursor-pointer ${
                              ttsSourceTrack === 'bilingual'
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#475569]'
                                : 'bg-[#141418] border-[#32323C] text-[#A1A1AA]'
                            }`}
                          >
                            2. Phụ đề song ngữ
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <select
                            value={ttsLang}
                            onChange={(e) => setTtsLang(e.target.value)}
                            className={`px-2 py-1 border rounded outline-none ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#141418] border-[#32323C] text-white'
                            }`}
                          >
                            {WHISPER_243_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
                              <option key={`pc-tts-l-${l.code}`} value={l.code}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                          <select
                            value={ttsGender}
                            onChange={(e) => {
                              const g = e.target.value as 'all' | 'male' | 'female';
                              setTtsGender(g);
                              const firstMatch = TTS_VOICE_PRESETS.find((p) => g === 'all' || p.gender === g);
                              if (firstMatch) setTtsPresetId(firstMatch.id);
                            }}
                            className={`px-2 py-1 border rounded outline-none ${
                              themeMode === 'light'
                                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                : 'bg-[#141418] border-[#32323C] text-white'
                            }`}
                          >
                            <option value="all">Tất cả giới tính</option>
                            <option value="female">Giọng Nữ</option>
                            <option value="male">Giọng Nam</option>
                          </select>
                        </div>
                        <select
                          value={ttsPresetId}
                          onChange={(e) => setTtsPresetId(e.target.value)}
                          className={`w-full px-2 py-1 border rounded text-[11px] outline-none ${
                            themeMode === 'light'
                              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                              : 'bg-[#141418] border-[#32323C] text-white'
                          }`}
                        >
                          {TTS_VOICE_PRESETS.filter((p) => ttsGender === 'all' || p.gender === ttsGender).map((p) => (
                            <option key={`pc-vp-${p.id}`} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Chế độ khớp tốc độ giọng đọc"
                          value={ttsSyncMode}
                          onChange={(e) => setTtsSyncMode(e.target.value as DubbingSyncMode)}
                          className={`w-full px-2 py-1 border rounded text-[11px] outline-none ${
                            themeMode === 'light'
                              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                              : 'bg-[#141418] border-[#32323C] text-white'
                          }`}
                        >
                          <option value="fit">Khớp theo chữ & Không chồng câu (Tự chỉnh tốc độ)</option>
                          <option value="natural">Tốc độ gốc (1.0x)</option>
                        </select>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={isGeneratingTts}
                            onClick={handleRunBatchTts}
                            className="col-span-2 py-1.5 bg-[#00CAE0] disabled:opacity-60 hover:bg-[#00D8EE] text-[#090D12] font-bold rounded transition-colors cursor-pointer"
                          >
                            {isGeneratingTts
                              ? ttsProgress.total > 0
                                ? `Đang tạo (${ttsProgress.done}/${ttsProgress.total})...`
                                : 'Đang tạo âm thanh...'
                              : 'Tạo giọng nói lên Timeline'}
                          </button>
                          <button
                            type="button"
                            onClick={handleStopBatchTts}
                            className={`py-1.5 border font-semibold rounded cursor-pointer ${
                              themeMode === 'light'
                                ? 'bg-white hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                                : 'bg-[#141418] hover:bg-[#2A2B34] text-white border-[#32323C]'
                            }`}
                          >
                            Dừng
                          </button>
                        </div>
                      </div>

                      {activeSubtitleClip ? (
                        <div
                          data-no-marquee="true"
                          className="p-2.5 bg-[#22222A] border border-[#32323E] rounded space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#00CAE0]">
                              Chỉnh sửa Phụ đề đang hiển thị
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleSpeakSubtitleTts(activeSubtitleClip.subtitleText || '')
                              }
                              className="px-2 py-0.5 text-[10px] font-semibold bg-[#00CAE0] text-black rounded cursor-pointer"
                            >
                              🔊 Đọc TTS
                            </button>
                          </div>
                          <input
                            type="text"
                            value={activeSubtitleClip.subtitleText || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              commitClips((prev) =>
                                prev.map((c) =>
                                  c.id === activeSubtitleClip.id
                                    ? { ...c, subtitleText: val, name: val || 'Sub' }
                                    : c
                                ),
                                `clip:${activeSubtitleClip.id}:subtitleText`
                              );
                            }}
                            aria-label="Nội dung phụ đề"
                            data-pc-text-editor="true"
                            className="w-full px-2.5 py-1.5 bg-[#121216] border border-[#343440] rounded text-white"
                          />

                          <div className="grid grid-cols-3 gap-2 items-center">
                            <div>
                              <span className="block text-[10px] text-[#9CA3AF] mb-1">
                                Cỡ chữ:
                              </span>
                              <input
                                type="number"
                                min={14}
                                max={72}
                                value={activeSubtitleClip.fontSize || 28}
                                onChange={(e) => {
                                  const sz = Number(e.target.value);
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === activeSubtitleClip.id
                                        ? { ...c, fontSize: sz }
                                        : c
                                    ),
                                    `clip:${activeSubtitleClip.id}:fontSize`
                                  );
                                }}
                                className="w-full px-2 py-1 bg-[#121216] border border-[#343440] rounded text-white font-mono"
                              />
                            </div>
                            <div>
                              <span className="block text-[10px] text-[#9CA3AF] mb-1">
                                Màu chữ:
                              </span>
                              <input
                                type="color"
                                value={activeSubtitleClip.textColor || '#FFFFFF'}
                                onChange={(e) => {
                                  const col = e.target.value;
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === activeSubtitleClip.id
                                        ? { ...c, textColor: col }
                                        : c
                                    ),
                                    `clip:${activeSubtitleClip.id}:textColor`
                                  );
                                }}
                                className="w-full h-7 bg-[#121216] border border-[#343440] rounded cursor-pointer"
                              />
                            </div>
                            <div>
                              <span className="block text-[10px] text-[#9CA3AF] mb-1">
                                Uốn cong chữ:
                              </span>
                              <input
                                type="number"
                                min={-180}
                                max={180}
                                value={activeSubtitleClip.textCurveDeg || 0}
                                onChange={(e) => {
                                  const deg = Number(e.target.value);
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === activeSubtitleClip.id
                                        ? { ...c, textCurveDeg: deg }
                                        : c
                                    ),
                                    `clip:${activeSubtitleClip.id}:textCurveDeg`
                                  );
                                }}
                                className="w-full px-2 py-1 bg-[#121216] border border-[#343440] rounded text-white font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[#9CA3AF] text-[11px]">
                          Di chuyển Playhead vào thanh phụ đề màu cam trên Track TI để sửa nội dung trực tiếp.
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 4: STICKERS (Kho Nhãn dán khổng lồ: Mặt biểu cảm, Cờ tất cả các nước trên thế giới, Emoji, CTA, Neon) */}
                  {topLeftCategory === 'stickers' && (
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                      <div data-no-marquee="true" className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            {subCategoryFilter === 'cta'
                              ? `Nút Subscribe, Like & Kêu Gọi Hành Động (${STICKER_CATALOG_ITEMS.filter((s) => s.cat === 'cta').length} mẫu)`
                              : subCategoryFilter === 'faces'
                              ? `Mặt Biểu Cảm & Khuôn Mặt Icon (${FACE_ICON_STICKERS.length} mẫu)`
                              : subCategoryFilter === 'flags'
                              ? `Quốc Kỳ Tất Cả Các Nước Trên Thế Giới (${WORLD_FLAG_STICKERS.length} nước)`
                              : subCategoryFilter === 'emoji'
                              ? `Biểu Tượng Cảm Xúc & Xu Hướng (${TREND_EMOJI_STICKERS.length} mẫu)`
                              : subCategoryFilter === 'neon'
                              ? `Khung Tiêu Điểm, Mũi Tên & Chỉ Dẫn (${NEON_SYMBOL_STICKERS.length} mẫu)`
                              : `Kho Nhãn Dán, Mặt Icon & Cờ Thế Giới (${STICKER_CATALOG_ITEMS.length} mẫu)`}
                          </span>
                          <button
                            type="button"
                            onClick={handleSelectAllCurrentResources}
                            className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                          >
                            Chọn tất cả
                          </button>
                        </div>

                        {/* Quick Search & Category Pills for 300+ Stickers & World Flags */}
                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1 min-w-0">
                            <Search className="w-3 h-3 text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              value={stickerSearchQuery}
                              onChange={(e) => setStickerSearchQuery(e.target.value)}
                              placeholder={
                                language === 'en'
                                  ? 'Search stickers, faces, or country flags (e.g. Vietnam, Japan)...'
                                  : 'Tìm nhãn dán, mặt icon, cờ quốc gia (VD: Việt Nam, Nhật Bản, Mỹ)...'
                              }
                              aria-label="Tìm kiếm nhãn dán hoặc cờ quốc gia"
                              className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#121216] border border-[#2C2C34] focus:border-[#00CAE0] rounded text-white placeholder-[#71717A]"
                            />
                          </div>
                          {stickerSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setStickerSearchQuery('')}
                              className="px-2 py-1 text-[10px] bg-[#25252D] hover:bg-[#32323D] text-[#D4D4D8] rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {[
                            { id: 'all', label: `Tất cả (${STICKER_CATALOG_ITEMS.length})` },
                            {
                              id: 'cta',
                              label: `🔔 Subscribe & Viral (${
                                STICKER_CATALOG_ITEMS.filter((s) => s.cat === 'cta').length
                              })`,
                            },
                            { id: 'faces', label: `😀 Mặt Icon (${FACE_ICON_STICKERS.length})` },
                            {
                              id: 'flags',
                              label: `🌐 Cờ Thế Giới (${WORLD_FLAG_STICKERS.length})`,
                              flagUrl: getFlagAssetUrl('VN'),
                            },
                            { id: 'emoji', label: `🔥 Cảm xúc (${TREND_EMOJI_STICKERS.length})` },
                            { id: 'neon', label: `➔ Khung/Mũi tên (${NEON_SYMBOL_STICKERS.length})` },
                          ].map((pill) => (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() => setSubCategoryFilter(pill.id)}
                              className={`py-0.5 text-[10px] font-semibold rounded border cursor-pointer ${
                                subCategoryFilter === pill.id
                                  ? 'bg-[#00CAE0] text-[#071013] font-bold border-[#00CAE0]'
                                  : themeMode === 'light'
                                    ? 'bg-white text-[#475569] hover:text-[#0F172A] border-[#CBD5E1]'
                                    : 'bg-[#22222A] text-[#A1A1AA] hover:text-white border border-[#30303C]'
                              } flex items-center gap-1 px-2`}
                            >
                              {pill.flagUrl && (
                                <img
                                  src={pill.flagUrl}
                                  alt="Flag"
                                  className="w-3.5 h-2.5 object-cover rounded-[1px] shrink-0"
                                />
                              )}
                              <span>{pill.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Stickers 4-Column Square Cards Grid (Image 4 - CapCut PC Style, Static Previews Without UI Lag) */}
                      <div key={`stk-grid-${subCategoryFilter}`} className="grid grid-cols-4 gap-2.5 pb-14">
                        {STICKER_CATALOG_ITEMS.filter((stk) => {
                          const matchesCat =
                            subCategoryFilter === 'all' ||
                            (subCategoryFilter !== 'flags' && stk.id === 'none') ||
                            stk.cat === subCategoryFilter;
                          if (!matchesCat) return false;
                          if (!stickerSearchQuery.trim()) return true;
                          const q = stickerSearchQuery.trim().toLowerCase();
                          return (
                            stk.label.toLowerCase().includes(q) ||
                            (stk.labelEn && stk.labelEn.toLowerCase().includes(q)) ||
                            (stk.badgeText && stk.badgeText.toLowerCase().includes(q)) ||
                            stk.icon.toLowerCase().includes(q)
                          );
                        }).map((stk) => {
                          const isStkSelected =
                            selectedResourceIds.includes(stk.uid) ||
                            (stk.id === 'none' && (currentClip?.stickerType || 'none') === 'none');
                          const displayLabel =
                            language === 'en' && stk.labelEn ? stk.labelEn : stk.label;
                          const flagGraphicUrl =
                            stk.cat === 'flags' ? (stk.flagAssetUrl || getFlagAssetUrl(stk.isoCode || stk.icon)) : null;
                          const emojiAssetUrl =
                            !flagGraphicUrl && !stk.badgeText ? (stk.emojiAssetUrl || getEmojiAssetUrl(stk.icon)) : null;
                          return (
                            <div
                              key={stk.uid}
                              data-resource-id={stk.uid}
                              draggable={true}
                              onDragStart={(e) => {
                                const payload: TimelineDragPayload = {
                                  kind: 'sticker',
                                  name: `${stk.icon} ${displayLabel}`,
                                  duration: 3.5,
                                  stickerType: stk.id,
                                  stickerEmoji: stk.icon,
                                  stickerText: stk.badgeText || '',
                                  stickerSubText: stk.badgeSubText || '',
                                };
                                writeTimelineDragPayload(e, payload);
                              }}
                              onClick={() => {
                                setSelectedResourceIds([stk.uid]);
                                if (stk.id === 'none') {
                                  if (currentClip) {
                                    commitClips((prev) =>
                                      prev
                                        .filter(
                                          (c) =>
                                            !(
                                              c.id === currentClip.id &&
                                              c.trackIndex >= 2 &&
                                              !c.subtitleText &&
                                              !c.mediaUrl
                                            )
                                        )
                                        .map((c) =>
                                          c.id === currentClip.id
                                            ? {
                                                ...c,
                                                stickerType: 'none',
                                                stickerEmoji: undefined,
                                                stickerText: '',
                                                stickerSubText: '',
                                              }
                                            : c
                                        )
                                    );
                                  }
                                  return;
                                }

                                // Always create an independent, cleanly isolated sticker clip on non-overlapping V# overlay track at playhead
                                handlePushResourceIdsToTimeline([stk.uid], 3, playheadSec);
                              }}
                              title={`${displayLabel} — Nhấp để gắn vào Timeline`}
                              className="flex flex-col gap-1.5 group cursor-pointer"
                            >
                              <div
                                className={`relative aspect-square rounded-xl overflow-hidden border flex items-center justify-center p-2 transition-all ${
                                  isStkSelected
                                    ? 'border-2 border-[#00CAE0] shadow-lg shadow-[#00CAE0]/20 ring-1 ring-[#00CAE0] bg-[#1E1F26]'
                                    : 'border-[#2C2D35] bg-[#1C1D24] hover:border-[#00CAE0]/60 hover:bg-[#22232B]'
                                }`}
                              >

                                {/* Center: STATIC Sticker Graphic (Smooth, zero CPU/GPU lag) */}
                                <div className="flex items-center justify-center select-none pointer-events-none max-w-full max-h-full">
                                  {flagGraphicUrl ? (
                                    <img
                                      src={flagGraphicUrl}
                                      alt={displayLabel}
                                      loading="lazy"
                                      decoding="async"
                                      draggable={false}
                                      onError={(ev) => {
                                        const fallback = getFlagGraphicDataUrl(stk.icon);
                                        if (ev.currentTarget.src !== fallback) {
                                          ev.currentTarget.src = fallback;
                                        }
                                      }}
                                      className="w-10 h-7 object-cover rounded shadow-xs"
                                    />
                                  ) : stk.badgeText ? (
                                    <div
                                      style={{
                                        backgroundColor: stk.badgeBg || '#E11D48',
                                        color: stk.badgeColor || '#FFFFFF',
                                      }}
                                      className="px-2 py-1 rounded text-[10px] font-extrabold tracking-wide shadow-xs truncate max-w-[90px] flex items-center gap-1"
                                    >
                                      <span>{stk.icon}</span>
                                      <span className="truncate">{stk.badgeText}</span>
                                    </div>
                                  ) : emojiAssetUrl ? (
                                    <img
                                      src={emojiAssetUrl}
                                      alt={displayLabel}
                                      loading="lazy"
                                      decoding="async"
                                      draggable={false}
                                      className="w-10 h-10 object-contain drop-shadow-xs"
                                    />
                                  ) : (
                                    <span className="text-3xl leading-none">
                                      {stk.icon}
                                    </span>
                                  )}
                                </div>

                                {/* Bottom-Right Download / Add Icon (Image 4) */}
                                {stk.id !== 'none' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handlePushResourceIdsToTimeline([stk.uid], 3, playheadSec);
                                    }}
                                    title="Thêm nhãn dán này vào Timeline"
                                    className="absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 hover:bg-[#00CAE0] hover:text-black text-white flex items-center justify-center transition-colors shadow-xs z-10 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              {/* Title underneath card */}
                              <span className="text-[11px] text-[#D1D5DB] text-center truncate group-hover:text-white transition-colors px-0.5">
                                {!stk.badgeText ? displayLabel : stk.badgeText}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: VISUAL EFFECTS (Hiệu ứng Video & Cơ thể — 36 items across all sub-categories) */}
                  {topLeftCategory === 'effects' && (
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {subCategoryFilter === 'gpu'
                            ? 'Hiệu ứng GPU: Biến Dạng, Hội Họa & Ánh Sáng'
                            : subCategoryFilter === 'camera'
                            ? 'Hiệu ứng Máy Quay, Zoom & Chia Khung'
                            : subCategoryFilter === 'blur'
                            ? 'Hiệu ứng Làm Mờ, Sương & Ống Kính Quang Học'
                            : subCategoryFilter === 'glitch'
                            ? 'Hiệu ứng Glitch, Cyberpunk & Kĩ Xảo Số'
                            : subCategoryFilter === 'retro'
                            ? 'Hiệu ứng Cổ Điển, Phim Nhựa & VHS 1998'
                            : subCategoryFilter === 'glow'
                            ? 'Hiệu ứng Ánh Sáng Neon, Thời Tiết & Hạt'
                            : `Kho Hiệu ứng Hình ảnh & Chuyển động (${VISUAL_EFFECT_CATALOG_ITEMS.length} mẫu)`}
                        </span>
                        <button
                          type="button"
                          onClick={handleSelectAllCurrentResources}
                          className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                        >
                          Chọn tất cả
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0">
                          <Search className="w-3 h-3 text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={effectSearchQuery}
                            onChange={(e) => setEffectSearchQuery(e.target.value)}
                            placeholder={
                              language === 'en'
                                ? `Search ${VISUAL_EFFECT_CATALOG_ITEMS.length} visual effects...`
                                : `Tìm trong ${VISUAL_EFFECT_CATALOG_ITEMS.length} hiệu ứng (rung, glow, 35mm, glitch...)`
                            }
                            aria-label="Tìm kiếm hiệu ứng video"
                            className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#121216] border border-[#2C2C34] focus:border-[#00CAE0] rounded text-white placeholder-[#71717A]"
                          />
                        </div>
                        {effectSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setEffectSearchQuery('')}
                            className="px-2 py-1 text-[10px] bg-[#25252D] hover:bg-[#32323D] text-[#D4D4D8] rounded cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <EffectIntensitySlider
                        clip={currentClip}
                        isEn={language === 'en'}
                        onChange={(value) => updateSelectedClipProp('visualEffectIntensity', value)}
                      />
                      {/* Visual Effects 4-Column Square Thumbnail Cards Grid */}
                      <div className="grid grid-cols-4 gap-2.5 pb-14">
                        {VISUAL_EFFECT_CATALOG_ITEMS.filter((fx) => {
                          const matchesCat =
                            subCategoryFilter === 'all' ||
                            fx.id === 'none' ||
                            fx.cat === subCategoryFilter;
                          if (!matchesCat) return false;
                          if (!effectSearchQuery.trim()) return true;
                          const q = effectSearchQuery.trim().toLowerCase();
                          return (
                            fx.label.toLowerCase().includes(q) ||
                            fx.badge.toLowerCase().includes(q) ||
                            fx.id.toLowerCase().includes(q)
                          );
                        }).map((fx) => {
                          const isFxSelected =
                            selectedResourceIds.includes(fx.uid) ||
                            (fx.id === 'none' && (currentClip?.visualEffect || 'none') === 'none');
                          return (
                            <div
                              key={fx.uid}
                              data-resource-id={fx.uid}
                              draggable={true}
                              onDragStart={(e) => {
                                const payload: TimelineDragPayload = {
                                  kind: 'effect',
                                  name: fx.label,
                                  duration: 3.0,
                                  visualEffect: fx.id,
                                };
                                writeTimelineDragPayload(e, payload);
                              }}
                              onClick={() => {
                                setSelectedResourceIds([fx.uid]);
                                handleDropResourceOnTimeline(
                                  {
                                    kind: 'effect',
                                    name: fx.label,
                                    duration: 3.0,
                                    visualEffect: fx.id,
                                  },
                                  0,
                                  playheadSec,
                                  currentClip?.trackIndex === 0 ? currentClip.id : undefined
                                );
                              }}
                              title={`${fx.label} — Bấm để áp dụng hiệu ứng lên clip đang chọn`}
                              className="flex flex-col gap-1.5 group cursor-pointer"
                            >
                              <div
                                className={`relative aspect-square rounded-xl overflow-hidden border transition-all ${
                                  isFxSelected
                                    ? 'border-2 border-[#00CAE0] shadow-lg shadow-[#00CAE0]/25 ring-1 ring-[#00CAE0]'
                                    : 'border-[#2C2D35] bg-[#1C1D24] hover:border-[#00CAE0]/60'
                                }`}
                              >
                                {/* New York Morning Cityscape Effect Preview */}
                                <div className="absolute inset-0 transition-transform duration-300 group-hover:scale-105">
                                  <NyPreviewThumb spec={getVisualEffectPreview(fx.id)} />
                                </div>

                                {/* Subtle Dark Vignette Overlay */}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />


                                {/* Category Badge Tag */}
                                <div className="absolute top-1.5 right-1.5 px-1 py-0.2 rounded text-[8.5px] font-bold uppercase tracking-tight bg-black/60 text-[#D1D5DB] backdrop-blur-xs">
                                  {fx.badge}
                                </div>

                                {/* Bottom-Right Download / Add Icon (Image 3) */}
                                {fx.id !== 'none' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDropResourceOnTimeline(
                                        {
                                          kind: 'effect',
                                          name: fx.label,
                                          duration: 3.0,
                                          visualEffect: fx.id,
                                        },
                                        3,
                                        playheadSec
                                      );
                                    }}
                                    title="Thêm hiệu ứng này vào Timeline"
                                    className="absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 hover:bg-[#00CAE0] hover:text-black text-white flex items-center justify-center transition-colors shadow-xs z-10 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              {/* Title underneath card (Image 3) */}
                              <span className="text-[11px] text-[#D1D5DB] text-center truncate group-hover:text-white transition-colors px-0.5">
                                {fx.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 5B: 3D PROCEDURAL VFX (100 MIT Three.js VFX + Curated Video Presets) */}
                  {topLeftCategory === 'vfx3d' && (
                    <Vfx3dLibraryPanel
                      themeMode={themeMode}
                      language={language}
                      subCategoryFilter={subCategoryFilter}
                      selectedResourceIds={selectedResourceIds}
                      onSelectResource={(uid) => setSelectedResourceIds([uid])}
                      onClearSelection={() => setSelectedResourceIds([])}
                      onStartDragPayload={writeTimelineDragPayload}
                      onInsertVfx3dClip={(item: Vfx3dCatalogItem) => {
                        handleDropResourceOnTimeline(
                          {
                            kind: 'vfx3d',
                            name: `3D: ${item.nameEn}`,
                            duration: Math.max(2.0, Math.min(8.0, item.defaultDuration || 4.0)),
                            scale: getDefaultVfx3dTimelineScale(item.category),
                            colorHex: item.defaultColor || '#0891B2',
                            thumbnailUrl: item.thumbUrl,
                            vfx3dConfig: createDefaultVfx3dConfig(item.id),
                          },
                          4,
                          playheadSec
                        );
                      }}
                      onSelectAllCurrentResources={handleSelectAllCurrentResources}
                    />
                  )}

                  {/* TAB 6: TRANSITIONS (590+ GLSL & Studio Transitions across Basic, Camera, MG, Glitch) */}
                  {topLeftCategory === 'transitions' && (() => {
                    const filteredTransitions = TRANSITION_CATALOG_ITEMS.filter((tr) => {
                      const matchesCat =
                        subCategoryFilter === 'all' ||
                        tr.id === 'none' ||
                        tr.cat === subCategoryFilter;
                      if (!matchesCat) return false;
                      if (!transitionSearchQuery.trim()) return true;
                      const q = transitionSearchQuery.trim().toLowerCase();
                      return (
                        tr.label.toLowerCase().includes(q) ||
                        tr.id.toLowerCase().includes(q)
                      );
                    });
                    const visibleTransitions = transitionSearchQuery.trim()
                      ? filteredTransitions
                      : filteredTransitions.slice(0, transitionVisibleLimit);
                    const hasMoreTransitions = visibleTransitions.length < filteredTransitions.length;

                    return (
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {subCategoryFilter === 'basic'
                            ? `Chuyển tiếp Cơ bản & Hòa tan (${filteredTransitions.length})`
                            : subCategoryFilter === 'camera'
                            ? `Chuyển tiếp Máy ảnh, Xoay & Zoom 3D (${filteredTransitions.length})`
                            : subCategoryFilter === 'mg'
                            ? `Chuyển tiếp Trượt & Hình học (${filteredTransitions.length})`
                            : subCategoryFilter === 'glitch'
                            ? `Chuyển tiếp Glitch, Cháy sáng & Ánh sáng (${filteredTransitions.length})`
                            : `Kho Hiệu ứng Chuyển Tiếp GLSL (${TRANSITION_CATALOG_ITEMS.length} mẫu)`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const chosen =
                              currentClip?.transitionType && currentClip.transitionType !== 'none'
                                ? currentClip.transitionType
                                : 'cross_dissolve';
                            const dur = currentClip?.transitionDuration || 0.6;
                            commitClips((prev) =>
                              prev.map((c) =>
                                c.trackIndex === 0
                                  ? { ...c, transitionType: chosen, transitionDuration: dur }
                                  : c
                              )
                            );
                            showToast(
                              `Đã áp dụng chuyển tiếp "${chosen}" (${dur}s) cho TẤT CẢ điểm cắt trên Timeline!`
                            );
                          }}
                          className="px-2 py-1 text-[10px] font-bold bg-[#00CAE0] text-black rounded cursor-pointer shrink-0"
                        >
                          Áp dụng tất cả
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1 min-w-0">
                          <Search className="w-3 h-3 text-[#71717A] absolute left-2 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={transitionSearchQuery}
                            onChange={(e) => setTransitionSearchQuery(e.target.value)}
                            placeholder={
                              language === 'en'
                                ? `Search ${TRANSITION_CATALOG_ITEMS.length} GPU/GLSL transitions (cube, warp, burn...)`
                                : `Tìm trong ${TRANSITION_CATALOG_ITEMS.length} chuyển tiếp GLSL (warp, cube, burn, dreamy...)`
                            }
                            aria-label="Tìm kiếm chuyển tiếp"
                            className="w-full pl-6 pr-2 py-1 text-[11px] bg-[#121216] border border-[#2C2C34] focus:border-[#00CAE0] rounded text-white placeholder-[#71717A]"
                          />
                        </div>
                        {transitionSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setTransitionSearchQuery('')}
                            className="px-2 py-1 text-[10px] bg-[#25252D] hover:bg-[#32323D] text-[#D4D4D8] rounded cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-2.5 pb-4">
                        {visibleTransitions.map((tr) => {
                          const isTrSelected =
                            selectedResourceIds.includes(tr.uid) ||
                            selectedTransitionItem?.id === tr.id ||
                            (tr.id === 'none' &&
                              (currentClip?.transitionType || 'none') === 'none');
                          return (
                            <div
                              key={tr.uid}
                              data-resource-id={tr.uid}
                              draggable={true}
                              onDragStart={(e) => {
                                const payload: TimelineDragPayload = {
                                  kind: 'transition',
                                  name: tr.label,
                                  duration: tr.dur,
                                  transitionType: tr.id,
                                };
                                writeTimelineDragPayload(e, payload);
                              }}
                              onClick={() => {
                                setSelectedResourceIds([tr.uid]);
                                setSelectedTransitionItem({ id: tr.id, label: tr.label, dur: tr.dur });
                                handleDropResourceOnTimeline(
                                  {
                                    kind: 'transition',
                                    name: tr.label,
                                    duration: tr.dur,
                                    transitionType: tr.id,
                                  },
                                  0,
                                  playheadSec,
                                  currentClip?.trackIndex === 0 ? currentClip.id : undefined
                                );
                              }}
                              title={`${tr.label} (${tr.dur}s) — Bấm để chọn/áp dụng hoặc kéo thả vào điểm nối giữa các clip`}
                              className="flex flex-col gap-1.5 group cursor-pointer"
                            >
                              <div
                                className={`relative aspect-square rounded-xl overflow-hidden border transition-all ${
                                  isTrSelected
                                    ? 'border-2 border-[#00CAE0] shadow-lg shadow-[#00CAE0]/25 ring-1 ring-[#00CAE0]'
                                    : 'border-[#2C2D35] bg-[#1C1D24] hover:border-[#00CAE0]/60 hover:bg-[#22232B]'
                                }`}
                              >
                                {/* New York Morning Cityscape Transition Preview */}
                                <div className="absolute inset-0 transition-transform duration-300 group-hover:scale-105">
                                  <NyPreviewThumb spec={getTransitionPreview(tr.id)} />
                                </div>

                                {/* Subtle Dark Vignette Overlay */}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/15" />

                                {/* Top-Left Micro Glyph Pill (clean, never blocks center preview) */}
                                <div className="absolute top-1.5 left-1.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-black/65 text-[#00CAE0] backdrop-blur-xs pointer-events-none">
                                  {tr.icon}
                                </div>

                                {/* Top-Right Duration Badge Tag */}
                                <div className="absolute top-1.5 right-1.5 px-1 py-0.2 rounded text-[8.5px] font-bold uppercase tracking-tight bg-black/60 text-[#D1D5DB] backdrop-blur-xs">
                                  {tr.dur}s
                                </div>

                                {/* Bottom-Right Apply / Add Icon */}
                                {tr.id !== 'none' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedResourceIds([tr.uid]);
                                      setSelectedTransitionItem({ id: tr.id, label: tr.label, dur: tr.dur });
                                      handleDropResourceOnTimeline(
                                        {
                                          kind: 'transition',
                                          name: tr.label,
                                          duration: tr.dur,
                                          transitionType: tr.id,
                                        },
                                        0,
                                        playheadSec,
                                        currentClip?.trackIndex === 0 ? currentClip.id : undefined
                                      );
                                    }}
                                    title="Áp dụng chuyển tiếp này vào điểm nối clip"
                                    className="absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-black/60 hover:bg-[#00CAE0] hover:text-black text-white flex items-center justify-center transition-colors shadow-xs z-10 cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              {/* Title underneath card */}
                              <span className="text-[11px] text-[#D1D5DB] text-center truncate group-hover:text-white transition-colors px-0.5">
                                {tr.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {hasMoreTransitions && (
                        <div className="flex items-center justify-center gap-2 pb-4">
                          <button
                            type="button"
                            onClick={() => setTransitionVisibleLimit((n) => n + 72)}
                            className="px-3 py-1.5 rounded-lg bg-[#222430] hover:bg-[#2C2F40] border border-[#34384B] text-[#00CAE0] font-semibold text-[11px] cursor-pointer"
                          >
                            Tải thêm ({visibleTransitions.length} / {filteredTransitions.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setTransitionVisibleLimit(filteredTransitions.length)}
                            className="px-3 py-1.5 rounded-lg bg-[#1A1C24] hover:bg-[#252834] border border-[#2C2E3C] text-[#D1D5DB] text-[11px] cursor-pointer"
                          >
                            Xem tất cả
                          </button>
                        </div>
                      )}

                      {currentClip && (
                        <div
                          data-no-marquee="true"
                          className="space-y-2 pt-1 pb-6"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#A1A1AA]">Thời lượng (Duration):</span>
                            <input
                              type="range"
                              min={0.1}
                              max={3.0}
                              step={0.1}
                              value={currentClip.transitionDuration ?? 0.6}
                              onChange={(e) =>
                                updateSelectedClipProp(
                                  'transitionDuration',
                                  Number(e.target.value)
                                )
                              }
                              className="flex-1 accent-[#00CAE0]"
                            />
                            <span className="font-mono text-[#00CAE0] w-10 text-right">
                              {(currentClip.transitionDuration ?? 0.6).toFixed(1)}s
                            </span>
                          </div>
                          {(currentClip.transitionType || 'none') !== 'none' && (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#A1A1AA]">Độ mềm cạnh:</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  value={currentClip.transitionSoftness ?? 50}
                                  onChange={(e) =>
                                    updateSelectedClipProp(
                                      'transitionSoftness',
                                      Number(e.target.value)
                                    )
                                  }
                                  className="flex-1 accent-[#00CAE0]"
                                />
                                <span className="font-mono text-[#00CAE0] w-10 text-right">
                                  {Math.round(currentClip.transitionSoftness ?? 50)}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#A1A1AA]">Hướng xoay:</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={360}
                                  step={5}
                                  value={currentClip.transitionDirectionDeg ?? 0}
                                  onChange={(e) =>
                                    updateSelectedClipProp(
                                      'transitionDirectionDeg',
                                      Number(e.target.value)
                                    )
                                  }
                                  className="flex-1 accent-[#00CAE0]"
                                />
                                <span className="font-mono text-[#00CAE0] w-10 text-right">
                                  {Math.round(currentClip.transitionDirectionDeg ?? 0)}°
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })()}

                  {/* TAB 7: CAPTIONS (Chú thích — Auto Captions AI, Style Presets & .SRT Manager) */}
                  {topLeftCategory === 'captions' && (
                    <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                      <div
                        data-no-marquee="true"
                        className="p-2.5 bg-[#1E1E26] border border-[#30303E] rounded space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#00CAE0]">
                            {subCategoryFilter === 'bilingual'
                              ? 'Phụ đề Song Ngữ Việt - Anh'
                              : subCategoryFilter === 'lyrics'
                              ? 'Nhận diện Lời Bài Hát'
                              : subCategoryFilter === 'filler'
                              ? 'Lọc Từ Thừa & Cắt Khoảng Lặng'
                              : 'Phụ đề tự động (Auto Captions)'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#A1A1AA]">Ngôn ngữ giọng nói:</span>
                          <select
                            value={captionLanguage}
                            onChange={(e) => setCaptionLanguage(e.target.value)}
                            className="max-w-[165px] px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px] outline-none"
                          >
                            {WHISPER_243_LANGUAGES.map((lang) => (
                              <option key={lang.code} value={lang.code}>
                                {lang.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[#D4D4D8] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bilingualSubtitles}
                            onChange={(e) => setBilingualSubtitles(e.target.checked)}
                            className="accent-[#00CAE0]"
                          />
                          <span>Phụ đề song ngữ</span>
                        </label>
                        {bilingualSubtitles && (
                          <div className="flex items-center justify-between gap-2 text-[11px] pl-5">
                            <span className="text-[#A1A1AA]">Ngôn ngữ dịch:</span>
                            <select
                              value={bilingualTargetLang}
                              onChange={(e) => setBilingualTargetLang(e.target.value)}
                              className="max-w-[155px] px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px] outline-none"
                            >
                              {WHISPER_243_LANGUAGES.filter((l) => l.code !== 'auto').map((lang) => (
                                <option key={`bi-${lang.code}`} value={lang.code}>
                                  {lang.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <label className="flex items-center gap-2 text-[11px] text-[#D4D4D8] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={removeFillerWords}
                            onChange={(e) => setRemoveFillerWords(e.target.checked)}
                            className="accent-[#00CAE0]"
                          />
                          <span>Lọc từ thừa</span>
                        </label>
                        <div className={`p-2 rounded border space-y-1.5 text-[10.5px] ${
                          themeMode === 'light' ? 'bg-white border-[#CBD5E1]' : 'bg-[#141418] border-[#2B2D3A]'
                        }`}>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 text-[9.5px]">
                            {[
                              { id: 'auto' as const, label: 'Tự động' },
                              { id: 'local' as const, label: 'Whisper Base' },
                              { id: 'cloud' as const, label: 'Cloud REST' },
                              { id: 'live' as const, label: 'Live API' },
                            ].map((mode) => (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() => setCaptionEngineMode(mode.id)}
                                className={`py-1 px-1 rounded border font-semibold transition-colors cursor-pointer ${
                                  captionEngineMode === mode.id
                                    ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                    : themeMode === 'light'
                                      ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                                      : 'bg-[#1B1C24] border-[#2C2D3A] text-[#9CA3AF] hover:text-white'
                                }`}
                              >
                                {mode.label}
                              </button>
                            ))}
                          </div>
                          {(() => {
                            const activeCloud = pickCloudSttCredentials();
                            const hasSavedGeminiCred = pickAllCloudSttCredentials().some(
                              (c) => c.provider === 'gemini'
                            );
                            if (captionEngineMode === 'local') {
                              return (
                                <div className="text-[10px] text-[#00CAE0] leading-snug">
                                  Whisper Offline — không cần API Key.
                                </div>
                              );
                            }
                            if (captionEngineMode === 'live') {
                              return hasSavedGeminiCred ? (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[#00CAE0] leading-snug">
                                    Live WebSocket — không giới hạn lượt ngày.
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setIsAiDirectorOpen(true)}
                                    className="shrink-0 text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                                  >
                                    Đổi Model
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setIsAiDirectorOpen(true)}
                                  className="text-[10px] text-[#00CAE0] hover:underline text-left cursor-pointer"
                                >
                                  Gắn API Key Gemini để dùng Live WebSocket →
                                </button>
                              );
                            }
                            return activeCloud ? (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#00CAE0] leading-snug">
                                  Đang dùng {activeCloud.provider.toUpperCase()} — tự chuyển nếu lỗi.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setIsAiDirectorOpen(true)}
                                  className="shrink-0 text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                                >
                                  Đổi Key
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="text-[10px] text-[#A1A1AA]">
                                  Whisper Offline · tự dịch theo câu.
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setIsAiDirectorOpen(true)}
                                  className="text-[10px] text-[#00CAE0] hover:underline text-left cursor-pointer"
                                >
                                  Gắn API Key Groq / Gemini →
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                        {captionErrorText && (
                          <div className="p-2 bg-rose-500/10 border border-rose-500/30 rounded text-[11px] text-rose-400">
                            {captionErrorText}
                          </div>
                        )}
                        {/* Fixed-height Reserved Progress Box (prevents layout jitter) */}
                        <div
                          className={`h-[72px] p-2 rounded border flex flex-col justify-between transition-colors ${
                            isGeneratingCaptions
                              ? 'bg-[#12161E] border-[#00CAE0]/50'
                              : 'bg-[#141418] border-[#252630]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className={`truncate font-medium h-4 leading-4 ${isGeneratingCaptions ? 'text-[#00CAE0]' : 'text-[#71717A]'}`}>
                              {isGeneratingCaptions
                                ? captionProgressText || 'Đang phân tích giọng nói...'
                                : 'Sẵn sàng tạo phụ đề (tách câu 4-7 từ)'}
                            </span>
                            <span className="font-mono tabular-nums text-right w-10 shrink-0 text-[#00CAE0]">
                              {isGeneratingCaptions ? `${captionProgressPct}%` : '100%'}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-[#25252E] rounded overflow-hidden">
                            <div
                              className={`h-full transition-[width] duration-200 ${
                                isGeneratingCaptions ? 'bg-[#00CAE0]' : 'bg-[#2E3444]'
                              }`}
                              style={{ width: `${isGeneratingCaptions ? Math.max(4, captionProgressPct) : 0}%` }}
                            />
                          </div>
                          <div className="grid grid-cols-4 gap-1 text-[9px] font-mono">
                            {[
                              { min: 1, label: '1. Âm 16k' },
                              { min: 22, label: '2. Mô hình' },
                              { min: 75, label: '3. Nhận diện' },
                              { min: 97, label: '4. Khớp nhịp' },
                            ].map((st) => {
                              const active = isGeneratingCaptions && captionProgressPct >= st.min;
                              return (
                                <span
                                  key={st.label}
                                  className={`text-center py-0.5 rounded truncate ${
                                    active ? 'bg-[#00CAE0]/20 text-[#00CAE0]' : 'bg-[#1C1D24] text-[#52525B]'
                                  }`}
                                >
                                  {st.label}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          {isGeneratingCaptions ? (
                            <button
                              type="button"
                              onClick={handleStopAutoCaptions}
                              className="py-1.5 px-2 bg-rose-500 hover:bg-rose-600 text-white font-bold rounded cursor-pointer transition-colors tabular-nums"
                            >
                              Dừng ({captionProgressPct}%)
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleGenerateAutoCaptions()}
                              className="py-1.5 px-2 bg-[#00CAE0] text-[#090D12] font-bold rounded cursor-pointer hover:bg-[#00D8EE] transition-colors"
                            >
                              Tạo Phụ đề tự động
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => srtInputRef.current?.click()}
                            className="py-1.5 px-2 bg-[#25252E] hover:bg-[#30303C] text-white border border-[#383846] font-medium rounded cursor-pointer"
                          >
                            Nhập .SRT / .VTT
                          </button>
                        </div>
                        <div className="pt-2 border-t border-[#2E2E3A] space-y-1.5">
                          <div className="text-[11px] font-semibold text-white">
                            Chuyển văn bản thành giọng nói (Dubbing)
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setTtsSourceTrack('primary')}
                              className={`py-1 px-2 rounded border font-semibold cursor-pointer ${
                                ttsSourceTrack === 'primary'
                                  ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                  : 'bg-[#141418] border-[#32323C] text-[#A1A1AA]'
                              }`}
                            >
                              1. Phụ đề gốc
                            </button>
                            <button
                              type="button"
                              onClick={() => setTtsSourceTrack('bilingual')}
                              className={`py-1 px-2 rounded border font-semibold cursor-pointer ${
                                ttsSourceTrack === 'bilingual'
                                  ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                  : 'bg-[#141418] border-[#32323C] text-[#A1A1AA]'
                              }`}
                            >
                              2. Phụ đề song ngữ
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <select
                              value={ttsLang}
                              onChange={(e) => setTtsLang(e.target.value)}
                              className="px-1.5 py-1 bg-[#141418] border border-[#32323C] rounded text-white outline-none"
                            >
                              {WHISPER_243_LANGUAGES.filter((l) => l.code !== 'auto').map((l) => (
                                <option key={`cap-tts-l-${l.code}`} value={l.code}>
                                  {l.label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={ttsPresetId}
                              onChange={(e) => setTtsPresetId(e.target.value)}
                              className="px-1.5 py-1 bg-[#141418] border border-[#32323C] rounded text-white outline-none"
                            >
                              {TTS_VOICE_PRESETS.map((p) => (
                                <option key={`cap-vp-${p.id}`} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <select
                            aria-label="Chế độ khớp thời lượng giọng đọc"
                            value={ttsSyncMode}
                            onChange={(e) => setTtsSyncMode(e.target.value as DubbingSyncMode)}
                            className="w-full px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[10px] outline-none"
                          >
                            <option value="fit">Khớp chữ &amp; Không chồng câu (Tự chỉnh tốc độ)</option>
                            <option value="natural">Giữ tốc độ gốc (1.0x)</option>
                          </select>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              disabled={isGeneratingTts}
                              onClick={handleRunBatchTts}
                              className="col-span-2 py-1.5 bg-[#00CAE0] disabled:opacity-50 hover:bg-[#00D8EE] text-[#090D12] font-bold rounded cursor-pointer"
                            >
                              {isGeneratingTts
                                ? ttsProgress.total > 0
                                  ? `Đang tạo (${ttsProgress.done}/${ttsProgress.total})...`
                                  : 'Đang tạo âm thanh...'
                                : 'Tạo giọng nói lên Timeline'}
                            </button>
                            <button
                              type="button"
                              onClick={handleStopBatchTts}
                              className="py-1.5 bg-[#141418] hover:bg-[#2A2B34] text-white border border-[#32323C] font-semibold rounded cursor-pointer"
                            >
                              Dừng
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Quick Caption Style Presets */}
                      <div data-no-marquee="true" className="space-y-1.5">
                        <span className="text-[11px] font-semibold text-white">
                          Phong cách Chú thích Nhanh (Áp dụng cho toàn bộ Phụ đề)
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { name: 'MrBeast Vàng Đậm', color: '#FACC15', stroke: '#000000', size: 34 },
                            { name: 'Hormozi Trắng Xanh', color: '#38BDF8', stroke: '#0F172A', size: 32 },
                            { name: 'Podcast Tối Giản', color: '#FFFFFF', stroke: '#1E293B', size: 26 },
                            { name: 'Karaoke Hồng Neon', color: '#F472B6', stroke: '#31102F', size: 30 },
                          ].map((preset) => (
                            <button
                              key={preset.name}
                              type="button"
                              data-keep-dark="true"
                              onClick={() => {
                                commitClips((prev) =>
                                  prev.map((c) => {
                                    if (c.trackIndex === 2) {
                                      return {
                                        ...c,
                                        textColor: preset.color,
                                        textStrokeColor: preset.stroke,
                                        fontSize: preset.size,
                                      };
                                    }
                                    if (c.trackIndex === 6 || Boolean(c.subtitleText)) {
                                      const isBilingualTrack = c.trackIndex === 6;
                                      return {
                                        ...c,
                                        textColor: isBilingualTrack ? '#FFD95A' : preset.color,
                                        textStrokeColor: preset.stroke,
                                        fontSize: isBilingualTrack ? Math.max(15, Math.round(preset.size * 0.68)) : preset.size,
                                      };
                                    }
                                    return c;
                                  })
                                );
                              }}
                              className="p-2 rounded bg-[#22222A] border border-[#30303C] hover:border-[#00CAE0] text-left cursor-pointer"
                            >
                              <div
                                style={{ color: preset.color }}
                                className="font-bold text-[11px] truncate"
                              >
                                {preset.name}
                              </div>
                              <div className="text-[9.5px] text-[#9CA3AF]">
                                Cỡ {preset.size}px · Viền {preset.stroke}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Batch Caption Search & Replace / Auto-Wrap / Punctuation */}
                      <div data-no-marquee="true" className="p-2.5 bg-[#1E1E26] border border-[#30303E] rounded space-y-2">
                        <span className="text-[11px] font-semibold text-white block">
                          Tìm &amp; Thay thế / Dọn dòng phụ đề
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={captionFindText}
                            onChange={(e) => setCaptionFindText(e.target.value)}
                            placeholder="Tìm từ..."
                            className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px] outline-none focus:border-[#00CAE0]"
                          />
                          <input
                            type="text"
                            value={captionReplaceText}
                            onChange={(e) => setCaptionReplaceText(e.target.value)}
                            placeholder="Thay bằng..."
                            className="px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px] outline-none focus:border-[#00CAE0]"
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            disabled={!captionFindText.trim()}
                            onClick={() => {
                              const { clips: nextClips, replacedCount } = searchAndReplaceSubtitles(
                                clips,
                                captionFindText,
                                captionReplaceText
                              );
                              if (replacedCount > 0) {
                                commitClips(nextClips);
                                showToast(`Đã thay thế ${replacedCount} vị trí trong phụ đề.`);
                              } else {
                                showToast('Không tìm thấy từ khóa phù hợp trong phụ đề.');
                              }
                            }}
                            className="py-1 px-1.5 bg-[#00CAE0]/20 hover:bg-[#00CAE0] hover:text-black disabled:opacity-40 text-[#00CAE0] border border-[#00CAE0]/40 rounded text-[10px] font-semibold cursor-pointer"
                          >
                            Thay thế
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const maxChars = aspectRatio === '9:16' || aspectRatio === '3:4' ? 24 : 36;
                              commitClips((prev) =>
                                prev.map((c) =>
                                  (c.trackIndex === 2 || Boolean(c.subtitleText)) && c.subtitleText
                                    ? { ...c, subtitleText: wrapSubtitleLinesByMaxChars(c.subtitleText, maxChars) }
                                    : c
                                )
                              );
                              showToast(`Đã tự động ngắt dòng tối đa ${maxChars} ký tự.`);
                            }}
                            className="py-1 px-1.5 bg-[#25252E] hover:bg-[#30303C] text-[#D4D4D8] border border-[#383846] rounded text-[10px] font-medium cursor-pointer"
                          >
                            Ngắt dòng
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              commitClips((prev) =>
                                prev.map((c) =>
                                  (c.trackIndex === 2 || Boolean(c.subtitleText)) && c.subtitleText
                                    ? { ...c, subtitleText: cleanupSubtitlePunctuation(c.subtitleText) }
                                    : c
                                )
                              );
                              showToast('Đã chuẩn hóa dấu câu & viết hoa đầu câu phụ đề.');
                            }}
                            className="py-1 px-1.5 bg-[#25252E] hover:bg-[#30303C] text-[#D4D4D8] border border-[#383846] rounded text-[10px] font-medium cursor-pointer"
                          >
                            Chuẩn dấu
                          </button>
                        </div>
                      </div>

                      {(() => {
                        const allNoteClips = clips
                          .filter(
                            (c) =>
                              !c.stickerEmoji &&
                              (c.trackIndex === 2 ||
                                c.trackIndex === 6 ||
                                Boolean(c.subtitleText))
                          )
                          .sort((a, b) => a.startTime - b.startTime);
                        const primaryNotes = allNoteClips.filter((c) => c.trackIndex !== 6);
                        const bilingualNotes = allNoteClips.filter((c) => c.trackIndex === 6);
                        const normalizedQuery = noteSearchQuery.trim().toLowerCase();
                        const visibleNotes = (
                          noteFilterTab === 'primary'
                            ? primaryNotes
                            : noteFilterTab === 'bilingual'
                            ? bilingualNotes
                            : allNoteClips
                        ).filter((c) =>
                          normalizedQuery
                            ? (c.subtitleText || c.name || '').toLowerCase().includes(normalizedQuery)
                            : true
                        );
                        const noteTabs = [
                          { id: 'all' as const, label: 'Tất cả', count: allNoteClips.length },
                          { id: 'primary' as const, label: 'Chữ / Gốc (T1)', count: primaryNotes.length },
                          { id: 'bilingual' as const, label: 'Dịch song ngữ (T2)', count: bilingualNotes.length },
                        ];
                        return (
                          <div data-no-marquee="true" className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-white flex items-center gap-1.5">
                                Quản lý Chú thích &amp; Ghi chú Timeline
                                <span className="px-1.5 py-0.5 rounded-full bg-[#00CAE0]/20 text-[#00CAE0] text-[10px] font-bold tabular-nums">
                                  {visibleNotes.length}/{allNoteClips.length}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={handleSelectAllCurrentResources}
                                className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                              >
                                Chọn tất cả
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-1 text-[10px]">
                              {noteTabs.map((tab) => (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => setNoteFilterTab(tab.id)}
                                  className={`py-1 px-1 rounded border font-semibold truncate cursor-pointer transition-colors ${
                                    noteFilterTab === tab.id
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                      : 'bg-[#141418] border-[#32323C] text-[#A1A1AA] hover:text-white'
                                  }`}
                                >
                                  {tab.label} ({tab.count})
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={noteSearchQuery}
                              onChange={(e) => setNoteSearchQuery(e.target.value)}
                              placeholder="Tìm trong chú thích..."
                              className="w-full px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px] outline-none focus:border-[#00CAE0]"
                            />
                            {visibleNotes.length === 0 && (
                              <div className="p-3 text-center text-[11px] text-[#71717A] border border-dashed border-[#32323C] rounded">
                                Chưa có chú thích nào phù hợp.
                              </div>
                            )}
                            {visibleNotes.map((sub) => {
                              const isSubSelected =
                                selectedResourceIds.includes(sub.id) ||
                                selectedClipIds.includes(sub.id) ||
                                selectedClipId === sub.id;
                              const isSpeaking = speakingNoteClipId === sub.id;
                              const isLoadingTts = loadingNoteClipId === sub.id;
                              const isInsertingAudio = insertingAudioNoteId === sub.id;
                              const trackBadge =
                                sub.trackIndex === 2
                                  ? 'T1'
                                  : sub.trackIndex === 6
                                  ? 'T2'
                                  : `T${sub.trackIndex}`;
                              const noteText = sub.subtitleText ?? sub.name;
                              return (
                                <div
                                  key={sub.id}
                                  data-resource-id={sub.id}
                                  onClick={() => {
                                    setSelectedClipId(sub.id);
                                    setSelectedClipIds([sub.id]);
                                    setSelectedResourceIds([sub.id]);
                                    setInspectorMode('clip');
                                  }}
                                  className={`p-2 rounded border space-y-1.5 cursor-pointer ${
                                    isSubSelected
                                      ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-white'
                                      : 'bg-[#22222A] border-[#30303C] text-[#D4D4D8] hover:border-[#00CAE0]/50'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-black shrink-0 ${
                                          sub.trackIndex === 6
                                            ? 'bg-[#00CAE0]/25 text-[#00CAE0]'
                                            : 'bg-[#2D2D38] text-white'
                                        }`}
                                      >
                                        {trackBadge}
                                      </span>
                                      <button
                                        type="button"
                                        title="Nhảy Playhead tới chú thích này"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedClipId(sub.id);
                                          setSelectedClipIds([sub.id]);
                                          setSelectedResourceIds([sub.id]);
                                          setPlayheadSec(Number(sub.startTime.toFixed(2)));
                                          setInspectorMode('clip');
                                        }}
                                        className="text-[10px] font-mono text-[#00CAE0] hover:underline cursor-pointer tabular-nums truncate"
                                      >
                                        {sub.startTime.toFixed(1)}s - {(sub.startTime + sub.duration).toFixed(1)}s
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      title="Xóa chú thích này khỏi Timeline"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (speakingNoteClipId === sub.id || loadingNoteClipId === sub.id) {
                                          stopSubtitleTtsPreview();
                                        }
                                        handleDeleteMediaCardsAndClips([sub.id]);
                                      }}
                                      className="w-4 h-4 rounded-full bg-black/60 hover:bg-[#EF4444] text-white flex items-center justify-center text-[11px] leading-none cursor-pointer shrink-0"
                                    >
                                      ×
                                    </button>
                                  </div>
                                  <input
                                    type="text"
                                    value={noteText}
                                    onClick={(e) => e.stopPropagation()}
                                    onFocus={() => {
                                      setSelectedClipId(sub.id);
                                      setSelectedClipIds([sub.id]);
                                    }}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      commitClips(
                                        (prev) =>
                                          prev.map((c) =>
                                            c.id === sub.id
                                              ? { ...c, subtitleText: val, name: val || 'Sub' }
                                              : c
                                          ),
                                        `note:${sub.id}:text`
                                      );
                                    }}
                                    className="w-full px-2 py-1 bg-[#141418] border border-[#32323C] rounded text-white text-[11px] outline-none focus:border-[#00CAE0]"
                                  />
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleSpeakSubtitleTts(noteText, sub.id);
                                      }}
                                      className={`flex-1 px-2 py-1 text-[10px] font-semibold rounded border cursor-pointer flex items-center justify-center gap-1 transition-colors ${
                                        isSpeaking || isLoadingTts
                                          ? 'bg-[#EF4444]/20 border-[#EF4444]/60 text-[#FCA5A5]'
                                          : 'bg-[#2D2D38] border-[#3A3A48] hover:bg-[#00CAE0] hover:text-black'
                                      }`}
                                    >
                                      {isLoadingTts ? (
                                        <>
                                          <RotateCw className="w-3 h-3 animate-spin" />
                                          <span>Đang tải...</span>
                                        </>
                                      ) : isSpeaking ? (
                                        <>
                                          <Square className="w-3 h-3 fill-current" />
                                          <span>Dừng</span>
                                        </>
                                      ) : (
                                        <>
                                          <Volume2 className="w-3 h-3" />
                                          <span>Nghe</span>
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isInsertingAudio}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleInsertSingleNoteTtsAudio(sub);
                                      }}
                                      title="Tạo giọng đọc và chèn vào rãnh Âm thanh tại vị trí thanh timeline đang đứng"
                                      className="flex-1 px-2 py-1 text-[10px] font-semibold rounded border border-[#00CAE0]/40 bg-[#00CAE0]/15 text-[#00CAE0] hover:bg-[#00CAE0] hover:text-black disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1 transition-colors"
                                    >
                                      {isInsertingAudio ? (
                                        <RotateCw className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Plus className="w-3 h-3" />
                                      )}
                                      <span>{isInsertingAudio ? 'Đang tạo...' : 'Audio'}</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* TAB 8: COLOR FILTERS (Bộ lọc — 38 items with real MIT .cube 3D Film LUTs) */}
                  {topLeftCategory === 'filters' && (
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {subCategoryFilter === 'cinema'
                            ? 'Bộ lọc Điện Ảnh Hollywood & Print 3D LUT'
                            : subCategoryFilter === 'film'
                            ? 'Phim Nhựa 35mm (Kodak / Fuji / Agfa .cube)'
                            : subCategoryFilter === 'life'
                            ? 'Bộ lọc Đời Thường, Ẩm Thực & Du Lịch'
                            : subCategoryFilter === 'retro'
                            ? 'Bộ lọc Polaroid, Retro & Đen Trắng (Noir)'
                            : `Kho Bộ Lọc Màu & 3D Film LUT (${FILTER_CATALOG_ITEMS.length} mẫu)`}
                        </span>
                        <button
                          type="button"
                          onClick={handleSelectAllCurrentResources}
                          className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer shrink-0"
                        >
                          Chọn tất cả
                        </button>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 pb-14">
                        {FILTER_CATALOG_ITEMS.filter(
                          (lut) =>
                            subCategoryFilter === 'all' ||
                            lut.id === 'none' ||
                            lut.cat === subCategoryFilter
                        ).map((lut) => {
                          const isLutSelected =
                            selectedResourceIds.includes(lut.uid) ||
                            (lut.id === 'none' && (currentClip?.filterPreset || 'none') === 'none');
                          return (
                            <div
                              key={lut.uid}
                              data-resource-id={lut.uid}
                              draggable={true}
                              onDragStart={(e) => {
                                const payload: TimelineDragPayload = {
                                  kind: 'filter',
                                  name: lut.label,
                                  duration: 3.5,
                                  filterPreset: lut.id,
                                };
                                writeTimelineDragPayload(e, payload);
                              }}
                              onClick={() => {
                                setSelectedResourceIds([lut.uid]);
                                handleDropResourceOnTimeline(
                                  {
                                    kind: 'filter',
                                    name: lut.label,
                                    duration: 3.5,
                                    filterPreset: lut.id,
                                  },
                                  0,
                                  playheadSec,
                                  currentClip?.trackIndex === 0 ? currentClip.id : undefined
                                );
                              }}
                              className={`p-1.5 rounded border text-left transition-all cursor-grab active:cursor-grabbing ${
                                isLutSelected
                                  ? 'bg-[#00CAE0]/15 border-2 border-[#00CAE0] text-[#00CAE0] font-semibold'
                                  : 'bg-[#22222A] border-[#30303C] text-[#D4D4D8] hover:border-[#00CAE0]/50'
                              }`}
                            >
                              <div className="aspect-square w-full rounded overflow-hidden mb-1 border border-white/15">
                                <NyPreviewThumb spec={getFilterPreview(lut.id)} />
                              </div>
                              <div className="text-[10px] leading-tight line-clamp-2">
                                {lut.label}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 9: GLOBAL ADJUSTMENT LAYER, LUT (.cube) & HSL PRESETS */}
                  {topLeftCategory === 'adjust' && (
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          {subCategoryFilter === 'lut'
                            ? 'Kho LUT Điện Ảnh 3D (.cube) Chuyên Nghiệp'
                            : subCategoryFilter === 'hsl'
                            ? 'Preset Cân Chỉnh 8 Kênh Màu HSL'
                            : 'Lớp Điều Chỉnh Toàn Cục (Adjustment Layer)'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setGlobalAdjustments({
                              enabled: true,
                              brightness: 0,
                              contrast: 0,
                              saturation: 0,
                              sharpen: 0,
                              warmth: 0,
                              vignette: 0,
                              lutName: 'None',
                            })
                          }
                          className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                        >
                          Đặt lại
                        </button>
                      </div>

                      <div
                        data-resource-id="adjust-custom"
                        draggable={true}
                        onDragStart={(e) => {
                          const payload: TimelineDragPayload = {
                            kind: 'adjust',
                            name: 'Custom Adjustment',
                            duration: 5.0,
                          };
                          writeTimelineDragPayload(e, payload);
                        }}
                        onClick={() =>
                          handleDropResourceOnTimeline(
                            { kind: 'adjust', name: 'Custom Adjustment', duration: 5.0 },
                            3,
                            playheadSec
                          )
                        }
                        className="p-2 bg-[#1D2D35] border border-[#00CAE0]/50 rounded flex items-center justify-between cursor-grab active:cursor-grabbing"
                      >
                        <span className="font-semibold text-[#00CAE0]">
                          + Kéo thả Lớp Điều Chỉnh (Adjustment Layer) vào Timeline
                        </span>
                        <span className="text-[10px] font-mono text-white">5.0s</span>
                      </div>

                      {subCategoryFilter === 'lut' ? (
                        <div className="space-y-2 pt-1">
                          <button
                            type="button"
                            data-no-marquee="true"
                            onClick={() => lutInputRef.current?.click()}
                            className="w-full py-1.5 px-2.5 rounded border border-dashed border-[#00CAE0]/60 bg-[#00CAE0]/10 hover:bg-[#00CAE0]/20 text-[#00CAE0] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>+ Nhập file LUT 3D từ máy (.cube)</span>
                          </button>
                          <div data-no-marquee="true" className="grid grid-cols-2 gap-2">
                          {[
                            { name: 'ARRI_LogC_to_Rec709.cube', b: 2, c: 14, s: 8, w: -4, v: 10 },
                            { name: 'Sony_SLog3_CineTone.cube', b: 4, c: 12, s: 10, w: 6, v: 8 },
                            { name: 'Kodak_Vision3_500T.cube', b: 0, c: 18, s: 12, w: -10, v: 15 },
                            { name: 'Fuji_Eterna_250D.cube', b: 3, c: 8, s: -6, w: 5, v: 5 },
                            { name: 'Teal_Orange_Blockbuster.cube', b: 1, c: 16, s: 18, w: -8, v: 12 },
                            { name: 'Cyberpunk_Neon_Night.cube', b: -2, c: 20, s: 24, w: -18, v: 20 },
                            { name: 'Minimal_Clean_Studio.cube', b: 6, c: 10, s: -4, w: 2, v: 0 },
                            { name: 'Noir_Silver_Contrast.cube', b: -4, c: 28, s: -50, w: 0, v: 25 },
                          ].map((cube) => (
                            <button
                              key={cube.name}
                              type="button"
                              onClick={() => {
                                pushUndoSnapshot(undefined, 'global:lut');
                                setGlobalAdjustments({
                                  enabled: true,
                                  brightness: cube.b,
                                  contrast: cube.c,
                                  saturation: cube.s,
                                  sharpen: 15,
                                  warmth: cube.w,
                                  vignette: cube.v,
                                  lutName: cube.name,
                                });
                              }}
                              className={`p-2 rounded border text-left cursor-pointer ${
                                globalAdjustments.lutName === cube.name
                                  ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0] font-semibold'
                                  : 'bg-[#22222A] border-[#30303C] text-[#D4D4D8] hover:border-[#00CAE0]'
                              }`}
                            >
                              <div className="text-[11px] leading-snug line-clamp-2 font-medium">
                                🎞️ {cube.name}
                              </div>
                              <div className="text-[9.5px] text-[#9CA3AF] mt-0.5">
                                Contrast {cube.c > 0 ? `+${cube.c}` : cube.c} · Sat{' '}
                                {cube.s > 0 ? `+${cube.s}` : cube.s}
                              </div>
                            </button>
                          ))}
                          </div>
                        </div>
                      ) : subCategoryFilter === 'hsl' ? (
                        <div data-no-marquee="true" className="grid grid-cols-2 gap-2 pt-1">
                          {[
                            { name: 'Làm Trắng & Hồng Da (Skin Tone)', b: 5, c: 6, s: 8, w: 6, v: 0 },
                            { name: 'Tăng Xanh Da Trời (Sky Pop)', b: 2, c: 12, s: 18, w: -10, v: 6 },
                            { name: 'Tăng Xanh Lá Cây (Foliage)', b: 0, c: 10, s: 20, w: -4, v: 5 },
                            { name: 'Thu Vàng Ấm Áp (Autumn Gold)', b: 3, c: 12, s: 14, w: 22, v: 10 },
                            { name: 'Tách Màu Đỏ Nổi Bật (Red Pop)', b: 0, c: 18, s: 16, w: 4, v: 14 },
                            { name: 'Giảm Ám Vàng Đèn Trong Nhà', b: 4, c: 8, s: -4, w: -18, v: 0 },
                          ].map((hslPreset) => (
                            <button
                              key={hslPreset.name}
                              type="button"
                              onClick={() => {
                                pushUndoSnapshot(undefined, 'global:hsl');
                                setGlobalAdjustments((prev) => ({
                                  ...prev,
                                  enabled: true,
                                  brightness: hslPreset.b,
                                  contrast: hslPreset.c,
                                  saturation: hslPreset.s,
                                  warmth: hslPreset.w,
                                  vignette: hslPreset.v,
                                }));
                              }}
                              className="p-2 rounded border bg-[#22222A] border-[#30303C] text-[#D4D4D8] hover:border-[#00CAE0] text-left cursor-pointer"
                            >
                              <div className="text-[11px] leading-snug line-clamp-2 font-medium text-white">
                                🌈 {hslPreset.name}
                              </div>
                              <div className="text-[9.5px] text-[#00CAE0] mt-0.5">
                                Nhấp để áp dụng chuẩn màu
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {(
                        [
                          { key: 'brightness', label: 'Độ sáng', min: -100, max: 100 },
                          { key: 'contrast', label: 'Tương phản', min: -100, max: 100 },
                          { key: 'saturation', label: 'Độ bão hòa', min: -100, max: 100 },
                          { key: 'warmth', label: 'Nhiệt độ màu', min: -100, max: 100 },
                          { key: 'vignette', label: 'Viền tối', min: -100, max: 100 },
                        ] as const
                      ).map((slider) => (
                        <div
                          key={slider.key}
                          data-no-marquee="true"
                          className="flex items-center justify-between gap-1.5"
                        >
                          <span className="text-[#A1A1AA] w-20 shrink-0 truncate">{slider.label}</span>
                          <input
                            type="range"
                            min={slider.min}
                            max={slider.max}
                            value={globalAdjustments[slider.key]}
                            onChange={(e) => {
                              pushUndoSnapshot(undefined, `global:${slider.key}`);
                              setGlobalAdjustments((prev) => ({
                                ...prev,
                                [slider.key]: Number(e.target.value),
                              }));
                            }}
                            className="flex-1 min-w-0 accent-[#00CAE0]"
                          />
                          <NumericBoxWithSteppers
                            value={globalAdjustments[slider.key]}
                            min={slider.min}
                            max={slider.max}
                            step={1}
                            widthClass="w-16"
                            ariaLabel={slider.label}
                            onChange={(val) => {
                              pushUndoSnapshot(undefined, `global:${slider.key}`);
                              setGlobalAdjustments((prev) => ({
                                ...prev,
                                [slider.key]: val,
                              }));
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* CYAN MARQUEE SELECTION OVERLAY IN ZONE 1 (Identical style to Timeline Marquee) */}
                  {resourceMarqueeBox && (
                    <div
                      data-testid="resource-marquee-box"
                      style={{
                        left: `${Math.min(resourceMarqueeBox.startX, resourceMarqueeBox.currX)}px`,
                        top: `${Math.min(resourceMarqueeBox.startY, resourceMarqueeBox.currY)}px`,
                        width: `${Math.abs(resourceMarqueeBox.currX - resourceMarqueeBox.startX)}px`,
                        height: `${Math.abs(resourceMarqueeBox.currY - resourceMarqueeBox.startY)}px`,
                      }}
                      className="absolute pointer-events-none z-50 border border-[#00CAE0] bg-[#00CAE0]/15 rounded-xs shadow-sm"
                    />
                  )}

                  {/* FLOATING GHOST BADGE WHEN DRAGGING SELECTED RESOURCES DOWN TO TIMELINE */}
                  {resourceTimelineDragGhost && (
                    <div
                      style={{
                        left: `${resourceTimelineDragGhost.x + 12}px`,
                        top: `${resourceTimelineDragGhost.y + 12}px`,
                      }}
                      className="fixed pointer-events-none z-50 px-2.5 py-1 rounded bg-[#00CAE0] text-[#071013] font-bold text-xs shadow-lg border border-white/40"
                    >
                      ⤓ {resourceTimelineDragGhost.label}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* VERTICAL SPLITTER 1: ZONE 1 <-> ZONE 2 */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={
                language === 'en'
                  ? 'Resize Resource and Preview width (double-click to reset)'
                  : 'Kéo để chỉnh chiều rộng Kho tài nguyên và Preview (nhấp đúp đặt lại)'
              }
              title={
                language === 'en'
                  ? 'Drag to resize left panel • Double-click to reset'
                  : 'Kéo trái/phải chỉnh chiều rộng • Nhấp đúp để đặt lại'
              }
              onMouseDown={(e) => handleStartHorizontalZoneSplit('left', e)}
              onDoubleClick={() => saveWorkspaceCols({ leftPct: 33.3, rightPct: 25 })}
              className={`hidden md:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center group transition-colors ${
                themeMode === 'light' ? 'hover:bg-[#00CAE0]/20' : 'hover:bg-[#00CAE0]/25'
              }`}
            >
              <div
                className={`w-0.5 h-12 rounded-full transition-colors ${
                  themeMode === 'light'
                    ? 'bg-[#CBD5E1] group-hover:bg-[#00CAE0]'
                    : 'bg-[#2E303B] group-hover:bg-[#00CAE0]'
                }`}
              />
            </div>

            {/* ZONE 2: CENTER REAL-TIME VIDEO PREVIEW PLAYER (Flex fill) */}
            <div className="relative w-full max-w-full h-[32vh] min-h-[190px] max-h-[290px] md:h-full md:max-h-none md:flex-1 md:min-w-0 min-h-0 overflow-hidden shrink-0">
              {missingMediaClips.length > 0 && (
                <div
                  className={`absolute top-10 left-3 right-3 max-w-[calc(100%-24px)] z-40 px-3 py-2 rounded-xl border shadow-lg backdrop-blur-md flex flex-wrap items-center justify-between gap-2 text-xs overflow-hidden ${
                    themeMode === 'light'
                      ? 'bg-amber-50/95 border-amber-300 text-amber-950'
                      : 'bg-[#1D1710]/95 border-amber-500/45 text-amber-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold truncate">
                      {language === 'en'
                        ? `Missing local media (${missingMediaClips.length} file): ${missingMediaClips.map((m) => m.name).join(', ')}`
                        : `Thiếu tệp gốc trên thiết bị (${missingMediaClips.length} tệp): ${missingMediaClips.map((m) => m.name).join(', ')}`}
                    </div>
                    <div className="text-[10.5px] opacity-85 truncate">
                      {language === 'en'
                        ? 'Synced metadata from cloud — re-select the original file to resume smooth playback.'
                        : 'Dự án đồng bộ từ đám mây — hãy chọn lại tệp gốc từ máy để phát video & xuất bình thường.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      ref={relinkMediaInputRef}
                      type="file"
                      multiple
                      accept="video/*,audio/*,image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const files = e.target.files;
                        e.target.value = '';
                        await handleRelinkProjectMediaFiles(files);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        pendingRelinkTargetRef.current = null;
                        relinkMediaInputRef.current?.click();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#00CAE0] hover:bg-[#1BE3F5] text-[#071013] font-bold text-[11px] cursor-pointer"
                    >
                      {language === 'en' ? 'Relink File' : 'Chọn lại tệp gốc'}
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveMissingProjectMedia}
                      className={`px-2.5 py-1 rounded-lg border font-semibold text-[11px] cursor-pointer ${
                        themeMode === 'light'
                          ? 'bg-red-100 hover:bg-red-200 text-red-700 border-red-300'
                          : 'bg-red-500/20 hover:bg-red-500/30 text-red-300 border-red-400/35'
                      }`}
                    >
                      {language === 'en' ? 'Remove Missing' : 'Xóa tệp thiếu'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMissingMediaClips([])}
                      className="px-2 py-1 rounded-lg border border-current/25 text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
                    >
                      {language === 'en' ? 'Dismiss' : 'Ẩn'}
                    </button>
                  </div>
                </div>
              )}
              <VideoPreviewCanvas
                themeMode={themeMode}
                isCropMode={isPreviewCropMode}
                onToggleCropMode={(next) =>
                  setIsPreviewCropMode((prev) => (typeof next === 'boolean' ? next : !prev))
                }
                onUpdateClipCrop={(clipId, crop) => {
                  commitClips(
                    (prev) =>
                      prev.map((c) =>
                        c.id === clipId
                          ? {
                              ...c,
                              cropLeft: crop.cropLeft,
                              cropTop: crop.cropTop,
                              cropRight: crop.cropRight,
                              cropBottom: crop.cropBottom,
                              ...(crop.cropAspectPreset
                                ? { cropAspectPreset: crop.cropAspectPreset }
                                : {}),
                            }
                          : c
                      ),
                    `canvas-crop:${clipId}`
                  );
                }}
                playheadSec={playheadSec}
                totalDurationSec={totalTimelineDuration}
                fps={30}
                isPlaying={isPlaying}
                playbackRate={monitorSpeed}
                onPlaybackRateChange={setMonitorSpeed}
                aspectRatio={aspectRatio}
                previewQuality={previewQuality}
                proxyEnabled={proxyEnabled}
                selectedClipId={selectedClipId}
                selectedClip={currentClip}
                activeVideoClip={activeVideoClip}
                prevVideoClip={prevVideoClip}
                nextVideoClip={nextVideoClip}
                activeOverlayClip={activeOverlayClip}
                activeSubtitleClip={activeSubtitleClip}
                activeAudioClip={activeAudioClip}
                activeClipsAtPlayhead={activeClipsAtPlayhead}
                allClips={effectiveTimelineClips}
                videoTrackHidden={trackHidden[0]}
                videoTrackMuted={effectiveTrackMuted[0]}
                overlayTrackHidden={trackHidden[3]}
                textTrackHidden={trackHidden[2]}
                audioTrackMuted={effectiveTrackMuted[1]}
                trackMutedMap={effectiveTrackMuted}
                trackHiddenMap={trackHidden}
                soloTrackIdx={soloTrackIdx}
                globalAdjustments={globalAdjustments}
                blurredPadding916={blurredPadding916}
                previewMode={previewMode}
                sourcePreviewMedia={sourcePreviewMedia}
                onExitSourcePreview={exitSourcePreview}
                onTogglePlay={() => {
                  if (previewMode === 'SOURCE') exitSourcePreview();
                  handleTogglePlay();
                }}
                onMediaLoadError={(clipId, clipName) => {
                  setMissingMediaClips((prev) =>
                    prev.some((m) => m.clipId === clipId)
                      ? prev
                      : [...prev, { clipId, name: clipName }]
                  );
                }}
                onOpenTextEditor={(clipId) => {
                  setSelectedClipId(clipId);
                  setSelectedClipIds([clipId]);
                  setInspectorMode('clip');
                  setTimeout(() => {
                    const el = document.querySelector<HTMLInputElement>(
                      'input[data-pc-text-editor="true"]'
                    );
                    if (el) {
                      el.focus();
                      el.select();
                    }
                  }, 60);
                }}
                onStepFrame={(delta) =>
                  setPlayheadSec((prev) => Math.max(0, Number((prev + delta / 30).toFixed(3))))
                }
                onAspectRatioChange={(nextRatio) => {
                  pushUndoSnapshot(undefined, 'aspect-ratio');
                  setAspectRatio(nextRatio);
                }}
                onDetectedClipDimensions={(clipId, width, height, detectedRatio) => {
                  setClips((prev) =>
                    prev.map((c) =>
                      c.id === clipId && (!c.mediaWidth || !c.mediaHeight || !c.nativeAspectRatio)
                        ? {
                            ...c,
                            mediaWidth: c.mediaWidth || width,
                            mediaHeight: c.mediaHeight || height,
                            nativeAspectRatio: c.nativeAspectRatio || detectedRatio,
                          }
                        : c
                    )
                  );
                }}
                onPreviewQualityChange={setPreviewQuality}
                onJumpToTimecode={(sec) => {
                  setPlayheadSec(sec);
                }}
                onSelectClipFromCanvas={(clipId) => {
                  const normId = clipId || null;
                  setSelectedClipId(normId);
                  setSelectedClipIds(normId ? [normId] : []);
                  if (normId) setInspectorMode('clip');
                }}
                onCanvasDragStart={() => {
                  pushUndoSnapshot();
                }}
                onUpdateSpecificClipTransform={(
                  clipId,
                  posX,
                  posY,
                  scale,
                  rotation,
                  flipH,
                  flipV
                ) => {
                  commitClips(
                    (prev) =>
                      prev.map((c) =>
                        c.id === clipId
                          ? {
                              ...c,
                              posX,
                              posY,
                              ...(scale !== undefined
                                ? {
                                    scale,
                                    scaleX: scale,
                                    scaleY: scale,
                                    cropRatio: Number((scale / 100).toFixed(2)),
                                  }
                                : {}),
                              ...(rotation !== undefined ? { rotation } : {}),
                              ...(flipH !== undefined ? { flipH } : {}),
                              ...(flipV !== undefined ? { flipV } : {}),
                            }
                          : c
                      ),
                    `canvas-drag:${clipId}`
                  );
                }}
                onDirectTransformChange={(posX, posY, scale, rotation, flipH, flipV) => {
                  if (!currentClip) return;
                  commitClips(
                    (prev) =>
                      prev.map((c) =>
                        c.id === currentClip.id
                          ? {
                              ...c,
                              posX,
                              posY,
                              ...(scale !== undefined
                                ? {
                                    scale,
                                    scaleX: scale,
                                    scaleY: scale,
                                    cropRatio: Number((scale / 100).toFixed(2)),
                                  }
                                : {}),
                              ...(rotation !== undefined ? { rotation } : {}),
                              ...(flipH !== undefined ? { flipH } : {}),
                              ...(flipV !== undefined ? { flipV } : {}),
                            }
                          : c
                      ),
                    `canvas-drag:${currentClip.id}`
                  );
                }}
                onExportStillFrame={handleCaptureCover}
                onUpdateClipText={(clipId, newText, newSubText) => {
                  commitClips(
                    (prev) =>
                      prev.map((c) => {
                        if (c.id !== clipId) return c;
                        if (c.stickerEmoji) {
                          return {
                            ...c,
                            stickerText: newText,
                            ...(newSubText !== undefined ? { stickerSubText: newSubText } : {}),
                            name: newText
                              ? `${c.stickerEmoji} ${newText}`
                              : c.name,
                          };
                        }
                        return { ...c, subtitleText: newText, name: newText || 'Phụ đề' };
                      }),
                    `inline-text:${clipId}`
                  );
                }}
                onSplitAtPlayhead={() => {
                  handleSplitAtTime(playheadSec, false);
                }}
                onDeleteSelected={() => {
                  handleDeleteMediaCardsAndClips();
                }}
                onQuickFlipH={() => {
                  if (!currentClip) return;
                  updateSelectedClipProp('flipH', !currentClip.flipH);
                  showToast(
                    language === 'en'
                      ? 'Flipped clip horizontally!'
                      : 'Đã lật ngang (Mirror) khung hình!'
                  );
                }}
                onQuickFlipV={() => {
                  if (!currentClip) return;
                  updateSelectedClipProp('flipV', !currentClip.flipV);
                  showToast(
                    language === 'en'
                      ? 'Flipped clip vertically!'
                      : 'Đã lật dọc khung hình!'
                  );
                }}
                onQuickRotate90={() => {
                  if (!currentClip) return;
                  updateSelectedClipProp('rotation', ((currentClip.rotation ?? 0) + 90) % 360);
                  showToast(
                    language === 'en'
                      ? 'Rotated clip +90°!'
                      : 'Đã xoay khung hình +90°!'
                  );
                }}
                onQuickAddText={() => {
                  const newId = `txt-quick-${Date.now()}`;
                  const defaultText = language === 'en' ? 'Enter text' : 'Nhập văn bản';
                  const startAt = Number(playheadSec.toFixed(2));
                  const allocatedTrack = allocateNonOverlappingTextTrackIndex(
                    clipsRef.current,
                    startAt,
                    4.0,
                    2
                  );
                  const newClip: TimelineClip = {
                    id: newId,
                    name: defaultText,
                    filePath: '',
                    trackIndex: allocatedTrack,
                    startTime: startAt,
                    duration: 4.0,
                    sourceIn: 0,
                    speed: 1.0,
                    volume: 100,
                    flipH: false,
                    cropRatio: 1.0,
                    subtitleText: defaultText,
                    fontFamily: quickTextFontFamily,
                    fontSize: 30,
                    textColor: quickTextColor,
                    textStrokeColor: '#000000',
                    textBold: quickTextBold,
                    textItalic: quickTextItalic,
                    textShadow: quickTextShadow,
                    colorHex: '#A45A49',
                  };
                  ensureTracksForClips([newClip]);
                  commitClips((prev) => {
                    const safeTrack = allocateNonOverlappingTextTrackIndex(prev, startAt, 4.0, 2);
                    return [...prev, safeTrack === newClip.trackIndex ? newClip : { ...newClip, trackIndex: safeTrack }];
                  });
                  setSelectedClipId(newId);
                  setSelectedClipIds([newId]);
                  setInspectorMode('clip');
                  showToast(
                    language === 'en'
                      ? `Added text layer at ${playheadSec.toFixed(1)}s!`
                      : `Đã chèn chữ tại ${playheadSec.toFixed(1)}s!`
                  );
                }}
                onQuickAddSticker={() => {
                  handlePushResourceIdsToTimeline(['stk-badge-sub-red'], 3, playheadSec);
                }}
                language={language}
                canvasRefExternal={previewCanvasRef}
                exportDimensionsOverride={exportDimensionsOverride}
              />
            </div>

            {/* VERTICAL SPLITTER 2: ZONE 2 <-> ZONE 3 */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={
                language === 'en'
                  ? 'Resize Preview and Inspector width (double-click to reset)'
                  : 'Kéo để chỉnh chiều rộng Preview và Inspector (nhấp đúp đặt lại)'
              }
              title={
                language === 'en'
                  ? 'Drag to resize inspector panel • Double-click to reset'
                  : 'Kéo trái/phải chỉnh chiều rộng • Nhấp đúp để đặt lại'
              }
              onMouseDown={(e) => handleStartHorizontalZoneSplit('right', e)}
              onDoubleClick={() => saveWorkspaceCols({ leftPct: 33.3, rightPct: 25 })}
              className={`hidden md:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center group transition-colors ${
                themeMode === 'light' ? 'hover:bg-[#00CAE0]/20' : 'hover:bg-[#00CAE0]/25'
              }`}
            >
              <div
                className={`w-0.5 h-12 rounded-full transition-colors ${
                  themeMode === 'light'
                    ? 'bg-[#CBD5E1] group-hover:bg-[#00CAE0]'
                    : 'bg-[#2E303B] group-hover:bg-[#00CAE0]'
                }`}
              />
            </div>

            {/* ZONE 3: RIGHT CONTEXT-AWARE INSPECTOR PANEL (Resizable) */}
            <section
              aria-label="Bảng thuộc tính Inspector"
              className={`hidden md:flex md:shrink-0 md:min-w-0 tdocut-zone-right flex-col border rounded overflow-hidden text-xs min-h-0 ${
                themeMode === 'light'
                  ? 'bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
                  : 'bg-[#18181C] border-[#2B2B30] text-[#EDEDF0]'
              }`}
            >
              {inspectorMode === 'project_details' || !currentClip ? (
                /* PROJECT DETAILS MODE (Chi tiết dự án + Sửa đổi Proxy/Color Space) */
                <div className="flex flex-col h-full">
                  <div className={`flex items-center justify-between px-3 h-8 border-b ${
                    themeMode === 'light' ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-[#2B2B30] bg-[#141418]'
                  }`}>
                    <span className="font-semibold text-[#00CAE0]">Chi tiết</span>
                    {currentClip && (
                      <button
                        type="button"
                        onClick={() => setInspectorMode('clip')}
                        className={`text-[11px] cursor-pointer ${
                          themeMode === 'light' ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        Đóng
                      </button>
                    )}
                  </div>
                  <div className="flex-1 p-3.5 space-y-2.5 text-[11px] overflow-y-auto">
                    <div className="grid grid-cols-3 gap-2">
                      <span className={themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}>Tên:</span>
                      <span className={`col-span-2 font-medium ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                        {projectName || (language === 'en' ? 'Enter project name' : 'Nhập tên dự án')}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className={themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}>
                        {language === 'en' ? 'Path:' : 'Đường dẫn:'}
                      </span>
                      <span className={`col-span-2 break-all font-mono text-[10px] ${themeMode === 'light' ? 'text-[#334155]' : 'text-[#A1A1AA]'}`}>
                        {getProjectFullDirPath(projectName || 'Dự án 1')}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 items-center gap-2">
                      <span className={themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}>Không gian màu:</span>
                      <select
                        aria-label="Không gian màu dự án"
                        value={projectColorSpace}
                        onChange={(e) => {
                          pushUndoSnapshot(undefined, 'project:colorspace');
                          setProjectColorSpace(e.target.value as 'Rec.709 SDR' | 'Rec.2020 HDR');
                        }}
                        className={`col-span-2 font-mono text-[11px] rounded px-1.5 py-0.5 border cursor-pointer ${
                          themeMode === 'light'
                            ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                            : 'bg-[#181A22] border-[#2E3140] text-white'
                        }`}
                      >
                        <option value="Rec.709 SDR">Rec.709 SDR</option>
                        <option value="Rec.2020 HDR">Rec.2020 HDR</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className={themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}>Proxy (Chống giật):</span>
                      <span className="col-span-2 font-mono text-[#00CAE0]">
                        {proxyEnabled ? 'Đã bật (540P H.264)' : 'Đã tắt'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className={themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}>Số clip Timeline:</span>
                      <span className="col-span-2 font-mono text-[#00CAE0]">
                        {sequenceDiagnostics.videoTrack0Count + sequenceDiagnostics.overlayClipCount} video ·{' '}
                        {sequenceDiagnostics.audioClipCount} audio · {sequenceDiagnostics.captionClipCount} text
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <span className={themeMode === 'light' ? 'text-[#64748B]' : 'text-[#71717A]'}>Tỷ lệ khung hình:</span>
                      <span className={`col-span-2 font-mono ${themeMode === 'light' ? 'text-[#0F172A]' : 'text-white'}`}>
                        {aspectRatio === 'original' ? 'Tỉ lệ gốc' : aspectRatio} · 30.00 FPS
                      </span>
                    </div>

                    <div className={`p-2.5 rounded border space-y-1.5 ${
                      themeMode === 'light'
                        ? 'bg-[#F8FAFC] border-[#E2E8F0]'
                        : 'bg-[#141418] border-[#2A2B34]'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[11px] text-[#00CAE0]">
                          Kiểm tra Trước Khi Xuất (Diagnostics)
                        </span>
                        <span className={`text-[10px] font-mono font-bold ${
                          sequenceDiagnostics.warnings.length > 0 ? 'text-amber-400' : 'text-emerald-400'
                        }`}>
                          {sequenceDiagnostics.warnings.length > 0
                            ? `${sequenceDiagnostics.warnings.length} cảnh báo`
                            : 'Sẵn sàng'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[10px] font-mono text-[#9CA3AF]">
                        <span>PIP/Overlay: {sequenceDiagnostics.overlayClipCount}</span>
                        <span
                          title={
                            sequenceDiagnostics.videoDurationSec > 0 &&
                            Math.abs(totalTimelineDuration - sequenceDiagnostics.videoDurationSec) > 0.2
                              ? `Timeline: ${formatHumanDuration(totalTimelineDuration, language)} · Video chính: ${formatHumanDuration(sequenceDiagnostics.videoDurationSec, language)}`
                              : undefined
                          }
                        >
                          Thời lượng: {formatHumanDuration(totalTimelineDuration, language)}
                        </span>
                        <span>Tắt tiếng: {sequenceDiagnostics.mutedClipCount}</span>
                        <span>Đã vô hiệu: {sequenceDiagnostics.disabledClipCount}</span>
                      </div>
                      {sequenceDiagnostics.warnings.length > 0 && (
                        <ul className="space-y-0.5 pt-1 border-t border-[#262630] text-[10px] text-amber-400">
                          {sequenceDiagnostics.warnings.map((w) => (
                            <li key={w} className="flex items-start gap-1.5">
                              <span className="shrink-0">-</span>
                              <span>{w}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className={`pt-3 border-t space-y-2 ${themeMode === 'light' ? 'border-[#E2E8F0]' : 'border-[#2B2B30]'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setIsSettingsModalOpen(true)}
                          className={`flex-1 py-1.5 px-3 rounded font-medium cursor-pointer border ${
                            themeMode === 'light'
                              ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] border-[#CBD5E1]'
                              : 'bg-[#26262F] hover:bg-[#32323E] text-white border-[#3A3A48]'
                          }`}
                        >
                          Sửa đổi (Cài đặt & Proxy)
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleClearAllSampleData}
                        className="w-full py-2 px-3 bg-[#2E1D22] hover:bg-[#3F232B] text-[#F87171] border border-[#F87171]/40 font-semibold rounded flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa sạch dữ liệu mẫu / Tạo dự án trắng</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : Boolean(currentClip.subtitleText) ||
                (currentClip.trackIndex === 2 &&
                  !currentClip.stickerEmoji &&
                  (!currentClip.stickerType || currentClip.stickerType === 'none')) ? (
                /* DEDICATED TEXT & SUBTITLE INSPECTOR MODE (Văn bản: Cơ bản | Bong bóng | Hiệu ứng | Đọc TTS) */
                <div className="flex flex-col h-full">
                  <div className={`flex items-center justify-between px-3 h-8 border-b shrink-0 ${
                    themeMode === 'light' ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#141418] border-[#2B2B30]'
                  }`}>
                    <span className="font-semibold text-[#00CAE0]">Văn bản (Text Inspector)</span>
                    <span className={`text-[10px] font-mono truncate max-w-28 ${
                      themeMode === 'light' ? 'text-[#64748B]' : 'text-[#9CA3AF]'
                    }`}>
                      {currentClip.name}
                    </span>
                  </div>

                  <div className={`grid grid-cols-4 gap-1 p-1.5 border-b shrink-0 ${
                    themeMode === 'light' ? 'bg-[#F1F5F9] border-[#E2E8F0]' : 'bg-[#121216] border-[#27272F]'
                  }`}>
                    {(
                      [
                        { id: 'basic', label: 'Cơ bản' },
                        { id: 'bubble', label: 'Bong bóng' },
                        { id: 'effects', label: 'Hiệu ứng' },
                        { id: 'tts', label: 'Đọc TTS' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setTextSubTab(st.id)}
                        className={`py-1 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                          textSubTab === st.id
                            ? themeMode === 'light'
                              ? 'bg-white text-[#0F766E] font-semibold shadow-xs border border-[#5EEAD4]'
                              : 'bg-[#26262F] text-[#00CAE0] font-semibold'
                            : themeMode === 'light'
                            ? 'text-[#64748B] hover:text-[#0F172A]'
                            : 'text-[#8E8E93] hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <div ref={inspectorScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 text-[11px]">
                    {textSubTab === 'basic' && (
                      <>
                        <div className="space-y-1">
                          <span className="text-[#A1A1AA]">Nội dung văn bản / Phụ đề:</span>
                          <textarea
                            rows={2}
                            value={currentClip.subtitleText ?? currentClip.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              commitClips((prev) =>
                                prev.map((c) =>
                                  c.id === currentClip.id
                                    ? { ...c, subtitleText: val, name: val || 'Phụ đề' }
                                    : c
                                ),
                                `clip:${currentClip.id}:subtitleText`
                              );
                            }}
                            className="w-full px-2.5 py-1.5 bg-[#121216] border border-[#343440] focus:border-[#00CAE0] rounded text-white resize-none"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#A1A1AA]">Phông chữ:</span>
                            <select
                              value={currentClip.fontFamily || STUDIO_FONT_CATALOG[0].cssFamily}
                              onChange={(e) => {
                                void ensureStudioFontsLoaded([e.target.value]);
                                updateSelectedClipProp('fontFamily', e.target.value);
                              }}
                              style={{ fontFamily: currentClip.fontFamily || STUDIO_FONT_CATALOG[0].cssFamily }}
                              className="flex-1 min-w-0 bg-[#222228] border border-[#30303A] rounded px-2 py-1 text-white cursor-pointer"
                            >
                              {STUDIO_FONT_CATALOG.map((f) => (
                                <option key={f.id} value={f.cssFamily} style={{ fontFamily: f.cssFamily }}>
                                  {f.label} ({f.tag})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateSelectedClipProp('textBold', !currentClip.textBold)}
                            className={`py-1 rounded border text-[11px] font-bold cursor-pointer ${
                              currentClip.textBold
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : 'bg-[#222228] border-[#30303A] text-[#A1A1AA]'
                            }`}
                            title="In đậm (Bold)"
                          >
                            B Đậm
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelectedClipProp('textItalic', !currentClip.textItalic)}
                            className={`py-1 rounded border text-[11px] italic font-serif cursor-pointer ${
                              currentClip.textItalic
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : 'bg-[#222228] border-[#30303A] text-[#A1A1AA]'
                            }`}
                            title="In nghiêng (Italic)"
                          >
                            I Nghiêng
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelectedClipProp('textUnderline', !currentClip.textUnderline)}
                            className={`py-1 rounded border text-[11px] underline cursor-pointer ${
                              currentClip.textUnderline
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : 'bg-[#222228] border-[#30303A] text-[#A1A1AA]'
                            }`}
                            title="Gạch chân (Underline)"
                          >
                            U Gạch
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSelectedClipProp('textShadow', !(currentClip.textShadow !== false))}
                            className={`py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                              currentClip.textShadow !== false
                                ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                : 'bg-[#222228] border-[#30303A] text-[#A1A1AA]'
                            }`}
                            title="Đổ bóng chữ"
                          >
                            S Bóng
                          </button>
                        </div>

                        {/* Text Alignment */}
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'left', label: 'Căn Trái' },
                              { id: 'center', label: 'Căn Giữa' },
                              { id: 'right', label: 'Căn Phải' },
                            ] as const
                          ).map((al) => (
                            <button
                              key={al.id}
                              type="button"
                              onClick={() => updateSelectedClipProp('textAlign', al.id)}
                              className={`py-1 rounded border text-[10.5px] font-medium cursor-pointer ${
                                (currentClip.textAlign || 'center') === al.id
                                  ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0]'
                                  : 'bg-[#222228] border-[#30303A] text-[#A1A1AA]'
                              }`}
                            >
                              {al.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0">Cỡ chữ</span>
                          <input
                            type="range"
                            min={14}
                            max={120}
                            value={currentClip.fontSize ?? 28}
                            onChange={(e) =>
                              updateSelectedClipProp('fontSize', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <NumericBoxWithSteppers
                            value={currentClip.fontSize ?? 28}
                            min={14}
                            max={120}
                            step={1}
                            widthClass="w-16"
                            ariaLabel="Cỡ chữ"
                            onChange={(val) => updateSelectedClipProp('fontSize', val)}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0">Độ mờ</span>
                          <input
                            type="range"
                            min={5}
                            max={100}
                            value={currentClip.opacity ?? 100}
                            onChange={(e) =>
                              updateSelectedClipProp('opacity', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <NumericBoxWithSteppers
                            value={currentClip.opacity ?? 100}
                            min={5}
                            max={100}
                            step={5}
                            unit="%"
                            widthClass="w-16"
                            ariaLabel="Độ mờ chữ"
                            onChange={(val) => updateSelectedClipProp('opacity', val)}
                          />
                        </div>

                        {/* Text Color Quick Swatches + Picker */}
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] shrink-0">Màu chữ:</span>
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            {TEXT_COLOR_SWATCHES.slice(0, 7).map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                aria-label={`Màu chữ ${hex}`}
                                onClick={() => updateSelectedClipProp('textColor', hex)}
                                style={{ backgroundColor: hex }}
                                className={`w-4 h-4 rounded-full border cursor-pointer ${
                                  (currentClip.textColor || '#FFFFFF').toUpperCase() === hex
                                    ? 'border-[#00CAE0] ring-2 ring-[#00CAE0]/40'
                                    : 'border-white/25'
                                }`}
                              />
                            ))}
                            <input
                              type="color"
                              aria-label="Màu chữ tùy chỉnh"
                              value={/^#[0-9a-fA-F]{6}$/.test(currentClip.textColor || '') ? currentClip.textColor : '#FFFFFF'}
                              onChange={(e) =>
                                updateSelectedClipProp('textColor', e.target.value.toUpperCase())
                              }
                              className="w-6 h-5 bg-transparent cursor-pointer"
                            />
                          </div>
                        </div>

                        {/* Outline Color + Thickness */}
                        <div className="p-2 rounded bg-[#181920] border border-[#2C2D38] space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[#D4D4D8] font-medium">Viền chữ (Outline)</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const isOff = (currentClip.textStrokeWidth ?? 3) === 0;
                                  updateSelectedClipProp('textStrokeWidth', isOff ? 3 : 0);
                                  if (isOff && (!currentClip.textStrokeColor || currentClip.textStrokeColor === 'transparent')) {
                                    updateSelectedClipProp('textStrokeColor', '#000000');
                                  }
                                }}
                                className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                                  (currentClip.textStrokeWidth ?? 3) === 0
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-[#00CAE0]/20 text-[#00CAE0]'
                                }`}
                              >
                                {(currentClip.textStrokeWidth ?? 3) === 0 ? 'Đang tắt' : 'Đang bật'}
                              </button>
                              <input
                                type="color"
                                aria-label="Màu viền chữ"
                                value={/^#[0-9a-fA-F]{6}$/.test(currentClip.textStrokeColor || '') ? currentClip.textStrokeColor : '#000000'}
                                onChange={(e) => {
                                  updateSelectedClipProp('textStrokeColor', e.target.value.toUpperCase());
                                  if ((currentClip.textStrokeWidth ?? 0) === 0) {
                                    updateSelectedClipProp('textStrokeWidth', 3);
                                  }
                                }}
                                className="w-6 h-5 bg-transparent cursor-pointer"
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#A1A1AA] w-16 shrink-0">Độ dày</span>
                            <input
                              type="range"
                              min={0}
                              max={16}
                              step={0.5}
                              value={currentClip.textStrokeWidth ?? 3}
                              onChange={(e) =>
                                updateSelectedClipProp('textStrokeWidth', Number(e.target.value))
                              }
                              className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                            />
                            <span className="text-[10px] font-mono w-10 text-right text-[#00CAE0]">
                              {currentClip.textStrokeWidth ?? 3}px
                            </span>
                          </div>
                        </div>

                        {/* Text Background Box & Opacity + Shadow Blur */}
                        <div className="p-2 rounded bg-[#181920] border border-[#2C2D38] space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[#D4D4D8] font-medium">Nền chữ &amp; Đổ bóng</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedClipProp(
                                    'textBgColor',
                                    currentClip.textBgColor && currentClip.textBgColor !== 'transparent'
                                      ? ''
                                      : '#0F172A'
                                  )
                                }
                                className={`px-1.5 py-0.5 rounded text-[9.5px] cursor-pointer ${
                                  !currentClip.textBgColor || currentClip.textBgColor === 'transparent'
                                    ? 'bg-[#252834] text-[#94A3B8]'
                                    : 'bg-[#00CAE0]/20 text-[#00CAE0]'
                                }`}
                              >
                                {!currentClip.textBgColor || currentClip.textBgColor === 'transparent' ? 'Không nền' : 'Có nền'}
                              </button>
                              <input
                                type="color"
                                aria-label="Màu nền chữ"
                                value={/^#[0-9a-fA-F]{6}$/.test(currentClip.textBgColor || '') ? currentClip.textBgColor : '#0F172A'}
                                onChange={(e) => updateSelectedClipProp('textBgColor', e.target.value.toUpperCase())}
                                className="w-6 h-5 bg-transparent cursor-pointer"
                                title="Màu nền chữ"
                              />
                              <input
                                type="color"
                                aria-label="Màu đổ bóng chữ"
                                value={/^#[0-9a-fA-F]{6}$/.test(currentClip.textShadowColor || '') ? currentClip.textShadowColor : '#000000'}
                                onChange={(e) => {
                                  updateSelectedClipProp('textShadow', true);
                                  updateSelectedClipProp('textShadowColor', e.target.value.toUpperCase());
                                }}
                                className="w-6 h-5 bg-transparent cursor-pointer"
                                title="Màu bóng (Shadow)"
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#A1A1AA] w-16 shrink-0">Độ mờ nền</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={currentClip.textBgOpacity ?? 85}
                              onChange={(e) => {
                                updateSelectedClipProp('textBgOpacity', Number(e.target.value));
                                if (!currentClip.textBgColor || currentClip.textBgColor === 'transparent') {
                                  updateSelectedClipProp('textBgColor', '#0F172A');
                                }
                              }}
                              className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                            />
                            <span className="text-[10px] font-mono w-10 text-right text-[#00CAE0]">
                              {currentClip.textBgOpacity ?? 85}%
                            </span>
                          </div>
                          {currentClip.textShadow !== false && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[#A1A1AA] w-16 shrink-0">Độ nhòe bóng</span>
                              <input
                                type="range"
                                min={0}
                                max={24}
                                step={1}
                                value={currentClip.textShadowBlur ?? 7}
                                onChange={(e) =>
                                  updateSelectedClipProp('textShadowBlur', Number(e.target.value))
                                }
                                className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                              />
                              <span className="text-[10px] font-mono w-10 text-right text-[#00CAE0]">
                                {currentClip.textShadowBlur ?? 7}px
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0 truncate">Uốn cong</span>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            value={currentClip.textCurveDeg ?? 0}
                            onChange={(e) =>
                              updateSelectedClipProp('textCurveDeg', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <NumericBoxWithSteppers
                            value={currentClip.textCurveDeg ?? 0}
                            min={-180}
                            max={180}
                            step={5}
                            unit="°"
                            widthClass="w-16"
                            ariaLabel="Độ uốn cong chữ"
                            onChange={(val) => updateSelectedClipProp('textCurveDeg', val)}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0 truncate">Giãn chữ</span>
                          <input
                            type="range"
                            min={-2}
                            max={24}
                            step={0.5}
                            value={currentClip.letterSpacing ?? 0}
                            onChange={(e) =>
                              updateSelectedClipProp('letterSpacing', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <span className="text-[10px] font-mono w-11 text-right text-[#D4D4D8]">
                            {currentClip.letterSpacing ?? 0}px
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0 truncate">Giãn dòng</span>
                          <input
                            type="range"
                            min={0.9}
                            max={2.4}
                            step={0.05}
                            value={currentClip.lineHeight ?? 1.25}
                            onChange={(e) =>
                              updateSelectedClipProp('lineHeight', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <span className="text-[10px] font-mono w-11 text-right text-[#D4D4D8]">
                            {(currentClip.lineHeight ?? 1.25).toFixed(2)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-14">Vị trí</span>
                          <div className="flex-1 grid grid-cols-2 gap-1.5">
                            <NumericBoxWithSteppers
                              value={currentClip.posX ?? 0}
                              min={-2000}
                              max={2000}
                              step={5}
                              prefix="X"
                              widthClass="w-full"
                              ariaLabel="Vị trí chữ X"
                              onChange={(val) => updateSelectedClipProp('posX', val)}
                            />
                            <NumericBoxWithSteppers
                              value={currentClip.posY ?? 0}
                              min={-2000}
                              max={2000}
                              step={5}
                              prefix="Y"
                              widthClass="w-full"
                              ariaLabel="Vị trí chữ Y"
                              onChange={(val) => updateSelectedClipProp('posY', val)}
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            commitClips((prev) =>
                              prev.map((c) =>
                                c.trackIndex === 2 || Boolean(c.subtitleText)
                                  ? {
                                      ...c,
                                      fontFamily: currentClip.fontFamily,
                                      textBold: currentClip.textBold,
                                      textItalic: currentClip.textItalic,
                                      textUnderline: currentClip.textUnderline,
                                      textAlign: currentClip.textAlign,
                                      textShadow: currentClip.textShadow,
                                      textShadowColor: currentClip.textShadowColor,
                                      textShadowBlur: currentClip.textShadowBlur,
                                      fontSize: currentClip.fontSize,
                                      opacity: currentClip.opacity,
                                      textColor: currentClip.textColor,
                                      textStrokeColor: currentClip.textStrokeColor,
                                      textStrokeWidth: currentClip.textStrokeWidth,
                                      textBgColor: currentClip.textBgColor,
                                      textBgOpacity: currentClip.textBgOpacity,
                                      letterSpacing: currentClip.letterSpacing,
                                      lineHeight: currentClip.lineHeight,
                                    }
                                  : c
                              )
                            );
                          }}
                          className="w-full py-1.5 px-2 bg-[#00CAE0]/15 hover:bg-[#00CAE0] hover:text-black text-[#00CAE0] border border-[#00CAE0]/40 font-semibold rounded transition-colors cursor-pointer"
                        >
                          Áp dụng cho tất cả phụ đề (Apply to All)
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const { clips: nextClips, adjustedCount } = resolveOverlappingSubtitles(clips);
                            if (adjustedCount > 0) {
                              commitClips(nextClips);
                              showToast(
                                language === 'en'
                                  ? `Resolved ${adjustedCount} overlapping subtitle(s)`
                                  : `Đã tự động tách gọn ${adjustedCount} phụ đề bị chồng chéo`
                              );
                            } else {
                              showToast(
                                language === 'en'
                                  ? 'No overlapping subtitles found'
                                  : 'Các phụ đề hiện tại đã tách gọn, không bị chồng chéo'
                              );
                            }
                          }}
                          className="w-full py-1.5 px-2 bg-[#222228] hover:bg-[#2B2B34] text-[#D4D4D8] border border-[#30303C] text-[10.5px] font-medium rounded transition-colors cursor-pointer"
                        >
                          Khắc phục chồng chéo phụ đề
                        </button>
                      </>
                    )}

                    {textSubTab === 'bubble' && (
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <div className="font-semibold text-white">Kiểu chữ nhanh (Màu &amp; Viền sẵn Aa)</div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {TEXT_QUICK_STYLE_PRESETS.map((st) => {
                              const hasOutline = st.textStrokeWidth > 0 && st.textStrokeColor !== 'transparent';
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  data-keep-dark="true"
                                  title={st.labelVi}
                                  onClick={() => {
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              textColor: st.textColor,
                                              textStrokeColor: st.textStrokeColor,
                                              textStrokeWidth: st.textStrokeWidth,
                                              textShadow: st.textShadow,
                                              textShadowColor: st.textShadowColor,
                                              textBgColor: st.textBgColor,
                                              textBgOpacity: st.textBgOpacity,
                                              textBold: st.textBold,
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="py-1.5 px-1 rounded border border-[#2C2F3D] hover:border-[#00CAE0] bg-[#121319] flex items-center justify-center cursor-pointer"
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
                                    className="text-[13px] leading-none px-1.5 py-0.5 rounded"
                                  >
                                    Aa
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-1.5 pt-2 border-t border-[#2B2B30]">
                          <div className="font-semibold text-white">Khung nền Bong bóng (Text Bubble)</div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {TEXT_BUBBLE_PRESETS.map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => {
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === currentClip.id
                                        ? {
                                            ...c,
                                            textBgColor: b.textBgColor,
                                            textBgOpacity: 100,
                                            textColor: b.textColor,
                                            textStrokeColor: b.textStrokeColor,
                                            textStrokeWidth: b.textStrokeWidth,
                                          }
                                        : c
                                    )
                                  );
                                }}
                                className={`p-2 rounded border text-left cursor-pointer flex items-center justify-between gap-1 ${
                                  (currentClip.textBgColor || '') === b.textBgColor
                                    ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0] font-semibold'
                                    : 'bg-[#222228] border-[#30303A] text-[#D4D4D8]'
                                }`}
                              >
                                <span className="truncate">{b.labelVi}</span>
                                <span
                                  style={{
                                    backgroundColor: b.textBgColor || '#18181B',
                                    color: b.textColor,
                                    borderColor: b.previewBorder,
                                    WebkitTextStroke:
                                      b.textStrokeWidth > 0 && b.textStrokeColor !== 'transparent'
                                        ? `1px ${b.textStrokeColor}`
                                        : undefined,
                                    paintOrder: 'stroke fill',
                                  }}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0"
                                >
                                  Aa
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {textSubTab === 'effects' && (
                      <div className="space-y-2.5">
                        <div className="font-semibold text-white">Mẫu Chữ Nghệ Thuật &amp; Hiệu ứng Động</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { label: 'Trắng Viền Đen', color: '#FFFFFF', stroke: '#000000', shadow: '#000000' },
                            { label: 'Vàng Điện Ảnh', color: '#FACC15', stroke: '#000000', shadow: '#78350F' },
                            { label: 'Neon Cyan Glow', color: '#00CAE0', stroke: '#042F2E', shadow: '#00CAE0' },
                            { label: 'Hồng Cyberpunk', color: '#F472B6', stroke: '#500724', shadow: '#EC4899' },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                commitClips((prev) =>
                                  prev.map((c) =>
                                    c.id === currentClip.id
                                      ? {
                                          ...c,
                                          textColor: preset.color,
                                          textStrokeColor: preset.stroke,
                                          textShadowColor: preset.shadow,
                                        }
                                      : c
                                  )
                                );
                              }}
                              className="p-2 rounded border bg-[#222228] border-[#30303A] hover:border-[#00CAE0] text-left cursor-pointer"
                            >
                              <span style={{ color: preset.color }} className="font-bold">
                                {preset.label}
                              </span>
                            </button>
                          ))}
                        </div>

                        <div className="pt-2 border-t border-[#2B2B30]">
                          <AnimationPicker
                            clip={currentClip}
                            supportsText={Boolean(currentClip.subtitleText)}
                            isLight={themeMode === 'light'}
                            isEn={language === 'en'}
                            onPatch={patchCurrentClip}
                            onApplyToAllText={applyTextAnimationToAll}
                          />
                        </div>
                      </div>
                    )}

                    {textSubTab === 'tts' && (
                      <div className="space-y-2.5">
                        <div className="font-semibold text-white">Chuyển Văn Bản Thành Giọng Nói (TTS)</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={ttsLang}
                            onChange={(e) => setTtsLang(e.target.value)}
                            className="bg-[#18181B] border border-[#32323A] rounded px-2 py-1 text-[11px] text-white"
                          >
                            <option value="vi">Tiếng Việt</option>
                            <option value="en">English</option>
                            <option value="zh">中文</option>
                            <option value="ja">日本語</option>
                            <option value="ko">한국어</option>
                          </select>
                          <select
                            value={ttsPresetId}
                            onChange={(e) => setTtsPresetId(e.target.value)}
                            className="bg-[#18181B] border border-[#32323A] rounded px-2 py-1 text-[11px] text-white"
                          >
                            {TTS_VOICE_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleSpeakSubtitleTts(currentClip.subtitleText || currentClip.name)
                          }
                          className="w-full py-1.5 px-3 bg-[#26262C] hover:bg-[#32323A] text-white font-semibold rounded cursor-pointer"
                        >
                          🔊 Nghe thử (Preview)
                        </button>
                        <button
                          type="button"
                          disabled={insertingAudioNoteId === currentClip.id}
                          onClick={() => handleInsertSingleNoteTtsAudio(currentClip)}
                          className="w-full py-2 px-3 bg-[#00CAE0] hover:bg-[#00D8EE] disabled:opacity-50 text-[#090D12] font-bold rounded cursor-pointer"
                        >
                          {insertingAudioNoteId === currentClip.id
                            ? '⏳ Đang tạo file giọng đọc...'
                            : '+ Tạo giọng đọc & Chèn vào Timeline'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* CLIP INSPECTOR MODE (5 Main Tabs: Video | Âm thanh | Tốc độ | Hiệu ứng động | Điều chỉnh) */
                <>
                  <div className={`flex flex-wrap items-center justify-between gap-0.5 px-1.5 min-h-8 py-0.5 border-b shrink-0 ${
                    themeMode === 'light' ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#141418] border-[#2B2B30]'
                  }`}>
                    {(
                      [
                        { id: 'video', label: 'Video' },
                        { id: 'audio', label: 'Âm thanh' },
                        { id: 'speed', label: 'Tốc độ' },
                        { id: 'animation', label: 'Hiệu ứng động' },
                        { id: 'adjust', label: 'Điều chỉnh' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setInspectorTab(t.id)}
                        className={`px-1.5 py-1 text-[10.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          inspectorTab === t.id
                            ? themeMode === 'light'
                              ? 'text-[#0F766E] border-b-2 border-[#00B8CE] font-semibold'
                              : 'text-[#00CAE0] border-b-2 border-[#00CAE0]'
                            : themeMode === 'light'
                            ? 'text-[#64748B] hover:text-[#0F172A]'
                            : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  {/* Inspector Body */}
                  <div className="flex-1 overflow-y-auto p-3 space-y-3">
                    {inspectorTab === 'video' && (
                      <>
                        {/* 4 Sub-tabs: Cơ bản | Xóa nền | Mặt nạ | Làm mịn */}
                        <div className={`grid grid-cols-4 gap-1 p-0.5 rounded border ${
                          themeMode === 'light' ? 'bg-[#F1F5F9] border-[#CBD5E1]' : 'bg-[#121216] border-[#27272F]'
                        }`}>
                          {(
                            [
                              { id: 'basic', label: 'Cơ bản' },
                              { id: 'cutout', label: 'Xóa nền' },
                              { id: 'mask', label: 'Mặt nạ' },
                              { id: 'enhance', label: 'Làm mịn' },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setVideoSubTab(st.id)}
                              className={`py-1 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                                videoSubTab === st.id
                                  ? themeMode === 'light'
                                    ? 'bg-white text-[#0F172A] shadow-xs'
                                    : 'bg-[#26262F] text-white'
                                  : themeMode === 'light'
                                  ? 'text-[#64748B] hover:text-[#0F172A]'
                                  : 'text-[#8E8E93] hover:text-white'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>

                        {videoSubTab === 'basic' && currentClip && (
                          <div className="space-y-2.5">
                            {Boolean(currentClip.vfx3dConfig) && (
                              <Vfx3dInspectorSection
                                clip={currentClip}
                                themeMode={themeMode}
                                language={language}
                                onUpdateConfig={(nextCfg) => {
                                  updateSelectedClipProp('vfx3dConfig', nextCfg);
                                }}
                              />
                            )}
                            {/* Sticker & Icon Text + Quick Transform Editor when a Sticker/Icon clip is selected */}
                            {Boolean(currentClip.stickerEmoji) && (
                              <div
                                data-testid="sticker-inspector-editor"
                                className={`p-2.5 rounded space-y-2 border ${
                                  themeMode === 'light'
                                    ? 'bg-[#F8FAFC] border-[#00B8CE]/50'
                                    : 'bg-[#121921] border-[#00CAE0]/45'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold text-[#00CAE0] flex items-center gap-1.5">
                                    {extractFlagIsoCode(currentClip.stickerEmoji) ? (
                                      <img
                                        src={getFlagAssetUrl(extractFlagIsoCode(currentClip.stickerEmoji)!)}
                                        alt="Flag"
                                        onError={(ev) => {
                                          const fallback = getFlagGraphicDataUrl(
                                            extractFlagIsoCode(currentClip.stickerEmoji!) || 'VN'
                                          );
                                          if (ev.currentTarget.src !== fallback) {
                                            ev.currentTarget.src = fallback;
                                          }
                                        }}
                                        className="w-5 h-3.5 object-cover rounded shadow-xs"
                                      />
                                    ) : getEmojiAssetUrl(currentClip.stickerEmoji) ? (
                                      <img
                                        src={getEmojiAssetUrl(currentClip.stickerEmoji)!}
                                        alt="Sticker"
                                        className="w-5 h-5 object-contain"
                                      />
                                    ) : (
                                      <span className="text-base leading-none">
                                        {currentClip.stickerEmoji}
                                      </span>
                                    )}
                                    <span className={themeMode === 'light' ? 'text-[#0F172A]' : 'text-[#00CAE0]'}>
                                      Chỉnh sửa Nhãn dán &amp; Biểu tượng
                                    </span>
                                  </span>
                                  <span className={`text-[10px] font-mono ${
                                    themeMode === 'light' ? 'text-[#64748B]' : 'text-[#A1A1AA]'
                                  }`}>
                                    Tỷ lệ {Math.round(currentClip.scale ?? 100)}%
                                  </span>
                                </div>

                                <div className="space-y-1">
                                  <label className={`block text-[10px] ${
                                    themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'
                                  }`}>
                                    Văn bản trên Nhãn dán (Để trống nếu chỉ hiện Icon):
                                  </label>
                                  <input
                                    type="text"
                                    data-testid="sticker-text-input"
                                    value={currentClip.stickerText ?? ''}
                                    placeholder="Nhập chữ hiển thị kèm nhãn dán (VD: SUBSCRIBE, ĐĂNG KÝ...)"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      commitClips(
                                        (prev) =>
                                          prev.map((c) =>
                                            c.id === currentClip.id
                                              ? {
                                                  ...c,
                                                  stickerText: val,
                                                  name: val
                                                    ? `${c.stickerEmoji} ${val}`
                                                    : c.name,
                                                }
                                              : c
                                          ),
                                        `stk-text:${currentClip.id}`
                                      );
                                    }}
                                    className={`w-full px-2 py-1 text-[11px] rounded border ${
                                      themeMode === 'light'
                                        ? 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder-[#94A3B8]'
                                        : 'bg-[#1D242E] border-[#324152] focus:border-[#00CAE0] text-white placeholder-[#71717A]'
                                    }`}
                                  />
                                </div>

                                <div className="space-y-1">
                                  <label className={`block text-[10px] ${
                                    themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'
                                  }`}>
                                    Dòng chữ phụ (Subtext):
                                  </label>
                                  <input
                                    type="text"
                                    data-testid="sticker-subtext-input"
                                    value={currentClip.stickerSubText ?? ''}
                                    placeholder="Dòng mô tả nhỏ bên dưới (Tuỳ chọn)..."
                                    onChange={(e) =>
                                      updateSelectedClipProp('stickerSubText', e.target.value)
                                    }
                                    className={`w-full px-2 py-1 text-[11px] rounded border ${
                                      themeMode === 'light'
                                        ? 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder-[#94A3B8]'
                                        : 'bg-[#1D242E] border-[#324152] focus:border-[#00CAE0] text-white placeholder-[#71717A]'
                                    }`}
                                  />
                                </div>

                                <div className="grid grid-cols-2 gap-2 pt-0.5">
                                  <label className={`flex items-center justify-between gap-1 px-2 py-1 rounded border ${
                                    themeMode === 'light'
                                      ? 'bg-white border-[#CBD5E1] text-[#334155]'
                                      : 'bg-[#1B222C] border-[#2C3746] text-[#D4D4D8]'
                                  }`}>
                                    <span className="text-[10px]">Màu chữ</span>
                                    <input
                                      type="color"
                                      value={currentClip.textColor || '#FFFFFF'}
                                      onChange={(e) =>
                                        updateSelectedClipProp('textColor', e.target.value)
                                      }
                                      className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                                    />
                                  </label>
                                  <label className={`flex items-center justify-between gap-1 px-2 py-1 rounded border ${
                                    themeMode === 'light'
                                      ? 'bg-white border-[#CBD5E1] text-[#334155]'
                                      : 'bg-[#1B222C] border-[#2C3746] text-[#D4D4D8]'
                                  }`}>
                                    <span className="text-[10px]">Màu nền</span>
                                    <input
                                      type="color"
                                      value={currentClip.textBgColor || '#E11D48'}
                                      onChange={(e) =>
                                        updateSelectedClipProp('textBgColor', e.target.value)
                                      }
                                      className="w-5 h-4 bg-transparent border-0 cursor-pointer"
                                    />
                                  </label>
                                </div>

                                {/* Quick Scale / Rotate / Mirror Buttons for Sticker & Icon */}
                                <div className="grid grid-cols-5 gap-1 pt-1">
                                  <button
                                    type="button"
                                    data-testid="sticker-scale-down-btn"
                                    onClick={() => {
                                      const nextScale = Math.max(
                                        15,
                                        Math.round((currentClip.scale ?? 100) - 20)
                                      );
                                      updateSelectedClipProp('scale', nextScale);
                                    }}
                                    className="py-1 px-1.5 bg-[#222B38] hover:bg-[#2D3A4B] text-white rounded text-[10px] font-semibold cursor-pointer"
                                    title="Thu nhỏ nhãn dán (-20%)"
                                  >
                                    − Thu nhỏ
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="sticker-scale-up-btn"
                                    onClick={() => {
                                      const nextScale = Math.min(
                                        500,
                                        Math.round((currentClip.scale ?? 100) + 20)
                                      );
                                      updateSelectedClipProp('scale', nextScale);
                                    }}
                                    className="py-1 px-1.5 bg-[#222B38] hover:bg-[#2D3A4B] text-[#00CAE0] rounded text-[10px] font-semibold cursor-pointer"
                                    title="Phóng to nhãn dán (+20%)"
                                  >
                                    + Phóng to
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="sticker-rotate-btn"
                                    onClick={() => {
                                      const nextRot = ((currentClip.rotation ?? 0) + 45) % 360;
                                      updateSelectedClipProp('rotation', nextRot);
                                    }}
                                    className="py-1 px-1.5 bg-[#222B38] hover:bg-[#2D3A4B] text-white rounded text-[10px] font-semibold cursor-pointer"
                                    title="Xoay nhãn dán +45°"
                                  >
                                    ↻ Xoay 45°
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="sticker-flip-h-btn"
                                    onClick={() =>
                                      updateSelectedClipProp('flipH', !currentClip.flipH)
                                    }
                                    className={`py-1 px-1.5 rounded text-[10px] font-semibold cursor-pointer ${
                                      currentClip.flipH
                                        ? 'bg-[#00CAE0] text-[#071013]'
                                        : 'bg-[#222B38] hover:bg-[#2D3A4B] text-white'
                                    }`}
                                    title="Phản chiếu / Lật ngang (Flip Horizontal)"
                                  >
                                    ⇋ Lật ngang
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="sticker-flip-v-btn"
                                    onClick={() =>
                                      updateSelectedClipProp('flipV', !currentClip.flipV)
                                    }
                                    className={`py-1 px-1.5 rounded text-[10px] font-semibold cursor-pointer ${
                                      currentClip.flipV
                                        ? 'bg-[#00CAE0] text-[#071013]'
                                        : 'bg-[#222B38] hover:bg-[#2D3A4B] text-white'
                                    }`}
                                    title="Phản chiếu / Lật dọc (Flip Vertical)"
                                  >
                                    ⇅ Lật dọc
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Header: Biến đổi + Keyframe Diamond ◇ */}
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-white">Biến đổi</span>
                              <div className="flex items-center gap-1.5 text-[#8E8E93]">
                                <button
                                  type="button"
                                  title="Đặt lại Biến đổi về mặc định"
                                  onClick={() => {
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              scale: 100,
                                              scaleX: 100,
                                              scaleY: 100,
                                              uniformScale: true,
                                              posX: 0,
                                              posY: 0,
                                              rotation: 0,
                                              flipH: false,
                                              flipV: false,
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="hover:text-white cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Thêm/Xóa Keyframe tổng hợp tại Playhead (Alt+K)"
                                  onClick={() => handleToggleKeyframe('Biến đổi (Transform)')}
                                  className={`cursor-pointer ${
                                    (currentClip.keyframes?.length || 0) > 0
                                      ? 'text-[#00CAE0]'
                                      : 'hover:text-[#00CAE0]'
                                  }`}
                                >
                                  <Diamond className="w-3.5 h-3.5 fill-current" />
                                </button>
                              </div>
                            </div>

                            {/* Scale (Uniform vs Separate Scale X / Scale Y) */}
                            {(currentClip.uniformScale ?? true) ? (
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#A1A1AA] w-12 shrink-0">Tỷ lệ</span>
                                <input
                                  type="range"
                                  aria-label="Tỷ lệ Scale"
                                  min={10}
                                  max={500}
                                  value={currentClip.scale ?? 100}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              scale: val,
                                              scaleX: val,
                                              scaleY: val,
                                              cropRatio: Number((val / 100).toFixed(2)),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={currentClip.scale ?? 100}
                                  min={10}
                                  max={500}
                                  step={1}
                                  unit="%"
                                  widthClass="w-16"
                                  ariaLabel="Số Tỷ lệ Scale"
                                  onChange={(val) => {
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              scale: val,
                                              scaleX: val,
                                              scaleY: val,
                                              cropRatio: Number((val / 100).toFixed(2)),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                />
                                <button
                                  type="button"
                                  title="Keyframe Tỷ lệ (Scale)"
                                  onClick={() => handleToggleKeyframe('Tỷ lệ (Scale)')}
                                  className="text-[#71717A] hover:text-[#00CAE0] cursor-pointer shrink-0"
                                >
                                  <Diamond className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[#A1A1AA] w-14 shrink-0">Tỷ lệ X</span>
                                  <input
                                    type="range"
                                    aria-label="Tỷ lệ X"
                                    min={10}
                                    max={500}
                                    value={currentClip.scaleX ?? currentClip.scale ?? 100}
                                    onChange={(e) =>
                                      updateSelectedClipProp('scaleX', Number(e.target.value))
                                    }
                                    className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                  />
                                  <NumericBoxWithSteppers
                                    value={currentClip.scaleX ?? currentClip.scale ?? 100}
                                    min={10}
                                    max={500}
                                    step={1}
                                    unit="%"
                                    widthClass="w-16"
                                    ariaLabel="Số Tỷ lệ X"
                                    onChange={(val) => updateSelectedClipProp('scaleX', val)}
                                  />
                                </div>
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="text-[#A1A1AA] w-14 shrink-0">Tỷ lệ Y</span>
                                  <input
                                    type="range"
                                    aria-label="Tỷ lệ Y"
                                    min={10}
                                    max={500}
                                    value={currentClip.scaleY ?? currentClip.scale ?? 100}
                                    onChange={(e) =>
                                      updateSelectedClipProp('scaleY', Number(e.target.value))
                                    }
                                    className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                  />
                                  <NumericBoxWithSteppers
                                    value={currentClip.scaleY ?? currentClip.scale ?? 100}
                                    min={10}
                                    max={500}
                                    step={1}
                                    unit="%"
                                    widthClass="w-16"
                                    ariaLabel="Số Tỷ lệ Y"
                                    onChange={(val) => updateSelectedClipProp('scaleY', val)}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Uniform Scale (Thu phóng đồng nhất) */}
                            <div className="flex items-center justify-between">
                              <span className="text-[#A1A1AA]">Thu phóng đồng nhất</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextVal = !(currentClip.uniformScale ?? true);
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === currentClip.id
                                        ? {
                                            ...c,
                                            uniformScale: nextVal,
                                            scaleX: c.scaleX ?? c.scale ?? 100,
                                            scaleY: c.scaleY ?? c.scale ?? 100,
                                          }
                                        : c
                                    )
                                  );
                                }}
                                className={`w-8 h-4 rounded-full relative transition-colors cursor-pointer ${
                                  (currentClip.uniformScale ?? true)
                                    ? 'bg-[#00CAE0]'
                                    : 'bg-[#3A3A44]'
                                }`}
                              >
                                <span
                                  className={`absolute top-0.5 w-3 h-3 rounded-full bg-black transition-transform ${
                                    (currentClip.uniformScale ?? true)
                                      ? 'right-0.5'
                                      : 'left-0.5'
                                  }`}
                                />
                              </button>
                            </div>

                            {/* Position (Vị trí X, Y) + Keyframe ◇ */}
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[#A1A1AA] w-12">Vị trí</span>
                              <div className="flex-1 grid grid-cols-2 gap-1.5">
                                <NumericBoxWithSteppers
                                  value={currentClip.posX ?? 0}
                                  min={-2000}
                                  max={2000}
                                  step={5}
                                  prefix="X"
                                  widthClass="w-full"
                                  ariaLabel="Vị trí X"
                                  onChange={(val) => updateSelectedClipProp('posX', val)}
                                />
                                <NumericBoxWithSteppers
                                  value={currentClip.posY ?? 0}
                                  min={-2000}
                                  max={2000}
                                  step={5}
                                  prefix="Y"
                                  widthClass="w-full"
                                  ariaLabel="Vị trí Y"
                                  onChange={(val) => updateSelectedClipProp('posY', val)}
                                />
                              </div>
                              <button
                                type="button"
                                title="Keyframe Vị trí (Position)"
                                onClick={() => handleToggleKeyframe('Vị trí (X, Y)')}
                                className="text-[#71717A] hover:text-[#00CAE0] cursor-pointer"
                              >
                                <Diamond className="w-3 h-3" />
                              </button>
                            </div>

                            {/* Rotation (Xoay 0° - 360° + nút +90°) */}
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[#A1A1AA] w-12">Xoay</span>
                              <div className="flex items-center gap-1.5 flex-1 justify-end">
                                <NumericBoxWithSteppers
                                  value={currentClip.rotation ?? 0}
                                  min={-360}
                                  max={360}
                                  step={1}
                                  unit="°"
                                  widthClass="w-20"
                                  ariaLabel="Góc xoay"
                                  onChange={(val) => updateSelectedClipProp('rotation', val)}
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedClipProp(
                                      'rotation',
                                      ((currentClip.rotation ?? 0) + 90) % 360
                                    )
                                  }
                                  title="Xoay nhanh +90°"
                                  className="px-2 py-0.5 rounded bg-[#24242C] border border-[#383844] hover:border-[#00CAE0] flex items-center gap-1 text-[10px] text-[#00CAE0] cursor-pointer"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  <span>+90°</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                title="Keyframe Xoay (Rotation)"
                                onClick={() => handleToggleKeyframe('Góc xoay')}
                                className="text-[#71717A] hover:text-[#00CAE0] cursor-pointer"
                              >
                                <Diamond className="w-3 h-3" />
                              </button>
                            </div>

                            {/* 8 Alignment & Flip Buttons Row */}
                            <div className="flex items-center justify-between p-1 bg-[#222228] border border-[#2E2E36] rounded">
                              <button
                                type="button"
                                onClick={() => updateSelectedClipProp('posX', -320)}
                                title="Căn lề trái"
                                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <AlignLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelectedClipProp('posX', 0)}
                                title="Căn giữa ngang"
                                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <AlignCenterHorizontal className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelectedClipProp('posX', 320)}
                                title="Căn lề phải"
                                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <AlignRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelectedClipProp('posY', -200)}
                                title="Căn lề trên"
                                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <AlignStartVertical className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelectedClipProp('posY', 0)}
                                title="Căn giữa dọc"
                                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <AlignCenterVertical className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSelectedClipProp('posY', 200)}
                                title="Căn lề dưới"
                                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <AlignEndVertical className="w-3.5 h-3.5" />
                              </button>
                              <div className="w-px h-3.5 bg-[#363640]" />
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedClipProp('flipH', !currentClip.flipH)
                                }
                                title="Lật ngang (Mirror)"
                                className={`p-1 rounded cursor-pointer ${
                                  currentClip.flipH
                                    ? 'text-[#00CAE0] bg-[#00CAE0]/10'
                                    : 'text-[#A1A1AA] hover:text-white'
                                }`}
                              >
                                <FlipHorizontal2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedClipProp('flipV', !currentClip.flipV)
                                }
                                title="Lật dọc"
                                className={`p-1 rounded cursor-pointer ${
                                  currentClip.flipV
                                    ? 'text-[#00CAE0] bg-[#00CAE0]/10'
                                    : 'text-[#A1A1AA] hover:text-white'
                                }`}
                              >
                                <FlipVertical2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Blend Mode & Opacity (Hòa trộn) */}
                            <div className="pt-2 border-t border-[#2B2B30] space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-white">Hòa trộn</span>
                                <select
                                  aria-label="Chế độ hòa trộn"
                                  value={
                                    !currentClip.blendMode || currentClip.blendMode === 'normal'
                                      ? 'source-over'
                                      : currentClip.blendMode
                                  }
                                  onChange={(e) =>
                                    updateSelectedClipProp(
                                      'blendMode',
                                      e.target.value as BlendMode
                                    )
                                  }
                                  className="bg-[#222228] border border-[#30303A] rounded px-2 py-0.5 text-[11px] text-white"
                                >
                                  <option value="source-over">Bình thường (Normal)</option>
                                  <option value="screen">Làm sáng (Screen)</option>
                                  <option value="multiply">Nhân màu (Multiply)</option>
                                  <option value="overlay">Hòa phủ (Overlay)</option>
                                  <option value="darken">Làm tối (Darken)</option>
                                  <option value="lighten">Sáng hơn (Lighten)</option>
                                  <option value="color-dodge">Color Dodge</option>
                                  <option value="hard-light">Hard Light</option>
                                  <option value="soft-light">Soft Light</option>
                                </select>
                              </div>

                              {/* Độ hiển thị (Opacity) độc lập hoàn toàn với Blend Mode */}
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#A1A1AA] w-20 shrink-0 text-[11px]">Độ hiển thị</span>
                                <input
                                  type="range"
                                  aria-label="Độ hiển thị Opacity"
                                  min={0}
                                  max={100}
                                  value={currentClip.opacity ?? 100}
                                  onChange={(e) =>
                                    updateSelectedClipProp('opacity', Number(e.target.value))
                                  }
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={currentClip.opacity ?? 100}
                                  min={0}
                                  max={100}
                                  step={1}
                                  unit="%"
                                  widthClass="w-16"
                                  ariaLabel="Số Độ hiển thị Opacity"
                                  onChange={(val) => updateSelectedClipProp('opacity', val)}
                                />
                                <button
                                  type="button"
                                  title="Keyframe Độ hiển thị (Opacity)"
                                  onClick={() => handleToggleKeyframe('Độ hiển thị (Opacity)')}
                                  className="text-[#71717A] hover:text-[#00CAE0] cursor-pointer shrink-0"
                                >
                                  <Diamond className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {renderWave4KeyframePresetsStrip(
                              language === 'en'
                                ? 'Quick Camera Keyframes (1-Click)'
                                : 'Keyframe Chuyển Động Nhanh (1-Click)'
                            )}

                            {/* CapCut PC Advanced Video Basic Options: Stabilize, Relight, Motion Blur */}
                            <div className="pt-2 border-t border-[#2B2B30] space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[#A1A1AA]">Chống rung (Stabilize):</span>
                                <select
                                  value={currentClip.stabilizeLevel || 'none'}
                                  onChange={(e) =>
                                    updateSelectedClipProp(
                                      'stabilizeLevel',
                                      e.target.value as
                                        | 'none'
                                        | 'recommended'
                                        | 'minimum_cut'
                                        | 'most_stable'
                                    )
                                  }
                                  className="bg-[#222228] border border-[#30303A] rounded px-2 py-0.5 text-[10px] text-white"
                                >
                                  <option value="none">Tắt</option>
                                  <option value="recommended">Khuyên dùng (Recommended)</option>
                                  <option value="minimum_cut">Cắt tối thiểu</option>
                                  <option value="most_stable">Ổn định nhất</option>
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label className="flex items-center justify-between py-1 cursor-pointer">
                                  <span className="text-[#A1A1AA]">
                                    Đánh sáng 3D (Relight AI):
                                  </span>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(
                                      currentClip.relightEnabled ||
                                        (currentClip.relightMode &&
                                          currentClip.relightMode !== 'none')
                                    )}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      commitClips((prev) =>
                                        prev.map((c) =>
                                          c.id === currentClip.id
                                            ? {
                                                ...c,
                                                relightEnabled: checked,
                                                relightMode: checked
                                                  ? c.relightMode && c.relightMode !== 'none'
                                                    ? c.relightMode
                                                    : 'warm'
                                                  : 'none',
                                              }
                                            : c
                                        )
                                      );
                                    }}
                                    className="accent-[#00CAE0]"
                                  />
                                </label>
                                {(currentClip.relightEnabled ||
                                  (currentClip.relightMode &&
                                    currentClip.relightMode !== 'none')) && (
                                  <div className="flex items-center justify-between pl-2">
                                    <span className="text-[10px] text-[#9CA3AF]">
                                      Chế độ ánh sáng 3D:
                                    </span>
                                    <select
                                      value={
                                        currentClip.relightMode &&
                                        currentClip.relightMode !== 'none'
                                          ? currentClip.relightMode
                                          : 'warm'
                                      }
                                      onChange={(e) => {
                                        const mode = e.target.value as
                                          | 'warm'
                                          | 'cool'
                                          | 'neon_dual';
                                        commitClips((prev) =>
                                          prev.map((c) =>
                                            c.id === currentClip.id
                                              ? {
                                                  ...c,
                                                  relightEnabled: true,
                                                  relightMode: mode,
                                                }
                                              : c
                                          )
                                        );
                                      }}
                                      className="bg-[#222228] border border-[#30303A] rounded px-2 py-0.5 text-[10px] text-white"
                                    >
                                      <option value="warm">Nắng ấm (Warm Sunset)</option>
                                      <option value="cool">Trăng lạnh (Cool Studio)</option>
                                      <option value="neon_dual">Neon 2 Hướng (Dual Neon)</option>
                                    </select>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#A1A1AA] w-24 shrink-0 truncate">Làm mờ CĐ:</span>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={
                                    currentClip.motionBlur ??
                                    currentClip.motionBlurAmount ??
                                    0
                                  }
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              motionBlur: val,
                                              motionBlurAmount: val,
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={
                                    currentClip.motionBlur ??
                                    currentClip.motionBlurAmount ??
                                    0
                                  }
                                  min={0}
                                  max={100}
                                  step={1}
                                  unit="%"
                                  widthClass="w-16"
                                  ariaLabel="Làm mờ chuyển động"
                                  onChange={(val) => {
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              motionBlur: val,
                                              motionBlurAmount: val,
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                />
                              </div>

                              <label className="flex items-center justify-between py-1 cursor-pointer">
                                <span className="text-[#A1A1AA]">
                                  Nền mờ khung dọc (Canvas 9:16 Blur):
                                </span>
                                <input
                                  type="checkbox"
                                  checked={blurredPadding916}
                                  onChange={(e) => setBlurredPadding916(e.target.checked)}
                                  className="accent-[#00CAE0]"
                                />
                              </label>

                              <label className="flex items-center justify-between py-1 cursor-pointer">
                                <span className="text-[#A1A1AA]">
                                  Theo dõi chuyển động (Motion Track):
                                </span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(currentClip.motionTracking)}
                                  onChange={(e) =>
                                    updateSelectedClipProp('motionTracking', e.target.checked)
                                  }
                                  className="accent-[#00CAE0]"
                                />
                              </label>

                              <label className="flex items-center justify-between py-1 cursor-pointer">
                                <span className="text-[#A1A1AA]">
                                  Khử nhấp nháy đèn (Remove Flicker):
                                </span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(currentClip.removeFlicker)}
                                  onChange={(e) =>
                                    updateSelectedClipProp('removeFlicker', e.target.checked)
                                  }
                                  className="accent-[#00CAE0]"
                                />
                              </label>

                              {currentClip.trackIndex >= 3 && (
                                <div className="p-2 bg-[#222228] rounded space-y-1.5 border border-[#2D2E38]">
                                  <span className="text-[10.5px] font-medium text-white block">
                                    Bo góc &amp; Viền PIP (Overlay)
                                  </span>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] text-[#A1A1AA] w-16 shrink-0">Bo góc</span>
                                    <input
                                      type="range"
                                      min={0}
                                      max={200}
                                      step={2}
                                      value={currentClip.cornerRadius ?? 0}
                                      onChange={(e) =>
                                        updateSelectedClipProp('cornerRadius', Number(e.target.value))
                                      }
                                      className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                    />
                                    <span className="text-[10px] font-mono w-10 text-right text-[#D4D4D8]">
                                      {currentClip.cornerRadius ?? 0}px
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] text-[#A1A1AA] w-16 shrink-0">Độ dày viền</span>
                                    <input
                                      type="range"
                                      min={0}
                                      max={24}
                                      step={1}
                                      value={currentClip.borderWidth ?? 0}
                                      onChange={(e) =>
                                        updateSelectedClipProp('borderWidth', Number(e.target.value))
                                      }
                                      className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                    />
                                    <span className="text-[10px] font-mono w-10 text-right text-[#D4D4D8]">
                                      {currentClip.borderWidth ?? 0}px
                                    </span>
                                  </div>
                                  <label className="flex items-center justify-between">
                                    <span className="text-[10px] text-[#A1A1AA]">Màu viền khung</span>
                                    <input
                                      type="color"
                                      value={currentClip.borderColor || '#FFFFFF'}
                                      onChange={(e) =>
                                        updateSelectedClipProp('borderColor', e.target.value)
                                      }
                                      className="w-7 h-5 bg-transparent cursor-pointer"
                                    />
                                  </label>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {videoSubTab === 'cutout' && currentClip && (
                          <div className="space-y-2.5">
                            <label className="flex items-center justify-between p-2 bg-[#222228] rounded cursor-pointer">
                              <span>Phông xanh (Chroma Key)</span>
                              <input
                                type="checkbox"
                                checked={Boolean(currentClip.removeBg)}
                                onChange={(e) =>
                                  updateSelectedClipProp('removeBg', e.target.checked)
                                }
                                className="accent-[#00CAE0]"
                              />
                            </label>
                            {currentClip.removeBg && (
                              <div className="flex items-center justify-between px-2">
                                <span className="text-[#A1A1AA]">Màu phông nền:</span>
                                <select
                                  value={currentClip.chromaColor || 'green'}
                                  onChange={(e) =>
                                    updateSelectedClipProp(
                                      'chromaColor',
                                      e.target.value as 'green' | 'blue'
                                    )
                                  }
                                  className="bg-[#222228] border border-[#30303A] rounded px-2 py-1 text-white"
                                >
                                  <option value="green">Phông Xanh lá (Green Screen)</option>
                                  <option value="blue">Phông Xanh dương (Blue Screen)</option>
                                </select>
                              </div>
                            )}

                            <label className="flex items-center justify-between p-2 bg-[#222228] rounded cursor-pointer">
                              <span>Tách nền AI (Auto Cutout + Viền Stroke)</span>
                              <input
                                type="checkbox"
                                checked={Boolean(currentClip.autoCutout)}
                                onChange={(e) =>
                                  updateSelectedClipProp('autoCutout', e.target.checked)
                                }
                                className="accent-[#00CAE0]"
                              />
                            </label>

                            <label className="flex items-center justify-between p-2 bg-[#222228] rounded cursor-pointer">
                              <span>Làm mờ hậu cảnh (Background Blur)</span>
                              <input
                                type="checkbox"
                                checked={Boolean(currentClip.blurBg)}
                                onChange={(e) =>
                                  updateSelectedClipProp('blurBg', e.target.checked)
                                }
                                className="accent-[#00CAE0]"
                              />
                            </label>
                          </div>
                        )}

                        {videoSubTab === 'mask' && currentClip && (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-2 gap-1.5">
                              {(
                                [
                                  { id: 'none', label: 'Không mặt nạ' },
                                  { id: 'circle', label: 'Hình tròn (Circle)' },
                                  { id: 'rectangle', label: 'Chữ nhật (Rect)' },
                                  { id: 'split', label: 'Chia đôi (Linear)' },
                                  { id: 'mirror', label: 'Đối xứng (Mirror)' },
                                  { id: 'heart', label: 'Trái tim (Heart)' },
                                  { id: 'star', label: 'Ngôi sao (Star)' },
                                ] as Array<{ id: MaskType; label: string }>
                              ).map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => updateSelectedClipProp('maskType', m.id)}
                                  className={`p-2 rounded border text-center cursor-pointer ${
                                    (currentClip.maskType || 'none') === m.id
                                      ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0] font-semibold'
                                      : 'bg-[#222228] border-[#30303A] text-[#D4D4D8]'
                                  }`}
                                >
                                  {m.label}
                                </button>
                              ))}
                            </div>

                            {currentClip.maskType && currentClip.maskType !== 'none' && (
                              <label className="flex items-center justify-between p-2 bg-[#222228] rounded cursor-pointer">
                                <span>Đảo ngược vùng che (Invert Mask)</span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(currentClip.maskInvert)}
                                  onChange={(e) =>
                                    updateSelectedClipProp('maskInvert', e.target.checked)
                                  }
                                  className="accent-[#00CAE0]"
                                />
                              </label>
                            )}
                          </div>
                        )}

                        {videoSubTab === 'enhance' && currentClip && (
                          <div className="space-y-2.5">
                            {(
                              [
                                { key: 'smoothSkin', altKey: undefined, label: 'Làm mịn da (Smooth)' },
                                { key: 'faceBrighten', altKey: 'retouchBrighten', label: 'Sáng mặt (Brighten)' },
                                { key: 'whiteTeeth', altKey: 'retouchWhiteTeeth', label: 'Trắng răng (White Teeth)' },
                                { key: 'faceSlim', altKey: 'retouchVLine', label: 'Gọt cằm V-Line' },
                                { key: 'bodySlim', altKey: 'retouchSlimBody', label: 'Thon dáng & Kéo chân' },
                              ] as const
                            ).map((rt) => {
                              const curVal =
                                (currentClip[rt.key] as number | undefined) ??
                                (rt.altKey ? (currentClip[rt.altKey] as number | undefined) : undefined) ??
                                0;
                              return (
                                <div
                                  key={rt.key}
                                  className="flex items-center justify-between gap-1.5"
                                >
                                  <span className="text-[#A1A1AA] w-24 shrink-0 truncate">{rt.label}</span>
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    value={curVal}
                                    onChange={(e) =>
                                      updateSelectedClipProp(rt.key, Number(e.target.value))
                                    }
                                    className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                  />
                                  <NumericBoxWithSteppers
                                    value={curVal}
                                    min={0}
                                    max={100}
                                    step={1}
                                    unit="%"
                                    widthClass="w-16"
                                    ariaLabel={rt.label}
                                    onChange={(val) => updateSelectedClipProp(rt.key, val)}
                                  />
                                </div>
                              );
                            })}
                            <label className="flex items-center justify-between p-2 bg-[#222228] rounded cursor-pointer mt-1">
                              <span>Bảo vệ tông da tự nhiên (Skin Warmth)</span>
                              <input
                                type="checkbox"
                                checked={Boolean(currentClip.protectSkinTone)}
                                onChange={(e) => {
                                  const enabled = e.target.checked;
                                  commitClips(
                                    (prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              protectSkinTone: enabled,
                                              warmth: enabled
                                                ? Math.max(c.warmth ?? 0, 8)
                                                : (c.warmth ?? 0) === 8
                                                ? 0
                                                : c.warmth,
                                              smoothSkin: enabled
                                                ? Math.max(c.smoothSkin ?? 0, 25)
                                                : c.smoothSkin,
                                            }
                                          : c
                                      ),
                                    `clip:${currentClip.id}:protectSkinTone`
                                  );
                                }}
                                className="accent-[#00CAE0]"
                              />
                            </label>
                          </div>
                        )}
                      </>
                    )}

                    {/* INSPECTOR TAB 2: AUDIO (Volume + Keyframe ◇, Fade, Normalize, Vocal Isolation, Ducking, Voice Changer) */}
                    {inspectorTab === 'audio' && currentClip && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0">Âm lượng</span>
                          <input
                            type="range"
                            aria-label="Âm lượng Clip"
                            min={0}
                            max={200}
                            value={currentClip.volume}
                            onChange={(e) =>
                              updateSelectedClipProp('volume', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <NumericBoxWithSteppers
                            value={currentClip.volume}
                            min={0}
                            max={200}
                            step={1}
                            unit="%"
                            widthClass="w-16"
                            ariaLabel="Số Âm lượng Clip"
                            onChange={(val) => updateSelectedClipProp('volume', val)}
                          />
                          <button
                            type="button"
                            title="Keyframe Âm lượng (Volume)"
                            onClick={() => handleToggleKeyframe('Âm lượng')}
                            className="text-[#71717A] hover:text-[#00CAE0] cursor-pointer shrink-0"
                          >
                            <Diamond className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0">Fade-in</span>
                          <input
                            type="range"
                            min={0}
                            max={5}
                            step={0.2}
                            value={currentClip.fadeIn ?? 0}
                            onChange={(e) =>
                              updateSelectedClipProp('fadeIn', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <NumericBoxWithSteppers
                            value={currentClip.fadeIn ?? 0}
                            min={0}
                            max={5}
                            step={0.2}
                            unit="s"
                            widthClass="w-16"
                            ariaLabel="Fade-in"
                            onChange={(val) => updateSelectedClipProp('fadeIn', val)}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[#A1A1AA] w-16 shrink-0">Fade-out</span>
                          <input
                            type="range"
                            min={0}
                            max={5}
                            step={0.2}
                            value={currentClip.fadeOut ?? 0}
                            onChange={(e) =>
                              updateSelectedClipProp('fadeOut', Number(e.target.value))
                            }
                            className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                          />
                          <NumericBoxWithSteppers
                            value={currentClip.fadeOut ?? 0}
                            min={0}
                            max={5}
                            step={0.2}
                            unit="s"
                            widthClass="w-16"
                            ariaLabel="Fade-out"
                            onChange={(val) => updateSelectedClipProp('fadeOut', val)}
                          />
                        </div>

                        <div className="p-1.5 bg-[#222228] rounded space-y-1.5">
                          <label className="flex items-center justify-between cursor-pointer">
                            <span>Chuẩn hóa âm lượng ({currentClip.loudnessTargetLufs ?? -14} LUFS)</span>
                            <input
                              type="checkbox"
                              checked={Boolean(currentClip.loudnessNormalize || currentClip.normalizeLoudness)}
                              onChange={(e) => {
                                const nextChecked = e.target.checked;
                                commitClips(
                                  (prev) =>
                                    prev.map((c) =>
                                      c.id === currentClip.id
                                        ? {
                                            ...c,
                                            loudnessNormalize: nextChecked,
                                            normalizeLoudness: nextChecked,
                                            ...(nextChecked && !c.loudnessTargetLufs
                                              ? { loudnessTargetLufs: -14 }
                                              : {}),
                                          }
                                        : c
                                    ),
                                  `clip:${currentClip.id}:loudnessNormalize`
                                );
                              }}
                              className="accent-[#00CAE0]"
                            />
                          </label>
                          {(currentClip.loudnessNormalize || currentClip.normalizeLoudness) && (
                            <div className="grid grid-cols-3 gap-1 pt-0.5">
                              {(
                                [
                                  { lufs: -14, label: '-14 YT' },
                                  { lufs: -16, label: '-16 TikTok' },
                                  { lufs: -23, label: '-23 TV' },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.lufs}
                                  type="button"
                                  onClick={() => updateSelectedClipProp('loudnessTargetLufs', opt.lufs)}
                                  className={`py-1 rounded text-[10px] font-mono border cursor-pointer ${
                                    (currentClip.loudnessTargetLufs ?? -14) === opt.lufs
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0] font-bold'
                                      : themeMode === 'light'
                                        ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#475569]'
                                        : 'bg-[#181920] border-[#30303C] text-[#A1A1AA]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <label className={`flex items-center justify-between p-1.5 rounded cursor-pointer border ${
                          themeMode === 'light'
                            ? 'bg-white border-[#E2E8F0] text-[#0F172A]'
                            : 'bg-[#222228] border-transparent'
                        }`}>
                          <span>Giảm tiếng ồn (Reduce Noise)</span>
                          <input
                            type="checkbox"
                            checked={Boolean(currentClip.noiseReduction)}
                            onChange={(e) =>
                              updateSelectedClipProp('noiseReduction', e.target.checked)
                            }
                            className="accent-[#00CAE0]"
                          />
                        </label>

                        <label className={`flex items-center justify-between p-1.5 rounded cursor-pointer border ${
                          themeMode === 'light'
                            ? 'bg-white border-[#E2E8F0] text-[#0F172A]'
                            : 'bg-[#222228] border-transparent'
                        }`}>
                          <span>Tự động giảm nhạc nền (Audio Ducking)</span>
                          <input
                            type="checkbox"
                            checked={Boolean(currentClip.audioDucking)}
                            onChange={(e) =>
                              updateSelectedClipProp('audioDucking', e.target.checked)
                            }
                            className="accent-[#00CAE0]"
                          />
                        </label>

                        {currentClip.audioDucking && (
                          <div className="flex items-center justify-between gap-2 px-1.5 py-1 bg-[#1B1C22] rounded border border-[#2C2D38]">
                            <span className="text-[10px] text-[#A1A1AA]">Độ nén nhạc ({currentClip.duckingDepthPercent ?? 72}%)</span>
                            <input
                              type="range"
                              min={20}
                              max={90}
                              value={currentClip.duckingDepthPercent ?? 72}
                              onChange={(e) =>
                                updateSelectedClipProp('duckingDepthPercent', Number(e.target.value))
                              }
                              className="w-24 accent-[#00CAE0] h-1"
                            />
                          </div>
                        )}

                        <label className="flex items-center justify-between p-1.5 bg-[#222228] rounded cursor-pointer">
                          <span>Chuyển âm Equal-Power (Mượt chuyển cảnh)</span>
                          <input
                            type="checkbox"
                            checked={currentClip.equalPowerCrossfade !== false}
                            onChange={(e) =>
                              updateSelectedClipProp('equalPowerCrossfade', e.target.checked)
                            }
                            className="accent-[#00CAE0]"
                          />
                        </label>

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[#A1A1AA]">Tách giọng AI:</span>
                          <select
                            value={currentClip.vocalIsolation || 'off'}
                            onChange={(e) =>
                              updateSelectedClipProp(
                                'vocalIsolation',
                                e.target.value as 'off' | 'keep_vocal' | 'remove_vocal'
                              )
                            }
                            className="bg-[#222228] border border-[#30303A] rounded px-2 py-1 text-white"
                          >
                            <option value="off">Bình thường</option>
                            <option value="keep_vocal">Chỉ giữ Giọng hát (Keep Vocal)</option>
                            <option value="remove_vocal">Chỉ giữ Nhạc Beat (Karaoke)</option>
                          </select>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[#A1A1AA]">Đổi giọng (Voice FX):</span>
                          <select
                            value={currentClip.voiceEffect || 'none'}
                            onChange={(e) =>
                              updateSelectedClipProp(
                                'voiceEffect',
                                e.target.value as
                                  | 'none'
                                  | 'chipmunk'
                                  | 'deep'
                                  | 'robot'
                                  | 'echo'
                                  | 'megaphone'
                              )
                            }
                            className="bg-[#222228] border border-[#30303A] rounded px-2 py-1 text-white"
                          >
                            <option value="none">Giọng gốc</option>
                            <option value="chipmunk">Sóc chuột (Chipmunk)</option>
                            <option value="deep">Trầm ấm (Deep)</option>
                            <option value="robot">Robot AI</option>
                            <option value="echo">Vang vọng (Echo)</option>
                            <option value="megaphone">Loa phóng thanh</option>
                          </select>
                        </div>

                        <div className="p-2 bg-[#222228] rounded space-y-2 border border-[#2D2E38]">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-white">Equalizer 3 Băng Tần (dB)</span>
                            <button
                              type="button"
                              onClick={() =>
                                commitClips((prev) =>
                                  prev.map((c) =>
                                    c.id === currentClip.id
                                      ? { ...c, eqLowDb: 0, eqMidDb: 0, eqHighDb: 0 }
                                      : c
                                  )
                                )
                              }
                              className="text-[10px] text-[#00CAE0] hover:underline cursor-pointer"
                            >
                              Đặt lại 0dB
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {AUDIO_EQ_PRESETS.map((preset) => {
                              const isActive =
                                (currentClip.eqLowDb ?? 0) === preset.lowDb &&
                                (currentClip.eqMidDb ?? 0) === preset.midDb &&
                                (currentClip.eqHighDb ?? 0) === preset.highDb;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() =>
                                    commitClips((prev) =>
                                      prev.map((c) =>
                                        c.id === currentClip.id
                                          ? {
                                              ...c,
                                              eqLowDb: preset.lowDb,
                                              eqMidDb: preset.midDb,
                                              eqHighDb: preset.highDb,
                                            }
                                          : c
                                      )
                                    )
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[9.5px] border cursor-pointer ${
                                    isActive
                                      ? 'bg-[#00CAE0]/20 border-[#00CAE0] text-[#00CAE0] font-semibold'
                                      : themeMode === 'light'
                                        ? 'bg-white border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                                        : 'bg-[#181920] border-[#30303C] text-[#A1A1AA] hover:text-white'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                          {(
                            [
                              { key: 'eqLowDb', label: 'Bass (120Hz)' },
                              { key: 'eqMidDb', label: 'Mid (1kHz)' },
                              { key: 'eqHighDb', label: 'Treble (6kHz)' },
                            ] as const
                          ).map((band) => {
                            const val = currentClip[band.key] ?? 0;
                            return (
                              <div key={band.key} className="flex items-center justify-between gap-2">
                                <span className={`text-[10px] w-20 shrink-0 ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>{band.label}</span>
                                <input
                                  type="range"
                                  min={-12}
                                  max={12}
                                  step={0.5}
                                  value={val}
                                  onChange={(e) =>
                                    updateSelectedClipProp(band.key, Number(e.target.value))
                                  }
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <span className="text-[10px] font-mono w-11 text-right text-[#D4D4D8]">
                                  {val > 0 ? `+${val}` : val}dB
                                </span>
                              </div>
                            );
                          })}
                        </div>

                      </div>
                    )}

                    {/* INSPECTOR TAB 3: SPEED (Standard 0.1x-100x & Speed Curve Presets) */}
                    {inspectorTab === 'speed' && currentClip && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#121216] rounded border border-[#27272F]">
                          <button
                            type="button"
                            onClick={() => setSpeedSubTab('standard')}
                            className={`py-1 text-[10px] font-medium rounded cursor-pointer ${
                              speedSubTab === 'standard'
                                ? 'bg-[#26262F] text-white'
                                : 'text-[#8E8E93]'
                            }`}
                          >
                            Tiêu chuẩn (Standard)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSpeedSubTab('curve')}
                            className={`py-1 text-[10px] font-medium rounded cursor-pointer ${
                              speedSubTab === 'curve'
                                ? 'bg-[#26262F] text-white'
                                : 'text-[#8E8E93]'
                            }`}
                          >
                            Đường cong (Curve)
                          </button>
                        </div>

                        {speedSubTab === 'standard' ? (
                          <>
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[#A1A1AA] w-20 shrink-0 truncate">Tốc độ</span>
                              <input
                                type="range"
                                aria-label="Bội số tốc độ"
                                min={0.2}
                                max={4.0}
                                step={0.05}
                                value={currentClip.speed}
                                onChange={(e) =>
                                  updateSelectedClipProp('speed', Number(e.target.value))
                                }
                                className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                              />
                              <NumericBoxWithSteppers
                                value={currentClip.speed}
                                min={0.1}
                                max={100}
                                step={0.1}
                                unit="x"
                                widthClass="w-16"
                                ariaLabel="Số Bội số tốc độ"
                                onChange={(val) => updateSelectedClipProp('speed', val)}
                              />
                            </div>

                            <div className="grid grid-cols-5 gap-1 pt-1">
                              {[0.5, 1.0, 1.5, 2.0, 4.0].map((spd) => (
                                <button
                                  key={spd}
                                  type="button"
                                  onClick={() => updateSelectedClipProp('speed', spd)}
                                  className={`py-1 rounded font-mono text-[11px] cursor-pointer ${
                                    Math.abs(currentClip.speed - spd) < 0.02
                                      ? 'bg-[#00CAE0] text-[#090D12] font-bold'
                                      : 'bg-[#222228] text-[#D4D4D8]'
                                  }`}
                                >
                                  {spd}x
                                </button>
                              ))}
                            </div>

                            <label className="flex items-center justify-between p-2 bg-[#222228] rounded cursor-pointer">
                              <span>Giữ nguyên tông giọng (Keep Pitch)</span>
                              <input
                                type="checkbox"
                                checked={currentClip.keepPitch ?? true}
                                onChange={(e) =>
                                  updateSelectedClipProp('keepPitch', e.target.checked)
                                }
                                className="accent-[#00CAE0]"
                              />
                            </label>

                            <div className="flex items-center justify-between">
                              <span className="text-[#A1A1AA]">Làm mượt Slow-mo:</span>
                              <select
                                value={
                                  typeof currentClip.smoothSlowMo === 'string'
                                    ? currentClip.smoothSlowMo
                                    : currentClip.smoothSlowMo
                                    ? 'optical_flow'
                                    : 'none'
                                }
                                onChange={(e) =>
                                  updateSelectedClipProp(
                                    'smoothSlowMo',
                                    e.target.value as 'none' | 'frame_blending' | 'optical_flow'
                                  )
                                }
                                className="bg-[#222228] border border-[#30303A] rounded px-2 py-1 text-white text-[10px]"
                              >
                                <option value="none">Tắt</option>
                                <option value="frame_blending">Pha trộn khung hình</option>
                                <option value="optical_flow">Luồng quang học AI (Optical Flow)</option>
                              </select>
                            </div>
                          </>
                        ) : (
                          <div className="space-y-2">
                            <span className="block text-[#A1A1AA]">
                              Mẫu đường cong tốc độ (Velocity Presets):
                            </span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(
                                [
                                  { id: 'none', label: 'Không dùng' },
                                  { id: 'montage', label: 'Montage (Nhịp gắt)' },
                                  { id: 'hero', label: 'Anh hùng (Hero)' },
                                  { id: 'bullet', label: 'Viên đạn (Bullet)' },
                                  { id: 'jump_cut', label: 'Nhảy cảnh (Jump Cut)' },
                                  { id: 'flash_in', label: 'Lao vào (Flash In)' },
                                  { id: 'flash_out', label: 'Lao ra (Flash Out)' },
                                ] as Array<{ id: SpeedCurvePreset; label: string }>
                              ).map((preset) => (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() => {
                                    updateSelectedClipProp('speedCurve', preset.id);
                                  }}
                                  className={`p-2 rounded border text-left cursor-pointer ${
                                    (currentClip.speedCurve || 'none') === preset.id
                                      ? 'bg-[#00CAE0]/15 border-[#00CAE0] text-[#00CAE0] font-semibold'
                                      : 'bg-[#222228] border-[#30303A] text-[#D4D4D8]'
                                  }`}
                                >
                                  📈 {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* INSPECTOR TAB 4: ANIMATION (Vào / Ra / Kết hợp) */}
                    {inspectorTab === 'animation' && currentClip && (
                      <div className="space-y-2.5">
                        <AnimationPicker
                          clip={currentClip}
                          supportsText={false}
                          isLight={themeMode === 'light'}
                          isEn={language === 'en'}
                          onPatch={patchCurrentClip}
                        />

                        <div className="pt-2 border-t border-[#2B2B30] space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white text-[11px]">
                              Preset Keyframe Chuyển Động (1-Click)
                            </span>
                            {(currentClip.keyframes?.length ?? 0) > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === currentClip.id ? { ...c, keyframes: [] } : c
                                    )
                                  )
                                }
                                className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                              >
                                Xóa {currentClip.keyframes?.length} KF
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                { id: 'ken_burns_in', label: 'Ken Burns (Zoom Vào)' },
                                { id: 'ken_burns_out', label: 'Ken Burns (Zoom Ra)' },
                                { id: 'punch_zoom', label: 'Punch Zoom Nhanh' },
                                { id: 'pan_left_right', label: 'Pan Ngang Trái → Phải' },
                                { id: 'bounce_pop', label: 'Nảy Bật (Bounce Pop)' },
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
                                  commitClips((prev) =>
                                    prev.map((c) =>
                                      c.id === currentClip.id ? { ...c, keyframes: nextKfs } : c
                                    )
                                  );
                                  showToast(`Đã áp dụng ${nextKfs.length} keyframe (${preset.label})`);
                                }}
                                className="p-1.5 rounded border border-[#30303A] bg-[#222228] hover:border-[#00CAE0] hover:text-[#00CAE0] text-[10px] text-left text-[#D4D4D8] cursor-pointer"
                              >
                                ◆ {preset.label}
                              </button>
                            ))}
                          </div>
                          {renderWave4KeyframePresetsStrip(
                            language === 'en'
                              ? 'Ken Burns & Handheld Shake (1-Click)'
                              : 'Ken Burns & Rung Máy Cầm Tay (1-Click)'
                          )}
                        </div>
                      </div>
                    )}

                    {/* INSPECTOR TAB 5: CLIP COLOR ADJUSTMENTS (Basic | HSL 8-Color | Curves | Wheel) */}
                    {inspectorTab === 'adjust' && currentClip && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-4 gap-1 p-0.5 bg-[#121216] rounded border border-[#27272F]">
                          {(
                            [
                              { id: 'basic', label: 'Cơ bản' },
                              { id: 'hsl', label: 'HSL (8 Màu)' },
                              { id: 'curves', label: 'Curves' },
                              { id: 'wheel', label: 'Bánh xe' },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setAdjustSubTab(st.id)}
                              className={`py-1 text-[10px] font-medium rounded cursor-pointer ${
                                adjustSubTab === st.id
                                  ? themeMode === 'light'
                                    ? 'bg-white text-[#0F172A] shadow-xs border border-[#CBD5E1]'
                                    : 'bg-[#26262F] text-white'
                                  : themeMode === 'light'
                                    ? 'text-[#64748B]'
                                    : 'text-[#8E8E93]'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>

                        {adjustSubTab === 'basic' && (
                          <div className="space-y-2">
                            <div className={`p-2 rounded border space-y-1.5 ${
                              themeMode === 'light' ? 'bg-white border-[#CBD5E1]' : 'bg-[#181920] border-[#27272F]'
                            }`}>
                              <div className={`flex items-center justify-between text-[10px] ${
                                themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'
                              }`}>
                                <span>Mẫu màu điện ảnh (.CUBE LUT Looks)</span>
                                {currentClip.lutLookId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      commitClips(
                                        (prev) =>
                                          prev.map((c) =>
                                            c.id === currentClip.id
                                              ? {
                                                  ...c,
                                                  lutLookId: undefined,
                                                  brightness: 0,
                                                  contrast: 0,
                                                  saturation: 0,
                                                  warmth: 0,
                                                  tint: 0,
                                                }
                                              : c
                                          ),
                                        `clip:${currentClip.id}:lut-reset`
                                      )
                                    }
                                    className="text-[#00CAE0] hover:underline cursor-pointer"
                                  >
                                    Gỡ LUT
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                {CINEMATIC_LUT_LOOKS.map((look) => {
                                  const active = currentClip.lutLookId === look.id;
                                  return (
                                    <button
                                      key={look.id}
                                      type="button"
                                      onClick={() => {
                                        commitClips(
                                          (prev) =>
                                            prev.map((c) =>
                                              c.id === currentClip.id
                                                ? {
                                                    ...c,
                                                    lutLookId: look.id,
                                                    brightness: look.brightness,
                                                    contrast: look.contrast,
                                                    saturation: look.saturation,
                                                    warmth: look.warmth,
                                                    tint: look.tint,
                                                  }
                                                : c
                                            ),
                                          `clip:${currentClip.id}:lut-apply`
                                        );
                                      }}
                                      className={`px-1.5 py-1 rounded text-[9px] font-medium border truncate flex items-center gap-1 cursor-pointer ${
                                        active
                                          ? themeMode === 'light'
                                            ? 'bg-[#ECFEFF] border-[#00CAE0] text-[#0F172A]'
                                            : 'bg-[#00CAE0]/20 border-[#00CAE0] text-white'
                                          : themeMode === 'light'
                                            ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:border-[#00CAE0]'
                                            : 'bg-[#22222A] border-[#30303B] text-[#D4D4D8] hover:border-[#4A4A5A]'
                                      }`}
                                    >
                                      <span
                                        style={{ backgroundColor: look.swatchHex }}
                                        className="w-2 h-2 rounded-full shrink-0"
                                      />
                                      <span className="truncate">{look.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            <div className={`p-2 rounded border space-y-1.5 ${
                              themeMode === 'light' ? 'bg-white border-[#CBD5E1]' : 'bg-[#181920] border-[#27272F]'
                            }`}>
                              <div className={`flex items-center justify-between text-[10px] ${
                                themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'
                              }`}>
                                <span>
                                  {language === 'en'
                                    ? '3D Film LUTs (.cube Presets)'
                                    : '3D Film LUT (.cube Presets)'}
                                </span>
                                <span className="text-[9px] text-[#71717A]">Rec.709</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {(
                                  Object.values(FILM_LUT_PRESETS) as Array<
                                    (typeof FILM_LUT_PRESETS)[FilmLutPresetId]
                                  >
                                ).map((preset) => {
                                  const active = currentClip.lutLookId === `3d_${preset.id}`;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      title={`${preset.category}: ${preset.description}`}
                                      onClick={() => handleApplyFilmLutPreset(preset.id)}
                                      className={`px-2 py-1 rounded text-[9.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
                                        active
                                          ? themeMode === 'light'
                                            ? 'bg-[#ECFEFF] border-[#00CAE0] text-[#0F172A]'
                                            : 'bg-[#00CAE0]/20 border-[#00CAE0] text-white'
                                          : themeMode === 'light'
                                            ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:border-[#00CAE0]'
                                            : 'bg-[#22222A] border-[#30303B] text-[#D4D4D8] hover:border-[#00CAE0]'
                                      }`}
                                    >
                                      <span
                                        style={{ backgroundColor: preset.swatchHex }}
                                        className="w-2 h-2 rounded-full shrink-0"
                                      />
                                      <span>{preset.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            {(
                              [
                                { key: 'brightness', label: 'Độ sáng', min: -100, max: 100 },
                                { key: 'contrast', label: 'Tương phản', min: -100, max: 100 },
                                { key: 'saturation', label: 'Bão hòa', min: -100, max: 100 },
                                { key: 'warmth', label: 'Nhiệt độ màu', min: -100, max: 100 },
                                { key: 'tint', label: 'Sắc thái', min: -100, max: 100 },
                                { key: 'highlight', label: 'Vùng sáng', min: -100, max: 100 },
                                { key: 'shadow', label: 'Vùng tối', min: -100, max: 100 },
                                { key: 'sharpen', label: 'Độ sắc nét', min: -100, max: 100 },
                                { key: 'vignette', label: 'Viền tối', min: -100, max: 100 },
                                { key: 'filmGrain', label: 'Hạt phim (Grain)', min: 0, max: 100 },
                                { key: 'halation', label: 'Ánh sáng Halation', min: 0, max: 100 },
                              ] as const
                            ).map((adj) => (
                              <div
                                key={adj.key}
                                className="flex items-center justify-between gap-1.5"
                              >
                                <span className={`w-24 shrink-0 truncate ${themeMode === 'light' ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>{adj.label}</span>
                                <input
                                  type="range"
                                  min={adj.min}
                                  max={adj.max}
                                  value={(currentClip[adj.key] as number) ?? 0}
                                  onChange={(e) =>
                                    updateSelectedClipProp(adj.key, Number(e.target.value))
                                  }
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={(currentClip[adj.key] as number) ?? 0}
                                  min={adj.min}
                                  max={adj.max}
                                  step={1}
                                  widthClass="w-16"
                                  ariaLabel={adj.label}
                                  onChange={(val) => updateSelectedClipProp(adj.key, val)}
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        {adjustSubTab === 'hsl' && (() => {
                          const channelVal = currentClip.hslChannels?.[activeHslColor] || {
                            hue: 0,
                            sat: 0,
                            bri: 0,
                          };
                          const updateHslChannel = (field: 'hue' | 'sat' | 'bri', v: number) => {
                            const nextChannels = {
                              ...(currentClip.hslChannels || {}),
                              [activeHslColor]: {
                                ...channelVal,
                                [field]: v,
                              },
                            };
                            updateSelectedClipProp('hslChannels', nextChannels);
                          };
                          return (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between px-1">
                                {(
                                  [
                                    { id: 'red', hex: '#EF4444' },
                                    { id: 'orange', hex: '#F97316' },
                                    { id: 'yellow', hex: '#EAB308' },
                                    { id: 'green', hex: '#22C55E' },
                                    { id: 'cyan', hex: '#06B6D4' },
                                    { id: 'blue', hex: '#3B82F6' },
                                    { id: 'purple', hex: '#A855F7' },
                                    { id: 'magenta', hex: '#EC4899' },
                                  ] as Array<{ id: HslChannelColor; hex: string }>
                                ).map((col) => {
                                  const chCfg = currentClip.hslChannels?.[col.id];
                                  const hasEdits = Boolean(
                                    chCfg && (chCfg.hue !== 0 || chCfg.sat !== 0 || chCfg.bri !== 0)
                                  );
                                  return (
                                    <button
                                      key={col.id}
                                      type="button"
                                      onClick={() => setActiveHslColor(col.id)}
                                      style={{ backgroundColor: col.hex }}
                                      className={`relative w-5 h-5 rounded-full cursor-pointer ${
                                        activeHslColor === col.id
                                          ? themeMode === 'light'
                                            ? 'ring-2 ring-[#0F172A] ring-offset-1 scale-110'
                                            : 'ring-2 ring-white scale-110'
                                          : 'opacity-75 hover:opacity-100'
                                      }`}
                                    >
                                      {hasEdits && (
                                        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#00CAE0]" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-[#00CAE0] font-mono">
                                  Kênh HSL: {activeHslColor.toUpperCase()}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextChannels = { ...(currentClip.hslChannels || {}) };
                                    delete nextChannels[activeHslColor];
                                    updateSelectedClipProp('hslChannels', nextChannels);
                                  }}
                                  className="text-[#94A3B8] hover:text-[#00CAE0] cursor-pointer"
                                >
                                  Đặt lại kênh
                                </button>
                              </div>
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#A1A1AA] w-20 shrink-0 truncate">Tông (Hue)</span>
                                <input
                                  type="range"
                                  min={-100}
                                  max={100}
                                  value={channelVal.hue}
                                  onChange={(e) => updateHslChannel('hue', Number(e.target.value))}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={channelVal.hue}
                                  min={-100}
                                  max={100}
                                  step={1}
                                  widthClass="w-16"
                                  ariaLabel="Tông màu Hue kênh"
                                  onChange={(val) => updateHslChannel('hue', val)}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#A1A1AA] w-20 shrink-0 truncate">Độ bão hòa</span>
                                <input
                                  type="range"
                                  min={-100}
                                  max={100}
                                  value={channelVal.sat}
                                  onChange={(e) => updateHslChannel('sat', Number(e.target.value))}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={channelVal.sat}
                                  min={-100}
                                  max={100}
                                  step={1}
                                  widthClass="w-16"
                                  ariaLabel="Độ bão hòa HSL kênh"
                                  onChange={(val) => updateHslChannel('sat', val)}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[#A1A1AA] w-20 shrink-0 truncate">Độ sáng</span>
                                <input
                                  type="range"
                                  min={-100}
                                  max={100}
                                  value={channelVal.bri}
                                  onChange={(e) => updateHslChannel('bri', Number(e.target.value))}
                                  className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                />
                                <NumericBoxWithSteppers
                                  value={channelVal.bri}
                                  min={-100}
                                  max={100}
                                  step={1}
                                  widthClass="w-16"
                                  ariaLabel="Độ sáng HSL kênh"
                                  onChange={(val) => updateHslChannel('bri', val)}
                                />
                              </div>
                            </div>
                          );
                        })()}

                        {adjustSubTab === 'curves' && (() => {
                          const pts: Array<[number, number]> =
                            currentClip.lumaCurvePoints && currentClip.lumaCurvePoints.length === 5
                              ? currentClip.lumaCurvePoints
                              : [
                                  [0, 0],
                                  [0.25, 0.25],
                                  [0.5, 0.5],
                                  [0.75, 0.75],
                                  [1, 1],
                                ];
                          const setPtY = (idx: number, yNorm: number) => {
                            const clamped = Number(Math.max(0, Math.min(1, yNorm)).toFixed(2));
                            const nextPts = pts.map((p, i) =>
                              i === idx ? ([p[0], clamped] as [number, number]) : p
                            );
                            updateSelectedClipProp('lumaCurvePoints', nextPts);
                          };
                          const svgPath = pts
                            .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${Math.round(x * 120)} ${Math.round((1 - y) * 120)}`)
                            .join(' ');
                          return (
                            <div className="p-2.5 bg-[#121216] border border-[#2B2B34] rounded space-y-2.5 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="text-[#00CAE0] font-semibold">
                                  Đường cong Sáng tối (Luma Curve)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedClipProp('lumaCurvePoints', undefined)}
                                  className="text-[10px] text-[#94A3B8] hover:text-[#00CAE0] cursor-pointer"
                                >
                                  Đặt lại
                                </button>
                              </div>
                              <div data-keep-dark="true" className="flex items-center justify-center bg-[#0B0C10] border border-[#252732] rounded p-2">
                                <svg width={120} height={120} viewBox="0 0 120 120" className="overflow-visible select-none">
                                  {[30, 60, 90].map((g) => (
                                    <g key={g}>
                                      <line x1={g} y1={0} x2={g} y2={120} stroke="#232530" strokeWidth={1} />
                                      <line x1={0} y1={g} x2={120} y2={g} stroke="#232530" strokeWidth={1} />
                                    </g>
                                  ))}
                                  <line x1={0} y1={120} x2={120} y2={0} stroke="#383B4A" strokeDasharray="3 3" strokeWidth={1} />
                                  <path d={svgPath} fill="none" stroke="#00CAE0" strokeWidth={2} />
                                  {pts.slice(1, 4).map(([x, y], i) => {
                                    const ptIdx = i + 1;
                                    return (
                                      <circle
                                        key={ptIdx}
                                        cx={Math.round(x * 120)}
                                        cy={Math.round((1 - y) * 120)}
                                        r={5}
                                        fill="#FFFFFF"
                                        stroke="#00CAE0"
                                        strokeWidth={2}
                                        className="cursor-ns-resize"
                                        onPointerDown={(ev) => {
                                          ev.preventDefault();
                                          const svgEl = ev.currentTarget.ownerSVGElement;
                                          if (!svgEl) return;
                                          const onMove = (me: PointerEvent) => {
                                            const rect = svgEl.getBoundingClientRect();
                                            const relY = 1 - (me.clientY - rect.top) / Math.max(1, rect.height);
                                            setPtY(ptIdx, relY);
                                          };
                                          const onUp = () => {
                                            window.removeEventListener('pointermove', onMove);
                                            window.removeEventListener('pointerup', onUp);
                                          };
                                          window.addEventListener('pointermove', onMove);
                                          window.addEventListener('pointerup', onUp);
                                        }}
                                      />
                                    );
                                  })}
                                </svg>
                              </div>
                              {[
                                { idx: 1, label: 'Vùng tối (25%):' },
                                { idx: 2, label: 'Trung tính (50%):' },
                                { idx: 3, label: 'Vùng sáng (75%):' },
                              ].map((row) => {
                                const valPct = Math.round(pts[row.idx][1] * 100);
                                return (
                                  <div key={row.idx} className="flex items-center justify-between gap-1.5">
                                    <span className="text-[#A1A1AA] w-24 shrink-0 truncate">{row.label}</span>
                                    <input
                                      type="range"
                                      min={0}
                                      max={100}
                                      value={valPct}
                                      onChange={(e) => setPtY(row.idx, Number(e.target.value) / 100)}
                                      className="flex-1 min-w-0 accent-[#00CAE0] h-1"
                                    />
                                    <span className="w-9 text-right font-mono text-[#00CAE0]">{valPct}%</span>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}

                        {adjustSubTab === 'wheel' && (() => {
                          const wheels = currentClip.colorWheels || {};
                          const updateWheel = (zone: 'lift' | 'gamma' | 'gain', vec: [number, number]) => {
                            updateSelectedClipProp('colorWheels', {
                              ...wheels,
                              [zone]: vec,
                            });
                          };
                          return (
                            <div className="p-2.5 bg-[#121216] border border-[#2B2B34] rounded space-y-2.5 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="text-[#00CAE0] font-semibold">
                                  Bánh xe cân bằng màu (Lift / Gamma / Gain)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedClipProp('colorWheels', undefined)}
                                  className="text-[10px] text-[#94A3B8] hover:text-[#00CAE0] cursor-pointer"
                                >
                                  Đặt lại
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                {(
                                  [
                                    { key: 'lift', label: 'Lift (Tối)' },
                                    { key: 'gamma', label: 'Gamma (Giữa)' },
                                    { key: 'gain', label: 'Gain (Sáng)' },
                                  ] as const
                                ).map((wDef) => {
                                  const [vx, vy] = wheels[wDef.key] || [0, 0];
                                  return (
                                    <div key={wDef.key} className="flex flex-col items-center gap-1">
                                      <div
                                        onPointerDown={(ev) => {
                                          const wheelEl = ev.currentTarget;
                                          const applyPointer = (cx: number, cy: number) => {
                                            const r = wheelEl.getBoundingClientRect();
                                            const nx = ((cx - r.left) / r.width) * 2 - 1;
                                            const ny = 1 - ((cy - r.top) / r.height) * 2;
                                            const mag = Math.hypot(nx, ny);
                                            const sx = mag > 1 ? nx / mag : nx;
                                            const sy = mag > 1 ? ny / mag : ny;
                                            updateWheel(wDef.key, [
                                              Number(sx.toFixed(2)),
                                              Number(sy.toFixed(2)),
                                            ]);
                                          };
                                          applyPointer(ev.clientX, ev.clientY);
                                          const onMove = (me: PointerEvent) => applyPointer(me.clientX, me.clientY);
                                          const onUp = () => {
                                            window.removeEventListener('pointermove', onMove);
                                            window.removeEventListener('pointerup', onUp);
                                          };
                                          window.addEventListener('pointermove', onMove);
                                          window.addEventListener('pointerup', onUp);
                                        }}
                                        onDoubleClick={() => updateWheel(wDef.key, [0, 0])}
                                        title="Kéo để chỉnh màu · Nhấp đúp để đặt lại 0"
                                        style={{
                                          background:
                                            'radial-gradient(circle, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 65%), conic-gradient(from 90deg, #ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #ec4899, #ef4444)',
                                        }}
                                        className="relative w-16 h-16 rounded-full border border-white/25 cursor-crosshair shadow-inner select-none"
                                      >
                                        <span
                                          style={{
                                            left: `${50 + vx * 42}%`,
                                            top: `${50 - vy * 42}%`,
                                          }}
                                          className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border border-black shadow"
                                        />
                                      </div>
                                      <span className="text-[9.5px] font-medium text-[#D4D4D8]">{wDef.label}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>

          {/* MOBILE QUICK TRANSPORT & EDIT TOOLBAR (< md) */}
          <div className={`flex md:hidden items-center justify-between px-2 py-1.5 border-y text-xs shrink-0 select-none ${
            themeMode === 'light'
              ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A]'
              : 'bg-[#14151A] border-[#262730] text-[#D1D5DB]'
          }`}>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                title="Hoàn tác (Undo)"
                className={`p-1.5 rounded transition-all cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-[#E2E8F0] hover:bg-[#CBD5E1] text-[#0F172A] disabled:opacity-30'
                    : 'bg-[#1F2028] hover:bg-[#2A2B36] text-[#D1D5DB] disabled:opacity-30'
                }`}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                title="Làm lại (Redo)"
                className={`p-1.5 rounded transition-all cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-[#E2E8F0] hover:bg-[#CBD5E1] text-[#0F172A] disabled:opacity-30'
                    : 'bg-[#1F2028] hover:bg-[#2A2B36] text-[#D1D5DB] disabled:opacity-30'
                }`}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                title={isPlaying ? 'Tạm dừng (Play/Pause)' : 'Phát (Play/Pause)'}
                className="p-1.5 px-2.5 rounded-full bg-[#00CAE0] text-[#071013] font-bold flex items-center gap-1 cursor-pointer shadow-xs active:scale-95 transition-transform"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              </button>
              <span className="font-mono text-[10px] text-[#A1A1AA] ml-1">
                {formatTimecode(playheadSec)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSplitAtTime(playheadSec, false)}
                className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer transition-all ${
                  themeMode === 'light'
                    ? 'bg-[#FFFFFF] hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                    : 'bg-[#1F2028] hover:bg-[#2A2B36] text-[#D1D5DB] border-[#2D303B]'
                }`}
              >
                <Scissors className="w-3 h-3 text-[#00CAE0]" />
                <span>{language === 'en' ? 'Split' : 'Tách'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleDeleteMediaCardsAndClips()}
                disabled={!selectedClipId}
                className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer transition-all ${
                  themeMode === 'light'
                    ? 'bg-[#FEE2E2] hover:bg-[#FECACA] text-[#DC2626] border-[#FCA5A5] disabled:opacity-30'
                    : 'bg-[#1F2028] hover:bg-[#2A2B36] text-[#FCA5A5] hover:text-[#EF4444] border-[#2D303B] disabled:opacity-30'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>{language === 'en' ? 'Delete' : 'Xóa'}</span>
              </button>

              {currentClip ? (
                <button
                  type="button"
                  onClick={() => {
                    updateSelectedClipProp('flipH', !currentClip.flipH);
                  }}
                  title="Lật ngang (Mirror)"
                  className={`p-1.5 rounded border cursor-pointer transition-all ${
                    themeMode === 'light'
                      ? 'bg-[#FFFFFF] hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                      : 'bg-[#1F2028] hover:bg-[#2A2B36] text-[#D1D5DB] border-[#2D303B]'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5 text-[#00CAE0]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTopLeftCategory('text');
                    setTextSubTab('basic');
                  }}
                  title="Thêm chữ nhanh"
                  className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer transition-all ${
                    themeMode === 'light'
                      ? 'bg-[#FFFFFF] hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
                      : 'bg-[#1F2028] hover:bg-[#2A2B36] text-[#D1D5DB] border-[#2D303B]'
                  }`}
                >
                  <Type className="w-3 h-3 text-[#00CAE0]" />
                  <span>+ Chữ</span>
                </button>
              )}
            </div>
          </div>

          {/* DESKTOP HORIZONTAL WORKSPACE SPLITTER (Upper Zones 1-3 vs Lower Timeline) */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={
              language === 'en'
                ? 'Resize Timeline panel height (double-click to reset)'
                : 'Kéo để chỉnh chiều cao Timeline (nhấp đúp đặt lại)'
            }
            title={
              language === 'en'
                ? 'Drag to resize Timeline height • Double-click to reset (60/40)'
                : 'Kéo lên/xuống chỉnh chiều cao Timeline • Nhấp đúp để đặt lại (60/40)'
            }
            onMouseDown={handleStartWorkspaceSplitDrag}
            onDoubleClick={() => {
              setWorkspaceTopPct(60);
              try {
                window.localStorage?.removeItem('tdocut_workspace_top_pct');
              } catch {
                // Ignore storage error
              }
            }}
            className={`hidden md:flex h-1.5 shrink-0 cursor-row-resize items-center justify-center group transition-colors ${
              themeMode === 'light' ? 'hover:bg-[#00CAE0]/20' : 'hover:bg-[#00CAE0]/25'
            }`}
          >
            <div
              className={`w-14 h-0.5 rounded-full transition-colors ${
                themeMode === 'light'
                  ? 'bg-[#CBD5E1] group-hover:bg-[#00CAE0]'
                  : 'bg-[#2E303B] group-hover:bg-[#00CAE0]'
              }`}
            />
          </div>

          {/* LOWER HALF: ZONE 4 (CAPCUT PC MULTI-TRACK TIMELINE) */}
          <div
            data-zone-focus={activeZoneFocus === 'timeline' ? 'active' : 'inactive'}
            onMouseDownCapture={() => {
              setActiveZoneFocus('timeline');
              setSelectedResourceIds([]);
              if (previewMode === 'SOURCE') {
                exitSourcePreview();
              }
            }}
            className="flex-1 tdocut-split-bottom min-h-0 overflow-hidden"
          >
            <MultiTrackTimeline
              clips={effectiveTimelineClips}
              tracks={timelineTracks}
              markers={markers}
              playheadSec={playheadSec}
              isPlaying={isPlaying}
              pixelsPerSecond={pixelsPerSecond}
              selectedClipId={selectedClipId}
              selectedClipIds={selectedClipIds}
              rangeStartIndex={rangeStartIndex}
              rangeEndIndex={rangeEndIndex}
              targetDurationSec={targetDurationSec}
              snapEnabled={snapEnabled}
              autoSnapEdge={autoSnapEdge}
              audioLinked={audioLinked}
              toolMode={toolMode}
              onToolModeChange={setToolMode}
              canUndo={historyPast.length > 0}
              canRedo={historyFuture.length > 0}
              hasClipboardAttributes={Boolean(clipboardAttrs)}
              hasClipboardClips={clipboardClips.length > 0}
              trackLocks={trackLocks}
              trackHidden={trackHidden}
              trackMuted={trackMuted}
              soloTrackIdx={soloTrackIdx}
              onSoloTrackChange={setSoloTrackIdx}
              onNudgeSelectedClips={(deltaFrames) => {
                const targetIds =
                  selectedClipIds.length > 0
                    ? selectedClipIds
                    : selectedClipId
                    ? [selectedClipId]
                    : [];
                if (targetIds.length === 0) return;
                commitClips((prev) => nudgeClipsByFrames(prev, targetIds, deltaFrames, 30, trackLocks));
              }}
              onToggleClipLock={(clipId) => {
                commitClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, locked: !c.locked } : c))
                );
              }}
              onUpdateClipQuickFields={(clipId, patch, commitKey) => {
                commitClips(
                  (prev) => prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  commitKey
                );
              }}
              onCompactAllTracks={() => {
                commitClips((prev) => compactSequenceRemoveGaps(prev, trackLocks));
                showToast(
                  language === 'en'
                    ? 'Compacted gaps across unlocked tracks'
                    : 'Đã dồn liền khoảng trống trên các rãnh mở khóa'
                );
              }}
              onDeleteMarker={(markerId) => {
                setMarkers((prev) => prev.filter((m) => m.id !== markerId));
              }}
              coverDataUrl={coverDataUrl}
              onClearInOutRange={() => {
                setMarkInSec(null);
                setMarkOutSec(null);
              }}
              onPlayheadChange={(sec) => {
                setActiveZoneFocus('timeline');
                setPlayheadSec(sec);
              }}
              onZoomChange={setPixelsPerSecond}
              onSelectClip={(id) => {
                setActiveZoneFocus('timeline');
                setSelectedResourceIds([]);
                setSelectedClipId(id);
                setSelectedClipIds(id ? [id] : []);
                setInspectorMode(id ? 'clip' : 'project_details');
              }}
              onSelectMultipleClips={(ids) => {
                setActiveZoneFocus('timeline');
                setSelectedResourceIds([]);
                setSelectedClipIds(ids);
                setSelectedClipId(ids[0] ?? null);
                setInspectorMode(ids.length > 0 ? 'clip' : 'project_details');
              }}
              onDragSessionStart={() => {
                pushUndoSnapshot();
                dragSessionInitialClipsRef.current = clipsRef.current;
              }}
              onPreviewClipsDuringDrag={(nextClips) => {
                clipsRef.current = nextClips;
                setClips(nextClips);
                ensureTracksForClips(nextClips);
              }}
              onDragSessionEnd={() => {
                const initialClips = dragSessionInitialClipsRef.current;
                dragSessionInitialClipsRef.current = null;
                const latestClips = clipsRef.current;
                let draggedTrack0 = false;
                if (initialClips) {
                  const initialById = new Map(initialClips.map((c) => [c.id, c]));
                  const initialT0Count = initialClips.filter((c) => c.trackIndex === 0).length;
                  const latestT0Count = latestClips.filter((c) => c.trackIndex === 0).length;
                  if (initialT0Count !== latestT0Count) {
                    draggedTrack0 = true;
                  } else {
                    for (const c of latestClips) {
                      const prevClip = initialById.get(c.id);
                      if (
                        prevClip &&
                        (prevClip.trackIndex === 0 || c.trackIndex === 0) &&
                        (prevClip.trackIndex !== c.trackIndex ||
                          Math.abs(prevClip.startTime - c.startTime) > 0.001 ||
                          Math.abs(prevClip.duration - c.duration) > 0.001)
                      ) {
                        draggedTrack0 = true;
                        break;
                      }
                    }
                  }
                }
                if (snapEnabled && draggedTrack0) {
                  const packed = packTrackClipsContiguously(latestClips, 0);
                  clipsRef.current = packed;
                  setClips(packed);
                  ensureTracksForClips(packed);
                } else {
                  ensureTracksForClips(latestClips);
                }
              }}
              onSplitAtPlayhead={() => handleSplitAtTime(playheadSec, false)}
              onSplitAtExactTime={(clipId, timeSec) => handleSplitAtTime(timeSec, false, clipId)}
              onDeleteSelected={(overrideClipId) => {
                handleDeleteMediaCardsAndClips(overrideClipId ? [overrideClipId] : undefined);
              }}
              onShuffleRange={() => {
                commitClips((prev) =>
                  shuffleVideoClipsInRange(
                    prev,
                    rangeStartIndex,
                    rangeEndIndex,
                    Date.now(),
                    targetDurationSec > 0 ? targetDurationSec : undefined
                  )
                );
                showToast(
                  targetDurationSec > 0
                    ? `Đã đảo ngẫu nhiên Clip ${rangeStartIndex}..${rangeEndIndex} và khớp đúng ${targetDurationSec}s!`
                    : `Đã đảo ngẫu nhiên các clip từ #${rangeStartIndex} đến #${rangeEndIndex}!`
                );
              }}
              onBatchTrim={(targetSec) => {
                commitClips((prev) => batchTrimClips(prev, targetSec));
                showToast(
                  Array.isArray(targetSec)
                    ? `Đã cắt hàng loạt ngẫu nhiên (${targetSec[0]}s - ${targetSec[1]}s) lấy phần giữa clip!`
                    : `Đã cắt hàng loạt tất cả clip về ${targetSec}s (lấy phần giữa)!`
                );
              }}
              onRangeStartChange={setRangeStartIndex}
              onRangeEndChange={setRangeEndIndex}
              onTargetDurationChange={setTargetDurationSec}
              onMoveClipStart={(clipId, newStartSec, newTrackIndex) => {
                const anchorNow = clipsRef.current.find((c) => c.id === clipId);
                if (!anchorNow) return;
                const anchorTrackDef = timelineTracks.find((t) => t.index === anchorNow.trackIndex);
                const anchorIsTextClip =
                  anchorTrackDef?.kind === 'text' ||
                  (anchorNow.subtitleText !== undefined && !anchorNow.stickerEmoji);
                const anchorIsAudioClip =
                  !anchorIsTextClip &&
                  (anchorTrackDef?.kind === 'audio' ||
                    anchorNow.mediaKind === 'audio' ||
                    anchorNow.trackIndex === 1 ||
                    STACKED_AUDIO_TRACK_INDICES.includes(anchorNow.trackIndex));
                const anchorIsVideoOrOverlayClip = !anchorIsTextClip && !anchorIsAudioClip;

                const isDynamicTextTarget =
                  newTrackIndex !== undefined &&
                  anchorIsTextClip &&
                  newTrackIndex >= 6 &&
                  !STACKED_OVERLAY_TRACK_INDICES.includes(newTrackIndex) &&
                  !STACKED_AUDIO_TRACK_INDICES.includes(newTrackIndex);
                const isDynamicOverlayTarget =
                  newTrackIndex !== undefined &&
                  anchorIsVideoOrOverlayClip &&
                  STACKED_OVERLAY_TRACK_INDICES.includes(newTrackIndex);
                const isDynamicAudioTarget =
                  newTrackIndex !== undefined &&
                  anchorIsAudioClip &&
                  STACKED_AUDIO_TRACK_INDICES.includes(newTrackIndex);

                // Dynamically register stacked Text (T2/T3), Video/Overlay (V2/V3), or Audio (A2/A3) layers
                if (
                  newTrackIndex !== undefined &&
                  !timelineTracks.some((t) => t.index === newTrackIndex) &&
                  !trackLocks[newTrackIndex] &&
                  (isDynamicTextTarget || isDynamicOverlayTarget || isDynamicAudioTarget)
                ) {
                  const dynamicKind: 'text' | 'overlay' | 'audio' = isDynamicAudioTarget
                    ? 'audio'
                    : isDynamicOverlayTarget
                    ? 'overlay'
                    : 'text';
                  const targetIdx = newTrackIndex;
                  setTimelineTracks((prev) => {
                    if (prev.some((t) => t.index === targetIdx)) return prev;
                    const newDef = buildDynamicTrackDef(targetIdx, dynamicKind, prev);
                    return dynamicKind === 'audio' ? [...prev, newDef] : [newDef, ...prev];
                  });
                }
                commitClips((prev) => {
                  const anchor = prev.find((c) => c.id === clipId);
                  if (!anchor) return prev;
                  const deltaTime = newStartSec - anchor.startTime;
                  const targetTrackIsKnown =
                    newTrackIndex !== undefined &&
                    timelineTracks.some((t) => t.index === newTrackIndex);
                  const inferredTargetKind =
                    newTrackIndex !== undefined
                      ? timelineTracks.find((t) => t.index === newTrackIndex)?.kind ??
                        (isDynamicAudioTarget
                          ? 'audio'
                          : isDynamicOverlayTarget
                          ? 'overlay'
                          : isDynamicTextTarget
                          ? 'text'
                          : undefined)
                      : anchorTrackDef?.kind;
                  const sameKind =
                    Boolean(anchorTrackDef?.kind) && inferredTargetKind === anchorTrackDef?.kind;
                  const textToText = anchorIsTextClip && inferredTargetKind === 'text';
                  const audioToAudio = anchorIsAudioClip && inferredTargetKind === 'audio';
                  const videoOverlayCompatible =
                    anchorIsVideoOrOverlayClip &&
                    (inferredTargetKind === 'video' || inferredTargetKind === 'overlay');
                  const canMoveTrack =
                    newTrackIndex !== undefined &&
                    (targetTrackIsKnown ||
                      isDynamicTextTarget ||
                      isDynamicOverlayTarget ||
                      isDynamicAudioTarget) &&
                    (sameKind || textToText || audioToAudio || videoOverlayCompatible);
                  const deltaTrack = canMoveTrack ? newTrackIndex! - anchor.trackIndex : 0;

                  const activeIds =
                    selectedClipIds.length > 1 && selectedClipIds.includes(clipId)
                      ? selectedClipIds
                      : [clipId];

                  const validTrackIndices = timelineTracks.map((t) => t.index);
                  if (
                    canMoveTrack &&
                    newTrackIndex !== undefined &&
                    !validTrackIndices.includes(newTrackIndex)
                  ) {
                    validTrackIndices.push(newTrackIndex);
                  }

                  const moved = moveSelectedClipsByDelta(
                    prev,
                    activeIds,
                    deltaTime,
                    deltaTrack,
                    validTrackIndices,
                    trackLocks,
                    audioLinked
                  );

                  // Pack the main video track ONLY when a Track 0 clip was involved in this move
                  const touchesMainTrack =
                    anchor.trackIndex === 0 ||
                    newTrackIndex === 0 ||
                    activeIds.some((id) => prev.find((c) => c.id === id)?.trackIndex === 0);
                  return snapEnabled && touchesMainTrack
                    ? packTrackClipsContiguously(moved, 0)
                    : moved;
                });
              }}
              onDropResourceOnTimeline={handleDropResourceOnTimeline}
              onOpenTransitions={(clipId) => {
                setTopLeftCategory('transitions');
                setSelectedClipId(clipId);
                setSelectedClipIds([clipId]);
              }}
              activeSelectedTransition={selectedTransitionItem}
              onAddTrackLayer={handleAddTrackLayer}
              onDeleteTrackLayer={handleDeleteTrackLayer}
              onMoveTrackOrder={handleMoveTrackOrder}
              onResizeClipEdge={handleResizeClipEdge}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onTrimStartToPlayhead={() => handleTrimClipEdgeToPlayhead('left')}
              onTrimEndToPlayhead={() => handleTrimClipEdgeToPlayhead('right')}
              onFreezeFrame={() => {
                handleFreezeFrameSafe();
              }}
              onReverseSelected={() => {
                if (!currentClip) return;
                updateSelectedClipProp('reversed', !currentClip.reversed);
                showToast(
                  !currentClip.reversed
                    ? `Đã bật phát ngược (Reverse) cho "${currentClip.name}"`
                    : `Đã tắt phát ngược cho "${currentClip.name}"`
                );
              }}
              onQuickFlipSelected={() => {
                if (!currentClip) return;
                updateSelectedClipProp('flipH', !currentClip.flipH);
              }}
              onQuickRotateSelected={() => {
                if (!currentClip) return;
                updateSelectedClipProp('rotation', ((currentClip.rotation ?? 0) + 90) % 360);
              }}
              onToggleSnap={() => {
                setSnapEnabled((s) => {
                  const next = !s;
                  if (next) {
                    commitClips((prev) => packTrackClipsContiguously(prev, 0));
                  }
                  return next;
                });
              }}
              onToggleAutoSnapEdge={() => {
                setAutoSnapEdge((n) => {
                  const next = !n;
                  showToast(
                    next
                      ? 'Đã BẬT Tự động bắt dính mép clip (Auto Snapping - Phím N)!'
                      : 'Đã TẮT Tự động bắt dính mép clip (Phím N)!'
                  );
                  return next;
                });
              }}
              onToggleAudioLink={() => {
                setAudioLinked((l) => {
                  const next = !l;
                  showToast(
                    next
                      ? 'Đã BẬT Liên kết Video & Âm thanh (Linkage - Ctrl+G)!'
                      : 'Đã TẮT Liên kết Video & Âm thanh!'
                  );
                  return next;
                });
              }}
              onToggleTrackLock={(idx) => {
                pushUndoSnapshot();
                setTrackLocks((prev) => ({ ...prev, [idx]: !prev[idx] }));
              }}
              onToggleTrackHidden={(idx) => {
                pushUndoSnapshot();
                setTrackHidden((prev) => ({ ...prev, [idx]: !prev[idx] }));
              }}
              onToggleTrackMuted={(idx) => {
                pushUndoSnapshot();
                setTrackMuted((prev) => ({ ...prev, [idx]: !prev[idx] }));
              }}
              onCloseGapAtTime={(trackIndex, timeSec) => {
                commitClips((prev) => closeGapAtTimeOnTrack(prev, trackIndex, timeSec));
              }}
              onCloseAllGapsOnTrack={(trackIndex) => {
                commitClips((prev) => closeAllGapsOnTrack(prev, trackIndex));
              }}
              onCopySelectedClips={handleCopySelectedClips}
              onCutSelectedClips={handleCutSelectedClips}
              onPasteClipboardClips={handlePasteClipboardClips}
              onToggleDisableClip={handleToggleDisableClip}
              onGroupSelectedClips={handleGroupSelectedClips}
              onUngroupSelectedClips={handleUngroupSelectedClips}
              onAiExtendClip={(clipId) => {
                const target = clips.find((c) => c.id === clipId);
                if (!target) return;
                const nextDuration = Number((target.duration + 2.0).toFixed(2));
                const maxSource = target.sourceDuration;
                const isVideoClip =
                  target.mediaKind === 'video' ||
                  (target.trackIndex === 0 && !target.subtitleText && !target.stickerEmoji && target.mediaKind !== 'image');

                if (isVideoClip && maxSource && target.sourceIn + target.duration * (target.speed || 1) + 0.05 >= maxSource) {
                  // Video already reached source EOF: stretch speed cleanly (with smoothSlowMo) instead of freezing past EOF
                  const currentPlayedSpan = target.duration * (target.speed || 1);
                  const newSpeed = Math.max(0.25, Number((currentPlayedSpan / nextDuration).toFixed(2)));
                  commitClips((prev) =>
                    prev.map((c) =>
                      c.id === clipId
                        ? { ...c, duration: nextDuration, speed: newSpeed, smoothSlowMo: 'frame_blending' }
                        : c
                    )
                  );
                  showToast(
                    language === 'en'
                      ? `Extended clip +2.0s via smooth slow-motion (${newSpeed}x) without freezing EOF.`
                      : `Đã kéo dài +2.0s bằng làm mượt Slow-mo (${newSpeed}x) để không bị đứng hình cuối video!`
                  );
                  return;
                }

                commitClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, duration: nextDuration } : c))
                );
                showToast(
                  language === 'en' ? 'Extended clip by +2.0s.' : 'Đã kéo dài clip thêm +2.0 giây!'
                );
              }}
              onSyncVideoAudio={(clipId) => {
                const target = clips.find((c) => c.id === clipId);
                if (!target) return;
                commitClips((prev) => {
                  const audioTrackClips = prev.filter((c) => c.trackIndex === 1);
                  const linked = audioTrackClips.find((c) => c.linkedClipId === target.id);
                  const overlapping =
                    linked ||
                    audioTrackClips.find(
                      (c) =>
                        c.startTime < target.startTime + target.duration &&
                        c.startTime + c.duration > target.startTime
                    );
                  const matchId = overlapping?.id;
                  if (!matchId) return prev;
                  return prev.map((c) =>
                    c.id === matchId ? { ...c, startTime: target.startTime } : c
                  );
                });
              }}
              onExportSelectedClip={(clipId) => {
                setSelectedClipId(clipId);
                setSelectedClipIds([clipId]);
                setIsExportModalOpen(true);
              }}
              onReplaceClipMedia={(clipId) => {
                pendingReplaceClipIdRef.current = clipId;
                setSelectedClipId(clipId);
                mediaInputRef.current?.click();
              }}
              onQuickAiAction={(action, clipId) => {
                const targetId = clipId || selectedClipId || clips[0]?.id;
                if (action === 'crop') {
                  if (!targetId) return;
                  setSelectedClipId(targetId);
                  setSelectedClipIds([targetId]);
                  setIsPreviewCropMode((prev) => !prev);
                } else if (action === 'filler_words') {
                  handleGenerateAutoCaptions();
                } else if (action === 'noise_reduction') {
                  commitClips((prev) =>
                    prev.map((c) =>
                      !targetId || c.id === targetId
                        ? { ...c, noiseReduction: true, enhanceVoice: true }
                        : c
                    )
                  );
                } else if (action === 'auto_cutout') {
                  commitClips((prev) =>
                    prev.map((c) =>
                      c.id === targetId ? { ...c, autoCutout: !c.autoCutout } : c
                    )
                  );
                  setInspectorMode('clip');
                  setInspectorTab('video');
                  setVideoSubTab('cutout');
                } else if (action === 'retouch' || action === 'enhance') {
                  commitClips((prev) =>
                    prev.map((c) =>
                      c.id === targetId
                        ? {
                            ...c,
                            smoothSkin: 65,
                            faceBrighten: 45,
                            retouchBrighten: 45,
                            whiteTeeth: 50,
                            retouchWhiteTeeth: 50,
                            protectSkinTone: true,
                            warmth: Math.max(c.warmth ?? 0, 8),
                            saturation: Math.min(c.saturation ?? 0, 12),
                          }
                        : c
                    )
                  );
                  setInspectorMode('clip');
                  setInspectorTab('video');
                  setVideoSubTab('enhance');
                } else if (action === 'voice_clean') {
                  handleRemoveDeadAirSilence();
                } else if (action === 'hd_upscale') {
                  commitClips((prev) =>
                    prev.map((c) =>
                      c.id === targetId
                        ? { ...c, aiUpscale: true, sharpen: 35, contrast: 12 }
                        : c
                    )
                  );
                  setPreviewQuality('full');
                } else if (action === 'prerender') {
                  if (currentClip?.autoCutout) warmUpBackgroundSegmenter();
                  setPreviewQuality('full');
                  showToast('Đã tối ưu bộ nhớ đệm & nâng chất lượng Preview mượt!');
                } else if (action === 'canvas') {
                  if (targetId) {
                    setSelectedClipId(targetId);
                    setSelectedClipIds([targetId]);
                  }
                  setInspectorMode('clip');
                  setInspectorTab('video');
                  setVideoSubTab('basic');
                } else if (action === 'transcript') {
                  setTopLeftCategory('captions');
                  handleGenerateAutoCaptions();
                } else if (action === 'ai_edit') {
                  setIsMatrixModalOpen(true);
                } else if (action === 'multicam') {
                  setBlurredPadding916((b) => !b);
                  showToast('Đã chuyển chế độ khung hình Nền mờ / Đa lớp Canvas!');
                } else if (action === 'save_preset') {
                  handleSaveSubProject(`Preset_${currentClip?.name || 'Custom'}`);
                } else if (action === 'open_location') {
                  setTopLeftCategory('media');
                  setSidebarFolder('all');
                } else if (action === 'edit_effects') {
                  setTopLeftCategory('effects');
                } else if (action === 'speed_ramp') {
                  setInspectorMode('clip');
                  setInspectorTab('speed');
                  setSpeedSubTab('curve');
                }
              }}
              onCaptureCover={handleCaptureCover}
              onAddOverlayClip={handleAddOverlayClip}
              onAddQuickClip={() => {
                pendingReplaceClipIdRef.current = null;
                pendingQuickTimelineImportRef.current = true;
                setTopLeftCategory('media');
                setSidebarFolder('all');
                window.addEventListener(
                  'focus',
                  () => {
                    window.setTimeout(() => {
                      pendingQuickTimelineImportRef.current = false;
                    }, 800);
                  },
                  { once: true }
                );
                mediaInputRef.current?.click();
              }}
              isRecordingVoiceover={isRecordingVoiceover}
              onStartVoiceover={handleToggleVoiceoverRecording}
              onAddMarker={() => {
                const newMarker: TimelineMarker = {
                  id: `mk-${Date.now()}`,
                  timeSec: Number(playheadSec.toFixed(2)),
                  label: `Dấu mốc ${markers.length + 1}`,
                  color: '#00CAE0',
                };
                setMarkers((prev) => [...prev, newMarker]);
              }}
              onCycleMarkerColor={(markerId) => {
                const palette: TimelineMarker['color'][] = [
                  '#00CAE0',
                  '#EF4444',
                  '#F59E0B',
                  '#10B981',
                  '#A855F7',
                ];
                setMarkers((prev) =>
                  prev.map((m) => {
                    if (m.id !== markerId) return m;
                    const idx = palette.indexOf(m.color);
                    const nextColor = palette[(idx + 1) % palette.length];
                    return { ...m, color: nextColor };
                  })
                );
              }}
              onAutoBeats={(mode = 'beat1') => {
                if (mode === 'clear') {
                  commitClips((prev) =>
                    prev.map((c) =>
                      c.trackIndex === 1 || c.mediaKind === 'audio' ? { ...c, beatMarkers: [] } : c
                    )
                  );
                  setMarkers((prev) => prev.filter((m) => !m.id.startsWith('beat-')));
                  return;
                }
                const isAudClip = (c: TimelineClip) =>
                  c.trackIndex === 1 ||
                  c.mediaKind === 'audio' ||
                  timelineTracks.some((t) => t.index === c.trackIndex && t.kind === 'audio');
                const aud =
                  clips.find((c) => c.id === selectedClipId && isAudClip(c)) ||
                  clips.find((c) => c.trackIndex === 1) ||
                  clips.find(isAudClip) ||
                  clips.find((c) => c.trackIndex === 0 && !c.disabled && !c.muted);
                if (!aud) {
                  showToast('Chưa có clip âm thanh hoặc video có tiếng trên Timeline để bắt nhịp.');
                  return;
                }
                const updatedClip = generateAutoBeatsForAudioClip(aud, mode);
                const relativeBeatSecs = updatedClip.beatMarkers || [];
                const beatTimelineMarkers: TimelineMarker[] = relativeBeatSecs.map(
                  (relSec, idx) => ({
                    id: `beat-${aud.id}-${idx + 1}`,
                    timeSec: Number((aud.startTime + relSec).toFixed(2)),
                    label: `Beat ${idx + 1}`,
                    color: '#F59E0B',
                  })
                );
                commitClips((prev) =>
                  prev.map((c) =>
                    c.id === aud.id ? { ...c, beatMarkers: relativeBeatSecs } : c
                  )
                );
                setMarkers((prev) => [
                  ...prev.filter((m) => !m.id.startsWith('beat-')),
                  ...beatTimelineMarkers,
                ]);
                showToast(
                  `Đã bắt nhịp tự động (${mode.toUpperCase()}) và gắn ${relativeBeatSecs.length} hạt vàng trên thanh nhạc!`
                );
              }}
              onExtractAudio={(clipId) => {
                const targetClip = clipsRef.current.find((c) => c.id === clipId);
                if (targetClip && (targetClip.locked || trackLocks[targetClip.trackIndex] || trackLocks[1])) {
                  showToast(
                    language === 'en'
                      ? 'Unlock both the video and audio tracks before extracting audio.'
                      : 'Hãy mở khóa rãnh Video & Âm thanh trước khi tách âm thanh!'
                  );
                  return;
                }
                commitClips((prev) => extractAudioFromVideoClip(prev, clipId));
                showToast('Đã trích xuất âm thanh rời xuống Track Âm thanh (Ctrl+Shift+S)!');
              }}
              onCopyAttributes={(clipId) => {
                const c = clips.find((item) => item.id === clipId);
                if (!c) return;
                setClipboardAttrs(copyClipAttributes(c));
              }}
              onPasteAttributes={(clipId) => {
                if (!clipboardAttrs) return;
                commitClips((prev) =>
                  prev.map((c) =>
                    c.id === clipId ? pasteClipAttributes(c, clipboardAttrs) : c
                  )
                );
              }}
              onDuplicateClip={(clipId) => handleDuplicateSelectedClips(clipId, true)}
              onCreateCompoundClip={(clipId) => {
                const targetIds = new Set(
                  selectedClipIds.length > 0 && (!clipId || selectedClipIds.includes(clipId))
                    ? selectedClipIds
                    : clipId
                    ? [clipId]
                    : selectedClipId
                    ? [selectedClipId]
                    : []
                );
                if (targetIds.size === 0) return;
                commitClips((prev) =>
                  prev.map((c) =>
                    targetIds.has(c.id)
                      ? { ...c, isCompoundClip: !c.isCompoundClip, colorHex: '#4F46E5' }
                      : c
                  )
                );
                showToast(
                  `Đã đóng gói ${targetIds.size} clip thành Clip ghép (Compound Clip - Alt+G)!`
                );
              }}
              onVocalIsolation={(clipId, mode) => {
                commitClips((prev) =>
                  prev.map((c) => (c.id === clipId ? { ...c, vocalIsolation: mode } : c))
                );
                showToast(
                  mode === 'keep_vocal'
                    ? 'AI đã tách chỉ giữ lại Giọng hát (Keep Vocal)!'
                    : 'AI đã tách chỉ giữ lại Nhạc nền (Remove Vocal)!'
                );
              }}
              onSetKeyframeEasing={(clipId, easing, kfId) => {
                commitClips((prev) =>
                  prev.map((c) => {
                    if (c.id !== clipId) return c;
                    const existing = c.keyframes?.length
                      ? c.keyframes.map((k) => (!kfId || k.id === kfId ? { ...k, easing, easingRange: undefined } : k))
                      : [
                          {
                            id: `kf-${Date.now()}`,
                            timeOffset: 0,
                            offsetSec: 0,
                            scale: c.scale ?? 100,
                            posX: c.posX ?? 0,
                            posY: c.posY ?? 0,
                            rotation: c.rotation ?? 0,
                            opacity: c.opacity ?? 100,
                            volume: c.volume ?? 100,
                            easing,
                          },
                        ];
                    return { ...c, keyframes: existing };
                  })
                );
              }}
              onDeleteKeyframe={(clipId, kfId) => {
                commitClips((prev) =>
                  prev.map((c) => {
                    if (c.id !== clipId || !c.keyframes) return c;
                    return { ...c, keyframes: c.keyframes.filter((k) => k.id !== kfId) };
                  })
                );
              }}
              onOpenSceneSplitModal={() => setIsSceneCutModalOpen(true)}
              markInSec={markInSec}
              markOutSec={markOutSec}
              loopRangeEnabled={loopRangeEnabled}
              onSetMarkIn={() => {
                const pt = Number(playheadSec.toFixed(2));
                setMarkInSec(pt);
              }}
              onSetMarkOut={() => {
                const pt = Number(playheadSec.toFixed(2));
                setMarkOutSec(pt);
              }}
              onClearMarkInOut={() => {
                setMarkInSec(null);
                setMarkOutSec(null);
                setLoopRangeEnabled(false);
              }}
              onToggleLoopRange={() => {
                setLoopRangeEnabled((l) => !l);
              }}
              onRippleTrimRange={handleRippleTrimRange}
              onRemoveDeadAirSilence={handleRemoveDeadAirSilence}
              onSyncClipsToBeats={handleSyncVideoClipsToBeats}
              language={language}
              themeMode={themeMode}
            />
          </div>
        </main>
        {renderAiDirectorPanel()}
        </div>
      )}

      {/* TDOCUT EXPORT VIDEO MODAL */}
      <Suspense fallback={null}>
        <ExportVideoModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        isMobile={isMobile}
        projectName={projectName}
        aspectRatio={aspectRatio}
        clips={effectiveTimelineClips}
        markers={markers}
        trackHidden={trackHidden}
        trackMuted={effectiveTrackMuted}
        globalAdjustments={globalAdjustments}
        blurredPadding916={blurredPadding916}
        initialResolution={mobileExportRes}
        onResolutionChange={(res) => {
          setMobileExportRes(res === '2K' ? '2K' : res === '4K' ? '4K' : res === '720p' ? '720p' : '1080p');
        }}
        projectColorSpace={projectColorSpace}
        onChangeProjectColorSpace={setProjectColorSpace}
        antiDetect={antiDetect}
        onUpdateAntiDetect={(patch) => {
          pushUndoSnapshot(undefined, 'antidetect:modal');
          setAntiDetect((prev) => ({ ...prev, ...patch }));
        }}
        canvasRef={previewCanvasRef}
        coverDataUrl={coverDataUrl}
        onCaptureCover={handleCaptureCover}
        onScrubPlayheadForExport={setPlayheadSec}
        onLockExportDimensions={setExportDimensionsOverride}
        onDownloadCapCutDraft={handleDownloadCapCutDraft}
        onShuffleBeforeVariantExport={() =>
          commitClips((prev) =>
            shuffleVideoClipsInRange(
              prev,
              rangeStartIndex,
              rangeEndIndex,
              Date.now(),
              targetDurationSec > 0 ? targetDurationSec : undefined
            )
          )
        }
        language={language}
        isAuthenticated={Boolean(currentAuthUser)}
        onRequireAuth={() => openAuthView('login')}
      />

      {/* MATRIX BATCH GENERATOR MODAL */}
      <MatrixBatchGeneratorModal
        isOpen={isMatrixModalOpen}
        onClose={() => setIsMatrixModalOpen(false)}
        maxClipCount={videoClipsCount}
        onGenerateBatchVariants={handleGenerateMatrixBatch}
      />

      {/* AI SCENE CUT MODAL */}
      <AiSceneCutModal
        isOpen={isSceneCutModalOpen}
        onClose={() => setIsSceneCutModalOpen(false)}
        onRunSceneSplit={handleRunAiSceneSplit}
      />
      </Suspense>

      {/* SHORTCUTS MODAL (4 Tabs) */}
      <ShortcutsWindowModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
        language={language}
        themeMode={themeMode}
      />

      {/* SYSTEM SETTINGS MODAL */}
      <SystemSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => {
          setIsSettingsModalOpen(false);
          setSettingsInitialTab('project');
        }}
        onCacheCleared={() => {
          void refreshStorageStats();
        }}
        isAuthenticated={Boolean(currentAuthUser)}
        isAdmin={isEffectiveAdmin}
        isDesktopApp={isDesktopApp}
        appVersion={desktopAppVersion}
        initialTab={settingsInitialTab}
        desktopUpdateInfo={desktopUpdateInfo}
        desktopUpdateJobState={desktopUpdateJobState}
        isCheckingDesktopUpdate={isCheckingDesktopUpdate}
        onCheckDesktopUpdates={() => void handleCheckDesktopUpdates(true)}
        onDownloadDesktopUpdate={() => void handleDownloadDesktopUpdate()}
        onInstallDesktopUpdate={() => void handleInstallDesktopUpdate()}
        proxyEnabled={proxyEnabled}
        onToggleProxy={(val) => {
          setProxyEnabled(val);
          showToast(val ? 'Đã bật Chế độ Proxy 540P!' : 'Đã tắt Chế độ Proxy!');
        }}
        defaultImageDuration={defaultImageDuration}
        onChangeDefaultImageDuration={(sec) => {
          setDefaultImageDuration(sec);
        }}
        language={language}
        onChangeLanguage={(lang) => {
          setLanguage(lang);
          showToast(
            lang === 'en'
              ? 'Language switched to English!'
              : 'Đã chuyển ngôn ngữ giao diện sang Tiếng Việt!'
          );
        }}
        themeMode={themeMode}
        onToggleTheme={() => {
          const nextTheme: StudioThemeMode = themeMode === 'dark' ? 'light' : 'dark';
          setThemeMode(nextTheme);
        }}
        onOpenLegalPage={openLegalPage}
      />

      {/* Interactive Frame Crop Modal fallback */}
      <CapCutCropModal
        clip={cropModalClip}
        themeMode={themeMode}
        onClose={() => setCropModalClipId(null)}
        onConfirm={(cropData) => {
          if (!cropModalClipId) return;
          commitClips((prev) =>
            prev.map((c) =>
              c.id === cropModalClipId
                ? {
                    ...c,
                    cropLeft: cropData.cropLeft,
                    cropTop: cropData.cropTop,
                    cropRight: cropData.cropRight,
                    cropBottom: cropData.cropBottom,
                    cropRotateDeg: cropData.cropRotateDeg,
                    cropAspectPreset: cropData.cropAspectPreset,
                  }
                : c
            )
          );
          setCropModalClipId(null);
          showToast(
            `Đã cắt xén video (${cropData.cropAspectPreset === 'free' ? 'Tự do' : cropData.cropAspectPreset}) — Trái ${cropData.cropLeft}%, Phải ${cropData.cropRight}%!`
          );
        }}
      />

      {/* BETTER AUTH & ACCOUNT MANAGEMENT MODAL / PAGES */}
      <AuthScreenModal
        key={`auth-modal-${authFormEpoch}`}
        isOpen={Boolean(authModalView)}
        view={authModalView || 'login'}
        resetToken={authResetToken}
        initialOtpEmail={authOtpEmail}
        initialOtpCode={authOtpCode}
        initialOtpType={authOtpType}
        urlError={authUrlError}
        focusPassword={authFocusPassword}
        user={currentAuthUser}
        themeMode={themeMode}
        language={language}
        onChangeView={(nextView, focusPw) => openAuthView(nextView, Boolean(focusPw))}
        onOpenLegalPage={openLegalPage}
        onClose={closeAuthView}
        onAuthSuccess={async (notice) => {
          await refetchAuthSession();
          if (notice) showToast(notice);
        }}
      />
      <Analytics />
      <SpeedInsights />
    </div>
  );
}
