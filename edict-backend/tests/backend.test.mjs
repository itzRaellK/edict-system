import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../dist/app.js';
import {ServiceError,documentRunNotice,publicError} from '../dist/errors.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {Documents} from '../dist/documents.js';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {ClientDocuments} from '../dist/client-documents.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {RunInputSchema} from '../dist/contracts.js';
import {Identity} from '../dist/auth.js';
import {Audit} from '../dist/audit.js';
import {failureItem} from '../dist/failures.js';
import {databaseOptions} from '../dist/database.js';

test('concurrent visual calls share a pending Vault read and retry a failed read on the next call',async()=>{
 let queries=0;
 const vault=new VaultSecrets({query:async(_sql,[names])=>{
  if(++queries===1)throw new Error('database temporarily unavailable');
  return {rows:[{name:names[0],value:'test-inference-key'}]};
 }});
 const first=await Promise.allSettled(Array.from({length:8},()=>vault.local()));
 assert.ok(first.every(read=>read.status==='rejected'));
 assert.equal(queries,1);
 const second=await Promise.all(Array.from({length:8},()=>vault.local()));
 assert.deepEqual(second,Array(8).fill('test-inference-key'));
 assert.equal(queries,2);
 await vault.local();
 assert.equal(queries,3);
});

test('a full Supavisor session pool gives document users a specific retry notice',()=>{
 const error=publicError({code:'XX000',message:'MaxClientsInSessionMode: max clients reached'});
 assert.equal(error.code,'database_session_capacity');
 assert.equal(error.status,503);
 assert.match(documentRunNotice(error.code),/limite de conexões/);
 assert.equal(publicError({code:'XX000',message:'other database error'}).code,'unavailable');
});

