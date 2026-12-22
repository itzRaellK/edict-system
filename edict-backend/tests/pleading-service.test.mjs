import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../dist/app.js';
import {Pleadings,assertBase} from '../dist/pleadings/service.js';
import {PleadingFiles} from '../dist/pleadings/files.js';
import {mkdtemp,readFile,readdir,rm,utimes} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),actor={id:id(1),authId:id(2),name:'Pessoa',role:'member'};
/** A database that answers by the text of the query and keeps what was asked. */
const database=answers=>{const asked=[];return {asked,connect:async()=>({release(){},query:async(sql,params)=>{asked.push({sql,params});
  if(/current_actor_id/.test(sql))return {rows:[{allowed:true}],rowCount:1};
  const found=answers.find(([pattern])=>pattern.test(sql)),rows=found?(typeof found[1]==='function'?found[1](params):found[1]):[];return {rows,rowCount:rows.length};}})};};
const service=(answers,more={})=>{const db=database(answers);return {db,pleadings:new Pleadings({database:db,storage:{},files:{remove:async()=>{}},archive:{},provider:{},clientDocuments:{},...more})};};
const ready=[[/FROM pleadings.pleadings WHERE id/,[{type_id:id(3),concluded:false}]],[/FROM pleadings.pleading_bases/,[{id:id(4)}]]];

