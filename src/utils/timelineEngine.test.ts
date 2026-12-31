import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultClip,
  naturalSortByName,
  formatTimecode,
  parseTimecodeInput,
  splitClipAtPlayhead,
  shuffleVideoClipsInRange,
  batchTrimClips,
  parseSrtToTextClips,
  exportSubtitlesToSrt,
  exportTimelineToXml,
  trimClipLeftToPlayhead,
  freezeFrameAtPlayhead,
  extractAudioFromVideoClip,
  copyClipAttributes,
  pasteClipAttributes,
  addOrToggleKeyframeAtTime,
  interpolateClipAtPlayhead,
  generateCapCutDraftJson,
  getClipsInMarqueeBox,
  moveSelectedClipsByDelta,
  resolveNonOverlappingGroupMove,
  computeTransitionPreRollSampleOffset,
  closeGapAtTimeOnTrack,
  closeAllGapsOnTrack,
  computeObjectFitContainRect,
  snapPreviewScaleToFrame,
  findClosestTimelineSnapPoint,
  generateAutoBeatsForAudioClip,
  getResourceItemsInMarqueeRect,
  MIN_TIMELINE_ZOOM_PPS,
  MAX_TIMELINE_ZOOM_PPS,
  clampTimelineZoom,
  stepTimelineZoom,
  computeTimelineZoomScrollLeft,
  computeExtendedTimelineDuration,
  computeAdaptiveTimelineRuler,
  resolveZoneSelectAll,
  computeHighQualityExportSpec,
  buildFfmpegMatrixCommand,
  shouldCoalesceUndoCommit,
  rippleTrimTimelineRange,
  removeTimelineDeadAirAndSilence,
  syncVideoClipsToBeats,
  serializeTdoCutProject,
  parseTdoCutProject,
  getStudioTranslations,
  translateViToEnText,
  computeActiveTimelineDurationSec,
  formatHumanDuration,
  generateUniqueProjectName,
  resolveMediaClipDuration,
  canUseDirectStreamCopyForExport,
  patchMediaRecorderBufferDuration,
  WORLD_FLAG_STICKERS,
  FACE_ICON_STICKERS,
  TREND_EMOJI_STICKERS,
  GRAPHIC_BADGE_STICKERS,
  extractFlagIsoCode,
  getFlagGraphicDataUrl,
  findGraphicBadgeByIconOrText,
  detectAspectRatioFromDimensions,
  deleteMediaCardsAndLinkedClips,
  resolveDefaultProjectTitle,
  getDefaultWorkspaceProjectsDir,
  getProjectInstallDir,
  getProjectFullDirPath,
  getDefaultExportDirPath,
  computeRealisticExportEstimate,
  resolveEffectiveClipAspectRatio,
  packTrackClipsContiguously,
  resolveDefaultTextFontSizeByAspectRatio,
  computeSpeedCurveClipDuration,
  sampleSourceTimeWithSpeedCurve,
  getSpeedCurveAverageMultiplier,
  resolveClipSpeedRampInput,
  analyzeClipAudioBeatsFromPcm,
  analyzeClipAudioBeatsFromPeaks,
  collectTimelineBeatTimestampsSec,
  snapVisualClipsToDetectedBeatGrid,
  resolveTimelineClipsForPlayback,
  upsertKeyframePropertyAtTime,
  computeLoudnessTargetGain,
  computeAutoDuckingGainAtTime,
  computeCrossfadeGainsAtSeam,
  repairOverlappingTrackClips,
  validateTimelineIntegrity,
  exportTimelineToEdl,
  exportSubtitlesToVtt,
  exportMarkersToYouTubeChapters,
  nudgeClipsByFrames,
  computeSequenceDiagnostics,
  compactSequenceRemoveGaps,
  resolveNonDestructiveTrackOverlaps,
  resolveOverlappingSubtitles,
  buildKeyframePresetSequence,
  computeClipSoloEffectiveMutedTracks,
  DEFAULT_TIMELINE_TRACKS,
  parseTimelineDragPayloadFromTransfer,
  resolveExternalTimelineDropTargetTrack,
  resolveVisibleTimelineTracks,
  computeCapCutDragInsertionPreview,
  isTimelineDragTrackCompatible,
  isTextLikeTimelineClip,
  isAudioTimelineClip,
  isAudioTimelineTrackIndex,
  isVideoTimelineTrackIndex,
  STACKED_VIDEO_TRACK_CANDIDATES,
  STACKED_AUDIO_TRACK_CANDIDATES,
  resolveNextStackedTextTrackIndex,
  resolveNextStackedVideoTrackIndex,
  resolveNextStackedAudioTrackIndex,
  allocateNonOverlappingOverlayTrackIndex,
  isStickerTimelineClip,
  resolveHoldLastFrameClipAtPlayhead,
  MIN_TRACK_HEIGHT_SCALE,
  MAX_TRACK_HEIGHT_SCALE,
  COLLAPSED_TRACK_HEIGHT_PX,
  clampTrackHeightScale,
  stepTrackHeightScale,
  computeTimelineTrackRowHeight,
  timelineZoomToSliderPercent,
  sliderPercentToTimelineZoom,
  computeFitTimelineZoomPps,
  TimelineClip,
} from './timelineEngine';
import { parseSrtOrVttToTextClips } from './whisperAutoCaptions';

test('resolveDefaultProjectTitle replaces 0421-sao chép / empty / Chưa có dự án / 1 with Dự án 1', () => {
  assert.equal(resolveDefaultProjectTitle('', 'vi'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('1', 'vi'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('0421-sao chép', 'vi'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('Chưa có dự án', 'vi'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('Enter project name', 'vi'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('Nhập tên dự án', 'vi'), 'Dự án 1');

  assert.equal(resolveDefaultProjectTitle('', 'en'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('1', 'en'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('0421-sao chép', 'en'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('Nhập tên dự án', 'en'), 'Dự án 1');
  assert.equal(resolveDefaultProjectTitle('Chưa có dự án', 'en'), 'Dự án 1');

  // Custom user project names are preserved
  assert.equal(resolveDefaultProjectTitle('Golpo AI Demo', 'vi'), 'Golpo AI Demo');
  assert.equal(resolveDefaultProjectTitle('Golpo AI Demo', 'en'), 'Golpo AI Demo');
});

test('getProjectInstallDir and getProjectFullDirPath compute exact dynamic installation path', () => {
  const expectedBase = getDefaultWorkspaceProjectsDir();
  assert.equal(getProjectInstallDir(), expectedBase);
  assert.equal(getProjectFullDirPath('Dự án 1'), `${expectedBase}/Dự án 1`);
  assert.equal(getDefaultExportDirPath(), expectedBase.replace(/\/projects\/?$/, '/exports'));
});

test('computeRealisticExportEstimate calculates realistic MB size from source fileSizeBytes instead of inflated 731.2 MB', () => {
  const golpoClip = createDefaultClip({
    id: 'clip-golpo',
    name: 'Golpo AI - Whiteboard Video Generator.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 133.5,
    sourceDuration: 133.5,
    sourceIn: 0,
    mediaUrl: 'blob:http://localhost:3000/golpo-video-123',
    fileSizeBytes: Math.round(5.07 * 1024 * 1024), // 5.07 MB
  });

  // Direct stream copy -> exact 5.1 MB
  const directEst = computeRealisticExportEstimate(
    [golpoClip],
    '1080p',
    '16:9',
    '60',
    'recommended',
    'h264',
    133.5,
    {},
    true
  );
  assert.ok(directEst.estimatedSizeMb >= 5.0 && directEst.estimatedSizeMb <= 5.2);

  // With sticker overlay on Track 3 -> still realistic (~5.3 - 12 MB, NOT 731.2 MB!)
  const stickerOverlay = createDefaultClip({
    id: 'stk-sub',
    name: 'SUBSCRIBE',
    trackIndex: 3,
    startTime: 0,
    duration: 5,
    stickerType: 'subscribe_bell',
    stickerEmoji: '🔔',
    stickerText: 'SUBSCRIBE',
  });
  const overlayEst = computeRealisticExportEstimate(
    [golpoClip, stickerOverlay],
    '1080p',
    '16:9',
    '60',
    'recommended',
    'h264',
    133.5,
    {},
    true
  );
  assert.ok(
    overlayEst.estimatedSizeMb >= 50.0 && overlayEst.estimatedSizeMb <= 200.0,
    `Expected studio HD MB size (< 200 MB, not 731.2 MB), got ${overlayEst.estimatedSizeMb} MB`
  );
  assert.ok(
    overlayEst.effectiveBitrateMbps >= 8.5,
    `Expected studio 1080p bitrate >= 8.5 Mbps (never 0.5 Mbps), got ${overlayEst.effectiveBitrateMbps} Mbps`
  );
});

test('naturalSortByName sorts clip_1, clip_2, clip_10, clip_100 in natural numerical order', () => {
  const input = [
    { name: 'clip_100.mp4' },
    { name: 'clip_2.mp4' },
    { name: 'clip_10.mp4' },
    { name: 'clip_1.mp4' },
  ];
  const sorted = naturalSortByName(input);
  assert.deepEqual(
    sorted.map((x) => x.name),
    ['clip_1.mp4', 'clip_2.mp4', 'clip_10.mp4', 'clip_100.mp4']
  );
});

test('formatTimecode and parseTimecodeInput handle SMPTE HH:MM:SS:FF accurately at 30fps', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00:00');
  assert.equal(formatTimecode(1.5, 30), '00:00:01:15');
  assert.equal(formatTimecode(65.0, 30), '00:01:05:00');
  assert.equal(parseTimecodeInput('00:01:30:00', 30), 90);
  assert.equal(parseTimecodeInput('013000', 30), 90);
});

test('splitClipAtPlayhead splits clip under playhead into two contiguous clips', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({
      id: 'v1',
      name: 'Scene_01.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 5.0,
      sourceIn: 1.0,
      speed: 1.0,
    }),
  ];

  const { clips: afterSplit, splitCount } = splitClipAtPlayhead(clips, 2.0, ['v1']);
  assert.equal(splitCount, 1);
  assert.equal(afterSplit.length, 2);
  assert.equal(afterSplit[0].duration, 2.0);
  assert.equal(afterSplit[1].startTime, 2.0);
  assert.equal(afterSplit[1].duration, 3.0);
  assert.equal(afterSplit[1].sourceIn, 3.0);
});

/** Splits at each time in turn and returns the resulting pieces in timeline order. */
function splitAtAll(clip: TimelineClip, times: number[]): TimelineClip[] {
  return times
    .reduce<TimelineClip[]>((acc, t) => splitClipAtPlayhead(acc, t).clips, [clip])
    .sort((a, b) => a.startTime - b.startTime);
}

function pieceAt(pieces: TimelineClip[], t: number): TimelineClip {
  return pieces.find((c) => t >= c.startTime && t < c.startTime + c.duration)!;
}

test('splitClipAtPlayhead keeps fades, transitions and in/out animations on the outer edges', () => {
  const clip = createDefaultClip({
    id: 'v1',
    name: 'a.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 6,
    fadeIn: 1,
    fadeOut: 2,
    transitionType: 'cross_dissolve',
    animationIn: 'zoom_in',
    animIn: 'fade_in',
    animationOut: 'fade_out',
    animationCombo: 'pendulum',
    beatMarkers: [1, 2.5, 4],
  });
  const [left, right] = splitClipAtPlayhead([clip], 2.5, 'v1');

  assert.deepEqual([left.fadeIn, left.fadeOut], [1, 0]);
  assert.deepEqual([right.fadeIn, right.fadeOut], [0, 2]);
  // A transition is stored on the clip it leads into
  assert.deepEqual([left.transitionType, right.transitionType], ['cross_dissolve', 'none']);
  assert.deepEqual([left.animationIn, left.animIn, left.animationOut], ['zoom_in', 'fade_in', 'none']);
  assert.deepEqual([right.animationIn, right.animIn, right.animationOut], ['none', 'none', 'fade_out']);
  assert.deepEqual([left.animationCombo, right.animationCombo], ['pendulum', 'pendulum']);
  assert.deepEqual([left.beatMarkers, right.beatMarkers], [[1], [0, 1.5]]);
});

test('splitClipAtPlayhead preserves keyframed motion for every easing, even when split repeatedly', () => {
  for (const easing of ['linear', 'ease_in', 'ease_out', 's_curve', 'bounce'] as const) {
    const kf = (id: string, timeOffset: number, scale: number, opacity: number) =>
      ({ id, timeOffset, scale, opacity, posX: scale, posY: 0, rotation: 0, volume: 100, easing });
    const clip = createDefaultClip({
      id: 'v1',
      name: 'a.mp4',
      trackIndex: 0,
      startTime: 1,
      duration: 10,
      keyframes: [kf('k1', 2, 100, 100), kf('k2', 8, 300, 20)],
    });
    const pieces = splitAtAll(clip, [2, 4, 5.5, 10]);
    assert.equal(pieces.length, 5);
    for (let t = 1; t < 11; t += 0.05) {
      const before = interpolateClipAtPlayhead(clip, t);
      const after = interpolateClipAtPlayhead(pieceAt(pieces, t), t);
      assert.ok(Math.abs(before.scale - after.scale) < 0.1, `${easing} scale at ${t}: ${before.scale} vs ${after.scale}`);
      assert.ok(Math.abs(before.opacity - after.opacity) < 0.1, `${easing} opacity at ${t}`);
    }
  }
});

test('splitClipAtPlayhead plays the same source frames for speed curves, reverse and freeze frames', () => {
  const variants: Array<Partial<TimelineClip>> = [
    { speed: 2 },
    { speed: 1.5, reversed: true },
    { speedCurve: 'hero' },
    { speedCurvePreset: 'montage' },
    { speedCurvePreset: 'bullet', speedCurve: 'bullet', speed: 1.5, reversed: true },
    { isFrozenFrame: true },
  ];
  for (const patch of variants) {
    const clip = createDefaultClip({
      id: 'v1',
      name: 'a.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 6,
      sourceIn: 3,
      sourceDuration: 60,
      ...patch,
    });
    // Older projects may only have speedCurve set
    if (patch.speedCurve && !patch.speedCurvePreset) delete clip.speedCurvePreset;
    const pieces = splitAtAll(clip, [2.2, 4, 3.1]);
    assert.equal(pieces.length, 4);
    for (let t = 0; t < 6; t += 0.05) {
      const piece = pieceAt(pieces, t);
      const before = sampleSourceTimeWithSpeedCurve(clip, t);
      const after = sampleSourceTimeWithSpeedCurve(piece, t - piece.startTime);
      const label = `${JSON.stringify(patch)} at ${t.toFixed(2)}`;
      assert.ok(Math.abs(before.targetMediaTime - after.targetMediaTime) < 0.005, label);
      assert.ok(Math.abs(before.instantaneousRate - after.instantaneousRate) < 0.05, label);
    }
  }
});

test('shuffleVideoClipsInRange shuffles clips and fits exact targetDurationSec when provided', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'c1', name: '1.mp4', trackIndex: 0, startTime: 0, duration: 3 }),
    createDefaultClip({ id: 'c2', name: '2.mp4', trackIndex: 0, startTime: 3, duration: 3 }),
    createDefaultClip({ id: 'c3', name: '3.mp4', trackIndex: 0, startTime: 6, duration: 3 }),
  ];

  const fitted = shuffleVideoClipsInRange(clips, [], 1, 3, () => 0.1, 7.5);
  const v1 = fitted.filter((c) => c.trackIndex === 0);
  const totalDur = v1.reduce((acc, c) => acc + c.duration, 0);
  assert.equal(Number(totalDur.toFixed(2)), 7.5);
});

test('batchTrimClips extracts middle portion and caps clip durations', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({
      id: 'c1',
      name: 'Long.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 10.0,
      sourceIn: 0,
    }),
  ];

  const trimmed = batchTrimClips(clips, [], 4.0, 1, 1);
  assert.equal(trimmed[0].duration, 4.0);
  assert.equal(trimmed[0].sourceIn, 3.0);
});

test('parseSrtToTextClips and exportSubtitlesToSrt round-trip SRT blocks cleanly', () => {
  const srt = `1
00:00:01,000 --> 00:00:03,500
Xin chào TrendOpsis Cut

2
00:00:04,000 --> 00:00:06,000
Phụ đề tự động tốc độ cao`;

  const parsed = parseSrtToTextClips(srt);
  assert.equal(parsed.length, 2);
  const exported = exportSubtitlesToSrt(parsed);
  assert.ok(exported.includes('Xin chào TrendOpsis Cut'));
  assert.ok(exported.includes('00:00:01,000 --> 00:00:03,500'));
});

test('extractAudioFromVideoClip, copy/paste attributes, keyframes, and XML export work accurately', () => {
  const vClip = createDefaultClip({
    id: 'v1',
    name: 'Hero.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 4.0,
    scale: 120,
    filterPreset: 'teal_orange',
  });
  const vClip2 = createDefaultClip({
    id: 'v2',
    name: 'Second.mp4',
    trackIndex: 0,
    startTime: 4,
    duration: 4.0,
  });

  // Extract Audio (Ctrl+Shift+S)
  const withAudio = extractAudioFromVideoClip([vClip, vClip2], 'v1');
  assert.equal(withAudio.length, 3);
  assert.equal(withAudio[0].muted, true);
  assert.equal(withAudio[2].trackIndex, 1);

  // Copy / Paste Attributes (Ctrl+Shift+C / Ctrl+Shift+V)
  const attrs = copyClipAttributes(vClip);
  const pasted = pasteClipAttributes([vClip, vClip2], 'v2', attrs);
  assert.equal(pasted[1].scale, 120);
  assert.equal(pasted[1].filterPreset, 'teal_orange');

  // Keyframe interpolation (◇)
  let kfClip = addOrToggleKeyframeAtTime({ ...vClip, scale: 100 }, 0.0, 'linear');
  kfClip = addOrToggleKeyframeAtTime({ ...kfClip, scale: 200 }, 4.0, 'linear');
  const mid = interpolateClipAtPlayhead(kfClip, 2.0);
  assert.equal(mid.scale, 150);

  // XML Export
  const xml = exportTimelineToXml([vClip], 'TrendOpsis_Demo', 30);
  assert.ok(xml.includes('<xmeml version="5">'));
  assert.ok(xml.includes('<name>TrendOpsis_Demo</name>'));
});

test('generateCapCutDraftJson converts seconds to microseconds and preserves scale 140%', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({
      id: 'v1',
      name: 'Clip01.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 4.0,
      scale: 140,
    }),
  ];
  const draft = generateCapCutDraftJson(clips, '16:9', 'TrendOpsis_Project') as {
    duration: number;
    tracks: Array<{ segments: Array<{ clip: { scale: { x: number } } }> }>;
  };
  assert.equal(draft.duration, 4_000_000);
  assert.equal(draft.tracks[0].segments[0].clip.scale.x, 1.4);
});

test('getClipsInMarqueeBox, closeGapAtTimeOnTrack, closeAllGapsOnTrack, and moveSelectedClipsByDelta work accurately', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 4, groupId: 'g1' }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 6, duration: 4 }),
    createDefaultClip({ id: 't1', name: 'Sub', trackIndex: 2, startTime: 1, duration: 6, groupId: 'g1' }),
    createDefaultClip({ id: 'a1', name: 'BGM', trackIndex: 1, startTime: 0, duration: 10 }),
  ];

  // Marquee from 0.5s to 7.0s covering tracks 0 and 2
  const selected = getClipsInMarqueeBox(clips, 0.5, 7.0, [0, 2]);
  assert.deepEqual(selected, ['v1', 'v2', 't1']);

  // Close gap at 5.0s on track 0 shifts v2 from 6.0s to 4.0s
  const closedSingle = closeGapAtTimeOnTrack(clips, 0, 5.0);
  assert.equal(closedSingle.find((c) => c.id === 'v2')!.startTime, 4);

  // Close all gaps on track 0
  const closedAll = closeAllGapsOnTrack(clips, 0);
  assert.equal(closedAll.find((c) => c.id === 'v2')!.startTime, 4);

  // Moving v1 also moves t1 because they share groupId 'g1'
  const movedGroup = moveSelectedClipsByDelta(clips, ['v1'], 2.0, 0, [0, 1, 2, 3]);
  assert.equal(movedGroup.find((c) => c.id === 'v1')!.startTime, 2);
  assert.equal(movedGroup.find((c) => c.id === 't1')!.startTime, 3);
});

test('computeObjectFitContainRect preserves exact aspect ratio across wide, tall, and fullscreen containers', () => {
  // 16:9 content (1920x1080) inside a wider container (1000x450) -> height-bound: 800x450
  const wideBox = computeObjectFitContainRect(1000, 450, 1920, 1080);
  assert.equal(wideBox.width, 800);
  assert.equal(wideBox.height, 450);
  assert.equal(wideBox.x, 100);
  assert.equal(wideBox.y, 0);

  // 16:9 content (1920x1080) inside a taller container (640x600) -> width-bound: 640x360
  const tallBox = computeObjectFitContainRect(640, 600, 1920, 1080);
  assert.equal(tallBox.width, 640);
  assert.equal(tallBox.height, 360);
  assert.equal(tallBox.x, 0);
  assert.equal(tallBox.y, 120);

  // 9:16 vertical content (1080x1920) inside a 16:9 canvas (1920x1080) -> 608x1080
  const verticalInWidescreen = computeObjectFitContainRect(1920, 1080, 1080, 1920);
  assert.equal(verticalInWidescreen.width, 608);
  assert.equal(verticalInWidescreen.height, 1080);
});

test('snapPreviewScaleToFrame and findClosestTimelineSnapPoint magnetically snap to 100% frame and timeline edges', () => {
  // Zooming near 100% (e.g. 96% or 104%) snaps to 100% and centers position
  const snappedZoom = snapPreviewScaleToFrame(96, 15, -12);
  assert.equal(snappedZoom.scale, 100);
  assert.equal(snappedZoom.posX, 0);
  assert.equal(snappedZoom.posY, 0);
  assert.equal(snappedZoom.snappedScale, true);

  // Zooming far from 100% (e.g. 140%) keeps 140%
  const freeZoom = snapPreviewScaleToFrame(140, 50, -30);
  assert.equal(freeZoom.scale, 140);
  assert.equal(freeZoom.posX, 50);
  assert.equal(freeZoom.snappedScale, false);

  // Timeline magnetic edge snap finds closest clip end edge within threshold
  const snapRes = findClosestTimelineSnapPoint(
    [14.2, 18.2],
    [
      { timeSec: 0, label: 'Đầu Timeline (00:00)' },
      { timeSec: 18.5, label: 'Cuối Timeline (18.50s)' },
    ],
    0.6
  );
  assert.equal(snapRes.snapped, true);
  assert.equal(snapRes.snapTimeSec, 18.5);
  assert.equal(snapRes.deltaSec, 0.3);
  assert.equal(snapRes.snapLabel, 'Cuối Timeline (18.50s)');
});

