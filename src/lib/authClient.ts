/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { createAuthClient } from 'better-auth/react';
import { emailOTPClient } from 'better-auth/client/plugins';
import {
  isDesktopAppShell,
  isLocalDesktopServerOrigin,
  sendDesktopHostCommand,
  shouldRouteCloudApisToVercel,
  TDOCUT_CLOUD_ORIGIN,
} from './apiBase';

const AUTH_BEARER_STORAGE_KEY = 'tdocut_auth_bearer_token_v1';

export function getStoredAuthBearerToken(): string | undefined {
  try {
    if (typeof localStorage === 'undefined') return undefined;
    const token = (localStorage.getItem(AUTH_BEARER_STORAGE_KEY) || '').trim();
    return token || undefined;
  } catch {
    return undefined;
  }
}

export function setStoredAuthBearerToken(token?: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = (token || '').trim();
    if (clean) {
      localStorage.setItem(AUTH_BEARER_STORAGE_KEY, clean);
      if (isDesktopAppShell()) {
        sendDesktopHostCommand('save-auth-token', { token: clean });
      }
    } else {
      localStorage.removeItem(AUTH_BEARER_STORAGE_KEY);
      if (isDesktopAppShell()) {
        sendDesktopHostCommand('clear-auth-token');
      }
      if (typeof window !== 'undefined' && (isDesktopAppShell() || isLocalDesktopServerOrigin())) {
        fetch('/api/desktop/auth-session', { method: 'DELETE' }).catch(() => {});
      }
    }
  } catch {
    // Ignore storage restriction
  }
}

export function clearStoredAuthBearerToken(): void {
  setStoredAuthBearerToken('');
}

const DESKTOP_AUTH_PENDING_KEY = 'tdocut_desktop_auth_pending_v1';

