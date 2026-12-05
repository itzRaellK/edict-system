import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {Readable} from 'node:stream';

const {Backblaze,clientKey}=await import('../dist/integrations/backblaze.js');
const {ClientDocuments,clientFileType}=await import('../dist/client-documents.js');
const {executionSettings}=await import('../dist/settings.js');

function fakeStorage(){
 const calls=[];
 const request=async(url,options={})=>{
  const name=url.split('/').at(-1);calls.push({name,options});
  if(url.includes('authorize_account'))return Response.json({accountId:'account',authorizationToken:'token',apiInfo:{storageApi:{apiUrl:'https://api.example.backblazeb2.com',downloadUrl:'https://files.example.backblazeb2.com',allowed:{capabilities:['readFiles','writeFiles']}}}});
  if(name==='b2_list_buckets')return Response.json({buckets:[{bucketName:executionSettings.integrations.backblaze.bucketName,bucketId:'bucket',bucketType:'allPrivate'}]});
  if(name==='b2_get_upload_url')return Response.json({uploadUrl:'https://upload.example.backblazeb2.com/single',authorizationToken:'upload'});
  if(name==='single'){const body=Buffer.from(options.body);return Response.json({fileId:'small-file',fileName:decodeURIComponent(options.headers['X-Bz-File-Name']),contentLength:body.length});}
  if(name==='b2_start_large_file')return Response.json({fileId:'large-file'});
  if(name==='b2_get_upload_part_url')return Response.json({uploadUrl:'https://upload.example.backblazeb2.com/part',authorizationToken:'part'});
  if(name==='part')return Response.json({});
  if(name==='b2_finish_large_file'){const parsed=JSON.parse(options.body);return Response.json({fileId:parsed.fileId,fileName:fakeStorage.key,contentLength:fakeStorage.size});}
  if(name==='b2_cancel_large_file')return Response.json({});
  return new Response('{}',{status:404});
 };
 return {calls,store:new Backblaze({backblaze:async()=>({keyId:'k',applicationKey:'s'})},request)};
}

test('client keys follow clients/{client}/{folder}/{masked document - title} and nothing else',()=>{
 const client=randomUUID(),matter=randomUUID();
 for(const folder of ['personal','office','financial',`lawsuits/${matter}`])assert.equal(clientKey(`clients/${client}/${folder}/123.456.789-00 - RG (2).pdf`),true);
 assert.equal(clientKey(`clients/${client}/pessoais/123.456.789-00 - RG.pdf`),false);
 assert.equal(clientKey(`clients/${client}/personal/sub/RG.pdf`),false);
 assert.equal(clientKey(`clients/${client}/cases/${matter}/RG.pdf`),false);
 assert.equal(clientKey(`clients/${client}/thumbnails/${matter}.jpg`),true);
 assert.equal(clientKey(`ai/materials/${client}/original.pdf`),false);
 assert.deepEqual(clientFileType('Vídeo da perícia.MP4'),{extension:'mp4',mime:'video/mp4'});
 assert.equal(clientFileType('instalador.exe'),null);
});

test('small files use one upload and large files go in parts through the B2 large file API',async()=>{
 const key=`clients/${randomUUID()}/personal/123.456.789-00 - Vídeo.mp4`;
 const small=fakeStorage();
 const one=await small.store.putStream(key,Readable.from([Buffer.from('pequeno')]),'video/mp4');
 assert.equal(one.id,'small-file');assert.equal(one.bytes,7);assert.equal(one.sha256,createHash('sha256').update('pequeno').digest('hex'));
 assert.equal(small.calls.filter(call=>call.name==='b2_start_large_file').length,0);

 const part=executionSettings.documents.uploadPartBytes,size=part*2+1024,chunk=Buffer.alloc(1024*1024,7);
 fakeStorage.key=key;fakeStorage.size=size;
 const large=fakeStorage();
 const source=async function*(){let sent=0;while(sent<size){const next=chunk.subarray(0,Math.min(chunk.length,size-sent));sent+=next.length;yield next;}}();
 const stored=await large.store.putStream(key,source,'video/mp4');
 const parts=large.calls.filter(call=>call.name==='part');
 assert.equal(stored.id,'large-file');assert.equal(stored.bytes,size);assert.equal(parts.length,3);
 assert.deepEqual(parts.map(call=>call.options.headers['X-Bz-Part-Number']),['1','2','3']);
 assert.equal(large.calls.filter(call=>call.name==='b2_finish_large_file').length,1);
});

