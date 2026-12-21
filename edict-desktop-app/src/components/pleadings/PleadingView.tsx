import {useCallback,useEffect,useRef,useState} from 'react';
import {formatDocument} from '../../../shared/clients';
import {pleadingRefreshMs,type PleadingDetail,type PleadingResult} from '../../../shared/pleadings';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useSessionCache} from '../data/session-cache';
import {formatUpdatedAt} from '../data/TableStructure';
import {toast} from '../toast';
import {PleadingConfirmModal} from './PleadingConfirmModal';
import {pleadingMessage,processNumber,situationLabels} from './pleading-text';
import '../clients/client-folder.css';
import './pleadings.css';

const origins={generated:'Escrita pela IA',edited:'Editada no Edict',uploaded:'Enviada'} as const;
/** The page of one pleading: what the person must check, the versions of the document and the conclusion. */
export default function PleadingView({id,onBack}:{id:string;onBack():void}){
 const [detail,setDetail]=useState<PleadingDetail|null>(null),[busy,setBusy]=useState(false),[concluding,setConcluding]=useState(false);
 const request=useRef(0),alive=useRef(false),back=useRef(onBack),shown=useRef(''),cache=useSessionCache(),{play}=useExperience();back.current=onBack;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current++;};},[]);
 const load=useCallback(async(quiet=false)=>{
  const current=++request.current,result=await window.edict?.pleadings.get({id}).catch(()=>undefined);
  if(!alive.current||current!==request.current)return;
  if(result?.ok){
   // The list was read before what changed here: it is read again on the way back.
   const state=result.data.pleading.situation+result.data.pleading.draftId;
   if(shown.current&&shown.current!==state)cache?.invalidateQueries();
   shown.current=state;setDetail(result.data);
  }else if(!quiet){toast.error(pleadingMessage(result?.code));back.current();}
 },[id,cache]);
 useEffect(()=>{void load();},[load]);
 const pleading=detail?.pleading,working=pleading?.situation==='generating',draft=detail?.drafts[0];
 useEffect(()=>{
  if(!working)return;
  const timer=setInterval(()=>{if(!document.hidden)void load(true);},pleadingRefreshMs);return()=>clearInterval(timer);
 },[working,load]);
 async function act<T>(work:()=>Promise<PleadingResult<T>>,done:(data:T)=>string|null){
  if(busy)return;
  setBusy(true);
  try{
   const result=await work();
   if(!alive.current)return;
   if(!result.ok){toast.error(pleadingMessage(result.code));play('error');return;}
   const message=done(result.data);
   if(message){toast.success(message);play('success');}
   await load(true);
  }catch{if(alive.current){toast.error(pleadingMessage(undefined));play('error');}}
  finally{if(alive.current)setBusy(false);}
 }
 const save=(draftId:string)=>void act(()=>window.edict!.pleadings.save({draftId}),data=>data.done?'Peça baixada.':null);
 const open=detail?.pending.filter(item=>!item.resolved).length??0,editable=!!pleading&&pleading.situation!=='concluded'&&!working;
 return <section className="client-folder pleading-view" aria-label={pleading?`${pleading.type} de ${pleading.clientName}`:'Peça'}>
  <header className="client-folder-header">
   <Button variant="text" className="client-folder-back" icon="chevron-left" text="Voltar às peças" onClick={onBack}/>
   {pleading&&<div className="pleading-heading">
    <div className="client-folder-identity"><div>
     <h2>{pleading.type} · {pleading.clientName}</h2>
     <p>{[formatDocument(pleading.clientDocument,pleading.clientDocument.length===14?'company':'individual'),processNumber(pleading),pleading.matterType].join(' · ')}</p>
    </div></div>
    <div className="pleading-actions">
     {editable&&<Button variant="text" icon="refresh" disabled={busy} text={draft?'Escrever de novo':'Tentar novamente'}
      onClick={()=>void act(()=>window.edict!.pleadings.generate({id}),()=>'A peça voltou para a fila de escrita.')}/>}
     {draft&&editable&&<Button variant="text" icon="paperclip" disabled={busy} text="Enviar versão editada"
      onClick={()=>void act(()=>window.edict!.pleadings.upload({id,after:draft.number}),data=>data.done?'Versão editada enviada.':null)}/>}
     {draft&&<Button variant="secondary" icon="download" disabled={busy} text="Baixar" onClick={()=>save(draft.id)}/>}
     {pleading.situation==='reviewing'&&<Button icon="check" disabled={busy} text="Concluir" onClick={()=>setConcluding(true)}/>}
    </div>
   </div>}
  </header>
  {!detail||!pleading?<SkeletonGroup label="Carregando peça" className="pleading-columns"><Skeleton className="pleading-skeleton"/><Skeleton className="pleading-skeleton"/></SkeletonGroup>
  :<div className="pleading-columns">
   <section aria-labelledby="pleading-check-title">
    <h3 id="pleading-check-title">{detail.pending.length?`A conferir${open?` (${open})`:''}`:'Situação'}</h3>
    {(!detail.pending.length||pleading.situation!=='reviewing')&&<p className="pleading-note" role="status">{situationLabels[pleading.situation]}
     {working&&' Os agentes estão lendo os documentos e escrevendo. Costuma levar alguns minutos; você pode sair desta página.'}
     {pleading.situation==='failed'&&'. '+pleadingMessage(pleading.errorCode)}</p>}
    {detail.pending.length>0&&<ul className="pleading-list pleading-checks">{detail.pending.map(item=><li key={item.id}>
     <label><input type="checkbox" checked={item.resolved} disabled={busy||pleading.situation==='concluded'}
      onChange={event=>{const resolved=event.target.checked;void act(()=>window.edict!.pleadings.resolve({id:item.id,resolved}),()=>null);}}/>
      <span data-resolved={item.resolved}>{item.description}{item.resolvedBy&&<small> · {item.resolvedBy}</small>}</span></label>
    </li>)}</ul>}
   </section>
   <aside>
    {detail.drafts.length>0&&<section aria-labelledby="pleading-drafts-title"><h3 id="pleading-drafts-title">Versões</h3>
     <ul className="pleading-list">{detail.drafts.map((item,index)=><li key={item.id}>
      <span className="pleading-line"><span>Versão {item.number}{index===0?' (atual)':''}</span><small>{origins[item.origin]}{item.origin!=='generated'&&item.author?` por ${item.author}`:''} · {formatUpdatedAt(item.createdAt)}</small></span>
      <Button iconOnly size="sm" label={`Baixar versão ${item.number}`} icon="download" variant="blue-hover" disabled={busy} onClick={()=>save(item.id)}/>
     </li>)}</ul></section>}
    {detail.knowledge.length>0&&<section aria-labelledby="pleading-knowledge-title"><h3 id="pleading-knowledge-title">Orientações usadas</h3>
     <ul className="pleading-list">{detail.knowledge.map(item=><li key={item.title}><span className="pleading-line"><span>{item.title}</span><small>{item.training?'Treinamento das Memórias':item.title==='Memória do escritório'?'Regras do escritório':'Guia do sistema'}</small></span></li>)}</ul></section>}
    {pleading.instructions&&<section aria-labelledby="pleading-instructions-title"><h3 id="pleading-instructions-title">Orientação do caso</h3><p className="pleading-note">{pleading.instructions}</p></section>}
   </aside>
  </div>}
  <PleadingConfirmModal action={concluding?'conclude':null} pleading={pleading?{...pleading,pendingCount:open}:null} busy={busy} onClose={()=>setConcluding(false)}
   onConfirm={()=>void act(()=>window.edict!.pleadings.conclude({id}),()=>{setConcluding(false);return 'Peça concluída e guardada na pasta do processo.';})}/>
 </section>;
}
