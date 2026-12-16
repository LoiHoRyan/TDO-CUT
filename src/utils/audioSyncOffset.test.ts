import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignMultipleAudioTracks,
  detectClapTransient,
  extractRmsEnvelope,
  findAudioSyncOffset,
} from './audioSyncOffset.ts';

function generateClapBuffer(
  durationSec: number,
  sampleRate: number,
  clapTimeSec: number,
  amplitude = 0.9,
  noiseFloor = 0.002
): Float32Array {
  const length = Math.round(durationSec * sampleRate);
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    // Deterministic pseudo-noise background
    buf[i] = Math.sin(i * 0.37) * noiseFloor;
  }
  const clapSample = Math.round(clapTimeSec * sampleRate);
  const decaySamples = Math.round(0.03 * sampleRate);
  for (let k = 0; k < decaySamples && clapSample + k < length; k++) {
    const env = Math.exp(-k / (0.006 * sampleRate));
    buf[clapSample + k] += amplitude * env * Math.sin(k * 0.65);
  }
  return buf;
}

test('extractRmsEnvelope computes accurate windowed RMS and detectClapTransient locates clap peak', () => {
  const sampleRate = 48000;
  const pcm = generateClapBuffer(2.0, sampleRate, 0.75, 0.95);

  const env = extractRmsEnvelope(pcm, { sampleRate, windowSizeSamples: 480, hopSizeSamples: 240 });
  assert.equal(env.frameRateHz, 200);
  assert.ok(env.peakRms > 0.25);
  assert.ok(env.peakRms > env.meanRms * 5);

  const clap = detectClapTransient(pcm, { sampleRate });
  assert.ok(clap !== null);
  assert.ok(Math.abs(clap.timestampSec - 0.75) < 0.02);
  assert.ok(clap.snrDb > 15);
});

test('findAudioSyncOffset recovers positive and negative clap lags in envelope mode', () => {
  const sampleRate = 48000;
  const ref = generateClapBuffer(2.5, sampleRate, 0.6, 0.9);
  const delayed = generateClapBuffer(2.5, sampleRate, 0.85, 0.75); // +250ms lag
  const early = generateClapBuffer(2.5, sampleRate, 0.42, 0.85); // -180ms lag

  const delayedRes = findAudioSyncOffset(ref, delayed, {
    sampleRate,
    maxLagMs: 1000,
    mode: 'envelope',
  });
  assert.ok(Math.abs(delayedRes.offsetMs - 250) <= 6, `expected ~250ms, got ${delayedRes.offsetMs}`);
  assert.ok(Math.abs(delayedRes.recommendedTargetShiftSec + 0.25) <= 0.006);
  assert.ok(delayedRes.correlation > 0.9);
  assert.ok(delayedRes.confidence > 0.75);

  const earlyRes = findAudioSyncOffset(ref, early, {
    sampleRate,
    maxLagMs: 1000,
    mode: 'envelope',
  });
  assert.ok(Math.abs(earlyRes.offsetMs + 180) <= 6, `expected ~-180ms, got ${earlyRes.offsetMs}`);
  assert.ok(Math.abs(earlyRes.recommendedTargetShiftSec - 0.18) <= 0.006);
  assert.ok(earlyRes.correlation > 0.9);
});

test('findAudioSyncOffset supports sample-accurate waveform cross-correlation and multi-track batching', () => {
  const sampleRate = 16000;
  const ref = generateClapBuffer(0.25, sampleRate, 0.08, 0.9, 0);
  const exactShiftSamples = 137;
  const shifted = new Float32Array(ref.length);
  for (let i = exactShiftSamples; i < shifted.length; i++) {
    shifted[i] = ref[i - exactShiftSamples];
  }

  const wfRes = findAudioSyncOffset(ref, shifted, {
    sampleRate,
    mode: 'waveform',
    maxLagSamples: 400,
  });
  assert.ok(Math.abs(wfRes.lagSamples - exactShiftSamples) <= 1, `got ${wfRes.lagSamples}`);
  assert.ok(wfRes.correlation > 0.98);

  const batch = alignMultipleAudioTracks(
    ref,
    [
      { id: 'mic-a', pcm: shifted },
      { id: 'silent', pcm: new Float32Array(ref.length) },
    ],
    { sampleRate, mode: 'waveform', maxLagSamples: 400 }
  );
  assert.equal(batch.length, 2);
  assert.ok(Math.abs(batch[0].lagSamples - exactShiftSamples) <= 1);
  assert.equal(batch[1].confidence, 0);
  assert.equal(batch[1].lagSamples, 0);
});
