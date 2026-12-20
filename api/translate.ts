import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import { resolveAuthSessionFromRequest } from '../src/server/auth.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 25,
};

interface TranslateBody {
  lines?: string[];
  sourceLang?: string;
  targetLang?: string;
}

function toGtxCode(code?: string): string {
  if (!code || code === 'auto') return 'auto';
  const low = code.toLowerCase().trim();
  if (low === 'zh' || low === 'zh-cn') return 'zh-CN';
  if (low === 'zh-tw' || low === 'zh-hk') return 'zh-TW';
  if (low === 'pt-br') return 'pt';
  return low.split('-')[0];
}

function normalizeCjkSpacing(text: string): string {
  return text
    .replace(
      /([\u3040-\u30ff\u3400-\u9fff])\s+(?=[\u3040-\u30ff\u3400-\u9fff，。！？；：、])/g,
      '$1'
    )
    .trim();
}

function inferExplicitSourceLang(text: string, sl: string): string {
  if (sl && sl !== 'auto') return sl;
  if (/[\u3040-\u309f\u30a0-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh-CN';
  if (/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(text)) {
    return 'vi';
  }
  return 'auto';
}

async function fetchSingleSentenceTranslation(
  clean: string,
  effectiveSl: string,
  tl: string
): Promise<string> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      effectiveSl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(clean)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (resp.ok) {
      const data: any = await resp.json();
      if (Array.isArray(data?.[0])) {
        const joined = data[0]
          .map((part: any) => (Array.isArray(part) ? part[0] || '' : ''))
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (joined) return joined;
      }
    }
  } catch {
    // Fall through to MyMemory
  }

  // Only default 'auto' to 'en' for MyMemory when text is Latin-script (never force non-Latin text as 'en')
  const isLatinOnlyText =
    /\p{Script=Latin}/u.test(clean) && !/(?!\p{Script=Latin})\p{L}/u.test(clean);
  const mmSl = effectiveSl === 'auto' ? (isLatinOnlyText ? 'en' : null) : effectiveSl;
  if (mmSl && mmSl !== tl) {
    try {
      const mmResp = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(
          `${mmSl}|${tl}`
        )}`,
        { signal: AbortSignal.timeout(7000) }
      );
      const mmData: any = await mmResp.json().catch(() => null);
      const tr = String(mmData?.responseData?.translatedText || '').trim();
      if (tr && !tr.toUpperCase().includes('INVALID LANGUAGE') && !tr.toUpperCase().includes('MYMEMORY WARNING')) {
        return tr;
      }
    } catch {
      // Return source text as last resort
    }
  }
  return clean;
}

async function translateSingleSentence(
  text: string,
  sl: string,
  tl: string,
  memo?: Map<string, Promise<string>>
): Promise<string> {
  const clean = normalizeCjkSpacing(text);
  if (!clean || !/[\p{L}\p{N}]/u.test(clean)) return clean;
  const effectiveSl = inferExplicitSourceLang(clean, sl);
  if (effectiveSl === tl) return clean;

  if (memo) {
    const cacheKey = `${effectiveSl}|${tl}|${clean}`;
    const cached = memo.get(cacheKey);
    if (cached) return cached;
    const pending = fetchSingleSentenceTranslation(clean, effectiveSl, tl);
    memo.set(cacheKey, pending);
    return pending;
  }

  return fetchSingleSentenceTranslation(clean, effectiveSl, tl);
}

const LLM_BATCH = 20;

async function translateLlmChunk(
  chunk: string[],
  sl: string,
  tl: string,
  creds: { geminiKey: string; groqKey: string; openaiKey: string }
): Promise<string[] | null> {
  const numbered = chunk.map((l, i) => `${i}: ${l.replace(/\r?\n/g, ' ').trim()}`).join('\n');
  const prompt = [
    `Translate these sequential video subtitle sentences from ${sl === 'auto' ? 'the spoken language' : sl} to natural conversational ${tl}.`,
    'Preserve full narrative context across lines, fix any obvious phonetic ASR slips cleanly using surrounding context, and keep each translation concise and fluent.',
    `Return ONLY a JSON array of exactly ${chunk.length} strings in the exact same order.`,
    '',
    numbered,
  ].join('\n');

  try {
    if (creds.geminiKey) {
      const geminiModels = [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash',
      ];
      for (let i = 0; i < geminiModels.length; i++) {
        const modelId = geminiModels[i];
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            modelId
          )}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': creds.geminiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.15, responseMimeType: 'application/json' },
            }),
            signal: AbortSignal.timeout(14000),
          }
        );
        if (!r.ok) {
          if ((r.status === 404 || r.status === 429 || r.status === 503) && i < geminiModels.length - 1) {
            continue;
          }
          break;
        }
        const j: any = await r.json().catch(() => null);
        const raw = String(j?.candidates?.[0]?.content?.parts?.[0]?.text || '[]')
          .replace(/```json|```/gi, '')
          .trim();
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length === chunk.length) {
          return arr.map((s: any, idx: number) => String(s || '').trim() || chunk[idx]);
        }
      }
    }
    if (creds.groqKey || creds.openaiKey) {
      const key = creds.groqKey || creds.openaiKey;
      const url = creds.groqKey
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';
      const model = creds.groqKey ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.15,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(14000),
      });
      if (!r.ok) return null;
      const j: any = await r.json().catch(() => null);
      const raw = String(j?.choices?.[0]?.message?.content || '[]')
        .replace(/```json|```/gi, '')
        .trim();
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length === chunk.length) {
        return arr.map((s: any, i: number) => String(s || '').trim() || chunk[i]);
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function tryServerEnvLlmBatch(
  lines: string[],
  sl: string,
  tl: string
): Promise<string[] | null> {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!geminiKey && !groqKey && !openaiKey) return null;

  const chunks: string[][] = [];
  for (let i = 0; i < lines.length; i += LLM_BATCH) {
    chunks.push(lines.slice(i, i + LLM_BATCH));
  }

  const out: string[] = [];
  const LLM_CONCURRENCY = 3;
  for (let i = 0; i < chunks.length; i += LLM_CONCURRENCY) {
    const wave = chunks.slice(i, i + LLM_CONCURRENCY);
    const waveResults = await Promise.all(
      wave.map((chunk) => translateLlmChunk(chunk, sl, tl, { geminiKey, groqKey, openaiKey }))
    );
    for (const chunkRes of waveResults) {
      if (!chunkRes) return null;
      out.push(...chunkRes);
    }
  }

  return out.length === lines.length ? out : null;
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody<TranslateBody>(req, 1024 * 1024, res);
    if (res.writableEnded) return;
    const rawLines = Array.isArray(body?.lines)
      ? body.lines.map((l) => normalizeCjkSpacing(String(l || '')))
      : [];
    const sl = toGtxCode(body?.sourceLang || 'auto');
    const tl = toGtxCode(body?.targetLang || 'vi');

    if (rawLines.length === 0) {
      sendJson(res, 400, { ok: false, error: 'Missing lines array' });
      return;
    }
    if (rawLines.length > 500) {
      sendJson(res, 400, { ok: false, error: 'Too many lines (max 500 per request)' });
      return;
    }

    // 1. Contextual LLM batch when server env API key is present & user is authenticated
    const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
    if (authSession?.user?.id) {
      const llmOut = await tryServerEnvLlmBatch(rawLines, sl, tl);
      if (llmOut) {
        sendJson(res, 200, { ok: true, translated: llmOut, engine: 'llm-context' });
        return;
      }
    }

    // 2. Concurrent per-sentence GTX/MyMemory translation (guarantees 1:1 index alignment & full sentence grammar)
    const translated: string[] = new Array(rawLines.length).fill('');
    const requestMemo = new Map<string, Promise<string>>();
    const CONCURRENCY = 5;
    for (let start = 0; start < rawLines.length; start += CONCURRENCY) {
      const batch = rawLines.slice(start, start + CONCURRENCY);
      const resBatch = await Promise.all(
        batch.map((line) => translateSingleSentence(line, sl, tl, requestMemo))
      );
      resBatch.forEach((tr, offset) => {
        translated[start + offset] = tr;
      });
    }

    sendJson(res, 200, { ok: true, translated, engine: 'sentence-gtx' });
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Translation failed');
  }
}
