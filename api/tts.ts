import type { IncomingMessage, ServerResponse } from 'http';
import { applyApiCors } from './_lib/http.js';

const EDGE_NEURAL_VOICES: Record<string, { female: string; male: string }> = {
  vi: { female: 'vi-VN-HoaiMyNeural', male: 'vi-VN-NamMinhNeural' },
  en: { female: 'en-US-AriaNeural', male: 'en-US-GuyNeural' },
  'en-gb': { female: 'en-GB-SoniaNeural', male: 'en-GB-RyanNeural' },
  zh: { female: 'zh-CN-XiaoxiaoNeural', male: 'zh-CN-YunxiNeural' },
  'zh-tw': { female: 'zh-TW-HsiaoChenNeural', male: 'zh-TW-YunJheNeural' },
  ja: { female: 'ja-JP-NanamiNeural', male: 'ja-JP-KeitaNeural' },
  ko: { female: 'ko-KR-SunHiNeural', male: 'ko-KR-InJoonNeural' },
  th: { female: 'th-TH-PremwadeeNeural', male: 'th-TH-NiwatNeural' },
  id: { female: 'id-ID-GadisNeural', male: 'id-ID-ArdiNeural' },
  ms: { female: 'ms-MY-YasminNeural', male: 'ms-MY-OsmanNeural' },
  fr: { female: 'fr-FR-DeniseNeural', male: 'fr-FR-HenriNeural' },
  de: { female: 'de-DE-KatjaNeural', male: 'de-DE-ConradNeural' },
  es: { female: 'es-ES-ElviraNeural', male: 'es-ES-AlvaroNeural' },
  pt: { female: 'pt-BR-FranciscaNeural', male: 'pt-BR-AntonioNeural' },
  ru: { female: 'ru-RU-SvetlanaNeural', male: 'ru-RU-DmitryNeural' },
  hi: { female: 'hi-IN-SwaraNeural', male: 'hi-IN-MadhurNeural' },
  ar: { female: 'ar-SA-ZariyahNeural', male: 'ar-SA-HamedNeural' },
  it: { female: 'it-IT-ElsaNeural', male: 'it-IT-DiegoNeural' },
  tr: { female: 'tr-TR-EmelNeural', male: 'tr-TR-AhmetNeural' },
  nl: { female: 'nl-NL-ColetteNeural', male: 'nl-NL-MaartenNeural' },
  pl: { female: 'pl-PL-ZofiaNeural', male: 'pl-PL-MarekNeural' },
  uk: { female: 'uk-UA-PolinaNeural', male: 'uk-UA-OstapNeural' },
  tl: { female: 'fil-PH-BlessicaNeural', male: 'fil-PH-AngeloNeural' },
  km: { female: 'km-KH-SreymomNeural', male: 'km-KH-PisethNeural' },
  lo: { female: 'lo-LA-KeomanyNeural', male: 'lo-LA-ChanthavongNeural' },
  my: { female: 'my-MM-NilarNeural', male: 'my-MM-ThihaNeural' },
};

