import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AGENTS,TOOLS} from '../dist/agents/catalog.js';
import {agentCatalog} from '../dist/agents/catalog-sync.js';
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
 ];
 for(const agent of agents)if(agent.toolIds)assert.deepEqual([...agent.toolIds].sort(),[...AGENTS[agent.id].tools].sort(),agent.id);
 assert.ok(agents.filter(agent=>agent.toolIds).length>=2);
});

test('the context administrator and the audit inspector hand the data to the Sophia without a model',async()=>{
 const run=scope();
 for(const [build,inner,request,data] of [
  [contextManagerAgent,'person_context',{person:'Pessoa fictícia',focus:null},{pessoa:{nome:'Pessoa fictícia'},pendencias:[{pendencia:'Falta o RG'}]}],
  [auditInspectorAgent,'audit_query',{question:'events',year:null,month:null,source:null,action:'deleted',search:null,record:null,failureState:null},{total:14}],
 ]){
  const source={id:'data:'+inner,label:inner};let received;
  const agent=build({...tool(inner),run:async value=>{received=JSON.parse(value);return {specialistId:inner,text:JSON.stringify(data),sources:[source]};}});
  assert.equal(agent.kind,'agent');
  assert.equal(agent.requestSchema.safeParse(request).success,true);
  assert.deepEqual(AGENTS[agent.id].models,[]);
  assert.deepEqual(AGENTS[agent.id].steps,[inner]);
  const result=await executeAgentTask(agent,{objective:JSON.stringify(request)},run);
  assert.deepEqual(received,request);
  assert.deepEqual(JSON.parse(result.text),data);
  assert.deepEqual(result.sources,[source]);
  assert.equal(result.usage,undefined);
 }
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
