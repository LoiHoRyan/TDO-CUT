/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ExportPreflightReport {
  webCodecsVideo: boolean;
  webCodecsAudio: boolean;
  offlineAudio: boolean;
  mediaRecorder: boolean;
  recommendedPipeline: 'webcodecs_mp4' | 'mediarecorder_fallback';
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
