import {useEffect,useId,useRef,useState,type Dispatch,type FormEvent,type ReactNode} from 'react';
import type {SophiaAction,SophiaConversation,SophiaFolder,SophiaSession} from '../../../shared/sophia-workspace';
import {Icon} from '../Icon';
import {Tooltip} from '../Tooltip';
import {Button,FormInput,IconButton} from '../../design-system/primitives';
import {SearchableSelect} from '../data/SearchableSelect';
import {Modal} from '../Modal';

export function SophiaConversationList({deletingChats,deletingFolders,session,dispatch,onNewConversation,onClose,modal,onSelectConversation,active,navigationControl,deleteFolder,saveFolder,moveConversation,onMemories,moreFolders,loadFolderOptions}:{
 deletingChats:ReadonlySet<string>;deletingFolders:ReadonlySet<string>;loadFolderOptions(search:string,offset:number):Promise<{options:{value:string;label:string}[];nextOffset:number|null}>;saveFolder(id:string,name:string):Promise<string|null>;moveConversation(id:string,folderId:string|null):Promise<string|null>;onMemories():void;moreFolders?:ReactNode;deleteFolder(id:string):Promise<string|null>;navigationControl?:ReactNode;active:boolean;onSelectConversation():void;modal:boolean;session:SophiaSession;dispatch:Dispatch<SophiaAction>;onNewConversation():void;onClose():void;
}){
 const folderDraftId=useRef(crypto.randomUUID());
 const panel=useRef<HTMLElement>(null),createButton=useRef<HTMLButtonElement>(null),formId=useId();
 const [folderSaving,setFolderSaving]=useState(false),[moving,setMoving]=useState(false),[moveError,setMoveError]=useState('');
 const [creatingFolder,setCreatingFolder]=useState(false),[name,setName]=useState(''),[folderError,setFolderError]=useState('');
 const [action,setAction]=useState<{chat:SophiaConversation;mode:'organize'|'delete'}|null>(null),[folderId,setFolderId]=useState<string|null>(null);
 const actionOrigin=useRef<string|null>(null);
 const [deletingFolder,setDeletingFolder]=useState<SophiaFolder|null>(null),[deletingFolderBusy,setDeletingFolderBusy]=useState(false),[deleteFolderError,setDeleteFolderError]=useState('');
 const folderBusy=!!deletingFolder&&chatsInFolder(deletingFolder.id).some(chat=>chat.pending);
 function chatsInFolder(id:string){return session.conversations.filter(chat=>chat.folderId===id&&chat.status==='active');}
 async function confirmFolderDelete(){if(!deletingFolder||deletingFolderBusy||folderBusy)return;const target=deletingFolder;setDeletingFolder(null);setDeletingFolderBusy(true);try{const error=await deleteFolder(target.id);if(error){setDeleteFolderError(error);setDeletingFolder(target);}}catch{setDeleteFolderError('Não foi possível excluir a pasta. Tente novamente.');setDeletingFolder(target);}finally{setDeletingFolderBusy(false);}}
 useEffect(()=>{if(modal&&active)panel.current?.querySelector<HTMLButtonElement>('button')?.focus();},[modal,active]);
 const chats=session.conversations.filter(chat=>chat.status==='active');
 const loadFolders=loadFolderOptions;
 function closeFolderForm(){folderDraftId.current=crypto.randomUUID();setCreatingFolder(false);setName('');setFolderError('');}
 async function createFolder(event:FormEvent){
  event.preventDefault();const trimmed=name.trim();if(!trimmed)return;
  if(session.folders.some(folder=>folder.name.toLocaleLowerCase('pt-BR')===trimmed.toLocaleLowerCase('pt-BR'))){setFolderError('Já existe uma pasta com esse nome.');return;}
  if(folderSaving)return;setFolderSaving(true);try{const error=await saveFolder(folderDraftId.current,trimmed);if(error)setFolderError(error);else closeFolderForm();}finally{setFolderSaving(false);}
 }
 function openAction(chat:SophiaConversation,mode:'organize'|'delete',origin:string){actionOrigin.current=origin;setMoveError('');setFolderId(chat.folderId);setAction({chat,mode});}
 function returnToConversation(){const origin=actionOrigin.current?document.getElementById(actionOrigin.current):null;return origin?.getClientRects().length&&!origin.closest('[inert],[hidden]')?origin:createButton.current;}
 const selectedFolder=session.folders.find(folder=>folder.id===folderId);
 const moveChanged=!!action&&folderId!==action.chat.folderId;
 function conversation(chat:SophiaConversation){
  const busy=deletingChats.has(chat.id);
  return <li key={chat.id} className={`sophia-conversation-item ${chat.id===session.activeId?'is-selected':''}`}>
   <div className="sophia-conversation-row" aria-busy={busy}>
    <Tooltip content={chat.title}><button className="sophia-conversation-link" disabled={busy} type="button" aria-current={chat.id===session.activeId?'true':undefined} onClick={()=>{dispatch({type:'activate',id:chat.id});setAction(null);onSelectConversation();}}><span>{busy?'Excluindo…':chat.title}</span>{busy&&<Icon name="refresh" className="sophia-deleting-spinner"/>}</button></Tooltip>
    <div className="sophia-row-actions" inert={busy} hidden={busy}>
     <IconButton id={`chat-menu-${chat.id}`} size="xs" label={`Opções de ${chat.title}`} icon="more" aria-haspopup="dialog" onClick={()=>openAction(chat,'organize',`chat-menu-${chat.id}`)}/>
     <IconButton id={`chat-delete-${chat.id}`} size="xs" variant="danger-hover" label={`Excluir ${chat.title}`} icon="trash" aria-haspopup="dialog" disabled={!!chat.pending} onClick={()=>openAction(chat,'delete',`chat-delete-${chat.id}`)}/>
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
   <div className="sophia-list-heading">{navigationControl}<h2>Conversas</h2><IconButton size="xs" label="Memórias da Sophia" icon="spark" onClick={onMemories}/></div>
   <Button variant="text" className="sophia-text-action sophia-new-conversation" aria-label="Criar nova conversa" onClick={onNewConversation}><Icon name="plus"/>Nova conversa</Button>
   <div className="sophia-list-scroll">
    <div className="sophia-folder-heading"><h3>Pastas</h3><IconButton ref={createButton} size="xs" label="Criar pasta" icon="folder-plus" aria-expanded={creatingFolder} onClick={()=>{setCreatingFolder(true);setFolderError('');}}/></div>
    {!session.folders.length&&<p className="sophia-list-empty">Organize suas conversas em pastas.</p>}
    {session.folders.map(folder=><section className="sophia-folder" key={folder.id}>
     <div className="sophia-folder-row" aria-busy={deletingFolders.has(folder.id)}>
      <button type="button" className="sophia-folder-toggle" disabled={deletingFolders.has(folder.id)} aria-expanded={!folder.collapsed} aria-controls={`folder-${folder.id}`} onClick={()=>dispatch({type:'toggle-folder',id:folder.id})}><Icon name="chevron-down"/><Icon name="folder"/><span>{deletingFolders.has(folder.id)?'Excluindo…':folder.name}</span>{deletingFolders.has(folder.id)&&<Icon name="refresh" className="sophia-deleting-spinner"/>}</button>
      <div className="sophia-row-actions"><IconButton id={`folder-delete-${folder.id}`} size="xs" variant="danger-hover" label={`Excluir pasta ${folder.name}`} disabled={deletingFolders.has(folder.id)} icon="trash" aria-haspopup="dialog" onClick={()=>{actionOrigin.current=`folder-delete-${folder.id}`;setDeleteFolderError('');setDeletingFolder(folder);}}/></div>
     </div>
     <div className={`sophia-folder-content ${folder.collapsed?'':'is-expanded'}`} aria-hidden={folder.collapsed} inert={folder.collapsed}>
      <div className="sophia-folder-content-clip"><ul id={`folder-${folder.id}`}>{chats.filter(chat=>chat.folderId===folder.id).map(conversation)}</ul></div>
     </div>
    </section>)}
    {moreFolders}<h3 className="sophia-recent-heading">Conversas recentes</h3><ul>{chats.filter(chat=>!chat.folderId).map(conversation)}</ul>
   </div>
  </aside>
  <Modal open={creatingFolder} title="Pasta" size="confirm" width="narrow" busy={folderSaving} onClose={closeFolderForm} footer={<><Button variant="text" disabled={folderSaving} onClick={closeFolderForm}>Cancelar</Button><Button type="submit" form={formId} aria-label="Salvar pasta" disabled={folderSaving||!name.trim()}>Salvar</Button></>}>
   <form id={formId} className="modal-form" onSubmit={createFolder}><FormInput label="Nome da pasta" data-modal-autofocus="" maxLength={60} value={name} onChange={event=>{setName(event.target.value);setFolderError('');}} aria-invalid={!!folderError} aria-describedby={folderError?formId+'-error':undefined}/>{folderError&&<p id={formId+'-error'} className="sophia-inline-error" role="alert">{folderError}</p>}</form>
  </Modal>
  <Modal open={!!deletingFolder} title="Excluir pasta?" size="confirm" width="narrow" busy={deletingFolderBusy} onClose={()=>setDeletingFolder(null)} returnFocus={returnToConversation}
   footer={<><Button variant="text" disabled={deletingFolderBusy} onClick={()=>setDeletingFolder(null)}>Cancelar</Button><Button variant="danger" disabled={deletingFolderBusy||folderBusy} onClick={()=>void confirmFolderDelete()}>Excluir pasta</Button></>}>
   <p>{deletingFolder?.name}</p><small className="sophia-folder-delete-hint">Exclui os chats definitivamente. Memórias preservadas.</small>{(deleteFolderError||folderBusy)&&<p className="sophia-inline-error" role="alert">{deleteFolderError||'Aguarde as respostas em andamento.'}</p>}
  </Modal>
  <Modal open={!!action} title={action?.mode==='delete'?'Excluir conversa?':'Conversa'} size="confirm" width="narrow" busy={moving} onClose={()=>setAction(null)} returnFocus={returnToConversation}
   footer={action?.mode==='delete'?<><Button variant="text" onClick={()=>setAction(null)}>Cancelar</Button><Button variant="danger" disabled={!!action.chat.pending} onClick={()=>{dispatch({type:'inactivate',id:action.chat.id,fallbackId:crypto.randomUUID()});setAction(null);}}>Excluir conversa</Button></>:<>
    <IconButton className="sophia-dialog-delete" size="xs" variant="danger-hover" label="Excluir conversa" icon="trash" disabled={!!action?.chat.pending} onClick={()=>{if(action)setAction({...action,mode:'delete'});}}/>
    <Button variant="text" onClick={()=>setAction(null)}>Cancelar</Button><Button disabled={!moveChanged||moving} onClick={()=>{if(!action||moving)return;setMoving(true);void moveConversation(action.chat.id,folderId).then(error=>{if(error)setMoveError(error);else setAction(null);}).finally(()=>setMoving(false));}}>Mover</Button>
   </>}>
   {moveError&&<p className="sophia-inline-error" role="alert">{moveError}</p>}{action?.mode==='delete'?<div><p>{action.chat.title}</p><small className="sophia-folder-delete-hint">Exclusão definitiva. Memórias preservadas.</small></div>:<SearchableSelect label="Pasta" selected={{value:folderId,label:selectedFolder?.name??'Sem pasta'}} loadOptions={loadFolders} onChange={option=>setFolderId(option?.value??null)}/>}
  </Modal>
 </>;
}
