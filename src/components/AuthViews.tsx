import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  authClient,
  formatAuthErrorMessage,
  getAuthInitials,
  type StudioAuthUser,
} from '../lib/authClient';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

export type AuthViewMode =
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'reset-password'
  | 'profile';

export interface ParsedAuthLocation {
  view: AuthViewMode | null;
  resetToken: string;
  urlError: string;
  focusPassword: boolean;
}

const AUTH_ROUTE_PATHS: Record<AuthViewMode, string> = {
  login: '/login',
  register: '/register',
  'forgot-password': '/forgot-password',
  'reset-password': '/reset-password',
  profile: '/profile',
};

export function parseAuthRouteFromLocation(): ParsedAuthLocation {
  if (typeof window === 'undefined') {
    return { view: null, resetToken: '', urlError: '', focusPassword: false };
  }
  const path = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search || '');
  const resetToken = (params.get('token') || '').trim();
  const urlError = (params.get('error') || '').trim();
  const focusPassword = (window.location.hash || '').toLowerCase() === '#password';

  if (path === '/login' || path === '/sign-in') {
    return { view: 'login', resetToken: '', urlError, focusPassword: false };
  }
  if (path === '/register' || path === '/sign-up') {
    return { view: 'register', resetToken: '', urlError, focusPassword: false };
  }
  if (path === '/forgot-password') {
    return { view: 'forgot-password', resetToken: '', urlError, focusPassword: false };
  }
  if (path === '/reset-password') {
    return { view: 'reset-password', resetToken, urlError, focusPassword: false };
  }
  if (path === '/profile' || path === '/settings') {
    return { view: 'profile', resetToken: '', urlError, focusPassword };
  }
  return { view: null, resetToken: '', urlError: '', focusPassword: false };
}

export function syncAuthUrlPath(view: AuthViewMode | null, focusPassword: boolean = false): void {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  const currentPath = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const isCurrentlyAuthPath =
    currentPath === '/login' ||
    currentPath === '/sign-in' ||
    currentPath === '/register' ||
    currentPath === '/sign-up' ||
    currentPath === '/forgot-password' ||
    currentPath === '/reset-password' ||
    currentPath === '/profile' ||
    currentPath === '/settings';

  if (!view) {
    if (isCurrentlyAuthPath) {
      window.history.pushState({}, '', '/');
    }
    return;
  }

  const target = AUTH_ROUTE_PATHS[view] + (view === 'profile' && focusPassword ? '#password' : '');
  const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (view === 'reset-password' && currentPath === '/reset-password') {
    return;
  }
  if (currentFull !== target) {
    window.history.pushState({}, '', target);
  }
}

export interface StudioAuthNavbarControlProps {
  user: StudioAuthUser | null;
  isPending?: boolean;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  compact?: boolean;
  onOpenAuthView: (view: AuthViewMode, focusPassword?: boolean) => void;
  onSignOut: () => Promise<void>;
}

