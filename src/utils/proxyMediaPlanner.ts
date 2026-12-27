/**
 * Zero-dependency Proxy Media Planner for 4K / 2K / high-bitrate NLE editing.
 * Evaluates proxy eligibility (540p / 720p), estimates RGBA frame-buffer & bandwidth savings,
 * generates deterministic cache keys, and resolves safe playback/export fallback selection.
 */

export type ProxyTargetTier = '540p' | '720p';
export type ProxyPolicyMode = 'auto' | 'always_540p' | 'always_720p' | 'disabled';
export type ProxyStatus = 'ready' | 'generating' | 'failed' | 'missing';
export type PlaybackSelectionMode = 'prefer_proxy' | 'prefer_original' | 'auto_scrub' | 'export_master';

export type ProxyReasonCode =
  | '4k_uhd'
  | '2k_qhd'
  | 'high_bitrate'
  | 'heavy_codec'
  | 'high_fps'
  | 'forced_policy'
  | 'below_threshold'
  | 'policy_disabled';

export interface ProxyMediaDescriptor {
  id: string;
  name: string;
  filePath: string;
  width: number;
  height: number;
  fps?: number;
  durationSec?: number;
  bitrateMbps?: number;
  codec?: string;
  fileSizeBytes?: number;
  lastModifiedMs?: number;
  isOnTimeline?: boolean;
}

export interface ProxyPlannerOptions {
  policy?: ProxyPolicyMode;
  /** Default tier for auto mode when media is >= 4K or heavy (default: '540p' for 4K, '720p' for 2K? configurable). */
  defaultAutoTier?: ProxyTargetTier;
  /** Bitrate threshold in Mbps above which even 1080p gets a proxy (default: 25 Mbps). */
  highBitrateThresholdMbps?: number;
  /** Number of decoded RGBA frames kept in scrub ring buffer for memory estimate (default: 12). */
  decodeBufferFrameCount?: number;
  /** Target proxy video bitrate in Mbps for 540p / 720p. */
  proxyBitrateMbps540p?: number;
  proxyBitrateMbps720p?: number;
}

export interface ProxyRequirementDecision {
  needsProxy: boolean;
  reasons: ProxyReasonCode[];
  targetTier: ProxyTargetTier | null;
  targetWidth: number;
  targetHeight: number;
  scaleFactor: number;
  priorityScore: number;
}

export interface ProxyMemorySavingsEstimate {
  originalDecodedFrameBytes: number;
  proxyDecodedFrameBytes: number;
  frameBufferSavingsBytes: number;
  frameBufferReductionPct: number;
  estimatedDecodePoolSavingsBytes: number;
  originalBitrateMbps: number;
  estimatedProxyBitrateMbps: number;
  bandwidthReductionPct: number;
  estimatedProxyFileBytes: number;
}

export interface ProxyCacheKeyInfo {
  cacheKey: string;
  fingerprint: string;
  virtualFilename: string;
}

export interface PlaybackSourceInput {
  media: ProxyMediaDescriptor;
  originalUrl: string;
  proxyUrl?: string;
  proxyStatus: ProxyStatus;
  proxyWidth?: number;
  proxyHeight?: number;
  mode: PlaybackSelectionMode;
  isScrubbing?: boolean;
  /** Optional custom planner thresholds/policy applied during auto_scrub mode. */
  plannerOptions?: ProxyPlannerOptions;
  /** Only used if originalUrl is empty and caller explicitly allows emergency proxy fallback. */
  allowProxyOnExportFallback?: boolean;
}

export interface PlaybackSourceDecision {
  selectedKind: 'proxy' | 'original';
  selectedUrl: string;
  fallbackUsed: boolean;
  reason: string;
  previewScaleCompensation: number;
  targetDimensions: { width: number; height: number };
}

export interface PlannedProxyJob {
  mediaId: string;
  mediaName: string;
  decision: ProxyRequirementDecision;
  savings: ProxyMemorySavingsEstimate;
  cacheKey: ProxyCacheKeyInfo;
  status: ProxyStatus;
  estimatedTranscodeSec: number;
}

