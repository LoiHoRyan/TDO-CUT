import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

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

test('PostgreSQL schema, Neon connection resolver, and Docker stack files are intact', () => {
  const schemaSql = fs.readFileSync(path.join(ROOT, 'src/db/schema.sql'), 'utf8');
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS projects/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS project_snapshots/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS app_settings/i);

  assert.ok(fs.existsSync(path.join(ROOT, 'Dockerfile')));
  assert.ok(fs.existsSync(path.join(ROOT, 'docker-compose.yml')));
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /postgres:16/i);
  assert.match(compose, /tdocut_pgdata/i);
});
