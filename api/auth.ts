import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from './_lib/http.js';
import {
  ensureAuthSchemaReady,
  getBetterAuth,
  resolveAuthSessionFromRequest,
} from '../src/server/auth.js';
import {
  getUserAccountProvidersFromDb,
  resolveDatabaseConnectionInfo,
} from '../src/server/db.js';
import { sendPasswordChangedNoticeViaGmail } from '../src/server/mailer.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 20,
};

function resolveRequestOrigin(req: VercelRequest): string | undefined {
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
  const hostStr = (Array.isArray(rawHost) ? rawHost[0] : String(rawHost || ''))
    .split(',')[0]
    .trim();
  if (!hostStr || !/^[A-Za-z0-9.:-]+$/.test(hostStr)) return undefined;
  const protoHeader = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : String(protoHeader || '');
  const cleanProto = rawProto.split(',')[0].trim().toLowerCase();
  const hostnameOnly = hostStr.split(':')[0].toLowerCase();
  const proto =
    cleanProto === 'http' || cleanProto === 'https'
      ? cleanProto
      : hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1'
      ? 'http'
      : 'https';
  return `${proto}://${hostStr}`;
}

function normalizeForwardedAuthUrl(req: VercelRequest): boolean {
  const urlObj = new URL(req.url || '/api/auth', 'http://localhost');
  const queryPath = req.query?.__authPath ?? urlObj.searchParams.get('__authPath');
  const forwardedPath = Array.isArray(queryPath) ? queryPath[0] : queryPath;
  if (typeof forwardedPath === 'string') {
    const cleanPath = forwardedPath.replace(/^\/+/, '');
    if (
      cleanPath.includes('..') ||
      cleanPath.includes('\\') ||
      cleanPath.includes('?') ||
      cleanPath.includes('#') ||
      /[\x00-\x1f\x7f]/.test(cleanPath)
    ) {
      return false;
    }
    const basePathname = urlObj.pathname.replace(/\/+$/, '');
    if (basePathname === '/api/auth') {
      urlObj.searchParams.delete('__authPath');
      const qs = urlObj.searchParams.toString();
      req.url = `/api/auth${cleanPath ? `/${cleanPath}` : ''}${qs ? `?${qs}` : ''}`;
    }
  }
  return true;
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  res.setHeader('Access-Control-Expose-Headers', 'set-auth-token');
  if (applyApiCors(req, res, 'GET, POST, PUT, PATCH, DELETE, OPTIONS')) return;

  if (!normalizeForwardedAuthUrl(req)) {
    sendJson(res, 400, { ok: false, error: 'Invalid auth route path' });
    return;
  }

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

    const urlObj = new URL(req.url || '/api/auth', 'http://localhost');
    const pathname = urlObj.pathname.replace(/\/+$/, '');

    // Check whether authenticated user has a credential password or only OAuth provider(s)
    if (pathname === '/api/auth/account-status' && req.method === 'GET') {
      const session = await resolveAuthSessionFromRequest(req, requestOrigin);
      if (!session?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' });
        return;
      }
      const status = await getUserAccountProvidersFromDb(session.user.id);
      sendJson(res, 200, { ok: true, ...status });
      return;
    }

    // Set initial credential password for Google/OAuth accounts using Better Auth setPassword
    if (pathname === '/api/auth/set-password' && req.method === 'POST') {
      const session = await resolveAuthSessionFromRequest(req, requestOrigin);
      if (!session?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized' });
        return;
      }
      const body = await readJsonBody<{ newPassword?: string }>(req, 64 * 1024, res);
      if (res.writableEnded) return;
      const newPassword = String(body?.newPassword || '');
      if (newPassword.length < 8 || newPassword.length > 128) {
        sendJson(res, 400, {
          ok: false,
          code: 'PASSWORD_TOO_SHORT',
          error: 'Password must be between 8 and 128 characters',
        });
        return;
      }
      const auth = getBetterAuth(requestOrigin);
      await auth.api.setPassword({
        body: { newPassword },
        headers: fromNodeHeaders(req.headers),
      });
      if (session.user.email) {
        try {
          await sendPasswordChangedNoticeViaGmail({
            to: session.user.email,
            name: session.user.name || undefined,
          });
        } catch {
          // Non-fatal: password update already succeeded
        }
      }
      sendJson(res, 200, { ok: true, status: true });
      return;
    }

    const auth = getBetterAuth(requestOrigin);
    const nodeHandler = toNodeHandler(auth);
    await nodeHandler(req, res);
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Authentication handler error');
  }
}
