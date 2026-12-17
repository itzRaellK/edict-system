import {toast} from '../toast';
import {useEffect} from 'react';
import type {ReactNode} from 'react';
import {Button} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {WorkspacePage} from '../WorkspacePage';
import type {PageTabsProps} from '../PageTabs';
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

export function MessagingLayout({tabs,actions,children}:{tabs?:PageTabsProps;actions?:ReactNode;children:ReactNode}){
  return <WorkspacePage title="Conversas" tabs={tabs} toolbar={actions||undefined}>
    {children}
  </WorkspacePage>;
}

export function MessagingPageSkeleton(){
  return <MessagingLayout actions={<Skeleton variant="circle" className="skeleton-toolbar-action"/>}
    tabs={{label:'Carregando abas',className:'messaging-tabs',loadingWidths:[78,67,26,66]}}>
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
