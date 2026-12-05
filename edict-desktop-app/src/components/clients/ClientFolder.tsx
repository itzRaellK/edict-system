import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {formatDocument,type Client} from '../../../shared/clients';
import {documentCategories,documentKind,documentKinds,formatBytes,type ChosenFile,type ClientCase,type ClientDocument,type DocumentCategory,type DocumentFailure,type DocumentKind,type PreviewFile} from '../../../shared/client-documents';
import {Button,FormInput,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useTimedNotice} from '../useTimedNotice';
import {SearchableSelect} from '../data/SearchableSelect';
import {uploads} from './upload-queue';
import './client-folder.css';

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
const targetLabel=(target:string,cases:ClientCase[])=>target.startsWith('case:')?'Processo · '+(cases.find(item=>'case:'+item.id===target)?.name??''):documentCategories.find(item=>item.id===target)?.label??'';

/** Small stored previews (images, PDFs, videos) load lazily when the card appears; other files show their type. */
function Thumbnail({document:item}:{document:ClientDocument}){
 const kind=documentKind(item.mime_type),[url,setUrl]=useState<string|null>(null),box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!item.has_thumbnail||!box.current)return;
  let active=true,created:string|null=null;
  const observer=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;observer.disconnect();
   void window.edict?.clientDocuments.thumbnail({id:item.id}).then(result=>{
    if(!active||!result.ok)return;created=URL.createObjectURL(new Blob([Uint8Array.from(result.data)],{type:'image/jpeg'}));setUrl(created);
   });
  });
  observer.observe(box.current);
  return()=>{active=false;observer.disconnect();if(created)URL.revokeObjectURL(created);};
 },[item.id,item.has_thumbnail]);
 const extension=/\.([^.]+)$/.exec(item.name)?.[1]?.toUpperCase()??'';
 return <div className="folder-thumb" ref={box} data-kind={kind}>
  {url?<img src={url} alt=""/>:<><Icon name="document"/><span>{extension}</span></>}
 </div>;
}

