import {Skeleton,SkeletonGroup} from '../Skeleton';

/**
 * Two exchanges written as text: the person's short message on the right, Sophia's paragraphs on the left (last line of
 * each paragraph shorter), at the line height of the messages and fading towards the bottom, as if the talk went on.
 */
const exchanges:{question:string[];answer:string[][]}[]=[
 {question:['34%'],answer:[['97%','92%','95%','58%'],['94%','89%','42%']]},
 {question:['48%','22%'],answer:[['96%','91%','70%']]},
];

/** The history while a conversation opens, announced once to assistive technology, with no visible loading copy. */
export function SophiaHistorySkeleton(){
 return <SkeletonGroup label="Carregando a conversa" className="sophia-history-skeleton">
  {exchanges.flatMap(({question,answer},index)=>[
   <div key={`q${index}`} className="sophia-history-skeleton-question">{question.map((width,line)=><Skeleton key={line} width={width}/>)}</div>,
   <div key={`a${index}`} className="sophia-history-skeleton-answer">{answer.map((paragraph,item)=><div key={item} className="sophia-history-skeleton-paragraph">
    {paragraph.map((width,line)=><Skeleton key={line} width={width}/>)}</div>)}</div>,
  ])}
 </SkeletonGroup>;
}
