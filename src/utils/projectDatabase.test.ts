import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import {
  parseProjectBackup,
  sanitizeProjectForLocalStorageFallback,
  serializeProjectBackup,
  type StoredProject,
} from './projectDatabase.ts';

test('serializeProjectBackup and parseProjectBackup preserve project fields and strip huge inline thumbnails', () => {
  const sample: StoredProject = {
    id: 'proj_test_1',
    name: 'Neon Sync Check',
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:05:00.000Z',
    aspectRatio: '9:16',
    durationSec: 12.5,
    thumbnailUrl: 'data:image/png;base64,' + 'A'.repeat(4096),
    metadata: { tacks: [{ id: 't1', text: 'Trim intro' }] },
    clips: [
      createDefaultClip({
        id: 'clip_1',
        name: 'Intro',
        trackIndex: 0,
        startTime: 0,
        duration: 5,
        sourceIn: 0,
        sourceDuration: 5,
        thumbnailDataUrl: 'data:image/jpeg;base64,' + 'B'.repeat(4096),
      }),
    ],
    version: 2,
  };

  const json = serializeProjectBackup(sample);
  const parsed = parseProjectBackup(json);
  assert.ok(parsed);
  assert.equal(parsed.id, 'proj_test_1');
  assert.equal(parsed.name, 'Neon Sync Check');
  assert.equal(parsed.aspectRatio, '9:16');
  assert.equal(parsed.clips.length, 1);
  assert.equal(parsed.thumbnailUrl, undefined);
  assert.equal(parsed.clips[0].thumbnailDataUrl, undefined);
  assert.deepEqual(parsed.metadata?.tacks, [{ id: 't1', text: 'Trim intro' }]);
});

test('parseProjectBackup rejects invalid JSON or incomplete payloads', () => {
  assert.equal(parseProjectBackup('not-json'), null);
  assert.equal(parseProjectBackup('{"name":"only name"}'), null);
});

test('sanitizeProjectForLocalStorageFallback preserves short URLs', () => {
  const p: StoredProject = {
    id: 'p2',
    name: 'Compact',
    createdAt: '2026-12-15T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
    aspectRatio: '16:9',
    durationSec: 4,
    thumbnailUrl: '/assets/cover.png',
    clips: [],
    version: 1,
  };
  const clean = sanitizeProjectForLocalStorageFallback(p);
  assert.equal(clean.thumbnailUrl, '/assets/cover.png');
});
