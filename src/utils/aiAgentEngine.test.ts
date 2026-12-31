import test from 'node:test';
import assert from 'node:assert/strict';
import type { ServerResponse } from 'node:http';
import aiProxyHandler from '../../api/ai-proxy.ts';
import type { VercelRequest } from '../../api/_lib/http.ts';
import { createDefaultClip } from './timelineEngine.ts';
import {
  AI_PROVIDER_CATALOG,
  GEMINI_3_MODELS,
  GEMINI_4_MODELS,
  GEMINI_MODEL_CASCADE,
  discoverLiveGeminiModels,
  executeAgentToolPlan,
  executeTimelineToolCall,
  extractCaptionOptionsFromPrompt,
  extractGeminiNonThoughtText,
  generateAiImage,
  loadAiVaultConfig,
  maskApiKey,
  normalizeGeminiModelId,
  planTimelineEditsOffline,
  prepareEnglishImagePrompt,
  runAiDirectorAgent,
  saveAiVaultConfig,
  testAiProviderConnection,
} from './aiAgentEngine.ts';

test('executeAgentToolPlan executes split, trim, keyframe, text, motif, and tack mutations cleanly', () => {
  const baseline = [
    createDefaultClip({ id: 'v1', name: 'MainClip', trackIndex: 0, startTime: 0, duration: 8 }),
  ];

  const plan = [
    { tool: 'split_clip' as const, args: { timeSec: 4, trackIndex: 0 } },
    { tool: 'add_text' as const, args: { text: 'HOOK', startTime: 0, duration: 3 } },
    { tool: 'add_motif' as const, args: { presetId: 'lower_third', startTime: 0.5, duration: 4, title: 'Guest' } },
    { tool: 'add_keyframe' as const, args: { clipId: 'v1', relTimeSec: 1.5, property: 'scale', value: 118 } },
    { tool: 'add_tack' as const, args: { startTime: 4, title: 'Check cut', comment: 'Verify pacing' } },
  ];

  const res = executeAgentToolPlan(baseline, [], plan, 'Applied 5 tools', 'Test Director');
  assert.ok(res.diff.hasChanges);
  assert.ok(res.proposedClips.some((c) => c.subtitleText === 'HOOK'));
  assert.ok(res.proposedClips.some((c) => c.motifConfig?.presetId === 'lower_third'));
  assert.equal(res.addedTacks.length, 1);
  assert.equal(res.addedTacks[0].title, 'Check cut');
});

test('planTimelineEditsOffline produces real direct edits for natural Vietnamese prompts and answers greetings conversationally', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 10 }),
  ];
  const splitRes = planTimelineEditsOffline('Cắt đôi clip tại playhead 5s', clips, 5);
  assert.ok(splitRes.toolCalls.some((t) => t.tool === 'split_clip'));
  assert.ok(!splitRes.toolCalls.some((t) => t.tool === 'add_tack'));
  assert.ok(!splitRes.toolCalls.some((t) => t.tool === 'add_motif'));

  const chat = planTimelineEditsOffline('Xin chào, bạn có thể làm gì?', clips, 0);
  assert.equal(chat.toolCalls.length, 0);
  assert.ok(chat.replyText.includes('TDOCUT AI'));
});

test('generateAiImage generates honest prompt-matched offline artwork when no cloud key is active', async () => {
  const res = await generateAiImage({
    prompt: 'Sunset cyber studio banner',
    aspectRatio: '16:9',
    style: 'Cinematic',
    vault: { activeProvider: 'gemini', keys: {}, models: {} },
  });
  assert.equal(res.ok, true);
  assert.equal(res.isOfflineFallback, true);
  assert.ok(res.dataUrl.startsWith('data:image/'));
  assert.ok(res.providerUsed.includes('TDOCUT'));
  const decodedSvg = decodeURIComponent(res.dataUrl);
  assert.match(decodedSvg, /OFFLINE STUDIO PREVIEW/i);
  assert.match(decodedSvg, /SUNSET/i);
});

