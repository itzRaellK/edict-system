import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../dist/app.js';
import {clientKey} from '../dist/integrations/backblaze.js';
import {Pleadings,assertBase} from '../dist/pleadings/service.js';
import {readFile} from 'node:fs/promises';

const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),actor={id:id(1),authId:id(2),name:'Pessoa',role:'member'};
/** A database that answers by the text of the query and keeps what was asked. */
const database=answers=>{const asked=[];return {asked,connect:async()=>({release(){},query:async(sql,params)=>{asked.push({sql,params});
  if(/current_actor_id/.test(sql))return {rows:[{allowed:true}],rowCount:1};
  const found=answers.find(([pattern])=>pattern.test(sql)),rows=found?(typeof found[1]==='function'?found[1](params):found[1]):[];return {rows,rowCount:rows.length};}})};};
const service=(answers,more={})=>{const db=database(answers);return {db,pleadings:new Pleadings({database:db,storage:{},archive:{},provider:{},clientDocuments:{},...more})};};
const ready=[[/FROM pleadings.pleadings WHERE id/,[{type_id:id(3),concluded:false}]],[/FROM pleadings.pleading_bases/,[{id:id(4)}]]];

test('a run is queued once, with the base of the type',async()=>{
  const tasks=[],{pleadings,db}=service(ready,{dispatch:async task=>{tasks.push(task);}});
  await pleadings.generate(actor,id(5));
  const insert=db.asked.find(item=>/INSERT INTO pleadings.generations/.test(item.sql));
  assert.deepEqual(insert.params.slice(1),[id(5),'creation',id(4),null]);assert.equal(tasks[0].generationId,insert.params[0]);assert.equal(tasks[0].actorId,actor.id);
});
test('a running, concluded or baseless pleading is refused, and a queue failure frees the place',async()=>{
  await assert.rejects(service([...ready,[/^SELECT 1 FROM pleadings.generations/,[{}]]]).pleadings.generate(actor,id(5)),{code:'pleading_running'});
  await assert.rejects(service([[/FROM pleadings.pleadings WHERE id/,[{type_id:id(3),concluded:true}]]]).pleadings.generate(actor,id(5)),{code:'pleading_concluded'});
  await assert.rejects(service([ready[0]]).pleadings.generate(actor,id(5)),{code:'pleading_base_missing'});
  const {pleadings,db}=service(ready,{dispatch:async()=>{throw new Error('redis');}});
  await assert.rejects(pleadings.generate(actor,id(5)),{code:'queue_busy'});
  assert.ok(db.asked.some(item=>/state='failed'/.test(item.sql)&&item.params?.[1]==='queue_busy'));
});
test('a job already taken does nothing',async()=>{
  const {pleadings,db}=service([]);await pleadings.run({generationId:id(6),pleadingId:id(5),actorId:actor.id,authId:actor.authId});
  assert.equal(db.asked.filter(item=>/INSERT/.test(item.sql)).length,0);
});
test('an edited file becomes a new version only over the version it came from',async()=>{
  const put=[],storage={put:async(key,bytes)=>{put.push(key);return {id:'f',bytes:bytes.length};},removeClientObject:async()=>{}};
  const current=[[/FROM pleadings.pleadings_overview/,[{client_id:id(7),number:2,concluded:false}]]],file=async function*(){yield Buffer.from('PK\u0003\u0004');};
  const {pleadings,db}=service(current,{storage});await pleadings.saveDraft(actor,id(5),2,file());
  assert.ok(clientKey(put[0]));assert.equal(db.asked.find(item=>/INSERT INTO pleadings.drafts/.test(item.sql)).params[2],3);
  await assert.rejects(service(current,{storage}).pleadings.saveDraft(actor,id(5),1,file()),{code:'pleading_draft_changed'});
  await assert.rejects(service(current,{storage}).pleadings.saveDraft(actor,id(5),2,async function*(){yield Buffer.from('texto');}()),{code:'pleading_file_invalid'});
});
test('a base without markers is refused',async()=>{
  await assertBase(await readFile(new URL('../../docs/pleadings/peticao-inicial/base.docx',import.meta.url)));
  await assert.rejects(assertBase(Buffer.from('x')),{code:'pleading_base_invalid'});
});
test('the routes check their input and answer only a signed-in person',async()=>{
  const calls=[],pleadings=new Proxy({},{get:(_,name)=>async(...args)=>{calls.push([name,...args.slice(1)]);return {ok:true};}});
  const app=await createApp({authenticate:async header=>{if(!header)throw Object.assign(new Error(),{});return actor;},pleadings,runs:{},conversations:{},documents:{},ready:async()=>{},documentUploaded:async()=>{}});
  const call=(method,url,payload,headers={authorization:'x'})=>app.inject({method,url,payload,headers});
  assert.equal((await call('GET','/v1/pleadings')).statusCode,200);assert.notEqual((await call('GET','/v1/pleadings',undefined,{})).statusCode,200);
  assert.equal((await call('POST','/v1/pleadings',{id:id(1)})).statusCode,400);
  assert.equal((await call('POST','/v1/pleadings',{id:id(1),caseId:id(2),typeId:id(3),responsibleId:null,instructions:null})).statusCode,201);
  assert.equal((await call('POST',`/v1/pleadings/${id(1)}/generate`)).statusCode,204);assert.equal((await call('POST','/v1/pleadings/x/generate')).statusCode,400);
  assert.equal((await call('POST',`/v1/pleadings/pending/${id(1)}`,{resolved:true})).statusCode,204);
  assert.deepEqual(calls.map(item=>item[0]),['list','create','generate','resolve']);await app.close();
});
test('a task puts its pleading in the queue once, to write or to correct',async()=>{
  const row=more=>[/FROM tasks.tasks t JOIN/,[{case_id:id(10),description:'Destacar a renda',responsible:id(11),pleading_id:null,type_id:id(3),action:'creation',...more}]];
  const run=async(answers)=>{const tasks=[],made=service(answers,{dispatch:async task=>{tasks.push(task);}});return {...made,tasks,result:await made.pleadings.fromTask(actor,id(9))};};
  const written=await run([row(),...ready]),insert=written.db.asked.find(item=>/INSERT INTO pleadings.pleadings/.test(item.sql));
  assert.deepEqual(insert.params.slice(1),[id(10),id(3),id(11),'Destacar a renda']);assert.deepEqual(written.db.asked.find(item=>/UPDATE tasks.tasks/.test(item.sql)).params,[id(9),insert.params[0]]);
  assert.equal(written.tasks.length,1);assert.equal('taskId' in written.tasks[0],false);assert.equal(written.result.id,insert.params[0]);
  const corrected=await run([row({action:'correction'}),[/situation='reviewing'/,[{id:id(5)}]],[/FROM pleadings.drafts WHERE pleading_id/,[{id:id(12)}]],...ready]);
  assert.deepEqual(corrected.db.asked.find(item=>/INSERT INTO pleadings.generations/.test(item.sql)).params.slice(1),[id(5),'correction',id(4),id(12)]);assert.equal(corrected.tasks[0].taskId,id(9));
  assert.equal((await run([row({pleading_id:id(5)}),...ready])).tasks.length,0);
  await assert.rejects(run([row({action:'correction'}),...ready]),{code:'pleading_nothing_to_correct'});await assert.rejects(run([row({action:null}),...ready]),{code:'invalid_request'});await assert.rejects(run([]),{code:'task_not_found'});
});
