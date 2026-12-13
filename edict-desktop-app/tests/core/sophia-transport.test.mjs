import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sophiaRequest} from '../../dist-electron/shared/sophia.js';
import {createSophiaSession,sophiaReducer} from '../../dist-electron/shared/sophia-workspace.js';
test('Sophia IPC allows bounded operations and never caller-selected destinations, roles or credentials',()=>{
 const ids={conversationId:randomUUID(),requestId:randomUUID()};
 assert.ok(sophiaRequest('submit',{...ids,message:'Olá'}));
 assert.match(sophiaRequest('status',ids).path,/&wait=true$/);
 assert.equal(sophiaRequest('status',{...ids,wait:false}).path.includes('wait='),false);
 assert.equal(sophiaRequest('status',{...ids,wait:'false'}),null);
 for(const input of [{...ids,message:'Olá',token:'secret'},{...ids,message:'Olá',actor:'another-user'},{...ids,message:'a'.repeat(12001)}, {...ids,message:'Olá',url:'https://example.org'}, {...ids,messages:[],message:'Olá'}])assert.equal(sophiaRequest('submit',input),null);
 assert.equal(sophiaRequest('get',{conversationId:'../private'}),null);
 assert.equal(sophiaRequest('get',{conversationId:ids.conversationId,beforeTurn:0}),null);
 assert.equal(sophiaRequest('list',{after:'a'.repeat(301)}),null);
});
test('late replies target their source conversation and do not overwrite the selected draft',()=>{
 let state=createSophiaSession('a');
 for(const action of [{type:'draft',text:'Pergunta A'},{type:'send',messageId:'request-a'},{type:'pending',id:'a',requestId:'request-a'},{type:'create-conversation',id:'b'},{type:'draft',text:'Rascunho B'}])state=sophiaReducer(state,action);
 const reply={type:'received',id:'a',requestId:'request-a',text:'Resposta A'};
 state=sophiaReducer(state,reply);state=sophiaReducer(state,reply);
 assert.equal(state.activeId,'b');assert.equal(state.conversations[1].draft,'Rascunho B');
 assert.equal(state.conversations[0].messages.filter(message=>message.role==='assistant').length,1);
 assert.equal(state.conversations[1].messages.length,0);
 assert.equal(state.conversations[0].pending,null);
 state=sophiaReducer(state,{type:'pending',id:'a',requestId:'new-request'});
 state=sophiaReducer(state,reply);
 assert.equal(state.conversations[0].pending,'new-request');
});
test('loading persisted history keeps local drafts and associates an unfinished request',()=>{
 let state=sophiaReducer(createSophiaSession('a'),{type:'draft',text:'Em edição'});
 state=sophiaReducer(state,{type:'loaded',detail:{id:'a',title:'No banco',messages:[],activeRequestId:'running',beforeTurn:10,updatedAt:new Date().toISOString()}});
 assert.equal(state.conversations[0].draft,'Em edição');assert.equal(state.conversations[0].pending,'running');
 assert.equal(state.conversations[0].remote,true);
});


test('Sophia batch inactivation accepts bounded unique conversation IDs only',()=>{
 const conversationIds=[randomUUID(),randomUUID()];const request=sophiaRequest('inactivate',{conversationIds});
 assert.equal(request.path,'/v1/sophia/conversations/delete');assert.deepEqual(JSON.parse(request.body),{conversationIds});
 for(const payload of [{conversationIds:[]},{conversationIds:['bad']},{conversationIds:[conversationIds[0],conversationIds[0]]},{conversationIds,conversationId:conversationIds[0]},{conversationIds,ownerId:randomUUID()}])assert.equal(sophiaRequest('inactivate',payload),null);
});


test('workspace transport forbids owner/approval injection and never sends drafts',()=>{
 const id=randomUUID();assert.ok(sophiaRequest('saveFolder',{id,name:'Folder'}));
 assert.equal(sophiaRequest('saveFolder',{id,name:'Folder',ownerId:id}),null);
 assert.equal(sophiaRequest('saveWorkspace',{conversationId:id,draft:'Draft'}),null);
 assert.equal(sophiaRequest('saveWorkspace',{conversationId:id,draft:'Draft',previousDraft:''}),null);
 assert.ok(sophiaRequest('saveWorkspace',{conversationId:id,folderId:null}));
 assert.equal(sophiaRequest('saveMemory',{id,content:'Preference',confirmed:false}),null);
 assert.equal(sophiaRequest('setMemory',{id,action:'delete'}),null);
 assert.equal(sophiaRequest('memories',{ownerId:id}),null);
});


