// Retention and destination by type (decisions of the user in 28/12/2026): a type whose folder is the process waits for the process
// the person points to; what is ready is saved at once and never again; the other side of a waiting document waits with it.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {documentPreparationAgent} from '../dist/agents/document-quality.js';
import {documentPipeline} from '../dist/document-processing/quality.js';
// Synthetic blank PDFs: the vision answers by fixture, without the triage reading them as blank pages.
Object.assign(documentPipeline,{nativeText:false,dossier:false,transcription:false});

const cpf='52998224725',holder={name:'Maria Fictícia Avaliação',document:null};
const settings=category=>({category,titlePattern:null,reviewBackSide:false,reviewValidDays:null});
const catalog={version:'v1',types:[
  {id:randomUUID(),name:'RG',description:null,aliases:['Carteira de identidade'],markers:[],settings:settings('personal')},
  {id:randomUUID(),name:'Laudo médico',description:null,aliases:[],markers:[],settings:settings('process')},
]};
const pdf=async(pages,name)=>{const document=await PDFDocument.create();for(let i=0;i<pages;i++)document.addPage();
  return {id:randomUUID(),name,mimeType:'application/pdf',sha256:randomUUID().replace(/-/g,'').padEnd(64,'0'),bytes:Buffer.from(await document.save())};};
const page=(number,type,findings=[])=>({page:number,type,rotationCorrection:0,identification:type,findings,holder});

async function treat({sources,pages,groups,place=null,process=null,checkpoints}){
  const deliveries=[],retained=[],asked=[];
  const provider={respond:async call=>({model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify(call.schemaName==='document_quality_grouping'?groups:{pages})})};
  const scope={signal:AbortSignal.timeout(10000),authorize:async()=>{},actor:{id:randomUUID(),authId:randomUUID()},requestId:randomUUID(),conversationId:randomUUID(),
    documentCatalog:async()=>catalog,...(checkpoints?{checkpoints}:{})};
  const agent=documentPreparationAgent(provider,scope,sources.map(source=>({id:'document:'+source.id,label:source.name})),async id=>sources.find(source=>source.id===id),
    async(_actor,files)=>files.map(file=>({id:randomUUID(),name:file.name,sourcePages:file.sourcePages})),['Trate e guarde na pasta. CPF 529.982.247-25'],undefined,
    {retain:id=>retained.push(id),prepared:()=>{}},
    async(_actor,_cpf,files,target)=>{deliveries.push({target:target??null,names:files.map(file=>file.name)});
      return {client:{id:randomUUID(),name:holder.name},saved:files.map(file=>({id:randomUUID(),name:file.name,category:file.category??'process'})),failed:[]};},
    undefined,undefined,async()=>({name:holder.name}),
    async(extraction,kind)=>({extraction,usage:[],analysis:{kind,summary:'Resumo.',points:[],uncertainties:[]}}),
    async(_actor,_cpf,target)=>{asked.push(target);return place;});
  const result=await agent.run(JSON.stringify({documentIds:sources.map(source=>source.id),cpf,destination:'client_documents',process}));
  return {result,text:JSON.parse(result.text),deliveries,retained,asked};
}

test('laudo vai para a pasta do processo: sem processo escolhido ele espera, com a lista dos processos; o RG do mesmo arquivo é guardado e não se repete',async()=>{
  const source=await pdf(3,'lote.pdf'),note={salvo:false,nota:'O cliente tem mais de um processo. Pergunte em qual deles guardar.',processos:[{processo:'a'},{processo:'b'}]};
  const store=new Map(),checkpoints={read:async key=>store.get(key),write:async(key,value)=>{store.set(key,value);}};
  const lot={sources:[source],pages:[page(1,'RG'),page(2,'Laudo médico'),page(3,'Laudo médico')],groups:{documents:[{type:'RG',pages:[1]},{type:'Laudo médico',pages:[2,3]}],reviewPages:[]},checkpoints};
  const first=await treat({...lot,place:{note}});
  assert.deepEqual(first.asked,[{section:'process',process:null,folder:null}]);
  assert.deepEqual(first.deliveries,[{target:null,names:['529.982.247-25 - RG - Maria Fictícia Avaliação.pdf']}]);
  assert.deepEqual(first.text.processChoice.processos.map(item=>item.processo),['a','b']);
  assert.deepEqual(first.text.heldDocuments.map(item=>[item.type,item.reasons]),[['Laudo médico',['falta saber em qual processo guardar']]]);
  assert.deepEqual(first.retained,[source.id]);
  // The person points to the process: only the laudo is saved now; the RG was saved before.
  const second=await treat({...lot,process:'aposentadoria',place:{place:{category:'process',caseId:'caso-1',label:'Processos · 1'}}});
  assert.deepEqual(second.deliveries,[{target:{section:'process',process:'caso-1',folder:null},names:['529.982.247-25 - Laudo médico - Maria Fictícia Avaliação.pdf']}]);
  assert.deepEqual(second.text.alreadySaved,['529.982.247-25 - RG - Maria Fictícia Avaliação.pdf']);
});

test('com o processo apontado, o laudo vai para a pasta dele e o RG para Pessoais',async()=>{
  const source=await pdf(3,'lote.pdf'),place={place:{category:'process',caseId:'caso-1',label:'Processos · 1'}};
  const {text,deliveries,asked}=await treat({sources:[source],pages:[page(1,'RG'),page(2,'Laudo médico'),page(3,'Laudo médico')],
    groups:{documents:[{type:'RG',pages:[1]},{type:'Laudo médico',pages:[2,3]}],reviewPages:[]},place,process:'aposentadoria'});
  assert.deepEqual(asked,[{section:'process',process:'aposentadoria',folder:null}]);
  assert.deepEqual(deliveries,[{target:null,names:['529.982.247-25 - RG - Maria Fictícia Avaliação.pdf']},
    {target:{section:'process',process:'caso-1',folder:null},names:['529.982.247-25 - Laudo médico - Maria Fictícia Avaliação.pdf']}]);
  assert.equal(text.heldDocuments,undefined);
});

test('frente e verso separados pelo modelo: o verso ilegível segura também a frente, para não virar um segundo PDF',async()=>{
  const front=await pdf(1,'frente.pdf'),back=await pdf(1,'verso.pdf');
  const {text,deliveries,retained}=await treat({sources:[front,back],pages:[page(1,'RG'),page(2,'RG',[{kind:'unreadable',detail:'Verso borrado.'}])],
    groups:{documents:[{type:'RG',pages:[1]},{type:'RG',pages:[2]}],reviewPages:[]}});
  assert.deepEqual(deliveries,[]);
  assert.deepEqual(text.heldDocuments.map(item=>item.reasons[0]),['trecho ilegível','é a outra parte de um documento pendente']);
  assert.deepEqual(retained.sort(),[front.id,back.id].sort());
});
