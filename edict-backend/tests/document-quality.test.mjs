import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument,degrees} from 'pdf-lib';
import {DocumentQuality} from '../dist/document-processing/quality.js';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {documentPreparationAgent,documentQualityAgent} from '../dist/agents/document-quality.js';
import {ServiceError} from '../dist/errors.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {documentPipeline} from '../dist/document-processing/quality.js';
// The vision path, as before the etapa 10: these synthetic PDFs have a text layer the triage would read instead of the vision.
Object.assign(documentPipeline,{nativeText:false,dossier:false,transcription:false});

// Both prompt layouts: 'cached' (default) takes the request of a delegation as a JSON string and appends the turn data and
// the corrections at the end of the input; 'current' takes the request as an object.
const asRequest=(layout,value)=>layout==='cached'?JSON.stringify(value):value;
const inputText=call=>call.input.map(item=>typeof item.content==='string'?item.content:JSON.stringify(item.content)).join('\n');
const usage={model:'fixture',inputTokens:2,outputTokens:1};
async function pdfInput(){
  const pdf=await PDFDocument.create();
  for(let i=0;i<4;i++)pdf.addPage();
  pdf.getPage(0).setRotation(degrees(90));
  return {id:randomUUID(),name:'lote.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes:Buffer.from(await pdf.save())};
}
const page=(page,type,rotationCorrection,findings=[])=>({page,type,rotationCorrection,identification:type,findings,holder:{name:null,document:null}});
const reviewed={pages:[
  page(1,'CNH',270,[{kind:'blurred',detail:'Foco suave no número, ainda legível.'}]),page(2,'CNH',0),page(3,'Conta de luz',0),
  page(4,'',null,[{kind:'unreadable',detail:'Texto ilegível no canto inferior.'}]),
]};
const grouping={documents:[{type:'CNH',pages:[1,2]},{type:'Conta de luz',pages:[3]}],reviewPages:[4]};
const output=value=>({...usage,text:JSON.stringify(value)});
const scope=()=>({signal:AbortSignal.timeout(10000),authorize:async()=>{}});
const fakeCpf='00000000000';

test('the same attachment can reuse completed visual evidence in another treatment',async()=>{
 const source=await pdfInput(),saved=new Map();
 let visualCalls=0;
 const runner={respond:async call=>{
  visualCalls++;
  const requested=JSON.parse(call.input[0].content[1].text).originalPages;
  return output({pages:reviewed.pages.filter(page=>requested.includes(page.page))});
 }};
 const checkpoints={read:async key=>saved.get(key),write:async(key,value)=>{saved.set(key,value);}};
 await new DocumentQuality(runner).analyze(source,{...scope(),checkpoints});
 assert.equal(visualCalls,4);
 const id=randomUUID();
 const retried=await new DocumentQuality(runner).analyze({...source,id},{...scope(),checkpoints,beforeVision:async()=>assert.fail('inspection was already completed')});
 assert.equal(visualCalls,4);
 assert.deepEqual(retried.report.pages,reviewed.pages);
 assert.equal(retried.report.source.id,id);
});

test('passport visual check names the identified person and allows an unidentified passport',async()=>{
 const pdf=await PDFDocument.create();
 pdf.addPage();
 const source={id:randomUUID(),name:'passaporte-ficticio.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes:Buffer.from(await pdf.save())};
 const options={cpf:'52998224725',clientName:'Lia Costa Prado'};
 for(const [fields,expected] of [
  [{givenNames:'Lia Costa',surname:'Prado',printedCpf:null},'Lia Costa Prado'],
  [{givenNames:'Marta',surname:'Souza',printedCpf:null},'Marta Souza'],
  [{givenNames:null,surname:null,printedCpf:null},null],
 ]){
  const calls=[];
  const quality=new DocumentQuality({respond:async call=>{
   calls.push(call.schemaName);
   if(call.schemaName==='document_passport_holder'){
    assert.match(call.instructions,/Surname/);
    assert.equal(call.input[0].content[0].type,'input_file');
    return output(fields);
   }
   if(call.schemaName==='document_quality_grouping')return output({documents:[{type:'Passaporte',pages:[1]}],reviewPages:[]});
   return output({pages:[{...page(1,'Passaporte',0),holder:{name:'Nome lido errado',document:'AB12345678901'}}]});
  }});
  const result=await quality.preparePdf(source,options.cpf,scope(),{clientName:options.clientName,acceptHeld:true});
  assert.deepEqual(calls,['document_quality_pages','document_quality_grouping','document_passport_holder']);
  assert.equal(result.held.length,0);
  assert.equal(result.documents.length,1);
  assert.equal(result.report.pages[0].holder.name,expected);
  assert.equal(result.documents[0].name,'529.982.247-25 - Passaporte'+(expected?' - '+expected:'')+'.pdf');
 }
});

test('visual quality retries a truncated page with a short structured answer and preserves page order',async()=>{
  const requests=[];
  const identification='O campo está legível na margem superior. '.repeat(30).trim();
  const findings=Array.from({length:6},(_,index)=>({kind:'cropped',detail:`Linha ${index+1}. ${identification}`}));
  const quality=new DocumentQuality({respond:async call=>{
    assert.equal(call.maxOutputTokens,null);
    const {originalPages:[number]}=JSON.parse(call.input[0].content[1].text);
    requests.push([number,call.schemaName]);
    if(number===2&&call.schemaName==='document_quality_pages')throw new ServiceError('model_incomplete',502);
    const inspected=reviewed.pages[number-1];
    return output({pages:[number===2?{...inspected,identification,findings}:inspected]});
  }},'single-4','vision');
  const {report}=await quality.analyze(await pdfInput(),scope());
  assert.deepEqual(report.pages.map(entry=>entry.page),[1,2,3,4]);
  assert.deepEqual(requests.filter(([number])=>number===2),[[2,'document_quality_pages'],[2,'document_quality_page_brief']]);
  assert.equal(report.pages[1].identification,identification);
  assert.deepEqual(report.pages[1].findings,findings);
  assert.equal(requests.length,5);
});

test('inspection batches preserve page mapping and retry only missing or duplicate pages',async()=>{
  const requests=[];
  const quality=new DocumentQuality({respond:async call=>{
    const [visual,metadata]=call.input[0].content;
    const {originalPages,displayedPdfRotations}=JSON.parse(metadata.text);
    const block=await PDFDocument.load(Buffer.from(visual.file_data.split(',')[1],'base64'));
    assert.equal(block.getPageCount(),originalPages.length);
    assert.deepEqual(block.getPages().map(page=>page.getRotation().angle),displayedPdfRotations);
    requests.push(originalPages);
    return output({pages:originalPages.length===4?[reviewed.pages[0],reviewed.pages[1],reviewed.pages[1],reviewed.pages[3]]
      :originalPages.map(number=>reviewed.pages[number-1])});
  }},'batch-4');
  const progress=[];
  const result=await quality.analyze(await pdfInput(),{...scope(),progress:({pages})=>progress.push(pages.completed)});
  assert.deepEqual(requests,[[1,2,3,4],[2],[3]]);
  assert.deepEqual(result.report.pages,reviewed.pages);
  assert.deepEqual(progress,[0,4]);
});

test('prepares a compound PDF, corrects rotation, and retains the source-page mapping',async()=>{
  const source=await pdfInput();
  const quality=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?grouping:reviewed)});
  const result=await quality.preparePdf(source,'000.000.000-00',scope());
  assert.equal(result.report.source.sha256,source.sha256);
  assert.deepEqual(result.reviewPages,[4]);
  assert.deepEqual(result.documents.map(({name,sourcePages})=>({name,sourcePages})),[
    {name:'000.000.000-00 - CNH.pdf',sourcePages:[1,2]},
    {name:'000.000.000-00 - Conta de luz.pdf',sourcePages:[3]},
  ]);
  const cnh=await PDFDocument.load(result.documents[0].bytes);
  assert.equal(cnh.getPageCount(),2);
  assert.equal(cnh.getPage(0).getRotation().angle,0);
  assert.equal((await PDFDocument.load(source.bytes)).getPage(0).getRotation().angle,90);
});

