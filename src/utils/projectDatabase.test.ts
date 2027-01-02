import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultClip } from './timelineEngine.ts';
import { registerObjectUrl, revokeDetachedBlobUrls } from './objectUrlRegistry.ts';
import {
  deleteProjectsBulkPermanently,
  getBrowserStorageEstimate,
  getWorkspaceSyncId,
  setWorkspaceSyncId,
  inspectMissingProjectMedia,
  isUsableMediaUrl,
  mergeLocalMediaKeysIntoRemoteProject,
  collectReferencedMediaKeysFromProjects,
  relinkProjectMediaFiles,
  parseProjectBackup,
  sanitizeProjectForLocalStorageFallback,
  serializeProjectBackup,
  syncLocalProjectsToPostgres,
  getAllProjects,
  getLastCloudProjectsSyncOk,
  purgeSignedInUserLocalCache,
  prepareProjectForPostgresUpload,
  deduplicateAccountProjects,
  isTrivialEmptyProjectStub,
  isDesktopManualCloudOnlyMode,
  saveProject,
  resetPostgresAvailability,
  setProjectDbAuthUser,
  persistSingleMediaBlob,
  restoreProjectMediaBlobs,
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

test('workspace sync ID sanitizes input and inspectMissingProjectMedia detects heavy orphaned blobs', async () => {
  const store = new Map<string, string>();
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => store.delete(k),
    },
  });

  try {
    const clean = setWorkspaceSyncId('  team workspace@2026!!  ');
    assert.equal(clean, 'teamworkspace2026');
    assert.equal(getWorkspaceSyncId(), 'teamworkspace2026');

    const clips = [
      createDefaultClip({
        id: 'c_heavy_missing',
        name: 'camera_4k.mp4',
        trackIndex: 0,
        startTime: 0,
        duration: 8,
        mediaUrl: 'blob:https://example.com/1234',
        mediaStorageKey: 'media_blob_1',
      }),
      createDefaultClip({
        id: 'c_portable_ok',
        name: 'overlay.png',
        trackIndex: 3,
        startTime: 0,
        duration: 4,
        mediaUrl: 'data:image/png;base64,AAAA',
      }),
    ];

    const missing = inspectMissingProjectMedia(clips);
    assert.equal(missing.length, 1);
    assert.equal(missing[0].clipId, 'c_heavy_missing');

    const origCreateUrl = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:mock-relinked-url';
    try {
      const res = await relinkProjectMediaFiles(clips, [
        { name: 'camera_4k.mp4', size: 1024, type: 'video/mp4' } as File,
      ]);
      assert.equal(res.relinkedCount, 1);
      assert.equal(res.clips[0].mediaUrl, 'blob:mock-relinked-url');
    } finally {
      URL.createObjectURL = origCreateUrl;
    }

    // Verify truthful sync counters when backend connects cleanly but POST /api/projects fails
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/db/status')) {
        return new Response(
          JSON.stringify({ ok: true, connected: true, engine: 'postgresql', provider: 'neon' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/projects') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({ ok: true, data: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: false }), { status: 500 });
    }) as typeof fetch;
    try {
      setProjectDbAuthUser('test_sync_user_1');
      resetPostgresAvailability();
      store.set(
        'tdo_cut_projects_backup_v1',
        JSON.stringify([
          {
            id: 'p_sync_fail',
            name: 'Fail Check',
            createdAt: '2026-12-16T00:00:00.000Z',
            updatedAt: '2026-12-16T00:00:00.000Z',
            aspectRatio: '9:16',
            durationSec: 2,
            clips: [],
            version: 1,
          },
        ])
      );
      const syncRes = await syncLocalProjectsToPostgres();
      assert.equal(syncRes.uploaded, 0);
      assert.equal(syncRes.failed, 1);
    } finally {
      setProjectDbAuthUser(null);
      globalThis.fetch = origFetch;
      resetPostgresAvailability();
    }
  } finally {
    if (origDesc) {
      Object.defineProperty(globalThis, 'localStorage', origDesc);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  }
});

