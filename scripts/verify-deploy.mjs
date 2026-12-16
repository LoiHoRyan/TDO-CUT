#!/usr/bin/env node
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const MAX_VERCEL_SERVERLESS_FUNCTIONS = 12;

export const REQUIRED_DB_FILES = [
  'db/schema.sql',
  'db/migrations/001_init.sql',
  'db/migrations/002_snapshots_indexes.sql',
  'src/db/schema.sql',
];

const SECRET_RULES = [
  {
    name: 'Google/Gemini API key (AIza...)',
    regex: /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  },
  {
    name: 'OpenAI project key (sk-proj-...)',
    regex: /\bsk-proj-[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    name: 'Groq API key (gsk_...)',
    regex: /\bgsk_[A-Za-z0-9]{20,}\b/g,
  },
];

const DESKTOP_PATH_RULES = [
  {
    name: 'Windows absolute user path',
    regex: /[A-Za-z]:\\+Users\\+[^\s'"`<>]+/g,
  },
  {
    name: 'Windows slash user path',
    regex: /[A-Za-z]:\/+Users\/+[^\s'"`<>]+/g,
  },
  {
    name: 'macOS/Linux absolute user home or Desktop path',
    regex: /(?:^|[\s'"`(=])(\/Users\/[A-Za-z0-9._-]+\/[^\s'"`<>]*|\/home\/[A-Za-z0-9._-]+\/[^\s'"`<>]*|~\/Desktop(?:\/[^\s'"`<>]*)?)/g,
  },
];

const SCANNABLE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.sql',
  '.css',
  '.html',
]);

/**
 * Recursively discover Vercel serverless entrypoint files inside `api/`.
 * Directories/files prefixed with `_` (such as `api/_lib`) are excluded.
 */
