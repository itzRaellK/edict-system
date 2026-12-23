import {toast} from '../toast';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {DocumentType,DocumentTypeFailure,DocumentTypeHistoryItem,DocumentTypeResult,MarkerPlace} from '../../../shared/document-types';
import {folderLabels,validTitlePattern} from '../../../shared/document-types';
import {Button} from '../../design-system/primitives';
import {StatusChip} from '../StatusChip';
import {useExperience} from '../../feedback/ExperienceProvider';
import {DataTable,TableRowActions,type TableColumn} from '../data/DataTable';
import {formatUpdatedAt} from '../data/TableStructure';
import {TableFilters,includesText,type FilterValues} from '../data/TableFilters';
import {useInfiniteData} from '../data/useInfiniteData';
import {useViewState} from '../data/session-cache';
import {CatalogDeleteModal} from './CatalogDeleteModal';
import {DocumentTypeModal,type DocumentTypeEditor} from './DocumentTypeModal';
import {DocumentTypeHistoryModal} from './DocumentTypeHistoryModal';
import {documentTypesTableColumns} from './table-layouts';

const messages:Record<DocumentTypeFailure,string>={
  validation:'Confira os campos preenchidos.',name_conflict:'Esse nome ou sinônimo já é de outro tipo ativo.',
  marker_conflict:'Essa frase já reconhece outro tipo ativo no mesmo lugar.',
  pattern_invalid:'Padrão de nome inválido: use {tipo} (obrigatório), {titular} e {data}, sem / \\ : * ? " < > |.',
  marker_short:'A frase precisa de pelo menos 6 caracteres.',denied:'Sua sessão não permite esta alteração.',not_found:'Tipo de documento não encontrado.',
  in_use:'Este tipo possui vínculos. Inative-o para preservar esses dados.',unavailable:'Não foi possível acessar os dados. Tente novamente.',failed:'Não foi possível concluir a operação.',
};
const statusOptions=async()=>({options:[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}],nextOffset:null});
const matches=(row:DocumentType,filters:FilterValues)=>Object.entries(filters).every(([key,option])=>option===undefined||(key==='search'?includesText(row.name,option.value):row.status===option.value));