test('a run is queued once, with the base of the type',async()=>{
  const tasks=[],{pleadings,db}=service(ready,{dispatch:async task=>{tasks.push(task);}});
  await pleadings.generate(actor,id(5));
  const insert=db.asked.find(item=>/INSERT INTO pleadings.generations/.test(item.sql));
  assert.deepEqual(insert.params.slice(1),[id(5),'creation',id(4),null,null,null,actor.id]);assert.equal(tasks[0].generationId,insert.params[0]);assert.equal(tasks[0].actorId,actor.id);
});
test('a correction asked directly keeps its guidance and the conversation that asked, on the run itself',async()=>{
  const tasks=[],{pleadings,db}=service([[/FROM pleadings.drafts d JOIN/,[{id:id(12)}]],...ready],{dispatch:async task=>{tasks.push(task);}});
  const conversation=id(20);
  await pleadings.correct(actor,id(5),{instructions:'  Reforçar a renda per capita  ',conversationId:conversation});
  const insert=db.asked.find(item=>/INSERT INTO pleadings.generations/.test(item.sql));
  assert.deepEqual(insert.params.slice(1),[id(5),'correction',id(4),id(12),'Reforçar a renda per capita',conversation,actor.id]);
  assert.equal('taskId' in tasks[0],false);
  // Without a draft there is nothing to correct.
  await assert.rejects(service(ready,{dispatch:async()=>{}}).pleadings.correct(actor,id(5)),{code:'pleading_without_draft'});
});
test('regeneration removes the current draft before dispatching the new run',async()=>{
  const calls=[],old='pleadings/old.docx';
  const {pleadings,db}=service([...ready,[/^DELETE FROM pleadings.drafts/,[{storage_key:old}]]],{files:{remove:async key=>{calls.push(key);}},dispatch:async()=>{calls.push('dispatch');}});
  await pleadings.generate(actor,id(5));
  assert.deepEqual(calls,[old,'dispatch']);assert.ok(db.asked.some(item=>item.sql.startsWith('DELETE FROM pleadings.drafts')));
});
test('drafts use one flat local directory and maintenance removes expired and abandoned files',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'edict-pleadings-'));
  try{
    const files=new PleadingFiles(directory,{}),current=await files.put(id(5),Buffer.from('current')),orphan=await files.put(id(5),Buffer.from('old'));
    assert.match(current,new RegExp('^pleadings/'+id(5)+'_[0-9a-f-]{36}\\.docx$'));
    const stream=await files.stream(current),chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.equal(Buffer.concat(chunks).toString(),'current');
    const aged=new Date(Date.now()-6*60*1000);await utimes(join(directory,orphan.slice('pleadings/'.length)),aged,aged);
    assert.equal(await files.cleanup({query:async()=>({rows:[{storage_key:current}]})}),1);
    assert.deepEqual(await readdir(directory),[current.slice('pleadings/'.length)]);
    const db=database([[/SELECT id,storage_key FROM pleadings.drafts/,[{id:id(8),storage_key:current}]]]);
    assert.equal(await files.purgeExpired(db),1);assert.deepEqual(await readdir(directory),[]);
    assert.ok(db.asked.some(item=>item.sql.startsWith('DELETE FROM pleadings.drafts')&&item.params[0]===id(8)));
  }finally{await rm(directory,{recursive:true,force:true});}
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
test('an uploaded file replaces the current draft only if its revision is current',async()=>{
  const put=[],removed=[],files={put:async(pleading,bytes)=>{put.push({pleading,bytes});return 'pleadings/new.docx';},remove:async key=>{removed.push(key);}};
  const current=[[/FROM pleadings.pleadings_overview/,[{number:2,situation:'reviewing'}]],[/^DELETE FROM pleadings.drafts/,[{storage_key:'pleadings/old.docx'}]]],file=async function*(){yield Buffer.from('PK\u0003\u0004');};
  const {pleadings,db}=service(current,{files});await pleadings.saveDraft(actor,id(5),2,file());
  assert.equal(put[0].pleading,id(5));assert.equal(db.asked.find(item=>/INSERT INTO pleadings.drafts/.test(item.sql)).params[2],'pleadings/new.docx');
  assert.deepEqual(removed,['pleadings/old.docx']);
  await assert.rejects(service(current,{files}).pleadings.saveDraft(actor,id(5),1,file()),{code:'pleading_draft_changed'});
  await assert.rejects(service(current,{files}).pleadings.saveDraft(actor,id(5),2,async function*(){yield Buffer.from('texto');}()),{code:'pleading_file_invalid'});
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
  assert.equal((await call('POST',`/v1/pleadings/${id(1)}/correct`,{instructions:'Reforçar a renda'})).statusCode,204);
  assert.equal((await call('POST',`/v1/pleadings/${id(1)}/correct`,{})).statusCode,400);
  assert.equal((await call('POST',`/v1/pleadings/pending/${id(1)}`,{resolved:true})).statusCode,204);
  assert.deepEqual(calls.map(item=>item[0]),['list','create','generate','correct','resolve']);
  assert.deepEqual(calls.find(item=>item[0]==='correct').slice(1),[id(1),{instructions:'Reforçar a renda'}]);await app.close();
});
test('a task puts its pleading in the queue once, to write or to correct',async()=>{
  const row=more=>[/FROM tasks.tasks t JOIN/,[{case_id:id(10),description:'Destacar a renda',responsible:id(11),pleading_id:null,type_id:id(3),action:'creation',...more}]];
  const run=async(answers)=>{const tasks=[],made=service(answers,{dispatch:async task=>{tasks.push(task);}});return {...made,tasks,result:await made.pleadings.fromTask(actor,id(9))};};
  const written=await run([row(),...ready]),insert=written.db.asked.find(item=>/INSERT INTO pleadings.pleadings/.test(item.sql));
  assert.deepEqual(insert.params.slice(1),[id(10),id(3),id(11),'Destacar a renda']);assert.deepEqual(written.db.asked.find(item=>/UPDATE tasks.tasks/.test(item.sql)).params,[id(9),insert.params[0]]);
  assert.equal(written.tasks.length,1);assert.equal('taskId' in written.tasks[0],false);assert.equal(written.result.id,insert.params[0]);
  const corrected=await run([row({action:'correction'}),[/situation='reviewing'/,[{id:id(5)}]],[/FROM pleadings.drafts d JOIN/,[{id:id(12)}]],...ready]);
  // The task text guides the correction from the run itself; the job no longer carries the task.
  assert.deepEqual(corrected.db.asked.find(item=>/INSERT INTO pleadings.generations/.test(item.sql)).params.slice(1),[id(5),'correction',id(4),id(12),'Destacar a renda',null,actor.id]);assert.equal('taskId' in corrected.tasks[0],false);
  assert.equal((await run([row({pleading_id:id(5)}),...ready])).tasks.length,0);
  await assert.rejects(run([row({action:'correction'}),...ready]),{code:'pleading_nothing_to_correct'});await assert.rejects(run([row({action:null}),...ready]),{code:'invalid_request'});await assert.rejects(run([]),{code:'task_not_found'});
});
