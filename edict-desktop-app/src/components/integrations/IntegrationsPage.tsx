import {lazy,Suspense,useEffect,useState} from 'react';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {runPodTableColumns} from './runpod/table-layouts';
import {aiUsageColumns} from './ai/table-layouts';
import './integrations.css';

/**
 * Integrações: one tab per paid or external service, each with the same frame (cards of figures, a table of what
 * the service runs for us and a modal to edit it). Credentials stay in Configurações → Secrets.
 * A new integration only adds its entry here and its own folder.
 */
const integrations=[
 {id:'runpod',path:'#/integracoes/runpod',label:'RunPod',Page:lazy(()=>import('./runpod/RunPodIntegration')),columns:runPodTableColumns},
 {id:'ia',path:'#/integracoes/ia',label:'IA',Page:lazy(()=>import('./ai/AiIntegration')),columns:aiUsageColumns},
];
export default function IntegrationsPage(){
 const [path,setPath]=useState(()=>location.hash);
 useEffect(()=>{
  const change=()=>setPath(location.hash);
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 const selected=integrations.find(item=>item.path===path)??integrations[0];
 const Page=selected.Page;
 const activeId=`integration-${selected.id}-tab`;
 return <WorkspacePage title="Integrações" scroll body={{key:selected.id,className:'integration-page','aria-labelledby':activeId}}
  tabs={{label:'Integrações',activeId,
   items:integrations.map(item=>({id:`integration-${item.id}-tab`,href:item.path,label:item.label}))}}>
   <Suspense fallback={<PageSkeleton label={`Carregando ${selected.label}`} columns={selected.columns}/>}><Page/></Suspense>
 </WorkspacePage>;
}
