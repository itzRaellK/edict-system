import {useCallback,useEffect,useId,useRef,useState,type Dispatch,type FormEvent,type ReactNode} from 'react';
import type {NavAction,NavConversation,NavSession} from '../../../shared/nav-workspace';
import {FILTER_BATCH_SIZE} from '../../../shared/pagination';
import {Icon} from '../Icon';
import {Tooltip} from '../Tooltip';
import {Button,FormInput,IconButton} from '../../design-system/primitives';
import {SearchableSelect} from '../data/SearchableSelect';
import {Modal} from '../Modal';

export function NavConversationList({session,dispatch,onNewConversation,onClose,modal,onSelectConversation,active,navigationControl}:{
 navigationControl?:ReactNode;active:boolean;onSelectConversation():void;modal:boolean;session:NavSession;dispatch:Dispatch<NavAction>;onNewConversation():void;onClose():void;
}){
 const panel=useRef<HTMLElement>(null),createButton=useRef<HTMLButtonElement>(null),formId=useId();
 const [creatingFolder,setCreatingFolder]=useState(false),[name,setName]=useState(''),[folderError,setFolderError]=useState('');
 const [menu,setMenu]=useState<string|null>(null),[deleting,setDeleting]=useState<NavConversation|null>(null);
 useEffect(()=>{if(modal&&active)panel.current?.querySelector<HTMLButtonElement>('button')?.focus();},[modal,active]);
 const chats=session.conversations.filter(chat=>chat.status==='active');
 const loadFolders=useCallback(async(search:string,offset:number)=>{
  const options=session.folders.filter(folder=>folder.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))
   .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id)).slice(offset,offset+FILTER_BATCH_SIZE).map(folder=>({value:folder.id,label:folder.name}));
  return {options,nextOffset:options.length===FILTER_BATCH_SIZE?offset+FILTER_BATCH_SIZE:null};
 },[session.folders]);
 function closeFolderForm(){setCreatingFolder(false);setName('');setFolderError('');}
 function createFolder(event:FormEvent){
  event.preventDefault();const trimmed=name.trim();if(!trimmed)return;
  if(session.folders.some(folder=>folder.name.toLocaleLowerCase('pt-BR')===trimmed.toLocaleLowerCase('pt-BR'))){setFolderError('Já existe uma pasta com esse nome.');return;}
  dispatch({type:'create-folder',id:crypto.randomUUID(),name:trimmed});closeFolderForm();
 }
 function closeDelete(){setDeleting(null);}
 function conversation(chat:NavConversation){
  const folder=session.folders.find(item=>item.id===chat.folderId);
  return <li key={chat.id} className={`nav-conversation-item ${chat.id===session.activeId?'is-selected':''}`}>
   <div className="nav-conversation-row">
    <Tooltip content={chat.title}><button className="nav-conversation-link" type="button" aria-current={chat.id===session.activeId?'true':undefined} onClick={()=>{dispatch({type:'activate',id:chat.id});setMenu(null);onSelectConversation();}}><span>{chat.title}</span></button></Tooltip>
    <IconButton id={`chat-menu-${chat.id}`} size="xs" className="nav-row-menu" label={`Opções de ${chat.title}`} icon="more" aria-expanded={menu===chat.id} aria-controls={`chat-options-${chat.id}`} onClick={()=>setMenu(current=>current===chat.id?null:chat.id)}/>
   </div>
   {menu===chat.id&&<div id={`chat-options-${chat.id}`} className="nav-chat-options" onKeyDown={event=>{if(event.key==='Escape'){setMenu(null);document.getElementById(`chat-menu-${chat.id}`)?.focus();}}}>
    <SearchableSelect label={`Pasta de ${chat.title}`} selected={{value:folder?.id??null,label:folder?.name??'Sem pasta'}} loadOptions={loadFolders} onChange={option=>{
     dispatch({type:'move',id:chat.id,folderId:option?.value??null});setMenu(null);requestAnimationFrame(()=>document.getElementById(`chat-menu-${chat.id}`)?.focus());
    }}/>
    <Button variant="text" className="nav-delete" onClick={()=>{setDeleting(chat);}}><Icon name="trash"/>Excluir conversa</Button>
   </div>}
  </li>;
 }
 return <>
  <aside ref={panel} className="nav-conversations" role={modal&&active?'dialog':undefined} aria-modal={(modal&&active)||undefined} aria-label="Conversas com o Nav" onKeyDown={event=>{
   if(event.key==='Escape'&&!creatingFolder&&!menu){event.stopPropagation();onClose();}
   if(modal&&event.key==='Tab'){
    const controls=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input')).filter(element=>element.getClientRects().length>0),first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
   }
  }}>
   <div className="nav-list-heading">{navigationControl}<h2>Conversas</h2></div>
   <Button variant="text" className="nav-text-action nav-new-conversation" aria-label="Criar nova conversa" onClick={onNewConversation}><Icon name="plus"/>Nova conversa</Button>
   <div className="nav-list-scroll">
    <div className="nav-folder-heading"><h3>Pastas</h3><IconButton ref={createButton} size="xs" label="Criar pasta" icon="folder-plus" aria-expanded={creatingFolder} onClick={()=>{setCreatingFolder(true);setFolderError('');}}/></div>
    {!session.folders.length&&<p className="nav-list-empty">Organize suas conversas em pastas.</p>}
    {session.folders.map(folder=><section className="nav-folder" key={folder.id}>
     <button type="button" className="nav-folder-toggle" aria-expanded={!folder.collapsed} aria-controls={`folder-${folder.id}`} onClick={()=>dispatch({type:'toggle-folder',id:folder.id})}><Icon name={folder.collapsed?'chevron-right':'chevron-down'}/><Icon name="folder"/><span>{folder.name}</span></button>
     <ul id={`folder-${folder.id}`} hidden={folder.collapsed}>{chats.filter(chat=>chat.folderId===folder.id).map(conversation)}</ul>
    </section>)}
    <h3 className="nav-recent-heading">Conversas recentes</h3><ul>{chats.filter(chat=>!chat.folderId).map(conversation)}</ul>
   </div>
  </aside>
  <Modal open={creatingFolder} title="Pasta" size="confirm" onClose={closeFolderForm} footer={<><Button variant="text" onClick={closeFolderForm}>Cancelar</Button><Button type="submit" form={formId} aria-label="Salvar pasta" disabled={!name.trim()}>Salvar</Button></>}>
   <form id={formId} className="modal-form" onSubmit={createFolder}><FormInput label="Nome da pasta" data-modal-autofocus="" maxLength={60} value={name} onChange={event=>{setName(event.target.value);setFolderError('');}} aria-invalid={!!folderError} aria-describedby={folderError?formId+'-error':undefined}/>{folderError&&<p id={formId+'-error'} className="nav-inline-error" role="alert">{folderError}</p>}</form>
  </Modal>
  <Modal open={!!deleting} title="Excluir conversa?" size="confirm" onClose={closeDelete} footer={<><Button variant="text" onClick={closeDelete}>Cancelar</Button><Button variant="danger" onClick={()=>{if(deleting)dispatch({type:'inactivate',id:deleting.id,fallbackId:crypto.randomUUID()});setMenu(null);closeDelete();}}>Excluir conversa</Button></>}><p>{deleting?.title}</p></Modal>
 </>;
}
