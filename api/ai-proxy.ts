import { applyApiCors, readJsonBody, sendJson, type VercelRequest } from './_lib/http';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 30,
};

interface AiProxyBody {
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  systemPrompt?: string;
  userPrompt?: string;
}

const DEFAULT_PROVIDER_MODELS: Record<string, string> = {
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'google/gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

const GEMINI_MODEL_CASCADE = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
];

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody<AiProxyBody>(req);
    const provider = String(body?.provider || 'openai').toLowerCase();
    const apiKey = String(body?.apiKey || '').trim();
    const rawModel = String(body?.model || '').trim().replace(/^models\//i, '');
    const model = rawModel || DEFAULT_PROVIDER_MODELS[provider] || 'gpt-4o-mini';
    const systemPrompt = String(body?.systemPrompt || '');
    const userPrompt = String(body?.userPrompt || '');

    if (!apiKey || !userPrompt) {
      sendJson(res, 400, { ok: false, error: 'Missing apiKey or userPrompt' });
      return;
    }

    if (provider === 'gemini') {
      const startModel =
        rawModel && !/^gemini-2\.0-flash/i.test(rawModel) && !/^gemini-1\.5-/i.test(rawModel)
          ? rawModel
          : 'gemini-2.5-flash';
      const candidates = Array.from(new Set([startModel, ...GEMINI_MODEL_CASCADE]));

      for (let i = 0; i < candidates.length; i++) {
        const candidateModel = candidates[i];
        const upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            candidateModel
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: systemPrompt ? `${systemPrompt}\n\nUser request: ${userPrompt}` : userPrompt,
                    },
                  ],
                },
              ],
              generationConfig: { temperature: 0.25 },
            }),
            signal: AbortSignal.timeout(25000),
          }
        );

        const json: any = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          if (
            (upstream.status === 404 || upstream.status === 429 || upstream.status === 503) &&
            i < candidates.length - 1
          ) {
            continue;
          }
          sendJson(res, upstream.status, {
            ok: false,
            error: json?.error?.message || `Gemini HTTP ${upstream.status}`,
          });
          return;
        }
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        sendJson(res, 200, { ok: true, text, model: candidateModel });
        return;
      }
      return;
    }

    if (provider === 'anthropic') {
      const upstream = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(25000),
      });
      const json: any = await upstream.json().catch(() => null);
      if (!upstream.ok) {
        sendJson(res, upstream.status, {
          ok: false,
          error: json?.error?.message || `Anthropic HTTP ${upstream.status}`,
        });
        return;
      }
      const text = Array.isArray(json?.content)
        ? json.content.map((b: any) => b?.text || '').join('\n')
        : '';
      sendJson(res, 200, { ok: true, text, model });
      return;
    }

    const base =
      provider === 'groq'
        ? 'https://api.groq.com/openai/v1'
        : provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1'
        : body?.baseUrl || 'https://api.openai.com/v1';

    const upstream = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    const json: any = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      sendJson(res, upstream.status, {
        ok: false,
        error: json?.error?.message || `Provider HTTP ${upstream.status}`,
      });
      return;
    }
    const text = json?.choices?.[0]?.message?.content || '';
    sendJson(res, 200, { ok: true, text, model });
  } catch (err: any) {
    sendJson(res, 500, { ok: false, error: err?.message || 'AI proxy error' });
  }
}
