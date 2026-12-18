import { toNodeHandler } from 'better-auth/node';
import { applyApiCors, handleApiError, sendJson, type VercelRequest } from '../_lib/http.js';
import { ensureAuthSchemaReady, getBetterAuth } from '../../src/server/auth.js';
import { resolveDatabaseConnectionInfo } from '../../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 20,
};

function resolveRequestOrigin(req: VercelRequest): string | undefined {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!host) return undefined;
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader)
    ? protoHeader[0]
    : protoHeader || (String(host).includes('localhost') ? 'http' : 'https');
  const hostStr = Array.isArray(host) ? host[0] : host;
  return `${proto}://${hostStr}`;
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (typeof req.headers.origin === 'string' && req.headers.origin) {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  if (applyApiCors(req, res, 'GET, POST, PUT, PATCH, DELETE, OPTIONS')) return;

  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) {
    sendJson(res, 503, {
      ok: false,
      error: 'PostgreSQL / Neon database is not configured',
      code: 'DB_NOT_CONFIGURED',
    });
    return;
  }

  try {
    const requestOrigin = resolveRequestOrigin(req);
    await ensureAuthSchemaReady(requestOrigin);
    const auth = getBetterAuth(requestOrigin);
    const nodeHandler = toNodeHandler(auth);
    await nodeHandler(req, res);
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Authentication handler error');
  }
}
