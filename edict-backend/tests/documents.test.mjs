import JSZip from 'jszip';
import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';import {Readable} from 'node:stream';
import {PDFDocument,StandardFonts} from 'pdf-lib';import ExcelJS from 'exceljs';
import {inspectFile,extract,sections} from '../dist/document-processing/extract.js';import {DocumentArchive} from '../dist/document-processing/archive.js';import {Backblaze} from '../dist/integrations/backblaze.js';import {RunInputSchema,documentTreatmentRequested} from '../dist/contracts.js';
import {ServiceError} from '../dist/errors.js';
const signal=()=>AbortSignal.timeout(30000),analysis={kind:'Relatório',summary:'Entendimento do documento.',points:['Ponto verificável'],uncertainties:[]};

test('clear treatment commands can skip transcription while reading and training still get the original text',()=>{
 const input={documentIds:[randomUUID()]};
 assert.equal(documentTreatmentRequested({...input,message:'Também quero tratar e salvar os documentos.'}),true);
 assert.equal(documentTreatmentRequested({...input,message:'Pode tratar os arquivos?',documentAction:'store'}),false);
 assert.equal(documentTreatmentRequested({...input,message:'Trate e transcreva todo o documento.'}),false);
 assert.equal(documentTreatmentRequested({...input,message:'Não trate, só leia.'}),false);
 assert.equal(documentTreatmentRequested({...input,message:'Trate este exemplo de treinamento.',purpose:'training'}),false);
});

test('treatment checks the five originals in one database call before opening them',async()=>{
 const actor={id:randomUUID(),authId:randomUUID()},conversationId=randomUUID();
 const ids=Array.from({length:5},()=>randomUUID());
 const originals=ids.map(id=>({id,visual:true,mime_type:'image/jpeg',name:'fixture.jpeg'}));
 let visible=originals;
 const queries=[];
 const archive=new DocumentArchive({query:async(sql,args)=>{
  queries.push(sql);
  if(sql.includes('AS visual')){
   assert.deepEqual(args,[ids,actor.id]);
   return {rows:visible};
  }
  assert.match(sql,/SELECT DISTINCT/);
  return {rows:originals};
 }},{},{});
 const result=await archive.context(actor,conversationId,ids,signal(),undefined,undefined,false,'skipVisual',true);
 assert.equal(result.facts.length,5);
 assert.equal(queries.length,2);
 visible=originals.slice(1);
 await assert.rejects(archive.context(actor,conversationId,ids,signal(),undefined,undefined,false,'skipVisual',true),/document_not_found/);
 assert.equal(queries.length,3);
});

