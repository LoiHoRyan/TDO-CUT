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
  Shield,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  authClient,
  formatAuthErrorMessage,
  getAuthInitials,
  getStoredAuthBearerToken,
  isDesktopAuthFlowRequested,
  markDesktopAuthFlowPending,
  type StudioAuthUser,
} from '../lib/authClient';
import {
  isDesktopAppShell,
  resolveCloudApiUrl,
  sendDesktopHostCommand,
  shouldRouteCloudApisToVercel,
} from '../lib/apiBase';
import type { AppLanguage, StudioThemeMode } from '../utils/timelineEngine';

export const ADMIN_OWNER_EMAIL = 'hophucloihpl@gmail.com';

export function isAdminAccountEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === ADMIN_OWNER_EMAIL;
}

export type AuthViewMode =
  | 'login'
  | 'register'
  | 'verify-otp'
  | 'forgot-password'
  | 'reset-password'
  | 'profile';

export interface ParsedAuthLocation {
  view: AuthViewMode | null;
  resetToken: string;
  otpEmail: string;
  otpCode: string;
  otpType: string;
  isAdminRoute: boolean;
  acceptInvite: string;
  confirmTransfer: string;
  transferSide: 'source' | 'target' | '';
  adminOtp: string;
  urlError: string;
  focusPassword: boolean;
}

const AUTH_ROUTE_PATHS: Record<AuthViewMode, string> = {
  login: '/login',
  register: '/register',
  'verify-otp': '/verify-otp',
  'forgot-password': '/forgot-password',
  'reset-password': '/reset-password',
  profile: '/profile',
};

export function parseAuthRouteFromLocation(): ParsedAuthLocation {
  if (typeof window === 'undefined') {
    return {
      view: null,
      resetToken: '',
      otpEmail: '',
      otpCode: '',
      otpType: '',
      isAdminRoute: false,
      acceptInvite: '',
      confirmTransfer: '',
      transferSide: '',
      adminOtp: '',
      urlError: '',
      focusPassword: false,
    };
  }
  const path = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search || '');
  const resetToken = (params.get('token') || '').trim();
  const otpEmail = (params.get('email') || '').trim();
  const otpCode = (params.get('otp') || '').replace(/\D/g, '').slice(0, 6);
  const otpType = (params.get('type') || '').trim();
  const acceptInvite = (params.get('acceptInvite') || '').trim();
  const confirmTransfer = (params.get('confirmTransfer') || '').trim();
  const rawSide = (params.get('side') || '').trim().toLowerCase();
  const transferSide = rawSide === 'source' ? 'source' : rawSide === 'target' ? 'target' : '';
  const urlError = (params.get('error') || '').trim();
  const focusPassword = (window.location.hash || '').toLowerCase() === '#password';

  if (path === '/admin') {
    return {
      view: null,
      resetToken: '',
      otpEmail: '',
      otpCode: '',
      otpType: '',
      isAdminRoute: true,
      acceptInvite,
      confirmTransfer,
      transferSide,
      adminOtp: otpCode,
      urlError,
      focusPassword: false,
    };
  }
  if (path === '/login' || path === '/sign-in') {
    return { view: 'login', resetToken: '', otpEmail: '', otpCode: '', otpType: '', isAdminRoute: false, acceptInvite: '', confirmTransfer: '', transferSide: '', adminOtp: '', urlError, focusPassword: false };
  }
  if (path === '/register' || path === '/sign-up') {
    return { view: 'register', resetToken: '', otpEmail: '', otpCode: '', otpType: '', isAdminRoute: false, acceptInvite: '', confirmTransfer: '', transferSide: '', adminOtp: '', urlError, focusPassword: false };
  }
  if (path === '/verify-otp') {
    if (otpType === 'forget-password') {
      return {
        view: 'forgot-password',
        resetToken: '',
        otpEmail,
        otpCode,
        otpType,
        isAdminRoute: false,
        acceptInvite: '',
        confirmTransfer: '',
        transferSide: '',
        adminOtp: '',
        urlError,
        focusPassword: false,
      };
    }
    return {
      view: 'verify-otp',
      resetToken: '',
      otpEmail,
      otpCode,
      otpType,
      isAdminRoute: false,
      acceptInvite: '',
      confirmTransfer: '',
      transferSide: '',
      adminOtp: '',
      urlError,
      focusPassword: false,
    };
  }
  if (path === '/forgot-password') {
    return { view: 'forgot-password', resetToken: '', otpEmail, otpCode, otpType, isAdminRoute: false, acceptInvite: '', confirmTransfer: '', transferSide: '', adminOtp: '', urlError, focusPassword: false };
  }
  if (path === '/reset-password') {
    return { view: 'reset-password', resetToken, otpEmail: '', otpCode: '', otpType: '', isAdminRoute: false, acceptInvite: '', confirmTransfer: '', transferSide: '', adminOtp: '', urlError, focusPassword: false };
  }
  if (path === '/profile' || path === '/settings') {
    return { view: 'profile', resetToken: '', otpEmail: '', otpCode: '', otpType: '', isAdminRoute: false, acceptInvite: '', confirmTransfer: '', transferSide: '', adminOtp: '', urlError, focusPassword };
  }
  return { view: null, resetToken: '', otpEmail: '', otpCode: '', otpType: '', isAdminRoute: false, acceptInvite, confirmTransfer, transferSide, adminOtp: otpCode, urlError, focusPassword: false };
}

