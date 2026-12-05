import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const { path, schema, actor } = workerData as { path: string; schema: string; actor: string };
mkdirSync(dirname(path), { recursive: true });
const db = new DatabaseSync(path);
db.function('edict_actor', () => actor);
// Local databases created before the Edict rename still have triggers calling next_actor().
db.function('next_actor', () => actor);
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 1500; PRAGMA journal_mode = WAL;');
if (!db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'agent_drafts'").get()) {
  db.exec(readFileSync(schema, 'utf8'));
}
// Fail explicitly if an existing database is incompatible; never rebuild it over user data.
db.prepare('SELECT content, updated_at FROM agent_drafts LIMIT 0').all();
parentPort!.on('message', (request: { id: number; action: 'read' | 'save'; content?: unknown }) => {
  try {
    if (request.action === 'save') {
      if (typeof request.content !== 'string' || request.content.length > 12000) throw new Error('validation');
      const now = new Date().toISOString();
      db.prepare("INSERT INTO agent_drafts (id, content, created_at, updated_at) VALUES ('current', ?, ?, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at WHERE agent_drafts.content <> excluded.content").run(request.content, now, now);
    } else if (request.action !== 'read') throw new Error('validation');
    const row = db.prepare("SELECT content, updated_at FROM agent_drafts WHERE id = 'current'").get();
    parentPort!.postMessage({ id: request.id, ok: true, draft: { content: row?.content ?? '', updatedAt: row?.updated_at ?? null } });
  } catch { parentPort!.postMessage({ id: request.id, ok: false }); }
});
