import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_VERCEL_SERVERLESS_FUNCTIONS,
  listServerlessApiFiles,
  runDeployVerification,
  scanForSecretsAndDesktopPaths,
  verifyRequiredDbFiles,
  verifyVercelConfig,
} from '../../scripts/verify-deploy.mjs';

const ROOT = process.cwd();

function withTempWorkspace(setupFn: (tmpRoot: string) => void | Promise<void>) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tdocut-deploy-guard-'));
  try {
    return setupFn(tmpRoot);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function writeMinimalValidWorkspace(tmpRoot: string, functionCount = 2) {
  const apiDir = path.join(tmpRoot, 'api');
  fs.mkdirSync(path.join(apiDir, '_lib'), { recursive: true });
  fs.writeFileSync(path.join(apiDir, '_lib', 'helper.ts'), 'export const helper = true;\n');

  const functionsMap: Record<string, { maxDuration: number; memory: number }> = {};
  for (let i = 0; i < functionCount; i += 1) {
    const fnName = `fn${i}.ts`;
    fs.writeFileSync(path.join(apiDir, fnName), 'export default function handler() {}\n');
    functionsMap[`api/${fnName}`] = { maxDuration: 10, memory: 256 };
  }

  fs.writeFileSync(
    path.join(tmpRoot, 'vercel.json'),
    JSON.stringify(
      {
        outputDirectory: 'dist',
        functions: functionsMap,
        rewrites: [{ source: '/((?!api/).*)', destination: '/index.html' }],
      },
      null,
      2
    )
  );

  fs.mkdirSync(path.join(tmpRoot, 'src', 'db'), { recursive: true });
  fs.mkdirSync(path.join(tmpRoot, 'db', 'migrations'), { recursive: true });
  const schemaContent = `
CREATE TABLE IF NOT EXISTS projects (id VARCHAR(255) PRIMARY KEY, updated_at TIMESTAMPTZ, is_deleted_in_trash BOOLEAN, clips JSONB);
CREATE TABLE IF NOT EXISTS app_settings (key VARCHAR(128) PRIMARY KEY);
CREATE TABLE IF NOT EXISTS project_snapshots (id VARCHAR(255) PRIMARY KEY, project_id VARCHAR(255), version INT);
CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_is_deleted ON projects (is_deleted_in_trash);
CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid_version ON project_snapshots (project_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_projects_clips_gin ON projects USING GIN (clips);
`;
  fs.writeFileSync(path.join(tmpRoot, 'db', 'schema.sql'), schemaContent);
  fs.writeFileSync(path.join(tmpRoot, 'db', 'migrations', '001_init.sql'), schemaContent);
  fs.writeFileSync(path.join(tmpRoot, 'db', 'migrations', '002_snapshots_indexes.sql'), schemaContent);
  fs.writeFileSync(path.join(tmpRoot, 'src', 'db', 'schema.sql'), schemaContent);
}

test('repository passes full runDeployVerification checks', () => {
  const report = runDeployVerification(ROOT);
  assert.equal(report.ok, true, `Expected deploy verification to pass, got: ${report.errors.join('; ')}`);
  assert.ok(report.vercel.apiFiles.length <= MAX_VERCEL_SERVERLESS_FUNCTIONS);
  assert.equal(report.vercel.apiFiles.length, 11);
  assert.ok(report.vercel.rewritesCount >= 1);
  assert.equal(report.secretsAndPaths.findings.length, 0);
  assert.ok(report.secretsAndPaths.scannedFiles > 10);
  assert.equal(report.db.verifiedFiles.length, 4);
});

test('Dockerfile and docker-compose.yml harden runtime, healthcheck, and DB persistence', () => {
  const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
  assert.match(dockerfile, /FROM\s+node:22-bookworm-slim\s+AS\s+base/i);
  assert.match(dockerfile, /FROM\s+base\s+AS\s+deps/i);
  assert.match(dockerfile, /FROM\s+base\s+AS\s+builder/i);
  assert.match(dockerfile, /FROM\s+base\s+AS\s+runner/i);
  assert.match(dockerfile, /ffmpeg/i);
  assert.match(dockerfile, /curl/i);
  assert.match(dockerfile, /HEALTHCHECK[\s\S]*curl/i);
  assert.match(dockerfile, /USER\s+tdocut\b/);

  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /image:\s*postgres:16-alpine/i);
  assert.match(compose, /pg_isready/);
  assert.match(compose, /tdocut_pgdata:/);
  assert.match(compose, /tdocut_projects:/);
  assert.doesNotMatch(compose, /AIza[0-9A-Za-z_-]{20,}/);
});