/** Configurações → Tipos de documento: o catálogo do escritório que o tratamento de documentos usa (etapa 6). */
export default function DocumentTypesPage(){
  const alive=useRef(false),{play}=useExperience();
  const [filters,setFilters]=useViewState<FilterValues>('document-types:filters',{});
  const [editor,setEditor]=useState<DocumentTypeEditor|null>(null),[deleting,setDeleting]=useState<DocumentType|null>(null);
  const [history,setHistory]=useState<{name:string;items:DocumentTypeHistoryItem[];loading:boolean}|null>(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const loader=useCallback(async(after:string|null)=>{
    const selected=Object.fromEntries(Object.entries(filters).flatMap(([key,option])=>option===undefined?[]:[[key,option.value]]));
    const result=await window.edict?.documentTypes.list({after,filters:selected});if(!result?.ok)throw new Error(messages[result?.code??'unavailable']);return result.data;
  },[filters]);
  const data=useInfiniteData(loader,{key:['document-types',filters],matches:row=>matches(row,filters)});
  const fail=(code:DocumentTypeFailure)=>{toast.error(messages[code]);play('error');};
  /** One write, then the type read back: the table row and the open editor show the same thing. */
  async function run(id:string|null,call:()=>Promise<DocumentTypeResult<DocumentType|null>|undefined>,done?:string){
    if(busy)return false;
    const finish=data.beginRowUpdate(id);setBusy(true);
    try{
      const result=await call();if(!alive.current)return false;
      if(!result?.ok){fail(result?.code??'unavailable');return false;}
      if(result.data){data.upsert([result.data]);setEditor(current=>current&&current.id===result.data!.id?{...current,row:result.data,settingsId:result.data!.settings_id}:current);}
      if(done){toast.success(done);play('success');}
      return true;
    }catch{if(alive.current)fail('unavailable');return false;}finally{finish();if(alive.current)setBusy(false);}
  }
  function edit(row?:DocumentType){
    setEditor({id:row?.id??null,settingsId:row?.settings_id??null,row:row??null,fields:{name:row?.name??'',description:row?.description??null,category:row?.category??null,
      title_pattern:row?.title_pattern??null,review_back_side:row?.review_back_side??false,review_valid_days:row?.review_valid_days??null}});play('tap');
  }
  async function save(){
    if(!editor)return;
    // The same rule the database checks, before the write, so the person sees what to fix.
    if(editor.fields.title_pattern?.trim()&&!validTitlePattern(editor.fields.title_pattern)){fail('pattern_invalid');return;}
    const creating=!editor.id;
    await run(editor.id,async()=>{
      const result=await window.edict?.documentTypes.save({id:editor.id,settingsId:editor.settingsId,fields:editor.fields});
      // A new type stays open, to add its aliases and phrases; an edited one closes.
      if(result?.ok)setEditor(creating?{id:result.data.id,settingsId:result.data.settings_id,row:result.data,fields:editor.fields}:null);
      return result;
    },creating?'Tipo criado. Agora você pode acrescentar sinônimos e frases.':'Tipo salvo.');
  }
  async function showHistory(row:DocumentType){
    setHistory({name:row.name,items:[],loading:true});
    const result=await window.edict?.documentTypes.history({typeId:row.id}).catch(()=>undefined);
    if(!alive.current)return;
    if(!result?.ok){setHistory(null);fail(result?.code??'unavailable');return;}
    setHistory({name:row.name,items:result.data,loading:false});
  }
  const typeId=editor?.id??'';
  const columns:TableColumn<DocumentType>[]=documentTypesTableColumns.map(column=>({...column,render:{
    name:(row:DocumentType)=>row.name,
    aliases:(row:DocumentType)=>row.aliases.map(item=>item.alias).join(', ')||'—',
    category:(row:DocumentType)=>row.category?folderLabels[row.category]:'—',
    status:(row:DocumentType)=><StatusChip status={row.status}/>,
    updated_at:(row:DocumentType)=>formatUpdatedAt(row.updated_at),
    actions:(row:DocumentType)=><TableRowActions>
      <Button iconOnly size="sm" icon="edit" variant="blue-hover" label={`Editar ${row.name}`} disabled={busy} onClick={()=>edit(row)}/>
      <Button iconOnly size="sm" icon="activity" variant="blue-hover" label={`Histórico de ${row.name}`} disabled={busy} onClick={()=>void showHistory(row)}/>
      <Button iconOnly size="sm" icon={row.status==='active'?'pause':'play'} variant={row.status==='active'?'danger-hover':'blue-hover'} label={`${row.status==='active'?'Inativar':'Ativar'} ${row.name}`} disabled={busy}
        onClick={()=>void run(row.id,()=>window.edict!.documentTypes.setStatus({id:row.id,status:row.status==='active'?'inactive':'active'}),'Status atualizado.')}/>
      <Button iconOnly size="sm" icon="trash" variant="danger-hover" label={`Excluir ${row.name}`} disabled={busy} onClick={()=>setDeleting(row)}/>
    </TableRowActions>,
  }[column.key]}));
  return <>
    <DataTable updatingRows={data.updatingRows} cacheKey={data.cacheKey} label="Tipos de documento" columns={columns} rows={data.rows} rowKey={row=>row.id} loading={data.loading} hasMore={data.hasMore}
      error={data.error} onLoadMore={()=>void data.loadMore()}
      emptyMessage={Object.values(filters).some(option=>option!==undefined)?'Nenhum tipo encontrado para estes filtros.':'Nenhum tipo cadastrado. Sem tipos, o tratamento segue as regras do Edict.'}
      actions={<><TableFilters filters={[{key:'search',kind:'text',label:'Nome',selected:filters.search},{key:'status',label:'Status',selected:filters.status,loadOptions:statusOptions}]}
        disabled={busy} onApply={setFilters} onClear={()=>setFilters({})}/>
        <Button iconOnly label="Novo tipo de documento" icon="plus" variant="primary" disabled={busy} onClick={()=>edit()}/></>}/>
    <DocumentTypeModal editor={editor} busy={busy} onChange={setEditor} onSubmit={()=>void save()} onClose={()=>setEditor(null)}
      onAddAlias={alias=>run(typeId,()=>window.edict!.documentTypes.addAlias({typeId,alias}))}
      onRemoveAlias={id=>void run(typeId,()=>window.edict!.documentTypes.removeAlias({typeId,id}))}
      onAddMarker={(phrase:string,place:MarkerPlace)=>run(typeId,()=>window.edict!.documentTypes.addMarker({typeId,phrase,place}))}
      onRemoveMarker={id=>void run(typeId,()=>window.edict!.documentTypes.removeMarker({typeId,id}))}/>
    <DocumentTypeHistoryModal name={history?.name??null} items={history?.items??[]} loading={history?.loading??false} onClose={()=>setHistory(null)}/>
    <CatalogDeleteModal row={deleting} singular="Tipo de documento" busy={busy} onClose={()=>setDeleting(null)}
      onConfirm={()=>{const row=deleting;if(!row)return;void run(null,async()=>{const result=await window.edict?.documentTypes.remove({id:row.id});
        if(result?.ok){data.remove(row.id);setDeleting(null);}return result as DocumentTypeResult<null>|undefined;},'Tipo excluído.');}}/>
  </>;
}
