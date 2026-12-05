import {catalogs} from './direct-reads.mjs';
// Execute the exact current policy SQL against read-only CTE fixtures; no Auth/profile changes.
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';import {parseEnv} from 'node:util';import {createDatabase} from '../../../edict-backend/dist/database.js';
const db=createDatabase(parseEnv(await readFile(new URL('../../../.env.local',import.meta.url),'utf8'))),client=await db.connect();
let checks=0,stage='read';
try{
 const body=(await client.query("SELECT pg_get_viewdef('users.settings_access'::regclass) AS prosrc")).rows[0].prosrc;
 const original=body.trim().replace(/;$/,'').replaceAll('users.users','fixture_users').replaceAll('users.roles','fixture_roles').replaceAll('users.role_permissions','fixture_links').replaceAll('users.permissions','fixture_permissions').replaceAll('auth.uid()','$10::uuid');
 const sql=`WITH fixture_users AS (SELECT $1::uuid AS auth_user_id,$2::uuid AS role_id,$3::text AS status),
 fixture_roles AS (SELECT $2::uuid AS id,$4::text AS code,$5::text AS status),
 fixture_links AS (SELECT $2::uuid AS role_id,$6::uuid AS permission_id,$7::text AS status),
 fixture_permissions AS (SELECT $6::uuid AS id,$8::text AS code,$9::text AS status) ${original}`;
 const auth=randomUUID(),base=[auth,randomUUID(),'active','member','active',randomUUID(),'active','settings.manage','active',auth];
 stage='policy_matrix';
 for(const [changes,expected] of [[{},true],[{7:'sophia.run'},false],[{6:'inactive'},false],[{8:'inactive'},false],[{4:'inactive'},false],[{2:'inactive'},false],[{9:randomUUID()},false],[{3:'admin',6:'inactive',7:'other',8:'inactive'},true],[{3:'admin',4:'inactive'},false]]){
  const params=[...base];for(const [index,value]of Object.entries(changes))params[Number(index)]=value;
  assert.equal((await client.query(sql,params)).rows[0].allowed,expected);checks++;
 }
 stage='public_admin_view';await client.query('BEGIN');
 const actor=(await client.query("SELECT u.auth_user_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE r.code='admin' AND r.status='active' AND u.status='active' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.auth_user_id]);await client.query('SET LOCAL ROLE authenticated');
 const permissions=(await catalogs(client,'permissions',{roleId:actor.role_id,mode:'assigned',offset:0})).rows;assert.ok(permissions.some(row=>row.label==='Gerenciar configurações'));checks++;
 await client.query('RESET ROLE');await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[randomUUID()]);await client.query('SET LOCAL ROLE authenticated');
 for(const [fn,args]of [['delete_catalog',['units',randomUUID()]],['delete_user',[randomUUID()]]]){
  await client.query('SAVEPOINT denied');let code;try{await client.query(`SELECT users.${fn}(${args.map((_,index)=>'$'+(index+1)).join(',')})`,args);}catch(error){code=error.code;}
  await client.query('ROLLBACK TO denied');assert.equal(code,'42501');checks++;
 }
 await client.query('ROLLBACK');console.log(JSON.stringify({verified:true,checks,policyCases:9,readOnlyFixtures:true}));
}catch(error){await client.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({stage,code:error.code,message:error.message}));process.exitCode=1;}finally{client.release();await db.end();}
