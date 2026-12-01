import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { z } from 'zod';

export function loadEnvironment() {
  const production = process.env.NODE_ENV === 'production';
  const files = production ? [] : [resolve('../.env.local'), resolve('.env')];
  let values: Record<string, string | undefined> = {};
  for (const file of files) {
    try { values = { ...values, ...parseEnv(readFileSync(file, 'utf8')) }; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('environment_unavailable'); }
  }
  return { ...values, ...process.env };
}
const integer = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
export const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: integer(3100,1,65535),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().startsWith('sb_publishable_'),
  SUPABASE_DATABASE_CONNECTION_STRING: z.string().min(1),
  DATABASE_CA_FILE: z.string().optional(),
  REDIS_URL: z.url().default('redis://127.0.0.1:6379'),
  OPENAI_SECRET_ID: z.union([z.uuid(),z.literal('')]).optional(),
  OPENAI_SECRET_NAME: z.string().min(1).max(120).default('OPENAI_KEY'),
  OPENAI_MODEL: z.string().min(1).default('gpt-5.4-mini'),
  WEB_ORIGINS: z.string().default(''),
  DOCUMENTS_DIRECTORY: z.string().default('./.cache/documents'),
  WORKER_CONCURRENCY: integer(4,1,32),
  MAX_PENDING_RUNS: integer(500,1,5000),
  RUN_TIMEOUT_MS: integer(120000,1000,300000),
});
export type Config = z.infer<typeof ConfigSchema>;
export function readConfig(): Config {
  const values = loadEnvironment();
  const parsed = ConfigSchema.safeParse({
    ...values,SUPABASE_URL: values.SUPABASE_URL || values.SUPABASE_DATABASE_URL,
    DATABASE_CA_FILE: values.DATABASE_CA_FILE || './certs/supabase-ca.crt',
  });
  if (!parsed.success) throw new Error('backend_configuration_invalid');
  const config = parsed.data;
  const url = new URL(config.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !['/','/rest/v1','/rest/v1/'].includes(url.pathname))
    throw new Error('supabase_url_invalid');
  if (!['redis:','rediss:'].includes(new URL(config.REDIS_URL).protocol)) throw new Error('redis_url_invalid');
  return {...config,SUPABASE_URL:url.origin};
}
