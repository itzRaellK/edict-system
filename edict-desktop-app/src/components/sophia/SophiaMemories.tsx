import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {MemoryRecord,MemoryScope,SophiaBridge} from '../../../shared/sophia';
import {type UserProfile} from '../../../shared/profile';
import {WorkspacePage} from '../WorkspacePage';
import {MemoryEditModal} from './MemoryEditModal';
import {KnowledgeDeletionFeedback,useKnowledgeDeletion} from './useKnowledgeDeletion';
import {StatusChip} from '../StatusChip';
import {FormInput,Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt,updatedAtColumn} from '../data/TableStructure';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {TableFilters} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {SophiaKnowledge} from './SophiaKnowledge';
import './memories.css';
import {MemoryForgetModal} from './MemoryForgetModal';
import {toast} from '../toast';

const tabs=[
 {id:'personal',slug:'pessoais',label:'Pessoais'},
 {id:'organization',slug:'escritorio',label:'Escritório'},
 {id:'trainings',slug:'treinamentos',label:'Treinamentos'},
 {id:'skills',slug:'skills',label:'Skills'},
] as const;
const tabFromLocation=()=>{
 if(location.hash==='#/inicio/memorias/conhecimento')return 'trainings';
 return tabs.find(tab=>location.hash===`#/inicio/memorias/${tab.slug}`)?.id??'personal';
};

