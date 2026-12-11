import {useEffect,useRef,type ReactNode} from 'react';
import './settings/settings.css';

/** Shared page geometry, heading, navigation and content spacing. */
/** scroll: pages with content above a table (cards, charts) scroll whole, with the bar at the window's edge. */
export function WorkspacePage({title,navigation,children,actions,as='main',className='',scroll=false}:{title:string;navigation?:ReactNode;children:ReactNode;actions?:ReactNode;as?:'main'|'section';className?:string;scroll?:boolean}){
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
 const Root=as;
 return <Root className={`workspace-stage settings-page ${scroll?'workspace-scroll':''} ${className}`} aria-label={title}>
  <div className="settings-content"><div className="workspace-page-heading"><h1 ref={heading} tabIndex={-1}>{title}</h1>{actions}</div>{navigation}{children}</div>
 </Root>;
}
