/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ExportPlatformPresetId =
  | 'tiktok-1080p-60'
  | 'youtube-4k'
  | 'shorts-9-16'
  | 'instagram-4-5'
  | 'web-compact';

export type ExportContainerFormat = 'mp4' | 'webm';
export type ExportVideoCodec = 'h264' | 'hevc' | 'av1' | 'vp9';
export type ExportAudioCodec = 'aac' | 'opus';

export interface ExportPlatformPreset {
  id: ExportPlatformPresetId;
  name: string;
  platform: 'tiktok' | 'youtube' | 'youtube-shorts' | 'instagram' | 'web';
  aspectRatio: string;
  width: number;
  height: number;
  fps: number;
  container: ExportContainerFormat;
  videoCodec: ExportVideoCodec;
  webCodecsVideoCodec: string;
  targetVideoBitrateKbps: number;
  maxVideoBitrateKbps: number;
  gopIntervalSec: number;
  audioCodec: ExportAudioCodec;
  audioBitrateKbps: number;
  audioSampleRateHz: 48000 | 44100;
  audioChannels: 1 | 2;
  maxDurationSec?: number;
  maxFileSizeMb?: number;
}

export interface ResolveExportConfigOverrides {
  fps?: number;
  codec?: ExportVideoCodec;
  qualityScale?: number;
  gopSeconds?: number;
  durationSec?: number;
  audioBitrateKbps?: number;
  audioSampleRateHz?: 48000 | 44100;
  muteAudio?: boolean;
}

export interface ResolvedPlatformExportConfig {
  preset: ExportPlatformPreset;
  width: number;
  height: number;
  fps: number;
  container: ExportContainerFormat;
  videoCodec: ExportVideoCodec;
  webCodecsVideoCodec: string;
  videoBitrateKbps: number;
  videoBitrateBps: number;
  maxBitrateKbps: number;
  gopSeconds: number;
  gopFrames: number;
  audioCodec: ExportAudioCodec;
  audioBitrateKbps: number;
  audioBitrateBps: number;
  audioSampleRateHz: 48000 | 44100;
  audioChannels: 1 | 2;
  totalBitrateKbps: number;
  estimatedFileSizeMb: number | null;
  exceedsPlatformDurationLimit: boolean;
  exceedsPlatformFileLimit: boolean;
  warnings: string[];
}

export const EXPORT_PLATFORM_PRESETS: readonly ExportPlatformPreset[] = [
  {
    id: 'tiktok-1080p-60',
    name: 'TikTok 1080p 60fps',
    platform: 'tiktok',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    fps: 60,
    container: 'mp4',
    videoCodec: 'h264',
    webCodecsVideoCodec: 'avc1.64002a',
    targetVideoBitrateKbps: 14_000,
    maxVideoBitrateKbps: 20_000,
    gopIntervalSec: 2,
    audioCodec: 'aac',
    audioBitrateKbps: 192,
    audioSampleRateHz: 48000,
    audioChannels: 2,
    maxDurationSec: 600,
    maxFileSizeMb: 287.6,
  },
  {
    id: 'youtube-4k',
    name: 'YouTube 4K',
    platform: 'youtube',
    aspectRatio: '16:9',
    width: 3840,
    height: 2160,
    fps: 60,
    container: 'mp4',
    videoCodec: 'hevc',
    webCodecsVideoCodec: 'hvc1.1.6.L153.90',
    targetVideoBitrateKbps: 42_000,
    maxVideoBitrateKbps: 68_000,
    gopIntervalSec: 2,
    audioCodec: 'aac',
    audioBitrateKbps: 320,
    audioSampleRateHz: 48000,
    audioChannels: 2,
  },
  {
    id: 'shorts-9-16',
    name: 'Shorts 9:16',
    platform: 'youtube-shorts',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    fps: 60,
    container: 'mp4',
    videoCodec: 'h264',
    webCodecsVideoCodec: 'avc1.64002a',
    targetVideoBitrateKbps: 15_000,
    maxVideoBitrateKbps: 24_000,
    gopIntervalSec: 2,
    audioCodec: 'aac',
    audioBitrateKbps: 192,
    audioSampleRateHz: 48000,
    audioChannels: 2,
    maxDurationSec: 180,
  },
  {
    id: 'instagram-4-5',
    name: 'Instagram 4:5',
    platform: 'instagram',
    aspectRatio: '4:5',
    width: 1080,
    height: 1350,
    fps: 30,
    container: 'mp4',
    videoCodec: 'h264',
    webCodecsVideoCodec: 'avc1.640028',
    targetVideoBitrateKbps: 8_500,
    maxVideoBitrateKbps: 14_000,
    gopIntervalSec: 2,
    audioCodec: 'aac',
    audioBitrateKbps: 160,
    audioSampleRateHz: 48000,
    audioChannels: 2,
    maxDurationSec: 90,
    maxFileSizeMb: 650,
  },
  {
    id: 'web-compact',
    name: 'Web Compact',
    platform: 'web',
    aspectRatio: '16:9',
    width: 1280,
    height: 720,
    fps: 30,
    container: 'webm',
    videoCodec: 'vp9',
    webCodecsVideoCodec: 'vp09.00.31.08',
    targetVideoBitrateKbps: 3_200,
    maxVideoBitrateKbps: 5_000,
    gopIntervalSec: 3,
    audioCodec: 'opus',
    audioBitrateKbps: 128,
    audioSampleRateHz: 48000,
    audioChannels: 2,
  },
];

