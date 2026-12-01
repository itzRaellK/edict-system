import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { Config } from './config.js';
export function databaseOptions(config: Pick<Config,'SUPABASE_DATABASE_CONNECTION_STRING'|'DATABASE_CA_FILE'>): pg.PoolConfig {
  const url = new URL(config.SUPABASE_DATABASE_CONNECTION_STRING);
  if (!['postgres:','postgresql:'].includes(url.protocol)) throw new Error('database_url_invalid');
  // Connection-string SSL parameters override ssl.ca in pg; keep certificate verification.
  for (const parameter of ['sslmode','sslrootcert','sslcert','sslkey','ssl']) url.searchParams.delete(parameter);
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ...(config.DATABASE_CA_FILE ? {ca:readFileSync(config.DATABASE_CA_FILE,'utf8')} : {}) },
    max: 5, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
    statement_timeout: 5000, application_name: 'next-backend',
  };
}
export function createDatabase(config: Config) {
  const pool = new pg.Pool(databaseOptions(config));
  pool.on('error', () => console.error(JSON.stringify({event:'database.connection.failed'})));
  return pool;
}
