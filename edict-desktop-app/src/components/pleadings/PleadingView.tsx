import {useCallback,useEffect,useRef,useState} from 'react';
import {formatDocument} from '../../../shared/clients';
import {pleadingRefreshMs,type PleadingDetail,type PleadingResult} from '../../../shared/pleadings';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Icon} from '../Icon';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useSessionCache} from '../data/session-cache';
import {toast} from '../toast';
import {PresencePeople} from '../presence/PresencePeople';
import {useRecordPresence} from '../presence/useRecordPresence';
import {CaseDocuments} from './CaseDocuments';
import {PleadingPendencies} from './PleadingPendencies';
import {PleadingConfirmModal} from './PleadingConfirmModal';
import {PleadingEditor} from './PleadingEditor';
import {processNumber} from '../cases/case-option';
import {pleadingMessage,situationLabels} from './pleading-text';
import '../clients/client-folder.css';
import '../context/context.css';
import './pleadings.css';

/** What the document area says while there is no document to open. */
function documentState({pleading,drafts}:PleadingDetail){
 if(pleading.situation==='generating')return 'Escrevendo a peça…';
 return pleading.situation==='failed'?pleadingMessage(pleading.errorCode):drafts.length?'Abrindo o documento…':pleading.situation==='concluded'?'Peça guardada na pasta do processo.':'Nenhum rascunho disponível. Os rascunhos ficam disponíveis por 48 horas.';
}
/** Inside a pleading: the document in the Word editor, with the files of its process beside it. */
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
 const editable=!!draft&&!working&&pleading?.situation!=='concluded',presence=useRecordPresence('pleading',pleading?id:null,editable);
 // The editor opens once, in the right mode: when this person edits, or when someone else already does (then it reads).
 const settled=!!presence.session&&(!editable||!!presence.editor);
 // Editing keeps the draft identity; generating or uploading opens a new document.
 const written=draft?.id??'';
 const taken=!!presence.editor&&!presence.editing,typing=useRef(false),pending=useCallback((value:boolean)=>{typing.current=value;},[]);
 /** What was just typed takes a moment to reach the server of the editor. */
 async function typed(){for(let wait=0;typing.current&&wait<50;wait++)await new Promise(done=>setTimeout(done,100));}
 useEffect(()=>{
  if(!working&&!draft)return;
  const timer=setInterval(()=>{if(!document.hidden)void load(true);},working?pleadingRefreshMs:60_000);return()=>clearInterval(timer);
 },[working,draft?.id,load]);
 useEffect(()=>{
  if(!draft)return;
  const remaining=Math.max(0,Date.parse(draft.createdAt)+48*60*60*1000-Date.now());
  const timer=setTimeout(()=>void load(true),remaining+1000);return()=>clearTimeout(timer);
 },[draft?.id,draft?.createdAt,load]);
 async function act<T>(work:()=>Promise<PleadingResult<T>>,done:(data:T)=>string|null){
  if(busy)return;
  setBusy(true);
  try{
   await typed();
   const result=await work();
   if(!alive.current)return;
   if(!result.ok){toast.error(pleadingMessage(result.code));play('error');return;}
   const message=done(result.data);
   if(message){toast.success(message);play('success');}
   await load(true);
  }catch{if(alive.current){toast.error(pleadingMessage(undefined));play('error');}}
  finally{if(alive.current)setBusy(false);}
 }
 /** The file leaves with what is open in the editor, whoever is editing. */
 async function download():Promise<PleadingResult<{done:boolean}>>{
  const kept=await window.edict!.pleadings.keep({id});if(!kept.ok)return kept;
  const latest=await window.edict!.pleadings.get({id});if(!latest.ok)return latest;
  const current=latest.data.drafts[0];if(!current)return {ok:false,code:'pleading_without_draft'};
  return window.edict!.pleadings.save({draftId:current.id});
 }
 // There is a document, still on the way to the editor.
 const waiting=!!draft&&!working;
 return <section className="client-folder pleading-view" aria-label={pleading?`${pleading.type} de ${pleading.clientName}`:'Peça'}>
  <header className="client-folder-header">
   <div className="pleading-heading">
    <div className="pleading-title"><Button iconOnly size="sm" label="Voltar às peças" icon="chevron-left" onClick={onBack}/>
    {pleading?<div>
     <h2>{pleading.clientName}</h2>
     <div className="pleading-meta"><p><span role="status">{pleading.type} · {situationLabels[pleading.situation]}</span>{['',formatDocument(pleading.clientDocument,pleading.clientDocument.length===14?'company':'individual'),processNumber(pleading),pleading.matterType].join(' · ')}</p><PleadingPendencies items={detail?.pending??null} onChanged={()=>void load(true)}/></div>
    </div>:<SkeletonGroup label="Carregando peça"><Skeleton width={260}/></SkeletonGroup>}</div>
    <div className="pleading-actions">
     <PresencePeople presence={presence} editable={editable}/>
     {editable&&presence.session&&!presence.editor&&<Button iconOnly label="Editar" icon="edit" onClick={presence.takeEdit}/>}
     <Button iconOnly label="Gerar" tooltip={draft?'Gerar novamente e descartar o rascunho atual':'Gerar'} icon="refresh" disabled={busy||!pleading||working||taken||pleading.situation==='concluded'}
      onClick={()=>void act(()=>window.edict!.pleadings.generate({id}),()=>draft?'Rascunho anterior descartado. Nova peça na fila.':'A peça foi para a fila de escrita.')}/>
     <Button iconOnly label="Baixar" icon="download" disabled={busy||!draft} onClick={()=>void act(download,data=>data.done?'Peça baixada.':null)}/>
     <Button iconOnly label="Concluir" icon="check" variant="primary" disabled={busy||taken||pleading?.situation!=='reviewing'} onClick={()=>setConcluding(true)}/>
    </div>
   </div>
  </header>
  <div className="context-split is-open pleading-columns">
   {draft&&!working&&pleading&&settled?<PleadingEditor key={written+pleading.situation} id={id} label={`Documento de ${pleading.clientName}`} presence={presence} onPending={pending}/>
   :<section className="pleading-document" aria-label="Documento da peça" aria-busy={!detail||working||waiting}>
    {!detail||waiting||draft&&!working?<Skeleton className="pleading-block-skeleton"/>:<><Icon name="document"/><p>{documentState(detail)}</p></>}
   </section>}
   <CaseDocuments clientId={pleading?.clientId} caseId={pleading?.caseId}/>
  </div>
  <PleadingConfirmModal action={concluding?'conclude':null} pleading={pleading??null} busy={busy} onClose={()=>setConcluding(false)}
   onConfirm={()=>void act(()=>window.edict!.pleadings.conclude({id}),()=>{setConcluding(false);return 'Peça concluída e guardada na pasta do processo.';})}/>
 </section>;
}