test('prepareProjectForPostgresUpload keeps compact projects intact and strips oversized inline blobs below Vercel 4.5 MB cap', () => {
  const hugeDataUrl = 'data:video/mp4;base64,' + 'A'.repeat(4 * 1024 * 1024);
  const heavyClip = createDefaultClip({
    id: 'clip_heavy',
    name: 'HeavyClip.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 12,
  }) as any;
  heavyClip.mediaStorageKey = 'media_clip_heavy';
  heavyClip.metadata = { byteSize: 5_000_000, portableDataUrl: hugeDataUrl };

  const heavyProj: StoredProject = {
    id: 'proj_heavy',
    name: 'Heavy Project',
    createdAt: '2026-12-18T00:00:00.000Z',
    updatedAt: '2026-12-18T00:00:00.000Z',
    aspectRatio: '9:16',
    durationSec: 12,
    clips: [heavyClip],
    version: 1,
  };

  const compacted = prepareProjectForPostgresUpload(heavyProj);
  const compactedJson = JSON.stringify(compacted);
  assert.ok(compactedJson.length < 100_000, `Expected compacted JSON < 100KB, got ${compactedJson.length}`);
  assert.equal((compacted.clips[0] as any).mediaStorageKey, 'media_clip_heavy');
  assert.equal((compacted.clips[0] as any).metadata.byteSize, 5_000_000);
});

test('deduplicateAccountProjects prunes redundant empty stubs and renames real cross-device collisions cleanly', () => {
  const realClip = createDefaultClip({
    id: 'clip_real_1',
    name: 'video.mp4',
    trackIndex: 0,
    startTime: 0,
    duration: 10,
  });

  const pcProj: StoredProject = {
    id: 'proj_pc_1',
    name: 'Dự án 1',
    createdAt: '2026-12-20T01:00:00.000Z',
    updatedAt: '2026-12-20T02:00:00.000Z',
    aspectRatio: '9:16',
    durationSec: 10,
    clips: [realClip],
    version: 2,
  };

  const mobileEmptyStub: StoredProject = {
    id: 'proj_mob_empty',
    name: 'Dự án 1',
    createdAt: '2026-12-20T03:00:00.000Z',
    updatedAt: '2026-12-20T03:00:00.000Z',
    aspectRatio: '16:9',
    durationSec: 0,
    clips: [],
    version: 1,
  };

  const mobileRealSameName: StoredProject = {
    id: 'proj_mob_real',
    name: 'dự án 1',
    createdAt: '2026-12-20T04:00:00.000Z',
    updatedAt: '2026-12-20T01:30:00.000Z',
    aspectRatio: '16:9',
    durationSec: 6,
    clips: [{ ...realClip, id: 'clip_mob_1', duration: 6 }],
    version: 1,
  };

  assert.equal(isTrivialEmptyProjectStub(mobileEmptyStub), true);
  assert.equal(isTrivialEmptyProjectStub(pcProj), false);

  const res = deduplicateAccountProjects([pcProj, mobileEmptyStub, mobileRealSameName], 'vi');
  assert.deepEqual(res.prunedEmptyIds, ['proj_mob_empty']);
  assert.equal(res.projects.length, 2);
  assert.equal(res.renamedProjects.length, 1);
  const keptWinner = res.projects.find((p) => p.id === 'proj_pc_1');
  const renamedMob = res.projects.find((p) => p.id === 'proj_mob_real');
  assert.equal(keptWinner?.name, 'Dự án 1');
  assert.equal(renamedMob?.name, 'dự án 1 (2)');
});

