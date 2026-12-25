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

export async function transcribeViaLocalPythonFasterWhisper(
  wavBlob: Blob,
  options: { language?: string; model?: string; signal?: AbortSignal } = {}
): Promise<{
  engine: string;
  language: string;
  segments: Array<{ startTime: number; duration: number; text: string }>;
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
      segments?: Array<{ start_sec: number; end_sec: number; text: string }>;
    };
  };
  if (!json?.ok || !json.data || !Array.isArray(json.data.segments)) return null;
  const mapped = json.data.segments
    .map((s) => ({
      startTime: Math.max(0, Number(s.start_sec || 0)),
      duration: Math.max(0.25, Number(s.end_sec || 0) - Number(s.start_sec || 0)),
      text: String(s.text || '').trim(),
    }))
    .filter((s) => Boolean(s.text));
  if (mapped.length === 0) return null;
  return {
    engine: `Python Faster-Whisper (${json.data.device || 'auto'})`,
    language: json.data.language || options.language || 'auto',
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
