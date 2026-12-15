import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeProjectForLocalStorageFallback,
  collectReferencedMediaKeysFromProjects,
  StoredProject,
} from './projectDatabase.ts';
import { createDefaultClip } from './timelineEngine.ts';
import { wrapSubtitleLinesByMaxChars, searchAndReplaceSubtitles, cleanupSubtitlePunctuation } from './whisperAutoCaptions.ts';
import {
  registerObjectUrl,
  revokeDetachedBlobUrls,
  getTrackedObjectUrlCount,
} from './objectUrlRegistry.ts';
import {
  computeSafeStorageQuotaMetrics,
  runIdbTransactionSafely,
  validateStoredProjectList,
  validateStoredProjectRecord,
} from './storageSafety.ts';

test('sanitizeProjectForLocalStorageFallback strips oversized data URIs while preserving compact metadata', () => {
  const bigDataUri = `data:image/png;base64,${'A'.repeat(4096)}`;
  const proj: StoredProject = {
    id: 'p1',
    name: 'Test Project',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    aspectRatio: '16:9',
    durationSec: 5,
    thumbnailUrl: bigDataUri,
    version: 1,
    clips: [
      {
        id: 'c1',
        name: 'Clip 1',
        filePath: 'C:/Media/c1.mp4',
        mediaStorageKey: 'media_c1',
        trackIndex: 0,
        startTime: 0,
        duration: 5,
        sourceIn: 0,
        speed: 1,
        volume: 100,
        flipH: false,
        cropRatio: 1,
        colorHex: '#00CAE0',
        thumbnailUrl: bigDataUri,
        thumbnailDataUrl: bigDataUri,
      },
    ],
  };

  const compact = sanitizeProjectForLocalStorageFallback(proj);
  assert.equal(compact.thumbnailUrl, undefined);
  assert.equal(compact.clips[0].thumbnailUrl, undefined);
  assert.equal(compact.clips[0].thumbnailDataUrl, undefined);
  assert.equal(compact.clips[0].mediaStorageKey, 'media_c1');
  // Original project object remains untouched in memory
  assert.equal(proj.thumbnailUrl, bigDataUri);
});

test('revokeDetachedBlobUrls only revokes blob URLs not present in retainedUrls', () => {
  const revoked: string[] = [];
  const origRevoke = URL.revokeObjectURL;
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };

  try {
    registerObjectUrl('blob:https://tdo-cut.app/keep-1');
    registerObjectUrl('blob:https://tdo-cut.app/drop-1');
    assert.ok(getTrackedObjectUrlCount() >= 2);

    const count = revokeDetachedBlobUrls(
      ['blob:https://tdo-cut.app/keep-1', 'blob:https://tdo-cut.app/drop-1', 'https://cdn.example.com/a.mp4'],
      ['blob:https://tdo-cut.app/keep-1']
    );

    assert.equal(count, 1);
    assert.deepEqual(revoked, ['blob:https://tdo-cut.app/drop-1']);
  } finally {
    URL.revokeObjectURL = origRevoke;
  }
});

test('collectReferencedMediaKeysFromProjects collects unique non-empty storage keys safely', () => {
  const mkProj = (id: string, keys: Array<string | undefined>): StoredProject => ({
    id,
    name: id,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    aspectRatio: '16:9',
    durationSec: 5,
    version: 1,
    clips: keys.map((k, idx) => ({
      id: `${id}_c${idx}`,
      name: `c${idx}`,
      filePath: '',
      mediaStorageKey: k,
      trackIndex: 0,
      startTime: idx * 2,
      duration: 2,
      sourceIn: 0,
      speed: 1,
      volume: 100,
      flipH: false,
      cropRatio: 1,
      colorHex: '#00CAE0',
    })),
  });
  const set = collectReferencedMediaKeysFromProjects([
    mkProj('p1', [' media_a ', undefined, 'media_b']),
    mkProj('p2', ['media_b', '   ', 'media_c']),
  ]);
  assert.deepEqual(Array.from(set).sort(), ['media_a', 'media_b', 'media_c']);
});

