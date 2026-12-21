import {viewClient} from './view-client.mjs';
import {createRequire} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { integrationRequest, secretSummary, integrationPage,secretBatchSummary } from '../../dist-electron/shared/integrations.js';
const id='00000000-0000-4000-8000-000000000001';

test('editar sem valor mantém a credencial e recusa ID, nome e tamanho inválidos', () => {
 assert.deepEqual(integrationRequest('update',{id,name:' Rótulo '}),{rpc:'update_secret',args:{p_id:id,p_name:'Rótulo',p_value:null}});
 assert.equal(integrationRequest('create',{name:'',value:'test'}),null);
 assert.equal(integrationRequest('remove',{id:'other'}),null);
 assert.equal(integrationRequest('create',{name:'Rótulo',value:'x'.repeat(65537)}),null);
});
test('normalização de respostas descarta valores e credenciais inesperados', () => {
 const result=secretSummary({id,name:'Rótulo',status:'active',updated_at:'2026-12-01',value:'DO-NOT-FORWARD',secret:'DO-NOT-FORWARD',decrypted_secret:'DO-NOT-FORWARD'});
 assert.deepEqual(Object.keys(result).sort(),['id','name','status','updated_at']);
 assert(!JSON.stringify(result).includes('DO-NOT-FORWARD'));
});
test('consulta diferencia sem filtro e NULL e valida cursor e opções antes do IPC',()=>{
 assert.equal(integrationRequest('list').view,'secrets_overview');assert.equal(integrationRequest('list').limit,100);
 assert.deepEqual(integrationRequest('list',{after:id,filters:{name:'chave',status:'inactive'}}).filters,[{column:'id',operator:'gt',value:id},{column:'',operator:'or',value:'name.imatch."chave"'},{column:'status',operator:'eq',value:'inactive'}]);
 for(const value of [null,{after:'broken'},{filters:{integration:'broken'}},{filters:{status:'other'}},{filters:{name:'a'.repeat(121)}}]) assert.equal(integrationRequest('list',value),null);
 assert.deepEqual(integrationRequest('list',{filters:{integration:null}}).filters[0],{column:'integration_id',operator:'is',value:null});
 assert.equal(integrationRequest('list',{filters:{integration:id}}).filters[0].value,id);
 assert.equal(integrationRequest('options',{field:'integration'}).filters[0].value,'integration');
 assert.equal(integrationRequest('options',{field:'name',search:'abc',offset:50}).offset,50);assert.equal(integrationRequest('options',{field:'name'}).view,'secret_filter_options');
 for(const value of [{field:'value'},{field:'name',offset:-1},{field:'name',offset:0.5},{field:'name',offset:2147483628},{field:'name',search:'x'.repeat(121)}]) assert.equal(integrationRequest('options',value),null);
});
test('respostas limitadas a 100/20 e cursores só avançam em lote cheio',()=>{
 const row={id,name:'Rótulo',status:'active',updated_at:'2026-12-01',value:'DO-NOT-FORWARD'};
 assert.deepEqual(integrationPage('list',[]),{rows:[],nextCursor:null});
 assert.equal(integrationPage('list',[row]).nextCursor,null);
 assert.equal(integrationPage('list',Array(100).fill(row)).nextCursor,id);
 assert.equal(integrationPage('list',Array(101).fill(row)),null);
 assert.equal(integrationPage('list',[{...row,id:'broken'}]),null);
 const page=integrationPage('options',Array(20).fill({value:'A',label:'A',secret:'DO-NOT-FORWARD'}),{offset:50});
 assert.equal(page.nextOffset,70);
 assert(!JSON.stringify(page).includes('DO-NOT-FORWARD'));
 assert.equal(integrationPage('options',Array(21).fill({value:'A',label:'A'}),{}),null);
 assert.deepEqual(integrationPage('options',[],{}),{options:[],nextOffset:null});
});


test('valida todo o conjunto antes do envio e preserva os valores sem trim',()=>{
 const valid={name:' Backblaze ',secrets:[{name:' key_id ',value:' id '},{name:'application_key',value:' key '}]};
 assert.deepEqual(integrationRequest('createBatch',valid),{rpc:'create_secret_batch',args:{p_name:'Backblaze',p_secrets:[{name:'key_id',value:' id '},{name:'application_key',value:' key '}]}});
 for(const input of [{name:'X',secrets:[]},{name:'X',secrets:[{name:'A',value:'x'},{name:' A ',value:'y'}]},{name:'X',secrets:[{name:'A',value:''}]},{name:'',secrets:valid.secrets},{name:'X',secrets:Array(101).fill({name:'A',value:'x'})}]) assert.equal(integrationRequest('createBatch',input),null);
});
test('retorno do conjunto só aceita associação coerente e remove valores inesperados',()=>{
 const group='10000000-0000-4000-8000-000000000001';
 const child={id,name:'key_id',status:'active',updated_at:'2026-12-01',integration_id:group,integration_name:'Backblaze',value:'DO-NOT-FORWARD'};
 const result=secretBatchSummary({id:group,name:'Backblaze',secrets:[child],value:'DO-NOT-FORWARD'});
 assert.equal(result.secrets[0].integration.id,group);assert(!JSON.stringify(result).includes('DO-NOT-FORWARD'));
 assert.equal(secretBatchSummary({id:group,name:'Backblaze',secrets:[{...child,integration_id:id}]}),null);
 assert.equal(secretBatchSummary({id:group,name:'Backblaze',secrets:[]}),null);
 assert.equal(secretBatchSummary({id:group,name:'Backblaze',secrets:[child,child]}),null);
});


test('integration reads reuse the login profile and never perform a profile or read RPC request',async()=>{
 const require=createRequire(import.meta.url),{DesktopAuth}=require('../../dist-electron/electron/auth.cjs');
 const auth=Object.create(DesktopAuth.prototype);let queries=0,refreshes=0;
 const client=viewClient(request=>{queries++;assert.equal(request.schema,'integrations');return {data:[],error:null};});
 Object.assign(auth,{client,account:{id,profile:{id}},sessionVersion:1,refreshAccount:async()=>{refreshes++;throw Error('Unexpected profile refresh');}});
 assert.equal((await auth.integration('list',{})).ok,true);assert.equal((await auth.integration('options',{field:'name'})).ok,true);
 assert.equal(queries,2);assert.equal(refreshes,0);
});
