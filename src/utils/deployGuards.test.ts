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
  assert.equal(report.vercel.apiFiles.length, 12);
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

test('db/migrations 001, 002, and 003 exist and enforce idempotent DDL (IF NOT EXISTS)', () => {
  const migrations = [
    {
      relPath: 'db/migrations/001_init.sql',
      requiredPatterns: [
        /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+projects\b/i,
        /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+app_settings\b/i,
        /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+project_snapshots\b/i,
        /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+metadata\b/i,
        /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_projects_updated_at\b/i,
      ],
    },
    {
      relPath: 'db/migrations/002_snapshots_indexes.sql',
      requiredPatterns: [
        /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+version\b/i,
        /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_project_snapshots_pid_version\b/i,
        /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_projects_clips_gin\b/i,
      ],
    },
    {
      relPath: 'db/migrations/003_audit_and_assets.sql',
      requiredPatterns: [
        /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+project_assets\b/i,
        /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+project_audit_logs\b/i,
        /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_project_assets_pid_created\b/i,
        /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+idx_project_audit_logs_pid_created\b/i,
      ],
    },
  ];

  for (const mig of migrations) {
    const absPath = path.join(ROOT, mig.relPath);
    assert.equal(fs.existsSync(absPath), true, `Missing migration file: ${mig.relPath}`);
    const sql = fs.readFileSync(absPath, 'utf8');
    assert.ok(sql.trim().length > 0, `Migration file is empty: ${mig.relPath}`);

    for (const pattern of mig.requiredPatterns) {
      assert.match(sql, pattern, `${mig.relPath} missing idempotent DDL pattern ${pattern}`);
    }

    // Ensure every CREATE TABLE / CREATE INDEX / ADD COLUMN uses IF NOT EXISTS
    const bareCreateTable = /\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/i;
    const bareCreateIndex = /\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS\b)/i;
    const bareAddColumn = /\bADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS\b)/i;
    assert.doesNotMatch(sql, bareCreateTable, `${mig.relPath} has non-idempotent CREATE TABLE`);
    assert.doesNotMatch(sql, bareCreateIndex, `${mig.relPath} has non-idempotent CREATE INDEX`);
    assert.doesNotMatch(sql, bareAddColumn, `${mig.relPath} has non-idempotent ADD COLUMN`);
  }
});

