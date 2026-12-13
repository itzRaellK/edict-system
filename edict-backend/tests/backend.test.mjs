import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../dist/app.js';
import {ServiceError,documentRunNotice,publicError} from '../dist/errors.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {Documents} from '../dist/documents.js';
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
 let query,args;await new Audit({query:async(q,a)=>{query=q;args=a;}}).event(actor,'sophia.completed',randomUUID(),{text:'CONFIDENTIAL',model:'test',inputTokens:10,outputTokens:2});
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
