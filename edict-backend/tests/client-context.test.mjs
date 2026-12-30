import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const {clientKey}=await import('../dist/integrations/backblaze.js');
const {DocumentArchive}=await import('../dist/document-processing/archive.js');
const {clientFolderConsult,clientFolderSave}=await import('../dist/agents/client-folder.js');
const {allowDocuments,withDocumentAccess}=await import('../dist/document-processing/access.js');

const actor={id:randomUUID(),authId:randomUUID()};
const scope=()=>({actor,requestId:randomUUID(),signal:new AbortController().signal,authorize:async()=>{}});

test('the document context manifest lives next to the client folder and nowhere else',()=>{
  const client=randomUUID(),document=randomUUID();
  assert.equal(clientKey(`clients/${client}/contexts/${document}.json`),true);
  assert.equal(clientKey(`clients/${client}/contexts/${document}.txt`),false);
  assert.equal(clientKey(`clients/${client}/contexts/../${document}.json`),false);
});

test('a reading made in the chat becomes the context of the saved document, limited to its own pages',async()=>{
  const client=randomUUID(),id=randomUUID(),calls=[],stored=[];
  const row={id,client_id:client,area:'client',processing_state:'processing',sha256:'a'.repeat(64),title:'CNH',name:'123.456.789-00 - CNH.pdf'};
  const database={query:async(sql,args)=>{
    calls.push({sql,args});
    if(sql.includes('claim_processing'))return {rows:[{data:row}]};
    if(sql.includes('finish_processing'))return {rows:[{data:null}]};
    throw new Error('unexpected '+sql);
  }};
  const store={put:async(key,bytes)=>{stored.push({key,manifest:JSON.parse(bytes.toString())});return {id:'file',key};}};
  const provider={embed:async texts=>({model:'embedding',inputTokens:1,vectors:texts.map(()=>Array(1536).fill(0))})};
  const archive=new DocumentArchive(database,store,provider);
  const extraction={units:[{label:'Página 1',text:'Contrato'},{label:'Página 2',text:'CNH frente'},{label:'Página 3',text:'CNH verso'}],coverage:'partial',issues:['OCR incompleto na página 1','OCR incompleto na página 3']};
  await archive.linkClientContext(actor,id,{extraction,analysis:{kind:'CNH',summary:'CNH preparada.',points:[],uncertainties:[]}},new AbortController().signal,undefined,[2,3]);
  assert.equal(stored.length,1);
  assert.equal(stored[0].key,`clients/${client}/contexts/${id}.json`);
  assert.deepEqual(stored[0].manifest.units.map(unit=>unit.label),['Página 2','Página 3']);
  assert.deepEqual(stored[0].manifest.issues,['OCR incompleto na página 3']);
  const publish=calls.find(call=>call.sql.includes('finish_processing'));
  assert.equal(JSON.parse(publish.args[4]).mode,'publish_context');
  assert.deepEqual(JSON.parse(publish.args[5]),[]);
  const finish=calls.findLast(call=>call.sql.includes('finish_processing'));
  const data=JSON.parse(finish.args[4]);
  assert.equal(data.key,`clients/${client}/contexts/${id}.json`);
  assert.equal(data.units,2);assert.equal(data.analysis.kind,'CNH');
  assert.equal(JSON.parse(finish.args[5]).length>0,true);
});

test('a document that already has a context is not read again',async()=>{
  const id=randomUUID();let puts=0;
  const database={query:async sql=>{if(sql.includes('claim_processing'))return {rows:[{data:{id,area:'client',processing_state:'ready'}}]};throw new Error('unexpected '+sql);}};
  const archive=new DocumentArchive(database,{put:async()=>{puts++;}},{});
  assert.deepEqual(await archive.linkClientContext(actor,id,{extraction:{units:[],coverage:'full',issues:[]},analysis:{}},new AbortController().signal),[]);
  assert.equal(puts,0);
});

