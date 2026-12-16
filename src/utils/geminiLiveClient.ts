/**
 * Gemini Live API (WebSocket BidiGenerateContent) Client
 * Enables bidirectional streaming text chat & 16kHz PCM audio transcription
 * with optional backend Ephemeral Token minting or BYOK WebSocket keys.
 */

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

export function buildBidiSetupMessage(opts: {
  model: string;
  systemInstruction?: string;
  responseModalities?: Array<'TEXT' | 'AUDIO'>;
  enableAudioTranscription?: boolean;
}): Record<string, unknown> {
  const isNativeAudioOnly = /native-audio/i.test(opts.model);
  const modalities = opts.responseModalities || (isNativeAudioOnly ? ['AUDIO'] : ['TEXT']);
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
      generationComplete: false,
      turnComplete: false,
    };
  }
  if (obj.error?.message) {
    return {
      setupComplete: false,
      textDelta: '',
      transcriptionDelta: '',
      generationComplete: true,
      turnComplete: true,
      errorMessage: String(obj.error.message),
    };
  }
  const setupComplete = Boolean(obj.setupComplete !== undefined);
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
    const resp = await fetch('/api/ai-proxy', {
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
}): Promise<{ ok: boolean; text: string; model: string; error?: string }> {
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
  const timeoutMs = Math.max(5000, opts.timeoutMs ?? 28000);

  return await new Promise((resolve) => {
    let settled = false;
    let setupSent = false;
    let promptSent = false;
    let textBuffer = '';
    let txBuffer = '';
    let ws: LiveWebSocketLike | null = null;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;

    const clearGraceTimer = () => {
      if (graceTimer !== null) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
    };

    const onAbort = () => {
      finish({ ok: false, text: '', model: opts.model, error: 'CANCELLED_BY_USER' });
    };
    if (opts.signal) {
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    const finish = (res: { ok: boolean; text: string; model: string; error?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearGraceTimer();
      if (opts.signal) {
        opts.signal.removeEventListener('abort', onAbort);
      }
      try {
        if (ws && ws.readyState === 1) ws.close(1000, 'done');
      } catch {
        // Ignore close cleanup errors
      }
      resolve(res);
    };

    const timer = setTimeout(() => {
      const accumulated = (textBuffer || txBuffer).trim();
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

    const sendUserInput = () => {
      if (promptSent || !ws) return;
      promptSent = true;
      if (opts.pcm16kChunk && opts.pcm16kChunk.length > 0) {
        const CHUNK_SAMPLES = 8000; // 0.5s 16kHz PCM slice per WebSocket frame
        for (let i = 0; i < opts.pcm16kChunk.length; i += CHUNK_SAMPLES) {
          const slice = opts.pcm16kChunk.subarray(i, Math.min(opts.pcm16kChunk.length, i + CHUNK_SAMPLES));
          ws.send(JSON.stringify(buildBidiRealtimePcmMessage(float32ToInt16PcmBase64(slice), 16000)));
        }
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      }
      ws.send(JSON.stringify(buildBidiClientContentMessage(opts.userPrompt, true)));
    };

    ws.onopen = () => {
      if (!ws || setupSent) return;
      setupSent = true;
      const setupPayload = buildBidiSetupMessage({
        model: opts.model,
        systemInstruction: opts.systemInstruction,
        responseModalities: opts.responseModalities,
        enableAudioTranscription: Boolean(opts.pcm16kChunk),
      });
      ws.send(JSON.stringify(setupPayload));
    };

    ws.onmessage = (ev) => {
      void (async () => {
        const raw = await decodeWsPayloadText(ev.data);
        const parsed = parseBidiServerMessage(raw);
        if (parsed.errorMessage) {
          finish({ ok: false, text: '', model: opts.model, error: parsed.errorMessage });
          return;
        }
        if (parsed.textDelta) {
          textBuffer += parsed.textDelta;
          clearGraceTimer();
        }
        if (parsed.transcriptionDelta) {
          txBuffer += parsed.transcriptionDelta;
          clearGraceTimer();
        }
        if (parsed.setupComplete) {
          sendUserInput();
        }
        const bufferedOut = (textBuffer.trim() || txBuffer.trim());
        if (parsed.turnComplete) {
          if (bufferedOut) {
            finish({ ok: true, text: bufferedOut, model: opts.model });
          } else {
            // Native-audio sessions sometimes emit an empty turn boundary right before trailing outputTranscription frames arrive
            clearGraceTimer();
            graceTimer = setTimeout(() => {
              const delayedOut = (textBuffer.trim() || txBuffer.trim());
              if (delayedOut) {
                finish({ ok: true, text: delayedOut, model: opts.model });
              } else {
                finish({ ok: false, text: '', model: opts.model, error: 'Live API trả về phản hồi rỗng.' });
              }
            }, 350);
          }
        } else if (parsed.generationComplete && bufferedOut) {
          clearGraceTimer();
          graceTimer = setTimeout(() => {
            const delayedOut = (textBuffer.trim() || txBuffer.trim());
            if (delayedOut) {
              finish({ ok: true, text: delayedOut, model: opts.model });
            }
          }, 450);
        }
      })();
    };

    ws.onerror = () => {
      finish({
        ok: false,
        text: '',
        model: opts.model,
        error: `Lỗi kết nối WebSocket Gemini Live API (${opts.model}).`,
      });
    };

    ws.onclose = (ev) => {
      const accumulated = (textBuffer || txBuffer).trim();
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
}): Promise<{ ok: boolean; text: string; model: string; error?: string }> {
  if (opts.signal?.aborted) {
    return { ok: false, text: '', model: opts.primaryModel || GEMINI_LIVE_MODELS[0], error: 'CANCELLED_BY_USER' };
  }
  const cleanKey = String(opts.apiKey || '').trim();
  const ephemeralToken = await fetchLiveEphemeralToken(cleanKey || undefined);
  if (opts.signal?.aborted) {
    return { ok: false, text: '', model: opts.primaryModel || GEMINI_LIVE_MODELS[0], error: 'CANCELLED_BY_USER' };
  }
  if (!cleanKey && !ephemeralToken) {
    return { ok: false, text: '', model: opts.primaryModel || GEMINI_LIVE_MODELS[0], error: 'Chưa có Gemini API Key hoặc Ephemeral Token.' };
  }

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
  for (const candidate of candidates) {
    if (opts.signal?.aborted) {
      return { ok: false, text: '', model: candidate, error: 'CANCELLED_BY_USER' };
    }
    const isNativeAudio = /native-audio/i.test(candidate);
    const attempt = await runGeminiLiveTurn({
      apiKey: cleanKey,
      accessToken: ephemeralToken || undefined,
      model: candidate,
      systemInstruction: opts.systemInstruction,
      userPrompt: opts.userPrompt,
      pcm16kChunk: opts.pcm16kChunk,
      responseModalities: isNativeAudio ? ['AUDIO'] : ['TEXT'],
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
    // If TEXT modality was rejected by a live model, retry once with AUDIO + transcription
    if (!isNativeAudio && /modality|audio|unsupported|invalid argument/i.test(attempt.error || '')) {
      const audioModalityAttempt = await runGeminiLiveTurn({
        apiKey: cleanKey,
        accessToken: ephemeralToken || undefined,
        model: candidate,
        systemInstruction: opts.systemInstruction,
        userPrompt: opts.userPrompt,
        pcm16kChunk: opts.pcm16kChunk,
        responseModalities: ['AUDIO'],
        timeoutMs: opts.timeoutMs,
        signal: opts.signal,
        webSocketFactory: opts.webSocketFactory,
      });
      if (audioModalityAttempt.ok && audioModalityAttempt.text) {
        return audioModalityAttempt;
      }
    }
    if (attempt.error) lastError = `${candidate}: ${attempt.error}`;
  }

  return { ok: false, text: '', model: candidates[0] || GEMINI_LIVE_MODELS[0], error: lastError };
}
