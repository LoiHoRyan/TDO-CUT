import { applyApiCors, readJsonBody, sendJson, type VercelRequest } from './_lib/http';
import { getAllProjectsFromDb, upsertProjectToDb } from '../src/server/db';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, OPTIONS')) return;

  if (req.method === 'GET') {
    try {
      const projects = await getAllProjectsFromDb();
      sendJson(res, 200, { ok: true, data: projects, engine: 'postgresql' });
    } catch (err: any) {
      sendJson(res, 503, { ok: false, error: err?.message || 'Database unavailable', engine: 'fallback' });
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const project = await readJsonBody<any>(req);
      if (!project || !project.id || !project.name) {
        sendJson(res, 400, { ok: false, error: 'Invalid project payload' });
        return;
      }
      await upsertProjectToDb(project);
      sendJson(res, 200, {
        ok: true,
        message: 'Project saved to PostgreSQL successfully',
        engine: 'postgresql',
      });
    } catch (err: any) {
      sendJson(res, 500, { ok: false, error: err?.message || 'Failed to save project' });
    }
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
}
