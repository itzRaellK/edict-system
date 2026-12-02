// Synthetic fixtures only. All records, audit events and temporary grants roll back.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createDatabase} from '../dist/database.js';
import {Conversations} from '../dist/conversations.js';
const db=createDatabase(parseEnv(await readFile(new URL('../../.env.local',import.meta.url),'utf8')));
let client,step='connect',checks=0;
const equal=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 client=await db.connect();await client.query('BEGIN');
 const before=(await client.query('SELECT (SELECT count(*) FROM nav.conversations)::int AS chats,(SELECT count(*) FROM audit.events)::int AS events,(SELECT count(*) FROM users.users)::int AS people')).rows[0];
 await client.query('GRANT next_backend TO postgres WITH INHERIT FALSE');
 const actor=(await client.query("SELECT u.id,u.auth_user_id AS auth_id,u.unit_id,u.sector_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(actor);actor.authId=actor.auth_id;
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.authId]);
 const other=(await client.query("INSERT INTO users.users(name,unit_id,sector_id,role_id) VALUES('Synthetic ownership verification',$1,$2,$3) RETURNING id",[actor.unit_id,actor.sector_id,actor.role_id])).rows[0].id;
 const make=async(owner)=>(await client.query("INSERT INTO nav.conversations(owner_id,title) VALUES($1,'Synthetic deletion verification') RETURNING id",[owner])).rows[0].id;
 const a=await make(actor.id),b=await make(actor.id),outside=await make(actor.id),foreign=await make(other);
 const scoped={query:async(sql,args)=>{
  if(sql==='BEGIN')return client.query('SAVEPOINT deletion_call');
  if(sql==='COMMIT')return client.query('RELEASE SAVEPOINT deletion_call');
  if(sql==='ROLLBACK'){await client.query('ROLLBACK TO SAVEPOINT deletion_call');return client.query('RELEASE SAVEPOINT deletion_call');}
  return client.query(sql,args);
 },release(){}};
 const conversations=new Conversations({connect:async()=>scoped,query:(...args)=>client.query(...args)});
 const statuses=async()=>(await client.query('SELECT id,status FROM nav.conversations WHERE id=ANY($1::uuid[]) ORDER BY id',[[a,b,outside,foreign]])).rows;
 const initial=await statuses();await client.query('SET LOCAL ROLE next_backend');
 step='ownership';await assert.rejects(conversations.inactivateMany(actor,[a,foreign]),/conversation_not_found/);equal(await statuses(),initial);
 await assert.rejects(conversations.inactivateMany(actor,[a,randomUUID()]),/conversation_not_found/);equal(await statuses(),initial);
 await assert.rejects(conversations.inactivateMany(actor,[a,a]),/invalid_request/);equal(await statuses(),initial);
 await client.query('SET LOCAL ROLE postgres');await client.query('UPDATE nav.conversations SET active_request_id=$1 WHERE id=$2',[randomUUID(),b]);
 await client.query('SET LOCAL ROLE next_backend');step='busy';await assert.rejects(conversations.inactivateMany(actor,[a,b]),/conversation_busy/);equal(await statuses(),initial);
 await client.query('SET LOCAL ROLE postgres');await client.query('UPDATE nav.conversations SET active_request_id=NULL WHERE id=$1',[b]);
 const updatesBefore=(await client.query("SELECT count(*)::int AS n FROM audit.events WHERE source_schema='nav' AND source_table='conversations' AND record_id=ANY($1::text[]) AND event_type='nav.conversations.update'",[[a,b]])).rows[0].n;
 await client.query('SET LOCAL ROLE next_backend');step='delete';await conversations.inactivateMany(actor,[a,b]);
 const result=await statuses();equal(result.filter(r=>[a,b].includes(r.id)).map(r=>r.status),['inactive','inactive']);equal(result.find(r=>r.id===outside).status,'active');equal(result.find(r=>r.id===foreign).status,'active');
 await conversations.inactivateMany(actor,[a,b]);equal(await statuses(),result);
 await client.query('SET LOCAL ROLE postgres');const metadata=(await client.query('SELECT inactivated_by,inactivated_at,updated_by FROM nav.conversations WHERE id=ANY($1::uuid[])',[[a,b]])).rows;
 equal(metadata.every(r=>r.inactivated_by===actor.id&&r.updated_by===actor.id&&r.inactivated_at!==null),true);
 equal((await client.query("SELECT count(*)::int AS n FROM audit.events WHERE source_schema='nav' AND source_table='conversations' AND record_id=ANY($1::text[]) AND event_type='nav.conversations.update'",[[a,b]])).rows[0].n,updatesBefore+2);
 step='rollback';await client.query('ROLLBACK');equal((await client.query('SELECT (SELECT count(*) FROM nav.conversations)::int AS chats,(SELECT count(*) FROM audit.events)::int AS events,(SELECT count(*) FROM users.users)::int AS people')).rows[0],before);
 console.log(JSON.stringify({ok:true,checks,atomic:true,ownership:true,busyRefused:true,auditVerified:true,rolledBack:true}));
}catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({ok:false,step,code:error.code??error.name,detail:error instanceof assert.AssertionError?error.message:undefined}));process.exitCode=1;}
finally{client?.release();await db.end();}
