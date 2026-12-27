import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHISPER_243_LANGUAGES,
  TTS_VOICE_PRESETS,
  clampSubtitleSegmentsToTimelineEnd,
  balanceCaptionSegments,
  wrapSubtitleLinesByMaxChars,
  searchAndReplaceSubtitles,
  cleanupSubtitlePunctuation,
  parseSrtOrVttToTextClips,
  selectWhisperExecutionProfile,
  encodeFloat32MonoToWavBytes,
  toGoogleTranslateCode,
  collapseWhisperRepetitions,
  splitAudioAtSilenceBoundaries,
  pruneWhisperSliceHallucinations,
  normalizeCjkSpacing,
  cjkSimilarityScore,
  sliceAudioFixed25s,
  pickCloudSttCredentials,
  pickAllCloudSttCredentials,
  transcribeAudioSmart,
  translateSubtitlesBatch,
  clearTranslationCache,
  WHISPER_SILENT_ARTIFACT_RE,
  extractGeminiResponseText,
  parseGeminiSegmentsJson,
  synthesizeCaptionToAudioClip,
  detectTtsActiveSpeechBounds,
  computeDubbingClipTiming,
  sliceAudioAtNaturalPauses,
  alignSubtitleSegmentsToAudioEnergy,
  splitTimedWordsIntoCues,
} from './whisperAutoCaptions.ts';
import { createDefaultClip } from './timelineEngine.ts';

test('WHISPER_243_LANGUAGES and TTS_VOICE_PRESETS expose complete non-empty catalogs', () => {
  assert.ok(WHISPER_243_LANGUAGES.length >= 200, 'Expected full multi-language Whisper catalog');
  assert.ok(WHISPER_243_LANGUAGES.some((l) => l.code === 'vi'));
  assert.ok(WHISPER_243_LANGUAGES.some((l) => l.code === 'en'));
  assert.ok(TTS_VOICE_PRESETS.length >= 2);
  assert.ok(TTS_VOICE_PRESETS.some((p) => p.gender === 'female'));
  assert.ok(TTS_VOICE_PRESETS.some((p) => p.gender === 'male'));
});

test('wrapSubtitleLinesByMaxChars respects word boundaries and line caps', () => {
  const input = 'Đây là câu phụ đề rất dài cần tự động ngắt dòng cho khung hình dọc.';
  const wrapped = wrapSubtitleLinesByMaxChars(input, 22);
  const lines = wrapped.split('\n');
  assert.ok(lines.length >= 2);
  for (const line of lines) {
    assert.ok(line.length <= 26, `Expected wrapped line near cap, got: ${line}`);
  }
  assert.equal(wrapSubtitleLinesByMaxChars('   ', 20), '');
});

test('searchAndReplaceSubtitles handles regex special characters and counts replacements accurately', () => {
  const clips = [
    createDefaultClip({ id: 'c1', name: 'Sub 1', trackIndex: 2, subtitleText: 'Giá $100 (hot) và $100' }),
    createDefaultClip({ id: 'c2', name: 'Video', trackIndex: 0 }),
  ];
  const { clips: updated, replacedCount } = searchAndReplaceSubtitles(clips, '$100', '$99');
  assert.equal(replacedCount, 2);
  assert.equal(updated[0].subtitleText, 'Giá $99 (hot) và $99');
});

test('cleanupSubtitlePunctuation fixes spacing and capitalizes opening letter', () => {
  assert.equal(cleanupSubtitlePunctuation('  xin   chào , thế giới !  '), 'Xin chào, thế giới!');
  assert.equal(cleanupSubtitlePunctuation('chào.bạn'), 'Chào. bạn');
  assert.equal(cleanupSubtitlePunctuation('   '), '');
});

test('parseSrtOrVttToTextClips parses both SubRip and WebVTT formats cleanly', () => {
  const srt = `1\n00:00:00,500 --> 00:00:02,000\nĐoạn mở đầu\n`;
  const fromSrt = parseSrtOrVttToTextClips(srt);
  assert.equal(fromSrt.length, 1);
  assert.equal(fromSrt[0].subtitleText, 'Đoạn mở đầu');
  assert.equal(fromSrt[0].startTime, 0.5);
  assert.equal(fromSrt[0].duration, 1.5);

  const vtt = `WEBVTT\n\n00:01:02.250 --> 00:01:05.000\n<b>Nội dung VTT</b>\n`;
  const fromVtt = parseSrtOrVttToTextClips(vtt);
  assert.equal(fromVtt.length, 1);
  assert.equal(fromVtt[0].subtitleText, 'Nội dung VTT');
  assert.equal(fromVtt[0].startTime, 62.25);
  assert.equal(fromVtt[0].duration, 2.75);
});

test('balanceCaptionSegments splits long sentences into 4-7 word balanced clauses and bridges micro-gaps', () => {
  const input = [
    {
      text: 'Hôm nay chúng ta sẽ cùng khám phá công cụ dựng phim mới và xuất video 4K siêu nét trên trình duyệt.',
      startTime: 0,
      duration: 6.0,
    },
    {
      text: 'Hãy bấm đăng ký ngay nhé.',
      startTime: 6.12,
      duration: 2.0,
    },
  ];
  const balanced = balanceCaptionSegments(input, { bridgeGapSec: 0.2 });
  assert.ok(balanced.length >= 3, 'Expected overlong sentence to split cleanly into readable clauses');
  for (const seg of balanced) {
    const words = seg.text.split(/\s+/).length;
    assert.ok(words >= 2 && words <= 9, `Clause size out of balanced bounds: ${words} words`);
  }
  const penultimate = balanced[balanced.length - 2];
  const last = balanced[balanced.length - 1];
  const gapAfterBridge = Number((last.startTime - (penultimate.startTime + penultimate.duration)).toFixed(2));
  assert.ok(gapAfterBridge >= 0 && gapAfterBridge <= 0.03, `Expected micro-gap bridged cleanly, got ${gapAfterBridge}`);
  assert.ok(TTS_VOICE_PRESETS.every((p) => Boolean(p.style && p.ssmlRate && p.ssmlPitch)));
});

test('selectWhisperExecutionProfile restores #33-#49 base/tiny routing and explicit-only small', () => {
  const desktopGpu = selectWhisperExecutionProfile({
    hasWebGpu: true,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    totalDurationSec: 45,
  });
  assert.equal(desktopGpu.modelId, 'onnx-community/whisper-base');
  assert.equal(desktopGpu.device, 'webgpu');
  assert.equal(desktopGpu.chunkSec, 25);
  assert.equal(desktopGpu.chunkTimeoutMs, 45000);

  const cpuWasmAccurate = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    totalDurationSec: 45,
  });
  assert.equal(cpuWasmAccurate.modelId, 'onnx-community/whisper-base');
  assert.equal(cpuWasmAccurate.device, 'wasm');
  assert.equal(cpuWasmAccurate.chunkSec, 25);
  assert.equal(cpuWasmAccurate.chunkTimeoutMs, 45000);

  const longVideoDesktop = selectWhisperExecutionProfile({
    hasWebGpu: true,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    totalDurationSec: 95,
  });
  assert.equal(longVideoDesktop.modelId, 'Xenova/whisper-tiny');

  const explicitBaseLong = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    whisperModelSize: 'base',
    totalDurationSec: 95,
  });
  assert.equal(explicitBaseLong.modelId, 'onnx-community/whisper-base');

  const mobileWasm = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: true,
    accuracyMode: 'accurate',
    totalDurationSec: 45,
  });
  assert.equal(mobileWasm.modelId, 'Xenova/whisper-tiny');
  assert.equal(mobileWasm.device, 'wasm');
});

