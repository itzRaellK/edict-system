import { readFile, writeFile, mkdir, rename, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const target = process.argv[2];
const file = process.argv[3];
if (!['sqlite', 'supabase'].includes(target)) throw new Error('Informe sqlite <arquivo> ou supabase.');
let values = {};
try { values = parseEnv(await readFile(join(root, '.env.local'), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
values = { ...values, ...process.env };
let sql;
let scope;
const schemaName = target === 'sqlite' ? 'main' : 'public';
const categories = ['tables', 'views', 'functions', 'triggers', 'rls', 'grants', 'reference_data'];
const groups = new Map(categories.map(name => [name, []]));
if (target === 'sqlite') {
  if (!file) throw new Error('Informe o arquivo SQLite existente.');
  const db = new DatabaseSync(resolve(file), { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA quick_check').get();
    if (!integrity || Object.values(integrity)[0] !== 'ok') throw new Error('SQLite não passou na verificação de integridade.');
    const objects = db.prepare("SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'view' THEN 1 WHEN 'index' THEN 2 ELSE 3 END, name").all();
    for (const row of objects) {
      const category = row.type === 'view' ? 'views' : row.type === 'trigger' ? 'triggers' : 'tables';
      groups.get(category).push(`-- ${row.type}: ${row.name}\n${row.sql.replace(/;\s*$/, '')};`);
    }
    sql = objects.map(row => row.sql).join('\n');
    scope = 'Objetos da aplicação em sqlite_schema; sem registros e sem objetos internos SQLite.';
  } finally { db.close(); }
} else {
  const raw = values.SUPABASE_DATABASE_CONNECTION_STRING;
  if (!raw) throw new Error('Configure SUPABASE_DATABASE_CONNECTION_STRING para extrair a estrutura.');
  let connection;
  try { connection = new URL(raw); } catch { throw new Error('Conexão PostgreSQL inválida.'); }
  if (!['postgres:', 'postgresql:'].includes(connection.protocol)) throw new Error('A conexão precisa ser PostgreSQL.');
  if (!/supabase\.(co|com)$/.test(connection.hostname)) throw new Error('O destino precisa ser o Supabase configurado.');
  const env = {
    ...process.env, PGHOST: connection.hostname, PGPORT: connection.port || '5432',
    PGUSER: decodeURIComponent(connection.username), PGPASSWORD: decodeURIComponent(connection.password),
    PGDATABASE: decodeURIComponent(connection.pathname.slice(1)) || 'postgres', PGSSLMODE: 'require', PGCONNECT_TIMEOUT: '15',
  };
  // Credentials are environment-only; never put the URI in command arguments or logs.
  sql = await new Promise((accept, reject) => {
    const child = spawn(values.PG_DUMP_PATH || 'pg_dump', ['--schema-only', '--schema=public', '--no-owner', '--no-password', '--lock-wait-timeout=10s'], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const chunks = [];
    let bytes = 0;
    child.stdout.on('data', chunk => { bytes += chunk.length; if (bytes > 8_000_000) child.kill(); else chunks.push(chunk); });
    child.stderr.resume();
    child.on('error', () => reject(new Error('Não foi possível executar pg_dump.')));
    child.on('close', code => code === 0 && bytes < 8_000_000 ? accept(Buffer.concat(chunks).toString('utf8')) : reject(new Error('Extração Supabase falhou; confira conexão, rede, versão do pg_dump e privilégios. Espelho anterior preservado.')));
  });
  sql = sql.replace(/^\\(?:un)?restrict .*\r?\n/gm, '');
  const normalized = sql.replace(/\r\n/g, '\n');
  const headers = [...normalized.matchAll(/^--\n-- Name: (.*); Type: ([^;]+); Schema: ([^;]+); Owner: .*\n--\n/gm)];
  if (!headers.length) throw new Error('O dump não contém seções estruturais reconhecíveis.');
  groups.get('tables').push(normalized.slice(0, headers[0].index).trim());
  for (let index = 0; index < headers.length; index++) {
    const header = headers[index], type = header[2], name = header[1];
    if (/TABLE DATA|MATERIALIZED VIEW DATA|SEQUENCE SET|BLOB/.test(type)) throw new Error('Dados encontrados em extração que deveria conter somente estrutura.');
    const hint = type === 'COMMENT' ? name : type;
    const category = /ACL|GRANT/.test(type) ? 'grants' : /POLICY|ROW ?SECURITY/.test(type) ? 'rls' : /TRIGGER/.test(hint) ? 'triggers' : /FUNCTION|PROCEDURE|AGGREGATE|TRANSFORM|OPERATOR|CAST|CONVERSION/.test(hint) ? 'functions' : /VIEW/.test(hint) ? 'views' : 'tables';
    groups.get(category).push(normalized.slice(header.index, headers[index + 1]?.index ?? normalized.length).trim());
  }
  scope = 'Schema public, incluindo tabelas, índices, funções, triggers, RLS, políticas e grants; schemas gerenciados auth/storage/vault não incluídos. Sem dados.';
}
const privateValues = Object.entries(values).filter(([name, value]) => /SECRET|PASSWORD|CONNECTION_STRING|APPLICATION_KEY|KEY_ID/.test(name) && typeof value === 'string' && value.length > 8).map(([, value]) => value);
if (privateValues.some(value => sql.includes(value))) throw new Error('Espelho rejeitado por conter uma credencial conhecida.');
const output = join(root, 'docs/database', target);
await mkdir(join(output, schemaName), { recursive: true });
const observedAt = new Date().toISOString();
for (const [index, category] of categories.entries()) {
  const filename = `${String(index + 1).padStart(2, '0')}_${schemaName}_${category}.sql`;
  const destination = join(output, schemaName, filename);
  const body = groups.get(category);
  const empty = category === 'reference_data' ? '-- Nenhum dado de referência exportado: este espelho contém somente estrutura.' : '-- Nenhum objeto desta categoria observado no escopo exportado.';
  const content = `-- Edict | ${target} | schema ${schemaName} | ${category}\n-- Espelho estrutural observado; não é uma migration.\n-- Observado em: ${observedAt}\n-- Escopo: ${scope}\n\n${body.length ? body.join('\n\n') : empty}\n`;
  const temporary = join(output, schemaName, `.snapshot-${randomUUID()}.tmp`);
  try { await writeFile(temporary, content, 'utf8'); await rename(temporary, destination); }
  finally { await unlink(temporary).catch(() => {}); }
}
// Remove only the previous exporter artifact after all categorized files exist.
for (const legacy of ['schema.snapshot.sql', 'snapshot.json']) await unlink(join(output, legacy)).catch(error => { if (error.code !== 'ENOENT') throw error; });
console.log(`Espelho estrutural ${target} atualizado em docs/database/${target}.`);
