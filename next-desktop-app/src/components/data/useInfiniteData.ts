import { useCallback, useEffect, useRef, useState } from 'react';
import { TABLE_BATCH_SIZE } from '../../../shared/pagination';

export interface DataPage<T> { rows: T[]; nextCursor: string | null }
/** Loader identity defines a query. Old pages cannot append to a different query. */
export function useInfiniteData<T>(loader: (cursor: string | null, limit: typeof TABLE_BATCH_SIZE) => Promise<DataPage<T>>, enabled = true) {
  const [rows,setRows]=useState<T[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [hasMore,setHasMore]=useState(false);
  const state=useRef({generation:0,pending:false,cursor:null as string|null});
  const load=useCallback(async (reset=false) => {
    if (!enabled || (!reset && state.current.pending)) return;
    if (reset) { state.current.generation++; state.current.cursor=null; setRows([]); setHasMore(false); }
    const generation=state.current.generation;
    state.current.pending=true; setLoading(true); setError('');
    try {
      const cursor=reset?null:state.current.cursor;
      const page=await loader(cursor,TABLE_BATCH_SIZE);
      if(page.rows.length>TABLE_BATCH_SIZE || (page.nextCursor!==null && (!page.rows.length || page.nextCursor===cursor))) throw new Error('A página recebida é inválida. Tente novamente.');
      if (state.current.generation!==generation) return;
      setRows(current=>reset?page.rows:[...current,...page.rows]);
      state.current.cursor=page.nextCursor; setHasMore(page.nextCursor!==null);
    } catch (cause) {
      if (state.current.generation===generation) setError(cause instanceof Error?cause.message:'Não foi possível carregar os dados.');
    } finally {
      if (state.current.generation===generation) { state.current.pending=false; setLoading(false); }
    }
  },[loader,enabled]);
  useEffect(()=>{
    if (enabled) void load(true);
    else { setRows([]); setLoading(false); setHasMore(false); setError(''); }
    return ()=>{ state.current.generation++; state.current.pending=false; };
  },[load,enabled]);
  return {rows,loading,error,hasMore,reload:()=>load(true),loadMore:()=>load(false)};
}
