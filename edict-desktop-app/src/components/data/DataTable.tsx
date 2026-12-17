import {toast} from '../toast';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import {SkeletonGroup} from '../Skeleton';
import {TableCellSkeleton,TableSkeletonRows,TableColumnGroup,tableMinimumWidth,sizeTableColumns,type TableColumnLayout} from './TableStructure';
import { Button } from '../../design-system/primitives';
import { reducedMotion,usePresence } from '../usePresence';
import { useViewScroll } from './session-cache';
import './data.css';

export interface TableColumn<T> extends TableColumnLayout {render(row:T):ReactNode}
interface Props<T> {
  label:string; columns:readonly TableColumn<T>[]; rows:T[]; rowKey(row:T):string;
  loading:boolean; hasMore:boolean; error:string; onLoadMore():void;
  emptyMessage:string; actions?:ReactNode; cacheKey?:string; updatingRows?:ReadonlySet<string>;
}

function DataRow<T>({row,id,columns,updating}:{row:T;id:string;columns:readonly TableColumn<T>[];updating:boolean}){
  const showSkeleton=usePresence(updating,160);
  return <tr data-row-key={id} className="data-row" aria-busy={updating||undefined}>
    {columns.map((column,index)=><td key={column.key} className={column.className}>
      <div className="data-cell-content" inert={updating}>{column.render(row)}</div>
      {showSkeleton&&<div className="data-cell-skeleton" data-updating={updating} aria-hidden="true">
        <TableCellSkeleton column={column} first={index===0}/>
      </div>}
    </td>)}
  </tr>;
}

export function DataTable<T>({label,columns,rows,rowKey,loading,hasMore,error,onLoadMore,emptyMessage,actions,cacheKey,updatingRows}:Props<T>) {
  useEffect(()=>{if(error)toast.error(error);},[error]);
  const table=useRef<HTMLTableElement>(null);
  const sentinel=useRef<HTMLDivElement>(null),body=useRef<HTMLTableSectionElement>(null);
  useLayoutEffect(()=>{
    const element=table.current,container=viewport.current;if(!element||!container)return;
    const size=()=>sizeTableColumns(element,columns,container);
    size();const observer=new ResizeObserver(size);observer.observe(container);
    window.addEventListener('resize',size);
    return()=>{observer.disconnect();window.removeEventListener('resize',size);};
  },[columns,rows]);
  const {ref:viewport,onScroll}=useViewScroll<HTMLDivElement>(cacheKey&&`table:${cacheKey}`,rows.length>0);
  const positions=useRef(new Map<string,number>());
  const animations=useRef<Animation[]>([]);
  useLayoutEffect(()=>{
    for(const animation of animations.current)animation.cancel();
    animations.current=[];
    const previous=positions.current,next=new Map<string,number>();
    const container=viewport.current;
    if(!container)return;
    const region=container.getBoundingClientRect();
    const delay=document.querySelector('.app-modal[open]')?180:0;
    for(const element of body.current?.rows??[]) {
      const key=element.dataset.rowKey!;
      const rect=element.getBoundingClientRect();
      const top=rect.top-region.top+container.scrollTop;
      next.set(key,top);
      if(reducedMotion()||rect.bottom<region.top||rect.top>region.bottom)continue;
      const old=previous.get(key);
      if(old!==undefined&&Math.abs(old-top)>.5) {
        animations.current.push(element.animate([{transform:`translateY(${old-top}px)`},{transform:'translateY(0)'}],{delay,fill:'backwards',duration:260,easing:'cubic-bezier(.2,.7,.2,1)'}));
      } else if(old===undefined) {
        animations.current.push(element.animate([{opacity:0,transform:'translateY(-7px)'},{opacity:1,transform:'translateY(0)'}],{delay,fill:'backwards',duration:260,easing:'cubic-bezier(.2,.7,.2,1)'}));
      }
    }
    positions.current=next;
  },[rows]);
  useEffect(()=>()=>{for(const animation of animations.current)animation.cancel();},[]);
  useEffect(()=>{
    const preference=matchMedia('(prefers-reduced-motion: reduce)');
    const stop=()=>{if(preference.matches)for(const animation of animations.current)animation.cancel();};
    preference.addEventListener('change',stop);
    return()=>preference.removeEventListener('change',stop);
  },[]);
  useEffect(()=>{
    if(!hasMore||loading||error||!sentinel.current)return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))onLoadMore();},{root:viewport.current,rootMargin:'0px 0px 120px 0px'});
    observer.observe(sentinel.current);
    return()=>observer.disconnect();
  },[hasMore,loading,error,onLoadMore]);
  return <div className="data-table min-w-0">
    <div className="data-toolbar relative z-4 flex items-center justify-end gap-1.5">{actions}</div>
    <div className="data-viewport overflow-auto" ref={viewport} onScroll={onScroll} tabIndex={0} role="region" aria-label={label}>
      <table ref={table} style={{minWidth:tableMinimumWidth(columns)}} className="w-full border-collapse text-center text-detail" aria-label={label} aria-busy={loading}><TableColumnGroup columns={columns}/><thead><tr>{columns.map(column=><th key={column.key} scope="col" className={column.className}>{column.title}</th>)}</tr></thead>
        <tbody ref={body}>{rows.map(row=>{
          const id=rowKey(row);
          return <DataRow key={id} id={id} row={row} columns={columns} updating={updatingRows?.has(id)??false}/>;
        })}</tbody>
        {/* First load: twenty rows fill the area. Next page: a single row at the end, so the scroll stops there until the
            rows arrive instead of running through placeholders. */}
        {loading&&<tbody className="data-skeleton-body" aria-hidden="true"><TableSkeletonRows columns={columns} rows={rows.length?1:20}/></tbody>}
      </table>
      {!loading&&!error&&!rows.length&&<p className="data-empty">{emptyMessage}</p>}
      {error&&<div className="data-load-error"><Button variant="text" onClick={onLoadMore}>Tentar novamente</Button></div>}
      {loading&&<SkeletonGroup label={`Carregando ${label}`}/>}
      {!!updatingRows?.size&&<SkeletonGroup label={`Atualizando registros em ${label}`}/>}
      <div ref={sentinel} className="data-sentinel" />
      {hasMore&&!loading&&!error&&<Button className="data-load-more" variant="text" onClick={onLoadMore}>Carregar mais</Button>}
    </div>
  </div>;
}

export function TableRowActions({children}:{children:ReactNode}) {return <div className="data-row-actions flex shrink-0 items-center justify-center gap-[3px]">{children}</div>;}