export function syncAuthUrlPath(view: AuthViewMode | null, focusPassword: boolean = false): void {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  const currentPath = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const isCurrentlyAuthPath =
    currentPath === '/login' ||
    currentPath === '/sign-in' ||
    currentPath === '/register' ||
    currentPath === '/sign-up' ||
    currentPath === '/verify-otp' ||
    currentPath === '/forgot-password' ||
    currentPath === '/reset-password' ||
    currentPath === '/profile' ||
    currentPath === '/settings';

  if (!view) {
    if (isCurrentlyAuthPath) {
      const searchParams = new URLSearchParams(window.location.search || '');
      const preservedDesktop = new URLSearchParams();
      if (searchParams.get('desktop') === '1') preservedDesktop.set('desktop', '1');
      if (searchParams.get('desktop_auth') === '1') preservedDesktop.set('desktop_auth', '1');
      if (searchParams.get('desktop_auth_callback') === '1') preservedDesktop.set('desktop_auth_callback', '1');
      const qs = preservedDesktop.toString();
      window.history.pushState({}, '', qs ? `/?${qs}` : '/');
    }
    return;
  }

  if (view === 'verify-otp' && currentPath === '/verify-otp') {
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
  isAdminOverride?: boolean;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  compact?: boolean;
  onOpenAuthView: (view: AuthViewMode, focusPassword?: boolean) => void;
  onOpenAdmin?: () => void;
  onSignOut: () => Promise<void>;
}

export const StudioAuthNavbarControl: React.FC<StudioAuthNavbarControlProps> = ({
  user,
  isPending,
  isAdminOverride,
  themeMode,
  language,
  compact = false,
  onOpenAuthView,
  onOpenAdmin,
  onSignOut,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('touchstart', handleOutside);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('touchstart', handleOutside);
    };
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
        <>
          <div
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 z-[190] bg-black/45 backdrop-blur-[1px] sm:hidden"
          />
          <div
            role="menu"
            className={`fixed inset-x-3 top-14 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-1.5 w-auto sm:w-64 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-76px)] overflow-y-auto rounded-2xl sm:rounded-xl border shadow-2xl z-[200] ${
              isLight
                ? 'bg-white border-[#CBD5E1] text-[#0F172A]'
                : 'bg-[#161822] border-[#2B2F3E] text-white'
            }`}
          >
            <div
              className={`px-3.5 py-3 sm:py-2.5 border-b ${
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
              <div className={`text-[11px] break-all mt-0.5 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                {user.email}
              </div>
            </div>

            <div className="p-2 sm:p-1.5 space-y-1 sm:space-y-0.5 text-xs">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAuthView('profile', false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 sm:px-2.5 sm:py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222634]'
                }`}
              >
                <User className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#00CAE0] shrink-0" />
                <span>{isEn ? 'Account Profile' : 'Hồ sơ tài khoản'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAuthView('profile', true);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 sm:px-2.5 sm:py-2 rounded-lg text-left transition-colors cursor-pointer ${
                  isLight ? 'hover:bg-[#F1F5F9]' : 'hover:bg-[#222634]'
                }`}
              >
                <KeyRound className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#00CAE0] shrink-0" />
                <span>{isEn ? 'Change Password' : 'Đổi mật khẩu'}</span>
              </button>

              {(isAdminOverride !== undefined ? isAdminOverride : isAdminAccountEmail(user.email)) && onOpenAdmin && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAdmin();
                  }}
                  data-testid="auth-navbar-admin-btn"
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 sm:px-2.5 sm:py-2 rounded-lg text-left font-semibold transition-colors cursor-pointer ${
                    isLight ? 'hover:bg-[#ECFEFF] text-[#0E7490]' : 'hover:bg-[#00CAE0]/15 text-[#00CAE0]'
                  }`}
                >
                  <Shield className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#00CAE0] shrink-0" />
                  <span>{isEn ? 'Admin Console (/admin)' : 'Quản trị hệ thống (/admin)'}</span>
                </button>
              )}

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
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 sm:px-2.5 sm:py-2 rounded-lg text-left font-medium transition-colors cursor-pointer ${
                  isLight ? 'text-rose-600 hover:bg-rose-50' : 'text-rose-400 hover:bg-rose-500/10'
                }`}
              >
                {signingOut ? (
                  <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin shrink-0" />
                ) : (
                  <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                )}
                <span>{isEn ? 'Sign Out' : 'Đăng xuất'}</span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export interface AuthScreenModalProps {
  isOpen: boolean;
  view: AuthViewMode;
  resetToken: string;
  initialOtpEmail?: string;
  initialOtpCode?: string;
  initialOtpType?: string;
  urlError?: string;
  focusPassword?: boolean;
  user: StudioAuthUser | null;
  themeMode: StudioThemeMode;
  language: AppLanguage;
  onChangeView: (view: AuthViewMode, focusPassword?: boolean) => void;
  onOpenLegalPage?: (page: 'terms' | 'privacy') => void;
  onClose: () => void;
  onAuthSuccess: (notice?: string) => Promise<void> | void;
}

