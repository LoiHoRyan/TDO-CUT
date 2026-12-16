import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveEffectiveTrackStates,
  resolveTargetTrack,
  rippleShiftTrackAfterCut,
  type RoutableTrack,
  type TrackClipSpan,
} from './trackRouting.ts';

test('resolveEffectiveTrackStates computes global and per-kind solo/mute/visibility matrix', () => {
  const tracks: RoutableTrack[] = [
    { id: 'v1', index: 0, kind: 'video', solo: false, muted: false, hidden: false },
    { id: 'a1', index: 1, kind: 'audio', solo: true, muted: false },
    { id: 'a2', index: 2, kind: 'audio', solo: false, muted: false },
    { id: 'a3', index: 3, kind: 'audio', solo: true, muted: true, locked: true },
  ];

  // Global solo: soloing a1 mutes non-soloed tracks; explicit mute on a3 overrides solo
  const globalMatrix = resolveEffectiveTrackStates(tracks, { soloScope: 'global' });
  assert.equal(globalMatrix.hasAnySolo, true);
  assert.equal(globalMatrix.byTrackId.a1.effectivelyAudible, true);
  assert.equal(globalMatrix.byTrackId.a2.effectivelyAudible, false);
  assert.equal(globalMatrix.byTrackId.a2.mutedBySolo, true);
  assert.equal(globalMatrix.byTrackId.a3.effectivelyAudible, false);
  assert.equal(globalMatrix.byTrackId.a3.editable, false);
  // Video visibility remains untouched unless soloAffectsVideo is enabled
  assert.equal(globalMatrix.byTrackId.v1.effectivelyVisible, true);

  // Per-kind solo: audio solo leaves video track v1 audible!
  const perKindMatrix = resolveEffectiveTrackStates(tracks, { soloScope: 'per-kind' });
  assert.equal(perKindMatrix.byTrackId.v1.effectivelyAudible, true);
  assert.equal(perKindMatrix.byTrackId.v1.mutedBySolo, false);
  assert.equal(perKindMatrix.byTrackId.a1.effectivelyAudible, true);
  assert.equal(perKindMatrix.byTrackId.a2.effectivelyAudible, false);

  // soloAffectsVideo hides non-soloed visual tracks when a visual track is soloed
  const visualSoloMatrix = resolveEffectiveTrackStates(
    [
      { id: 'v1', index: 0, kind: 'video', solo: true },
      { id: 'ov1', index: 3, kind: 'overlay', solo: false },
    ],
    { soloAffectsVideo: true }
  );
  assert.equal(visualSoloMatrix.byTrackId.v1.effectivelyVisible, true);
  assert.equal(visualSoloMatrix.byTrackId.ov1.effectivelyVisible, false);
  assert.equal(visualSoloMatrix.byTrackId.ov1.hiddenBySolo, true);
});

test('resolveTargetTrack prioritizes preferred index, armed/patched flags, kind, and unlocked fallback', () => {
  const tracks: RoutableTrack[] = [
    { id: 'v0', index: 0, kind: 'video', locked: true, armed: true },
    { id: 'v1', index: 1, kind: 'video', targetPatch: true },
    { id: 'a1', index: 2, kind: 'audio', armed: true },
    { id: 't1', index: 3, kind: 'text' },
  ];

  // Locked track index 0 is skipped when requireUnlocked=true -> falls back to patched video v1
  const videoTarget = resolveTargetTrack(tracks, {
    preferredTrackIndex: 0,
    preferredKind: 'video',
  });
  assert.equal(videoTarget?.id, 'v1');

  // Exact unlocked track wins
  const exactText = resolveTargetTrack(tracks, { preferredTrackIndex: 3 });
  assert.equal(exactText?.id, 't1');

  // Armed audio track wins for audio kind
  const audioTarget = resolveTargetTrack(tracks, { preferredKind: 'audio' });
  assert.equal(audioTarget?.id, 'a1');

  // Missing kind with fallbackToFirstUnlocked picks first unlocked track (v1)
  const fallback = resolveTargetTrack(tracks, {
    preferredKind: 'effect',
    fallbackToFirstUnlocked: true,
  });
  assert.equal(fallback?.id, 'v1');
});

test('rippleShiftTrackAfterCut removes cut clip and shifts downstream unlocked clips immutably', () => {
  const clips: TrackClipSpan[] = [
    { id: 'c1', trackIndex: 0, startTime: 0, duration: 3 },
    { id: 'c2', trackIndex: 0, startTime: 3, duration: 2 },
    { id: 'c3', trackIndex: 0, startTime: 5, duration: 4 },
    { id: 'c4', trackIndex: 0, startTime: 9.2, duration: 1.5 },
    { id: 'a1', trackIndex: 1, startTime: 6, duration: 2 },
    { id: 'locked_sfx', trackIndex: 2, startTime: 6, duration: 1, locked: true },
  ];

  const singleTrack = rippleShiftTrackAfterCut(clips, {
    trackIndex: 0,
    cutStartSec: 3,
    cutDurationSec: 2,
    removeClipId: 'c2',
  });

  // Original input array untouched
  assert.equal(clips.length, 6);
  assert.equal(clips[2].startTime, 5);

  assert.deepEqual(singleTrack.removedClipIds, ['c2']);
  assert.equal(singleTrack.clips.length, 5);
  assert.equal(singleTrack.clips.find((c) => c.id === 'c1')?.startTime, 0);
  assert.equal(singleTrack.clips.find((c) => c.id === 'c3')?.startTime, 3);
  assert.equal(singleTrack.clips.find((c) => c.id === 'c4')?.startTime, 7.2);
  // Track 1 unaffected without syncLockAllTracks
  assert.equal(singleTrack.clips.find((c) => c.id === 'a1')?.startTime, 6);

  // Sync-locked ripple across all tracks respects locked clips/tracks
  const syncLocked = rippleShiftTrackAfterCut(
    clips,
    { trackIndex: 0, cutStartSec: 3, cutDurationSec: 2, removeClipId: 'c2' },
    { syncLockAllTracks: true, respectLockedTracks: true }
  );
  assert.equal(syncLocked.clips.find((c) => c.id === 'a1')?.startTime, 4);
  assert.equal(syncLocked.clips.find((c) => c.id === 'locked_sfx')?.startTime, 6);
});
