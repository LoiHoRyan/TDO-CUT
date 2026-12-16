/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type MediaKind = 'video' | 'audio' | 'image' | 'subtitle' | 'unknown';

export type SupportedContainer =
  | 'mp4'
  | 'webm'
  | 'mov'
  | 'mkv'
  | 'avi'
  | 'mxf'
  | 'mp3'
  | 'wav'
  | 'aac'
  | 'm4a'
  | 'ogg'
  | 'flac'
  | 'opus'
  | 'png'
  | 'jpg'
  | 'webp'
  | 'gif'
  | 'srt'
  | 'vtt'
  | 'unknown';

export interface ParsedMediaFilenameMeta {
  rawFilename: string;
  basename: string;
  stem: string;
  extension: string;
  container: SupportedContainer;
  mediaKind: MediaKind;
  width?: number;
  height?: number;
  resolutionLabel?: string;
  fps?: number;
  codecHint?: string;
  isHdr: boolean;
  hasAlphaHint: boolean;
  takeNumber?: number;
}

export interface MimeValidationResult {
  valid: boolean;
  normalizedMime: string;
  baseMime: string;
  mediaKind: MediaKind;
  codecs: string[];
  container: SupportedContainer;
  reason?: string;
}

export interface MediaStreamDescriptor {
  kind: 'video' | 'audio';
  codec?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateBps?: number;
  sampleRateHz?: number;
  channels?: number;
  durationSec?: number;
  colorSpace?: string;
}

export interface ParsedMediaStreamsSummary {
  hasVideo: boolean;
  hasAudio: boolean;
  videoStreams: MediaStreamDescriptor[];
  audioStreams: MediaStreamDescriptor[];
  primaryVideo?: MediaStreamDescriptor;
  primaryAudio?: MediaStreamDescriptor;
  totalBitrateBps: number;
  durationSec: number;
}

export interface EstimateMediaBitrateInput {
  fileSizeBytes?: number;
  durationSec?: number;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  qualityTier?: 'low' | 'medium' | 'high' | 'master';
}

const CONTAINER_BY_EXT: Record<string, { container: SupportedContainer; kind: MediaKind }> = {
  mp4: { container: 'mp4', kind: 'video' },
  m4v: { container: 'mp4', kind: 'video' },
  webm: { container: 'webm', kind: 'video' },
  mov: { container: 'mov', kind: 'video' },
  mkv: { container: 'mkv', kind: 'video' },
  avi: { container: 'avi', kind: 'video' },
  mxf: { container: 'mxf', kind: 'video' },
  mp3: { container: 'mp3', kind: 'audio' },
  wav: { container: 'wav', kind: 'audio' },
  wave: { container: 'wav', kind: 'audio' },
  aac: { container: 'aac', kind: 'audio' },
  m4a: { container: 'm4a', kind: 'audio' },
  ogg: { container: 'ogg', kind: 'audio' },
  oga: { container: 'ogg', kind: 'audio' },
  flac: { container: 'flac', kind: 'audio' },
  opus: { container: 'opus', kind: 'audio' },
  png: { container: 'png', kind: 'image' },
  jpg: { container: 'jpg', kind: 'image' },
  jpeg: { container: 'jpg', kind: 'image' },
  webp: { container: 'webp', kind: 'image' },
  gif: { container: 'gif', kind: 'image' },
  srt: { container: 'srt', kind: 'subtitle' },
  vtt: { container: 'vtt', kind: 'subtitle' },
};

