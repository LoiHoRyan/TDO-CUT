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
  const totalLetters = (text.match(/\p{L}/gu) || []).length;
  if (totalLetters === 0) return 'auto';
  const jaCount = (text.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
  const koCount = (text.match(/[\uac00-\ud7af]/g) || []).length;
  const zhCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const viCount = (
    text.match(/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi) || []
  ).length;
  // Require meaningful script presence (>= 15% of letters or >= 4 chars) so a single loanword never overrides batch language
  if (jaCount >= 2 && jaCount / totalLetters >= 0.08) return 'ja';
  if (koCount >= 2 && koCount / totalLetters >= 0.12) return 'ko';
  if (zhCount >= 2 && zhCount / totalLetters >= 0.12) return 'zh-CN';
  if (viCount >= 4 && viCount / totalLetters >= 0.1) return 'vi';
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
  creds: { geminiKey: string; groqKey: string; openaiKey: string },
  deadlineMs: number
): Promise<string[] | null> {
  const numbered = chunk.map((l, i) => `${i}: ${l.replace(/\r?\n/g, ' ').trim()}`).join('\n');
  const prompt = [
    `Translate these sequential video subtitle sentences from ${sl === 'auto' ? 'the spoken language' : sl} to natural conversational ${tl}.`,
    'Preserve full narrative context across lines, fix any obvious phonetic ASR slips cleanly using surrounding context, and keep each translation concise and fluent.',
    `Return ONLY a JSON array of exactly ${chunk.length} strings in the exact same order.`,
    '',
    numbered,
  ].join('\n');

  const remainingTimeout = () => Math.max(0, Math.min(12000, deadlineMs - Date.now()));

  if (creds.geminiKey) {
    const geminiModels = [
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
    ];
    for (let i = 0; i < geminiModels.length; i++) {
      const budget = remainingTimeout();
      if (budget < 1500) break;
      const modelId = geminiModels[i];
      try {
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
            signal: AbortSignal.timeout(budget),
          }
        );
        if (!r.ok) {
          const errText = await r.text().catch(() => '');
          const isUnsupportedModel = r.status === 400 && /model|not found|not supported|invalid/i.test(errText);
          if ((r.status === 404 || r.status === 429 || r.status === 503 || isUnsupportedModel) && i < geminiModels.length - 1) {
            continue;
          }
          break;
        }
        const j: any = await r.json().catch(() => null);
        const parts = Array.isArray(j?.candidates?.[0]?.content?.parts)
          ? (j.candidates[0].content.parts as Array<{ text?: string; thought?: boolean }>)
          : [];
        const textOut = parts
          .filter((p) => !p?.thought && typeof p?.text === 'string' && p.text.trim())
          .map((p) => p.text!)
          .join('\n') || '[]';
        const raw = textOut.replace(/```json|```/gi, '').trim();
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length === chunk.length) {
          return arr.map((s: any, idx: number) => String(s || '').trim() || chunk[idx]);
        }
      } catch {
        continue;
      }
    }
  }
  if ((creds.groqKey || creds.openaiKey) && remainingTimeout() >= 1500) {
    try {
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
        signal: AbortSignal.timeout(remainingTimeout()),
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
    } catch {
      return null;
    }
  }
  return null;
}

async function tryServerEnvLlmBatch(
  lines: string[],
  sl: string,
  tl: string,
  deadlineMs: number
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
    if (Date.now() >= deadlineMs - 1500) return null;
    const wave = chunks.slice(i, i + LLM_CONCURRENCY);
    const waveResults = await Promise.all(
      wave.map((chunk) => translateLlmChunk(chunk, sl, tl, { geminiKey, groqKey, openaiKey }, deadlineMs))
    );
    for (const chunkRes of waveResults) {
      if (!chunkRes) return null;
      out.push(...chunkRes);
    }
  }

  return out.length === lines.length ? out : null;
}

const CTX_SEP_PREFIX = '[[TDO_SEP_';

