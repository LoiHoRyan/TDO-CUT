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

async function translateSingleGtx(text: string, sl: string, tl: string): Promise<string> {
  if (!text.trim()) return text;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(7000),
    });
    if (resp.ok) {
      const data: any = await resp.json();
      if (Array.isArray(data?.[0])) {
        const joined = data[0]
          .map((part: any) => (Array.isArray(part) ? part[0] || '' : ''))
          .join('')
          .trim();
        if (joined) return joined;
      }
    }
  } catch {
    // Fall through to MyMemory
  }

  if (sl !== 'auto' && sl !== tl) {
    try {
      const mmResp = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(
          `${sl}|${tl}`
        )}`,
        { signal: AbortSignal.timeout(6000) }
      );
      const mmData: any = await mmResp.json().catch(() => null);
      const tr = String(mmData?.responseData?.translatedText || '').trim();
      if (tr && !tr.toUpperCase().includes('INVALID LANGUAGE')) {
        return tr;
      }
    } catch {
      // Ignore fallback error
    }
  }
  return text;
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

    // Tag each line with unique bracket markers so context spans neighboring clauses without line drift
    const translated: string[] = new Array(rawLines.length).fill('');
    const BATCH = 10;

    for (let start = 0; start < rawLines.length; start += BATCH) {
      const slice = rawLines.slice(start, start + BATCH);
      const tagged = slice.map((line, i) => `【${i}】 ${line.replace(/\r?\n/g, ' ').trim()}`).join('\n');
      const batchOut = await translateSingleGtx(tagged, sl, tl);

      const parsed: Array<string | null> = new Array(slice.length).fill(null);
      const regex = /【\s*(\d+)\s*】\s*([\s\S]*?)(?=【\s*\d+\s*】|$)/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(batchOut)) !== null) {
        const idx = Number(match[1]);
        const val = (match[2] || '').replace(/\r?\n/g, ' ').trim();
        if (idx >= 0 && idx < slice.length && val) {
          parsed[idx] = val;
        }
      }

      for (let i = 0; i < slice.length; i++) {
        if (parsed[i]) {
          translated[start + i] = parsed[i]!;
        } else {
          translated[start + i] = await translateSingleGtx(slice[i], sl, tl);
        }
      }
    }

    sendJson(res, 200, { ok: true, translated });
  } catch (err: any) {
    sendJson(res, 500, { ok: false, error: err?.message || 'Translation failed' });
  }
}
