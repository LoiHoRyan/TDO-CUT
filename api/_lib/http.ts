import type { IncomingMessage, ServerResponse } from 'http';
import { lookup as dnsLookup } from 'node:dns/promises';
import net from 'node:net';

export type VercelRequest = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
  body?: any;
};

function resolveNonCredentialCorsOrigin(req: IncomingMessage): string | null {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!reqOrigin) return null;

  let reqOriginUrl: URL;
  try {
    reqOriginUrl = new URL(reqOrigin);
  } catch {
    return null;
  }

  const hostLower = reqOriginUrl.hostname.toLowerCase();
  const protoLower = reqOriginUrl.protocol.toLowerCase();
  if ((protoLower === 'http:' || protoLower === 'https:') && (hostLower === 'localhost' || hostLower === '127.0.0.1')) {
    // Native Desktop WebView2 runs on an ephemeral loopback port and authenticates via Authorization: Bearer
    // (credentials: 'omit'), so wildcard ACAO without Allow-Credentials keeps Desktop requests open safely.
    return '*';
  }

  const configuredOriginMap = new Map<string, string>();
  const dynamicEnvCandidates = [
    ...(process.env.ALLOWED_ORIGIN || '').split(','),
    process.env.BETTER_AUTH_URL || '',
    process.env.NEXT_PUBLIC_APP_URL || '',
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
  ];

  for (const raw of dynamicEnvCandidates) {
    const clean = raw.trim();
    if (!clean) continue;
    try {
      const normalized = /^https?:\/\//i.test(clean) ? new URL(clean).origin : new URL(`https://${clean}`).origin;
      configuredOriginMap.set(normalized.toLowerCase(), normalized);
    } catch {
      // Ignore malformed env candidate
    }
  }

  return configuredOriginMap.get(reqOriginUrl.origin.toLowerCase()) ?? null;
}

export function applyApiCors(
  req: IncomingMessage,
  res: ServerResponse,
  methods: string = 'GET, POST, PUT, DELETE, OPTIONS'
): boolean {
  const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  let originKey = '';
  if (rawOrigin) {
    try {
      originKey = new URL(rawOrigin).origin.toLowerCase();
    } catch {
      originKey = '';
    }
  }

  res.setHeader('Vary', 'Origin');
  if (typeof res.removeHeader === 'function') {
    res.removeHeader('Access-Control-Allow-Credentials');
  }

  switch (originKey) {
    case 'https://tdocut.vercel.app':
      res.setHeader('Access-Control-Allow-Origin', 'https://tdocut.vercel.app');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    case 'https://tdo-cut.vercel.app':
      res.setHeader('Access-Control-Allow-Origin', 'https://tdo-cut.vercel.app');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    case 'http://localhost:3000':
      res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3000');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    case 'http://localhost:5173':
      res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    case 'http://127.0.0.1:3000':
      res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:3000');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    case 'http://127.0.0.1:5173':
      res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:5173');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    case 'app://tdocut':
      res.setHeader('Access-Control-Allow-Origin', 'app://tdocut');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      break;
    default: {
      const publicOrigin = resolveNonCredentialCorsOrigin(req);
      if (publicOrigin) {
        res.setHeader('Access-Control-Allow-Origin', publicOrigin);
      }
      break;
    }
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-tdocut-workspace, x-tdocut-desktop');
  res.setHeader('Access-Control-Expose-Headers', 'set-auth-token');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export class PayloadTooLargeError extends Error {
  readonly statusCode = 413;
  readonly maxBytes: number;

  constructor(maxBytes: number, message?: string) {
    super(message || `Request body exceeds limit of ${maxBytes} bytes`);
    this.name = 'PayloadTooLargeError';
    this.maxBytes = maxBytes;
  }
}

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function isBlockedIpv4(ip: string): boolean {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return true;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function expandIpv6Groups(raw: string): number[] | null {
  const clean = raw.split('%')[0].toLowerCase();
  const v4Idx = clean.lastIndexOf(':');
  let tailV4: number[] | null = null;
  let hexPart = clean;
  if (v4Idx !== -1 && clean.slice(v4Idx + 1).includes('.')) {
    const v4Str = clean.slice(v4Idx + 1);
    const m = v4Str.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m) return null;
    const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (octets.some((n) => n < 0 || n > 255)) return null;
    tailV4 = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    hexPart = clean.slice(0, v4Idx);
  }
  const halves = hexPart.split('::');
  if (halves.length > 2) return null;
  const parseSide = (s: string): number[] | null => {
    if (!s) return [];
    const parts = s.split(':');
    const nums: number[] = [];
    for (const p of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(p)) return null;
      nums.push(parseInt(p, 16));
    }
    return nums;
  };
  const left = parseSide(halves[0]);
  const right = halves.length === 2 ? parseSide(halves[1]) : [];
  if (!left || !right) return null;
  const targetLen = tailV4 ? 6 : 8;
  if (halves.length === 1) {
    if (left.length !== targetLen) return null;
    return tailV4 ? [...left, ...tailV4] : left;
  }
  const missing = targetLen - (left.length + right.length);
  if (missing < 1) return null;
  const zeros = new Array<number>(missing).fill(0);
  return tailV4 ? [...left, ...zeros, ...right, ...tailV4] : [...left, ...zeros, ...right];
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '').split('%')[0];
  if (!ip) return true;
  if (net.isIPv4(ip)) return isBlockedIpv4(ip);
  if (!net.isIPv6(ip)) return true;
  const groups = expandIpv6Groups(ip);
  if (!groups) return true;
  // Unspecified (::), loopback (::1)
  if (groups.every((g) => g === 0)) return true;
  if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true;
  // ULA fc00::/7, link-local fe80::/10, multicast ff00::/8
  if ((groups[0] & 0xfe00) === 0xfc00) return true;
  if ((groups[0] & 0xffc0) === 0xfe80) return true;
  if ((groups[0] & 0xff00) === 0xff00) return true;
  // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
  const isV4Mapped =
    groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0xffff || groups[5] === 0);
  if (isV4Mapped) {
    const v4 = `${(groups[6] >> 8) & 0xff}.${groups[6] & 0xff}.${(groups[7] >> 8) & 0xff}.${groups[7] & 0xff}`;
    return isBlockedIpv4(v4);
  }
  return false;
}

