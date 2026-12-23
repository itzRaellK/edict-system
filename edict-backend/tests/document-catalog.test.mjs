// Etapa 6: the office's document type catalog in the treatment. No model is called; the catalog is a fictitious fixture.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CatalogReader,EMPTY_CATALOG,plainName,recognize,resolveType,titleByPattern} from '../dist/document-processing/catalog.js';
import {contestedDocuments} from '../dist/agents/document-quality.js';
import {runBase} from '../evals/documents/run.mjs';
import {catalog} from '../evals/documents/catalog.mjs';

test('nome e sinônimo levam ao tipo do catálogo, sem acento nem maiúscula; nome desconhecido fica sem tipo',()=>{
  assert.equal(plainName('  Carteira  de IDENTIDADE '),'carteira de identidade');
  assert.equal(resolveType(catalog,'carteira de identidade').name,'RG');
  assert.equal(resolveType(catalog,'CONTRATO DE HONORÁRIOS').name,'Contrato');
  assert.equal(resolveType(catalog,'Laudo médico'),null);
  assert.equal(resolveType(EMPTY_CATALOG,'RG'),null);
});

test('reconhecimento por marcador: título só nas primeiras linhas, a frase mais longa vence, empate não decide',()=>{
  assert.equal(recognize(catalog,'REPÚBLICA FEDERATIVA DO BRASIL\nCARTEIRA DE IDENTIDADE\nNome: x').type.name,'RG');
  assert.equal(recognize(catalog,'a\nb\nc\nd\nCarteira de identidade no meio do texto'),null,'marcador de título fora do título');
  assert.equal(recognize(catalog,'CONTRATO DE HONORÁRIOS ADVOCATÍCIOS - Página 1').phrase,'Contrato de honorários advocatícios');
  const tie={version:'x',types:[{...catalog.types[0],id:'a',markers:[{phrase:'Documento oficial',place:'anywhere'}]},{...catalog.types[1],id:'b',markers:[{phrase:'Documento oficial',place:'anywhere'}]}]};
  assert.equal(recognize(tie,'Documento oficial'),null);
  assert.equal(recognize(EMPTY_CATALOG,'Carteira de identidade'),null);
});

test('padrão de nome: marcadores preenchidos e separadores sem valor removidos',()=>{
  assert.equal(titleByPattern('{tipo} - {titular}',{type:'RG',holder:'Maria Fictícia',date:null}),'RG - Maria Fictícia');
  assert.equal(titleByPattern('{tipo} - {titular}',{type:'RG',holder:null,date:null}),'RG');
  assert.equal(titleByPattern('{data} - {tipo}',{type:'RG',holder:null,date:null}),'RG');
  assert.equal(titleByPattern(null,{type:'RG',holder:null,date:null}),null);
});

test('leitor do catálogo: guarda por um tempo, relê depois dele e, na falha, fica com o último bom (ou vazio)',async()=>{
  let now=0,calls=0,fail=false;
  const database={query:async()=>{calls++;if(fail)throw new Error('fora do ar');return {rows:[{version:'v'+calls,types:catalog.types}]};}};
  const reader=new CatalogReader(database,60000,()=>now);
  assert.equal((await reader.get()).version,'v1');
  now=59000;assert.equal((await reader.get()).version,'v1');assert.equal(calls,1);
  now=61000;assert.equal((await reader.get()).version,'v2','edição vale depois do cache, sem reconstruir');
  fail=true;now=200000;assert.equal((await reader.get()).version,'v2');
  const cold=new CatalogReader({query:async()=>{throw new Error('x');}});
  assert.deepEqual(await cold.get(),EMPTY_CATALOG);
});

