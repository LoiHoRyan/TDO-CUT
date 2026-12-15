import { applyApiCors, extractRouteId, sendJson, type VercelRequest } from '../_lib/http';
import { deleteProjectFromDb, getProjectByIdFromDb } from '../../src/server/db';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, DELETE, OPTIONS')) return;

  const id = extractRouteId(req, 0);
  if (!id) {
    sendJson(res, 400, { ok: false, error: 'Missing project id' });
    return;
  }

  if (req.method === 'GET') {
    try {
      const project = await getProjectByIdFromDb(id);
      if (!project) {
        sendJson(res, 404, { ok: false, error: 'Project not found' });
        return;
      }
      sendJson(res, 200, { ok: true, data: project, engine: 'postgresql' });
    } catch (err: any) {
      sendJson(res, 503, { ok: false, error: err?.message || 'Database unavailable' });
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      await deleteProjectFromDb(id);
      sendJson(res, 200, { ok: true, message: 'Project deleted permanently from PostgreSQL' });
    } catch (err: any) {
      sendJson(res, 500, { ok: false, error: err?.message || 'Failed to delete project' });
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
