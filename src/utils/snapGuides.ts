export type SnapPointKind =
  | 'timeline-zero'
  | 'playhead'
  | 'marker'
  | 'clip-start'
  | 'clip-end'
  | 'beat'
  | 'grid';

export interface SnapClipInput {
  id: string;
  trackIndex: number;
  startTime: number;
  duration: number;
  beatMarkers?: readonly number[];
  locked?: boolean;
}

export interface SnapMarkerInput {
  id?: string;
  timeSec: number;
  label?: string;
}

export interface SnapPoint {
  timeSec: number;
  kind: SnapPointKind;
  sourceId?: string;
  trackIndex?: number;
  label?: string;
  priority: number;
}

export interface CollectSnapPointsOptions {
  clips: readonly SnapClipInput[];
  excludeClipIds?: readonly string[];
  playheadTimeSec?: number;
  markers?: readonly SnapMarkerInput[];
  beatTimesSec?: readonly number[];
  includeTimelineZero?: boolean;
  includeClipBeatMarkers?: boolean;
  gridStepSec?: number;
  gridRangeStartSec?: number;
  gridRangeEndSec?: number;
  dedupeEpsilonSec?: number;
}

export interface SnapRangeOptions {
  thresholdSec?: number;
  pixelsPerSecond?: number;
  snapTolerancePx?: number;
  minStartSec?: number;
  preferHigherPriorityEpsilonSec?: number;
  snapEdges?: 'both' | 'start' | 'end';
}

export interface SnapRangeResult {
  snapped: boolean;
  snappedStartSec: number;
  snappedEndSec: number;
  deltaSec: number;
  matchedEdge: 'start' | 'end' | null;
  matchedTarget: SnapPoint | null;
  guideLineTimeSec: number | null;
  distanceSec: number;
}

export interface RulerTick {
  timeSec: number;
  xPx: number;
  isMajor: boolean;
  label?: string;
}

export interface ComputeRulerTickOptions {
  totalDurationSec: number;
  pixelsPerSecond: number;
  viewportStartSec?: number;
  viewportEndSec?: number;
  fps?: number;
  minMajorLabelSpacingPx?: number;
}

export interface RulerTickIntervalsResult {
  majorStepSec: number;
  minorStepSec: number;
  minorSubdivisions: number;
  fps: number;
  ticks: RulerTick[];
}

export interface FormatTimecodeCompactOptions {
  fps?: number;
  showFrames?: boolean;
  showMillis?: boolean;
  alwaysShowHours?: boolean;
}

export interface TrackCollision {
  trackIndex: number;
  clipAId: string;
  clipBId: string;
  overlapStartSec: number;
  overlapEndSec: number;
  overlapDurationSec: number;
}

export interface DetectTrackCollisionsOptions {
  epsilonSec?: number;
  ignoreLockedPairs?: boolean;
}

export interface TrackCollisionReport {
  hasCollisions: boolean;
  collisions: TrackCollision[];
  collidingClipIds: string[];
  byTrack: Record<number, TrackCollision[]>;
}

const DEFAULT_PRIORITY_BY_KIND: Record<SnapPointKind, number> = {
  playhead: 100,
  marker: 90,
  'clip-start': 80,
  'clip-end': 80,
  'timeline-zero': 75,
  beat: 60,
  grid: 20,
};

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function roundTimeSec(timeSec: number): number {
  return Math.round(timeSec * 1_000_000) / 1_000_000;
}