test('generateAiImage translates Vietnamese prompts, calls Imagen/Gemini/OpenAI endpoints, and surfaces API key errors honestly', async () => {
  const origFetch = globalThis.fetch;

  try {
    // 1. Vietnamese prompt translated via GTX -> Gemini 2.5 Flash Image 404 -> Imagen 3.0 predict succeeds
    const calls1: Array<{ url: string; body?: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls1.push({ url, body: typeof init?.body === 'string' ? init.body : undefined });
      if (url.includes('translate.googleapis.com/translate_a/single')) {
        return new Response(JSON.stringify([[['A cute boy in a warm cozy kitchen', 'Cậu bé dễ thương trong phòng bếp ấm áp']]]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes(':generateContent') && !url.includes('image')) {
        return new Response(JSON.stringify({ error: { message: 'Skip chat translation' } }), { status: 404 });
      }
      if (url.includes('gemini-2.5-flash-image:generateContent') || url.includes('gemini-2.0-flash-exp-image-generation:generateContent')) {
        return new Response(JSON.stringify({ error: { message: 'Not available on tier' } }), { status: 404 });
      }
      if (url.includes('imagen-3.0-generate-002:predict')) {
        return new Response(
          JSON.stringify({ predictions: [{ bytesBase64Encoded: 'aW1hZ2VuM2J5dGVz', mimeType: 'image/png' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 500 });
    }) as typeof fetch;

    const imagenRes = await generateAiImage({
      prompt: 'Cậu bé dễ thương trong phòng bếp ấm áp',
      aspectRatio: '9:16',
      style: 'Cinematic',
      vault: { activeProvider: 'gemini', keys: { gemini: 'AIzaValidImagenKey' }, models: { gemini: 'gemini-4-hydrogen' } },
    });
    assert.equal(imagenRes.ok, true);
    assert.equal(imagenRes.isOfflineFallback, false);
    assert.equal(imagenRes.providerUsed, 'Gemini (imagen-3.0-generate-002)');
    assert.equal(imagenRes.translatedPrompt, 'A cute boy in a warm cozy kitchen');
    assert.equal(imagenRes.dataUrl, 'data:image/png;base64,aW1hZ2VuM2J5dGVz');
    const imagenCall = calls1.find((c) => c.url.includes('imagen-3.0-generate-002:predict'));
    assert.ok(imagenCall?.body?.includes('A cute boy in a warm cozy kitchen'));

    // 2. Crisp English prompt skips translation and OpenAI falls back from gpt-image-1 -> dall-e-3
    const englishPrep = await prepareEnglishImagePrompt('Neon Tokyo street in rain', 'Cinematic', {
      activeProvider: 'openai',
      keys: {},
      models: {},
    });
    assert.equal(englishPrep.usedTranslation, false);
    assert.equal(englishPrep.englishPrompt, 'Neon Tokyo street in rain');

    const openaiModelsTried: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.openai.com/v1/images/generations')) {
        const payload = JSON.parse(String(init?.body || '{}'));
        openaiModelsTried.push(payload.model);
        if (payload.model === 'gpt-image-1') {
          return new Response(JSON.stringify({ error: { message: 'Organization must be verified for gpt-image-1' } }), {
            status: 400,
          });
        }
        if (payload.model === 'dall-e-3') {
          return new Response(JSON.stringify({ data: [{ b64_json: 'ZGFsbGUz' }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }
      return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 500 });
    }) as typeof fetch;

    const oaiRes = await generateAiImage({
      prompt: 'Neon Tokyo street in rain',
      aspectRatio: '16:9',
      style: 'Cinematic',
      vault: { activeProvider: 'openai', keys: { openai: 'sk-test-valid' }, models: {} },
    });
    assert.equal(oaiRes.ok, true);
    assert.equal(oaiRes.isOfflineFallback, false);
    assert.equal(oaiRes.providerUsed, 'OPENAI (dall-e-3)');
    assert.deepEqual(openaiModelsTried, ['gpt-image-1', 'dall-e-3']);

    // 3. Invalid active API key MUST surface clear error (ok: false), NOT return fake geometric circles as success
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const badKeyRes = await generateAiImage({
      prompt: 'Mountain sunrise',
      aspectRatio: '1:1',
      style: 'Realistic',
      vault: { activeProvider: 'gemini', keys: { gemini: 'AIzaInvalidKey' }, models: { gemini: 'gemini-4-neon' } },
    });
    assert.equal(badKeyRes.ok, false);
    assert.equal(badKeyRes.dataUrl, '');
    assert.equal(badKeyRes.isOfflineFallback, false);
    assert.match(badKeyRes.note || '', /API key not valid/i);

    // 4. In browser with a valid Free-Tier Gemini key whose Image API returns 429 limit=0,
    // generateAiImage falls back to Pollinations Free AI with clear diagnostic note explaining Free-Tier 0/0 limit
    const origWinDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
    try {
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        const hostname = (() => {
          try {
            return new URL(url, 'http://localhost').hostname.toLowerCase();
          } catch {
            return '';
          }
        })();
        if (url === '/api/ai-proxy' || hostname === 'generativelanguage.googleapis.com') {
          return new Response(
            JSON.stringify({ error: { message: 'Quota exceeded: limit: 0 on free tier, set up billing.' } }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (hostname === 'image.pollinations.ai') {
          return new Response(new Uint8Array([137, 80, 78, 71]), {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          });
        }
        return new Response('Not Found', { status: 404 });
      }) as typeof fetch;

      const freeTierImgRes = await generateAiImage({
        prompt: 'Cyberpunk skyline at night',
        aspectRatio: '16:9',
        style: 'Cinematic',
        vault: { activeProvider: 'gemini', keys: { gemini: 'AIzaFreeTierKey' }, models: { gemini: 'gemini-4-hydrogen' } },
      });
      assert.equal(freeTierImgRes.ok, true);
      assert.equal(freeTierImgRes.providerUsed, 'Pollinations Free AI');
      assert.ok(freeTierImgRes.dataUrl.startsWith('data:image/png;base64,'));
      assert.match(freeTierImgRes.note || '', /0\/0|Billing/i);
    } finally {
      if (origWinDesc) Object.defineProperty(globalThis, 'window', origWinDesc);
      else delete (globalThis as any).window;
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AI_PROVIDER_CATALOG & maskApiKey expose full Gemini 4 + 3.x catalog without leaking keys', () => {
  const geminiMeta = AI_PROVIDER_CATALOG.find((p) => p.id === 'gemini');
  assert.ok(geminiMeta);
  assert.equal(geminiMeta.defaultModel, 'gemini-4-hydrogen');
  assert.equal(geminiMeta.placeholderKey, 'AQ.... / AIzaSy...');
  assert.deepEqual(GEMINI_4_MODELS, ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon']);
  assert.deepEqual(GEMINI_3_MODELS, [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-pro',
    'gemini-3.1-flash-lite',
  ]);
  assert.deepEqual(geminiMeta.models, [...GEMINI_4_MODELS, ...GEMINI_3_MODELS]);
  for (const requiredModel of [
    'gemini-4-neon',
    'gemini-4-carbon',
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-pro',
    'gemini-3.1-flash-lite',
  ]) {
    assert.ok(GEMINI_MODEL_CASCADE.includes(requiredModel), `Cascade missing ${requiredModel}`);
    assert.ok(geminiMeta.models.includes(requiredModel), `Catalog missing ${requiredModel}`);
  }
  assert.ok(!GEMINI_MODEL_CASCADE.includes('gemini-2.0-flash'));
  assert.ok(!GEMINI_MODEL_CASCADE.includes('gemini-4-argon'));
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'anthropic'));
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'openai'));
  assert.equal(maskApiKey('AIzaSy1234567890XYZ'), 'AIza••••0XYZ');
  assert.equal(maskApiKey(''), 'Chưa gắn key');
});

test('loadAiVaultConfig & normalizeGeminiModelId redirect gemini-4-argon -> gemini-4-carbon, legacy 1.5/2.0 -> gemini-4-hydrogen, and preserve all Gemini 4 / 3.x models sticky', () => {
  const store = new Map<string, string>();
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  });

  try {
    // Retired gemini-4-argon redirects -> gemini-4-carbon
    for (const argon of ['gemini-4-argon', 'models/gemini-4-argon']) {
      assert.equal(normalizeGeminiModelId(argon), 'gemini-4-carbon');
      saveAiVaultConfig({
        activeProvider: 'gemini',
        keys: { gemini: 'AQ.TestKey123' },
        models: { gemini: argon },
      });
      assert.equal(loadAiVaultConfig().models.gemini, 'gemini-4-carbon');
    }

    // Legacy 1.5 / 2.0 migrate -> gemini-4-hydrogen
    for (const retired of [
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
      'gemini-1.5-pro',
      'models/gemini-2.0-flash',
    ]) {
      assert.equal(normalizeGeminiModelId(retired), 'gemini-4-hydrogen');
      saveAiVaultConfig({
        activeProvider: 'gemini',
        keys: { gemini: 'AQ.TestKey123' },
        models: { gemini: retired },
      });
      const cfg = loadAiVaultConfig();
      assert.equal(cfg.models.gemini, 'gemini-4-hydrogen', `Expected migration for ${retired}`);
    }

    // Every Gemini 4 and Gemini 3.x model stays sticky as-is
    for (const stickyModel of [
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.7-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-pro',
      'gemini-3.1-flash-lite',
      'gemini-2.5-pro',
    ]) {
      assert.equal(normalizeGeminiModelId(stickyModel), stickyModel);
      assert.equal(normalizeGeminiModelId(`models/${stickyModel}`), stickyModel);
      saveAiVaultConfig({
        activeProvider: 'gemini',
        keys: { gemini: 'AQ.TestKey123' },
        models: { gemini: stickyModel },
      });
      assert.equal(loadAiVaultConfig().models.gemini, stickyModel, `Expected sticky preservation for ${stickyModel}`);
    }
  } finally {
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
});

test('runAiDirectorAgent and testAiProviderConnection cascade Gemini models on HTTP 404 without overwriting sticky model in vault', async () => {
  const origFetch = globalThis.fetch;
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k),
    },
  });
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.includes('/models/gemini-3.5-flash-lite:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ replyText: 'OK cascade', toolCalls: [] }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes(':generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 500 });
  }) as typeof fetch;

  try {
    saveAiVaultConfig({
      activeProvider: 'gemini',
      keys: { gemini: 'AQ.FakeKey' },
      models: { gemini: 'gemini-4-neon' },
    });

    const testRes = await testAiProviderConnection('gemini', 'AQ.FakeKey', 'gemini-4-neon');
    assert.equal(testRes.ok, true);
    assert.equal(testRes.workingModel, 'gemini-3.5-flash-lite');
    // Vault selection MUST remain sticky on gemini-4-neon (never overwritten to fallback)
    assert.equal(loadAiVaultConfig().models.gemini, 'gemini-4-neon');

    const clips = [createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 5 })];
    const agentRes = await runAiDirectorAgent(
      'Review clip',
      clips,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.FakeKey' }, models: { gemini: 'gemini-4-neon' } },
      0
    );
    assert.equal(agentRes.providerUsed, 'Gemini (gemini-3.5-flash-lite)');
    assert.equal(agentRes.replyText, 'OK cascade');
    assert.equal(loadAiVaultConfig().models.gemini, 'gemini-4-neon');
    assert.ok(calledUrls.some((u) => u.includes('gemini-4-neon:generateContent')));
    assert.ok(calledUrls.some((u) => u.includes('gemini-3.5-flash-lite:generateContent')));

    const emptyRes = await testAiProviderConnection('gemini', '');
    assert.equal(emptyRes.ok, false);
  } finally {
    globalThis.fetch = origFetch;
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
});