test('short identification writes one paragraph and attaches proven page labels to its points',async()=>{
 const calls=[];
 const units=[
  {label:'Página 1',text:'Titular: LIA DA COSTA. CPF: 000.000.000-00. Campo RG em branco. A assinatura da titular é legível como LIA DA COSTA.'},
  {label:'Página 2',text:'Filiação materna: ANA DA COSTA. Campo da filiação paterna em branco. Órgão emissor: PCMG. Rubrica no campo do expedidor.'},
 ];
 const observed=[
  {ref:1,text:'LIA DA COSTA, CPF 000.000.000-00.'},
  {ref:1,text:'O campo RG está em branco.'},
  {ref:1,text:'Assinatura da titular legível como LIA DA COSTA.'},
  {ref:2,text:'Filiação materna a ANA DA COSTA, campo paterno vazio, emissão pela PCMG.'},
  {ref:2,text:'Campo do expedidor com rubrica.'},
 ];
 const summary='A carteira identifica LIA DA COSTA, CPF 000.000.000-00, com o campo RG em branco.\nConsta a filiação materna a ANA DA COSTA e o campo de filiação paterna está em branco. A carteira foi expedida pela PCMG e a assinatura da titular é legível como LIA DA COSTA.';
 const archive=new DocumentArchive({}, {}, {respond:async call=>{
  calls.push(call);
  const value=call.schemaName==='document_treatment_facts'?{facts:observed,limits:[]}:
   {kind:'RG',summary,points:[{ref:1,text:'CPF'},{ref:5,text:'Rubrica do expedidor'},{ref:3,text:'Assinatura da titular legível'},{ref:6,text:'Página sem apoio nos fatos'}],
    uncertainties:[],personNames:['LIA DA COSTA','ANA DA COSTA'],subject:'Lia da Costa'};
  return {model:'fixture',inputTokens:10,outputTokens:12,text:JSON.stringify(value)};
 }});
 const qualityPoints=['Canto superior direito do cartão cortado, PG. 1'];
 const result=await archive.summarizeTreatment({coverage:'partial',issues:[],units},'RG',signal(),async()=>{},undefined,qualityPoints);
 assert.deepEqual(calls.map(call=>[call.schemaName,call.maxOutputTokens]),[['document_treatment_facts',null],['document_treatment_summary',null]]);
 assert.match(calls[0].instructions,/Diferencie campo visivelmente em branco, campo ilegível e informação não localizada/);
 assert.match(calls[0].instructions,/Não atribua CPF ou RG pelo formato/);
 assert.match(calls[0].instructions,/observe separadamente a assinatura do titular e a assinatura do expedidor/);
 assert.match(calls[1].instructions,/um único parágrafo curto e direto/);
 assert.match(calls[1].instructions,/priorize a legibilidade da assinatura do titular/);
 assert.match(calls[1].instructions,/Nome impresso, cargo ou carimbo ao lado são dados separados/);
 assert.match(calls[1].instructions,/A aparência sozinha não comprova assinatura digital/);
 assert.match(calls[1].instructions,/Reserve o parágrafo aos dados do documento/);
 assert.match(calls[1].instructions,/use só o rótulo do campo ou do grupo/);
 assert.match(calls[1].instructions,/Pule os itens que apenas repetem o parágrafo, são óbvios pelo título ou enumeram campos da ficha/);
 assert.match(calls[1].instructions,/Em comprovantes do Cadastro Único, destaque a pessoa responsável/);
 assert.match(calls[1].instructions,/datas completas e inequívocas em DD\/MM\/AAAA/);
 assert.match(calls[1].instructions,/Preserve a distinção entre nascimento, registro e emissão/);
 assert.deepEqual(JSON.parse(calls[1].input[0].content).facts,observed.map(({ref,text},index)=>({ref:index+1,source:`Página ${ref}`,text})));
 assert.ok(calls.every(call=>!call.input[0].content.includes('Canto superior direito')));
 assert.equal(result.analysis.summary,'A carteira identifica Lia da Costa, CPF 000.000.000-00, com o campo RG em branco. Consta a filiação materna a Ana da Costa e o campo de filiação paterna está em branco. A carteira foi expedida pela PCMG e a assinatura da titular é legível como Lia da Costa.');
 assert.deepEqual(result.analysis.points,['CPF, PG. 1','Rubrica do expedidor, PG. 2','Assinatura da titular legível, PG. 1',...qualityPoints]);
 assert.equal(result.analysis.kind,'RG');
});

test('treatment with no verified facts surfaces the reading limitation without asking for a narrative',async()=>{
 const archive=new DocumentArchive({}, {}, {respond:async call=>{
  assert.equal(call.schemaName,'document_treatment_facts');
  return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify({facts:[],limits:['Página 1 ilegível.']})};
 }});
 const qualityPoints=['Desfoque impede a leitura do número, PG. 1'];
 const result=await archive.summarizeTreatment({coverage:'partial',issues:[],units:[{label:'Página 1',text:'Trecho ilegível.'}]},'RG',signal(),async()=>{},undefined,qualityPoints);
 assert.deepEqual(result.analysis,{kind:'RG',summary:'A leitura não forneceu fatos suficientes para resumir o documento.',points:qualityPoints,uncertainties:['Página 1 ilegível.']});
});

