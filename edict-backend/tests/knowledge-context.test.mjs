import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {Trainings} from '../dist/trainings.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {loadPublishedGuidance} from '../dist/agents/knowledge-context.js';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {extract} from '../dist/document-processing/extract.js';

test('chat review receives its training and reads the PDF through the real document tool before citing both',async()=>{
 const actor={id:randomUUID(),authId:randomUUID(),name:'Pessoa de teste'};
 const documentId=randomUUID(),trainingId=randomUUID(),conversationId=randomUUID(),requestId=randomUUID();
 const draft={id:'document:'+documentId,label:'minuta.pdf'},training={id:'training:'+trainingId,label:'Revisão de comunicados'};
 const guidance={title:training.label};
 const input={conversationId,requestId,documentIds:[documentId],message:'Revise a minuta usando o treinamento Revisão de comunicados.'};
 const manuscript='A equipe de suporte cuidará dos pedidos. Dúvidas pelo canal Avisos Internos.';
 const checklist='Confira mudança, data de início, responsável e canal de dúvidas.';
 const pdf=await PDFDocument.create();
 pdf.addPage().drawText(manuscript,{x:40,y:700,size:11});
 const extraction=await extract(Buffer.from(await pdf.save()),'pdf',AbortSignal.timeout(10000));
 let reads=0,coordinatorCalls=0,specialistCalls=0,stored;
 const archive=new DocumentArchive({query:async(sql,values)=>{
  assert.match(sql,/FROM documents\.document_overview/);
  assert.deepEqual(values,[documentId,actor.id]);
  reads++;
  return {rows:[{name:draft.label,retention:'chat',conversation_id:conversationId,processing_state:'ready',extraction}]};
 }},{},{});
 const trainings=new Trainings({query:async(sql,params)=>{
  if(sql.includes('source_conversation_id'))return {rows:[]};
  if(sql.includes('WITH search')){
   assert.match(sql,/published_at IS NOT NULL/);
   assert.equal(params[1],training.label);
   return {rows:[{id:trainingId,title:training.label,understanding:checklist}]};
  }
  assert.match(sql,/WHERE t\.id=\$1 AND t\.status='active'.*published_at IS NOT NULL/);
  assert.deepEqual(params,[trainingId]);
  return {rows:[{id:trainingId,title:training.label,understanding:checklist,questions:[],updated_at:'2026-12-08T14:00:00Z'}]};
 }},{});
 const response=decision=>({text:JSON.stringify(decision),model:'fixture',inputTokens:1,outputTokens:1});
 const provider={respond:async call=>{
  if(call.schemaName==='sophia_response'){
   if(++coordinatorCalls===1){
    return response({kind:'delegate',text:'',sourceIds:[],handoff:null,
     delegations:[{specialistId:'trained_task',request:{objective:'Conferir a minuta com a orientação indicada.',guidance}}]});
   }
   assert.match(JSON.stringify(call.input),/A data de início está ausente/);
   return response({kind:'reply',text:'A data de início está ausente na minuta, conforme a revisão de comunicados.',
    delegations:[],sourceIds:[draft.id,training.id],handoff:null});
  }
  const context=JSON.parse(call.input[0].content);
  assert.equal(context.guidance.status,'available');
  assert.equal(context.guidance.revision,'2026-12-08T14:00:00Z');
  assert.match(context.guidance.content,/data de início/);
  assert.deepEqual(context.guidance.sources,[training]);
  if(++specialistCalls===1){
   assert.equal(reads,0);
   assert.equal(call.schema.safeParse({kind:'result',text:'A minuta foi conferida.',toolCalls:[],sourceIds:[training.id]}).success,false);
   const decision={kind:'tools',text:'',sourceIds:[training.id],toolCalls:[{toolId:'document_read',request:{id:documentId,offset:0}}]};
   assert.equal(call.schema.safeParse(decision).success,true);
   assert.equal(call.schema.safeParse({...decision,toolCalls:[{toolId:'document_read',request:documentId}]}).success,false);
   return response(decision);
  }
  assert.equal(reads,1);
  const document=JSON.parse(context.evidence[0].text);
  assert.equal(document.coverage,'full');
  assert.equal(document.text,'[Página 1]\n'+manuscript);
  return response({kind:'result',text:'A data de início está ausente. A equipe e o canal foram informados.',
   toolCalls:[],sourceIds:[draft.id,training.id]});
 }};
 const runtime=new AgentRuntime(sophiaFlow(provider),{
  trainings,profile:async()=>actor,
  documents:{
   context:async(_owner,_id,ids)=>{assert.deepEqual(ids,[documentId]);return {facts:[{text:'Minuta anexada.',sources:[draft]}],usage:[]};},
   tools:archive.tools.bind(archive),
   discardProcessed:async()=>{},
  },
  conversations:{
   prepare:async()=>({actor,organization:{...actor,sectorLeaders:[],unitManagers:[]},
    context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId,turn:1,role:'user',text:input.message,reply:null}]}}),
   finish:async(_actor,_input,result)=>{stored=result;},
   fail:async()=>{},
  },
 },10000,provider);
 const result=await runtime.run({actorId:actor.id,authId:actor.authId,input,fingerprint:'fixture'});
 assert.match(result.text,/data de início está ausente/);
 assert.deepEqual(stored.reply.sources,[draft,training]);
 assert.equal(coordinatorCalls,2);
 assert.equal(specialistCalls,2);
});

test('named guidance refuses ambiguous or withdrawn records and bounds the initial excerpt',async()=>{
 const id=randomUUID(),otherId=randomUUID(),title='Revisão de comunicados';
 const request={title};
 const source={id:'training:'+id,label:title},signal=AbortSignal.timeout(5000);
 const content='A'.repeat(5000);
 const message='Use o treinamento Revisão de comunicados.';
 let items=[{id,title},{id:otherId,title}],complete=true,withdrawn=false,reads=0,searches=0;
 const tools=[
  {id:'find_training',run:async()=>{searches++;return {text:JSON.stringify({items,complete}),sources:[]};}},
  {id:'read_training',run:async()=>{
   reads++;
   if(withdrawn)throw new Error('Document not found');
   return {text:JSON.stringify({content,totalCharacters:content.length}),sources:[source]};
  }},
 ];
 assert.equal((await loadPublishedGuidance(request,tools,signal,'Revise a minuta.')).status,'unavailable');
 assert.equal(searches,0);
 assert.equal((await loadPublishedGuidance(request,tools,signal,message)).status,'unavailable');
 assert.equal(reads,0);
 items=[{id,title}];complete=false;
 assert.equal((await loadPublishedGuidance(request,tools,signal,message)).status,'unavailable');
 assert.equal(reads,0);
 complete=true;withdrawn=true;
 assert.equal((await loadPublishedGuidance(request,tools,signal,message)).status,'unavailable');
 withdrawn=false;
 const result=await loadPublishedGuidance(request,tools,signal,message);
 assert.equal(result.status,'available');
 assert.equal(result.content.length,4000);
 assert.equal(result.nextOffset,4000);
 assert.deepEqual(result.sources,[source]);
});
