import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {parseOrganization,organizationFacts} from '../dist/organization.js';
import {organizationalKnowledgeAgent} from '../dist/agents/organizational-knowledge.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {ServiceError} from '../dist/errors.js';
const reference=name=>({id:randomUUID(),name});
const org=()=>({userId:randomUUID(),name:'Pessoa atual',jobPosition:reference('Analista'),unit:reference('Unidade A'),sector:reference('TI'),isSectorLeader:false,isUnitManager:false,sectorLeaders:[reference('Lider A'),reference('Lider B')],unitManagers:[],sectorLeadersTotal:2,unitManagersTotal:0});
const response=value=>({text:JSON.stringify(value),model:'fixture',inputTokens:2,outputTokens:1});
const decision=(text,extra={})=>({kind:'reply',text,delegations:[],sourceIds:[],handoff:null,...extra});
function context(organization){const input={conversationId:randomUUID(),requestId:randomUUID(),message:'Quem e meu lider?'};return {actor:{id:organization.userId,authId:randomUUID(),name:organization.name,role:'member'},input,context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,role:'user',turn:1,text:input.message}]},facts:[organizationFacts(organization)],signal:new AbortController().signal,authorize:async()=>{},saveSummary:async()=>{},specialists:[]};}

test('organizational context is actor-bound and sends only professional names/flags to the model',()=>{
 const source=org();assert.deepEqual(parseOrganization(source,source.userId),source);
 assert.throws(()=>parseOrganization(source,randomUUID()),/organizational_context_unavailable/);
 assert.throws(()=>parseOrganization({...source,cpf:'private'},source.userId),/organizational_context_unavailable/);
 const facts=organizationFacts(source);assert.equal(facts.sources[0].id,'organization:current_user');
 assert.equal(JSON.stringify(facts).includes(source.userId),false);assert.equal('role' in JSON.parse(facts.text),false);assert.equal('permissions' in JSON.parse(facts.text),false);assert.equal(JSON.parse(facts.text).jobPosition,'Analista');
 assert.deepEqual(JSON.parse(facts.text).leadersOfMySectorInMyUnit,['Lider A','Lider B']);assert.deepEqual(JSON.parse(facts.text).managersOfMyUnit,[]);assert.match(JSON.parse(facts.text).scope,/consulte/);
});

test('Sophia answers a basic organizational question in one model call with confirmed source',async()=>{
 const source=org(),ctx=context(source);let calls=0;
 const result=await sophiaFlow({respond:async call=>{calls++;assert.match(JSON.stringify(call.input),/Lider A/);return response(decision('Seus lideres sao Lider A e Lider B.',{sourceIds:['organization:current_user']}));}}).run(ctx);
 assert.equal(calls,1);assert.equal(result.reply.sources[0].id,'organization:current_user');
});

test('organizational subagent chooses its RPC-backed tool, reasons over its result and accounts for usage',async()=>{
 const source=org(),calls=[];let authorizations=0;
 const provider={respond:async call=>{calls.push(call);return response(calls.length===1?{kind:'tools',text:'',toolCalls:[{toolId:'get_my_organization',request:'Consultar liderancas'}],sourceIds:[]}:{kind:'result',text:'Dois lideres no setor e nenhum gestor cadastrado.',toolCalls:[],sourceIds:['organization:current_user']});}};
 const agent=organizationalKnowledgeAgent(provider,source,new AbortController().signal,async()=>{authorizations++;});
 const result=await agent.run('Analise com quem devo conversar sobre uma duvida da equipe.');
 assert.equal(agent.kind,'agent');assert.equal(calls.length,2);assert.equal(calls[0].model,'balanced');
 assert.match(JSON.stringify(calls[1].input),/Lider B/);assert.equal(authorizations,3);assert.equal(result.usage.length,2);
 const ctx=context(source);ctx.specialists=[{...agent,run:async()=>result}];let sophiaCalls=0;
 const output=await sophiaFlow({respond:async()=>response(++sophiaCalls===1?decision('',{kind:'delegate',delegations:[{specialistId:'organizational_knowledge',request:'Analisar'}]}):decision('Resultado confirmado',{sourceIds:['organization:current_user']}))}).run(ctx);
 assert.equal(output.usage.length,4);assert.equal(output.inputTokens,8);
});

test('subagent rejects unknown tools, invented sources and facts without consulting a tool',async()=>{
 for(const value of [{kind:'tools',text:'',toolCalls:[{toolId:'arbitrary_sql',request:'select secret'}],sourceIds:[]},{kind:'result',text:'Inventado',toolCalls:[],sourceIds:[]},{kind:'unavailable',text:'Sem dados',toolCalls:[],sourceIds:['forged']}]){
  const agent=organizationalKnowledgeAgent({respond:async()=>response(value)},org(),new AbortController().signal,async()=>{});
  await assert.rejects(agent.run('Consultar organizacao'));
 }
});

test('runtime combines preparation and context, and preserves revocation at atomic completion',async()=>{
 const source=org(),ctx=context(source);let profiles=0,failed=0;
 const runtime=new AgentRuntime({run:async current=>{await current.authorize();assert.match(current.facts[0].text,/Unidade A/);return {text:'Resposta',model:'fixture',inputTokens:1,outputTokens:1};}},
 {profile:async()=>{profiles++;return ctx.actor;},conversations:{prepare:async()=>({actor:ctx.actor,organization:source,context:ctx.context}),finish:async()=>{throw new ServiceError('access_denied',403);},fail:async()=>{failed++;},search:async()=>[],saveSummary:async()=>{}}});
 await assert.rejects(runtime.run({actorId:ctx.actor.id,authId:ctx.actor.authId,input:ctx.input,fingerprint:'fixture'}),/access_denied/);
 assert.equal(profiles,0);assert.equal(failed,1);
});


