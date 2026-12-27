/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { TimelineClip } from './timelineEngine';
import type { StoredProject } from './projectDatabase';

let fallbackClientSeq = 0;

/**
 * Generates a compact hex token using Web Crypto (`crypto.getRandomValues`) with
 * a monotonic fallback for restricted environments, avoiding `Math.random()` IDs.
 */
export function createSecureClientRandomToken(byteCount = 4): string {
  const safeBytes = Math.max(2, Math.min(16, Math.floor(byteCount)));
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const buf = new Uint8Array(safeBytes);
    cryptoApi.getRandomValues(buf);
    let hex = '';
    for (let i = 0; i < buf.length; i += 1) {
      hex += buf[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  fallbackClientSeq = (fallbackClientSeq + 1) >>> 0;
  return `${Date.now().toString(16)}${fallbackClientSeq.toString(16).padStart(4, '0')}`;
}

export interface StorageQuotaMetrics {
  usageMb: number;
  quotaMb: number;
  usagePercent: number;
  isEstimatedFromFallback: boolean;
  isNearQuota: boolean;
}

/**
 * Safely computes browser storage quota metrics in MB, guarding against NaN/Infinity,
 * negative values, or zero/missing navigator.storage.estimate() reports.
 */
export function computeSafeStorageQuotaMetrics(
  usageBytes?: number | null,
  quotaBytes?: number | null,
  fallbackMediaBytes?: number | null
): StorageQuotaMetrics {
  const safeUsage =
    typeof usageBytes === 'number' && Number.isFinite(usageBytes) && usageBytes > 0
      ? usageBytes
      : 0;
  const safeQuota =
    typeof quotaBytes === 'number' && Number.isFinite(quotaBytes) && quotaBytes > 0
      ? quotaBytes
      : 0;
  const safeFallback =
    typeof fallbackMediaBytes === 'number' &&
    Number.isFinite(fallbackMediaBytes) &&
    fallbackMediaBytes > 0
      ? fallbackMediaBytes
      : 0;

  const isEstimatedFromFallback = safeUsage === 0 && safeFallback > 0;
  const effectiveUsage = isEstimatedFromFallback ? safeFallback : safeUsage;

  const usageMb = Number((effectiveUsage / (1024 * 1024)).toFixed(2));
  const quotaMb = Number((safeQuota / (1024 * 1024)).toFixed(2));
  const usagePercent =
    safeQuota > 0
      ? Math.min(100, Math.max(0, Number(((effectiveUsage / safeQuota) * 100).toFixed(1))))
      : 0;
  const isNearQuota =
    safeQuota > 0 &&
    (usagePercent >= 85 || safeQuota - effectiveUsage < 50 * 1024 * 1024);

  return {
    usageMb,
    quotaMb,
    usagePercent,
    isEstimatedFromFallback,
    isNearQuota,
  };
}

function normalizeIsoTimestamp(value: unknown, fallbackIso: string): string {
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return fallbackIso;
}

/**
 * Validates and normalizes a single clip object from storage or backup JSON.
 * Returns null if the item is not a valid clip object with a usable id.
 */
export function validateProjectClipRecord(raw: unknown): TimelineClip | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!rawId) {
    return null;
  }

  const trackIndex =
    typeof obj.trackIndex === 'number' && Number.isFinite(obj.trackIndex) && obj.trackIndex >= 0
      ? Math.floor(obj.trackIndex)
      : 0;
  const startTime =
    typeof obj.startTime === 'number' && Number.isFinite(obj.startTime) && obj.startTime >= 0
      ? obj.startTime
      : 0;
  const duration =
    typeof obj.duration === 'number' && Number.isFinite(obj.duration) && obj.duration > 0
      ? Math.max(0.01, obj.duration)
      : 0.1;
  const sourceIn =
    typeof obj.sourceIn === 'number' && Number.isFinite(obj.sourceIn) && obj.sourceIn >= 0
      ? obj.sourceIn
      : 0;
  const speed =
    typeof obj.speed === 'number' && Number.isFinite(obj.speed) && obj.speed > 0
      ? Math.max(0.1, Math.min(16, obj.speed))
      : 1;
  const volume =
    typeof obj.volume === 'number' && Number.isFinite(obj.volume)
      ? Math.max(0, Math.min(200, obj.volume))
      : 100;
  const cropRatio =
    typeof obj.cropRatio === 'number' && Number.isFinite(obj.cropRatio) && obj.cropRatio > 0
      ? obj.cropRatio
      : 1;

  return {
    ...(obj as unknown as TimelineClip),
    id: rawId,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Clip',
    filePath: typeof obj.filePath === 'string' ? obj.filePath : '',
    mediaStorageKey:
      typeof obj.mediaStorageKey === 'string' && obj.mediaStorageKey.trim()
        ? obj.mediaStorageKey.trim()
        : undefined,
    trackIndex,
    startTime,
    duration,
    sourceIn,
    speed,
    volume,
    flipH: Boolean(obj.flipH),
    cropRatio,
    colorHex:
      typeof obj.colorHex === 'string' && obj.colorHex.trim() ? obj.colorHex.trim() : '#00CAE0',
    thumbnailUrl: typeof obj.thumbnailUrl === 'string' ? obj.thumbnailUrl : undefined,
    thumbnailDataUrl: typeof obj.thumbnailDataUrl === 'string' ? obj.thumbnailDataUrl : undefined,
  };
}

export interface ValidateProjectOptions {
  requireId?: boolean;
  fallbackUpdatedAt?: string;
}

