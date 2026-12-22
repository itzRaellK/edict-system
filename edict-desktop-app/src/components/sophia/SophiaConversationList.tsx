import {useEffect,useRef,useState,type Dispatch,type ReactNode} from 'react';
import type {SophiaAction,SophiaConversation,SophiaFolder,SophiaSession} from '../../../shared/sophia-workspace';
import {Icon} from '../Icon';
import {Button} from '../../design-system/primitives';
import {FolderDeleteModal} from './FolderDeleteModal';
import {toast} from '../toast';
import {FolderCreateModal} from './FolderCreateModal';
import {ConversationActionModal,type ConversationAction} from './ConversationActionModal';
import { Skeleton, SkeletonGroup } from '../Skeleton';

/** Widths of the conversation titles while the list loads (six rows, like the shortest list on screen). */
const loadingTitles=['78%','62%','86%','54%','70%','48%'];

export function SophiaConversationList({deletingChats,deletingFolders,session,dispatch,onNewConversation,onClose,modal,onSelectConversation,active,navigationControl,deleteFolder,saveFolder,moveConversation,onMemories,moreFolders,loadFolderOptions,loading=false}:{
 /** Until the first list answers: shapes of the titles in place of the provisional conversation. */
 loading?:boolean;
 deletingChats:ReadonlySet<string>;deletingFolders:ReadonlySet<string>;loadFolderOptions(search:string,offset:number):Promise<{options:{value:string;label:string}[];nextOffset:number|null}>;saveFolder(id:string,name:string):Promise<string|null>;moveConversation(id:string,folderId:string|null):Promise<string|null>;onMemories():void;moreFolders?:ReactNode;deleteFolder(id:string):Promise<string|null>;navigationControl?:ReactNode;active:boolean;onSelectConversation():void;modal:boolean;session:SophiaSession;dispatch:Dispatch<SophiaAction>;onNewConversation():void;onClose():void;
}){
 const folderDraftId=useRef(crypto.randomUUID());
 const panel=useRef<HTMLElement>(null),createButton=useRef<HTMLButtonElement>(null);
 const [folderSaving,setFolderSaving]=useState(false),[moving,setMoving]=useState(false);
 const [creatingFolder,setCreatingFolder]=useState(false),[name,setName]=useState('');
 const [action,setAction]=useState<ConversationAction|null>(null),[folderId,setFolderId]=useState<string|null>(null);
 const actionOrigin=useRef<string|null>(null);
 const [deletingFolder,setDeletingFolder]=useState<SophiaFolder|null>(null),[deletingFolderBusy,setDeletingFolderBusy]=useState(false);
 const folderBusy=!!deletingFolder&&chatsInFolder(deletingFolder.id).some(chat=>chat.pending);
 function chatsInFolder(id:string){return session.conversations.filter(chat=>chat.folderId===id&&chat.status==='active');}
 async function confirmFolderDelete(){if(!deletingFolder||deletingFolderBusy||folderBusy)return;const target=deletingFolder;setDeletingFolder(null);setDeletingFolderBusy(true);try{const error=await deleteFolder(target.id);if(error){toast.error(error);setDeletingFolder(target);}}catch{toast.error('Não foi possível excluir a pasta. Tente novamente.');setDeletingFolder(target);}finally{setDeletingFolderBusy(false);}}
 useEffect(()=>{if(modal&&active)panel.current?.querySelector<HTMLButtonElement>('button')?.focus();},[modal,active]);
 const chats=session.conversations.filter(chat=>chat.status==='active');
 function closeFolderForm(){folderDraftId.current=crypto.randomUUID();setCreatingFolder(false);setName('');}
 async function createFolder(){
  const trimmed=name.trim();
  if(folderSaving||!trimmed)return;
  if(session.folders.some(folder=>folder.name.toLocaleLowerCase('pt-BR')===trimmed.toLocaleLowerCase('pt-BR'))){
   toast.error('Já existe uma pasta com esse nome.');return;
  }
  setFolderSaving(true);
  try{
   const error=await saveFolder(folderDraftId.current,trimmed);
   if(error)toast.error(error);else closeFolderForm();
  }catch{toast.error('Não foi possível salvar a pasta.');}
  finally{setFolderSaving(false);}
 }
 function openAction(chat:SophiaConversation,mode:ConversationAction['mode'],origin:string){
  actionOrigin.current=origin;setFolderId(chat.folderId);setAction({chat,mode});
 }
 async function move(){
  if(!action||moving||folderId===action.chat.folderId)return;
  setMoving(true);
  try{
   const error=await moveConversation(action.chat.id,folderId);
   if(error)toast.error(error);else setAction(null);
  }catch{toast.error('Não foi possível mover a conversa.');}
  finally{setMoving(false);}
 }
 function deleteConversation(){
  if(!action||action.chat.pending)return;
  dispatch({type:'inactivate',id:action.chat.id,fallbackId:crypto.randomUUID()});
  setAction(null);
 }
 function returnToConversation(){const origin=actionOrigin.current?document.getElementById(actionOrigin.current):null;return origin?.getClientRects().length&&!origin.closest('[inert],[hidden]')?origin:createButton.current;}
 const selectedFolder=session.folders.find(folder=>folder.id===folderId);
 function conversation(chat:SophiaConversation){
  const busy=deletingChats.has(chat.id);
  return <li key={chat.id} className={`sophia-conversation-item ${chat.id===session.activeId?'is-selected':''}`}>
   <div className="sophia-conversation-row" aria-busy={busy}>
    <Button variant="bare" className="sophia-conversation-link" disabled={busy} tooltip={chat.title}
      aria-current={chat.id===session.activeId?'true':undefined} onClick={()=>{dispatch({type:'activate',id:chat.id});setAction(null);onSelectConversation();}}>
      <span>{busy?'Excluindo…':chat.title}</span>{busy&&<Icon name="refresh" className="sophia-deleting-spinner"/>}
    </Button>
    <div className="sophia-row-actions" inert={busy} hidden={busy}>
     <Button iconOnly id={`chat-menu-${chat.id}`} size="xs" label={`Opções de ${chat.title}`} icon="more" aria-haspopup="dialog" onClick={()=>openAction(chat,'organize',`chat-menu-${chat.id}`)}/>
     <Button iconOnly id={`chat-delete-${chat.id}`} size="xs" variant="danger-hover" label={`Excluir ${chat.title}`} icon="trash" aria-haspopup="dialog" disabled={!!chat.pending} onClick={()=>openAction(chat,'delete',`chat-delete-${chat.id}`)}/>
    </div>
   </div>
  </li>;
 }
 return <>
  <aside ref={panel} className="sophia-conversations" role={modal&&active?'dialog':undefined} aria-modal={(modal&&active)||undefined} aria-label="Conversas com a Sophia" onKeyDown={event=>{
   if(event.key==='Escape'&&!creatingFolder&&!action&&!deletingFolder){event.stopPropagation();onClose();}
   if(modal&&event.key==='Tab'){
    const controls=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input')).filter(element=>element.getClientRects().length>0&&!element.closest('[inert],[hidden]')),first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
   }
  }}>
   <div className="sophia-list-heading">{navigationControl}<h2>Conversas</h2><Button iconOnly size="xs" label="Memórias da Sophia" icon="spark" onClick={onMemories}/></div>
   <Button variant="text" className="sophia-text-action sophia-new-conversation" label="Criar nova conversa" icon="plus" text="Nova conversa" onClick={onNewConversation}/>
   <div className="sophia-list-scroll">
    <div className="sophia-folder-heading"><h3>Pastas</h3><Button iconOnly ref={createButton} size="xs" label="Criar pasta" icon="folder-plus" aria-expanded={creatingFolder} onClick={()=>setCreatingFolder(true)}/></div>
    {!session.folders.length&&<p className="sophia-list-empty">Organize suas conversas em pastas.</p>}
    {session.folders.map(folder=><section className="sophia-folder" key={folder.id}>
     <div className="sophia-folder-row" aria-busy={deletingFolders.has(folder.id)}>
      <Button variant="bare" type="button" className="sophia-folder-toggle" disabled={deletingFolders.has(folder.id)} aria-expanded={!folder.collapsed} aria-controls={`folder-${folder.id}`} onClick={()=>dispatch({type:'toggle-folder',id:folder.id})}><Icon name="chevron-down"/><Icon name="folder"/><span>{deletingFolders.has(folder.id)?'Excluindo…':folder.name}</span>{deletingFolders.has(folder.id)&&<Icon name="refresh" className="sophia-deleting-spinner"/>}</Button>
      <div className="sophia-row-actions"><Button iconOnly id={`folder-delete-${folder.id}`} size="xs" variant="danger-hover" label={`Excluir pasta ${folder.name}`} disabled={deletingFolders.has(folder.id)} icon="trash" aria-haspopup="dialog" onClick={()=>{actionOrigin.current=`folder-delete-${folder.id}`;setDeletingFolder(folder);}}/></div>
     </div>
     <div className={`sophia-folder-content ${folder.collapsed?'':'is-expanded'}`} aria-hidden={folder.collapsed} inert={folder.collapsed}>
      <div className="sophia-folder-content-clip"><ul id={`folder-${folder.id}`}>{chats.filter(chat=>chat.folderId===folder.id).map(conversation)}</ul></div>
     </div>
    </section>)}
    {moreFolders}<h3 className="sophia-recent-heading">Conversas recentes</h3>{loading?<SkeletonGroup label="Carregando conversas" className="sophia-conversation-skeleton">{loadingTitles.map((width,index)=><Skeleton key={index} width={width}/>)}</SkeletonGroup>:<ul>{chats.filter(chat=>!chat.folderId).map(conversation)}</ul>}
   </div>
  </aside>
  <FolderCreateModal open={creatingFolder} name={name} busy={folderSaving} onChange={setName}
   onSubmit={()=>void createFolder()} onClose={closeFolderForm}/>
  <FolderDeleteModal folder={deletingFolder} pending={folderBusy} busy={deletingFolderBusy} returnFocus={returnToConversation}
   onConfirm={()=>void confirmFolderDelete()} onClose={()=>setDeletingFolder(null)}/>
  <ConversationActionModal action={action} folderId={folderId} folderName={selectedFolder?.name} busy={moving}
   returnFocus={returnToConversation} loadFolders={loadFolderOptions} onSelectFolder={setFolderId}
   onAskDelete={()=>{if(action)setAction({...action,mode:'delete'});}} onDelete={deleteConversation}
   onMove={()=>void move()} onClose={()=>setAction(null)}/>
 </>;
}