export function collectTimelineSnapPoints(options: CollectSnapPointsOptions): SnapPoint[] {
  const {
    clips,
    excludeClipIds = [],
    playheadTimeSec,
    markers = [],
    beatTimesSec = [],
    includeTimelineZero = true,
    includeClipBeatMarkers = true,
    gridStepSec,
    gridRangeStartSec = 0,
    gridRangeEndSec = 0,
    dedupeEpsilonSec = 1e-6,
  } = options;

  const excluded = new Set(excludeClipIds);
  const rawPoints: SnapPoint[] = [];

  if (includeTimelineZero) {
    rawPoints.push({
      timeSec: 0,
      kind: 'timeline-zero',
      label: '00:00',
      priority: DEFAULT_PRIORITY_BY_KIND['timeline-zero'],
    });
  }

  if (isFiniteNonNegative(playheadTimeSec)) {
    rawPoints.push({
      timeSec: roundTimeSec(playheadTimeSec),
      kind: 'playhead',
      label: 'Playhead',
      priority: DEFAULT_PRIORITY_BY_KIND.playhead,
    });
  }

  for (const marker of markers) {
    if (!isFiniteNonNegative(marker.timeSec)) continue;
    rawPoints.push({
      timeSec: roundTimeSec(marker.timeSec),
      kind: 'marker',
      sourceId: marker.id,
      label: marker.label ?? 'Marker',
      priority: DEFAULT_PRIORITY_BY_KIND.marker,
    });
  }

  for (const beat of beatTimesSec) {
    if (!isFiniteNonNegative(beat)) continue;
    rawPoints.push({
      timeSec: roundTimeSec(beat),
      kind: 'beat',
      label: 'Beat',
      priority: DEFAULT_PRIORITY_BY_KIND.beat,
    });
  }

  for (const clip of clips) {
    if (excluded.has(clip.id)) continue;
    if (!isFiniteNonNegative(clip.startTime)) continue;
    const duration = isFiniteNonNegative(clip.duration) ? clip.duration : 0;
    const startSec = roundTimeSec(clip.startTime);
    const endSec = roundTimeSec(clip.startTime + duration);

    rawPoints.push({
      timeSec: startSec,
      kind: 'clip-start',
      sourceId: clip.id,
      trackIndex: clip.trackIndex,
      priority: DEFAULT_PRIORITY_BY_KIND['clip-start'],
    });

    if (duration > 0) {
      rawPoints.push({
        timeSec: endSec,
        kind: 'clip-end',
        sourceId: clip.id,
        trackIndex: clip.trackIndex,
        priority: DEFAULT_PRIORITY_BY_KIND['clip-end'],
      });
    }

    if (includeClipBeatMarkers && Array.isArray(clip.beatMarkers)) {
      for (const relBeat of clip.beatMarkers) {
        if (!isFiniteNonNegative(relBeat)) continue;
        if (relBeat > duration + 1e-6) continue;
        rawPoints.push({
          timeSec: roundTimeSec(startSec + relBeat),
          kind: 'beat',
          sourceId: clip.id,
          trackIndex: clip.trackIndex,
          label: 'Beat',
          priority: DEFAULT_PRIORITY_BY_KIND.beat,
        });
      }
    }
  }

  if (
    typeof gridStepSec === 'number' &&
    Number.isFinite(gridStepSec) &&
    gridStepSec > 0 &&
    Number.isFinite(gridRangeStartSec) &&
    Number.isFinite(gridRangeEndSec) &&
    gridRangeEndSec >= gridRangeStartSec
  ) {
    const startIdx = Math.max(0, Math.ceil(gridRangeStartSec / gridStepSec - 1e-9));
    const endIdx = Math.floor(gridRangeEndSec / gridStepSec + 1e-9);
    const maxGridPoints = 10_000;
    const count = Math.min(maxGridPoints, Math.max(0, endIdx - startIdx + 1));
    for (let i = 0; i < count; i++) {
      const idx = startIdx + i;
      rawPoints.push({
        timeSec: roundTimeSec(idx * gridStepSec),
        kind: 'grid',
        priority: DEFAULT_PRIORITY_BY_KIND.grid,
      });
    }
  }

  rawPoints.sort((a, b) => {
    if (Math.abs(a.timeSec - b.timeSec) > dedupeEpsilonSec) {
      return a.timeSec - b.timeSec;
    }
    return b.priority - a.priority;
  });

  if (dedupeEpsilonSec <= 0) {
    return rawPoints;
  }

  const deduped: SnapPoint[] = [];
  for (const point of rawPoints) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(point.timeSec - prev.timeSec) <= dedupeEpsilonSec) {
      // Already sorted highest priority first at this timestamp
      continue;
    }
    deduped.push(point);
  }

  return deduped;
}

