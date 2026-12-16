import {toast} from '../toast';
import {useEffect} from 'react';
import type {ReactNode} from 'react';
import {Button} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {WorkspacePage} from '../WorkspacePage';
import '../data/data.css';
import './messaging.css';

export function Avatar({name}:{name:string}){
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toLocaleUpperCase('pt-BR');
  return <span className="messaging-avatar" aria-hidden="true">{initials}</span>;
}

export function ConversationSkeleton({count=20}:{count?:number}){
  return <SkeletonGroup label="Carregando conversas">{Array.from({length:count},(_,index)=>
    <div className="messaging-row" key={index}>
      <Skeleton variant="circle" className="skeleton-toolbar-action"/>
      <span className="messaging-row-copy"><Skeleton width="60%"/><Skeleton width="88%"/></span>
      <span className="messaging-row-meta"><Skeleton width={27}/><Skeleton width={18}/></span>
    </div>)}</SkeletonGroup>;
}

export function MessagingLayout({navigation,actions,children}:{navigation?:ReactNode;actions?:ReactNode;children:ReactNode}){
  return <WorkspacePage title="Conversas" navigation={navigation}>
    <section className="settings-section-content">
      {actions&&<div className="data-toolbar relative z-4 flex items-center justify-end gap-1.5">{actions}</div>}
      {children}
    </section>
  </WorkspacePage>;
}

export function MessagingPageSkeleton(){
  return <MessagingLayout actions={<Skeleton variant="circle" className="skeleton-toolbar-action"/>}
    navigation={<SkeletonGroup label="Carregando abas" className="settings-sections messaging-tabs">
    {[78,67,26,66].map(width=><Skeleton key={width} width={width}/>)}
  </SkeletonGroup>}>
    <div className="messaging-layout"><div className="messaging-inbox">
      <div className="messaging-search"><Skeleton height="var(--form-input-height)"/></div>
      <div className="messaging-list"><ConversationSkeleton/></div>
    </div><div className="messaging-thread"/></div>
  </MessagingLayout>;
}

export function MessagingError({children,retry}:{children:string;retry():void}){
  useEffect(()=>{toast.error(children);},[children]);
  return <div className="messaging-feedback"><Button variant="text" onClick={retry}>Tentar novamente</Button></div>;
}
