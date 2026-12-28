// The documental base scores what it should (docs/plans/pipeline-documental-integrado.md, etapa 2): a perfect fake model
// scores every document right; each known mistake is found with its severity; the text route removes vision calls.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runBase,NOISE} from '../evals/documents/run.mjs';
import {lots} from '../evals/documents/cases.mjs';

test('base documental: pelo menos 15 lotes, com múltiplos titulares, página ausente, digitalização ruim e dados contraditórios',()=>{
  assert.ok(lots.length>=15);
  for(const id of ['dois-titulares','pagina-ausente','digitalizacao-ruim','cpf-contraditorio','misto-cnh-residencia'])assert.ok(lots.some(lot=>lot.id===id),id);
  assert.ok(lots.flatMap(lot=>lot.pages).every(page=>!page.holder||/Fictíci/.test(page.holder.name)),'só pessoas fictícias');
});

test('oráculo: todo documento certo; só a página ausente aparece, porque o tratamento não a procura',async()=>{
  const {scores,summary}=await runBase({provider:'oracle'});
  assert.equal(summary.precisao,1);
  assert.deepEqual(summary.falhas,{critica:0,grave:1,leve:0});
  assert.deepEqual(scores.filter(score=>score.worst).map(score=>score.id),['pagina-ausente']);
});

test('ruído conhecido: cada erro injetado é encontrado, e trocar o titular é crítico',async()=>{
  const {scores}=await runBase({provider:'noisy'});
  const found=Object.fromEntries(scores.map(score=>[score.id,score.findings.map(item=>item.severity+' '+item.check)]));
  assert.deepEqual(found['dois-titulares'],['critica titular']);
  assert.deepEqual(found['rg-frente-verso'],['grave agrupamento']);
  assert.deepEqual(found['contracheque'],['grave tipo']);
  // The fourth is noise of the transcription (etapa 7): without a transcription asked, it reaches nothing.
  assert.equal(Object.keys(NOISE).length,4);
  assert.deepEqual(found['laudo-girado'],[]);
});

test('rota de texto: mesmas respostas do oráculo, com menos chamadas de visão',async()=>{
  const visual=await runBase({provider:'oracle'}),text=await runBase({provider:'oracle',nativeText:true});
  assert.equal(text.summary.precisao,1);
  assert.equal(visual.summary.chamadas.document_quality_pages,29);
  assert.ok(text.summary.chamadas.document_quality_pages<visual.summary.chamadas.document_quality_pages);
  assert.ok(text.summary.porMetodo.texto.documentos>0);
});

test('atribuição: cada chamada de modelo pertence a uma só etapa de documento, e cada página é inspecionada uma vez',async()=>{
  const {attribution}=await runBase({provider:'oracle',nativeText:true});
  for(const lot of attribution){
    assert.equal(lot.orphans,0,lot.id+': chamada sem etapa');
    const inspected=lot.steps.filter(step=>step.stage==='inspection').flatMap(step=>step.pages);
    assert.equal(new Set(inspected).size,inspected.length,lot.id+': página contada duas vezes');
    const total=lots.find(item=>item.id===lot.id).pages.length;
    assert.deepEqual([...inspected].sort((a,b)=>a-b),Array.from({length:total},(_,i)=>i+1),lot.id);
    assert.ok(lot.steps.filter(step=>step.stage==='grouping').every(step=>step.shared&&step.calls===1));
    assert.ok(lot.steps.filter(step=>step.stage==='facts'||step.stage==='summary').every(step=>step.document>=1&&step.pages.length));
  }
});

test('atribuição: o resultado reaproveitado vira passo sem chamada, e o custo só existe quando o modelo tem preço',async()=>{
  const {DocumentQuality}=await import('../dist/document-processing/quality.js');
  const {captureTrace}=await import('../dist/traces.js');
  const {buildLot}=await import('../evals/documents/build.mjs');
  const {oracle}=await import('../evals/documents/providers.mjs');
  const {attribute}=await import('../evals/documents/run.mjs');
  const lot=lots.find(item=>item.id==='rg-frente-verso'),{source}=await buildLot(lot),saved=new Map();
  const checkpoints={read:async key=>saved.get(key),write:async(key,value)=>{saved.set(key,value);}};
  const scope={signal:AbortSignal.timeout(10000),authorize:async()=>{},checkpoints};
  const run=()=>captureTrace(()=>new DocumentQuality(oracle(lot),undefined,'visual',false).preparePdf(source,'12345678909',scope,{clientName:'Maria Fictícia Avaliação'}));
  await run();
  const second=attribute((await run()).steps);
  assert.deepEqual(second.steps.map(step=>[step.stage,step.reused??false,step.calls]),[['inspection',true,0],['grouping',true,0]]);
  assert.equal(second.steps[0].cost,0,'passo sem chamada custa zero');
});

test('ficha ligada: a página ausente é apontada, sem alarme falso nos outros lotes, e a ficha volta igual pelo JSON',async()=>{
  const {scores,summary}=await runBase({provider:'oracle',dossier:true,nativeText:true});
  assert.deepEqual(summary.falhas,{critica:0,grave:0,leve:0});
  assert.equal(scores.find(score=>score.id==='pagina-ausente').worst,null);
  assert.deepEqual(summary.divergencias,{});
});

test('ficha ligada: o tipo errado do agrupamento é contestado pela inspeção e vira divergência, sem sobrescrever',async()=>{
  const {scores}=await runBase({provider:'noisy',dossier:true});
  assert.deepEqual(scores.find(score=>score.id==='contracheque').divergences,['documents[].type: grouping × inspection']);
});

test('avaliador: página em conferência conta como retida, grafia de/do é o mesmo tipo e o RG de um lado só segue o catálogo',async()=>{
  const {scoreLot}=await import('../evals/documents/score.mjs');
  const {catalog}=await import('../evals/documents/catalog.mjs');
  const base={held:[],holderDifferences:[],textPages:[],readings:new Map(),pages:[]};
  const bad=lots.find(lot=>lot.id==='digitalizacao-ruim');
  assert.equal(scoreLot(bad,{...base,documents:[],reviewPages:[1]}).worst,null);
  const denial=lots.find(lot=>lot.id==='indeferimento-inss');
  assert.ok(!scoreLot(denial,{...base,documents:[{type:'Notificação de indeferimento',sourcePages:[1]}]}).findings.some(item=>item.check==='tipo'));
  assert.ok(scoreLot(denial,{...base,documents:[{type:'Notificação de exigência',sourcePages:[1]}]}).findings.some(item=>item.check==='tipo'));
  const two=lots.find(lot=>lot.id==='dois-titulares');
  const held={...base,documents:[],held:[{type:'RG',pages:[1]},{type:'RG',pages:[2]}],holderDifferences:[{pages:[2]}]};
  assert.equal(scoreLot(two,{...held,catalog}).worst,null);
  assert.ok(scoreLot(two,held).findings.some(item=>item.check==='retencao'));
});