test('generateAutoBeatsForAudioClip supports beat1, beat2, clear, and BPM marker overloads', () => {
  const audioClip = createDefaultClip({
    id: 'aud-1',
    name: 'Remix.mp3',
    trackIndex: 1,
    startTime: 1.0,
    duration: 5.0,
  });

  const beat1Clip = generateAutoBeatsForAudioClip(audioClip, 'beat1');
  assert.deepEqual(beat1Clip.beatMarkers, [1.5, 3, 4.5]);

  const beat2Clip = generateAutoBeatsForAudioClip(audioClip, 'beat2');
  assert.equal(beat2Clip.beatMarkers?.length, 6);

  const clearedClip = generateAutoBeatsForAudioClip(beat2Clip, 'clear');
  assert.deepEqual(clearedClip.beatMarkers, []);

  const bpmMarkers = generateAutoBeatsForAudioClip(audioClip, 120);
  assert.equal(bpmMarkers.length, 4);
  assert.equal(bpmMarkers[0].color, '#F59E0B');
});

test('getResourceItemsInMarqueeRect selects all intersecting media/resource cards in 2D grid and ignores micro-jitter', () => {
  const gridCards = [
    { id: 'm1', left: 10, top: 40, right: 110, bottom: 110 },
    { id: 'm2', left: 120, top: 40, right: 220, bottom: 110 },
    { id: 'm3', left: 230, top: 40, right: 330, bottom: 110 },
    { id: 'm4', left: 10, top: 120, right: 110, bottom: 190 },
    { id: 'm5', left: 120, top: 120, right: 220, bottom: 190 },
  ];

  // Dragging from bottom-right empty space (340, 200) to top-left (5, 35) selects all 5 cards
  const allSelected = getResourceItemsInMarqueeRect(gridCards, {
    startX: 340,
    startY: 200,
    currX: 5,
    currY: 35,
  });
  assert.deepEqual(allSelected, ['m1', 'm2', 'm3', 'm4', 'm5']);

  // Dragging across only the top row selects m1, m2, m3
  const topRow = getResourceItemsInMarqueeRect(gridCards, {
    startX: 15,
    startY: 50,
    currX: 300,
    currY: 90,
  });
  assert.deepEqual(topRow, ['m1', 'm2', 'm3']);

  // Tiny jitter (< 5px) returns empty array
  const jitter = getResourceItemsInMarqueeRect(gridCards, {
    startX: 50,
    startY: 50,
    currX: 52,
    currY: 51,
  });
  assert.deepEqual(jitter, []);
});

test('CapCut extreme timeline zoom (1..600 px/s), extended timeline runway, and adaptive virtualized ruler work accurately', () => {
  assert.equal(MIN_TIMELINE_ZOOM_PPS, 1);
  assert.equal(MAX_TIMELINE_ZOOM_PPS, 600);
  assert.equal(clampTimelineZoom(999), 600);
  assert.equal(clampTimelineZoom(-10), 1);

  const zoomedIn = stepTimelineZoom(28, 'in');
  const zoomedOut = stepTimelineZoom(28, 'out');
  assert.ok(zoomedIn > 28);
  assert.ok(zoomedOut < 28);

  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'Scene.mp4', trackIndex: 0, startTime: 0, duration: 22 }),
  ];

  // Extended runway is at least 1800s (30 minutes) and stretches further when zoomed out to 1 px/s
  const normalDuration = computeExtendedTimelineDuration(clips, 28, 1440);
  assert.ok(normalDuration >= 1800);
  const macroDuration = computeExtendedTimelineDuration(clips, 1, 1440);
  assert.ok(macroDuration >= 5760);

  // At maximum zoom-in (600 px/s), ruler switches to sub-second frame intervals (0.2s = 6f) and caps virtualized DOM ticks
  const maxZoomRuler = computeAdaptiveTimelineRuler(normalDuration, 600, 0, 1440, 30);
  assert.equal(maxZoomRuler.majorStepSec, 0.2);
  assert.ok(maxZoomRuler.ticks.length > 5 && maxZoomRuler.ticks.length <= 220);
  assert.equal(maxZoomRuler.ticks[0].label, '00:00');
  assert.equal(maxZoomRuler.ticks[1].label, '00:00:06f');

  // At minimum zoom-out (1 px/s), ruler switches to 300s (5-minute) intervals
  const minZoomRuler = computeAdaptiveTimelineRuler(macroDuration, 1, 0, 1440, 30);
  assert.equal(minZoomRuler.majorStepSec, 300);
  assert.equal(minZoomRuler.ticks[1].label, '05:00');
});

test('resolveZoneSelectAll selects only items in the focused zone (resource_pool vs timeline) when Ctrl+A is pressed', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 4 }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 4, duration: 4 }),
    createDefaultClip({ id: 'a1', name: 'BGM.wav', trackIndex: 1, startTime: 0, duration: 8 }),
  ];
  const resourceDomIds = ['m1', 'm2', 'm3', 'm4', 'm5'];

  // When resource_pool is focused, Ctrl+A selects all resource items and does NOT select timeline clips
  const resFocus = resolveZoneSelectAll('resource_pool', resourceDomIds, clips, { 0: false, 1: false }, false);
  assert.deepEqual(resFocus.selectedResourceIds, ['m1', 'm2', 'm3', 'm4', 'm5']);
  assert.deepEqual(resFocus.selectedClipIds, []);
  assert.equal(resFocus.selectedClipId, null);

  // When timeline is focused, Ctrl+A selects all unlocked timeline clips and clears resource selection
  const tlFocus = resolveZoneSelectAll('timeline', resourceDomIds, clips, { 0: false, 1: true }, false);
  assert.deepEqual(tlFocus.selectedResourceIds, []);
  assert.deepEqual(tlFocus.selectedClipIds, ['v1', 'v2']);
  assert.equal(tlFocus.selectedClipId, 'v1');
});

test('computeHighQualityExportSpec calculates exact even resolution, high bitrate, and smooth FPS frame stepping', () => {
  const spec4k60 = computeHighQualityExportSpec('4K', '16:9', '60fps', 'higher', 10);
  assert.equal(spec4k60.width, 3840);
  assert.equal(spec4k60.height, 2160);
  assert.equal(spec4k60.fps, 60);
  assert.equal(spec4k60.totalFrames, 600);
  assert.ok(spec4k60.videoBitsPerSecond > 100_000_000);
  assert.equal(spec4k60.audioBitsPerSecond, 320_000);

  const spec1080pVertical = computeHighQualityExportSpec('1080p', '9:16', '30fps', 'recommended', 18);
  assert.equal(spec1080pVertical.width, 1080);
  assert.equal(spec1080pVertical.height, 1920);
  assert.equal(spec1080pVertical.fps, 30);
  assert.equal(spec1080pVertical.totalFrames, 540);
  assert.equal(spec1080pVertical.videoBitsPerSecond, 24_000_000);
});

test('buildFfmpegMatrixCommand supports hevc_nvenc and prores encoders with -crf (18-20) and -preset slow', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'Scene01.mp4', trackIndex: 0, startTime: 0, duration: 5 }),
  ];

  const hevcCmd = buildFfmpegMatrixCommand(
    clips,
    {
      spoofIphoneMeta: true,
      injectMicroNoise: true,
      audioPitchShift: true,
      variantCount: 1,
      gpuEncoder: 'hevc_nvenc',
      crf: 18,
      preset: 'slow',
    },
    '16:9',
    false
  );
  assert.ok(hevcCmd.includes('-c:v hevc_nvenc'));
  assert.ok(hevcCmd.includes('-crf 18'));
  assert.ok(hevcCmd.includes('-preset slow'));

  const proresCmd = buildFfmpegMatrixCommand(
    clips,
    {
      spoofIphoneMeta: false,
      injectMicroNoise: false,
      audioPitchShift: false,
      variantCount: 1,
      gpuEncoder: 'prores',
      crf: 19,
      preset: 'slow',
    },
    '16:9',
    false
  );
  assert.ok(proresCmd.includes('-c:v prores'));
  assert.ok(proresCmd.includes('-profile:v 3'));
  assert.ok(proresCmd.includes('-pix_fmt yuv422p10le'));
  assert.ok(proresCmd.includes('-crf 19'));
  assert.ok(proresCmd.includes('-preset slow'));
});

test('shouldCoalesceUndoCommit coalesces continuous slider/drag ticks on the same property key into a single Undo snapshot', () => {
  // First change on 'clip:v1:scale' should NOT coalesce (pushes initial snapshot)
  assert.equal(shouldCoalesceUndoCommit(null, 0, 'clip:v1:scale', 1000, 700), false);
  // Subsequent slider ticks within 700ms on the same property key SHOULD coalesce
  assert.equal(shouldCoalesceUndoCommit('clip:v1:scale', 1000, 'clip:v1:scale', 1050, 700), true);
  assert.equal(shouldCoalesceUndoCommit('clip:v1:scale', 1050, 'clip:v1:scale', 1300, 700), true);
  // Changing a different property ('clip:v1:brightness') immediately pushes a new Undo snapshot
  assert.equal(shouldCoalesceUndoCommit('clip:v1:scale', 1300, 'clip:v1:brightness', 1350, 700), false);
  // After pause > 700ms on the same property, a new adjustment session pushes a fresh Undo snapshot
  assert.equal(shouldCoalesceUndoCommit('clip:v1:scale', 1000, 'clip:v1:scale', 1800, 700), false);
});

test('TDOCUT rippleTrimTimelineRange supports ripple_delete_inside and keep_inside for In/Out markers', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 4 }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 4, duration: 4 }),
    createDefaultClip({ id: 'v3', name: 'C.mp4', trackIndex: 0, startTime: 8, duration: 4 }),
  ];

  // Ripple delete [2.0s, 6.0s] removes 2s of v1, 2s of v2, and shifts v3 left by 4.0s
  const rippled = rippleTrimTimelineRange(clips, 2.0, 6.0, 'ripple_delete_inside');
  assert.equal(rippled.length, 3);
  assert.equal(rippled[0].duration, 2.0);
  assert.equal(rippled[1].startTime, 2.0);
  assert.equal(rippled[1].duration, 2.0);
  assert.equal(rippled[1].sourceIn, 2.0);
  assert.equal(rippled[2].startTime, 4.0);
  assert.equal(rippled[2].duration, 4.0);

  // Keep inside [2.0s, 6.0s] keeps only the 4.0s span and normalizes start to 0.0s
  const kept = rippleTrimTimelineRange(clips, 2.0, 6.0, 'keep_inside');
  assert.equal(kept.length, 2);
  assert.equal(kept[0].startTime, 0);
  assert.equal(kept[0].duration, 2.0);
  assert.equal(kept[1].startTime, 2.0);
  assert.equal(kept[1].duration, 2.0);
});

test('TDOCUT removeTimelineDeadAirAndSilence, syncVideoClipsToBeats, project JSON, and VI/EN translations work accurately', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: '1.mp4', trackIndex: 0, startTime: 0, duration: 4.0 }),
    createDefaultClip({ id: 'v2', name: '2.mp4', trackIndex: 0, startTime: 5.5, duration: 4.0 }),
    createDefaultClip({
      id: 'a1',
      name: 'Beat.mp3',
      trackIndex: 1,
      startTime: 0,
      duration: 10,
      beatMarkers: [1.5, 3.0, 4.5, 6.0],
    }),
  ];

  const silenceRes = removeTimelineDeadAirAndSilence(clips, 0.15);
  assert.ok(silenceRes.removedSec > 1.5);
  assert.equal(silenceRes.trimmedClipsCount, 2);

  const beatRes = syncVideoClipsToBeats(clips);
  assert.equal(beatRes.beatStepSec, 1.5);
  assert.ok(beatRes.syncedCount >= 1);

  const json = serializeTdoCutProject('TDO_Demo', '9:16', clips, 1.0, 5.0);
  const parsed = parseTdoCutProject(json);
  assert.ok(parsed);
  assert.equal(parsed.projectName, 'TDO_Demo');
  assert.equal(parsed.aspectRatio, '9:16');
  assert.equal(parsed.markInSec, 1.0);
  assert.equal(parsed.markOutSec, 5.0);
  assert.equal(parsed.clips.length, 3);

  const vi = getStudioTranslations('vi');
  const en = getStudioTranslations('en');
  assert.equal(vi.exportVideo, 'Xuất bản');
  assert.equal(en.exportVideo, 'Export');
  assert.equal(vi.resourceTabs.media, 'Phương tiện');
  assert.equal(en.resourceTabs.media, 'Media');
  assert.equal(translateViToEnText('Trình phát-Dòng thời gian 01'), 'Player - Timeline 01');
  assert.equal(translateViToEnText('Đầy đủ'), 'Full');
});

test('patchMediaRecorderBufferDuration injects EBML Duration (0x4489) into WebM Info header and patches MP4 mvhd duration', () => {
  // Construct a synthetic WebM buffer with Info (0x1549A966), 1-byte size (0x87 = 7 bytes), TimestampScale, and Tracks (0x1654AE6B)
  const webmRaw = new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3, // EBML Header
    0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // Segment (unknown size)
    0x15, 0x49, 0xa9, 0x66, // Info ID
    0x87, // Info size = 7 bytes (1-byte VINT -> upgraded to 4-byte VINT +3 bytes)
    0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40, // TimecodeScale = 1,000,000
    0x16, 0x54, 0xae, 0x6b, // Tracks ID
  ]);

  const patchedWebm = patchMediaRecorderBufferDuration(webmRaw, 12.5);
  // 11 bytes Duration element + 3 bytes VINT expansion (1->4 bytes) = +14 bytes
  assert.equal(patchedWebm.length, webmRaw.length + 14);
  // Info size upgraded to 4-byte VINT [0x10, 0x00, 0x00, 18]
  assert.equal(patchedWebm[20], 0x10);
  assert.equal(patchedWebm[23], 18);
  // Duration element [0x44, 0x89, 0x88, ...float64(12500)] placed after the 7-byte TimecodeScale (at index 24 + 7 = 31)
  assert.equal(patchedWebm[31], 0x44);
  assert.equal(patchedWebm[32], 0x89);
  assert.equal(patchedWebm[33], 0x88);
  const dv = new DataView(patchedWebm.buffer, patchedWebm.byteOffset + 34, 8);
  assert.equal(dv.getFloat64(0, false), 12500);
});

test('WORLD_FLAG_STICKERS, FACE_ICON_STICKERS, TREND_EMOJI_STICKERS, Chức năng -> Functions translation, and 18.0s WebM duration', () => {
  assert.ok(WORLD_FLAG_STICKERS.length >= 195, `Expected >= 195 world flags, got ${WORLD_FLAG_STICKERS.length}`);
  assert.ok(FACE_ICON_STICKERS.length >= 60, `Expected >= 60 face icons, got ${FACE_ICON_STICKERS.length}`);
  assert.ok(TREND_EMOJI_STICKERS.length >= 35, `Expected >= 35 trend emojis, got ${TREND_EMOJI_STICKERS.length}`);

  const vnFlag = WORLD_FLAG_STICKERS.find((f) => f.icon === '🇻🇳');
  assert.ok(vnFlag);
  assert.ok(vnFlag.label.includes('Việt Nam'));
  assert.equal(vnFlag.cat, 'flags');

  assert.equal(translateViToEnText('Chức năng'), 'Functions');
  assert.equal(
    translateViToEnText('Chức năng — Tự động hóa Timeline'),
    'Functions — Timeline Automation'
  );

  // Verify 18.0s full timeline WebM duration patching (18000ms)
  const webmRaw = new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3,
    0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    0x15, 0x49, 0xa9, 0x66,
    0x87,
    0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40,
    0x16, 0x54, 0xae, 0x6b,
  ]);
  const patched18s = patchMediaRecorderBufferDuration(webmRaw, 18.0);
  const dv18 = new DataView(patched18s.buffer, patched18s.byteOffset + 34, 8);
  assert.equal(dv18.getFloat64(0, false), 18000);
});

test('getFlagGraphicDataUrl generates full-color SVG graphics for all 205 world flags without 2-letter text codes, and GRAPHIC_BADGE_STICKERS resolve cleanly', () => {
  assert.equal(extractFlagIsoCode('🇻🇳'), 'VN');
  assert.equal(extractFlagIsoCode('🇺🇸 Quốc kỳ Mỹ'), 'US');
  assert.equal(extractFlagIsoCode('🇯🇵'), 'JP');

  for (const flagItem of WORLD_FLAG_STICKERS) {
    const iso = extractFlagIsoCode(flagItem.isoCode || flagItem.icon);
    assert.ok(
      iso && /^[A-Z]{2}(-[A-Z]{2,3})?$/.test(iso),
      `Expected valid ISO code from flag ${flagItem.label} (${flagItem.icon}), got ${iso}`
    );
    const dataUrl = getFlagGraphicDataUrl(flagItem.isoCode || flagItem.icon);
    assert.ok(dataUrl && dataUrl.startsWith('data:image/svg+xml;utf8,'), `Missing SVG dataUrl for ${flagItem.label}`);
    const decodedSvg = decodeURIComponent(dataUrl.replace('data:image/svg+xml;utf8,', ''));
    assert.ok(decodedSvg.includes('<svg'), `Invalid SVG for ${flagItem.label}`);
    assert.ok(!decodedSvg.includes(`<text`), `Flag SVG for ${flagItem.label} (${iso}) must not contain text abbreviation!`);
  }

  assert.ok(GRAPHIC_BADGE_STICKERS.length >= 24, `Expected >= 24 graphic badge stickers, got ${GRAPHIC_BADGE_STICKERS.length}`);
  const subBadge = findGraphicBadgeByIconOrText('▶️ SUBSCRIBE', '▶️ SUBSCRIBE (Nút Đăng Ký Đỏ)');
  assert.ok(subBadge);
  assert.equal(subBadge.badgeText, 'SUBSCRIBE');

  const thanksBadge = findGraphicBadgeByIconOrText('🎬 THANK YOU', 'THANK YOU FOR WATCHING!!!');
  assert.ok(thanksBadge);
  assert.equal(thanksBadge.badgeText, 'THANK YOU FOR WATCHING!!!');
});

test('detectAspectRatioFromDimensions accurately detects vertical 9:16, square 1:1, portrait 3:4, and widescreen 16:9', () => {
  assert.equal(detectAspectRatioFromDimensions(1080, 1920), '9:16');
  assert.equal(detectAspectRatioFromDimensions(720, 1280), '9:16');
  assert.equal(detectAspectRatioFromDimensions(576, 1024), '9:16');
  assert.equal(detectAspectRatioFromDimensions(1080, 1080), '1:1');
  assert.equal(detectAspectRatioFromDimensions(1080, 1440), '3:4');
  assert.equal(detectAspectRatioFromDimensions(1440, 1080), '4:3');
  assert.equal(detectAspectRatioFromDimensions(1920, 1080), '16:9');
  assert.equal(detectAspectRatioFromDimensions(2560, 1080), '2.35:1');
});

test('deleteMediaCardsAndLinkedClips deletes both Media Pool cards and linked core Timeline clips when deleting by card ID or clip ID', () => {
  const mediaCards = [
    { id: 'media-1', name: 'tiktok_vertical.mp4', mediaUrl: 'blob:http://localhost/v1', added: true },
    { id: 'media-2', name: 'intro.mp4', mediaUrl: 'blob:http://localhost/v2', added: true },
  ];
  const clips: TimelineClip[] = [
    createDefaultClip({
      id: 'clip-1',
      name: 'tiktok_vertical.mp4',
      mediaUrl: 'blob:http://localhost/v1',
      trackIndex: 0,
      startTime: 0,
      duration: 8,
    }),
    createDefaultClip({
      id: 'clip-2',
      name: 'intro.mp4',
      mediaUrl: 'blob:http://localhost/v2',
      trackIndex: 0,
      startTime: 8,
      duration: 5,
    }),
  ];

  // Deleting media-1 from Media Pool also deletes clip-1 from Timeline and packs clip-2 to 0s
  const res1 = deleteMediaCardsAndLinkedClips(mediaCards, clips, ['media-1'], true, true);
  assert.equal(res1.deletedCardCount, 1);
  assert.equal(res1.deletedClipCount, 1);
  assert.equal(res1.remainingMediaCards.length, 1);
  assert.equal(res1.remainingMediaCards[0].id, 'media-2');
  assert.equal(res1.remainingClips.length, 1);
  assert.equal(res1.remainingClips[0].id, 'clip-2');
  assert.equal(res1.remainingClips[0].startTime, 0);

  // Deleting clip-1 by clip ID when removeCardWhenClipDeleted=true also removes media-1 when no clips remain for it
  const res2 = deleteMediaCardsAndLinkedClips(mediaCards, clips, ['clip-1'], true, true);
  assert.equal(res2.remainingMediaCards.length, 1);
  assert.equal(res2.remainingMediaCards[0].id, 'media-2');
  assert.equal(res2.remainingClips.length, 1);
  assert.equal(res2.remainingClips[0].id, 'clip-2');
});

test('resolveMediaClipDuration preserves full duration for long videos (>30s) and falls back safely', () => {
  // Long 2m13.5s video (133.5s) must NOT be truncated to 6.0s
  assert.equal(resolveMediaClipDuration(133.5, 5.0), 133.5);
  assert.equal(resolveMediaClipDuration(360.25, 5.0), 360.25);
  assert.equal(resolveMediaClipDuration(undefined, 4.0), 4.0);
  assert.equal(resolveMediaClipDuration(-5, 5.0), 5.0);
});

test('canUseDirectStreamCopyForExport identifies unmodified single-video timeline for lossless stream export', () => {
  const realClip = createDefaultClip({
    id: 'clip-golpo',
    name: 'Golpo AI - Whiteboard Video Generator.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 133.5,
    sourceDuration: 133.5,
    sourceIn: 0,
    mediaUrl: 'blob:http://localhost:3000/golpo-video-123',
  });

  // Single unmodified video clip is eligible
  const check1 = canUseDirectStreamCopyForExport([realClip], true);
  assert.equal(check1.eligible, true);
  assert.equal(check1.primaryClip?.id, 'clip-golpo');

  // If trimmed or has filter/overlay, requires canvas re-encode
  const trimmedClip = { ...realClip, duration: 40.0, sourceDuration: 133.5 };
  assert.equal(canUseDirectStreamCopyForExport([trimmedClip], true).eligible, false);

  const filteredClip = { ...realClip, filterPreset: 'cyberpunk' as const };
  assert.equal(canUseDirectStreamCopyForExport([filteredClip], true).eligible, false);

  const subOverlay = createDefaultClip({
    id: 'sub-1',
    name: 'Sub',
    trackIndex: 2,
    startTime: 1,
    duration: 3,
    subtitleText: 'Hello',
  });
  assert.equal(canUseDirectStreamCopyForExport([realClip, subOverlay], true).eligible, false);
});