export const StudioAuthNavbarControl: React.FC<StudioAuthNavbarControlProps> = ({
  user,
  isPending,
  themeMode,
  language,
  compact = false,
  onOpenAuthView,
  onSignOut,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  if (isPending && !user) {
    return (
      <div
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${
          isLight ? 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B]' : 'bg-[#181A22] border-[#2B2E3C] text-[#9CA3AF]'
        }`}
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00CAE0]" />
        {!compact && <span className="hidden sm:inline">...</span>}
      </div>
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={() => onOpenAuthView('login')}
        data-testid="auth-navbar-login-btn"
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer shrink-0 ${
          isLight
            ? 'bg-white hover:bg-[#ECFEFF] text-[#0E7490] border-[#00B8CE]/50 hover:border-[#00CAE0]'
            : 'bg-[#181C26] hover:bg-[#1E2532] text-[#00CAE0] border-[#00CAE0]/40 hover:border-[#00CAE0]'
        }`}
        title={isEn ? 'Sign In or Sign Up' : 'Đăng nhập hoặc Đăng ký tài khoản'}
      >
        <LogIn className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isEn ? 'Sign In / Sign Up' : 'Đăng nhập / Đăng ký'}
        </span>
      </button>
    );
  }

  const initials = getAuthInitials(user.name, user.email);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        data-testid="auth-navbar-user-btn"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className={`flex items-center gap-2 px-2 py-1 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
          isLight
            ? 'bg-white hover:bg-[#F1F5F9] text-[#0F172A] border-[#CBD5E1]'
            : 'bg-[#181A22] hover:bg-[#222530] text-white border-[#2E3240]'
        }`}
      >
        {user.image ? (
          <img
            src={user.image}
            alt={user.name}
            className="w-6 h-6 rounded-full object-cover border border-[#00CAE0]/60 shrink-0"
          />
        ) : (
          <span className="w-6 h-6 rounded-full bg-[#00CAE0] text-[#071013] font-bold text-[10.5px] flex items-center justify-center shrink-0">
            {initials}
          </span>
        )}
        <span className="max-w-[110px] truncate hidden sm:inline">{user.name || user.email}</span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className={`absolute right-0 mt-1.5 w-60 rounded-xl border shadow-xl z-[120] overflow-hidden ${
            isLight
              ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
              : 'bg-[#161822] border-[#2B2F3E] text-white'
          }`}
        >
          <div
            className={`px-3.5 py-2.5 border-b ${
              isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#11131B] border-[#232735]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold truncate">{user.name || 'Creator'}</span>
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-emerald-500/15 text-emerald-500 shrink-0">
                  <ShieldCheck className="w-3 h-3" />
                  {isEn ? 'Verified' : 'Đã xác thực'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-amber-500/15 text-amber-500 shrink-0">
                  {isEn ? 'Unverified' : 'Chưa xác thực'}
                </span>
              )}
            </div>
            <div className={`text-[11px] truncate mt-0.5 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
              {user.email}
            </div>
          </div>

          <div className="p-1.5 space-y-0.5 text-xs">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenAuthView('profile', false);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222634]'
              }`}
            >
              <User className="w-3.5 h-3.5 text-[#00CAE0]" />
              <span>{isEn ? 'Account Profile' : 'Hồ sơ tài khoản'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenAuthView('profile', true);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222634]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#00CAE0]" />
              <span>{isEn ? 'Change Password' : 'Đổi mật khẩu'}</span>
            </button>

            <div className={`my-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#252936]'}`} />

            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={async () => {
                setSigningOut(true);
                try {
                  await onSignOut();
                  setMenuOpen(false);
                } finally {
                  setSigningOut(false);
                }
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left font-medium transition-colors cursor-pointer ${
                isLight ? 'text-rose-600 hover:bg-rose-50' : 'text-rose-400 hover:bg-rose-500/10'
              }`}
            >
              {signingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              <span>{isEn ? 'Sign Out' : 'Đăng xuất'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export interface AuthScreenModalProps {
  isOpen: boolean;
  view: AuthViewMode;
  resetToken: string;
  urlError?: string;
  focusPassword?: boolean;
  user: StudioAuthUser | null;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  onChangeView: (view: AuthViewMode, focusPassword?: boolean) => void;
  onClose: () => void;
  onAuthSuccess: (notice?: string) => Promise<void> | void;
}

export const AuthScreenModal: React.FC<AuthScreenModalProps> = ({
  isOpen,
  view,
  resetToken,
  urlError,
  focusPassword,
  user,
  themeMode,
  language,
  onChangeView,
  onClose,
  onAuthSuccess,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [profileName, setProfileName] = useState(user?.name || '');

  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setErrorMsg(urlError ? formatAuthErrorMessage({ code: urlError, message: urlError }, isEn) : null);
    setSuccessMsg(null);
    setPassword('');
    setConfirmPassword('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
  }, [view, urlError, isEn]);

  useEffect(() => {
    if (user?.name) {
      setProfileName(user.name);
    }
  }, [user?.name]);

  useEffect(() => {
    if (isOpen && view === 'profile' && focusPassword) {
      const t = setTimeout(() => {
        passwordInputRef.current?.focus();
      }, 120);
      return () => clearTimeout(t);
    }
  }, [isOpen, view, focusPassword]);

  if (!isOpen) return null;

  const inputClass = `w-full px-3 py-2 rounded-lg border text-xs outline-none transition-colors ${
    isLight
      ? 'bg-white border-[#CBD5E1] focus:border-[#00CAE0] text-[#0F172A] placeholder:text-[#94A3B8]'
      : 'bg-[#0F1118] border-[#2C303F] focus:border-[#00CAE0] text-white placeholder:text-[#6B7280]'
  }`;

  const labelClass = `block text-[11px] font-semibold mb-1 ${
    isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'
  }`;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg(isEn ? 'Please enter both email and password.' : 'Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      await onAuthSuccess(isEn ? 'Signed in successfully!' : 'Đăng nhập thành công!');
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!name.trim() || !email.trim() || !password) {
      setErrorMsg(isEn ? 'Please complete all fields.' : 'Vui lòng điền đầy đủ họ tên, email và mật khẩu.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg(isEn ? 'Password must be at least 8 characters.' : 'Mật khẩu phải có ít nhất 8 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(isEn ? 'Password confirmation does not match.' : 'Mật khẩu xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const callbackURL = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
      const { error } = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
        callbackURL,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      await onAuthSuccess(
        isEn
          ? 'Account created! A verification email has been sent to your inbox.'
          : 'Tạo tài khoản thành công! Email xác thực đã được gửi tới hộp thư của bạn.'
      );
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!email.trim()) {
      setErrorMsg(isEn ? 'Please enter your registered email.' : 'Vui lòng nhập địa chỉ email đã đăng ký.');
      return;
    }
    setBusy(true);
    try {
      const redirectTo =
        typeof window !== 'undefined'
          ? `${window.location.origin}/reset-password`
          : 'http://localhost:3000/reset-password';
      const { error } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      setSuccessMsg(
        isEn
          ? 'If an account matches this email, we have sent a password reset link via Gmail SMTP. Please check your inbox and spam folder.'
          : 'Nếu email tồn tại trong hệ thống, liên kết đặt lại mật khẩu đã được gửi qua Gmail. Vui lòng kiểm tra Hộp thư đến (hoặc Spam).'
      );
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!resetToken) {
      setErrorMsg(
        isEn
          ? 'Reset token is missing from URL. Please click the link from your email again.'
          : 'Thiếu token đặt lại mật khẩu trên URL. Vui lòng mở lại liên kết trong email.'
      );
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg(isEn ? 'New password must be at least 8 characters.' : 'Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg(isEn ? 'Passwords do not match.' : 'Mật khẩu xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await authClient.resetPassword({
        newPassword,
        token: resetToken,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      setSuccessMsg(
        isEn
          ? 'Your password has been reset! You can now sign in with your new password.'
          : 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.'
      );
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProfileName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profileName.trim()) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const { error } = await authClient.updateUser({
        name: profileName.trim(),
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      await onAuthSuccess(isEn ? 'Profile updated!' : 'Đã cập nhật thông tin hồ sơ!');
      setSuccessMsg(isEn ? 'Profile display name saved.' : 'Đã lưu tên hiển thị mới.');
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user?.email) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const callbackURL = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
      const { error } = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      setSuccessMsg(
        isEn
          ? `Verification link sent to ${user.email}.`
          : `Đã gửi liên kết xác thực tới ${user.email}.`
      );
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!currentPassword || !newPassword) {
      setErrorMsg(isEn ? 'Please enter current and new passwords.' : 'Vui lòng nhập mật khẩu cũ và mật khẩu mới.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg(isEn ? 'New password must be at least 8 characters.' : 'Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg(isEn ? 'Password confirmation does not match.' : 'Mật khẩu mới xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSuccessMsg(
        isEn
          ? 'Password changed successfully! A confirmation email has been sent.'
          : 'Đổi mật khẩu thành công! Email thông báo bảo mật đã được gửi.'
      );
      await onAuthSuccess();
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const activeMode: AuthViewMode = view === 'profile' && !user ? 'login' : view;

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'TDO CUT Account Authentication' : 'Tài khoản TDO CUT Studio'}
    >
      <div
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden my-auto ${
          isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14161F] border-[#292D3C] text-white'
        }`}
      >
        {/* Top Modal Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b ${
            isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#10121A] border-[#232735]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/logo.png"
              alt="TDO CUT"
              className="w-7 h-7 rounded-lg object-contain bg-white p-0.5 shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">
                TDO <span className="text-[#00CAE0]">CUT</span> Account
              </div>
              <div className={`text-[10.5px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                {activeMode === 'login' && (isEn ? 'Sign in to sync projects & workspaces' : 'Đăng nhập đồng bộ dự án đám mây')}
                {activeMode === 'register' && (isEn ? 'Create your TDO CUT Studio account' : 'Tạo tài khoản TDO CUT Studio')}
                {activeMode === 'forgot-password' && (isEn ? 'Recover access via Gmail verification' : 'Khôi phục mật khẩu qua Email')}
                {activeMode === 'reset-password' && (isEn ? 'Choose a new strong password' : 'Thiết lập mật khẩu mới')}
                {activeMode === 'profile' && (isEn ? 'Profile details & security settings' : 'Thông tin cá nhân & Đổi mật khẩu')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Đóng'}
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              isLight ? 'text-[#64748B] hover:bg-[#E2E8F0]' : 'text-[#9CA3AF] hover:bg-[#232736] hover:text-white'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Switch Tabs for Login / Register */}
        {(activeMode === 'login' || activeMode === 'register') && (
          <div
            className={`grid grid-cols-2 p-1 mx-5 mt-4 rounded-xl border ${
              isLight ? 'bg-[#F1F5F9] border-[#E2E8F0]' : 'bg-[#0F1118] border-[#252836]'
            }`}
          >
            <button
              type="button"
              onClick={() => onChangeView('login')}
              className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeMode === 'login'
                  ? 'bg-[#00CAE0] text-[#071013] shadow-xs'
                  : isLight
                  ? 'text-[#475569] hover:text-[#0F172A]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{isEn ? 'Sign In' : 'Đăng nhập'}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeView('register')}
              className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeMode === 'register'
                  ? 'bg-[#00CAE0] text-[#071013] shadow-xs'
                  : isLight
                  ? 'text-[#475569] hover:text-[#0F172A]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{isEn ? 'Sign Up' : 'Đăng ký'}</span>
            </button>
          </div>
        )}

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-500 text-xs leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* VIEW 1: LOGIN */}
          {activeMode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className={labelClass}>{isEn ? 'Email Address' : 'Địa chỉ Email'}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={inputClass}
                  autoComplete="email"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={`text-[11px] font-semibold ${isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'}`}>
                    {isEn ? 'Password' : 'Mật khẩu'}
                  </label>
                  <button
                    type="button"
                    onClick={() => onChangeView('forgot-password')}
                    className="text-[11px] font-semibold text-[#00CAE0] hover:underline cursor-pointer"
                  >
                    {isEn ? 'Forgot password?' : 'Quên mật khẩu?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputClass} pr-9`}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#00CAE0] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                <span>{isEn ? 'Sign In Now' : 'Đăng nhập'}</span>
              </button>
            </form>
          )}

          {/* VIEW 2: REGISTER */}
          {activeMode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className={labelClass}>{isEn ? 'Full Name' : 'Tên hiển thị'}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isEn ? 'Alex Creator' : 'Nguyễn Văn A'}
                  className={inputClass}
                  autoComplete="name"
                />
              </div>

              <div>
                <label className={labelClass}>{isEn ? 'Email Address' : 'Địa chỉ Email'}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={inputClass}
                  autoComplete="email"
                />
              </div>

              <div>
                <label className={labelClass}>{isEn ? 'Password (min 8 chars)' : 'Mật khẩu (tối thiểu 8 ký tự)'}</label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputClass} pr-9`}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#00CAE0] cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className={labelClass}>{isEn ? 'Confirm Password' : 'Xác nhận mật khẩu'}</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                  autoComplete="new-password"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                <span>{isEn ? 'Create Account & Enter Studio' : 'Đăng ký & Vào Studio'}</span>
              </button>
            </form>
          )}

          {/* VIEW 3: FORGOT PASSWORD */}
          {activeMode === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} className="space-y-3.5">
              <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                {isEn
                  ? 'Enter your account email. We will send a secure password reset link to your Gmail inbox.'
                  : 'Nhập email tài khoản của bạn. Hệ thống sẽ gửi liên kết đặt lại mật khẩu qua Gmail SMTP.'}
              </p>

              <div>
                <label className={labelClass}>{isEn ? 'Registered Email' : 'Email đã đăng ký'}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                <span>{isEn ? 'Send Reset Link' : 'Gửi link đặt lại mật khẩu'}</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeView('login')}
                className="w-full py-2 rounded-lg text-xs font-semibold text-[#00CAE0] hover:underline flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isEn ? 'Back to Sign In' : 'Quay lại Đăng nhập'}</span>
              </button>
            </form>
          )}

          {/* VIEW 4: RESET PASSWORD */}
          {activeMode === 'reset-password' && (
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              <div>
                <label className={labelClass}>{isEn ? 'New Password (min 8 chars)' : 'Mật khẩu mới (tối thiểu 8 ký tự)'}</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>{isEn ? 'Confirm New Password' : 'Xác nhận mật khẩu mới'}</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{isEn ? 'Reset Password' : 'Cập nhật mật khẩu mới'}</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeView('login')}
                className="w-full py-2 rounded-lg text-xs font-semibold text-[#00CAE0] hover:underline flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isEn ? 'Go to Sign In' : 'Đi tới Đăng nhập'}</span>
              </button>
            </form>
          )}

          {/* VIEW 5: PROFILE & CHANGE PASSWORD */}
          {activeMode === 'profile' && user && (
            <div className="space-y-4">
              {/* Account Card */}
              <div
                className={`p-3.5 rounded-xl border flex items-center gap-3 ${
                  isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#10121A] border-[#252936]'
                }`}
              >
                <span className="w-11 h-11 rounded-full bg-[#00CAE0] text-[#071013] font-extrabold text-sm flex items-center justify-center shrink-0">
                  {getAuthInitials(user.name, user.email)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold truncate">{user.name || 'Creator'}</div>
                  <div className={`text-xs truncate ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                    {user.email}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {user.emailVerified ? (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-500">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {isEn ? 'Email Verified' : 'Email đã xác thực'}
                      </span>
                    ) : (
                      <>
                        <span className="text-[10.5px] font-semibold text-amber-500">
                          {isEn ? 'Email not verified' : 'Chưa xác thực email'}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleResendVerification}
                          className="text-[10.5px] font-bold text-[#00CAE0] hover:underline cursor-pointer"
                        >
                          {isEn ? 'Send verification link' : 'Gửi lại email xác nhận'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Update Display Name */}
              <form onSubmit={handleUpdateProfileName} className="space-y-2">
                <label className={labelClass}>{isEn ? 'Display Name' : 'Tên hiển thị'}</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className={inputClass}
                  />
                  <button
                    type="submit"
                    disabled={busy || !profileName.trim() || profileName.trim() === user.name}
                    className="px-3.5 py-2 rounded-lg bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {isEn ? 'Save' : 'Lưu'}
                  </button>
                </div>
              </form>

              <div className={`border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#252936]'}`} />

              {/* Change Password Section */}
              <form onSubmit={handleChangePassword} className="space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <KeyRound className="w-3.5 h-3.5 text-[#00CAE0]" />
                  <span>{isEn ? 'Change Password' : 'Đổi mật khẩu'}</span>
                </div>

                <div>
                  <label className={labelClass}>{isEn ? 'Current Password' : 'Mật khẩu hiện tại'}</label>
                  <input
                    ref={passwordInputRef}
                    type={showPass ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputClass}
                    autoComplete="current-password"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className={labelClass}>{isEn ? 'New Password' : 'Mật khẩu mới'}</label>
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                      autoComplete="new-password"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{isEn ? 'Confirm New' : 'Xác nhận mới'}</label>
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputClass}
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={revokeOtherSessions}
                      onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                      className="accent-[#00CAE0]"
                    />
                    <span className={isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}>
                      {isEn ? 'Sign out other devices' : 'Đăng xuất các thiết bị khác'}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="text-[#00CAE0] font-semibold cursor-pointer"
                  >
                    {showPass ? (isEn ? 'Hide' : 'Ẩn') : (isEn ? 'Show' : 'Hiện')}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  <span>{isEn ? 'Update Password' : 'Xác nhận đổi mật khẩu'}</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
