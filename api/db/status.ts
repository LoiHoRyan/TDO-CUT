import { applyApiCors, handleApiError, readJsonBody, sendJson, type VercelRequest } from '../_lib/http.js';
import {
  ADMIN_OWNER_EMAIL,
  hashPasswordForAuth,
  hasAdminPermission,
  resolveAdminAccessForSession,
  resolveAuthSessionFromRequest,
  type AdminPermissionKey,
} from '../../src/server/auth.js';
import {
  adminDeleteProjectInDb,
  adminDeleteUserInDb,
  adminResetUserPasswordInDb,
  adminRevokeUserSessionsInDb,
  adminToggleVerifyUserInDb,
  cancelPendingAdminActionInDb,
  confirmPrimaryTransferOtpInDb,
  createCoAdminInviteInDb,
  createPrimaryTransferRequestInDb,
  deleteWorkspaceUserInDb,
  getAdminDashboardFromDb,
  getDatabaseAdminOverviewFromDb,
  getPendingAdminActionsForUserEmailFromDb,
  getPostgresStatus,
  normalizeAdminPermissions,
  purgeAdminStaleProjectsInDb,
  resolveDatabaseConnectionInfo,
  revokeCoAdminInDb,
  updateCoAdminPermissionsInDb,
  upsertWorkspaceUserInDb,
  verifyCoAdminOtpInDb,
} from '../../src/server/db.js';
import {
  sendCoAdminOtpEmailViaGmail,
  sendPrimaryTransferNoticeViaGmail,
} from '../../src/server/mailer.js';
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
  const hostnameOnly = hostStr.split(':')[0].toLowerCase();
  const proto =
    cleanProto === 'http' || cleanProto === 'https'
      ? cleanProto
      : hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1'
      ? 'http'
      : 'https';
  return `${proto}://${hostStr}`;
}