test('a failed database record removes the stored file, and unknown types are refused before storage',async()=>{
 const actor={id:randomUUID(),authId:randomUUID()},client=randomUUID(),removed=[];
 const key=`clients/${client}/personal/123.456.789-00 - RG.pdf`;
 const database={query:async sql=>{
  if(sql.includes('plan_client_document'))return {rows:[{data:{id:randomUUID(),name:'123.456.789-00 - RG.pdf',key,title:'RG'}}]};
  throw Object.assign(new Error('duplicate'),{code:'23505'});
 }};
 const storage={putStream:async()=>({id:'file',key,bytes:3,sha256:'a'.repeat(64)}),removeClientObject:async item=>{removed.push('all:'+item);},removeClientVersion:async(item,file)=>{removed.push(item+'#'+file);},stream:async()=>null};
 const documents=new ClientDocuments(database,storage);
 await assert.rejects(documents.upload(actor,client,{category:'personal',title:'RG',fileName:'rg.pdf'},Readable.from([Buffer.from('pdf')])),/duplicate_record/);
 // Only the version created by this upload is removed, never another upload under the same name.
 assert.deepEqual(removed,[key+'#file']);
 await assert.rejects(documents.upload(actor,client,{category:'personal',title:'RG',fileName:'rg.exe'},Readable.from([])),/unsupported_file_type/);
});

test('client folder routes need an active person',async()=>{
 const {createApp}=await import('../dist/app.js'),{ServiceError}=await import('../dist/errors.js');
 const actor={id:randomUUID(),authId:randomUUID()},client=randomUUID();let received='';
 const app=await createApp({authenticate:async header=>{if(header!=='Bearer fixture')throw new ServiceError('unauthorized',401);return actor;},ready:async()=>{},documents:{},conversations:{},runs:{},documentUploaded:async()=>{},
  clientDocuments:{upload:async(_actor,id,query,body)=>{for await(const chunk of body)received+=Buffer.from(chunk).toString();return {id:randomUUID(),client_id:id,category:query.category,title:query.title};},download:async()=>{throw new ServiceError('document_not_found',404);},remove:async()=>{}}});
 try{
  const url=`/v1/clients/${client}/documents?category=personal&title=${encodeURIComponent('Comprovante de residência')}&fileName=conta.pdf`;
  assert.equal((await app.inject({method:'POST',url,headers:{'content-type':'application/octet-stream'},payload:Buffer.from('arquivo')})).statusCode,401);
  const created=await app.inject({method:'POST',url,headers:{authorization:'Bearer fixture','content-type':'application/octet-stream'},payload:Buffer.from('arquivo')});
  assert.equal(created.statusCode,201);assert.equal(received,'arquivo');assert.equal(created.json().title,'Comprovante de residência');
  const invalid=await app.inject({method:'POST',url:`/v1/clients/${client}/documents?category=process&title=x&fileName=a.pdf`,headers:{authorization:'Bearer fixture','content-type':'application/octet-stream'},payload:Buffer.from('a')});
  assert.equal(invalid.statusCode,400);
 }finally{await app.close();}
});

test('rename or move copies inside the bucket, applies the record and only then removes the old file',async()=>{
 const actor={id:randomUUID(),authId:randomUUID()},client=randomUUID(),id=randomUUID(),steps=[];
 const old=`clients/${client}/personal/123.456.789-00 - RG.pdf`,next=`clients/${client}/office/123.456.789-00 - RG frente e verso.pdf`;
 let failApply=false;
 const database={query:async(sql,args)=>{
  if(sql.includes('plan_client_document_change')){steps.push('plan');return {rows:[{data:{key:next,name:'123.456.789-00 - RG frente e verso.pdf',title:'RG frente e verso',old_key:old,file_id:'source-file'}}]};}
  if(sql.includes('apply_client_document_change')){steps.push('apply:'+args[9]);if(failApply)throw Object.assign(new Error('document_conflict'),{code:'P0001'});return {rows:[{data:{id,name:'123.456.789-00 - RG frente e verso.pdf'}}]};}
  throw new Error('unexpected '+sql);
 }};
 const storage={copyClientObject:async(source,key)=>{steps.push('copy:'+source+'>'+key.split('/').at(-2));return 'copied-file';},removeClientVersion:async(key,file)=>{steps.push('remove:'+key.split('/').at(-2)+'#'+file);},removeClientObject:async()=>{throw new Error('never all versions');},putStream:async()=>null,stream:async()=>null};
 const documents=new ClientDocuments(database,storage);
 const row=await documents.change(actor,id,{category:'office',caseId:null,title:'RG frente e verso'});
 assert.equal(row.name,'123.456.789-00 - RG frente e verso.pdf');
 assert.deepEqual(steps,['plan','copy:source-file>office','apply:copied-file','remove:personal#source-file']);
 steps.length=0;failApply=true;
 await assert.rejects(documents.change(actor,id,{category:'office',caseId:null,title:'RG frente e verso'}),/document_conflict/);
 // The copy is discarded and the original file is kept.
 assert.deepEqual(steps,['plan','copy:source-file>office','apply:copied-file','remove:office#copied-file']);
});

