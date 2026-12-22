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
    // Sessions below min are never closed for being idle; keepAlive keeps the TCP path through NAT and the pooler.
    min: settings.warmConnections,
    keepAlive: true,
    statement_timeout: settings.statementTimeoutMs,
    application_name: 'edict-backend',
  };
}
export function createDatabase(config: Config) {
  return protectClients(new pg.Pool(databaseOptions(config)));
}
/**
 * A session dropped by the database or the pooler must not take the process down. pg-pool listens for errors only on
 * idle clients: it removes that listener while a client is lent, so a connection lost between two queries of a lent
 * client emitted an unhandled 'error' and killed the worker (22/12/2026). Every client gets its own listener for its
 * whole life; the query in course still fails for its caller, and the broken client is discarded when released.
 */
export function protectClients<T extends Pick<pg.Pool, 'on'>>(pool: T): T {
  pool.on('error', () => console.error(JSON.stringify({ event: 'database.connection.failed', state: 'idle' })));
  pool.on('connect', (client: pg.PoolClient) => {
    client.on('error', (error: Error & { code?: string }) => console.error(JSON.stringify({ event: 'database.connection.failed', state: 'lent', code: error?.code ?? null })));
  });
  return pool;
}
/**
 * Long-running processes (API and worker): open the warm sessions at start and check them periodically, so a session
 * dropped by the pooler is reopened in the background instead of inside a request. Scripts do not call this.
 */
export function keepDatabaseWarm(pool: pg.Pool) {
  const { warmConnections, keepWarmMs } = executionSettings.database;
  let running = false;
  const warm = async () => {
    if (running || pool.ending) return;
    running = true;
    const started = performance.now();
    const results = await Promise.allSettled(Array.from({ length: warmConnections }, () => pool.query('SELECT 1')));
    const failed = results.filter(result => result.status === 'rejected').length;
    if (failed) console.warn(JSON.stringify({ event: 'database.warm.failed', failed, ms: Math.round(performance.now() - started) }));
    running = false;
  };
  void warm();
  const timer = setInterval(() => void warm(), keepWarmMs);
  timer.unref();
  const end = pool.end.bind(pool);
  pool.end = (async () => { clearInterval(timer); return end(); }) as typeof pool.end;
  return pool;
}
