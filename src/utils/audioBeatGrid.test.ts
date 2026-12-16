import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAudioBeatMarkers,
  detectAudioBeatTimestamps,
  estimateBpmFromPeaks,
  snapClipsToBeatGrid,
} from './audioBeatGrid.ts';

function synthesizeClickTrack(
  sampleRate: number,
  durationSec: number,
  beatTimesSec: readonly number[],
  amplitude = 0.9
): Float32Array {
  const len = Math.round(sampleRate * durationSec);
  const out = new Float32Array(len);
  const clickSamples = Math.round(sampleRate * 0.035);

  for (const beatSec of beatTimesSec) {
    const startIdx = Math.round(beatSec * sampleRate);
    for (let i = 0; i < clickSamples && startIdx + i < len; i++) {
      if (startIdx + i < 0) continue;
      const env = Math.exp(-i / (sampleRate * 0.008));
      out[startIdx + i] += amplitude * env * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
    }
  }
  return out;
}

test('detectAudioBeatTimestamps detects rhythmic click transients accurately and ignores silence', () => {
  const sr = 48000;
  assert.deepEqual(detectAudioBeatTimestamps(new Float32Array(0), sr), []);
  assert.deepEqual(detectAudioBeatTimestamps(new Float32Array(sr), sr), []);
  assert.throws(() => detectAudioBeatTimestamps(new Float32Array(128), 0), RangeError);

  // 120 BPM clicks at 0.5, 1.0, 1.5, 2.0, 2.5, 3.0 seconds
  const expectedBeats = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
  const pcm = synthesizeClickTrack(sr, 3.5, expectedBeats, 0.95);
  const detected = detectAudioBeatTimestamps(pcm, sr);

  assert.equal(detected.length, expectedBeats.length, `Expected ${expectedBeats.length} beats, got ${detected.join(', ')}`);
  for (let i = 0; i < expectedBeats.length; i++) {
    assert.ok(
      Math.abs(detected[i] - expectedBeats[i]) < 0.03,
      `Beat ${i} mismatch: expected ~${expectedBeats[i]}s, got ${detected[i]}s`
    );
  }
});

test('detectAudioBeatMarkers supports stereo interleaved audio and enforces refractory minIntervalSec', () => {
  const sr = 44100;
  const primary = synthesizeClickTrack(sr, 2.0, [0.4, 1.2], 0.9);
  const echo = synthesizeClickTrack(sr, 2.0, [0.49], 0.45);
  const mono = new Float32Array(primary.length);
  for (let i = 0; i < mono.length; i++) {
    mono[i] = primary[i] + echo[i];
  }
  // Interleave into stereo (L + R)
  const stereo = new Float32Array(mono.length * 2);
  for (let i = 0; i < mono.length; i++) {
    stereo[i * 2] = mono[i];
    stereo[i * 2 + 1] = mono[i] * 0.8;
  }

  const markers = detectAudioBeatMarkers(stereo, sr, {
    channels: 2,
    minIntervalSec: 0.25,
  });

  // 0.40s primary and 0.49s softer echo are within 0.25s so they merge into 0.40s, leaving 2 total beats
  assert.equal(markers.length, 2);
  assert.ok(Math.abs(markers[0].timestampSec - 0.4) < 0.04);
  assert.ok(Math.abs(markers[1].timestampSec - 1.2) < 0.04);
  assert.ok(markers[0].confidence > 0 && markers[0].confidence <= 1);
  assert.ok(markers[0].strength > 0);
});

test('estimateBpmFromPeaks recovers accurate tempo, handles octave folding, and handles insufficient peaks', () => {
  const empty = estimateBpmFromPeaks([]);
  assert.equal(empty.bpm, 0);
  assert.equal(empty.confidence, 0);

  const single = estimateBpmFromPeaks([1.0]);
  assert.equal(single.bpm, 0);
  assert.equal(single.sampleCount, 1);

  // 128 BPM -> beat interval = 60 / 128 = 0.46875s
  const interval128 = 60 / 128;
  const peaks128 = Array.from({ length: 12 }, (_, i) => i * interval128 + 0.1);
  const est128 = estimateBpmFromPeaks(peaks128);
  assert.ok(Math.abs(est128.bpm - 128) < 0.5, `Expected ~128 BPM, got ${est128.bpm}`);
  assert.ok(est128.confidence >= 0.9);
  assert.ok(Math.abs(est128.beatIntervalSec - interval128) < 0.003);

  // Double-time sparse beats (interval 1.0s = 60 BPM -> or 0.9s = 66.67 BPM; half-time 2.0s folds up to 60/120 BPM)
  const slowPeaks = [0, 1.3333, 2.6666, 4.0, 5.3333]; // 45 BPM -> folds to 90 BPM in [60, 180]
  const estFolded = estimateBpmFromPeaks(slowPeaks, { minBpm: 60, maxBpm: 180 });
  assert.ok(Math.abs(estFolded.bpm - 90) < 0.5, `Expected octave-folded 90 BPM, got ${estFolded.bpm}`);
});

test('snapClipsToBeatGrid snaps startTime within tolerance, supports subdivisions, and prevents track overlap', () => {
  const beats = [0.0, 0.5, 1.0, 1.5, 2.0];
  const clips = [
    { id: 'c1', trackIndex: 0, startTime: 0.46, duration: 0.5 }, // snaps to 0.5
    { id: 'c2', trackIndex: 0, startTime: 0.98, duration: 0.4 }, // snaps to 1.0
    { id: 'c3', trackIndex: 0, startTime: 2.35, duration: 0.5 }, // 0.35s away -> outside 0.15s tolerance
    { id: 'c4', trackIndex: 2, startTime: 1.23, duration: 0.3 }, // different track, with subdivisions=2 -> 1.25
  ];

  const snapped = snapClipsToBeatGrid(clips, beats, {
    toleranceSec: 0.15,
    subdivisions: 2,
    mode: 'move',
    preventOverlap: true,
  });

  // Original array must not be mutated
  assert.equal(clips[0].startTime, 0.46);

  assert.equal(snapped.snappedCount, 3);
  assert.equal(snapped.clips[0].startTime, 0.5);
  assert.equal(snapped.clips[1].startTime, 1.0);
  assert.equal(snapped.clips[2].startTime, 2.35);
  assert.equal(snapped.clips[3].startTime, 1.25);

  // Test overlap prevention on same track
  const overlapping = [
    { id: 'a', trackIndex: 0, startTime: 0.48, duration: 0.6 }, // snaps to 0.5, ends at 1.1
    { id: 'b', trackIndex: 0, startTime: 1.05, duration: 0.4 }, // 1.0 is before 1.1, must NOT overlap 'a'
  ];
  const safeRes = snapClipsToBeatGrid(overlapping, beats, { toleranceSec: 0.15, preventOverlap: true });
  assert.equal(safeRes.clips[0].startTime, 0.5);
  assert.ok(safeRes.clips[1].startTime >= 1.1 - 1e-9);

  // Test trim_end mode
  const trimRes = snapClipsToBeatGrid(
    [{ id: 't1', trackIndex: 1, startTime: 0.0, duration: 0.94 }],
    beats,
    { toleranceSec: 0.1, mode: 'trim_end' }
  );
  assert.equal(trimRes.snappedCount, 1);
  assert.equal(trimRes.clips[0].duration, 1.0);
});