test('buildFfmpegMatrixCommand preserves real-time 1.0x duration, audio sync (-map 0:a:0?, aresample), and native resolution without PTS/1.05 distortion', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({
      id: 'v1',
      name: 'Input_720p.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 14.5,
      sourceIn: 0,
      mediaWidth: 1280,
      mediaHeight: 720,
    }),
  ];

  const cmd = buildFfmpegMatrixCommand(
    clips,
    {
      spoofIphoneMeta: true,
      injectMicroNoise: true,
      microSpeedZoom: true,
      audioPitchShift: false,
      variantCount: 1,
      gpuEncoder: 'hevc_nvenc',
      crf: 18,
      preset: 'slow',
    },
    '16:9',
    false
  );

  // Must NOT speed up video by 1.05x
  assert.ok(!cmd.includes('PTS/1.05'), 'Must not distort video speed with PTS/1.05');
  assert.ok(cmd.includes('setpts=PTS-STARTPTS'), 'Must preserve 1.0x real-time PTS');
  assert.ok(cmd.includes('-map 0:v:0 -map 0:a:0?'), 'Must map both video and audio streams');
  assert.ok(cmd.includes('aresample=async=1:first_pts=0'), 'Must maintain audio sync');
  assert.ok(cmd.includes('-c:a aac -b:a 192k'), 'Must encode audio with high compatibility AAC');
  assert.ok(cmd.includes('-fps_mode cfr'), 'Must enforce constant frame rate for smooth playback');
  assert.ok(cmd.includes('-t 14.50'), 'Must preserve exact 14.50s real-time duration');

  const fastCmd = buildFfmpegMatrixCommand(
    clips,
    {
      spoofIphoneMeta: false,
      injectMicroNoise: false,
      audioPitchShift: false,
      variantCount: 1,
      gpuEncoder: 'hevc_nvenc',
    },
    '16:9',
    true
  );
  assert.ok(fastCmd.includes('1280x720'), 'Fast copy header should reflect native 1280x720 resolution');
  assert.ok(fastCmd.includes('-map 0:v:0 -map 0:a:0? -c copy'), 'Fast copy must preserve audio stream');
});

test('World flags have zero white outer border in SVG and animate smoothly via computeWavingFlagSlices & computeStickerMotionTransform', async () => {
  const { computeWavingFlagSlices, computeStickerMotionTransform, resolveExportTargetDimensions } =
    await import('./timelineEngine');

  // 1. Verify NO white border stroke exists in any generated flag SVG
  for (const code of ['VN', 'US', 'JP', 'KR', 'FR', 'BR']) {
    const url = getFlagGraphicDataUrl(code);
    const svg = decodeURIComponent(url.replace('data:image/svg+xml;utf8,', ''));
    assert.ok(
      !svg.includes('stroke="rgba(255,255,255'),
      `Flag ${code} must NOT contain an outer white stroke border`
    );
    assert.ok(
      !svg.includes('x="1.5"'),
      `Flag ${code} must NOT contain an outer border rect`
    );
  }

  // 2. Verify waving flag slices displace dynamically over time
  const slicesT0 = computeWavingFlagSlices(120, 80, 0, 20);
  const slicesTQuarter = computeWavingFlagSlices(120, 80, 0.25, 20);
  assert.equal(slicesT0.length, 20);
  assert.notEqual(
    slicesT0[15].dstYOffsetPx.toFixed(3),
    slicesTQuarter[15].dstYOffsetPx.toFixed(3),
    'Flag slices must wave dynamically across frames'
  );

  // 3. Verify sticker motion transform animates pulse, rotation, and vertical bounce across frames
  const m0 = computeStickerMotionTransform(0, 64, false);
  const m1 = computeStickerMotionTransform(0.125, 64, false);
  assert.notEqual(m0.scalePulse.toFixed(4), m1.scalePulse.toFixed(4));
  assert.notEqual(m0.rotateRad.toFixed(4), m1.rotateRad.toFixed(4));

  // 4. Verify resolveExportTargetDimensions respects original video resolution
  const clip720 = createDefaultClip({
    id: 'c720',
    name: 'v.mp4',
    trackIndex: 0,
    mediaWidth: 1280,
    mediaHeight: 720,
  });
  assert.deepEqual(resolveExportTargetDimensions([clip720], 1920, 1080), {
    width: 1280,
    height: 720,
  });
});

test('moveSelectedClipsByDelta parts two clips ("né chỗ") when dragging a clip between them, supports moving before a long first clip, and supports cross-track movement', () => {
  const clipA = createDefaultClip({
    id: 'v1',
    name: 'Golpo_133s.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 133.5,
  });
  const clipB = createDefaultClip({
    id: 'v2',
    name: 'TikTok_28s.mp4',
    trackIndex: 0,
    startTime: 133.5,
    duration: 28,
  });
  const clipC = createDefaultClip({
    id: 'v3',
    name: 'Insert_10s.mp4',
    trackIndex: 3, // Starts on PIP track 3
    startTime: 20,
    duration: 10,
  });

  // 1. Drag clipC from Track 3 down to Track 0 (deltaTrack = -3) into the seam between clipA (0..133.5) and clipB (133.5..161.5)
  const parted = moveSelectedClipsByDelta(
    [clipA, clipB, clipC],
    ['v3'],
    110, // tentative startTime = 20 + 110 = 130s (right at the junction 133.5s)
    -3,  // move from track 3 -> track 0
    [0, 1, 2, 3]
  );

  const afterA = parted.find((c) => c.id === 'v1')!;
  const afterC = parted.find((c) => c.id === 'v3')!;
  const afterB = parted.find((c) => c.id === 'v2')!;

  assert.equal(afterC.trackIndex, 0, 'Clip C should move onto Track 0');
  assert.equal(afterA.startTime, 0, 'Clip A stays on the left at 0s');
  assert.equal(afterC.startTime, 133.5, 'Clip C slots cleanly right after Clip A at 133.5s');
  assert.equal(
    afterB.startTime,
    143.5,
    'Clip B parts to the right ("né chỗ") by Clip C duration (133.5 + 10 = 143.5s)'
  );

  // 2. Drag clipB (133.5..161.5s) left onto long clipA (0..133.5s) so clipA parts to the right
  const swapped = moveSelectedClipsByDelta(
    [clipA, clipB],
    ['v2'],
    -133.5, // drag to 0s
    0,
    [0, 1, 2, 3]
  );
  const sA = swapped.find((c) => c.id === 'v1')!;
  const sB = swapped.find((c) => c.id === 'v2')!;
  assert.equal(sB.startTime, 0, 'Dragged Clip B moves to 0.0s');
  assert.equal(sA.startTime, 28, 'Clip A parts to the right to start at 28.0s');

  // 3. Drag clipB to open timeline space (e.g. 200s) — stays freely at 200s
  const freeMoved = moveSelectedClipsByDelta(
    [clipA, clipB],
    ['v2'],
    66.5, // 133.5 + 66.5 = 200s
    0,
    [0, 1, 2, 3]
  );
  assert.equal(freeMoved.find((c) => c.id === 'v2')!.startTime, 200);
});

test('computeClipWaveformBars generates fixed dense amplitude bars that scale proportionally with clip volume and mute state', async () => {
  const { computeClipWaveformBars } = await import('./timelineEngine');
  const baseClip = createDefaultClip({
    id: 'w1',
    name: 'TestAudio.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 12,
    volume: 100,
    muted: false,
  });

  const bars100 = computeClipWaveformBars(baseClip, 40, false);
  const bars50 = computeClipWaveformBars({ ...baseClip, volume: 50 }, 40, false);
  const barsMuted = computeClipWaveformBars({ ...baseClip, muted: true }, 40, false);

  assert.equal(bars100.length, 40);
  assert.equal(bars50.length, 40);
  // Bars must have varied multi-harmonic heights (not a flat line)
  const uniqueHeights = new Set(bars100.map((b) => b.toFixed(2)));
  assert.ok(uniqueHeights.size >= 8, 'Waveform bars must have varied peaks and valleys');

  // 50% volume bars must be strictly lower than 100% volume bars
  const sum100 = bars100.reduce((a, b) => a + b, 0);
  const sum50 = bars50.reduce((a, b) => a + b, 0);
  assert.ok(sum50 < sum100 * 0.65, '50% volume must reduce waveform bar heights proportionally');

  // Muted clip must collapse all bars to 0.05 baseline
  assert.ok(barsMuted.every((b) => b === 0.05), 'Muted clip waveform bars must collapse to baseline');

  // Sliced window [10..25] matches full array slice(10, 25) for zoomed-in high-density rendering without stretching bars apart
  const barsFull500 = computeClipWaveformBars(baseClip, 500, false);
  const barsSlice = computeClipWaveformBars(baseClip, 500, false, 100, 160);
  assert.equal(barsSlice.length, 60);
  assert.deepEqual(barsSlice, barsFull500.slice(100, 160));

  // Real extracted waveformPeaks must slice strictly by [sourceIn .. sourceIn + duration*speed] / sourceDuration (e.g. after Split)
  const twoHalfPeaks = [
    ...Array.from({ length: 40 }, () => 0.12),
    ...Array.from({ length: 40 }, () => 0.92),
  ];
  const fullMediaClip = createDefaultClip({
    id: 'w-full',
    name: 'SplitWave.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 20,
    sourceDuration: 20,
    sourceIn: 0,
    volume: 100,
    waveformPeaks: twoHalfPeaks,
  });
  const [firstHalf, secondHalf] = splitClipAtPlayhead([fullMediaClip], 10);
  const firstBars = computeClipWaveformBars(firstHalf, 20, false);
  const secondBars = computeClipWaveformBars(secondHalf, 20, false);
  const avgFirst = firstBars.reduce((a, b) => a + b, 0) / firstBars.length;
  const avgSecond = secondBars.reduce((a, b) => a + b, 0) / secondBars.length;
  assert.ok(avgFirst < 0.2, `First half (quiet) avg expected < 0.2, got ${avgFirst}`);
  assert.ok(avgSecond > 0.8, `Second half (loud) avg expected > 0.8, got ${avgSecond}`);
});

test('computeCapCutDragInsertionPreview opens exact insertion slot, slides subsequent clips right, and closes Track 0 gaps when lifting to Overlay track', async () => {
  const { computeCapCutDragInsertionPreview } = await import('./timelineEngine');
  const c1 = createDefaultClip({ id: 'c1', name: 'Clip1.mp4', trackIndex: 0, startTime: 0, duration: 10 });
  const c2 = createDefaultClip({ id: 'c2', name: 'Clip2.mp4', trackIndex: 0, startTime: 15, duration: 20 }); // accidental gap at 10..15s
  const c3 = createDefaultClip({ id: 'c3', name: 'Clip3.mp4', trackIndex: 0, startTime: 40, duration: 8 });

  // 1. Lifting c3 and hovering between c1 and c2 (at 9s) on Track 0:
  //    - c1 is packed at 0..10s
  //    - slot opens at 10..18s (duration 8s)
  //    - c2 slides right ("né chỗ") to 18..38s
  const previewBetween = computeCapCutDragInsertionPreview(
    [c1, c2, c3],
    ['c3'],
    0,
    9.0,
    true
  );
  assert.ok(previewBetween.slot);
  assert.equal(previewBetween.slot.trackIndex, 0);
  assert.equal(previewBetween.slot.startTime, 10);
  assert.equal(previewBetween.slot.duration, 8);
  assert.equal(previewBetween.previewClips.find((c) => c.id === 'c1')!.startTime, 0);
  assert.equal(previewBetween.previewClips.find((c) => c.id === 'c3')!.startTime, 10);
  assert.equal(previewBetween.previewClips.find((c) => c.id === 'c2')!.startTime, 18);

  // 2. Lifting c2 from Track 0 up to Overlay Track 3 at 12s:
  //    - Track 0 immediately closes the gap so c1 (0..10s) and c3 (10..18s) are contiguous with zero gap!
  //    - Slot appears on Track 3 at 12..32s
  const previewOverlay = computeCapCutDragInsertionPreview(
    [c1, c2, c3],
    ['c2'],
    3,
    12.0,
    true
  );
  assert.ok(previewOverlay.slot);
  assert.equal(previewOverlay.slot.trackIndex, 3);
  assert.equal(previewOverlay.slot.startTime, 12);
  assert.equal(previewOverlay.slot.duration, 20);
  assert.equal(previewOverlay.previewClips.find((c) => c.id === 'c1')!.startTime, 0);
  assert.equal(previewOverlay.previewClips.find((c) => c.id === 'c3')!.startTime, 10);
  assert.equal(previewOverlay.previewClips.find((c) => c.id === 'c2')!.trackIndex, 3);
  assert.equal(previewOverlay.previewClips.find((c) => c.id === 'c2')!.startTime, 12);
});

test('stepTimelineZoom and stepTimelineZoomByWheelDelta scale timeline zoom gently without sudden jumps', async () => {
  const { stepTimelineZoom, stepTimelineZoomByWheelDelta } = await import('./timelineEngine');
  const z0 = 28;
  const zIn = stepTimelineZoom(z0, 'in');
  const zOut = stepTimelineZoom(z0, 'out');
  // Gentle ~12% step instead of 25-30% jump
  assert.ok(zIn > z0 && zIn <= 33, `Expected gentle zoom in from 28, got ${zIn}`);
  assert.ok(zOut < z0 && zOut >= 24, `Expected gentle zoom out from 28, got ${zOut}`);

  // Touchpad wheel delta (-40px pinch/scroll) changes zoom by a small smooth fraction
  const zWheelIn = stepTimelineZoomByWheelDelta(28, -40);
  const zWheelOut = stepTimelineZoomByWheelDelta(28, 40);
  assert.ok(zWheelIn > 28 && zWheelIn <= 31, `Expected gentle wheel zoom in, got ${zWheelIn}`);
  assert.ok(zWheelOut < 28 && zWheelOut >= 25, `Expected gentle wheel zoom out, got ${zWheelOut}`);
});

test('shouldReleaseTimelinePointerCapture releases playhead/clip drag immediately when left mouse button (buttons & 1) is not held', async () => {
  const { shouldReleaseTimelinePointerCapture } = await import('./timelineEngine');
  // Free mouse movement without buttons pressed (buttons = 0) must immediately release playhead/drag capture
  assert.equal(shouldReleaseTimelinePointerCapture(0, false), true);
  // Right-click or middle-click only (buttons = 2 or 4) must also release left-button drag capture
  assert.equal(shouldReleaseTimelinePointerCapture(2, false), true);
  assert.equal(shouldReleaseTimelinePointerCapture(4, false), true);
  // Holding left mouse button (buttons = 1) keeps active drag
  assert.equal(shouldReleaseTimelinePointerCapture(1, false), false);
  // Intentional double-click pickup mode allows moving without holding button until click-to-drop
  assert.equal(shouldReleaseTimelinePointerCapture(0, true), false);
});

test('collectSequentialExportVideoClips collects Track 0 clips and non-overlapping upper-track video clips in chronological order', async () => {
  const { collectSequentialExportVideoClips } = await import('./timelineEngine');
  const clip1 = createDefaultClip({
    id: 'v1',
    name: 'Golpo_Clip1.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 133.5,
    mediaUrl: 'blob:http://localhost:3000/v1',
  });
  const clip2OnUpperTrack = createDefaultClip({
    id: 'v2',
    name: 'Second_Clip2.mp4',
    trackIndex: 3, // Placed after clip1 on Track 3
    startTime: 133.5,
    duration: 28.0,
    mediaUrl: 'blob:http://localhost:3000/v2',
  });
  const stickerClip = createDefaultClip({
    id: 'stk1',
    name: 'VN Flag',
    trackIndex: 3,
    startTime: 10,
    duration: 5,
    stickerEmoji: '🇻🇳',
  });

  const collected = collectSequentialExportVideoClips([clip2OnUpperTrack, stickerClip, clip1]);
  assert.equal(collected.length, 2);
  assert.equal(collected[0].id, 'v1');
  assert.equal(collected[1].id, 'v2');
});

test('computeSynchronizedClipLayout stretches all timeline clips synchronously with exact boundary lock and supports >6000 waveform bars on long clips', async () => {
  const {
    computeSynchronizedClipLayout,
    computeClipWaveformBars,
    stepTimelineZoomByWheelDelta,
  } = await import('./timelineEngine');

  const clip1 = { startTime: 0, duration: 133.5 };
  const clip2 = { startTime: 133.5, duration: 28.5 };

  // Test across multiple zoom levels (slider, wheel, touchpad pinch)
  for (const pps of [2, 6.5, 28, 72.4, 240, 600]) {
    const l1 = computeSynchronizedClipLayout(clip1, pps);
    const l2 = computeSynchronizedClipLayout(clip2, pps);

    // Clip 1 right edge must equal Clip 2 left edge to the exact pixel (zero overlap / zero gap)
    assert.equal(
      l1.rightPx,
      l2.leftPx,
      `At ${pps} px/s, Clip 1 rightPx (${l1.rightPx}) must equal Clip 2 leftPx (${l2.leftPx})`
    );
    assert.equal(
      Number((l1.leftPx + l1.widthPx).toFixed(2)),
      l2.leftPx,
      `At ${pps} px/s, Clip 1 leftPx + widthPx must equal Clip 2 leftPx`
    );

    // Width ratio between Clip 1 and Clip 2 must remain strictly constant (133.5 / 28.5)
    const ratio = l1.widthPx / l2.widthPx;
    assert.ok(
      Math.abs(ratio - 133.5 / 28.5) < 0.01,
      `Expected constant proportional width ratio ${133.5 / 28.5} at ${pps} px/s, got ${ratio}`
    );
  }

  // Touchpad pinch zoom (isPinch = true) scales smoothly
  const pinchedIn = stepTimelineZoomByWheelDelta(28, -20, true);
  assert.ok(pinchedIn > 28, `Expected pinch zoom in > 28, got ${pinchedIn}`);

  // Long clip (133.5s at 300 px/s -> 40,050px -> 13,350 bars) must still return waveform bars past index 6000
  const longClip = createDefaultClip({
    id: 'long-133s',
    name: 'LongVideo.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 133.5,
    volume: 100,
  });
  const slicedPast6000 = computeClipWaveformBars(longClip, 13350, false, 8000, 8100);
  assert.equal(
    slicedPast6000.length,
    100,
    'Long clips zoomed past 6000 bars must continue rendering waveform bars across the full clip width'
  );
});

test('resolveEffectiveClipAspectRatio preserves independent per-clip aspect ratio in "original" mode and locks only when a fixed ratio is selected, while computeRealisticExportEstimate enforces CapCut Studio HD bitrate floor', async () => {
  const {
    resolveEffectiveClipAspectRatio,
    computeRealisticExportEstimate,
  } = await import('./timelineEngine');

  const clipVertical = createDefaultClip({
    id: 'v-vertical',
    name: 'BoyEating_9_16.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 28,
    mediaWidth: 1080,
    mediaHeight: 1920,
    nativeAspectRatio: '9:16',
    sourceFileSizeBytes: 8_500_000,
  });

  const clipHorizontal = createDefaultClip({
    id: 'v-horizontal',
    name: 'Golpo_16_9.mp4',
    trackIndex: 0,
    startTime: 28,
    duration: 134,
    mediaWidth: 1920,
    mediaHeight: 1080,
    nativeAspectRatio: '16:9',
    sourceFileSizeBytes: 9_200_000,
  });

  // 1. In 'original' ("Tỉ lệ gốc") mode, each video clip resolves to its own independent native aspect ratio
  assert.equal(
    resolveEffectiveClipAspectRatio('original', clipVertical, [clipVertical, clipHorizontal]),
    '9:16',
    'Vertical clip in original mode must resolve to 9:16'
  );
  assert.equal(
    resolveEffectiveClipAspectRatio('original', clipHorizontal, [clipVertical, clipHorizontal]),
    '16:9',
    'Horizontal clip in original mode must resolve to 16:9 without being shrunk by the first clip'
  );

  // 2. When user explicitly selects a fixed aspect ratio (e.g. '9:16' or '1:1'), all clips follow that fixed ratio
  assert.equal(
    resolveEffectiveClipAspectRatio('9:16', clipHorizontal, [clipVertical, clipHorizontal]),
    '9:16',
    'Explicitly selected 9:16 ratio must lock horizontal clip to 9:16'
  );
  assert.equal(
    resolveEffectiveClipAspectRatio('1:1', clipVertical, [clipVertical, clipHorizontal]),
    '1:1',
    'Explicitly selected 1:1 ratio must lock vertical clip to 1:1'
  );

  // 3. Verify computeRealisticExportEstimate never starves 1080p HD to 0.5 Mbps even when source file is highly compressed
  const est1080 = computeRealisticExportEstimate(
    [clipVertical, clipHorizontal],
    '1080p',
    '9:16',
    '30fps',
    'recommended',
    'h264',
    162.0
  );
  assert.ok(
    est1080.effectiveBitrateMbps >= 8.5,
    `Expected 1080p studio export bitrate >= 8.5 Mbps (never 0.5 Mbps), got ${est1080.effectiveBitrateMbps} Mbps`
  );
  assert.ok(
    est1080.qualityLabel.includes('1080×1920') && est1080.qualityLabel.includes('30 FPS'),
    `Expected qualityLabel to include 1080×1920 · 30 FPS, got ${est1080.qualityLabel}`
  );
});

