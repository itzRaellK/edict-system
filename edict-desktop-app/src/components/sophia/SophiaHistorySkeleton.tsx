import {Skeleton,SkeletonGroup} from '../Skeleton';

/** One turn: the person's question on the right, Sophia's answer on the left, in the geometry of the real messages. */
const turns=[{question:'46%',answer:['94%','88%','62%']},{question:'34%',answer:['90%','76%']}];

/**
 * The history while a conversation opens: shapes of the messages in the same column and spacing as the list, announced
 * once to assistive technology, with no visible loading copy.
 */
export function SophiaHistorySkeleton(){
 return <SkeletonGroup label="Carregando a conversa" className="sophia-history-skeleton">
  {turns.map((turn,index)=><div key={index} className="sophia-history-skeleton-turn">
   <div className="sophia-history-skeleton-question"><Skeleton width="28px"/><Skeleton width={turn.question}/></div>
   <div className="sophia-history-skeleton-answer"><Skeleton width="44px"/>{turn.answer.map((width,line)=><Skeleton key={line} width={width}/>)}</div>
  </div>)}
 </SkeletonGroup>;
}
