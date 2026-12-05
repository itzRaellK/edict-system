import {lazy,Suspense,useEffect,useState} from 'react';
import {commercialChannels,type CommercialChannel,type UserProfile} from '../../../shared/profile';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {leadsTableColumns} from './table-layouts';

const LeadsPage=lazy(()=>import('./LeadsPage'));
export const commercialTabs:{channel:CommercialChannel;path:string;label:string}[]=[
 {channel:'external',path:'#/comercial/externo',label:'Comercial externo'},
 {channel:'online',path:'#/comercial/online',label:'Comercial online'},
];
/** Each person sees only the Commercial pages their permissions grant; admin sees both. */
export function CommercialPage({profile}:{profile:UserProfile}){
 const [path,setPath]=useState(()=>location.hash);
 useEffect(()=>{
  const change=()=>setPath(location.hash);
  window.addEventListener('hashchange',change);
  return()=>window.removeEventListener('hashchange',change);
 },[]);
 const allowed=commercialChannels(profile),tabs=commercialTabs.filter(tab=>allowed.includes(tab.channel));
 const selected=tabs.find(tab=>tab.path===path)??tabs[0];
 if(!selected)return <WorkspacePage title="Comercial"><p className="settings-access" role="status">Seu papel não tem acesso ao Comercial.</p></WorkspacePage>;
 return <WorkspacePage title="Comercial" navigation={<nav className="settings-sections" aria-label="Abas do Comercial">{tabs.map(tab=><a key={tab.channel} href={tab.path} aria-current={tab===selected?'page':undefined} id={`commercial-${tab.channel}-tab`}>{tab.label}</a>)}</nav>}>
  <section className="settings-section-content" key={selected.channel} aria-labelledby={`commercial-${selected.channel}-tab`}>
   <Suspense fallback={<PageSkeleton label={`Carregando ${selected.label}`} columns={leadsTableColumns}/>}><LeadsPage profile={profile} channel={selected.channel}/></Suspense>
  </section>
 </WorkspacePage>;
}
