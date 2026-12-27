import {
  sendDesktopHostCommand,
  isDesktopAppShell,
} from '../lib/apiBase';
import type {
  DesktopReleaseManifest,
  DesktopUpdateCheckResult,
} from './desktopReleaseManifest';

export interface DesktopUpdateDownloadState {
  status: 'idle' | 'downloading' | 'verifying' | 'ready' | 'error';
  version: string | null;
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number;
  installerPath: string | null;
  expectedSha256: string | null;
  error: string | null;
}

export interface LocalDesktopCapabilities {
  selfHosted: boolean;
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  pythonAvailable: boolean;
  pythonVersion: string | null;
  pythonCommand: string | null;
  csharpHostAvailable: boolean;
  csharpHostMode: 'exe' | 'dll' | 'none';
  gpu: {
    encoders: string[];
    nvidiaGpu: string | null;
    cudaReady: boolean;
    preferredH264: string;
    preferredHevc: string;
  };
  packages: {
    faster_whisper: boolean;
    scenedetect: boolean;
    edge_tts: boolean;
    numpy: boolean;
    cv2: boolean;
    torch: boolean;
    rembg: boolean;
    PyQt6: boolean;
    yt_dlp: boolean;
  };
  features: {
    sceneCut: boolean;
    beatDetect: boolean;
    silenceDetect: boolean;
    contactSheet: boolean;
    fasterWhisper: boolean;
    edgeTts: boolean;
    gpuExport: boolean;
    csharpAudit: boolean;
  };
  checkedAt: string;
}

const MAX_LOCAL_UPLOAD_BYTES = 450 * 1024 * 1024;
let cachedCaps: LocalDesktopCapabilities | null | undefined = undefined;
let cachedAt = 0;
const CACHE_TTL_MS = 45_000;

export function clearLocalDesktopCapabilitiesCache(): void {
  cachedCaps = undefined;
  cachedAt = 0;
}

function guessMediaExt(mediaUrl: string, mimeType?: string): string {
  const cleanUrl = mediaUrl.split('?')[0].split('#')[0];
  const m = cleanUrl.match(/\.([a-z0-9]{2,5})$/i);
  if (m) return m[1].toLowerCase();
  if (mimeType) {
    if (mimeType.includes('wav')) return 'wav';
    if (mimeType.includes('webm')) return 'webm';
    if (mimeType.includes('quicktime') || mimeType.includes('mov')) return 'mov';
    if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
    if (mimeType.includes('ogg')) return 'ogg';
  }
  return 'mp4';
}

async function fetchMediaBlobWithinLimit(mediaUrl: string, signal?: AbortSignal): Promise<{ blob: Blob; ext: string } | null> {
  if (!mediaUrl) return null;
  try {
    const resp = await fetch(mediaUrl, { signal });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!blob || blob.size < 32 || blob.size > MAX_LOCAL_UPLOAD_BYTES) {
      return null;
    }
    return { blob, ext: guessMediaExt(mediaUrl, blob.type) };
  } catch {
    return null;
  }
}

