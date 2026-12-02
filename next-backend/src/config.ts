import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { getSettings, type BackendSettings, type ExecutionMode } from './settings.js';

export const ConfigSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().startsWith('sb_publishable_'),
  SUPABASE_DATABASE_CONNECTION_STRING: z.string().min(1),
});
export type Config = z.infer<typeof ConfigSchema> & { settings: BackendSettings };
type Environment = Readonly<Record<string, string | undefined>>;
const credentials = [
  'SUPABASE_URL', 'SUPABASE_DATABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_DATABASE_CONNECTION_STRING',
] as const;

function onlyCredentials(values: Environment): Record<string, string> {
  return Object.fromEntries(credentials.flatMap(key =>
    values[key] === undefined ? [] : [[key, values[key]!]]));
}

export function loadEnvironment(
  mode: ExecutionMode = 'development',
  files = [
    fileURLToPath(new URL('../../.env.local', import.meta.url)),
    fileURLToPath(new URL('../.env.local', import.meta.url)),
  ],
  environment: Environment = process.env,
) {
  let values: Record<string, string> = {};
  for (const file of mode === 'production' ? [] : files) {
    try { values = { ...values, ...onlyCredentials(parseEnv(readFileSync(file, 'utf8'))) }; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('environment_unavailable');
    }
  }
  return { ...values, ...onlyCredentials(environment) };
}

export function resolveConfig(values: Environment, mode: ExecutionMode = 'development'): Config {
  const parsed = ConfigSchema.safeParse({
    SUPABASE_URL: values.SUPABASE_URL || values.SUPABASE_DATABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: values.SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_DATABASE_CONNECTION_STRING: values.SUPABASE_DATABASE_CONNECTION_STRING,
  });
  if (!parsed.success) throw new Error('backend_configuration_invalid');
  const config = parsed.data;
  const url = new URL(config.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      !['/', '/rest/v1', '/rest/v1/'].includes(url.pathname)) throw new Error('supabase_url_invalid');
  return { ...config, SUPABASE_URL: url.origin, settings: getSettings(mode) };
}

export function readConfig(): Config {
  // NODE_ENV is set by Docker/the Node process, never required in .env.local.
  const mode = process.env.NODE_ENV === 'production' ? 'production' : 'development';
  return resolveConfig(loadEnvironment(mode), mode);
}
