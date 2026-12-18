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
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
    return;
  }

  const mem = process.memoryUsage();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = 200;
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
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
        dbStatus: '/api/db/status',
        projects: '/api/projects',
        projectById: '/api/projects/:id',
        projectSnapshots: '/api/projects/:id?snapshots=1',
        projectTrash: '/api/projects/:id/trash',
        projectDuplicate: '/api/projects/:id/duplicate',
        settings: '/api/settings',
        aiProxy: '/api/ai-proxy',
        transcribe: '/api/transcribe',
        translate: '/api/translate',
        auth: '/api/auth/*',
      },
      timestamp: new Date().toISOString(),
    })
  );
}
