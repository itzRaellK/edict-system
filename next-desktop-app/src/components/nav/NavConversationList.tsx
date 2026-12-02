import {useCallback,useEffect,useId,useRef,useState,type Dispatch,type FormEvent,type ReactNode} from 'react';
import type {NavAction,NavConversation,NavFolder,NavSession} from '../../../shared/nav-workspace';
import {FILTER_BATCH_SIZE} from '../../../shared/pagination';
import {Icon} from '../Icon';
import {Tooltip} from '../Tooltip';
import {Button,FormInput,IconButton} from '../../design-system/primitives';
import {SearchableSelect} from '../data/SearchableSelect';
import {Modal} from '../Modal';

export function NavConversationList({session,dispatch,onNewConversation,onClose,modal,onSelectConversation,active,navigationControl,deleteFolder}:{
 deleteFolder(id:string):Promise<string|null>;navigationControl?:ReactNode;active:boolean;onSelectConversation():void;modal:boolean;session:NavSession;dispatch:Dispatch<NavAction>;onNewConversation():void;onClose():void;
}){
 const panel=useRef<HTMLElement>(null),createButton=useRef<HTMLButtonElement>(null),formId=useId();
 const [creatingFolder,setCreatingFolder]=useState(false),[name,setName]=useState(''),[folderError,setFolderError]=useState('');
 const [action,setAction]=useState<{chat:NavConversation;mode:'organize'|'delete'}|null>(null),[folderId,setFolderId]=useState<string|null>(null);
 const actionOrigin=useRef<string|null>(null);
 const [deletingFolder,setDeletingFolder]=useState<NavFolder|null>(null),[deletingFolderBusy,setDeletingFolderBusy]=useState(false),[deleteFolderError,setDeleteFolderError]=useState('');
 const folderBusy=!!deletingFolder&&chatsInFolder(deletingFolder.id).some(chat=>chat.pending);
 function chatsInFolder(id:string){return session.conversations.filter(chat=>chat.folderId===id&&chat.status==='active');}
 async function confirmFolderDelete(){if(!deletingFolder||deletingFolderBusy||folderBusy)return;setDeletingFolderBusy(true);try{const error=await deleteFolder(deletingFolder.id);if(error)setDeleteFolderError(error);else setDeletingFolder(null);}catch{setDeleteFolderError('Não foi possível excluir a pasta. Tente novamente.');}finally{setDeletingFolderBusy(false);}}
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
 function openAction(chat:NavConversation,mode:'organize'|'delete',origin:string){actionOrigin.current=origin;setFolderId(chat.folderId);setAction({chat,mode});}
 function returnToConversation(){const origin=actionOrigin.current?document.getElementById(actionOrigin.current):null;return origin?.getClientRects().length&&!origin.closest('[inert],[hidden]')?origin:createButton.current;}
 const selectedFolder=session.folders.find(folder=>folder.id===folderId);
 const moveChanged=!!action&&folderId!==action.chat.folderId;
 function conversation(chat:NavConversation){
  return <li key={chat.id} className={`nav-conversation-item ${chat.id===session.activeId?'is-selected':''}`}>
   <div className="nav-conversation-row">
    <Tooltip content={chat.title}><button className="nav-conversation-link" type="button" aria-current={chat.id===session.activeId?'true':undefined} onClick={()=>{dispatch({type:'activate',id:chat.id});setAction(null);onSelectConversation();}}><span>{chat.title}</span></button></Tooltip>
    <div className="nav-row-actions">
     <IconButton id={`chat-menu-${chat.id}`} size="xs" label={`Opções de ${chat.title}`} icon="more" aria-haspopup="dialog" onClick={()=>openAction(chat,'organize',`chat-menu-${chat.id}`)}/>
     <IconButton id={`chat-delete-${chat.id}`} size="xs" variant="danger-hover" label={`Excluir ${chat.title}`} icon="trash" aria-haspopup="dialog" disabled={!!chat.pending} onClick={()=>openAction(chat,'delete',`chat-delete-${chat.id}`)}/>
    </div>
   </div>
  </li>;
 }
 return <>
  <aside ref={panel} className="nav-conversations" role={modal&&active?'dialog':undefined} aria-modal={(modal&&active)||undefined} aria-label="Conversas com o Nav" onKeyDown={event=>{
   if(event.key==='Escape'&&!creatingFolder&&!action&&!deletingFolder){event.stopPropagation();onClose();}
   if(modal&&event.key==='Tab'){
    const controls=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input')).filter(element=>element.getClientRects().length>0&&!element.closest('[inert],[hidden]')),first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
   }
  }}>
   <div className="nav-list-heading">{navigationControl}<h2>Conversas</h2></div>
   <Button variant="text" className="nav-text-action nav-new-conversation" aria-label="Criar nova conversa" onClick={onNewConversation}><Icon name="plus"/>Nova conversa</Button>
   <div className="nav-list-scroll">
    <div className="nav-folder-heading"><h3>Pastas</h3><IconButton ref={createButton} size="xs" label="Criar pasta" icon="folder-plus" aria-expanded={creatingFolder} onClick={()=>{setCreatingFolder(true);setFolderError('');}}/></div>
    {!session.folders.length&&<p className="nav-list-empty">Organize suas conversas em pastas.</p>}
    {session.folders.map(folder=><section className="nav-folder" key={folder.id}>
     <div className="nav-folder-row">
      <button type="button" className="nav-folder-toggle" aria-expanded={!folder.collapsed} aria-controls={`folder-${folder.id}`} onClick={()=>dispatch({type:'toggle-folder',id:folder.id})}><Icon name="chevron-down"/><Icon name="folder"/><span>{folder.name}</span></button>
      <div className="nav-row-actions"><IconButton id={`folder-delete-${folder.id}`} size="xs" variant="danger-hover" label={`Excluir pasta ${folder.name}`} icon="trash" aria-haspopup="dialog" onClick={()=>{actionOrigin.current=`folder-delete-${folder.id}`;setDeleteFolderError('');setDeletingFolder(folder);}}/></div>
     </div>
     <div className={`nav-folder-content ${folder.collapsed?'':'is-expanded'}`} aria-hidden={folder.collapsed} inert={folder.collapsed}>
      <div className="nav-folder-content-clip"><ul id={`folder-${folder.id}`}>{chats.filter(chat=>chat.folderId===folder.id).map(conversation)}</ul></div>
     </div>
    </section>)}
    <h3 className="nav-recent-heading">Conversas recentes</h3><ul>{chats.filter(chat=>!chat.folderId).map(conversation)}</ul>
   </div>
  </aside>
  <Modal open={creatingFolder} title="Pasta" size="confirm" width="narrow" onClose={closeFolderForm} footer={<><Button variant="text" onClick={closeFolderForm}>Cancelar</Button><Button type="submit" form={formId} aria-label="Salvar pasta" disabled={!name.trim()}>Salvar</Button></>}>
   <form id={formId} className="modal-form" onSubmit={createFolder}><FormInput label="Nome da pasta" data-modal-autofocus="" maxLength={60} value={name} onChange={event=>{setName(event.target.value);setFolderError('');}} aria-invalid={!!folderError} aria-describedby={folderError?formId+'-error':undefined}/>{folderError&&<p id={formId+'-error'} className="nav-inline-error" role="alert">{folderError}</p>}</form>
  </Modal>
  <Modal open={!!deletingFolder} title="Excluir pasta?" size="confirm" width="narrow" busy={deletingFolderBusy} onClose={()=>setDeletingFolder(null)} returnFocus={returnToConversation}
   footer={<><Button variant="text" disabled={deletingFolderBusy} onClick={()=>setDeletingFolder(null)}>Cancelar</Button><Button variant="danger" disabled={deletingFolderBusy||folderBusy} onClick={()=>void confirmFolderDelete()}>Excluir pasta</Button></>}>
   <p>{deletingFolder?.name}</p><small className="nav-folder-delete-hint">Todas as conversas desta pasta também serão excluídas.</small>{(deleteFolderError||folderBusy)&&<p className="nav-inline-error" role="alert">{deleteFolderError||'Aguarde as respostas em andamento.'}</p>}
  </Modal>
  <Modal open={!!action} title={action?.mode==='delete'?'Excluir conversa?':'Conversa'} size="confirm" width="narrow" onClose={()=>setAction(null)} returnFocus={returnToConversation}
   footer={action?.mode==='delete'?<><Button variant="text" onClick={()=>setAction(null)}>Cancelar</Button><Button variant="danger" disabled={!!action.chat.pending} onClick={()=>{dispatch({type:'inactivate',id:action.chat.id,fallbackId:crypto.randomUUID()});setAction(null);}}>Excluir conversa</Button></>:<>
    <IconButton className="nav-dialog-delete" size="xs" variant="danger-hover" label="Excluir conversa" icon="trash" disabled={!!action?.chat.pending} onClick={()=>{if(action)setAction({...action,mode:'delete'});}}/>
    <Button variant="text" onClick={()=>setAction(null)}>Cancelar</Button><Button disabled={!moveChanged} onClick={()=>{if(action)dispatch({type:'move',id:action.chat.id,folderId});setAction(null);}}>Mover</Button>
   </>}>
   {action?.mode==='delete'?<p>{action.chat.title}</p>:<SearchableSelect label="Pasta" selected={{value:folderId,label:selectedFolder?.name??'Sem pasta'}} loadOptions={loadFolders} onChange={option=>setFolderId(option?.value??null)}/>}
  </Modal>
 </>;
}