const MIME_REGISTRY: Record<string, { kind: MediaKind; container: SupportedContainer }> = {
  'video/mp4': { kind: 'video', container: 'mp4' },
  'video/webm': { kind: 'video', container: 'webm' },
  'video/quicktime': { kind: 'video', container: 'mov' },
  'video/x-matroska': { kind: 'video', container: 'mkv' },
  'video/x-msvideo': { kind: 'video', container: 'avi' },
  'audio/mp4': { kind: 'audio', container: 'm4a' },
  'audio/mpeg': { kind: 'audio', container: 'mp3' },
  'audio/wav': { kind: 'audio', container: 'wav' },
  'audio/wave': { kind: 'audio', container: 'wav' },
  'audio/x-wav': { kind: 'audio', container: 'wav' },
  'audio/aac': { kind: 'audio', container: 'aac' },
  'audio/webm': { kind: 'audio', container: 'webm' },
  'audio/ogg': { kind: 'audio', container: 'ogg' },
  'audio/flac': { kind: 'audio', container: 'flac' },
  'audio/opus': { kind: 'audio', container: 'opus' },
  'image/png': { kind: 'image', container: 'png' },
  'image/jpeg': { kind: 'image', container: 'jpg' },
  'image/webp': { kind: 'image', container: 'webp' },
  'image/gif': { kind: 'image', container: 'gif' },
  'text/vtt': { kind: 'subtitle', container: 'vtt' },
  'application/x-subrip': { kind: 'subtitle', container: 'srt' },
};

const KNOWN_FPS_SHORT_TOKENS = new Set([23, 24, 25, 29, 30, 48, 50, 59, 60, 120, 240]);

function extractBasename(rawFilename: string): string {
  const withoutQuery = rawFilename.split('?')[0].split('#')[0];
  const segments = withoutQuery.split(/[/\\]/);
  return segments[segments.length - 1] ?? '';
}

function classifyResolutionLabel(width?: number, height?: number): string | undefined {
  if (!width || !height) return undefined;
  const maxDim = Math.max(width, height);
  const minDim = Math.min(width, height);
  if (maxDim >= 3840 || minDim >= 2160) return '4K';
  if (maxDim >= 2560 || minDim >= 1440) return '1440p';
  if (maxDim >= 1920 || minDim >= 1080) return '1080p';
  if (maxDim >= 1280 || minDim >= 720) return '720p';
  if (maxDim >= 854 || minDim >= 480) return '480p';
  return `${width}x${height}`;
}

/**
 * Parses studio metadata hints (container, media kind, resolution, FPS, codec, HDR/alpha, take)
 * from a media filename or URL path.
 */
