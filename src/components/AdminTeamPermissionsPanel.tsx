import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Crown,
  KeyRound,
  Loader2,
  Lock,
  MailCheck,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  adminAppointCoAdmin,
  adminInitiatePrimaryTransfer,
  adminRevokeCoAdmin,
  adminUpdateCoAdminPermissions,
  cancelPendingAdminAction,
  confirmPrimaryTransferOtp,
  verifyCoAdminOtp,
  type AdminAccessInfo,
  type AdminPermissionKey,
  type AdminRoleItem,
  type AdminUserItem,
  type PendingAdminActionItem,
} from '../utils/projectDatabase';
import type { StudioAuthUser } from '../lib/authClient';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

export interface AdminPermissionMetaItem {
  key: AdminPermissionKey;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
}

export const ADMIN_PERMISSION_META: AdminPermissionMetaItem[] = [
  {
    key: 'view_users',
    labelVi: 'Xem người dùng',
    labelEn: 'View Users',
    descVi: 'Xem danh sách tài khoản, trạng thái xác thực và thống kê',
    descEn: 'View accounts, verification state, and overview stats',
  },
  {
    key: 'manage_users',
    labelVi: 'Xác minh & Thu hồi phiên',
    labelEn: 'Verify & Sessions',
    descVi: 'Xác minh email người dùng thường & đăng xuất thiết bị từ xa',
    descEn: 'Verify regular user emails & revoke active sessions',
  },
  {
    key: 'reset_passwords',
    labelVi: 'Đặt lại mật khẩu',
    labelEn: 'Reset Passwords',
    descVi: 'Cấp lại mật khẩu cho người dùng thường (cấm trên Admin chính)',
    descEn: 'Reset passwords for non-primary accounts',
  },
  {
    key: 'delete_users',
    labelVi: 'Xóa tài khoản thường',
    labelEn: 'Delete Users',
    descVi: 'Xóa tài khoản người dùng thường (tuyệt đối không thể xóa Admin chính)',
    descEn: 'Delete non-primary users (Primary Admin is locked)',
  },
  {
    key: 'manage_projects',
    labelVi: 'Quản lý dự án Cloud',
    labelEn: 'Manage Projects',
    descVi: 'Xem, kiểm tra, xóa dự án và dọn dẹp dự án rỗng trên Neon DB',
    descEn: 'Inspect, delete, and purge cloud projects',
  },
  {
    key: 'view_system',
    labelVi: 'Hệ thống & Nhật ký',
    labelEn: 'System & Logs',
    descVi: 'Xem nhật ký thao tác, dung lượng Neon DB và biến môi trường',
    descEn: 'View audit logs, Neon storage, and runtime health',
  },
  {
    key: 'appoint_admins',
    labelVi: 'Bổ nhiệm Co-Admin',
    labelEn: 'Appoint Co-Admins',
    descVi: 'Bổ nhiệm/gỡ Co-Admin trong phạm vi quyền mà bạn đang sở hữu',
    descEn: 'Delegate permissions you hold to new Co-Admins',
  },
];

export function getAdminPermissionLabel(key: AdminPermissionKey, isEn: boolean): string {
  const item = ADMIN_PERMISSION_META.find((m) => m.key === key);
  return item ? (isEn ? item.labelEn : item.labelVi) : key;
}

export interface AdminTeamPermissionsPanelProps {
  themeMode: StudioThemeMode;
  language: AppLanguage;
  currentUser: StudioAuthUser;
  access: AdminAccessInfo;
  adminRoles: AdminRoleItem[];
  pendingActions: PendingAdminActionItem[];
  suggestedUsers?: AdminUserItem[];
  initialUrlAction?: {
    acceptInvite?: string;
    confirmTransfer?: string;
    side?: 'source' | 'target';
    otp?: string;
  } | null;
  onRefresh: () => Promise<void> | void;
  onToast?: (msg: string) => void;
}