test('large contexts publish the summary before indexing with a transaction-local timeout',async()=>{
  const id=randomUUID(),clientId=randomUUID(),sha='a'.repeat(64),queries=[];
  const row={id,client_id:clientId,sha256:sha,area:'client',processing_state:'processing'};
  const units=Array.from({length:376},(_,n)=>({label:`Página ${n+1}`,text:`Informação fictícia ${n}`}));
  const manifest={version:1,documentId:id,sha256:sha,units,coverage:'full',issues:[],analysis:{kind:'Processo',summary:'Leitura existente.',points:[],uncertainties:[]}};
  const db={query:async(sql,args)=>{
    if(sql.includes('claim_processing'))return {rows:[{data:row}]};
    if(sql.includes('finish_processing')){queries.push({sql:JSON.parse(args[4]).mode,args});return {rows:[{data:null}]};}
    assert.fail('Unexpected query outside the indexing transaction');
  },connect:async()=>({query:async(sql,args)=>{queries.push({sql,args});},release:()=>queries.push({sql:'release'})})};
  const archive=new DocumentArchive(db,{put:async()=>{}},{embed:async texts=>{
    assert.equal(queries[0].sql,'publish_context');
    return {model:'fixture',inputTokens:texts.length,vectors:texts.map(()=>[0.5])};
  }});
  await archive.linkClientContext(actor,id,{extraction:manifest,analysis:manifest.analysis},new AbortController().signal);
  assert.deepEqual(queries.map(({sql})=>sql),['publish_context','BEGIN',"SELECT set_config('statement_timeout',$1,true)",
    'SELECT documents.finish_processing($1,$2,$3,$4,$5,$6)','COMMIT','release']);
  assert.equal(JSON.parse(queries[0].args[4]).analysis.summary,'Leitura existente.');
  assert.equal(JSON.parse(queries[3].args[5]).length,376);
});

test('an existing client summary can be restored without running OCR or embeddings',async()=>{
  const id=randomUUID(),clientId=randomUUID(),sha256='a'.repeat(64),calls=[];
  const row={id,client_id:clientId,sha256,area:'client',processing_state:'failed'};
  const analysis={kind:'Processo',summary:'Leitura existente.',points:[],uncertainties:[]};
  const manifest={version:1,documentId:id,sha256,units:[{label:'Página 1',text:'Trecho fictício'}],coverage:'full',issues:[],analysis};
  const db={query:async(sql,args)=>{
    if(sql.includes('SELECT id,client_id'))return {rows:[row]};
    if(sql.includes('claim_processing'))return {rows:[{data:row}]};
    if(sql.includes('finish_processing')){calls.push(args);return {rows:[{data:null}]};}
    assert.fail(sql);
  }};
  const archive=new DocumentArchive(db,{get:async()=>Buffer.from(JSON.stringify(manifest))},{});
  await archive.restoreClientContext(actor,id,new AbortController().signal);
  assert.equal(calls.length,1);
  assert.equal(JSON.parse(calls[0][4]).mode,'restore_context');
  assert.equal(JSON.parse(calls[0][4]).analysis.summary,analysis.summary);
  assert.equal(calls[0][5],'[]');
});

test('a later indexing failure leaves the summary available for direct document queries',async()=>{
  const id=randomUUID(),manifest={units:[{label:'Página 1',text:'Trecho fictício'}],coverage:'full',issues:[]};
  const analysis={kind:'Processo',summary:'Resumo publicado.',points:[],uncertainties:[]};
  const row={id,client_id:randomUUID(),area:'client',retention:'archive',processing_state:'processing'};
  const db={query:async(sql,args)=>{
    if(sql.includes('claim_processing'))return {rows:[{data:row}]};
    if(sql.includes('finish_processing')){
      const data=JSON.parse(args[4]);
      if(data.mode==='publish_context')Object.assign(row,{extracted_key:data.key,analysis:data.analysis});
      else if(data.error)row.processing_state='failed';
      return {rows:[{data:null}]};
    }
    return {rows:[row]};
  }};
  const archive=new DocumentArchive(db,{put:async()=>{},get:async()=>Buffer.from(JSON.stringify(manifest))},
    {embed:async()=>{throw new Error('index unavailable');}});
  const signal=new AbortController().signal;
  await assert.rejects(archive.linkClientContext(actor,id,{extraction:manifest,analysis},signal),/document_context_index_pending/);
  assert.equal((await archive.clientContext(actor,id,signal)).item.analysis.summary,analysis.summary);
  assert.deepEqual((await archive.sources(actor,[id],signal))[0].units,manifest.units);
});