test('balanceCaptionSegments splits CJK sentences accurately and WAV encoder emits valid PCM header', () => {
  const cjkInput = [
    {
      text: '今天天气非常好，我们一起去公园散步，顺便聊聊新的视频剪辑项目吧！',
      startTime: 1.0,
      duration: 7.5,
    },
  ];
  const balanced = balanceCaptionSegments(cjkInput);
  assert.ok(balanced.length >= 2, 'Expected long Chinese sentence to split into balanced clauses');
  for (const cue of balanced) {
    assert.ok(cue.text.length <= 18, `CJK cue too long: ${cue.text}`);
    assert.ok(cue.duration >= 0.45);
  }

  const wav = encodeFloat32MonoToWavBytes(new Float32Array([0, 0.5, -0.5, 0.25]), 16000);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.subarray(8, 12)), 'WAVE');
  assert.equal(wav.length, 44 + 8);
  assert.equal(toGoogleTranslateCode('zh'), 'zh-CN');
  assert.equal(toGoogleTranslateCode('vi'), 'vi');
});

test('collapseWhisperRepetitions and balanceCaptionSegments remove Whisper loops and boundary overlaps', () => {
  assert.equal(
    collapseWhisperRepetitions('cảm ơn các bạn cảm ơn các bạn cảm ơn các bạn rất nhiều'),
    'cảm ơn các bạn rất nhiều'
  );
  assert.equal(collapseWhisperRepetitions('你好世界你好世界你好世界'), '你好世界');
  assert.equal(collapseWhisperRepetitions('请订阅请订阅请订阅'), '');
  assert.equal(collapseWhisperRepetitions('Thanks for watching!'), '');
  assert.equal(collapseWhisperRepetitions('啊啊啊啊'), '啊');
  assert.equal(collapseWhisperRepetitions('哈哈'), '哈哈');
  assert.equal(collapseWhisperRepetitions('对吧。哈哈。对吧。哈哈。'), '对吧。哈哈。');
  for (const artifact of ['优优独播剧场', '字幕制作', '请订阅', '请不吝点赞', '音乐', '音乐。', '纯音乐', '♪', '♪ 音乐 ♪']) {
    assert.equal(collapseWhisperRepetitions(artifact), '', `Expected artifact filtered: ${artifact}`);
    assert.ok(WHISPER_SILENT_ARTIFACT_RE.test(artifact) || artifact.includes('♪'));
  }
  assert.equal(collapseWhisperRepetitions('音乐很好听'), '音乐很好听');

  const repeatedChunks = [
    { text: 'Hôm nay chúng ta sẽ đi công viên', startTime: 0, duration: 2.8 },
    { text: 'chúng ta sẽ đi công viên cùng nhau', startTime: 2.6, duration: 2.5 },
    { text: 'Hôm nay chúng ta sẽ đi công viên', startTime: 3.1, duration: 2.0 },
  ];
  const deduped = balanceCaptionSegments(repeatedChunks);
  const joined = deduped.map((d) => d.text).join(' ');
  assert.equal((joined.match(/công viên/gi) || []).length, 1);

  const smallProfile = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    whisperModelSize: 'small',
    totalDurationSec: 60,
  });
  assert.equal(smallProfile.modelId, 'Xenova/whisper-small');

  // Synthesize 24s audio: silence 0..2s, tone 2..11s, quiet pause 11..13s, tone 13..22s, silence 22..24s
  const sr = 16000;
  const pcm = new Float32Array(24 * sr);
  for (let i = 2 * sr; i < 11 * sr; i++) pcm[i] = 0.25 * Math.sin(i * 0.08);
  for (let i = 13 * sr; i < 22 * sr; i++) pcm[i] = 0.25 * Math.sin(i * 0.08);
  const slices = splitAudioAtSilenceBoundaries(pcm, 9, 16, sr);
  assert.ok(slices.length >= 2);
  assert.ok(slices[0].speechStartSec >= 1.9 && slices[0].speechStartSec <= 2.1);
  assert.ok(slices[0].endSample / sr >= 11 && slices[0].endSample / sr <= 13.5);

  const zhCpuWasmProfile = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    language: 'zh',
    totalDurationSec: 60,
  });
  assert.equal(zhCpuWasmProfile.modelId, 'onnx-community/whisper-base');

  const zhWebGpuProfile = selectWhisperExecutionProfile({
    hasWebGpu: true,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    language: 'zh',
    totalDurationSec: 60,
  });
  assert.equal(zhWebGpuProfile.modelId, 'onnx-community/whisper-base');
  assert.equal(zhWebGpuProfile.device, 'webgpu');

  const gapped = balanceCaptionSegments([
    { text: 'Câu đầu tiên.', startTime: 0, duration: 1.5 },
    { text: 'Câu tiếp theo.', startTime: 3.0, duration: 1.5 },
  ]);
  assert.equal(gapped[0].duration, 1.5);

  // Continuous speech across 95% of clip must never be dropped by adaptive VAD floor
  const continuousPcm = new Float32Array(10 * sr);
  for (let i = Math.round(0.2 * sr); i < Math.round(9.7 * sr); i++) {
    continuousPcm[i] = 0.2 * Math.sin(i * 0.07);
  }
  const contSlices = splitAudioAtSilenceBoundaries(continuousPcm, 4, 14, sr);
  assert.ok(contSlices.length >= 1, 'Expected continuous speech to produce active slices');
});

test('(a) pruneWhisperSliceHallucinations prunes >=4 runaway spam non-destructively and never returns [] on fast speech', () => {
  // 70 identical 0.3s strips in 24s slice -> collapsed non-destructively to 1 occurrence per group (2 total, never 0)
  const spam70 = Array.from({ length: 70 }, (_, i) => ({
    text: i % 2 === 0 ? '哈哈' : '对吧',
    timestamp: [Number((i * 0.34).toFixed(2)), Number((i * 0.34 + 0.3).toFixed(2))] as [number, number],
  }));
  const prunedSpam = pruneWhisperSliceHallucinations(spam70, 24);
  assert.equal(prunedSpam.length, 2, 'Expected 70-chunk loop collapsed to 1 per unique group without wiping to []');

  // Mixed slice: 2 genuine sentences followed by 60 BGM spam strips
  const mixed = [
    { text: '今天天气非常好，我们去公园散步。', timestamp: [0.2, 3.4] as [number, number] },
    { text: '顺便买两杯冰咖啡吧。', timestamp: [3.6, 6.2] as [number, number] },
    ...Array.from({ length: 60 }, (_, i) => ({
      text: '呜呜呜',
      timestamp: [Number((7.0 + i * 0.3).toFixed(2)), Number((7.28 + i * 0.3).toFixed(2))] as [number, number],
    })),
  ];
  const prunedMixed = pruneWhisperSliceHallucinations(mixed, 25);
  assert.ok(prunedMixed.length >= 2 && prunedMixed.length <= 3);
  assert.equal(prunedMixed[0].clean, '今天天气非常好，我们去公园散步。');
  assert.equal(prunedMixed[1].clean, '顺便买两杯冰咖啡吧。');

  // Fast speech (> 2.2 chunks/sec) with 25 distinct short phrases and 2x natural repeats -> NEVER return []
  const fastSpeech = Array.from({ length: 25 }, (_, i) => ({
    text: `第${i + 1}句台词`,
    timestamp: [Number((i * 0.38).toFixed(2)), Number((i * 0.38 + 0.32).toFixed(2))] as [number, number],
  }));
  const prunedFast = pruneWhisperSliceHallucinations(fastSpeech, 10);
  assert.equal(prunedFast.length, 25, 'Expected fast distinct speech never dropped or wiped to []');

  // Count = 2 or 3 non-consecutive occurrences must NOT be deleted to 0
  const twoOccurrences = [
    { text: '你说得对', timestamp: [0.2, 1.0] as [number, number] },
    { text: '我觉得也是', timestamp: [1.1, 2.0] as [number, number] },
    { text: '你说得对', timestamp: [2.1, 3.0] as [number, number] },
  ];
  assert.equal(pruneWhisperSliceHallucinations(twoOccurrences, 3.2).length, 3);
});

