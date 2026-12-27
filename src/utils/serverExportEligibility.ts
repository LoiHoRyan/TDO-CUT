/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collectSequentialExportVideoClips,
  computeActiveTimelineDurationSec,
  isAudioTimelineClip,
  isImageMediaClip,
  type GlobalAdjustmentLayer,
  type TimelineClip,
} from './timelineEngine';
import { hasInlineKeywordMarkup } from './vietnameseCaptions';

export type ServerExportBlockReason =
  | 'no_main_video'
  | 'hidden_main_track'
  | 'non_video_main_clip'
  | 'timeline_gap_or_overlap'
  | 'timeline_longer_than_video'
  | 'source_shorter_than_clip'
  | 'unsupported_main_clip_property'
  | 'unsupported_overlay_property'
  | 'unsupported_audio_property'
  | 'unsupported_layer'
  | 'overlapping_subtitles'
  | 'global_adjustments'
  | 'blurred_padding'
  | 'hdr_color_space';

export interface ServerExportEligibility {
  eligible: boolean;
  reason?: ServerExportBlockReason;
  clipId?: string;
  /** Clip property that the server renderer cannot reproduce. */
  property?: string;
}

export interface ServerExportContext {
  trackHidden?: Record<number, boolean>;
  trackMuted?: Record<number, boolean>;
  globalAdjustments?: GlobalAdjustmentLayer | null;
  blurredPadding916?: boolean;
  colorSpace?: string;
}

/** Accumulated drift between the timeline and back-to-back concatenation that stays imperceptible. */
const TIMELINE_TOLERANCE_SEC = 0.05;
const SOURCE_TOLERANCE_SEC = 0.1;

/**
 * Main-track properties that the server handles, or that never change the rendered result.
 * Everything else must be neutral, so a newly added effect falls back to the browser renderer
 * instead of silently disappearing from the exported file.
 */
const MAIN_CLIP_SAFE_KEYS = new Set<string>([
  // Identity, source and bookkeeping
  'id', 'name', 'filePath', 'mediaKind', 'mediaStorageKey', 'mediaCardId', 'trackIndex', 'startTime',
  'duration', 'sourceIn', 'sourceDuration', 'colorHex', 'thumbnailSeed', 'thumbnailDataUrl', 'thumbnailUrl',
  'videoObjectUrl', 'audioObjectUrl', 'mediaUrl', 'mediaWidth', 'mediaHeight', 'fileSizeBytes',
  'sourceFileSizeBytes', 'nativeAspectRatio', 'waveformPeaks', 'isSample', 'isCompoundClip', 'groupId',
  'linkedClipId', 'locked', 'layerOrder', 'beatMarkers', 'detectedBpm', 'beatConfidence', 'metadata', 'cropRatio', 'cropAspectPreset',
  'proxyUrl', 'proxyStatus', 'proxyTier', 'proxyWidth', 'proxyHeight', 'proxyCacheKey',
  // Reproduced by the server
  'scale', 'flipH', 'flipV', 'speed', 'volume', 'muted',
  // Checked separately
  'uniformScale', 'keepPitch',
  // Only meaningful together with a master switch that is itself checked
  'scaleX', 'scaleY', 'transitionDuration', 'transitionSoftness', 'transitionDirectionDeg', 'equalPowerCrossfade', 'duckingDepthPercent', 'loudnessTargetLufs',
  'relightIntensity', 'hslColor', 'protectSkinTone', 'chromaColor', 'chromaTolerance', 'chromaSmoothness', 'chromaSpill', 'cutoutStrokeColor',
  'maskFeather', 'maskInvert', 'maskCenterX', 'maskCenterY', 'maskWidth', 'maskHeight', 'maskRotation', 'maskCornerRadius', 'trackingTargetX', 'trackingTargetY',
  'animationInDuration', 'animationOutDuration', 'visualEffectIntensity',
  // Only drawn for PIP or text clips
  'cornerRadius', 'borderWidth', 'borderColor', 'fontFamily', 'fontSize', 'textBold', 'textItalic',
  'textUnderline', 'textAlign', 'textColor', 'textStrokeColor', 'textStrokeWidth', 'textBgColor',
  'textBgOpacity', 'textShadow', 'textShadowColor', 'textShadowBlur', 'textCurveDeg', 'letterSpacing',
  'lineHeight', 'textAnimIn', 'textAnimOut', 'textAnimLoop', 'textAnimInDuration', 'textAnimOutDuration',
  'karaokeStyle', 'karaokeColor', 'keywordHighlightColor', 'keywordBgColor', 'keywordScale', 'wordTimings',
]);

