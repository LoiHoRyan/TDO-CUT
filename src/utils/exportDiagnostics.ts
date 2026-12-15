/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { computeCrossfadeGainsAtSeam } from './timelineEngine';

export interface ExportPreflightReport {
  webCodecsVideo: boolean;
  webCodecsAudio: boolean;
  offlineAudio: boolean;
  mediaRecorder: boolean;
  recommendedPipeline: 'webcodecs_mp4' | 'mediarecorder_fallback';
}

export type AudioOnlyFormatOption = 'wav' | 'aac' | 'opus' | 'mp3';

export interface AudioExportCapabilities {
  webCodecsAudioAac: boolean;
  webCodecsAudioOpus: boolean;
  mediaRecorderWebmOpus: boolean;
  mediaRecorderMp4Aac: boolean;
  mediaRecorderMp3: boolean;
}

export type AudioOnlyEncodingStrategy =
  | 'wav_pcm'
  | 'webcodecs_m4a_aac'
  | 'webcodecs_m4a_opus'
  | 'mediarecorder_webm_opus'
  | 'mediarecorder_m4a'
  | 'mediarecorder_mp3';

export interface AudioOnlyExportSpec {
  requestedFormat: AudioOnlyFormatOption;
  resolvedFormat: AudioOnlyFormatOption;
  strategy: AudioOnlyEncodingStrategy;
  extension: 'wav' | 'm4a' | 'webm' | 'mp3';
  mimeType: string;
  encoderCodec?: 'mp4a.40.2' | 'opus';
  muxerCodec?: 'aac' | 'opus';
  supportedDirectly: boolean;
  fallbackReason?: string;
}

export type ExportColorSpaceOption = 'Rec.709 SDR' | 'HLG HDR' | 'PQ HDR10';

export interface ColorSpaceExportMetadata {
  label: ExportColorSpaceOption;
  webCodecs: {
    primaries: 'bt709' | 'bt2020';
    transfer: 'bt709' | 'hlg' | 'pq';
    matrix: 'bt709' | 'bt2020-ncl';
    fullRange: boolean;
  };
  ffmpeg: {
    colorPrimaries: 'bt709' | 'bt2020';
    colorTrc: 'bt709' | 'arib-std-b67' | 'smpte2084';
    colorspace: 'bt709' | 'bt2020nc';
    colorRange: 'tv';
  };
}

export interface MotionTrackingTargetLayout {
  enabled: boolean;
  centerX: number;
  centerY: number;
  boxHalf: number;
  dotRadius: number;
  lineWidth: number;
}

export function probeBrowserExportCapabilities(): ExportPreflightReport {
  const g = typeof globalThis !== 'undefined' ? (globalThis as any) : {};
  const webCodecsVideo = typeof g.VideoEncoder === 'function' && typeof g.VideoFrame === 'function';
  const webCodecsAudio = typeof g.AudioEncoder === 'function' && typeof g.AudioData === 'function';
  const offlineAudio =
    typeof g.OfflineAudioContext === 'function' ||
    typeof g.webkitOfflineAudioContext === 'function';
  const mediaRecorder = typeof g.MediaRecorder === 'function';

  return {
    webCodecsVideo,
    webCodecsAudio,
    offlineAudio,
    mediaRecorder,
    recommendedPipeline:
      webCodecsVideo && webCodecsAudio && offlineAudio ? 'webcodecs_mp4' : 'mediarecorder_fallback',
  };
}

/**
 * Probes actual browser capabilities for standalone audio-only encoding
 * (WebCodecs AAC/Opus + MediaRecorder WebM/Opus/MP4/MP3).
 */
