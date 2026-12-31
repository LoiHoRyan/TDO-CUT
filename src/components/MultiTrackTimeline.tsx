import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Scissors,
  Trash2,
  Shuffle,
  ZoomIn,
  ZoomOut,
  Magnet,
  Undo2,
  Redo2,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Volume2,
  VolumeX,
  Plus,
  MousePointer,
  Edit3,
  Mic,
  Link2,
  Unlink2,
  Flag,
  Music2,
  Layers,
  Activity,
  ChevronUp,
  ChevronDown,
  Film,
  Crop,
  UserCheck,
} from 'lucide-react';
import {
  TimelineClip,
  TimelineMarker,
  TimelineTrackDef,
  TimelineDragPayload,
  DEFAULT_TIMELINE_TRACKS,
  KeyframeEasingType,
  getClipsInMarqueeBox,
  computeCapCutDragInsertionPreview,
  TimelineInsertionSlot,
  findClosestTimelineSnapPoint,
  TimelineSnapTarget,
  shouldReleaseTimelinePointerCapture,
  MIN_TIMELINE_ZOOM_PPS,
  MAX_TIMELINE_ZOOM_PPS,
  clampTimelineZoom,
  stepTimelineZoom,
  stepTimelineZoomByWheelDelta,
  computeTimelineZoomScrollLeft,
  timelineZoomToSliderPercent,
  sliderPercentToTimelineZoom,
  computeFitTimelineZoomPps,
  MIN_TRACK_HEIGHT_SCALE,
  MAX_TRACK_HEIGHT_SCALE,
  DEFAULT_TRACK_HEIGHT_SCALE,
  clampTrackHeightScale,
  stepTrackHeightScale,
  computeTimelineTrackRowHeight,
  parseTimelineDragPayloadFromTransfer,
  getActiveTimelineDragPayload,
  setActiveTimelineDragPayload,
  resolveExternalDropCategory,
  resolveExternalTimelineDropTargetTrack,
  type ExternalDragCategory,
  resolveVisibleTimelineTracks,
  computeSynchronizedClipLayout,
  computeExtendedTimelineDuration,
  computeAdaptiveTimelineRuler,
  computeClipWaveformBars,
  computeClipConsumedSourceSpanSec,
  getClipSlipWindowBounds,
  slipClipSourceWindow,
  isImageMediaClip,
  getFlagGraphicDataUrl,
  extractFlagIsoCode,
  formatTimecode,
  exportMarkersToYouTubeChapters,
  TimelineTrackKindMap,
  STACKED_TEXT_TRACK_CANDIDATES,
  STACKED_VIDEO_TRACK_CANDIDATES,
  STACKED_AUDIO_TRACK_CANDIDATES,
  isAudioTimelineClip,
  isAudioTimelineTrackIndex,
  isTextLikeTimelineClip,
  isTextTimelineTrackIndex,
  isVideoTimelineTrackIndex,
  isTimelineDragTrackCompatible,
  resolveNextStackedTextTrackIndex,
  resolveNextStackedVideoTrackIndex,
  resolveNextStackedAudioTrackIndex,
} from '../utils/timelineEngine';
import { webAudioEngine } from '../utils/webAudioSynthesizer';

interface MultiTrackTimelineProps {
  clips: TimelineClip[];
  tracks?: TimelineTrackDef[];
  playheadSec: number;
  pixelsPerSecond: number;
  selectedClipId: string | null;
  selectedClipIds?: string[];
  rangeStartIndex: number;
  rangeEndIndex: number;
  targetDurationSec: number;
  snapEnabled: boolean;
  autoSnapEdge?: boolean;
  audioLinked: boolean;
  canUndo: boolean;
  canRedo: boolean;
  isPlaying?: boolean;
  toolMode?: 'select' | 'razor';
  markers?: TimelineMarker[];
  hasCopiedAttributes?: boolean;
  hasClipboardAttributes?: boolean;
  trackLocks: Record<number, boolean>;
  trackHidden: Record<number, boolean>;
  trackMuted: Record<number, boolean>;
  coverDataUrl?: string | null;
  onPlayheadChange: (sec: number) => void;
  onZoomChange: (pps: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onSelectMultipleClips?: (clipIds: string[]) => void;
  onToolModeChange?: (mode: 'select' | 'razor') => void;
  onSplitAtPlayhead: () => void;
  onSplitAtExactTime?: (clipId: string, timeSec: number) => void;
  onDeleteSelected: (overrideClipId?: string) => void;
  onShuffleRange: () => void;
  onBatchTrim: (targetSec: number | [number, number]) => void;
  onRangeStartChange: (val: number) => void;
  onRangeEndChange: (val: number) => void;
  onTargetDurationChange: (val: number) => void;
  onMoveClipStart: (clipId: string, newStartSec: number, newTrackIndex?: number) => void;
  onDragSessionStart?: () => void;
  onPreviewClipsDuringDrag?: (nextClips: TimelineClip[]) => void;
  onDragSessionEnd?: () => void;
  onDragSessionCancel?: () => void;
  onResizeClipEdge?: (clipId: string, edge: 'left' | 'right', deltaSec: number) => void;
  onDropResourceOnTimeline?: (
    payload: TimelineDragPayload,
    targetTrackIndex: number,
    dropTimeSec: number,
    targetClipId?: string
  ) => void;
  onDropFilesOnTimeline?: (
    files: FileList | File[],
    targetTrackIndex: number,
    dropTimeSec: number
  ) => void;
  onOpenTransitions?: (targetClipId: string) => void;
  activeSelectedTransition?: { id: TimelineDragPayload['transitionType']; label: string; dur?: number } | null;
  onAddTrackLayer?: (type?: 'overlay' | 'text' | 'audio') => void;
  onAddOverlayClip?: () => void;
  onMoveTrackOrder?: (trackId: number, direction: 'up' | 'down') => void;
  onUndo: () => void;
  onRedo: () => void;
  onTrimStartToPlayhead: () => void;
  onTrimEndToPlayhead: () => void;
  onFreezeFrame: () => void;
  onReverseSelected: () => void;
  onQuickFlipSelected: (clipId?: string) => void;
  onQuickRotateSelected: (clipId?: string) => void;
  onToggleSnap: () => void;
  onToggleAutoSnapEdge?: () => void;
  onToggleAudioLink: () => void;
  onToggleTrackLock: (trackIndex: number) => void;
  onToggleTrackHidden: (trackIndex: number) => void;
  onToggleTrackMuted: (trackIndex: number) => void;
  onCaptureCover: () => void;
  onAddQuickClip: () => void;
  onStartVoiceover?: () => void;
  isRecordingVoiceover?: boolean;
  onAddMarker?: (timeSec?: number) => void;
  onCycleMarkerColor?: (markerId: string) => void;
  onDeleteMarker?: (markerId: string) => void;
  onAutoBeats?: (mode?: 'beat1' | 'beat2' | 'clear') => void;
  onSnapClipsToBeats?: (subdivisions?: number) => void;
  onExtractAudio?: (clipId: string) => void;
  onCopyAttributes?: (clipId: string) => void;
  onPasteAttributes?: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  onCreateCompoundClip?: (clipId?: string) => void;
  onVocalIsolation?: (clipId: string, mode: 'keep_vocal' | 'remove_vocal') => void;
  onSetKeyframeEasing?: (clipId: string, easing: KeyframeEasingType, kfId?: string) => void;
  onDeleteKeyframe?: (clipId: string, kfId: string) => void;
  onOpenAiSceneSplit?: () => void;
  onOpenSceneSplitModal?: () => void;
  onDeleteTrackLayer?: (trackIndex: number) => void;
  onCloseGapAtTime?: (trackIndex: number, timeSec: number) => void;
  onCloseAllGapsOnTrack?: (trackIndex: number) => void;
  onCompactAllTracks?: () => void;
  onCopySelectedClips?: (clipId?: string) => void;
  onCutSelectedClips?: (clipId?: string) => void;
  onPasteClipboardClips?: (targetTimeSec?: number, targetTrackIndex?: number) => void;
  hasClipboardClips?: boolean;
  onToggleDisableClip?: (clipId?: string) => void;
  onToggleClipLock?: (clipId: string) => void;
  onUpdateClipQuickFields?: (clipId: string, patch: Partial<TimelineClip>, commitKey?: string) => void;
  onGroupSelectedClips?: () => void;
  onUngroupSelectedClips?: () => void;
  onAiExtendClip?: (clipId: string) => void;
  onSyncVideoAudio?: (clipId: string) => void;
  onExportSelectedClip?: (clipId: string) => void;
  onReplaceClipMedia?: (clipId: string) => void;
  onQuickAiAction?: (
    action:
      | 'crop'
      | 'canvas'
      | 'filler_words'
      | 'noise_reduction'
      | 'auto_cutout'
      | 'retouch'
      | 'enhance'
      | 'voice_clean'
      | 'hd_upscale'
      | 'prerender'
      | 'transcript'
      | 'ai_edit'
      | 'multicam'
      | 'save_preset'
      | 'open_location'
      | 'edit_effects'
      | 'speed_ramp',
    clipId?: string
  ) => void;
  markInSec?: number | null;
  markOutSec?: number | null;
  loopRangeEnabled?: boolean;
  onSetMarkIn?: () => void;
  onSetMarkOut?: () => void;
  onClearMarkInOut?: () => void;
  onClearInOutRange?: () => void;
  onToggleLoopRange?: () => void;
  onRippleTrimRange?: (mode: 'keep_inside' | 'ripple_delete_inside') => void;
  onRemoveDeadAirSilence?: () => void;
  onSyncClipsToBeats?: () => void;
  soloTrackIdx?: number | null;
  onSoloTrackChange?: (idx: number | null) => void;
  onNudgeSelectedClips?: (deltaFrames: number) => void;
  language?: 'vi' | 'en';
  themeMode?: 'light' | 'dark';
}

const TRACK_HEADER_WIDTH = 204;
const RULER_HEIGHT_PX = 24;

interface MemoizedClipWaveformBarsProps {
  clip: TimelineClip;
  totalBars: number;
  isMuted: boolean;
  startIndex: number;
  endIndex: number;
  minHeightPct: number;
  activeBarClassName: string;
  mutedBarClassName: string;
}

const MemoizedClipWaveformBars = React.memo<MemoizedClipWaveformBarsProps>(
  ({
    clip,
    totalBars,
    isMuted,
    startIndex,
    endIndex,
    minHeightPct,
    activeBarClassName,
    mutedBarClassName,
  }) => {
    const bars = useMemo(
      () => computeClipWaveformBars(clip, totalBars, isMuted, startIndex, endIndex),
      [
        clip.id,
        clip.waveformPeaks,
        clip.volume,
        clip.muted,
        clip.fadeIn,
        clip.fadeOut,
        clip.speed,
        clip.reversed,
        clip.sourceIn,
        clip.sourceDuration,
        clip.duration,
        clip.speedCurve,
        clip.beatMarkers,
        clip.colorHex,
        totalBars,
        isMuted,
        startIndex,
        endIndex,
      ]
    );
    const barClass =
      clip.muted || isMuted || (clip.volume ?? 100) === 0
        ? mutedBarClassName
        : activeBarClassName;
    return (
      <>
        {bars.map((amp, bIdx) => (
          <span
            key={startIndex + bIdx}
            data-waveform-bar="true"
            style={{ height: `${Math.max(minHeightPct, Math.round(amp * 100))}%` }}
            className={`w-[1.5px] shrink-0 rounded-t-[0.5px] ${barClass}`}
          />
        ))}
      </>
    );
  },
  (prev, next) =>
    prev.totalBars === next.totalBars &&
    prev.isMuted === next.isMuted &&
    prev.startIndex === next.startIndex &&
    prev.endIndex === next.endIndex &&
    prev.minHeightPct === next.minHeightPct &&
    prev.activeBarClassName === next.activeBarClassName &&
    prev.mutedBarClassName === next.mutedBarClassName &&
    prev.clip.id === next.clip.id &&
    prev.clip.waveformPeaks === next.clip.waveformPeaks &&
    prev.clip.volume === next.clip.volume &&
    prev.clip.muted === next.clip.muted &&
    prev.clip.fadeIn === next.clip.fadeIn &&
    prev.clip.fadeOut === next.clip.fadeOut &&
    prev.clip.speed === next.clip.speed &&
    prev.clip.reversed === next.clip.reversed &&
    prev.clip.sourceIn === next.clip.sourceIn &&
    prev.clip.sourceDuration === next.clip.sourceDuration &&
    prev.clip.duration === next.clip.duration &&
    prev.clip.speedCurve === next.clip.speedCurve &&
    prev.clip.beatMarkers === next.clip.beatMarkers
);

export const MultiTrackTimeline: React.FC<MultiTrackTimelineProps> = ({
  clips: incomingClips,
  tracks = DEFAULT_TIMELINE_TRACKS,
  playheadSec,
  pixelsPerSecond,
  selectedClipId,
  selectedClipIds = [],
  rangeStartIndex,
  rangeEndIndex,
  targetDurationSec,
  snapEnabled,
  autoSnapEdge = true,
  audioLinked,
  canUndo,
  canRedo,
  isPlaying = false,
  toolMode = 'select',
  markers = [],
  hasCopiedAttributes = false,
  hasClipboardAttributes = false,
  trackLocks,
  trackHidden,
  trackMuted,
  coverDataUrl,
  onPlayheadChange,
  onZoomChange,
  onSelectClip,
  onSelectMultipleClips,
  onToolModeChange,
  onSplitAtPlayhead,
  onSplitAtExactTime,
  onDeleteSelected,
  onShuffleRange,
  onBatchTrim,
  onRangeStartChange,
  onRangeEndChange,
  onTargetDurationChange,
  onMoveClipStart,
  onDragSessionStart,
  onPreviewClipsDuringDrag,
  onDragSessionEnd,
  onDragSessionCancel,
  onResizeClipEdge,
  onDropResourceOnTimeline,
  onDropFilesOnTimeline,
  onOpenTransitions,
  activeSelectedTransition,
  onAddTrackLayer,
  onAddOverlayClip,
  onMoveTrackOrder,
  onUndo,
  onRedo,
  onTrimStartToPlayhead,
  onTrimEndToPlayhead,
  onFreezeFrame,
  onReverseSelected,
  onQuickFlipSelected,
  onQuickRotateSelected,
  onToggleSnap,
  onToggleAutoSnapEdge,
  onToggleAudioLink,
  onToggleTrackLock,
  onToggleTrackHidden,
  onToggleTrackMuted,
  onCaptureCover,
  onAddQuickClip,
  onStartVoiceover,
  isRecordingVoiceover = false,
  onAddMarker,
  onCycleMarkerColor,
  onDeleteMarker,
  onAutoBeats,
  onSnapClipsToBeats,
  onExtractAudio,
  onCopyAttributes,
  onPasteAttributes,
  onDuplicateClip,
  onCreateCompoundClip,
  onVocalIsolation,
  onSetKeyframeEasing,
  onDeleteKeyframe,
  onOpenAiSceneSplit,
  onOpenSceneSplitModal,
  onDeleteTrackLayer,
  onCloseGapAtTime,
  onCloseAllGapsOnTrack,
  onCompactAllTracks,
  onCopySelectedClips,
  onCutSelectedClips,
  onPasteClipboardClips,
  hasClipboardClips = false,
  onToggleDisableClip,
  onToggleClipLock,
  onUpdateClipQuickFields,
  onGroupSelectedClips,
  onUngroupSelectedClips,
  onAiExtendClip,
  onSyncVideoAudio,
  onExportSelectedClip,
  onReplaceClipMedia,
  onQuickAiAction,
  markInSec = null,
  markOutSec = null,
  loopRangeEnabled = false,
  onSetMarkIn,
  onSetMarkOut,
  onClearMarkInOut: rawClearMarkInOut,
  onClearInOutRange,
  onToggleLoopRange,
  onRippleTrimRange,
  onRemoveDeadAirSilence,
  onSyncClipsToBeats,
  soloTrackIdx: controlledSoloTrackIdx,
  onSoloTrackChange,
  onNudgeSelectedClips,
  language = 'vi',
  themeMode = 'dark',
}) => {
  const [audioMeter, setAudioMeter] = useState<{ leftPct: number; rightPct: number }>({
    leftPct: 14,
    rightPct: 12,
  });

  useEffect(() => {
    if (!isPlaying) {
      setAudioMeter({ leftPct: 14, rightPct: 12 });
      return;
    }
    let rafId = 0;
    const tick = () => {
      const levels = webAudioEngine.getRealtimeMeterLevels();
      setAudioMeter({
        leftPct: Math.max(16, levels.leftPct),
        rightPct: Math.max(14, levels.rightPct),
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const onClearMarkInOut = rawClearMarkInOut || onClearInOutRange;
  const isLight = themeMode === 'light';
  const tbBtnClass = isLight
    ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
    : 'text-[#D1D5DB] hover:text-white hover:bg-[#252830]';
  const tbSubBtnClass = isLight
    ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
    : 'text-[#9CA3AF] hover:text-white hover:bg-[#252830]';
  const tbDividerClass = isLight ? 'bg-[#CBD5E1]' : 'bg-[#2E313A]';
  const timelineSectionRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const playheadLineElRef = useRef<HTMLDivElement | null>(null);
  const playheadCapElRef = useRef<HTMLDivElement | null>(null);
  const playheadSnapGuideElRef = useRef<HTMLDivElement | null>(null);
  const lastReactScrubSyncMsRef = useRef<number>(0);
  const playheadDragGrabOffsetPxRef = useRef<number>(0);
  const playheadDragContainerRectRef = useRef<DOMRect | null>(null);
  const playheadDragSnapTargetsRef = useRef<TimelineSnapTarget[]>([]);
  const playheadDragSkipZeroSnapRef = useRef<boolean>(false);
  const lastScrubBoundarySigRef = useRef<string>('');
  const trackRowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const lastClipClickRef = useRef<{ clipId: string; ts: number }>({
    clipId: '',
    ts: 0,
  });
  const dragSessionRef = useRef<{
    anchorClipId: string;
    startClientX: number;
    startClientY: number;
    grabOffsetSec: number;
    grabOffsetPxX: number;
    grabOffsetPxY: number;
    anchorInitialStart: number;
    anchorInitialTrack: number;
    initialClips: TimelineClip[];
    activeSelectedIds: string[];
    isDoubleClickPickup?: boolean;
    hasMovedThreshold?: boolean;
    pickupStartedAtMs?: number;
  } | null>(null);

  const draggingPlayheadRef = useRef(false);
  const liveDragPlayheadSecRef = useRef<number | null>(null);
  const [localSoloTrackIdx, setLocalSoloTrackIdx] = useState<number | null>(null);
  const soloTrackIdx =
    controlledSoloTrackIdx !== undefined ? controlledSoloTrackIdx : localSoloTrackIdx;
  const setSoloTrackIdx = (next: number | null) => {
    setLocalSoloTrackIdx(next);
    onSoloTrackChange?.(next);
  };
  const [razorHoverSec, setRazorHoverSec] = useState<number | null>(null);
  const [showMarkersPopover, setShowMarkersPopover] = useState(false);
  const [showBeatGridPopover, setShowBeatGridPopover] = useState(false);
  const [showBeatGridLines, setShowBeatGridLines] = useState(true);
  const [chaptersCopied, setChaptersCopied] = useState(false);

  const timelineBeatGrid = useMemo(() => {
    const beatSet = new Set<number>();
    let detectedBpm = 0;
    for (const c of incomingClips) {
      if (c.disabled) continue;
      if (c.detectedBpm && c.detectedBpm > 0 && detectedBpm === 0) {
        detectedBpm = c.detectedBpm;
      }
      if (Array.isArray(c.beatMarkers)) {
        for (const rel of c.beatMarkers) {
          if (Number.isFinite(rel) && rel >= 0 && rel <= c.duration + 1e-4) {
            beatSet.add(Number((c.startTime + rel).toFixed(3)));
          }
        }
      }
    }
    return {
      timestamps: Array.from(beatSet).sort((a, b) => a - b),
      detectedBpm,
    };
  }, [incomingClips]);
  const [timelineScrollLeft, setTimelineScrollLeft] = useState(0);
  const [timelineViewportWidth, setTimelineViewportWidth] = useState(1440);
  const [trackHeightScale, setTrackHeightScale] = useState<number>(DEFAULT_TRACK_HEIGHT_SCALE);
  const [collapsedTracks, setCollapsedTracks] = useState<Record<number, boolean>>({});
  const [customTrackHeights, setCustomTrackHeights] = useState<Record<number, number>>({});
  const [resizingTrackHeight, setResizingTrackHeight] = useState<{
    trackIndex: number;
    startY: number;
    startHeight: number;
  } | null>(null);
  const latestPpsRef = useRef<number>(clampTimelineZoom(pixelsPerSecond));
  latestPpsRef.current = clampTimelineZoom(pixelsPerSecond);
  const zoomScrollRafRef = useRef<number | null>(null);
  const pendingZoomScrollLeftRef = useRef<number | null>(null);

  const toggleTrackCollapsed = (trackIdx: number) => {
    setCollapsedTracks((prev) => ({ ...prev, [trackIdx]: !prev[trackIdx] }));
  };

  const adjustGlobalTrackHeightScale = (direction: 'in' | 'out') => {
    setCustomTrackHeights({});
    setCollapsedTracks({});
    setTrackHeightScale((prev) => stepTrackHeightScale(prev, direction));
  };

  const resetAllTrackHeights = () => {
    setCustomTrackHeights({});
    setCollapsedTracks({});
    setTrackHeightScale(DEFAULT_TRACK_HEIGHT_SCALE);
  };

  useEffect(() => {
    if (!resizingTrackHeight) return;
    const onMove = (ev: MouseEvent) => {
      const nextH = Math.round(
        Math.max(24, Math.min(160, resizingTrackHeight.startHeight + (ev.clientY - resizingTrackHeight.startY)))
      );
      setCustomTrackHeights((prev) => ({ ...prev, [resizingTrackHeight.trackIndex]: nextH }));
      if (nextH > 26) {
        setCollapsedTracks((prev) =>
          prev[resizingTrackHeight.trackIndex]
            ? { ...prev, [resizingTrackHeight.trackIndex]: false }
            : prev
        );
      }
    };
    const onUp = () => setResizingTrackHeight(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onUp);
    };
  }, [resizingTrackHeight]);

  const handleZoomToFit = () => {
    const container = scrollContainerRef.current;
    const availW = container ? Math.max(120, container.clientWidth - TRACK_HEADER_WIDTH) : 800;
    const fitPps = computeFitTimelineZoomPps(incomingClips, availW);
    latestPpsRef.current = fitPps;
    onZoomChange(fitPps);
    if (container) {
      container.scrollLeft = 0;
    }
    setTimelineScrollLeft(0);
  };

  const shortcutHandlersRef = useRef({
    handleZoomToFit,
    clips: incomingClips,
    onPlayheadChange,
    onNudgeSelectedClips,
    onDuplicateClip,
    selectedClipId,
    selectedClipIds,
  });
  shortcutHandlersRef.current = {
    handleZoomToFit,
    clips: incomingClips,
    onPlayheadChange,
    onNudgeSelectedClips,
    onDuplicateClip,
    selectedClipId,
    selectedClipIds,
  };

  // Timeline keyboard shortcuts: Shift+Z (Fit), Ctrl+D (Duplicate), Home/End, Alt+Left/Right (Frame Nudge)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('[role="textbox"]')))
      ) {
        return;
      }
      if (document.querySelector('[aria-modal="true"], [role="dialog"], [data-mobile-drawer-open="true"]')) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') {
        const { selectedClipId: activeId, selectedClipIds: activeIds, onDuplicateClip: dupFn } =
          shortcutHandlersRef.current;
        const targetClipId = activeId || activeIds[0];
        if (targetClipId && dupFn) {
          e.preventDefault();
          dupFn(targetClipId);
        }
        return;
      }
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        shortcutHandlersRef.current.onNudgeSelectedClips?.(e.key === 'ArrowLeft' ? -step : step);
        return;
      }
      if (e.shiftKey && e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        shortcutHandlersRef.current.handleZoomToFit();
      } else if (e.key === 'Home' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        shortcutHandlersRef.current.onPlayheadChange(0);
      } else if (e.key === 'End' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        const totalDur = shortcutHandlersRef.current.clips.reduce(
          (acc, c) => Math.max(acc, c.startTime + c.duration),
          0
        );
        shortcutHandlersRef.current.onPlayheadChange(totalDur);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const syncWidth = () => {
      if (el.clientWidth > 0) {
        setTimelineViewportWidth(el.clientWidth);
      }
    };
    syncWidth();
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [isFloatingDragActive, setIsFloatingDragActive] = useState(false);
  const [dragCursorPos, setDragCursorPos] = useState<{
    clientX: number;
    clientY: number;
  } | null>(null);
  const dragCursorPosRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const floatingGhostElRef = useRef<HTMLDivElement | null>(null);
  const [insertionSlot, setInsertionSlot] = useState<TimelineInsertionSlot | null>(null);
  const [dragPreviewClips, setDragPreviewClips] = useState<TimelineClip[] | null>(null);
  const pendingTimelineDragClipsRef = useRef<TimelineClip[] | null>(null);
  const pendingClipDragCoordsRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const lastDragPreviewKeyRef = useRef<string>('');
  const pendingDragSessionEndRef = useRef(false);
  const onDragSessionEndRef = useRef(onDragSessionEnd);
  onDragSessionEndRef.current = onDragSessionEnd;
  const onPreviewClipsDuringDragRef = useRef(onPreviewClipsDuringDrag);
  onPreviewClipsDuringDragRef.current = onPreviewClipsDuringDrag;
  const onDragSessionCancelRef = useRef(onDragSessionCancel);
  onDragSessionCancelRef.current = onDragSessionCancel;
  const timelineDragRafRef = useRef<number | null>(null);
  const resizeDragRafRef = useRef<number | null>(null);
  const pendingResizeClientXRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const windowTrackingCleanupRef = useRef<(() => void) | null>(null);
  const slipDragRef = useRef<{
    clipId: string;
    clipName: string;
    startClientX: number;
    origClip: TimelineClip;
    initialClips: TimelineClip[];
    consumedSpan: number;
    sourceDuration: number;
    hasMoved: boolean;
  } | null>(null);
  const [slipDragState, setSlipDragState] = useState<{
    clipId: string;
    clipName: string;
    clientX: number;
    clientY: number;
    sourceIn: number;
    sourceOut: number;
    sourceDuration: number;
  } | null>(null);
  const clips = dragPreviewClips ?? incomingClips;
  const [dragHoverTrackId, setDragHoverTrackId] = useState<number | null>(null);
  // Stacked text / video / audio layers created on the fly while dragging (kept visible until drop)
  const [dragStackedTextTrackIds, setDragStackedTextTrackIds] = useState<number[]>([]);
  const [dragStackedVideoTrackIds, setDragStackedVideoTrackIds] = useState<number[]>([]);
  const [dragStackedAudioTrackIds, setDragStackedAudioTrackIds] = useState<number[]>([]);
  const [dragOverSeamKey, setDragOverSeamKey] = useState<string | null>(null);
  const [snapGuideTimeSec, setSnapGuideTimeSec] = useState<number | null>(null);
  const snapActiveRef = useRef<boolean>(Boolean(autoSnapEdge || snapEnabled));
  snapActiveRef.current = Boolean(autoSnapEdge || snapEnabled);
  const rulerTouchCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      rulerTouchCleanupRef.current?.();
      rulerTouchCleanupRef.current = null;
    };
  }, []);
  const [externalDropIndicator, setExternalDropIndicator] = useState<{
    trackId: number;
    timeSec: number;
    category?: ExternalDragCategory;
    isNewLayer?: boolean;
  } | null>(null);
  const [externalDragStagedCategory, setExternalDragStagedCategory] = useState<ExternalDragCategory | null>(null);