function sanitizeTtsText(raw: string): string {
  // Remove ASCII control characters while preserving printable Unicode text
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeXmlForSsml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function splitTextIntoChunks(text: string, maxLen = 180): string[] {
  const clean = sanitizeTtsText(text);
  if (clean.length <= maxLen) return clean ? [clean] : [];
  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitIdx = -1;
    for (const sep of ['. ', '! ', '? ', '。', '！', '？', '; ', ', ', '，', '、', ' ']) {
      const idx = remaining.lastIndexOf(sep, maxLen);
      if (idx > 20) {
        splitIdx = idx + sep.length;
        break;
      }
    }
    if (splitIdx <= 0) splitIdx = maxLen;
    const part = remaining.slice(0, splitIdx).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export const config = {
  maxDuration: 25,
};

const MAX_TTS_TEXT_LENGTH = 1000;
const MAX_POST_BODY_BYTES = 16 * 1024;
const EDGE_TTS_TIMEOUT_MS = 5000;
const UPSTREAM_FETCH_TIMEOUT_MS = 4500;
const EDGE_TTS_COOLDOWN_MS = 60_000;
let edgeTtsCooldownUntilMs = 0;

function resolveProsodyForStyle(
  style: string,
  explicitRate?: string,
  explicitPitch?: string
): { rate: string; pitch: string } {
  const presets: Record<string, { rate: string; pitch: string }> = {
    energetic: { rate: '+9%', pitch: '+5Hz' },
    dramatic: { rate: '-6%', pitch: '-7Hz' },
    story: { rate: '-4%', pitch: '-3Hz' },
    calm: { rate: '-5%', pitch: '+1Hz' },
    news: { rate: '+2%', pitch: '+1Hz' },
    warm: { rate: '+0%', pitch: '+0Hz' },
  };
  const base = presets[style] || presets.warm;
  return {
    rate: explicitRate && /^[+-]?\d{1,3}%$/.test(explicitRate) ? explicitRate : base.rate,
    pitch: explicitPitch && /^[+-]?\d{1,3}Hz$/i.test(explicitPitch) ? explicitPitch : base.pitch,
  };
}

async function synthesizeWithEdgeTts(
  text: string,
  voiceName: string,
  prosody?: { rate?: string; pitch?: string }
): Promise<Buffer | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ttsInstance: { close?: () => void } | null = null;
  let detachActiveStream: (() => void) | null = null;
  try {
    const mod: any = await import('msedge-tts');
    const { MsEdgeTTS, OUTPUT_FORMAT, ProsodyOptions } = mod;
    const tts = new MsEdgeTTS();
    ttsInstance = tts;
    let activeAudioStream: any = null;
    let timedOut = false;
    let settleInnerStream: (() => void) | null = null;
    const detachStream = () => {
      try {
        if (settleInnerStream) {
          const fn = settleInnerStream;
          settleInnerStream = null;
          fn();
        }
        if (activeAudioStream) {
          activeAudioStream.removeAllListeners?.('data');
          activeAudioStream.removeAllListeners?.('end');
          activeAudioStream.removeAllListeners?.('error');
          activeAudioStream.on?.('error', () => {});
          activeAudioStream.destroy?.();
          activeAudioStream = null;
        }
      } catch {
        // Ignore cleanup errors
      }
    };
    detachActiveStream = detachStream;

    const synthesisPromise = (async (): Promise<Buffer | null> => {
      await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      if (timedOut) return null;
      let streamOpts: any = undefined;
      if (ProsodyOptions && (prosody?.rate || prosody?.pitch)) {
        const po = new ProsodyOptions();
        if (prosody.rate) po.rate = prosody.rate;
        if (prosody.pitch) po.pitch = prosody.pitch;
        streamOpts = po;
      } else if (prosody?.rate || prosody?.pitch) {
        streamOpts = { rate: prosody.rate || '+0%', pitch: prosody.pitch || '+0Hz' };
      }
      const { audioStream } = tts.toStream(escapeXmlForSsml(text), streamOpts);
      if (timedOut) {
        try { audioStream?.destroy?.(); } catch { /* ignore */ }
        return null;
      }
      activeAudioStream = audioStream;
      const bufs: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        settleInnerStream = resolve;
        audioStream.on('data', (chunk: Buffer) => bufs.push(Buffer.from(chunk)));
        audioStream.on('end', () => resolve());
        audioStream.on('error', (e: Error) => reject(e));
      });
      if (timedOut) return null;
      const out = Buffer.concat(bufs);
      return out.length > 200 ? out : null;
    })().catch(() => null);

    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        detachStream();
        try {
          ttsInstance?.close?.();
        } catch {
          // Ignore close errors
        }
        resolve(null);
      }, EDGE_TTS_TIMEOUT_MS);
    });

    const result = await Promise.race([synthesisPromise, timeoutPromise]);
    return result;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    detachActiveStream?.();
    try {
      ttsInstance?.close?.();
    } catch {
      // Ignore close errors
    }
  }
}

function sendJsonError(res: ServerResponse, statusCode: number, error: string): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = statusCode;
  res.end(JSON.stringify({ ok: false, error }));
}

type TtsRequest = IncomingMessage & {
  body?: unknown;
  query?: Record<string, unknown>;
};

