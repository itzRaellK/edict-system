import test from 'node:test';
import assert from 'node:assert/strict';
import {SignJWT,decodeJwt} from 'jose';
import {createApp} from '../dist/app.js';
import {DocumentEditor} from '../dist/editor.js';
import {Pleadings} from '../dist/pleadings/service.js';
import {PleadingEditing} from '../dist/pleadings/editing.js';
import {Presence} from '../dist/presence.js';

const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),secret='chave-de-teste-com-mais-de-32-caracteres',ana={id:id(1),authId:id(2),name:'Ana',role:'x'},bruno={id:id(3),authId:id(4),name:'Bruno',role:'x'};
const signed=(payload,key=secret)=>new SignJWT(payload).setProtectedHeader({alg:'HS256'}).setExpirationTime('5m').sign(new TextEncoder().encode(key));
/** The document server: answers health, commands and files, and keeps what was asked. */
function setup({situation='reviewing',holder={session:id(10),userId:ana.id},command=0}={}){
  const asked=[],kept=[],store=new Map(),state={situation,draft:id(20),holder};
  const editor=new DocumentEditor(async()=>secret,async(url,init)=>{
    asked.push({url,init});const path=new URL(url).pathname;
    if(path==='/healthcheck')return new Response('true');
    if(path==='/command'){state.command=JSON.parse(init.body);return Response.json({error:command});}
    return new Response(Buffer.from('PK editado'));});
  const pleadings={current:async()=>({draftId:state.draft,situation:state.situation,name:'Petição.docx'}),draft:async(actor,draft)=>({actor,draft}),keep:async(actor,pleading,bytes,draft)=>{kept.push({actor,pleading,text:bytes.toString(),draft});}};
  const redis={get:async key=>store.get(key)??null,set:async(key,value)=>{store.set(key,value);return 'OK';}};
  return {asked,kept,store,state,editor,editing:new PleadingEditing({pleadings,editor,redis,presence:{editor:async()=>state.holder}})};
}
const token=url=>new URL(url).searchParams.get('token'),notice=async payload=>'Bearer '+await signed({payload});