test('discoverLiveGeminiModels rescues testAiProviderConnection & runAiDirectorAgent when static cascade 404s', async () => {
  const origFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calledUrls.push(url);

    if (url.includes('/v1beta/models?key=')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-4.0-pro', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.9-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/models/gemini-3.9-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ replyText: 'OK live discovery', toolCalls: [] }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes(':generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'Model not available for key' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 500 });
  }) as typeof fetch;

  try {
    const discovered = await discoverLiveGeminiModels('AQ.RescueKey');
    assert.deepEqual(discovered, ['gemini-3.9-flash', 'gemini-4.0-pro']);

    const testRes = await testAiProviderConnection('gemini', 'AQ.RescueKey', 'gemini-3.8-flash');
    assert.equal(testRes.ok, true);
    assert.equal(testRes.workingModel, 'gemini-3.9-flash');
    assert.deepEqual(testRes.discoveredModels, ['gemini-3.9-flash', 'gemini-4.0-pro']);

    const clips = [createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 5 })];
    const agentRes = await runAiDirectorAgent(
      'Review clip',
      clips,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.RescueKey' }, models: { gemini: 'gemini-3.8-flash' } },
      0
    );
    assert.equal(agentRes.providerUsed, 'Gemini (gemini-3.9-flash)');
    assert.equal(agentRes.replyText, 'OK live discovery');
    assert.ok(calledUrls.some((u) => u.includes('/v1beta/models?key=AQ.RescueKey')));
    assert.ok(calledUrls.some((u) => u.includes('/models/gemini-3.9-flash:generateContent')));

    // When discovery also returns empty, primaryError is preserved without retired 2.0-flash noise
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/v1beta/models?key=')) {
        return new Response(JSON.stringify({ models: [] }), { status: 200 });
      }
      if (url.includes('/models/gemini-3.8-flash:generateContent')) {
        return new Response(JSON.stringify({ error: { message: 'Primary 3.8-flash 404' } }), { status: 404 });
      }
      return new Response(JSON.stringify({ error: { message: 'Fallback 404' } }), { status: 404 });
    }) as typeof fetch;

    const failRes = await testAiProviderConnection('gemini', 'AQ.DeadKey', 'gemini-3.8-flash');
    assert.equal(failRes.ok, false);
    assert.match(failRes.message, /Primary 3\.8-flash 404/);
    assert.ok(!/2\.0-flash/.test(failRes.message));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('api/ai-proxy redirects gemini-4-argon -> gemini-4-carbon and supports full Imagen/Gemini/OpenAI image endpoints', async () => {
  const origFetch = globalThis.fetch;

  const invokeProxy = async (body: Record<string, unknown>) => {
    const chunks: Buffer[] = [];
    const resObj = {
      statusCode: 200,
      setHeader: () => {},
      end: (chunk?: unknown) => {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
      },
    };
    const reqObj = {
      method: 'POST',
      url: '/api/ai-proxy',
      headers: {},
      body,
    } as unknown as VercelRequest;
    await aiProxyHandler(reqObj, resObj as unknown as ServerResponse);
    return { status: resObj.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  };

  try {
    // 1. Retired gemini-4-argon chat redirects -> gemini-4-carbon
    const chatUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      chatUrls.push(url);
      if (url.includes('/models/gemini-4-carbon:generateContent')) {
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Carbon OK' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 404 });
    }) as typeof fetch;

    const chatOut = await invokeProxy({
      action: 'chat',
      provider: 'gemini',
      apiKey: 'AIzaProxyTest',
      model: 'gemini-4-argon',
      userPrompt: 'Hello',
    });
    assert.equal(chatOut.status, 200);
    assert.equal(chatOut.json.ok, true);
    assert.equal(chatOut.json.model, 'gemini-4-carbon');
    assert.ok(!chatUrls.some((u) => u.includes('gemini-4-argon')));

    // 2. Gemini image cascades through 2.5-flash-image, 2.0-flash-exp-image-generation, imagen-3.0-generate-002 -> imagen-3.0-fast-generate-001
    const imgUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      imgUrls.push(url);
      if (url.includes('imagen-3.0-fast-generate-001:predict')) {
        return new Response(
          JSON.stringify({ predictions: [{ bytesBase64Encoded: 'ZmFzdEltYWdlbg==', mimeType: 'image/png' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Not available' } }), { status: 404 });
    }) as typeof fetch;

    const imgOut = await invokeProxy({
      action: 'image',
      provider: 'gemini',
      apiKey: 'AIzaProxyImg',
      userPrompt: 'Cyberpunk mountain studio',
      imageAspectRatio: '16:9',
      imageStyle: 'Cinematic',
    });
    assert.equal(imgOut.status, 200);
    assert.equal(imgOut.json.ok, true);
    assert.equal(imgOut.json.model, 'imagen-3.0-fast-generate-001');
    assert.ok(imgUrls.some((u) => u.includes('gemini-2.5-flash-image:generateContent')));
    assert.ok(imgUrls.some((u) => u.includes('gemini-2.0-flash-exp-image-generation:generateContent')));
    assert.ok(imgUrls.some((u) => u.includes('imagen-3.0-generate-002:predict')));
    assert.ok(imgUrls.some((u) => u.includes('imagen-3.0-fast-generate-001:predict')));

    // 3. OpenAI image supports gpt-image-1 directly
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.openai.com/v1/images/generations')) {
        const payload = JSON.parse(String(init?.body || '{}'));
        assert.equal(payload.model, 'gpt-image-1');
        assert.equal(payload.size, '1024x1536');
        return new Response(JSON.stringify({ data: [{ b64_json: 'Z3B0SW1hZ2Ux' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 500 });
    }) as typeof fetch;

    const oaiOut = await invokeProxy({
      action: 'image',
      provider: 'openai',
      apiKey: 'sk-proxy-test',
      userPrompt: 'Golden hour forest cabin',
      imageAspectRatio: '9:16',
      imageStyle: 'Realistic',
    });
    assert.equal(oaiOut.status, 200);
    assert.equal(oaiOut.json.ok, true);
    assert.equal(oaiOut.json.model, 'gpt-image-1');

    // 4. Gemini chat in api/ai-proxy jumps IMMEDIATELY on first 404 to discoverServerGeminiModels without probing dead preview IDs
    const fastProxyUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      fastProxyUrls.push(url);
      if (url.endsWith('/v1beta/models')) {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/models/gemini-2.5-flash:generateContent')) {
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Fast proxy 2.5 OK' }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
    }) as typeof fetch;

    const fastProxyOut = await invokeProxy({
      action: 'chat',
      provider: 'gemini',
      apiKey: 'AQ.FastProxyKey',
      model: 'gemini-4-hydrogen',
      userPrompt: 'Hi',
    });
    assert.equal(fastProxyOut.status, 200);
    assert.equal(fastProxyOut.json.ok, true);
    assert.equal(fastProxyOut.json.model, 'gemini-2.5-flash');
    assert.deepEqual(fastProxyOut.json.discoveredModels, ['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
    const proxyGenCalls = fastProxyUrls.filter((u) => u.includes(':generateContent'));
    assert.equal(proxyGenCalls.length, 2, `Expected fast jump (2 generateContent calls), got ${proxyGenCalls.length}`);
    assert.ok(!fastProxyUrls.some((u) => u.includes('gemini-4-neon') || u.includes('gemini-3.8-flash')));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('fast-connect persists workingModels + discoveredGeminiModels and skips dead preview cascade on first 404', async () => {
  const origFetch = globalThis.fetch;
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k),
    },
  });

  const pingUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    pingUrls.push(url);
    if (url.includes('/v1beta/models?key=AQ.FastPublicKey')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash-image', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/models/gemini-2.5-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ replyText: 'Phản hồi nhanh 2.5 Flash', toolCalls: [] }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'Model not found' } }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    saveAiVaultConfig({
      activeProvider: 'gemini',
      keys: { gemini: 'AQ.FastPublicKey' },
      models: { gemini: 'gemini-4-hydrogen' },
    });

    const testRes = await testAiProviderConnection('gemini', 'AQ.FastPublicKey', 'gemini-4-hydrogen');
    assert.equal(testRes.ok, true);
    assert.equal(testRes.workingModel, 'gemini-2.5-flash');
    assert.match(testRes.message, /gemini-4-hydrogen.*gemini-2\.5-flash/);
    assert.deepEqual(testRes.discoveredModels, ['gemini-2.5-flash', 'gemini-2.5-flash-lite']);

    // Only 2 generateContent calls (gemini-4-hydrogen 404 -> immediate jump to gemini-2.5-flash)
    const testGenCalls = pingUrls.filter((u) => u.includes(':generateContent'));
    assert.equal(testGenCalls.length, 2, `Expected 2 generateContent probes, got ${testGenCalls.length}`);
    assert.ok(!pingUrls.some((u) => u.includes('gemini-4-neon') || u.includes('gemini-3.8-flash')));

    // Persisted vault stores workingModels.gemini & discoveredGeminiModels while keeping user's models.gemini sticky
    const persisted = loadAiVaultConfig();
    assert.equal(persisted.models.gemini, 'gemini-4-hydrogen');
    assert.equal(persisted.workingModels?.gemini, 'gemini-2.5-flash');
    assert.deepEqual(persisted.discoveredGeminiModels, ['gemini-2.5-flash', 'gemini-2.5-flash-lite']);

    // Subsequent runAiDirectorAgent uses persisted workingModels.gemini immediately on first 404
    const beforeAgentCount = pingUrls.length;
    const clips = [createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 5 })];
    const agentRes = await runAiDirectorAgent('Xin chào', clips, [], persisted, 0);
    assert.equal(agentRes.providerUsed, 'Gemini (gemini-2.5-flash)');
    assert.equal(agentRes.replyText, 'Phản hồi nhanh 2.5 Flash');

    const agentUrls = pingUrls.slice(beforeAgentCount);
    const agentGenCalls = agentUrls.filter((u) => u.includes(':generateContent'));
    assert.equal(agentGenCalls.length, 2, `Expected 2 agent calls (selected -> workingModel), got ${agentGenCalls.length}`);
    assert.ok(!agentUrls.some((u) => u.includes('gemini-4-neon') || u.includes('gemini-3.8-flash')));
  } finally {
    globalThis.fetch = origFetch;
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
});

test('planTimelineEditsOffline and executeAgentToolPlan apply real video edits without injecting dummy text clips', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
  ];

  // Speed + color grading command -> mutates speed/duration/filter/adjustments on v1, never adds add_text
  const speedColorPlan = planTimelineEditsOffline('Tăng tốc 1.5x & chỉnh màu điện ảnh', clips, 2);
  assert.ok(speedColorPlan.toolCalls.some((c) => c.tool === 'set_speed'));
  assert.ok(speedColorPlan.toolCalls.some((c) => c.tool === 'set_adjustments'));
  assert.ok(!speedColorPlan.toolCalls.some((c) => c.tool === 'add_text'));

  const executed = executeAgentToolPlan(clips, [], speedColorPlan.toolCalls, speedColorPlan.replyText, 'Local');
  const editedV1 = executed.proposedClips.find((c) => c.id === 'v1')!;
  assert.equal(editedV1.speed, 1.5);
  assert.ok(editedV1.duration < 7, `Expected scaled duration ~6.67s, got ${editedV1.duration}`);
  assert.equal(editedV1.filterPreset, 'cinematic');
  assert.equal(executed.proposedClips.filter((c) => Boolean(c.subtitleText)).length, 0);

  // Generic video edit request with empty timeline -> returns helpful reply with 0 dummy text clips
  const emptyPlan = planTimelineEditsOffline('Sửa video giúp tôi', [], 0);
  assert.equal(emptyPlan.toolCalls.length, 0);
});

