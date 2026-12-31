import {
  applyApiCors,
  handleApiError,
  readJsonBody,
  sendJson,
  validateExternalUrlAndDns,
  type VercelRequest,
} from './_lib/http.js';
import { resolveAuthSessionFromRequest } from '../src/server/auth.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 30,
};

interface AiProxyBody {
  action?: 'chat' | 'image' | 'ephemeral_token';
  provider?: string;
  apiKey?: string;
  model?: string;
  workingModel?: string;
  discoveredModels?: string[];
  baseUrl?: string;
  systemPrompt?: string;
  userPrompt?: string;
  geminiContents?: Array<{ role: string; parts: any[] }>;
  geminiTools?: any[];
  geminiToolConfig?: Record<string, any>;
  imageAspectRatio?: '9:16' | '16:9' | '1:1';
  imageStyle?: string;
}

const ALLOWED_OPENAI_CHAT_BASES: Record<string, string> = {
  'api.openai.com': 'https://api.openai.com/v1',
  'api.groq.com': 'https://api.groq.com/openai/v1',
  'openrouter.ai': 'https://openrouter.ai/api/v1',
  'api.deepseek.com': 'https://api.deepseek.com/v1',
  'api.mistral.ai': 'https://api.mistral.ai/v1',
  'api.together.xyz': 'https://api.together.xyz/v1',
  'api.fireworks.ai': 'https://api.fireworks.ai/inference/v1',
  'api.cerebras.ai': 'https://api.cerebras.ai/v1',
  'api.x.ai': 'https://api.x.ai/v1',
  'api.perplexity.ai': 'https://api.perplexity.ai',
  'integrate.api.nvidia.com': 'https://integrate.api.nvidia.com/v1',
  'api.siliconflow.cn': 'https://api.siliconflow.cn/v1',
  'dashscope-intl.aliyuncs.com': 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  'generativelanguage.googleapis.com': 'https://generativelanguage.googleapis.com/v1beta/openai',
};

async function resolveAllowlistedAiChatBase(rawUrl: string): Promise<string> {
  const validated = await validateExternalUrlAndDns(rawUrl);
  const parsed = new URL(validated);
  const host = parsed.hostname.toLowerCase();
  const canonicalBase = ALLOWED_OPENAI_CHAT_BASES[host];
  if (!canonicalBase) {
    throw new Error(`Invalid custom API baseUrl host: ${host} is not in allowlist`);
  }
  return canonicalBase;
}

const DEFAULT_PROVIDER_MODELS: Record<string, string> = {
  gemini: 'gemini-4-hydrogen',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'google/gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
};

const GEMINI_MODEL_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-pro',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
];

const GEMINI_IMAGE_MODELS = [
  'gemini-3.1-flash-image-preview',
  'gemini-3.1-flash-lite-image-preview',
  'gemini-3-pro-image-preview',
  'gemini-2.5-flash-image',
  'gemini-2.0-flash-exp-image-generation',
];

const IMAGEN_PREDICT_MODELS = [
  'imagen-3.0-generate-002',
  'imagen-3.0-fast-generate-001',
];

function normalizeIncomingGeminiModel(rawModel: string, targetAction: string = 'chat'): string {
  const clean = rawModel.trim().replace(/^models\//i, '');
  if (!clean) return 'gemini-4-hydrogen';
  if (/^gemini-4-argon(?:$|[-_])/i.test(clean)) {
    return 'gemini-4-carbon';
  }
  if (/^gemini-(?:2\.0|1\.5|1\.0)-/i.test(clean) || /^gemini-pro$/i.test(clean)) {
    return 'gemini-4-hydrogen';
  }
  if (targetAction === 'chat' && (/-live(?:$|[-_])/i.test(clean) || /native-audio/i.test(clean))) {
    return 'gemini-4-hydrogen';
  }
  return clean;
}

function isAuthError(status: number, message: string): boolean {
  if (status === 401 || status === 403) return true;
  return /api[_ ]?key|invalid.*key|incorrect.*key|unauthorized|permission[_ ]denied|authentication/i.test(
    message
  );
}

async function translatePromptToEnglishServer(rawPrompt: string): Promise<string> {
  const clean = rawPrompt.trim();
  if (!clean || !/[^\x00-\x7F]/.test(clean)) return clean;
  try {
    const resp = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(
        clean
      )}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!resp.ok) return clean;
    const data: any = await resp.json().catch(() => null);
    if (Array.isArray(data?.[0])) {
      const joined = data[0]
        .map((part: any) => (Array.isArray(part) ? part[0] || '' : ''))
        .join('')
        .trim();
      if (joined) return joined;
    }
  } catch {
    // Keep original if GTX unreachable
  }
  return clean;
}

