/**
 * Gemini Live API (WebSocket BidiGenerateContent) Client
 * Enables bidirectional streaming text chat & 16kHz PCM audio transcription
 * with optional backend Ephemeral Token minting or BYOK WebSocket keys.
 */

import { fetchCloudApi } from '../lib/apiBase';

export const GEMINI_LIVE_MODELS: string[] = [
  'gemini-4-live',
  'gemini-3.8-live',
  'gemini-3-flash-live',
  'gemini-transcribe-live-1',
  'gemini-4-live-translate',
  'gemini-2.5-flash-native-audio-preview-12-2025',
];

export function isGeminiLiveModel(rawModel?: string): boolean {
  const clean = String(rawModel || '').trim().replace(/^models\//i, '');
  if (!clean) return false;
  return /(?:-live(?:-|$)|^gemini-transcribe-live|^gemini-3\.5-live|native-audio)/i.test(clean);
}

export function normalizeLiveModelPath(modelId: string): string {
  const clean = String(modelId || '').trim().replace(/^models\//i, '');
  return `models/${clean || GEMINI_LIVE_MODELS[0]}`;
}

export function buildGeminiLiveWebSocketUrl(opts: {
  apiKey?: string;
  accessToken?: string;
}): string {
  const token = String(opts.accessToken || '').trim();
  if (token) {
    return `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
      token
    )}`;
  }
  const key = String(opts.apiKey || '').trim();
  return `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
    key
  )}`;
}

export function requiresAudioLiveModality(rawModel?: string): boolean {
  const clean = String(rawModel || '').trim().replace(/^models\//i, '');
  if (!clean) return true;
  if (/native-audio|gemini-4-live|gemini-3\.8-live|gemini-3-flash-live|live-translate/i.test(clean)) {
    return true;
  }
  return !/transcribe/i.test(clean) && isGeminiLiveModel(clean);
}

export function buildBidiSetupMessage(opts: {
  model: string;
  systemInstruction?: string;
  responseModalities?: Array<'TEXT' | 'AUDIO'>;
  enableAudioTranscription?: boolean;
}): Record<string, unknown> {
  const prefersAudio = requiresAudioLiveModality(opts.model);
  const modalities = opts.responseModalities || (prefersAudio ? ['AUDIO'] : ['TEXT']);
  const setup: Record<string, unknown> = {
    model: normalizeLiveModelPath(opts.model),
    generationConfig: {
      responseModalities: modalities,
      temperature: 0.2,
    },
  };
  if (modalities.includes('AUDIO')) {
    setup.outputAudioTranscription = {};
    setup.inputAudioTranscription = {};
  }
  if (opts.systemInstruction && opts.systemInstruction.trim()) {
    setup.systemInstruction = {
      parts: [{ text: opts.systemInstruction.trim() }],
    };
  }
  return { setup };
}

export function float32ToInt16PcmBase64(samples: Float32Array): string {
  const byteLen = samples.length * 2;
  const bytes = new Uint8Array(byteLen);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] || 0));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + step)));
  }
  return btoa(binary);
}

export function buildBidiRealtimePcmMessage(
  pcmBase64: string,
  sampleRateHz: number = 16000
): Record<string, unknown> {
  return {
    realtimeInput: {
      mediaChunks: [
        {
          mimeType: `audio/pcm;rate=${sampleRateHz}`,
          data: pcmBase64,
        },
      ],
    },
  };
}

export function buildBidiClientContentMessage(
  text: string,
  turnComplete: boolean = true
): Record<string, unknown> {
  return {
    clientContent: {
      turns: [
        {
          role: 'user',
          parts: [{ text }],
        },
      ],
      turnComplete,
    },
  };
}

export interface ParsedBidiServerEvent {
  setupComplete: boolean;
  textDelta: string;
  transcriptionDelta: string;
  inputTranscriptionDelta: string;
  outputTranscriptionDelta: string;
  generationComplete: boolean;
  turnComplete: boolean;
  errorMessage?: string;
}

