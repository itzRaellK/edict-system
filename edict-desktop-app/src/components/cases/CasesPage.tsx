import {lazy,Suspense} from 'react';
import type {UserProfile} from '../../../shared/profile';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {casesTableColumns} from './table-layouts';

const CasesList=lazy(()=>import('./CasesList'));
/** Processos: every process in one table, without tabs; filters narrow the list. */
export default function CasesPage({profile}:{profile:UserProfile}){
 return <WorkspacePage title="Processos">
  <section className="settings-section-content">
   <Suspense fallback={<PageSkeleton label="Carregando processos" columns={casesTableColumns}/>}><CasesList profile={profile}/></Suspense>
  </section>
 </WorkspacePage>;
}
