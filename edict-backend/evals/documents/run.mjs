// Runs the documental base (docs/plans/pipeline-documental-integrado.md, etapa 2) through the real treatment code
// (DocumentQuality.preparePdf and the summary of each document) and scores it against the result defined beforehand.
//   node evals/documents/run.mjs [--provider=oracle|noisy] [--native-text] [--raster=poppler] [lote,lote]
// Only fake providers: no model is called. The real comparison is etapa 9 (paid, suspended).
import {DocumentQuality} from '../../dist/document-processing/quality.js';
import {DocumentArchive} from '../../dist/document-processing/archive.js';
import {client,lots} from './cases.mjs';import {buildLot} from './build.mjs';import {oracle} from './providers.mjs';import {scoreLot,summarize} from './score.mjs';

/** Known mistakes of the 'noisy' provider: the scorer must find each one, with its severity. */
export const NOISE={
  'dois-titulares':[{kind:'holder',page:2,cpf:client.cpf}],
  'rg-frente-verso':[{kind:'split',page:1}],
  'contracheque':[{kind:'group-type',type:'Recibo'}],
};

export async function runBase({provider='oracle',nativeText=false,raster='placeholder',only=null}={}){
  if(!['oracle','noisy'].includes(provider))throw new Error('Só provedores falsos nesta etapa: a comparação com o modelo real é a etapa 9, suspensa.');
  const scores=[],calls={};
  for(const lot of lots.filter(item=>!only||only.includes(item.id))){
    const {source}=await buildLot(lot,{raster});
    const fake=oracle(lot,{mistakes:provider==='noisy'?NOISE[lot.id]??[]:[]});
    const scope={signal:AbortSignal.timeout(60000),authorize:async()=>{}};
    const prepared=await new DocumentQuality(fake,undefined,'visual',nativeText).preparePdf(source,client.cpf.replace(/\D/g,''),scope,{clientName:client.name});
    const archive=new DocumentArchive({},{},fake),readings=new Map();
    for(const document of prepared.documents){
      const units=document.sourcePages.map(page=>({label:`Página ${page}`,text:source.extraction.units[page-1].text||prepared.report.pages[page-1].identification}));
      readings.set(document.sourcePages.join(','),await archive.summarizeTreatment({coverage:'full',issues:[],units},document.type,scope.signal,scope.authorize));
    }
    for(const name of fake.calls)calls[name]=(calls[name]??0)+1;
    scores.push(scoreLot(lot,{documents:prepared.documents,held:prepared.held,holderDifferences:prepared.holderDifferences,textPages:prepared.report.textPages,
      readings,pages:prepared.report.pages}));
  }
  return {scores,summary:summarize(scores,calls)};
}

if(import.meta.url===`file://${process.argv[1].replace(/\\/g,'/').replace(/^([A-Za-z]):/,'/$1:')}`||process.argv[1]?.endsWith('run.mjs')){
  const flags=Object.fromEntries(process.argv.slice(2).filter(arg=>arg.startsWith('--')).map(arg=>{const [k,v]=arg.slice(2).split('=');return [k,v??true];}));
  const only=process.argv.slice(2).find(arg=>!arg.startsWith('--'))?.split(',')??null;
  const {scores,summary}=await runBase({provider:flags.provider??'oracle',nativeText:Boolean(flags['native-text']),raster:flags.raster??'placeholder',only});
  for(const score of scores)console.log(`${score.worst?score.worst.padEnd(7):'ok     '} ${score.id}${score.findings.map(item=>`\n          ${item.severity} ${item.check}: ${item.detail}`).join('')}`);
  console.log(JSON.stringify(summary,null,2));
}
