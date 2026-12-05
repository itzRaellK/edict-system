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
 for(const folder of ['pessoais','escritorio','financeiro',`processos/${matter}`])assert.equal(clientKey(`clients/${client}/${folder}/123.456.789-00 - RG (2).pdf`),true);
 assert.equal(clientKey(`clients/${client}/outros/123.456.789-00 - RG.pdf`),false);
 assert.equal(clientKey(`clients/${client}/pessoais/sub/RG.pdf`),false);
 assert.equal(clientKey(`ai/materials/${client}/original.pdf`),false);
 assert.deepEqual(clientFileType('Vídeo da perícia.MP4'),{extension:'mp4',mime:'video/mp4'});
 assert.equal(clientFileType('instalador.exe'),null);
});

test('small files use one upload and large files go in parts through the B2 large file API',async()=>{
 const key=`clients/${randomUUID()}/pessoais/123.456.789-00 - Vídeo.mp4`;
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
 const actor={id:randomUUID(),authId:randomUUID(),isAdmin:false,permissions:[]},client=randomUUID(),removed=[];
 const key=`clients/${client}/pessoais/123.456.789-00 - RG.pdf`;
 const database={query:async sql=>{
  if(sql.includes('plan_client_document'))return {rows:[{data:{id:randomUUID(),name:'123.456.789-00 - RG.pdf',key,title:'RG'}}]};
  throw Object.assign(new Error('duplicate'),{code:'23505'});
 }};
 const storage={putStream:async()=>({id:'file',key,bytes:3,sha256:'a'.repeat(64)}),removeClientObject:async item=>{removed.push(item);},stream:async()=>null};
 const documents=new ClientDocuments(database,storage);
 await assert.rejects(documents.upload(actor,client,{category:'personal',title:'RG',fileName:'rg.pdf'},Readable.from([Buffer.from('pdf')])),/duplicate_record/);
 assert.deepEqual(removed,[key]);
 await assert.rejects(documents.upload(actor,client,{category:'personal',title:'RG',fileName:'rg.exe'},Readable.from([])),/unsupported_file_type/);
 await assert.rejects(documents.remove(actor,randomUUID()),/access_denied/);
});

test('client folder routes need an active person but not the Sophia permission',async()=>{
 const {createApp}=await import('../dist/app.js'),{ServiceError}=await import('../dist/errors.js');
 const actor={id:randomUUID(),authId:randomUUID(),isAdmin:false,permissions:[]},client=randomUUID();let received='';
 const app=await createApp({authenticate:async header=>{if(header!=='Bearer fixture')throw new ServiceError('unauthorized',401);return actor;},ready:async()=>{},documents:{},conversations:{},runs:{},documentUploaded:async()=>{},
  clientDocuments:{upload:async(_actor,id,query,body)=>{for await(const chunk of body)received+=Buffer.from(chunk).toString();return {id:randomUUID(),client_id:id,category:query.category,title:query.title};},download:async()=>{throw new ServiceError('document_not_found',404);},remove:async()=>{}}});
 try{
  const url=`/v1/clients/${client}/documents?category=personal&title=${encodeURIComponent('Comprovante de residência')}&fileName=conta.pdf`;
  assert.equal((await app.inject({method:'POST',url,headers:{'content-type':'application/octet-stream'},payload:Buffer.from('arquivo')})).statusCode,401);
  const created=await app.inject({method:'POST',url,headers:{authorization:'Bearer fixture','content-type':'application/octet-stream'},payload:Buffer.from('arquivo')});
  assert.equal(created.statusCode,201);assert.equal(received,'arquivo');assert.equal(created.json().title,'Comprovante de residência');
  const invalid=await app.inject({method:'POST',url:`/v1/clients/${client}/documents?category=process&title=x&fileName=a.pdf`,headers:{authorization:'Bearer fixture','content-type':'application/octet-stream'},payload:Buffer.from('a')});
  assert.equal(invalid.statusCode,400);
  // Sophia materials keep their own permission.
  assert.equal((await app.inject({method:'POST',url:'/v1/documents/by-cpf',headers:{authorization:'Bearer fixture','content-type':'application/json'},payload:'{"cpf":"12345678900"}'})).statusCode,403);
 }finally{await app.close();}
});
