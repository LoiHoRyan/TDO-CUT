import {
  applyApiCors,
  extractRouteId,
  handleApiError,
  readJsonBody,
  sendJson,
  type VercelRequest,
} from '../../_lib/http.js';
import { setProjectTrashStatusInDb } from '../../../src/server/db.js';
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
    const body = await readJsonBody<{ isDeletedInTrash?: boolean }>(req, 12 * 1024 * 1024, res);
    if (res.writableEnded) return;
    await setProjectTrashStatusInDb(id, Boolean(body?.isDeletedInTrash));
    sendJson(res, 200, { ok: true, message: 'Project trash status updated in PostgreSQL' });
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Failed to update trash status');
  }
}
