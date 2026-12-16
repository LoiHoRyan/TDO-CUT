import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCaptionScript,
  computeSubtitleSafeBox,
  measureVisualWidth,
  resolveCaptionTypography,
  wrapBilingualLines,
} from './captionStyleEngine.ts';

test('resolveCaptionTypography detects CJK, Vietnamese, RTL, and Latin scripts accurately', () => {
  const cjk = resolveCaptionTypography('今天天气真好，我们去剪辑视频吧！', {
    canvasWidth: 1920,
    canvasHeight: 1080,
  });
  assert.equal(cjk.scriptProfile.dominantScript, 'cjk');
  assert.ok(cjk.fontFamily.includes('Noto Sans SC'));
  assert.ok(cjk.lineHeight >= 1.4);
  assert.equal(cjk.writingDirection, 'ltr');

  const vn = resolveCaptionTypography('Hướng dẫn chỉnh màu điện ảnh chuyên nghiệp', {
    canvasWidth: 1080,
    canvasHeight: 1920,
  });
  assert.equal(vn.scriptProfile.dominantScript, 'latin');
  assert.equal(vn.scriptProfile.hasVietnameseDiacritics, true);
  assert.ok(vn.lineHeight >= 1.3);

  const rtl = resolveCaptionTypography('مرحبا بكم في محرر الفيديو', {
    canvasWidth: 1920,
    canvasHeight: 1080,
  });
  assert.equal(rtl.scriptProfile.dominantScript, 'rtl');
  assert.equal(rtl.writingDirection, 'rtl');

  const secondary = resolveCaptionTypography('Subtitle translation', { role: 'secondary' });
  const primary = resolveCaptionTypography('Subtitle translation', { role: 'primary' });
  assert.ok(secondary.fontSizePx < primary.fontSizePx);
});

test('wrapBilingualLines wraps mixed CJK/Latin lines cleanly without breaking Kinsoku or mid-word', () => {
  const res = wrapBilingualLines(
    'This is a cinematic color grading tutorial for creators.',
    '这是一个面向创作者的电影调色教程，欢迎观看！',
    { maxVisualUnitsPerLine: 28, maxLinesPerLanguage: 2, balanceLines: true }
  );

  assert.equal(res.primaryLines.length, 2);
  assert.equal(res.secondaryLines.length, 2);
  assert.equal(res.truncated, false);
  assert.equal(res.allLines.length, 4);

  // Neither primary line should split a Latin word mid-character
  assert.equal(res.primaryLines.join(' ').replace(/\s+/g, ' '), 'This is a cinematic color grading tutorial for creators.');

  // Kinsoku: second CJK line must NOT begin with '，' or '！'
  const secondCjkLine = res.secondaryLines[1];
  assert.ok(!/^[，。！？]/.test(secondCjkLine), `Kinsoku violation at start of line: "${secondCjkLine}"`);

  // Truncation with ellipsis when text exceeds maxLinesPerLanguage
  const overflow = wrapBilingualLines(
    'One two three four five six seven eight nine ten eleven twelve thirteen.',
    undefined,
    { maxVisualUnitsPerLine: 18, maxLinesPerLanguage: 2 }
  );
  assert.equal(overflow.truncated, true);
  assert.equal(overflow.primaryLines.length, 2);
  assert.ok(overflow.primaryLines[1].endsWith('…'));
  assert.ok(measureVisualWidth(overflow.primaryLines[1]) <= 18);
});

test('computeSubtitleSafeBox computes platform HUD margins and validates dimensions', () => {
  assert.throws(() => computeSubtitleSafeBox(0, 1080), RangeError);
  assert.throws(() => computeSubtitleSafeBox(1920, -10), RangeError);

  const tiktok = computeSubtitleSafeBox(1080, 1920, { platform: 'tiktok', alignment: 'bottom' });
  assert.equal(tiktok.aspectCategory, 'portrait');
  // TikTok portrait keeps generous bottom & right HUD margins
  assert.ok(tiktok.marginBottomPx >= Math.round(1920 * 0.23));
  assert.ok(tiktok.marginRightPx > tiktok.marginLeftPx);
  assert.ok(tiktok.y + tiktok.height <= 1920 - tiktok.marginBottomPx + 1);

  const youtube = computeSubtitleSafeBox(1920, 1080, { platform: 'youtube', alignment: 'bottom' });
  assert.equal(youtube.aspectCategory, 'landscape');
  assert.equal(youtube.marginLeftPx, youtube.marginRightPx);
  assert.ok(youtube.recommendedMaxVisualUnits > tiktok.recommendedMaxVisualUnits);

  const topAligned = computeSubtitleSafeBox(1080, 1080, { platform: 'broadcast', alignment: 'top' });
  assert.equal(topAligned.aspectCategory, 'square');
  assert.equal(topAligned.y, topAligned.marginTopPx);
  assert.equal(analyzeCaptionScript('Hello 世界').dominantScript, 'mixed');
});
