import type {MouseEventHandler,ReactNode} from 'react';
import {Skeleton,SkeletonGroup} from './Skeleton';
import './page-tabs.css';

interface PageTab {
  id:string;
  href:string;
  label:string;
  detail?:ReactNode;
  onClick?:MouseEventHandler<HTMLAnchorElement>;
}

export type PageTabsProps={label:string;className?:string}&(
  | {items:readonly PageTab[];activeId?:string;loadingWidths?:never}
  | {loadingWidths:readonly number[];items?:never;activeId?:never}
);

/** Navigation between page routes, with the same geometry during loading. */
export function PageTabs({label,className='',items,activeId,loadingWidths}:PageTabsProps){
  const classes=`page-tabs ${className}`;
  if(loadingWidths)return <SkeletonGroup label={label} className={classes}>
    {loadingWidths.map((width,index)=><Skeleton key={index} width={width}/>)}
  </SkeletonGroup>;

  return <nav className={classes} aria-label={label}>
    {items.map(item=><a key={item.id} id={item.id} href={item.href} onClick={item.onClick}
      aria-current={item.id===activeId?'page':undefined}>
      {item.label}{item.detail}
    </a>)}
  </nav>;
}
