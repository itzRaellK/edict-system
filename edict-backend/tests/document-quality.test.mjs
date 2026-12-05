import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument,degrees} from 'pdf-lib';
import {DocumentQuality} from '../dist/document-processing/quality.js';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {documentPreparationAgent,documentQualityAgent} from '../dist/agents/document-quality.js';
import {ServiceError} from '../dist/errors.js';
import {sophiaFlow} from '../dist/agents/flows.js';

const usage={model:'fixture',inputTokens:2,outputTokens:1};
async function pdfInput(){
  const pdf=await PDFDocument.create();
  for(let i=0;i<4;i++)pdf.addPage();
  pdf.getPage(0).setRotation(degrees(90));
  return {id:randomUUID(),name:'lote.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes:Buffer.from(await pdf.save())};
}
const page=(page,type,rotationCorrection,findings=[])=>({page,type,rotationCorrection,identification:type,findings});
const reviewed={pages:[
  page(1,'CNH',270,[{kind:'blurred',detail:'Foco suave no número, ainda legível.'}]),page(2,'CNH',0),page(3,'Conta de luz',0),
  page(4,'',null,[{kind:'unreadable',detail:'Texto ilegível no canto inferior.'}]),
]};
const grouping={documents:[{type:'CNH',pages:[1,2]},{type:'Conta de luz',pages:[3]}],reviewPages:[4]};
const output=value=>({...usage,text:JSON.stringify(value)});
const scope=()=>({signal:AbortSignal.timeout(10000),authorize:async()=>{}});
const fakeCpf='00000000000';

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

test('preparation rejects an inconsistent split and withholds uncertain or expired pages',async()=>{
  const source=await pdfInput();
  const quality=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?
    {documents:[{type:'CNH',pages:[1,2,3,3]}],reviewPages:[]}:reviewed)});
  await assert.rejects(quality.preparePdf(source,fakeCpf,scope()),/invalid_model_response/);

  const uncertain=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?
    {documents:[{type:'CNH',pages:[1,2]},{type:'Conta de luz',pages:[3,4]}],reviewPages:[]}:reviewed)});
  const result=await uncertain.preparePdf(source,fakeCpf,scope());
  assert.equal(result.documents.length,1);
  assert.deepEqual(result.reviewPages,[3,4]);
  const expired=await quality.analyze({...source,bytes:undefined,extraction:{coverage:'full',issues:[],units:[{label:'Página 1',text:'Texto lido.'}]}},scope());
  assert.equal(expired.report.inspection,'extraction_only');
  assert.equal(expired.report.pages[0].rotationCorrection,null);
  assert.match(expired.report.limitations[0],/reenvio/);
  assert.equal(expired.usage.length,0);
});

test('document quality in the chat uses only the selected authorized source and returns page findings',async()=>{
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
    if(calls++===0)return output({kind:'delegate',text:'',delegations:[{specialistId:'document_quality',request:{documentId:source.id}}],sourceIds:[],handoff:null});
    const evidence=call.input.at(-1).content;
    assert.match(evidence,/Página 1 \(CNH\).*Foco suave no número, ainda legível/);
    assert.doesNotMatch(evidence,/girar|rotação/i);
    assert.match(evidence,/Página 4.*Texto ilegível no canto inferior/);
    assert.doesNotMatch(evidence,/Nome fictício de teste/);
    return output({kind:'reply',text:'O texto no canto inferior da página 4 está ilegível.',sourceIds:[ref.id],delegations:[],handoff:null});
  }};
  const agent=documentQualityAgent(provider,execution,[ref],async id=>{assert.equal(id,source.id);reads++;return source;});
  await assert.rejects(agent.run(JSON.stringify({documentId:foreign})));
  assert.equal(reads,0);
  const result=await sophiaFlow(provider).run({
    ...execution,input,context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
    specialists:[agent],saveSummary:async()=>{},
  });
  assert.equal(reads,1);
  assert.equal(result.reply.sources[0].id,ref.id);
  assert.match(result.text,/página 4/);
});


test('Sophia prepares imperfect readable PDFs, withholds review pages and returns files outside model context', async()=>{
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
      delegations:[{specialistId:'document_prepare',request:{documentId:source.id,cpf:fakeCpf,destination:'client_documents'}}]});
    const evidence=call.input.at(-1).content;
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
  const declined=await agent.run(JSON.stringify({documentId:source.id,cpf:'11111111111',destination:'client_documents'}));
  assert.equal(declined.status,'clarification');
  assert.equal(staged.length,0);
  const result=await sophiaFlow(provider).run({...execution,input,context:{summary:'',summarizedThroughTurn:0,
    messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
    specialists:[agent],saveSummary:async()=>{}});
  assert.deepEqual(result.reply.preparedDocuments.map(file=>file.sourcePages),[[1,2],[3]]);
  assert.equal(result.reply.preparedDestination,'client_documents');
  assert.equal(result.reply.preparedDocuments[0].name,'000.000.000-00 - CNH.pdf');
  assert.equal(staged.length,2);
  assert.equal((await PDFDocument.load(staged[0].bytes)).getPage(0).getRotation().angle,0);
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
  const missing=await first.run(JSON.stringify({documentId:source.id,cpf:null,destination:'client_documents'}));
  assert.match(missing.text,/Qual CPF/);
  assert.equal(calls,0);
  assert.deepEqual(retained,[source.id]);

  const resumed=documentPreparationAgent(provider,execution,[ref],read,stage,['000.000.000-00'],undefined,originals);
  const result=await resumed.run(JSON.stringify({documentId:source.id,cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(result.status,'completed');
  assert.equal(calls,3);
  assert.equal(documents.length,2);
  assert.deepEqual(prepared,[source.id]);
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
  const result=await agent.run(JSON.stringify({documentId:source.id,cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(result.status,'completed');
  assert.deepEqual(delivered.map(item=>[item.who,item.cpf,item.names]),[[actor.id,fakeCpf,['000.000.000-00 - CNH.pdf',result.preparedDocuments[1].name]]]);
  assert.ok(delivered[0].sizes.every(size=>size>0));
  assert.equal(JSON.parse(result.text).clientFolder.client,'Maria Souza');
  // Without a destination for client documents nothing is delivered.
  delivered.length=0;
  const other=documentPreparationAgent(provider,execution,[ref],async()=>source,stage,[input.message],undefined,undefined,deliver);
  await other.run(JSON.stringify({documentId:source.id,cpf:fakeCpf,destination:'unspecified'}));
  assert.equal(delivered.length,0);
  // No client with this CPF: the files stay prepared for download and Sophia is told to register the client.
  const missing=documentPreparationAgent(provider,execution,[ref],async()=>source,stage,[input.message],undefined,undefined,async()=>({client:null,saved:[],failed:[]}));
  const unsaved=await missing.run(JSON.stringify({documentId:source.id,cpf:fakeCpf,destination:'client_documents'}));
  assert.equal(JSON.parse(unsaved.text).clientFolder.client,null);
  assert.equal(unsaved.preparedDocuments.length,2);
});
