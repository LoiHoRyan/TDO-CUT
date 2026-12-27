import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import {
  STUDIO_FONT_CATALOG,
  TEXT_COLOR_SWATCHES,
  TEXT_QUICK_STYLE_PRESETS,
  TEXT_BUBBLE_PRESETS,
  TEXT_TYPOGRAPHY_STYLES,
  MOBILE_STICKER_SCALE_MIN_PCT,
  MOBILE_STICKER_SCALE_MAX_PCT,
  MOBILE_STICKER_SCALE_STEP_PCT,
  normalizeStickerScalePercent,
  computeNextMobileStickerScalePercent,
  resolveSubtitleWrapMaxChars,
  computeBatchSubtitleEdits,
  computeHexContrastRatio,
  resolveCanvasFontFamily,
  formatCanvasFontDeclaration,
  needsCanvasFauxItalic,
  resolveColorWithAlpha,
} from './textStylePresets.ts';

test('STUDIO_FONT_CATALOG exposes unique fonts with CSS family definitions', () => {
  assert.ok(STUDIO_FONT_CATALOG.length >= 10);
  const ids = new Set<string>();
  for (const font of STUDIO_FONT_CATALOG) {
    assert.ok(font.id.length > 0 && !ids.has(font.id), `duplicate font id ${font.id}`);
    ids.add(font.id);
    assert.ok(font.label.trim().length > 0);
    assert.ok(font.cssFamily.includes(','));
  }
});

