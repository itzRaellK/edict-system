import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

// Explicit allowlist: no environment object is ever bundled into the renderer.
let fileValues = {};
try {
  fileValues = parseEnv(await readFile(new URL('../../.env.local', import.meta.url), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const values = { ...fileValues, ...process.env };
const configuredUrl = values.SUPABASE_URL || values.SUPABASE_DATABASE_URL || '';
let supabaseUrl = '';
const supabasePublishableKey = values.SUPABASE_PUBLISHABLE_KEY || '';
if (configuredUrl) {
  let parsed;
  try { parsed = new URL(configuredUrl); } catch {}
  if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash ||
      !['/', '/rest/v1', '/rest/v1/'].includes(parsed.pathname)) {
    throw new Error('Configure SUPABASE_URL com a URL HTTPS do projeto, não uma conexão PostgreSQL.');
  }
  supabaseUrl = parsed.origin;
}
if (supabasePublishableKey && !supabasePublishableKey.startsWith('sb_publishable_')) {
  throw new Error('SUPABASE_PUBLISHABLE_KEY deve conter uma chave pública sb_publishable_.');
}
const directory = new URL('../.generated/', import.meta.url);
await mkdir(directory, { recursive: true });
const schemaCategories = ['tables', 'views', 'functions', 'triggers', 'rls', 'grants', 'reference_data'];
const schemaParts = await Promise.all(schemaCategories.map((category, index) => readFile(new URL(`../../docs/database/sqlite/main/${String(index + 1).padStart(2, '0')}_main_${category}.sql`, import.meta.url), 'utf8')));
await writeIfChanged(new URL('sqlite-schema.sql', directory), 'PRAGMA foreign_keys = ON;\nBEGIN TRANSACTION;\n' + schemaParts.join('\n') + '\nCOMMIT;\n');
await writeIfChanged(new URL('public-config.json', directory), JSON.stringify({ supabaseUrl, supabasePublishableKey }, null, 2));

async function writeIfChanged(path,content) {
  try {if(await readFile(path,'utf8')===content)return;}catch(error){if(error.code!=='ENOENT')throw error;}
  await writeFile(path,content);
}
