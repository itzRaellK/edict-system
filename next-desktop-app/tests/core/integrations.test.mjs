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
 assert.deepEqual(integrationRequest('list'),{rpc:'list_secrets',args:{p_after:null,p_name_set:false,p_name:null,p_status_set:false,p_status:null,p_integration_set:false,p_integration:null}});
 assert.deepEqual(integrationRequest('list',{after:id,filters:{name:null,status:'inactive'}})?.args,{p_after:id,p_name_set:true,p_name:null,p_status_set:true,p_status:'inactive',p_integration_set:false,p_integration:null});
 for(const value of [null,{after:'broken'},{filters:{integration:'broken'}},{filters:{status:'other'}},{filters:{name:'a'.repeat(121)}}]) assert.equal(integrationRequest('list',value),null);
 assert.equal(integrationRequest('list',{filters:{integration:null}}).args.p_integration_set,true);
 assert.equal(integrationRequest('list',{filters:{integration:id}}).args.p_integration,id);
 assert.equal(integrationRequest('options',{field:'integration'}).args.p_field,'integration');
 assert.deepEqual(integrationRequest('options',{field:'name',search:'abc',offset:50}),{rpc:'secret_filter_options',args:{p_field:'name',p_search:'abc',p_offset:50}});
 for(const value of [{field:'value'},{field:'name',offset:-1},{field:'name',offset:0.5},{field:'name',offset:2147483598},{field:'name',search:'x'.repeat(121)}]) assert.equal(integrationRequest('options',value),null);
});
test('respostas limitadas a 100/50 e cursores só avançam em lote cheio',()=>{
 const row={id,name:'Rótulo',status:'active',updated_at:'2026-12-01',value:'DO-NOT-FORWARD'};
 assert.deepEqual(integrationPage('list',[]),{rows:[],nextCursor:null});
 assert.equal(integrationPage('list',[row]).nextCursor,null);
 assert.equal(integrationPage('list',Array(100).fill(row)).nextCursor,id);
 assert.equal(integrationPage('list',Array(101).fill(row)),null);
 assert.equal(integrationPage('list',[{...row,id:'broken'}]),null);
 const page=integrationPage('options',Array(50).fill({value:'A',label:'A',secret:'DO-NOT-FORWARD'}),{offset:50});
 assert.equal(page.nextOffset,100);
 assert(!JSON.stringify(page).includes('DO-NOT-FORWARD'));
 assert.equal(integrationPage('options',Array(51).fill({value:'A',label:'A'}),{}),null);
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