test('(b) CJK spacing normalization, fragment merging (>= 5 CJK chars), and orphan post-pass', () => {
  assert.equal(normalizeCjkSpacing('你 好 吗 ， 今 天 去 公 园 ！'), '你好吗，今天去公园！');

  // Tiny 1-2 char fragments with sentence punctuation and pauses up to 0.75s must coalesce
  const fragments = [
    { text: '他们。', startTime: 0.0, duration: 0.55 },
    { text: '对吧？', startTime: 0.85, duration: 0.5 },
    { text: '我', startTime: 1.65, duration: 0.45 },
    { text: '今天去公园。', startTime: 2.35, duration: 1.4 },
  ];
  const merged = balanceCaptionSegments(fragments);
  assert.ok(merged.length >= 1 && merged.length <= 2);
  for (const cue of merged) {
    const cjkOnly = cue.text.replace(/[^\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, '');
    assert.ok(cjkOnly.length >= 5, `Expected merged CJK clause >= 5 chars, got "${cue.text}"`);
    assert.ok(cue.duration >= 0.7, `Expected merged cue duration >= 0.7s, got ${cue.duration}`);
  }

  // Comma with <= 4 char left/right side must not split into a tiny orphan
  const commaCues = balanceCaptionSegments([
    { text: '好，今天天气非常好，我们一起去公园散步吧！', startTime: 0, duration: 5.0 },
  ]);
  for (const cue of commaCues) {
    const cjkOnly = cue.text.replace(/[^\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, '');
    assert.ok(cjkOnly.length >= 4, `Comma split produced tiny CJK orphan: "${cue.text}"`);
  }
});

test('(c) sustained >3.5s duplicate echo suppression, 10-cue lookback, and short CJK similarity', () => {
  // Identical echo repeating every 1.4s for 14s (would previously re-enter every ~3.9s)
  const sustainedEchoes = Array.from({ length: 10 }, (_, i) => ({
    text: '他们对吧',
    startTime: i * 1.4,
    duration: 0.6,
  }));
  const dedupedSustained = balanceCaptionSegments(sustainedEchoes);
  assert.equal(dedupedSustained.length, 1, 'Expected sustained >3.5s duplicate spam collapsed to 1 cue');

  // 4-cycle interleaved loop (A, B, C, D, A, B) exceeds old 3-segment lookback
  const cycle4 = [
    { text: '第一句台词内容非常长', startTime: 0.0, duration: 1.2 },
    { text: '第二段解说继续往前走', startTime: 1.3, duration: 1.2 },
    { text: '第三部分画面切换过来', startTime: 2.6, duration: 1.2 },
    { text: '第四个结论总结得很好', startTime: 3.9, duration: 1.2 },
    { text: '第一句台词内容非常长', startTime: 5.2, duration: 1.2 },
    { text: '第二段解说继续往前走', startTime: 6.5, duration: 1.2 },
  ];
  const dedupedCycle = balanceCaptionSegments(cycle4);
  assert.equal(dedupedCycle.length, 4, 'Expected 10-segment lookback to drop 4-cycle repeats');

  // Distinct short CJK phrases ("我知道" vs "我不知道", "他们对吧" vs "他们对啊") must NEVER be deleted
  assert.ok(cjkSimilarityScore('我知道', '我不知道') < 0.90);
  const distinctShortCjk = balanceCaptionSegments([
    { text: '我知道', startTime: 0.0, duration: 1.0 },
    { text: '我不知道', startTime: 2.0, duration: 1.1 },
  ]);
  assert.equal(distinctShortCjk.length, 2, 'Expected "我知道" and "我不知道" both preserved');

  const distinctShortCjk2 = balanceCaptionSegments([
    { text: '他们对吧', startTime: 0.0, duration: 1.2 },
    { text: '他们对啊', startTime: 2.2, duration: 1.2 },
  ]);
  assert.equal(distinctShortCjk2.length, 2, 'Expected distinct <6-char CJK phrases preserved');
});

test('(d) non-Gemini vault proxy passes catalog default model & deduplicates cached lines', async (t) => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  t.after(() => {
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
    clearTranslationCache();
  });

  // 1. Groq vault without custom model -> must send llama-3.3-70b-versatile and dedupe repeated/spaced CJK lines
  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({ activeProvider: 'groq', keys: { groq: 'gsk_test_123' }, models: {} })
  );
  const proxyPayloads: any[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input);
    if (url === '/api/ai-proxy') {
      const body = JSON.parse(String(init?.body || '{}'));
      proxyPayloads.push(body);
      const count = String(body.userPrompt || '').split('\n').filter(Boolean).length;
      const fakeResp =
        count === 1 ? ['Chào buổi sáng'] : ['Xin chào', 'Tạm biệt'];
      return new Response(JSON.stringify({ ok: true, text: JSON.stringify(fakeResp) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const groqOut = await translateSubtitlesBatch(['你 好', '你好', '你好', '再见'], 'vi', 'zh');
  assert.equal(proxyPayloads.length, 1);
  assert.equal(proxyPayloads[0].provider, 'groq');
  assert.equal(proxyPayloads[0].model, 'llama-3.3-70b-versatile');
  assert.equal(proxyPayloads[0].userPrompt, '0: 你好\n1: 再见');
  assert.deepEqual(groqOut, ['Xin chào', 'Xin chào', 'Xin chào', 'Tạm biệt']);

  // Second identical batch hits cache -> 0 new fetch calls
  const groqCached = await translateSubtitlesBatch(['你好', '再见'], 'vi', 'zh');
  assert.equal(proxyPayloads.length, 1);
  assert.deepEqual(groqCached, ['Xin chào', 'Tạm biệt']);

  // 2. OpenRouter vault -> must pass openrouter default model google/gemini-2.5-flash
  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({ activeProvider: 'openrouter', keys: { openrouter: 'sk-or-test' }, models: {} })
  );
  const orOut = await translateSubtitlesBatch(['早上好'], 'vi', 'zh');
  assert.equal(proxyPayloads[1].provider, 'openrouter');
  assert.equal(proxyPayloads[1].model, 'google/gemini-2.5-flash');
  assert.deepEqual(orOut, ['Chào buổi sáng']);

  // 2b. OpenAI & Anthropic vault -> pass catalog default models gpt-4o-mini & claude-sonnet-4-20250514
  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({ activeProvider: 'openai', keys: { openai: 'sk-openai-test' }, models: {} })
  );
  await translateSubtitlesBatch(['晚安'], 'vi', 'zh');
  assert.equal(proxyPayloads[2].provider, 'openai');
  assert.equal(proxyPayloads[2].model, 'gpt-4o-mini');

  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({ activeProvider: 'anthropic', keys: { anthropic: 'sk-ant-test' }, models: {} })
  );
  await translateSubtitlesBatch(['谢谢'], 'vi', 'zh');
  assert.equal(proxyPayloads[3].provider, 'anthropic');
  assert.equal(proxyPayloads[3].model, 'claude-sonnet-4-20250514');

  // 3. No vault key -> /api/translate receives only deduplicated unique lines (not 70 repeats)
  clearTranslationCache();
  store.clear();
  const translatePayloads: any[] = [];
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(input);
    if (url === '/api/translate') {
      const body = JSON.parse(String(init?.body || '{}'));
      translatePayloads.push(body);
      return new Response(
        JSON.stringify({ ok: true, translated: ['Đúng không', 'Hôm nay thời tiết đẹp'] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const seventyPlusOne = [...Array(70).fill('对 吧'), '今天天气好'];
  const srvOut = await translateSubtitlesBatch(seventyPlusOne, 'vi', 'zh');
  assert.equal(translatePayloads.length, 1);
  assert.deepEqual(translatePayloads[0].lines, ['对吧', '今天天气好']);
  assert.equal(srvOut.length, 71);
  assert.equal(srvOut[0], 'Đúng không');
  assert.equal(srvOut[69], 'Đúng không');
  assert.equal(srvOut[70], 'Hôm nay thời tiết đẹp');
});

test('splitAudioAtSilenceBoundaries rejects steady BGM/hiss while preserving speech over BGM', () => {
  const sr = 16000;
  // Pure steady 6kHz hiss / non-vocal BGM across 8s -> rejected
  const hissPcm = new Float32Array(8 * sr);
  for (let i = 0; i < hissPcm.length; i++) {
    hissPcm[i] = 0.08 * Math.sin((2 * Math.PI * 6200 * i) / sr);
  }
  assert.equal(splitAudioAtSilenceBoundaries(hissPcm, 4, 14, sr).length, 0);

  // Speech burst (0.22 amp @ 350Hz) 1..6s over continuous steady quiet BGM (0.025 amp @ 280Hz) 0..16s
  const bgmWithSpeech = new Float32Array(16 * sr);
  for (let i = 0; i < bgmWithSpeech.length; i++) {
    bgmWithSpeech[i] = 0.025 * Math.sin((2 * Math.PI * 280 * i) / sr);
  }
  for (let i = 1 * sr; i < 6 * sr; i++) {
    const syllabicMod = 0.5 + 0.5 * Math.sin((2 * Math.PI * 4 * i) / sr);
    bgmWithSpeech[i] += 0.22 * syllabicMod * Math.sin((2 * Math.PI * 350 * i) / sr);
  }
  const slices = splitAudioAtSilenceBoundaries(bgmWithSpeech, 4, 14, sr);
  assert.equal(slices.length, 1, 'Expected only speech island kept and steady BGM tail rejected');
  assert.ok(slices[0].speechStartSec >= 0.8 && slices[0].speechStartSec <= 1.3);
  assert.ok(slices[0].speechEndSec >= 5.5 && slices[0].speechEndSec <= 6.3);
});

test('VAD preserves <3%-silence jump-cut speech, softer speakers, and Korean Hangul spacing', () => {
  const sr = 16000;
  // 1. Jump-cut speech with only 0.1s (<1%) silence in 10s at 0.11 amp (~0.08 RMS)
  const jumpCut = new Float32Array(10 * sr);
  for (let i = Math.round(0.1 * sr); i < jumpCut.length; i++) {
    jumpCut[i] = 0.11 * Math.sin((2 * Math.PI * 260 * i) / sr);
  }
  assert.ok(
    splitAudioAtSilenceBoundaries(jumpCut, 4, 14, sr).length >= 1,
    'Expected <3%-silence jump-cut speech to remain active'
  );

  // 2. Quiet room tone (0.017 amp -> ~0.012 RMS) + loud speaker (0.35 amp) + soft speaker (0.05 amp -> ~0.035 RMS)
  const mixedSpeakers = new Float32Array(14 * sr);
  for (let i = 0; i < mixedSpeakers.length; i++) {
    mixedSpeakers[i] = 0.017 * Math.sin((2 * Math.PI * 220 * i) / sr);
  }
  for (let i = 1 * sr; i < 4 * sr; i++) {
    const mod = 0.6 + 0.4 * Math.sin((2 * Math.PI * 4 * i) / sr);
    mixedSpeakers[i] += 0.35 * mod * Math.sin((2 * Math.PI * 340 * i) / sr);
  }
  for (let i = 7 * sr; i < 11 * sr; i++) {
    const mod = 0.6 + 0.4 * Math.sin((2 * Math.PI * 4 * i) / sr);
    mixedSpeakers[i] += 0.05 * mod * Math.sin((2 * Math.PI * 340 * i) / sr);
  }
  const speakerSlices = splitAudioAtSilenceBoundaries(mixedSpeakers, 3, 14, sr);
  assert.ok(speakerSlices.length >= 2, `Expected both loud and soft speakers kept, got ${speakerSlices.length}`);

  // 3. Korean Hangul word spaces must be preserved across normalizeCjkSpacing & balanceCaptionSegments
  const korean = '오늘 날씨가 정말 좋네요';
  assert.equal(normalizeCjkSpacing(korean), korean);
  const koBalanced = balanceCaptionSegments([
    { text: '오늘 날씨가', startTime: 0, duration: 0.9 },
    { text: '정말 좋네요', startTime: 1.0, duration: 1.0 },
  ]);
  assert.equal(koBalanced.length, 1);
  assert.equal(koBalanced[0].text, '오늘 날씨가 정말 좋네요');
});

test('sliceAudioFixed25s preserves soft speech and bright speech without VAD dropping, skipping only dead silence', () => {
  const sr = 16000;
  const pcm = new Float32Array(60 * sr);
  // 0..25s: very soft speech (0.004 peak >= 0.0005)
  for (let i = 1 * sr; i < 10 * sr; i++) pcm[i] = 0.004 * Math.sin(i * 0.1);
  // 25..50s: literal dead silence (< 0.0005)
  // 50..60s: bright high-ZCR speech
  for (let i = 51 * sr; i < 58 * sr; i++) pcm[i] = 0.08 * Math.sin((2 * Math.PI * 3800 * i) / sr);

  const slices = sliceAudioFixed25s(pcm, 25, sr);
  assert.equal(slices.length, 2, 'Expected 0..25s soft speech and 50..60s slice preserved while dead silence skipped');
  assert.equal(slices[0].startSample, 0);
  assert.equal(slices[0].endSample, 25 * sr);
  assert.equal(slices[1].startSample, 50 * sr);
  assert.equal(slices[1].endSample, 60 * sr);
});

test('pickCloudSttCredentials redirects gemini-4-argon -> gemini-4-carbon, migrates legacy 2.0 -> gemini-4-hydrogen, and preserves Gemini 4 / 3.x models', () => {
  const prevStorage = (globalThis as any).localStorage;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  try {
    store.set(
      'tdo_cut_ai_vault_v1',
      JSON.stringify({
        activeProvider: 'gemini',
        keys: { gemini: 'AIzaTestKey', groq: 'gsk_test' },
        models: { gemini: 'gemini-2.0-flash', groq: 'llama-3.3-70b-versatile' },
      })
    );
    const primary = pickCloudSttCredentials();
    assert.ok(primary);
    assert.equal(primary.provider, 'gemini');
    assert.equal(primary.model, 'gemini-4-hydrogen');

    const all = pickAllCloudSttCredentials();
    assert.equal(all.length, 2);
    assert.equal(all[0].provider, 'gemini');
    assert.equal(all[1].provider, 'groq');
    assert.equal(all[1].model, 'whisper-large-v3-turbo');

    // Retired gemini-4-argon redirects -> gemini-4-carbon
    store.set(
      'tdo_cut_ai_vault_v1',
      JSON.stringify({
        activeProvider: 'gemini',
        keys: { gemini: 'AIzaTestKey' },
        models: { gemini: 'gemini-4-argon' },
      })
    );
    assert.equal(pickCloudSttCredentials()?.model, 'gemini-4-carbon');

    // Preserves explicit Gemini 4 and Gemini 3.x models sticky
    for (const model of [
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-pro',
    ]) {
      store.set(
        'tdo_cut_ai_vault_v1',
        JSON.stringify({
          activeProvider: 'gemini',
          keys: { gemini: 'AIzaTestKey' },
          models: { gemini: model },
        })
      );
      assert.equal(pickCloudSttCredentials()?.model, model);
    }
  } finally {
    (globalThis as any).localStorage = prevStorage;
  }

  // balanceCaptionSegments preserves translatedText even when splitting long bilingual sentences
  const splitBilingual = balanceCaptionSegments([
    {
      text: '今天天气非常好，我们一起去公园散步，顺便聊聊新的视频剪辑项目吧！',
      translatedText: 'Hôm nay thời tiết rất đẹp, chúng ta cùng đi dạo công viên, nhân tiện bàn về dự án dựng video mới nhé!',
      startTime: 0,
      duration: 8.0,
    },
  ]);
  assert.ok(splitBilingual.length >= 2);
  for (const cue of splitBilingual) {
    assert.ok(cue.translatedText && cue.translatedText.trim().length > 0, `Missing translatedText on split cue: ${cue.text}`);
  }
});

test('transcribeAudioSmart & translateSubtitlesBatch cascade Gemini models on 404 and fall back across vault providers', async (t) => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  t.after(() => {
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
    clearTranslationCache();
  });

  // 1. /api/transcribe returns 404 -> direct browser Gemini 4-hydrogen -> 404 -> cascade to gemini-3.5-flash-lite
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AIzaTestCascade' },
      models: { gemini: 'gemini-2.0-flash' },
    })
  );
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    calledUrls.push(url);
    if (url === '/api/transcribe') {
      return new Response(JSON.stringify({ ok: false, error: 'Not Found' }), { status: 404 });
    }
    if (url.includes('models/gemini-3.5-flash-lite:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      { startTime: 0.1, duration: 2.2, text: 'Xin chào mọi người', translatedText: 'Hello everyone' },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes(':generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const pcm = new Float32Array(16000 * 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.1 * Math.sin(i * 0.05);
  const res = await transcribeAudioSmart(pcm, 0, {
    language: 'vi',
    engineMode: 'cloud',
    bilingual: true,
    translateToLang: 'en',
  });
  assert.equal(res.segments.length, 1);
  assert.equal(res.segments[0].text, 'Xin chào mọi người');
  assert.equal(res.segments[0].translatedText, 'Hello everyone');
  assert.ok(res.engineUsed.includes('gemini-3.5-flash-lite'));
  assert.ok(calledUrls.some((u) => u.includes('models/gemini-4-hydrogen:generateContent')));
  assert.ok(calledUrls.some((u) => u.includes('models/gemini-3.8-flash:generateContent')));
  assert.ok(!calledUrls.some((u) => u.includes('gemini-2.0-flash')));
  assert.ok(!calledUrls.some((u) => u.includes('gemini-4-argon')));

  // 2. translateSubtitlesBatch cascades Gemini 404 -> Groq vault fallback before /api/translate
  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AIzaBad', groq: 'gsk_backup' },
      models: { gemini: 'gemini-2.0-flash' },
    })
  );
  const translateUrls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    const hostname = (() => {
      try {
        return new URL(url, 'http://localhost').hostname.toLowerCase();
      } catch {
        return '';
      }
    })();
    translateUrls.push(url);
    if (hostname === 'generativelanguage.googleapis.com') {
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
    }
    if (url === '/api/ai-proxy') {
      return new Response(JSON.stringify({ ok: true, text: JSON.stringify(['Xin chào']) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const translated = await translateSubtitlesBatch(['你好'], 'vi', 'zh');
  assert.deepEqual(translated, ['Xin chào']);
  assert.ok(!translateUrls.some((u) => u.includes('gemini-2.0-flash')));

  // 3. Live GET /v1beta/models?key=... rescue when all static cascade models return 404 (STT & translate)
  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AQ.TestLiveKey' },
      models: { gemini: 'gemini-2.5-flash' },
    })
  );
  const rescueUrls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    rescueUrls.push(url);
    if (url === '/api/transcribe') {
      return new Response(JSON.stringify({ ok: false, error: 'Not Found' }), { status: 404 });
    }
    if (url.includes('/v1beta/models?key=')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/imagen-3.0-generate-002', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.9-flash', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('models/gemini-3.9-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([{ startTime: 0.2, duration: 1.8, text: 'Live rescued audio' }]),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes(':generateContent?key=')) {
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const rescuedStt = await transcribeAudioSmart(pcm, 0, {
    language: 'en',
    engineMode: 'cloud',
    bilingual: false,
  });
  assert.equal(rescuedStt.segments[0].text, 'Live rescued audio');
  assert.ok(rescuedStt.engineUsed.includes('gemini-3.9-flash'));
  assert.ok(rescueUrls.some((u) => u.includes('/v1beta/models?key=AQ.TestLiveKey')));
  assert.ok(!rescueUrls.some((u) => u.includes('gemini-embedding') || u.includes('imagen') || u.includes('-tts') || u.includes('gemini-2.0-flash')));

  // Live GET /v1beta/models?key=... rescue for translateSubtitlesBatch when static cascade returns 404
  const translateRescueUrls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    translateRescueUrls.push(url);
    if (url.includes('/v1beta/models?key=')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-3.9-pro', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('models/gemini-3.9-pro:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(['Xin chào thế giới']) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes(':generateContent?key=')) {
      return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const rescuedTranslated = await translateSubtitlesBatch(['Hello world'], 'vi', 'en');
  assert.deepEqual(rescuedTranslated, ['Xin chào thế giới']);
  assert.ok(translateRescueUrls.some((u) => u.includes('/v1beta/models?key=AQ.TestLiveKey')));
  assert.ok(translateRescueUrls.some((u) => u.includes('models/gemini-3.9-pro:generateContent')));

  // Also test primary error preservation when all cascade + live models fail (e.g. primary 429, fallback 404)
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AQ.TestLiveKey' },
      models: { gemini: 'gemini-4-hydrogen' },
    })
  );
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url === '/api/transcribe') {
      return new Response(JSON.stringify({ ok: false, error: 'Not Found' }), { status: 404 });
    }
    if (url.includes('models/gemini-4-hydrogen:generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'Quota exceeded primary' } }), { status: 429 });
    }
    return new Response(JSON.stringify({ error: { message: 'Fallback model not found' } }), { status: 404 });
  }) as typeof fetch;

  await assert.rejects(
    () =>
      transcribeAudioSmart(pcm, 0, {
        language: 'en',
        engineMode: 'cloud',
      }),
    /gemini-4-hydrogen: Quota exceeded primary/
  );
});

