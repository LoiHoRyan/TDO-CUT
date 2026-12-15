import { applyApiCors, extractRouteId, readJsonBody, sendJson, type VercelRequest } from '../../_lib/http';
import { duplicateProjectInDb } from '../../../src/server/db';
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
    const body = await readJsonBody<{ newId?: string; copyLabel?: string }>(req);
    const newId = body?.newId || `project_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const copyLabel = body?.copyLabel || 'Bản sao';
    const duplicated = await duplicateProjectInDb(id, newId, copyLabel);
    if (!duplicated) {
      sendJson(res, 404, { ok: false, error: 'Source project not found' });
      return;
    }
    sendJson(res, 200, { ok: true, data: duplicated, engine: 'postgresql' });
  } catch (err: any) {
    sendJson(res, 500, { ok: false, error: err?.message || 'Failed to duplicate project' });
  }
}
