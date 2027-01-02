/**
 * @license
 * SPDX-License-Identifier: MIT
 */

/**
 * TDO-CUT Studio Project Database
 * High-performance hybrid storage powered by PostgreSQL with IndexedDB cache fallback.
 * Guarantees that user projects, clips, timelines, and metadata are persisted safely in PostgreSQL.
 */

import { generateUniqueProjectName, TimelineClip } from './timelineEngine';
import { isTrackedObjectUrl, registerObjectUrl } from './objectUrlRegistry';
import { resolveCloudApiUrl, isDesktopAppShell, isLocalDesktopServerOrigin, shouldRouteCloudApisToVercel } from '../lib/apiBase';
import {
  computeSafeStorageQuotaMetrics,
  createSecureClientRandomToken,
  runIdbTransactionSafely,
  safeRevokeBlobUrls,
  validateStoredProjectList,
  validateStoredProjectRecord,
} from './storageSafety';

export interface StoredProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:3' | '21:9' | string;
  durationSec: number;
  clips: TimelineClip[];
  metadata?: Record<string, any>;
  thumbnailUrl?: string;
  isDeletedInTrash?: boolean;
  version: number;
}

export interface DbWorkspaceUserProfile {
  id: string;
  displayName: string;
  email?: string;
  deviceLabel?: string;
  role: string;
  createdAt: string;
  lastSeenAt: string;
  projectCount?: number;
  activeProjectCount?: number;
  totalDurationSec?: number;
}

export interface DbAdminOverviewResponse {
  counts: {
    users: number;
    projects: number;
    activeProjects: number;
    trashProjects: number;
    snapshots: number;
    assets: number;
    auditLogs: number;
    settings: number;
  };
  users: DbWorkspaceUserProfile[];
  projects: Array<{
    id: string;
    name: string;
    workspaceId?: string;
    aspectRatio: string;
    durationSec: number;
    clipCount: number;
    isDeletedInTrash: boolean;
    version: number;
    updatedAt: string;
  }>;
  recentAuditLogs: Array<{
    id: string;
    projectId: string;
    actor: string;
    action: string;
    createdAt: string;
  }>;
}

export interface DbStatusResponse {
  connected: boolean;
  configured?: boolean;
  engine: 'postgresql' | 'indexeddb_fallback';
  provider?: 'neon' | 'supabase' | 'docker-postgres' | 'custom-postgres' | 'unconfigured' | string;
  host?: string;
  database?: string;
  message?: string;
  overview?: DbAdminOverviewResponse;
}

const DB_NAME = 'tdo_cut_studio_db';
const DB_VERSION = 2;
const MEDIA_STORE_NAME = 'media_blobs';
const STORE_NAME = 'projects';
const FALLBACK_KEY = 'tdo_cut_projects_backup_v1';
const WORKSPACE_SYNC_KEY = 'tdo_cut_workspace_sync_id';
const WORKSPACE_PROFILE_KEY = 'tdo_cut_user_profile_v1';
const KNOWN_CLOUD_IDS_KEY = 'tdo_cut_known_cloud_ids_v1';
const AUTH_BEARER_STORAGE_KEY = 'tdocut_auth_bearer_token_v1';
const MEDIA_FINGERPRINT_INDEX_KEY = 'tdocut_media_fingerprints_v1';
const OPFS_MEDIA_DIR_NAME = 'tdocut-media';
export const GUEST_MAX_LOCAL_PROJECTS = 2;
const MAX_PORTABLE_ASSET_BYTES = 1.5 * 1024 * 1024; // 1.5 MB inline cross-device sync threshold
const MAX_CLOUD_CHUNKED_ASSET_BYTES = 25 * 1024 * 1024; // 25 MB chunked cloud sync cap per asset
const CLOUD_ASSET_CHUNK_BYTES = Math.floor(1.4 * 1024 * 1024); // ~1.9 MB JSON per chunk (< 4.5 MB Vercel limit)
const VERCEL_SAFE_PROJECT_PAYLOAD_BYTES = 3.5 * 1024 * 1024; // Keep POST body safely below Vercel 4.5 MB limit

const uploadedCloudAssetKeys = new Set<string>();
const inflightCloudAssetUploads = new Map<string, Promise<void>>();
const inflightCloudAssetDownloads = new Map<string, Promise<Blob | null>>();

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const sliceSize = 0x8000;
  for (let i = 0; i < bytes.length; i += sliceSize) {
    const slice = bytes.subarray(i, Math.min(i + sliceSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

let dbInstance: IDBDatabase | null = null;
let postgresApiUnavailable = false;
let postgresUnavailableAtMs = 0;
let activeAuthUserId: string | null = null;
let authScopeEpoch = 0;

function readLastCloudSyncTimestamp(userId: string): number {
  try {
    if (typeof localStorage === 'undefined' || !userId) return 0;
    const raw = Number(localStorage.getItem(`tdo_cut_last_cloud_sync:${userId}`) || '0');
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

function writeLastCloudSyncTimestamp(userId: string, tsMs: number): void {
  try {
    if (typeof localStorage === 'undefined' || !userId) return;
    localStorage.setItem(`tdo_cut_last_cloud_sync:${userId}`, String(tsMs));
  } catch {
    // Ignore storage error
  }
}

export function setProjectDbAuthUser(userId?: string | null): void {
  const clean = typeof userId === 'string' ? userId.trim() : '';
  const next = clean || null;
  if (next !== activeAuthUserId) {
    authScopeEpoch++;
    activeAuthUserId = next;
  }
}

export function resetWorkspaceIdentityOnSignOut(): void {
  authScopeEpoch++;
  activeAuthUserId = null;
  inflightSyncLocalTask = null;
  inflightCloudAssetUploads.clear();
  inflightCloudAssetDownloads.clear();
  uploadedCloudAssetKeys.clear();
  safeRevokeBlobUrls(restoredBlobUrlCache.values());
  restoredBlobUrlCache.clear();
  savedMediaUrlKeys.clear();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(WORKSPACE_SYNC_KEY);
      localStorage.removeItem(`${WORKSPACE_SYNC_KEY}:guest`);
      localStorage.removeItem(WORKSPACE_PROFILE_KEY);
      localStorage.removeItem(`${WORKSPACE_PROFILE_KEY}:guest`);
    }
  } catch {
    // Ignore storage error
  }
}

export function getProjectDbAuthUserId(): string | null {
  return activeAuthUserId;
}

let lastCloudProjectsSyncOk = true;

export function getLastCloudProjectsSyncOk(): boolean {
  return lastCloudProjectsSyncOk;
}

export function resetPostgresAvailability(): void {
  postgresApiUnavailable = false;
  postgresUnavailableAtMs = 0;
}

function getScopedStorageKey(baseKey: string): string {
  const uid = activeAuthUserId ? activeAuthUserId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : 'guest';
  return `${baseKey}:${uid}`;
}

export function getWorkspaceSyncId(): string {
  if (activeAuthUserId) {
    const cleanUid = activeAuthUserId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    return cleanUid ? `acct_${cleanUid}` : '';
  }
  try {
    if (typeof localStorage === 'undefined') return '';
    return (localStorage.getItem(getScopedStorageKey(WORKSPACE_SYNC_KEY)) || '').trim();
  } catch {
    return '';
  }
}

export function setWorkspaceSyncId(nextId: string): string {
  if (activeAuthUserId) {
    return getWorkspaceSyncId();
  }
  const clean = String(nextId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  if (!clean) return getWorkspaceSyncId();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getScopedStorageKey(WORKSPACE_SYNC_KEY), clean);
    }
  } catch {
    // Ignore storage error
  }
  return clean;
}

export function loadLocalWorkspaceProfile(): { displayName: string; email: string; deviceLabel: string } {
  const fallbackDevice =
    typeof navigator !== 'undefined' && navigator.userAgent
      ? /android|iphone|ipad|mobile/i.test(navigator.userAgent)
        ? 'Mobile Browser'
        : 'Desktop Browser'
      : 'Web Browser';
  if (!activeAuthUserId) {
    return { displayName: 'Khách (Guest)', email: '', deviceLabel: fallbackDevice };
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(getScopedStorageKey(WORKSPACE_PROFILE_KEY));
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          displayName: String(parsed?.displayName || 'Studio User').trim() || 'Studio User',
          email: String(parsed?.email || '').trim(),
          deviceLabel: String(parsed?.deviceLabel || fallbackDevice).trim() || fallbackDevice,
        };
      }
    }
  } catch {
    // Ignore storage error
  }
  return { displayName: 'Studio User', email: '', deviceLabel: fallbackDevice };
}

export function saveLocalWorkspaceProfile(profile: {
  displayName?: string;
  email?: string;
  deviceLabel?: string;
}): { displayName: string; email: string; deviceLabel: string } {
  const prev = loadLocalWorkspaceProfile();
  const next = {
    displayName:
      typeof profile.displayName === 'string' && profile.displayName.trim()
        ? profile.displayName.trim().slice(0, 120)
        : prev.displayName,
    email: typeof profile.email === 'string' ? profile.email.trim().slice(0, 180) : prev.email,
    deviceLabel:
      typeof profile.deviceLabel === 'string' && profile.deviceLabel.trim()
        ? profile.deviceLabel.trim().slice(0, 120)
        : prev.deviceLabel,
  };
  if (!activeAuthUserId) {
    return next;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getScopedStorageKey(WORKSPACE_PROFILE_KEY), JSON.stringify(next));
      localStorage.removeItem(WORKSPACE_PROFILE_KEY);
    }
  } catch {
    // Ignore storage error
  }
  return next;
}

/**
 * Ensures serialized JSON stays comfortably under Vercel's 4.5 MB serverless body cap
 * by compacting bulky inline base64 blobs only when total payload exceeds 3.5 MB.
 */
export function prepareProjectForPostgresUpload(project: StoredProject): StoredProject {
  const rawJson = JSON.stringify(project);
  if (rawJson.length <= VERCEL_SAFE_PROJECT_PAYLOAD_BYTES) {
    return project;
  }
  const strippedClips = project.clips.map((c) => {
    const next: TimelineClip & { metadata?: Record<string, any> } = { ...c };
    if (next.metadata && typeof next.metadata.portableDataUrl === 'string') {
      const { portableDataUrl: _omit, ...restMeta } = next.metadata;
      next.metadata = restMeta;
    }
    if (next.mediaStorageKey && next.mediaUrl && next.mediaUrl.startsWith('data:') && next.mediaUrl.length > 64 * 1024) {
      next.mediaUrl = '';
    }
    if (next.thumbnailUrl && next.thumbnailUrl.startsWith('data:') && next.thumbnailUrl.length > 32 * 1024) {
      next.thumbnailUrl = undefined;
    }
    if (next.thumbnailDataUrl && next.thumbnailDataUrl.startsWith('data:') && next.thumbnailDataUrl.length > 32 * 1024) {
      next.thumbnailDataUrl = undefined;
    }
    return next;
  });
  const strippedMetaCards = Array.isArray(project.metadata?.mediaCards)
    ? project.metadata.mediaCards.map((card: any) => {
        if (!card || typeof card !== 'object') return card;
        const nextCard = { ...card };
        if (typeof nextCard.mediaUrl === 'string' && nextCard.mediaUrl.startsWith('data:') && nextCard.mediaUrl.length > 64 * 1024) {
          nextCard.mediaUrl = '';
        }
        if (typeof nextCard.thumbnailUrl === 'string' && nextCard.thumbnailUrl.startsWith('data:') && nextCard.thumbnailUrl.length > 32 * 1024) {
          nextCard.thumbnailUrl = undefined;
        }
        return nextCard;
      })
    : undefined;
  const compact: StoredProject = {
    ...project,
    ...(project.thumbnailUrl && project.thumbnailUrl.startsWith('data:') && project.thumbnailUrl.length > 64 * 1024
      ? { thumbnailUrl: undefined }
      : {}),
    ...(strippedMetaCards
      ? {
          metadata: {
            ...(project.metadata || {}),
            mediaCards: strippedMetaCards,
          },
        }
      : {}),
    clips: strippedClips,
  };
  return compact;
}

export function isStaticBrowserDeployment(): boolean {
  if (typeof window !== 'undefined') {
    const h = window.location.hostname;
    if (h !== 'localhost' && h !== '127.0.0.1' && !h.endsWith('.local')) {
      return postgresApiUnavailable;
    }
  }
  return false;
}

const resetDbOnInvalidState = () => {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close error
    }
    dbInstance = null;
  }
};

export async function getLocalCacheStats(): Promise<{
  projectCount: number;
  mediaBlobCount: number;
  estimatedMb: number;
  estimatedBytes: number;
}> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return { projectCount: 0, mediaBlobCount: 0, estimatedMb: 0, estimatedBytes: 0 };
  }
  try {
    const db = await getDB();
    const projRows =
      (await runIdbTransactionSafely<unknown[]>({
        db,
        storeName: STORE_NAME,
        mode: 'readonly',
        onInvalidState: resetDbOnInvalidState,
        execute: (store) => store.getAll(),
      }).catch(() => [])) ?? [];

    const mediaRows =
      (await runIdbTransactionSafely<Array<{ blob?: Blob }>>({
        db,
        storeName: MEDIA_STORE_NAME,
        mode: 'readonly',
        timeoutMs: 60000,
        onInvalidState: resetDbOnInvalidState,
        execute: (store) => store.getAll(),
      }).catch(() => [])) ?? [];

    const mediaBytes = mediaRows.reduce((sum: number, r) => sum + (r.blob?.size || 0), 0);
    const jsonBytes = projRows.reduce((sum: number, r) => {
      try {
        return sum + JSON.stringify(r).length;
      } catch {
        return sum;
      }
    }, 0);
    const bytes = mediaBytes + jsonBytes;
    return {
      projectCount: projRows.length,
      mediaBlobCount: mediaRows.length,
      estimatedMb: Number((bytes / (1024 * 1024)).toFixed(2)),
      estimatedBytes: bytes,
    };
  } catch {
    return { projectCount: 0, mediaBlobCount: 0, estimatedMb: 0, estimatedBytes: 0 };
  }
}

export function collectReferencedMediaKeysFromProjects(projects: StoredProject[]): Set<string> {
  const keys = new Set<string>();
  for (const proj of projects) {
    for (const clip of proj.clips || []) {
      if (typeof clip.mediaStorageKey === 'string' && clip.mediaStorageKey.trim()) {
        keys.add(clip.mediaStorageKey.trim());
      }
    }
    const metaCards = Array.isArray(proj.metadata?.mediaCards) ? proj.metadata.mediaCards : [];
    for (const card of metaCards) {
      if (card && typeof card === 'object') {
        const storageKey = typeof card.mediaStorageKey === 'string' ? card.mediaStorageKey.trim() : '';
        if (storageKey) keys.add(storageKey);
      }
    }
  }
  return keys;
}

