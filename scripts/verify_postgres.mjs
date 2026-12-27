#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function pickConnectionString() {
  return (
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    ''
  ).trim();
}

async function main() {
  const connStr = pickConnectionString();
  if (!connStr) {
    console.log(
      '[db:check] No POSTGRES_URL or DATABASE_URL found in environment/.env. Running in local IndexedDB fallback mode.'
    );
    console.log(
      '[db:check] To enable PostgreSQL: attach Neon on Vercel or run `docker compose up -d` using .env.example.'
    );
    process.exit(0);
  }

  const isLocal = /localhost|127\.0\.0\.1|@postgres:/i.test(connStr) && !/sslmode=require/i.test(connStr);
  const disableSsl = isLocal || /sslmode=disable/i.test(connStr);
  const pool = new Pool({
    connectionString: connStr,
    ssl: disableSsl ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 6000,
  });

  try {
    const res = await pool.query('SELECT current_database() AS db, version() AS ver');
    const schemaPath = path.resolve(process.cwd(), 'src/db/schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await pool.query(schemaSql);
    }
    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    console.log(
      `[db:check] Connected to PostgreSQL database="${res.rows[0]?.db}" tables=[${tables.rows
        .map((r) => r.table_name)
        .join(', ')}]`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[db:check] PostgreSQL check failed:', err?.message || err);
  process.exit(1);
});
