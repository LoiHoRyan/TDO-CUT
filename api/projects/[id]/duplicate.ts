import {
  applyApiCors,
  extractRouteId,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelRequest,
} from '../../_lib/http.js';
import { isAdminOwnerEmail, resolveAuthSessionFromRequest } from '../../../src/server/auth.js';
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
    const body = await readJsonBody<{ newId?: string; copyLabel?: string; customName?: string }>(req, 12 * 1024 * 1024, res);
    if (res.writableEnded) return;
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
    const source = await getProjectByIdFromDb(id);
    if (!source) {
      sendJson(res, 404, { ok: false, error: 'Source project not found' });
      return;
    }
    const ownerId = (source.userId || source.metadata?.userId || '').trim();
    if (!isAdminOwnerEmail(session.user.email) && ownerId !== session.user.id) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Project belongs to another account' });
      return;
    }
    const newId = body?.newId || `project_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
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
