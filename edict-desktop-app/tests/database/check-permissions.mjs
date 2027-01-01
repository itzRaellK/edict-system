import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import pg from '../../../edict-backend/node_modules/pg/lib/index.js';
import {people, usersSchema} from './users-sandbox.mjs';

const first = '20000000-0000-4000-8000-000000000001';
const second = '20000000-0000-4000-8000-000000000002';
const firstLogin = '10000000-0000-4000-8000-000000000001';
const secondLogin = '10000000-0000-4000-8000-000000000002';
const lastAccess = {code: '23514', message: 'last_settings_access'};
const ownSettingsRemoval = {code: '23514', message: 'own_settings_permission_removal'};

async function asUser(db, login, work, role = 'authenticated') {
  await db.query('BEGIN');
  try {
    await db.query(`SET LOCAL ROLE ${role}`);
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [login]);
    return await work();
  } finally {
    await db.query('ROLLBACK');
  }
}

async function waitForLock(db, writer, waiter) {
  const deadline = Date.now() + 4_000;
  while (true) {
    const {rows: [row]} = await db.query('SELECT $1 = ANY(pg_blocking_pids($2)) AS waiting', [writer.processID, waiter.processID]);
    if (row.waiting) return;
    assert.ok(Date.now() < deadline, 'Expected the operation to wait for the concurrent writer');
    await delay(20);
  }
}

async function concurrentRemovals(db, left, right, role, isolation, expectedError) {
  await left.query(`BEGIN ISOLATION LEVEL ${isolation}`);
  await right.query(`BEGIN ISOLATION LEVEL ${isolation}`);
  await left.query("UPDATE users.users SET status = 'inactive' WHERE id = $1", [first]);
  await right.query("UPDATE users.role_permissions SET status = 'inactive' WHERE role_id = $1", [role]);
  await left.query('SET CONSTRAINTS ALL IMMEDIATE');
  const rejected = assert.rejects(right.query('COMMIT'), expectedError);
  try {
    await waitForLock(db, left, right);
  } finally {
    await left.query('COMMIT');
    await rejected;
  }
  await db.query("UPDATE users.users SET status = 'active' WHERE id = $1", [first]);
}

