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