/**
 * Validates and normalizes a StoredProject record against expected schema invariants.
 * Returns null if required fields (name, clips array, or id when requireId=true) are invalid.
 */
export function validateStoredProjectRecord(
  raw: unknown,
  options: ValidateProjectOptions = {}
): StoredProject | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || !Array.isArray(obj.clips)) {
    return null;
  }

  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (options.requireId && !rawId) {
    return null;
  }
  const nowIso = new Date().toISOString();
  const id = rawId || `project_${Date.now()}`;
  const createdAt = normalizeIsoTimestamp(obj.createdAt, nowIso);
  const updatedAt = options.fallbackUpdatedAt
    ? normalizeIsoTimestamp(options.fallbackUpdatedAt, nowIso)
    : normalizeIsoTimestamp(obj.updatedAt, createdAt);

  const normalizedClips: TimelineClip[] = [];
  for (const rawClip of obj.clips) {
    const validClip = validateProjectClipRecord(rawClip);
    if (validClip) {
      normalizedClips.push(validClip);
    }
  }

  const rawDuration = Number(obj.durationSec);
  const durationSec = Number.isFinite(rawDuration) && rawDuration >= 0 ? rawDuration : 0;
  const rawVersion = Number(obj.version);
  const version =
    Number.isFinite(rawVersion) && rawVersion >= 1 ? Math.floor(rawVersion) : 1;

  const metadata =
    obj.metadata && typeof obj.metadata === 'object' && !Array.isArray(obj.metadata)
      ? (obj.metadata as Record<string, unknown>)
      : {};

  return {
    id,
    name,
    createdAt,
    updatedAt,
    aspectRatio:
      typeof obj.aspectRatio === 'string' && obj.aspectRatio.trim()
        ? obj.aspectRatio.trim()
        : '16:9',
    durationSec,
    clips: normalizedClips,
    metadata,
    thumbnailUrl: typeof obj.thumbnailUrl === 'string' ? obj.thumbnailUrl : undefined,
    isDeletedInTrash: Boolean(obj.isDeletedInTrash),
    version,
  };
}

/**
 * Validates an untrusted array of projects (e.g. from localStorage or IndexedDB),
 * drops corrupted entries, deduplicates by id (keeping latest updatedAt), and sorts descending.
 */
export function validateStoredProjectList(raw: unknown): StoredProject[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const byId = new Map<string, StoredProject>();
  for (const item of raw) {
    const valid = validateStoredProjectRecord(item, { requireId: true });
    if (!valid) continue;
    const prev = byId.get(valid.id);
    if (!prev || Date.parse(valid.updatedAt) >= Date.parse(prev.updatedAt)) {
      byId.set(valid.id, valid);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
}

export interface RunIdbTransactionOptions<T> {
  db: IDBDatabase;
  storeName: string;
  mode: IDBTransactionMode;
  timeoutMs?: number;
  onInvalidState?: (err: unknown) => void;
  execute: (
    store: IDBObjectStore,
    tx: IDBTransaction,
    setResult: (val: T) => void
  ) => IDBRequest | void;
}

/**
 * Executes an IndexedDB transaction defensively:
 * - Resolves ONLY after `tx.oncomplete` (not prematurely on `req.onsuccess`)
 * - Handles `tx.onerror`, `tx.onabort`, `req.onerror`, and synchronous `InvalidStateError`
 * - Enforces a bounded timeout and clears timers on first settlement
 */
export function runIdbTransactionSafely<T>(
  options: RunIdbTransactionOptions<T>
): Promise<T | undefined> {
  const { db, storeName, mode, timeoutMs = 4000, onInvalidState, execute } = options;

  return new Promise<T | undefined>((resolve, reject) => {
    let settled = false;
    let hasResult = false;
    let resultValue: T | undefined = undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const finishResolve = (val: T | undefined) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (errName === 'InvalidStateError') {
        try {
          onInvalidState?.(err);
        } catch {
          // Ignore callback error
        }
      }
      reject(err instanceof Error ? err : new Error(String(err || 'IndexedDB transaction failed')));
    };

    let tx: IDBTransaction | null = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        try {
          tx?.abort();
        } catch {
          // Ignore abort errors on already-finished transaction
        }
        finishReject(new Error(`IndexedDB transaction timeout (${storeName})`));
      }, timeoutMs);
    }

    try {
      tx = db.transaction(storeName, mode);
      const activeTx = tx;
      const store = activeTx.objectStore(storeName);

      activeTx.oncomplete = () => {
        finishResolve(hasResult ? resultValue : undefined);
      };
      activeTx.onerror = () => {
        finishReject(activeTx.error || new Error(`IndexedDB transaction error (${storeName})`));
      };
      activeTx.onabort = () => {
        finishReject(activeTx.error || new Error(`IndexedDB transaction aborted (${storeName})`));
      };

      const req = execute(store, activeTx, (val: T) => {
        hasResult = true;
        resultValue = val;
      });

      if (req) {
        req.onsuccess = () => {
          if (!hasResult) {
            hasResult = true;
            resultValue = req.result as T;
          }
        };
        req.onerror = () => {
          finishReject(req.error || new Error(`IndexedDB request error (${storeName})`));
        };
      }
    } catch (syncErr) {
      finishReject(syncErr);
    }
  });
}

export function safeRevokeBlobUrls(urls: Iterable<string>): number {
  let revoked = 0;
  for (const url of urls) {
    if (typeof url === 'string' && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
        revoked++;
      } catch {
        // Ignore revoke errors in non-browser/closed contexts
      }
    }
  }
  return revoked;
}
