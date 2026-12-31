import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyApiCors,
  extractRouteId,
  handleApiError,
  isBlockedIpAddress,
  PayloadTooLargeError,
  readJsonBody,
  validateExternalBaseUrl,
  type VercelRequest,
} from '../../api/_lib/http';
import ttsHandler from '../../api/tts';
import healthHandler from '../../api/health';
import projectsHandler from '../../api/projects';
import projectByIdHandler from '../../api/projects/[id]';
import settingsHandler from '../../api/settings';
import authCatchAllHandler from '../../api/auth';
import dbStatusHandler from '../../api/db/status';
import translateHandler from '../../api/translate';
import aiProxyHandler from '../../api/ai-proxy';
import transcribeHandler from '../../api/transcribe';
import { isAdminOwnerEmail } from '../server/auth';
import { GUEST_MAX_LOCAL_PROJECTS } from './projectDatabase';
import {
  resolveGmailSmtpConfig,
  sendCoAdminOtpEmailViaGmail,
  sendPrimaryTransferNoticeViaGmail,
  sendVerificationEmailViaGmail,
} from '../server/mailer';
import {
  ALL_ADMIN_PERMISSIONS,
  DbNotConfiguredError,
  ensureDbReady,
  generate6DigitAdminOtp,
  getAllProjectsFromDb,
  getPostgresStatus,
  hasAdminPermission,
  hashAdminActionOtp,
  initPostgresDatabase,
  MAX_CLOUD_ASSET_BYTES,
  normalizeAdminPermissions,
  resolveDatabaseConnectionInfo,
  upsertProjectAssetChunkInDb,
  verifyAdminActionOtpHash,
} from '../server/db';
import { createDefaultClip, getClipsInMarqueeBox } from './timelineEngine';

const ROOT = process.cwd();

const DB_ENV_KEYS = [
  'POSTGRES_URL',
  'DATABASE_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRES_URL_NON_POOLING',
  'NEON_DATABASE_URL',
  'PG_CONNECTION_STRING',
  'PGHOST',
  'PGUSER',
  'PGDATABASE',
  'PGPASSWORD',
  'PGPORT',
  'VERCEL',
] as const;

