import {useCallback,useEffect,useRef,useState} from 'react';
import type {SophiaBridge} from '../../../shared/sophia';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt,updatedAtColumn} from '../data/TableStructure';
import {TableFilters} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {toast} from '../toast';
import {TrainingEditModal} from './TrainingEditModal';
import {useKnowledgeFiles} from './useKnowledgeFiles';
import {StatusChip} from '../StatusChip';

import {TrainingDeleteModal} from './TrainingDeleteModal';
import {KnowledgeDeletionFeedback,useKnowledgeDeletion} from './useKnowledgeDeletion';

interface CatalogRow {id:string;name:string;available:boolean;updatedAt:string}
interface CatalogEditor {id:string;name:string;content:string;revision:string}
const stateOptions=[{value:'confirmed',label:'Em uso'},{value:'pending',label:'Fora do catálogo'}];

function errorText(code:string,fallback:string){
 if(code==='access_denied')return 'Você precisa da permissão Treinar a Sophia.';
 if(code==='update_required')return 'Reabra o Edict para carregar a atualização.';
 if(code==='knowledge_conflict')return 'Este registro mudou em outra sessão. Seu texto foi preservado.';
 return fallback;
}

export function SophiaTrainings({sophia,deletion}:{sophia:SophiaBridge;deletion:ReturnType<typeof useKnowledgeDeletion>}) {
 const [search,setSearch]=useViewState('trainings:search',''),query=search.trim();
 const [filter,setFilter]=useViewState<SelectedOption|undefined>('trainings:filter',undefined);
 const state:'confirmed'|'pending'|undefined=filter?.value==='confirmed'?'confirmed':filter?.value==='pending'?'pending':undefined;
 const [selected,setSelected]=useState<CatalogRow|null>(null),[original,setOriginal]=useState<CatalogEditor|null>(null);
 const [fresh,setFresh]=useState(false);
 const [removing,setRemoving]=useState<CatalogRow|null>(null);
 const [name,setName]=useState(''),[content,setContent]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const generation=useRef(0),{play}=useExperience();
 const attachments=useKnowledgeFiles(selected?{trainingId:selected.id}:null,fresh);
 useEffect(()=>()=>{generation.current++;},[]);
 const load=useCallback(async(cursor:string|null)=>{
  const result=await sophia.trainings({offset:cursor===null?0:Number(cursor),search:query,state});
  if(!result.ok)throw new Error(errorText(result.code,'Não foi possível carregar os treinamentos.'));
  return {rows:result.data.items.map(({id,title,published,updatedAt})=>({id,name:title,available:published,updatedAt})),
   nextCursor:result.data.nextOffset===null?null:String(result.data.nextOffset)};
 },[sophia,query,state]);
 const matches=(row:CatalogRow)=>(!state||row.available===(state==='confirmed'))&&(!query||row.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const data=useInfiniteData<CatalogRow>(load,{key:['trainings',query,state],matches});
 const loadStates=useCallback(async(search:string)=>({options:stateOptions.filter(option=>option.label.toLocaleLowerCase().includes(search.toLocaleLowerCase())),nextOffset:null}),[]);

 async function edit(row:CatalogRow){
  const current=++generation.current;
  setFresh(false);setSelected(row);setOriginal(null);setLoading(true);setName('');setContent('');
  try{
   const result=await sophia.getTraining({id:row.id});
   if(!result.ok)throw new Error(errorText(result.code,'Não foi possível abrir o treinamento.'));
   const detail:CatalogEditor={id:result.data.id,name:result.data.title,content:result.data.understanding,revision:result.data.revision};
   if(!detail.revision)throw new Error('Não foi possível carregar a versão para edição.');
   if(current!==generation.current)return;
   setOriginal(detail);setName(detail.name);setContent(detail.content);
  }catch(cause){
   if(current===generation.current){
    toast.error(cause instanceof Error?cause.message:'Não foi possível abrir o registro.');
    close();
   }
  }finally{
   if(current===generation.current)setLoading(false);
  }
 }
 function close(){generation.current++;setSelected(null);setOriginal(null);setFresh(false);setLoading(false);}
 function create(){
  generation.current++;
  const id=crypto.randomUUID();
  setFresh(true);setSelected({id,name:'',available:true,updatedAt:''});
  setOriginal({id,name:'',content:'',revision:''});setName('');setContent('');setLoading(false);
 }
 function remove(id:string){
  setRemoving(null);
  void deletion.remove(id,async()=>{
   const result=await sophia.deleteTraining({id});
   if(!result.ok)throw new Error(result.code);
   data.remove(id);
  });
 }
 const editedName=name.trim()!==original?.name,editedContent=content.trim()!==original?.content.trim();
 const canSubmit=!!name.trim()&&(!(fresh||editedContent)||!!content.trim())&&(editedName||editedContent);
 async function save(){
  if(!selected||!original||busy||!canSubmit)return;
  const current=generation.current;
  const input={id:original.id,revision:original.revision,...(editedName?{name:name.trim()}:{}),...(editedContent?{content:content.trim()}:{})};
  const finishUpdate=data.beginRowUpdate(fresh?undefined:selected.id);
  setBusy(true);
  try{
   const newRecord={id:original.id,name:name.trim(),content:content.trim()};
   const result=await (fresh?sophia.createTraining(newRecord):sophia.saveTraining(input));
   if(current!==generation.current)return;
   if(!result.ok){toast.error(errorText(result.code,'Não foi possível salvar a alteração.'));play('error');return;}
   if(fresh)void attachments.flush({trainingId:original.id});
   data.upsert([{...selected,name:input.name??original.name,updatedAt:result.data.updatedAt}]);
   close();play('success');
  }catch{
   if(current===generation.current){toast.error('Não foi possível salvar a alteração.');play('error');}
  }finally{finishUpdate();setBusy(false);}
 }
 const columns:readonly TableColumn<CatalogRow>[]=[
  {key:'name',title:'Nome',grow:3,render:row=><>
   {deletion.states.get(row.id)!=='pending'&&<Button variant="bare" type="button" className="memory-preview" onClick={()=>void edit(row)}>{row.name}</Button>}
   <KnowledgeDeletionFeedback state={deletion.states.get(row.id)} retry={()=>remove(row.id)}/>
  </>},
  {key:'state',title:'Situação',render:row=><StatusChip status={row.available?'active':'inactive'} activeLabel="Em uso" inactiveLabel="Fora do catálogo"/>},
  {...updatedAtColumn,render:row=>formatUpdatedAt(row.updatedAt)},
  {key:'actions',title:'Ações',kind:'actions',render:row=><TableRowActions><Button iconOnly size="xs" variant="blue-hover" icon="edit" label={`Editar treinamento: ${row.name}`} disabled={deletion.states.get(row.id)==='pending'} onClick={()=>void edit(row)}/><Button iconOnly size="xs" variant="danger-hover" icon="trash" label={`Excluir treinamento: ${row.name}`} disabled={deletion.states.get(row.id)==='pending'} onClick={()=>setRemoving(row)}/></TableRowActions>},
 ];
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Treinamentos" columns={columns} rows={data.rows.filter(row=>deletion.states.get(row.id)!=='complete')} rowKey={row=>row.id}
   loading={data.loading} error={data.error} hasMore={data.hasMore} onLoadMore={data.loadMore}
   emptyMessage="Nenhum treinamento encontrado."
   actions={<><TableFilters filters={[{key:'search',kind:'text',label:'Nome do treinamento',selected:search?{value:search,label:search}:undefined},
    {key:'state',label:'Situação',selected:filter,loadOptions:loadStates}]} onApply={values=>{setSearch(values.search?.value??'');setFilter(values.state);}} onClear={()=>{setSearch('');setFilter(undefined);}}/><Button iconOnly variant="primary" icon="plus" label="Adicionar treinamento" onClick={create}/></>}/>
  <TrainingEditModal open={!!selected} loading={loading} editable={!!original}
   busy={busy} canSubmit={canSubmit} name={name} content={content} attachments={attachments} onNameChange={setName} onContentChange={setContent}
   onSubmit={()=>void save()} onClose={close}/>
  <TrainingDeleteModal row={removing} onConfirm={()=>{if(removing)remove(removing.id);}} onClose={()=>setRemoving(null)}/>
 </>;
}