export interface ProjectProxyPlanSummary {
  jobs: PlannedProxyJob[];
  pendingCount: number;
  readyCount: number;
  totalFramePoolSavingsBytes: number;
  totalEstimatedProxyFileBytes: number;
  totalEstimatedTranscodeSec: number;
}

const HEAVY_CODEC_PATTERN = /(prores|hevc|h\.?265|x265|av1|dnxhr|dnxhd|raw|braw|r3d|vp9|10bit)/i;

function roundEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

export function inferBitrateMbps(media: ProxyMediaDescriptor): number {
  if (typeof media.bitrateMbps === 'number' && Number.isFinite(media.bitrateMbps) && media.bitrateMbps > 0) {
    return Number(media.bitrateMbps.toFixed(2));
  }
  if (
    typeof media.fileSizeBytes === 'number' &&
    media.fileSizeBytes > 0 &&
    typeof media.durationSec === 'number' &&
    media.durationSec > 0
  ) {
    const mbps = (media.fileSizeBytes * 8) / media.durationSec / 1_000_000;
    return Number(mbps.toFixed(2));
  }
  // Heuristic baseline by pixel count
  const pixels = Math.max(1, media.width * media.height);
  if (pixels >= 3840 * 2160) return 60;
  if (pixels >= 2560 * 1440) return 30;
  if (pixels >= 1920 * 1080) return 12;
  return 5;
}

/**
 * Computes aspect-preserving even proxy dimensions targeting 540p or 720p on the short edge,
 * never upscaling beyond the original source dimensions.
 */
export function computeProxyTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  tier: ProxyTargetTier
): { width: number; height: number; scaleFactor: number } {
  const w = Math.max(2, Math.round(srcWidth));
  const h = Math.max(2, Math.round(srcHeight));
  const targetShortEdge = tier === '540p' ? 540 : 720;
  const shortEdge = Math.min(w, h);

  if (shortEdge <= targetShortEdge) {
    return { width: roundEven(w), height: roundEven(h), scaleFactor: 1 };
  }

  const scale = targetShortEdge / shortEdge;
  const outW = roundEven(w * scale);
  const outH = roundEven(h * scale);
  return {
    width: outW,
    height: outH,
    scaleFactor: Number((outW / w).toFixed(4)),
  };
}

/**
 * Determines whether a media asset needs a lightweight proxy and selects 540p vs 720p.
 */