export async function getBrowserStorageEstimate(): Promise<{
  usageMb: number;
  quotaMb: number;
  usagePercent: number;
  isNearQuota?: boolean;
}> {
  let usageBytes = 0;
  let quotaBytes = 0;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === 'number' && Number.isFinite(est.usage) ? est.usage : 0;
      quotaBytes = typeof est.quota === 'number' && Number.isFinite(est.quota) ? est.quota : 0;
    } catch {
      usageBytes = 0;
      quotaBytes = 0;
    }
  }

  let fallbackBytes = 0;
  if (usageBytes <= 0) {
    const cacheStats = await getLocalCacheStats().catch(() => ({ estimatedBytes: 0 }));
    fallbackBytes = cacheStats.estimatedBytes || 0;
  }

  const metrics = computeSafeStorageQuotaMetrics(usageBytes, quotaBytes, fallbackBytes);
  return {
    usageMb: metrics.usageMb,
    quotaMb: metrics.quotaMb,
    usagePercent: metrics.usagePercent,
    isNearQuota: metrics.isNearQuota,
  };
}

/**
 * Clear Origin CacheStorage (AI ONNX / Transformers models & SW caches) without touching projects or media blobs.
 */
export async function clearBrowserOriginCacheStorage(): Promise<{ clearedCaches: number }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { clearedCaches: 0 };
  }
  try {
    const keys = await window.caches.keys();
    let clearedCaches = 0;
    for (const k of keys) {
      const deleted = await window.caches.delete(k).catch(() => false);
      if (deleted) clearedCaches++;
    }
    return { clearedCaches };
  } catch {
    return { clearedCaches: 0 };
  }
}

export async function pruneOrphanedMediaBlobs(activeProjects?: StoredProject[]): Promise<{
  removedCount: number;
  freedMb: number;
}> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return { removedCount: 0, freedMb: 0 };
  }
  try {
    const rawAllProjects = await getIndexedDbProjectsRaw();
    const projects =
      activeProjects && activeProjects.length > 0
        ? [...rawAllProjects, ...activeProjects]
        : rawAllProjects;
    const referenced = collectReferencedMediaKeysFromProjects(projects);
    const db = await getDB();
    const rows =
      (await runIdbTransactionSafely<Array<{ key: string; blob?: Blob }>>({
        db,
        storeName: MEDIA_STORE_NAME,
        mode: 'readonly',
        timeoutMs: 60000,
        onInvalidState: resetDbOnInvalidState,
        execute: (store) => store.getAll(),
      }).catch(() => [])) ?? [];

    const orphaned = rows.filter((row) => row.key && !referenced.has(row.key));
    if (orphaned.length === 0) {
      return { removedCount: 0, freedMb: 0 };
    }

    let freedBytes = 0;
    const urlsToRevoke: string[] = [];
    await runIdbTransactionSafely<void>({
      db,
      storeName: MEDIA_STORE_NAME,
      mode: 'readwrite',
      onInvalidState: resetDbOnInvalidState,
      execute: (store) => {
        for (const item of orphaned) {
          freedBytes += item.blob?.size || 0;
          store.delete(item.key);
          const cachedUrl = restoredBlobUrlCache.get(item.key);
          if (cachedUrl && cachedUrl.startsWith('blob:')) {
            urlsToRevoke.push(cachedUrl);
          }
        }
      },
    });

    // Only evict caches and revoke blob URLs after IndexedDB commit succeeds
    for (const item of orphaned) {
      restoredBlobUrlCache.delete(item.key);
      savedMediaUrlKeys.delete(item.key);
      void deleteBlobFromOpfs(item.key);
    }
    safeRevokeBlobUrls(urlsToRevoke);

    return {
      removedCount: orphaned.length,
      freedMb: Number((freedBytes / (1024 * 1024)).toFixed(2)),
    };
  } catch {
    return { removedCount: 0, freedMb: 0 };
  }
}

export async function clearMediaBlobCache(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(MEDIA_FINGERPRINT_INDEX_KEY);
    }
  } catch {
    // Ignore storage error
  }
  await clearOpfsMediaDir().catch(() => {});
  if (typeof window === 'undefined' || !window.indexedDB) return;
  try {
    const db = await getDB();
    await runIdbTransactionSafely<void>({
      db,
      storeName: MEDIA_STORE_NAME,
      mode: 'readwrite',
      onInvalidState: resetDbOnInvalidState,
      execute: (store) => store.clear(),
    });
    safeRevokeBlobUrls(restoredBlobUrlCache.values());
    restoredBlobUrlCache.clear();
    savedMediaUrlKeys.clear();
  } catch {
    // Ignore clear error
  }
}

async function fetchApiWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 2500,
  bypassCooldown: boolean = false
): Promise<Response | null> {
  if (postgresApiUnavailable && !bypassCooldown) {
    // Cooldown auto-expires after 20s so transient offline blips never brick Cloud DB permanently
    if (Date.now() - postgresUnavailableAtMs < 20000) {
      return null;
    }
    postgresApiUnavailable = false;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const wsId = getWorkspaceSyncId();
    const mergedHeaders = new Headers(options.headers || {});
    if (wsId && !mergedHeaders.has('x-tdocut-workspace')) {
      mergedHeaders.set('x-tdocut-workspace', wsId);
    }
    if (typeof localStorage !== 'undefined' && !mergedHeaders.has('authorization')) {
      const bearerToken = (localStorage.getItem(AUTH_BEARER_STORAGE_KEY) || '').trim();
      if (bearerToken) {
        mergedHeaders.set('Authorization', `Bearer ${bearerToken}`);
      }
    }
    const targetUrl = resolveCloudApiUrl(url);
    const res = await fetch(targetUrl, {
      ...options,
      credentials: shouldRouteCloudApisToVercel() ? 'omit' : 'include',
      headers: mergedHeaders,
      signal: ctrl.signal,
    });
    const ct = res.headers.get('content-type') || '';
    const isMissingApiEndpoint =
      (res.status === 404 && !ct.includes('application/json')) ||
      res.status === 405 ||
      res.status === 501;
    if (isMissingApiEndpoint) {
      postgresApiUnavailable = true;
      postgresUnavailableAtMs = Date.now();
      return null;
    }
    if (!ct.includes('application/json')) {
      // Transient HTML 5xx/413 from Vercel: fail this call without poisoning unrelated endpoints for 20s
      return null;
    }
    postgresApiUnavailable = false;
    postgresUnavailableAtMs = 0;
    return res;
  } catch {
    postgresApiUnavailable = true;
    postgresUnavailableAtMs = Date.now();
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// INDEXEDDB LOCAL CACHE & OFFLINE FALLBACK
// ============================================================================

async function getDB(): Promise<IDBDatabase> {
  if (dbInstance) return dbInstance;
  if (typeof window === 'undefined' || !window.indexedDB) {
    throw new Error('IndexedDB is not available');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishResolve = (db: IDBDatabase) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      db.onversionchange = () => {
        try {
          db.close();
        } catch {}
        if (dbInstance === db) dbInstance = null;
      };
      db.onclose = () => {
        if (dbInstance === db) dbInstance = null;
      };
      dbInstance = db;
      resolve(db);
    };
    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reject(err);
    };

    const timeoutId = window.setTimeout(() => {
      finishReject(new Error('IndexedDB open timeout'));
    }, 2000);

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
          store.createIndex('isDeletedInTrash', 'isDeletedInTrash', { unique: false });
        }
        if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
          db.createObjectStore(MEDIA_STORE_NAME, { keyPath: 'key' });
        }
      };

      request.onblocked = () => {
        finishReject(new Error('IndexedDB upgrade blocked'));
      };

      request.onsuccess = () => {
        finishResolve(request.result);
      };

      request.onerror = () => {
        finishReject(request.error);
      };
    } catch (err) {
      finishReject(err);
    }
  });
}

function readLocalStorageFallback(): StoredProject[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    return validateStoredProjectList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function sanitizeProjectForLocalStorageFallback(project: StoredProject): StoredProject {
  return {
    ...project,
    thumbnailUrl:
      project.thumbnailUrl && project.thumbnailUrl.length > 2048 ? undefined : project.thumbnailUrl,
    clips: project.clips.map((c) => {
      const next: TimelineClip = { ...c };
      if (next.thumbnailUrl && next.thumbnailUrl.startsWith('data:') && next.thumbnailUrl.length > 2048) {
        next.thumbnailUrl = undefined;
      }
      if (next.thumbnailDataUrl && next.thumbnailDataUrl.startsWith('data:') && next.thumbnailDataUrl.length > 2048) {
        next.thumbnailDataUrl = undefined;
      }
      const nextAny = next as TimelineClip & { metadata?: Record<string, any> };
      if (nextAny.metadata && typeof nextAny.metadata.portableDataUrl === 'string') {
        const { portableDataUrl: _omit, ...restMeta } = nextAny.metadata;
        nextAny.metadata = restMeta;
      }
      return next;
    }),
  };
}

function writeLocalStorageFallback(projects: StoredProject[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const compact = projects.slice(0, 20).map(sanitizeProjectForLocalStorageFallback);
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(compact));
  } catch {
    // Storage quota warning
  }
}

function belongsToActiveAccountScope(proj: StoredProject, targetUserId: string | null): boolean {
  const projUserId = typeof proj.metadata?.userId === 'string' ? proj.metadata.userId.trim() : '';
  if (!targetUserId) {
    // Guest scope: only allow local guest drafts without another user's userId
    return !projUserId;
  }
  // Authenticated scope: strictly match userId or legacy guest draft without userId
  return !projUserId || projUserId === targetUserId;
}

async function getKnownCloudIds(): Promise<Set<string>> {
  try {
    if (typeof localStorage === 'undefined' || !activeAuthUserId) return new Set();
    const raw = localStorage.getItem(getScopedStorageKey(KNOWN_CLOUD_IDS_KEY));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

async function saveKnownCloudIds(ids: Set<string>): Promise<void> {
  try {
    if (typeof localStorage === 'undefined' || !activeAuthUserId) return;
    localStorage.setItem(getScopedStorageKey(KNOWN_CLOUD_IDS_KEY), JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // Ignore storage error
  }
}

async function markProjectKnownOnCloud(projectId: string): Promise<void> {
  if (!activeAuthUserId || !projectId) return;
  const known = await getKnownCloudIds();
  if (!known.has(projectId)) {
    known.add(projectId);
    await saveKnownCloudIds(known);
  }
}

async function unmarkProjectKnownOnCloud(projectId: string): Promise<void> {
  if (!activeAuthUserId || !projectId) return;
  const known = await getKnownCloudIds();
  if (known.delete(projectId)) {
    await saveKnownCloudIds(known);
  }
}

export function isDesktopManualCloudOnlyMode(): boolean {
  return isDesktopAppShell() || isLocalDesktopServerOrigin();
}

export async function purgeSignedInUserLocalCache(userId?: string | null): Promise<void> {
  // Desktop saves all projects & media directly on Windows disk inside isolated user metadata;
  // signing out preserves local files so restarting/updating/signing back in never drops local projects.
  if (isDesktopManualCloudOnlyMode()) {
    return;
  }
  const cleanTarget = typeof userId === 'string' ? userId.trim() : '';
  const uid = cleanTarget.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const knownIdsForUser = new Set<string>();
  try {
    if (typeof localStorage !== 'undefined' && uid) {
      const rawKnown = localStorage.getItem(`${KNOWN_CLOUD_IDS_KEY}:${uid}`);
      if (rawKnown) {
        const parsed = JSON.parse(rawKnown);
        if (Array.isArray(parsed)) {
          for (const id of parsed) knownIdsForUser.add(String(id));
        }
      }
    }
  } catch {
    // Ignore storage read error
  }

  const purgedIds = new Set<string>();
  try {
    const allLocal = await getIndexedDbProjectsRaw();
    for (const p of allLocal) {
      const ownerId = typeof p.metadata?.userId === 'string' ? p.metadata.userId.trim() : '';
      const matchesTarget = ownerId && (!cleanTarget || ownerId === cleanTarget);
      if (!matchesTarget) continue;
      // Never delete a project from local IndexedDB unless it was confirmed synced to PostgreSQL;
      // unsynced projects stay safely isolated under metadata.userId until next login.
      const isSafeToPurge = knownIdsForUser.size > 0 && knownIdsForUser.has(p.id);
      if (isSafeToPurge) {
        await deleteFromIndexedDb(p.id);
        purgedIds.add(p.id);
      }
    }
    if (purgedIds.size > 0) {
      const fallbackList = readLocalStorageFallback();
      const remainingFallback = fallbackList.filter((p) => !purgedIds.has(p.id));
      if (remainingFallback.length !== fallbackList.length) {
        writeLocalStorageFallback(remainingFallback);
      }
    }
    if (typeof localStorage !== 'undefined' && uid && purgedIds.size > 0) {
      const remainingKnown = Array.from(knownIdsForUser).filter((id) => !purgedIds.has(id));
      if (remainingKnown.length === 0) {
        localStorage.removeItem(`${KNOWN_CLOUD_IDS_KEY}:${uid}`);
      } else {
        localStorage.setItem(`${KNOWN_CLOUD_IDS_KEY}:${uid}`, JSON.stringify(remainingKnown));
      }
    }
    // Keep MEDIA_STORE_NAME blobs across quick sign-out/sign-in so large local MP4s
    // remain playable when signing back in on the same device without breaking timeline media.
  } catch {
    // Best-effort cleanup on sign out
  }
}

async function getIndexedDbProjectsRaw(): Promise<StoredProject[]> {
  try {
    const db = await getDB();
    const rawList = await runIdbTransactionSafely<unknown[]>({
      db,
      storeName: STORE_NAME,
      mode: 'readonly',
      onInvalidState: resetDbOnInvalidState,
      execute: (store) => store.getAll(),
    });
    return validateStoredProjectList(rawList || []);
  } catch {
    return readLocalStorageFallback();
  }
}

async function getIndexedDbProjects(): Promise<StoredProject[]> {
  const all = await getIndexedDbProjectsRaw();
  return all.filter((p) => belongsToActiveAccountScope(p, activeAuthUserId));
}

async function saveToIndexedDb(project: StoredProject): Promise<void> {
  const validated = validateStoredProjectRecord(project, { requireId: true }) || project;
  try {
    const db = await getDB();
    await runIdbTransactionSafely<IDBValidKey>({
      db,
      storeName: STORE_NAME,
      mode: 'readwrite',
      onInvalidState: resetDbOnInvalidState,
      execute: (store) => store.put(validated),
    });
  } catch {
    const list = readLocalStorageFallback();
    const idx = list.findIndex((p) => p.id === validated.id);
    if (idx >= 0) {
      list[idx] = validated;
    } else {
      list.unshift(validated);
    }
    writeLocalStorageFallback(list);
  }
}

async function deleteFromIndexedDb(id: string): Promise<void> {
  try {
    const db = await getDB();
    await runIdbTransactionSafely<void>({
      db,
      storeName: STORE_NAME,
      mode: 'readwrite',
      onInvalidState: resetDbOnInvalidState,
      execute: (store) => store.delete(id),
    });
  } catch {
    const list = readLocalStorageFallback().filter((p) => p.id !== id);
    writeLocalStorageFallback(list);
  }
}

// ============================================================================
// POSTGRESQL PRIMARY CLIENT STORAGE API
// ============================================================================

/**
 * Check PostgreSQL Server Database Connection Status
 */
export async function getPostgresDbStatus(): Promise<DbStatusResponse> {
  resetPostgresAvailability();
  try {
    const res = await fetchApiWithTimeout('/api/db/status', {}, 4000, true);
    if (res && res.ok) {
      const json = (await res.json()) as DbStatusResponse;
      if (json.connected) {
        resetPostgresAvailability();
      }
      return json;
    }
  } catch {
    // Network / offline
  }
  return {
    connected: false,
    configured: false,
    engine: 'indexeddb_fallback',
    provider: 'unconfigured',
    message: 'PostgreSQL API offline; using local IndexedDB storage cache.',
  };
}

export async function registerWorkspaceUserProfile(profile?: {
  displayName?: string;
  email?: string;
  deviceLabel?: string;
}): Promise<DbWorkspaceUserProfile | null> {
  if (!activeAuthUserId) return null;
  const wsId = getWorkspaceSyncId();
  if (!wsId) return null;
  const saved = profile ? saveLocalWorkspaceProfile(profile) : loadLocalWorkspaceProfile();
  try {
    const res = await fetchApiWithTimeout(
      '/api/db/status',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: wsId,
          displayName: saved.displayName,
          email: saved.email,
          deviceLabel: saved.deviceLabel,
        }),
      },
      4500,
      true
    );
    if (!res || !res.ok) return null;
    const json = await res.json().catch(() => null);
    return json?.ok && json.user ? (json.user as DbWorkspaceUserProfile) : null;
  } catch {
    return null;
  }
}

