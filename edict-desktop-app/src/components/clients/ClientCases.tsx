import {lazy,Suspense} from 'react';
import {formatDocument,type Client} from '../../../shared/clients';
import type {UserProfile} from '../../../shared/profile';
import {Button} from '../../design-system/primitives';
import {PageSkeleton} from '../data/DataSkeleton';
import {clientCasesTableColumns} from '../cases/table-layouts';
import './client-folder.css';

const CasesList=lazy(()=>import('../cases/CasesList'));
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).map(part=>part[0]).filter((_,index,list)=>index===0||index===list.length-1).join('').toUpperCase();

/** The processes of one client, entered from Clientes like the documents folder; new processes come with this client. */
export default function ClientCases({client,profile,onBack}:{client:Client;profile:UserProfile;onBack():void}){
 return <section className="client-folder" aria-label={`Processos de ${client.name}`}>
  <header className="client-folder-header">
   <Button variant="text" className="client-folder-back" icon="chevron-left" text="Voltar aos clientes" onClick={onBack}/>
   <div className="client-folder-identity">
    <span className="client-folder-avatar" aria-hidden="true">{initials(client.name)}</span>
    <div><h2>{client.name}</h2><p>{formatDocument(client.document,client.person_type)}{client.city?' · '+client.city:''}</p></div>
   </div>
  </header>
  <Suspense fallback={<PageSkeleton label="Carregando processos" columns={clientCasesTableColumns}/>}>
   <CasesList profile={profile} client={{id:client.id,name:client.name}}/>
  </Suspense>
 </section>;
}
