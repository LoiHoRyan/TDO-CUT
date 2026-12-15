import { applyApiCors, readJsonBody, sendJson, type VercelRequest } from './_lib/http';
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

async function translateSingleSentence(text: string, sl: string, tl: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return clean;
  const effectiveSl = inferExplicitSourceLang(clean, sl);
  if (effectiveSl === tl) return clean;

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

  const mmSl = effectiveSl === 'auto' ? 'en' : effectiveSl;
  if (mmSl !== tl) {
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

async function tryServerEnvLlmBatch(
  lines: string[],
  sl: string,
  tl: string
): Promise<string[] | null> {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!geminiKey && !groqKey && !openaiKey) return null;

  const numbered = lines.map((l, i) => `${i}: ${l.replace(/\r?\n/g, ' ').trim()}`).join('\n');
  const prompt = [
    `Translate these sequential video subtitle sentences from ${sl === 'auto' ? 'the spoken language' : sl} to natural conversational ${tl}.`,
    'Preserve full narrative context across lines, fix any obvious phonetic ASR slips cleanly using surrounding context, and keep each translation concise and fluent.',
    `Return ONLY a JSON array of exactly ${lines.length} strings in the exact same order.`,
    '',
    numbered,
  ].join('\n');

  try {
    if (geminiKey) {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.15, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(20000),
        }
      );
      const j: any = await r.json();
      const raw = String(j?.candidates?.[0]?.content?.parts?.[0]?.text || '[]')
        .replace(/```json|```/gi, '')
        .trim();
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length === lines.length) {
        return arr.map((s: any, i: number) => String(s || '').trim() || lines[i]);
      }
    } else {
      const key = groqKey || openaiKey;
      const url = groqKey
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';
      const model = groqKey ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';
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
        signal: AbortSignal.timeout(20000),
      });
      const j: any = await r.json();
      const raw = String(j?.choices?.[0]?.message?.content || '[]')
        .replace(/```json|```/gi, '')
        .trim();
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length === lines.length) {
        return arr.map((s: any, i: number) => String(s || '').trim() || lines[i]);
      }
    }
  } catch {
    return null;
  }
  return null;
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody<TranslateBody>(req, 1024 * 1024);
    const rawLines = Array.isArray(body?.lines) ? body.lines.map((l) => String(l || '')) : [];
    const sl = toGtxCode(body?.sourceLang || 'auto');
    const tl = toGtxCode(body?.targetLang || 'vi');

    if (rawLines.length === 0) {
      sendJson(res, 400, { ok: false, error: 'Missing lines array' });
      return;
    }

    // 1. Contextual LLM batch when server env API key is present
    const llmOut = await tryServerEnvLlmBatch(rawLines, sl, tl);
    if (llmOut) {
      sendJson(res, 200, { ok: true, translated: llmOut, engine: 'llm-context' });
      return;
    }

    // 2. Concurrent per-sentence GTX/MyMemory translation (guarantees 1:1 index alignment & full sentence grammar)
    const translated: string[] = new Array(rawLines.length).fill('');
    const CONCURRENCY = 5;
    for (let start = 0; start < rawLines.length; start += CONCURRENCY) {
      const batch = rawLines.slice(start, start + CONCURRENCY);
      const resBatch = await Promise.all(
        batch.map((line) => translateSingleSentence(line, sl, tl))
      );
      resBatch.forEach((tr, offset) => {
        translated[start + offset] = tr;
      });
    }

    sendJson(res, 200, { ok: true, translated, engine: 'sentence-gtx' });
  } catch (err: any) {
    sendJson(res, 500, { ok: false, error: err?.message || 'Translation failed' });
  }
}