const CODEC_EFFICIENCY_FACTOR: Record<ExportVideoCodec, number> = {
  h264: 1.0,
  vp9: 0.78,
  hevc: 0.72,
  av1: 0.62,
};

const WEBCODECS_STRING_BY_CODEC: Record<ExportVideoCodec, string> = {
  h264: 'avc1.64002a',
  hevc: 'hvc1.1.6.L150.90',
  av1: 'av01.0.08M.08',
  vp9: 'vp09.00.41.08',
};

/**
 * Finds a built-in export platform preset by its id or display name (case-insensitive).
 */
export function getExportPlatformPreset(idOrName: string): ExportPlatformPreset | undefined {
  const normalized = typeof idOrName === 'string' ? idOrName.trim().toLowerCase() : '';
  if (!normalized) return undefined;
  return EXPORT_PLATFORM_PRESETS.find(
    (p) => p.id.toLowerCase() === normalized || p.name.toLowerCase() === normalized
  );
}

/**
 * Calculates keyframe interval in frames from FPS and GOP duration in seconds.
 */
export function calculateGopFrames(fps: number, gopSeconds: number = 2): number {
  const safeFps = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? fps : 30;
  const safeGopSec =
    typeof gopSeconds === 'number' && Number.isFinite(gopSeconds) && gopSeconds > 0
      ? gopSeconds
      : 2;
  return Math.max(1, Math.round(safeFps * safeGopSec));
}

/**
 * Estimates final muxed file size in MB from duration and combined audio/video bitrates.
 */
export function calculateEstimatedExportSizeMb(
  durationSec: number,
  videoBitrateKbps: number,
  audioBitrateKbps: number
): number {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const totalKbps = Math.max(0, videoBitrateKbps) + Math.max(0, audioBitrateKbps);
  // 1 MB = 1_000_000 bytes = 8_000 kilobits (decimal MB, matching social platform upload limits)
  const sizeMb = (totalKbps * durationSec) / 8_000;
  return Math.round(sizeMb * 100) / 100;
}

/**
 * Resolves a complete, encoder-ready platform export configuration (bitrates, GOP frames, audio config,
 * and platform duration/size limit diagnostics) from a preset ID, name, or custom preset object.
 */
