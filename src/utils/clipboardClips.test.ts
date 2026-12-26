import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copySelectedClipsToClipboard,
  cutSelectedClips,
  findEarliestFreeSlotOnTrack,
  hasTrackOverlap,
  pasteClipsAtPlayhead,
  duplicateClipsWithoutOverlap,
  remapSingleTrackClipboard,
  formatCopiedClipName,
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

test('repeated Ctrl+V pastes with preventAllTrackOverlaps never overlap on Track 0 or secondary tracks', () => {
  seq = 0;
  let timeline: ClipboardClipLike[] = [
    makeClip('v0', 0, 0, 4),
    makeClip('a0', 1, 0, 4, { mediaKind: 'audio' }),
    makeClip('t0', 2, 0, 4, { subtitleText: 'Hello' }),
  ];

  const mainCb = copySelectedClipsToClipboard(timeline, ['v0']);
  // First paste at playhead 0 -> splits/ripples Track 0 so paste lands [0..4] and original v0 shifts [4..8]
  const paste1 = pasteClipsAtPlayhead(timeline, mainCb, 0, {
    mode: 'insert',
    track0CollisionPolicy: 'ripple_shift',
    preventAllTrackOverlaps: true,
    generateClipId: deterministicId,
  });
  timeline = paste1.clips;
  assert.equal(hasTrackOverlap(timeline, 0), false);

  // Second consecutive paste at same timestamp 0 -> still zero overlap on Track 0
  const paste2 = pasteClipsAtPlayhead(timeline, mainCb, 0, {
    mode: 'insert',
    track0CollisionPolicy: 'ripple_shift',
    preventAllTrackOverlaps: true,
    generateClipId: deterministicId,
  });
  timeline = paste2.clips;
  assert.equal(hasTrackOverlap(timeline, 0), false);
  assert.equal(timeline.filter((c) => c.trackIndex === 0).length, 3);

  // Now repeatedly paste a Track 2 text clip twice at timestamp 0 with preventAllTrackOverlaps=true
  const textCb = copySelectedClipsToClipboard(timeline, ['t0']);
  const textPaste1 = pasteClipsAtPlayhead(timeline, textCb, 0, {
    mode: 'insert',
    preventAllTrackOverlaps: true,
    generateClipId: deterministicId,
  });
  timeline = textPaste1.clips;
  assert.equal(hasTrackOverlap(timeline, 2), false);

  const textPaste2 = pasteClipsAtPlayhead(timeline, textCb, 0, {
    mode: 'insert',
    preventAllTrackOverlaps: true,
    generateClipId: deterministicId,
  });
  timeline = textPaste2.clips;
  assert.equal(hasTrackOverlap(timeline, 2), false);
  const track2Sorted = timeline
    .filter((c) => c.trackIndex === 2)
    .sort((a, b) => a.startTime - b.startTime);
  assert.deepEqual(
    track2Sorted.map((c) => [c.startTime, c.duration]),
    [
      [0, 4],
      [4, 4],
      [8, 4],
    ]
  );
});

test('duplicateClipsWithoutOverlap duplicates middle Track 0 and non-main clips cleanly without overlaps', () => {
  seq = 0;
  const timeline: ClipboardClipLike[] = [
    makeClip('v1', 0, 0, 5),
    makeClip('v2', 0, 5, 4),
    makeClip('s1', 2, 1, 3, { subtitleText: 'Title' }),
    makeClip('s2', 2, 4, 2, { subtitleText: 'Next' }),
  ];

  // Duplicating v1 [0..5] places copy at [5..10] and shifts v2 -> [10..14] cleanly
  const dupMain = duplicateClipsWithoutOverlap(timeline, ['v1'], {
    generateClipId: deterministicId,
  });
  assert.equal(hasTrackOverlap(dupMain.clips, 0), false);
  assert.equal(dupMain.pastedClips[0].name, 'Clip v1 (Copy)');
  assert.equal(formatCopiedClipName('Clip v1 (Copy)'), 'Clip v1 (Copy)');
  const track0Ranges = dupMain.clips
    .filter((c) => c.trackIndex === 0)
    .sort((a, b) => a.startTime - b.startTime)
    .map((c) => [c.startTime, c.duration]);
  assert.deepEqual(track0Ranges, [
    [0, 5],
    [5, 5],
    [10, 4],
  ]);

  // Duplicating s1 [1..4] on Track 2 avoids colliding with s2 [4..6] by snapping to [6..9]
  const dupText = duplicateClipsWithoutOverlap(timeline, ['s1'], {
    generateClipId: deterministicId,
  });
  assert.equal(hasTrackOverlap(dupText.clips, 2), false);
  assert.equal(dupText.pastedClips[0].startTime, 6);

  // Remapping single-track clipboard updates target track safely while ignoring multi-track selections
  const remapped = remapSingleTrackClipboard(copySelectedClipsToClipboard(timeline, ['s1']), 6);
  assert.deepEqual(remapped.trackIndices, [6]);
  assert.equal(remapped.entries[0].clip.trackIndex, 6);
  const multi = copySelectedClipsToClipboard(timeline, ['v1', 's1']);
  assert.deepEqual(remapSingleTrackClipboard(multi, 6).trackIndices, [0, 2]);
});