export async function probeAudioOnlyCapabilities(): Promise<AudioExportCapabilities> {
  const g = typeof globalThis !== 'undefined' ? (globalThis as any) : {};
  let webCodecsAudioAac = false;
  let webCodecsAudioOpus = false;

  if (typeof g.AudioEncoder === 'function' && typeof g.AudioData === 'function') {
    for (const sampleRate of [48000, 44100]) {
      try {
        const res = await g.AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          numberOfChannels: 2,
          sampleRate,
          bitrate: 192_000,
        });
        if (res?.supported) {
          webCodecsAudioAac = true;
          break;
        }
      } catch {
        // Ignore unsupported config errors
      }
    }

    try {
      const opusRes = await g.AudioEncoder.isConfigSupported({
        codec: 'opus',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 192_000,
      });
      webCodecsAudioOpus = Boolean(opusRes?.supported);
    } catch {
      webCodecsAudioOpus = false;
    }
  }

  const isSupported = (mime: string): boolean => {
    try {
      return (
        typeof g.MediaRecorder === 'function' &&
        typeof g.MediaRecorder.isTypeSupported === 'function' &&
        Boolean(g.MediaRecorder.isTypeSupported(mime))
      );
    } catch {
      return false;
    }
  };

  return {
    webCodecsAudioAac,
    webCodecsAudioOpus,
    mediaRecorderWebmOpus: isSupported('audio/webm;codecs=opus') || isSupported('audio/webm'),
    mediaRecorderMp4Aac: isSupported('audio/mp4;codecs=mp4a.40.2') || isSupported('audio/mp4'),
    mediaRecorderMp3: isSupported('audio/mpeg'),
  };
}

/**
 * Resolves honest browser encoding strategy, MIME type, and file extension for standalone audio export.
 * Never silently ignores a selected format to emit a mismatched `.wav` file without reporting why.
 */
export function resolveAudioOnlyExportSpec(
  requestedFormat: AudioOnlyFormatOption | string,
  capabilities: AudioExportCapabilities
): AudioOnlyExportSpec {
  const normalized: AudioOnlyFormatOption =
    requestedFormat === 'aac' ||
    requestedFormat === 'opus' ||
    requestedFormat === 'mp3' ||
    requestedFormat === 'wav'
      ? requestedFormat
      : 'wav';

  if (normalized === 'wav') {
    return {
      requestedFormat: 'wav',
      resolvedFormat: 'wav',
      strategy: 'wav_pcm',
      extension: 'wav',
      mimeType: 'audio/wav',
      supportedDirectly: true,
    };
  }

  if (normalized === 'aac') {
    if (capabilities.webCodecsAudioAac) {
      return {
        requestedFormat: 'aac',
        resolvedFormat: 'aac',
        strategy: 'webcodecs_m4a_aac',
        extension: 'm4a',
        mimeType: 'audio/mp4',
        encoderCodec: 'mp4a.40.2',
        muxerCodec: 'aac',
        supportedDirectly: true,
      };
    }
    if (capabilities.mediaRecorderMp4Aac) {
      return {
        requestedFormat: 'aac',
        resolvedFormat: 'aac',
        strategy: 'mediarecorder_m4a',
        extension: 'm4a',
        mimeType: 'audio/mp4',
        supportedDirectly: true,
      };
    }
    return {
      requestedFormat: 'aac',
      resolvedFormat: 'wav',
      strategy: 'wav_pcm',
      extension: 'wav',
      mimeType: 'audio/wav',
      supportedDirectly: false,
      fallbackReason: 'AAC encoder unavailable in this browser; exported lossless WAV PCM instead.',
    };
  }

  if (normalized === 'opus') {
    if (capabilities.mediaRecorderWebmOpus) {
      return {
        requestedFormat: 'opus',
        resolvedFormat: 'opus',
        strategy: 'mediarecorder_webm_opus',
        extension: 'webm',
        mimeType: 'audio/webm;codecs=opus',
        supportedDirectly: true,
      };
    }
    if (capabilities.webCodecsAudioOpus) {
      return {
        requestedFormat: 'opus',
        resolvedFormat: 'opus',
        strategy: 'webcodecs_m4a_opus',
        extension: 'm4a',
        mimeType: 'audio/mp4',
        encoderCodec: 'opus',
        muxerCodec: 'opus',
        supportedDirectly: true,
      };
    }
    return {
      requestedFormat: 'opus',
      resolvedFormat: 'wav',
      strategy: 'wav_pcm',
      extension: 'wav',
      mimeType: 'audio/wav',
      supportedDirectly: false,
      fallbackReason: 'Opus encoder unavailable in this browser; exported lossless WAV PCM instead.',
    };
  }

  // normalized === 'mp3': browsers rarely expose native MP3 MediaRecorder encoders
  if (capabilities.mediaRecorderMp3) {
    return {
      requestedFormat: 'mp3',
      resolvedFormat: 'mp3',
      strategy: 'mediarecorder_mp3',
      extension: 'mp3',
      mimeType: 'audio/mpeg',
      supportedDirectly: true,
    };
  }
  if (capabilities.webCodecsAudioAac) {
    return {
      requestedFormat: 'mp3',
      resolvedFormat: 'aac',
      strategy: 'webcodecs_m4a_aac',
      extension: 'm4a',
      mimeType: 'audio/mp4',
      encoderCodec: 'mp4a.40.2',
      muxerCodec: 'aac',
      supportedDirectly: false,
      fallbackReason: 'Browser does not support native MP3 encoding; exported M4A/AAC instead.',
    };
  }
  if (capabilities.mediaRecorderWebmOpus) {
    return {
      requestedFormat: 'mp3',
      resolvedFormat: 'opus',
      strategy: 'mediarecorder_webm_opus',
      extension: 'webm',
      mimeType: 'audio/webm;codecs=opus',
      supportedDirectly: false,
      fallbackReason: 'Browser does not support native MP3 encoding; exported WebM/Opus instead.',
    };
  }
  return {
    requestedFormat: 'mp3',
    resolvedFormat: 'wav',
    strategy: 'wav_pcm',
    extension: 'wav',
    mimeType: 'audio/wav',
    supportedDirectly: false,
    fallbackReason: 'Browser does not support native MP3 encoding; exported lossless WAV PCM instead.',
  };
}

