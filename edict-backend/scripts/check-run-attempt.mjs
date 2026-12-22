// The attempt token of a request (docs/plans/idempotencia-dos-pedidos.md, fase 2), against the real database, as the
// fictitious eval user: a confirmation lost after the write, a different attempt, and concurrent openings, finishes and
// failures. Counts replies and audit events per request: nothing may be duplicated. Conversations are deleted at the end;
// the audit events stay (immutable). Usage: node scripts/check-run-attempt.mjs <contexto.json>
import assert from 'node:assert/strict';import pg from 'pg';import {readFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {Conversations} from '../dist/conversations.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),actor=context.actor;
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const admin=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
const pool=createDatabase(readConfig()),created=[];let checks=0;
// The operation runs for real and only its answer is lost, once, as when the connection drops right after the commit.
const losing=operation=>{let lost=false;return new Conversations({query:async(sql,args)=>{const result=await pool.query(sql,args);
  if(!lost&&sql.includes(`sophia.${operation}(`)){lost=true;throw new Error('Connection terminated unexpectedly');}return result;}});};
const plain=new Conversations(pool);
const request=async()=>{const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Teste do token da tentativa (avaliação).'};created.push(input.conversationId);await plain.register(actor,input);return input;};
const task=input=>({actorId:actor.id,authId:actor.authId,input});
const result=input=>({text:'Resposta de teste.',model:'teste',inputTokens:0,outputTokens:0,usage:[],reply:{version:1,conversationId:input.conversationId,requestId:input.requestId,kind:'reply',text:'Resposta de teste.',sources:[],handoff:null}});
const count=async(input,type)=>Number((await admin.query('SELECT count(*) FROM audit.events WHERE record_id=$1 AND event_type=$2',[input.requestId,type])).rows[0].count);
// Failures go to the global record (failures), not to audit, since 11/12/2026; the correlation id is the request id.
const failures=async input=>Number((await admin.query("SELECT count(*) FROM failures.occurrences WHERE replace(correlation_id,'-','')=replace($1,'-','')",[input.requestId])).rows[0].count);
const replies=async input=>Number((await admin.query("SELECT count(*) FROM sophia.messages WHERE request_id=$1 AND role='assistant'",[input.requestId])).rows[0].count);
const check=(actual,expected,what)=>{assert.deepEqual(actual,expected,what);checks++;};
await admin.connect();
try{
  // A and B: confirmation of the opening lost; the same token reopens, another is refused.
  const a=await request(),tokenA=randomUUID();
  await losing('prepare_run').prepare(task(a),tokenA);
  check(await count(a,'sophia.started'),1,'A: um único sophia.started');
  await assert.rejects(plain.prepare(task(a),randomUUID()),/run_already_started/);checks++;
  // C: two concurrent openings with different tokens.
  const c=await request();
  const opened=await Promise.allSettled([new Conversations(pool).prepare(task(c),randomUUID()),new Conversations(pool).prepare(task(c),randomUUID())]);
  check(opened.filter(item=>item.status==='fulfilled').length,1,'C: só uma abertura passa');check(await count(c,'sophia.started'),1,'C: um único sophia.started');
  // D: confirmation of the finish lost; the repetition recognises its own reply.
  const d=await request(),tokenD=randomUUID();await plain.prepare(task(d),tokenD);
  await losing('finish_run').finish(actor,d,result(d),undefined,undefined,tokenD);
  check(await replies(d),1,'D: uma resposta');check(await count(d,'sophia.completed'),1,'D: um único sophia.completed');
  // E: two concurrent finishes of the same attempt.
  const e=await request(),tokenE=randomUUID();await plain.prepare(task(e),tokenE);
  const finished=await Promise.allSettled([new Conversations(pool).finish(actor,e,result(e),undefined,undefined,tokenE),new Conversations(pool).finish(actor,e,result(e),undefined,undefined,tokenE)]);
  check(finished.filter(item=>item.status==='fulfilled').length,1,'E: só uma conclusão passa');check(await replies(e),1,'E: uma resposta');check(await count(e,'sophia.completed'),1,'E: um único sophia.completed');
  // F: a finish from another attempt is refused; the owner finishes.
  const f=await request(),tokenF=randomUUID();await plain.prepare(task(f),tokenF);
  await assert.rejects(plain.finish(actor,f,result(f),undefined,undefined,randomUUID()),/run_not_pending/);checks++;
  await plain.finish(actor,f,result(f),undefined,undefined,tokenF);check(await replies(f),1,'F: a dona conclui');
  // G: two concurrent failures.
  const g=await request();await plain.prepare(task(g),randomUUID());
  await Promise.allSettled([new Conversations(pool).fail(actor,g,null,'run_failed'),new Conversations(pool).fail(actor,g,null,'run_failed')]);
  check(await replies(g),1,'G: uma resposta de erro');check(await failures(g),1,'G: uma única ocorrência em failures');
  console.log(JSON.stringify({status:'ok',checks}));
}catch(error){console.error(JSON.stringify({status:'failed',message:error.message?.slice(0,200)}));process.exitCode=1;}
finally{
  // Requests still open (A and C) are closed first: a conversation with a request in course is not deleted.
  const open=(await admin.query("SELECT u.conversation_id,u.request_id FROM sophia.messages u WHERE u.conversation_id=ANY($1::uuid[]) AND u.role='user' AND NOT EXISTS(SELECT 1 FROM sophia.messages a WHERE a.request_id=u.request_id AND a.role='assistant')",[created])).rows;
  for(const row of open)await plain.fail(actor,{conversationId:row.conversation_id,requestId:row.request_id,message:''},'Encerrado pelo teste.','run_failed').catch(()=>{});
  await plain.inactivateMany(actor,created).catch(error=>console.log('limpeza falhou:',error.code));
  await admin.end();await pool.end();
}
