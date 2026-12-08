import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {sophiaReducer,createSophiaSession}=require('../../dist-electron/shared/sophia-workspace.js');

test('a conversation follows up to three requests at once, and each reply settles only its own',()=>{
 let state=createSophiaSession('chat');
 for(const id of ['a','b','c']){state=sophiaReducer(state,{type:'send',conversationId:'chat',messageId:id,text:'pedido '+id});state=sophiaReducer(state,{type:'pending',id:'chat',requestId:id});}
 assert.deepEqual(state.conversations[0].running,['a','b','c']);assert.equal(state.conversations[0].pending,'c');
 // The middle one finishes first; the others go on and the newest stays the pending one.
 state=sophiaReducer(state,{type:'received',id:'chat',requestId:'b',text:'feito b'});
 assert.deepEqual(state.conversations[0].running,['a','c']);assert.equal(state.conversations[0].pending,'c');
 state=sophiaReducer(state,{type:'settled',id:'chat',requestId:'c'});
 assert.deepEqual(state.conversations[0].running,['a']);assert.equal(state.conversations[0].pending,'a');
 state=sophiaReducer(state,{type:'received',id:'chat',requestId:'a',text:'feito a'});
 assert.deepEqual(state.conversations[0].running,[]);assert.equal(state.conversations[0].pending,null);
});
test('loading a conversation restores all of its requests in progress',()=>{
 let state=createSophiaSession('chat');
 state=sophiaReducer(state,{type:'loaded',detail:{id:'chat',title:'T',updatedAt:'',activeRequestId:'y',activeRequestIds:['x','y'],messages:[],beforeTurn:null}});
 assert.deepEqual(state.conversations[0].running,['x','y']);assert.equal(state.conversations[0].pending,'y');
});

test('the voice sends the action confirmed for the files (treat or store) with the attachments, and nothing else',()=>{
 const {sophiaRequest}=require('../../dist-electron/shared/sophia.js');
 const ids={conversationId:'11111111-1111-4111-8111-111111111111',requestId:'22222222-2222-4222-8222-222222222222'};
 const files=['33333333-3333-4333-8333-333333333333'];
 assert.ok(sophiaRequest('submit',{...ids,message:'',documentIds:files,purpose:'voice',documentAction:'treat'}));
 assert.equal(sophiaRequest('submit',{...ids,message:'oi',documentAction:'treat'}),null);
 assert.equal(sophiaRequest('submit',{...ids,message:'',documentIds:files,documentAction:'delete'}),null);
});