/**
 * Maps Studio color space selector values into WebCodecs VideoColorSpaceInit and FFmpeg color metadata.
 */
export function resolveColorSpaceExportMetadata(
  colorSpace: ExportColorSpaceOption | string
): ColorSpaceExportMetadata {
  if (colorSpace === 'HLG HDR') {
    return {
      label: 'HLG HDR',
      webCodecs: {
        primaries: 'bt2020',
        transfer: 'hlg',
        matrix: 'bt2020-ncl',
        fullRange: false,
      },
      ffmpeg: {
        colorPrimaries: 'bt2020',
        colorTrc: 'arib-std-b67',
        colorspace: 'bt2020nc',
        colorRange: 'tv',
      },
    };
  }
  if (colorSpace === 'PQ HDR10') {
    return {
      label: 'PQ HDR10',
      webCodecs: {
        primaries: 'bt2020',
        transfer: 'pq',
        matrix: 'bt2020-ncl',
        fullRange: false,
      },
      ffmpeg: {
        colorPrimaries: 'bt2020',
        colorTrc: 'smpte2084',
        colorspace: 'bt2020nc',
        colorRange: 'tv',
      },
    };
  }
  return {
    label: 'Rec.709 SDR',
    webCodecs: {
      primaries: 'bt709',
      transfer: 'bt709',
      matrix: 'bt709',
      fullRange: false,
    },
    ffmpeg: {
      colorPrimaries: 'bt709',
      colorTrc: 'bt709',
      colorspace: 'bt709',
      colorRange: 'tv',
    },
  };
}

/**
 * Keeps MatrixBatchGeneratorModal endOrder synchronized when maxClipCount grows or shrinks.
 */
export function syncMatrixEndOrder(
  prevEndOrder: number,
  prevMaxClipCount: number,
  nextMaxClipCount: number
): number {
  const safePrevMax = Math.max(1, Math.round(prevMaxClipCount || 1));
  const safeNextMax = Math.max(1, Math.round(nextMaxClipCount || 1));
  const safePrevEnd = Math.max(1, Math.round(prevEndOrder || 1));

  if (safePrevEnd === safePrevMax || safePrevEnd <= 1 || safePrevEnd > safeNextMax) {
    return safeNextMax;
  }
  return safePrevEnd;
}

