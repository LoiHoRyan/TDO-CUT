import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from '../_lib/http.js';
import {
  deleteWorkspaceUserInDb,
  getDatabaseAdminOverviewFromDb,
  getPostgresStatus,
  upsertWorkspaceUserInDb,
} from '../../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, PUT, DELETE, OPTIONS')) return;

  if (req.method === 'POST' || req.method === 'PUT') {
    try {
      const body = await readJsonBody<{
        id?: string;
        workspaceId?: string;
        displayName?: string;
        email?: string;
        deviceLabel?: string;
        role?: string;
        metadata?: Record<string, any>;
      }>(req, 256 * 1024, res);
      if (res.writableEnded) return;
      const headerWs = req.headers?.['x-tdocut-workspace'];
      const wsId = String(
        body?.id ||
          body?.workspaceId ||
          (Array.isArray(headerWs) ? headerWs[0] : headerWs) ||
          ''
      ).trim();
      if (!wsId) {
        sendJson(res, 400, { ok: false, error: 'Missing workspace user id' });
        return;
      }
      const user = await upsertWorkspaceUserInDb({
        id: wsId,
        displayName: body?.displayName,
        email: body?.email,
        deviceLabel: body?.deviceLabel,
        role: body?.role,
        metadata: body?.metadata,
      });
      sendJson(res, 200, { ok: true, user });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Could not register workspace user');
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const wsId = String(req.query?.workspaceId ?? urlObj.searchParams.get('workspaceId') ?? '').trim();
      const purgeProjects =
        req.query?.purgeProjects === '1' ||
        req.query?.purgeProjects === 'true' ||
        urlObj.searchParams.get('purgeProjects') === '1';
      if (!wsId) {
        sendJson(res, 400, { ok: false, error: 'Missing workspaceId' });
        return;
      }
      await deleteWorkspaceUserInDb(wsId, purgeProjects);
      sendJson(res, 200, { ok: true, workspaceId: wsId, purgeProjects });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Could not delete workspace user');
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const wantsOverview =
      req.query?.overview === '1' ||
      req.query?.overview === 'true' ||
      urlObj.searchParams.get('overview') === '1' ||
      urlObj.searchParams.get('overview') === 'true';

    const status = await getPostgresStatus();
    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.end();
      return;
    }

    if (wantsOverview && status.connected) {
      const overview = await getDatabaseAdminOverviewFromDb();
      sendJson(res, 200, { ...status, overview });
      return;
    }

    sendJson(res, 200, status);
  } catch (err: any) {
    sendJson(res, 200, {
      connected: false,
      configured: false,
      engine: 'postgresql',
      provider: 'unconfigured',
      host: 'none',
      database: 'none',
      poolSize: 0,
      message: err?.message || 'Database check unavailable',
    });
  }
}
