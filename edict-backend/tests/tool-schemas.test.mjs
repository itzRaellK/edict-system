import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {zodTextFormat} from 'openai/helpers/zod';
import {documentPreparationAgent} from '../dist/agents/document-quality.js';
import {clientFolderSave,clientFolderConsult} from '../dist/agents/client-folder.js';

// Every tool request goes inside the structured output of the main call: a schema the API refuses breaks every reply.
test('document and client folder tool requests are accepted by the structured output format',()=>{
 const id=randomUUID(),scope={actor:{id:randomUUID(),authId:randomUUID()},signal:new AbortController().signal,authorize:async()=>{},conversationId:randomUUID()};
 const messages=['Trate e salve na pasta do cliente 529.982.247-25'];
 const tools=[
  documentPreparationAgent({respond:async()=>{throw new Error('unused');}},scope,[{id:'document:'+id,label:'a.pdf'}],async()=>{throw new Error('unused');},async()=>[],messages),
  clientFolderSave({openOriginal:async()=>{},discardOriginal:async()=>{}},{deliver:async()=>{},clientsByName:async()=>[]},scope,[{id,name:'a.pdf'}],messages,()=>{},async()=>{}),
  ...clientFolderConsult({find:async()=>{},clientsByName:async()=>[]},{clientContext:async()=>{}},scope,messages),
 ];
 for(const tool of tools)assert.doesNotThrow(()=>zodTextFormat(tool.requestSchema,'request'),tool.id);
});
