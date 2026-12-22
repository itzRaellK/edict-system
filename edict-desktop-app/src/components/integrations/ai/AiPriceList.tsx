import {useCallback,useState} from 'react';
import {aiMessages,providerLabels,type AiPrice} from '../../../../shared/ai';
import {Button} from '../../../design-system/primitives';
import {DataTable,TableRowActions,type TableColumn} from '../../data/DataTable';
import {formatUpdatedAt} from '../../data/TableStructure';
import {useInfiniteData} from '../../data/useInfiniteData';
import {StatusChip} from '../../StatusChip';
import {toast} from '../../toast';
import {AiPriceModal} from './AiPriceModal';
import {AiPriceDeleteModal} from './AiPriceDeleteModal';
import {aiPriceColumns} from './table-layouts';

const price=(value:number|null,currency:string)=>value===null?'Igual à entrada':new Intl.NumberFormat('pt-BR',{style:'currency',currency,maximumFractionDigits:4}).format(value);
const day=(value:string)=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(value));

/** Price list of the models: each call is costed by the price in force when it happened. */
export default function AiPriceList(){
 const [editing,setEditing]=useState<{price:AiPrice|null}|null>(null),[removing,setRemoving]=useState<AiPrice|null>(null);
 const loader=useCallback(async(after:string|null)=>{
  const result=await window.edict?.ai.prices({after});
  if(!result?.ok)throw new Error(aiMessages[result?.code??'unavailable']);
  return result.data;
 },[]);
 const data=useInfiniteData(loader,{key:['ai:prices']});
 const remove=async(row:AiPrice)=>{
  setRemoving(null);
  const finish=data.beginRowUpdate(row.id);
  try{
   const result=await window.edict?.ai.removePrice({id:row.id});
   if(result?.ok||result?.code==='not_found'){data.remove(row.id);toast.success('Preço excluído.');}
   else toast.error(aiMessages[result?.code??'unavailable']);
  }catch{toast.error(aiMessages.unavailable);}
  finally{finish();}
 };
 const renderers:Record<typeof aiPriceColumns[number]['key'],TableColumn<AiPrice>['render']>={
  model:row=>row.model,
  provider:row=>providerLabels[row.provider],
  input:row=>price(row.input_price,row.currency),
  cached:row=>price(row.cached_input_price,row.currency),
  output:row=>price(row.output_price,row.currency),
  valid_from:row=>day(row.valid_from),
  status:row=><StatusChip status={row.status}/>,
  updated_at:row=>formatUpdatedAt(row.updated_at),
  actions:row=><TableRowActions>
   <Button iconOnly size="xs" variant="blue-hover" icon="edit" label={`Editar preço: ${row.model}`} disabled={data.updatingRows.has(row.id)} onClick={()=>setEditing({price:row})}/>
   <Button iconOnly size="xs" variant="danger-hover" icon="trash" label={`Excluir preço: ${row.model}`} disabled={data.updatingRows.has(row.id)} onClick={()=>setRemoving(row)}/>
  </TableRowActions>,
 };
 const columns=aiPriceColumns.map(column=>({...column,render:renderers[column.key]}));
 return <>
  <DataTable cacheKey={data.cacheKey} updatingRows={data.updatingRows} label="Preços dos modelos" columns={columns} rows={data.rows} rowKey={row=>row.id}
   loading={data.loading} hasMore={data.hasMore} error={data.error} onLoadMore={()=>void data.loadMore()}
   emptyMessage="Nenhum preço cadastrado. Sem preço, as chamadas aparecem sem custo."
   actions={<Button iconOnly label="Novo preço" icon="plus" variant="primary" onClick={()=>setEditing({price:null})}/>}/>
  <AiPriceModal open={!!editing} price={editing?.price??null} onClose={()=>setEditing(null)}
   onSaved={saved=>{data.upsert([saved]);setEditing(null);toast.success('Preço salvo.');}}/>
  <AiPriceDeleteModal price={removing} onClose={()=>setRemoving(null)} onConfirm={()=>{if(removing)void remove(removing);}}/>
 </>;
}