/** Layer effects that apply to the whole frame or need per-frame rendering. */
const LAYER_EFFECT_KEYS = ['visualEffect', 'filterPreset', 'motifConfig', 'vfx3dConfig'] as const;

/** Text and stickers are sent as pre-rendered sprites, so anything drawn per letter or over time is lost. */
const OVERLAY_UNSUPPORTED_KEYS = [
  ...LAYER_EFFECT_KEYS,
  'keyframes', 'animIn', 'animationIn', 'animationOut', 'animationCombo', 'blendMode',
  'textAnimIn', 'textAnimOut', 'textAnimLoop', 'karaokeStyle', 'textCurveDeg',
  'motionTracking', 'motionTrackingActive', 'motionTrackingEnabled',
  'removeBg', 'autoCutout', 'maskType', 'speedRampPoints', 'speedCurveReversed',
] as const;

const AUDIO_UNSUPPORTED_KEYS = [
  ...LAYER_EFFECT_KEYS,
  'keyframes', 'speedCurve', 'speedCurvePreset', 'speedRampPoints', 'speedCurveReversed', 'reversed', 'isFrozenFrame', 'fadeIn', 'fadeOut',
  'noiseReduction', 'normalizeLoudness', 'loudnessNormalize', 'enhanceVoice', 'audioDucking',
  'eqLowDb', 'eqMidDb', 'eqHighDb', 'vocalIsolation', 'voiceChanger', 'voiceEffect', 'transitionType',
] as const;

