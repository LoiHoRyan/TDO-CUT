import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureZeroAnchorChapter,
  exportMarkersToCsv,
  exportMarkersToFfmpegMetadata,
  exportMarkersToMarkdown,
  formatMarkersToYouTubeChapters,
  formatYouTubeTimestamp,
  parseFfmpegMetadataChapters,
  parseMarkersFromCsv,
  parseTimestampToSeconds,
  parseYouTubeChaptersText,
  validateChapterMarkers,
} from './markerChapters.ts';

test('YouTube timestamp formatting & 00:00 anchor guarantee', () => {
  assert.equal(formatYouTubeTimestamp(0), '00:00');
  assert.equal(formatYouTubeTimestamp(75), '01:15');
  assert.equal(formatYouTubeTimestamp(3665), '1:01:05');
  assert.equal(parseTimestampToSeconds('1:01:05'), 3665);
  assert.equal(parseTimestampToSeconds('02:30'), 150);

  // Missing 00:00 anchor gets auto-prepended; near-zero snaps to 00:00
  const formatted = formatMarkersToYouTubeChapters([
    { timeSec: 18, label: 'Unboxing' },
    { timeSec: 65, label: 'Benchmarks' },
  ]);
  assert.equal(formatted, '00:00 Intro\n00:18 Unboxing\n01:05 Benchmarks');

  const snapped = ensureZeroAnchorChapter([{ timeSec: 0.3, label: 'Cold Open' }]);
  assert.equal(snapped[0].timeSec, 0);
  assert.equal(snapped[0].label, 'Cold Open');

  // Long video (>= 1h) uses consistent H:MM:SS across all chapters
  const longFormatted = formatMarkersToYouTubeChapters([
    { timeSec: 0, label: 'Start' },
    { timeSec: 3670, label: 'Finale' },
  ]);
  assert.equal(longFormatted, '0:00:00 Start\n1:01:10 Finale');
});

test('parseYouTubeChaptersText parses diverse chapter formats accurately', () => {
  const input = [
    '0:00 Intro',
    '[00:42] - Core Setup',
    '- 03:15 | Live Demo',
    '1:05:10: Q&A Wrap-up',
    'Not a timestamp line',
  ].join('\n');

  const parsed = parseYouTubeChaptersText(input);
  assert.equal(parsed.length, 4);
  assert.deepEqual(
    parsed.map((c) => [c.timeSec, c.label]),
    [
      [0, 'Intro'],
      [42, 'Core Setup'],
      [195, 'Live Demo'],
      [3910, 'Q&A Wrap-up'],
    ]
  );
});

test('validateChapterMarkers flags duplicates, invalid times, short chapters, and out-of-duration', () => {
  const res = validateChapterMarkers(
    [
      { timeSec: -2, label: 'Bad' },
      { timeSec: 5, label: 'Quick Intro' },
      { timeSec: 10, label: 'Main' },
      { timeSec: 10, label: 'Duplicate' },
      { timeSec: 120, label: 'Too Late' },
    ],
    { totalDurationSec: 100, autoFixZeroAnchor: true }
  );

  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.code === 'INVALID_TIME'));
  assert.ok(res.errors.some((e) => e.code === 'DUPLICATE_TIMESTAMP'));
  assert.ok(res.errors.some((e) => e.code === 'OUT_OF_DURATION'));
  assert.ok(res.warnings.some((w) => w.code === 'MISSING_ZERO_ANCHOR'));
  assert.ok(res.warnings.some((w) => w.code === 'CHAPTER_TOO_SHORT'));
});

test('Markdown and CSV serializers round-trip special characters cleanly', () => {
  const markers = [
    { timeSec: 0, label: 'Intro, Part "A"', color: '#00CAE0', note: 'Line 1\nLine 2' },
    { timeSec: 25.5, label: 'Demo | Deep Dive', note: 'Show 4K scope' },
  ];

  const md = exportMarkersToMarkdown(markers, { title: 'Episode 1', totalDurationSec: 60 });
  assert.ok(md.includes('# Episode 1'));
  assert.ok(md.includes('Demo \\| Deep Dive'));
  assert.ok(md.includes('25.5s'));

  const csv = exportMarkersToCsv(markers, { totalDurationSec: 60 });
  const back = parseMarkersFromCsv(csv);
  assert.equal(back.length, 2);
  assert.equal(back[0].label, 'Intro, Part "A"');
  assert.equal(back[0].note, 'Line 1\nLine 2');
  assert.equal(back[1].timeSec, 25.5);
  assert.equal(back[1].label, 'Demo | Deep Dive');
});

test('FFmpeg FFMETADATA1 serializer & parser round-trip escaped characters & ms timestamps', () => {
  const markers = [
    { timeSec: 0, label: 'Hook = Intro; #1' },
    { timeSec: 12.345, label: 'Main\\Segment' },
    { timeSec: 45, label: 'Outro' },
  ];

  const ff = exportMarkersToFfmpegMetadata(markers, {
    title: 'TDO=Cut;Demo',
    artist: 'Studio',
    totalDurationSec: 60,
  });

  assert.ok(ff.startsWith(';FFMETADATA1\n'));
  assert.ok(ff.includes('TIMEBASE=1/1000'));
  assert.ok(ff.includes('START=12345'));
  assert.ok(ff.includes('END=45000'));

  const parsed = parseFfmpegMetadataChapters(ff);
  assert.equal(parsed.globalTags.title, 'TDO=Cut;Demo');
  assert.equal(parsed.globalTags.artist, 'Studio');
  assert.equal(parsed.chapters.length, 3);
  assert.equal(parsed.chapters[0].label, 'Hook = Intro; #1');
  assert.equal(parsed.chapters[1].timeSec, 12.345);
  assert.equal(parsed.chapters[1].label, 'Main\\Segment');
  assert.equal(parsed.chapters[2].endTimeSec, 60);
});