export async function getPostgresAdminOverview(): Promise<DbStatusResponse> {
  resetPostgresAvailability();
  try {
    const res = await fetchApiWithTimeout('/api/db/status?overview=1', {}, 6000, true);
    if (res && res.ok) {
      return (await res.json()) as DbStatusResponse;
    }
  } catch {
    // Fallback offline status
  }
  return {
    connected: false,
    configured: false,
    engine: 'indexeddb_fallback',
    provider: 'unconfigured',
    message: 'PostgreSQL API offline; using local IndexedDB storage cache.',
  };
}

export function isTrivialEmptyProjectStub(proj: StoredProject): boolean {
  const hasClips = Array.isArray(proj.clips) && proj.clips.length > 0;
  const hasThumb = Boolean(proj.thumbnailUrl && String(proj.thumbnailUrl).trim());
  const hasMarkers = Array.isArray(proj.metadata?.markers) && proj.metadata.markers.length > 0;
  return !hasClips && !hasThumb && !hasMarkers;
}

/**
 * Resolves cross-device name collisions cleanly:
 * - Redundant empty stubs colliding with an existing project of the same name are pruned.
 * - Real non-empty projects colliding on name are deterministically renamed (never dropped).
 */
export function deduplicateAccountProjects(
  projects: StoredProject[],
  language: 'vi' | 'en' = 'vi'
): {
  projects: StoredProject[];
  prunedEmptyIds: string[];
  renamedProjects: StoredProject[];
} {
  const active = projects.filter((p) => !p.isDeletedInTrash);
  const trashed = projects.filter((p) => Boolean(p.isDeletedInTrash));

  const groups = new Map<string, StoredProject[]>();
  for (const p of active) {
    const key = String(p.name || '').trim().toLowerCase() || `__unnamed_${p.id}`;
    const arr = groups.get(key);
    if (arr) arr.push(p);
    else groups.set(key, [p]);
  }

  const scoreProjectForKeep = (p: StoredProject): number => {
    const nonEmptyBonus = isTrivialEmptyProjectStub(p) ? 0 : 1_000_000_000_000_000;
    const clipBonus = (p.clips?.length || 0) * 1_000_000_000_000;
    const ts = new Date(p.updatedAt || 0).getTime() || 0;
    return nonEmptyBonus + clipBonus + ts;
  };

  const usedLowerNames = new Set<string>();
  const winners = new Set<string>();
  const losersById = new Map<string, StoredProject>();

  for (const group of groups.values()) {
    const sorted = group.slice().sort((a, b) => scoreProjectForKeep(b) - scoreProjectForKeep(a));
    const winner = sorted[0];
    winners.add(winner.id);
    const wName = String(winner.name || '').trim();
    if (wName) usedLowerNames.add(wName.toLowerCase());
    for (let i = 1; i < sorted.length; i++) {
      losersById.set(sorted[i].id, sorted[i]);
    }
  }

  const prunedEmptyIds: string[] = [];
  const renamedProjects: StoredProject[] = [];
  const dedupedActive: StoredProject[] = [];

  for (const p of active) {
    if (winners.has(p.id)) {
      dedupedActive.push(p);
      continue;
    }
    const loser = losersById.get(p.id);
    if (!loser) continue;
    if (isTrivialEmptyProjectStub(loser)) {
      prunedEmptyIds.push(loser.id);
      continue;
    }
    const uniqueName = generateUniqueProjectName(Array.from(usedLowerNames), loser.name, language);
    usedLowerNames.add(uniqueName.toLowerCase());
    const renamed: StoredProject = {
      ...loser,
      name: uniqueName,
    };
    renamedProjects.push(renamed);
    dedupedActive.push(renamed);
  }

  return {
    projects: [...dedupedActive, ...trashed].sort(
      (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
    ),
    prunedEmptyIds,
    renamedProjects,
  };
}

let inflightSyncLocalTask: {
  userId: string;
  promise: Promise<{ uploaded: number; skipped: number; failed: number }>;
} | null = null;

export async function syncLocalProjectsToPostgres(options?: {
  manual?: boolean;
}): Promise<{
  uploaded: number;
  skipped: number;
  failed: number;
}> {
  if (!activeAuthUserId) return { uploaded: 0, skipped: 0, failed: 0 };
  if (isDesktopManualCloudOnlyMode() && !options?.manual) {
    return { uploaded: 0, skipped: 0, failed: 0 };
  }
  if (inflightSyncLocalTask && inflightSyncLocalTask.userId === activeAuthUserId) {
    return inflightSyncLocalTask.promise;
  }

  const targetUserId = activeAuthUserId;
  const epochAtStart = authScopeEpoch;
  const task = (async () => {
    try {
      const wsId = getWorkspaceSyncId();
      const projectsUrl = wsId ? `/api/projects?workspaceId=${encodeURIComponent(wsId)}` : '/api/projects';
      const [status, localList, remoteRes] = await Promise.all([
        getPostgresDbStatus(),
        getIndexedDbProjects(),
        fetchApiWithTimeout(projectsUrl, {}, 8000, true),
      ]);
      if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
        return { uploaded: 0, skipped: 0, failed: 0 };
      }
      if (!status.connected) return { uploaded: 0, skipped: 0, failed: 0 };
      void registerWorkspaceUserProfile().catch(() => null);
    if (!remoteRes || !remoteRes.ok) return { uploaded: 0, skipped: 0, failed: localList.length };
    const remoteJson = await remoteRes.json();
    const remoteMap = new Map<string, StoredProject>();
    const takenRemoteNames = new Set<string>();
    let hasActiveRemoteProjects = false;
    if (remoteJson?.ok && Array.isArray(remoteJson.data)) {
      for (const item of remoteJson.data as StoredProject[]) {
        remoteMap.set(item.id, item);
        if (!item.isDeletedInTrash) {
          hasActiveRemoteProjects = true;
          const nm = String(item.name || '').trim().toLowerCase();
          if (nm) takenRemoteNames.add(nm);
        }
      }
    }
    let uploaded = 0;
    let skipped = 0;
    let failed = 0;
    for (const localProj of localList) {
      if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
        return { uploaded, skipped, failed };
      }
      if (!belongsToActiveAccountScope(localProj, targetUserId)) {
        skipped++;
        continue;
      }
      const remoteProj = remoteMap.get(localProj.id);
      const isUnownedGuestDefaultStub =
        !localProj.metadata?.userId &&
        isTrivialEmptyProjectStub(localProj) &&
        /^(?:dự án|project)\s*\d+$/i.test(String(localProj.name || '').trim());
      if (!remoteProj && isUnownedGuestDefaultStub && hasActiveRemoteProjects) {
        // Avoid pushing an auto-generated empty guest stub (e.g. "Dự án 1" on a new device) when account already has cloud projects
        await deleteFromIndexedDb(localProj.id).catch(() => undefined);
        skipped++;
        continue;
      }
      const localTs = new Date(localProj.updatedAt || 0).getTime();
      const remoteTs = remoteProj ? new Date(remoteProj.updatedAt || 0).getTime() : 0;
      if (!remoteProj || localTs > remoteTs) {
        let resolvedName = localProj.name;
        if (!remoteProj && !localProj.isDeletedInTrash) {
          const lower = String(localProj.name || '').trim().toLowerCase();
          if (lower && takenRemoteNames.has(lower)) {
            resolvedName = generateUniqueProjectName(Array.from(takenRemoteNames), localProj.name, 'vi');
          }
          takenRemoteNames.add(resolvedName.trim().toLowerCase());
        }
        const persistedClips = await persistProjectMediaBlobs(localProj.clips);
        const promotedProj: StoredProject = {
          ...localProj,
          name: resolvedName,
          clips: persistedClips,
          metadata: {
            ...(localProj.metadata || {}),
            userId: activeAuthUserId,
            ...(wsId ? { workspaceId: wsId } : {}),
          },
        };
        const payload = prepareProjectForPostgresUpload(promotedProj);
        const res = await fetchApiWithTimeout(
          '/api/projects',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
          9000,
          true
        );
        if (res && res.ok) {
          uploaded++;
          const resJson = await res.json().catch(() => null);
          const serverUpdatedAt =
            typeof resJson?.updatedAt === 'string' && resJson.updatedAt
              ? resJson.updatedAt
              : promotedProj.updatedAt;
          await saveToIndexedDb({ ...promotedProj, updatedAt: serverUpdatedAt }).catch(() => undefined);
          await markProjectKnownOnCloud(promotedProj.id);
          void uploadProjectAssetsToCloud(localProj.id, persistedClips).catch(() => undefined);
        } else {
          failed++;
        }
      } else {
        if (!localProj.metadata?.userId) {
          await saveToIndexedDb({
            ...localProj,
            metadata: { ...(localProj.metadata || {}), userId: activeAuthUserId },
          }).catch(() => undefined);
        }
        await markProjectKnownOnCloud(localProj.id);
        skipped++;
      }
    }
    return { uploaded, skipped, failed };
    } catch {
      return { uploaded: 0, skipped: 0, failed: 1 };
    }
  })();

  inflightSyncLocalTask = { userId: targetUserId, promise: task };
  try {
    return await task;
  } finally {
    if (inflightSyncLocalTask?.promise === task) {
      inflightSyncLocalTask = null;
    }
  }
}

export function serializeProjectBackup(project: StoredProject): string {
  return JSON.stringify(
    {
      format: 'tdo-cut-project-v2',
      exportedAt: new Date().toISOString(),
      project: sanitizeProjectForLocalStorageFallback(project),
    },
    null,
    2
  );
}

export function parseProjectBackup(rawJson: string): StoredProject | null {
  try {
    const parsed = JSON.parse(rawJson);
    const candidate = parsed?.format?.startsWith('tdo-cut-project') && parsed?.project ? parsed.project : parsed;
    const now = new Date().toISOString();
    const normalized = validateStoredProjectRecord(candidate, {
      requireId: false,
      fallbackUpdatedAt: now,
    });
    if (!normalized) {
      return null;
    }
    return {
      ...normalized,
      isDeletedInTrash: false,
    };
  } catch {
    return null;
  }
}

export async function saveStudioSetting<T = any>(key: string, value: T): Promise<void> {
  const scopedSettingKey = `tdo_cut_setting_${activeAuthUserId || 'guest'}_${key}`;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(scopedSettingKey, JSON.stringify(value));
    }
  } catch {
    // ignore storage quota errors
  }
  if (!activeAuthUserId || isDesktopManualCloudOnlyMode()) {
    return;
  }
  try {
    await fetchApiWithTimeout('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value }),
    }, 2500);
  } catch {
    // localStorage cache already saved
  }
}