export function parseBidiServerMessage(rawData: unknown): ParsedBidiServerEvent {
  let obj: any = rawData;
  if (typeof rawData === 'string') {
    try {
      obj = JSON.parse(rawData);
    } catch {
      return {
        setupComplete: false,
        textDelta: '',
        transcriptionDelta: '',
        inputTranscriptionDelta: '',
        outputTranscriptionDelta: '',
        generationComplete: false,
        turnComplete: false,
      };
    }
  }
  if (!obj || typeof obj !== 'object') {
    return {
      setupComplete: false,
      textDelta: '',
      transcriptionDelta: '',
      inputTranscriptionDelta: '',
      outputTranscriptionDelta: '',
      generationComplete: false,
      turnComplete: false,
    };
  }
  if (obj.error?.message) {
    return {
      setupComplete: false,
      textDelta: '',
      transcriptionDelta: '',
      inputTranscriptionDelta: '',
      outputTranscriptionDelta: '',
      generationComplete: true,
      turnComplete: true,
      errorMessage: String(obj.error.message),
    };
  }
  const setupComplete =
    obj.setupComplete !== undefined && obj.setupComplete !== null && obj.setupComplete !== false;
  const sc = obj.serverContent || {};
  const parts: any[] = Array.isArray(sc.modelTurn?.parts) ? sc.modelTurn.parts : [];
  const textDelta = parts
    .filter((p) => typeof p?.text === 'string' && !p?.thought)
    .map((p) => String(p.text))
    .join('');
  const outTx = typeof sc.outputTranscription?.text === 'string' ? sc.outputTranscription.text : '';
  const inTx = typeof sc.inputTranscription?.text === 'string' ? sc.inputTranscription.text : '';
  const generationComplete = Boolean(sc.generationComplete);
  const turnComplete = Boolean(sc.turnComplete);
  return {
    setupComplete,
    textDelta,
    transcriptionDelta: outTx || inTx,
    inputTranscriptionDelta: inTx,
    outputTranscriptionDelta: outTx,
    generationComplete,
    turnComplete,
  };
}

export interface LiveWebSocketLike {
  readyState: number;
  onopen: ((ev: any) => void) | null;
  onmessage: ((ev: { data: any }) => void) | null;
  onerror: ((ev: any) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
}

export type LiveWebSocketFactory = (url: string) => LiveWebSocketLike;

const liveModelsCache = new Map<string, string[]>();

export async function discoverLiveBidiModels(apiKey: string): Promise<string[]> {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) return [];
  const cached = liveModelsCache.get(cleanKey);
  if (cached) return cached;
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!resp.ok) return [];
    const data: any = await resp.json().catch(() => null);
    if (!Array.isArray(data?.models)) return [];
    const ids: string[] = [];
    for (const m of data.models) {
      const id = String(m?.name || '').trim().replace(/^models\//i, '');
      const methods: string[] = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (!id) continue;
      if (methods.includes('bidiGenerateContent') || isGeminiLiveModel(id)) {
        ids.push(id);
      }
    }
    const score = (id: string) =>
      /gemini-4-live(?:$|[-_])/i.test(id)
        ? 0
        : /gemini-3\.8-live/i.test(id)
        ? 1
        : /gemini-3-flash-live/i.test(id)
        ? 2
        : /transcribe-live/i.test(id)
        ? 3
        : /native-audio/i.test(id)
        ? 5
        : 10;
    const sorted = Array.from(new Set(ids)).sort((a, b) => score(a) - score(b));
    if (sorted.length > 0) liveModelsCache.set(cleanKey, sorted);
    return sorted;
  } catch {
    return [];
  }
}

export async function fetchLiveEphemeralToken(apiKey?: string): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const resp = await fetchCloudApi('/api/ai-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'ephemeral_token',
        ...(apiKey ? { apiKey } : {}),
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const j: any = await resp.json().catch(() => null);
    if (j?.ok && typeof j.token === 'string' && j.token.trim()) {
      return j.token.trim();
    }
    return null;
  } catch {
    return null;
  }
}

async function decodeWsPayloadText(data: unknown): Promise<string> {
  if (typeof data === 'string') return data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    return await data.text();
  }
  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(data));
  }
  if (ArrayBuffer.isView(data)) {
    return new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return String(data ?? '');
}

export interface LiveTurnResult {
  ok: boolean;
  text: string;
  model: string;
  inputTranscription?: string;
  outputTranscription?: string;
  error?: string;
}

