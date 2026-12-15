import { applyApiCors, readJsonBody, sendJson, type VercelRequest } from './_lib/http';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 30,
};

interface AiProxyBody {
  action?: 'chat' | 'image';
  provider?: string;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  systemPrompt?: string;
  userPrompt?: string;
  imageAspectRatio?: '9:16' | '16:9' | '1:1';
  imageStyle?: string;
}

const DEFAULT_PROVIDER_MODELS: Record<string, string> = {
  gemini: 'gemini-3.8-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'google/gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

const GEMINI_MODEL_CASCADE = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-pro',
  'gemini-2.5-flash',
];

const GEMINI_IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
];

function normalizeIncomingGeminiModel(rawModel: string): string {
  const clean = rawModel.trim().replace(/^models\//i, '');
  if (!clean) return 'gemini-3.8-flash';
  if (/^gemini-(2\.0|1\.5)-/i.test(clean) || /^gemini-2\.5-flash/i.test(clean)) {
    return 'gemini-3.8-flash';
  }
  return clean;
}

async function discoverServerGeminiModels(apiKey: string): Promise<string[]> {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!resp.ok) return [];
    const data: any = await resp.json().catch(() => null);
    if (!Array.isArray(data?.models)) return [];
    const ids = data.models
      .filter((m: any) => {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        const id = String(m?.name || '').trim().replace(/^models\//i, '');
        return methods.includes('generateContent') && id && !/embedding|veo|tts|aqa|bison|gecko/i.test(id);
      })
      .map((m: any) => String(m.name).trim().replace(/^models\//i, ''));
    return ids.sort((a: string, b: string) => {
      const score = (id: string) =>
        (/3\.8/.test(id) ? 100 : /3\.5/.test(id) ? 80 : /3/.test(id) ? 60 : 20) + (/flash/i.test(id) ? 10 : 0);
      return score(b) - score(a);
    });
  } catch {
    return [];
  }
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await readJsonBody<AiProxyBody>(req);
    const action = body?.action === 'image' ? 'image' : 'chat';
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

    if (action === 'image') {
      const ratio = body?.imageAspectRatio || '9:16';
      const styleNote = body?.imageStyle ? `Style: ${body.imageStyle}. ` : '';
      const fullPrompt = `${styleNote}${userPrompt}. Clean high-resolution artwork suited for ${ratio} aspect ratio.`;

      if (provider === 'gemini') {
        for (const imgModel of GEMINI_IMAGE_MODELS) {
          try {
            const upstream = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                imgModel
              )}:generateContent?key=${encodeURIComponent(apiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                body: JSON.stringify({
                  contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
                  generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
                }),
                signal: AbortSignal.timeout(25000),
              }
            );
            const json: any = await upstream.json().catch(() => null);
            const parts: any[] = json?.candidates?.[0]?.content?.parts || [];
            const imgPart = parts.find((p) => p?.inlineData?.data);
            if (upstream.ok && imgPart?.inlineData?.data) {
              sendJson(res, 200, {
                ok: true,
                imageBase64: imgPart.inlineData.data,
                mimeType: imgPart.inlineData.mimeType || 'image/png',
                model: imgModel,
              });
              return;
            }
          } catch {
            // Try next Gemini image model
          }
        }
        try {
          const imagenResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(
              apiKey
            )}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                instances: [{ prompt: fullPrompt }],
                parameters: { sampleCount: 1, aspectRatio: ratio },
              }),
              signal: AbortSignal.timeout(25000),
            }
          );
          const ij: any = await imagenResp.json().catch(() => null);
          const b64 = ij?.predictions?.[0]?.bytesBase64Encoded;
          if (imagenResp.ok && b64) {
            sendJson(res, 200, {
              ok: true,
              imageBase64: b64,
              mimeType: ij?.predictions?.[0]?.mimeType || 'image/png',
              model: 'imagen-3.0-generate-002',
            });
            return;
          }
          sendJson(res, imagenResp.status || 400, {
            ok: false,
            error: ij?.error?.message || 'Gemini image generation unavailable on this API tier.',
          });
          return;
        } catch (err: any) {
          sendJson(res, 502, { ok: false, error: err?.message || 'Gemini image request failed' });
          return;
        }
      }

      if (provider === 'openai') {
        const size = ratio === '9:16' ? '1024x1792' : ratio === '16:9' ? '1792x1024' : '1024x1024';
        const oaiResp = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'dall-e-3',
            prompt: fullPrompt,
            n: 1,
            size,
            response_format: 'b64_json',
          }),
          signal: AbortSignal.timeout(28000),
        });
        const oj: any = await oaiResp.json().catch(() => null);
        const b64 = oj?.data?.[0]?.b64_json;
        if (oaiResp.ok && b64) {
          sendJson(res, 200, { ok: true, imageBase64: b64, mimeType: 'image/png', model: 'dall-e-3' });
          return;
        }
        sendJson(res, oaiResp.status || 400, {
          ok: false,
          error: oj?.error?.message || `OpenAI Image HTTP ${oaiResp.status}`,
        });
        return;
      }

      sendJson(res, 400, { ok: false, error: `Image generation is not supported for ${provider}` });
      return;
    }

    if (provider === 'gemini') {
      const startModel = normalizeIncomingGeminiModel(rawModel);
      const candidates = Array.from(new Set([startModel, ...GEMINI_MODEL_CASCADE]));
      let primaryStatus = 500;
      let primaryError = '';
      let saw404 = false;

      const tryGeminiCall = async (candidateModel: string) => {
        const upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            candidateModel
          )}:generateContent?key=${encodeURIComponent(apiKey)}`,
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
                    {
                      text: systemPrompt ? `${systemPrompt}\n\nUser request: ${userPrompt}` : userPrompt,
                    },
                  ],
                },
              ],
              generationConfig: { temperature: 0.25 },
            }),
            signal: AbortSignal.timeout(24000),
          }
        );
        const json: any = await upstream.json().catch(() => null);
        return { upstream, json };
      };

      for (let i = 0; i < candidates.length; i++) {
        const candidateModel = candidates[i];
        try {
          const { upstream, json } = await tryGeminiCall(candidateModel);
          if (upstream.ok) {
            const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            sendJson(res, 200, { ok: true, text, model: candidateModel });
            return;
          }
          const errMsg = json?.error?.message || `Gemini HTTP ${upstream.status}`;
          if (!primaryError) {
            primaryStatus = upstream.status;
            primaryError = errMsg;
          }
          if (upstream.status === 404) saw404 = true;
          if ((upstream.status === 404 || upstream.status === 429 || upstream.status === 503) && i < candidates.length - 1) {
            continue;
          }
          if (!saw404) {
            sendJson(res, primaryStatus || upstream.status, { ok: false, error: primaryError || errMsg });
            return;
          }
        } catch (netErr: any) {
          if (!primaryError) primaryError = netErr?.message || 'Gemini network error';
        }
      }

      if (saw404) {
        const discovered = await discoverServerGeminiModels(apiKey);
        for (const rescueModel of discovered.filter((m) => !candidates.includes(m)).slice(0, 3)) {
          try {
            const { upstream, json } = await tryGeminiCall(rescueModel);
            if (upstream.ok) {
              const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
              sendJson(res, 200, { ok: true, text, model: rescueModel, discoveredModels: discovered });
              return;
            }
          } catch {
            // Continue rescue
          }
        }
      }

      sendJson(res, primaryStatus || 502, {
        ok: false,
        error: primaryError || 'Gemini upstream failed',
      });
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