test('planTimelineEditsOffline handles exact time range cuts, multi-clip targets, and project actions', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'Part1.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
    createDefaultClip({ id: 'v2', name: 'Part2.mp4', trackIndex: 0, startTime: 10, duration: 6 }),
  ];

  // 1. Cut middle segment 2s..5s cleanly & close gap -> total duration 16 - 3 = 13s
  const cutPlan = planTimelineEditsOffline('Cắt bỏ đoạn từ 2s đến 5s', [clips[0]], 0);
  assert.ok(cutPlan.toolCalls.some((t) => t.tool === 'delete_time_range'));
  const cutExec = executeAgentToolPlan([clips[0]], [], cutPlan.toolCalls, cutPlan.replyText, 'Local');
  const totalAfterCut = cutExec.proposedClips.reduce((acc, c) => acc + c.duration, 0);
  assert.equal(Number(totalAfterCut.toFixed(2)), 7);

  // 2. Apply speed + mute across all clips + ratio 9:16
  const multiPlan = planTimelineEditsOffline('Tăng tốc 2x tất cả clip, tắt tiếng và đổi tỷ lệ 9:16', clips, 0);
  const multiExec = executeAgentToolPlan(clips, [], multiPlan.toolCalls, multiPlan.replyText, 'Local');
  assert.ok(multiExec.proposedClips.every((c) => c.speed === 2 && c.muted === true));
  assert.equal(multiExec.projectAction?.aspectRatio, '9:16');
});