export function listServerlessApiFiles(apiDir, relBase = 'api') {
  if (!fs.existsSync(apiDir)) {
    return [];
  }
  const results = [];
  for (const entry of fs.readdirSync(apiDir, { withFileTypes: true })) {
    if (entry.name.startsWith('_')) continue;
    const fullPath = path.join(apiDir, entry.name);
    const relPath = `${relBase}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...listServerlessApiFiles(fullPath, relPath));
    } else if (
      entry.isFile() &&
      /\.(ts|js|mjs|cjs)$/.test(entry.name) &&
      !/\.test\.(ts|js|mjs|cjs)$/.test(entry.name) &&
      !entry.name.endsWith('.d.ts')
    ) {
      results.push(relPath);
    }
  }
  return results.sort();
}

/**
 * Verify `api/` function count <= 12 and validate `vercel.json` configuration & rewrite rules.
 */
export function verifyVercelConfig(rootDir) {
  const errors = [];
  const apiFiles = listServerlessApiFiles(path.join(rootDir, 'api'));

  if (apiFiles.length === 0) {
    errors.push('No serverless API functions found under api/.');
  }
  if (apiFiles.length > MAX_VERCEL_SERVERLESS_FUNCTIONS) {
    errors.push(
      `Vercel Hobby limit exceeded: found ${apiFiles.length} serverless functions in api/ (max ${MAX_VERCEL_SERVERLESS_FUNCTIONS}).`
    );
  }

  const vercelPath = path.join(rootDir, 'vercel.json');
  if (!fs.existsSync(vercelPath)) {
    errors.push('Missing vercel.json at repository root.');
    return { ok: false, errors, apiFiles, rewritesCount: 0 };
  }

  let vercelCfg;
  try {
    vercelCfg = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in vercel.json: ${err?.message || String(err)}`);
    return { ok: false, errors, apiFiles, rewritesCount: 0 };
  }

  if (typeof vercelCfg.outputDirectory !== 'string' || !vercelCfg.outputDirectory.trim()) {
    errors.push('vercel.json must define a non-empty outputDirectory.');
  }

  const configuredFns = Object.keys(vercelCfg.functions || {}).sort();
  if (configuredFns.length > MAX_VERCEL_SERVERLESS_FUNCTIONS) {
    errors.push(
      `vercel.json functions map has ${configuredFns.length} entries (max ${MAX_VERCEL_SERVERLESS_FUNCTIONS}).`
    );
  }
  for (const fnPath of configuredFns) {
    if (!fs.existsSync(path.join(rootDir, fnPath))) {
      errors.push(`vercel.json functions entry does not exist on disk: ${fnPath}`);
    }
  }
  for (const apiFile of apiFiles) {
    if (!configuredFns.includes(apiFile)) {
      errors.push(`api/ serverless function missing from vercel.json functions map: ${apiFile}`);
    }
  }

  const rewrites = vercelCfg.rewrites;
  if (!Array.isArray(rewrites) || rewrites.length === 0) {
    errors.push('vercel.json must define at least one rewrite rule for SPA routing.');
  } else {
    for (let i = 0; i < rewrites.length; i += 1) {
      const rule = rewrites[i];
      if (!rule || typeof rule.source !== 'string' || !rule.source.trim()) {
        errors.push(`vercel.json rewrites[${i}] is missing a valid string "source".`);
      } else {
        try {
          new RegExp(rule.source);
        } catch (err) {
          errors.push(`vercel.json rewrites[${i}] has invalid source pattern "${rule.source}": ${err.message}`);
        }
      }
      if (!rule || typeof rule.destination !== 'string' || !rule.destination.trim()) {
        errors.push(`vercel.json rewrites[${i}] is missing a valid string "destination".`);
      } else if (!rule.destination.startsWith('/') && !/^https?:\/\//i.test(rule.destination)) {
        errors.push(
          `vercel.json rewrites[${i}] destination "${rule.destination}" must start with "/" or http(s)://.`
        );
      }
    }

    const hasSpaFallback = rewrites.some(
      (r) =>
        r &&
        typeof r.source === 'string' &&
        typeof r.destination === 'string' &&
        r.source.includes('!api') &&
        r.destination === '/index.html'
    );
    if (!hasSpaFallback) {
      errors.push(
        'vercel.json rewrites must include a non-API SPA fallback rule (e.g. source "/((?!api/).*)" -> destination "/index.html").'
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    apiFiles,
    rewritesCount: Array.isArray(rewrites) ? rewrites.length : 0,
  };
}

function collectFilesRecursive(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(full));
    } else if (entry.isFile() && SCANNABLE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      files.push(full);
    }
  }
  return files;
}

/**
 * Scan `src/` and `api/` for leaked real API keys or absolute user desktop paths.
 */
export function scanForSecretsAndDesktopPaths(rootDir, targetDirs = ['src', 'api']) {
  const findings = [];
  let scannedFiles = 0;

  for (const dirRel of targetDirs) {
    const absDir = path.join(rootDir, dirRel);
    const files = collectFilesRecursive(absDir);
    for (const filePath of files) {
      scannedFiles += 1;
      const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
      const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
        const line = lines[lineIdx];
        for (const rule of SECRET_RULES) {
          rule.regex.lastIndex = 0;
          if (rule.regex.test(line)) {
            findings.push({
              file: relPath,
              line: lineIdx + 1,
              kind: 'secret',
              rule: rule.name,
            });
          }
        }
        for (const rule of DESKTOP_PATH_RULES) {
          rule.regex.lastIndex = 0;
          if (rule.regex.test(line)) {
            findings.push({
              file: relPath,
              line: lineIdx + 1,
              kind: 'desktop_path',
              rule: rule.name,
            });
          }
        }
      }
    }
  }

  return {
    ok: findings.length === 0,
    scannedFiles,
    findings,
  };
}

/**
 * Verify required PostgreSQL/Neon schema and migration SQL files exist and contain idempotent DDL.
 */
