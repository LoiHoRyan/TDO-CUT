import { isDesktopAppShell, isLocalDesktopServerOrigin } from '../lib/apiBase';
import type { ProxyTargetTier } from './proxyMediaPlanner';

const SAFE_DATA_BASE64_PREFIXES = new Map<string, string>([
  ['data:image/png;base64,', 'data:image/png;base64,'],
  ['data:image/jpeg;base64,', 'data:image/jpeg;base64,'],
  ['data:image/jpg;base64,', 'data:image/jpeg;base64,'],
  ['data:image/webp;base64,', 'data:image/webp;base64,'],
  ['data:image/gif;base64,', 'data:image/gif;base64,'],
  ['data:image/svg+xml;base64,', 'data:image/svg+xml;base64,'],
  ['data:image/bmp;base64,', 'data:image/bmp;base64,'],
  ['data:audio/wav;base64,', 'data:audio/wav;base64,'],
  ['data:audio/mpeg;base64,', 'data:audio/mpeg;base64,'],
  ['data:audio/mp4;base64,', 'data:audio/mp4;base64,'],
  ['data:audio/ogg;base64,', 'data:audio/ogg;base64,'],
  ['data:video/mp4;base64,', 'data:video/mp4;base64,'],
  ['data:video/webm;base64,', 'data:video/webm;base64,'],
]);

/**
 * Escapes HTML meta-characters (`<`, `>`, `"`, `'`) in validated URLs so DOM sinks
 * cannot reinterpret URL text as HTML markup.
 */
function escapeUrlMetaChars(safeUrl: string): string {
  return safeUrl.replace(/[<>"']/g, (ch) =>
    ch === '<' ? '%3C' : ch === '>' ? '%3E' : ch === '"' ? '%22' : '%27'
  );
}

/**
 * Validates and reconstructs a safe playback/download URL restricted strictly to
 * `blob:`, `https:`, `http:`, or app-relative `/path` routes (no `data:` or script schemes).
 */
export function toSafePlaybackUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('//')) return '';
  let normalized = '';
  if (trimmed.startsWith('/')) {
    try {
      const relParsed = new URL(trimmed, 'https://tdocut.invalid');
      if (relParsed.origin === 'https://tdocut.invalid' && relParsed.pathname.startsWith('/')) {
        normalized = `${relParsed.pathname}${relParsed.search}${relParsed.hash}`;
      }
    } catch {
      return '';
    }
  } else {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'blob:') {
        normalized = trimmed.includes('%') ? parsed.href : encodeURI(parsed.href);
      } else if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        normalized = parsed.href;
      }
    } catch {
      return '';
    }
  }
  return normalized ? escapeUrlMetaChars(normalized) : '';
}

const SAFE_MEDIA_URL_SCHEME_RE = /^(?:blob:|data:(?:image|video|audio)\/|https?:\/\/|\/(?!\/))/i;
const SAFE_PLAYBACK_URL_SCHEME_RE = /^(?:blob:|https?:\/\/|\/(?!\/))/i;

/**
 * Checks whether a playback or download URL uses a safe non-data scheme
 * (`blob:`, `http(s):`, or local `/path`), blocking `data:`, `javascript:`,
 * `vbscript:`, and protocol-relative strings.
 */
export function isSafePlaybackUrl(rawUrl?: string | null): boolean {
  const trimmed = String(rawUrl || '').trim();
  return Boolean(trimmed) && SAFE_PLAYBACK_URL_SCHEME_RE.test(trimmed);
}

/**
 * Checks whether a media or navigation URL uses a safe media/navigation scheme
 * (`blob:`, `data:image|video|audio`, `http(s):`, or local `/path`), blocking
 * `javascript:`, `vbscript:`, `data:text/html`, or protocol-relative strings.
 */
export function isSafeMediaUrl(rawUrl?: string | null): boolean {
  const trimmed = String(rawUrl || '').trim();
  return Boolean(trimmed) && SAFE_MEDIA_URL_SCHEME_RE.test(trimmed);
}

/**
 * Validates and reconstructs a safe media, poster, or thumbnail URL (`blob:`,
 * `http(s):`, `/path`, or safe `data:image|video|audio` payloads), blocking
 * `javascript:`, `vbscript:`, `data:text/html`, and protocol-relative URLs.
 */