export async function probeLocalDesktopCapabilities(
  forceRefresh = false
): Promise<LocalDesktopCapabilities | null> {
  if (!forceRefresh && cachedCaps !== undefined && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedCaps;
  }

  try {
    const ctrl = new AbortController();
    const timer = globalThis.setTimeout(() => ctrl.abort(), 1400);
    const healthResp = await fetch(forceRefresh ? '/api/health?refresh=1' : '/api/health', {
      signal: ctrl.signal,
    }).finally(() => globalThis.clearTimeout(timer));

    const ct = healthResp.headers.get('content-type') || '';
    if (!healthResp.ok || !ct.includes('application/json')) {
      cachedCaps = null;
      cachedAt = Date.now();
      return null;
    }

    const healthJson = (await healthResp.json()) as {
      ok?: boolean;
      selfHosted?: boolean;
      ffmpegAvailable?: boolean;
      pythonAvailable?: boolean;
      pythonVersion?: string | null;
      csharpHostAvailable?: boolean;
      gpuEncoders?: string[];
      nvidiaGpu?: string | null;
      preferredGpuH264?: string;
      preferredGpuHevc?: string;
      packages?: LocalDesktopCapabilities['packages'] | null;
      features?: LocalDesktopCapabilities['features'] | null;
      endpoints?: { localCapabilities?: string };
    };

    if (!healthJson?.ok || !healthJson?.selfHosted) {
      cachedCaps = null;
      cachedAt = Date.now();
      return null;
    }

    const capEndpoint = healthJson.endpoints?.localCapabilities || '/api/local/capabilities';
    const capCtrl = new AbortController();
    const capTimer = globalThis.setTimeout(() => capCtrl.abort(), 3000);
    try {
      const capResp = await fetch(forceRefresh ? `${capEndpoint}?refresh=1` : capEndpoint, {
        signal: capCtrl.signal,
      }).finally(() => globalThis.clearTimeout(capTimer));
      if (capResp.ok && (capResp.headers.get('content-type') || '').includes('application/json')) {
        const capJson = (await capResp.json()) as { ok?: boolean; data?: LocalDesktopCapabilities };
        if (capJson?.ok && capJson.data) {
          cachedCaps = capJson.data;
          cachedAt = Date.now();
          return cachedCaps;
        }
      }
    } catch {
      // Build fallback summary from /api/health if /api/local/capabilities timed out
    }

    const fallback: LocalDesktopCapabilities = {
      selfHosted: true,
      ffmpegAvailable: Boolean(healthJson.ffmpegAvailable),
      ffprobeAvailable: Boolean(healthJson.ffmpegAvailable),
      pythonAvailable: Boolean(healthJson.pythonAvailable),
      pythonVersion: healthJson.pythonVersion || null,
      pythonCommand: null,
      csharpHostAvailable: Boolean(healthJson.csharpHostAvailable),
      csharpHostMode: healthJson.csharpHostAvailable ? 'dll' : 'none',
      gpu: {
        encoders: Array.isArray(healthJson.gpuEncoders) ? healthJson.gpuEncoders : [],
        nvidiaGpu: healthJson.nvidiaGpu || null,
        cudaReady: Boolean(healthJson.nvidiaGpu),
        preferredH264: healthJson.preferredGpuH264 || 'libx264',
        preferredHevc: healthJson.preferredGpuHevc || 'libx265',
      },
      packages: healthJson.packages || {
        faster_whisper: false,
        scenedetect: false,
        edge_tts: false,
        numpy: false,
        cv2: false,
        torch: false,
        rembg: false,
        PyQt6: false,
        yt_dlp: false,
      },
      features: healthJson.features || {
        sceneCut: Boolean(healthJson.ffmpegAvailable && healthJson.pythonAvailable),
        beatDetect: Boolean(healthJson.ffmpegAvailable && healthJson.pythonAvailable),
        silenceDetect: Boolean(healthJson.ffmpegAvailable && healthJson.pythonAvailable),
        contactSheet: Boolean(healthJson.ffmpegAvailable && healthJson.pythonAvailable),
        fasterWhisper: Boolean(healthJson.packages?.faster_whisper),
        edgeTts: Boolean(healthJson.packages?.edge_tts),
        gpuExport: Boolean(healthJson.gpuEncoders?.length),
        csharpAudit: Boolean(healthJson.csharpHostAvailable),
      },
      checkedAt: new Date().toISOString(),
    };
    cachedCaps = fallback;
    cachedAt = Date.now();
    return fallback;
  } catch {
    cachedCaps = null;
    cachedAt = Date.now();
    return null;
  }
}