async function translateContextBatchGtx(
  lines: string[],
  effectiveSl: string,
  tl: string
): Promise<string[] | null> {
  if (lines.length < 2) return null;
  const cleanLines = lines.map((l) => l.replace(/\r?\n/g, ' ').trim());
  const nonce = Math.random().toString(36).slice(2, 8).toUpperCase();
  const markerPrefix = `[[TDO_${nonce}_`;
  if (cleanLines.some((l) => l.includes(CTX_SEP_PREFIX) || l.includes(markerPrefix))) return null;
  const markers = cleanLines.slice(0, -1).map((_, idx) => `${markerPrefix}${idx}]]`);
  let payload = cleanLines[0];
  for (let i = 0; i < markers.length; i++) {
    payload += `\n${markers[i]}\n${cleanLines[i + 1]}`;
  }
  if (encodeURIComponent(payload).length > 6000) return null;

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      effectiveSl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(payload)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) return null;
    const data: any = await resp.json();
    if (!Array.isArray(data?.[0])) return null;
    const joined = data[0].map((part: any) => (Array.isArray(part) ? part[0] || '' : '')).join('');
    if (!joined) return null;

    const parts: string[] = [];
    let rest = joined;
    for (let i = 0; i < markers.length; i++) {
      const mRe = new RegExp(`\\[\\[\\s*TDO_${nonce}_${i}\\s*\\]\\]`, 'i');
      const match = mRe.exec(rest);
      if (!match || match.index === undefined) return null;
      parts.push(rest.slice(0, match.index).replace(/\s+/g, ' ').trim());
      rest = rest.slice(match.index + match[0].length);
    }
    parts.push(rest.replace(/\s+/g, ' ').trim());
    if (parts.length !== cleanLines.length) return null;
    return parts.map((p, idx) => normalizeCjkSpacing(p || cleanLines[idx]));
  } catch {
    return null;
  }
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
    const handlerDeadlineMs = Date.now() + 20_000;
    const llmDeadlineMs = Date.now() + 12_000;
    const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
    if (authSession?.user?.id) {
      const llmOut = await tryServerEnvLlmBatch(rawLines, sl, tl, llmDeadlineMs);
      if (llmOut) {
        sendJson(res, 200, { ok: true, translated: llmOut, engine: 'llm-context' });
        return;
      }
    }

    // 2. Context-aware batched GTX translation (preserves dialogue context across consecutive cues)
    //    Falls back cleanly to per-sentence GTX/MyMemory if a batch delimiter is altered.
    const translated: string[] = new Array(rawLines.length).fill('');
    const requestMemo = new Map<string, Promise<string>>();
    const CTX_BATCH = 8;

    for (let start = 0; start < rawLines.length; start += CTX_BATCH) {
      if (Date.now() >= handlerDeadlineMs) {
        for (let j = start; j < rawLines.length; j++) {
          translated[j] = rawLines[j];
        }
        break;
      }
      const batch = rawLines.slice(start, start + CTX_BATCH);
      const nonEmptyOnly = batch.every((l) => Boolean(l && /[\p{L}\p{N}]/u.test(l)));
      const batchSl = inferExplicitSourceLang(batch.join(' '), sl);
      const allLinesMatchTarget =
        sl === 'auto' &&
        batch.every((l) => inferExplicitSourceLang(l, sl) === tl);
      if (nonEmptyOnly && batch.length >= 2 && !allLinesMatchTarget && batchSl !== tl) {
        const ctxRes = await translateContextBatchGtx(batch, batchSl, tl);
        if (ctxRes && ctxRes.length === batch.length) {
          ctxRes.forEach((tr, offset) => {
            translated[start + offset] = tr;
          });
          continue;
        }
      }
      const resBatch = await Promise.all(
        batch.map((line) => translateSingleSentence(line, sl, tl, requestMemo))
      );
      resBatch.forEach((tr, offset) => {
        translated[start + offset] = tr;
      });
    }

    sendJson(res, 200, { ok: true, translated, engine: 'context-gtx' });
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Translation failed');
  }
}