const parent = realpathSync(tmpdir());
const dir = mkdtempSync(join(parent, 'edict-permission-test-'));
const cluster = join(dir, 'data');
const log = join(dir, 'postgres.log');
const passwordFile = join(dir, 'password');
const password = randomUUID();
const clients = [];
const run = (command, args, stdio = 'pipe') => execFileSync(command, args, {windowsHide: true, stdio, timeout: 30_000});
let running = false;
try {
  const socket = createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const {port} = socket.address();
  await new Promise(resolve => socket.close(resolve));
  writeFileSync(passwordFile, `${password}\n`, {mode: 0o600});
  run('initdb', ['-D', cluster, '--username=postgres', '--auth=scram-sha-256', `--pwfile=${passwordFile}`, '--no-sync']);
  run('pg_ctl', ['-D', cluster, '-l', log, '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start'], 'ignore');
  running = true;
  for (let index = 0; index < 3; index++) {
    const connection = new pg.Client({host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres', statement_timeout: 8000});
    await connection.connect();
    clients.push(connection);
  }
  const [db, left, right] = clients;
  await db.query(usersSchema());
  await db.query(people);
  await db.query(`INSERT INTO users.roles (name) VALUES ('admin');
    INSERT INTO users.users (name, unit_id, sector_id, role_id)
    SELECT 'No Login Fixture', unit_id, sector_id, role_id FROM users.users WHERE id = '${first}';
    SET ROLE edict_backend;
    INSERT INTO users.permissions (code, name, description) VALUES
      ('settings.manage', 'Settings', 'Manage settings'), ('audit.manage', 'Audit', 'Manage audit');
    RESET ROLE;`);

  const {rows: [{member, reviewer, admin, settings, audit}]} = await db.query(`SELECT
    (SELECT id FROM users.roles WHERE name = 'Member') AS member,
    (SELECT id FROM users.roles WHERE name = 'Reviewer') AS reviewer,
    (SELECT id FROM users.roles WHERE name = 'admin') AS admin,
    (SELECT id FROM users.permissions WHERE code = 'settings.manage') AS settings,
    (SELECT id FROM users.permissions WHERE code = 'audit.manage') AS audit`);
  const assign = (role, permission) => db.query('INSERT INTO users.role_permissions (role_id, permission_id) VALUES ($1, $2)', [role, permission]);
  const permissions = () => db.query(`SELECT users.my_permissions() AS list, users.has_permission('settings.manage') AS allowed,
    users.has_permission(NULL) AS null_allowed, users.get_my_profile()->'permissions' AS profile`);
  const checkSession = (login, list, allowed) => asUser(db, login, async () => {
    assert.deepEqual((await permissions()).rows[0], {list, allowed, null_allowed: false, profile: list});
  });

  await checkSession(firstLogin, [], false);
  await assert.rejects(assign(admin, settings), lastAccess);
  await assign(member, settings);
  await assign(member, audit);
  await checkSession(firstLogin, ['audit.manage', 'settings.manage'], true);
  await checkSession(secondLogin, [], false);
  await asUser(db, firstLogin, async () => {
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
    await assert.rejects(db.query('UPDATE users.users SET role_id = $2 WHERE id = $1', [first, reviewer]), lastAccess);
  });
  await asUser(db, firstLogin, async () => {
    await assign(admin, settings);
    await db.query('SET LOCAL ROLE authenticated');
    await db.query('UPDATE users.users SET role_id = $2 WHERE id = $1', [first, admin]);
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
    assert.equal((await permissions()).rows[0].allowed, true);
  }, 'postgres');
  await asUser(db, firstLogin, async () => {
    assert.equal((await db.query('SELECT count(*)::int AS count FROM users.user_overview')).rows[0].count, 3);
    await assert.rejects(db.query('UPDATE users.role_permissions SET status = $1', ['inactive']), {code: '42501'});
  });
  await asUser(db, firstLogin, async () => {
    await assert.rejects(db.query('SELECT users.has_permission($1)', ['settings.manage']), {code: '42501'});
  }, 'anon');
  await asUser(db, '', async () => {
    assert.deepEqual((await permissions()).rows[0], {list: [], allowed: false, null_allowed: false, profile: null});
  });
  for (const [sql, args] of [
    ["UPDATE users.users SET status = 'inactive' WHERE id = $1", [first]],
    ['UPDATE users.users SET auth_user_id = NULL WHERE id = $1', [first]],
    ['UPDATE users.users SET role_id = $2 WHERE id = $1', [first, admin]],
    ['DELETE FROM users.users WHERE id = $1', [first]],
    ["UPDATE users.roles SET status = 'inactive' WHERE id = $1", [member]],
    ["UPDATE users.permissions SET status = 'inactive' WHERE id = $1", [settings]],
    ["UPDATE users.role_permissions SET status = 'inactive' WHERE role_id = $1 AND permission_id = $2", [member, settings]],
    ['DELETE FROM users.role_permissions WHERE role_id = $1 AND permission_id = $2', [member, settings]],
  ]) await assert.rejects(db.query(sql, args), lastAccess);

  await db.query('BEGIN');
  await db.query("UPDATE users.role_permissions SET status = 'inactive' WHERE role_id = $1 AND permission_id = $2", [member, settings]);
  await assign(reviewer, settings);
  await db.query('COMMIT');
  await checkSession(firstLogin, ['audit.manage'], false);
  await checkSession(secondLogin, ['settings.manage'], true);
  const events = await db.query("SELECT event_type FROM audit.events WHERE source_table = 'role_permissions' AND record_id = $1", [`${member}:${settings}`]);
  assert.deepEqual(events.rows.map(row => row.event_type).sort(), ['created', 'inactivated']);
  await db.query("UPDATE users.role_permissions SET status = 'active' WHERE role_id = $1 AND permission_id = $2", [member, settings]);
  await db.query("UPDATE users.roles SET name = 'Member Renamed' WHERE id = $1", [member]);
  await checkSession(firstLogin, ['audit.manage', 'settings.manage'], true);
  await db.query("UPDATE users.roles SET status = 'inactive' WHERE id = $1", [member]);
  await checkSession(firstLogin, [], false);
  await db.query("UPDATE users.roles SET status = 'active' WHERE id = $1", [member]);
  await asUser(db, firstLogin, async () => {
    assert.equal((await db.query('UPDATE users.users SET role_id = $2 WHERE id = $1', [first, admin])).rowCount, 1);
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
    assert.equal((await permissions()).rows[0].allowed, false);
  });
  await asUser(db, firstLogin, async () => {
    assert.equal((await db.query('UPDATE users.users SET role_id = $2, name = $3 WHERE id = $1', [first, member, 'Edited Fixture'])).rowCount, 1);
    assert.equal((await db.query('UPDATE users.users SET role_id = $2 WHERE id = $1', [second, member])).rowCount, 1);
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  });
  // Exercise the future Settings write access in the disposable test database.
  await db.query(`GRANT SELECT (role_id, permission_id, status), UPDATE (role_id, permission_id, status), DELETE ON users.role_permissions TO authenticated;
    CREATE POLICY fixture_settings_access ON users.role_permissions FOR ALL TO authenticated
      USING (users.has_permission('settings.manage')) WITH CHECK (users.has_permission('settings.manage'));`);
  for (const [sql, args] of [
    ["UPDATE users.role_permissions SET status = 'inactive' WHERE role_id = $1 AND permission_id = $2", [member, settings]],
    ['DELETE FROM users.role_permissions WHERE role_id = $1 AND permission_id = $2', [member, settings]],
    ['UPDATE users.role_permissions SET role_id = $3 WHERE role_id = $1 AND permission_id = $2', [member, settings, admin]],
    ['UPDATE users.role_permissions SET permission_id = $3 WHERE role_id = $1 AND permission_id = $2', [member, settings, audit]],
  ]) {
    await asUser(db, firstLogin, async () => {
      await assert.rejects(db.query(sql, args), ownSettingsRemoval);
    });
  }
  await asUser(db, firstLogin, async () => {
    assert.equal((await db.query("UPDATE users.role_permissions SET status = 'inactive' WHERE role_id = $1 AND permission_id = $2", [member, audit])).rowCount, 1);
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  });
  await asUser(db, secondLogin, async () => {
    assert.equal((await db.query('DELETE FROM users.role_permissions WHERE role_id = $1 AND permission_id = $2', [member, settings])).rowCount, 1);
    await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  });
  await left.query('BEGIN');
  await left.query('UPDATE users.users SET role_id = $2 WHERE id = $1', [second, member]);
  await right.query('BEGIN; SET LOCAL ROLE authenticated');
  await right.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [secondLogin]);
  const rejectedRevocation = assert.rejects(right.query('DELETE FROM users.role_permissions WHERE role_id = $1 AND permission_id = $2', [member, settings]), ownSettingsRemoval);
  try {
    await waitForLock(db, left, right);
  } finally {
    await left.query('COMMIT');
    await rejectedRevocation;
    await right.query('ROLLBACK');
  }
  await db.query('UPDATE users.users SET role_id = $2 WHERE id = $1', [second, reviewer]);
  await db.query("UPDATE users.permissions SET status = 'inactive' WHERE id = $1", [audit]);
  await checkSession(firstLogin, ['settings.manage'], true);
  await concurrentRemovals(db, left, right, reviewer, 'READ COMMITTED', lastAccess);
  await concurrentRemovals(db, left, right, reviewer, 'REPEATABLE READ', {code: '40001'});
  await checkSession(secondLogin, ['settings.manage'], true);
  console.log('Verified permission lookup, grants, audit, last access and own-role protection, including concurrent writes.');
} finally {
  await Promise.allSettled(clients.map(client => client.end()));
  if (running) run('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop']);
  const resolved = realpathSync(dir);
  if (dirname(resolved) === parent && resolved === dir) rmSync(resolved, {recursive: true, force: true});
}
