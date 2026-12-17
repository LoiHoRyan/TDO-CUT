import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBiquadFilter,
  applyDialogueDuckingEnvelope,
  applyFadeEnvelope,
  applySoftClipLimiter,
  computeBiquadLowShelfCoeffs,
  computePeakDbfs,
  measureIntegratedLufsApprox,
  normalizePcmToTargetLufs,
  timeStretchChannelKeepPitch,
} from './audioMastering.ts';

function generateSine(freqHz: number, sampleRate: number, durationSec: number, amplitude = 1): Float32Array {
  const len = Math.round(sampleRate * durationSec);
  const out = new Float32Array(len);
  const w = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < len; i++) {
    out[i] = amplitude * Math.sin(w * i);
  }
  return out;
}

function measureRmsDb(samples: Float32Array, startFrame = 0, endFrame = samples.length): number {
  let sumSq = 0;
  let count = 0;
  for (let i = startFrame; i < endFrame; i++) {
    sumSq += samples[i] * samples[i];
    count++;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, count));
  return rms <= 1e-12 ? -Infinity : 20 * Math.log10(rms);
}

test('computePeakDbfs measures sample peaks accurately and returns -Infinity for silence', () => {
  assert.equal(computePeakDbfs(new Float32Array(0)), -Infinity);
  assert.equal(computePeakDbfs(new Float32Array(1024)), -Infinity);

  const fullScale = new Float32Array([0, -1.0, 0.25]);
  assert.ok(Math.abs(computePeakDbfs(fullScale) - 0) < 1e-6);

  const halfScale = new Float32Array([0.1, -0.5, 0.25]);
  assert.ok(Math.abs(computePeakDbfs(halfScale) - 20 * Math.log10(0.5)) < 1e-5);
});

test('measureIntegratedLufsApprox implements K-weighting, stereo summing, and relative gating', () => {
  const sr = 48000;
  assert.equal(measureIntegratedLufsApprox(new Float32Array(sr), sr), -Infinity);

  const loud1k = generateSine(1000, sr, 1.5, 0.5);
  const quieter1k = generateSine(1000, sr, 1.5, 0.25);
  const lufsLoud = measureIntegratedLufsApprox(loud1k, sr);
  const lufsQuieter = measureIntegratedLufsApprox(quieter1k, sr);

  assert.ok(Number.isFinite(lufsLoud) && lufsLoud > -15 && lufsLoud < -5);
  // Halving amplitude lowers loudness by ~6.02 LU
  assert.ok(Math.abs(lufsLoud - lufsQuieter - 6.0206) < 0.05);

  // Stereo dual-mono sums power (+3.01 LU over single mono channel)
  const lufsStereo = measureIntegratedLufsApprox([loud1k, loud1k], sr);
  assert.ok(Math.abs(lufsStereo - lufsLoud - 3.0103) < 0.05);

  // K-weighting attenuates 50 Hz sub-bass relative to 4 kHz presence boost
  const sub50 = generateSine(50, sr, 1.5, 0.5);
  const presence4k = generateSine(4000, sr, 1.5, 0.5);
  assert.ok(measureIntegratedLufsApprox(presence4k, sr) > measureIntegratedLufsApprox(sub50, sr) + 3.0);

  // Relative gating (-10 LU) ignores long very quiet lead-in before loud program
  // (ungated average over 3s silence + 1.5s loud would drop by ~4.77 LU, whereas gated stays within ~0.6 LU)
  const quietLead = generateSine(1000, sr, 3.0, 0.002); // ~-54 dB quiet
  const combined = new Float32Array(quietLead.length + loud1k.length);
  combined.set(quietLead, 0);
  combined.set(loud1k, quietLead.length);
  const lufsCombined = measureIntegratedLufsApprox(combined, sr);
  assert.ok(
    Math.abs(lufsCombined - lufsLoud) < 0.6,
    `Expected gated LUFS (${lufsCombined}) to stay close to loud section (${lufsLoud})`
  );
});