test('uploads keep a local copy only to draw the thumbnail, store it next to the client folder and clean up',async()=>{
 const {mkdtemp,readdir}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const actor={id:randomUUID(),authId:randomUUID()},client=randomUUID(),id=randomUUID(),stored=[],calls=[];
 const temp=await mkdtemp(join(tmpdir(),'edict-thumb-'));
 const database={query:async(sql,args)=>{
  if(sql.includes('plan_client_document'))return {rows:[{data:{id,name:'123.456.789-00 - Foto.jpg',key:`clients/${client}/personal/123.456.789-00 - Foto.jpg`,title:'Foto'}}]};
  if(sql.includes('save_client_document'))return {rows:[{data:{id,has_thumbnail:false}}]};
  if(sql.includes('set_client_document_thumbnail')){calls.push(args[3]);return {rows:[{data:null}]};}
  throw new Error(sql);
 }};
 const storage={putStream:async(key,source)=>{let size=0;for await(const chunk of source)size+=chunk.length;stored.push([key.split('/').slice(2).join('/'),size]);return {id:'f',key,bytes:size,sha256:'a'.repeat(64)};},removeClientObject:async()=>{},stream:async()=>null,copyClientObject:async()=>null};
 let drew='';
 const documents=new ClientDocuments(database,storage,temp,async(path,kind)=>{const {readFile}=await import('node:fs/promises');drew=kind+':'+(await readFile(path)).toString();return Buffer.from('jpeg');});
 const row=await documents.upload(actor,client,{category:'personal',title:'Foto',fileName:'foto.jpg'},Readable.from([Buffer.from('ima'),Buffer.from('gem')]));
 assert.equal(row.has_thumbnail,true);assert.equal(drew,'image:imagem');
 assert.deepEqual(stored,[['personal/123.456.789-00 - Foto.jpg',6],[`thumbnails/${id}.jpg`,4]]);
 assert.deepEqual(calls,[`clients/${client}/thumbnails/${id}.jpg`]);
 assert.deepEqual(await readdir(join(temp,'thumbnails')),[]);
 // Files without a visual preview skip the local copy entirely.
 stored.length=0;drew='';
 await documents.upload(actor,client,{category:'personal',title:'Áudio',fileName:'audio.mp3'},Readable.from([Buffer.from('som')]));
 assert.equal(drew,'');assert.equal(stored.length,1);
});

test('prepared documents use the page upload and land in the folder that matches their type',async()=>{
  const {preparedCategory}=await import('../dist/client-documents.js');
  assert.equal(preparedCategory('CNH'),'personal');assert.equal(preparedCategory('Comprovante de residência'),'personal');
  assert.equal(preparedCategory('Contrato de honorários'),'office');assert.equal(preparedCategory('Procuração'),'office');
  assert.equal(preparedCategory('Boleto'),'financial');assert.equal(preparedCategory('Comprovante de pagamento'),'financial');
  const actor={id:randomUUID(),authId:randomUUID()},client=randomUUID(),uploads=[];
  const database={query:async(sql,args)=>{
   if(sql.includes('find_client_by_document'))return {rows:[{data:args[2]==='00000000000'?{id:client,name:'Maria Souza'}:null}]};
   if(sql.includes('plan_client_document'))return {rows:[{data:{id:randomUUID(),name:'000.000.000-00 - '+args[5]+'.pdf',key:`clients/${client}/${args[3]}/x.pdf`,title:args[5]}}]};
   if(sql.includes('save_client_document')){uploads.push([args[4],args[6]]);return {rows:[{data:{id:args[2],name:args[7]}}]};}
   throw new Error(sql);
  }};
  const storage={putStream:async(key,source)=>{for await(const _ of source);return {id:'f',key,bytes:1,sha256:'a'.repeat(64)};},removeClientObject:async()=>{},stream:async()=>null,copyClientObject:async()=>null};
  const documents=new ClientDocuments(database,storage);
  const files=[{name:'000.000.000-00 - CNH.pdf',bytes:Buffer.from('a')},{name:'000.000.000-00 - Contrato de honorários.pdf',bytes:Buffer.from('b')}];
  const delivered=await documents.deliverPrepared(actor,'00000000000',files);
  assert.equal(delivered.client.name,'Maria Souza');
  assert.deepEqual(uploads,[['personal','CNH'],['office','Contrato de honorários']]);
  const none=await documents.deliverPrepared(actor,'11111111111',files);
  assert.equal(none.client,null);assert.equal(uploads.length,2);
});
