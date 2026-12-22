import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const {DocumentArchive}=await import('../dist/document-processing/archive.js');
const {clientDocumentScope,clientFolderConsult}=await import('../dist/agents/client-folder.js');
const {allowDocuments,withDocumentAccess}=await import('../dist/document-processing/access.js');

// Two clients with nearly the same document (a medical report), plus one text of the office's knowledge.
const actor={id:randomUUID(),authId:randomUUID()};
const ana={id:randomUUID(),name:'Ana Souza',document:'12345678909',caseId:randomUUID()};
const bruno={id:randomUUID(),name:'Bruno Lima',document:'98765432100',caseId:randomUUID()};
const documents=[
  {id:randomUUID(),client:ana,case_id:ana.caseId,area:'client',scope:'organization',name:'123.456.789-09 - Laudo médico.pdf',content:'Laudo médico: CID M54, incapacidade parcial.'},
  {id:randomUUID(),client:ana,case_id:null,area:'client',scope:'organization',name:'123.456.789-09 - RG.pdf',content:'Registro geral da cliente.'},
  {id:randomUUID(),client:bruno,case_id:bruno.caseId,area:'client',scope:'organization',name:'987.654.321-00 - Laudo médico.pdf',content:'Laudo médico: CID M54, incapacidade total.'},
  {id:randomUUID(),client:null,case_id:null,area:'ai',scope:'organization',name:'Guia de laudos.pdf',content:'Como conferir um laudo médico.'},
];
const [anaReport,anaId,brunoReport,officeGuide]=documents;

function setup(){
  const embeds=[],searches=[];
  const database={query:async(sql,args)=>{
    if(sql.includes("v.retention='chat'"))return {rows:[]};
    if(sql.includes('WITH candidates')){
      searches.push({sql,args});
      const rows=sql.includes("v.area='client'")
        ?documents.filter(item=>item.area==='client'&&item.client.id===args[1]&&(!args[2]||item.case_id===args[2]))
        :documents.filter(item=>item.area!=='client');
      return {rows:rows.map(item=>({document_id:item.id,unit_label:'Página 1',start_offset:0,end_offset:item.content.length,content:item.content,name:item.name,similarity:0.9}))};
    }
    if(sql.includes('FROM documents.document_overview WHERE id=$1')){
      const item=documents.find(entry=>entry.id===args[0]);
      return {rows:item?[{id:item.id,name:item.name,area:item.area,scope:item.scope,retention:'archive',processing_state:'ready',extracted_key:'contexts/'+item.id+'.json',client_id:item.client?.id??null}]:[]};
    }
    throw new Error('unexpected query');
  }};
  const store={get:async key=>{const item=documents.find(entry=>key.includes(entry.id));return Buffer.from(JSON.stringify({units:[{label:'Página 1',text:item.content}],coverage:'full',issues:[]}));}};
  const provider={embed:async input=>{embeds.push(input);return {vectors:input.map(()=>Array.from({length:1536},(_,i)=>i===0?1:0)),model:'synthetic-embedding',inputTokens:1};}};
  const clients=[ana,bruno,{id:randomUUID(),name:'Ana Souza Pereira',document:'11144477735',caseId:randomUUID()}];
  const folders={
    clientByDocument:async(_actor,document)=>{const item=clients.find(entry=>entry.document===document);return item?{id:item.id,name:item.name}:null;},
    clientsByName:async(_actor,name)=>clients.filter(item=>name.toLowerCase().split(' ').every(word=>item.name.toLowerCase().includes(word))).map(({id,name,document})=>({id,name,document})),
    // Only this client's processes are matched (client-folders.ts matchCase).
    caseOf:async(_actor,clientId,asked)=>{const owner=clients.find(item=>item.id===clientId);const own={id:owner.caseId,type:'BPC/LOAS',protocol:null,lawsuit:'00000011120268130001',phase:'Judicial'};
      return asked===own.lawsuit||asked===own.id?{item:own}:{all:[own],found:[]};},
  };
  const messages=['Pesquise o laudo da Ana, CPF 123.456.789-09, e do Bruno, CPF 987.654.321-00'];
  const archive=new DocumentArchive(database,store,provider);
  const [search,read]=archive.tools(actor,new AbortController().signal,randomUUID(),clientDocumentScope(folders,actor,messages));
  const run=async request=>{const result=await search.run(JSON.stringify(request));allowDocuments(result.sources);return {...JSON.parse(result.text),sources:result.sources};};
  return {search,read,run,embeds,searches,folders,archive};
}
const ids=result=>result.items.map(item=>item.document_id).sort();

test('a search reaches only the documents of the client asked, even when another client has the same document',async()=>{
  const {run,searches}=setup();
  const forAna=await run({query:'laudo médico CID',cpf:'123.456.789-09',client:null,process:null});
  assert.equal(forAna.client,'Ana Souza');
  assert.deepEqual(ids(forAna),[anaReport.id,anaId.id].sort());
  const forBruno=await run({query:'laudo médico CID',cpf:'987.654.321-00',client:null,process:null});
  assert.equal(forBruno.client,'Bruno Lima');
  assert.deepEqual(ids(forBruno),[brunoReport.id]);
  // Each search carries its own client; there is no merged ranking across clients.
  assert.deepEqual(searches.map(item=>item.args[1]),[ana.id,bruno.id]);
});

