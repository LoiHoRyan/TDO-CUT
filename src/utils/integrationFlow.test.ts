import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import { executeAgentToolPlan } from './aiAgentEngine.ts';
import { computeTimelineDiff, revertSingleDiffEntry } from './timelineDiff.ts';
import { serializeProjectBackup, parseProjectBackup, type StoredProject } from './projectDatabase.ts';
import { handleMcpJsonRpcRequest } from '../../mcp/tdocut_mcp_server.ts';
import {
  collectTimelineSnapPoints,
  snapRangeToTargets,
  detectTrackCollisions,
  computeRulerTickIntervals,
  formatTimecodeCompact,
} from './snapGuides.ts';
import {
  generateKenBurnsKeyframes,
  generateHandheldShakeKeyframes,
  sampleKeyframeValue,
} from './keyframePresets.ts';
import {
  serializeSubtitlesToSrt,
  serializeSubtitlesToVtt,
  serializeBilingualAss,
  serializeBilingualTranscript,
} from './subtitleExporter.ts';
import {
  applyDialogueDuckingEnvelope,
  applyFadeEnvelope,
  normalizePcmToTargetLufs,
  computePeakDbfs,
} from './audioMastering.ts';
import {
  buildNamedCubeLut,
  parseCube3dLut,
  sampleCubeLutTrilinear,
  applyCubeLutToRgba,
} from './lutPresets.ts';
import {
  estimateOutputDurationForSpeedCurve,
  integrateSourceTimeAtTimelineSec,
  reverseSpeedCurve,
  getSpeedCurveAverageMultiplier,
} from './speedRampCurves.ts';