export function snapRangeToTargets(
  rangeStartSec: number,
  rangeDurationSec: number,
  targets: readonly SnapPoint[],
  options: SnapRangeOptions = {}
): SnapRangeResult {
  const safeStart = Number.isFinite(rangeStartSec) ? rangeStartSec : 0;
  const safeDuration =
    Number.isFinite(rangeDurationSec) && rangeDurationSec > 0 ? rangeDurationSec : 0;
  const safeEnd = safeStart + safeDuration;

  const pps =
    typeof options.pixelsPerSecond === 'number' &&
    Number.isFinite(options.pixelsPerSecond) &&
    options.pixelsPerSecond > 0
      ? options.pixelsPerSecond
      : 100;
  const tolerancePx =
    typeof options.snapTolerancePx === 'number' &&
    Number.isFinite(options.snapTolerancePx) &&
    options.snapTolerancePx >= 0
      ? options.snapTolerancePx
      : 10;
  const thresholdSec =
    typeof options.thresholdSec === 'number' &&
    Number.isFinite(options.thresholdSec) &&
    options.thresholdSec >= 0
      ? options.thresholdSec
      : tolerancePx / pps;

  const minStartSec =
    typeof options.minStartSec === 'number' && Number.isFinite(options.minStartSec)
      ? options.minStartSec
      : 0;
  const priorityTieEpsilon =
    typeof options.preferHigherPriorityEpsilonSec === 'number' &&
    Number.isFinite(options.preferHigherPriorityEpsilonSec) &&
    options.preferHigherPriorityEpsilonSec >= 0
      ? options.preferHigherPriorityEpsilonSec
      : 1e-4;
  const snapEdges = options.snapEdges ?? 'both';

  let bestDistance = Infinity;
  let bestDelta = 0;
  let bestEdge: 'start' | 'end' | null = null;
  let bestTarget: SnapPoint | null = null;

  const candidateEdges: Array<{ edge: 'start' | 'end'; time: number }> = [];
  if (snapEdges === 'both' || snapEdges === 'start') {
    candidateEdges.push({ edge: 'start', time: safeStart });
  }
  if ((snapEdges === 'both' || snapEdges === 'end') && safeDuration > 0) {
    candidateEdges.push({ edge: 'end', time: safeEnd });
  } else if (snapEdges === 'end' && safeDuration === 0) {
    candidateEdges.push({ edge: 'end', time: safeEnd });
  }

  for (const target of targets) {
    if (!Number.isFinite(target.timeSec)) continue;
    for (const candidate of candidateEdges) {
      const delta = target.timeSec - candidate.time;
      const distance = Math.abs(delta);
      if (distance > thresholdSec) continue;
      if (safeStart + delta < minStartSec - 1e-9) continue;

      const clearlyCloser = distance + priorityTieEpsilon < bestDistance;
      const tiedWithHigherPriority =
        Math.abs(distance - bestDistance) <= priorityTieEpsilon &&
        bestTarget !== null &&
        (target.priority > bestTarget.priority ||
          (target.priority === bestTarget.priority &&
            candidate.edge === 'start' &&
            bestEdge === 'end'));

      if (bestTarget === null || clearlyCloser || tiedWithHigherPriority) {
        bestDistance = distance;
        bestDelta = delta;
        bestEdge = candidate.edge;
        bestTarget = target;
      }
    }
  }

  if (bestTarget === null || bestEdge === null) {
    return {
      snapped: false,
      snappedStartSec: roundTimeSec(Math.max(minStartSec, safeStart)),
      snappedEndSec: roundTimeSec(Math.max(minStartSec, safeStart) + safeDuration),
      deltaSec: 0,
      matchedEdge: null,
      matchedTarget: null,
      guideLineTimeSec: null,
      distanceSec: Infinity,
    };
  }

  const snappedStartSec = roundTimeSec(Math.max(minStartSec, safeStart + bestDelta));
  const snappedEndSec = roundTimeSec(snappedStartSec + safeDuration);

  return {
    snapped: true,
    snappedStartSec,
    snappedEndSec,
    deltaSec: roundTimeSec(snappedStartSec - safeStart),
    matchedEdge: bestEdge,
    matchedTarget: bestTarget,
    guideLineTimeSec: bestTarget.timeSec,
    distanceSec: roundTimeSec(bestDistance),
  };
}

interface RulerStepPreset {
  majorStepSec: number;
  minorSubdivisions: number;
}

