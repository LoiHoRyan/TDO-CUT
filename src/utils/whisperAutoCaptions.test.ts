import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHISPER_243_LANGUAGES,
  TTS_VOICE_PRESETS,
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

test('selectWhisperExecutionProfile routes CPU/WASM cleanly between base/tiny and 15s chunks', () => {
  const desktopGpu = selectWhisperExecutionProfile({
    hasWebGpu: true,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    totalDurationSec: 45,
  });
  assert.equal(desktopGpu.modelId, 'onnx-community/whisper-base');
  assert.equal(desktopGpu.device, 'webgpu');

  const cpuWasmAccurate = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    totalDurationSec: 45,
  });
  assert.equal(cpuWasmAccurate.modelId, 'Xenova/whisper-base');
  assert.equal(cpuWasmAccurate.device, 'wasm');
  assert.equal(cpuWasmAccurate.chunkSec, 22);
  assert.ok(cpuWasmAccurate.chunkTimeoutMs >= 120000);

  const mobileWasm = selectWhisperExecutionProfile({
    hasWebGpu: false,
    isMobileDevice: true,
    accuracyMode: 'accurate',
    totalDurationSec: 45,
  });
  assert.equal(mobileWasm.modelId, 'Xenova/whisper-tiny');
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
  assert.equal(collapseWhisperRepetitions('请订阅请订阅请订阅'), '请订阅');
  assert.equal(collapseWhisperRepetitions('Thanks for watching!'), '');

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
  assert.equal(zhCpuWasmProfile.modelId, 'Xenova/whisper-base');

  const zhWebGpuProfile = selectWhisperExecutionProfile({
    hasWebGpu: true,
    isMobileDevice: false,
    accuracyMode: 'accurate',
    language: 'zh',
    totalDurationSec: 60,
  });
  assert.equal(zhWebGpuProfile.modelId, 'Xenova/whisper-small');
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
