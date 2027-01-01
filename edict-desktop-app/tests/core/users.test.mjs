import {viewClient} from './view-client.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {userRequest,managedUser,userDetail,userPage,emptyUserFields}=require('../../dist-electron/shared/users.js');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=n=>({id:id(n),name:'Colaborador '+n,corporate_email:null,status:'active',updated_at:'2026-12-02T12:00:00Z',has_access:false,unit:{id:id(200),name:'Unidade'},sector:{id:id(201),name:'Setor'},role:{id:id(202),name:'Colaborador'},contract_type:null,job_position:null});
test('users requests distinguish absent and NULL filters, bound pages and whitelist operations/fields',()=>{
 assert.deepEqual(userRequest('list').filters,[]);
 assert.deepEqual(userRequest('list',{filters:{unit:null}}).filters,[{column:'unit',operator:'is',value:null}]);
 assert.equal(userRequest('list',{filters:{salary:'all'}}),null);
 assert.equal(userRequest('list',{after:'arbitrary'}),null);
 assert.equal(userRequest('options',{field:'city'}),null);
 assert.equal(userRequest('options',{field:'city',purpose:'form',offset:50}).offset,50);
 assert.equal(userRequest('options',{field:'unit',offset:-1}),null);
 assert.equal(userRequest('options',{field:'status',purpose:'form'}),null);
 const fields={...emptyUserFields(),name:'Pessoa',unit_id:id(200),sector_id:id(201),role_id:id(202)};
 assert.ok(userRequest('save',{id:null,fields}));assert.ok(userRequest('save',{id:null,fields:{...fields,job_position_id:id(204),contract_type_id:id(205)}}));
 for(const key of ['auth_user_id','status','created_by','updated_at','salary','personal_email','phone','address','birth_date','city_id'])assert.equal(userRequest('save',{id:null,fields:{...fields,[key]:'forged'}}),null);
 assert.deepEqual(Object.keys(userRequest('save',{id:null,fields}).values).sort(),['name','cpf','corporate_email','unit_id','sector_id','job_position_id','contract_type_id','role_id','is_unit_manager','is_sector_leader'].sort());
 assert.equal(userRequest('save',{id:null,fields:{...fields,corporate_email:'invalid'}}),null);
 assert.equal(userRequest('save',{id:null,fields:{...fields,cpf:'123'}}),null);
 assert.equal(userRequest('save',{id:null,fields:{...fields,is_sector_leader:true,sector_id:null}}),null);
 assert.equal(userRequest('setStatus',{id:id(1),status:'deleted'}),null);
 // Direct writes to users.users, read back from user_overview.
 const created=userRequest('save',{id:null,fields});assert.equal(created.write,'insert');assert.equal(created.table,'users');assert.equal(created.row.view,'user_overview');
 const expectedUpdatedAt=row(1).updated_at;
 assert.deepEqual(userRequest('setStatus',{id:id(1),status:'inactive',expectedUpdatedAt}).values,{status:'inactive'});
 assert.equal(userRequest('save',{id:id(1),fields:{name:'Changed'}}),null);
 assert.deepEqual(userRequest('save',{id:id(1),fields:{name:'Changed'},expectedUpdatedAt}).values,{name:'Changed'});
 assert.deepEqual(userRequest('remove',{id:id(1)}),{write:'delete',schema:'users',table:'users',id:id(1)});
});

test('a committed user write survives a failed view read and updates use the expected version',async()=>{
 const {DesktopAuth}=require('../../dist-electron/electron/auth.cjs');
 const auth=Object.create(DesktopAuth.prototype),record=row(1),steps=[];
 let writeError=null;
 const client=viewClient(request=>{
  if(request.view==='users'){
   steps.push(...request.steps);
   if(writeError)return {data:null,error:writeError};
   return {data:{id:record.id},error:null};
  }
  return {data:null,error:{code:'503',message:'unavailable'}};
 });
 Object.assign(auth,{client,account:{id:id(99),profile:{id:id(98)}},sessionVersion:1});
 const edit={id:record.id,fields:{name:'Changed'},expectedUpdatedAt:record.updated_at};
 assert.deepEqual(await auth.manageUsers('save',edit),{ok:true,id:record.id,data:null});
 assert.ok(steps.some(step=>step[0]==='eq'&&step[1]==='updated_at'&&step[2]===record.updated_at));
 writeError={code:'23514',message:'last_settings_access'};
 assert.deepEqual(await auth.manageUsers('save',{...edit,fields:{role_id:id(8)}}),{ok:false,code:'last_settings_access'});
});
test('users responses strip unexpected personal/auth fields and reject incoherent details or pagination',()=>{
 const source=row(1),parsed=managedUser({...source,auth_user_id:id(99),cpf:'12345678901',password:'must-not-cross'});
 assert.deepEqual(parsed,{...source,cpf:'12345678901'});assert.equal(managedUser({...source,cpf:'private'}),null);
 const fields={...emptyUserFields(),name:source.name,unit_id:source.unit.id,sector_id:source.sector.id,role_id:source.role.id};
 assert.ok(userDetail({row:source,fields}));
 assert.equal(userDetail({row:source,fields:{...fields,phone:'private'}}),null);
 assert.equal(userDetail({row:source,fields:{...fields,unit_id:id(999)}}),null);
 assert.equal(userPage('list',Array.from({length:101},(_,n)=>row(n+1)),{}),null);
 assert.equal(userPage('list',[source,source],{}),null);
 assert.equal(userPage('list',Array.from({length:100},(_,n)=>row(n+1)),{}).nextCursor,id(100));
 assert.equal(userPage('options',Array.from({length:21},(_,n)=>({value:'Name '+n,label:'Name '+n})),{field:'name'}),null);
 const options=Array.from({length:20},(_,n)=>({value:id(n+1),label:'Unidade '+n}));
 assert.equal(userPage('options',options,{field:'unit',offset:20}).nextOffset,40);
 assert.equal(userPage('options',[{value:'not-a-uuid',label:'Unidade'}],{field:'unit'}),null);
});


test('users reads the view without an extra profile request, refreshes on refusal and rejects a reply from an old session',async()=>{
 const {DesktopAuth}=require('../../dist-electron/electron/auth.cjs');
 const auth=Object.create(DesktopAuth.prototype);
 const summary=row(1),fields={...emptyUserFields(),name:summary.name,unit_id:summary.unit.id,sector_id:summary.sector.id,role_id:summary.role.id};
 const detail={row:summary,fields};
 let refreshes=0,queries=0,refused=false,release;
 const client=viewClient(request=>{assert.equal(request.schema,'users');assert.equal(request.view,'user_edit_details');queries++;return refused?{data:null,error:{code:'42501'}}:{data:detail,error:null};});
 Object.assign(auth,{client,account:{id:id(99),profile:{id:id(98)}},sessionVersion:1,refreshAccount:async()=>{refreshes++;return auth.account;}});
 assert.equal((await auth.manageUsers('get',{id:summary.id})).ok,true);
 assert.equal(queries,1);assert.equal(refreshes,0);
 refused=true;assert.deepEqual(await auth.manageUsers('get',{id:summary.id}),{ok:false,code:'denied'});assert.equal(refreshes,1);
 client.schema=viewClient(()=>new Promise(resolve=>{release=resolve;})).schema;
 const pending=auth.manageUsers('get',{id:summary.id});await new Promise(resolve=>setImmediate(resolve));auth.sessionVersion++;
 release({data:detail,error:null});assert.deepEqual(await pending,{ok:false,code:'denied'});
});