test('treatment publishes valid evidence and findings beyond the former writing quotas',async()=>{
 const text='Consta um carimbo da unidade responsável ao lado da data de expedição. '.repeat(3).trim();
 const facts=Array.from({length:18},(_,index)=>({ref:1,text:`${index+1}. ${text}`}));
 const points=facts.map((fact,index)=>({ref:index+1,text:fact.text}));
 points[0].text=`${text} ${text}`;
 const summary='A leitura registrou os atos e as respectivas datas. '.repeat(130).trim();
 const limits=Array.from({length:13},(_,index)=>`Campo ${index+1} com parte ilegível. ${text}`);
 const archive=new DocumentArchive({}, {}, {respond:async call=>{
  assert.equal(call.maxOutputTokens,null);
  const value=call.schemaName==='document_treatment_facts'?{facts,limits}
   :{kind:'Certidão',summary,points,uncertainties:limits,personNames:[],subject:null};
  if(call.schemaName==='document_treatment_summary'){
   const evidence=JSON.parse(call.input[0].content);
   assert.deepEqual(evidence.facts.map(fact=>fact.text),facts.map(fact=>fact.text));
   assert.deepEqual(evidence.limits,limits);
  }
  return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify(value)};
 }});
 const findings=['Canto cortado, PG. 1','Reflexo na margem, PG. 1'];
 const result=await archive.summarizeTreatment({coverage:'partial',issues:[],units:[{label:'Página 1',text:'Texto de teste'}]},'Certidão',signal(),async()=>{},undefined,findings);
 assert.equal(result.summaryPending,undefined);
 assert.equal(result.analysis.summary,summary);
 assert.deepEqual(result.analysis.points,[...points.map(point=>point.text.replace(/\.$/u,'')+', PG. 1'),...findings]);
 assert.deepEqual(result.analysis.uncertainties,limits);
});

test('document context formats names and preserves acronyms across document types',async()=>{
 const calls=[];
 const input={coverage:'full',issues:[],units:[{label:'Página 1',text:'JOÃO DA COSTA requereu revisão de seu cadastro ao INSS. Pedido assinado por ANA D’AVILA.'}]};
 const archive=new DocumentArchive({}, {}, {respond:async call=>{
  calls.push(call);
  if(call.schemaName==='document_treatment_facts')return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify({facts:[{ref:1,text:input.units[0].text}],limits:[]})};
  return {model:'fixture',inputTokens:10,outputTokens:12,text:JSON.stringify({kind:'Documento',
   summary:'JOÃO DA COSTA apresentou o pedido ao INSS.',points:[{ref:1,text:'Pedido assinado por ANA D’AVILA'}],
   uncertainties:['O vínculo com JOÃO DA COSTA FILHO não foi estabelecido.'],subject:'João da Costa',personNames:['JOÃO DA COSTA','ANA D’AVILA','João da Costa Filho']})};
 }});
 for(const kind of ['RG','Processo administrativo','Declaração']){
  const result=await archive.summarizeTreatment(input,kind,signal(),async()=>{});
  assert.equal(result.analysis.summary,'João da Costa apresentou o pedido ao INSS.');
  assert.deepEqual(result.analysis.points,['Pedido assinado por Ana D’Avila, PG. 1']);
  assert.deepEqual(result.analysis.uncertainties,['O vínculo com João da Costa Filho não foi estabelecido.']);
  assert.equal(result.extraction,input);
 }
 assert.equal(calls.length,6);
 assert.ok(calls.filter(call=>call.schemaName==='document_treatment_summary').every(call=>call.instructions.includes('separe assunto, número, pedido, decisão ou situação')));
});

test('a failed block resumes in a new archive instance and the final call sees all cited facts',async()=>{
 const saved=new Map(),calls=[];
 const checkpoints={read:async key=>saved.get(key),write:async(key,value)=>{saved.set(key,value);}};
 let interrupted=true;
 const provider={respond:async call=>{
  const input=JSON.parse(call.input[0].content);
  if(call.schemaName==='document_treatment_summary'){
   calls.push('summary');
   assert.deepEqual(input.facts.map(fact=>fact.source),['Página 1','Página 2','Página 3']);
   assert.equal(input.units,undefined);
   return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify({kind:analysis.kind,summary:analysis.summary,points:[],personNames:[],uncertainties:[],subject:null})};
  }
  const ref=input.units[0].ref;
  calls.push(ref);
  if(ref===2&&interrupted)return {model:'fixture',inputTokens:1,outputTokens:1,text:'{"facts":[{"ref":99,"text":"Referência inventada"}],"limits":[]}'};
  return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify({facts:[{ref,text:'Fato '+ref}],limits:[]})};
 }};
 const units=[1,2,3].map(ref=>({label:`Página ${ref}`,text:'x'.repeat(14000)}));
 const extraction={coverage:'full',issues:[],units};
 const first=await new DocumentArchive({}, {}, provider).summarizeTreatment(extraction,'Processo administrativo',signal(),async()=>{},checkpoints);
 assert.match(first.analysis.summary,/ainda não foi concluído/);
 assert.deepEqual(calls,[1,2,3]);
 assert.equal(saved.size,2);
 interrupted=false;
 const second=await new DocumentArchive({}, {}, provider).summarizeTreatment(extraction,'Processo administrativo',signal(),async()=>{},checkpoints);
 assert.equal(second.analysis.summary,analysis.summary);
 assert.deepEqual(calls,[1,2,3,2,'summary']);
});

