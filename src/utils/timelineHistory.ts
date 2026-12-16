/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface HistoryEntry<T> {
  id: string;
  state: T;
  label: string;
  timestampMs: number;
  transactionKey?: string;
  revision: number;
}

export interface HistoryStack<T> {
  entries: readonly HistoryEntry<T>[];
  cursor: number;
  capacity: number;
  coalesceWindowMs: number;
  nextRevision: number;
}

export interface CreateHistoryStackOptions {
  capacity?: number;
  coalesceWindowMs?: number;
  initialLabel?: string;
  timestampMs?: number;
}

export interface PushHistoryOptions<T> {
  label?: string;
  timestampMs?: number;
  transactionKey?: string;
  coalesceWindowMs?: number;
  isEqual?: (prevState: T, nextState: T) => boolean;
  skipIfEqual?: boolean;
}

export interface HistoryTransitionResult<T> {
  stack: HistoryStack<T>;
  state: T;
  changed: boolean;
  entry: HistoryEntry<T>;
}

export interface HistoryStatus {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  size: number;
  capacity: number;
  currentLabel: string;
  undoLabel: string | null;
  redoLabel: string | null;
}

function sanitizePositiveInt(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return fallback;
  }
  return Math.floor(value);
}

function sanitizeNonNegativeMs(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return value;
}

/**
 * Creates a bounded immutable Undo/Redo ring stack anchored at the provided initial state.
 */
export function createHistoryStack<T>(
  initialState: T,
  options: CreateHistoryStackOptions = {}
): HistoryStack<T> {
  const capacity = sanitizePositiveInt(options.capacity, 50);
  const coalesceWindowMs = sanitizeNonNegativeMs(options.coalesceWindowMs, 350);
  const timestampMs = sanitizeNonNegativeMs(options.timestampMs, Date.now());
  const initialEntry: HistoryEntry<T> = {
    id: 'rev-1',
    state: initialState,
    label: options.initialLabel?.trim() || 'Initial State',
    timestampMs,
    revision: 1,
  };

  return {
    entries: [initialEntry],
    cursor: 0,
    capacity,
    coalesceWindowMs,
    nextRevision: 2,
  };
}

export function canUndo<T>(stack: HistoryStack<T>): boolean {
  return stack.cursor > 0 && stack.entries.length > 1;
}

export function canRedo<T>(stack: HistoryStack<T>): boolean {
  return stack.cursor >= 0 && stack.cursor < stack.entries.length - 1;
}

export function getCurrentHistoryEntry<T>(stack: HistoryStack<T>): HistoryEntry<T> {
  const safeIndex = Math.max(0, Math.min(stack.entries.length - 1, stack.cursor));
  return stack.entries[safeIndex];
}

export function getCurrentHistoryState<T>(stack: HistoryStack<T>): T {
  return getCurrentHistoryEntry(stack).state;
}

export function getHistoryStatus<T>(stack: HistoryStack<T>): HistoryStatus {
  const undoable = canUndo(stack);
  const redoable = canRedo(stack);
  const current = getCurrentHistoryEntry(stack);
  return {
    canUndo: undoable,
    canRedo: redoable,
    undoCount: Math.max(0, stack.cursor),
    redoCount: Math.max(0, stack.entries.length - 1 - stack.cursor),
    size: stack.entries.length,
    capacity: stack.capacity,
    currentLabel: current.label,
    undoLabel: undoable ? stack.entries[stack.cursor - 1].label : null,
    redoLabel: redoable ? stack.entries[stack.cursor + 1].label : null,
  };
}

/**
 * Pushes a new immutable snapshot onto the history stack, discarding any redo branch,
 * enforcing the bounded ring capacity, and coalescing continuous edits that share a
 * `transactionKey` within the coalescing window.
 */
