import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {taskFields,taskRequest,taskResponse,taskValues,followerDelta,isOverdue,today}=require('../../dist-electron/shared/tasks.js');
const id=n=>'70000000-0000-4000-8000-'+String(n).padStart(12,'0');
const fields={case_id:id(1),task_type_id:id(8),description:' Cobrar o laudo ',responsible_user_id:id(2),follower_ids:[id(3),id(2)],starts_on:'2026-12-21',due_on:'2026-12-28'};
const row=n=>({id:id(100+n),case_id:id(1),type:{id:id(8),name:'Solicitar documentos',pleading_action:null},description:'Cobrar o laudo',pleading_id:null,starts_on:'2026-12-21',due_on:'2026-12-28',completed_at:null,created_at:'2026-12-21T12:00:00Z',updated_at:'2026-12-21T12:00:00Z',
 client:{id:id(4),name:'Maria',document:'90123456001'},process:{protocol_number:'123',lawsuit_number:null,matter_type:'BPC'},responsible:{id:id(2),name:'Ana'},followers:[{id:id(3),name:'Bia'}],author:null,extra:'x'});

test('a task needs a process, a type, one responsible person and a valid period',()=>{
 const saved=taskFields(fields);
 assert.equal(saved.description,'Cobrar o laudo');
 assert.equal(taskFields({...fields,description:'  '}).description,null);
 // Whoever does the task does not also follow it.
 assert.deepEqual(saved.follower_ids,[id(3)]);
 for(const change of [{case_id:''},{task_type_id:''},{description:7},{responsible_user_id:null},{starts_on:''},{due_on:''},{due_on:'2026-12-20'},{due_on:'2026-02-31'},{author:id(9)}])assert.equal(taskFields({...fields,...change}),null,JSON.stringify(change));
 assert.equal('case_id' in taskValues(saved,true),true);assert.equal('case_id' in taskValues(saved,false),false);assert.equal('task_type_id' in taskValues(saved,false),false);assert.equal('follower_ids' in taskValues(saved,true),false);
});
test('the list goes by deadline, with the cursor and the filters',()=>{
 const query=taskRequest('list',{after:'2026-12-28|'+id(5),filters:{to:'2027-01-01T00:00:00-03:00',state:'open',search:'901.234',type:id(8),responsible:id(2)}});
 assert.deepEqual(query.order,['due_on','id']);
 assert.deepEqual(query.filters.map(item=>[item.column,item.operator,item.value]),[['','or',`due_on.gt.2026-12-28,and(due_on.eq.2026-12-28,id.gt.${id(5)})`],['due_on','lt','2027-01-01'],['completed','eq','false'],
  ['','or','search.imatch."901234"'],['type->>id','eq',id(8)],['responsible->>id','eq',id(2)]]);
 for(const bad of [{after:'x'},{filters:{state:'x'}},{filters:{responsible:'x'}},{filters:{other:'x'}},{filters:{from:'x'}}])assert.equal(taskRequest('list',bad),null,JSON.stringify(bad));
 const page=taskResponse('list',Array.from({length:100},(_,n)=>row(n)));assert.equal(page.nextCursor,'2026-12-28|'+id(199));assert.equal('extra' in page.rows[0],false);
 assert.equal(taskResponse('list',[row(1),row(1)]),null);
 const types=taskRequest('types',{search:'',offset:0});assert.deepEqual(types.order,['sort_order','label','value']);assert.equal(taskResponse('types',[{value:id(8),label:'Analisar caso'}],{offset:0}).options.length,1);
});
test('concluding, reopening and removing are direct writes, and the followers change by delta',()=>{
 assert.equal(typeof taskRequest('complete',{id:id(1),completed:true}).values.completed_at,'string');assert.equal(taskRequest('complete',{id:id(1),completed:false}).values.completed_at,null);
 assert.deepEqual(taskRequest('remove',{id:id(1)}),{write:'delete',schema:'tasks',table:'tasks',id:id(1)});assert.equal(taskRequest('remove',{id:'x'}),null);
 const links=[{id:id(20),user_id:id(3),status:'active'},{id:id(21),user_id:id(4),status:'inactive'},{id:id(22),user_id:id(5),status:'active'}];
 assert.deepEqual(followerDelta(links,[id(3),id(4),id(6)]),{inactivate:[id(22)],reactivate:[id(21)],insert:[id(6)]});
});
test('a task is late only after its deadline in Brasília, and never when concluded',()=>{
 const night=new Date('2026-12-29T01:00:00Z');assert.equal(today(night),'2026-12-28');
 assert.equal(isOverdue(row(1),night),false);assert.equal(isOverdue(row(1),new Date('2026-12-29T12:00:00Z')),true);
 assert.equal(isOverdue({...row(1),completed_at:'2026-12-30T12:00:00Z'},new Date('2027-01-05T12:00:00Z')),false);
});
