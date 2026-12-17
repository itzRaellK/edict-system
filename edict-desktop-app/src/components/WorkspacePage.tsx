import {forwardRef,useEffect,useRef,type HTMLAttributes,type Key,type ReactNode} from 'react';
import {PageTabs,type PageTabsProps} from './PageTabs';
import './data/data.css';
import './workspace-page.css';

type PageBody = Pick<HTMLAttributes<HTMLElement>,'className'|'aria-label'|'aria-labelledby'> & {key?:Key};
interface WorkspacePageProps extends HTMLAttributes<HTMLElement> {
  title:string;
  as?:'main'|'section';
  layout?:'standard'|'full';
  scroll?:boolean;
  tabs?:PageTabsProps;
  actions?:ReactNode;
  toolbar?:ReactNode;
  body?:PageBody;
}

/** Standard work pages share their margins, heading, navigation, toolbar and body. */
export const WorkspacePage=forwardRef<HTMLElement,WorkspacePageProps>(function WorkspacePage({
  title,as:Root='main',layout='standard',scroll=false,tabs,actions,toolbar,body,children,className='',...props
},ref){
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const standard=layout==='standard';
  const {key:bodyKey,className:bodyClass='',...bodyProps}=body??{};
  const pageClass=[standard&&'workspace-page',standard&&scroll&&'workspace-scroll',className].filter(Boolean).join(' ');
  return <Root ref={ref} className={`workspace-stage ${pageClass}`} aria-label={title} {...props}>
    {standard?<div className="workspace-page-content">
      <div className="workspace-page-heading"><h1 ref={heading} tabIndex={-1}>{title}</h1>{actions}</div>
      {tabs&&<PageTabs {...tabs}/>}
      <section key={bodyKey} className={`workspace-page-body ${bodyClass}`} {...bodyProps}>
        {toolbar!==undefined&&<div className="data-toolbar relative z-4 flex items-center justify-end gap-1.5">{toolbar}</div>}
        {children}
      </section>
    </div>:children}
  </Root>;
});
