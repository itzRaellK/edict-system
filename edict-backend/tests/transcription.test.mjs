// Etapa 7: inspection and transcription in one call (INSPECTION_TRANSCRIPTION), its reuse and its metrics. No model is called.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cer,wer,criticalFields,scoreTranscription} from '../evals/documents/transcription.mjs';
import {runBase} from '../evals/documents/run.mjs';
import {lots} from '../evals/documents/cases.mjs';
import {buildLot} from '../evals/documents/build.mjs';
import {oracle} from '../evals/documents/providers.mjs';
import {DocumentQuality,transcriptionRules} from '../dist/document-processing/quality.js';
import {needsVisualCheck} from '../dist/document-processing/dossier.js';

test('CER e WER: edições sobre o tamanho do texto certo, por caractere e por palavra',()=>{
  assert.equal(cer('abc','abd'),1/3);
  assert.equal(wer('a b c','a x c'),1/3);
  assert.equal(cer('texto igual','texto  igual'),0,'espaços repetidos não contam');
  assert.equal(cer('',''),0);assert.equal(cer('','algo'),1);
});

test('campos críticos: CPF, CNPJ, processo, data, valor, CID e CEP; número de cláusula não conta',()=>{
  const fields=criticalFields('CPF 123.456.789-09, CNPJ 11.222.333/0001-81, Processo 0000000-00.2026.4.01.0000, em 10/12/2026, R$ 1.412,00, CID M54.5, CEP 35000-000. Cláusula 3.');
  assert.deepEqual(fields.map(field=>field.kind),['CNPJ','CPF','processo','data','valor','CID','CEP']);
});

test('pontuação: trecho marcado [ilegível] é incerteza; valor trocado é erro; página ilegível completada é palpite',()=>{
  const truth='Paciente: Maria, CPF 123.456.789-09, em 20/11/2026.';
  assert.deepEqual(scoreTranscription(truth,truth).fields,{total:2,exact:2,uncertain:0,wrong:[]});
  assert.equal(scoreTranscription(truth,'Paciente: Maria, CPF [ilegível], em 20/11/2026.').fields.uncertain,1);
  assert.deepEqual(scoreTranscription(truth,'Paciente: Maria, CPF 123.456.789-19, em 20/11/2026.').fields.wrong.map(field=>field.value),['123.456.789-09']);
  assert.equal(scoreTranscription(truth,'[ilegível]',{unreadable:true}).guessed,false);
  assert.equal(scoreTranscription(truth,truth,{unreadable:true}).guessed,true);
});

test('com a chave: a inspeção pede o texto na mesma chamada, com as regras de fidelidade, e guarda à parte da inspeção sem texto',async()=>{
  const lot=lots.find(item=>item.id==='laudo-girado'),{source}=await buildLot(lot),fake=oracle(lot),calls=[],saved=new Map();
  const provider={respond:call=>{calls.push(call);return fake.respond(call);}};
  const checkpoints={read:async key=>saved.get(key),write:async(key,value)=>{saved.set(key,value);}};
  const scope={signal:AbortSignal.timeout(10000),authorize:async()=>{},checkpoints};
  await new DocumentQuality(provider,undefined,'visual',false,false,false).preparePdf(source,'12345678909',scope,{clientName:'Maria Fictícia Avaliação'});
  const before=calls.length;
  const result=await new DocumentQuality(provider,undefined,'visual',false,false,true).preparePdf(source,'12345678909',scope,{clientName:'Maria Fictícia Avaliação'});
  const inspection=calls.slice(before).find(call=>call.schemaName==='document_quality_pages');
  assert.ok(inspection,'a inspeção sem texto guardada não serve quando o texto é pedido');
  assert.ok(inspection.instructions.includes(transcriptionRules));
  assert.match(transcriptionRules,/exatamente como aparece/);assert.match(transcriptionRules,/\[ilegível\]/);
  assert.equal(result.report.pages[0].text,lot.pages[0].text);
  const again=calls.length;
  await new DocumentQuality(provider,undefined,'visual',false,false,true).preparePdf(source,'12345678909',scope,{clientName:'Maria Fictícia Avaliação'});
  assert.equal(calls.slice(again).filter(call=>call.schemaName==='document_quality_pages').length,0,'a transcrição guardada é reaproveitada');
});

test('reaproveitamento: a leitura do documento usa a transcrição da inspeção, sem chamada de visão a mais',async()=>{
  const off=await runBase({provider:'oracle',only:['laudo-girado']}),on=await runBase({provider:'oracle',transcription:true,only:['laudo-girado']});
  assert.deepEqual(on.summary.chamadas,off.summary.chamadas,'mesmas chamadas');
  const reading=on.results[0].prepared;
  assert.equal(reading.report.pages[0].text.includes('CID M54.5'),true);
  assert.equal(on.summary.transcricao['visão transcrita'].camposCriticos.exatos,3);
});

test('ficha: texto da visão com a origem e a confiança; trecho ilegível pede nova olhada na página original',async()=>{
  const {results}=await runBase({provider:'oracle',transcription:true,dossier:true,only:['digitalizacao-ruim','rg-frente-verso']});
  const bad=results.find(item=>item.id==='digitalizacao-ruim').prepared.dossier,good=results.find(item=>item.id==='rg-frente-verso').prepared.dossier;
  assert.equal(bad.pages[0].text.value.method,'visao');assert.equal(bad.pages[0].text.confidence,'incerto');
  assert.equal(needsVisualCheck(bad,1),true);
  assert.equal(good.pages[0].text.author.stage,'inspection');assert.equal(good.pages[0].text.confidence,'inferido');
  assert.equal(needsVisualCheck(good,1),false);
});

test('ruído: CPF trocado na transcrição é grave; página ilegível completada por palpite é grave',async()=>{
  const {scores}=await runBase({provider:'noisy',transcription:true,only:['laudo-girado']});
  assert.deepEqual(scores[0].findings.map(item=>item.check),['campo-critico']);
  const lot=lots.find(item=>item.id==='digitalizacao-ruim'),{source}=await buildLot(lot);
  const {scoreLot}=await import('../evals/documents/score.mjs');
  const prepared=await new DocumentQuality(oracle(lot,{mistakes:[{kind:'guess',page:1}]}),undefined,'visual',false,false,true)
    .preparePdf(source,'12345678909',{signal:AbortSignal.timeout(10000),authorize:async()=>{}},{clientName:'Maria Fictícia Avaliação'});
  const score=scoreLot(lot,{documents:prepared.documents,held:prepared.held,holderDifferences:prepared.holderDifferences,textPages:[],readings:new Map(),pages:prepared.report.pages});
  assert.ok(score.findings.some(item=>item.check==='transcricao-completada'));
});