test('extractGeminiNonThoughtText skips thinking parts so cloud JSON tool plans execute accurately', async () => {
  const thoughtPayload = {
    candidates: [
      {
        content: {
          parts: [
            { thought: true, text: 'Let me analyze the user command carefully... Maybe split clip.' },
            {
              text: JSON.stringify({
                replyText: 'Đã tắt tiếng và tăng tốc 1.5x cho video.',
                toolCalls: [
                  { tool: 'set_audio', args: { clipId: 'v1', muted: true } },
                  { tool: 'set_speed', args: { clipId: 'v1', speed: 1.5 } },
                ],
              }),
            },
          ],
        },
      },
    ],
  };

  const extracted = extractGeminiNonThoughtText(thoughtPayload);
  assert.ok(extracted.includes('set_speed'));
  assert.ok(!extracted.includes('Let me analyze'));

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(thoughtPayload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  try {
    const clips = [createDefaultClip({ id: 'v1', name: 'Clip1.mp4', trackIndex: 0, startTime: 0, duration: 9 })];
    const res = await runAiDirectorAgent(
      'Tắt tiếng và tăng tốc 1.5x giúp tôi',
      clips,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.TestThinkingKey' }, models: { gemini: 'gemini-3.1-flash-lite' } },
      0
    );
    const edited = res.proposedClips.find((c) => c.id === 'v1')!;
    assert.equal(edited.muted, true);
    assert.equal(edited.speed, 1.5);
    assert.equal(edited.duration, 6);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('set_adjustments maps temperature/sharpness -> warmth/sharpen and set_background_removal distinguishes smart vs green_screen', () => {
  const base = createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 5 });
  const planRes = executeAgentToolPlan(
    [base],
    [],
    [
      { tool: 'set_adjustments', args: { clipId: 'v1', temperature: 24, sharpness: 40 } },
      { tool: 'set_background_removal', args: { clipId: 'v1', enabled: true, mode: 'smart' } },
    ],
    'OK',
    'Local'
  );
  const smartClip = planRes.proposedClips.find((c) => c.id === 'v1')!;
  assert.equal(smartClip.warmth, 24);
  assert.equal(smartClip.sharpen, 40);
  assert.equal(smartClip.autoCutout, true);
  assert.equal(smartClip.removeBg, false);

  const greenRes = executeAgentToolPlan(
    [smartClip],
    [],
    [{ tool: 'set_background_removal', args: { clipId: 'v1', enabled: true, mode: 'green_screen' } }],
    'OK',
    'Local'
  );
  const greenClip = greenRes.proposedClips.find((c) => c.id === 'v1')!;
  assert.equal(greenClip.removeBg, true);
  assert.equal(greenClip.autoCutout, false);
});

test('multi-cut "cắt làm 3 đoạn" + sequential "cắt nữa" + same-clipId batch splits produce exact segments', () => {
  const baseline = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 9 }),
  ];

  // 1. "cắt làm 3 đoạn" -> 2 split_clip calls -> 3 segments on Track 0
  const threePartsPlan = planTimelineEditsOffline('Cắt làm 3 đoạn', baseline, 0);
  assert.equal(threePartsPlan.toolCalls.filter((t) => t.tool === 'split_clip').length, 2);
  const afterThree = executeAgentToolPlan(baseline, [], threePartsPlan.toolCalls, threePartsPlan.replyText, 'Local');
  const track0AfterThree = afterThree.proposedClips.filter((c) => c.trackIndex === 0);
  assert.equal(track0AfterThree.length, 3);
  assert.equal(Number(track0AfterThree[0].duration.toFixed(1)), 3);
  assert.equal(Number(track0AfterThree[1].duration.toFixed(1)), 3);
  assert.equal(Number(track0AfterThree[2].duration.toFixed(1)), 3);

  // 2. Follow-up "cắt nữa" (even when playhead sits at 0 or on a seam 3.0s) -> splits into 4 segments
  const morePlan = planTimelineEditsOffline('Cắt nữa', afterThree.proposedClips, 3.0);
  assert.equal(morePlan.toolCalls.filter((t) => t.tool === 'split_clip').length, 1);
  const afterMore = executeAgentToolPlan(afterThree.proposedClips, [], morePlan.toolCalls, morePlan.replyText, 'Local');
  assert.equal(afterMore.proposedClips.filter((c) => c.trackIndex === 0).length, 4);

  // 3. Batch executeAgentToolPlan with 2 split_clip calls referencing the same original clipId still cuts both points
  const staleIdBatch = executeAgentToolPlan(
    baseline,
    [],
    [
      { tool: 'split_clip', args: { clipId: 'v1', timeSec: 3 } },
      { tool: 'split_clip', args: { clipId: 'v1', timeSec: 6 } },
    ],
    'OK',
    'Gemini'
  );
  assert.equal(staleIdBatch.proposedClips.filter((c) => c.trackIndex === 0).length, 3);
});