test('end-to-end director editing pipeline: Agent plan -> Diff -> Revert -> Backup -> MCP round-trip', () => {
  const baseline = [
    createDefaultClip({ id: 'base_1', name: 'IntroShot.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
  ];

  // 1. Agent proposes edits across video, caption, Motif overlay & Tack review pin
  const proposal = executeAgentToolPlan(
    baseline,
    [],
    [
      { tool: 'split_clip', args: { timeSec: 5, trackIndex: 0 } },
      { tool: 'add_text', args: { text: 'Opening Hook', startTime: 0.2, duration: 2.8 } },
      { tool: 'add_motif', args: { presetId: 'kpi_card', startTime: 1, duration: 3, title: 'Views 2.4M' } },
      { tool: 'add_tack', args: { startTime: 5, title: 'Tighten seam', comment: 'Verify audio transition' } },
    ],
    'Prepared rough cut + overlays',
    'IntegrationVerifier'
  );

  assert.equal(proposal.addedTacks.length, 1);
  assert.ok(proposal.proposedClips.length >= 4);

  // 2. Inspect Timeline Diff and selectively revert only the injected Motif overlay
  const diffBeforeRevert = computeTimelineDiff(baseline, proposal.proposedClips);
  assert.ok(diffBeforeRevert.hasChanges);
  assert.ok(diffBeforeRevert.addedCount >= 3);

  const motifClip = proposal.proposedClips.find((c) => c.motifConfig?.presetId === 'kpi_card');
  assert.ok(motifClip, 'expected kpi_card Motif overlay clip');

  const afterPartialRevert = revertSingleDiffEntry(baseline, proposal.proposedClips, motifClip.id);
  assert.equal(afterPartialRevert.some((c) => c.id === motifClip.id), false);
  assert.ok(afterPartialRevert.some((c) => c.subtitleText === 'Opening Hook'));

  // 3. Serialize & parse project backup round-trip preserving tacks metadata
  const project: StoredProject = {
    id: 'proj-e2e-1',
    name: 'E2E Pipeline Project',
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T01:00:00.000Z',
    aspectRatio: '9:16',
    durationSec: 10,
    clips: afterPartialRevert,
    metadata: { tacks: proposal.addedTacks },
    version: 1,
  };

  const backupJson = serializeProjectBackup(project);
  const restored = parseProjectBackup(backupJson);
  assert.ok(restored);
  assert.equal(restored.clips.length, afterPartialRevert.length);
  assert.equal(restored.metadata?.tacks?.length, 1);

  // 4. Forward restored clips into MCP tools/call to verify diff & FFmpeg verification cmd
  const mcpDiffRes = handleMcpJsonRpcRequest({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'compute_timeline_diff',
      arguments: { beforeClips: baseline, afterClips: restored.clips },
    },
  });
  assert.equal(mcpDiffRes.result?.structuredContent?.hasChanges, true);
});

test('cross-module post-production flow: snapGuides + speedRampCurves + keyframePresets + lutPresets + audioMastering + subtitleExporter', () => {
  // 1. Speed Ramp Curves: calculate output duration for a 9.0s hero-time source clip & verify monotonic source mapping
  const sourceDurSec = 9.0;
  const heroDurationSec = estimateOutputDurationForSpeedCurve(sourceDurSec, 'hero');
  assert.ok(heroDurationSec > 2 && heroDurationSec < 20);

  let prevSrcTime = -1;
  for (let step = 0; step <= 8; step++) {
    const tOut = (heroDurationSec * step) / 8;
    const srcTime = integrateSourceTimeAtTimelineSec(tOut, heroDurationSec, 'hero', { sourceInSec: 1.5 });
    assert.ok(srcTime > prevSrcTime, 'integrated source time must increase strictly monotonically');
    prevSrcTime = srcTime;
  }
  const reversedHero = reverseSpeedCurve('hero');
  assert.ok(
    Math.abs(getSpeedCurveAverageMultiplier('hero') - getSpeedCurveAverageMultiplier(reversedHero)) < 1e-6
  );

  // 2. Snap Guides: snap B-roll & subtitle clip cleanly to a marker/beat boundary without track collisions
  const mainClip = createDefaultClip({
    id: 'main_1',
    name: 'A-Roll.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 12,
  });
  const snapPoints = collectTimelineSnapPoints({
    clips: [mainClip],
    playheadTimeSec: 2.0,
    markers: [{ id: 'm_drop', timeSec: 4.0, label: 'Beat Drop' }],
    beatTimesSec: [2.0, 4.0, 6.0, 8.0],
    gridStepSec: 0.5,
    gridRangeStartSec: 0,
    gridRangeEndSec: 12,
  });
  assert.ok(snapPoints.some((p) => p.kind === 'marker' && p.timeSec === 4.0));

  const snapRes = snapRangeToTargets(3.94, heroDurationSec, snapPoints, {
    pixelsPerSecond: 100,
    snapTolerancePx: 12,
  });
  assert.equal(snapRes.snapped, true);
  assert.equal(snapRes.snappedStartSec, 4.0);
  assert.equal(snapRes.guideLineTimeSec, 4.0);

  const ruler = computeRulerTickIntervals({
    totalDurationSec: 12,
    pixelsPerSecond: 100,
    fps: 30,
  });
  assert.ok(ruler.ticks.some((t) => t.isMajor));
  assert.equal(formatTimecodeCompact(snapRes.snappedStartSec), '00:04');

  // 3. Keyframe Presets: generate Ken Burns push-in & handheld shake keyframes for snapped B-roll
  const kbKeyframes = generateKenBurnsKeyframes({
    durationSec: heroDurationSec,
    direction: 'zoom-in',
    startScale: 100,
    endScale: 118,
    easing: 'ease_out',
  });
  const shakeKeyframes = generateHandheldShakeKeyframes({
    durationSec: heroDurationSec,
    frequencyHz: 4,
    amplitudePx: 8,
    seed: 77,
  });
  assert.ok(shakeKeyframes.length >= 4);

  const midKb = sampleKeyframeValue(kbKeyframes, heroDurationSec * 0.5);
  const endKb = sampleKeyframeValue(kbKeyframes, heroDurationSec);
  assert.ok(midKb.scale > 100 && midKb.scale < 118);
  assert.equal(endKb.scale, 118);

  const bRollClip = createDefaultClip({
    id: 'pip_broll',
    name: 'HeroBroll.mp4',
    trackIndex: 3,
    startTime: snapRes.snappedStartSec,
    duration: heroDurationSec,
    keyframes: kbKeyframes.map((k, idx) => ({
      ...k,
      id: k.id ?? `kb_${idx}`,
      easing: k.easing === 'ease_out' ? 'ease_out' : 'linear',
    })),
  });

  const collisionReport = detectTrackCollisions([mainClip, bRollClip]);
  assert.equal(collisionReport.hasCollisions, false);

  // 4. 3D LUT Presets: build .cube text, parse back, sample trilinear & grade synthetic RGBA frame
  const cubeText = buildNamedCubeLut('teal_orange', 9);
  const parsedLut = parseCube3dLut(cubeText);
  assert.equal(parsedLut.size, 9);

  const [idR, idG, idB] = sampleCubeLutTrilinear(parsedLut, 0.5, 0.5, 0.5, 0);
  assert.ok(Math.abs(idR - 0.5) < 1e-6 && Math.abs(idG - 0.5) < 1e-6 && Math.abs(idB - 0.5) < 1e-6);

  const rawFrame = new Uint8ClampedArray([
    180, 120, 90, 255,
    30, 50, 80, 128,
  ]);
  const gradedFrame = applyCubeLutToRgba(rawFrame, parsedLut, 0.85);
  assert.equal(gradedFrame.length, rawFrame.length);
  assert.equal(gradedFrame[3], 255);
  assert.equal(gradedFrame[7], 128);
  assert.notEqual(gradedFrame[0], rawFrame[0]);

  // 5. Audio Mastering: duck BGM under dialogue at snapped window, apply fade, and normalize to -14 LUFS / -1 dBFS ceiling
  const sampleRate = 48000;
  const totalAudioSec = 6;
  const bgm = new Float32Array(sampleRate * totalAudioSec);
  for (let i = 0; i < bgm.length; i++) {
    bgm[i] = 0.28 * Math.sin((2 * Math.PI * 220 * i) / sampleRate);
  }
  const ducked = applyDialogueDuckingEnvelope(bgm, sampleRate, [
    { startSec: 1.5, endSec: 3.5, duckDepthDb: -12 },
  ]);
  // Verify middle of dialogue window is attenuated relative to non-ducked intro
  assert.ok(Math.abs(ducked[Math.round(2.5 * sampleRate)]) < Math.abs(bgm[Math.round(2.5 * sampleRate)]) * 0.5);

  const faded = applyFadeEnvelope(ducked, sampleRate, 0.2, 0.3, 'equal_power');
  assert.ok(Math.abs(faded[0]) < 1e-6);
  assert.ok(Math.abs(faded[faded.length - 1]) < 1e-6);

  const mastered = normalizePcmToTargetLufs(faded, sampleRate, -14, -1.0);
  assert.ok(Number.isFinite(mastered.measuredInputLufs));
  assert.ok(mastered.outputPeakDbfs <= -0.95);
  assert.ok(computePeakDbfs(mastered.samples) <= -0.95);

  // 6. Subtitle Exporter: export bilingual cues aligned to snapped B-roll across SRT, VTT, ASS, and Transcript
  const subtitleClips = [
    createDefaultClip({
      id: 'sub_en_1',
      name: 'Sub EN',
      trackIndex: 2,
      startTime: snapRes.snappedStartSec,
      duration: 2.5,
      subtitleText: 'Watch the hero moment',
    }),
    createDefaultClip({
      id: 'sub_vi_1',
      name: 'Sub VI',
      trackIndex: 6,
      startTime: snapRes.snappedStartSec + 0.05,
      duration: 2.4,
      subtitleText: 'Xem khoảnh khắc chính',
    }),
  ];

  const srt = serializeSubtitlesToSrt(subtitleClips);
  assert.ok(srt.includes('00:00:04,000 --> 00:00:06,500'));
  assert.ok(srt.includes('Watch the hero moment\nXem khoảnh khắc chính'));

  const vtt = serializeSubtitlesToVtt(subtitleClips, { wrapTranslationSpan: true, language: 'en-vi' });
  assert.ok(vtt.startsWith('WEBVTT\n'));
  assert.ok(vtt.includes('<c.translation>Xem khoảnh khắc chính</c>'));

  const ass = serializeBilingualAss(subtitleClips, { title: 'Integration Flow' });
  assert.ok(ass.includes('Dialogue: 0,0:00:04.00,0:00:06.50,Track2_Primary'));
  assert.ok(ass.includes('Dialogue: 1,0:00:04.00,0:00:06.50,Track6_Translation'));

  const transcript = serializeBilingualTranscript(subtitleClips);
  assert.ok(transcript.includes('[00:04] Watch the hero moment'));
  assert.ok(transcript.includes('→ Xem khoảnh khắc chính'));
});
