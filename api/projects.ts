import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import { isAdminOwnerEmail, resolveAuthSessionFromRequest } from '../src/server/auth.js';
import {
  getAllProjectsFromDb,
  resolveDatabaseConnectionInfo,
  upsertProjectToDb,
  upsertWorkspaceUserInDb,
} from '../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, OPTIONS')) return;

  if (req.method === 'GET') {
    try {
      const { configured } = resolveDatabaseConnectionInfo();
      if (!configured) {
        sendJson(res, 503, { ok: false, error: 'Database unavailable', code: 'DB_NOT_CONFIGURED', engine: 'fallback' });
        return;
      }
      const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
      if (!authSession?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
        return;
      }
      const authUserId = authSession.user.id;
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const headerWs = req.headers?.['x-tdocut-workspace'];
      const includeAll =
        req.query?.all === '1' ||
        req.query?.all === 'true' ||
        urlObj.searchParams.get('all') === '1' ||
        urlObj.searchParams.get('all') === 'true';
      if (includeAll && !isAdminOwnerEmail(authSession.user.email)) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: Admin access restricted' });
        return;
      }
      const rawWs =
        req.query?.workspaceId ??
        urlObj.searchParams.get('workspaceId') ??
        (Array.isArray(headerWs) ? headerWs[0] : headerWs);
      const workspaceId = typeof rawWs === 'string' ? rawWs.trim() : undefined;
      if (workspaceId) {
        void upsertWorkspaceUserInDb({
          id: workspaceId,
          displayName: authSession.user.name,
          email: authSession.user.email,
        }).catch(() => {});
      }
      const projects = await getAllProjectsFromDb(
        includeAll ? undefined : workspaceId || undefined,
        includeAll ? undefined : authUserId
      );
      sendJson(res, 200, { ok: true, data: projects, engine: 'postgresql' });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Database unavailable');
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const project = await readJsonBody<any>(req, 12 * 1024 * 1024, res);
      if (res.writableEnded) return;
      if (!project || typeof project !== 'object' || !project.id || !project.name) {
        sendJson(res, 400, { ok: false, error: 'Invalid project payload' });
        return;
      }
      const { configured } = resolveDatabaseConnectionInfo();
      if (!configured) {
        sendJson(res, 503, { ok: false, error: 'Database unavailable', code: 'DB_NOT_CONFIGURED', engine: 'fallback' });
        return;
      }
      const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
      if (!authSession?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
        return;
      }
      const authUserId = authSession.user.id;
      const headerWs = req.headers?.['x-tdocut-workspace'];
      const headerWsStr = typeof (Array.isArray(headerWs) ? headerWs[0] : headerWs) === 'string'
        ? String(Array.isArray(headerWs) ? headerWs[0] : headerWs).trim()
        : '';
      if (headerWsStr && (!project.metadata || !project.metadata.workspaceId)) {
        project.metadata = { ...(project.metadata || {}), workspaceId: headerWsStr };
      }
      const version = await upsertProjectToDb(project, authUserId);
      sendJson(res, 200, {
        ok: true,
        version,
        message: 'Project saved to PostgreSQL successfully',
        engine: 'postgresql',
      });
    } catch (err: unknown) {
      handleApiError(res, err, 500, 'Failed to save project');
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
