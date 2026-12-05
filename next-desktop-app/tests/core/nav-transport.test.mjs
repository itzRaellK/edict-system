import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {navRequest} from '../../dist-electron/shared/nav.js';
import {createNavSession,navReducer} from '../../dist-electron/shared/nav-workspace.js';
test('Nav IPC allows bounded operations and never caller-selected destinations, roles or credentials',()=>{
 const ids={conversationId:randomUUID(),requestId:randomUUID()};
 assert.ok(navRequest('submit',{...ids,message:'Olá'}));
 assert.match(navRequest('status',ids).path,/&wait=true$/);
 assert.equal(navRequest('status',{...ids,wait:false}).path.includes('wait='),false);
 assert.equal(navRequest('status',{...ids,wait:'false'}),null);
 for(const input of [{...ids,message:'Olá',token:'secret'},{...ids,message:'Olá',actor:'another-user'},{...ids,message:'a'.repeat(12001)}, {...ids,message:'Olá',url:'https://example.org'}, {...ids,messages:[],message:'Olá'}])assert.equal(navRequest('submit',input),null);
 assert.equal(navRequest('get',{conversationId:'../private'}),null);
 assert.equal(navRequest('get',{conversationId:ids.conversationId,beforeTurn:0}),null);
 assert.equal(navRequest('list',{after:'a'.repeat(301)}),null);
});
test('late replies target their source conversation and do not overwrite the selected draft',()=>{
 let state=createNavSession('a');
 for(const action of [{type:'draft',text:'Pergunta A'},{type:'send',messageId:'request-a'},{type:'pending',id:'a',requestId:'request-a'},{type:'create-conversation',id:'b'},{type:'draft',text:'Rascunho B'}])state=navReducer(state,action);
 const reply={type:'received',id:'a',requestId:'request-a',text:'Resposta A'};
 state=navReducer(state,reply);state=navReducer(state,reply);
 assert.equal(state.activeId,'b');assert.equal(state.conversations[1].draft,'Rascunho B');
 assert.equal(state.conversations[0].messages.filter(message=>message.role==='assistant').length,1);
 assert.equal(state.conversations[1].messages.length,0);
 assert.equal(state.conversations[0].pending,null);
 state=navReducer(state,{type:'pending',id:'a',requestId:'new-request'});
 state=navReducer(state,reply);
 assert.equal(state.conversations[0].pending,'new-request');
});
test('loading persisted history keeps local drafts and associates an unfinished request',()=>{
 let state=navReducer(createNavSession('a'),{type:'draft',text:'Em edição'});
 state=navReducer(state,{type:'loaded',detail:{id:'a',title:'No banco',messages:[],activeRequestId:'running',beforeTurn:10,updatedAt:new Date().toISOString()}});
 assert.equal(state.conversations[0].draft,'Em edição');assert.equal(state.conversations[0].pending,'running');
 assert.equal(state.conversations[0].remote,true);
});


test('Nav batch inactivation accepts bounded unique conversation IDs only',()=>{
 const conversationIds=[randomUUID(),randomUUID()];const request=navRequest('inactivate',{conversationIds});
 assert.equal(request.path,'/v1/nav/conversations/delete');assert.deepEqual(JSON.parse(request.body),{conversationIds});
 for(const payload of [{conversationIds:[]},{conversationIds:['bad']},{conversationIds:[conversationIds[0],conversationIds[0]]},{conversationIds,conversationId:conversationIds[0]},{conversationIds,ownerId:randomUUID()}])assert.equal(navRequest('inactivate',payload),null);
});


test('workspace transport forbids owner/approval injection and never sends drafts',()=>{
 const id=randomUUID();assert.ok(navRequest('saveFolder',{id,name:'Folder'}));
 assert.equal(navRequest('saveFolder',{id,name:'Folder',ownerId:id}),null);
 assert.equal(navRequest('saveWorkspace',{conversationId:id,draft:'Draft'}),null);
 assert.equal(navRequest('saveWorkspace',{conversationId:id,draft:'Draft',previousDraft:''}),null);
 assert.ok(navRequest('saveWorkspace',{conversationId:id,folderId:null}));
 assert.equal(navRequest('saveMemory',{id,content:'Preference',confirmed:false}),null);
 assert.equal(navRequest('setMemory',{id,action:'delete'}),null);
 assert.equal(navRequest('memories',{ownerId:id}),null);
});


test('memory transport supports scoped pagination and long content without caller publication flags',()=>{
 const id='00000000-0000-4000-8000-000000000123';
 assert.equal(navRequest('getMemory',{id}).method,'GET');
 const page=navRequest('memories',{scope:'organization',state:'pending',search:'rule',after:'cursor'});
 assert.ok(page.path.includes('scope=organization'));assert.ok(page.path.includes('search=rule'));assert.ok(page.path.includes('after=cursor'));
 assert.ok(navRequest('saveMemory',{id,scope:'organization',content:'x'.repeat(32000)}));
 assert.equal(navRequest('saveMemory',{id,scope:'organization',content:'x'.repeat(32001)}),null);
 assert.equal(navRequest('saveMemory',{id,content:'Rule',confirmed:true}),null);
 assert.equal(navRequest('memories',{scope:'all',ownerId:id}),null);
});


test('transporte aceita anexo sem texto, limita IDs e preserva o contrato de texto sem anexos',()=>{
 const input={requestId:randomUUID(),conversationId:randomUUID(),message:'',documentIds:[randomUUID()]};assert.equal(JSON.parse(navRequest('submit',input).body).message,'');
 for(const documentIds of [[],[input.documentIds[0],input.documentIds[0]],['https://example.org/private'],Array.from({length:6},randomUUID)])assert.equal(navRequest('submit',{...input,documentIds}),null);
 assert.equal(navRequest('submit',{...input,documentIds:undefined}),null);const old=JSON.parse(navRequest('submit',{requestId:input.requestId,conversationId:input.conversationId,message:'Olá'}).body);assert.equal(Object.hasOwn(old,'documentIds'),false);
});
