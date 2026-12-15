import { applyApiCors, sendJson, type VercelRequest } from '../_lib/http';
import { getPostgresStatus } from '../../src/server/db';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 10,
};

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, OPTIONS')) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const status = await getPostgresStatus();
    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.end();
      return;
    }
    sendJson(res, 200, status);
  } catch (err: any) {
    sendJson(res, 200, {
      connected: false,
      configured: false,
      engine: 'postgresql',
      provider: 'unconfigured',
      host: 'none',
      database: 'none',
      poolSize: 0,
      message: err?.message || 'Database check unavailable',
    });
  }
}
