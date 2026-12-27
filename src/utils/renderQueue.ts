/**
 * Zero-dependency Sequential & Prioritized Multi-Preset Export Batch Queue Manager.
 * Provides bitrate/file-size/duration estimation, job factory, deterministic priority
 * scheduler (`advanceRenderQueueState`), retry/cancel handling, and weighted progress summary.
 */

export type RenderPriority = 'urgent' | 'high' | 'normal' | 'low';
export type RenderJobStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
export type RenderQualityTier = 'draft' | 'standard' | 'high' | 'master';
export type RenderCodec = 'h264' | 'h265' | 'vp9' | 'av1' | 'prores' | 'gif';
export type RenderContainer = 'mp4' | 'mov' | 'webm' | 'gif';

export interface RenderPresetSpec {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  codec: RenderCodec;
  container: RenderContainer;
  qualityTier?: RenderQualityTier;
  /** Explicit video bitrate in Mbps; if omitted, estimated from resolution/fps/codec/tier. */
  videoBitrateMbps?: number;
  /** Audio bitrate in kbps (default: 192 kbps when includeAudio is true). */
  audioBitrateKbps?: number;
  includeAudio?: boolean;
}

export interface RenderEstimate {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  videoBitrateBps: number;
  audioBitrateBps: number;
  totalBitrateBps: number;
  estimatedSizeBytes: number;
  estimatedSizeMb: number;
  estimatedRenderSec: number;
}

export interface CreateRenderJobInput {
  id?: string;
  projectId: string;
  projectName: string;
  outputFilename?: string;
  preset: RenderPresetSpec;
  durationSec: number;
  priority?: RenderPriority;
  maxRetries?: number;
  complexityMultiplier?: number;
  createdAtMs?: number;
}

export interface RenderQueueJob {
  id: string;
  projectId: string;
  projectName: string;
  outputFilename: string;
  preset: RenderPresetSpec;
  priority: RenderPriority;
  priorityWeight: number;
  queueOrder: number;
  status: RenderJobStatus;
  progress: number; // 0..1
  attemptCount: number;
  maxRetries: number;
  errorMessage?: string;
  outputUrl?: string;
  actualSizeBytes?: number;
  createdAtMs: number;
  startedAtMs?: number;
  completedAtMs?: number;
  estimate: RenderEstimate;
}

export interface RenderQueueState {
  jobs: RenderQueueJob[];
  maxConcurrent: number;
  isPaused: boolean;
  nextOrderSeq: number;
}

export type RenderQueueAction =
  | { type: 'enqueue'; job: RenderQueueJob }
  | { type: 'start_next'; nowMs?: number }
  | { type: 'progress'; jobId: string; progress: number; nowMs?: number }
  | { type: 'complete'; jobId: string; outputUrl?: string; actualSizeBytes?: number; nowMs?: number }
  | { type: 'fail'; jobId: string; error: string; nowMs?: number }
  | { type: 'cancel'; jobId: string; nowMs?: number }
  | { type: 'retry'; jobId: string }
  | { type: 'set_priority'; jobId: string; priority: RenderPriority }
  | { type: 'reorder'; jobId: string; targetIndex: number }
  | { type: 'pause_queue' }
  | { type: 'resume_queue'; nowMs?: number }
  | { type: 'clear_finished' };

export type RenderQueuePhase =
  | 'idle'
  | 'rendering'
  | 'paused'
  | 'completed'
  | 'completed_with_errors';

export interface RenderQueueProgressSummary {
  phase: RenderQueuePhase;
  totalJobs: number;
  queuedCount: number;
  runningCount: number;
  pausedCount: number;
  completedCount: number;
  failedCount: number;
  cancelledCount: number;
  overallProgressPct: number;
  remainingEtaSec: number;
  totalEstimatedBytes: number;
  completedBytes: number;
  activeJobs: Array<{
    id: string;
    outputFilename: string;
    presetName: string;
    progressPct: number;
    remainingEtaSec: number;
  }>;
}

export const PRIORITY_WEIGHTS: Record<RenderPriority, number> = {
  urgent: 4,
  high: 3,
  normal: 2,
  low: 1,
};