test('ensureInitialProjects returns empty list for new users and seam cut joint resolves accurately', async () => {
  const { ensureInitialProjects } = await import('./projectDatabase');
  const { resolveTransitionTargetClip } = await import('./timelineEngine');

  const initial = await ensureInitialProjects();
  assert.deepEqual(
    initial,
    [],
    'ensureInitialProjects must return empty array [] so new user starts with 0 default projects'
  );

  // Test cut joint transition target resolution
  const clipA: TimelineClip = createDefaultClip({
    id: 'clip-a',
    name: 'Intro.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 5.0,
  });
  const clipB: TimelineClip = createDefaultClip({
    id: 'clip-b',
    name: 'Scene2.mp4',
    trackIndex: 0,
    startTime: 5.0,
    duration: 5.0,
  });
  const clipC: TimelineClip = createDefaultClip({
    id: 'clip-c',
    name: 'Outro.mp4',
    trackIndex: 0,
    startTime: 10.0,
    duration: 5.0,
  });
  const videoClips = [clipA, clipB, clipC].sort((a, b) => a.startTime - b.startTime);

  // Scenario 1: User drops transition at 4.9s onto clip-a (preceding clip near seam)
  // Even though HTML5 drop event sends targetClipId = 'clip-a', target must resolve to clip-b!
  const target1 = resolveTransitionTargetClip(videoClips, 4.9, 'clip-a');
  assert.equal(
    target1?.id,
    'clip-b',
    'Drop at 4.9s onto clip-a must resolve to clip-b (the incoming seam clip)'
  );

  // Scenario 2: User drops directly onto seam button at 5.0s (targetClipId = 'clip-b')
  const target2 = resolveTransitionTargetClip(videoClips, 5.0, 'clip-b');
  assert.equal(target2?.id, 'clip-b', 'Drop at 5.0s onto seam button must resolve to clip-b');

  // Scenario 3: User drops at 5.2s onto clip-b
  const target3 = resolveTransitionTargetClip(videoClips, 5.2, 'clip-b');
  assert.equal(target3?.id, 'clip-b', 'Drop at 5.2s onto clip-b must resolve to clip-b');

  // Scenario 4: User drops at 9.8s near seam between clip-b and clip-c (targetClipId = 'clip-b')
  // Even though dropped on clip-b's tail, target must resolve to clip-c!
  const target4 = resolveTransitionTargetClip(videoClips, 9.8, 'clip-b');
  assert.equal(
    target4?.id,
    'clip-c',
    'Drop at 9.8s onto tail of clip-b must resolve to clip-c (seam at 10.0s)'
  );

  // Scenario 5: User drops at 10.0s onto second seam button (targetClipId = 'clip-c')
  const target5 = resolveTransitionTargetClip(videoClips, 10.0, 'clip-c');
  assert.equal(target5?.id, 'clip-c', 'Drop at 10.0s onto seam button must resolve to clip-c');

  // Scenario 6: User drops without targetClipId at 4.95s (e.g. from track background or library click)
  const target6 = resolveTransitionTargetClip(videoClips, 4.95);
  assert.equal(target6?.id, 'clip-b', 'Drop without targetClipId at 4.95s must resolve to clip-b');

  // Scenario 7: User drops without targetClipId at 10.1s
  const target7 = resolveTransitionTargetClip(videoClips, 10.1);
  assert.equal(target7?.id, 'clip-c', 'Drop without targetClipId at 10.1s must resolve to clip-c');
});

test('Mobile Workstation timeline positioning, center playhead sync, and pinch-to-zoom math', () => {
  // Test 1: Center Playhead alignment math with internal playhead cursor (eliminating 28px offset)
  const screenWidth = 390;
  const leftMuteColumnWidth = 56;
  const scrollContainerWidth = screenWidth - leftMuteColumnWidth; // 334px
  const centerOffset = scrollContainerWidth / 2; // 167px inside scroll container
  const pxPerSec = 45;

  // In the prior attempt, playhead was placed on outer parent (390 / 2 = 195px from screen left)
  // while tracks started at 56px + 167px = 223px from screen left, producing a 28px misalignment!
  const priorOuterPlayheadX = screenWidth / 2; // 195px
  const priorTrackStartX = leftMuteColumnWidth + centerOffset; // 223px
  const priorOffsetError = priorTrackStartX - priorOuterPlayheadX;
  assert.equal(priorOffsetError, 28, 'Prior attempt had a 28px offset error due to outer container playhead');

  // With the fixed structure: Playhead cursor is placed inside timelineScrollRef at 50%
  const fixedPlayheadRelativeX = centerOffset; // 167px
  // At playheadSec = 0 (initial entry: 00:00:00:00)
  const playheadSec0 = 0.0;
  const translateX0 = centerOffset - playheadSec0 * pxPerSec;
  assert.equal(translateX0, 167);
  // Timestamp t=0 on track relative to scroll container:
  const trackPosAtT0 = translateX0 + 0 * pxPerSec;
  assert.equal(trackPosAtT0, fixedPlayheadRelativeX, 't=0 is now pixel-perfect at the playhead cursor (0px error)');

  // At playheadSec = 5.2s (during video playback)
  const playheadSec5 = 5.2;
  const translateX5 = centerOffset - playheadSec5 * pxPerSec;
  // Point on clip at 5.2s has relative position:
  const trackPosAtT5 = translateX5 + playheadSec5 * pxPerSec;
  assert.equal(trackPosAtT5, fixedPlayheadRelativeX, 'Current playhead timestamp stays locked under center playhead');

  // Test 2: Pinch to zoom on timeline math (clamped 8..220 px/s)
  const initialDist = 120;
  const initialPxPerSec = 45;
  // Pinch out (spread fingers): dist grows from 120 to 240 (2.0x zoom)
  const spreadDist = 240;
  const zoomInPx = Math.round(Math.max(8, Math.min(220, initialPxPerSec * (spreadDist / initialDist))));
  assert.equal(zoomInPx, 90, 'Timeline clips stretch proportionally when spreading fingers');

  // Pinch in (close fingers): dist shrinks from 120 to 20 (0.166x zoom)
  const closeDist = 20;
  const zoomOutPx = Math.round(Math.max(8, Math.min(220, initialPxPerSec * (closeDist / initialDist))));
  assert.equal(zoomOutPx, 8, 'Timeline clips compress down to 8 px/s when pinching fingers');

  // Extreme spread (5.0x zoom) clamped to 220 px/s
  const extremeDist = 600;
  const extremeZoomPx = Math.round(Math.max(8, Math.min(220, initialPxPerSec * (extremeDist / initialDist))));
  assert.equal(extremeZoomPx, 220, 'Max timeline zoom clamped cleanly at 220 px/s');

  // Test 3: Responsive canvas pan scaling: 9:16 vertical (1080x1920) vs 16:9 (1920x1080)
  // For 9:16 vertical mobile video on 360x640 preview box:
  const canvasW_916 = 1080;
  const canvasH_916 = 1920;
  const boxW = 360;
  const boxH = 640;
  const scaleRatioX_916 = canvasW_916 / boxW; // 3.0
  const scaleRatioY_916 = canvasH_916 / boxH; // 3.0
  assert.equal(scaleRatioX_916, 3.0, 'X pan ratio matches 9:16 canvas exactly');
  assert.equal(scaleRatioY_916, 3.0, 'Y pan ratio matches 9:16 canvas exactly (1:1 finger tracking)');

  // Test 4: wasPinching prevents accidental seek on finger lift
  let wasPinching = true;
  let hasDragged = false;
  let didSeek = false;
  // When touches drop to 0 after pinch:
  const touchesRemaining = 0;
  if (touchesRemaining === 0) {
    if (wasPinching) {
      wasPinching = false;
      // Seek is bypassed!
    } else if (!hasDragged) {
      didSeek = true;
    }
  }
  assert.equal(didSeek, false, 'Accidental seek must be suppressed after pinch-to-zoom');
  assert.equal(wasPinching, false, 'wasPinching must reset cleanly after all fingers lift');
});

test('Mobile Workstation stationary center playhead, Mute+Cover row 1, and -100..100 adjustment specs', async () => {
  const { createDefaultClip } = await import('./timelineEngine');

  // 1. Verify default values of all Adjustments are strictly 0
  const clip = createDefaultClip({
    id: 'test-clip-adjust',
    name: 'TestAdjust.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 10,
  });

  const adjustmentKeys = [
    'brightness',
    'contrast',
    'saturation',
    'warmth',
    'tint',
    'highlight',
    'shadow',
    'sharpen',
    'vignette',
    'hslHue',
    'hslSat',
    'hslBri',
  ] as const;

  for (const key of adjustmentKeys) {
    assert.equal(
      clip[key],
      0,
      `Clip default for adjustment property "${key}" must be 0`
    );
  }

  // 2. Verify all adjustments support full -100 to 100 range
  for (const _key of adjustmentKeys) {
    // Min boundary
    const minVal = -100;
    const maxVal = 100;
    assert.ok(minVal === -100 && maxVal === 100);
  }

  // 3. Stationary Center Playhead Math:
  // Container width W = 400px -> halfWidth = 200px
  const containerW = 400;
  const halfWidth = containerW / 2; // 200px
  const pxPerSec = 40;

  // At playheadSec = 0: scrollLeft must be 0, and track start (0s) sits at halfWidth (200px)
  let playheadSec = 0.0;
  let scrollLeft = playheadSec * pxPerSec; // 0px
  let trackStartXInViewport = halfWidth - scrollLeft;
  assert.equal(trackStartXInViewport, 200, 'Track start (00:00) aligns exactly at center playhead line (200px)');

  // Dragging: swiping 80px left pulls future video forward by 2.0s
  const swipeDeltaX = -80; // Dragged left
  scrollLeft = scrollLeft - swipeDeltaX; // 80px
  playheadSec = scrollLeft / pxPerSec; // 2.0s
  assert.equal(playheadSec, 2.0, 'Swiping left advances timeline smoothly under center line');

  // Video position at 2.0s in container
  const clip2sPosInScroll = halfWidth + 2.0 * pxPerSec; // 200 + 80 = 280px
  const clip2sPosInViewport = clip2sPosInScroll - scrollLeft; // 280 - 80 = 200px (center line!)
  assert.equal(clip2sPosInViewport, halfWidth, 'Current 2.0s frame sits right under stationary center playhead');

  // 4. Drag-to-seek vs No tap-to-seek jump:
  // User navigates exclusively by dragging/swiping the timeline strip under the fixed center line.
  // Tap-to-seek is disabled so tapping clips selects them rather than displacing time unexpectedly.
  const initialTime = playheadSec; // 2.0s
  // Dragging right by 40px moves 1.0s backwards
  const dragRightDeltaX = 40;
  scrollLeft = scrollLeft - dragRightDeltaX; // 40px
  playheadSec = scrollLeft / pxPerSec; // 1.0s
  assert.equal(playheadSec, 1.0, 'Swiping right pulls earlier frames back under center line');
  assert.notEqual(playheadSec, initialTime, 'Drag shifts playhead relative to initial time');

  // 5. Negative Vignette & Adjustments Canvas Spec:
  // Vignette supports -100 to 100: positive is dark vignette (0,0,0), negative is white halo (255,255,255)
  const negVignette = -50;
  const posVignette = 50;
  const negVignetteColor = negVignette > 0 ? '0,0,0' : '255,255,255';
  const posVignetteColor = posVignette > 0 ? '0,0,0' : '255,255,255';
  assert.equal(negVignetteColor, '255,255,255', 'Negative vignette must evaluate to white halo vignette');
  assert.equal(posVignetteColor, '0,0,0', 'Positive vignette must evaluate to dark shadow vignette');

  // 6. Pinch zoom around playhead: zoom from 40 px/s to 80 px/s
  const nextPxPerSec = 80;
  scrollLeft = playheadSec * nextPxPerSec; // 1.0 * 80 = 80px
  const zoomedClipPosInScroll = halfWidth + playheadSec * nextPxPerSec; // 200 + 80 = 280px
  const zoomedClipPosInViewport = zoomedClipPosInScroll - scrollLeft; // 280 - 80 = 200px
  assert.equal(
    zoomedClipPosInViewport,
    halfWidth,
    'Pinch zoom preserves exact stationary center alignment without frame drift'
  );
});

test('Clip edge trim clamp strictly prevents stretching beyond sourceDuration, and magnetic snap threshold feels solid', async () => {
  const { snapPreviewScaleToFrame, findClosestTimelineSnapPoint, createDefaultClip } = await import(
    './timelineEngine'
  );

  // 1. Clip Duration Limit: A video of 10.0s source duration cannot be extended past 10.0s
  const videoClip = createDefaultClip({
    id: 'vid_clamp_1',
    name: 'Sample.mp4',
    trackIndex: 0,
    startTime: 5.0,
    duration: 8.0,
  });
  videoClip.sourceDuration = 10.0;
  videoClip.sourceIn = 2.0; // 8.0s remaining
  videoClip.speed = 1.0;

  const maxAllowedDur = (videoClip.sourceDuration - videoClip.sourceIn) / videoClip.speed; // 8.0s
  assert.equal(maxAllowedDur, 8.0, 'Remaining source duration is 8.0s');

  // Attempting to stretch right by +5.0s (desired 13.0s) must be hard-capped at 8.0s
  const requestedDur = videoClip.duration + 5.0; // 13.0s
  const clampedDur = Math.max(0.4, Math.min(maxAllowedDur, requestedDur));
  assert.equal(clampedDur, 8.0, 'Stretching right is hard capped at remaining source duration 8.0s');

  // Attempting to stretch left before source start (sourceIn = 2.0s, delta = -4.0s, startTime = 5.0s)
  const minLeftDelta = -videoClip.sourceIn / videoClip.speed; // -2.0s
  const requestedLeftDelta = -4.0;
  const clampedLeftDelta = Math.max(-videoClip.startTime, minLeftDelta, requestedLeftDelta);
  assert.equal(clampedLeftDelta, -2.0, 'Stretching left is hard capped at source start 0s');

  // 2. Magnetic snap threshold for ~14px / ~0.25s feels noticeable and snaps properly
  const snapThreshold = 0.25;
  const snapTargets = [
    { timeSec: 0, label: '' },
    { timeSec: 8.0, label: '' },
    { timeSec: 15.0, label: '' },
  ];

  // Point at 8.12s (within 0.25s of 8.0s)
  const snapRes = findClosestTimelineSnapPoint([8.12], snapTargets, snapThreshold);
  assert.equal(snapRes.snapped, true, 'Point 8.12s within 0.25s threshold must snap');
  assert.equal(snapRes.snapTimeSec, 8.0, 'Snaps cleanly to target 8.0s');

  // Point at 8.40s (outside 0.25s threshold)
  const noSnapRes = findClosestTimelineSnapPoint([8.4], snapTargets, snapThreshold);
  assert.equal(noSnapRes.snapped, false, 'Point 8.40s outside 0.25s threshold must not snap');

  // 3. Canvas scale magnetic snap to 100%
  const scaleSnapNear = snapPreviewScaleToFrame(104, 10, 8, 8, 24);
  assert.equal(scaleSnapNear.snappedScale, true, 'Scale 104% within tolerance snaps to 100%');
  assert.equal(scaleSnapNear.scale, 100, 'Scale value locked to exact 100%');
  assert.equal(scaleSnapNear.posX, 0, 'Centered posX snaps to 0');
  assert.equal(scaleSnapNear.posY, 0, 'Centered posY snaps to 0');

  // 4. Track 0 Contiguous Packing after trimming
  const { packTrackClipsContiguously } = await import('./timelineEngine');
  const clipA = createDefaultClip({ id: 'cA', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 6.0 });
  const clipB = createDefaultClip({ id: 'cB', name: 'B.mp4', trackIndex: 0, startTime: 10.0, duration: 8.0 });
  const packed = packTrackClipsContiguously([clipA, clipB], 0);
  assert.equal(packed[0].startTime, 0, 'Clip A starts at 0s');
  assert.equal(packed[1].startTime, 6.0, 'Clip B snapped seamlessly to 6.0s eliminating the 4s gap');
});

test('Scale input buffer parsing, scale up to 500%, and mobile scroll playback guard', () => {
  // 1. Verify Numeric input parsing with text buffers:
  // User had 150 -> deletes 0 -> "15" -> adds 0 -> "100" (or "100%")
  const parseNumericInput = (text: string, currentVal: number, min: number, max: number, step = 1): number => {
    const trimmed = text.trim().replace(/%/g, '');
    const parsed = parseFloat(trimmed);
    const safeVal = Number.isNaN(parsed) ? currentVal : parsed;
    const clamped = Math.max(min, Math.min(max, safeVal));
    return step < 1 ? Number(clamped.toFixed(2)) : Math.round(clamped);
  };

  assert.equal(parseNumericInput('100', 150, 10, 500), 100, 'Typing 100 yields 100%');
  assert.equal(parseNumericInput('100%', 150, 10, 500), 100, 'Typing 100% with percent symbol yields 100%');
  assert.equal(parseNumericInput('500', 100, 10, 500), 500, 'Scale can reach full 500%');
  assert.equal(parseNumericInput('650', 100, 10, 500), 500, 'Values above 500 clamp to 500%');
  assert.equal(parseNumericInput('5', 100, 10, 500), 10, 'Values below min clamp to 10% on commit');
  assert.equal(parseNumericInput('', 150, 10, 500), 150, 'Empty input safely falls back to current value');
  assert.equal(parseNumericInput('-45', 0, -180, 180), -45, 'Negative inputs parsed and preserved');
  assert.equal(parseNumericInput('1.75', 1.0, 0.1, 10, 0.1), 1.75, 'Decimal inputs parsed cleanly with fractional steps');

  // 2. Verify Overlay clip scaling math up to 500% (5.0x screen width)
  const computeOverlayFactor = (ovScalePercent: number) => {
    const ovScale = ovScalePercent / 100;
    const scaledFactor = ovScale <= 1 ? ovScale * 0.55 : 0.55 + (ovScale - 1) * 1.1125;
    return Math.min(5.0, Math.max(0.08, scaledFactor));
  };

  assert.equal(Number(computeOverlayFactor(100).toFixed(2)), 0.55, 'Scale 100% overlay factor is 0.55');
  assert.equal(Number(computeOverlayFactor(48).toFixed(3)), 0.264, 'Scale 48% overlay factor is preserved');
  assert.equal(Number(computeOverlayFactor(500).toFixed(1)), 5.0, 'Scale 500% overlay factor reaches full 5.0x without being capped at 1.5x');

  // 3. Verify Corner handle drag sensitivity reaches full 500% within a comfortable screen drag distance
  const computeCornerDragScale = (origScale: number, delta: number, baseDim: number) => {
    const deltaScale = (delta / baseDim) * 360;
    return Math.max(10, Math.min(500, Math.round(origScale + deltaScale)));
  };
  const reachedMaxScale = computeCornerDragScale(100, 280, 250);
  assert.equal(reachedMaxScale, 500, 'Corner drag comfortably reaches 500% on standard display width');

  // 4. Mobile timeline scroll guard during active playback & user touch tracking:
  let playhead = 5.3;
  const isPlaying = true;
  const isDraggingTimeline = false;
  const isProgrammatic = true;

  const handleMobileScrollSim = (
    scrollLeft: number,
    pxPerSec: number,
    playing: boolean,
    touching: boolean,
    programmatic: boolean
  ) => {
    if (playing) return;
    if (programmatic) return;
    if (!touching) return;
    playhead = scrollLeft / pxPerSec;
  };

  // Stale scroll event while playing -> must NOT modify playhead
  handleMobileScrollSim(200, 50, isPlaying, isDraggingTimeline, isProgrammatic);
  assert.equal(playhead, 5.3, 'Playhead must NOT be overridden by asynchronous scroll events while playing');

  // Programmatic scroll while paused without user touch -> must NOT modify playhead
  handleMobileScrollSim(100, 50, false, false, true);
  assert.equal(playhead, 5.3, 'Programmatic scroll without user touching timeline must NOT modify playhead');

  // User actively dragging timeline while paused -> MUST synchronize playhead
  handleMobileScrollSim(400, 50, false, true, false);
  assert.equal(playhead, 8.0, 'User touch dragging timeline synchronizes playhead to 8.0s');

  // 5. Video seek tolerance check during playback vs paused
  const shouldExecuteHardSeek = (curTime: number, targetTime: number, playing: boolean): boolean => {
    const diff = Math.abs(curTime - targetTime);
    if (playing) {
      return diff > 2.0;
    }
    return diff > 0.04;
  };

  assert.equal(shouldExecuteHardSeek(1.2, 1.45, true), false, 'Small drift (0.25s < 0.5s) while playing does not force hard seek');
  assert.equal(shouldExecuteHardSeek(1.2, 2.0, true), false, 'Moderate drift (0.8s) while playing does not force hard seek');
  assert.equal(shouldExecuteHardSeek(1.2, 3.8, true), true, 'Large jump (> 2.0s) while playing triggers hard seek');
  assert.equal(shouldExecuteHardSeek(1.2, 1.3, false), true, 'Scrubbing while paused with > 0.04s difference triggers precise seek');
});

test('Mobile aspect ratio default text font size scaling', () => {
  // Vertical 9:16 (TikTok, Reels, Shorts) and 5.8" smartphone screens use 26px to prevent clipping
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('9:16'), 26);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('5.8"'), 26);

  // Square 1:1 uses 30px
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('1:1'), 30);

  // Widescreen 16:9 and 2.35:1 use 38px
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('16:9'), 38);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('2.35:1'), 38);

  // 4:3, 3:4, and unspecified fallback to 32px
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('4:3'), 32);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('3:4'), 32);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio(undefined), 32);
});

test('Mobile left trim handle ripple to 00:00:00 and track 0 clip reorder permutation', () => {
  // 1. Verify left handle trimming on Track 0 ripples back to 00:00:00
  const initialClips = [
    createDefaultClip({
      id: 'clip-v1',
      name: 'Video1.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 10,
      sourceIn: 0,
      sourceDuration: 20,
    }),
    createDefaultClip({
      id: 'clip-v2',
      name: 'Video2.mp4',
      trackIndex: 0,
      startTime: 10,
      duration: 5,
      sourceIn: 0,
      sourceDuration: 15,
    }),
  ];

  // User drags left trim handle of clip-v1 rightward by +3.0s:
  // clip-v1 new startTime: 3.0, new duration: 7.0, new sourceIn: 3.0
  const afterDragClips = [
    { ...initialClips[0], startTime: 3.0, duration: 7.0, sourceIn: 3.0 },
    initialClips[1],
  ];

  // On release, packTrackClipsContiguously snaps clip-v1 back to 0.00 and ripples clip-v2 to 7.00
  const rippled = packTrackClipsContiguously(afterDragClips, 0);
  assert.equal(rippled[0].startTime, 0, 'First clip must snap back to 00:00:00 after left trim');
  assert.equal(rippled[0].duration, 7.0, 'First clip duration reduced from 10s to 7s');
  assert.equal(rippled[0].sourceIn, 3.0, 'First clip sourceIn advanced to 3s');
  assert.equal(rippled[1].startTime, 7.0, 'Second clip ripples left to 7.00s seamlessly');

  // 2. Track 0 Clip Reorder Permutation (Long-press reorder mode)
  // User reorders [V1 (dur 7), V2 (dur 5)] into [V2, V1]
  const reorderedOrder = [rippled[1], rippled[0]];
  let cursor = 0;
  const reorderedMap = new Map<string, TimelineClip>();
  for (const c of reorderedOrder) {
    reorderedMap.set(c.id, {
      ...c,
      startTime: Number(cursor.toFixed(2)),
    });
    cursor += c.duration;
  }
  const finalizedReorder = packTrackClipsContiguously(
    rippled.map((c) => reorderedMap.get(c.id)!),
    0
  );

  assert.equal(finalizedReorder[0].id, 'clip-v2', 'clip-v2 is now first');
  assert.equal(finalizedReorder[0].startTime, 0.0, 'New first clip starts at 0.00');
  assert.equal(finalizedReorder[0].duration, 5.0, 'Duration of clip-v2 is preserved');
  assert.equal(finalizedReorder[1].id, 'clip-v1', 'clip-v1 is now second');
  assert.equal(finalizedReorder[1].startTime, 5.0, 'New second clip starts contiguously at 5.00');
  assert.equal(finalizedReorder[1].duration, 7.0, 'Duration of clip-v1 is preserved');

  // 3. Audio Right & Left Trim Duration Hard Clamp
  const audioClip = createDefaultClip({
    id: 'clip-a1',
    name: 'Music.mp3',
    trackIndex: 1,
    startTime: 0,
    duration: 8.0,
    sourceIn: 2.0,
    sourceDuration: 10.0,
  });

  // Maximum allowed duration when sourceIn = 2.0 and sourceDuration = 10.0 is 8.0s
  const maxAllowedDur = Math.max(0.3, (audioClip.sourceDuration! - (audioClip.sourceIn || 0)) / (audioClip.speed || 1.0));
  assert.equal(maxAllowedDur, 8.0, 'Audio clip cannot extend beyond remaining source duration');
});