test('memory transport supports scoped pagination and long content without caller publication flags',()=>{
 const id='00000000-0000-4000-8000-000000000123';
 assert.equal(sophiaRequest('getMemory',{id}).method,'GET');
 const page=sophiaRequest('memories',{scope:'organization',state:'pending',search:'rule',after:'cursor'});
 assert.ok(page.path.includes('scope=organization'));assert.ok(page.path.includes('search=rule'));assert.ok(page.path.includes('after=cursor'));
 assert.ok(sophiaRequest('saveMemory',{id,scope:'organization',content:'x'.repeat(32000)}));
 assert.equal(sophiaRequest('saveMemory',{id,scope:'organization',content:'x'.repeat(32001)}),null);
 assert.equal(sophiaRequest('saveMemory',{id,content:'Rule',confirmed:true}),null);
 assert.equal(sophiaRequest('memories',{scope:'all',ownerId:id}),null);
});


test('transporte aceita anexo sem texto, limita IDs e preserva o contrato de texto sem anexos',()=>{
 const input={requestId:randomUUID(),conversationId:randomUUID(),message:'',documentIds:[randomUUID()]};assert.equal(JSON.parse(sophiaRequest('submit',input).body).message,'');
 for(const documentIds of [[],[input.documentIds[0],input.documentIds[0]],['https://example.org/private'],Array.from({length:21},randomUUID)])assert.equal(sophiaRequest('submit',{...input,documentIds}),null);
 assert.equal(sophiaRequest('submit',{...input,documentIds:undefined}),null);const old=JSON.parse(sophiaRequest('submit',{requestId:input.requestId,conversationId:input.conversationId,message:'Olá'}).body);assert.equal(Object.hasOwn(old,'documentIds'),false);
});

test('transporte preserva a ação de guardar os anexos enviados por voz',()=>{
 const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Guarde os anexos como estão.',
  documentIds:Array.from({length:20},randomUUID),purpose:'voice',documentAction:'store'};
 assert.deepEqual(JSON.parse(sophiaRequest('submit',input).body),input);
 assert.equal(sophiaRequest('submit',{...input,documentIds:undefined}),null);
});

test('decisão de cadastro aceita a lista de itens retirados do lote, limitada e sem campos extras',()=>{
 const ids={conversationId:randomUUID(),requestId:randomUUID()};
 const path=`/v1/sophia/conversations/${ids.conversationId}/record-changes/${ids.requestId}`;
 assert.deepEqual(sophiaRequest('decideRecordChange',{...ids,decision:'apply'}),{method:'POST',path,body:'{"decision":"apply"}'});
 assert.deepEqual(sophiaRequest('decideRecordChange',{...ids,decision:'apply',skip:['2','4']}),{method:'POST',path,body:'{"decision":"apply","skip":["2","4"]}'});
 assert.equal(sophiaRequest('decideRecordChange',{...ids,decision:'apply',skip:['x']}),null);
 assert.equal(sophiaRequest('decideRecordChange',{...ids,decision:'apply',skip:Array.from({length:51},(_,index)=>String(index+1))}),null);
 assert.equal(sophiaRequest('decideRecordChange',{...ids,decision:'apply',actorId:randomUUID()}),null);
});

test('transporte leva o provedor escolhido no chat e lista os provedores',()=>{
 const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Olá'};
 assert.equal(JSON.parse(sophiaRequest('submit',{...input,provider:'anthropic'}).body).provider,'anthropic');
 for(const provider of ['','OpenAI','x'.repeat(30),1,'a b'])assert.equal(sophiaRequest('submit',{...input,provider}),null);
 assert.deepEqual(sophiaRequest('providers',undefined),{path:'/v1/sophia/providers',method:'GET'});
 assert.equal(sophiaRequest('providers',{extra:1}),null);
});
