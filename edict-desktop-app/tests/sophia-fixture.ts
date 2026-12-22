import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
import type {SophiaProgress} from '../shared/sophia';
let failUpload=false;
export const documentUploadCalls:string[]=[];
export function failDocumentUploadOnce(){failUpload=true;}
let uploadGate:Promise<void>|null=null;const uploadReleases=new Set<()=>void>();
export function holdNextDocumentUploadFixture(){let release!:()=>void;uploadGate=new Promise<void>(resolve=>{release=()=>{uploadReleases.delete(release);resolve();};});uploadReleases.add(release);return release;}
export const trainingFixtures=new Map<string,any>();
export const instructionFixtures=new Map<string,any>();
export const documentFixtures=new Map<string,any>();
export const folderFixtures=new Map<string,any>(),memoryFixtures=new Map<string,any>();
export const memoryListCalls:{scope:string;after:string|null;search:string}[]=[];
let nextDeletionGate:Promise<void>|null=null;
const deletionReleases=new Set<()=>void>();
export function holdNextDeletionFixture(){let release!:()=>void;nextDeletionGate=new Promise<void>(resolve=>{release=()=>{deletionReleases.delete(release);resolve();};});deletionReleases.add(release);return release;}
async function deletionGate(){const gate=nextDeletionGate;nextDeletionGate=null;if(gate)await gate;}
let nextMemoryRead:Promise<void>|null=null;
const memoryReadReleases=new Set<()=>void>();
export function holdNextMemoryReadFixture(){let release!:()=>void;nextMemoryRead=new Promise<void>(resolve=>{release=()=>{memoryReadReleases.delete(release);resolve();};});memoryReadReleases.add(release);return release;}
let suggestMemory=false;
export function suggestMemoryOnce(){suggestMemory=true;}
export const sophiaFixtures=new Map<string,any>();
export const sophiaHistoryDelivered:{id:string;beforeTurn:number|null}[]=[];
export const sophiaHistoryCalls:{id:string;beforeTurn:number|null}[]=[];
let nextHistoryGate:Promise<void>|null=null;
const historyReleases=new Set<()=>void>();
export function holdNextHistoryFixture(){
 let release!:()=>void;
 nextHistoryGate=new Promise<void>(resolve=>{release=()=>{historyReleases.delete(release);resolve();};});
 historyReleases.add(release);return release;
}
export const sophiaStatusCalls:{requestId:string;wait:boolean;after?:number}[]=[];
export const sophiaProgressFixtures=new Map<string,SophiaProgress>();
export const sophiaCalls:{body:any;authorized:boolean}[]=[];
export let sophiaDelay=0;let failBatch=false;let failReply=false;
const timers=new Set<ReturnType<typeof setTimeout>>();
const backgroundDocumentJobs=new Map<string,()=>void>();
export function completeBackgroundDocumentFixture(requestId:string){backgroundDocumentJobs.get(requestId)?.();}
export function failSophiaReplyOnce(){failReply=true;}
export function failSophiaBatchOnce(){failBatch=true;}
export function resetSophiaFixture(){failUpload=false;documentUploadCalls.length=0;trainingFixtures.clear();instructionFixtures.clear();for(const release of uploadReleases)release();uploadGate=null;documentFixtures.clear();for(const release of memoryReadReleases)release();nextMemoryRead=null;for(const release of deletionReleases)release();nextDeletionGate=null;memoryListCalls.length=0;for(const release of historyReleases)release();nextHistoryGate=null;for(const timer of timers)clearTimeout(timer);timers.clear();sophiaFixtures.clear();folderFixtures.clear();memoryFixtures.clear();suggestMemory=false;sophiaCalls.length=0;sophiaStatusCalls.length=0;sophiaProgressFixtures.clear();sophiaHistoryCalls.length=0;sophiaHistoryDelivered.length=0;sophiaDelay=0;failBatch=false;failReply=false;}
export function delaySophiaFixture(ms:number){sophiaDelay=ms;}
export async function serveSophiaFixture(request:IncomingMessage,response:ServerResponse) {
 if(!request.headers.authorization?.startsWith('Bearer eyJ')){response.writeHead(401).end('{}');return;}
 const url=new URL(request.url!,'http://fixture');
 const parts=url.pathname.split('/');
 const body=async()=>{let raw='';for await(const chunk of request)raw+=chunk;return JSON.parse(raw||'{}');};
 // Instructions for the agents: only the text, delete inactivates.
 if(parts[3]==='instructions'){
  if(!parts[4]){
   if(request.method==='POST'){const input=await body(),updatedAt=new Date().toISOString();instructionFixtures.set(input.id,{id:input.id,notes:input.notes||null,updatedAt});response.writeHead(201).end(JSON.stringify({id:input.id,updatedAt}));return;}
   const items=[...instructionFixtures.values()].map(row=>({id:row.id,notes:row.notes,files:0,updatedAt:row.updatedAt}));
   response.end(JSON.stringify({items,nextOffset:null}));return;
  }
  const row=instructionFixtures.get(parts[4]);
  if(!row){response.writeHead(404).end(JSON.stringify({error:'instruction_not_found'}));return;}
  if(parts[5]==='delete'){instructionFixtures.delete(parts[4]);response.writeHead(204).end();return;}
  if(request.method==='POST'){const input=await body();row.notes=input.notes||null;row.updatedAt=new Date().toISOString();response.end(JSON.stringify({updatedAt:row.updatedAt}));return;}
  response.end(JSON.stringify({id:row.id,notes:row.notes,revision:row.updatedAt}));return;
 }
 if(parts[3]==='trainings'){
  const records=trainingFixtures;
  if(!parts[4]){
   if(request.method==='POST'){
    const input=await body(),updatedAt=new Date().toISOString();
    const fields={understanding:input.content};
    records.set(input.id,{id:input.id,...fields,published:true,updatedAt,revision:updatedAt});
    response.writeHead(201).end(JSON.stringify({id:input.id,updatedAt}));return;
   }
   const search=(url.searchParams.get('search')??'').toLowerCase();
   const offset=Number(url.searchParams.get('offset')??0),state=url.searchParams.get('state');
   const items=[...records.values()].filter(row=>row.understanding.toLowerCase().includes(search)
    &&(!state||(state==='confirmed')===row.published)).map(row=>({id:row.id,preview:row.understanding.slice(0,240),published:row.published,updatedAt:row.updatedAt}));
   response.end(JSON.stringify({items:items.slice(offset,offset+100),nextOffset:items.length>offset+100?offset+100:null}));return;
  }
  if(parts[5]==='delete'&&request.method==='POST'){
   await deletionGate();
   if(failBatch){failBatch=false;response.writeHead(503).end(JSON.stringify({error:'unavailable'}));return;}
   records.delete(parts[4]);response.writeHead(204).end();return;
  }
  const item=records.get(parts[4]);
  if(!item){response.writeHead(404).end('{}');return;}
  const revision=item.revision??=new Date().toISOString();
  if(request.method==='POST'){
   const input=await body();
   if(input.revision!==revision){response.writeHead(409).end(JSON.stringify({error:'knowledge_conflict'}));return;}
   if(input.content!==undefined)item.understanding=input.content;
   item.revision=item.updatedAt=new Date().toISOString();
   response.end(JSON.stringify({updatedAt:item.updatedAt}));return;
  }
  response.end(JSON.stringify(item));return;
 }
 if(url.pathname==='/v1/documents/by-cpf'&&request.method==='POST'){
  const input=await body();
  const files=[...documentFixtures.values()].filter(file=>file.retention==='archive'&&file.cpf===input.cpf)
    .map(({data,cpf,...file})=>file);
  response.end(JSON.stringify({items:files.slice(input.offset??0),nextOffset:null}));return;
 }
 if(url.pathname==='/v1/documents'&&request.method==='POST'){
  if((url.searchParams.get('mode')??'chat')!=='chat'||!url.searchParams.has('conversationId')){response.writeHead(400).end(JSON.stringify({error:'invalid_request'}));return;}
  const gate=uploadGate;uploadGate=null;if(gate)await gate;
  const chunks:Buffer[]=[];for await(const chunk of request)chunks.push(Buffer.from(chunk));const raw=Buffer.concat(chunks),headerEnd=raw.indexOf('\r\n\r\n'),boundary=Buffer.from('\r\n--'+String(request.headers['content-type']).split('boundary=')[1]),end=raw.indexOf(boundary,headerEnd+4);
  const name=/filename="([^"]+)"/.exec(raw.subarray(0,headerEnd).toString())?.[1]??'document.txt',bytes=raw.subarray(headerEnd+4,end);
  documentUploadCalls.push(url.searchParams.get('documentId')!);if(failUpload){failUpload=false;response.writeHead(503).end(JSON.stringify({error:'unavailable'}));return;}
  const item={id:url.searchParams.get('documentId'),name,mimeType:'text/plain',bytes:bytes.length,state:'stored',coverage:'pending',retention:url.searchParams.get('mode')??'chat'};documentFixtures.set(item.id,{...item,data:bytes});response.writeHead(201).end(JSON.stringify(item));return;
 }
 if(url.pathname.startsWith('/v1/documents/')&&url.pathname.endsWith('/prepared')){
  const item=documentFixtures.get(parts[3]);
  if(!item||item.conversationId!==url.searchParams.get('conversationId')||item.requestId!==url.searchParams.get('requestId')){
   response.writeHead(404).end(JSON.stringify({error:'document_not_found'}));return;
  }
  if(request.method!=='GET'){response.writeHead(404).end(JSON.stringify({error:'not_found'}));return;}
  response.setHeader('Content-Type',item.mimeType);
  response.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(item.name));
  response.end(item.data);return;
 }
 if(url.pathname.startsWith('/v1/documents/')&&url.pathname.endsWith('/original')){
  const item=documentFixtures.get(parts[3]);if(!item){response.writeHead(404).end('{}');return;}
  response.setHeader('Content-Type',item.mimeType);response.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(item.name));response.end(item.data);return;
 }
 if(url.pathname==='/v1/sophia/folders'){
  if(request.method==='GET'){const search=url.searchParams.get('search'),offset=Number(url.searchParams.get('offset')??0),items=[...folderFixtures.values()].filter(item=>search===null||item.name.toLowerCase().includes(search.toLowerCase()));response.end(JSON.stringify({items:search===null?items:items.slice(offset,offset+20),nextCursor:null,nextOffset:search!==null&&items.length>offset+20?offset+20:null}));return;}
  const input=await body();const item={...input,updatedAt:new Date().toISOString()};folderFixtures.set(item.id,item);response.end(JSON.stringify(item));return;
 }
 if(parts[3]==='folders'&&['inactivate','delete'].includes(parts[5])){
  await deletionGate();
  if(failBatch){failBatch=false;response.writeHead(503).end(JSON.stringify({error:'unavailable'}));return;}
  if([...sophiaFixtures.values()].some(chat=>chat.folderId===parts[4]&&chat.activeRequestId)){response.writeHead(409).end(JSON.stringify({error:'conversation_busy'}));return;}
  for(const [id,chat] of sophiaFixtures)if(chat.folderId===parts[4]){sophiaFixtures.delete(id);for(const item of memoryFixtures.values())if(item.sourceConversationId===id)item.sourceConversationId=null;}
  folderFixtures.delete(parts[4]);response.writeHead(204).end();return;
 }
 if(parts[3]==='conversations'&&parts[5]==='workspace'){
  const input=await body();let chat=sophiaFixtures.get(parts[4]);if(!chat){chat={id:parts[4],title:'Nova conversa',messages:[],activeRequestId:null,beforeTurn:null,folderId:null,updatedAt:new Date().toISOString()};sophiaFixtures.set(chat.id,chat);}
  if(Object.keys(input).some(key=>key!=='folderId')){response.writeHead(400).end(JSON.stringify({error:'invalid_request'}));return;}
  if('folderId' in input)chat.folderId=input.folderId;chat.updatedAt=new Date().toISOString();response.end(JSON.stringify(chat));return;
 }
 const canSee=(item:any)=>((item.scope??'personal')==='personal'?(!item.ownerId||item.ownerId==='test-profile'):true);
 const memoryValue=(item:any)=>({...item,scope:item.scope??'personal',ownerId:item.ownerId??'test-profile'});
 // Reference files of trainings and instructions: two synthetic files per record, nothing stored.
 if(url.pathname==='/v1/sophia/knowledge-files'&&request.method==='GET'){
  response.end(JSON.stringify([{id:'00000000-0000-4000-8000-00000000f001',name:'Procedimento sintético de atendimento.pdf',mimeType:'application/pdf',byteSize:1200,state:'ready',createdAt:new Date().toISOString()},
   {id:'00000000-0000-4000-8000-00000000f002',name:'Modelo sintético.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',byteSize:800,state:'reading',createdAt:new Date().toISOString()}]));return;
 }
 if(url.pathname==='/v1/sophia/memories'){
  if(request.method==='GET'){
   const scope=url.searchParams.get('scope')??'personal',search=url.searchParams.get('search')??'',after=url.searchParams.get('after'),state=url.searchParams.get('state');
   memoryListCalls.push({scope,search,after});
   const available=[...memoryFixtures.values()].map(memoryValue).filter(item=>item.status==='active'&&canSee(item)&&item.scope===scope&&item.content.toLowerCase().includes(search.toLowerCase())&&(!state||(state==='confirmed')===item.confirmed)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id));
   const offset=after?available.findIndex(item=>item.id===after)+1:0,rows=available.slice(offset,offset+100);
   response.end(JSON.stringify({items:rows.map(item=>({...item,content:item.content.slice(0,240),truncated:item.content.length>240})),nextCursor:available.length>offset+100?rows.at(-1).id:null}));return;
  }
  const input=await body(),previous=memoryFixtures.get(input.id),scope=input.scope??'personal';
  if(previous&&previous.content!==input.previousContent&&previous.content!==input.content){response.writeHead(409).end(JSON.stringify({error:'memory_conflict'}));return;}
  const item={...previous,...input,ownerId:previous?.ownerId??'test-profile',scope,status:'active',confirmed:true,sourceConversationId:previous?.sourceConversationId??input.sourceConversationId??null,updatedAt:new Date().toISOString()};memoryFixtures.set(item.id,item);response.end(JSON.stringify(item));return;
 }
 if(parts[3]==='memories'&&request.method==='GET'){
  const gate=nextMemoryRead;nextMemoryRead=null;if(gate)await gate;
  const item=memoryFixtures.get(parts[4]);if(!item||!canSee(item)||item.status!=='active'){response.writeHead(404).end(JSON.stringify({error:'memory_not_found'}));return;}
  response.end(JSON.stringify(memoryValue(item)));return;
 }
 if(parts[3]==='memories'&&parts[5]==='state'){
  const input=await body(),item=memoryFixtures.get(parts[4]);if(!item||!canSee(item)){response.writeHead(404).end(JSON.stringify({error:'memory_not_found'}));return;}
  if(input.action==='confirm')item.confirmed=true;else {await deletionGate();item.status='inactive';}response.end(JSON.stringify(memoryValue(item)));return;
 }
 if(['/v1/sophia/conversations/inactivate','/v1/sophia/conversations/delete'].includes(url.pathname)&&request.method==='POST'){
  let raw='';for await(const chunk of request)raw+=chunk;const {conversationIds}=JSON.parse(raw);
  if(failBatch){failBatch=false;response.writeHead(503).end(JSON.stringify({error:'unavailable'}));return;}
  if(!Array.isArray(conversationIds)||conversationIds.some(id=>!sophiaFixtures.has(id)||sophiaFixtures.get(id).activeRequestId)){response.writeHead(409).end(JSON.stringify({error:'conversation_busy'}));return;}
  for(const id of conversationIds){sophiaFixtures.delete(id);for(const item of memoryFixtures.values())if(item.sourceConversationId===id)item.sourceConversationId=null;}response.writeHead(204).end();return;
 }
 if(url.pathname==='/v1/sophia/conversations'){
  response.end(JSON.stringify({items:[...sophiaFixtures.values()].map(({id,title,updatedAt,folderId})=>({id,title,updatedAt,folderId:folderId??null})),nextCursor:null}));return;
 }
 if(url.pathname==='/v1/sophia/document-tasks'){
  const items=[...sophiaFixtures.values()].flatMap(chat=>chat.messages.flatMap((message:any)=>{
   if(message.role!=='user'||!message.backgroundProcessing)return [];
   const answer=chat.messages.find((item:any)=>item.role==='assistant'&&item.requestId===message.requestId);
   const progress=sophiaProgressFixtures.get(message.requestId);
   return [{kind:'document_processing',requestId:message.requestId,conversationId:chat.id,name:message.documents[0].name,fileCount:message.documents.length,
    createdAt:message.createdAt,finishedAt:answer?.createdAt??null,status:answer?'completed':progress?'active':'waiting',progress}];
  }));
  response.end(JSON.stringify({items}));return;
 }
 if(url.pathname==='/v1/sophia/runs'&&request.method==='POST'){
  let raw='';for await(const chunk of request)raw+=chunk;
  const input=JSON.parse(raw);sophiaCalls.push({body:input,authorized:true});
  let chat=sophiaFixtures.get(input.conversationId);
  if(!chat){chat={id:input.conversationId,title:(input.message||documentFixtures.get(input.documentIds?.[0])?.name||'Documento').replace(/\s+/g,' ').slice(0,120),updatedAt:new Date().toISOString(),messages:[],activeRequestId:null,beforeTurn:null};sophiaFixtures.set(chat.id,chat);}
  const old=chat.messages.find((message:any)=>message.requestId===input.requestId&&message.role==='assistant');
  if(old){response.end(JSON.stringify({requestId:input.requestId,status:'completed',result:{text:old.text,reply:old.reply}}));return;}
  if(!chat.messages.length)chat.title=(input.message||documentFixtures.get(input.documentIds?.[0])?.name||'Documento').replace(/\s+/g,' ').slice(0,120);
  const turn=chat.messages.filter((item:any)=>item.role==='user').length+1;
  chat.messages.push({id:randomUUID(),requestId:input.requestId,turn,role:'user',text:input.message,documents:input.documentIds?.map((id:string)=>{const {data,...item}=documentFixtures.get(id);return item;}),createdAt:new Date().toISOString(),reply:null});
  chat.activeRequestId=input.requestId;
  const complete=()=>{
   let text='Resposta de integração da interface.';
   const reply={version:1,conversationId:chat.id,requestId:input.requestId,kind:failReply?'error':'reply',text,sources:[],handoff:null};
   if(suggestMemory){suggestMemory=false;const item={id:randomUUID(),content:'Prefiro respostas diretas.',sourceConversationId:chat.id,status:'active',confirmed:false,updatedAt:new Date().toISOString()};memoryFixtures.set(item.id,item);(reply as any).memorySuggestions=[{id:item.id,content:item.content}];}
   if(input.purpose==='training'||/aprenda este procedimento/i.test(input.message)){
    chat.pendingTeaching={id:input.requestId,title:'Conferência documental',understanding:'Conferir identificação e comprovante.',questions:[],published:true};
   }
   if(chat.pendingTeaching&&/só é necessário quando houver/i.test(input.message)){
    chat.pendingTeaching.understanding='Conferir identificação. Conferir comprovante, se houver.';
   }
   if(chat.pendingTeaching){
    const training=chat.pendingTeaching;
    if(input.message==='Pode sim.'){
     training.updatedAt=new Date().toISOString();trainingFixtures.set(training.id,training);chat.pendingTeaching=null;
     text='Salvei o treinamento para o escritório.';
    }else text=['Preparei o treinamento. Ficou assim.',training.title,training.understanding,'Posso salvar para o escritório?'].join('\n\n');
    reply.text=text;
   }
   if(input.message==='Prepare os documentos do cliente. CPF 000.000.000-00.'){
    const files=['CNH','Certidão'].map((type,index)=>({id:randomUUID(),name:'000.000.000-00 - '+type+'.pdf',sourcePages:[index+1],saved:false}));
    for(const prepared of files)documentFixtures.set(prepared.id,{...prepared,prepared,conversationId:chat.id,requestId:input.requestId,
      mimeType:'application/pdf',data:Buffer.from('%PDF-fixture')});
    (reply as any).preparedDocuments=files;
    text='Separei dois PDFs. Ainda não dá para salvar os arquivos na ficha do cliente por aqui.';reply.text=text;
   }
   if(input.message==='Traga a CNH do CPF 000.000.000-00.'){
    const files=[...documentFixtures.values()].filter(file=>file.retention==='archive'&&file.cpf==='00000000000')
      .map(({data,cpf,...file})=>file);
    (reply as any).retrievedDocuments=files;
    text='Encontrei a CNH para esse CPF.';reply.text=text;
   }
   if(input.message==='Pode enviar.'){
    text='Os PDFs estão prontos. Ainda não dá para salvá-los na ficha do cliente por aqui.';reply.text=text;
   }
   failReply=false;
   chat.messages.push({id:randomUUID(),requestId:input.requestId,turn,role:'assistant',text,createdAt:new Date().toISOString(),reply});
   chat.activeRequestId=null;return {requestId:input.requestId,status:'completed',result:{text,reply}};
  };
  if(input.documentIds?.some((id:string)=>/^fila(?:-2)?\.pdf$/.test(documentFixtures.get(id)?.name??''))){
   chat.messages.at(-1).backgroundProcessing=true;
   backgroundDocumentJobs.set(input.requestId,()=>{backgroundDocumentJobs.delete(input.requestId);complete();});
   response.writeHead(202).end(JSON.stringify({requestId:input.requestId,status:'waiting',background:true}));return;
  }
  if(sophiaDelay){
   const timer=setTimeout(()=>{timers.delete(timer);complete();},sophiaDelay);timers.add(timer);
   response.writeHead(202).end(JSON.stringify({requestId:input.requestId,status:'waiting'}));return;
  }
  response.end(JSON.stringify(complete()));return;
 }
 if(parts[3]==='conversations'){
  const chat=sophiaFixtures.get(parts[4]);
  if(!chat){response.writeHead(404).end('{}');return;}
  if(parts[5]==='record-changes'&&request.method==='POST'){
   const input=await body();
   const change=chat.messages.find((message:any)=>message.role==='assistant'&&message.requestId===parts[6])?.reply?.recordChange;
   if(!change){response.writeHead(404).end(JSON.stringify({error:'record_proposal_not_found'}));return;}
   if(change.state==='pending'&&input.decision==='apply'&&change.operation==='delete'&&!change.items){
    response.writeHead(409).end(JSON.stringify({error:'record_in_use'}));return;
   }
   // Batches: taken-out items are skipped; an item titled "Recusado" fails as the database would refuse it.
   if(change.state==='pending'&&input.decision==='apply'&&change.items)for(const item of change.items){
    if(item.blocked)continue;
    if(input.skip?.includes(item.key))Object.assign(item,{result:'skipped',error:null});
    else if(item.title.startsWith('Recusado'))Object.assign(item,{result:'failed',error:'Já é cliente: o cadastro completo está na página Clientes.'});
    else Object.assign(item,{result:'applied',error:null});
   }
   if(change.state==='pending')change.state=input.decision==='apply'?'applied':'discarded';
   response.end(JSON.stringify({change}));return;
  }
  if(['inactivate','delete'].includes(parts[5])){await deletionGate();if(failBatch){failBatch=false;response.writeHead(503).end(JSON.stringify({error:'unavailable'}));return;}sophiaFixtures.delete(chat.id);for(const item of memoryFixtures.values())if(item.sourceConversationId===chat.id)item.sourceConversationId=null;response.writeHead(204).end();return;}
  const before=url.searchParams.has('beforeTurn')?Number(url.searchParams.get('beforeTurn')):null;
  sophiaHistoryCalls.push({id:chat.id,beforeTurn:before});
  const available=chat.messages.filter((item:any)=>before===null||item.turn<before);
  const messages=available.slice(-20);
  if(available.length>messages.length&&messages[0]?.role==='assistant')messages.shift();
  const beforeTurn=available.length>messages.length?messages[0].turn:null;
  const gate=nextHistoryGate;nextHistoryGate=null;
  if(gate)await gate;
  sophiaHistoryDelivered.push({id:chat.id,beforeTurn:before});
  response.end(JSON.stringify({...chat,messages,beforeTurn,memoryStates:[...memoryFixtures.values()].filter(item=>item.sourceConversationId===chat.id).map(({id,status,confirmed})=>({id,status,confirmed}))}));return;
 }
 if(parts[3]==='runs'){
  const chat=sophiaFixtures.get(url.searchParams.get('conversationId')!);
  const wait=url.searchParams.get('wait')==='true',cursor=url.searchParams.get('after'),after=cursor===null?undefined:Number(cursor);
  sophiaStatusCalls.push({requestId:parts[4],wait,after});
  const deadline=Date.now()+8000;
  const sequence=after??sophiaProgressFixtures.get(parts[4])?.sequence??0;
  while(wait&&chat?.activeRequestId===parts[4]&&!response.destroyed&&Date.now()<deadline&&(sophiaProgressFixtures.get(parts[4])?.sequence??0)<=sequence){
   await new Promise(resolve=>setTimeout(resolve,25));
  }
  if(response.destroyed)return;
  const answer=chat?.messages.find((item:any)=>item.requestId===parts[4]&&item.role==='assistant');
  response.end(JSON.stringify(answer?{requestId:parts[4],status:'completed',result:{text:answer.text,reply:answer.reply}}:backgroundDocumentJobs.has(parts[4])?{requestId:parts[4],status:'active',background:true}:{requestId:parts[4],status:'active',progress:sophiaProgressFixtures.get(parts[4])}));return;
 }
 response.writeHead(404).end('{}');
}