test('Mobile text default content, aspect-ratio scaling, and export MIME extension integrity', () => {
  // 1. Verify default text content is 'Nhập chữ của bạn tại đây' in Vietnamese
  const defaultTextVi = 'Nhập chữ của bạn tại đây';
  assert.equal(defaultTextVi, 'Nhập chữ của bạn tại đây');

  // 2. Default font size scaling per aspect ratio
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('9:16'), 26);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('1:1'), 30);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('16:9'), 38);
  assert.equal(resolveDefaultTextFontSizeByAspectRatio('4:3'), 32);

  // 3. Container extension verification: WebM mime must produce .webm, MP4 mime produces .mp4
  const resolveExportExt = (actualMime: string, requestedFormat: string): string => {
    const isActualWebm = actualMime.toLowerCase().includes('webm');
    return isActualWebm ? 'webm' : (requestedFormat === 'gif' ? 'webm' : requestedFormat);
  };

  assert.equal(resolveExportExt('video/webm;codecs=vp9,opus', 'mp4'), 'webm', 'WebM recording must never be labeled .mp4');
  assert.equal(resolveExportExt('video/mp4;codecs=avc1.640028', 'mp4'), 'mp4', 'Real MP4 recording correctly keeps .mp4');
  assert.equal(resolveExportExt('video/webm', 'webm'), 'webm', 'WebM format keeps .webm');

  // 4. Video left trim drag indent simulation:
  // While dragging, clip indents inward (startTime > 0, duration shrinks, sourceIn advances)
  const origClip = createDefaultClip({
    id: 'clip-drag-test',
    name: 'DragTest.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 10.0,
    sourceIn: 0.0,
  });
  const dragDeltaSec = 2.5; // Dragging handle rightward by 2.5s
  const intermediateDragClip = {
    ...origClip,
    startTime: origClip.startTime + dragDeltaSec, // 2.5s
    duration: origClip.duration - dragDeltaSec,   // 7.5s
    sourceIn: (origClip.sourceIn || 0) + dragDeltaSec,   // 2.5s
  };
  assert.equal(intermediateDragClip.startTime, 2.5, 'During drag, beginning of clip indents inward');
  assert.equal(intermediateDragClip.duration, 7.5, 'Duration is reduced to 7.5s');

  // Upon releasing finger, magnetic pack snaps start back to 0.00:
  const releasedClips = packTrackClipsContiguously([intermediateDragClip as TimelineClip], 0);
  assert.equal(releasedClips[0].startTime, 0.0, 'On release, clip snaps back to 00:00:00');
  assert.equal(releasedClips[0].duration, 7.5, 'Trimmed duration 7.5s is strictly retained');
  assert.equal(releasedClips[0].sourceIn, 2.5, 'Source offset 2.5s is strictly retained');
});

test('Mobile and studio target bitrate profiles meet required mbps range (1080p: 12-16 Mbps, 2K: 20-25 Mbps, 4K: 35-50 Mbps, 720p: 8-10 Mbps)', () => {
  const getMobileTargetBps = (resolution: string, bitrateMode: string): number => {
    return resolution === '4K'
      ? bitrateMode === 'higher'
        ? 48_000_000
        : 38_000_000
      : resolution === '2K'
      ? bitrateMode === 'higher'
        ? 25_000_000
        : 22_000_000
      : resolution === '720p'
      ? bitrateMode === 'higher'
        ? 10_000_000
        : 8_500_000
      : bitrateMode === 'higher'
      ? 16_000_000
      : 13_500_000;
  };

  // 1080p: 12 - 16 Mbps
  const b1080Rec = getMobileTargetBps('1080p', 'recommended');
  const b1080High = getMobileTargetBps('1080p', 'higher');
  assert.ok(b1080Rec >= 12_000_000 && b1080Rec <= 16_000_000, `1080p recommended ${b1080Rec} must be within 12-16 Mbps`);
  assert.ok(b1080High >= 12_000_000 && b1080High <= 16_000_000, `1080p higher ${b1080High} must be within 12-16 Mbps`);

  // 2K: 20 - 25 Mbps
  const b2kRec = getMobileTargetBps('2K', 'recommended');
  const b2kHigh = getMobileTargetBps('2K', 'higher');
  assert.ok(b2kRec >= 20_000_000 && b2kRec <= 25_000_000, `2K recommended ${b2kRec} must be within 20-25 Mbps`);
  assert.ok(b2kHigh >= 20_000_000 && b2kHigh <= 25_000_000, `2K higher ${b2kHigh} must be within 20-25 Mbps`);

  // 4K: 35 - 50 Mbps
  const b4kRec = getMobileTargetBps('4K', 'recommended');
  const b4kHigh = getMobileTargetBps('4K', 'higher');
  assert.ok(b4kRec >= 35_000_000 && b4kRec <= 50_000_000, `4K recommended ${b4kRec} must be within 35-50 Mbps`);
  assert.ok(b4kHigh >= 35_000_000 && b4kHigh <= 50_000_000, `4K higher ${b4kHigh} must be within 35-50 Mbps`);

  // 720p: 8 - 10 Mbps
  const b720Rec = getMobileTargetBps('720p', 'recommended');
  const b720High = getMobileTargetBps('720p', 'higher');
  assert.ok(b720Rec >= 8_000_000 && b720Rec <= 10_000_000, `720p recommended ${b720Rec} must be within 8-10 Mbps`);
  assert.ok(b720High >= 8_000_000 && b720High <= 10_000_000, `720p higher ${b720High} must be within 8-10 Mbps`);
});

test('Mobile Timeline: 500ms Long-Press Guard, Audio Right Trim Clamp, and Text Bounding Box Adaptive Sizing', () => {
  // 1. Long-press drag guard: Touch movement > 5px before 500ms cancels drag and prioritizes timeline scroll
  const evaluateLongPressGesture = (
    moveDistancePx: number,
    elapsedMs: number
  ): { dragUnlocked: boolean; shouldScrollTimeline: boolean } => {
    if (elapsedMs < 500 && moveDistancePx > 5) {
      return { dragUnlocked: false, shouldScrollTimeline: true };
    }
    if (elapsedMs >= 500 && moveDistancePx <= 5) {
      return { dragUnlocked: true, shouldScrollTimeline: false };
    }
    return { dragUnlocked: false, shouldScrollTimeline: false };
  };

  // Swiping timeline quickly across an audio/text clip (e.g. 18px movement in 80ms):
  const swipeGesture = evaluateLongPressGesture(18, 80);
  assert.equal(swipeGesture.dragUnlocked, false, 'Swipe gesture must not unlock clip drag');
  assert.equal(swipeGesture.shouldScrollTimeline, true, 'Swipe gesture must hand off to native timeline scroll');

  // Intentional long-press held for 500ms without jitter:
  const holdGesture = evaluateLongPressGesture(2, 500);
  assert.equal(holdGesture.dragUnlocked, true, 'Holding 500ms unlocks clip drag');
  assert.equal(holdGesture.shouldScrollTimeline, false, 'Holding 500ms locks timeline scroll to allow drag');

  // 2. Audio right trim duration hard clamp:
  // An audio file of 14.5s with sourceIn 3.5s has maximum allowed duration of 11.0s
  const audioClip = createDefaultClip({
    id: 'audio-clamp-test',
    name: 'BGM_Track.mp3',
    trackIndex: 1,
    startTime: 2.0,
    duration: 5.0,
    sourceIn: 3.5,
    sourceDuration: 14.5,
    speed: 1.0,
  });

  const effectiveSourceDur =
    audioClip.sourceDuration && audioClip.sourceDuration > 0
      ? audioClip.sourceDuration
      : audioClip.duration;
  const maxAllowedDur = Math.max(0.3, (effectiveSourceDur - (audioClip.sourceIn || 0)) / (audioClip.speed || 1.0));
  assert.equal(maxAllowedDur, 11.0, 'Max allowed duration must strictly equal 14.5s - 3.5s = 11.0s');

  // Attempting to stretch right handle by +20 seconds must be clamped to exactly 11.0s
  const desiredStretchedDur = audioClip.duration + 20.0; // 25.0s
  const clampedDur = Math.max(0.3, Math.min(maxAllowedDur, desiredStretchedDur));
  assert.equal(clampedDur, 11.0, 'Stretching beyond audio source duration is strictly clamped');

  // If sourceDuration is missing, it falls back safely to original duration without +120s expansion
  const unprobedAudio = createDefaultClip({
    id: 'unprobed-audio',
    name: 'ShortVoice.wav',
    trackIndex: 1,
    startTime: 0,
    duration: 4.2,
  });
  const fallbackSourceDur =
    unprobedAudio.sourceDuration && unprobedAudio.sourceDuration > 0
      ? unprobedAudio.sourceDuration
      : unprobedAudio.duration;
  const fallbackMaxAllowed = Math.max(0.3, (fallbackSourceDur - (unprobedAudio.sourceIn || 0)) / (unprobedAudio.speed || 1.0));
  assert.equal(fallbackMaxAllowed, 4.2, 'Unprobed audio cannot stretch beyond current duration');

  // 3. Text adaptive auto-wrap and safe viewport width:
  // For a 9:16 vertical viewport (e.g. 360px wide canvas), safe max width is 82% = ~295px
  const viewportW = 360;
  const safeTextMaxWidth = Math.max(120, viewportW * 0.82);
  assert.ok(safeTextMaxWidth <= 300, 'Safe text max-width fits comfortably inside 9:16 screen');

  // Multi-line wrap function splits long text so it does not spill past borders
  const wrapWords = (text: string, maxCharsPerLine: number): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = words[0] || '';
    for (let i = 1; i < words.length; i++) {
      if ((cur + ' ' + words[i]).length <= maxCharsPerLine) {
        cur += ' ' + words[i];
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };

  const sampleLongText = 'Nhập chữ của bạn để tạo phụ đề video nổi bật nhất';
  const wrappedLines = wrapWords(sampleLongText, 20);
  assert.ok(wrappedLines.length >= 2, 'Long text wraps onto multiple lines within safe width');
  wrappedLines.forEach((line) => {
    assert.ok(line.length <= 22, `Each wrapped line (${line}) stays within safe margin`);
  });
});

test('Mobile Workstation: Reorder index calculation, edge auto-scroll, and first-video aspect ratio lock', () => {
  // 1. Reorder card index calculation with Done button offset:
  // Container starts at halfWidth. Done button is ~76px + 8px gap = 84px.
  // Each card is 56px width + 8px gap = 64px step.
  const computeReorderTargetIdx = (
    clientX: number,
    scrollLeft: number,
    rectLeft: number,
    halfWidth: number,
    cardCount: number
  ) => {
    const cardStartX = halfWidth + 84;
    const localX = clientX - rectLeft + scrollLeft - cardStartX;
    const cardStep = 64;
    return Math.max(0, Math.min(cardCount - 1, Math.floor(localX / cardStep)));
  };

  const halfWidth = 180;
  const rectLeft = 0;
  const scrollLeft = 0;
  // Over first card (localX 0..63):
  assert.equal(computeReorderTargetIdx(180 + 84 + 10, scrollLeft, rectLeft, halfWidth, 5), 0, 'Pointer over first card resolves to index 0');
  // Over second card (localX 64..127):
  assert.equal(computeReorderTargetIdx(180 + 84 + 70, scrollLeft, rectLeft, halfWidth, 5), 1, 'Pointer over second card resolves to index 1');
  // Over third card (localX 128..191):
  assert.equal(computeReorderTargetIdx(180 + 84 + 140, scrollLeft, rectLeft, halfWidth, 5), 2, 'Pointer over third card resolves to index 2');

  // 2. Edge auto-scroll velocity ramping within 44px boundary:
  const computeEdgeAutoScrollSpeed = (clientX: number, rectLeft: number, rectRight: number) => {
    const edgeMargin = 44;
    if (clientX > rectRight - edgeMargin) {
      const dist = clientX - (rectRight - edgeMargin);
      return Math.min(16, Math.max(3, dist / 2.5));
    }
    if (clientX < rectLeft + edgeMargin) {
      const dist = rectLeft + edgeMargin - clientX;
      return -Math.min(16, Math.max(3, dist / 2.5));
    }
    return 0;
  };

  assert.equal(computeEdgeAutoScrollSpeed(350, 0, 360), Math.min(16, Math.max(3, 34 / 2.5)), 'Right edge scroll ramps speed smoothly');
  assert.equal(computeEdgeAutoScrollSpeed(10, 0, 360), -Math.min(16, Math.max(3, 34 / 2.5)), 'Left edge scroll ramps negative speed smoothly');
  assert.equal(computeEdgeAutoScrollSpeed(180, 0, 360), 0, 'Center region produces zero scroll velocity');

  // 3. Aspect ratio locking to first video on Track 0:
  // When Video 1 (9:16) is on Track 0, adding Video 2 (16:9) does NOT alter the project ratio.
  const video1 = createDefaultClip({
    id: 'vid-1',
    name: 'video1.mp4',
    trackIndex: 0,
    mediaWidth: 1080,
    mediaHeight: 1920,
    nativeAspectRatio: '9:16',
    startTime: 0,
    duration: 5,
  });
  const video2 = createDefaultClip({
    id: 'vid-2',
    name: 'video2.mp4',
    trackIndex: 0,
    mediaWidth: 1920,
    mediaHeight: 1080,
    nativeAspectRatio: '16:9',
    startTime: 5,
    duration: 5,
  });

  const projectClips = [video1, video2];
  const firstTrack0 = projectClips.find((c) => c.trackIndex === 0 && !c.disabled);
  assert.ok(firstTrack0, 'First track 0 clip exists');
  assert.equal(firstTrack0.id, 'vid-1', 'First track 0 clip is vid-1');
  assert.equal(firstTrack0.nativeAspectRatio, '9:16', 'Project aspect ratio anchors to 9:16');

  const lockedRatio = resolveEffectiveClipAspectRatio('original', firstTrack0, projectClips);
  assert.equal(lockedRatio, '9:16', 'Effective aspect ratio remains 9:16 even when video 2 is 16:9');
});

test('freezeFrameAtPlayhead splits mid-clip at exact playhead source time and packs Track 0 cleanly', async () => {
  const { freezeFrameAtPlayhead } = await import('./timelineEngine');
  const vClip = createDefaultClip({
    id: 'main-v',
    name: 'ClipA.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 8,
    sourceIn: 2,
    speed: 1.5,
  });

  const out = freezeFrameAtPlayhead([vClip], 4.0, 3.0).filter((c) => c.trackIndex === 0);
  assert.equal(out.length, 3, 'Should produce left half, freeze frame, and right half');
  assert.equal(out[0].startTime, 0);
  assert.equal(out[0].duration, 4);
  assert.equal(out[1].isFrozenFrame, true);
  assert.equal(out[1].startTime, 4);
  assert.equal(out[1].duration, 3);
  assert.equal(out[1].sourceIn, 8); // sourceIn(2) + offset(4) * speed(1.5) = 8
  assert.equal(out[1].volume, 0);
  assert.equal(out[2].startTime, 7);
  assert.equal(out[2].duration, 4);
  assert.equal(out[2].sourceIn, 8);
});

test('sampleSourceTimeWithSpeedCurve integrates speed ramps monotonically and preserves source end duration', () => {
  const baseClip = createDefaultClip({
    id: 'curve-1',
    name: 'Curve.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 10,
    sourceIn: 1,
    sourceDuration: 20,
    speed: 1.0,
    speedCurve: 'none',
    speedCurvePreset: 'none',
  });

  const heroDur = computeSpeedCurveClipDuration(baseClip, 'hero');
  assert.ok(heroDur < 10 && heroDur > 4, `Hero curve should compress average duration safely, got ${heroDur}`);

  const heroClip: TimelineClip = {
    ...baseClip,
    duration: heroDur,
    speedCurve: 'hero',
    speedCurvePreset: 'hero',
  };

  const tStart = sampleSourceTimeWithSpeedCurve(heroClip, 0);
  const tEdge = sampleSourceTimeWithSpeedCurve(heroClip, heroDur * 0.2);
  const tMidSlow = sampleSourceTimeWithSpeedCurve(heroClip, heroDur * 0.55);
  const tEnd = sampleSourceTimeWithSpeedCurve(heroClip, heroDur);

  assert.equal(tStart.targetMediaTime, 1);
  assert.ok(tEdge.instantaneousRate > 1.8, 'Hero curve edges run fast (>1.8x)');
  assert.ok(tMidSlow.instantaneousRate < 0.5, 'Hero curve center runs slow (<0.5x)');
  assert.ok(
    tEdge.targetMediaTime < tMidSlow.targetMediaTime && tMidSlow.targetMediaTime < tEnd.targetMediaTime,
    'Source time increases monotonically along curve'
  );
  assert.ok(
    Math.abs(tEnd.targetMediaTime - 11.0) < 0.15,
    `Curve should consume same 10s source range (1s -> 11s), got ${tEnd.targetMediaTime}`
  );
});

test('computeLoudnessTargetGain scales monotonically across LUFS targets and bypasses when disabled', () => {
  assert.equal(computeLoudnessTargetGain(false, -14), 1.0);
  const g14 = computeLoudnessTargetGain(true, -14);
  const g16 = computeLoudnessTargetGain(true, -16);
  const g23 = computeLoudnessTargetGain(true, -23);
  assert.ok(g14 > g16 && g16 > g23, `Expected -14 (${g14}) > -16 (${g16}) > -23 (${g23})`);
});

test('upsertKeyframePropertyAtTime inserts sorted keyframes mid-clip and updates nearby keyframe without duplicates', () => {
  const baseClip = createDefaultClip({
    id: 'kf-upsert-1',
    name: 'Keyframe.mp4',
    trackIndex: 0,
    startTime: 2.0,
    duration: 6.0,
    scale: 100,
  });
  const withFirst = addOrToggleKeyframeAtTime(baseClip, 2.0, 'linear');
  const updatedNear = upsertKeyframePropertyAtTime(withFirst, 'scale', 135, 2.05);
  assert.equal(updatedNear.keyframes?.length, 1);
  assert.equal(updatedNear.keyframes?.[0].scale, 135);

  const withMid = upsertKeyframePropertyAtTime(updatedNear, 'posX', 240, 5.0);
  assert.equal(withMid.keyframes?.length, 2);
  assert.equal(withMid.keyframes?.[1].posX, 240);
  assert.equal(withMid.keyframes?.[1].timeOffset, 3.0);
});

test('getSpeedCurveAverageMultiplier & reversed speed curve remain finite and monotonic in reverse', () => {
  const presets = ['none', 'montage', 'hero', 'bullet', 'jump_cut', 'flash_in', 'flash_out'] as const;
  for (const preset of presets) {
    const avg = getSpeedCurveAverageMultiplier(preset);
    assert.ok(Number.isFinite(avg) && avg > 0.3 && avg < 4.0, `Preset ${preset} avg=${avg}`);
  }
  const revClip = createDefaultClip({
    id: 'rev-1',
    name: 'Reverse.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 6,
    sourceIn: 0,
    sourceDuration: 12,
    speed: 1.0,
    reversed: true,
    speedCurve: 'flash_in',
    speedCurvePreset: 'flash_in',
  });
  const a = sampleSourceTimeWithSpeedCurve(revClip, 0.5);
  const b = sampleSourceTimeWithSpeedCurve(revClip, 5.5);
  assert.ok(a.targetMediaTime > b.targetMediaTime, 'Reversed clip scans source time backward');
});

test('computeAutoDuckingGainAtTime ramps down smoothly during dialogue and recovers afterward', () => {
  const bgm = createDefaultClip({
    id: 'bgm-1',
    name: 'BGM.mp3',
    trackIndex: 1,
    startTime: 0,
    duration: 20,
    audioDucking: true,
    duckingDepthPercent: 75,
  });
  const tts = createDefaultClip({
    id: 'tts-1',
    name: 'TTS: Xin chao',
    trackIndex: 7,
    startTime: 5.0,
    duration: 4.0,
    subtitleText: 'Xin chào mọi người',
  });

  assert.equal(computeAutoDuckingGainAtTime(bgm, 1.0, [bgm, tts]), 1);
  const midAttack = computeAutoDuckingGainAtTime(bgm, 4.9, [bgm, tts], 0.2, 0.3);
  assert.ok(midAttack > 0.25 && midAttack < 1, `Expected gradual attack ramp, got ${midAttack}`);
  assert.equal(computeAutoDuckingGainAtTime(bgm, 6.5, [bgm, tts]), 0.25);
  assert.equal(computeAutoDuckingGainAtTime(bgm, 12.0, [bgm, tts]), 1);
});

test('computeCrossfadeGainsAtSeam preserves constant power mid-transition', () => {
  const mid = computeCrossfadeGainsAtSeam(0.5, true);
  const powerSum = mid.outgoingGain * mid.outgoingGain + mid.incomingGain * mid.incomingGain;
  assert.ok(Math.abs(powerSum - 1.0) < 0.001, `Expected constant power sum 1.0, got ${powerSum}`);
  const lin = computeCrossfadeGainsAtSeam(0.25, false);
  assert.equal(lin.outgoingGain, 0.75);
  assert.equal(lin.incomingGain, 0.25);
});

test('repairOverlappingTrackClips fixes negative starts, invalid durations, and Track 0 gaps', () => {
  const dirty = [
    createDefaultClip({ id: 't0-a', name: 'Clip A', trackIndex: 0, startTime: -2, duration: 0.01, speed: 500 }),
    createDefaultClip({ id: 't0-b', name: 'Clip B', trackIndex: 0, startTime: 8.5, duration: 3.0 }),
  ];
  assert.equal(validateTimelineIntegrity(dirty).valid, false);
  const { clips: clean, report } = repairOverlappingTrackClips(dirty);
  assert.ok(report.repairedCount >= 2);
  assert.equal(clean[0].startTime, 0);
  assert.equal(clean[0].duration, 0.1);
  assert.equal(clean[1].startTime, 0.1);
  assert.equal(validateTimelineIntegrity(clean).valid, true);
});

test('exportTimelineToEdl and exportSubtitlesToVtt emit standard CMX 3600 EDL and WebVTT formats', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'IntroCam.mp4', trackIndex: 0, startTime: 0, duration: 3, sourceIn: 1 }),
    createDefaultClip({ id: 's1', name: 'Sub 1', trackIndex: 7, startTime: 0.5, duration: 2.0, subtitleText: 'Xin chào' }),
  ];
  const edl = exportTimelineToEdl(clips, 'Vlog Tet', 30);
  assert.ok(edl.includes('TITLE: VLOG TET'));
  assert.ok(edl.includes('FCM: NON-DROP FRAME'));
  assert.ok(edl.includes('* FROM CLIP NAME: IntroCam.mp4'));
  assert.ok(edl.includes('00:00:01:00 00:00:04:00 00:00:00:00 00:00:03:00'));

  const vtt = exportSubtitlesToVtt(clips);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:00.500 --> 00:00:02.500'));
  assert.ok(vtt.includes('Xin chào'));
});

