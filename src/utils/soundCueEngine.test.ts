import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SFX_LIBRARY,
  SOUND_CUE_DEFAULTS,
  alignSfxStartToImpactTime,
  synthesizeSamples,
} from './webAudioSynthesizer.ts';

test('bundled real SFX assets exist under public/assets/sfx and stay lightweight', () => {
  const realItems = SFX_LIBRARY.filter((item) => item.isRealAudio && item.assetUrl);
  assert.ok(realItems.length >= 20);
  for (const item of realItems) {
    const rel = String(item.assetUrl).replace(/^\//, '');
    const abs = path.join(process.cwd(), 'public', rel);
    assert.ok(fs.existsSync(abs), `Expected SFX asset file missing: ${abs}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 1000 && stat.size < 250_000, `Unexpected asset size for ${rel}: ${stat.size}`);
  }
});

test('alignSfxStartToImpactTime aligns SFX peak offset with timeline impact timestamp', () => {
  const riser = SFX_LIBRARY.find((s) => s.id === 'suspense_riser');
  assert.ok(riser);
  const startAt = alignSfxStartToImpactTime(5.0, riser);
  assert.equal(startAt, Number((5.0 - (riser.peakOffsetSec ?? 0)).toFixed(3)));
  assert.equal(alignSfxStartToImpactTime(0.1, riser), 0);
  assert.equal(SOUND_CUE_DEFAULTS.targetMasterLufs, -14);
});

test('synthesizeSamples produces non-identical variations across seeds and distinct A/B BGM bars', () => {
  const a = synthesizeSamples('bgm_lofi', 24000, 10.0, 1);
  const b = synthesizeSamples('bgm_lofi', 24000, 10.0, 2);
  assert.equal(a.length, 240000);
  let diffSum = 0;
  for (let i = 0; i < 4800; i++) {
    diffSum += Math.abs(a[i] - b[i]);
  }
  assert.ok(diffSum > 1, 'Expected seed variation to produce distinct acoustic samples');

  // Verify Section A (0..1s) differs from Section B (5..6s) so BGM is non-repetitive
  let abSectionDiff = 0;
  for (let i = 0; i < 24000; i++) {
    abSectionDiff += Math.abs(a[i] - a[i + 24000 * 5]);
  }
  assert.ok(abSectionDiff > 50, 'Expected evolving A/B harmonic progression inside BGM');
});