async function readTtsPostPayload(req: TtsRequest): Promise<Record<string, unknown> | null> {
  const preParsed = req.body;
  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === 'string') {
      if (Buffer.byteLength(preParsed, 'utf8') > MAX_POST_BODY_BYTES) {
        throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
      }
      const trimmed = preParsed.trim();
      if (!trimmed) return null;
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    if (Buffer.isBuffer(preParsed)) {
      if (preParsed.length > MAX_POST_BODY_BYTES) {
        throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
      }
      const trimmed = preParsed.toString('utf8').trim();
      if (!trimmed) return null;
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    if (typeof preParsed === 'object') {
      const serialized = JSON.stringify(preParsed);
      if (serialized && Buffer.byteLength(serialized, 'utf8') > MAX_POST_BODY_BYTES) {
        throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
      }
      return preParsed as Record<string, unknown>;
    }
    return null;
  }

  const contentLength = Number(req.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_POST_BODY_BYTES) {
    throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
  }

  const bodyChunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_POST_BODY_BYTES) {
      throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
    }
    bodyChunks.push(buf);
  }
  const rawStr = Buffer.concat(bodyChunks).toString('utf8').trim();
  if (!rawStr) return null;
  try {
    const parsed = JSON.parse(rawStr);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export default async function handler(req: TtsRequest, res: ServerResponse) {
  if (applyApiCors(req, res, 'GET, POST, OPTIONS')) return;
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    sendJsonError(res, 405, 'Method Not Allowed');
    return;
  }

  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    let text = (urlObj.searchParams.get('text') || '').trim();
    let langRaw = (urlObj.searchParams.get('lang') || 'vi').trim();
    let gender = (urlObj.searchParams.get('gender') || 'female').trim().toLowerCase();
    let rateParam = (urlObj.searchParams.get('rate') || '').trim();
    let pitchParam = (urlObj.searchParams.get('pitch') || '').trim();
    let styleParam = (urlObj.searchParams.get('style') || 'warm').trim().toLowerCase();

    if (req.method === 'POST' && !text) {
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = await readTtsPostPayload(req);
      } catch (bodyErr: any) {
        if (bodyErr?.statusCode === 413) {
          sendJsonError(res, 413, 'Request body too large');
          return;
        }
        throw bodyErr;
      }
      if (parsed) {
        if (typeof parsed.text === 'string') text = parsed.text.trim();
        if (typeof parsed.lang === 'string') langRaw = parsed.lang.trim();
        if (typeof parsed.gender === 'string') gender = parsed.gender.trim().toLowerCase();
        if (typeof parsed.rate === 'string') rateParam = parsed.rate.trim();
        if (typeof parsed.pitch === 'string') pitchParam = parsed.pitch.trim();
        if (typeof parsed.style === 'string') styleParam = parsed.style.trim().toLowerCase();
      }
    }

    text = sanitizeTtsText(text);
    if (!text) {
      sendJsonError(res, 400, 'Missing text');
      return;
    }

    if (text.length > MAX_TTS_TEXT_LENGTH) {
      text = text.slice(0, MAX_TTS_TEXT_LENGTH).trim();
    }

    const rawLower = langRaw === 'auto' ? 'vi' : langRaw.toLowerCase();
    const baseLang = rawLower.split('-')[0];
    const voicePair = EDGE_NEURAL_VOICES[rawLower] || EDGE_NEURAL_VOICES[baseLang];

    // 1. Try Microsoft Edge Neural TTS first (expressive Male/Female AI voices with prosody contours)
    // Skip Edge TTS briefly after a timeout/failure so batch caption synthesis falls back immediately.
    if (voicePair && Date.now() >= edgeTtsCooldownUntilMs) {
      const voiceName = gender === 'male' ? voicePair.male : voicePair.female;
      const prosody = resolveProsodyForStyle(styleParam, rateParam, pitchParam);
      const edgeBuf = await synthesizeWithEdgeTts(text, voiceName, prosody);
      if (edgeBuf) {
        edgeTtsCooldownUntilMs = 0;
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.statusCode = 200;
        res.end(edgeBuf);
        return;
      }
      edgeTtsCooldownUntilMs = Date.now() + EDGE_TTS_COOLDOWN_MS;
    }

    // 2. Fallback to bounded-parallel Google Translate TTS across remaining 243 languages
    const LANG_MAP: Record<string, string> = {
      zh: 'zh-CN',
      'zh-tw': 'zh-TW',
      he: 'iw',
      jw: 'jv',
      fil: 'tl',
    };
    const tl = LANG_MAP[rawLower] || LANG_MAP[baseLang] || baseLang;
    const textChunks = splitTextIntoChunks(text, 180);
    if (textChunks.length === 0) {
      sendJsonError(res, 400, 'Missing speakable text');
      return;
    }
    const audioBuffers: Buffer[] = new Array(textChunks.length);

    const fetchChunk = async (part: string, idx: number): Promise<void> => {
      const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
        tl
      )}&q=${encodeURIComponent(part)}`;

      const upstream = await fetch(ttsUrl, {
        signal: AbortSignal.timeout(UPSTREAM_FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Referer: 'https://translate.google.com/',
        },
      });

      if (!upstream.ok) {
        throw new Error(`Upstream TTS error ${upstream.status}`);
      }

      const arrayBuf = await upstream.arrayBuffer();
      audioBuffers[idx] = Buffer.from(arrayBuf);
    };

    for (let i = 0; i < textChunks.length; i += 2) {
      const batch = textChunks.slice(i, i + 2).map((part, offset) => fetchChunk(part, i + offset));
      await Promise.all(batch);
    }

    const validBuffers = audioBuffers.filter((b): b is Buffer => Buffer.isBuffer(b) && b.length > 0);
    if (validBuffers.length === 0) {
      sendJsonError(res, 502, 'Upstream TTS returned empty audio');
      return;
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.statusCode = 200;
    res.end(Buffer.concat(validBuffers));
  } catch (err) {
    console.error('[TDOCUT TTS Error]', err);
    sendJsonError(res, 500, 'TTS server error');
  }
}
