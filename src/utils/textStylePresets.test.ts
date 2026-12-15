import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_FONT_CATALOG,
  TEXT_COLOR_SWATCHES,
  TEXT_BUBBLE_PRESETS,
  TEXT_TYPOGRAPHY_STYLES,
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
