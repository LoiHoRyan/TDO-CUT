import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FEATURED_TRANSITION_IDS,
  FEATURED_VISUAL_EFFECT_IDS,
  TRANSITION_CATALOG,
  VISUAL_EFFECT_CATALOG,
} from './visualCatalog';
import { resolveTransitionAutoSfxSpec } from './soundCueEngine';
import {
  buildKeyframeEasingSvgPath,
  computeAutoDuckingGainAtTime,
  createDefaultClip,
  evaluateKeyframeEasingAt,
  filterAutoDuckingGuideClips,
  getClipSlipWindowBounds,
  interpolateClipAtPlayhead,
  slipClipSourceWindow,
  syncTransitionAutoSfxClips,
  updateClipKeyframesEasing,
} from './timelineEngine';
import { autoFixTimelineQcIssues, runTimelineQualityControl } from './timelineQc';

test('visualCatalog pins featured "Tinh túy" transitions and visual effects directly after "none"', () => {
  assert.equal(VISUAL_EFFECT_CATALOG[0].id, 'none');
  assert.equal(TRANSITION_CATALOG[0].id, 'none');

  const featuredFx = VISUAL_EFFECT_CATALOG.filter((item) => item.featured);
  const featuredTr = TRANSITION_CATALOG.filter((item) => item.featured);
  assert.equal(featuredFx.length, FEATURED_VISUAL_EFFECT_IDS.length);
  assert.equal(featuredTr.length, FEATURED_TRANSITION_IDS.length);

  // Top cards after "none" in "All" view must be the curated featured presets
  assert.equal(VISUAL_EFFECT_CATALOG[1].featured, true);
  assert.equal(TRANSITION_CATALOG[1].featured, true);
  assert.equal(TRANSITION_CATALOG[1].id, 'cross_dissolve');
});

test('resolveTransitionAutoSfxSpec and syncTransitionAutoSfxClips align SFX peaks without overlapping BGM', () => {
  assert.equal(resolveTransitionAutoSfxSpec('none'), null);
  assert.equal(resolveTransitionAutoSfxSpec('whip_pan')?.presetId, 'whip_whoosh');
  assert.equal(resolveTransitionAutoSfxSpec('glitch_transition')?.presetId, 'glitch_cyber');
  assert.equal(resolveTransitionAutoSfxSpec('page_curl')?.presetId, 'paper_slide');
  assert.equal(resolveTransitionAutoSfxSpec('film_burn')?.presetId, 'fire_whoosh');

  const c1 = createDefaultClip({
    id: 'v1',
    name: 'Scene 1',
    trackIndex: 0,
    startTime: 0,
    duration: 3,
    mediaUrl: 'blob:v1',
  });
  const c2 = createDefaultClip({
    id: 'v2',
    name: 'Scene 2',
    trackIndex: 0,
    startTime: 3,
    duration: 4,
    mediaUrl: 'blob:v2',
    transitionType: 'whip_pan',
    transitionDuration: 0.4,
  });
  const bgmOnTrack1 = createDefaultClip({
    id: 'bgm1',
    name: 'Background Music',
    mediaKind: 'audio',
    trackIndex: 1,
    startTime: 0,
    duration: 7,
    mediaUrl: 'blob:bgm',
  });

  const resolver = (trId: string) => {
    const spec = resolveTransitionAutoSfxSpec(trId);
    if (!spec) return null;
    return {
      presetId: spec.presetId,
      name: spec.labelVi,
      mediaUrl: `data:audio/wav;base64,AAAA`,
      durationSec: 0.6,
      peakOffsetSec: 0.15,
      volume: spec.volume,
    };
  };

  const firstPass = syncTransitionAutoSfxClips([c1, c2, bgmOnTrack1], ['v1', 'v2'], resolver);
  assert.equal(firstPass.attachedCount, 1);
  const sfxClip = firstPass.clips.find(
    (c) => (c.metadata as Record<string, unknown> | undefined)?.autoTransitionSfxForClipId === 'v2'
  );
  assert.ok(sfxClip, 'Expected auto-SFX clip attached to v2 seam');
  // Peak offset 0.15s aligned to v2.startTime (3.0s) => startTime 2.85s
  assert.equal(sfxClip.startTime, 2.85);
  // Must spill onto Track 13 instead of colliding with BGM on Track 1
  assert.equal(sfxClip.trackIndex, 13);

  // Re-running must replace rather than duplicate the auto-SFX clip
  const secondPass = syncTransitionAutoSfxClips(firstPass.clips, ['v1', 'v2'], resolver);
  const sfxClipsAfterReSync = secondPass.clips.filter(
    (c) => (c.metadata as Record<string, unknown> | undefined)?.autoTransitionSfxForClipId === 'v2'
  );
  assert.equal(sfxClipsAfterReSync.length, 1);
});

