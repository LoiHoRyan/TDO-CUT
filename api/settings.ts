import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import { resolveAuthSessionFromRequest } from '../src/server/auth.js';
import {
  getAllSettingsFromDb,
  getSettingFromDb,
  resolveDatabaseConnectionInfo,
  upsertSettingToDb,
} from '../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 10,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, PUT, POST, OPTIONS')) return;

  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) {
    sendJson(res, 503, { ok: false, error: 'Settings unavailable', code: 'DB_NOT_CONFIGURED', engine: 'fallback' });
    return;
  }

  const authSession = await resolveAuthSessionFromRequest(req).catch(() => null);
  if (!authSession?.user?.id) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
    return;
  }
  const authUserId = authSession.user.id;

  if (req.method === 'GET') {
    try {
      const key = typeof req.query?.key === 'string' ? req.query.key.trim() : '';
      if (key) {
        const value = await getSettingFromDb(key, authUserId);
        sendJson(res, 200, { ok: true, key, value });
      } else {
        const settings = await getAllSettingsFromDb(authUserId);
        sendJson(res, 200, { ok: true, data: settings });
      }
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Settings unavailable');
    }
    return;
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    try {
      const body = await readJsonBody<{ key?: string; value?: any }>(req, 12 * 1024 * 1024, res);
      if (res.writableEnded) return;
      const key = typeof body?.key === 'string' ? body.key.trim() : '';
      if (!key) {
        sendJson(res, 400, { ok: false, error: 'Missing setting key' });
        return;
      }
      await upsertSettingToDb(key, body?.value ?? {}, authUserId);
      sendJson(res, 200, { ok: true, key });
    } catch (err: unknown) {
      handleApiError(res, err, 500, 'Failed to save setting');
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