const RULER_STEP_PRESETS: readonly RulerStepPreset[] = [
  { majorStepSec: 0.1, minorSubdivisions: 2 },
  { majorStepSec: 0.2, minorSubdivisions: 2 },
  { majorStepSec: 0.5, minorSubdivisions: 5 },
  { majorStepSec: 1, minorSubdivisions: 5 },
  { majorStepSec: 2, minorSubdivisions: 4 },
  { majorStepSec: 5, minorSubdivisions: 5 },
  { majorStepSec: 10, minorSubdivisions: 5 },
  { majorStepSec: 15, minorSubdivisions: 3 },
  { majorStepSec: 30, minorSubdivisions: 3 },
  { majorStepSec: 60, minorSubdivisions: 4 },
  { majorStepSec: 120, minorSubdivisions: 4 },
  { majorStepSec: 300, minorSubdivisions: 5 },
  { majorStepSec: 600, minorSubdivisions: 5 },
  { majorStepSec: 1200, minorSubdivisions: 4 },
  { majorStepSec: 1800, minorSubdivisions: 3 },
  { majorStepSec: 3600, minorSubdivisions: 4 },
];

export function formatTimecodeCompact(
  seconds: number,
  options: FormatTimecodeCompactOptions = {}
): string {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const fps =
    typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps >= 1
      ? Math.round(options.fps)
      : 30;
  const pad2 = (n: number): string => String(n).padStart(2, '0');

  if (options.showFrames) {
    const totalFrames = Math.round(safeSeconds * fps);
    const frames = totalFrames % fps;
    const totalWholeSec = Math.floor(totalFrames / fps);
    const hours = Math.floor(totalWholeSec / 3600);
    const mins = Math.floor((totalWholeSec % 3600) / 60);
    const secs = totalWholeSec % 60;
    if (hours > 0 || options.alwaysShowHours) {
      return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}:${pad2(frames)}`;
    }
    return `${pad2(mins)}:${pad2(secs)}:${pad2(frames)}`;
  }

  if (options.showMillis) {
    const totalMs = Math.round(safeSeconds * 1000);
    const ms = totalMs % 1000;
    const totalWholeSec = Math.floor(totalMs / 1000);
    const hours = Math.floor(totalWholeSec / 3600);
    const mins = Math.floor((totalWholeSec % 3600) / 60);
    const secs = totalWholeSec % 60;
    const msStr = String(ms).padStart(3, '0');
    if (hours > 0 || options.alwaysShowHours) {
      return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}.${msStr}`;
    }
    return `${pad2(mins)}:${pad2(secs)}.${msStr}`;
  }

  const totalCentis = Math.round(safeSeconds * 100);
  const centis = totalCentis % 100;
  const totalWholeSec = Math.floor(totalCentis / 100);
  const hours = Math.floor(totalWholeSec / 3600);
  const mins = Math.floor((totalWholeSec % 3600) / 60);
  const secs = totalWholeSec % 60;

  const base =
    hours > 0 || options.alwaysShowHours
      ? `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}`
      : `${pad2(mins)}:${pad2(secs)}`;

  if (centis === 0) {
    return base;
  }

  const frac = centis % 10 === 0 ? String(centis / 10) : String(centis).padStart(2, '0');
  return `${base}.${frac}`;
}

