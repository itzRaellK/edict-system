import {lazy,Suspense} from 'react';
import type {UserProfile} from '../../../shared/profile';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {pleadingsTableColumns} from './table-layouts';

const PleadingsList=lazy(()=>import('./PleadingsList'));
/** Peças: the pleadings written by the agents, followed from the request to the conclusion. */
export default function PleadingsPage({profile}:{profile:UserProfile}){
 return <WorkspacePage title="Peças">
  <Suspense fallback={<PageSkeleton label="Carregando peças" columns={pleadingsTableColumns}/>}><PleadingsList profile={profile}/></Suspense>
 </WorkspacePage>;
}
