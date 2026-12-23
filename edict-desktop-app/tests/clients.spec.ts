import {test,expect,_electron,type ElectronApplication,type Page} from '@playwright/test';
import {createServer,type Server,type IncomingMessage,type ServerResponse} from 'node:http';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,basename} from 'node:path';

test.describe.configure({timeout:90000});
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const uid=(n:number)=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const unit={id:uid(900),name:'Governador Valadares'},sector={id:uid(901),name:'Comercial externo'};
const admin={id:uid(999),name:'Administração',unit,sector,role:{id:uid(903),name:'Administrador',code:'admin'}};
const city={id:uid(40),name:'Governador Valadares - MG'};
const options:Record<string,{value:string;label:string;parent?:string}[]>={
 unit:[{value:unit.id,label:unit.name}],origin:[{value:uid(50),label:'João - Governador Valadares',parent:admin.id},{value:uid(51),label:'Indicação',parent:uid(7)}],
 state:[{value:uid(60),label:'Bahia - BA'},{value:uid(61),label:'Minas Gerais - MG'}],city:[{value:city.id,label:city.name}],
 situation:[{value:uid(1),label:'Pendente'}],practice_area:[],matter_type:[],guide:[],
};
let profile=admin,clients:Record<string,any>[]=[],leads:Record<string,any>[]=[],calls:{path:string;profile?:string;body?:any}[]=[];
let folderDocuments:Record<string,any>[]=[],folders:Record<string,any>[]=[],cases:Record<string,any>[]=[],references:string[]=[],uploaded:{query:URLSearchParams;body:string}[]=[];
function json(response:ServerResponse,value:unknown){response.end(JSON.stringify(value));}
async function serve(request:IncomingMessage,response:ServerResponse){
 response.setHeader('content-type','application/json');
 const url=new URL(request.url!,'http://fixture'),q=url.searchParams,eq=(key:string)=>q.get(key)?.slice(3);
 if(url.pathname.startsWith('/auth/v1/token')){
  const payload=Buffer.from(JSON.stringify({sub:uid(998),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  return json(response,{access_token:'eyJhbGciOiJIUzI1NiJ9.'+payload+'.signature',refresh_token:'fixture',token_type:'bearer',expires_in:3600,user:{id:uid(998),email:'pessoa@example.com',aud:'authenticated',role:'authenticated'}});
 }
 if(url.pathname.startsWith('/auth/v1/logout')){response.writeHead(204).end();return;}
 if(url.pathname.startsWith('/v1/sophia/conversations'))return json(response,{items:[],nextCursor:null});
 if(request.method==='POST'&&/^\/v1\/clients\/[0-9a-f-]{36}\/documents$/.test(url.pathname)){
  let raw='';for await(const chunk of request)raw+=chunk;uploaded.push({query:q,body:raw});
  const row={id:uid(600+folderDocuments.length),client_id:url.pathname.split('/')[3],category:q.get('category'),case_id:q.get('caseId'),folder_id:q.get('folderId'),title:q.get('title'),
   name:'123.456.789-00 - '+q.get('title')+'.'+q.get('fileName')!.split('.').at(-1),mime_type:'application/pdf',byte_size:raw.length,status:'active',
   created_at:'2026-12-05T12:00:00Z',updated_at:'2026-12-05T12:00:00Z',uploaded_by:{id:admin.id,name:admin.name},has_thumbnail:true};
  folderDocuments.push(row);response.statusCode=201;return json(response,row);
 }
 const content=/^\/v1\/clients\/documents\/([0-9a-f-]{36})\/content$/.exec(url.pathname);
 if(content){
  const row=folderDocuments.find(item=>item.id===content[1])!;
  response.setHeader('content-type',row.mime_type);response.setHeader('content-disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(row.name));
  response.end(row.mime_type==='application/pdf'?samplePdf():Buffer.from('ID3'));return;
 }
 if(/^\/v1\/clients\/documents\/[0-9a-f-]{36}\/thumbnail$/.test(url.pathname)){
  // 1x1 JPEG standing in for the stored thumbnail.
  response.setHeader('content-type','image/jpeg');
  response.end(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==','base64'));return;
 }
 let body='';for await(const chunk of request)body+=chunk;
 calls.push({path:url.pathname+url.search,profile:(request.headers['accept-profile']??request.headers['content-profile']) as string|undefined,body:body?JSON.parse(body):undefined});
 if(url.pathname==='/rest/v1/rpc/get_my_profile')return json(response,profile);
 const change=/^\/v1\/clients\/documents\/([0-9a-f-]{36})\/change$/.exec(url.pathname);
 if(change){const data=JSON.parse(body),row=folderDocuments.find(item=>item.id===change[1])!;Object.assign(row,{title:data.title,category:data.category,case_id:data.caseId,folder_id:data.folderId,name:'123.456.789-00 - '+data.title+'.pdf'});return json(response,row);}
 // The view read back after a write (one row, by id) and the list.
 if(url.pathname==='/rest/v1/clients_overview')return json(response,eq('id')?clients.filter(row=>row.id===eq('id')):clients);
 // Clients are written straight to the table since 06/12/2026 (no save_client RPC): insert or update, then the row is read back.
 if(url.pathname==='/rest/v1/clients'&&(request.method==='POST'||request.method==='PATCH')){
  const data=JSON.parse(body),single=String(request.headers.accept??'').includes('vnd.pgrst.object');
  const existing=clients.find(row=>row.id===eq('id'));
  const row=existing??{id:uid(500+clients.length),status:'active',created_at:new Date().toISOString()};
  Object.assign(row,{person_type:data.person_type??row.person_type,name:data.name??row.name,document:data.document??row.document,neighborhood:data.neighborhood??row.neighborhood??null,
   city:data.city_id?city.name:data.city_name??row.city??null,origin:data.origin_id?{id:data.origin_id,name:options.origin.find(item=>item.value===data.origin_id)!.label}:row.origin??null,
   lead_id:data.lead_id??row.lead_id??null,updated_at:'2026-12-05T12:00:00Z',...(data.status?{status:data.status}:{})});
  if(!existing)clients.push(row);
  return json(response,single?{id:row.id}:[{id:row.id}]);
 }
 if(url.pathname==='/rest/v1/client_options'||url.pathname==='/rest/v1/lead_options'){
  const field=eq('field')!,parent=eq('parent');
  return json(response,(options[field]??[]).filter(option=>!parent||option.parent===parent).map(({value,label})=>({value,label})));
 }
 if(url.pathname==='/rest/v1/client_filter_options')return json(response,[]);
 if(url.pathname==='/rest/v1/leads_overview')return json(response,leads.filter(row=>row.channel===eq('channel')));
 if(url.pathname==='/rest/v1/lead_edit_details'){
  const lead=leads.find(row=>row.id===eq('id'))!;
  return json(response,{row:lead,fields:{name:lead.name,cpf:lead.cpf,phone:lead.phone,address:'Rua das Flores, 10',neighborhood:'Centro',city_id:city.id,city_name:null,
   unit_id:unit.id,matter_type_id:lead.matter_type.id,guide_id:null,situation_id:lead.situation.id,origin_id:uid(50),notes:'Documentos entregues no atendimento.'},
   labels:{practice_area_id:lead.matter_type.area.id,practice_area:'Previdenciário',matter_type:lead.matter_type.name,unit:unit.name,guide:null,situation:'Pendente',city:city.name,origin:'João - Governador Valadares'}});
 }
 if(url.pathname==='/rest/v1/rpc/resolve_postal_city')return json(response,city);
 if(url.pathname==='/rest/v1/rpc/save_client'){
  const {p_data:data}=JSON.parse(body);
  const row={id:uid(500+clients.length),person_type:data.person_type,name:data.name,document:data.document,neighborhood:data.neighborhood,
   city:data.city_id?city.name:data.city_name,origin:data.origin_id?{id:data.origin_id,name:options.origin.find(item=>item.value===data.origin_id)!.label}:null,
   lead_id:data.lead_id,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z'};
  clients.push(row);return json(response,row);
 }
 if(url.pathname==='/rest/v1/origins_overview')return json(response,[]);
 if(url.pathname==='/rest/v1/client_documents')return json(response,folderDocuments.filter(row=>row.client_id===eq('client_id')&&(!eq('category')||row.category===eq('category'))&&(!eq('case_id')||row.case_id===eq('case_id'))&&(!eq('folder_id')||row.folder_id===eq('folder_id'))&&(q.get('folder_id')!=='is.null'||!row.folder_id)));
 if(url.pathname==='/rest/v1/client_folders'){const rows=folders.filter(row=>!eq('id')||row.id===eq('id')).map(row=>({...row,document_count:folderDocuments.filter(item=>item.folder_id===row.id).length}));return json(response,eq('id')?rows[0]:rows);}
 if(url.pathname==='/rest/v1/folders'){
  const data=body?JSON.parse(body):{},row=folders.find(item=>item.id===eq('id'));
  if(request.method==='POST'){
   if(folders.some(item=>item.case_id?item.case_id===data.case_id:item.label.toLowerCase()===data.name?.toLowerCase())){response.statusCode=409;return json(response,{code:'23505',message:'duplicate'});}
   const added={id:uid(800+folders.length),client_id:data.client_id,case_id:data.case_id??null,label:data.name??cases.find(item=>item.id===data.case_id)!.label,status:'active',updated_at:'2026-12-21T12:00:00Z'};folders.push(added);response.statusCode=201;return json(response,{id:added.id});
  }
  if(request.method==='DELETE'){if(folderDocuments.some(item=>item.folder_id===row!.id)){response.statusCode=409;return json(response,{code:'23503',message:'in use'});}folders=folders.filter(item=>item!==row);return json(response,{id:row!.id});}
  row!.label=data.name;return json(response,{id:row!.id});
 }
 if(url.pathname==='/rest/v1/case_documents'){
  if(request.method==='PATCH')return json(response,[]);
  const data=JSON.parse(body);references.push(data.document_id);response.statusCode=201;return json(response,null);
 }
 if(url.pathname==='/rest/v1/case_references')return json(response,folderDocuments.filter(row=>references.includes(row.id)));
 if(url.pathname==='/rest/v1/client_cases')return json(response,cases);
 if(url.pathname==='/rest/v1/rpc/save_case'){const data=JSON.parse(body).p_data;const row={id:uid(700+cases.length),client_id:data.client_id,name:data.name,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z',matter_type:null,document_count:0};cases.push(row);return json(response,row);}
 if(url.pathname==='/rest/v1/rpc/set_case_reference'){const args=JSON.parse(body);if(args.p_active)references.push(args.p_document);return json(response,null);}
 response.writeHead(404).end('{}');
}

/** Small valid two-page PDF for the viewer. */
function samplePdf(){
 const pages=['CERTIDAO DE NASCIMENTO','CONTINUACAO'],objects:string[]=[];
 const add=(body:string)=>{objects.push(body);return objects.length;};
 const font=add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'),parent=1+pages.length*2+1,kids:number[]=[];
 for(const title of pages){const stream=`BT /F1 22 Tf 60 760 Td (${title}) Tj ET`;const contentId=add(`<</Length ${stream.length}>>
stream
${stream}
endstream`);kids.push(add(`<</Type/Page/Parent ${parent} 0 R/MediaBox[0 0 595 842]/Contents ${contentId} 0 R/Resources<</Font<</F1 ${font} 0 R>>>>>>`));}
 add(`<</Type/Pages/Kids[${kids.map(id=>id+' 0 R').join(' ')}]/Count ${kids.length}>>`);const root=add(`<</Type/Catalog/Pages ${parent} 0 R>>`);
 let out=`%PDF-1.4
`;const offsets:number[]=[];objects.forEach((body,index)=>{offsets.push(out.length);out+=`${index+1} 0 obj
${body}
endobj
`;});
 const xref=out.length;out+=`xref
0 ${objects.length+1}
0000000000 65535 f 
`+offsets.map(offset=>String(offset).padStart(10,'0')+` 00000 n 
`).join('');
 return Buffer.from(out+`trailer<</Size ${objects.length+1}/Root ${root} 0 R>>
startxref
${xref}
%%EOF`,'latin1');
}
let app:ElectronApplication,page:Page,server:Server,directory:string;
test.beforeEach(async()=>{
 profile=admin;clients=[];leads=[];calls=[];folderDocuments=[];folders=[];cases=[];references=[];uploaded=[];
 directory=await mkdtemp(join(root,'.cache/clients-ui-'));
 server=createServer((request,response)=>{void serve(request,response);});
 await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
 const address='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const environment:Record<string,string>={};
 for(const [key,value] of Object.entries(process.env))if(value!==undefined&&key!=='ELECTRON_RUN_AS_NODE'&&key!=='EDICT_DEV_SERVER_URL')environment[key]=value;
 app=await _electron.launch({args:[root],env:{...environment,EDICT_START_HIDDEN:'1',EDICT_USER_DATA_DIR:directory,SUPABASE_URL:address,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture'}});
 await app.evaluate(({},endpoint)=>{
  const nativeFetch=globalThis.fetch;
  globalThis.fetch=(input,init)=>{const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
   if(url.startsWith('https://viacep.com.br/'))return Promise.resolve(new Response(JSON.stringify({cep:'35010-000',logradouro:'Rua Israel Pinheiro',bairro:'Centro',ibge:'3127701',uf:'MG'}),{status:200,headers:{'content-type':'application/json'}}));
   return nativeFetch(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',endpoint):input,init);};
 },address);
 page=await app.firstWindow();
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
 await page.emulateMedia({reducedMotion:'reduce'});
});
test.afterEach(async()=>{
 await app?.close();await new Promise<void>(done=>server.close(()=>done()));
 const target=resolve(directory);
 if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('clients-ui-'))throw new Error('Unexpected fixture directory.');
 await rm(target,{recursive:true,force:true});
});
async function login(){
 await page.getByLabel('E-mail corporativo').fill('pessoa@example.com');
 await page.getByLabel('Senha',{exact:true}).fill('fixture-password');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(page.getByRole('button',{name:'Configurações',exact:true})).toBeVisible();
 await page.getByRole('dialog',{name:'Chamar a Sophia pela voz?'}).getByRole('button',{name:'Agora não'}).click();
}
async function choose(label:string,name:string){
 await page.getByRole('combobox',{name:label,exact:true}).click();
 await page.getByRole('option',{name,exact:true}).click();
}

test('admin registers an individual client with postal code lookup and the suggested origin',async()=>{
 await login();
 await page.getByRole('button',{name:'Clientes',exact:true}).click();
 // Clientes is a single page; origins are managed in Configurações.
 await expect(page.getByRole('navigation',{name:'Abas de clientes'})).toHaveCount(0);
 await expect(page.getByRole('table',{name:'Clientes'})).toBeVisible();
 await page.getByRole('button',{name:'Novo cliente',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Cliente'});
 await expect(dialog.getByLabel('Pessoa física')).toBeChecked();
 // The person's own origin is suggested when exactly one is linked to them.
 await expect(page.getByRole('combobox',{name:'Origem',exact:true})).toHaveValue('João - Governador Valadares');
 await expect(page.getByRole('combobox',{name:'Unidade',exact:true})).toHaveValue('Governador Valadares');
 await dialog.getByLabel('Nome',{exact:true}).fill('Maria Aparecida Souza');
 await dialog.getByLabel('CPF',{exact:true}).fill('123.456.789-00');
 await dialog.getByLabel('RG',{exact:true}).fill('MG-12.345.678');
 await dialog.getByLabel('CEP',{exact:true}).fill('35010000');
 await expect(dialog.getByLabel('CEP',{exact:true})).toHaveValue('35010-000');
 await dialog.getByRole('button',{name:'Buscar CEP'}).click();
 await expect(dialog.getByLabel('Endereço (rua e número)',{exact:true})).toHaveValue('Rua Israel Pinheiro');
 await expect(dialog.getByLabel('Bairro',{exact:true})).toHaveValue('Centro');
 await expect(page.getByRole('combobox',{name:'Cidade',exact:true})).toHaveValue(city.name);
 await expect(dialog.getByLabel('Estado',{exact:true})).toHaveValue('MG');
 await dialog.getByLabel('Endereço (rua e número)',{exact:true}).fill('Rua Israel Pinheiro, 120');
 await page.screenshot({path:join(root,'.cache/screenshots/client-form.png')});
 await page.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.locator('.app-modal')).toHaveCount(0);
 // The direct insert into customers.clients (since 06/12/2026), with exactly the fields of the form.
 const saved=calls.find(call=>/^\/rest\/v1\/clients(\?|$)/.test(call.path))!;
 expect(saved.profile).toBe('customers');
 expect(saved.body).toEqual({person_type:'individual',name:'Maria Aparecida Souza',document:'12345678900',identity_number:'MG-12.345.678',phone:null,postal_code:'35010000',
  address:'Rua Israel Pinheiro, 120',neighborhood:'Centro',city_name:null,notes:null,city_id:city.id,state_id:null,unit_id:unit.id,origin_id:uid(50),lead_id:null});
 const row=page.getByRole('table',{name:'Clientes'}).locator('tbody tr:not(.skeleton-table-row)');
 await expect(row).toHaveCount(1);await expect(row).toContainText('123.456.789-00');await expect(row).toContainText('João - Governador Valadares');
 await expect(page.getByRole('status').filter({hasText:'Cliente salvo.'})).toBeVisible();
 // Notices leave by themselves after five seconds.
 await expect(page.getByRole('status').filter({hasText:'Cliente salvo.'})).toHaveCount(0,{timeout:7000});
 await page.getByRole('button',{name:'Novo cliente',exact:true}).click();
 await dialog.getByLabel('Pessoa jurídica').check();
 await expect(dialog.getByLabel('RG',{exact:true})).toHaveCount(0);
 await dialog.getByLabel('CNPJ',{exact:true}).fill('12345678000190');
 await expect(dialog.getByLabel('CNPJ',{exact:true})).toHaveValue('12.345.678/0001-90');
 await expect(dialog.getByLabel('Razão social',{exact:true})).toBeVisible();
 await expect(dialog.locator('.user-field-group legend').first()).toHaveText('Dados da empresa');
 await expect(dialog.locator('.user-field-group legend')).toHaveText(['Dados da empresa','Endereço','Captação','Anotações']);
});

test('without permissions every person sees the Status filter and the delete action',async()=>{
 profile={...admin,role:{id:uid(904),name:'Colaborador',code:'member'}};
 clients=[{id:uid(700),person_type:'company',name:'Comércio Vale Ltda',document:'12345678000190',neighborhood:'Centro',city:'Teófilo Otoni - MG',origin:null,lead_id:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z'}];
 await login();
 await page.getByRole('button',{name:'Clientes',exact:true}).click();
 await expect(page.getByRole('navigation',{name:'Abas de clientes'})).toHaveCount(0);
 await expect(page.getByRole('table',{name:'Clientes'})).toContainText('12.345.678/0001-90');
 await expect(page.getByRole('button',{name:'Inativar Comércio Vale Ltda'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Excluir Comércio Vale Ltda'})).toBeVisible();
 // Four row actions fit their column: no horizontal scrolling in the table.
 for(const size of [[1360,760],[1920,1040]]){
  await app.evaluate(({BrowserWindow},[width,height])=>BrowserWindow.getAllWindows()[0].setSize(width,height),size);
  await expect.poll(()=>page.locator('.data-viewport').evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(0);
 }
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 const group=page.getByRole('group',{name:'Filtros da tabela'});
 const labels=await group.getByRole('combobox').evaluateAll(items=>items.map(item=>item.getAttribute('placeholder')));
 expect(labels).toEqual(['Bairro','Cidade','Origem','Status','Mês','Ano']);
 // Name or document is typed freely and searched on Enter or Aplicar, without choosing an option.
 const lastList=()=>decodeURIComponent(calls.filter(call=>call.path.startsWith('/rest/v1/clients_overview')).at(-1)!.path);
 const search=group.getByRole('searchbox',{name:'Nome ou CPF/CNPJ'});
 await search.fill('comércio');await search.press('Enter');
 await expect(group).toHaveCount(0);
 await expect.poll(lastList).toContain('name.imatch."comércio"');
 await page.getByRole('button',{name:/^Filtros/}).click();
 await search.fill('12.345.678');await group.getByRole('button',{name:'Aplicar',exact:true}).click();
 await expect.poll(lastList).toContain('document.imatch."12345678"');
});

test('a lead is sent to Clientes with its data, origin and notes',async()=>{
 profile=admin;
 leads=[{id:uid(800),channel:'external',name:'José Pereira',cpf:'98765432100',phone:'33988887777',status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z',city:city.name,
  unit,matter_type:{id:uid(20),name:'Pensão por morte',area:{id:uid(10),name:'Previdenciário'}},guide:null,situation:{id:uid(1),name:'Pendente',sort_order:3},client_id:null,same_cpf_count:0}];
 await login();
 await page.getByRole('button',{name:'Comercial',exact:true}).click();
 await page.getByRole('button',{name:'Converter José Pereira em cliente'}).click();
 const dialog=page.getByRole('dialog',{name:'Converter lead em cliente'});
 await expect(dialog.getByLabel('Nome',{exact:true})).toHaveValue('José Pereira');
 await expect(dialog.getByLabel('CPF',{exact:true})).toHaveValue('987.654.321-00');
 await expect(dialog.getByLabel('Anotações',{exact:true})).toHaveValue('Documentos entregues no atendimento.');
 await expect(page.getByRole('combobox',{name:'Origem',exact:true})).toHaveValue('João - Governador Valadares');
 await page.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.locator('.app-modal')).toHaveCount(0);
 expect(calls.find(call=>/^\/rest\/v1\/clients(\?|$)/.test(call.path))!.body).toMatchObject({lead_id:uid(800),document:'98765432100',origin_id:uid(50),notes:'Documentos entregues no atendimento.',city_id:city.id});
 await expect(page.getByRole('button',{name:'Converter José Pereira em cliente'})).toHaveCount(0);
});

test('shared view switches select the current view, folder and file type',async()=>{
 clients=[{id:uid(710),person_type:'individual',name:'Maria Aparecida Souza',document:'12345678900',neighborhood:'Centro',city:city.name,origin:null,lead_id:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z'}];
 await page.emulateMedia({reducedMotion:'reduce'});
 await login();
 await expect(page.getByRole('dialog',{name:'Chamar a Sophia pela voz?'})).toHaveCount(0);
 const home=page.getByRole('group',{name:'Visualização do Início'});
 await expect(home.getByRole('button',{name:'Sophia',exact:true})).toHaveAttribute('aria-pressed','true');
 await home.getByRole('button',{name:'Visão geral'}).press('Enter');
 await expect(home.getByRole('button',{name:'Visão geral'})).toHaveAttribute('aria-pressed','true');
 await home.getByRole('button',{name:'Sophia',exact:true}).click();
 await expect(home.getByRole('button',{name:'Sophia',exact:true})).toHaveAttribute('aria-pressed','true');

 await page.getByRole('button',{name:'Clientes',exact:true}).click();
 await page.getByRole('button',{name:'Documentos de Maria Aparecida Souza'}).click();
 const folders=page.getByRole('group',{name:'Pastas do cliente'});
 await expect(folders.getByRole('button',{name:/^Todos/})).toHaveAttribute('aria-pressed','true');
 await folders.getByRole('button',{name:/^Escritório/}).press('Space');
 await expect(folders.getByRole('button',{name:/^Escritório/})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('heading',{name:/^Pessoais/})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:/^Escritório/})).toBeVisible();

 const types=page.getByRole('group',{name:'Tipo de arquivo'});
 await types.getByRole('button',{name:'PDF',exact:true}).click();
 await expect(types.getByRole('button',{name:'PDF',exact:true})).toHaveAttribute('aria-pressed','true');
 await types.getByRole('button',{name:'PDF',exact:true}).click();
 await expect(types.getByRole('button',{name:'Todos',exact:true})).toHaveAttribute('aria-pressed','true');
 const layouts=page.getByRole('group',{name:'Visualização dos documentos'});
 await layouts.getByRole('button',{name:'Ver em lista'}).click();
 await expect(layouts.getByRole('button',{name:'Ver em lista'})).toHaveAttribute('aria-pressed','true');
 await expect(layouts.getByRole('button',{name:'Ver em miniaturas'})).toHaveAttribute('aria-pressed','false');
 await page.getByRole('button',{name:'Voltar aos clientes'}).click();
 await page.getByRole('button',{name:'Documentos de Maria Aparecida Souza'}).click();
 await expect(folders.getByRole('button',{name:/^Escritório/})).toHaveAttribute('aria-pressed','true');
 await expect(layouts.getByRole('button',{name:'Ver em lista'})).toHaveAttribute('aria-pressed','true');
});

test('Financeiro has folders of its own, by name or by process, and a process keeps its documents',async()=>{
 clients=[{id:uid(710),person_type:'individual',name:'Maria Aparecida Souza',document:'12345678900',neighborhood:'Centro',city:city.name,origin:null,lead_id:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z'}];
 cases=[{id:uid(701),client_id:uid(710),label:'9000114-00.2026.8.13.0025',status:'active',updated_at:'2026-12-05T12:00:00Z',matter_type:{id:uid(9),name:'BPC/LOAS'},document_count:0}];
 const file=join(directory,'Recibo.txt');await writeFile(file,'pago');await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=(async()=>({canceled:false,filePaths:[path]})) as typeof dialog.showOpenDialog;},file);
 await page.emulateMedia({reducedMotion:'reduce'});await login();
 await page.getByRole('button',{name:'Clientes',exact:true}).click();await page.getByRole('button',{name:'Documentos de Maria Aparecida Souza'}).click();
 const folder=page.getByRole('region',{name:'Documentos de Maria Aparecida Souza'}),tab=folder.getByRole('group',{name:'Pastas do cliente'}).getByRole('button',{name:/^Financeiro/});
 await tab.click();const create=folder.getByRole('button',{name:'Nova pasta',exact:true}),form=page.getByRole('dialog',{name:'Nova pasta no Financeiro'}),send=form.getByRole('button',{name:'Criar',exact:true});
 await create.click();await expect(send).toBeDisabled();await page.screenshot({path:join(root,'.cache/screenshots/nova-pasta.png')});
 await form.getByLabel('Nome da pasta').fill('Custas 2026');await send.click();await expect(folder.getByRole('listitem').filter({hasText:'Custas 2026'})).toBeVisible();
 // The same name again is refused, and the folder of a process takes its name from it.
 await create.click();await form.getByLabel('Nome da pasta').fill('custas 2026');await send.click();await expect(page.locator('.toaster').getByText('Já existe uma pasta com esse nome no Financeiro.')).toBeVisible();
 await form.getByRole('combobox',{name:'Ou a pasta de um processo'}).click();await page.getByRole('option',{name:/9000114/}).click();await expect(form.getByLabel('Nome da pasta')).toBeDisabled();await send.click();
 await expect(folder.getByRole('listitem').filter({hasText:'9000114-00.2026.8.13.0025'})).toBeVisible();await page.screenshot({path:join(root,'.cache/screenshots/financeiro-pastas.png')});
 expect(calls.filter(call=>call.path.startsWith('/rest/v1/folders')&&call.body).map(call=>call.body)).toEqual([{client_id:uid(710),name:'Custas 2026'},{client_id:uid(710),name:'custas 2026'},{client_id:uid(710),case_id:uid(701)}]);
 // Files go to the open folder; the folder with documents is not deleted.
 await folder.getByRole('listitem').filter({hasText:'Custas 2026'}).click();await expect(folder.getByRole('navigation',{name:'Local na pasta'})).toHaveText('Documentos/Financeiro/Custas 2026');
 await folder.getByRole('button',{name:'Enviar documentos',exact:true}).click();await expect(folder.getByRole('button',{name:'123.456.789-00 - Recibo.txt',exact:true})).toBeVisible();
 expect(Object.fromEntries(uploaded[0].query)).toEqual({category:'financial',folderId:uid(800),title:'Recibo',fileName:'Recibo.txt'});await page.screenshot({path:join(root,'.cache/screenshots/financeiro-dentro.png')});
 const remove=async()=>{await folder.getByRole('button',{name:'Excluir pasta'}).click();await page.getByRole('dialog',{name:'Excluir pasta?'}).getByRole('button',{name:/^Excluir/}).click();};
 await remove();await expect(page.getByText('A pasta ainda tem documentos.',{exact:false})).toBeVisible();
 await folder.getByRole('button',{name:'Renomear pasta'}).click();const rename=page.getByRole('dialog',{name:'Renomear pasta'});await rename.getByLabel('Nome da pasta').fill('Custas pagas');await rename.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(folder.getByRole('navigation',{name:'Local na pasta'})).toContainText('Custas pagas');
 // Moved to the process, the document leaves the folder, which can then be deleted.
 await folder.getByRole('button',{name:'Editar 123.456.789-00 - Recibo.txt'}).click();const edit=page.getByRole('dialog',{name:'Editar documento'});await expect(edit.getByRole('combobox',{name:'Pasta do documento'})).toHaveValue('Financeiro · Custas pagas');
 await edit.getByRole('combobox',{name:'Pasta do documento'}).click();await page.getByRole('option',{name:'Processo · 9000114-00.2026.8.13.0025',exact:true}).click();await edit.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(folder.getByText('Documentos da pasta')).toBeVisible();await expect(folder.getByRole('button',{name:'123.456.789-00 - Recibo.pdf',exact:true})).toHaveCount(0);
 expect(calls.find(call=>call.path.endsWith('/change'))!.body).toEqual({category:'process',caseId:uid(701),folderId:null,title:'Recibo'});
 await remove();await expect(tab).toBeVisible();await expect(folder.getByRole('listitem').filter({hasText:'Custas pagas'})).toHaveCount(0);
});

test('the folder icon opens the client folder, sends a file from disk and references it in a case folder',async()=>{
 clients=[{id:uid(710),person_type:'individual',name:'Maria Aparecida Souza',document:'12345678900',neighborhood:'Centro',city:city.name,origin:null,lead_id:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z'}];
 // The process is the case folder of the client (since 21/12/2026): there is no folder created by name, the case already exists.
 cases=[{id:uid(700),client_id:uid(710),label:'Aposentadoria por idade',status:'active',updated_at:'2026-12-05T12:00:00Z',matter_type:{id:uid(9),name:'Aposentadoria por idade'},document_count:0}];
 const file=join(directory,'RG.pdf');await writeFile(file,'%PDF-1.4 conteúdo do RG');
 await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=(async()=>({canceled:false,filePaths:[path]})) as typeof dialog.showOpenDialog;},file);
 await login();
 await page.getByRole('button',{name:'Clientes',exact:true}).click();
 await page.getByRole('button',{name:'Documentos de Maria Aparecida Souza'}).click();
 const folder=page.getByRole('region',{name:'Documentos de Maria Aparecida Souza'});
 await expect(folder.getByRole('heading',{level:2})).toHaveText(['Maria Aparecida Souza','Pessoais0','Escritório0','Financeiro0','Processos1']);
 await expect(folder.getByRole('group',{name:'Pastas do cliente'}).getByRole('button')).toHaveText(['Todos0','Pessoais0','Escritório0','Financeiro0','Processos1']);
 await expect(folder.getByText('123.456.789-00',{exact:false}).first()).toBeVisible();
 // Sending starts right away; the panel at the bottom right follows the real progress.
 await page.getByRole('button',{name:'Enviar documentos',exact:true}).click();
 // Sending asks first: only send, or treat and save with the Sophia. This test sends the file as it is.
 await page.getByRole('dialog',{name:'Enviar documentos'}).getByRole('button',{name:'Só enviar',exact:true}).click();
 const panel=page.getByRole('region',{name:'Movimentações de documentos'});
 await expect(panel.getByRole('status')).toHaveText('1 movimentação concluída');
 await expect(panel.getByRole('progressbar',{name:'Progresso de RG.pdf'})).toHaveAttribute('aria-valuenow','100');
 await expect(panel.getByRole('listitem')).toContainText('Pessoais · Maria Aparecida Souza');
 await panel.getByRole('button',{name:'Recolher movimentações'}).click();
 await expect(panel.getByRole('listitem')).toHaveCount(0);
 // Completed movements leave the panel by themselves after 5 s (since 12/12/2026), like the notices.
 await expect(panel).toHaveCount(0,{timeout:8000});
 expect(uploaded).toHaveLength(1);
 expect(uploaded[0].body).toBe('%PDF-1.4 conteúdo do RG');
 expect(Object.fromEntries(uploaded[0].query)).toEqual({category:'personal',title:'RG',fileName:'RG.pdf'});
 await expect(folder.getByRole('button',{name:'123.456.789-00 - RG.pdf',exact:true})).toBeVisible();
 // The card shows the small stored thumbnail, not the full file.
 await expect(folder.locator('.folder-thumb img')).toHaveCount(1);
 expect(calls.some(call=>call.path.includes('/content'))).toBe(false);
 // Documents are deleted for good by anyone who sees the folder, never inactivated.
 await expect(folder.getByRole('button',{name:/^Inativar/})).toHaveCount(0);
 await expect(folder.getByRole('button',{name:'Excluir 123.456.789-00 - RG.pdf'})).toBeVisible();
 // Universal viewer: the large global Modal (not the whole window), one download action, closes with the button or Escape.
 await folder.getByRole('button',{name:'123.456.789-00 - RG.pdf',exact:true}).dblclick(); // one click selects, double click opens
 const viewer=page.getByRole('dialog',{name:'123.456.789-00 - RG.pdf'});
 await expect(viewer).toBeVisible();
 await expect(viewer).toHaveClass(/app-modal/);
 const box=(await viewer.boundingBox())!,size=page.viewportSize()??await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
 expect(box.width).toBeLessThan(size.width);expect(box.height).toBeLessThan(size.height);
 await expect(viewer.getByRole('button',{name:/Baixar/})).toHaveCount(1);
 await expect(viewer.getByText('Página 1 de 2')).toBeVisible();
 await page.screenshot({path:join(root,'.cache/screenshots/viewer-pdf.png')});
 await viewer.getByRole('button',{name:'Fechar modal'}).click();
 await expect(viewer).toHaveCount(0);
 await folder.getByRole('button',{name:'123.456.789-00 - RG.pdf',exact:true}).dblclick(); // one click selects, double click opens
 await expect(viewer).toBeVisible();await page.keyboard.press('Escape');await expect(viewer).toHaveCount(0);
 await page.getByLabel('Pesquisar documentos').click();await page.screenshot({path:join(root,'.cache/screenshots/client-folder.png')});
 await folder.getByRole('listitem').filter({hasText:'Aposentadoria por idade'}).click();
 await expect(folder.getByRole('navigation',{name:'Local na pasta'})).toContainText('Aposentadoria por idade');
 await page.getByRole('button',{name:'Referenciar documentos',exact:true}).click();
 await page.getByRole('dialog',{name:'Referenciar documentos'}).getByLabel('123.456.789-00 - RG.pdf').check();
 await page.getByRole('button',{name:'Salvar referências',exact:true}).click();
 await expect(page.locator('.app-modal')).toHaveCount(0);
 // The link is written straight to documents.case_documents (since 06/12/2026): reactivated when it exists, created otherwise.
 expect(calls.find(call=>call.path.startsWith('/rest/v1/case_documents')&&call.body&&'document_id' in call.body)!.body).toEqual({case_id:uid(700),document_id:uid(600)});
 await expect(folder.getByRole('heading',{name:/Documentos referenciados/})).toContainText('1');
 await page.getByRole('button',{name:'Voltar à pasta do cliente'}).click();
 // Rename and move in one action: title and folder.
 await folder.getByRole('button',{name:'Editar 123.456.789-00 - RG.pdf'}).click();
 const edit=page.getByRole('dialog',{name:'Editar documento'});
 await edit.getByLabel('Título do documento').fill('RG frente e verso');
 await page.getByRole('combobox',{name:'Pasta do documento',exact:true}).click();
 await page.getByRole('option',{name:'Escritório',exact:true}).click();
 await edit.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.locator('.app-modal')).toHaveCount(0);
 expect(calls.find(call=>call.path.endsWith('/change'))!.body).toEqual({category:'office',caseId:null,folderId:null,title:'RG frente e verso'}); // folderId: the Financeiro folders (21/12/2026)
 await expect(folder.getByRole('heading',{name:/Escritório/})).toContainText('1');
 await expect(folder.getByRole('button',{name:'123.456.789-00 - RG frente e verso.pdf',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Voltar aos clientes'}).click();
 await expect(page.getByRole('table',{name:'Clientes'})).toBeVisible();
});