export async function runGeminiLiveTurn(opts: {
  apiKey?: string;
  accessToken?: string;
  model: string;
  systemInstruction?: string;
  userPrompt: string;
  pcm16kChunk?: Float32Array;
  responseModalities?: Array<'TEXT' | 'AUDIO'>;
  timeoutMs?: number;
  signal?: AbortSignal;
  webSocketFactory?: LiveWebSocketFactory;
}): Promise<LiveTurnResult> {
  if (opts.signal?.aborted) {
    return { ok: false, text: '', model: opts.model, error: 'CANCELLED_BY_USER' };
  }
  const WsCtor =
    opts.webSocketFactory ||
    (typeof WebSocket !== 'undefined' ? (url: string) => new WebSocket(url) as unknown as LiveWebSocketLike : null);

  if (!WsCtor) {
    return {
      ok: false,
      text: '',
      model: opts.model,
      error: 'Trình duyệt hoặc môi trường hiện tại chưa hỗ trợ WebSocket Live API.',
    };
  }

  const wsUrl = buildGeminiLiveWebSocketUrl({
    apiKey: opts.apiKey,
    accessToken: opts.accessToken,
  });
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(5000, opts.timeoutMs as number) : 28000;

  return await new Promise((resolve) => {
    let settled = false;
    let setupSent = false;
    let promptSent = false;
    let nudgeSent = false;
    let textBuffer = '';
    let outTxBuffer = '';
    let inTxBuffer = '';
    let ws: LiveWebSocketLike | null = null;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    let nudgeTimer: ReturnType<typeof setTimeout> | null = null;

    const clearGraceTimer = () => {
      if (graceTimer !== null) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
    };

    const clearNudgeTimer = () => {
      if (nudgeTimer !== null) {
        clearTimeout(nudgeTimer);
        nudgeTimer = null;
      }
    };

    const onAbort = () => {
      finish({ ok: false, text: '', model: opts.model, error: 'CANCELLED_BY_USER' });
    };
    if (opts.signal) {
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    const collectBestText = () => (textBuffer.trim() || outTxBuffer.trim() || inTxBuffer.trim());

    const finish = (res: LiveTurnResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearGraceTimer();
      clearNudgeTimer();
      if (opts.signal) {
        opts.signal.removeEventListener('abort', onAbort);
      }
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          if (ws.readyState === 0 || ws.readyState === 1) ws.close(1000, 'done');
        } catch {
          // Ignore close cleanup errors
        }
      }
      resolve({
        ...res,
        ...(inTxBuffer.trim() ? { inputTranscription: inTxBuffer.trim() } : {}),
        ...(outTxBuffer.trim() ? { outputTranscription: outTxBuffer.trim() } : {}),
      });
    };

    const timer = setTimeout(() => {
      const accumulated = collectBestText();
      if (accumulated) {
        finish({ ok: true, text: accumulated, model: opts.model });
      } else {
        finish({
          ok: false,
          text: '',
          model: opts.model,
          error: `Live WebSocket timeout (${Math.round(timeoutMs / 1000)}s) cho ${opts.model}`,
        });
      }
    }, timeoutMs);

    try {
      ws = WsCtor(wsUrl);
    } catch (err: any) {
      finish({
        ok: false,
        text: '',
        model: opts.model,
        error: err?.message || 'Không thể khởi tạo WebSocket tới Gemini Live API.',
      });
      return;
    }

    const sendUserInput = async () => {
      if (settled || promptSent || !ws || ws.readyState !== 1) return;
      promptSent = true;
      try {
        if (opts.pcm16kChunk && opts.pcm16kChunk.length > 0) {
          const CHUNK_SAMPLES = 8000; // 0.5s 16kHz PCM slice per WebSocket frame
          const paceMs = opts.webSocketFactory ? 0 : 12;
          for (let i = 0; i < opts.pcm16kChunk.length; i += CHUNK_SAMPLES) {
            if (settled || !ws || ws.readyState !== 1) return;
            const slice = opts.pcm16kChunk.subarray(i, Math.min(opts.pcm16kChunk.length, i + CHUNK_SAMPLES));
            ws.send(JSON.stringify(buildBidiRealtimePcmMessage(float32ToInt16PcmBase64(slice), 16000)));
            if (paceMs > 0 && i + CHUNK_SAMPLES < opts.pcm16kChunk.length) {
              await new Promise((r) => setTimeout(r, paceMs));
            }
          }
          if (settled || !ws || ws.readyState !== 1) return;
          ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          if (paceMs > 0) {
            await new Promise((r) => setTimeout(r, 60));
          }
          if (settled || !ws || ws.readyState !== 1) return;
          // Avoid immediate barge-in right behind audioStreamEnd on live sockets; nudge after 2s if response stays silent
          if (opts.webSocketFactory) {
            ws.send(JSON.stringify(buildBidiClientContentMessage(opts.userPrompt, true)));
          } else {
            clearNudgeTimer();
            nudgeTimer = setTimeout(() => {
              if (settled || nudgeSent || !ws || ws.readyState !== 1) return;
              if (!textBuffer.trim() && !outTxBuffer.trim()) {
                nudgeSent = true;
                try {
                  ws.send(JSON.stringify(buildBidiClientContentMessage(opts.userPrompt, true)));
                } catch {
                  // Ignore send error on closing socket
                }
              }
            }, 2000);
          }
          return;
        }
        ws.send(JSON.stringify(buildBidiClientContentMessage(opts.userPrompt, true)));
      } catch (err: any) {
        finish({
          ok: false,
          text: '',
          model: opts.model,
          error: err?.message || 'Lỗi gửi dữ liệu tới Gemini Live WebSocket.',
        });
      }
    };

    ws.onopen = () => {
      if (settled || !ws || setupSent || ws.readyState !== 1) return;
      setupSent = true;
      const setupPayload = buildBidiSetupMessage({
        model: opts.model,
        systemInstruction: opts.systemInstruction,
        responseModalities: opts.responseModalities,
        enableAudioTranscription: Boolean(opts.pcm16kChunk),
      });
      try {
        ws.send(JSON.stringify(setupPayload));
      } catch (err: any) {
        finish({
          ok: false,
          text: '',
          model: opts.model,
          error: err?.message || 'Không thể gửi cấu hình Gemini Live WebSocket.',
        });
      }
    };

    let messageQueue: Promise<void> = Promise.resolve();
    ws.onmessage = (ev) => {
      if (settled) return;
      const payload = ev.data;
      messageQueue = messageQueue.then(async () => {
        if (settled) return;
        try {
          const raw = await decodeWsPayloadText(payload);
          if (settled) return;
          const parsed = parseBidiServerMessage(raw);
          if (parsed.errorMessage) {
            finish({ ok: false, text: '', model: opts.model, error: parsed.errorMessage });
            return;
          }
          if (parsed.textDelta) {
            textBuffer += parsed.textDelta;
            clearGraceTimer();
            clearNudgeTimer();
          }
          if (parsed.outputTranscriptionDelta) {
            outTxBuffer += parsed.outputTranscriptionDelta;
            clearGraceTimer();
            clearNudgeTimer();
          }
          if (parsed.inputTranscriptionDelta) {
            inTxBuffer += parsed.inputTranscriptionDelta;
            if (graceTimer !== null) {
              clearGraceTimer();
              graceTimer = setTimeout(() => {
                const best = collectBestText();
                if (best) {
                  finish({ ok: true, text: best, model: opts.model });
                }
              }, 900);
            }
          }
          if (parsed.setupComplete) {
            void sendUserInput();
          }
          const primaryModelOut = textBuffer.trim() || outTxBuffer.trim();
          if (parsed.turnComplete) {
            if (primaryModelOut) {
              finish({ ok: true, text: primaryModelOut, model: opts.model });
            } else if (inTxBuffer.trim()) {
              // Audio ASR transcript arrived; allow 1.4s for optional spoken outputTranscription, else resolve with inputTranscription
              clearGraceTimer();
              graceTimer = setTimeout(() => {
                const best = collectBestText();
                if (best) {
                  finish({ ok: true, text: best, model: opts.model });
                }
              }, 1400);
            } else if (!nudgeSent && opts.pcm16kChunk && opts.userPrompt && ws && ws.readyState === 1) {
              nudgeSent = true;
              clearNudgeTimer();
              ws.send(JSON.stringify(buildBidiClientContentMessage(opts.userPrompt, true)));
            }
          } else if (parsed.generationComplete && (primaryModelOut || inTxBuffer.trim())) {
            clearGraceTimer();
            graceTimer = setTimeout(() => {
              const best = collectBestText();
              if (best) {
                finish({ ok: true, text: best, model: opts.model });
              }
            }, 600);
          }
        } catch (err: any) {
          finish({
            ok: false,
            text: '',
            model: opts.model,
            error: err?.message || 'Lỗi giải mã phản hồi Gemini Live WebSocket.',
          });
        }
      });
    };

    ws.onerror = () => {
      finish({
        ok: false,
        text: '',
        model: opts.model,
        error: `Lỗi kết nối WebSocket Gemini Live API (${opts.model}).`,
      });
    };

    ws.onclose = async (ev) => {
      try {
        await messageQueue;
      } catch {
        // Ignore queued decode error after close
      }
      const accumulated = collectBestText();
      if (accumulated) {
        finish({ ok: true, text: accumulated, model: opts.model });
        return;
      }
      const reason = ev?.reason ? `: ${ev.reason}` : '';
      const codeInfo = ev?.code && ev.code !== 1000 ? ` (WebSocket code ${ev.code}${reason})` : reason;
      finish({
        ok: false,
        text: '',
        model: opts.model,
        error: `WebSocket đóng kết nối trước khi có phản hồi${codeInfo}`,
      });
    };
  });
}

