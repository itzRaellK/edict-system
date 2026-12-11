import {lazy,Suspense,useEffect,useState} from 'react';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {runPodTableColumns} from './runpod/table-layouts';
import './integrations.css';

/**
 * Integrações: one tab per paid or external service, each with the same frame (cards of figures, a table of what
 * the service runs for us and a modal to edit it). Credentials stay in Configurações → Secrets.
 * A new integration only adds its entry here and its own folder.
 */
const integrations=[
 {id:'runpod',path:'#/integracoes/runpod',label:'RunPod',Page:lazy(()=>import('./runpod/RunPodIntegration')),columns:runPodTableColumns},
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
 return <WorkspacePage title="Integrações" scroll navigation={<nav className="settings-sections" aria-label="Integrações">{integrations.map(item=><a key={item.id} href={item.path} aria-current={item===selected?'page':undefined} id={`integration-${item.id}-tab`}>{item.label}</a>)}</nav>}>
  <section className="settings-section-content integration-page" key={selected.id} aria-labelledby={`integration-${selected.id}-tab`}>
   <Suspense fallback={<PageSkeleton label={`Carregando ${selected.label}`} columns={selected.columns}/>}><Page/></Suspense>
  </section>
 </WorkspacePage>;
}
