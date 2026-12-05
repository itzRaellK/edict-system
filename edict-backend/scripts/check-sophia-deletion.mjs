// Synthetic records only; every fixture, audit event and temporary grant rolls back.
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {parseEnv} from 'node:util';import {randomUUID} from 'node:crypto';import {createDatabase} from '../dist/database.js';import {Conversations} from '../dist/conversations.js';import {Workspace} from '../dist/workspace.js';
const db=createDatabase(parseEnv(await readFile(new URL('../../.env.local',import.meta.url),'utf8')));let client,stage='connect',checks=0;
const equal=(actual,expected)=>{assert.deepEqual(actual,expected);checks++;};
try{
 client=await db.connect();await client.query('BEGIN');
 if(process.argv.includes('--proposed')){
  const text=await readFile(new URL('../../docs/database/supabase/sophia/03_sophia_functions.sql',import.meta.url),'utf8');
  for(const name of ['guard_hard_delete','delete_conversations','delete_folder']){const start=text.indexOf('CREATE FUNCTION sophia.'+name+'(');await client.query(text.slice(start,text.indexOf('$$;',start)+3).replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));}
  await client.query('REVOKE ALL ON FUNCTION sophia.delete_conversations(uuid,uuid,uuid[]),sophia.delete_folder(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION sophia.delete_conversations(uuid,uuid,uuid[]),sophia.delete_folder(uuid,uuid,uuid) TO edict_backend;');
 }
 await client.query('GRANT edict_backend TO postgres WITH INHERIT FALSE');
 const actor=(await client.query("SELECT u.id,u.auth_user_id AS auth_id,u.unit_id,u.sector_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(actor);actor.authId=actor.auth_id;
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.authId]);
 const foreignOwner=(await client.query("INSERT INTO users.users(name,unit_id,sector_id,role_id) VALUES('Synthetic deletion ownership',$1,$2,$3) RETURNING id",[actor.unit_id,actor.sector_id,actor.role_id])).rows[0].id;
 const folder=(await client.query("INSERT INTO sophia.folders(owner_id,name) VALUES($1,'Synthetic physical deletion') RETURNING id",[actor.id])).rows[0].id;
 const make=async(owner,folderId=null,status='active')=>(await client.query("INSERT INTO sophia.conversations(owner_id,title,folder_id,status) VALUES($1,'Synthetic physical deletion',$2,$3) RETURNING id",[owner,folderId,status])).rows[0].id;
 const a=await make(actor.id,folder),b=await make(actor.id,folder),old=await make(actor.id,folder,'inactive'),outside=await make(actor.id),foreign=await make(foreignOwner);
 for(const id of [a,b,old])await client.query("INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response) VALUES($1,$2,1,'user','Synthetic input',NULL),($1,$2,1,'assistant','Synthetic output','{}'::jsonb)",[id,randomUUID()]);
 const messageIds=(await client.query('SELECT id FROM sophia.messages WHERE conversation_id=ANY($1::uuid[])',[[a,b,old]])).rows.map(row=>row.id);
 const memoryIds=[];for(const confirmed of [false,true])memoryIds.push((await client.query("INSERT INTO sophia.memories(owner_id,content,source_conversation_id,confirmed_at,confirmed_by) VALUES($1,'Synthetic independent memory',$2,CASE WHEN $3 THEN clock_timestamp() END,CASE WHEN $3 THEN $1::uuid END) RETURNING id",[actor.id,a,confirmed])).rows[0].id);
 const memoryBefore=(await client.query('SELECT id,content,status,confirmed_at,confirmed_by FROM sophia.memories WHERE id=ANY($1::uuid[]) ORDER BY id',[memoryIds])).rows;
 const rpc=async(sql,args)=>{await client.query('SAVEPOINT deletion_rpc');try{const result=await client.query(sql,args);await client.query('RELEASE SAVEPOINT deletion_rpc');return result;}catch(error){await client.query('ROLLBACK TO SAVEPOINT deletion_rpc');throw error;}};
 const pool={query:rpc},conversations=new Conversations(pool),workspace=new Workspace(pool);
 const states=async()=>(await client.query('SELECT id,status FROM sophia.conversations WHERE id=ANY($1::uuid[]) ORDER BY id',[[a,b,old,outside,foreign]])).rows;
 const initial=await states();await client.query('SET LOCAL ROLE edict_backend');
 stage='ownership';await assert.rejects(conversations.inactivateMany(actor,[a,foreign]),/conversation_not_found/);equal(await states(),initial);
 await assert.rejects(conversations.inactivateMany({...actor,authId:randomUUID()},[a]),/access_denied/);equal(await states(),initial);
 await assert.rejects(conversations.inactivateMany(actor,[a,a]),/invalid_request/);equal(await states(),initial);
 equal((await client.query("SELECT has_table_privilege(current_user,'sophia.conversations','DELETE') AS allowed")).rows[0].allowed,false);
 await client.query('SET LOCAL ROLE postgres');await client.query('UPDATE sophia.conversations SET active_request_id=$1 WHERE id=$2',[randomUUID(),b]);await client.query('SET LOCAL ROLE edict_backend');
 stage='busy';await assert.rejects(conversations.inactivateMany(actor,[a,b]),/conversation_busy/);equal(await states(),initial);
 await assert.rejects(workspace.deleteFolder(actor,folder),/conversation_busy/);equal(await states(),initial);
 await client.query('SET LOCAL ROLE postgres');await client.query('UPDATE sophia.conversations SET active_request_id=NULL WHERE id=$1',[b]);await client.query('SET LOCAL ROLE edict_backend');
 stage='delete-conversation';await conversations.inactivate(actor,a);await conversations.inactivate(actor,a);
 equal((await client.query('SELECT count(*)::int AS n FROM sophia.messages WHERE conversation_id=$1',[a])).rows[0].n,0);equal((await states()).some(row=>row.id===a),false);
 const source=(await client.query('SELECT source_conversation_id FROM sophia.memories WHERE id=ANY($1::uuid[])',[memoryIds])).rows;equal(source.every(row=>row.source_conversation_id===null),true);
 equal((await client.query('SELECT id,content,status,confirmed_at,confirmed_by FROM sophia.memories WHERE id=ANY($1::uuid[]) ORDER BY id',[memoryIds])).rows,memoryBefore);
 stage='delete-folder';await workspace.deleteFolder(actor,folder);await workspace.deleteFolder(actor,folder);
 equal((await states()).map(row=>row.id).sort(),[outside,foreign].sort());equal((await client.query('SELECT count(*)::int AS n FROM sophia.messages WHERE conversation_id=ANY($1::uuid[])',[[a,b,old]])).rows[0].n,0);
 equal((await client.query('SELECT count(*)::int AS n FROM sophia.folders WHERE id=$1',[folder])).rows[0].n,0);
 equal((await client.query('SELECT count(*)::int AS n FROM sophia.memories WHERE id=ANY($1::uuid[])',[memoryIds])).rows[0].n,2);
 await client.query('SET LOCAL ROLE postgres');
 equal((await client.query("SELECT count(*)::int AS n FROM audit.events WHERE source_schema='sophia' AND source_table='conversations' AND event_type='sophia.conversations.delete' AND record_id=ANY($1::text[])",[[a,b,old]])).rows[0].n,3);
 equal((await client.query("SELECT count(*)::int AS n FROM audit.events WHERE source_schema='sophia' AND source_table='messages' AND event_type='sophia.messages.delete' AND record_id=ANY($1::text[])",[messageIds])).rows[0].n,6);
 equal((await client.query("SELECT count(*)::int AS n FROM audit.events WHERE source_schema='sophia' AND source_table='folders' AND event_type='sophia.folders.delete' AND record_id=$1",[folder])).rows[0].n,1);
 stage='rollback';await client.query('ROLLBACK');equal((await client.query('SELECT count(*)::int AS n FROM sophia.conversations WHERE id=ANY($1::uuid[])',[[a,b,old,outside,foreign]])).rows[0].n,0);equal((await client.query('SELECT count(*)::int AS n FROM sophia.memories WHERE id=ANY($1::uuid[])',[memoryIds])).rows[0].n,0);
 console.log(JSON.stringify({ok:true,checks,physicalDeletion:true,memoriesPreserved:true,sourceDetached:true,ownership:true,busyRefused:true,audit:true,noDirectDeleteGrant:true,rolledBack:true}));
}catch(error){await client?.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({ok:false,stage,code:error.code??error.name,detail:error instanceof assert.AssertionError?error.message:undefined}));process.exitCode=1;}finally{client?.release();await db.end();}