export function toSafeMediaUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('//')) return '';
  if (/^data:/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx <= 5) return '';
    const headerLower = trimmed.slice(0, commaIdx + 1).toLowerCase();
    const payload = trimmed.slice(commaIdx + 1);
    const safeBase64Header = SAFE_DATA_BASE64_PREFIXES.get(headerLower);
    if (safeBase64Header) {
      const cleanB64 = payload.replace(/[^A-Za-z0-9+/=_-]/g, '');
      return cleanB64 ? escapeUrlMetaChars(`${safeBase64Header}${cleanB64}`) : '';
    }
    if (headerLower === 'data:image/svg+xml;charset=utf-8,') {
      try {
        return escapeUrlMetaChars(
          `data:image/svg+xml;charset=utf-8,${encodeURIComponent(decodeURIComponent(payload))}`
        );
      } catch {
        return escapeUrlMetaChars(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(payload)}`);
      }
    }
    if (headerLower === 'data:image/svg+xml;utf8,') {
      try {
        return escapeUrlMetaChars(
          `data:image/svg+xml;utf8,${encodeURIComponent(decodeURIComponent(payload))}`
        );
      } catch {
        return escapeUrlMetaChars(`data:image/svg+xml;utf8,${encodeURIComponent(payload)}`);
      }
    }
    return '';
  }
  return toSafePlaybackUrl(trimmed);
}

export interface ProbedBrowserVideoMeta {
  duration: number;
  thumb?: string;
  width?: number;
  height?: number;
  needsCompatTranscode?: boolean;
  decodeFailed?: boolean;
}

/**
 * Evaluates whether a sampled RGBA buffer from a canvas frame represents an undecoded/empty black frame
 * or a valid rendered video frame.
 */
export function isSampledCanvasFrameEmptyOrPitchBlack(rgba: Uint8ClampedArray): boolean {
  if (!rgba || rgba.length < 4) return true;
  let maxRgb = 0;
  let maxAlpha = 0;
  for (let i = 0; i < rgba.length; i += 16) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const a = rgba[i + 3];
    if (a > maxAlpha) maxAlpha = a;
    if (a > 0) {
      const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (m > maxRgb) maxRgb = m;
      if (maxRgb >= 6) return false;
    }
  }
  return maxAlpha === 0 || maxRgb < 6;
}

export async function probeBrowserVideoFile(
  objectUrl: string,
  timeoutMs = 9000
): Promise<ProbedBrowserVideoMeta> {
  return new Promise<ProbedBrowserVideoMeta>((resolve) => {
    let settled = false;
    let detectedDuration = 5.0;
    let detectedW = 0;
    let detectedH = 0;
    let brightRetryStep = 0;

    let vid: HTMLVideoElement | null = null;

    const safeResolve = (val: ProbedBrowserVideoMeta) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      if (vid) {
        vid.onloadedmetadata = null;
        vid.onloadeddata = null;
        vid.onseeked = null;
        vid.onerror = null;
        try {
          vid.pause();
          vid.removeAttribute('src');
          vid.load();
        } catch {
          // Ignore cleanup error
        }
        vid = null;
      }
      resolve(val);
    };

    const timeoutId = setTimeout(() => {
      const decodeFailed = detectedW <= 0 || detectedH <= 0;
      safeResolve({
        duration: detectedDuration,
        width: detectedW > 0 ? detectedW : 1920,
        height: detectedH > 0 ? detectedH : 1080,
        needsCompatTranscode: decodeFailed,
        decodeFailed,
      });
    }, timeoutMs);

    const safeVideoSrc = toSafePlaybackUrl(objectUrl);
    if (!safeVideoSrc) {
      safeResolve({
        duration: detectedDuration,
        width: 0,
        height: 0,
        needsCompatTranscode: true,
        decodeFailed: true,
      });
      return;
    }

    vid = document.createElement('video');
    const activeVid = vid;
    activeVid.preload = 'auto';
    activeVid.muted = true;
    activeVid.playsInline = true;
    activeVid.src = safeVideoSrc;

    activeVid.onloadedmetadata = () => {
      if (settled) return;
      if (Number.isFinite(activeVid.duration) && activeVid.duration > 0) {
        detectedDuration = activeVid.duration;
      }
      if (activeVid.videoWidth > 0 && activeVid.videoHeight > 0) {
        detectedW = activeVid.videoWidth;
        detectedH = activeVid.videoHeight;
      } else {
        // Audio stream loaded but video track could not decode (e.g. HEVC hvc1/hev1 in WebView2)
        safeResolve({
          duration: detectedDuration,
          width: 0,
          height: 0,
          needsCompatTranscode: true,
          decodeFailed: true,
        });
        return;
      }
      const safeSeek = Math.min(
        Math.max(0.1, detectedDuration * 0.18),
        Math.max(0.05, detectedDuration - 0.1)
      );
      try {
        activeVid.currentTime = safeSeek;
      } catch {
        // Ignore seek error
      }
    };

    activeVid.onloadeddata = () => {
      if (settled) return;
      if (Number.isFinite(activeVid.duration) && activeVid.duration > 0) {
        detectedDuration = activeVid.duration;
      }
      if (activeVid.videoWidth > 0 && activeVid.videoHeight > 0) {
        detectedW = activeVid.videoWidth;
        detectedH = activeVid.videoHeight;
        if (brightRetryStep === 0 && !activeVid.seeking) {
          const safeMax = Math.max(0.05, detectedDuration - 0.1);
          try {
            activeVid.currentTime = Math.min(Math.max(0.1, detectedDuration * 0.18), safeMax);
          } catch {
            // Ignore seek error
          }
        }
      }
    };

    activeVid.onseeked = () => {
      if (settled) return;
      try {
        const dur =
          Number.isFinite(activeVid.duration) && activeVid.duration > 0
            ? activeVid.duration
            : detectedDuration;
        const vw = activeVid.videoWidth || detectedW;
        const vh = activeVid.videoHeight || detectedH;
        if (vw <= 0 || vh <= 0) {
          safeResolve({
            duration: dur,
            width: 0,
            height: 0,
            needsCompatTranscode: true,
            decodeFailed: true,
          });
          return;
        }
        const c = document.createElement('canvas');
        c.width = vw >= vh ? 320 : 180;
        c.height = vw >= vh ? 180 : 320;
        const ctx = c.getContext('2d');
        let pitchBlack = false;
        if (ctx) {
          ctx.drawImage(activeVid, 0, 0, c.width, c.height);
          const sample = ctx.getImageData(0, 0, c.width, c.height).data;
          let lumaSum = 0;
          let count = 0;
          for (let p = 0; p < sample.length; p += 64) {
            lumaSum += (sample[p] + sample[p + 1] + sample[p + 2]) / 3;
            count++;
          }
          const avgLuma = count > 0 ? lumaSum / count : 100;
          if (brightRetryStep < 2 && Number.isFinite(activeVid.duration) && activeVid.duration > 1.5 && avgLuma < 18) {
            brightRetryStep += 1;
            const targetRatio = brightRetryStep === 1 ? 0.45 : 0.72;
            activeVid.currentTime = Math.min(activeVid.duration * targetRatio, Math.max(0.5, activeVid.duration - 0.25));
            return;
          }
          pitchBlack = isSampledCanvasFrameEmptyOrPitchBlack(sample);
        }
        safeResolve({
          duration: dur,
          thumb: c.toDataURL('image/jpeg', 0.85),
          width: vw,
          height: vh,
          needsCompatTranscode: pitchBlack,
          decodeFailed: false,
        });
      } catch {
        const decodeFailed = detectedW <= 0 || detectedH <= 0;
        safeResolve({
          duration: detectedDuration,
          width: detectedW,
          height: detectedH,
          needsCompatTranscode: decodeFailed,
          decodeFailed,
        });
      }
    };

    vid.onerror = () => {
      safeResolve({
        duration: detectedDuration,
        width: 0,
        height: 0,
        needsCompatTranscode: true,
        decodeFailed: true,
      });
    };

    try {
      vid.load();
    } catch {
      // Ignore load errors
    }
  });
}

export async function transcodeVideoCompatOnLocalEngine(
  file: File,
  force = true
): Promise<File | null> {
  if (!isDesktopAppShell() && !isLocalDesktopServerOrigin()) return null;
  if (!file || file.size < 32) return null;

  const extMatch = file.name.match(/\.([a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 180_000);
  try {
    const res = await fetch(
      `/api/local/transcode-compat?ext=${encodeURIComponent(ext)}&force=${force ? '1' : '0'}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
        signal: ctrl.signal,
      }
    );
    if (res.status === 204 || !res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size < 256) return null;
    const compatName = file.name.replace(/\.[^.]+$/, '') + '.mp4';
    return new File([blob], compatName, { type: 'video/mp4', lastModified: Date.now() });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolvePlayableVideoImport(params: {
  file: File;
  objectUrl: string;
  registerObjectUrl: (url: string) => string | undefined | void;
  onTranscodeStart?: () => void;
}): Promise<{
  file: File;
  objectUrl: string;
  meta: ProbedBrowserVideoMeta;
  transcoded: boolean;
  codecWarning: boolean;
}> {
  const { file, objectUrl, registerObjectUrl, onTranscodeStart } = params;
  const meta = await probeBrowserVideoFile(objectUrl);
  if (!meta.needsCompatTranscode) {
    return { file, objectUrl, meta, transcoded: false, codecWarning: false };
  }

  if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
    const strictForce = Boolean(meta.decodeFailed);
    if (strictForce) {
      onTranscodeStart?.();
    }
    const compatFile = await transcodeVideoCompatOnLocalEngine(file, strictForce);
    if (compatFile) {
      const compatUrl = URL.createObjectURL(compatFile);
      registerObjectUrl(compatUrl);
      const compatMeta = await probeBrowserVideoFile(compatUrl, 6000);
      return {
        file: compatFile,
        objectUrl: compatUrl,
        meta: {
          ...compatMeta,
          duration: compatMeta.duration > 0 ? compatMeta.duration : meta.duration,
          width: compatMeta.width && compatMeta.width > 0 ? compatMeta.width : 1920,
          height: compatMeta.height && compatMeta.height > 0 ? compatMeta.height : 1080,
          needsCompatTranscode: false,
          decodeFailed: false,
        },
        transcoded: true,
        codecWarning: false,
      };
    }
    // HTTP 204 means ffprobe verified the file is already browser-safe (e.g. a legitimately dark H.264 clip)
    if (!strictForce) {
      return {
        file,
        objectUrl,
        meta: {
          ...meta,
          needsCompatTranscode: false,
          decodeFailed: false,
        },
        transcoded: false,
        codecWarning: false,
      };
    }
  }

  return {
    file,
    objectUrl,
    meta: {
      ...meta,
      width: meta.width && meta.width > 0 ? meta.width : 1920,
      height: meta.height && meta.height > 0 ? meta.height : 1080,
    },
    transcoded: false,
    codecWarning: true,
  };
}

