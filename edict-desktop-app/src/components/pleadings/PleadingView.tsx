import {useCallback,useEffect,useRef,useState} from 'react';
import {formatDocument} from '../../../shared/clients';
import {pleadingRefreshMs,type PleadingDetail,type PleadingResult} from '../../../shared/pleadings';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Icon} from '../Icon';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useSessionCache,useViewState} from '../data/session-cache';
import {toast} from '../toast';
import {CaseDocuments} from './CaseDocuments';
import {PleadingConfirmModal} from './PleadingConfirmModal';
import {pleadingMessage,processNumber,situationLabels} from './pleading-text';
import '../clients/client-folder.css';
import '../context/context.css';
import './pleadings.css';

/** What the document area says until the Word editor is connected to it (docs/application/22-editor-de-documentos.md). */
function documentState({pleading,drafts}:PleadingDetail){
 if(pleading.situation==='generating')return 'Escrevendo a peça…';
 if(pleading.situation==='failed')return pleadingMessage(pleading.errorCode);
 return drafts[0]?`Versão ${drafts[0].number} pronta. O editor Word ainda não está conectado; use Baixar para abrir o arquivo.`:'Nenhum documento gerado.';
}
/** Inside a pleading: the document, with the files of its process beside it. */
export default function PleadingView({id,onBack}:{id:string;onBack():void}){
 const [detail,setDetail]=useState<PleadingDetail|null>(null),[busy,setBusy]=useState(false),[concluding,setConcluding]=useState(false);
 const [documentsOpen,setDocumentsOpen]=useViewState('pleadings:documents',true);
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
 return <section className="client-folder pleading-view" aria-label={pleading?`${pleading.type} de ${pleading.clientName}`:'Peça'}>
  <header className="client-folder-header">
   <Button variant="text" className="client-folder-back" icon="chevron-left" text="Voltar às peças" onClick={onBack}/>
   <div className="pleading-heading">
    {pleading?<div className="client-folder-identity"><div>
     <h2>{pleading.clientName}</h2>
     <p>{[formatDocument(pleading.clientDocument,pleading.clientDocument.length===14?'company':'individual'),processNumber(pleading),pleading.matterType].join(' · ')}</p>
     <p role="status">{pleading.type} · {situationLabels[pleading.situation]}</p>
    </div></div>:<SkeletonGroup label="Carregando peça"><Skeleton width={260}/></SkeletonGroup>}
    <div className="pleading-actions">
     <Button iconOnly label="Gerar" icon="refresh" disabled={busy||!pleading||working||pleading.situation==='concluded'}
      onClick={()=>void act(()=>window.edict!.pleadings.generate({id}),()=>'A peça foi para a fila de escrita.')}/>
     <Button iconOnly label="Baixar" icon="download" disabled={busy||!draft} onClick={()=>void act(()=>window.edict!.pleadings.save({draftId:draft!.id}),data=>data.done?'Peça baixada.':null)}/>
     <Button iconOnly label="Concluir" icon="check" variant="primary" disabled={busy||pleading?.situation!=='reviewing'} onClick={()=>setConcluding(true)}/>
     <Button iconOnly label={documentsOpen?'Recolher documentos do processo':'Mostrar documentos do processo'} icon="panel-open" aria-expanded={documentsOpen} aria-controls="pleading-documents" onClick={()=>setDocumentsOpen(current=>!current)}/>
    </div>
   </div>
  </header>
  <div className={`context-split pleading-columns ${documentsOpen?'is-open':''}`}>
   <section className="pleading-document" aria-label="Documento da peça" aria-busy={!detail||working}>
    {detail&&<><Icon name="document"/><p>{documentState(detail)}</p></>}
   </section>
   <CaseDocuments id="pleading-documents" open={documentsOpen} clientId={pleading?.clientId} caseId={pleading?.caseId}/>
  </div>
  <PleadingConfirmModal action={concluding?'conclude':null} pleading={pleading??null} busy={busy} onClose={()=>setConcluding(false)}
   onConfirm={()=>void act(()=>window.edict!.pleadings.conclude({id}),()=>{setConcluding(false);return 'Peça concluída e guardada na pasta do processo.';})}/>
 </section>;
}
