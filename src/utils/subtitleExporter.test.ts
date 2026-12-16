import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cssHexToAssColor,
  extractBilingualSubtitleCues,
  formatAssTimestamp,
  formatSbvTimestamp,
  formatSrtTimestamp,
  formatVttTimestamp,
  serializeBilingualAss,
  serializeBilingualTranscript,
  serializeSubtitlesToSbv,
  serializeSubtitlesToSrt,
  serializeSubtitlesToVtt,
  type SubtitleCue,
  type SubtitleTimelineClipInput,
} from './subtitleExporter.ts';

const BILINGUAL_CLIPS: SubtitleTimelineClipInput[] = [
  {
    id: 'p1',
    trackIndex: 2,
    startTime: 0.5,
    duration: 2.25,
    subtitleText: 'Xin chào các bạn!',
    speaker: 'Host',
  },
  {
    id: 't1',
    trackIndex: 6,
    startTime: 0.52,
    duration: 2.2,
    subtitleText: 'Hello everyone!',
  },
  {
    id: 'sticker_ignore',
    trackIndex: 2,
    startTime: 1.0,
    duration: 1.0,
    subtitleText: '🔥',
    stickerEmoji: '🔥',
  },
  {
    id: 'p2',
    trackIndex: 2,
    startTime: 3.9999,
    duration: 3.5,
    subtitleText: 'Hôm nay chúng ta dựng video\nvới TDO-CUT.',
  },
  {
    id: 't2',
    trackIndex: 6,
    startTime: 4.0,
    duration: 3.5,
    subtitleText: 'Today we edit video\nwith TDO-CUT.',
  },
];

test('timestamp formatters handle millisecond/centisecond rollover without emitting 1000ms or 100cs', () => {
  assert.equal(formatSrtTimestamp(3.9999), '00:00:04,000');
  assert.equal(formatVttTimestamp(3661.25), '01:01:01.250');
  assert.equal(formatSbvTimestamp(65.5), '0:01:05.500');
  assert.equal(formatAssTimestamp(3.999), '0:00:04.00');
  assert.equal(formatAssTimestamp(-5), '0:00:00.00');
  assert.equal(cssHexToAssColor('#FFD95A', 0), '&H005AD9FF');
});

test('extractBilingualSubtitleCues pairs Track 2 primary and Track 6 translation while skipping stickers', () => {
  const cues = extractBilingualSubtitleCues(BILINGUAL_CLIPS);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'Xin chào các bạn!');
  assert.equal(cues[0].translatedText, 'Hello everyone!');
  assert.equal(cues[0].speaker, 'Host');
  assert.equal(cues[1].translatedText, 'Today we edit video\nwith TDO-CUT.');
});

test('serializeSubtitlesToSrt outputs valid numbered SRT blocks in stacked and single-language modes', () => {
  const stacked = serializeSubtitlesToSrt(BILINGUAL_CLIPS);
  assert.ok(stacked.includes('1\n00:00:00,500 --> 00:00:02,750\nXin chào các bạn!\nHello everyone!'));
  assert.ok(stacked.includes('2\n00:00:04,000 --> 00:00:07,500\nHôm nay chúng ta dựng video'));

  const primaryOnly = serializeSubtitlesToSrt(BILINGUAL_CLIPS, { bilingualMode: 'primary-only' });
  assert.equal(primaryOnly.includes('Hello everyone!'), false);
  assert.ok(primaryOnly.includes('Xin chào các bạn!'));

  const translationOnly = serializeSubtitlesToSrt(BILINGUAL_CLIPS, {
    bilingualMode: 'translation-only',
  });
  assert.equal(translationOnly.includes('Xin chào các bạn!'), false);
  assert.ok(translationOnly.includes('Hello everyone!'));
});

test('serializeSubtitlesToVtt emits WEBVTT header, metadata, optional cue IDs, and translation spans', () => {
  const vtt = serializeSubtitlesToVtt(BILINGUAL_CLIPS, {
    title: 'Demo Episode',
    kind: 'captions',
    language: 'vi-en',
    includeCueIds: true,
    wrapTranslationSpan: true,
  });

  assert.ok(vtt.startsWith('WEBVTT\nTitle: Demo Episode\nKind: captions\nLanguage: vi-en\n\n'));
  assert.ok(vtt.includes('p1\n00:00:00.500 --> 00:00:02.750\nXin chào các bạn!\n<c.translation>Hello everyone!</c>'));
});

test('serializeBilingualAss generates SubStation Alpha v4+ with distinct Track 2 Primary and Track 6 Translation styles', () => {
  const ass = serializeBilingualAss(BILINGUAL_CLIPS, {
    title: 'Bilingual NLE Export',
    playResX: 1920,
    playResY: 1080,
  });

  assert.ok(ass.includes('[Script Info]\nTitle: Bilingual NLE Export\nScriptType: v4.00+'));
  assert.ok(ass.includes('PlayResX: 1920\nPlayResY: 1080'));
  assert.ok(ass.includes('Style: Track2_Primary,'));
  assert.ok(ass.includes('Style: Track6_Translation,'));
  assert.ok(ass.includes('Dialogue: 0,0:00:00.50,0:00:02.75,Track2_Primary,Host,0,0,0,,Xin chào các bạn!'));
  assert.ok(ass.includes('Dialogue: 1,0:00:00.50,0:00:02.75,Track6_Translation,Host,0,0,0,,Hello everyone!'));
  assert.ok(ass.includes('Hôm nay chúng ta dựng video\\Nvới TDO-CUT.'));
});

test('serializeSubtitlesToSbv and serializeBilingualTranscript export clean YouTube SBV and readable transcripts', () => {
  const cues: SubtitleCue[] = [
    {
      startTime: 1.2,
      endTime: 3.4,
      text: '  Line one\ncontinues here  ',
      translatedText: 'Dòng một\ntiếp tục ở đây',
      speaker: 'Narrator',
    },
  ];

  const sbv = serializeSubtitlesToSbv(cues);
  assert.equal(
    sbv,
    '0:00:01.200,0:00:03.400\nLine one\ncontinues here\nDòng một\ntiếp tục ở đây\n'
  );

  const stackedTranscript = serializeBilingualTranscript(cues);
  assert.equal(
    stackedTranscript,
    '[00:01] Narrator: Line one continues here\n→ Dòng một tiếp tục ở đây\n'
  );

  const inlineTranscript = serializeBilingualTranscript(cues, {
    bilingualLayout: 'inline',
    includeTimestamps: false,
    includeSpeakers: false,
  });
  assert.equal(inlineTranscript, 'Line one continues here (Dòng một tiếp tục ở đây)\n');
});
