import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {zodTextFormat} from 'openai/helpers/zod';
import {isCaseFile,mayBeCaseFile,readCaseFile} from '../dist/document-processing/case-file.js';
import {documentPreparationAgent} from '../dist/agents/document-quality.js';
import {documentPipeline} from '../dist/document-processing/quality.js';
// The vision path, as before the etapa 10: these synthetic PDFs have a text layer the triage would read instead of the vision.
Object.assign(documentPipeline,{nativeText:false,dossier:false,transcription:false});

const signal=new AbortController().signal,long='Texto do despacho do requerimento. '.repeat(20),pdf=async pages=>{const file=await PDFDocument.create();for(let n=0;n<pages;n++)file.addPage();return Buffer.from(await file.save());};
const extraction=texts=>({units:texts.map((text,index)=>({label:`Página ${index+1}`,text})),coverage:'partial',issues:['Há páginas sem texto']});
test('only a long file with text made by a system is asked about',async()=>{
  assert.equal(mayBeCaseFile(extraction([long,long])),false);assert.equal(mayBeCaseFile(extraction(Array(6).fill(''))),false);assert.equal(mayBeCaseFile(extraction([long,long,long,'',''])),true);
  let calls=0;const ask=async(_input,schema)=>{calls++;assert.doesNotThrow(()=>zodTextFormat(schema,'x'));return {caseFile:true};};
  assert.equal(await isCaseFile(ask,extraction([long])),false);assert.equal(calls,0);assert.equal(await isCaseFile(ask,extraction(Array(5).fill(long))),true);
  // All scanned: the first two pages are read before anything could split it.
  let read=0;const shown=async(input,schema)=>{assert.match(input[0].content,/AUTOS DO PROCESSO/);return ask(input,schema);},reader=async()=>{read++;return {text:'AUTOS DO PROCESSO',description:'',complete:true};};
  assert.equal(await isCaseFile(shown,extraction(Array(6).fill('')),await pdf(6),reader),true);assert.equal(read,2);assert.equal(await isCaseFile(ask,extraction(Array(3).fill('')),await pdf(3),reader),false);assert.equal(read,2);
});
test('a process is read for the decision, the reasons and the experts, with the page of each, and the pages that are images are read too',async()=>{
  const bytes=await pdf(5),saved=new Map(),checkpoints={read:async key=>saved.get(key)??null,write:async(key,value)=>{saved.set(key,value);}},read=[],names=[];
  const reader=async()=>{read.push(1);return {text:'RELATÓRIO MÉDICO. CID M54.5.',description:'',complete:true};};
  const ask=async(input,schema,_rules,_model,name)=>{names.push(name);assert.doesNotThrow(()=>zodTextFormat(schema,'x'));
    if(name==='case_file_facts'){assert.match(input[0].content,/RELATÓRIO MÉDICO/);return {facts:[{page:4,topic:'reason',text:'Renda acima do limite',quote:null},{page:99,topic:'other',text:'fora',quote:null}],limits:[]};}
    assert.doesNotMatch(input[0].content,/fora/);
    return {kind:'Processo administrativo do INSS',subject:'Maria Fictícia',summary:'Pedido  indeferido por renda.',uncertainties:['Perícia em branco na página 5.'],
      points:[{topic:'medical',text:'O perito não\\nregistrou conclusão.',pages:[5]},{topic:'decision',text:'Indeferido em 18/12/2026',pages:[4,3,4]},{topic:'other',text:'sem página real',pages:[70]}]};};
  const source=extraction([long,long,long,long,'Autenticado por: Sem dados de autenticação. Página 5 de 5']),progress=[],options={checkpoints,signal,progress:async(done,total)=>{progress.push([done,total]);}};
  const result=await readCaseFile(ask,bytes,source,reader,options);
  assert.deepEqual(result.analysis.points,['Decisão: Indeferido em 18/12/2026, PG. 3, PG. 4','Perícia médica do órgão: O perito não registrou conclusão, PG. 5']);assert.equal(result.analysis.summary,'Pedido indeferido por renda.');
  assert.match(result.extraction.units[4].text,/CID M54\.5[\s\S]*Sem dados de autenticação/);assert.equal(result.extraction.coverage,'full');assert.deepEqual(result.extraction.issues,[]);assert.deepEqual(progress,[[4,5],[5,5]]);
  // Again, the pages and the facts already read are not asked again.
  await readCaseFile(ask,bytes,source,reader,options);assert.equal(read.length,1);assert.equal(names.filter(name=>name==='case_file_facts').length,1);
});
test('in a treatment the process goes byte for byte to the folder, with its own reading, and the rest is treated',async()=>{
  const card={id:randomUUID(),name:'01 - RG.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes:await pdf(1)},pa={id:randomUUID(),name:'10 - PA.pdf',mimeType:'application/pdf',sha256:'b'.repeat(64),bytes:await pdf(6),extraction:{...extraction(Array(6).fill(long)),coverage:'full'}},inputs=[pa,card];
  const inspected=[],delivered=[],output=value=>({text:JSON.stringify(value),model:'fake',inputTokens:1,outputTokens:1});
  const provider={respond:async call=>{if(call.schemaName==='document_quality_grouping')return output({documents:[{type:'RG',pages:[1]}],reviewPages:[]});inspected.push(1);return output({pages:[{page:1,type:'RG',identification:'RG',findings:[],rotationCorrection:0,holder:{name:'Maria Lima',document:null}}]});}};
  const reading={extraction:pa.extraction,subject:'Maria Lima',usage:[],analysis:{kind:'Processo administrativo do INSS',summary:'Indeferido por renda.',points:['Decisão: Indeferido, PG. 4'],uncertainties:[]}},plain=async(source,kind)=>({extraction:source,subject:null,usage:[],analysis:{kind,summary:'ok',points:[],uncertainties:[]}});
  const agent=documentPreparationAgent(provider,{actor:{id:randomUUID(),authId:randomUUID()},signal,authorize:async()=>{}},inputs.map(item=>({id:'document:'+item.id,label:item.name})),async id=>inputs.find(item=>item.id===id),async(_a,list)=>list.map(item=>({id:randomUUID(),name:item.name,sourcePages:item.sourcePages})),['CPF 529.982.247-25'],undefined,undefined,
    async(_a,_c,list)=>{delivered.push(...list);return {client:{id:randomUUID(),name:'Maria Lima'},saved:list.map((item,index)=>({id:randomUUID(),name:item.name,category:'personal',ref:String(index)})),failed:[]};},undefined,undefined,async()=>({name:'Maria Lima'}),plain,undefined,async(_bytes,source)=>source.units.length>5?async()=>reading:null);
  const result=await agent.run(JSON.stringify({documentIds:inputs.map(item=>item.id),cpf:'52998224725',destination:'client_documents'})),told=JSON.parse(result.text);
  assert.equal(inspected.length,1);const file=delivered.find(item=>/Processo/.test(item.name));assert.ok(file.bytes.equals(pa.bytes));assert.equal(file.reading.analysis.points[0],'Decisão: Indeferido, PG. 4');
  assert.equal(told.caseFiles[0].summary,'Indeferido por renda.');assert.equal(told.keptSigned,undefined);assert.equal(delivered.length,2);
});