export async function loadStudioSetting<T = any>(key: string): Promise<T | null> {
  const scopedSettingKey = `tdo_cut_setting_${activeAuthUserId || 'guest'}_${key}`;
  if (activeAuthUserId && !isDesktopManualCloudOnlyMode()) {
    try {
      const res = await fetchApiWithTimeout(`/api/settings?key=${encodeURIComponent(key)}`, {}, 2000);
      if (res && res.ok) {
        const json = await res.json();
        if (json?.ok && json.value !== null && json.value !== undefined) {
          return json.value as T;
        }
      }
    } catch {
      // fallback to localStorage
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(scopedSettingKey);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

const mirroredDesktopMediaKeys = new Set<string>();

async function mirrorMediaBlobToDesktopDisk(storageKey: string, blob: Blob, fileName?: string): Promise<void> {
  if (!isDesktopAppShell() && !isLocalDesktopServerOrigin()) return;
  if (!storageKey || !blob || blob.size <= 0) return;
  const dedupeToken = `${storageKey}:${blob.size}:${fileName || ''}`;
  if (mirroredDesktopMediaKeys.has(dedupeToken)) return;
  try {
    const mime = blob.type || 'application/octet-stream';
    const url = `/api/desktop/media/put?key=${encodeURIComponent(storageKey)}&mime=${encodeURIComponent(mime)}${
      fileName ? `&name=${encodeURIComponent(fileName)}` : ''
    }`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: blob,
    }).catch(() => null);
    if (res && res.ok) {
      mirroredDesktopMediaKeys.add(dedupeToken);
    }
  } catch {
    // Non-fatal if desktop media mirror fails
  }
}

async function restoreMediaBlobFromDesktopDisk(storageKey: string): Promise<Blob | null> {
  if (!isDesktopAppShell() && !isLocalDesktopServerOrigin()) return null;
  if (!storageKey) return null;
  try {
    const res = await fetch(`/api/desktop/media/get?key=${encodeURIComponent(storageKey)}`);
    if (!res.ok) return null;
    const blob = await res.blob();
    return blob && blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

async function loadDesktopDiskProjectsForActiveScope(): Promise<StoredProject[]> {
  if (!isDesktopAppShell() && !isLocalDesktopServerOrigin()) return [];
  try {
    const res = await fetch('/api/desktop/projects/list');
    if (!res.ok) return [];
    const json = await res.json().catch(() => null);
    if (!json?.ok || !Array.isArray(json.data)) return [];
    const validated = validateStoredProjectList(json.data);
    return validated.filter((p) => belongsToActiveAccountScope(p, activeAuthUserId));
  } catch {
    return [];
  }
}

/**
 * Load all projects (PostgreSQL primary for authenticated users -> IndexedDB & Desktop disk fallback)
 */
export async function getAllProjects(options?: { forceCloudSync?: boolean }): Promise<StoredProject[]> {
  const idbList = await getIndexedDbProjects();
  const diskList = await loadDesktopDiskProjectsForActiveScope();
  const mergedLocalById = new Map<string, StoredProject>();
  for (const p of idbList) mergedLocalById.set(p.id, p);
  for (const dp of diskList) {
    const cur = mergedLocalById.get(dp.id);
    const curTs = cur ? new Date(cur.updatedAt || 0).getTime() : -1;
    const dpTs = new Date(dp.updatedAt || 0).getTime();
    if (!cur || dpTs > curTs) {
      mergedLocalById.set(dp.id, dp);
      await saveToIndexedDb(dp).catch(() => {});
    }
  }
  const localList = Array.from(mergedLocalById.values());
  const targetUserId = activeAuthUserId;
  const epochAtStart = authScopeEpoch;
  if (!targetUserId || (isDesktopManualCloudOnlyMode() && !options?.forceCloudSync)) {
    lastCloudProjectsSyncOk = true;
    const dedupedLocal = deduplicateAccountProjects(localList);
    for (const prunedId of dedupedLocal.prunedEmptyIds) {
      await deleteFromIndexedDb(prunedId).catch(() => undefined);
      if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
        void fetch(`/api/desktop/projects/${encodeURIComponent(prunedId)}`, { method: 'DELETE' }).catch(() => {});
      }
    }
    for (const renamed of dedupedLocal.renamedProjects) {
      await saveToIndexedDb(renamed).catch(() => undefined);
      if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
        const payload = prepareProjectForPostgresUpload(renamed);
        await fetch('/api/desktop/projects/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).catch(() => {});
      }
    }
    return dedupedLocal.projects;
  }
  const localById = new Map(localList.map((p) => [p.id, p]));
  try {
    const wsId = getWorkspaceSyncId();
    const url = wsId ? `/api/projects?workspaceId=${encodeURIComponent(wsId)}` : '/api/projects';
    // Never skip primary project load due to an earlier transient cooldown on another endpoint
    let res = await fetchApiWithTimeout(url, {}, 8000, true);
    if (!res || (!res.ok && res.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
        return [];
      }
      res = await fetchApiWithTimeout(url, {}, 8000, true);
    }
    if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
      return [];
    }
    if (res && res.ok) {
      const json = await res.json();
      if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
        return [];
      }
      if (json.ok && Array.isArray(json.data)) {
        lastCloudProjectsSyncOk = true;
        const remoteList = validateStoredProjectList(json.data);
        const remoteIdSet = new Set(remoteList.map((r) => r.id));
        const knownCloudIds = await getKnownCloudIds();
        const lastCloudSyncTs = readLastCloudSyncTimestamp(targetUserId);
        const mergedMap = new Map<string, StoredProject>();
        const staleLocalProjects: StoredProject[] = [];
        for (const lp of localList) {
          const ownerId = typeof lp.metadata?.userId === 'string' ? lp.metadata.userId.trim() : '';
          const localTs = new Date(lp.updatedAt || 0).getTime();
          const editedOfflineAfterLastSync = lastCloudSyncTs > 0 && localTs > lastCloudSyncTs;
          if (
            ownerId === targetUserId &&
            knownCloudIds.has(lp.id) &&
            !remoteIdSet.has(lp.id) &&
            !editedOfflineAfterLastSync
          ) {
            await deleteFromIndexedDb(lp.id).catch(() => undefined);
            knownCloudIds.delete(lp.id);
            staleLocalProjects.push(lp);
            continue;
          }
          mergedMap.set(lp.id, lp);
        }
        const pendingIdbSaves: Promise<void>[] = [];
        for (const remoteProj of remoteList) {
          knownCloudIds.add(remoteProj.id);
          const localMatch = localById.get(remoteProj.id);
          const remoteTs = new Date(remoteProj.updatedAt || 0).getTime();
          const localTs = localMatch ? new Date(localMatch.updatedAt || 0).getTime() : 0;
          if (!localMatch || remoteTs >= localTs) {
            const mergedProj = mergeLocalMediaKeysIntoRemoteProject(remoteProj, localMatch);
            mergedMap.set(remoteProj.id, mergedProj);
            pendingIdbSaves.push(saveToIndexedDb(mergedProj).catch(() => {}));
          }
        }
        if (pendingIdbSaves.length > 0) {
          await Promise.allSettled(pendingIdbSaves);
        }
        await saveKnownCloudIds(knownCloudIds);
        writeLastCloudSyncTimestamp(targetUserId, Date.now());
        if (staleLocalProjects.length > 0) {
          void cleanupMediaBlobsForDeletedProjects(staleLocalProjects).catch(() => undefined);
        }
        const deduped = deduplicateAccountProjects(Array.from(mergedMap.values()));
        for (const prunedId of deduped.prunedEmptyIds) {
          await deleteProjectPermanently(prunedId).catch(() => undefined);
        }
        for (const renamed of deduped.renamedProjects) {
          await saveToIndexedDb(renamed).catch(() => undefined);
          const payload = prepareProjectForPostgresUpload(renamed);
          void fetchApiWithTimeout(
            '/api/projects',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            },
            5000,
            true
          ).catch(() => undefined);
        }
        return deduped.projects;
      }
    }
    lastCloudProjectsSyncOk = false;
  } catch {
    lastCloudProjectsSyncOk = false;
    // API offline, fall through to cache
  }

  return localList;
}

/**
 * Get a single project by ID (PostgreSQL primary -> IndexedDB cache fallback)
 */
export async function getProjectById(
  id: string,
  options?: { forceCloudSync?: boolean }
): Promise<StoredProject | null> {
  const localList = await getIndexedDbProjects();
  let localMatch = localList.find((p) => p.id === id) || null;
  if (!localMatch && isDesktopManualCloudOnlyMode()) {
    const diskList = await loadDesktopDiskProjectsForActiveScope();
    localMatch = diskList.find((p) => p.id === id) || null;
    if (localMatch) {
      await saveToIndexedDb(localMatch).catch(() => {});
    }
  }
  if (!activeAuthUserId || (isDesktopManualCloudOnlyMode() && !options?.forceCloudSync)) {
    return localMatch;
  }

  try {
    const res = await fetchApiWithTimeout(`/api/projects/${encodeURIComponent(id)}`, {}, 6000, true);
    if (res && res.ok) {
      const json = await res.json();
      if (json.ok && json.data) {
        const proj = validateStoredProjectRecord(json.data, { requireId: true });
        if (proj) {
          const remoteTs = new Date(proj.updatedAt || 0).getTime();
          const localTs = localMatch ? new Date(localMatch.updatedAt || 0).getTime() : 0;
          if (!localMatch || remoteTs >= localTs) {
            const mergedProj = mergeLocalMediaKeysIntoRemoteProject(proj, localMatch);
            saveToIndexedDb(mergedProj).catch(() => {});
            return mergedProj;
          }
          return localMatch;
        }
      }
    }
  } catch {
    // API offline, fall through to cache
  }

  return localMatch;
}

/**
 * Save or update a project (Saves to PostgreSQL permanently & updates local cache)
 */

const savedMediaUrlKeys = new Map<string, string>();
const restoredBlobUrlCache = new Map<string, string>();

export function mergeLocalMediaKeysIntoRemoteProject(
  remoteProj: StoredProject,
  localMatch?: StoredProject | null
): StoredProject {
  if (!localMatch) return remoteProj;
  const localClipById = new Map<string, TimelineClip>();
  for (const lc of localMatch.clips || []) {
    if (lc?.id) localClipById.set(lc.id, lc);
  }
  const mergedClips = (remoteProj.clips || []).map((rc) => {
    const lc = localClipById.get(rc.id);
    if (!lc) return rc;
    const rcAny = rc as TimelineClip & { metadata?: Record<string, any> };
    const lcAny = lc as TimelineClip & { metadata?: Record<string, any> };
    const storageKey = rcAny.mediaStorageKey || lcAny.mediaStorageKey;
    const portableDataUrl = rcAny.metadata?.portableDataUrl || lcAny.metadata?.portableDataUrl;
    const byteSize = rcAny.metadata?.byteSize ?? lcAny.metadata?.byteSize;
    const mimeType = rcAny.metadata?.mimeType ?? lcAny.metadata?.mimeType;
    const nextMeta =
      rcAny.metadata || portableDataUrl || byteSize !== undefined || mimeType
        ? {
            ...(lcAny.metadata || {}),
            ...(rcAny.metadata || {}),
            ...(portableDataUrl ? { portableDataUrl } : {}),
            ...(byteSize !== undefined ? { byteSize } : {}),
            ...(mimeType ? { mimeType } : {}),
          }
        : undefined;
    return {
      ...rc,
      ...(storageKey ? { mediaStorageKey: storageKey } : {}),
      ...(rc.fileSizeBytes === undefined && lc.fileSizeBytes !== undefined
        ? { fileSizeBytes: lc.fileSizeBytes }
        : {}),
      ...(nextMeta ? { metadata: nextMeta } : {}),
    };
  });
  const localMetaCards = Array.isArray(localMatch.metadata?.mediaCards)
    ? (localMatch.metadata.mediaCards as Array<Record<string, any>>)
    : [];
  const remoteMetaCards = Array.isArray(remoteProj.metadata?.mediaCards)
    ? (remoteProj.metadata.mediaCards as Array<Record<string, any>>)
    : [];
  const mergedMetaCards =
    remoteMetaCards.length > 0
      ? remoteMetaCards.map((rc) => {
          const lc = localMetaCards.find((x) => x?.id === rc?.id);
          return lc && !rc?.mediaStorageKey && lc.mediaStorageKey
            ? { ...rc, mediaStorageKey: lc.mediaStorageKey }
            : rc;
        })
      : localMetaCards.length > 0
        ? localMetaCards
        : undefined;

  return {
    ...remoteProj,
    clips: mergedClips,
    ...(mergedMetaCards
      ? {
          metadata: {
            ...(remoteProj.metadata || {}),
            mediaCards: mergedMetaCards,
          },
        }
      : {}),
  };
}

export function isUsableMediaUrl(
  url?: string | null,
  storageKey?: string | null,
  candidateKeys?: Array<string | undefined | null>
): boolean {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return false;
  if (
    cleanUrl.startsWith('data:') ||
    cleanUrl.startsWith('http://') ||
    cleanUrl.startsWith('https://') ||
    cleanUrl.startsWith('/')
  ) {
    return true;
  }
  if (!cleanUrl.startsWith('blob:')) return false;
  if (isTrackedObjectUrl(cleanUrl)) return true;
  if (storageKey && (restoredBlobUrlCache.get(storageKey) === cleanUrl || savedMediaUrlKeys.get(storageKey) === cleanUrl)) {
    return true;
  }
  if (candidateKeys) {
    for (const k of candidateKeys) {
      if (k && (restoredBlobUrlCache.get(k) === cleanUrl || savedMediaUrlKeys.get(k) === cleanUrl)) {
        return true;
      }
    }
  }
  for (const cached of restoredBlobUrlCache.values()) {
    if (cached === cleanUrl) return true;
  }
  for (const saved of savedMediaUrlKeys.values()) {
    if (saved === cleanUrl) return true;
  }
  return false;
}

interface StoredMediaFingerprint {
  key: string;
  name: string;
  stem: string;
  size: number;
  mimeType: string;
  kind: 'video' | 'audio' | 'image';
  updatedAt: number;
}

let persistentStorageRequested = false;

export async function requestPersistentBrowserStorage(): Promise<boolean> {
  if (persistentStorageRequested) return true;
  persistentStorageRequested = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported storage.persist
  }
  return false;
}

function sanitizeOpfsFileName(storageKey: string): string {
  const safe = String(storageKey || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  return safe || `blob_${Date.now()}`;
}

async function getOpfsMediaDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  try {
    const storageAny =
      typeof navigator !== 'undefined'
        ? (navigator.storage as StorageManager & {
            getDirectory?: () => Promise<FileSystemDirectoryHandle>;
          })
        : undefined;
    if (!storageAny?.getDirectory) return null;
    const root = await storageAny.getDirectory();
    return await root.getDirectoryHandle(OPFS_MEDIA_DIR_NAME, { create });
  } catch {
    return null;
  }
}

async function writeBlobToOpfs(storageKey: string, blob: Blob): Promise<boolean> {
  if (!storageKey || !blob || blob.size <= 0) return false;
  try {
    const dir = await getOpfsMediaDir(true);
    if (!dir) return false;
    const handle = await dir.getFileHandle(sanitizeOpfsFileName(storageKey), { create: true });
    if (typeof handle.createWritable !== 'function') return false;
    const writable = await handle.createWritable({ keepExistingData: false });
    try {
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (err) {
      await writable.abort().catch(() => {});
      throw err;
    }
  } catch {
    return false;
  }
}

async function readBlobFromOpfs(storageKey: string): Promise<File | null> {
  if (!storageKey) return null;
  try {
    const dir = await getOpfsMediaDir(false);
    if (!dir) return null;
    const handle = await dir.getFileHandle(sanitizeOpfsFileName(storageKey), { create: false });
    const file = await handle.getFile();
    return file && file.size > 0 ? file : null;
  } catch {
    return null;
  }
}

async function deleteBlobFromOpfs(storageKey: string): Promise<void> {
  if (!storageKey) return;
  try {
    const dir = await getOpfsMediaDir(false);
    if (!dir) return;
    await dir.removeEntry(sanitizeOpfsFileName(storageKey)).catch(() => {});
  } catch {
    // Ignore OPFS delete error
  }
}

async function clearOpfsMediaDir(): Promise<void> {
  try {
    const storageAny =
      typeof navigator !== 'undefined'
        ? (navigator.storage as StorageManager & {
            getDirectory?: () => Promise<FileSystemDirectoryHandle>;
          })
        : undefined;
    if (!storageAny?.getDirectory) return;
    const root = await storageAny.getDirectory();
    await root.removeEntry(OPFS_MEDIA_DIR_NAME, { recursive: true }).catch(() => {});
  } catch {
    // Ignore OPFS clear error
  }
}

function inferFingerprintCategory(name?: string, mimeType?: string): 'video' | 'audio' | 'image' {
  const m = String(mimeType || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  if (m.startsWith('audio/') || /\.(mp3|wav|aac|m4a|ogg|flac|opus|wma|amr)$/i.test(n)) return 'audio';
  if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif|heic|heif)$/i.test(n)) return 'image';
  return 'video';
}

function readMediaFingerprintIndex(): StoredMediaFingerprint[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(MEDIA_FINGERPRINT_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredMediaFingerprint[]) : [];
  } catch {
    return [];
  }
}

function recordMediaFingerprint(
  storageKey: string,
  blob: Blob,
  explicitName?: string
): void {
  if (!storageKey || !blob || blob.size <= 0) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const fileName = String(explicitName || (blob as File).name || '')
      .toLowerCase()
      .trim();
    const stem = fileName.replace(/\.[^/.]+$/, '').trim();
    const entry: StoredMediaFingerprint = {
      key: storageKey,
      name: fileName,
      stem,
      size: blob.size,
      mimeType: blob.type || 'application/octet-stream',
      kind: inferFingerprintCategory(fileName, blob.type),
      updatedAt: Date.now(),
    };
    const prev = readMediaFingerprintIndex().filter((x) => x && x.key !== storageKey);
    const next = [entry, ...prev].slice(0, 400);
    localStorage.setItem(MEDIA_FINGERPRINT_INDEX_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota error
  }
}