async function handleAdminSubRequest(
  adminPath: string,
  req: VercelRequest,
  res: ServerResponse
): Promise<void> {
  const reqOrigin = resolveRequestOrigin(req);
  const session = await resolveAuthSessionFromRequest(req, reqOrigin).catch(() => null);
  if (!session?.user?.id) {
    sendJson(res, 401, { ok: false, error: 'Unauthorized: Sign in required' });
    return;
  }

  let cleanAction = adminPath;
  while (cleanAction.startsWith('/')) cleanAction = cleanAction.slice(1);
  while (cleanAction.endsWith('/')) cleanAction = cleanAction.slice(0, -1);
  const access = await resolveAdminAccessForSession(session.user.id, session.user.email);

  if (cleanAction === 'my-access' && req.method === 'GET') {
    const pendingActionsForMe = await getPendingAdminActionsForUserEmailFromDb(session.user.email).catch(
      () => []
    );
    sendJson(res, 200, {
      ok: true,
      access,
      pendingActionsForMe,
    });
    return;
  }

  if (cleanAction === 'verify-admin-otp' && req.method === 'POST') {
    const body = await readJsonBody<{ actionId?: string; targetEmail?: string; otp?: string }>(
      req,
      64 * 1024,
      res
    );
    if (res.writableEnded) return;
    try {
      const verified = await verifyCoAdminOtpInDb({
        actionId: body?.actionId,
        targetEmail: body?.targetEmail,
        otp: String(body?.otp || ''),
        actorUserId: session.user.id,
        actorEmail: session.user.email,
        actorIsPrimary: access.isPrimaryAdmin,
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
      });
      sendJson(res, 200, { ok: true, ...verified });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Xác thực OTP thất bại';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'confirm-transfer-owner' && req.method === 'POST') {
    const body = await readJsonBody<{
      actionId?: string;
      side?: 'source' | 'target' | 'both';
      otp?: string;
      sourceOtp?: string;
      targetOtp?: string;
    }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    try {
      const result = await confirmPrimaryTransferOtpInDb({
        actionId: body?.actionId,
        side: body?.side,
        otp: body?.otp,
        sourceOtp: body?.sourceOtp,
        targetOtp: body?.targetOtp,
        actorUserId: session.user.id,
        actorEmail: session.user.email,
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Xác nhận chuyển quyền thất bại';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'cancel-pending-admin-action' && req.method === 'POST') {
    const body = await readJsonBody<{ actionId?: string }>(req, 32 * 1024, res);
    if (res.writableEnded) return;
    try {
      const result = await cancelPendingAdminActionInDb({
        actionId: String(body?.actionId || ''),
        actorUserId: session.user.id,
        actorEmail: session.user.email,
        actorIsPrimary: access.isPrimaryAdmin,
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể hủy yêu cầu';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (!access.isAdmin) {
    sendJson(res, 403, { ok: false, error: 'Forbidden: Admin access restricted' });
    return;
  }

  if ((cleanAction === '' || cleanAction === 'overview') && req.method === 'GET') {
    const dashboard = await getAdminDashboardFromDb(ADMIN_OWNER_EMAIL);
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
    const canViewUsers = hasAdminPermission(access, 'view_users');
    const canManageProjects = hasAdminPermission(access, 'manage_projects');
    const canViewSystem = hasAdminPermission(access, 'view_system');
    const canAppoint = hasAdminPermission(access, 'appoint_admins');
    sendJson(res, 200, {
      ok: true,
      access,
      stats: dashboard.stats,
      users: canViewUsers ? dashboard.users : [],
      projects: canManageProjects ? dashboard.projects : [],
      recentAuditLogs: canViewSystem ? dashboard.recentAuditLogs : [],
      primaryOwnerEmail: dashboard.primaryOwnerEmail,
      primaryOwnerUserId: dashboard.primaryOwnerUserId,
      adminRoles: canAppoint || access.isPrimaryAdmin ? dashboard.adminRoles : [],
      pendingActions: canAppoint || access.isPrimaryAdmin ? dashboard.pendingActions : [],
      systemStatus: canViewSystem ? systemStatus : undefined,
    });
    return;
  }

  if (cleanAction === 'appoint-admin' && req.method === 'POST') {
    if (!hasAdminPermission(access, 'appoint_admins')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền bổ nhiệm Admin.' });
      return;
    }
    const body = await readJsonBody<{ targetEmail?: string; permissions?: AdminPermissionKey[] }>(
      req,
      64 * 1024,
      res
    );
    if (res.writableEnded) return;
    try {
      const created = await createCoAdminInviteInDb({
        fromUserId: session.user.id,
        fromEmail: session.user.email,
        actorPermissions: access.permissions,
        actorIsPrimary: access.isPrimaryAdmin,
        targetEmail: String(body?.targetEmail || ''),
        requestedPermissions: normalizeAdminPermissions(body?.permissions),
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
      });
      const baseOrigin = reqOrigin || process.env.BETTER_AUTH_URL || 'https://tdocut.vercel.app';
      const confirmUrl = `${baseOrigin.replace(/\/$/, '')}/admin?acceptInvite=${encodeURIComponent(
        created.action.id
      )}&otp=${encodeURIComponent(created.otp)}`;
      const mailRes = await sendCoAdminOtpEmailViaGmail({
        to: created.action.targetEmail,
        targetName: created.targetName,
        inviterEmail: session.user.email,
        otp: created.otp,
        permissions: created.action.permissions,
        confirmUrl,
      }).catch((err) => {
        console.error('[TDOCUT Appoint Admin Email Error]', err);
        return { sent: false, reason: 'SMTP_SEND_FAILED' as const };
      });
      if (!mailRes.sent) {
        await cancelPendingAdminActionInDb({
          actionId: created.action.id,
          actorUserId: session.user.id,
          actorEmail: session.user.email,
          actorIsPrimary: access.isPrimaryAdmin,
        }).catch(() => {});
        sendJson(res, 502, {
          ok: false,
          error:
            mailRes.reason === 'GMAIL_NOT_CONFIGURED'
              ? 'Chưa cấu hình GMAIL_USER / GMAIL_APP_PASSWORD nên chưa thể gửi mã OTP tới email người nhận.'
              : 'Gửi email OTP xác thực qua Gmail SMTP thất bại. Vui lòng thử lại.',
        });
        return;
      }
      sendJson(res, 200, { ok: true, action: created.action, emailSentTo: created.action.targetEmail });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể bổ nhiệm Co-Admin';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'update-admin-permissions' && req.method === 'POST') {
    if (!hasAdminPermission(access, 'appoint_admins')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền điều chỉnh Admin.' });
      return;
    }
    const body = await readJsonBody<{ targetUserId?: string; permissions?: AdminPermissionKey[] }>(
      req,
      64 * 1024,
      res
    );
    if (res.writableEnded) return;
    try {
      const updated = await updateCoAdminPermissionsInDb({
        actorUserId: session.user.id,
        actorIsPrimary: access.isPrimaryAdmin,
        actorPermissions: access.permissions,
        targetUserId: String(body?.targetUserId || ''),
        nextPermissions: normalizeAdminPermissions(body?.permissions),
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
      });
      sendJson(res, 200, { ok: true, ...updated });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể cập nhật quyền Co-Admin';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'revoke-admin' && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!hasAdminPermission(access, 'appoint_admins')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền gỡ Co-Admin.' });
      return;
    }
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const qTargetUserId = typeof req.query?.targetUserId === 'string' ? req.query.targetUserId : '';
    let targetUserId = (qTargetUserId || urlObj.searchParams.get('targetUserId') || '').trim();
    if (!targetUserId && req.method === 'POST') {
      const body = await readJsonBody<{ targetUserId?: string }>(req, 32 * 1024, res);
      if (res.writableEnded) return;
      targetUserId = String(body?.targetUserId || '').trim();
    }
    try {
      const result = await revokeCoAdminInDb({
        actorUserId: session.user.id,
        actorIsPrimary: access.isPrimaryAdmin,
        actorPermissions: access.permissions,
        targetUserId,
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
      });
      sendJson(res, 200, { ok: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể gỡ quyền Admin';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'initiate-transfer-owner' && req.method === 'POST') {
    if (!access.isPrimaryAdmin) {
      sendJson(res, 403, {
        ok: false,
        error: 'Forbidden: Chỉ Quản trị viên chính mới được chuyển quyền sở hữu Admin.',
      });
      return;
    }
    const body = await readJsonBody<{ targetEmail?: string; keepOldAsCoAdmin?: boolean }>(
      req,
      64 * 1024,
      res
    );
    if (res.writableEnded) return;
    try {
      const transfer = await createPrimaryTransferRequestInDb({
        fromUserId: session.user.id,
        fromEmail: session.user.email,
        targetEmail: String(body?.targetEmail || ''),
        keepOldAsCoAdmin: body?.keepOldAsCoAdmin !== false,
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
      });
      const baseOrigin = reqOrigin || process.env.BETTER_AUTH_URL || 'https://tdocut.vercel.app';
      const sourceConfirmUrl = `${baseOrigin.replace(/\/$/, '')}/admin?confirmTransfer=${encodeURIComponent(
        transfer.action.id
      )}&side=source&otp=${encodeURIComponent(transfer.sourceOtp)}`;
      const targetConfirmUrl = `${baseOrigin.replace(/\/$/, '')}/admin?confirmTransfer=${encodeURIComponent(
        transfer.action.id
      )}&side=target&otp=${encodeURIComponent(transfer.targetOtp)}`;

      const [senderMail, targetMail] = await Promise.all([
        sendPrimaryTransferNoticeViaGmail({
          to: transfer.action.fromEmail,
          role: 'sender',
          fromEmail: transfer.action.fromEmail,
          toEmail: transfer.action.targetEmail,
          otp: transfer.sourceOtp,
          confirmUrl: sourceConfirmUrl,
        }).catch(() => ({ sent: false, reason: 'SMTP_SEND_FAILED' as const })),
        sendPrimaryTransferNoticeViaGmail({
          to: transfer.action.targetEmail,
          role: 'recipient',
          fromEmail: transfer.action.fromEmail,
          toEmail: transfer.action.targetEmail,
          otp: transfer.targetOtp,
          confirmUrl: targetConfirmUrl,
        }).catch(() => ({ sent: false, reason: 'SMTP_SEND_FAILED' as const })),
      ]);

      if (!senderMail.sent || !targetMail.sent) {
        await cancelPendingAdminActionInDb({
          actionId: transfer.action.id,
          actorUserId: session.user.id,
          actorEmail: session.user.email,
          actorIsPrimary: true,
        }).catch(() => {});
        sendJson(res, 502, {
          ok: false,
          error:
            senderMail.reason === 'GMAIL_NOT_CONFIGURED' || targetMail.reason === 'GMAIL_NOT_CONFIGURED'
              ? 'Chưa cấu hình GMAIL_USER / GMAIL_APP_PASSWORD để gửi email xác nhận cho cả 2 phía.'
              : 'Không thể gửi đủ cả 2 email xác nhận qua Gmail SMTP. Giao dịch đã được hoàn tác.',
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        action: transfer.action,
        sentTo: [transfer.action.fromEmail, transfer.action.targetEmail],
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể khởi tạo chuyển quyền Admin chính';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'toggle-verify-user' && req.method === 'POST') {
    if (!hasAdminPermission(access, 'manage_users')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền xác minh người dùng.' });
      return;
    }
    const body = await readJsonBody<{ userId?: string; verified?: boolean }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    const userId = String(body?.userId || '').trim();
    if (!userId) {
      sendJson(res, 400, { ok: false, error: 'Missing target userId' });
      return;
    }
    try {
      const result = await adminToggleVerifyUserInDb(userId, Boolean(body?.verified), {
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
        actorIsPrimary: access.isPrimaryAdmin,
        actorPermissions: access.permissions,
      });
      if (!result.updated) {
        sendJson(res, 404, { ok: false, error: 'User not found' });
        return;
      }
      sendJson(res, 200, { ok: true, userId, emailVerified: result.emailVerified });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể cập nhật trạng thái xác minh';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'revoke-sessions' && req.method === 'POST') {
    if (!hasAdminPermission(access, 'manage_users')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền thu hồi phiên.' });
      return;
    }
    const body = await readJsonBody<{ userId?: string }>(req, 64 * 1024, res);
    if (res.writableEnded) return;
    const userId = String(body?.userId || '').trim();
    if (!userId) {
      sendJson(res, 400, { ok: false, error: 'Missing target userId' });
      return;
    }
    try {
      const result = await adminRevokeUserSessionsInDb(userId, {
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
        actorIsPrimary: access.isPrimaryAdmin,
        actorPermissions: access.permissions,
      });
      sendJson(res, 200, { ok: true, userId, revokedCount: result.revokedCount });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể thu hồi phiên đăng nhập';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'delete-project' && (req.method === 'DELETE' || req.method === 'POST')) {
    if (!hasAdminPermission(access, 'manage_projects')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền quản lý dự án.' });
      return;
    }
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const qProjId = typeof req.query?.projectId === 'string' ? req.query.projectId : '';
    let projectId = (qProjId || urlObj.searchParams.get('projectId') || '').trim();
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
    if (!hasAdminPermission(access, 'reset_passwords')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền đặt lại mật khẩu.' });
      return;
    }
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
    try {
      const hashed = await hashPasswordForAuth(newPassword);
      const result = await adminResetUserPasswordInDb(userId, hashed, {
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
        actorIsPrimary: access.isPrimaryAdmin,
        actorPermissions: access.permissions,
        preserveSessionToken: userId === session.user.id ? session.session.token : undefined,
      });
      if (!result.updated) {
        sendJson(res, 404, { ok: false, error: 'User not found' });
        return;
      }
      sendJson(res, 200, { ok: true, userId });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể đặt lại mật khẩu';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'delete-user' && (req.method === 'DELETE' || req.method === 'POST')) {
    if (!hasAdminPermission(access, 'delete_users')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền xóa tài khoản.' });
      return;
    }
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const qUserId = typeof req.query?.userId === 'string' ? req.query.userId : '';
    let userId = (qUserId || urlObj.searchParams.get('userId') || '').trim();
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
    try {
      const result = await adminDeleteUserInDb(userId, {
        defaultOwnerEmail: ADMIN_OWNER_EMAIL,
        actorIsPrimary: access.isPrimaryAdmin,
        actorPermissions: access.permissions,
      });
      if (!result.deleted) {
        sendJson(res, 404, { ok: false, error: 'User not found' });
        return;
      }
      sendJson(res, 200, { ok: true, userId });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể xóa tài khoản';
      sendJson(res, msg.startsWith('Forbidden:') ? 403 : 400, { ok: false, error: msg });
    }
    return;
  }

  if (cleanAction === 'purge-stale-projects' && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!hasAdminPermission(access, 'manage_projects')) {
      sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền dọn dẹp dự án.' });
      return;
    }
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
      const access = await resolveAdminAccessForSession(session.user.id, session.user.email);
      const isAdmin = access.isAdmin;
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
      const access = await resolveAdminAccessForSession(session.user.id, session.user.email);
      if (!hasAdminPermission(access, 'delete_users')) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền xóa tài khoản workspace.' });
        return;
      }
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const qWsId = typeof req.query?.workspaceId === 'string' ? req.query.workspaceId : '';
      const wsId = (qWsId || urlObj.searchParams.get('workspaceId') || '').trim();
      const qPurge = typeof req.query?.purgeProjects === 'string' ? req.query.purgeProjects : '';
      const purgeProjects =
        qPurge === '1' ||
        qPurge === 'true' ||
        urlObj.searchParams.get('purgeProjects') === '1';
      if (purgeProjects && !hasAdminPermission(access, 'manage_projects')) {
        sendJson(res, 403, { ok: false, error: 'Forbidden: Bạn chưa được cấp quyền xóa kèm dự án.' });
        return;
      }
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
    const qOverview = typeof req.query?.overview === 'string' ? req.query.overview : '';
    const wantsOverview =
      qOverview === '1' ||
      qOverview === 'true' ||
      urlObj.searchParams.get('overview') === '1' ||
      urlObj.searchParams.get('overview') === 'true';

    const status = await getPostgresStatus();
    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.end();
      return;
    }

    const session = await resolveAuthSessionFromRequest(req, reqOrigin).catch(() => null);
    const access = session?.user?.id
      ? await resolveAdminAccessForSession(session.user.id, session.user.email).catch(() => null)
      : null;
    const isAdmin = Boolean(access?.isAdmin);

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