test('contestação: só a leitura que aponta outro tipo do catálogo retém; tipo fora do catálogo é só divergência',()=>{
  const reading=kind=>({analysis:{kind,summary:'',points:[],uncertainties:[]},usage:[],extraction:{coverage:'full',issues:[],units:[]}});
  const documents=[{type:'RG'},{type:'RG'},{type:'Contrato'},{type:'RG'}];
  const readings=new Map([[0,reading('Carteira de identidade')],[1,reading('Contrato')],[2,reading('Procuração')],[3,{...reading('Contrato'),summaryPending:true}]]);
  assert.deepEqual([...contestedDocuments(documents,readings,catalog)],[1]);
  assert.equal(contestedDocuments(documents,readings,EMPTY_CATALOG).size,0);
});

test('catálogo vazio: o tratamento é igual ao de sem catálogo (mesmas chamadas e mesmos resultados)',async()=>{
  const off=await runBase({provider:'oracle',dossier:true}),empty=await runBase({provider:'oracle',dossier:true,catalog:EMPTY_CATALOG});
  assert.deepEqual(empty.summary,off.summary);
  assert.deepEqual(empty.results.map(r=>r.prepared.documents.map(d=>d.name)),off.results.map(r=>r.prepared.documents.map(d=>d.name)));
});

test('com catálogo: o agrupamento recebe os tipos, a página reconhecida, e o sinônimo vira o nome do catálogo',async()=>{
  const {results}=await runBase({provider:'noisy',dossier:true,catalog,only:['contracheque','contrato-nativo']});
  const contract=results.find(r=>r.id==='contrato-nativo').prepared;
  assert.equal(contract.documents[0].type,'Contrato');
  assert.equal(contract.documents[0].category,'office');
  assert.equal(contract.dossier.source.catalogVersion,'catalogo-de-teste-1');
  assert.equal(contract.dossier.documents[0].catalogTypeId,'00000000-0000-4000-8000-000000000002');
  // The payslip is not in the catalog: it keeps the proposed name and the ficha points it out.
  const payslip=results.find(r=>r.id==='contracheque').prepared;
  assert.ok(payslip.dossier.pending.some(item=>item.what==='tipo fora do catálogo'));
  assert.equal(payslip.documents[0].category,undefined,'sem catálogo, a pasta segue a regra do código');
});

test('com catálogo: padrão de nome do tipo, retenção quando só chega um lado, e o prompt lista os tipos',async()=>{
  const {DocumentQuality}=await import('../dist/document-processing/quality.js');
  const {buildLot}=await import('../evals/documents/build.mjs');
  const {oracle}=await import('../evals/documents/providers.mjs');
  const {lots}=await import('../evals/documents/cases.mjs');
  const run=async(id,extra={})=>{const lot=lots.find(item=>item.id===id),{source}=await buildLot(lot),fake=oracle(lot),calls=[];
    const provider={respond:call=>{calls.push(call);return fake.respond(call);}};
    const result=await new DocumentQuality(provider,undefined,'visual',false,true).preparePdf(source,'12345678909',{signal:AbortSignal.timeout(10000),authorize:async()=>{}},{clientName:'Maria Fictícia Avaliação',catalog,...extra});
    return {result,grouping:calls.find(call=>call.schemaName==='document_quality_grouping')};};
  const both=await run('rg-frente-verso');
  assert.match(both.result.documents[0].name,/ - RG - Maria Fictícia Avaliação\.pdf$/);
  assert.match(both.grouping.instructions,/Tipos do catálogo do escritório: .*"name":"RG".*"aliases":\["Carteira de identidade"\]/);
  assert.ok(JSON.parse(both.grouping.input[0].content).every(page=>page.catalogType==='RG'),'a página com o título do catálogo vai marcada');
  const single=await run('misto-cnh-residencia');
  assert.deepEqual(single.result.held.map(item=>[item.type,item.reasons]),[['RG',['back_side']]]);
  assert.equal(single.result.documents.length,1);
  const confirmed=await run('misto-cnh-residencia',{acceptHeld:true});
  assert.equal(confirmed.result.documents.length,2,'com a confirmação da pessoa, o lado único é guardado');
});
