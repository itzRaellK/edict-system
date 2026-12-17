import type {ReactNode} from 'react';
import {Skeleton} from '../Skeleton';

export interface TableColumnLayout {
 key:string;title:string;className?:string;kind?:'text'|'email'|'status'|'date'|'actions';grow?:number;fitContent?:boolean;skeleton?:ReactNode;
 /** Row action buttons in an actions column; the width follows the count (default 3). */
 actions?:number;
}
// Actions: one small button per action, 3px apart, plus the cell padding.
const actionsWidth=(count:number)=>`calc(var(--action-size-sm) * ${count} + ${3*(count-1)}px + var(--table-cell-padding-x) * 2)`;
/** The universal updated_at column: one key, one title and one date format in every table. */
export const updatedAtColumn={key:'updated_at',title:'Atualizado em',kind:'date',className:'data-date-column'} as const satisfies TableColumnLayout;
export function formatUpdatedAt(value:string){return new Date(value).toLocaleString('pt-BR');}
const fixedWidth=(column:TableColumnLayout)=>column.kind&&column.kind!=='text'?(column.kind==='email'?'var(--table-email-width,var(--table-email-min-width))':column.kind==='actions'&&column.actions?actionsWidth(column.actions):`var(--table-${column.kind}-width)`):null;
export function tableMinimumWidth(columns:readonly TableColumnLayout[]){
 const fixed=columns.flatMap(column=>fixedWidth(column)??[]);
 const weight=columns.reduce((sum,column)=>sum+(fixedWidth(column)?0:column.grow??1),0);
 return `calc(${[...fixed,`var(--table-column-unit-width) * ${weight}`].join(' + ')})`;
}
/** Stable column contract; fitContent columns may grow to keep their value fully visible. */
export function TableColumnGroup({columns}:{columns:readonly TableColumnLayout[]}){
 return <colgroup>{columns.map(column=><col key={column.key} style={{width:fixedWidth(column)??undefined}}/>)}</colgroup>;
}
export function ActionsSkeleton({count=3}:{count?:number}){return <div className="data-row-actions flex justify-center gap-[3px]">{Array.from({length:count},(_,index)=><Skeleton key={index} variant="circle"/>)}</div>;}
export function StatusSkeleton(){return <Skeleton width="52px" height="1.6em"/>;}
export function TableCellSkeleton({column,first}:{column:TableColumnLayout;first:boolean}){
 return column.skeleton??(column.kind==='actions'?<ActionsSkeleton count={column.actions}/>:column.kind==='status'?<StatusSkeleton/>:<Skeleton width={first?'76%':'64%'}/>);
}
export function TableSkeletonRows({columns,rows=20}:{columns:readonly TableColumnLayout[];rows?:number}){
 return <>{Array.from({length:rows},(_,index)=><tr key={index} className="skeleton-table-row" aria-hidden="true">{columns.map((column,position)=><td key={column.key} className={column.className}><TableCellSkeleton column={column} first={position===0}/></td>)}</tr>)}</>;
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
   const range=document.createRange();range.selectNodeContents(cell.querySelector(':scope > .data-cell-content')??cell);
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