function findMatchingLocalFingerprintKeys(clip: TimelineClip): string[] {
  const anyClip = clip as TimelineClip & { metadata?: Record<string, any> };
  const cleanName = String(clip.name || '').toLowerCase().trim();
  const clipStem = cleanName.replace(/\.[^/.]+$/, '').trim();
  const fileBase = String(clip.filePath || '')
    .split(/[\\/]/)
    .pop()
    ?.toLowerCase()
    .trim();
  const expectedSize = Number(anyClip.metadata?.byteSize || clip.fileSizeBytes || 0);
  const clipKind = getClipMediaCategory(clip);

  const index = readMediaFingerprintIndex();
  if (index.length === 0) return [];

  const exactMatches: string[] = [];
  const sizeAndKindMatches: string[] = [];
  const nameMatches: string[] = [];

  for (const item of index) {
    if (!item?.key || item.kind !== clipKind) continue;
    const nameMatch = Boolean(
      (cleanName && item.name === cleanName) ||
        (fileBase && item.name === fileBase) ||
        (clipStem.length >= 3 && item.stem && (item.stem === clipStem || item.name.includes(clipStem)))
    );
    const sizeMatch = expectedSize > 0 && item.size === expectedSize;
    if (nameMatch && sizeMatch) {
      exactMatches.push(item.key);
    } else if (sizeMatch) {
      sizeAndKindMatches.push(item.key);
    } else if (nameMatch) {
      nameMatches.push(item.key);
    }
  }

  return Array.from(new Set([...exactMatches, ...sizeAndKindMatches, ...nameMatches]));
}

/**
 * Copies input Blob/File bytes safely for WebKit/Android so later file-handle revocation
 * after closing or switching tabs does not corrupt persisted IndexedDB/OPFS data.
 */
async function materializePersistableBlob(blob: Blob): Promise<Blob> {
  if (!blob || blob.size <= 0) return blob;
  // On mobile WebKit/Chromium, File objects originating from <input type="file"> can lose backing permission across reloads;
  // reading small/medium files into memory Blob preserves ownership cleanly while large files go straight to OPFS streams.
  if (blob.size <= 80 * 1024 * 1024) {
    try {
      const buf = await blob.arrayBuffer();
      return new Blob([buf], { type: blob.type || 'application/octet-stream' });
    } catch {
      return blob;
    }
  }
  return blob;
}

export async function persistSingleMediaBlob(
  storageKey: string,
  blob: Blob,
  blobUrl?: string,
  explicitName?: string
): Promise<boolean> {
  if (!storageKey || !blob) return false;
  void requestPersistentBrowserStorage();
  const displayName = explicitName || (blob as File).name;
  recordMediaFingerprint(storageKey, blob, displayName);

  // Write to OPFS in parallel for large/mobile Safari resilience even if IndexedDB rejects large blobs
  const opfsPromise = writeBlobToOpfs(storageKey, blob);

  let idbOk = false;
  if (typeof window !== 'undefined' && window.indexedDB) {
    try {
      const db = await getDB();
      const safeBlob = await materializePersistableBlob(blob);
      idbOk = await runIdbTransactionSafely<IDBValidKey>({
        db,
        storeName: MEDIA_STORE_NAME,
        mode: 'readwrite',
        timeoutMs: 60000,
        onInvalidState: resetDbOnInvalidState,
        execute: (store) => store.put({ key: storageKey, blob: safeBlob }),
      })
        .then(() => true)
        .catch(() => false);
    } catch {
      idbOk = false;
    }
  }
  const opfsOk = await opfsPromise;
  const ok = idbOk || opfsOk;
  if (ok && blobUrl && blobUrl.startsWith('blob:')) {
    registerObjectUrl(blobUrl);
    savedMediaUrlKeys.set(storageKey, blobUrl);
    restoredBlobUrlCache.set(storageKey, blobUrl);
  }
  void mirrorMediaBlobToDesktopDisk(storageKey, blob, displayName);
  return ok;
}

export async function restoreMediaBlobUrlByKeys(
  candidateKeys: Array<string | undefined | null>
): Promise<{ storageKey: string; mediaUrl: string; byteSize: number; mimeType: string } | null> {
  const uniqueKeys = Array.from(
    new Set(candidateKeys.map((k) => String(k || '').trim()).filter(Boolean))
  );
  if (uniqueKeys.length === 0) return null;
  for (const k of uniqueKeys) {
    const cached = restoredBlobUrlCache.get(k) || savedMediaUrlKeys.get(k);
    if (cached && cached.startsWith('blob:')) {
      return { storageKey: k, mediaUrl: cached, byteSize: 0, mimeType: '' };
    }
  }
  let db: IDBDatabase | null = null;
  try {
    if (typeof window !== 'undefined' && window.indexedDB) {
      db = await getDB();
    }
  } catch {
    db = null;
  }

  for (const k of uniqueKeys) {
    if (db) {
      try {
        const record = await runIdbTransactionSafely<{ key: string; blob: Blob } | undefined>({
          db,
          storeName: MEDIA_STORE_NAME,
          mode: 'readonly',
          timeoutMs: 60000,
          onInvalidState: resetDbOnInvalidState,
          execute: (store) => store.get(k),
        }).catch(() => undefined);
        if (record?.blob) {
          const freshUrl = URL.createObjectURL(record.blob);
          registerObjectUrl(freshUrl);
          restoredBlobUrlCache.set(k, freshUrl);
          savedMediaUrlKeys.set(k, freshUrl);
          return {
            storageKey: k,
            mediaUrl: freshUrl,
            byteSize: record.blob.size,
            mimeType: record.blob.type || 'application/octet-stream',
          };
        }
      } catch {
        // Continue to OPFS / Desktop fallback
      }
    }

    const opfsBlob = await readBlobFromOpfs(k);
    if (opfsBlob) {
      if (db && opfsBlob.size <= 150 * 1024 * 1024) {
        await runIdbTransactionSafely<IDBValidKey>({
          db,
          storeName: MEDIA_STORE_NAME,
          mode: 'readwrite',
          timeoutMs: 60000,
          onInvalidState: resetDbOnInvalidState,
          execute: (store) => store.put({ key: k, blob: opfsBlob }),
        }).catch(() => undefined);
      }
      const freshUrl = URL.createObjectURL(opfsBlob);
      registerObjectUrl(freshUrl);
      restoredBlobUrlCache.set(k, freshUrl);
      savedMediaUrlKeys.set(k, freshUrl);
      return {
        storageKey: k,
        mediaUrl: freshUrl,
        byteSize: opfsBlob.size,
        mimeType: opfsBlob.type || 'application/octet-stream',
      };
    }

    const diskBlob = await restoreMediaBlobFromDesktopDisk(k);
    if (diskBlob) {
      if (db) {
        await runIdbTransactionSafely<IDBValidKey>({
          db,
          storeName: MEDIA_STORE_NAME,
          mode: 'readwrite',
          timeoutMs: 60000,
          onInvalidState: resetDbOnInvalidState,
          execute: (store) => store.put({ key: k, blob: diskBlob }),
        }).catch(() => undefined);
      }
      const freshUrl = URL.createObjectURL(diskBlob);
      registerObjectUrl(freshUrl);
      restoredBlobUrlCache.set(k, freshUrl);
      savedMediaUrlKeys.set(k, freshUrl);
      return {
        storageKey: k,
        mediaUrl: freshUrl,
        byteSize: diskBlob.size,
        mimeType: diskBlob.type || 'application/octet-stream',
      };
    }
  }
  return null;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

export async function persistProjectMediaBlobs(clips: TimelineClip[]): Promise<TimelineClip[]> {
  if (typeof window === 'undefined' || !window.indexedDB) return clips;
  try {
    const db = await getDB();
    const updated: TimelineClip[] = [];
    for (const c of clips) {
      const anyClip = c as TimelineClip & { metadata?: Record<string, any> };
      if (c.mediaUrl && c.mediaUrl.startsWith('blob:')) {
        const key = c.mediaStorageKey || `media_${c.id}`;
        let storedSuccessfully = savedMediaUrlKeys.get(key) === c.mediaUrl;
        const knownSize = Number(c.fileSizeBytes || anyClip.metadata?.byteSize || 0);
        const needsPortableCheck =
          !anyClip.metadata?.portableDataUrl &&
          (knownSize === 0 || knownSize <= MAX_PORTABLE_ASSET_BYTES);
        let fetchedBlob: Blob | null = null;
        if (!storedSuccessfully || needsPortableCheck) {
          try {
            const resp = await fetch(c.mediaUrl);
            fetchedBlob = await resp.blob();
            if (!storedSuccessfully) {
              recordMediaFingerprint(key, fetchedBlob, c.name);
              const safeBlob = await materializePersistableBlob(fetchedBlob);
              const idbSaved = await runIdbTransactionSafely<IDBValidKey>({
                db,
                storeName: MEDIA_STORE_NAME,
                mode: 'readwrite',
                timeoutMs: 60000,
                onInvalidState: resetDbOnInvalidState,
                execute: (store) => store.put({ key, blob: safeBlob }),
              })
                .then(() => true)
                .catch(() => false);
              const opfsSaved = await writeBlobToOpfs(key, fetchedBlob);
              storedSuccessfully = idbSaved || opfsSaved;
              if (storedSuccessfully) {
                registerObjectUrl(c.mediaUrl);
                savedMediaUrlKeys.set(key, c.mediaUrl);
                restoredBlobUrlCache.set(key, c.mediaUrl);
                await mirrorMediaBlobToDesktopDisk(key, fetchedBlob, c.name);
              }
            }
          } catch {
            if (!storedSuccessfully) storedSuccessfully = false;
          }
        } else if (storedSuccessfully && isDesktopManualCloudOnlyMode()) {
          // Ensure Desktop local media directory has a persisted copy even when blob URL was pre-saved in IDB
          try {
            const record = await runIdbTransactionSafely<{ key: string; blob: Blob } | undefined>({
              db,
              storeName: MEDIA_STORE_NAME,
              mode: 'readonly',
              timeoutMs: 15000,
              onInvalidState: resetDbOnInvalidState,
              execute: (store) => store.get(key),
            }).catch(() => undefined);
            if (record?.blob) {
              await mirrorMediaBlobToDesktopDisk(key, record.blob, c.name);
            }
          } catch {
            // Non-fatal
          }
        }
        let nextMeta = anyClip.metadata ? { ...anyClip.metadata } : undefined;
        if (fetchedBlob) {
          nextMeta = {
            ...(nextMeta || {}),
            byteSize: fetchedBlob.size,
            mimeType: fetchedBlob.type || nextMeta?.mimeType || 'application/octet-stream',
          };
          if (fetchedBlob.size > 0 && fetchedBlob.size <= MAX_PORTABLE_ASSET_BYTES && !nextMeta.portableDataUrl) {
            try {
              nextMeta.portableDataUrl = await blobToDataUrl(fetchedBlob);
            } catch {
              // Ignore portable encoding failure
            }
          }
        } else if (storedSuccessfully && knownSize > 0 && (!nextMeta?.byteSize || !nextMeta?.mimeType)) {
          nextMeta = {
            ...(nextMeta || {}),
            byteSize: nextMeta?.byteSize || knownSize,
            mimeType:
              nextMeta?.mimeType ||
              (c.mediaKind === 'audio' || c.trackIndex === 1
                ? 'audio/mpeg'
                : c.mediaKind === 'image'
                ? 'image/png'
                : 'video/mp4'),
          };
        }
        updated.push(
          storedSuccessfully || nextMeta
            ? {
                ...c,
                ...(storedSuccessfully ? { mediaStorageKey: key } : {}),
                ...(nextMeta ? { metadata: nextMeta } : {}),
              }
            : c
        );
      } else if (c.mediaUrl && c.mediaUrl.startsWith('data:')) {
        const key = c.mediaStorageKey || `media_${c.id}`;
        let nextMeta = anyClip.metadata ? { ...anyClip.metadata } : undefined;
        let storedDataBlob = false;
        try {
          const resp = await fetch(c.mediaUrl);
          const dataBlob = await resp.blob();
          storedDataBlob = await runIdbTransactionSafely<IDBValidKey>({
            db,
            storeName: MEDIA_STORE_NAME,
            mode: 'readwrite',
            timeoutMs: 60000,
            onInvalidState: resetDbOnInvalidState,
            execute: (store) => store.put({ key, blob: dataBlob }),
          })
            .then(() => true)
            .catch(() => false);
          if (storedDataBlob) {
            await mirrorMediaBlobToDesktopDisk(key, dataBlob, c.name);
          }
          nextMeta = {
            ...(nextMeta || {}),
            byteSize: dataBlob.size,
            mimeType: dataBlob.type || nextMeta?.mimeType || 'application/octet-stream',
            ...(c.mediaUrl.length <= MAX_PORTABLE_ASSET_BYTES * 1.4
              ? { portableDataUrl: nextMeta?.portableDataUrl || c.mediaUrl }
              : {}),
          };
        } catch {
          if (c.mediaUrl.length <= MAX_PORTABLE_ASSET_BYTES * 1.4) {
            nextMeta = {
              ...(nextMeta || {}),
              portableDataUrl: nextMeta?.portableDataUrl || c.mediaUrl,
            };
          }
        }
        updated.push({
          ...c,
          ...(storedDataBlob ? { mediaStorageKey: key } : {}),
          ...(nextMeta ? { metadata: nextMeta } : {}),
        });
      } else {
        updated.push(c);
      }
    }
    return updated;
  } catch {
    return clips;
  }
}

export async function uploadProjectAssetsToCloud(
  projectId: string,
  clips: TimelineClip[]
): Promise<{ uploaded: number; skipped: number; oversized: number; failed: number }> {
  const epochAtStart = authScopeEpoch;
  const targetUserId = activeAuthUserId;
  if (!targetUserId || !projectId || typeof window === 'undefined' || !window.indexedDB) {
    return { uploaded: 0, skipped: 0, oversized: 0, failed: 0 };
  }
  const uniqueAssets = new Map<string, TimelineClip>();
  for (const clip of clips) {
    if (clip.subtitleText !== undefined || clip.motifConfig || clip.vfx3dConfig) continue;
    const anyClip = clip as TimelineClip & { mediaStorageKey?: string };
    const key = (anyClip.mediaStorageKey || '').trim();
    if (!key) continue;
    if (!uniqueAssets.has(key)) {
      uniqueAssets.set(key, clip);
    }
  }
  if (uniqueAssets.size === 0) return { uploaded: 0, skipped: 0, oversized: 0, failed: 0 };

  const pendingKeys: string[] = [];
  for (const key of uniqueAssets.keys()) {
    if (!uploadedCloudAssetKeys.has(`${targetUserId}::${projectId}::${key}`)) {
      pendingKeys.push(key);
    }
  }
  if (pendingKeys.length === 0) {
    return { uploaded: 0, skipped: uniqueAssets.size, oversized: 0, failed: 0 };
  }

  let remoteCompleteKeys = new Set<string>();
  try {
    const manifestRes = await fetchApiWithTimeout(
      `/api/projects/${encodeURIComponent(projectId)}?assetBlob=1&listKeys=1`,
      {},
      6000,
      true
    );
    if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
      return { uploaded: 0, skipped: 0, oversized: 0, failed: 0 };
    }
    if (!manifestRes || !manifestRes.ok) {
      return { uploaded: 0, skipped: pendingKeys.length, oversized: 0, failed: 1 };
    }
    const manifestJson = await manifestRes.json().catch(() => null);
    if (manifestJson?.ok && Array.isArray(manifestJson.data)) {
      for (const item of manifestJson.data) {
        if (item?.complete && typeof item.storageKey === 'string') {
          remoteCompleteKeys.add(item.storageKey);
          uploadedCloudAssetKeys.add(`${targetUserId}::${projectId}::${item.storageKey}`);
        }
      }
    }
  } catch {
    return { uploaded: 0, skipped: pendingKeys.length, oversized: 0, failed: 1 };
  }

  const db = await getDB().catch(() => null);
  let uploaded = 0;
  let skipped = 0;
  let oversized = 0;
  let failed = 0;

  for (const key of pendingKeys) {
    if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) break;
    if (remoteCompleteKeys.has(key)) {
      skipped++;
      continue;
    }
    const cacheTag = `${targetUserId}::${projectId}::${key}`;
    const existingUpload = inflightCloudAssetUploads.get(cacheTag);
    if (existingUpload) {
      await existingUpload.catch(() => undefined);
      skipped++;
      continue;
    }

    const uploadTask = (async () => {
      let blob: Blob | null = null;
      if (db) {
        const record = await runIdbTransactionSafely<{ key: string; blob: Blob } | undefined>({
          db,
          storeName: MEDIA_STORE_NAME,
          mode: 'readonly',
          timeoutMs: 60000,
          onInvalidState: resetDbOnInvalidState,
          execute: (store) => store.get(key),
        }).catch(() => undefined);
        if (record?.blob) blob = record.blob;
      }
      const clip = uniqueAssets.get(key);
      if (!blob && clip?.mediaUrl && clip.mediaUrl.startsWith('blob:')) {
        try {
          const resp = await fetch(clip.mediaUrl);
          blob = await resp.blob();
        } catch {
          blob = null;
        }
      }
      if (!blob || blob.size <= 0) {
        skipped++;
        return;
      }
      if (blob.size > MAX_CLOUD_CHUNKED_ASSET_BYTES) {
        oversized++;
        return;
      }
      const totalChunks = Math.max(1, Math.ceil(blob.size / CLOUD_ASSET_CHUNK_BYTES));
      const mimeType = blob.type || 'application/octet-stream';
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
          throw new Error('Auth scope changed during asset upload');
        }
        const start = chunkIndex * CLOUD_ASSET_CHUNK_BYTES;
        const end = Math.min(blob.size, start + CLOUD_ASSET_CHUNK_BYTES);
        const buf = await blob.slice(start, end).arrayBuffer();
        const chunkBase64 = arrayBufferToBase64(buf);
        const postRes = await fetchApiWithTimeout(
          `/api/projects/${encodeURIComponent(projectId)}?assetBlob=1`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              storageKey: key,
              chunkIndex,
              totalChunks,
              mimeType,
              byteSize: blob.size,
              chunkBase64,
            }),
          },
          20000,
          true
        );
        if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) {
          throw new Error('Auth scope changed during asset upload');
        }
        if (!postRes || !postRes.ok) {
          throw new Error(`Chunk ${chunkIndex + 1}/${totalChunks} upload failed`);
        }
      }
      uploadedCloudAssetKeys.add(cacheTag);
      uploaded++;
    })();

    inflightCloudAssetUploads.set(cacheTag, uploadTask);
    try {
      await uploadTask;
    } catch (err) {
      failed++;
      console.warn('[Cloud Asset Sync Warning]:', err);
    } finally {
      inflightCloudAssetUploads.delete(cacheTag);
    }
  }

  return { uploaded, skipped, oversized, failed };
}

