// Ficha documental (docs/plans/pipeline-documental-integrado.md, etapa 4): versioned shared contract, traceability, confidence,
// divergences instead of overwrites, selective invalidation, legacy manifests and missing pages. No model is called.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DOSSIER_VERSION,STAGE_VERSIONS,createDossier,invalidate,openDivergences,paginationGaps,putDocument,putPage,readDossier,resolveDivergence,staleSlots} from '../dist/document-processing/dossier.js';

const fresh=(pages=3)=>createDossier({id:'doc-1',name:'lote.pdf',sha256:'a'.repeat(64),pages,area:'client'});

test('quem produziu cada informação, com evidência; outra etapa confirma, e a confirmação muda a confiança',()=>{
  const dossier=fresh();
  putDocument(dossier,[1,2],'type','RG',{stage:'grouping'});
  const document=dossier.documents[0];
  assert.equal(document.type.author.stage,'grouping');
  assert.equal(document.type.author.version,STAGE_VERSIONS.grouping);
  assert.deepEqual(document.type.evidence.pages,[1,2]);
  assert.equal(document.type.confidence,'inferido');
  putDocument(dossier,[1,2],'type','RG',{stage:'reading'});
  assert.equal(dossier.documents[0].type.confidence,'confirmado');
  assert.deepEqual(dossier.documents[0].type.confirmedBy,['reading']);
  assert.deepEqual(dossier.divergences,[]);
});

test('valor diferente nunca sobrescreve: vira divergência, o valor fica e a informação passa a contestada',()=>{
  const dossier=fresh();
  putDocument(dossier,[1],'type','Contrato',{stage:'grouping'});
  putDocument(dossier,[1],'type','Procuração',{stage:'reading'});
  assert.equal(dossier.documents[0].type.value,'Contrato');
  assert.equal(dossier.documents[0].type.confidence,'contestado');
  assert.deepEqual(dossier.divergences.map(item=>[item.path,item.kept.value,item.kept.stage,item.offered.value,item.offered.stage]),
    [['documents[1].type','Contrato','grouping','Procuração','reading']]);
  // Not even the owner replaces a valid value in silence.
  putDocument(dossier,[1],'type','Contrato de honorários',{stage:'grouping'});
  assert.equal(dossier.documents[0].type.value,'Contrato');
  assert.equal(dossier.divergences.length,2);
});

test('reprocessamento seletivo: página alterada limpa só a página, os documentos dela e o que veio deles',()=>{
  const dossier=fresh(3);
  for(const page of [1,2,3])putPage(dossier,page,'text',{content:'texto '+page,method:'pdf'},{stage:'extraction'});
  putDocument(dossier,[1,2],'type','RG',{stage:'grouping'});
  putDocument(dossier,[3],'type','Contrato',{stage:'grouping'});
  putDocument(dossier,[3],'facts',[{text:'Fato',pages:[3]}],{stage:'reading'});
  dossier.pending.push({what:'páginas ausentes',pages:[2],reason:'x',stage:'rules'});
  const cleared=invalidate(dossier,{pages:[2]});
  assert.deepEqual(cleared,['pages[2].text','documents[1]']);
  assert.equal(dossier.pages[0].text.value.content,'texto 1');
  assert.deepEqual(dossier.documents.map(item=>item.pages),[[3]]);
  assert.equal(dossier.documents[0].facts.value.length,1);
  assert.deepEqual(dossier.pending,[]);
});

test('reprocessamento seletivo: contrato novo de uma etapa limpa só o que ela escreveu e o que depende disso',()=>{
  const dossier=fresh(1);
  putPage(dossier,1,'text',{content:'texto',method:'pdf'},{stage:'extraction'});
  putDocument(dossier,[1],'type','Contrato',{stage:'grouping'});
  putDocument(dossier,[1],'facts',[{text:'Fato',pages:[1]}],{stage:'reading'});
  putDocument(dossier,[1],'understanding',{kind:'Contrato',summary:'Resumo',points:[],uncertainties:[]},{stage:'reading'});
  putDocument(dossier,[1],'holder','client',{stage:'rules'});
  dossier.documents[0].facts.author.version=STAGE_VERSIONS.reading-1;
  assert.deepEqual(staleSlots(dossier),['documents[1].facts']);
  assert.deepEqual(invalidate(dossier,{stage:'reading'}),['documents[1].facts','documents[1].understanding']);
  assert.equal(dossier.documents[0].type.value,'Contrato');
  assert.equal(dossier.documents[0].holder.value,'client');
  assert.equal(dossier.pages[0].text.value.content,'texto');
});

test('versionamento: a ficha volta igual pelo JSON; o manifesto antigo vira ficha de legado; o que não se lê é recusado',()=>{
  const dossier=fresh(1);
  putPage(dossier,1,'text',{content:'texto',method:'pdf'},{stage:'extraction'});
  assert.deepEqual(readDossier(JSON.parse(JSON.stringify(dossier))),dossier);
  assert.equal(dossier.version,DOSSIER_VERSION);
  const legacy=readDossier({version:1,documentId:'d',sha256:'b'.repeat(64),units:[{label:'Página 1',text:'Texto antigo'},{label:'Página 2',text:''}],coverage:'partial',issues:[],
    analysis:{kind:'Laudo',summary:'Resumo antigo',points:['Ponto, PG. 1'],uncertainties:[]},readingNotes:[]});
  assert.equal(legacy.pages.length,2);
  assert.equal(legacy.pages[0].text.author.stage,'legacy');
  assert.equal(legacy.pages[1].text,null);
  assert.equal(legacy.documents[0].understanding.value.summary,'Resumo antigo');
  assert.ok(staleSlots(legacy).length===0,'legado tem versão 0 da etapa legado: não é refeito sozinho');
  assert.throws(()=>readDossier({qualquer:'coisa'}),/dossier_unreadable/);
});

