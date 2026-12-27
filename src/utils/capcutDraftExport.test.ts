import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDefaultClip,
  generateCapCutDraftBundle,
  generateCapCutDraftJson,
} from './timelineEngine';
import { sanitizeCapCutFolderSlug } from '../server/localEngine';

test('generateCapCutDraftBundle exports multi-track video, overlay, audio, fades, transitions, and rich-text subtitles', () => {
  const main1 = createDefaultClip({
    id: 'v1',
    name: 'Intro.mp4',
    filePath: 'C:\\Media\\Intro.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 3,
    sourceIn: 1,
    sourceDuration: 12,
    speed: 1.5,
    scale: 120,
    posX: 0,
    posY: 0,
    fadeIn: 0.4,
  });
  const main2 = createDefaultClip({
    id: 'v2',
    name: 'Scene2.mp4',
    filePath: 'C:\\Media\\Scene2.mp4',
    trackIndex: 0,
    startTime: 3,
    duration: 4,
    transitionType: 'whip_pan',
    transitionDuration: 0.5,
    speedCurvePreset: 'hero',
  });
  const overlay = createDefaultClip({
    id: 'ov1',
    name: 'Logo.png',
    mediaKind: 'image',
    filePath: 'C:\\Media\\Logo.png',
    trackIndex: 3,
    startTime: 0.5,
    duration: 2,
    posX: 270,
    posY: -480,
    opacity: 85,
  });
  const bgm = createDefaultClip({
    id: 'a1',
    name: 'BGM.mp3',
    mediaKind: 'audio',
    filePath: 'C:\\Media\\BGM.mp3',
    trackIndex: 1,
    startTime: 0,
    duration: 7,
    volume: 60,
    fadeOut: 1.0,
  });
  const tts = createDefaultClip({
    id: 'a2',
    name: 'TTS: Voiceover',
    mediaKind: 'audio',
    filePath: 'C:\\Media\\TTS.mp3',
    trackIndex: 7,
    startTime: 1,
    duration: 3,
    volume: 100,
  });
  const sub = createDefaultClip({
    id: 't1',
    name: 'Caption 1',
    trackIndex: 2,
    startTime: 1,
    duration: 3,
    subtitleText: 'Bí quyết *chỉnh sửa* siêu nhanh',
    textColor: '#FDE047',
    textBold: true,
    fontSize: 48,
  });

  const bundle = generateCapCutDraftBundle([main1, main2, overlay, bgm, tts, sub], '9:16', 'TikTok Test!');
  assert.equal(bundle.folderSlug, 'TikTok_Test');
  assert.equal(bundle.width, 1080);
  assert.equal(bundle.height, 1920);
  assert.equal(bundle.durationUs, 7_000_000);
  assert.equal(bundle.videoCount, 3); // main1, main2, overlay
  assert.equal(bundle.audioCount, 2); // bgm, tts
  assert.equal(bundle.textCount, 1);
  assert.equal(bundle.transitionCount, 1);

  const content = bundle.draftContent as {
    version: number;
    materials: {
      videos: Array<{ type: string }>;
      texts: Array<{ base_content: string; content: string }>;
      transitions: Array<{ name: string; duration: number }>;
      audio_fades: Array<{ fade_in_duration: number; fade_out_duration: number }>;
    };
    tracks: Array<{ id: string; type: string; segments: Array<Record<string, any>> }>;
  };

  assert.equal(content.version, 360000);
  assert.equal(content.materials.videos.find((v) => v.type === 'photo') !== undefined, true);
  assert.equal(content.materials.texts[0].base_content, 'Bí quyết chỉnh sửa siêu nhanh');
  assert.equal(content.materials.transitions[0].name, 'whip_pan');
  assert.equal(content.materials.transitions[0].duration, 500_000);
  assert.ok(content.materials.audio_fades.length >= 2);

  // Verify overlay normalized coordinates (posX=270 on width 1080 => +0.5; posY=-480 on height 1920 => +0.5 flipped Y)
  const overlayTrack = content.tracks.find((t) => t.id === 'TRACK_VIDEO_02');
  assert.ok(overlayTrack);
  assert.equal(overlayTrack.segments[0].clip.transform.x, 0.5);
  assert.equal(overlayTrack.segments[0].clip.transform.y, 0.5);
  assert.equal(overlayTrack.segments[0].clip.alpha, 0.85);

  // Verify draft_meta_info.json contains material entries matching bundle
  const meta = bundle.draftMetaInfo as { draft_name: string; tm_duration: number; draft_materials: Array<{ value: unknown[] }> };
  assert.equal(meta.draft_name, 'TikTok Test!');
  assert.equal(meta.tm_duration, 7_000_000);
  assert.equal(meta.draft_materials[0].value.length, 3);
  assert.equal(meta.draft_materials[1].value.length, 2);

  // Backward-compatible direct generateCapCutDraftJson signature
  const raw = generateCapCutDraftJson([main1], '16:9', 'Compat') as { duration: number };
  assert.equal(raw.duration, 3_000_000);
});

test('sanitizeCapCutFolderSlug blocks path traversal and special characters', () => {
  assert.equal(sanitizeCapCutFolderSlug('../../Windows/System32'), 'Windows_System32');
  assert.equal(sanitizeCapCutFolderSlug('   '), 'TDOCUT_Draft');
  assert.equal(sanitizeCapCutFolderSlug('Dự án TikTok #1!'), 'D_n_TikTok_1');
  assert.ok(sanitizeCapCutFolderSlug('a'.repeat(120)).length <= 48);
});