export function validateExternalBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid custom API baseUrl format');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Custom API baseUrl must use HTTPS');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Custom API baseUrl must not include credentials');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    (net.isIP(host) !== 0 && isBlockedIpAddress(host))
  ) {
    throw new Error('Custom API baseUrl cannot target private, loopback, or metadata hosts');
  }
  return parsed.toString().replace(/\/$/, '');
}

export async function validateExternalUrlAndDns(rawUrl: string): Promise<string> {
  const normalized = validateExternalBaseUrl(rawUrl);
  const parsed = new URL(normalized);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host) !== 0) {
    if (isBlockedIpAddress(host)) {
      throw new Error('Custom API baseUrl cannot target reserved or private IP ranges');
    }
    return normalized;
  }
  let records: Array<{ address: string }>;
  try {
    records = await dnsLookup(host, { all: true });
  } catch {
    throw new Error('Custom API baseUrl DNS resolution failed');
  }
  if (!records || records.length === 0) {
    throw new Error('Custom API baseUrl returned no DNS records');
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error('Custom API baseUrl resolves to a blocked private or loopback address');
    }
  }
  return normalized;
}

export function resolveApiErrorStatus(err: unknown, fallbackStatus: number = 500): number {
  if (err instanceof PayloadTooLargeError) return 413;
  const anyErr = err as { statusCode?: number; status?: number; code?: string; name?: string } | null;
  if (typeof anyErr?.statusCode === 'number' && anyErr.statusCode >= 400 && anyErr.statusCode < 600) {
    return anyErr.statusCode;
  }
  if (typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600) {
    return anyErr.status;
  }
  if (anyErr?.code === 'DB_NOT_CONFIGURED' || anyErr?.name === 'DbNotConfiguredError') return 503;
  if (anyErr?.code === '23503') return 404;
  return fallbackStatus;
}

export function handleApiError(
  res: ServerResponse,
  err: unknown,
  fallbackStatus: number = 500,
  fallbackMessage: string = 'Internal Server Error'
): void {
  if (res.writableEnded) return;
  const status = resolveApiErrorStatus(err, fallbackStatus);
  if (status >= 500) {
    console.error('[TDOCUT API Error]', err);
  }
  const message =
    status < 500 && err instanceof Error && err.message
      ? err.message
      : fallbackMessage;
  const payload: Record<string, unknown> = { ok: false, error: message };
  const anyErr = err as { code?: string } | null;
  if (anyErr?.code === 'DB_NOT_CONFIGURED') {
    payload.code = 'DB_NOT_CONFIGURED';
    payload.engine = 'fallback';
  }
  sendJson(res, status, payload);
}

export async function readJsonBody<T = any>(
  req: VercelRequest,
  maxBytes: number = 12 * 1024 * 1024,
  res?: ServerResponse
): Promise<T | null> {
  const throwTooLarge = (): never => {
    const err = new PayloadTooLargeError(maxBytes);
    if (res && !res.writableEnded) {
      sendJson(res, 413, { ok: false, error: err.message });
    }
    throw err;
  };

  const contentLength = Number(req.headers?.['content-length']);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throwTooLarge();
  }

  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        throwTooLarge();
      }
      const trimmed = req.body.trim();
      if (!trimmed) return null;
      try {
        return JSON.parse(trimmed) as T;
      } catch {
        return null;
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > maxBytes) {
        throwTooLarge();
      }
      const trimmed = req.body.toString('utf8').trim();
      if (!trimmed) return null;
      try {
        return JSON.parse(trimmed) as T;
      } catch {
        return null;
      }
    }
    if (typeof req.body === 'object') {
      const serialized = JSON.stringify(req.body);
      if (serialized && Buffer.byteLength(serialized, 'utf8') > maxBytes) {
        throwTooLarge();
      }
    }
    return req.body as T;
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        settled = true;
        chunks.length = 0;
        req.removeAllListeners('data');
        req.resume();
        const err = new PayloadTooLargeError(maxBytes);
        if (res && !res.writableEnded) {
          sendJson(res, 413, { ok: false, error: err.message });
        }
        reject(err);
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw) as T);
      } catch {
        resolve(null);
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      reject(err instanceof Error ? err : new Error('Request stream read error'));
    });
  });
}

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function extractRouteId(req: VercelRequest, segmentOffsetFromEnd: number = 0): string {
  const qId = req.query?.id;
  if (typeof qId === 'string' && qId.trim()) return safeDecodeSegment(qId.trim());
  if (Array.isArray(qId) && qId[0]) return safeDecodeSegment(String(qId[0]).trim());
  const urlPath = (req.url || '').split('?')[0];
  const parts = urlPath.split('/').filter(Boolean);
  const idx = parts.length - 1 - segmentOffsetFromEnd;
  return idx >= 0 ? safeDecodeSegment(parts[idx] || '') : '';
}