/**
 * Computes incoming/outgoing fade & equalPowerCrossfade gain multiplier for a clip at clipElapsedSec,
 * matching VideoPreviewCanvas audio playback parity.
 */
export function computeClipAudioFadeAndCrossfadeGain(
  clip: {
    duration: number;
    fadeIn?: number;
    fadeOut?: number;
    transitionType?: string;
    transitionDuration?: number;
    equalPowerCrossfade?: boolean;
  },
  nextSameTrackClip:
    | {
        transitionType?: string;
        transitionDuration?: number;
        equalPowerCrossfade?: boolean;
      }
    | undefined,
  clipElapsedSec: number
): number {
  const dur = Math.max(0.01, Number.isFinite(clip.duration) ? clip.duration : 0.01);
  const elapsed = Math.max(0, Math.min(dur, Number.isFinite(clipElapsedSec) ? clipElapsedSec : 0));
  let fadeIn = Math.max(0, clip.fadeIn || 0);
  let fadeOut = Math.max(0, clip.fadeOut || 0);
  if (fadeIn + fadeOut > dur && dur > 0) {
    const scale = dur / (fadeIn + fadeOut);
    fadeIn *= scale;
    fadeOut *= scale;
  }

  let gain = 1;
  if (fadeIn > 0 && elapsed < fadeIn) {
    gain *= Math.max(0, elapsed / fadeIn);
  } else if (
    clip.transitionType &&
    clip.transitionType !== 'none' &&
    clip.equalPowerCrossfade !== false
  ) {
    const trDur = Math.max(0.1, clip.transitionDuration || 0.8);
    if (elapsed < trDur) {
      gain *= computeCrossfadeGainsAtSeam(elapsed / trDur, true).incomingGain;
    }
  }

  const remaining = dur - elapsed;
  if (fadeOut > 0 && remaining < fadeOut) {
    gain *= Math.max(0, remaining / fadeOut);
  } else if (
    nextSameTrackClip &&
    nextSameTrackClip.transitionType &&
    nextSameTrackClip.transitionType !== 'none' &&
    nextSameTrackClip.equalPowerCrossfade !== false
  ) {
    const trDur = Math.max(0.1, nextSameTrackClip.transitionDuration || 0.8);
    if (remaining < trDur) {
      gain *= computeCrossfadeGainsAtSeam(1 - remaining / trDur, true).outgoingGain;
    }
  }

  return Math.max(0, Math.min(1, gain));
}

/**
 * Computes the Motion Tracking target reticle box geometry in Export canvas space,
 * matching VideoPreviewCanvas preview parity.
 */
export function computeMotionTrackingTargetLayout(
  clip:
    | {
        motionTracking?: boolean;
        motionTrackingActive?: boolean;
        motionTrackingEnabled?: boolean;
        trackingTargetX?: number;
        trackingTargetY?: number;
      }
    | null
    | undefined,
  canvasWidth: number,
  canvasHeight: number,
  dpiScale: number
): MotionTrackingTargetLayout | null {
  if (
    !clip ||
    !(clip.motionTracking || clip.motionTrackingActive || clip.motionTrackingEnabled)
  ) {
    return null;
  }
  const safeDpi = Math.max(
    0.5,
    Number.isFinite(dpiScale) ? dpiScale : Math.max(canvasWidth, canvasHeight) / 1920
  );
  const tx = Number.isFinite(clip.trackingTargetX) ? Number(clip.trackingTargetX) : 0;
  const ty = Number.isFinite(clip.trackingTargetY) ? Number(clip.trackingTargetY) : 0;
  return {
    enabled: true,
    centerX: canvasWidth / 2 + tx * safeDpi,
    centerY: canvasHeight / 2 + ty * safeDpi,
    boxHalf: 48 * safeDpi,
    dotRadius: 6 * safeDpi,
    lineWidth: Math.max(1.5, 2 * safeDpi),
  };
}

