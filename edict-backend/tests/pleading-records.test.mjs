import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pleadingRecordAdapter} from '../dist/pleading-records.js';

const caseId=randomUUID(),actor={id:randomUUID(),authId:randomUUID(),name:'Ana',role:'admin'};
const types=[{id:randomUUID(),name:'Petição inicial'},{id:randomUUID(),name:'Impugnação'}];
const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** A session that answers by the query, and keeps what was asked. */
function database(answers){
  const asked=[];
  return {asked,async query(sql,params){asked.push({sql,params});for(const [pattern,rows] of answers)if(pattern.test(sql))return {rows:typeof rows==='function'?rows(params):rows,rowCount:1};return {rows:[],rowCount:0};}};
}
const base=[
  [/FROM matters.cases_overview/,[{id:caseId,client:'Maria Lima',matter:'BPC/LOAS',lawsuit_number:'50012345620268130025',protocol_number:null}]],
  [/FROM pleadings.pleading_types_overview/,types],
  [/FROM users.users WHERE id=users.current_actor_id/,[{id:actor.id,name:'Ana'}]],
];
const request=more=>({action:'creation',caseRef:caseId,pleadingType:'petição inicial',instructions:'Destacar a renda per capita',responsible:null,attachment:false,...more});

test('a pleading to write becomes a card: client, process, type, responsible and guidance, with the command kept for the confirmation',async()=>{
  const prepared=await pleadingRecordAdapter().prepare(database(base),request());
  assert.equal(prepared.change.entity,'pleading');assert.equal(prepared.change.operation,'create');assert.equal(prepared.change.action,'Escrever peça');
  assert.equal(prepared.change.title,'Petição inicial · Maria Lima');
  assert.deepEqual(prepared.change.details.map(item=>item.label),['Cliente','Processo','Peça','Pedido','Responsável','Orientação']);
  assert.match(prepared.change.details[1].value,/^5001234-56\.2026\.8\.13\.0025 · BPC\/LOAS$/);
  assert.deepEqual(prepared.data,{action:'creation',caseId,typeId:types[0].id,responsibleId:actor.id,instructions:'Destacar a renda per capita',pleadingId:null,attachmentId:null});
  // Without the type, the Sophia asks, listing the types the office has.
  const missing=await pleadingRecordAdapter().prepare(database(base),request({pleadingType:null}));
  assert.match(missing.clarification,/Tipos disponíveis: Petição inicial, Impugnação/);
});

test('writing a pleading the process already has rewrites it (no second pleading); one being written is a question',async()=>{
  const existing=randomUUID(),with_=situation=>[...base,[/FROM pleadings.pleadings_overview/,[{id:existing,situation}]]];
  const again=await pleadingRecordAdapter().prepare(database(with_('reviewing')),request());
  assert.equal(again.data.pleadingId,existing);assert.equal(again.change.details.find(item=>item.label==='Pedido').value,'Escrever de novo (a versão atual é descartada)');
  assert.match((await pleadingRecordAdapter().prepare(database(with_('generating')),request())).clarification,/já está sendo escrita/);
  const calls=[],pleadings={generate:async(_who,id,origin)=>{calls.push([id,origin]);return {generationId:'g9'};},create:async()=>{throw new Error('não deve criar');}};
  const db=database([]);
  await pleadingRecordAdapter({pleadings}).apply(db,'create',again.data,[],{actor,conversationId:randomUUID(),requestId:randomUUID()});
  assert.deepEqual(calls,[[existing,{instructions:'Destacar a renda per capita'}]]);
  assert.ok(db.asked.some(item=>/INSERT INTO sophia.pleading_requests/.test(item.sql)&&item.params[2]==='g9'));
});

