// Explicit live integration check: synthetic files only; DB always rolls back and B2 receipts are deleted.
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {Readable} from 'node:stream';import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {Identity} from '../dist/auth.js';import {VaultSecrets} from '../dist/integrations/vault.js';import {Backblaze} from '../dist/integrations/backblaze.js';import {OpenAIProvider} from '../dist/agents/provider.js';import {DocumentArchive} from '../dist/document-processing/archive.js';import {Conversations} from '../dist/conversations.js';import {AgentRuntime} from '../dist/agents/runtime.js';import {navFlow} from '../dist/agents/flows.js';
if(!process.argv.includes('--live'))throw new Error('explicit_live_flag_required');
const config=readConfig(),db=createDatabase(config),vault=new VaultSecrets(db),storage=new Backblaze(vault),provider=new OpenAIProvider(vault),identity=new Identity(config,db),receipts=[],documentIds=new Set();let client,stage='connect',passed=false;const result={};
try{
 const base=(await db.query("SELECT u.auth_user_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(base);
 const actor=await identity.profile(base.auth_user_id);client=await db.connect();await client.query('BEGIN');
 const database={query:async(sql,args)=>{try{return await client.query(sql,args);}catch(error){result.databaseFailure={code:error.code,routine:error.routine,operation:sql.slice(0,80)};throw error;}}},store={put:async(...args)=>{const object=await storage.put(...args);receipts.push(object);return object;},get:(...args)=>storage.get(...args)},archive=new DocumentArchive(database,store,provider),conversations=new Conversations(database);
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);pdf.addPage().drawText('Documento sintetico de validacao. Total: 37.',{font});pdf.addPage().drawText('Ultima pagina: SENTINEL-END-91.',{font});
 // Vector shapes form visual text with no embedded text layer: exercises external OCR.
 const glyphs={T:['11111','00100','00100','00100','00100','00100','00100'],O:['01110','10001','10001','10001','10001','10001','01110'],A:['01110','10001','10001','11111','10001','10001','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],'1':['00100','01100','00100','00100','00100','00100','01110'],'7':['11111','00001','00010','00100','01000','01000','01000']};
 const scanned=pdf.addPage();let x=60;for(const letter of 'TOTAL 17'){if(letter===' '){x+=24;continue;}for(let row=0;row<7;row++)for(let column=0;column<5;column++)if(glyphs[letter][row][column]==='1')scanned.drawRectangle({x:x+column*6,y:700-row*6,width:6,height:6,color:rgb(0,0,0)});x+=36;}

 const attachments=[];
 for(const [name,bytes] of [['validacao-next.pdf',Buffer.from(await pdf.save())],['validacao-next.csv',Buffer.from('nome;quantidade\nPrimeiro;2\nUltimo;13')]]){
  stage='upload_'+name;const documentId=randomUUID(),versionId=randomUUID();documentIds.add(documentId);attachments.push(await archive.upload(actor,{filename:name,file:Readable.from([bytes])},documentId,versionId));
  const restored=await archive.original(actor,versionId);assert.deepEqual(restored.bytes,bytes);
 }
 stage='register';const input={conversationId:randomUUID(),requestId:randomUUID(),message:'',documentIds:attachments.map(item=>item.id)};await conversations.register(actor,input);
 const processDocument=archive.process.bind(archive);archive.process=async(...args)=>{try{return await processDocument(...args);}catch(error){result.processingFailure={code:error.code??error.name,location:error.stack?.split('\n').slice(1,3).join(' | ')};throw error;}};
 stage='model_processing';const runtime=new AgentRuntime(navFlow(provider),{documents:archive,profile:id=>identity.profile(id),conversations},120000,provider);const response=await runtime.run({actorId:actor.id,authId:actor.authId,input,fingerprint:'synthetic-live-check'});
 assert.ok(response.text.trim());assert.notEqual(response.reply.kind,'error');assert.ok(response.usage.some(item=>item.model==='text-embedding-3-small'));
 stage='read_full_sources';const pdfItem=await archive.get(actor,attachments[0].id),csvItem=await archive.get(actor,attachments[1].id),pdfText=JSON.parse((await storage.get(pdfItem.extracted_key)).toString()),csvText=JSON.parse((await storage.get(csvItem.extracted_key)).toString());
 assert.equal(pdfText.units.length,3);assert.match(pdfText.units[2].text,/17/);assert.match(pdfText.units[1].text,/SENTINEL-END-91/);assert.match(csvText.units[0].text,/Ultimo/);
 const read=archive.tools(actor,AbortSignal.timeout(30000)).find(item=>item.id==='document_read');assert.match((await read.run(JSON.stringify({id:attachments[0].id,offset:0}))).text,/SENTINEL-END-91/);
 stage='rag';const search=archive.tools(actor,AbortSignal.timeout(30000)).find(item=>item.id==='document_search'),found=await search.run('Documento de validação, qual é o total 37?');assert.ok(found.sources.some(item=>item.id==='document:'+attachments[0].id));
 stage='history';const history=await conversations.get(actor,input.conversationId);assert.equal(history.messages[0].text,'');assert.equal(history.messages[0].documents.length,2);
 result.reply=response.text;result.usage=response.usage;result.completeOriginals=true;result.pdfPages=pdfText.units.length;result.rag=true;result.historyAttachments=2;result.externalOCR=true;passed=true;
}catch(error){result.failedStage=stage;result.code=error.code??error.name;process.exitCode=1;}
finally{
 if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}
 let removed=0;try{if(receipts.length){const auth=await storage.authorized();for(const item of receipts){assert.ok([...documentIds].some(id=>item.key.startsWith('ai/materials/'+id+'/versions/')));const response=await fetch(auth.apiUrl+'/b2api/v4/b2_delete_file_version',{method:'POST',headers:{Authorization:auth.token,'Content-Type':'application/json'},body:JSON.stringify({fileId:item.id,fileName:item.key}),signal:AbortSignal.timeout(30000)});if(!response.ok)throw new Error('synthetic_cleanup_failed');removed++;}}}catch{result.cleanupFailed=true;process.exitCode=1;}
 result.status=passed?'ok':'failed';result.rolledBack=true;result.syntheticObjectsRemoved=removed;result.uploadedObjects=receipts.length;console.log(JSON.stringify(result));await db.end();
}
