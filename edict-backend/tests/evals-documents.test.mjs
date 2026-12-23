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
  assert.equal(Object.keys(NOISE).length,3);
});

test('rota de texto: mesmas respostas do oráculo, com menos chamadas de visão',async()=>{
  const visual=await runBase({provider:'oracle'}),text=await runBase({provider:'oracle',nativeText:true});
  assert.equal(text.summary.precisao,1);
  assert.equal(visual.summary.chamadas.document_quality_pages,29);
  assert.ok(text.summary.chamadas.document_quality_pages<visual.summary.chamadas.document_quality_pages);
  assert.ok(text.summary.porMetodo.texto.documentos>0);
});