test('Gemini thinking-part extraction, wrapped JSON unwrapping & empty-proxy direct rescue emit valid captions', async (t) => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  t.after(() => {
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
    clearTranslationCache();
  });

  // 1. extractGeminiResponseText skips thought:true parts
  const extracted = extractGeminiResponseText({
    candidates: [
      {
        content: {
          parts: [
            { thought: true, text: 'Let me carefully analyze the audio...' },
            { text: '{"segments":[{"start":"00:01.5","end":"00:04.0","transcript":"Xin chào các bạn","translation":"Hello everyone"}]}' },
          ],
        },
      },
    ],
  });
  const parsedWrapped = parseGeminiSegmentsJson(extracted);
  assert.equal(parsedWrapped.length, 1);
  assert.equal(parsedWrapped[0].startTime, 1.5);
  assert.equal(parsedWrapped[0].duration, 2.5);
  assert.equal(parsedWrapped[0].text, 'Xin chào các bạn');
  assert.equal(parsedWrapped[0].translatedText, 'Hello everyone');

  // 2. /api/transcribe returning { ok: true, segments: [] } rescues via direct Gemini & emits non-empty segments
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AIzaRescueEmptyProxy' },
      models: { gemini: 'gemini-3.8-flash' },
    })
  );
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    if (url === '/api/transcribe') {
      return new Response(JSON.stringify({ ok: true, provider: 'gemini', segments: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('models/gemini-3.8-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: 'Thinking about timestamps...' },
                  {
                    text: JSON.stringify({
                      captions: [
                        { startTime: 0.2, duration: 2.1, text: 'Chào mừng trở lại', translatedText: 'Welcome back' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  }) as typeof fetch;

  const pcm = new Float32Array(16000 * 3);
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.15 * Math.sin(i * 0.06);
  const res = await transcribeAudioSmart(pcm, 0, {
    language: 'vi',
    engineMode: 'cloud',
    bilingual: true,
    translateToLang: 'en',
  });
  assert.equal(res.segments.length, 1);
  assert.equal(res.segments[0].text, 'Chào mừng trở lại');
  assert.equal(res.segments[0].translatedText, 'Welcome back');
});

test('transcribeAudioSmart & translateSubtitlesBatch fast-jump on first 404 and persist workingModels.gemini', async (t) => {
  const prevStorage = (globalThis as any).localStorage;
  const prevFetch = globalThis.fetch;
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
  };
  t.after(() => {
    (globalThis as any).localStorage = prevStorage;
    globalThis.fetch = prevFetch;
    clearTranslationCache();
  });

  // 1. Fresh key with gemini-4-hydrogen (404) -> immediate live discovery -> gemini-2.5-flash succeeds in 2 generateContent calls
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AQ.FastCaptionKey' },
      models: { gemini: 'gemini-4-hydrogen' },
    })
  );

  const sttUrls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    sttUrls.push(url);
    if (url === '/api/transcribe') {
      return new Response(JSON.stringify({ ok: false, error: 'Not Found' }), { status: 404 });
    }
    if (url.includes('/v1beta/models?key=AQ.FastCaptionKey')) {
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
    if (url.includes('models/gemini-2.5-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify([{ startTime: 0.1, duration: 2.0, text: 'Phụ đề siêu nhanh' }]) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
  }) as typeof fetch;

  const pcm = new Float32Array(16000 * 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.12 * Math.sin(i * 0.05);
  const sttRes = await transcribeAudioSmart(pcm, 0, {
    language: 'vi',
    engineMode: 'cloud',
    bilingual: false,
  });
  assert.equal(sttRes.segments[0].text, 'Phụ đề siêu nhanh');
  assert.ok(sttRes.engineUsed.includes('gemini-2.5-flash'));

  const sttGenCalls = sttUrls.filter((u) => u.includes(':generateContent'));
  assert.equal(sttGenCalls.length, 2, `Expected fast jump (2 generateContent calls), got ${sttGenCalls.length}`);
  assert.ok(!sttUrls.some((u) => u.includes('gemini-4-neon') || u.includes('gemini-3.8-flash')));

  // Vault now has workingModels.gemini === 'gemini-2.5-flash' while keeping models.gemini sticky
  const persistedRaw = JSON.parse(store.get('tdo_cut_ai_vault_v1') || '{}');
  assert.equal(persistedRaw.models.gemini, 'gemini-4-hydrogen');
  assert.equal(persistedRaw.workingModels.gemini, 'gemini-2.5-flash');
  assert.deepEqual(persistedRaw.discoveredGeminiModels, ['gemini-2.5-flash', 'gemini-2.5-flash-lite']);

  // 2. Subsequent translateSubtitlesBatch jumps straight from gemini-4-hydrogen (404) -> persisted workingModels.gemini (200) without re-fetching /v1beta/models
  clearTranslationCache();
  const trUrls: string[] = [];
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    trUrls.push(url);
    if (url.includes('models/gemini-2.5-flash:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(['Super fast captions']) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
  }) as typeof fetch;

  const trOut = await translateSubtitlesBatch(['Phụ đề siêu nhanh'], 'en', 'vi');
  assert.deepEqual(trOut, ['Super fast captions']);
  assert.equal(trUrls.filter((u) => u.includes(':generateContent')).length, 2);
  assert.ok(!trUrls.some((u) => u.includes('/v1beta/models?key=')));
  assert.ok(!trUrls.some((u) => u.includes('gemini-4-neon') || u.includes('gemini-3.8-flash')));
});

test('clampSubtitleSegmentsToTimelineEnd clamps trailing cue to video/audio end without tail overflow', () => {
  const raw = [
    { startTime: 0.2, duration: 2.4, text: 'Câu một.' },
    { startTime: 8.6, duration: 2.1, text: 'Câu cuối hơi tràn ra ngoài.' },
    { startTime: 10.05, duration: 0.8, text: 'Hư vô sau kết thúc' },
  ];
  const clamped = clampSubtitleSegmentsToTimelineEnd(raw, 10.0);
  assert.equal(clamped.length, 2);
  assert.equal(clamped[0].startTime, 0.2);
  assert.equal(clamped[0].duration, 2.4);
  assert.equal(clamped[1].startTime, 8.6);
  assert.equal(clamped[1].duration, 1.4);
  assert.ok(clamped[1].startTime + clamped[1].duration <= 10.0);
});

test('Auto & Cloud REST caption modes use accurate 3.1-flash-lite REST even when Live model is selected in Vault', async () => {
  const origFetch = globalThis.fetch;
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    },
  });
  clearTranslationCache();
  store.set(
    'tdo_cut_ai_vault_v1',
    JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AQ.AutoAccurateKey' },
      models: { gemini: 'gemini-4-live' },
      workingModels: { gemini: 'gemini-2.5-flash-native-audio-preview-12-2025' },
    })
  );

  const hitUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    hitUrls.push(url);
    if (url.includes('/api/transcribe')) {
      return new Response(JSON.stringify({ error: 'Offline' }), { status: 404 });
    }
    if (url.includes('models/gemini-3.1-flash-lite:generateContent')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      {
                        startTime: 0.1,
                        duration: 1.8,
                        text: '妈妈买什么',
                        translatedText: 'Mẹ mua gì thế ạ',
                      },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
  }) as typeof fetch;

  try {
    const pcm = new Float32Array(16000);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i * 0.1) * 0.3;
    const res = await transcribeAudioSmart(pcm, 0, {
      language: 'zh',
      engineMode: 'auto',
      bilingual: true,
      translateToLang: 'vi',
    });
    assert.equal(res.segments.length, 1);
    assert.equal(res.segments[0].text, '妈妈买什么');
    assert.equal(res.segments[0].translatedText, 'Mẹ mua gì thế ạ');
    assert.ok(hitUrls.some((u) => u.includes('models/gemini-3.1-flash-lite:generateContent')));
  } finally {
    globalThis.fetch = origFetch;
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
});

