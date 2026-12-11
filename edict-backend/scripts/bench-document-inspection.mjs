// Runs inside the backend image. Arguments: PDF path, RunPod ID, 48|all, optional profile names.
import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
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
  if(sample==='all'||total<=48)return {bytes:original,total,pages:total};
  // Six consecutive blocks of eight pages drawn from the beginning, middle and end.
  const samplePdf=await PDFDocument.create();
  const indices=Array.from({length:6},(_,block)=>Math.floor(block*(total-48)/5)+block*8)
    .flatMap(start=>Array.from({length:8},(_,index)=>start+index));
  for(const page of await samplePdf.copyPages(pdf,indices))samplePdf.addPage(page);
  return {bytes:Buffer.from(await samplePdf.save()),total,pages:indices.length};
}

const normalize=value=>(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const fields={type:page=>normalize(documentType(page.type)),rotation:page=>page.rotationCorrection,
  holderName:page=>normalize(page.holder.name),holderDocument:page=>normalize(page.holder.document)};
const differences=(baseline,pages)=>Object.fromEntries(Object.entries(fields).map(([field,value])=>
  [field,pages.filter((page,index)=>value(page)!==value(baseline[index])).length]));

const database=createDatabase(readConfig());
const vault=new VaultSecrets(database);
const schedules=podSchedules(database);
const pod=new RunPodControl(vault,async()=>(await schedules()).filter(item=>item.podId===approvedPod).map(item=>({...item,automatic:false})));
const provider=new LocalProvider(vault,undefined,pod);
try{
  const endpoint=await pod.modelEndpoint('vision',AbortSignal.timeout(15000));
  const {bytes,total,pages}=await input();
  const source={id:randomUUID(),name:'benchmark.pdf',mimeType:'application/pdf',sha256:createHash('sha256').update(bytes).digest('hex'),bytes};
  console.log(JSON.stringify({step:'start',pod:endpoint.pod.name,model:endpoint.model,pages,total,profiles}));
  let baseline;
  for(const profile of profiles){
    const started=performance.now();
    const calls={};
    const inspection=new DocumentQuality({async respond(call){
      const size=JSON.parse(call.input[0].content[1].text).originalPages.length;
      calls[size]=(calls[size]??0)+1;
      return provider.respond(call);
    }},profile);
    const signal=AbortSignal.timeout(executionSettings.documents.processingTimeoutMs);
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
      console.log(JSON.stringify({step:'result',profile,pages:result.report.pages.length,calls,seconds:Math.round(seconds),
        pagesPerMinute:Math.round(result.report.pages.length*60/seconds),
        inputTokens:result.usage.reduce((sum,item)=>sum+item.inputTokens,0),outputTokens:result.usage.reduce((sum,item)=>sum+item.outputTokens,0),
        ...(baseline?{differences:differences(baseline,result.report.pages)}:{})}));
      if(profile==='single-4')baseline=result.report.pages;
    }catch(error){
      console.log(JSON.stringify({step:'failed',profile,completed:lastReported,calls,code:error.code??error.name}));
      throw error;
    }
  }
}catch(error){
  console.log(JSON.stringify({step:'end',code:error.code??error.name}));
  process.exitCode=1;
}finally{
  await database.end();
}
