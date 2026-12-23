import {randomUUID} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';

/**
 * PostgREST of the document type catalog for the UI tests (Configurações → Tipos de documento): the views and the direct writes,
 * with the database's refusals (a name or alias that is already another active type's, a bad file name pattern) and a history.
 */
interface TypeRow {id:string;name:string;description:string|null;status:'active'|'inactive';updated_at:string}
let types:TypeRow[]=[],aliases:{id:string;type_id:string;alias:string}[]=[],markers:{id:string;type_id:string;phrase:string;place:string}[]=[];
let settings:{id:string;type_id:string;category:string|null;title_pattern:string|null;review_back_side:boolean;review_valid_days:number|null}[]=[];
let history:{id:string;occurred_at:string;event_type:string;source_table:string;type_id:string;actor:string;content:string}[]=[];
export let documentTypeWrites:{method:string;table:string;body:any}[]=[];
export function resetDocumentTypes(){types=[];aliases=[];markers=[];settings=[];history=[];documentTypeWrites=[];}
const plain=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
const view=(row:TypeRow)=>{const s=settings.find(item=>item.type_id===row.id);return {...row,
  aliases:aliases.filter(item=>item.type_id===row.id).map(({id,alias})=>({id,alias})),markers:markers.filter(item=>item.type_id===row.id).map(({id,phrase,place})=>({id,phrase,place})),
  settings_id:s?.id??null,category:s?.category??null,title_pattern:s?.title_pattern??null,review_back_side:s?.review_back_side??null,review_valid_days:s?.review_valid_days??null};};
const log=(event_type:string,source_table:string,type_id:string,content:string)=>history.unshift({id:randomUUID(),occurred_at:new Date().toISOString(),event_type,source_table,type_id,actor:'Administração',content});
const taken=(name:string,own:string)=>types.some(row=>row.status==='active'&&row.id!==own&&plain(row.name)===plain(name))
  ||aliases.some(item=>plain(item.alias)===plain(name)&&types.find(row=>row.id===item.type_id)?.status==='active');

export async function serveDocumentTypes(request:IncomingMessage,response:ServerResponse,url:URL):Promise<boolean>{
  const table=url.pathname.replace('/rest/v1/','');
  if(!table.startsWith('document_type')&&table!=='rpc/save_document_type')return false;
  const id=url.searchParams.get('id')?.replace(/^eq\./,'');
  const single=String(request.headers.accept??'').includes('vnd.pgrst.object');
  const send=(value:unknown)=>{response.end(JSON.stringify(single&&Array.isArray(value)?value[0]??null:value));return true;};
  const refuse=(message:string,code:string)=>{response.writeHead(409).end(JSON.stringify({message,code}));return true;};
  if(request.method==='GET'&&table==='document_types_overview'){
    const status=url.searchParams.get('status')?.replace(/^eq\./,'');
    return send(types.filter(row=>(!id||row.id===id)&&(!status||row.status===status)).map(view));
  }
  if(request.method==='GET'&&table==='document_type_history'){
    const type=url.searchParams.get('type_id')?.replace(/^eq\./,'');
    return send(history.filter(item=>item.type_id===type).map(({type_id:_,...item})=>item));
  }
  let raw='';for await(const chunk of request)raw+=chunk;
  const body=raw?JSON.parse(raw):null;documentTypeWrites.push({method:request.method!,table,body});
  const now=new Date().toISOString();
  if(table==='rpc/save_document_type'){
    // As the database function: the type and the settings together, or nothing.
    const pattern=body.p_settings?.title_pattern;
    if(pattern&&!pattern.includes('{tipo}'))return refuse('new row violates check constraint "document_type_settings_title_pattern_check"','23514');
    let row=types.find(item=>item.id===body.p_id);
    if(row){if(taken(body.p_type.name,row.id))return refuse('document_type_name_ambiguous','23505');Object.assign(row,body.p_type,{updated_at:now});log('updated','document_types',row.id,'name: '+row.name);}
    else{if(taken(body.p_type.name,''))return refuse('document_type_name_ambiguous','23505');row={id:randomUUID(),...body.p_type,status:'active',updated_at:now};types.push(row!);log('created','document_types',row!.id,'name: '+row!.name);}
    if(body.p_settings){const current=settings.find(item=>item.id===body.p_settings_id);
      if(current)Object.assign(current,body.p_settings);else settings.push({id:randomUUID(),type_id:row!.id,...body.p_settings});log(current?'updated':'created','document_type_settings',row!.id,'category: '+body.p_settings.category);}
    response.end(JSON.stringify(row!.id));return true;
  }
  if(table==='document_types'){
    if(request.method==='POST'){
      if(taken(body.name,''))return refuse('document_type_name_ambiguous','23505');
      const row:TypeRow={id:randomUUID(),name:body.name,description:body.description,status:'active',updated_at:now};types.push(row);log('created','document_types',row.id,'name: '+row.name);return send([{id:row.id}]);
    }
    const row=types.find(item=>item.id===id);if(!row)return send([]);
    if(request.method==='PATCH'){
      if(body.name&&taken(body.name,row.id))return refuse('document_type_name_ambiguous','23505');
      Object.assign(row,body,{updated_at:now});log(body.status?(body.status==='inactive'?'inactivated':'reactivated'):'updated','document_types',row.id,'Campos alterados: '+Object.keys(body).join(', '));return send([{id:row.id}]);
    }
    if(request.method==='DELETE'){types=types.filter(item=>item.id!==id);aliases=aliases.filter(item=>item.type_id!==id);markers=markers.filter(item=>item.type_id!==id);return send([{id}]);}
  }
  if(table==='document_type_aliases'){
    if(request.method==='POST'){
      if(taken(body.alias,body.type_id)||aliases.some(item=>plain(item.alias)===plain(body.alias)))return refuse('document_type_name_ambiguous','23505');
      const item={id:randomUUID(),...body};aliases.push(item);log('created','document_type_aliases',body.type_id,'alias: '+body.alias+'\ntype_id: '+body.type_id);return send([{id:item.id}]);
    }
    const item=aliases.find(entry=>entry.id===id);aliases=aliases.filter(entry=>entry.id!==id);if(item)log('deleted','document_type_aliases',item.type_id,'alias: '+item.alias);return send(item?[{id}]:[]);
  }
  if(table==='document_type_markers'){
    if(request.method==='POST'){
      if(markers.some(item=>plain(item.phrase)===plain(body.phrase)&&item.place===body.place&&item.type_id!==body.type_id))return refuse('document_type_marker_ambiguous','23505');
      const item={id:randomUUID(),...body};markers.push(item);log('created','document_type_markers',body.type_id,'phrase: '+body.phrase);return send([{id:item.id}]);
    }
    const item=markers.find(entry=>entry.id===id);markers=markers.filter(entry=>entry.id!==id);return send(item?[{id}]:[]);
  }
  if(table==='document_type_settings'){
    if(body.title_pattern&&!body.title_pattern.includes('{tipo}'))return refuse('new row violates check constraint "document_type_settings_title_pattern_check"','23514');
    if(request.method==='POST'){const item={id:randomUUID(),...body};settings.push(item);log('created','document_type_settings',body.type_id,'category: '+body.category);return send([{id:item.id}]);}
    const item=settings.find(entry=>entry.id===id);if(item){Object.assign(item,body);log('updated','document_type_settings',item.type_id,'Campos alterados: '+Object.keys(body).join(', '));}return send(item?[{id}]:[]);
  }
  response.writeHead(404).end('{}');return true;
}