test('only the screen that holds the place receives a configuration to edit',async()=>{
  const {editing,state}=setup(),input={session:id(10),theme:'dark'};
  const mine=await editing.open(ana,id(5),input);
  assert.equal(mine.editing,true);assert.equal(mine.config.editorConfig.mode,'edit');assert.equal(mine.config.document.permissions.edit,true);assert.ok(mine.config.editorConfig.callbackUrl);
  // The other person, the same person in another screen, and someone using the session of the other.
  for(const [actor,session] of [[bruno,id(11)],[ana,id(12)],[bruno,id(10)]]){
    const other=await editing.open(actor,id(5),{...input,session});
    assert.equal(other.editing,false);assert.equal(other.config.editorConfig.mode,'view');assert.equal(other.config.document.permissions.edit,false);assert.equal(other.config.editorConfig.callbackUrl,undefined);assert.equal(other.key,mine.key);
  }
  assert.equal(decodeJwt(mine.config.token).document.key,mine.key);assert.ok(!JSON.stringify(mine).includes(secret));
  state.situation='concluded';assert.equal((await editing.open(ana,id(5),input)).editing,false);
  state.situation='generating';await assert.rejects(editing.open(ana,id(5),input),{code:'pleading_running'});
});
test('the editor key stays the same until who edited leaves; the next session uses the same draft with a fresh key',async()=>{
  const {editing,kept}=setup(),input={session:id(10),theme:'light'},first=await editing.open(ana,id(5),input),address=token(first.config.editorConfig.callbackUrl);
  assert.deepEqual(await editing.callback(address,await notice({key:first.key,status:6,url:'http://127.0.0.1:3101/cache/files/a.docx?md5=x'})),{error:0});
  assert.equal((await editing.open(ana,id(5),input)).key,first.key);
  await editing.callback(address,await notice({key:first.key,status:2,url:'http://127.0.0.1:3101/cache/files/a.docx?md5=x'}));
  assert.notEqual((await editing.open(ana,id(5),input)).key,first.key);
  assert.deepEqual(kept.map(item=>[item.actor.id,item.actor.authId,item.pleading,item.text]),[[ana.id,ana.authId,id(5),'PK editado'],[ana.id,ana.authId,id(5),'PK editado']]);
});
test('what the document server sends is accepted only signed, and its files come only from the container',async()=>{
  const {editing,asked,kept}=setup(),opened=await editing.open(ana,id(5),{session:id(10),theme:'dark'}),address=token(opened.config.editorConfig.callbackUrl),file=token(opened.config.document.url);
  const body={key:opened.key,status:2,url:'http://mal.example/roubo.docx?x=1'};
  await assert.rejects(editing.callback(address,undefined),{code:'unauthorized'});
  await assert.rejects(editing.callback(address,'Bearer '+await signed({payload:body},'outra-chave-com-mais-de-32-caracteres!!')),{code:'unauthorized'});
  // One address does not serve for the other purpose.
  await assert.rejects(editing.callback(file,await notice(body)),{code:'unauthorized'});await assert.rejects(editing.file(address),{code:'unauthorized'});await assert.rejects(editing.file('x'),{code:'unauthorized'});
  assert.equal(kept.length,0);assert.deepEqual(await editing.file(file),{actor:{id:ana.id,authId:ana.authId,name:'',role:''},draft:id(20)});
  await editing.callback(address,await notice(body));assert.equal(asked.at(-1).url,'http://editor/roubo.docx?x=1');
});
test('a failure to keep what was edited is told to the document server and leaves the document open',async()=>{
  const {editing,state}=setup(),input={session:id(10),theme:'dark'},opened=await editing.open(ana,id(5),input);
  editing.services.pleadings.keep=async()=>{throw new Error('banco');};
  await assert.rejects(editing.callback(token(opened.config.editorConfig.callbackUrl),await notice({key:opened.key,status:2,url:'http://e/a.docx'})));
  state.draft=id(30);assert.equal((await editing.open(ana,id(5),input)).key,opened.key);
});
test('before the agents or the conclusion, what is open is kept; nobody passes over who is editing',async()=>{
  const {editing,state,kept}=setup();await editing.settle(ana,id(5));assert.equal(state.command,undefined);
  const opened=await editing.open(ana,id(5),{session:id(10),theme:'dark'}),address=token(opened.config.editorConfig.callbackUrl);
  await assert.rejects(editing.settle(bruno,id(5)),{code:'pleading_in_use'});
  const settled=editing.settle(ana,id(5));
  while(!state.command)await new Promise(done=>setImmediate(done));
  assert.equal(state.command.key,opened.key);
  await editing.callback(address,await notice({key:opened.key,status:6,url:'http://e/a.docx',userdata:state.command.userdata}));await settled;assert.equal(kept.length,1);
  await editing.close(id(5));assert.notEqual((await editing.open(ana,id(5),{session:id(10),theme:'dark'})).key,opened.key);
  await editing.callback(address,await notice({key:opened.key,status:2,url:'http://e/old.docx'}));assert.equal(kept.length,1);
  const idle=setup({command:4});await idle.editing.open(ana,id(5),{session:id(10),theme:'dark'});await idle.editing.settle(ana,id(5));assert.equal(idle.kept.length,0);
});
test('an edited document replaces its bytes once and a stale editor cannot recreate a discarded draft',async()=>{
  const put=[],removed=[],asked=[];let last={id:id(20),situation:'reviewing',sha256:'x',storage_key:'pleadings/old.docx'};
  const database={connect:async()=>({release(){},query:async(sql,params)=>{asked.push({sql,params});
    if(/current_actor_id/.test(sql))return {rows:[{allowed:true}],rowCount:1};
    if(/pleadings_overview/.test(sql))return {rows:[last],rowCount:1};return {rows:[],rowCount:0};}})};
  const pleadings=new Pleadings({database,files:{put:async key=>{put.push(key);return 'pleadings/new.docx';},remove:async key=>{removed.push(key);}}}),updates=()=>asked.filter(item=>/UPDATE pleadings.drafts/.test(item.sql));
  await pleadings.keep(ana,id(5),Buffer.from('PK novo'),last.id);assert.equal(updates()[0].params[1],'pleadings/new.docx');assert.deepEqual(removed,['pleadings/old.docx']);
  last={...last,sha256:updates()[0].params[2],storage_key:'pleadings/new.docx'};await pleadings.keep(ana,id(5),Buffer.from('PK novo'),last.id);assert.equal(updates().length,1);
  await pleadings.keep(ana,id(5),Buffer.from('PK antigo'),id(19));assert.equal(put.length,1);
});
test('the routes: people need a session, the document server only its signed address',async()=>{
  const calls=[],presence=new Presence({eval:async(...args)=>{calls.push(args.slice(2));return JSON.stringify({editor:id(10),people:{[id(11)]:{userId:bruno.id,name:'Bruno',since:2},[id(10)]:{userId:ana.id,name:'Ana',since:1,version:'v'}}});}});
  const editing={open:async()=>({}),file:async()=>{throw Object.assign(new Error());},callback:async()=>({error:0}),settle:async()=>{}};
  const app=await createApp({authenticate:async header=>{if(!header)throw Object.assign(new Error(),{});return ana;},presence,editing,runs:{},conversations:{},documents:{},ready:async()=>{},documentUploaded:async()=>{}});
  const call=(url,payload,headers={authorization:'x'})=>app.inject({method:'POST',url,payload,headers}),target=`/v1/presence/pleading/${id(5)}`;
  const answer=await call(target,{session:id(10),edit:true});assert.deepEqual(answer.json().people.map(item=>[item.name,item.editing,item.version]),[['Ana',true,'v'],['Bruno',false,null]]);
  assert.deepEqual(calls[0].slice(2),[id(10),ana.id,'Ana','1','','0']);
  assert.equal((await call(`/v1/presence/outro/${id(5)}`,{session:id(10)})).statusCode,400);assert.notEqual((await call(target,{session:id(10)},{})).statusCode,200);
  assert.notEqual((await call(`/v1/pleadings/${id(5)}/editor`,{session:id(10),theme:'dark'},{})).statusCode,200);assert.equal((await call(`/v1/pleadings/${id(5)}/editor`,{session:id(10),theme:'x'})).statusCode,400);
  assert.equal((await call(`/v1/pleadings/${id(5)}/editor/save`)).statusCode,204);assert.deepEqual((await call('/v1/editor/callback?token=x',{},{})).json(),{error:0});await app.close();
});
