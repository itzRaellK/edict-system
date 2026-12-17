import { useCallback, useEffect, useRef, useState } from 'react';
import { TABLE_BATCH_SIZE } from '../../../shared/pagination';
import { useSessionCache } from './session-cache';
import { useRowUpdates } from './useRowUpdates';

export interface DataPage<T> { rows: T[]; nextCursor: string | null }
interface DataOptions<T> { key:readonly unknown[]; enabled?:boolean; matches?:(row:T)=>boolean }
const maxCachedRows=5*TABLE_BATCH_SIZE;

/** Local mutations overlay in-flight pages; pagination keeps its server cursor. */
export function useInfiniteData<T extends {id:string}>(loader:(cursor:string|null,limit:typeof TABLE_BATCH_SIZE)=>Promise<DataPage<T>>,{key,enabled=true,matches=()=>true}:DataOptions<T>) {
  const cache=useSessionCache();
  const rowUpdates=useRowUpdates();
  const cacheKey=JSON.stringify(key);
  const [initial]=useState(()=>enabled?cache?.readQuery<DataPage<T>>(cacheKey):undefined);
  const [rows,setRows]=useState<T[]>(initial?.rows??[]);
  const [resultKey,setResultKey]=useState(cacheKey);
  const currentRows=useRef(rows);
  const predicate=useRef(matches);predicate.current=matches;
  const [loading,setLoading]=useState(enabled&&!initial),[error,setError]=useState(''),[hasMore,setHasMore]=useState(!!initial?.nextCursor);
  const state=useRef({generation:0,pending:false,loaded:!!initial,cursor:initial?.nextCursor??null,changes:new Map<string,T|null>()});
  const commit=useCallback((next:T[])=>{currentRows.current=next;setRows(next);},[]);
  const remember=useCallback(()=>{
    if(state.current.loaded&&currentRows.current.length<=maxCachedRows){
      cache?.writeQuery(cacheKey,{rows:currentRows.current,nextCursor:state.current.cursor});
    }else cache?.deleteQuery(cacheKey);
  },[cache,cacheKey]);
  const load=useCallback(async(reset=false)=>{
    if(!enabled||(!reset&&state.current.pending))return;
    if(reset) {cache?.deleteQuery(cacheKey);state.current.generation++;state.current.cursor=null;state.current.loaded=false;state.current.changes.clear();commit([]);setHasMore(false);}
    const generation=state.current.generation;
    const revision=cache?.revision;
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
      state.current.cursor=page.nextCursor;state.current.loaded=true;setHasMore(page.nextCursor!==null);
      if(cache?.revision===revision)remember();
    } catch(cause) {
      if(state.current.generation===generation)setError(cause instanceof Error?cause.message:'Não foi possível carregar os dados.');
    } finally {
      if(state.current.generation===generation){state.current.pending=false;setLoading(false);}
    }
  },[loader,enabled,commit,cache,cacheKey,remember]);
  const upsert=useCallback((incoming:T[],invalidate=true)=>{
    if(!enabled||!incoming.length)return;
    if(invalidate)cache?.invalidateQueries();
    const previous=new Map(currentRows.current.map(row=>[row.id,row]));
    const updates=new Map(incoming.map(row=>[row.id,{...previous.get(row.id),...row}]));
    for(const [id,row]of updates)state.current.changes.set(id,row);
    const additions=[...updates.values()].filter(row=>!previous.has(row.id)&&predicate.current(row));
    const existing=currentRows.current.flatMap(row=>{
      const next=updates.get(row.id)??row;
      return predicate.current(next)?[next]:[];
    });
    commit([...additions,...existing]);
    remember();
  },[enabled,commit,cache,remember]);
  const remove=useCallback((id:string)=>{
    cache?.invalidateQueries();
    state.current.changes.set(id,null);
    commit(currentRows.current.filter(row=>row.id!==id));
    remember();
  },[commit,cache,remember]);
  useEffect(()=>{
    const saved=enabled?cache?.readQuery<DataPage<T>>(cacheKey):undefined;
    setResultKey(cacheKey);
    if(enabled&&!saved)void load(true);
    else {
      state.current.changes.clear();state.current.loaded=!!saved;state.current.cursor=saved?.nextCursor??null;
      commit(saved?.rows??[]);setHasMore(!!saved?.nextCursor);setLoading(false);setError('');
    }
    return()=>{state.current.generation++;state.current.pending=false;};
  },[load,enabled,commit,cache,cacheKey]);
  const loadMore=useCallback(()=>load(false),[load]);
  const current=enabled&&resultKey===cacheKey;
  return {rows:current?rows:[],loading:enabled&&(!current||loading),error:current?error:'',hasMore:current&&hasMore,cacheKey,upsert,remove,reload:()=>load(true),loadMore,...rowUpdates};
}
