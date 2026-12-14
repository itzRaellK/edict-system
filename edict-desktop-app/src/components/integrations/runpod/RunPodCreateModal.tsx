import {useEffect,useId,useRef,useState} from 'react';
import {runPodMessages,type RunPodOffer} from '../../../../shared/runpod';
import {Button,IconButton} from '../../../design-system/primitives';
import {SearchableSelect} from '../../data/SearchableSelect';
import {Modal} from '../../Modal';

const availability={HIGH:'estoque alto',MEDIUM:'estoque médio',LOW:'estoque baixo'};
const usd=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'USD',maximumFractionDigits:4});
const keyOf=(offer:RunPodOffer)=>`${offer.gpuId}/${offer.dataCenterId}`;
const labelOf=(offer:RunPodOffer)=>`${usd.format(offer.pricePerHour)}/h · ${offer.gpuName} · ${offer.vramGb} GB · ${offer.dataCenterId} · ${availability[offer.stock]}`;

export function RunPodCreateModal({open,onClose,onCreated}:{open:boolean;onClose():void;onCreated():void}){
 const formId=useId();
 const requestId=useRef('');
 const generation=useRef(0);
 const [offers,setOffers]=useState<RunPodOffer[]>([]),[selected,setSelected]=useState<RunPodOffer|null>(null);
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[registerPending,setRegisterPending]=useState(false),[error,setError]=useState('');
 const refresh=async()=>{
  const turn=++generation.current;
  setLoading(true);setError('');setOffers([]);setSelected(null);requestId.current='';
  try{
   const result=await window.edict?.runpod.catalog();
   if(turn!==generation.current)return;
   if(result?.ok)setOffers(result.data);
   else setError(runPodMessages[result?.code??'unavailable']);
  }catch{if(turn===generation.current)setError(runPodMessages.unavailable);}
  finally{if(turn===generation.current)setLoading(false);}
 };
 useEffect(()=>{
  if(open){setRegisterPending(false);void refresh();}
  return ()=>{generation.current++;};
 },[open]);
 const create=async()=>{
  if(!selected||busy)return;
  requestId.current ||= crypto.randomUUID();
  setBusy(true);setError('');
  try{
   const result=await window.edict?.runpod.create({requestId:requestId.current,gpuId:selected.gpuId,dataCenterId:selected.dataCenterId,maxPricePerHour:selected.pricePerHour});
   if(result?.ok)onCreated();
   else{
    setRegisterPending(result?.code==='register_pending');
    setError(runPodMessages[result?.code??'unavailable']);
   }
  }catch{setError(runPodMessages.unavailable);}
  finally{setBusy(false);}
 };
 return <Modal open={open} size="field" title="Novo pod de documentos" busy={busy} onClose={onClose}
  actions={<IconButton size="xs" label="Atualizar ofertas" icon="refresh" disabled={busy||loading||registerPending} onClick={()=>void refresh()}/>}
  footer={<><Button variant="text" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="submit" form={formId} disabled={!selected||busy||loading}>{busy?'Aguarde…':registerPending?'Concluir vínculo':'Criar e ligar'}</Button></>}>
  <form id={formId} className="modal-form" onSubmit={event=>{event.preventDefault();void create();}}>
   <SearchableSelect label="GPU e local" emptyOption={false} disabled={busy||loading||registerPending}
    selected={selected?{value:keyOf(selected),label:labelOf(selected)}:undefined}
    loadOptions={async(search,offset,limit)=>{
     const matches=offers.filter(offer=>labelOf(offer).toLowerCase().includes(search.trim().toLowerCase()));
     return {options:matches.slice(offset,offset+limit).map(offer=>({value:keyOf(offer),label:labelOf(offer)})),nextOffset:offset+limit<matches.length?offset+limit:null};
    }} onChange={option=>{setSelected(offers.find(offer=>keyOf(offer)===option?.value)??null);requestId.current='';setError('');}}/>
   {loading?<p className="integration-note" role="status">Consultando disponibilidade…</p>:!offers.length&&!error?<p className="integration-note">Sem vagas compatíveis no Secure Cloud agora.</p>:null}
   {offers.length>0&&<p className="integration-note">Secure Cloud. A GPU é cobrada enquanto estiver ligada, além do armazenamento.</p>}
   {error&&<p className="integration-error" role="alert">{error}</p>}
  </form>
 </Modal>;
}
