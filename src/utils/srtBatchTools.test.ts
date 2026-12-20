import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSubtitleReadingSpeed,
  formatSrtTimestamp,
  formatVttTimestamp,
  mergeBilingualCues,
  parseSrt,
  parseSrtTimestamp,
  parseVtt,
  parseVttTimestamp,
  resolveOverlappingCues,
  rippleShiftSubtitleCues,
  serializeSrt,
  serializeVtt,
  splitBilingualCues,
  splitBilingualCueText,
  srtToVtt,
  vttToSrt,
  type BatchSubtitleCue,
} from './srtBatchTools.ts';

test('rippleShiftSubtitleCues shifts cues forward/backward and clamps at 0', () => {
  const cues: BatchSubtitleCue[] = [
    { id: '1', startTime: 1.0, endTime: 3.0, text: 'First line' },
    { id: '2', startTime: 4.5, endTime: 6.5, text: 'Second line' },
  ];

  const forward = rippleShiftSubtitleCues(cues, 2.25, { fromTimeSec: 3.0 });
  assert.equal(forward.shiftedCount, 1);
  assert.equal(forward.clampedCount, 0);
  assert.equal(forward.cues[0].startTime, 1.0);
  assert.equal(forward.cues[1].startTime, 6.75);
  assert.equal(forward.cues[1].endTime, 8.75);

  const backward = rippleShiftSubtitleCues(cues, -2.5, { preserveDuration: true });
  assert.equal(backward.clampedCount, 1);
  assert.equal(backward.cues[0].startTime, 0);
  assert.equal(backward.cues[0].endTime, 2.0);
  assert.equal(backward.cues[1].startTime, 2.0);
  assert.equal(backward.cues[1].endTime, 4.0);
});

test('analyzeSubtitleReadingSpeed detects high CPS, long lines, too many lines, and short durations', () => {
  const cues: BatchSubtitleCue[] = [
    { id: 'ok', startTime: 0, endTime: 3.0, text: 'Hello world!' },
    {
      id: 'fast',
      startTime: 3.5,
      endTime: 4.0,
      text: 'This line is way too fast to read in half a second!',
    },
    {
      id: 'multiline',
      startTime: 5.0,
      endTime: 9.0,
      text: 'Line one\nLine two\nLine three\nThis line exceeds forty two chars limit here!',
    },
  ];

  const summary = analyzeSubtitleReadingSpeed(cues, {
    maxCps: 20,
    criticalCps: 25,
    maxCharsPerLine: 42,
    maxLines: 2,
    minDurationSec: 0.7,
  });

  assert.equal(summary.totalCues, 3);
  assert.equal(summary.okCount, 1);
  assert.equal(summary.errorCount, 1);
  assert.equal(summary.warningCount, 1);
  assert.ok(summary.reports[1].issues.includes('CPS_CRITICAL'));
  assert.ok(summary.reports[1].issues.includes('DURATION_TOO_SHORT'));
  assert.ok(summary.reports[2].issues.includes('TOO_MANY_LINES'));
  assert.ok(summary.reports[2].issues.includes('LINE_TOO_LONG'));
});

test('bilingual splitter and merger handle || delimiters, multi-line cues, and time alignment', () => {
  const split = splitBilingualCueText('Xin chào! || Hello!');
  assert.equal(split.isBilingual, true);
  assert.equal(split.primary, 'Xin chào!');
  assert.equal(split.secondary, 'Hello!');

  const splitBatch = splitBilingualCues([
    { startTime: 0, endTime: 2, text: 'Dòng chính\nTranslated line' },
    { startTime: 3, endTime: 5, text: 'Single language line' },
  ]);
  assert.equal(splitBatch[0].text, 'Dòng chính');
  assert.equal(splitBatch[0].translatedText, 'Translated line');
  assert.equal(splitBatch[1].translatedText, undefined);

  const merged = mergeBilingualCues(
    [{ id: 'p1', startTime: 1.0, endTime: 3.0, text: 'Hôm nay trời đẹp' }],
    [{ id: 's1', startTime: 1.1, endTime: 2.9, text: 'The weather is nice today' }],
    { flattenIntoText: true }
  );
  assert.equal(merged[0].text, 'Hôm nay trời đẹp\nThe weather is nice today');
  assert.equal(merged[0].translatedText, 'The weather is nice today');
});

test('resolveOverlappingCues fixes overlaps with trim-previous, push-next, and midpoint strategies', () => {
  const overlapping: BatchSubtitleCue[] = [
    { id: 'a', startTime: 0, endTime: 3.0, text: 'Cue A' },
    { id: 'b', startTime: 2.0, endTime: 4.5, text: 'Cue B' },
  ];

  const trimmed = resolveOverlappingCues(overlapping, {
    strategy: 'trim-previous',
    minGapSec: 0.05,
  });
  assert.equal(trimmed.overlapsFound, 1);
  assert.equal(trimmed.cues[0].endTime, 1.95);
  assert.equal(trimmed.cues[1].startTime, 2.0);

  const pushed = resolveOverlappingCues(overlapping, {
    strategy: 'push-next',
    minGapSec: 0.1,
  });
  assert.equal(pushed.cues[0].endTime, 3.0);
  assert.equal(pushed.cues[1].startTime, 3.1);
  assert.equal(pushed.cues[1].endTime, 5.6);

  const midpoint = resolveOverlappingCues(overlapping, {
    strategy: 'midpoint',
    minGapSec: 0,
  });
  assert.equal(midpoint.cues[0].endTime, 2.5);
  assert.equal(midpoint.cues[1].startTime, 2.5);
});

test('SRT and WebVTT parse/serialize round-trips preserve timestamps, multi-line text, and convert cleanly', () => {
  assert.equal(parseSrtTimestamp(formatSrtTimestamp(3661.257)), 3661.257);
  assert.equal(parseVttTimestamp(formatVttTimestamp(65.5)), 65.5);
  assert.equal(parseVttTimestamp('01:05.500'), 65.5);

  const cues: BatchSubtitleCue[] = [
    { id: 'c1', startTime: 0.5, endTime: 2.75, text: 'Line 1', translatedText: 'Dòng 1' },
    { id: 'c2', startTime: 3.0, endTime: 5.125, text: 'Second cue' },
  ];

  const srt = serializeSrt(cues);
  const parsedSrt = parseSrt(srt);
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[0].startTime, 0.5);
  assert.equal(parsedSrt[0].endTime, 2.75);
  assert.equal(parsedSrt[0].text, 'Line 1\nDòng 1');

  const vtt = srtToVtt(srt, { title: 'Demo Track' });
  assert.ok(vtt.startsWith('WEBVTT - Demo Track'));
  const parsedVtt = parseVtt(vtt);
  assert.equal(parsedVtt.headerTitle, 'Demo Track');
  assert.equal(parsedVtt.cues.length, 2);
  assert.equal(parsedVtt.cues[1].startTime, 3.0);
  assert.equal(parsedVtt.cues[1].endTime, 5.125);

  const roundTripSrt = vttToSrt(serializeVtt(parsedVtt.cues));
  assert.equal(parseSrt(roundTripSrt).length, 2);

  const vttNoIds = serializeVtt(cues, { includeCueIds: false });
  assert.doesNotMatch(vttNoIds, /^c1$/m);
  assert.doesNotMatch(vttNoIds, /^c2$/m);
  const vttWithIds = serializeVtt(cues, { includeCueIds: true });
  assert.match(vttWithIds, /^c1$/m);
  assert.match(vttWithIds, /^c2$/m);
});
