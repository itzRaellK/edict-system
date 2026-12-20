import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {Readable} from 'node:stream';import {randomUUID} from 'node:crypto';
import {DocumentArchive} from '../dist/document-processing/archive.js';import {TemporaryDocuments} from '../dist/document-processing/temporary.js';import {Trainings} from '../dist/trainings.js';
import {CommonCapabilities} from '../dist/agents/capabilities.js';
const analysis={kind:'Checklist',summary:'Documento de conferência.',points:[],uncertainties:[]};
test('chat image uses visual OCR, preserves extraction, discards original and never archives or embeds',async()=>{
 const root=await mkdtemp(join(tmpdir(),'edict-training-')),temporary=new TemporaryDocuments(root),actor={id:randomUUID(),authId:randomUUID()},id=randomUUID(),documentId=randomUUID();let row;
 const database={query:async(sql,args)=>{if(sql.includes('save_chat_upload')){row??={id,name:'source.png',original_key:args[8],mime_type:'image/png',byte_size:args[6],sha256:args[7],retention:'chat',processing_state:'stored'};row.original_file_id=args[9];return {rows:[{data:row}]};}if(sql.includes('document_overview'))return {rows:[row]};if(sql.includes('claim_processing'))return {rows:[{data:row}]};if(sql.includes('finish_processing')){const data=JSON.parse(args[4]);assert.equal(args[5],'[]');assert.equal(data.key,null);row={...row,extraction:data.extraction,processing_state:'ready'};return {rows:[{data:null}]};}throw new Error('unexpected_query');}};
 const provider={respond:async call=>({text:JSON.stringify(call.input[0].content?.some?.(item=>item.type==='input_image')?{text:'Checklist: identificação; comprovante se houver.',description:'',complete:true,issues:[]}:analysis),model:'synthetic',inputTokens:1,outputTokens:1}),embed:async()=>{throw new Error('unexpected_embedding');}};
 const store={put:async()=>{throw new Error('unexpected_archive');},get:async()=>{throw new Error('unexpected_archive');}};
 try{const archive=new DocumentArchive(database,store,provider,temporary);await archive.upload(actor,{filename:'source.png',file:Readable.from([Buffer.from([137,80,78,71,13,10,26,10])])},id,{mode:'chat',conversationId:randomUUID()});assert.equal((await temporary.keys(actor.id)).length,1);await archive.process(actor,id,AbortSignal.timeout(10000));assert.equal((await temporary.keys(actor.id)).length,1);await archive.discardProcessed(actor,[id]);assert.equal((await temporary.keys(actor.id)).length,0);assert.match(row.extraction.units[0].text,/se houver/);assert.equal((await archive.sources(actor,[id],AbortSignal.timeout(10000)))[0].coverage,'full');await assert.rejects(archive.original(actor,id),/document_expired/);}finally{assert.ok(resolve(root).startsWith(resolve(tmpdir())+requireSeparator()));await rm(root,{recursive:true,force:true});}
});
function requireSeparator(){return process.platform==='win32'?'\\':'/';}
test('trained specialist reads standalone published instructions before answering',async()=>{
 const trainingId=randomUUID(),db={query:async(sql)=>{if(sql.includes('WITH search'))return {rows:[{id:trainingId,title:'Conferência',understanding:'Comprovante'}]};if(sql.includes('WHERE t.id=$1'))return {rows:[{id:trainingId,title:'Conferência',understanding:'Comprovante se houver.',questions:[]}]};throw new Error('unexpected_query');}};let call=0;
 const provider={respond:async input=>{call++;if(call===1)return {text:JSON.stringify({kind:'tools',text:'',toolCalls:[{toolId:'find_training',request:'Conferência'}],sourceIds:[]}),model:'synthetic',inputTokens:1,outputTokens:1};if(call===2)return {text:JSON.stringify({kind:'tools',text:'',toolCalls:[{toolId:'read_training',request:{id:trainingId,offset:0}}],sourceIds:['training:'+trainingId]}),model:'synthetic',inputTokens:1,outputTokens:1};assert.match(JSON.stringify(input.input),/se houver/);return {text:JSON.stringify({kind:'result',text:'Não há documentos do caso disponíveis para concluir a conferência.',toolCalls:[],sourceIds:['training:'+trainingId]}),model:'synthetic',inputTokens:1,outputTokens:1};}};
 const service=new Trainings(db,provider),agent=service.agent({id:randomUUID()},provider,[],AbortSignal.timeout(10000),async()=>{});const result=await agent.run('Conferir documentação');assert.equal(result.specialistId,'trained_task');assert.match(result.text,/Não há documentos/);assert.equal(call,3);assert.equal(result.sources[0].id,'training:'+trainingId);
});

test('training search passes partial terms and adjacent-letter corrections to the catalog',async()=>{
 const id=randomUUID(),title='Consumidor — Revisão e distribuição';
 const database={query:async(sql,args)=>{
  assert.match(sql,/t.status='active' AND t.published_at IS NOT NULL/);
  assert.equal(args[1],'treinamento de consumdior');
  assert.ok(args[2].split(' ').includes('consumidor'));
  return {rows:[{id,title,understanding:'Prévia do procedimento'}]};
 }};
 const service=new Trainings(database,{});
 const tools=new CommonCapabilities({signal:AbortSignal.timeout(5000),authorize:async()=>{}},service.readTools()).forSophia();
 const search=tools.find(tool=>tool.id==='find_training');
 const result=await search.run('treinamento de consumdior');
 assert.equal(JSON.parse(result.text).items[0].title,title);
 const reader=tools.find(tool=>tool.id==='read_training');
 assert.equal(reader.requestSchema.safeParse({id,offset:0}).success,true);
 assert.equal(reader.requestSchema.safeParse('Abra o conteúdo').success,false);
});
