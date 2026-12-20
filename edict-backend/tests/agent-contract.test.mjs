import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {CommonCapabilities,memoryCapabilities} from '../dist/agents/capabilities.js';import {createAgent} from '../dist/agents/agent.js';import {executeAgentTask} from '../dist/agents/execution-contract.js';import {organizationalKnowledgeAgent} from '../dist/agents/organizational-knowledge.js';import {Trainings} from '../dist/trainings.js';
const scope=()=>({actor:{id:randomUUID(),authId:randomUUID()},requestId:randomUUID(),conversationId:randomUUID(),signal:AbortSignal.timeout(10000),authorize:async()=>{}});
test('common catalog rejects writes and duplicate tool names',()=>{const run=async()=>({text:'data',sources:[]});assert.throws(()=>new CommonCapabilities(scope(),[{id:'write',description:'invalid',effect:'write',run}]),/invalid_capability_catalog/);assert.throws(()=>new CommonCapabilities(scope(),[{id:'same',description:'one',run},{id:'same',description:'two',run}]),/invalid_capability_catalog/);const common=new CommonCapabilities(scope(),[{id:'same',description:'common',run}]);assert.throws(()=>createAgent({id:'bad',name:'Agente',purpose:'Testar.'},{description:'bad',instructions:'',model:'balanced',provider:{},tools:[{id:'same',description:'override',run}],common,signal:common.scope.signal,authorize:common.scope.authorize}),/invalid_capability_catalog/);});
for(const name of ['organizational_knowledge','trained_task'])test(`${name} uses the common capabilities through the standalone contract`,async()=>{
 const context=scope(),source={id:'document:'+randomUUID(),label:'Synthetic document'};let calls=0,reads=0;
 const common=new CommonCapabilities(context,[{id:'document_read',description:'Read the authorized document',effect:'read',run:async()=>{reads++;return {text:'Verified content',sources:[source]};}}]);
 const provider={respond:async call=>{calls++;assert.equal(JSON.stringify(call.input).includes(context.actor.authId),false);return {text:JSON.stringify(calls===1?{kind:'tools',text:'',toolCalls:[{toolId:'document_read',request:'read'}],sourceIds:[]}:{kind:'result',text:'Verified result',toolCalls:[],sourceIds:[source.id]}),model:'synthetic',inputTokens:1,outputTokens:1};}};
 const agent=name==='organizational_knowledge'?organizationalKnowledgeAgent(provider,{},context.signal,context.authorize,undefined,common):new Trainings({},provider).agent(context.actor,provider,[],context.signal,context.authorize,{},common);
 const result=await executeAgentTask(agent,{objective:'Read the authorized document'},context);assert.equal(result.contractVersion,1);assert.equal(result.status,'completed');assert.equal(result.specialistId,name);assert.equal(reads,1);assert.equal(calls,2);
 await assert.rejects(executeAgentTask(agent,{objective:'Read',actorId:randomUUID()},context),/invalid_agent_task/);
});
test('separate actors do not share personal memory references',async()=>{
 const one=scope(),two=scope(),memoryId=randomUUID();const workspace={memories:async actor=>({items:actor.id===one.actor.id?[{id:memoryId,content:'private',confirmed:true,scope:'personal'}]:[],nextCursor:null}),getMemory:async actor=>{assert.equal(actor.id,one.actor.id);return {id:memoryId,content:'private',scope:'personal'};}};
 const first=memoryCapabilities(workspace,one),second=memoryCapabilities(workspace,two);await first[0].run('private');const read=await first[1].run(JSON.stringify({id:memoryId,offset:0}));assert.match(read.text,/private/);await assert.rejects(second[1].run(JSON.stringify({id:memoryId,offset:0})),/invalid_model_reference/);
});
test('contract rejects unversioned or mismatched subagent results',async()=>{const context=scope();for(const result of [{specialistId:'bad',text:'invalid',sources:[]},{contractVersion:1,specialistId:'other',status:'completed',text:'invalid',sources:[]}])await assert.rejects(executeAgentTask({id:'expected',run:async()=>result},{objective:'run'},context),/invalid_specialist_result/);});

test('the shared subagent passes complete evidence and a long conclusion through the execution contract',async()=>{
 const context=scope();
 const parts=[
  {text:'A primeira parte apresenta as condições de aplicação. '.repeat(330).trim(),sources:[{id:'source:first',label:'Primeira parte'}]},
  {text:'A segunda parte estabelece as condições de encerramento. '.repeat(330).trim(),sources:[{id:'source:second',label:'Segunda parte'}]},
 ];
 const conclusion='A revisão inclui o critério consultado e os dados que o sustentam. '.repeat(100).trim();
 assert.ok(JSON.stringify(parts).length>32000);
 assert.ok(conclusion.length>6000);
 const tools=parts.map((part,index)=>({id:`read_${index}`,description:'Consultar a parte autorizada',run:async()=>part}));
 let calls=0;
 const provider={respond:async call=>{
  calls++;
  assert.equal(call.maxOutputTokens,null);
  const {evidence}=JSON.parse(call.input[0].content);
  const decision=calls===1
   ?{kind:'tools',text:'',toolCalls:tools.map(tool=>({toolId:tool.id,request:'consultar'})),sourceIds:[]}
   :{kind:'result',text:conclusion,toolCalls:[],sourceIds:parts.map(part=>part.sources[0].id)};
  assert.deepEqual(evidence,calls===1?[]:parts);
  return {text:JSON.stringify(decision),model:'synthetic',inputTokens:1,outputTokens:1};
 }};
 const agent=createAgent({id:'review',name:'Agente de Revisão',purpose:'Revisa.'},{description:'Revisar documentos',instructions:'Consulte os critérios.',model:'balanced',provider,tools,
  signal:context.signal,authorize:context.authorize});
 const result=await executeAgentTask(agent,{objective:'Compare as duas partes.'},context);
 assert.equal(calls,2);
 assert.equal(result.text,conclusion);
 assert.deepEqual(result.sources,parts.flatMap(part=>part.sources));
});

// A closed tool format must be enforced before any mutation executor runs.
test('Sophia validates tool-specific request format before invoking a mutation',async()=>{
 const {sophiaFlow}=await import('../dist/agents/flows.js');const {z}=await import('zod');let invoked=false;const context=scope();
 const provider={respond:async()=>({text:JSON.stringify({kind:'delegate',text:'',delegations:[{specialistId:'archive',request:'Archive the document please'}],sourceIds:[],handoff:null}),model:'synthetic',inputTokens:0,outputTokens:0})};
 await assert.rejects(sophiaFlow(provider).run({...context,input:{message:'Archive',conversationId:context.conversationId,requestId:context.requestId},context:{summary:'',summarizedThroughTurn:0,messages:[]},saveSummary:async()=>{},specialists:[{id:'archive',kind:'tool',description:'JSON only',requestSchema:z.string().regex(/^\{"id":"[0-9a-f-]{36}"\}$/),run:async()=>{invoked=true;throw new Error('must_not_run');}}]}),/invalid_model_response/);assert.equal(invoked,false);
});
