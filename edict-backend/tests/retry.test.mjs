import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const {withRetry,transientDatabaseError}=await import('../dist/retry.js');
const {Conversations}=await import('../dist/conversations.js');

const dropped=()=>Object.assign(new Error('Connection terminated unexpectedly'),{});
const refused=()=>Object.assign(new Error('run_not_pending'),{code:'P0001'});

test('passing database failures are tried again with backoff; refusals are not',async()=>{
  assert.equal(transientDatabaseError({code:'57014'}),true);assert.equal(transientDatabaseError({code:'08006'}),true);
  assert.equal(transientDatabaseError(dropped()),true);assert.equal(transientDatabaseError({code:'42501'}),false);assert.equal(transientDatabaseError(refused()),false);
  let calls=0;
  assert.equal(await withRetry(async()=>{if(++calls<3)throw {code:'40001'};return 'ok';},{delays:[1,1,1]}),'ok');assert.equal(calls,3);
  calls=0;await assert.rejects(withRetry(async()=>{calls++;throw {code:'42501'};},{delays:[1,1,1]}));assert.equal(calls,1);
  calls=0;await assert.rejects(withRetry(async()=>{calls++;throw {code:'57014'};},{delays:[1,1]}));assert.equal(calls,3);
});

const actor={id:randomUUID(),authId:randomUUID()},input={requestId:randomUUID(),conversationId:randomUUID(),message:'oi'};
const result={text:'Olá!',model:'m',inputTokens:1,outputTokens:1,usage:[],reply:{version:1,conversationId:input.conversationId,requestId:input.requestId,kind:'reply',text:'Olá!',sources:[],handoff:null}};

test('opening a request survives a dropped session',async()=>{
  let calls=0;
  const db={query:async sql=>{if(!sql.includes('prepare_run'))throw new Error('unexpected');if(++calls===1)throw dropped();
    return {rows:[{data:{actor:{...actor,name:'x'},context:{summary:'',summarizedThroughTurn:0,messages:[]},organization:{}}}]};}};
  await new Conversations(db).prepare({actorId:actor.id,authId:actor.authId,input}).catch(error=>{if(error.code!=='unavailable'&&!/organization/i.test(String(error)))throw error;});
  assert.equal(calls,2);
});

test('a finish repeated after a lost answer recognises its own reply, and refuses a different one',async()=>{
  const conversations=stored=>{let finishes=0;return {db:{query:async sql=>{
    if(sql.includes('finish_run')){if(++finishes===1)throw dropped();throw refused();}
    if(sql.includes('get_run_result'))return {rows:[{data:{result:stored,activeUntil:null}}]};
    throw new Error('unexpected');}},get finishes(){return finishes;}};};
  const same=conversations({text:'Olá!',reply:result.reply});
  assert.equal((await new Conversations(same.db).finish(actor,input,result)).text,'Olá!');assert.equal(same.finishes,2);
  const other=conversations({text:'Outra resposta',reply:result.reply});
  await assert.rejects(new Conversations(other.db).finish(actor,input,result),/run_not_pending/);
  // Without a repetition, run_not_pending is the usual refusal (late finish), not a success.
  const late={query:async sql=>{if(sql.includes('finish_run'))throw refused();throw new Error('unexpected');}};
  await assert.rejects(new Conversations(late).finish(actor,input,result),/run_not_pending/);
});