function isNeutralValue(key: string, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (key === 'opacity') return value === 100;
  if (value === false || value === 0 || value === '') return true;
  if (typeof value === 'string') {
    return value === 'none' || value === 'off' || value === 'normal' || value === 'source-over';
  }
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

function findNonNeutralKey(clip: TimelineClip, keys: readonly string[]): string | undefined {
  const record = clip as unknown as Record<string, unknown>;
  return keys.find((key) => !isNeutralValue(key, record[key]));
}

function findUnsupportedMainClipProperty(clip: TimelineClip): string | undefined {
  const unsafeKeys = Object.keys(clip).filter((key) => !MAIN_CLIP_SAFE_KEYS.has(key));
  const unsupported = findNonNeutralKey(clip, unsafeKeys);
  if (unsupported) return unsupported;
  if (clip.uniformScale === false) return 'uniformScale';
  const scale = clip.scale ?? 100;
  if (scale < 10 || scale > 500) return 'scale';
  const speed = clip.speed || 1;
  if (speed < 0.25 || speed > 4) return 'speed';
  // The server always preserves pitch when it changes speed
  if (clip.keepPitch === false && Math.abs(speed - 1) > 0.01) return 'keepPitch';
  return undefined;
}

/**
 * Decides whether the server FFmpeg pipeline reproduces the project exactly as previewed.
 *
 * The server concatenates main-track videos back to back, then adds static sprites and plain audio.
 * Projects that need more than that must use the browser renderer.
 */
export function checkServerExportEligibility(
  clips: TimelineClip[],
  context: ServerExportContext = {}
): ServerExportEligibility {
  const { trackHidden = {}, trackMuted = {}, globalAdjustments, blurredPadding916, colorSpace } = context;
  const blocked = (
    reason: ServerExportBlockReason,
    clip?: TimelineClip,
    property?: string
  ): ServerExportEligibility => ({
    eligible: false,
    reason,
    ...(clip ? { clipId: clip.id } : {}),
    ...(property ? { property } : {}),
  });

  if (blurredPadding916) return blocked('blurred_padding');
  if (colorSpace && colorSpace !== 'Rec.709 SDR') return blocked('hdr_color_space');
  if (globalAdjustments?.enabled) {
    // lutName is only a UI label; the look itself lives in the numeric values
    const { enabled: _enabled, lutName: _lutName, ...values } = globalAdjustments;
    if (Object.entries(values).some(([key, value]) => !isNeutralValue(key, value))) {
      return blocked('global_adjustments');
    }
  }

  const mainClips = collectSequentialExportVideoClips(clips);
  if (mainClips.length === 0) return blocked('no_main_video');

  let concatenatedEndSec = 0;
  for (const clip of mainClips) {
    if (trackHidden[clip.trackIndex]) return blocked('hidden_main_track', clip);
    if (isImageMediaClip(clip) || isAudioTimelineClip(clip)) return blocked('non_video_main_clip', clip);
    const property = findUnsupportedMainClipProperty(clip);
    if (property) return blocked('unsupported_main_clip_property', clip, property);
    if (Math.abs(clip.startTime - concatenatedEndSec) > TIMELINE_TOLERANCE_SEC) {
      return blocked('timeline_gap_or_overlap', clip);
    }
    const sourceEndSec = (clip.sourceIn || 0) + clip.duration * (clip.speed || 1);
    if (clip.sourceDuration && sourceEndSec > clip.sourceDuration + SOURCE_TOLERANCE_SEC) {
      return blocked('source_shorter_than_clip', clip);
    }
    concatenatedEndSec += clip.duration;
  }
  if (computeActiveTimelineDurationSec(clips) > concatenatedEndSec + TIMELINE_TOLERANCE_SEC) {
    return blocked('timeline_longer_than_video');
  }

  const mainIds = new Set(mainClips.map((c) => c.id));
  const subtitles: TimelineClip[] = [];
  for (const clip of clips) {
    if (clip.disabled || mainIds.has(clip.id)) continue;
    const isOverlay = Boolean(clip.subtitleText || clip.stickerEmoji);
    const isAudio = Boolean(clip.mediaUrl) && (clip.trackIndex === 1 || isAudioTimelineClip(clip));
    const isHidden = Boolean(trackHidden[clip.trackIndex]);

    if (isOverlay && !isHidden) {
      const property =
        findNonNeutralKey(clip, OVERLAY_UNSUPPORTED_KEYS) ||
        (hasInlineKeywordMarkup(clip.subtitleText) ? 'subtitleText' : undefined);
      if (property) return blocked('unsupported_overlay_property', clip, property);
      if (clip.subtitleText) subtitles.push(clip);
    }
    if (isAudio && !trackMuted[clip.trackIndex] && !clip.muted && (clip.volume ?? 100) > 0) {
      const property =
        Math.abs((clip.speed || 1) - 1) > 0.01 ? 'speed' : findNonNeutralKey(clip, AUDIO_UNSUPPORTED_KEYS);
      if (property) return blocked('unsupported_audio_property', clip, property);
    }
    if (!isOverlay && !isAudio) {
      // PIP media still contributes audio on hidden tracks server-side; other hidden layers draw nothing
      if (clip.mediaUrl || !isHidden) return blocked('unsupported_layer', clip);
    }
    if (isAudio && !isOverlay && !isHidden) {
      const property = findNonNeutralKey(clip, LAYER_EFFECT_KEYS);
      if (property) return blocked('unsupported_layer', clip, property);
    }
  }

  // The browser renderer stacks simultaneous subtitles into lanes; the server would draw them on top of each other
  subtitles.sort((a, b) => a.startTime - b.startTime);
  let latestSubtitleEndSec = -Infinity;
  for (const subtitle of subtitles) {
    if (subtitle.startTime < latestSubtitleEndSec - 0.001) return blocked('overlapping_subtitles', subtitle);
    latestSubtitleEndSec = Math.max(latestSubtitleEndSec, subtitle.startTime + subtitle.duration);
  }

  return { eligible: true };
}