test('applySoftClipLimiter enforces ceilingDbfs while keeping quiet signals transparent', () => {
  const quiet = new Float32Array([0, 0.1, -0.25, 0.3]);
  const passed = applySoftClipLimiter(quiet, { ceilingDbfs: -1.0, kneeDb: 3.0 });
  for (let i = 0; i < quiet.length; i++) {
    assert.ok(Math.abs(passed[i] - quiet[i]) < 1e-6);
  }

  const hotSine = generateSine(440, 48000, 0.1, 1.0);
  const limited = applySoftClipLimiter(hotSine, {
    ceilingDbfs: -1.0,
    driveDb: 18,
    kneeDb: 3.0,
  });
  const peakDbfs = computePeakDbfs(limited);
  assert.ok(peakDbfs <= -1.0 + 1e-4, `Expected peak <= -1.0 dBFS, got ${peakDbfs}`);
  assert.ok(peakDbfs > -1.25, `Expected soft clipper to approach ceiling smoothly, got ${peakDbfs}`);

  // Verify monotonic ordering for positive inputs (no foldback)
  const ramp = new Float32Array([0.2, 0.7, 1.2, 2.5, 6.0]);
  const rampOut = applySoftClipLimiter(ramp, { ceilingDbfs: -1.0 });
  for (let i = 1; i < rampOut.length; i++) {
    assert.ok(rampOut[i] >= rampOut[i - 1]);
  }
});

test('applyFadeEnvelope supports linear, equal_power, scurve, and stereo interleaved PCM', () => {
  const sr = 1000;
  const stereo = new Float32Array(2000).fill(1.0); // 1000 stereo frames = 1.0s
  const faded = applyFadeEnvelope(stereo, sr, 0.2, 0.2, 'equal_power', 2);

  // Frame 0 and final frame are zeroed on both L & R
  assert.equal(faded[0], 0);
  assert.equal(faded[1], 0);
  assert.equal(faded[faded.length - 2], 0);
  assert.equal(faded[faded.length - 1], 0);

  // Midpoint frame is untouched at 1.0
  assert.equal(faded[500 * 2], 1.0);
  assert.equal(faded[500 * 2 + 1], 1.0);

  // Equal-power midpoint (~0.1s) is ~sin(pi/4) = 0.7071
  const midFadeIn = faded[100 * 2];
  assert.ok(Math.abs(midFadeIn - Math.SQRT1_2) < 0.02, `Expected ~0.7071, got ${midFadeIn}`);

  // S-curve fade midpoint is ~0.5
  const mono = new Float32Array(1000).fill(1.0);
  const sCurve = applyFadeEnvelope(mono, sr, 0.201, 0, 'scurve', 1);
  assert.ok(Math.abs(sCurve[100] - 0.5) < 0.02, `Expected ~0.5 at s-curve midpoint, got ${sCurve[100]}`);
});

test('computeBiquadLowShelfCoeffs produces exact DC/Nyquist gains and boosts bass selectively', () => {
  const bypass = computeBiquadLowShelfCoeffs(48000, 120, 0);
  assert.deepEqual(bypass, { b0: 1, b1: 0, b2: 0, a0: 1, a1: 0, a2: 0 });

  const gainDb = 6.0;
  const coeffs = computeBiquadLowShelfCoeffs(48000, 150, gainDb);
  // DC response H(z=1) == 10^(gainDb/20), Nyquist response H(z=-1) == 1
  const dcGain = (coeffs.b0 + coeffs.b1 + coeffs.b2) / (1 + coeffs.a1 + coeffs.a2);
  const nyquistGain = (coeffs.b0 - coeffs.b1 + coeffs.b2) / (1 - coeffs.a1 + coeffs.a2);
  assert.ok(Math.abs(dcGain - Math.pow(10, gainDb / 20)) < 1e-6);
  assert.ok(Math.abs(nyquistGain - 1.0) < 1e-6);

  // Practical filtering check: 60 Hz tone boosted ~+6 dB, 5 kHz tone unchanged
  const sr = 48000;
  const bass = generateSine(60, sr, 0.5, 0.2);
  const treble = generateSine(5000, sr, 0.5, 0.2);
  const bassOut = applyBiquadFilter(bass, coeffs);
  const trebleOut = applyBiquadFilter(treble, coeffs);

  const bassBoost = measureRmsDb(bassOut, 4800) - measureRmsDb(bass, 4800);
  const trebleDelta = measureRmsDb(trebleOut, 4800) - measureRmsDb(treble, 4800);
  assert.ok(bassBoost > 4.8 && bassBoost < 6.2, `Expected ~+5.5dB bass boost, got ${bassBoost}`);
  assert.ok(Math.abs(trebleDelta) < 0.1, `Expected negligible treble change, got ${trebleDelta}`);
});

