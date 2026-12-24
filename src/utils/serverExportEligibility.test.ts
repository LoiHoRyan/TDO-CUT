import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip, type TimelineClip } from './timelineEngine.ts';
import { checkServerExportEligibility, type ServerExportContext } from './serverExportEligibility.ts';

const video = (patch: Partial<TimelineClip> = {}): TimelineClip =>
  createDefaultClip({
    id: 'v1',
    name: 'a.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 4,
    mediaUrl: 'blob:a',
    ...patch,
  });
const second = (patch: Partial<TimelineClip> = {}) => video({ id: 'v2', name: 'b.mp4', startTime: 4, ...patch });
const subtitle = (patch: Partial<TimelineClip> = {}) =>
  createDefaultClip({ id: 's1', name: 'Sub', trackIndex: 2, startTime: 0, duration: 2, subtitleText: 'Hi', ...patch });
const music = (patch: Partial<TimelineClip> = {}) =>
  createDefaultClip({ id: 'm1', name: 'm.mp3', trackIndex: 1, startTime: 0, duration: 4, mediaUrl: 'blob:m', ...patch });

const reasonOf = (clips: TimelineClip[], ctx?: ServerExportContext) => checkServerExportEligibility(clips, ctx).reason;

test('simple projects stay on the server FFmpeg pipeline', () => {
  const clips = [
    video({ flipH: true, scale: 150, volume: 80 }),
    second({ speed: 2, sourceDuration: 8 }),
    subtitle(),
    music(),
  ];
  assert.deepEqual(checkServerExportEligibility(clips), { eligible: true });
});

test('unrelated metadata and disabled clips do not affect eligibility', () => {
  const clips = [
    video({ metadata: { byteSize: 10 }, waveformPeaks: [1, 2], linkedClipId: 'x', chromaTolerance: 60 }),
    video({ id: 'off', trackIndex: 3, disabled: true }),
  ];
  assert.equal(checkServerExportEligibility(clips).eligible, true);
});

test('timeline gaps, overlaps and trailing content need the browser renderer', () => {
  assert.equal(reasonOf([video({ startTime: 1 })]), 'timeline_gap_or_overlap');
  assert.equal(reasonOf([video(), second({ startTime: 6 })]), 'timeline_gap_or_overlap');
  assert.equal(reasonOf([video(), second({ startTime: 3 })]), 'timeline_gap_or_overlap');
  assert.equal(reasonOf([video(), subtitle({ startTime: 3, duration: 3 })]), 'timeline_longer_than_video');
  assert.equal(reasonOf([video(), music({ duration: 9 })]), 'timeline_longer_than_video');
});

test('images and PIP layers need the browser renderer', () => {
  assert.equal(reasonOf([video({ name: 'photo.png', mediaKind: 'image' })]), 'non_video_main_clip');
  assert.equal(reasonOf([video(), video({ id: 'pip', trackIndex: 3 })]), 'unsupported_layer');
  assert.equal(reasonOf([subtitle()]), 'no_main_video');
});

test('main-clip edits the server cannot reproduce are rejected with the offending property', () => {
  const cases: Array<[Partial<TimelineClip>, string]> = [
    [{ posX: 100 }, 'posX'],
    [{ rotation: 15 }, 'rotation'],
    [{ cropLeft: 10 }, 'cropLeft'],
    [{ opacity: 50 }, 'opacity'],
    [{ opacity: 0 }, 'opacity'],
    [{ brightness: 20 }, 'brightness'],
    [{ filterPreset: 'cinematic' as TimelineClip['filterPreset'] }, 'filterPreset'],
    [{ maskType: 'circle' as TimelineClip['maskType'] }, 'maskType'],
    [{ removeBg: true }, 'removeBg'],
    [{ reversed: true }, 'reversed'],
    [{ speedCurvePreset: 'montage' }, 'speedCurvePreset'],
    [{ transitionType: 'cross_dissolve' }, 'transitionType'],
    [{ fadeIn: 1 }, 'fadeIn'],
    [{ uniformScale: false }, 'uniformScale'],
    [{ speed: 0.1 }, 'speed'],
    [{ speed: 2, keepPitch: false, sourceDuration: 8 }, 'keepPitch'],
    [
      { keyframes: [{ id: 'k', timeOffset: 0, scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100, volume: 100, easing: 'linear' }] },
      'keyframes',
    ],
    [{ futureEffect: 'sparkle' } as Partial<TimelineClip>, 'futureEffect'],
  ];
  for (const [patch, property] of cases) {
    const result = checkServerExportEligibility([video(patch)]);
    assert.equal(result.reason, 'unsupported_main_clip_property', property);
    assert.equal(result.property, property);
    assert.equal(result.clipId, 'v1');
  }
});

test('a clip stretched past the end of its source needs the browser renderer', () => {
  assert.equal(reasonOf([video({ duration: 6, sourceDuration: 4 })]), 'source_shorter_than_clip');
});

test('overlay and audio edits the server ignores are rejected', () => {
  assert.equal(reasonOf([video(), subtitle({ animationIn: 'fade_in' })]), 'unsupported_overlay_property');
  assert.equal(reasonOf([video(), subtitle(), subtitle({ id: 's2', startTime: 1 })]), 'overlapping_subtitles');
  assert.equal(reasonOf([video(), subtitle(), subtitle({ id: 's2', startTime: 2 })]), undefined);
  assert.equal(reasonOf([video(), music({ speed: 1.5 })]), 'unsupported_audio_property');
  assert.equal(reasonOf([video(), music({ audioDucking: true })]), 'unsupported_audio_property');
  assert.equal(reasonOf([video(), music({ audioDucking: true })], { trackMuted: { 1: true } }), undefined);
});

test('effect layers and project-wide looks need the browser renderer', () => {
  const effect = createDefaultClip({ id: 'fx', name: 'FX', trackIndex: 4, startTime: 0, duration: 2 });
  assert.equal(reasonOf([video(), effect]), 'unsupported_layer');
  assert.equal(reasonOf([video(), effect], { trackHidden: { 4: true } }), undefined);
  assert.equal(reasonOf([video()], { trackHidden: { 0: true } }), 'hidden_main_track');
  assert.equal(reasonOf([video()], { blurredPadding916: true }), 'blurred_padding');
  assert.equal(reasonOf([video()], { colorSpace: 'HLG HDR' }), 'hdr_color_space');
  assert.equal(reasonOf([video()], { colorSpace: 'Rec.709 SDR' }), undefined);
  // Same shape as the default state in App.tsx
  const adjustments = {
    enabled: true, brightness: 0, contrast: 0, saturation: 0, sharpen: 0, warmth: 0, vignette: 0, lutName: 'None',
  };
  assert.equal(reasonOf([video()], { globalAdjustments: adjustments }), undefined);
  assert.equal(reasonOf([video()], { globalAdjustments: { ...adjustments, contrast: 10 } }), 'global_adjustments');
  assert.equal(
    reasonOf([video()], { globalAdjustments: { ...adjustments, enabled: false, contrast: 10 } }),
    undefined
  );
});