export const STANDARD_RENDER_PRESETS: Record<string, RenderPresetSpec> = {
  youtube_1080p: {
    id: 'youtube_1080p',
    name: 'YouTube 1080p60',
    width: 1920,
    height: 1080,
    fps: 60,
    codec: 'h264',
    container: 'mp4',
    qualityTier: 'high',
    audioBitrateKbps: 192,
    includeAudio: true,
  },
  youtube_4k: {
    id: 'youtube_4k',
    name: 'YouTube 4K UHD',
    width: 3840,
    height: 2160,
    fps: 30,
    codec: 'h265',
    container: 'mp4',
    qualityTier: 'high',
    audioBitrateKbps: 256,
    includeAudio: true,
  },
  tiktok_vertical: {
    id: 'tiktok_vertical',
    name: 'TikTok / Shorts 9:16',
    width: 1080,
    height: 1920,
    fps: 30,
    codec: 'h264',
    container: 'mp4',
    qualityTier: 'standard',
    audioBitrateKbps: 192,
    includeAudio: true,
  },
  web_720p: {
    id: 'web_720p',
    name: 'Web Preview 720p',
    width: 1280,
    height: 720,
    fps: 30,
    codec: 'h264',
    container: 'mp4',
    qualityTier: 'draft',
    audioBitrateKbps: 128,
    includeAudio: true,
  },
};

const CODEC_BITRATE_FACTOR: Record<RenderCodec, number> = {
  h264: 1.0,
  h265: 0.68,
  vp9: 0.72,
  av1: 0.58,
  prores: 6.5,
  gif: 1.15,
};

const CODEC_ENCODE_COST: Record<RenderCodec, number> = {
  h264: 1.0,
  h265: 1.8,
  vp9: 1.9,
  av1: 2.6,
  prores: 0.7,
  gif: 1.4,
};

const TIER_MULTIPLIER: Record<RenderQualityTier, number> = {
  draft: 0.55,
  standard: 1.0,
  high: 1.45,
  master: 2.4,
};

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

let nextGeneratedJobSeq = 0;

function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'export';
}

/**
 * Estimates video/audio bitrate, total output size, and render duration for a preset & timeline length.
 */
export function estimateRenderJobMetrics(
  preset: RenderPresetSpec,
  durationSec: number,
  complexityMultiplier = 1
): RenderEstimate {
  const safeDuration = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 0.1);
  const w = Math.max(2, Math.round(Number.isFinite(preset.width) ? preset.width : 1920));
  const h = Math.max(2, Math.round(Number.isFinite(preset.height) ? preset.height : 1080));
  const fps = clamp(Math.round(Number.isFinite(preset.fps) ? preset.fps : 30), 1, 240);
  const totalFrames = Math.max(1, Math.round(safeDuration * fps));

  const tier = preset.qualityTier ?? 'standard';
  let videoBitrateBps: number;
  if (typeof preset.videoBitrateMbps === 'number' && Number.isFinite(preset.videoBitrateMbps) && preset.videoBitrateMbps > 0) {
    videoBitrateBps = Math.round(preset.videoBitrateMbps * 1_000_000);
  } else {
    // Baseline: 1920x1080@30fps standard H.264 ≈ 10 Mbps
    const pixelRateRatio = (w * h * fps) / (1920 * 1080 * 30);
    const codecFactor = CODEC_BITRATE_FACTOR[preset.codec] ?? 1;
    const tierFactor = TIER_MULTIPLIER[tier] ?? 1;
    const estimatedMbps = Math.max(0.4, 10 * Math.pow(pixelRateRatio, 0.85) * codecFactor * tierFactor);
    videoBitrateBps = Math.round(estimatedMbps * 1_000_000);
  }

  const hasAudio = preset.codec !== 'gif' && preset.includeAudio !== false;
  const safeAudioKbps =
    typeof preset.audioBitrateKbps === 'number' && Number.isFinite(preset.audioBitrateKbps)
      ? preset.audioBitrateKbps
      : 192;
  const audioBitrateBps = hasAudio ? Math.max(32_000, Math.round(safeAudioKbps * 1000)) : 0;
  const totalBitrateBps = videoBitrateBps + audioBitrateBps;

  const estimatedSizeBytes = Math.round((totalBitrateBps * safeDuration) / 8);
  const estimatedSizeMb = Number((estimatedSizeBytes / (1024 * 1024)).toFixed(2));

  // Throughput estimate: baseline ~4x realtime for 1080p30 H.264 on modern encoder
  const resCost = (w * h * fps) / (1920 * 1080 * 30);
  const codecCost = CODEC_ENCODE_COST[preset.codec] ?? 1;
  const safeComplexity = clamp(complexityMultiplier, 0.25, 8);
  const estimatedRenderSec = Number(
    Math.max(0.5, safeDuration * 0.25 * Math.max(0.2, resCost) * codecCost * safeComplexity).toFixed(1)
  );

  return {
    durationSec: Number(safeDuration.toFixed(3)),
    width: w,
    height: h,
    fps,
    totalFrames,
    videoBitrateBps,
    audioBitrateBps,
    totalBitrateBps,
    estimatedSizeBytes,
    estimatedSizeMb,
    estimatedRenderSec,
  };
}

