import {useCallback,useEffect,useId,useRef,useState} from 'react';
import type {SophiaBridge} from '../../../shared/sophia';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt,updatedAtColumn} from '../data/TableStructure';
import {TableFilters} from '../data/TableFilters';
import type {SelectedOption} from '../data/SearchableSelect';
import {useInfiniteData} from '../data/useInfiniteData';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {StatusChip} from '../StatusChip';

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

export function SophiaKnowledge({sophia,kind,deletion}:{sophia:SophiaBridge;kind:'training'|'skill';deletion:ReturnType<typeof useKnowledgeDeletion>}) {
 const training=kind==='training',label=training?'Treinamento':'Skill',plural=training?'Treinamentos':'Skills';
 const [search,setSearch]=useState(''),[query,setQuery]=useState('');
 const [filter,setFilter]=useState<SelectedOption>();
 const state:'confirmed'|'pending'|undefined=filter?.value==='confirmed'?'confirmed':filter?.value==='pending'?'pending':undefined;
 const [selected,setSelected]=useState<CatalogRow|null>(null),[original,setOriginal]=useState<CatalogEditor|null>(null);
 const [fresh,setFresh]=useState(false);
 const [removing,setRemoving]=useState<CatalogRow|null>(null);
 const [name,setName]=useState(''),[content,setContent]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const generation=useRef(0),formId=useId(),{play}=useExperience();
 useEffect(()=>()=>{generation.current++;},[]);
 useEffect(()=>{
  const timer=setTimeout(()=>setQuery(search.trim()),250);
  return()=>clearTimeout(timer);
 },[search]);
 const load=useCallback(async(cursor:string|null)=>{
  const input={offset:cursor===null?0:Number(cursor),search:query,state};
  if(kind==='training'){
   const result=await sophia.trainings(input);
   if(!result.ok)throw new Error(errorText(result.code,'Não foi possível carregar os treinamentos.'));
   return {rows:result.data.items.map(({id,title,published,publishedCount,updatedAt})=>({id,name:title,available:published??publishedCount>0,updatedAt})),
    nextCursor:result.data.nextOffset===null?null:String(result.data.nextOffset)};
  }
  const result=await sophia.skills(input);
  if(!result.ok)throw new Error(errorText(result.code,'Não foi possível carregar as skills.'));
  return {rows:result.data.items.map(({id,name,published,updatedAt})=>({id,name,available:published,updatedAt})),
   nextCursor:result.data.nextOffset===null?null:String(result.data.nextOffset)};
 },[kind,sophia,query,state]);
 const matches=(row:CatalogRow)=>(!state||row.available===(state==='confirmed'))&&(!query||row.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
 const data=useInfiniteData<CatalogRow>(load,true,matches);
 const loadStates=useCallback(async(search:string)=>({options:stateOptions.filter(option=>option.label.toLocaleLowerCase().includes(search.toLocaleLowerCase())),nextOffset:null}),[]);

 async function edit(row:CatalogRow){
  const current=++generation.current;
  setFresh(false);setSelected(row);setOriginal(null);setError('');setName('');setContent('');
  try{
   let detail:CatalogEditor;
   if(training){
    const result=await sophia.getTraining({id:row.id});
    if(!result.ok)throw new Error(errorText(result.code,'Não foi possível abrir o treinamento.'));
    detail={id:result.data.id,name:result.data.title,content:result.data.understanding,revision:result.data.revision};
   }else{
    const result=await sophia.getSkill({id:row.id});
    if(!result.ok)throw new Error(errorText(result.code,'Não foi possível abrir a skill.'));
    detail=result.data;
   }
   if(!detail.revision)throw new Error('Não foi possível carregar a versão para edição.');
   if(current!==generation.current)return;
   setOriginal(detail);setName(detail.name);setContent(detail.content);
  }catch(cause){
   if(current===generation.current)setError(cause instanceof Error?cause.message:'Não foi possível abrir o registro.');
  }
 }
 function close(){generation.current++;setSelected(null);setOriginal(null);setFresh(false);setError('');}
 function create(){
  generation.current++;
  const id=crypto.randomUUID();
  setFresh(true);setSelected({id,name:'',available:true,updatedAt:''});
  setOriginal({id,name:'',content:'',revision:''});setName('');setContent('');setError('');
 }
 function remove(id:string){
  setRemoving(null);
  void deletion.remove(id,async()=>{
   const result=await (training?sophia.deleteTraining({id}):sophia.deleteSkill({id}));
   if(!result.ok)throw new Error(result.code);
   data.remove(id);
  });
 }
 const editedName=name.trim()!==original?.name,editedContent=content.trim()!==original?.content.trim();
 async function save(){
  if(!selected||!original||busy||!name.trim()||((fresh||editedContent)&&!content.trim())||(!editedName&&!editedContent))return;
  const current=generation.current;
  const input={id:original.id,revision:original.revision,...(editedName?{name:name.trim()}:{}),...(editedContent?{content:content.trim()}:{})};
  setBusy(true);setError('');
  try{
   const newRecord={id:original.id,name:name.trim(),content:content.trim()};
   const result=fresh?await (training?sophia.createTraining(newRecord):sophia.createSkill(newRecord)):
    await (training?sophia.saveTraining(input):sophia.saveSkill(input));
   if(current!==generation.current)return;
   if(!result.ok){setError(errorText(result.code,'Não foi possível salvar a alteração.'));play('error');return;}
   data.upsert([{...selected,name:input.name??original.name,updatedAt:result.data.updatedAt}]);
   close();play('success');
  }catch{
   if(current===generation.current){setError('Não foi possível salvar a alteração.');play('error');}
  }finally{setBusy(false);}
 }
 const loading=!!selected&&!original&&!error;
 const columns:readonly TableColumn<CatalogRow>[]=[
  {key:'name',title:'Nome',grow:3,render:row=><>
   {deletion.states.get(row.id)!=='pending'&&<button type="button" className="memory-preview" onClick={()=>void edit(row)}>{row.name}</button>}
   <KnowledgeDeletionFeedback state={deletion.states.get(row.id)} retry={()=>remove(row.id)}/>
  </>},
  {key:'state',title:'Situação',render:row=><StatusChip status={row.available?'active':'inactive'} activeLabel="Em uso" inactiveLabel="Fora do catálogo"/>},
  {...updatedAtColumn,render:row=>formatUpdatedAt(row.updatedAt)},
  {key:'actions',title:'Ações',kind:'actions',render:row=><TableRowActions><IconButton size="xs" variant="blue-hover" icon="edit" label={`Editar ${label.toLocaleLowerCase()}: ${row.name}`} disabled={deletion.states.get(row.id)==='pending'} onClick={()=>void edit(row)}/><IconButton size="xs" variant="danger-hover" icon="trash" label={`Excluir ${label.toLocaleLowerCase()}: ${row.name}`} disabled={deletion.states.get(row.id)==='pending'} onClick={()=>setRemoving(row)}/></TableRowActions>},
 ];
 return <section className="settings-section-content memory-content" aria-label={`Lista de ${plural.toLocaleLowerCase()}`}>
  <DataTable label={plural} columns={columns} rows={data.rows.filter(row=>deletion.states.get(row.id)!=='complete')} rowKey={row=>row.id}
   loading={data.loading} error={data.error} hasMore={data.hasMore} onLoadMore={data.loadMore}
   emptyMessage={training?'Nenhum treinamento encontrado.':'Nenhuma skill encontrada.'}
   actions={<><FormInput type="search" label={`Pesquisar ${plural.toLocaleLowerCase()}`} containerClassName="memory-search"
    value={search} maxLength={200} onChange={event=>setSearch(event.target.value)}/>
    <TableFilters filters={[{key:'state',label:'Situação',selected:filter,loadOptions:loadStates}]} onApply={values=>setFilter(values.state)} onClear={()=>setFilter(undefined)}/><IconButton className="settings-add" icon="plus" label={`Adicionar ${label.toLocaleLowerCase()}`} onClick={create}/></>}/>
  <Modal open={!!selected} title={label} size="text" loading={loading} busy={busy} onClose={close}
   footer={<><Button type="button" variant="text" disabled={busy} onClick={close}>{original?'Cancelar':'Fechar'}</Button>
    {original&&<Button type="submit" form={formId} disabled={busy||!name.trim()||((fresh||editedContent)&&!content.trim())||(!editedName&&!editedContent)}>Salvar</Button>}</>}>
   <form id={formId} className="modal-form text-editor" onSubmit={event=>{event.preventDefault();void save();}}>
    {loading&&<SkeletonGroup label={`Carregando ${label.toLocaleLowerCase()}`} className="text-editor-skeleton"><Skeleton width="100%"/><Skeleton width="100%"/></SkeletonGroup>}
    {original&&<><FormInput data-modal-autofocus label="Nome" value={name} maxLength={120} onChange={event=>setName(event.target.value)}/>
     <FormTextarea label={training?'Procedimento':'Orientação'} value={content} onChange={event=>setContent(event.target.value)}/></>}
    {error&&<p role="alert" className="sophia-inline-error">{error}</p>}
   </form>
  </Modal>
  <Modal open={!!removing} title={`Excluir ${label.toLocaleLowerCase()}?`} size="confirm" width="narrow" onClose={()=>setRemoving(null)}
   footer={<><Button variant="text" onClick={()=>setRemoving(null)}>Cancelar</Button>
    <Button variant="danger" onClick={()=>{if(removing)remove(removing.id);}}>Excluir</Button></>}>
   <p>{removing?.name}</p>
  </Modal>
 </section>;
}