function withClearedDbEnv<T>(fn: () => Promise<T> | T): Promise<T> | T {
  const saved: Record<string, string | undefined> = {};
  for (const k of DB_ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  const restore = () => {
    for (const k of DB_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };
  try {
    const out = fn();
    if (out && typeof (out as Promise<T>).then === 'function') {
      return (out as Promise<T>).finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

function createMockRes() {
  const headers: Record<string, string> = {};
  const chunks: Buffer[] = [];
  const res = {
    statusCode: 200,
    writableEnded: false,
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    end(chunk?: any) {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      res.writableEnded = true;
    },
  };
  return {
    res: res as unknown as ServerResponse,
    headers,
    getBodyBuffer: () => Buffer.concat(chunks),
    getJson: () => JSON.parse(Buffer.concat(chunks).toString('utf8')),
  };
}

function listServerlessApiFiles(dir: string, relBase = 'api'): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('_')) continue;
    const fullPath = path.join(dir, entry.name);
    const relPath = `${relBase}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...listServerlessApiFiles(fullPath, relPath));
    } else if (entry.isFile() && /\.(ts|js)$/.test(entry.name)) {
      results.push(relPath);
    }
  }
  return results.sort();
}

test('vercel.json configures all API serverless functions and non-api SPA fallback', () => {
  const vercelRaw = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
  const vercelCfg = JSON.parse(vercelRaw);

  assert.equal(vercelCfg.outputDirectory, 'dist');
  const fnKeys = Object.keys(vercelCfg.functions || {});
  const expectedFns = [
    'api/tts.ts',
    'api/health.ts',
    'api/db/status.ts',
    'api/projects.ts',
    'api/projects/[id].ts',
    'api/projects/[id]/trash.ts',
    'api/projects/[id]/duplicate.ts',
    'api/settings.ts',
    'api/ai-proxy.ts',
    'api/transcribe.ts',
    'api/translate.ts',
  ];

  for (const fnPath of expectedFns) {
    assert.ok(fnKeys.includes(fnPath), `vercel.json missing function entry: ${fnPath}`);
    assert.ok(fs.existsSync(path.join(ROOT, fnPath)), `missing serverless file: ${fnPath}`);
  }

  assert.ok(
    Array.isArray(vercelCfg.rewrites) &&
      vercelCfg.rewrites.some((r: any) => r.source === '/((?!api/).*)' && r.destination === '/index.html')
  );
});

test('Vercel api/ serverless function count stays strictly <= 12 (currently 12)', () => {
  const discovered = listServerlessApiFiles(path.join(ROOT, 'api'));
  assert.ok(discovered.length <= 12, `Too many Vercel functions: ${discovered.length}`);
  assert.equal(discovered.length, 12);

  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const configured = Object.keys(vercelCfg.functions || {}).sort();
  assert.deepEqual(configured, discovered);
});

test('PostgreSQL schema, Neon connection resolver, and Docker stack files are intact', () => {
  const schemaSql = fs.readFileSync(path.join(ROOT, 'src/db/schema.sql'), 'utf8');
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS projects/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS project_snapshots/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS app_settings/i);

  const dbSource = fs.readFileSync(path.join(ROOT, 'src/server/db.ts'), 'utf8');
  assert.match(dbSource, /version\s*=\s*projects\.version\s*\+\s*1/i);
  assert.match(dbSource, /RETURNING\s+version/i);

  assert.ok(fs.existsSync(path.join(ROOT, 'Dockerfile')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docker-compose.yml')));
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /postgres:16/i);
  assert.match(compose, /tdocut_pgdata/i);
});

test('DB fast-fails immediately with DbNotConfiguredError when no database URL is configured', async () => {
  await withClearedDbEnv(async () => {
    const info = resolveDatabaseConnectionInfo();
    assert.equal(info.configured, false);
    assert.equal(info.provider, 'unconfigured');
    assert.equal(info.connectionString, '');

    const startMs = Date.now();
    await assert.rejects(
      () => ensureDbReady(),
      (err: unknown) => err instanceof DbNotConfiguredError && err.code === 'DB_NOT_CONFIGURED'
    );
    await assert.rejects(
      () => getAllProjectsFromDb(),
      (err: unknown) => err instanceof DbNotConfiguredError && err.code === 'DB_NOT_CONFIGURED'
    );
    const status = await getPostgresStatus();
    assert.equal(status.connected, false);
    assert.equal(status.configured, false);
    assert.equal(status.provider, 'unconfigured');
    assert.equal(await initPostgresDatabase(), false);
    assert.ok(Date.now() - startMs < 500, 'Expected fast-fail well below 6s pool timeout');
  });
});

test('readJsonBody and API routes return HTTP 413 on payload size overflow', async () => {
  const oversizedStream = Readable.from([Buffer.alloc(200, 'a')]) as unknown as VercelRequest;
  oversizedStream.headers = {};
  await assert.rejects(
    () => readJsonBody(oversizedStream, 64),
    (err: unknown) => err instanceof PayloadTooLargeError && err.statusCode === 413
  );

  const mock = createMockRes();
  const oversizedStreamWithRes = Readable.from([Buffer.alloc(200, 'b')]) as unknown as VercelRequest;
  oversizedStreamWithRes.headers = {};
  await assert.rejects(
    () => readJsonBody(oversizedStreamWithRes, 64, mock.res),
    (err: unknown) => err instanceof PayloadTooLargeError && err.statusCode === 413
  );
  assert.equal(mock.res.statusCode, 413);
  assert.equal(mock.getJson().ok, false);

  const preParsedOverflowReq = {
    headers: {},
    body: { text: 'x'.repeat(256) },
  } as unknown as VercelRequest;
  await assert.rejects(
    () => readJsonBody(preParsedOverflowReq, 64),
    (err: unknown) => err instanceof PayloadTooLargeError && err.statusCode === 413
  );

  // End-to-end check on POST /api/projects and POST /api/projects/:id?snapshots=1 via Content-Length overflow
  const projMock = createMockRes();
  const projReq = Readable.from([]) as unknown as VercelRequest;
  projReq.method = 'POST';
  projReq.url = '/api/projects';
  projReq.headers = { 'content-length': String(20 * 1024 * 1024) };
  await projectsHandler(projReq, projMock.res);
  assert.equal(projMock.res.statusCode, 413);

  const snapMock = createMockRes();
  const snapReq = Readable.from([]) as unknown as VercelRequest;
  snapReq.method = 'POST';
  snapReq.url = '/api/projects/proj_123?snapshots=1';
  snapReq.headers = { 'content-length': String(20 * 1024 * 1024) };
  await projectByIdHandler(snapReq, snapMock.res);
  assert.equal(snapMock.res.statusCode, 413);
});

test('api/tts.ts handles pre-parsed Express req.body before raw stream and enforces 413', async () => {
  // 1. Pre-parsed req.body must NOT iterate the raw request stream
  const createPoisonedStreamReq = (body: unknown, method = 'POST', url = '/api/tts') => {
    const req: any = {
      method,
      url,
      headers: {},
      body,
      [Symbol.asyncIterator]() {
        throw new Error('Must check pre-parsed req.body before reading raw stream');
      },
    };
    return req as IncomingMessage;
  };

  // Missing text in pre-parsed body -> 400 (without iterating stream)
  const emptyMock = createMockRes();
  await ttsHandler(createPoisonedStreamReq({ text: '   ' }), emptyMock.res);
  assert.equal(emptyMock.res.statusCode, 400);
  assert.equal(emptyMock.getJson().error, 'Missing text');

  // Pre-parsed body exceeding 16 KB -> 413 (without iterating stream)
  const bigMock = createMockRes();
  await ttsHandler(createPoisonedStreamReq({ text: 'a'.repeat(20 * 1024) }), bigMock.res);
  assert.equal(bigMock.res.statusCode, 413);
  assert.equal(bigMock.getJson().error, 'Request body too large');

  // Valid pre-parsed Express JSON body (using non-Edge language 'af' to hit mocked fetch cleanly)
  const origFetch = globalThis.fetch;
  const fakeMp3 = Buffer.from('ID3-FAKE-MP3-BYTES');
  globalThis.fetch = (async () =>
    new Response(fakeMp3, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg' },
    })) as typeof fetch;

  try {
    const okMock = createMockRes();
    await ttsHandler(createPoisonedStreamReq({ text: 'Hello Express', lang: 'af' }), okMock.res);
    assert.equal(okMock.res.statusCode, 200);
    assert.equal(okMock.headers['content-type'], 'audio/mpeg');
    assert.deepEqual(okMock.getBodyBuffer(), fakeMp3);

    // 2. Raw stream fallback (Vercel unparsed stream) also works cleanly
    const rawStreamReq = Readable.from([
      Buffer.from(JSON.stringify({ text: 'Hello Vercel Stream', lang: 'af' })),
    ]) as unknown as IncomingMessage;
    rawStreamReq.method = 'POST';
    rawStreamReq.url = '/api/tts';
    rawStreamReq.headers = {};

    const streamMock = createMockRes();
    await ttsHandler(rawStreamReq, streamMock.res);
    assert.equal(streamMock.res.statusCode, 200);
    assert.equal(streamMock.headers['content-type'], 'audio/mpeg');
    assert.deepEqual(streamMock.getBodyBuffer(), fakeMp3);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('api/projects/[id].ts supports ?snapshots=1 GET/POST and api/health.ts exposes full endpoints catalog', async () => {
  const healthMock = createMockRes();
  const healthReq = { method: 'GET', url: '/api/health', headers: {} } as IncomingMessage;
  healthHandler(healthReq, healthMock.res);
  assert.equal(healthMock.res.statusCode, 200);
  const healthJson = healthMock.getJson();
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.endpoints.tts, '/api/tts');
  assert.equal(healthJson.endpoints.projectById, '/api/projects/:id');
  assert.equal(healthJson.endpoints.projectSnapshots, '/api/projects/:id?snapshots=1');
  assert.equal(healthJson.endpoints.projectTrash, '/api/projects/:id/trash');
  assert.equal(healthJson.endpoints.projectDuplicate, '/api/projects/:id/duplicate');

  await withClearedDbEnv(async () => {
    // GET ?snapshots=1 without DB fast-fails with 503 DB_NOT_CONFIGURED
    const snapGetMock = createMockRes();
    const snapGetReq = {
      method: 'GET',
      url: '/api/projects/proj_abc?snapshots=1',
      headers: {},
    } as unknown as VercelRequest;
    await projectByIdHandler(snapGetReq, snapGetMock.res);
    assert.equal(snapGetMock.res.statusCode, 503);
    assert.equal(snapGetMock.getJson().code, 'DB_NOT_CONFIGURED');

    // POST ?snapshots=1 with invalid body returns 400 before DB call
    const snapBadMock = createMockRes();
    const snapBadReq = Readable.from([]) as unknown as VercelRequest;
    snapBadReq.method = 'POST';
    snapBadReq.url = '/api/projects/proj_abc?snapshots=1';
    snapBadReq.headers = {};
    await projectByIdHandler(snapBadReq, snapBadMock.res);
    assert.equal(snapBadMock.res.statusCode, 400);

    // POST ?snapshots=1 with valid body without DB fast-fails with 503 DB_NOT_CONFIGURED
    const snapPostMock = createMockRes();
    const snapPostReq = {
      method: 'POST',
      url: '/api/projects/proj_abc?snapshots=1',
      headers: {},
      body: { label: 'Checkpoint 1', source: 'manual', clips: [] },
    } as unknown as VercelRequest;
    await projectByIdHandler(snapPostReq, snapPostMock.res);
    assert.equal(snapPostMock.res.statusCode, 503);
    assert.equal(snapPostMock.getJson().code, 'DB_NOT_CONFIGURED');

    // POST without ?snapshots=1 returns 405 Method Not Allowed
    const nonSnapPostMock = createMockRes();
    const nonSnapPostReq = {
      method: 'POST',
      url: '/api/projects/proj_abc',
      headers: {},
      body: {},
    } as unknown as VercelRequest;
    await projectByIdHandler(nonSnapPostReq, nonSnapPostMock.res);
    assert.equal(nonSnapPostMock.res.statusCode, 405);
  });
});

test('Migration 003 defines idempotent project_assets & project_audit_logs DDL with constraints and indexes', () => {
  const mig003Path = path.join(ROOT, 'db/migrations/003_audit_and_assets.sql');
  assert.ok(fs.existsSync(mig003Path), 'Missing db/migrations/003_audit_and_assets.sql');
  const sql = fs.readFileSync(mig003Path, 'utf8');

  // Verify idempotent table & index creation (no bare non-idempotent CREATE TABLE / CREATE INDEX)
  const createTableMatches = sql.match(/CREATE\s+TABLE\b/gi) || [];
  const idempotentTableMatches = sql.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/gi) || [];
  assert.equal(createTableMatches.length, 2);
  assert.equal(idempotentTableMatches.length, 2);

  const createIndexMatches = sql.match(/CREATE\s+(?:UNIQUE\s+)?INDEX\b/gi) || [];
  const idempotentIndexMatches = sql.match(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\b/gi) || [];
  assert.ok(createIndexMatches.length >= 6, 'Expected at least 6 indexes in migration 003');
  assert.equal(createIndexMatches.length, idempotentIndexMatches.length);

  // Tables, foreign keys, constraints, and GIN indexes
  assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+project_assets\b/i);
  assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+project_audit_logs\b/i);
  assert.match(sql, /project_id\s+VARCHAR\(255\)\s+NOT\s+NULL\s+REFERENCES\s+projects\(id\)\s+ON\s+DELETE\s+CASCADE/i);
  assert.match(sql, /CHECK\s*\(\s*asset_kind\s+IN\s*\(/i);
  assert.match(sql, /CHECK\s*\(\s*byte_size\s*>=\s*0\s*\)/i);
  assert.match(sql, /CHECK\s*\(\s*duration_sec\s*>=\s*0\s*\)/i);
  assert.match(sql, /CHECK\s*\(\s*proxy_status\s+IN\s*\(/i);
  assert.match(sql, /CONSTRAINT\s+uq_project_assets_project_storage\s+UNIQUE\s*\(\s*project_id\s*,\s*storage_key\s*\)/i);
  assert.match(sql, /CHECK\s*\(\s*severity\s+IN\s*\(\s*'info'\s*,\s*'warn'\s*,\s*'error'\s*\)\s*\)/i);
  assert.match(sql, /ON\s+project_assets\s+USING\s+GIN\s*\(\s*metadata\s*\)/i);
  assert.match(sql, /ON\s+project_audit_logs\s+USING\s+GIN\s*\(\s*details\s*\)/i);
});

test('api/projects/[id].ts supports ?assets=1 and ?audit=1 and db.ts queries workspace, assets & audit tables', async () => {
  await withClearedDbEnv(async () => {
    const assetsMock = createMockRes();
    await projectByIdHandler(
      { method: 'GET', url: '/api/projects/proj_abc?assets=1', headers: {} } as unknown as VercelRequest,
      assetsMock.res
    );
    assert.equal(assetsMock.res.statusCode, 503);
    assert.equal(assetsMock.getJson().code, 'DB_NOT_CONFIGURED');

    const auditMock = createMockRes();
    await projectByIdHandler(
      { method: 'GET', url: '/api/projects/proj_abc?audit=1', headers: {} } as unknown as VercelRequest,
      auditMock.res
    );
    assert.equal(auditMock.res.statusCode, 503);
    assert.equal(auditMock.getJson().code, 'DB_NOT_CONFIGURED');
  });

  const dbSrc = fs.readFileSync(path.join(ROOT, 'src/server/db.ts'), 'utf8');
  assert.match(dbSrc, /project_assets/);
  assert.match(dbSrc, /project_audit_logs/);
  assert.match(dbSrc, /workspaceId/);
});

test('getClipsInMarqueeBox selects all 80 subtitle clips across a 03:19 timeline without partial caps', () => {
  const clips = Array.from({ length: 80 }, (_, idx) =>
    createDefaultClip({
      id: `sub-clip-${idx + 1}`,
      name: `sub-${idx + 1}.txt`,
      trackIndex: 6,
      startTime: idx * 2.4,
      duration: 2.0,
      mediaKind: 'image',
      subtitleText: `Phụ đề ${idx + 1}`,
    })
  );
  // Drag covering 0s..200s on track 6 selects all 80 clips
  const fullSelection = getClipsInMarqueeBox(clips, 0, 200, [6]);
  assert.equal(fullSelection.length, 80);

  // Drag stopping near off-screen boundary (0s..143.5s) explains partial subset (~60 clips) before auto-scroll
  const partialSelection = getClipsInMarqueeBox(clips, 0, 143.5, [6]);
  assert.equal(partialSelection.length, 60);
});

test('api/tts.ts defines Edge TTS timeout and cooldown circuit breaker for fast batch fallback', () => {
  const ttsSrc = fs.readFileSync(path.join(ROOT, 'api/tts.ts'), 'utf8');
  assert.match(ttsSrc, /EDGE_TTS_COOLDOWN_MS/);
  assert.match(ttsSrc, /edgeTtsCooldownUntilMs/);
});

test('api/auth.ts, mailer, and migration 005 follow serverless & idempotent SQL contracts', async () => {
  const mig005Path = path.join(ROOT, 'db/migrations/005_better_auth.sql');
  assert.equal(fs.existsSync(mig005Path), true);
  const sql = fs.readFileSync(mig005Path, 'utf8');
  assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"user"/i);
  assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"session"/i);
  assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"account"/i);
  assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"verification"/i);

  const authHandlerSrc = fs.readFileSync(path.join(ROOT, 'api/auth.ts'), 'utf8');
  assert.match(authHandlerSrc, /from\s+'\.\/_lib\/http\.js'/);
  assert.match(authHandlerSrc, /from\s+'\.\.\/src\/server\/auth\.js'/);
  assert.match(authHandlerSrc, /__authPath/);
  assert.match(authHandlerSrc, /set-auth-token/);

  const serverAuthSrc = fs.readFileSync(path.join(ROOT, 'src/server/auth.ts'), 'utf8');
  assert.match(serverAuthSrc, /bearer\(/);
  assert.match(serverAuthSrc, /emailOTP\(/);
  assert.match(serverAuthSrc, /otpLength:\s*6/);
  assert.match(serverAuthSrc, /GOOGLE_CLIENT_ID/);
  assert.match(serverAuthSrc, /GOOGLE_CLIENT_SECRET/);

  await withClearedDbEnv(async () => {
    const authMock = createMockRes();
    await authCatchAllHandler(
      { method: 'GET', url: '/api/auth/get-session', headers: {} } as unknown as VercelRequest,
      authMock.res
    );
    assert.equal(authMock.res.statusCode, 503);
    assert.equal(authMock.getJson().code, 'DB_NOT_CONFIGURED');
  });

  const savedUser = process.env.GMAIL_USER;
  const savedPass = process.env.GMAIL_APP_PASSWORD;
  try {
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
    assert.equal(resolveGmailSmtpConfig().configured, false);
    const mailRes = await sendVerificationEmailViaGmail({
      to: 'test@example.com',
      name: 'Tester',
      url: 'https://tdo-cut.vercel.app/verify',
    });
    assert.equal(mailRes.sent, false);
    assert.equal(mailRes.reason, 'GMAIL_NOT_CONFIGURED');
  } finally {
    if (savedUser === undefined) delete process.env.GMAIL_USER;
    else process.env.GMAIL_USER = savedUser;
    if (savedPass === undefined) delete process.env.GMAIL_APP_PASSWORD;
    else process.env.GMAIL_APP_PASSWORD = savedPass;
  }
});

test('Admin API /api/admin/* strictly blocks unauthenticated callers, migration 006 & guest limits stay enforced', async () => {
  assert.equal(GUEST_MAX_LOCAL_PROJECTS, 2);
  assert.equal(isAdminOwnerEmail('hophucloihpl@gmail.com'), true);
  assert.equal(isAdminOwnerEmail('HOPHUCLLOIHPL@GMAIL.COM'), false);
  assert.equal(isAdminOwnerEmail('guest@example.com'), false);

  const mig006Path = path.join(ROOT, 'db/migrations/006_auth_ownership.sql');
  assert.equal(fs.existsSync(mig006Path), true);
  const sql = fs.readFileSync(mig006Path, 'utf8');
  assert.match(sql, /ALTER\s+TABLE\s+projects\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+user_id/i);
  assert.match(sql, /ALTER\s+TABLE\s+app_settings\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+user_id/i);

  const mailerSrc = fs.readFileSync(path.join(ROOT, 'src/server/mailer.ts'), 'utf8');
  assert.match(mailerSrc, /font-size:36px/);
  assert.match(mailerSrc, /Xác thực ngay/);

  const serverAuthSrc = fs.readFileSync(path.join(ROOT, 'src/server/auth.ts'), 'utf8');
  assert.match(serverAuthSrc, /\/verify-otp\?email=/);
  assert.doesNotMatch(serverAuthSrc, /sendVerificationEmail\s*:/);

  await withClearedDbEnv(async () => {
    const adminMock = createMockRes();
    await dbStatusHandler(
      { method: 'GET', url: '/api/db/status?__adminPath=overview', headers: {} } as unknown as VercelRequest,
      adminMock.res
    );
    assert.equal(adminMock.res.statusCode, 401);
    assert.equal(adminMock.getJson().ok, false);

    const purgeMock = createMockRes();
    await dbStatusHandler(
      { method: 'POST', url: '/api/db/status?__adminPath=purge-stale-projects', headers: {} } as unknown as VercelRequest,
      purgeMock.res
    );
    assert.equal(purgeMock.res.statusCode, 401);
    assert.equal(purgeMock.getJson().ok, false);

    // Public destructive workspace & overview endpoints also require auth/admin
    const delWsMock = createMockRes();
    await dbStatusHandler(
      { method: 'DELETE', url: '/api/db/status?workspaceId=ws_victim&purgeProjects=1', headers: {} } as unknown as VercelRequest,
      delWsMock.res
    );
    assert.equal(delWsMock.res.statusCode, 401);

    const overviewMock = createMockRes();
    await dbStatusHandler(
      { method: 'GET', url: '/api/db/status?overview=1', headers: {} } as unknown as VercelRequest,
      overviewMock.res
    );
    // Even if DB is mocked configured, unauthenticated ?overview=1 must be rejected (when DB off it returns status, when configured -> 401)
    assert.ok([200, 401].includes(overviewMock.res.statusCode));
    assert.equal(overviewMock.getJson().overview, undefined);

    // Test with configured DATABASE_URL that /api/projects, /api/settings, /api/db/status?overview=1 return 401 without session
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/tdocut_test';
    const projAuthMock = createMockRes();
    await projectsHandler(
      { method: 'GET', url: '/api/projects?all=1', headers: {} } as unknown as VercelRequest,
      projAuthMock.res
    );
    assert.equal(projAuthMock.res.statusCode, 401);

    const settingsAuthMock = createMockRes();
    await settingsHandler(
      { method: 'GET', url: '/api/settings', headers: {} } as unknown as VercelRequest,
      settingsAuthMock.res
    );
    assert.equal(settingsAuthMock.res.statusCode, 401);
  });
});

test('CORS helper does not reflect untrusted third-party Origin with credentials', () => {
  const evilMock = createMockRes();
  applyApiCors(
    { method: 'GET', headers: { origin: 'https://evil-attacker.example.com', host: 'tdocut.vercel.app' } } as any,
    evilMock.res
  );
  assert.equal(evilMock.headers['access-control-allow-origin'], undefined);
  assert.equal(evilMock.headers['access-control-allow-credentials'], undefined);

  const trustedMock = createMockRes();
  applyApiCors(
    { method: 'GET', headers: { origin: 'https://tdocut.vercel.app', host: 'tdocut.vercel.app' } } as any,
    trustedMock.res
  );
  assert.equal(trustedMock.headers['access-control-allow-origin'], 'https://tdocut.vercel.app');
  assert.equal(trustedMock.headers['access-control-allow-credentials'], 'true');
});

test('api/projects/[id].ts ?assetBlob=1 enforces DB/auth/method guards and chunk size bounds', async () => {
  await withClearedDbEnv(async () => {
    const putMock = createMockRes();
    await projectByIdHandler(
      { method: 'PUT', url: '/api/projects/proj_chunk?assetBlob=1', headers: {} } as unknown as VercelRequest,
      putMock.res
    );
    assert.equal(putMock.res.statusCode, 405);

    const getNoDbMock = createMockRes();
    await projectByIdHandler(
      { method: 'GET', url: '/api/projects/proj_chunk?assetBlob=1&listKeys=1', headers: {} } as unknown as VercelRequest,
      getNoDbMock.res
    );
    assert.equal(getNoDbMock.res.statusCode, 503);
    assert.equal(getNoDbMock.getJson().code, 'DB_NOT_CONFIGURED');

    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/tdocut_test';
    const unauthPostMock = createMockRes();
    await projectByIdHandler(
      { method: 'POST', url: '/api/projects/proj_chunk?assetBlob=1', headers: {} } as unknown as VercelRequest,
      unauthPostMock.res
    );
    assert.equal(unauthPostMock.res.statusCode, 401);
  });

  await assert.rejects(
    () =>
      upsertProjectAssetChunkInDb({
        projectId: 'proj_1',
        storageKey: 'media_1',
        chunkIndex: 0,
        totalChunks: 1,
        mimeType: 'video/mp4',
        byteSize: MAX_CLOUD_ASSET_BYTES + 1,
        chunkBase64: Buffer.from('abc').toString('base64'),
      }),
    /25 MB/i
  );

  await assert.rejects(
    () =>
      upsertProjectAssetChunkInDb({
        projectId: 'proj_1',
        storageKey: 'media_1',
        chunkIndex: 3,
        totalChunks: 2,
        mimeType: 'video/mp4',
        byteSize: 100,
        chunkBase64: Buffer.from('abc').toString('base64'),
      }),
    /Invalid chunkIndex/i
  );
});

test('http SSRF guards, extractRouteId malformed URI safety, and handleApiError masking work cleanly', async () => {
  assert.equal(isBlockedIpAddress('127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('100.64.0.1'), true);
  assert.equal(isBlockedIpAddress('::ffff:7f00:1'), true);
  assert.equal(isBlockedIpAddress('fc00::1'), true);
  assert.equal(isBlockedIpAddress('8.8.8.8'), false);
  assert.throws(() => validateExternalBaseUrl('https://[::ffff:7f00:1]/v1'), /private|loopback/i);
  assert.throws(() => validateExternalBaseUrl('http://api.openai.com/v1'), /HTTPS/i);

  const malformedReq = { url: '/api/projects/%ZZ', headers: {} } as unknown as VercelRequest;
  assert.equal(extractRouteId(malformedReq), '%ZZ');

  const mock500 = createMockRes();
  handleApiError(mock500.res, new Error('FATAL: password authentication failed for internal-db-host'), 500, 'Internal Server Error');
  assert.equal(mock500.res.statusCode, 500);
  assert.equal(mock500.getJson().error, 'Internal Server Error');

  // Unauthenticated transcribe GET must not advertise server keys
  const origGemini = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'dummy_secret_key_for_test';
  try {
    const transGet = createMockRes();
    await transcribeHandler({ method: 'GET', url: '/api/transcribe', headers: {} } as unknown as VercelRequest, transGet.res);
    assert.equal(transGet.res.statusCode, 200);
    assert.equal(transGet.getJson().hasServerKey, false);

    // Unauthenticated ai-proxy cannot consume server GEMINI_API_KEY
    const proxyUnauth = createMockRes();
    await aiProxyHandler(
      {
        method: 'POST',
        url: '/api/ai-proxy',
        headers: {},
        body: { provider: 'gemini', action: 'chat', userPrompt: 'Hello' },
      } as unknown as VercelRequest,
      proxyUnauth.res
    );
    assert.equal(proxyUnauth.res.statusCode, 401);
  } finally {
    if (origGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGemini;
  }

  // api/translate enforces 500-line batch cap
  const overLinesMock = createMockRes();
  await translateHandler(
    {
      method: 'POST',
      url: '/api/translate',
      headers: {},
      body: { lines: new Array(501).fill('hello') },
    } as unknown as VercelRequest,
    overLinesMock.res
  );
  assert.equal(overLinesMock.res.statusCode, 400);
});

test('new /api/admin/* sub-actions (toggle-verify-user, revoke-sessions, delete-project) enforce auth', async () => {
  await withClearedDbEnv(async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/tdocut_test';
    for (const [subPath, method] of [
      ['toggle-verify-user', 'POST'],
      ['revoke-sessions', 'POST'],
      ['delete-project', 'DELETE'],
    ] as const) {
      const m = createMockRes();
      await dbStatusHandler(
        {
          method,
          url: `/api/admin/${subPath}`,
          query: { __adminPath: subPath },
          headers: {},
          body: {},
        } as unknown as VercelRequest,
        m.res
      );
      assert.equal(m.res.statusCode, 401);
    }
  });
});

test('Admin RBAC permissions, 6-digit OTP HMAC helpers, and dual-confirmation endpoints enforce security contracts', async () => {
  const normalized = normalizeAdminPermissions([
    'view_users',
    'manage_projects',
    'invalid_perm_should_drop',
    'view_users',
  ]);
  assert.deepEqual(normalized, ['view_users', 'manage_projects']);

  assert.equal(
    hasAdminPermission(
      {
        isAdmin: true,
        isPrimaryAdmin: true,
        role: 'primary',
        permissions: [],
        ownerEmail: 'owner@tdocut.app',
        ownerUserId: 'u_owner',
      },
      'delete_users'
    ),
    true
  );

  assert.equal(
    hasAdminPermission(
      {
        isAdmin: true,
        isPrimaryAdmin: false,
        role: 'co_admin',
        permissions: ['view_users', 'manage_projects'],
        ownerEmail: 'owner@tdocut.app',
        ownerUserId: 'u_owner',
      },
      'manage_projects'
    ),
    true
  );
  assert.equal(
    hasAdminPermission(
      {
        isAdmin: true,
        isPrimaryAdmin: false,
        role: 'co_admin',
        permissions: ['view_users', 'manage_projects'],
        ownerEmail: 'owner@tdocut.app',
        ownerUserId: 'u_owner',
      },
      'delete_users'
    ),
    false
  );
  assert.equal(ALL_ADMIN_PERMISSIONS.includes('appoint_admins'), true);

  const otp = generate6DigitAdminOtp();
  assert.match(otp, /^\d{6}$/);
  const hash = hashAdminActionOtp('adm_inv_test', otp);
  assert.equal(verifyAdminActionOtpHash('adm_inv_test', otp, hash), true);
  assert.equal(verifyAdminActionOtpHash('adm_inv_test', '000000', hash), otp === '000000');
  assert.equal(verifyAdminActionOtpHash('adm_inv_other', otp, hash), false);
  assert.equal(verifyAdminActionOtpHash('adm_inv_test', '12345', hash), false);

  const mig007 = fs.readFileSync(path.join(ROOT, 'db/migrations/007_admin_rbac.sql'), 'utf8');
  assert.match(mig007, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+admin_roles/i);
  assert.match(mig007, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+admin_pending_actions/i);

  await withClearedDbEnv(async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/tdocut_test';
    for (const [subPath, method] of [
      ['my-access', 'GET'],
      ['appoint-admin', 'POST'],
      ['verify-admin-otp', 'POST'],
      ['update-admin-permissions', 'POST'],
      ['revoke-admin', 'POST'],
      ['initiate-transfer-owner', 'POST'],
      ['confirm-transfer-owner', 'POST'],
      ['cancel-pending-admin-action', 'POST'],
    ] as const) {
      const m = createMockRes();
      await dbStatusHandler(
        {
          method,
          url: `/api/admin/${subPath}`,
          query: { __adminPath: subPath },
          headers: {},
          body: {},
        } as unknown as VercelRequest,
        m.res
      );
      assert.equal(m.res.statusCode, 401);
    }
  });

  const savedUser = process.env.GMAIL_USER;
  const savedPass = process.env.GMAIL_APP_PASSWORD;
  try {
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
    const coRes = await sendCoAdminOtpEmailViaGmail({
      to: 'staff@example.com',
      inviterEmail: 'owner@example.com',
      otp: '123456',
      permissions: ['view_users'],
    });
    assert.equal(coRes.sent, false);
    assert.equal(coRes.reason, 'GMAIL_NOT_CONFIGURED');

    const trRes = await sendPrimaryTransferNoticeViaGmail({
      to: 'newowner@example.com',
      role: 'recipient',
      fromEmail: 'owner@example.com',
      toEmail: 'newowner@example.com',
      otp: '654321',
    });
    assert.equal(trRes.sent, false);
    assert.equal(trRes.reason, 'GMAIL_NOT_CONFIGURED');
  } finally {
    if (savedUser === undefined) delete process.env.GMAIL_USER;
    else process.env.GMAIL_USER = savedUser;
    if (savedPass === undefined) delete process.env.GMAIL_APP_PASSWORD;
    else process.env.GMAIL_APP_PASSWORD = savedPass;
  }

  const { formatAuthErrorMessage } = await import('../lib/authClient');
  assert.match(
    formatAuthErrorMessage({ code: 'DB_NOT_CONFIGURED', message: 'not configured' }, true),
    /PostgreSQL \/ Neon database/i
  );
  assert.match(
    formatAuthErrorMessage({ message: 'PostgreSQL database is not configured (set POSTGRES_URL)' }, false),
    /Neon/i
  );
  assert.doesNotMatch(
    formatAuthErrorMessage({ message: 'Gmail SMTP is not configured' }, false),
    /Neon|PostgreSQL/i
  );
  assert.match(
    formatAuthErrorMessage({ status: 429, message: 'Too many requests. Please try again later.' }, false),
    /quá nhiều yêu cầu|chờ vài giây/i
  );
  const authServerSrc = fs.readFileSync(path.join(ROOT, 'src/server/auth.ts'), 'utf8');
  assert.match(authServerSrc, /x-vercel-forwarded-for/);
  assert.match(authServerSrc, /ipAddressHeaders/);
  const { resolveTrustedOrigins } = await import('../server/auth');
  assert.ok(
    resolveTrustedOrigins('http://127.0.0.1:47921').includes('http://127.0.0.1:47921'),
    'Desktop WebView2 loopback origin must be trusted for Vercel login'
  );
  assert.ok(
    resolveTrustedOrigins('http://localhost:54321').includes('http://localhost:54321'),
    'Desktop localhost ephemeral origin must be trusted'
  );
  const apiStatusSrc = fs.readFileSync(path.join(ROOT, 'api/db/status.ts'), 'utf8');
  assert.match(apiStatusSrc, /preserveSessionToken/);
});
