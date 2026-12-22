import {Skeleton,SkeletonGroup} from '../Skeleton';

/**
 * The history while a conversation opens: one quiet exchange (the person's line on the right, Sophia's two on the left),
 * thin and light like the text it stands for, announced once to assistive technology, with no visible loading copy.
 */
export function SophiaHistorySkeleton(){
 return <SkeletonGroup label="Carregando a conversa" className="sophia-history-skeleton">
  <div className="sophia-history-skeleton-question"><Skeleton width="36%"/></div>
  <div className="sophia-history-skeleton-answer"><Skeleton width="78%"/><Skeleton width="52%"/></div>
 </SkeletonGroup>;
}