test('sign-out purge preserves unsynced local projects, getAllProjects retries past transient errors, and empty user projects survive sync', async () => {
  const store = new Map<string, string>();
  const origLs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => store.delete(k),
    },
  });
  const origFetch = globalThis.fetch;

  try {
    const uid = 'user_logout_test_1';
    const uidSanitized = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);

    // Seed local fallback with 1 confirmed cloud project and 1 unsynced offline project
    const cloudConfirmed: StoredProject = {
      id: 'proj_cloud_ok',
      name: 'Synced Project',
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:01:00.000Z',
      aspectRatio: '9:16',
      durationSec: 5,
      clips: [],
      metadata: { userId: uid },
      version: 1,
    };
    const unsyncedOffline: StoredProject = {
      id: 'proj_unsynced_local',
      name: 'Offline Draft',
      createdAt: '2026-12-21T00:02:00.000Z',
      updatedAt: '2026-12-21T00:03:00.000Z',
      aspectRatio: '16:9',
      durationSec: 0,
      clips: [],
      metadata: { userId: uid },
      version: 1,
    };
    store.set('tdo_cut_projects_backup_v1', JSON.stringify([cloudConfirmed, unsyncedOffline]));
    store.set(`tdo_cut_known_cloud_ids_v1:${uidSanitized}`, JSON.stringify(['proj_cloud_ok']));

    // 1. Purge on sign out removes cloud-confirmed cache ONLY, preserving unsynced project
    await purgeSignedInUserLocalCache(uid);
    const afterPurge = JSON.parse(store.get('tdo_cut_projects_backup_v1') || '[]') as StoredProject[];
    assert.equal(afterPurge.some((p) => p.id === 'proj_cloud_ok'), false);
    assert.equal(afterPurge.some((p) => p.id === 'proj_unsynced_local'), true);

    // 2. Guest scope after sign out sees 0 user projects (strict account isolation)
    setProjectDbAuthUser(null);
    const guestView = await getAllProjects();
    assert.equal(guestView.length, 0);

    // 3. Re-login: first GET /api/projects fails with 503 (transient cold-start), retry succeeds
    setProjectDbAuthUser(uid);
    let getCount = 0;
    let postedIds: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/db/status')) {
        return new Response(
          JSON.stringify({ ok: true, connected: true, engine: 'postgresql', provider: 'neon' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/projects') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        if (body?.id) postedIds.push(body.id);
        return new Response(
          JSON.stringify({ ok: true, updatedAt: new Date().toISOString(), version: 1 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/projects')) {
        getCount++;
        if (getCount === 1) {
          return new Response(JSON.stringify({ ok: false, error: 'Transient 503' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ ok: true, data: [cloudConfirmed] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    // syncLocalProjectsToPostgres must upload user-owned empty 'Offline Draft' instead of deleting it!
    const syncRes = await syncLocalProjectsToPostgres();
    // On first GET 503, sync returns failed: 1 without deleting anything; now test getAllProjects retry recovery!
    assert.equal(syncRes.failed, 1);

    getCount = 0;
    const restoredOnRelogin = await getAllProjects();
    assert.equal(getLastCloudProjectsSyncOk(), true);
    assert.equal(getCount, 2, 'Expected getAllProjects to retry past transient 503');
    assert.ok(restoredOnRelogin.some((p) => p.id === 'proj_cloud_ok'));
    assert.ok(restoredOnRelogin.some((p) => p.id === 'proj_unsynced_local'));

    // Next sync uploads 'proj_unsynced_local' even though clips: [] because it belongs to uid
    const syncRes2 = await syncLocalProjectsToPostgres();
    assert.equal(syncRes2.uploaded, 1);
    assert.deepEqual(postedIds, ['proj_unsynced_local']);
  } finally {
    setProjectDbAuthUser(null);
    resetPostgresAvailability();
    globalThis.fetch = origFetch;
    if (origLs) {
      Object.defineProperty(globalThis, 'localStorage', origLs);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  }
});

test('deleteProjectsBulkPermanently dispatches parallel DELETE calls for all project IDs', async () => {
  const origFetch = globalThis.fetch;
  const deletedUrls: string[] = [];
  setProjectDbAuthUser('usr_bulk_test');
  resetPostgresAvailability();

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (init?.method === 'DELETE' && url.includes('/api/projects/')) {
      deletedUrls.push(url);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    await deleteProjectsBulkPermanently(['proj_bulk_1', 'proj_bulk_2', 'proj_bulk_1']);
    assert.equal(deletedUrls.length, 2, 'Deduplicated IDs deleted in parallel');
    assert.ok(deletedUrls.some((u) => u.endsWith('/api/projects/proj_bulk_1')));
    assert.ok(deletedUrls.some((u) => u.endsWith('/api/projects/proj_bulk_2')));
  } finally {
    setProjectDbAuthUser(null);
    resetPostgresAvailability();
    globalThis.fetch = origFetch;
  }
});

test('isUsableMediaUrl and inspectMissingProjectMedia treat session-tracked blobs as healthy and expired cross-device blobs as missing', () => {
  const liveBlobUrl = 'blob:http://localhost:5173/live-local-clip-1';
  const deadCrossDeviceUrl = 'blob:https://tdocut.vercel.app/dead-cross-device-2';
  registerObjectUrl(liveBlobUrl);

  try {
    const liveClip = createDefaultClip({
      id: 'clip_live_local',
      name: 'LocalVideo.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 8,
    }) as any;
    liveClip.mediaUrl = liveBlobUrl;
    liveClip.filePath = 'imports/LocalVideo.mp4';

    const deadClip = createDefaultClip({
      id: 'clip_dead_remote',
      name: 'RemoteVideo.mp4',
      trackIndex: 0,
      startTime: 8,
      duration: 6,
    }) as any;
    deadClip.mediaUrl = deadCrossDeviceUrl;
    deadClip.mediaStorageKey = 'card_media-99';
    deadClip.mediaCardId = 'media-99';
    deadClip.fileSizeBytes = 42_000_000;

    assert.equal(isUsableMediaUrl(liveBlobUrl), true);
    assert.equal(isUsableMediaUrl(deadCrossDeviceUrl, 'card_media-99'), false);

    const missing = inspectMissingProjectMedia([liveClip, deadClip]);
    assert.equal(missing.length, 1);
    assert.equal(missing[0].clipId, 'clip_dead_remote');
    assert.equal(missing[0].byteSize, 42_000_000);
    assert.equal(missing[0].mediaCardId, 'media-99');
  } finally {
    revokeDetachedBlobUrls([liveBlobUrl], []);
  }
});

test('relinkProjectMediaFiles supports renamed mobile files, split segments, and targeted card relinks', async () => {
  const origCreate = URL.createObjectURL;
  let seq = 0;
  URL.createObjectURL = () => `blob:http://localhost:5173/relinked-${++seq}`;

  try {
    const splitA = createDefaultClip({
      id: 'clip_split_a',
      name: 'PC_Original_Douyin.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 4,
    }) as any;
    splitA.mediaUrl = 'blob:https://tdocut.vercel.app/dead-1';
    splitA.mediaStorageKey = 'card_media-1';
    splitA.mediaCardId = 'media-1';

    const splitB = createDefaultClip({
      id: 'clip_split_b',
      name: 'PC_Original_Douyin.mp4',
      trackIndex: 0,
      startTime: 4,
      duration: 4,
    }) as any;
    splitB.mediaUrl = 'blob:https://tdocut.vercel.app/dead-1';
    splitB.mediaStorageKey = 'card_media-1';
    splitB.mediaCardId = 'media-1';

    // Simulate mobile picker returning an opaque renamed filename like 1000045678.mp4
    const mobilePickedFile = new File([new Uint8Array([1, 2, 3, 4])], '1000045678.mp4', {
      type: 'video/mp4',
    });

    const result = await relinkProjectMediaFiles([splitA, splitB], [mobilePickedFile], {
      targetCardId: 'media-1',
      allowCompatibleFallback: true,
    });

    assert.equal(result.relinkedCount, 2);
    assert.equal(result.clips[0].mediaUrl, 'blob:http://localhost:5173/relinked-1');
    assert.equal(result.clips[1].mediaUrl, 'blob:http://localhost:5173/relinked-1');
    assert.equal(result.clips[0].mediaStorageKey, result.clips[1].mediaStorageKey);
    assert.equal(result.clips[0].fileSizeBytes, 4);
    assert.equal(inspectMissingProjectMedia(result.clips).length, 0);
  } finally {
    URL.createObjectURL = origCreate;
  }
});

test('mergeLocalMediaKeysIntoRemoteProject and collectReferencedMediaKeysFromProjects preserve mediaStorageKey and Media Pool cards', () => {
  const localProj: StoredProject = {
    id: 'proj_merge_1',
    name: 'Local Master',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:01:00.000Z',
    aspectRatio: '9:16',
    durationSec: 10,
    clips: [
      {
        ...createDefaultClip({ id: 'c1', name: 'Clip1.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
        mediaStorageKey: 'card_media-10',
        fileSizeBytes: 9_500_000,
      } as any,
    ],
    metadata: {
      mediaCards: [
        { id: 'media-unused', name: 'Broll.mp4', mediaStorageKey: 'card_media-unused' },
      ],
    },
    version: 1,
  };

  const remoteProj: StoredProject = {
    ...localProj,
    updatedAt: '2026-12-21T00:02:00.000Z',
    clips: [
      createDefaultClip({ id: 'c1', name: 'Clip1.mp4', trackIndex: 0, startTime: 0, duration: 10 }),
    ],
    metadata: {},
  };

  const merged = mergeLocalMediaKeysIntoRemoteProject(remoteProj, localProj);
  assert.equal((merged.clips[0] as any).mediaStorageKey, 'card_media-10');
  assert.equal(merged.clips[0].fileSizeBytes, 9_500_000);
  assert.equal((merged.metadata?.mediaCards as any[])[0].mediaStorageKey, 'card_media-unused');

  const keys = collectReferencedMediaKeysFromProjects([merged]);
  assert.ok(keys.has('card_media-10'));
  assert.ok(keys.has('card_media-unused'));
});

test('Desktop mode saves locally without auto-syncing Neon DB until manual sync is triggered', async () => {
  const prevWin = (globalThis as any).window;
  const origFetch = globalThis.fetch;
  const requestedUrls: string[] = [];

  try {
    (globalThis as any).window = {
      __TDOCUT_DESKTOP__: true,
      location: { origin: 'http://127.0.0.1:41234' },
    };
    assert.equal(isDesktopManualCloudOnlyMode(), true);
    setProjectDbAuthUser('desktop-user-1');

    globalThis.fetch = (async (input: any) => {
      const url = String(input || '');
      requestedUrls.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, connected: true, data: [] }),
      } as any;
    }) as any;

    const proj: StoredProject = {
      id: 'proj_desktop_local_1',
      name: 'Desktop Offline Edit',
      createdAt: '2026-12-24T00:00:00.000Z',
      updatedAt: '2026-12-24T00:00:00.000Z',
      aspectRatio: '16:9',
      durationSec: 5,
      clips: [],
      version: 1,
    };

    await saveProject(proj);
    const localList = await getAllProjects();
    const autoSyncRes = await syncLocalProjectsToPostgres();

    assert.equal(autoSyncRes.uploaded, 0);
    assert.equal(autoSyncRes.skipped, 0);
    assert.equal(autoSyncRes.failed, 0);
    assert.equal(
      requestedUrls.some((u) => u.includes('/api/projects')),
      false,
      `Desktop auto-path must not hit cloud /api/projects, saw: ${requestedUrls.join(', ')}`
    );
    assert.equal(
      requestedUrls.some((u) => u.includes('/api/desktop/projects/save')),
      true,
      'Desktop saveProject must mirror manifest locally'
    );
    assert.ok(Array.isArray(localList));

    requestedUrls.length = 0;
    await saveProject(proj, { manualSync: true });
    assert.equal(
      requestedUrls.some((u) => u.endsWith('/api/projects') || u.includes('tdocut.vercel.app/api/projects')),
      true,
      'Explicit manualSync: true should upload to Neon Cloud DB on Desktop'
    );

    requestedUrls.length = 0;
    await getAllProjects({ forceCloudSync: true });
    assert.equal(
      requestedUrls.some((u) => u.includes('/api/projects')),
      true,
      'Explicit forceCloudSync: true should fetch projects from Neon Cloud DB on Desktop'
    );

    requestedUrls.length = 0;
    await syncLocalProjectsToPostgres({ manual: true });
    assert.equal(
      requestedUrls.some((u) => u.includes('/api/projects')),
      true,
      'Explicit syncLocalProjectsToPostgres({ manual: true }) should trigger Cloud sync on Desktop'
    );
  } finally {
    setProjectDbAuthUser(null);
    globalThis.fetch = origFetch;
    if (prevWin === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = prevWin;
    }
  }
});

test('relinkProjectMediaFiles accepts empty-MIME mobile Content-URI files without extension', async () => {
  const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const origCreateUrl = URL.createObjectURL;
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => store.delete(k),
    },
  });
  let counter = 0;
  URL.createObjectURL = () => `blob:https://tdocut.local/mobile-relink-${++counter}`;

  try {
    const missingClip = createDefaultClip({
      id: 'clip_mobile_1',
      name: 'clip_mobile_camera.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 5,
      mediaUrl: 'blob:https://tdocut.local/dead-old-url',
      mediaStorageKey: 'card_mobile_1',
      filePath: 'imports/clip_mobile_camera.mp4',
    });

    const androidContentUriFile = new File(
      [new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70])],
      '1000088123',
      { type: '' }
    );

    const { clips: updated, relinkedCount } = await relinkProjectMediaFiles(
      [missingClip],
      [androidContentUriFile],
      { targetClipIds: ['clip_mobile_1'], allowCompatibleFallback: true }
    );

    assert.equal(relinkedCount, 1);
    assert.ok(updated[0].mediaUrl?.startsWith('blob:https://tdocut.local/mobile-relink-'));
    assert.equal(isUsableMediaUrl(updated[0].mediaUrl, updated[0].mediaStorageKey), true);
  } finally {
    URL.createObjectURL = origCreateUrl;
    if (origLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', origLocalStorage);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  }
});

test('restoreProjectMediaBlobs recovers cloud-synced project clip via local cross-project fingerprint index', async () => {
  const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const origCreateUrl = URL.createObjectURL;
  const origFetch = globalThis.fetch;
  const store = new Map<string, string>();
  const opfsFiles = new Map<string, Uint8Array>();

  const mockOpfsDir = {
    async getDirectoryHandle() {
      return mockOpfsDir;
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      if (!opts?.create && !opfsFiles.has(name)) {
        throw new Error('NotFoundError');
      }
      return {
        async createWritable() {
          const chunks: Uint8Array[] = [];
          return {
            async write(chunk: Uint8Array | Blob | ArrayBuffer) {
              if (chunk instanceof Uint8Array) {
                chunks.push(chunk);
              } else if (chunk instanceof ArrayBuffer) {
                chunks.push(new Uint8Array(chunk));
              } else if (chunk && typeof (chunk as Blob).arrayBuffer === 'function') {
                chunks.push(new Uint8Array(await (chunk as Blob).arrayBuffer()));
              }
            },
            async close() {
              const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
              const merged = new Uint8Array(total);
              let off = 0;
              for (const c of chunks) {
                merged.set(c, off);
                off += c.byteLength;
              }
              opfsFiles.set(name, merged);
            },
          };
        },
        async getFile() {
          const data = opfsFiles.get(name);
          if (!data) throw new Error('NotFoundError');
          return new File([data.slice()], name, { type: 'video/mp4' });
        },
      };
    },
    async removeEntry(name: string) {
      opfsFiles.delete(name);
    },
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => store.delete(k),
    },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      storage: {
        persist: async () => true,
        getDirectory: async () => mockOpfsDir,
      },
    },
  });
  let seq = 0;
  URL.createObjectURL = () => `blob:https://tdocut.local/fingerprint-${++seq}`;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  try {
    const sampleBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const localFile = new File([sampleBytes], 'vacation_clip.mp4', { type: 'video/mp4' });
    const cachedUrl = URL.createObjectURL(localFile);
    registerObjectUrl(cachedUrl);
    const persisted = await persistSingleMediaBlob('local_orig_key_111', localFile, cachedUrl, 'vacation_clip.mp4');
    assert.equal(persisted, true);

    const syncedClip = createDefaultClip({
      id: 'clip_cloud_sync_1',
      name: 'vacation_clip.mp4',
      trackIndex: 0,
      startTime: 0,
      duration: 6,
      mediaUrl: 'blob:https://other-device.local/stale-blob',
      mediaStorageKey: 'cloud_remote_key_999',
      fileSizeBytes: localFile.size,
    });

    const restored = await restoreProjectMediaBlobs([syncedClip], 'proj_cloud_synced_2');
    assert.equal(restored.length, 1);
    assert.equal(restored[0].mediaUrl, cachedUrl);
    assert.equal(isUsableMediaUrl(restored[0].mediaUrl, restored[0].mediaStorageKey), true);
  } finally {
    globalThis.fetch = origFetch;
    URL.createObjectURL = origCreateUrl;
    if (origNavigator) {
      Object.defineProperty(globalThis, 'navigator', origNavigator);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
    if (origLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', origLocalStorage);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  }
});