test('TEXT_COLOR_SWATCHES and TEXT_BUBBLE_PRESETS validate colors and bubble contrast', () => {
  assert.ok(TEXT_COLOR_SWATCHES.length >= 8);
  for (const hex of TEXT_COLOR_SWATCHES) {
    assert.match(hex, /^#[0-9A-Fa-f]{6}$/);
  }
  assert.ok(TEXT_BUBBLE_PRESETS.length >= 8);
  for (const bubble of TEXT_BUBBLE_PRESETS) {
    assert.ok(bubble.id.startsWith('bubble_'));
    assert.ok(bubble.labelVi.length > 0 && bubble.labelEn.length > 0);
    assert.match(bubble.textColor, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(bubble.textStrokeWidth >= 0);
    if (/^#[0-9A-Fa-f]{6}$/.test(bubble.textBgColor)) {
      const ratio = computeHexContrastRatio(bubble.textColor, bubble.textBgColor);
      assert.ok(
        ratio >= 3.0,
        `expected bubble ${bubble.id} (${bubble.textColor} on ${bubble.textBgColor}) contrast >= 3.0, got ${ratio}`
      );
    }
  }
});

test('TEXT_TYPOGRAPHY_STYLES map to complete non-empty TimelineClip patches', () => {
  assert.ok(TEXT_TYPOGRAPHY_STYLES.length >= 6);
  for (const style of TEXT_TYPOGRAPHY_STYLES) {
    assert.ok(style.id.startsWith('typo_'));
    assert.ok(style.sampleText.trim().length > 0);
    assert.ok(Boolean(style.patch.fontFamily));
    assert.ok(Boolean(style.patch.textColor));
  }
});

test('normalizeStickerScalePercent handles defaults, percentages, and legacy 0.25-4x values', () => {
  assert.equal(normalizeStickerScalePercent(undefined), 100);
  assert.equal(normalizeStickerScalePercent(null), 100);
  assert.equal(normalizeStickerScalePercent(0), 100);
  assert.equal(normalizeStickerScalePercent(-50), 100);
  assert.equal(normalizeStickerScalePercent(Number.NaN), 100);

  // Legacy multiplier (0 < scale <= 4)
  assert.equal(normalizeStickerScalePercent(1), 100);
  assert.equal(normalizeStickerScalePercent(1.5), 150);
  assert.equal(normalizeStickerScalePercent(0.5), 50);
  assert.equal(normalizeStickerScalePercent(0.25), 25);
  assert.equal(normalizeStickerScalePercent(4), 400);

  // Modern percentage values
  assert.equal(normalizeStickerScalePercent(100), 100);
  assert.equal(normalizeStickerScalePercent(135), 135);
  assert.equal(normalizeStickerScalePercent(10), MOBILE_STICKER_SCALE_MIN_PCT);
  assert.equal(normalizeStickerScalePercent(550), MOBILE_STICKER_SCALE_MAX_PCT);
});

test('computeNextMobileStickerScalePercent steps ±15% and clamps [25, 400]', () => {
  assert.equal(
    computeNextMobileStickerScalePercent(undefined, MOBILE_STICKER_SCALE_STEP_PCT),
    115
  );
  assert.equal(
    computeNextMobileStickerScalePercent(undefined, -MOBILE_STICKER_SCALE_STEP_PCT),
    85
  );
  // Legacy 1.0 sticker must NOT shrink to 25% when zooming in/out
  assert.equal(computeNextMobileStickerScalePercent(1, 15), 115);
  assert.equal(computeNextMobileStickerScalePercent(1, -15), 85);
  assert.equal(computeNextMobileStickerScalePercent(1.2, 15), 135);

  // Clamping boundaries
  assert.equal(computeNextMobileStickerScalePercent(30, -15), 25);
  assert.equal(computeNextMobileStickerScalePercent(25, -15), 25);
  assert.equal(computeNextMobileStickerScalePercent(390, 15), 400);
  assert.equal(computeNextMobileStickerScalePercent(400, 15), 400);
});

test('resolveSubtitleWrapMaxChars adapts line limits to aspect ratio', () => {
  assert.equal(resolveSubtitleWrapMaxChars('9:16'), 22);
  assert.equal(resolveSubtitleWrapMaxChars('3:4'), 22);
  assert.equal(resolveSubtitleWrapMaxChars('5.8"'), 22);
  assert.equal(resolveSubtitleWrapMaxChars('1:1'), 28);
  assert.equal(resolveSubtitleWrapMaxChars('4:3'), 28);
  assert.equal(resolveSubtitleWrapMaxChars('16:9'), 34);
  assert.equal(resolveSubtitleWrapMaxChars('original'), 34);
});

test('computeBatchSubtitleEdits batches punctuation and line-wrap changes immutably', () => {
  const videoClip = createDefaultClip({
    id: 'v1',
    name: 'Video 1',
    trackIndex: 0,
    startTime: 0,
    duration: 5,
  });
  const sub1 = createDefaultClip({
    id: 't1',
    name: 'Sub 1',
    trackIndex: 2,
    startTime: 0,
    duration: 2,
    subtitleText: 'xin chào   ,các bạn !',
  });
  const sub2 = createDefaultClip({
    id: 't2',
    name: 'Sub 2',
    trackIndex: 2,
    startTime: 2,
    duration: 3,
    subtitleText: 'Đây là một câu phụ đề rất dài để kiểm tra ngắt dòng tự động',
  });
  const subEmpty = createDefaultClip({
    id: 't3',
    name: 'Empty Sub',
    trackIndex: 2,
    startTime: 5,
    duration: 1,
    subtitleText: '   ',
  });

  const clips = [videoClip, sub1, sub2, subEmpty];

  const punctRes = computeBatchSubtitleEdits(clips, 'punctuation', '9:16');
  assert.equal(punctRes.updatedCount, 1);
  assert.deepEqual(punctRes.updates, [
    { id: 't1', patch: { subtitleText: 'Xin chào, các bạn!' } },
  ]);
  assert.equal(punctRes.nextClips[1].subtitleText, 'Xin chào, các bạn!');
  // Input clips stay untouched
  assert.equal(sub1.subtitleText, 'xin chào   ,các bạn !');

  const wrapRes = computeBatchSubtitleEdits(punctRes.nextClips, 'wrap', '9:16');
  assert.equal(wrapRes.maxChars, 22);
  assert.equal(wrapRes.updatedCount, 1);
  assert.equal(wrapRes.updates[0].id, 't2');
  const wrappedLines = (wrapRes.updates[0].patch.subtitleText || '').split('\n');
  assert.ok(wrappedLines.length >= 2);
  for (const line of wrappedLines) {
    assert.ok(line.length <= 22, `expected wrapped line <= 22 chars, got "${line}" (${line.length})`);
  }

  // Idempotent when run a second time
  const repeatWrap = computeBatchSubtitleEdits(wrapRes.nextClips, 'wrap', '9:16');
  assert.equal(repeatWrap.updatedCount, 0);
  assert.equal(repeatWrap.updates.length, 0);
});

test('formatCanvasFontDeclaration avoids nested quotes, distinguishes bold/normal/italic, and artistic styles have readable sizes', () => {
  const serifBoldItalic = formatCanvasFontDeclaration({
    fontFamily: '"Playfair Display", serif',
    fontSizePx: 42,
    bold: true,
    italic: true,
  });
  assert.equal(serifBoldItalic, 'italic 700 42px "Playfair Display", serif');
  assert.ok(!serifBoldItalic.includes('""'), 'Must never double-quote CSS font families');

  const normalSans = formatCanvasFontDeclaration({
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontSizePx: 32,
    bold: false,
    italic: false,
  });
  assert.equal(normalSans, 'normal 400 32px "Plus Jakarta Sans", sans-serif');

  const displayItalic = formatCanvasFontDeclaration({
    fontFamily: 'Anton',
    fontSizePx: 40,
    bold: true,
    italic: true,
  });
  assert.equal(displayItalic, 'italic 400 40px "Anton", Impact, sans-serif');
  assert.equal(needsCanvasFauxItalic('"Anton", Impact, sans-serif'), true);
  assert.equal(needsCanvasFauxItalic('"Playfair Display", serif'), false);
  assert.equal(resolveCanvasFontFamily('Bebas Neue'), '"Bebas Neue", sans-serif');

  for (const st of TEXT_TYPOGRAPHY_STYLES) {
    assert.ok((st.patch.fontSize ?? 0) >= 34, `Typography style ${st.id} should default to readable size >= 34`);
  }

  assert.ok(STUDIO_FONT_CATALOG.length >= 25, 'Expected rich 25+ studio font catalog');
  assert.ok(TEXT_QUICK_STYLE_PRESETS.length >= 10, 'Expected Aa quick color & outline presets');
  assert.equal(resolveColorWithAlpha('#0F172A', 50), 'rgba(15, 23, 42, 0.50)');
  assert.equal(resolveColorWithAlpha('#0F172A', 0), 'transparent');
  assert.equal(resolveColorWithAlpha('transparent', 80), 'transparent');
});

test('computeBatchSubtitleEdits vn_karaoke_pill unifies mixed ON/OFF captions instead of flipping independently', () => {
  const mixed = [
    createDefaultClip({
      id: 'cap-on',
      name: 'Cap 1',
      trackIndex: 2,
      startTime: 0,
      duration: 2,
      subtitleText: 'Phụ đề đã bật pill',
      karaokeStyle: 'capcut_pill',
      karaokeColor: '#FACC15',
    }),
    createDefaultClip({
      id: 'cap-off',
      name: 'Cap 2',
      trackIndex: 2,
      startTime: 2,
      duration: 2,
      subtitleText: 'Phụ đề chưa bật pill',
      karaokeStyle: 'none',
    }),
  ];

  // Mixed state -> turns ALL captions ON (capcut_pill)
  const unifiedOn = computeBatchSubtitleEdits(mixed, 'vn_karaoke_pill', '9:16');
  assert.equal(unifiedOn.updatedCount, 1);
  assert.equal(unifiedOn.nextClips[0].karaokeStyle, 'capcut_pill');
  assert.equal(unifiedOn.nextClips[1].karaokeStyle, 'capcut_pill');

  // All ON -> turns ALL captions OFF (none)
  const unifiedOff = computeBatchSubtitleEdits(unifiedOn.nextClips, 'vn_karaoke_pill', '9:16');
  assert.equal(unifiedOff.updatedCount, 2);
  assert.equal(unifiedOff.nextClips[0].karaokeStyle, 'none');
  assert.equal(unifiedOff.nextClips[1].karaokeStyle, 'none');
});