test('preparation sends an inconsistent split to conferência and withholds uncertain or expired pages',async()=>{
  const source=await pdfInput();
  const quality=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?
    {documents:[{type:'CNH',pages:[1,2,3,3]}],reviewPages:[]}:reviewed)});
  const inconsistent=await quality.preparePdf(source,fakeCpf,scope());
  assert.deepEqual(inconsistent.documents,[]);
  assert.deepEqual(inconsistent.reviewPages,[1,2,3,4]);

  const uncertain=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?
    {documents:[{type:'CNH',pages:[1,2]},{type:'Conta de luz',pages:[3,4]}],reviewPages:[]}:reviewed)});
  const result=await uncertain.preparePdf(source,fakeCpf,scope());
  assert.equal(result.documents.length,1);
  // A grouped document with a doubtful page is held with its reasons, for the person to confirm.
  assert.deepEqual(result.reviewPages,[]);
  assert.deepEqual(result.held.map(item=>item.pages),[[3,4]]);assert.ok(result.held[0].reasons.length);
  const confirmed=await uncertain.preparePdf(source,fakeCpf,scope(),{acceptHeld:true});
  assert.equal(confirmed.documents.length,2);assert.deepEqual(confirmed.held,[]);
  const expired=await quality.analyze({...source,bytes:undefined,extraction:{coverage:'full',issues:[],units:[{label:'Página 1',text:'Texto lido.'}]}},scope());
  assert.equal(expired.report.inspection,'extraction_only');
  assert.equal(expired.report.pages[0].rotationCorrection,null);
  assert.match(expired.report.limitations[0],/reenvio/);
  assert.equal(expired.usage.length,0);
});

for(const layout of ['current','cached'])test(`document quality in the chat uses only the selected authorized source and returns page findings (${layout})`,async()=>{
  const source=await pdfInput(),input={requestId:randomUUID(),conversationId:randomUUID(),message:'Confira a qualidade do PDF.'};
  const actor={id:randomUUID(),authId:randomUUID(),name:'Exemplo'};
  const execution={...scope(),actor,requestId:input.requestId,conversationId:input.conversationId};
  const foreign=randomUUID();
  const archive=new DocumentArchive({query:async()=>({rows:[{id:foreign,name:'privado.pdf',mime_type:source.mimeType,
    processing_state:'ready',retention:'chat',conversation_id:randomUUID()}]})},{},{});
  await assert.rejects(archive.qualityInput(actor,input.conversationId,foreign,execution.signal),/document_not_found/);

  let reads=0,calls=0;
  const ref={id:'document:'+source.id,label:source.name},provider={respond:async call=>{
    if(call.schemaName==='document_quality_pages'){
      assert.equal(call.input[0].content[0].type,'input_file');
      return output({pages:[
        {...reviewed.pages[0],identification:'Nome fictício de teste'},
        ...reviewed.pages.slice(1),
      ]});
    }
    if(calls++===0)return output({kind:'delegate',text:'',delegations:[{specialistId:'document_quality',request:asRequest(layout,{documentId:source.id})}],sourceIds:[],handoff:null});
    const evidence=inputText(call);
    assert.match(evidence,/Página 1 \(CNH\).*Foco suave no número, ainda legível/);
    assert.doesNotMatch(evidence,/girar|rotação/i);
    assert.match(evidence,/Página 4.*Texto ilegível no canto inferior/);
    assert.doesNotMatch(evidence,/Nome fictício de teste/);
    return output({kind:'reply',text:'O texto no canto inferior da página 4 está ilegível.',sourceIds:[ref.id],delegations:[],handoff:null});
  }};
  const agent=documentQualityAgent(provider,execution,[ref],async id=>{assert.equal(id,source.id);reads++;return source;});
  await assert.rejects(agent.run(JSON.stringify({documentId:foreign})));
  assert.equal(reads,0);
  const result=await sophiaFlow(provider,{layout}).run({
    ...execution,input,context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
    specialists:[agent],saveSummary:async()=>{},
  });
  assert.equal(reads,1);
  assert.equal(result.reply.sources[0].id,ref.id);
  assert.match(result.text,/página 4/);
});