test('applyDialogueDuckingEnvelope ducks music smoothly over speech segments and recovers', () => {
  const sr = 1000;
  const music = new Float32Array(4000).fill(1.0); // 4 seconds
  const ducked = applyDialogueDuckingEnvelope(
    music,
    sr,
    [{ startSec: 1.0, endSec: 2.0 }],
    { duckDepthDb: -12, attackSec: 0.05, releaseSec: 0.12, lookaheadSec: 0.03 }
  );

  // Before lookahead (0..0.9s): unattenuated ~1.0
  assert.ok(Math.abs(ducked[500] - 1.0) < 1e-4);

  // During steady dialogue center (1.5s): near -12 dB (~0.2512)
  const expectedDuckGain = Math.pow(10, -12 / 20);
  assert.ok(
    Math.abs(ducked[1500] - expectedDuckGain) < 0.02,
    `Expected ducked gain ~${expectedDuckGain}, got ${ducked[1500]}`
  );

  // Lookahead engages before t = 1.0s
  assert.ok(ducked[990] < 0.98);

  // Long after speech ends (3.5s): recovered back near 1.0
  assert.ok(ducked[3500] > 0.99);
});

test('normalizePcmToTargetLufs brings quiet audio toward -14 LUFS within ceiling', () => {
  const sr = 48000;
  const quiet = generateSine(1000, sr, 1.0, 0.05);
  const result = normalizePcmToTargetLufs(quiet, sr, -14, -1.0);
  const outLufs = measureIntegratedLufsApprox(result.samples, sr);

  assert.ok(result.appliedGainDb > 10);
  assert.ok(Math.abs(outLufs - -14) < 0.5, `Expected ~-14 LUFS, got ${outLufs}`);
  assert.ok(result.outputPeakDbfs <= -1.0 + 1e-4);
});

test('timeStretchChannelKeepPitch scales duration without altering amplitude stability', () => {
  const sr = 24000;
  const tone = generateSine(220, sr, 1.2, 0.5);

  const faster = timeStretchChannelKeepPitch(tone, sr, 1.5);
  assert.equal(faster.length, Math.round(tone.length / 1.5));
  for (let i = 0; i < faster.length; i++) {
    assert.ok(Number.isFinite(faster[i]));
    assert.ok(Math.abs(faster[i]) <= 0.75);
  }
  assert.ok(measureRmsDb(faster, 1000, faster.length - 1000) > -15);

  const slower = timeStretchChannelKeepPitch(tone, sr, 0.85);
  assert.equal(slower.length, Math.round(tone.length / 0.85));
  assert.ok(measureRmsDb(slower, 1000, slower.length - 1000) > -15);

  // Short buffer between 512 and winLen (~2016 at 48kHz) must not collapse to index 0
  const shortSig = new Float32Array(900);
  for (let i = 0; i < shortSig.length; i++) {
    shortSig[i] = i >= 450 ? 0.5 : 0;
  }
  const shortStretched = timeStretchChannelKeepPitch(shortSig, 48000, 1.5);
  assert.equal(shortStretched.length, Math.round(900 / 1.5));
  assert.ok(shortStretched[shortStretched.length - 1] > 0.4, 'Short buffer tail must reflect actual later samples');
});