export interface GeneratedProxyResult {
  proxyBlob: Blob;
  proxyWidth: number;
  proxyHeight: number;
  method: 'local_ffmpeg' | 'browser_recorder';
}

/**
 * Generates a scrub-optimized 540p or 720p proxy video from a source media URL.
 * Prefers local/desktop FFmpeg (`/api/local/transcode-compat?...&proxyTier=...`) and falls back
 * to an offscreen `<canvas>` + `MediaRecorder` downscaler for short browser clips.
 */
export async function generateProxyVideoForSourceUrl(params: {
  sourceUrl: string;
  fileName: string;
  tier: ProxyTargetTier;
  targetWidth: number;
  targetHeight: number;
  durationSec?: number;
}): Promise<GeneratedProxyResult | null> {
  const safeUrl = toSafePlaybackUrl(params.sourceUrl);
  if (!safeUrl) return null;

  const targetW = Math.max(2, Math.round(params.targetWidth / 2) * 2);
  const targetH = Math.max(2, Math.round(params.targetHeight / 2) * 2);
  const extMatch = params.fileName.match(/\.([a-zA-Z0-9]{2,5})$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';

  // 1. Fast FFmpeg hardware/CPU proxy transcode ONLY when local/desktop backend is active
  if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
    let srcBlob: Blob | null = null;
    try {
      const srcResp = await fetch(safeUrl);
      if (srcResp.ok) {
        srcBlob = await srcResp.blob();
      }
    } catch {
      srcBlob = null;
    }

    if (srcBlob && srcBlob.size > 256) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 240_000);
      try {
        const res = await fetch(
          `/api/local/transcode-compat?ext=${encodeURIComponent(ext)}&force=1&proxyTier=${encodeURIComponent(params.tier)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: srcBlob,
            signal: ctrl.signal,
          }
        );
        if (res.ok && res.status === 200) {
          const proxyBlob = await res.blob();
          if (proxyBlob && proxyBlob.size > 256) {
            const hdrW = Number(res.headers.get('X-Video-Width') || 0);
            const hdrH = Number(res.headers.get('X-Video-Height') || 0);
            return {
              proxyBlob,
              proxyWidth: hdrW > 0 ? hdrW : targetW,
              proxyHeight: hdrH > 0 ? hdrH : targetH,
              method: 'local_ffmpeg',
            };
          }
        }
      } catch {
        // Fall through to browser MediaRecorder downscaler if local server is unreachable
      } finally {
        clearTimeout(timer);
      }
    }
  }

  // 2. Pure-browser downscaled canvas + MediaRecorder fallback (capped to clips <= 90s)
  if (
    typeof document === 'undefined' ||
    typeof MediaRecorder === 'undefined' ||
    (params.durationSec ?? 0) > 90
  ) {
    return null;
  }

  const mimeCandidates = [
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
  if (!chosenMime) return null;

  return new Promise<GeneratedProxyResult | null>((resolve) => {
    const vid = document.createElement('video');
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.src = safeUrl;

    let settled = false;
    let rafId = 0;
    let activeStream: MediaStream | null = null;
    let activeRecorder: MediaRecorder | null = null;
    const finish = (val: GeneratedProxyResult | null) => {
      if (settled) return;
      settled = true;
      if (rafId) cancelAnimationFrame(rafId);
      clearTimeout(guardTimer);
      vid.onerror = null;
      vid.onloadedmetadata = null;
      vid.onended = null;
      if (activeRecorder && activeRecorder.state !== 'inactive') {
        try {
          activeRecorder.ondataavailable = null;
          activeRecorder.onstop = null;
          activeRecorder.onerror = null;
          activeRecorder.stop();
        } catch {
          // ignore recorder stop error
        }
      }
      if (activeStream) {
        for (const track of activeStream.getTracks()) {
          try {
            track.stop();
          } catch {
            // ignore track stop error
          }
        }
        activeStream = null;
      }
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // ignore cleanup error
      }
      resolve(val);
    };

    const guardTimer = setTimeout(() => finish(null), 95_000);

    vid.onerror = () => finish(null);
    vid.onloadedmetadata = () => {
      if (Number.isFinite(vid.duration) && vid.duration > 90) {
        finish(null);
        return;
      }
      const cvs = document.createElement('canvas');
      cvs.width = targetW;
      cvs.height = targetH;
      const ctx = cvs.getContext('2d');
      if (!ctx || typeof cvs.captureStream !== 'function') {
        finish(null);
        return;
      }

      const stream = cvs.captureStream(30);
      activeStream = stream;
      const chunks: BlobPart[] = [];
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          mimeType: chosenMime,
          videoBitsPerSecond: params.tier === '540p' ? 2_200_000 : 3_800_000,
        });
        activeRecorder = recorder;
      } catch {
        finish(null);
        return;
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => finish(null);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: chosenMime });
        finish(
          blob.size > 256
            ? {
                proxyBlob: blob,
                proxyWidth: targetW,
                proxyHeight: targetH,
                method: 'browser_recorder',
              }
            : null
        );
      };

      const pumpFrame = () => {
        if (settled) return;
        if (vid.readyState >= 2) {
          ctx.drawImage(vid, 0, 0, targetW, targetH);
        }
        if (!vid.ended) {
          rafId = requestAnimationFrame(pumpFrame);
        }
      };

      vid.onended = () => {
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            finish(null);
          }
        }
      };

      try {
        recorder.start(250);
        rafId = requestAnimationFrame(pumpFrame);
        void vid.play().catch(() => finish(null));
      } catch {
        finish(null);
      }
    };
  });
}
