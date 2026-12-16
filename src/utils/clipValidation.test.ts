import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectTrack0OverlapsAndGaps,
  getMaxSourceBoundDuration,
  repairTrack0Sequence,
  sanitizeClipBounds,
  validateAndSanitizeTimeline,
  validateLinkedClipPairs,
  type ValidatableClip,
} from './clipValidation.ts';

test('sanitizeClipBounds clamps negative startTime, tiny/negative duration, speed, and sourceIn', () => {
  const raw: ValidatableClip = {
    id: 'c1',
    trackIndex: 0,
    startTime: -2.5,
    duration: 0.01,
    sourceIn: -1.2,
    speed: 0.01,
    sourceDuration: 20,
    mediaKind: 'video',
  };

  const res = sanitizeClipBounds(raw, { minDurationSec: 0.05, minSpeed: 0.1, maxSpeed: 100 });
  assert.equal(res.modified, true);
  assert.equal(res.clip.startTime, 0);
  assert.equal(res.clip.duration, 0.05);
  assert.equal(res.clip.sourceIn, 0);
  assert.equal(res.clip.speed, 0.1);
  assert.deepEqual(
    res.diagnostics.map((d) => d.code),
    ['NEGATIVE_START_TIME', 'INVALID_SPEED', 'NEGATIVE_SOURCE_IN', 'TINY_DURATION']
  );
  assert.ok(res.diagnostics.every((d) => d.repaired));
});

test('sanitizeClipBounds enforces sourceIn + duration * speed <= sourceDuration while exempting images', () => {
  const video: ValidatableClip = {
    id: 'v1',
    trackIndex: 0,
    startTime: 0,
    duration: 8,
    sourceIn: 2,
    sourceDuration: 10,
    speed: 2,
    mediaKind: 'video',
  };
  assert.equal(getMaxSourceBoundDuration(video), 4);

  const res = sanitizeClipBounds(video);
  assert.equal(res.modified, true);
  assert.equal(res.clip.duration, 4);
  assert.equal(res.diagnostics[0].code, 'SOURCE_BOUNDS_EXCEEDED');

  const image: ValidatableClip = {
    id: 'img1',
    trackIndex: 3,
    startTime: 0,
    duration: 30,
    sourceIn: 0,
    sourceDuration: 5,
    speed: 1,
    mediaKind: 'image',
  };
  assert.equal(getMaxSourceBoundDuration(image), Infinity);
  const imgRes = sanitizeClipBounds(image);
  assert.equal(imgRes.modified, false);
  assert.equal(imgRes.clip.duration, 30);
});

test('detectTrack0OverlapsAndGaps & repairTrack0Sequence detect and repair overlaps and gaps', () => {
  const clips: ValidatableClip[] = [
    { id: 'v1', trackIndex: 0, startTime: 1.0, duration: 4.0 },
    { id: 'v2', trackIndex: 0, startTime: 3.5, duration: 3.0 },
    { id: 'v3', trackIndex: 0, startTime: 9.0, duration: 2.0 },
    { id: 't1', trackIndex: 2, startTime: 0.5, duration: 5.0 },
  ];

  const analysis = detectTrack0OverlapsAndGaps(clips);
  assert.equal(analysis.overlaps.length, 1);
  assert.equal(analysis.overlaps[0].previousClipId, 'v1');
  assert.equal(analysis.overlaps[0].nextClipId, 'v2');
  assert.equal(analysis.overlaps[0].overlapDurationSec, 1.5);
  assert.equal(analysis.gaps.length, 2); // leading 1.0s gap + 2.5s gap between v2 end (6.5) and v3 (9.0)

  const rippleRes = repairTrack0Sequence(clips, {
    repairTrack0Overlaps: 'ripple',
    closeTrack0Gaps: true,
  });
  assert.equal(rippleRes.modified, true);
  const byId = Object.fromEntries(rippleRes.clips.map((c) => [c.id, c]));
  assert.equal(byId.v1.startTime, 0);
  assert.equal(byId.v2.startTime, 4);
  assert.equal(byId.v3.startTime, 7);
  // Non-Track-0 clips are preserved untouched
  assert.equal(byId.t1.startTime, 0.5);

  const trimRes = repairTrack0Sequence(clips, {
    repairTrack0Overlaps: 'trim',
    closeTrack0Gaps: false,
  });
  const trimById = Object.fromEntries(trimRes.clips.map((c) => [c.id, c]));
  assert.equal(trimById.v1.duration, 2.5);
  assert.equal(trimById.v2.startTime, 3.5);
});

test('validateLinkedClipPairs detects drift, missing links, and optionally repairs audio timing', () => {
  const clips: ValidatableClip[] = [
    {
      id: 'v1',
      trackIndex: 0,
      startTime: 2.0,
      duration: 5.0,
      speed: 1.5,
      mediaKind: 'video',
      linkedClipId: 'a1',
    },
    {
      id: 'a1',
      trackIndex: 1,
      startTime: 2.25,
      duration: 4.5,
      speed: 1.0,
      mediaKind: 'audio',
    },
    {
      id: 'v_broken',
      trackIndex: 0,
      startTime: 10.0,
      duration: 3.0,
      mediaKind: 'video',
      linkedClipId: 'missing_audio',
    },
  ];

  const check = validateLinkedClipPairs(clips, { repairLinkedPairs: false });
  assert.equal(check.pairs.length, 1);
  assert.equal(check.pairs[0].startDeltaSec, 0.25);
  assert.equal(check.pairs[0].durationDeltaSec, -0.5);
  assert.equal(check.pairs[0].speedDelta, -0.5);
  assert.ok(check.diagnostics.some((d) => d.code === 'LINKED_PAIR_MISSING'));
  assert.ok(check.diagnostics.some((d) => d.code === 'LINKED_PAIR_START_MISMATCH'));
  assert.ok(check.diagnostics.some((d) => d.code === 'LINKED_PAIR_DURATION_MISMATCH'));
  assert.ok(check.diagnostics.some((d) => d.code === 'LINKED_PAIR_SPEED_MISMATCH'));

  const repaired = validateLinkedClipPairs(clips.slice(0, 2), { repairLinkedPairs: true });
  assert.equal(repaired.modified, true);
  assert.equal(repaired.clips[1].startTime, 2.0);
  assert.equal(repaired.clips[1].duration, 5.0);
  assert.equal(repaired.clips[1].speed, 1.5);
});

test('validateAndSanitizeTimeline runs end-to-end diagnostics and duplicate ID detection', () => {
  const clips: ValidatableClip[] = [
    {
      id: 'c1',
      trackIndex: 0,
      startTime: 0,
      duration: -1,
      sourceIn: 0,
      sourceDuration: 6,
      speed: 1,
      groupId: 'grp-1',
    },
    {
      id: 'c1',
      trackIndex: 1,
      startTime: 0.5,
      duration: 3,
      mediaKind: 'audio',
      groupId: 'grp-1',
    },
  ];

  const report = validateAndSanitizeTimeline(clips, { repairLinkedPairs: true });
  assert.equal(report.valid, false); // DUPLICATE_CLIP_ID is an error
  assert.ok(report.errorCount >= 1);
  assert.ok(report.diagnostics.some((d) => d.code === 'DUPLICATE_CLIP_ID'));
  assert.ok(report.diagnostics.some((d) => d.code === 'NEGATIVE_OR_ZERO_DURATION'));
});
