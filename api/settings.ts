import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http';
import { getAllSettingsFromDb, getSettingFromDb, upsertSettingToDb } from '../src/server/db';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 10,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, PUT, POST, OPTIONS')) return;

  if (req.method === 'GET') {
    try {
      const parsedUrl = new URL(req.url || '/', 'http://localhost');
      const key =
        typeof req.query?.key === 'string'
          ? req.query.key.trim()
          : (parsedUrl.searchParams.get('key') || '').trim();
      if (key) {
        const value = await getSettingFromDb(key);
        sendJson(res, 200, { ok: true, key, value });
      } else {
        const settings = await getAllSettingsFromDb();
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
      const key = body?.key?.trim();
      if (!key) {
        sendJson(res, 400, { ok: false, error: 'Missing setting key' });
        return;
      }
      await upsertSettingToDb(key, body?.value ?? {});
      sendJson(res, 200, { ok: true, key });
    } catch (err: unknown) {
      handleApiError(res, err, 500, 'Failed to save setting');
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
