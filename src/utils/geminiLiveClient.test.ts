import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GEMINI_LIVE_MODELS,
  isGeminiLiveModel,
  buildGeminiLiveWebSocketUrl,
  buildBidiSetupMessage,
  float32ToInt16PcmBase64,
  buildBidiRealtimePcmMessage,
  buildBidiClientContentMessage,
  parseBidiServerMessage,
  runGeminiLiveTurn,
  type LiveWebSocketLike,
} from './geminiLiveClient';

test('geminiLiveClient protocol builders handle BYOK key, Ephemeral Token URL, PCM encoding & modalities', () => {
  assert.ok(GEMINI_LIVE_MODELS.includes('gemini-4-live'));
  assert.ok(GEMINI_LIVE_MODELS.includes('gemini-3-flash-live'));
  assert.equal(isGeminiLiveModel('gemini-4-live'), true);
  assert.equal(isGeminiLiveModel('gemini-transcribe-live-1'), true);
  assert.equal(isGeminiLiveModel('gemini-2.5-flash-native-audio-preview-12-2025'), true);
  assert.equal(isGeminiLiveModel('gemini-3.1-flash-lite'), false);

  const keyUrl = buildGeminiLiveWebSocketUrl({ apiKey: 'AIzaTestLiveKey' });
  assert.match(keyUrl, /BidiGenerateContent\?key=AIzaTestLiveKey/);

  const tokenUrl = buildGeminiLiveWebSocketUrl({ accessToken: 'auth_tokens/ephemeral123' });
  assert.match(tokenUrl, /BidiGenerateContentConstrained\?access_token=auth_tokens%2Fephemeral123/);

  const textSetup = buildBidiSetupMessage({
    model: 'gemini-4-live',
    systemInstruction: 'Be concise.',
  }) as any;
  assert.equal(textSetup.setup.model, 'models/gemini-4-live');
  assert.deepEqual(textSetup.setup.generationConfig.responseModalities, ['AUDIO']);
  assert.ok(textSetup.setup.outputAudioTranscription);

  const transcribeSetup = buildBidiSetupMessage({
    model: 'gemini-transcribe-live-1',
  }) as any;
  assert.deepEqual(transcribeSetup.setup.generationConfig.responseModalities, ['TEXT']);

  const nativeAudioSetup = buildBidiSetupMessage({
    model: 'gemini-2.5-flash-native-audio-preview-12-2025',
  }) as any;
  assert.deepEqual(nativeAudioSetup.setup.generationConfig.responseModalities, ['AUDIO']);
  assert.ok(nativeAudioSetup.setup.outputAudioTranscription);

  const pcm = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const b64 = float32ToInt16PcmBase64(pcm);
  assert.equal(Buffer.from(b64, 'base64').byteLength, 10);

  const mediaMsg = buildBidiRealtimePcmMessage(b64, 16000) as any;
  assert.equal(mediaMsg.realtimeInput.mediaChunks[0].mimeType, 'audio/pcm;rate=16000');

  const clientMsg = buildBidiClientContentMessage('Hello Live', true) as any;
  assert.equal(clientMsg.clientContent.turnComplete, true);
  assert.equal(clientMsg.clientContent.endOfTurn, undefined);
  assert.equal(clientMsg.clientContent.turns[0].parts[0].text, 'Hello Live');
});

test('parseBidiServerMessage & runGeminiLiveTurn stream WebSocket setup, PCM chunks, and output transcription', async () => {
  const parsedTurn = parseBidiServerMessage(
    JSON.stringify({
      serverContent: {
        modelTurn: { parts: [{ text: 'Xin chào Live' }] },
        turnComplete: true,
      },
    })
  );
  assert.equal(parsedTurn.textDelta, 'Xin chào Live');
  assert.equal(parsedTurn.turnComplete, true);

  const sentPayloads: any[] = [];
  const fakeFactory = (url: string): LiveWebSocketLike => {
    assert.match(url, /key=AQ\.FakeLiveKey/);
    const sock: LiveWebSocketLike = {
      readyState: 1,
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      send(raw: string) {
        const msg = JSON.parse(raw);
        sentPayloads.push(msg);
        if (msg.setup) {
          queueMicrotask(() => {
            sock.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
          });
        } else if (msg.clientContent?.turnComplete) {
          queueMicrotask(() => {
            sock.onmessage?.({
              data: JSON.stringify({
                serverContent: {
                  outputTranscription: { text: '[{"startTime":0.1,"duration":1.5,"text":"Live OK"}]' },
                  turnComplete: true,
                },
              }),
            });
          });
        }
      },
      close() {
        sock.readyState = 3;
      },
    };
    queueMicrotask(() => sock.onopen?.({}));
    return sock;
  };

  const pcm = new Float32Array(1600);
  const res = await runGeminiLiveTurn({
    apiKey: 'AQ.FakeLiveKey',
    model: 'gemini-4-live',
    userPrompt: 'Transcribe audio',
    pcm16kChunk: pcm,
    webSocketFactory: fakeFactory,
  });
  assert.equal(res.ok, true);
  assert.equal(res.model, 'gemini-4-live');
  assert.match(res.text, /Live OK/);
  assert.ok(sentPayloads.some((p) => p.setup));
  assert.ok(sentPayloads.some((p) => p.realtimeInput?.mediaChunks?.[0]?.mimeType === 'audio/pcm;rate=16000'));
  assert.ok(sentPayloads.some((p) => p.realtimeInput?.audioStreamEnd === true));
  assert.ok(sentPayloads.some((p) => p.clientContent?.turnComplete === true));
});

