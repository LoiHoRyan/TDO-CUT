import type { IncomingMessage, ServerResponse } from 'http';

export const config = {
  maxDuration: 10,
};

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Origin', reqOrigin || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const mem = process.memoryUsage();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      service: 'tdo-cut-vercel-api',
      runtime: 'vercel-nodejs',
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      endpoints: {
        tts: '/api/tts',
        health: '/api/health',
      },
      timestamp: new Date().toISOString(),
    })
  );
}
