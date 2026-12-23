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
import {
  buildProceduralAudioCueUrl,
  buildProceduralAudioCueWavBytes,
  decodeWavBytesToSummary,
  hydrateAudioCueItem,
  hydrateSfxLibraryWithProceduralCues,
  resolveAudioCueUrl,
  resolveCuePresetId,
} from './soundCueEngine.ts';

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

test('buildProceduralAudioCueUrl generates valid, non-silent stereo PCM WAV data URLs for ambient/SFX/BGM items', () => {
  const cues: Array<[string, string, number, string]> = [
    ['cloud-4', 'Cloud_Voiceover_Studio_Master.wav', 4.0, 'bgm_podcast'],
    ['ambient-rain-01', 'Heavy Night Rain Ambience', 2.5, 'ambient_rain'],
    ['ambient-ocean-02', 'Ocean Surf Loop', 2.2, 'ambient_ocean'],
    ['bgm_cyber', 'Cyberpunk Synthwave 2077', 3.0, 'bgm_cyber'],
    ['whoosh', 'Whoosh Transition', 0.8, 'whoosh'],
  ];

  for (const [id, name, dur, expectedPreset] of cues) {
    assert.equal(resolveCuePresetId(id, name), expectedPreset);
    const dataUrl = buildProceduralAudioCueUrl(id, name, dur);
    assert.ok(dataUrl.startsWith('data:audio/wav;base64,'));
    const summary = decodeWavBytesToSummary(dataUrl);
    assert.equal(summary.isValidWav, true, `Expected valid WAV header for ${id}`);
    assert.equal(summary.numChannels, 2);
    assert.equal(summary.bitsPerSample, 16);
    assert.ok(Math.abs(summary.durationSec - dur) < 0.02, `Expected duration ~${dur}s, got ${summary.durationSec}s`);
    assert.ok(summary.peakAmplitude > 0.1 && summary.peakAmplitude <= 1.0, `Unexpected peak for ${id}: ${summary.peakAmplitude}`);
    assert.ok(summary.rmsAmplitude > 0.01, `Expected audible RMS energy for ${id}`);
  }
});

test('buildProceduralAudioCueWavBytes caches deterministically and produces distinct waveforms per category', () => {
  const rain = buildProceduralAudioCueWavBytes('amb-rain', 'Rain Storm', 1.5);
  const pad = buildProceduralAudioCueWavBytes('custom-cue-99', 'Studio Texture', 1.5);
  assert.notEqual(rain.presetId, pad.presetId);
  assert.ok(rain.wavBytes.byteLength > 44);
  assert.notDeepEqual(rain.wavBytes.subarray(44, 444), pad.wavBytes.subarray(44, 444));

  const url1 = buildProceduralAudioCueUrl('bgm_lofi', 'Lo-Fi Chill', 2.0);
  const url2 = buildProceduralAudioCueUrl('bgm_lofi', 'Lo-Fi Chill', 2.0);
  assert.equal(url1, url2);
});

test('resolveAudioCueUrl & hydrateSfxLibraryWithProceduralCues replace dead/missing external paths cleanly', () => {
  const knownAssets = new Set(['/assets/sfx/pop-bubble.mp3']);
  assert.equal(
    resolveAudioCueUrl('pop_bubble', 'Pop', '/assets/sfx/pop-bubble.mp3', 0.5, knownAssets),
    '/assets/sfx/pop-bubble.mp3'
  );
  assert.equal(
    resolveAudioCueUrl('blob-item', 'Custom', 'blob:http://localhost/1234', 1.0, knownAssets),
    'blob:http://localhost/1234'
  );

  const deadReplaced = resolveAudioCueUrl(
    'dead_external',
    'Missing Rain',
    'https://cdn.example.invalid/missing-rain.mp3',
    1.2,
    knownAssets
  );
  assert.ok(deadReplaced.startsWith('data:audio/wav;base64,'));
  assert.equal(decodeWavBytesToSummary(deadReplaced).isValidWav, true);

  const stockAudio = hydrateAudioCueItem({
    id: 'cloud-4',
    name: 'Cloud_Voiceover_Studio_Master.wav',
    dur: 2.0,
  });
  assert.equal(stockAudio.isProceduralCue, true);
  assert.ok(stockAudio.mediaUrl.startsWith('data:audio/wav;base64,'));

  const hydratedLib = hydrateSfxLibraryWithProceduralCues(SFX_LIBRARY, knownAssets);
  assert.equal(hydratedLib.length, SFX_LIBRARY.length);
  const bundledFirst = hydratedLib.find((x) => x.mediaUrl === '/assets/sfx/pop-bubble.mp3');
  assert.ok(bundledFirst);
  assert.equal(bundledFirst.isProceduralCue, false);
  const unbundledEntry = hydratedLib.find((x) => !x.isRealAudio);
  assert.ok(unbundledEntry);
  assert.equal(unbundledEntry.isProceduralCue, true);
  assert.ok(unbundledEntry.mediaUrl.startsWith('data:audio/wav;base64,'));
});
