import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import {
  getBrowserStorageEstimate,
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

test('parseProjectBackup normalizes malformed clip fields and invalid numeric metadata', () => {
  const raw = JSON.stringify({
    format: 'tdo-cut-project-v2',
    project: {
      name: '  Recovered Project  ',
      createdAt: 'not-a-date',
      durationSec: -10,
      version: 0,
      clips: [
        null,
        { id: '', name: 'Missing ID' },
        { id: 'c1', name: 'Valid Clip', trackIndex: -2, startTime: -5, duration: 0, speed: 99, volume: 999 },
      ],
    },
  });

  const parsed = parseProjectBackup(raw);
  assert.ok(parsed);
  assert.equal(parsed.name, 'Recovered Project');
  assert.equal(parsed.durationSec, 0);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.clips.length, 1);
  assert.equal(parsed.clips[0].id, 'c1');
  assert.equal(parsed.clips[0].trackIndex, 0);
  assert.equal(parsed.clips[0].startTime, 0);
  assert.equal(parsed.clips[0].duration, 0.1);
  assert.equal(parsed.clips[0].speed, 16);
  assert.equal(parsed.clips[0].volume, 200);
});

test('getBrowserStorageEstimate safely computes usageMb and handles missing/failing navigator.storage', async () => {
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        storage: {
          estimate: async () => ({
            usage: 25 * 1024 * 1024,
            quota: 100 * 1024 * 1024,
          }),
        },
      },
    });
    const ok = await getBrowserStorageEstimate();
    assert.equal(ok.usageMb, 25);
    assert.equal(ok.quotaMb, 100);
    assert.equal(ok.usagePercent, 25);
    assert.equal(ok.isNearQuota, false);

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        storage: {
          estimate: async () => {
            throw new Error('SecurityError');
          },
        },
      },
    });
    const safe = await getBrowserStorageEstimate();
    assert.equal(safe.usageMb, 0);
    assert.equal(safe.quotaMb, 0);
    assert.equal(safe.usagePercent, 0);
  } finally {
    if (origDesc) {
      Object.defineProperty(globalThis, 'navigator', origDesc);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});
