// Runs the documental base (docs/plans/pipeline-documental-integrado.md, etapa 2) through the real treatment code
// (DocumentQuality.preparePdf and the summary of each document) and scores it against the result defined beforehand.
//   node evals/documents/run.mjs [--provider=oracle|noisy] [--native-text] [--raster=poppler] [lote,lote]
// Only fake providers: no model is called. The real comparison is etapa 9 (paid, suspended).
import {DocumentQuality} from '../../dist/document-processing/quality.js';
import {DocumentArchive} from '../../dist/document-processing/archive.js';
import {captureTrace,traceStep} from '../../dist/traces.js';
import {MODEL_PRICES} from '../../dist/settings.js';
import {putDocument,readDossier} from '../../dist/document-processing/dossier.js';
// Price by model (the latest in force), without the cache discount: traces do not keep cached tokens (upper bound, on the safe side).
const price=model=>MODEL_PRICES.filter(item=>item.model===model).sort((a,b)=>b.validFrom.localeCompare(a.validFrom))[0];
import {client,lots} from './cases.mjs';import {buildLot} from './build.mjs';import {oracle} from './providers.mjs';import {scoreLot,summarize} from './score.mjs';

/** Known mistakes of the 'noisy' provider: the scorer must find each one, with its severity. */
export const NOISE={
  'dois-titulares':[{kind:'holder',page:2,cpf:client.cpf}],
  'rg-frente-verso':[{kind:'split',page:1}],
  'contracheque':[{kind:'group-type',type:'Recibo'}],
  // Transcription noise: one digit of the CPF changed and one word dropped (etapa 7).
  'laudo-girado':[{kind:'transcription',page:1,apply:text=>text.replace(/(\d{3}\.\d{3}\.\d{3}-)(\d)(\d)/,(_,a,b,c)=>a+((Number(b)+1)%10)+c).replace(' crônica','')}],
};

/**
 * The document steps of a lot (document.<stage>) with the model calls inside each one. A model call belongs to exactly one
 * document step, so its tokens are counted once; a shared step (inspection batch, grouping) is kept whole, not split.
 */
export function attribute(steps){
  const work=steps.filter(step=>step.name.startsWith('document.')),calls=steps.filter(step=>step.kind==='model_call');
  const orphans=calls.filter(call=>!work.some(step=>step.id===call.parentId)).length;
  return {orphans,steps:work.map(step=>{
    const about=JSON.parse(step.input),inside=calls.filter(call=>call.parentId===step.id);
    return {stage:step.name.slice('document.'.length),...about,calls:inside.length,model:inside[0]?.model??null,
      inputTokens:inside.reduce((s,c)=>s+(c.inputTokens??0),0),outputTokens:inside.reduce((s,c)=>s+(c.outputTokens??0),0),durationMs:step.durationMs,
      // null when a call has a model without price (the fake providers): never a guessed value.
      cost:inside.every(call=>price(call.model))?inside.reduce((s,c)=>s+((c.inputTokens??0)*price(c.model).input+(c.outputTokens??0)*price(c.model).output)/1e6,0):null};
  })};
}
export function byStage(lots){
  const stages={};
  for(const step of lots.flatMap(lot=>lot.steps)){
    const row=stages[step.stage]??={passos:0,chamadas:0,tokensEntrada:0,tokensSaida:0,custo:0,ms:0,reaproveitados:0,compartilhados:0,paginasSemModelo:0};
    row.custo=row.custo===null||step.cost===null?null:row.custo+step.cost;
    row.passos++;row.chamadas+=step.calls;row.tokensEntrada+=step.inputTokens;row.tokensSaida+=step.outputTokens;row.ms+=step.durationMs;
    if(step.reused)row.reaproveitados++;if(step.shared)row.compartilhados++;if(step.method)row.paginasSemModelo+=step.pages.length;
  }
  return stages;
}

/** Routing of the triage across the lots: pages by route and reason, vision calls avoided, fallbacks and time. */
export function routing(lots){
  const steps=lots.flatMap(lot=>lot.steps.filter(step=>step.stage==='triage').map(step=>({lot:lot.id,...step.routing})));
  const reasons={};
  for(const decision of steps.flatMap(step=>step.decisions)){const key=decision.route+': '+decision.reason;reasons[key]=(reasons[key]??0)+1;}
  return {lotes:steps.length,visoesEvitadas:steps.reduce((s,step)=>s+step.visionAvoided,0),recuos:steps.filter(step=>step.fallback).map(step=>step.lot+': '+step.fallback),
    msTotal:steps.reduce((s,step)=>s+step.ms,0),motivos:reasons};
}

/**
 * provider 'real' (etapa 9, evals/documents/real.mjs): `real.provider` is the Edict's model provider (it traces its own calls);
 * `real.beforeLot(lot)` may stop the run before a lot (false: budget), `real.afterLot(lot,usage,ms)` receives the real use of the
 * lot and may stop the run after it (false: the cost rule). Without it, only the fake providers.
 */
