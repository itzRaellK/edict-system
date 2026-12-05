import { useCallback, useEffect, useRef, useState } from 'react';
import { TABLE_BATCH_SIZE } from '../../../shared/pagination';

export interface DataPage<T> { rows: T[]; nextCursor: string | null }
/** Local mutations overlay in-flight pages; pagination keeps its server cursor. */
export function useInfiniteData<T extends {id:string}>(loader:(cursor:string|null,limit:typeof TABLE_BATCH_SIZE)=>Promise<DataPage<T>>,enabled=true,matches:(row:T)=>boolean=()=>true) {
  const [rows,setRows]=useState<T[]>([]);
  const currentRows=useRef<T[]>([]);
  const predicate=useRef(matches);predicate.current=matches;
  const [loading,setLoading]=useState(false),[error,setError]=useState(''),[hasMore,setHasMore]=useState(false);
  const state=useRef({generation:0,pending:false,cursor:null as string|null,changes:new Map<string,T|null>()});
  const commit=useCallback((next:T[])=>{currentRows.current=next;setRows(next);},[]);
  const load=useCallback(async(reset=false)=>{
    if(!enabled||(!reset&&state.current.pending))return;
    if(reset) {state.current.generation++;state.current.cursor=null;state.current.changes.clear();commit([]);setHasMore(false);}
    const generation=state.current.generation;
    state.current.pending=true;setLoading(true);setError('');
    try {
      const cursor=reset?null:state.current.cursor;
      const page=await loader(cursor,TABLE_BATCH_SIZE);
      if(page.rows.length>TABLE_BATCH_SIZE||(page.nextCursor!==null&&(!page.rows.length||page.nextCursor===cursor)))throw new Error('A página recebida é inválida. Tente novamente.');
      if(state.current.generation!==generation)return;
      const seen=new Set(currentRows.current.map(row=>row.id));
      const incoming:T[]=[];
      for(const original of page.rows) {
        const row=state.current.changes.has(original.id)?state.current.changes.get(original.id):original;
        if(row&&predicate.current(row)&&!seen.has(row.id)){seen.add(row.id);incoming.push(row);}
      }
      commit([...currentRows.current,...incoming]);
      state.current.cursor=page.nextCursor;setHasMore(page.nextCursor!==null);
    } catch(cause) {
      if(state.current.generation===generation)setError(cause instanceof Error?cause.message:'Não foi possível carregar os dados.');
    } finally {
      if(state.current.generation===generation){state.current.pending=false;setLoading(false);}
    }
  },[loader,enabled,commit]);
  const upsert=useCallback((incoming:T[])=>{
    if(!enabled)return;
    const previous=new Map(currentRows.current.map(row=>[row.id,row]));
    const updates=new Map(incoming.map(row=>[row.id,{...previous.get(row.id),...row}]));
    for(const [id,row]of updates)state.current.changes.set(id,row);
    const additions=[...updates.values()].filter(row=>!previous.has(row.id)&&predicate.current(row));
    const existing=currentRows.current.flatMap(row=>{
      const next=updates.get(row.id)??row;
      return predicate.current(next)?[next]:[];
    });
    commit([...additions,...existing]);
  },[enabled,commit]);
  const remove=useCallback((id:string)=>{
    state.current.changes.set(id,null);
    commit(currentRows.current.filter(row=>row.id!==id));
  },[commit]);
  useEffect(()=>{
    if(enabled)void load(true);
    else {commit([]);state.current.changes.clear();setLoading(false);setHasMore(false);setError('');}
    return()=>{state.current.generation++;state.current.pending=false;};
  },[load,enabled,commit]);
  const loadMore=useCallback(()=>load(false),[load]);
  return {rows,loading,error,hasMore,upsert,remove,reload:()=>load(true),loadMore};
}
