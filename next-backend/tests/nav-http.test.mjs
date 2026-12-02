import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp} from '../dist/app.js';
const actor={id:randomUUID(),authId:randomUUID(),isAdmin:true,role:'admin',name:'Fixture',permissions:[]};
const input=()=>({conversationId:randomUUID(),requestId:randomUUID(),message:'Message'});
const headers={authorization:'Bearer fixture-session'};
function services() {
 return {authenticate:async()=>actor,ready:async()=>{},documents:{upload:async()=>{},assertAvailable:async()=>{}},documentUploaded:async()=>{},
 conversations:{register:async()=>true,storedResult:async()=>({result:null,activeUntil:null}),fail:async()=>{},list:async()=>({items:[],nextCursor:null}),get:async()=>({messages:[]}),inactivate:async()=>{}},
 runs:{submit:async(_actor,body)=>({requestId:body.requestId,status:'waiting'}),get:async()=>({status:'active'})}};
}
test('HTTP replays a persisted reply without queueing or invoking the provider again',async()=>{
 const service=services(),request=input();let submitted=0;
 service.runs.submit=async()=>{submitted++;};
 service.conversations.register=async()=>false;
 service.conversations.storedResult=async()=>({result:{text:'Already completed',reply:{kind:'reply'}},activeUntil:null});
 const app=await createApp(service);
 try {
  const response=await app.inject({method:'POST',url:'/v1/nav/runs',headers,payload:request});
  assert.equal(response.statusCode,202);assert.equal(response.json().status,'completed');
  assert.equal(response.json().result.text,'Already completed');assert.equal(submitted,0);
 } finally {await app.close();}
});
test('HTTP expires a crashed active run even when Redis still reports it as active',async()=>{
 const service=services(),request=input();let failed=false,queueReads=0;
 service.conversations.storedResult=async()=>({result:failed?{text:'Failure',reply:{kind:'error'}}:null,activeUntil:Date.now()-1000});
 service.conversations.fail=async(received,input)=>{assert.equal(received.id,actor.id);assert.equal(input.conversationId,request.conversationId);failed=true;};
 service.runs.get=async()=>{queueReads++;return {status:'active'};};
 const app=await createApp(service);
 try {
  const response=await app.inject({method:'GET',url:'/v1/nav/runs/'+request.requestId+'?conversationId='+request.conversationId,headers});
  assert.equal(response.statusCode,200);assert.equal(response.json().status,'failed');
  assert.equal(failed,true);assert.equal(queueReads,0);
 } finally {await app.close();}
});
test('HTTP does not allow query parameters to replace the requested operation identity',async()=>{
 const app=await createApp(services()),request=input();
 try {
  const response=await app.inject({method:'GET',url:'/v1/nav/runs/'+request.requestId+'?conversationId='+request.conversationId+'&id='+randomUUID(),headers});
  assert.equal(response.statusCode,400);
  assert.equal((await app.inject({method:'GET',url:'/v1/nav/conversations?ownerId='+randomUUID(),headers})).statusCode,400);
 } finally {await app.close();}
});