test('integridade: o original e as páginas são só referência; página fora do arquivo é recusada',()=>{
  const dossier=fresh(2);
  assert.throws(()=>putPage(dossier,3,'text',{content:'x',method:'pdf'},{stage:'extraction'}),/page_out_of_range/);
  assert.throws(()=>putDocument(dossier,[1],'facts',[],{stage:'reading'}),/document_not_grouped/);
  assert.deepEqual(Object.keys(dossier.source).sort(),['area','catalogVersion','id','name','pages','sha256']);
});

const page=(header,body='Corpo do documento.',footer='')=>[header,body,'Linha 2','Linha 3','Linha 4',footer].join('\n');
test('páginas ausentes: buraco, fim antes do total e começo depois do 1',()=>{
  assert.deepEqual(paginationGaps([page('Página 1 de 4'),page('Página 2 de 4'),page('Página 4 de 4')]).map(item=>[item.what,item.pages,item.reason]),
    [['páginas ausentes',[2,3],'depois da página 2 vem a 4 de 4']]);
  assert.deepEqual(paginationGaps([page('Página 1 de 3'),page('Página 2 de 3')]).map(item=>item.reason),['a sequência termina na página 2 de 3']);
  assert.deepEqual(paginationGaps([page('Pág. 2/3'),page('Pág. 3/3')]).map(item=>item.reason),['a sequência começa na página 2 de 3']);
});

test('páginas ausentes: anexo que recomeça em 1 é outra sequência, e número repetido é inconsistente',()=>{
  assert.deepEqual(paginationGaps([page('Página 1 de 2'),page('Página 2 de 2'),page('Anexo','x','Página 1 de 1')]),[]);
  assert.deepEqual(paginationGaps([page('1/3'),page('2/3'),page('2/3'),page('3/3')]).map(item=>item.what),['numeração inconsistente']);
  assert.deepEqual(paginationGaps([page('fl. 10'),page('fl. 11'),page('fl. 13')]).map(item=>item.reason),['depois da página 11 vem a 13']);
});

test('números que parecem paginação e não são: cláusula, artigo, data, valor, processo e número no meio do texto',()=>{
  const noise=[
    ['Cláusula 3. Das obrigações','Art. 4º da Lei 8.213/91'],['Governador Valadares, 10/12/2026','R$ 1.412,00'],
    ['Processo 0000000-00.2026.4.01.0000','Conforme a página 3 de 4 do laudo anterior'],['Item 2/5 da tabela de valores','Folha de pagamento de novembro'],
  ].map(([a,b])=>[a,'texto','mais texto',b,'linha','linha','fim do texto','linha','linha'].join('\n'));
  assert.deepEqual(paginationGaps(noise),[]);
});

test('concordar com o que recebeu não é confirmação: reaproveitamento fica à parte e não sobe a confiança',()=>{
  const dossier=fresh();
  putDocument(dossier,[1],'type','RG',{stage:'grouping',basis:['inspection']});
  putDocument(dossier,[1],'type','RG',{stage:'inspection'});
  putDocument(dossier,[1],'type','RG',{stage:'reading',basis:['grouping']});
  const type=dossier.documents[0].type;
  assert.equal(type.confidence,'inferido');
  assert.deepEqual(type.confirmedBy,[]);
  assert.deepEqual(type.reusedBy,['inspection','reading']);
  // A stage that saw nothing of the others is an independent confirmation.
  putDocument(dossier,[1],'type','RG',{stage:'extraction'});
  assert.equal(dossier.documents[0].type.confidence,'confirmado');
  assert.deepEqual(dossier.documents[0].type.confirmedBy,['extraction']);
});

test('divergência resolvida por uma pessoa: o histórico fica, o valor escolhido entra com quem decidiu, e não se resolve duas vezes',()=>{
  const dossier=fresh();
  putDocument(dossier,[1],'type','Recibo',{stage:'grouping'});
  putDocument(dossier,[1],'type','Demonstrativo de pagamento',{stage:'inspection'});
  assert.equal(openDivergences(dossier).length,1);
  assert.throws(()=>resolveDivergence(dossier,0,{by:'person',choice:'offered'}),/divergence_actor_required/);
  resolveDivergence(dossier,0,{by:'person',actor:'usuario-ficticio',choice:'offered',note:'É contracheque.'});
  const type=dossier.documents[0].type;
  assert.equal(type.value,'Demonstrativo de pagamento');
  assert.equal(type.confidence,'confirmado');
  assert.equal(type.author.stage,'person');
  assert.deepEqual(type.author.basis,['grouping','inspection']);
  assert.equal(dossier.divergences[0].kept.value,'Recibo','o histórico preserva os dois valores');
  assert.equal(dossier.divergences[0].resolution.actor,'usuario-ficticio');
  assert.deepEqual(openDivergences(dossier),[]);
  assert.throws(()=>resolveDivergence(dossier,0,{by:'person',actor:'outro',choice:'kept'}),/divergence_already_resolved/);
  // A correction that is neither value.
  putDocument(dossier,[1],'type','Holerite',{stage:'reading'});
  resolveDivergence(dossier,1,{by:'person',actor:'usuario-ficticio',choice:'other',value:'Contracheque'});
  assert.equal(dossier.documents[0].type.value,'Contracheque');
  assert.deepEqual(readDossier(JSON.parse(JSON.stringify(dossier))),dossier);
});
