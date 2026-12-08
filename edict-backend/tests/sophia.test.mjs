import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sophiaFlow} from '../dist/agents/flows.js';
import {compactContext} from '../dist/agents/memory.js';

const decision=(text,extra={})=>({kind:'reply',text,delegations:[],sourceIds:[],handoff:null,...extra});
const output=value=>({text:JSON.stringify(value),model:'fixture',inputTokens:2,outputTokens:1});
function context(name='Colaborador',text='Olá') {
 const input={requestId:randomUUID(),conversationId:randomUUID(),message:text};
 return {actor:{id:randomUUID(),authId:randomUUID(),name,role:'admin'},input,
 context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text,createdAt:new Date().toISOString(),reply:null}]},
 signal:new AbortController().signal,authorize:async()=>{},saveSummary:async()=>{},specialists:[]};
}
test('Sophia answers normal conversation directly with structured, server-bound identity',async()=>{
 let call;const ctx=context();
 const result=await sophiaFlow({respond:async value=>{call=value;return output(decision('Oi! Vamos nessa.'));}}).run(ctx);
 assert.equal(call.model,'terra');assert.ok(call.schema);assert.match(call.instructions,/calor humano/);assert.match(call.instructions,/ortografia, acentuação e concordância/);assert.match(call.instructions,/não os consulte, deduza ou apresente/);
 assert.match(call.instructions,/Memória guarda um fato, preferência ou regra/);
 assert.match(call.instructions,/Criar um treinamento é registrar o passo a passo/);
 assert.match(call.instructions,/Construir uma habilidade é definir instruções reutilizáveis/);
 assert.match(call.instructions,/respondida sem consultar registros ou propor gravação/);
 assert.equal(result.reply.conversationId,ctx.input.conversationId);assert.equal(result.reply.requestId,ctx.input.requestId);
 assert.equal(result.reply.kind,'reply');assert.equal(result.text,'Oi! Vamos nessa.');
});
test('by voice the Sophia can ask the app to open the window to send files; the text chat has no such field',async()=>{
 const ctx=context();ctx.input={...ctx.input,purpose:'voice'};let call;
 const result=await sophiaFlow({respond:async value=>{call=value;return output({...decision('Vou abrir a janela, pode arrastar os arquivos.'),requestFiles:{client:'Israel Kessler Ramos',action:'treat'},endConversation:false});}}).run(ctx);
 assert.deepEqual(result.reply.requestFiles,{client:'Israel Kessler Ramos',action:'treat'});
 assert.match(call.instructions,/Entender:.*Resolver:.*Executar:.*Concluir:/s);
 // Without a confirmed client and action, the window does not open.
 const none=await sophiaFlow({respond:async()=>output({...decision('De qual cliente são os arquivos?'),requestFiles:null,endConversation:false})}).run(ctx);
 assert.equal(none.reply.requestFiles,undefined);
 // A goodbye understood from the context ends the voice conversation after the reply.
 const bye=await sophiaFlow({respond:async()=>output({...decision('Tchau! Até mais.'),requestFiles:null,endConversation:true})}).run(ctx);
 assert.equal(bye.reply.endConversation,true);assert.ok(call.schema.shape.requestFiles);assert.match(call.instructions,/requestFiles/);
 let textCall;await sophiaFlow({respond:async value=>{textCall=value;return output(decision('Oi'));}}).run(context());
 assert.equal(textCall.schema.shape.requestFiles,undefined);
});
test('Sophia delegates only to an available specialist and includes confirmed sources',async()=>{
 const ctx=context(),calls=[];let invoked=0;
 ctx.specialists=[{id:'profile',description:'Perfil',run:async()=>{invoked++;return {specialistId:'profile',text:'Perfil confirmado',sources:[{id:'profile-record',label:'Perfil'}]};}}];
 const provider={respond:async call=>{calls.push(call);return output(calls.length===1?decision('',{kind:'delegate',delegations:[{specialistId:'profile',request:'Consultar perfil'}]}):decision('Perfil recebido',{sourceIds:['profile-record']}));}};
 const result=await sophiaFlow(provider).run(ctx);
 assert.equal(invoked,1);assert.equal(calls.length,2);assert.match(JSON.stringify(calls[1].input),/Perfil confirmado/);
 assert.equal(result.reply.sources[0].id,'profile-record');assert.equal(result.inputTokens,4);
});
test('Sophia refuses unknown tools, invented references and malformed structured responses',async()=>{
 for(const value of [
  decision('',{kind:'delegate',delegations:[{specialistId:'invented',request:'Fazer algo'}]}),
  decision('Resultado',{sourceIds:['invented']}),
  {text:'Missing required fields'},
 ]) await assert.rejects(sophiaFlow({respond:async()=>output(value)}).run(context()));
});
test('parallel graph executions never share messages or actor context',async()=>{
 const seen=[];
 const provider={respond:async call=>{seen.push(call);await new Promise(resolve=>setTimeout(resolve,5));return output(decision(call.input.at(-1).content));}};
 const flow=sophiaFlow(provider);
 const [a,b]=await Promise.all([flow.run(context('Pessoa A','Contexto A')),flow.run(context('Pessoa B','Contexto B'))]);
 assert.equal(a.text,'Contexto A');assert.equal(b.text,'Contexto B');
 for(const call of seen) assert.equal(JSON.stringify(call.input).includes('Contexto A')&&JSON.stringify(call.input).includes('Contexto B'),false);
});
test('handoff is an attributed draft, never a delivery or access to the source conversation',async()=>{
 const ctx=context(),source=ctx.context.messages[0].id;
 const result=await sophiaFlow({respond:async()=>output(decision('Resumo preparado.',{kind:'handoff_draft',handoff:{recipientName:'João',summary:'Conclusão selecionada.',sourceMessageIds:[source]}}))}).run(ctx);
 assert.equal(result.reply.handoff.status,'draft');assert.match(result.text,/ainda não enviado/);
 await assert.rejects(sophiaFlow({respond:async()=>output(decision('Resumo',{kind:'handoff_draft',handoff:{recipientName:'João',summary:'Privado',sourceMessageIds:[randomUUID()]}}))}).run(ctx),/invalid_model_reference/);
});
test('incremental memory preserves recent turns, saves a boundary and does not remove original messages',async()=>{
 const ctx=context().context;
 ctx.messages=Array.from({length:19},(_,index)=>({id:randomUUID(),requestId:randomUUID(),turn:Math.floor(index/2)+1,role:index%2?'assistant':'user',text:'turn-'+(Math.floor(index/2)+1),createdAt:new Date().toISOString(),reply:null}));
 const original=structuredClone(ctx);let saved,call;
 const compact=await compactContext({respond:async value=>{call=value;return output({summary:'Memória fiel'});}},ctx,new AbortController().signal,async(...args)=>{saved=args;});
 assert.equal(call.model,'luna');assert.deepEqual(saved,['Memória fiel',2,0]);
 assert.equal(compact.context.messages[0].turn,3);assert.equal(compact.context.messages.at(-1).turn,10);
 assert.deepEqual(ctx,original);assert.equal(compact.context.summary,'Memória fiel');
});