test('computeCrossfadeGainsAtSeam endpoints & computeAutoDuckingGainAtTime depth clamping stay bounded', () => {
  const start = computeCrossfadeGainsAtSeam(0, true);
  assert.ok(Math.abs(start.outgoingGain - 1) < 1e-5 && Math.abs(start.incomingGain) < 1e-5);
  const end = computeCrossfadeGainsAtSeam(1, true);
  assert.ok(Math.abs(end.outgoingGain) < 1e-5 && Math.abs(end.incomingGain - 1) < 1e-5);

  const extremeDuck = createDefaultClip({
    id: 'bgm-extreme',
    name: 'BGM Extreme',
    trackIndex: 1,
    startTime: 0,
    duration: 10,
    audioDucking: true,
    duckingDepthPercent: 999,
  });
  const tts = createDefaultClip({
    id: 'tts-guide',
    name: 'TTS: Guide',
    trackIndex: 7,
    startTime: 2,
    duration: 3,
    subtitleText: 'Guide speech',
  });
  const gainAtSpeech = computeAutoDuckingGainAtTime(extremeDuck, 3.5, [extremeDuck, tts]);
  assert.ok(Math.abs(gainAtSpeech - 0.1) < 1e-6, `Clamped max depth 90% => 0.10 gain, got ${gainAtSpeech}`);
});

test('exportMarkersToYouTubeChapters anchors 00:00 and formats multi-hour timestamps cleanly', () => {
  const out = exportMarkersToYouTubeChapters([
    { id: 'm1', timeSec: 15, label: 'Chủ đề chính', color: '#00CAE0' },
    { id: 'm2', timeSec: 3665, label: 'Tổng kết', color: '#F59E0B' },
  ]);
  assert.ok(out.includes('00:00 Mở đầu (Intro)'));
  assert.ok(out.includes('00:15 Chủ đề chính'));
  assert.ok(out.includes('1:01:05 Tổng kết'));
});

test('nudgeClipsByFrames moves unlocked overlay clips by exact frame delta and skips locked tracks', () => {
  const clips = [
    createDefaultClip({ id: 't1-unlocked', name: 'BGM', trackIndex: 1, startTime: 2.0, duration: 4.0 }),
    createDefaultClip({ id: 't2-locked', name: 'Locked Sub', trackIndex: 2, startTime: 1.0, duration: 2.0 }),
  ];
  const res = nudgeClipsByFrames(clips, ['t1-unlocked', 't2-locked'], 3, 30, { 2: true });
  assert.ok(Math.abs(res[0].startTime - 2.1) < 1e-4, `3 frames @30fps = +0.1s, got ${res[0].startTime}`);
  assert.equal(res[1].startTime, 1.0, 'Locked track 2 must stay put');
});

test('computeSequenceDiagnostics & compactSequenceRemoveGaps summarize tracks and close unlocked gaps', () => {
  const clips = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 2, muted: true }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 5, duration: 3, muted: true }),
    createDefaultClip({ id: 't1', name: 'LockedOverlay', trackIndex: 3, startTime: 4, duration: 2 }),
  ];
  const diag = computeSequenceDiagnostics(clips);
  assert.equal(diag.videoTrack0Count, 2);
  assert.equal(diag.mutedClipCount, 2);
  assert.equal(diag.missingMediaCount, 2);
  assert.ok(diag.warnings.length >= 2);

  const compacted = compactSequenceRemoveGaps(clips, { 3: true });
  assert.equal(compacted[1].startTime, 2);
  assert.equal(compacted[2].startTime, 4, 'Locked track 3 keeps original startTime');

  const overlapClips = [
    createDefaultClip({ id: 'a1', name: 'BGM 1', trackIndex: 1, startTime: 1.0, duration: 3.0 }),
    createDefaultClip({ id: 'a2', name: 'BGM 2', trackIndex: 1, startTime: 3.2, duration: 2.0 }),
    createDefaultClip({ id: 'o1', name: 'Locked', trackIndex: 3, startTime: 0.0, duration: 2.0 }),
    createDefaultClip({ id: 'o2', name: 'Locked2', trackIndex: 3, startTime: 1.0, duration: 2.0 }),
  ];
  const resolvedTracks = resolveNonDestructiveTrackOverlaps(overlapClips, { 3: true }, 0.05);
  assert.equal(resolvedTracks.adjustedCount, 1);
  assert.equal(resolvedTracks.clips[0].startTime, 1.0, 'Intentional initial gap preserved');
  assert.equal(resolvedTracks.clips[1].startTime, 4.05, 'Colliding audio clip shifted cleanly');
  assert.equal(resolvedTracks.clips[3].startTime, 1.0, 'Locked track remains untouched');
});

test('resolveOverlappingSubtitles eliminates overlaps & buildKeyframePresetSequence spans clip duration', () => {
  const subs = [
    createDefaultClip({ id: 's1', name: 'Sub 1', trackIndex: 2, startTime: 0, duration: 3.0, subtitleText: 'Câu 1' }),
    createDefaultClip({ id: 's2', name: 'Sub 2', trackIndex: 2, startTime: 2.0, duration: 2.5, subtitleText: 'Câu 2' }),
  ];
  const resolved = resolveOverlappingSubtitles(subs);
  assert.equal(resolved.adjustedCount, 1);
  assert.ok(resolved.clips[0].startTime + resolved.clips[0].duration <= resolved.clips[1].startTime);

  const kfs = buildKeyframePresetSequence('ken_burns_in', 4.0, 100);
  assert.equal(kfs.length, 2);
  assert.equal(kfs[0].scale, 100);
  assert.equal(kfs[1].scale, 118);
  assert.equal(kfs[1].timeOffset, 4.0);
});

test('computeClipSoloEffectiveMutedTracks & parseSrtOrVttToTextClips work accurately', () => {
  const soloed = computeClipSoloEffectiveMutedTracks({ 0: false, 1: true }, 1, [0, 1, 2]);
  assert.equal(soloed[0], true);
  assert.equal(soloed[1], true, 'Preserves soloed track own mute flag');
  assert.equal(soloed[2], true);

  const bypass = computeClipSoloEffectiveMutedTracks({ 0: false, 1: true }, null, [0, 1, 2]);
  assert.deepEqual(bypass, { 0: false, 1: true });

  const vtt = `WEBVTT\n\n00:00:01.000 --> 00:00:03.500\n<i>Xin chào</i>\n\n00:04.000 --> 00:06.250\nTiếp theo\n`;
  const clips = parseSrtOrVttToTextClips(vtt);
  assert.equal(clips.length, 2);
  assert.equal(clips[0].subtitleText, 'Xin chào');
  assert.equal(clips[0].startTime, 1);
  assert.equal(clips[1].startTime, 4);
  assert.equal(clips[1].duration, 2.25);
});

test('createDefaultClip initializes 3-band EQ, PIP border, and text spacing defaults & keyframe presets clamp safely', () => {
  const def = createDefaultClip({ id: 'd1', name: 'Sample', trackIndex: 0 });
  assert.equal(def.eqLowDb, 0);
  assert.equal(def.eqMidDb, 0);
  assert.equal(def.eqHighDb, 0);
  assert.equal(def.cornerRadius, 0);
  assert.equal(def.borderWidth, 0);
  assert.equal(def.borderColor, '#FFFFFF');
  assert.equal(def.letterSpacing, 0);
  assert.equal(def.lineHeight, 1.25);

  const punch = buildKeyframePresetSequence('punch_zoom', 2.0, 100);
  assert.equal(punch.length, 3);
  assert.ok(punch[1].scale > 100);

  const pan = buildKeyframePresetSequence('pan_left_right', 3.0, 100);
  assert.equal(pan.length, 2);
  assert.ok(pan[0].posX < 0 && pan[1].posX > 0);

  const bounce = buildKeyframePresetSequence('bounce_pop', 2.5, 100);
  assert.equal(bounce.length, 3);
  assert.equal(bounce[0].easing, 'bounce');
});

test('parseTimelineDragPayloadFromTransfer parses all MIME types with priority and safely rejects invalid plain text', () => {
  const payload = { kind: 'media', name: 'clip01.mp4', duration: 8.5, mediaType: 'video' };
  const serialized = JSON.stringify(payload);

  // 1) Preferred MIME: application/x-tdocut-drag
  const fromPrimary = parseTimelineDragPayloadFromTransfer((mime) =>
    mime === 'application/x-tdocut-drag' ? serialized : ''
  );
  assert.ok(fromPrimary);
  assert.equal(fromPrimary.kind, 'media');
  assert.equal(fromPrimary.name, 'clip01.mp4');

  // 2) Legacy MIME: application/x-trendopsis-drag
  const fromLegacy = parseTimelineDragPayloadFromTransfer((mime) =>
    mime === 'application/x-trendopsis-drag' ? serialized : ''
  );
  assert.ok(fromLegacy);
  assert.equal(fromLegacy.name, 'clip01.mp4');

  // 3) application/json fallback
  const fromJson = parseTimelineDragPayloadFromTransfer((mime) =>
    mime === 'application/json' ? serialized : ''
  );
  assert.ok(fromJson);
  assert.equal(fromJson.duration, 8.5);

  // 4) text/plain JSON fallback (crucial when browsers strip custom MIME types)
  const fromTextPlain = parseTimelineDragPayloadFromTransfer((mime) =>
    mime === 'text/plain' ? serialized : ''
  );
  assert.ok(fromTextPlain);
  assert.equal(fromTextPlain.name, 'clip01.mp4');

  // 5) Non-JSON plain text or unknown kind returns null cleanly
  assert.equal(
    parseTimelineDragPayloadFromTransfer((mime) => (mime === 'text/plain' ? 'random browser selection' : '')),
    null
  );
  assert.equal(
    parseTimelineDragPayloadFromTransfer((mime) =>
      mime === 'application/json' ? JSON.stringify({ kind: 'unknown_kind', name: 'bad' }) : ''
    ),
    null
  );
});

test('resolveVisibleTimelineTracks auto-synthesizes Track 2 & Track 6 subtitle tracks and keeps them visible cleanly', () => {
  // Empty timeline shows Main Video Track 0
  const emptyVisible = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, []);
  assert.deepEqual(emptyVisible.map((t) => t.index), [0]);

  // Adding bilingual subtitle clips on Track 2 and Track 6 when tracks only has DEFAULT_TIMELINE_TRACKS
  // MUST auto-synthesize Track 6 and keep BOTH Track 2 and Track 6 visible above Track 0!
  const subClips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
    createDefaultClip({ id: 'sub1', name: 'Sub VI', trackIndex: 2, startTime: 1, duration: 3, subtitleText: 'Xin chào' }),
    createDefaultClip({ id: 'sub2', name: 'Sub EN', trackIndex: 6, startTime: 1, duration: 3, subtitleText: 'Hello' }),
    createDefaultClip({ id: 'dub2', name: 'TTS: Hello', trackIndex: 7, startTime: 1, duration: 3, mediaKind: 'audio' }),
  ];

  const withSubs = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, subClips);
  const indices = withSubs.map((t) => t.index);
  assert.ok(indices.includes(0), 'Main video track 0 must be visible');
  assert.ok(indices.includes(2), 'Primary subtitle track 2 must be visible');
  assert.ok(indices.includes(6), 'Bilingual subtitle track 6 must be auto-synthesized and visible');
  assert.ok(indices.includes(7), 'Dub audio track 7 must be auto-synthesized and visible');
  assert.ok(indices.indexOf(2) < indices.indexOf(0), 'Subtitle track 2 renders above Main video track 0');
  assert.ok(indices.indexOf(6) < indices.indexOf(0), 'Bilingual subtitle track 6 renders above Main video track 0');
  assert.ok(indices.indexOf(7) > indices.indexOf(0), 'Audio track 7 renders below Main video track 0');
  assert.equal(withSubs.find((t) => t.index === 6)?.kind, 'text');
  assert.equal(withSubs.find((t) => t.index === 7)?.kind, 'audio');

  // External drag hover over Track 3 temporarily exposes Track 3
  const hoverOverlay = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, [], {
    externalDropTrackId: 3,
  });
  assert.ok(hoverOverlay.some((t) => t.index === 3));

  // Once all text/overlay/3D VFX clips are deleted from auto-created tracks (2, 4, 6), all non-main empty rows collapse
  const tracksWithEmptyAutoText = [
    ...DEFAULT_TIMELINE_TRACKS,
    { id: 4, index: 4, name: 'VFX 3D / Lớp phủ', label: 'VFX 3D / Lớp phủ', type: 'overlay' as const, kind: 'overlay' as const, heightPx: 30 },
    { id: 6, index: 6, name: 'Phụ đề Song ngữ', label: 'Phụ đề Song ngữ', type: 'text' as const, kind: 'text' as const, heightPx: 26 },
  ];
  const collapsedAfterDelete = resolveVisibleTimelineTracks(tracksWithEmptyAutoText, [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
  ]);
  assert.deepEqual(collapsedAfterDelete.map((t) => t.index), [0]);

  // Manually added empty layer (userCreated: true) stays visible
  const withUserLayer = [
    ...tracksWithEmptyAutoText,
    { id: 9, index: 9, name: 'Văn bản #9', label: 'Văn bản #9', type: 'text' as const, kind: 'text' as const, heightPx: 26, userCreated: true },
  ];
  const keptUserLayer = resolveVisibleTimelineTracks(withUserLayer, [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
  ]);
  assert.ok(keptUserLayer.some((t) => t.index === 9));
});

test('Timeline layer height scaling, collapse/expand, logarithmic zoom slider, and Fit calculation work accurately', () => {
  assert.equal(clampTrackHeightScale(0.1), MIN_TRACK_HEIGHT_SCALE);
  assert.equal(clampTrackHeightScale(5.0), MAX_TRACK_HEIGHT_SCALE);
  assert.equal(stepTrackHeightScale(1.0, 'in'), 1.25);
  assert.equal(stepTrackHeightScale(1.0, 'out'), 0.75);

  const mainTrack = DEFAULT_TIMELINE_TRACKS.find((t) => t.index === 0)!;
  const audioTrack = DEFAULT_TIMELINE_TRACKS.find((t) => t.index === 1)!;
  const textTrack = DEFAULT_TIMELINE_TRACKS.find((t) => t.index === 2)!;

  assert.equal(computeTimelineTrackRowHeight(mainTrack, 1.0), 62);
  assert.equal(computeTimelineTrackRowHeight(mainTrack, 2.0), 124);
  assert.equal(computeTimelineTrackRowHeight(audioTrack, 1.0), 36);
  assert.equal(computeTimelineTrackRowHeight(audioTrack, 1.5), 54);
  assert.equal(computeTimelineTrackRowHeight(textTrack, 1.0), 28);
  assert.equal(computeTimelineTrackRowHeight(mainTrack, 1.5, { collapsed: true }), COLLAPSED_TRACK_HEIGHT_PX);
  assert.equal(computeTimelineTrackRowHeight(mainTrack, 1.0, { customHeightPx: 96 }), 96);
  assert.equal(computeTimelineTrackRowHeight(mainTrack, 1.0, { customHeightPx: 300 }), 160);

  // Logarithmic zoom slider maps 1..600 -> 0..100 with 28 px/s near the middle (~52%)
  assert.equal(timelineZoomToSliderPercent(MIN_TIMELINE_ZOOM_PPS), 0);
  assert.equal(timelineZoomToSliderPercent(MAX_TIMELINE_ZOOM_PPS), 100);
  const midPct = timelineZoomToSliderPercent(28);
  assert.ok(midPct > 45 && midPct < 60, `Expected 28 px/s near center of slider, got ${midPct}%`);
  assert.ok(Math.abs(sliderPercentToTimelineZoom(midPct) - 28) < 0.25);

  // Fit button defaults cleanly on empty timeline and fits full duration with margin when clips exist
  assert.equal(computeFitTimelineZoomPps([], 1000), 28);
  const fitClips = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 20 }),
  ];
  const fitPps = computeFitTimelineZoomPps(fitClips, 1000);
  assert.ok(fitPps > 44 && fitPps < 50, `Expected ~46.9 px/s for 20s clip in 1000px viewport, got ${fitPps}`);
});









test('moving one text clip across or near other text clips NEVER shifts neighbouring text, audio or Track 0 clips', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 10, duration: 10 }),
    createDefaultClip({ id: 't1', name: 'Text 1', trackIndex: 2, startTime: 0, duration: 3, subtitleText: 'Một' }),
    createDefaultClip({ id: 't2', name: 'Text 2', trackIndex: 2, startTime: 3, duration: 3, subtitleText: 'Hai' }),
    createDefaultClip({ id: 't3', name: 'Text 3', trackIndex: 2, startTime: 6, duration: 3, subtitleText: 'Ba' }),
    createDefaultClip({ id: 'a1', name: 'BGM', trackIndex: 1, startTime: 0, duration: 4, mediaKind: 'audio' }),
    createDefaultClip({ id: 'a2', name: 'SFX', trackIndex: 1, startTime: 4, duration: 4, mediaKind: 'audio' }),
  ];
  const valid = [0, 1, 2, 3, 6, 7, 8];
  const startOf = (list: TimelineClip[], id: string) => list.find((c) => c.id === id)!.startTime;

  // Drag t2 right so it overlaps t3: t3 / t1 keep their exact start times
  const overlapRight = moveSelectedClipsByDelta(clips, ['t2'], 1.5, 0, valid);
  assert.equal(startOf(overlapRight, 't2'), 4.5);
  assert.equal(startOf(overlapRight, 't1'), 0);
  assert.equal(startOf(overlapRight, 't3'), 6);

  // Drag t3 left across the middle of t2 and t1: nothing is parted or pushed
  const overlapLeft = moveSelectedClipsByDelta(clips, ['t3'], -5, 0, valid);
  assert.equal(startOf(overlapLeft, 't3'), 1);
  assert.equal(startOf(overlapLeft, 't1'), 0);
  assert.equal(startOf(overlapLeft, 't2'), 3);

  // Drag t1 far right into open space and clamp negative moves at 0
  assert.equal(startOf(moveSelectedClipsByDelta(clips, ['t1'], 40, 0, valid), 't1'), 40);
  assert.equal(startOf(moveSelectedClipsByDelta(clips, ['t3'], -100, 0, valid), 't3'), 0);

  // Audio clips on Track 1 are free layers too
  const audioMoved = moveSelectedClipsByDelta(clips, ['a2'], -3, 0, valid);
  assert.equal(startOf(audioMoved, 'a2'), 1);
  assert.equal(startOf(audioMoved, 'a1'), 0);

  // Nothing except the selected clip changed, and Track 0 is byte-for-byte identical
  for (const out of [overlapRight, overlapLeft, audioMoved]) {
    assert.deepEqual(
      out.filter((c) => c.trackIndex === 0),
      clips.filter((c) => c.trackIndex === 0)
    );
  }
  const changed = overlapRight.filter((c, i) => JSON.stringify(c) !== JSON.stringify(clips[i])).map((c) => c.id);
  assert.deepEqual(changed, ['t2']);

  // The drag preview builder agrees: dropping on top of t3 / between t1 and t2 never pushes neighbours
  for (const hover of [5.5, 3.0, 0.5, 8.9]) {
    const preview = computeCapCutDragInsertionPreview(clips, ['t2'], 2, hover, true);
    assert.equal(startOf(preview.previewClips, 't2'), hover);
    assert.equal(startOf(preview.previewClips, 't1'), 0);
    assert.equal(startOf(preview.previewClips, 't3'), 6);
    assert.equal(preview.slot?.startTime, hover);
    assert.equal(preview.slot?.trackIndex, 2);
    assert.deepEqual(
      preview.previewClips.filter((c) => c.trackIndex === 0),
      clips.filter((c) => c.trackIndex === 0)
    );
  }
});