test('adding text never triggers unsolicited vivid filter, both locally and via Gemini guard', async () => {
  const base = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 10, filterPreset: 'none' }),
  ];

  for (const prompt of [
    'Thêm text Xin chào',
    'Thêm text màu trắng',
    'Thêm chữ hiệu ứng đẹp',
  ]) {
    const plan = planTimelineEditsOffline(prompt, base, 2);
    assert.ok(plan.toolCalls.some((t) => t.tool === 'add_text'), `Expected add_text for "${prompt}"`);
    assert.ok(!plan.toolCalls.some((t) => t.tool === 'set_adjustments'), `Unexpected set_adjustments for "${prompt}"`);
    assert.ok(!plan.toolCalls.some((t) => t.tool === 'add_keyframe'), `Unexpected add_keyframe for "${prompt}"`);
    const exec = executeAgentToolPlan(base, [], plan.toolCalls, plan.replyText, 'Local');
    const v1 = exec.proposedClips.find((c) => c.id === 'v1')!;
    assert.equal(v1.filterPreset, 'none');
  }

  // Vague non-color command must NEVER silently slap vivid filter onto the video
  const vaguePlan = planTimelineEditsOffline('Làm cho đẹp hơn đi', base, 0);
  assert.equal(vaguePlan.toolCalls.length, 0);

  // Cloud Gemini guard: strips unsolicited vivid set_adjustments when user only asked to add text,
  // and keeps the valid add_text call instead of overwriting with fallback
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    replyText: 'Đã thêm chữ Xin chào.',
                    toolCalls: [
                      { tool: 'add_text', args: { text: 'Xin chào', startTime: 1, duration: 3 } },
                      { tool: 'set_adjustments', args: { clipId: 'v1', filterPreset: 'vivid', saturation: 18 } },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const cloudRes = await runAiDirectorAgent(
      'Thêm text "Xin chào"',
      base,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.TestStrictKey' }, models: { gemini: 'gemini-3.1-flash-lite' } },
      1
    );
    const v1Cloud = cloudRes.proposedClips.find((c) => c.id === 'v1')!;
    assert.equal(v1Cloud.filterPreset, 'none');
    assert.ok(cloudRes.proposedClips.some((c) => c.subtitleText === 'Xin chào'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Gemini MCP-style multi-turn functionCall loop edits dynamic split IDs, updates text, crops, duplicates, and preserves deliberate FX', async () => {
  const base = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 9 }),
    createDefaultClip({
      id: 'txt1',
      name: 'OldTitle',
      trackIndex: 2,
      startTime: 0,
      duration: 3,
      subtitleText: 'Tiêu đề cũ',
      fontSize: 28,
      textColor: '#FFFFFF',
    }),
  ];

  // 1. Verify new MCP tools: update_text, duplicate_clip, set_crop, set_playback, set_transform(opacity)
  const toolBatch = executeAgentToolPlan(
    base,
    [],
    [
      { tool: 'update_text', args: { matchText: 'cũ', text: 'Tiêu đề mới', fontSize: 44, textColor: '#FDE047', textBold: true } },
      { tool: 'set_crop', args: { clipId: 'v1', cropLeft: 10, cropRight: 10 } },
      { tool: 'set_playback', args: { clipId: 'v1', reversed: true } },
      { tool: 'set_transform', args: { clipId: 'v1', opacity: 75 } },
      { tool: 'duplicate_clip', args: { clipId: 'v1', count: 1 } },
    ],
    'Done',
    'Gemini'
  );
  const updatedTxt = toolBatch.proposedClips.find((c) => c.id === 'txt1')!;
  assert.equal(updatedTxt.subtitleText, 'Tiêu đề mới');
  assert.equal(updatedTxt.fontSize, 44);
  assert.equal(updatedTxt.textColor, '#FDE047');
  assert.equal(updatedTxt.textBold, true);
  const editedMain = toolBatch.proposedClips.find((c) => c.id === 'v1')!;
  assert.equal(editedMain.cropLeft, 10);
  assert.equal(editedMain.cropRight, 10);
  assert.equal(editedMain.reversed, true);
  assert.equal(editedMain.opacity, 75);
  assert.equal(toolBatch.proposedClips.filter((c) => c.trackIndex === 0).length, 2);

  // 2. Multi-turn Gemini functionCall -> functionResponse loop:
  // Turn 1: Gemini splits 9s clip into 3 parts (3s, 6s).
  // Turn 2: Gemini inspects returned functionResponse timeline, finds the newly created middle clip ID, deletes it, and adds text + glitch FX.
  // Turn 3: Gemini returns final Vietnamese confirmation.
  const origFetch = globalThis.fetch;
  let turnCall = 0;
  let observedMiddleIdInTurn2 = '';
  globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    turnCall++;
    const reqBody = JSON.parse(String(init?.body || '{}'));
    if (turnCall === 1) {
      assert.ok(Array.isArray(reqBody.tools?.[0]?.functionDeclarations), 'Expected native Gemini functionDeclarations');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { name: 'split_clip', args: { timeSec: 3 } } },
                  { functionCall: { name: 'split_clip', args: { timeSec: 6 } } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (turnCall === 2) {
      const fnRespPart = reqBody.contents
        ?.flatMap((c: any) => c.parts || [])
        ?.find((p: any) => p.functionResponse?.response?.timeline);
      const updatedClips = fnRespPart?.functionResponse?.response?.timeline?.clips || [];
      const track0 = updatedClips.filter((c: any) => c.trackIndex === 0);
      assert.equal(track0.length, 3, 'Expected Turn 1 splits to expose 3 Track 0 clips to Turn 2');
      observedMiddleIdInTurn2 = track0[1].id;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { name: 'delete_clips', args: { clipIds: [observedMiddleIdInTurn2], closeGaps: true } } },
                  { functionCall: { name: 'add_effect', args: { clipId: track0[2].id, visualEffect: 'glitch' } } },
                  { functionCall: { name: 'add_keyframe', args: { clipId: track0[0].id, relTimeSec: 1, property: 'posX', value: 25 } } },
                  { functionCall: { name: 'add_text', args: { text: 'Phần kết', startTime: 3, duration: 3 } } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: 'Đã cắt 3 đoạn, xóa đoạn giữa và thêm hiệu ứng glitch theo yêu cầu.' }],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await runAiDirectorAgent(
      'Cắt làm 3 đoạn, xóa đoạn giữa, đoạn cuối thêm glitch, đoạn đầu dịch sang phải một chút và thêm chữ Phần kết',
      [base[0]],
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.TestMcpLoopKey' }, models: { gemini: 'gemini-3.1-flash-lite' } },
      0
    );
    assert.equal(turnCall, 3);
    assert.ok(observedMiddleIdInTurn2);
    const track0Final = res.proposedClips.filter((c) => c.trackIndex === 0);
    assert.equal(track0Final.length, 2, 'Middle clip deleted -> 2 main clips remain');
    assert.ok(!track0Final.some((c) => c.id === observedMiddleIdInTurn2));
    assert.equal(track0Final[1].visualEffect, 'glitch', 'Deliberate visualEffect must not be stripped');
    assert.ok((track0Final[0].keyframes?.length || 0) > 0, 'Deliberate posX keyframe must not be stripped');
    assert.ok(res.proposedClips.some((c) => c.subtitleText === 'Phần kết'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('planTimelineEditsOffline creates real add_sticker & add_audio clips without motif/colored PIP fallback', () => {
  const base = [
    createDefaultClip({ id: 'v_main', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
  ];

  const stickerPlan = planTimelineEditsOffline('Chèn nhãn dán ngọn lửa tại 2s', base, 2);
  assert.ok(stickerPlan.toolCalls.some((tc) => tc.tool === 'add_sticker'));
  assert.ok(!stickerPlan.toolCalls.some((tc) => tc.tool === 'add_motif'));
  const stkRes = executeAgentToolPlan(base, [], stickerPlan.toolCalls, stickerPlan.replyText, 'Test');
  const addedSticker = stkRes.proposedClips.find((c) => c.id !== 'v_main');
  assert.ok(addedSticker, 'Sticker clip should be added');
  assert.ok(Boolean(addedSticker?.stickerEmoji), 'Sticker must have stickerEmoji');
  assert.equal(addedSticker?.motifConfig, undefined, 'Sticker must NOT create a Motif overlay');
  assert.notEqual(addedSticker?.trackIndex, 3, 'Sticker must live on text/sticker overlay track, not Track 3 PIP');

  const audioPlan = planTimelineEditsOffline('Thêm âm thanh whoosh tại 3s', base, 3);
  assert.ok(audioPlan.toolCalls.some((tc) => tc.tool === 'add_audio'));
  assert.ok(!audioPlan.toolCalls.some((tc) => tc.tool === 'add_motif'));
  const audRes = executeAgentToolPlan(base, [], audioPlan.toolCalls, audioPlan.replyText, 'Test');
  const addedAudio = audRes.proposedClips.find((c) => c.id !== 'v_main');
  assert.ok(addedAudio, 'Audio clip should be added');
  assert.equal(addedAudio?.trackIndex, 1, 'Audio SFX must sit on Track 1');
  assert.equal(addedAudio?.mediaKind, 'audio');
  assert.equal(addedAudio?.motifConfig, undefined, 'Audio SFX must NOT create a Motif overlay');
});

test('extractCaptionOptionsFromPrompt and AI MCP project_action preserve bilingual + cloud REST engineMode', async () => {
  const opts = extractCaptionOptionsFromPrompt('Tạo phụ đề song ngữ tiếng Việt tiếng Anh bằng Cloud REST');
  assert.equal(opts.bilingual, true);
  assert.equal(opts.engineMode, 'cloud');

  const base = [
    createDefaultClip({ id: 'v_cap', name: 'Speech.mp4', trackIndex: 0, startTime: 0, duration: 8 }),
  ];

  // Offline / Local plan carries captionOptions cleanly
  const offlinePlan = planTimelineEditsOffline('Tạo phụ đề tự động song ngữ bằng Cloud REST', base, 0);
  const offlineRes = executeAgentToolPlan(base, [], offlinePlan.toolCalls, offlinePlan.replyText, 'Local');
  assert.equal(offlineRes.projectAction?.runAutoCaptions, true);
  assert.equal(offlineRes.projectAction?.captionOptions?.bilingual, true);
  assert.equal(offlineRes.projectAction?.captionOptions?.engineMode, 'cloud');

  // Even if Gemini MCP omits bilingual/engineMode on project_action, prompt enrichment restores them
  const origFetch = globalThis.fetch;
  let callNum = 0;
  globalThis.fetch = (async () => {
    callNum++;
    if (callNum === 1) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ functionCall: { name: 'project_action', args: { runAutoCaptions: true } } }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: 'Đang chạy tạo phụ đề.' }],
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await runAiDirectorAgent(
      'Tạo phụ đề song ngữ dùng mô hình Cloud REST',
      base,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.TestCapKey' }, models: { gemini: 'gemini-3.1-flash-lite' } },
      0
    );
    assert.equal(res.projectAction?.runAutoCaptions, true);
    assert.equal(res.projectAction?.captionOptions?.bilingual, true);
    assert.equal(res.projectAction?.captionOptions?.engineMode, 'cloud');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('composable batch tools split_equal_parts, apply_transitions_batch, and add_audio_batch execute 10-part + transitions + 10 SFX cleanly', () => {
  const base = [
    createDefaultClip({
      id: 'v_28',
      name: 'Sample28s.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 28.5,
      sourceDuration: 28.5,
    }),
  ];

  const plan = executeAgentToolPlan(
    base,
    [],
    [
      { tool: 'split_equal_parts', args: { parts: 10, trackIndex: 0 } },
      { tool: 'apply_transitions_batch', args: { mode: 'random', durationSec: 0.5, trackIndex: 0 } },
      { tool: 'add_audio_batch', args: { count: 10, category: 'sfx', placement: 'at_cuts' } },
    ],
    'Đã cắt 10 đoạn, gắn chuyển tiếp ngẫu nhiên và thêm 10 âm thanh.',
    'MCP Batch'
  );

  const vClips = plan.proposedClips.filter((c) => c.trackIndex === 0);
  const aClips = plan.proposedClips.filter((c) => c.trackIndex === 1);
  assert.equal(vClips.length, 10);
  assert.equal(aClips.length, 10);
  const transitionedCount = vClips.filter((c) => c.transitionType && c.transitionType !== 'none').length;
  assert.equal(transitionedCount, 9);
  assert.equal(vClips.some((c) => c.filterPreset === 'vivid'), false);
});

test('runAiDirectorAgent MCP loop rejects unsolicited set_adjustments(vivid) and reconciles fabricated replies honestly', async () => {
  const base = [
    createDefaultClip({
      id: 'v_src',
      name: 'Dinner.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 28.5,
      sourceDuration: 28.5,
    }),
  ];

  const origFetch = globalThis.fetch;
  let turn = 0;
  let sawRejectionFeedback = false;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    turn++;
    const body = JSON.parse(String(init?.body || '{}'));
    if (turn === 1) {
      // Turn 1: model mistakenly emits vivid filter + partial single split
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { name: 'split_clip', args: { timeSec: 7.25 } } },
                  { functionCall: { name: 'set_adjustments', args: { filterPreset: 'vivid' } } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (turn === 2) {
      // Verify Turn 1 sent ok: false rejection for unsolicited set_adjustments
      const contentsStr = JSON.stringify(body.contents || []);
      sawRejectionFeedback = contentsStr.includes('Rejected set_adjustments');
      // Model corrects using composable batch tools, or returns a fabricated summary
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    text: 'Đã chia video thành 10 đoạn bằng nhau, áp dụng hiệu ứng chuyển tiếp và thêm 10 đoạn âm thanh ngẫu nhiên vào timeline.',
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 500 });
  }) as typeof fetch;

  try {
    const res = await runAiDirectorAgent(
      'cắt ra làm 10 đoạn bằng nhau sau đó cho hiệu ứng chuyển tiếp ngẫu nhiên và cho thêm 10 âm thanh ngẫu nhiên trong timeline',
      base,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.TestMcpKey' }, models: { gemini: 'gemini-3.1-flash-lite' } },
      0
    );
    assert.equal(sawRejectionFeedback, true);
    assert.equal(res.proposedClips.some((c) => c.filterPreset === 'vivid'), false);
    assert.ok(!res.replyText.includes('Đã chia video thành 10 đoạn'), 'Must never leave fabricated count unchallenged');
    assert.ok(res.replyText.includes('2 đoạn'), `Expected honest count (2 đoạn), got: ${res.replyText}`);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('executeTimelineToolCall returns ok:false on missing clip and "xóa chữ" preserves Track 2 stickers', () => {
  const base = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 8 }),
    createDefaultClip({
      id: 'txt1',
      name: 'Title',
      trackIndex: 2,
      startTime: 0,
      duration: 3,
      subtitleText: 'Xin chào',
    }),
    createDefaultClip({
      id: 'stk1',
      name: 'Fire Sticker',
      trackIndex: 2,
      startTime: 3,
      duration: 2,
      stickerEmoji: '🔥',
      stickerType: 'custom_emoji',
    }),
  ];

  const missingTrim = executeTimelineToolCall([], [], {
    tool: 'trim_clip',
    args: { clipId: 'non_existent', startTime: 1, duration: 2 },
  });
  assert.equal(missingTrim.ok, false);

  const missingDel = executeTimelineToolCall(base, [], {
    tool: 'delete_clips',
    args: { clipIds: ['non_existent'] },
  });
  assert.equal(missingDel.ok, false);

  const plan = planTimelineEditsOffline('xóa chữ trên timeline', base, 0);
  const res = executeAgentToolPlan(base, [], plan.toolCalls, plan.replyText, 'Local');
  assert.equal(res.proposedClips.some((c) => c.id === 'txt1'), false, 'Text clip should be deleted');
  assert.equal(res.proposedClips.some((c) => c.id === 'stk1'), true, 'Sticker on Track 2 must remain');
});
