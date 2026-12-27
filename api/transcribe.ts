import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import { resolveAuthSessionFromRequest } from '../src/server/auth.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 30,
};

interface TranscribeRequestBody {
  provider?: string;
  apiKey?: string;
  model?: string;
  audioBase64?: string;
  mimeType?: string;
  language?: string;
  translateToLang?: string;
}

function normalizeIso6391(code?: string): string | undefined {
  if (!code || code === 'auto') return undefined;
  const primary = code.toLowerCase().split('-')[0].trim();
  return primary && primary.length === 2 ? primary : undefined;
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, OPTIONS')) return;
  const envGroq = (process.env.GROQ_API_KEY || '').trim();
  const envGemini = (process.env.GEMINI_API_KEY || '').trim();
  const envOpenai = (process.env.OPENAI_API_KEY || '').trim();

  if (req.method === 'GET') {
    const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
    if (!authSession?.user?.id) {
      sendJson(res, 200, { ok: true, hasServerKey: false, providers: [] });
      return;
    }
    const providers = [
      ...(envGroq ? ['groq'] : []),
      ...(envGemini ? ['gemini'] : []),
      ...(envOpenai ? ['openai'] : []),
    ];
    sendJson(res, 200, { ok: true, hasServerKey: providers.length > 0, providers });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody<TranscribeRequestBody>(req, 8 * 1024 * 1024, res);
    if (res.writableEnded) return;
    const requestedProvider = body?.provider ? String(body.provider).toLowerCase() : '';

    let provider = requestedProvider || (envGroq ? 'groq' : envGemini ? 'gemini' : envOpenai ? 'openai' : 'groq');
    let apiKey = String(body?.apiKey || '').trim();
    if (!apiKey) {
      const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
      if (!authSession?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required to use server transcription quota' });
        return;
      }
      if (provider === 'groq' && envGroq) apiKey = envGroq;
      else if (provider === 'gemini' && envGemini) apiKey = envGemini;
      else if (provider === 'openai' && envOpenai) apiKey = envOpenai;
      else if (envGroq) { provider = 'groq'; apiKey = envGroq; }
      else if (envGemini) { provider = 'gemini'; apiKey = envGemini; }
      else if (envOpenai) { provider = 'openai'; apiKey = envOpenai; }
    }
    const audioBase64 = String(body?.audioBase64 || '').trim();
    const mimeType = String(body?.mimeType || 'audio/wav');
    const langIso = normalizeIso6391(body?.language);
    const translateToLang = body?.translateToLang ? String(body.translateToLang).trim() : '';

    if (!apiKey || !audioBase64) {
      sendJson(res, 400, { ok: false, error: 'Missing apiKey or audioBase64' });
      return;
    }

    const audioBytes = Buffer.from(audioBase64, 'base64');
    if (audioBytes.length < 44) {
      sendJson(res, 400, { ok: false, error: 'Empty or invalid audio buffer' });
      return;
    }

    if (provider === 'gemini') {
      const GEMINI_TRANSCRIBE_CASCADE = [
        'gemini-3.1-flash-lite',
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
      ];
      const requestedModel = String(body?.model || '')
        .trim()
        .replace(/^models\//i, '');
      const remappedModel = /^gemini-4-argon(?:$|[-_])/i.test(requestedModel)
        ? 'gemini-4-carbon'
        : /-live|native-audio|^gemini-(?:2\.0|1\.5|1\.0)-|^gemini-pro$/i.test(requestedModel)
        ? 'gemini-3.1-flash-lite'
        : requestedModel;
      const initialModel = remappedModel || 'gemini-3.1-flash-lite';
      const candidates = Array.from(new Set([initialModel, ...GEMINI_TRANSCRIBE_CASCADE]));
      const cascadeDeadline = Date.now() + 25_000;
      let primaryStatus = 0;
      let primaryError = '';

      const targetLangHint = translateToLang
        ? `Also include "translatedText" translated into natural colloquial spoken ${translateToLang} matching exact speaker roles and keeping family/social pronouns 100% consistent across every cue (e.g. con/bố/mẹ, anh/em, cháu/chú — never literal word-by-word translation or abrupt switch to tôi/bạn).`
        : '';
      const promptText = [
        'Transcribe EVERY spoken word verbatim strictly as actually pronounced in the attached audio clip with accurate timestamps.',
        'Do NOT invent, paraphrase, or skip quiet/fast remarks or short phrases. Align "startTime" cleanly to vocal onset and split at natural pauses (>= 0.25s).',
        langIso ? `The primary spoken language ISO code is "${langIso}". Do not omit fast speech, child voices, numbers, or short sentences.` : '',
        targetLangHint,
        'Return ONLY a raw JSON array (no markdown fences) where every element has: {"startTime": number, "duration": number, "text": string' +
          (translateToLang ? ', "translatedText": string' : '') +
          '}.',
      ]
        .filter(Boolean)
        .join('\n');

      for (let i = 0; i < candidates.length; i++) {
        const remainingMs = cascadeDeadline - Date.now();
        if (remainingMs < 1500) {
          sendJson(res, primaryStatus || 504, {
            ok: false,
            error: primaryError || 'Transcription timed out before cascade completed',
          });
          return;
        }
        const modelId = candidates[i];
        const perModelTimeout = Math.max(4000, Math.min(remainingMs, i === 0 ? 15000 : 8000));
        const doFetch = async () => {
          const r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
              modelId
            )}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: JSON.stringify({
                contents: [
                  {
                    role: 'user',
                    parts: [
                      { text: promptText },
                      { inlineData: { mimeType, data: audioBase64 } },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.1,
                  responseMimeType: 'application/json',
                },
              }),
              signal: AbortSignal.timeout(perModelTimeout),
            }
          );
          const j = await r.json().catch(() => null);
          return { r, j };
        };
        let upstream: Response;
        let json: any = null;
        try {
          ({ r: upstream, j: json } = await doFetch());
          if (upstream.status === 503 && i === 0 && cascadeDeadline - Date.now() > 8000) {
            await new Promise((resWait) => setTimeout(resWait, 550));
            ({ r: upstream, j: json } = await doFetch());
          }
        } catch (netErr: any) {
          const msg = netErr?.message || 'Gemini transcription network error';
          if (!primaryError) primaryError = msg;
          if (i < candidates.length - 1) continue;
          sendJson(res, primaryStatus || 504, { ok: false, error: primaryError || msg });
          return;
        }
        if (!upstream.ok) {
          const errMsg = json?.error?.message || `Gemini HTTP ${upstream.status}`;
          if (!primaryStatus) {
            primaryStatus = upstream.status;
            primaryError = errMsg;
          }
          const isRetriable =
            upstream.status === 404 || upstream.status === 429 || upstream.status === 503;
          if (isRetriable && i < candidates.length - 1) {
            continue;
          }
          sendJson(res, isRetriable ? primaryStatus || upstream.status : upstream.status, {
            ok: false,
            error: isRetriable ? primaryError || errMsg : errMsg,
          });
          return;
        }

        const respParts = Array.isArray(json?.candidates?.[0]?.content?.parts)
          ? (json.candidates[0].content.parts as Array<{ text?: string; thought?: boolean }>)
          : [];
        const rawText: string =
          respParts
            .filter((p) => !p?.thought && typeof p?.text === 'string' && p.text.trim())
            .map((p) => p.text!)
            .join('\n') ||
          respParts.find((p) => typeof p?.text === 'string')?.text ||
          '[]';
        const cleanedJson = rawText.replace(/```json|```/gi, '').trim();
        let parsedSegments: any[] = [];
        try {
          const parsed = JSON.parse(cleanedJson);
          if (Array.isArray(parsed)) {
            parsedSegments = parsed;
          } else if (parsed && typeof parsed === 'object') {
            const candidateArr =
              parsed.segments ?? parsed.cues ?? parsed.captions ?? parsed.subtitles ?? parsed.results;
            parsedSegments = Array.isArray(candidateArr) ? candidateArr : [];
          }
        } catch {
          parsedSegments = [];
        }

        const segments = parsedSegments
          .filter((s) => typeof s?.text === 'string' && s.text.trim().length > 0)
          .map((s) => ({
            startTime: Math.max(0, Number(s.startTime) || 0),
            duration: Math.max(0.4, Number(s.duration) || 2.0),
            text: String(s.text).trim(),
            ...(typeof s.translatedText === 'string' && s.translatedText.trim()
              ? { translatedText: s.translatedText.trim() }
              : {}),
          }));

        sendJson(res, 200, { ok: true, provider: 'gemini', model: modelId, segments });
        return;
      }
      return;
    }

    // Groq (whisper-large-v3-turbo) or OpenAI (whisper-1)
    if (provider !== 'groq' && provider !== 'openai') {
      sendJson(res, 400, { ok: false, error: 'Unsupported transcription provider' });
      return;
    }
    const isGroq = provider === 'groq';
    const endpoint = isGroq
      ? 'https://api.groq.com/openai/v1/audio/transcriptions'
      : 'https://api.openai.com/v1/audio/transcriptions';
    const chosenModel = String(
      body?.model || (isGroq ? 'whisper-large-v3-turbo' : 'whisper-1')
    ).trim();

    const extByMime: Record<string, string> = {
      'audio/mpeg': 'mp3',
      'audio/mp3': 'mp3',
      'audio/mp4': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/m4a': 'm4a',
      'audio/ogg': 'ogg',
      'audio/opus': 'ogg',
      'audio/webm': 'webm',
      'video/webm': 'webm',
      'video/mp4': 'mp4',
      'audio/flac': 'flac',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
    };
    const fileExt = extByMime[mimeType.split(';')[0].trim().toLowerCase()] || 'wav';
    const form = new FormData();
    form.append('file', new Blob([audioBytes], { type: mimeType }), `audio.${fileExt}`);
    form.append('model', chosenModel);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (langIso) {
      form.append('language', langIso);
    }

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(28000),
    });

    const json: any = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      sendJson(res, upstream.status, {
        ok: false,
        error: json?.error?.message || `Transcribe HTTP ${upstream.status}`,
      });
      return;
    }

    const rawSegs: any[] = Array.isArray(json?.segments) ? json.segments : [];
    const segments =
      rawSegs.length > 0
        ? rawSegs
            .filter((s) => typeof s?.text === 'string' && s.text.trim().length > 0)
            .map((s) => {
              const start = Math.max(0, Number(s.start) || 0);
              const end = Math.max(start + 0.4, Number(s.end) || start + 2.0);
              return {
                startTime: Number(start.toFixed(2)),
                duration: Number((end - start).toFixed(2)),
                text: String(s.text).trim(),
              };
            })
        : typeof json?.text === 'string' && json.text.trim()
        ? [{ startTime: 0, duration: 3.0, text: json.text.trim() }]
        : [];

    sendJson(res, 200, { ok: true, provider, model: chosenModel, segments });
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Transcription proxy failure');
  }
}