test('caption batch helpers wrap long lines, replace text case-insensitively, and clean punctuation', () => {
  const wrapped = wrapSubtitleLinesByMaxChars('Hôm nay chúng ta sẽ cùng khám phá công cụ dựng phim TDO CUT Studio', 22);
  const lines = wrapped.split('\n');
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => l.length <= 22));

  assert.equal(cleanupSubtitlePunctuation('xin chào  ,tôi là   editor !'), 'Xin chào, tôi là editor!');

  const sub = createDefaultClip({ id: 'sub1', name: 'Sub', trackIndex: 2, subtitleText: 'Xin chào capcut pro' });
  const rep = searchAndReplaceSubtitles([sub], 'capcut', 'TDO CUT', false);
  assert.equal(rep.replacedCount, 1);
  assert.equal(rep.clips[0].subtitleText, 'Xin chào TDO CUT pro');
});

test('computeSafeStorageQuotaMetrics handles NaN, fallback media bytes, and near-quota thresholds', () => {
  const invalid = computeSafeStorageQuotaMetrics(Number.NaN, -100, Number.POSITIVE_INFINITY);
  assert.deepEqual(invalid, {
    usageMb: 0,
    quotaMb: 0,
    usagePercent: 0,
    isEstimatedFromFallback: false,
    isNearQuota: false,
  });

  const fallback = computeSafeStorageQuotaMetrics(0, 100 * 1024 * 1024, 90 * 1024 * 1024);
  assert.equal(fallback.usageMb, 90);
  assert.equal(fallback.quotaMb, 100);
  assert.equal(fallback.usagePercent, 90);
  assert.equal(fallback.isEstimatedFromFallback, true);
  assert.equal(fallback.isNearQuota, true);
});

test('validateStoredProjectList drops invalid schemas, deduplicates by id, and sorts newest first', () => {
  const validated = validateStoredProjectList([
    null,
    'bad',
    { id: 'p1', name: 'Older', updatedAt: '2026-12-01T00:00:00.000Z', clips: [] },
    { id: 'p1', name: 'Newer', updatedAt: '2026-12-02T00:00:00.000Z', clips: [{ id: 'c1', name: 'A' }] },
    { id: 'p2', name: 'Latest', updatedAt: '2026-12-05T00:00:00.000Z', clips: [] },
    { id: '', name: 'No ID', clips: [] },
  ]);

  assert.equal(validated.length, 2);
  assert.equal(validated[0].id, 'p2');
  assert.equal(validated[1].id, 'p1');
  assert.equal(validated[1].name, 'Newer');
  assert.equal(validateStoredProjectRecord({ name: 'Missing clips' }), null);
});

test('runIdbTransactionSafely settles on tx.oncomplete, handles abort, and resets InvalidStateError', async () => {
  let invalidResetCount = 0;

  // 1. Normal completion waits for tx.oncomplete
  const okDb = {
    transaction: () => {
      const tx: any = {
        objectStore: () => ({
          get: () => {
            const req: any = {};
            queueMicrotask(() => {
              req.result = { ok: true };
              req.onsuccess?.();
              queueMicrotask(() => tx.oncomplete?.());
            });
            return req;
          },
        }),
      };
      return tx;
    },
  } as unknown as IDBDatabase;

  const okRes = await runIdbTransactionSafely<{ ok: boolean }>({
    db: okDb,
    storeName: 'projects',
    mode: 'readonly',
    execute: (store) => store.get('1'),
  });
  assert.deepEqual(okRes, { ok: true });

  // 2. Transaction abort rejects cleanly
  const abortDb = {
    transaction: () => {
      const tx: any = {
        error: new Error('AbortError'),
        objectStore: () => ({
          put: () => {
            const req: any = {};
            queueMicrotask(() => tx.onabort?.());
            return req;
          },
        }),
      };
      return tx;
    },
  } as unknown as IDBDatabase;

  await assert.rejects(
    runIdbTransactionSafely({
      db: abortDb,
      storeName: 'projects',
      mode: 'readwrite',
      execute: (store) => store.put({ id: '1' }),
    }),
    /AbortError/
  );

  // 3. Synchronous InvalidStateError triggers onInvalidState cleanup
  const closedDb = {
    transaction: () => {
      const err = new Error('The database connection is closing.');
      err.name = 'InvalidStateError';
      throw err;
    },
  } as unknown as IDBDatabase;

  await assert.rejects(
    runIdbTransactionSafely({
      db: closedDb,
      storeName: 'projects',
      mode: 'readonly',
      onInvalidState: () => {
        invalidResetCount++;
      },
      execute: (store) => store.getAll(),
    }),
    /closing/
  );
  assert.equal(invalidResetCount, 1);
});
