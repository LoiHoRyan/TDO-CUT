import {
  applyApiCors,
  extractRouteId,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelRequest,
} from '../_lib/http.js';
import {
  deleteProjectFromDb,
  getProjectAssetsFromDb,
  getProjectAuditLogsFromDb,
  getProjectByIdFromDb,
  getProjectSnapshotsFromDb,
  saveProjectSnapshotInDb,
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

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, DELETE, OPTIONS')) return;

  const id = extractRouteId(req, 0);
  if (!id) {
    sendJson(res, 400, { ok: false, error: 'Missing project id' });
    return;
  }

  const urlObj = new URL(req.url || '/', 'http://localhost');
  if (isQueryFlag(req, urlObj, 'assets')) {
    if (req.method === 'GET') {
      try {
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
        }>(req, 12 * 1024 * 1024, res);
        if (res.writableEnded) return;
        if (!body || typeof body !== 'object') {
          sendJson(res, 400, { ok: false, error: 'Invalid snapshot payload' });
          return;
        }
        const snapId =
          typeof body.id === 'string' && body.id.trim()
            ? body.id.trim()
            : `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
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
      const project = await getProjectByIdFromDb(id);
      if (!project) {
        sendJson(res, 404, { ok: false, error: 'Project not found' });
        return;
      }
      sendJson(res, 200, { ok: true, data: project, engine: 'postgresql' });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Database unavailable');
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      await deleteProjectFromDb(id);
      sendJson(res, 200, { ok: true, message: 'Project deleted permanently from PostgreSQL' });
    } catch (err: unknown) {
      handleApiError(res, err, 500, 'Failed to delete project');
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
