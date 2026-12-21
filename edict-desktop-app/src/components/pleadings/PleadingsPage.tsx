import {lazy,Suspense,useEffect,useState} from 'react';
import type {UserProfile} from '../../../shared/profile';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {pleadingsTableColumns} from './table-layouts';

const PleadingsList=lazy(()=>import('./PleadingsList'));
/** One tab for each practice area; `area` is its name in matters.practice_areas. */
const tabs=[
 {id:'social-security',path:'#/pecas/previdenciario',area:'Previdenciário'},
 {id:'consumer',path:'#/pecas/consumidor',area:'Consumidor'},
 {id:'labor',path:'#/pecas/trabalhista',area:'Trabalhista'},
] as const;
/** Peças: the pleadings written by the agents, by area, followed from the request to the conclusion. */
export default function PleadingsPage({profile}:{profile:UserProfile}){
 const [path,setPath]=useState(()=>location.hash);
 useEffect(()=>{
  const change=()=>setPath(location.hash);
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 const selected=tabs.find(tab=>tab.path===path)??tabs[0],activeId=`pleadings-${selected.id}-tab`;
 return <WorkspacePage title="Peças" body={{key:selected.id,'aria-labelledby':activeId}}
  tabs={{label:'Abas de Peças',activeId,items:tabs.map(tab=>({id:`pleadings-${tab.id}-tab`,href:tab.path,label:tab.area}))}}>
  <Suspense fallback={<PageSkeleton label="Carregando peças" columns={pleadingsTableColumns}/>}><PleadingsList profile={profile} area={selected.area}/></Suspense>
 </WorkspacePage>;
}