test('a truncated JPEG is retried alone and the five-file batch proceeds even without its preliminary transcription',async()=>{
 const actor={id:randomUUID(),authId:randomUUID()},conversationId=randomUUID();
 for(const shortReadWorks of [true,false]){
  const rows=new Map(),originals=new Map(),attempts=[];
  const ids=Array.from({length:5},(_,index)=>{
   const id=randomUUID(),key=actor.id+'/'+id+'.jpeg',bytes=Buffer.from([255,216,255,index]);
   rows.set(id,{id,owner_id:actor.id,name:`fixture-${index}.jpeg`,mime_type:'image/jpeg',retention:'chat',conversation_id:conversationId,
    original_key:key,original_file_id:'temporary',byte_size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),processing_state:'stored',coverage:'pending'});
   originals.set(key,bytes);
   return id;
  });
  const database={query:async(sql,args)=>{
   if(sql.includes('SELECT DISTINCT'))return {rows:args[2].map(id=>rows.get(id))};
   if(sql.includes('SELECT * FROM documents.document_overview'))return {rows:[rows.get(args[0])]};
   if(sql.includes('claim_processing'))return {rows:[{data:rows.get(args[2])}]};
   if(sql.includes('finish_processing')){
    const result=JSON.parse(args[4]),row=rows.get(args[2]);
    Object.assign(row,result.error?{processing_state:'failed',error_code:result.error}:{processing_state:'ready',...result});
    return {rows:[{data:null}]};
   }
   throw new Error('unexpected_query');
  }};
  const provider={respond:async call=>{
   const transcription=call.schemaName.startsWith('document_transcription');
   if(transcription){
    const index=Buffer.from(call.input[0].content[0].image_url.split(',')[1],'base64').at(-1);
    attempts.push([index,call.schemaName,call.maxOutputTokens]);
    if(index===1&&(call.schemaName==='document_transcription'||!shortReadWorks))throw new ServiceError('model_incomplete',502);
   }
   return {model:'fixture',inputTokens:1,outputTokens:1,text:JSON.stringify(transcription?{text:'Texto fictício',description:'',complete:true,issues:[]}:analysis)};
  }};
  const archive=new DocumentArchive(database,{},provider,{get:async key=>originals.get(key)});
  const result=await archive.context(actor,conversationId,ids,signal(),async()=>{},undefined,true,'all',true);
  assert.equal(result.facts.length,5);
  assert.equal([...rows.values()].filter(row=>row.coverage==='full').length,shortReadWorks?5:4);
  assert.deepEqual(attempts.filter(([index])=>index===1),[[1,'document_transcription',null],[1,'document_transcription_brief',null]]);
  const affected=rows.get(ids[1]);
  if(shortReadWorks){assert.equal(affected.coverage,'full');assert.deepEqual(affected.extraction.issues,[]);}
  else{assert.equal(affected.error_code,'document_transcription_incomplete');assert.match(result.facts[1].text,/arquivo original/);}
  assert.deepEqual((await archive.qualityInput(actor,conversationId,ids[1],signal())).bytes,originals.get(affected.original_key));
 }
});
test('file-only turn accepts bounded unique attachment IDs without injecting a message',()=>{const value={requestId:randomUUID(),conversationId:randomUUID(),message:'',documentIds:[randomUUID()]};assert.equal(RunInputSchema.parse(value).message,'');assert.equal(RunInputSchema.safeParse({...value,documentIds:undefined}).success,false);assert.equal(RunInputSchema.safeParse({...value,documentIds:[value.documentIds[0],value.documentIds[0]]}).success,false);assert.equal(RunInputSchema.safeParse({...value,documentIds:Array.from({length:20},randomUUID)}).success,true);assert.equal(RunInputSchema.safeParse({...value,documentIds:Array.from({length:21},randomUUID)}).success,false);});
test('readers retain the final page, all worksheets, CSV quoted newlines and overlapping full-text sections',async()=>{
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);pdf.addPage().drawText('First page',{font});pdf.addPage().drawText('Last page sentinel',{font});const bytes=Buffer.from(await pdf.save());inspectFile('report.pdf',bytes);const result=await extract(bytes,'pdf',signal());assert.equal(result.units.length,2);assert.match(result.units[1].text,/Last page sentinel/);
 const book=new ExcelJS.Workbook();book.addWorksheet('First').addRow(['name','value']);book.addWorksheet('Last').addRow(['last-sheet-sentinel',42]);const xlsx=Buffer.from(await book.xlsx.writeBuffer());inspectFile('book.xlsx',xlsx);const sheets=await extract(xlsx,'xlsx',signal());assert.equal(sheets.units.length,2);assert.match(sheets.units[1].text,/last-sheet-sentinel/);assert.match(sheets.units[1].text,/B1: 42/);
 const csv=await extract(Buffer.from('name;note\n"A";"first\nlast"\nZ;end-sentinel'),'csv',signal());assert.match(csv.units[0].text,/end-sentinel/);assert.match(csv.units[0].text,/first\\nlast/);
 const text='abc '.repeat(3000)+'full-text-end',chunks=sections([{label:'Text',text}]);assert.equal(chunks.at(-1).end,text.length);assert.match(chunks.at(-1).text,/full-text-end$/);assert.ok(chunks.every((chunk,index)=>!index||chunk.start<chunks[index-1].end));
});
test('DOCX reader retains tables, headers, footers and notes without evaluating XML entities',async()=>{
 const zip=new JSZip(),wrap=text=>'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+text+'</w:body></w:document>',paragraph=text=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>';
 zip.file('word/document.xml',wrap(paragraph('First paragraph')+'<w:tbl><w:tr><w:tc>'+paragraph('Cell A')+'</w:tc><w:tc>'+paragraph('Cell B')+'</w:tc></w:tr></w:tbl>'+paragraph('Last body sentinel')));
 zip.file('word/header1.xml',wrap(paragraph('Header sentinel')));zip.file('word/footer1.xml',wrap(paragraph('Footer sentinel')));zip.file('word/footnotes.xml',wrap(paragraph('Footnote sentinel')));
 const bytes=await zip.generateAsync({type:'nodebuffer'});inspectFile('complete.docx',bytes);const result=await extract(bytes,'docx',signal()),text=result.units.map(unit=>unit.text).join('\n');
 for(const sentinel of ['First paragraph','Cell A','Cell B','Last body sentinel','Header sentinel','Footer sentinel','Footnote sentinel'])assert.ok(text.includes(sentinel));assert.equal(result.units.length,4);
 zip.file('word/document.xml','<!DOCTYPE x [<!ENTITY entity "unsafe">]>'+wrap(paragraph('&entity;')));await assert.rejects(extract(await zip.generateAsync({type:'nodebuffer'}),'docx',signal()),/invalid_document/);
 const csv=await extract(Buffer.from('"nome, apelido";"valor, total"\nJoão;17'),'csv',signal());assert.match(csv.units[0].text,/valor, total/);assert.match(csv.units[0].text,/17/);
});
test('malformed, unsupported and oversized expanded archives are rejected before Office parsing',async()=>{
 assert.throws(()=>inspectFile('program.exe',Buffer.from('binary')),/document_type_not_supported/);assert.throws(()=>inspectFile('not.pdf',Buffer.from('not pdf')),/invalid_document/);assert.throws(()=>inspectFile('../name.txt',Buffer.from('text')),/document_type_not_supported/);assert.throws(()=>inspectFile('binary.txt',Buffer.from([255,255])),/document_encoding_not_supported/);
 const book=new ExcelJS.Workbook();book.addWorksheet('test').addRow(['small']);const bytes=Buffer.from(await book.xlsx.writeBuffer());let position=-1;for(let i=0;i<bytes.length-4;i++)if(bytes.readUInt32LE(i)===0x02014b50){position=i;break;}assert.ok(position>=0);bytes.writeUInt32LE(65*1024*1024,position+24);assert.throws(()=>inspectFile('bomb.xlsx',bytes),/document_too_large/);
});
test('archive preserves exact original, stores full extraction and all chunks, and reuses ready analysis',async()=>{
 const actor={id:randomUUID(),authId:randomUUID()},id=randomUUID(),objects=new Map(),calls=[],text='Texto completo. '.repeat(2200)+'FINAL-SENTINEL';let item;
 const database={query:async(sql,args)=>{calls.push(sql);if(sql.includes('documents.save_upload')){item??={id,name:'test.txt',original_key:args[7],mime_type:'text/plain',byte_size:args[5],sha256:args[6],processing_state:'stored',coverage:'pending'};if(args[8])item.original_file_id=args[8];return {rows:[{data:item}]};}if(sql.includes('document_overview'))return {rows:[item]};if(sql.includes('claim_processing'))return {rows:[{data:item}]};if(sql.includes('finish_processing')){const state=JSON.parse(args[4]);assert.equal(state.error,undefined);item={...item,processing_state:'ready',coverage:state.coverage,analysis:state.analysis,extracted_key:state.key};const chunks=JSON.parse(args[5]);assert.match(chunks.at(-1).text,/FINAL-SENTINEL$/);assert.ok(chunks.every(chunk=>chunk.embedding.length===1536));return {rows:[{data:null}]};}throw new Error('unexpected_query');}};
 const store={put:async(key,bytes)=>{objects.set(key,Buffer.from(bytes));return {id:'stored-id',key,bytes:bytes.length,sha1:createHash('sha1').update(bytes).digest('hex')};},get:async(key)=>objects.get(key)};let responses=0;
 const provider={respond:async()=>{responses++;return {text:JSON.stringify(analysis),model:'synthetic',inputTokens:1,outputTokens:1};},embed:async(input)=>({vectors:input.map(()=>Array.from({length:1536},(_,i)=>i===0?1:0)),model:'synthetic-embedding',inputTokens:1})};
 const archive=new DocumentArchive(database,store,provider);const attachment=await archive.upload(actor,{filename:'test.txt',file:Readable.from([Buffer.from(text)])},id);assert.equal(attachment.id,id);assert.equal(objects.get(item.original_key).toString(),text);
 await archive.process(actor,id,signal());const extracted=JSON.parse(objects.get(item.extracted_key));assert.equal(extracted.units[0].text,text);const before=responses;await archive.process(actor,id,signal());assert.equal(responses,before);assert.ok(before>=2);
 const read=archive.tools(actor,signal()).find(tool=>tool.id==='document_read');const first=JSON.parse((await read.run(JSON.stringify({id,offset:0}))).text);assert.equal(first.totalCharacters,'[Texto]\n'.length+text.length);assert.ok(first.nextOffset);const last=JSON.parse((await read.run(JSON.stringify({id,offset:first.totalCharacters-100}))).text);assert.match(last.text,/FINAL-SENTINEL$/);assert.equal(last.nextOffset,null);
});
test('Backblaze validates bucket privacy, request destination and retry integrity without exposing credentials',async()=>{
 const id=randomUUID(),key=`ai/materials/${id}/original.txt`,bytes=Buffer.from('source'),sha1=createHash('sha1').update(bytes).digest('hex');let privateBucket=true,existing=false,uploads=0,loseAcknowledgement=true;
 const request=async(url,options)=>{if(url.includes('authorize_account'))return Response.json({accountId:'account',authorizationToken:'private-token',apiInfo:{storageApi:{apiUrl:'https://api.example.backblazeb2.com',downloadUrl:'https://files.example.backblazeb2.com',allowed:{capabilities:['readFiles','writeFiles'],namePrefix:null}}}});if(url.includes('list_buckets'))return Response.json({buckets:[{bucketName:'edict-system-backend',bucketId:'bucket',bucketType:privateBucket?'allPrivate':'allPublic'}]});if(url.includes('list_file_names'))return Response.json({files:existing?[{fileId:'file',fileName:key,contentLength:bytes.length,contentSha1:sha1}]:[]});if(url.includes('get_upload_url'))return Response.json({uploadUrl:'https://upload.example.backblazeb2.com/upload',authorizationToken:'upload-token'});if(url.includes('/upload')){uploads++;assert.equal(options.headers['X-Bz-Content-Sha1'],sha1);existing=true;if(loseAcknowledgement){loseAcknowledgement=false;throw new TypeError('synthetic_connection_lost_after_upload');}return Response.json({fileId:'file',fileName:key,contentLength:bytes.length,contentSha1:sha1});}throw new Error('unexpected_url');};
 const store=new Backblaze({backblaze:async()=>({keyId:'test-key',applicationKey:'test-secret'})},request);await store.put(key,bytes,'text/plain');await store.put(key,bytes,'text/plain');assert.equal(uploads,1);await assert.rejects(store.put(key,Buffer.from('different'),'text/plain'),/document_conflict/);await assert.rejects(store.put('../outside',bytes,'text/plain'),/invalid_request/);
 privateBucket=false;await assert.rejects(new Backblaze({backblaze:async()=>({keyId:'test-key',applicationKey:'test-secret'})},request).put(key,bytes,'text/plain'),/storage_not_configured/);
});


