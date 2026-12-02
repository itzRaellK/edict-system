import {viewClient} from './view-client.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {catalogRequest,catalogRow,catalogPage}=require('../../dist-electron/shared/catalogs.js');
const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const row=n=>({id:id(n),name:'Catalogo',code:'code-'+n,description:null,status:'active',updated_at:'2026-12-02T12:00:00Z'});
test('catalog view/write contract whitelists tables, fields and permission deltas',()=>{
 assert.equal(catalogRequest('list',{catalog:'users'}),null);
 assert.deepEqual(catalogRequest('list',{catalog:'units',filters:{name:null}}).filters,[{column:'name',operator:'is',value:null}]);
 assert.equal(catalogRequest('list',{catalog:'units',filters:{salary:'all'}}),null);
 assert.equal(catalogRequest('options',{catalog:'units',field:'description'}),null);
 assert.equal(catalogRequest('options',{catalog:'units',field:'name',offset:-1}),null);
 const payload={catalog:'roles',id:null,fields:{name:' Papel ',description:null},permissions:{add:[id(1)],remove:[id(2)]}};
 assert.equal(catalogRequest('save',payload).args.p_data.name,'Papel');
 assert.equal('code' in catalogRequest('save',payload).args.p_data,false);
 assert.equal(catalogRequest('save',{...payload,fields:{...payload.fields,code:'forged'}}),null);
 assert.equal(catalogRequest('save',{...payload,permissions:{add:[id(1)],remove:[id(1)]}}),null);
 assert.equal(catalogRequest('save',{...payload,catalog:'units'}),null);
 assert.equal(catalogRequest('save',{...payload,catalog:'units',permissions:{}}).args.p_data.name,'Papel');
 assert.equal(catalogRequest('save',{...payload,fields:{...payload.fields,status:'inactive'}}),null);
 assert.equal(catalogRequest('save',{...payload,permissions:{add:['bad'],remove:[]}}),null);
 assert.equal(catalogRequest('permissions',{roleId:null,mode:'available',offset:20}).offset,20);
 assert.equal(catalogRequest('permissions',{roleId:null,mode:'all'}),null);
});
test('catalog responses strip authors and bound records/options with independent cursors',()=>{
 assert.deepEqual(catalogRow({...row(1),created_by:id(99),auth_user_id:id(98)}),row(1));
 assert.deepEqual(catalogRow({...row(1),code:null}),{...row(1),code:null});
 assert.equal(catalogPage('list',[{...row(1),code:null}],{catalog:'units'}).rows.length,1);
 assert.equal(catalogPage('list',Array.from({length:101},(_,n)=>row(n+1)),{}),null);
 assert.equal(catalogPage('list',[row(1),row(1)],{}),null);
 assert.equal(catalogPage('list',Array.from({length:100},(_,n)=>row(n+1)),{}).nextCursor,id(100));
 assert.equal(catalogPage('permissions',[{value:'not-uuid',label:'Permission'}],{}),null);
 assert.equal(catalogPage('permissions',Array.from({length:21},(_,n)=>({value:id(n),label:'Permission'})),{}),null);
 assert.equal(catalogPage('permissions',Array.from({length:20},(_,n)=>({value:id(n),label:'Permission'})),{offset:20}).nextOffset,40);
});
test('catalog bridge rejects late replies and revalidates refused access',async()=>{
 const {DesktopAuth}=require('../../dist-electron/electron/auth.cjs');const auth=Object.create(DesktopAuth.prototype);
 let refused=false,refreshes=0,release;
 const client=viewClient(()=>refused?{data:null,error:{code:'42501'}}:{data:[row(1)],error:null});
 Object.assign(auth,{client,account:{id:id(90),profile:{id:id(91),isAdmin:true,role:{id:id(92)}}},sessionVersion:1,refreshAccount:async()=>{refreshes++;return auth.account;}});
 assert.equal((await auth.manageCatalogs('list',{catalog:'roles'})).ok,true);
 refused=true;assert.equal((await auth.manageCatalogs('list',{catalog:'roles'})).code,'denied');assert.equal(refreshes,1);
 client.schema=viewClient(()=>new Promise(resolve=>{release=resolve;})).schema;
 const pending=auth.manageCatalogs('list',{catalog:'roles'});await new Promise(resolve=>setImmediate(resolve));auth.sessionVersion++;release({data:[row(1)],error:null});assert.equal((await pending).code,'denied');
});

test('settings.manage permits management without conferring admin status',()=>{
 const {canManageSettings}=require('../../dist-electron/shared/profile.js');
 assert.equal(canManageSettings({isAdmin:false,permissions:['settings.manage']}),true);
 assert.equal(canManageSettings({isAdmin:false,permissions:[]}),false);
 assert.equal(canManageSettings({isAdmin:true,permissions:[]}),true);
});