export function evaluateProxyRequirement(
  media: ProxyMediaDescriptor,
  options: ProxyPlannerOptions = {}
): ProxyRequirementDecision {
  const {
    policy = 'auto',
    defaultAutoTier,
    highBitrateThresholdMbps = 25,
  } = options;

  const w = Math.max(2, Math.round(media.width));
  const h = Math.max(2, Math.round(media.height));
  const shortEdge = Math.min(w, h);
  const longEdge = Math.max(w, h);
  const fps = media.fps ?? 30;
  const bitrate = inferBitrateMbps(media);
  const isHeavyCodec = Boolean(media.codec && HEAVY_CODEC_PATTERN.test(media.codec));

  if (policy === 'disabled') {
    return {
      needsProxy: false,
      reasons: ['policy_disabled'],
      targetTier: null,
      targetWidth: roundEven(w),
      targetHeight: roundEven(h),
      scaleFactor: 1,
      priorityScore: 0,
    };
  }

  const reasons: ProxyReasonCode[] = [];
  if (shortEdge >= 2160 || longEdge >= 3840) {
    reasons.push('4k_uhd');
  } else if (shortEdge >= 1440 || longEdge >= 2560) {
    reasons.push('2k_qhd');
  }
  if (bitrate >= highBitrateThresholdMbps) {
    reasons.push('high_bitrate');
  }
  if (isHeavyCodec) {
    reasons.push('heavy_codec');
  }
  if (shortEdge >= 1080 && fps >= 59) {
    reasons.push('high_fps');
  }

  const forced = policy === 'always_540p' || policy === 'always_720p';
  const needsProxy = forced ? shortEdge > (policy === 'always_540p' ? 540 : 720) : reasons.length > 0;

  if (!needsProxy) {
    return {
      needsProxy: false,
      reasons: reasons.length > 0 ? reasons : ['below_threshold'],
      targetTier: null,
      targetWidth: roundEven(w),
      targetHeight: roundEven(h),
      scaleFactor: 1,
      priorityScore: 0,
    };
  }

  if (forced && reasons.length === 0) {
    reasons.push('forced_policy');
  }

  let targetTier: ProxyTargetTier;
  if (policy === 'always_540p') {
    targetTier = '540p';
  } else if (policy === 'always_720p') {
    targetTier = '720p';
  } else if (defaultAutoTier) {
    targetTier = defaultAutoTier;
  } else {
    // 4K / heavy bitrate / heavy codec -> 540p for maximum scrub speed; 2K / 1080p60 -> 720p
    targetTier =
      reasons.includes('4k_uhd') || bitrate >= 50 || isHeavyCodec ? '540p' : '720p';
  }

  const dims = computeProxyTargetDimensions(w, h, targetTier);

  let priorityScore = 10;
  if (media.isOnTimeline) priorityScore += 40;
  if (reasons.includes('4k_uhd')) priorityScore += 30;
  else if (reasons.includes('2k_qhd')) priorityScore += 18;
  if (reasons.includes('high_bitrate')) priorityScore += 12;
  if (reasons.includes('heavy_codec')) priorityScore += 10;
  if (reasons.includes('high_fps')) priorityScore += 8;

  return {
    needsProxy: true,
    reasons,
    targetTier,
    targetWidth: dims.width,
    targetHeight: dims.height,
    scaleFactor: dims.scaleFactor,
    priorityScore,
  };
}

/**
 * Estimates RGBA decoded frame memory savings, decode ring-pool savings, and bitrate reduction.
 */
export function estimateProxyMemorySavings(
  media: ProxyMediaDescriptor,
  targetWidth: number,
  targetHeight: number,
  options: ProxyPlannerOptions = {}
): ProxyMemorySavingsEstimate {
  const bufferFrames = Math.max(1, options.decodeBufferFrameCount ?? 12);
  const origW = Math.max(2, Math.round(media.width));
  const origH = Math.max(2, Math.round(media.height));
  const proxW = Math.max(2, Math.round(targetWidth));
  const proxH = Math.max(2, Math.round(targetHeight));

  const originalDecodedFrameBytes = origW * origH * 4;
  const proxyDecodedFrameBytes = proxW * proxH * 4;
  const frameBufferSavingsBytes = Math.max(0, originalDecodedFrameBytes - proxyDecodedFrameBytes);
  const frameBufferReductionPct =
    originalDecodedFrameBytes > 0
      ? Number(((frameBufferSavingsBytes / originalDecodedFrameBytes) * 100).toFixed(2))
      : 0;

  const estimatedDecodePoolSavingsBytes = frameBufferSavingsBytes * bufferFrames;

  const originalBitrateMbps = inferBitrateMbps(media);
  const shortProxy = Math.min(proxW, proxH);
  const targetMbps =
    shortProxy <= 540 ? (options.proxyBitrateMbps540p ?? 2.5) : (options.proxyBitrateMbps720p ?? 4.5);
  const estimatedProxyBitrateMbps = Number(Math.min(originalBitrateMbps, targetMbps).toFixed(2));
  const bandwidthReductionPct =
    originalBitrateMbps > 0
      ? Number(
          Math.max(
            0,
            ((originalBitrateMbps - estimatedProxyBitrateMbps) / originalBitrateMbps) * 100
          ).toFixed(2)
        )
      : 0;

  const duration = Math.max(1, media.durationSec ?? 10);
  const estimatedProxyFileBytes = Math.round((estimatedProxyBitrateMbps * 1_000_000 * duration) / 8);

  return {
    originalDecodedFrameBytes,
    proxyDecodedFrameBytes,
    frameBufferSavingsBytes,
    frameBufferReductionPct,
    estimatedDecodePoolSavingsBytes,
    originalBitrateMbps,
    estimatedProxyBitrateMbps,
    bandwidthReductionPct,
    estimatedProxyFileBytes,
  };
}

