import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';

const prerequisites=`
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE ROLE edict_backend;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
GRANT USAGE ON SCHEMA auth TO authenticated, edict_backend;
`;

const installation=[
  'users/01_users_tables.sql','geo/01_geo_tables.sql','audit/01_audit_tables.sql',
  'users/03_users_functions.sql','users/02_users_views.sql','audit/03_audit_functions.sql',
  'users/04_users_triggers.sql','users/05_users_rls.sql','users/06_users_grants.sql','users/07_users_reference_data.sql',
];

export function usersSchema() {
  return [prerequisites, ...installation.map(path =>
    readFileSync(new URL(`../../../docs/database/supabase/${path}`, import.meta.url), 'utf8'))].join('\n');
}

export const people=`
INSERT INTO auth.users VALUES
  ('10000000-0000-4000-8000-000000000001','first@example.invalid'),
  ('10000000-0000-4000-8000-000000000002','second@example.invalid');
INSERT INTO users.units(name) VALUES ('Unit A'),('Unit B');
INSERT INTO users.sectors(name) VALUES ('Operations'),('Service');
INSERT INTO users.roles(name) VALUES ('Member'),('Reviewer');
INSERT INTO users.users(id,auth_user_id,name,corporate_email,unit_id,sector_id,role_id,is_unit_manager,is_sector_leader)
SELECT '20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','First Fixture',
  'first@example.invalid',u.id,s.id,r.id,true,true
FROM users.units u,users.sectors s,users.roles r WHERE u.name='Unit A' AND s.name='Operations' AND r.name='Member';
INSERT INTO users.users(id,auth_user_id,name,corporate_email,unit_id,sector_id,role_id)
SELECT '20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Second Fixture',
  'second@example.invalid',u.id,s.id,r.id
FROM users.units u,users.sectors s,users.roles r WHERE u.name='Unit A' AND s.name='Service' AND r.name='Reviewer';
`;

export function checkUsersSchema(sql){
  const parent=realpathSync(tmpdir());
  const dir=mkdtempSync(join(parent,'edict-users-test-'));
  try {
    const cluster=join(dir,'data');
    const init=spawnSync('initdb',['-D',cluster,'--no-sync','--no-locale','--encoding=UTF8','--auth=trust','--username=postgres'],
      {encoding:'utf8',windowsHide:true});
    if(init.error||init.status!==0)throw new Error(init.error?.message||init.stderr||'initdb_failed');
    const input=[usersSchema(),sql,"SELECT 'users_fixture_passed' AS verification;"].join('\n').replace(/^[\t \r]*\n/gm,'')+'\n\n';
    const test=spawnSync('postgres',['--single','-j','-D',cluster,'postgres'],{input,encoding:'utf8',windowsHide:true});
    const errors=(test.stderr??'').split(/\r?\n/).filter(line=>/\b(?:ERROR|FATAL|PANIC):/.test(line));
    if(test.error||test.status!==0||errors.length||!test.stdout?.includes('users_fixture_passed'))
      throw new Error(test.error?.message||errors.join('\n')||'postgres_verification_failed');
    console.log('Verified users against a clean PostgreSQL installation.');
  } finally {
    const resolved=realpathSync(dir);
    if(dirname(resolved)===parent&&/^edict-users-test-[a-zA-Z0-9]+$/.test(basename(resolved)))rmSync(resolved,{recursive:true,force:true});
  }
}
