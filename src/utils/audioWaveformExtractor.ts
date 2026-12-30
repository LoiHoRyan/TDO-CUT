/**
 * Shared non-blocking audio waveform extractor for Video and Audio clips.
 * Mixes all channels with hybrid Peak+RMS sampling (~30 bars/sec) and falls back
 * cleanly to local Desktop FFmpeg (`/api/local/waveform-peaks`) for large/HEVC containers.
 */

import { generateWaveformPeaksFromChannelData } from './canvasEffects';
import { probeLocalDesktopCapabilities } from './localDesktopEngine';

const BROWSER_DECODE_MAX_BYTES = 180 * 1024 * 1024;
const FFMPEG_DECODE_MAX_BYTES = 480 * 1024 * 1024;

const resolvedPeaksCache = new Map<string, number[] | null>();
const inFlightExtractions = new Map<string, Promise<number[] | null>>();
let sharedDecodeCtx: AudioContext | null = null;

function getDecodeContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedDecodeCtx || sharedDecodeCtx.state === 'closed') {
    sharedDecodeCtx = new AudioCtx();
  }
  return sharedDecodeCtx;
}

export function computeTargetWaveformBarCount(durationSec: number): number {
  const safeDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 10;
  return Math.min(2400, Math.max(240, Math.round(safeDur * 30)));
}

export function extractWaveformPeaksFromAudioBuffer(
  audioBuf: AudioBuffer,
  durationHintSec?: number
): number[] {
  const chCount = Math.max(0, audioBuf.numberOfChannels || 0);
  if (chCount === 0 || audioBuf.length === 0) {
    return [0.03, 0.03, 0.03, 0.03];
  }
  const primary = audioBuf.getChannelData(0);
  const extras: Float32Array[] = [];
  for (let c = 1; c < Math.min(6, chCount); c++) {
    extras.push(audioBuf.getChannelData(c));
  }
  const targetBars = computeTargetWaveformBarCount(audioBuf.duration || durationHintSec || 10);
  return generateWaveformPeaksFromChannelData(primary, targetBars, extras);
}

export async function extractWaveformPeaksFromMediaUrl(
  mediaUrl: string,
  durationHintSec?: number
): Promise<number[] | null> {
  if (typeof window === 'undefined' || !mediaUrl) return null;
  if (resolvedPeaksCache.has(mediaUrl)) {
    return resolvedPeaksCache.get(mediaUrl) ?? null;
  }
  const existingPromise = inFlightExtractions.get(mediaUrl);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<number[] | null> => {
    try {
      const resp = await fetch(mediaUrl);
      if (!resp.ok) {
        resolvedPeaksCache.set(mediaUrl, null);
        return null;
      }
      const arrBuf = await resp.arrayBuffer();
      if (arrBuf.byteLength < 64) {
        resolvedPeaksCache.set(mediaUrl, null);
        return null;
      }

      const targetBars = computeTargetWaveformBarCount(durationHintSec || 10);
      const ctx = getDecodeContext();
      if (ctx && arrBuf.byteLength <= BROWSER_DECODE_MAX_BYTES) {
        try {
          const audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
          const peaks = extractWaveformPeaksFromAudioBuffer(audioBuf, durationHintSec);
          resolvedPeaksCache.set(mediaUrl, peaks);
          return peaks;
        } catch {
          // Container or audio codec unsupported by WebAudio — fall through to local FFmpeg
        }
      }

      if (arrBuf.byteLength <= FFMPEG_DECODE_MAX_BYTES) {
        const caps = await probeLocalDesktopCapabilities();
        if (caps?.selfHosted && caps?.ffmpegAvailable) {
          try {
            const ct = (resp.headers.get('content-type') || '').toLowerCase();
            const extMatch = mediaUrl.split('?')[0].split('#')[0].match(/\.([a-z0-9]{2,5})$/i);
            const ext = extMatch?.[1]?.toLowerCase()
              || (ct.includes('wav') ? 'wav' : ct.includes('mpeg') || ct.includes('mp3') ? 'mp3' : ct.includes('webm') ? 'webm' : ct.includes('ogg') ? 'ogg' : 'mp4');
            const ffResp = await fetch(
              `/api/local/waveform-peaks?bars=${targetBars}&ext=${encodeURIComponent(ext)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: arrBuf,
              }
            );
            if (ffResp.ok) {
              const json = (await ffResp.json()) as { ok?: boolean; peaks?: number[] };
              if (json?.ok && Array.isArray(json.peaks) && json.peaks.length >= 4) {
                resolvedPeaksCache.set(mediaUrl, json.peaks);
                return json.peaks;
              }
            }
          } catch {
            // Ignore local bridge failures
          }
        }
      }

      resolvedPeaksCache.set(mediaUrl, null);
      return null;
    } catch {
      resolvedPeaksCache.set(mediaUrl, null);
      return null;
    } finally {
      inFlightExtractions.delete(mediaUrl);
    }
  })();

  inFlightExtractions.set(mediaUrl, task);
  return task;
}

export function getCachedWaveformPeaks(mediaUrl: string): number[] | undefined {
  const cached = resolvedPeaksCache.get(mediaUrl);
  return cached && cached.length >= 4 ? cached : undefined;
}
