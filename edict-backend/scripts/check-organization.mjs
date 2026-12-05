// Explicitly authorized database diagnostic. All fixtures, DDL and audit events roll back.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createDatabase} from '../dist/database.js';
const database=createDatabase(parseEnv(await readFile(new URL('../../.env.local',import.meta.url),'utf8')));
let client,step='connect',assertions=0;const equal=(a,b)=>{assert.deepEqual(a,b);assertions++;};
async function denied(sql,args,code){await client.query('SAVEPOINT expected');let caught;try{await client.query(sql,args);}catch(error){caught=error;}await client.query('ROLLBACK TO expected');await client.query('RELEASE expected');equal(caught?.code,code);}
try{
 client=await database.connect();await client.query('BEGIN');
 // SET permission is enabled only inside this rolled-back diagnostic transaction.
 await client.query('GRANT edict_backend TO postgres WITH INHERIT FALSE');
 if(process.argv.includes('--proposed')){
  const views=await readFile(new URL('../../docs/database/supabase/users/02_users_views.sql',import.meta.url),'utf8');
  await client.query(views.slice(views.indexOf('-- Projecao profissional privada:')).replace('CREATE VIEW','CREATE OR REPLACE VIEW'));
 }
 if(process.argv.includes('--proposed'))for(const [schema,marker] of [['users','-- Contexto da Sophia.'],['sophia','-- Funcoes do executor.']]){
  const sql=await readFile(new URL('../../docs/database/supabase/'+schema+'/03_'+schema+'_functions.sql',import.meta.url),'utf8');
  await client.query(sql.slice(sql.indexOf(marker)).replaceAll('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));
  const grants=await readFile(new URL('../../docs/database/supabase/'+schema+'/06_'+schema+'_grants.sql',import.meta.url),'utf8');
  await client.query(grants.slice(grants.indexOf(schema==='users'?'-- Contexto organizacional e autorizacao':'-- Funcoes agrupadas:')));
 }
 step='actor';
 const actor=(await client.query("SELECT u.id,u.auth_user_id,u.unit_id,u.sector_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(actor);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.auth_user_id]);
 const create=async(table)=> (await client.query(`INSERT INTO users.${table}(name) VALUES($1) RETURNING id`,['Diagnostic '+table])).rows[0].id;
 const otherUnit=await create('units'),otherSector=await create('sectors');
 const person=async(name,unit,sector,leader,manager,status='active')=>(await client.query('INSERT INTO users.users(name,unit_id,sector_id,role_id,is_sector_leader,is_unit_manager,status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[name,unit,sector,actor.role_id,leader,manager,status])).rows[0].id;
 const leader1=await person('Diagnostic leader A',actor.unit_id,actor.sector_id,true,false);
 const leader2=await person('Diagnostic leader B',actor.unit_id,actor.sector_id,true,true);
 const manager=await person('Diagnostic manager',actor.unit_id,otherSector,false,true);
 const outside=await person('Diagnostic outside',otherUnit,actor.sector_id,true,true);
 const inactive=await person('Diagnostic inactive',actor.unit_id,actor.sector_id,true,true,'inactive');
 step='rights';await client.query('SET LOCAL ROLE authenticated');
 await denied('SELECT users.get_organizational_context($1)',[actor.auth_user_id],'42501');
 await denied('SELECT users.resolve_sophia_actor($1)',[actor.auth_user_id],'42501');
 await denied('SELECT sophia.register_run($1,$2,$3,$4,$5)',[actor.auth_user_id,actor.id,randomUUID(),randomUUID(),'Diagnostic'],'42501');
 await client.query('SET LOCAL ROLE edict_backend');
 await denied('SELECT cpf FROM users.users',[],'42501');await denied('SELECT * FROM users.salaries',[],'42501');
 step='organization_query';const org=(await client.query('SELECT users.get_organizational_context($1) AS data',[actor.auth_user_id])).rows[0].data;
 equal(org.userId,actor.id);equal(org.unit.id,actor.unit_id);equal(org.sector.id,actor.sector_id);
 equal(org.sectorLeaders.some(p=>p.id===leader1),true);equal(org.sectorLeaders.some(p=>p.id===leader2),true);
 equal(org.unitManagers.some(p=>p.id===leader2),true);equal(org.unitManagers.some(p=>p.id===manager),true);
 equal(org.sectorLeaders.some(p=>[manager,outside,inactive].includes(p.id)),false);
 equal(org.unitManagers.some(p=>[outside,inactive].includes(p.id)),false);
 equal(['role','cpf','auth_user_id','personal_email','salary','permissions'].some(key=>key in org),false);
 await denied('SELECT users.get_organizational_context($1)',[randomUUID()],'42501');
 const conversationId=randomUUID(),requestId=randomUUID(),args=[actor.auth_user_id,actor.id,conversationId,requestId];
 const register=message=>client.query('SELECT sophia.register_run($1,$2,$3,$4,$5) AS data',[...args,message]);
 step='register';equal((await register('Diagnostic message')).rows[0].data.created,true);
 equal((await register('Diagnostic message')).rows[0].data.created,false);
 await denied('SELECT sophia.register_run($1,$2,$3,$4,$5)',[...args,'Changed message'],'P0001');
 await denied('SELECT sophia.get_run_result($1,$2,$3,$4)',[actor.auth_user_id,randomUUID(),conversationId,requestId],'42501');
 await denied('SELECT sophia.get_run_result($1,$2,$3,$4)',[actor.auth_user_id,actor.id,randomUUID(),requestId],'P0001');
 step='prepare';const prepared=(await client.query('SELECT sophia.prepare_run($1,$2,$3,$4,$5) AS data',[...args,120000])).rows[0].data;
 equal(prepared.actor.id,actor.id);equal(prepared.organization.userId,actor.id);equal(prepared.context.messages.length,1);equal(prepared.context.messages[0].text,'Diagnostic message');
 await denied('SELECT sophia.prepare_run($1,$2,$3,$4,$5)',[...args,120000],'P0001');
 const result={text:'Diagnostic reply',model:'fixture',inputTokens:2,outputTokens:1,usage:[{model:'fixture',inputTokens:2,outputTokens:1}],reply:{version:1,conversationId,requestId,kind:'reply',text:'Diagnostic reply',sources:[],handoff:null}};
 step='atomic rollback';await denied('SELECT sophia.finish_run($1,$2,$3,$4,$5)',[...args,{...result,usage:{invalid:true}}],'22023');
 equal((await client.query('SELECT sophia.get_run_result($1,$2,$3,$4) AS data',args)).rows[0].data.result,null);
 step='protected admin and identity refusal';await client.query('SET LOCAL ROLE postgres');await client.query('SAVEPOINT revocation');
 await denied("UPDATE users.roles SET status='inactive' WHERE id=$1",[actor.role_id],'P0001');await client.query('SET LOCAL ROLE edict_backend');
 await denied('SELECT sophia.finish_run($1,$2,$3,$4,$5)',[randomUUID(),...args.slice(1),result],'42501');
 await client.query('SELECT sophia.fail_run($1,$2,$3,$4)',args);
 equal((await client.query('SELECT active_request_id FROM sophia.conversations WHERE id=$1',[conversationId])).rows[0].active_request_id,null);
 await client.query('ROLLBACK TO revocation');await client.query('RELEASE revocation');await client.query('SET LOCAL ROLE edict_backend');
 step='finish';await client.query('SELECT sophia.finish_run($1,$2,$3,$4,$5)',[...args,result]);
 const stored=(await client.query('SELECT sophia.get_run_result($1,$2,$3,$4) AS data',args)).rows[0].data;
 equal(stored.result,result);equal(stored.activeUntil,null);
 equal((await register('Diagnostic message')).rows[0].data.result,result);
 await client.query('SELECT sophia.fail_run($1,$2,$3,$4)',args);
 const request2=randomUUID();await client.query('SELECT sophia.register_run($1,$2,$3,$4,$5)',[actor.auth_user_id,actor.id,conversationId,request2,'Diagnostic second']);
 await client.query('SELECT sophia.fail_run($1,$2,$3,$4)',[actor.auth_user_id,actor.id,conversationId,request2]);
 equal((await client.query('SELECT sophia.get_run_result($1,$2,$3,$4) AS data',[actor.auth_user_id,actor.id,conversationId,request2])).rows[0].data.result.reply.kind,'error');
 await client.query('SET LOCAL ROLE postgres');
 const events=(await client.query("SELECT event_type,notes FROM audit.events WHERE source_schema='backend' AND source_table='sophia_runs' AND record_id=$1 ORDER BY occurred_at",[requestId])).rows;
 equal(events.map(e=>e.event_type),['sophia.started','sophia.completed']);equal(events.some(e=>e.notes.includes('Diagnostic reply')),false);
 const metadata=(await client.query('SELECT created_by,updated_by FROM sophia.conversations WHERE id=$1',[conversationId])).rows[0];equal(metadata.created_by,actor.id);equal(metadata.updated_by,actor.id);
 const symbols=['users.resolve_sophia_actor(uuid,uuid)','users.get_organizational_context(uuid)','sophia.register_run(uuid,uuid,uuid,uuid,text)','sophia.prepare_run(uuid,uuid,uuid,uuid,integer)','sophia.finish_run(uuid,uuid,uuid,uuid,jsonb)','sophia.fail_run(uuid,uuid,uuid,uuid)','sophia.get_run_result(uuid,uuid,uuid,uuid)','sophia.save_run_summary(uuid,uuid,uuid,text,integer,integer)'];
 for(const symbol of symbols){equal((await client.query("SELECT has_function_privilege('authenticated',$1,'EXECUTE') AS allowed",[symbol])).rows[0].allowed,false);equal((await client.query("SELECT has_function_privilege('edict_backend',$1,'EXECUTE') AS allowed",[symbol])).rows[0].allowed,true);}
 await client.query('ROLLBACK');
 equal((await client.query('SELECT count(*)::int AS count FROM sophia.conversations WHERE id=$1',[conversationId])).rows[0].count,0);
 console.log(JSON.stringify({organizationalDatabaseCheck:'passed',assertions,rolledBack:true}));
}catch(error){console.error(JSON.stringify({organizationalDatabaseCheck:'failed',step,code:error.code??error.name,permission:error.code==='42501'&&/^permission denied for [a-z _]+$/.test(error.message)?error.message:undefined}));process.exitCode=1;}
finally{if(client){await client.query('ROLLBACK');client.release();}await database.end();}
