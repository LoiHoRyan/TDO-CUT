import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Crown,
  Download,
  FolderKanban,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AdminTeamPermissionsPanel,
  type AdminTeamPermissionsPanelProps,
} from './AdminTeamPermissionsPanel';
import {
  adminDeleteProject,
  adminDeleteUser,
  adminPurgeStaleProjects,
  adminResetUserPassword,
  adminRevokeUserSessions,
  adminToggleVerifyUser,
  clearCachedAdminDashboard,
  getFullAdminDashboard,
  readCachedAdminDashboard,
  writeCachedAdminDashboard,
  type AdminAccessInfo,
  type AdminPermissionKey,
  type AdminProjectItem,
  type AdminUserItem,
  type FullAdminDashboardResponse,
} from '../utils/projectDatabase';
import { isAdminAccountEmail } from './AuthViews';
import { getAuthInitials, type StudioAuthUser } from '../lib/authClient';
import { formatHumanDuration, type AppLanguage, type StudioThemeMode } from '../utils/timelineEngine';

interface AdminDashboardViewProps {
  currentUser: StudioAuthUser;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  initialAccess?: AdminAccessInfo | null;
  initialUrlAction?: AdminTeamPermissionsPanelProps['initialUrlAction'];
  onAdminAccessChanged?: () => Promise<void> | void;
  onBackHome: () => void;
  onToast?: (msg: string) => void;
}

type AdminTab = 'users' | 'team' | 'projects' | 'system';
type UserFilter = 'all' | 'admins' | 'google' | 'email' | 'unverified' | 'has_projects';
type UserSort = 'newest' | 'active' | 'projects' | 'storage';
type ProjectFilter = 'all' | 'active' | 'stale';

