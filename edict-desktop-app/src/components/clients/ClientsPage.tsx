import {lazy,Suspense,useState} from 'react';
import type {UserProfile} from '../../../shared/profile';
import type {Client} from '../../../shared/clients';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {ContextSplit,type ContextPerson} from '../context/ContextPanel';
import {clientsTableColumns} from './table-layouts';

const ClientsList=lazy(()=>import('./ClientsList'));
const ClientFolder=lazy(()=>import('./ClientFolder'));
const ClientCases=lazy(()=>import('./ClientCases'));
/** Clientes is a single page; the folder and process icons open the client's documents or processes inside it, with a back button. */
export default function ClientsPage({profile}:{profile:UserProfile}){
 const [open,setOpen]=useState<{view:'folder'|'cases';client:Client}|null>(null);
 const [context,setContext]=useState<ContextPerson|null>(null);
 return <WorkspacePage title="Clientes">
  <section className="settings-section-content">
   <Suspense fallback={<PageSkeleton label="Carregando clientes" columns={clientsTableColumns}/>}>
    {open?.view==='folder'?<ClientFolder key={open.client.id} client={open.client} profile={profile} onBack={()=>setOpen(null)}/>
     :open?.view==='cases'?<ClientCases key={open.client.id} client={open.client} profile={profile} onBack={()=>setOpen(null)}/>
     :<ContextSplit person={context} onClose={()=>setContext(null)}>
       <ClientsList profile={profile} onOpenFolder={client=>{setContext(null);setOpen({view:'folder',client});}} onOpenCases={client=>{setContext(null);setOpen({view:'cases',client});}}
        onOpenContext={client=>setContext(current=>current?.document===client.document?null:{name:client.name,document:client.document})}/>
      </ContextSplit>}
   </Suspense>
  </section>
 </WorkspacePage>;
}