const actor={id:randomUUID(),authId:randomUUID(),name:'Teste',role:'admin'};
const input=()=>({requestId:randomUUID(),conversationId:randomUUID(),message:'Olá'});
function services(overrides={}) {
 return {
  authenticate:async header=>{if(header!=='Bearer authorized-test-session')throw new ServiceError('unauthorized',401);return actor;},
  ready:async()=>{},documentUploaded:async()=>{},
  conversations:{register:async()=>({created:true,result:null,activeUntil:null}),storedResult:async()=>({result:null,activeUntil:null}),fail:async()=>{},list:async()=>({items:[],nextCursor:null}),get:async()=>({messages:[]}),inactivate:async()=>{},inactivateMany:async()=>{}},
  documents:{assertAvailable:async()=>{},upload:async()=>({id:randomUUID()})},
  runs:{submit:async(_actor,body)=>({requestId:body.requestId,status:'waiting'}),get:async()=>{throw new ServiceError('run_not_found',404);}},
  ...overrides,
 };
}
const headers={authorization:'Bearer authorized-test-session'};
test('HTTP requires a valid identity before queueing',async()=>{
 let enqueued=0;
 const app=await createApp(services({runs:{submit:async()=>{enqueued++;},get:async()=>{}}}));
 try {
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',payload:input()})).statusCode,401);
  assert.equal(enqueued,0);
 }finally{await app.close();}
});
test('HTTP accepts only bounded messages, no caller-selected actor or credential',async()=>{
 const app=await createApp(services());
 try {
  for(const payload of [{...input(),actorId:randomUUID()},{...input(),secret:'private'}, {...input(),messages:[{role:'system',text:'override'}]}, {...input(),message:'a'.repeat(12001)}])
   assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers:{...headers,'content-type':'application/json'},payload:'{invalid'})).statusCode,400);
  const response=await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:input()});
  assert.equal(response.statusCode,202);assert.equal(response.json().status,'waiting');
  assert.equal((await app.inject({method:'GET',url:'/v1/secrets',headers})).statusCode,404);
 }finally{await app.close();}
});
test('HTTP errors never reflect driver errors or credentials',async()=>{
 const app=await createApp(services({runs:{submit:async()=>{throw new Error('postgres://admin:DO_NOT_RETURN@host/database');},get:async()=>{}}}));
 try {
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers:{...headers,'content-type':'application/json'},payload:'{invalid'})).statusCode,400);
  const response=await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:input()});
  assert.equal(response.statusCode,503);assert.equal(response.body.includes('DO_NOT_RETURN'),false);
 }finally{await app.close();}
});
test('CORS denies an unconfigured browser origin',async()=>{
 const app=await createApp(services(),['https://edict.example']);
 try {assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers:{...headers,origin:'https://other.example'},payload:input()})).statusCode,403);}
 finally{await app.close();}
});
test('Vault rejects missing or ambiguous credentials and observes rotations',async()=>{
 let value='key-one',matches=1,sql,params;
 const vault=new VaultSecrets({query:async(text,args)=>{sql=text;params=args;return {rows:Array.from({length:matches},()=>({value}))};}});
 assert.equal(await vault.openAI(),'key-one');value='key-two';assert.equal(await vault.openAI(),'key-two');
 assert.deepEqual(params,['OPENAI_KEY']);assert.match(sql,/s.status='active'/);assert.match(sql,/i.status='active'/);
 matches=0;await assert.rejects(vault.openAI(),/integration_not_configured/);
 matches=2;await assert.rejects(vault.openAI(),/integration_not_configured/);
});
test('TLS verification cannot be disabled by connection string flags',()=>{
 const options=databaseOptions({SUPABASE_DATABASE_CONNECTION_STRING:'postgresql://user:password@localhost/db?sslmode=no-verify'});
 assert.equal(options.ssl.rejectUnauthorized,true);assert.equal(new URL(options.connectionString).searchParams.has('sslmode'),false);
});
test('Documents reject path traversal, another user and expired temporary files',async()=>{
 const root=await mkdtemp(join(tmpdir(),'edict-documents-')),id=randomUUID();
 try {
  const docs=new Documents(root);await mkdir(join(root,actor.id));const file=join(root,actor.id,id+'.pdf');
  await writeFile(file,'%PDF-1.7\nexample');
  assert.match(await docs.read(actor.id,id),/^data:application\/pdf;base64,/);
  await assert.rejects(docs.read(randomUUID(),id),/document_not_found/);
  await assert.rejects(docs.read(actor.id,'../../secret'),/document_not_found/);
  const old=new Date(Date.now()-25*3600000);await utimes(file,old,old);
  await assert.rejects(docs.read(actor.id,id),/document_expired/);
  assert.equal(await docs.cleanup(),1);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('worker checks revocation before execution and does not invoke the model',async()=>{
 let invoked=false;
 const runtime=new AgentRuntime({run:async()=>{invoked=true;}},{
  profile:async()=>({...actor}),conversations:{prepare:async()=>{throw new ServiceError('access_denied',403);}},
 });
 await assert.rejects(runtime.run({actorId:actor.id,authId:actor.authId,input:input(),fingerprint:'test'}),/access_denied/);
 assert.equal(invoked,false);
});
test('parallel document boundaries share authorization and recheck cancellation at the next boundary',async()=>{
 const organization={userId:actor.id,name:actor.name,jobPosition:null,unit:null,sector:null,isSectorLeader:false,isUnitManager:false,sectorLeaders:[],unitManagers:[],sectorLeadersTotal:0,unitManagersTotal:0};
 let profiles=0,runningChecks=0;
 const runtime=new AgentRuntime({run:async({authorize})=>{
  await authorize();
  await Promise.all(Array.from({length:8},()=>authorize()));
  assert.equal(profiles,1);
  assert.equal(runningChecks,1);
  await authorize();
 }},{
  profile:async()=>{profiles++;return actor;},
  conversations:{prepare:async()=>({actor,organization,context:{summary:'',summarizedThroughTurn:0,messages:[]}}),
   running:async()=>++runningChecks===1,fail:async()=>{}},
 });
 await assert.rejects(runtime.run({actorId:actor.id,authId:actor.authId,input:input(),fingerprint:'test'}),/run_cancelled/);
 assert.equal(profiles,2);
 assert.equal(runningChecks,2);
});
test('worker writes started/completed events with usage and no message content',async()=>{
 const events=[];
 const organization={userId:actor.id,name:actor.name,jobPosition:null,unit:null,sector:null,isSectorLeader:false,isUnitManager:false,sectorLeaders:[],unitManagers:[],sectorLeadersTotal:0,unitManagersTotal:0};
 const runtime=new AgentRuntime({run:async()=>({text:'Resultado',model:'test',inputTokens:10,outputTokens:2})},{
  profile:async()=>actor,conversations:{prepare:async()=>{events.push([actor,'sophia.started']);return {actor,organization,context:{summary:'',summarizedThroughTurn:0,messages:[]}};},finish:async(_a,_i,result)=>{events.push([actor,'sophia.completed']);return result;},fail:async()=>{},search:async()=>[],saveSummary:async()=>{}},
 });
 await runtime.run({actorId:actor.id,authId:actor.authId,input:input(),fingerprint:'test'});
 assert.deepEqual(events.map(event=>event[1]),['sophia.started','sophia.completed']);
 let query,args;await new Audit({query:async(q,a)=>{query=q;args=a;}}).event(actor,'sophia.completed',randomUUID());
 // Model and tokens are use (ai.usage), not audit: the event notes stay empty.
 assert.equal(args[3],'');assert.match(query,/INSERT INTO audit.events/);
});
// Both prompt layouts: 'cached' (default) takes the request of a delegation as a JSON string and appends the turn data and
// the corrections at the end of the input; 'current' takes the request as an object.
const asRequest=(layout,value)=>layout==='cached'?JSON.stringify(value):value;
const inputText=call=>call.input.map(item=>typeof item.content==='string'?item.content:JSON.stringify(item.content)).join('\n');
for(const layout of ['current','cached'])test(`direct storage by voice or chat delivers the original batch with the document model unavailable (${layout})`,async()=>{
 for(const purpose of ['voice',undefined]){
  const client={id:randomUUID(),name:'Cliente de Teste',document:'12345678900'};
  const request={...input(),message:'Guarde como estão na pasta de Cliente de Teste.',purpose,documentAction:'store',documentIds:[randomUUID(),randomUUID()]};
  const contents=[Buffer.from('%PDF-1.7\nDocumento fictício'),Buffer.from('Imagem fictícia')];
  const attachments=new Map(request.documentIds.map((id,index)=>{
   const name=['Relatório.pdf','Foto.jpg'][index];
   return [id,{id,name,byte_size:contents[index].length,owner_id:actor.id,conversation_id:request.conversationId,retention:'chat',
    original_key:id,mime_type:['application/pdf','image/jpeg'][index],processing_state:'stored',coverage:'pending'}];
  }));
  const saved=new Map(),discarded=[],stages=[];
  const database={query:async(sql,args)=>{
   if(sql.includes('documents.message_documents')){
    assert.deepEqual(args,[request.conversationId,actor.id,request.documentIds]);
    return {rows:[...attachments.values()]};
   }
   if(sql.includes('SELECT * FROM documents.document_overview'))return {rows:[attachments.get(args[0])]};
   if(sql.includes('find_clients_by_name'))return {rows:[{data:[client]}]};
   if(sql.includes('find_client_by_document')){assert.equal(args[2],client.document);return {rows:[{data:client}]};}
   if(sql.includes('plan_client_document')){
    assert.equal(args[2],client.id);
    const id=randomUUID();
    return {rows:[{data:{id,name:args[5]+'.'+args[6],title:args[5],key:id}}]};
   }
   if(sql.includes('save_client_document')){
    const [, ,id,clientId,category,,,name,key,mimeType,size,sha256]=args;
    assert.equal(clientId,client.id);
    assert.equal(id,key);
    saved.set(name,{category,mimeType,size,sha256,bytes:saved.get(key)});
    saved.delete(key);
    return {rows:[{data:{id,name}}]};
   }
   assert.fail('unexpected database query: '+sql);
  }};
  const archive=new DocumentArchive(database,{}, {},{
   size:async id=>attachments.get(id).byte_size,
   stream:async id=>(async function*(){yield contents[request.documentIds.indexOf(id)];})(),
   remove:async id=>discarded.push(id),
  });
  const folders=new ClientDocuments(database,{putStream:async (key,stream)=>{
   const blocks=[];for await(const chunk of stream)blocks.push(chunk);
   const bytes=Buffer.concat(blocks);
   saved.set(key,bytes);
   return {id:key,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
  }});
  let calls=0;
  const provider={respond:async call=>{
   assert.equal(call.schemaName,'sophia_response');
   const first=++calls===1;
   const files=request.documentIds.map((documentId,index)=>({documentId,title:['Relatório','Foto'][index],category:'personal'}));
   if(!first)for(const file of files)assert.match(JSON.stringify(call.input),new RegExp(file.title));
   return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify({kind:first?'delegate':'reply',
    text:first?'':'Guardei os dois arquivos na pasta do cliente.',sourceIds:[],handoff:null,
    ...(purpose?{requestFiles:null,endConversation:false}:{}),
    delegations:first?[{specialistId:'client_folder_save',request:asRequest(layout,{client:client.name,cpf:null,files})}]:[]})};
  }};
  const organization={userId:actor.id,name:actor.name,jobPosition:null,unit:null,sector:null,isSectorLeader:false,isUnitManager:false,sectorLeaders:[],unitManagers:[],sectorLeadersTotal:0,unitManagersTotal:0};
  let finished;
  const runtime=new AgentRuntime(sophiaFlow(provider,{layout}),{
   profile:async()=>actor,documents:archive,clientDocuments:folders,
   documentWindow:async()=>{throw new ServiceError('document_model_unavailable',503);},
   conversations:{prepare:async()=>({actor,organization,context:{summary:'',summarizedThroughTurn:0,messages:[]}}),
    finish:async(_actor,_input,result)=>{finished=result;}},
  },undefined,provider);
  const result=await runtime.run({actorId:actor.id,authId:actor.authId,input:request,fingerprint:'test',
   ...(purpose?{}:{background:true,visualAttachments:true})},async stage=>{stages.push(stage);});
  assert.equal(result,finished);
  assert.equal(calls,2);
  assert.deepEqual([...saved.values()].map(row=>row.bytes),contents);
  assert.deepEqual([...saved.values()].map(row=>row.mimeType),['application/pdf','image/jpeg']);
  assert.deepEqual(discarded,request.documentIds);
  assert.ok(stages.some(stage=>stage.activity==='client_folder_save'));
  assert.ok(!stages.some(stage=>stage.stage==='reading_document'||stage.stage==='opening_document'));
 }
});
test('Supabase authentication is checked remotely, never a decoded JWT alone',async()=>{
 const original=globalThis.fetch;
 let queried=false;
 try{
  globalThis.fetch=async()=>new Response('{}',{status:401});
  const identity=new Identity({SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'},{query:async()=>{queried=true;return {rows:[]};}});
  await assert.rejects(identity.authenticate('Bearer sufficiently-long-test-token'),/unauthorized/);
  assert.equal(queried,false);
 }finally{globalThis.fetch=original;}
});
test('context rejects excessive accumulated history and an assistant-only last turn',()=>{
 assert.equal(RunInputSchema.safeParse({...input(),messages:Array.from({length:5},()=>({role:'user',text:'a'.repeat(12000)}))}).success,false);
 assert.equal(RunInputSchema.safeParse({...input(),messages:[{role:'assistant',text:'a'}]}).success,false);
});

test('HTTP rate limits are per user, including users behind the same office IP',async()=>{
 const second={...actor,id:randomUUID(),authId:randomUUID()};
 const app=await createApp(services({authenticate:async header=>header==='Bearer second-user-test-session'?second:actor}));
 try{
  for(let i=0;i<20;i++)assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:input()})).statusCode,202);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:input()})).statusCode,429);
  assert.equal((await app.inject({method:'POST',url:'/v1/sophia/runs',headers:{authorization:'Bearer second-user-test-session'},payload:input()})).statusCode,202);
 }finally{await app.close();}
});

