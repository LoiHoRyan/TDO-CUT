import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoHighlightVietnameseKeywords,
  hasInlineKeywordMarkup,
  isWordInKeywordRanges,
  parseInlineKeywordSegments,
  segmentVietnamesePhraseLines,
  stripInlineKeywordMarkers,
} from './vietnameseCaptions.ts';
import { computeBatchSubtitleEdits } from './textStylePresets.ts';
import { createDefaultClip } from './timelineEngine.ts';

test('parseInlineKeywordSegments strips * delimiters and returns exact character ranges', () => {
  const raw = 'Giảm ngay *50%* cho *100 khách hàng* đầu tiên';
  assert.equal(hasInlineKeywordMarkup(raw), true);
  assert.equal(stripInlineKeywordMarkers(raw), 'Giảm ngay 50% cho 100 khách hàng đầu tiên');

  const parsed = parseInlineKeywordSegments(raw);
  assert.equal(parsed.cleanLine, 'Giảm ngay 50% cho 100 khách hàng đầu tiên');
  assert.deepEqual(parsed.keywordRanges, [
    [10, 13],
    [18, 32],
  ]);
  assert.equal(isWordInKeywordRanges(0, 4, parsed.keywordRanges), false);
  assert.equal(isWordInKeywordRanges(10, 13, parsed.keywordRanges), true);
  assert.equal(isWordInKeywordRanges(22, 27, parsed.keywordRanges), true);
});

test('segmentVietnamesePhraseLines keeps compound words and *keyword* phrases intact across 2 lines', () => {
  const raw = 'Phần mềm chỉnh sửa video hiện đại giúp tự động tạo phụ đề *hoàn toàn miễn phí* trên điện thoại';
  const wrapped = segmentVietnamesePhraseLines(raw, { maxVisualUnitsPerLine: 48, maxLines: 2 });
  const lines = wrapped.split('\n');

  assert.equal(lines.length, 2);
  // `*hoàn toàn miễn phí*` must never be split across two lines with orphaned asterisks
  assert.ok(
    lines.some((l) => l.includes('*hoàn toàn miễn phí*')),
    `Expected intact *hoàn toàn miễn phí* on one line, got: ${JSON.stringify(lines)}`
  );
  // Compound words like "chỉnh sửa" and "phụ đề" stay together
  assert.ok(wrapped.includes('chỉnh sửa'));
  assert.ok(wrapped.includes('phụ đề'));
});

test('autoHighlightVietnameseKeywords wraps high-impact numbers, prices, and Vietnamese power phrases idempotently', () => {
  const line = 'Đăng ký ngay để nhận ưu đãi giảm 35% chỉ còn 299K cho bản 4K';
  const once = autoHighlightVietnameseKeywords(line, { maxHighlightsPerCue: 2 });
  const twice = autoHighlightVietnameseKeywords(once, { maxHighlightsPerCue: 2 });

  assert.equal(hasInlineKeywordMarkup(once), true);
  assert.equal(once, twice, 'Re-running autoHighlightVietnameseKeywords must be idempotent');
  assert.equal(stripInlineKeywordMarkers(once), line);
  assert.ok(once.includes('*35%*') || once.includes('*299K*'));
});

test('computeBatchSubtitleEdits supports vn_phrase_wrap, vn_highlight_keywords, vn_clear_keywords, and vn_karaoke_pill', () => {
  const sub = createDefaultClip({
    id: 'sub-vn-1',
    name: 'Sub 1',
    trackIndex: 2,
    startTime: 0,
    duration: 3.5,
    subtitleText: 'Hướng dẫn chỉnh sửa hiệu ứng chuyển cảnh miễn phí với tốc độ 60FPS cực mượt',
  });

  const wrapped = computeBatchSubtitleEdits([sub], 'vn_phrase_wrap', '9:16');
  assert.equal(wrapped.updatedCount, 1);
  assert.ok(wrapped.nextClips[0].subtitleText!.includes('\n'));

  const highlighted = computeBatchSubtitleEdits(wrapped.nextClips, 'vn_highlight_keywords', '9:16');
  assert.equal(highlighted.updatedCount, 1);
  assert.equal(hasInlineKeywordMarkup(highlighted.nextClips[0].subtitleText), true);

  const karaokeOn = computeBatchSubtitleEdits(highlighted.nextClips, 'vn_karaoke_pill', '9:16');
  assert.equal(karaokeOn.nextClips[0].karaokeStyle, 'capcut_pill');

  const cleared = computeBatchSubtitleEdits(karaokeOn.nextClips, 'vn_clear_keywords', '9:16');
  assert.equal(hasInlineKeywordMarkup(cleared.nextClips[0].subtitleText), false);
});
