import {Skeleton,SkeletonGroup} from '../Skeleton';
import {DataTable} from './DataTable';
import type {TableColumnLayout} from './TableStructure';
export {ActionsSkeleton,StatusSkeleton,TableSkeletonRows} from './TableStructure';

export function OptionsSkeleton({label,rows=5}:{label:string;rows?:number}){
 return <SkeletonGroup label={label} className="skeleton-options">{Array.from({length:rows},(_,index)=><div key={index} className="skeleton-option"><Skeleton width={index%2===0?'64%':'48%'}/></div>)}</SkeletonGroup>;
}
/** The exact same table/viewport/header/column contract used after the page loads. */
export function PageSkeleton({label,columns}:{label:string;columns:readonly TableColumnLayout[]}){
 return <SkeletonGroup label={label} className="skeleton-page"><div className="skeleton-page-content" aria-hidden="true">
  <DataTable label={label} columns={columns.map(column=>({...column,render:()=>null}))} rows={[]} rowKey={()=>''}
   loading hasMore={false} error="" emptyMessage="" onLoadMore={()=>{}}
   actions={<><Skeleton variant="circle" className="skeleton-toolbar-action"/><Skeleton variant="circle" className="skeleton-toolbar-action"/></>}/>
 </div></SkeletonGroup>;
}