function formatBytesHuman(bytes: number | undefined): string {
  const b = Math.max(0, Number(bytes || 0));
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatAuditLogDetails(details: unknown, isEn: boolean): string {
  if (!details || typeof details !== 'object') {
    return typeof details === 'string' && details.trim() ? details.trim() : '—';
  }
  const entries = Object.entries(details as Record<string, unknown>).filter(
    ([, val]) => val !== undefined && val !== null && val !== ''
  );
  if (entries.length === 0) return '—';
  return entries
    .slice(0, 6)
    .map(([key, val]) => {
      const label = key
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .trim();
      const renderedVal =
        typeof val === 'boolean'
          ? val
            ? isEn
              ? 'Yes'
              : 'Có'
            : isEn
            ? 'No'
            : 'Không'
          : Array.isArray(val)
          ? val.join(', ')
          : typeof val === 'object'
          ? Object.values(val as Record<string, unknown>).join(', ')
          : String(val);
      return `${label}: ${renderedVal}`;
    })
    .join(' · ');
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  themeMode,
  language,
  initialAccess = null,
  initialUrlAction = null,
  onAdminAccessChanged,
  onBackHome,
  onToast,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';

  const [data, setData] = useState<FullAdminDashboardResponse | null>(() =>
    readCachedAdminDashboard(currentUser.id)
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>(
    initialUrlAction?.acceptInvite || initialUrlAction?.confirmTransfer ? 'team' : 'users'
  );

  // Users filters & sort
  const [searchQuery, setSearchQuery] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [userSort, setUserSort] = useState<UserSort>('newest');

  // Projects filters
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('all');
  const [projectOwnerFilterId, setProjectOwnerFilterId] = useState<string | null>(null);

  // Per-user inline action busy state
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<AdminUserItem | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetModalError, setResetModalError] = useState<string | null>(null);

  // Delete User Modal state
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);

  // Delete Single Project Modal state
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<AdminProjectItem | null>(null);
  const [deleteProjectBusy, setDeleteProjectBusy] = useState(false);
  const [deleteProjectModalError, setDeleteProjectModalError] = useState<string | null>(null);

  const [purgeBusy, setPurgeBusy] = useState(false);
  const [dbActionStatusText, setDbActionStatusText] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const loadDashboard = async (notifyParent: boolean = false) => {
    const reqId = ++loadRequestIdRef.current;
    setLoading(true);
    setErrorMsg(null);
    setDbActionStatusText(
      isEn ? 'Syncing & refreshing Neon PostgreSQL records...' : 'Đang đồng bộ & tải dữ liệu từ Neon PostgreSQL...'
    );
    try {
      const res = await getFullAdminDashboard();
      if (loadRequestIdRef.current !== reqId) return;
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          setData(null);
          clearCachedAdminDashboard(currentUser.id);
        }
        setErrorMsg(res.error || (isEn ? 'Failed to load admin overview.' : 'Không thể tải dữ liệu quản trị.'));
      } else {
        setData(res);
        writeCachedAdminDashboard(currentUser.id, res);
        const acc = res.access;
        if (acc) {
          const hasPerm = (p: AdminPermissionKey) => acc.isPrimaryAdmin || acc.permissions.includes(p);
          const hasPendingTransferAccess =
            Boolean(initialUrlAction?.confirmTransfer) ||
            (res.pendingActions || []).some(
              (act) =>
                act.actionType === 'primary_transfer' &&
                act.targetEmail.toLowerCase() === currentUser.email.toLowerCase()
            );
          setActiveTab((prevTab) => {
            if (
              (prevTab === 'users' && !hasPerm('view_users')) ||
              (prevTab === 'projects' && !hasPerm('manage_projects')) ||
              (prevTab === 'system' && !hasPerm('view_system')) ||
              (prevTab === 'team' && !acc.isPrimaryAdmin && !hasPerm('appoint_admins') && !hasPendingTransferAccess)
            ) {
              if (hasPerm('view_users')) return 'users';
              if (hasPerm('manage_projects')) return 'projects';
              if (acc.isPrimaryAdmin || hasPerm('appoint_admins') || hasPendingTransferAccess) return 'team';
              if (hasPerm('view_system')) return 'system';
            }
            return prevTab;
          });
        }
      }
      if (notifyParent && onAdminAccessChanged) {
        await onAdminAccessChanged();
      }
    } catch (err) {
      if (loadRequestIdRef.current !== reqId) return;
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to load admin overview.'
          : 'Không thể tải dữ liệu quản trị.'
      );
    } finally {
      if (loadRequestIdRef.current === reqId) {
        setLoading(false);
        setDbActionStatusText(null);
      }
    }
  };

  useEffect(() => {
    setData(readCachedAdminDashboard(currentUser.id));
    void loadDashboard();
  }, [currentUser.id]);

  useEffect(() => {
    if (initialUrlAction?.acceptInvite || initialUrlAction?.confirmTransfer) {
      setActiveTab('team');
    }
  }, [initialUrlAction?.acceptInvite, initialUrlAction?.confirmTransfer]);

  // Escape closes open Admin modals
  useEffect(() => {
    if (!resetTarget && !deleteTarget && !deleteProjectTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!resetBusy) setResetTarget(null);
        if (!deleteBusy) setDeleteTarget(null);
        if (!deleteProjectBusy) setDeleteProjectTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetTarget, deleteTarget, deleteProjectTarget, resetBusy, deleteBusy, deleteProjectBusy]);

  const resolvedAccess = data?.access || initialAccess;
  const isPendingOwnerHint = !resolvedAccess && !data && isAdminAccountEmail(currentUser.email);
  const access: AdminAccessInfo = resolvedAccess || {
    isAdmin: isPendingOwnerHint,
    isPrimaryAdmin: isPendingOwnerHint,
    role: isPendingOwnerHint ? 'primary' : 'co_admin',
    permissions: isPendingOwnerHint ? ['view_users', 'manage_projects', 'view_system', 'appoint_admins'] : ['view_users'],
    ownerEmail: data?.primaryOwnerEmail || '',
    ownerUserId: data?.primaryOwnerUserId || null,
  };
  const isInitialColdLoad = loading && !data;
  const hasPerm = (p: AdminPermissionKey): boolean =>
    access.isPrimaryAdmin || access.permissions.includes(p);
  const canViewUsers = hasPerm('view_users');
  const canManageUsers = hasPerm('manage_users');
  const canResetPasswords = hasPerm('reset_passwords');
  const canDeleteUsers = hasPerm('delete_users');
  const canManageProjects = hasPerm('manage_projects');
  const canViewSystem = hasPerm('view_system');
  const hasIncomingTransferForMe =
    Boolean(initialUrlAction?.confirmTransfer) ||
    Boolean(
      data?.pendingActions?.some(
        (act) =>
          act.actionType === 'primary_transfer' &&
          act.targetEmail.toLowerCase() === currentUser.email.toLowerCase()
      )
    );
  const canAppointAdmins = access.isPrimaryAdmin || hasPerm('appoint_admins');
  const canOpenTeamTab = canAppointAdmins || hasIncomingTransferForMe;

  const usersList = data?.users || [];
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = usersList.filter((u) => {
      if (userFilter === 'admins' && !u.adminRole) return false;
      if (userFilter === 'google' && !u.providers.includes('google')) return false;
      if (userFilter === 'email' && !(u.hasPassword || u.providers.includes('credential') || u.providers.length === 0)) {
        return false;
      }
      if (userFilter === 'unverified' && u.emailVerified) return false;
      if (userFilter === 'has_projects' && u.projectCount <= 0) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.providers.some((p) => p.toLowerCase().includes(q))
      );
    });

    return list.slice().sort((a, b) => {
      if (userSort === 'projects') return b.projectCount - a.projectCount;
      if (userSort === 'storage') return (b.storageBytes || 0) - (a.storageBytes || 0);
      if (userSort === 'active') {
        const ta = new Date(a.lastActiveAt || a.createdAt).getTime() || 0;
        const tb = new Date(b.lastActiveAt || b.createdAt).getTime() || 0;
        return tb - ta;
      }
      return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
    });
  }, [usersList, searchQuery, userFilter, userSort]);

  const projectsList = data?.projects || [];
  const filteredProjects = useMemo(() => {
    const q = projectSearchQuery.trim().toLowerCase();
    return projectsList.filter((p) => {
      if (projectOwnerFilterId && p.ownerId !== projectOwnerFilterId) return false;
      const isStale = p.isDeletedInTrash || !p.ownerId || !p.ownerEmail;
      if (projectFilter === 'active' && isStale) return false;
      if (projectFilter === 'stale' && !isStale) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.ownerName || '').toLowerCase().includes(q) ||
        (p.ownerEmail || '').toLowerCase().includes(q)
      );
    });
  }, [projectsList, projectSearchQuery, projectFilter, projectOwnerFilterId]);

  const recentAuditLogs = data?.recentAuditLogs || [];
  const systemStatus = data?.systemStatus;

  const stats = data?.stats || {
    totalUsers: 0,
    googleUsers: 0,
    emailUsers: 0,
    verifiedUsers: 0,
    totalProjects: 0,
    trashProjects: 0,
    orphanProjects: 0,
    rawProjects: 0,
    activeSessions: 0,
    totalDbBytes: 0,
    chunkBytes: 0,
    projectJsonBytes: 0,
    snapshotBytes: 0,
  };
  const staleProjectsCount = (stats.trashProjects || 0) + (stats.orphanProjects || 0);

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPasswordInput.length < 8 || resetPasswordInput.length > 128) {
      setResetModalError(
        isEn
          ? 'New password must be between 8 and 128 characters.'
          : 'Mật khẩu mới phải từ 8 đến 128 ký tự.'
      );
      return;
    }
    setResetBusy(true);
    setResetModalError(null);
    setDbActionStatusText(
      isEn ? `Updating password in Neon DB for ${resetTarget.email}...` : `Đang cập nhật mật khẩu trên Neon DB cho ${resetTarget.email}...`
    );
    try {
      const res = await adminResetUserPassword(resetTarget.id, resetPasswordInput);
      if (!res.ok) {
        setDbActionStatusText(null);
        setResetModalError(res.error || (isEn ? 'Failed to reset password.' : 'Đặt lại mật khẩu thất bại.'));
        return;
      }
      onToast?.(
        isEn
          ? `Password updated for ${resetTarget.email}`
          : `Đã đặt lại mật khẩu thành công cho ${resetTarget.email}`
      );
      setResetTarget(null);
      setResetPasswordInput('');
      setResetModalError(null);
      setDbActionStatusText(null);
      // Background refresh: keep success state intact even if dashboard reload hits a transient timeout
      void loadDashboard().catch(() => {});
    } catch (err) {
      setDbActionStatusText(null);
      setResetModalError(err instanceof Error ? err.message : (isEn ? 'Failed to reset password.' : 'Đặt lại mật khẩu thất bại.'));
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteModalError(null);
    setDbActionStatusText(
      isEn ? `Deleting user ${deleteTarget.email} from Neon DB...` : `Đang xóa tài khoản ${deleteTarget.email} khỏi Neon DB...`
    );
    try {
      const res = await adminDeleteUser(deleteTarget.id);
      if (!res.ok) {
        setDbActionStatusText(null);
        setDeleteModalError(res.error || (isEn ? 'Failed to delete user.' : 'Xóa tài khoản thất bại.'));
        return;
      }
      onToast?.(
        isEn
          ? `Deleted user ${deleteTarget.email} and all related projects.`
          : `Đã xóa sạch tài khoản ${deleteTarget.email} và dữ liệu liên quan.`
      );
      setDeleteTarget(null);
      setDeleteModalError(null);
      await loadDashboard();
    } catch (err) {
      setDbActionStatusText(null);
      setDeleteModalError(err instanceof Error ? err.message : (isEn ? 'Failed to delete user.' : 'Xóa tài khoản thất bại.'));
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleConfirmDeleteProject = async () => {
    if (!deleteProjectTarget) return;
    setDeleteProjectBusy(true);
    setDeleteProjectModalError(null);
    setDbActionStatusText(
      isEn ? `Deleting "${deleteProjectTarget.name}" from Neon DB...` : `Đang xóa dự án "${deleteProjectTarget.name}" khỏi Neon DB...`
    );
    try {
      const res = await adminDeleteProject(deleteProjectTarget.id);
      if (!res.ok) {
        setDbActionStatusText(null);
        setDeleteProjectModalError(
          res.error || (isEn ? 'Failed to delete project.' : 'Xóa dự án thất bại.')
        );
        return;
      }
      onToast?.(
        isEn
          ? `Deleted project "${deleteProjectTarget.name}" from Neon DB.`
          : `Đã xóa vĩnh viễn dự án "${deleteProjectTarget.name}" trên Neon DB.`
      );
      setDeleteProjectTarget(null);
      setDeleteProjectModalError(null);
      await loadDashboard();
    } catch (err) {
      setDbActionStatusText(null);
      setDeleteProjectModalError(err instanceof Error ? err.message : (isEn ? 'Failed to delete project.' : 'Xóa dự án thất bại.'));
    } finally {
      setDeleteProjectBusy(false);
    }
  };

  const handleToggleVerifyUser = async (u: AdminUserItem) => {
    if (busyUserId) return;
    setBusyUserId(u.id);
    const nextVal = !u.emailVerified;
    setDbActionStatusText(
      isEn ? `Updating verification for ${u.email} on Neon DB...` : `Đang cập nhật xác thực cho ${u.email} trên Neon DB...`
    );
    try {
      const res = await adminToggleVerifyUser(u.id, nextVal);
      if (!res.ok) {
        setDbActionStatusText(null);
        setErrorMsg(res.error || (isEn ? 'Failed to update verification.' : 'Không thể đổi trạng thái xác thực.'));
        return;
      }
      onToast?.(
        isEn
          ? `${u.email} marked as ${nextVal ? 'verified' : 'unverified'}.`
          : `${u.email}: ${nextVal ? 'Đã kích hoạt xác thực' : 'Đã hủy trạng thái xác thực'}.`
      );
      await loadDashboard();
    } catch (err) {
      setDbActionStatusText(null);
      setErrorMsg(err instanceof Error ? err.message : (isEn ? 'Failed to update verification.' : 'Không thể đổi trạng thái xác thực.'));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRevokeSessions = async (u: AdminUserItem) => {
    if (busyUserId) return;
    setBusyUserId(u.id);
    setDbActionStatusText(
      isEn ? `Revoking active sessions for ${u.email}...` : `Đang thu hồi phiên đăng nhập trên Neon DB cho ${u.email}...`
    );
    try {
      const res = await adminRevokeUserSessions(u.id);
      if (!res.ok) {
        setDbActionStatusText(null);
        setErrorMsg(res.error || (isEn ? 'Failed to revoke sessions.' : 'Không thể thu hồi phiên đăng nhập.'));
        return;
      }
      onToast?.(
        isEn
          ? `Revoked ${res.revokedCount ?? 0} active session(s) for ${u.email}.`
          : `Đã đăng xuất ${res.revokedCount ?? 0} thiết bị/phiên của ${u.email}.`
      );
      await loadDashboard();
    } catch (err) {
      setDbActionStatusText(null);
      setErrorMsg(err instanceof Error ? err.message : (isEn ? 'Failed to revoke sessions.' : 'Không thể thu hồi phiên đăng nhập.'));
    } finally {
      setBusyUserId(null);
    }
  };

  const handlePurgeStaleProjects = async () => {
    setPurgeBusy(true);
    setErrorMsg(null);
    setDbActionStatusText(
      isEn ? 'Cleaning trashed & unowned records from Neon DB...' : 'Đang dọn dự án thùng rác & chưa gán chủ trên Neon DB...'
    );
    try {
      const res = await adminPurgeStaleProjects();
      if (!res.ok) {
        setDbActionStatusText(null);
        setErrorMsg(res.error || (isEn ? 'Failed to clean up stale projects.' : 'Không thể dọn dự án cũ.'));
        return;
      }
      onToast?.(
        isEn
          ? `Removed ${res.deletedCount ?? 0} trashed/unowned project record(s) from Neon DB.`
          : `Đã dọn sạch ${res.deletedCount ?? 0} bản ghi thùng rác / chưa gán chủ trên Neon DB.`
      );
      await loadDashboard();
    } catch (err) {
      setDbActionStatusText(null);
      setErrorMsg(err instanceof Error ? err.message : (isEn ? 'Failed to clean up stale projects.' : 'Không thể dọn dự án cũ.'));
    } finally {
      setPurgeBusy(false);
    }
  };

  const handleExportUsersCsv = () => {
    const csvEscape = (v: unknown): string => {
      const raw = String(v ?? '');
      const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const header = ['ID', 'Name', 'Email', 'Providers', 'Verified', 'Projects', 'Trash', 'Sessions', 'StorageBytes', 'JoinedAt', 'LastActiveAt'];
    const rows = filteredUsers.map((u) =>
      [
        u.id,
        u.name,
        u.email,
        u.providers.join('+'),
        u.emailVerified ? 'verified' : 'unverified',
        u.projectCount,
        u.trashCount || 0,
        u.sessionCount || 0,
        u.storageBytes || 0,
        u.createdAt,
        u.lastActiveAt || '',
      ]
        .map(csvEscape)
        .join(',')
    );
    const csvContent = `\uFEFF${[header.map(csvEscape).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tdocut-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast?.(isEn ? `Exported ${filteredUsers.length} users to CSV.` : `Đã xuất ${filteredUsers.length} tài khoản ra file CSV.`);
  };

  const cardSurface = isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#151822] border-[#272B3A]';
  const mutedText = isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]';
  const subText = isLight ? 'text-[#475569]' : 'text-[#9CA3AF]';

  return (
    <div
      className={`flex-1 flex flex-col min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-6 ${
        isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#0E1016] text-white'
      }`}
    >
      <div className="max-w-7xl w-full mx-auto space-y-4 sm:space-y-5 min-w-0">
        {/* Top Admin Header */}
        <div className={`flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl border ${cardSurface}`}>
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                isLight
                  ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]'
                  : 'bg-[#1C202E] hover:bg-[#252A3C] border-[#2F3548] text-white'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isEn ? 'Back to Studio' : 'Về Trang chủ'}</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <ShieldCheck className="w-4 h-4 text-[#00CAE0] shrink-0" />
                <h1 className="text-base font-extrabold tracking-tight truncate">
                  {isEn ? 'TDOCUT Admin Dashboard' : 'Trang Quản Trị TDOCUT (/admin)'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                    !resolvedAccess && loading
                      ? isLight
                        ? 'bg-[#ECFEFF] text-[#0E7490] border border-[#00CAE0]/40'
                        : 'bg-[#00CAE0]/10 text-[#00CAE0] border border-[#00CAE0]/30'
                      : access.isPrimaryAdmin
                      ? isLight
                        ? 'bg-[#ECFEFF] text-[#0E7490] border border-[#00CAE0]/40'
                        : 'bg-[#00CAE0]/15 text-[#00CAE0] border border-[#00CAE0]/35'
                      : isLight
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                      : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35'
                  }`}
                >
                  {access.isPrimaryAdmin ? <Crown className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                  {!resolvedAccess && loading && !isPendingOwnerHint
                    ? isEn
                      ? 'Verifying role...'
                      : 'Đang xác thực quyền...'
                    : access.isPrimaryAdmin
                    ? isEn
                      ? 'Primary Admin'
                      : 'Admin chính'
                    : 'Co-Admin'}
                </span>
              </div>
              <p className={`text-[11px] truncate ${mutedText}`}>
                {isEn
                  ? `${currentUser.email} · Neon PostgreSQL live management`
                  : `${currentUser.email} · Quản lý Neon PostgreSQL & phân quyền trực tiếp`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canViewUsers && (
              <button
                type="button"
                onClick={handleExportUsersCsv}
                disabled={loading || filteredUsers.length === 0}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  isLight
                    ? 'bg-[#F8FAFC] hover:bg-[#E2E8F0] border-[#CBD5E1] text-[#0F172A]'
                    : 'bg-[#1C202E] hover:bg-[#252A3C] border-[#2F3548] text-white'
                }`}
              >
                <Download className="w-3.5 h-3.5 text-[#00CAE0]" />
                <span>CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>
                {loading
                  ? isEn
                    ? 'Syncing DB...'
                    : 'Đang đồng bộ DB...'
                  : isEn
                  ? 'Refresh'
                  : 'Làm mới'}
              </span>
            </button>
          </div>
        </div>

        {dbActionStatusText && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2.5 ${
              isLight
                ? 'bg-[#ECFEFF] border-[#A5F3FC] text-[#0E7490]'
                : 'bg-[#00CAE0]/10 border-[#00CAE0]/35 text-[#67E8F9]'
            }`}
          >
            <Loader2 className="w-4 h-4 animate-spin text-[#00CAE0] shrink-0" />
            <span>{dbActionStatusText}</span>
          </div>
        )}

        {errorMsg && (
          <div
            className={`p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs flex items-center justify-between gap-2 ${
              isLight ? 'text-rose-700' : 'text-rose-400'
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg(null)} className="p-1 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 4 Overview Stat Cards (2-col on mobile so never crammed; skeleton on cold load) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          <div className={`p-4 rounded-2xl border ${cardSurface}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${subText}`}>
              <span>{isEn ? 'Total Users' : 'Tổng người dùng'}</span>
              <Users className="w-4 h-4 text-[#00CAE0]" />
            </div>
            {isInitialColdLoad ? (
              <div className="mt-2.5 space-y-2 animate-pulse">
                <div className={`h-7 w-24 rounded-md ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                <div className={`h-3.5 w-32 rounded ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
              </div>
            ) : (
              <>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-extrabold font-mono">{stats.totalUsers}</span>
                  <span className={`text-[11px] font-mono ${mutedText}`}>
                    · {stats.activeSessions || 0} {isEn ? 'active sessions' : 'phiên đang bật'}
                  </span>
                </div>
                <div className={`mt-1 text-[11px] font-medium ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                  {stats.verifiedUsers} {isEn ? 'email verified' : 'tài khoản đã xác thực'}
                </div>
              </>
            )}
          </div>

          <div className={`p-4 rounded-2xl border ${cardSurface}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${subText}`}>
              <span>{isEn ? 'Google vs Email' : 'Google vs Email'}</span>
              <ShieldCheck className="w-4 h-4 text-[#00CAE0]" />
            </div>
            {isInitialColdLoad ? (
              <div className="mt-2.5 space-y-2 animate-pulse">
                <div className={`h-7 w-28 rounded-md ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                <div className={`h-3.5 w-36 rounded ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
              </div>
            ) : (
              <>
                <div className="mt-2 flex items-baseline gap-2.5 font-mono">
                  <span className={`text-2xl font-extrabold ${isLight ? 'text-blue-600' : 'text-blue-400'}`}>{stats.googleUsers}</span>
                  <span className={`text-xs ${subText}`}>Google</span>
                  <span className="text-[#64748B]">/</span>
                  <span className={`text-2xl font-extrabold ${isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'}`}>{stats.emailUsers}</span>
                  <span className={`text-xs ${subText}`}>Email</span>
                </div>
                <div className={`mt-1 text-[11px] ${mutedText}`}>
                  {isEn ? 'Auth providers distribution' : 'Phân bố phương thức đăng nhập'}
                </div>
              </>
            )}
          </div>

          <div className={`p-4 rounded-2xl border ${cardSurface}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${subText}`}>
              <span>{isEn ? 'Neon Projects' : 'Dự án trên Neon DB'}</span>
              <FolderKanban className="w-4 h-4 text-[#00CAE0]" />
            </div>
            {isInitialColdLoad ? (
              <div className="mt-2.5 space-y-2 animate-pulse">
                <div className={`h-7 w-20 rounded-md ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                <div className={`h-3.5 w-36 rounded ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
              </div>
            ) : (
              <>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="text-2xl font-extrabold font-mono">{stats.totalProjects}</div>
                  {staleProjectsCount > 0 && canManageProjects && (
                    <button
                      type="button"
                      disabled={purgeBusy}
                      onClick={handlePurgeStaleProjects}
                      className={`px-2.5 py-1 rounded-lg bg-[#00CAE0]/15 hover:bg-[#00CAE0]/25 border border-[#00CAE0]/40 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                        isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'
                      }`}
                    >
                      {purgeBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                      <span>{isEn ? `Clean ${staleProjectsCount}` : `Dọn ${staleProjectsCount} dự án`}</span>
                    </button>
                  )}
                </div>
                <div className={`mt-1 text-[11px] ${mutedText}`}>
                  {staleProjectsCount > 0
                    ? isEn
                      ? `Trash: ${stats.trashProjects || 0} · Unowned: ${stats.orphanProjects || 0}`
                      : `Thùng rác: ${stats.trashProjects || 0} · Chưa gán chủ: ${stats.orphanProjects || 0}`
                    : isEn
                    ? 'Zero trashed or unowned records'
                    : 'Không có dự án cần dọn'}
                </div>
              </>
            )}
          </div>

          <div className={`p-4 rounded-2xl border ${cardSurface}`}>
            <div className={`flex items-center justify-between text-xs font-semibold ${subText}`}>
              <span>{isEn ? 'Neon Storage Used' : 'Dung lượng Neon DB'}</span>
              <HardDrive className="w-4 h-4 text-[#00CAE0]" />
            </div>
            {isInitialColdLoad ? (
              <div className="mt-2.5 space-y-2 animate-pulse">
                <div className={`h-7 w-24 rounded-md ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                <div className={`h-3.5 w-36 rounded ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
              </div>
            ) : (
              <>
                <div className="mt-2 text-2xl font-extrabold font-mono">
                  {formatBytesHuman(stats.totalDbBytes)}
                </div>
                <div className={`mt-1 text-[11px] font-mono ${mutedText}`}>
                  {isEn ? 'Media' : 'Media'}: {formatBytesHuman(stats.chunkBytes)} · JSON: {formatBytesHuman((stats.projectJsonBytes || 0) + (stats.snapshotBytes || 0))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Cold-Load Retry Banner when DB request fails before any snapshot is available */}
        {!loading && !data && errorMsg && (
          <div className={`rounded-2xl border p-8 flex flex-col items-center justify-center text-center gap-3 ${cardSurface}`}>
            <AlertCircle className="w-7 h-7 text-rose-400" />
            <div className="space-y-1">
              <div className="text-sm font-bold">
                {isEn ? 'Could not sync Admin Dashboard' : 'Chưa tải được dữ liệu Quản trị từ Neon DB'}
              </div>
              <p className={`text-xs ${mutedText}`}>{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              className="px-4 py-2 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Retry Sync' : 'Thử đồng bộ lại'}</span>
            </button>
          </div>
        )}

        {/* Clean Permission-Scoped Tab Bar */}
        <div className={`flex flex-wrap items-center gap-2 p-1.5 rounded-xl border ${cardSurface}`}>
          {(
            [
              ...(canViewUsers
                ? [
                    {
                      id: 'users' as const,
                      label: isEn ? `Users (${usersList.length})` : `Người dùng (${usersList.length})`,
                      icon: Users,
                    },
                  ]
                : []),
              ...(canOpenTeamTab
                ? [
                    {
                      id: 'team' as const,
                      label: isEn
                        ? `Roles & Ownership (${(data?.adminRoles || []).length})`
                        : `Phân quyền Admin (${(data?.adminRoles || []).length})`,
                      icon: Crown,
                    },
                  ]
                : []),
              ...(canManageProjects
                ? [
                    {
                      id: 'projects' as const,
                      label: isEn ? `Cloud Projects (${projectsList.length})` : `Dự án Cloud (${projectsList.length})`,
                      icon: FolderKanban,
                    },
                  ]
                : []),
              ...(canViewSystem
                ? [
                    {
                      id: 'system' as const,
                      label: isEn ? `System & Logs (${recentAuditLogs.length})` : `Hệ thống & Nhật ký (${recentAuditLogs.length})`,
                      icon: Activity,
                    },
                  ]
                : []),
            ]
          ).map((tabItem) => {
            const Icon = tabItem.icon;
            const active = activeTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setActiveTab(tabItem.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#00CAE0] text-[#071013]'
                    : isLight
                    ? 'text-[#475569] hover:bg-[#F1F5F9]'
                    : 'text-[#9CA3AF] hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tabItem.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: USERS */}
        {activeTab === 'users' && canViewUsers && (
          <div className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
            <div
              className={`p-4 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                isLight ? 'border-[#E2E8F0]' : 'border-[#252938]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                    { id: 'admins', label: 'Admin' },
                    { id: 'google', label: 'Google' },
                    { id: 'email', label: 'Email' },
                    { id: 'unverified', label: isEn ? 'Unverified' : 'Chưa xác thực' },
                    { id: 'has_projects', label: isEn ? 'Has Projects' : 'Có dự án' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setUserFilter(chip.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                      userFilter === chip.id
                        ? 'bg-[#00CAE0]/20 text-[#00CAE0] border border-[#00CAE0]/60'
                        : isLight
                        ? 'bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1]'
                        : 'bg-[#10121A] text-[#9CA3AF] border border-[#282C3D]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={userSort}
                  onChange={(e) => setUserSort(e.target.value as UserSort)}
                  aria-label={isEn ? 'Sort users' : 'Sắp xếp người dùng'}
                  className={`px-2.5 py-2 rounded-xl border text-xs outline-none ${
                    isLight
                      ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                      : 'bg-[#0F1118] border-[#2C303F] text-white'
                  }`}
                >
                  <option value="newest">{isEn ? 'Sort: Newest joined' : 'Xếp: Mới tham gia'}</option>
                  <option value="active">{isEn ? 'Sort: Last active' : 'Xếp: Hoạt động gần nhất'}</option>
                  <option value="projects">{isEn ? 'Sort: Most projects' : 'Xếp: Nhiều dự án nhất'}</option>
                  <option value="storage">{isEn ? 'Sort: Most storage' : 'Xếp: Tốn dung lượng nhất'}</option>
                </select>
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isEn ? 'Search by name or email...' : 'Tìm nhanh theo tên hoặc email...'}
                    className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs outline-none ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] focus:border-[#00CAE0] text-[#0F172A]'
                        : 'bg-[#0F1118] border-[#2C303F] focus:border-[#00CAE0] text-white'
                    }`}
                  />
                </div>
              </div>
            </div>

            {loading && !data ? (
              <div className="p-4 space-y-3 animate-pulse">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div
                    key={`skel-u-${idx}`}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                      isLight ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-white/5 bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className={`w-9 h-9 rounded-full shrink-0 ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                      <div className="space-y-1.5 flex-1">
                        <div className={`h-3.5 w-36 rounded ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                        <div className={`h-3 w-48 rounded ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                      </div>
                    </div>
                    <div className={`hidden sm:block h-6 w-20 rounded-lg ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                    <div className={`h-7 w-24 rounded-lg ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
                  </div>
                ))}
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className={`p-10 text-center text-xs ${subText}`}>
                {isEn ? 'No matching users found.' : 'Không tìm thấy người dùng phù hợp.'}
              </div>
            ) : (
              <>
                {/* Mobile Card List (readable with zero horizontal overflow on phones) */}
                <div className="md:hidden divide-y divide-current/10">
                  {filteredUsers.map((u) => {
                    const isSelfAdmin = u.id === currentUser.id;
                    const isPrimaryTarget =
                      u.adminRole === 'primary' ||
                      (Boolean(data?.primaryOwnerEmail) &&
                        u.email.trim().toLowerCase() === String(data?.primaryOwnerEmail || '').toLowerCase());
                    const isProtectedFromActor = isPrimaryTarget && !access.isPrimaryAdmin;
                    const isUserBusy = busyUserId === u.id;
                    return (
                      <div key={`mob-${u.id}`} className="p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {u.image ? (
                              <img
                                src={u.image}
                                alt={u.name}
                                className="w-9 h-9 rounded-full object-cover border border-[#00CAE0]/50 shrink-0"
                              />
                            ) : (
                              <span className="w-9 h-9 rounded-full bg-[#00CAE0] text-[#071013] font-bold text-xs flex items-center justify-center shrink-0">
                                {getAuthInitials(u.name, u.email)}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold truncate">{u.name}</span>
                                {isPrimaryTarget ? (
                                  <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                                    isLight ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#00CAE0]/15 text-[#00CAE0]'
                                  }`}>
                                    <Crown className="w-2.5 h-2.5" />
                                    {isEn ? 'Owner' : 'Admin chính'}
                                  </span>
                                ) : u.adminRole === 'co_admin' ? (
                                  <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/15 ${
                                    isLight ? 'text-emerald-700' : 'text-emerald-400'
                                  }`}>
                                    Co-Admin
                                  </span>
                                ) : null}
                              </div>
                              <div className={`text-[11px] font-mono break-all ${mutedText}`}>{u.email}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isUserBusy || !canManageUsers || isProtectedFromActor}
                            onClick={() => void handleToggleVerifyUser(u)}
                            className="shrink-0 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {u.emailVerified ? (
                              <span className={`inline-flex items-center gap-1 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isEn ? 'Verified' : 'Đã XM'}
                              </span>
                            ) : (
                              <span className={`inline-flex items-center gap-1 ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                                <UserCheck className="w-3.5 h-3.5" />
                                {isEn ? 'Unverified' : 'Chưa XM'}
                              </span>
                            )}
                          </button>
                        </div>

                        <div className={`flex flex-wrap items-center gap-2 text-[11px] ${subText}`}>
                          <span>{u.providers.includes('google') ? 'Google' : 'Email'}</span>
                          <span>·</span>
                          <button
                            type="button"
                            disabled={!canManageProjects}
                            onClick={() => {
                              if (!canManageProjects) return;
                              setProjectOwnerFilterId(u.id);
                              setProjectFilter('all');
                              setActiveTab('projects');
                            }}
                            className="font-mono font-bold text-[#00CAE0]"
                          >
                            {u.projectCount} {isEn ? 'projects' : 'dự án'}
                          </button>
                          <span>·</span>
                          <span className="font-mono">{formatBytesHuman(u.storageBytes)}</span>
                          <span>·</span>
                          <span>{u.sessionCount || 0} {isEn ? 'sessions' : 'phiên'}</span>
                        </div>

                        {isProtectedFromActor ? (
                          <div className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-emerald-500/10 border border-emerald-500/25 ${
                            isLight ? 'text-emerald-700' : 'text-emerald-400'
                          }`}>
                            <Lock className="w-3 h-3" />
                            {isEn ? 'Primary Account Protected' : 'Admin chính — Khóa bảo vệ'}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {canResetPasswords && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setResetPasswordInput('');
                                  setResetModalError(null);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                  isLight
                                    ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0E7490]'
                                    : 'bg-[#1D2130] border-[#2E3449] text-[#00CAE0]'
                                }`}
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>{isEn ? 'Reset PW' : 'Đặt mật khẩu'}</span>
                              </button>
                            )}
                            {canManageUsers && (
                              <button
                                type="button"
                                disabled={isUserBusy || isSelfAdmin || (u.sessionCount || 0) === 0}
                                onClick={() => void handleRevokeSessions(u)}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                  isLight
                                    ? 'bg-[#F8FAFC] border-[#CBD5E1] text-amber-700'
                                    : 'bg-[#1D2130] border-[#2E3449] text-amber-300'
                                }`}
                              >
                                <LogOut className="w-3 h-3" />
                                <span>{isEn ? 'Sign Out' : 'Thu hồi phiên'}</span>
                              </button>
                            )}
                            {canDeleteUsers && (
                              <button
                                type="button"
                                disabled={isSelfAdmin || isPrimaryTarget || isUserBusy}
                                onClick={() => {
                                  setDeleteTarget(u);
                                  setDeleteModalError(null);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                                  isLight ? 'text-rose-700' : 'text-rose-400'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isEn ? 'Delete' : 'Xóa'}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      className={`border-b text-[11px] uppercase tracking-wider ${
                        isLight ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]' : 'bg-[#10121A] border-[#232735] text-[#9CA3AF]'
                      }`}
                    >
                      <th className="py-3 px-4">{isEn ? 'User' : 'Avatar & Tên hiển thị'}</th>
                      <th className="py-3 px-4">Email</th>
                      <th className="py-3 px-4">{isEn ? 'Provider' : 'Phương thức'}</th>
                      <th className="py-3 px-4">{isEn ? 'Status' : 'Xác thực'}</th>
                      <th className="py-3 px-4 text-center">{isEn ? 'Projects' : 'Dự án'}</th>
                      <th className="py-3 px-4">{isEn ? 'Storage / Sessions' : 'Dung lượng / Phiên'}</th>
                      <th className="py-3 px-4">{isEn ? 'Last Active' : 'Hoạt động'}</th>
                      <th className="py-3 px-4 text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isLight ? 'divide-[#E2E8F0]' : 'divide-[#232735]'}`}>
                    {filteredUsers.map((u) => {
                      const isSelfAdmin = u.id === currentUser.id;
                      const isPrimaryTarget =
                        u.adminRole === 'primary' ||
                        (Boolean(data?.primaryOwnerEmail) &&
                          u.email.trim().toLowerCase() === String(data?.primaryOwnerEmail || '').toLowerCase());
                      const isProtectedFromActor = isPrimaryTarget && !access.isPrimaryAdmin;
                      const isUserBusy = busyUserId === u.id;
                      return (
                        <tr
                          key={u.id}
                          className={isLight ? 'hover:bg-[#F8FAFC]' : 'hover:bg-[#191D2A]'}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {u.image ? (
                                <img
                                  src={u.image}
                                  alt={u.name}
                                  className="w-8 h-8 rounded-full object-cover border border-[#00CAE0]/50 shrink-0"
                                />
                              ) : (
                                <span className="w-8 h-8 rounded-full bg-[#00CAE0] text-[#071013] font-bold text-[11px] flex items-center justify-center shrink-0">
                                  {getAuthInitials(u.name, u.email)}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold truncate max-w-[140px]">{u.name}</span>
                                  {isPrimaryTarget ? (
                                    <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                                      isLight ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#00CAE0]/15 text-[#00CAE0]'
                                    }`}>
                                      <Crown className="w-2.5 h-2.5" />
                                      {isEn ? 'Owner' : 'Chính'}
                                    </span>
                                  ) : u.adminRole === 'co_admin' ? (
                                    <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-500/15 ${
                                      isLight ? 'text-emerald-700' : 'text-emerald-400'
                                    }`}>
                                      Co-Admin
                                    </span>
                                  ) : null}
                                </div>
                                <div className={`text-[10px] ${mutedText}`}>
                                  {isEn ? 'Joined' : 'Tham gia'}: {new Date(u.createdAt).toLocaleDateString('vi-VN')}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px]">{u.email}</td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-1">
                              {u.providers.includes('google') && (
                                <span
                                  className={`px-2 py-0.5 rounded-full bg-blue-500/15 font-semibold text-[10.5px] ${
                                    isLight ? 'text-blue-700' : 'text-blue-400'
                                  }`}
                                >
                                  Google
                                </span>
                              )}
                              {(u.hasPassword || u.providers.includes('credential') || u.providers.length === 0) && (
                                <span
                                  className={`px-2 py-0.5 rounded-full bg-[#00CAE0]/15 font-semibold text-[10.5px] ${
                                    isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'
                                  }`}
                                >
                                  Email
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              disabled={isUserBusy || !canManageUsers || isProtectedFromActor}
                              onClick={() => void handleToggleVerifyUser(u)}
                              title={
                                isProtectedFromActor
                                  ? isEn
                                    ? 'Primary Admin is protected'
                                    : 'Tài khoản Admin chính được bảo vệ'
                                  : canManageUsers
                                  ? isEn
                                    ? 'Click to toggle verification status'
                                    : 'Bấm để bật/tắt trạng thái xác thực'
                                  : undefined
                              }
                              className="inline-flex items-center gap-1 font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {u.emailVerified ? (
                                <span className={`inline-flex items-center gap-1 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isEn ? 'Verified' : 'Đã xác thực'}</span>
                                </span>
                              ) : (
                                <span className={`inline-flex items-center gap-1 ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>{isEn ? 'Unverified' : 'Chưa xác thực'}</span>
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-center font-mono font-bold">
                            <button
                              type="button"
                              disabled={!canManageProjects}
                              onClick={() => {
                                if (!canManageProjects) return;
                                setProjectOwnerFilterId(u.id);
                                setProjectFilter('all');
                                setActiveTab('projects');
                              }}
                              title={isEn ? 'View projects owned by this user' : 'Xem danh sách dự án của tài khoản này'}
                              className={`px-2 py-0.5 rounded-md ${
                                canManageProjects ? 'hover:underline cursor-pointer' : 'cursor-default'
                              } ${isLight ? 'text-[#0E7490] hover:bg-[#ECFEFF]' : 'text-[#00CAE0] hover:bg-[#00CAE0]/10'}`}
                            >
                              {u.projectCount}
                            </button>
                            {(u.trashCount || 0) > 0 && (
                              <span
                                title={isEn ? 'Projects in Trash' : 'Dự án nằm trong Thùng rác'}
                                className={`ml-1 text-[10px] font-medium ${mutedText}`}
                              >
                                (+{u.trashCount})
                              </span>
                            )}
                          </td>
                          <td className={`py-3 px-4 font-mono text-[11px] ${subText}`}>
                            <div>{formatBytesHuman(u.storageBytes)}</div>
                            <div className={`text-[10px] ${mutedText}`}>
                              {u.sessionCount || 0} {isEn ? 'sessions' : 'thiết bị online'}
                            </div>
                          </td>
                          <td className={`py-3 px-4 text-[11px] ${mutedText}`}>
                            {u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString('vi-VN') : '—'}
                          </td>
                          <td className="py-3 px-4">
                            {isProtectedFromActor ? (
                              <div className="flex justify-end">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-emerald-500/10 border border-emerald-500/25 ${
                                  isLight ? 'text-emerald-700' : 'text-emerald-400'
                                }`}>
                                  <Lock className="w-3 h-3" />
                                  {isEn ? 'Protected' : 'Đã khóa bảo vệ'}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-1.5">
                                {canResetPasswords && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetTarget(u);
                                      setResetPasswordInput('');
                                      setResetModalError(null);
                                    }}
                                    title={isEn ? 'Reset Password' : 'Đặt lại mật khẩu'}
                                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                      isLight
                                        ? 'bg-[#F8FAFC] hover:bg-[#ECFEFF] border-[#CBD5E1] text-[#0E7490]'
                                        : 'bg-[#1D2130] hover:bg-[#00CAE0]/15 border-[#2E3449] text-[#00CAE0]'
                                    }`}
                                  >
                                    <KeyRound className="w-3 h-3" />
                                    <span>{isEn ? 'PW' : 'Đặt MK'}</span>
                                  </button>
                                )}
                                {canManageUsers && (
                                  <button
                                    type="button"
                                    disabled={isUserBusy || isSelfAdmin || (u.sessionCount || 0) === 0}
                                    onClick={() => void handleRevokeSessions(u)}
                                    title={isEn ? 'Sign out user from all devices' : 'Đăng xuất khỏi mọi thiết bị'}
                                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                                      isLight
                                        ? 'bg-[#F8FAFC] hover:bg-amber-50 border-[#CBD5E1] text-amber-700'
                                        : 'bg-[#1D2130] hover:bg-amber-500/15 border-[#2E3449] text-amber-300'
                                    }`}
                                  >
                                    <LogOut className="w-3 h-3" />
                                  </button>
                                )}
                                {canDeleteUsers && (
                                  <button
                                    type="button"
                                    disabled={isSelfAdmin || isPrimaryTarget || isUserBusy}
                                    onClick={() => {
                                      setDeleteTarget(u);
                                      setDeleteModalError(null);
                                    }}
                                    title={
                                      isPrimaryTarget || isSelfAdmin
                                        ? isEn
                                          ? 'Primary Admin account cannot be deleted'
                                          : 'Tuyệt đối không thể xóa tài khoản Quản trị viên chính'
                                        : undefined
                                    }
                                    className={`px-2 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                      isLight ? 'text-rose-700' : 'text-rose-400'
                                    }`}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: ADMIN ROLES & OWNERSHIP TRANSFER */}
        {activeTab === 'team' && canOpenTeamTab && (
          <AdminTeamPermissionsPanel
            themeMode={themeMode}
            language={language}
            currentUser={currentUser}
            access={access}
            adminRoles={data?.adminRoles || []}
            pendingActions={data?.pendingActions || []}
            suggestedUsers={usersList}
            initialUrlAction={initialUrlAction}
            onRefresh={() => loadDashboard(true)}
            onToast={onToast}
          />
        )}

        {/* TAB 3: PROJECTS & MEDIA STORAGE */}
        {activeTab === 'projects' && canManageProjects && (
          <div className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
            <div
              className={`p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isLight ? 'border-[#E2E8F0]' : 'border-[#252938]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                    { id: 'active', label: isEn ? 'Active' : 'Đang hoạt động' },
                    { id: 'stale', label: isEn ? 'Trash / Unowned' : 'Thùng rác / Chưa gán chủ' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setProjectFilter(chip.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                      projectFilter === chip.id
                        ? 'bg-[#00CAE0]/20 text-[#00CAE0] border border-[#00CAE0]/60'
                        : isLight
                        ? 'bg-[#F8FAFC] text-[#475569] border border-[#CBD5E1]'
                        : 'bg-[#10121A] text-[#9CA3AF] border border-[#282C3D]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
                {projectOwnerFilterId && (
                  <button
                    type="button"
                    onClick={() => setProjectOwnerFilterId(null)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/20 border border-amber-500/40 flex items-center gap-1 cursor-pointer ${
                      isLight ? 'text-amber-800' : 'text-amber-400'
                    }`}
                  >
                    <span>
                      {(() => {
                        const filteredOwner = usersList.find((u) => u.id === projectOwnerFilterId);
                        const label = filteredOwner?.email || filteredOwner?.name;
                        return label
                          ? isEn
                            ? `Owner: ${label}`
                            : `Lọc: ${label}`
                          : isEn
                          ? 'Filtered by user'
                          : 'Đang lọc 1 user';
                      })()}
                    </span>
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {staleProjectsCount > 0 && (
                  <button
                    type="button"
                    disabled={purgeBusy}
                    onClick={handlePurgeStaleProjects}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                      isLight
                        ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                        : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/35 text-rose-400'
                    }`}
                  >
                    {purgeBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                    <span>
                      {purgeBusy
                        ? isEn
                          ? 'Cleaning...'
                          : 'Đang dọn...'
                        : isEn
                        ? `Clean ${staleProjectsCount} Stale`
                        : `Dọn ${staleProjectsCount} dự án cũ`}
                    </span>
                  </button>
                )}
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={projectSearchQuery}
                    onChange={(e) => setProjectSearchQuery(e.target.value)}
                    placeholder={isEn ? 'Search project, owner name or email...' : 'Tìm tên dự án, chủ sở hữu hoặc email...'}
                    className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs outline-none ${
                      isLight
                        ? 'bg-[#F8FAFC] border-[#CBD5E1] focus:border-[#00CAE0] text-[#0F172A]'
                        : 'bg-[#0F1118] border-[#2C303F] focus:border-[#00CAE0] text-white'
                    }`}
                  />
                </div>
              </div>
            </div>

            {filteredProjects.length === 0 ? (
              <div className={`p-10 text-center text-xs ${subText}`}>
                {isEn ? 'No matching projects on Neon DB.' : 'Không có dự án phù hợp trên Neon DB.'}
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-current/10">
                  {filteredProjects.map((pr) => (
                    <div key={`mob-pr-${pr.id}`} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold truncate">{pr.name}</div>
                          <div className={`text-[10.5px] font-mono break-all ${mutedText}`}>
                            {pr.ownerEmail || (isEn ? 'Unowned' : 'Chưa gán chủ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteProjectTarget(pr);
                            setDeleteProjectModalError(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                            isLight ? 'text-rose-700' : 'text-rose-400'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isEn ? 'Delete' : 'Xóa'}</span>
                        </button>
                      </div>
                      <div className={`flex flex-wrap items-center gap-2 text-[11px] font-mono ${subText}`}>
                        <span>{pr.aspectRatio}</span>
                        <span>·</span>
                        <span>{formatHumanDuration(pr.durationSec, language)}</span>
                        <span>·</span>
                        <span>{pr.clipCount} clips</span>
                        <span>·</span>
                        <span>v{pr.version}</span>
                        <span>·</span>
                        <span>{formatBytesHuman(pr.chunkBytes)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        {pr.isDeletedInTrash ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 font-semibold">
                            {isEn ? 'In Trash' : 'Thùng rác'}
                          </span>
                        ) : !pr.ownerId || !pr.ownerEmail ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-semibold">
                            {isEn ? 'Unowned' : 'Chưa gán chủ'}
                          </span>
                        ) : (
                          <span className={`px-2 py-0.5 rounded-full bg-emerald-500/15 font-semibold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                            {isEn ? 'Active' : 'Hoạt động'}
                          </span>
                        )}
                        <span className={mutedText}>{new Date(pr.updatedAt).toLocaleString('vi-VN')}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      className={`border-b text-[11px] uppercase tracking-wider ${
                        isLight ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]' : 'bg-[#10121A] border-[#232735] text-[#9CA3AF]'
                      }`}
                    >
                      <th className="py-3 px-4">{isEn ? 'Project' : 'Tên dự án & ID'}</th>
                      <th className="py-3 px-4">{isEn ? 'Owner' : 'Chủ sở hữu'}</th>
                      <th className="py-3 px-4">{isEn ? 'Timeline Spec' : 'Thông số'}</th>
                      <th className="py-3 px-4">{isEn ? 'Media Chunks' : 'Tệp Cloud'}</th>
                      <th className="py-3 px-4">{isEn ? 'State' : 'Trạng thái'}</th>
                      <th className="py-3 px-4">{isEn ? 'Updated' : 'Cập nhật'}</th>
                      <th className="py-3 px-4 text-right">{isEn ? 'Delete' : 'Xóa'}</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isLight ? 'divide-[#E2E8F0]' : 'divide-[#232735]'}`}>
                    {filteredProjects.map((pr) => (
                      <tr
                        key={pr.id}
                        className={isLight ? 'hover:bg-[#F8FAFC]' : 'hover:bg-[#191D2A]'}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold truncate max-w-[200px]">{pr.name}</div>
                          <div className={`text-[10px] font-mono truncate max-w-[200px] ${mutedText}`}>
                            {pr.id}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {pr.ownerEmail ? (
                            <div>
                              <div className="font-semibold">{pr.ownerName || 'User'}</div>
                              <div className={`text-[10.5px] font-mono ${mutedText}`}>{pr.ownerEmail}</div>
                            </div>
                          ) : (
                            <span className="text-amber-500 font-medium">
                              {isEn ? 'Unowned' : 'Chưa gán chủ'}
                            </span>
                          )}
                        </td>
                        <td className={`py-3 px-4 font-mono text-[11px] ${subText}`}>
                          {pr.aspectRatio} · {formatHumanDuration(pr.durationSec, language)} · {pr.clipCount} clips · v{pr.version}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] font-semibold">
                          {formatBytesHuman(pr.chunkBytes)}
                        </td>
                        <td className="py-3 px-4">
                          {pr.isDeletedInTrash ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 text-[10.5px] font-semibold">
                              {isEn ? 'In Trash' : 'Thùng rác'}
                            </span>
                          ) : !pr.ownerId || !pr.ownerEmail ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10.5px] font-semibold">
                              {isEn ? 'Unowned' : 'Chưa gán chủ'}
                            </span>
                          ) : (
                            <span className={`px-2 py-0.5 rounded-full bg-emerald-500/15 text-[10.5px] font-semibold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                              {isEn ? 'Active' : 'Hoạt động'}
                            </span>
                          )}
                        </td>
                        <td className={`py-3 px-4 text-[11px] ${mutedText}`}>
                          {new Date(pr.updatedAt).toLocaleString('vi-VN')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteProjectTarget(pr);
                              setDeleteProjectModalError(null);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              isLight ? 'text-rose-700' : 'text-rose-400'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{isEn ? 'Delete' : 'Xóa'}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}

        {/* TAB 4: SYSTEM HEALTH & AUDIT LOGS */}
        {activeTab === 'system' && canViewSystem && (
          <div className="space-y-4">
            <div className={`p-4 rounded-2xl border space-y-3 ${cardSurface}`}>
              <div className="flex items-center gap-2 font-bold text-sm">
                <Server className="w-4 h-4 text-[#00CAE0]" />
                <span>{isEn ? 'Backend Configuration & Integrations' : 'Trạng thái Hạ tầng & Tích hợp Server'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {[
                  {
                    label: 'PostgreSQL / Neon DB',
                    ok: Boolean(systemStatus?.databaseConfigured),
                    detail: systemStatus?.databaseProvider || 'unconfigured',
                  },
                  {
                    label: 'Better Auth Secret (>= 32 chars)',
                    ok: Boolean(systemStatus?.betterAuthSecretConfigured),
                    detail: systemStatus?.betterAuthSecretConfigured ? 'Configured' : 'Missing / Too short',
                  },
                  {
                    label: 'Google OAuth (Sign-In)',
                    ok: Boolean(systemStatus?.googleOAuthConfigured),
                    detail: systemStatus?.googleOAuthConfigured ? 'Enabled' : 'Not configured',
                  },
                  {
                    label: 'Gmail SMTP (6-digit OTP)',
                    ok: Boolean(systemStatus?.gmailSmtpConfigured),
                    detail: systemStatus?.gmailSmtpConfigured ? 'Ready' : 'Not configured',
                  },
                  {
                    label: 'Server Gemini Key Fallback',
                    ok: Boolean(systemStatus?.geminiServerKeyConfigured),
                    detail: systemStatus?.geminiServerKeyConfigured ? 'Set' : 'Client BYOK only',
                  },
                  {
                    label: 'Runtime Environment',
                    ok: true,
                    detail: String(systemStatus?.runtimeEnv || 'unknown'),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                      isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#10121A] border-[#252938]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{item.label}</div>
                      <div className={`text-[10.5px] font-mono ${mutedText}`}>{item.detail}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        item.ok
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      {item.ok ? (isEn ? 'OK' : 'Sẵn sàng') : (isEn ? 'Off' : 'Chưa bật')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className={`rounded-2xl border overflow-hidden ${cardSurface}`}>
              <div className={`p-4 border-b font-bold text-sm ${isLight ? 'border-[#E2E8F0]' : 'border-[#252938]'}`}>
                {isEn ? 'Recent Project Audit Logs (30 latest)' : 'Nhật ký hoạt động Neon DB (30 bản ghi gần nhất)'}
              </div>
              {recentAuditLogs.length === 0 ? (
                <div className={`p-8 text-center text-xs ${subText}`}>
                  {isEn ? 'No audit events recorded yet.' : 'Chưa có nhật ký hoạt động nào.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr
                        className={`border-b text-[11px] uppercase tracking-wider ${
                          isLight ? 'bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]' : 'bg-[#10121A] border-[#232735] text-[#9CA3AF]'
                        }`}
                      >
                        <th className="py-2.5 px-4">{isEn ? 'Time' : 'Thời gian'}</th>
                        <th className="py-2.5 px-4">{isEn ? 'Action' : 'Hành động'}</th>
                        <th className="py-2.5 px-4">{isEn ? 'Project ID' : 'Mã Dự án'}</th>
                        <th className="py-2.5 px-4">{isEn ? 'Details' : 'Chi tiết'}</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-[#E2E8F0]' : 'divide-[#232735]'}`}>
                      {recentAuditLogs.map((log) => (
                        <tr key={log.id} className={isLight ? 'hover:bg-[#F8FAFC]' : 'hover:bg-[#191D2A]'}>
                          <td className={`py-2.5 px-4 font-mono text-[11px] ${mutedText}`}>
                            {new Date(log.createdAt).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className={`px-2 py-0.5 rounded font-mono text-[10.5px] font-bold ${
                              isLight ? 'bg-[#ECFEFF] text-[#0E7490]' : 'bg-[#00CAE0]/15 text-[#00CAE0]'
                            }`}>
                              {log.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-[11px]">{log.projectId}</td>
                          <td className={`py-2.5 px-4 text-[11px] truncate max-w-[340px] ${subText}`} title={formatAuditLogDetails(log.details, isEn)}>
                            {formatAuditLogDetails(log.details, isEn)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reset User Password Modal */}
      {resetTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resetBusy) setResetTarget(null);
          }}
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-4"
        >
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#151822] border-[#2A2E3D] text-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#00CAE0]" />
                <span>{isEn ? 'Reset User Password' : 'Đặt lại mật khẩu người dùng'}</span>
              </h3>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetTarget(null)}
                className={`p-1 rounded-lg cursor-pointer disabled:opacity-50 ${
                  isLight ? 'hover:bg-[#F1F5F9] text-[#475569]' : 'hover:bg-white/10 text-white'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className={`text-xs ${subText}`}>
              {resetTarget.name} ({resetTarget.email})
            </p>
            {resetModalError && (
              <div
                className={`p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs flex items-center gap-2 ${
                  isLight ? 'text-rose-700' : 'text-rose-400'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetModalError}</span>
              </div>
            )}
            <form onSubmit={handleConfirmResetPassword} className="space-y-3">
              <input
                type="text"
                required
                minLength={8}
                maxLength={128}
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                placeholder={isEn ? 'Enter new password (8–128 chars)' : 'Nhập mật khẩu mới (8–128 ký tự)'}
                className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${
                  isLight
                    ? 'bg-white border-[#CBD5E1] focus:border-[#00CAE0] text-[#0F172A]'
                    : 'bg-[#0F1118] border-[#2C303F] focus:border-[#00CAE0] text-white'
                }`}
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => setResetTarget(null)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                    isLight
                      ? 'border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
                      : 'border-[#323648] text-white hover:bg-white/5'
                  }`}
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </button>
                <button
                  type="submit"
                  disabled={resetBusy}
                  className="px-4 py-1.5 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {resetBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isEn ? 'Update Password' : 'Cập nhật mật khẩu'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteBusy) setDeleteTarget(null);
          }}
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-4"
        >
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#151822] border-[#2A2E3D] text-white'
            }`}
          >
            <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-rose-700' : 'text-rose-400'}`}>
              <Trash2 className="w-4 h-4" />
              <span>{isEn ? 'Confirm Delete Account' : 'Xác nhận xóa tài khoản'}</span>
            </h3>
            {deleteModalError && (
              <div
                className={`p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs flex items-center gap-2 ${
                  isLight ? 'text-rose-700' : 'text-rose-400'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteModalError}</span>
              </div>
            )}
            <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#CBD5E1]'}`}>
              {isEn
                ? `Delete ${deleteTarget.email} and all ${deleteTarget.projectCount} projects from Neon PostgreSQL? This action cannot be undone.`
                : `Xóa vĩnh viễn tài khoản ${deleteTarget.email} cùng toàn bộ ${deleteTarget.projectCount} dự án và phiên đăng nhập khỏi Neon DB? Không thể hoàn tác.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeleteTarget(null)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  isLight
                    ? 'border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
                    : 'border-[#323648] text-white hover:bg-white/5'
                }`}
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deleteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEn ? 'Delete Permanently' : 'Xóa sạch vĩnh viễn'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Single Project Confirmation Modal */}
      {deleteProjectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteProjectBusy) setDeleteProjectTarget(null);
          }}
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-4"
        >
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl ${
              isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#151822] border-[#2A2E3D] text-white'
            }`}
          >
            <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-rose-700' : 'text-rose-400'}`}>
              <Trash2 className="w-4 h-4" />
              <span>{isEn ? 'Delete Project Permanently' : 'Xóa vĩnh viễn dự án'}</span>
            </h3>
            {deleteProjectModalError && (
              <div
                className={`p-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs flex items-center gap-2 ${
                  isLight ? 'text-rose-700' : 'text-rose-400'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{deleteProjectModalError}</span>
              </div>
            )}
            <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#CBD5E1]'}`}>
              {isEn
                ? `Delete "${deleteProjectTarget.name}" (${formatBytesHuman(deleteProjectTarget.chunkBytes)} media chunks) from Neon PostgreSQL? This cannot be undone.`
                : `Xóa vĩnh viễn dự án "${deleteProjectTarget.name}" (${formatBytesHuman(deleteProjectTarget.chunkBytes)} dữ liệu media trên Neon DB)? Không thể hoàn tác.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleteProjectBusy}
                onClick={() => setDeleteProjectTarget(null)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  isLight
                    ? 'border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9]'
                    : 'border-[#323648] text-white hover:bg-white/5'
                }`}
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={deleteProjectBusy}
                onClick={handleConfirmDeleteProject}
                className="px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deleteProjectBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEn ? 'Delete Project' : 'Xóa dự án'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
