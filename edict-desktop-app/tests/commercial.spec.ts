import {test,expect,_electron,type ElectronApplication,type Page} from '@playwright/test';
import {createServer,type Server,type IncomingMessage,type ServerResponse} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,basename} from 'node:path';

test.describe.configure({timeout:60000});
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
const uid=(n:number)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const unit={id:uid(900),name:'Governador Valadares'},sector={id:uid(901),name:'Comercial externo'};
const admin={id:uid(999),name:'Administração',unit,sector,role:{id:uid(903),name:'Administrador',code:'admin'}};
const options:Record<string,{value:string;label:string;parent?:string;sort_order:number}[]>={
 situation:[{value:uid(1),label:'Documentação completa',sort_order:1},{value:uid(4),label:'Pendente',sort_order:3}],
 practice_area:[{value:uid(10),label:'Previdenciário',sort_order:1},{value:uid(11),label:'Trabalhista',sort_order:2}],
 matter_type:[{value:uid(20),label:'Auxílio por incapacidade temporária',parent:uid(10),sort_order:1},{value:uid(21),label:'Reclamação trabalhista',parent:uid(11),sort_order:1}],
 unit:[{value:unit.id,label:unit.name,sort_order:0}],guide:[{value:uid(30),label:'Guia da região',sort_order:0}],
 city:[{value:uid(40),label:'Governador Valadares - MG',sort_order:0}],
};
let profile=admin,leads:Record<string,unknown>[]=[],calls:{path:string;profile:string|undefined;body?:any}[]=[];
async function serve(request:IncomingMessage,response:ServerResponse){
 response.setHeader('content-type','application/json');
 const url=new URL(request.url!,'http://fixture');
 if(url.pathname.startsWith('/auth/v1/token')){
  const payload=Buffer.from(JSON.stringify({sub:uid(998),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  response.end(JSON.stringify({access_token:'eyJhbGciOiJIUzI1NiJ9.'+payload+'.signature',refresh_token:'fixture',token_type:'bearer',expires_in:3600,user:{id:uid(998),email:'pessoa@example.com',aud:'authenticated',role:'authenticated'}}));return;
 }
 if(url.pathname.startsWith('/auth/v1/logout')){response.writeHead(204).end();return;}
 if(url.pathname.startsWith('/v1/sophia/conversations')){response.end(JSON.stringify({items:[],nextCursor:null}));return;}
 let body='';for await(const chunk of request)body+=chunk;
 const schema=(request.headers['accept-profile']??request.headers['content-profile']) as string|undefined;
 calls.push({path:url.pathname+url.search,profile:schema,body:body?JSON.parse(body):undefined});
 if(url.pathname==='/rest/v1/rpc/get_my_profile'){response.end(JSON.stringify(profile));return;}
 if(url.pathname==='/rest/v1/leads_overview'){
  const channel=url.searchParams.get('channel')?.slice(3),id=url.searchParams.get('id')?.slice(3);
  const rows=leads.filter(row=>id?row.id===id:row.channel===channel);
  // Reading back one written row (.single()) expects the object itself.
  response.end(JSON.stringify(id?rows[0]:rows));return;
 }
 if(url.pathname==='/rest/v1/timeline'){
  // Context of the person: newest first, as the view is ordered.
  const demand={id:uid(800),matter_type:'Salário-maternidade'};
  const long='Relata gestação de risco, bebê previsto para janeiro. Trabalhou como diarista sem registro por seis anos, em duas casas, e quer saber se tem direito. '.repeat(3);
  response.end(JSON.stringify(url.searchParams.get('person_document')==='eq.55566677788'?[
   {id:'interaction:1',event:'interaction',occurred_at:'2026-12-08T15:00:00Z',title:'Retorno',body:'Trouxe o CNIS; faltam os exames.',pending:'Trazer exames do pré-natal',author:'Pessoa de Teste',demands:[demand],details:{ref:uid(801),unit:'Governador Valadares'}},
   {id:'document:1',event:'document',occurred_at:'2026-12-08T14:00:00Z',title:'CNIS',body:'Extrato de contribuições.',pending:null,author:'Pessoa de Teste',demands:[demand],details:{ref:uid(802),category:'personal',kind:'Extrato CNIS',points:['Vínculo de 2018 a 2020 — Página 1','Sem vínculos após 2020, PG. 2','Nome confere','CPF confere (p. 1)'],uncertainties:[],reading:'ready'}},
   {id:'interaction:2',event:'interaction',occurred_at:'2026-12-07T13:00:00Z',title:'Atendimento presencial',body:long,pending:null,author:'Pessoa de Teste',demands:[demand],details:{ref:uid(803),unit:'Governador Valadares'}},
   {id:'interaction:3',event:'interaction',occurred_at:'2026-12-07T12:00:00Z',title:'Ligação',body:'Pediu para atualizar o telefone.',pending:null,author:'Pessoa de Teste',demands:[],details:{ref:uid(804),unit:'Governador Valadares'}},
   {id:'demand:1',event:'demand',occurred_at:'2026-12-07T11:00:00Z',title:'Salário-maternidade',body:null,pending:null,author:'Pessoa de Teste',demands:[demand],details:{ref:uid(800),area:'Previdenciário',case:null}},
  ]:[]));return;
 }
 if(url.pathname==='/rest/v1/lead_options'){
  const field=url.searchParams.get('field')!.slice(3),parent=url.searchParams.get('parent')?.slice(3);
  response.end(JSON.stringify((options[field]??[]).filter(option=>!parent||option.parent===parent).map(({value,label})=>({value,label}))));return;
 }
 if(url.pathname==='/rest/v1/leads'&&request.method==='POST'){
  const data=JSON.parse(body),channel=data.channel;
  // check_lead refuses a lead whose CPF is already a client.
  if(data.cpf==='00000000000'){response.writeHead(409).end(JSON.stringify({code:'23505',message:'lead_client_exists',details:null,hint:null}));return;}
  const label=(field:string,value:string|null)=>options[field].find(option=>option.value===value)?.label;
  const type=options.matter_type.find(option=>option.value===data.matter_type_id)!;
  const row={id:uid(500+leads.length),channel,name:data.name,cpf:data.cpf,phone:data.phone,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z',
   city:data.city_id?label('city',data.city_id):data.city_name,unit:{id:data.unit_id,name:label('unit',data.unit_id)},
   matter_type:{id:type.value,name:type.label,area:{id:type.parent,name:label('practice_area',type.parent!)}},
   guide:data.guide_id?{id:data.guide_id,name:label('guide',data.guide_id)}:null,
   situation:{id:data.situation_id,name:label('situation',data.situation_id),sort_order:1},client_id:null,same_cpf_count:0};
  leads.push(row);response.writeHead(201).end(JSON.stringify({id:row.id}));return;
 }
 response.writeHead(404).end('{}');
}

let app:ElectronApplication,page:Page,server:Server,directory:string;
test.beforeEach(async()=>{
 profile=admin;leads=[];calls=[];
 directory=await mkdtemp(join(root,'.cache/commercial-ui-'));
 server=createServer((request,response)=>{void serve(request,response);});
 await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
 const address='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const environment:Record<string,string>={};
 for(const [key,value] of Object.entries(process.env))if(value!==undefined&&key!=='ELECTRON_RUN_AS_NODE'&&key!=='EDICT_DEV_SERVER_URL')environment[key]=value;
 app=await _electron.launch({args:[root],env:{...environment,EDICT_START_HIDDEN:'1',EDICT_USER_DATA_DIR:directory,SUPABASE_URL:address,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture'}});
 await app.evaluate(({},endpoint)=>{
  const nativeFetch=globalThis.fetch;
  globalThis.fetch=(input,init)=>{const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
   return nativeFetch(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',endpoint):input,init);};
 },address);
 page=await app.firstWindow();
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
 await page.emulateMedia({reducedMotion:'reduce'});
});
test.afterEach(async()=>{
 await app?.close();await new Promise<void>(done=>server.close(()=>done()));
 const target=resolve(directory);
 if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('commercial-ui-'))throw new Error('Unexpected fixture directory.');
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

test('admin opens both Commercial pages and registers a lead with digits-only CPF and phone',async()=>{
 await login();
 await page.getByRole('button',{name:'Comercial',exact:true}).click();
 const tabs=page.getByRole('navigation',{name:'Abas do Comercial'});
 await expect(tabs.getByRole('link')).toHaveText(['Comercial externo','Comercial online']);
 await expect(page.getByRole('table',{name:'Leads'})).toBeVisible();
 await expect(page.getByText('Nenhum lead cadastrado neste mês.')).toBeVisible();
 await page.getByRole('button',{name:'Novo lead',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Lead'});
 await dialog.getByLabel('Nome',{exact:true}).fill('Maria da Silva');
 await dialog.getByLabel('CPF',{exact:true}).fill('123.456.789-01');
 await expect(dialog.getByLabel('CPF',{exact:true})).toHaveValue('123.456.789-01');
 await dialog.getByLabel('Telefone',{exact:true}).fill('33 99999-8888');
 await expect(dialog.getByLabel('Telefone',{exact:true})).toHaveValue('(33) 99999-8888');
 await expect(page.getByRole('combobox',{name:'Tipo de processo',exact:true})).toBeDisabled();
 await choose('Área','Previdenciário');
 await choose('Tipo de processo','Auxílio por incapacidade temporária');
 await choose('Situação','Pendente');
 await choose('Cidade','Governador Valadares - MG');
 await dialog.getByLabel('Endereço (rua e número)',{exact:true}).fill('Rua Israel Pinheiro, 120');
 await dialog.getByLabel('Bairro',{exact:true}).fill('Centro');
 await expect(page.getByRole('combobox',{name:'Unidade',exact:true})).toHaveValue('Governador Valadares');
 await choose('Guia','Guia da região');
 await page.screenshot({path:join(root,'.cache/screenshots/commercial-lead-form.png')});
 await page.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.locator('.app-modal')).toHaveCount(0);
 const saved=calls.find(call=>call.path.startsWith('/rest/v1/leads?'))!;
 expect(saved.profile).toBe('customers');
 expect(saved.body).toMatchObject({channel:'external',name:'Maria da Silva',cpf:'12345678901',phone:'33999998888',
  address:'Rua Israel Pinheiro, 120',neighborhood:'Centro',city_id:uid(40),city_name:null,unit_id:unit.id,matter_type_id:uid(20),guide_id:uid(30),situation_id:uid(4),notes:null});
 const row=page.getByRole('table',{name:'Leads'}).locator('tbody tr:not(.skeleton-table-row)');
 await expect(row).toHaveCount(1);
 await page.screenshot({path:join(root,'.cache/screenshots/commercial-leads.png')});
 await expect(row).toContainText(['Maria da Silva']);
 // Growing and then shrinking the window must resize every column, never squeezing the last fluid one.
 for(const [width,height] of [[1900,1000],[1100,700],[1600,900],[1000,640]]){
  await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
  await expect.poll(async()=>page.locator('.data-viewport').evaluate(viewport=>{
   const table=viewport.querySelector('table')!,minimum=parseFloat(getComputedStyle(table).minWidth);
   const cells=[...table.querySelectorAll('tbody .data-row td')].map(cell=>cell.getBoundingClientRect().width);
   return Math.min(...cells)>=40&&table.getBoundingClientRect().width<=Math.max(viewport.clientWidth,minimum)+1;
  })).toBe(true);
 }await expect(row).toContainText('123.456.789-01');await expect(row).toContainText('Pendente');
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 const filterGroup=page.getByRole('group',{name:'Filtros da tabela'});
 const filterLabels=await filterGroup.locator('input').evaluateAll(items=>items.map(item=>item.getAttribute('placeholder')));
 expect(filterLabels).toEqual(['Nome ou CPF','Tipo de processo','Cidade','Unidade','Guia','Situação','Status','Mês','Ano']);
 // Untouched, the period is the current month; a typed search looks at every month.
 const today=new Date(Date.now()-3*3600000),month=today.toLocaleDateString('pt-BR',{month:'long',timeZone:'UTC'});
 await expect(filterGroup.getByRole('combobox',{name:'Mês'})).toHaveValue(new RegExp(`^${month}$`,'i'));await expect(filterGroup.getByRole('combobox',{name:'Ano'})).toHaveValue(String(today.getUTCFullYear()));
 expect(decodeURIComponent(calls.filter(call=>call.path.startsWith('/rest/v1/leads_overview')&&call.path.includes('channel=eq.')).at(-1)!.path)).toContain(`created_at=gte.${today.toISOString().slice(0,7)}-01T00:00:00-03:00`);
 // One typed field, as in Clientes: digits search the CPF (mask allowed), text searches the name.
 const lastList=()=>decodeURIComponent(calls.filter(call=>call.path.startsWith('/rest/v1/leads_overview')).at(-1)!.path);
 const search=filterGroup.getByRole('searchbox',{name:'Nome ou CPF'});
 await search.fill('123.456');await expect(filterGroup.getByRole('combobox',{name:'Mês'})).toHaveValue('Todos os meses');await search.press('Enter');
 await expect.poll(lastList).toContain('cpf.imatch."123456"');expect(lastList()).not.toContain('created_at=');
 await page.getByRole('button',{name:/^Filtros/}).click();await search.fill('maria');await search.press('Enter');
 await expect.poll(lastList).toContain('name.imatch."maria"');
 await page.getByRole('button',{name:/^Filtros/}).click();await filterGroup.getByRole('button',{name:'Limpar filtros',exact:true}).click();
 await page.keyboard.press('Escape');
 await tabs.getByRole('link',{name:'Comercial online'}).click();
 await expect(page.getByText('Nenhum lead cadastrado neste mês.')).toBeVisible();
 // Each tab lists only its channel; reading back a written row goes by id, without a channel.
 const channels=calls.filter(call=>call.path.startsWith('/rest/v1/leads_overview')).map(call=>new URL(call.path,'http://x').searchParams.get('channel')).filter(Boolean);
 expect([...new Set(channels)]).toEqual(['eq.external','eq.online']);
});

test('free-text place replaces the IBGE city and every person uses both Commercial pages',async()=>{
 profile={...admin,role:{id:uid(904),name:'Comercial online',code:'online'}};
 leads=[{id:uid(700),channel:'online',name:'João Souza',cpf:'98765432100',phone:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z',city:'Distrito de Baguari',
  unit:{id:unit.id,name:unit.name},matter_type:{id:uid(21),name:'Reclamação trabalhista',area:{id:uid(11),name:'Trabalhista'}},guide:null,situation:{id:uid(1),name:'Documentação completa',sort_order:1},client_id:null,same_cpf_count:0}];
 await login();
 await page.getByRole('button',{name:'Comercial',exact:true}).click();
 await expect(page.getByRole('navigation',{name:'Abas do Comercial'}).getByRole('link')).toHaveText(['Comercial externo','Comercial online']);
 await page.getByRole('link',{name:'Comercial online',exact:true}).click();
 await expect(page.getByRole('table',{name:'Leads'})).toContainText('Distrito de Baguari');
 await expect(page.getByRole('button',{name:'Editar João Souza'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Inativar João Souza'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Excluir João Souza'})).toBeVisible();
 await expect.poll(()=>page.locator('.data-viewport').evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(0);
 await expect(page.getByRole('columnheader',{name:'Status'})).toHaveCount(0);
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 // Nome ou CPF is one search box; the other six filters are option lists.
 await expect(page.getByRole('group',{name:'Filtros da tabela'}).getByRole('searchbox',{name:'Nome ou CPF'})).toBeVisible();
 await expect(page.getByRole('group',{name:'Filtros da tabela'}).getByRole('combobox')).toHaveCount(8);
 await expect(page.getByRole('combobox',{name:'Status',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Novo lead',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Lead'});
 // The same combobox searches IBGE cities and keeps unmatched text as a place without an IBGE record.
 const city=page.getByRole('combobox',{name:'Cidade',exact:true});
 await choose('Cidade','Governador Valadares - MG');
 await city.click();await city.fill('Distrito de Baguari');
 await expect(page.getByRole('option',{name:/Usar|IBGE/})).toHaveCount(0);
 await page.keyboard.press('Tab');
 await expect(city).toHaveValue('Distrito de Baguari');
 await city.click();await city.fill('Córrego Novo');
 await dialog.getByLabel('Nome',{exact:true}).click();
 await expect(city).toHaveValue('Córrego Novo');
 await dialog.getByLabel('Nome',{exact:true}).fill('Ana Lima');
 await dialog.getByLabel('CPF',{exact:true}).fill('11122233344');
 await choose('Área','Trabalhista');await choose('Tipo de processo','Reclamação trabalhista');await choose('Situação','Pendente');
 await page.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.locator('.app-modal')).toHaveCount(0);
 expect(calls.find(call=>call.path.startsWith('/rest/v1/leads?'))!.body).toMatchObject({channel:'online',city_id:null,city_name:'Córrego Novo',cpf:'11122233344'});
});

test('CPF repetido em outros leads mostra o "!" que filtra pelo CPF, e CPF de cliente é recusado',async()=>{
 const base={channel:'external',phone:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z',city:null,unit:{id:unit.id,name:unit.name},
  matter_type:{id:uid(21),name:'Reclamação trabalhista',area:{id:uid(11),name:'Trabalhista'}},guide:null,situation:{id:uid(4),name:'Pendente',sort_order:3},client_id:null};
 leads=[{...base,id:uid(701),name:'Rita Alves',cpf:'55566677788',same_cpf_count:2},{...base,id:uid(702),name:'Paulo Reis',cpf:'12312312312',same_cpf_count:0}];
 await login();
 await page.getByRole('button',{name:'Comercial',exact:true}).click();
 const table=page.getByRole('table',{name:'Leads'});
 await expect(table).toContainText('Rita Alves');
 const badges=table.getByRole('button',{name:/^CPF em mais/});
 await expect(badges).toHaveCount(1);
 await badges.hover();
 await expect(page.getByRole('tooltip')).toHaveText('CPF em mais 2 leads. Clique para ver todos.');
 await badges.click();
 await expect.poll(()=>decodeURIComponent(calls.filter(call=>call.path.startsWith('/rest/v1/leads_overview')).at(-1)!.path)).toContain('cpf.imatch."55566677788"');
 await page.getByRole('button',{name:'Novo lead',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Lead'});
 await dialog.getByLabel('Nome',{exact:true}).fill('Cliente Antigo');
 await dialog.getByLabel('CPF',{exact:true}).fill('000.000.000-00');
 await choose('Área','Trabalhista');await choose('Tipo de processo','Reclamação trabalhista');await choose('Situação','Pendente');
 await page.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(dialog).toContainText('Este CPF já é de um cliente: o cadastro completo está na página Clientes.');
});

test('o contexto da pessoa mostra demandas e padroniza as referências dos apontamentos',async()=>{
 const base={channel:'external',phone:null,status:'active',created_at:new Date().toISOString(),updated_at:'2026-12-05T12:00:00Z',city:null,unit:{id:unit.id,name:unit.name},
  matter_type:{id:uid(21),name:'Reclamação trabalhista',area:{id:uid(11),name:'Trabalhista'}},guide:null,situation:{id:uid(4),name:'Pendente',sort_order:3},client_id:null,same_cpf_count:0};
 leads=[{...base,id:uid(701),name:'Rita Alves',cpf:'55566677788'},{...base,id:uid(702),name:'Paulo Reis',cpf:'12312312312'}];
 await login();
 await page.getByRole('button',{name:'Comercial',exact:true}).click();
 const table=page.getByRole('table',{name:'Leads'});
 await expect(table).toContainText('Rita Alves');
 const before=await table.boundingBox();
 await page.getByRole('button',{name:'Contexto de Rita Alves'}).click();
 const panel=page.getByRole('complementary',{name:'Contexto de Rita Alves'});
 await expect(panel).toContainText('Rita Alves · 555.666.777-88');
 await expect(panel.locator('.context-event')).toHaveCount(5);
 expect(calls.some(call=>call.path.startsWith('/rest/v1/timeline')&&call.profile==='context')).toBe(true);
 // The table narrows beside the panel (scrolling inside itself if the window is narrow); the page never scrolls sideways.
 await expect.poll(async()=>(await table.boundingBox())!.width).toBeLessThan(before!.width+1);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
 await expect(panel.getByText('Pendências')).toBeVisible();
 await expect(panel.getByText('Extrato CNIS')).toBeVisible();
 await expect(panel.getByText('Vínculo de 2018 a 2020, PG. 1',{exact:true})).toBeVisible();
 await expect(panel.getByText('Sem vínculos após 2020, PG. 2',{exact:true})).toBeVisible();
 await expect(panel.getByText('Nome confere',{exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'Ver mais (1)'}).click();
 await expect(panel.getByText('CPF confere, PG. 1',{exact:true})).toBeVisible();
 await page.screenshot({path:join(root,'.cache/screenshots/commercial-context-light.png')});
 await page.getByRole('button',{name:'Alternar tema',exact:true}).click();
 await page.screenshot({path:join(root,'.cache/screenshots/commercial-context-dark.png')});
 await panel.getByRole('button',{name:'Geral'}).click();
 await expect(panel.locator('.context-event')).toHaveCount(1);
 await expect(panel).toContainText('Pediu para atualizar o telefone.');
 await panel.getByRole('button',{name:'Salário-maternidade'}).click();
 await expect(panel.locator('.context-event')).toHaveCount(4);
 await page.keyboard.press('Escape');
 // Closed: out of the accessibility tree and of the tab order.
 await expect(page.locator('.context-panel')).toHaveAttribute('aria-hidden','true');
 await expect(page.getByRole('complementary',{name:'Contexto de Rita Alves'})).toHaveCount(0);
 await page.getByRole('button',{name:'Contexto de Paulo Reis'}).click();
 await expect(page.getByRole('complementary',{name:'Contexto de Paulo Reis'})).toContainText('Ainda não há movimentações');
});