async function downloadProjectAssetFromCloud(projectId: string, storageKey: string): Promise<Blob | null> {
  const epochAtStart = authScopeEpoch;
  const targetUserId = activeAuthUserId;
  if (!targetUserId || !projectId || !storageKey) return null;
  const cacheTag = `${targetUserId}::${projectId}::${storageKey}`;
  const existing = inflightCloudAssetDownloads.get(cacheTag);
  if (existing) return existing;

  const task = (async (): Promise<Blob | null> => {
    try {
      const firstRes = await fetchApiWithTimeout(
        `/api/projects/${encodeURIComponent(projectId)}?assetBlob=1&key=${encodeURIComponent(storageKey)}&chunk=0`,
        {},
        15000,
        true
      );
      if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) return null;
      if (!firstRes || !firstRes.ok) return null;
      const firstJson = await firstRes.json().catch(() => null);
      const firstData = firstJson?.data;
      if (!firstJson?.ok || !firstData?.chunkBase64) return null;

      const totalChunks = Math.max(1, Number(firstData.totalChunks || 1));
      const mimeType = String(firstData.mimeType || 'application/octet-stream');
      const chunkParts: Array<Uint8Array<ArrayBuffer> | null> = new Array(totalChunks).fill(null);
      chunkParts[0] = base64ToUint8Array(firstData.chunkBase64);

      if (totalChunks > 1) {
        const remaining = Array.from({ length: totalChunks - 1 }, (_, i) => i + 1);
        for (let i = 0; i < remaining.length; i += 3) {
          if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) return null;
          const batch = remaining.slice(i, i + 3);
          const batchResults = await Promise.all(
            batch.map(async (chunkIdx) => {
              const r = await fetchApiWithTimeout(
                `/api/projects/${encodeURIComponent(projectId)}?assetBlob=1&key=${encodeURIComponent(storageKey)}&chunk=${chunkIdx}`,
                {},
                15000,
                true
              );
              if (!r || !r.ok) return null;
              const j = await r.json().catch(() => null);
              return j?.ok && j.data?.chunkBase64 ? base64ToUint8Array(j.data.chunkBase64) : null;
            })
          );
          if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) return null;
          for (let b = 0; b < batch.length; b++) {
            if (!batchResults[b]) return null;
            chunkParts[batch[b]] = batchResults[b];
          }
        }
      }

      if (authScopeEpoch !== epochAtStart || activeAuthUserId !== targetUserId) return null;
      if (chunkParts.some((part) => !part)) return null;
      uploadedCloudAssetKeys.add(cacheTag);
      return new Blob(chunkParts as Uint8Array<ArrayBuffer>[], { type: mimeType });
    } catch {
      return null;
    }
  })();

  inflightCloudAssetDownloads.set(cacheTag, task);
  try {
    return await task;
  } finally {
    inflightCloudAssetDownloads.delete(cacheTag);
  }
}

export async function restoreProjectMediaBlobs(
  clips: TimelineClip[],
  projectId?: string
): Promise<TimelineClip[]> {
  let db: IDBDatabase | null = null;
  try {
    if (typeof window !== 'undefined' && window.indexedDB) {
      db = await getDB();
    }
  } catch {
    db = null;
  }
  try {
    const restored: TimelineClip[] = [];
    for (const c of clips) {
      const anyClip = c as TimelineClip & {
        mediaStorageKey?: string;
        mediaCardId?: string;
        metadata?: Record<string, any>;
      };
      const candidateKeys = Array.from(
        new Set(
          [
            anyClip.mediaStorageKey,
            `media_${c.id}`,
            anyClip.mediaCardId ? `card_${anyClip.mediaCardId}` : '',
            anyClip.mediaCardId ? `media_${anyClip.mediaCardId}` : '',
          ]
            .map((k) => String(k || '').trim())
            .filter(Boolean)
        )
      );
      let storageKey = candidateKeys[0] || `media_${c.id}`;
      let freshUrl: string | undefined;

      for (const ck of candidateKeys) {
        const cached = restoredBlobUrlCache.get(ck) || savedMediaUrlKeys.get(ck);
        if (cached && cached.startsWith('blob:')) {
          freshUrl = cached;
          storageKey = ck;
          break;
        }
      }

      if (!freshUrl && db) {
        for (const ck of candidateKeys) {
          try {
            const record = await runIdbTransactionSafely<{ key: string; blob: Blob } | undefined>({
              db,
              storeName: MEDIA_STORE_NAME,
              mode: 'readonly',
              timeoutMs: 60000,
              onInvalidState: resetDbOnInvalidState,
              execute: (store) => store.get(ck),
            }).catch(() => undefined);
            if (record?.blob) {
              freshUrl = URL.createObjectURL(record.blob);
              registerObjectUrl(freshUrl);
              storageKey = ck;
              restoredBlobUrlCache.set(ck, freshUrl);
              savedMediaUrlKeys.set(ck, freshUrl);
              break;
            }
          } catch {
            // Ignore restore error
          }
        }
      }

      if (!freshUrl) {
        const localOpfs = await restoreMediaBlobUrlByKeys(candidateKeys);
        if (localOpfs) {
          freshUrl = localOpfs.mediaUrl;
          storageKey = localOpfs.storageKey;
        }
      }

      // Cross-device hydration: restore portable Data URL synced through Neon PostgreSQL into local IndexedDB
      if (!freshUrl && typeof anyClip.metadata?.portableDataUrl === 'string' && anyClip.metadata.portableDataUrl.startsWith('data:')) {
        try {
          const resp = await fetch(anyClip.metadata.portableDataUrl);
          const blob = await resp.blob();
          await persistSingleMediaBlob(storageKey, blob, undefined, c.name);
          freshUrl = URL.createObjectURL(blob);
          registerObjectUrl(freshUrl);
          restoredBlobUrlCache.set(storageKey, freshUrl);
          savedMediaUrlKeys.set(storageKey, freshUrl);
        } catch {
          freshUrl = anyClip.metadata.portableDataUrl;
        }
      }

      // Cross-device hydration (<= 25 MB): pull chunked binary asset from Neon PostgreSQL into local IndexedDB
      const knownByteSize = Number(anyClip.metadata?.byteSize || c.fileSizeBytes || 0);
      if (
        !freshUrl &&
        projectId &&
        activeAuthUserId &&
        anyClip.mediaStorageKey &&
        (knownByteSize <= 0 || knownByteSize <= MAX_CLOUD_CHUNKED_ASSET_BYTES)
      ) {
        let cloudBlob = await downloadProjectAssetFromCloud(projectId, anyClip.mediaStorageKey);
        if (!cloudBlob) {
          cloudBlob = await downloadProjectAssetFromCloud(projectId, anyClip.mediaStorageKey);
        }
        if (cloudBlob && cloudBlob.size > 0) {
          await persistSingleMediaBlob(storageKey, cloudBlob, undefined, c.name);
          freshUrl = URL.createObjectURL(cloudBlob);
          registerObjectUrl(freshUrl);
          restoredBlobUrlCache.set(storageKey, freshUrl);
          savedMediaUrlKeys.set(storageKey, freshUrl);
        }
      }

      // Local cross-project fingerprint recovery: auto-match if the same video/audio already exists locally in IDB/OPFS
      if (!freshUrl && c.subtitleText === undefined && !c.motifConfig && !c.vfx3dConfig && !c.stickerEmoji) {
        const matchedFpKeys = findMatchingLocalFingerprintKeys(c);
        if (matchedFpKeys.length > 0) {
          const fpRestored = await restoreMediaBlobUrlByKeys(matchedFpKeys);
          if (fpRestored) {
            freshUrl = fpRestored.mediaUrl;
            storageKey = fpRestored.storageKey;
          }
        }
      }

      if (freshUrl) {
        restored.push({ ...c, mediaStorageKey: storageKey, mediaUrl: freshUrl });
        continue;
      }
      // Keep live blob URL created in this session untouched; avoid clearing metadata for missing cross-device links
      restored.push(c);
    }
    return restored;
  } catch {
    return clips;
  }
}

export interface MissingProjectMediaInfo {
  clipId: string;
  name: string;
  byteSize?: number;
  mediaKind?: string;
  mediaStorageKey?: string;
  mediaCardId?: string;
}

/**
 * Inspect clips opened from another device whose heavy binary blobs (>1.5 MB) need re-linking on this machine.
 */
export function inspectMissingProjectMedia(clips: TimelineClip[]): MissingProjectMediaInfo[] {
  const missing: MissingProjectMediaInfo[] = [];
  for (const c of clips) {
    if (c.subtitleText !== undefined || c.motifConfig || c.vfx3dConfig || c.stickerEmoji) continue;
    const anyClip = c as TimelineClip & { mediaCardId?: string; metadata?: Record<string, any> };
    const url = String(c.mediaUrl || '').trim();
    const candidateKeys = [
      anyClip.mediaStorageKey,
      `media_${c.id}`,
      anyClip.mediaCardId ? `card_${anyClip.mediaCardId}` : undefined,
      anyClip.mediaCardId ? `media_${anyClip.mediaCardId}` : undefined,
    ];
    const hasUsableUrl = isUsableMediaUrl(url, anyClip.mediaStorageKey || `media_${c.id}`, candidateKeys);
    if (!hasUsableUrl && (anyClip.mediaStorageKey || c.filePath || url.startsWith('blob:'))) {
      const byteSize =
        typeof anyClip.metadata?.byteSize === 'number'
          ? anyClip.metadata.byteSize
          : typeof c.fileSizeBytes === 'number'
            ? c.fileSizeBytes
            : undefined;
      missing.push({
        clipId: c.id,
        name: c.name,
        byteSize,
        mediaKind: c.mediaKind,
        mediaStorageKey: anyClip.mediaStorageKey,
        mediaCardId: anyClip.mediaCardId,
      });
    }
  }
  return missing;
}

export interface RelinkMediaOptions {
  targetCardId?: string;
  targetClipIds?: string[];
  targetStorageKey?: string;
  allowCompatibleFallback?: boolean;
}

function getClipMediaCategory(clip: TimelineClip): 'video' | 'audio' | 'image' {
  if (clip.mediaKind === 'audio' || clip.trackIndex === 1) return 'audio';
  if (clip.mediaKind === 'image') return 'image';
  const nameLower = String(clip.name || '').toLowerCase();
  if (/\.(mp3|wav|aac|m4a|ogg|flac|opus)$/i.test(nameLower)) return 'audio';
  if (/\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(nameLower)) return 'image';
  return 'video';
}

function isFileCompatibleWithCategory(file: File, category: 'video' | 'audio' | 'image'): boolean {
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  const hasKnownExt = /\.[a-z0-9]{2,5}$/i.test(name);
  // Mobile browsers & content:// pickers often omit both extension and MIME type; allow non-empty generic binary files
  if ((!mime || mime === 'application/octet-stream') && !hasKnownExt && file.size > 0) {
    return true;
  }
  if (category === 'audio') {
    return (
      mime.startsWith('audio/') ||
      /\.(mp3|wav|aac|m4a|ogg|flac|opus|webm|3gp)$/i.test(name) ||
      ((!mime || mime === 'application/octet-stream') && /\.(mp4|mov|m4v)$/i.test(name))
    );
  }
  if (category === 'image') {
    return mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif|heic|heif)$/i.test(name);
  }
  return (
    mime.startsWith('video/') ||
    mime.startsWith('image/') ||
    ((!mime || mime === 'application/octet-stream') && !/\.(txt|json|pdf|zip|srt|vtt|doc|docx)$/i.test(name)) ||
    /\.(mp4|mov|m4v|webm|mkv|avi|3gp|ts|mts|heic|heif)$/i.test(name)
  );
}