async function discoverServerGeminiModels(apiKey: string): Promise<string[]> {
  try {
    const resp = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models',
      {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!resp.ok) return [];
    const data: any = await resp.json().catch(() => null);
    if (!Array.isArray(data?.models)) return [];
    const ids = data.models
      .filter((m: any) => {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        const id = String(m?.name || '').trim().replace(/^models\//i, '');
        return (
          methods.includes('generateContent') &&
          id &&
          !/embedding|imagen|veo|tts|aqa|bison|gecko|image-generation|native-audio|lyria|-image(?:$|[-_])/i.test(id) &&
          !/^gemini-4-argon(?:$|[-_])/i.test(id) &&
          !/^gemini-(?:2\.0|1\.5|1\.0)-/i.test(id) &&
          !/^gemini-pro$/i.test(id)
        );
      })
      .map((m: any) => String(m.name).trim().replace(/^models\//i, ''));
    return ids.sort((a: string, b: string) => {
      const score = (id: string) =>
        (/4-hydrogen/i.test(id)
          ? 155
          : /4-neon/i.test(id)
          ? 150
          : /4-carbon/i.test(id)
          ? 145
          : /^gemini-4/i.test(id)
          ? 140
          : /3\.8/.test(id)
          ? 120
          : /3\.7/.test(id)
          ? 116
          : /3\.6/.test(id)
          ? 113
          : /3\.5/.test(id)
          ? 110
          : /3\.1/.test(id)
          ? 105
          : /3/.test(id)
          ? 100
          : /2\.5/.test(id)
          ? 60
          : 20) + (/flash/i.test(id) ? 50 : 0) + (!/lite/i.test(id) ? 10 : 0);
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
    const body = await readJsonBody<AiProxyBody>(req, 12 * 1024 * 1024, res);
    if (res.writableEnded) return;
    const action =
      body?.action === 'image'
        ? 'image'
        : body?.action === 'ephemeral_token'
        ? 'ephemeral_token'
        : 'chat';
    const provider = String(body?.provider || (action === 'ephemeral_token' ? 'gemini' : 'openai')).toLowerCase();
    const clientApiKey = String(body?.apiKey || '').trim();
    const serverEnvKey = provider === 'gemini' ? String(process.env.GEMINI_API_KEY || '').trim() : '';
    let apiKey = clientApiKey;
    if (!apiKey && serverEnvKey) {
      const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
      if (!authSession?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required to use server AI quota' });
        return;
      }
      apiKey = serverEnvKey;
    }
    const rawModel = String(body?.model || '').trim().replace(/^models\//i, '');
    const model = rawModel || DEFAULT_PROVIDER_MODELS[provider] || 'gpt-4o-mini';
    const systemPrompt = String(body?.systemPrompt || '');
    const userPrompt = String(body?.userPrompt || '');

    if (action === 'ephemeral_token') {
      if (provider !== 'gemini') {
        sendJson(res, 400, { ok: false, error: 'Ephemeral tokens are only supported for provider "gemini"' });
        return;
      }
      if (!apiKey) {
        sendJson(res, 400, { ok: false, error: 'Missing apiKey or server GEMINI_API_KEY for ephemeral token' });
        return;
      }
      const expireTime = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();
      for (const apiVer of ['v1beta', 'v1alpha']) {
        try {
          const tokenResp = await fetch(
            `https://generativelanguage.googleapis.com/${apiVer}/auth_tokens`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
              body: JSON.stringify({
                uses: 1,
                expireTime,
                newSessionExpireTime,
              }),
              signal: AbortSignal.timeout(7000),
            }
          );
          const tj: any = await tokenResp.json().catch(() => null);
          if (tokenResp.ok && tj?.name) {
            sendJson(res, 200, { ok: true, token: tj.name, expireTime: tj.expireTime || expireTime });
            return;
          }
          if (tokenResp.status !== 404) {
            sendJson(res, tokenResp.status, {
              ok: false,
              error: tj?.error?.message || `Auth token HTTP ${tokenResp.status}`,
            });
            return;
          }
        } catch {
          // Try fallback version
        }
      }
      sendJson(res, 404, { ok: false, error: 'Ephemeral auth_tokens endpoint unavailable on this key' });
      return;
    }

    if (!apiKey || !userPrompt) {
      sendJson(res, 400, { ok: false, error: 'Missing apiKey or userPrompt' });
      return;
    }

    if (action === 'image') {
      const ratio = body?.imageAspectRatio || '9:16';
      const englishPrompt = await translatePromptToEnglishServer(userPrompt);
      const hasStylePrefix = /^\s*style:/i.test(englishPrompt);
      const styleNote = body?.imageStyle && !hasStylePrefix ? `Style: ${body.imageStyle}. ` : '';
      const fullPrompt = `${styleNote}${englishPrompt}. High-resolution visual artwork suited for ${ratio} aspect ratio.`;

      if (provider === 'gemini') {
        const imgStartedAt = Date.now();
        const TOTAL_IMAGE_BUDGET_MS = 23000;
        const customImgModels = /image|imagen/i.test(rawModel) ? [rawModel] : [];
        const genModels = Array.from(
          new Set([...customImgModels.filter((m) => !/imagen/i.test(m)), ...GEMINI_IMAGE_MODELS])
        );
        const predictModels = Array.from(
          new Set([...customImgModels.filter((m) => /imagen/i.test(m)), ...IMAGEN_PREDICT_MODELS])
        );

        let lastStatus = 400;
        let lastError = '';
        let tierQuotaZero = false;

        for (const imgModel of genModels) {
          const imgRemaining = TOTAL_IMAGE_BUDGET_MS - (Date.now() - imgStartedAt);
          if (imgRemaining < 2500) break;
          try {
            const supportsImageConfig = !/gemini-2\.0-flash-exp/i.test(imgModel);
            const upstream = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                imgModel
              )}:generateContent`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                body: JSON.stringify({
                  contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
                  generationConfig: {
                    responseModalities: ['IMAGE', 'TEXT'],
                    ...(supportsImageConfig ? { imageConfig: { aspectRatio: ratio } } : {}),
                  },
                }),
                signal: AbortSignal.timeout(Math.min(20000, imgRemaining)),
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
            const errMsg = json?.error?.message || `Gemini HTTP ${upstream.status}`;
            if (!upstream.ok) {
              lastStatus = upstream.status || lastStatus;
            } else if (lastStatus < 400) {
              lastStatus = 422;
            }
            lastError = upstream.ok ? 'Gemini returned no image data (possibly safety-filtered).' : errMsg;
            if (isAuthError(upstream.status, errMsg)) {
              sendJson(res, upstream.status, { ok: false, error: errMsg });
              return;
            }
            if (upstream.status === 429 && /limit:\s*0|free_tier|billing/i.test(errMsg)) {
              tierQuotaZero = true;
              break;
            }
          } catch (err: any) {
            if (!lastError && err?.message) lastError = err.message;
          }
        }

        if (!tierQuotaZero) {
          for (const imagenModel of predictModels) {
            const imgRemaining = TOTAL_IMAGE_BUDGET_MS - (Date.now() - imgStartedAt);
            if (imgRemaining < 2500) break;
            try {
              const imagenResp = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                  imagenModel
                )}:predict`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                  body: JSON.stringify({
                    instances: [{ prompt: fullPrompt }],
                    parameters: { sampleCount: 1, aspectRatio: ratio },
                  }),
                  signal: AbortSignal.timeout(Math.min(20000, imgRemaining)),
                }
              );
              const ij: any = await imagenResp.json().catch(() => null);
              const b64 = ij?.predictions?.[0]?.bytesBase64Encoded;
              if (imagenResp.ok && b64) {
                sendJson(res, 200, {
                  ok: true,
                  imageBase64: b64,
                  mimeType: ij?.predictions?.[0]?.mimeType || 'image/png',
                  model: imagenModel,
                });
                return;
              }
              const errMsg = ij?.error?.message || `Imagen HTTP ${imagenResp.status}`;
              if (!imagenResp.ok) {
                lastStatus = imagenResp.status || lastStatus;
              } else if (lastStatus < 400) {
                lastStatus = 422;
              }
              lastError = imagenResp.ok ? 'Imagen returned no image data (possibly safety-filtered).' : errMsg;
              if (isAuthError(imagenResp.status, errMsg)) {
                sendJson(res, imagenResp.status, { ok: false, error: errMsg });
                return;
              }
              if (imagenResp.status === 429 && /limit:\s*0|free_tier|billing/i.test(errMsg)) {
                break;
              }
            } catch (err: any) {
              if (!lastError && err?.message) lastError = err.message;
            }
          }
        }

        sendJson(res, lastStatus || 400, {
          ok: false,
          error: lastError || 'Gemini / Imagen image generation unavailable on this API tier.',
        });
        return;
      }

      if (provider === 'openai') {
        const openaiAttempts: Array<{ model: string; size: string; includeResponseFormat: boolean }> = [
          {
            model: 'gpt-image-1',
            size: ratio === '9:16' ? '1024x1536' : ratio === '16:9' ? '1536x1024' : '1024x1024',
            includeResponseFormat: false,
          },
          {
            model: 'dall-e-3',
            size: ratio === '9:16' ? '1024x1792' : ratio === '16:9' ? '1792x1024' : '1024x1024',
            includeResponseFormat: true,
          },
        ];

        let lastStatus = 400;
        let lastError = '';

        for (const cfg of openaiAttempts) {
          try {
            const oaiResp = await fetch('https://api.openai.com/v1/images/generations', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model: cfg.model,
                prompt: fullPrompt,
                n: 1,
                size: cfg.size,
                ...(cfg.includeResponseFormat ? { response_format: 'b64_json' } : {}),
              }),
              signal: AbortSignal.timeout(28000),
            });
            const oj: any = await oaiResp.json().catch(() => null);
            const b64 = oj?.data?.[0]?.b64_json;
            if (oaiResp.ok && b64) {
              sendJson(res, 200, { ok: true, imageBase64: b64, mimeType: 'image/png', model: cfg.model });
              return;
            }
            const imgUrl = oj?.data?.[0]?.url;
            if (oaiResp.ok && typeof imgUrl === 'string' && imgUrl) {
              const safeImgUrl = await validateExternalUrlAndDns(imgUrl);
              const imgParsed = new URL(safeImgUrl);
              if (
                imgParsed.hostname.toLowerCase().endsWith('.blob.core.windows.net') &&
                imgParsed.protocol === 'https:'
              ) {
                const dl = await fetch(imgParsed.href, {
                  redirect: 'error',
                  signal: AbortSignal.timeout(15000),
                });
                const MAX_OAI_IMAGE_BYTES = 20 * 1024 * 1024;
                const declaredLen = Number(dl.headers.get('content-length') || 0);
                if (dl.ok && (!Number.isFinite(declaredLen) || declaredLen <= MAX_OAI_IMAGE_BYTES)) {
                  const ab = await dl.arrayBuffer();
                  if (ab.byteLength > 0 && ab.byteLength <= MAX_OAI_IMAGE_BYTES) {
                    sendJson(res, 200, {
                      ok: true,
                      imageBase64: Buffer.from(ab).toString('base64'),
                      mimeType: dl.headers.get('content-type') || 'image/png',
                      model: cfg.model,
                    });
                    return;
                  }
                }
              }
            }
            const errMsg = oj?.error?.message || `OpenAI Image HTTP ${oaiResp.status}`;
            if (!oaiResp.ok) {
              lastStatus = oaiResp.status || lastStatus;
              lastError = errMsg;
            } else {
              lastStatus = lastStatus >= 400 ? 502 : lastStatus;
              lastError = 'OpenAI returned no valid downloadable image data.';
            }
            if (oaiResp.status === 401) {
              sendJson(res, 401, { ok: false, error: errMsg });
              return;
            }
          } catch (err: any) {
            if (!lastError && err?.message) lastError = err.message;
          }
        }

        sendJson(res, lastStatus || 400, {
          ok: false,
          error: lastError || 'OpenAI Image generation failed',
        });
        return;
      }

      sendJson(res, 400, { ok: false, error: `Image generation is not supported for ${provider}` });
      return;
    }

    if (provider === 'gemini') {
      const startModel = normalizeIncomingGeminiModel(rawModel, 'chat');
      const hintWorking = body?.workingModel ? normalizeIncomingGeminiModel(String(body.workingModel), 'chat') : '';
      const hintDiscovered = Array.isArray(body?.discoveredModels)
        ? body.discoveredModels
            .map((m) => normalizeIncomingGeminiModel(String(m || ''), 'chat'))
            .filter(Boolean)
        : [];
      const startedAt = Date.now();
      const TOTAL_BUDGET_MS = 22000;
      const tried = new Set<string>();
      let discovered: string[] = [...hintDiscovered];
      let primaryStatus = 500;
      let primaryError = '';
      let saw404 = false;
      let consecutiveTimeouts = 0;

      const remainingTimeout = (preferredMs: number): number => {
        const left = TOTAL_BUDGET_MS - (Date.now() - startedAt);
        return Math.max(2500, Math.min(preferredMs, left));
      };

      const tryGeminiCall = async (candidateModel: string, timeoutMs: number) => {
        const hasStructuredTurns = Array.isArray(body?.geminiContents) && body.geminiContents.length > 0;
        const hasTools = Array.isArray(body?.geminiTools) && body.geminiTools.length > 0;
        const requestBody: Record<string, any> = hasStructuredTurns
          ? {
              ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
              contents: body.geminiContents,
              ...(hasTools ? { tools: body.geminiTools } : {}),
              ...(body?.geminiToolConfig ? { toolConfig: body.geminiToolConfig } : {}),
              generationConfig: { temperature: 0.2 },
            }
          : {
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
              ...(hasTools ? { tools: body.geminiTools } : {}),
              ...(body?.geminiToolConfig ? { toolConfig: body.geminiToolConfig } : {}),
              generationConfig: { temperature: 0.25 },
            };
        const upstream = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            candidateModel
          )}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(requestBody),
            signal: AbortSignal.timeout(remainingTimeout(timeoutMs)),
          }
        );
        const json: any = await upstream.json().catch(() => null);
        return { upstream, json };
      };

      const attemptModel = async (
        candidateModel: string,
        timeoutMs: number
      ): Promise<'sent' | 'fatal' | 'continue'> => {
        if (!candidateModel || tried.has(candidateModel)) return 'continue';
        if (Date.now() - startedAt > TOTAL_BUDGET_MS || consecutiveTimeouts >= 2) return 'fatal';
        tried.add(candidateModel);
        try {
          let { upstream, json } = await tryGeminiCall(candidateModel, timeoutMs);
          if (
            upstream.status === 503 &&
            candidateModel === startModel &&
            TOTAL_BUDGET_MS - (Date.now() - startedAt) > 6500
          ) {
            await new Promise((r) => setTimeout(r, 550));
            ({ upstream, json } = await tryGeminiCall(candidateModel, timeoutMs));
          }
          consecutiveTimeouts = 0;
          if (upstream.ok) {
            const parts = json?.candidates?.[0]?.content?.parts;
            const nonThoughtText = Array.isArray(parts)
              ? parts
                  .filter((p: any) => p && !p.thought && typeof p.text === 'string')
                  .map((p: any) => p.text)
                  .join('\n')
                  .trim()
              : '';
            const text =
              nonThoughtText ||
              (Array.isArray(parts)
                ? parts
                    .filter((p: any) => p && typeof p.text === 'string')
                    .map((p: any) => p.text)
                    .join('\n')
                    .trim()
                : '') ||
              json?.candidates?.[0]?.content?.parts?.[0]?.text ||
              '';
            const functionCalls = Array.isArray(parts)
              ? parts
                  .filter((p: any) => p?.functionCall && typeof p.functionCall.name === 'string')
                  .map((p: any) => ({
                    tool: p.functionCall.name,
                    args: p.functionCall.args || {},
                  }))
              : [];
            sendJson(res, 200, {
              ok: true,
              text,
              ...(functionCalls.length > 0 ? { functionCalls, rawParts: parts } : {}),
              model: candidateModel,
              ...(discovered.length > 0 ? { discoveredModels: discovered } : {}),
            });
            return 'sent';
          }
          const errMsg = json?.error?.message || `Gemini HTTP ${upstream.status}`;
          if (!primaryError) {
            primaryStatus = upstream.status;
            primaryError = errMsg;
          }
          if (isAuthError(upstream.status, errMsg)) {
            sendJson(res, upstream.status, { ok: false, error: errMsg });
            return 'sent';
          }
          if (upstream.status === 404) saw404 = true;
          const isRetriableModelBadRequest =
            upstream.status === 400 && /model|not found|not supported|invalid/i.test(errMsg);
          if (
            upstream.status === 404 ||
            upstream.status === 429 ||
            upstream.status === 503 ||
            isRetriableModelBadRequest
          ) {
            return 'continue';
          }
          sendJson(res, upstream.status, { ok: false, error: errMsg });
          return 'sent';
        } catch (netErr: any) {
          const msg = netErr?.message || 'Gemini network error';
          if (!primaryError) primaryError = msg;
          if (/timed out|abort|timeout/i.test(msg)) {
            consecutiveTimeouts++;
          }
          return 'continue';
        }
      };

      // 1. Try requested model first (fast 5000ms probe timeout for unverified models, 12000ms if known working)
      const isVerifiedStart = startModel === hintWorking || hintDiscovered.includes(startModel);
      const firstStatus = await attemptModel(startModel, isVerifiedStart ? 12000 : 5000);
      if (firstStatus === 'sent') return;

      // 2. Immediately try hinted workingModel & hinted discoveredModels before touching dead preview IDs
      const priorityHints = Array.from(
        new Set([...(hintWorking ? [hintWorking] : []), ...hintDiscovered.slice(0, 3)])
      ).filter((m) => Boolean(m) && !tried.has(m));
      for (const m of priorityHints) {
        const st = await attemptModel(m, 10000);
        if (st === 'sent') return;
        if (st === 'fatal') break;
      }

      // 3. On first 404/timeout, immediately jump to live GET /v1beta/models discovery (4000ms timeout)
      if ((saw404 || consecutiveTimeouts > 0) && Date.now() - startedAt < TOTAL_BUDGET_MS) {
        const liveDiscovered = await discoverServerGeminiModels(apiKey);
        if (liveDiscovered.length > 0) {
          discovered = Array.from(new Set([...liveDiscovered, ...discovered]));
          for (const rescueModel of liveDiscovered.filter((m) => !tried.has(m)).slice(0, 3)) {
            const st = await attemptModel(rescueModel, 8000);
            if (st === 'sent') return;
            if (st === 'fatal') break;
          }
        }
      }

      // 4. Static cascade fallback with fast 5000ms per-candidate timeout
      for (const fallbackModel of GEMINI_MODEL_CASCADE) {
        const st = await attemptModel(fallbackModel, 5000);
        if (st === 'sent') return;
        if (st === 'fatal') break;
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

    let customBase = 'https://api.openai.com/v1';
    const rawBaseUrl = typeof body?.baseUrl === 'string' ? body.baseUrl.trim() : '';
    const isDefaultOpenAiBase =
      provider === 'openai' && rawBaseUrl.replace(/\/+$/, '').toLowerCase() === 'https://api.openai.com/v1';
    if (provider !== 'groq' && provider !== 'openrouter' && rawBaseUrl && !isDefaultOpenAiBase) {
      const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
      if (!authSession?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required for custom endpoints' });
        return;
      }
      customBase = await resolveAllowlistedAiChatBase(rawBaseUrl);
    }
    const base =
      provider === 'groq'
        ? 'https://api.groq.com/openai/v1'
        : provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1'
        : customBase;

    const upstream = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      redirect: 'error',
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
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'AI proxy error';
    const isValidationErr = /Custom API baseUrl|Invalid custom API/i.test(msg);
    if (isValidationErr) {
      sendJson(res, 400, { ok: false, error: msg });
      return;
    }
    handleApiError(res, err, 500, 'AI proxy error');
  }
}
