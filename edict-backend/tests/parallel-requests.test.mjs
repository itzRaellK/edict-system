import test from 'node:test';
import assert from 'node:assert/strict';

test('requests in progress: cancel and wait accept only the listed ids and check access first',async()=>{
 const {requestCapabilities}=await import('../dist/agents/runtime.js');
 const calls=[];let authorized=0;
 const tools=requestCapabilities([{requestId:'11111111-1111-4111-8111-111111111111'}],{
  cancel:async id=>{calls.push(['cancel',id]);return true;},
  wait:async id=>{calls.push(['wait',id]);return 'Guardei 2 documentos.';},
 },async()=>{authorized++;});
 assert.deepEqual(tools.map(tool=>tool.id),['request_cancel','request_wait']);
 const id='11111111-1111-4111-8111-111111111111';
 assert.match((await tools[0].run(JSON.stringify({requestId:id}))).text,/"cancelled":true/);
 assert.match((await tools[1].run(JSON.stringify({requestId:id}))).text,/Guardei 2 documentos/);
 assert.equal(authorized,2);assert.deepEqual(calls,[['cancel',id],['wait',id]]);
 await assert.rejects(tools[0].run(JSON.stringify({requestId:'22222222-2222-4222-8222-222222222222'})),/invalid_request/);
});
test('a request that failed is told as not concluded to the one waiting for it',async()=>{
 const {requestCapabilities}=await import('../dist/agents/runtime.js');
 const [wait]=requestCapabilities([{requestId:'11111111-1111-4111-8111-111111111111'}],{wait:async()=>null},async()=>{});
 assert.match((await wait.run(JSON.stringify({requestId:'11111111-1111-4111-8111-111111111111'}))).text,/"failed":true/);
});
