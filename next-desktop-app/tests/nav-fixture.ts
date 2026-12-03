import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
export const navFixtures=new Map<string,any>();
export const navCalls:{body:any;authorized:boolean}[]=[];
export let navDelay=0;let failBatch=false;let failReply=false;
const timers=new Set<ReturnType<typeof setTimeout>>();
export function failNavReplyOnce(){failReply=true;}
export function failNavBatchOnce(){failBatch=true;}
export function resetNavFixture(){for(const timer of timers)clearTimeout(timer);timers.clear();navFixtures.clear();navCalls.length=0;navDelay=0;failBatch=false;failReply=false;}
export function delayNavFixture(ms:number){navDelay=ms;}
export async function serveNavFixture(request:IncomingMessage,response:ServerResponse) {
 if(!request.headers.authorization?.startsWith('Bearer eyJ')){response.writeHead(401).end('{}');return;}
 const url=new URL(request.url!,'http://fixture');
 const parts=url.pathname.split('/');
 if(url.pathname==='/v1/nav/conversations/inactivate'&&request.method==='POST'){
  let raw='';for await(const chunk of request)raw+=chunk;const {conversationIds}=JSON.parse(raw);
  if(failBatch){failBatch=false;response.writeHead(503).end(JSON.stringify({error:'unavailable'}));return;}
  if(!Array.isArray(conversationIds)||conversationIds.some(id=>!navFixtures.has(id)||navFixtures.get(id).activeRequestId)){response.writeHead(409).end(JSON.stringify({error:'conversation_busy'}));return;}
  for(const id of conversationIds)navFixtures.delete(id);response.writeHead(204).end();return;
 }
 if(url.pathname==='/v1/nav/conversations'){
  response.end(JSON.stringify({items:[...navFixtures.values()].map(({id,title,updatedAt})=>({id,title,updatedAt})),nextCursor:null}));return;
 }
 if(url.pathname==='/v1/nav/runs'&&request.method==='POST'){
  let raw='';for await(const chunk of request)raw+=chunk;
  const input=JSON.parse(raw);navCalls.push({body:input,authorized:true});
  let chat=navFixtures.get(input.conversationId);
  if(!chat){chat={id:input.conversationId,title:input.message.replace(/\s+/g,' ').slice(0,120),updatedAt:new Date().toISOString(),messages:[],activeRequestId:null,beforeTurn:null};navFixtures.set(chat.id,chat);}
  const old=chat.messages.find((message:any)=>message.requestId===input.requestId&&message.role==='assistant');
  if(old){response.end(JSON.stringify({requestId:input.requestId,status:'completed',result:{text:old.text,reply:old.reply}}));return;}
  const turn=chat.messages.filter((item:any)=>item.role==='user').length+1;
  chat.messages.push({id:randomUUID(),requestId:input.requestId,turn,role:'user',text:input.message,createdAt:new Date().toISOString(),reply:null});
  chat.activeRequestId=input.requestId;
  const complete=()=>{
   const text='Resposta de integração da interface.';
   const reply={version:1,conversationId:chat.id,requestId:input.requestId,kind:failReply?'error':'reply',text,sources:[],handoff:null};
   failReply=false;
   chat.messages.push({id:randomUUID(),requestId:input.requestId,turn,role:'assistant',text,createdAt:new Date().toISOString(),reply});
   chat.activeRequestId=null;return {requestId:input.requestId,status:'completed',result:{text,reply}};
  };
  if(navDelay){
   const timer=setTimeout(()=>{timers.delete(timer);complete();},navDelay);timers.add(timer);
   response.writeHead(202).end(JSON.stringify({requestId:input.requestId,status:'waiting'}));return;
  }
  response.end(JSON.stringify(complete()));return;
 }
 if(parts[3]==='conversations'){
  const chat=navFixtures.get(parts[4]);
  if(!chat){response.writeHead(404).end('{}');return;}
  if(parts[5]==='inactivate'){navFixtures.delete(chat.id);response.writeHead(204).end();return;}
  response.end(JSON.stringify(chat));return;
 }
 if(parts[3]==='runs'){
  const chat=navFixtures.get(url.searchParams.get('conversationId')!);
  const answer=chat?.messages.find((item:any)=>item.requestId===parts[4]&&item.role==='assistant');
  response.end(JSON.stringify(answer?{requestId:parts[4],status:'completed',result:{text:answer.text,reply:answer.reply}}:{requestId:parts[4],status:'active'}));return;
 }
 response.writeHead(404).end('{}');
}
