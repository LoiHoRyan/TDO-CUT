import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDualEnvelopeBars,
  detectClippingRegions,
  downsampleChannelPeaks,
  findSilenceSpans,
} from './waveformRenderer.ts';

test('downsampleChannelPeaks extracts exact min/max/absPeak buckets and handles edge cases', () => {
  const empty = downsampleChannelPeaks(new Float32Array(0), 10);
  assert.equal(empty.bucketCount, 0);
  assert.deepEqual(empty.absPeaks, []);

  const signal = new Float32Array([-0.8, 0.2, 0.9, -0.1, 0.3, -0.4, 0.5, 1.5]);
  const res = downsampleChannelPeaks(signal, 4);
  assert.equal(res.bucketCount, 4);
  assert.deepEqual(res.minPeaks, [
    Math.fround(-0.8),
    Math.fround(-0.1),
    Math.fround(-0.4),
    Math.fround(0.5),
  ]);
  assert.deepEqual(res.maxPeaks, [
    Math.fround(0.2),
    Math.fround(0.9),
    Math.fround(0.3),
    Math.fround(1.5),
  ]);
  assert.ok(Math.abs(res.absPeaks[0] - 0.8) < 1e-6);
  assert.ok(Math.abs(res.absPeaks[1] - 0.9) < 1e-6);
  assert.ok(Math.abs(res.absPeaks[2] - 0.4) < 1e-6);
  assert.ok(Math.abs(res.absPeaks[3] - 1.5) < 1e-6);

  // clampUnit bounds peaks to [-1, 1]
  const clamped = downsampleChannelPeaks(signal, 4, { clampUnit: true });
  assert.equal(clamped.maxPeaks[3], 1);
  assert.equal(clamped.absPeaks[3], 1);

  // Handles NaN safely and bucketCount > sampleCount
  const withNaN = [NaN, 0.25, -0.5];
  const upsampled = downsampleChannelPeaks(withNaN, 6);
  assert.equal(upsampled.bucketCount, 6);
  assert.ok(upsampled.absPeaks.every((p) => Number.isFinite(p)));
});

test('buildDualEnvelopeBars normalizes peak and RMS with rms <= peak in both linear and dB modes', () => {
  const sampleRate = 1000;
  const samples = new Float32Array(sampleRate);
  // First half quiet sine (~0.25 peak), second half louder sine (~0.5 peak)
  for (let i = 0; i < 500; i++) {
    samples[i] = 0.25 * Math.sin((2 * Math.PI * 50 * i) / sampleRate);
  }
  for (let i = 500; i < 1000; i++) {
    samples[i] = 0.5 * Math.sin((2 * Math.PI * 50 * i) / sampleRate);
  }

  const normalized = buildDualEnvelopeBars(samples, 10, { normalize: true });
  assert.equal(normalized.barCount, 10);
  assert.ok(Math.abs(normalized.maxRawPeak - 0.5) < 1e-3);

  // First half peak should normalize to ~0.5, second half to ~1.0
  assert.ok(Math.abs(normalized.bars[2].peak - 0.5) < 0.05);
  assert.ok(Math.abs(normalized.bars[7].peak - 1.0) < 0.05);

  for (const bar of normalized.bars) {
    assert.ok(bar.rms <= bar.peak + 1e-9);
    assert.ok(bar.peak >= 0 && bar.peak <= 1);
    assert.equal(bar.isClipped, false);
  }

  // dB mode + silent buffer invariance
  const dbBars = buildDualEnvelopeBars(samples, 4, {
    normalize: false,
    scaleMode: 'db',
    dbFloor: -60,
  });
  for (const bar of dbBars.bars) {
    assert.ok(bar.rms <= bar.peak + 1e-9);
    assert.ok(bar.peak > 0 && bar.peak < 1);
  }

  const silent = buildDualEnvelopeBars(new Float32Array(100), 5);
  assert.equal(silent.maxRawPeak, 0);
  assert.ok(silent.bars.every((b) => b.peak === 0 && b.rms === 0));
});

test('detectClippingRegions identifies clipped spans, merges small gaps, and reports seconds', () => {
  const sr = 1000;
  const buf = new Float32Array(1000);
  // Clipped run 1: samples 100..104
  for (let i = 100; i <= 104; i++) buf[i] = 1.02;
  // Single sample gap at 105, then clipped run 2: samples 106..108
  buf[105] = 0.5;
  for (let i = 106; i <= 108; i++) buf[i] = -1.05;
  // Isolated 1-sample spike at 500
  buf[500] = 1.0;

  // Without merge, 3 regions (including isolated spike)
  const rawReport = detectClippingRegions(buf, { sampleRate: sr });
  assert.equal(rawReport.hasClipping, true);
  assert.equal(rawReport.regions.length, 3);
  assert.equal(rawReport.totalClippedSamples, 9);
  assert.ok(Math.abs(rawReport.maxAbsSample - 1.05) < 1e-6);

  // With mergeGapSamples=1 and minConsecutiveSamples=3 -> merges 100..108 and filters out isolated spike at 500
  const merged = detectClippingRegions(buf, {
    sampleRate: sr,
    mergeGapSamples: 1,
    minConsecutiveSamples: 3,
  });
  assert.equal(merged.regions.length, 1);
  assert.equal(merged.regions[0].startSample, 100);
  assert.equal(merged.regions[0].endSample, 109);
  assert.equal(merged.regions[0].startSec, 0.1);
  assert.equal(merged.regions[0].endSec, 0.109);
  assert.equal(merged.totalClippedSamples, 8);
});

test('findSilenceSpans locates true silence windows and ignores brief pauses shorter than minDurationSec', () => {
  const sr = 1000;
  const buf = new Float32Array(2000); // 2.0s total

  // 0.00s - 0.50s: loud speech/tone (0.5 amplitude)
  for (let i = 0; i < 500; i++) {
    buf[i] = 0.5 * Math.sin((2 * Math.PI * 100 * i) / sr);
  }
  // 0.50s - 1.10s: silence (0.60s silent span)
  // 1.10s - 1.40s: loud tone
  for (let i = 1100; i < 1400; i++) {
    buf[i] = 0.5 * Math.sin((2 * Math.PI * 100 * i) / sr);
  }
  // 1.40s - 1.50s: brief 0.10s pause (should be ignored with minDurationSec = 0.25)
  // 1.50s - 2.00s: loud tone
  for (let i = 1500; i < 2000; i++) {
    buf[i] = 0.5 * Math.sin((2 * Math.PI * 100 * i) / sr);
  }

  const spans = findSilenceSpans(buf, {
    sampleRate: sr,
    thresholdDbfs: -40,
    minDurationSec: 0.25,
    windowSizeSamples: 20,
    hopSizeSamples: 10,
  });

  assert.equal(spans.length, 1);
  assert.ok(spans[0].startSec >= 0.49 && spans[0].startSec <= 0.52);
  assert.ok(spans[0].endSec >= 1.08 && spans[0].endSec <= 1.11);
  assert.ok(spans[0].durationSec >= 0.55);
  assert.equal(spans[0].avgRmsDbfs, -Infinity);
});
