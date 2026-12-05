import {useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import type {MemoryRecord,MemoryScope,SophiaBridge} from '../../../shared/sophia';
import {canTrainSophia,type UserProfile} from '../../../shared/profile';
import {WorkspacePage} from '../WorkspacePage';
import {Modal} from '../Modal';
import {KnowledgeDeletionFeedback,useKnowledgeDeletion} from './useKnowledgeDeletion';
import {StatusChip} from '../StatusChip';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {useInfiniteData} from '../data/useInfiniteData';
import {TableFilters} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {SophiaKnowledge} from './SophiaKnowledge';
import './memories.css';

const tabs=[
 {id:'personal',slug:'pessoais',label:'Pessoais'},
 {id:'organization',slug:'escritorio',label:'Escritório'},
 {id:'trainings',slug:'treinamentos',label:'Treinamentos'},
 {id:'skills',slug:'skills',label:'Skills'},
] as const;
const tabFromLocation=(trainer:boolean)=>{
 if(!trainer)return 'personal';
 if(location.hash==='#/inicio/memorias/conhecimento')return 'trainings';
 return tabs.find(tab=>location.hash===`#/inicio/memorias/${tab.slug}`)?.id??'personal';
};

export function SophiaMemories({open,onClose,sophia,onChange,profile}:{open:boolean;onClose():void;sophia:SophiaBridge;onChange(record:MemoryRecord):void;profile:UserProfile}){
 const trainer=canTrainSophia(profile),{play}=useExperience();
 const [requestedTab,setTab]=useState(()=>tabFromLocation(trainer)),[search,setSearch]=useState(''),[query,setQuery]=useState('');
 const tab=trainer?requestedTab:'personal';
 const scope:MemoryScope=tab==='organization'?'organization':'personal';
 const catalog=tab==='trainings'||tab==='skills';
 const [selected,setSelected]=useState<SelectedOption|undefined>();
 const state=selected?(selected.value==='confirmed'?'confirmed':'pending'):undefined;
 const [editor,setEditor]=useState<{record:MemoryRecord;fresh:boolean}|null>(null),[content,setContent]=useState('');
 const [detailLoading,setDetailLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[removing,setRemoving]=useState<MemoryRecord|null>(null);
 const deletion=useKnowledgeDeletion();
 const generation=useRef(0),formId=useId();
 useEffect(()=>{
  const change=()=>{
   const next=tabFromLocation(trainer);
   if(next!==tab)setSelected(undefined);
   setTab(next);
  };
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[tab,trainer]);
 useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),250);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{generation.current++;setEditor(null);setRemoving(null);setDetailLoading(false);setError('');return()=>{generation.current++;};},[open,tab]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await sophia.memories({scope,search:query,...(state?{state}:{}),...(after?{after}:{} )});
  if(!result.ok)throw new Error(result.code==='update_required'?'Reabra o Edict para carregar a atualização.':'Não foi possível carregar as memórias.');
  return {rows:result.data.items,nextCursor:result.data.nextCursor};
 },[sophia,scope,query,state]);
 const matches=(item:MemoryRecord)=>(item.scope??'personal')===scope&&(!state||(state==='confirmed')===item.confirmed)&&(!query||item.truncated||item.content.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const data=useInfiniteData(loader,open&&!catalog,matches);
 const canEdit=(item:MemoryRecord)=>(item.scope??'personal')==='personal'||trainer;
 const reconcile=(record:MemoryRecord)=>{if(record.status==='inactive')data.remove(record.id);else data.upsert([{...record,content:record.content.slice(0,240),truncated:record.content.length>240}]);onChange(record);};
 async function read(item:MemoryRecord){
  const current=++generation.current;setEditor({record:item,fresh:false});setContent('');setDetailLoading(true);setError('');
  try{const response=await sophia.getMemory({id:item.id});if(current!==generation.current)return;
   if(response.ok){setEditor({record:response.data,fresh:false});setContent(response.data.content);}else setError(response.code==='update_required'?'Reabra o Edict para carregar a atualização.':'Não foi possível abrir a memória.');
  }finally{if(current===generation.current)setDetailLoading(false);}
 }
 function create(){if(scope==='organization'&&!trainer)return;generation.current++;setDetailLoading(false);setEditor({fresh:true,record:{id:crypto.randomUUID(),ownerId:profile.id,scope,content:'',confirmed:scope==='personal'||trainer,status:'active',updatedAt:new Date().toISOString(),sourceConversationId:null}});setContent('');setError('');}
 function back(){generation.current++;setEditor(null);setDetailLoading(false);setError('');}
 async function save(){if(!editor||!canEdit(editor.record)||busy||detailLoading||!content.trim())return;const current=generation.current;setBusy(true);try{
  const result=await sophia.saveMemory({id:editor.record.id,scope:editor.record.scope??scope,content:content.trim(),...(!editor.fresh?{previousContent:editor.record.content}:{})});
  if(current!==generation.current)return;
  if(result.ok){reconcile(result.data);back();play('success');}else{setError(result.code==='memory_conflict'?'Esta memória mudou em outra sessão. Seu texto foi preservado.':result.code==='access_denied'?'Você precisa da permissão Treinar a Sophia para salvar uma memória do escritório.':'Não foi possível salvar a memória.');play('error');}
 }finally{setBusy(false);}}
 function remove(id:string){
  setRemoving(null);
  void deletion.remove(id,async()=>{
   const result=await sophia.setMemory({id,action:'forget'});
   if(!result.ok)throw new Error(result.code);
   reconcile(result.data);
  });
 }
 async function confirm(record:MemoryRecord){
  if(busy)return;
  setBusy(true);
  const current=generation.current;
  try{
   const result=await sophia.setMemory({id:record.id,action:'confirm'});
   if(current!==generation.current)return;
   if(!result.ok)throw new Error(result.code);
   reconcile(result.data);play('success');
  }catch{
   if(current===generation.current){setError('Não foi possível atualizar esta memória.');play('error');}
  }finally{setBusy(false);}
 }
 const options=useCallback(async(search:string)=>({options:[{value:'confirmed',label:'Confirmadas'},{value:'pending',label:'Sugestões'}].filter(item=>item.label.toLowerCase().includes(search.toLowerCase())),nextOffset:null}),[]);
 const columns=useMemo<readonly TableColumn<MemoryRecord>[]>(()=>[
  {key:'content',title:'Conteúdo',grow:3,render:item=><>
   {deletion.states.get(item.id)!=='pending'&&<button className="memory-preview" type="button" onClick={()=>void read(item)}>{item.content}</button>}
   <KnowledgeDeletionFeedback state={deletion.states.get(item.id)} retry={()=>remove(item.id)}/>
  </>},
  {key:'state',title:'Situação',render:item=><StatusChip status={item.confirmed?'active':'inactive'} activeLabel={scope==='organization'?'Publicada':'Confirmada'} inactiveLabel="Sugestão"/>},
  {key:'updated',title:'Atualizada em',kind:'date',render:item=>new Date(item.updatedAt).toLocaleString('pt-BR')},
  {key:'actions',title:'Ações',kind:'actions',render:item=><TableRowActions>
   {canEdit(item)&&<IconButton size="xs" variant="blue-hover" label={`Editar memória: ${item.content}`} icon="edit" disabled={deletion.states.get(item.id)==='pending'} onClick={()=>void read(item)}/>}
   {!item.confirmed&&(scope==='personal'||trainer)&&<IconButton size="xs" variant="blue-hover" label={scope==='organization'?'Publicar memória':'Confirmar memória'} icon="check" disabled={busy||deletion.states.get(item.id)==='pending'} onClick={()=>void confirm(item)}/>}
   {canEdit(item)&&<IconButton size="xs" variant="danger-hover" label={`Esquecer memória: ${item.content}`} icon="trash" disabled={busy||deletion.states.get(item.id)==='pending'} onClick={()=>setRemoving(item)}/>}
  </TableRowActions>},
 ],[scope,trainer,profile.id,busy,deletion.states]);
 if(!open)return null;
 const editable=!!editor&&canEdit(editor.record);
 return <><WorkspacePage title="Memórias" as="section" className="memory-page" actions={<IconButton label="Voltar para a conversa" icon="close" onClick={onClose}/>}
  navigation={<nav className="settings-sections" aria-label="Abas de memórias">{(trainer?tabs:tabs.slice(0,1)).map(item=><a key={item.id} href={`#/inicio/memorias/${item.slug}`} aria-current={tab===item.id?'page':undefined} onClick={event=>{if(busy){event.preventDefault();return;}setTab(item.id);setSelected(undefined);}}>{item.label}</a>)}</nav>}>
  {catalog?<SophiaKnowledge key={tab} kind={tab==='trainings'?'training':'skill'} sophia={sophia} deletion={deletion}/>:<section className="settings-section-content memory-content" aria-label="Lista de memórias">
   {error&&!editor&&<p role="alert" className="sophia-inline-error">{error}</p>}
   <DataTable label="Memórias cadastradas" columns={columns} rows={data.rows.filter(item=>deletion.states.get(item.id)!=='complete')} rowKey={item=>item.id} loading={data.loading} error={data.error} hasMore={data.hasMore} onLoadMore={data.loadMore} emptyMessage="Nenhuma memória salva."
    actions={<><FormInput type="search" label="Pesquisar memórias" containerClassName="memory-search" value={search} onChange={event=>setSearch(event.target.value)}/><TableFilters filters={[{key:'state',label:'Situação',selected,loadOptions:options}]} onApply={values=>setSelected(values.state)} onClear={()=>setSelected(undefined)}/>{(scope==='personal'||trainer)&&<IconButton className="settings-add" label="Adicionar memória" icon="plus" onClick={create}/>}</>}/>
  </section>}
 </WorkspacePage>
 <Modal open={!!editor} title="Memória" size="text" busy={busy} loading={detailLoading} onClose={back}
  footer={<><Button type="button" variant="text" disabled={busy} onClick={back}>{editable?'Cancelar':'Fechar'}</Button>{editable&&<Button type="submit" form={formId} disabled={busy||detailLoading||!content.trim()||(!editor?.fresh&&editor?.record.confirmed&&content.trim()===editor.record.content)}>Salvar</Button>}</>}>
  <form id={formId} className="modal-form text-editor" onSubmit={event=>{event.preventDefault();void save();}}>
   {detailLoading?<SkeletonGroup label="Carregando conteúdo da memória" className="text-editor-skeleton"><Skeleton width="90%"/><Skeleton width="75%"/><Skeleton width="85%"/></SkeletonGroup>:<FormTextarea label="O que você quer que a Sophia lembre?" data-modal-autofocus="" rows={4} maxLength={32000} value={content} readOnly={!editable} onChange={event=>setContent(event.target.value)}/>}
   {error&&<p role="alert" className="sophia-inline-error">{error}</p>}
  </form>
 </Modal><Modal open={!!removing} title="Esquecer memória?" size="confirm" width="narrow" onClose={()=>setRemoving(null)} footer={<><Button variant="text" onClick={()=>setRemoving(null)}>Cancelar</Button><Button variant="danger" onClick={()=>{if(removing)remove(removing.id);}}>Esquecer</Button></>}>
  <p>A Sophia deixará de usar esta memória nas próximas respostas.</p>
 </Modal></>;
}
