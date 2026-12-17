import type {BeginRowUpdate} from '../data/useRowUpdates';
import {toast} from '../toast';
import {useCallback,useEffect,useRef,useState} from 'react';
import {caseLabel,trackLabels,type Case,type CaseProgress} from '../../../shared/cases';
import {Button} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {caseMessages} from './CaseModal';
import './cases.css';

function describe(entry:CaseProgress){
 if(entry.kind==='started')return `Processo iniciado em ${entry.stage.name}`;
 if(entry.kind==='situation_changed')return `Situação alterada para ${entry.situation?.name??'—'}`;
 return `Concluiu ${entry.activity?.name??'atividade'} (${entry.stage.name})`;
}

/** Where the process is in the flow: complete the current activity, change the situation and read the history. */
export function CaseProgressModal({row,onClose,onChanged,beginRowUpdate}:{row:Case|null;onClose():void;onChanged(row:Case):void;beginRowUpdate?:BeginRowUpdate}){
 const [history,setHistory]=useState<CaseProgress[]|null>(null),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const alive=useRef(false),request=useRef(0),{play}=useExperience();
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const loadHistory=useCallback(async(id:string)=>{
  const current=++request.current;
  try{
   const result=await window.edict?.cases.progress({id});
   if(!alive.current||current!==request.current)return;
   if(result?.ok)setHistory(result.data);else{setFailed(true);toast.error(caseMessages[result?.code??'unavailable']);play('error');}
  }catch{if(alive.current&&current===request.current){setFailed(true);toast.error(caseMessages.unavailable);play('error');}}
 },[]);
 useEffect(()=>{setHistory(null);setFailed(false);if(row)void loadHistory(row.id);else request.current++;},[row?.id,loadHistory]);
 const loadSituations=useCallback(async(search:string,offset:number)=>{
  const result=await window.edict?.cases.options({field:'situation',search,offset});
  if(!result?.ok)throw new Error('Não foi possível carregar as situações.');
  return result.data;
 },[]);
 async function run(action:()=>Promise<{ok:true;data:Case}|{ok:false;code:keyof typeof caseMessages}|undefined>){
  if(!row||busy)return;
  const finishUpdate=beginRowUpdate?.(row.id);
  setBusy(true);play('submit');
  try{
   const result=await action();
   if(!alive.current)return;
   if(result?.ok){onChanged(result.data);play('success');void loadHistory(result.data.id);}
   else{toast.error(caseMessages[result?.code??'unavailable']);play('error');}
  }catch{if(alive.current){toast.error(caseMessages.unavailable);play('error');}}
  finally{finishUpdate?.();if(alive.current)setBusy(false);}
 }
 const closed=!!row&&(row.situation.closes_case||row.status!=='active');
 return <Modal open={!!row} title="Andamento" size="user" busy={busy} onClose={onClose} footer={<Button variant="text" disabled={busy} onClick={onClose}>Fechar</Button>}>
  {row&&<div className="modal-form user-form case-progress">
   <fieldset className="user-field-group"><legend>{caseLabel(row)}</legend>
    <dl className="case-current">
     <div><dt>Estágio</dt><dd>{row.stage.name} · via {trackLabels[row.stage.track].toLowerCase()}</dd></div>
     <div><dt>Atividade atual</dt><dd>{row.activity.name}</dd></div>
    </dl>
    <Button disabled={busy||closed} onClick={()=>void run(()=>window.edict!.cases.advance({id:row.id,activityId:row.activity.id}))}>
     {busy?'Salvando…':'Concluir atividade'}
    </Button>
    <SearchableSelect label="Situação" disabled={busy||row.status!=='active'} selected={{value:row.situation.id,label:row.situation.name}} loadOptions={loadSituations}
     onChange={(value?:SelectedOption)=>{if(value?.value&&value.value!==row.situation.id)void run(()=>window.edict!.cases.setSituation({id:row.id,situationId:value.value!}));}}/>
    {closed&&<p className="case-closed-note">Processo encerrado: altere a situação para Em andamento para continuar o fluxo.</p>}
   </fieldset>
   <fieldset className="user-field-group"><legend>Histórico</legend>
    {history===null&&!failed&&<SkeletonGroup label="Carregando histórico" className="case-history">{[0,1,2].map(index=><Skeleton key={index} variant="field"/>)}</SkeletonGroup>}
    {history&&<ol className="case-history">
     {[...history].reverse().map(entry=><li key={entry.id}>
      <span className="case-history-text">{describe(entry)}</span>
      <span className="case-history-meta">{new Date(entry.created_at).toLocaleString('pt-BR')}{entry.author?` · ${entry.author.name}`:''}</span>
     </li>)}
    </ol>}
   </fieldset>

  </div>}
 </Modal>;
}
