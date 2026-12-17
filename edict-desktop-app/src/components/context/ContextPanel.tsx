import {toast} from '../toast';
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {TimelineEvent} from '../../../shared/context';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import './context.css';

/** The person whose context is shown: name and CPF/CNPJ (digits). */
export interface ContextPerson {name:string;document:string}
type Filter='all'|'general'|string;

const formatDocument=(value:string)=>value.length===14?value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
const dayOf=(value:string)=>new Date(value).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'});
const timeOf=(value:string)=>new Date(value).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
/** Lines of a long text shown before "Ver mais". */
const PREVIEW_LINES=4;
const icons={interaction:'people',demand:'scale',document:'document'} as const;
const kinds={interaction:'Movimentação',demand:'Demanda aberta',document:'Documento'};
// Keep the page number together and normalize references written before the current display format.
const displayPoint=(point:string)=>point
 .replace(/\s*[—–,]\s*p(?:ágina|ág\.|g\.|\.)\s*(\d+)\.?$/iu,', PG.\u00a0$1')
 .replace(/\s*\(p(?:ágina|ág\.|g\.|\.)\s*(\d+)\)\.?$/iu,', PG.\u00a0$1')
 .replace(/\s+—\s+/gu,', ');
/**
 * A document without context says only that (sent straight to the folder, it is not treated nor read); a document
 * treated by the Sophia is read right after being saved, and says so meanwhile.
 */
const readingState:Record<string,string>={
 stored:'Sem contexto: documento não tratado nem lido.',
 processing:'Sendo lido agora.',
 failed:'Sem contexto: a leitura deste documento falhou.',
};

/** Text longer than the preview opens and closes with the same smooth height transition as the folders. */
function Expandable({preview,rest,label}:{preview:ReactNode;rest:ReactNode;label:string}){
 const [open,setOpen]=useState(false);
 return <>
  {preview}
  <div className={`context-more ${open?'is-expanded':''}`} aria-hidden={!open} inert={!open}><div className="context-more-clip">{rest}</div></div>
  <Button className="w-auto context-more-toggle" variant="text" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Ver menos':`Ver mais${label?' '+label:''}`}</Button>
 </>;
}

/**
 * A long text is one paragraph, never split: closed it shows the first lines fading out; open, the same paragraph grows
 * smoothly to its full height. Short texts show whole, without the toggle.
 */
