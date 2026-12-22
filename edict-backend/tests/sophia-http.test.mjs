import {ServiceError} from '../dist/errors.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp} from '../dist/app.js';
const actor={id:randomUUID(),authId:randomUUID(),role:'admin',name:'Fixture'};
const input=()=>({conversationId:randomUUID(),requestId:randomUUID(),message:'Message'});
const headers={authorization:'Bearer fixture-session'};
function services() {
 return {authenticate:async()=>actor,ready:async()=>{},documents:{upload:async()=>{},assertAvailable:async()=>{}},documentUploaded:async()=>{},
 conversations:{register:async()=>({created:true,result:null,activeUntil:null}),storedResult:async()=>({result:null,activeUntil:null}),fail:async()=>{},list:async()=>({items:[],nextCursor:null}),get:async()=>({messages:[]}),inactivate:async()=>{},inactivateMany:async()=>{}},
 runs:{submit:async(_actor,body)=>({requestId:body.requestId,status:'waiting'}),get:async()=>({status:'active'})}};
}
test('HTTP replays a persisted reply without queueing or invoking the provider again',async()=>{
 const service=services(),request=input();let submitted=0;
 service.runs.submit=async()=>{submitted++;};
 service.conversations.register=async()=>({created:false,result:{text:'Already completed',reply:{kind:'reply'}},activeUntil:null});
 service.conversations.storedResult=async()=>({result:{text:'Already completed',reply:{kind:'reply'}},activeUntil:null});
 const app=await createApp(service);
 try {
  const response=await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:request});
  assert.equal(response.statusCode,202);assert.equal(response.json().status,'completed');
  assert.equal(response.json().result.text,'Already completed');assert.equal(submitted,0);
 } finally {await app.close();}
});
test('HTTP returns the persisted failure when a document job settles during submission',async()=>{
 const service=services(),request={...input(),documentIds:[randomUUID()]};
 const result={text:'Modelo indisponível',reply:{kind:'error'}};
 service.runs.submit=async()=>({requestId:request.requestId,status:'failed',background:true});
 service.conversations.storedResult=async()=>({result,activeUntil:null});
 const app=await createApp(service);
 try{
  const response=await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:request});
  assert.equal(response.statusCode,202);
  assert.deepEqual(response.json(),{requestId:request.requestId,status:'failed',background:true,result});
 }finally{await app.close();}
});
test('HTTP expires a crashed active run even when Redis still reports it as active',async()=>{
 const service=services(),request=input();let failed=false,queueReads=0;
 service.conversations.storedResult=async()=>({result:failed?{text:'Failure',reply:{kind:'error'}}:null,activeUntil:Date.now()-1000});
 service.conversations.fail=async(received,input)=>{assert.equal(received.id,actor.id);assert.equal(input.conversationId,request.conversationId);failed=true;};
 service.runs.get=async()=>{queueReads++;return {status:'active'};};
 const app=await createApp(service);
 try {
  const response=await app.inject({method:'GET',url:'/v1/sophia/runs/'+request.requestId+'?conversationId='+request.conversationId,headers});
  assert.equal(response.statusCode,200);assert.equal(response.json().status,'failed');
  assert.equal(failed,true);assert.equal(queueReads,0);
 } finally {await app.close();}
});
test('HTTP does not allow query parameters to replace the requested operation identity',async()=>{
 const app=await createApp(services()),request=input();
 try {
  const response=await app.inject({method:'GET',url:'/v1/sophia/runs/'+request.requestId+'?conversationId='+request.conversationId+'&id='+randomUUID(),headers});
  assert.equal(response.statusCode,400);
  assert.equal((await app.inject({method:'GET',url:'/v1/sophia/conversations?ownerId='+randomUUID(),headers})).statusCode,400);
 } finally {await app.close();}
});

test('HTTP document tasks use the authenticated owner and expose only the stage and counts',async()=>{
 const service=services(),other={...actor,id:randomUUID(),authId:randomUUID()},request=input();
 const progress={stage:'checking_document',sequence:3,pages:{completed:5,total:10}};
 const task={requestId:request.requestId,conversationId:request.conversationId,name:'fixture.pdf',fileCount:1,
  createdAt:new Date().toISOString(),finishedAt:null,failed:false};
 service.authenticate=async header=>{
  if(header===headers.authorization)return actor;
  if(header==='Bearer other-fixture')return other;
  throw new ServiceError('unauthorized',401);
 };
 service.conversations.documentTasks=async owner=>owner.id===actor.id?[task]:[];
 service.runs.get=async(owner,id,conversation)=>{
  assert.equal(owner,actor);assert.equal(id,task.requestId);assert.equal(conversation,task.conversationId);
  return {status:'active',progress,result:{text:'private reply'}};
 };
 const app=await createApp(service),url='/v1/sophia/document-tasks';
 try{
  assert.equal((await app.inject({url})).statusCode,401);
  const own=await app.inject({url,headers});
  assert.equal(own.statusCode,200);
  assert.equal(own.headers['cache-control'],'private, no-store');
  assert.deepEqual(own.json().items,[{kind:'document_processing',requestId:task.requestId,conversationId:task.conversationId,
   name:task.name,fileCount:1,createdAt:task.createdAt,finishedAt:null,status:'active',progress}]);
  const foreign=await app.inject({url:url+'?ownerId='+actor.id,headers:{authorization:'Bearer other-fixture'}});
  assert.deepEqual(foreign.json(),{items:[]});
 }finally{await app.close();}
});