test('API e worker abrem as sessões aquecidas na largada e param a verificação ao encerrar',async()=>{
 const {keepDatabaseWarm}=await import('../dist/database.js');
 const options=databaseOptions({SUPABASE_DATABASE_CONNECTION_STRING:'postgresql://user:password@localhost/db'});
 assert.equal(options.min,1);assert.equal(options.max,4);assert.equal(options.keepAlive,true);
 let queries=0,ended=false;
 const pool={ending:false,query:async sql=>{assert.equal(sql,'SELECT 1');queries++;},end:async()=>{ended=true;}};
 keepDatabaseWarm(pool);
 await new Promise(done=>setImmediate(done));
 assert.equal(queries,options.min);
 await pool.end();
 assert.equal(ended,true);
});
test('every failed request goes to audit with route, status, code and what the outside service answered, never the address or the error message',async()=>{
 const failures=[];
 const pods={stateOf:async()=>{throw new ServiceError('provider_unavailable',502,'RunPod respondeu 400: stopAt is required');},startByHand:async()=>{},stopByHand:async()=>{}};
 const app=await createApp(services({pods,requestFailed:async failure=>{failures.push(failure);},runs:{submit:async()=>{throw new Error('postgres://admin:DO_NOT_RETURN@host/database');},get:async()=>{}}}));
 try {
  const id=randomUUID();
  const response=await app.inject({method:'GET',url:`/v1/runpod/pods/${id}`,headers});
  assert.equal(response.statusCode,502);assert.equal(response.body.includes('stopAt'),false);
  await app.inject({method:'POST',url:'/v1/sophia/runs',headers,payload:input()});
  assert.equal(failures.length,2);
  assert.deepEqual({...failures[0],requestId:undefined},{requestId:undefined,actorId:actor.id,method:'GET',route:'/v1/runpod/pods/:id',status:502,code:'provider_unavailable',detail:'RunPod respondeu 400: stopAt is required',cause:null});
  assert.equal(JSON.stringify(failures).includes(id),false);
  assert.equal(failures[1].code,'unavailable');assert.equal(failures[1].cause.startsWith('Error'),true);
  // The record cleans the cause: the address with the password never reaches the audit.
  assert.equal(JSON.stringify(failureItem({origin:'request',where:'POST /v1/sophia/runs',code:failures[1].code,detail:failures[1].cause})).includes('DO_NOT_RETURN'),false);
 }finally{await app.close();}
});

