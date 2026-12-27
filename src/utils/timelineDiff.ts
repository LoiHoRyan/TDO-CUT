/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TimelineClip } from './timelineEngine';

export interface DiffFieldDelta {
  field: string;
  before: unknown;
  after: unknown;
}

export type TimelineDiffKind = 'added' | 'removed' | 'modified';

export interface TimelineDiffEntry {
  kind: TimelineDiffKind;
  clipId: string;
  clipName: string;
  trackIndex: number;
  startTime: number;
  duration: number;
  beforeClip?: TimelineClip;
  afterClip?: TimelineClip;
  changedFields: DiffFieldDelta[];
  summary: string;
}

export interface TimelineDiffSummary {
  hasChanges: boolean;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  totalDurationBefore: number;
  totalDurationAfter: number;
  entries: TimelineDiffEntry[];
}

const INSPECTED_DIFF_FIELDS: Array<keyof TimelineClip> = [
  'trackIndex',
  'startTime',
  'duration',
  'sourceIn',
  'speed',
  'volume',
  'muted',
  'scale',
  'posX',
  'posY',
  'rotation',
  'opacity',
  'brightness',
  'contrast',
  'saturation',
  'filterPreset',
  'visualEffect',
  'transitionType',
  'transitionDuration',
  'subtitleText',
  'textColor',
  'textBgColor',
  'fontFamily',
  'fontSize',
  'motifConfig',
  'vfx3dConfig',
  'keyframes',
  'disabled',
];

function stableFieldEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === undefined && b === undefined) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    return Math.abs(a - b) < 1e-4;
  }
  if (typeof a === 'object' || typeof b === 'object') {
    try {
      return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    } catch {
      return false;
    }
  }
  return false;
}

function calcSpan(clips: TimelineClip[]): number {
  return Number(
    clips.reduce((acc, c) => Math.max(acc, (c.startTime || 0) + (c.duration || 0)), 0).toFixed(2)
  );
}

/**
 * Computes structured clip-level timeline diffs (Added / Removed / Modified) for agent proposals.
 */
export function computeTimelineDiff(
  beforeClips: TimelineClip[],
  afterClips: TimelineClip[]
): TimelineDiffSummary {
  const beforeMap = new Map<string, TimelineClip>();
  const afterMap = new Map<string, TimelineClip>();
  for (const c of beforeClips) beforeMap.set(c.id, c);
  for (const c of afterClips) afterMap.set(c.id, c);

  const entries: TimelineDiffEntry[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let modifiedCount = 0;

  for (const afterClip of afterClips) {
    const prevClip = beforeMap.get(afterClip.id);
    if (!prevClip) {
      addedCount++;
      entries.push({
        kind: 'added',
        clipId: afterClip.id,
        clipName: afterClip.name || afterClip.subtitleText || 'New Clip',
        trackIndex: afterClip.trackIndex,
        startTime: afterClip.startTime,
        duration: afterClip.duration,
        afterClip,
        changedFields: [],
        summary: `+ Thêm "${afterClip.name || 'Clip'}" (T${afterClip.trackIndex} @ ${afterClip.startTime.toFixed(2)}s, ${afterClip.duration.toFixed(2)}s)`,
      });
      continue;
    }

    const deltas: DiffFieldDelta[] = [];
    for (const field of INSPECTED_DIFF_FIELDS) {
      if (!stableFieldEqual(prevClip[field], afterClip[field])) {
        deltas.push({
          field: String(field),
          before: prevClip[field],
          after: afterClip[field],
        });
      }
    }

    if (deltas.length > 0) {
      modifiedCount++;
      const fieldPreview = deltas.slice(0, 3).map((d) => d.field).join(', ');
      entries.push({
        kind: 'modified',
        clipId: afterClip.id,
        clipName: afterClip.name || afterClip.subtitleText || 'Clip',
        trackIndex: afterClip.trackIndex,
        startTime: afterClip.startTime,
        duration: afterClip.duration,
        beforeClip: prevClip,
        afterClip,
        changedFields: deltas,
        summary: `~ Sửa "${afterClip.name || 'Clip'}": ${fieldPreview}${deltas.length > 3 ? ` (+${deltas.length - 3})` : ''}`,
      });
    }
  }

  for (const prevClip of beforeClips) {
    if (!afterMap.has(prevClip.id)) {
      removedCount++;
      entries.push({
        kind: 'removed',
        clipId: prevClip.id,
        clipName: prevClip.name || prevClip.subtitleText || 'Removed Clip',
        trackIndex: prevClip.trackIndex,
        startTime: prevClip.startTime,
        duration: prevClip.duration,
        beforeClip: prevClip,
        changedFields: [],
        summary: `- Xóa "${prevClip.name || 'Clip'}" (T${prevClip.trackIndex} @ ${prevClip.startTime.toFixed(2)}s)`,
      });
    }
  }

  entries.sort((a, b) => a.startTime - b.startTime || a.trackIndex - b.trackIndex);

  return {
    hasChanges: entries.length > 0,
    addedCount,
    removedCount,
    modifiedCount,
    totalDurationBefore: calcSpan(beforeClips),
    totalDurationAfter: calcSpan(afterClips),
    entries,
  };
}

/**
 * Reverts a single clip entry inside a staged proposal back to its baseline snapshot.
 */
export function revertSingleDiffEntry(
  baselineClips: TimelineClip[],
  proposedClips: TimelineClip[],
  clipId: string
): TimelineClip[] {
  const baselineMatch = baselineClips.find((c) => c.id === clipId);
  const existsInProposed = proposedClips.some((c) => c.id === clipId);

  if (baselineMatch && existsInProposed) {
    return proposedClips.map((c) => (c.id === clipId ? { ...baselineMatch } : c));
  }
  if (!baselineMatch && existsInProposed) {
    return proposedClips.filter((c) => c.id !== clipId);
  }
  if (baselineMatch && !existsInProposed) {
    return [...proposedClips, { ...baselineMatch }].sort(
      (a, b) => a.trackIndex - b.trackIndex || a.startTime - b.startTime
    );
  }
  return proposedClips;
}