export function parseMediaFilenameMeta(rawFilename: string): ParsedMediaFilenameMeta {
  const safeInput = typeof rawFilename === 'string' ? rawFilename.trim() : '';
  const basename = extractBasename(safeInput);
  const dotIdx = basename.lastIndexOf('.');
  const hasExt = dotIdx > 0 && dotIdx < basename.length - 1;
  const stem = hasExt ? basename.slice(0, dotIdx) : basename;
  const extension = hasExt ? basename.slice(dotIdx + 1).toLowerCase() : '';
  const mapped = CONTAINER_BY_EXT[extension] ?? {
    container: 'unknown' as SupportedContainer,
    kind: 'unknown' as MediaKind,
  };

  const lower = stem.toLowerCase();

  let width: number | undefined;
  let height: number | undefined;
  let resolutionLabel: string | undefined;

  const dimMatch = lower.match(/(?:^|[^0-9])(\d{3,4})x(\d{3,4})(?:$|[^0-9])/);
  if (dimMatch) {
    const parsedW = Number(dimMatch[1]);
    const parsedH = Number(dimMatch[2]);
    if (parsedW >= 120 && parsedH >= 120 && parsedW <= 16384 && parsedH <= 16384) {
      width = parsedW;
      height = parsedH;
      resolutionLabel = classifyResolutionLabel(width, height);
    }
  } else if (/(?:^|[_\-.\s])(4k|uhd|2160p)(?:$|[_\-.\s])/.test(lower)) {
    width = 3840;
    height = 2160;
    resolutionLabel = '4K';
  } else if (/(?:^|[_\-.\s])(1440p|qhd|2k)(?:$|[_\-.\s])/.test(lower)) {
    width = 2560;
    height = 1440;
    resolutionLabel = '1440p';
  } else if (/(?:^|[_\-.\s])(1080p|fhd)(?:$|[_\-.\s])/.test(lower)) {
    width = 1920;
    height = 1080;
    resolutionLabel = '1080p';
  } else if (/(?:^|[_\-.\s])(720p|hd)(?:$|[_\-.\s])/.test(lower)) {
    width = 1280;
    height = 720;
    resolutionLabel = '720p';
  } else if (/(?:^|[_\-.\s])(480p|sd)(?:$|[_\-.\s])/.test(lower)) {
    width = 854;
    height = 480;
    resolutionLabel = '480p';
  }

  let fps: number | undefined;
  const explicitFpsMatch = lower.match(/(?:^|[_\-.\s])(\d{2,3}(?:\.\d{1,3})?)\s*fps(?:$|[_\-.\s])/);
  if (explicitFpsMatch) {
    const candidate = Number(explicitFpsMatch[1]);
    if (Number.isFinite(candidate) && candidate >= 1 && candidate <= 240) {
      fps = candidate;
    }
  } else {
    const shortPMatch = lower.match(/(?:^|[_\-.\s])(\d{2,3})p(?:$|[_\-.\s])/);
    if (shortPMatch) {
      const candidate = Number(shortPMatch[1]);
      if (KNOWN_FPS_SHORT_TOKENS.has(candidate)) {
        fps = candidate;
      }
    }
  }

  let codecHint: string | undefined;
  if (/(?:^|[_\-.\s])(prores4444|prores422|prores)(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'ProRes';
  } else if (/(?:^|[_\-.\s])(hevc|h265|h\.265|x265)(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'HEVC';
  } else if (/(?:^|[_\-.\s])(h264|h\.264|x264|avc)(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'H.264';
  } else if (/(?:^|[_\-.\s])av1(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'AV1';
  } else if (/(?:^|[_\-.\s])vp9(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'VP9';
  } else if (/(?:^|[_\-.\s])aac(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'AAC';
  } else if (/(?:^|[_\-.\s])opus(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'Opus';
  } else if (/(?:^|[_\-.\s])flac(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'FLAC';
  } else if (/(?:^|[_\-.\s])pcm(?:$|[_\-.\s])/.test(lower)) {
    codecHint = 'PCM';
  }

  const isHdr = /(?:^|[_\-.\s])(hdr|hdr10|hlg|pq|dovi|dolby_vision|10bit)(?:$|[_\-.\s])/.test(lower);
  const hasAlphaHint = /(?:^|[_\-.\s])(alpha|rgba|prores4444|transparent)(?:$|[_\-.\s])/.test(lower);

  let takeNumber: number | undefined;
  const takeMatch = lower.match(/(?:^|[_\-.\s])take[_\-]?(\d{1,3})(?:$|[_\-.\s])/);
  if (takeMatch) {
    const parsedTake = Number(takeMatch[1]);
    if (Number.isInteger(parsedTake) && parsedTake > 0) {
      takeNumber = parsedTake;
    }
  }

  return {
    rawFilename: safeInput,
    basename,
    stem,
    extension,
    container: mapped.container,
    mediaKind: mapped.kind,
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(resolutionLabel !== undefined ? { resolutionLabel } : {}),
    ...(fps !== undefined ? { fps } : {}),
    ...(codecHint !== undefined ? { codecHint } : {}),
    isHdr,
    hasAlphaHint,
    ...(takeNumber !== undefined ? { takeNumber } : {}),
  };
}

/**
 * Validates and normalizes an NLE MIME type string (with optional `codecs="..."` parameter).
 */
export function validateMediaMimeType(
  mimeType: string,
  allowedKinds?: readonly MediaKind[]
): MimeValidationResult {
  const trimmed = typeof mimeType === 'string' ? mimeType.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      normalizedMime: '',
      baseMime: '',
      mediaKind: 'unknown',
      codecs: [],
      container: 'unknown',
      reason: 'MIME type is empty.',
    };
  }

  const parts = trimmed.split(';').map((p) => p.trim()).filter(Boolean);
  const baseMime = (parts[0] ?? '').toLowerCase();
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(baseMime)) {
    return {
      valid: false,
      normalizedMime: baseMime,
      baseMime,
      mediaKind: 'unknown',
      codecs: [],
      container: 'unknown',
      reason: `Malformed MIME type: ${mimeType}`,
    };
  }

  const codecs: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    const match = parts[i].match(/^codecs\s*=\s*"?([^"]+)"?$/i);
    if (match) {
      for (const item of match[1].split(',')) {
        const cleaned = item.trim();
        if (cleaned) codecs.push(cleaned);
      }
    }
  }

  const registered = MIME_REGISTRY[baseMime];
  if (!registered) {
    return {
      valid: false,
      normalizedMime: codecs.length > 0 ? `${baseMime}; codecs="${codecs.join(', ')}"` : baseMime,
      baseMime,
      mediaKind: 'unknown',
      codecs,
      container: 'unknown',
      reason: `Unsupported media MIME type: ${baseMime}`,
    };
  }

  if (allowedKinds && allowedKinds.length > 0 && !allowedKinds.includes(registered.kind)) {
    return {
      valid: false,
      normalizedMime: codecs.length > 0 ? `${baseMime}; codecs="${codecs.join(', ')}"` : baseMime,
      baseMime,
      mediaKind: registered.kind,
      codecs,
      container: registered.container,
      reason: `MIME kind '${registered.kind}' is not allowed for this slot.`,
    };
  }

  return {
    valid: true,
    normalizedMime: codecs.length > 0 ? `${baseMime}; codecs="${codecs.join(', ')}"` : baseMime,
    baseMime,
    mediaKind: registered.kind,
    codecs,
    container: registered.container,
  };
}

/**
 * Summarizes parsed video and audio stream descriptors from a demuxer/probe pass.
 */
export function parseMediaStreamSummary(
  streams: readonly MediaStreamDescriptor[]
): ParsedMediaStreamsSummary {
  const videoStreams = streams.filter((s) => s.kind === 'video');
  const audioStreams = streams.filter((s) => s.kind === 'audio');

  let totalBitrateBps = 0;
  let durationSec = 0;
  for (const s of streams) {
    if (typeof s.bitrateBps === 'number' && Number.isFinite(s.bitrateBps) && s.bitrateBps > 0) {
      totalBitrateBps += s.bitrateBps;
    }
    if (typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) && s.durationSec > durationSec) {
      durationSec = s.durationSec;
    }
  }

  return {
    hasVideo: videoStreams.length > 0,
    hasAudio: audioStreams.length > 0,
    videoStreams,
    audioStreams,
    primaryVideo: videoStreams[0],
    primaryAudio: audioStreams[0],
    totalBitrateBps: Math.round(totalBitrateBps),
    durationSec: Math.round(durationSec * 1000) / 1000,
  };
}

/**
 * Formats raw codec identifiers (WebCodecs/MP4Box/FFmpeg) into concise NLE UI labels.
 */
export function formatCodecLabel(codec: string): string {
  const clean = typeof codec === 'string' ? codec.trim() : '';
  if (!clean) return 'Unknown';
  const lower = clean.toLowerCase();

  if (lower.startsWith('avc1') || lower.startsWith('avc3') || lower === 'h264' || lower === 'h.264' || lower === 'x264') {
    return 'H.264 (AVC)';
  }
  if (lower.startsWith('hvc1') || lower.startsWith('hev1') || lower === 'hevc' || lower === 'h265' || lower === 'h.265' || lower === 'x265') {
    return 'H.265 (HEVC)';
  }
  if (lower.startsWith('av01') || lower === 'av1') {
    return 'AV1';
  }
  if (lower.startsWith('vp09') || lower === 'vp9') {
    return 'VP9';
  }
  if (lower.startsWith('vp08') || lower === 'vp8') {
    return 'VP8';
  }
  if (lower.startsWith('apch') || lower.startsWith('apcn') || lower.startsWith('apcs') || lower.startsWith('ap4h') || lower.includes('prores')) {
    return 'Apple ProRes';
  }
  if (lower === 'mp4a.40.2' || lower === 'aac' || lower === 'aac-lc') {
    return 'AAC-LC';
  }
  if (lower === 'mp4a.40.5') {
    return 'HE-AAC';
  }
  if (lower === 'opus') {
    return 'Opus';
  }
  if (lower === 'flac') {
    return 'FLAC';
  }
  if (lower === 'mp3' || lower === 'mp4a.69' || lower === 'mp4a.6b') {
    return 'MP3';
  }
  if (lower.startsWith('pcm') || lower === 's16le' || lower === 'f32le') {
    return 'PCM';
  }
  return clean.toUpperCase();
}

/**
 * Formats frame rates cleanly (e.g. `23.976` -> `23.98 fps`, `60` -> `60 fps`).
 */
export function formatFpsLabel(fps: number): string {
  if (typeof fps !== 'number' || !Number.isFinite(fps) || fps <= 0) {
    return '0 fps';
  }
  const roundedInt = Math.round(fps);
  if (Math.abs(fps - roundedInt) < 1e-3) {
    return `${roundedInt} fps`;
  }
  return `${Number(fps.toFixed(2))} fps`;
}

/**
 * Estimates media bitrate in Mbps either from observed file size & duration,
 * or predictively from resolution, frame rate, codec efficiency, and quality tier.
 */
export function estimateMediaBitrateMbps(input: EstimateMediaBitrateInput): number {
  const {
    fileSizeBytes,
    durationSec,
    width = 1920,
    height = 1080,
    fps = 30,
    codec = 'h264',
    qualityTier = 'high',
  } = input;

  if (
    typeof fileSizeBytes === 'number' &&
    Number.isFinite(fileSizeBytes) &&
    fileSizeBytes > 0 &&
    typeof durationSec === 'number' &&
    Number.isFinite(durationSec) &&
    durationSec > 0
  ) {
    const mbps = (fileSizeBytes * 8) / (durationSec * 1_000_000);
    return Math.round(mbps * 100) / 100;
  }

  const safeW = typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 1920;
  const safeH = typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : 1080;
  const safeFps = typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? fps : 30;

  // Baseline 1080p30 H.264 high tier ≈ 10 Mbps; scales sub-linearly with fps
  const pixelRatio = (safeW * safeH) / (1920 * 1080);
  const fpsFactor = Math.pow(Math.max(1, safeFps) / 30, 0.7);
  const normalizedCodec = codec.trim().toLowerCase();

  let codecFactor = 1.0;
  if (normalizedCodec.includes('av1') || normalizedCodec.startsWith('av01')) {
    codecFactor = 0.65;
  } else if (
    normalizedCodec.includes('hevc') ||
    normalizedCodec.includes('265') ||
    normalizedCodec.startsWith('hvc1') ||
    normalizedCodec.startsWith('hev1')
  ) {
    codecFactor = 0.75;
  } else if (normalizedCodec.includes('vp9') || normalizedCodec.startsWith('vp09')) {
    codecFactor = 0.78;
  } else if (normalizedCodec.includes('prores')) {
    codecFactor = 6.5;
  }

  const tierFactor =
    qualityTier === 'master'
      ? 1.8
      : qualityTier === 'high'
      ? 1.0
      : qualityTier === 'medium'
      ? 0.65
      : 0.4;

  const estimated = Math.max(0.25, 10 * pixelRatio * fpsFactor * codecFactor * tierFactor);
  return Math.round(estimated * 100) / 100;
}
