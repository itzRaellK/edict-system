// Opening and finishing a request survive a passing failure of the database (docs/plans/idempotencia-dos-pedidos.md, fase 1).
// As the fictitious eval user (evals/prepare.mjs writes its context): registers a request, holds the row of its conversation
// with the administrative connection for longer than the 5 s statement limit, so prepare_run times out once and must pass on
// the next attempt; then finishes it. The conversation is deleted at the end. Usage: node scripts/check-run-retry.mjs <contexto.json>
import pg from 'pg';import {readFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {Conversations} from '../dist/conversations.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),actor=context.actor;
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const admin=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
const database=createDatabase(readConfig()),conversations=new Conversations(database);
const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Teste de resiliência (avaliação).'};
await admin.connect();
try{
  await conversations.register(actor,input);
  // The row stays locked for 6.5 s: the first prepare_run waits, hits the 5 s limit and is tried again.
  await admin.query('BEGIN');await admin.query('SELECT 1 FROM sophia.conversations WHERE id=$1 FOR UPDATE',[input.conversationId]);
  const release=new Promise(resolve=>setTimeout(async()=>{await admin.query('COMMIT');resolve();},6500));
  const started=performance.now();
  const prepared=await conversations.prepare({actorId:actor.id,authId:actor.authId,input});
  const seconds=((performance.now()-started)/1000).toFixed(1);
  await release;
  const result={text:'Resposta de teste.',model:'teste',inputTokens:0,outputTokens:0,usage:[],reply:{version:1,conversationId:input.conversationId,requestId:input.requestId,kind:'reply',text:'Resposta de teste.',sources:[],handoff:null}};
  await conversations.finish(actor,input,result);
  const stored=await conversations.storedResult(actor,input.conversationId,input.requestId);
  console.log(JSON.stringify({status:'ok',prepareSeconds:Number(seconds),preparedActor:prepared.actor.id===actor.id,finished:stored.result?.text===result.text}));
}finally{
  await conversations.inactivateMany(actor,[input.conversationId]).catch(error=>console.log('limpeza falhou:',error.code));
  await admin.end();await database.end();
}