function DocumentItems({items,view,busy,onOpen,onSave,onEdit,onDelete,onUnlink}:{items:ClientDocument[];view:'grid'|'list';busy:boolean;
 onOpen(item:ClientDocument):void;onSave(item:ClientDocument):void;onEdit(item:ClientDocument):void;onDelete(item:ClientDocument):void;onUnlink?(item:ClientDocument):void}){
 const actions=(item:ClientDocument)=><div className="folder-item-actions">
  <IconButton size="xs" label={`Baixar ${item.name}`} icon="download" variant="blue-hover" disabled={busy} onClick={()=>onSave(item)}/>
  {!onUnlink&&<IconButton size="xs" label={`Editar ${item.name}`} icon="edit" variant="blue-hover" disabled={busy||item.status!=='active'} onClick={()=>onEdit(item)}/>}
  {onUnlink&&<IconButton size="xs" label={`Remover referência de ${item.name}`} icon="close" variant="danger-hover" disabled={busy} onClick={()=>onUnlink(item)}/>}
  {!onUnlink&&<IconButton size="xs" label={`Excluir ${item.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>onDelete(item)}/>}
 </div>;
 if(view==='list')return <div className="folder-list" role="list">{items.map(item=><div key={item.id} role="listitem" className="folder-list-row" data-status={item.status}>
  <button type="button" className="folder-list-open" onClick={()=>onOpen(item)}><Icon name="document"/><span className="folder-name">{item.name}</span></button>
  <span>{documentKinds.find(kind=>kind.id===documentKind(item.mime_type))?.label}</span><span>{formatBytes(item.byte_size)}</span>
  <span>{new Date(item.created_at).toLocaleDateString('pt-BR')}</span><span>{item.uploaded_by?.name??'—'}</span>{actions(item)}
 </div>)}</div>;
 return <div className="folder-grid" role="list">{items.map(item=><div key={item.id} role="listitem" className="folder-card" data-status={item.status}>
  <button type="button" className="folder-card-open" onClick={()=>onOpen(item)} aria-label={`Abrir ${item.name}`}><Thumbnail document={item}/><span className="folder-name">{item.name}</span></button>
  <div className="folder-card-meta"><span>{formatBytes(item.byte_size)}</span>{actions(item)}</div>
 </div>)}</div>;
}

export default function ClientFolder({client,onBack}:{client:Client;onBack():void}){
 const {play}=useExperience(),alive=useRef(false);
 const [place,setPlace]=useState<Place>({case:null});
 const [view,setView]=useState<'grid'|'list'>('grid'),[search,setSearch]=useState(''),[kind,setKind]=useState<DocumentKind|''>('');
 const [documents,setDocuments]=useState<Record<string,ClientDocument[]>>({}),[cases,setCases]=useState<ClientCase[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useTimedNotice();
 // Index of the open file within the files currently shown; the viewer moves between them.
 const [viewing,setViewing]=useState<number|null>(null),[lastViewed,setLastViewed]=useState<number|null>(null);
 useEffect(()=>{if(viewing!==null)setLastViewed(viewing);},[viewing]);
 const [caseEditor,setCaseEditor]=useState<string|null>(null),[deleting,setDeleting]=useState<ClientDocument|null>(null);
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
  }catch(reason){if(alive.current&&request===generation.current)setError(messages[(reason as Error).message as DocumentFailure]??messages.unavailable);}
  finally{if(alive.current&&request===generation.current)setLoading(false);}
 },[bridge,client.id,place.case,search,kind]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),search?250:0);return()=>clearTimeout(timer);},[load,search]);
 function fail(code:DocumentFailure){setError(messages[code]);play('error');}

 function open(item:ClientDocument){const index=visibleFiles.findIndex(entry=>entry.id===item.id);setViewing(index<0?null:index);play('tap');}
 async function save(item:ClientDocument){
  const result=await bridge?.save({id:item.id});
  if(!alive.current)return;
  if(result?.ok){if(result.data.saved){setNotice('Documento salvo no computador.');play('success');}}else fail(result?.code??'unavailable');
 }
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setError('');
  try{const result=await bridge?.remove({id:deleting.id});if(!alive.current)return;
   if(result?.ok){setDeleting(null);setNotice('Documento excluído.');play('success');await load();}else fail(result?.code??'unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 /** Where a new file goes: the open process, the folder being shown or, from Todos, Pessoais. */
 function targetFor(section?:string){
  if(place.case)return {category:'process' as const,caseId:place.case.id,folderLabel:'Processo · '+place.case.name};
  const category=(section&&section!=='process'?section:folder==='all'||folder==='process'?'personal':folder) as Exclude<DocumentCategory,'process'>;
  return {category,caseId:null,folderLabel:folderLabels[category]};
 }
 function enqueue(files:ChosenFile[],section?:string){
  if(!files.length)return;
  uploads.enqueue(files,{clientId:client.id,clientName:client.name,...targetFor(section)});play('tap');
 }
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
 async function saveCase(name:string){
  if(busy||!name.trim())return;setBusy(true);setError('');
  try{const result=await bridge?.saveCase({id:null,clientId:client.id,name,matterTypeId:null});if(!alive.current)return;
   if(result?.ok){setCaseEditor(null);setNotice('Pasta de processo criada.');play('success');await load();}else fail(result?.code??'unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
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
  onEdit:(item:ClientDocument)=>{setEditing({item,title:item.title,target:item.category==='process'&&item.case_id?'case:'+item.case_id:item.category});play('tap');},onDelete:(item:ClientDocument)=>setDeleting(item)};
 const sections=useMemo(()=>place.case
  ?[{id:'process',label:'Documentos do processo',items:documents.process??[]},{id:'references',label:'Documentos referenciados',items:documents.references??[],references:true}]
  :documentCategories.filter(category=>category.id!=='process').map(category=>({id:category.id,label:category.label,items:documents[category.id]??[]})),[place.case,documents]);
 const empty=search||kind?'Nenhum documento encontrado para estes filtros.':'Nenhum documento nesta pasta.';
 const tabTargets=[...documentCategories.filter(item=>item.id!=='process').map(item=>({value:item.id as string,label:item.label})),...cases.filter(item=>item.status==='active').map(item=>({value:'case:'+item.id,label:'Processo · '+item.name}))];
 const folderOptions=[...tabTargets,...(place.case&&!tabTargets.some(option=>option.value==='case:'+place.case!.id)?[{value:'case:'+place.case.id,label:targetLabel('case:'+place.case.id,[place.case])}]:[])];

 const counts={personal:(documents.personal??[]).length,office:(documents.office??[]).length,financial:(documents.financial??[]).length,process:cases.length};
 const shown=folder==='all'?sections:sections.filter(section=>section.id===folder);
 const visibleFiles=shown.flatMap(section=>section.items);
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
    <button type="button" onClick={()=>setPlace({case:null})}>Documentos</button><span aria-hidden="true">/</span><span>Processos</span><span aria-hidden="true">/</span><span aria-current="page">{place.case.name}</span>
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
    <IconButton label="Ver em miniaturas" icon="grid" aria-pressed={view==='grid'} onClick={()=>setView('grid')}/>
    <IconButton label="Ver em lista" icon="list" aria-pressed={view==='list'} onClick={()=>setView('list')}/>
    {!place.case&&<IconButton label="Nova pasta de processo" icon="folder-plus" disabled={busy} onClick={()=>setCaseEditor('')}/>}
    {place.case&&<IconButton label="Referenciar documentos" icon="paperclip" disabled={busy} onClick={()=>void openLinking()}/>}
    <IconButton label="Enviar documentos" icon="plus" className="settings-add" disabled={busy} onClick={()=>void choose()}/>
   </div>
  </div>
  {error&&<p className="settings-error" role="alert">{error}</p>}
  {notice&&<p className="settings-notice settings-feedback" role="status">{notice}</p>}
  <div className="client-folder-body" aria-busy={loading}>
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
      <Icon name="folder"/><span className="folder-name">{item.name}</span><span className="folder-case-count">{item.document_count} {item.document_count===1?'documento':'documentos'}</span>
     </button>)}</div>:<p className="folder-empty">Nenhuma pasta de processo. Crie uma para reunir os documentos de cada processo.</p>}
    </section>}
   </>}
  </div>

  {lastViewed!==null&&<Suspense fallback={null}><FileViewer open={viewing!==null&&!!visibleFiles[viewing]} items={visibleFiles} index={viewing??lastViewed} onIndex={setViewing} onClose={()=>setViewing(null)}
   onDownload={item=>void save(item as ClientDocument)}
   load={async item=>{const result=await bridge!.preview({id:item.id});return result.ok?result:{ok:false,message:result.code==='too_large'?'Arquivo grande demais para visualizar no aplicativo (acima de 50 MB). Baixe para abrir no computador.':messages[result.code]};}}/></Suspense>}

  <Modal open={caseEditor!==null} title="Nova pasta de processo" size="fields" busy={busy} onClose={()=>setCaseEditor(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setCaseEditor(null)}>Cancelar</Button><Button disabled={busy||!caseEditor?.trim()} onClick={()=>void saveCase(caseEditor??'')}>{busy?'Criando…':'Criar'}</Button></>}>
   <form className="modal-form" onSubmit={event=>{event.preventDefault();void saveCase(caseEditor??'');}}>
    <FormInput label="Nome da pasta do processo" autoFocus data-modal-autofocus="" maxLength={160} value={caseEditor??''} disabled={busy} autoComplete="off" onChange={event=>setCaseEditor(event.target.value)}/>
   </form>
  </Modal>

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

  <Modal open={!!editing} title="Editar documento" size="fields" busy={busy} onClose={()=>setEditing(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setEditing(null)}>Cancelar</Button><Button disabled={busy||!editing?.title.trim()||!editing.target} onClick={()=>void change()}>{busy?'Salvando…':'Salvar'}</Button></>}>
   {editing&&<form className="modal-form" onSubmit={event=>{event.preventDefault();void change();}}>
    <FormInput label="Título do documento" autoFocus data-modal-autofocus="" maxLength={120} value={editing.title} disabled={busy} autoComplete="off" onChange={event=>setEditing({...editing,title:event.target.value})}/>
    <SearchableSelect label="Pasta do documento" disabled={busy} selected={folderOptions.find(option=>option.value===editing.target)}
     loadOptions={async search=>({options:folderOptions.filter(option=>option.label.toLowerCase().includes(search.trim().toLowerCase())),nextOffset:null})}
     onChange={option=>{if(option?.value)setEditing({...editing,target:option.value});}}/>
   </form>}
  </Modal>

  <Modal open={!!deleting} size="confirm" title="Excluir documento?" busy={busy} onClose={()=>setDeleting(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}>
   <p>{deleting?.name}</p><p>O arquivo será apagado do armazenamento e de todos os processos que o referenciam.</p>
  </Modal>
 </section>;
}
