import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FolderKanban,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminDeleteUser,
  adminPurgeStaleProjects,
  adminResetUserPassword,
  getFullAdminDashboard,
  type AdminUserItem,
  type FullAdminDashboardResponse,
} from '../utils/projectDatabase';
import { getAuthInitials, type StudioAuthUser } from '../lib/authClient';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

interface AdminDashboardViewProps {
  currentUser: StudioAuthUser;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  onBackHome: () => void;
  onToast?: (msg: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  themeMode,
  language,
  onBackHome,
  onToast,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<FullAdminDashboardResponse | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reset Password Modal state
  const [resetTarget, setResetTarget] = useState<AdminUserItem | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetModalError, setResetModalError] = useState<string | null>(null);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
  const [purgeBusy, setPurgeBusy] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await getFullAdminDashboard();
    if (!res.ok) {
      setErrorMsg(res.error || (isEn ? 'Failed to load admin overview.' : 'Không thể tải dữ liệu quản trị.'));
      setData(null);
    } else {
      setData(res);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadDashboard();
  }, [currentUser.id]);

  const usersList = data?.users || [];
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.providers.some((p) => p.toLowerCase().includes(q))
    );
  }, [usersList, searchQuery]);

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
    const res = await adminResetUserPassword(resetTarget.id, resetPasswordInput);
    setResetBusy(false);
    if (!res.ok) {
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
    await loadDashboard();
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteModalError(null);
    const res = await adminDeleteUser(deleteTarget.id);
    setDeleteBusy(false);
    if (!res.ok) {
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
  };

  const stats = data?.stats || {
    totalUsers: 0,
    googleUsers: 0,
    emailUsers: 0,
    verifiedUsers: 0,
    totalProjects: 0,
    trashProjects: 0,
    orphanProjects: 0,
    rawProjects: 0,
  };
  const staleProjectsCount = (stats.trashProjects || 0) + (stats.orphanProjects || 0);

  const handlePurgeStaleProjects = async () => {
    setPurgeBusy(true);
    setErrorMsg(null);
    const res = await adminPurgeStaleProjects();
    setPurgeBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || (isEn ? 'Failed to clean up stale projects.' : 'Không thể dọn dự án cũ.'));
      return;
    }
    onToast?.(
      isEn
        ? `Removed ${res.deletedCount ?? 0} trashed/unowned project record(s) from Neon DB.`
        : `Đã dọn sạch ${res.deletedCount ?? 0} bản ghi thùng rác / chưa gán chủ trên Neon DB.`
    );
    await loadDashboard();
  };

  return (
    <div
      className={`flex-1 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-6 ${
        isLight ? 'bg-[#F1F5F9] text-[#0F172A]' : 'bg-[#0E1016] text-white'
      }`}
    >
      <div className="max-w-6xl w-full mx-auto space-y-5">
        {/* Top Admin Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border ${
            isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#151822] border-[#272B3A]'
          }`}
        >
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
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00CAE0] shrink-0" />
                <h1 className="text-base font-extrabold tracking-tight truncate">
                  {isEn ? 'TDOCUT Admin Dashboard' : 'Trang Quản Trị TDOCUT (/admin)'}
                </h1>
              </div>
              <p className={`text-[11px] truncate ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                {isEn
                  ? `Owner Console (${currentUser.email}) — Neon PostgreSQL live management`
                  : `Bảng quản lý bảo mật (${currentUser.email}) — Dữ liệu Neon PostgreSQL trực tiếp`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Refresh' : 'Làm mới dữ liệu'}</span>
          </button>
        </div>

        {errorMsg && (
          <div
            className={`p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs flex items-center gap-2 ${
              isLight ? 'text-rose-700' : 'text-rose-400'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Overview Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div
            className={`p-4 rounded-2xl border ${
              isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#151822] border-[#272B3A]'
            }`}
          >
            <div className={`flex items-center justify-between text-xs font-semibold ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
              <span>{isEn ? 'Total Users' : 'Tổng số người dùng'}</span>
              <Users className="w-4 h-4 text-[#00CAE0]" />
            </div>
            <div className="mt-2 text-2xl font-extrabold font-mono">{stats.totalUsers}</div>
            <div className="mt-1 text-[11px] text-emerald-500 font-medium">
              {stats.verifiedUsers} {isEn ? 'email verified' : 'tài khoản đã xác thực'}
            </div>
          </div>

          <div
            className={`p-4 rounded-2xl border ${
              isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#151822] border-[#272B3A]'
            }`}
          >
            <div className={`flex items-center justify-between text-xs font-semibold ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
              <span>{isEn ? 'Google vs Email Users' : 'Đăng nhập Google vs Email'}</span>
              <ShieldCheck className="w-4 h-4 text-[#00CAE0]" />
            </div>
            <div className="mt-2 flex items-baseline gap-3 font-mono">
              <span className={`text-2xl font-extrabold ${isLight ? 'text-blue-600' : 'text-blue-400'}`}>{stats.googleUsers}</span>
              <span className={`text-xs ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>Google</span>
              <span className="text-[#64748B]">/</span>
              <span className={`text-2xl font-extrabold ${isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'}`}>{stats.emailUsers}</span>
              <span className={`text-xs ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>Email</span>
            </div>
            <div className={`mt-1 text-[11px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
              {isEn ? 'Accounts linked across providers' : 'Phân bố phương thức xác thực'}
            </div>
          </div>

          <div
            className={`p-4 rounded-2xl border ${
              isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#151822] border-[#272B3A]'
            }`}
          >
            <div className={`flex items-center justify-between text-xs font-semibold ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
              <span>{isEn ? 'Active Projects (projects)' : 'Dự án đang hoạt động (projects)'}</span>
              <FolderKanban className="w-4 h-4 text-[#00CAE0]" />
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="text-2xl font-extrabold font-mono">{stats.totalProjects}</div>
              {staleProjectsCount > 0 && (
                <button
                  type="button"
                  disabled={purgeBusy}
                  onClick={handlePurgeStaleProjects}
                  className={`px-2.5 py-1 rounded-lg bg-[#00CAE0]/15 hover:bg-[#00CAE0]/25 border border-[#00CAE0]/40 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                    isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'
                  }`}
                >
                  {purgeBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                  <span>{isEn ? `Clean ${staleProjectsCount} stale` : `Dọn ${staleProjectsCount} rác/cũ`}</span>
                </button>
              )}
            </div>
            <div className={`mt-1 text-[11px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
              {staleProjectsCount > 0
                ? isEn
                  ? `Trash: ${stats.trashProjects || 0} · Legacy unowned: ${stats.orphanProjects || 0}`
                  : `Thùng rác: ${stats.trashProjects || 0} · Bản cũ chưa gán chủ: ${stats.orphanProjects || 0}`
                : isEn
                ? 'Synced cleanly on Neon PostgreSQL'
                : 'Lưu trữ đồng bộ trên Neon PostgreSQL'}
            </div>
          </div>
        </div>

        {/* Search & User Table Card */}
        <div
          className={`rounded-2xl border overflow-hidden ${
            isLight ? 'bg-white border-[#CBD5E1]' : 'bg-[#151822] border-[#272B3A]'
          }`}
        >
          <div
            className={`p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isLight ? 'border-[#E2E8F0]' : 'border-[#252938]'
            }`}
          >
            <div className="text-sm font-bold">
              {isEn ? `Registered Users (${filteredUsers.length})` : `Danh sách người dùng (${filteredUsers.length})`}
            </div>
            <div className="relative w-full sm:w-80">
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

          {loading ? (
            <div className={`p-10 flex items-center justify-center gap-2 text-xs ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
              <Loader2 className="w-4 h-4 animate-spin text-[#00CAE0]" />
              <span>{isEn ? 'Loading Neon DB records...' : 'Đang tải danh sách từ Neon DB...'}</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className={`p-10 text-center text-xs ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
              {isEn ? 'No matching users found.' : 'Không tìm thấy người dùng phù hợp.'}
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
                    <th className="py-3 px-4">{isEn ? 'User' : 'Avatar & Tên hiển thị'}</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">{isEn ? 'Provider' : 'Phương thức'}</th>
                    <th className="py-3 px-4">{isEn ? 'Status' : 'Xác thực'}</th>
                    <th className="py-3 px-4 text-center">{isEn ? 'Projects' : 'Số dự án'}</th>
                    <th className="py-3 px-4">{isEn ? 'Joined' : 'Ngày tham gia'}</th>
                    <th className="py-3 px-4 text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isLight ? 'divide-[#E2E8F0]' : 'divide-[#232735]'}`}>
                  {filteredUsers.map((u) => {
                    const isSelfAdmin = u.id === currentUser.id;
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
                            <span className="font-semibold truncate max-w-[160px]">{u.name}</span>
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
                          {u.emailVerified ? (
                            <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isEn ? 'Verified' : 'Đã xác thực'}</span>
                            </span>
                          ) : (
                            <span className="text-amber-500 font-medium">
                              {isEn ? 'Unverified' : 'Chưa xác thực'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center font-mono font-bold">
                          <span>{u.projectCount}</span>
                          {(u.trashCount || 0) > 0 && (
                            <span
                              title={isEn ? 'Projects in Trash' : 'Dự án nằm trong Thùng rác'}
                              className={`ml-1.5 text-[10px] font-medium ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}
                            >
                              (+{u.trashCount} {isEn ? 'trash' : 'rác'})
                            </span>
                          )}
                        </td>
                        <td className={`py-3 px-4 text-[11px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                          {new Date(u.createdAt).toLocaleDateString('vi-VN')}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setResetPasswordInput('');
                                setResetModalError(null);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                isLight
                                  ? 'bg-[#F8FAFC] hover:bg-[#ECFEFF] border-[#CBD5E1] text-[#0E7490]'
                                  : 'bg-[#1D2130] hover:bg-[#00CAE0]/15 border-[#2E3449] text-[#00CAE0]'
                              }`}
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>{isEn ? 'Reset PW' : 'Đặt lại MK'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSelfAdmin}
                              onClick={() => {
                                setDeleteTarget(u);
                                setDeleteModalError(null);
                              }}
                              title={isSelfAdmin ? 'Không thể tự xóa tài khoản quản trị đang dùng' : undefined}
                              className={`px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isLight ? 'text-rose-700' : 'text-rose-400'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{isEn ? 'Delete' : 'Xóa'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Reset User Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-4">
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
                onClick={() => setResetTarget(null)}
                className={`p-1 rounded-lg cursor-pointer ${
                  isLight ? 'hover:bg-[#F1F5F9] text-[#475569]' : 'hover:bg-white/10 text-white'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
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
                  onClick={() => setResetTarget(null)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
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
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/75 p-4">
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
                onClick={() => setDeleteTarget(null)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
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
    </div>
  );
};
