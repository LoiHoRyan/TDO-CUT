import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copySelectedClipsToClipboard,
  cutSelectedClips,
  findEarliestFreeSlotOnTrack,
  hasTrackOverlap,
  pasteClipsAtPlayhead,
  type ClipboardClipLike,
} from './clipboardClips.ts';

function makeClip(
  id: string,
  trackIndex: number,
  startTime: number,
  duration: number,
  extra: Partial<ClipboardClipLike> = {}
): ClipboardClipLike {
  return {
    id,
    name: `Clip ${id}`,
    trackIndex,
    startTime,
    duration,
    sourceIn: 0,
    speed: 1,
    ...extra,
  };
}

let seq = 0;
const deterministicId = (src: ClipboardClipLike, idx: number, suffix = 'p') =>
  `${src.id}_${suffix}_${idx}_${++seq}`;

test('copySelectedClipsToClipboard preserves relative offsets, track parity, and deep-clones metadata', () => {
  const clips: ClipboardClipLike[] = [
    makeClip('v1', 0, 5, 4, { keyframes: [{ time: 1, scale: 120 }] }),
    makeClip('a1', 1, 6.5, 3, { mediaKind: 'audio' }),
    makeClip('t1', 2, 7, 2, { subtitleText: 'Hello' }),
    makeClip('unselected', 0, 0, 5),
  ];

  const cb = copySelectedClipsToClipboard(clips, ['v1', 'a1', 't1'], { copiedAtMs: 1234 });
  assert.equal(cb.anchorStartTime, 5);
  assert.equal(cb.totalSpanDuration, 4.5); // 6.5 + 3 - 5 = 4.5
  assert.deepEqual(cb.trackIndices, [0, 1, 2]);
  assert.equal(cb.entries.length, 3);
  assert.deepEqual(
    cb.entries.map((e) => [e.originalId, e.originalTrackIndex, e.relativeStart]),
    [
      ['v1', 0, 0],
      ['a1', 1, 1.5],
      ['t1', 2, 2],
    ]
  );

  // Mutating original does not mutate clipboard
  (clips[0].keyframes as Array<{ time: number; scale: number }>)[0].scale = 999;
  assert.equal(
    (cb.entries[0].clip.keyframes as Array<{ time: number; scale: number }>)[0].scale,
    120
  );
});

test('pasteClipsAtPlayhead in insert mode splits & ripples Track 0 without overlapping main Track 0', () => {
  seq = 0;
  const timeline: ClipboardClipLike[] = [
    makeClip('main1', 0, 0, 10, { sourceIn: 2 }),
    makeClip('main2', 0, 10, 5),
    makeClip('sub1', 2, 1, 3),
  ];

  // Copy a 2s main clip and a 1.5s audio clip starting 0.5s after it
  const clipboard = copySelectedClipsToClipboard([
    makeClip('srcV', 0, 20, 2),
    makeClip('srcA', 1, 20.5, 1.5, { mediaKind: 'audio' }),
  ], ['srcV', 'srcA']);

  // Paste at playhead 4s (right inside main1 [0..10])
  const res = pasteClipsAtPlayhead(timeline, clipboard, 4, {
    mode: 'insert',
    track0CollisionPolicy: 'ripple_shift',
    generateClipId: deterministicId,
  });

  // Track 0 must have ZERO overlaps!
  assert.equal(hasTrackOverlap(res.clips, 0), false);
  assert.equal(res.appliedTimeShiftOnTrack0, 2);
  assert.deepEqual(res.splitClipIds, ['main1']);

  const track0 = res.clips
    .filter((c) => c.trackIndex === 0)
    .sort((a, b) => a.startTime - b.startTime);

  assert.equal(track0.length, 4);
  // [0..4] left half of main1, [4..6] pasted srcV, [6..12] right tail of main1, [12..17] main2
  assert.deepEqual(
    track0.map((c) => [c.startTime, c.duration]),
    [
      [0, 4],
      [4, 2],
      [6, 6],
      [12, 5],
    ]
  );
  // Right tail of main1 advanced its sourceIn by 4s (from 2 to 6)
  assert.equal(track0[2].sourceIn, 6);

  // Audio clip preserved relative offset (+0.5s => 4.5s) and track parity (track 1)
  const pastedAudio = res.pastedClips.find((c) => c.trackIndex === 1)!;
  assert.equal(pastedAudio.startTime, 4.5);
  assert.equal(pastedAudio.mediaKind, 'audio');
});

