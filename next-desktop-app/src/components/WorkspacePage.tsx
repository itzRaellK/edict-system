import {useEffect,useRef,type ReactNode} from 'react';
import './settings/settings.css';

/** Shared page geometry, heading, navigation and content spacing. */
export function WorkspacePage({title,navigation,children,actions,as='main',className=''}:{title:string;navigation?:ReactNode;children:ReactNode;actions?:ReactNode;as?:'main'|'section';className?:string}){
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
 const Root=as;
 return <Root className={`workspace-stage settings-page ${className}`} aria-label={title}>
  <div className="settings-content"><div className="workspace-page-heading"><h1 ref={heading} tabIndex={-1}>{title}</h1>{actions}</div>{navigation}{children}</div>
 </Root>;
}
