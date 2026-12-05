import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { Config } from './config.js';
import { executionSettings } from './settings.js';

export function databaseOptions(config: Pick<Config, 'SUPABASE_DATABASE_CONNECTION_STRING'>): pg.PoolConfig {
  const url = new URL(config.SUPABASE_DATABASE_CONNECTION_STRING);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('database_url_invalid');
  for (const parameter of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl']) url.searchParams.delete(parameter);
  const settings = executionSettings.database;
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ca: readFileSync(settings.caFile, 'utf8') },
    max: settings.poolSize,
    connectionTimeoutMillis: settings.connectionTimeoutMs,
    idleTimeoutMillis: settings.idleTimeoutMs,
    statement_timeout: settings.statementTimeoutMs,
    application_name: 'edict-backend',
  };
}
export function createDatabase(config: Config) {
  const pool = new pg.Pool(databaseOptions(config));
  pool.on('error', () => console.error(JSON.stringify({ event: 'database.connection.failed' })));
  return pool;
}
