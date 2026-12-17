import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http';
import { getAllProjectsFromDb, upsertProjectToDb } from '../src/server/db';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, OPTIONS')) return;

  if (req.method === 'GET') {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const headerWs = req.headers?.['x-tdocut-workspace'];
      const rawWs =
        req.query?.workspaceId ??
        urlObj.searchParams.get('workspaceId') ??
        (Array.isArray(headerWs) ? headerWs[0] : headerWs);
      const workspaceId = typeof rawWs === 'string' ? rawWs.trim() : undefined;
      const projects = await getAllProjectsFromDb(workspaceId || undefined);
      sendJson(res, 200, { ok: true, data: projects, engine: 'postgresql' });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Database unavailable');
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const project = await readJsonBody<any>(req, 12 * 1024 * 1024, res);
      if (res.writableEnded) return;
      if (!project || typeof project !== 'object' || !project.id || !project.name) {
        sendJson(res, 400, { ok: false, error: 'Invalid project payload' });
        return;
      }
      const version = await upsertProjectToDb(project);
      sendJson(res, 200, {
        ok: true,
        version,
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
