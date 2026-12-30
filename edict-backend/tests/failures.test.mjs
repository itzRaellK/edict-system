import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {failureItem,recordFailures,describeError,scrubFailureText,normalizeCorrelation} from '../dist/failures.js';
import {ServiceError} from '../dist/errors.js';
import {createApp,correlationId} from '../dist/app.js';

test('global failure record: one cleaned item per failure, grouped by origin, client, where and code', () => {
  const item=failureItem({origin:'client',client:'desktop',where:'ponte · runpod:start',code:'unavailable',correlationId:'4bf92f3577b34da6a3ce929d0e0e4736',
    exceptionType:'TypeError',exceptionMessage:'falhou para 529.982.247-25 em pessoa@exemplo.com',exceptionStacktrace:'at load (C:\\Users\\usuario1\\app\\main.js:10:5)',
    detail:'GET postgres://admin:SECRET@host/db'});
  assert.deepEqual({origin:item.origin,client:item.client,place:item.place,code:item.code,actorId:item.actorId,type:item.exceptionType},
    {origin:'client',client:'desktop',place:'ponte · runpod:start',code:'unavailable',actorId:null,type:'TypeError'});
  const text=JSON.stringify(item);
  for(const secret of ['SECRET','529','exemplo.com','usuario1'])assert.equal(text.includes(secret),false,secret);
  assert.equal(failureItem({origin:'job',where:'x',code:'Bad Code'}).code,'other');
  assert.equal(failureItem({origin:'job',where:'x',code:'abc',client:'web'}).client,null);
  assert.equal(scrubFailureText('mail pessoa@exemplo.com.br'),'mail [e-mail]');
  // Routes stay; local file paths (drive letter, or a file with an extension) become the file name.
  assert.equal(scrubFailureText('GET /v1/runpod/pods/:id → 401'),'GET /v1/runpod/pods/:id → 401');
  assert.equal(scrubFailureText('at load (/app/dist/integrations/runpod.js:10:5)'),'at load (runpod.js:10:5)');
  assert.equal(scrubFailureText('em C:\\Users\\usuario1\\edict'),'em edict');
  assert.deepEqual(describeError(new ServiceError('gpu_unavailable',409,'RunPod respondeu 400')),{code:'gpu_unavailable',detail:'RunPod respondeu 400',exceptionType:'ServiceError',exceptionMessage:null,exceptionStacktrace:null});
  assert.equal(describeError(new TypeError('x is undefined')).exceptionType,'TypeError');
});

test('global failure record: one call to failures.record_many per 100 failures, and a refused write never throws', async () => {
  const calls=[];
  await recordFailures({async query(sql,params){calls.push({sql,items:JSON.parse(params[0])});}},Array.from({length:150},(_,index)=>({origin:'job',where:'w'+index,code:'x_y'})));
  assert.equal(calls.length,2);assert.match(calls[0].sql,/failures\.record_many/);assert.equal(calls[0].items.length,100);assert.equal(calls[1].items.length,50);
  await recordFailures({async query(){throw Object.assign(new Error('denied'),{code:'42501'});}},[{origin:'job',where:'a',code:'x_y'}]);
});

test('client failures reach the record with or without a session, validated and bounded', async () => {
  const received=[];
  const actor={id:randomUUID(),authId:randomUUID()};
  const app=await createApp({authenticate:async header=>{if(header!=='Bearer ok')throw new ServiceError('unauthorized',401);return actor;},ready:async()=>{},documentUploaded:async()=>{},
    conversations:{},documents:{},runs:{},desktopFailure:async(actorId,failure)=>{received.push({actorId,failure});}});
  try{
    const body={where:'bridge',place:'runpod:start',code:'unavailable',client:'desktop',appVersion:'0.1.0'};
    assert.equal((await app.inject({method:'POST',url:'/v1/failures',payload:body})).statusCode,204);
    assert.equal((await app.inject({method:'POST',url:'/v1/failures',headers:{authorization:'Bearer expired'},payload:body})).statusCode,204);
    assert.equal((await app.inject({method:'POST',url:'/v1/failures',headers:{authorization:'Bearer ok'},payload:body})).statusCode,204);
    assert.deepEqual(received.map(item=>item.actorId),[null,null,actor.id]);
    assert.equal((await app.inject({method:'POST',url:'/v1/failures',payload:{...body,extra:'x'}})).statusCode,400);
    assert.equal((await app.inject({method:'POST',url:'/v1/failures',payload:{...body,client:'tv'}})).statusCode,400);
  }finally{await app.close();}
});

test('correlation: the trace id of the client traceparent is the id of the request, end to end, in one shape', async () => {
  assert.equal(correlationId('00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'),'4bf92f3577b34da6a3ce929d0e0e4736');
  for(const invalid of [undefined,'nope','00-00000000000000000000000000000000-00f067aa0ba902b7-01'])assert.match(correlationId(invalid),/^[0-9a-f]{32}$/);
  assert.equal(normalizeCorrelation('4BF92F35-77B3-4DA6-A3CE-929D0E0E4736'),'4bf92f3577b34da6a3ce929d0e0e4736');
  const app=await createApp({authenticate:async()=>{throw new ServiceError('unauthorized',401);},ready:async()=>{},documentUploaded:async()=>{},conversations:{},documents:{},runs:{}});
  try{
    const response=await app.inject({method:'GET',url:'/v1/sophia/conversations',headers:{traceparent:'00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'}});
    assert.equal(response.headers['x-correlation-id'],'4bf92f3577b34da6a3ce929d0e0e4736');
    assert.equal(response.json().requestId,'4bf92f3577b34da6a3ce929d0e0e4736');
  }finally{await app.close();}
});
