// Integration diagnostic: uses the configured Vault key and real model calls.
// All diagnostic database writes (including automatic audit events) are rolled back.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';
import {createDatabase} from '../dist/database.js';
import {Identity} from '../dist/auth.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {Conversations} from '../dist/conversations.js';
import {OpenAIProvider} from '../dist/agents/provider.js';
import {navFlow} from '../dist/agents/flows.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {Audit} from '../dist/audit.js';

const config=readConfig(),database=createDatabase(config);
let client,step='connect';
try {
 client=await database.connect();await client.query('BEGIN');
 // Nested service transactions use savepoints, keeping the outer diagnostic reversible.
 const wrapped={
  query:(...args)=>client.query(...args),
  connect:async()=>({release(){},query:async(sql,args)=>{
   if(sql==='BEGIN')return client.query('SAVEPOINT diagnostic');
   if(sql==='COMMIT')return client.query('RELEASE SAVEPOINT diagnostic');
   if(sql==='ROLLBACK'){await client.query('ROLLBACK TO SAVEPOINT diagnostic');return client.query('RELEASE SAVEPOINT diagnostic');}
   return client.query(sql,args);
  }}),
 };
 const candidate=await client.query("SELECT u.auth_user_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1");
 assert.equal(candidate.rows.length,1,'An active admin profile is required.');
 const identity=new Identity(config,wrapped),actor=await identity.profile(candidate.rows[0].auth_user_id);
 const conversations=new Conversations(wrapped),provider=new OpenAIProvider(new VaultSecrets(database));
 const events=[],auditWriter=new Audit(wrapped);
 const runtime=new AgentRuntime(navFlow(provider),{profile:id=>identity.profile(id),conversations,event:async(_actor,event,_request,result)=>{events.push({event,model:result?.model});await auditWriter.event(_actor,event,_request,result);}});
 const make=(conversationId,message)=>({conversationId,requestId:randomUUID(),message});
 const run=async input=>{
  await conversations.register(actor,input);
  return runtime.run({actorId:actor.id,authId:actor.authId,input,fingerprint:'diagnostic'});
 };
 const first=make(randomUUID(),'A palavra que escolhi para esta conversa é girassol. Apenas confirme em uma frase curta.');
 step='first_conversation';const a=await run(first);assert.equal(a.reply.version,1);
 assert.equal(await conversations.register(actor,first),false);
 await assert.rejects(conversations.register(actor,{...first,message:'Conteúdo alterado'}),/request_conflict/);
 const second=make(randomUUID(),'Qual palavra eu escolhi anteriormente nesta conversa? Se não foi informada, diga que ainda não sabe. Seja breve.');
 step='isolated_conversation';const b=await run(second);assert.equal(/girassol/i.test(b.text),false);
 const continuation=make(first.conversationId,'Qual palavra eu escolhi nesta conversa? Responda apenas com a palavra.');
 step='remembered_context';const c=await run(continuation);assert.match(c.text,/girassol/i);
 const detail=await conversations.get(actor,first.conversationId);
 assert.deepEqual(detail.messages.map(item=>item.role),['user','assistant','user','assistant']);
 assert.equal(detail.activeRequestId,null);
 const metadata=await client.query('SELECT created_by,updated_by FROM nav.conversations WHERE id=$1',[first.conversationId]);
 assert.equal(metadata.rows[0].created_by,actor.id);assert.equal(metadata.rows[0].updated_by,actor.id);
 await assert.rejects(conversations.get({...actor,id:randomUUID()},first.conversationId),/conversation_not_found/);
 await conversations.inactivate(actor,second.conversationId);
 const inactive=await client.query('SELECT status,inactivated_at,inactivated_by FROM nav.conversations WHERE id=$1',[second.conversationId]);
 assert.equal(inactive.rows[0].status,'inactive');assert.ok(inactive.rows[0].inactivated_at);assert.equal(inactive.rows[0].inactivated_by,actor.id);
 const rights=await client.query("SELECT has_table_privilege(current_user,'audit.events','SELECT') AS can_read");
 const auditReadable=rights.rows[0].can_read;
 if(auditReadable){
  const audit=await client.query("SELECT count(*)::int AS count FROM audit.events WHERE source_schema='nav' AND record_id=$1",[first.conversationId]);
  assert.ok(audit.rows[0].count>0);
 }
 assert.deepEqual(events.map(item=>item.event),['nav.started','nav.completed','nav.started','nav.completed','nav.started','nav.completed']);
 console.log(JSON.stringify({realModelResponses:3,model:c.model,structuredContract:true,separateContexts:true,persistedHistory:true,idempotentRequests:true,ownerIsolation:true,universalMetadata:true,softDelete:true,executionAudit:true,auditReadDenied:!auditReadable,totalInputTokens:a.inputTokens+b.inputTokens+c.inputTokens,totalOutputTokens:a.outputTokens+b.outputTokens+c.outputTokens}));
} catch(error) {
 console.error(JSON.stringify({navReady:false,step,code:error.code??'diagnostic_failed',assertionFailed:error.name==='AssertionError'}));
 process.exitCode=1;
} finally {
 if(client){await client.query('ROLLBACK');client.release();}
 await database.end();
}
