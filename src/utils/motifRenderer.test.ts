import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTIF_PRESET_CATALOG,
  computeMotifFrameMetrics,
  sanitizeSvgMarkup,
  interpolateMotifTemplate,
} from './motifRenderer.ts';

test('MOTIF_PRESET_CATALOG includes core animated code-as-video overlays', () => {
  const ids = MOTIF_PRESET_CATALOG.map((p) => p.id);
  assert.ok(ids.includes('countdown'));
  assert.ok(ids.includes('lower_third'));
  assert.ok(ids.includes('breaking_ticker'));
  assert.ok(ids.includes('progress_bar'));
  assert.ok(ids.includes('audio_visualizer'));
  assert.ok(ids.includes('kpi_card'));
});

test('computeMotifFrameMetrics advances monotonically with bounded easing', () => {
  const m0 = computeMotifFrameMetrics(0, 5);
  const mHalf = computeMotifFrameMetrics(2.5, 5);
  const mEnd = computeMotifFrameMetrics(5, 5);

  assert.equal(m0.progress, 0);
  assert.equal(m0.remainingSec, 5);
  assert.equal(mHalf.progress, 0.5);
  assert.ok(mHalf.easedProgress > 0.5);
  assert.equal(mEnd.progress, 1);
  assert.equal(mEnd.pct, 100);
});

test('sanitizeSvgMarkup strips scripts/event handlers and interpolateMotifTemplate evaluates tokens', () => {
  const dirty = `<svg onload="alert(1)"><script>fetch('x')</script><text>{{title}} {{pct}}% ({{rem}}s)</text></svg>`;
  const metrics = computeMotifFrameMetrics(2, 4);
  const clean = interpolateMotifTemplate(
    dirty,
    { presetId: 'custom_svg', title: 'EXPORT', accentColor: '#00CAE0' },
    metrics
  );
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onload='), false);
  assert.equal(clean.includes('EXPORT 50% (2s)'), true);
});