test('Wave 7 native C++ headers, C# files, and Python tools exist with zero hardcoded local OS paths or third-party strings', () => {
  const expectedCppHeaders = [
    'tdocut_audio_dsp.hpp',
    'tdocut_chroma_key.hpp',
    'tdocut_color_spaces.hpp',
    'tdocut_core_engine.hpp',
    'tdocut_keyframe_math.hpp',
    'tdocut_lut_loader.hpp',
    'tdocut_timecode.hpp',
    'tdocut_transition_blend.hpp',
    'tdocut_waveform_peaks.hpp',
  ];

  const expectedCsharpFiles = [
    'HybridUiBridge.cs',
    'MediaProbeParser.cs',
    'Program.cs',
    'ProjectBatchPlanner.cs',
    'RenderPresetCatalog.cs',
    'SubtitleSerializer.cs',
    'TimecodeCalculator.cs',
    'TimelineAuditReport.cs',
  ];

  const expectedPythonTools = [
    'audio_loudness.py',
    'edl_fcpxml_exporter.py',
    'ffmpeg_engine.py',
    'project_validator.py',
    'proxy_generator.py',
    'studio_cli_bridge.py',
    'subtitle_aligner.py',
    'thumbnail_strip.py',
    'waveform_peaks.py',
    'test_ffmpeg_engine.py',
    'test_native_extras.py',
    'test_studio_tools.py',
  ];

  const cppDir = path.join(ROOT, 'native', 'cpp');
  const csharpDir = path.join(ROOT, 'native', 'csharp');
  const pythonDir = path.join(ROOT, 'python_src');

  for (const name of expectedCppHeaders) {
    assert.equal(fs.existsSync(path.join(cppDir, name)), true, `Missing C++ header: native/cpp/${name}`);
  }
  for (const name of expectedCsharpFiles) {
    assert.equal(fs.existsSync(path.join(csharpDir, name)), true, `Missing C# file: native/csharp/${name}`);
  }
  for (const name of expectedPythonTools) {
    assert.equal(fs.existsSync(path.join(pythonDir, name)), true, `Missing Python tool: python_src/${name}`);
  }

  const discoveredCppHeaders = fs
    .readdirSync(cppDir)
    .filter((f) => f.startsWith('tdocut_') && f.endsWith('.hpp'))
    .map((f) => path.join(cppDir, f));
  const discoveredCsharpFiles = fs
    .readdirSync(csharpDir)
    .filter((f) => f.endsWith('.cs'))
    .map((f) => path.join(csharpDir, f));
  const discoveredPythonTools = expectedPythonTools.map((f) => path.join(pythonDir, f));

  const winUsersRegex = new RegExp(['[A-Za-z]:', 'Users'].join('\\\\+'), 'i');
  const winDriveDRegex = new RegExp('(?:^|[\\s\'"`(=r])D:[\\\\/]+', 'i');
  const unixHomeRegex = /(?:^|[\s'"`(=])(\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/)/;
  const thirdPartyTerms = [
    'Y2FwY3V0',
    'cHJlbWllcmU=',
    'ZGF2aW5jaQ==',
    'ZGVzY3JpcHQ=',
    'cnVud2F5',
    'b3BlbmFp',
    'YW50aHJvcGlj',
    'Y2xhdWRl',
  ].map((b64) => Buffer.from(b64, 'base64').toString('utf8'));
  const thirdPartyRegex = new RegExp(`\\b(${thirdPartyTerms.join('|')})\\b`, 'i');

  const filesToScan = [...discoveredCppHeaders, ...discoveredCsharpFiles, ...discoveredPythonTools];
  for (const filePath of filesToScan) {
    const relPath = path.relative(ROOT, filePath).replace(/\\/g, '/');
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

    for (let idx = 0; idx < lines.length; idx += 1) {
      const line = lines[idx];
      // test_ffmpeg_engine.py tests filtergraph escaping against an artificial synthetic string
      const isSyntheticEscapeFixture =
        relPath === 'python_src/test_ffmpeg_engine.py' && line.includes('escape_filtergraph_value');

      if (!isSyntheticEscapeFixture) {
        assert.doesNotMatch(line, winUsersRegex, `Hardcoded Windows Users path in ${relPath}:${idx + 1}`);
        assert.doesNotMatch(line, winDriveDRegex, `Hardcoded D: drive path in ${relPath}:${idx + 1}`);
        assert.doesNotMatch(line, unixHomeRegex, `Hardcoded Unix home path in ${relPath}:${idx + 1}`);
      }
      assert.doesNotMatch(line, thirdPartyRegex, `Unexpected third-party term in ${relPath}:${idx + 1}`);
    }
  }
});

test('.env.example documents DATABASE_URL and core environment keys without live secrets', () => {
  const envExamplePath = path.join(ROOT, '.env.example');
  assert.equal(fs.existsSync(envExamplePath), true, 'Missing .env.example at repository root');

  const envContent = fs.readFileSync(envExamplePath, 'utf8');
  const requiredKeys = [
    'DATABASE_URL',
    'POSTGRES_URL',
    'PGHOST',
    'PGPORT',
    'PGUSER',
    'PGPASSWORD',
    'PGDATABASE',
    'PGSSL',
    'PORT',
    'ALLOWED_ORIGIN',
    'BETTER_AUTH_SECRET',
    'BETTER_AUTH_URL',
    'GMAIL_USER',
    'GMAIL_APP_PASSWORD',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
  ];

  for (const key of requiredKeys) {
    assert.match(envContent, new RegExp(`^#?\\s*${key}=`, 'm'), `.env.example must document ${key}`);
  }

  assert.match(envContent, /^DATABASE_URL=postgresql:\/\/postgres:postgres@localhost:5432\/tdocut_db$/m);

  // Ensure no live secret tokens were accidentally committed into .env.example
  const liveGoogleKey = new RegExp(`\\b${'AIza'}[0-9A-Za-z_-]{30,}\\b`);
  const liveOpenAiKey = new RegExp(`\\b${'sk-proj-'}[A-Za-z0-9_-]{20,}\\b`);
  const liveGroqKey = new RegExp(`\\b${'gsk_'}[A-Za-z0-9]{20,}\\b`);
  assert.doesNotMatch(envContent, liveGoogleKey);
  assert.doesNotMatch(envContent, liveOpenAiKey);
  assert.doesNotMatch(envContent, liveGroqKey);
});