/**
 * Recursively collects user-selected media files from a FileSystemDirectoryHandle (Chrome/Edge Desktop & Android).
 */
export async function collectMediaFilesFromDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  maxFiles: number = 400,
  maxDepth: number = 3
): Promise<File[]> {
  const collected: File[] = [];
  const walk = async (dir: FileSystemDirectoryHandle, depth: number): Promise<void> => {
    if (depth > maxDepth || collected.length >= maxFiles) return;
    const iterDir = dir as FileSystemDirectoryHandle & {
      values?: () => AsyncIterableIterator<FileSystemHandle>;
    };
    if (typeof iterDir.values !== 'function') return;
    for await (const entry of iterDir.values()) {
      if (collected.length >= maxFiles) break;
      if (entry.kind === 'file') {
        try {
          const f = await (entry as FileSystemFileHandle).getFile();
          const mime = String(f.type || '').toLowerCase();
          if (
            mime.startsWith('video/') ||
            mime.startsWith('audio/') ||
            mime.startsWith('image/') ||
            /\.(mp4|mov|m4v|webm|mkv|avi|3gp|mp3|wav|aac|m4a|ogg|flac|png|jpe?g|webp|gif|heic)$/i.test(f.name)
          ) {
            collected.push(f);
          }
        } catch {
          // Skip unreadable file handle
        }
      } else if (entry.kind === 'directory' && depth < maxDepth) {
        await walk(entry as FileSystemDirectoryHandle, depth + 1);
      }
    }
  };
  await walk(dirHandle, 0);
  return collected;
}

/**
 * Re-link user-picked local files onto missing or targeted clips by filename, byte size, stem, or compatible media type.
 */
export async function relinkProjectMediaFiles(
  clips: TimelineClip[],
  files: FileList | File[],
  options: RelinkMediaOptions = {}
): Promise<{ clips: TimelineClip[]; relinkedCount: number }> {
  const fileArr = Array.from(files || []);
  if (fileArr.length === 0) return { clips, relinkedCount: 0 };

  let db: IDBDatabase | null = null;
  try {
    if (typeof window !== 'undefined' && window.indexedDB) {
      db = await getDB();
    }
  } catch {
    db = null;
  }

  const hasExplicitTarget = Boolean(
    options.targetCardId ||
      options.targetStorageKey ||
      (options.targetClipIds && options.targetClipIds.length > 0)
  );
  const targetClipIdSet = new Set(options.targetClipIds || []);
  const allowCompatibleFallback = options.allowCompatibleFallback !== false;

  const isTargetedClip = (c: TimelineClip): boolean => {
    const anyClip = c as TimelineClip & { mediaCardId?: string };
    if (!hasExplicitTarget) {
      return !isUsableMediaUrl(c.mediaUrl, anyClip.mediaStorageKey || `media_${c.id}`, [
        anyClip.mediaStorageKey,
        `media_${c.id}`,
        anyClip.mediaCardId ? `card_${anyClip.mediaCardId}` : undefined,
      ]);
    }
    if (options.targetClipIds && targetClipIdSet.has(c.id)) return true;
    if (options.targetCardId && anyClip.mediaCardId === options.targetCardId) return true;
    if (options.targetStorageKey && anyClip.mediaStorageKey === options.targetStorageKey) return true;
    return false;
  };

  // First pass: direct match (exact name, filePath basename, byteSize, stem) + group unmatched missing clips by source
  const directMatches = new Map<string, File>();
  const unmatchedGroupFiles = new Map<string, File>();
  const missingSourceGroups = new Map<string, { category: 'video' | 'audio' | 'image'; clipIds: string[] }>();

  for (const c of clips) {
    if (c.subtitleText !== undefined || c.motifConfig || c.vfx3dConfig || c.stickerEmoji) continue;
    if (!isTargetedClip(c)) continue;
    const anyClip = c as TimelineClip & { mediaCardId?: string; metadata?: Record<string, any> };
    const cleanClipName = String(c.name || '').toLowerCase().trim();
    const clipStem = cleanClipName.replace(/\.[^/.]+$/, '').trim();
    const filePathBase = String(c.filePath || '')
      .split(/[\\/]/)
      .pop()
      ?.toLowerCase()
      .trim();
    const expectedSize = Number(anyClip.metadata?.byteSize || c.fileSizeBytes || 0);

    const directFile =
      fileArr.find((f) => f.name.toLowerCase().trim() === cleanClipName) ||
      (filePathBase ? fileArr.find((f) => f.name.toLowerCase().trim() === filePathBase) : undefined) ||
      (expectedSize > 0 ? fileArr.find((f) => f.size === expectedSize) : undefined) ||
      fileArr.find((f) => {
        const stem = f.name.replace(/\.[^/.]+$/, '').toLowerCase().trim();
        return Boolean(
          stem &&
            ((cleanClipName && cleanClipName.includes(stem)) ||
              (clipStem.length >= 2 && stem.includes(clipStem)))
        );
      });

    if (directFile) {
      directMatches.set(c.id, directFile);
      continue;
    }

    const groupKey =
      anyClip.mediaStorageKey ||
      anyClip.mediaCardId ||
      `${cleanClipName}:${expectedSize}:${getClipMediaCategory(c)}`;
    if (!missingSourceGroups.has(groupKey)) {
      missingSourceGroups.set(groupKey, {
        category: getClipMediaCategory(c),
        clipIds: [c.id],
      });
    } else {
      missingSourceGroups.get(groupKey)!.clipIds.push(c.id);
    }
  }

  if (allowCompatibleFallback && missingSourceGroups.size > 0) {
    const usedFiles = new Set<File>(directMatches.values());
    const remainingFiles = fileArr.filter((f) => !usedFiles.has(f));
    const pool = remainingFiles.length > 0 ? remainingFiles : fileArr;
    // Allow matching when all missing items share the same basename/stem across renamed splits, or user picks a single replacement per type
    const distinctCategoryGroups = new Map<string, number>();
    for (const g of missingSourceGroups.values()) {
      distinctCategoryGroups.set(g.category, (distinctCategoryGroups.get(g.category) || 0) + 1);
    }
    for (const [groupKey, group] of missingSourceGroups.entries()) {
      const onlyOneForCategory = (distinctCategoryGroups.get(group.category) || 0) === 1;
      const compat =
        pool.find((f) => !usedFiles.has(f) && isFileCompatibleWithCategory(f, group.category)) ||
        (missingSourceGroups.size === 1 || hasExplicitTarget || (onlyOneForCategory && fileArr.length === 1)
          ? pool.find((f) => isFileCompatibleWithCategory(f, group.category))
          : undefined);
      if (compat) {
        unmatchedGroupFiles.set(groupKey, compat);
        usedFiles.add(compat);
      }
    }
  }

  let relinkedCount = 0;
  const nextClips: TimelineClip[] = [];
  const fileUrlMap = new Map<File, string>();
  const fileStorageKeyMap = new Map<File, string>();
  const relinkStamp = Date.now().toString(36);

  for (const c of clips) {
    if (c.subtitleText !== undefined || c.motifConfig || c.vfx3dConfig || c.stickerEmoji) {
      nextClips.push(c);
      continue;
    }
    const anyClip = c as TimelineClip & { mediaCardId?: string; metadata?: Record<string, any> };
    const cleanClipName = String(c.name || '').toLowerCase().trim();
    const expectedSize = Number(anyClip.metadata?.byteSize || c.fileSizeBytes || 0);
    const groupKey =
      anyClip.mediaStorageKey ||
      anyClip.mediaCardId ||
      `${cleanClipName}:${expectedSize}:${getClipMediaCategory(c)}`;
    const matchedFile = directMatches.get(c.id) || unmatchedGroupFiles.get(groupKey);

    if (matchedFile && isTargetedClip(c)) {
      let blobUrl = fileUrlMap.get(matchedFile);
      if (!blobUrl) {
        blobUrl = URL.createObjectURL(matchedFile);
        registerObjectUrl(blobUrl);
        fileUrlMap.set(matchedFile, blobUrl);
      }
      let storageKey = fileStorageKeyMap.get(matchedFile);
      if (!storageKey) {
        storageKey =
          anyClip.mediaCardId
            ? `card_${anyClip.mediaCardId}_${relinkStamp}`
            : `media_${c.id}_${relinkStamp}`;
        fileStorageKeyMap.set(matchedFile, storageKey);
        recordMediaFingerprint(storageKey, matchedFile, matchedFile.name || c.name);
        const opfsWrite = writeBlobToOpfs(storageKey, matchedFile);
        if (db) {
          const safeBlob = await materializePersistableBlob(matchedFile);
          await runIdbTransactionSafely<IDBValidKey>({
            db,
            storeName: MEDIA_STORE_NAME,
            mode: 'readwrite',
            timeoutMs: 60000,
            onInvalidState: resetDbOnInvalidState,
            execute: (store) => store.put({ key: storageKey, blob: safeBlob }),
          }).catch(() => undefined);
        }
        await opfsWrite;
        restoredBlobUrlCache.set(storageKey, blobUrl);
        savedMediaUrlKeys.set(storageKey, blobUrl);
        void mirrorMediaBlobToDesktopDisk(storageKey, matchedFile, matchedFile.name || c.name);
      }
      if (anyClip.mediaStorageKey) {
        for (const cachedTag of Array.from(uploadedCloudAssetKeys)) {
          if (cachedTag.endsWith(`::${anyClip.mediaStorageKey}`)) {
            uploadedCloudAssetKeys.delete(cachedTag);
          }
        }
      }
      relinkedCount++;
      nextClips.push({
        ...c,
        mediaStorageKey: storageKey,
        mediaUrl: blobUrl,
        fileSizeBytes: matchedFile.size,
        metadata: {
          ...(anyClip.metadata || {}),
          byteSize: matchedFile.size,
          mimeType: matchedFile.type || anyClip.metadata?.mimeType || 'video/mp4',
        },
      });
    } else {
      nextClips.push(c);
    }
  }

  return { clips: nextClips, relinkedCount };
}

export async function saveProject(
  project: StoredProject,
  options?: { manualSync?: boolean }
): Promise<{ cloudSynced: boolean; error?: string; resolvedName?: string }> {
  project.updatedAt = new Date().toISOString();
  const wsId = getWorkspaceSyncId();
  const persistedClips = await persistProjectMediaBlobs(project.clips);
  const existingScopeProjects = await getIndexedDbProjects().catch(() => []);
  const conflictingNames = existingScopeProjects
    .filter((p) => p.id !== project.id && !p.isDeletedInTrash)
    .map((p) => p.name);
  const desiredName = String(project.name || '').trim() || 'Dự án 1';
  const hasNameCollision = conflictingNames.some(
    (n) => n.trim().toLowerCase() === desiredName.toLowerCase()
  );
  const uniqueResolvedName = hasNameCollision
    ? generateUniqueProjectName(conflictingNames, desiredName, 'vi')
    : desiredName;
  const projectToSave: StoredProject = {
    ...project,
    name: uniqueResolvedName,
    clips: persistedClips,
    metadata: {
      ...(project.metadata || {}),
      ...(wsId && !project.metadata?.workspaceId ? { workspaceId: wsId } : {}),
      ...(activeAuthUserId ? { userId: activeAuthUserId } : {}),
    },
  };

  // 1. Always update local cache immediately for zero latency
  await saveToIndexedDb(projectToSave);

  // 1b. On Desktop / local host, persist project manifest JSON into %UserProfile%\Videos\TDOCUT\Projects\
  if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
    try {
      const diskPayload = prepareProjectForPostgresUpload(projectToSave);
      await fetch('/api/desktop/projects/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(diskPayload),
      }).catch(() => {});
    } catch {
      // Non-fatal if local mirror unavailable
    }
  }

  // 2. Guest accounts and Desktop local-first mode save locally until the user manually triggers Cloud sync
  if (!activeAuthUserId || (isDesktopManualCloudOnlyMode() && !options?.manualSync)) {
    return {
      cloudSynced: false,
      resolvedName: uniqueResolvedName,
      error: !activeAuthUserId ? 'Sign in required for Cloud sync.' : undefined,
    };
  }

  // 3. Persist to PostgreSQL Database (safely compacted below Vercel 4.5 MB limit)
  try {
    const cloudPayload = prepareProjectForPostgresUpload(projectToSave);
    const saveRes = await fetchApiWithTimeout(
      '/api/projects',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cloudPayload),
      },
      6000,
      true
    );
    if (saveRes && saveRes.ok) {
      const saveJson = await saveRes.json().catch(() => null);
      if (typeof saveJson?.updatedAt === 'string' && saveJson.updatedAt) {
        await saveToIndexedDb({ ...projectToSave, updatedAt: saveJson.updatedAt }).catch(() => undefined);
      }
      await markProjectKnownOnCloud(projectToSave.id);
      void uploadProjectAssetsToCloud(projectToSave.id, persistedClips).catch(() => undefined);
      return { cloudSynced: true, resolvedName: uniqueResolvedName };
    }
    const errJson = saveRes ? await saveRes.json().catch(() => null) : null;
    return {
      cloudSynced: false,
      resolvedName: uniqueResolvedName,
      error:
        (typeof errJson?.error === 'string' && errJson.error.trim()) ||
        (saveRes ? `HTTP ${saveRes.status}` : 'Cloud database unreachable.'),
    };
  } catch (err) {
    console.warn('[PostgreSQL Save Warning]: Could not persist to PostgreSQL directly:', err);
    return {
      cloudSynced: false,
      resolvedName: uniqueResolvedName,
      error: err instanceof Error ? err.message : 'Network error during Cloud sync.',
    };
  }
}

/**
 * Permanently delete media blobs belonging exclusively to the deleted project(s),
 * preserving blobs still referenced by any remaining project (or other signed-out accounts).
 */
async function cleanupMediaBlobsForDeletedProjects(deletedProjects: StoredProject[]): Promise<void> {
  if (typeof window === 'undefined' || !window.indexedDB || deletedProjects.length === 0) return;
  try {
    const candidateKeys = collectReferencedMediaKeysFromProjects(deletedProjects);
    if (candidateKeys.size === 0) return;

    const remainingProjects = await getIndexedDbProjectsRaw();
    const stillActiveKeys = collectReferencedMediaKeysFromProjects(remainingProjects);
    const keysToDelete = Array.from(candidateKeys).filter((k) => !stillActiveKeys.has(k));
    if (keysToDelete.length === 0) return;

    const db = await getDB();
    const urlsToRevoke: string[] = [];
    await runIdbTransactionSafely<void>({
      db,
      storeName: MEDIA_STORE_NAME,
      mode: 'readwrite',
      onInvalidState: resetDbOnInvalidState,
      execute: (store) => {
        for (const k of keysToDelete) {
          store.delete(k);
          const cachedUrl = restoredBlobUrlCache.get(k);
          if (cachedUrl && cachedUrl.startsWith('blob:')) {
            urlsToRevoke.push(cachedUrl);
          }
        }
      },
    });
    for (const k of keysToDelete) {
      restoredBlobUrlCache.delete(k);
      savedMediaUrlKeys.delete(k);
      void deleteBlobFromOpfs(k);
    }
    safeRevokeBlobUrls(urlsToRevoke);
  } catch {
    // Ignore blob cleanup error
  }
}

