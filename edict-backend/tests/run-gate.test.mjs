import {test} from 'node:test';
import assert from 'node:assert/strict';
const {withModelGate,setModelGate,passModelGate}=await import('../dist/run-gate.js');
const {ModelRouter}=await import('../dist/agents/model-router.js');

const call={model:'fast',instructions:'',input:[],signal:new AbortController().signal};
const router=calls=>new ModelRouter({openai:{respond:async()=>{calls.push('modelo');return {text:'ok',model:'m',inputTokens:1,outputTokens:1};},embed:async input=>{calls.push('embedding');return {vectors:input.map(()=>[0]),model:'e',inputTokens:1};}}});

test('inside a request, the mark is written before the first model call and once for concurrent calls; a refused mark stops the call',async()=>{
  const calls=[];let marks=0;
  await withModelGate(async()=>{
    let marking;setModelGate(()=>marking??=(async()=>{marks++;calls.push('marca');})());
    await Promise.all([router(calls).respond(call),router(calls).respond(call),router(calls).embed(['x'],call.signal)]);
  });
  assert.equal(marks,1);assert.equal(calls[0],'marca');assert.equal(calls.filter(item=>item==='modelo').length,2);
  // Another attempt took the request: the mark is refused and no provider is asked.
  const refused=[];
  await withModelGate(async()=>{
    setModelGate(async()=>{throw Object.assign(new Error('run_not_pending'),{code:'run_not_pending'});});
    await assert.rejects(router(refused).respond(call),/run_not_pending/);
  });
  assert.deepEqual(refused,[]);
  // Outside a request (pleadings, knowledge), calls pass freely.
  const free=[];await passModelGate();await router(free).respond(call);assert.deepEqual(free,['modelo']);
});
