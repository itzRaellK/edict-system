import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sophiaFlow} from '../dist/agents/flows.js';
import {compactContext} from '../dist/agents/memory.js';

// Both prompt layouts: 'cached' (default) takes the request of a delegation as a JSON string and appends the turn data and
// the corrections at the end of the input; 'current' takes the request as an object.
const asRequest=(layout,value)=>layout==='cached'?JSON.stringify(value):value;
const inputText=call=>call.input.map(item=>typeof item.content==='string'?item.content:JSON.stringify(item.content)).join('\n');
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
 assert.equal(call.model,'strong');assert.ok(call.schema);assert.match(call.instructions,/calor humano/);assert.match(call.instructions,/ortografia, acentuação e concordância/);assert.match(call.instructions,/não os consulte, deduza ou apresente/);
 assert.match(call.instructions,/Memória guarda um fato, preferência ou regra/);
 assert.match(call.instructions,/Criar um treinamento é registrar o passo a passo/);
 assert.doesNotMatch(call.instructions,/skill|construir uma habilidade/i);
 assert.match(call.instructions,/respondida sem consultar registros ou propor gravação/);
 assert.equal(result.reply.conversationId,ctx.input.conversationId);assert.equal(result.reply.requestId,ctx.input.requestId);
 assert.equal(result.reply.kind,'reply');assert.equal(result.text,'Oi! Vamos nessa.');
});
test('by voice the Sophia can ask the app to open the window to send files; the text chat has no such field',async()=>{
 const ctx=context();ctx.input={...ctx.input,purpose:'voice'};let call;
 const result=await sophiaFlow({respond:async value=>{call=value;return output({...decision('Vou abrir a janela, pode arrastar os arquivos.'),requestFiles:{client:'Teodoro Ferrante Ramos',action:'treat'},endConversation:false});}}).run(ctx);
 assert.deepEqual(result.reply.requestFiles,{client:'Teodoro Ferrante Ramos',action:'treat'});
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
test('a long document keeps its per-page usage out of the reply context and counts every call',async()=>{
 const ctx=context('Colaborador','Trate este PDF.'),calls=[];
 const usage=Array.from({length:376},()=>({model:'fixture-vision-gguf-for-per-page-ocr',inputTokens:31,outputTokens:7}));
 assert.ok(JSON.stringify(usage).length>20000);
 ctx.specialists=[{id:'document_prepare',kind:'agent',description:'Preparar PDF',run:async()=>({
  contractVersion:1,specialistId:'document_prepare',status:'completed',text:'Um PDF foi guardado.',sources:[],usage,
 })}];
 const result=await sophiaFlow({respond:async call=>{
  calls.push(call);
  return output(calls.length===1?decision('',{kind:'delegate',delegations:[{specialistId:'document_prepare',request:'Preparar o PDF'}]}):decision('O PDF foi guardado.'));
 }}).run(ctx);
 assert.equal(calls.length,2);
 assert.match(JSON.stringify(calls[1].input),/Um PDF foi guardado/);
 assert.doesNotMatch(JSON.stringify(calls[1].input),/fixture-vision-gguf-for-per-page-ocr/);
 assert.equal(result.inputTokens,376*31+4);
 assert.equal(result.outputTokens,376*7+2);
 assert.equal(result.usage.length,378);
});
test('Sophia refuses unknown tools, invented references and malformed structured responses',async()=>{
 for(const value of [
  decision('',{kind:'delegate',delegations:[{specialistId:'invented',request:'Fazer algo'}]}),
  decision('Resultado',{sourceIds:['invented']}),
  {text:'Missing required fields'},
 ]) await assert.rejects(sophiaFlow({respond:async()=>output(value)}).run(context()));
});
for(const layout of ['current','cached'])test(`parallel graph executions never share messages or actor context (${layout})`,async()=>{
 const seen=[];
 const provider={respond:async call=>{seen.push(call);await new Promise(resolve=>setTimeout(resolve,5));return output(decision(/Contexto [AB]/.exec(inputText(call))[0]));}};
 const flow=sophiaFlow(provider,{layout});
 const [a,b]=await Promise.all([flow.run(context('Pessoa A','Contexto A')),flow.run(context('Pessoa B','Contexto B'))]);
 assert.equal(a.text,'Contexto A');assert.equal(b.text,'Contexto B');
 for(const call of seen) assert.equal(JSON.stringify(call.input).includes('Contexto A')&&JSON.stringify(call.input).includes('Contexto B'),false);
});
for(const layout of ['current','cached'])test(`an independent question recovers from an invalid decision while a document is being saved (${layout})`, {timeout:5000}, async()=>{
 const document=context('Colaborador','Trate e guarde o documento fictício.');
 const question=context('Colaborador','O que é um treinamento?');
 const questionMessage={...question.context.messages[0],turn:2};
 question.actor=document.actor;
 question.input.conversationId=document.input.conversationId;
 question.context.messages=[...document.context.messages,questionMessage];
 question.facts=[{text:'O tratamento e a gravação deste documento estão em andamento.',sources:[]}];
 const saving=Promise.withResolvers(),release=Promise.withResolvers();
 let saves=0,waits=0,documentDecisions=0,questionDecisions=0;
 document.specialists=[{id:'document_preparation',description:'Trata e guarda o documento.',run:async()=>{
  saves++;saving.resolve();await release.promise;
  return {specialistId:'document_preparation',text:'Documento guardado.',sources:[]};
 }}];
 question.specialists=[{id:'request_wait',description:'Aguarda um pedido dependente.',run:async()=>{
  waits++;return {specialistId:'request_wait',text:'Concluído.',sources:[]};
 }}];
 const flow=sophiaFlow({respond:async call=>{
  // The message ids go to the instructions ('current') or to the turn data at the end of the input ('cached').
  if((call.instructions+inputText(call)).includes(questionMessage.id)){
   questionDecisions++;
   if(questionDecisions===1)return output(decision('Um treinamento registra como o escritório faz algo.',{
    delegations:[{specialistId:'request_wait',request:document.input.requestId}],
   }));
   assert.match(call.instructions+inputText(call),/A decisão anterior foi rejeitada/);
   return output(decision('Um treinamento registra como o escritório faz algo.'));
  }
  documentDecisions++;
  if(documentDecisions===1)return output(decision('',{kind:'delegate',delegations:[{specialistId:'document_preparation',request:'Tratar e guardar.'}]}));
  if(documentDecisions===2)return output(decision('  '));
  assert.match(JSON.stringify(call.input),/Documento guardado/);
  return output(decision('Documento guardado.'));
 }},{layout});
 const ongoing=flow.run(document);
 try{
  await saving.promise;
  const answer=await flow.run(question);
  assert.equal(answer.text,'Um treinamento registra como o escritório faz algo.');
  assert.equal(answer.reply.requestId,question.input.requestId);
  assert.equal(answer.inputTokens,4);
  assert.equal(waits,0);
  assert.equal(documentDecisions,1);
 }finally{
  release.resolve();
  const saved=await ongoing;
  assert.equal(saved.text,'Documento guardado.');
  assert.equal(saved.reply.requestId,document.input.requestId);
  assert.equal(saved.inputTokens,6);
  assert.equal(saves,1);
 }
});
test('an invalid decision stays rejected after the one authorized correction', async()=>{
 const ctx=context();
 let calls=0,authorizations=0;
 ctx.authorize=async()=>{authorizations++;};
 const flow=sophiaFlow({respond:async()=>{calls++;return output(decision('',{kind:'delegate'}));}});
 await assert.rejects(flow.run(ctx),/invalid_model_response/);
 assert.equal(calls,2);
 assert.equal(authorizations,2);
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
 assert.equal(call.model,'fast');assert.deepEqual(saved,['Memória fiel',2,0]);
 assert.equal(compact.context.messages[0].turn,3);assert.equal(compact.context.messages.at(-1).turn,10);
 assert.deepEqual(ctx,original);assert.equal(compact.context.summary,'Memória fiel');
});
