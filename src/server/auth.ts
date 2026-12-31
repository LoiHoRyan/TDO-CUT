/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { betterAuth } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { hashPassword } from 'better-auth/crypto';
import { bearer, emailOTP } from 'better-auth/plugins';
import { getMigrations } from 'better-auth/db/migration';
import type { IncomingMessage } from 'http';
import {
  ALL_ADMIN_PERMISSIONS,
  DbNotConfiguredError,
  ensureDbReady,
  getPostgresPool,
  hasAdminPermission,
  resolveAdminAccessFromDb,
  resolveDatabaseConnectionInfo,
  type AdminAccessContext,
  type AdminPermissionKey,
} from './db.js';
import {
  sendOtpCodeEmailViaGmail,
  sendPasswordChangedNoticeViaGmail,
  sendPasswordResetEmailViaGmail,
} from './mailer.js';

function normalizeOriginUrl(raw?: string): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val.replace(/\/+$/, '');
  return `https://${val.replace(/\/+$/, '')}`;
}

export function resolveBetterAuthBaseUrl(requestOrigin?: string): string {
  const explicit = normalizeOriginUrl(process.env.BETTER_AUTH_URL);
  if (explicit) return explicit;

  const cleanReqOrigin = normalizeOriginUrl(requestOrigin);
  if (cleanReqOrigin) {
    const trusted = resolveTrustedOrigins(cleanReqOrigin);
    const isTrusted = trusted.some((t) => t.toLowerCase() === cleanReqOrigin.toLowerCase());
    let isLocal = false;
    try {
      const h = new URL(cleanReqOrigin).hostname.toLowerCase();
      isLocal = h === 'localhost' || h === '127.0.0.1';
    } catch {
      isLocal = false;
    }
    if (isTrusted || isLocal) {
      return cleanReqOrigin;
    }
  }

  const vercelProd = normalizeOriginUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (vercelProd) return vercelProd;

  const vercelUrl = normalizeOriginUrl(process.env.VERCEL_URL);
  if (vercelUrl) return vercelUrl;

  const port = Number(process.env.PORT) || 3000;
  return `http://localhost:${port}`;
}

export function resolveTrustedOrigins(requestOrigin?: string): string[] {
  const set = new Set<string>([
    'http://localhost:3000',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    'http://localhost:47921',
    'http://127.0.0.1:47921',
    'http://localhost:*',
    'http://127.0.0.1:*',
    'https://tdocut.vercel.app',
    'https://tdo-cut.vercel.app',
    'tdocut://auth',
  ]);

  if (requestOrigin) {
    try {
      const parsed = new URL(requestOrigin);
      const host = parsed.hostname.toLowerCase();
      const isHttpProto = parsed.protocol === 'http:' || parsed.protocol === 'https:';
      if (isHttpProto && (host === '127.0.0.1' || host === 'localhost')) {
        const cleanPort = parsed.port && /^\d{1,5}$/.test(parsed.port) ? `:${parsed.port}` : '';
        set.add(`${parsed.protocol}//${host}${cleanPort}`);
      }
    } catch {
      // Ignore malformed origin
    }
  }

  const dynamicCandidates = [
    process.env.BETTER_AUTH_URL,
    ...(process.env.ALLOWED_ORIGIN || '').split(','),
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ];
  for (const item of dynamicCandidates) {
    const norm = normalizeOriginUrl(item);
    if (norm) set.add(norm);
  }
  return Array.from(set);
}

function resolveBetterAuthSecret(): string {
  const envSecret = (process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || '').trim();
  if (envSecret.length >= 32) return envSecret;

  const isLocalDesktopServer = process.env.TDOCUT_DESKTOP_MODE === '1';
  if (
    !isLocalDesktopServer &&
    (process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production')
  ) {
    throw new Error('BETTER_AUTH_SECRET must be at least 32 characters in production');
  }
  if (process.env.VERCEL) {
    console.warn(
      '[TDOCUT Auth] BETTER_AUTH_SECRET is missing or shorter than 32 characters in environment variables.'
    );
  }
  // Local dev fallback only when unconfigured
  return envSecret.padEnd(32, '_tdocut_dev_fallback_secret_key');
}

function createAuthOptions(requestOrigin?: string) {
  const pool = getPostgresPool();
  const baseURL = resolveBetterAuthBaseUrl(requestOrigin);
  const googleClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();

  return {
    appName: 'TDOCUT',
    basePath: '/api/auth',
    baseURL,
    secret: resolveBetterAuthSecret(),
    database: pool,
    advanced: {
      ipAddress: {
        ipAddressHeaders: [
          'x-vercel-forwarded-for',
          'cf-connecting-ip',
          'x-real-ip',
          'x-forwarded-for',
        ],
      },
    },
    rateLimit: {
      enabled: process.env.TDOCUT_DESKTOP_MODE !== '1',
      window: 60,
      max: 120,
      customRules: {
        '/get-session': false as const,
        '/sign-in/*': { window: 60, max: 20 },
        '/sign-up/*': { window: 60, max: 12 },
        '/email-otp/*': { window: 60, max: 10 },
        '/forget-password/*': { window: 60, max: 10 },
        '/request-password-reset': { window: 60, max: 10 },
      },
    },
    trustedOrigins: async (request?: Request) => {
      const origin = request?.headers?.get?.('origin') || requestOrigin;
      return resolveTrustedOrigins(origin);
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    plugins: [
      bearer(),
      emailOTP({
        overrideDefaultEmailVerification: true,
        sendVerificationOnSignUp: true,
        otpLength: 6,
        expiresIn: 600,
        async sendVerificationOTP({ email, otp, type }) {
          const origin = resolveBetterAuthBaseUrl(requestOrigin);
          const verifyUrl = `${origin}/verify-otp?email=${encodeURIComponent(email)}&otp=${encodeURIComponent(otp)}&type=${encodeURIComponent(type)}`;
          const mailRes = await sendOtpCodeEmailViaGmail({ to: email, otp, type, verifyUrl });
          if (!mailRes.sent && type !== 'email-verification') {
            throw new Error(`Gmail SMTP delivery unavailable (${mailRes.reason || 'SEND_FAILED'})`);
          }
        },
      }),
    ],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // Users can enter Studio immediately upon sign-up while 6-digit OTP email is sent
      requireEmailVerification: false,
      sendResetPassword: async ({ user, token }: { user: { email: string; name?: string | null }; url: string; token: string }) => {
        const origin = resolveBetterAuthBaseUrl(requestOrigin);
        const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
        const mailRes = await sendPasswordResetEmailViaGmail({
          to: user.email,
          name: user.name || undefined,
          url: resetUrl,
        });
        if (!mailRes.sent) {
          throw new Error(`Gmail SMTP delivery unavailable (${mailRes.reason || 'SEND_FAILED'})`);
        }
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/change-password') {
          const returned = ctx.context.returned as { error?: unknown } | Error | undefined;
          const hasError = returned instanceof Error || Boolean(returned && 'error' in returned && returned.error);
          const sessionUser = ctx.context.session?.user;
          if (!hasError && sessionUser?.email) {
            await sendPasswordChangedNoticeViaGmail({
              to: sessionUser.email,
              name: sessionUser.name || undefined,
            }).catch((err) => {
              console.warn('[TDO-CUT Mailer Password Notice]:', err instanceof Error ? err.message : err);
            });
          }
        }
      }),
    },
  };
}