function fnv1aHex32(input: string, seed = 0x811c9dc5): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Builds a deterministic, collision-resistant proxy cache key from media identity & dimensions.
 */
export function resolveProxyCacheKey(
  media: ProxyMediaDescriptor,
  targetTier: ProxyTargetTier
): ProxyCacheKeyInfo {
  const normPath = media.filePath.replace(/\\/g, '/').trim().toLowerCase();
  const fingerprint = [
    media.id.trim(),
    normPath,
    `${media.width}x${media.height}`,
    String(media.fps ?? 30),
    String(media.fileSizeBytes ?? 0),
    String(media.lastModifiedMs ?? 0),
    (media.codec ?? 'unknown').toLowerCase(),
    targetTier,
  ].join('|');

  const h1 = fnv1aHex32(fingerprint, 0x811c9dc5);
  const h2 = fnv1aHex32(fingerprint.split('').reverse().join(''), 0x9e3779b9);
  const cacheKey = `proxy_${targetTier}_${h1}${h2}`;

  const safeBase = media.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'clip';
  const virtualFilename = `${safeBase}.${cacheKey}.mp4`;

  return {
    cacheKey,
    fingerprint,
    virtualFilename,
  };
}

/**
 * Selects whether preview or export should consume the proxy URL or original source URL,
 * guaranteeing that exports prefer original masters and missing/generating proxies fall back safely.
 */
export function selectPlaybackMediaSource(input: PlaybackSourceInput): PlaybackSourceDecision {
  const {
    media,
    originalUrl,
    proxyUrl,
    proxyStatus,
    proxyWidth,
    proxyHeight,
    mode,
    isScrubbing = false,
    allowProxyOnExportFallback = false,
    plannerOptions,
  } = input;

  const hasOriginal = Boolean(originalUrl && originalUrl.trim());
  const hasReadyProxy = proxyStatus === 'ready' && Boolean(proxyUrl && proxyUrl.trim());
  const origDims = { width: media.width, height: media.height };
  const proxDims = {
    width: proxyWidth && proxyWidth > 0 ? proxyWidth : media.width,
    height: proxyHeight && proxyHeight > 0 ? proxyHeight : media.height,
  };

  if (mode === 'export_master') {
    if (hasOriginal) {
      return {
        selectedKind: 'original',
        selectedUrl: originalUrl,
        fallbackUsed: false,
        reason: 'Export always renders from original master source.',
        previewScaleCompensation: 1,
        targetDimensions: origDims,
      };
    }
    if (allowProxyOnExportFallback && hasReadyProxy && proxyUrl) {
      return {
        selectedKind: 'proxy',
        selectedUrl: proxyUrl,
        fallbackUsed: true,
        reason: 'Original master missing; emergency export fallback to ready proxy.',
        previewScaleCompensation: Number((media.width / Math.max(1, proxDims.width)).toFixed(4)),
        targetDimensions: proxDims,
      };
    }
    throw new Error(`Original master URL missing for export of "${media.name}"`);
  }

  if (mode === 'prefer_original') {
    if (hasOriginal) {
      return {
        selectedKind: 'original',
        selectedUrl: originalUrl,
        fallbackUsed: false,
        reason: 'Playback configured to prefer original source.',
        previewScaleCompensation: 1,
        targetDimensions: origDims,
      };
    }
    if (hasReadyProxy && proxyUrl) {
      return {
        selectedKind: 'proxy',
        selectedUrl: proxyUrl,
        fallbackUsed: true,
        reason: 'Original URL unavailable; falling back to ready proxy.',
        previewScaleCompensation: Number((media.width / Math.max(1, proxDims.width)).toFixed(4)),
        targetDimensions: proxDims,
      };
    }
  }

  if (mode === 'auto_scrub') {
    const decision = evaluateProxyRequirement(media, plannerOptions);
    if ((isScrubbing || decision.needsProxy) && hasReadyProxy && proxyUrl) {
      return {
        selectedKind: 'proxy',
        selectedUrl: proxyUrl,
        fallbackUsed: false,
        reason: isScrubbing
          ? 'Using lightweight proxy during timeline scrub.'
          : 'Using proxy for high-resolution/heavy media playback.',
        previewScaleCompensation: Number((media.width / Math.max(1, proxDims.width)).toFixed(4)),
        targetDimensions: proxDims,
      };
    }
    if (hasOriginal) {
      return {
        selectedKind: 'original',
        selectedUrl: originalUrl,
        fallbackUsed: decision.needsProxy && !hasReadyProxy,
        reason:
          decision.needsProxy && !hasReadyProxy
            ? `Proxy status is "${proxyStatus}"; falling back to original.`
            : 'Source is lightweight enough for direct original playback.',
        previewScaleCompensation: 1,
        targetDimensions: origDims,
      };
    }
  }

  // prefer_proxy
  if (hasReadyProxy && proxyUrl) {
    return {
      selectedKind: 'proxy',
      selectedUrl: proxyUrl,
      fallbackUsed: false,
      reason: 'Ready proxy selected for smooth timeline editing.',
      previewScaleCompensation: Number((media.width / Math.max(1, proxDims.width)).toFixed(4)),
      targetDimensions: proxDims,
    };
  }

  if (hasOriginal) {
    return {
      selectedKind: 'original',
      selectedUrl: originalUrl,
      fallbackUsed: true,
      reason: `Proxy unavailable (status: ${proxyStatus}); falling back to original source.`,
      previewScaleCompensation: 1,
      targetDimensions: origDims,
    };
  }

  throw new Error(`No playable original or proxy URL available for "${media.name}"`);
}

