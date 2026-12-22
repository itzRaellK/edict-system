import {useCallback,useEffect,useRef,useState} from 'react';
import {KNOWLEDGE_EXTENSIONS,KNOWLEDGE_MAX_BYTES,KNOWLEDGE_MAX_FILES,type KnowledgeFile,type KnowledgeTarget} from '../../../shared/knowledge-files';
import type {AttachmentItem} from '../attachments/AttachmentPanel';
import {toast} from '../toast';

type Item=AttachmentItem&{file?:File};
export const KNOWLEDGE_ACCEPT='.pdf,.docx';
export const KNOWLEDGE_HINT='PDF ou DOCX, até 10 MB por arquivo.';

const refusal=(code:string,name:string)=>code==='document_type_not_supported'?`Não aceito o arquivo "${name}". Envie PDF ou DOCX.`
 :code==='document_too_large'?`O arquivo "${name}" passa de 10 MB.`
 :code==='knowledge_files_limit'?'Cada registro aceita até 10 arquivos.'
 :code==='invalid_document'?`Não consegui abrir o arquivo "${name}". Ele pode estar corrompido.`
 :code==='update_required'?'Reabra o Edict para carregar a atualização.'
 :`Não consegui enviar o arquivo "${name}".`;
const fromServer=(file:KnowledgeFile):Item=>({id:file.id,name:file.name,state:file.state});
/** Refusals known before sending: type and size. */
function accepted(file:File){
 const extension=file.name.toLowerCase().split('.').at(-1)??'';
 if(!(KNOWLEDGE_EXTENSIONS as readonly string[]).includes(extension)){toast.error(refusal('document_type_not_supported',file.name));return false;}
 if(file.size>KNOWLEDGE_MAX_BYTES){toast.error(refusal('document_too_large',file.name));return false;}
 return true;
}

/**
 * Attachments of the memory or training open in the modal. A record that exists sends, replaces and removes each file
 * right away; a new one keeps the files in the window until it is saved (flush). Read state is refreshed while reading.
 */
export function useKnowledgeFiles(target:KnowledgeTarget|null,fresh:boolean){
 const bridge=window.edict?.knowledgeFiles;
 const [items,setItems]=useState<Item[]>([]);
 const generation=useRef(0),key=target?('memoryId' in target?target.memoryId:target.trainingId):null;
 const list=useCallback(async(current:number)=>{
  if(!bridge||!target||fresh)return;
  const result=await bridge.list({target}).catch(()=>null);
  if(current!==generation.current)return;
  if(result?.ok)setItems(previous=>[...result.data.map(fromServer),...previous.filter(item=>item.state==='sending')]);
  else toast.error(result?.code==='update_required'?refusal('update_required',''):'Não consegui carregar os anexos.');
 },[bridge,key,fresh]);
 useEffect(()=>{const current=++generation.current;setItems([]);void list(current);return()=>{generation.current++;};},[key,fresh]);
 const reading=items.some(item=>item.state==='reading');
 useEffect(()=>{
  if(!reading)return;
  const current=generation.current,timer=window.setInterval(()=>void list(current),5000);
  return()=>window.clearInterval(timer);
 },[reading,list]);
 async function send(file:File,replaces?:string){
  if(!bridge||!target)return null;
  const result=await bridge.upload({target,documentId:crypto.randomUUID(),file,...(replaces?{replaces}:{})}).catch(()=>null);
  if(!result?.ok){toast.error(refusal(result?.code??'unavailable',file.name));return null;}
  return fromServer(result.data);
 }
 function add(files:File[]){
  const room=KNOWLEDGE_MAX_FILES-items.length,valid=files.filter(accepted);
  if(valid.length>room)toast.error(refusal('knowledge_files_limit',''));
  const chosen=valid.slice(0,Math.max(room,0));
  if(!chosen.length)return;
  if(fresh||!target){setItems(previous=>[...previous,...chosen.map(file=>({id:crypto.randomUUID(),name:file.name,state:'pending' as const,file}))]);return;}
  const current=generation.current;
  for(const file of chosen){
   const temporary=crypto.randomUUID();
   setItems(previous=>[...previous,{id:temporary,name:file.name,state:'sending'}]);
   void send(file).then(saved=>{if(current!==generation.current)return;setItems(previous=>saved?previous.map(item=>item.id===temporary?saved:item):previous.filter(item=>item.id!==temporary));});
  }
 }
 function replace(id:string,file:File){
  if(!accepted(file))return;
  const before=items.find(item=>item.id===id);if(!before)return;
  if(before.state==='pending'){setItems(previous=>previous.map(item=>item.id===id?{...item,name:file.name,file}:item));return;}
  const current=generation.current;
  setItems(previous=>previous.map(item=>item.id===id?{...item,name:file.name,state:'sending'}:item));
  void send(file,id).then(saved=>{if(current!==generation.current)return;setItems(previous=>previous.map(item=>item.id===id?saved??before:item));});
 }
 function remove(id:string){
  const before=items.find(item=>item.id===id);if(!before)return;
  if(before.state==='pending'||!bridge||!target){setItems(previous=>previous.filter(item=>item.id!==id));return;}
  const current=generation.current;
  setItems(previous=>previous.map(item=>item.id===id?{...item,state:'sending'}:item));
  void bridge.remove({target,documentId:id}).catch(()=>null).then(result=>{
   if(current!==generation.current)return;
   if(result?.ok)setItems(previous=>previous.filter(item=>item.id!==id));
   else{toast.error(`Não consegui remover o arquivo "${before.name}".`);setItems(previous=>previous.map(item=>item.id===id?before:item));}
  });
 }
 /** After a new record is saved: sends the files kept in the window, one at a time. */
 async function flush(saved:KnowledgeTarget){
  const pending=items.filter(item=>item.state==='pending'&&item.file);
  if(!bridge||!pending.length)return;
  for(const item of pending){
   const result=await bridge.upload({target:saved,documentId:crypto.randomUUID(),file:item.file!}).catch(()=>null);
   if(!result?.ok)toast.error(refusal(result?.code??'unavailable',item.name));
  }
 }
 const busy=items.some(item=>item.state==='sending');
 return {items:items as readonly AttachmentItem[],add,replace,remove,flush,busy};
}
