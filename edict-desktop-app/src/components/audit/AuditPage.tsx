import {lazy,Suspense,useEffect,useState} from 'react';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {AuditChart} from './AuditChart';
import {auditTableColumns,failureTableColumns} from './table-layouts';
import './audit.css';

const AuditList=lazy(()=>import('./AuditList'));
const FailuresList=lazy(()=>import('./FailuresList'));
/**
 * Auditoria in two tabs (skill docs/skills/edict-observability): Movimentações is the audit trail (who did what and when),
 * Falhas is what broke, grouped (schema failures). The two never mix.
 */
const tabs=[
 {id:'movements',path:'#/auditoria/movimentacoes',label:'Movimentações'},
 {id:'failures',path:'#/auditoria/falhas',label:'Falhas'},
] as const;
export default function AuditPage(){
 const [path,setPath]=useState(()=>location.hash);
 useEffect(()=>{
  const change=()=>setPath(location.hash);
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 const selected=tabs.find(tab=>tab.path===path)??tabs[0];
 const activeId=`audit-${selected.id}-tab`;
 return <WorkspacePage title="Auditoria" scroll body={{key:selected.id,className:'audit-page','aria-labelledby':activeId}}
  tabs={{label:'Abas da auditoria',activeId,
   items:tabs.map(tab=>({id:`audit-${tab.id}-tab`,href:tab.path,label:tab.label}))}}>
   {selected.id==='movements'
    ?<><AuditChart/><Suspense fallback={<PageSkeleton label="Carregando movimentações" columns={auditTableColumns}/>}><AuditList/></Suspense></>
    :<Suspense fallback={<PageSkeleton label="Carregando falhas" columns={failureTableColumns}/>}><FailuresList/></Suspense>}
 </WorkspacePage>;
}
