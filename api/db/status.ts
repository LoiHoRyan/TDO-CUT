import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from '../_lib/http.js';
import {
  hashPasswordForAuth,
  isAdminOwnerEmail,
  resolveAuthSessionFromRequest,
} from '../../src/server/auth.js';
import {
  adminDeleteProjectInDb,
  adminDeleteUserInDb,
  adminResetUserPasswordInDb,
  adminRevokeUserSessionsInDb,
  adminToggleVerifyUserInDb,
  deleteWorkspaceUserInDb,
  getAdminDashboardFromDb,
  getDatabaseAdminOverviewFromDb,
  getPostgresStatus,
  purgeAdminStaleProjectsInDb,
  resolveDatabaseConnectionInfo,
  upsertWorkspaceUserInDb,
} from '../../src/server/db.js';
import type { ServerResponse } from 'http';

export const config = {
  maxDuration: 15,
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
  const proto =
    cleanProto === 'http' || cleanProto === 'https'
      ? cleanProto
      : hostStr.includes('localhost') || hostStr.startsWith('127.0.0.1')
      ? 'http'
      : 'https';
  return `${proto}://${hostStr}`;
}

async function handleAdminSubRequest(
  adminPath: string,
  req: VercelRequest,
  res: ServerResponse
): Promise<void> {
  const session = await resolveAuthSessionFromRequest(req, resolveRequestOrigin(req)).catch(() => null);
  if (!session?.user?.id) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
    return;
  }
  if (!isAdminOwnerEmail(session.user.email)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden: Admin access restricted' });
    return;
  }

  const cleanAction = adminPath.replace(/^\/+/, '').replace(/\/+$/, '');

  if ((cleanAction === '' || cleanAction === 'overview') && req.method === 'GET') {
    const dashboard = await getAdminDashboardFromDb();
    const dbInfo = resolveDatabaseConnectionInfo();
    const authSecret = String(process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || '').trim();
    const systemStatus = {
      databaseProvider: dbInfo.provider,
      databaseConfigured: dbInfo.configured,
      betterAuthSecretConfigured: authSecret.length >= 32,
      googleOAuthConfigured: Boolean(
        (process.env.GOOGLE_CLIENT_ID || '').trim() && (process.env.GOOGLE_CLIENT_SECRET || '').trim()
      ),
      gmailSmtpConfigured: Boolean(
        (process.env.GMAIL_USER || '').trim() && (process.env.GMAIL_APP_PASSWORD || '').trim()
      ),
      geminiServerKeyConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      runtimeEnv: process.env.VERCEL_ENV || process.env.NODE_ENV || 'development',
    };
    sendJson(res, 200, { ok: true, ...dashboard, systemStatus });
    return;
  }

  if (cleanAction === 'toggle-verify-user' && req.method === 'POST') {
    const body = await readJsonBody<{ userId?: string; verified?: boolean }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    const userId = String(body?.userId || '').trim();
    if (!userId) {
      sendJson(res, 400, { ok: false, error: 'Missing target userId' });
      return;
    }
    const result = await adminToggleVerifyUserInDb(userId, Boolean(body?.verified));
    if (!result.updated) {
      sendJson(res, 404, { ok: false, error: 'User not found' });
      return;
    }
    sendJson(res, 200, { ok: true, userId, emailVerified: result.emailVerified });
    return;
  }

  if (cleanAction === 'revoke-sessions' && req.method === 'POST') {
    const body = await readJsonBody<{ userId?: string }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    const userId = String(body?.userId || '').trim();
    if (!userId) {
      sendJson(res, 400, { ok: false, error: 'Missing target userId' });
      return;
    }
    const result = await adminRevokeUserSessionsInDb(userId);
    sendJson(res, 200, { ok: true, userId, revokedCount: result.revokedCount });
    return;
  }

  if (cleanAction === 'delete-project' && (req.method === 'DELETE' || req.method === 'POST')) {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    let projectId = String(req.query?.projectId ?? urlObj.searchParams.get('projectId') ?? '').trim();
    if (!projectId && req.method === 'POST') {
      const body = await readJsonBody<{ projectId?: string }>(req, 64 * 1024, res);
      if (res.writableEnded) return;
      projectId = String(body?.projectId || '').trim();
    }
    if (!projectId) {
      sendJson(res, 400, { ok: false, error: 'Missing projectId' });
      return;
    }
    const result = await adminDeleteProjectInDb(projectId);
    if (!result.deleted) {
      sendJson(res, 404, { ok: false, error: 'Project not found' });
      return;
    }
    sendJson(res, 200, { ok: true, projectId });
    return;
  }

  if (cleanAction === 'reset-password' && req.method === 'POST') {
    const body = await readJsonBody<{ userId?: string; newPassword?: string }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    const userId = String(body?.userId || '').trim();
    const newPassword = String(body?.newPassword || '');
    if (!userId) {
      sendJson(res, 400, { ok: false, error: 'Missing target userId' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      sendJson(res, 400, { ok: false, error: 'Password must be at least 8 characters' });
      return;
    }
    const hashed = await hashPasswordForAuth(newPassword);
    const result = await adminResetUserPasswordInDb(userId, hashed);
    if (!result.updated) {
      sendJson(res, 404, { ok: false, error: 'User not found' });
      return;
    }
    sendJson(res, 200, { ok: true, userId });
    return;
  }

  if (cleanAction === 'delete-user' && (req.method === 'DELETE' || req.method === 'POST')) {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    let userId = String(req.query?.userId ?? urlObj.searchParams.get('userId') ?? '').trim();
    if (!userId && req.method === 'POST') {
      const body = await readJsonBody<{ userId?: string }>(req, 64 * 1024, res);
      if (res.writableEnded) return;
      userId = String(body?.userId || '').trim();
    }
    if (!userId) {
      sendJson(res, 400, { ok: false, error: 'Missing userId' });
      return;
    }
    if (userId === session.user.id) {
      sendJson(res, 400, { ok: false, error: 'Cannot delete the active admin account' });
      return;
    }
    const result = await adminDeleteUserInDb(userId);
    if (!result.deleted) {
      sendJson(res, 404, { ok: false, error: 'User not found' });
      return;
    }
    sendJson(res, 200, { ok: true, userId });
    return;
  }

  if (cleanAction === 'purge-stale-projects' && (req.method === 'POST' || req.method === 'DELETE')) {
    const result = await purgeAdminStaleProjectsInDb();
    sendJson(res, 200, { ok: true, deletedCount: result.deletedCount });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Unknown admin endpoint' });
}

export default async function handler(req: VercelRequest, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, POST, PUT, DELETE, OPTIONS')) return;
  const reqOrigin = resolveRequestOrigin(req);

  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const adminPathQuery = req.query?.__adminPath ?? urlObj.searchParams.get('__adminPath');
    const adminPathStr = Array.isArray(adminPathQuery) ? adminPathQuery[0] : adminPathQuery;
    if (typeof adminPathStr === 'string') {
      await handleAdminSubRequest(adminPathStr, req, res);
      return;
    }
    if (urlObj.pathname.startsWith('/api/admin')) {
      await handleAdminSubRequest(urlObj.pathname.slice('/api/admin'.length), req, res);
      return;
    }
  } catch (err: unknown) {
    handleApiError(res, err, 500, 'Admin request failed');
    return;
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    try {
      const session = await resolveAuthSessionFromRequest(req, reqOrigin).catch(() => null);
      if (!session?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
        return;
      }
      const body = await readJsonBody<{
        id?: string;
        workspaceId?: string;
        displayName?: string;
        email?: string;
        deviceLabel?: string;
        role?: string;
        metadata?: Record<string, any>;
      }>(req, 256 * 1024, res);
      if (res.writableEnded) return;
      const headerWs = req.headers?.['x-tdocut-workspace'];
      const wsId = String(
        body?.id ||
          body?.workspaceId ||
          (Array.isArray(headerWs) ? headerWs[0] : headerWs) ||
          ''
      ).trim();
      if (!wsId) {
        sendJson(res, 400, { ok: false, error: 'Missing workspace user id' });
        return;
      }
      const isAdmin = isAdminOwnerEmail(session.user.email);
      const accountWsId = `acct_${session.user.id}`;
      const effectiveWsId = isAdmin ? wsId : accountWsId;
      const user = await upsertWorkspaceUserInDb({
        id: effectiveWsId,
        displayName: isAdmin ? body?.displayName || session.user.name : session.user.name || body?.displayName,
        email: isAdmin ? body?.email || session.user.email : session.user.email,
        deviceLabel: body?.deviceLabel,
        role: isAdmin ? body?.role : 'member',
        metadata: body?.metadata,
      });
      sendJson(res, 200, { ok: true, user });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Could not register workspace user');
    }
    return;
  }

  if (req.method === 'DELETE') {
    try {
      const session = await resolveAuthSessionFromRequest(req, reqOrigin).catch(() => null);
      if (!session?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
        return;
      }
      if (!isAdminOwnerEmail(session.user.email)) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: Admin access restricted' });
        return;
      }
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const wsId = String(req.query?.workspaceId ?? urlObj.searchParams.get('workspaceId') ?? '').trim();
      const purgeProjects =
        req.query?.purgeProjects === '1' ||
        req.query?.purgeProjects === 'true' ||
        urlObj.searchParams.get('purgeProjects') === '1';
      if (!wsId) {
        sendJson(res, 400, { ok: false, error: 'Missing workspaceId' });
        return;
      }
      await deleteWorkspaceUserInDb(wsId, purgeProjects);
      sendJson(res, 200, { ok: true, workspaceId: wsId, purgeProjects });
    } catch (err: unknown) {
      handleApiError(res, err, 503, 'Could not delete workspace user');
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const wantsOverview =
      req.query?.overview === '1' ||
      req.query?.overview === 'true' ||
      urlObj.searchParams.get('overview') === '1' ||
      urlObj.searchParams.get('overview') === 'true';

    const status = await getPostgresStatus();
    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.end();
      return;
    }

    const session = await resolveAuthSessionFromRequest(req, reqOrigin).catch(() => null);
    const isAdmin = Boolean(session?.user?.email && isAdminOwnerEmail(session.user.email));

    if (wantsOverview) {
      if (!session?.user?.id) {
        sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
        return;
      }
      if (!isAdmin) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: Admin access restricted' });
        return;
      }
      if (status.connected) {
        const overview = await getDatabaseAdminOverviewFromDb();
        sendJson(res, 200, { ...status, overview });
        return;
      }
    }

    if (!isAdmin) {
      sendJson(res, 200, {
        connected: status.connected,
        configured: status.configured,
        engine: status.engine,
        provider: status.connected ? 'cloud' : status.provider,
        host: status.connected ? 'cloud' : 'none',
        database: status.connected ? 'tdocut' : 'none',
        message: status.connected ? 'Cloud database connected.' : 'Cloud database unavailable.',
      });
      return;
    }

    sendJson(res, 200, status);
  } catch (err: unknown) {
    console.error('[TDOCUT DB Status Error]', err);
    sendJson(res, 200, {
      connected: false,
      configured: false,
      engine: 'postgresql',
      provider: 'unconfigured',
      host: 'none',
      database: 'none',
      poolSize: 0,
      message: 'Database check failed',
    });
  }
}
