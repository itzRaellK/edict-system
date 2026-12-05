// Isolated synthetic fixtures and authorization doubles; always rolls back.
// No Auth accounts are created/changed. HTTP identity validation is covered separately.
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {Workspace} from '../dist/workspace.js';
const db=createDatabase(readConfig());let client,checks=0,stage='connect';
const equal=(a,b)=>{assert.deepEqual(a,b);checks++;};
try{
 client=await db.connect();await client.query('BEGIN');
 if(process.argv.includes('--proposed')){
  const canonical=await readFile(new URL('../../docs/database/supabase/sophia/03_sophia_functions.sql',import.meta.url),'utf8');
  for(const functionName of ['save_memory','set_memory_state']){
   const start=canonical.indexOf('CREATE FUNCTION sophia.'+functionName+'(');
   const end=canonical.indexOf('\n$$;',start)+4;
   assert.ok(start>=0&&end>start);
   await client.query(canonical.slice(start,end).replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));
  }
 }
 const argument=process.argv.indexOf('--schema');if(argument>=0)await client.query(await readFile(process.argv[argument+1],'utf8'));
 const base=(await client.query("SELECT u.id,u.auth_user_id,u.unit_id,u.sector_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(base);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[base.auth_user_id]);
 const fixtures=[];
 for(const [name,trainer]of [['Memory test author',false],['Memory test colleague',false],['Memory test trainer',true]]){
  const id=(await client.query('INSERT INTO users.users(name,unit_id,sector_id,role_id) VALUES($1,$2,$3,$4) RETURNING id',[name,base.unit_id,base.sector_id,base.role_id])).rows[0].id;
  fixtures.push({id,authId:randomUUID(),name,isAdmin:false,role:'synthetic',permissions:['sophia.run',...(trainer?['sophia.train']:[])]});
 }
 // Keep the real resolver for all other identities; inject only these transaction-local test identities.
 let definition=(await client.query("SELECT pg_get_functiondef('users.resolve_sophia_actor(uuid,uuid)'::regprocedure) AS definition")).rows[0].definition;
 const branches=fixtures.map(actor=>`IF p_auth_id='${actor.authId}'::uuid THEN IF p_actor_id IS NOT NULL AND p_actor_id<>'${actor.id}'::uuid THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF; RETURN '${JSON.stringify(actor)}'::jsonb; END IF;`).join('\n');
 definition=definition.replace(/BEGIN/u,'BEGIN\n'+branches);await client.query(definition);
 await client.query('GRANT edict_backend TO postgres WITH INHERIT FALSE, SET TRUE');
 const rpc=async(sql,args)=>{await client.query('SAVEPOINT memory_case');try{const result=await client.query(sql,args);await client.query('RELEASE SAVEPOINT memory_case');return result;}catch(error){await client.query('ROLLBACK TO SAVEPOINT memory_case');throw error;}};
 const workspace=new Workspace({query:rpc});const [author,colleague,trainer]=fixtures;
 await client.query('SET LOCAL ROLE edict_backend');
 stage='personal';
 const personal=await workspace.saveMemory(author,{id:randomUUID(),content:'Synthetic private preference.'},true);
 equal(personal.scope,'personal');equal(personal.confirmed,true);
 await assert.rejects(workspace.getMemory(colleague,personal.id),/memory_not_found/);checks++;
 await assert.rejects(workspace.getMemory(trainer,personal.id),/memory_not_found/);checks++;
 await assert.rejects(workspace.setMemory(trainer,personal.id,'confirm'),/memory_not_found/);checks++;
 stage='suggestion';
 await assert.rejects(workspace.saveMemory(author,{id:randomUUID(),scope:'organization',content:'Unauthorized suggestion'},false),/access_denied/);checks++;
 await assert.rejects(rpc('SELECT sophia.save_memory($1,$2,$3,$4,$5,$6,$7,$8)',[author.authId,author.id,randomUUID(),'Unauthorized suggestion','organization',null,null,false]),/access_denied/);checks++;
 const suggestion=await workspace.saveMemory(trainer,{id:randomUUID(),scope:'organization',content:'Synthetic shared rule.'},false);
 equal(suggestion.confirmed,false);equal((await workspace.memories(author,undefined,'',false,'organization')).items.some(row=>row.id===suggestion.id),false);
 await assert.rejects(workspace.getMemory(colleague,suggestion.id),/memory_not_found/);checks++;
 equal((await workspace.getMemory(trainer,suggestion.id)).confirmed,false);
 await assert.rejects(workspace.setMemory(author,suggestion.id,'confirm'),/memory_not_found/);checks++;
 await assert.rejects(rpc('SELECT sophia.save_memory($1,$2,$3,$4,$5,$6,$7,$8)',[author.authId,author.id,randomUUID(),'Forged publication','organization',null,null,true]),/access_denied/);checks++;
 stage='publication';
 const published=await workspace.setMemory(trainer,suggestion.id,'confirm');equal(published.confirmed,true);equal(published.ownerId,trainer.id);
 equal((await workspace.getMemory(colleague,suggestion.id,true)).content,'Synthetic shared rule.');
 equal((await workspace.memories(colleague,undefined,'shared',true)).items.some(row=>row.id===suggestion.id),true);
 await assert.rejects(workspace.setMemory(author,suggestion.id,'forget'),/memory_not_found/);checks++;
 await assert.rejects(workspace.saveMemory(author,{id:suggestion.id,scope:'organization',content:'Unauthorized edit',previousContent:'Synthetic shared rule.'},true),/access_denied/);checks++;
 stage='long-content';
 const long='Synthetic long memory. '.repeat(1000)+'Final instruction.';
 const updated=await workspace.saveMemory(trainer,{id:suggestion.id,scope:'organization',content:long,previousContent:'Synthetic shared rule.'},true);
 equal(updated.content,long);equal((await workspace.getMemory(colleague,suggestion.id)).content,long);
 const preview=(await workspace.memories(colleague,undefined,'Final instruction',true)).items.find(row=>row.id===suggestion.id);assert.ok(preview);equal(preview.truncated,true);assert.ok(preview.content.length<=240);checks++;
 await assert.rejects(workspace.saveMemory(trainer,{id:suggestion.id,scope:'organization',content:'Stale edit',previousContent:'Synthetic shared rule.'},true),/memory_conflict/);checks++;
 await assert.rejects(workspace.saveMemory(trainer,{id:suggestion.id,scope:'personal',content:long,previousContent:long},true),/invalid_request/);checks++;
 stage='forget';
 await workspace.setMemory(trainer,suggestion.id,'forget');await assert.rejects(workspace.getMemory(colleague,suggestion.id),/memory_not_found/);checks++;
 const pending=await workspace.saveMemory(trainer,{id:randomUUID(),scope:'organization',content:'Withdrawable suggestion.'},false);equal((await workspace.setMemory(trainer,pending.id,'forget')).status,'inactive');
 const admin={id:base.id,authId:base.auth_user_id,isAdmin:true,permissions:[]};
 equal((await workspace.saveMemory(admin,{id:randomUUID(),scope:'organization',content:'Admin can publish.'},true)).confirmed,true);
 equal((await workspace.saveMemory(admin,{id:randomUUID(),scope:'organization',content:'A model proposal is still pending.'},false)).confirmed,false);
 const privileges=(await client.query("SELECT has_function_privilege('authenticated','sophia.save_memory(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE') AS public_write,has_table_privilege('edict_backend','sophia.memories','DELETE') AS direct_delete")).rows[0];equal(privileges,{public_write:false,direct_delete:false});
 await client.query('ROLLBACK');console.log(JSON.stringify({status:'ok',checks,rolledBack:true,authAccountsChanged:false}));
}catch(error){console.error(JSON.stringify({status:'failed',stage,code:error.code??error.name,message:/^[a-z_ ]+$/i.test(error.message)?error.message:'assertion_or_database_failure'}));process.exitCode=1;}
finally{if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}await db.end();}