test('balanceCaptionSegments with preserveCueBoundaries keeps future words out of earlier paused cues', () => {
  const cues = [
    { startTime: 0.5, duration: 0.7, text: '妈妈' },
    { startTime: 1.9, duration: 1.1, text: '买什么？' },
  ];
  const preserved = balanceCaptionSegments(cues, {
    preserveCueBoundaries: true,
    bridgeGapSec: 0,
    maxCjkChars: 16,
  });
  assert.equal(preserved.length, 2);
  assert.equal(preserved[0].text, '妈妈');
  assert.equal(preserved[0].startTime, 0.5);
  assert.equal(preserved[1].text, '买什么？');
  assert.equal(preserved[1].startTime, 1.9);
});

test('extractTimelineAudio16kHzMono, transcribeAudioWithWhisper, and translateSubtitlesBatch abort immediately on signal', async () => {
  const { extractTimelineAudio16kHzMono, transcribeAudioWithWhisper, translateSubtitlesBatch } = await import('./whisperAutoCaptions.ts');
  const ctrl = new AbortController();
  ctrl.abort();

  await assert.rejects(
    () => extractTimelineAudio16kHzMono([], undefined, ctrl.signal),
    /CANCELLED_BY_USER/
  );
  await assert.rejects(
    () => transcribeAudioWithWhisper(new Float32Array(1600), 0, { signal: ctrl.signal }),
    /CANCELLED_BY_USER/
  );
  await assert.rejects(
    () => translateSubtitlesBatch(['Hello'], 'vi', 'en', undefined, ctrl.signal),
    /CANCELLED_BY_USER/
  );
});

