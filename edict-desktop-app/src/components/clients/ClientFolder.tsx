import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {formatDocument,type Client} from '../../../shared/clients';
import {documentCategories,documentKind,documentKinds,formatBytes,type ChosenFile,type ClientCase,type ClientDocument,type DocumentCategory,type DocumentFailure,type DocumentKind,type PreviewFile,clientFileProblem} from '../../../shared/client-documents';
import type {UserProfile} from '../../../shared/profile';
import {CaseModal,newCaseEditor,type CaseEditor} from '../cases/CaseModal';
import {Button,FormInput,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Icon} from '../Icon';
import {DocumentThumbnail} from './DocumentThumbnail';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {SearchableSelect} from '../data/SearchableSelect';
import {saveClientDownload,uploads,useUploads} from './upload-queue';
import './client-folder.css';
import {canTreat,treatInFolder} from './folder-treatment';
import {toast} from '../toast';

const FileViewer=lazy(async()=>({default:(await import('../viewer/FileViewer')).FileViewer}));
const messages:Record<DocumentFailure,string>={
 denied:'Seu papel não permite esta ação nos documentos.',validation:'Confira o título e a pasta do documento.',not_found:'Documento ou pasta não encontrado. Atualize a página.',
 conflict:'Já existe um documento com esse nome nesta pasta. Tente novamente.',too_large:'O arquivo é grande demais para esta ação (envio até 2 GB; pré-visualização até 50 MB).',
 unsupported:'Este tipo de arquivo não é aceito.',unavailable:'Não foi possível acessar os documentos. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
type Place={case:ClientCase|null};
type Folder='all'|'personal'|'office'|'financial'|'process';
const folderLabels:Record<Exclude<Folder,'all'>,string>={personal:'Pessoais',office:'Escritório',financial:'Financeiro',process:'Processos'};
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).map(part=>part[0]).filter((_,index,list)=>index===0||index===list.length-1).join('').toUpperCase();
const targetLabel=(target:string,cases:ClientCase[])=>target.startsWith('case:')?'Processo · '+(cases.find(item=>'case:'+item.id===target)?.label??''):documentCategories.find(item=>item.id===target)?.label??'';