export function verifyRequiredDbFiles(rootDir) {
  const errors = [];
  const verifiedFiles = [];

  for (const relPath of REQUIRED_DB_FILES) {
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) {
      errors.push(`Missing required DB file: ${relPath}`);
      continue;
    }
    const sql = fs.readFileSync(fullPath, 'utf8');
    if (!sql.trim()) {
      errors.push(`DB file is empty: ${relPath}`);
      continue;
    }
    verifiedFiles.push(relPath);
  }

  const schemaPath = path.join(rootDir, 'db/schema.sql');
  if (fs.existsSync(schemaPath)) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    const requiredPatterns = [
      { label: 'CREATE TABLE IF NOT EXISTS projects', re: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+projects\b/i },
      { label: 'CREATE TABLE IF NOT EXISTS app_settings', re: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+app_settings\b/i },
      { label: 'CREATE TABLE IF NOT EXISTS project_snapshots', re: /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+project_snapshots\b/i },
      { label: 'projects(updated_at DESC) index', re: /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+[^\s]+\s+ON\s+projects\s*\(\s*updated_at\s+DESC\s*\)/i },
      { label: 'projects(is_deleted_in_trash) index', re: /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+[^\s]+\s+ON\s+projects\s*\(\s*is_deleted_in_trash\s*\)/i },
      { label: 'project_snapshots(project_id, version DESC) index', re: /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+[^\s]+\s+ON\s+project_snapshots\s*\(\s*project_id\s*,\s*version\s+DESC\s*\)/i },
      { label: 'JSONB GIN index', re: /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+[^\s]+\s+ON\s+\w+\s+USING\s+GIN\s*\(/i },
    ];
    for (const check of requiredPatterns) {
      if (!check.re.test(schemaSql)) {
        errors.push(`db/schema.sql missing expected idempotent DDL: ${check.label}`);
      }
    }
  }

  const mig002Path = path.join(rootDir, 'db/migrations/002_snapshots_indexes.sql');
  if (fs.existsSync(mig002Path)) {
    const mig002Sql = fs.readFileSync(mig002Path, 'utf8');
    if (!/CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+[^\s]+\s+ON\s+project_snapshots\s*\(\s*project_id\s*,\s*version\s+DESC\s*\)/i.test(mig002Sql)) {
      errors.push('db/migrations/002_snapshots_indexes.sql missing project_snapshots(project_id, version DESC) index.');
    }
    if (!/USING\s+GIN\s*\(/i.test(mig002Sql)) {
      errors.push('db/migrations/002_snapshots_indexes.sql missing JSONB GIN index.');
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    verifiedFiles,
  };
}

/**
 * Run all deployment verification checks against `rootDir`.
 */
export function runDeployVerification(rootDir = process.cwd()) {
  const vercel = verifyVercelConfig(rootDir);
  const secretsAndPaths = scanForSecretsAndDesktopPaths(rootDir);
  const db = verifyRequiredDbFiles(rootDir);

  const errors = [
    ...vercel.errors,
    ...secretsAndPaths.findings.map(
      (f) => `${f.kind} detected in ${f.file}:${f.line} (${f.rule})`
    ),
    ...db.errors,
  ];

  return {
    ok: errors.length === 0,
    vercel,
    secretsAndPaths,
    db,
    errors,
  };
}

function isMainModule() {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  const report = runDeployVerification(process.cwd());

  console.log(
    `[verify-deploy] api/ functions: ${report.vercel.apiFiles.length}/${MAX_VERCEL_SERVERLESS_FUNCTIONS}, rewrites: ${report.vercel.rewritesCount}`
  );
  console.log(
    `[verify-deploy] scanned ${report.secretsAndPaths.scannedFiles} files in src/ & api/: ${report.secretsAndPaths.findings.length} leaks/paths`
  );
  console.log(
    `[verify-deploy] DB schema & migrations verified: ${report.db.verifiedFiles.join(', ')}`
  );

  if (!report.ok) {
    for (const err of report.errors) {
      console.error(`[verify-deploy] FAIL: ${err}`);
    }
    process.exit(1);
  }

  console.log('[verify-deploy] PASS: All deployment, security, and DB schema guards succeeded.');
}
