// Runs inside the backend image. Arguments: PDF path, RunPod ID, 48|all, optional profile names.
import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {PDFDocument} from 'pdf-lib';
import {readConfig} from './dist/config.js';
import {createDatabase} from './dist/database.js';
import {VaultSecrets} from './dist/integrations/vault.js';
import {RunPodControl,podSchedules} from './dist/integrations/runpod.js';
import {LocalProvider} from './dist/agents/local-provider.js';
import {DocumentQuality,documentType} from './dist/document-processing/quality.js';
import {DOCUMENT_INSPECTION_PROFILES,executionSettings} from './dist/settings.js';

const [file,approvedPod,sample='48',...requested]=process.argv.slice(2);
const profiles=requested.length?requested:Object.keys(DOCUMENT_INSPECTION_PROFILES);
if(!file||!approvedPod||!['48','all'].includes(sample)||profiles.some(profile=>!Object.hasOwn(DOCUMENT_INSPECTION_PROFILES,profile))){
  throw new Error('Informe PDF, pod autorizado, 48 ou all e os perfis de inspeção.');
}

async function input(){
  const original=await readFile(file);
  const pdf=await PDFDocument.load(original,{updateMetadata:false});
  const total=pdf.getPageCount();
  if(sample==='all'||total<=48)return {bytes:original,total,indices:pdf.getPageIndices()};
  // Six consecutive blocks of eight pages drawn from the beginning, middle and end.
  const samplePdf=await PDFDocument.create();
  const indices=Array.from({length:6},(_,block)=>Math.floor(block*(total-48)/5)+block*8)
    .flatMap(start=>Array.from({length:8},(_,index)=>start+index));
  for(const page of await samplePdf.copyPages(pdf,indices))samplePdf.addPage(page);
  return {bytes:Buffer.from(await samplePdf.save()),total,indices};
}

const normalize=value=>(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fields={type:page=>normalize(documentType(page.type)),rotation:page=>page.rotationCorrection,
  holderName:page=>normalize(page.holder.name),holderDocument:page=>normalize(page.holder.document)};
const differences=(baseline,pages)=>Object.fromEntries(Object.entries(fields).map(([field,value])=>
  [field,pages.filter((page,index)=>value(page)!==value(baseline[index])).length]));

async function textReference(indices){
  // This measures whether the reading reproduces explicit numbers in the embedded PDF text.
  // Even a unique labeled number can belong to someone other than the holder.
  const {stdout}=await promisify(execFile)('pdftotext',['-layout','-enc','UTF-8',file,'-'],{timeout:60000,maxBuffer:16*1024*1024});
  const pages=stdout.split('\f');
  return indices.map(index=>{
    const text=pages[index]??'';
    const labeled=Array.from(text.matchAll(/\b((?:CPF|CNPJ)(?:\s*\/\s*(?:CPF|CNPJ))?)\b(?:\s+n[º°o.]*)?\s*[:.-]?\s*(\d{11,14}|\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})(?!\d)/giu),
      ([,label,value])=>({label:label.toUpperCase(),digits:value.replace(/\D/g,'')}));
    const unique=[...new Set(labeled.filter(({label,digits})=>
      (digits.length===11&&label.includes('CPF'))||(digits.length===14&&label.includes('CNPJ'))).map(({digits})=>digits))];
    return {hasText:!!text.trim(),number:unique.length===1?unique[0]:null};
  });
}

function numberAgreement(reference,pages){
  const counts={eligible:0,matched:0,missing:0,different:0};
  for(const [index,{number}] of reference.entries()){
    if(!number)continue;
    counts.eligible++;
    const reported=fields.holderDocument(pages[index]);
    if(!reported)counts.missing++;
    else if(reported===number)counts.matched++;
    else counts.different++;
  }
  return counts;
}

function coverage(pages){
  return {type:pages.filter(page=>page.type).length,rotation:pages.filter(page=>page.rotationCorrection!==null).length,
    holderName:pages.filter(page=>page.holder.name).length,holderDocument:pages.filter(page=>page.holder.document).length};
}

const database=createDatabase(readConfig());
const vault=new VaultSecrets(database);
const schedules=podSchedules(database);
const pod=new RunPodControl(vault,async()=>(await schedules()).filter(item=>item.podId===approvedPod).map(item=>({...item,automatic:false})));
const provider=new LocalProvider(vault,undefined,pod);
try{
  const endpoint=await pod.modelEndpoint('vision',AbortSignal.timeout(15000));
  const {bytes,total,indices}=await input();
  const reference=await textReference(indices);
  const source={id:randomUUID(),name:'benchmark.pdf',mimeType:'application/pdf',sha256:createHash('sha256').update(bytes).digest('hex'),bytes};
  console.log(JSON.stringify({step:'start',pod:endpoint.pod.name,model:endpoint.model,pages:indices.length,total,profiles,
    pagesWithEmbeddedText:reference.filter(item=>item.hasText).length}));
  const completedProfiles=new Map();
  for(const profile of profiles){
    const started=performance.now();
    const calls={};
    const pending=new Set();
    const inspection=new DocumentQuality({async respond(call){
      const size=JSON.parse(call.input[0].content[1].text).originalPages.length;
      calls[size]=(calls[size]??0)+1;
      const reading=provider.respond(call);
      pending.add(reading);
      try{return await reading;}
      finally{pending.delete(reading);}
    }},profile);
    const cancellation=new AbortController();
    const signal=AbortSignal.any([cancellation.signal,AbortSignal.timeout(executionSettings.documents.processingTimeoutMs)]);
    let lastReported=0;
    try{
      const result=await inspection.analyze(source,{signal,authorize:async()=>{},progress:async({pages})=>{
        if(pages&&(pages.completed-lastReported>=24||pages.completed===pages.total)){
          lastReported=pages.completed;
          console.log(JSON.stringify({step:'progress',profile,...pages,seconds:Math.round((performance.now()-started)/1000)}));
        }
      }});
      if(result.usage.some(item=>item.model!==endpoint.model))throw new Error('benchmark_model_changed');
      const seconds=(performance.now()-started)/1000;
      const pages=result.report.pages;
      console.log(JSON.stringify({step:'result',profile,pages:pages.length,calls,seconds:Math.round(seconds),
        pagesPerMinute:Math.round(pages.length*60/seconds),coverage:coverage(pages),numberAgreement:numberAgreement(reference,pages),
        inputTokens:result.usage.reduce((sum,item)=>sum+item.inputTokens,0),outputTokens:result.usage.reduce((sum,item)=>sum+item.outputTokens,0),
        differences:Object.fromEntries([...completedProfiles].map(([name,previous])=>[name,differences(previous,pages)]))}));
      completedProfiles.set(profile,pages);
    }catch(error){
      cancellation.abort();
      await Promise.allSettled(pending);
      console.log(JSON.stringify({step:'failed',profile,completed:lastReported,calls,code:error.code??error.name}));
      process.exitCode=1;
    }
  }
}catch(error){
  console.log(JSON.stringify({step:'end',code:error.code??error.name}));
  process.exitCode=1;
}finally{
  await database.end();
}