test('a correction takes the draft of the process; none, several or still being written becomes a question',async()=>{
  const pleadingId=randomUUID();
  const draft=rows=>[...base,[/FROM pleadings.pleadings_overview/,rows]];
  const one=await pleadingRecordAdapter().prepare(database(draft([{id:pleadingId,pleading_type_id:types[0].id,pleading_type:'Petição inicial',situation:'reviewing'}])),request({action:'correction',pleadingType:null}));
  assert.equal(one.change.operation,'update');assert.equal(one.change.action,'Corrigir peça');assert.equal(one.data.pleadingId,pleadingId);
  assert.match((await pleadingRecordAdapter().prepare(database(draft([])),request({action:'correction',pleadingType:null}))).clarification,/Não há peça com rascunho/);
  assert.match((await pleadingRecordAdapter().prepare(database(draft([{id:pleadingId,pleading_type:'Petição inicial',situation:'generating'}])),request({action:'correction',pleadingType:null}))).clarification,/ainda está sendo escrita/);
  const two=draft([{id:pleadingId,pleading_type:'Petição inicial',situation:'reviewing'},{id:randomUUID(),pleading_type:'Impugnação',situation:'reviewing'}]);
  assert.match((await pleadingRecordAdapter().prepare(database(two),request({action:'correction',pleadingType:null}))).clarification,/mais de uma peça/);
});

test('a pleading attached in Word is corrected; a PDF or no file is a question',async()=>{
  const conversationId=randomUUID(),file=randomUUID(),turn={conversationId,requestId:randomUUID(),documentIds:[file]};
  const attached=mime=>[...base,[/FROM documents.document_overview/,[{id:file,name:'inicial.docx',mime_type:mime}]]];
  const docx=await pleadingRecordAdapter().prepare(database(attached(DOCX)),request({action:'correction',attachment:true}),turn);
  assert.equal(docx.data.attachmentId,file);assert.ok(docx.change.details.some(item=>item.label==='Arquivo'&&item.value==='inicial.docx'));
  assert.match((await pleadingRecordAdapter().prepare(database(attached('application/pdf')),request({action:'correction',attachment:true}),turn)).clarification,/Word \(DOCX\)/);
  assert.match((await pleadingRecordAdapter().prepare(database(base),request({action:'correction',attachment:true}),{...turn,documentIds:[]})).clarification,/Anexe a peça/);
});

test('the confirmation puts the pleading in the queue and the Sophia keeps the link to the conversation',async()=>{
  const conversationId=randomUUID(),requestId=randomUUID(),calls=[];
  const pleadings={
    create:async(who,input)=>{calls.push(['create',who.id,input]);return {generationId:'g1'};},
    correct:async(who,id,origin)=>{calls.push(['correct',id,origin]);return {generationId:'g2'};},
    correctUploaded:async(who,input,source,origin)=>{const parts=[];for await(const part of source)parts.push(part);calls.push(['uploaded',input.instructions,Buffer.concat(parts).toString(),origin]);return {generationId:'g3'};},
  };
  const archive={openOriginal:async(_who,conversation,id)=>{assert.equal(conversation,conversationId);return {name:'inicial.docx',open:async()=>(async function*(){yield Buffer.from('PK docx');})()};}};
  const adapter=pleadingRecordAdapter({pleadings,archive}),context={actor,conversationId,requestId};
  const command=more=>({action:'creation',caseId,typeId:types[0].id,responsibleId:actor.id,instructions:'Destacar a renda',pleadingId:null,attachmentId:null,...more});
  for(const [data,generation] of [[command(),'g1'],[command({action:'correction',pleadingId:randomUUID()}),'g2'],[command({action:'correction',attachmentId:randomUUID()}),'g3']]){
    const db=database([]);
    await adapter.apply(db,'create',data,[],context);
    const link=db.asked.find(item=>/INSERT INTO sophia.pleading_requests/.test(item.sql));
    assert.deepEqual(link.params,[conversationId,requestId,generation]);
  }
  assert.equal(calls[0][0],'create');assert.equal(calls[0][2].instructions,'Destacar a renda');
  assert.deepEqual(calls[1][2],{instructions:'Destacar a renda'});
  // The attached file becomes the draft of a new pleading; the guidance goes to the correction, not to the pleading.
  assert.deepEqual(calls[2].slice(1),[null,'PK docx',{instructions:'Destacar a renda'}]);
  // Preparing never needs the services; confirming does.
  await assert.rejects(pleadingRecordAdapter().apply(database([]),'create',command(),[],context),/integration_unavailable/);
});
