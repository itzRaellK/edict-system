import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AGENTS,TOOLS} from '../dist/agents/catalog.js';
import {agentCatalog} from '../dist/agents/catalog-sync.js';
import {agentInstructions} from '../dist/agents/definition.js';
import {CommonCapabilities,memoryCapabilities} from '../dist/agents/capabilities.js';
import {organizationalKnowledgeAgent} from '../dist/agents/organizational-knowledge.js';
import {executeAgentTask} from '../dist/agents/execution-contract.js';
import {RecordManagementTurn} from '../dist/agents/record-management.js';
import {Trainings} from '../dist/trainings.js';
import {recordAdapters} from '../dist/record-adapters.js';
import {contextManagerAgent} from '../dist/context-manager.js';
import {auditInspectorAgent} from '../dist/audit-inspector.js';
import {FLOW_MODELS} from '../dist/settings.js';

const scope=()=>({actor:{id:randomUUID(),authId:randomUUID()},requestId:randomUUID(),conversationId:randomUUID(),signal:AbortSignal.timeout(10000),authorize:async()=>{}});
const tool=id=>({id,kind:'tool',description:id,run:async()=>({specialistId:id,text:'{}',sources:[]})});
const answer=value=>({text:JSON.stringify(value),model:'synthetic',inputTokens:1,outputTokens:1});
const memory={id:randomUUID(),content:'Processo rural sempre precisa de autodeclaração.'};

test('every agent has a complete record and only declares known tools and models',()=>{
 const names=new Set();
 for(const [id,agent] of Object.entries(AGENTS)){
  assert.equal(agent.id,id);
  for(const field of ['name','purpose','usedWhen','limits','delivers'])assert.ok(agent[field].trim(),id+'.'+field);
  if(!agent.coordinator)assert.match(agent.name,/^Agente /);
  assert.equal(names.has(agent.name),false);names.add(agent.name);
  assert.ok(agent.calledBy.length);
  for(const name of [...agent.tools,...agent.steps])assert.ok(TOOLS[name],id+' uses '+name);
  for(const flow of agent.models)assert.ok(flow in FLOW_MODELS,id+' uses the model flow '+flow);
 }
 assert.deepEqual(Object.values(AGENTS).filter(agent=>agent.coordinator).map(agent=>agent.id),['sophia']);
 assert.equal(AGENTS.organizational_knowledge.name,'Agente de Conhecimento Organizacional');
 const used=new Set(Object.values(AGENTS).flatMap(agent=>[...agent.tools,...agent.steps]));
 assert.deepEqual(Object.keys(TOOLS).filter(name=>!used.has(name)),[]);
 for(const entry of agentCatalog().agents)assert.ok(entry.model_tiers.every(tier=>['fast','balanced','strong'].includes(tier)));
});

test('the tools each agent really receives are the ones in its record',()=>{
 const run=scope(),provider={};
 const officeTools=[...new Trainings({},provider).readTools(),...memoryCapabilities({},run,[],true)];
 const office=new CommonCapabilities(run,officeTools);
 const shared=new CommonCapabilities(run,[tool('document_search'),tool('document_read'),...officeTools]);
 const agents=[
  organizationalKnowledgeAgent(provider,{},run.signal,run.authorize,{reader:{},authId:run.actor.authId,history:{summary:'',summarizedThroughTurn:0,messages:[]}},shared),
  new RecordManagementTurn({prepare:async()=>{}},run,'Cadastre').agent(provider,recordAdapters({}),[tool('record_search'),tool('client_context'),tool('case_search')],{common:office}),
  new Trainings({},provider).agent(run.actor,provider,[],run.signal,run.authorize,{},shared,undefined,[tool('person_context'),tool('case_search')]),
  contextManagerAgent(provider,tool('person_context'),{...run,caseSearch:tool('case_search'),common:office}),
  auditInspectorAgent(provider,tool('audit_query'),{...run,common:office}),
 ];
 for(const agent of agents)if(agent.toolIds)assert.deepEqual([...agent.toolIds].sort(),[...AGENTS[agent.id].tools].sort(),agent.id);
 assert.ok(agents.filter(agent=>agent.toolIds).length>=4);
});