export function computeRulerTickIntervals(
  options: ComputeRulerTickOptions
): RulerTickIntervalsResult {
  const totalDurationSec =
    Number.isFinite(options.totalDurationSec) && options.totalDurationSec > 0
      ? options.totalDurationSec
      : 0;
  const pps =
    Number.isFinite(options.pixelsPerSecond) && options.pixelsPerSecond > 0
      ? options.pixelsPerSecond
      : 50;
  const fps =
    typeof options.fps === 'number' && Number.isFinite(options.fps) && options.fps >= 1
      ? Math.round(options.fps)
      : 30;
  const minMajorLabelSpacingPx =
    typeof options.minMajorLabelSpacingPx === 'number' &&
    Number.isFinite(options.minMajorLabelSpacingPx) &&
    options.minMajorLabelSpacingPx > 0
      ? options.minMajorLabelSpacingPx
      : 72;

  const viewportStartSec = Math.max(
    0,
    Number.isFinite(options.viewportStartSec) ? (options.viewportStartSec as number) : 0
  );
  const viewportEndSec = Math.max(
    viewportStartSec,
    Number.isFinite(options.viewportEndSec)
      ? (options.viewportEndSec as number)
      : totalDurationSec
  );

  let chosen: RulerStepPreset = RULER_STEP_PRESETS[RULER_STEP_PRESETS.length - 1];
  for (const preset of RULER_STEP_PRESETS) {
    if (preset.majorStepSec * pps >= minMajorLabelSpacingPx) {
      chosen = preset;
      break;
    }
  }

  const majorStepSec = chosen.majorStepSec;
  const minorSubdivisions = chosen.minorSubdivisions;
  const minorStepSec = roundTimeSec(majorStepSec / minorSubdivisions);

  const startIndex = Math.max(0, Math.floor(viewportStartSec / minorStepSec + 1e-9));
  const endIndex = Math.floor(viewportEndSec / minorStepSec + 1e-9);
  const maxTicks = 5000;
  const clampedEndIndex = Math.min(endIndex, startIndex + maxTicks);

  const ticks: RulerTick[] = [];
  for (let idx = startIndex; idx <= clampedEndIndex; idx++) {
    const timeSec = roundTimeSec(idx * minorStepSec);
    if (timeSec < viewportStartSec - 1e-9 || timeSec > viewportEndSec + 1e-9) {
      continue;
    }
    const isMajor = idx % minorSubdivisions === 0;
    const xPx = Math.round((timeSec - viewportStartSec) * pps * 100) / 100;
    ticks.push(
      isMajor
        ? {
            timeSec,
            xPx,
            isMajor: true,
            label: formatTimecodeCompact(timeSec, { fps }),
          }
        : {
            timeSec,
            xPx,
            isMajor: false,
          }
    );
  }

  return {
    majorStepSec,
    minorStepSec,
    minorSubdivisions,
    fps,
    ticks,
  };
}

export function detectTrackCollisions(
  clips: readonly SnapClipInput[],
  options: DetectTrackCollisionsOptions = {}
): TrackCollisionReport {
  const epsilonSec =
    typeof options.epsilonSec === 'number' &&
    Number.isFinite(options.epsilonSec) &&
    options.epsilonSec >= 0
      ? options.epsilonSec
      : 1e-5;
  const ignoreLockedPairs = options.ignoreLockedPairs ?? false;

  const grouped = new Map<number, SnapClipInput[]>();
  for (const clip of clips) {
    if (!Number.isFinite(clip.startTime) || !Number.isFinite(clip.duration)) continue;
    if (clip.duration <= epsilonSec) continue;
    const list = grouped.get(clip.trackIndex);
    if (list) {
      list.push(clip);
    } else {
      grouped.set(clip.trackIndex, [clip]);
    }
  }

  const collisions: TrackCollision[] = [];
  const collidingSet = new Set<string>();
  const byTrack: Record<number, TrackCollision[]> = {};

  const sortedTrackIndices = Array.from(grouped.keys()).sort((a, b) => a - b);

  for (const trackIndex of sortedTrackIndices) {
    const trackClips = grouped.get(trackIndex)!;
    trackClips.sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));

    for (let i = 0; i < trackClips.length; i++) {
      const clipA = trackClips[i];
      const endA = clipA.startTime + clipA.duration;

      for (let j = i + 1; j < trackClips.length; j++) {
        const clipB = trackClips[j];
        if (clipB.startTime >= endA - epsilonSec) {
          // Since trackClips is sorted by startTime, no later clip can overlap clipA
          break;
        }
        if (ignoreLockedPairs && clipA.locked && clipB.locked) {
          continue;
        }
        const endB = clipB.startTime + clipB.duration;
        const overlapStartSec = roundTimeSec(Math.max(clipA.startTime, clipB.startTime));
        const overlapEndSec = roundTimeSec(Math.min(endA, endB));
        const overlapDurationSec = roundTimeSec(overlapEndSec - overlapStartSec);

        if (overlapDurationSec > epsilonSec) {
          const collision: TrackCollision = {
            trackIndex,
            clipAId: clipA.id,
            clipBId: clipB.id,
            overlapStartSec,
            overlapEndSec,
            overlapDurationSec,
          };
          collisions.push(collision);
          collidingSet.add(clipA.id);
          collidingSet.add(clipB.id);
          if (!byTrack[trackIndex]) {
            byTrack[trackIndex] = [];
          }
          byTrack[trackIndex].push(collision);
        }
      }
    }
  }

  return {
    hasCollisions: collisions.length > 0,
    collisions,
    collidingClipIds: Array.from(collidingSet),
    byTrack,
  };
}
