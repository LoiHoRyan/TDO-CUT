import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRedo,
  canUndo,
  clearHistoryRedo,
  createHistoryStack,
  getCurrentHistoryState,
  getHistoryStatus,
  pushHistorySnapshot,
  redoHistory,
  undoHistory,
} from './timelineHistory.ts';

test('createHistoryStack, undoHistory, and redoHistory remain strictly immutable', () => {
  const s0 = createHistoryStack({ clips: ['intro'] }, { capacity: 10, initialLabel: 'Open', timestampMs: 100 });
  assert.equal(canUndo(s0), false);
  assert.equal(canRedo(s0), false);

  const s1 = pushHistorySnapshot(s0, { clips: ['intro', 'body'] }, { label: 'Add Body', timestampMs: 200 });
  const s2 = pushHistorySnapshot(s1, { clips: ['intro', 'body', 'outro'] }, { label: 'Add Outro', timestampMs: 300 });

  // Original stack s0 must be untouched
  assert.equal(s0.entries.length, 1);
  assert.deepEqual(getCurrentHistoryState(s0), { clips: ['intro'] });
  assert.equal(s2.entries.length, 3);
  assert.equal(canUndo(s2), true);
  assert.equal(canRedo(s2), false);

  const u1 = undoHistory(s2);
  assert.equal(u1.changed, true);
  assert.deepEqual(u1.state, { clips: ['intro', 'body'] });
  assert.equal(canRedo(u1.stack), true);

  const u2 = undoHistory(u1.stack);
  assert.equal(u2.changed, true);
  assert.deepEqual(u2.state, { clips: ['intro'] });
  assert.equal(canUndo(u2.stack), false);

  const u3 = undoHistory(u2.stack);
  assert.equal(u3.changed, false);
  assert.deepEqual(u3.state, { clips: ['intro'] });

  const r1 = redoHistory(u2.stack);
  assert.equal(r1.changed, true);
  assert.deepEqual(r1.state, { clips: ['intro', 'body'] });

  // Pushing a new edit after undo discards the redo tail
  const branched = pushHistorySnapshot(r1.stack, { clips: ['intro', 'body', 'alt'] }, { label: 'Alt', timestampMs: 400 });
  assert.equal(canRedo(branched), false);
  assert.equal(branched.entries.length, 3);
  assert.deepEqual(getCurrentHistoryState(branched), { clips: ['intro', 'body', 'alt'] });
});

test('pushHistorySnapshot enforces bounded ring capacity by evicting oldest snapshots', () => {
  let stack = createHistoryStack(0, { capacity: 3, timestampMs: 10 });
  stack = pushHistorySnapshot(stack, 1, { timestampMs: 20 });
  stack = pushHistorySnapshot(stack, 2, { timestampMs: 30 });
  stack = pushHistorySnapshot(stack, 3, { timestampMs: 40 });
  stack = pushHistorySnapshot(stack, 4, { timestampMs: 50 });

  assert.equal(stack.entries.length, 3);
  assert.deepEqual(
    stack.entries.map((e) => e.state),
    [2, 3, 4]
  );
  assert.equal(getCurrentHistoryState(stack), 4);

  const back1 = undoHistory(stack);
  const back2 = undoHistory(back1.stack);
  const back3 = undoHistory(back2.stack);
  assert.equal(back2.state, 2);
  assert.equal(back3.changed, false);
});

test('pushHistorySnapshot coalesces rapid continuous transactions while preserving pre-transaction baseline', () => {
  let stack = createHistoryStack({ x: 0 }, { capacity: 10, coalesceWindowMs: 300, timestampMs: 1000 });

  // First drag move at t=1100: must NOT overwrite baseline index 0
  stack = pushHistorySnapshot(
    stack,
    { x: 10 },
    { label: 'Drag Clip', transactionKey: 'drag:clip-1', timestampMs: 1100 }
  );
  assert.equal(stack.entries.length, 2);

  // Rapid drag updates within 300ms coalesce into entry 1
  stack = pushHistorySnapshot(
    stack,
    { x: 25 },
    { label: 'Drag Clip', transactionKey: 'drag:clip-1', timestampMs: 1200 }
  );
  stack = pushHistorySnapshot(
    stack,
    { x: 42 },
    { label: 'Drag Clip', transactionKey: 'drag:clip-1', timestampMs: 1350 }
  );
  assert.equal(stack.entries.length, 2);
  assert.deepEqual(getCurrentHistoryState(stack), { x: 42 });

  // Outside window (1350 -> 1800 = 450ms > 300ms) starts a new snapshot
  stack = pushHistorySnapshot(
    stack,
    { x: 60 },
    { label: 'Drag Clip', transactionKey: 'drag:clip-1', timestampMs: 1800 }
  );
  assert.equal(stack.entries.length, 3);

  const undone = undoHistory(stack);
  assert.deepEqual(undone.state, { x: 42 });
  const undoneBaseline = undoHistory(undone.stack);
  assert.deepEqual(undoneBaseline.state, { x: 0 });
});

test('pushHistorySnapshot skips no-op equal states and clearHistoryRedo prunes forward tail', () => {
  let stack = createHistoryStack({ v: 1 }, { capacity: 5, timestampMs: 100 });
  const same = pushHistorySnapshot(
    stack,
    { v: 1 },
    { isEqual: (a, b) => a.v === b.v, timestampMs: 200 }
  );
  assert.equal(same, stack);

  stack = pushHistorySnapshot(stack, { v: 2 }, { label: 'Step 2', timestampMs: 200 });
  stack = pushHistorySnapshot(stack, { v: 3 }, { label: 'Step 3', timestampMs: 300 });
  const undone = undoHistory(stack);

  const statusBefore = getHistoryStatus(undone.stack);
  assert.equal(statusBefore.canUndo, true);
  assert.equal(statusBefore.canRedo, true);
  assert.equal(statusBefore.redoLabel, 'Step 3');

  const cleared = clearHistoryRedo(undone.stack);
  assert.equal(canRedo(cleared), false);
  assert.equal(cleared.entries.length, 2);
});