test('Twilio webhook is public, needs the signature and passes the exact public URL and form pairs to the database',async()=>{
 const {executionSettings}=await import('../dist/settings.js');
 const twilio=executionSettings.integrations.twilio;
 const calls=[];let base=null;
 const app=await createApp(services({twilioWebhook:async(path,signature,pairs)=>{
  if(!base)return 'not_configured';
  calls.push({url:base+path,signature,pairs});return signature==='good'?'accepted':'invalid_signature';}}));
 const form={'content-type':'application/x-www-form-urlencoded'};
 const payload='MessageSid=SM123&Body=Ol%C3%A1+mundo&SmsStatus=received';
 try{
  base=null;
  assert.equal((await app.inject({method:'POST',url:twilio.webhookPath,headers:{...form,'x-twilio-signature':'good'},payload})).statusCode,503);
  base='https://edict.example.app';
  assert.equal((await app.inject({method:'POST',url:twilio.webhookPath,headers:form,payload})).statusCode,403);
  assert.equal((await app.inject({method:'POST',url:twilio.webhookPath,headers:{...form,'x-twilio-signature':'bad'},payload})).statusCode,403);
  const accepted=await app.inject({method:'POST',url:twilio.webhookPath+'?message=abc',headers:{...form,'x-twilio-signature':'good'},payload});
  assert.equal(accepted.statusCode,200);
  assert.match(accepted.headers['content-type'],/text\/xml/);
  assert.deepEqual(calls.at(-1),{url:'https://edict.example.app/v1/twilio/webhook?message=abc',signature:'good',
   pairs:[['MessageSid','SM123'],['Body','Olá mundo'],['SmsStatus','received']]});
  assert.equal((await app.inject({method:'POST',url:twilio.webhookPath,headers:{...form,'x-twilio-signature':'good'},payload:'a='+'x'.repeat(70*1024)})).statusCode,413);
 }finally{await app.close();}
});