export function isDesktopAuthFlowRequested(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search || '');
    if (
      params.get('desktop') === '1' ||
      params.get('desktop_auth') === '1' ||
      params.get('desktop_auth_callback') === '1'
    ) {
      return true;
    }
    return window.localStorage?.getItem(DESKTOP_AUTH_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

export function markDesktopAuthFlowPending(active: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (active) {
      localStorage.setItem(DESKTOP_AUTH_PENDING_KEY, '1');
    } else {
      localStorage.removeItem(DESKTOP_AUTH_PENDING_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

export function parseTdocutDeepLinkTokenFromLocation(): string | undefined {
  try {
    if (typeof window === 'undefined') return undefined;
    const searchParams = new URLSearchParams(window.location.search || '');
    const fromQuery = (searchParams.get('tdocut_token') || searchParams.get('desktop_token') || '').trim();
    if (fromQuery) return fromQuery;
    const hash = (window.location.hash || '').replace(/^#/, '');
    if (hash) {
      const hashParams = new URLSearchParams(hash);
      const fromHash = (hashParams.get('tdocut_token') || hashParams.get('token') || '').trim();
      if (fromHash) return fromHash;
    }
  } catch {
    // Ignore URL parse error
  }
  return undefined;
}

export function buildDesktopDeepLinkUrl(token: string): string {
  return `tdocut://auth?token=${encodeURIComponent(token.trim())}`;
}

function resolveClientBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const routeCloud = shouldRouteCloudApisToVercel();
    const override = (window as unknown as { __TDOCUT_API_ORIGIN__?: string }).__TDOCUT_API_ORIGIN__;
    if (routeCloud && typeof override === 'string' && override.trim()) {
      return override.trim().replace(/\/+$/, '');
    }
    if (routeCloud) {
      return TDOCUT_CLOUD_ORIGIN;
    }
    if (window.location?.origin) {
      return window.location.origin;
    }
  }
  return 'http://localhost:3000';
}

export const authClient = createAuthClient({
  baseURL: resolveClientBaseUrl(),
  basePath: '/api/auth',
  plugins: [emailOTPClient()],
  fetchOptions: {
    customFetchImpl: (input, init) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      let targetUrl = rawUrl;
      const routeCloud = shouldRouteCloudApisToVercel();
      try {
        const parsed = new URL(rawUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
        if (parsed.pathname.startsWith('/api/auth')) {
          const base = resolveClientBaseUrl();
          targetUrl = `${base}${parsed.pathname}${parsed.search}`;
        }
      } catch {
        // Keep rawUrl if parsing fails
      }
      return fetch(targetUrl, {
        ...init,
        credentials: routeCloud ? 'omit' : 'include',
      });
    },
    credentials: shouldRouteCloudApisToVercel() ? 'omit' : 'include',
    auth: {
      type: 'Bearer',
      token: () => getStoredAuthBearerToken(),
    },
    onSuccess: (ctx) => {
      const tokenHeader = ctx?.response?.headers?.get?.('set-auth-token');
      if (tokenHeader) {
        setStoredAuthBearerToken(tokenHeader);
      }
    },
  },
});

export interface StudioAuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
}

export function getAuthInitials(name?: string | null, email?: string | null): string {
  const src = (name || email || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

export function formatAuthErrorMessage(err: any, isEn: boolean): string {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || err?.statusText || '').trim();
  const lower = msg.toLowerCase();

  if (
    code === 'DB_NOT_CONFIGURED' ||
    /database.*not configured|postgresql.*not configured|neon.*not configured|postgres_url|database_url/i.test(
      msg
    )
  ) {
    return isEn
      ? 'PostgreSQL / Neon database is not connected on this server yet.'
      : 'Cơ sở dữ liệu PostgreSQL / Neon chưa được kết nối trên máy chủ.';
  }
  if (code === 'INVALID_EMAIL_OR_PASSWORD' || lower.includes('invalid email or password')) {
    return isEn ? 'Incorrect email or password.' : 'Email hoặc mật khẩu không chính xác.';
  }
  if (code === 'USER_ALREADY_EXISTS' || lower.includes('already exists') || lower.includes('already registered')) {
    return isEn ? 'This email is already registered.' : 'Email này đã được đăng ký trước đó.';
  }
  if (code === 'INVALID_PASSWORD' || lower.includes('invalid password')) {
    return isEn ? 'Current password is incorrect.' : 'Mật khẩu hiện tại không đúng.';
  }
  if (code === 'PASSWORD_TOO_SHORT' || lower.includes('at least 8')) {
    return isEn ? 'Password must be at least 8 characters.' : 'Mật khẩu phải có ít nhất 8 ký tự.';
  }
  if (code === 'INVALID_OTP' || lower.includes('invalid otp')) {
    return isEn ? 'Verification code is incorrect.' : 'Mã xác thực không chính xác.';
  }
  if (code === 'OTP_EXPIRED' || lower.includes('otp expired')) {
    return isEn
      ? 'Verification code has expired. Please request a new code.'
      : 'Mã xác thực đã hết hạn. Vui lòng gửi lại mã mới.';
  }
  if (
    code === 'TOO_MANY_ATTEMPTS' ||
    lower.includes('too many attempts')
  ) {
    return isEn
      ? 'Too many incorrect code attempts. Please request a new code.'
      : 'Nhập sai mã quá nhiều lần. Vui lòng yêu cầu gửi lại mã mới.';
  }
  if (
    err?.status === 429 ||
    code === 'TOO_MANY_REQUESTS' ||
    lower.includes('too many requests')
  ) {
    return isEn
      ? 'Too many authentication requests in a short time. Please wait a few seconds and try again.'
      : 'Hệ thống vừa nhận quá nhiều yêu cầu đăng nhập liên tiếp. Vui lòng chờ vài giây rồi thử lại.';
  }
  if (code === 'INVALID_ORIGIN' || lower.includes('invalid origin')) {
    return isEn
      ? 'Request origin is not trusted by the server. Please update the app or refresh the page.'
      : 'Nguồn gửi đăng nhập chưa được máy chủ chấp nhận. Vui lòng cập nhật ứng dụng hoặc tải lại trang.';
  }
  if (
    code === 'PROVIDER_NOT_FOUND' ||
    lower.includes('provider not found') ||
    /social provider.*not\s*(configured|enabled|found)/i.test(msg)
  ) {
    return isEn
      ? 'Google OAuth is not configured on the server yet (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).'
      : 'Đăng nhập Google chưa được cấu hình trên máy chủ (thiếu GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).';
  }
  if (code === 'INVALID_TOKEN' || lower.includes('invalid token') || lower.includes('expired')) {
    return isEn
      ? 'The link is invalid or has expired. Please request a new one.'
      : 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng gửi lại yêu cầu mới.';
  }
  return msg || (isEn ? 'Authentication request failed.' : 'Yêu cầu xác thực thất bại.');
}