test('a subagent must attribute a limitation to the evidence it actually consulted',async()=>{
 let calls=0;const agent=organizationalKnowledgeAgent({respond:async()=>response(++calls===1?{kind:'tools',text:'',toolCalls:[{toolId:'get_my_organization',request:'Liderancas'}],sourceIds:[]}:{kind:'unavailable',text:'Sem liderancas cadastradas.',toolCalls:[],sourceIds:[]})},org(),new AbortController().signal,async()=>{});
 await assert.rejects(agent.run('Identificar liderancas'),/invalid_model_response/);
});


test('personal memory retrieval is bounded and suggestions remain pending for user confirmation',async()=>{
 const source=org(),ctx=context(source),writes=[],reads=[];let finished,event;
 const runtime=new AgentRuntime({run:async current=>{
  assert.ok(current.facts.slice(1).reduce((sum,fact)=>sum+JSON.parse(fact.text).confirmedMemory.content.length,0)<=6000);
  const search=current.specialists.find(item=>item.id==='personal_memory');assert.equal(search.kind,'tool');
  const facts=await search.run('Synthetic query');assert.match(facts.text,/Confirmed synthetic preference/);assert.doesNotMatch(facts.text,/Pending secret preference/);
  const suggest=current.specialists.find(item=>item.id==='memory_suggestion');
  const request=JSON.stringify({scope:'personal',content:'Synthetic preference'});
  const a=await suggest.run(request),b=await suggest.run(request);
  assert.deepEqual(a,b);assert.match(a.text,/awaitingConfirmation/);
  assert.equal(current.specialists.some(item=>item.id==='knowledge_confirm'),false);
  return {text:'Aguardando confirmação.',model:'fixture',inputTokens:0,outputTokens:0};
 }},{profile:async()=>ctx.actor,conversations:{prepare:async()=>({actor:ctx.actor,organization:source,context:ctx.context,memories:Array.from({length:10},()=>({id:randomUUID(),content:'x'.repeat(2000)}))}),finish:async(_actor,_input,result,knowledgeEvent)=>{finished=result;event=knowledgeEvent;},fail:async()=>{},search:async()=>[],saveSummary:async()=>{}},
 workspace:{memories:async(...args)=>{reads.push(args);return {items:[{id:randomUUID(),content:'Confirmed synthetic preference',confirmed:true},{id:randomUUID(),content:'Pending secret preference',confirmed:false}],nextCursor:null};},saveMemory:async(...args)=>{writes.push(args);return {id:args[1].id,content:args[1].content,confirmed:false};}}});
 await runtime.run({actorId:ctx.actor.id,authId:ctx.actor.authId,input:ctx.input,fingerprint:'fixture'});
 assert.equal(reads[0][3],true);assert.ok(finished);assert.equal(writes.length,0);assert.equal(event.proposal.operation,'personal_memory');
});


test('office memory suggestions stay pending and long reads require a known memory reference',async()=>{
 const source=org(),ctx=context(source),id=randomUUID(),writes=[],reads=[];let finished,event;
 const long='Synthetic reference material. '.repeat(600);
 const runtime=new AgentRuntime({run:async current=>{
  const read=current.specialists.find(item=>item.id==='memory_read'),suggest=current.specialists.find(item=>item.id==='memory_suggestion');
  await assert.rejects(read.run(JSON.stringify({id:randomUUID(),offset:0})),/invalid_model_reference/);
  const first=JSON.parse((await read.run(JSON.stringify({id,offset:0}))).text);
  assert.equal(first.content,long.slice(0,6000));assert.equal(first.nextOffset,6000);assert.equal(first.scope,'organization');
  const next=JSON.parse((await read.run(JSON.stringify({id,offset:first.nextOffset}))).text);assert.equal(next.content,long.slice(6000,12000));
  const proposed=await suggest.run(JSON.stringify({content:'Synthetic shared procedure.',scope:'organization'}));
  assert.match(proposed.text,/awaitingConfirmation/);
  await assert.rejects(suggest.run(JSON.stringify({content:'Invalid scope',scope:'all'})),/invalid_request/);
  await assert.rejects(suggest.run(JSON.stringify({content:'Forged approval',scope:'organization',confirmed:true})),/invalid_request/);
  return {text:'Sugestão para revisão.',model:'fixture',inputTokens:0,outputTokens:0};
 }},{profile:async()=>ctx.actor,conversations:{prepare:async()=>({actor:ctx.actor,organization:source,context:ctx.context,memories:[{id,scope:'organization',content:long.slice(0,280),truncated:true}]}),finish:async(_actor,_input,result,knowledgeEvent)=>{finished=result;event=knowledgeEvent;},fail:async()=>{},search:async()=>[],saveSummary:async()=>{}},
 workspace:{getMemory:async(...args)=>{reads.push(args);return {id,scope:'organization',content:long,confirmed:true};},saveMemory:async(...args)=>{writes.push(args);return {...args[1],confirmed:false};},memories:async()=>({items:[],nextCursor:null})}});
 await runtime.run({actorId:ctx.actor.id,authId:ctx.actor.authId,input:ctx.input,fingerprint:'fixture'});
 assert.equal(reads.length,2);assert.ok(reads.every(args=>args[2]===true));assert.equal(writes.length,0);assert.equal(event.proposal.operation,'publish_office_memory');assert.ok(finished);
});
