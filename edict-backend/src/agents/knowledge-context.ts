import {z} from 'zod';
import type {SourceReference} from './sophia-contract.js';
import type {AgentTool} from './subagent.js';

export const guidanceSchema=z.object({
 kind:z.enum(['skill','training']),
 title:z.string().trim().min(1).max(120),
}).strict();

type Guidance=z.infer<typeof guidanceSchema>;
export type PublishedGuidance=Guidance&(
 {status:'unavailable';sources:[]}|
 {status:'available';content:string;revision?:string;offset:number;nextOffset:number|null;sources:SourceReference[]}
);
const searchResult=z.object({items:z.array(z.object({id:z.uuid(),name:z.string().optional(),title:z.string().optional()})),complete:z.boolean()});
const excerptLimit=4000;
const normalizeTitle=(title:string)=>title.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim();

/** Resolves a named published record through the existing readers, within the caller's scope. */
export async function loadPublishedGuidance(request:Guidance,tools:readonly AgentTool[],signal:AbortSignal,userMessage:string):Promise<PublishedGuidance>{
 const unavailable=():PublishedGuidance=>({...request,status:'unavailable',sources:[]});
 signal.throwIfAborted();
 const title=normalizeTitle(request.title);
 if(!title||!normalizeTitle(userMessage).includes(title))return unavailable();
 try{
  const search=tools.find(tool=>tool.id==='find_'+request.kind);
  const read=tools.find(tool=>tool.id==='read_'+request.kind);
  if(!search||!read)return unavailable();
  const found=searchResult.parse(JSON.parse((await search.run(request.title)).text));
  if(!found.complete)return unavailable();
  const matches=found.items.filter(item=>normalizeTitle(item.title??item.name??'')===title);
  if(matches.length!==1)return unavailable();
  signal.throwIfAborted();
  const id=matches[0]!.id,record=await read.run({id,offset:0});
  const source=record.sources.find(item=>item.id===request.kind+':'+id);
  const {content,totalCharacters,revision}=z.object({
   content:z.string().min(1),totalCharacters:z.number().int().nonnegative(),revision:z.string().optional(),
  }).parse(JSON.parse(record.text));
  if(!source||normalizeTitle(source.label)!==title)return unavailable();
  const text=content.slice(0,excerptLimit);
  return {kind:request.kind,title:source.label,status:'available',revision,content:text,offset:0,
   nextOffset:text.length<totalCharacters?text.length:null,sources:[source]};
 }catch{
  signal.throwIfAborted();
  return unavailable();
 }
}