test('runGeminiLiveTurn waits cleanly past generationComplete until delayed outputTranscription + turnComplete', async () => {
  const fakeFactory = (): LiveWebSocketLike => {
    const sock: LiveWebSocketLike = {
      readyState: 1,
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      send(raw: string) {
        const msg = JSON.parse(raw);
        if (msg.setup) {
          queueMicrotask(() => {
            sock.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
          });
        } else if (msg.clientContent?.turnComplete) {
          queueMicrotask(() => {
            // Native audio sends generationComplete BEFORE trailing outputTranscription arrives
            sock.onmessage?.({ data: JSON.stringify({ serverContent: { generationComplete: true } }) });
            setTimeout(() => {
              sock.onmessage?.({
                data: JSON.stringify({
                  serverContent: {
                    outputTranscription: { text: 'Phản hồi Live OK' },
                    turnComplete: true,
                  },
                }),
              });
            }, 15);
          });
        }
      },
      close() {
        sock.readyState = 3;
      },
    };
    queueMicrotask(() => sock.onopen?.({}));
    return sock;
  };

  const res = await runGeminiLiveTurn({
    apiKey: 'AQ.FakeLiveKey',
    model: 'gemini-2.5-flash-native-audio-preview-12-2025',
    userPrompt: 'Ping',
    webSocketFactory: fakeFactory,
  });
  assert.equal(res.ok, true);
  assert.equal(res.text, 'Phản hồi Live OK');
});

test('runGeminiLiveTurn ignores premature empty VAD turnComplete & preserves inputTranscription fallback', async () => {
  const fakeFactory = (): LiveWebSocketLike => {
    let seenAudioEnd = false;
    const sock: LiveWebSocketLike = {
      readyState: 1,
      onopen: null,
      onmessage: null,
      onerror: null,
      onclose: null,
      send(raw: string) {
        const msg = JSON.parse(raw);
        if (msg.setup) {
          queueMicrotask(() => {
            sock.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
          });
        } else if (msg.realtimeInput?.audioStreamEnd && !seenAudioEnd) {
          seenAudioEnd = true;
          queueMicrotask(() => {
            // Simulate empty VAD turnComplete first before real ASR & model output arrive
            sock.onmessage?.({ data: JSON.stringify({ serverContent: { turnComplete: true } }) });
            setTimeout(() => {
              sock.onmessage?.({
                data: JSON.stringify({
                  serverContent: {
                    inputTranscription: { text: 'Mẹ mua gì thế ạ' },
                    outputTranscription: { text: '[{"startTime":0,"duration":2,"text":"Mẹ mua gì thế ạ"}]' },
                    turnComplete: true,
                  },
                }),
              });
            }, 30);
          });
        }
      },
      close() {
        sock.readyState = 3;
      },
    };
    queueMicrotask(() => sock.onopen?.({}));
    return sock;
  };

  const pcm = new Float32Array(3200);
  const res = await runGeminiLiveTurn({
    apiKey: 'AQ.FakeLiveKey',
    model: 'gemini-2.5-flash-native-audio-preview-12-2025',
    userPrompt: 'Transcribe audio',
    pcm16kChunk: pcm,
    webSocketFactory: fakeFactory,
  });
  assert.equal(res.ok, true);
  assert.equal(res.inputTranscription, 'Mẹ mua gì thế ạ');
  assert.match(res.outputTranscription || '', /Mẹ mua gì thế ạ/);
});
