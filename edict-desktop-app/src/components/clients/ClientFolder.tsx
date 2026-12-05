import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {UserProfile} from '../../../shared/profile';
import {formatDocument,type Client} from '../../../shared/clients';
import {documentCategories,documentKind,documentKinds,formatBytes,type ChosenFile,type ClientCase,type ClientDocument,type DocumentCategory,type DocumentFailure,type DocumentKind,type PreviewFile} from '../../../shared/client-documents';
import {Button,FormInput,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useTimedNotice} from '../useTimedNotice';
import '../documents/clients.css';
import './client-folder.css';

const PdfViewer=lazy(()=>import('../documents/PdfViewer'));
const messages:Record<DocumentFailure,string>={
 denied:'Seu papel não permite esta ação nos documentos.',validation:'Confira o título e a pasta do documento.',not_found:'Documento ou pasta não encontrado. Atualize a página.',
 conflict:'Já existe um documento com esse nome nesta pasta. Tente novamente.',too_large:'O arquivo é grande demais para esta ação (envio até 2 GB; pré-visualização até 50 MB).',
 unsupported:'Este tipo de arquivo não é aceito.',unavailable:'Não foi possível acessar os documentos. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
type Place={case:ClientCase|null};
interface Pending {file:ChosenFile;title:string;target:string;state:'ready'|'sending'|'sent'|'failed';error?:string}
const titleFrom=(name:string)=>name.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').trim().slice(0,120)||'Documento';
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

function DocumentItems({items,view,admin,busy,onOpen,onSave,onEdit,onInactivate,onDelete,onUnlink}:{items:ClientDocument[];view:'grid'|'list';admin:boolean;busy:boolean;
 onOpen(item:ClientDocument):void;onSave(item:ClientDocument):void;onEdit(item:ClientDocument):void;onInactivate(item:ClientDocument):void;onDelete(item:ClientDocument):void;onUnlink?(item:ClientDocument):void}){
 const actions=(item:ClientDocument)=><div className="folder-item-actions">
  <IconButton size="xs" label={`Baixar ${item.name}`} icon="download" variant="blue-hover" disabled={busy} onClick={()=>onSave(item)}/>
  {!onUnlink&&<IconButton size="xs" label={`Editar ${item.name}`} icon="edit" variant="blue-hover" disabled={busy||item.status!=='active'} onClick={()=>onEdit(item)}/>}
  {onUnlink?<IconButton size="xs" label={`Remover referência de ${item.name}`} icon="close" variant="danger-hover" disabled={busy} onClick={()=>onUnlink(item)}/>
   :<IconButton size="xs" label={`Inativar ${item.name}`} icon="pause" variant="danger-hover" disabled={busy||item.status!=='active'} onClick={()=>onInactivate(item)}/>}
  {admin&&!onUnlink&&<IconButton size="xs" label={`Excluir ${item.name}`} icon="trash" variant="danger-hover" disabled={busy} onClick={()=>onDelete(item)}/>}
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

export default function ClientFolder({client,profile,onBack}:{client:Client;profile:UserProfile;onBack():void}){
 const {play}=useExperience(),alive=useRef(false);
 const [place,setPlace]=useState<Place>({case:null});
 const [view,setView]=useState<'grid'|'list'>('grid'),[search,setSearch]=useState(''),[kind,setKind]=useState<DocumentKind|''>('');
 const [documents,setDocuments]=useState<Record<string,ClientDocument[]>>({}),[cases,setCases]=useState<ClientCase[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useTimedNotice();
 const [preview,setPreview]=useState<{item:ClientDocument;file:PreviewFile|null;url:string|null;error:string}|null>(null);
 const [uploads,setUploads]=useState<Pending[]|null>(null),[caseEditor,setCaseEditor]=useState<string|null>(null),[deleting,setDeleting]=useState<ClientDocument|null>(null);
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

 async function open(item:ClientDocument){
  setPreview({item,file:null,url:null,error:''});
  const result=await bridge?.preview({id:item.id});
  if(!alive.current)return;
  if(!result?.ok){setPreview(current=>current&&current.item.id===item.id?{...current,error:messages[result?.code??'unavailable']}:current);return;}
  const url=documentKind(result.data.mimeType)==='pdf'?null:URL.createObjectURL(new Blob([Uint8Array.from(result.data.bytes)],{type:result.data.mimeType}));
  setPreview(current=>current&&current.item.id===item.id?{...current,file:result.data,url}:current);
 }
 function closePreview(){if(preview?.url)URL.revokeObjectURL(preview.url);setPreview(null);}
 async function save(item:ClientDocument){
  const result=await bridge?.save({id:item.id});
  if(!alive.current)return;
  if(result?.ok){if(result.data.saved){setNotice('Documento salvo no computador.');play('success');}}else fail(result?.code??'unavailable');
 }
 async function inactivate(item:ClientDocument){
  if(busy)return;setBusy(true);setError('');
  try{const result=await bridge?.setStatus({id:item.id,status:'inactive'});if(!alive.current)return;
   if(result?.ok){setNotice('Documento inativado.');play('success');await load();}else fail(result?.code??'unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setError('');
  try{const result=await bridge?.remove({id:deleting.id});if(!alive.current)return;
   if(result?.ok){setDeleting(null);setNotice('Documento excluído.');play('success');await load();}else fail(result?.code??'unavailable');}
  finally{if(alive.current)setBusy(false);}
 }
 async function choose(){
  const result=await bridge?.choose();
  if(!alive.current||!result)return;
  if(!result.ok){fail(result.code);return;}
  if(!result.data.length)return;
  const target=place.case?'case:'+place.case.id:'personal';
  setUploads(result.data.map(file=>({file,title:titleFrom(file.name),target,state:'ready'})));play('tap');
 }
 async function send(){
  if(!uploads||busy)return;setBusy(true);play('submit');
  let sent=0;
  for(const [index,item] of uploads.entries()){
   if(item.state==='sent')continue;
   setUploads(current=>current&&current.map((entry,position)=>position===index?{...entry,state:'sending',error:undefined}:entry));
   const caseId=item.target.startsWith('case:')?item.target.slice(5):null;
   const result=await bridge!.upload({token:item.file.token,clientId:client.id,category:caseId?'process':item.target as DocumentCategory,caseId,title:item.title});
   if(!alive.current)return;
   if(result.ok)sent++;
   setUploads(current=>current&&current.map((entry,position)=>position===index?{...entry,state:result.ok?'sent':'failed',error:result.ok?undefined:messages[result.code]}:entry));
  }
  setBusy(false);
  if(sent){setNotice(sent===1?'Documento enviado.':`${sent} documentos enviados.`);play('success');await load();}
  setUploads(current=>current&&current.every(entry=>entry.state==='sent')?null:current);
 }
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
 const itemProps={view,admin:profile.isAdmin,busy,onOpen:(item:ClientDocument)=>void open(item),onSave:(item:ClientDocument)=>void save(item),
  onEdit:(item:ClientDocument)=>{setEditing({item,title:item.title,target:item.category==='process'&&item.case_id?'case:'+item.case_id:item.category});play('tap');},onInactivate:(item:ClientDocument)=>void inactivate(item),onDelete:(item:ClientDocument)=>setDeleting(item)};
 const sections=useMemo(()=>place.case
  ?[{id:'process',label:'Documentos do processo',items:documents.process??[]},{id:'references',label:'Documentos referenciados',items:documents.references??[],references:true}]
  :documentCategories.filter(category=>category.id!=='process').map(category=>({id:category.id,label:category.label,items:documents[category.id]??[]})),[place.case,documents]);
 const empty=search||kind?'Nenhum documento encontrado para estes filtros.':'Nenhum documento nesta pasta.';
 const tabTargets=[...documentCategories.filter(item=>item.id!=='process').map(item=>({value:item.id as string,label:item.label})),...cases.filter(item=>item.status==='active').map(item=>({value:'case:'+item.id,label:'Processo · '+item.name}))];

 return <section className="client-folder" aria-label={`Documentos de ${client.name}`}>
  <header className="client-folder-header">
   <Button variant="text" className="client-folder-back" onClick={place.case?()=>setPlace({case:null}):onBack}><Icon name="chevron-left"/>{place.case?'Voltar à pasta do cliente':'Voltar aos clientes'}</Button>
   <nav aria-label="Local na pasta" className="client-folder-path">
    <button type="button" onClick={()=>setPlace({case:null})} aria-current={place.case?undefined:'page'}>{client.name} · {formatDocument(client.document,client.person_type)}</button>
    {place.case&&<><span aria-hidden="true">/</span><span>Processos</span><span aria-hidden="true">/</span><span aria-current="page">{place.case.name}</span></>}
   </nav>
  </header>
  <div className="client-folder-toolbar" role="toolbar" aria-label="Filtros dos documentos">
   <FormInput label="Pesquisar documentos" containerClassName="client-folder-search" value={search} maxLength={120} autoComplete="off" onChange={event=>setSearch(event.target.value)}/>
   <div className="client-folder-kinds" role="group" aria-label="Tipo de arquivo">
    <button type="button" aria-pressed={!kind} onClick={()=>setKind('')}>Todos</button>
    {documentKinds.map(item=><button key={item.id} type="button" aria-pressed={kind===item.id} onClick={()=>setKind(kind===item.id?'':item.id)}>{item.label}</button>)}
   </div>
   <div className="client-folder-actions">
    <IconButton label="Ver em miniaturas" icon="grid" aria-pressed={view==='grid'} variant={view==='grid'?'blue-hover':undefined} onClick={()=>setView('grid')}/>
    <IconButton label="Ver em lista" icon="list" aria-pressed={view==='list'} onClick={()=>setView('list')}/>
    {!place.case&&<IconButton label="Nova pasta de processo" icon="folder-plus" disabled={busy} onClick={()=>setCaseEditor('')}/>}
    {place.case&&<IconButton label="Referenciar documentos" icon="paperclip" disabled={busy} onClick={()=>void openLinking()}/>}
    <IconButton label="Enviar documentos" icon="plus" className="settings-add" disabled={busy} onClick={()=>void choose()}/>
   </div>
  </div>
  {error&&<p className="settings-error" role="alert">{error}</p>}
  {notice&&<p className="settings-notice settings-feedback" role="status">{notice}</p>}
  <div className="client-folder-body" aria-busy={loading}>
   {loading&&!Object.keys(documents).length?<SkeletonGroup label="Carregando documentos" className="folder-skeleton">{[0,1,2].map(index=><Skeleton key={index} height="96px"/>)}</SkeletonGroup>:<>
    {sections.map(section=><section key={section.id} className="folder-section" aria-labelledby={`folder-${section.id}`}>
     <h2 id={`folder-${section.id}`}>{section.label}<span>{section.items.length}</span></h2>
     {section.items.length?<DocumentItems items={section.items} {...itemProps} onUnlink={'references' in section?(item=>void unlink(item)):undefined}/>:<p className="folder-empty">{'references' in section?'Nenhum documento referenciado. Use “Referenciar documentos” para incluir documentos pessoais, do escritório ou financeiros sem duplicá-los.':empty}</p>}
    </section>)}
    {!place.case&&<section className="folder-section" aria-labelledby="folder-process">
     <h2 id="folder-process">Processos<span>{cases.length}</span></h2>
     {cases.length?<div className="folder-cases" role="list">{cases.map(item=><button key={item.id} type="button" role="listitem" className="folder-case" data-status={item.status} onClick={()=>setPlace({case:item})}>
      <Icon name="folder"/><span className="folder-name">{item.name}</span><span className="folder-case-count">{item.document_count} {item.document_count===1?'documento':'documentos'}</span>
     </button>)}</div>:<p className="folder-empty">Nenhuma pasta de processo. Crie uma para reunir os documentos de cada processo.</p>}
    </section>}
   </>}
  </div>

  <Modal open={!!preview} title={preview?.item.name??'Documento'} size="text" onClose={closePreview}
   footer={<><Button variant="text" onClick={closePreview}>Fechar</Button>{preview&&<Button onClick={()=>void save(preview.item)}>Baixar</Button>}</>}>
   {preview&&(preview.error?<p className="settings-error" role="alert">{preview.error}</p>:!preview.file?<Skeleton height="320px"/>
    :documentKind(preview.file.mimeType)==='pdf'?<Suspense fallback={<Skeleton height="320px"/>}><PdfViewer file={preview.file} onClose={closePreview} onDownload={()=>void save(preview.item)}/></Suspense>
    :documentKind(preview.file.mimeType)==='image'?<img className="folder-preview-media" src={preview.url!} alt={preview.item.name}/>
    :documentKind(preview.file.mimeType)==='video'?<video className="folder-preview-media" src={preview.url!} controls/>
    :documentKind(preview.file.mimeType)==='audio'?<audio className="folder-preview-audio" src={preview.url!} controls/>
    :<p>A pré-visualização deste tipo de arquivo não está disponível. Use Baixar para abrir no computador.</p>)}
  </Modal>

  <Modal open={!!uploads} title="Enviar documentos" size="text" busy={busy} onClose={()=>{if(!busy)setUploads(null);}}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setUploads(null)}>Cancelar</Button><Button disabled={busy||!uploads?.some(item=>item.state!=='sent'&&item.title.trim())} onClick={()=>void send()}>{busy?'Enviando…':'Enviar'}</Button></>}>
   {uploads&&<div className="folder-uploads">
    <p className="folder-upload-hint">O nome final segue o padrão “{formatDocument(client.document,client.person_type)} - Título”. Informe o título e a pasta de cada arquivo.</p>
    {uploads.map((item,index)=><div key={item.file.token} className="folder-upload-row" data-state={item.state}>
     <span className="folder-upload-file">{item.file.name} · {formatBytes(item.file.size)}</span>
     <FormInput label={`Título de ${item.file.name}`} value={item.title} maxLength={120} disabled={busy||item.state==='sent'} autoComplete="off" onChange={event=>setUploads(current=>current&&current.map((entry,position)=>position===index?{...entry,title:event.target.value}:entry))}/>
     <label className="folder-upload-target"><span className="sr-only">Pasta de {item.file.name}</span>
      <select value={item.target} disabled={busy||item.state==='sent'} onChange={event=>setUploads(current=>current&&current.map((entry,position)=>position===index?{...entry,target:event.target.value}:entry))}>
       {tabTargets.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
       {place.case&&!tabTargets.some(option=>option.value==='case:'+place.case!.id)&&<option value={'case:'+place.case.id}>{targetLabel('case:'+place.case.id,[place.case])}</option>}
      </select>
     </label>
     <span className="folder-upload-state" role="status">{item.state==='sending'?'Enviando…':item.state==='sent'?'Enviado':item.state==='failed'?item.error:''}</span>
    </div>)}
   </div>}
  </Modal>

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
   footer={<><Button variant="text" disabled={busy} onClick={()=>setEditing(null)}>Cancelar</Button><Button disabled={busy||!editing?.title.trim()} onClick={()=>void change()}>{busy?'Salvando…':'Salvar'}</Button></>}>
   {editing&&<form className="modal-form" onSubmit={event=>{event.preventDefault();void change();}}>
    <FormInput label="Título do documento" autoFocus data-modal-autofocus="" maxLength={120} value={editing.title} disabled={busy} autoComplete="off" onChange={event=>setEditing({...editing,title:event.target.value})}/>
    <label className="folder-upload-target"><span className="sr-only">Pasta do documento</span>
     <select value={editing.target} disabled={busy} onChange={event=>setEditing({...editing,target:event.target.value})}>
      {tabTargets.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
      {place.case&&!tabTargets.some(option=>option.value==='case:'+place.case!.id)&&<option value={'case:'+place.case.id}>{targetLabel('case:'+place.case.id,[place.case])}</option>}
     </select>
    </label>
   </form>}
  </Modal>

  <Modal open={!!deleting} size="confirm" title="Excluir documento?" busy={busy} onClose={()=>setDeleting(null)}
   footer={<><Button variant="text" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>void remove()}>Excluir definitivamente</Button></>}>
   <p>{deleting?.name}</p><p>O arquivo será apagado do armazenamento e de todos os processos que o referenciam.</p>
  </Modal>
 </section>;
}
