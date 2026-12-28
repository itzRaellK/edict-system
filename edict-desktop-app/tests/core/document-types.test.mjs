// Configurações → Tipos de documento (etapa 6 do pipeline documental): the bridge checks every input and only builds fixed
// views and tables; the database refusals become the rule the person broke.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {documentTypeRequest,documentType,documentTypePage,documentTypeHistory,documentTypeFailure,validTitlePattern}=require('../../dist-electron/shared/document-types.js');
const id=n=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const fields={name:' RG ',description:null,category:'personal',title_pattern:'{tipo} - {titular}',review_back_side:true,review_valid_days:null};

test('lista e histórico: só as views do catálogo, com filtros conhecidos',()=>{
  const list=documentTypeRequest('list',{filters:{search:' Carteira ',status:'active'}}).read;
  assert.equal(list.view,'document_types_overview');
  assert.deepEqual(list.filters,[{column:'',operator:'or',value:'name.imatch."Carteira"'},{column:'status',operator:'eq',value:'active'}]);
  assert.equal(documentTypeRequest('list',{filters:{category:'personal'}}),null);
  const history=documentTypeRequest('history',{typeId:id(1)}).read;
  assert.equal(history.view,'document_type_history');
  assert.deepEqual(history.filters,[{column:'type_id',operator:'eq',value:id(1)}]);
  assert.deepEqual(history.order,['-occurred_at','id']);
  assert.equal(documentTypeRequest('history',{typeId:'x'}),null);
});

test('salvar: tipo e configuração; sem configuração quando tudo é o padrão do Edict',()=>{
  // One call of documents.save_document_type: the type and its settings in one transaction.
  assert.deepEqual(documentTypeRequest('save',{id:null,settingsId:null,fields}).save,{p_id:null,p_settings_id:null,p_type:{name:'RG',description:null},
    p_settings:{category:'personal',title_pattern:'{tipo} - {titular}',review_back_side:true,review_valid_days:null}});
  assert.equal(documentTypeRequest('save',{id:id(1),settingsId:null,fields:{...fields,category:null,title_pattern:'',review_back_side:false}}).save.p_settings,null);
  // A type that had settings keeps the row, now with the defaults, instead of leaving the old values.
  const reset=documentTypeRequest('save',{id:id(1),settingsId:id(2),fields:{...fields,category:null,title_pattern:null,review_back_side:false}}).save;
  assert.equal(reset.p_settings_id,id(2));assert.deepEqual(reset.p_settings,{category:null,title_pattern:null,review_back_side:false,review_valid_days:null});
});

test('salvar recusa o que o banco recusaria: padrão de nome, validade, pasta, campo desconhecido',()=>{
  for(const pattern of ['{titular}','{tipo} {cpf}','{tipo}/x','{tipo} }'])assert.equal(documentTypeRequest('save',{id:null,settingsId:null,fields:{...fields,title_pattern:pattern}}),null,pattern);
  for(const pattern of ['{tipo}','{tipo} - {titular} - {data}'])assert.ok(validTitlePattern(pattern),pattern);
  assert.equal(documentTypeRequest('save',{id:null,settingsId:null,fields:{...fields,review_valid_days:0}}),null);
  // Processo é pasta padrão aceita desde 28/12/2026 (o código identifica o processo ou pergunta em qual guardar).
  assert.notEqual(documentTypeRequest('save',{id:null,settingsId:null,fields:{...fields,category:'process'}}),null);
  assert.equal(documentTypeRequest('save',{id:null,settingsId:null,fields:{...fields,category:'lawsuits'}}),null);
  assert.equal(documentTypeRequest('save',{id:null,settingsId:null,fields:{...fields,code:'x'}}),null);
  assert.equal(documentTypeRequest('save',{id:null,settingsId:null,fields:{...fields,name:'  '}}),null);
});

test('sinônimos e frases: escrita direta na tabela certa; frase curta recusada antes do banco',()=>{
  assert.deepEqual(documentTypeRequest('addAlias',{typeId:id(1),alias:' Carteira de identidade '}),
    {write:{write:'insert',schema:'documents',table:'document_type_aliases',values:{type_id:id(1),alias:'Carteira de identidade'}},typeId:id(1)});
  assert.equal(documentTypeRequest('addMarker',{typeId:id(1),phrase:'RG',place:'title'}),null);
  assert.equal(documentTypeRequest('addMarker',{typeId:id(1),phrase:'Carteira de identidade',place:'body'}),null);
  assert.equal(documentTypeRequest('removeMarker',{typeId:id(1),id:id(3)}).write.table,'document_type_markers');
  assert.equal(documentTypeRequest('remove',{id:id(1)}).write.table,'document_types');
});

test('leitura da view: linha malformada é falha; recusas do banco viram a regra quebrada',()=>{
  const row={id:id(1),name:'RG',description:null,status:'active',updated_at:'2026-12-23T12:00:00Z',aliases:[{id:id(2),alias:'Carteira de identidade'}],
    markers:[{id:id(3),phrase:'Carteira de identidade',place:'title'}],settings_id:id(4),category:'personal',title_pattern:'{tipo}',review_back_side:true,review_valid_days:null};
  assert.equal(documentType(row).aliases[0].alias,'Carteira de identidade');
  assert.equal(documentType({...row,markers:[{id:id(3),phrase:'x',place:'body'}]}),null);
  assert.equal(documentTypePage([row]).rows.length,1);
  assert.equal(documentTypeHistory([{id:'e',occurred_at:'2026-12-23T12:00:00Z',event_type:'created',source_table:'document_types',actor:'Edict',content:'name: RG'}]).length,1);
  assert.equal(documentTypeFailure({code:'23505',message:'document_type_name_ambiguous'}),'name_conflict');
  assert.equal(documentTypeFailure({code:'23505',message:'document_type_marker_ambiguous'}),'marker_conflict');
  assert.equal(documentTypeFailure({code:'23514',message:'new row ... violates check constraint "document_type_settings_title_pattern_check"'}),'pattern_invalid');
  assert.equal(documentTypeFailure({code:'42501',message:'permission denied'}),null);
});
