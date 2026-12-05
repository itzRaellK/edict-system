import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

test('espelhos seguem as sete categorias e reconstituem o SQLite sem dados', async () => {
  for (const engine of ['sqlite', 'supabase']) {
    const directory = new URL(`../../../docs/database/${engine}/`, import.meta.url);
    const schema = engine === 'sqlite' ? 'main' : 'public';
    const files = await readdir(new URL(schema + '/', directory));
    assert.equal(files.length, 7);
    for (const path of files) {
      assert.match(path, /^0[1-7]_[a-z_]+_(tables|views|functions|triggers|rls|grants|reference_data)\.sql$/);
      const content = await readFile(new URL(schema + '/' + path, directory), 'utf8');
      assert.match(content, /-- Observado em: \d{4}-\d{2}-\d{2}T/);
      if (path.includes('reference_data')) assert.ok(content.split('\n').every(line => !line.trim() || line.startsWith('--')));
    }
  }
  const db = new DatabaseSync(':memory:');
  try {
    db.function('edict_actor', () => 'snapshot-test');
    db.exec(await readFile(new URL('../../.generated/sqlite-schema.sql', import.meta.url), 'utf8'));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM agent_drafts').get().n, 0);
    db.prepare("INSERT INTO agent_drafts VALUES ('current', 'Texto antes da exclusão', 'now', 'now')").run();
    db.prepare("DELETE FROM agent_drafts WHERE id = 'current'").run();
    const logs = db.prepare('SELECT operation, notes FROM movement_log ORDER BY id').all();
    assert.equal(logs.length, 2);
    assert.equal(logs[1].operation, 'DELETE');
    assert.match(logs[1].notes, /Texto antes da exclusão/);
  } finally { db.close(); }
});