export async function deleteProjectPermanently(id: string): Promise<void> {
  const existingProjects = await getIndexedDbProjectsRaw().catch(() => []);
  const deletedTargets = existingProjects.filter((p) => p.id === id);

  // 1. Delete from local cache & trigger targeted cleanup of deleted project's exclusive blobs
  await deleteFromIndexedDb(id);
  await unmarkProjectKnownOnCloud(id);
  void cleanupMediaBlobsForDeletedProjects(deletedTargets).catch(() => {});

  if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
    void fetch(`/api/desktop/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }

  if (!activeAuthUserId || isDesktopManualCloudOnlyMode()) return;

  // 2. Delete from PostgreSQL
  try {
    await fetchApiWithTimeout(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  } catch (err) {
    console.warn('[PostgreSQL Delete Warning]: Could not delete from PostgreSQL directly:', err);
  }
}

/**
 * Permanently delete multiple projects in parallel, followed by targeted blob cleanup.
 */
export async function deleteProjectsBulkPermanently(ids: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const existingProjects = await getIndexedDbProjectsRaw().catch(() => []);
  const idSet = new Set(uniqueIds);
  const deletedTargets = existingProjects.filter((p) => idSet.has(p.id));

  await Promise.allSettled(
    uniqueIds.map(async (id) => {
      await deleteFromIndexedDb(id);
      await unmarkProjectKnownOnCloud(id);
      if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
        void fetch(`/api/desktop/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
      }
      if (activeAuthUserId && !isDesktopManualCloudOnlyMode()) {
        try {
          await fetchApiWithTimeout(`/api/projects/${encodeURIComponent(id)}`, {
            method: 'DELETE',
          });
        } catch (err) {
          console.warn('[PostgreSQL Bulk Delete Warning]:', err);
        }
      }
    })
  );

  void cleanupMediaBlobsForDeletedProjects(deletedTargets).catch(() => {});
}

/**
 * Soft delete (move to Trash) or restore from Trash in PostgreSQL
 */
export async function setProjectTrashStatus(
  id: string,
  isDeletedInTrash: boolean
): Promise<{ ok: boolean; cloudSynced: boolean; error?: string }> {
  const project = await getProjectById(id);
  if (!project) return { ok: false, cloudSynced: false, error: 'Project not found' };
  project.isDeletedInTrash = isDeletedInTrash;
  project.updatedAt = new Date().toISOString();

  await saveToIndexedDb(project);

  if (isDesktopAppShell() || isLocalDesktopServerOrigin()) {
    try {
      const diskPayload = prepareProjectForPostgresUpload(project);
      await fetch('/api/desktop/projects/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(diskPayload),
      }).catch(() => {});
    } catch {
      // Ignore disk mirror error
    }
  }

  if (!activeAuthUserId || isDesktopManualCloudOnlyMode()) {
    return { ok: true, cloudSynced: false };
  }

  try {
    const res = await fetchApiWithTimeout(`/api/projects/${encodeURIComponent(id)}/trash`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDeletedInTrash }),
    });
    if (!res || !res.ok) {
      return {
        ok: true,
        cloudSynced: false,
        error: res ? `HTTP ${res.status}` : 'Cloud unreachable',
      };
    }
    return { ok: true, cloudSynced: true };
  } catch (err) {
    return {
      ok: true,
      cloudSynced: false,
      error: err instanceof Error ? err.message : 'Cloud sync failed',
    };
  }
}

/**
 * Duplicate an existing project in PostgreSQL
 */
export async function duplicateProject(
  id: string,
  copyLabel: string = 'Bản sao',
  customName?: string
): Promise<StoredProject | null> {
  const newId = `project_${Date.now()}_${createSecureClientRandomToken(3)}`;

  if (activeAuthUserId && !isDesktopManualCloudOnlyMode()) {
    try {
      const res = await fetchApiWithTimeout(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newId, copyLabel, ...(customName ? { customName } : {}) }),
      });
      if (res && res.ok) {
        const json = await res.json();
        if (json.ok && json.data) {
          const duplicated: StoredProject = json.data;
          await saveToIndexedDb(duplicated);
          await markProjectKnownOnCloud(duplicated.id);
          return duplicated;
        }
      }
    } catch {
      // Fall back to local duplicate
    }
  }

  const source = await getProjectById(id);
  if (!source) return null;

  const idRemap = new Map<string, string>();
  const clonedClips = source.clips.map((c, idx) => {
    const freshId = `clip_${Date.now()}_${idx}_${createSecureClientRandomToken(3)}`;
    idRemap.set(c.id, freshId);
    return { ...c, id: freshId };
  });

  const duplicated: StoredProject = {
    ...source,
    id: newId,
    name: (customName && customName.trim()) || `${source.name} (${copyLabel})`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    clips: clonedClips.map((c) =>
      c.linkedClipId && idRemap.has(c.linkedClipId)
        ? { ...c, linkedClipId: idRemap.get(c.linkedClipId) }
        : c
    ),
    isDeletedInTrash: false,
    version: 1,
  };

  await saveProject(duplicated);
  return duplicated;
}

/**
 * Load initial projects — returns empty array for new users (no forced demo project).
 * Also cleans up any legacy sample project if present in PostgreSQL or cache.
 */
export async function ensureInitialProjects(): Promise<StoredProject[]> {
  const existing = await getAllProjects();
  const isSample = (name: string) => {
    const l = name.toLowerCase().trim();
    return (
      l === '1' ||
      l.includes('dự án mẫu') ||
      l.includes('du an mau') ||
      l.includes('sample project') ||
      l.includes('untitled project') ||
      l.includes('0421-sao chép') ||
      l.includes('0421-copy') ||
      l.includes('chưa có dự án')
    );
  };
  const cleaned = existing.filter((p) => !isSample(p.name));
  if (cleaned.length !== existing.length) {
    const toRemove = existing.filter((p) => isSample(p.name));
    for (const r of toRemove) {
      await deleteProjectPermanently(r.id).catch(() => {});
    }
  }
  return cleaned;
}

export type AdminPermissionKey =
  | 'view_users'
  | 'manage_users'
  | 'reset_passwords'
  | 'delete_users'
  | 'manage_projects'
  | 'view_system'
  | 'appoint_admins';

export type AdminRoleKind = 'primary' | 'co_admin';

export interface AdminAccessInfo {
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  role: AdminRoleKind | null;
  permissions: AdminPermissionKey[];
  ownerEmail: string;
  ownerUserId: string | null;
}

export interface AdminRoleItem {
  userId: string;
  email: string;
  name: string;
  image: string | null;
  role: AdminRoleKind;
  permissions: AdminPermissionKey[];
  appointedByUserId: string | null;
  appointedByEmail: string | null;
  verifiedAt: string;
  updatedAt: string;
}

export interface PendingAdminActionItem {
  id: string;
  actionType: 'co_admin_invite' | 'primary_transfer';
  status: 'pending' | 'completed' | 'cancelled';
  fromUserId: string;
  fromEmail: string;
  targetUserId: string;
  targetEmail: string;
  targetName: string | null;
  permissions: AdminPermissionKey[];
  keepOldAsCoAdmin: boolean;
  sourceConfirmed: boolean;
  targetConfirmed: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  providers: string[];
  hasPassword: boolean;
  projectCount: number;
  trashCount?: number;
  sessionCount?: number;
  storageBytes?: number;
  lastActiveAt?: string | null;
  createdAt: string;
  adminRole?: AdminRoleKind | null;
  adminPermissions?: AdminPermissionKey[];
}

export interface AdminProjectItem {
  id: string;
  name: string;
  ownerId?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  aspectRatio: string;
  durationSec: number;
  clipCount: number;
  chunkBytes: number;
  isDeletedInTrash: boolean;
  version: number;
  updatedAt: string;
}

export interface AdminAuditLogItem {
  id: string;
  projectId: string;
  actor: string;
  action: string;
  entityType: string;
  entityId?: string;
  severity: 'info' | 'warn' | 'error';
  snapshotVersion?: number;
  details: Record<string, any>;
  createdAt: string;
}

export interface AdminSystemStatus {
  databaseProvider: string;
  databaseConfigured: boolean;
  betterAuthSecretConfigured: boolean;
  googleOAuthConfigured: boolean;
  gmailSmtpConfigured: boolean;
  geminiServerKeyConfigured: boolean;
  runtimeEnv: string;
}

export interface FullAdminDashboardResponse {
  ok: boolean;
  status?: number;
  error?: string;
  access?: AdminAccessInfo;
  primaryOwnerEmail?: string;
  primaryOwnerUserId?: string | null;
  adminRoles?: AdminRoleItem[];
  pendingActions?: PendingAdminActionItem[];
  stats?: {
    totalUsers: number;
    googleUsers: number;
    emailUsers: number;
    verifiedUsers: number;
    totalProjects: number;
    trashProjects?: number;
    orphanProjects?: number;
    rawProjects?: number;
    activeSessions?: number;
    totalDbBytes?: number;
    chunkBytes?: number;
    projectJsonBytes?: number;
    snapshotBytes?: number;
  };
  users?: AdminUserItem[];
  projects?: AdminProjectItem[];
  recentAuditLogs?: AdminAuditLogItem[];
  systemStatus?: AdminSystemStatus;
}

export async function fetchMyAdminAccess(): Promise<{
  ok: boolean;
  access?: AdminAccessInfo;
  pendingActionsForMe?: PendingAdminActionItem[];
  error?: string;
}> {
  const res = await fetchApiWithTimeout('/api/admin/my-access', {}, 7000, true);
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return {
    ok: true,
    access: json.access as AdminAccessInfo,
    pendingActionsForMe: Array.isArray(json.pendingActionsForMe)
      ? (json.pendingActionsForMe as PendingAdminActionItem[])
      : [],
  };
}

const ADMIN_DASH_CACHE_PREFIX = 'tdocut_admin_dash_cache_v1:';

export function readCachedAdminDashboard(userId?: string | null): FullAdminDashboardResponse | null {
  if (!userId || typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(`${ADMIN_DASH_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FullAdminDashboardResponse;
    return parsed && parsed.ok ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCachedAdminDashboard(
  userId: string | null | undefined,
  payload: FullAdminDashboardResponse
): void {
  if (!userId || !payload?.ok || typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(`${ADMIN_DASH_CACHE_PREFIX}${userId}`, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function clearCachedAdminDashboard(userId?: string | null): void {
  if (!userId || typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(`${ADMIN_DASH_CACHE_PREFIX}${userId}`);
  } catch {
    // Ignore storage errors
  }
}

export async function getFullAdminDashboard(): Promise<FullAdminDashboardResponse> {
  const res = await fetchApiWithTimeout('/api/admin/overview', {}, 14000, true);
  if (!res) {
    return { ok: false, error: 'Không thể kết nối máy chủ quản trị.' };
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, status: res.status, error: json?.error || `HTTP ${res.status}` };
  }
  return json as FullAdminDashboardResponse;
}

export async function adminResetUserPassword(
  userId: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/reset-password',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, newPassword }),
    },
    15000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true };
}

export async function adminToggleVerifyUser(
  userId: string,
  verified: boolean
): Promise<{ ok: boolean; emailVerified?: boolean; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/toggle-verify-user',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, verified }),
    },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, emailVerified: Boolean(json.emailVerified) };
}

export async function adminRevokeUserSessions(
  userId: string
): Promise<{ ok: boolean; revokedCount?: number; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/revoke-sessions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, revokedCount: Number(json.revokedCount || 0) };
}

export async function adminDeleteUser(
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiWithTimeout(
    `/api/admin/delete-user?userId=${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true };
}

export async function adminDeleteProject(
  projectId: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiWithTimeout(
    `/api/admin/delete-project?projectId=${encodeURIComponent(projectId)}`,
    { method: 'DELETE' },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true };
}

export async function adminPurgeStaleProjects(): Promise<{
  ok: boolean;
  deletedCount?: number;
  error?: string;
}> {
  const res = await fetchApiWithTimeout(
    '/api/admin/purge-stale-projects',
    { method: 'POST' },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, deletedCount: Number(json.deletedCount || 0) };
}

export async function adminAppointCoAdmin(params: {
  targetEmail: string;
  permissions: AdminPermissionKey[];
}): Promise<{ ok: boolean; action?: PendingAdminActionItem; emailSentTo?: string; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/appoint-admin',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    12000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, action: json.action, emailSentTo: json.emailSentTo };
}

export async function verifyCoAdminOtp(params: {
  actionId?: string;
  targetEmail?: string;
  otp: string;
}): Promise<{ ok: boolean; activated?: boolean; role?: AdminRoleItem; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/verify-admin-otp',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    9000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, activated: Boolean(json.activated), role: json.role };
}

export async function adminUpdateCoAdminPermissions(params: {
  targetUserId: string;
  permissions: AdminPermissionKey[];
}): Promise<{ ok: boolean; permissions?: AdminPermissionKey[]; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/update-admin-permissions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, permissions: json.permissions };
}

export async function adminRevokeCoAdmin(targetUserId: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/revoke-admin',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetUserId }),
    },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true };
}

export async function adminInitiatePrimaryTransfer(params: {
  targetEmail: string;
  keepOldAsCoAdmin?: boolean;
}): Promise<{ ok: boolean; action?: PendingAdminActionItem; sentTo?: string[]; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/initiate-transfer-owner',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    12000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true, action: json.action, sentTo: json.sentTo };
}

export async function confirmPrimaryTransferOtp(params: {
  actionId?: string;
  side?: 'source' | 'target' | 'both';
  otp?: string;
  sourceOtp?: string;
  targetOtp?: string;
}): Promise<{
  ok: boolean;
  completed?: boolean;
  sourceConfirmed?: boolean;
  targetConfirmed?: boolean;
  newOwnerEmail?: string;
  action?: PendingAdminActionItem;
  error?: string;
}> {
  const res = await fetchApiWithTimeout(
    '/api/admin/confirm-transfer-owner',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    },
    9000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return {
    ok: true,
    completed: Boolean(json.completed),
    sourceConfirmed: Boolean(json.sourceConfirmed),
    targetConfirmed: Boolean(json.targetConfirmed),
    newOwnerEmail: json.newOwnerEmail,
    action: json.action,
  };
}

export async function cancelPendingAdminAction(actionId: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetchApiWithTimeout(
    '/api/admin/cancel-pending-admin-action',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionId }),
    },
    7000,
    true
  );
  if (!res) return { ok: false, error: 'Mất kết nối máy chủ.' };
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    return { ok: false, error: json?.error || `HTTP ${res.status}` };
  }
  return { ok: true };
}