/** Explorer-like: a click selects (Ctrl/⌘ adds or removes, Shift selects a range), a double click or Enter opens. */
function DocumentItems({items,view,busy,selected,onSelect,onOpen,onSave,onEdit,onDelete,onUnlink}:{items:ClientDocument[];view:'grid'|'list';busy:boolean;
 selected:ReadonlySet<string>;onSelect(item:ClientDocument,event:React.MouseEvent|React.KeyboardEvent):void;
 onOpen(item:ClientDocument):void;onSave(item:ClientDocument):void;onEdit(item:ClientDocument):void;onDelete(item:ClientDocument):void;onUnlink?(item:ClientDocument):void}){
 // References of a process open with one click: they are documents of other folders, outside the selection.
 const pick=(item:ClientDocument)=>onUnlink?{onClick:()=>onOpen(item)}:{
  'aria-pressed':selected.has(item.id),onClick:(event:React.MouseEvent)=>onSelect(item,event),onDoubleClick:()=>onOpen(item),
  onKeyDown:(event:React.KeyboardEvent)=>{if(event.key==='Enter'){event.preventDefault();onOpen(item);}},
 };
 const actions=(item:ClientDocument)=><div className="folder-item-actions">
  <IconButton size="xs" label={`Baixar ${item.name}`} icon="download" variant="blue-hover" disabled={busy} onClick={()=>onSave(item)}/>
  {!onUnlink&&<IconButton size="xs" label={`Editar ${item.name}`} icon="edit" variant="blue-hover" disabled={busy||item.status!=='active'} onClick={()=>onEdit(item)}/>}
  {onUnlink&&<IconButton size="xs" label={`Remover referência de ${item.name}`} icon="close" variant="danger-hover" disabled={busy} onClick={()=>onUnlink(item)}/>}
  {!onUnlink&&<IconButton size="xs" label={`Excluir ${item.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>onDelete(item)}/>}
 </div>;
 if(view==='list')return <div className="folder-list" role="list">{items.map(item=><div key={item.id} role="listitem" className="folder-list-row" data-status={item.status} data-selected={selected.has(item.id)||undefined} data-select-id={onUnlink?undefined:item.id}>
  <button type="button" className="folder-list-open" {...pick(item)}><Icon name="document"/><span className="folder-name">{item.name}</span></button>
  <span>{documentKinds.find(kind=>kind.id===documentKind(item.mime_type))?.label}</span><span>{formatBytes(item.byte_size)}</span>
  <span>{new Date(item.created_at).toLocaleDateString('pt-BR')}</span><span>{item.uploaded_by?.name??'—'}</span>{actions(item)}
 </div>)}</div>;
 return <div className="folder-grid" role="list">{items.map(item=><div key={item.id} role="listitem" className="folder-card" data-status={item.status} data-selected={selected.has(item.id)||undefined} data-select-id={onUnlink?undefined:item.id}>
  <button type="button" className="folder-card-open" {...pick(item)} aria-label={onUnlink?`Abrir ${item.name}`:item.name}><DocumentThumbnail id={item.id} name={item.name} mimeType={item.mime_type} hasThumbnail={item.has_thumbnail}/><span className="folder-name">{item.name}</span></button>
  <div className="folder-card-meta"><span>{formatBytes(item.byte_size)}</span>{actions(item)}</div>
 </div>)}</div>;
}

export default function ClientFolder({client,profile,onBack}:{client:Client;profile:UserProfile;onBack():void}){
 const {play}=useExperience(),alive=useRef(false);
 const [place,setPlace]=useState<Place>({case:null});
 const [view,setView]=useState<'grid'|'list'>('grid'),[search,setSearch]=useState(''),[kind,setKind]=useState<DocumentKind|''>('');
 const [documents,setDocuments]=useState<Record<string,ClientDocument[]>>({}),[cases,setCases]=useState<ClientCase[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 // Messages go to the global toaster, over the page, never inside its layout.
 const setError=(text:string)=>{if(text)toast.error(text);},setNotice=(text:string)=>{if(text)toast.success(text);};
 // Index of the open file within the files currently shown; the viewer moves between them.
 const [viewing,setViewing]=useState<number|null>(null),[lastViewed,setLastViewed]=useState<number|null>(null);
 useEffect(()=>{if(viewing!==null)setLastViewed(viewing);},[viewing]);
 const [caseEditor,setCaseEditor]=useState<CaseEditor|null>(null),[deleting,setDeleting]=useState<ClientDocument[]|null>(null);
 const [selected,setSelected]=useState<Set<string>>(new Set()),anchor=useRef<string|null>(null);
 const movements=useUploads();
 // Selection box (click on an empty area and drag): the documents it touches are selected; Ctrl/⌘ adds to the selection.
 const [box,setBox]=useState<{x:number;y:number;width:number;height:number}|null>(null);
 const marquee=useRef<{x:number;y:number;base:Set<string>;moved:boolean}|null>(null),body=useRef<HTMLDivElement>(null);
 const [folder,setFolder]=useState<Folder>('all'),[dropTarget,setDropTarget]=useState<string|null>(null);
 const dragDepth=useRef(0);
 const [linking,setLinking]=useState<{selected:Set<string>;options:ClientDocument[]}|null>(null);
 const [editing,setEditing]=useState<{item:ClientDocument;title:string;target:string}|null>(null);
 const generation=useRef(0);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const bridge=window.edict?.clientDocuments;
 const load=useCallback(async()=>{
  if(!bridge)return;
  const request=++generation.current;setLoading(true);setError('');
  const filters={...(search.trim()?{search:search.trim()}:{}),...(kind?{kind}:{})};
  try{
   const sections:Record<string,ClientDocument[]>={};
   if(place.case){
    const [own,linked]=await Promise.all([bridge.list({clientId:client.id,filters:{...filters,category:'process',caseId:place.case.id}}),bridge.references({caseId:place.case.id})]);
    if(!own.ok||!linked.ok)throw new Error((!own.ok?own.code:!linked.ok?linked.code:'failed'));
    sections.process=own.data.rows;
    const term=search.trim().toLowerCase();
    sections.references=linked.data.rows.filter(item=>(!kind||documentKind(item.mime_type)===kind)&&(!term||item.name.toLowerCase().includes(term)));
   }else{
    const [lists,folders]=await Promise.all([Promise.all((['personal','office','financial'] as const).map(category=>bridge.list({clientId:client.id,filters:{...filters,category}}))),bridge.cases({clientId:client.id})]);
    for(const [index,category] of (['personal','office','financial'] as const).entries()){const result=lists[index];if(!result.ok)throw new Error(result.code);sections[category]=result.data.rows;}
    if(!folders.ok)throw new Error(folders.code);
    if(request===generation.current)setCases(folders.data);
   }
   if(alive.current&&request===generation.current)setDocuments(sections);
  }catch(reason){if(alive.current&&request===generation.current)toast.error(messages[(reason as Error).message as DocumentFailure]??messages.unavailable,{label:'Tentar de novo',run:()=>void load()});}
  finally{if(alive.current&&request===generation.current)setLoading(false);}
 },[bridge,client.id,place.case,search,kind]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),search?250:0);return()=>clearTimeout(timer);},[load,search]);
 useEffect(()=>{setSelected(new Set());anchor.current=null;},[place.case,folder,search,kind]);
 function fail(code:DocumentFailure){setError(messages[code]);play('error');}

 function open(item:ClientDocument){const index=visibleFiles.findIndex(entry=>entry.id===item.id);setViewing(index<0?null:index);play('tap');}
 async function save(item:ClientDocument){
  const result=await saveClientDownload(item);
  if(!alive.current)return;
  if(result?.ok){if(result.data.saved){setNotice('Documento salvo no computador.');play('success');}}else fail(result?.code??'unavailable');
 }
 /** Deletions run in the global movements panel: the modal closes at once and the folder refreshes as each one ends. */
 function remove(){
  if(!deleting?.length)return;
  uploads.remove(deleting,{id:client.id,name:client.name});
  const ids=new Set(deleting.map(item=>item.id));
  setSelected(current=>new Set([...current].filter(id=>!ids.has(id))));
  setDeleting(null);play('tap');
 }
 /** Where a new file goes: the open process, the folder being shown or, from Todos, Pessoais. */
 function targetFor(section?:string){
  if(place.case)return {category:'process' as const,caseId:place.case.id,folderLabel:'Processo · '+place.case.label};
  const category=(section&&section!=='process'?section:folder==='all'||folder==='process'?'personal':folder) as Exclude<DocumentCategory,'process'>;
  return {category,caseId:null,folderLabel:folderLabels[category]};
 }
 function enqueue(chosen:ChosenFile[],section?:string){
  // Types outside the catalog are named in a toast and left out; the others go on.
  const problems=chosen.map(file=>clientFileProblem(file.name,file.size)).filter((text):text is string=>!!text);
  for(const text of problems.slice(0,3))toast.error(text);
  if(problems.length>3)toast.error(`Outros ${problems.length-3} arquivos não são aceitos.`);
  const files=chosen.filter(file=>!clientFileProblem(file.name,file.size));
  if(!files.length)return;
  // With PDFs or images, the person chooses: send them as they are, or treat them (the Sophia's treatment) and save.
  if(canTreat(files)){setSending({files,section});play('tap');return;}
  send(files,section);
 }
 function send(files:ChosenFile[],section?:string){
  uploads.enqueue(files,{clientId:client.id,clientName:client.name,...targetFor(section)});play('tap');
 }
 function treat(files:ChosenFile[]){
  play('submit');
  void treatInFolder({id:client.id,name:client.name,document:client.document},files,()=>{if(alive.current)void load();});
 }
 const [sending,setSending]=useState<{files:ChosenFile[];section?:string}|null>(null);
 async function choose(){
  const result=await bridge?.choose();
  if(!alive.current||!result)return;
  if(!result.ok){fail(result.code);return;}
  enqueue(result.data);
 }
 /** Dropping anywhere starts the upload right away; a section decides its own folder. */
 async function drop(event:React.DragEvent,section?:string){
  event.preventDefault();event.stopPropagation();dragDepth.current=0;setDropTarget(null);
  if(!event.dataTransfer.files.length||!bridge)return;
  const result=await bridge.dropped(event.dataTransfer.files);
  if(!alive.current)return;
  if(!result.ok){fail(result.code);return;}
  enqueue(result.data,section);
 }
 const dragProps=(section?:string)=>({
  onDragOver:(event:React.DragEvent)=>{if(!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect='copy';setDropTarget(targetFor(section).folderLabel);},
  onDrop:(event:React.DragEvent)=>void drop(event,section),
 });
 // Finished uploads of this client refresh the folder.
 useEffect(()=>uploads.onCompleted(item=>{if(item.clientId===client.id&&alive.current)void load();}),[client.id,load]);
 async function openLinking(){
  if(!place.case||!bridge)return;
  const all=await Promise.all((['personal','office','financial'] as const).map(category=>bridge.list({clientId:client.id,filters:{category}})));
  if(!alive.current)return;
  const options=all.flatMap(result=>result.ok?result.data.rows.filter(item=>item.status==='active'):[]);
  setLinking({selected:new Set((documents.references??[]).map(item=>item.id)),options});play('tap');
 }
 async function saveLinks(){
  if(!linking||!place.case||busy)return;setBusy(true);setError('');
  const current=new Set((documents.references??[]).map(item=>item.id));
  const changes=[...linking.options.map(item=>item.id).filter(id=>linking.selected.has(id)!==current.has(id))];
  try{
   for(const id of changes){const result=await bridge!.setReference({caseId:place.case.id,documentId:id,active:linking.selected.has(id)});if(!result.ok){fail(result.code);return;}}
   if(!alive.current)return;setLinking(null);if(changes.length){setNotice('Referências atualizadas.');play('success');}await load();
  }finally{if(alive.current)setBusy(false);}
 }
 async function unlink(item:ClientDocument){
  if(!place.case||busy)return;setBusy(true);
  try{const result=await bridge?.setReference({caseId:place.case.id,documentId:item.id,active:false});if(!alive.current)return;
   if(result?.ok){setNotice('Referência removida. O documento continua na pasta de origem.');await load();}else fail(result?.code??'unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 /** Rename and move share one action: the file is copied inside storage under the new name or folder. */
 async function change(){
  if(!editing||busy||!editing.title.trim())return;setBusy(true);setError('');play('submit');
  const caseId=editing.target.startsWith('case:')?editing.target.slice(5):null;
  try{
   const result=await bridge?.change({id:editing.item.id,title:editing.title,category:caseId?'process':editing.target as DocumentCategory,caseId});
   if(!alive.current)return;
   if(result?.ok){setEditing(null);setNotice('Documento atualizado.');play('success');await load();}else fail(result?.code??'unavailable');
  }finally{if(alive.current)setBusy(false);}
 }
 const itemProps={view,busy,onOpen:(item:ClientDocument)=>void open(item),onSave:(item:ClientDocument)=>void save(item),
  onEdit:(item:ClientDocument)=>{setEditing({item,title:item.title,target:item.category==='process'&&item.case_id?'case:'+item.case_id:item.category});play('tap');},onDelete:(item:ClientDocument)=>setDeleting([item]),selected,onSelect:select};
 const sections=useMemo(()=>place.case
  ?[{id:'process',label:'Documentos do processo',items:documents.process??[]},{id:'references',label:'Documentos referenciados',items:documents.references??[],references:true}]
  :documentCategories.filter(category=>category.id!=='process').map(category=>({id:category.id,label:category.label,items:documents[category.id]??[]})),[place.case,documents]);
 const empty=search||kind?'Nenhum documento encontrado para estes filtros.':'Nenhum documento nesta pasta.';
 const tabTargets=[...documentCategories.filter(item=>item.id!=='process').map(item=>({value:item.id as string,label:item.label})),...cases.filter(item=>item.status==='active').map(item=>({value:'case:'+item.id,label:'Processo · '+item.label}))];
 const folderOptions=[...tabTargets,...(place.case&&!tabTargets.some(option=>option.value==='case:'+place.case!.id)?[{value:'case:'+place.case.id,label:targetLabel('case:'+place.case.id,[place.case])}]:[])];

 const counts={personal:(documents.personal??[]).length,office:(documents.office??[]).length,financial:(documents.financial??[]).length,process:cases.length};
 // Documents waiting or being deleted leave the view at once; a failed deletion brings them back.
 const removing=new Set(movements.filter(item=>item.kind==='delete'&&item.state!=='failed'&&item.clientId===client.id).map(item=>item.document!.id));
 const shown=(folder==='all'?sections:sections.filter(section=>section.id===folder)).map(section=>removing.size?{...section,items:section.items.filter(item=>!removing.has(item.id))}:section);
 const visibleFiles=shown.flatMap(section=>section.items);
 // Selectable documents in screen order (references of a process stay out), for Shift ranges and Ctrl+A.
 const selectable=shown.filter(section=>!('references' in section)).flatMap(section=>section.items);
 const chosen=selectable.filter(item=>selected.has(item.id));
 function select(item:ClientDocument,event:React.MouseEvent|React.KeyboardEvent){
  const ids=selectable.map(entry=>entry.id);
  if(event.shiftKey&&anchor.current&&ids.includes(anchor.current)){
   const [from,to]=[ids.indexOf(anchor.current),ids.indexOf(item.id)].sort((a,b)=>a-b);
   const range=ids.slice(from,to+1);
   setSelected(current=>new Set([...(event.ctrlKey||event.metaKey?current:[]),...range]));
   return;
  }
  anchor.current=item.id;
  if(event.ctrlKey||event.metaKey)setSelected(current=>{const next=new Set(current);if(next.has(item.id))next.delete(item.id);else next.add(item.id);return next;});
  else setSelected(new Set([item.id]));
 }
 function keys(event:React.KeyboardEvent){
  if((event.target as HTMLElement).closest('input,textarea,[role="combobox"],dialog'))return;
  if(event.key==='Escape'&&selected.size){setSelected(new Set());return;}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'&&selectable.length){event.preventDefault();setSelected(new Set(selectable.map(item=>item.id)));return;}
  if(event.key==='Delete'&&chosen.length&&!busy){event.preventDefault();setDeleting(chosen);}
 }
 return <section className="client-folder" aria-label={`Documentos de ${client.name}`} {...dragProps()}
  onDragEnter={event=>{if(event.dataTransfer.types.includes('Files'))dragDepth.current++;}}
  onDragLeave={()=>{dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setDropTarget(null);}}>
  <header className="client-folder-header">
   <Button variant="text" className="client-folder-back" onClick={place.case?()=>setPlace({case:null}):onBack}><Icon name="chevron-left"/>{place.case?'Voltar à pasta do cliente':'Voltar aos clientes'}</Button>
   <div className="client-folder-identity">
    <span className="client-folder-avatar" aria-hidden="true">{initials(client.name)}</span>
    <div><h2>{client.name}</h2><p>{formatDocument(client.document,client.person_type)}{client.city?' · '+client.city:''}</p></div>
   </div>
   {place.case&&<nav aria-label="Local na pasta" className="client-folder-path">
    <button type="button" onClick={()=>setPlace({case:null})}>Documentos</button><span aria-hidden="true">/</span><span>Processos</span><span aria-hidden="true">/</span><span aria-current="page">{place.case.label}</span>
   </nav>}
  </header>
  {!place.case&&<nav className="folder-tabs" aria-label="Pastas do cliente">
   <button type="button" aria-pressed={folder==='all'} onClick={()=>setFolder('all')}><Icon name="folder"/><span>Todos</span><small>{counts.personal+counts.office+counts.financial}</small></button>
   {(Object.keys(folderLabels) as Exclude<Folder,'all'>[]).map(id=><button key={id} type="button" data-folder={id} aria-pressed={folder===id} onClick={()=>setFolder(id)} {...(id!=='process'?dragProps(id):{})}>
    <Icon name="folder"/><span>{folderLabels[id]}</span><small>{counts[id]}</small>
   </button>)}
  </nav>}
  <div className="client-folder-toolbar" role="toolbar" aria-label="Filtros dos documentos">
   <FormInput label="Pesquisar documentos" containerClassName="client-folder-search" value={search} maxLength={120} autoComplete="off" onChange={event=>setSearch(event.target.value)}/>
   <div className="client-folder-kinds" role="group" aria-label="Tipo de arquivo">
    <button type="button" aria-pressed={!kind} onClick={()=>setKind('')}>Todos</button>
    {documentKinds.map(item=><button key={item.id} type="button" aria-pressed={kind===item.id} onClick={()=>setKind(kind===item.id?'':item.id)}>{item.label}</button>)}
   </div>
   <div className="client-folder-actions">
    {chosen.length>0&&<div className="folder-selection" role="status">
     <span>{chosen.length} {chosen.length===1?'selecionado':'selecionados'}</span>
     <IconButton label={chosen.length===1?'Excluir o documento selecionado':`Excluir ${chosen.length} documentos selecionados`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>setDeleting(chosen)}/>
     <IconButton label="Limpar seleção" icon="close" disabled={busy} onClick={()=>setSelected(new Set())}/>
    </div>}
    <IconButton label="Ver em miniaturas" icon="grid" aria-pressed={view==='grid'} onClick={()=>setView('grid')}/>
    <IconButton label="Ver em lista" icon="list" aria-pressed={view==='list'} onClick={()=>setView('list')}/>
    {!place.case&&<IconButton label="Novo processo" icon="folder-plus" disabled={busy} onClick={()=>{const editor=newCaseEditor({id:profile.id,name:profile.name});
     setCaseEditor({...editor,clientFixed:true,fields:{...editor.fields,client_id:client.id},refs:{...editor.refs,client:{id:client.id,name:client.name}}});play('tap');}}/>}
    {place.case&&<IconButton label="Referenciar documentos" icon="paperclip" disabled={busy} onClick={()=>void openLinking()}/>}
    <IconButton label="Enviar documentos" icon="plus" className="settings-add" disabled={busy} onClick={()=>void choose()}/>
   </div>
  </div>
  <div className="client-folder-body" ref={body} aria-busy={loading} onKeyDown={keys}
   onPointerDown={event=>{
    if(event.button!==0||(event.target as HTMLElement).closest('.folder-card,.folder-list-row,button,a,input'))return;
    marquee.current={x:event.clientX,y:event.clientY,base:event.ctrlKey||event.metaKey?new Set(selected):new Set(),moved:false};
    event.currentTarget.setPointerCapture(event.pointerId);
   }}
   onPointerMove={event=>{
    const start=marquee.current;if(!start)return;
    if(!start.moved&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<4)return;
    start.moved=true;
    const left=Math.min(start.x,event.clientX),top=Math.min(start.y,event.clientY),right=Math.max(start.x,event.clientX),bottom=Math.max(start.y,event.clientY);
    setBox({x:left,y:top,width:right-left,height:bottom-top});
    const next=new Set(start.base);
    for(const element of body.current?.querySelectorAll<HTMLElement>('[data-select-id]')??[]){
     const rect=element.getBoundingClientRect();
     if(rect.left<right&&rect.right>left&&rect.top<bottom&&rect.bottom>top)next.add(element.dataset.selectId!);
    }
    setSelected(next);
   }}
   onPointerUp={event=>{
    const start=marquee.current;marquee.current=null;setBox(null);
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
    // A click without dragging on an empty area clears the selection.
    if(start&&!start.moved&&!start.base.size)setSelected(new Set());
   }}
   onPointerCancel={()=>{marquee.current=null;setBox(null);}}>
   {box&&<div className="folder-marquee" aria-hidden="true" style={{left:box.x,top:box.y,width:box.width,height:box.height}}/>}
   {dropTarget&&<div className="folder-drop-hint" role="status">Solte para enviar para {dropTarget}</div>}
   {loading&&!Object.keys(documents).length?<SkeletonGroup label="Carregando documentos" className="folder-skeleton">{[0,1,2].map(index=><Skeleton key={index} height="96px"/>)}</SkeletonGroup>:<>
    {shown.map(section=><section key={section.id} className="folder-section" aria-labelledby={`folder-${section.id}`} {...(section.id==='references'?{}:dragProps(section.id))}>
     <h2 id={`folder-${section.id}`}>{section.label}<span>{section.items.length}</span></h2>
     {section.items.length?<DocumentItems items={section.items} {...itemProps} onUnlink={'references' in section?(item=>void unlink(item)):undefined}/>
      :'references' in section?<p className="folder-empty">Nenhum documento referenciado. Use “Referenciar documentos” para incluir documentos pessoais, do escritório ou financeiros sem duplicá-los.</p>
      :<button type="button" className="folder-dropzone" onClick={()=>void choose()}><Icon name="plus"/><span>{search||kind?empty:'Arraste arquivos para cá ou clique para enviar'}</span></button>}
    </section>)}
    {!place.case&&(folder==='all'||folder==='process')&&<section className="folder-section" aria-labelledby="folder-process">
     <h2 id="folder-process">Processos<span>{cases.length}</span></h2>
     {cases.length?<div className="folder-cases" role="list">{cases.map(item=><button key={item.id} type="button" role="listitem" className="folder-case" data-status={item.status} onClick={()=>setPlace({case:item})}>
      <Icon name="folder"/><span className="folder-name">{item.label}</span><span className="folder-case-count">{item.document_count} {item.document_count===1?'documento':'documentos'}</span>
     </button>)}</div>:<p className="folder-empty">Nenhuma pasta de processo. Crie uma para reunir os documentos de cada processo.</p>}
    </section>}
   </>}
  </div>

  {lastViewed!==null&&<Suspense fallback={null}><FileViewer open={viewing!==null&&!!visibleFiles[viewing]} items={visibleFiles} index={viewing??lastViewed} onIndex={setViewing} onClose={()=>setViewing(null)}
   onDownload={item=>void save(item as ClientDocument)}
   load={async item=>{const result=await bridge!.preview({id:item.id});return result.ok?result:{ok:false,message:result.code==='too_large'?'Arquivo grande demais para visualizar no aplicativo (acima de 50 MB). Baixe para abrir no computador.':messages[result.code]};}}/></Suspense>}

  {/* A process is its own folder: creating it here is the same as in Processos, with this client chosen. */}
  <CaseModal editor={caseEditor} onChange={next=>setCaseEditor(current=>current&&current.id===next.id?next:current)} onClose={()=>setCaseEditor(null)}
   onSaved={()=>{setCaseEditor(null);setNotice('Processo criado; a pasta dele já está disponível.');void load();}}/>

  <Modal open={!!linking} title="Referenciar documentos" size="text" busy={busy} onClose={()=>setLinking(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setLinking(null)}>Cancelar</Button><Button disabled={busy} onClick={()=>void saveLinks()}>{busy?'Salvando…':'Salvar referências'}</Button></>}>
   {linking&&<div className="folder-link-list">
    {!linking.options.length&&<p className="folder-empty">Não há documentos pessoais, do escritório ou financeiros para referenciar.</p>}
    {linking.options.map(item=><label key={item.id} className="user-flag">
     <input type="checkbox" checked={linking.selected.has(item.id)} disabled={busy} onChange={event=>setLinking(current=>{if(!current)return current;const selected=new Set(current.selected);if(event.target.checked)selected.add(item.id);else selected.delete(item.id);return {...current,selected};})}/>
     {item.name}<small>{documentCategories.find(category=>category.id===item.category)?.label}</small>
    </label>)}
   </div>}
  </Modal>

  <Modal open={!!sending} title="Enviar documentos" size="short" onClose={()=>setSending(null)}
   footer={<><Button variant="text" onClick={()=>{const chosen=sending;setSending(null);if(chosen)send(chosen.files,chosen.section);}}>Só enviar</Button>
    <Button onClick={()=>{const chosen=sending;setSending(null);if(chosen)treat(chosen.files);}}>Tratar e salvar</Button></>}>
   <p>{sending?.files.length===1?sending.files[0]!.name:`${sending?.files.length??0} arquivos`}</p>
   <p>Tratar e salvar: a Sophia junta frente e verso, corrige a rotação, converte em PDF e guarda cada documento na pasta certa, com o contexto lido. Os arquivos que não são PDF nem imagem vão como estão.</p>
   <p>Só enviar: guarda os arquivos como estão{sending?.section?' nesta pasta':''}.</p>
  </Modal>
  <Modal open={!!editing} title="Editar documento" size="fields" busy={busy} onClose={()=>setEditing(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setEditing(null)}>Cancelar</Button><Button disabled={busy||!editing?.title.trim()||!editing.target} onClick={()=>void change()}>{busy?'Salvando…':'Salvar'}</Button></>}>
   {editing&&<form className="modal-form" onSubmit={event=>{event.preventDefault();void change();}}>
    <FormInput label="Título do documento" autoFocus data-modal-autofocus="" maxLength={120} value={editing.title} disabled={busy} autoComplete="off" onChange={event=>setEditing({...editing,title:event.target.value})}/>
    <SearchableSelect label="Pasta do documento" disabled={busy} selected={folderOptions.find(option=>option.value===editing.target)}
     loadOptions={async search=>({options:folderOptions.filter(option=>option.label.toLowerCase().includes(search.trim().toLowerCase())),nextOffset:null})}
     onChange={option=>{if(option?.value)setEditing({...editing,target:option.value});}}/>
   </form>}
  </Modal>

  <Modal open={!!deleting} size="confirm" title={deleting&&deleting.length>1?`Excluir ${deleting.length} documentos?`:'Excluir documento?'} busy={busy} onClose={()=>setDeleting(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={remove}>Excluir definitivamente</Button></>}>
   <p>{deleting?.length===1?deleting[0]!.name:`${deleting?.length??0} documentos selecionados`}</p><p>{deleting&&deleting.length>1?'Os arquivos serão apagados':'O arquivo será apagado'} do armazenamento e de todos os processos que {deleting&&deleting.length>1?'os':'o'} referenciam.</p>
  </Modal>
 </section>;
}