export async function runGeminiLiveWithCascade(opts: {
  apiKey?: string;
  primaryModel?: string;
  systemInstruction?: string;
  userPrompt: string;
  pcm16kChunk?: Float32Array;
  timeoutMs?: number;
  signal?: AbortSignal;
  webSocketFactory?: LiveWebSocketFactory;
}): Promise<LiveTurnResult> {
  if (opts.signal?.aborted) {
    return { ok: false, text: '', model: opts.primaryModel || GEMINI_LIVE_MODELS[0], error: 'CANCELLED_BY_USER' };
  }
  const cleanKey = String(opts.apiKey || '').trim();
  let ephemeralToken = await fetchLiveEphemeralToken(cleanKey || undefined);
  if (opts.signal?.aborted) {
    return { ok: false, text: '', model: opts.primaryModel || GEMINI_LIVE_MODELS[0], error: 'CANCELLED_BY_USER' };
  }
  if (!cleanKey && !ephemeralToken) {
    return { ok: false, text: '', model: opts.primaryModel || GEMINI_LIVE_MODELS[0], error: 'Chưa có Gemini API Key hoặc Ephemeral Token.' };
  }

  const acquireAttemptToken = async (isFirstAttempt: boolean): Promise<string | undefined> => {
    if (isFirstAttempt && ephemeralToken) {
      const first = ephemeralToken;
      ephemeralToken = null;
      return first;
    }
    if (cleanKey) return undefined;
    const fresh = await fetchLiveEphemeralToken(undefined);
    return fresh || undefined;
  };

  const discovered = cleanKey ? await discoverLiveBidiModels(cleanKey) : [];
  const rawPrimary = String(opts.primaryModel || '').trim().replace(/^models\//i, '');
  const candidates = Array.from(
    new Set([
      ...(rawPrimary && isGeminiLiveModel(rawPrimary) ? [rawPrimary] : []),
      ...discovered,
      ...GEMINI_LIVE_MODELS,
    ])
  );

  let lastError = 'Không thể kết nối Gemini Live WebSocket.';
  let socketAttemptIndex = 0;
  for (const candidate of candidates) {
    if (opts.signal?.aborted) {
      return { ok: false, text: '', model: candidate, error: 'CANCELLED_BY_USER' };
    }
    const prefersAudio = requiresAudioLiveModality(candidate);
    const primaryModality: Array<'TEXT' | 'AUDIO'> = prefersAudio ? ['AUDIO'] : ['TEXT'];
    const attemptToken = await acquireAttemptToken(socketAttemptIndex === 0);
    socketAttemptIndex += 1;
    if (!cleanKey && !attemptToken) continue;
    const attempt = await runGeminiLiveTurn({
      apiKey: cleanKey,
      accessToken: attemptToken,
      model: candidate,
      systemInstruction: opts.systemInstruction,
      userPrompt: opts.userPrompt,
      pcm16kChunk: opts.pcm16kChunk,
      responseModalities: primaryModality,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      webSocketFactory: opts.webSocketFactory,
    });
    if (opts.signal?.aborted) {
      return { ok: false, text: '', model: candidate, error: 'CANCELLED_BY_USER' };
    }
    if (attempt.ok && attempt.text) {
      return attempt;
    }
    // Retry the exact same model with the alternate modality on non-404/non-auth/non-timeout rejection before falling back to lower models
    const isHardOrTimeout = /not\s*found|unknown model|404|invalid.*api[_ ]?key|unauthorized|permission|quá thời gian|timeout|cancelled/i.test(
      attempt.error || ''
    );
    let latestErr = attempt.error;
    if (!isHardOrTimeout) {
      const altModality: Array<'TEXT' | 'AUDIO'> = prefersAudio ? ['TEXT'] : ['AUDIO'];
      const altToken = await acquireAttemptToken(false);
      if (cleanKey || altToken) {
        const altAttempt = await runGeminiLiveTurn({
          apiKey: cleanKey,
          accessToken: altToken,
        model: candidate,
        systemInstruction: opts.systemInstruction,
        userPrompt: opts.userPrompt,
        pcm16kChunk: opts.pcm16kChunk,
        responseModalities: altModality,
        timeoutMs: opts.timeoutMs,
        signal: opts.signal,
        webSocketFactory: opts.webSocketFactory,
      });
      if (altAttempt.ok && altAttempt.text) {
        return altAttempt;
      }
      if (altAttempt.error) latestErr = altAttempt.error;
      }
    }
    if (latestErr) lastError = `${candidate}: ${latestErr}`;
  }

  return { ok: false, text: '', model: candidates[0] || GEMINI_LIVE_MODELS[0], error: lastError };
}