export function pushHistorySnapshot<T>(
  stack: HistoryStack<T>,
  nextState: T,
  options: PushHistoryOptions<T> = {}
): HistoryStack<T> {
  const current = getCurrentHistoryEntry(stack);
  const skipIfEqual = options.skipIfEqual ?? true;
  const equalityCheck = options.isEqual ?? Object.is;
  if (skipIfEqual && equalityCheck(current.state, nextState)) {
    return stack;
  }

  const timestampMs = sanitizeNonNegativeMs(options.timestampMs, Date.now());
  const windowMs = sanitizeNonNegativeMs(options.coalesceWindowMs, stack.coalesceWindowMs);
  const transactionKey =
    typeof options.transactionKey === 'string' && options.transactionKey.length > 0
      ? options.transactionKey
      : undefined;

  // Truncate any redo tail beyond the current cursor
  const activeBranch = stack.entries.slice(0, stack.cursor + 1);
  const activeTop = activeBranch[activeBranch.length - 1];

  // Never coalesce over index 0 so the pre-transaction baseline always remains undoable
  const canCoalesce =
    transactionKey !== undefined &&
    activeBranch.length > 1 &&
    activeTop.transactionKey === transactionKey &&
    timestampMs - activeTop.timestampMs >= 0 &&
    timestampMs - activeTop.timestampMs <= windowMs;

  if (canCoalesce) {
    const coalescedEntry: HistoryEntry<T> = {
      ...activeTop,
      state: nextState,
      label: options.label?.trim() || activeTop.label,
      timestampMs,
      revision: stack.nextRevision,
    };
    const nextEntries = [...activeBranch.slice(0, -1), coalescedEntry];
    return {
      ...stack,
      entries: nextEntries,
      cursor: nextEntries.length - 1,
      nextRevision: stack.nextRevision + 1,
    };
  }

  const revision = stack.nextRevision;
  const newEntry: HistoryEntry<T> = {
    id: `rev-${revision}`,
    state: nextState,
    label: options.label?.trim() || `Edit #${revision}`,
    timestampMs,
    ...(transactionKey !== undefined ? { transactionKey } : {}),
    revision,
  };

  const combined = [...activeBranch, newEntry];
  const overflow = Math.max(0, combined.length - stack.capacity);
  const boundedEntries = overflow > 0 ? combined.slice(overflow) : combined;

  return {
    ...stack,
    entries: boundedEntries,
    cursor: boundedEntries.length - 1,
    nextRevision: revision + 1,
  };
}

/**
 * Steps backward one entry in the immutable history stack if possible.
 */
export function undoHistory<T>(stack: HistoryStack<T>): HistoryTransitionResult<T> {
  if (!canUndo(stack)) {
    const current = getCurrentHistoryEntry(stack);
    return {
      stack,
      state: current.state,
      changed: false,
      entry: current,
    };
  }

  const nextCursor = stack.cursor - 1;
  const nextEntry = stack.entries[nextCursor];
  const nextStack: HistoryStack<T> = {
    ...stack,
    cursor: nextCursor,
  };

  return {
    stack: nextStack,
    state: nextEntry.state,
    changed: true,
    entry: nextEntry,
  };
}

/**
 * Steps forward one entry in the immutable history stack if possible.
 */
export function redoHistory<T>(stack: HistoryStack<T>): HistoryTransitionResult<T> {
  if (!canRedo(stack)) {
    const current = getCurrentHistoryEntry(stack);
    return {
      stack,
      state: current.state,
      changed: false,
      entry: current,
    };
  }

  const nextCursor = stack.cursor + 1;
  const nextEntry = stack.entries[nextCursor];
  const nextStack: HistoryStack<T> = {
    ...stack,
    cursor: nextCursor,
  };

  return {
    stack: nextStack,
    state: nextEntry.state,
    changed: true,
    entry: nextEntry,
  };
}

/**
 * Drops any forward redo entries while keeping the current state as the stack head.
 */
export function clearHistoryRedo<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (!canRedo(stack)) return stack;
  return {
    ...stack,
    entries: stack.entries.slice(0, stack.cursor + 1),
  };
}
