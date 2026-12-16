import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROJECT_TEMPLATES,
  filterProjectTemplates,
  getProjectTemplateById,
  instantiateProjectTemplate,
  searchProjectTemplates,
} from './projectTemplates.ts';

test('PROJECT_TEMPLATES contains all 5 core studio templates with valid tracks and non-overlapping same-track clips', () => {
  const expectedNames = [
    'TikTok Viral Hook',
    'YouTube Vlog 16:9',
    'Podcast Bilingual',
    'Cinematic Reel',
    'Product Promo',
  ];

  assert.equal(PROJECT_TEMPLATES.length, 5);
  for (const name of expectedNames) {
    const found = PROJECT_TEMPLATES.find((t) => t.name === name);
    assert.ok(found, `Missing template: ${name}`);
    assert.ok(found.tracks.length >= 3);
    assert.ok(found.clips.length >= 4);
    assert.ok(found.resolution.width > 0 && found.resolution.height > 0);
    assert.ok(found.fps > 0 && found.targetDurationSec > 0);

    const trackIndices = new Set(found.tracks.map((tr) => tr.index));
    const clipsByTrack = new Map<number, typeof found.clips[number][]>();
    for (const clip of found.clips) {
      assert.ok(
        trackIndices.has(clip.trackIndex),
        `Clip ${clip.slotKey} references unknown track ${clip.trackIndex}`,
      );
      assert.ok(clip.duration > 0);
      assert.ok(clip.startTime >= 0);
      const list = clipsByTrack.get(clip.trackIndex) ?? [];
      list.push(clip);
      clipsByTrack.set(clip.trackIndex, list);
    }

    for (const [trackIdx, list] of clipsByTrack.entries()) {
      const sorted = [...list].sort((a, b) => a.startTime - b.startTime);
      for (let i = 1; i < sorted.length; i++) {
        const prevEnd = sorted[i - 1].startTime + sorted[i - 1].duration;
        assert.ok(
          sorted[i].startTime >= prevEnd - 1e-6,
          `Overlap detected on track ${trackIdx} in ${found.id}`,
        );
      }
    }
  }
});

test('instantiateProjectTemplate is strictly deterministic for identical inputs and scales cleanly', () => {
  const first = instantiateProjectTemplate('tiktok-viral-hook', {
    seed: 'session-42',
    projectName: 'Launch Short #1',
  });
  const second = instantiateProjectTemplate('TikTok Viral Hook', {
    seed: 'session-42',
    projectName: 'Launch Short #1',
  });

  assert.deepEqual(first, second);
  assert.equal(first.aspectRatio, '9:16');
  assert.equal(first.resolution.width, 1080);
  assert.equal(first.resolution.height, 1920);
  assert.equal(first.totalDurationSec, 15);
  assert.ok(first.clips.every((c) => c.isPlaceholder && c.endTime > c.startTime));

  // Different seed produces distinct IDs
  const third = instantiateProjectTemplate('tiktok-viral-hook', { seed: 'session-99' });
  assert.notEqual(third.projectId, first.projectId);
  assert.notEqual(third.clips[0].id, first.clips[0].id);

  // Target duration scaling + startOffsetSec
  const doubled = instantiateProjectTemplate('tiktok-viral-hook', {
    seed: 'scale-test',
    targetDurationSec: 30,
    startOffsetSec: 5,
  });
  assert.equal(doubled.totalDurationSec, 35);
  assert.equal(doubled.clips[0].startTime, 5);
  assert.equal(doubled.clips[0].duration, 5); // 2.5s * 2
  assert.equal(doubled.markers[1].timeSec, 10); // 5 + 2.5 * 2
});

test('instantiateProjectTemplate throws on unknown template ID', () => {
  assert.throws(
    () => instantiateProjectTemplate('does-not-exist'),
    /Unknown project template/,
  );
  assert.equal(getProjectTemplateById('   '), undefined);
});

test('searchProjectTemplates and filterProjectTemplates narrow templates by query, aspect ratio, tags, and duration', () => {
  const bilingualMatches = searchProjectTemplates('bilingual subtitles');
  assert.equal(bilingualMatches.length, 1);
  assert.equal(bilingualMatches[0].id, 'podcast-bilingual');

  const hookMatches = searchProjectTemplates('viral hook');
  assert.equal(hookMatches[0].id, 'tiktok-viral-hook');

  const verticalTemplates = filterProjectTemplates({ aspectRatio: '9:16' });
  assert.deepEqual(
    verticalTemplates.map((t) => t.id),
    ['tiktok-viral-hook'],
  );

  const shortUnder25s = filterProjectTemplates({ maxDurationSec: 25, language: 'vi' });
  assert.deepEqual(
    shortUnder25s.map((t) => t.id).sort(),
    ['product-promo', 'tiktok-viral-hook'],
  );

  const cinematicByTag = filterProjectTemplates({ tag: '24fps', category: 'cinematic' });
  assert.equal(cinematicByTag.length, 1);
  assert.equal(cinematicByTag[0].name, 'Cinematic Reel');

  assert.equal(searchProjectTemplates('').length, PROJECT_TEMPLATES.length);
});
