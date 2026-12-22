import {useCallback,useEffect,useRef,useState} from 'react';
import type {InstructionRow} from '../../../shared/instructions';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt,updatedAtColumn} from '../data/TableStructure';
import {TableFilters} from '../data/TableFilters';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {toast} from '../toast';
import {InstructionEditModal} from './InstructionEditModal';
import {InstructionDeleteModal} from './InstructionDeleteModal';
import {useKnowledgeFiles} from './useKnowledgeFiles';
import {KnowledgeDeletionFeedback,useKnowledgeDeletion} from './useKnowledgeDeletion';

interface Row extends InstructionRow {preview:string}
const previewOf=(row:InstructionRow)=>row.notes?.trim()||(row.files?`Só arquivos (${row.files})`:'Instrução sem texto');
const errorText=(code:string,fallback:string)=>code==='update_required'?'Reabra o Edict para carregar a atualização.'
 :code==='instruction_conflict'?'Esta instrução mudou em outra sessão. Seu texto foi preservado.':fallback;

/** Instructions for the agents (Memórias → Instruções): table, filter by text and the two-column modal with files. */
export function SophiaInstructions({deletion}:{deletion:ReturnType<typeof useKnowledgeDeletion>}){
 const bridge=window.edict!.instructions;
 const [search,setSearch]=useViewState('instructions:search',''),query=search.trim();
 const [editing,setEditing]=useState<{id:string;fresh:boolean;notes:string;revision:string}|null>(null);
 const [notes,setNotes]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[removing,setRemoving]=useState<Row|null>(null);
 const generation=useRef(0),{play}=useExperience();
 const attachments=useKnowledgeFiles(editing?{instructionId:editing.id}:null,!!editing?.fresh);
 useEffect(()=>()=>{generation.current++;},[]);
 const load=useCallback(async(cursor:string|null)=>{
  const result=await bridge.list({offset:cursor===null?0:Number(cursor),search:query});
  if(!result.ok)throw new Error(errorText(result.code,'Não foi possível carregar as instruções.'));
  return {rows:result.data.items.map(row=>({...row,preview:previewOf(row)})),nextCursor:result.data.nextOffset===null?null:String(result.data.nextOffset)};
 },[bridge,query]);
 const matches=(row:Row)=>!query||row.preview.toLocaleLowerCase().includes(query.toLocaleLowerCase());
 const data=useInfiniteData<Row>(load,{key:['instructions',query],matches});

 async function edit(row:Row){
  const current=++generation.current;
  setEditing({id:row.id,fresh:false,notes:'',revision:''});setNotes('');setLoading(true);
  try{
   const result=await bridge.get({id:row.id});
   if(current!==generation.current)return;
   if(!result.ok)throw new Error(errorText(result.code,'Não foi possível abrir a instrução.'));
   setEditing({id:result.data.id,fresh:false,notes:result.data.notes??'',revision:result.data.revision});setNotes(result.data.notes??'');
  }catch(cause){
   if(current===generation.current){toast.error(cause instanceof Error?cause.message:'Não foi possível abrir a instrução.');close();}
  }finally{if(current===generation.current)setLoading(false);}
 }
 function create(){generation.current++;setLoading(false);setEditing({id:crypto.randomUUID(),fresh:true,notes:'',revision:''});setNotes('');}
 function close(){generation.current++;setEditing(null);setLoading(false);}
 function remove(id:string){
  setRemoving(null);
  void deletion.remove(id,async()=>{
   const result=await bridge.remove({id});
   if(!result.ok)throw new Error(result.code);
   data.remove(id);
  });
 }
 // Text or files: an instruction may be only files. Editing an existing one, files are saved right away.
 const hasContent=!!notes.trim()||attachments.items.length>0;
 const canSubmit=!!editing&&!loading&&hasContent&&(editing.fresh||notes.trim()!==editing.notes.trim());
 async function save(){
  if(!editing||busy||!canSubmit)return;
  const current=generation.current,target=editing;
  const finishUpdate=data.beginRowUpdate(target.fresh?undefined:target.id);
  setBusy(true);
  try{
   const result=await (target.fresh?bridge.create({id:target.id,notes:notes.trim()}):bridge.save({id:target.id,notes:notes.trim(),revision:target.revision}));
   if(current!==generation.current)return;
   if(!result.ok){toast.error(errorText(result.code,'Não foi possível salvar a instrução.'));play('error');return;}
   const pending=attachments.items.filter(item=>item.state==='pending').length;
   if(target.fresh)void attachments.flush({instructionId:target.id});
   const files=target.fresh?pending:attachments.items.length,row:InstructionRow={id:target.id,notes:notes.trim()||null,files,updatedAt:result.data.updatedAt};
   data.upsert([{...row,preview:previewOf(row)}]);
   close();play('success');
  }catch{
   if(current===generation.current){toast.error('Não foi possível salvar a instrução.');play('error');}
  }finally{finishUpdate();setBusy(false);}
 }
 const columns:readonly TableColumn<Row>[]=[
  {key:'notes',title:'Instrução',grow:3,render:row=><>
   {deletion.states.get(row.id)!=='pending'&&<Button variant="bare" type="button" className="memory-preview" onClick={()=>void edit(row)}>{row.preview}</Button>}
   <KnowledgeDeletionFeedback state={deletion.states.get(row.id)} retry={()=>remove(row.id)}/>
  </>},
  {key:'files',title:'Arquivos',render:row=>row.files?String(row.files):'—'},
  {...updatedAtColumn,render:row=>formatUpdatedAt(row.updatedAt)},
  {key:'actions',title:'Ações',kind:'actions',render:row=><TableRowActions>
   <Button iconOnly size="xs" variant="blue-hover" icon="edit" label={`Editar instrução: ${row.preview}`} disabled={deletion.states.get(row.id)==='pending'} onClick={()=>void edit(row)}/>
   <Button iconOnly size="xs" variant="danger-hover" icon="trash" label={`Excluir instrução: ${row.preview}`} disabled={deletion.states.get(row.id)==='pending'} onClick={()=>setRemoving(row)}/>
  </TableRowActions>},
 ];
 return <>
  <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Instruções" columns={columns} rows={data.rows.filter(row=>deletion.states.get(row.id)!=='complete')} rowKey={row=>row.id}
   loading={data.loading} error={data.error} hasMore={data.hasMore} onLoadMore={data.loadMore} emptyMessage="Nenhuma instrução cadastrada."
   actions={<><TableFilters filters={[{key:'search',kind:'text',label:'Texto da instrução',selected:search?{value:search,label:search}:undefined}]}
    onApply={values=>setSearch(values.search?.value??'')} onClear={()=>setSearch('')}/><Button iconOnly variant="primary" icon="plus" label="Adicionar instrução" onClick={create}/></>}/>
  <InstructionEditModal open={!!editing} loading={loading} busy={busy} canSubmit={canSubmit} notes={notes} attachments={attachments}
   onChange={setNotes} onSubmit={()=>void save()} onClose={close}/>
  <InstructionDeleteModal row={removing} onConfirm={()=>{if(removing)remove(removing.id);}} onClose={()=>setRemoving(null)}/>
 </>;
}