test('the Sophia finds client folder documents by the CPF the person typed and opens one with its context',async()=>{
  const id=randomUUID(),contextCalls=[];
  const folders={find:async(_actor,cpf,options)=>{
    assert.equal(cpf,'12345678900');assert.equal(options.search,'cnh');
    return {client:{id:randomUUID(),name:'Maria'},hasMore:false,items:[{id,name:'123.456.789-00 - CNH.pdf',title:'CNH',category:'personal',mime_type:'application/pdf',byte_size:1200,processing_state:'stored',coverage:'pending',kind:null}]};
  }};
  const archive={clientContext:async(_actor,documentId)=>{contextCalls.push(documentId);
    return {item:{id:documentId,name:'123.456.789-00 - CNH.pdf',processing_state:'ready',coverage:'full',analysis:{kind:'CNH',summary:'Habilitação de Maria.',points:['Validade 2030'],uncertainties:[],issues:[]}},usage:[]};}};
  const [find,open]=clientFolderConsult(folders,archive,scope(),['Traga a CNH da cliente 123.456.789-00']);
  const found=JSON.parse((await find.run(JSON.stringify({cpf:'123.456.789-00',client:null,search:'cnh',category:null}))).text);
  assert.equal(found.client,'Maria');assert.equal(found.documents[0].folder,'Pessoais');assert.equal(found.documents[0].context,'ainda sem contexto');
  await assert.rejects(find.run(JSON.stringify({cpf:'99999999999',client:null,search:null,category:null})),/invalid_request/);
  // Outside a request nothing was shown: the document does not open by its id alone.
  assert.match(JSON.parse((await open.run(JSON.stringify({documentId:id}))).text).note,/não foi localizado/);assert.deepEqual(contextCalls,[]);
  // Inside the request, the folder listing shows it (the coordinator registers the sources of each result).
  const opened=await withDocumentAccess(async()=>{allowDocuments([{id:'document:'+id}]);return open.run(JSON.stringify({documentId:id}));});
  assert.deepEqual(contextCalls,[id]);
  assert.equal(JSON.parse(opened.text).analysis.kind,'CNH');
  assert.equal(opened.retrievedDocuments[0].area,'client');assert.equal(opened.retrievedDocuments[0].id,id);
});

test('saving chat attachments to the client folder links their reading as the document context',async()=>{
  const attachment=randomUUID(),saved=randomUUID(),linked=[];
  const archive={openOriginal:async()=>({name:'foto.jpg',open:async()=>(async function*(){yield Buffer.from('x');})()}),discardOriginal:async()=>{}};
  const folders={deliver:async(_actor,_cpf,files)=>({client:{id:randomUUID(),name:'Maria'},saved:files.map(file=>({id:saved,name:'123.456.789-00 - RG.jpg',category:'personal',ref:file.ref})),failed:[]})};
  const tool=clientFolderSave(archive,folders,{...scope(),conversationId:randomUUID()},[{id:attachment,name:'foto.jpg'}],['RG da cliente 123.456.789-00'],()=>{},async delivered=>{linked.push(...delivered.saved);});
  await tool.run(JSON.stringify({cpf:'123.456.789-00',files:[{documentId:attachment,title:'RG',category:'personal'}]}));
  assert.deepEqual(linked.map(item=>[item.id,item.ref]),[[saved,attachment]]);
});

test('the folder search tries the term, then its words, then the whole folder before saying nothing was found',async()=>{
  const rg={id:randomUUID(),name:'123.456.789-00 - Carteira de Identidade frente.jpeg',title:'Carteira de Identidade frente',category:'personal',mime_type:'image/jpeg',byte_size:10,processing_state:'stored',coverage:'pending',kind:null};
  const cnh={...rg,id:randomUUID(),title:'CNH',name:'123.456.789-00 - CNH.pdf'};
  const searches=[];
  const folders={find:async(_actor,_cpf,{search})=>{
    searches.push(search);
    const items=[rg,cnh].filter(item=>!search||item.title.toLowerCase().includes(search));
    return {client:{id:randomUUID(),name:'Maria'},items,hasMore:false};
  }};
  const [find]=clientFolderConsult(folders,{clientContext:async()=>{}},scope(),['Traga a identidade da cliente 123.456.789-00']);
  const words=JSON.parse((await find.run(JSON.stringify({cpf:'123.456.789-00',client:null,search:'documento de identidade',category:null}))).text);
  assert.deepEqual(words.documents.map(item=>item.id),[rg.id]);
  assert.deepEqual(searches,['documento de identidade','identidade']);
  const all=JSON.parse((await find.run(JSON.stringify({cpf:'123.456.789-00',client:null,search:'registro geral',category:null}))).text);
  assert.equal(all.documents.length,2);assert.match(all.note,/todos os documentos do cliente/);
});