test('synthesizeCaptionToAudioClip caches server responses and returns distinct blob URLs on repeated phrases', async () => {
  const origFetch = globalThis.fetch;
  const origCreateUrl = URL.createObjectURL;
  let fetchCount = 0;
  let blobSeq = 0;
  const fakeMp3 = new Uint8Array(320).fill(0x41);

  globalThis.fetch = (async () => {
    fetchCount += 1;
    return new Response(fakeMp3, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  }) as typeof fetch;
  URL.createObjectURL = (() => `blob:test-tts-${++blobSeq}`) as typeof URL.createObjectURL;

  try {
    const first = await synthesizeCaptionToAudioClip('Xin chào các bạn', 'vi', 'female_soft');
    const second = await synthesizeCaptionToAudioClip('Xin chào các bạn', 'vi', 'female_soft');
    assert.equal(fetchCount, 1);
    assert.equal(first.mediaUrl, 'blob:test-tts-1');
    assert.equal(second.mediaUrl, 'blob:test-tts-2');
    assert.notEqual(first.mediaUrl, second.mediaUrl);
    assert.equal(first.speed, 1.0);
    assert.equal(second.speed, 1.0);
  } finally {
    globalThis.fetch = origFetch;
    URL.createObjectURL = origCreateUrl;
  }
});

test('detectTtsActiveSpeechBounds trims leading/trailing silence and computeDubbingClipTiming fits captions without overlap', () => {
  const sampleRate = 16000;
  const totalDur = 2.0;
  const pcm = new Float32Array(sampleRate * totalDur);
  // 0.35s leading silence, 0.90s active speech (0.35..1.25s), 0.75s trailing silence
  for (let i = Math.floor(0.35 * sampleRate); i < Math.floor(1.25 * sampleRate); i++) {
    pcm[i] = Math.sin(i * 0.12) * 0.45;
  }
  const bounds = detectTtsActiveSpeechBounds(pcm, sampleRate, totalDur);
  assert.ok(bounds.sourceIn >= 0.3 && bounds.sourceIn <= 0.35, `Expected ~0.33s lead trim, got ${bounds.sourceIn}`);
  assert.ok(bounds.speechDuration >= 0.9 && bounds.speechDuration <= 1.05, `Expected ~0.95s active speech, got ${bounds.speechDuration}`);

  // When TTS is longer than gap to next line, speed increases and clip finishes cleanly before nextSubStartTime
  const fastFit = computeDubbingClipTiming(10.0, 1.4, 11.6, 2.8, 'fit');
  assert.ok(fastFit.speed > 1.7, `Expected speed > 1.7x, got ${fastFit.speed}`);
  assert.ok(10.0 + fastFit.duration <= 11.57, `Must end cleanly before next line at 11.6s (ended at ${10.0 + fastFit.duration})`);

  // When TTS is shorter than slow subtitle window, speed slows gently (>= 0.84x) within fit limits
  const slowFit = computeDubbingClipTiming(20.0, 3.0, 24.0, 1.6, 'fit');
  assert.ok(slowFit.speed < 1.0 && slowFit.speed >= 0.84, `Expected gentle slow-down [0.84..1.0), got ${slowFit.speed}`);
  assert.ok(slowFit.duration > 1.6 && 20.0 + slowFit.duration <= 23.97);

  // Natural mode preserves 1.0x speed
  const natural = computeDubbingClipTiming(10.0, 1.4, 11.6, 2.8, 'natural');
  assert.equal(natural.speed, 1.0);
  assert.equal(natural.duration, 2.8);
});

test('sliceAudioAtNaturalPauses cuts between sentences at quiet pauses instead of rigid mid-word intervals', () => {
  const sr = 16000;
  const totalSec = 36;
  const pcm = new Float32Array(sr * totalSec);
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = Math.sin(i * 0.15) * 0.35;
  }
  // Carve a real silent pause window from 17.2s to 17.7s (center ~17.45s inside [14s..26s])
  pcm.fill(0, Math.floor(17.2 * sr), Math.floor(17.7 * sr));

  const slices = sliceAudioAtNaturalPauses(pcm, 14, 20, 26, sr);
  assert.equal(slices.length, 2);
  const splitSec = slices[0].endSample / sr;
  assert.ok(splitSec >= 17.2 && splitSec <= 17.7, `Expected cut inside 17.2..17.7s silence valley, got ${splitSec}s`);
  assert.equal(slices[1].startSample, slices[0].endSample);
  assert.equal(slices[1].endSample, pcm.length);
});