function LongText({text}:{text:string}){
 const body=useRef<HTMLParagraphElement>(null);
 const [open,setOpen]=useState(false),[size,setSize]=useState({full:0,closed:0});
 useLayoutEffect(()=>{
  const element=body.current;if(!element)return;
  const measure=()=>{const line=parseFloat(getComputedStyle(element).lineHeight)||18;setSize({full:element.scrollHeight,closed:Math.round(line*PREVIEW_LINES)});};
  measure();const observer=new ResizeObserver(measure);observer.observe(element);
  return ()=>observer.disconnect();
 },[text]);
 const long=size.full>size.closed+2;
 return <>
  <p ref={body} className="context-body context-long" data-closed={long&&!open||undefined}
   style={long?{maxHeight:open?size.full:size.closed}:undefined}>{text}</p>
  {long&&<Button className="w-auto context-more-toggle" variant="text" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Ver menos':'Ver mais'}</Button>}
 </>;
}

/**
 * One event of the timeline, without a box: a marker on the line, then when (the most important), what it is and what
 * was understood; who did it and the subject (a demand or Geral) close the item.
 */
export function ContextEventItem({item}:{item:TimelineEvent}){
 const who=[item.author,item.details.unit].filter(Boolean).join(' · ');
 const points=[...new Set((item.details.points??[]).map(displayPoint))];
 const subject=item.demands.length?item.demands.map(demand=>demand.matter_type).join(', '):'Geral';
 const kind=item.event==='document'&&item.details.kind&&item.details.kind!==item.title?item.details.kind:null;
 return <li className="context-event" data-event={item.event}>
  <span className="context-event-marker" aria-hidden="true"><Icon name={icons[item.event]}/></span>
  <div className="context-event-main">
   <p className="context-event-when"><time dateTime={item.occurred_at}>{dayOf(item.occurred_at)} às {timeOf(item.occurred_at)}</time></p>
   <p className="context-event-title"><span>{kinds[item.event]}</span> {item.title}</p>
   {kind&&<p className="context-meta">{kind}</p>}
   {item.event==='demand'&&<p className="context-body">{[item.details.area,item.details.case?`Processo ${item.details.case.lawsuit_number??item.details.case.protocol_number??'sem número'}${item.details.case.situation?` · ${item.details.case.situation}`:''}`:'Ainda sem processo'].filter(Boolean).join(' · ')}</p>}
   {item.event==='document'&&item.details.reading!=='ready'&&<p className="context-meta">{readingState[item.details.reading??'stored']??readingState.stored}</p>}
   {item.body&&<LongText text={item.body}/>}
   {item.pending&&<p className="context-pending"><strong>Pendências:</strong> {item.pending}</p>}
   {points.length>0&&(points.length<=3?<ul className="context-points">{points.map(point=><li key={point}>{point}</li>)}</ul>
    :<Expandable label={`(${points.length-3})`} preview={<ul className="context-points">{points.slice(0,3).map(point=><li key={point}>{point}</li>)}</ul>}
      rest={<ul className="context-points">{points.slice(3).map(point=><li key={point}>{point}</li>)}</ul>}/>)}
   <div className="context-event-footer">
    {who&&<p>Feito por: <span>{who}</span></p>}
    <p>Assunto: <span>{subject}</span></p>
   </div>
  </div>
 </li>;
}

function TimelineSkeleton(){
 return <SkeletonGroup label="Carregando contexto" className="context-skeleton">
  {[0,1,2].map(index=><div key={index} className="context-event-skeleton"><Skeleton width="45%"/><Skeleton width="70%"/><Skeleton width="100%"/><Skeleton width="85%"/></div>)}
 </SkeletonGroup>;
}

export function ContextPanel({person,onClose}:{person:ContextPerson;onClose():void}){
 const [events,setEvents]=useState<TimelineEvent[]|null>(null),[error,setError]=useState(''),[filter,setFilter]=useState<Filter>('all');
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{if(error)toast.error(error);},[error]);
 useEffect(()=>{
  let live=true;setEvents(null);setError('');
  void window.edict?.context.timeline({document:person.document}).then(result=>{
   if(!live)return;
   if(result?.ok)setEvents(result.data);else setError(result?.code==='denied'?'Sua sessão não pôde ser validada.':'Não consegui carregar o contexto.');
  },()=>{if(live)setError('Não consegui carregar o contexto.');});
  return ()=>{live=false;};
 },[person.document,attempt]);
 const demands=useMemo(()=>{const map=new Map<string,string>();for(const item of events??[])for(const demand of item.demands)map.set(demand.id,demand.matter_type);return [...map.entries()];},[events]);
 const shown=(events??[]).filter(item=>filter==='all'||(filter==='general'?!item.demands.length:item.demands.some(demand=>demand.id===filter)));
 const filters:[Filter,string][]=[['all','Todos'],...demands,['general','Geral']];
 return <div className="context-panel-content" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();onClose();}}}>
  <header className="context-panel-head">
   <div><h2>Contexto</h2><p>{person.name} · {formatDocument(person.document)}</p></div>
   <Button iconOnly size="sm" icon="close" variant="danger-hover" label="Fechar contexto" onClick={onClose}/>
  </header>
  {events&&events.length>0&&<div className="context-filters" role="group" aria-label="Filtrar por demanda">
   {filters.map(([value,label])=><Button variant="bare" key={value} type="button" className="context-filter" aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}</Button>)}
  </div>}
  <div className="context-panel-list">
   {!events&&!error&&<TimelineSkeleton/>}
   {error&&<div className="context-empty"><Button className="w-auto" variant="text" onClick={()=>setAttempt(value=>value+1)}>Tentar novamente</Button></div>}
   {events&&!events.length&&<p className="context-empty">Ainda não há movimentações, demandas ou documentos desta pessoa. Registre um atendimento pelo chat da Sophia.</p>}
   {events&&events.length>0&&!shown.length&&<p className="context-empty">Nada neste filtro.</p>}
   {shown.length>0&&<ul className="context-events">{shown.map(item=><ContextEventItem key={item.id} item={item}/>)}</ul>}
  </div>
 </div>;
}

/**
 * Table on the left and the context on the right: both move with the same transition when the panel opens or closes.
 * The last person stays mounted while closing, so the content does not vanish before the panel does.
 */
export function ContextSplit({person,onClose,children}:{person:ContextPerson|null;onClose():void;children:ReactNode}){
 const [last,setLast]=useState<ContextPerson|null>(person);
 const panel=useRef<HTMLElement>(null);
 useEffect(()=>{if(person)setLast(person);},[person]);
 useEffect(()=>{if(person)panel.current?.querySelector<HTMLElement>('.context-panel-head button')?.focus({preventScroll:true});},[person?.document]);
 return <div className={`context-split ${person?'is-open':''}`}>
  <div className="context-split-main">{children}</div>
  <aside ref={panel} className="context-panel" aria-label={last?`Contexto de ${last.name}`:'Contexto'} aria-hidden={!person} inert={!person}
   onTransitionEnd={event=>{if(event.target===event.currentTarget&&!person)setLast(null);}}>
   {last&&<ContextPanel key={last.document} person={last} onClose={onClose}/>}
  </aside>
 </div>;
}