export async function detectScenesViaLocalPython(
  mediaUrl: string,
  options: { threshold?: number; minSceneLenSec?: number; signal?: AbortSignal } = {}
): Promise<{
  engine: string;
  cutTimestampsSec: number[];
  scenes: Array<{ index: number; start_sec: number; end_sec: number; duration_sec: number }>;
} | null> {
  const caps = await probeLocalDesktopCapabilities();
  if (!caps?.selfHosted || !caps.features.sceneCut) return null;

  const loaded = await fetchMediaBlobWithinLimit(mediaUrl, options.signal);
  if (!loaded) return null;

  const params = new URLSearchParams({
    ext: loaded.ext,
    threshold: String(options.threshold ?? 0.32),
    minSceneLen: String(options.minSceneLenSec ?? 0.8),
  });
  const resp = await fetch(`/api/local/scene-cut?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: loaded.blob,
    signal: options.signal,
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    ok?: boolean;
    data?: {
      engine?: string;
      cut_timestamps_sec?: number[];
      scenes?: Array<{ index: number; start_sec: number; end_sec: number; duration_sec: number }>;
    };
  };
  if (!json?.ok || !json.data) return null;
  return {
    engine: json.data.engine || 'python-scene-cut',
    cutTimestampsSec: Array.isArray(json.data.cut_timestamps_sec) ? json.data.cut_timestamps_sec : [],
    scenes: Array.isArray(json.data.scenes) ? json.data.scenes : [],
  };
}

export async function detectBeatsViaLocalPython(
  mediaUrl: string,
  options: { sensitivity?: number; minIntervalSec?: number; signal?: AbortSignal } = {}
): Promise<{
  engine: string;
  estimatedBpm: number;
  beatTimestampsSec: number[];
} | null> {
  const caps = await probeLocalDesktopCapabilities();
  if (!caps?.selfHosted || !caps.features.beatDetect) return null;

  const loaded = await fetchMediaBlobWithinLimit(mediaUrl, options.signal);
  if (!loaded) return null;

  const params = new URLSearchParams({
    ext: loaded.ext,
    sensitivity: String(options.sensitivity ?? 1.35),
    minInterval: String(options.minIntervalSec ?? 0.28),
  });
  const resp = await fetch(`/api/local/beat-detect?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: loaded.blob,
    signal: options.signal,
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    ok?: boolean;
    data?: {
      engine?: string;
      estimated_bpm?: number;
      beat_timestamps_sec?: number[];
    };
  };
  if (!json?.ok || !json.data) return null;
  return {
    engine: json.data.engine || 'ffmpeg-pcm-energy-flux',
    estimatedBpm: Number(json.data.estimated_bpm || 0),
    beatTimestampsSec: Array.isArray(json.data.beat_timestamps_sec) ? json.data.beat_timestamps_sec : [],
  };
}