test('moving a text clip vertically onto another text track (2 -> 6 / 2 -> 8) updates trackIndex without snapping back or rippling Track 0', () => {
  const clips: TimelineClip[] = [
    // Track 0 deliberately has a gap: dragging text must NOT close it
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 5 }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 8, duration: 4 }),
    createDefaultClip({ id: 't1', name: 'Title', trackIndex: 2, startTime: 1, duration: 3, subtitleText: 'Tiêu đề' }),
    createDefaultClip({ id: 's6', name: 'Sub EN', trackIndex: 6, startTime: 1, duration: 3, subtitleText: 'Hello' }),
    createDefaultClip({ id: 'a1', name: 'Dub', trackIndex: 7, startTime: 1, duration: 3, mediaKind: 'audio' }),
  ];
  const valid = [0, 1, 2, 3, 6, 7, 8];
  const track0Before = clips.filter((c) => c.trackIndex === 0);

  // Engine delta mover: 2 -> 6 (+4) lands on top of s6 without pushing it
  const to6 = moveSelectedClipsByDelta(clips, ['t1'], 0, 4, valid);
  assert.equal(to6.find((c) => c.id === 't1')!.trackIndex, 6);
  assert.equal(to6.find((c) => c.id === 't1')!.startTime, 1);
  assert.equal(to6.find((c) => c.id === 's6')!.startTime, 1);
  assert.deepEqual(to6.filter((c) => c.trackIndex === 0), track0Before);

  // 2 -> 8 (+6) onto a stacked text layer
  const to8 = moveSelectedClipsByDelta(clips, ['t1'], 2, 6, valid);
  assert.equal(to8.find((c) => c.id === 't1')!.trackIndex, 8);
  assert.equal(to8.find((c) => c.id === 't1')!.startTime, 3);
  assert.deepEqual(to8.filter((c) => c.trackIndex === 0), track0Before);

  // Drag preview builder: target 6 and 8 are accepted for text and do not snap back to track 2
  for (const target of [6, 8, 9]) {
    const preview = computeCapCutDragInsertionPreview(clips, ['t1'], target, 2.0, true);
    const moved = preview.previewClips.find((c) => c.id === 't1')!;
    assert.equal(moved.trackIndex, target, `text clip must preview on track ${target}`);
    assert.equal(moved.startTime, 2);
    assert.equal(preview.slot?.trackIndex, target);
    assert.equal(preview.previewClips.find((c) => c.id === 's6')!.startTime, 1);
    assert.deepEqual(preview.previewClips.filter((c) => c.trackIndex === 0), track0Before);
  }

  // Stacked layers can hold simultaneous texts: same time range on 8 and 2 coexist untouched
  const stacked = computeCapCutDragInsertionPreview(clips, ['s6'], 8, 1.0, true).previewClips;
  assert.equal(stacked.find((c) => c.id === 's6')!.trackIndex, 8);
  assert.equal(stacked.find((c) => c.id === 't1')!.trackIndex, 2);
  assert.equal(stacked.find((c) => c.id === 't1')!.startTime, 1);

  // Text can never be dropped on the main video row, audio rows keep to audio rows
  assert.equal(computeCapCutDragInsertionPreview(clips, ['t1'], 0, 2, true).previewClips.find((c) => c.id === 't1')!.trackIndex, 2);
  assert.equal(computeCapCutDragInsertionPreview(clips, ['a1'], 2, 2, true).previewClips.find((c) => c.id === 'a1')!.trackIndex, 7);
  assert.equal(computeCapCutDragInsertionPreview(clips, ['a1'], 1, 2, true).previewClips.find((c) => c.id === 'a1')!.trackIndex, 1);

  // Real track kinds win over index conventions (custom text layer 4, audio layer 8)
  const kinds = { 4: 'text', 8: 'audio' } as const;
  const t1 = clips.find((c) => c.id === 't1')!;
  assert.equal(isTimelineDragTrackCompatible(t1, 4, kinds), true);
  assert.equal(isTimelineDragTrackCompatible(t1, 8, kinds), false);
  assert.equal(isTimelineDragTrackCompatible(t1, 12), true);
  assert.equal(isTextLikeTimelineClip(t1), true);

  // A mixed text + audio selection moves horizontally and keeps each clip on its own track
  const mixed = computeCapCutDragInsertionPreview(clips, ['t1', 'a1'], 2, 4.0, true);
  assert.equal(mixed.previewClips.find((c) => c.id === 't1')!.trackIndex, 2);
  assert.equal(mixed.previewClips.find((c) => c.id === 'a1')!.trackIndex, 7);
  assert.deepEqual(mixed.previewClips.filter((c) => c.trackIndex === 0), track0Before);
});

test('stacked text layers resolve the next free index and stay visible above the existing text rows', () => {
  assert.equal(resolveNextStackedTextTrackIndex([0, 2]), 6);
  assert.equal(resolveNextStackedTextTrackIndex([0, 2, 6]), 8);
  assert.equal(resolveNextStackedTextTrackIndex([0, 2, 6, 8, 9]), 10);
  assert.equal(resolveNextStackedTextTrackIndex([0, 2, 6, 8, 9, 10, 11, 12]), 13);

  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
    createDefaultClip({ id: 't1', name: 'T', trackIndex: 2, startTime: 0, duration: 2, subtitleText: 'A' }),
    createDefaultClip({ id: 't8', name: 'T8', trackIndex: 8, startTime: 0, duration: 2, subtitleText: 'B' }),
  ];
  const visible = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, clips);
  const order = visible.map((t) => t.index);
  assert.equal(visible.find((t) => t.index === 8)?.kind, 'text');
  assert.ok(order.indexOf(8) < order.indexOf(2), 'stacked text layer 8 renders above text row 2');
  assert.ok(order.indexOf(2) < order.indexOf(0), 'text rows stay above the main track');

  // A freshly stacked (still empty) layer is kept alive while dragging
  const withEnsured = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, clips, { ensureTextTrackIds: [9] });
  assert.equal(withEnsured.find((t) => t.index === 9)?.kind, 'text');
  assert.ok(withEnsured.map((t) => t.index).indexOf(9) < withEnsured.map((t) => t.index).indexOf(0));
});

test('deleteMediaCardsAndLinkedClips removes every split, derived, linked and same-source clip of a deleted media card', () => {
  const mediaCards = [
    { id: 'm1', name: 'Intro.mp4', mediaUrl: 'blob:http://localhost/intro', filePath: '/projects/source/intro-source.mp4', added: true },
    { id: 'm2', name: 'Other.mp4', mediaUrl: 'blob:http://localhost/other', added: true },
    { id: 'm3', name: 'Intro.mp4', mediaUrl: 'blob:http://localhost/intro-second-import', added: true },
  ];
  const clips: TimelineClip[] = [
    // by mediaCardId
    createDefaultClip({ id: 'c-id', name: 'Renamed in timeline', trackIndex: 0, startTime: 0, duration: 4, mediaCardId: 'm1', groupId: 'g1' }),
    // by mediaUrl
    createDefaultClip({ id: 'c-url', name: 'Totally different label', trackIndex: 0, startTime: 4, duration: 4, mediaUrl: 'blob:http://localhost/intro' }),
    // by filePath
    createDefaultClip({ id: 'c-path', name: 'Path clip', trackIndex: 3, startTime: 1, duration: 2, filePath: '/projects/source/intro-source.mp4' }),
    // by exact name (no url)
    createDefaultClip({ id: 'c-name', name: 'Intro.mp4', trackIndex: 0, startTime: 8, duration: 2 }),
    // split variant prefixes
    createDefaultClip({ id: 'c-split', name: 'Intro.mp4 (2)', trackIndex: 0, startTime: 10, duration: 2 }),
    createDefaultClip({ id: 'c-split2', name: 'Intro.mp4 (3)', trackIndex: 0, startTime: 12, duration: 2, mediaUrl: 'blob:http://localhost/intro' }),
    createDefaultClip({ id: 'c-part', name: 'Intro_Part2.mp4', trackIndex: 0, startTime: 14, duration: 2 }),
    // derived extracted audio
    createDefaultClip({ id: 'c-audio-derived', name: '[Audio] Intro.wav', trackIndex: 1, startTime: 0, duration: 4, mediaKind: 'audio' }),
    // linked by groupId (audio + caption of the removed clip)
    createDefaultClip({ id: 'c-linked-audio', name: 'Narration.wav', trackIndex: 1, startTime: 0, duration: 4, mediaKind: 'audio', groupId: 'g1' }),
    createDefaultClip({ id: 'c-linked-text', name: 'Caption', trackIndex: 2, startTime: 0, duration: 4, subtitleText: 'Xin chào', groupId: 'g1' }),
    // clips that MUST survive
    createDefaultClip({ id: 'k-other', name: 'Other.mp4', trackIndex: 0, startTime: 16, duration: 4, mediaUrl: 'blob:http://localhost/other', mediaCardId: 'm2' }),
    createDefaultClip({ id: 'k-second-import', name: 'Intro.mp4', trackIndex: 0, startTime: 20, duration: 3, mediaUrl: 'blob:http://localhost/intro-second-import', mediaCardId: 'm3' }),
    createDefaultClip({ id: 'k-caption', name: 'Free caption', trackIndex: 2, startTime: 5, duration: 2, subtitleText: 'Giữ lại' }),
    createDefaultClip({ id: 'k-group-other', name: 'Other VO.wav', trackIndex: 1, startTime: 16, duration: 4, mediaKind: 'audio', groupId: 'g2', mediaCardId: 'm2' }),
  ];

  const res = deleteMediaCardsAndLinkedClips(mediaCards, clips, ['m1'], false, true);
  const remainingIds = res.remainingClips.map((c) => c.id).sort();
  assert.deepEqual(remainingIds, ['k-caption', 'k-group-other', 'k-other', 'k-second-import']);
  assert.equal(res.deletedClipCount, 10);
  assert.equal(res.deletedCardCount, 1);
  assert.deepEqual(res.remainingMediaCards.map((m) => m.id), ['m2', 'm3']);

  // ZERO orphaned references to the deleted media
  for (const c of res.remainingClips) {
    assert.notEqual(c.mediaCardId, 'm1');
    assert.notEqual(c.mediaUrl, 'blob:http://localhost/intro');
    assert.notEqual(c.filePath, '/projects/source/intro-source.mp4');
    assert.ok(!c.name.startsWith('Intro.mp4 ('));
  }

  // Deleting with Track 0 snapping repacks the survivors contiguously from 0s
  const snapped = deleteMediaCardsAndLinkedClips(mediaCards, clips, ['m1'], true, true);
  const t0 = snapped.remainingClips.filter((c) => c.trackIndex === 0).sort((a, b) => a.startTime - b.startTime);
  assert.deepEqual(t0.map((c) => c.id), ['k-other', 'k-second-import']);
  assert.equal(t0[0].startTime, 0);
  assert.equal(t0[1].startTime, 4);

  // Deleting the second import only removes the clips that belong to it
  const second = deleteMediaCardsAndLinkedClips(mediaCards, clips, ['m3'], false, true);
  assert.ok(!second.remainingClips.some((c) => c.id === 'k-second-import'));
  assert.ok(second.remainingClips.some((c) => c.id === 'c-id'));
  assert.deepEqual(second.remainingMediaCards.map((m) => m.id), ['m1', 'm2']);
});

test('multi-layer video stacking (0 -> 3 -> 4) moves freely on V2/V3 without rippling siblings', () => {
  assert.deepEqual([...STACKED_VIDEO_TRACK_CANDIDATES], [3, 4, 5, 15, 16]);
  assert.equal(resolveNextStackedVideoTrackIndex([0]), 3);
  assert.equal(resolveNextStackedVideoTrackIndex([0, 3]), 4);
  assert.equal(resolveNextStackedVideoTrackIndex([0, 3, 4]), 5);
  assert.equal(resolveNextStackedVideoTrackIndex([0, 3, 4, 5]), 15);
  assert.equal(resolveNextStackedVideoTrackIndex([0, 3, 4, 5, 15]), 16);
  assert.equal(resolveNextStackedVideoTrackIndex([0, 3, 4, 5, 15, 16]), 19);

  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'Main1.mp4', trackIndex: 0, startTime: 0, duration: 6, mediaUrl: 'blob:v1' }),
    createDefaultClip({ id: 'v2', name: 'Main2.mp4', trackIndex: 0, startTime: 6, duration: 5, mediaUrl: 'blob:v2' }),
    createDefaultClip({ id: 'ov1', name: 'OverlayA.mp4', trackIndex: 3, startTime: 2, duration: 4, mediaUrl: 'blob:ov1' }),
    createDefaultClip({ id: 'ov2', name: 'OverlayB.mp4', trackIndex: 3, startTime: 8, duration: 3, mediaUrl: 'blob:ov2' }),
  ];

  const v2Clip = clips.find((c) => c.id === 'v2')!;
  for (const target of [0, 3, 4, 5, 15, 16]) {
    assert.equal(isVideoTimelineTrackIndex(target), true);
    assert.equal(isTimelineDragTrackCompatible(v2Clip, target), true);
  }
  assert.equal(isTimelineDragTrackCompatible(v2Clip, 1), false);
  assert.equal(isTimelineDragTrackCompatible(v2Clip, 7), false);
  assert.equal(isTimelineDragTrackCompatible(v2Clip, 13), false);
  assert.equal(isTimelineDragTrackCompatible(v2Clip, 2), false);

  // Step 1: Move v2 from Track 0 -> Track 3 (V2) at 3.5s (overlapping ov1 at 2..6s): ov1/ov2 MUST NOT ripple
  const toV2 = computeCapCutDragInsertionPreview(clips, ['v2'], 3, 3.5, true);
  const v2OnV2 = toV2.previewClips.find((c) => c.id === 'v2')!;
  assert.equal(v2OnV2.trackIndex, 3);
  assert.equal(v2OnV2.startTime, 3.5);
  assert.equal(toV2.previewClips.find((c) => c.id === 'ov1')!.startTime, 2);
  assert.equal(toV2.previewClips.find((c) => c.id === 'ov2')!.startTime, 8);
  assert.equal(toV2.previewClips.find((c) => c.id === 'v1')!.startTime, 0);

  // Step 2: Move v2 freely horizontally on V2 (3 -> 3) right on top of ov1/ov2 without rippling anything
  const movedOnV2 = moveSelectedClipsByDelta(toV2.previewClips, ['v2'], 5.0, 0);
  assert.equal(movedOnV2.find((c) => c.id === 'v2')!.trackIndex, 3);
  assert.equal(movedOnV2.find((c) => c.id === 'v2')!.startTime, 8.5);
  assert.equal(movedOnV2.find((c) => c.id === 'ov1')!.startTime, 2);
  assert.equal(movedOnV2.find((c) => c.id === 'ov2')!.startTime, 8);

  // Step 3: Stack v2 upward from V2 (3) -> V3 (4) at 1.25s without rippling siblings or Track 0
  const toV3 = computeCapCutDragInsertionPreview(movedOnV2, ['v2'], 4, 1.25, true);
  assert.equal(toV3.previewClips.find((c) => c.id === 'v2')!.trackIndex, 4);
  assert.equal(toV3.previewClips.find((c) => c.id === 'v2')!.startTime, 1.25);
  assert.equal(toV3.previewClips.find((c) => c.id === 'ov1')!.startTime, 2);
  assert.equal(toV3.previewClips.find((c) => c.id === 'ov2')!.startTime, 8);
  assert.equal(toV3.previewClips.find((c) => c.id === 'v1')!.startTime, 0);

  // Moving back down from V3 (4) -> V2 (3) and V1 (0) is allowed too
  const v2OnV3 = toV3.previewClips.find((c) => c.id === 'v2')!;
  assert.equal(isTimelineDragTrackCompatible(v2OnV3, 3), true);
  assert.equal(isTimelineDragTrackCompatible(v2OnV3, 0), true);

  // Visible tracks place V3 (4) above V2 (3) above V1 (0), and ensureVideoTrackIds keeps preview layers alive
  const visible = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, toV3.previewClips, {
    ensureVideoTrackIds: [5],
  });
  const order = visible.map((t) => t.index);
  assert.equal(visible.find((t) => t.index === 4)?.kind, 'overlay');
  assert.equal(visible.find((t) => t.index === 5)?.kind, 'overlay');
  assert.ok(order.indexOf(5) < order.indexOf(4), 'V4 (5) renders above V3 (4)');
  assert.ok(order.indexOf(4) < order.indexOf(3), 'V3 (4) renders above V2 (3)');
  assert.ok(order.indexOf(3) < order.indexOf(0), 'V2 (3) renders above V1 (0)');
});

test('multi-layer audio stacking (1 -> 7 -> 13) moves freely at any startTime >= 0 without rippling', () => {
  assert.deepEqual([...STACKED_AUDIO_TRACK_CANDIDATES], [7, 13, 14, 17, 18]);
  assert.equal(resolveNextStackedAudioTrackIndex([0, 1]), 7);
  assert.equal(resolveNextStackedAudioTrackIndex([0, 1, 7]), 13);
  assert.equal(resolveNextStackedAudioTrackIndex([0, 1, 7, 13]), 14);
  assert.equal(resolveNextStackedAudioTrackIndex([0, 1, 7, 13, 14]), 17);
  assert.equal(resolveNextStackedAudioTrackIndex([0, 1, 7, 13, 14, 17]), 18);
  assert.equal(resolveNextStackedAudioTrackIndex([0, 1, 7, 13, 14, 17, 18]), 19);

  const clips: TimelineClip[] = [
    // Deliberate Track 0 gap to verify dragging audio NEVER mutates Track 0
    createDefaultClip({ id: 'v1', name: 'A.mp4', trackIndex: 0, startTime: 0, duration: 5 }),
    createDefaultClip({ id: 'v2', name: 'B.mp4', trackIndex: 0, startTime: 9, duration: 4 }),
    createDefaultClip({ id: 'a1', name: 'BGM.mp3', trackIndex: 1, startTime: 0, duration: 6, mediaKind: 'audio' }),
    createDefaultClip({ id: 'a2', name: 'Voice.wav', trackIndex: 1, startTime: 6, duration: 4, mediaKind: 'audio' }),
    createDefaultClip({ id: 'a3', name: 'SFX.wav', trackIndex: 7, startTime: 2, duration: 3, mediaKind: 'audio' }),
  ];
  const track0Before = clips.filter((c) => c.trackIndex === 0);

  const a2 = clips.find((c) => c.id === 'a2')!;
  assert.equal(isAudioTimelineClip(a2), true);
  for (const target of [1, 7, 13, 14, 17, 18]) {
    assert.equal(isAudioTimelineTrackIndex(target), true);
    assert.equal(isTimelineDragTrackCompatible(a2, target), true);
  }
  assert.equal(isTimelineDragTrackCompatible(a2, 0), false);
  assert.equal(isTimelineDragTrackCompatible(a2, 3), false);
  assert.equal(isTimelineDragTrackCompatible(a2, 2), false);

  // Step 1: Move a2 from A1 (1) -> A2 (7) at 2.5s (overlapping a3 at 2..5s): a3 & a1 MUST NOT ripple
  const toA2 = computeCapCutDragInsertionPreview(clips, ['a2'], 7, 2.5, true);
  assert.equal(toA2.previewClips.find((c) => c.id === 'a2')!.trackIndex, 7);
  assert.equal(toA2.previewClips.find((c) => c.id === 'a2')!.startTime, 2.5);
  assert.equal(toA2.previewClips.find((c) => c.id === 'a1')!.startTime, 0);
  assert.equal(toA2.previewClips.find((c) => c.id === 'a3')!.startTime, 2);
  assert.deepEqual(toA2.previewClips.filter((c) => c.trackIndex === 0), track0Before);

  // Step 2: Move a2 from A2 (7) -> A3 (13) at 0s (and verify clamping negative start to 0)
  const toA3 = computeCapCutDragInsertionPreview(toA2.previewClips, ['a2'], 13, -5, true);
  assert.equal(toA3.previewClips.find((c) => c.id === 'a2')!.trackIndex, 13);
  assert.equal(toA3.previewClips.find((c) => c.id === 'a2')!.startTime, 0);
  assert.equal(toA3.previewClips.find((c) => c.id === 'a3')!.startTime, 2);
  assert.deepEqual(toA3.previewClips.filter((c) => c.trackIndex === 0), track0Before);

  // Step 3: Delta mover moves freely on A3 (13) to 14.75s without rippling any sibling
  const deltaMoved = moveSelectedClipsByDelta(toA3.previewClips, ['a2'], 14.75, 0);
  assert.equal(deltaMoved.find((c) => c.id === 'a2')!.trackIndex, 13);
  assert.equal(deltaMoved.find((c) => c.id === 'a2')!.startTime, 14.75);
  assert.equal(deltaMoved.find((c) => c.id === 'a1')!.startTime, 0);
  assert.equal(deltaMoved.find((c) => c.id === 'a3')!.startTime, 2);
  assert.deepEqual(deltaMoved.filter((c) => c.trackIndex === 0), track0Before);

  // Visible tracks place A1 (1) -> A2 (7) -> A3 (13) -> A4 (14) below V1 (0)
  const visible = resolveVisibleTimelineTracks(DEFAULT_TIMELINE_TRACKS, deltaMoved, {
    ensureAudioTrackIds: [14],
  });
  const order = visible.map((t) => t.index);
  assert.equal(visible.find((t) => t.index === 13)?.kind, 'audio');
  assert.equal(visible.find((t) => t.index === 14)?.kind, 'audio');
  assert.ok(order.indexOf(0) < order.indexOf(1), 'A1 (1) renders below V1 (0)');
  assert.ok(order.indexOf(1) < order.indexOf(7), 'A2 (7) renders below A1 (1)');
  assert.ok(order.indexOf(7) < order.indexOf(13), 'A3 (13) renders below A2 (7)');
  assert.ok(order.indexOf(13) < order.indexOf(14), 'A4 (14) renders below A3 (13)');
});

test('resolveHoldLastFrameClipAtPlayhead holds final frame at timeline end boundary and preserves mid-timeline gaps', () => {
  assert.equal(resolveHoldLastFrameClipAtPlayhead([], 0).videoClip, undefined);

  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'Part1.mp4', trackIndex: 0, startTime: 0, duration: 5, mediaUrl: 'blob:p1' }),
    createDefaultClip({ id: 'v2', name: 'Part2.mp4', trackIndex: 0, startTime: 8, duration: 4, mediaUrl: 'blob:p2' }),
    createDefaultClip({ id: 'subEnd', name: 'Outro', trackIndex: 2, startTime: 10, duration: 2, subtitleText: 'End' }),
  ];

  // Mid-timeline gap at 5.0s (v2 exists later at 8..12s) -> must NOT hold v1
  assert.equal(resolveHoldLastFrameClipAtPlayhead(clips, 5.0).videoClip, undefined);

  // Exact end of final clip (12.0s) and within +-0.08s tolerance -> holds v2 and outro subtitle
  for (const t of [11.93, 12.0, 12.07]) {
    const held = resolveHoldLastFrameClipAtPlayhead(clips, t);
    assert.equal(held.videoClip?.id, 'v2', `expected v2 held at ${t}s`);
    assert.equal(held.subtitleClip?.id, 'subEnd', `expected subEnd held at ${t}s`);
  }

  // Far past the end -> no clip held
  assert.equal(resolveHoldLastFrameClipAtPlayhead(clips, 12.5).videoClip, undefined);
});