test('tokens are verified with the Supabase public keys, without calling Auth; unknown keys fall back to Auth',async()=>{
 const {generateKeyPair,exportJWK,SignJWT}=await import('jose');
 const {privateKey,publicKey}=await generateKeyPair('ES256');
 const jwk={...await exportJWK(publicKey),kid:'test-key',alg:'ES256',use:'sig'};
 const base='https://project.supabase.co',sub='0f9e5c3a-1b2d-4c5e-8f70-1a2b3c4d5e6f';
 const sign=(claims={},alg='ES256',key=privateKey)=>new SignJWT({role:'authenticated',...claims}).setProtectedHeader({alg,kid:'test-key'})
  .setSubject(sub).setIssuer(base+'/auth/v1').setAudience('authenticated').setIssuedAt().setExpirationTime(claims.exp??'1h').sign(key);
 const calls=[];const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  calls.push(String(url));
  if(String(url).endsWith('/auth/v1/.well-known/jwks.json'))return new Response(JSON.stringify({keys:[jwk]}),{headers:{'content-type':'application/json'}});
  if(String(url).endsWith('/auth/v1/user'))return new Response(JSON.stringify({id:sub}),{headers:{'content-type':'application/json'}});
  return original(url,init);
 };
 try{
  const resolved=[];
  const identity=new Identity({SUPABASE_URL:base,SUPABASE_PUBLISHABLE_KEY:'publishable'},{query:async(_sql,[id])=>{resolved.push(id);return {rows:[{actor:{id:randomUUID(),authId:id}}]};}});
  const actor=await identity.authenticate('Bearer '+await sign());
  assert.equal(actor.authId,sub);
  assert.equal(calls.filter(url=>url.endsWith('/auth/v1/user')).length,0);
  await assert.rejects(identity.authenticate('Bearer '+await sign({exp:Math.floor(Date.now()/1000)-60})),{code:'unauthorized'});
  const {privateKey:other}=await generateKeyPair('ES256');
  await assert.rejects(identity.authenticate('Bearer '+await sign({},'ES256',other)),{code:'unauthorized'});
  assert.equal(calls.filter(url=>url.endsWith('/auth/v1/user')).length,0);
  // Token assinado com o segredo antigo (HS256): a conferência volta a ser feita pelo Auth.
  const legacy=await new SignJWT({role:'authenticated'}).setProtectedHeader({alg:'HS256'}).setSubject(sub).setExpirationTime('1h').sign(new TextEncoder().encode('x'.repeat(32)));
  assert.equal((await identity.authenticate('Bearer '+legacy)).authId,sub);
  assert.equal(calls.filter(url=>url.endsWith('/auth/v1/user')).length,1);
  assert.deepEqual(resolved,[sub,sub]);
 }finally{globalThis.fetch=original;}
});
