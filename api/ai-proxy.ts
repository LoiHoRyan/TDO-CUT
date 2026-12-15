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
    const model = String(body?.model || '').trim();
    const systemPrompt = String(body?.systemPrompt || '');
    const userPrompt = String(body?.userPrompt || '');

    if (!apiKey || !userPrompt) {
      sendJson(res, 400, { ok: false, error: 'Missing apiKey or userPrompt' });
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
          model: model || 'claude-sonnet-4-20250514',
          max_tokens: 2048,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(25000),
      });
      const json: any = await upstream.json();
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
      sendJson(res, 200, { ok: true, text });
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
        model: model || 'gpt-4o-mini',
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    const json: any = await upstream.json();
    if (!upstream.ok) {
      sendJson(res, upstream.status, {
        ok: false,
        error: json?.error?.message || `Provider HTTP ${upstream.status}`,
      });
      return;
    }
    const text = json?.choices?.[0]?.message?.content || '';
    sendJson(res, 200, { ok: true, text });
  } catch (err: any) {
    sendJson(res, 500, { ok: false, error: err?.message || 'AI proxy error' });
  }
}