test('a process narrows the search to that process of the client',async()=>{
  const {run}=setup();
  const result=await run({query:'laudo',cpf:'123.456.789-09',client:null,process:'00000011120268130001'});
  assert.deepEqual(ids(result),[anaReport.id]);
  assert.equal(result.process,'0000001-11.2026.8.13.0001');
});

test('a process that is not the client\'s is a question, never a search',async()=>{
  const {run,embeds}=setup();
  const result=await run({query:'laudo',cpf:'987.654.321-00',client:null,process:'processo da Ana'});
  assert.deepEqual(result.items,[]);assert.match(result.note,/Nenhum processo deste cliente/);
  assert.equal(embeds.length,0);
});

test('homonyms and unknown clients come back as a question, without falling back to every client\'s documents',async()=>{
  const {run,embeds,searches}=setup();
  const homonyms=await run({query:'laudo',cpf:null,client:'Ana Souza',process:null});
  assert.deepEqual(homonyms.items,[]);assert.equal(homonyms.candidates.length,2);
  const unknown=await run({query:'laudo',cpf:null,client:'Carlos Inexistente',process:null});
  assert.deepEqual(unknown.items,[]);assert.equal(unknown.client,null);
  const processAlone=await run({query:'laudo',cpf:null,client:null,process:'0000001'});
  assert.deepEqual(processAlone.items,[]);assert.match(processAlone.note,/Informe o cliente/);
  assert.equal(embeds.length,0);assert.equal(searches.length,0);
});

test('a CPF the person did not type is refused',async()=>{
  const {search}=setup();
  await assert.rejects(search.run(JSON.stringify({query:'laudo',cpf:'111.444.777-35',client:null,process:null})),/invalid_request/);
});

test('without a client, the search reaches only the office\'s knowledge',async()=>{
  const {run}=setup();
  const result=await run({query:'laudo médico',cpf:null,client:null,process:null});
  assert.deepEqual(ids(result),[officeGuide.id]);
});

test('document_read and client_folder_open open a client document only after this request showed it',async()=>{
  await withDocumentAccess(async()=>{
    const {run,read,archive}=setup();
    const readText=async id=>JSON.parse((await read.run(JSON.stringify({id,offset:0}))).text);
    // Nothing shown yet: neither client's report opens by id.
    assert.match((await readText(anaReport.id)).note,/não foi localizado/);
    await run({query:'laudo',cpf:'123.456.789-09',client:null,process:null});
    assert.match((await readText(anaReport.id)).text,/incapacidade parcial/);
    // Bruno's report was never shown in this request.
    assert.match((await readText(brunoReport.id)).note,/não foi localizado/);
    // The office's knowledge is not a client folder.
    assert.match((await readText(officeGuide.id)).text,/conferir um laudo/);
    const opened=[];
    const [,open]=clientFolderConsult({find:async()=>({client:null,items:[],hasMore:false})},{clientContext:async(_actor,id)=>{opened.push(id);return {item:{id,name:'x',processing_state:'ready',coverage:'full',analysis:null},usage:[]};}},
      {actor,requestId:randomUUID(),signal:new AbortController().signal,authorize:async()=>{}},[]);
    assert.match(JSON.parse((await open.run(JSON.stringify({documentId:brunoReport.id}))).text).note,/não foi localizado/);
    await open.run(JSON.stringify({documentId:anaReport.id}));
    assert.deepEqual(opened,[anaReport.id]);
    void archive;
  });
});

test('a search about a client never brings the conversation attachments; without a client, two attachments come with a note to ask',async()=>{
  const chat=[{document_id:randomUUID(),name:'laudo-anexo-1.txt',coverage:'full',unit_label:'Texto',content:'CID F32.1'},{document_id:randomUUID(),name:'laudo-anexo-2.txt',coverage:'full',unit_label:'Texto',content:'CID F41.1'}];
  const chatQueries=[];
  const database={query:async sql=>{if(sql.includes("v.retention='chat'")){chatQueries.push(sql);return {rows:chat};}if(sql.includes('WITH candidates'))return {rows:[]};throw new Error('unexpected query');}};
  const provider={embed:async input=>({vectors:input.map(()=>Array.from({length:1536},(_,i)=>i===0?1:0)),model:'synthetic-embedding',inputTokens:1})};
  const folders={clientByDocument:async()=>({id:ana.id,name:ana.name}),clientsByName:async()=>[],caseOf:async()=>({all:[],found:[]})};
  const [search]=new DocumentArchive(database,{},provider).tools(actor,new AbortController().signal,randomUUID(),clientDocumentScope(folders,actor,['CPF 123.456.789-09']));
  const scoped=JSON.parse((await search.run(JSON.stringify({query:'CID',cpf:'123.456.789-09',client:null,process:null}))).text);
  assert.equal(scoped.conversationAttachments,undefined);assert.equal(chatQueries.length,0);
  const open=JSON.parse((await search.run(JSON.stringify({query:'CID',cpf:null,client:null,process:null}))).text);
  assert.equal(open.conversationAttachments.length,2);assert.match(open.attachmentsNote,/pergunte/);
});

test('two or more attachments in one message are told to the Sophia as possibly of different people',async()=>{
  const {attachmentsOfMessage}=await import('../dist/agents/runtime.js');
  assert.deepEqual(attachmentsOfMessage([randomUUID()]),[]);
  const [note]=attachmentsOfMessage([randomUUID(),randomUUID()]);
  assert.match(JSON.parse(note.text).instruction,/pessoas diferentes/);
});
