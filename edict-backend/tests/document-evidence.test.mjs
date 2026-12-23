// Etapa 8: the search and the pleadings over the ficha (DOCUMENT_EVIDENCE). No model is called: fake providers and databases.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DocumentArchive} from '../dist/document-processing/archive.js';
import {preparePleading,uncertainPage,uncertainDoubts,holdUncertain} from '../dist/pleadings/generation.js';
import {pleadingGuides} from '../dist/pleadings/guides/index.js';
import {catalog} from './fixtures/pleading-instructions.mjs';
import {loasCase} from './fixtures/pleading-case.mjs';

const signal=AbortSignal.timeout(20000),knowledge={guides:pleadingGuides,instructions:catalog};
const keys=pleadingGuides.flatMap(guide=>guide.information.map(item=>guide.id+'/'+item.id));
const gathered=(source=[1,1])=>({residence:{city:'Caratinga',state:'MG'},subjects:['benefício assistencial renda'],checks:[],
  items:keys.map(key=>({key,status:'found',value:'x',sources:[{document:source[0],page:source[1]}],note:null}))});
const fake=(...answers)=>{const calls=[];return {calls,respond:async call=>{calls.push(call);return {text:JSON.stringify(answers.shift()),model:'fake',inputTokens:1,outputTokens:1};}};};
const illegible=loasCase.documents.map((document,index)=>index===0?{...document,pages:['Nome: MARIA FICTÍCIA DA SILVA. CPF: [ilegível].',...document.pages.slice(1)]}:document);

test('página incerta: sem texto ou com [ilegível]',()=>{
  assert.equal(uncertainPage('CPF [ilegível]'),true);assert.equal(uncertainPage('   '),true);assert.equal(uncertainPage('CPF 123.456.789-09'),false);
});

test('peças: o dado que só página ilegível sustenta vai à página original, escolhido pelo código, e sem confirmação vira conflito',async()=>{
  const asked=[],subject={...loasCase,documents:illegible,evidenceRules:true,look:async(...input)=>{asked.push(input);return null;}};
  const provider=fake({choices:[1,2,4]},gathered(),gathered()),work=await preparePleading(provider,knowledge,subject,signal);
  assert.deepEqual(provider.calls.map(call=>call.schemaName),['pleading_choice','pleading_information','pleading_information']);
  assert.equal(asked.length,1,'uma conferência por página');assert.deepEqual(asked[0].slice(0,2),[1,1]);assert.match(asked[0][2],/trecho ilegível/);
  const content=provider.calls[1].input[0].content;
  assert.match(content,/"pagina":1,"texto":"Nome: MARIA FICTÍCIA DA SILVA. CPF: \[ilegível\].","incerta":true/);assert.match(content,/"aviso_paginas"/);
  assert.ok(work.information.every(item=>item.status==='conflict'&&/página com trecho ilegível/.test(item.note)),'nada que só a página ilegível sustenta vira fato confirmado');
});

test('peças: a conferência que responde confirma o dado; página legível não é conferida à força',async()=>{
  const subject={...loasCase,documents:illegible,evidenceRules:true,look:async()=>'MARIA FICTÍCIA DA SILVA, CPF 123.456.789-09'};
  const work=await preparePleading(fake({choices:[1,2,4]},gathered(),gathered()),knowledge,subject,signal);
  assert.ok(work.information.every(item=>item.status==='found'));assert.equal(work.checks.length,1);
  const legible=await preparePleading(fake({choices:[1,2,4]},gathered([2,1])),knowledge,{...subject,look:async()=>{throw new Error('não deveria conferir');}},signal);
  assert.ok(legible.information.every(item=>item.status==='found'));assert.equal(legible.checks,undefined);
});

test('peças sem a chave: igual a antes (sem marca, sem conferência escolhida pelo código)',async()=>{
  const asked=[],subject={...loasCase,documents:illegible,look:async(...input)=>{asked.push(input);return null;}};
  const provider=fake({choices:[1,2,4]},gathered()),work=await preparePleading(provider,knowledge,subject,signal);
  assert.equal(asked.length,0);assert.doesNotMatch(provider.calls[1].input[0].content,/incerta|aviso_paginas/);
  assert.ok(work.information.every(item=>item.status==='found'));
  assert.deepEqual(uncertainDoubts(work.information,subject,[]),[]);assert.deepEqual(holdUncertain(work.information,subject,[]),work.information);
});

