import {viewQuery,type ViewQuery} from './view-query.js';
/**
 * Direct writes to business tables (no CRUD RPC): the database checks them with constraints, triggers and RLS,
 * and fills the universal columns. Only builders with fixed schema/table/column names reach the executor.
 * `row` is the view read after the write (filtered by the written id), so the screens get the same row as in the list.
 */
export type TableSchema='users'|'customers'|'matters'|'documents'|'runpod'|'failures'|'tasks'|'notifications';
export type TableWrite=
 |{write:'insert';schema:TableSchema;table:string;values:Record<string,unknown>;row?:ViewQuery}
 |{write:'update';schema:TableSchema;table:string;id:string;values:Record<string,unknown>;row?:ViewQuery;expectedUpdatedAt?:string}
 |{write:'delete';schema:TableSchema;table:string;id:string};
/** Single-row read of a view, without the id filter (the executor adds the written id). */
export function rowQuery(schema:ViewQuery['schema'],view:string,select:string):ViewQuery{const query=viewQuery(schema,view,select,1);query.single=true;return query;}
/** Insert (id null) or update of one record, read back from `row`. */
export function saveWrite(schema:TableSchema,table:string,id:string|null,values:Record<string,unknown>,row:ViewQuery):TableWrite{
 return id===null?{write:'insert',schema,table,values,row}:{write:'update',schema,table,id,values,row};
}