export async function detectSilenceViaLocalPython(
  mediaUrl: string,
  options: { noiseDb?: number; minSilenceSec?: number; minKeepSec?: number; signal?: AbortSignal } = {}
): Promise<{
  silenceSegments: Array<{ start_sec: number; end_sec: number; duration_sec: number }>;
  keepSegments: Array<{ start_sec: number; end_sec: number; duration_sec: number }>;
  totalSilenceSec: number;
} | null> {
  const caps = await probeLocalDesktopCapabilities();
  if (!caps?.selfHosted || !caps.features.silenceDetect) return null;

  const loaded = await fetchMediaBlobWithinLimit(mediaUrl, options.signal);
  if (!loaded) return null;

  const params = new URLSearchParams({
    ext: loaded.ext,
    noiseDb: String(options.noiseDb ?? -34),
    minSilenceSec: String(options.minSilenceSec ?? 0.45),
    minKeepSec: String(options.minKeepSec ?? 0.25),
  });
  const resp = await fetch(`/api/local/silence-detect?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: loaded.blob,
    signal: options.signal,
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    ok?: boolean;
    data?: {
      silence_segments?: Array<{ start_sec: number; end_sec: number; duration_sec: number }>;
      keep_segments?: Array<{ start_sec: number; end_sec: number; duration_sec: number }>;
      total_silence_sec?: number;
    };
  };
  if (!json?.ok || !json.data) return null;
  return {
    silenceSegments: Array.isArray(json.data.silence_segments) ? json.data.silence_segments : [],
    keepSegments: Array.isArray(json.data.keep_segments) ? json.data.keep_segments : [],
    totalSilenceSec: Number(json.data.total_silence_sec || 0),
  };
}

export interface ContactSheetResult {
  engine: string;
  cols: number;
  rows: number;
  totalDurationSec: number;
  frameTimestampsSec: number[];
  dataUrl: string;
}

/**
 * Generates a browser-side tiled JPEG contact sheet from a `<video>` element (100% Web/Mobile fallback).
 */
export async function generateContactSheetInBrowser(
  mediaUrl: string,
  options: { cols?: number; rows?: number; tileWidth?: number; signal?: AbortSignal } = {}
): Promise<ContactSheetResult | null> {
  if (typeof document === 'undefined' || !mediaUrl) return null;
  const cols = Math.max(1, Math.min(6, Math.round(options.cols ?? 4)));
  const rows = Math.max(1, Math.min(6, Math.round(options.rows ?? 3)));
  const tileW = Math.max(120, Math.min(360, Math.round(options.tileWidth ?? 240)));

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  video.src = mediaUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = globalThis.setTimeout(() => reject(new Error('video-metadata-timeout')), 6000);
      video.onloadedmetadata = () => {
        globalThis.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        globalThis.clearTimeout(timer);
        reject(new Error('video-load-error'));
      };
    });
    const dur = Math.max(0.5, Number.isFinite(video.duration) ? video.duration : 0.5);
    const vW = video.videoWidth || 16;
    const vH = video.videoHeight || 9;
    const tileH = Math.max(68, Math.round((tileW * vH) / Math.max(1, vW)));
    const pad = 4;
    const canvas = document.createElement('canvas');
    canvas.width = cols * tileW + (cols + 1) * pad;
    canvas.height = rows * tileH + (rows + 1) * pad;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#0D1016';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const total = cols * rows;
    const step = dur / total;
    const timestamps: number[] = [];
    for (let i = 0; i < total; i++) {
      if (options.signal?.aborted) return null;
      const t = Number(Math.min(Math.max(0, dur - 0.05), (i + 0.5) * step).toFixed(2));
      timestamps.push(t);
      await new Promise<void>((resolve) => {
        const timer = globalThis.setTimeout(resolve, 1200);
        video.onseeked = () => {
          globalThis.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = t;
        } catch {
          globalThis.clearTimeout(timer);
          resolve();
        }
      });
      const col = i % cols;
      const row = Math.floor(i / cols);
      const dx = pad + col * (tileW + pad);
      const dy = pad + row * (tileH + pad);
      ctx.drawImage(video, dx, dy, tileW, tileH);
      // Stamp compact timestamp badge
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(dx + 4, dy + tileH - 18, 46, 14);
      ctx.fillStyle = '#00CAE0';
      ctx.font = 'bold 10px monospace';
      const mm = String(Math.floor(t / 60)).padStart(2, '0');
      const ss = (t % 60).toFixed(1).padStart(4, '0');
      ctx.fillText(`${mm}:${ss}`, dx + 7, dy + tileH - 7);
    }
    return {
      engine: 'browser-canvas-contact-sheet',
      cols,
      rows,
      totalDurationSec: Number(dur.toFixed(2)),
      frameTimestampsSec: timestamps,
      dataUrl: canvas.toDataURL('image/jpeg', 0.8),
    };
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

/**
 * Generates a video contact sheet via local Python/FFmpeg bridge, falling back cleanly to browser `<canvas>`.
 */
export async function generateContactSheetWithFallback(
  mediaUrl: string,
  options: { cols?: number; rows?: number; tileWidth?: number; signal?: AbortSignal } = {}
): Promise<ContactSheetResult | null> {
  const caps = await probeLocalDesktopCapabilities();
  if (caps?.selfHosted && caps.features.contactSheet) {
    try {
      const loaded = await fetchMediaBlobWithinLimit(mediaUrl, options.signal);
      if (loaded) {
        const params = new URLSearchParams({
          ext: loaded.ext,
          cols: String(options.cols ?? 4),
          rows: String(options.rows ?? 3),
          tileWidth: String(options.tileWidth ?? 280),
        });
        const resp = await fetch(`/api/local/contact-sheet?${params.toString()}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: loaded.blob,
          signal: options.signal,
        });
        if (resp.ok) {
          const json = (await resp.json()) as {
            ok?: boolean;
            data?: {
              engine?: string;
              cols?: number;
              rows?: number;
              total_duration_sec?: number;
              frame_timestamps_sec?: number[];
              data_url?: string;
            };
          };
          if (json?.ok && json.data?.data_url) {
            return {
              engine: json.data.engine || 'ffmpeg-tile-contact-sheet',
              cols: Number(json.data.cols || 4),
              rows: Number(json.data.rows || 3),
              totalDurationSec: Number(json.data.total_duration_sec || 0),
              frameTimestampsSec: Array.isArray(json.data.frame_timestamps_sec)
                ? json.data.frame_timestamps_sec
                : [],
              dataUrl: json.data.data_url,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly to browser canvas contact sheet
    }
  }
  return generateContactSheetInBrowser(mediaUrl, options);
}