test('evaluateKeyframeEasingAt implements distinct monotonic bounce curve and SVG preview path', () => {
  let prev = -1;
  let nonLinearDiff = 0;
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const val = evaluateKeyframeEasingAt(u, 'bounce');
    assert.ok(val > prev, `bounce easing must strictly increase at u=${u} (${val} <= ${prev})`);
    nonLinearDiff = Math.max(nonLinearDiff, Math.abs(val - u));
    prev = val;
  }
  assert.ok(nonLinearDiff > 0.12, `bounce easing must differ distinctly from linear (max diff ${nonLinearDiff})`);

  const svgPath = buildKeyframeEasingSvgPath('bounce', 56, 20, 16);
  assert.ok(svgPath.startsWith('M '), 'SVG path should start with Move command');
  assert.ok(svgPath.includes(' L '), 'SVG path should include Line segments');

  const clip = createDefaultClip({
    id: 'kf-clip',
    name: 'KF Clip',
    trackIndex: 0,
    startTime: 0,
    duration: 4,
    keyframes: [
      { id: 'k1', timeOffset: 0, scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100, volume: 100, easing: 'linear' },
      { id: 'k2', timeOffset: 4, scale: 200, posX: 0, posY: 0, rotation: 0, opacity: 100, volume: 100, easing: 'linear' },
    ],
  });
  const bounced = updateClipKeyframesEasing(clip, 'bounce');
  const midLinear = interpolateClipAtPlayhead(clip, 1.0).scale;
  const midBounce = interpolateClipAtPlayhead(bounced, 1.0).scale;
  assert.notEqual(midLinear, midBounce);
});

test('slipClipSourceWindow slides [sourceIn..sourceOut] within bounds while preserving startTime and duration', () => {
  const clip = createDefaultClip({
    id: 'slip-1',
    name: 'interview.mp4',
    trackIndex: 0,
    startTime: 2.5,
    duration: 4,
    speed: 1.5,
    sourceIn: 2,
    sourceDuration: 15,
  });
  const bounds = getClipSlipWindowBounds(clip);
  assert.equal(bounds.canSlip, true);
  assert.equal(bounds.consumedSpan, 6); // 4s * 1.5x = 6s source span
  assert.equal(bounds.maxSourceIn, 9); // 15s - 6s = 9s max sourceIn

  const slippedForward = slipClipSourceWindow(clip, 20);
  assert.equal(slippedForward.startTime, 2.5);
  assert.equal(slippedForward.duration, 4);
  assert.equal(slippedForward.sourceIn, 9);

  const slippedBackward = slipClipSourceWindow(clip, -10);
  assert.equal(slippedBackward.sourceIn, 0);
  assert.equal(slippedBackward.startTime, 2.5);
  assert.equal(slippedBackward.duration, 4);
});

test('computeAutoDuckingGainAtTime ducks BGM around recorded Voiceover and vocal-isolated dialogue clips', () => {
  const bgm = createDefaultClip({
    id: 'bgm',
    name: 'Chill Lo-Fi',
    mediaKind: 'audio',
    trackIndex: 1,
    startTime: 0,
    duration: 10,
    audioDucking: true,
    duckingDepthPercent: 75,
  });
  const voiceover = createDefaultClip({
    id: 'vo-1',
    name: 'Ghi âm Voiceover 1',
    mediaKind: 'audio',
    trackIndex: 13,
    startTime: 2,
    duration: 3,
  });
  const guides = filterAutoDuckingGuideClips([bgm, voiceover]);
  assert.equal(guides.length, 1);
  assert.equal(guides[0].id, 'vo-1');

  const gainBefore = computeAutoDuckingGainAtTime(bgm, 1.0, guides);
  const gainDuring = computeAutoDuckingGainAtTime(bgm, 3.5, guides);
  const gainAfter = computeAutoDuckingGainAtTime(bgm, 6.0, guides);
  assert.equal(gainBefore, 1);
  assert.equal(gainDuring, 0.25);
  assert.equal(gainAfter, 1);
});

test('runTimelineQualityControl detects black gaps, clipping, oversized transitions, and 9:16 safe-zone overflow, and autoFixTimelineQcIssues repairs them', () => {
  const v1 = createDefaultClip({
    id: 'v1',
    name: 'Intro.mp4',
    trackIndex: 0,
    startTime: 0.4, // Leading black gap!
    duration: 2.0,
    mediaUrl: 'blob:v1',
    volume: 180, // Clipping volume > 150%!
  });
  const v2 = createDefaultClip({
    id: 'v2',
    name: 'Main.mp4',
    trackIndex: 0,
    startTime: 3.1, // 0.7s black gap after v1!
    duration: 1.5,
    mediaUrl: 'blob:v2',
    transitionType: 'whip_pan',
    transitionDuration: 1.4, // Oversized transition (> 65% of 1.5s)!
  });
  const sub = createDefaultClip({
    id: 'sub1',
    name: 'Caption',
    trackIndex: 2,
    startTime: 0.5,
    duration: 2.5,
    subtitleText: 'Phụ đề tiếng Việt này nằm quá sát đáy màn hình TikTok 9:16 và cực kỳ dài trên một dòng duy nhất nên sẽ bị che khuất',
    posX: 480,
    posY: 880, // Outside 9:16 bottom safe zone!
  });

  const report = runTimelineQualityControl([v1, v2, sub], { aspectRatio: '9:16' });
  assert.equal(report.passed, false);
  const kinds = new Set(report.findings.map((f) => f.kind));
  assert.ok(kinds.has('black_gap'));
  assert.ok(kinds.has('transition_too_long'));
  assert.ok(kinds.has('audio_clipping'));
  assert.ok(kinds.has('safe_zone_overflow'));

  const fixed = autoFixTimelineQcIssues([v1, v2, sub], { aspectRatio: '9:16' });
  assert.ok(fixed.fixedCount >= 3);

  const afterReport = runTimelineQualityControl(fixed.clips, { aspectRatio: '9:16' });
  assert.equal(afterReport.passed, true, `Expected 0 QC issues after auto-fix, got: ${JSON.stringify(afterReport.findings)}`);
});
