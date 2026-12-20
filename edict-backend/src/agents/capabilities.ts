import type {AgentTool} from './agent.js';
import type {Specialist} from './sophia-contract.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {Workspace} from '../workspace.js';
import {ServiceError} from '../errors.js';
import {z} from 'zod';
export class CommonCapabilities {
 readonly tools:readonly AgentTool[];
 constructor(readonly scope:AgentExecutionScope,tools:readonly AgentTool[]){
  const ids=new Set<string>();for(const tool of tools){if(ids.has(tool.id)||tool.effect==='write')throw new ServiceError('invalid_capability_catalog');ids.add(tool.id);}
  this.tools=Object.freeze(tools.map(tool=>({...tool,effect:'read' as const})));
 }
 catalog(){return this.tools.map(({id,description})=>({id,description,effect:'read' as const}));}
 forSophia():Specialist[]{return this.tools.map(tool=>({id:tool.id,kind:'tool' as const,description:tool.description,requestSchema:tool.requestSchema,run:async(request:string)=>{this.scope.signal.throwIfAborted();await this.scope.authorize();const result=await tool.run(request);return {...result,specialistId:tool.id};}}));}
}
export function documentCapabilities(specialists:readonly Specialist[]):AgentTool[]{
 return specialists.map(tool=>({id:tool.id,description:tool.description,requestSchema:tool.requestSchema,effect:'read',
  async run(request:unknown){
   const result=await tool.run(typeof request==='string'?request:JSON.stringify(request));
   return {text:result.text,sources:result.sources,usage:result.usage};
  },
 }));
}
/** For the Sophia, the person's memories and the office's; for the other agents (officeOnly), only the office's. */
export function memoryCapabilities(workspace:Pick<Workspace,'memories'|'getMemory'>,scope:AgentExecutionScope,initialIds:readonly string[]=[],officeOnly=false):AgentTool[]{
 const known=new Set(initialIds),actor=scope.actor;
 return [{id:officeOnly?'office_memory':'personal_memory',effect:'read',description:officeOnly?'Pesquisar a memória do escritório: regras confirmadas que valem para todos. Retorna até vinte prévias; refine a pesquisa ou leia pelo id.':'Pesquisar memórias pessoais confirmadas do solicitante e memórias publicadas do escritório. Retorna até vinte prévias; refine a pesquisa ou leia pelo id.',run:async(query:string)=>{
  const page=await workspace.memories(actor,undefined,query,true,officeOnly?'organization':undefined),records=page.items.filter(item=>item.confirmed&&(!officeOnly||item.scope==='organization')).slice(0,20);let size=0;
  const items=records.map(item=>({id:item.id,scope:item.scope??'personal',content:item.content.slice(0,280),truncated:item.truncated||item.content.length>280})).filter(item=>(size+=item.content.length)<=6000);
  for(const item of items)known.add(item.id);return {text:JSON.stringify({items,complete:!page.nextCursor&&items.length===page.items.length}),sources:items.length?items.map(item=>({id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'})):[{id:'memory:catalog',label:'Pesquisa de memórias autorizadas'}]};
 }},{id:'memory_read',effect:'read',description:'Ler memória confirmada em partes de até 6000 caracteres. JSON {id,offset}; use um id recebido neste turno e respeite nextOffset.',run:async(request:string)=>{
  let input:unknown;try{input=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}const parsed=z.object({id:z.uuid(),offset:z.number().int().min(0).max(32000)}).strict().safeParse(input);
  if(!parsed.success)throw new ServiceError('invalid_request',400);if(!known.has(parsed.data.id))throw new ServiceError('invalid_model_reference',502);
  const item=await workspace.getMemory(actor,parsed.data.id,true),offset=parsed.data.offset;if(officeOnly&&item.scope!=='organization')throw new ServiceError('memory_not_found',404);if(offset>item.content.length)throw new ServiceError('invalid_request',400);
  return {text:JSON.stringify({id:item.id,scope:item.scope,content:item.content.slice(offset,offset+6000),offset,nextOffset:offset+6000<item.content.length?offset+6000:null,totalCharacters:item.content.length}),sources:[{id:'memory:'+item.id,label:item.scope==='organization'?'Memória do escritório':'Memória pessoal confirmada'}]};
 }}];
}
