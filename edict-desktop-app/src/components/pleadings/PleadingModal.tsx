import {useCallback,useEffect,useRef,useState} from 'react';
import {pleadingRefreshMs,type Pleading,type PleadingDetail,type PleadingResult} from '../../../shared/pleadings';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {formatUpdatedAt} from '../data/TableStructure';
import {toast} from '../toast';
import {pleadingMessage,situationLabels} from './pleading-text';
import './pleadings.css';

const origins={generated:'Escrita pela IA',edited:'Editada no Edict',uploaded:'Enviada'} as const;
/** One pleading: its versions, what the person must check and what guided the agents. */
export function PleadingModal({row,onClose,onChanged,onConclude}:{row:Pleading|null;onClose():void;onChanged(row:Pleading):void;onConclude(row:Pleading):void}){
 const [detail,setDetail]=useState<PleadingDetail|null>(null),[busy,setBusy]=useState(false);
 const request=useRef(0),alive=useRef(false),events=useRef({onChanged,onClose}),{play}=useExperience();events.current={onChanged,onClose};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const load=useCallback(async(id:string,quiet=false)=>{
  const current=++request.current,result=await window.edict?.pleadings.get({id}).catch(()=>undefined);
  if(!alive.current||current!==request.current)return;
  if(result?.ok){setDetail(result.data);events.current.onChanged(result.data.pleading);}
  else if(!quiet){toast.error(pleadingMessage(result?.code));events.current.onClose();}
 },[]);
 useEffect(()=>{setDetail(null);if(row)void load(row.id);else request.current++;},[row?.id,load]);
 const pleading=detail?.pleading,working=pleading?.situation==='generating';
 useEffect(()=>{
  if(!row||!working)return;
  const timer=setInterval(()=>{if(!document.hidden)void load(row.id,true);},pleadingRefreshMs);return()=>clearInterval(timer);
 },[row?.id,working,load]);
 async function act<T>(work:()=>Promise<PleadingResult<T>>,done:(data:T)=>string|null){
  if(!row||busy)return;
  setBusy(true);
  try{
   const result=await work();
   if(!alive.current)return;
   if(!result.ok){toast.error(pleadingMessage(result.code));play('error');return;}
   const message=done(result.data);
   if(message){toast.success(message);play('success');}
   await load(row.id,true);
  }catch{if(alive.current){toast.error(pleadingMessage(undefined));play('error');}}
  finally{if(alive.current)setBusy(false);}
 }
 const open=detail?.pending.filter(item=>!item.resolved).length??0,editable=!!pleading&&pleading.situation!=='concluded'&&!working;
 return <Modal open={!!row} title={row?`${row.type} · ${row.clientName}`:'Peça'} size="text" busy={busy} onClose={onClose} footer={<>
   {editable&&<Button variant="text" disabled={busy} onClick={()=>void act(()=>window.edict!.pleadings.generate({id:row!.id}),()=>'A peça voltou para a fila de escrita.')}>{detail?.drafts.length?'Escrever de novo':'Tentar novamente'}</Button>}
   <Button variant="text" disabled={busy} onClick={onClose}>Fechar</Button>
   {pleading?.situation==='reviewing'&&<Button disabled={busy} onClick={()=>onConclude(pleading)}>Concluir</Button>}
  </>}>
  {!detail||!pleading?<SkeletonGroup label="Carregando peça" className="pleading-detail"><Skeleton className="pleading-skeleton"/><Skeleton className="pleading-skeleton"/><Skeleton className="pleading-skeleton"/></SkeletonGroup>
  :<div className="modal-form pleading-detail">
   <p className="pleading-state" role="status">{situationLabels[pleading.situation]}
    {working&&' Os agentes estão lendo os documentos e escrevendo. Costuma levar alguns minutos; você pode fechar esta janela.'}
    {pleading.situation==='failed'&&'. '+pleadingMessage(pleading.errorCode)}</p>
   {detail.drafts.length>0&&<fieldset className="user-field-group"><legend>Versões</legend>
    <ul className="pleading-list">{detail.drafts.map((draft,index)=><li key={draft.id}>
     <span className="pleading-line"><span>Versão {draft.number}{index===0?' (atual)':''}</span><small>{origins[draft.origin]}{draft.origin!=='generated'&&draft.author?` por ${draft.author}`:''} · {formatUpdatedAt(draft.createdAt)}</small></span>
     <Button iconOnly size="sm" label={`Baixar versão ${draft.number}`} icon="download" variant="blue-hover" disabled={busy} onClick={()=>void act(()=>window.edict!.pleadings.save({draftId:draft.id}),data=>data.done?'Peça baixada.':null)}/>
    </li>)}</ul>
    {editable&&<Button type="button" variant="secondary" icon="paperclip" disabled={busy} onClick={()=>void act(()=>window.edict!.pleadings.upload({id:row!.id,after:detail.drafts[0]!.number}),data=>data.done?'Versão editada enviada.':null)}>Enviar versão editada</Button>}
   </fieldset>}
   {detail.pending.length>0&&<fieldset className="user-field-group"><legend>A conferir{open?` (${open})`:''}</legend>
    <ul className="pleading-list">{detail.pending.map(item=><li key={item.id}>
     <label className="pleading-check"><input type="checkbox" checked={item.resolved} disabled={busy||pleading.situation==='concluded'}
      onChange={event=>{const resolved=event.target.checked;void act(()=>window.edict!.pleadings.resolve({id:item.id,resolved}),()=>null);}}/>
      <span data-resolved={item.resolved}>{item.description}{item.resolvedBy&&<small> · {item.resolvedBy}</small>}</span></label>
    </li>)}</ul>
   </fieldset>}
   {detail.knowledge.length>0&&<fieldset className="user-field-group"><legend>O que orientou a escrita</legend>
    <ul className="pleading-list">{detail.knowledge.map(item=><li key={item.title}><span className="pleading-line"><span>{item.title}</span><small>{item.training?'Treinamento das Memórias':item.title==='Memória do escritório'?'Regras do escritório':'Guia do sistema'}</small></span></li>)}</ul>
   </fieldset>}
   {pleading.instructions&&<fieldset className="user-field-group"><legend>Orientação</legend><p className="pleading-note">{pleading.instructions}</p></fieldset>}
  </div>}
 </Modal>;
}
