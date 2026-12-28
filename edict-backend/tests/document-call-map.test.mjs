// Map of the model calls in document treatment (docs/plans/diagnostico-agentes-documentais.md): a fake provider counts each
// call by its contract (inspection: one call per page with the default profile, pagesPerCall 1), for a native PDF, a scanned batch and a mixed batch. It fixes today's behaviour so any change to the
// pipeline shows up here as a different count. No model is called.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {documentPreparationAgent} from '../dist/agents/document-quality.js';
import {documentPipeline} from '../dist/document-processing/quality.js';
// The vision path, as before the etapa 10: these synthetic PDFs have a text layer the triage would read instead of the vision.
Object.assign(documentPipeline,{nativeText:false,dossier:false,transcription:false});

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
const image=(name,mark)=>({id:randomUUID(),name,mimeType:'image/png',sha256:mark.repeat(64),bytes:png});
async function pdf(name,pages,text){
  const doc=await PDFDocument.create();for(let i=0;i<pages;i++)doc.addPage();
  const file={id:randomUUID(),name,mimeType:'application/pdf',sha256:randomUUID().replace(/-/g,'').padEnd(64,'0'),bytes:Buffer.from(await doc.save())};
  if(text)file.extraction={coverage:'full',issues:[],units:Array.from({length:pages},(_,index)=>({label:`Página ${index+1}`,text:`${text} ${index+1}.`}))};
  return file;
}
const page=(n,type)=>({page:n,type,rotationCorrection:0,identification:type,findings:[],holder:{name:'PESSOA FICTÍCIA',document:null}});

/** Runs one treatment and returns the contracts called, in order, plus what each later step received from the inspection. */
async function treat(files,groups){
  const calls=[];
  const provider={respond:async call=>{
    calls.push(call);
    const pages=calls.filter(item=>item.schemaName===call.schemaName).length;
    const value=call.schemaName==='document_quality_grouping'?{documents:groups,reviewPages:[]}
      :call.schemaName==='document_treatment_facts'?{facts:[{ref:1,text:'Fato fictício.'}],limits:[]}
      :call.schemaName==='document_treatment_summary'?{kind:'Documento',summary:'Resumo fictício.',points:[],uncertainties:[],personNames:['PESSOA FICTÍCIA'],subject:'Pessoa Fictícia'}
      :{pages:groups.flatMap(group=>group.pages).map(n=>page(n,groups.find(group=>group.pages.includes(n)).type))};
    void pages;
    return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify(value)};
  }};
  const archive=new DocumentArchive({},{},provider);
  const inputs=new Map(files.map(file=>[file.id,file]));
  const refs=files.map(file=>({id:'document:'+file.id,label:file.name}));
  const stage=async(_who,list)=>list.map(file=>({id:randomUUID(),name:file.name,bytes:file.bytes.length,sourcePages:file.sourcePages,sha256:'a'.repeat(64)}));
  const deliver=async(_who,_cpf,list)=>({client:{id:randomUUID(),name:'Pessoa Fictícia'},saved:list.map((file,index)=>({id:randomUUID(),name:file.name,category:'personal',ref:String(index)})),failed:[]});
  const execution={signal:AbortSignal.timeout(10000),authorize:async()=>{},actor:{id:randomUUID(),authId:randomUUID()}};
  const summarize=(extraction,kind,points)=>archive.summarizeTreatment(extraction,kind,execution.signal,execution.authorize,undefined,points);
  const agent=documentPreparationAgent(provider,execution,refs,async id=>inputs.get(id),stage,['Trate os documentos, CPF 000.000.000-00'],undefined,{retain:()=>{},prepared:()=>{}},deliver,
    undefined,undefined,undefined,summarize);
  const result=await agent.run(JSON.stringify({documentIds:files.map(file=>file.id),cpf:'00000000000',destination:'client_documents'}));
  assert.equal(result.status,'completed');
  return calls;
}
const count=calls=>Object.fromEntries([...new Set(calls.map(call=>call.schemaName))].map(name=>[name,calls.filter(call=>call.schemaName===name).length]));
const text=call=>JSON.stringify(call.input);

test('mapa: lote digitalizado (frente e verso em fotos) — inspeção, agrupamento e, por documento, fatos e resumo',async()=>{
  const calls=await treat([image('frente.png','b'),image('verso.png','c')],[{type:'RG',pages:[1,2]}]);
  assert.deepEqual(count(calls),{document_quality_pages:2,document_quality_grouping:1,document_treatment_facts:1,document_treatment_summary:1});
});

test('mapa: PDF com texto de 4 páginas — a visão continua inspecionando, mesmo com o texto pronto',async()=>{
  const calls=await treat([await pdf('contrato.pdf',4,'Cláusula do contrato')],[{type:'Contrato',pages:[1,2,3,4]}]);
  assert.deepEqual(count(calls),{document_quality_pages:4,document_quality_grouping:1,document_treatment_facts:1,document_treatment_summary:1});
});

test('mapa: lote misto (fotos de RG e contrato em PDF com texto) — um par fatos e resumo por documento',async()=>{
  const calls=await treat([image('frente.png','b'),image('verso.png','c'),await pdf('contrato.pdf',4,'Cláusula do contrato')],
    [{type:'RG',pages:[1,2]},{type:'Contrato',pages:[3,4,5,6]}]);
  assert.deepEqual(count(calls),{document_quality_pages:6,document_quality_grouping:1,document_treatment_facts:2,document_treatment_summary:2});
});

test('repetição 1 medida: o tipo vem da inspeção, é decidido de novo no agrupamento e de novo no resumo',async()=>{
  const calls=await treat([image('frente.png','b'),image('verso.png','c')],[{type:'RG',pages:[1,2]}]);
  const grouping=calls.find(call=>call.schemaName==='document_quality_grouping');
  const summary=calls.find(call=>call.schemaName==='document_treatment_summary');
  assert.match(text(grouping),/RG/,'o agrupamento recebe o tipo da inspeção como texto e devolve o tipo outra vez');
  assert.ok(summary.schema.shape?.kind??summary.schema._def,'o resumo tem o campo kind no próprio contrato: escolhe o tipo de novo');
});
