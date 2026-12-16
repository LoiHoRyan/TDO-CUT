import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectTimelineSnapPoints,
  computeRulerTickIntervals,
  detectTrackCollisions,
  formatTimecodeCompact,
  snapRangeToTargets,
  type SnapClipInput,
} from './snapGuides.ts';

test('collectTimelineSnapPoints aggregates playhead, markers, clip edges, and beat markers sorted & deduped', () => {
  const clips: SnapClipInput[] = [
    { id: 'v1', trackIndex: 0, startTime: 0, duration: 4.5, beatMarkers: [1.0, 2.5, 9.9] },
    { id: 'v2', trackIndex: 0, startTime: 4.5, duration: 3.0 },
    { id: 'dragged', trackIndex: 2, startTime: 2.0, duration: 1.5 },
  ];

  const points = collectTimelineSnapPoints({
    clips,
    excludeClipIds: ['dragged'],
    playheadTimeSec: 4.5,
    markers: [{ id: 'm1', timeSec: 6.0, label: 'Hook' }],
    beatTimesSec: [1.5, -1],
  });

  // Dragged clip edges (2.0, 3.5) must not appear
  assert.equal(points.some((p) => p.sourceId === 'dragged'), false);
  // Out-of-bounds beatMarker (9.9 on 4.5s clip) and negative beat (-1) must be excluded
  assert.equal(points.some((p) => p.timeSec === 9.9 || p.timeSec < 0), false);
  // Deduplication at 4.5s keeps highest priority target (playhead > clip-end/start)
  const at45 = points.filter((p) => Math.abs(p.timeSec - 4.5) < 1e-6);
  assert.equal(at45.length, 1);
  assert.equal(at45[0].kind, 'playhead');

  // Strictly sorted ascending
  for (let i = 1; i < points.length; i++) {
    assert.ok(points[i].timeSec > points[i - 1].timeSec);
  }
  assert.ok(points.some((p) => p.timeSec === 6.0 && p.kind === 'marker'));
  assert.ok(points.some((p) => p.timeSec === 2.5 && p.kind === 'beat'));
});

test('snapRangeToTargets snaps either start or end edge and clamps against minStartSec', () => {
  const targets = collectTimelineSnapPoints({
    clips: [
      { id: 'c1', trackIndex: 0, startTime: 5.0, duration: 3.0 },
      { id: 'c2', trackIndex: 1, startTime: 10.0, duration: 2.0 },
    ],
    playheadTimeSec: 8.0,
  });

  // Snap start edge near 5.0s
  const startSnap = snapRangeToTargets(5.06, 2.0, targets, {
    pixelsPerSecond: 100,
    snapTolerancePx: 10, // 0.10s threshold
  });
  assert.equal(startSnap.snapped, true);
  assert.equal(startSnap.matchedEdge, 'start');
  assert.equal(startSnap.snappedStartSec, 5.0);
  assert.equal(startSnap.snappedEndSec, 7.0);
  assert.equal(startSnap.guideLineTimeSec, 5.0);

  // Snap end edge to playhead at 8.0s (range 5.95..7.95 -> shifts +0.05 to 6.0..8.0)
  const endSnap = snapRangeToTargets(5.95, 2.0, targets, { thresholdSec: 0.1 });
  assert.equal(endSnap.snapped, true);
  assert.equal(endSnap.matchedEdge, 'end');
  assert.equal(endSnap.snappedStartSec, 6.0);
  assert.equal(endSnap.snappedEndSec, 8.0);
  assert.equal(endSnap.matchedTarget?.kind, 'playhead');

  // Outside tolerance returns unsnapped
  const miss = snapRangeToTargets(3.2, 1.0, targets, { thresholdSec: 0.08 });
  assert.equal(miss.snapped, false);
  assert.equal(miss.matchedEdge, null);
  assert.equal(miss.snappedStartSec, 3.2);

  // Snapping end edge to 0 must not push start below minStartSec=0
  const clamped = snapRangeToTargets(-1.95, 2.0, targets, {
    thresholdSec: 0.2,
    minStartSec: 0,
  });
  assert.equal(clamped.snapped, false);
  assert.equal(clamped.snappedStartSec, 0);
});

test('computeRulerTickIntervals adapts step intervals to zoom and formats compact timecodes', () => {
  const zoomedIn = computeRulerTickIntervals({
    totalDurationSec: 12,
    pixelsPerSecond: 200,
    viewportStartSec: 0,
    viewportEndSec: 5,
  });
  assert.equal(zoomedIn.majorStepSec, 0.5);
  assert.equal(zoomedIn.minorSubdivisions, 5);
  assert.equal(zoomedIn.minorStepSec, 0.1);
  assert.ok(zoomedIn.ticks.some((t) => t.isMajor && t.label === '00:00.5'));
  assert.ok(zoomedIn.ticks.some((t) => t.isMajor && t.label === '00:01'));

  const zoomedOut = computeRulerTickIntervals({
    totalDurationSec: 600,
    pixelsPerSecond: 3,
    viewportStartSec: 0,
    viewportEndSec: 180,
  });
  assert.ok(zoomedOut.majorStepSec >= 30);
  assert.ok(zoomedOut.ticks.every((t) => t.timeSec >= 0 && t.timeSec <= 180));

  assert.equal(formatTimecodeCompact(0), '00:00');
  assert.equal(formatTimecodeCompact(65.5), '01:05.5');
  assert.equal(formatTimecodeCompact(3661), '01:01:01');
  assert.equal(formatTimecodeCompact(1.5, { showFrames: true, fps: 30 }), '00:01:15');
  assert.equal(formatTimecodeCompact(1.9999, { showFrames: true, fps: 30 }), '00:02:00');
  assert.equal(formatTimecodeCompact(2.045, { showMillis: true }), '00:02.045');
});

test('detectTrackCollisions catches multi-clip overlaps per track while ignoring abutting clips', () => {
  const clips: SnapClipInput[] = [
    { id: 'a1', trackIndex: 0, startTime: 0, duration: 5 },
    { id: 'a2', trackIndex: 0, startTime: 5, duration: 3 }, // exact abutment, no collision
    { id: 't1', trackIndex: 2, startTime: 1, duration: 6 }, // overlaps t2 and t3
    { id: 't2', trackIndex: 2, startTime: 2, duration: 2 }, // overlaps t1 and t3
    { id: 't3', trackIndex: 2, startTime: 3.5, duration: 4 },
  ];

  const report = detectTrackCollisions(clips);
  assert.equal(report.hasCollisions, true);
  assert.equal(report.byTrack[0], undefined);
  assert.equal(report.byTrack[2]?.length, 3);
  assert.deepEqual(report.collidingClipIds.sort(), ['t1', 't2', 't3']);

  const t1t2 = report.collisions.find((c) => c.clipAId === 't1' && c.clipBId === 't2');
  assert.ok(t1t2);
  assert.equal(t1t2.overlapStartSec, 2);
  assert.equal(t1t2.overlapEndSec, 4);
  assert.equal(t1t2.overlapDurationSec, 2);
});
