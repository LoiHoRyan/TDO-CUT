import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import { resolveAuthSessionFromRequest } from '../src/server/auth.js';
import { getAllProjectsFromDb, upsertProjectToDb, upsertWorkspaceUserInDb } from '../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (typeof req.headers.origin === 'string' && req.headers.origin) {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  if (applyApiCors(req, res, 'GET, POST, OPTIONS')) return;

  const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
  const authUserId = authSession?.user?.id;

  if (req.method === 'GET') {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const headerWs = req.headers?.['x-tdocut-workspace'];
      const includeAll =
        req.query?.all === '1' ||
        req.query?.all === 'true' ||
        urlObj.searchParams.get('all') === '1' ||
        urlObj.searchParams.get('all') === 'true';
      const rawWs =
        req.query?.workspaceId ??
        urlObj.searchParams.get('workspaceId') ??
        (Array.isArray(headerWs) ? headerWs[0] : headerWs);
      const workspaceId = typeof rawWs === 'string' ? rawWs.trim() : undefined;
      if (workspaceId) {
        void upsertWorkspaceUserInDb({
          id: workspaceId,
          ...(authSession?.user ? { displayName: authSession.user.name, email: authSession.user.email } : {}),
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