/**
 * Browser Web Audio RMS silence detector fallback for Web & Mobile when Python/FFmpeg isn't running.
 */
export async function detectSilenceInBrowserFallback(
  mediaUrl: string,
  options: { noiseDb?: number; minSilenceSec?: number; minKeepSec?: number } = {}
): Promise<{
  silenceSegments: Array<{ start_sec: number; end_sec: number; duration_sec: number }>;
  keepSegments: Array<{ start_sec: number; end_sec: number; duration_sec: number }>;
  totalSilenceSec: number;
  engine: string;
} | null> {
  if (typeof window === 'undefined' || !mediaUrl) return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  let ctx: AudioContext | null = null;
  try {
    const resp = await fetch(mediaUrl);
    if (!resp.ok) return null;
    const arr = await resp.arrayBuffer();
    if (arr.byteLength < 64 || arr.byteLength > 120 * 1024 * 1024) return null;
    ctx = new AudioCtx();
    const audioBuf = await ctx.decodeAudioData(arr);
    const ch = audioBuf.getChannelData(0);
    const sr = audioBuf.sampleRate;
    const winSec = 0.05;
    const winSize = Math.max(64, Math.floor(sr * winSec));
    const noiseDb = options.noiseDb ?? -34;
    const ampThreshold = Math.pow(10, noiseDb / 20);
    const minSilSec = Math.max(0.2, options.minSilenceSec ?? 0.45);
    const minKeepSec = Math.max(0.2, options.minKeepSec ?? 0.25);

    const silences: Array<{ start_sec: number; end_sec: number; duration_sec: number }> = [];
    let silStart: number | null = null;
    for (let i = 0; i < ch.length; i += winSize) {
      const end = Math.min(ch.length, i + winSize);
      let sumSq = 0;
      for (let j = i; j < end; j++) sumSq += ch[j] * ch[j];
      const rms = Math.sqrt(sumSq / Math.max(1, end - i));
      const t = i / sr;
      if (rms < ampThreshold) {
        if (silStart === null) silStart = t;
      } else if (silStart !== null) {
        const d = t - silStart;
        if (d >= minSilSec) {
          silences.push({
            start_sec: Number(silStart.toFixed(3)),
            end_sec: Number(t.toFixed(3)),
            duration_sec: Number(d.toFixed(3)),
          });
        }
        silStart = null;
      }
    }
    const dur = audioBuf.duration;
    if (silStart !== null && dur - silStart >= minSilSec) {
      silences.push({
        start_sec: Number(silStart.toFixed(3)),
        end_sec: Number(dur.toFixed(3)),
        duration_sec: Number((dur - silStart).toFixed(3)),
      });
    }

    const keepSegments: Array<{ start_sec: number; end_sec: number; duration_sec: number }> = [];
    let cursor = 0;
    for (const s of silences) {
      if (s.start_sec - cursor >= minKeepSec) {
        keepSegments.push({
          start_sec: Number(cursor.toFixed(3)),
          end_sec: Number(s.start_sec.toFixed(3)),
          duration_sec: Number((s.start_sec - cursor).toFixed(3)),
        });
      }
      cursor = Math.max(cursor, s.end_sec);
    }
    if (dur - cursor >= minKeepSec) {
      keepSegments.push({
        start_sec: Number(cursor.toFixed(3)),
        end_sec: Number(dur.toFixed(3)),
        duration_sec: Number((dur - cursor).toFixed(3)),
      });
    }

    return {
      silenceSegments: silences,
      keepSegments,
      totalSilenceSec: Number(silences.reduce((a, s) => a + s.duration_sec, 0).toFixed(3)),
      engine: 'browser-webaudio-rms',
    };
  } catch {
    return null;
  } finally {
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }
}