test('a folder the person did not ask for never hides a document: without the term there, every folder is searched',async()=>{
  // Trace of 22/12/2026: the identity card was in the process folder and the search was narrowed to the personal one.
  const id={id:randomUUID(),name:'123.456.789-00 - Carteira de identidade.pdf',title:'Carteira de identidade - Maria',category:'process',mime_type:'application/pdf',byte_size:10,processing_state:'ready',coverage:'full',kind:'Carteira de identidade'};
  const report={...id,id:randomUUID(),title:'Relatório médico',name:'123.456.789-00 - Relatório médico.pdf',kind:'Relatório médico'};
  const searches=[];
  const folders={find:async(_actor,_cpf,{search,category})=>{
    searches.push([search,category??null]);
    const items=[id,report].filter(item=>(!category||item.category===category)&&(!search||item.title.toLowerCase().includes(search)));
    return {client:{id:randomUUID(),name:'Maria'},items,hasMore:false};
  }};
  const [find]=clientFolderConsult(folders,{clientContext:async()=>{}},scope(),['Me traz a carteira de identidade da cliente 123.456.789-00']);
  const found=JSON.parse((await find.run(JSON.stringify({cpf:'123.456.789-00',client:null,search:'carteira de identidade',category:'personal'}))).text);
  assert.deepEqual(found.documents.map(item=>[item.id,item.folder]),[[id.id,'Processos']]);
  assert.match(found.elsewhere,/outras pastas/);assert.match(found.note,/único documento/);
  assert.deepEqual(searches.at(-1),['carteira de identidade',null]);
  // Without the term anywhere, the whole client comes back (every folder), never only the folder that was guessed.
  const none=JSON.parse((await find.run(JSON.stringify({cpf:'123.456.789-00',client:null,search:'certidão',category:'personal'}))).text);
  assert.equal(none.documents.length,2);assert.match(none.note,/todas as pastas/);
});

test('without the CPF the Sophia finds the client by name, and homonyms come back for the person to choose',async()=>{
  const maria={id:randomUUID(),name:'Maria Souza',document:'12345678900'},other={id:randomUUID(),name:'Maria Souza Lima',document:'98765432100'};
  let clients=[maria];const cpfs=[];
  const folders={clientsByName:async(_actor,name)=>{assert.equal(name,'Maria Souza');return clients;},
    find:async(_actor,cpf)=>{cpfs.push(cpf);return {client:{id:maria.id,name:maria.name},items:[],hasMore:false};}};
  const [find]=clientFolderConsult(folders,{clientContext:async()=>{}},scope(),['Traga a identidade da Maria Souza']);
  const request=JSON.stringify({cpf:null,client:'Maria Souza',search:null,category:null});
  assert.equal(JSON.parse((await find.run(request)).text).client,'Maria Souza');
  assert.deepEqual(cpfs,['12345678900']);
  clients=[maria,other];
  const ambiguous=JSON.parse((await find.run(request)).text);
  assert.deepEqual(ambiguous.candidates,[{name:'Maria Souza',document:'***.456.789-**'},{name:'Maria Souza Lima',document:'***.654.321-**'}]);
  assert.doesNotMatch(JSON.stringify(ambiguous),/12345678900|98765432100/);
  // A CPF the person did not type is never accepted.
  await assert.rejects(find.run(JSON.stringify({cpf:'12345678900',client:null,search:null,category:null})),/invalid_request/);
});