test('verifyVercelConfig rejects >12 serverless functions and invalid rewrite rules', () => {
  withTempWorkspace((tmpRoot) => {
    writeMinimalValidWorkspace(tmpRoot, 13);
    const overLimit = verifyVercelConfig(tmpRoot);
    assert.equal(overLimit.ok, false);
    assert.equal(listServerlessApiFiles(path.join(tmpRoot, 'api')).length, 13);
    assert.ok(overLimit.errors.some((e) => e.includes('limit exceeded')));
  });

  withTempWorkspace((tmpRoot) => {
    writeMinimalValidWorkspace(tmpRoot, 2);
    fs.writeFileSync(
      path.join(tmpRoot, 'vercel.json'),
      JSON.stringify({
        outputDirectory: 'dist',
        functions: {
          'api/fn0.ts': { maxDuration: 10 },
          'api/fn1.ts': { maxDuration: 10 },
        },
        rewrites: [{ source: '/(.*)', destination: 'relative-no-slash.html' }],
      })
    );
    const badRewrite = verifyVercelConfig(tmpRoot);
    assert.equal(badRewrite.ok, false);
    assert.ok(badRewrite.errors.some((e) => e.includes('must start with "/"')));
    assert.ok(badRewrite.errors.some((e) => e.includes('non-API SPA fallback')));
  });
});

test('scanForSecretsAndDesktopPaths catches real API keys and absolute desktop paths while allowing placeholders', () => {
  withTempWorkspace((tmpRoot) => {
    writeMinimalValidWorkspace(tmpRoot, 1);

    // Construct synthetic secrets dynamically so this test file never stores literal leaked tokens
    const fakeGoogleKey = 'AIza' + 'SyD9876543210abcdefghijklmnopqrstu12';
    const fakeOpenAiKey = 'sk-proj-' + 'AbCdEfGhIjKlMnOpQrStUvWxYz9876';
    const fakeGroqKey = 'gsk_' + 'AbCdEfGhIjKlMnOpQrStUvWxYz123456';
    const fakeWinDesktop = ['C:', 'Users', 'alice', 'Desktop', 'clip.mp4'].join('\\');
    const fakeMacDesktop = ['', 'Users', 'alice', 'Desktop', 'clip.mp4'].join('/');

    fs.writeFileSync(
      path.join(tmpRoot, 'src', 'safe.ts'),
      `export const placeholders = ['AQ.... / AIzaSy...', 'sk-proj-...', 'gsk_...'];\n`
    );
    const clean = scanForSecretsAndDesktopPaths(tmpRoot);
    assert.equal(clean.ok, true);
    assert.equal(clean.findings.length, 0);

    fs.writeFileSync(
      path.join(tmpRoot, 'src', 'leaked.ts'),
      [
        `const a = "${fakeGoogleKey}";`,
        `const b = "${fakeOpenAiKey}";`,
        `const c = "${fakeGroqKey}";`,
        `const d = "${fakeWinDesktop}";`,
        `const e = "${fakeMacDesktop}";`,
      ].join('\n')
    );

    const dirty = scanForSecretsAndDesktopPaths(tmpRoot);
    assert.equal(dirty.ok, false);
    assert.equal(dirty.findings.length, 5);
    assert.equal(dirty.findings.filter((f) => f.kind === 'secret').length, 3);
    assert.equal(dirty.findings.filter((f) => f.kind === 'desktop_path').length, 2);
  });
});

test('verifyRequiredDbFiles detects missing migration files', () => {
  withTempWorkspace((tmpRoot) => {
    writeMinimalValidWorkspace(tmpRoot, 1);
    fs.rmSync(path.join(tmpRoot, 'db', 'migrations', '002_snapshots_indexes.sql'));
    const res = verifyRequiredDbFiles(tmpRoot);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('002_snapshots_indexes.sql')));
  });
});
