// H2 (docs/plans/auditoria-dos-agentes.md): the Administrador de Contexto and the Inspetor de Auditoria as tools give the same
// result as the agents, keep the permission check, the sources and the trace, and save one authorization per call.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {personContextTool,contextManagerAgent,contextManagerTool} from '../dist/context-manager.js';
import {auditQueryTool,auditInspectorAgent,auditInspectorTool} from '../dist/audit-inspector.js';
import {executeAgentTask} from '../dist/agents/execution-contract.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {TraceWriter} from '../dist/traces.js';
import {ServiceError} from '../dist/errors.js';
const {DETERMINISTIC_SERVICES}=await import('../dist/settings.js');

const actor={id:randomUUID(),authId:randomUUID(),name:'Usuária de Avaliação'};
const personRequest=JSON.stringify({person:'Cliente Fictício',focus:null});
const auditRequest=JSON.stringify({question:'overview',year:null,month:null,source:null,action:null,search:null,record:null,failureState:null});
// The underlying services, as the runtime receives them: they authorize themselves before reading.
function service(id,source,counter){
  return {id,kind:'tool',description:id,async run(){counter.n++;return {specialistId:id,text:JSON.stringify({fictício:true,id}),sources:[{id:source,label:source}]};}};
}
const pairs=[
  ['Administrador de Contexto','context_manager',contextManagerAgent,contextManagerTool,'person_context','context:person',personRequest],
  ['Inspetor de Auditoria','audit_inspector',auditInspectorAgent,auditInspectorTool,'audit_query','audit:inspector',auditRequest],
];

test('H2: agents stay the default until the user decides',()=>{assert.equal(DETERMINISTIC_SERVICES,'agent');});

for(const [name,id,asAgent,asTool,serviceId,source,request] of pairs){
  test(`H2 ${name}: the tool has the same id, schema, description and output as the agent, with one authorization instead of two`,async()=>{
    const counter={n:0},scopeAuth={n:0},scope={signal:new AbortController().signal,authorize:async()=>{scopeAuth.n++;}};
    const agent=asAgent(service(serviceId,source,counter)),tool=asTool(service(serviceId,source,counter));
    assert.equal(agent.kind,'agent');assert.equal(tool.kind,'tool');
    assert.equal(tool.id,id);assert.equal(agent.id,id);
    assert.equal(tool.description,agent.description);assert.equal(tool.requestSchema,agent.requestSchema);
    const viaAgent=await executeAgentTask(agent,{objective:request},scope);
    assert.equal(scopeAuth.n,1,'the agent envelope authorizes once more');
    const viaTool=await tool.run(request);
    assert.equal(scopeAuth.n,1,'the tool does not');
    assert.equal(viaTool.text,viaAgent.text);assert.deepEqual(viaTool.sources,viaAgent.sources);
    assert.equal(viaTool.specialistId,id);assert.equal(viaAgent.specialistId,id);
    assert.equal(counter.n,2);
  });
}

test('H2: a refused session stops both paths before the database, for the context and for the audit',async()=>{
  let touched=0;const database={async connect(){touched++;throw new Error('não deveria ler');}};
  const refuse=async()=>{throw new ServiceError('access_denied',403);};
  const scope={signal:new AbortController().signal,authorize:async()=>{}};
  for(const [underlying,asAgent,asTool,request] of [[personContextTool(database,actor,refuse),contextManagerAgent,contextManagerTool,personRequest],
    [auditQueryTool(database,actor,refuse),auditInspectorAgent,auditInspectorTool,auditRequest]]){
    await assert.rejects(executeAgentTask(asAgent(underlying),{objective:request},scope),/access_denied/);
    await assert.rejects(asTool(underlying).run(request),/access_denied/);
  }
  assert.equal(touched,0);
});

// Through the Sophia, in both prompt layouts: the source of the service is accepted in the answer and the step is traced
// under the same name, as a tool or as a subagent.
for(const layout of ['current','cached']){
  for(const mode of ['agent','tool']){
    test(`H2 through the Sophia (${layout}, ${mode}): the source is accepted and the step is traced as ${mode==='tool'?'tool':'subagent'}`,async()=>{
      const counter={n:0},underlying=service('person_context','context:person',counter);
      const specialist=mode==='tool'?contextManagerTool(underlying):contextManagerAgent(underlying);
      const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Me fala do Cliente Fictício.'};
      const request=layout==='cached'?personRequest:JSON.parse(personRequest);
      let calls=0;
      const provider={respond:async()=>{
        const value=calls++===0?{kind:'delegate',text:'',delegations:[{specialistId:'context_manager',request}],sourceIds:[],handoff:null}
          :{kind:'reply',text:'O Cliente Fictício tem um processo.',delegations:[],sourceIds:['context:person'],handoff:null};
        return {text:JSON.stringify(value),model:'fixture',inputTokens:2,outputTokens:1};
      }};
      const queries=[];const database={async connect(){return {async query(sql,params){queries.push({sql:String(sql),params});return {rows:[]};},release(){}};}};
      const run={requestId:input.requestId,conversationId:input.conversationId,actorId:actor.id,provider:'openai',question:input.message};
      const result=await new TraceWriter(database).record(run,()=>sophiaFlow(provider,{layout}).run({actor:{...actor,role:'admin'},input,
        context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
        signal:new AbortController().signal,authorize:async()=>{},saveSummary:async()=>{},specialists:[specialist]}));
      assert.equal(result.text,'O Cliente Fictício tem um processo.');
      assert.ok(result.reply.sources.some(item=>item.id==='context:person'));
      assert.equal(counter.n,1);
      await new Promise(resolve=>setTimeout(resolve,20));
      const steps=queries.find(query=>query.sql.includes('INSERT INTO traces.steps'));
      assert.ok(steps,'the trace has the steps');
      const index=steps.params[5].indexOf('context_manager');
      assert.ok(index>=0);assert.equal(steps.params[4][index],mode==='tool'?'tool':'subagent');
    });
  }
}
