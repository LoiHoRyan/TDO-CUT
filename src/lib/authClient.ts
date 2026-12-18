/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createAuthClient } from 'better-auth/react';

function resolveClientBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:3000';
}

export const authClient = createAuthClient({
  baseURL: resolveClientBaseUrl(),
  basePath: '/api/auth',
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

  if (code === 'DB_NOT_CONFIGURED' || lower.includes('not configured')) {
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
  if (code === 'INVALID_TOKEN' || lower.includes('invalid token') || lower.includes('expired')) {
    return isEn
      ? 'The link is invalid or has expired. Please request a new one.'
      : 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng gửi lại yêu cầu mới.';
  }
  return msg || (isEn ? 'Authentication request failed.' : 'Yêu cầu xác thực thất bại.');
}
