import {
  applyApiCors,
  extractRouteId,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelRequest,
} from '../../_lib/http.js';
import {
  hasAdminPermission,
  resolveAdminAccessForSession,
  resolveAuthSessionFromRequest,
} from '../../../src/server/auth.js';
import {
  getProjectByIdFromDb,
  resolveDatabaseConnectionInfo,
  setProjectTrashStatusInDb,
} from '../../../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 10,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'PUT, OPTIONS')) return;
  if (req.method !== 'PUT') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  const id = extractRouteId(req, 1);
  if (!id) {
    sendJson(res, 400, { ok: false, error: 'Missing project id' });
    return;
  }

  try {
    const { configured } = resolveDatabaseConnectionInfo();
    if (!configured) {
      sendJson(res, 503, { ok: false, error: 'Database unavailable', code: 'DB_NOT_CONFIGURED', engine: 'fallback' });
      return;
    }
    const session = await resolveAuthSessionFromRequest(req).catch(() => null);
    if (!session?.user?.id) {
      sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
      return;
    }
    const project = await getProjectByIdFromDb(id);
    if (!project) {
      sendJson(res, 404, { ok: false, error: 'Project not found' });
      return;
    }
    const ownerId = (project.userId || project.metadata?.userId || '').trim();
    const adminAccess = await resolveAdminAccessForSession(session.user.id, session.user.email).catch(() => null);
    const isAdmin = hasAdminPermission(adminAccess, 'manage_projects');
    if (!isAdmin && ownerId !== session.user.id) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Project belongs to another account' });
      return;
    }
    const body = await readJsonBody<{ isDeletedInTrash?: boolean }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    if (!body || typeof body.isDeletedInTrash !== 'boolean') {
      sendJson(res, 400, { ok: false, error: 'Missing boolean isDeletedInTrash field' });
      return;
    }
    await setProjectTrashStatusInDb(id, body.isDeletedInTrash);
    sendJson(res, 200, { ok: true, message: 'Project trash status updated in PostgreSQL' });
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Failed to update trash status');
  }
}