test('saving and treating by the client name: one client gives the CPF, homonyms come back to choose',async()=>{
 const {resolveClientByName}=await import('../dist/agents/client-folder.js');
 const actor={id:'a',authId:'b'};
 const one=await resolveClientByName(async()=>[{name:'Teodoro Ferrante Ramos',document:'39053344705'}],actor,'teodoro ferrante ramos');
 assert.deepEqual(one,{document:'39053344705',name:'Teodoro Ferrante Ramos'});
 const many=await resolveClientByName(async()=>[{name:'Ana Souza',document:'52998224725'},{name:'Ana Souza Lima',document:'11144477735'}],actor,'ana souza');
 assert.equal(many.note.candidates.length,2);assert.equal(many.note.candidates[0].document,'***.982.247-**');
 // A misheard name: no exact match, the close names are offered to confirm.
 const clients=[{name:'Teodoro Ferrante Ramos',document:'39053344705'},{name:'Isabela Costa',document:'52998224725'}];
 const lookup=async(_actor,term)=>clients.filter(item=>term.split(' ').every(word=>item.name.toLowerCase().includes(word)));
 const close=await resolveClientByName(lookup,actor,'teodoro ferante ramos');
 assert.deepEqual(close.note.candidates.map(item=>item.name),['Teodoro Ferrante Ramos']);
 const none=await resolveClientByName(async()=>[],actor,'ninguém');
 assert.equal(none.note.client,null);
});

test('a document saved from chat attachments reuses their transcription: only its pages, analyzed again with the client in view',async()=>{
  const client=randomUUID(),id=randomUUID(),front=randomUUID(),back=randomUUID(),stored=[],asked=[];
  const actor={id:randomUUID(),authId:randomUUID()};
  const row={id,client_id:client,area:'client',processing_state:'processing',sha256:'a'.repeat(64),title:'Carteira de identidade',name:'x.pdf'};
  const reading=units=>({processing_state:'ready',extraction:{units,coverage:'full',issues:[]}});
  const sources={[front]:reading([{label:'Imagem',text:'Nome: MARIA SILVA'}]),[back]:reading([{label:'Imagem',text:'Filiação: JOSÉ SILVA'}])};
  const database={query:async(sql,args)=>{
    if(sql.includes('claim_processing'))return {rows:[{data:row}]};
    if(sql.includes('finish_processing'))return {rows:[{data:null}]};
    throw new Error('unexpected '+sql);
  },
  // The client is read in the person's session, through the overview (the backend role does not read the table).
  connect:async()=>({release(){},query:async(sql)=>{
    if(sql.startsWith('BEGIN'))return [{rows:[]},{rows:[{allowed:true}]}];
    if(sql.includes('customers.clients_overview'))return {rows:[{name:'Maria Silva',document:'52998224725'}]};
    return {rows:[]};
  }})};
  const provider={embed:async texts=>({model:'embedding',inputTokens:1,vectors:texts.map(()=>Array(1536).fill(0))}),
    respond:async call=>{asked.push(call);return {text:JSON.stringify({kind:'Carteira de identidade',summary:'Carteira de identidade da cliente Maria Silva.',points:[],uncertainties:[]}),model:'m',inputTokens:1,outputTokens:1};}};
  const archive=new DocumentArchive(database,{put:async(key,bytes)=>{stored.push({key,manifest:JSON.parse(bytes.toString())});}},provider);
  archive.get=async(_actor,sourceId)=>{if(!sources[sourceId])throw new Error('missing');return sources[sourceId];};
  await archive.clientContextFromReading(actor,id,[{sourceId:front,pages:[1]},{sourceId:back,pages:[1]}],new AbortController().signal);
  // No image went to a model: only the transcription, with the client in the instructions.
  assert.ok(asked.length>=1);
  assert.ok(asked.every(call=>!JSON.stringify(call.input).includes('input_image')));
  assert.match(asked[0].instructions,/Maria Silva/);
  assert.deepEqual(stored[0].manifest.units.map(unit=>unit.label+': '+unit.text),['Página 1: Nome: MARIA SILVA','Página 2: Filiação: JOSÉ SILVA']);
  assert.equal(stored[0].manifest.analysis.kind,'Carteira de identidade');
  // An attachment without a complete reading: nothing is claimed, the saved file is read instead.
  sources[back]={processing_state:'failed',extraction:null};
  assert.equal(await archive.clientContextFromReading(actor,id,[{sourceId:front},{sourceId:back}],new AbortController().signal),null);
});
