import type {ReactNode} from 'react';
import {Skeleton} from '../Skeleton';

export interface TableColumnLayout {
 key:string;title:string;className?:string;kind?:'text'|'email'|'status'|'date'|'actions';grow?:number;fitContent?:boolean;skeleton?:ReactNode;
}
const fixedWidth=(column:TableColumnLayout)=>column.kind&&column.kind!=='text'?(column.kind==='email'?'var(--table-email-width,var(--table-email-min-width))':`var(--table-${column.kind}-width)`):null;
export function tableMinimumWidth(columns:readonly TableColumnLayout[]){
 const fixed=columns.flatMap(column=>fixedWidth(column)??[]);
 const weight=columns.reduce((sum,column)=>sum+(fixedWidth(column)?0:column.grow??1),0);
 return `calc(${[...fixed,`var(--table-column-unit-width) * ${weight}`].join(' + ')})`;
}
/** Stable column contract; fitContent columns may grow to keep their value fully visible. */
export function TableColumnGroup({columns}:{columns:readonly TableColumnLayout[]}){
 return <colgroup>{columns.map(column=><col key={column.key} style={{width:fixedWidth(column)??undefined}}/>)}</colgroup>;
}
export function ActionsSkeleton(){return <div className="data-row-actions flex justify-center gap-[3px]"><Skeleton variant="circle"/><Skeleton variant="circle"/><Skeleton variant="circle"/></div>;}
export function StatusSkeleton(){return <Skeleton width="52px" height="1.6em"/>;}
export function TableSkeletonRows({columns,rows=20}:{columns:readonly TableColumnLayout[];rows?:number}){
 return <>{Array.from({length:rows},(_,index)=><tr key={index} className="skeleton-table-row" aria-hidden="true">{columns.map((column,position)=><td key={column.key} className={column.className}>{column.skeleton??(column.kind==='actions'?<ActionsSkeleton/>:column.kind==='status'?<StatusSkeleton/>:<Skeleton width={position===0?'76%':'64%'}/>)}</td>)}</tr>)}</>;
}

/** Resolve flex tracks to pixels: native col layout does not reliably honor mixed percentage/length calc. */
export function sizeTableColumns(table:HTMLTableElement,columns:readonly TableColumnLayout[],viewport:HTMLElement){
 const tracks=[...table.querySelectorAll('col')];
 for(let index=0;index<columns.length;index++){
  const column=columns[index];
  if(!column.fitContent||!column.kind||column.kind==='text')continue;
  const style=getComputedStyle(table),minimum=parseFloat(style.getPropertyValue(`--table-${column.kind}-min-width`))||0;
  let width=minimum;
  for(const row of table.querySelectorAll<HTMLTableRowElement>('tbody .data-row')){
   const cell=row.cells[index];if(!cell)continue;
   const range=document.createRange();range.selectNodeContents(cell);
   const css=getComputedStyle(cell);
   width=Math.max(width,range.getBoundingClientRect().width+parseFloat(css.paddingLeft)+parseFloat(css.paddingRight)+2);
  }
  const value=`${Math.ceil(width)}px`,property=`--table-${column.kind}-width`;
  if(table.style.getPropertyValue(property)!==value)table.style.setProperty(property,value);
 }
 const fixed=columns.reduce((sum,column,index)=>sum+(fixedWidth(column)?Math.round(tracks[index].getBoundingClientRect().width):0),0);
 const total=columns.reduce((sum,column)=>sum+(fixedWidth(column)?0:column.grow??1),0);
 // Measure the visible viewport, not the table: pixel tracks set at a wider size would otherwise keep
 // the table wide, so shrinking the window never shrank the columns and the last one collapsed.
 const width=Math.max(viewport.clientWidth,parseFloat(getComputedStyle(table).minWidth)||0);
 const available=width-fixed;
 const lastFluid=columns.reduce((last,column,index)=>fixedWidth(column)?last:index,-1);
 // Leave the last fluid track automatic so rounding never stretches the fixed tracks.
 columns.forEach((column,index)=>{if(!fixedWidth(column)){const value=index===lastFluid?'':`${Math.floor(available*(column.grow??1)/total)}px`;if(tracks[index].style.width!==value)tracks[index].style.width=value;}});
}