test('transcribeAudioSmart harmonizes bilingual pronouns sequentially across multi-chunk videos', async () => {
  const origFetch = globalThis.fetch;
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store: Record<string, string> = {
    tdo_cut_ai_vault_v1: JSON.stringify({
      activeProvider: 'gemini',
      keys: { gemini: 'AIza-fake-gemini-key' },
      models: { gemini: 'gemini-3.1-flash-lite' },
      workingModels: { gemini: 'gemini-3.1-flash-lite' },
    }),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    },
  });

  let audioChunkCalls = 0;
  let harmonizeBatchCallPrompt = '';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const parsedUrl = new URL(url, 'http://localhost');
    if (parsedUrl.pathname.startsWith('/api/transcribe') && (!init?.method || init.method === 'GET')) {
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }
    if (parsedUrl.pathname.startsWith('/api/transcribe') && init?.method === 'POST') {
      return new Response(JSON.stringify({ ok: false }), { status: 404 });
    }
    if (
      parsedUrl.hostname.toLowerCase() === 'generativelanguage.googleapis.com' &&
      parsedUrl.pathname.includes(':generateContent')
    ) {
      const parsedBody = JSON.parse(String(init?.body || '{}'));
      const parts = parsedBody?.contents?.[0]?.parts || [];
      const hasInlineAudio = parts.some((p: any) => Boolean(p.inlineData));
      if (hasInlineAudio) {
        audioChunkCalls += 1;
        const segments =
          audioChunkCalls === 1
            ? [{ startTime: 0.2, duration: 1.5, text: '妈妈买什么', translatedText: 'Mẹ mua gì thế' }]
            : [{ startTime: 0.3, duration: 1.6, text: '你不要笑', translatedText: 'Bạn đừng cười' }];
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(segments) }] } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      // Step 2 full-dialogue harmonization batch
      harmonizeBatchCallPrompt = String(parts[0]?.text || '');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(['Mẹ mua gì thế ạ?', 'Mẹ đừng cười con nữa!']) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
  }) as typeof fetch;

  try {
    // 32s audio -> forces 2 pause-sliced chunks cleanly
    const sr = 16000;
    const pcm = new Float32Array(sr * 32);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i * 0.12) * 0.3;
    pcm.fill(0, Math.floor(17.5 * sr), Math.floor(18.0 * sr));

    const res = await transcribeAudioSmart(pcm, 0, {
      language: 'zh',
      engineMode: 'cloud',
      bilingual: true,
      translateToLang: 'vi',
    });
    assert.equal(audioChunkCalls, 2);
    assert.equal(res.segments.length, 2);
    assert.ok(harmonizeBatchCallPrompt.includes('pronouns'), 'Expected pronoun-consistency system instructions');
    assert.equal(res.segments[0].translatedText, 'Mẹ mua gì thế ạ?');
    assert.equal(res.segments[1].translatedText, 'Mẹ đừng cười con nữa!');
  } finally {
    globalThis.fetch = origFetch;
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }
});