/** What the scorer receives, in JSON: the report keeps it per lot so a change of the scorer is recomputed without new calls (rescore.mjs). */
export function scoreInput({documents,readings,catalog:_catalog,...rest}){
  return {...rest,documents:documents.map(({type,sourcePages})=>({type,sourcePages})),
    readings:[...readings].map(([pages,reading])=>[pages,{analysis:{points:reading.analysis?.points??[]}}])};
}
export async function runBase({provider='oracle',nativeText=false,dossier=false,catalog=undefined,transcription=false,raster='placeholder',only=null,real=null}={}){
  if(!['oracle','noisy','real'].includes(provider)||provider==='real'&&!real?.provider)throw new Error('Provedor de avaliação desconhecido.');
  const scores=[],calls={},attribution=[],results=[];
  for(const lot of lots.filter(item=>!only||only.includes(item.id))){
    const {source}=await buildLot(lot,{raster});
    if(provider==='real'&&await real.beforeLot?.(lot)===false)break;
    const started=performance.now();
    // With the real models, a lot that fails (a refused model response, a timeout) is recorded by the executor and the run goes on:
    // one bad answer must not lose the lots already paid for.
    try{
    // As the ModelRouter does in production: every model call is a step of the trace, with model, tokens and duration. The real
    // provider is the router itself, which traces its own calls.
    const raw=provider==='real'?null:oracle(lot,{mistakes:provider==='noisy'?NOISE[lot.id]??[]:[]});
    const fake=provider==='real'?{calls:[],respond(call){this.calls.push(call.schemaName);return real.provider.respond(call);},embed:(...input)=>real.provider.embed?.(...input),
      inspectionsAtOnce:limit=>real.provider.inspectionsAtOnce?.(limit)??limit}
      :{calls:raw.calls,respond:call=>traceStep('model_call',call.schemaName,null,()=>raw.respond(call),
      output=>({output:null,model:output.model,inputTokens:output.inputTokens,outputTokens:output.outputTokens}))};
    const scope={signal:AbortSignal.timeout(provider==='real'?600000:60000),authorize:async()=>{}};
    const {result:{prepared,readings},steps}=await captureTrace(async()=>{
    const prepared=await new DocumentQuality(fake,undefined,'visual',nativeText,dossier,transcription).preparePdf(source,client.cpf.replace(/\D/g,''),scope,{clientName:client.name,catalog});
    const archive=new DocumentArchive({},{},fake),readings=new Map();
    for(const document of prepared.documents){
      // As the agent does (preparedEvidence): the text layer, else the transcription of the inspection, else the identification.
      const units=document.sourcePages.map(page=>({label:`Página ${page}`,text:source.extraction.units[page-1].text||prepared.report.pages[page-1].text||prepared.report.pages[page-1].identification}));
      readings.set(document.sourcePages.join(','),await archive.summarizeTreatment({coverage:'full',issues:[],units},document.type,scope.signal,scope.authorize,undefined,[],
        {source:source.id,pages:document.sourcePages,document:prepared.documents.indexOf(document)+1}));
    }
    // As the agent does (recordReadings): the reading confirms or contests the type and brings facts and understanding.
    if(prepared.dossier)for(const document of prepared.documents){
      const reading=readings.get(document.sourcePages.join(','));
      if(!reading)continue;
      putDocument(prepared.dossier,document.sourcePages,'type',reading.analysis.kind,{stage:'reading',basis:['grouping']});
      putDocument(prepared.dossier,document.sourcePages,'understanding',{kind:reading.analysis.kind,summary:reading.analysis.summary,points:reading.analysis.points,uncertainties:reading.analysis.uncertainties},{stage:'reading'});
    }
    if(prepared.dossier)readDossier(JSON.parse(JSON.stringify(prepared.dossier)));
    return {prepared,readings};
    });
    attribution.push({id:lot.id,...attribute(steps)});
    for(const name of fake.calls)calls[name]=(calls[name]??0)+1;
    const usage=[...prepared.usage,...[...readings.values()].flatMap(reading=>reading.usage??[])],ms=Math.round(performance.now()-started);
    results.push({id:lot.id,prepared,usage,ms});
    const input={documents:prepared.documents,held:prepared.held,reviewPages:prepared.reviewPages,holderDifferences:prepared.holderDifferences,
      textPages:prepared.report.textPages,readings,pages:prepared.report.pages,dossier:prepared.dossier,catalog};
    scores.push(scoreLot(lot,input));
    if(provider==='real'&&await real.afterLot?.(lot,usage,ms,scoreInput(input))===false)break;
    }catch(error){
      if(provider!=='real'||!real.onError)throw error;
      if(await real.onError(lot,error,Math.round(performance.now()-started))===false)break;
    }
  }
  return {scores,results,summary:summarize(scores,calls),attribution,byStage:byStage(attribution),routing:routing(attribution)};
}

if(process.argv[1]&&import.meta.url===`file://${process.argv[1].replace(/\\/g,'/').replace(/^([A-Za-z]):/,'/$1:')}`||process.argv[1]?.endsWith('run.mjs')){
  const flags=Object.fromEntries(process.argv.slice(2).filter(arg=>arg.startsWith('--')).map(arg=>{const [k,v]=arg.slice(2).split('=');return [k,v??true];}));
  const only=process.argv.slice(2).find(arg=>!arg.startsWith('--'))?.split(',')??null;
  const {scores,summary,byStage,routing:routes}=await runBase({provider:flags.provider??'oracle',nativeText:Boolean(flags['native-text']),dossier:Boolean(flags.dossier),transcription:Boolean(flags.transcription),raster:flags.raster??'placeholder',only});
  for(const score of scores)console.log(`${score.worst?score.worst.padEnd(7):'ok     '} ${score.id}${score.findings.map(item=>`\n          ${item.severity} ${item.check}: ${item.detail}`).join('')}`);
  console.log(JSON.stringify(summary,null,2));
  console.log('Por etapa:',JSON.stringify(byStage,null,1));
  if(routes.lotes)console.log('Triagem:',JSON.stringify(routes,null,1));
}
