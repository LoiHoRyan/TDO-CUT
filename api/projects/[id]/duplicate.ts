import { randomBytes } from 'node:crypto';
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
  duplicateProjectInDb,
  getProjectByIdFromDb,
  resolveDatabaseConnectionInfo,
} from '../../../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'POST, OPTIONS')) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  const id = extractRouteId(req, 1);
  if (!id) {
    sendJson(res, 400, { ok: false, error: 'Missing source project id' });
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
    const body = await readJsonBody<{ newId?: string; copyLabel?: string; customName?: string }>(req, 1 * 1024 * 1024, res);
    if (res.writableEnded) return;
    const source = await getProjectByIdFromDb(id);
    if (!source) {
      sendJson(res, 404, { ok: false, error: 'Source project not found' });
      return;
    }
    const ownerId = (source.userId || source.metadata?.userId || '').trim();
    const adminAccess = await resolveAdminAccessForSession(session.user.id, session.user.email).catch(() => null);
    const isAdmin = hasAdminPermission(adminAccess, 'manage_projects');
    if (!isAdmin && ownerId !== session.user.id) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Project belongs to another account' });
      return;
    }
    const rawNewId = typeof body?.newId === 'string' ? body.newId.trim() : '';
    if (rawNewId && (rawNewId.length > 255 || !/^[A-Za-z0-9_.:-]+$/.test(rawNewId))) {
      sendJson(res, 400, { ok: false, error: 'Invalid target project id format' });
      return;
    }
    const newId = rawNewId || `project_${Date.now()}_${randomBytes(4).toString('hex')}`;
    if (rawNewId) {
      const conflict = await getProjectByIdFromDb(newId);
      if (conflict) {
        sendJson(res, 409, { ok: false, error: 'Target project id already exists' });
        return;
      }
    }
    if (body?.copyLabel !== undefined && typeof body.copyLabel !== 'string') {
      sendJson(res, 400, { ok: false, error: 'Invalid copyLabel format' });
      return;
    }
    if (body?.customName !== undefined && typeof body.customName !== 'string') {
      sendJson(res, 400, { ok: false, error: 'Invalid customName format' });
      return;
    }
    const copyLabel = body?.copyLabel || 'Bản sao';
    const duplicated = await duplicateProjectInDb(id, newId, copyLabel, body?.customName);
    if (!duplicated) {
      sendJson(res, 404, { ok: false, error: 'Source project not found' });
      return;
    }
    sendJson(res, 200, { ok: true, data: duplicated, engine: 'postgresql' });
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Failed to duplicate project');
  }
}
