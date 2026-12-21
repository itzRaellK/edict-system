import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {zodTextFormat} from 'openai/helpers/zod';
import {findPlace} from '../dist/client-folders.js';
import {ClientChangeBody,ClientDocuments,ClientUploadQuery} from '../dist/client-documents.js';
import {clientKey} from '../dist/integrations/backblaze.js';
import {documentPreparationAgent} from '../dist/agents/document-quality.js';
import {clientFolderSave} from '../dist/agents/client-folder.js';

const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0'),client=id(1),actor={id:id(2),authId:id(3),name:'Ana',role:'x'},cpf='52998224725';
const bpc={id:id(10),type:'Benefício de Prestação Continuada (BPC/LOAS)',protocol:'1234567890',lawsuit:null,phase:'Administrativo'},
  age={id:id(11),type:'Aposentadoria por idade',protocol:null,lawsuit:'90001140020268130025',phase:'Judicial'};
/** Cases of the client and folders of Financeiro, answering by the text of the query. */
function database(cases,folders=[]){
  const query=async(sql,params=[])=>{
    if(/current_actor_id/.test(sql))return {rows:[{allowed:true}],rowCount:1};
    if(/find_client_by_document/.test(sql))return {rows:[{data:params[2]===cpf?{id:client,name:'Maria'}:null}]};
    if(/plan_client_document/.test(sql))return {rows:[{data:{id:id(80),name:'x.pdf',key:`clients/${client}/${params[3]}/x.pdf`,title:params[5]}}]};
    if(/save_client_document/.test(sql))return {rows:[{data:{id:id(80),name:'x.pdf',args:params}}]};
    if(/INSERT INTO documents.folders/.test(sql)){const row={id:id(50+folders.length),[/case_id/.test(sql)?'case_id':'name']:params[1]};folders.push(row);return {rows:[{id:row.id}]};}
    if(/FROM documents.folders/.test(sql))return {rows:folders.filter(row=>/case_id=/.test(sql)?row.case_id===params[1]:row.name?.toLowerCase()===params[1].toLowerCase())};
    if(/AND \(/.test(sql))return {rows:cases.filter(item=>item.protocol===params[0]||item.lawsuit===params[0].replace(/\D/g,''))};
    if(/FROM matters.cases_overview/.test(sql)){assert.equal(params[0],client);return {rows:cases};}
    return {rows:[],rowCount:0};
  };
  return {folders,query,connect:async()=>({query,release(){}})};
}
const ask=(db,target,create=false)=>findPlace(db,client,{process:null,folder:null,...target},create);

test('the process folder is the one the person means, or the question that is missing',async()=>{
  const one=database([bpc]),two=database([bpc,age]);
  assert.deepEqual((await ask(one,{section:'process'})).place,{category:'process',caseId:bpc.id,label:'Processos · 1234567890'});
  for(const process of ['aposentadoria','9000114-00.2026.8.13.0025',age.id,'Aposentadoria por Idade'])assert.equal((await ask(two,{section:'process',process})).place.caseId,age.id,process);
  const which=(await ask(two,{section:'process'})).note;assert.match(which.nota,/mais de um processo/);assert.deepEqual(which.processos.map(item=>item.processo),[bpc.id,age.id]);
  assert.match((await ask(two,{section:'process',process:'pensão por morte'})).note.nota,/Nenhum processo deste cliente/);
  // Without a process, the way out is to register it; the files wait.
  assert.match((await ask(database([]),{section:'process'})).note.nota,/Ofereça criar o processo/);
});
test('Financeiro has folders by name or by process, created only when the files are saved, and once',async()=>{
  const db=database([bpc,age]);
  assert.deepEqual((await ask(db,{section:'financial'})).place,{category:'financial',label:'Financeiro'});
  assert.equal((await ask(db,{section:'financial',folder:'Custas 2026'})).place.folderId,undefined);assert.equal(db.folders.length,0);
  const made=(await ask(db,{section:'financial',folder:'Custas 2026'},true)).place;assert.equal(made.folderId,id(50));assert.equal(made.label,'Financeiro · Custas 2026');
  assert.equal((await ask(db,{section:'financial',folder:'custas  2026'},true)).place.folderId,id(50));
  const byCase=(await ask(db,{section:'financial',process:'aposentadoria'},true)).place;assert.equal(db.folders[1].case_id,age.id);assert.equal(byCase.label,'Financeiro · pasta do processo 9000114-00.2026.8.13.0025');
  assert.equal((await ask(db,{section:'financial',process:'aposentadoria'},true)).place.folderId,byCase.folderId);assert.equal(db.folders.length,2);
  assert.match((await ask(db,{section:'financial',process:'pensão'},true)).note.nota,/Nenhum processo/);
});
test('the whole batch goes to the place asked; without one, each file goes to the folder of its type',async()=>{
  const db=database([bpc]),stored=[],folders=new ClientDocuments(db,{putStream:async key=>{stored.push(key);return {id:'f',key,bytes:1,sha256:'a'.repeat(64)};}});
  const files=['RG','Contrato','Boleto'].map(title=>({name:`529.982.247-25 - ${title}.pdf`,bytes:Buffer.from('x')}));
  const target=more=>({section:'process',process:null,folder:null,...more});
  assert.deepEqual((await folders.deliverPrepared(actor,cpf,files)).saved.map(item=>item.folder),['Pessoais','Escritório','Financeiro']);
  assert.deepEqual((await folders.deliverPrepared(actor,cpf,files,target())).saved.map(item=>item.folder),Array(3).fill('Processos · 1234567890'));
  assert.deepEqual((await folders.deliverPrepared(actor,cpf,files,target({section:'financial',folder:'Custas'}))).saved.map(item=>[item.category,item.folder]),Array(3).fill(['financial','Financeiro · Custas']));
  assert.equal(db.folders.length,1);assert.equal(await folders.place(actor,'11144477735',target()),null);
});
test('a place that does not exist is asked before any page is read, and the agents only pass what was said',async()=>{
  const pdf=await PDFDocument.create();pdf.addPage();const source={id:id(30),name:'rg.pdf',mimeType:'application/pdf',sha256:'a'.repeat(64),bytes:Buffer.from(await pdf.save())};
  const asked=[],retained=[],scope={actor,signal:new AbortController().signal,authorize:async()=>{}},note={note:{salvo:false,nota:'Pergunte em qual deles guardar.'}};
  const agent=documentPreparationAgent({respond:async()=>{throw new Error('não deveria ler');}},scope,[{id:'document:'+source.id,label:source.name}],async()=>source,async()=>[],['Trate e guarde na pasta do processo. CPF 529.982.247-25'],undefined,
    {retain:item=>retained.push(item),prepared(){}},undefined,undefined,undefined,undefined,undefined,async(_actor,document,target)=>{asked.push([document,target]);return note;});
  const target={section:'process',process:null,folder:null},result=await agent.run(JSON.stringify({documentIds:[source.id],cpf,destination:'client_documents',folder:target}));
  assert.equal(result.status,'clarification');assert.match(result.text,/Pergunte em qual/);assert.deepEqual(asked,[[cpf,target]]);assert.deepEqual(retained,[source.id]);
  const delivered=[],save=clientFolderSave({openOriginal:async()=>({name:'a.txt',open:async()=>null}),discardOriginal:async()=>{}},{clientsByName:async()=>[],find:async()=>({}),place:async()=>({place:{category:'process',caseId:bpc.id,label:'Processos · 1'}}),
    deliver:async(...input)=>{delivered.push(input[3]);return {client:{id:client,name:'Maria'},saved:[{id:id(1),name:'a.txt',category:'process',folder:'Processos · 1'}],failed:[]};}},{...scope,conversationId:id(4)},[{id:id(30),name:'a.txt'}],['529.982.247-25'],()=>{},async()=>{});
  const kept=await save.run(JSON.stringify({cpf:'529.982.247-25',files:[{documentId:id(30),title:'A',category:'office'}],folder:target}));
  assert.deepEqual(delivered,[target]);assert.deepEqual(JSON.parse(kept.text).saved,[{name:'a.txt',folder:'Processos · 1'}]);
  for(const tool of [agent,save])assert.doesNotThrow(()=>zodTextFormat(tool.requestSchema,'request'));
});
test('a folder only fits inside Financeiro, in the request and in the path',()=>{
  const base={title:'Recibo',fileName:'a.pdf'};
  assert.ok(ClientUploadQuery.safeParse({...base,category:'financial',folderId:id(1)}).success);assert.ok(ClientChangeBody.safeParse({title:'R',category:'financial',caseId:null,folderId:id(1)}).success);
  assert.ok(ClientChangeBody.safeParse({title:'R',category:'personal',caseId:null}).success);
  for(const wrong of [{category:'personal',folderId:id(1)},{category:'process',caseId:id(2),folderId:id(1)},{category:'process'}])assert.equal(ClientUploadQuery.safeParse({...base,...wrong}).success,false);
  assert.ok(clientKey(`clients/${client}/financial/${id(5)}/1 - Recibo.pdf`));assert.ok(clientKey(`clients/${client}/financial/1 - Recibo.pdf`));
  for(const wrong of [`clients/${client}/personal/${id(5)}/1.pdf`,`clients/${client}/financial/x/1.pdf`,`clients/${client}/financial/${id(5)}/../1.pdf`])assert.equal(clientKey(wrong),false);
});
