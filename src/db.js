'use strict';
// Database access: one PostgreSQL pool (Neon) + simple file-based migrations.
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. See .env.example.');
  process.exit(1);
}

// Neon needs TLS. channel_binding is dropped from the URL because the driver negotiates it itself.
const url = new URL(process.env.DATABASE_URL);
url.searchParams.delete('channel_binding');
url.searchParams.delete('sslmode');
const pool = new Pool({ connectionString: url.toString(), ssl: { rejectUnauthorized: true }, max: 5, idleTimeoutMillis: 30000 });
pool.on('error', (e) => console.error('Database pool error:', e.message));

const q = (text, params) => pool.query(text, params);

async function migrate() {
  await q('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const dir = path.join(__dirname, '..', 'db', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const done = new Set((await q('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
      await client.query('COMMIT');
      console.log('Applied migration', f);
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
}

// Runs several statements as one unit: all are saved, or none.
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { q, tx, migrate, pool };