/**
 * Creates a validated, immutable RenderQueueJob with bitrate/size/duration estimates.
 */
export function createRenderQueueJob(
  input: CreateRenderJobInput,
  queueOrder = 0
): RenderQueueJob {
  const priority: RenderPriority = input.priority ?? 'normal';
  const createdAtMs = input.createdAtMs ?? Date.now();
  const estimate = estimateRenderJobMetrics(
    input.preset,
    input.durationSec,
    input.complexityMultiplier ?? 1
  );

  const defaultName = `${sanitizeFilename(input.projectName)}_${sanitizeFilename(input.preset.id)}.${input.preset.container}`;
  const outputFilename = input.outputFilename?.trim() || defaultName;

  return {
    id:
      input.id?.trim() ||
      `job_${sanitizeFilename(input.preset.id)}_${createdAtMs}_${queueOrder}_${++nextGeneratedJobSeq}`,
    projectId: input.projectId,
    projectName: input.projectName,
    outputFilename,
    preset: { ...input.preset },
    priority,
    priorityWeight: PRIORITY_WEIGHTS[priority],
    queueOrder,
    status: 'queued',
    progress: 0,
    attemptCount: 0,
    maxRetries: Math.max(0, Math.round(input.maxRetries ?? 1)),
    createdAtMs,
    estimate,
  };
}

export function createRenderQueueState(
  initialJobs: RenderQueueJob[] = [],
  options: { maxConcurrent?: number; isPaused?: boolean } = {}
): RenderQueueState {
  const normalized = initialJobs.map((j, idx) => ({
    ...j,
    queueOrder: Number.isFinite(j.queueOrder) ? j.queueOrder : idx,
  }));
  const maxOrder = normalized.reduce((acc, j) => Math.max(acc, j.queueOrder), -1);

  return {
    jobs: normalized,
    maxConcurrent: clamp(Math.round(options.maxConcurrent ?? 1), 1, 8),
    isPaused: Boolean(options.isPaused),
    nextOrderSeq: maxOrder + 1,
  };
}

/**
 * Picks the next queued job according to descending priority weight, then FIFO queueOrder.
 */
export function pickNextQueuedJob(state: RenderQueueState): RenderQueueJob | null {
  const queued = state.jobs.filter((j) => j.status === 'queued');
  if (queued.length === 0) return null;
  queued.sort(
    (a, b) =>
      b.priorityWeight - a.priorityWeight ||
      a.queueOrder - b.queueOrder ||
      a.createdAtMs - b.createdAtMs
  );
  return queued[0];
}