/**
 * Computes tracking target positional offset for overlays with motionTracking enabled.
 */
export function computeMotionTrackingOverlayOffset(
  overlayClip:
    | {
        motionTracking?: boolean;
        motionTrackingActive?: boolean;
        motionTrackingEnabled?: boolean;
        trackingTargetX?: number;
        trackingTargetY?: number;
      }
    | null
    | undefined,
  activeVideoClip:
    | {
        motionTracking?: boolean;
        motionTrackingActive?: boolean;
        motionTrackingEnabled?: boolean;
        trackingTargetX?: number;
        trackingTargetY?: number;
      }
    | null
    | undefined,
  dpiScale: number
): { offsetX: number; offsetY: number } {
  if (
    !overlayClip ||
    !(
      overlayClip.motionTracking ||
      overlayClip.motionTrackingActive ||
      overlayClip.motionTrackingEnabled
    )
  ) {
    return { offsetX: 0, offsetY: 0 };
  }
  const safeDpi = Math.max(0.5, Number.isFinite(dpiScale) ? dpiScale : 1);
  const parentActive = Boolean(
    activeVideoClip &&
      (activeVideoClip.motionTracking ||
        activeVideoClip.motionTrackingActive ||
        activeVideoClip.motionTrackingEnabled)
  );
  const tx =
    Number.isFinite(overlayClip.trackingTargetX) && overlayClip.trackingTargetX !== 0
      ? Number(overlayClip.trackingTargetX)
      : parentActive && Number.isFinite(activeVideoClip?.trackingTargetX)
      ? Number(activeVideoClip!.trackingTargetX)
      : 0;
  const ty =
    Number.isFinite(overlayClip.trackingTargetY) && overlayClip.trackingTargetY !== 0
      ? Number(overlayClip.trackingTargetY)
      : parentActive && Number.isFinite(activeVideoClip?.trackingTargetY)
      ? Number(activeVideoClip!.trackingTargetY)
      : 0;
  return {
    offsetX: tx * safeDpi,
    offsetY: ty * safeDpi,
  };
}

/**
 * Computes exact bitrate floor in bps ensuring high-motion mobile & desktop MP4 exports never look muddy.
 */
export function resolveExportBitrateFloorBps(
  width: number,
  height: number,
  fps: number,
  qualityPreset: 'low' | 'medium' | 'high' | 'ultra' = 'high'
): number {
  const pixels = Math.max(320 * 240, width * height);
  const fpsFactor = Math.max(0.8, Math.min(2.0, fps / 30));
  const presetMult =
    qualityPreset === 'ultra' ? 1.45 : qualityPreset === 'high' ? 1.15 : qualityPreset === 'medium' ? 0.85 : 0.6;

  // Base floor: ~10 Mbps at 1080p30 High, ~20 Mbps at 2K, ~35 Mbps at 4K
  const base1080 = pixels >= 3840 * 2160 ? 32_000_000 : pixels >= 2560 * 1440 ? 18_500_000 : pixels >= 1920 * 1080 ? 11_000_000 : 6_500_000;
  return Math.round(base1080 * fpsFactor * presetMult);
}

/**
 * Ensures frame 0 is always forced as IDR keyframe aligned at PTS=0us to avoid 0.8s player startup freeze.
 */
export function buildFrameEncodeTiming(
  frameIdx: number,
  fps: number,
  keyframeIntervalFrames: number = 30
): { timestampUs: number; durationUs: number; keyFrame: boolean } {
  const safeFps = Math.max(15, Math.min(120, Math.round(fps || 30)));
  const frameDurationUs = Math.round(1_000_000 / safeFps);
  const timestampUs = Math.round((frameIdx / safeFps) * 1_000_000);
  const keyFrame = frameIdx === 0 || frameIdx % Math.max(1, keyframeIntervalFrames) === 0;
  return { timestampUs, durationUs: frameDurationUs, keyFrame };
}
