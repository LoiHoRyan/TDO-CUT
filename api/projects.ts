import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import {
  hasAdminPermission,
  resolveAdminAccessForSession,
  resolveAuthSessionFromRequest,
} from '../src/server/auth.js';
import {
  getAllProjectsFromDb,
  getProjectByIdFromDb,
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
      const rawAll = typeof req.query?.all === 'string' ? req.query.all : '';
      const includeAll =
        rawAll === '1' ||
        rawAll === 'true' ||
        urlObj.searchParams.get('all') === '1' ||
        urlObj.searchParams.get('all') === 'true';
      const access = await resolveAdminAccessForSession(authUserId, authSession.user.email).catch(() => null);
      const isAdmin = hasAdminPermission(access, 'manage_projects');
      if (includeAll && !isAdmin) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: Admin access restricted' });
        return;
      }
      const qWs = typeof req.query?.workspaceId === 'string' ? req.query.workspaceId : undefined;
      const rawWs =
        qWs ??
        urlObj.searchParams.get('workspaceId') ??
        (Array.isArray(headerWs) ? headerWs[0] : headerWs);
      const requestedWs = typeof rawWs === 'string' ? rawWs.trim() : '';
      const accountWsId = `acct_${authUserId}`;
      const isCrossWorkspaceAdminQuery = Boolean(isAdmin && requestedWs && requestedWs !== accountWsId);
      const workspaceId = includeAll
        ? requestedWs || undefined
        : isCrossWorkspaceAdminQuery
        ? requestedWs
        : accountWsId;
      if (workspaceId && (isAdmin || workspaceId === accountWsId)) {
        await upsertWorkspaceUserInDb({
          id: workspaceId,
          displayName: authSession.user.name,
          email: authSession.user.email,
        }).catch(() => {});
      }
      const projects = await getAllProjectsFromDb(
        includeAll ? undefined : isCrossWorkspaceAdminQuery ? workspaceId : undefined,
        includeAll || isCrossWorkspaceAdminQuery ? undefined : authUserId
      );
      sendJson(res, 200, { ok: true, data: projects, engine: 'postgresql' });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Database unavailable');
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const project = await readJsonBody<any>(req, 4.4 * 1024 * 1024, res);
      if (res.writableEnded) return;
      if (
        !project ||
        typeof project !== 'object' ||
        typeof project.id !== 'string' ||
        !project.id.trim() ||
        project.id.length > 255 ||
        typeof project.name !== 'string' ||
        !project.name.trim() ||
        project.name.length > 255 ||
        !Array.isArray(project.clips)
      ) {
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
      const access = await resolveAdminAccessForSession(authUserId, authSession.user.email).catch(() => null);
      const isAdmin = hasAdminPermission(access, 'manage_projects');
      const existing = await getProjectByIdFromDb(String(project.id));
      let existingOwner = '';
      if (existing) {
        existingOwner = (existing.userId || existing.metadata?.userId || '').trim();
        if (!isAdmin && existingOwner !== authUserId) {
          sendJson(res, 403, { ok: false, error: 'Forbidden: Project belongs to another account' });
          return;
        }
      }
      const ownerToPersist = isAdmin && existingOwner ? existingOwner : authUserId;
      const accountWsId = `acct_${ownerToPersist}`;
      const isAdminEditingForeignProject = Boolean(isAdmin && existingOwner && existingOwner !== authUserId);
      const resolvedWs = isAdminEditingForeignProject
        ? existing?.metadata?.workspaceId || project.metadata?.workspaceId || accountWsId
        : accountWsId;
      project.metadata = { ...(project.metadata || {}), workspaceId: resolvedWs, userId: ownerToPersist };
      const version = await upsertProjectToDb(project, ownerToPersist, {
        allowClaimOrphan: isAdmin,
      });
      sendJson(res, 200, {
        ok: true,
        version,
        updatedAt: project.updatedAt || new Date().toISOString(),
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