function startAvailableJobs(state: RenderQueueState, nowMs: number): RenderQueueState {
  if (state.isPaused) return state;

  let jobs = state.jobs;
  let runningCount = jobs.filter((j) => j.status === 'running').length;

  while (runningCount < state.maxConcurrent) {
    const next = pickNextQueuedJob({ ...state, jobs });
    if (!next) break;
    jobs = jobs.map((j) =>
      j.id === next.id
        ? {
            ...j,
            status: 'running' as const,
            attemptCount: j.attemptCount + 1,
            startedAtMs: j.startedAtMs ?? nowMs,
            errorMessage: undefined,
          }
        : j
    );
    runningCount++;
  }

  return { ...state, jobs };
}

/**
 * Pure state-machine reducer advancing sequential or bounded-concurrent batch export execution.
 */
export function advanceRenderQueueState(
  state: RenderQueueState,
  action: RenderQueueAction
): RenderQueueState {
  switch (action.type) {
    case 'enqueue': {
      const assigned: RenderQueueJob = {
        ...action.job,
        queueOrder: state.nextOrderSeq,
      };
      return {
        ...state,
        jobs: [...state.jobs, assigned],
        nextOrderSeq: state.nextOrderSeq + 1,
      };
    }

    case 'start_next': {
      return startAvailableJobs(state, action.nowMs ?? Date.now());
    }

    case 'progress': {
      const p = clamp(action.progress, 0, 1);
      return {
        ...state,
        jobs: state.jobs.map((j) =>
          j.id === action.jobId && j.status === 'running' ? { ...j, progress: p } : j
        ),
      };
    }

    case 'complete': {
      const nowMs = action.nowMs ?? Date.now();
      const updated: RenderQueueState = {
        ...state,
        jobs: state.jobs.map((j) =>
          j.id === action.jobId && (j.status === 'running' || j.status === 'queued')
            ? {
                ...j,
                status: 'completed' as const,
                progress: 1,
                completedAtMs: nowMs,
                outputUrl: action.outputUrl ?? j.outputUrl,
                actualSizeBytes: action.actualSizeBytes ?? j.actualSizeBytes,
              }
            : j
        ),
      };
      return startAvailableJobs(updated, nowMs);
    }

    case 'fail': {
      const nowMs = action.nowMs ?? Date.now();
      const updated: RenderQueueState = {
        ...state,
        jobs: state.jobs.map((j) => {
          if (j.id !== action.jobId || j.status !== 'running') return j;
          const canRetry = j.attemptCount <= j.maxRetries;
          if (canRetry) {
            return {
              ...j,
              status: 'queued' as const,
              progress: 0,
              errorMessage: action.error,
            };
          }
          return {
            ...j,
            status: 'failed' as const,
            errorMessage: action.error,
            completedAtMs: nowMs,
          };
        }),
      };
      return startAvailableJobs(updated, nowMs);
    }

    case 'cancel': {
      const nowMs = action.nowMs ?? Date.now();
      const updated: RenderQueueState = {
        ...state,
        jobs: state.jobs.map((j) =>
          j.id === action.jobId && j.status !== 'completed' && j.status !== 'cancelled'
            ? { ...j, status: 'cancelled' as const, completedAtMs: nowMs }
            : j
        ),
      };
      return startAvailableJobs(updated, nowMs);
    }

    case 'retry': {
      return {
        ...state,
        jobs: state.jobs.map((j) =>
          j.id === action.jobId && (j.status === 'failed' || j.status === 'cancelled')
            ? {
                ...j,
                status: 'queued' as const,
                progress: 0,
                attemptCount: 0,
                errorMessage: undefined,
                completedAtMs: undefined,
              }
            : j
        ),
      };
    }

    case 'set_priority': {
      return {
        ...state,
        jobs: state.jobs.map((j) =>
          j.id === action.jobId
            ? { ...j, priority: action.priority, priorityWeight: PRIORITY_WEIGHTS[action.priority] }
            : j
        ),
      };
    }

    case 'reorder': {
      const idx = state.jobs.findIndex((j) => j.id === action.jobId);
      if (idx === -1) return state;
      const targetIdx = clamp(Math.round(action.targetIndex), 0, state.jobs.length - 1);
      const copy = [...state.jobs];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      const renumbered = copy.map((j, i) => ({ ...j, queueOrder: i }));
      return {
        ...state,
        jobs: renumbered,
        nextOrderSeq: renumbered.length,
      };
    }

    case 'pause_queue': {
      return {
        ...state,
        isPaused: true,
        jobs: state.jobs.map((j) =>
          j.status === 'running' ? { ...j, status: 'paused' as const } : j
        ),
      };
    }

    case 'resume_queue': {
      const nowMs = action.nowMs ?? Date.now();
      const resumed: RenderQueueState = {
        ...state,
        isPaused: false,
        jobs: state.jobs.map((j) =>
          j.status === 'paused' ? { ...j, status: 'running' as const } : j
        ),
      };
      return startAvailableJobs(resumed, nowMs);
    }

    case 'clear_finished': {
      return {
        ...state,
        jobs: state.jobs.filter(
          (j) => j.status !== 'completed' && j.status !== 'cancelled' && j.status !== 'failed'
        ),
      };
    }
  }
}

