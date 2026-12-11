import {lazy,Suspense} from 'react';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {AuditChart} from './AuditChart';
import {auditTableColumns} from './table-layouts';
import './audit.css';

const AuditList=lazy(()=>import('./AuditList'));
/** Auditoria: the events of the audit schema, a line chart of the period and the table below, each with its own filters. */
export default function AuditPage(){
 return <WorkspacePage title="Auditoria" scroll>
  <section className="settings-section-content audit-page">
   <AuditChart/>
   <Suspense fallback={<PageSkeleton label="Carregando eventos" columns={auditTableColumns}/>}><AuditList/></Suspense>
  </section>
 </WorkspacePage>;
}
