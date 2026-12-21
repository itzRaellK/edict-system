import {lazy,Suspense} from 'react';
import {PageSkeleton} from '../data/DataSkeleton';
import {WorkspacePage} from '../WorkspacePage';
import {tasksTableColumns} from './table-layouts';

const TasksList=lazy(()=>import('./TasksList'));
/** Tarefas: what each person must do in the processes, by deadline. */
export default function TasksPage(){
 return <WorkspacePage title="Tarefas">
  <Suspense fallback={<PageSkeleton label="Carregando tarefas" columns={tasksTableColumns}/>}><TasksList/></Suspense>
 </WorkspacePage>;
}
