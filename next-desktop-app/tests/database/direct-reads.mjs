// Execute the application's bounded view query contracts using a test transaction.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export const {catalogRequest}=require('../../dist-electron/shared/catalogs.js');
export const {userRequest}=require('../../dist-electron/shared/users.js');
export async function queryRead(client,request){
 assert.ok(request?.view);const args=[];
 const identifier=name=>{assert.match(name,/^[a-z_]+$/);return '"'+name+'"';};
 const column=name=>name.includes('->>')?identifier(name.split('->>')[0])+"->>'id'":identifier(name);
 const bind=value=>{args.push(value);return '$'+args.length;};
 const projection=request.select.split(',').map(part=>{const [alias,name]=part.split(':');return name?column(name)+' AS '+identifier(alias):column(alias);}).join(',');
 const filters=request.filters.map(filter=>{
  if(filter.operator==='is')return column(filter.column)+' IS NULL';
  if(filter.operator==='or'){
   const branches=[...filter.value.matchAll(/([a-z_]+)\.imatch\.("(?:\\.|[^"\\])*")/g)];assert.ok(branches.length);
   return '('+branches.map(([,name,pattern])=>column(name)+' ~* '+bind(JSON.parse(pattern))).join(' OR ')+')';
  }
  return column(filter.column)+({eq:'=',neq:'<>',gt:'>'}[filter.operator])+bind(filter.value);
 });
 const sql='SELECT '+projection+' FROM '+identifier(request.schema)+'.'+identifier(request.view)+(filters.length?' WHERE '+filters.join(' AND '):'')+' ORDER BY '+request.order.map(column).join(',')+' LIMIT '+bind(request.limit)+(request.offset===undefined?'':' OFFSET '+bind(request.offset));
 return client.query(sql,args);
}
export const catalogs=(client,operation,input)=>queryRead(client,catalogRequest(operation,input));
export const users=(client,operation,input)=>queryRead(client,userRequest(operation,input));
