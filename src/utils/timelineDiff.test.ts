import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import { computeTimelineDiff, revertSingleDiffEntry } from './timelineDiff.ts';

test('computeTimelineDiff detects added, modified, and removed clips accurately', () => {
  const before = [
    createDefaultClip({ id: 'c1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 5 }),
    createDefaultClip({ id: 'c2', name: 'Filler Pause', trackIndex: 0, startTime: 5, duration: 2 }),
  ];
  const after = [
    createDefaultClip({ id: 'c1', name: 'Intro', trackIndex: 0, startTime: 0, duration: 3.5, filterPreset: 'vivid' }),
    createDefaultClip({ id: 'c3', name: 'Hook Text', trackIndex: 2, startTime: 0.2, duration: 3, subtitleText: 'WATCH!' }),
  ];

  const diff = computeTimelineDiff(before, after);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.addedCount, 1);
  assert.equal(diff.removedCount, 1);
  assert.equal(diff.modifiedCount, 1);
  assert.equal(diff.totalDurationBefore, 7);
  assert.equal(diff.totalDurationAfter, 3.5);

  const mod = diff.entries.find((e) => e.kind === 'modified');
  assert.ok(mod);
  assert.ok(mod.changedFields.some((f) => f.field === 'duration'));
  assert.ok(mod.changedFields.some((f) => f.field === 'filterPreset'));
});

test('revertSingleDiffEntry rolls back added, removed, or modified clips individually', () => {
  const before = [
    createDefaultClip({ id: 'c1', name: 'A', trackIndex: 0, startTime: 0, duration: 5 }),
    createDefaultClip({ id: 'c2', name: 'B', trackIndex: 0, startTime: 5, duration: 4 }),
  ];
  const after = [
    createDefaultClip({ id: 'c1', name: 'A', trackIndex: 0, startTime: 0, duration: 2.5 }),
    createDefaultClip({ id: 'c3', name: 'Title', trackIndex: 2, startTime: 0, duration: 2 }),
  ];

  const afterRemoveAdded = revertSingleDiffEntry(before, after, 'c3');
  assert.equal(afterRemoveAdded.some((c) => c.id === 'c3'), false);

  const afterRestoreDeleted = revertSingleDiffEntry(before, afterRemoveAdded, 'c2');
  assert.equal(afterRestoreDeleted.some((c) => c.id === 'c2'), true);

  const afterRevertModified = revertSingleDiffEntry(before, afterRestoreDeleted, 'c1');
  const c1 = afterRevertModified.find((c) => c.id === 'c1');
  assert.equal(c1?.duration, 5);
});

test('computeTimelineDiff captures multi-track move, trim, and split diffs in deterministic order', () => {
  const before = [
    createDefaultClip({ id: 'v1', name: 'MainShot.mp4', trackIndex: 0, startTime: 0, duration: 10, sourceIn: 0 }),
    createDefaultClip({ id: 'a1', name: 'BGM.mp3', trackIndex: 1, startTime: 0, duration: 8, sourceIn: 0 }),
    createDefaultClip({ id: 't1', name: 'Caption', trackIndex: 2, startTime: 1, duration: 3, subtitleText: 'Hello' }),
  ];

  const after = [
    // Split v1 into v1 (0..4) + v1_split (4..10)
    createDefaultClip({ id: 'v1', name: 'MainShot.mp4', trackIndex: 0, startTime: 0, duration: 4, sourceIn: 0 }),
    createDefaultClip({ id: 'v1_split', name: 'MainShot.mp4 (Part 2)', trackIndex: 0, startTime: 4, duration: 6, sourceIn: 4 }),
    // Trim a1 start + sourceIn + duration
    createDefaultClip({ id: 'a1', name: 'BGM.mp3', trackIndex: 1, startTime: 1, duration: 5.5, sourceIn: 1 }),
    // Move t1 across track 2 -> track 3 and shift startTime 1 -> 2.5
    createDefaultClip({ id: 't1', name: 'Caption', trackIndex: 3, startTime: 2.5, duration: 3, subtitleText: 'Hello' }),
  ];

  const diff = computeTimelineDiff(before, after);
  assert.equal(diff.hasChanges, true);
  assert.equal(diff.addedCount, 1);
  assert.equal(diff.removedCount, 0);
  assert.equal(diff.modifiedCount, 3);
  assert.equal(diff.totalDurationBefore, 10);
  assert.equal(diff.totalDurationAfter, 10);

  // Sorted by startTime asc, then trackIndex asc
  assert.deepEqual(
    diff.entries.map((e) => e.clipId),
    ['v1', 'a1', 't1', 'v1_split']
  );

  const v1Mod = diff.entries.find((e) => e.clipId === 'v1');
  assert.equal(v1Mod?.kind, 'modified');
  assert.deepEqual(
    v1Mod?.changedFields.map((f) => f.field),
    ['duration']
  );

  const a1Trim = diff.entries.find((e) => e.clipId === 'a1');
  assert.deepEqual(
    a1Trim?.changedFields.map((f) => f.field),
    ['startTime', 'duration', 'sourceIn']
  );

  const t1Move = diff.entries.find((e) => e.clipId === 't1');
  assert.deepEqual(
    t1Move?.changedFields.map((f) => f.field),
    ['trackIndex', 'startTime']
  );

  const splitAdded = diff.entries.find((e) => e.clipId === 'v1_split');
  assert.equal(splitAdded?.kind, 'added');
  assert.equal(splitAdded?.trackIndex, 0);
  assert.equal(splitAdded?.startTime, 4);
  assert.equal(splitAdded?.duration, 6);
});

test('revertSingleDiffEntry invariance: full entry rollback restores baseline without mutating inputs', () => {
  const baseline = [
    createDefaultClip({ id: 'v1', name: 'A', trackIndex: 0, startTime: 0, duration: 6, filterPreset: 'none' }),
    createDefaultClip({ id: 'a1', name: 'Audio', trackIndex: 1, startTime: 0, duration: 6, volume: 100 }),
    createDefaultClip({ id: 't1', name: 'OldTitle', trackIndex: 2, startTime: 1, duration: 2, subtitleText: 'Old' }),
  ];
  const proposed = [
    createDefaultClip({ id: 'v1', name: 'A', trackIndex: 0, startTime: 0, duration: 3, filterPreset: 'kodak_2383' }),
    createDefaultClip({ id: 'v2', name: 'A_split', trackIndex: 0, startTime: 3, duration: 3, sourceIn: 3 }),
    createDefaultClip({ id: 't2', name: 'NewOverlay', trackIndex: 3, startTime: 2, duration: 2.5 }),
  ];

  const baselineSnapshot = JSON.stringify(baseline);
  const proposedSnapshot = JSON.stringify(proposed);

  // Reverting an unknown clipId leaves proposed untouched
  const afterUnknown = revertSingleDiffEntry(baseline, proposed, 'non_existent_clip');
  assert.equal(JSON.stringify(afterUnknown), proposedSnapshot);

  // Reverting every entry sequentially must converge back to zero diff
  const diff = computeTimelineDiff(baseline, proposed);
  let rolling = proposed;
  for (const entry of diff.entries) {
    rolling = revertSingleDiffEntry(baseline, rolling, entry.clipId);
  }

  const finalDiff = computeTimelineDiff(baseline, rolling);
  assert.equal(finalDiff.hasChanges, false);
  assert.equal(finalDiff.entries.length, 0);
  assert.equal(rolling.length, baseline.length);

  // Idempotency: reverting an already-reverted clip produces identical state
  const afterRepeat = revertSingleDiffEntry(baseline, rolling, 'v1');
  assert.deepEqual(afterRepeat, rolling);

  // Inputs were never mutated
  assert.equal(JSON.stringify(baseline), baselineSnapshot);
  assert.equal(JSON.stringify(proposed), proposedSnapshot);
});

test('computeTimelineDiff handles empty timelines, reordered identical clips, and sub-epsilon float jitter', () => {
  const emptyDiff = computeTimelineDiff([], []);
  assert.equal(emptyDiff.hasChanges, false);
  assert.equal(emptyDiff.addedCount, 0);
  assert.equal(emptyDiff.removedCount, 0);
  assert.equal(emptyDiff.modifiedCount, 0);
  assert.equal(emptyDiff.totalDurationBefore, 0);
  assert.equal(emptyDiff.totalDurationAfter, 0);
  assert.deepEqual(emptyDiff.entries, []);

  const clipA = createDefaultClip({
    id: 'a',
    name: 'Clip A',
    trackIndex: 0,
    startTime: 2.0,
    duration: 4.5,
    motifConfig: { presetId: 'kpi_card', title: 'KPI', accentColor: '#00CAE0' },
  });
  const clipB = createDefaultClip({
    id: 'b',
    name: 'Clip B',
    trackIndex: 2,
    startTime: 0.5,
    duration: 1.5,
    subtitleText: 'Sub',
  });

  // Same clips in different order + sub-epsilon (< 1e-4) float difference -> no diff
  const clipAJitter = {
    ...clipA,
    startTime: 2.00004,
    duration: 4.50003,
    motifConfig: { presetId: 'kpi_card' as const, title: 'KPI', accentColor: '#00CAE0' },
  };
  const sameDiff = computeTimelineDiff([clipA, clipB], [clipB, clipAJitter]);
  assert.equal(sameDiff.hasChanges, false);
  assert.equal(sameDiff.entries.length, 0);

  // Above-epsilon (> 1e-4) change is detected
  const clipAMoved = { ...clipA, startTime: 2.002 };
  const movedDiff = computeTimelineDiff([clipA, clipB], [clipB, clipAMoved]);
  assert.equal(movedDiff.hasChanges, true);
  assert.equal(movedDiff.modifiedCount, 1);
  assert.deepEqual(movedDiff.entries[0].changedFields.map((f) => f.field), ['startTime']);
});