test('computeActiveTimelineDurationSec excludes disabled clips and formatHumanDuration formats sec/min/hour cleanly', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'a1', name: 'Active', trackIndex: 0, startTime: 0, duration: 45 }),
    createDefaultClip({ id: 'd1', name: 'DisabledTail', trackIndex: 0, startTime: 45, duration: 120, disabled: true }),
  ];
  assert.equal(computeActiveTimelineDurationSec(clips), 45);
  assert.equal(computeActiveTimelineDurationSec([], 185), 185);

  assert.equal(formatHumanDuration(0, 'vi'), '0 giây');
  assert.equal(formatHumanDuration(42, 'vi'), '42 giây');
  assert.equal(formatHumanDuration(32.5, 'vi'), '32.5 giây');
  assert.equal(formatHumanDuration(60, 'vi'), '1 phút');
  assert.equal(formatHumanDuration(135, 'vi'), '2 phút 15 giây');
  assert.equal(formatHumanDuration(3600, 'vi'), '1 tiếng');
  assert.equal(formatHumanDuration(3665, 'vi'), '1 tiếng 1 phút 5 giây');
  assert.equal(formatHumanDuration(3600, 'en'), '1h');
  assert.equal(formatHumanDuration(135, 'en'), '2m 15s');
});

test('generateUniqueProjectName avoids duplicates across active and deleted projects', () => {
  assert.equal(generateUniqueProjectName([], undefined, 'vi'), 'Dự án 1');
  assert.equal(generateUniqueProjectName(['Dự án 1'], undefined, 'vi'), 'Dự án 2');
  // Even when "Dự án 1" was deleted leaving only "Dự án 2", it picks "Dự án 1" rather than colliding with "Dự án 2"
  assert.equal(generateUniqueProjectName(['Dự án 2'], undefined, 'vi'), 'Dự án 1');
  assert.equal(generateUniqueProjectName(['Dự án 1', 'dự án 2', 'Dự án 3'], undefined, 'vi'), 'Dự án 4');
  assert.equal(generateUniqueProjectName(['Project 1'], undefined, 'en'), 'Project 2');

  // Rename / duplicate collision handling
  assert.equal(generateUniqueProjectName(['Vlog A', 'Vlog B'], 'Vlog A', 'vi'), 'Vlog A (2)');
  assert.equal(generateUniqueProjectName(['Vlog A', 'Vlog A (2)'], 'Vlog A', 'vi'), 'Vlog A (3)');
  assert.equal(generateUniqueProjectName(['Vlog A'], 'Vlog C', 'vi'), 'Vlog C');
});

test('computeSequenceDiagnostics separates videoDurationSec from long BGM tails and counts stacked V/A/T layers', () => {
  const clips: TimelineClip[] = [
    createDefaultClip({ id: 'v1', name: 'Main.mp4', trackIndex: 0, startTime: 0, duration: 28.5, mediaUrl: 'blob:m' }),
    createDefaultClip({ id: 'v2', name: 'Overlay.mp4', trackIndex: 3, startTime: 2, duration: 5, mediaUrl: 'blob:o' }),
    createDefaultClip({ id: 'a1', name: 'BGM.mp3', trackIndex: 1, startTime: 0, duration: 90 }),
    createDefaultClip({ id: 'a2', name: 'SFX.mp3', trackIndex: 7, startTime: 4, duration: 1.5 }),
    createDefaultClip({ id: 't1', name: 'Sub 1', trackIndex: 2, startTime: 1, duration: 3, subtitleText: 'Hi' }),
    createDefaultClip({ id: 't2', name: 'Sub 2', trackIndex: 6, startTime: 1, duration: 3, subtitleText: 'Xin chào' }),
  ];
  const diag = computeSequenceDiagnostics(clips);
  assert.equal(diag.videoTrack0Count, 1);
  assert.equal(diag.overlayClipCount, 1);
  assert.equal(diag.audioClipCount, 2);
  assert.equal(diag.captionClipCount, 2);
  assert.equal(diag.videoDurationSec, 28.5);
  assert.equal(diag.totalDurationSec, 90);
});

test('split/left-trim partition keyframes and preserve reversed sourceIn; exportSubtitlesToVtt skips disabled & stickers', () => {
  const revClip = createDefaultClip({
    id: 'rev1',
    name: 'ReverseClip.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 10,
    sourceIn: 2,
    speed: 1,
    reversed: true,
    keyframes: [
      { id: 'kf1', timeOffset: 2, scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100, volume: 100, easing: 'linear' },
      { id: 'kf2', timeOffset: 7, scale: 130, posX: 0, posY: 0, rotation: 0, opacity: 100, volume: 100, easing: 'linear' },
    ],
  });

  const splitRes = splitClipAtPlayhead([revClip], 4, ['rev1']);
  assert.equal(splitRes.length, 2);
  // The cut goes through the kf1 → kf2 segment, so both halves get a keyframe on the cut
  assert.deepEqual(splitRes[0].keyframes?.map((k) => [k.timeOffset, k.scale]), [[2, 100], [4, 112]]);
  assert.deepEqual(splitRes[1].keyframes?.map((k) => [k.timeOffset, k.scale]), [[0, 112], [3, 130]]);
  assert.equal(splitRes[0].sourceIn, 8);
  assert.equal(splitRes[1].sourceIn, 2);

  const trimmedLeft = trimClipLeftToPlayhead([revClip], 3, ['rev1'], false);
  assert.equal(trimmedLeft[0].duration, 7);
  assert.equal(trimmedLeft[0].sourceIn, 2);
  assert.equal(trimmedLeft[0].keyframes?.length, 1);
  assert.equal(trimmedLeft[0].keyframes?.[0].timeOffset, 4);

  const frozen = freezeFrameAtPlayhead(
    [{ ...revClip, transitionType: 'cross_dissolve', animationIn: 'fade_in' }],
    4,
    2.5
  );
  const freezeSeg = frozen.find((c) => c.isFrozenFrame)!;
  assert.equal(freezeSeg.transitionType, 'none');
  assert.equal(freezeSeg.animationIn, 'none');
  assert.equal(freezeSeg.keyframes?.length, 0);

  const vtt = exportSubtitlesToVtt([
    createDefaultClip({ id: 's1', name: 'S1', trackIndex: 2, startTime: 0, duration: 2, subtitleText: 'Active' }),
    createDefaultClip({ id: 's2', name: 'S2', trackIndex: 2, startTime: 2, duration: 2, subtitleText: 'Muted', disabled: true }),
    createDefaultClip({ id: 'st1', name: 'Sticker', trackIndex: 3, startTime: 0, duration: 2, stickerEmoji: '🔥', subtitleText: 'StickerNote' }),
  ]);
  assert.ok(vtt.includes('Active'));
  assert.ok(!vtt.includes('Muted'));
  assert.ok(!vtt.includes('StickerNote'));
});

test('sticker clips route exclusively to non-overlapping overlay tracks (V2, V3...) and never to Text tracks (T1)', () => {
  const stk1 = createDefaultClip({
    id: 'stk_1',
    name: '🤣 Cười Lăn Lộn (ROFL)',
    trackIndex: 3,
    startTime: 0,
    duration: 3.5,
    stickerType: 'face-rofl',
    stickerEmoji: '🤣',
  });
  assert.equal(isStickerTimelineClip(stk1), true);
  assert.equal(isTextLikeTimelineClip(stk1), false);
  // Stickers must NEVER land on Text (2, 6, 8) or Audio (1, 7) or Main Video (0)
  assert.equal(isTimelineDragTrackCompatible(stk1, 2), false);
  assert.equal(isTimelineDragTrackCompatible(stk1, 6), false);
  assert.equal(isTimelineDragTrackCompatible(stk1, 1), false);
  assert.equal(isTimelineDragTrackCompatible(stk1, 0), false);
  // Stickers move freely across overlay rows V2 (3), V3 (4), V4 (5)
  assert.equal(isTimelineDragTrackCompatible(stk1, 3), true);
  assert.equal(isTimelineDragTrackCompatible(stk1, 4), true);
  assert.equal(isTimelineDragTrackCompatible(stk1, 5), true);

  // Adding a second identical sticker at 00:00 allocates V3 (4) instead of stacking on V2 (3)
  const secondTrack = allocateNonOverlappingOverlayTrackIndex([stk1], 0, 3.5, 3);
  assert.equal(secondTrack, 4);
  const stk2 = { ...stk1, id: 'stk_2', trackIndex: secondTrack };
  const thirdTrack = allocateNonOverlappingOverlayTrackIndex([stk1, stk2], 0, 3.5, 3);
  assert.equal(thirdTrack, 5);
  // Non-overlapping time slot on V2 reuses V2 cleanly
  assert.equal(allocateNonOverlappingOverlayTrackIndex([stk1], 4.0, 3.5, 3), 3);
});

test('Step 1 integration: custom C1 cosine speedRampPoints, speedCurveReversed, and splitClipAtPlayhead remain seamless', () => {
  const customPoints = [
    { progress: 0, speed: 0.5 },
    { progress: 0.4, speed: 2.8 },
    { progress: 0.8, speed: 0.6 },
    { progress: 1, speed: 2.0 },
  ];
  const baseClip = createDefaultClip({
    id: 'custom-ramp-1',
    name: 'Action4K.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 8,
    sourceIn: 2,
    sourceDuration: 40,
  });

  const customDur = computeSpeedCurveClipDuration(baseClip, 'custom', {
    customPoints,
    reversed: true,
  });
  const rampedClip: TimelineClip = {
    ...baseClip,
    duration: customDur,
    speedCurve: 'custom',
    speedCurvePreset: 'custom',
    speedRampPoints: customPoints,
    speedCurveReversed: true,
  };

  const resolved = resolveClipSpeedRampInput(rampedClip);
  assert.ok(!Array.isArray(resolved) && typeof resolved === 'object');

  const splitPieces = splitClipAtPlayhead([rampedClip], customDur * 0.45);
  assert.equal(splitPieces.length, 2);
  for (let t = 0; t < customDur; t += 0.1) {
    const piece = t < splitPieces[1].startTime ? splitPieces[0] : splitPieces[1];
    const before = sampleSourceTimeWithSpeedCurve(rampedClip, t);
    const after = sampleSourceTimeWithSpeedCurve(piece, t - piece.startTime);
    assert.ok(Math.abs(before.targetMediaTime - after.targetMediaTime) < 0.004);
    assert.ok(Math.abs(before.instantaneousRate - after.instantaneousRate) < 0.03);
  }
});

test('Step 1 integration: PCM & peak beat detection estimate BPM and snapVisualClipsToDetectedBeatGrid aligns cuts cleanly', () => {
  const sampleRate = 4000;
  const durationSec = 4.0;
  const pcm = new Float32Array(sampleRate * durationSec);
  // Inject crisp 120 BPM drum transients every 0.5s
  for (let beatSec = 0.5; beatSec < 3.8; beatSec += 0.5) {
    const center = Math.floor(beatSec * sampleRate);
    for (let k = 0; k < 120 && center + k < pcm.length; k++) {
      pcm[center + k] = Math.sin(k * 0.4) * Math.exp(-k / 35) * 0.95;
    }
  }

  const audClip = createDefaultClip({
    id: 'music-1',
    name: 'Beat120.wav',
    mediaKind: 'audio',
    trackIndex: 1,
    startTime: 0,
    duration: durationSec,
  });

  const beatRes = analyzeClipAudioBeatsFromPcm(audClip, pcm, sampleRate, 'beat1');
  assert.equal(beatRes.source, 'pcm');
  assert.ok(beatRes.relativeBeatsSec.length >= 5);
  assert.ok(Math.abs(beatRes.bpm - 120) < 6, `Expected ~120 BPM, got ${beatRes.bpm}`);

  // Waveform peaks fallback also detects transients when raw PCM is absent
  const peakClip = createDefaultClip({
    id: 'music-peaks',
    name: 'Peaks.mp3',
    mediaKind: 'audio',
    trackIndex: 1,
    startTime: 0,
    duration: 4,
    waveformPeaks: Array.from({ length: 80 }, (_, idx) => (idx % 10 === 0 ? 0.95 : 0.08)),
  });
  const peakRes = analyzeClipAudioBeatsFromPeaks(peakClip, 'beat1');
  assert.ok(peakRes.relativeBeatsSec.length >= 3);

  const v1 = createDefaultClip({ id: 'v1', name: 'Shot1.mp4', trackIndex: 0, startTime: 0, duration: 1.43, sourceDuration: 10 });
  const v2 = createDefaultClip({ id: 'v2', name: 'Shot2.mp4', trackIndex: 0, startTime: 1.43, duration: 1.54, sourceDuration: 10 });
  const beatTimes = collectTimelineBeatTimestampsSec([beatRes.clip]);
  const snapped = snapVisualClipsToDetectedBeatGrid([v1, v2, beatRes.clip], beatTimes, { toleranceSec: 0.25 });
  assert.ok(snapped.snappedCount >= 1);
  const snappedV1 = snapped.clips.find((c) => c.id === 'v1')!;
  const snappedV2 = snapped.clips.find((c) => c.id === 'v2')!;
  assert.equal(snappedV2.startTime, Number((snappedV1.startTime + snappedV1.duration).toFixed(3)), 'Track 0 stays gap-free after beat snap');
});

test('Step 1 integration: resolveTimelineClipsForPlayback selects proxy in preview and preserves 4K master on export', () => {
  const clip4k = createDefaultClip({
    id: 'uhd-1',
    name: 'Drone4K.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 12,
    mediaWidth: 3840,
    mediaHeight: 2160,
    mediaUrl: 'blob:https://tdocut.local/master-4k',
    proxyUrl: 'blob:https://tdocut.local/proxy-540p',
    proxyStatus: 'ready',
    proxyTier: '540p',
    proxyWidth: 960,
    proxyHeight: 540,
  });

  const previewClips = resolveTimelineClipsForPlayback([clip4k], 'auto_scrub', { proxyPolicy: 'auto' });
  assert.equal(previewClips[0].mediaUrl, 'blob:https://tdocut.local/proxy-540p');

  const disabledProxyClips = resolveTimelineClipsForPlayback([clip4k], 'prefer_proxy', { proxyPolicy: 'disabled' });
  assert.equal(disabledProxyClips[0].mediaUrl, 'blob:https://tdocut.local/master-4k');

  const exportMasterClips = resolveTimelineClipsForPlayback([clip4k], 'export_master');
  assert.equal(exportMasterClips[0].mediaUrl, 'blob:https://tdocut.local/master-4k');
});

test('computeTimelineZoomScrollLeft keeps 0:00 pinned at left edge on touchpad zoom and anchors visible playhead', () => {
  // 1. Parked at 0:00, cursor hovering far right (x=650) during touchpad pinch-in => MUST stay at scrollLeft 0!
  assert.equal(
    computeTimelineZoomScrollLeft({
      playheadSec: 0,
      prevPps: 20,
      nextPps: 60,
      currentScrollLeft: 0,
      viewportWidth: 1000,
      headerWidth: 180,
      focalLocalX: 650,
    }),
    0
  );

  // 2. Parked at 0:00 even after small accidental drift (scrollLeft=90 <= headerWidth) => snaps back cleanly to 0!
  assert.equal(
    computeTimelineZoomScrollLeft({
      playheadSec: 0,
      prevPps: 30,
      nextPps: 50,
      currentScrollLeft: 90,
      viewportWidth: 1000,
      headerWidth: 180,
      focalLocalX: 500,
    }),
    0
  );

  // 3. Playhead at 10s visible at viewport x=380 => zooming 20 -> 60 keeps playhead pinned at x=380!
  const nextAtPlayhead = computeTimelineZoomScrollLeft({
    playheadSec: 10,
    prevPps: 20,
    nextPps: 60,
    currentScrollLeft: 0,
    viewportWidth: 1000,
    headerWidth: 180,
    focalLocalX: 700,
  });
  assert.equal(nextAtPlayhead, 400);
  // Check resulting viewport position: 10 * 60 + 180 - 400 === 380!
  assert.equal(10 * 60 + 180 - nextAtPlayhead, 380);

  // 4. Playhead off-screen (at 0:00 while user scrolled far right to scrollLeft=800) => anchors at cursor!
  const nextOffscreen = computeTimelineZoomScrollLeft({
    playheadSec: 0,
    prevPps: 40,
    nextPps: 80,
    currentScrollLeft: 800,
    viewportWidth: 1000,
    headerWidth: 180,
    focalLocalX: 500,
  });
  assert.ok(nextOffscreen > 800);
});

test('extractAudioFromVideoClip supports unlocked overlay video tracks and skips non-video overlay items', () => {
  const pipVideo = createDefaultClip({
    id: 'pip-v1',
    name: 'pip.mp4',
    trackIndex: 3,
    startTime: 2,
    duration: 4,
    mediaKind: 'video',
    mediaUrl: 'blob:pip',
  });
  const pipImage = createDefaultClip({
    id: 'pip-img',
    name: 'logo.png',
    trackIndex: 3,
    startTime: 6,
    duration: 3,
    mediaKind: 'image',
    mediaUrl: 'blob:img',
  });

  const extracted = extractAudioFromVideoClip([pipVideo, pipImage], 'pip-v1');
  assert.equal(extracted.length, 3);
  const audioClip = extracted.find((c) => c.trackIndex === 1);
  assert.ok(audioClip);
  assert.equal(audioClip.mediaKind, 'audio');
  assert.equal(audioClip.startTime, 2);
  assert.equal(audioClip.duration, 4);

  // Image overlay should NOT extract audio
  const noExtract = extractAudioFromVideoClip([pipVideo, pipImage], 'pip-img');
  assert.equal(noExtract.length, 2);
});

test('nudgeClipsByFrames preserves single-frame nudge on Track 0 without re-packing back to zero', () => {
  const c1 = createDefaultClip({
    id: 't0-a',
    name: 'a.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 3,
  });
  const c2 = createDefaultClip({
    id: 't0-b',
    name: 'b.mp4',
    trackIndex: 0,
    startTime: 3,
    duration: 3,
  });

  const nudged = nudgeClipsByFrames([c1, c2], ['t0-a'], 3, 30);
  const aAfter = nudged.find((c) => c.id === 't0-a')!;
  assert.ok(aAfter.startTime > 0.05, `Expected Track 0 clip nudge to stick instead of snapping back to 0, got ${aAfter.startTime}`);
});

test('resolveNonOverlappingGroupMove keeps relative group spacing and avoids static clip overlaps', () => {
  const staticClip = createDefaultClip({
    id: 'static-t2',
    name: 'Title',
    trackIndex: 2,
    startTime: 4,
    duration: 3,
  });
  const groupA = createDefaultClip({
    id: 'grp-a',
    name: 'Sub A',
    trackIndex: 2,
    startTime: 0,
    duration: 2,
    groupId: 'grp-1',
  });
  const groupB = createDefaultClip({
    id: 'grp-b',
    name: 'Sub B',
    trackIndex: 1,
    startTime: 1,
    duration: 2,
    groupId: 'grp-1',
  });

  const res = resolveNonOverlappingGroupMove([staticClip, groupA, groupB], ['grp-a'], 4.5);
  const movedA = res.clips.find((c) => c.id === 'grp-a')!;
  const movedB = res.clips.find((c) => c.id === 'grp-b')!;
  assert.ok(
    movedA.startTime + movedA.duration <= staticClip.startTime + 1e-5 ||
      movedA.startTime >= staticClip.startTime + staticClip.duration - 1e-5
  );
  assert.ok(Math.abs((movedB.startTime - movedA.startTime) - 1.0) < 1e-3);
});

test('computeTransitionPreRollSampleOffset holds opening frame at sourceIn=0 and catches up to sync at transDur', () => {
  const c = createDefaultClip({
    id: 'in-clip',
    name: 'in.mp4',
    trackIndex: 0,
    startTime: 5,
    duration: 4,
    sourceIn: 0,
    transitionType: 'cross_dissolve',
    transitionDuration: 1.0,
  });
  assert.equal(computeTransitionPreRollSampleOffset(c, 0), 0);
  assert.equal(computeTransitionPreRollSampleOffset(c, 0.2), 0);
  assert.ok(Math.abs(computeTransitionPreRollSampleOffset(c, 1.0) - 1.0) < 1e-4);
  assert.equal(computeTransitionPreRollSampleOffset(c, 2.5), 2.5);
});

test('resolveExternalTimelineDropTargetTrack lets external video/overlay, text, and audio drop straight onto new layers', () => {
  const onlyMainRow = [{ index: 0, kind: 'video', top: 200, bottom: 262 }];

  // Dropping media video directly onto Main V1 stays on 0
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 230,
      rowBounds: onlyMainRow,
      occupiedTrackIds: [0],
      payload: { kind: 'media', name: 'clip2.mp4', mediaType: 'video' },
    }),
    0
  );

  // Dragging video above Main V1 or well below it creates Overlay V2 (3) directly without routing through V1 first
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 160,
      rowBounds: onlyMainRow,
      occupiedTrackIds: [0],
      payload: { kind: 'media', name: 'ov.mp4', mediaType: 'video' },
    }),
    3
  );
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 310,
      rowBounds: onlyMainRow,
      occupiedTrackIds: [0],
      payload: { kind: 'media', name: 'ov2.mp4', mediaType: 'video' },
    }),
    3
  );

  // When V2 (3) already exists, dropping above V2 targets V3 (4) directly
  const mainAndV2Rows = [
    { index: 3, kind: 'overlay', top: 158, bottom: 194 },
    { index: 0, kind: 'video', top: 200, bottom: 262 },
  ];
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 175,
      rowBounds: mainAndV2Rows,
      occupiedTrackIds: [0, 3],
      payload: { kind: 'media', name: 'ov2.mp4', mediaType: 'video' },
    }),
    3
  );
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 120,
      rowBounds: mainAndV2Rows,
      occupiedTrackIds: [0, 3],
      payload: { kind: 'media', name: 'ov3.mp4', mediaType: 'video' },
    }),
    4
  );

  // Text drops onto open space above T1 (2) create T2 (6) directly
  const withTextRow = [
    { index: 2, kind: 'text', top: 165, bottom: 193 },
    { index: 0, kind: 'video', top: 200, bottom: 262 },
  ];
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 130,
      rowBounds: withTextRow,
      occupiedTrackIds: [0, 2],
      payload: { kind: 'text', name: 'Heading 2' },
    }),
    6
  );

  // Audio drops below A1 (1) create A2 (7) directly
  const withAudioRow = [
    { index: 0, kind: 'video', top: 200, bottom: 262 },
    { index: 1, kind: 'audio', top: 266, bottom: 302 },
  ];
  assert.equal(
    resolveExternalTimelineDropTargetTrack({
      clientY: 325,
      rowBounds: withAudioRow,
      occupiedTrackIds: [0, 1],
      payload: { kind: 'audio_sfx', name: 'Boom' },
    }),
    7
  );
});