test('HTTP waits on the completion event and rechecks the database before returning content',async()=>{
 const service=services(),request=input();let completed=false,waits=0,reads=0;
 service.conversations.storedResult=async()=>{reads++;return {result:completed?{text:'Persisted',reply:{kind:'reply'}}:null,activeUntil:Date.now()+30000};};
 service.runs.wait=async()=>{waits++;completed=true;return {requestId:request.requestId,status:'completed',result:{text:'Untrusted Redis payload'}};};
 const app=await createApp(service);
 try{const response=await app.inject({method:'GET',url:'/v1/sophia/runs/'+request.requestId+'?conversationId='+request.conversationId+'&wait=true',headers});assert.equal(response.statusCode,200);assert.equal(response.json().result.text,'Persisted');assert.equal(waits,1);assert.equal(reads,2);}finally{await app.close();}
});

test('access revoked during an event wait never releases the completed reply',async()=>{
 const service=services(),request=input();let revoked=false;
 service.conversations.storedResult=async()=>{if(revoked)throw new ServiceError('access_denied',403);return {result:null,activeUntil:Date.now()+30000};};
 service.runs.wait=async()=>{revoked=true;return {requestId:request.requestId,status:'completed',result:{text:'PRIVATE'}};};
 const app=await createApp(service);
 try{const response=await app.inject({method:'GET',url:'/v1/sophia/runs/'+request.requestId+'?conversationId='+request.conversationId+'&wait=true',headers});assert.equal(response.statusCode,403);assert.equal(response.body.includes('PRIVATE'),false);}finally{await app.close();}
});


test('batch conversation deletion is authenticated, bounded and never accepts an owner from the caller',async()=>{
 const service=services(),conversationIds=[randomUUID(),randomUUID()];let calls=[];
 service.conversations.inactivateMany=async(current,ids)=>{calls.push({current,ids});};
 const app=await createApp(service);
 try{
  for(const payload of [{conversationIds:[]},{conversationIds:['bad']},{conversationIds:[conversationIds[0],conversationIds[0]]},{conversationIds,ownerId:randomUUID()}])assert.equal((await app.inject({method:'POST',url:'/v1/sophia/conversations/inactivate',headers,payload})).statusCode,400);
  assert.equal(calls.length,0);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/conversations/inactivate',headers,payload:{conversationIds}})).statusCode,204);
  assert.equal(calls.length,1);assert.equal(calls[0].current,actor);assert.deepEqual(calls[0].ids,conversationIds);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/conversations/delete',headers,payload:{conversationIds}})).statusCode,204);assert.equal(calls.length,2);
 }finally{await app.close();}
});


test('workspace routes use the authenticated owner and reject caller approval, owner and unbounded data',async()=>{
 const service=services(),seen=[];
 service.workspace={saveFolder:async(...args)=>{seen.push(args);return {id:args[1],name:args[2]};},saveConversation:async(...args)=>{seen.push(args);return {id:args[1]};},saveMemory:async(...args)=>{seen.push(args);return {id:args[1].id,confirmed:args[2]};},setMemory:async(...args)=>{seen.push(args);return {id:args[1]};}};
 const app=await createApp(service),id=randomUUID();
 try{
  for(const payload of [{id,name:'Folder',ownerId:randomUUID()},{id,name:'x'.repeat(61)}])assert.equal((await app.inject({method:'POST',url:'/v1/sophia/folders',headers,payload})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/folders',headers,payload:{id,name:'Folder'}})).statusCode,200);
  assert.equal(seen.at(-1)[0].id,actor.id);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/conversations/'+id+'/workspace',headers,payload:{draft:'drafts are not persisted'}})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/memories',headers,payload:{id,content:'Preference',confirmed:false}})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/memories',headers,payload:{id,content:'Preference'}})).statusCode,200);
  assert.equal(seen.at(-1)[0].id,actor.id);assert.equal(seen.at(-1)[2],true);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/memories/'+id+'/state',headers,payload:{action:'confirm',ownerId:randomUUID()}})).statusCode,400);
 }finally{await app.close();}
});


test('any active person can list, open and edit office knowledge through the API',async()=>{
 const service=services(),id=randomUUID(),revision='2026-12-03T12:34:56.123456Z',calls=[];
 service.trainings={
  list:async()=>({items:[],nextOffset:null}),
  get:async()=>({id,understanding:'Procedimento',revision}),
  edit:async(...args)=>{calls.push(args);return {updatedAt:revision};},
 };
 service.workspace={memories:async()=>({items:[],nextCursor:null}),getMemory:async()=>({id,scope:'organization'})};
 const app=await createApp(service);
 try{
  const changes={content:'Procedimento editado',revision};
  assert.equal((await app.inject({method:'GET',url:'/v1/sophia/trainings',headers})).statusCode,200);
  assert.equal((await app.inject({method:'GET',url:'/v1/sophia/trainings/'+id,headers})).statusCode,200);
  assert.equal((await app.inject({method:'GET',url:'/v1/sophia/memories?scope=organization',headers})).statusCode,200);
  assert.equal((await app.inject({method:'GET',url:'/v1/sophia/memories/'+id,headers})).statusCode,200);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/trainings/'+id,headers,payload:{...changes,published:true}})).statusCode,400);
  assert.equal((await app.inject({method:'GET',url:'/v1/sophia/skills',headers})).statusCode,404);
  const edited=await app.inject({method:'POST',url:'/v1/sophia/trainings/'+id,headers,payload:changes});
  assert.equal(edited.statusCode,200);
  assert.equal(calls.length,1);assert.deepEqual(calls[0].slice(1),[id,changes]);
 }finally{await app.close();}
});