export async function exportCapCutDraftToDesktopFolder(bundle: {
  folderSlug: string;
  draftContent: Record<string, unknown>;
  draftMetaInfo: Record<string, unknown>;
}): Promise<{ ok: boolean; draftDir?: string; capcutNotInstalled?: boolean; error?: string }> {
  try {
    const resp = await fetch('/api/local/capcut-draft/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      draftDir?: string;
      capcutNotInstalled?: boolean;
      error?: string;
    } | null;
    if (!resp.ok || !json?.ok) {
      return {
        ok: false,
        capcutNotInstalled: Boolean(json?.capcutNotInstalled),
        error: json?.error || `HTTP ${resp.status}`,
      };
    }
    return { ok: true, draftDir: json.draftDir };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function transcribeViaLocalPythonFasterWhisper(
  wavBlob: Blob,
  options: { language?: string; model?: string; signal?: AbortSignal } = {}
): Promise<{
  engine: string;
  language: string;
  wordTimestamps?: boolean;
  segments: Array<{
    startTime: number;
    duration: number;
    text: string;
    words?: Array<{ word: string; start: number; end: number }>;
  }>;
} | null> {
  const caps = await probeLocalDesktopCapabilities();
  if (!caps?.selfHosted || !caps.features.fasterWhisper) return null;

  const params = new URLSearchParams({
    ext: 'wav',
    model: options.model || (caps.gpu.cudaReady ? 'small' : 'base'),
    language: options.language || 'auto',
    device: 'auto',
  });
  const resp = await fetch(`/api/local/transcribe?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: wavBlob,
    signal: options.signal,
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    ok?: boolean;
    data?: {
      engine?: string;
      device?: string;
      language?: string;
      word_timestamps?: boolean;
      segments?: Array<{
        start_sec: number;
        end_sec: number;
        text: string;
        words?: Array<{ word: string; start: number; end: number }>;
      }>;
    };
  };
  if (!json?.ok || !json.data || !Array.isArray(json.data.segments)) return null;
  const mapped = json.data.segments
    .map((s) => ({
      startTime: Math.max(0, Number(s.start_sec || 0)),
      duration: Math.max(0.2, Number(s.end_sec || 0) - Number(s.start_sec || 0)),
      text: String(s.text || '').trim(),
      ...(Array.isArray(s.words) && s.words.length > 0 ? { words: s.words } : {}),
    }))
    .filter((s) => Boolean(s.text));
  if (mapped.length === 0) return null;
  return {
    engine: `Python Faster-Whisper (${json.data.device || 'auto'})`,
    language: json.data.language || options.language || 'auto',
    wordTimestamps: Boolean(json.data.word_timestamps),
    segments: mapped,
  };
}

export async function runCsharpHostAction(
  action: 'inspect' | 'validate' | 'export-edl' | 'export-fcpxml' | 'chapters',
  project: unknown,
  fps = 30
): Promise<{ ok: boolean; mode?: string; output?: string; report?: unknown } | null> {
  const caps = await probeLocalDesktopCapabilities();
  if (!caps?.selfHosted || !caps.features.csharpAudit) return null;

  const resp = await fetch('/api/local/csharp-audit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, project, fps }),
  });
  if (!resp.ok) return null;
  const json = (await resp.json()) as { ok?: boolean; mode?: string; output?: string; report?: unknown };
  if (!json?.ok) return null;
  return {
    ok: true,
    mode: json.mode,
    output: json.output,
    report: json.report,
  };
}

export async function checkForDesktopUpdates(force = false): Promise<DesktopUpdateCheckResult | null> {
  try {
    const url = force ? '/api/desktop/update/check?force=1' : '/api/desktop/update/check';
    const resp = await fetch(url, { method: 'GET' });
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !ct.includes('application/json')) return null;
    const json = (await resp.json()) as { ok?: boolean } & Partial<DesktopUpdateCheckResult>;
    if (!json?.ok || !json.latestVersion) return null;
    return {
      currentVersion: json.currentVersion || '1.0.0',
      latestVersion: json.latestVersion,
      hasUpdate: Boolean(json.hasUpdate),
      canAutoInstall: Boolean(json.canAutoInstall),
      source: json.source || 'none',
      releasePageUrl: json.releasePageUrl || 'https://github.com/LoiHoRyan/TDO-CUT/releases',
      manifest: json.manifest || null,
      checkedAt: json.checkedAt || new Date().toISOString(),
      ...(json.error ? { error: json.error } : {}),
    };
  } catch {
    return null;
  }
}

export async function startDesktopUpdateDownload(
  manifest: DesktopReleaseManifest
): Promise<DesktopUpdateDownloadState | null> {
  try {
    const resp = await fetch('/api/desktop/update/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ manifest }),
    });
    const json = (await resp.json().catch(() => null)) as ({ ok?: boolean } & Partial<DesktopUpdateDownloadState>) | null;
    if (!resp.ok || !json?.ok) {
      return {
        status: 'error',
        version: manifest.version,
        progressPct: 0,
        downloadedBytes: 0,
        totalBytes: manifest.sizeBytes || 0,
        installerPath: null,
        expectedSha256: manifest.sha256,
        error: json?.error || `HTTP ${resp.status}`,
      };
    }
    return {
      status: json.status || 'downloading',
      version: json.version || manifest.version,
      progressPct: json.progressPct ?? 0,
      downloadedBytes: json.downloadedBytes ?? 0,
      totalBytes: json.totalBytes ?? 0,
      installerPath: json.installerPath ?? null,
      expectedSha256: json.expectedSha256 ?? manifest.sha256,
      error: json.error ?? null,
    };
  } catch (err) {
    return {
      status: 'error',
      version: manifest.version,
      progressPct: 0,
      downloadedBytes: 0,
      totalBytes: manifest.sizeBytes || 0,
      installerPath: null,
      expectedSha256: manifest.sha256,
      error: err instanceof Error ? err.message : 'Download failed',
    };
  }
}

export async function getDesktopUpdateStatus(): Promise<DesktopUpdateDownloadState | null> {
  try {
    const resp = await fetch('/api/desktop/update/status');
    const ct = resp.headers.get('content-type') || '';
    if (!resp.ok || !ct.includes('application/json')) return null;
    const json = (await resp.json()) as { ok?: boolean } & Partial<DesktopUpdateDownloadState>;
    if (!json?.ok) return null;
    return {
      status: json.status || 'idle',
      version: json.version ?? null,
      progressPct: json.progressPct ?? 0,
      downloadedBytes: json.downloadedBytes ?? 0,
      totalBytes: json.totalBytes ?? 0,
      installerPath: json.installerPath ?? null,
      expectedSha256: json.expectedSha256 ?? null,
      error: json.error ?? null,
    };
  } catch {
    return null;
  }
}

export async function installDownloadedDesktopUpdate(): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch('/api/desktop/update/install', { method: 'POST' });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      delegateToHost?: boolean;
      installerPath?: string;
      launched?: boolean;
      error?: string;
    } | null;
    if (!resp.ok || !json?.ok) {
      return { ok: false, error: json?.error || `HTTP ${resp.status}` };
    }
    if (json.delegateToHost && json.installerPath && isDesktopAppShell()) {
      const sent = sendDesktopHostCommand('launch-installer-update', { path: json.installerPath });
      if (!sent) {
        return { ok: false, error: 'Failed to invoke TDOCUT Desktop installer host.' };
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Install launch failed' };
  }
}