const sections=texts=>texts.map((text,ordinal)=>({ordinal,unit:'Página 1',start:0,end:text.length,text}));
function archiveWith(stored){
  const embeds=[],provider={embed:async input=>{embeds.push(input);return {vectors:input.map(()=>[0.5,0.5]),model:'fake-embedding',inputTokens:input.length};}};
  // As the database: only the sections of the same model come back (embedding_model=$2).
  const database={query:async(sql,args)=>{if(/FROM documents\.sections/.test(sql)&&/embedding_model=\$2/.test(sql))return {rows:stored.filter(row=>(row.model??'text-embedding-3-small')===args[1])};throw new Error('consulta inesperada');}};
  return {archive:new DocumentArchive(database,{},provider),embeds};
}

test('indexação seletiva: trecho com o mesmo texto reaproveita o embedding guardado; só o novo é calculado',async()=>{
  const {archive,embeds}=archiveWith([{content:'Texto que não mudou.',embedding:'[1,0]'}]);
  archive.evidence=true;
  const usage=[],indexed=await archive.embedSections(randomUUID(),sections(['Texto que não mudou.','Texto novo.','Texto novo.']),signal,undefined,usage);
  assert.deepEqual(embeds,[['Texto novo.']]);
  assert.deepEqual(indexed.map(item=>item.embedding),[[1,0],[0.5,0.5],[0.5,0.5]]);
  assert.deepEqual(indexed.map(item=>item.unit),['Página 1','Página 1','Página 1'],'a página de origem continua em cada trecho');
  assert.deepEqual(indexed.map(item=>item.embedding_model),['text-embedding-3-small','fake-embedding','fake-embedding'],'cada trecho leva o modelo que gerou o embedding');
  const same=archiveWith([{content:'A.',embedding:'[1,0]'},{content:'B.',embedding:'[0,1]'}]);same.archive.evidence=true;
  await same.archive.embedSections(randomUUID(),sections(['A.','B.']),signal,undefined,[]);
  assert.deepEqual(same.embeds,[],'texto igual: nenhum embedding novo');
});

test('indexação sem a chave: todo trecho é calculado de novo, como antes',async()=>{
  const {archive,embeds}=archiveWith([{content:'A.',embedding:'[1,0]'}]);
  await archive.embedSections(randomUUID(),sections(['A.','B.']),signal,undefined,[]);
  assert.deepEqual(embeds,[['A.','B.']]);
});

test('busca: trecho com parte ilegível volta marcado como incerto, com o aviso de conferir a página',async()=>{
  const rows=[{document_id:randomUUID(),unit_label:'Página 1',start_offset:0,end_offset:20,content:'CPF [ilegível] do titular',name:'Procedimento',similarity:0.9},
    {document_id:randomUUID(),unit_label:'Página 2',start_offset:0,end_offset:20,content:'Texto legível',name:'Procedimento',similarity:0.8}];
  const make=evidence=>{const archive=new DocumentArchive({query:async()=>({rows})},{},{embed:async()=>({vectors:[[0.1]],model:'fake',inputTokens:1})});archive.evidence=evidence;
    return archive.tools({id:randomUUID(),authId:randomUUID()},signal).find(tool=>tool.id==='document_search');};
  const on=JSON.parse((await make(true).run(JSON.stringify({query:'cpf do titular',cpf:null,client:null,process:null}))).text);
  assert.deepEqual(on.items.map(item=>item.incerto??false),[true,false]);assert.match(on.aviso,/não os trate como fato confirmado/);
  assert.equal(on.items[0].unit_label,'Página 1');
  const off=JSON.parse((await make(false).run(JSON.stringify({query:'cpf do titular',cpf:null,client:null,process:null}))).text);
  assert.equal(off.aviso,undefined);assert.ok(off.items.every(item=>item.incerto===undefined));
});

test('indexação seletiva: embedding de outro modelo, ou de modelo desconhecido, não é reaproveitado',async()=>{
  const {archive,embeds}=archiveWith([{content:'Mesmo texto.',embedding:'[1,0]',model:'outro-modelo'}]);archive.evidence=true;
  const indexed=await archive.embedSections(randomUUID(),sections(['Mesmo texto.']),signal,undefined,[]);
  assert.deepEqual(embeds,[['Mesmo texto.']]);assert.equal(indexed[0].embedding_model,'fake-embedding');
});
