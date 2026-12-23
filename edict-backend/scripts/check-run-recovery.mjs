// Recovery of interrupted requests (docs/plans/idempotencia-dos-pedidos.md, fase 3), against the real database, as the
// fictitious eval user, without calling any model: the one new attempt only before the model mark, none after it, an old
// attempt blocked, cancelled requests never back, and concurrent sweeps and claims without duplicates. The sweep acts on
// every expired request of the database, so the script stops if there is one not of the eval user. Conversations are
// deleted at the end; audit events stay (immutable). Usage: node scripts/check-run-recovery.mjs <contexto.json>
import assert from 'node:assert/strict';import pg from 'pg';import {readFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {Conversations} from '../dist/conversations.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),actor=context.actor;
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const admin=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
const pool=createDatabase(readConfig()),conversations=new Conversations(pool),created=[];let checks=0;
const check=(actual,expected,what)=>{assert.deepEqual(actual,expected,what);checks++;};
const request=async()=>{const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Teste de recuperação (avaliação).'};created.push(input.conversationId);await conversations.register(actor,input);return input;};
const task=input=>({actorId:actor.id,authId:actor.authId,input});
const result=input=>({text:'Resposta de teste.',model:'teste',inputTokens:0,outputTokens:0,usage:[],reply:{version:1,conversationId:input.conversationId,requestId:input.requestId,kind:'reply',text:'Resposta de teste.',sources:[],handoff:null}});
const events=async(input,type)=>Number((await admin.query('SELECT count(*) FROM audit.events WHERE record_id=$1 AND event_type=$2',[input.requestId,type])).rows[0].count);
const replies=async input=>Number((await admin.query("SELECT count(*) FROM sophia.messages WHERE request_id=$1 AND role='assistant'",[input.requestId])).rows[0].count);
const expire=input=>admin.query("UPDATE sophia.messages SET run_until=clock_timestamp()-interval '1 second' WHERE request_id=$1 AND role='user'",[input.requestId]);
await admin.connect();
try{
  const foreign=Number((await admin.query(`SELECT count(*) FROM sophia.messages u JOIN sophia.conversations c ON c.id=u.conversation_id WHERE u.role='user' AND u.run_until<=clock_timestamp()
    AND c.owner_id<>$1 AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.request_id=u.request_id AND a.role='assistant')`,[actor.id])).rows[0].count);
  if(foreign)throw new Error(`há ${foreign} pedido(s) vencido(s) de outras pessoas; nada foi testado`);
  // R1: before the model mark, the one new attempt; the next attempt opens it and learns it is a retry; no second one.
  const r1=await request(),t1=randomUUID(),t2=randomUUID();
  await conversations.prepare(task(r1),t1);
  check(await conversations.claimRetry(actor,r1),true,'R1: nova tentativa concedida');
  const reopened=await conversations.prepare(task(r1),t2);
  check(Boolean(reopened.retry?.extraSince),true,'R1: a nova tentativa sabe desde quando a pessoa espera');
  check(await conversations.claimRetry(actor,r1),false,'R1: não há segunda nova tentativa');
  await conversations.finish(actor,r1,result(r1),undefined,undefined,t2);
  check([await replies(r1),await events(r1,'sophia.retried'),await events(r1,'sophia.completed')],[1,1,1],'R1: 1 resposta, 1 reenvio, 1 conclusão');
  // R2: after the model mark, never sent again (the provider may have charged).
  const r2=await request(),t3=randomUUID();await conversations.prepare(task(r2),t3);await conversations.markModelStarted(actor,r2,t3);
  check(await conversations.claimRetry(actor,r2),false,'R2: com modelo iniciado, sem reenvio');
  // R3: an old attempt can no longer call the model, record a failure over the new one, or finish.
  const r3=await request(),old=randomUUID(),fresh=randomUUID();
  await conversations.prepare(task(r3),old);await conversations.claimRetry(actor,r3);await conversations.prepare(task(r3),fresh);
  await assert.rejects(conversations.markModelStarted(actor,r3,old),/run_not_pending/);checks++;
  await conversations.fail(actor,r3,null,'run_failed',old);check(await replies(r3),0,'R3: a falha da tentativa velha não grava');
  await assert.rejects(conversations.finish(actor,r3,result(r3),undefined,undefined,old),/run_not_pending/);checks++;
  await conversations.markModelStarted(actor,r3,fresh);await conversations.finish(actor,r3,result(r3),undefined,undefined,fresh);check(await replies(r3),1,'R3: a nova conclui');
  // R4: a cancelled request never comes back.
  const r4=await request(),t4=randomUUID();await conversations.prepare(task(r4),t4);await conversations.cancel(actor,r4.conversationId,r4.requestId);
  check(await conversations.claimRetry(actor,r4),false,'R4: cancelado não recebe nova tentativa');
  await assert.rejects(conversations.prepare(task(r4),randomUUID()),/run_not_pending/);checks++;
  await expire(r4);
  // R5: two concurrent sweeps; each expired request comes out of exactly one, once.
  const r5=[await request(),await request(),await request()];
  for(const [index,input] of r5.entries()){const token=randomUUID();await conversations.prepare(task(input),token);if(index===2)await conversations.markModelStarted(actor,input,token);await expire(input);}
  const [first,second]=await Promise.all([new Conversations(pool).sweepExpired(20),new Conversations(pool).sweepExpired(20)]);
  const swept=[...first,...second].filter(row=>[...r5,r4].some(input=>input.requestId===row.request_id));
  check(swept.length,3,'R5: os três vencidos, cada um uma vez (o cancelado fica de fora)');
  check(new Set(swept.map(row=>row.request_id)).size,3,'R5: nenhum pedido nas duas varreduras');
  check(swept.find(row=>row.request_id===r5[2].requestId)?.action,'failed','R5: com modelo iniciado, falha por prazo');
  check([await events(r5[0],'sophia.retried'),await events(r5[1],'sophia.retried'),await replies(r5[2])],[1,1,1],'R5: um reenvio por pedido, uma falha');
  check((await new Conversations(pool).sweepExpired(20)).filter(row=>r5.some(input=>input.requestId===row.request_id)).length,0,'R5: a próxima varredura não os pega de novo');
  // R6: two concurrent claims (runtime and handler, or sweep and handler): one reenvio event.
  const r6=await request();await conversations.prepare(task(r6),randomUUID());
  const claims=await Promise.all([new Conversations(pool).claimRetry(actor,r6),new Conversations(pool).claimRetry(actor,r6)]);
  check(claims.filter(Boolean).length,1,'R6: só um dos dois recebe a nova tentativa');check(await events(r6,'sophia.retried'),1,'R6: um único reenvio');
  console.log(JSON.stringify({status:'ok',checks}));
}catch(error){console.error(JSON.stringify({status:'failed',message:error.message?.slice(0,300)}));process.exitCode=1;}
finally{
  const open=(await admin.query("SELECT u.conversation_id,u.request_id FROM sophia.messages u WHERE u.conversation_id=ANY($1::uuid[]) AND u.role='user' AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.request_id=u.request_id AND a.role='assistant')",[created])).rows;
  for(const row of open)await conversations.fail(actor,{conversationId:row.conversation_id,requestId:row.request_id},'Encerrado pelo teste.','run_failed').catch(()=>{});
  await conversations.inactivateMany(actor,created).catch(error=>console.log('limpeza falhou:',error.code));
  await admin.end();await pool.end();
}