export const AuthScreenModal: React.FC<AuthScreenModalProps> = ({
  isOpen,
  view,
  resetToken,
  initialOtpEmail = '',
  initialOtpCode = '',
  initialOtpType = '',
  urlError,
  focusPassword,
  user,
  themeMode,
  language,
  onChangeView,
  onOpenLegalPage,
  onClose,
  onAuthSuccess,
}) => {
  const isEn = language === 'en';
  const isLight = themeMode === 'light';

  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialOtpEmail || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileTab, setProfileTab] = useState<'info' | 'password'>(() =>
    focusPassword ? 'password' : 'info'
  );
  const [otpEmail, setOtpEmail] = useState(initialOtpEmail || '');
  const [otpCode, setOtpCode] = useState(initialOtpCode || '');
  const [forgotOtpSent, setForgotOtpSent] = useState(
    Boolean(initialOtpType === 'forget-password' && initialOtpEmail && initialOtpCode)
  );
  const [hasCredentialPassword, setHasCredentialPassword] = useState<boolean | null>(null);
  const [accountStatusLoading, setAccountStatusLoading] = useState(false);
  const [linkedProviders, setLinkedProviders] = useState<string[]>([]);

  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPasswordRecoveryHint, setShowPasswordRecoveryHint] = useState(false);

  const passwordInputRef = useRef<HTMLInputElement>(null);
  const autoVerifiedLinkRef = useRef<string>('');
  const closeTimeoutRef = useRef<number | null>(null);
  const prevIsOpenRef = useRef<boolean>(isOpen);
  const prevUserIdRef = useRef<string | null>(user?.id || null);

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    const prevUid = prevUserIdRef.current;
    const curUid = user?.id || null;
    prevIsOpenRef.current = isOpen;
    prevUserIdRef.current = curUid;

    const justClosed = wasOpen && !isOpen;
    const justSignedOut = Boolean(prevUid && !curUid);
    if (justClosed || justSignedOut) {
      setName('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setOtpEmail('');
      setOtpCode('');
      setForgotOtpSent(false);
      setShowPass(false);
      setErrorMsg(null);
      setSuccessMsg(null);
      setShowPasswordRecoveryHint(false);
      if (justSignedOut) {
        setHasCredentialPassword(null);
        setLinkedProviders([]);
        setProfileName('');
      }
    }
  }, [isOpen, user?.id]);

  useEffect(() => {
    if (!isOpen && closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, [isOpen]);

  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;
  useEffect(() => {
    setErrorMsg(urlError ? formatAuthErrorMessage({ code: urlError, message: urlError }, isEn) : null);
  }, [urlError, isEn]);

  useEffect(() => {
    setShowPasswordRecoveryHint(false);
    if (!urlError) setErrorMsg(null);
    if (view !== 'verify-otp') {
      setSuccessMsg(null);
    }
    setPassword('');
    setConfirmPassword('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    if (view === 'forgot-password' && initialOtpType === 'forget-password' && initialOtpEmail) {
      setEmail(initialOtpEmail);
      setOtpCode(initialOtpCode || '');
      setForgotOtpSent(true);
    } else if (view === 'verify-otp' && initialOtpEmail) {
      setOtpEmail(initialOtpEmail);
      if (initialOtpCode) setOtpCode(initialOtpCode);
    } else {
      setOtpCode('');
      setForgotOtpSent(false);
    }
  }, [view, urlError, initialOtpEmail, initialOtpCode, initialOtpType]);

  // Auto-verify 6-digit OTP when arriving from Gmail "Xác thực ngay" (/verify-otp?email=...&otp=...)
  useEffect(() => {
    if (!isOpen || view !== 'verify-otp') return;
    const cleanEmail = (initialOtpEmail || '').trim();
    const cleanOtp = (initialOtpCode || '').replace(/\D/g, '').slice(0, 6);
    if (!cleanEmail || cleanOtp.length !== 6) return;
    if (initialOtpType === 'forget-password') return;

    const sig = `${cleanEmail}:${cleanOtp}`;
    if (autoVerifiedLinkRef.current === sig) return;
    autoVerifiedLinkRef.current = sig;

    let active = true;
    setOtpEmail(cleanEmail);
    setOtpCode(cleanOtp);
    setBusy(true);
    setErrorMsg(null);
    authClient.emailOtp
      .verifyEmail({ email: cleanEmail, otp: cleanOtp })
      .then(async ({ error }) => {
        if (!active) return;
        if (error) {
          setErrorMsg(formatAuthErrorMessage(error, isEnRef.current));
          return;
        }
        await onAuthSuccess(isEnRef.current ? 'Email verified successfully!' : 'Xác thực email thành công!');
        if (!active) return;
        setSuccessMsg(
          isEnRef.current
            ? 'Email verified! Entering TDOCUT Studio...'
            : 'Email đã được xác thực thành công! Đang đưa bạn vào TDOCUT...'
        );
        if (closeTimeoutRef.current !== null) {
          window.clearTimeout(closeTimeoutRef.current);
        }
        closeTimeoutRef.current = window.setTimeout(() => {
          closeTimeoutRef.current = null;
          onClose();
        }, 900);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(formatAuthErrorMessage(err, isEnRef.current));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
        closeTimeoutRef.current = null;
      }
    };
  }, [isOpen, view, initialOtpEmail, initialOtpCode, initialOtpType]);

  // Check whether signed-in user has credential password or OAuth-only account
  useEffect(() => {
    if (!isOpen || view !== 'profile' || !user?.id) return;
    let active = true;
    setAccountStatusLoading(true);
    const token = getStoredAuthBearerToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(resolveCloudApiUrl('/api/auth/account-status'), {
      credentials: shouldRouteCloudApisToVercel() ? 'omit' : 'include',
      headers,
    })
      .then(async (r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json?.ok) return;
        setHasCredentialPassword(Boolean(json.hasPassword));
        setLinkedProviders(Array.isArray(json.providers) ? json.providers : []);
      })
      .catch(() => {
        if (!active) return;
        setHasCredentialPassword(null);
      })
      .finally(() => {
        if (active) setAccountStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, view, user?.id]);

  useEffect(() => {
    if (user?.name) {
      setProfileName(user.name);
    }
  }, [user?.name]);

  useEffect(() => {
    if (isOpen && view === 'profile') {
      setProfileTab(focusPassword ? 'password' : 'info');
      if (focusPassword) {
        const t = setTimeout(() => {
          passwordInputRef.current?.focus();
        }, 120);
        return () => clearTimeout(t);
      }
    }
  }, [isOpen, view, focusPassword]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onClose]);

  if (!isOpen) return null;

  const inputClass = `w-full px-3 py-2 rounded-lg border text-xs outline-none transition-colors ${
    isLight
      ? 'bg-white border-[#CBD5E1] focus:border-[#00CAE0] text-[#0F172A] placeholder:text-[#94A3B8]'
      : 'bg-[#0F1118] border-[#2C303F] focus:border-[#00CAE0] text-white placeholder:text-[#6B7280] [color-scheme:dark] [&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_#0F1118] [&:-webkit-autofill]:[-webkit-text-fill-color:#FFFFFF]'
  }`;

  const labelClass = `block text-[11px] font-semibold mb-1 ${
    isLight ? 'text-[#334155]' : 'text-[#CBD5E1]'
  }`;

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowPasswordRecoveryHint(false);
    setBusy(true);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
      const inDesktopShell = isDesktopAppShell();
      if (inDesktopShell) {
        const cloudDesktopLoginUrl = 'https://tdocut.vercel.app/login?desktop=1';
        const openedNatively = sendDesktopHostCommand('open-external-url', { url: cloudDesktopLoginUrl });
        if (!openedNatively && typeof window !== 'undefined') {
          window.open(cloudDesktopLoginUrl, '_blank', 'noopener,noreferrer');
        }
        setSuccessMsg(
          isEn
            ? 'Opened Google Sign-In in your Windows browser. After signing in, Windows will return you directly to TDOCUT Desktop.'
            : 'Đã mở trang Đăng nhập Google trên trình duyệt Windows. Sau khi đăng nhập xong, hệ thống sẽ tự động đưa bạn quay lại TDOCUT Desktop.'
        );
        setBusy(false);
        return;
      }

      const desktopMode = isDesktopAuthFlowRequested();
      if (desktopMode) {
        markDesktopAuthFlowPending(true);
      }
      const isLocalLoopback = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      const canUseWebOrigin = !isLocalLoopback || typeof window === 'undefined';
      const callbackBase = desktopMode ? `${origin}/?desktop=1` : origin;
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL: callbackBase,
        errorCallbackURL: `${origin}/login`,
      });
      if (result?.error) {
        if (!canUseWebOrigin) {
          const cloudLoginUrl = 'https://tdocut.vercel.app/login?desktop=1';
          if (typeof window !== 'undefined') {
            window.open(cloudLoginUrl, '_blank', 'noopener,noreferrer');
          }
          setSuccessMsg(
            isEn
              ? 'Opened TDOCUT Google Sign-In in your browser. Complete sign-in there to return directly to Desktop!'
              : 'Đã mở trang Đăng nhập Google trên trình duyệt. Hãy hoàn tất để tự động quay lại TDOCUT Desktop!'
          );
          setBusy(false);
          return;
        }
        setErrorMsg(formatAuthErrorMessage(result.error, isEn));
        setBusy(false);
        return;
      }
      const redirectUrl = (result?.data as { url?: string } | undefined)?.url;
      if (redirectUrl && typeof window !== 'undefined') {
        window.location.assign(redirectUrl);
      } else {
        setErrorMsg(
          isEn
            ? 'Google Sign-In did not return a redirect URL. Please try again.'
            : 'Không nhận được đường dẫn chuyển hướng Đăng nhập Google. Vui lòng thử lại.'
        );
        setBusy(false);
      }
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
      setBusy(false);
    }
  };

  const renderGoogleOAuthBlock = () => (
    <div className="space-y-3 pt-1">
      <div className="flex items-center gap-2.5 text-[11px]">
        <div className={`flex-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#262B38]'}`} />
        <span className={isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}>
          {isEn ? 'or' : 'hoặc'}
        </span>
        <div className={`flex-1 border-t ${isLight ? 'border-[#E2E8F0]' : 'border-[#262B38]'}`} />
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleGoogleSignIn}
        data-testid="auth-google-signin-btn"
        className={`w-full py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 ${
          isLight
            ? 'bg-white hover:bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
            : 'bg-[#10131C] hover:bg-[#191E2C] border-[#2C3142] text-white'
        }`}
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.85Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.09A12 12 0 0 0 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.25 14.27A7.2 7.2 0 0 1 4.88 12c0-.79.14-1.55.37-2.27V6.64H1.25A12 12 0 0 0 0 12c0 1.94.46 3.77 1.25 5.36l4-3.09Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.64l4 3.09c.95-2.85 3.61-4.97 6.75-4.97Z"
          />
        </svg>
        <span>{isEn ? 'Continue with Google' : 'Tiếp tục với Google'}</span>
      </button>
      <p className={`text-[10.5px] text-center leading-relaxed pt-1 ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
        {isEn ? 'By continuing, you agree to our ' : 'Bằng việc tiếp tục, bạn đồng ý với '}
        <a
          href="/terms"
          onClick={(e) => {
            if (onOpenLegalPage) {
              e.preventDefault();
              onOpenLegalPage('terms');
            }
          }}
          className="text-[#00CAE0] font-semibold hover:underline"
        >
          {isEn ? 'Terms of Service' : 'Điều khoản dịch vụ'}
        </a>
        {isEn ? ' and ' : ' và '}
        <a
          href="/privacy"
          onClick={(e) => {
            if (onOpenLegalPage) {
              e.preventDefault();
              onOpenLegalPage('privacy');
            }
          }}
          className="text-[#00CAE0] font-semibold hover:underline"
        >
          {isEn ? 'Privacy Policy' : 'Chính sách bảo mật'}
        </a>
        .
      </p>
    </div>
  );

  const isInvalidCredentialError = (err: any): boolean => {
    const code = String(err?.code || '').toUpperCase();
    const lower = String(err?.message || err?.statusText || '').toLowerCase();
    return code === 'INVALID_EMAIL_OR_PASSWORD' || lower.includes('invalid email or password');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowPasswordRecoveryHint(false);
    if (!email.trim() || !password) {
      setErrorMsg(isEn ? 'Please enter both email and password.' : 'Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    setBusy(true);
    if (isDesktopAuthFlowRequested()) {
      markDesktopAuthFlowPending(true);
    }
    try {
      const { error } = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        setShowPasswordRecoveryHint(isInvalidCredentialError(error));
        return;
      }
      await onAuthSuccess(isEn ? 'Signed in successfully!' : 'Đăng nhập thành công!');
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
      setShowPasswordRecoveryHint(isInvalidCredentialError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const trimmedEmail = email.trim();
    if (!name.trim() || !trimmedEmail || !password) {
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
        email: trimmedEmail,
        password,
        callbackURL,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      await onAuthSuccess(
        isEn
          ? 'Account created! Enter the 6-digit code sent to your Gmail.'
          : 'Tạo tài khoản thành công! Vui lòng nhập mã 6 chữ số đã gửi tới Gmail.'
      );
      setOtpEmail(trimmedEmail);
      setOtpCode('');
      onChangeView('verify-otp');
      setSuccessMsg(
        isEn
          ? `A 6-digit verification code has been sent to ${trimmedEmail}.`
          : `Mã xác thực 6 chữ số đã được gửi tới ${trimmedEmail} (kiểm tra cả Hộp thư đến / Spam).`
      );
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const targetEmail = (otpEmail || user?.email || email).trim();
    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (!targetEmail) {
      setErrorMsg(isEn ? 'Please enter your email address.' : 'Vui lòng nhập địa chỉ email cần xác thực.');
      return;
    }
    if (cleanOtp.length < 6) {
      setErrorMsg(
        isEn
          ? 'Please enter the full 6-digit verification code.'
          : 'Vui lòng nhập đầy đủ mã xác thực 6 chữ số.'
      );
      return;
    }
    setBusy(true);
    try {
      const { error } = await authClient.emailOtp.verifyEmail({
        email: targetEmail,
        otp: cleanOtp,
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      await onAuthSuccess(isEn ? 'Email verified successfully!' : 'Xác thực email thành công!');
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleResendEmailOtp = async () => {
    const targetEmail = (otpEmail || user?.email || email).trim();
    if (!targetEmail) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: targetEmail,
        type: 'email-verification',
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      setSuccessMsg(
        isEn
          ? `A new 6-digit code was sent to ${targetEmail}.`
          : `Đã gửi lại mã xác thực 6 chữ số mới tới ${targetEmail}.`
      );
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
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg(isEn ? 'Please enter your registered email.' : 'Vui lòng nhập địa chỉ email đã đăng ký.');
      return;
    }
    setBusy(true);
    try {
      if (!forgotOtpSent) {
        const { error } = await authClient.emailOtp.requestPasswordReset({
          email: trimmedEmail,
        });
        if (error) {
          setErrorMsg(formatAuthErrorMessage(error, isEn));
          return;
        }
        setForgotOtpSent(true);
        setOtpCode('');
        setSuccessMsg(
          isEn
            ? `A 6-digit password reset code has been sent to ${trimmedEmail}.`
            : `Mã xác thực đặt lại mật khẩu 6 chữ số đã gửi tới ${trimmedEmail} qua Gmail SMTP.`
        );
      } else {
        const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
        if (cleanOtp.length < 6) {
          setErrorMsg(isEn ? 'Please enter the 6-digit verification code.' : 'Vui lòng nhập đủ 6 chữ số mã xác thực.');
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
        const { error } = await authClient.emailOtp.resetPassword({
          email: trimmedEmail,
          otp: cleanOtp,
          password: newPassword,
        });
        if (error) {
          setErrorMsg(formatAuthErrorMessage(error, isEn));
          return;
        }
        setForgotOtpSent(false);
        setOtpCode('');
        setNewPassword('');
        setConfirmNewPassword('');
        setSuccessMsg(
          isEn
            ? 'Password reset successfully! You can now sign in with your new password.'
            : 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.'
        );
      }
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
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: user.email,
        type: 'email-verification',
      });
      if (error) {
        setErrorMsg(formatAuthErrorMessage(error, isEn));
        return;
      }
      setOtpEmail(user.email);
      setOtpCode('');
      onChangeView('verify-otp');
      setSuccessMsg(
        isEn
          ? `6-digit verification code sent to ${user.email}.`
          : `Đã gửi mã xác thực 6 chữ số tới ${user.email}.`
      );
    } catch (err) {
      setErrorMsg(formatAuthErrorMessage(err, isEn));
    } finally {
      setBusy(false);
    }
  };

  const handleSetInitialPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (newPassword.length < 8) {
      setErrorMsg(isEn ? 'Password must be at least 8 characters.' : 'Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg(isEn ? 'Password confirmation does not match.' : 'Mật khẩu xác nhận không khớp.');
      return;
    }
    setBusy(true);
    try {
      const token = getStoredAuthBearerToken();
      const res = await fetch(resolveCloudApiUrl('/api/auth/set-password'), {
        method: 'POST',
        credentials: shouldRouteCloudApisToVercel() ? 'omit' : 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ newPassword }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(formatAuthErrorMessage(json || { message: 'Failed to set password' }, isEn));
        return;
      }
      setHasCredentialPassword(true);
      setNewPassword('');
      setConfirmNewPassword('');
      setSuccessMsg(
        isEn
          ? 'Login password created! You can now sign in with either Google or Email & Password.'
          : 'Đã tạo mật khẩu đăng nhập! Bạn có thể dùng cả Google hoặc Email & Mật khẩu để đăng nhập.'
      );
      try {
        await onAuthSuccess();
      } catch {
        // Non-fatal: password already saved on Neon DB
      }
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
      try {
        await onAuthSuccess();
      } catch {
        // Non-fatal: password already updated on Neon DB
      }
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
      aria-label={isEn ? 'TDOCUT Account Authentication' : 'Tài khoản TDOCUT Studio'}
    >
      <div
        className={`w-full max-w-md max-h-[92dvh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col my-auto ${
          isLight ? 'bg-white border-[#CBD5E1] text-[#0F172A]' : 'bg-[#14161F] border-[#292D3C] text-white'
        }`}
      >
        {/* Top Modal Header */}
        <div
          className={`flex items-center justify-between px-4 sm:px-5 py-3 sm:py-3.5 border-b shrink-0 ${
            isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#10121A] border-[#232735]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/logo.png"
              alt="TDOCUT"
              className="w-7 h-7 rounded-lg object-contain bg-white p-0.5 shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <div className={`text-sm font-bold tracking-tight truncate ${isLight ? 'text-[#0F172A]' : 'text-white'}`}>
                TDOCUT Account
              </div>
              <div className={`text-[10.5px] ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                {activeMode === 'login' && (isEn ? 'Sign in to sync projects & workspaces' : 'Đăng nhập đồng bộ dự án đám mây')}
                {activeMode === 'register' && (isEn ? 'Create your TDOCUT Studio account' : 'Tạo tài khoản TDOCUT Studio')}
                {activeMode === 'verify-otp' && (isEn ? 'Enter the 6-digit verification code' : 'Nhập mã xác thực 6 chữ số từ Email')}
                {activeMode === 'forgot-password' && (isEn ? 'Recover access via 6-digit Gmail OTP' : 'Khôi phục mật khẩu qua mã OTP Gmail')}
                {activeMode === 'reset-password' && (isEn ? 'Choose a new strong password' : 'Thiết lập mật khẩu mới')}
                {activeMode === 'profile' &&
                  (profileTab === 'password'
                    ? isEn
                      ? 'Password & account security'
                      : 'Đổi mật khẩu & Bảo mật tài khoản'
                    : isEn
                    ? 'Account profile & display name'
                    : 'Hồ sơ tài khoản & Tên hiển thị')}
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
            className={`grid grid-cols-2 p-1 mx-4 sm:mx-5 mt-3 sm:mt-4 rounded-xl border shrink-0 ${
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

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 sm:space-y-4">
          {errorMsg && (
            <div
              className={`flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs leading-relaxed ${
                isLight ? 'text-rose-700' : 'text-rose-400'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <div>{errorMsg}</div>
                {activeMode === 'login' && showPasswordRecoveryHint && (
                  <div className={`text-[11px] leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#CBD5E1]'}`}>
                    {isEn
                      ? 'If you registered via Google without setting a password yet, click '
                      : 'Nếu bạn từng đăng nhập bằng Google và chưa đặt mật khẩu, hãy bấm '}
                    <button
                      type="button"
                      onClick={() => {
                        setShowPasswordRecoveryHint(false);
                        onChangeView('forgot-password');
                      }}
                      className="font-bold text-[#00CAE0] hover:underline cursor-pointer"
                    >
                      {isEn ? 'Forgot Password (6-digit OTP)' : 'Quên mật khẩu (OTP 6 số)'}
                    </button>
                    {isEn
                      ? ' to receive a code via Gmail and create a password.'
                      : ' để nhận mã qua Gmail và tạo mật khẩu mới.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {successMsg && (
            <div
              className={`flex items-start gap-2 p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs leading-relaxed ${
                isLight ? 'text-emerald-700' : 'text-emerald-400'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* VIEW 1: LOGIN */}
          {activeMode === 'login' && (
            <form onSubmit={handleLogin} autoComplete="off" className="space-y-3.5">
              <div>
                <label className={labelClass}>{isEn ? 'Email Address' : 'Địa chỉ Email'}</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={inputClass}
                  autoComplete="off"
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
                    autoComplete="off"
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

              {renderGoogleOAuthBlock()}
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
                  autoComplete="off"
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
                    aria-label={
                      showPass
                        ? isEn ? 'Hide password' : 'Ẩn mật khẩu'
                        : isEn ? 'Show password' : 'Hiện mật khẩu'
                    }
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

              {renderGoogleOAuthBlock()}
            </form>
          )}

          {/* VIEW 2B: VERIFY EMAIL 6-DIGIT OTP */}
          {activeMode === 'verify-otp' && (
            <form onSubmit={handleVerifyEmailOtp} className="space-y-3.5">
              <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                {otpEmail || user?.email
                  ? isEn
                    ? `Enter the 6-digit verification code sent to ${otpEmail || user?.email}:`
                    : `Nhập mã xác thực 6 chữ số vừa gửi tới email ${otpEmail || user?.email}:`
                  : isEn
                  ? 'Enter your email and the 6-digit verification code sent to you:'
                  : 'Nhập email đăng ký và mã xác thực 6 chữ số:'}
              </p>

              {!otpEmail && !user?.email && (
                <div>
                  <label className={labelClass}>{isEn ? 'Account Email' : 'Email tài khoản'}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={inputClass}
                  />
                </div>
              )}

              <div>
                <label className={labelClass}>{isEn ? '6-Digit Verification Code' : 'Mã xác thực (6 chữ số)'}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className={`${inputClass} text-center font-mono text-base font-bold tracking-[0.45em]`}
                  autoFocus
                />
              </div>

              <button
                type="submit"
                disabled={busy || otpCode.length < 6}
                className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{isEn ? 'Verify Code & Continue' : 'Xác nhận mã'}</span>
              </button>

              <div className="flex items-center justify-between gap-2 text-xs pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResendEmailOtp}
                  className="font-semibold text-[#00CAE0] hover:underline cursor-pointer disabled:opacity-50"
                >
                  {isEn ? 'Resend 6-digit code' : 'Gửi lại mã OTP'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeView('login')}
                  className="font-semibold text-[#00CAE0] hover:underline cursor-pointer"
                >
                  {isEn ? 'Back to Sign In' : 'Về trang Đăng nhập'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className={`font-medium hover:underline cursor-pointer ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}
                >
                  {isEn ? 'Verify later' : 'Xác thực sau'}
                </button>
              </div>
            </form>
          )}

          {/* VIEW 3: FORGOT PASSWORD (6-DIGIT OTP) */}
          {activeMode === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} className="space-y-3.5">
              <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                {!forgotOtpSent
                  ? isEn
                    ? 'Enter your account email. We will send a 6-digit verification code via Gmail SMTP.'
                    : 'Nhập email tài khoản của bạn. Hệ thống sẽ gửi mã xác thực 6 chữ số qua Gmail SMTP.'
                  : isEn
                  ? 'Enter the 6-digit code from Gmail and choose your new password.'
                  : 'Nhập mã 6 chữ số nhận được trong Gmail và thiết lập mật khẩu mới.'}
              </p>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={`${labelClass} mb-0`}>{isEn ? 'Registered Email' : 'Email đã đăng ký'}</label>
                  {forgotOtpSent && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setForgotOtpSent(false);
                        setOtpCode('');
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className="text-[11px] font-semibold text-[#00CAE0] hover:underline cursor-pointer disabled:opacity-50"
                    >
                      {isEn ? 'Change email' : 'Đổi email'}
                    </button>
                  )}
                </div>
                <input
                  type="email"
                  required
                  disabled={forgotOtpSent}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={`${inputClass} ${forgotOtpSent ? 'opacity-70' : ''}`}
                />
              </div>

              {forgotOtpSent && (
                <>
                  <div>
                    <label className={labelClass}>{isEn ? '6-Digit OTP Code' : 'Mã xác thực (6 chữ số)'}</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className={`${inputClass} text-center font-mono text-base font-bold tracking-[0.45em]`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{isEn ? 'New Password (min 8 chars)' : 'Mật khẩu mới (tối thiểu 8 ký tự)'}</label>
                    <div className="relative">
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`${inputClass} pr-9`}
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
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-[#00CAE0] hover:bg-[#00D8EE] text-[#071013] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : forgotOtpSent ? <KeyRound className="w-4 h-4" /> : <Mail className="w-4 h-4" />}
                <span>
                  {forgotOtpSent
                    ? isEn
                      ? 'Confirm & Reset Password'
                      : 'Xác nhận đổi mật khẩu'
                    : isEn
                    ? 'Send 6-Digit OTP Code'
                    : 'Gửi mã xác thực 6 số'}
                </span>
              </button>

              {forgotOtpSent && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                    setBusy(true);
                    try {
                      const res = await authClient.emailOtp.requestPasswordReset({ email: email.trim() });
                      if (res?.error) {
                        setErrorMsg(
                          formatAuthErrorMessage(
                            { code: (res.error as any).code, message: res.error.message },
                            isEn
                          )
                        );
                        return;
                      }
                      setSuccessMsg(isEn ? 'Resent 6-digit OTP code.' : 'Đã gửi lại mã xác thực 6 chữ số.');
                    } catch (err) {
                      setErrorMsg(
                        formatAuthErrorMessage(
                          err instanceof Error ? { message: err.message } : {},
                          isEn
                        )
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full py-1 text-[11px] font-semibold text-[#00CAE0] hover:underline cursor-pointer"
                >
                  {isEn ? 'Resend OTP code' : 'Gửi lại mã xác thực'}
                </button>
              )}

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
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputClass} pr-9`}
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

          {/* VIEW 5: PROFILE (INFO TAB) OR CHANGE PASSWORD (PASSWORD TAB) */}
          {activeMode === 'profile' && user && (
            <div className="space-y-4">
              {/* Clean 2-tab switcher so Account Profile and Change Password are distinct */}
              <div
                className={`grid grid-cols-2 gap-1 p-1 rounded-xl border ${
                  isLight ? 'bg-[#F1F5F9] border-[#E2E8F0]' : 'bg-[#0E1017] border-[#252936]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setProfileTab('info');
                    onChangeView('profile', false);
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    profileTab === 'info'
                      ? 'bg-[#00CAE0] text-[#071013] shadow-xs'
                      : isLight
                      ? 'text-[#475569] hover:text-[#0F172A]'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Account Profile' : 'Hồ sơ tài khoản'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileTab('password');
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    profileTab === 'password'
                      ? 'bg-[#00CAE0] text-[#071013] shadow-xs'
                      : isLight
                      ? 'text-[#475569] hover:text-[#0F172A]'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Change Password' : 'Đổi mật khẩu'}</span>
                </button>
              </div>

              {profileTab === 'info' && (
                <>
                  {/* Account Card */}
                  <div
                    className={`p-3.5 rounded-xl border flex items-center gap-3 ${
                      isLight ? 'bg-[#F8FAFC] border-[#E2E8F0]' : 'bg-[#10121A] border-[#252936]'
                    }`}
                  >
                    {user.image ? (
                      <img
                        src={user.image}
                        alt={user.name}
                        className="w-11 h-11 rounded-full object-cover border border-[#00CAE0]/60 shrink-0"
                      />
                    ) : (
                      <span className="w-11 h-11 rounded-full bg-[#00CAE0] text-[#071013] font-extrabold text-sm flex items-center justify-center shrink-0">
                        {getAuthInitials(user.name, user.email)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold truncate">{user.name || 'Creator'}</div>
                      <div className={`text-xs truncate ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                        {user.email}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {linkedProviders.includes('google') && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 text-[10px] font-semibold ${
                              isLight ? 'text-blue-700' : 'text-blue-400'
                            }`}
                          >
                            Google
                          </span>
                        )}
                        {(hasCredentialPassword || linkedProviders.includes('credential')) && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#00CAE0]/15 text-[10px] font-semibold ${
                              isLight ? 'text-[#0E7490]' : 'text-[#00CAE0]'
                            }`}
                          >
                            Email
                          </span>
                        )}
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
                              {isEn ? 'Send verification code' : 'Gửi lại mã xác thực'}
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
                </>
              )}

              {profileTab === 'password' && (accountStatusLoading ? (
                <div className={`py-4 flex items-center gap-2 text-xs ${isLight ? 'text-[#64748B]' : 'text-[#9CA3AF]'}`}>
                  <Loader2 className="w-4 h-4 animate-spin text-[#00CAE0]" />
                  <span>{isEn ? 'Checking account security settings...' : 'Đang kiểm tra trạng thái mật khẩu tài khoản...'}</span>
                </div>
              ) : hasCredentialPassword === null ? (
                <div className={`p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs ${isLight ? 'text-amber-800' : 'text-amber-400'}`}>
                  {isEn
                    ? 'Could not verify whether this account uses a password or Google Sign-In. Please check your connection and reopen Profile.'
                    : 'Không kiểm tra được tài khoản này đăng nhập bằng mật khẩu hay Google. Vui lòng kiểm tra mạng và mở lại mục Hồ sơ.'}
                </div>
              ) : hasCredentialPassword === false ? (
                <form onSubmit={handleSetInitialPassword} className="space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <KeyRound className="w-3.5 h-3.5 text-[#00CAE0]" />
                    <span>{isEn ? 'Create Login Password' : 'Tạo mật khẩu đăng nhập'}</span>
                  </div>
                  <p className={`text-[11px] leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#9CA3AF]'}`}>
                    {isEn
                      ? 'Your account uses Google Sign-In. Set a password to also log in with your email and password.'
                      : 'Tài khoản này đang đăng nhập qua Google. Hãy đặt mật khẩu để đăng nhập được bằng cả Email & Mật khẩu.'}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className={labelClass}>{isEn ? 'New Password (min 8)' : 'Mật khẩu mới (tối thiểu 8)'}</label>
                      <input
                        ref={passwordInputRef}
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
                      <label className={labelClass}>{isEn ? 'Confirm Password' : 'Xác nhận mật khẩu'}</label>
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

                  <div className="flex justify-end text-[11px]">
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
                    <span>{isEn ? 'Create Password' : 'Tạo mật khẩu đăng nhập'}</span>
                  </button>
                </form>
              ) : (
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
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