test('the context administrator interprets the data for the objective and keeps the exact data next to it',async()=>{
 const run=scope(),data={pessoa:{nome:'Pessoa fictícia'},resumo:{pendencias:1},pendencias:[{pendencia:'Falta o RG'}]};let reads=0;
 const person={...tool('person_context'),run:async request=>{reads++;assert.deepEqual(JSON.parse(request),{person:'Pessoa fictícia',focus:null});
  return {specialistId:'person_context',text:JSON.stringify(data),sources:[{id:'context:person',label:'Contexto da pessoa'}]};}};
 const provider={respond:async call=>{
  assert.ok(call.instructions.startsWith(agentInstructions(AGENTS.context_manager)));
  const input=JSON.parse(call.input[0].content);
  assert.equal(input.objective,'O que falta para dar entrada?');
  assert.equal(input.evidence[0].text,JSON.stringify(data));
  assert.deepEqual(input.officeMemory,[{...memory,truncated:false}]);
  return answer({kind:'result',text:'Falta o RG para dar entrada.',toolCalls:[],sourceIds:['context:person']});
 }};
 const agent=contextManagerAgent(provider,person,{...run,officeMemory:[memory]});
 const result=await executeAgentTask(agent,{objective:JSON.stringify({objective:'O que falta para dar entrada?',person:'Pessoa fictícia',focus:null})},run);
 assert.equal(reads,1);
 assert.deepEqual(JSON.parse(result.text),{analise:'Falta o RG para dar entrada.',...data});
 assert.equal(result.usage.length,1);
});

test('homonyms go back to the coordinator without a model call',async()=>{
 const run=scope(),options={observacao:'Há mais de uma pessoa com esse nome.',pessoas:[{nome:'A'},{nome:'A'}]};
 const person={...tool('person_context'),run:async()=>({specialistId:'person_context',text:JSON.stringify(options),sources:[{id:'context:person',label:'Contexto'}]})};
 const agent=contextManagerAgent({respond:async()=>assert.fail('No interpretation is needed')},person,run);
 const result=await executeAgentTask(agent,{objective:JSON.stringify({objective:'Quem é?',person:'Nome',focus:null})},run);
 assert.equal(result.status,'clarification');
 assert.deepEqual(JSON.parse(result.text),options);
});

test('the audit inspector investigates in more than one query before explaining',async()=>{
 const run=scope(),queries=[];let calls=0;
 const query={...tool('audit_query'),run:async request=>{queries.push(request);return {specialistId:'audit_query',text:'{"falhas":1}',sources:[{id:'audit:inspector',label:'Auditoria'}]};}};
 const provider={respond:async call=>{
  const {toolContext}=JSON.parse(call.input[0].content);assert.ok(toolContext.agora);
  return ++calls<3?answer({kind:'tools',text:'',toolCalls:[{toolId:'audit_query',request:'consulta '+calls}],sourceIds:calls===1?[]:['audit:inspector']})
   :answer({kind:'result',text:'O envio falhou uma vez.',toolCalls:[],sourceIds:['audit:inspector']});
 }};
 const result=await executeAgentTask(auditInspectorAgent(provider,query,run),{objective:'Por que o envio falhou?'},run);
 assert.equal(queries.length,2);
 assert.equal(result.text,'O envio falhou uma vez.');
});

test('agents below the Sophia only reach the memory of the office',async()=>{
 const run=scope(),personal=randomUUID(),office=randomUUID();
 const records={[personal]:{id:personal,scope:'personal',content:'Preferência pessoal',confirmed:true},[office]:{id:office,scope:'organization',content:'Regra',confirmed:true}};
 const workspace={memories:async(_actor,_after,_search,_confirmed,scope)=>{assert.equal(scope,'organization');return {items:Object.values(records),nextCursor:null};},getMemory:async(_actor,id)=>records[id]};
 const [search,read]=memoryCapabilities(workspace,run,[personal],true);
 assert.equal(search.id,'office_memory');
 const found=await search.run('');
 assert.deepEqual(JSON.parse(found.text).items.map(item=>item.id),[office]);
 assert.match((await read.run(JSON.stringify({id:office,offset:0}))).text,/Regra/);
 await assert.rejects(read.run(JSON.stringify({id:personal,offset:0})),/memory_not_found/);
});