/**
 * Summarizes overall batch render progress, weighted completion %, remaining ETA, and phase.
 */
export function summarizeRenderQueueProgress(
  state: RenderQueueState
): RenderQueueProgressSummary {
  let queuedCount = 0;
  let runningCount = 0;
  let pausedCount = 0;
  let completedCount = 0;
  let failedCount = 0;
  let cancelledCount = 0;

  let weightedTotal = 0;
  let weightedDone = 0;
  let remainingEtaSec = 0;
  let totalEstimatedBytes = 0;
  let completedBytes = 0;

  const activeJobs: RenderQueueProgressSummary['activeJobs'] = [];

  for (const job of state.jobs) {
    switch (job.status) {
      case 'queued':
        queuedCount++;
        break;
      case 'running':
        runningCount++;
        break;
      case 'paused':
        pausedCount++;
        break;
      case 'completed':
        completedCount++;
        break;
      case 'failed':
        failedCount++;
        break;
      case 'cancelled':
        cancelledCount++;
        break;
    }

    if (job.status === 'cancelled') continue;

    const weight = Math.max(0.5, job.estimate.estimatedRenderSec);
    weightedTotal += weight;

    const jobSize = job.actualSizeBytes ?? job.estimate.estimatedSizeBytes;
    totalEstimatedBytes += jobSize;

    if (job.status === 'completed') {
      weightedDone += weight;
      completedBytes += jobSize;
    } else if (job.status === 'running' || job.status === 'paused') {
      const p = clamp(job.progress, 0, 1);
      weightedDone += weight * p;
      completedBytes += Math.round(jobSize * p);
      const rem = Number((weight * (1 - p)).toFixed(1));
      remainingEtaSec += rem;
      if (job.status === 'running') {
        activeJobs.push({
          id: job.id,
          outputFilename: job.outputFilename,
          presetName: job.preset.name,
          progressPct: Number((p * 100).toFixed(1)),
          remainingEtaSec: rem,
        });
      }
    } else if (job.status === 'queued') {
      remainingEtaSec += weight;
    }
  }

  const activeOrPending = queuedCount + runningCount + pausedCount;
  let phase: RenderQueuePhase = 'idle';
  if (state.jobs.length === 0) {
    phase = 'idle';
  } else if (runningCount > 0) {
    phase = 'rendering';
  } else if (state.isPaused && activeOrPending > 0) {
    phase = 'paused';
  } else if (queuedCount > 0) {
    phase = 'idle';
  } else if (failedCount > 0) {
    phase = 'completed_with_errors';
  } else if (completedCount > 0) {
    phase = 'completed';
  }

  const overallProgressPct =
    weightedTotal > 0 ? Number(((weightedDone / weightedTotal) * 100).toFixed(2)) : 0;

  return {
    phase,
    totalJobs: state.jobs.length,
    queuedCount,
    runningCount,
    pausedCount,
    completedCount,
    failedCount,
    cancelledCount,
    overallProgressPct,
    remainingEtaSec: Number(remainingEtaSec.toFixed(1)),
    totalEstimatedBytes,
    completedBytes,
    activeJobs,
  };
}
