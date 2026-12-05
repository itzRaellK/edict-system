import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Conversations} from '../dist/conversations.js';

const actor={id:'owner',authId:'auth'};
function history(pending=false){
 const rows=[];
 for(let turn=1;turn<=35;turn++)for(const role of ['user','assistant'])rows.push({id:`${turn}:${role}`,request_id:`request-${turn}`,turn_index:turn,role,content:`${role} ${turn}`,created_at:'2026-12-03T12:00:00Z'});
 if(pending)rows.push({id:'36:user',request_id:'request-36',turn_index:36,role:'user',content:'Pending',created_at:'2026-12-03T12:00:00Z'});
 return rows;
}
for(const pending of [false,true])test(`history pages at most twenty messages with complete pairs (${pending?'pending':'completed'})`,async()=>{
 const all=history(pending),queries=[];
 const repository=new Conversations({query:async(sql,args)=>{
  queries.push({sql,args});
  if(sql.includes('FROM sophia.conversations')){assert.deepEqual(args,['chat',actor.id]);return {rows:[{title:'History',updated_at:'2026-12-03T12:00:00Z',active_request_id:pending?'request-36':null}]};}
  assert.match(sql,/turn_index<\$2/);assert.match(sql,/LIMIT \$3/);
  assert.equal(args[0],'chat');assert.equal(args[2],21);
  return {rows:all.filter(row=>args[1]===null||row.turn_index<args[1]).sort((a,b)=>b.turn_index-a.turn_index||(a.role==='assistant'?-1:1)).slice(0,args[2])};
 }});
 let before,seen=[],sizes=[];
 do{
  const page=await repository.get(actor,'chat',before);
  assert.ok(page.messages.length<=20);sizes.push(page.messages.length);
  assert.equal(page.messages[0].role,'user');
  for(const message of page.messages.filter(row=>row.role==='assistant'))assert.ok(page.messages.some(row=>row.role==='user'&&row.turn===message.turn));
  if(before)assert.ok(page.messages.every(row=>row.turn<before));
  seen=[...page.messages.map(row=>row.id),...seen];
  if(page.beforeTurn!==null){assert.equal(page.beforeTurn,page.messages[0].turn);if(before)assert.ok(page.beforeTurn<before);}
  before=page.beforeTurn;
 }while(before!==null);
 assert.deepEqual(seen,all.map(row=>row.id));assert.equal(new Set(seen).size,all.length);
 assert.deepEqual(sizes,pending?[19,20,20,12]:[20,20,20,10]);
 assert.equal(queries.length,8);
});

test('empty conversation has no history cursor',async()=>{
 const repository=new Conversations({query:async(sql)=>({rows:sql.includes('FROM sophia.conversations')?[{title:'Empty',updated_at:'2026-12-03T12:00:00Z'}]:[]})});
 const page=await repository.get(actor,'empty');assert.deepEqual(page.messages,[]);assert.equal(page.beforeTurn,null);
});
