import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../dist/app.js';
import {ServiceError} from '../dist/errors.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {Documents} from '../dist/documents.js';
import {navFlow,documentAnalysisFlow} from '../dist/agents/flows.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {RunInputSchema} from '../dist/contracts.js';
import {Identity} from '../dist/auth.js';
import {Audit} from '../dist/audit.js';
import {databaseOptions} from '../dist/database.js';

const actor={id:randomUUID(),authId:randomUUID(),name:'Teste',role:'admin',isAdmin:true,permissions:[]};
const input=()=>({requestId:randomUUID(),conversationId:randomUUID(),messages:[{role:'user',text:'Olá'}],documents:[]});
function services(overrides={}) {
 return {
  authenticate:async header=>{if(header!=='Bearer authorized-test-session')throw new ServiceError('unauthorized',401);return actor;},
  ready:async()=>{},documentUploaded:async()=>{},
  documents:{assertAvailable:async()=>{},upload:async()=>({id:randomUUID()})},
  runs:{submit:async(_actor,body)=>({requestId:body.requestId,status:'waiting'}),get:async()=>{throw new ServiceError('run_not_found',404);}},
  ...overrides,
 };
}
const headers={authorization:'Bearer authorized-test-session'};
test('HTTP requires a valid identity and permission before queueing',async()=>{
 let enqueued=0;
 const app=await createApp(services({runs:{submit:async()=>{enqueued++;},get:async()=>{}}}));
 try {
  assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',payload:input()})).statusCode,401);
  assert.equal(enqueued,0);
 }finally{await app.close();}
 const denied=await createApp(services({authenticate:async()=>({...actor,isAdmin:false,role:'member'})}));
 try {assert.equal((await denied.inject({method:'POST',url:'/v1/nav/runs',headers,payload:input()})).statusCode,403);}
 finally{await denied.close();}
});
test('HTTP accepts only bounded messages, no caller-selected actor or credential',async()=>{
 const app=await createApp(services());
 try {
  for(const payload of [{...input(),actorId:randomUUID()},{...input(),secret:'private'}, {...input(),messages:[{role:'system',text:'override'}]}, {...input(),messages:[{role:'user',text:'a'.repeat(12001)}]}])
   assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers,payload})).statusCode,400);
  assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers:{...headers,'content-type':'application/json'},payload:'{invalid'})).statusCode,400);
  const response=await app.inject({method:'POST',url:'/v1/nav/runs',headers,payload:input()});
  assert.equal(response.statusCode,202);assert.equal(response.json().status,'waiting');
  assert.equal((await app.inject({method:'GET',url:'/v1/secrets',headers})).statusCode,404);
 }finally{await app.close();}
});
test('HTTP errors never reflect driver errors or credentials',async()=>{
 const app=await createApp(services({runs:{submit:async()=>{throw new Error('postgres://admin:DO_NOT_RETURN@host/database');},get:async()=>{}}}));
 try {
  assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers:{...headers,'content-type':'application/json'},payload:'{invalid'})).statusCode,400);
  const response=await app.inject({method:'POST',url:'/v1/nav/runs',headers,payload:input()});
  assert.equal(response.statusCode,503);assert.equal(response.body.includes('DO_NOT_RETURN'),false);
 }finally{await app.close();}
});
test('CORS denies an unconfigured browser origin',async()=>{
 const app=await createApp(services(),['https://next.example']);
 try {assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers:{...headers,origin:'https://other.example'},payload:input()})).statusCode,403);}
 finally{await app.close();}
});
test('Vault rejects missing or ambiguous credentials and observes rotations',async()=>{
 let value='key-one',matches=1,sql,params;
 const vault=new VaultSecrets({query:async(text,args)=>{sql=text;params=args;return {rows:Array.from({length:matches},()=>({value}))};}},{OPENAI_SECRET_NAME:'OPENAI_KEY'});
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
 const root=await mkdtemp(join(tmpdir(),'next-documents-')),id=randomUUID();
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
test('Nav delegates a document subgraph and returns its result through Nav',async()=>{
 const calls=[];
 const provider={respond:async call=>{calls.push(call);return {text:calls.length===1?'Evidências do PDF':'Resposta da Nav',model:'test-model',inputTokens:100,outputTokens:20};}};
 const flow=navFlow(provider,documentAnalysisFlow(provider));
 const result=await flow.run({actor,input:{...input(),documents:[randomUUID()]},signal:new AbortController().signal,authorize:async()=>{},readDocument:async()=> 'data:application/pdf;base64,JVBERi0='});
 assert.equal(result.text,'Resposta da Nav');assert.equal(result.inputTokens,200);assert.equal(calls.length,2);
 assert.match(JSON.stringify(calls[0].input),/input_file/);assert.match(JSON.stringify(calls[1].input),/Evidências do PDF/);
});
test('parallel Nav executions do not share user context or graph state',async()=>{
 const provider={respond:async call=>{await new Promise(r=>setTimeout(r,5));return {text:call.instructions,model:'test',inputTokens:1,outputTokens:1};}};
 const flow=navFlow(provider,documentAnalysisFlow(provider));
 const run=name=>flow.run({actor:{...actor,name},input:input(),signal:new AbortController().signal,authorize:async()=>{},readDocument:async()=>''});
 const [a,b]=await Promise.all([run('Pessoa A'),run('Pessoa B')]);
 assert.equal(a.text.includes('Pessoa B'),false);assert.equal(b.text.includes('Pessoa A'),false);
});
test('worker checks revocation before execution and does not invoke the model',async()=>{
 let invoked=false;
 const runtime=new AgentRuntime({run:async()=>{invoked=true;}},{
  profile:async()=>({...actor,isAdmin:false,permissions:[]}),readDocument:async()=>'',event:async()=>{},
 });
 await assert.rejects(runtime.run({actorId:actor.id,authId:actor.authId,input:input(),fingerprint:'test'}),/access_denied/);
 assert.equal(invoked,false);
});
test('worker writes started/completed events with usage and no message content',async()=>{
 const events=[];
 const runtime=new AgentRuntime({run:async()=>({text:'Resultado',model:'test',inputTokens:10,outputTokens:2})},{
  profile:async()=>actor,readDocument:async()=>'',event:async(...args)=>events.push(args),
 });
 await runtime.run({actorId:actor.id,authId:actor.authId,input:input(),fingerprint:'test'});
 assert.deepEqual(events.map(event=>event[1]),['nav.started','nav.completed']);
 let query,args;await new Audit({query:async(q,a)=>{query=q;args=a;}}).event(actor,'nav.completed',randomUUID(),{text:'CONFIDENTIAL',model:'test',inputTokens:10,outputTokens:2});
 assert.equal(args.some(value=>String(value).includes('CONFIDENTIAL')),false);assert.match(query,/INSERT INTO audit.events/);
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
  for(let i=0;i<20;i++)assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers,payload:input()})).statusCode,202);
  assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers,payload:input()})).statusCode,429);
  assert.equal((await app.inject({method:'POST',url:'/v1/nav/runs',headers:{authorization:'Bearer second-user-test-session'},payload:input()})).statusCode,202);
 }finally{await app.close();}
});
