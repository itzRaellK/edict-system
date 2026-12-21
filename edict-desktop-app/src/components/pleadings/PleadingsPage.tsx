import {lazy,Suspense,useEffect,useState} from 'react';
import type {UserProfile} from '../../../shared/profile';
import {PageSkeleton} from '../data/DataSkeleton';
import {pleadingUuid} from '../../../shared/pleadings';
import {WorkspacePage} from '../WorkspacePage';
import {pleadingsTableColumns} from './table-layouts';

const PleadingsList=lazy(()=>import('./PleadingsList'));
const PleadingView=lazy(()=>import('./PleadingView'));
/** One tab for each practice area; `area` is its name in matters.practice_areas. */
const tabs=[
 {id:'social-security',path:'#/pecas/previdenciario',area:'Previdenciário'},
 {id:'consumer',path:'#/pecas/consumidor',area:'Consumidor'},
 {id:'labor',path:'#/pecas/trabalhista',area:'Trabalhista'},
] as const;
/** Peças: the pleadings written by the agents, by area; opening one shows its own page, `<tab>/<id>`. */
export default function PleadingsPage({profile}:{profile:UserProfile}){
 const [path,setPath]=useState(()=>location.hash);
 useEffect(()=>{
  const change=()=>setPath(location.hash);
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 const selected=tabs.find(tab=>path===tab.path||path.startsWith(tab.path+'/'))??tabs[0],last=path.slice(selected.path.length+1),opened=pleadingUuid(last)?last:null,activeId=`pleadings-${selected.id}-tab`;
 return <WorkspacePage title="Peças" className={opened?'pleading-page':''} body={{key:selected.id,...(opened?{}:{'aria-labelledby':activeId})}}
  tabs={opened?undefined:{label:'Abas de Peças',activeId,items:tabs.map(tab=>({id:`pleadings-${tab.id}-tab`,href:tab.path,label:tab.area}))}}>
  <Suspense fallback={<PageSkeleton label="Carregando peças" columns={pleadingsTableColumns}/>}>{opened
   ?<PleadingView key={opened} id={opened} onBack={()=>{location.hash=selected.path;}}/>
   :<PleadingsList profile={profile} area={selected.area} onOpen={id=>{location.hash=`${selected.path}/${id}`;}}/>}</Suspense>
 </WorkspacePage>;
}