export const AdminTeamPermissionsPanel: React.FC<AdminTeamPermissionsPanelProps> = ({
  themeMode,
  language,
  currentUser,
  access,
  adminRoles,
  pendingActions,
  suggestedUsers = [],
  initialUrlAction = null,
  onRefresh,
  onToast,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const canAppoint = access.isPrimaryAdmin || access.permissions.includes('appoint_admins');

  // Appoint Co-Admin state
  const [targetEmail, setTargetEmail] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<AdminPermissionKey[]>([
    'view_users',
    'manage_projects',
  ]);
  const [appointBusy, setAppointBusy] = useState(false);

  // OTP Verification inputs mapped by action id
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [verifyBusyId, setVerifyBusyId] = useState<string | null>(null);
  const [cancelBusyId, setCancelBusyId] = useState<string | null>(null);

  // Edit Co-Admin permissions modal/inline state
  const [editingRole, setEditingRole] = useState<AdminRoleItem | null>(null);
  const [editingPerms, setEditingPerms] = useState<AdminPermissionKey[]>([]);
  const [editBusy, setEditBusy] = useState(false);
  const [revokeBusyId, setRevokeBusyId] = useState<string | null>(null);

  // Primary Ownership Transfer state
  const [transferEmail, setTransferEmail] = useState('');
  const [keepOldAsCoAdmin, setKeepOldAsCoAdmin] = useState(true);
  const [transferBusy, setTransferBusy] = useState(false);
  const [sourceTransferOtp, setSourceTransferOtp] = useState('');
  const [targetTransferOtp, setTargetTransferOtp] = useState('');
  const [transferConfirmBusy, setTransferConfirmBusy] = useState(false);

  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelNotice, setPanelNotice] = useState<string | null>(null);

  // Sync URL OTP parameters if opened via email CTA
  useEffect(() => {
    if (!initialUrlAction?.otp) return;
    if (initialUrlAction.acceptInvite) {
      setOtpInputs((prev) => ({
        ...prev,
        [initialUrlAction.acceptInvite!]: initialUrlAction.otp!,
      }));
    }
    if (initialUrlAction.confirmTransfer) {
      if (initialUrlAction.side === 'source') {
        setSourceTransferOtp(initialUrlAction.otp);
      } else if (initialUrlAction.side === 'target') {
        setTargetTransferOtp(initialUrlAction.otp);
      }
    }
  }, [initialUrlAction?.acceptInvite, initialUrlAction?.confirmTransfer, initialUrlAction?.side, initialUrlAction?.otp]);

  const cardCls = isLight
    ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
    : 'bg-[#13151E] border-[#252836] text-white';
  const subCardCls = isLight
    ? 'bg-[#F8FAFC] border-[#E2E8F0]'
    : 'bg-[#0E1017] border-[#222534]';
  const inputCls = isLight
    ? 'bg-white border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#00CAE0]'
    : 'bg-[#0E1017] border-[#2B2F3D] text-white placeholder:text-[#64748B] focus:border-[#00CAE0]';
  const mutedCls = isLight ? 'text-[#64748B]' : 'text-[#94A3B8]';

  const pendingInvites = pendingActions.filter((a) => a.actionType === 'co_admin_invite');
  const pendingTransfer = pendingActions.find((a) => a.actionType === 'primary_transfer') || null;

  const togglePermInList = (
    list: AdminPermissionKey[],
    perm: AdminPermissionKey,
    setter: (next: AdminPermissionKey[]) => void
  ) => {
    if (!access.isPrimaryAdmin && !access.permissions.includes(perm)) return;
    if (list.includes(perm)) {
      setter(list.filter((p) => p !== perm));
    } else {
      setter([...list, perm]);
    }
  };

  const handleAppointSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    setPanelNotice(null);
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setPanelError(isEn ? 'Please enter the target account email.' : 'Vui lòng nhập email tài khoản cần bổ nhiệm.');
      return;
    }
    const allowedSelection = access.isPrimaryAdmin
      ? selectedPerms
      : selectedPerms.filter((p) => access.permissions.includes(p));
    if (allowedSelection.length === 0) {
      setPanelError(isEn ? 'Select at least 1 allowed permission.' : 'Vui lòng chọn ít nhất 1 quyền hợp lệ.');
      return;
    }
    setAppointBusy(true);
    try {
      const res = await adminAppointCoAdmin({
        targetEmail: cleanEmail,
        permissions: allowedSelection,
      });
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Failed to send appointment OTP.' : 'Không thể gửi mã OTP bổ nhiệm.'));
        return;
      }
      const msg = isEn
        ? `6-digit verification OTP sent to ${res.emailSentTo}.`
        : `Đã gửi mã OTP 6 chữ số tới hộp thư ${res.emailSentTo} để xác thực kích hoạt Admin.`;
      setPanelNotice(msg);
      onToast?.(msg);
      setTargetEmail('');
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Failed to send appointment OTP.' : 'Không thể gửi mã OTP bổ nhiệm.'));
    } finally {
      setAppointBusy(false);
    }
  };

  const handleVerifyInviteOtp = async (actionId: string) => {
    const code = (otpInputs[actionId] || '').replace(/\D/g, '').slice(0, 6);
    setPanelError(null);
    setPanelNotice(null);
    if (code.length !== 6) {
      setPanelError(isEn ? 'Enter the exact 6-digit OTP.' : 'Vui lòng nhập đủ 6 chữ số OTP từ email.');
      return;
    }
    setVerifyBusyId(actionId);
    try {
      const res = await verifyCoAdminOtp({ actionId, otp: code });
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Invalid OTP code.' : 'Mã OTP xác thực không chính xác.'));
        return;
      }
      const msg = isEn
        ? `Activated Co-Admin role for ${res.role?.email || 'account'}.`
        : `Đã kích hoạt thành công quyền Co-Admin cho ${res.role?.email || 'tài khoản'}!`;
      setPanelNotice(msg);
      onToast?.(msg);
      setOtpInputs((prev) => {
        const next = { ...prev };
        delete next[actionId];
        return next;
      });
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Invalid OTP code.' : 'Mã OTP xác thực không chính xác.'));
    } finally {
      setVerifyBusyId(null);
    }
  };

  const handleSaveEditedPermissions = async () => {
    if (!editingRole) return;
    setEditBusy(true);
    setPanelError(null);
    const scopedPerms = access.isPrimaryAdmin
      ? editingPerms
      : editingPerms.filter((p) => access.permissions.includes(p));
    try {
      const res = await adminUpdateCoAdminPermissions({
        targetUserId: editingRole.userId,
        permissions: scopedPerms,
      });
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Could not update permissions.' : 'Không thể cập nhật quyền Co-Admin.'));
        return;
      }
      onToast?.(isEn ? `Updated permissions for ${editingRole.email}` : `Đã cập nhật quyền cho ${editingRole.email}`);
      setEditingRole(null);
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Could not update permissions.' : 'Không thể cập nhật quyền Co-Admin.'));
    } finally {
      setEditBusy(false);
    }
  };

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const handleRevokeRole = async (roleItem: AdminRoleItem) => {
    if (roleItem.role === 'primary') return;
    setRevokeBusyId(roleItem.userId);
    setConfirmRevokeId(null);
    setPanelError(null);
    try {
      const res = await adminRevokeCoAdmin(roleItem.userId);
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Could not revoke admin role.' : 'Không thể gỡ quyền Admin.'));
        return;
      }
      onToast?.(isEn ? `Revoked Co-Admin role from ${roleItem.email}` : `Đã gỡ quyền Co-Admin khỏi ${roleItem.email}`);
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Could not revoke admin role.' : 'Không thể gỡ quyền Admin.'));
    } finally {
      setRevokeBusyId(null);
    }
  };

  const handleInitiateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    setPanelNotice(null);
    const cleanEmail = transferEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setPanelError(isEn ? 'Enter the recipient account email.' : 'Vui lòng nhập email tài khoản nhận quyền Admin chính.');
      return;
    }
    setTransferBusy(true);
    try {
      const res = await adminInitiatePrimaryTransfer({
        targetEmail: cleanEmail,
        keepOldAsCoAdmin,
      });
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Could not start transfer.' : 'Không thể khởi tạo yêu cầu chuyển quyền.'));
        return;
      }
      const msg = isEn
        ? `Confirmation emails sent to both ${currentUser.email} and ${cleanEmail}.`
        : `TDOCUT Studio đã gửi email xác nhận riêng tới CẢ HAI hộp thư: ${currentUser.email} và ${cleanEmail}.`;
      setPanelNotice(msg);
      onToast?.(msg);
      setTransferEmail('');
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Could not start transfer.' : 'Không thể khởi tạo yêu cầu chuyển quyền.'));
    } finally {
      setTransferBusy(false);
    }
  };

  const handleConfirmTransferSide = async (side: 'source' | 'target' | 'both') => {
    if (!pendingTransfer) return;
    setPanelError(null);
    setPanelNotice(null);
    const srcOtp = sourceTransferOtp.replace(/\D/g, '').slice(0, 6);
    const tgtOtp = targetTransferOtp.replace(/\D/g, '').slice(0, 6);
    if ((side === 'source' || side === 'both') && srcOtp.length !== 6) {
      setPanelError(isEn ? 'Enter the exact 6-digit source OTP.' : 'Vui lòng nhập đủ 6 chữ số OTP phía nguồn.');
      return;
    }
    if ((side === 'target' || side === 'both') && tgtOtp.length !== 6) {
      setPanelError(isEn ? 'Enter the exact 6-digit recipient OTP.' : 'Vui lòng nhập đủ 6 chữ số OTP phía nhận.');
      return;
    }
    setTransferConfirmBusy(true);
    try {
      const res = await confirmPrimaryTransferOtp({
        actionId: pendingTransfer.id,
        side,
        sourceOtp: srcOtp,
        targetOtp: tgtOtp,
        otp: side === 'source' ? srcOtp : tgtOtp,
      });
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Confirmation failed.' : 'Xác nhận mã chuyển quyền thất bại.'));
        return;
      }
      if (res.completed) {
        const doneMsg = isEn
          ? `Primary Admin ownership transferred to ${res.newOwnerEmail}!`
          : `Chuyển quyền Quản trị viên chính sang ${res.newOwnerEmail} đã hoàn tất!`;
        setPanelNotice(doneMsg);
        onToast?.(doneMsg);
        setSourceTransferOtp('');
        setTargetTransferOtp('');
      } else {
        const stepMsg = isEn
          ? 'Your email confirmation succeeded. Waiting for the other party to confirm.'
          : 'Đã xác nhận thành công phía email này! Đang chờ phía email còn lại xác nhận.';
        setPanelNotice(stepMsg);
        onToast?.(stepMsg);
      }
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Confirmation failed.' : 'Xác nhận mã chuyển quyền thất bại.'));
    } finally {
      setTransferConfirmBusy(false);
    }
  };

  const handleCancelPending = async (actionId: string) => {
    if (cancelBusyId) return;
    setCancelBusyId(actionId);
    setPanelError(null);
    try {
      const res = await cancelPendingAdminAction(actionId);
      if (!res.ok) {
        setPanelError(res.error || (isEn ? 'Could not cancel request.' : 'Không thể hủy yêu cầu.'));
        return;
      }
      onToast?.(isEn ? 'Pending request cancelled.' : 'Đã hủy yêu cầu đang chờ.');
      await onRefresh();
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : (isEn ? 'Could not cancel request.' : 'Không thể hủy yêu cầu.'));
    } finally {
      setCancelBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {panelError && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
            isLight ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{panelError}</span>
          <button type="button" onClick={() => setPanelError(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {panelNotice && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
            isLight
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{panelNotice}</span>
          <button type="button" onClick={() => setPanelNotice(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Card 1: Current Admin Team & Protection Rules */}
      <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00CAE0]" />
              {isEn ? 'Admin Team & Role Protection' : 'Đội ngũ Quản trị viên & Cơ chế bảo vệ'}
            </h3>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              {isEn
                ? 'Primary Admin is strictly protected — Co-Admins can only operate within delegated permissions.'
                : 'Tài khoản Admin chính được khóa bảo vệ tuyệt đối — Quản trị viên phụ chỉ dùng được đúng các quyền được ủy nhiệm.'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
              access.isPrimaryAdmin
                ? isLight
                  ? 'bg-[#ECFEFF] text-[#0E7490] border border-[#00CAE0]/40'
                  : 'bg-[#00CAE0]/15 text-[#00CAE0] border border-[#00CAE0]/30'
                : isLight
                ? 'bg-amber-50 text-amber-800 border border-amber-300'
                : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
            }`}
          >
            {access.isPrimaryAdmin ? <Crown className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
            {access.isPrimaryAdmin
              ? isEn
                ? 'Your Role: Primary Admin'
                : 'Vai trò của bạn: Admin chính'
              : isEn
              ? `Your Role: Co-Admin (${access.permissions.length} perms)`
              : `Vai trò của bạn: Co-Admin (${access.permissions.length} quyền)`}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {adminRoles.map((roleItem) => {
            const isPrimary = roleItem.role === 'primary';
            const isSelf = roleItem.email.toLowerCase() === currentUser.email.toLowerCase();
            return (
              <div key={roleItem.userId} className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${subCardCls}`}>
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold truncate">{roleItem.name}</span>
                        {isPrimary ? (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#00CAE0]/30 ${
                            isLight ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#00CAE0]/15 text-[#00CAE0]'
                          }`}>
                            <Crown className="w-3 h-3" />
                            {isEn ? 'Primary Owner' : 'Admin chính'}
                          </span>
                        ) : (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 border border-emerald-500/30 ${
                            isLight ? 'text-emerald-700' : 'text-emerald-400'
                          }`}>
                            Co-Admin
                          </span>
                        )}
                        {isSelf && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${isLight ? 'bg-slate-200 text-slate-700' : 'bg-[#222634] text-slate-300'}`}>
                            {isEn ? 'You' : 'Bạn'}
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] truncate mt-0.5 ${mutedCls}`}>{roleItem.email}</div>
                    </div>
                    {isPrimary && (
                      <span
                        title={isEn ? 'Protected Primary Account' : 'Tài khoản gốc được bảo vệ — không thể xóa bởi bất kỳ Co-Admin nào'}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium bg-emerald-500/10 shrink-0 ${
                          isLight ? 'text-emerald-700' : 'text-emerald-400'
                        }`}
                      >
                        <Lock className="w-3 h-3" />
                        {isEn ? 'Locked' : 'Bảo vệ'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {isPrimary ? (
                      <span className={`text-[11px] ${mutedCls}`}>
                        {isEn ? 'Full system & ownership permissions enabled' : 'Toàn quyền hệ thống, bổ nhiệm & chuyển quyền sở hữu'}
                      </span>
                    ) : (
                      roleItem.permissions.map((perm) => (
                        <span
                          key={perm}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                            isLight
                              ? 'bg-white border-[#CBD5E1] text-[#334155]'
                              : 'bg-[#171A24] border-[#2C3142] text-[#CBD5E1]'
                          }`}
                        >
                          {getAdminPermissionLabel(perm, isEn)}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                {!isPrimary && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-dashed border-current/10">
                    <span className={`text-[10.5px] truncate ${mutedCls}`}>
                      {roleItem.appointedByEmail
                        ? `${isEn ? 'By' : 'Bởi'}: ${roleItem.appointedByEmail}`
                        : isEn
                        ? 'Appointed Co-Admin'
                        : 'Đã xác thực OTP'}
                    </span>
                    {canAppoint && (access.isPrimaryAdmin || !isSelf) && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRole(roleItem);
                            setEditingPerms(
                              access.isPrimaryAdmin
                                ? [...roleItem.permissions]
                                : roleItem.permissions.filter((p) => access.permissions.includes(p))
                            );
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                            isLight
                              ? 'bg-white border-[#CBD5E1] hover:border-[#00CAE0] text-[#0F172A]'
                              : 'bg-[#171A24] border-[#2D3244] hover:border-[#00CAE0] text-white'
                          }`}
                        >
                          {isEn ? 'Edit Perms' : 'Sửa quyền'}
                        </button>
                        {confirmRevokeId === roleItem.userId ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={revokeBusyId === roleItem.userId}
                              onClick={() => handleRevokeRole(roleItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50"
                            >
                              {revokeBusyId === roleItem.userId ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                              {isEn ? 'Confirm Revoke' : 'Xác nhận gỡ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(null)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                isLight ? 'border-[#CBD5E1] text-[#475569]' : 'border-[#2D3244] text-[#9CA3AF]'
                              }`}
                            >
                              {isEn ? 'Cancel' : 'Hủy'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={revokeBusyId === roleItem.userId}
                            onClick={() => setConfirmRevokeId(roleItem.userId)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer disabled:opacity-50 ${
                              isLight ? 'text-rose-700' : 'text-rose-400'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            {isEn ? 'Revoke' : 'Gỡ quyền'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Inline Edit Permissions Panel */}
      {editingRole && (
        <div className={`rounded-2xl border-2 border-[#00CAE0]/50 p-4 sm:p-5 space-y-4 ${cardCls}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#00CAE0]" />
                {isEn ? `Adjust Co-Admin Permissions: ${editingRole.email}` : `Điều chỉnh quyền Co-Admin: ${editingRole.email}`}
              </h4>
              <p className={`text-xs mt-0.5 ${mutedCls}`}>
                {isEn
                  ? 'You can only assign permissions that your own account holds.'
                  : 'Chỉ cấp được tối đa trong phạm vi quyền bạn đang nắm giữ.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingRole(null)}
              className={`p-1.5 rounded-lg border cursor-pointer ${isLight ? 'border-[#CBD5E1] hover:bg-slate-100' : 'border-[#2D3244] hover:bg-[#1E2230]'}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ADMIN_PERMISSION_META.map((item) => {
              const allowed = access.isPrimaryAdmin || access.permissions.includes(item.key);
              const checked = editingPerms.includes(item.key);
              return (
                <label
                  key={item.key}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition-colors ${
                    !allowed
                      ? 'opacity-45 cursor-not-allowed'
                      : checked
                      ? 'border-[#00CAE0] bg-[#00CAE0]/10 cursor-pointer'
                      : `${subCardCls} cursor-pointer`
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!allowed}
                    checked={checked}
                    onChange={() => togglePermInList(editingPerms, item.key, setEditingPerms)}
                    className="mt-0.5 accent-[#00CAE0]"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold">{isEn ? item.labelEn : item.labelVi}</div>
                    <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedCls}`}>
                      {isEn ? item.descEn : item.descVi}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingRole(null)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${isLight ? 'border-[#CBD5E1]' : 'border-[#2D3244]'}`}
            >
              {isEn ? 'Cancel' : 'Đóng'}
            </button>
            <button
              type="button"
              disabled={editBusy || editingPerms.length === 0}
              onClick={handleSaveEditedPermissions}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50"
            >
              {editBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isEn ? 'Save Permissions' : 'Lưu phân quyền'}
            </button>
          </div>
        </div>
      )}

      {/* Card 2: Appoint Co-Admin + 6-digit Email OTP */}
      {canAppoint && (
        <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#00CAE0]" />
              {isEn ? 'Appoint Co-Admin (Email 6-Digit OTP)' : 'Bổ nhiệm Quản trị viên phụ (Xác thực OTP Email)'}
            </h3>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              {isEn
                ? 'TDOCUT Studio sends a 6-digit OTP to the appointed account email before activating Admin access.'
                : 'Hệ thống sẽ gửi mã OTP 6 chữ số về email của tài khoản mới được cấp quyền để xác thực trước khi mở quyền Admin.'}
            </p>
          </div>

          <form onSubmit={handleAppointSubmit} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1">
                <input
                  type="email"
                  list="tdocut-admin-user-emails"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  placeholder={isEn ? 'Registered user email (e.g. staff@gmail.com)' : 'Nhập email tài khoản đã đăng ký TDOCUT...'}
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs outline-none ${inputCls}`}
                />
                {suggestedUsers.length > 0 && (
                  <datalist id="tdocut-admin-user-emails">
                    {suggestedUsers
                      .filter((u) => u.email.toLowerCase() !== access.ownerEmail.toLowerCase())
                      .map((u) => (
                        <option key={u.id} value={u.email}>
                          {u.name}
                        </option>
                      ))}
                  </datalist>
                )}
              </div>
              <button
                type="submit"
                disabled={appointBusy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50 shrink-0"
              >
                {appointBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MailCheck className="w-3.5 h-3.5" />}
                {isEn ? 'Send 6-Digit OTP' : 'Gửi mã OTP bổ nhiệm'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ADMIN_PERMISSION_META.map((item) => {
                const allowed = access.isPrimaryAdmin || access.permissions.includes(item.key);
                const checked = allowed && selectedPerms.includes(item.key);
                return (
                  <label
                    key={item.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition-colors ${
                      !allowed
                        ? 'opacity-45 cursor-not-allowed'
                        : checked
                        ? 'border-[#00CAE0] bg-[#00CAE0]/10 cursor-pointer'
                        : `${subCardCls} cursor-pointer`
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!allowed}
                      checked={checked}
                      onChange={() => togglePermInList(selectedPerms, item.key, setSelectedPerms)}
                      className="mt-0.5 accent-[#00CAE0]"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold flex items-center gap-1.5">
                        <span>{isEn ? item.labelEn : item.labelVi}</span>
                        {!allowed && <Lock className="w-3 h-3 text-amber-400" />}
                      </div>
                      <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedCls}`}>
                        {isEn ? item.descEn : item.descVi}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </form>

          {pendingInvites.length > 0 && (
            <div className={`pt-3 border-t space-y-2.5 ${isLight ? 'border-[#E2E8F0]' : 'border-[#252836]'}`}>
              <div className="text-xs font-bold flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#00CAE0]" />
                {isEn ? `Pending Co-Admin OTP Activations (${pendingInvites.length})` : `Lời mời Admin đang chờ xác thực OTP (${pendingInvites.length})`}
              </div>
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className={`rounded-xl border p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${subCardCls}`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-bold truncate">
                      {inv.targetName ? `${inv.targetName} · ` : ''}
                      <span className={isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'}>{inv.targetEmail}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {inv.permissions.map((perm) => (
                        <span
                          key={perm}
                          className={`px-1.5 py-0.5 rounded text-[10px] ${isLight ? 'bg-slate-200 text-slate-700' : 'bg-[#1A1D29] text-slate-300'}`}
                        >
                          {getAdminPermissionLabel(perm, isEn)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpInputs[inv.id] || ''}
                      onChange={(e) =>
                        setOtpInputs((prev) => ({
                          ...prev,
                          [inv.id]: e.target.value.replace(/\D/g, '').slice(0, 6),
                        }))
                      }
                      placeholder="OTP 6 số"
                      className={`w-28 px-2.5 py-1.5 rounded-lg border text-center font-mono text-xs tracking-widest outline-none ${inputCls}`}
                    />
                    <button
                      type="button"
                      disabled={verifyBusyId === inv.id}
                      onClick={() => handleVerifyInviteOtp(inv.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50"
                    >
                      {verifyBusyId === inv.id && <Loader2 className="w-3 h-3 animate-spin" />}
                      {isEn ? 'Verify OTP' : 'Xác thực'}
                    </button>
                    <button
                      type="button"
                      disabled={cancelBusyId === inv.id}
                      onClick={() => handleCancelPending(inv.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-rose-500/10 cursor-pointer disabled:opacity-50 ${
                        isLight ? 'text-rose-700' : 'text-rose-400'
                      }`}
                    >
                      {cancelBusyId === inv.id ? '...' : isEn ? 'Cancel' : 'Hủy'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Card 3: Primary Admin Ownership Transfer (Dual Email Confirmation) */}
      {(access.isPrimaryAdmin || pendingTransfer) && (
        <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardCls}`}>
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-[#00CAE0]" />
              {isEn ? 'Transfer Primary Admin Ownership (Dual Email Confirmation)' : 'Chuyển quyền Quản trị viên chính (Xác thực 2 Email TDOCUT Studio)'}
            </h3>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              {isEn
                ? 'Requires independent email OTP confirmations from BOTH the current Primary Admin email and the new recipient email.'
                : 'Để đảm bảo an toàn, TDOCUT Studio sẽ gửi mail xác nhận riêng tới CẢ HAI bên (email muốn đổi đi và email muốn nhận quyền). Chỉ khi cả 2 xác nhận mới hoàn tất chuyển quyền.'}
            </p>
          </div>

          {!pendingTransfer && access.isPrimaryAdmin ? (
            <form onSubmit={handleInitiateTransfer} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="email"
                  list="tdocut-admin-user-emails"
                  value={transferEmail}
                  onChange={(e) => setTransferEmail(e.target.value)}
                  placeholder={isEn ? 'New Primary Owner email...' : 'Nhập email tài khoản nhận quyền Admin chính...'}
                  className={`flex-1 px-3.5 py-2 rounded-xl border text-xs outline-none ${inputCls}`}
                />
                <button
                  type="submit"
                  disabled={transferBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {transferBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                  {isEn ? 'Send Both Confirmation Emails' : 'Gửi mail xác nhận 2 bên'}
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keepOldAsCoAdmin}
                  onChange={(e) => setKeepOldAsCoAdmin(e.target.checked)}
                  className="accent-[#00CAE0]"
                />
                <span className={mutedCls}>
                  {isEn
                    ? 'Keep current account as Co-Admin after transfer completes'
                    : 'Giữ lại tài khoản cũ làm Co-Admin sau khi chuyển giao hoàn tất'}
                </span>
              </label>
            </form>
          ) : pendingTransfer ? (
            <div className={`rounded-xl border p-4 space-y-4 ${subCardCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold">
                  {pendingTransfer.fromEmail} <span className="text-[#00CAE0] mx-1">→</span> {pendingTransfer.targetEmail}
                </div>
                <button
                  type="button"
                  disabled={cancelBusyId === pendingTransfer.id}
                  onClick={() => handleCancelPending(pendingTransfer.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-500/25 cursor-pointer disabled:opacity-50 ${
                    isLight ? 'text-rose-700' : 'text-rose-400'
                  }`}
                >
                  {cancelBusyId === pendingTransfer.id ? '...' : isEn ? 'Cancel Transfer' : 'Hủy giao dịch chuyển quyền'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Source Confirmation */}
                <div className={`rounded-xl border p-3 space-y-2 ${cardCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">
                      1. {isEn ? 'Current Admin Email' : 'Email Admin hiện tại'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        pendingTransfer.sourceConfirmed
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-emerald-500/15 text-emerald-400'
                          : isLight
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {pendingTransfer.sourceConfirmed
                        ? isEn
                          ? 'Confirmed'
                          : 'Đã xác nhận'
                        : isEn
                        ? 'Waiting'
                        : 'Chờ xác nhận'}
                    </span>
                  </div>
                  <div className={`text-[11px] truncate ${mutedCls}`}>{pendingTransfer.fromEmail}</div>
                  {!pendingTransfer.sourceConfirmed &&
                    currentUser.email.toLowerCase() === pendingTransfer.fromEmail.toLowerCase() && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={sourceTransferOtp}
                          onChange={(e) => setSourceTransferOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="Mã 6 số (Nguồn)"
                          className={`flex-1 px-2.5 py-1.5 rounded-lg border text-center font-mono text-xs tracking-widest outline-none ${inputCls}`}
                        />
                        <button
                          type="button"
                          disabled={transferConfirmBusy}
                          onClick={() => handleConfirmTransferSide('source')}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50"
                        >
                          {isEn ? 'Confirm' : 'Xác nhận'}
                        </button>
                      </div>
                    )}
                </div>

                {/* Target Confirmation */}
                <div className={`rounded-xl border p-3 space-y-2 ${cardCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold">
                      2. {isEn ? 'Recipient Email' : 'Email nhận quyền mới'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        pendingTransfer.targetConfirmed
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-emerald-500/15 text-emerald-400'
                          : isLight
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {pendingTransfer.targetConfirmed
                        ? isEn
                          ? 'Confirmed'
                          : 'Đã xác nhận'
                        : isEn
                        ? 'Waiting'
                        : 'Chờ xác nhận'}
                    </span>
                  </div>
                  <div className={`text-[11px] truncate ${mutedCls}`}>{pendingTransfer.targetEmail}</div>
                  {!pendingTransfer.targetConfirmed && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={targetTransferOtp}
                        onChange={(e) => setTargetTransferOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Mã 6 số (Đích)"
                        className={`flex-1 px-2.5 py-1.5 rounded-lg border text-center font-mono text-xs tracking-widest outline-none ${inputCls}`}
                      />
                      {currentUser.email.toLowerCase() === pendingTransfer.targetEmail.toLowerCase() && (
                        <button
                          type="button"
                          disabled={transferConfirmBusy}
                          onClick={() => handleConfirmTransferSide('target')}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50"
                        >
                          {isEn ? 'Confirm' : 'Xác nhận'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {access.isPrimaryAdmin &&
                (!pendingTransfer.sourceConfirmed || !pendingTransfer.targetConfirmed) &&
                sourceTransferOtp.length === 6 &&
                targetTransferOtp.length === 6 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={transferConfirmBusy}
                      onClick={() => handleConfirmTransferSide('both')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] cursor-pointer disabled:opacity-50"
                    >
                      {transferConfirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      {isEn ? 'Complete Transfer with Both OTPs' : 'Hoàn tất chuyển quyền bằng cả 2 mã OTP'}
                    </button>
                  </div>
                )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
