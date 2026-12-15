import type { IncomingMessage, ServerResponse } from 'http';

export type VercelRequest = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
  body?: any;
};

export function applyApiCors(
  req: IncomingMessage,
  res: ServerResponse,
  methods: string = 'GET, POST, PUT, DELETE, OPTIONS'
): boolean {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const allowedOrigin = process.env.ALLOWED_ORIGIN?.trim() || reqOrigin || '*';
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

export async function readJsonBody<T = any>(req: VercelRequest, maxBytes: number = 12 * 1024 * 1024): Promise<T | null> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body) as T;
      } catch {
        return null;
      }
    }
    return req.body as T;
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        chunks.length = 0;
        resolve(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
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
    req.on('error', () => resolve(null));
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