for(const layout of ['current','cached'])test(`Sophia prepares imperfect readable PDFs, withholds review pages and returns files outside model context (${layout})`, async()=>{
  const source=await pdfInput();
  const actor={id:randomUUID(),authId:randomUUID(),name:'Exemplo'};
  const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Prepare para envio. CPF 000.000.000-00.'};
  const execution={...scope(),actor,requestId:input.requestId,conversationId:input.conversationId};
  const ref={id:'document:'+source.id,label:source.name};
  let calls=0,staged=[];
  const provider={respond:async(call)=>{
    if(call.schemaName==='document_quality_pages')return output(reviewed);
    if(call.schemaName==='document_quality_grouping')return output(grouping);
    if(calls++===0)return output({kind:'delegate',text:'',sourceIds:[],handoff:null,
      delegations:[{specialistId:'document_prepare',request:asRequest(layout,{documentIds:[source.id],cpf:fakeCpf,destination:'client_documents'})}]});
    const evidence=inputText(call);
    assert.match(evidence,/reviewPages.{0,6}\[4\]/);
    assert.match(evidence,/rotatedPages.{0,6}\[1\]/);
    assert.doesNotMatch(evidence,/preparedDocuments|sha256|00000000000/);
    return output({kind:'reply',text:'Separei dois PDFs. A página 4 precisa de conferência.',sourceIds:[ref.id],handoff:null,delegations:[]});
  }};
  const agent=documentPreparationAgent(provider,execution,[ref],async()=>source,async(who,files)=>{
    assert.equal(who.id,actor.id);
    staged=files;
    return files.map(file=>({id:randomUUID(),name:file.name,bytes:file.bytes.length,sourcePages:file.sourcePages,sha256:'a'.repeat(64)}));
  },[input.message]);
  const declined=await agent.run(JSON.stringify({documentIds:[source.id],cpf:'11111111111',destination:'client_documents'}));
  assert.equal(declined.status,'clarification');
  assert.equal(staged.length,0);
  const result=await sophiaFlow(provider,{layout}).run({...execution,input,context:{summary:'',summarizedThroughTurn:0,
    messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
    specialists:[agent],saveSummary:async()=>{}});
  assert.deepEqual(result.reply.preparedDocuments.map(file=>file.sourcePages),[[1,2],[3]]);
  assert.equal(result.reply.preparedDestination,'client_documents');
  assert.equal(result.reply.preparedDocuments[0].name,'000.000.000-00 - CNH.pdf');
  assert.equal(staged.length,2);
  assert.equal((await PDFDocument.load(staged[0].bytes)).getPage(0).getRotation().angle,0);
});

test('the client named by the person is enough: the CPF read in the files is accepted only when it is theirs',async()=>{
 const source=await pdfInput(),cpf='52998224725',other='11144477735',clients=[{document:cpf,name:'Maria Clara Souza Lima'},{document:other,name:'Maria Clara Dias'}];
 const provider={respond:async()=>output({documents:[],reviewPages:[]})};
 const ask=async(message,typed)=>{let used=null;const agent=documentPreparationAgent(provider,scope(),[{id:'document:'+source.id,label:source.name}],async()=>source,async()=>[],[message],undefined,undefined,
   async()=>{throw new Error('unused');},async(_actor,name)=>clients.filter(item=>item.name.toLowerCase().startsWith(name.toLowerCase())),undefined,async(_actor,document)=>{const client=clients.find(item=>item.document===document)??null;used=document;return client;});
  const result=await agent.run(JSON.stringify({documentIds:[source.id],cpf:typed,client:null,destination:'client_documents'})).catch(error=>({text:'seguiu: '+error.message}));
  return {refused:/Qual CPF/.test(result.text),used};};
 assert.equal((await ask('Trate os documentos da cliente MARIA CLARA SOUZA LIMA.',cpf)).refused,false);
 assert.equal((await ask('Trate os documentos da Maria Clara Souza.',cpf)).refused,false);
 // Two clients begin with this name, another client was named, or nobody was: the CPF of the files decides nothing.
 for(const [message,typed] of [['Trate os documentos da Maria Clara.',cpf],['Trate os documentos da Maria Clara Dias.',cpf],['Trate estes documentos.',cpf],['Trate os documentos da Maria Clara Dias.','00000000000']])assert.equal((await ask(message,typed)).refused,true,message);
});

test('a mixed attachment asks before saving and keeps the context from the document reading',async()=>{
 const source=await pdfInput(),actor={id:randomUUID(),authId:randomUUID()};
 const conversationId=randomUUID(),cpf='52998224725',deliveries=[],retained=[];
 const savedReviews=new Map();
 const checkpoints={read:async key=>savedReviews.get(key),write:async(key,value)=>{savedReviews.set(key,value);}};
 const identity='Carteira de identidade',lease='Contrato de locação';
 const reviews=[
  {...page(1,identity,0),holder:{name:'LIA DA COSTA',document:null}},
  {...page(2,identity,0),holder:{name:'PEDRO COSTA',document:cpf}},
  {...page(3,lease,0),holder:{name:'LIA DA COSTA',document:null}},
  {...page(4,lease,0),holder:{name:'Lia da Costa',document:null}},
 ];
 const provider={respond:async call=>{
  if(call.schemaName==='document_quality_grouping')return output({documents:[{type:identity,pages:[1]},{type:identity,pages:[2]},
   {type:lease,pages:[3,4]}],reviewPages:[]});
  return output({pages:reviews});
 }};
 const agentFor=(message,requestId=randomUUID())=>{
  return documentPreparationAgent(provider,{...scope(),actor,requestId,conversationId,checkpoints,holderReviewShown:()=>true},
   [{id:'document:'+source.id,label:source.name}],async()=>source,
   async(_actor,files)=>files.map(file=>({id:randomUUID(),name:file.name,sourcePages:file.sourcePages})),[message,'CPF '+cpf],undefined,
   {retain:id=>retained.push(id),prepared:()=>{}},async(_actor,_cpf,files)=>{
    deliveries.push(files);
    return {client:{id:randomUUID(),name:'Pedro Costa'},saved:files.map((file,i)=>({id:randomUUID(),name:file.name,category:'personal',ref:String(i)})),failed:[]};
   },undefined,undefined,async()=>({name:'Pedro Costa'}),async(extraction,kind)=>({
    extraction,usage:[],analysis:{kind,summary:'Resumo da leitura.',points:[],uncertainties:[]},
   }));
 };
 const request={documentIds:[source.id],cpf,destination:'client_documents'};
 const approval={quote:'Pode guardar.'};
 const starting=agentFor('Trate e salve na pasta do cliente. Pode guardar.');
 const first=await starting.run(JSON.stringify(request));
 assert.equal(first.final,true);
 assert.equal(first.text,'Encontrei documentos em nome de outra pessoa.\n\n- **Lia da Costa** · Carteira de identidade e Contrato de locação.\n\nPosso guardar os documentos na pasta de **Pedro Costa**?');
 assert.doesNotMatch(first.text,/vínculo|parentesco/i);
 assert.deepEqual(retained,[source.id]);
 const premature=await starting.run(JSON.stringify({...request,acceptHeld:true,holderApproval:approval}));
 assert.equal(premature.status,'clarification');
 assert.equal(deliveries.length,0);
 await agentFor('Pode guardar. É filha dele.').run(JSON.stringify({...request,holderApproval:approval}));
 assert.deepEqual(deliveries[0].map(file=>file.parts[0].pages),[[1],[2],[3,4]]);
 assert.deepEqual(deliveries[0].map(file=>file.name),[
  '529.982.247-25 - Carteira de identidade - Lia da Costa.pdf',
  '529.982.247-25 - Carteira de identidade - Pedro Costa.pdf',
  '529.982.247-25 - Contrato de locação - Lia da Costa.pdf',
 ]);
 assert.deepEqual(deliveries[0].map(file=>file.reading.analysis.summary),Array(3).fill('Resumo da leitura.'));
 const askTogether=await agentFor('juntas em um único PDF').run(JSON.stringify({...request,keepTogether:true}));
 assert.equal(askTogether.status,'clarification');
 assert.equal(deliveries.length,1);
 const together=await agentFor('Pode guardar. Mantenha em um único PDF.').run(JSON.stringify({...request,keepTogether:true,holderApproval:approval}));
 assert.equal(together.preparedDocuments.length,1);
 assert.deepEqual(deliveries[1].map(file=>file.parts[0].pages),[[1,2,3,4]]);
 assert.equal((await PDFDocument.load(deliveries[1][0].bytes)).getPageCount(),4);
});

test('an OCR failure leaves the PDF available to prepare after asking for the CPF',async()=>{
  const source=await pdfInput(),actor={id:randomUUID(),authId:randomUUID()};
  const conversationId=randomUUID(),requestId=randomUUID();
  const item={id:source.id,name:source.name,mime_type:source.mimeType,byte_size:source.bytes.length,
    sha256:(await import('node:crypto')).createHash('sha256').update(source.bytes).digest('hex'),
    original_key:actor.id+'/'+source.id+'.pdf',original_file_id:source.id,processing_state:'failed',
    coverage:'pending',retention:'chat',conversation_id:conversationId};
  const archive=new DocumentArchive({query:async()=>({rows:[item]})},{},{},{get:async key=>{
    assert.equal(key,item.original_key);
    return source.bytes;
  }});
  archive.process=async()=>{throw new ServiceError('provider_unavailable',502);};
  const execution={...scope(),actor,requestId,conversationId};
  await assert.rejects(archive.context(actor,conversationId,[source.id],execution.signal),/provider_unavailable/);
  const context=await archive.context(actor,conversationId,[source.id],execution.signal,execution.authorize,undefined,true);
  assert.match(context.facts[0].text,/"state":"failed"/);
  const [ref]=context.facts[0].sources;
  let calls=0,documents=[],retained=[],prepared=[];
  const provider={respond:async call=>{
    if(calls++===0)throw new ServiceError('provider_unavailable',502);
    return output(call.schemaName==='document_quality_grouping'?grouping:reviewed);
  }};
  const read=id=>archive.qualityInput(actor,conversationId,id,execution.signal);
  const stage=async(who,files)=>{
    documents=files;
    return files.map(file=>({id:randomUUID(),name:file.name,sourcePages:file.sourcePages}));
  };
  const originals={retain:id=>retained.push(id),prepared:id=>prepared.push(id)};
  const first=documentPreparationAgent(provider,execution,[ref],read,stage,['preparar para enviar'],undefined,originals);
  const missing=await first.run(JSON.stringify({documentIds:[source.id],cpf:null,destination:'client_documents'}));
  assert.match(missing.text,/Qual CPF/);
  assert.equal(calls,0);
  assert.deepEqual(retained,[source.id]);

  const resumed=documentPreparationAgent(provider,execution,[ref],read,stage,['000.000.000-00'],undefined,originals);
  const result=await resumed.run(JSON.stringify({documentIds:[source.id],cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(result.status,'completed');
  // One inspection per page (4 pages), the retry of the page that failed, and the grouping.
  assert.equal(calls,6);
  assert.equal(documents.length,2);
  assert.deepEqual(prepared,[]);
  assert.deepEqual(retained,[source.id,source.id]);
  await assert.rejects(archive.qualityInput(actor,randomUUID(),source.id,execution.signal),/document_not_found/);
});

test('documents prepared for a client go to the client folder through the regular upload, never to AI materials',async()=>{
  const source=await pdfInput();
  const actor={id:randomUUID(),authId:randomUUID(),name:'Exemplo'};
  const input={requestId:randomUUID(),conversationId:randomUUID(),message:'Trate e envie para os documentos do cliente. CPF 000.000.000-00.'};
  const execution={...scope(),actor,requestId:input.requestId,conversationId:input.conversationId};
  const ref={id:'document:'+source.id,label:source.name};
  const provider={respond:async call=>output(call.schemaName==='document_quality_grouping'?grouping:reviewed)};
  const stage=async(_who,files)=>files.map(file=>({id:randomUUID(),name:file.name,bytes:file.bytes.length,sourcePages:file.sourcePages,sha256:'a'.repeat(64)}));
  const delivered=[];
  const deliver=async(who,cpf,files)=>{delivered.push({who:who.id,cpf,names:files.map(file=>file.name),sizes:files.map(file=>file.bytes.length)});
    return {client:{id:randomUUID(),name:'Maria Souza'},saved:files.map(file=>({id:randomUUID(),name:file.name,category:'personal'})),failed:[]};};
  const agent=documentPreparationAgent(provider,execution,[ref],async()=>source,stage,[input.message],undefined,undefined,deliver);
  const result=await agent.run(JSON.stringify({documentIds:[source.id],cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(result.status,'completed');
  assert.deepEqual(delivered.map(item=>[item.who,item.cpf,item.names]),[[actor.id,fakeCpf,['000.000.000-00 - CNH.pdf',result.preparedDocuments[1].name]]]);
  assert.ok(delivered[0].sizes.every(size=>size>0));
  assert.equal(JSON.parse(result.text).clientFolder.client,'Maria Souza');
  // Without a destination for client documents nothing is delivered.
  delivered.length=0;
  const other=documentPreparationAgent(provider,execution,[ref],async()=>source,stage,[input.message],undefined,undefined,deliver);
  await other.run(JSON.stringify({documentIds:[source.id],cpf:fakeCpf,destination:'unspecified'}));
  assert.equal(delivered.length,0);
  // No client with this CPF: the files stay prepared for download and Sophia is told to register the client.
  const missing=documentPreparationAgent(provider,execution,[ref],async()=>source,stage,[input.message],undefined,undefined,async()=>({client:null,saved:[],failed:[]}));
  const unsaved=await missing.run(JSON.stringify({documentIds:[source.id],cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(JSON.parse(unsaved.text).clientFolder.client,null);
  assert.equal(unsaved.preparedDocuments.length,2);
});

test('a requested treatment joins photos of the front and back in one rotated PDF and keeps where each page came from',async()=>{
  // 1×1 PNG pixel: enough for pdf-lib to embed a real image.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
  const front={id:randomUUID(),name:'frente.png',mimeType:'image/png',sha256:'b'.repeat(64),bytes:png};
  const back={id:randomUUID(),name:'verso.png',mimeType:'image/png',sha256:'c'.repeat(64),bytes:png};
  const contract=await pdfInput();contract.name='x-contrato.pdf';
  contract.extraction={coverage:'full',issues:[],units:Array.from({length:4},(_,index)=>({label:`Página ${index+1}`,text:`Texto do contrato ${index+1}.`}))};
  const inputs=new Map([[front.id,front],[back.id,back],[contract.id,contract]]);
  const refs=[...inputs.values()].map(item=>({id:'document:'+item.id,label:item.name}));
  const frontSignature='RG, frente. Campo da assinatura da titular com rubrica sem nome legível.';
  const backSignature='RG, verso. Assinatura no campo do expedidor legível como Marta Reis.';
  const photos={pages:[{...page(1,'RG',90,[{kind:'blurred',detail:'Bordas da foto desfocadas.'}]),identification:frontSignature},{...page(2,'RG',0),identification:backSignature},
    {...page(3,'Contrato',0),identification:'Contrato. Rubrica visível.'},page(4,'Contrato',0),page(5,'Contrato',0),page(6,'Contrato',0)]};
  const provider={respond:async call=>{
    if(call.schemaName==='document_quality_grouping')return output({documents:[{type:'RG',pages:[1,2]},{type:'Contrato',pages:[3,4,5,6]}],reviewPages:[]});
    assert.match(call.instructions,/procure a assinatura do titular e a assinatura do expedidor/);
    assert.match(call.instructions,/Não use nome impresso ou carimbo ao lado para completar a assinatura/);
    return output(photos);
  }};
  const stage=async(_who,files)=>files.map(file=>({id:randomUUID(),name:file.name,bytes:file.bytes.length,sourcePages:file.sourcePages,sha256:'a'.repeat(64)}));
  const delivered=[],prepared=[];
  const deliver=async(_who,_cpf,files)=>{delivered.push(...files);return {client:{id:randomUUID(),name:'Maria'},saved:files.map((file,index)=>({id:randomUUID(),name:file.name,category:'personal',ref:String(index)})),failed:[]};};
  const execution={...scope(),actor:{id:randomUUID(),authId:randomUUID()}};
  const summarize=async(extraction,kind,qualityPoints)=>({extraction,analysis:{kind,summary:`Resumo de ${kind}`,points:qualityPoints??[],uncertainties:[]},usage:[]});
  const agent=documentPreparationAgent(provider,execution,refs,async id=>inputs.get(id),stage,['Trate os documentos, CPF 000.000.000-00'],undefined,{retain:()=>{},prepared:id=>prepared.push(id)},deliver,undefined,undefined,undefined,summarize);
  const result=await agent.run(JSON.stringify({documentIds:[front.id,back.id,contract.id],cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(result.status,'completed');
  assert.deepEqual(delivered.map(file=>file.name),['000.000.000-00 - RG.pdf','000.000.000-00 - Contrato.pdf']);
  assert.deepEqual(delivered[0].parts,[{sourceId:front.id,pages:[1]},{sourceId:back.id,pages:[1]}]);
  assert.deepEqual(delivered[1].parts,[{sourceId:contract.id,pages:[1,2,3,4]}]);
  assert.ok(result.preparedDocuments.every(file=>!Object.hasOwn(file,'summary')));
  assert.deepEqual(delivered.map(file=>file.reading.analysis.summary),['Resumo de RG','Resumo de Contrato']);
  assert.deepEqual(delivered[0].reading.extraction.units,[
    {label:'Página 1',text:frontSignature},{label:'Página 2',text:backSignature},
  ]);
  assert.deepEqual(delivered[0].reading.analysis.points,['Bordas da foto desfocadas, PG. 1']);
  const contractReading=delivered[1].reading.extraction;
  assert.equal(contractReading.coverage,'full');
  assert.deepEqual(contractReading.units.map(unit=>unit.label),['Página 1','Página 2','Página 3','Página 4']);
  assert.equal(contractReading.units[0].text,'Texto do contrato 1.\n\n[Observações da inspeção visual]\nContrato. Rubrica visível.');
  assert.equal(contract.extraction.units[0].text,'Texto do contrato 1.');
  const rg=await PDFDocument.load(delivered[0].bytes);
  assert.equal(rg.getPageCount(),2);
  assert.equal(rg.getPage(0).getRotation().angle,90);
  assert.deepEqual(JSON.parse(result.text).rotatedPages,['frente.png']);
  assert.deepEqual(prepared.sort(),[front.id,back.id,contract.id].sort());
  // Universal treatment: a mixed batch is never refused. The photo is treated; the video is kept as it is, without
  // being read; an image format that cannot be converted is kept as it is too.
  const video={id:randomUUID(),name:'provas.mp4'},broken={id:randomUUID(),name:'foto.webp'};
  const mixedRefs=[{id:'document:'+front.id,label:front.name},{id:'document:'+video.id,label:video.name},{id:'document:'+broken.id,label:broken.name}];
  const read=[],kept=[];
  const mixed=documentPreparationAgent({respond:async call=>output(call.schemaName==='document_quality_grouping'?{documents:[{type:'RG',pages:[1]}],reviewPages:[]}:{pages:[page(1,'RG',0)]})},
   execution,mixedRefs,async id=>{read.push(id);return id===broken.id?{id,name:broken.name,mimeType:'image/webp',sha256:'e'.repeat(64),bytes:Buffer.from('not an image')}:inputs.get(id);},
   stage,['CPF 000.000.000-00'],undefined,undefined,deliver,undefined,async(_who,_cpf,files)=>{kept.push(...files);return {client:{name:'Maria'},saved:files.map(file=>({name:file.title,category:file.category})),failed:[],unavailable:[]};});
  const result2=await mixed.run(JSON.stringify({documentIds:[front.id,video.id,broken.id],cpf:fakeCpf,destination:'client_documents',
   keepFiles:[{documentId:video.id,title:'Provas do trabalho',category:'office'}]}));
  assert.equal(result2.status,'completed');
  assert.equal(read.includes(video.id),false);
  assert.deepEqual(kept,[{documentId:broken.id,title:'foto',category:'personal'},{documentId:video.id,title:'Provas do trabalho',category:'office'}]);
  const text=JSON.parse(result2.text);
  assert.deepEqual(text.unconverted,['foto.webp']);assert.deepEqual(text.keptAsIs.saved,['foto','Provas do trabalho']);
});

test('a filled PDF form in the batch is flattened and treated with the others instead of blocking the treatment',async()=>{
  const form=await PDFDocument.create();
  const sheet=form.addPage([595,842]);
  const field=form.getForm().createTextField('nome');
  field.setText('Maria Souza');field.addToPage(sheet,{x:50,y:700,width:200,height:20});
  const filled={id:randomUUID(),name:'certidao.pdf',mimeType:'application/pdf',sha256:'e'.repeat(64),bytes:Buffer.from(await form.save())};
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
  const photo={id:randomUUID(),name:'rg.png',mimeType:'image/png',sha256:'f'.repeat(64),bytes:png};
  const inputs=new Map([[filled.id,filled],[photo.id,photo]]);
  const provider={respond:async call=>output(call.schemaName==='document_quality_grouping'
    ?{documents:[{type:'Certidão',pages:[1]},{type:'RG',pages:[2]}],reviewPages:[]}:{pages:[page(1,'Certidão',0),page(2,'RG',0)]})};
  const stage=async(_who,files)=>files.map(file=>({id:randomUUID(),name:file.name,bytes:file.bytes.length,sourcePages:file.sourcePages,sha256:'a'.repeat(64)}));
  const agent=documentPreparationAgent(provider,{...scope(),actor:{id:randomUUID(),authId:randomUUID()}},
    [...inputs.values()].map(item=>({id:'document:'+item.id,label:item.name})),async id=>inputs.get(id),stage,['CPF 000.000.000-00']);
  const result=await agent.run(JSON.stringify({documentIds:[filled.id,photo.id],cpf:fakeCpf,destination:'unspecified'}));
  assert.equal(result.status,'completed');
  assert.deepEqual(result.preparedDocuments.map(file=>file.name),['000.000.000-00 - Certidão.pdf','000.000.000-00 - RG.pdf']);
  // The single-PDF path flattens too.
  const alone=documentPreparationAgent({respond:async call=>output(call.schemaName==='document_quality_grouping'
    ?{documents:[{type:'Certidão',pages:[1]}],reviewPages:[]}:{pages:[page(1,'Certidão',0)]})},{...scope(),actor:{id:randomUUID(),authId:randomUUID()}},
    [{id:'document:'+filled.id,label:filled.name}],async()=>filled,stage,['CPF 000.000.000-00']);
  assert.equal((await alone.run(JSON.stringify({documentIds:[filled.id],cpf:fakeCpf,destination:'unspecified'}))).status,'completed');
});

// A form with an invisible signature field (no appearance), like certificates signed by notaries.
async function invisibleSignaturePdf(signed){
 const {PDFString}=await import('pdf-lib');
 const pdf=await PDFDocument.create();const page=pdf.addPage([300,300]);page.drawText('Certidao',{x:20,y:250});
 const form=pdf.getForm();
 const field=pdf.context.obj({Type:'Annot',Subtype:'Widget',FT:'Sig',T:PDFString.of('Assinatura 1'),Rect:[0,0,0,0],P:page.ref,...(signed?{V:pdf.context.obj({Type:'Sig'})}:{})});
 const ref=pdf.context.register(field);page.node.addAnnot(ref);form.acroForm.addField(ref);
 return PDFDocument.load(await pdf.save(),{updateMetadata:false});
}

test('an invisible signature field no longer blocks the treatment, and a signed PDF is recognized to be kept as it is',async()=>{
 const {flattenForm,isSigned}=await import('../dist/document-processing/quality.js');
 const unsigned=await invisibleSignaturePdf(false);
 assert.equal(isSigned(unsigned),false);
 flattenForm(unsigned);
 assert.equal(unsigned.getForm().getFields().length,0);assert.equal(unsigned.getPage(0).node.Annots()?.size()??0,0);
 const signed=await invisibleSignaturePdf(true);
 assert.equal(isSigned(signed),true);
});

test('a signed PDF with readable text keeps the same bytes and produces a summary without vision',async()=>{
 const signed=await invisibleSignaturePdf(true);
 const native='Processo administrativo fictício número 123, com pedido de revisão, despacho de deferimento e prazo de dez dias.';
 signed.getPage(0).drawText(native,{x:10,y:150,size:8});
 const bytes=Buffer.from(await signed.save()),id=randomUUID();
 const source={id,name:'assinatura.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes};
 const stage=async(_actor,files)=>{
  assert.deepEqual(files[0].bytes,bytes);
  return files.map(file=>({id:randomUUID(),name:file.name,bytes:file.bytes.length,sha256:'a'.repeat(64),sourcePages:file.sourcePages}));
 };
 let summaries=0;
 const summarize=async(extraction,kind)=>{
  summaries++;assert.equal(kind,null);assert.match(extraction.units[0].text,/Processo administrativo/);
  return {extraction,analysis:{kind:'Processo administrativo',summary:'Pedido deferido no processo fictício 123.',points:[],uncertainties:[]},usage:[]};
 };
 const agent=documentPreparationAgent({respond:async()=>{throw new Error('unexpected_vision');}},
  {...scope(),actor:{id:randomUUID(),authId:randomUUID()}},[{id:'document:'+id,label:source.name}],async()=>source,stage,['CPF 000.000.000-00'],
  undefined,undefined,undefined,undefined,undefined,undefined,summarize);
 const result=await agent.run(JSON.stringify({documentIds:[id],cpf:fakeCpf,destination:'unspecified'}));
 assert.equal(summaries,1);
 assert.match(result.preparedDocuments[0].name,/Processo administrativo/);
 assert.equal(Object.hasOwn(result.preparedDocuments[0],'summary'),false);
});

test('document types become file names with spaces and a capital first letter', async () => {
  const {documentType}=await import('../dist/document-processing/quality.js');
  assert.equal(documentType('historico-escolar'),'Historico escolar');
  assert.equal(documentType('carteira_de_identidade'),'Carteira de identidade');
  assert.equal(documentType('Comprovante de residência'),'Comprovante de residência');
  assert.equal(documentType('CNH'),'CNH');
  assert.equal(documentType('RG/CPF: frente'),'RG CPF frente');
  assert.equal(documentType('Carteira De Identidade'),'Carteira de identidade');
  assert.equal(documentType('Histórico Escolar'),'Histórico escolar');
  assert.equal(documentType('Comprovante De Residência CEMIG'),'Comprovante de residência CEMIG');
  assert.equal(documentType('Certidão de Nascimento'),'Certidão de nascimento');
  assert.equal(documentType('Certidão de nascimento'),'Certidão de nascimento');
  assert.equal(documentType(''),'');
});

test('whose the document is: same CPF, or same first and last name when no CPF is legible', async () => {
  const {holderMatches}=await import('../dist/document-processing/quality.js');
  const none={name:null,document:null};
  assert.equal(holderMatches(none,'52998224725','Fernanda Oliveira Prates'),true);
  assert.equal(holderMatches({name:'FERNANDA OLIVEIRA PRATES',document:'529.982.247-25'},'52998224725','Fernanda Oliveira Prates'),true);
  assert.equal(holderMatches({name:'TEODORO FERRANTE RAMOS',document:'111.444.777-35'},'52998224725','Fernanda Oliveira Prates'),false);
  assert.equal(holderMatches({name:'Fernanda O. Prates',document:null},'52998224725','Fernanda Oliveira Prates'),true);
  assert.equal(holderMatches({name:'Prates Fernanda Oliveira',document:'BR12345678901'},'52998224725','Fernanda Oliveira Prates'),true);
  assert.equal(holderMatches({name:'Fernanda Oliveira Prates',document:'12345678901'},'52998224725','Fernanda Oliveira Prates'),true);
  assert.equal(holderMatches({name:'Teodoro Ferrante Ramos',document:null},'52998224725','Fernanda Oliveira Prates'),false);
  assert.equal(holderMatches({name:'Teodoro Ferrante Ramos',document:null},'52998224725',null),true);
});

test('another holder is reported even when the request groups every page in one PDF',async()=>{
  const source=await pdfInput();
  const other={name:'OUTRA PESSOA',document:'111.444.777-35'};
  const quality=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?grouping:
    {pages:reviewed.pages.map(item=>item.page===3?{...item,holder:other}:item)})});
  const result=await quality.preparePdf(source,fakeCpf,scope(),{clientName:'Exemplo Cliente'});
  assert.equal(result.held.length,0);
  assert.deepEqual(result.reviewPages,[4]);
  assert.equal(result.documents.find(document=>document.sourcePages.includes(3)).name,'000.000.000-00 - Conta de luz - Outra Pessoa.pdf');
  assert.deepEqual(result.holderDifferences,[{type:'Conta de luz',pages:[3],holder:'Outra Pessoa'}]);
  const together=await quality.preparePdf(source,fakeCpf,scope(),{clientName:'Exemplo Cliente',keepTogether:true});
  assert.deepEqual(together.holderDifferences,result.holderDifferences);
});

test('whose a document is: a legible CPF decides; otherwise one page with the client name is enough', async () => {
  const {documentHolder}=await import('../dist/document-processing/quality.js');
  const client='Fernanda Oliveira Prates',cpf='52998224725';
  // Front with the client, back with the father's name (filiation): the client's.
  assert.equal(documentHolder([{name:'Fernanda Oliveira Prates',document:null},{name:'Joao Prates',document:null}],cpf,client),null);
  assert.equal(documentHolder([{name:'Teodoro Ferrante Ramos',document:'111.444.777-35'},{name:'Edson Ramos',document:null}],cpf,client),'Teodoro Ferrante Ramos');
  assert.equal(documentHolder([{name:'Teodoro Ferrante Ramos',document:null}],cpf,client),'Teodoro Ferrante Ramos');
  assert.equal(documentHolder([{name:null,document:null}],cpf,client),null);
  assert.equal(documentHolder([{name:'Fernanda Oliveira Prates',document:'529.982.247-25'}],cpf,client),null);
});

test('a name the page lists as filiation is not taken as the holder', async () => {
  const {pageHolder}=await import('../dist/document-processing/quality.js');
  assert.deepEqual(pageHolder({identification:'Carteira de identidade, verso. Filiação: ROSALINA ALVES RAMOS; EDSON ALLAN KARDEC RAMOS',holder:{name:'EDSON ALLAN KARDEC RAMOS',document:null}}),{name:null,document:null});
  assert.deepEqual(pageHolder({identification:'Carteira de identidade, frente. Nome: TEODORO FERRANTE RAMOS',holder:{name:'TEODORO FERRANTE RAMOS',document:null}}),{name:'TEODORO FERRANTE RAMOS',document:null});
});

test('agrupamento: resposta estranha nunca derruba o lote; o que fica em dúvida vai para conferência',async()=>{
  const {settleGrouping}=await import('../dist/document-processing/quality.js');
  // A página assinada no documento e em reviewPages (etapa 9): fica no documento, que é retido.
  const doubt=settleGrouping({documents:[{type:'Contrato',pages:[1,2]}],reviewPages:[2]},2);
  assert.deepEqual(doubt.documents,[{type:'Contrato',pages:[1,2]}]);
  assert.deepEqual(doubt.reviewPages,[]);
  assert.deepEqual([...doubt.doubt],[2]);
  // A página que a resposta esqueceu vai para conferência.
  const missing=settleGrouping({documents:[{type:'RG',pages:[1]}],reviewPages:[]},2);
  assert.deepEqual(missing.reviewPages,[2]);
  assert.equal(missing.adjustments[0],'página fora da resposta');
  // Página em dois documentos ou inexistente: o lote inteiro fica para conferência.
  for(const plan of [{documents:[{type:'RG',pages:[1]},{type:'RG',pages:[1,2]}],reviewPages:[]},{documents:[{type:'RG',pages:[1,3]}],reviewPages:[]}]){
    const all=settleGrouping(plan,2);
    assert.deepEqual(all.documents,[]);
    assert.deepEqual(all.reviewPages,[1,2]);
  }
  // A resposta certa passa sem ajuste.
  assert.deepEqual(settleGrouping({documents:[{type:'RG',pages:[1,2]}],reviewPages:[]},2).adjustments,[]);
});
