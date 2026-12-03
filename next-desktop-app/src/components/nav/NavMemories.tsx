import {useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import type {MemoryRecord,MemoryScope,NavBridge} from '../../../shared/nav';
import {canTrainNav,type UserProfile} from '../../../shared/profile';
import {WorkspacePage} from '../WorkspacePage';
import {Modal} from '../Modal';
import {StatusChip} from '../StatusChip';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {useInfiniteData} from '../data/useInfiniteData';
import {TableFilters} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import './memories.css';

export function NavMemories({open,onClose,nav,onChange,profile}:{open:boolean;onClose():void;nav:NavBridge;onChange(record:MemoryRecord):void;profile:UserProfile}){
 const trainer=canTrainNav(profile),{play}=useExperience();
 const [scope,setScope]=useState<MemoryScope>(()=>location.hash.endsWith('/escritorio')?'organization':'personal'),[search,setSearch]=useState(''),[query,setQuery]=useState('');
 const [selected,setSelected]=useState<SelectedOption|undefined>();
 const state=selected?(selected.value==='confirmed'?'confirmed':'pending'):undefined;
 const [editor,setEditor]=useState<{record:MemoryRecord;fresh:boolean}|null>(null),[content,setContent]=useState('');
 const [detailLoading,setDetailLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[removing,setRemoving]=useState<MemoryRecord|null>(null);
 const generation=useRef(0),formId=useId();
 useEffect(()=>{const change=()=>{if(location.hash.startsWith('#/inicio/memorias/'))setScope(location.hash.endsWith('/escritorio')?'organization':'personal');};window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);},[]);
 useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),250);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{generation.current++;setEditor(null);setDetailLoading(false);setError('');return()=>{generation.current++;};},[open,scope]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await nav.memories({scope,search:query,...(state?{state}:{}),...(after?{after}:{} )});
  if(!result.ok)throw new Error(result.code==='update_required'?'Reabra o Next para carregar a atualização.':'Não foi possível carregar as memórias.');
  return {rows:result.data.items,nextCursor:result.data.nextCursor};
 },[nav,scope,query,state]);
 const matches=(item:MemoryRecord)=>(item.scope??'personal')===scope&&(!state||(state==='confirmed')===item.confirmed)&&(!query||item.truncated||item.content.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const data=useInfiniteData(loader,open,matches);
 const canEdit=(item:MemoryRecord)=>(item.scope??'personal')==='personal'||trainer||(!item.confirmed&&(!item.ownerId||item.ownerId===profile.id));
 const reconcile=(record:MemoryRecord)=>{if(record.status==='inactive')data.remove(record.id);else data.upsert([{...record,content:record.content.slice(0,240),truncated:record.content.length>240}]);onChange(record);};
 async function read(item:MemoryRecord){
  const current=++generation.current;setEditor({record:item,fresh:false});setContent('');setDetailLoading(true);setError('');
  try{const response=await nav.getMemory({id:item.id});if(current!==generation.current)return;
   if(response.ok){setEditor({record:response.data,fresh:false});setContent(response.data.content);}else setError(response.code==='update_required'?'Reabra o Next para carregar a atualização.':'Não foi possível abrir a memória.');
  }finally{if(current===generation.current)setDetailLoading(false);}
 }
 function create(){generation.current++;setDetailLoading(false);setEditor({fresh:true,record:{id:crypto.randomUUID(),ownerId:profile.id,scope,content:'',confirmed:scope==='personal'||trainer,status:'active',updatedAt:new Date().toISOString(),sourceConversationId:null}});setContent('');setError('');}
 function back(){generation.current++;setEditor(null);setDetailLoading(false);setError('');}
 async function save(){if(!editor||busy||detailLoading||!content.trim())return;const current=generation.current;setBusy(true);try{
  const result=await nav.saveMemory({id:editor.record.id,scope:editor.record.scope??scope,content:content.trim(),...(!editor.fresh?{previousContent:editor.record.content}:{})});
  if(current!==generation.current)return;
  if(result.ok){reconcile(result.data);back();play('success');}else{setError(result.code==='memory_conflict'?'Esta memória mudou em outra sessão. Seu texto foi preservado.':result.code==='access_denied'?'Seu acesso para publicar esta memória foi alterado.':'Não foi possível salvar a memória.');play('error');}
 }finally{setBusy(false);}}
 async function change(record:MemoryRecord,action:'confirm'|'forget'){
  if(busy)return;setBusy(true);const current=generation.current;
  try{const result=await nav.setMemory({id:record.id,action});if(current!==generation.current)return;
   if(result.ok){reconcile(result.data);setRemoving(null);if(editor?.record.id===record.id)back();play('success');}else{setError('Não foi possível atualizar esta memória.');play('error');}
  }finally{setBusy(false);}
 }
 const options=useCallback(async(search:string)=>({options:[{value:'confirmed',label:'Confirmadas'},{value:'pending',label:'Sugestões'}].filter(item=>item.label.toLowerCase().includes(search.toLowerCase())),nextOffset:null}),[]);
 const columns=useMemo<readonly TableColumn<MemoryRecord>[]>(()=>[
  {key:'content',title:'Conteúdo',grow:3,render:item=><button className="memory-preview" type="button" onClick={()=>void read(item)}>{item.content}</button>},
  {key:'state',title:'Situação',render:item=><StatusChip status={item.confirmed?'active':'inactive'} activeLabel={scope==='organization'?'Publicada':'Confirmada'} inactiveLabel="Sugestão"/>},
  {key:'updated',title:'Atualizada em',kind:'date',render:item=>new Date(item.updatedAt).toLocaleString('pt-BR')},
  {key:'actions',title:'Ações',kind:'actions',render:item=><TableRowActions>
   {canEdit(item)&&<IconButton size="xs" variant="blue-hover" label={`Editar memória: ${item.content}`} icon="edit" onClick={()=>void read(item)}/>}
   {!item.confirmed&&(scope==='personal'||trainer)&&<IconButton size="xs" variant="blue-hover" label={scope==='organization'?'Publicar memória':'Confirmar memória'} icon="check" disabled={busy} onClick={()=>void change(item,'confirm')}/>}
   {canEdit(item)&&<IconButton size="xs" variant="danger-hover" label={`Esquecer memória: ${item.content}`} icon="trash" disabled={busy} onClick={()=>setRemoving(item)}/>}
  </TableRowActions>},
 ],[scope,trainer,profile.id,busy]);
 if(!open)return null;
 const editable=!!editor&&canEdit(editor.record),office=(editor?.record.scope??scope)==='organization';
 return <><WorkspacePage title="Memórias" as="section" className="memory-page" actions={<IconButton label="Voltar para a conversa" icon="close" onClick={onClose}/>}
  navigation={<nav className="settings-sections" aria-label="Abas de memórias">{(['personal','organization'] as const).map(value=><a key={value} href={value==='personal'?'#/inicio/memorias/pessoais':'#/inicio/memorias/escritorio'} aria-current={scope===value?'page':undefined} onClick={event=>{if(busy){event.preventDefault();return;}setScope(value);setSelected(undefined);}}>{value==='personal'?'Pessoais':'Escritório'}</a>)}</nav>}>
  <section className="settings-section-content memory-content" aria-label="Lista de memórias">
   {error&&!editor&&<p role="alert" className="nav-inline-error">{error}</p>}
   <DataTable label="Memórias cadastradas" columns={columns} rows={data.rows} rowKey={item=>item.id} loading={data.loading} error={data.error} hasMore={data.hasMore} onLoadMore={data.loadMore} emptyMessage="Nenhuma memória salva."
    actions={<><FormInput type="search" label="Pesquisar memórias" containerClassName="memory-search" value={search} onChange={event=>setSearch(event.target.value)}/><TableFilters filters={[{key:'state',label:'Situação',selected,loadOptions:options}]} onApply={values=>setSelected(values.state)} onClear={()=>setSelected(undefined)}/><IconButton className="settings-add" label={scope==='organization'&&!trainer?'Sugerir memória':'Adicionar memória'} icon="plus" onClick={create}/></>}/>
  </section>
 </WorkspacePage>
 <Modal open={!!editor} title="Memória" size="text" busy={busy} loading={detailLoading} onClose={back}
  footer={<><Button type="button" variant="text" disabled={busy} onClick={back}>{editable?'Cancelar':'Fechar'}</Button>{editable&&<Button type="submit" form={formId} disabled={busy||detailLoading||!content.trim()||(!editor?.fresh&&editor?.record.confirmed&&content.trim()===editor.record.content)}>{office&&!trainer?'Enviar sugestão':office?'Publicar':'Salvar'}</Button>}</>}>
  <form id={formId} className="modal-form text-editor" onSubmit={event=>{event.preventDefault();void save();}}>
   {detailLoading?<SkeletonGroup label="Carregando conteúdo da memória" className="text-editor-skeleton"><Skeleton width="90%"/><Skeleton width="75%"/><Skeleton width="85%"/></SkeletonGroup>:<FormTextarea label="O que você quer que a Nav lembre?" data-modal-autofocus="" rows={4} maxLength={32000} value={content} readOnly={!editable} onChange={event=>setContent(event.target.value)}/>}
   {error&&<p role="alert" className="nav-inline-error">{error}</p>}
  </form>
 </Modal><Modal open={!!removing} title="Esquecer memória?" size="confirm" width="narrow" busy={busy} onClose={()=>setRemoving(null)} footer={<><Button variant="text" disabled={busy} onClick={()=>setRemoving(null)}>Cancelar</Button><Button variant="danger" disabled={busy} onClick={()=>{if(removing)void change(removing,'forget');}}>Esquecer</Button></>}><p>A Nav deixará de usar esta memória nas próximas respostas.</p></Modal></>;
}
