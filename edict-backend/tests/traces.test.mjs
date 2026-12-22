import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {TraceWriter,traceStep} from '../dist/traces.js';
import {ServiceError} from '../dist/errors.js';

function database(){
  const queries=[];
  const client={async query(sql,params){queries.push({sql:String(sql),params});return {rows:[]};},release(){}};
  return {queries,database:{async connect(){return client;}}};
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,20));

test('traces: the deepest failed tool of a request goes to audit as sophia.tool.failed, with its path and what the service answered', async () => {
  const {queries,database:db}=database();
  const writer=new TraceWriter(db),run={requestId:randomUUID(),conversationId:randomUUID(),actorId:randomUUID(),provider:'openai',question:'converter o lead da Maria'};
  await writer.record(run,async()=>{
    await traceStep('subagent','record_management','converter',async()=>{
      await traceStep('tool','client_convert','{}',async()=>{throw new ServiceError('provider_unavailable',502,'RunPod respondeu 400: sem GPU');},()=>({output:null}));
    },()=>({output:null})).catch(()=>{});
    return {text:'Não consegui converter.'};
  });
  await settle();
  const audit=queries.find(query=>query.sql.includes('failures.record_many'));
  assert.ok(audit);
  const [item]=JSON.parse(audit.params[0]);
  assert.deepEqual({origin:item.origin,place:item.place,code:item.code,actorId:item.actorId,correlationId:item.correlationId,detail:item.detail},
    {origin:'tool',place:'Ferramenta record_management › client_convert',code:'provider_unavailable',actorId:run.actorId,correlationId:run.requestId.replace(/-/g,''),detail:'RunPod respondeu 400: sem GPU'});
  assert.equal(JSON.stringify(audit.params).includes('Maria'),false);
});

test('traces: a request without failed tools writes nothing to audit, and a failure reaches audit even when the trace is not written', async () => {
  const ok=database();
  await new TraceWriter(ok.database).record({requestId:randomUUID(),conversationId:randomUUID(),actorId:randomUUID(),provider:'openai',question:'oi'},async()=>{
    await traceStep('tool','record_search','{}',async()=>({text:'x'}),()=>({output:'x'}));
    return {text:'ok'};
  });
  await settle();
  assert.equal(ok.queries.some(query=>query.sql.includes('failures.record_many')),false);
  const queries=[];
  const broken={async connect(){return {async query(sql,params){queries.push(String(sql)+JSON.stringify(params??[]));if(String(sql).includes('traces.runs'))throw Object.assign(new Error('x'),{code:'42501'});return {rows:[]};},release(){}};}};
  await new TraceWriter(broken).record({requestId:randomUUID(),conversationId:randomUUID(),actorId:randomUUID(),provider:'openai',question:'oi'},async()=>{
    await traceStep('tool','client_folder_open','{}',async()=>{throw new ServiceError('document_not_found',404);},()=>({output:null})).catch(()=>{});
    return {text:'ok'};
  });
  await settle();
  assert.equal(queries.some(sql=>sql.includes('failures.record_many')&&sql.includes('client_folder_open')),true);
});

test('a database spike is tried once more with a longer limit; a trace lost for good becomes a failure, not a silent warning',async()=>{
  const {useFailureDatabase}=await import('../dist/failures.js');
  const run=()=>({requestId:randomUUID(),conversationId:randomUUID(),actorId:randomUUID(),provider:'openai',question:'oi'});
  const timeout=()=>Object.assign(new Error('canceling statement due to statement timeout'),{code:'57014'});
  // First attempt times out, the second writes.
  let runs=0;const spike=[];
  const flaky={async connect(){return {async query(sql){spike.push(String(sql));if(String(sql).includes('INSERT INTO traces.runs')&&++runs===1)throw timeout();return {rows:[]};},release(){}};}};
  await new TraceWriter(flaky,1).record(run(),async()=>({text:'ok'}));await settle();
  assert.equal(spike.filter(sql=>sql.includes('INSERT INTO traces.runs')).length,2);
  assert.equal(spike.filter(sql=>sql==='COMMIT').length,1);
  assert.ok(spike.some(sql=>sql.includes("set_config('statement_timeout'")));
  // Both attempts time out: the loss is recorded in failures.
  const recorded=[];useFailureDatabase({async query(sql,params){recorded.push(String(sql)+JSON.stringify(params??[]));return {rows:[]};}});
  const down={async connect(){return {async query(sql){if(String(sql).includes('INSERT INTO traces.runs'))throw timeout();return {rows:[]};},release(){}};}};
  await new TraceWriter(down,1).record(run(),async()=>({text:'ok'}));await settle();
  assert.ok(recorded.some(sql=>sql.includes('failures.record_many')&&sql.includes('trace_write_failed')&&sql.includes('57014')));
  // The first attempt was committed but its answer lost: the second sees the request id already there and stops.
  let calls=0;const duplicate={async connect(){return {async query(sql){if(String(sql).includes('INSERT INTO traces.runs')){calls++;throw calls===1?timeout():Object.assign(new Error('dup'),{code:'23505'});}return {rows:[]};},release(){}};}};
  recorded.length=0;await new TraceWriter(duplicate,1).record(run(),async()=>({text:'ok'}));await settle();
  assert.equal(recorded.some(sql=>sql.includes('trace_write_failed')),false);
});
