import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { WorkspaceStore } from '../../dist-electron/electron/database/workspace-store.cjs';

test('SQLite preserva o rascunho, isola contas e mantém log textual', async () => {
  const temporaryRoot = resolve(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'edict-database-test-'));
  const schema = fileURLToPath(new URL('../../.generated/sqlite-schema.sql', import.meta.url));
  let store = new WorkspaceStore(directory, schema);
  try {
    assert.deepEqual(await store.request('alice', 'read'), { content: '', updatedAt: null });
    await store.request('alice', 'save', 'Rascunho privado da conta A');
    assert.equal((await store.request('bob', 'read')).content, '');
    await store.close();
    store = new WorkspaceStore(directory, schema);
    assert.equal((await store.request('alice', 'read')).content, 'Rascunho privado da conta A');
    await assert.rejects(store.request('', 'read'));
    await assert.rejects(store.request('alice', 'save', 'x'.repeat(12001)));
    await store.close();
    const accounts = await readdir(join(directory, 'accounts'));
    assert.equal(accounts.length, 2);
    let logged = false;
    for (const account of accounts) {
      const db = new DatabaseSync(join(directory, 'accounts', account, 'workspace.sqlite'), { readOnly: true });
      try {
        const rows = db.prepare('SELECT actor, operation, notes FROM movement_log').all();
        if (rows.length) { assert.equal(rows[0].actor, 'alice'); assert.equal(rows[0].operation, 'INSERT'); assert.match(rows[0].notes, /Rascunho privado/); logged = true; }
        assert.deepEqual(db.prepare('PRAGMA foreign_key_list(movement_log)').all(), []);
      } finally { db.close(); }
    }
    assert.equal(logged, true);
  } finally {
    await store.close();
    assert.ok(resolve(directory).startsWith(temporaryRoot + sep) && directory.includes('edict-database-test-'));
    await rm(directory, { recursive: true, force: true });
  }
});