test('alignSubtitleSegmentsToAudioEnergy snaps early starts to vocal onset and extends mid-word cutoffs', () => {
  const sr = 16000;
  const totalSec = 6;
  const pcm = new Float32Array(sr * totalSec);
  // Real speech bursts:
  // Utterance 1: 1.50s .. 3.10s (noise floor 0.002 elsewhere)
  // Utterance 2: 3.60s .. 4.90s
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = Math.sin(i * 0.4) * 0.002;
  }
  for (let i = Math.floor(1.5 * sr); i < Math.floor(3.1 * sr); i++) {
    pcm[i] = Math.sin(i * 0.14) * 0.42;
  }
  for (let i = Math.floor(3.6 * sr); i < Math.floor(4.9 * sr); i++) {
    pcm[i] = Math.sin(i * 0.17) * 0.45;
  }

  // Cue 1 drifts early (1.00s) and cuts off too early (2.40s while speaker talks until 3.10s)
  // Cue 2 drifts slightly early (3.25s) while speaker actually starts at 3.60s
  const aligned = alignSubtitleSegmentsToAudioEnergy(
    [
      { startTime: 1.0, duration: 1.4, text: 'Câu thứ nhất nói hơi dài' },
      { startTime: 3.25, duration: 1.5, text: 'Câu thứ hai tiếp theo' },
    ],
    pcm,
    0,
    sr
  );

  assert.equal(aligned.length, 2);
  assert.ok(aligned[0].startTime >= 1.44 && aligned[0].startTime <= 1.52, `Expected start snapped to ~1.48s, got ${aligned[0].startTime}`);
  const cue0End = aligned[0].startTime + aligned[0].duration;
  assert.ok(cue0End >= 3.05, `Expected cue 1 extended through 3.10s speech end, got ${cue0End}`);
  assert.ok(aligned[1].startTime >= 3.54 && aligned[1].startTime <= 3.62, `Expected cue 2 snapped to ~3.58s, got ${aligned[1].startTime}`);
  assert.ok(cue0End <= aligned[1].startTime, 'Adjacent cues must remain strictly non-overlapping');
});

test('alignSubtitleSegmentsToAudioEnergy trims lingering trailing silence after speaker stops', () => {
  const sr = 16000;
  const totalSec = 7;
  const pcm = new Float32Array(sr * totalSec);
  // Noise floor 0.002 everywhere; real speech ONLY 0.50s .. 2.80s, then total silence 2.80s .. 7.00s
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = Math.sin(i * 0.4) * 0.002;
  }
  for (let i = Math.floor(0.5 * sr); i < Math.floor(2.8 * sr); i++) {
    pcm[i] = Math.sin(i * 0.14) * 0.42;
  }

  // Whisper stamped cue lasting 0.50s .. 5.80s (3 full seconds of dead silence!)
  const aligned = alignSubtitleSegmentsToAudioEnergy(
    [{ startTime: 0.5, duration: 5.3, text: 'Nhân vật nói xong rồi.' }],
    pcm,
    0,
    sr
  );
  assert.equal(aligned.length, 1);
  const end = aligned[0].startTime + aligned[0].duration;
  assert.ok(end >= 2.8 && end <= 3.1, `Expected lingering end 5.8s trimmed close to 2.8s speech end, got ${end}`);
});

test('splitTimedWordsIntoCues splits long word streams on pauses, punctuation, and word limits', () => {
  const words = [
    { word: 'Xin', start: 0.2, end: 0.45 },
    { word: 'chào', start: 0.45, end: 0.72 },
    { word: 'tất', start: 0.72, end: 0.9 },
    { word: 'cả', start: 0.9, end: 1.1 },
    { word: 'mọi', start: 1.1, end: 1.3 },
    { word: 'người.', start: 1.3, end: 1.65 },
    // 0.85s pause before next sentence
    { word: 'Hôm', start: 2.5, end: 2.75 },
    { word: 'nay', start: 2.75, end: 2.95 },
    { word: 'chúng', start: 2.95, end: 3.15 },
    { word: 'ta', start: 3.15, end: 3.35 },
    { word: 'học', start: 3.35, end: 3.55 },
    { word: 'dựng', start: 3.55, end: 3.78 },
    { word: 'video', start: 3.78, end: 4.1 },
    { word: 'rất', start: 4.1, end: 4.35 },
    { word: 'nhanh', start: 4.35, end: 4.6 },
    { word: 'và', start: 4.6, end: 4.78 },
    { word: 'đẹp', start: 4.78, end: 5.05 },
  ];

  const cues = splitTimedWordsIntoCues(words, { maxLatinWords: 8, pauseBreakSec: 0.42 });
  assert.ok(cues.length >= 3, `Expected >= 3 tight cues, got ${cues.length}`);
  assert.equal(cues[0].text, 'Xin chào tất cả mọi người.');
  assert.ok(cues[0].startTime === 0.2);
  assert.ok(cues[0].startTime + cues[0].duration <= 1.7, 'First cue must NOT drag across pause to 2.5s');
  assert.equal(cues[1].startTime, 2.5);
  const lastEnd = cues[cues.length - 1].startTime + cues[cues.length - 1].duration;
  assert.ok(Math.abs(lastEnd - 5.05) <= 0.05);
});