test('pasteClipsAtPlayhead supports snap_after_overlap on Track 0 while keeping group sync', () => {
  seq = 0;
  const timeline: ClipboardClipLike[] = [
    makeClip('m0', 0, 0, 5),
    makeClip('m1', 0, 5, 4),
  ];

  const cb = copySelectedClipsToClipboard(
    [makeClip('cv', 0, 0, 3), makeClip('ct', 2, 1, 2)],
    ['cv', 'ct']
  );

  const res = pasteClipsAtPlayhead(timeline, cb, 2, {
    mode: 'insert',
    track0CollisionPolicy: 'snap_after_overlap',
    keepGroupSyncOnSnap: true,
    generateClipId: deterministicId,
  });

  assert.equal(hasTrackOverlap(res.clips, 0), false);
  const pastedMain = res.pastedClips.find((c) => c.trackIndex === 0)!;
  const pastedText = res.pastedClips.find((c) => c.trackIndex === 2)!;
  // Earliest free slot on Track 0 is 9s (after m0 + m1); text stays +1s synced at 10s
  assert.equal(pastedMain.startTime, 9);
  assert.equal(pastedText.startTime, 10);
});

test('pasteClipsAtPlayhead in ripple mode shifts all tracks globally without breaking sync or Track 0', () => {
  seq = 0;
  const timeline: ClipboardClipLike[] = [
    makeClip('v0', 0, 0, 4),
    makeClip('v1', 0, 4, 6),
    makeClip('a1', 1, 4, 6),
    makeClip('t1', 2, 5, 2),
  ];

  const cb = copySelectedClipsToClipboard(
    [makeClip('cv', 0, 0, 3), makeClip('ca', 1, 0, 3)],
    ['cv', 'ca']
  );

  const res = pasteClipsAtPlayhead(timeline, cb, 4, {
    mode: 'ripple',
    rippleScope: 'global',
    generateClipId: deterministicId,
  });

  assert.equal(hasTrackOverlap(res.clips, 0), false);
  assert.equal(hasTrackOverlap(res.clips, 1), false);
  // Existing v1, a1 moved 4->7; t1 moved 5->8
  const v1 = res.clips.find((c) => c.id === 'v1')!;
  const a1 = res.clips.find((c) => c.id === 'a1')!;
  const t1 = res.clips.find((c) => c.id === 't1')!;
  assert.equal(v1.startTime, 7);
  assert.equal(a1.startTime, 7);
  assert.equal(t1.startTime, 8);
});

test('cutSelectedClips respects locked clips and closes Track 0 gap when rippleTrack0=true', () => {
  const timeline: ClipboardClipLike[] = [
    makeClip('v1', 0, 0, 3),
    makeClip('v2', 0, 3, 4),
    makeClip('v3', 0, 7, 5),
    makeClip('lockedT', 2, 2, 3, { locked: true }),
  ];

  const cut = cutSelectedClips(timeline, ['v2', 'lockedT'], { rippleTrack0: true });
  assert.deepEqual(cut.removedIds, ['v2']);
  assert.deepEqual(cut.skippedLockedIds, ['lockedT']);
  assert.equal(cut.clipboard.entries.length, 1);
  assert.equal(hasTrackOverlap(cut.clips, 0), false);

  const v3 = cut.clips.find((c) => c.id === 'v3')!;
  assert.equal(v3.startTime, 3); // gap closed from 7 -> 3
  assert.ok(cut.clips.some((c) => c.id === 'lockedT'));
  assert.equal(findEarliestFreeSlotOnTrack(cut.clips, 0, 0, 2), 8);
});