export function resolvePlatformExportConfig(
  presetOrId: ExportPlatformPresetId | ExportPlatformPreset | string,
  overrides: ResolveExportConfigOverrides = {}
): ResolvedPlatformExportConfig {
  const preset =
    typeof presetOrId === 'string' ? getExportPlatformPreset(presetOrId) : presetOrId;
  if (!preset) {
    throw new Error(`Unknown export platform preset: "${String(presetOrId)}"`);
  }

  const fps =
    typeof overrides.fps === 'number' && Number.isFinite(overrides.fps)
      ? Math.max(15, Math.min(120, Math.round(overrides.fps)))
      : preset.fps;

  const videoCodec: ExportVideoCodec = overrides.codec ?? preset.videoCodec;
  const container: ExportContainerFormat =
    videoCodec === 'vp9' ? 'webm' : preset.container === 'webm' && videoCodec !== 'av1' ? 'mp4' : preset.container;
  const webCodecsVideoCodec =
    videoCodec === preset.videoCodec
      ? preset.webCodecsVideoCodec
      : WEBCODECS_STRING_BY_CODEC[videoCodec];

  const qualityScale =
    typeof overrides.qualityScale === 'number' && Number.isFinite(overrides.qualityScale)
      ? Math.max(0.35, Math.min(2.0, overrides.qualityScale))
      : 1.0;

  const fpsScale = Math.pow(fps / Math.max(1, preset.fps), 0.7);
  const codecEfficiencyRatio =
    CODEC_EFFICIENCY_FACTOR[videoCodec] / CODEC_EFFICIENCY_FACTOR[preset.videoCodec];

  const videoBitrateKbps = Math.max(
    400,
    Math.round(preset.targetVideoBitrateKbps * fpsScale * codecEfficiencyRatio * qualityScale)
  );
  const maxBitrateKbps = Math.max(
    videoBitrateKbps,
    Math.round(preset.maxVideoBitrateKbps * fpsScale * codecEfficiencyRatio * qualityScale)
  );

  const gopSeconds =
    typeof overrides.gopSeconds === 'number' && Number.isFinite(overrides.gopSeconds) && overrides.gopSeconds > 0
      ? overrides.gopSeconds
      : preset.gopIntervalSec;
  const gopFrames = calculateGopFrames(fps, gopSeconds);

  const audioCodec: ExportAudioCodec = container === 'webm' ? 'opus' : preset.audioCodec;
  const audioBitrateKbps = overrides.muteAudio
    ? 0
    : typeof overrides.audioBitrateKbps === 'number' && Number.isFinite(overrides.audioBitrateKbps)
    ? Math.max(48, Math.min(512, Math.round(overrides.audioBitrateKbps)))
    : preset.audioBitrateKbps;
  const audioSampleRateHz = overrides.audioSampleRateHz ?? preset.audioSampleRateHz;

  const totalBitrateKbps = videoBitrateKbps + audioBitrateKbps;
  const hasDuration =
    typeof overrides.durationSec === 'number' &&
    Number.isFinite(overrides.durationSec) &&
    overrides.durationSec > 0;
  const estimatedFileSizeMb = hasDuration
    ? calculateEstimatedExportSizeMb(overrides.durationSec!, videoBitrateKbps, audioBitrateKbps)
    : null;

  const warnings: string[] = [];
  const exceedsPlatformDurationLimit = Boolean(
    hasDuration && preset.maxDurationSec && overrides.durationSec! > preset.maxDurationSec
  );
  if (exceedsPlatformDurationLimit) {
    warnings.push(
      `Duration ${overrides.durationSec}s exceeds ${preset.name} limit of ${preset.maxDurationSec}s.`
    );
  }

  const exceedsPlatformFileLimit = Boolean(
    estimatedFileSizeMb !== null &&
      preset.maxFileSizeMb &&
      estimatedFileSizeMb > preset.maxFileSizeMb
  );
  if (exceedsPlatformFileLimit) {
    warnings.push(
      `Estimated size ${estimatedFileSizeMb} MB exceeds ${preset.name} limit of ${preset.maxFileSizeMb} MB.`
    );
  }

  return {
    preset,
    width: preset.width,
    height: preset.height,
    fps,
    container,
    videoCodec,
    webCodecsVideoCodec,
    videoBitrateKbps,
    videoBitrateBps: videoBitrateKbps * 1000,
    maxBitrateKbps,
    gopSeconds,
    gopFrames,
    audioCodec,
    audioBitrateKbps,
    audioBitrateBps: audioBitrateKbps * 1000,
    audioSampleRateHz,
    audioChannels: preset.audioChannels,
    totalBitrateKbps,
    estimatedFileSizeMb,
    exceedsPlatformDurationLimit,
    exceedsPlatformFileLimit,
    warnings,
  };
}