export function SophiaMemories({open,onClose,sophia,onChange,profile}:{open:boolean;onClose():void;sophia:SophiaBridge;onChange(record:MemoryRecord):void;profile:UserProfile}){
 const {play}=useExperience();
 const [requestedTab,setTab]=useState(()=>tabFromLocation());
 const tab=requestedTab;
 const scope:MemoryScope=tab==='organization'?'organization':'personal';
 const catalog=tab==='trainings'||tab==='skills';
 const [search,setSearch]=useViewState(`memories:${scope}:search`,'');
 const [debounced,setDebounced]=useState(()=>({scope,value:search.trim()}));
 const query=debounced.scope===scope?debounced.value:search.trim();
 const [selected,setSelected]=useViewState<SelectedOption|undefined>(`memories:${scope}:filter`,undefined);
 const state=selected?(selected.value==='confirmed'?'confirmed':'pending'):undefined;
 const [editor,setEditor]=useState<{record:MemoryRecord;fresh:boolean}|null>(null),[content,setContent]=useState('');
 const [detailLoading,setDetailLoading]=useState(false),[busy,setBusy]=useState(false),[removing,setRemoving]=useState<MemoryRecord|null>(null);
 const deletion=useKnowledgeDeletion();
 const generation=useRef(0);
 useEffect(()=>{
  const change=()=>setTab(tabFromLocation());
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 useEffect(()=>{const timer=setTimeout(()=>setDebounced({scope,value:search.trim()}),250);return()=>clearTimeout(timer);},[scope,search]);
 useEffect(()=>{generation.current++;setEditor(null);setRemoving(null);setDetailLoading(false);return()=>{generation.current++;};},[open,tab]);
 const loader=useCallback(async(after:string|null)=>{
  const result=await sophia.memories({scope,search:query,...(state?{state}:{}),...(after?{after}:{} )});
  if(!result.ok)throw new Error(result.code==='update_required'?'Reabra o Edict para carregar a atualização.':'Não foi possível carregar as memórias.');
  return {rows:result.data.items,nextCursor:result.data.nextCursor};
 },[sophia,scope,query,state]);
 const matches=(item:MemoryRecord)=>(item.scope??'personal')===scope&&(!state||(state==='confirmed')===item.confirmed)&&(!query||item.truncated||item.content.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const data=useInfiniteData(loader,{key:['memories',scope,query,state],enabled:open&&!catalog,matches});
 const reconcile=(record:MemoryRecord)=>{if(record.status==='inactive')data.remove(record.id);else data.upsert([{...record,content:record.content.slice(0,240),truncated:record.content.length>240}]);onChange(record);};
 async function read(item:MemoryRecord){
  const current=++generation.current;setEditor({record:item,fresh:false});setContent('');setDetailLoading(true);
  try{const response=await sophia.getMemory({id:item.id});if(current!==generation.current)return;
   if(response.ok){setEditor({record:response.data,fresh:false});setContent(response.data.content);}else{
    toast.error(response.code==='update_required'?'Reabra o Edict para carregar a atualização.':'Não foi possível abrir a memória.');
    back();
   }
  }catch{
   if(current===generation.current){toast.error('Não foi possível abrir a memória.');back();}
  }finally{if(current===generation.current)setDetailLoading(false);}
 }
 function create(){generation.current++;setDetailLoading(false);setEditor({fresh:true,record:{id:crypto.randomUUID(),ownerId:profile.id,scope,content:'',confirmed:true,status:'active',updatedAt:new Date().toISOString(),sourceConversationId:null}});setContent('');}
 function back(){generation.current++;setEditor(null);setDetailLoading(false);}
 const canSubmit=!!editor&&!!content.trim()&&(editor.fresh||!editor.record.confirmed||content.trim()!==editor.record.content);
 async function save(){if(!editor||busy||detailLoading||!canSubmit)return;
  const current=generation.current;
  const finishUpdate=data.beginRowUpdate(editor.fresh?undefined:editor.record.id);
  setBusy(true);try{
  const result=await sophia.saveMemory({id:editor.record.id,scope:editor.record.scope??scope,content:content.trim(),...(!editor.fresh?{previousContent:editor.record.content}:{})});
  if(current!==generation.current)return;
  if(result.ok){reconcile(result.data);back();play('success');}else{toast.error(result.code==='memory_conflict'?'Esta memória mudou em outra sessão. Seu texto foi preservado.':result.code==='access_denied'?'Você precisa da permissão Treinar a Sophia para salvar uma memória do escritório.':'Não foi possível salvar a memória.');play('error');}
 }catch{
  if(current===generation.current){toast.error('Não foi possível salvar a memória.');play('error');}
 }finally{finishUpdate();setBusy(false);}}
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
  const finishUpdate=data.beginRowUpdate(record.id);
  setBusy(true);
  const current=generation.current;
  try{
   const result=await sophia.setMemory({id:record.id,action:'confirm'});
   if(current!==generation.current)return;
   if(!result.ok)throw new Error(result.code);
   reconcile(result.data);play('success');
  }catch{
   if(current===generation.current){toast.error('Não foi possível atualizar esta memória.');play('error');}
  }finally{finishUpdate();setBusy(false);}
 }
 const options=useCallback(async(search:string)=>({options:[{value:'confirmed',label:'Confirmadas'},{value:'pending',label:'Sugestões'}].filter(item=>item.label.toLowerCase().includes(search.toLowerCase())),nextOffset:null}),[]);
 const columns=useMemo<readonly TableColumn<MemoryRecord>[]>(()=>[
  {key:'content',title:'Conteúdo',grow:3,render:item=><>
   {deletion.states.get(item.id)!=='pending'&&<Button variant="bare" className="memory-preview" type="button" onClick={()=>void read(item)}>{item.content}</Button>}
   <KnowledgeDeletionFeedback state={deletion.states.get(item.id)} retry={()=>remove(item.id)}/>
  </>},
  {key:'state',title:'Situação',render:item=><StatusChip status={item.confirmed?'active':'inactive'} activeLabel={scope==='organization'?'Publicada':'Confirmada'} inactiveLabel="Sugestão"/>},
  {...updatedAtColumn,render:item=>formatUpdatedAt(item.updatedAt)},
  {key:'actions',title:'Ações',kind:'actions',render:item=><TableRowActions>
   {<Button iconOnly size="xs" variant="blue-hover" label={`Editar memória: ${item.content}`} icon="edit" disabled={deletion.states.get(item.id)==='pending'} onClick={()=>void read(item)}/>}
   {!item.confirmed&&<Button iconOnly size="xs" variant="blue-hover" label={scope==='organization'?'Publicar memória':'Confirmar memória'} icon="check" disabled={busy||deletion.states.get(item.id)==='pending'} onClick={()=>void confirm(item)}/>}
   {<Button iconOnly size="xs" variant="danger-hover" label={`Esquecer memória: ${item.content}`} icon="trash" disabled={busy||deletion.states.get(item.id)==='pending'} onClick={()=>setRemoving(item)}/>}
  </TableRowActions>},
 ],[scope,profile.id,busy,deletion.states]);
 if(!open)return null;
 return <><WorkspacePage title="Memórias" as="section" className="memory-page" actions={<Button iconOnly label="Voltar para a conversa" icon="close" onClick={onClose}/>}
  body={{className:'memory-content','aria-label':tab==='trainings'?'Lista de treinamentos':tab==='skills'?'Lista de skills':'Lista de memórias'}}
  tabs={{label:'Abas de memórias',activeId:`memory-${tab}-tab`,
   items:tabs.map(item=>({id:`memory-${item.id}-tab`,href:`#/inicio/memorias/${item.slug}`,label:item.label,
    onClick:event=>{
     if(busy){event.preventDefault();return;}
     setTab(item.id);
    }}))}}>
  {catalog?<SophiaKnowledge key={tab} kind={tab==='trainings'?'training':'skill'} sophia={sophia} deletion={deletion}/>:
   <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Memórias cadastradas" columns={columns} rows={data.rows.filter(item=>deletion.states.get(item.id)!=='complete')} rowKey={item=>item.id} loading={data.loading} error={data.error} hasMore={data.hasMore} onLoadMore={data.loadMore} emptyMessage="Nenhuma memória salva."
    actions={<><FormInput type="search" label="Pesquisar memórias" containerClassName="memory-search" value={search} onChange={event=>setSearch(event.target.value)}/><TableFilters filters={[{key:'state',label:'Situação',selected,loadOptions:options}]} onApply={values=>setSelected(values.state)} onClear={()=>setSelected(undefined)}/>{<Button iconOnly variant="primary" label="Adicionar memória" icon="plus" onClick={create}/>}</>}/>
  }
 </WorkspacePage>
 <MemoryEditModal open={!!editor} loading={detailLoading} busy={busy} canSubmit={canSubmit} content={content}
  onChange={setContent} onSubmit={()=>void save()} onClose={back}/>
 <MemoryForgetModal open={!!removing} onConfirm={()=>{if(removing)remove(removing.id);}} onClose={()=>setRemoving(null)}/></>;
}
