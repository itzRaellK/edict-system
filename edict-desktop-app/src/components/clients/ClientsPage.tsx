import {lazy,Suspense,useState} from 'react';
import type {UserProfile} from '../../../shared/profile';
import type {Client} from '../../../shared/clients';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {clientsTableColumns} from './table-layouts';

const ClientsList=lazy(()=>import('./ClientsList'));
const ClientFolder=lazy(()=>import('./ClientFolder'));
/** Clientes is a single page; the folder icon opens the client's documents inside it, with a back button. */
export default function ClientsPage({profile}:{profile:UserProfile}){
 const [folder,setFolder]=useState<Client|null>(null);
 return <WorkspacePage title="Clientes">
  <section className="settings-section-content">
   <Suspense fallback={<PageSkeleton label="Carregando clientes" columns={clientsTableColumns}/>}>
    {folder?<ClientFolder key={folder.id} client={folder} profile={profile} onBack={()=>setFolder(null)}/>:<ClientsList profile={profile} onOpenFolder={setFolder}/>}
   </Suspense>
  </section>
 </WorkspacePage>;
}
