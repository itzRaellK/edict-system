import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument,degrees} from 'pdf-lib';
import {DocumentQuality} from '../dist/document-processing/quality.js';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {documentQualityAgent} from '../dist/agents/document-quality.js';
import {navFlow} from '../dist/agents/flows.js';

const usage={model:'fixture',inputTokens:2,outputTokens:1};
async function pdfInput(){
  const pdf=await PDFDocument.create();
  for(let i=0;i<4;i++)pdf.addPage();
  pdf.getPage(0).setRotation(degrees(90));
  return {id:randomUUID(),name:'lote.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes:Buffer.from(await pdf.save())};
}
const page=(page,type,rotationCorrection,findings=[])=>({page,type,rotationCorrection,identification:type,findings});
const reviewed={pages:[
  page(1,'CNH',270),page(2,'CNH',0),page(3,'Conta de luz',0),
  page(4,'',null,[{kind:'unreadable',detail:'Texto ilegível no canto inferior.'}]),
]};
const grouping={documents:[{type:'CNH',pages:[1,2]},{type:'Conta de luz',pages:[3]}],reviewPages:[4]};
const output=value=>({...usage,text:JSON.stringify(value)});
const scope=()=>({signal:AbortSignal.timeout(10000),authorize:async()=>{}});
const fakeCpf='00000000000';

test('prepares a compound PDF, corrects rotation, and retains the source-page mapping',async()=>{
  const source=await pdfInput();
  const quality=new DocumentQuality({respond:async call=>output(call.schemaName==='document_quality_grouping'?grouping:reviewed)});
  const result=await quality.preparePdf(source,fakeCpf,scope());
  assert.equal(result.report.source.sha256,source.sha256);
  assert.deepEqual(result.reviewPages,[4]);
  assert.deepEqual(result.documents.map(({name,sourcePages})=>({name,sourcePages})),[
    {name:fakeCpf+' - CNH.pdf',sourcePages:[1,2]},
    {name:fakeCpf+' - Conta de luz.pdf',sourcePages:[3]},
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
  const actor={id:randomUUID(),authId:randomUUID(),name:'Exemplo',isAdmin:false,permissions:['nav.run']};
  const execution={...scope(),actor,requestId:input.requestId,conversationId:input.conversationId};
  const foreign=randomUUID();
  const archive=new DocumentArchive({query:async()=>({rows:[{id:foreign,name:'privado.pdf',mime_type:source.mimeType,
    processing_state:'ready',retention:'chat',conversation_id:randomUUID()}]})},{},{});
  await assert.rejects(archive.qualityInput(actor,input.conversationId,foreign,execution.signal),/document_not_found/);

  let reads=0,calls=0;
  const ref={id:'document:'+source.id,label:source.name},provider={respond:async call=>{
    if(call.schemaName==='document_quality_pages'){
      assert.equal(call.input[0].content[0].type,'input_file');
      return output(reviewed);
    }
    return output(calls++===0
      ?{kind:'delegate',text:'',delegations:[{specialistId:'document_quality',request:{documentId:source.id}}],sourceIds:[],handoff:null}
      :{kind:'reply',text:'A página 4 está ilegível.',sourceIds:[ref.id],delegations:[],handoff:null});
  }};
  const agent=documentQualityAgent(provider,execution,[ref],async id=>{assert.equal(id,source.id);reads++;return source;});
  await assert.rejects(agent.run(JSON.stringify({documentId:foreign})));
  assert.equal(reads,0);
  const result=await navFlow(provider).run({
    ...execution,input,context:{summary:'',summarizedThroughTurn:0,messages:[{id:randomUUID(),requestId:input.requestId,turn:1,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null}]},
    specialists:[agent],saveSummary:async()=>{},
  });
  assert.equal(reads,1);
  assert.equal(result.reply.sources[0].id,ref.id);
  assert.match(result.text,/página 4/);
});
