import type {IncomingMessage} from 'node:http';
/** Translate actual GET parameters into fixture operations; legacy read RPC URLs are rejected by the server. */
export function viewRead(request:IncomingMessage){
 if(request.method!=='GET'||!request.url?.startsWith('/rest/v1/'))return null;
 const url=new URL(request.url,'http://fixture'),view=url.pathname.split('/').at(-1)!,q=url.searchParams;
 const fields:Record<string,string|null>={};for(const [key,value]of q){if(value.startsWith('eq.'))fields[key]=value.slice(3);else if(value==='is.null')fields[key]=null;}
 const args:Record<string,any>={p_after:q.get('id')?.startsWith('gt.')?q.get('id')!.slice(3):null,p_offset:Number(q.get('offset')??0)};
 const quoted=q.get('or')?.match(/\.imatch\.("(?:\\.|[^"\\])*"|[^,)]+)/)?.[1];
 let search='';if(quoted){search=quoted.startsWith('"')?JSON.parse(quoted):quoted;search=search.replace(/\\(.)/g,'$1');}args.p_search=search;
 let operation='';const catalog=view.replace(/_overview$/,'');
 if(['sectors','units','job_positions','contract_types','roles'].includes(catalog)){
  if(q.get('select')?.includes('value:id')){operation='user_options';args.p_field=({units:'unit',sectors:'sector',roles:'role',contract_types:'contract_type',job_positions:'job_position'} as Record<string,string>)[catalog];args.p_purpose='form';}
  else {operation='list_catalog';args.p_catalog=catalog;args.p_filters=fields;}
 }else if(view==='catalog_filter_options'){operation='catalog_options';args.p_catalog=fields.catalog;args.p_field=fields.field;}
 else if(view==='user_overview'){operation='list_users';args.p_filters=Object.fromEntries(Object.entries(fields).map(([key,value])=>[key.replace('->>id',''),value]));}
 else if(view==='user_edit_details'){operation='get_user';args.p_id=fields.id;}
 else if(view==='user_filter_options'){operation='user_options';args.p_field=fields.field;args.p_purpose=fields.purpose;}
 else if(view==='permissions_overview'||view==='role_permissions_overview'){operation='role_permission_options';args.p_mode=view==='permissions_overview'?'available':'assigned';args.p_role_id=fields.role_id??null;}
 else if(view==='secrets_overview'){operation='list_secrets';for(const field of ['name','status','integration']){const column=field==='integration'?'integration_id':field;args['p_'+field+'_set']=column in fields;args['p_'+field]=fields[column]??null;}}
 else if(view==='secret_filter_options'){operation='secret_filter_options';args.p_field=fields.field;}
 if(!operation)throw Error('Unexpected view: '+view);
 if(Number(q.get('limit'))!==(operation==='get_user'?1:['list_users','list_catalog','list_secrets'].includes(operation)?100:20))throw Error('Missing/wrong SQL page limit');
 return {operation,args,view,url:request.url,method:request.method};
}
