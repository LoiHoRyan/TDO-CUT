import type { IncomingMessage, ServerResponse } from 'http';

export type VercelRequest = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
  body?: any;
};

function resolveAllowedCorsOrigin(req: IncomingMessage): { origin: string | null; allowCredentials: boolean } {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!reqOrigin) {
    return { origin: null, allowCredentials: false };
  }

  let reqOriginUrl: URL | null = null;
  try {
    reqOriginUrl = new URL(reqOrigin);
  } catch {
    return { origin: null, allowCredentials: false };
  }

  const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (reqHost && reqOriginUrl.host.toLowerCase() === reqHost) {
    return { origin: reqOriginUrl.origin, allowCredentials: true };
  }

  if (
    reqOriginUrl.hostname === 'localhost' ||
    reqOriginUrl.hostname === '127.0.0.1' ||
    reqOriginUrl.hostname.endsWith('.local')
  ) {
    return { origin: reqOriginUrl.origin, allowCredentials: true };
  }

  const candidates = [
    ...(process.env.ALLOWED_ORIGIN || '').split(','),
    process.env.BETTER_AUTH_URL || '',
    process.env.NEXT_PUBLIC_APP_URL || '',
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    'https://tdocut.vercel.app',
    'https://tdo-cut.vercel.app',
  ];

  for (const raw of candidates) {
    const clean = raw.trim();
    if (!clean) continue;
    try {
      const normalized = /^https?:\/\//i.test(clean) ? new URL(clean).origin : new URL(`https://${clean}`).origin;
      if (normalized.toLowerCase() === reqOriginUrl.origin.toLowerCase()) {
        return { origin: reqOriginUrl.origin, allowCredentials: true };
      }
    } catch {
      // Ignore malformed env candidate
    }
  }

  return { origin: null, allowCredentials: false };
}

export function applyApiCors(
  req: IncomingMessage,
  res: ServerResponse,
  methods: string = 'GET, POST, PUT, DELETE, OPTIONS'
): boolean {
  const { origin, allowCredentials } = resolveAllowedCorsOrigin(req);
  res.setHeader('Vary', 'Origin');
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (allowCredentials) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  } else if (typeof res.removeHeader === 'function') {
    res.removeHeader('Access-Control-Allow-Credentials');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-tdocut-workspace');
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
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    /^fe[89ab][0-9a-f]:/i.test(host) ||
    /^f[cd][0-9a-f]{2}:/i.test(host) ||
    /^::ffff:(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.)/i.test(host)
  ) {
    throw new Error('Custom API baseUrl cannot target private, loopback, or metadata hosts');
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      throw new Error('Custom API baseUrl cannot target reserved or private IP ranges');
    }
  }
  return parsed.toString().replace(/\/$/, '');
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
  const message = err instanceof Error && err.message ? err.message : fallbackMessage;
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
    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve(null);
    });
  });
}

export function extractRouteId(req: VercelRequest, segmentOffsetFromEnd: number = 0): string {
  const qId = req.query?.id;
  if (typeof qId === 'string' && qId.trim()) return decodeURIComponent(qId.trim());
  if (Array.isArray(qId) && qId[0]) return decodeURIComponent(String(qId[0]).trim());
  const urlPath = (req.url || '').split('?')[0];
  const parts = urlPath.split('/').filter(Boolean);
  const idx = parts.length - 1 - segmentOffsetFromEnd;
  return idx >= 0 ? decodeURIComponent(parts[idx] || '') : '';
}
