// Real provider diagnostic. Synthetic chats and their audit events always roll back.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {readConfig} from '../dist/config.js';
import {createDatabase} from '../dist/database.js';
import {Identity} from '../dist/auth.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {Conversations} from '../dist/conversations.js';
import {OpenAIProvider} from '../dist/agents/provider.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {OrganizationDirectory} from '../dist/organization-directory.js';
import {organizationalKnowledgeAgent} from '../dist/agents/organizational-knowledge.js';
const config=readConfig(),database=createDatabase(config),latencyOnly=process.argv.includes('--latency');
let client,step='connect',queryCount=0;const samples=[],generated=[];
try{
 client=await database.connect();await client.query('BEGIN');
 const wrapped={query:async(...args)=>{queryCount++;return client.query(...args);}};
 const candidate=await client.query("SELECT u.auth_user_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1");
 assert.equal(candidate.rows.length,1);
 const identity=new Identity(config,wrapped),actor=await identity.profile(candidate.rows[0].auth_user_id);
 const conversations=new Conversations(wrapped),vault=new VaultSecrets(wrapped),providerTimes=[];
 const originalProvider=new OpenAIProvider(vault),provider={respond:async call=>{const start=performance.now();const value=await originalProvider.respond(call);providerTimes.push(performance.now()-start);return value;}};
 const runtime=new AgentRuntime(sophiaFlow(provider),{profile:id=>identity.profile(id),conversations,organization:new OrganizationDirectory(wrapped)},config.settings.workers.runTimeoutMs,provider);
 const make=(message,conversationId=randomUUID())=>({requestId:randomUUID(),conversationId,message});
 async function run(input){
  generated.push(input.conversationId);const count=queryCount,index=providerTimes.length,start=performance.now();
  await conversations.register(actor,input);
  const result=await runtime.run({actorId:actor.id,authId:actor.authId,input,fingerprint:'diagnostic'});
  const stored=await conversations.storedResult(actor,input.conversationId,input.requestId);assert.equal(stored.result.text,result.text);
  samples.push({totalMs:Math.round(performance.now()-start),databaseRoundTrips:queryCount-count,providerWithVaultMs:providerTimes.slice(index).map(ms=>Math.round(ms)),modelCalls:result.usage?.length??1,inputTokens:result.inputTokens,outputTokens:result.outputTokens});
  return result;
 }
 if(latencyOnly){
  for(let index=0;index<3;index++){step='latency_'+index;await run(make('Confirme em uma frase curta que esta disponivel para conversar.'));}
 }else{
  step='conversation';const first=make('A palavra que escolhi para esta conversa e girassol. Apenas confirme em uma frase curta.');
  const a=await run(first);assert.equal(a.reply.version,1);assert.equal((await conversations.register(actor,first)).created,false);
  await client.query('SAVEPOINT expected_conflict');await assert.rejects(conversations.register(actor,{...first,message:'Changed'}),/request_conflict/);await client.query('ROLLBACK TO expected_conflict');await client.query('RELEASE expected_conflict');
  step='isolation';const b=await run(make('Qual palavra escolhi anteriormente nesta conversa? Se nao foi informada, diga que ainda nao sabe. Seja breve.'));assert.equal(/girassol/i.test(b.text),false);
  step='memory';const c=await run(make('Qual palavra escolhi nesta conversa? Responda apenas com a palavra.',first.conversationId));assert.match(c.text,/girassol/i);
  step='organization';const source=(await wrapped.query('SELECT users.get_organizational_context($1) AS data',[actor.authId])).rows[0].data;
  const d=await run(make('Qual e meu setor e minha unidade? Liste todos os meus lideres de setor e gestores de unidade cadastrados. Se nao houver, informe essa ausencia. Seja breve.'));
  const normalized=text=>text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  if(source.unit)assert.ok(normalized(d.text).includes(normalized(source.unit.name)));
  if(source.sector)assert.ok(normalized(d.text).includes(normalized(source.sector.name)));
  for(const person of [...source.sectorLeaders,...source.unitManagers])assert.ok(normalized(d.text).includes(normalized(person.name)));
  assert.ok(d.reply.sources.some(item=>item.id==='organization:current_user'));
  step='subagent';const agent=organizationalKnowledgeAgent(provider,source,AbortSignal.timeout(90000),async()=>{await identity.profile(actor.authId);});
  const analysis=await agent.run('Consulte meu contexto organizacional e explique a diferenca entre minha lideranca de setor e a gestao da minha unidade, usando apenas os dados disponiveis.');
  assert.ok(analysis.sources.some(item=>item.id==='organization:current_user'));assert.ok(analysis.usage.length>=2);
  console.log(JSON.stringify({organizationalReply:true,actualSubagent:true,subagentModel:analysis.usage[0].model,separateContexts:true,idempotentRequests:true}));
 }
 await client.query('ROLLBACK');
 assert.equal((await database.query('SELECT count(*)::int AS count FROM sophia.conversations WHERE id=ANY($1::uuid[])',[generated])).rows[0].count,0);
 console.log(JSON.stringify({sophiaReady:true,samples,writesRolledBack:true}));
}catch(error){console.error(JSON.stringify({sophiaReady:false,step,code:error.code??error.name}));process.exitCode=1;}
finally{if(client){await client.query('ROLLBACK');client.release();}await database.end();}
