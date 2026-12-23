import {viewRead} from './view-fixture';
import {serveDocumentTypes,resetDocumentTypes} from './document-types-fixture';
import {catalogKeys,type CatalogKey,type CatalogRow} from '../shared/catalogs';
import {randomUUID} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {emptyUserFields,userTextFields,userReferenceFields,type ManagedUser,type UserFields} from '../shared/users';

export const uid=(n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const unit={id:uid(900),name:'Unidade A'},sector={id:uid(901),name:'Setor A'},role={id:uid(902),name:'Colaborador',code:'member'};
export const profile={id:uid(999),name:'Administração',unit,sector,role:{id:uid(903),name:'Administrador',code:'admin'}};

export const catalogRows={} as Record<CatalogKey,CatalogRow[]>;
export function seedCatalogs(catalog:CatalogKey,count:number){catalogRows[catalog]=Array.from({length:count},(_,index)=>({id:uid(3000+index),name:'Registro '+String(index+1).padStart(3,'0'),code:null,description:null,status:'active',updated_at:'2026-12-02T12:00:00Z'}));}
function resetCatalogs(){
 for(const [index,key]of catalogKeys.entries())catalogRows[key]=[{id:uid(1500+index),name:'Cadastro '+key,code:key==='roles'?'fixture-'+key:null,description:null,status:'active',updated_at:'2026-12-02T12:00:00Z'}];
 catalogRows.roles=[{...catalogRows.roles[0],id:role.id,name:role.name,code:role.code},{...catalogRows.roles[0],id:profile.role.id,name:profile.role.name,code:'admin'}];
}

export let profileReadCount=0;
export let completedUserReads=0;
const operationDelays=new Map<string,number>();
export function delayUserOperation(operation:string,ms:number){operationDelays.set(operation,ms);}
let userReadDelay=0;
export function delayUserReads(ms:number){userReadDelay=ms;}
export const integrationRows:{id:string;name:string;status:string;updated_at:string;integration_id:string;integration_name:string}[]=[];
export let userRows:ManagedUser[]=[];
export const userFields=new Map<string,UserFields&{personal_email?:string;phone?:string;birth_date?:string;address?:string;clothing_size?:string}>();
export let userCalls:{operation:string;args:Record<string,unknown>;view?:string;method?:string;url?:string}[]=[];
export function resetUsers(count=3){
 resetCatalogs();resetDocumentTypes();profileReadCount=0;userCalls=[];integrationRows.length=0;operationDelays.clear();userReadDelay=0;completedUserReads=0;
 userRows=Array.from({length:count},(_,n)=>({
  id:uid(n+1),name:'Colaborador '+String(n+1).padStart(3,'0'),corporate_email:'pessoa'+(n+1)+'@example.com',
  status:'active',updated_at:'2026-12-02T12:00:00Z',has_access:false,unit,sector,role,contract_type:null,job_position:null,
 }));
 userFields.clear();
 for(const row of userRows)userFields.set(row.id,{...emptyUserFields(),name:row.name,corporate_email:row.corporate_email,unit_id:unit.id,sector_id:sector.id,role_id:role.id});
}
/** Saves a user as the bridge's direct write does (insert or update of the ten administrative fields) and returns the row. */
function saveUser(wanted:string|null,data:UserFields){
 const fields=data;
  const id=wanted??randomUUID(),old=userRows.find(row=>row.id===id);
  const row:ManagedUser={id,name:fields.name,corporate_email:fields.corporate_email,status:old?.status??'active',updated_at:new Date().toISOString(),has_access:false,
   unit:fields.unit_id?{id:fields.unit_id,name:fields.unit_id===uid(904)?'Unidade B':unit.name}:null,
   sector:fields.sector_id?sector:null,role:fields.role_id?role:null,contract_type:fields.contract_type_id?{id:fields.contract_type_id,name:catalogRows.contract_types.find(row=>row.id===fields.contract_type_id)?.name??'Contrato'}:null,job_position:fields.job_position_id?{id:fields.job_position_id,name:catalogRows.job_positions.find(row=>row.id===fields.job_position_id)?.name??'Cargo'}:null};
  userFields.set(id,{...userFields.get(id),...fields});userRows=old?userRows.map(current=>current.id===id?row:current):[row,...userRows];
 return row;
}
export async function serveUsers(request:IncomingMessage,response:ServerResponse){
 response.setHeader('content-type','application/json');
 if(request.url?.startsWith('/auth/v1/token')){
  const sub=uid(998),payload=Buffer.from(JSON.stringify({sub,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  response.end(JSON.stringify({access_token:'eyJhbGciOiJIUzI1NiJ9.'+payload+'.signature',refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user:{id:sub,email:'admin@example.com',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}}));return;
 }
 if(request.url?.startsWith('/auth/v1/logout')){response.writeHead(204).end();return;}
 if(request.url?.startsWith('/v1/sophia/conversations')){response.end(JSON.stringify({items:[],nextCursor:null}));return;}
 const url=new URL(request.url??'','http://fixture');
 if(await serveDocumentTypes(request,response,url))return;
 // Catalogs are written straight to their tables since 06/12/2026 (no save_catalog RPC): insert, update, status and delete, and the
 // written row read back from the view (limit 1, by id), as the bridge does.
 const catalogRowId=url.searchParams.get('id')?.replace(/^eq\./,'');
 const catalogTable=url.pathname.replace('/rest/v1/','') as CatalogKey;
 if((catalogKeys as readonly string[]).includes(catalogTable)&&['POST','PATCH','DELETE'].includes(request.method!)){
  let raw='';for await(const chunk of request)raw+=chunk;
  const values=raw?JSON.parse(raw):{},single=String(request.headers.accept??'').includes('vnd.pgrst.object');
  const send=(value:unknown)=>response.end(JSON.stringify(single&&Array.isArray(value)?value[0]??null:value));
  const operation=request.method==='POST'?'save_catalog':request.method==='DELETE'?'delete_catalog':values.status?'set_catalog_status':'save_catalog';
  userCalls.push({operation,args:{p_catalog:catalogTable,p_id:catalogRowId??null,p_data:values},method:request.method,url:request.url});
  const rows=catalogRows[catalogTable],existing=rows.find(row=>row.id===catalogRowId);
  if(request.method==='POST'){
   const row:CatalogRow={id:randomUUID(),code:catalogTable==='roles'?randomUUID():null,description:null,...values,status:'active',updated_at:new Date().toISOString()};
   catalogRows[catalogTable]=[row,...rows];send([{id:row.id}]);return;
  }
  if(!existing){send([]);return;}
  if(request.method==='DELETE'){catalogRows[catalogTable]=rows.filter(row=>row.id!==catalogRowId);send([{id:catalogRowId}]);return;}
  Object.assign(existing,values,{updated_at:new Date().toISOString()});send([{id:catalogRowId}]);return;
 }
 const overview=url.pathname.replace('/rest/v1/','').replace(/_overview$/,'') as CatalogKey;
 if(request.method==='GET'&&(catalogKeys as readonly string[]).includes(overview)&&url.pathname.endsWith('_overview')&&url.searchParams.get('limit')==='1'&&catalogRowId){
  const row=catalogRows[overview].find(item=>item.id===catalogRowId);response.end(JSON.stringify(row?[row]:[]));return;
 }
 const rowId=url.searchParams.get('id')?.replace(/^eq\./,'');
 if(request.method==='PATCH'&&url.pathname==='/rest/v1/users'&&rowId){
  let body='';for await(const chunk of request)body+=chunk;
  const values=JSON.parse(body);
  if(values.status==='active'||values.status==='inactive'){
   userCalls.push({operation:'set_user_status',args:{p_id:rowId,p_status:values.status},method:request.method,url:request.url});
   const delay=operationDelays.get('set_user_status');if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
   const row=userRows.find(item=>item.id===rowId);
   if(row){row.status=values.status;row.updated_at=new Date().toISOString();}
   response.end(JSON.stringify(row?[{id:row.id}]:[]));return;
  }
  // The other fields: the save of the user (direct write since 06/12/2026).
  userCalls.push({operation:'save_user',args:{p_id:rowId,p_data:values},method:request.method,url:request.url});
  if(!userRows.some(row=>row.id===rowId)){response.end('[]');return;}
  saveUser(rowId,{...userFields.get(rowId),...values} as UserFields);response.end(JSON.stringify([{id:rowId}]));return;
 }
 if(request.method==='DELETE'&&url.pathname==='/rest/v1/users'&&rowId){
  userCalls.push({operation:'delete_user',args:{p_id:rowId},method:request.method,url:request.url});
  const found=userRows.some(row=>row.id===rowId);userRows=userRows.filter(row=>row.id!==rowId);userFields.delete(rowId);
  response.end(JSON.stringify(found?[{id:rowId}]:[]));return;
 }
 if(request.method==='POST'&&url.pathname==='/rest/v1/users'){
  let body='';for await(const chunk of request)body+=chunk;
  const values=JSON.parse(body),single=String(request.headers.accept??'').includes('vnd.pgrst.object');
  userCalls.push({operation:'save_user',args:{p_id:null,p_data:values},method:request.method,url:request.url});
  const delay=operationDelays.get('save_user');if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
  const row=saveUser(null,{...emptyUserFields(),...values});response.end(JSON.stringify(single?{id:row.id}:[{id:row.id}]));return;
 }
 if(request.method==='GET'&&url.pathname==='/rest/v1/user_overview'&&url.searchParams.get('limit')==='1'&&rowId){
  const row=userRows.find(item=>item.id===rowId);
  response.end(JSON.stringify(row?[row]:[]));return;
 }
 const direct=viewRead(request);const operation=direct?.operation??request.url?.split('/').at(-1);
 if(operation==='get_my_profile'){profileReadCount++;
  response.end(JSON.stringify(profile));return;
 }
 if(!direct&&!request.url?.startsWith('/rest/v1/rpc/')){response.writeHead(404).end('{}');return;}
 let body='';for await(const chunk of request)body+=chunk;
 const args=direct?.args??JSON.parse(body||'{}') as Record<string,any>;
 if(!direct&&['list_catalog','catalog_options','list_users','user_options','get_user','list_secrets','secret_filter_options'].includes(operation!))throw Error('Read RPC must not be requested');
 userCalls.push({operation:operation!,args,...(direct?{view:direct.view,method:direct.method,url:direct.url}:{})});
 const delay=operationDelays.get(operation!);if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
 const fail=(message:string,code='P0002')=>response.writeHead(code==='42501'?403:400).end(JSON.stringify({message,code}));

 if(operation==='list_catalog'){
  const filters=args.p_filters??{};
  response.end(JSON.stringify(catalogRows[args.p_catalog as CatalogKey].filter(row=>(!args.p_after||row.id>args.p_after)&&(!args.p_search||row.name.toLowerCase().includes(String(args.p_search).toLowerCase()))&&Object.entries(filters).every(([key,value])=>row[key as 'name'|'code'|'status']===value)).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,100)));return;
 }
 if(operation==='catalog_options'){
  const field=args.p_field as 'name'|'status',search=String(args.p_search??'').toLowerCase();
  const options=[...new Set(catalogRows[args.p_catalog as CatalogKey].map(row=>row[field]))].sort().map(value=>({value,label:field==='status'?(value==='active'?'Ativo':'Inativo'):value}));
  response.end(JSON.stringify(options.filter(option=>option.label.toLowerCase().includes(search)).slice(args.p_offset,args.p_offset+20)));return;
 }
 if(operation==='save_catalog'){
  const catalog=args.p_catalog as CatalogKey,existing=catalogRows[catalog].find(row=>row.id===args.p_id);
  if(args.p_data.code&&catalogRows[catalog].some(row=>row.id!==args.p_id&&row.code.toLowerCase()===args.p_data.code.toLowerCase()&&(catalog==='roles'||row.status==='active'))){fail('conflict','23505');return;}
  const row:CatalogRow={...args.p_data,code:catalog==='roles'?(existing?.code??randomUUID()):null,id:args.p_id??randomUUID(),status:existing?.status??'active',updated_at:new Date().toISOString()};
  catalogRows[catalog]=existing?catalogRows[catalog].map(item=>item.id===row.id?row:item):[row,...catalogRows[catalog]];
  response.end(JSON.stringify(row));return;
 }
 if(operation==='set_catalog_status'||operation==='delete_catalog'){
  const catalog=args.p_catalog as CatalogKey,row=catalogRows[catalog].find(row=>row.id===args.p_id);if(!row){fail('not_found');return;}
  if(operation==='delete_catalog'){catalogRows[catalog]=catalogRows[catalog].filter(item=>item.id!==row.id);response.end('null');}
  else {row.status=args.p_status;row.updated_at=new Date().toISOString();response.end(JSON.stringify(row));}return;
 }
 if(operation==='list_secrets'){response.end(JSON.stringify(integrationRows.filter(row=>!args.p_after||row.id>args.p_after).slice(0,100)));return;}
 if(operation==='secret_filter_options'){response.end('[]');return;}
 if(operation==='resolve_postal_city'){response.end(JSON.stringify({id:uid(905),name:'Cidade Exemplo - SP'}));return;}
 if(operation==='list_users'){
  const filters=args.p_filters??{};
  response.end(JSON.stringify(userRows.filter(row=>(!args.p_after||row.id>args.p_after)&&(!args.p_search||row.name.toLowerCase().includes(String(args.p_search).toLowerCase()))&&Object.entries(filters).every(([key,value])=>(key==='name'?row.name:key==='status'?row.status:(row[key as 'unit'|'sector'|'role']?.id??null))===value)).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,100)));return;
 }
 if(operation==='user_options'){
  let options:{value:string;label:string}[]=[];
  const field=args.p_field;
  if(args.p_purpose==='form'){
   options=field==='unit'?[{value:unit.id,label:unit.name},{value:uid(904),label:'Unidade B'}]:field==='sector'?[{value:sector.id,label:sector.name}]:field==='role'?[{value:role.id,label:role.name}]:field==='city'?[{value:uid(905),label:'Cidade Exemplo - SP'}]:field==='job_position'||field==='contract_type'?catalogRows[field==='job_position'?'job_positions':'contract_types'].filter(row=>row.status==='active').map(row=>({value:row.id,label:row.name})):[];
  }else if(field==='name')options=[...new Set(userRows.map(row=>row.name))].sort().map(value=>({value,label:value}));
  else if(field==='status')options=[{value:'active',label:'Ativo'},{value:'inactive',label:'Inativo'}];
  else options=[...new Map(userRows.flatMap(row=>row[field as 'unit'|'sector'|'role']?[row[field as 'unit'|'sector'|'role']!]:[]).map(item=>[item.id,{value:item.id,label:item.name}])).values()];
  const search=String(args.p_search??'').toLowerCase();
  response.end(JSON.stringify(options.filter(option=>option.label.toLowerCase().includes(search)).slice(args.p_offset,args.p_offset+20)));return;
 }
 if(operation==='get_user'){
  if(userReadDelay)await new Promise(resolve=>setTimeout(resolve,userReadDelay));
  completedUserReads++;
  const row=userRows.find(row=>row.id===args.p_id);if(!row){fail('not_found');return;}
  response.end(JSON.stringify({row,fields:Object.fromEntries([...userTextFields,...userReferenceFields,'is_unit_manager','is_sector_leader'].map(key=>[key,userFields.get(row.id)![key as keyof UserFields]]))}));return;
 }
 if(operation==='save_user'){
 const row=saveUser(args.p_id??null,args.p_data as UserFields);
  response.end(JSON.stringify({...row,auth_user_id:'must-not-cross-the-bridge'}));return;
 }
 if(operation==='set_user_status'){
  const row=userRows.find(row=>row.id===args.p_id);if(!row){fail('not_found');return;}
  row.status=args.p_status;row.updated_at=new Date().toISOString();response.end(JSON.stringify(row));return;
 }
 if(operation==='delete_user'){
  if(!userRows.some(row=>row.id===args.p_id)){fail('not_found');return;}
  userRows=userRows.filter(row=>row.id!==args.p_id);userFields.delete(args.p_id);response.end('null');return;
 }
 fail('unsupported','22023');
}
