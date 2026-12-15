import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import {
  AI_PROVIDER_CATALOG,
  GEMINI_MODEL_CASCADE,
  discoverLiveGeminiModels,
  executeAgentToolPlan,
  generateAiImage,
  loadAiVaultConfig,
  maskApiKey,
  normalizeGeminiModelId,
  planTimelineEditsOffline,
  runAiDirectorAgent,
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

test('planTimelineEditsOffline produces valid tool calls for natural Vietnamese prompts and answers greetings conversationally', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 10 }),
  ];
  const res = planTimelineEditsOffline('Thêm đếm ngược 5 giây và cắt ở giữa', clips, 5);
  assert.ok(res.toolCalls.some((t) => t.tool === 'add_motif'));
  assert.ok(res.toolCalls.some((t) => t.tool === 'split_clip'));
  assert.ok(res.toolCalls.some((t) => t.tool === 'add_tack'));

  const chat = planTimelineEditsOffline('Xin chào, bạn có thể làm gì?', clips, 0);
  assert.equal(chat.toolCalls.length, 0);
  assert.ok(chat.replyText.includes('TDO CUT'));
});

test('generateAiImage generates clean offline studio artwork DataURL across aspect ratios', async () => {
  const res = await generateAiImage({
    prompt: 'Sunset cyber studio banner',
    aspectRatio: '16:9',
    style: 'Cinematic',
    vault: { activeProvider: 'gemini', keys: {}, models: {} },
  });
  assert.equal(res.ok, true);
  assert.ok(res.dataUrl.startsWith('data:image/'));
  assert.ok(res.providerUsed.includes('TDO CUT'));
});

test('AI_PROVIDER_CATALOG & maskApiKey expose providers without leaking keys', () => {
  const geminiMeta = AI_PROVIDER_CATALOG.find((p) => p.id === 'gemini');
  assert.ok(geminiMeta);
  assert.equal(geminiMeta.defaultModel, 'gemini-3.8-flash');
  assert.equal(geminiMeta.placeholderKey, 'AQ.... / AIzaSy...');
  assert.deepEqual(geminiMeta.models, [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.8-pro',
    'gemini-2.5-flash',
  ]);
  assert.deepEqual(GEMINI_MODEL_CASCADE, [
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.8-pro',
    'gemini-3-flash-preview',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
  ]);
  assert.ok(!GEMINI_MODEL_CASCADE.includes('gemini-2.0-flash'));
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'anthropic'));
  assert.ok(AI_PROVIDER_CATALOG.some((p) => p.id === 'openai'));
  assert.equal(maskApiKey('AIzaSy1234567890XYZ'), 'AIza••••0XYZ');
  assert.equal(maskApiKey(''), 'Chưa gắn key');
});

test('loadAiVaultConfig strips models/ prefix and migrates retired Gemini models to gemini-3.8-flash', () => {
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
    for (const retired of [
      'gemini-2.0-flash',
      'gemini-2.0-flash-lite',
      'gemini-1.5-pro',
      'models/gemini-2.0-flash',
      'gemini-2.5-flash',
      'models/gemini-2.5-flash-lite',
    ]) {
      assert.equal(normalizeGeminiModelId(retired), 'gemini-3.8-flash');
      store.set(
        'tdo_cut_ai_vault_v1',
        JSON.stringify({
          activeProvider: 'gemini',
          keys: { gemini: 'AQ.TestKey123' },
          models: { gemini: retired },
        })
      );
      const cfg = loadAiVaultConfig();
      assert.equal(cfg.models.gemini, 'gemini-3.8-flash', `Expected migration for ${retired}`);
    }

    store.set(
      'tdo_cut_ai_vault_v1',
      JSON.stringify({
        activeProvider: 'gemini',
        keys: { gemini: 'AQ.TestKey123' },
        models: { gemini: 'models/gemini-2.5-pro' },
      })
    );
    const strippedCfg = loadAiVaultConfig();
    assert.equal(strippedCfg.models.gemini, 'gemini-2.5-pro');
    assert.equal(normalizeGeminiModelId('models/gemini-3.8-pro'), 'gemini-3.8-pro');
  } finally {
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
});

test('runAiDirectorAgent and testAiProviderConnection cascade Gemini models on HTTP 404', async () => {
  const origFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.includes('/models/gemini-3.8-flash:generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'models/gemini-3.8-flash is not found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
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
    return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 500 });
  }) as typeof fetch;

  try {
    const testRes = await testAiProviderConnection('gemini', 'AQ.FakeKey', 'gemini-3.8-flash');
    assert.equal(testRes.ok, true);
    assert.equal(testRes.workingModel, 'gemini-3.5-flash-lite');

    const clips = [createDefaultClip({ id: 'v1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 5 })];
    const agentRes = await runAiDirectorAgent(
      'Review clip',
      clips,
      [],
      { activeProvider: 'gemini', keys: { gemini: 'AQ.FakeKey' }, models: { gemini: 'gemini-3.8-flash' } },
      0
    );
    assert.equal(agentRes.providerUsed, 'Gemini (gemini-3.5-flash-lite)');
    assert.equal(agentRes.replyText, 'OK cascade');
    assert.ok(calledUrls.some((u) => u.includes('gemini-3.8-flash:generateContent')));
    assert.ok(calledUrls.some((u) => u.includes('gemini-3.5-flash-lite:generateContent')));

    const emptyRes = await testAiProviderConnection('gemini', '');
    assert.equal(emptyRes.ok, false);
  } finally {
    globalThis.fetch = origFetch;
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
