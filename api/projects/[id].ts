import { randomBytes } from 'node:crypto';
import {
  applyApiCors,
  extractRouteId,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelRequest,
} from '../_lib/http.js';
import {
  hasAdminPermission,
  resolveAdminAccessForSession,
  resolveAuthSessionFromRequest,
} from '../../src/server/auth.js';
import {
  deleteProjectFromDb,
  getProjectAssetChunkFromDb,
  getProjectAssetsFromDb,
  getProjectAuditLogsFromDb,
  getProjectByIdFromDb,
  getProjectSnapshotsFromDb,
  getUploadedAssetKeysForProjectFromDb,
  resolveDatabaseConnectionInfo,
  saveProjectSnapshotInDb,
  upsertProjectAssetChunkInDb,
} from '../../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

function isQueryFlag(req: VercelRequest, urlObj: URL, key: string): boolean {
  const raw = req.query?.[key] ?? urlObj.searchParams.get(key);
  const val = Array.isArray(raw) ? raw[0] : raw;
  return val === '1' || val === 'true';
}

async function authorizeProjectAccess(
  req: VercelRequest,
  res: ServerResponse,
  projectId: string
): Promise<{ sessionUserId: string; isAdmin: boolean; project: Awaited<ReturnType<typeof getProjectByIdFromDb>> } | null> {
  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) {
    sendJson(res, 503, { ok: false, error: 'Database unavailable', code: 'DB_NOT_CONFIGURED', engine: 'fallback' });
    return null;
  }
  const session = await resolveAuthSessionFromRequest(req).catch(() => null);
  if (!session?.user?.id) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
    return null;
  }
  const access = await resolveAdminAccessForSession(session.user.id, session.user.email).catch(() => null);
  const isAdmin = hasAdminPermission(access, 'manage_projects');
  const project = await getProjectByIdFromDb(projectId);
  if (!project) {
    sendJson(res, 404, { ok: false, error: 'Project not found' });
    return null;
  }
  const ownerId = (project.userId || project.metadata?.userId || '').trim();
  if (!isAdmin && ownerId !== session.user.id) {
    sendJson(res, 403, { ok: false, error: 'Forbidden: Project belongs to another account' });
    return null;
  }
  return { sessionUserId: session.user.id, isAdmin, project };
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, DELETE, OPTIONS')) return;

  const id = extractRouteId(req, 0);
  if (!id) {
    sendJson(res, 400, { ok: false, error: 'Missing project id' });
    return;
  }

  const urlObj = new URL(req.url || '/', 'http://localhost');
  if (isQueryFlag(req, urlObj, 'assetBlob')) {
    if (req.method === 'GET') {
      try {
        const access = await authorizeProjectAccess(req, res, id);
        if (!access) return;
        const rawKey = req.query?.key ?? urlObj.searchParams.get('key');
        const key = String(Array.isArray(rawKey) ? rawKey[0] : rawKey || '').trim();
        if (!key || isQueryFlag(req, urlObj, 'listKeys')) {
          const manifest = await getUploadedAssetKeysForProjectFromDb(id);
          sendJson(res, 200, { ok: true, data: manifest, engine: 'postgresql' });
          return;
        }
        const rawChunk = req.query?.chunk ?? urlObj.searchParams.get('chunk');
        const chunkIdx = Math.max(0, Math.floor(Number(Array.isArray(rawChunk) ? rawChunk[0] : rawChunk) || 0));
        const chunkData = await getProjectAssetChunkFromDb(id, key, chunkIdx);
        if (!chunkData) {
          sendJson(res, 404, { ok: false, error: 'Asset chunk not found' });
          return;
        }
        sendJson(res, 200, { ok: true, data: chunkData, engine: 'postgresql' });
      } catch (err: unknown) {
        handleApiError(res, err, 503, 'Database unavailable');
      }
      return;
    }
    if (req.method === 'POST') {
      try {
        const access = await authorizeProjectAccess(req, res, id);
        if (!access) return;
        const body = await readJsonBody<{
          storageKey?: string;
          chunkIndex?: number;
          totalChunks?: number;
          mimeType?: string;
          byteSize?: number;
          chunkBase64?: string;
        }>(req, 4 * 1024 * 1024, res);
        if (res.writableEnded) return;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { ok: false, error: 'Invalid chunk payload' });
          return;
        }
        const result = await upsertProjectAssetChunkInDb({
          projectId: id,
          storageKey: String(body.storageKey || ''),
          chunkIndex: Number(body.chunkIndex ?? 0),
          totalChunks: Number(body.totalChunks ?? 1),
          mimeType: String(body.mimeType || 'application/octet-stream'),
          byteSize: Number(body.byteSize ?? 0),
          chunkBase64: String(body.chunkBase64 || ''),
        });
        sendJson(res, 200, { ok: true, data: result, engine: 'postgresql' });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        const isClientErr = /Missing|Invalid|exceeds/i.test(msg);
        handleApiError(res, err, isClientErr ? 400 : 503, msg || 'Upload chunk failed');
      }
      return;
    }
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  if (isQueryFlag(req, urlObj, 'assets')) {
    if (req.method === 'GET') {
      try {
        const access = await authorizeProjectAccess(req, res, id);
        if (!access) return;
        const data = await getProjectAssetsFromDb(id);
        sendJson(res, 200, { ok: true, data, engine: 'postgresql' });
      } catch (err: unknown) {
        handleApiError(res, err, 503, 'Database unavailable');
      }
      return;
    }
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  if (isQueryFlag(req, urlObj, 'audit')) {
    if (req.method === 'GET') {
      try {
        const access = await authorizeProjectAccess(req, res, id);
        if (!access) return;
        const rawLimit = req.query?.limit ?? urlObj.searchParams.get('limit');
        const parsedLimit = Number(Array.isArray(rawLimit) ? rawLimit[0] : rawLimit);
        const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 30;
        const data = await getProjectAuditLogsFromDb(id, limit);
        sendJson(res, 200, { ok: true, data, engine: 'postgresql' });
      } catch (err: unknown) {
        handleApiError(res, err, 503, 'Database unavailable');
      }
      return;
    }
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  if (isQueryFlag(req, urlObj, 'snapshots')) {
    if (req.method === 'GET') {
      try {
        const access = await authorizeProjectAccess(req, res, id);
        if (!access) return;
        const rawLimit = req.query?.limit ?? urlObj.searchParams.get('limit');
        const parsedLimit = Number(Array.isArray(rawLimit) ? rawLimit[0] : rawLimit);
        const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 20;
        const data = await getProjectSnapshotsFromDb(id, limit);
        sendJson(res, 200, { ok: true, data, engine: 'postgresql' });
      } catch (err: unknown) {
        handleApiError(res, err, 503, 'Database unavailable');
      }
      return;
    }

    if (req.method === 'POST') {
      try {
        const body = await readJsonBody<{
          id?: string;
          label?: string;
          source?: string;
          clips?: any[];
        }>(req, 4.4 * 1024 * 1024, res);
        if (res.writableEnded) return;
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { ok: false, error: 'Invalid snapshot payload' });
          return;
        }
        const access = await authorizeProjectAccess(req, res, id);
        if (!access) return;
        const snapId =
          typeof body.id === 'string' && body.id.trim()
            ? body.id.trim()
            : `snap_${Date.now()}_${randomBytes(4).toString('hex')}`;
        await saveProjectSnapshotInDb({
          id: snapId,
          projectId: id,
          label: String(body.label || 'Checkpoint'),
          source: String(body.source || 'manual'),
          clips: Array.isArray(body.clips) ? body.clips : [],
        });
        sendJson(res, 200, { ok: true, id: snapId, engine: 'postgresql' });
      } catch (err: unknown) {
        handleApiError(res, err, 500, 'Failed to save snapshot');
      }
      return;
    }

    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  if (req.method === 'GET') {
    try {
      const access = await authorizeProjectAccess(req, res, id);
      if (!access || !access.project) return;
      sendJson(res, 200, { ok: true, data: access.project, engine: 'postgresql' });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Database unavailable');
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      const access = await authorizeProjectAccess(req, res, id);
      if (!access) return;
      await deleteProjectFromDb(id);
      sendJson(res, 200, { ok: true, message: 'Project deleted permanently from PostgreSQL' });
    } catch (err: unknown) {
      handleApiError(res, err, 500, 'Failed to delete project');
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