export const ADMIN_OWNER_EMAIL = 'hophucloihpl@gmail.com';

export function isAdminOwnerEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === ADMIN_OWNER_EMAIL;
}

export {
  ALL_ADMIN_PERMISSIONS,
  hasAdminPermission,
  type AdminAccessContext,
  type AdminPermissionKey,
};

export async function resolveAdminAccessForSession(
  userId?: string | null,
  email?: string | null
): Promise<AdminAccessContext> {
  return resolveAdminAccessFromDb(String(userId || ''), email, ADMIN_OWNER_EMAIL);
}

export async function hashPasswordForAuth(password: string): Promise<string> {
  return hashPassword(password);
}

export async function resolveAuthSessionFromRequest(
  req: IncomingMessage,
  requestOrigin?: string
): Promise<{
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
  };
  session: {
    id: string;
    token: string;
    userId: string;
  };
} | null> {
  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) return null;
  const hasSessionCredentials = Boolean(req.headers?.cookie || req.headers?.authorization);
  if (!hasSessionCredentials) return null;
  const auth = getBetterAuth(requestOrigin);
  const res = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });
  if (!res || !res.user) return null;
  return res as any;
}
function createBetterAuthInstance(requestOrigin?: string) {
  return betterAuth(createAuthOptions(requestOrigin));
}

type StudioBetterAuth = ReturnType<typeof createBetterAuthInstance>;

let cachedAuthInstance: StudioBetterAuth | null = null;
let cachedAuthKey = '';
let authSchemaPromise: Promise<void> | null = null;
let authSchemaConnKey = '';

export function getBetterAuth(requestOrigin?: string): StudioBetterAuth {
  const { connectionString, configured } = resolveDatabaseConnectionInfo();
  if (!configured || !connectionString) {
    throw new DbNotConfiguredError();
  }

  const baseURL = resolveBetterAuthBaseUrl(requestOrigin);
  const key = `${connectionString}|${baseURL}`;
  if (!cachedAuthInstance || cachedAuthKey !== key) {
    const nextInstance = createBetterAuthInstance(requestOrigin);
    cachedAuthInstance = nextInstance;
    cachedAuthKey = key;
    return nextInstance;
  }
  return cachedAuthInstance;
}

export async function ensureAuthSchemaReady(requestOrigin?: string): Promise<void> {
  const { connectionString, configured } = resolveDatabaseConnectionInfo();
  if (!configured || !connectionString) {
    throw new DbNotConfiguredError();
  }

  if (authSchemaPromise && authSchemaConnKey === connectionString) {
    return authSchemaPromise;
  }

  authSchemaConnKey = connectionString;
  authSchemaPromise = (async () => {
    await ensureDbReady();
    const instance = getBetterAuth(requestOrigin);
    try {
      const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(instance.options);
      if (toBeCreated.length > 0 || toBeAdded.length > 0) {
        await runMigrations();
      }
    } catch (err) {
      console.warn(
        '[Better Auth Schema Check]:',
        err instanceof Error ? err.message : String(err)
      );
      authSchemaPromise = null;
    }
  })().catch((err) => {
    authSchemaPromise = null;
    throw err;
  });

  return authSchemaPromise;
}

/**
 * Direct export consumed by `@better-auth/cli` when DATABASE_URL / POSTGRES_URL is set.
 */
const isRunningBetterAuthCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => /better-auth/i.test(arg));

export const auth =
  isRunningBetterAuthCli && resolveDatabaseConnectionInfo().configured
    ? getBetterAuth()
    : (undefined as unknown as ReturnType<typeof betterAuth>);
