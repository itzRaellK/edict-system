import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '../../design-system/primitives';
import './data.css';

export interface TableColumn<T> { key: string; title: string; render(row: T): ReactNode; className?: string }
interface Props<T> {
  label: string; columns: TableColumn<T>[]; rows: T[]; rowKey(row:T): string;
  loading: boolean; hasMore: boolean; error: string; onLoadMore(): void;
  emptyMessage: string; actions?: ReactNode;
}
export function DataTable<T>({label,columns,rows,rowKey,loading,hasMore,error,onLoadMore,emptyMessage,actions}:Props<T>) {
  const viewport=useRef<HTMLDivElement>(null);
  const sentinel=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!hasMore || loading || error || !sentinel.current) return;
    const observer=new IntersectionObserver(entries=>{ if (entries.some(entry=>entry.isIntersecting)) onLoadMore(); },{root:viewport.current,rootMargin:'0px 0px 120px 0px'});
    observer.observe(sentinel.current);
    return ()=>observer.disconnect();
  },[hasMore,loading,error,onLoadMore]);
  return <div className="data-table">
    <div className="data-toolbar">{actions}</div>
    <div className="data-viewport" ref={viewport} tabIndex={0} role="region" aria-label={label}>
      <table aria-label={label} aria-busy={loading}><thead><tr>{columns.map(column=><th key={column.key} scope="col" className={column.className}>{column.title}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={rowKey(row)} className="data-row">{columns.map(column=><td key={column.key} className={column.className}>{column.render(row)}</td>)}</tr>)}</tbody>
      </table>
      {!loading && !error && !rows.length && <p className="data-empty">{emptyMessage}</p>}
      {error && <div className="data-load-error" role="alert"><span>{error}</span><Button variant="text" onClick={onLoadMore}>Tentar novamente</Button></div>}
      {loading && <p className="data-loading" aria-live="polite">Carregando…</p>}
      <div ref={sentinel} className="data-sentinel" />
      {hasMore && !loading && !error && <Button className="data-load-more" variant="text" onClick={onLoadMore}>Carregar mais</Button>}
    </div>
  </div>;
}