  // Marquee Selection Box state (Single click-drag OR double-click hold-drag on timeline)
  const [marqueeBox, setMarqueeBox] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    isDoubleTapMode: boolean;
  } | null>(null);
  const marqueeBoxRef = useRef<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    isDoubleTapMode: boolean;
  } | null>(null);

  const [resizingState, setResizingState] = useState<{
    clipId: string;
    edge: 'left' | 'right';
    initialX: number;
    origStartTime: number;
    origDuration: number;
  } | null>(null);
  const resizingStateRef = useRef<{
    clipId: string;
    edge: 'left' | 'right';
    initialX: number;
    origStartTime: number;
    origDuration: number;
  } | null>(null);
  const resizeLastEndRef = useRef<number | null>(null);
  const resizeLastStartRef = useRef<number | null>(null);
  const resizeInitialClipsRef = useRef<TimelineClip[] | null>(null);

  const [showEditPilotPopover, setShowEditPilotPopover] = useState(false);
  const [minTrimSec, setMinTrimSec] = useState(2.0);
  const [maxTrimSec, setMaxTrimSec] = useState(4.0);
  const [isSmartToolsOpen, setIsSmartToolsOpen] = useState(false);
  const [isToolDropdownOpen, setIsToolDropdownOpen] = useState(false);

  // Right-click Context Menu on Clip (Image 3)
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    clip: TimelineClip;
  } | null>(null);

  // Right-click Context Menu on Empty Timeline / Track Gap (Image 2)
  const [emptyContextMenu, setEmptyContextMenu] = useState<{
    x: number;
    y: number;
    trackIndex: number;
    timeSec: number;
  } | null>(null);

  const [activeKeyframeMenu, setActiveKeyframeMenu] = useState<{
    clipId: string;
    kfId: string;
    easing: KeyframeEasingType;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const hasOpenMenu =
      isToolDropdownOpen ||
      isSmartToolsOpen ||
      showMarkersPopover ||
      showBeatGridPopover ||
      showEditPilotPopover ||
      Boolean(contextMenu) ||
      Boolean(emptyContextMenu) ||
      Boolean(activeKeyframeMenu) ||
      toolMode === 'razor';
    if (!hasOpenMenu) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsToolDropdownOpen(false);
        setIsSmartToolsOpen(false);
        setShowMarkersPopover(false);
        setShowBeatGridPopover(false);
        setShowEditPilotPopover(false);
        setContextMenu(null);
        setEmptyContextMenu(null);
        setActiveKeyframeMenu(null);
        if (toolMode === 'razor') {
          setRazorHoverSec(null);
          onToolModeChange?.('select');
        }
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => window.removeEventListener('keydown', handleEsc, true);
  }, [
    isToolDropdownOpen,
    isSmartToolsOpen,
    showMarkersPopover,
    showBeatGridPopover,
    showEditPilotPopover,
    contextMenu,
    emptyContextMenu,
    activeKeyframeMenu,
    toolMode,
    onToolModeChange,
  ]);

  const handleJumpMarker = (direction: 'prev' | 'next') => {
    if (!markers || markers.length === 0) return;
    const sorted = [...markers].sort((a, b) => a.timeSec - b.timeSec);
    if (direction === 'prev') {
      const prev = [...sorted].reverse().find((m) => m.timeSec < playheadSec - 0.05);
      onPlayheadChange((prev ?? sorted[sorted.length - 1]).timeSec);
    } else {
      const next = sorted.find((m) => m.timeSec > playheadSec + 0.05);
      onPlayheadChange((next ?? sorted[0]).timeSec);
    }
  };

  const renderKeyframeDiamonds = (clip: TimelineClip) => {
    if (!clip.keyframes || clip.keyframes.length === 0) return null;
    return clip.keyframes.map((kf) => {
      const offsetSec = kf.timeOffset ?? kf.offsetSec ?? 0;
      const isMenuOpen = activeKeyframeMenu?.clipId === clip.id && activeKeyframeMenu?.kfId === kf.id;
      return (
        <button
          key={kf.id}
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onSelectClip(clip.id);
            setContextMenu(null);
            setEmptyContextMenu(null);
            setActiveKeyframeMenu({
              clipId: clip.id,
              kfId: kf.id,
              easing: kf.easing || 'linear',
              x: Math.max(12, Math.min(window.innerWidth - 210, e.clientX - 80)),
              y: Math.max(12, Math.min(window.innerHeight - 230, e.clientY - 190)),
            });
          }}
          style={{ left: `${Math.max(4, Math.min(clip.duration * pixelsPerSecond - 4, offsetSec * pixelsPerSecond))}px` }}
          title={`Keyframe @ ${offsetSec.toFixed(2)}s (${kf.easing || 'linear'}) — Bấm để chỉnh Easing / Xóa`}
          className={`absolute bottom-0.5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 z-20 cursor-pointer transition-transform hover:scale-125 border ${
            isMenuOpen
              ? 'bg-amber-400 border-white ring-2 ring-[#00CAE0]'
              : 'bg-[#00CAE0] border-black'
          }`}
        />
      );
    });
  };

  const renderClipFadeRamps = (clip: TimelineClip, clipWidthPx: number) => {
    const fadeInPx = Math.min(clipWidthPx * 0.45, Math.max(0, clip.fadeIn || 0) * pixelsPerSecond);
    const fadeOutPx = Math.min(clipWidthPx * 0.45, Math.max(0, clip.fadeOut || 0) * pixelsPerSecond);
    if (fadeInPx < 3 && fadeOutPx < 3) return null;
    return (
      <>
        {fadeInPx >= 3 && (
          <div
            style={{
              width: `${fadeInPx}px`,
              background:
                'linear-gradient(to bottom right, rgba(0, 0, 0, 0.55) 49%, transparent 51%)',
            }}
            className="absolute left-0 top-0 bottom-0 pointer-events-none z-[15]"
          />
        )}
        {fadeOutPx >= 3 && (
          <div
            style={{
              width: `${fadeOutPx}px`,
              background:
                'linear-gradient(to bottom left, rgba(0, 0, 0, 0.55) 49%, transparent 51%)',
            }}
            className="absolute right-0 top-0 bottom-0 pointer-events-none z-[15]"
          />
        )}
      </>
    );
  };

  const effectiveSelectedIds =
    selectedClipIds.length > 0
      ? selectedClipIds
      : selectedClipId
      ? [selectedClipId]
      : [];

  const isClipSelected = (id: string) => effectiveSelectedIds.includes(id);

  const externalStagedTracks = useMemo(() => {
    if (!externalDragStagedCategory) {
      return { text: [] as number[], video: [] as number[], audio: [] as number[] };
    }
    const occupied = Array.from(
      new Set([
        ...tracks.map((t) => t.index),
        ...clips.map((c) => c.trackIndex),
      ])
    );
    if (externalDragStagedCategory === 'video' || externalDragStagedCategory === 'overlay_only') {
      const nextV = resolveNextStackedVideoTrackIndex(occupied);
      return { text: [], video: [nextV], audio: [] };
    }
    if (externalDragStagedCategory === 'text') {
      const nextT = occupied.includes(2) ? resolveNextStackedTextTrackIndex(occupied) : 2;
      return { text: [nextT], video: [], audio: [] };
    }
    if (externalDragStagedCategory === 'audio') {
      const nextA = occupied.includes(1) ? resolveNextStackedAudioTrackIndex(occupied) : 1;
      return { text: [], video: [], audio: [nextA] };
    }
    return { text: [], video: [], audio: [] };
  }, [externalDragStagedCategory, tracks, clips]);

  // Always keep Main Video Track (index === 0), custom tracks >= 4, and any track with clips
  // (including Track 2 primary subtitles & Track 6 bilingual subtitles, auto-synthesizing missing TrackDefs!)
  const visibleTracks = useMemo(
    () =>
      resolveVisibleTimelineTracks(tracks, clips, {
        isFloatingDragActive,
        dragHoverTrackId,
        externalDropTrackId: externalDropIndicator?.trackId ?? null,
        ensureTextTrackIds: Array.from(new Set([...dragStackedTextTrackIds, ...externalStagedTracks.text])),
        ensureVideoTrackIds: Array.from(new Set([...dragStackedVideoTrackIds, ...externalStagedTracks.video])),
        ensureAudioTrackIds: Array.from(new Set([...dragStackedAudioTrackIds, ...externalStagedTracks.audio])),
      }),
    [
      tracks,
      clips,
      isFloatingDragActive,
      dragHoverTrackId,
      externalDropIndicator?.trackId,
      dragStackedTextTrackIds,
      dragStackedVideoTrackIds,
      dragStackedAudioTrackIds,
      externalStagedTracks,
    ]
  );

  // track index -> track kind, so drag compatibility follows the real track definitions
  const trackKindMap = useMemo<TimelineTrackKindMap>(() => {
    const map: TimelineTrackKindMap = {};
    for (const tr of visibleTracks) {
      map[tr.index] = tr.kind || tr.type;
    }
    return map;
  }, [visibleTracks]);

  const timelineTotalSec = useMemo(
    () => computeExtendedTimelineDuration(clips, pixelsPerSecond, timelineViewportWidth),
    [clips, pixelsPerSecond, timelineViewportWidth]
  );
  const timelineWidthPx = TRACK_HEADER_WIDTH + timelineTotalSec * pixelsPerSecond;

  const clientXToSeconds = (clientX: number): number => {
    const container = scrollContainerRef.current;
    if (!container) return 0;
    const rect = container.getBoundingClientRect();
    const xInTrack = clientX - rect.left + container.scrollLeft - TRACK_HEADER_WIDTH;
    return Math.max(0, Number((xInTrack / pixelsPerSecond).toFixed(3)));
  };

  const scrubRafRef = useRef<number | null>(null);
  const pendingScrubRef = useRef<{ clientX: number; enableSnap: boolean } | null>(null);

  const resolveScrubClipSignature = (sec: number): string => {
    const activeT0 = incomingClips.find(
      (c) => !c.disabled && c.trackIndex === 0 && sec >= c.startTime && sec < c.startTime + c.duration
    );
    if (activeT0) return activeT0.id;
    const activeAlt = incomingClips.find(
      (c) =>
        !c.disabled &&
        c.trackIndex !== 1 &&
        Boolean(c.mediaUrl) &&
        !c.subtitleText &&
        !c.stickerEmoji &&
        sec >= c.startTime &&
        sec < c.startTime + c.duration
    );
    return activeAlt ? activeAlt.id : '';
  };

  const updatePlayheadSnapGuideDom = (snapSec: number | null) => {
    const el = playheadSnapGuideElRef.current;
    if (!el) return;
    if (snapSec === null) {
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = '1';
    el.style.transform = `translate3d(${Math.max(0, snapSec * pixelsPerSecond)}px, 0, 0)`;
  };

  // Decoupled playhead scrub mapping:
  // 1) Moves UI playhead DOM line + magnetic cyan snap guide directly via GPU translate3d (0 React re-renders)
  // 2) Coalesces 'tdocut:scrub-playhead' per display frame for frame-dropping VideoPreviewCanvas rendering
  // 3) Avoids App.tsx React renders while dragging within the same clip, syncing on boundary cross or mouseup
  const computeTargetPlayheadSec = (clientX: number, enableSnap: boolean) => {
    const container = scrollContainerRef.current;
    const adjustedClientX = clientX - playheadDragGrabOffsetPxRef.current;
    if (!container) {
      return clientXToSeconds(adjustedClientX);
    }
    const rect = playheadDragContainerRectRef.current ?? container.getBoundingClientRect();
    playheadDragContainerRectRef.current = rect;
    const minScreenX = rect.left + TRACK_HEADER_WIDTH;
    if (adjustedClientX < minScreenX && container.scrollLeft > 0) {
      container.scrollLeft = Math.max(
        0,
        container.scrollLeft - Math.min(36, Math.round(minScreenX - adjustedClientX))
      );
    } else if (adjustedClientX > rect.right - 8) {
      container.scrollLeft += Math.min(36, Math.round(adjustedClientX - (rect.right - 8)));
    }
    const clampedClientX = Math.max(minScreenX, adjustedClientX);
    const xInTrack = clampedClientX - rect.left + container.scrollLeft - TRACK_HEADER_WIDTH;
    let targetSec = Math.max(0, Number((xInTrack / pixelsPerSecond).toFixed(3)));
    if (playheadDragSkipZeroSnapRef.current && targetSec > 0.5) {
      playheadDragSkipZeroSnapRef.current = false;
    }
    if (enableSnap) {
      const snapThreshold = Math.min(0.45, Math.max(0.18, 15 / pixelsPerSecond));
      const baseTargets =
        playheadDragSnapTargetsRef.current.length > 0
          ? playheadDragSnapTargetsRef.current
          : buildTimelineSnapTargets(clips, new Set(), false);
      const snapTargets = playheadDragSkipZeroSnapRef.current
        ? baseTargets.filter((t) => t.timeSec > 0.01)
        : baseTargets;
      const snapRes = findClosestTimelineSnapPoint([targetSec], snapTargets, snapThreshold);
      if (snapRes.snapped && snapRes.snapTimeSec !== null) {
        targetSec = snapRes.snapTimeSec;
        updatePlayheadSnapGuideDom(snapRes.snapTimeSec);
      } else {
        updatePlayheadSnapGuideDom(null);
      }
    } else {
      updatePlayheadSnapGuideDom(null);
    }
    return targetSec;
  };

  const positionPlayheadDom = (targetSec: number) => {
    if (!playheadLineElRef.current) return;
    const xPx = Math.max(0, targetSec * pixelsPerSecond);
    playheadLineElRef.current.style.transform = `translate3d(${xPx}px, 0, 0)`;
    if (playheadCapElRef.current) {
      playheadCapElRef.current.style.marginLeft = xPx < 6 ? '0px' : '-6px';
    }
  };

  const applyScrubPlayheadNow = (clientX: number, enableSnap: boolean, flushReact: boolean = false) => {
    const targetSec = computeTargetPlayheadSec(clientX, enableSnap);
    liveDragPlayheadSecRef.current = targetSec;
    positionPlayheadDom(targetSec);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('tdocut:scrub-playhead', {
          detail: { timeSec: targetSec, isScrubbing: !flushReact },
        })
      );
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (flushReact) {
      lastReactScrubSyncMsRef.current = nowMs;
      lastScrubBoundarySigRef.current = resolveScrubClipSignature(targetSec);
      onPlayheadChange(targetSec);
    } else {
      const nextSig = resolveScrubClipSignature(targetSec);
      if (nextSig !== lastScrubBoundarySigRef.current && nowMs - lastReactScrubSyncMsRef.current >= 90) {
        lastScrubBoundarySigRef.current = nextSig;
        lastReactScrubSyncMsRef.current = nowMs;
        React.startTransition(() => {
          onPlayheadChange(targetSec);
        });
      }
    }
  };

  const scrubPlayheadToClientX = (clientX: number, enableSnap: boolean, immediate: boolean = false) => {
    if (immediate || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      if (scrubRafRef.current !== null) {
        window.cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = null;
      }
      pendingScrubRef.current = null;
      applyScrubPlayheadNow(clientX, enableSnap, immediate);
      return;
    }

    // Move visual needle synchronously via GPU translate3d on every mousemove so cursor & needle stay locked 1:1
    const instantTargetSec = computeTargetPlayheadSec(clientX, enableSnap);
    liveDragPlayheadSecRef.current = instantTargetSec;
    positionPlayheadDom(instantTargetSec);

    pendingScrubRef.current = { clientX, enableSnap };
    if (scrubRafRef.current !== null) return;
    scrubRafRef.current = window.requestAnimationFrame(() => {
      scrubRafRef.current = null;
      const latest = pendingScrubRef.current;
      pendingScrubRef.current = null;
      if (latest) {
        applyScrubPlayheadNow(latest.clientX, latest.enableSnap, false);
      }
    });
  };

  useEffect(() => {
    return () => {
      if (scrubRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = null;
      }
      if (timelineDragRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(timelineDragRafRef.current);
        timelineDragRafRef.current = null;
      }
      if (resizeDragRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(resizeDragRafRef.current);
        resizeDragRafRef.current = null;
      }
      if (scrollRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      windowTrackingCleanupRef.current?.();
      windowTrackingCleanupRef.current = null;
    };
  }, []);

  const getTrackIdAtClientY = (clientY: number): number | undefined => {
    const session = dragSessionRef.current;
    const mainEl = trackRowRefs.current[0];
    if (mainEl && session && session.anchorInitialTrack === 0) {
      const mainRect = mainEl.getBoundingClientRect();
      // Keep a Main Video clip on Track 0 while the cursor stays near Track 0 (unless lifted > 28px upward)
      if (
        clientY >= mainRect.top - 4 &&
        clientY <= mainRect.bottom + 8 &&
        session.startClientY - clientY <= 28
      ) {
        return 0;
      }
    }

    // 1) Hit-test EVERY visible row first (text rows above Track 0 included) with clean vertical boxes
    let nearestIndex: number | undefined;
    let nearestDist = Infinity;
    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const tr of visibleTracks) {
      const el = trackRowRefs.current[tr.index];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      minTop = Math.min(minTop, r.top);
      maxBottom = Math.max(maxBottom, r.bottom);
      if (clientY >= r.top && clientY <= r.bottom) {
        return tr.index;
      }
      const dist = clientY < r.top ? r.top - clientY : clientY - r.bottom;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIndex = tr.index;
      }
    }
    // The thin gap between two rows belongs to the closest row
    if (nearestIndex !== undefined && nearestDist <= 6) {
      return nearestIndex;
    }

    // 2) Outside every row: lifted above the top row -> Overlay / PIP, dropped below -> Audio
    if (minTop !== Infinity && clientY < minTop) {
      return 3;
    }
    if (maxBottom !== -Infinity && clientY > maxBottom) {
      return 1;
    }
    return 0;
  };

  // Resolves the text row targeted while dragging a text / subtitle / sticker clip vertically:
  // any text row (2, 6, 8, 9, ...) is reachable, and dragging above the topmost text row stacks a NEW layer.
  const resolveTextDragTrackAtClientY = (
    clientY: number,
    activeSelectedIds: string[],
    sourceClips: TimelineClip[]
  ): { trackId: number; isNewLayer: boolean } => {
    const rows = visibleTracks
      .map((tr) => {
        const el = trackRowRefs.current[tr.index];
        return el ? { index: tr.index, rect: el.getBoundingClientRect() } : null;
      })
      .filter((r): r is { index: number; rect: DOMRect } => r !== null);
    const textRows = rows.filter((r) => isTextTimelineTrackIndex(r.index, trackKindMap));
    const occupied = [
      ...visibleTracks.map((t) => t.index),
      ...sourceClips.map((c) => c.trackIndex),
      ...dragStackedTextTrackIds,
    ];
    if (textRows.length === 0) {
      return { trackId: resolveNextStackedTextTrackIndex(occupied), isNewLayer: true };
    }

    const topText = textRows.reduce((best, r) => (r.rect.top < best.rect.top ? r : best));
    const overOtherRow = rows.some(
      (r) =>
        !isTextTimelineTrackIndex(r.index, trackKindMap) &&
        clientY >= r.rect.top &&
        clientY <= r.rect.bottom
    );
    if (clientY < topText.rect.top - 2 && !overOtherRow) {
      const draggedIds = new Set(activeSelectedIds);
      const topHasOtherClips = sourceClips.some(
        (c) => c.trackIndex === topText.index && !draggedIds.has(c.id)
      );
      if (topHasOtherClips || clientY < topText.rect.top - 8) {
        return { trackId: resolveNextStackedTextTrackIndex(occupied), isNewLayer: true };
      }
      return { trackId: topText.index, isNewLayer: false };
    }

    const inside = textRows.find((r) => clientY >= r.rect.top && clientY <= r.rect.bottom);
    if (inside) return { trackId: inside.index, isNewLayer: false };
    let nearest = textRows[0];
    let nearestDist = Infinity;
    for (const r of textRows) {
      const dist = clientY < r.rect.top ? r.rect.top - clientY : clientY - r.rect.bottom;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = r;
      }
    }
    return { trackId: nearest.index, isNewLayer: false };
  };

  // Resolves the video/overlay row targeted while dragging a video or image clip vertically:
  // Track 0 (V1) and all overlay rows (V2=3, V3=4, V4=5, ...) are reachable; dragging UP above V1
  // or above the topmost occupied V# row stacks the next free video layer cleanly.
  const resolveVideoDragTrackAtClientY = (
    clientY: number,
    activeSelectedIds: string[],
    sourceClips: TimelineClip[],
    anchorInitialTrack: number,
    startClientY: number
  ): { trackId: number; isNewLayer: boolean } => {
    const rows = visibleTracks
      .map((tr) => {
        const el = trackRowRefs.current[tr.index];
        return el ? { index: tr.index, rect: el.getBoundingClientRect() } : null;
      })
      .filter((r): r is { index: number; rect: DOMRect } => r !== null);
    const videoRows = rows.filter((r) => isVideoTimelineTrackIndex(r.index, trackKindMap));
    const mainRow = videoRows.find((r) => r.index === 0);
    const overlayRows = videoRows.filter((r) => r.index !== 0);
    const occupied = [
      ...visibleTracks.map((t) => t.index),
      ...sourceClips.map((c) => c.trackIndex),
      ...dragStackedVideoTrackIds,
    ];

    if (mainRow) {
      const isInsideOrNearMain =
        clientY >= mainRow.rect.top - 2 &&
        clientY <= mainRow.rect.bottom + 8;
      if (isInsideOrNearMain) {
        if (anchorInitialTrack !== 0 || startClientY - clientY <= 28 || clientY >= mainRow.rect.top) {
          return { trackId: 0, isNewLayer: false };
        }
      }
      const maxBottomRow = rows.reduce((best, r) => (r.rect.bottom > best.rect.bottom ? r : best), mainRow);
      if (clientY > maxBottomRow.rect.bottom + 18) {
        return { trackId: resolveNextStackedVideoTrackIndex(occupied), isNewLayer: true };
      }
      if (clientY > mainRow.rect.bottom + 8) {
        return { trackId: 0, isNewLayer: false };
      }
    }

    const insideOverlay = overlayRows.find(
      (r) => clientY >= r.rect.top - 2 && clientY <= r.rect.bottom + 2
    );
    if (insideOverlay) {
      return { trackId: insideOverlay.index, isNewLayer: false };
    }

    // Dragged UP above V1 when no overlay row is visible yet -> open V2 (3) immediately
    if (overlayRows.length === 0) {
      if (!mainRow || clientY < mainRow.rect.top - 4) {
        return { trackId: resolveNextStackedVideoTrackIndex(occupied), isNewLayer: true };
      }
      return { trackId: 0, isNewLayer: false };
    }

    const topOverlay = overlayRows.reduce((best, r) => (r.rect.top < best.rect.top ? r : best));
    if (clientY < topOverlay.rect.top - 2) {
      const draggedIds = new Set(activeSelectedIds);
      const topHasOtherClips = sourceClips.some(
        (c) => c.trackIndex === topOverlay.index && !draggedIds.has(c.id)
      );
      if (!topHasOtherClips) {
        return { trackId: topOverlay.index, isNewLayer: false };
      }
      return { trackId: resolveNextStackedVideoTrackIndex(occupied), isNewLayer: true };
    }

    // Cursor is between V1 and the overlay rows (e.g. passing across a text row): target closest overlay row
    if (mainRow && clientY < mainRow.rect.top - 4) {
      const bottomOverlay = overlayRows.reduce((best, r) =>
        r.rect.bottom > best.rect.bottom ? r : best
      );
      return { trackId: bottomOverlay.index, isNewLayer: false };
    }

    let nearest = videoRows[0];
    let nearestDist = Infinity;
    for (const r of videoRows) {
      const dist = clientY < r.rect.top ? r.rect.top - clientY : clientY - r.rect.bottom;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = r;
      }
    }
    return { trackId: nearest ? nearest.index : anchorInitialTrack, isNewLayer: false };
  };

  // Resolves the audio row targeted while dragging an audio clip vertically:
  // A1 (1) and all stacked audio rows (A2=7, A3=13, A4=14, ...) are reachable; dragging DOWN below
  // A1 or below the bottommost A# row stacks the next free audio layer cleanly.
  const resolveAudioDragTrackAtClientY = (
    clientY: number,
    activeSelectedIds: string[],
    sourceClips: TimelineClip[],
    anchorInitialTrack: number
  ): { trackId: number; isNewLayer: boolean } => {
    const rows = visibleTracks
      .map((tr) => {
        const el = trackRowRefs.current[tr.index];
        return el ? { index: tr.index, rect: el.getBoundingClientRect() } : null;
      })
      .filter((r): r is { index: number; rect: DOMRect } => r !== null);
    const audioRows = rows.filter((r) => isAudioTimelineTrackIndex(r.index, trackKindMap));
    const occupied = [
      ...visibleTracks.map((t) => t.index),
      ...sourceClips.map((c) => c.trackIndex),
      ...dragStackedAudioTrackIds,
    ];
    if (audioRows.length === 0) {
      return {
        trackId: occupied.includes(1) ? resolveNextStackedAudioTrackIndex(occupied) : 1,
        isNewLayer: true,
      };
    }

    const inside = audioRows.find((r) => clientY >= r.rect.top - 2 && clientY <= r.rect.bottom + 2);
    if (inside) {
      return { trackId: inside.index, isNewLayer: false };
    }

    const bottomAudio = audioRows.reduce((best, r) =>
      r.rect.bottom > best.rect.bottom ? r : best
    );
    if (clientY > bottomAudio.rect.bottom + 2) {
      const draggedIds = new Set(activeSelectedIds);
      const bottomHasOtherClips = sourceClips.some(
        (c) => c.trackIndex === bottomAudio.index && !draggedIds.has(c.id)
      );
      if (bottomHasOtherClips) {
        return { trackId: resolveNextStackedAudioTrackIndex(occupied), isNewLayer: true };
      }
      // Allow moving even a solo A1 clip down into A2 (7), without spawning infinite empty layers beyond it
      if (
        bottomAudio.index === 1 &&
        clientY > bottomAudio.rect.bottom + 4 &&
        dragStackedAudioTrackIds.length === 0
      ) {
        return { trackId: resolveNextStackedAudioTrackIndex(occupied), isNewLayer: true };
      }
      return { trackId: bottomAudio.index, isNewLayer: false };
    }

    let nearest = audioRows[0];
    let nearestDist = Infinity;
    for (const r of audioRows) {
      const dist = clientY < r.rect.top ? r.rect.top - clientY : clientY - r.rect.bottom;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = r;
      }
    }
    return { trackId: nearest ? nearest.index : anchorInitialTrack, isNewLayer: false };
  };

  // Compute covered track indices strictly using container-local Y coordinates [minLocalY, maxLocalY]
  const getCoveredTrackIdsInScrollArea = (y1Local: number, y2Local: number): number[] => {
    const container = scrollContainerRef.current;
    if (!container) return [];
    const containerRect = container.getBoundingClientRect();
    const minY = Math.min(y1Local, y2Local);
    const maxY = Math.max(y1Local, y2Local);
    const covered: number[] = [];

    for (const tr of visibleTracks) {
      const el = trackRowRefs.current[tr.index];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const rowTopLocal = r.top - containerRect.top + container.scrollTop;
      const rowBottomLocal = r.bottom - containerRect.top + container.scrollTop;
      if (rowBottomLocal >= minY && rowTopLocal <= maxY) {
        covered.push(tr.index);
      }
    }
    return covered;
  };

  // Build magnetic snap targets: clip edges, 00:00, Playhead, markers, and end of timeline
  const buildTimelineSnapTargets = (
    sourceClips: TimelineClip[],
    excludeIds: Set<string>,
    includePlayhead: boolean = true
  ): TimelineSnapTarget[] => {
    const overlayTrackSet = new Set(
      tracks
        .filter((t) => t.type === 'overlay' || t.kind === 'overlay' || t.index >= 3)
        .map((t) => t.index)
    );

    const targets: TimelineSnapTarget[] = [{ timeSec: 0, label: '' }];
    if (includePlayhead) {
      targets.push({
        timeSec: Number(playheadSec.toFixed(2)),
        label: '',
      });
    }

    let timelineLastClipRightEdge = 0;

    for (const c of sourceClips) {
      if (excludeIds.has(c.id)) continue;
      const cStart = Number(c.startTime.toFixed(2));
      const cEnd = Number((c.startTime + c.duration).toFixed(2));
      targets.push({ timeSec: cStart, label: '' });
      targets.push({ timeSec: cEnd, label: '' });

      if (Array.isArray(c.beatMarkers) && c.beatMarkers.length > 0 && !c.disabled) {
        for (const relBeat of c.beatMarkers) {
          if (Number.isFinite(relBeat) && relBeat >= 0 && relBeat <= c.duration + 1e-4) {
            targets.push({
              timeSec: Number((c.startTime + relBeat).toFixed(3)),
              label: '♪ Beat',
            });
          }
        }
      }

      // Exclude Overlay / PIP layers from timeline end snapping
      if (overlayTrackSet.has(c.trackIndex) || c.trackIndex >= 3) continue;

      if (cEnd > timelineLastClipRightEdge) {
        timelineLastClipRightEdge = cEnd;
      }
    }

    if (timelineLastClipRightEdge > 0) {
      targets.push({
        timeSec: timelineLastClipRightEdge,
        label: '',
      });
    }

    for (const m of markers) {
      targets.push({
        timeSec: Number(m.timeSec.toFixed(2)),
        label: '',
      });
    }
    return targets;
  };

  const handlePointerDownRuler = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const container = scrollContainerRef.current;
    if (container && e.clientX - container.getBoundingClientRect().left < TRACK_HEADER_WIDTH) {
      return;
    }
    setContextMenu(null);
    setEmptyContextMenu(null);
    if (dragSessionRef.current?.isDoubleClickPickup) {
      handlePointerUpTimeline();
      return;
    }
    playheadDragGrabOffsetPxRef.current = 0;
    playheadDragContainerRectRef.current = container ? container.getBoundingClientRect() : null;
    playheadDragSnapTargetsRef.current = buildTimelineSnapTargets(clips, new Set(), false);
    const startSec = clientXToSeconds(e.clientX);
    playheadDragSkipZeroSnapRef.current = startSec <= 0.04;
    lastScrubBoundarySigRef.current = resolveScrubClipSignature(startSec);
    draggingPlayheadRef.current = true;
    liveDragPlayheadSecRef.current = startSec;
    lastReactScrubSyncMsRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
    ensureWindowPointerTracking();
    scrubPlayheadToClientX(e.clientX, Boolean((autoSnapEdge || snapEnabled) && !e.altKey));
  };

  // Start Marquee Selection Box when clicking and dragging on empty timeline space
  const handleMouseDownEmptyTrackArea = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (dragSessionRef.current?.isDoubleClickPickup) {
      e.stopPropagation();
      handlePointerUpTimeline();
      return;
    }
    const container = scrollContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (e.clientX - rect.left < TRACK_HEADER_WIDTH) return;
    const clickX = e.clientX - rect.left + container.scrollLeft;
    const clickY = e.clientY - rect.top + container.scrollTop;
    if (clickX < TRACK_HEADER_WIDTH) return;

    setContextMenu(null);
    setEmptyContextMenu(null);
    const nextBox = {
      startX: clickX,
      startY: clickY,
      currX: clickX,
      currY: clickY,
      isDoubleTapMode: false,
    };
    marqueeBoxRef.current = nextBox;
    ensureWindowPointerTracking();
    setMarqueeBox(nextBox);
    if (effectiveSelectedIds.length > 0) {
      onSelectMultipleClips?.([]);
    }
  };

  const applyClipDragPreviewNow = (clientX: number, clientY: number) => {
    const session = dragSessionRef.current;
    if (!session) return;

    const rawHoveredTrackId = getTrackIdAtClientY(clientY) ?? session.anchorInitialTrack;
    const anchorOrig = session.initialClips.find((c) => c.id === session.anchorClipId);
    let hoveredTrackId = rawHoveredTrackId;
    let effectiveTrackKindMap = trackKindMap;
    if (anchorOrig) {
      const isAudioAnchor = isAudioTimelineClip(anchorOrig, trackKindMap);
      const isTextAnchor =
        !isAudioAnchor && isTextLikeTimelineClip(anchorOrig, trackKindMap);
      if (isTextAnchor) {
        // Stickers may rest on an overlay row; everything else flows across the text rows
        const keepsRawRow =
          !isTextTimelineTrackIndex(rawHoveredTrackId, trackKindMap) &&
          isTimelineDragTrackCompatible(anchorOrig, rawHoveredTrackId, trackKindMap);
        if (!keepsRawRow) {
          const textTarget = resolveTextDragTrackAtClientY(
            clientY,
            session.activeSelectedIds,
            session.initialClips
          );
          hoveredTrackId = textTarget.trackId;
          if (textTarget.isNewLayer) {
            effectiveTrackKindMap = { ...trackKindMap, [textTarget.trackId]: 'text' };
            setDragStackedTextTrackIds((prev) =>
              prev.includes(textTarget.trackId) ? prev : [...prev, textTarget.trackId]
            );
          }
        }
      } else if (isAudioAnchor) {
        const audioTarget = resolveAudioDragTrackAtClientY(
          clientY,
          session.activeSelectedIds,
          session.initialClips,
          session.anchorInitialTrack
        );
        hoveredTrackId = audioTarget.trackId;
        if (audioTarget.isNewLayer) {
          effectiveTrackKindMap = { ...trackKindMap, [audioTarget.trackId]: 'audio' };
          setDragStackedAudioTrackIds((prev) =>
            prev.includes(audioTarget.trackId) ? prev : [...prev, audioTarget.trackId]
          );
        }
      } else {
        const videoTarget = resolveVideoDragTrackAtClientY(
          clientY,
          session.activeSelectedIds,
          session.initialClips,
          session.anchorInitialTrack,
          session.startClientY
        );
        hoveredTrackId = videoTarget.trackId;
        if (videoTarget.isNewLayer) {
          effectiveTrackKindMap = { ...trackKindMap, [videoTarget.trackId]: 'overlay' };
          setDragStackedVideoTrackIds((prev) =>
            prev.includes(videoTarget.trackId) ? prev : [...prev, videoTarget.trackId]
          );
        }
      }
    }
    setDragHoverTrackId(hoveredTrackId);
    let tentativeStartSec = Math.max(0, clientXToSeconds(clientX) - session.grabOffsetSec);
    let snappedAt: number | null = null;

    if ((autoSnapEdge || snapEnabled) && anchorOrig && (hoveredTrackId !== 0 || !snapEnabled)) {
      const snapThreshold = Math.min(0.55, Math.max(0.25, 14 / pixelsPerSecond));
      const selectedSet = new Set(session.activeSelectedIds);
      const candidateEdges = [
        tentativeStartSec,
        tentativeStartSec + anchorOrig.duration,
      ];
      const snapTargets = buildTimelineSnapTargets(
        session.initialClips,
        selectedSet,
        true
      );
      const snapRes = findClosestTimelineSnapPoint(
        candidateEdges,
        snapTargets,
        snapThreshold
      );
      if (snapRes.snapped && snapRes.snapTimeSec !== null) {
        tentativeStartSec = Math.max(0, tentativeStartSec + snapRes.deltaSec);
        snappedAt = snapRes.snapTimeSec;
      }
    }

    if (onPreviewClipsDuringDrag) {
      const previewKey = `${hoveredTrackId}:${tentativeStartSec.toFixed(3)}:${snappedAt ?? ''}`;
      if (previewKey !== lastDragPreviewKeyRef.current) {
        lastDragPreviewKeyRef.current = previewKey;
        const { previewClips, slot } = computeCapCutDragInsertionPreview(
          session.initialClips,
          session.activeSelectedIds,
          hoveredTrackId,
          tentativeStartSec,
          snapEnabled,
          trackLocks,
          effectiveTrackKindMap
        );
        setInsertionSlot(slot);
        setSnapGuideTimeSec(
          slot && hoveredTrackId === 0 ? slot.startTime : snappedAt ?? tentativeStartSec
        );
        pendingTimelineDragClipsRef.current = previewClips;
        setDragPreviewClips(previewClips);
      }
    } else {
      if (hoveredTrackId !== undefined && !trackLocks[hoveredTrackId]) {
        onMoveClipStart(session.anchorClipId, tentativeStartSec, hoveredTrackId);
      } else {
        onMoveClipStart(session.anchorClipId, tentativeStartSec);
      }
    }
  };

  const processClipDragAtClientCoords = (clientX: number, clientY: number) => {
    const session = dragSessionRef.current;
    if (!session) return;

    const moveDistPx = Math.hypot(
      clientX - session.startClientX,
      clientY - session.startClientY
    );
    if (!session.hasMovedThreshold && moveDistPx < 3) {
      return;
    }

    dragCursorPosRef.current = { clientX, clientY };
    // Position floating ghost directly in DOM for 0ms visual lag without React re-renders
    if (floatingGhostElRef.current) {
      const rawW = Math.max(48, Number(floatingGhostElRef.current.dataset.ghostWidthPx || 120));
      const grabX = Math.min(rawW - 12, session.grabOffsetPxX);
      const ghostH = Number(floatingGhostElRef.current.dataset.ghostHeightPx || 56);
      const grabY = Math.min(ghostH - 8, session.grabOffsetPxY);
      floatingGhostElRef.current.style.left = `${clientX - grabX}px`;
      floatingGhostElRef.current.style.top = `${clientY - grabY}px`;
    }

    if (!session.hasMovedThreshold) {
      session.hasMovedThreshold = true;
      lastDragPreviewKeyRef.current = '';
      onDragSessionStart?.();
      setDragCursorPos({ clientX, clientY });
      setIsFloatingDragActive(true);
      applyClipDragPreviewNow(clientX, clientY);
      return;
    }

    pendingClipDragCoordsRef.current = { clientX, clientY };
    if (timelineDragRafRef.current !== null || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return;
    }
    timelineDragRafRef.current = window.requestAnimationFrame(() => {
      timelineDragRafRef.current = null;
      const latest = pendingClipDragCoordsRef.current;
      pendingClipDragCoordsRef.current = null;
      if (latest && dragSessionRef.current) {
        applyClipDragPreviewNow(latest.clientX, latest.clientY);
      }
    });
  };

  const marqueeAutoScrollRafRef = useRef<number | null>(null);
  const marqueeClientPosRef = useRef<{ clientX: number; clientY: number } | null>(null);

  const stopMarqueeAutoScroll = () => {
    if (marqueeAutoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(marqueeAutoScrollRafRef.current);
      marqueeAutoScrollRafRef.current = null;
    }
    marqueeClientPosRef.current = null;
  };

  const applyMarqueeAtClientCoords = (clientX: number, clientY: number) => {
    const container = scrollContainerRef.current;
    const activeBox = marqueeBoxRef.current;
    if (!container || !activeBox) return;
    const rect = container.getBoundingClientRect();
    const currX = Math.max(
      TRACK_HEADER_WIDTH,
      clientX - rect.left + container.scrollLeft
    );
    const currY = Math.max(RULER_HEIGHT_PX, clientY - rect.top + container.scrollTop);
    const updatedBox = { ...activeBox, currX, currY };
    marqueeBoxRef.current = updatedBox;
    setMarqueeBox(updatedBox);

    // Require a minimum drag distance of 6px so a tiny mouse jitter does not select clips
    const dragDistancePx = Math.hypot(
      currX - activeBox.startX,
      currY - activeBox.startY
    );
    if (dragDistancePx < 6) {
      return;
    }

    const minBoxX = Math.min(activeBox.startX, currX);
    const maxBoxX = Math.max(activeBox.startX, currX);
    const startSec = Math.max(0, (minBoxX - TRACK_HEADER_WIDTH) / pixelsPerSecond);
    const endSec = Math.max(0, (maxBoxX - TRACK_HEADER_WIDTH) / pixelsPerSecond);

    // Strictly select ONLY clips on tracks whose vertical bounds intersect the marquee rectangle
    const coveredTracks = getCoveredTrackIdsInScrollArea(activeBox.startY, currY).filter(
      (idx) => !trackLocks[idx]
    );

    if (coveredTracks.length === 0) {
      onSelectMultipleClips?.([]);
      return;
    }

    const matchedIds = getClipsInMarqueeBox(clips, startSec, endSec, coveredTracks);
    onSelectMultipleClips?.(matchedIds);
  };

  const updateMarqueeAtClientCoords = (clientX: number, clientY: number) => {
    marqueeClientPosRef.current = { clientX, clientY };
    applyMarqueeAtClientCoords(clientX, clientY);

    const container = scrollContainerRef.current;
    const activeBox = marqueeBoxRef.current;
    if (!container || !activeBox) {
      stopMarqueeAutoScroll();
      return;
    }
    const dragDistancePx = Math.hypot(
      activeBox.currX - activeBox.startX,
      activeBox.currY - activeBox.startY
    );
    if (dragDistancePx < 6) return;

    const rect = container.getBoundingClientRect();
    const edgeThresholdPx = 36;
    const leftEdgeX = rect.left + TRACK_HEADER_WIDTH + edgeThresholdPx;
    const rightEdgeX = rect.right - edgeThresholdPx;
    const canScrollLeft = clientX < leftEdgeX && container.scrollLeft > 0;
    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const canScrollRight = clientX > rightEdgeX && container.scrollLeft < maxScrollLeft;

    if (!canScrollLeft && !canScrollRight) {
      if (marqueeAutoScrollRafRef.current !== null) {
        window.cancelAnimationFrame(marqueeAutoScrollRafRef.current);
        marqueeAutoScrollRafRef.current = null;
      }
      return;
    }

    if (marqueeAutoScrollRafRef.current === null) {
      const stepScroll = () => {
        marqueeAutoScrollRafRef.current = null;
        const sc = scrollContainerRef.current;
        const pos = marqueeClientPosRef.current;
        if (!sc || !pos || !marqueeBoxRef.current) return;
        const r = sc.getBoundingClientRect();
        const lEdge = r.left + TRACK_HEADER_WIDTH + 36;
        const rEdge = r.right - 36;
        const maxLeft = Math.max(0, sc.scrollWidth - sc.clientWidth);
        let delta = 0;
        if (pos.clientX < lEdge && sc.scrollLeft > 0) {
          delta = -Math.min(20, Math.max(4, Math.round((lEdge - pos.clientX) * 0.35)));
        } else if (pos.clientX > rEdge && sc.scrollLeft < maxLeft) {
          delta = Math.min(20, Math.max(4, Math.round((pos.clientX - rEdge) * 0.35)));
        }
        if (delta === 0) return;
        sc.scrollLeft = Math.max(0, Math.min(maxLeft, sc.scrollLeft + delta));
        applyMarqueeAtClientCoords(pos.clientX, pos.clientY);
        marqueeAutoScrollRafRef.current = window.requestAnimationFrame(stepScroll);
      };
      marqueeAutoScrollRafRef.current = window.requestAnimationFrame(stepScroll);
    }
  };

  const processSlipDragAtClientCoords = (clientX: number, clientY: number) => {
    const activeSlip = slipDragRef.current;
    if (!activeSlip) return;
    const dxPx = clientX - activeSlip.startClientX;
    if (!activeSlip.hasMoved && Math.abs(dxPx) < 3) return;
    if (!activeSlip.hasMoved) {
      activeSlip.hasMoved = true;
      onDragSessionStart?.();
    }
    const speed = activeSlip.origClip.speed && activeSlip.origClip.speed > 0 ? activeSlip.origClip.speed : 1;
    // Dragging filmstrip left pulls later frames into view (+delta), dragging right pulls earlier frames (-delta)
    const deltaSourceSec = (-dxPx / Math.max(4, pixelsPerSecond)) * speed;
    const slippedClip = slipClipSourceWindow(activeSlip.origClip, deltaSourceSec);
    const nextClips = activeSlip.initialClips.map((c) => (c.id === slippedClip.id ? slippedClip : c));
    pendingTimelineDragClipsRef.current = nextClips;
    setDragPreviewClips(nextClips);
    onPreviewClipsDuringDrag?.(nextClips);
    setSlipDragState({
      clipId: slippedClip.id,
      clipName: activeSlip.clipName,
      clientX,
      clientY,
      sourceIn: slippedClip.sourceIn || 0,
      sourceOut: Number(((slippedClip.sourceIn || 0) + activeSlip.consumedSpan).toFixed(2)),
      sourceDuration: activeSlip.sourceDuration,
    });
  };

  const handlePointerMoveTimeline = (e: React.MouseEvent) => {
    const hasResize = Boolean(resizingStateRef.current || resizingState);
    const hasClipDrag = Boolean(dragSessionRef.current || draggingClipId);
    const isPlayheadScrub = draggingPlayheadRef.current;
    if (
      (isPlayheadScrub ||
        Boolean(marqueeBoxRef.current) ||
        hasResize ||
        Boolean(slipDragRef.current) ||
        hasClipDrag) &&
      shouldReleaseTimelinePointerCapture(
        e.buttons,
        Boolean(dragSessionRef.current?.isDoubleClickPickup)
      )
    ) {
      handlePointerUpTimeline();
      return;
    }

    if (isPlayheadScrub) {
      scrubPlayheadToClientX(e.clientX, Boolean((autoSnapEdge || snapEnabled) && !e.altKey));
    } else if (marqueeBoxRef.current) {
      updateMarqueeAtClientCoords(e.clientX, e.clientY);
    } else if (slipDragRef.current) {
      processSlipDragAtClientCoords(e.clientX, e.clientY);
    } else if (hasResize && onResizeClipEdge) {
      scheduleResizeAtClientX(e.clientX);
    } else if (hasClipDrag) {
      processClipDragAtClientCoords(e.clientX, e.clientY);
    }
  };

  useEffect(() => {
    if (!pendingDragSessionEndRef.current) return;
    if (isFloatingDragActive || dragPreviewClips !== null) return;
    pendingDragSessionEndRef.current = false;
    onDragSessionEndRef.current?.();
  }, [incomingClips, isFloatingDragActive, dragPreviewClips]);

  const handlePointerUpTimeline = () => {
    windowTrackingCleanupRef.current?.();
    windowTrackingCleanupRef.current = null;
    if (scrubRafRef.current !== null) {
      window.cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = null;
    }
    if (resizeDragRafRef.current !== null) {
      window.cancelAnimationFrame(resizeDragRafRef.current);
      resizeDragRafRef.current = null;
    }
    if (pendingResizeClientXRef.current !== null) {
      const latestResizeX = pendingResizeClientXRef.current;
      pendingResizeClientXRef.current = null;
      processResizeAtClientX(latestResizeX);
    }
    const wasScrubbingPlayhead = draggingPlayheadRef.current;
    if (pendingScrubRef.current) {
      const latestScrub = pendingScrubRef.current;
      pendingScrubRef.current = null;
      applyScrubPlayheadNow(latestScrub.clientX, latestScrub.enableSnap, true);
    } else if (wasScrubbingPlayhead && liveDragPlayheadSecRef.current !== null) {
      const finalSec = liveDragPlayheadSecRef.current;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('tdocut:scrub-playhead', {
            detail: { timeSec: finalSec, isScrubbing: false },
          })
        );
      }
      onPlayheadChange(finalSec);
    }
    playheadDragGrabOffsetPxRef.current = 0;
    playheadDragContainerRectRef.current = null;
    playheadDragSnapTargetsRef.current = [];
    playheadDragSkipZeroSnapRef.current = false;
    updatePlayheadSnapGuideDom(null);
    const activeSession = dragSessionRef.current;
    const activeMarquee = marqueeBoxRef.current;
    const hadClipDrag = Boolean(activeSession?.hasMovedThreshold);
    const hadSlipDrag = Boolean(slipDragRef.current?.hasMoved);
    const hadResize = Boolean(resizingStateRef.current || resizingState);
    const hadActualDrag = hadClipDrag || hadSlipDrag || hadResize;
    if (timelineDragRafRef.current !== null) {
      window.cancelAnimationFrame(timelineDragRafRef.current);
      timelineDragRafRef.current = null;
    }
    if (pendingClipDragCoordsRef.current && activeSession?.hasMovedThreshold) {
      const latestCoords = pendingClipDragCoordsRef.current;
      pendingClipDragCoordsRef.current = null;
      applyClipDragPreviewNow(latestCoords.clientX, latestCoords.clientY);
    }
    pendingClipDragCoordsRef.current = null;
    lastDragPreviewKeyRef.current = '';
    let committedViaPreview = false;
    if (hadActualDrag && pendingTimelineDragClipsRef.current && onPreviewClipsDuringDrag) {
      onPreviewClipsDuringDrag(pendingTimelineDragClipsRef.current);
      committedViaPreview = true;
    }
    if (
      activeMarquee &&
      !hadActualDrag &&
      Math.hypot(activeMarquee.currX - activeMarquee.startX, activeMarquee.currY - activeMarquee.startY) < 6
    ) {
      const clickedSec = Math.max(
        0,
        Number(((activeMarquee.startX - TRACK_HEADER_WIDTH) / pixelsPerSecond).toFixed(3))
      );
      onPlayheadChange(clickedSec);
    }
    pendingTimelineDragClipsRef.current = null;
    setDragPreviewClips(null);
    if (hadActualDrag) {
      if (committedViaPreview) {
        // Defer onDragSessionEnd until after parent commits the new clips from onPreviewClipsDuringDrag
        // so parent refs reflect the dropped clip positions instead of snapping back to stale pre-drag state.
        pendingDragSessionEndRef.current = true;
      } else {
        onDragSessionEnd?.();
      }
    }
    stopMarqueeAutoScroll();
    draggingPlayheadRef.current = false;
    liveDragPlayheadSecRef.current = null;
    dragSessionRef.current = null;
    dragCursorPosRef.current = null;
    slipDragRef.current = null;
    setSlipDragState(null);
    marqueeBoxRef.current = null;
    resizingStateRef.current = null;
    setDraggingClipId(null);
    setIsFloatingDragActive(false);
    setDragCursorPos(null);
    setInsertionSlot(null);
    setDragHoverTrackId(null);
    setDragStackedTextTrackIds([]);
    setDragStackedVideoTrackIds([]);
    setDragStackedAudioTrackIds([]);
    setSnapGuideTimeSec(null);
    resizeLastEndRef.current = null;
    resizeLastStartRef.current = null;
    resizeInitialClipsRef.current = null;
    setResizingState(null);
    setMarqueeBox(null);
  };

  const processResizeAtClientX = (clientX: number) => {
    const activeResize = resizingStateRef.current || resizingState;
    if (!activeResize || !onResizeClipEdge) return;
    const targetClip = clips.find((c) => c.id === activeResize.clipId);
    if (!targetClip) return;
    const rawTotalDeltaSec = (clientX - activeResize.initialX) / pixelsPerSecond;
    const snapThreshold = Math.min(0.55, Math.max(0.25, 14 / pixelsPerSecond));
    const snapTargets = buildTimelineSnapTargets(clips, new Set([targetClip.id]), true);
    let snappedAt: number | null = null;

    if (activeResize.edge === 'right') {
      const speed = targetClip.speed && targetClip.speed > 0 ? targetClip.speed : 1.0;
      const isStillImage = isImageMediaClip(targetClip);
      const effectiveSourceDur = isStillImage
        ? Infinity
        : targetClip.sourceDuration && targetClip.sourceDuration > 0
        ? targetClip.sourceDuration
        : targetClip.trackIndex === 0
        ? activeResize.origDuration
        : Infinity;
      const maxAllowedDur = Math.max(0.4, (effectiveSourceDur - (targetClip.sourceIn || 0)) / speed);
      const maxAllowedEnd = activeResize.origStartTime + maxAllowedDur;
      const minAllowedEnd = Math.min(maxAllowedEnd, activeResize.origStartTime + 0.4);

      let desiredEnd = Math.max(
        minAllowedEnd,
        Math.min(
          maxAllowedEnd,
          activeResize.origStartTime + activeResize.origDuration + rawTotalDeltaSec
        )
      );
      if (snapActiveRef.current) {
        const snapRes = findClosestTimelineSnapPoint([desiredEnd], snapTargets, snapThreshold);
        if (snapRes.snapped && snapRes.snapTimeSec !== null) {
          desiredEnd = Math.max(
            minAllowedEnd,
            Math.min(maxAllowedEnd, snapRes.snapTimeSec)
          );
          snappedAt = snapRes.snapTimeSec;
        }
      }
      const prevTrackedEnd = resizeLastEndRef.current ?? (activeResize.origStartTime + activeResize.origDuration);
      const stepDeltaSec = Number((desiredEnd - prevTrackedEnd).toFixed(3));
      setSnapGuideTimeSec((prev) => (prev === snappedAt ? prev : snappedAt));
      if (Math.abs(stepDeltaSec) >= 0.005) {
        resizeLastEndRef.current = Number((prevTrackedEnd + stepDeltaSec).toFixed(3));
        onResizeClipEdge(activeResize.clipId, 'right', stepDeltaSec);
      }
    } else {
      const speed = targetClip.speed && targetClip.speed > 0 ? targetClip.speed : 1.0;
      const isStillImage = isImageMediaClip(targetClip);
      const minAllowedStart =
        !isStillImage && targetClip.sourceDuration && targetClip.sourceDuration > 0
          ? Math.max(0, activeResize.origStartTime - (targetClip.sourceIn || 0) / speed)
          : 0;
      const origEnd = activeResize.origStartTime + activeResize.origDuration;
      const maxAllowedStart = Math.max(minAllowedStart, origEnd - 0.4);
      let desiredStart = Math.max(
        minAllowedStart,
        Math.min(maxAllowedStart, activeResize.origStartTime + rawTotalDeltaSec)
      );
      if (snapActiveRef.current) {
        const snapRes = findClosestTimelineSnapPoint([desiredStart], snapTargets, snapThreshold);
        if (snapRes.snapped && snapRes.snapTimeSec !== null) {
          desiredStart = Math.max(minAllowedStart, Math.min(maxAllowedStart, snapRes.snapTimeSec));
          snappedAt = snapRes.snapTimeSec;
        }
      }
      const prevTrackedStart = resizeLastStartRef.current ?? activeResize.origStartTime;
      const stepDeltaSec = Number((desiredStart - prevTrackedStart).toFixed(3));
      setSnapGuideTimeSec((prev) => (prev === snappedAt ? prev : snappedAt));
      if (Math.abs(stepDeltaSec) >= 0.005) {
        resizeLastStartRef.current = Number((prevTrackedStart + stepDeltaSec).toFixed(3));
        onResizeClipEdge(activeResize.clipId, 'left', stepDeltaSec);
      }
    }
  };

  const scheduleResizeAtClientX = (clientX: number) => {
    pendingResizeClientXRef.current = clientX;
    if (resizeDragRafRef.current !== null || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
        processResizeAtClientX(clientX);
      }
      return;
    }
    resizeDragRafRef.current = window.requestAnimationFrame(() => {
      resizeDragRafRef.current = null;
      const x = pendingResizeClientXRef.current;
      pendingResizeClientXRef.current = null;
      if (x !== null && resizingStateRef.current) {
        processResizeAtClientX(x);
      }
    });
  };

  const processClipDragRef = useRef(processClipDragAtClientCoords);
  processClipDragRef.current = processClipDragAtClientCoords;
  const processSlipDragRef = useRef(processSlipDragAtClientCoords);
  processSlipDragRef.current = processSlipDragAtClientCoords;
  const scheduleResizeRef = useRef(scheduleResizeAtClientX);
  scheduleResizeRef.current = scheduleResizeAtClientX;
  const scrubPlayheadRef = useRef(scrubPlayheadToClientX);
  scrubPlayheadRef.current = scrubPlayheadToClientX;
  const updateMarqueeRef = useRef(updateMarqueeAtClientCoords);
  updateMarqueeRef.current = updateMarqueeAtClientCoords;
  const handlePointerUpRef = useRef(handlePointerUpTimeline);
  handlePointerUpRef.current = handlePointerUpTimeline;

  // Synchronous window tracking attached immediately on mousedown (zero React render/useEffect startup delay)
  const ensureWindowPointerTracking = () => {
    if (typeof window === 'undefined' || windowTrackingCleanupRef.current) return;
    const onWinMouseMove = (ev: MouseEvent) => {
      if (
        shouldReleaseTimelinePointerCapture(
          ev.buttons,
          Boolean(dragSessionRef.current?.isDoubleClickPickup)
        )
      ) {
        handlePointerUpRef.current();
        return;
      }
      if (draggingPlayheadRef.current) {
        scrubPlayheadRef.current(ev.clientX, Boolean(snapActiveRef.current && !ev.altKey));
      } else if (slipDragRef.current) {
        processSlipDragRef.current(ev.clientX, ev.clientY);
      } else if (resizingStateRef.current) {
        scheduleResizeRef.current(ev.clientX);
      } else if (marqueeBoxRef.current) {
        updateMarqueeRef.current(ev.clientX, ev.clientY);
      } else if (dragSessionRef.current) {
        processClipDragRef.current(ev.clientX, ev.clientY);
      }
    };
    const onWinMouseUp = () => {
      if (dragSessionRef.current?.isDoubleClickPickup) return;
      handlePointerUpRef.current();
    };
    const onWinBlur = () => {
      handlePointerUpRef.current();
    };
    const onWinKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (slipDragRef.current) {
          const hadMoved = slipDragRef.current.hasMoved;
          if (onPreviewClipsDuringDragRef.current) {
            onPreviewClipsDuringDragRef.current(slipDragRef.current.initialClips);
          }
          pendingTimelineDragClipsRef.current = null;
          slipDragRef.current = null;
          setSlipDragState(null);
          setDragPreviewClips(null);
          if (hadMoved) onDragSessionCancelRef.current?.();
          windowTrackingCleanupRef.current?.();
          windowTrackingCleanupRef.current = null;
          return;
        }
        if (dragSessionRef.current) {
          const hadMoved = dragSessionRef.current.hasMovedThreshold;
          if (onPreviewClipsDuringDragRef.current) {
            onPreviewClipsDuringDragRef.current(dragSessionRef.current.initialClips);
          }
          pendingTimelineDragClipsRef.current = null;
          pendingClipDragCoordsRef.current = null;
          dragSessionRef.current = null;
          dragCursorPosRef.current = null;
          setDragPreviewClips(null);
          setDraggingClipId(null);
          setIsFloatingDragActive(false);
          setDragCursorPos(null);
          setInsertionSlot(null);
          setDragHoverTrackId(null);
          setDragStackedTextTrackIds([]);
          setDragStackedVideoTrackIds([]);
          setDragStackedAudioTrackIds([]);
          setSnapGuideTimeSec(null);
          if (hadMoved) onDragSessionCancelRef.current?.();
          windowTrackingCleanupRef.current?.();
          windowTrackingCleanupRef.current = null;
          return;
        }
        if (resizingStateRef.current) {
          if (resizeInitialClipsRef.current && onPreviewClipsDuringDragRef.current) {
            onPreviewClipsDuringDragRef.current(resizeInitialClipsRef.current);
          }
          resizeInitialClipsRef.current = null;
          resizeLastEndRef.current = null;
          resizeLastStartRef.current = null;
          resizingStateRef.current = null;
          setSnapGuideTimeSec(null);
          setResizingState(null);
          onDragSessionCancelRef.current?.();
          windowTrackingCleanupRef.current?.();
          windowTrackingCleanupRef.current = null;
          return;
        }
        pendingTimelineDragClipsRef.current = null;
        handlePointerUpRef.current();
      } else if (ev.key === 'Enter' && dragSessionRef.current?.isDoubleClickPickup) {
        handlePointerUpRef.current();
      }
    };
    window.addEventListener('mousemove', onWinMouseMove);
    window.addEventListener('mouseup', onWinMouseUp);
    window.addEventListener('blur', onWinBlur);
    window.addEventListener('keydown', onWinKeyDown, true);
    windowTrackingCleanupRef.current = () => {
      stopMarqueeAutoScroll();
      window.removeEventListener('mousemove', onWinMouseMove);
      window.removeEventListener('mouseup', onWinMouseUp);
      window.removeEventListener('blur', onWinBlur);
      window.removeEventListener('keydown', onWinKeyDown, true);
    };
  };

  const startClipDragOrSelect = (
    e: React.MouseEvent,
    clip: TimelineClip,
    isLocked: boolean
  ) => {
    e.stopPropagation();
    setContextMenu(null);

    // If already in double-click pickup drag mode, clicking commits the drop (unless it's the 2nd click within 250ms of starting pickup)!
    if (dragSessionRef.current?.isDoubleClickPickup) {
      const elapsedSincePickup =
        Date.now() - (dragSessionRef.current.pickupStartedAtMs ?? 0);
      if (elapsedSincePickup > 250) {
        handlePointerUpTimeline();
      }
      return;
    }

    if (toolMode === 'razor' && onSplitAtExactTime) {
      onSplitAtExactTime(clip.id, clientXToSeconds(e.clientX));
      return;
    }

    // Ctrl+Click or Shift+Click toggles clip in multi-selection
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const exists = effectiveSelectedIds.includes(clip.id);
      const nextIds = exists
        ? effectiveSelectedIds.filter((id) => id !== clip.id)
        : [...effectiveSelectedIds, clip.id];
      onSelectMultipleClips?.(nextIds);
      return;
    }

    // Detect double-click on the clip to lift it into 2D floating drag mode immediately
    const now = Date.now();
    const isRapidSecondClick =
      e.detail >= 2 ||
      (lastClipClickRef.current.clipId === clip.id &&
        now - lastClipClickRef.current.ts < 420);
    lastClipClickRef.current = { clipId: clip.id, ts: now };

    if (isRapidSecondClick) {
      startClipDoubleClickPickup(e, clip, isLocked);
      return;
    }

    let activeIds = effectiveSelectedIds;
    if (!isClipSelected(clip.id)) {
      activeIds = [clip.id];
      onSelectMultipleClips?.([clip.id]);
    } else if (onSelectMultipleClips) {
      // Ensure clicking an already-selected clip still switches inspector out of project_details
      onSelectMultipleClips(effectiveSelectedIds);
    } else {
      onSelectClip(clip.id);
    }

    if (isLocked || clip.locked) return;

    // Alt + Drag on a video/audio clip performs a CapCut/Premiere Slip Edit (slides [sourceIn..sourceOut] without moving clip on timeline)
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      const slipBounds = getClipSlipWindowBounds(clip);
      if (slipBounds.canSlip) {
        slipDragRef.current = {
          clipId: clip.id,
          clipName: clip.name || clip.id,
          startClientX: e.clientX,
          origClip: { ...clip },
          initialClips: incomingClips.map((c) => ({ ...c })),
          consumedSpan: slipBounds.consumedSpan,
          sourceDuration: slipBounds.sourceDuration,
          hasMoved: false,
        };
        ensureWindowPointerTracking();
        setSlipDragState({
          clipId: clip.id,
          clipName: clip.name || clip.id,
          clientX: e.clientX,
          clientY: e.clientY,
          sourceIn: slipBounds.sourceIn,
          sourceOut: slipBounds.sourceOut,
          sourceDuration: slipBounds.sourceDuration,
        });
        return;
      }
    }

    const targetEl = e.currentTarget as HTMLElement;
    const clipRect = targetEl.getBoundingClientRect();
    const grabOffsetSec = Math.max(
      0,
      Math.min(clip.duration * 0.85, clientXToSeconds(e.clientX) - clip.startTime)
    );
    const grabOffsetPxX = Math.max(8, Math.min(140, e.clientX - clipRect.left));
    const grabOffsetPxY = Math.max(8, Math.min(44, e.clientY - clipRect.top));

    dragSessionRef.current = {
      anchorClipId: clip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      grabOffsetSec,
      grabOffsetPxX,
      grabOffsetPxY,
      anchorInitialStart: clip.startTime,
      anchorInitialTrack: clip.trackIndex,
      initialClips: incomingClips.map((c) => ({ ...c })),
      activeSelectedIds: activeIds,
      isDoubleClickPickup: false,
      hasMovedThreshold: false,
    };
    ensureWindowPointerTracking();
    setDraggingClipId(clip.id);
  };

  // Double-click on a clip to pick it up into 2D floating drag mode (move mouse freely anywhere, click to drop)
  const startClipDoubleClickPickup = (
    e: React.MouseEvent,
    clip: TimelineClip,
    isLocked: boolean
  ) => {
    e.stopPropagation();
    if (isLocked || clip.locked || toolMode === 'razor') return;
    if (
      dragSessionRef.current?.isDoubleClickPickup &&
      dragSessionRef.current.anchorClipId === clip.id
    ) {
      return;
    }
    setContextMenu(null);

    let activeIds = effectiveSelectedIds;
    if (!isClipSelected(clip.id)) {
      activeIds = [clip.id];
      onSelectMultipleClips?.([clip.id]);
    } else if (onSelectMultipleClips) {
      // Ensure clicking an already-selected clip still switches inspector out of project_details
      onSelectMultipleClips(effectiveSelectedIds);
    } else {
      onSelectClip(clip.id);
    }

    onDragSessionStart?.();
    const targetEl = e.currentTarget as HTMLElement;
    const clipRect = targetEl.getBoundingClientRect();
    const grabOffsetSec = Math.max(
      0,
      Math.min(clip.duration * 0.85, clientXToSeconds(e.clientX) - clip.startTime)
    );
    const grabOffsetPxX = Math.max(12, Math.min(120, e.clientX - clipRect.left));
    const grabOffsetPxY = Math.max(10, Math.min(36, e.clientY - clipRect.top));
    const initialSnapshot = incomingClips.map((c) => ({ ...c }));

    dragSessionRef.current = {
      anchorClipId: clip.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      grabOffsetSec,
      grabOffsetPxX,
      grabOffsetPxY,
      anchorInitialStart: clip.startTime,
      anchorInitialTrack: clip.trackIndex,
      initialClips: initialSnapshot,
      activeSelectedIds: activeIds,
      isDoubleClickPickup: true,
      hasMovedThreshold: true,
      pickupStartedAtMs: Date.now(),
    };
    dragCursorPosRef.current = { clientX: e.clientX, clientY: e.clientY };
    ensureWindowPointerTracking();
    setDraggingClipId(clip.id);
    setIsFloatingDragActive(true);
    setDragCursorPos({ clientX: e.clientX, clientY: e.clientY });
    setDragHoverTrackId(clip.trackIndex);

    const { previewClips, slot } = computeCapCutDragInsertionPreview(
      initialSnapshot,
      activeIds,
      clip.trackIndex,
      clip.startTime,
      snapEnabled,
      trackLocks,
      trackKindMap
    );
    setInsertionSlot(slot);
    setDragPreviewClips(previewClips);
    pendingTimelineDragClipsRef.current = previewClips;
  };

  // Touchpad 2-finger pinch (ctrlKey wheel) / Ctrl+wheel / slider zoom over timeline (CapCut-style playhead-anchored scaling)
  const applyTimelineZoomWithAnchor = (nextPps: number, focalClientX?: number) => {
    const clampedNext = clampTimelineZoom(nextPps);
    const prevPps = latestPpsRef.current;
    if (Math.abs(clampedNext - prevPps) < 0.01) return;
    latestPpsRef.current = clampedNext;

    const container = scrollContainerRef.current;
    if (container) {
      const rect = container.getBoundingClientRect();
      // Use pending target scrollLeft when rapid 120Hz touchpad ticks fire within the same React frame
      const effectiveScrollLeft =
        pendingZoomScrollLeftRef.current !== null
          ? pendingZoomScrollLeftRef.current
          : container.scrollLeft;
      const focalLocalX =
        typeof focalClientX === 'number' ? focalClientX - rect.left : undefined;

      const nextScrollLeft = computeTimelineZoomScrollLeft({
        playheadSec,
        prevPps,
        nextPps: clampedNext,
        currentScrollLeft: effectiveScrollLeft,
        viewportWidth: rect.width,
        headerWidth: TRACK_HEADER_WIDTH,
        focalLocalX,
      });

      pendingZoomScrollLeftRef.current = nextScrollLeft;
      onZoomChange(clampedNext);

      // Apply scrollLeft immediately when zooming to 0 so the clip never flashes underneath the sticky track header
      if (nextScrollLeft === 0 && container.scrollLeft !== 0) {
        container.scrollLeft = 0;
        setTimelineScrollLeft(0);
      }
      if (zoomScrollRafRef.current !== null) {
        window.cancelAnimationFrame(zoomScrollRafRef.current);
      }
      zoomScrollRafRef.current = requestAnimationFrame(() => {
        zoomScrollRafRef.current = null;
        const targetScroll = pendingZoomScrollLeftRef.current;
        pendingZoomScrollLeftRef.current = null;
        if (scrollContainerRef.current && targetScroll !== null) {
          scrollContainerRef.current.scrollLeft = targetScroll;
          setTimelineScrollLeft(targetScroll);
        }
      });
    } else {
      onZoomChange(clampedNext);
    }
  };

  useLayoutEffect(() => {
    if (pendingZoomScrollLeftRef.current === null || !scrollContainerRef.current) return;
    const targetScroll = pendingZoomScrollLeftRef.current;
    scrollContainerRef.current.scrollLeft = targetScroll;
    setTimelineScrollLeft(targetScroll);
    pendingZoomScrollLeftRef.current = null;
  }, [pixelsPerSecond]);

  useEffect(() => {
    return () => {
      if (zoomScrollRafRef.current !== null) {
        window.cancelAnimationFrame(zoomScrollRafRef.current);
      }
    };
  }, []);

  const handleWheelTimeline = (e: React.WheelEvent) => {
    const isPinch = e.ctrlKey || e.metaKey;
    // Alt + Shift + Wheel: zoom timeline layer/track height ("phóng to thu nhỏ layer")
    if (e.altKey && e.shiftKey) {
      const stepDelta = e.deltaY < 0 ? 0.15 : -0.15;
      setCustomTrackHeights({});
      setTrackHeightScale((prev) => clampTrackHeightScale(prev + stepDelta));
      return;
    }
    // Ctrl/Cmd + Wheel (or touchpad pinch) or Alt + Wheel: horizontal timeline zoom anchored at cursor
    if (isPinch || e.altKey) {
      const nextPps = stepTimelineZoomByWheelDelta(latestPpsRef.current, e.deltaY, isPinch);
      applyTimelineZoomWithAnchor(nextPps, e.clientX);
      return;
    }
    // Shift + Wheel: smooth horizontal scroll along timeline
    if (e.shiftKey) {
      const container = scrollContainerRef.current;
      if (container) {
        container.scrollLeft += e.deltaY || e.deltaX;
        setTimelineScrollLeft(container.scrollLeft);
      }
      return;
    }
  };

  // Prevent browser page zoom when pinching 2 fingers or Ctrl/Alt/Shift wheel over the timeline
  useEffect(() => {
    const el = timelineSectionRef.current;
    if (!el) return;
    const onNativeWheel = (ev: WheelEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) {
        ev.preventDefault();
      }
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, []);

  // Ensure external drag highlight & staged pending tracks are always cleaned up if drag ends/cancels outside the timeline
  useEffect(() => {
    if (!externalDropIndicator && !dragOverSeamKey && !externalDragStagedCategory) return;
    const clearDragVisuals = () => {
      setExternalDropIndicator(null);
      setExternalDragStagedCategory(null);
      setDragOverSeamKey(null);
    };
    window.addEventListener('dragend', clearDragVisuals);
    window.addEventListener('drop', clearDragVisuals);
    return () => {
      window.removeEventListener('dragend', clearDragVisuals);
      window.removeEventListener('drop', clearDragVisuals);
    };
  }, [externalDropIndicator, dragOverSeamKey, externalDragStagedCategory]);

  // Listen for custom non-HTML5 pointer drag previews dispatched from Zone 1
  useEffect(() => {
    const onExternalPointerDrag = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        active: boolean;
        clientX?: number;
        clientY?: number;
        payload?: TimelineDragPayload | null;
      }>).detail;
      if (!detail || !detail.active) {
        setExternalDropIndicator(null);
        setExternalDragStagedCategory(null);
        return;
      }
      const container = scrollContainerRef.current;
      if (!container || typeof detail.clientX !== 'number' || typeof detail.clientY !== 'number') return;
      const rect = container.getBoundingClientRect();
      const overTl =
        detail.clientX >= rect.left &&
        detail.clientX <= rect.right &&
        detail.clientY >= rect.top &&
        detail.clientY <= rect.bottom;
      if (!overTl) {
        setExternalDropIndicator(null);
        setExternalDragStagedCategory(null);
        return;
      }
      const activePayload = detail.payload ?? getActiveTimelineDragPayload();
      const category = resolveExternalDropCategory(activePayload);
      setExternalDragStagedCategory(category);
      const targetTrackId = resolveExternalDropTrackId(detail.clientY, activePayload);
      const sec = clientXToSeconds(detail.clientX);
      const occupiedSet = new Set(clips.map((c) => c.trackIndex));
      const isNewLayer = targetTrackId !== 0 && !occupiedSet.has(targetTrackId);
      setExternalDropIndicator({ trackId: targetTrackId, timeSec: sec, category, isNewLayer });
    };
    window.addEventListener('tdocut-external-drag', onExternalPointerDrag as EventListener);
    return () => {
      window.removeEventListener('tdocut-external-drag', onExternalPointerDrag as EventListener);
    };
  }, [clips, tracks, visibleTracks, pixelsPerSecond]);

  const applySafeDropEffect = (e: React.DragEvent) => {
    try {
      const allowed = e.dataTransfer.effectAllowed;
      e.dataTransfer.dropEffect = allowed === 'move' ? 'move' : 'copy';
    } catch {
      // Ignore restricted drag environments
    }
  };

  const inspectTransferFileHint = (e: React.DragEvent): { allAudio?: boolean; anyVisual?: boolean } | undefined => {
    try {
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const list = Array.from(e.dataTransfer.files);
        const allAudio = list.every(
          (f) => f.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma|amr)$/i.test(f.name)
        );
        return { allAudio, anyVisual: !allAudio };
      }
      if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
        const fileItems = Array.from(e.dataTransfer.items).filter((it) => it.kind === 'file');
        if (fileItems.length > 0) {
          const allAudio = fileItems.every((it) => it.type.startsWith('audio/'));
          return { allAudio, anyVisual: !allAudio };
        }
      }
    } catch {
      // Ignore restricted DataTransfer inspection
    }
    return undefined;
  };

  const resolveExternalDropTrackId = (
    clientY: number,
    payloadOverride?: TimelineDragPayload | null,
    fileHint?: { allAudio?: boolean; anyVisual?: boolean }
  ): number => {
    const activePayload = payloadOverride ?? getActiveTimelineDragPayload();
    const rowBounds = visibleTracks
      .map((tr) => {
        const el = trackRowRefs.current[tr.index];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          index: tr.index,
          kind: tr.kind || tr.type,
          top: r.top,
          bottom: r.bottom,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const occupiedTrackIds = Array.from(
      new Set([...tracks.map((t) => t.index), ...clips.map((c) => c.trackIndex)])
    );
    return resolveExternalTimelineDropTargetTrack({
      clientY,
      rowBounds,
      occupiedTrackIds,
      payload: activePayload,
      fileHint,
    });
  };

  // HTML5 Drag-and-Drop from Zone 1 Resource Pool (or OS File Explorer) onto Timeline Tracks or Empty Canvas
  const handleDragOverTrack = (e: React.DragEvent, trackId: number) => {
    e.preventDefault();
    applySafeDropEffect(e);
    const activePayload = getActiveTimelineDragPayload();
    const fileHint = !activePayload ? inspectTransferFileHint(e) : undefined;
    const category = resolveExternalDropCategory(activePayload, fileHint);
    if (externalDragStagedCategory !== category) {
      setExternalDragStagedCategory(category);
    }
    const sec = clientXToSeconds(e.clientX);
    const occupiedSet = new Set(clips.map((c) => c.trackIndex));
    const isNewLayer = trackId !== 0 && !occupiedSet.has(trackId);
    setExternalDropIndicator((prev) =>
      prev && prev.trackId === trackId && prev.category === category && Math.abs(prev.timeSec - sec) < 0.01
        ? prev
        : { trackId, timeSec: sec, category, isNewLayer }
    );

    if (trackId === 0 && videoClipsSorted.length > 1) {
      const nearSeam = videoClipsSorted.find(
        (c, idx) => idx > 0 && Math.abs(c.startTime - sec) <= 0.75
      );
      if (nearSeam) {
        const prev = videoClipsSorted[videoClipsSorted.indexOf(nearSeam) - 1];
        if (prev) {
          const seamKey = `seam-${prev.id}-${nearSeam.id}`;
          if (dragOverSeamKey !== seamKey) {
            setDragOverSeamKey(seamKey);
          }
          return;
        }
      }
    }
    if (dragOverSeamKey) {
      setDragOverSeamKey(null);
    }
  };

  const handleDropOnTrack = (e: React.DragEvent, trackId: number, targetClipId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    const fallbackPayload = getActiveTimelineDragPayload();
    setExternalDropIndicator(null);
    setExternalDragStagedCategory(null);
    setDragOverSeamKey(null);
    setActiveTimelineDragPayload(null);

    const parsedPayload = parseTimelineDragPayloadFromTransfer((mime) => e.dataTransfer.getData(mime));
    const payload = parsedPayload ?? fallbackPayload;
    const dropTimeSec = clientXToSeconds(e.clientX);

    if (!payload) {
      if (onDropFilesOnTimeline && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const fileHint = inspectTransferFileHint(e);
        const resolvedForFiles = resolveExternalDropTrackId(e.clientY, null, fileHint);
        const effectiveTrack =
          trackId === 0 && resolvedForFiles !== 0 ? resolvedForFiles : trackId;
        if (!trackLocks[effectiveTrack]) {
          onDropFilesOnTimeline(e.dataTransfer.files, effectiveTrack, dropTimeSec);
        }
      }
      return;
    }

    if (!onDropResourceOnTimeline) return;

    // Only block if the effective destination track is locked;
    // drops onto empty Track 0 that auto-route to Track 1/2/3/4 (audio/text/sticker/motif) still succeed.
    const autoRoutesAwayFromTrack0 =
      trackId === 0 &&
      (payload.kind === 'audio' ||
        payload.kind === 'audio_sfx' ||
        payload.kind === 'text' ||
        payload.kind === 'sticker' ||
        payload.kind === 'motif' ||
        payload.kind === 'vfx3d' ||
        (payload.kind === 'media' && payload.mediaType === 'audio'));
    if (trackLocks[trackId] && !autoRoutesAwayFromTrack0) return;

    onDropResourceOnTimeline(payload, trackId, dropTimeSec, targetClipId);
  };

  const videoClipsSorted = useMemo(
    () =>
      clips
        .filter((c) => c.trackIndex === 0)
        .sort((a, b) => a.startTime - b.startTime),
    [clips]
  );

  const rulerConfig = useMemo(
    () =>
      computeAdaptiveTimelineRuler(
        timelineTotalSec,
        pixelsPerSecond,
        timelineScrollLeft,
        timelineViewportWidth,
        30
      ),
    [timelineTotalSec, pixelsPerSecond, timelineScrollLeft, timelineViewportWidth]
  );

  const openClipContextMenu = (e: React.MouseEvent, clip: TimelineClip) => {
    e.preventDefault();
    e.stopPropagation();
    setEmptyContextMenu(null);
    if (!isClipSelected(clip.id)) {
      onSelectMultipleClips?.([clip.id]);
    }
    setContextMenu({
      x: Math.min(window.innerWidth - 270, e.clientX),
      y: Math.max(12, Math.min(window.innerHeight - 540, e.clientY)),
      clip,
    });
  };

  const openEmptyTrackContextMenu = (e: React.MouseEvent, trackIndex?: number) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(null);
    const resolvedTrack =
      trackIndex !== undefined ? trackIndex : getTrackIdAtClientY(e.clientY) ?? 0;
    const clickedSec = clientXToSeconds(e.clientX);
    setEmptyContextMenu({
      x: Math.max(12, Math.min(window.innerWidth - 230, e.clientX)),
      y: Math.max(12, Math.min(window.innerHeight - 240, e.clientY)),
      trackIndex: resolvedTrack,
      timeSec: clickedSec,
    });
  };

  const canPasteAttrs = hasCopiedAttributes || hasClipboardAttributes;

  return (
    <section
      ref={timelineSectionRef}
      data-timeline-popover-open={
        isToolDropdownOpen ||
        isSmartToolsOpen ||
        showMarkersPopover ||
        showBeatGridPopover ||
        showEditPilotPopover ||
        Boolean(contextMenu) ||
        Boolean(emptyContextMenu) ||
        Boolean(activeKeyframeMenu) ||
        toolMode === 'razor' ||
        Boolean(draggingClipId) ||
        Boolean(slipDragState)
          ? 'true'
          : undefined
      }
      aria-label={language === 'en' ? 'Multi-Track Timeline' : 'Dòng thời gian đa tầng'}
      onClick={() => {
        setContextMenu(null);
        setEmptyContextMenu(null);
        setActiveKeyframeMenu(null);
        setIsToolDropdownOpen(false);
        setIsSmartToolsOpen(false);
        setShowMarkersPopover(false);
        setShowBeatGridPopover(false);
        setShowEditPilotPopover(false);
      }}
      onMouseMove={handlePointerMoveTimeline}
      onMouseUp={handlePointerUpTimeline}
      onWheel={handleWheelTimeline}
      className={`flex flex-col h-full select-none overflow-hidden relative border-t ${
        isLight
          ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#0F172A]'
          : 'bg-[#131316] border-[#2B2B30] text-[#D1D5DB]'
      }`}
    >
      {/* Professional Studio Toolbar */}
      <div
        data-track-toolbar="true"
        role="toolbar"
        aria-label={language === 'en' ? 'Timeline Editing Toolbar' : 'Thanh công cụ chỉnh sửa Timeline'}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          const active = document.activeElement as HTMLElement | null;
          if (!active || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') return;
          const buttons = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
          );
          const idx = buttons.indexOf(active as HTMLButtonElement);
          if (idx === -1 || buttons.length === 0) return;
          e.preventDefault();
          e.stopPropagation();
          const nextIdx =
            e.key === 'ArrowRight'
              ? (idx + 1) % buttons.length
              : (idx - 1 + buttons.length) % buttons.length;
          buttons[nextIdx]?.focus();
        }}
        className={`flex items-center justify-between gap-2 px-3 min-h-9 border-b shrink-0 select-none ${
          isLight
            ? 'bg-[#FFFFFF] border-[#E2E8F0] text-[#0F172A]'
            : 'bg-[#15161A] border-[#24262C] text-[#D1D5DB]'
        }`}
      >
        {/* Left: Tools, Operations, and Smart Actions */}
        <div className="flex items-center flex-wrap gap-1 py-0.5">
          {/* 1. Quick Add (+) */}
          <button
            type="button"
            onClick={onAddQuickClip}
            aria-label={language === 'en' ? 'Add or Import Media' : 'Thêm tệp phương tiện vào Timeline'}
            title={language === 'en' ? 'Add / Import Media (+)' : 'Thêm tệp phương tiện (+)'}
            className={`p-1.5 rounded transition-colors cursor-pointer shrink-0 ${tbBtnClass}`}
          >
            <Plus className="w-4 h-4" />
          </button>

          <div className={`h-4 w-px mx-0.5 shrink-0 ${tbDividerClass}`} />

          {/* 2. Selection Tool / Razor Blade Toggle + Dropdown */}
          <div className="relative flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                const nextMode = toolMode === 'razor' ? 'select' : 'razor';
                onToolModeChange?.(nextMode);
                if (nextMode === 'select') setRazorHoverSec(null);
                setIsToolDropdownOpen(false);
                setIsSmartToolsOpen(false);
                setShowMarkersPopover(false);
                setShowBeatGridPopover(false);
                setShowEditPilotPopover(false);
              }}
              aria-pressed={toolMode === 'razor'}
              aria-label={
                toolMode === 'select'
                  ? language === 'en'
                    ? 'Enable Razor Blade Cut Mode (B)'
                    : 'Bật Dao cắt Clip (Phím B)'
                  : language === 'en'
                  ? 'Turn Off Razor Blade Cut Mode (A / Esc)'
                  : 'Tắt Dao cắt Clip để quay về Chọn (Phím A / Esc)'
              }
              title={
                toolMode === 'select'
                  ? language === 'en'
                    ? 'Click to enable Razor Cut (B)'
                    : 'Bấm để bật Dao cắt (Phím B)'
                  : language === 'en'
                  ? 'Razor Cut Active — Click to turn off (A / Esc)'
                  : 'Đang bật Dao cắt — Bấm để tắt (Phím A / Esc)'
              }
              className={`flex items-center justify-center p-1.5 rounded-l transition-colors cursor-pointer ${
                toolMode === 'razor'
                  ? 'bg-[#00CAE0]/20 text-[#00CAE0] ring-1 ring-[#00CAE0]/50'
                  : tbBtnClass
              }`}
            >
              {toolMode === 'select' ? (
                <MousePointer className="w-4 h-4" />
              ) : (
                <Scissors className="w-4 h-4 text-[#00CAE0]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsToolDropdownOpen((v) => !v);
                setIsSmartToolsOpen(false);
                setShowMarkersPopover(false);
                setShowBeatGridPopover(false);
                setShowEditPilotPopover(false);
              }}
              aria-haspopup="menu"
              aria-expanded={isToolDropdownOpen}
              aria-label={language === 'en' ? 'Choose pointer tool' : 'Chọn công cụ con trỏ'}
              title={language === 'en' ? 'Choose pointer tool (A / B)' : 'Chọn công cụ con trỏ (A / B)'}
              className={`flex items-center justify-center px-0.5 py-1.5 rounded-r transition-colors cursor-pointer ${
                toolMode === 'razor'
                  ? 'bg-[#00CAE0]/15 text-[#00CAE0]'
                  : tbBtnClass
              }`}
            >
              <ChevronDown className="w-2.5 h-2.5 text-[#9CA3AF]" />
            </button>
            {isToolDropdownOpen && (
              <div
                role="menu"
                aria-label={language === 'en' ? 'Timeline Pointer Tools' : 'Chọn công cụ con trỏ'}
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute left-0 top-full mt-1.5 z-50 w-36 rounded shadow-2xl py-1 text-xs backdrop-blur-md border ${
                  isLight
                    ? 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#181920] border-[#2D303B] text-[#E5E7EB]'
                }`}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToolModeChange?.('select');
                    setIsToolDropdownOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 cursor-pointer text-left ${
                    toolMode === 'select'
                      ? 'text-[#00CAE0] font-semibold bg-[#00CAE0]/10'
                      : isLight
                      ? 'hover:bg-[#F1F5F9]'
                      : 'hover:bg-[#252832]'
                  }`}
                >
                  <MousePointer className="w-3.5 h-3.5" />
                  <span>{language === 'en' ? 'Select (A)' : 'Chọn (A)'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onToolModeChange?.('razor');
                    setIsToolDropdownOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 cursor-pointer text-left ${
                    toolMode === 'razor'
                      ? 'text-[#00CAE0] font-semibold bg-[#00CAE0]/10'
                      : isLight
                      ? 'hover:bg-[#F1F5F9]'
                      : 'hover:bg-[#252832]'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>{language === 'en' ? 'Razor (B)' : 'Dao cắt (B)'}</span>
                </button>
              </div>
            )}
          </div>

          <div className={`h-4 w-px mx-0.5 shrink-0 ${tbDividerClass}`} />

          {/* 3. Undo / Redo */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label={language === 'en' ? 'Undo (Ctrl+Z)' : 'Hoàn tác (Ctrl+Z)'}
              title={language === 'en' ? 'Undo (Ctrl+Z)' : 'Hoàn tác (Ctrl+Z)'}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                canUndo ? tbBtnClass : isLight ? 'text-[#CBD5E1] cursor-not-allowed' : 'text-[#4B5563] cursor-not-allowed'
              }`}
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label={language === 'en' ? 'Redo (Ctrl+Shift+Z)' : 'Làm lại (Ctrl+Shift+Z)'}
              title={language === 'en' ? 'Redo (Ctrl+Shift+Z)' : 'Làm lại (Ctrl+Shift+Z)'}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                canRedo ? tbBtnClass : isLight ? 'text-[#CBD5E1] cursor-not-allowed' : 'text-[#4B5563] cursor-not-allowed'
              }`}
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* 4. Split Clip at Playhead ][ */}
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            aria-label={language === 'en' ? 'Split at Playhead (Ctrl+B)' : 'Tách đôi clip tại Playhead (Ctrl+B)'}
            title={language === 'en' ? 'Split at Playhead (Ctrl+B)' : 'Tách đôi clip tại Playhead (Ctrl+B)'}
            className={`p-1.5 rounded transition-colors cursor-pointer shrink-0 ${tbBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 5H10V19H7" />
              <path d="M17 5H14V19H17" />
            </svg>
          </button>

          {/* 5. Delete Left (Trim Start to Playhead) ╎] */}
          <button
            type="button"
            onClick={onTrimStartToPlayhead}
            aria-label={language === 'en' ? 'Trim Start to Playhead (Q)' : 'Xóa clip bên trái vạch Playhead (Phím Q)'}
            title={language === 'en' ? 'Delete Left / Trim Start to Playhead (Q)' : 'Xóa clip bên trái vạch Playhead (Phím Q)'}
            className={`p-1.5 rounded transition-colors cursor-pointer shrink-0 ${tbBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 5H10V19H7" strokeDasharray="2 2" strokeOpacity="0.4" />
              <path d="M17 5H14V19H17" />
            </svg>
          </button>

          {/* 6. Delete Right (Trim End to Playhead) [╎ */}
          <button
            type="button"
            onClick={onTrimEndToPlayhead}
            aria-label={language === 'en' ? 'Trim End to Playhead (W)' : 'Xóa clip bên phải vạch Playhead (Phím W)'}
            title={language === 'en' ? 'Delete Right / Trim End to Playhead (W)' : 'Xóa clip bên phải vạch Playhead (Phím W)'}
            className={`p-1.5 rounded transition-colors cursor-pointer shrink-0 ${tbBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 5H10V19H7" />
              <path d="M17 5H14V19H17" strokeDasharray="2 2" strokeOpacity="0.4" />
            </svg>
          </button>

          {/* 7. Trash / Delete Selected */}
          <button
            type="button"
            onClick={() => onDeleteSelected()}
            aria-label={language === 'en' ? 'Delete Selected Clip (Del)' : 'Xóa clip đang chọn (Phím Delete)'}
            title={language === 'en' ? 'Delete Selected Clip (Del / Backspace)' : 'Xóa clip đang chọn (Phím Delete)'}
            className={`p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
              selectedClipId || selectedClipIds.length > 0
                ? 'text-rose-500 hover:bg-rose-500/20'
                : isLight
                ? 'text-[#64748B] hover:text-rose-500 hover:bg-rose-50'
                : 'text-[#9CA3AF] hover:text-rose-400 hover:bg-rose-500/10'
            }`}
          >
            <Trash2 className="w-4 h-4" />
          </button>

          {/* 8. Marker + Prev/Next Marker ([ / ]) */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={markers.length === 0}
              onClick={() => handleJumpMarker('prev')}
              aria-label={language === 'en' ? 'Previous Marker ([)' : 'Nhảy về dấu mốc trước ([)'}
              title={language === 'en' ? 'Previous Marker ([)' : 'Nhảy về Dấu mốc trước (Phím [)'}
              className={`px-1 py-1 rounded text-[10px] font-mono font-bold transition-colors disabled:opacity-35 cursor-pointer ${tbSubBtnClass}`}
            >
              [
            </button>
            <button
              type="button"
              onClick={() => onAddMarker?.()}
              aria-label={language === 'en' ? 'Add Marker (M)' : 'Cắm cờ đánh dấu nhịp (M)'}
              title={language === 'en' ? 'Add Marker (M)' : 'Cắm cờ đánh dấu nhịp (Phím M)'}
              className={`p-1.5 hover:text-amber-500 rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 21L5 15V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v11L12 21z" />
              </svg>
            </button>
            <button
              type="button"
              disabled={markers.length === 0}
              onClick={() => handleJumpMarker('next')}
              aria-label={language === 'en' ? 'Next Marker (])' : 'Nhảy tới dấu mốc kế tiếp (])'}
              title={language === 'en' ? 'Next Marker (])' : 'Nhảy tới Dấu mốc kế tiếp (Phím ])'}
              className={`px-1 py-1 rounded text-[10px] font-mono font-bold transition-colors disabled:opacity-35 cursor-pointer ${tbSubBtnClass}`}
            >
              ]
            </button>
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => {
                  setShowMarkersPopover((p) => !p);
                  setShowBeatGridPopover(false);
                  setIsToolDropdownOpen(false);
                  setIsSmartToolsOpen(false);
                  setShowEditPilotPopover(false);
                }}
                aria-haspopup="dialog"
                aria-expanded={showMarkersPopover}
                aria-label={language === 'en' ? `Markers and Chapters (${markers.length})` : `Danh sách dấu mốc và chương (${markers.length})`}
                title={language === 'en' ? 'Markers & YouTube Chapters' : 'Danh sách Dấu mốc & Chương YouTube'}
                className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold border cursor-pointer ${
                  showMarkersPopover
                    ? isLight
                      ? 'bg-amber-100 border-amber-500 text-amber-800'
                      : 'bg-amber-400/20 border-amber-400 text-amber-300'
                    : isLight
                    ? 'border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                    : 'border-[#2E303A] text-[#9CA3AF] hover:text-white'
                }`}
              >
                Ch({markers.length})
              </button>
              {showMarkersPopover && (
                <div
                  role="dialog"
                  aria-label={language === 'en' ? 'Markers & Chapters' : 'Dấu mốc & Chương YouTube'}
                  onMouseDown={(e) => e.stopPropagation()}
                  className={`absolute top-7 left-0 z-50 w-64 p-2.5 border rounded-md shadow-2xl text-[11px] space-y-2 ${
                    isLight
                      ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#1C1E26] border-[#343846] text-[#E4E4E7]'
                  }`}
                >
                  <div className={`flex items-center justify-between border-b pb-1.5 ${
                    isLight ? 'border-[#E2E8F0]' : 'border-[#2B2F3C]'
                  }`}>
                    <span className={`font-bold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                      {language === 'en' ? 'Markers & Chapters' : 'Dấu mốc & Chương YouTube'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const txt = exportMarkersToYouTubeChapters(markers, clips);
                        navigator.clipboard?.writeText(txt).catch(() => {});
                        setChaptersCopied(true);
                        window.setTimeout(() => setChaptersCopied(false), 1800);
                      }}
                      aria-label={language === 'en' ? 'Copy Chapters to Clipboard' : 'Sao chép danh sách Chapters'}
                      className="px-2 py-0.5 rounded bg-[#00CAE0] text-[#071013] font-bold text-[9.5px] cursor-pointer"
                    >
                      {chaptersCopied ? 'Copied ✓' : language === 'en' ? 'Copy Chapters' : 'Chép Chapters'}
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {markers.length === 0 ? (
                      <div className={`text-[10px] py-2 text-center ${isLight ? 'text-[#64748B]' : 'text-[#71717A]'}`}>
                        {language === 'en' ? 'Press M to add a timeline marker' : 'Chưa có dấu mốc — Nhấn phím M hoặc nút Cờ để gắn mốc'}
                      </div>
                    ) : (
                      [...markers]
                        .sort((a, b) => a.timeSec - b.timeSec)
                        .map((m) => (
                          <div
                            key={m.id}
                            className={`flex items-center justify-between gap-1.5 px-1.5 py-1 rounded ${
                              isLight ? 'bg-[#F8FAFC] hover:bg-[#F1F5F9]' : 'bg-[#14161D] hover:bg-[#232633]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onPlayheadChange(m.timeSec);
                                setShowMarkersPopover(false);
                              }}
                              className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <span style={{ backgroundColor: m.color }} className="w-2 h-2 rounded-full shrink-0" />
                              <span className={`font-mono text-[10px] shrink-0 ${isLight ? 'text-[#0E7490] font-semibold' : 'text-[#00CAE0]'}`}>
                                {formatTimecode(m.timeSec, 30).slice(3, 8)}
                              </span>
                              <span className={`truncate ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{m.label}</span>
                            </button>
                            {onDeleteMarker && (
                              <button
                                type="button"
                                onClick={() => onDeleteMarker(m.id)}
                                aria-label={language === 'en' ? `Delete marker ${m.label}` : `Xóa dấu mốc ${m.label}`}
                                title={language === 'en' ? 'Delete marker' : 'Xóa dấu mốc'}
                                className={`hover:text-rose-500 px-1 cursor-pointer ${isLight ? 'text-[#64748B]' : 'text-[#71717A]'}`}
                              >
                                ×
                              </button>
                            )}
                          </div>
                        ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Audio Beat Grid & Beat Snap Popover */}
            {onAutoBeats && (
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setShowBeatGridPopover((p) => !p);
                    setShowMarkersPopover(false);
                    setIsToolDropdownOpen(false);
                    setIsSmartToolsOpen(false);
                    setShowEditPilotPopover(false);
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={showBeatGridPopover}
                  aria-label={language === 'en' ? 'Audio Beat Grid & Snap' : 'Bắt nhịp Beat âm thanh & Khớp clip'}
                  title={language === 'en' ? 'Audio Beat Grid & Auto Snap' : 'Lưới nhịp Beat âm thanh & Khớp clip theo nhạc'}
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold border flex items-center gap-1 cursor-pointer ${
                    showBeatGridPopover || timelineBeatGrid.timestamps.length > 0
                      ? isLight
                        ? 'bg-amber-50 border-amber-500 text-amber-800'
                        : 'bg-amber-400/15 border-amber-400/80 text-amber-300'
                      : isLight
                      ? 'border-[#CBD5E1] text-[#475569] hover:text-[#0F172A]'
                      : 'border-[#2E303A] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  <Music2 className="w-3 h-3" />
                  <span>
                    {timelineBeatGrid.detectedBpm > 0
                      ? `${Math.round(timelineBeatGrid.detectedBpm)} BPM`
                      : timelineBeatGrid.timestamps.length > 0
                      ? `Beat(${timelineBeatGrid.timestamps.length})`
                      : 'Beat'}
                  </span>
                </button>
                {showBeatGridPopover && (
                  <div
                    role="dialog"
                    aria-label={language === 'en' ? 'Audio Beat Grid' : 'Lưới nhịp Beat âm thanh'}
                    onMouseDown={(e) => e.stopPropagation()}
                    className={`absolute top-7 left-0 z-50 w-64 p-2.5 border rounded-md shadow-2xl text-[11px] space-y-2 ${
                      isLight
                        ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                        : 'bg-[#1C1E26] border-[#343846] text-[#E4E4E7]'
                    }`}
                  >
                    <div className={`flex items-center justify-between border-b pb-1.5 ${
                      isLight ? 'border-[#E2E8F0]' : 'border-[#2B2F3C]'
                    }`}>
                      <span className={`font-bold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                        {language === 'en' ? 'Audio Beat Grid (PCM)' : 'Lưới Nhịp Beat Âm Thanh'}
                      </span>
                      {timelineBeatGrid.detectedBpm > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-mono font-bold text-[9.5px]">
                          {Math.round(timelineBeatGrid.detectedBpm)} BPM
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onAutoBeats('beat1');
                        }}
                        className="px-2 py-1.5 rounded bg-[#00CAE0]/15 border border-[#00CAE0]/60 text-[#00CAE0] font-semibold text-[10px] hover:bg-[#00CAE0]/25 cursor-pointer"
                      >
                        {language === 'en' ? '♪ Detect Beats' : '♪ Bắt nhịp chuẩn'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAutoBeats('beat2');
                        }}
                        className={`px-2 py-1.5 rounded border font-semibold text-[10px] cursor-pointer ${
                          isLight
                            ? 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                            : 'bg-[#252834] border-[#3A3F52] text-[#E4E4E7] hover:border-[#00CAE0]'
                        }`}
                      >
                        {language === 'en' ? '♪♪ Dense (1/2)' : '♪♪ Nhịp dày (1/2)'}
                      </button>
                    </div>

                    {onSnapClipsToBeats && (
                      <button
                        type="button"
                        disabled={timelineBeatGrid.timestamps.length === 0}
                        onClick={() => {
                          onSnapClipsToBeats(1);
                          setShowBeatGridPopover(false);
                        }}
                        className="w-full py-1.5 px-2 rounded bg-amber-400 text-[#0A0E12] font-bold text-[10.5px] disabled:opacity-40 cursor-pointer"
                      >
                        {language === 'en'
                          ? `⚡ Snap Clips to Beat Grid (${timelineBeatGrid.timestamps.length})`
                          : `⚡ Khớp các Clip vào Lưới Nhịp (${timelineBeatGrid.timestamps.length})`}
                      </button>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showBeatGridLines}
                          onChange={(e) => setShowBeatGridLines(e.target.checked)}
                          className="accent-amber-400"
                        />
                        <span>{language === 'en' ? 'Show Beat Grid Lines' : 'Hiện vạch nhịp trên rãnh'}</span>
                      </label>
                      {timelineBeatGrid.timestamps.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onAutoBeats('clear');
                            setShowBeatGridPopover(false);
                          }}
                          className="text-[10px] text-rose-400 hover:underline cursor-pointer"
                        >
                          {language === 'en' ? 'Clear' : 'Xóa nhịp'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 9. Crop & Zoom */}
          <button
            type="button"
            onClick={() => onQuickAiAction?.('crop')}
            aria-label={language === 'en' ? 'Crop & Zoom' : 'Cắt khung hình và thu phóng'}
            title={language === 'en' ? 'Crop & Zoom' : 'Cắt khung hình & Thu phóng (Crop)'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <Crop className="w-4 h-4" />
          </button>

          {/* 10. Mirror / Flip Horizontal */}
          <button
            type="button"
            onClick={() => onQuickFlipSelected()}
            aria-label={language === 'en' ? 'Mirror / Horizontal Flip' : 'Lật gương ngang Clip'}
            title={language === 'en' ? 'Mirror / Horizontal Flip' : 'Lật gương ngang Clip'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 5L4 16h6V5z" fill="currentColor" fillOpacity="0.25" />
              <path d="M14 5l6 16h-6V5z" fill="currentColor" fillOpacity="0.8" />
              <path d="M9 19a4 4 0 0 0 6 0" strokeDasharray="1.5 1.5" />
            </svg>
          </button>

          <div className={`h-4 w-px mx-0.5 shrink-0 ${tbDividerClass}`} />

          {/* 11. Smart Editing Direct Buttons */}
          <button
            type="button"
            onClick={() => (onOpenSceneSplitModal ? onOpenSceneSplitModal() : onOpenAiSceneSplit?.())}
            aria-label={language === 'en' ? 'Auto Scene Cut' : 'Tách cảnh tự động'}
            title={language === 'en' ? 'Auto Scene Cut AI' : 'Tách cảnh tự động AI'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <line x1="2" y1="9" x2="22" y2="9" />
              <circle cx="8" cy="15" r="1.5" />
              <circle cx="16" cy="15" r="1.5" />
              <path d="M9.5 13.5L14.5 16.5M14.5 13.5L9.5 16.5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onQuickAiAction?.('auto_cutout')}
            aria-label={language === 'en' ? 'Smart Cutout' : 'Tách nền thông minh'}
            title={language === 'en' ? 'AI Smart Cutout' : 'Tách nền thông minh AI'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 5H5v14h2" />
              <path d="M17 5h2v14h-2" />
              <path d="M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" />
              <path d="M8 17c0-2 2-3 4-3s4 1 4 3" />
              <path d="M18 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2z" fill="#00CAE0" stroke="none" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onQuickAiAction?.('retouch')}
            aria-label={language === 'en' ? 'Magic Retouch' : 'Bút làm đẹp & Phục hồi'}
            title={language === 'en' ? 'AI Magic Retouch' : 'Bút làm đẹp & Phục hồi AI'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 3l5 5-9 9H7v-5L16 3z" />
              <path d="M4 20l2-2" />
              <path d="M4 6l1 1.5L6.5 8 5 8.5 4 10 3.5 8.5 2 8l1.5-.5L4 6z" fill="#00CAE0" stroke="none" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onQuickAiAction?.('canvas')}
            aria-label={language === 'en' ? 'Canvas & Aspect Format' : 'Định dạng khung hình Canvas'}
            title={language === 'en' ? 'Canvas & Aspect Format' : 'Định dạng khung hình Canvas'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="4" width="16" height="16" rx="2" />
              <path d="M4 4h8v16H4z" fill="currentColor" fillOpacity="0.4" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onQuickAiAction?.('enhance')}
            aria-label={language === 'en' ? 'Face Retouch' : 'Làm mịn da mặt'}
            title={language === 'en' ? 'Face Retouch' : 'Làm mịn da mặt'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="10" cy="8" r="3.5" />
              <path d="M3 19c0-3 3-5 7-5s7 2 7 5" />
              <path d="M19 6l.8 1.6 1.7.8-1.7.8-.8 1.6-.8-1.6-1.7-.8 1.7-.8.8-1.6z" fill="#00CAE0" stroke="none" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => onQuickAiAction?.('hd_upscale')}
            aria-label={language === 'en' ? 'HD Upscale 4K' : 'Nâng cấp độ nét siêu phân giải HD'}
            title={language === 'en' ? 'HD Upscale 4K' : 'Nâng cấp độ nét siêu phân giải HD'}
            className={`p-1 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <div className="flex items-center justify-center w-5 h-5 rounded border border-current text-[9px] font-black tracking-tighter">
              HD
            </div>
          </button>

          <button
            type="button"
            onClick={() => onQuickAiAction?.('noise_reduction')}
            aria-label={language === 'en' ? 'Audio Noise Reduction & Voice Enhance' : 'Khử nhiễu & Làm rõ giọng nói'}
            title={language === 'en' ? 'Audio Noise Reduction & Voice Enhance' : 'Khử nhiễu & Làm rõ giọng nói'}
            className={`p-1.5 hover:text-[#00C7B7] rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="4" width="14" height="12" rx="2" />
              <polygon points="6 7 11 10 6 13" fill="currentColor" fillOpacity="0.4" />
              <path d="M18 7a3 3 0 0 1 0 6" />
              <path d="M21 5a6 6 0 0 1 0 10" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => (onRemoveDeadAirSilence ? onRemoveDeadAirSilence() : onQuickAiAction?.('voice_clean'))}
            aria-label={language === 'en' ? 'Strip Silence / Dead Air' : 'Tự động cắt bỏ khoảng lặng'}
            title={language === 'en' ? 'Strip Silence / Dead Air' : 'Tự động cắt bỏ khoảng lặng'}
            className={`p-1.5 hover:text-emerald-500 rounded transition-colors cursor-pointer shrink-0 ${tbSubBtnClass}`}
          >
            <Activity className="w-4 h-4" />
          </button>

          {/* More Smart Tools chevron */}
          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setIsSmartToolsOpen((v) => !v);
                setIsToolDropdownOpen(false);
                setShowMarkersPopover(false);
                setShowBeatGridPopover(false);
                setShowEditPilotPopover(false);
              }}
              aria-haspopup="menu"
              aria-expanded={isSmartToolsOpen}
              aria-label={language === 'en' ? 'More Smart Editing Tools' : 'Xem thêm công cụ chỉnh sửa'}
              title={language === 'en' ? 'More AI & Smart Editing Tools' : 'Xem toàn bộ công cụ AI & Tiện ích'}
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                isSmartToolsOpen
                  ? 'bg-[#00CAE0]/20 text-[#00CAE0]'
                  : tbSubBtnClass
              }`}
            >
              <ChevronDown className="w-3.5 h-3.5 -rotate-90" />
            </button>

            {isSmartToolsOpen && (
              <div
                role="menu"
                aria-label={language === 'en' ? 'Smart Editing Tools Menu' : 'Menu công cụ tiện ích'}
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute left-0 top-full mt-1.5 z-50 w-64 rounded-lg shadow-2xl py-1 text-xs backdrop-blur-md border divide-y ${
                  isLight
                    ? 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] divide-[#E2E8F0]'
                    : 'bg-[#181920] border-[#2D303B] text-[#E5E7EB] divide-[#262832]'
                }`}
              >
                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSmartToolsOpen(false);
                      onOpenSceneSplitModal ? onOpenSceneSplitModal() : onOpenAiSceneSplit?.();
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                    }`}
                  >
                    <Film className="w-4 h-4 text-[#00CAE0] shrink-0" />
                    <div>
                      <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{language === 'en' ? 'Auto Scene Cut' : 'Tách cảnh tự động AI'}</div>
                      <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Detects transitions and cuts video' : 'Tự động phát hiện chuyển cảnh và cắt clip'}</div>
                    </div>
                  </button>

                  {onRemoveDeadAirSilence && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsSmartToolsOpen(false);
                        onRemoveDeadAirSilence();
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors ${
                        isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                      }`}
                    >
                      <Activity className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{language === 'en' ? 'Strip Silence & Dead-Air' : 'Cắt khoảng lặng & Tạp âm'}</div>
                        <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Removes pauses and compacts clips' : 'Tự động xóa khoảng lặng và dồn sát cảnh'}</div>
                      </div>
                    </button>
                  )}

                  {onSyncClipsToBeats && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsSmartToolsOpen(false);
                        onSyncClipsToBeats();
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors ${
                        isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                      }`}
                    >
                      <Music2 className="w-4 h-4 text-amber-500 shrink-0" />
                      <div>
                        <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{language === 'en' ? 'Auto-Beat Sync' : 'Khớp nhịp nhạc (Beat Sync)'}</div>
                        <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Snaps video cuts to musical beat' : 'Canh điểm cắt chuẩn xác theo phách nhạc'}</div>
                      </div>
                    </button>
                  )}
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSmartToolsOpen(false);
                      onQuickAiAction?.('auto_cutout');
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                    }`}
                  >
                    <UserCheck className="w-4 h-4 text-sky-500 shrink-0" />
                    <div>
                      <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{language === 'en' ? 'AI Auto Cutout' : 'Tách nền người AI'}</div>
                      <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Removes background without green screen' : 'Xóa phông nền không cần màn xanh'}</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSmartToolsOpen(false);
                      onQuickAiAction?.('noise_reduction');
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                    }`}
                  >
                    <Volume2 className="w-4 h-4 text-indigo-500 shrink-0" />
                    <div>
                      <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{language === 'en' ? 'Voice Noise Reduction' : 'Khử tiếng ồn âm thanh'}</div>
                      <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Cleans fan noise, wind, and hiss' : 'Lọc tạp âm quạt, tiếng rè và tiếng gió'}</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsSmartToolsOpen(false);
                      onQuickAiAction?.('retouch');
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors ${
                      isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                    }`}
                  >
                    <UserCheck className="w-4 h-4 text-pink-500 shrink-0" />
                    <div>
                      <div className={`font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>{language === 'en' ? 'Face Retouch & Enhance' : 'Làm đẹp & Mịn da mặt'}</div>
                      <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Smooth skin and brighten face' : 'Tự động sáng da và nét chân dung'}</div>
                    </div>
                  </button>
                </div>

                {onCloseAllGapsOnTrack && (
                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="concat-close-all-gaps-btn"
                      onClick={() => {
                        setIsSmartToolsOpen(false);
                        onCloseAllGapsOnTrack(0);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer transition-colors text-[#00C7B7] ${
                        isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222530]'
                      }`}
                    >
                      <Layers className="w-4 h-4 shrink-0" />
                      <div>
                        <div className="font-semibold">{language === 'en' ? 'Concat All Gaps (Main Track)' : 'Ghép khít toàn bộ (Concat V1)'}</div>
                        <div className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>{language === 'en' ? 'Closes all empty spaces between clips' : 'Dồn sát tất cả clip trên trục chính'}</div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* In / Out Markers Controls */}
          <div className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 shrink-0 border ${
            isLight
              ? 'bg-[#F1F5F9] border-[#CBD5E1]'
              : 'bg-[#1C1D22] border-[#2A2C34]'
          }`}>
            <button
              type="button"
              onClick={onSetMarkIn}
              aria-pressed={markInSec !== null}
              aria-label={language === 'en' ? 'Set In Point (I)' : 'Đặt điểm vào In (Phím I)'}
              title={language === 'en' ? 'Set In Point (Shortcut: I)' : 'Đặt điểm vào In (Phím I)'}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                markInSec !== null
                  ? 'bg-[#00CAE0]/25 text-[#00CAE0] border border-[#00CAE0]/40'
                  : isLight
                  ? 'text-[#64748B] hover:text-[#0F172A]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              [I{markInSec !== null ? `:${markInSec.toFixed(1)}s` : ''}
            </button>
            <button
              type="button"
              onClick={onSetMarkOut}
              aria-pressed={markOutSec !== null}
              aria-label={language === 'en' ? 'Set Out Point (O)' : 'Đặt điểm ra Out (Phím O)'}
              title={language === 'en' ? 'Set Out Point (Shortcut: O)' : 'Đặt điểm ra Out (Phím O)'}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                markOutSec !== null
                  ? 'bg-amber-400/25 text-amber-500 border border-amber-400/40'
                  : isLight
                  ? 'text-[#64748B] hover:text-[#0F172A]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              {markOutSec !== null ? `${markOutSec.toFixed(1)}s:` : ''}O]
            </button>

            {(markInSec !== null || markOutSec !== null) && (
              <>
                <button
                  type="button"
                  onClick={onToggleLoopRange}
                  aria-pressed={loopRangeEnabled}
                  aria-label={language === 'en' ? 'Loop playback between In and Out points' : 'Phát lặp trong vùng In-Out'}
                  title={language === 'en' ? 'Loop playback between In/Out' : 'Phát lặp trong vùng [In-Out]'}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    loopRangeEnabled
                      ? 'bg-[#00CAE0] text-black font-bold'
                      : isLight
                      ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0]'
                      : 'text-[#D4D4D8] hover:text-white hover:bg-[#252830]'
                  }`}
                >
                  Loop
                </button>
                <button
                  type="button"
                  onClick={() => onRippleTrimRange?.('ripple_delete_inside')}
                  aria-label={language === 'en' ? 'Ripple delete In to Out range' : 'Xóa vùng In-Out và khép khoảng trống'}
                  title={language === 'en' ? 'Delete [In..Out] and close gap' : 'Xóa vùng [In..Out] và khép khoảng trống'}
                  className="px-1.5 py-0.5 rounded text-rose-500 hover:bg-rose-500/20 text-[10px] font-semibold cursor-pointer"
                >
                  {language === 'en' ? 'Cut I/O' : 'Xóa I/O'}
                </button>
                <button
                  type="button"
                  onClick={onClearMarkInOut}
                  aria-label={language === 'en' ? 'Clear In and Out markers' : 'Xóa đánh dấu In/Out'}
                  title={language === 'en' ? 'Clear In/Out markers' : 'Xóa đánh dấu In/Out'}
                  className={`px-1 py-0.5 text-[10px] cursor-pointer ${
                    isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#6B7280] hover:text-white'
                  }`}
                >
                  ✕
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right Timeline Controls (Multi-select status, Mic, Magnet P, Snap N, Link, dB Meter, Zoom) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {effectiveSelectedIds.length > 1 && (
            <span className="px-2 py-0.5 rounded bg-[#00CAE0]/15 border border-[#00CAE0]/30 text-[11px] font-mono tabular-nums font-bold text-[#00CAE0] whitespace-nowrap">
              {language === 'en' ? `${effectiveSelectedIds.length} clips selected` : `Đã chọn ${effectiveSelectedIds.length} clip`}
            </span>
          )}

          {onStartVoiceover && (
            <button
              type="button"
              onClick={onStartVoiceover}
              aria-pressed={isRecordingVoiceover}
              aria-label={
                isRecordingVoiceover
                  ? language === 'en'
                    ? 'Stop Voiceover Recording'
                    : 'Dừng thu âm lồng tiếng'
                  : language === 'en'
                  ? 'Record Voiceover'
                  : 'Thu âm lồng tiếng trực tiếp'
              }
              title={
                isRecordingVoiceover
                  ? language === 'en'
                    ? 'Stop Voiceover Recording'
                    : 'Dừng thu âm lồng tiếng'
                  : language === 'en'
                  ? 'Record Voiceover'
                  : 'Thu âm lồng tiếng trực tiếp'
              }
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                isRecordingVoiceover
                  ? 'bg-red-500/20 text-red-400 animate-pulse ring-1 ring-red-500/50'
                  : tbSubBtnClass
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Magnet / Ripple Editing Mode (P) */}
          <button
            type="button"
            onClick={onToggleSnap}
            aria-pressed={snapEnabled}
            aria-label={language === 'en' ? 'Main track magnet (P)' : 'Bật/tắt nam châm trục chính (P)'}
            title={language === 'en' ? 'Main track magnet (Ripple Auto-snap - P)' : 'Nam châm trục chính (Tự động khít cảnh - Phím P)'}
            className={`px-1.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1 transition-all cursor-pointer ${
              snapEnabled
                ? 'text-[#00CAE0] bg-[#00CAE0]/15 border-[#00CAE0]/40 shadow-xs'
                : isLight
                ? 'text-[#475569] bg-[#F1F5F9] border-[#CBD5E1] hover:text-[#0F172A]'
                : 'text-[#9CA3AF] bg-[#1C1D22] border-[#2A2C34] hover:text-white hover:border-[#383C48]'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>

          {/* Edge Snapping (N) */}
          <button
            type="button"
            onClick={onToggleAutoSnapEdge}
            aria-pressed={autoSnapEdge}
            aria-label={language === 'en' ? 'Auto-snapping clip edges (N)' : 'Bật/tắt bắt dính mép clip (N)'}
            title={language === 'en' ? 'Auto-snapping clip edges (N)' : 'Tự động bắt dính mép clip (Phím N)'}
            className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold transition-all cursor-pointer ${
              autoSnapEdge
                ? 'text-[#00CAE0] bg-[#00CAE0]/15 border-[#00CAE0]/40 shadow-xs'
                : isLight
                ? 'text-[#475569] bg-[#F1F5F9] border-[#CBD5E1] hover:text-[#0F172A]'
                : 'text-[#9CA3AF] bg-[#1C1D22] border-[#2A2C34] hover:text-white hover:border-[#383C48]'
            }`}
          >
            N
          </button>

          {/* Audio/Video Link */}
          <button
            type="button"
            onClick={onToggleAudioLink}
            aria-pressed={audioLinked}
            aria-label={audioLinked ? (language === 'en' ? 'Unlink Video and Audio' : 'Tắt liên kết Video và Audio') : (language === 'en' ? 'Link Video and Audio' : 'Liên kết Video và Audio')}
            title={audioLinked ? (language === 'en' ? 'Linked Selection' : 'Đang liên kết Video & Audio') : (language === 'en' ? 'Unlinked Selection' : 'Đã tháo liên kết')}
            className={`p-1.5 rounded border transition-all cursor-pointer ${
              audioLinked
                ? 'text-[#00CAE0] bg-[#00CAE0]/15 border-[#00CAE0]/40'
                : isLight
                ? 'text-[#475569] bg-[#F1F5F9] border-[#CBD5E1] hover:text-[#0F172A]'
                : 'text-[#9CA3AF] bg-[#1C1D22] border-[#2A2C34] hover:text-white'
            }`}
          >
            {audioLinked ? <Link2 className="w-3.5 h-3.5" /> : <Unlink2 className="w-3.5 h-3.5" />}
          </button>

          {/* Live Decibel Audio Meter */}
          <div
            role="meter"
            aria-label={language === 'en' ? 'Audio output decibel meter' : 'Thước đo mức âm lượng đầu ra'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(Math.max(audioMeter.leftPct, audioMeter.rightPct))}
            title={language === 'en' ? 'Decibel Audio Meter (-60dB .. 0dB)' : 'Thước đo âm lượng Decibel (-60dB .. 0dB)'}
            className={`flex items-center gap-0.5 px-1.5 py-1 border rounded h-6 ${
              isLight
                ? 'bg-[#F1F5F9] border-[#CBD5E1]'
                : 'bg-[#121317] border-[#2A2C34]'
            }`}
          >
            <div
              style={{
                height: `${isPlaying ? Math.max(12, audioMeter.leftPct) : 10}%`,
              }}
              className={`w-1 rounded-xs transition-all duration-75 ${
                audioMeter.leftPct > 90 ? 'bg-red-400' : 'bg-[#00CAE0]'
              }`}
            />
            <div
              style={{
                height: `${isPlaying ? Math.max(10, audioMeter.rightPct) : 8}%`,
              }}
              className={`w-1 rounded-xs transition-all duration-75 ${
                audioMeter.rightPct > 90 ? 'bg-red-400' : 'bg-[#00CAE0]'
              }`}
            />
          </div>

          <div className={`h-4 w-px mx-0.5 ${tbDividerClass}`} />

          {/* Layer Height Zoom Controls */}
          <div
            data-testid="layer-height-controls"
            className={`flex items-center gap-0.5 border rounded px-1 py-0.5 ${
              isLight
                ? 'bg-[#F1F5F9] border-[#CBD5E1]'
                : 'bg-[#1C1D22] border-[#2A2C34]'
            }`}
          >
            <button
              type="button"
              onClick={() => adjustGlobalTrackHeightScale('out')}
              disabled={trackHeightScale <= MIN_TRACK_HEIGHT_SCALE && Object.keys(customTrackHeights).length === 0}
              aria-label={language === 'en' ? 'Shrink layer height' : 'Thu nhỏ chiều cao tầng'}
              title={
                language === 'en'
                  ? 'Shrink Layer Height (Alt+Shift+Wheel)'
                  : 'Thu nhỏ chiều cao Layer (Alt+Shift+Cuộn)'
              }
              className={`px-1 py-0.5 text-[10px] font-mono font-bold rounded cursor-pointer disabled:opacity-35 transition-colors ${
                isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              ↕−
            </button>
            <button
              type="button"
              onClick={resetAllTrackHeights}
              aria-label={language === 'en' ? 'Reset layer height to 100%' : 'Đặt lại chiều cao tầng về 100%'}
              title={
                language === 'en'
                  ? 'Reset Layer Height to 100% & expand all tracks'
                  : 'Đặt lại chiều cao Layer về 100% & mở rộng tất cả tầng'
              }
              className={`px-1 py-0.5 text-[9px] font-mono font-semibold rounded cursor-pointer transition-colors ${
                trackHeightScale !== DEFAULT_TRACK_HEIGHT_SCALE ||
                Object.keys(customTrackHeights).length > 0 ||
                Object.values(collapsedTracks).some(Boolean)
                  ? 'text-[#00CAE0] bg-[#00CAE0]/10'
                  : isLight
                  ? 'text-[#475569] hover:text-[#0F172A]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              {Math.round(trackHeightScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => adjustGlobalTrackHeightScale('in')}
              disabled={trackHeightScale >= MAX_TRACK_HEIGHT_SCALE && Object.keys(customTrackHeights).length === 0}
              aria-label={language === 'en' ? 'Expand layer height' : 'Phóng to chiều cao tầng'}
              title={
                language === 'en'
                  ? 'Expand Layer Height (Alt+Shift+Wheel)'
                  : 'Phóng to chiều cao Layer (Alt+Shift+Cuộn)'
              }
              className={`px-1 py-0.5 text-[10px] font-mono font-bold rounded cursor-pointer disabled:opacity-35 transition-colors ${
                isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              ↕+
            </button>
          </div>

          {/* Timeline Zoom Controls */}
          <div className={`flex items-center gap-1 border rounded px-1.5 py-0.5 ${
            isLight
              ? 'bg-[#F1F5F9] border-[#CBD5E1]'
              : 'bg-[#1C1D22] border-[#2A2C34]'
          }`}>
            <button
              type="button"
              onClick={() => applyTimelineZoomWithAnchor(stepTimelineZoom(latestPpsRef.current, 'out'))}
              aria-label={language === 'en' ? 'Zoom Out Timeline' : 'Thu nhỏ Timeline'}
              title={language === 'en' ? 'Zoom Out (Ctrl + -)' : 'Thu nhỏ Timeline (Ctrl + -)'}
              className={`p-1 cursor-pointer transition-colors ${
                isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={timelineZoomToSliderPercent(pixelsPerSecond)}
              onChange={(e) => {
                const sliderPct = Number(e.target.value);
                applyTimelineZoomWithAnchor(sliderPercentToTimelineZoom(sliderPct));
              }}
              title={
                language === 'en'
                  ? `Timeline Zoom (${Math.round(pixelsPerSecond)} px/s)`
                  : `Thu phóng Timeline (${Math.round(pixelsPerSecond)} px/s)`
              }
              aria-label={language === 'en' ? 'Timeline zoom slider' : 'Thanh phóng to thu nhỏ Timeline'}
              aria-valuetext={`${Math.round(pixelsPerSecond)} px/s`}
              className="w-24 sm:w-32 accent-[#00CAE0] cursor-pointer h-1.5"
            />
            <button
              type="button"
              onClick={() => applyTimelineZoomWithAnchor(stepTimelineZoom(latestPpsRef.current, 'in'))}
              aria-label={language === 'en' ? 'Zoom In Timeline' : 'Phóng to Timeline'}
              title={language === 'en' ? 'Zoom In (Ctrl + =)' : 'Phóng to Timeline (Ctrl + =)'}
              className={`p-1 cursor-pointer transition-colors ${
                isLight ? 'text-[#64748B] hover:text-[#0F172A]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleZoomToFit}
              aria-label={language === 'en' ? 'Zoom to Fit Timeline (Shift+Z)' : 'Thu phóng vừa khung Timeline (Shift+Z)'}
              title={language === 'en' ? 'Zoom to Fit Timeline (Shift+Z)' : 'Thu phóng vừa khung nhìn (Shift+Z)'}
              className={`px-1.5 py-0.5 text-[9.5px] font-mono font-semibold rounded cursor-pointer transition-colors ${
                isLight
                  ? 'text-[#475569] hover:text-[#0F766E] hover:bg-[#E2E8F0]'
                  : 'text-[#9CA3AF] hover:text-[#00CAE0] hover:bg-[#252830]'
              }`}
            >
              Fit
            </button>
            <div className={`h-3.5 w-px mx-0.5 ${tbDividerClass}`} />
            <div
              data-tdocut-pill="true"
              className={`flex items-center rounded border overflow-hidden ${
                isLight ? 'border-[#CBD5E1] bg-white' : 'border-[#2D303A]'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onShuffleRange();
                }}
                aria-label={language === 'en' ? 'Shuffle clips on Timeline' : 'Đảo ngẫu nhiên nhanh các clip trên Timeline'}
                title={
                  language === 'en'
                    ? 'Quickly shuffle clips on Timeline'
                    : 'Đảo ngẫu nhiên nhanh các clip trên Timeline'
                }
                className={`px-1.5 py-0.5 border-r cursor-pointer ${
                  isLight
                    ? 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] border-[#CBD5E1]'
                    : 'text-[#A1A1AA] hover:text-white border-[#2D303A]'
                }`}
              >
                <Shuffle className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEditPilotPopover((v) => !v);
                  setIsToolDropdownOpen(false);
                  setIsSmartToolsOpen(false);
                  setShowMarkersPopover(false);
                  setShowBeatGridPopover(false);
                }}
                aria-haspopup="dialog"
                aria-expanded={showEditPilotPopover}
                aria-label={language === 'en' ? 'Timeline automation functions' : 'Mở bảng chức năng tự động hóa Timeline'}
                title={language === 'en' ? 'Timeline Automation Functions' : 'Chức năng tự động hóa Timeline'}
                className={`px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                  showEditPilotPopover
                    ? isLight
                      ? 'bg-[#00CAE0]/20 text-[#0F766E]'
                      : 'bg-[#00CAE0]/20 text-[#00CAE0]'
                    : isLight
                    ? 'text-[#0F172A] hover:text-[#0F766E] hover:bg-[#F1F5F9]'
                    : 'text-[#E4E4E7] hover:text-[#00CAE0]'
                }`}
              >
                <span>{language === 'en' ? 'Functions' : 'Chức năng'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable Multi-Track Canvas (Full-area HTML5 Drag-and-Drop Fallback) */}
      <div
        ref={scrollContainerRef}
        data-timeline-scroll="true"
        onScroll={(e) => {
          const nextLeft = e.currentTarget.scrollLeft;
          if (scrollRafRef.current !== null || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
              setTimelineScrollLeft(nextLeft);
            }
            return;
          }
          scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            if (scrollContainerRef.current) {
              setTimelineScrollLeft(scrollContainerRef.current.scrollLeft);
            }
          });
        }}
        onMouseDown={handleMouseDownEmptyTrackArea}
        onDragEnter={(e) => {
          e.preventDefault();
          applySafeDropEffect(e);
          const activePayload = getActiveTimelineDragPayload();
          const fileHint = !activePayload ? inspectTransferFileHint(e) : undefined;
          setExternalDragStagedCategory(resolveExternalDropCategory(activePayload, fileHint));
        }}
        onDragOver={(e) => {
          const fileHint = !getActiveTimelineDragPayload() ? inspectTransferFileHint(e) : undefined;
          const resolvedTrackId = resolveExternalDropTrackId(e.clientY, null, fileHint);
          handleDragOverTrack(e, resolvedTrackId);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setExternalDropIndicator(null);
            setExternalDragStagedCategory(null);
            setDragOverSeamKey(null);
          }
        }}
        onDrop={(e) => {
          const parsedPayload = parseTimelineDragPayloadFromTransfer((mime) => e.dataTransfer.getData(mime));
          const activePayload = parsedPayload ?? getActiveTimelineDragPayload();
          const fileHint = !activePayload ? inspectTransferFileHint(e) : undefined;
          const resolvedTrackId = resolveExternalDropTrackId(e.clientY, activePayload, fileHint);
          handleDropOnTrack(e, resolvedTrackId);
        }}
        onMouseMove={(e) => {
          if (toolMode === 'razor') {
            setRazorHoverSec(clientXToSeconds(e.clientX));
          } else if (razorHoverSec !== null) {
            setRazorHoverSec(null);
          }
        }}
        onMouseLeave={() => {
          if (razorHoverSec !== null) setRazorHoverSec(null);
        }}
        onContextMenu={(e) => openEmptyTrackContextMenu(e)}
        className={`relative flex-1 overflow-x-auto overflow-y-auto ${
          isLight ? 'bg-[#F8FAFC]' : 'bg-[#131316]'
        } ${toolMode === 'razor' ? 'cursor-crosshair' : ''}`}
      >
        <div
          className="relative min-h-full flex flex-col"
          style={{ width: `${timelineWidthPx}px` }}
        >
          {/* Sticky Top-Left Ruler Corner (z-[45] top-level stacking context: strictly ABOVE playhead z-30 and sticky track headers z-40) */}
          <div
            data-ruler-corner="true"
            style={{ width: `${TRACK_HEADER_WIDTH}px`, height: `${RULER_HEIGHT_PX}px` }}
            onMouseDown={(e) => e.stopPropagation()}
            className={`sticky top-0 left-0 z-[45] flex items-center justify-between px-2.5 border-r border-b text-[10px] font-mono shrink-0 ${
              isLight
                ? 'bg-[#F1F5F9] border-[#CBD5E1] text-[#475569]'
                : 'bg-[#16161A] border-[#232329] text-[#71717A]'
            }`}
          >
            <span>{visibleTracks.length} LAYERS</span>
            <span>{clips.length} mục</span>
          </div>

          {/* Timecode Ruler + Markers (Phím M) — z-[25]: above selected clips (z-20), below playhead (z-30) */}
          <div
            onMouseDown={handlePointerDownRuler}
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              const container = scrollContainerRef.current;
              const startTouch = e.touches[0];
              if (container && startTouch.clientX - container.getBoundingClientRect().left < TRACK_HEADER_WIDTH) {
                return;
              }
              rulerTouchCleanupRef.current?.();
              setContextMenu(null);
              setEmptyContextMenu(null);
              playheadDragGrabOffsetPxRef.current = 0;
              playheadDragContainerRectRef.current = container ? container.getBoundingClientRect() : null;
              playheadDragSnapTargetsRef.current = buildTimelineSnapTargets(clips, new Set(), false);
              const startSec = clientXToSeconds(startTouch.clientX);
              playheadDragSkipZeroSnapRef.current = startSec <= 0.04;
              lastScrubBoundarySigRef.current = resolveScrubClipSignature(startSec);
              draggingPlayheadRef.current = true;
              liveDragPlayheadSecRef.current = startSec;
              lastReactScrubSyncMsRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
              scrubPlayheadRef.current(startTouch.clientX, snapActiveRef.current);
              const onTouchMove = (ev: TouchEvent) => {
                if (ev.touches.length === 1) {
                  if (ev.cancelable) ev.preventDefault();
                  scrubPlayheadRef.current(ev.touches[0].clientX, snapActiveRef.current);
                }
              };
              const cleanup = () => {
                window.removeEventListener('touchmove', onTouchMove);
                window.removeEventListener('touchend', onTouchEnd);
                window.removeEventListener('touchcancel', onTouchEnd);
                if (rulerTouchCleanupRef.current === cleanup) {
                  rulerTouchCleanupRef.current = null;
                }
              };
              const onTouchEnd = () => {
                cleanup();
                handlePointerUpRef.current();
              };
              rulerTouchCleanupRef.current = cleanup;
              window.addEventListener('touchmove', onTouchMove, { passive: false });
              window.addEventListener('touchend', onTouchEnd);
              window.addEventListener('touchcancel', onTouchEnd);
            }}
            data-track-ruler="true"
            style={{ marginTop: `-${RULER_HEIGHT_PX}px` }}
            className={`sticky top-0 z-[25] flex items-center h-6 shrink-0 border-b cursor-ew-resize ${
              isLight
                ? 'bg-[#F1F5F9] border-[#CBD5E1] text-[#475569]'
                : 'bg-[#16161A] border-[#232329] text-[#71717A]'
            }`}
          >
            {/* Spacer matching sticky top-left ruler corner */}
            <div
              style={{ width: `${TRACK_HEADER_WIDTH}px` }}
              className="h-full shrink-0 pointer-events-none"
            />

            <div
              style={{
                backgroundImage: isLight
                  ? `repeating-linear-gradient(to right, rgba(100,116,139,0.3) 0px, rgba(100,116,139,0.3) 1px, transparent 1px, transparent ${rulerConfig.minorStepPx}px)`
                  : `repeating-linear-gradient(to right, rgba(113,113,122,0.28) 0px, rgba(113,113,122,0.28) 1px, transparent 1px, transparent ${rulerConfig.minorStepPx}px)`,
                backgroundPosition: 'left bottom',
                backgroundSize: `100% 5px`,
                backgroundRepeat: 'repeat-x',
              }}
              className="relative flex-1 h-full"
            >
              {rulerConfig.ticks.map((tick) => (
                <div
                  key={tick.timeSec}
                  style={{ left: `${tick.timeSec * pixelsPerSecond}px` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                >
                  <span className={`pl-1 pt-0.5 text-[10px] font-mono whitespace-nowrap ${
                    isLight ? 'text-[#64748B]' : 'text-[#71717A]'
                  }`}>
                    | {tick.label}
                  </span>
                  <div className={`w-px h-2 ${isLight ? 'bg-[#94A3B8]' : 'bg-[#52525B]'}`} />
                </div>
              ))}

              {/* Marker Pins on Ruler */}
              {markers.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-ruler-marker="true"
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    onPlayheadChange(m.timeSec);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlayheadChange(m.timeSec);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onPlayheadChange(m.timeSec);
                    }
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onCycleMarkerColor?.(m.id);
                  }}
                  style={{ left: `${m.timeSec * pixelsPerSecond}px`, color: m.color }}
                  aria-label={`${m.label} (${m.timeSec.toFixed(1)}s)`}
                  title={`${m.label} (${m.timeSec.toFixed(1)}s) — Nhấp đúp để đổi màu cờ`}
                  className="absolute bottom-0 -translate-x-1/2 z-30 cursor-pointer"
                >
                  <Flag className="w-3 h-3 fill-current" />
                </button>
              ))}

              {/* In / Out Range Bracket Overlay on Ruler */}
              {(markInSec !== null || markOutSec !== null) && (
                <div
                  style={{
                    left: `${Math.max(0, markInSec ?? 0) * pixelsPerSecond}px`,
                    width: `${
                      Math.max(
                        0.2,
                        (markOutSec ?? Math.max((markInSec ?? 0) + 2, playheadSec)) -
                          (markInSec ?? 0)
                      ) * pixelsPerSecond
                    }px`,
                  }}
                  className="absolute top-0 bottom-0 bg-[#00CAE0]/20 border-x-2 border-[#00CAE0] pointer-events-none z-20 flex items-center justify-between px-1"
                >
                  <span className="text-[9px] font-mono font-bold text-[#00CAE0]">IN</span>
                  <span className="text-[9px] font-mono font-bold text-[#F59E0B]">OUT</span>
                </div>
              )}
            </div>
          </div>

          {/* Dynamic Multi-Layer Tracks (Track 0, custom tracks >= 4, and all non-empty tracks including Track 2 & Track 6 subtitles) */}
          <div className="pt-3 pb-8 space-y-1">
            {visibleTracks.map((track, rowPosition) => {
              const tIdx = track.index;
              const isMainVideo = tIdx === 0;
              const isOverlayTrack = tIdx === 3 || track.kind === 'overlay';
              const isCollapsed = Boolean(collapsedTracks[tIdx]);
              const rowHeightPx = computeTimelineTrackRowHeight(track, trackHeightScale, {
                collapsed: isCollapsed,
                isFloatingDragActive,
                customHeightPx: customTrackHeights[tIdx],
              });
              const isLocked = Boolean(trackLocks[tIdx]);
              const isHidden = Boolean(trackHidden[tIdx]);
              const isMuted = Boolean(trackMuted[tIdx]);
              const isSoloDimmed = soloTrackIdx !== null && soloTrackIdx !== tIdx;
              const isDropTarget =
                externalDropIndicator?.trackId === tIdx || dragHoverTrackId === tIdx;
              const trackClips = clips
                .filter((c) => c.trackIndex === tIdx)
                .sort((a, b) => a.startTime - b.startTime);
              const videoStackIdx = STACKED_VIDEO_TRACK_CANDIDATES.indexOf(tIdx);
              const audioStackIdx = STACKED_AUDIO_TRACK_CANDIDATES.indexOf(tIdx);
              const textStackIdx = STACKED_TEXT_TRACK_CANDIDATES.indexOf(tIdx);
              const trackShortBadge =
                tIdx === 0 || track.kind === 'video'
                  ? 'V1'
                  : track.kind === 'text'
                  ? tIdx === 2
                    ? 'T1'
                    : textStackIdx >= 0
                    ? `T${textStackIdx + 2}`
                    : `T${tIdx}`
                  : track.kind === 'audio'
                  ? tIdx === 1
                    ? 'A1'
                    : audioStackIdx >= 0
                    ? `A${audioStackIdx + 2}`
                    : `A${tIdx}`
                  : track.kind === 'overlay' || videoStackIdx >= 0
                  ? videoStackIdx >= 0
                    ? `V${videoStackIdx + 2}`
                    : `V${tIdx}`
                  : '▣';

              return (
                <div
                  key={track.id}
                  ref={(el) => {
                    trackRowRefs.current[tIdx] = el;
                  }}
                  data-track-index={tIdx}
                  data-track-height={rowHeightPx}
                  style={{ height: `${rowHeightPx}px` }}
                  onContextMenu={(e) => openEmptyTrackContextMenu(e, tIdx)}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDragOverTrack(e, tIdx);
                  }}
                  onDragOver={(e) => {
                    e.stopPropagation();
                    handleDragOverTrack(e, tIdx);
                  }}
                  onDragLeave={(e) => {
                    if (
                      !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                      externalDropIndicator?.trackId === tIdx
                    ) {
                      setExternalDropIndicator(null);
                    }
                  }}
                  onDrop={(e) => handleDropOnTrack(e, tIdx)}
                  className={`relative flex items-center transition-[background-color,box-shadow] duration-150 ${
                    isDropTarget
                      ? 'bg-[#00CAE0]/10 ring-1 ring-[#00CAE0]/60'
                      : isMainVideo
                      ? isLight
                        ? 'bg-[#FFFFFF] border-b border-[#E2E8F0]'
                        : 'bg-[#16161B]'
                      : isLight
                      ? 'bg-[#F8FAFC] border-b border-[#E2E8F0]'
                      : 'bg-[#141418]'
                  }`}
                >
                  {/* Sticky Left Track Header (z-40: strictly ABOVE playhead z-30, BELOW sticky ruler corner z-[45]) */}
                  <div
                    style={{ width: `${TRACK_HEADER_WIDTH}px` }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      toggleTrackCollapsed(tIdx);
                    }}
                    title={`${track.label} (${rowHeightPx}px) — Nhấp đúp để thu gọn/mở rộng hoặc kéo viền dưới`}
                    className={`sticky left-0 z-40 flex items-center justify-between px-1.5 h-full border-r shrink-0 ${
                      isLight
                        ? 'bg-[#F1F5F9] border-[#CBD5E1] text-[#475569]'
                        : 'bg-[#16161A] border-[#24242C] text-[#71717A]'
                    }`}
                  >
                    <div className={`flex-1 flex items-center gap-0.5 min-w-0 overflow-hidden ${isLight ? 'text-[#475569]' : 'text-[#71717A]'}`}>
                      {/* Track Type Badge (Click to toggle layer collapse/expand) */}
                      <button
                        type="button"
                        onClick={() => toggleTrackCollapsed(tIdx)}
                        aria-expanded={!isCollapsed}
                        aria-label={
                          isCollapsed
                            ? language === 'en'
                              ? `Expand track ${track.label}`
                              : `Mở rộng tầng ${track.label}`
                            : language === 'en'
                            ? `Collapse track ${track.label}`
                            : `Thu gọn tầng ${track.label}`
                        }
                        title={
                          isCollapsed
                            ? `Mở rộng tầng ${track.label}`
                            : `Thu gọn tầng ${track.label}`
                        }
                        className={`min-w-[18px] px-0.5 text-[9.5px] font-mono font-bold rounded cursor-pointer select-none transition-colors ${
                          isCollapsed
                            ? 'text-[#00CAE0] bg-[#00CAE0]/15'
                            : tIdx === 6
                            ? isLight
                              ? 'text-amber-700 hover:text-[#0F172A]'
                              : 'text-amber-300 hover:text-white'
                            : isLight
                            ? 'text-[#475569] hover:text-[#0F172A]'
                            : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {trackShortBadge}
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleTrackLock(tIdx)}
                        aria-pressed={isLocked}
                        aria-label={
                          isLocked
                            ? language === 'en'
                              ? `Unlock track ${track.label}`
                              : `Mở khóa tầng ${track.label}`
                            : language === 'en'
                            ? `Lock track ${track.label}`
                            : `Khóa tầng ${track.label}`
                        }
                        title={isLocked ? `Mở khóa ${track.label}` : `Khóa ${track.label}`}
                        className={`cursor-pointer p-0.5 ${isLight ? 'hover:text-[#0F172A]' : 'hover:text-white'}`}
                      >
                        {isLocked ? (
                          <Lock className="w-2.5 h-2.5 text-[#00CAE0]" />
                        ) : (
                          <Unlock className="w-2.5 h-2.5" />
                        )}
                      </button>

                      {track.kind !== 'audio' && (
                        <button
                          type="button"
                          onClick={() => onToggleTrackHidden(tIdx)}
                          aria-pressed={isHidden}
                          aria-label={
                            isHidden
                              ? language === 'en'
                                ? `Show track ${track.label}`
                                : `Hiện tầng ${track.label}`
                              : language === 'en'
                              ? `Hide track ${track.label}`
                              : `Ẩn tầng ${track.label}`
                          }
                          title={isHidden ? `Hiện ${track.label}` : `Ẩn ${track.label}`}
                          className={`cursor-pointer p-0.5 ${isLight ? 'hover:text-[#0F172A]' : 'hover:text-white'}`}
                        >
                          {isHidden ? (
                            <EyeOff className="w-2.5 h-2.5 text-[#F87171]" />
                          ) : (
                            <Eye className="w-2.5 h-2.5" />
                          )}
                        </button>
                      )}

                      {(track.kind === 'video' ||
                        track.kind === 'overlay' ||
                        track.kind === 'audio') && (
                        <>
                          <button
                            type="button"
                            onClick={() => onToggleTrackMuted(tIdx)}
                            aria-pressed={isMuted}
                            aria-label={
                              isMuted
                                ? language === 'en'
                                  ? `Unmute track ${track.label}`
                                  : `Bật tiếng tầng ${track.label}`
                                : language === 'en'
                                ? `Mute track ${track.label}`
                                : `Tắt tiếng tầng ${track.label}`
                            }
                            title={isMuted ? `Bật tiếng ${track.label}` : `Tắt tiếng ${track.label}`}
                            className={`cursor-pointer p-0.5 ${isLight ? 'hover:text-[#0F172A]' : 'hover:text-white'}`}
                          >
                            {isMuted ? (
                              <VolumeX className="w-2.5 h-2.5 text-[#F87171]" />
                            ) : (
                              <Volume2 className="w-2.5 h-2.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSoloTrackIdx(soloTrackIdx === tIdx ? null : tIdx)}
                            aria-pressed={soloTrackIdx === tIdx}
                            aria-label={
                              soloTrackIdx === tIdx
                                ? language === 'en'
                                  ? `Unsolo track ${track.label}`
                                  : `Tắt chế độ Solo tầng ${track.label}`
                                : language === 'en'
                                ? `Solo track ${track.label}`
                                : `Bật chế độ Solo tầng ${track.label}`
                            }
                            title={`Solo ${track.label} (Tập trung tầng này)`}
                            className={`px-1 rounded text-[8.5px] font-bold cursor-pointer ${
                              soloTrackIdx === tIdx
                                ? 'bg-amber-400 text-[#090B10]'
                                : isLight
                                ? 'text-[#64748B] hover:text-[#0F172A]'
                                : 'text-[#71717A] hover:text-white'
                            }`}
                          >
                            S
                          </button>
                        </>
                      )}

                      {/* One-click Select All Unlocked Clips on this Track */}
                      {trackClips.length > 0 && !isLocked && onSelectMultipleClips && (
                        <button
                          type="button"
                          onClick={() => onSelectMultipleClips(trackClips.map((c) => c.id))}
                          aria-label={
                            language === 'en'
                              ? `Select all ${trackClips.length} clips on ${track.label}`
                              : `Chọn tất cả ${trackClips.length} clip trên tầng ${track.label}`
                          }
                          title={
                            language === 'en'
                              ? `Select all ${trackClips.length} clips on this track`
                              : `Chọn toàn bộ ${trackClips.length} clip trên tầng này`
                          }
                          className="px-1 rounded text-[8.5px] font-mono tabular-nums font-bold text-[#00CAE0] bg-[#00CAE0]/10 hover:bg-[#00CAE0]/20 border border-[#00CAE0]/25 cursor-pointer shrink-0"
                        >
                          {trackClips.length}
                        </button>
                      )}

                      {/* Move Track Layer Up / Down buttons + Delete Custom Layer */}
                      {(onMoveTrackOrder || (tIdx >= 4 && onDeleteTrackLayer)) && (
                        <div className="flex items-center gap-0.5 ml-0.5">
                          {onMoveTrackOrder && (
                            <>
                              <button
                                type="button"
                                disabled={rowPosition === 0}
                                onClick={() => onMoveTrackOrder(tIdx, 'up')}
                                aria-label={language === 'en' ? `Move track ${track.label} up` : `Di chuyển tầng ${track.label} lên trên`}
                                title={language === 'en' ? 'Move this track up' : 'Di chuyển tầng Timeline này lên trên'}
                                className="hover:text-[#00CAE0] disabled:opacity-25 cursor-pointer"
                              >
                                <ChevronUp className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                disabled={rowPosition === visibleTracks.length - 1}
                                onClick={() => onMoveTrackOrder(tIdx, 'down')}
                                aria-label={language === 'en' ? `Move track ${track.label} down` : `Di chuyển tầng ${track.label} xuống dưới`}
                                title={language === 'en' ? 'Move this track down' : 'Di chuyển tầng Timeline này xuống dưới'}
                                className="hover:text-[#00CAE0] disabled:opacity-25 cursor-pointer"
                              >
                                <ChevronDown className="w-2.5 h-2.5" />
                              </button>
                            </>
                          )}
                          {tIdx >= 4 && onDeleteTrackLayer && (
                            <button
                              type="button"
                              onClick={() => onDeleteTrackLayer(tIdx)}
                              aria-label={language === 'en' ? `Delete track ${track.label}` : `Xóa tầng ${track.label}`}
                              title={language === 'en' ? `Delete track ${track.label} (Ctrl+Z to undo)` : `Xóa tầng ${track.label} (Có thể Ctrl+Z hoàn tác)`}
                              className="hover:text-[#F87171] text-[#71717A] ml-0.5 cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* "Ảnh bìa" button on Main Video Track (adapts when track is collapsed) */}
                    {isMainVideo && rowHeightPx >= 46 && (
                      <button
                        type="button"
                        onClick={onCaptureCover}
                        aria-label={language === 'en' ? 'Capture current frame as project cover' : 'Chụp khung hình hiện tại làm ảnh bìa dự án'}
                        title="Chụp khung hình hiện tại làm Ảnh bìa dự án & Tải về (.PNG)"
                        style={
                          coverDataUrl
                            ? {
                                backgroundImage: `url(${coverDataUrl})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }
                            : undefined
                        }
                        className={`ml-1.5 flex flex-col items-center justify-center w-8 h-11 border rounded-xs text-[8px] cursor-pointer overflow-hidden shrink-0 ${
                          isLight
                            ? 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#334155]'
                            : 'bg-[#25252D] hover:bg-[#2F2F3A] border-[#383844] text-[#D4D4D8]'
                        }`}
                      >
                        <div className={`flex flex-col items-center justify-center w-full h-full ${
                          coverDataUrl
                            ? 'bg-black/45 text-white'
                            : isLight
                            ? 'text-[#334155]'
                            : 'bg-black/30 text-[#D4D4D8]'
                        }`}>
                          <Edit3 className="w-2.5 h-2.5" />
                          <span className="leading-tight">{language === 'en' ? 'Cover' : 'Ảnh bìa'}</span>
                        </div>
                      </button>
                    )}

                    {/* Bottom Track Height Drag-Resize Handle */}
                    <div
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label={
                        language === 'en'
                          ? `Resize ${track.label} track height`
                          : `Điều chỉnh chiều cao tầng ${track.label}`
                      }
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        setResizingTrackHeight({
                          trackIndex: tIdx,
                          startY: e.clientY,
                          startHeight: rowHeightPx,
                        });
                      }}
                      title={
                        language === 'en'
                          ? `Drag to resize ${track.label} height`
                          : `Kéo để phóng to / thu nhỏ chiều cao ${track.label}`
                      }
                      className="absolute inset-x-0 bottom-0 h-1 cursor-ns-resize hover:bg-[#00CAE0]/70 transition-colors"
                    />
                  </div>

                  {/* Track Lane Body */}
                  <div className={`relative flex-1 h-full ${isSoloDimmed ? 'opacity-40' : ''}`}>
                    {/* Subtle Vertical Audio Beat Grid Lines across tracks */}
                    {showBeatGridLines && timelineBeatGrid.timestamps.length > 0 && (
                      <div className="absolute inset-0 pointer-events-none overflow-hidden z-[1]">
                        {timelineBeatGrid.timestamps.map((bTime, bIdx) => (
                          <div
                            key={`bg-${bIdx}`}
                            style={{ left: `${bTime * pixelsPerSecond}px` }}
                            className={`absolute top-0 bottom-0 w-px ${
                              isLight ? 'bg-amber-500/25' : 'bg-amber-400/20'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                    {/* Show diagonal hatch when track is Locked, Hidden, or when dragging a clip over the Overlay drop zone */}
                    {(isLocked || isHidden || (isOverlayTrack && isFloatingDragActive)) && (
                      <div
                        style={{
                          backgroundImage: isLight
                            ? 'repeating-linear-gradient(-45deg, rgba(15,23,42,0.06) 0px, rgba(15,23,42,0.06) 4px, rgba(15,23,42,0.02) 4px, rgba(15,23,42,0.02) 9px)'
                            : 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.065) 0px, rgba(255,255,255,0.065) 4px, rgba(0,0,0,0.16) 4px, rgba(0,0,0,0.16) 9px)',
                        }}
                        className={`absolute inset-y-0.5 left-0 right-0 pointer-events-none border-y ${
                          isLight ? 'border-slate-300/60' : 'border-white/[0.05]'
                        }`}
                      />
                    )}

                    {/* Insertion Slot Placeholder when dragging */}
                    {isFloatingDragActive &&
                      insertionSlot &&
                      insertionSlot.trackIndex === tIdx && (
                        <div
                          data-testid="timeline-insertion-slot"
                          data-slot-track={insertionSlot.trackIndex}
                          data-slot-start={insertionSlot.startTime}
                          data-slot-duration={insertionSlot.duration}
                          style={{
                            left: `${insertionSlot.startTime * pixelsPerSecond}px`,
                            width: `${Math.max(12, insertionSlot.duration * pixelsPerSecond)}px`,
                          }}
                          className={`absolute top-0.5 bottom-0.5 rounded-xs border shadow-inner pointer-events-none z-20 ${
                            isLight
                              ? 'bg-[#E2E8F0]/90 border-[#94A3B8]'
                              : 'bg-[#2B2C35]/90 border-[#525568]'
                          }`}
                        />
                      )}

                    {/* Base Timeline Origin Slot when Main Video Track is empty */}
                    {isMainVideo && trackClips.length === 0 && (
                      <div
                        data-testid="base-timeline-origin-slot"
                        className={`absolute inset-y-1.5 left-0 w-[480px] max-w-[92%] rounded border border-dashed flex items-center gap-2.5 px-3 pointer-events-none select-none ${
                          isLight
                            ? 'border-[#0891B2]/50 bg-[#ECFEFF]/80 text-[#0F172A]'
                            : 'border-[#00CAE0]/45 bg-[#00CAE0]/[0.06] text-[#E4E4E7]'
                        }`}
                      >
                        <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold shrink-0 ${
                          isLight
                            ? 'bg-[#0891B2]/15 border-[#0891B2]/40 text-[#0E7490]'
                            : 'bg-[#00CAE0]/20 border-[#00CAE0]/50 text-[#00CAE0]'
                        }`}>
                          {language === 'en' ? 'Origin 00:00' : 'Mốc gốc 00:00'}
                        </span>
                        <span className={`text-[11px] truncate ${
                          isLight ? 'text-[#475569]' : 'text-[#D4D4D8]'
                        }`}>
                          {language === 'en'
                            ? 'Empty Track 01 — Drag & drop video, image, or audio here, or click "+ Import"'
                            : 'Chưa có clip — Kéo thả video, ảnh hoặc âm thanh vào đây, hoặc bấm "+ Nhập"'}
                        </span>
                      </div>
                    )}

                    {/* Render Clips on this Track (Synchronized proportional zoom without CSS left lag) */}
                    {trackClips.map((clip, orderIdx) => {
                      const { leftPx, widthPx } = computeSynchronizedClipLayout(
                        clip,
                        pixelsPerSecond
                      );
                      const isSelected = isClipSelected(clip.id);
                      const isBeingFloated =
                        isFloatingDragActive &&
                        Boolean(dragSessionRef.current?.activeSelectedIds.includes(clip.id));

                      // Compute un-stretched 3px-pitch waveform bar slice for this clip
                      const totalWaveformBars = Math.max(8, Math.ceil(widthPx / 3));
                      const useVirtualizedWaveform = totalWaveformBars > 900;
                      const wfStartIdx = useVirtualizedWaveform
                        ? Math.max(
                            0,
                            Math.floor(
                              Math.max(
                                0,
                                timelineScrollLeft - leftPx - 800
                              ) / 3
                            )
                          )
                        : 0;
                      const wfEndIdx = useVirtualizedWaveform
                        ? Math.min(
                            totalWaveformBars,
                            Math.ceil(
                              Math.min(
                                widthPx,
                                timelineScrollLeft - leftPx + timelineViewportWidth + 1400
                              ) / 3
                            )
                          )
                        : totalWaveformBars;
                      const clipThumbSrc =
                        clip.thumbnailUrl ||
                        clip.thumbnailDataUrl ||
                        (clip.mediaKind === 'image' ? clip.mediaUrl : undefined);

                      // Slim Overlay / Text / Audio / Effect / Sticker Clip Rendering
                      if (!isMainVideo) {
                        const isTextOrSub =
                          track.kind === 'text' || Boolean(clip.subtitleText);
                        const isAudio = track.kind === 'audio';
                        const isFxClip =
                          Boolean(clip.visualEffect && clip.visualEffect !== 'none') &&
                          !clip.mediaUrl;
                        const isFilterClip =
                          Boolean(clip.filterPreset && clip.filterPreset !== 'none') &&
                          !clip.mediaUrl;
                        const bgClass = clip.stickerEmoji
                          ? 'bg-[#154252]'
                          : isFxClip
                          ? 'bg-[#1A3348]'
                          : isFilterClip
                          ? 'bg-[#164454]'
                          : isTextOrSub
                          ? 'bg-[#16364A]'
                          : isAudio
                          ? 'bg-[#154A58]'
                          : 'bg-[#125C64]';

                        return (
                          <div
                            key={clip.id}
                            data-clip-item="true"
                            data-clip-id={clip.id}
                            tabIndex={0}
                            aria-selected={isSelected}
                            aria-label={`${clip.subtitleText || clip.name} (${clip.duration.toFixed(1)}s)`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                onSelectClip(clip.id);
                              }
                            }}
                            onContextMenu={(e) => openClipContextMenu(e, clip)}
                            onDragEnter={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleDragOverTrack(e, tIdx);
                            }}
                            onDragOver={(e) => {
                              e.stopPropagation();
                              handleDragOverTrack(e, tIdx);
                            }}
                            onDrop={(e) => handleDropOnTrack(e, tIdx, clip.id)}
                            onMouseDown={(e) => startClipDragOrSelect(e, clip, isLocked)}
                            onDoubleClick={(e) => startClipDoubleClickPickup(e, clip, isLocked)}
                            style={{
                              left: `${leftPx}px`,
                              width: `${widthPx}px`,
                              paddingLeft: widthPx >= 24 ? '6px' : widthPx >= 10 ? '2px' : '0px',
                              paddingRight: widthPx >= 24 ? '6px' : widthPx >= 10 ? '2px' : '0px',
                            }}
                            className={`group absolute top-0.5 bottom-0.5 rounded-xs flex items-center overflow-hidden select-none ${
                              isBeingFloated ? 'opacity-0 pointer-events-none' : ''
                            } ${
                              toolMode === 'razor'
                                ? 'cursor-crosshair'
                                : 'cursor-grab active:cursor-grabbing'
                            } ${bgClass} ${isHidden || isMuted || clip.disabled ? 'opacity-35 grayscale' : ''} ${
                              isSelected
                                ? 'border-2 border-white shadow-sm brightness-125 z-20 after:absolute after:inset-0 after:bg-white/10 after:pointer-events-none'
                                : 'border border-[#1E3A40] opacity-90 hover:brightness-110 z-10'
                            }`}
                          >
                            {/* Overlay video/image thumbnail strip if it's a PIP clip */}
                            {!isTextOrSub && !isAudio && clipThumbSrc && rowHeightPx >= 28 && (
                              <div
                                style={{
                                  backgroundImage: `url("${clipThumbSrc}")`,
                                  backgroundRepeat: 'repeat-x',
                                  backgroundPosition: 'left center',
                                  backgroundSize: 'auto 100%',
                                }}
                                className="absolute inset-0 opacity-65 pointer-events-none"
                              />
                            )}

                            {/* Audio Clip Dense Vertical Amplitude Waveform Bars (Fixed 3px pitch, scales cleanly with layer height) */}
                            {isAudio && rowHeightPx >= 26 && (
                              <>
                                {renderClipFadeRamps(clip, widthPx)}
                                <div
                                data-testid="clip-waveform-bars"
                                data-clip-volume={clip.muted || isMuted ? 0 : clip.volume ?? 100}
                                style={
                                  wfStartIdx > 0
                                    ? { paddingLeft: `${wfStartIdx * 3}px` }
                                    : undefined
                                }
                                className="absolute inset-x-1 bottom-0.5 top-3.5 flex items-end justify-start gap-[1.5px] pointer-events-none overflow-hidden z-[5]"
                              >
                                <MemoizedClipWaveformBars
                                  clip={clip}
                                  totalBars={totalWaveformBars}
                                  isMuted={isMuted}
                                  startIndex={wfStartIdx}
                                  endIndex={wfEndIdx}
                                  minHeightPct={6}
                                  activeBarClassName="bg-[#00CAE0]/90"
                                  mutedBarClassName="bg-[#64748B]/45"
                                />
                                </div>
                              </>
                            )}

                            {/* PIP Video Clip Mini Audio Amplitude Waveform Strip (Fixed 3px pitch) */}
                            {!isTextOrSub && !isAudio && !isFxClip && !isFilterClip && rowHeightPx >= 30 && (
                              <div
                                data-testid="clip-waveform-bars"
                                data-clip-volume={clip.muted || isMuted ? 0 : clip.volume ?? 100}
                                style={
                                  wfStartIdx > 0
                                    ? { paddingLeft: `${wfStartIdx * 3 + 4}px` }
                                    : undefined
                                }
                                className="absolute inset-x-0 bottom-0 h-2.5 bg-[#062328]/85 border-t border-[#00CAE0]/30 px-1 flex items-end justify-start gap-[1.5px] pointer-events-none overflow-hidden z-[5]"
                              >
                                <MemoizedClipWaveformBars
                                  clip={clip}
                                  totalBars={totalWaveformBars}
                                  isMuted={isMuted}
                                  startIndex={wfStartIdx}
                                  endIndex={wfEndIdx}
                                  minHeightPct={8}
                                  activeBarClassName="bg-[#00CAE0]/85"
                                  mutedBarClassName="bg-[#00CAE0]/85"
                                />
                              </div>
                            )}

                            <span
                              className={`relative z-10 text-[9.5px] truncate drop-shadow flex items-center gap-1 ${
                                isAudio ? 'self-start mt-0.5' : ''
                              } ${isSelected ? 'font-bold text-white' : 'font-medium text-white'}`}
                            >
                              {clip.disabled ? '🚫 ' : ''}
                              {clip.locked ? '🔒 ' : ''}
                              {clip.groupId ? '🔗 ' : ''}
                              {isAudio && clip.audioDucking && (
                                <span className="px-1 py-0 bg-emerald-400/90 text-[#071013] rounded-xs text-[7.5px] font-bold shrink-0">
                                  Duck
                                </span>
                              )}
                              {isAudio && ((clip.fadeIn || 0) > 0 || (clip.fadeOut || 0) > 0) && (
                                <span className="px-1 py-0 bg-sky-300/90 text-[#071013] rounded-xs text-[7.5px] font-bold shrink-0">
                                  Fade
                                </span>
                              )}
                              {clip.stickerEmoji ? (
                                (() => {
                                  const isFlagClip =
                                    clip.stickerType === 'world_flag' ||
                                    Boolean(extractFlagIsoCode(clip.stickerEmoji));
                                  const flagUrl = isFlagClip
                                    ? getFlagGraphicDataUrl(clip.stickerEmoji)
                                    : null;
                                  const displayLabel =
                                    clip.stickerText ||
                                    (clip.name.startsWith(clip.stickerEmoji)
                                      ? clip.name.slice(clip.stickerEmoji.length).trim()
                                      : clip.name);
                                  return flagUrl ? (
                                    <>
                                      <img
                                        src={flagUrl}
                                        alt="Flag"
                                        className="w-4 h-3 rounded-xs object-cover shrink-0 border border-white/25"
                                      />
                                      <span className="truncate">{displayLabel}</span>
                                    </>
                                  ) : (
                                    <span className="truncate">
                                      {clip.stickerEmoji} {displayLabel}
                                    </span>
                                  );
                                })()
                              ) : isFxClip ? (
                                `✨ ${clip.name}`
                              ) : isFilterClip ? (
                                `🎨 ${clip.name}`
                              ) : isAudio ? (
                                `♪ ${clip.name}`
                              ) : (
                                clip.subtitleText || clip.name
                              )}
                            </span>

                            {/* Beat markers if audio */}
                            {isAudio &&
                              clip.beatMarkers &&
                              clip.beatMarkers.map((bSec, bIdx) => (
                                <span
                                  key={bIdx}
                                  style={{ left: `${bSec * pixelsPerSecond}px` }}
                                  title={`Beat #${bIdx + 1} (${bSec}s)`}
                                  className="absolute bottom-0.5 w-1.5 h-1.5 rounded-full bg-[#FACC15] z-10"
                                />
                              ))}

                            {/* Keyframe diamonds ◇ on Track 1–7 clips */}
                            {/* Speed / Mute / Grading status pills on slim clips */}
                            <div className="ml-auto flex items-center gap-0.5 relative z-10 shrink-0">
                              {Math.abs((clip.speed || 1) - 1) > 0.02 && (
                                <span className="px-1 py-0 bg-cyan-400/90 text-[#071013] rounded-xs text-[7.5px] font-bold font-mono">
                                  {(clip.speed || 1).toFixed(1)}x
                                </span>
                              )}
                              {clip.muted && (
                                <span
                                  title="Clip đã tắt tiếng"
                                  className="px-1 py-0 bg-rose-500/85 text-white rounded-xs text-[7.5px] font-bold"
                                >
                                  🔇
                                </span>
                              )}
                            </div>

                            {widthPx >= 36 && renderKeyframeDiamonds(clip)}

                              {/* Left & Right trim handles (Adapted for shrunk zoomed-out clips) */}
                            {!isLocked && !clip.locked && (
                              <>
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    onDragSessionStart?.();
                                    resizeInitialClipsRef.current = clips;
                                    const nextResize = {
                                      clipId: clip.id,
                                      edge: 'left' as const,
                                      initialX: e.clientX,
                                      origStartTime: clip.startTime,
                                      origDuration: clip.duration,
                                    };
                                    resizingStateRef.current = nextResize;
                                    ensureWindowPointerTracking();
                                    setResizingState(nextResize);
                                  }}
                                  className={`absolute left-0 top-0 bottom-0 cursor-ew-resize z-20 flex items-center justify-center ${
                                    isSelected
                                      ? widthPx >= 24
                                        ? 'w-2 bg-white text-black font-bold text-[8px]'
                                        : 'w-1 bg-white'
                                      : 'w-1.5 hover:bg-white/80'
                                  }`}
                                >
                                  {isSelected && widthPx >= 24 && '⋮'}
                                </div>
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    onDragSessionStart?.();
                                    resizeInitialClipsRef.current = clips;
                                    const nextResize = {
                                      clipId: clip.id,
                                      edge: 'right' as const,
                                      initialX: e.clientX,
                                      origStartTime: clip.startTime,
                                      origDuration: clip.duration,
                                    };
                                    resizingStateRef.current = nextResize;
                                    ensureWindowPointerTracking();
                                    setResizingState(nextResize);
                                  }}
                                  className={`absolute right-0 top-0 bottom-0 cursor-ew-resize z-20 flex items-center justify-center ${
                                    isSelected
                                      ? widthPx >= 24
                                        ? 'w-2 bg-white text-black font-bold text-[8px]'
                                        : 'w-1 bg-white'
                                      : 'w-1.5 hover:bg-white/80'
                                  }`}
                                >
                                  {isSelected && widthPx >= 24 && '⋮'}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      }

                      // Main Video Track Clip (Responsive CapCut PC Teal Header + Thumbnail + Bottom Cyan Waveform + Highlighted Selection)
                      const isMainCompact = rowHeightPx <= 32;
                      const mainWaveformHeightClass =
                        rowHeightPx >= 104 ? 'h-6' : rowHeightPx >= 80 ? 'h-5' : 'h-4';
                      return (
                        <div
                          key={clip.id}
                          data-clip-item="true"
                          data-clip-id={clip.id}
                          tabIndex={0}
                          aria-selected={isSelected}
                          aria-label={`${clip.name} (${clip.duration.toFixed(1)}s)`}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              onSelectClip(clip.id);
                            }
                          }}
                          onContextMenu={(e) => openClipContextMenu(e, clip)}
                          onDragEnter={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDragOverTrack(e, tIdx);
                          }}
                          onDragOver={(e) => {
                            e.stopPropagation();
                            handleDragOverTrack(e, tIdx);
                          }}
                          onDrop={(e) => handleDropOnTrack(e, tIdx, clip.id)}
                          onMouseDown={(e) => startClipDragOrSelect(e, clip, isLocked)}
                          onDoubleClick={(e) => startClipDoubleClickPickup(e, clip, isLocked)}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                          }}
                          className={`group absolute top-0.5 bottom-0.5 rounded-xs overflow-hidden flex flex-col justify-between ${
                            isBeingFloated ? 'opacity-0 pointer-events-none' : ''
                          } ${
                            toolMode === 'razor'
                              ? 'cursor-crosshair'
                              : 'cursor-grab active:cursor-grabbing'
                          } ${isHidden || clip.disabled ? 'opacity-35 grayscale' : ''} ${
                            isSelected
                              ? 'border-2 border-white shadow-sm brightness-125 z-20 after:absolute after:inset-0 after:bg-white/10 after:pointer-events-none'
                              : 'border border-[#1E3A40] opacity-90 z-10'
                          }`}
                        >
                          {/* Top header strip: Bright Cyan when selected, Teal #126E72 when unselected */}
                          <div
                            className={`flex items-center px-1.5 ${
                              isMainCompact ? 'flex-1' : 'h-3.5'
                            } text-[9.5px] truncate leading-none shrink-0 ${
                              isSelected
                                ? 'bg-[#00CAE0] text-[#090D12] font-bold'
                                : 'bg-[#126E72] text-[#E2F8F5] font-medium'
                            }`}
                          >
                            <span className="truncate">
                              {clip.disabled ? '🚫 ' : ''}
                              {clip.locked ? '🔒 ' : ''}
                              {clip.groupId ? '🔗 ' : ''}
                              {clip.isCompoundClip ? `📦 ${clip.name}` : clip.name}
                            </span>
                          </div>

                          {/* Middle Filmstrip Thumbnail (hidden when track is collapsed to compact strip) */}
                          {!isMainCompact && (
                          <div
                            style={
                              clipThumbSrc
                                ? {
                                    backgroundImage: `url("${clipThumbSrc}")`,
                                    backgroundRepeat: 'repeat-x',
                                    backgroundPosition: 'left center',
                                    backgroundSize: 'auto 100%',
                                  }
                                : {
                                    background: `linear-gradient(135deg, ${clip.colorHex || '#0D9488'} 0%, #0E3A42 100%)`,
                                  }
                            }
                            className="relative flex-1 w-full overflow-hidden"
                          >
                            {/* Transition / Effect / Filter / Sticker badges if applied */}
                            <div className="absolute left-0.5 top-0.5 flex items-center gap-0.5 z-10 flex-wrap pointer-events-none">
                              {clip.transitionType && clip.transitionType !== 'none' && (
                                <span
                                  title={`Chuyển tiếp: ${clip.transitionType} (${clip.transitionDuration ?? 0.6}s)`}
                                  className="px-1 py-0.2 bg-[#00CAE0] text-[#071013] font-extrabold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  ⋈ {clip.transitionType}
                                </span>
                              )}
                              {clip.visualEffect && clip.visualEffect !== 'none' && (
                                <span
                                  title={`Hiệu ứng: ${clip.visualEffect}`}
                                  className="px-1 py-0.2 bg-[#0E7490] text-white font-bold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  ✨ {clip.visualEffect}
                                </span>
                              )}
                              {clip.filterPreset && clip.filterPreset !== 'none' && (
                                <span
                                  title={`Bộ lọc: ${clip.filterPreset}`}
                                  className="px-1 py-0.2 bg-[#164E63] text-[#67E8F9] border border-[#00CAE0]/35 font-bold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  🎨 {clip.filterPreset}
                                </span>
                              )}
                              {clip.lutLookId && (
                                <span
                                  title={`LUT Look: ${clip.lutLookId}`}
                                  className="px-1 py-0.2 bg-[#0F172A] text-[#00CAE0] border border-[#00CAE0]/35 font-bold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  🎞 {clip.lutLookId}
                                </span>
                              )}
                              {clip.audioDucking && (
                                <span
                                  title="Auto Audio Ducking (Tự giảm nhạc khi có lời thoại)"
                                  className="px-1 py-0.2 bg-[#0D9488] text-white font-bold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  📉 Duck
                                </span>
                              )}
                              {clip.filmGrain && clip.filmGrain > 0 && (
                                <span
                                  title={`Film Grain ${clip.filmGrain}%`}
                                  className="px-1 py-0.2 bg-zinc-200 text-black font-bold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  ░ Grain
                                </span>
                              )}
                              {Math.abs((clip.speed || 1) - 1) > 0.02 && (
                                <span
                                  title={`Tốc độ ${clip.speed}x`}
                                  className="px-1 py-0.2 bg-sky-400 text-[#071013] font-extrabold font-mono text-[8px] rounded-xs leading-tight shadow"
                                >
                                  {(clip.speed || 1).toFixed(1)}x
                                </span>
                              )}
                              {clip.muted && (
                                <span
                                  title="Video đã tắt âm thanh gốc"
                                  className="px-1 py-0.2 bg-rose-500 text-white font-bold text-[8px] rounded-xs leading-tight shadow"
                                >
                                  🔇
                                </span>
                              )}
                              {clip.stickerEmoji && (
                                <span
                                  title={`Sticker: ${clip.stickerEmoji}`}
                                  className="px-1 py-0.2 bg-[#6D28D9] text-white font-bold text-[9px] rounded-xs leading-tight shadow flex items-center gap-0.5"
                                >
                                  {(() => {
                                    const flagUrl = getFlagGraphicDataUrl(clip.stickerEmoji);
                                    return flagUrl ? (
                                      <img
                                        src={flagUrl}
                                        alt="Flag"
                                        className="w-3.5 h-2.5 rounded-xs object-cover"
                                      />
                                    ) : (
                                      clip.stickerEmoji
                                    );
                                  })()}
                                </span>
                              )}
                            </div>

                            {/* Keyframe diamonds ◇ */}
                            {renderClipFadeRamps(clip, widthPx)}
                            {renderKeyframeDiamonds(clip)}
                          </div>
                          )}

                          {/* Bottom Audio Amplitude Waveform Bar Strip (Fixed 3px pitch — scales cleanly with layer height!) */}
                          {!isMainCompact && (
                          <div
                            data-testid="clip-waveform-bars"
                            data-clip-volume={clip.muted || isMuted ? 0 : clip.volume ?? 100}
                            style={
                              wfStartIdx > 0
                                ? { paddingLeft: `${wfStartIdx * 3 + 4}px` }
                                : undefined
                            }
                            className={`relative ${mainWaveformHeightClass} bg-[#072B30] border-t border-[#188088]/55 flex items-end justify-start gap-[1.5px] px-1 pt-0.5 pb-[1px] overflow-hidden shrink-0 pointer-events-none`}
                          >
                            <MemoizedClipWaveformBars
                              clip={clip}
                              totalBars={totalWaveformBars}
                              isMuted={isMuted}
                              startIndex={wfStartIdx}
                              endIndex={wfEndIdx}
                              minHeightPct={6}
                              activeBarClassName="bg-[#00CAE0]/90"
                              mutedBarClassName="bg-[#64748B]/45"
                            />
                            {orderIdx === 0 && (
                              <span
                                title="Audio Linked (∞)"
                                className="px-0.5 bg-[#0A1318]/90 text-[7px] text-[#00CAE0] font-mono rounded-xs leading-none ml-0.5 relative z-10 shrink-0 self-center"
                              >
                                ∞
                              </span>
                            )}
                          </div>
                          )}

                          {/* Left & Right trim handles (White crisp bars when selected) */}
                          {!isLocked && !clip.locked && (
                            <>
                              <div
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  onDragSessionStart?.();
                                  resizeInitialClipsRef.current = clips;
                                  const nextResize = {
                                    clipId: clip.id,
                                    edge: 'left' as const,
                                    initialX: e.clientX,
                                    origStartTime: clip.startTime,
                                    origDuration: clip.duration,
                                  };
                                  resizingStateRef.current = nextResize;
                                  ensureWindowPointerTracking();
                                  setResizingState(nextResize);
                                }}
                                className={`absolute left-0 top-0 bottom-0 cursor-ew-resize z-20 flex items-center justify-center ${
                                  isSelected
                                    ? 'w-2 bg-white text-black font-bold text-[9px]'
                                    : 'w-1 hover:bg-[#00CAE0]'
                                }`}
                              >
                                {isSelected && '⋮'}
                              </div>
                              <div
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  onDragSessionStart?.();
                                  resizeInitialClipsRef.current = clips;
                                  const nextResize = {
                                    clipId: clip.id,
                                    edge: 'right' as const,
                                    initialX: e.clientX,
                                    origStartTime: clip.startTime,
                                    origDuration: clip.duration,
                                  };
                                  resizingStateRef.current = nextResize;
                                  ensureWindowPointerTracking();
                                  setResizingState(nextResize);
                                }}
                                className={`absolute right-0 top-0 bottom-0 cursor-ew-resize z-20 flex items-center justify-center ${
                                  isSelected
                                    ? 'w-2 bg-white text-black font-bold text-[9px]'
                                    : 'w-1 hover:bg-[#00CAE0]'
                                }`}
                              >
                                {isSelected && '⋮'}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {/* CapCut Interactive Seam Transition Buttons (⋈) & One-Click Gap Closers on Main Video Track */}
                    {isMainVideo &&
                      !isLocked &&
                      trackClips.map((clip, orderIdx) => {
                        if (orderIdx === 0) return null;
                        const prevClip = trackClips[orderIdx - 1];
                        if (!prevClip) return null;
                        const prevEndSec = prevClip.startTime + prevClip.duration;
                        const gapSec = clip.startTime - prevEndSec;

                        // Case A: Gap between prevClip and clip -> Clickable Gap Closer Pill (only when wide enough not to cover clip handles)
                        if (gapSec > 0.12 && gapSec * pixelsPerSecond >= 16) {
                          const gapLeftPx = prevEndSec * pixelsPerSecond;
                          const gapWidthPx = gapSec * pixelsPerSecond;
                          return (
                            <button
                              key={`gap-${prevClip.id}-${clip.id}`}
                              type="button"
                              data-testid="timeline-gap-closer"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseGapAtTime?.(tIdx, prevEndSec + 0.02);
                              }}
                              aria-label={
                                language === 'en'
                                  ? `Close ${gapSec.toFixed(2)}s gap`
                                  : `Khép khoảng trống ${gapSec.toFixed(2)} giây`
                              }
                              title={
                                language === 'en'
                                  ? `Gap ${gapSec.toFixed(2)}s — Click to close gap & concat clips`
                                  : `Khoảng trống ${gapSec.toFixed(2)}s — Bấm để khép sát & nối liền 2 clip`
                              }
                              style={{
                                left: `${gapLeftPx}px`,
                                width: `${gapWidthPx}px`,
                              }}
                              className="absolute top-1.5 bottom-1.5 z-[15] rounded-xs border border-dashed border-[#00CAE0]/45 bg-[#00CAE0]/[0.06] hover:bg-[#00CAE0]/20 text-[#00CAE0] flex items-center justify-center text-[9px] font-mono cursor-pointer transition-colors overflow-hidden"
                            >
                              <span className="truncate px-1">⇄ {gapSec.toFixed(1)}s</span>
                            </button>
                          );
                        }

                        // Case B: Adjacent concatenated clips -> Interactive CapCut Seam Transition Button (⋈)
                        if (Math.abs(gapSec) <= 0.12) {
                          const seamKey = `seam-${prevClip.id}-${clip.id}`;
                          const isDragOverSeam = dragOverSeamKey === seamKey;
                          const seamLeftPx = clip.startTime * pixelsPerSecond;
                          const hasTr = Boolean(clip.transitionType && clip.transitionType !== 'none');
                          return (
                            <button
                              key={seamKey}
                              type="button"
                              data-testid="timeline-seam-transition-btn"
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                applySafeDropEffect(e);
                                if (dragOverSeamKey !== seamKey) {
                                  setDragOverSeamKey(seamKey);
                                }
                              }}
                              onDragEnter={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                applySafeDropEffect(e);
                                setDragOverSeamKey(seamKey);
                              }}
                              onDragLeave={(e) => {
                                e.stopPropagation();
                                if (dragOverSeamKey === seamKey) {
                                  setDragOverSeamKey(null);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverSeamKey(null);
                                setExternalDropIndicator(null);
                                if (!onDropResourceOnTimeline) return;
                                const payload = parseTimelineDragPayloadFromTransfer((mime) =>
                                  e.dataTransfer.getData(mime)
                                );
                                if (!payload) return;
                                if (payload.kind === 'transition') {
                                  onDropResourceOnTimeline(payload, 0, clip.startTime, clip.id);
                                  onSelectClip(clip.id);
                                  onPlayheadChange(clip.startTime);
                                  onOpenTransitions?.(clip.id);
                                } else {
                                  onDropResourceOnTimeline(
                                    payload,
                                    0,
                                    clientXToSeconds(e.clientX),
                                    clip.id
                                  );
                                }
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                onPlayheadChange(clip.startTime);
                                onOpenTransitions?.(clip.id);

                                const chosenTransition =
                                  activeSelectedTransition && activeSelectedTransition.id !== 'none'
                                    ? activeSelectedTransition
                                    : undefined;

                                if (chosenTransition) {
                                  onDropResourceOnTimeline?.(
                                    {
                                      kind: 'transition',
                                      name: chosenTransition.label,
                                      duration: chosenTransition.dur || clip.transitionDuration || 0.6,
                                      transitionType: chosenTransition.id,
                                    },
                                    0,
                                    clip.startTime + 0.05,
                                    clip.id
                                  );
                                }
                              }}
                              aria-label={
                                hasTr
                                  ? language === 'en'
                                    ? `Edit transition ${clip.transitionType}`
                                    : `Chỉnh sửa chuyển cảnh ${clip.transitionType}`
                                  : language === 'en'
                                  ? 'Add transition between clips'
                                  : 'Thêm hiệu ứng chuyển cảnh giữa 2 clip'
                              }
                              title={
                                hasTr
                                  ? `Chuyển cảnh nối clip: ${clip.transitionType} (${clip.transitionDuration ?? 0.6}s) — Bấm để đổi hiệu ứng hoặc kéo thả trực tiếp vào đây`
                                  : 'Mắc nối tiếp (Cut Joint) — Bấm để thêm hiệu ứng Chuyển cảnh (Transition ⋈) hoặc kéo thả trực tiếp vào đây'
                              }
                              style={{ left: `${seamLeftPx}px` }}
                              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-[25] w-6 h-6 rounded flex items-center justify-center text-[11px] font-black shadow-md cursor-pointer transition-all before:absolute before:-inset-2 before:content-[''] ${
                                isDragOverSeam
                                  ? 'scale-125 bg-[#00CAE0] text-[#071013] border-2 border-white shadow-sm ring-2 ring-[#00CAE0]'
                                  : hasTr
                                  ? 'bg-[#00CAE0] text-[#071013] border border-white shadow-sm hover:scale-115'
                                  : 'bg-[#181B24]/95 hover:bg-[#00CAE0] text-[#E4E4E7] hover:text-[#071013] border border-white/35 hover:scale-115'
                              }`}
                            >
                              ⋈
                            </button>
                          );
                        }
                        return null;
                      })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky Left Gutter Mask below tracks (includes pb-6 bottom padding so playhead/snap/razor lines never bleed into header column) */}
          <div aria-hidden="true" className="relative flex-1 min-h-6 pb-6 flex pointer-events-none">
            <div
              style={{ width: `${TRACK_HEADER_WIDTH}px` }}
              className={`sticky left-0 z-[38] h-full border-r shrink-0 ${
                isLight
                  ? 'bg-[#F8FAFC] border-[#CBD5E1]/70'
                  : 'bg-[#131316] border-[#24242C]/80'
              }`}
            />
          </div>

          {/* Real-time Thin Marquee Selection Rectangle (z-[35]: above playhead z-30, below sticky left track header z-40) */}
          {marqueeBox && (
            <div
              style={{
                left: `${Math.min(marqueeBox.startX, marqueeBox.currX)}px`,
                top: `${Math.min(marqueeBox.startY, marqueeBox.currY)}px`,
                width: `${Math.max(2, Math.abs(marqueeBox.currX - marqueeBox.startX))}px`,
                height: `${Math.max(2, Math.abs(marqueeBox.currY - marqueeBox.startY))}px`,
              }}
              className="absolute z-[35] pointer-events-none border border-[#00CAE0] bg-[#00CAE0]/15 rounded-xs shadow-sm"
            />
          )}

          {/* DOM-only Cyan Magnetic Snap Line for zero-render Playhead scrubbing */}
          <div
            ref={playheadSnapGuideElRef}
            style={{
              left: `${TRACK_HEADER_WIDTH}px`,
              opacity: 0,
              willChange: 'transform, opacity',
            }}
            className="absolute top-0 bottom-0 z-[35] w-[1.5px] bg-[#00CAE0] shadow-[0_0_6px_rgba(0,202,224,0.8)] pointer-events-none"
          />

          {/* Clean Vertical Cyan Magnetic Snap Line (z-[35]: below sticky left track header z-40) */}
          {snapGuideTimeSec !== null && (
            <div
              data-testid="floating-drag-guide-line"
              style={{
                left: `${TRACK_HEADER_WIDTH + snapGuideTimeSec * pixelsPerSecond}px`,
              }}
              className="absolute top-0 bottom-0 z-[35] w-[1.5px] bg-[#00CAE0] shadow-sm pointer-events-none"
            />
          )}

          {/* External Media/Asset Drop Insertion Guide Line (z-[35]: below sticky left track header z-40) */}
          {externalDropIndicator && (
            <div
              style={{
                left: `${TRACK_HEADER_WIDTH + externalDropIndicator.timeSec * pixelsPerSecond}px`,
              }}
              className="absolute top-0 bottom-0 z-[35] w-[2px] bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.75)] pointer-events-none"
            >
              <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-emerald-600/95 text-[8.5px] font-mono font-bold text-white whitespace-nowrap shadow">
                + {visibleTracks.find((tr) => tr.index === externalDropIndicator.trackId)?.label || `Tầng #${externalDropIndicator.trackId}`}{externalDropIndicator.isNewLayer ? ' (Tầng mới)' : ''} · {formatTimecode(externalDropIndicator.timeSec, 30)}
              </span>
            </div>
          )}

          {/* Razor Mode Live Hover Cut Laser Line (z-30: above selected clips z-20, below sticky left track header z-40) */}
          {toolMode === 'razor' && razorHoverSec !== null && (
            <div
              style={{
                left: `${TRACK_HEADER_WIDTH + razorHoverSec * pixelsPerSecond}px`,
              }}
              className="absolute top-0 bottom-0 z-30 w-[1.5px] bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.8)] pointer-events-none"
            >
              <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-rose-600 text-[8.5px] font-mono font-bold text-white whitespace-nowrap shadow">
                ✂ {formatTimecode(razorHoverSec, 30)}
              </span>
            </div>
          )}

          {/* Vertical Playhead Line (z-30: strictly ABOVE selected clips z-20 & ruler z-[25], BELOW sticky left track header z-40 & sticky ruler corner z-[45]) */}
          <div
            ref={playheadLineElRef}
            data-playhead-line="true"
            style={{
              left: `${TRACK_HEADER_WIDTH}px`,
              transform: `translate3d(${Math.max(0, (draggingPlayheadRef.current && liveDragPlayheadSecRef.current !== null ? liveDragPlayheadSecRef.current : playheadSec) * pixelsPerSecond)}px, 0, 0)`,
              willChange: 'transform',
            }}
            className={`absolute top-0 bottom-0 z-30 w-0.5 pointer-events-none ${
              isLight ? 'bg-[#0F172A]' : 'bg-white'
            }`}
          >
            <div
              ref={playheadCapElRef}
              data-playhead-cap="true"
              role="slider"
              aria-label={language === 'en' ? 'Timeline Playhead' : 'Đầu đọc thời gian (Playhead)'}
              aria-valuemin={0}
              aria-valuemax={Math.round(timelineTotalSec)}
              aria-valuenow={Number(playheadSec.toFixed(2))}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                const lineRect = playheadLineElRef.current?.getBoundingClientRect();
                playheadDragGrabOffsetPxRef.current = lineRect
                  ? Math.max(-7, Math.min(7, e.clientX - (lineRect.left + 1)))
                  : 0;
                const container = scrollContainerRef.current;
                playheadDragContainerRectRef.current = container ? container.getBoundingClientRect() : null;
                playheadDragSnapTargetsRef.current = buildTimelineSnapTargets(clips, new Set(), false);
                playheadDragSkipZeroSnapRef.current = playheadSec <= 0.04;
                lastScrubBoundarySigRef.current = resolveScrubClipSignature(playheadSec);
                draggingPlayheadRef.current = true;
                liveDragPlayheadSecRef.current = playheadSec;
                lastReactScrubSyncMsRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
                ensureWindowPointerTracking();
              }}
              className={`sticky top-0 ${(draggingPlayheadRef.current && liveDragPlayheadSecRef.current !== null ? liveDragPlayheadSecRef.current : playheadSec) * pixelsPerSecond < 6 ? 'ml-0' : '-ml-1.5'} w-3.5 h-3.5 border rounded-t-xs shadow pointer-events-auto cursor-ew-resize ${
                isLight
                  ? 'bg-[#00CAE0] border-[#0F172A]/70'
                  : 'bg-white border-black/40'
              }`}
            />
          </div>
        </div>
      </div>

      {/* CapCut PC Floating 2D Dragged Clip Ghost (Follows cursor freely in X & Y across all tracks) */}
      {isFloatingDragActive &&
        draggingClipId &&
        (dragCursorPosRef.current || dragCursorPos) &&
        (() => {
          const floatedClip = clips.find((c) => c.id === draggingClipId);
          if (!floatedClip) return null;
          const activeCursorPos = dragCursorPosRef.current || dragCursorPos!;
          const rawWidthPx = Math.max(48, floatedClip.duration * pixelsPerSecond);
          const ghostWidthPx = Math.min(340, rawWidthPx);
          const isVideoStyle =
            floatedClip.trackIndex === 0 ||
            Boolean(floatedClip.mediaUrl && floatedClip.trackIndex !== 1);
          const ghostHeightPx = isVideoStyle ? 56 : 28;
          const grabX = Math.min(
            ghostWidthPx - 12,
            dragSessionRef.current?.grabOffsetPxX ?? 36
          );
          const grabY = Math.min(
            ghostHeightPx - 8,
            dragSessionRef.current?.grabOffsetPxY ?? 22
          );
          const ghostWaveformBars = computeClipWaveformBars(
            floatedClip,
            Math.max(12, Math.ceil(ghostWidthPx / 3)),
            false
          );

          return (
            <div
              ref={floatingGhostElRef}
              data-testid="floating-dragged-clip-ghost"
              data-dragged-clip-id={floatedClip.id}
              data-ghost-width-px={ghostWidthPx}
              data-ghost-height-px={ghostHeightPx}
              style={{
                left: `${activeCursorPos.clientX - grabX}px`,
                top: `${activeCursorPos.clientY - grabY}px`,
                width: `${ghostWidthPx}px`,
                height: `${ghostHeightPx}px`,
              }}
              className="fixed z-50 pointer-events-none rounded-xs border-2 border-white shadow-[0_14px_34px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col justify-between bg-[#0F292E]/95"
            >
              {/* Top Teal/Cyan Header */}
              <div className="flex items-center justify-between px-1.5 h-3.5 bg-[#126E72] text-[9.5px] font-semibold text-white truncate shrink-0">
                <span className="truncate">{floatedClip.name}</span>
              </div>

              {/* Middle Filmstrip Thumbnail */}
              {isVideoStyle && (
                <div
                  style={
                    floatedClip.thumbnailUrl || floatedClip.thumbnailDataUrl
                      ? {
                          backgroundImage: `url("${
                            floatedClip.thumbnailUrl || floatedClip.thumbnailDataUrl
                          }")`,
                          backgroundRepeat: 'repeat-x',
                          backgroundPosition: 'left center',
                          backgroundSize: 'auto 100%',
                        }
                      : {
                          background: `linear-gradient(135deg, ${
                            floatedClip.colorHex || '#0D9488'
                          } 0%, #0E3A42 100%)`,
                        }
                  }
                  className="relative flex-1 w-full overflow-hidden"
                >
                  {/* CapCut PC circular fade handles on bottom-left & bottom-right of floating card */}
                  <span className="absolute left-1 bottom-1 w-2 h-2 rounded-full bg-black/75 border border-white/90" />
                  <span className="absolute right-1 bottom-1 w-2 h-2 rounded-full bg-black/75 border border-white/90" />
                </div>
              )}

              {/* Bottom Dense Cyan Waveform Strip */}
              <div className="h-3.5 bg-[#072B30] border-t border-[#188088]/60 flex items-end justify-start gap-[1.5px] px-1 pt-0.5 pb-[1px] overflow-hidden shrink-0">
                {ghostWaveformBars.map((amp, bIdx) => (
                  <span
                    key={bIdx}
                    style={{ height: `${Math.max(8, Math.round(amp * 100))}%` }}
                    className="w-[1.5px] shrink-0 rounded-t-[0.5px] bg-[#00CAE0]/90"
                  />
                ))}
              </div>
            </div>
          );
        })()}

      {/* Live Floating Slip Edit HUD Pill (Alt + Drag on video/audio clip) */}
      {slipDragState && (
        <div
          data-testid="timeline-slip-edit-hud"
          data-keep-dark="true"
          style={{
            left: `${Math.max(16, slipDragState.clientX - 96)}px`,
            top: `${Math.max(12, slipDragState.clientY - 46)}px`,
          }}
          className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-md bg-[#090D16]/95 border border-[#00CAE0] shadow-xl text-[10.5px] font-mono text-white flex items-center gap-1.5"
        >
          <span className="text-[#00CAE0] font-bold">⇄ Slip</span>
          <span>
            In {slipDragState.sourceIn.toFixed(2)}s → Out {slipDragState.sourceOut.toFixed(2)}s
          </span>
          <span className="text-[#94A3B8]">/ {slipDragState.sourceDuration.toFixed(1)}s</span>
        </div>
      )}

      {/* Right-Click Context Menu on Empty Timeline / Track Gap */}
      {emptyContextMenu && (
        <div
          role="menu"
          aria-label={language === 'en' ? 'Timeline Track Context Menu' : 'Menu ngữ cảnh rãnh Timeline'}
          style={{ left: `${emptyContextMenu.x}px`, top: `${emptyContextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className={`fixed z-50 w-60 border rounded-lg shadow-2xl py-1.5 text-xs ${
            isLight
              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
              : 'bg-[#1E1F26] border-[#343746] text-[#E4E4E7]'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onCloseGapAtTime?.(emptyContextMenu.trackIndex, emptyContextMenu.timeSec);
              setEmptyContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2E3B]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Close Gap' : 'Lấp đầy khoảng trống'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseAllGapsOnTrack?.(emptyContextMenu.trackIndex);
              setEmptyContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2E3B]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Close All Gaps on Track' : 'Lấp đầy mọi khoảng trống'}</span>
          </button>

          {onCompactAllTracks && (
            <button
              type="button"
              onClick={() => {
                onCompactAllTracks();
                setEmptyContextMenu(null);
              }}
              className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9] text-[#0E7490]' : 'hover:bg-[#2B2E3B] text-[#00CAE0]'} flex items-center justify-between cursor-pointer`}
            >
              <span>
                {language === 'en'
                  ? 'Compact Gaps Across All Tracks'
                  : 'Dọn khoảng trống toàn bộ rãnh'}
              </span>
            </button>
          )}

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          {/* Select submenu items */}
          <div className="group/select relative">
            <button
              type="button"
              onClick={() => {
                const allUnlocked = clips
                  .filter((c) => !trackLocks[c.trackIndex])
                  .map((c) => c.id);
                onSelectMultipleClips?.(allUnlocked);
                setEmptyContextMenu(null);
              }}
              className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2E3B]'} flex items-center justify-between cursor-pointer`}
            >
              <span>{language === 'en' ? 'Select All Unlocked Clips' : 'Chọn tất cả clip'}</span>
              <span className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#8E929F]'}`}>Ctrl+A</span>
            </button>
            <div className={`px-2 pb-1 space-y-0.5 text-[11px] ${isLight ? 'text-[#475569]' : 'text-[#A1A1AA]'}`}>
              <button
                type="button"
                onClick={() => {
                  const trackIds = clips
                    .filter(
                      (c) =>
                        c.trackIndex === emptyContextMenu.trackIndex &&
                        !trackLocks[c.trackIndex] &&
                        !c.locked
                    )
                    .map((c) => c.id);
                  onSelectMultipleClips?.(trackIds);
                  setEmptyContextMenu(null);
                }}
                className={`w-full px-2 py-1 text-left ${isLight ? 'hover:bg-[#F1F5F9] hover:text-[#0F172A]' : 'hover:bg-[#2B2E3B] hover:text-white'} rounded cursor-pointer`}
              >
                {language === 'en'
                  ? '• Select all on this track'
                  : '• Chọn tất cả trên tầng này'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const rightIds = clips
                    .filter(
                      (c) =>
                        c.startTime >= emptyContextMenu.timeSec &&
                        !trackLocks[c.trackIndex] &&
                        !c.locked
                    )
                    .map((c) => c.id);
                  onSelectMultipleClips?.(rightIds);
                  setEmptyContextMenu(null);
                }}
                className={`w-full px-2 py-1 text-left ${isLight ? 'hover:bg-[#F1F5F9] hover:text-[#0F172A]' : 'hover:bg-[#2B2E3B] hover:text-white'} rounded cursor-pointer`}
              >
                {language === 'en'
                  ? '• Select clips to the right'
                  : '• Chọn các clip bên phải trỏ chuột'}
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={!hasClipboardClips}
            onClick={() => {
              onPasteClipboardClips?.(emptyContextMenu.timeSec, emptyContextMenu.trackIndex);
              setEmptyContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2E3B]'} disabled:opacity-40 flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Paste' : 'Dán'}</span>
            <span className={`text-[10px] font-mono ${isLight ? 'text-[#64748B]' : 'text-[#8E929F]'}`}>Ctrl+V</span>
          </button>

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          <button
            type="button"
            onClick={() => {
              onPlayheadChange(emptyContextMenu.timeSec);
              onAddMarker?.(emptyContextMenu.timeSec);
              setEmptyContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2E3B]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en' ? 'Add Marker' : 'Thêm dấu mốc (Marker)'}
            </span>
            <span className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#8E929F]'}`}>M</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('prerender');
              setEmptyContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2E3B]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en' ? 'Boost Preview Quality (HD)' : 'Tối ưu Preview (HD Full)'}
            </span>
            <span className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#8E929F]'}`}>▸</span>
          </button>
        </div>
      )}

      {/* Keyframe Easing Popover */}
      {activeKeyframeMenu && (
        <div
          role="menu"
          aria-label={language === 'en' ? 'Keyframe Easing Options' : 'Tùy chọn đồ thị Keyframe'}
          style={{ left: `${activeKeyframeMenu.x}px`, top: `${activeKeyframeMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className={`fixed z-50 w-48 border rounded-lg shadow-2xl py-1.5 text-xs ${
            isLight
              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
              : 'bg-[#1E1F26] border-[#363948] text-[#E4E4E7]'
          }`}
        >
          <div className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider border-b ${
            isLight ? 'text-[#0E7490] border-[#E2E8F0]' : 'text-[#00CAE0] border-[#2D303E]'
          }`}>
            {language === 'en' ? 'Keyframe Easing' : 'Đồ thị Keyframe (Easing)'}
          </div>
          {(
            [
              { id: 'linear', label: language === 'en' ? 'Linear (Constant)' : 'Đều (Linear)' },
              { id: 'ease_in', label: language === 'en' ? 'Ease In (Accelerate)' : 'Tăng tốc (Ease In)' },
              { id: 'ease_out', label: language === 'en' ? 'Ease Out (Decelerate)' : 'Chậm dần (Ease Out)' },
              { id: 's_curve', label: language === 'en' ? 'S-Curve (Smooth)' : 'Mượt (S-Curve)' },
              { id: 'bounce', label: language === 'en' ? 'Bounce (Elastic)' : 'Nảy đàn hồi (Bounce)' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onSetKeyframeEasing?.(activeKeyframeMenu.clipId, opt.id, activeKeyframeMenu.kfId);
                setActiveKeyframeMenu(null);
              }}
              className={`w-full px-3 py-1.5 text-left flex items-center justify-between cursor-pointer ${
                isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'
              } ${
                activeKeyframeMenu.easing === opt.id
                  ? isLight
                    ? 'text-[#0E7490] font-bold bg-[#00CAE0]/15'
                    : 'text-[#00CAE0] font-bold bg-[#00CAE0]/10'
                  : ''
              }`}
            >
              <span>{opt.label}</span>
              {activeKeyframeMenu.easing === opt.id && <span>✓</span>}
            </button>
          ))}
          {onDeleteKeyframe && (
            <>
              <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDeleteKeyframe(activeKeyframeMenu.clipId, activeKeyframeMenu.kfId);
                  setActiveKeyframeMenu(null);
                }}
                className={`w-full px-3 py-1.5 text-left font-medium cursor-pointer ${
                  isLight ? 'hover:bg-rose-50 text-rose-600' : 'hover:bg-[#2E1D22] text-[#F87171]'
                }`}
              >
                {language === 'en' ? 'Delete Keyframe' : 'Xóa Keyframe này'}
              </button>
            </>
          )}
        </div>
      )}

      {/* TDOCUT Full Right-Click Context Menu on Clip */}
      {contextMenu && (
        <div
          role="menu"
          aria-label={language === 'en' ? 'Clip Context Menu' : 'Menu ngữ cảnh Clip'}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onClick={(e) => e.stopPropagation()}
          className={`fixed z-50 w-64 max-h-[84vh] overflow-y-auto border rounded-lg shadow-2xl py-1.5 text-xs ${isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#1E1F26] border-[#363948] text-[#E4E4E7]'}`}
        >
          <button
            type="button"
            onClick={() => {
              setShowEditPilotPopover(true);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between font-medium text-[#00CAE0] cursor-pointer`}
          >
            <span>{language === 'en' ? 'Functions' : 'Chức năng'}</span>
          </button>

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          <button
            type="button"
            onClick={() => {
              onCopySelectedClips?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Copy Clip' : 'Sao chép'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + C
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCutSelectedClips?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Cut' : 'Cắt'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + X
            </span>
          </button>

          <button
            type="button"
            disabled={!hasClipboardClips}
            onClick={() => {
              onPasteClipboardClips?.(
                Number((contextMenu.clip.startTime + contextMenu.clip.duration).toFixed(3)),
                contextMenu.clip.trackIndex
              );
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} disabled:opacity-40 flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Paste After Clip' : 'Dán tiếp sau clip'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + V
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCopyAttributes?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Copy Attributes' : 'Sao chép thuộc tính'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + Shift + C
            </span>
          </button>

          <button
            type="button"
            disabled={!canPasteAttrs}
            onClick={() => {
              onPasteAttributes?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} disabled:opacity-40 flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Paste Attributes' : 'Dán thuộc tính'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + Shift + V
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDeleteSelected(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left flex items-center justify-between cursor-pointer ${isLight ? 'hover:bg-rose-50 text-rose-600' : 'hover:bg-[#2E1D22] text-[#F87171]'}`}
          >
            <span>{language === 'en' ? 'Delete' : 'Xóa'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Backspace
            </span>
          </button>

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          <button
            type="button"
            onClick={() => {
              onSelectClip(contextMenu.clip.id);
              onQuickFlipSelected(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Flip Horizontal'
                : 'Lật ngang khung hình'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectClip(contextMenu.clip.id);
              onQuickRotateSelected(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Rotate 90° Clockwise' : 'Xoay 90° chiều kim đồng hồ'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onDuplicateClip?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Duplicate Clip' : 'Nhân bản clip'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('ai_edit', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Batch Matrix Variants' : 'Tạo biến thể hàng loạt (Matrix)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onAiExtendClip?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'AI Extend Clip (+2.0s)' : 'Kéo dài bằng AI (+2.0s)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenSceneSplitModal) onOpenSceneSplitModal();
              else onOpenAiSceneSplit?.();
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Scene Split' : 'Tách cảnh AI'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('transcript', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Transcript (Generate AI Captions)'
                : 'Bản chép lời (Tạo phụ đề AI)'}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(contextMenu.clip.locked || trackLocks[contextMenu.clip.trackIndex])}
            onClick={() => {
              onVocalIsolation?.(contextMenu.clip.id, 'keep_vocal');
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} disabled:opacity-40 flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Vocal Isolation (Keep Vocals)'
                : 'Tách giọng nói (Chỉ giữ giọng hát)'}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(contextMenu.clip.locked || trackLocks[contextMenu.clip.trackIndex])}
            onClick={() => {
              onVocalIsolation?.(contextMenu.clip.id, 'remove_vocal');
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} disabled:opacity-40 flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Vocal Isolation (Remove Vocals / Karaoke)'
                : 'Tách nhạc nền (Lọc giọng / Karaoke)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onExtractAudio?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Extract Audio' : 'Trích xuất âm thanh'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + Shift + S
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSyncVideoAudio?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Align Video & Audio' : 'Đồng bộ video và âm thanh'}</span>
          </button>

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          <button
            type="button"
            onClick={() => {
              onCreateCompoundClip?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Create Compound Clip'
                : 'Tạo clip ghép (Compound)'}
            </span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Alt + G
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('multicam', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Toggle 9:16 Blur Canvas'
                : 'Bật/Tắt nền mờ 9:16 (Canvas)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('save_preset', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Save as Sub-project' : 'Lưu thành Dự án con'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onGroupSelectedClips?.();
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Group' : 'Nhóm'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + G
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onUngroupSelectedClips?.();
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Ungroup' : 'Bỏ nhóm'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + Shift + G
            </span>
          </button>

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          <button
            type="button"
            onClick={() => {
              onExportSelectedClip?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Export Selected Clips' : 'Xuất các clip đã chọn'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleClipLock?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {contextMenu.clip.locked
                ? language === 'en'
                  ? '🔓 Unlock Clip'
                  : '🔓 Mở khóa vị trí Clip'
                : language === 'en'
                ? '🔒 Lock Clip Position'
                : '🔒 Khóa cố định Clip (Lock)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleDisableClip?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {contextMenu.clip.disabled
                ? language === 'en'
                  ? 'Enable Clip'
                  : 'Bật lại clip (Enable)'
                : language === 'en'
                ? 'Disable Clip'
                : 'Vô hiệu hoá clip'}
            </span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              V
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onSplitAtExactTime) {
                onSplitAtExactTime(contextMenu.clip.id, playheadSec);
              } else {
                onSelectClip(contextMenu.clip.id);
                onSplitAtPlayhead();
              }
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Split Clip' : 'Cắt đoạn video'}</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isLight ? 'bg-[#F1F5F9] text-[#475569]' : 'bg-[#2A2D3A] text-[#A1A1AA]'}`}>
              Ctrl + B
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onReplaceClipMedia?.(contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Replace Clip' : 'Thay thế clip'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('open_location', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Reveal in Media Pool' : 'Hiện trong Kho phương tiện'}</span>
          </button>

          <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('edit_effects', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>{language === 'en' ? 'Edit Visual Effects' : 'Chỉnh sửa hiệu ứng'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onQuickAiAction?.('speed_ramp', contextMenu.clip.id);
              setContextMenu(null);
            }}
            className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
          >
            <span>
              {language === 'en'
                ? 'Show Speed Ramp Curve'
                : 'Chỉnh đường cong tốc độ (Speed Ramp)'}
            </span>
          </button>

          {onAutoBeats &&
            (contextMenu.clip.trackIndex === 1 || contextMenu.clip.mediaKind === 'audio') && (
              <>
                <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />
                <button
                  type="button"
                  onClick={() => {
                    onAutoBeats('beat1');
                    setContextMenu(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between text-amber-400 cursor-pointer`}
                >
                  <span>{language === 'en' ? '♪ Detect Audio Beats (PCM)' : '♪ Bắt nhịp Beat tự động (PCM)'}</span>
                </button>
                {onSnapClipsToBeats && timelineBeatGrid.timestamps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onSnapClipsToBeats(1);
                      setContextMenu(null);
                    }}
                    className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
                  >
                    <span>{language === 'en' ? '⚡ Snap Video Clips to Beats' : '⚡ Khớp các Clip Video vào Nhịp'}</span>
                  </button>
                )}
              </>
            )}

          {onUpdateClipQuickFields && (
            <>
              <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`} />
              <button
                type="button"
                onClick={() => {
                  onUpdateClipQuickFields(
                    contextMenu.clip.id,
                    { posX: 0, posY: 0, scale: 100, scaleX: 100, scaleY: 100, rotation: 0 },
                    `clip:${contextMenu.clip.id}:reset-tf`
                  );
                  setContextMenu(null);
                }}
                className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} flex items-center justify-between cursor-pointer`}
              >
                <span>{language === 'en' ? '⊡ Reset Transform (100%)' : '⊡ Đặt lại vị trí & Tỷ lệ (100%)'}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(contextMenu.clip.locked || trackLocks[contextMenu.clip.trackIndex])}
                onClick={() => {
                  const consumedSpan = computeClipConsumedSourceSpanSec(contextMenu.clip);
                  const maxLen =
                    contextMenu.clip.sourceDuration && contextMenu.clip.sourceDuration > 0
                      ? Math.max(0.4, contextMenu.clip.sourceDuration - (contextMenu.clip.sourceIn || 0))
                      : consumedSpan;
                  const origLen = Math.min(maxLen, consumedSpan);
                  onUpdateClipQuickFields(
                    contextMenu.clip.id,
                    { speed: 1.0, speedCurve: 'none', speedCurvePreset: 'none', speedRampPoints: undefined, speedCurveReversed: false, speedCurveRange: undefined, duration: Number(Math.max(0.4, origLen).toFixed(2)) },
                    `clip:${contextMenu.clip.id}:reset-spd`
                  );
                  setContextMenu(null);
                }}
                className={`w-full px-3 py-1.5 text-left ${isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#2B2F3E]'} disabled:opacity-40 flex items-center justify-between cursor-pointer`}
              >
                <span>{language === 'en' ? '⚡ Reset Speed (1.0x)' : '⚡ Khôi phục tốc độ gốc (1.0x)'}</span>
              </button>
              <div className="px-3 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#9CA3AF]">
                  {language === 'en' ? 'Tag:' : 'Nhãn màu:'}
                </span>
                <div className="flex items-center gap-1">
                  {['#0D9488', '#D97706', '#7C3AED', '#E11D48', '#2563EB', '#475569'].map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => {
                        onUpdateClipQuickFields(
                          contextMenu.clip.id,
                          { colorHex: swatch },
                          `clip:${contextMenu.clip.id}:color-tag`
                        );
                        setContextMenu(null);
                      }}
                      style={{ backgroundColor: swatch }}
                      aria-label={language === 'en' ? `Set clip color tag ${swatch}` : `Đổi màu thẻ clip ${swatch}`}
                      title={`Đổi màu thẻ clip (${swatch})`}
                      className={`w-3.5 h-3.5 rounded-full cursor-pointer border ${
                        contextMenu.clip.colorHex === swatch ? 'border-white scale-115' : 'border-black/40'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Docked Timeline Automation Popover (Anchored below top-right toolbar button) */}
      {showEditPilotPopover && (
        <div
          role="dialog"
          aria-label={language === 'en' ? 'Timeline Automation Functions' : 'Bảng chức năng tự động hóa Timeline'}
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-10 right-3 z-50 w-72 p-3 border rounded-xl shadow-2xl space-y-3 text-xs ${
            isLight
              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
              : 'bg-[#1E1F28] border-[#363948] text-[#E4E4E7]'
          }`}
        >
            <div className={`flex items-center justify-between border-b pb-1.5 ${
              isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'
            }`}>
              <span className={`font-bold flex items-center gap-1.5 ${
                isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'
              }`}>
                <span>
                  {language === 'en'
                    ? 'Functions — Timeline Automation'
                    : 'Chức năng — Tự động hóa Timeline'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setShowEditPilotPopover(false)}
                aria-label={language === 'en' ? 'Close functions popover' : 'Đóng bảng chức năng'}
                title={language === 'en' ? 'Close' : 'Đóng'}
                className={`cursor-pointer p-0.5 rounded ${
                  isLight ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                ✕
              </button>
            </div>

            {/* Smart Batch Shuffle X..Y */}
            <div className="space-y-1.5">
              <div className={`text-[11px] font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                {language === 'en'
                  ? '1. Shuffle Clips X..Y & Match Target Duration'
                  : '1. Đảo ngẫu nhiên Clip X..Y & Khớp thời lượng đích'}
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`text-[10px] ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                  {language === 'en' ? 'From' : 'Từ'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, videoClipsSorted.length)}
                  value={rangeStartIndex}
                  onChange={(e) => onRangeStartChange(Math.max(1, Number(e.target.value)))}
                  aria-label={language === 'en' ? 'From clip X' : 'Từ clip X'}
                  className={`w-11 px-1 py-0.5 text-[11px] font-mono text-center border rounded ${
                    isLight ? 'bg-[#F8FAFC] text-[#0F172A] border-[#CBD5E1]' : 'bg-[#121215] text-white border-[#32323A]'
                  }`}
                />
                <span className={`text-[10px] ${isLight ? 'text-[#64748B]' : 'text-[#71717A]'}`}>
                  {language === 'en' ? 'to' : 'đến'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, videoClipsSorted.length)}
                  value={rangeEndIndex}
                  onChange={(e) => onRangeEndChange(Math.max(1, Number(e.target.value)))}
                  aria-label={language === 'en' ? 'To clip Y' : 'Đến clip Y'}
                  className={`w-11 px-1 py-0.5 text-[11px] font-mono text-center border rounded ${
                    isLight ? 'bg-[#F8FAFC] text-[#0F172A] border-[#CBD5E1]' : 'bg-[#121215] text-white border-[#32323A]'
                  }`}
                />
                <span className={`text-[10px] ml-1 ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                  {language === 'en' ? 'Target(s):' : 'Đích(s):'}
                </span>
                <input
                  type="number"
                  min={0}
                  max={7200}
                  step={5}
                  value={targetDurationSec}
                  onChange={(e) => onTargetDurationChange(Math.max(0, Number(e.target.value)))}
                  aria-label={language === 'en' ? 'Target duration (sec)' : 'Thời lượng đích (giây)'}
                  className={`w-12 px-1 py-0.5 text-[11px] font-mono text-center border rounded ${
                    isLight ? 'bg-[#F8FAFC] text-[#0E7490] border-[#CBD5E1]' : 'bg-[#121215] text-[#00CAE0] border-[#32323A]'
                  }`}
                />
              </div>
              <button
                type="button"
                onClick={onShuffleRange}
                className="w-full py-1.5 bg-[#00CAE0] hover:bg-[#00F5D4] text-[#090D12] font-bold rounded flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>
                  {language === 'en'
                    ? 'Shuffle Clips on Timeline'
                    : 'Đảo ngẫu nhiên Clip trên Timeline'}
                </span>
              </button>
            </div>

            {/* Batch Trim */}
            <div className={`pt-2 border-t space-y-1.5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`}>
              <div className={`text-[11px] font-semibold ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                {language === 'en'
                  ? '2. Batch Trim (Keep Middle of Clip)'
                  : '2. Cắt hàng loạt (Lấy phần giữa clip)'}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[1.5, 2.0, 3.0, 5.0].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onBatchTrim(sec)}
                    aria-label={language === 'en' ? `Batch trim to ${sec} seconds` : `Cắt hàng loạt ${sec} giây`}
                    className={`py-1 text-[10px] font-mono hover:bg-[#00CAE0] hover:text-black rounded cursor-pointer ${
                      isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#2A2A32] text-[#E4E4E7]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={30}
                  value={minTrimSec}
                  onChange={(e) => setMinTrimSec(Number(e.target.value))}
                  aria-label={language === 'en' ? 'Minimum random trim duration (sec)' : 'Thời lượng cắt ngẫu nhiên tối thiểu (giây)'}
                  className={`w-14 px-1.5 py-0.5 text-[11px] font-mono border rounded ${
                    isLight ? 'bg-[#F8FAFC] text-[#0F172A] border-[#CBD5E1]' : 'bg-[#121216] text-white border-[#32323A]'
                  }`}
                />
                <span className={`text-xs ${isLight ? 'text-[#64748B]' : 'text-[#71717A]'}`}>→</span>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={60}
                  value={maxTrimSec}
                  onChange={(e) => setMaxTrimSec(Number(e.target.value))}
                  aria-label={language === 'en' ? 'Maximum random trim duration (sec)' : 'Thời lượng cắt ngẫu nhiên tối đa (giây)'}
                  className={`w-14 px-1.5 py-0.5 text-[11px] font-mono border rounded ${
                    isLight ? 'bg-[#F8FAFC] text-[#0F172A] border-[#CBD5E1]' : 'bg-[#121216] text-white border-[#32323A]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => onBatchTrim([minTrimSec, Math.max(minTrimSec, maxTrimSec)])}
                  className={`flex-1 py-0.5 text-[10px] font-semibold hover:bg-[#00CAE0] hover:text-black border border-[#00CAE0]/40 rounded cursor-pointer ${
                    isLight ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#2A2B36] text-[#00CAE0]'
                  }`}
                >
                  {language === 'en' ? 'Random' : 'Ngẫu nhiên'}
                </button>
              </div>
            </div>

            {/* Add Layer */}
            {onAddTrackLayer && (
              <div className={`pt-2 border-t grid grid-cols-3 gap-1 ${isLight ? 'border-[#E2E8F0]' : 'border-[#2D303E]'}`}>
                <button
                  type="button"
                  onClick={() => onAddTrackLayer('overlay')}
                  className={`py-1 text-[10px] hover:bg-[#00CAE0] hover:text-black rounded cursor-pointer ${
                    isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#252630]'
                  }`}
                >
                  {language === 'en' ? '+ PIP Layer' : '+ Layer PIP'}
                </button>
                <button
                  type="button"
                  onClick={() => onAddTrackLayer('text')}
                  className={`py-1 text-[10px] hover:bg-[#00CAE0] hover:text-black rounded cursor-pointer ${
                    isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#252630]'
                  }`}
                >
                  {language === 'en' ? '+ Text Layer' : '+ Layer Chữ'}
                </button>
                <button
                  type="button"
                  onClick={() => onAddTrackLayer('audio')}
                  className={`py-1 text-[10px] hover:bg-[#00CAE0] hover:text-black rounded cursor-pointer ${
                    isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#252630]'
                  }`}
                >
                  {language === 'en' ? '+ Audio Layer' : '+ Layer Nhạc'}
                </button>
              </div>
            )}
          </div>
      )}

    </section>
  );
};