/**
 * Plans proxy generation jobs across a media bin, prioritized by timeline usage & pixel weight.
 */
export function planProjectProxies(
  mediaItems: ProxyMediaDescriptor[],
  existingStatusByCacheKey: Record<string, ProxyStatus> = {},
  options: ProxyPlannerOptions = {}
): ProjectProxyPlanSummary {
  const jobs: PlannedProxyJob[] = [];

  for (const media of mediaItems) {
    const decision = evaluateProxyRequirement(media, options);
    if (!decision.needsProxy || !decision.targetTier) continue;

    const savings = estimateProxyMemorySavings(
      media,
      decision.targetWidth,
      decision.targetHeight,
      options
    );
    const cacheKey = resolveProxyCacheKey(media, decision.targetTier);
    const status = existingStatusByCacheKey[cacheKey.cacheKey] ?? 'missing';
    const dur = Math.max(1, media.durationSec ?? 10);
    // Rough hardware-accelerated transcode factor: ~0.25x realtime for 4K->540p, ~0.18x for 2K
    const speedFactor = decision.reasons.includes('4k_uhd') ? 0.25 : 0.18;
    const estimatedTranscodeSec = Number((dur * speedFactor).toFixed(1));

    jobs.push({
      mediaId: media.id,
      mediaName: media.name,
      decision,
      savings,
      cacheKey,
      status,
      estimatedTranscodeSec,
    });
  }

  jobs.sort((a, b) => b.decision.priorityScore - a.decision.priorityScore);

  let pendingCount = 0;
  let readyCount = 0;
  let totalFramePoolSavingsBytes = 0;
  let totalEstimatedProxyFileBytes = 0;
  let totalEstimatedTranscodeSec = 0;

  for (const job of jobs) {
    totalFramePoolSavingsBytes += job.savings.estimatedDecodePoolSavingsBytes;
    totalEstimatedProxyFileBytes += job.savings.estimatedProxyFileBytes;
    if (job.status === 'ready') {
      readyCount++;
    } else {
      pendingCount++;
      totalEstimatedTranscodeSec += job.estimatedTranscodeSec;
    }
  }

  return {
    jobs,
    pendingCount,
    readyCount,
    totalFramePoolSavingsBytes,
    totalEstimatedProxyFileBytes,
    totalEstimatedTranscodeSec: Number(totalEstimatedTranscodeSec.toFixed(1)),
  };
}
