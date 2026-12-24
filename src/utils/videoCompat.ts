import { isDesktopAppShell, isLocalDesktopServerOrigin } from '../lib/apiBase';

const SAFE_MEDIA_URL_SCHEME_RE = /^(?:blob:|data:(?:image|video|audio)\/|https?:\/\/|\/(?!\/))/i;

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
 * Validates that a media or download URL uses a safe media/navigation scheme
 * (`blob:`, `data:image|video|audio`, `http(s):`, or local `/path`), blocking
 * `javascript:`, `vbscript:`, `data:text/html`, or protocol-relative strings.
 */
export function toSafeMediaUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !SAFE_MEDIA_URL_SCHEME_RE.test(trimmed)) return '';
  return trimmed;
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

    const safeResolve = (val: ProbedBrowserVideoMeta) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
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

    if (!isSafeMediaUrl(objectUrl)) {
      safeResolve({
        duration: detectedDuration,
        width: 0,
        height: 0,
        needsCompatTranscode: true,
        decodeFailed: true,
      });
      return;
    }

    const vid = document.createElement('video');
    vid.preload = 'auto';
    vid.muted = true;
    vid.playsInline = true;
    vid.src = objectUrl;

    vid.onloadedmetadata = () => {
      if (Number.isFinite(vid.duration) && vid.duration > 0) {
        detectedDuration = vid.duration;
      }
      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
        detectedW = vid.videoWidth;
        detectedH = vid.videoHeight;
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
        vid.currentTime = safeSeek;
      } catch {
        // Ignore seek error
      }
    };

    vid.onloadeddata = () => {
      if (Number.isFinite(vid.duration) && vid.duration > 0) {
        detectedDuration = vid.duration;
      }
      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
        detectedW = vid.videoWidth;
        detectedH = vid.videoHeight;
        const safeMax = Math.max(0.05, detectedDuration - 0.1);
        try {
          vid.currentTime = Math.min(Math.max(0.1, detectedDuration * 0.18), safeMax);
        } catch {
          // Ignore seek error
        }
      }
    };

    vid.onseeked = () => {
      try {
        const dur =
          Number.isFinite(vid.duration) && vid.duration > 0
            ? vid.duration
            : detectedDuration;
        const vw = vid.videoWidth || detectedW;
        const vh = vid.videoHeight || detectedH;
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
          ctx.drawImage(vid, 0, 0, c.width, c.height);
          const sample = ctx.getImageData(0, 0, c.width, c.height).data;
          let lumaSum = 0;
          let count = 0;
          for (let p = 0; p < sample.length; p += 64) {
            lumaSum += (sample[p] + sample[p + 1] + sample[p + 2]) / 3;
            count++;
          }
          const avgLuma = count > 0 ? lumaSum / count : 100;
          if (brightRetryStep < 2 && Number.isFinite(vid.duration) && vid.duration > 1.5 && avgLuma < 18) {
            brightRetryStep += 1;
            const targetRatio = brightRetryStep === 1 ? 0.45 : 0.72;
            vid.currentTime = Math.min(vid.duration * targetRatio, Math.max(0.5, vid.duration - 0.25));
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
