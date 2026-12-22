import {TABLE_BATCH_SIZE,FILTER_BATCH_SIZE} from './pagination.js';
export interface ViewQuery {
 schema:'users'|'integrations'|'customers'|'documents'|'matters'|'context'|'audit'|'runpod'|'failures'|'tasks'|'ai'|'notifications';view:string;select:string;
 filters:{column:string;operator:'eq'|'neq'|'is'|'gt'|'gte'|'lt'|'or';value:string|null}[];
 order:string[];limit:number;offset?:number;single?:boolean;
}
export function viewQuery(schema:ViewQuery['schema'],view:string,select:string,limit=TABLE_BATCH_SIZE):ViewQuery{return {schema,view,select,filters:[],order:['id'],limit};}
export function where(query:ViewQuery,column:string,value:string|null,operator:'eq'|'neq'|'is'|'gt'|'gte'|'lt'='eq'){
 query.filters.push({column,operator:value===null?'is':operator,value});return query;
}
/**
 * Name, document (and e-mail) typed in one field: digits only (at least 3, no letters, mask allowed) search
 * the document column, stored without mask; anything else searches the text columns (name by default).
 */
export function personSearch(text:string,documentColumn:string,textColumns=['name']):[string,string[]]{
 const search=text.trim(),digits=search.replace(/\D/g,'');
 return digits.length>=3&&!/[a-zà-ú@]/i.test(search)?[digits,[documentColumn]]:[search,textColumns];
}
/** Literal, case-insensitive search; JSON quoting also protects PostgREST syntax. */
export function searchable(query:ViewQuery,search:string,columns=['label','value']){
 if(search){const pattern=JSON.stringify(search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 query.filters.push({column:'',operator:'or',value:columns.map(column=>`${column}.imatch.${pattern}`).join(',')});}return query;
}
export function optionsQuery(schema:ViewQuery['schema'],view:string,offset:number,select='value,label'){
 const query=viewQuery(schema,view,select,FILTER_BATCH_SIZE);query.order=['label','value'];query.offset=offset;return query;
}
