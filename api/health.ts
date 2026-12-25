import type { IncomingMessage, ServerResponse } from 'http';
import { applyApiCors } from './_lib/http.js';

export const config = {
  maxDuration: 10,
};

const GITHUB_LATEST_MANIFEST_URL =
  'https://github.com/LoiHoRyan/TDO-CUT/releases/latest/download/latest.json';
let cachedDesktopManifest: { json: string; fetchedAtMs: number } | null = null;

function validateManifestPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  const sha256 = typeof obj.sha256 === 'string' ? obj.sha256.trim().toLowerCase() : '';
  const downloadUrl = typeof obj.downloadUrl === 'string' ? obj.downloadUrl.trim() : '';
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) return null;
  if (!/^[a-f0-9]{64}$/.test(sha256)) return null;
  if (!downloadUrl.startsWith('https://github.com/LoiHoRyan/TDO-CUT/')) return null;
  let enginePack: Record<string, unknown> | undefined;
  if (obj.enginePack && typeof obj.enginePack === 'object' && !Array.isArray(obj.enginePack)) {
    const ep = obj.enginePack as Record<string, unknown>;
    const epUrl = typeof ep.downloadUrl === 'string' ? ep.downloadUrl.trim() : '';
    const epSha = typeof ep.sha256 === 'string' ? ep.sha256.trim().toLowerCase() : '';
    if (
      epUrl.startsWith('https://github.com/LoiHoRyan/TDO-CUT/') &&
      /^[a-f0-9]{64}$/.test(epSha)
    ) {
      enginePack = {
        fileName:
          typeof ep.fileName === 'string' && /^[A-Za-z0-9._-]+\.zip$/i.test(ep.fileName)
            ? ep.fileName
            : 'TDOCUT-Engine-Pack-win-x64.zip',
        downloadUrl: epUrl,
        sha256: epSha,
        ...(typeof ep.sizeBytes === 'number' && ep.sizeBytes > 0 ? { sizeBytes: ep.sizeBytes } : {}),
      };
    }
  }
  return {
    version,
    installerName:
      typeof obj.installerName === 'string' && /^[A-Za-z0-9._-]+\.exe$/i.test(obj.installerName)
        ? obj.installerName
        : 'TDOCUT_Setup.exe',
    downloadUrl,
    sha256,
    ...(typeof obj.sizeBytes === 'number' && obj.sizeBytes > 0 ? { sizeBytes: obj.sizeBytes } : {}),
    ...(typeof obj.publishedAt === 'string' ? { publishedAt: obj.publishedAt } : {}),
    ...(typeof obj.releaseNotesEn === 'string' ? { releaseNotesEn: obj.releaseNotesEn } : {}),
    ...(typeof obj.releaseNotesVi === 'string' ? { releaseNotesVi: obj.releaseNotesVi } : {}),
    ...(enginePack ? { enginePack } : {}),
  };
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (applyApiCors(req, res, 'GET, HEAD, OPTIONS')) {
    return;
  }
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
    return;
  }

  const reqUrl = new URL(req.url || '/api/health', 'https://tdocut.vercel.app');
  if (reqUrl.searchParams.get('desktop_manifest') === '1') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    const now = Date.now();
    if (cachedDesktopManifest && now - cachedDesktopManifest.fetchedAtMs < 5 * 60 * 1000) {
      res.statusCode = 200;
      if (req.method === 'HEAD') res.end();
      else res.end(cachedDesktopManifest.json);
      return;
    }
    try {
      const resp = await fetch(GITHUB_LATEST_MANIFEST_URL, {
        headers: { 'User-Agent': 'TDOCUT-Vercel-Manifest-Proxy', Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const parsed = validateManifestPayload(await resp.json());
        if (parsed) {
          const json = JSON.stringify(parsed);
          cachedDesktopManifest = { json, fetchedAtMs: now };
          res.statusCode = 200;
          if (req.method === 'HEAD') res.end();
          else res.end(json);
          return;
        }
      }
    } catch {
      // Fall through to cached or 503 response below
    }
    if (cachedDesktopManifest) {
      res.statusCode = 200;
      if (req.method === 'HEAD') res.end();
      else res.end(cachedDesktopManifest.json);
      return;
    }
    res.statusCode = 503;
    res.end(JSON.stringify({ ok: false, error: 'Desktop release manifest temporarily unavailable' }));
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
        desktopVersion: '/desktop-version.json',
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