test('document HTTP endpoints authorize upload/download and return only public metadata',async()=>{
 const {createApp}=await import('../dist/app.js'),{ServiceError}=await import('../dist/errors.js');const actor={id:randomUUID(),authId:randomUUID()},id=randomUUID(),conversationId=randomUUID(),bytes=Buffer.from('complete source');let uploaded=0;
 const app=await createApp({authenticate:async header=>{if(header!=='Bearer fixture')throw new ServiceError('unauthorized',401);return actor;},ready:async()=>{},documents:{},conversations:{},runs:{},documentUploaded:async()=>{},archive:{upload:async(who,part,doc,options)=>{uploaded++;assert.deepEqual(options,{mode:'chat',conversationId});assert.equal(who.id,actor.id);assert.equal(doc,id);const chunks=[];for await(const chunk of part.file)chunks.push(chunk);assert.deepEqual(Buffer.concat(chunks),bytes);return {id,name:'source.txt',bytes:bytes.length,mimeType:'text/plain',state:'stored',coverage:'pending'};},original:async(who,version)=>{assert.equal(who.id,actor.id);assert.equal(version,id);return {item:{name:'source.txt',mime_type:'text/plain'},bytes};}}});
 try{
  const url='/v1/documents?mode=chat&documentId='+id+'&conversationId='+conversationId,body=Buffer.concat([Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="source.txt"\r\nContent-Type: text/plain\r\n\r\n'),bytes,Buffer.from('\r\n--boundary--\r\n')]);
  assert.equal((await app.inject({method:'POST',url,headers:{'content-type':'multipart/form-data; boundary=boundary'},payload:body})).statusCode,401);assert.equal(uploaded,0);
  const closed=await app.inject({method:'POST',url:url.replace('mode=chat','mode=archive'),headers:{authorization:'Bearer fixture','content-type':'multipart/form-data; boundary=boundary'},payload:body});
  assert.equal(closed.statusCode,400);assert.equal(uploaded,0);
  const response=await app.inject({method:'POST',url,headers:{authorization:'Bearer fixture','content-type':'multipart/form-data; boundary=boundary'},payload:body});assert.equal(response.statusCode,201);assert.equal(response.json().id,id);assert.equal(JSON.stringify(response.json()).includes('original_key'),false);
  const original=await app.inject({method:'GET',url:'/v1/documents/'+id+'/original',headers:{authorization:'Bearer fixture'}});assert.equal(original.statusCode,200);assert.deepEqual(original.rawPayload,bytes);assert.match(original.headers['cache-control'],/no-store/);assert.match(original.headers['content-disposition'],/attachment/);
 }finally{await app.close();}
});


test('prepared PDFs are private, have no save route, and expire with the chat',async()=>{
 const {createApp}=await import('../dist/app.js'),{ServiceError}=await import('../dist/errors.js');
 const {PreparedDocuments}=await import('../dist/document-processing/prepared.js');
 const {TemporaryDocuments}=await import('../dist/document-processing/temporary.js');
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const directory=await mkdtemp(join(tmpdir(),'edict-prepared-'));
 const actor={id:randomUUID(),authId:randomUUID()},other={...actor,id:randomUUID()};
 const conversationId=randomUUID(),requestId=randomUUID();
 const pdf=await PDFDocument.create();pdf.addPage();
 const bytes=Buffer.from(await pdf.save()),name='000.000.000-00 - CNH.pdf';
 let files=[],removed=false;
 const database={query:async(sql,args)=>{
  if(sql.includes('SELECT item.document||')){
   const correct=!removed&&args[0]===conversationId&&args[1]===actor.id&&args[2]===requestId;
   return {rows:correct?files.filter(file=>!args[3]||args[3]===file.id)
    .map(file=>({document:{...file,saved:false,clientDocument:true}})):[]};
  }
  if(sql.includes("item.document->>'id' AS id"))return {rows:args[0]===actor.id&&args[1].includes(conversationId)?files.map(file=>({id:file.id})):[]};
  throw new Error('unexpected_query');
 }};
 const archive={send:async()=>{assert.fail('unexpected save');}};
 const prepared=new PreparedDocuments(database,new TemporaryDocuments(directory,'prepared'));
 files=await prepared.stage(actor,[{name,bytes,sourcePages:[1]},
  {name:'000.000.000-00 - Certidão.pdf',bytes,sourcePages:[2]}],signal());
 const [file]=files;
 const app=await createApp({
  authenticate:async header=>{if(header==='Bearer owner')return actor;if(header==='Bearer other')return other;
   throw new ServiceError('unauthorized',401);},
  archive,preparedDocuments:prepared,conversations:{inactivate:async()=>{removed=true;}},
 });
 try{
  const url='/v1/documents/'+file.id+'/prepared?conversationId='+conversationId+'&requestId='+requestId;
  const request=(method,authorization,endpoint=url)=>app.inject({method,url:endpoint,headers:{authorization}});
  assert.equal((await request('GET','Bearer other')).statusCode,404);
  assert.equal((await request('POST','Bearer other')).statusCode,404);
  assert.equal((await request('POST','Bearer owner',url.replace(requestId,randomUUID()))).statusCode,404);
  const downloaded=await request('GET','Bearer owner');
  assert.equal(downloaded.statusCode,200);assert.deepEqual(downloaded.rawPayload,bytes);
  assert.match(downloaded.headers['cache-control'],/no-store/);
  const batch='/v1/documents/prepared/archive?conversationId='+conversationId+'&requestId='+requestId;
  assert.equal((await request('POST','Bearer owner',batch)).statusCode,404);
  assert.equal((await request('POST','Bearer owner')).statusCode,404);
  assert.equal((await request('POST','Bearer owner','/v1/sophia/conversations/'+conversationId+'/delete')).statusCode,204);
  assert.equal((await request('GET','Bearer owner')).statusCode,404);
  await assert.rejects(prepared.read(actor,file),/document_expired/);
 }finally{await app.close();await rm(directory,{recursive:true,force:true});}
});


test('the authenticated CPF lookup recognizes both filename formats and returns only file metadata',async()=>{
 const {createApp}=await import('../dist/app.js'),{ServiceError}=await import('../dist/errors.js');
 const actor={id:randomUUID()};
 const rows=['00000000000 - CNH.pdf','000.000.000-00 - Certidão.pdf'].map(name=>({id:randomUUID(),name,mime_type:'application/pdf',
   byte_size:123,processing_state:'stored',coverage:'pending',retention:'archive',original_key:'private/key'}));
 let queries=0;
 const archive=new DocumentArchive({query:async(sql,args)=>{
  queries++;
  assert.match(sql,/owner_id=\$1 AND scope='personal' AND retention='archive'/);
  assert.match(sql,/original_file_id IS NOT NULL/);
  assert.deepEqual(args.slice(0,3),[actor.id,'000.000.000-00 - %','00000000000 - %']);
  return {rows:args[3]==='certidao'?[rows[1]]:rows};
 }},{},{});
 const app=await createApp({archive,authenticate:async header=>{
  if(header!=='Bearer fixture')throw new ServiceError('unauthorized',401);
  return actor;
 }});
 try{
  const path='/v1/documents/by-cpf';
  assert.equal((await app.inject({method:'POST',url:path,payload:{cpf:'00000000000'}})).statusCode,401);
  assert.equal((await app.inject({method:'POST',url:path,headers:{authorization:'Bearer fixture'},payload:{cpf:'0000'}})).statusCode,400);
  assert.equal(queries,0);
  const result=await app.inject({method:'POST',url:path,headers:{authorization:'Bearer fixture'},payload:{cpf:'000.000.000-00'}});
  assert.equal(result.statusCode,200);
  assert.match(result.headers['cache-control'],/no-store/);
  assert.deepEqual(result.json().items.map(item=>item.name),rows.map(row=>row.name));
  assert.doesNotMatch(result.body,/private\/key|original_key/);
  const filtered=await archive.listByCpf(actor,'00000000000',{documentType:'Certidão'});
  assert.deepEqual(filtered.items.map(item=>item.name),[rows[1].name]);
 }finally{await app.close();}
});
