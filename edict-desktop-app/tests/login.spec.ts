import {viewRead} from './view-fixture';
import type { PersonalProfile } from '../shared/personal-profile';
import {resetSophiaFixture,serveSophiaFixture,failDocumentUploadOnce,documentUploadCalls,holdNextDocumentUploadFixture,sophiaCalls,sophiaStatusCalls,sophiaProgressFixtures,holdNextDeletionFixture,holdNextMemoryReadFixture,memoryListCalls,sophiaHistoryCalls,sophiaHistoryDelivered,holdNextHistoryFixture,delaySophiaFixture,sophiaFixtures,failSophiaBatchOnce,failSophiaReplyOnce,suggestMemoryOnce,documentFixtures,folderFixtures,memoryFixtures,trainingFixtures,instructionFixtures} from './sophia-fixture';
import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { mkdir,readFile,stat } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import {holdMessagingReply,messagingCalls,resetMessagingFixture,serveMessagingFixture} from './messaging-fixture';

const appDirectory = resolve(fileURLToPath(new URL('../', import.meta.url)));
let server: Server;
let endpoint: string;
let electronApp: ElectronApplication;
let closed = false;
let launchEnvironment:Record<string,string>;
let page: Page;
let requests: { email?: string; password?: string }[];
let responseMode: 'success' | 'invalid' | 'unavailable';
let responseDelay = 0;
let profileMode: 'active' | 'denied' | 'unavailable' = 'active';
const profileCity = { value: '00000000-0000-4000-8000-000000000138', label: 'São Paulo - SP' };
const profileGenders = ['Masculino','Feminino','Outros'].map((label,index)=>({value:`00000000-0000-4000-8000-00000000014${index}`,label}));
const samplePersonalProfile: PersonalProfile = {
  name: 'Pessoa de Teste', gender_id: null, gender_label: null, personal_email: null, birth_date: '1996-03-05', phone: null, postal_code: null,
  address: null, address_number: null, address_complement: null, neighborhood: null, city_id: null, clothing_size: null, oab: null,
  cpf: '12345678901', corporate_email: 'colaborador@example.com', city_label: null, job_position: 'Analista',
  contract_type: 'CLT',
};
let personalProfile: PersonalProfile;
let personalWrites: Record<string, unknown>[];
let personalReadGate: Promise<void> | undefined;
let releasePersonalRead: (() => void) | undefined;
const testProfile = {
  id: 'test-profile', name: 'Pessoa de Teste',
  unit: { id: 'test-unit', name: 'Unidade de Teste' },
  sector: { id: 'test-sector', name: 'Setor de Teste' },
  role: { id: 'test-role', name: 'Administrador' },
  permissions: ['settings.manage'],
};
let profileRequests: { authorized: boolean; schema?: string; body: unknown }[] = [];
let secrets: { id: string; name: string; status: string; updated_at: string; integration_id?:string;integration_name?:string }[] = [];
let integrationRequests: { operation: string; schema?: string; body: Record<string,unknown> }[] = [];
/** The requests of the secrets, without the bell's background count of unread notices (every 30 s since 22/12/2026). */
const secretRequests=()=>integrationRequests.filter(request=>!(request.operation==='unread_count'&&request.schema==='notifications'));
let secretCounter = 0;
let integrationCounter=0,failBatch=false;
let failList=false, failOptions=false;
let holdList=false;
let releaseLists:(()=>void)[]=[];
const configuredPod={id:'10000000-0000-4000-8000-000000000901',pod_id:'configured-pod',name:'Leitura de documentos',
  automatic:false,start_time:'07:00:00',stop_time:'19:00:00',weekdays:[1,2,3,4,5],idle_minutes:30,status:'active',updated_at:'2026-12-11T12:00:00Z'};
const cloudPod=(id:string,name:string,status='EXITED')=>({id,name,status,gpu:'NVIDIA A40',gpuCount:1,costPerHour:0.59,startedAt:null,stopAt:null});
const runPodIntegrationId='10000000-0000-4000-8000-000000000911';
const newPod={...configuredPod,id:'10000000-0000-4000-8000-000000000912',pod_id:'createdpod',name:'Edict · Processamento de documentos'};
const communityPod={...configuredPod,id:'10000000-0000-4000-8000-000000000913',pod_id:'legacycommunity',name:'Pod Community antigo'};
let provisionRequests:unknown[]=[],podRegistrations:unknown[]=[];
let checkedCommunity=false;
let auditDetailFailures=false;
let auditReads:string[];


test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if(request.url?.startsWith('/v1/messaging/')){await serveMessagingFixture(request,response);return;}
    if(request.url?.startsWith('/v1/runpod/')) {
      const {pathname,searchParams}=new URL(request.url,'http://localhost');
      if(pathname==='/v1/runpod/catalog'){
        response.end(JSON.stringify([{gpuId:'NVIDIA A40',gpuName:'A40',vramGb:48,dataCenterId:'CA-MTL-1',stock:'LOW',pricePerHour:0.59}]));return;
      }
      if(pathname==='/v1/runpod/pods'&&request.method==='POST'){
        let body='';for await(const chunk of request)body+=chunk;
        provisionRequests.push(JSON.parse(body));
        response.writeHead(201).end(JSON.stringify(cloudPod(newPod.pod_id,'edict-documentos-fixture','PROVISIONING')));return;
      }
      if(pathname==='/v1/runpod/pods'){
        const result=searchParams.has('cursor')?{pods:[cloudPod('original-pod','edict-vlm')],nextCursor:null}
          :{pods:[cloudPod('configured-pod','edict-vlm-a40-se'),cloudPod('migrated-pod','edict-vlm-migration'),
            ...(podRegistrations.length?[cloudPod(newPod.pod_id,'edict-documentos-fixture','PROVISIONING')]:[])],nextCursor:'second-page'};
        response.end(JSON.stringify(result));return;
      }
      if(pathname===`/v1/runpod/pods/${configuredPod.id}/start`&&request.method==='POST'){
        response.end(JSON.stringify(cloudPod(configuredPod.id,configuredPod.name,'RUNNING')));return;
      }
      if(pathname===`/v1/runpod/pods/${communityPod.id}`){
        checkedCommunity=true;
        response.writeHead(404).end(JSON.stringify({error:'pod_not_found'}));return;
      }
      if(pathname==='/v1/runpod/billing'){
        response.end(JSON.stringify({balance:10,billingMode:'PREPAID',currency:'USD',today:1,month:2,monthGpu:1,monthDisk:1,from:'2026-12-01'}));return;
      }
      response.writeHead(404).end('{}');return;
    }
    if(request.url?.startsWith('/v1/sophia/')||request.url?.startsWith('/v1/documents')) {await serveSophiaFixture(request,response);return;}
    if (request.url?.startsWith('/auth/v1/token')) {
      let body = '';
      for await (const chunk of request) body += chunk;
      requests.push(JSON.parse(body));
      if (responseDelay) await new Promise(resolve => setTimeout(resolve, responseDelay));
      if (responseMode === 'invalid') {
        response.writeHead(400).end(JSON.stringify({ code: 'invalid_credentials', msg: 'Invalid login credentials' }));
      } else if (responseMode === 'unavailable') {
        response.destroy();
      } else {
        const payload = Buffer.from(JSON.stringify({ sub: 'test-account', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
        response.end(JSON.stringify({
          access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`, refresh_token: 'test-refresh-token',
          token_type: 'bearer', expires_in: 3600,
          user: { id: 'test-account', email: 'colaborador@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
        }));
      }
    } else if (request.url?.startsWith('/rest/v1/rpc/get_my_profile')) {
      let body = '';
      for await (const chunk of request) body += chunk;
      profileRequests.push({ authorized: Boolean(request.headers.authorization?.startsWith('Bearer eyJ')), schema: request.headers['content-profile'] as string | undefined, body: body ? JSON.parse(body) : {} });
      if (profileMode === 'unavailable') response.writeHead(503).end(JSON.stringify({ message: 'Profile unavailable' }));
      else response.end(JSON.stringify(profileMode === 'denied' ? null : { ...testProfile, name: personalProfile.name }));
    } else if (request.url?.startsWith('/rest/v1/my_personal_profile')) {
      const query = new URL(request.url, 'http://localhost').searchParams;
      if (query.get('id') !== 'eq.' + testProfile.id) { response.writeHead(403).end('{}'); return; }
      if (request.method === 'PATCH') {
        let body = ''; for await (const chunk of request) body += chunk;
        const changes = JSON.parse(body);
        personalWrites.push(changes);
        personalProfile = { ...personalProfile, ...changes };
        if ('city_id' in changes) personalProfile.city_label = changes.city_id === profileCity.value ? profileCity.label : null;
        if ('gender_id' in changes) personalProfile.gender_label = profileGenders.find(option=>option.value===changes.gender_id)?.label??null;
      } else if (personalReadGate) await personalReadGate;
      response.end(JSON.stringify([personalProfile]));
    } else if (request.url?.startsWith('/rest/v1/user_filter_options') && new URL(request.url, 'http://localhost').searchParams.get('field') === 'eq.city') {
      response.end(JSON.stringify([profileCity]));
    } else if (request.url?.startsWith('/rest/v1/user_filter_options') && new URL(request.url, 'http://localhost').searchParams.get('field') === 'eq.gender') {
      response.end(JSON.stringify(profileGenders));
    } else if(request.url?.startsWith('/rest/v1/pods_overview')) {
      const query=new URL(request.url,'http://localhost').searchParams;
      response.end(JSON.stringify(query.has('id')?newPod:[configuredPod,communityPod,...(podRegistrations.length?[newPod]:[])]));
    } else if(request.url?.startsWith('/rest/v1/secrets_overview?')&&new URL(request.url,'http://localhost').searchParams.get('name')==='eq.RUNPOD_API_KEY') {
      response.end(JSON.stringify({integration_id:runPodIntegrationId}));
    } else if(request.url?.startsWith('/rest/v1/pods?')&&request.method==='POST') {
      let body='';for await(const chunk of request)body+=chunk;
      podRegistrations.push(JSON.parse(body));response.writeHead(201).end(JSON.stringify({id:newPod.id}));
    } else if(auditDetailFailures&&request.url==='/rest/v1/rpc/event_counts') {
      auditReads.push('event_counts');
      let body='';for await(const chunk of request)body+=chunk;
      response.end(JSON.stringify([{bucket:JSON.parse(body).p_from.slice(0,10),total:9,failed:0}]));
    } else if(auditDetailFailures&&request.url==='/rest/v1/rpc/summary') {
      auditReads.push('summary');
      response.end(JSON.stringify({open_issues:1,occurrences:9,issues_in_period:2,people:3}));
    } else if(auditDetailFailures&&request.url?.startsWith('/rest/v1/events_overview?')) {
      auditReads.push('events');
      response.end(JSON.stringify([{id:'10000000-0000-4000-8000-000000000001',occurred_at:new Date().toISOString(),
        event_type:'customers.client_created',action:'created',source:'customers.clients',record_id:'10000000-0000-4000-8000-000000000002',
        notes:'insert',actor:null,record_label:'Registro de teste'}]));
    } else if(auditDetailFailures&&request.url?.startsWith('/rest/v1/issues_overview?')) {
      auditReads.push('issues');
      const now=new Date().toISOString();
      response.end(JSON.stringify([{id:'10000000-0000-4000-8000-000000000003',origin:'client',client:'desktop',place:'Teste',
        code:'fixture_error',state:'open',occurrences:1,first_seen_at:now,last_seen_at:now,updated_at:now,resolved_at:null,resolved_by:null}]));
    } else if(auditDetailFailures&&/^\/rest\/v1\/(event_snapshots|occurrences)_overview\?/.test(request.url??'')) {
      response.writeHead(403).end(JSON.stringify({code:'42501'}));
    } else if(request.method==='GET'&&/^\/rest\/v1\/(leads|clients|cases|events)_overview\?/.test(request.url??'')) {
      response.end('[]');
    } else if(request.url?.startsWith('/rest/v1/user_overview')) {viewRead(request);response.end('[]');
    } else if (request.url?.startsWith('/rest/v1/')) {
      let body=''; for await (const chunk of request) body+=chunk;
      const direct=viewRead(request);const args=direct?.args??JSON.parse(body||'{}');
      const operation=direct?.operation??request.url!.split('/').at(-1)!;
      if(!direct&&['list_secrets','secret_filter_options'].includes(operation))throw Error('Read RPC must not be requested');
      integrationRequests.push({operation,schema:(request.headers['accept-profile']??request.headers['content-profile']) as string|undefined,body:args});
      if (operation==='list_secrets') {
        if(failList) { failList=false; response.writeHead(503).end(JSON.stringify({code:'503'}));return; }
        const rows=secrets.filter(row=>(!args.p_after||row.id>args.p_after)&&(!args.p_name_set||row.name===args.p_name)&&(!args.p_search||row.name.toLowerCase().includes(String(args.p_search).toLowerCase()))&&(!args.p_status_set||row.status===args.p_status)&&(!args.p_integration_set||(row.integration_id??null)===args.p_integration)).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,100);
        if(holdList)await new Promise<void>(resolve=>releaseLists.push(resolve));
        response.end(JSON.stringify(rows.map(row=>({...row,value:'UNEXPECTED-RESPONSE-MUST-BE-FILTERED'}))));return;
      }
      if (operation==='secret_filter_options') {
        if(failOptions) { failOptions=false;response.writeHead(503).end(JSON.stringify({code:'503'}));return; }
        const search=String(args.p_search).toLowerCase();
        const options=args.p_field==='integration'?[...new Map(secrets.filter(row=>row.integration_id).map(row=>[row.integration_id!,{value:row.integration_id!,label:row.integration_name!}])).values()].sort((a,b)=>a.label.localeCompare(b.label)||a.value.localeCompare(b.value)).filter(option=>option.label.toLowerCase().includes(search)).slice(args.p_offset,args.p_offset+20):[...new Set(secrets.map(row=>args.p_field==='name'?row.name:row.status))].sort().map(value=>({value,label:args.p_field==='status'?(value==='active'?'Ativa':'Inativa'):value})).filter(option=>option.label.toLowerCase().includes(search)||option.value.toLowerCase().includes(search)).slice(args.p_offset,args.p_offset+20);
        if(search==='serviço 0') await new Promise(resolve=>setTimeout(resolve,600));
        response.end(JSON.stringify(options));return;
      }
      if(operation==='create_secret_batch') {
        if(failBatch){response.writeHead(503).end(JSON.stringify({code:'503'}));return;}
        const id=`10000000-0000-4000-8000-${String(++integrationCounter).padStart(12,'0')}`;
        const created=args.p_secrets.map((item:{name:string;value:string})=>({id:`00000000-0000-4000-8000-${String(++secretCounter).padStart(12,'0')}`,name:item.name,status:'active',updated_at:new Date().toISOString(),integration_id:id,integration_name:args.p_name}));
        secrets.unshift(...created);response.end(JSON.stringify({id,name:args.p_name,secrets:created.map((row:unknown)=>({...row as object,value:'UNEXPECTED-BATCH-VALUE-MUST-BE-FILTERED'}))}));return;
      }
      if (operation==='create_secret') {
        const row={id:`00000000-0000-4000-8000-${String(++secretCounter).padStart(12,'0')}`,name:args.p_name,status:'active',updated_at:new Date().toISOString()};
        secrets.unshift(row); response.end(JSON.stringify(row)); return;
      }
      const index=secrets.findIndex(row=>row.id===args.p_id);
      if (index<0) { response.writeHead(404).end(JSON.stringify({code:'P0002'})); return; }
      if (operation==='delete_secret') { secrets.splice(index,1); response.end('null'); return; }
      if (operation==='update_secret') secrets[index]={...secrets[index],name:args.p_name,updated_at:new Date().toISOString()};
      else if (operation==='set_secret_status') secrets[index]={...secrets[index],status:args.p_status,updated_at:new Date().toISOString()};
      else { response.writeHead(404).end('{}'); return; }
      const {id,name,status,updated_at}=secrets[index];
      response.end(JSON.stringify({id,name,status,updated_at}));
    } else if (request.url?.startsWith('/auth/v1/logout')) response.writeHead(204).end();
    else response.writeHead(404).end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.beforeEach(async ({}, testInfo) => {
  auditDetailFailures=false;
  auditReads=[];
  closed = false;
  resetSophiaFixture();
  resetMessagingFixture();
  requests = [];
  responseMode = 'success';
  responseDelay = 0;
  personalReadGate = undefined;
  releasePersonalRead = undefined;
  profileMode = 'active'; profileRequests = []; personalProfile = { ...samplePersonalProfile }; personalWrites = []; secrets=[]; integrationRequests=[]; secretCounter=0;integrationCounter=0;failBatch=false;failList=false;failOptions=false;holdList=false;releaseLists=[];
  provisionRequests=[];podRegistrations=[];checkedCommunity=false;
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined && name !== 'ELECTRON_RUN_AS_NODE') environment[name] = value;
  launchEnvironment={
    ...environment,SUPABASE_URL:endpoint,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_test',EDICT_START_HIDDEN:'1',
    EDICT_USER_DATA_DIR:join(appDirectory,'.cache/test-profiles',`test-${process.pid}-${testInfo.testId.replace(/[^a-zA-Z0-9]/g,'').slice(-30)}`),
  };
  electronApp=await _electron.launch({args:[appDirectory],env:launchEnvironment});
  await electronApp.evaluate(({},address)=>{
    const nativeFetch=globalThis.fetch;
    globalThis.fetch=(input,init)=>{
      const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
      return nativeFetch(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',address):input,init);
    };
  },endpoint);
  page = await electronApp.firstWindow();
  // Exercise real audio synthesis without playing test sounds in the office.
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
});

test.afterEach(async () => {holdList=false;for(const release of releaseLists)release();releasePersonalRead?.();if (!closed) await electronApp?.close(); });
test.afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });

test('WorkspacePage alinha as margens em todas as páginas de trabalho',async()=>{
  test.setTimeout(60_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(page.getByRole('main',{name:'Acesso ao Edict'})).toHaveClass(/\bworkspace-stage\b/);
  await enterSophia();
  await expect(page.getByRole('main',{name:'Início',exact:true})).toHaveClass(/\bworkspace-stage\b/);
  const routes=[['Conversas','#/conversas'],['Clientes','#/clientes'],['Comercial','#/comercial'],
    ['Processos','#/processos'],['Meu perfil','#/perfil'],['Configurações','#/configuracoes/usuarios'],
    ['Auditoria','#/auditoria'],['Integrações','#/integracoes/runpod'],['Memórias','#/inicio/memorias']] as const;

  for(const [width,height] of [[1364,740],[540,660]] as const){
    await page.setViewportSize({width,height});
    let baseline:{left:number;right:number}|undefined;
    for(const [name,hash] of routes){
      await page.evaluate(next=>{location.hash=next;},hash);
      const workspace=page.locator(`.workspace-stage.workspace-page[aria-label="${name}"]:visible`);
      await expect(workspace).toHaveCount(1);
      await expect(workspace.getByRole('heading',{name,level:1,exact:true})).toBeVisible();
      await expect(workspace.locator('.workspace-page-body')).toHaveCount(1);
      await expect(workspace).toHaveCSS('overflow-y',name==='Auditoria'||name==='Integrações'?'auto':'hidden');
      const margins=await workspace.evaluate(element=>{
        const {left,right}=element.querySelector('.workspace-page-content')!.getBoundingClientRect();
        return {left,right:innerWidth-right};
      });
      baseline??=margins;
      expect(margins.left,`${name}, margem esquerda em ${width}px`).toBeCloseTo(baseline.left,0);
      expect(margins.right,`${name}, margem direita em ${width}px`).toBeCloseTo(baseline.right,0);
    }
  }
});

test('Conversas pagina a lista e o histórico, identifica o contato e inicia conversa',async()=>{
  test.setTimeout(60_000);
  await page.setViewportSize({width:1364,height:740});
  await page.emulateMedia({reducedMotion:'reduce'});
  await enterSophia();
  await page.getByRole('button',{name:'Comercial',exact:true}).click();
  const commercialAction=page.getByRole('button',{name:'Novo lead',exact:true});
  await expect(commercialAction).toBeVisible();
  const commercialTabs=await page.getByRole('navigation',{name:'Abas do Comercial'}).boundingBox();
  const commercialButton=await commercialAction.boundingBox();
  expect(commercialTabs).not.toBeNull();
  expect(commercialButton).not.toBeNull();
  const releaseViews=holdMessagingReply('views');
  try{
    await page.getByRole('button',{name:'Conversas',exact:true}).click();
    await expect(page.getByRole('status',{name:'Carregando abas'})).toBeVisible();
    const skeletons=page.getByRole('main',{name:'Conversas'}).locator('.skeleton');
    expect(await skeletons.evaluateAll(elements=>elements.length>0&&elements.every(element=>getComputedStyle(element).borderWidth==='0px'))).toBe(true);
    await page.screenshot({path:join(appDirectory,'.cache/screenshots/conversas-carregando.png')});
  }finally{releaseViews();}
  const tabs=page.getByRole('navigation',{name:'Áreas de conversas'});
  await expect(tabs.getByRole('link',{name:/Atendimento/})).toContainText('101');
  const simulationButton=page.getByRole('button',{name:'Nova conversa'});
  const pageContent=page.getByRole('main',{name:'Conversas',exact:true}).locator('.workspace-page-content');
  const {width:closedWidth,available}=await pageContent.evaluate(element=>{
    const workspace=element.parentElement!;
    const style=getComputedStyle(workspace);
    return {width:element.getBoundingClientRect().width,
      available:workspace.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)};
  });
  expect(closedWidth).toBeCloseTo(available,0);
  const conversationTabs=await tabs.boundingBox();
  const conversationButton=await simulationButton.boundingBox();
  expect(conversationTabs).not.toBeNull();
  expect(conversationButton).not.toBeNull();
  expect(conversationButton!.y-conversationTabs!.y-conversationTabs!.height)
    .toBeCloseTo(commercialButton!.y-commercialTabs!.y-commercialTabs!.height,0);
  const list=page.getByRole('region',{name:'Lista de conversas'});
  await expect(list.getByRole('button')).toHaveCount(100);
  await expect(list.getByRole('button',{name:/Carlos Almeida/})).toHaveCSS('border-top-width','0px');
  await expect(list.getByRole('button',{name:/Carlos Almeida/})).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await list.evaluate(element=>{element.scrollTop=element.scrollHeight;});
  await expect(list.getByRole('button')).toHaveCount(101);
  await list.evaluate(element=>{element.scrollTop=0;});
  const releaseHistory=holdMessagingReply('messages');
  try{
    await list.getByRole('button',{name:/Marina Costa/}).click();
    const loadingHistory=page.getByRole('status',{name:'Carregando mensagens',exact:true});
    await expect(loadingHistory).toBeVisible();
    await expect(loadingHistory.locator('.skeleton').first()).toHaveCSS('border-width','0px');
  }finally{releaseHistory();}
  const history=page.getByRole('region',{name:'Histórico de mensagens'});
  const entries=history.getByRole('article');
  await expect(entries).toHaveCount(20);
  await expect(entries.last()).toContainText('Se surgir alguma dúvida até quarta');
  await expect(entries.first().locator('footer')).toHaveClass('sr-only');
  await expect(entries.last().locator('footer')).toHaveClass('messaging-message-meta');
  // Número fora dos contatos: a faixa oferece o cadastro, e a lista não mostra mais a contagem de mensagens.
  await expect(page.getByRole('status').filter({hasText:'Este número não está nos seus contatos.'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Adicionar contato'})).toBeVisible();
  await expect(list.locator('.messaging-row-count')).toHaveCount(0);
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/conversas.png')});
  const contextToggle=page.getByRole('button',{name:/^(Mostrar contexto|Recolher painel de contexto)$/});
  const contextPanel=page.getByRole('complementary',{name:'Contexto da conversa'});
  await expect(contextPanel).toHaveCount(0);
  expect(messagingCalls.some(call=>call.path.endsWith('/context'))).toBe(false);
  const contextSide=page.locator('.messaging-context');
  const contextSplit=page.locator('.messaging-thread-body');
  const contextWidth=()=>contextSide.evaluate(element=>element.getBoundingClientRect().width);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(contextSplit).toHaveCSS('transition-duration','0.28s, 0.28s');
  await expect.poll(contextWidth).toBe(0);
  await contextToggle.click();
  await expect(contextToggle).toHaveAttribute('aria-expanded','true');
  await expect.poll(contextWidth).toBeGreaterThan(270);
  await expect.poll(()=>pageContent.evaluate(element=>element.getBoundingClientRect().width)).toBe(closedWidth);
  await expect(contextPanel.getByText('Última mensagem recebida',{exact:true})).toHaveCount(0);
  await expect(contextPanel.getByText('Laudo recebido e aguardando leitura.',{exact:true})).toBeVisible();
  await expect(contextPanel.getByRole('button',{name:'Analisar contexto'})).toBeVisible();
  expect(messagingCalls.some(call=>call.path.endsWith('/briefing'))).toBe(false);
  await contextPanel.getByRole('button',{name:'Analisar contexto'}).click();
  await expect(contextPanel.getByText('O laudo médico foi recebido e está aguardando leitura.')).toBeVisible();
  await expect(contextPanel.getByText('O processo de benefício por incapacidade está aguardando perícia.')).toBeVisible();
  await expect(contextPanel.getByText('Retorno sobre a perícia · ',{exact:false})).toBeVisible();
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(contextSplit).toHaveCSS('transition-duration','0s');
  const themeToggle=page.getByRole('button',{name:'Alternar tema'});
  for(const theme of ['dark-blue','light']){
    await themeToggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  }
  const selectedConversation=list.getByRole('button',{name:/Marina Costa/});
  await expect(selectedConversation).toHaveCSS('background-color','rgb(230, 230, 230)');
  await expect(selectedConversation).toHaveCSS('box-shadow','none');
  await expect(page.getByText('Simulação',{exact:true})).toHaveCSS('background-color','rgb(239, 239, 239)');
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/conversas-light.png')});
  await expect(contextToggle).toHaveText('');
  await expect(contextToggle).toHaveCSS('border-top-width','0px');
  await expect(simulationButton).toHaveCSS('background-color','rgb(37, 99, 235)');
  await expect(simulationButton).toHaveCSS('height','32px');
  await expect(simulationButton).toHaveText('');
  await expect(tabs).toHaveCSS('border-bottom-width','1px');
  await expect(page.locator('.messaging-thread-header')).toHaveCSS('border-bottom-width','0px');
  await expect(page.locator('.messaging-inbox')).toHaveCSS('border-right-width','0px');
  await contextPanel.locator('summary').filter({hasText:'Movimentações e demandas'}).click();
  await expect(contextPanel.getByText('Pendências: Conferir os laudos na próxima conversa.',{exact:true})).toBeVisible();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(contextSplit).toHaveCSS('transition-duration','0.28s, 0.28s');
  await contextPanel.getByRole('button',{name:'Fechar painel de contexto'}).click();
  await expect(contextPanel).toBeHidden();
  await expect(contextToggle).toBeFocused();
  await expect.poll(contextWidth).toBe(0);
  await expect.poll(()=>pageContent.evaluate(element=>element.getBoundingClientRect().width)).toBe(closedWidth);
  await history.evaluate(element=>{element.scrollTop=element.scrollHeight;});
  await page.getByRole('searchbox',{name:'Buscar pelo nome'}).fill('Marina Costa');
  await expect(list.getByRole('button')).toHaveCount(1);
  await expect.poll(()=>history.evaluate(element=>Math.abs(element.scrollHeight-element.clientHeight-element.scrollTop))).toBeLessThanOrEqual(1);
  const before=await entries.first().evaluate(element=>element.getBoundingClientRect().top);
  const scrolled=await history.evaluate(element=>{const amount=element.scrollTop;element.scrollTop=0;return amount;});
  await expect(entries).toHaveCount(40);
  await expect.poll(()=>history.getByText('Mensagem de teste 26',{exact:true}).evaluate(element=>element.closest('article')!.getBoundingClientRect().top)).toBeCloseTo(before+scrolled,0);
  await history.evaluate(element=>{element.scrollTop=0;});
  await expect(entries).toHaveCount(45);
  await expect(entries.first()).toContainText('Mensagem de teste 1');
  await tabs.getByRole('link',{name:/Comercial/}).click();
  await page.getByRole('button',{name:'Nova conversa'}).click();
  const dialog=page.getByRole('dialog',{name:'Nova conversa'});
  await dialog.getByRole('combobox',{name:'Contato (nome, CPF ou telefone)',exact:true}).click();
  await page.getByRole('option',{name:'Rafaela Mendes · 123.456.789-01 · (33) 99999-0000 · Cliente',exact:true}).click();
  await expect(dialog.getByText('Para Rafaela Mendes · (33) 99999-0000 · Comercial')).toBeVisible();
  await dialog.getByRole('textbox',{name:'Mensagem',exact:true}).fill('Olá, aqui é do escritório.');
  await dialog.getByRole('button',{name:'Enviar',exact:true}).click();
  await expect(page.locator('dialog.app-modal[open]')).toHaveCount(0);
  await expect(history.getByText('Olá, aqui é do escritório.')).toBeVisible();
  await expect(page.locator('.messaging-thread-title')).toContainText('Rafaela Mendes');
  await expect(page.locator('.messaging-thread-title')).toContainText('Cliente');
  await expect(page.locator('.messaging-thread-title')).toContainText('(33) 99999-0000');
  const composer=page.getByRole('textbox',{name:'Mensagem',exact:true});
  await composer.fill('Olá, como posso ajudar?');
  await expect(composer).toHaveValue('Olá, como posso ajudar?');
  await expect(page.getByRole('button',{name:'Enviar mensagem simulada'})).toBeEnabled();
  await composer.press('Enter');
  await expect.poll(()=>messagingCalls.some(call=>call.method==='POST'&&call.path.endsWith('/messages'))).toBe(true);
  await expect(history.getByText('Entrega simulada',{exact:true})).toBeVisible();
  await expect(tabs.getByRole('link',{name:/Comercial/})).toContainText('1');
  await expect(list.getByRole('button',{name:/Rafaela Mendes/})).toContainText('Olá, como posso ajudar?');
  await expect(page.getByRole('button',{name:'Voltar à lista de conversas'})).toBeHidden();
  await page.setViewportSize({width:700,height:660});
  await expect(simulationButton).toHaveCSS('height','32px');
  await expect(list).toBeHidden();
  await contextToggle.click();
  await expect(contextPanel.getByRole('heading',{name:'Cadastro de cliente'})).toBeVisible();
  await expect(contextPanel.getByText('123.456.789-01',{exact:true})).toBeVisible();
  await expect(contextPanel.getByText('Nenhum documento vinculado ao cadastro.',{exact:true})).toBeVisible();
  await expect(contextPanel.getByRole('button',{name:'Analisar contexto'})).toBeVisible();
  await contextToggle.press('Escape');
  await expect(contextPanel).toBeHidden();
  await page.getByRole('button',{name:'Voltar à lista de conversas'}).click();
  await expect(list).toBeVisible();
  expect(messagingCalls.some(call=>call.query.includes('after=next'))).toBe(true);
  expect(messagingCalls.filter(call=>call.query.startsWith('?before')).map(call=>call.query)).toEqual(['?before=25','?before=5']);
  expect(messagingCalls.every(call=>call.authenticated)).toBe(true);
});

test('Integrações mostra o pod migrado e preserva o controle do pod cadastrado', async()=>{
  await enterSophia();
  await page.evaluate(()=>{location.hash='#/integracoes/runpod';});
  const migrated=page.getByRole('row').filter({hasText:'edict-vlm-migration'});
  await expect(migrated.getByText('Sem configuração ativa')).toBeVisible();
  await expect(migrated.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('row').filter({has:page.getByText('edict-vlm',{exact:true})})).toBeVisible();
  const configured=page.getByRole('row').filter({hasText:'Leitura de documentos'});
  await expect.poll(()=>checkedCommunity).toBe(true);
  await expect(page.getByRole('row').filter({hasText:communityPod.name})).toHaveCount(0);
  await configured.getByRole('button',{name:'Ligar Leitura de documentos'}).click();
  await expect(configured.getByText('Ligado',{exact:true})).toBeVisible();
});

test('Integrações confirma o preço da oferta e cadastra o novo pod pela sessão',async()=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>localStorage.setItem('edict.theme','light'));await page.reload();
  await enterSophia();
  await page.evaluate(()=>{location.hash='#/integracoes/runpod';});
  const add=page.getByRole('button',{name:'Novo pod de documentos'});
  await expect(add).toHaveCSS('background-color','rgb(37, 99, 235)');
  await add.click();
  const dialog=page.getByRole('dialog',{name:'Novo pod de documentos'});
  await expect(dialog).toHaveAttribute('data-size','field');
  await expect(dialog.getByRole('button',{name:'Criar e ligar'})).toBeDisabled();
  await dialog.getByRole('combobox',{name:'GPU e local'}).click();
  await dialog.getByRole('option',{name:/0,59.*A40.*CA-MTL-1.*estoque baixo/}).click();
  await expect(dialog.getByText(/Secure Cloud.*além do armazenamento/)).toBeVisible();
  await expect(dialog.getByRole('button',{name:'Atualizar ofertas'})).toBeVisible();
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/runpod-novo-pod-light.png')});
  expect(provisionRequests).toHaveLength(0);
  await dialog.getByRole('button',{name:'Criar e ligar'}).click();
  await expect(page.getByRole('row').filter({hasText:newPod.name})).toContainText('Preparando');
  expect(provisionRequests).toEqual([{requestId:expect.any(String),gpuId:'NVIDIA A40',dataCenterId:'CA-MTL-1',maxPricePerHour:0.59}]);
  expect(podRegistrations).toEqual([{pod_id:newPod.pod_id,integration_id:runPodIntegrationId,name:newPod.name}]);
});

test('valida os campos, permite conferir a senha e exibe ajuda acessível', async () => {
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Informe um e-mail válido.')).toBeVisible();
  await expect(page.getByLabel('E-mail corporativo')).toBeFocused();
  expect(requests).toHaveLength(0);
  await page.getByLabel('Senha', { exact: true }).fill('minha senha de teste');
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar senha' }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Solicitar redefinição de senha' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('a prévia de privacidade pode ser lida antes do login e pelo perfil', async () => {
  const loginPrivacy = page.getByRole('button', { name: 'Privacidade e LGPD', exact: true });
  const notice = page.getByRole('dialog', { name: 'Privacidade e LGPD', exact: true });
  const email = page.getByLabel('E-mail corporativo');
  await email.fill('colaborador@example.com');
  await loginPrivacy.click();
  await expect(notice.getByText('O escritório que usa o Edict é o controlador dos dados. A identificação completa e o canal de contato serão informados na versão oficial deste aviso.', { exact: true })).toBeVisible();
  await expect(notice.getByRole('heading', { name: 'Leads, clientes e processos' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notice).toHaveCount(0);
  await expect(loginPrivacy).toBeFocused();
  await expect(email).toHaveValue('colaborador@example.com');
  expect(requests).toHaveLength(0);

  await page.getByLabel('Senha', { exact: true }).fill('senha apenas para o teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await dismissVoicePrompt();
  const profile = page.getByRole('button', { name: 'Meu perfil', exact: true });
  await profile.click();
  const profilePage = page.getByRole('main', { name: 'Meu perfil', exact: true });
  await expect(profilePage.getByRole('link', { name: 'Meus dados' })).toHaveAttribute('aria-current', 'page');
  await profilePage.getByRole('link', { name: 'Privacidade e LGPD' }).click();
  await expect(profilePage.getByRole('heading', { name: 'Seus direitos', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/perfil\/privacidade$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test('Meu perfil lê e salva somente os dados pessoais da sessão', async ({}, testInfo) => {
  test.setTimeout(60_000);
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterSophia();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1120, 660));
  personalReadGate = new Promise(resolve => { releasePersonalRead = resolve; });
  await page.getByRole('button', { name: 'Meu perfil', exact: true }).click();
  const profile = page.getByRole('main', { name: 'Meu perfil', exact: true });
  await expect(profile.getByRole('status', { name: 'Carregando dados do perfil' })).toBeVisible();
  releasePersonalRead?.();
  const name = profile.getByLabel('Nome', { exact: true });
  const gender = profile.getByRole('combobox', { name: 'Gênero' });
  const birth = profile.getByRole('combobox', { name: 'Data de nascimento' });
  const save = profile.getByRole('button', { name: 'Salvar alterações' });
  await expect(name).toHaveValue('Pessoa de Teste');
  await expect(birth).toHaveValue('05/03/1996');
  const work = profile.getByRole('group', { name: 'Vínculo profissional' });
  await expect(work.getByRole('textbox', { name: 'Setor', exact: true })).toHaveValue('Setor de Teste');
  await expect(work.getByRole('textbox', { name: 'Cargo', exact: true })).toHaveValue('Analista');
  await expect(work.getByRole('textbox', { name: 'E-mail corporativo', exact: true })).toHaveValue('colaborador@example.com');
  await expect(work.getByText(/Líder de setor|Gestor de unidade/)).toHaveCount(0);
  await expect(work.getByRole('textbox')).toHaveCount(6);
  await expect(work.locator('input[readonly]')).toHaveCount(6);
  const cpf = profile.getByRole('textbox', { name: 'CPF', exact: true });
  await expect(cpf).toHaveValue('123.456.789-01');
  await expect(cpf).not.toBeEditable();
  await expect(save).toBeDisabled();
  const saveBox = (await save.boundingBox())!;
  expect(saveBox.width).toBe(saveBox.height);
  const address = profile.getByRole('group', { name: 'Endereço' });
  const personal = profile.getByRole('group', { name: 'Dados pessoais' });
  await expect.poll(async () => {
    const first = await personal.boundingBox(), second = await address.boundingBox();
    return first && second && second.x > first.x && Math.abs(second.y - first.y) < 1;
  }).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('perfil-dark-gray.png') });
  await birth.fill('31/02/1996');
  await save.click();
  await expect(page.locator('.toaster').getByRole('alert')).toContainText('Data de nascimento: informe uma data válida');
  expect(personalWrites).toHaveLength(0);
  await name.fill('Pessoa Atualizada');
  await gender.click();
  const genderOptions = page.getByRole('listbox', { name: 'Opções de Gênero' });
  for (const option of ['Masculino', 'Feminino', 'Outros']) {
    await expect(genderOptions.getByRole('option', { name: option, exact: true })).toBeVisible();
  }
  await genderOptions.getByRole('option', { name: 'Outros' }).click();
  await profile.getByLabel('E-mail pessoal').fill('pessoa@example.com');
  // Pasted in another format, typed without zeros, and finally chosen by typing.
  const paste = (text: string) => birth.evaluate((element, value) => {
    const data = new DataTransfer(); data.setData('text', value);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  await paste('1990-12-31'); await expect(birth).toHaveValue('31/12/1990');
  await paste(' 7 de março de 1988 '); await expect(birth).toHaveValue('07/03/1988');
  await birth.fill(''); await birth.pressSequentially('5/3/1996'); await expect(birth).toHaveValue('05/03/1996');
  await page.screenshot({ path: testInfo.outputPath('perfil-calendario.png') });
  await birth.fill('29/02/1996'); await page.keyboard.press('Escape');
  await profile.getByLabel('Celular').fill('11999990000');
  await profile.getByLabel('Tamanho de roupa').fill('M');
  const oab = profile.getByLabel('OAB', { exact: true });
  await oab.fill('123.456');
  await save.click();
  await expect(page.locator('.toaster').getByRole('alert').last()).toContainText('OAB com a UF');
  expect(personalWrites).toHaveLength(0);
  await oab.fill('oab/mg 123.456');
  await profile.getByLabel('CEP', { exact: true }).fill('01001000');
  await profile.getByLabel('Logradouro').fill('Praça da Sé');
  await profile.getByRole('combobox', { name: 'Cidade e UF' }).fill('São Paulo');
  await page.getByRole('listbox', { name: 'Opções de Cidade e UF' }).getByRole('option', { name: 'São Paulo - SP' }).click();
  const heading = profile.getByRole('heading', { name: 'Meu perfil', exact: true });
  const privacyTab = profile.getByRole('link', { name: 'Privacidade e LGPD' });
  const [dataHeading, dataTab] = await Promise.all([heading.boundingBox(), privacyTab.boundingBox()]);
  await privacyTab.click();
  await expect(save).toHaveCount(0);
  expect(await heading.boundingBox()).toEqual(dataHeading);
  expect(await privacyTab.boundingBox()).toEqual(dataTab);
  await profile.getByRole('link', { name: 'Meus dados' }).click();
  await expect(name).toHaveValue('Pessoa Atualizada');
  await save.click();
  await expect(page.getByText('Perfil atualizado.', { exact: true })).toBeVisible();
  expect(personalWrites).toEqual([{
    name: 'Pessoa Atualizada', gender_id: profileGenders[2].value, personal_email: 'pessoa@example.com', birth_date: '1996-02-29',
    phone: '11999990000', postal_code: '01001000', address: 'Praça da Sé', city_id: profileCity.value, clothing_size: 'M', oab: 'MG123456',
  }]);
  const rejected = await page.evaluate(() => window.edict!.auth.savePersonalProfile({ id: 'outro' } as never));
  expect(rejected).toEqual({ ok: false, code: 'validation' });
  await page.getByRole('button', { name: 'Início', exact: true }).click();
  await page.getByRole('button', { name: 'Meu perfil', exact: true }).click();
  await expect(name).toHaveValue('Pessoa Atualizada');
  await expect(birth).toHaveValue('29/02/1996');
  await expect(gender).toHaveValue('Outros');
  await expect(oab).toHaveValue('MG 123.456');
  await expect(profile.getByRole('combobox', { name: 'Cidade e UF' })).toHaveValue('São Paulo - SP');
  const theme = page.getByRole('button', { name: 'Alternar tema', exact: true });
  await theme.click();
  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.screenshot({ path: testInfo.outputPath('perfil-light.png') });
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(640, 600));
  await expect.poll(async () => {
    const first = await personal.boundingBox(), second = await address.boundingBox();
    return first && second && second.y > first.y && Math.abs(second.x - first.x) < 1;
  }).toBe(true);
  expect(await profile.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('perfil-light-compacto.png') });

  await page.setViewportSize({ width: 1800, height: 900 });
  const profileTabs = profile.getByRole('navigation', { name: 'Abas de Meu perfil' });
  const bounds = (await profileTabs.boundingBox())!;
  await page.getByRole('button', { name: 'Comercial', exact: true }).click();
  const commercialTabs = page.getByRole('navigation', { name: 'Abas do Comercial' });
  await expect(commercialTabs).toBeVisible();
  const commercialBounds = (await commercialTabs.boundingBox())!;
  expect(bounds.width).toBeGreaterThan(1000);
  expect(commercialBounds.x).toBeCloseTo(bounds.x, 0);
  expect(commercialBounds.y).toBeCloseTo(bounds.y, 0);
  expect(commercialBounds.width).toBeCloseTo(bounds.width, 0);
});

test('autentica pelo processo principal e encerra a sessão sem expor tokens à interface', async () => {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha apenas para o teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Início', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Conta conectada')).toHaveCount(0);
  await expect(page.getByLabel('Rascunho para o assistente')).toHaveCount(0);
  expect(requests).toHaveLength(1);
  const account = await page.evaluate(() => window.edict!.auth.getAccount());
  expect(account).toEqual({ id: 'test-account', email: 'colaborador@example.com', profile: testProfile });
  expect(profileRequests.length).toBeGreaterThan(0);
  expect(profileRequests.every(request => request.authorized && request.schema === 'users' && JSON.stringify(request.body) === '{}')).toBe(true);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  expect(await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require)).toBe('undefined');
  await dismissVoicePrompt();
  await page.getByRole('button', { name: 'Sair da conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.edict!.auth.getAccount())).toBeNull();
});

test('mantém o login e apresenta erro quando as credenciais são recusadas', async () => {
  responseMode = 'invalid';
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha incorreta');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeEnabled();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'error');
  expect(await page.evaluate(() => window.edict!.auth.getAccount())).toBeNull();
});

test('adapta o login por largura e altura, incluindo 1360 × 760 e telas estreitas', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-desktop.png') });
  await electronApp.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(780, 720); });
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-compact.png') });
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(280, 300));
  for (const [width, height] of [[1920, 1080], [1360, 760], [1024, 600], [800, 500], [640, 480], [560, 420], [390, 844], [320, 640]]) {
    await electronApp.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height]);
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Solicitar redefinição de senha' })).toBeInViewport();
    const dimensions = await page.locator('.access-card').boundingBox();
    expect(dimensions!.width).toBeLessThanOrEqual(410);
    expect(dimensions!.width).toBeGreaterThanOrEqual(Math.min(280, width - 48));
    await expect(page.getByLabel('E-mail corporativo')).toBeInViewport();
    await expect(page.getByLabel('Senha', { exact: true })).toBeInViewport();
    expect(await page.locator('.access-layout').evaluate(el => el.scrollHeight <= el.clientHeight + 1),`Layout ${width} × ${height}`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/login-${width}x${height}.png`) });
  }
});

test('troca e preserva o tema sem armazenar dados da conta', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark-gray');
  await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark-blue');
  await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-dark-blue.png') });
  await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'edict.theme': 'light' });
  await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-light.png') });
  await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark-gray');
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-dark-gray.png') });
});

test('mantém controles próprios da janela e restringe os comandos nativos', async () => {
  await expect(page.getByRole('button', { name: 'Minimizar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Maximizar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fechar Edict', exact: true })).toBeVisible();
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setMinimumSize(280,300));
  for(const [width,height] of [[1360,760],[560,420],[320,640]]) {
    await electronApp.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
    const buttons=page.locator('.window-actions .icon-button');
    for(const button of await buttons.all()) {
      const rect=await button.boundingBox();expect(rect!.width).toBe(rect!.height);
      await expect(button).toHaveAttribute('data-size','sm');await expect(button).toHaveCSS('border-radius','9999px');
    }
    await page.getByRole('button',{name:'Fechar Edict',exact:true}).hover();
    await expect(page.getByRole('button',{name:'Fechar Edict',exact:true})).toHaveCSS('background-color','rgb(195, 62, 84)');
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/window-actions-${width}.png`),clip:{x:0,y:0,width,height:46}});
  }
  expect(await electronApp.evaluate(({ Menu, BrowserWindow }) => ({ menu: Menu.getApplicationMenu(), frame: BrowserWindow.getAllWindows()[0].isMenuBarVisible() }))).toEqual({ menu: null, frame: false });
  await page.evaluate(() => {
    (window as unknown as { observedWindowState?: unknown }).observedWindowState = undefined;
    window.edict!.window.onStateChanged(state => { (window as unknown as { observedWindowState: unknown }).observedWindowState = state; });
  });
  // Exercise the native state event while keeping the test window hidden.
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('window:state-changed', { maximized: true }));
  await expect(page.getByRole('button', { name: 'Restaurar janela' })).toBeVisible();
  await expect(page.locator('.desktop-shell')).toHaveClass(/is-maximized/);
  const rejected = await page.evaluate(async () => {
    try { await window.edict!.window.setTheme('invalid' as never); return false; } catch { return true; }
  });
  expect(rejected).toBe(true);
});

test('desenha a esfera neural e respeita movimento reduzido e foco', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('canvas')).toHaveAttribute('data-renderer', 'neural-orb');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const signature = async () => (await page.locator('canvas').screenshot({ animations: 'allow' })).toString('base64');
  const pixels = await page.locator('canvas').evaluate(canvas => {
    const surface = canvas as HTMLCanvasElement;
    const data = surface.getContext('2d')!.getImageData(0, 0, surface.width, surface.height).data;
    let painted = 0, maxChroma = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 80) continue;
      painted++;
      maxChroma = Math.max(maxChroma, Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]));
    }
    return { painted, maxChroma };
  });
  expect(pixels.painted).toBeGreaterThan(1000);
  expect(pixels.maxChroma).toBeLessThan(25);
  const first = await signature();
  expect(first.length).toBeGreaterThan(1000);
  // Consecutive browser paints must keep the orb static in reduced-motion mode.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await signature()).toBe(first);
  await page.getByLabel('E-mail corporativo').focus();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'attentive');
  await page.getByRole('heading', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'idle');
});

test('fecha o aplicativo pelo controle próprio da barra', async () => {
  const finished = electronApp.waitForEvent('close');
  await page.getByRole('button', { name: 'Fechar Edict', exact: true }).click();
  await finished;
  closed = true;
});

test('anima quadros, pausa ao ocultar e retoma sem congelar', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.clock.install();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const frame = async () => (await page.locator('canvas').screenshot({ animations: 'allow' })).toString('base64');
  await page.clock.runFor(200);
  const first = await frame();
  await page.clock.runFor(500);
  expect(await frame()).not.toBe(first);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const paused = await frame();
  await page.clock.runFor(400);
  expect(await frame()).toBe(paused);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(400);
  expect(await frame()).not.toBe(paused);
});

test('segue o movimento do sistema sem botão de pausa e preserva a preferência de som', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.getByRole('button', { name: /Pausar animação|Ativar animação/ })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.evaluate(() => localStorage.setItem('edict.sound', 'off'));
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem('edict.sound'))).toBe('off');
  await expect(page.getByRole('button', { name: 'Configurações de som' })).toHaveCount(0);
});

test('mostra processamento e sintetiza feedback de sucesso sem atrasar o login', async () => {
  responseDelay = 600;
  await page.evaluate(() => {
    const Base = window.AudioContext;
    (window as unknown as { audioContexts: AudioContext[] }).audioContexts = [];
    window.AudioContext = class extends Base {
      constructor(options?: AudioContextOptions) {
        super(options);
        (window as unknown as { audioContexts: AudioContext[] }).audioContexts.push(this);
      }
    };
  });
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'thinking');
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Início', exact: true })).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => (window as unknown as { audioContexts: AudioContext[] }).audioContexts.some(context => context.state === 'running'))).toBe(true);
});

test('mantém o armazenamento local protegido por sessão, sem painel de rascunho no Início', async () => {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa.' })).toBeVisible();
  await expect(page.getByLabel('Rascunho para o assistente')).toHaveCount(0);
  await page.evaluate(() => window.edict!.workspace.saveDraft('Texto do teste de IPC.'));
  expect(await page.evaluate(async () => (await window.edict!.workspace.getDraft()).content)).toBe('Texto do teste de IPC.');
  await page.evaluate(() => window.edict!.auth.signOut());
  const rejected = await page.evaluate(async () => { try { await window.edict!.workspace.getDraft(); return false; } catch { return true; } });
  expect(rejected).toBe(true);
});

test('respeita o silêncio nos feedbacks sem oferecer controles de som na topbar', async () => {
  await page.evaluate(() => localStorage.setItem('edict.sound', 'off'));
  await page.addInitScript(() => {
    const Base = window.AudioContext;
    (window as unknown as { audioContexts: AudioContext[] }).audioContexts = [];
    window.AudioContext = class extends Base {
      constructor(options?: AudioContextOptions) { super(options); (window as unknown as { audioContexts: AudioContext[] }).audioContexts.push(this); }
    };
  });
  await page.reload();
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { audioContexts: AudioContext[] }).audioContexts.length)).toBe(0);
  await expect(page.getByRole('button', { name: 'Configurações de som' })).toHaveCount(0);
  await expect(page.locator('.window-bar').getByRole('button', { name: 'Sair da conta' })).toHaveCount(0);
  await expect(page.locator('.workspace-sidebar').getByRole('button', { name: 'Sair da conta' })).toBeVisible();
});

test('mantém a barra apenas com marca, tema e controles da janela, sem rodapé', async () => {
  const bar = page.locator('.window-bar');
  await expect(bar.getByText('Edict', { exact: true })).toBeVisible();
  await expect(bar.getByRole('button')).toHaveCount(4);
  // The mark since 09/12/2026 (< with a dot) is two paths, still monochrome and without gradients or filters.
  await expect(bar.locator('.window-identity svg path')).toHaveCount(2);
  await expect(bar.locator('filter, linearGradient, radialGradient')).toHaveCount(0);
  await expect(page.locator('footer, .stage-footer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Configurações de som' })).toHaveCount(0);
});

test('mantém o formulário acessível com zoom de 200% e erros de validação', async () => {
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Informe um e-mail válido.')).toBeVisible();
  await expect(page.getByLabel('E-mail corporativo')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Solicitar redefinição de senha' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entendi' })).toBeInViewport();
});

test('adapta a interface sem bridge desktop e omite controles nativos', async () => {
  const opened = electronApp.waitForEvent('window');
  await electronApp.evaluate(async ({ BrowserWindow }, file) => {
    const preview = new BrowserWindow({ show: false, width: 390, height: 844, frame: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    await preview.loadFile(file);
  }, join(appDirectory, 'dist/index.html'));
  const preview = await opened;
  await preview.emulateMedia({ reducedMotion: 'reduce' });
  await expect(preview.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(preview.locator('.window-bar').getByRole('button')).toHaveCount(1);
  await expect(preview.getByRole('button', { name: 'Alternar tema', exact: true })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Minimizar', exact: true })).toHaveCount(0);
  await expect(preview.getByRole('button', { name: 'Entrar', exact: true })).toBeInViewport();
  await preview.screenshot({ path: join(appDirectory, '.cache/screenshots/login-mobile.png') });
});

test('troca os temas diretamente sem perder o preenchimento do formulário', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByLabel('E-mail corporativo').fill('teste@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de demonstração');
  const button = page.getByRole('button', { name: 'Alternar tema', exact: true });
  for (const theme of ['dark-blue', 'light', 'dark-gray']) {
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  await expect(page.getByLabel('E-mail corporativo')).toHaveValue('teste@example.com');
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('senha de demonstração');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('nega a entrada sem perfil ativo, mesmo após autenticar no Auth', async () => {
  profileMode = 'denied';
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('perfil ativo');
  await expect(page.getByRole('navigation', { name: 'Navegação da aplicação' })).toHaveCount(0);
  expect(await page.evaluate(() => window.edict!.auth.getAccount())).toBeNull();
});

test('revalida o perfil e encerra o acesso quando ele deixa de estar ativo', async () => {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa.' })).toBeVisible();
  profileMode = 'denied';
  expect(await page.evaluate(() => window.edict!.auth.getAccount())).toBeNull();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  const rejected = await page.evaluate(async () => { try { await window.edict!.workspace.getDraft(); return false; } catch { return true; } });
  expect(rejected).toBe(true);
});

test('Início usa uma sidebar curta e uma única barra superior, com conversas recolhidas', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterSophia();
  const sidebar = page.getByRole('navigation', { name: 'Navegação da aplicação' });
  await expect(sidebar.getByRole('button', { name: 'Início', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(page.locator('.workspace-bar')).toHaveCount(0);
  const frame = await page.locator('.window-bar').boundingBox(), rail = await sidebar.boundingBox();
  expect(rail!.y).toBeGreaterThanOrEqual(frame!.y + frame!.height - 1);
  expect(rail!.width).toBeLessThanOrEqual(44);
  expect(rail!.x).toBeGreaterThan(0);
  expect(rail!.y).toBeGreaterThan(frame!.y + frame!.height);
  await expect(sidebar).toHaveCSS('position','absolute');
  await expect(sidebar).toHaveCSS('border-radius','9999px');
  await expect(page.getByRole('button',{name:'Início',exact:true})).toHaveCSS('border-radius','9999px');
  await expect(page.getByRole('button',{name:'Sair da conta',exact:true})).toHaveCSS('border-radius','9999px');
  await expect(page.locator('.desktop-shell')).toHaveCSS('border-top-width','0px');
  const utilities = await page.locator('.window-utilities button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  expect(utilities).toEqual(['Notificações', 'Alternar tema']);
  await expect(page.locator('.window-divider')).toBeVisible();
  await expect(sidebar.getByRole('button', { name: 'Meu perfil' })).toBeVisible();
  const profile = await sidebar.getByRole('button', { name: 'Meu perfil' }).boundingBox();
  const exit = await sidebar.getByRole('button', { name: 'Sair da conta' }).boundingBox();
  const cog=await sidebar.getByRole('button',{name:'Configurações',exact:true}).boundingBox();
  expect(cog!.y).toBeGreaterThan(profile!.y);
  expect(exit!.y).toBeGreaterThan(cog!.y);
  await expect(page.locator('.window-bar')).toHaveCSS('border-bottom-width','0px');
  await expect(page.getByRole('button', { name: 'Mostrar conversas' })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#sophia-conversations-panel')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.sophia-workspace canvas')).toHaveAttribute('data-renderer', 'neural-orb');
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(280, 300));
  for (const [width, height] of [[1360, 760], [1024, 600], [800, 500], [560, 420], [390, 844], [320, 640]]) {
    await electronApp.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height]);
    await expect(page.getByRole('heading', { name: 'Olá, Pessoa.' })).toBeInViewport();
    await expect(page.getByLabel('Mensagem para a Sophia')).toBeInViewport();
    await expect(sidebar.getByRole('button', { name: 'Sair da conta' })).toBeInViewport();
    await expect(page.locator('.window-bar').getByRole('button', { name: 'Alternar tema' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('.sophia-workspace').evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/sophia-sidebar-${width}x${height}.png`) });
  }
  await page.getByRole('button', { name: 'Mostrar conversas' }).click();
  await expect(page.getByRole('dialog', { name: 'Conversas com a Sophia' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recolher painel de conversas', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Mostrar conversas' })).toBeFocused();
  // An empty conversation is reused, so the new one needs a draft in the current one.
  await page.getByLabel('Mensagem para a Sophia').fill('Rascunho local');
  await page.getByRole('button', { name: 'Mostrar conversas' }).click();
  await page.getByRole('button', { name: 'Criar nova conversa', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Conversas com a Sophia' })).toHaveCount(0);
  await expect(page.getByLabel('Mensagem para a Sophia')).toBeFocused();
});

test('não libera o Início quando a leitura do perfil falha', async () => {
  profileMode = 'unavailable';
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível conectar');
  await expect(page.getByRole('navigation', { name: 'Navegação da aplicação' })).toHaveCount(0);
  expect(await page.evaluate(() => window.edict!.auth.getAccount())).toBeNull();
});

async function enterSophia() {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Mensagem para a Sophia')).toBeVisible();
  await dismissVoicePrompt();
}

async function dismissVoicePrompt() {
  const prompt=page.getByRole('dialog', { name: 'Chamar a Sophia pela voz?' });
  await prompt.getByRole('button', { name: 'Agora não' }).click();
  // The modal keeps the page inert until its exit animation ends: typing before that does not reach the composer.
  await expect(prompt).toBeHidden();
}

test('copia o texto das mensagens do usuário e da Sophia', async () => {
  await enterSophia();
  const text = 'Primeira linha.\nSegunda linha com acentuação.';
  await page.getByLabel('Mensagem para a Sophia').fill(text);
  await page.getByRole('button', {name: 'Enviar mensagem', exact: true}).click();
  const reply = page.locator('.sophia-message-assistant:not(.sophia-message-pending)');
  await expect(reply).toContainText('Resposta de integração da interface.');
  await electronApp.evaluate(({clipboard}) => {
    let copiedText = '';
    clipboard.writeText = text => { copiedText = text; };
    clipboard.readText = () => copiedText;
  });
  for (const message of [page.locator('.sophia-message-user'), reply]) {
    const body = message.locator('.sophia-message-text');
    const expectedText = message === reply ? await body.textContent() : text;
    const copy = message.getByRole('button', {name: 'Copiar mensagem', exact: true});
    const bodyBox = await body.boundingBox();
    const copyBox = await copy.boundingBox();
    expect(copyBox!.y).toBeGreaterThanOrEqual(bodyBox!.y + bodyBox!.height);
    await copy.click();
    await expect(message.getByRole('status')).toHaveText('Mensagem copiada');
    expect(await electronApp.evaluate(({clipboard}) => clipboard.readText())).toBe(expectedText);
  }
});

test('renderiza Markdown da Sophia no histórico e na proposta expandida', async () => {
  const id = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const text = '## Conferência\n\n**Confirme os dados.**\n\n1. Confira o nome.\n2. Revise a ficha.';
  const knowledgePreview = [
    '# Procedimento completo',
    '> Revise **todas** as etapas.',
    '- Confira os documentos.',
    '[Referência externa](https://example.invalid/referencia) ![Ficha de exemplo](https://example.invalid/ficha.png)',
    '<img data-training-probe src="https://example.invalid/imagem.png">',
  ].join('\n\n');
  sophiaFixtures.set(id, {
    id, title: 'Proposta de treinamento', folderId: null, updatedAt: createdAt, activeRequestId: null,
    messages: [
      { id: crypto.randomUUID(), requestId, turn: 1, role: 'user', text: '**Meu pedido**', createdAt, reply: null },
      { id: crypto.randomUUID(), requestId, turn: 1, role: 'assistant', text, createdAt,
        reply: { version: 1, conversationId: id, requestId, kind: 'reply', text, sources: [], handoff: null, knowledgePreview } },
    ],
  });

  await enterSophia();
  await page.getByRole('button', { name: 'Mostrar conversas', exact: true }).click();
  await page.getByRole('button', { name: 'Proposta de treinamento', exact: true }).click();
  await expect(page.locator('.sophia-message-user .sophia-message-text')).toHaveText('**Meu pedido**');
  const reply = page.locator('.sophia-message-assistant');
  await expect(reply.getByRole('heading', { name: 'Conferência', level: 2 })).toBeVisible();
  await expect(reply.locator(':scope > .sophia-markdown strong')).toHaveText('Confirme os dados.');
  await expect(reply.locator('ol > li')).toHaveText(['Confira o nome.', 'Revise a ficha.']);

  await reply.getByText('Ver proposta completa', { exact: true }).click();
  const preview = reply.locator('details');
  await expect(preview.getByRole('heading', { name: 'Procedimento completo', level: 1 })).toBeVisible();
  await expect(preview.locator('blockquote')).toHaveText('Revise todas as etapas.');
  await expect(preview.locator('ul > li')).toHaveText('Confira os documentos.');
  await expect(preview).toContainText('Referência externa');
  await expect(preview).toContainText('Ficha de exemplo');
  await expect(preview.locator('a, img, [data-training-probe]')).toHaveCount(0);
});

test('organiza conversas por pasta, preserva rascunhos na sessão e restaura os dados ao entrar', async () => {
  test.setTimeout(90000);await page.emulateMedia({reducedMotion:'reduce'});
  await enterSophia();await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
  const composer=page.getByLabel('Mensagem para a Sophia');await composer.fill('Preparar pauta da equipe');
  await page.getByRole('button',{name:'Visão geral',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Olá, Pessoa.'})).toBeVisible();
  await page.getByRole('button',{name:'Sophia',exact:true}).click();await expect(composer).toHaveValue('Preparar pauta da equipe');
  await page.getByRole('button',{name:'Mostrar conversas'}).click();
  await page.getByRole('button',{name:'Criar pasta',exact:true}).click();
  const folderDialog=page.getByRole('dialog',{name:'Pasta',exact:true});
  expect((await folderDialog.boundingBox())!.width).toBeLessThanOrEqual(320);
  await page.getByLabel('Nome da pasta').fill('Rotina');await page.evaluate(()=>document.documentElement.dataset.theme='light');
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-folder-modal-narrow-light.png')});
  await page.getByRole('button',{name:'Salvar pasta'}).click();await expect(folderDialog).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Rotina',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(page.locator('.sophia-message-user')).toContainText('Preparar pauta da equipe');
  await expect(page.locator('.sophia-message-assistant')).toContainText('Resposta de integra');
  expect(Object.keys(sophiaCalls[0].body).sort()).toEqual(['conversationId','message','requestId']);
  const chatRow=page.locator('.sophia-conversation-row').filter({has:page.getByRole('button',{name:'Preparar pauta da equipe',exact:true})});
  const beforeActions=await chatRow.boundingBox(),recentPosition=await page.getByRole('heading',{name:'Conversas recentes'}).boundingBox();
  await chatRow.hover();await expect(chatRow.locator('.sophia-row-actions')).toHaveCSS('opacity','1');
  expect(await chatRow.boundingBox()).toEqual(beforeActions);
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-actions-overlay-light.png')});
  await expect(page.getByRole('button',{name:'Recolher conversas',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Recolher painel de conversas',exact:true})).toHaveCount(1);
  await page.getByRole('button',{name:'Opções de Preparar pauta da equipe'}).click();
  const organize=page.getByRole('dialog',{name:'Conversa',exact:true});await expect(organize).toBeVisible();
  expect((await organize.boundingBox())!.width).toBeLessThanOrEqual(320);
  expect(await organize.locator('.modal-body').evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
  expect(await page.getByRole('heading',{name:'Conversas recentes',includeHidden:true}).boundingBox()).toEqual(recentPosition);
  await organize.getByRole('combobox',{name:'Pasta',exact:true}).click();await page.getByRole('option',{name:'Rotina',exact:true}).click();
  await expect(page.locator('.sophia-folder')).not.toContainText('Preparar pauta da equipe');
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-organize-modal-light.png')});
  await organize.getByRole('button',{name:'Mover',exact:true}).click();await expect(organize).toHaveCount(0);
  await expect(page.locator('.sophia-folder')).toContainText('Preparar pauta da equipe');
  await page.getByRole('button',{name:'Criar nova conversa',exact:true}).click();await composer.fill('Conversa fora da pasta');
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();await expect(page.locator('.sophia-message-assistant')).toContainText('Resposta de integra');
  await composer.fill('Rascunho fora do grupo');await page.getByRole('button',{name:'Preparar pauta da equipe',exact:true}).click();
  await page.locator('.sophia-folder-row').hover();await page.getByRole('button',{name:'Excluir pasta Rotina',exact:true}).click();
  const deleteFolder=page.getByRole('dialog',{name:'Excluir pasta?',exact:true});await expect(deleteFolder).toBeVisible();
  await deleteFolder.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(deleteFolder).toHaveCount(0);
  await expect(page.locator('.sophia-folder')).toContainText('Preparar pauta da equipe');
  await page.locator('.sophia-folder-row').hover();await page.getByRole('button',{name:'Excluir pasta Rotina',exact:true}).click();
  expect(await deleteFolder.locator('.modal-body').evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
  await expect(deleteFolder).toContainText('Exclui os chats definitivamente. Memórias preservadas.');
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-delete-folder-compact-light.png')});
  failSophiaBatchOnce();await deleteFolder.getByRole('button',{name:'Excluir pasta',exact:true}).click();
  await expect(deleteFolder.getByRole('alert')).toBeVisible();await expect(page.locator('.sophia-folder')).toHaveCount(1);
  await deleteFolder.getByRole('button',{name:'Excluir pasta',exact:true}).click();await expect(deleteFolder).toHaveCount(0);
  await expect(page.locator('.sophia-folder')).toHaveCount(0);await expect(composer).toHaveValue('Rascunho fora do grupo');
  await expect(page.getByRole('button',{name:'Preparar pauta da equipe',exact:true})).toHaveCount(0);
  await expect(page.locator('.sophia-message-user')).toContainText('Conversa fora da pasta');
  await page.getByRole('button',{name:'Criar nova conversa',exact:true}).click();await expect(composer).toBeFocused();
  await composer.fill('Outro assunto');await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(page.locator('.sophia-message-assistant')).toContainText('Resposta de integra');
  const otherRow=page.locator('.sophia-conversation-row').filter({has:page.getByRole('button',{name:'Outro assunto',exact:true})});
  await otherRow.hover();await page.getByRole('button',{name:'Excluir Outro assunto',exact:true}).click();
  const deleteChat=page.getByRole('dialog',{name:'Excluir conversa?',exact:true});
  await deleteChat.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(deleteChat).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Outro assunto',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Opções de Outro assunto'}).click();
  await page.getByRole('dialog',{name:'Conversa',exact:true}).getByRole('button',{name:'Excluir conversa',exact:true}).click();
  await deleteChat.getByRole('button',{name:'Excluir conversa',exact:true}).click();await expect(deleteChat).toHaveCount(0);
  await expect(page.locator('.sophia-message-user')).toContainText('Conversa fora da pasta');
  await expect(page.getByRole('button',{name:'Outro assunto',exact:true})).toHaveCount(0);
  await page.evaluate(()=>window.edict!.auth.signOut());await expect(page.getByRole('heading',{name:'Entrar',exact:true})).toBeVisible();
  await enterSophia();await expect(page.locator('.sophia-message-user')).toContainText('Conversa fora da pasta');
  await expect(page.getByRole('button',{name:'Rotina',exact:true})).toHaveCount(0);await expect(composer).toHaveValue('');
});


test('limita a escrita longa, mantém leitura e envio acessíveis e respeita os temas', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterSophia();
  await expect(page.locator('.sophia-connection')).toHaveText('Conectado');
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 760));
  const composer = page.getByLabel('Mensagem para a Sophia');
  const longText = Array.from({ length: 100 }, (_, index) => `Linha ${index + 1}: conteúdo de teste para verificar leitura e escrita extensas.`).join('\n');
  const short = await composer.boundingBox();
  await composer.fill(longText);
  const grown = await composer.boundingBox();
  expect(grown!.height).toBeGreaterThan(short!.height);
  expect(grown!.height).toBeLessThanOrEqual(160);
  expect(await composer.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(page.getByRole('button', { name: 'Enviar mensagem', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
  await expect(page.locator('.sophia-message-user .sophia-message-text')).toHaveText(longText);
  expect(await page.getByRole('region', { name: 'Histórico da conversa' }).evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(composer).toBeInViewport();
  expect((await composer.boundingBox())!.height).toBeLessThanOrEqual(40);
  await composer.fill('Rascunho preservado entre temas');
  for (const theme of ['dark-blue', 'light', 'dark-gray']) {
    await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(composer).toHaveValue('Rascunho preservado entre temas');
    await expect(composer).toBeInViewport();
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/sophia-${theme}.png`) });
  }
  await page.evaluate(() => document.body.style.zoom = '2');
  await expect(composer).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Enviar mensagem', exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('envio da Sophia tem fundo azul e ícone branco nos três temas', async () => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await enterSophia();
  await expect(page.locator('.sophia-connection')).toHaveText('Conectado');
  await expect(page.locator('dialog.app-modal[open]')).toHaveCount(0);
  const composer=page.getByRole('textbox',{name:'Mensagem para a Sophia',exact:true});
  const send=page.getByRole('button',{name:'Enviar mensagem',exact:true});
  await expect(send).toBeDisabled();
  await composer.fill('Mensagem de teste');
  await expect(composer).toHaveValue('Mensagem de teste');
  await expect(send).toBeEnabled();
  for(const theme of ['dark-gray','dark-blue','light']){
    await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
    await page.mouse.move(1,1);
    await expect(send).toHaveCSS('background-color','rgb(37, 99, 235)');
    await expect(send).toHaveCSS('color','rgb(255, 255, 255)');
    await send.hover();
    await expect(send).toHaveCSS('background-color','rgb(29, 78, 216)');
  }
});

test('mantém contraste dos textos sobre a esfera e saída vermelha nos três temas', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterSophia();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 760));
  await page.getByRole('button', { name: 'Meu perfil', exact: true }).click();
  await expect(page.getByRole('main', { name: 'Meu perfil', exact: true }).getByRole('textbox', { name: 'Setor', exact: true })).toHaveValue('Setor de Teste');
  await page.getByRole('button', { name: 'Início', exact: true }).click();
  for (const theme of ['dark-gray', 'dark-blue', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const samples=await page.evaluate(()=>['.sophia-empty h2','.sophia-empty p','.sophia-connection','.sophia-composer textarea'].map(selector=>{
      const element=document.querySelector(selector)!;const rect=element.getBoundingClientRect();
      return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,color:getComputedStyle(element).color.match(/[\d.]+/g)!.slice(0,3).map(Number)};
    }));
    await page.locator('.sophia-main').evaluate(el=>(el as HTMLElement).style.opacity='0');
    await expect(page.locator('.sophia-main')).toHaveCSS('opacity','0');
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const background=await page.screenshot({path:join(appDirectory,`.cache/screenshots/contrast-background-${theme}.png`)});
    const contrast=await electronApp.evaluate(({nativeImage},{areas,bytes,viewportWidth})=>{
      const image=nativeImage.createFromBuffer(Buffer.from(bytes));const size=image.getSize(),pixels=image.toBitmap(),scale=size.width/viewportWidth;
      const luminance=(rgb:number[])=>rgb.reduce((sum,c,i)=>{const v=c/255;return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);},0);
      let lowest=Infinity,worst:unknown;
      for(const area of areas)for(let y=Math.ceil(area.y*scale);y<Math.min(size.height,(area.y+area.height)*scale);y+=5)for(let x=Math.ceil(area.x*scale);x<Math.min(size.width,(area.x+area.width)*scale);x+=5){
        const i=(y*size.width+x)*4;const a=luminance(area.color),b=luminance([pixels[i+2],pixels[i+1],pixels[i]]);const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(ratio<lowest){lowest=ratio;worst={area,x,y,background:[pixels[i+2],pixels[i+1],pixels[i]],size,scale,bytes:pixels.length};}
      }
      return {lowest,worst};
    },{areas:samples,bytes:[...background],viewportWidth:await page.evaluate(()=>innerWidth)});
    await page.locator('.sophia-main').evaluate(el=>(el as HTMLElement).style.opacity='');
    expect(contrast.lowest,JSON.stringify({theme,...contrast})).toBeGreaterThanOrEqual(4.5);
    await expect(page.getByRole('button', { name: 'Sair da conta' })).toHaveCSS('background-color','rgb(195, 62, 84)');
    await expect(page.getByRole('button', { name: 'Sair da conta' })).toHaveCSS('color','rgb(255, 255, 255)');
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/sophia-sidebar-${theme}.png`) });
  }
});

test('anima abertura e fechamento das conversas e respeita movimento reduzido', async () => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await enterSophia();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 760));
  const panel = page.locator('#sophia-conversations-panel');
  await expect(panel).toHaveAttribute('aria-hidden','true');
  expect(await panel.evaluate(el => getComputedStyle(el).transitionDuration)).toContain('0.28s');
  await page.getByRole('button', { name: 'Mostrar conversas' }).click();
  await expect(panel).toHaveCSS('opacity','1');
  await page.getByRole('button', { name: 'Criar pasta', exact: true }).click();
  await page.getByLabel('Nome da pasta').fill('Pasta em preparação');await page.getByRole('dialog',{name:'Pasta',exact:true}).getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.getByRole('button', { name: 'Recolher painel de conversas', exact: true }).click();
  await expect(panel).toHaveAttribute('inert','');
  await expect(panel).toHaveCSS('opacity','0');
  await expect(page.getByRole('button', { name: 'Criar pasta', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar conversas' }).click();
  await page.getByRole('button',{name:'Criar pasta',exact:true}).click();await expect(page.getByLabel('Nome da pasta')).toHaveValue('');await page.getByRole('dialog',{name:'Pasta',exact:true}).getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.getByRole('button',{name:'Criar pasta',exact:true}).click();await page.getByLabel('Nome da pasta').fill('Animação');
  await page.getByLabel('Nome da pasta').press('Enter');await expect(page.getByRole('dialog',{name:'Pasta',exact:true})).toHaveCount(0);
  await page.locator('.sophia-conversation-row').hover();await page.getByRole('button',{name:'Opções de Nova conversa',exact:true}).click();
  const organize=page.getByRole('dialog',{name:'Conversa',exact:true});await organize.getByRole('combobox',{name:'Pasta',exact:true}).click();
  await page.getByRole('option',{name:'Animação',exact:true}).click();await organize.getByRole('button',{name:'Mover',exact:true}).click();await expect(organize).toHaveCount(0);
  const content=page.locator('.sophia-folder-content'),toggle=page.getByRole('button',{name:'Animação',exact:true});
  expect(await content.evaluate(el=>getComputedStyle(el).transitionDuration)).toContain('0.28s');
  await toggle.click();await expect(content).toHaveAttribute('aria-hidden','true');await expect(content).toHaveAttribute('inert','');
  await expect.poll(async()=>(await content.boundingBox())!.height).toBe(0);
  await toggle.click();await expect(content).toHaveAttribute('aria-hidden','false');
  await expect.poll(async()=>(await content.boundingBox())!.height).toBeGreaterThan(20);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  expect(await content.evaluate(el=>getComputedStyle(el).transitionDuration)).toBe('0s');
  expect(await panel.evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  await page.getByRole('button', { name: 'Recolher painel de conversas', exact: true }).click();
  await expect(panel).toHaveCSS('opacity','0');
});


test('configura integrações na rota própria sem devolver valores salvos', async () => {
  test.setTimeout(90_000);
  await enterSophia();
  await page.getByLabel('Mensagem para a Sophia').fill('Rascunho que deve permanecer');
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await expect(page).toHaveURL(/#\/configuracoes\/secrets$/);
  await expect(page.getByRole('heading',{name:'Configurações',exact:true})).toBeVisible();
  await expect(page.getByText('Você ainda não cadastrou secrets.')).toBeVisible();
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();
  await electronApp.evaluate(({ BrowserWindow })=>BrowserWindow.getAllWindows()[0].setMinimumSize(280,300));
  for (const [width,height] of [[1360,760],[560,420],[390,844],[320,640]]) {
    await electronApp.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
    await expect(page.getByLabel('Nome da secret')).toBeVisible();
    await expect(page.getByLabel('Valor da secret')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/settings-${width}x${height}.png`)});
  }
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
  await page.getByLabel('Nome da integração').fill('Serviço de teste');
  await page.getByLabel('Nome da secret').fill('Serviço de teste');
  await page.getByLabel('Valor da secret').fill('SYNTHETIC-KEY-FOR-TEST');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Secret salva.');
  expect(integrationRequests.find(row=>row.operation==='create_secret_batch')?.body).toEqual({p_name:'Serviço de teste',p_secrets:[{name:'Serviço de teste',value:'SYNTHETIC-KEY-FOR-TEST'}]});
  await page.getByRole('button',{name:'Editar Serviço de teste',exact:true}).click();
  await expect(page.getByLabel('Valor da secret')).toHaveValue('');
  await page.getByRole('dialog',{name:'Secrets',exact:true}).evaluate(el=>Promise.all(el.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/secret-edit-short.png')});
  await page.getByLabel('Valor da secret').fill('SYNTHETIC-CANCELLED');
  await page.getByRole('dialog',{name:'Secrets',exact:true}).getByRole('button',{name:'Cancelar',exact:true}).click();
  expect(integrationRequests.filter(row=>row.operation==='update_secret')).toHaveLength(0);
  await page.getByRole('button',{name:'Editar Serviço de teste',exact:true}).click();
  await expect(page.getByLabel('Valor da secret')).toHaveValue('');
  await page.getByLabel('Nome da secret').fill('Serviço renomeado');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  expect(integrationRequests.find(row=>row.operation==='update_secret')?.body.p_value).toBeNull();
  await page.getByRole('button',{name:'Inativar Serviço renomeado',exact:true}).click();
  await expect(page.locator('.data-row')).toContainText('Inativa');
  await page.getByRole('button',{name:'Ativar Serviço renomeado',exact:true}).click();
  await expect(page.locator('.data-row')).toContainText('Ativa');
  const listed=await page.evaluate(()=>window.edict!.integrations.list());
  expect(JSON.stringify(listed)).not.toContain('UNEXPECTED-RESPONSE');
  expect(JSON.stringify(listed)).not.toContain('SYNTHETIC-KEY');
  await page.getByRole('button',{name:'Início',exact:true}).click();
  await expect(page.getByLabel('Mensagem para a Sophia')).toHaveValue('Rascunho que deve permanecer');
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await page.reload();
  await expect(page.getByRole('button',{name:'Editar Serviço renomeado',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Excluir Serviço renomeado',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button',{name:'Excluir definitivamente',exact:true}).click();
  await expect(page.getByText('Você ainda não cadastrou secrets.')).toBeVisible();
  // The bell counts the unread notices every 30 s (since 22/12/2026), in its own schema: everything else here is the secrets'.
  expect(secretRequests().every(request=>request.schema==='integrations')).toBe(true);
  expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).not.toContain('SYNTHETIC');
});

function seedIntegrationRows(count:number) {
  secrets=Array.from({length:count},(_,index)=>({id:`00000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`,name:`Serviço ${String(index+1).padStart(3,'0')}`,status:index%2?'inactive':'active',updated_at:'2026-12-01T12:00:00Z',
    // One integration per secret, so the Integração filter pages through as many options as there are rows.
    integration_id:`20000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`,integration_name:`Serviço ${String(index+1).padStart(3,'0')}`}));
  secretCounter=count;
}
test('pagina tabela em lotes de 100 e opções pesquisáveis em lotes de 20',async()=>{
  test.setTimeout(60_000);seedIntegrationRows(235);await enterSophia();
  expect(secretRequests()).toHaveLength(0);
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  const table=page.getByRole('table',{name:'Secrets',exact:true});
  await expect(table.locator('tbody tr')).toHaveCount(100);
  expect(integrationRequests.filter(r=>r.operation==='list_secrets')).toHaveLength(1);
  const viewport=table.locator('..');
  failList=true;
  await viewport.evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(page.getByRole('alert')).toContainText('Não foi possível acessar');
  await expect(table.locator('tbody tr')).toHaveCount(100);
  await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(200);
  await viewport.evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(table.locator('tbody tr')).toHaveCount(235);
  const lists=integrationRequests.filter(r=>r.operation==='list_secrets');
  expect(lists.map(r=>r.body.p_after)).toEqual([null,secrets[99].id,secrets[99].id,secrets[199].id]);
  expect(integrationRequests.filter(r=>r.operation==='secret_filter_options')).toHaveLength(0);
  await page.getByRole('button',{name:'Filtros',exact:true}).click();
  const panelBefore=await page.getByRole('group',{name:'Filtros da tabela'}).boundingBox();
  const name=page.getByRole('combobox',{name:'Integração',exact:true});await name.click();
  let options=page.getByRole('listbox',{name:'Opções de Integração',exact:true});
  await expect(options.getByRole('option')).toHaveCount(21);
  const panelAfter=await page.getByRole('group',{name:'Filtros da tabela'}).boundingBox();
  expect(panelAfter!.height).toBe(panelBefore!.height);
  const popup=await options.locator('..').boundingBox();
  expect(popup!.height).toBeLessThanOrEqual(202);
  expect(await options.locator('..').evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  await expect(page.getByRole('button',{name:'Limpar filtros',exact:true})).toHaveCSS('cursor','default');
  await expect(options.getByRole('option').first()).toHaveText('Vazio');
  await options.locator('..').evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(options.getByRole('option')).toHaveCount(41);
  await options.locator('..').evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(options.getByRole('option')).toHaveCount(61);
  expect(integrationRequests.filter(r=>r.operation==='secret_filter_options').map(r=>r.body.p_offset)).toEqual([0,20,40]);
  await name.fill('Serviço 23');
  await expect(options.getByRole('option')).toHaveCount(7);
  const beforeApply=integrationRequests.filter(r=>r.operation==='list_secrets').length;
  await options.getByRole('option',{name:'Serviço 235',exact:true}).click();
  expect(integrationRequests.filter(r=>r.operation==='list_secrets')).toHaveLength(beforeApply);
  await expect(table.locator('tbody tr')).toHaveCount(235);
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(1);await expect(table).toContainText('Serviço 235');
  expect(integrationRequests.filter(r=>r.operation==='list_secrets').at(-1)?.body).toMatchObject({p_after:null,p_integration_set:true,p_integration:'20000000-0000-4000-8000-000000000235'});
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();
  await expect(page.getByRole('button',{name:'Aplicar',exact:true})).toBeDisabled();
  // The session cache keeps the unfiltered query: clearing shows its 235 rows already loaded, without a new list call.
  const listsBeforeClear=integrationRequests.filter(r=>r.operation==='list_secrets').length;
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(235);
  expect(integrationRequests.filter(r=>r.operation==='list_secrets')).toHaveLength(listsBeforeClear);
  await name.click();await options.getByRole('option',{name:'Vazio',exact:true}).click();
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  await expect(page.getByText('Nenhuma secret encontrada para estes filtros.')).toBeVisible();
  expect(integrationRequests.filter(r=>r.operation==='list_secrets').at(-1)?.body).toMatchObject({p_integration_set:true,p_integration:null});
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(100);
  // Nome is typed freely and searched on Enter, without options.
  const typed=page.getByRole('searchbox',{name:'Nome',exact:true});await typed.fill('serviço 23');await typed.press('Enter');
  await expect(table.locator('tbody tr')).toHaveCount(6);
  expect(integrationRequests.filter(r=>r.operation==='list_secrets').at(-1)?.body).toMatchObject({p_search:'serviço 23'});
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(100);
  await page.getByRole('combobox',{name:'Status',exact:true}).click();
  await page.getByRole('option',{name:'Inativa',exact:true}).click();
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(100);
  expect(integrationRequests.filter(r=>r.operation==='list_secrets').at(-1)?.body).toMatchObject({p_status_set:true,p_status:'inactive'});
  await expect(table.locator('tbody')).not.toContainText('Ativa');
  const add=await page.getByRole('button',{name:'Nova secret',exact:true}).boundingBox();
  const filter=await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).boundingBox();
  expect(filter!.x).toBeLessThan(add!.x);
});

test('Auditoria mantém a altura dos resumos e reutiliza as consultas ao trocar de aba',async()=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  auditDetailFailures=true;
  await enterSophia();
  await page.getByRole('button',{name:'Auditoria',exact:true}).click();
  const tabs=[
    {name:'Movimentações',summary:'Movimentações do período',row:'Registro de teste'},
    {name:'Falhas',summary:'Resumo das falhas',row:'fixture_error'},
  ];
  for(const [width,height] of [[1360,740],[1440,900]]){
    await page.setViewportSize({width,height});
    const heights:number[]=[];
    for(const tab of tabs){
      await page.getByRole('link',{name:tab.name,exact:true}).click();
      const strip=page.locator(`dl[aria-label="${tab.summary}"]`);
      await expect(strip).toHaveAttribute('aria-busy','false');
      await expect(strip.getByText('9',{exact:true}).first()).toBeVisible();
      await expect(page.getByRole('cell',{name:tab.row,exact:true})).toBeVisible();
      heights.push(await strip.evaluate(element=>element.getBoundingClientRect().height));
    }
    expect(heights[1]).toBeCloseTo(heights[0],1);
  }
  expect(auditReads.sort()).toEqual(['event_counts','events','issues','summary']);

  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await expect(page.getByRole('cell',{name:'fixture_error',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Movimentações',exact:true}).click();
  await expect(page.getByRole('cell',{name:'Registro de teste',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Falhas',exact:true}).click();
  await expect(page.getByRole('cell',{name:'fixture_error',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Filtros',exact:true})).toBeVisible();
  expect(auditReads.sort()).toEqual(['event_counts','events','issues','issues','summary']);
});

test('falhas ao abrir detalhes da Auditoria aparecem no toaster do modal',async()=>{
  test.setTimeout(60_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  auditDetailFailures=true;
  await enterSophia();
  await page.getByRole('button',{name:'Auditoria',exact:true}).click();
  for(const detail of [
    {tab:'Movimentações',open:/^Ver evento de /,dialog:'Evento de auditoria',message:'Não consegui carregar os dados deste registro.'},
    {tab:'Falhas',open:'Ver falha fixture_error em Teste',dialog:'Falha',message:'Não consegui carregar as ocorrências desta falha.'},
  ]){
    await page.getByRole('link',{name:detail.tab,exact:true}).click();
    await page.getByRole('button',{name:detail.open}).click();
    const modal=page.getByRole('dialog',{name:detail.dialog,exact:true});
    const notice=modal.locator('.toaster:popover-open').getByRole('alert').filter({hasText:detail.message});
    await expect(notice).toBeVisible();
    await expect(modal.locator('.modal-body').getByText(detail.message,{exact:true})).toHaveCount(0);
    await notice.getByRole('button',{name:'Fechar aviso'}).click();
    if(detail.tab==='Movimentações'){
      await modal.getByRole('button',{name:'Copiar ID do registro'}).click();
      await expect(modal.locator('.toaster:popover-open').getByRole('status').filter({hasText:'ID do registro copiado.'})).toBeVisible();
    }
    await modal.getByRole('button',{name:'Fechar modal'}).click();
  }
});

test('recupera falhas de consulta e ignora opções de buscas anteriores',async()=>{
  test.setTimeout(60_000);seedIntegrationRows(235);failList=true;await enterSophia();
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível acessar');
  await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(100);
  await page.getByRole('button',{name:'Filtros',exact:true}).click();
  failOptions=true;
  const name=page.getByRole('combobox',{name:'Integração',exact:true});await name.click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar as opções.');
  await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await expect(page.getByRole('option')).toHaveCount(21);
  await name.fill('Serviço 0');
  await expect.poll(()=>integrationRequests.some(r=>r.body.p_search==='Serviço 0')).toBe(true);
  await name.fill('Serviço 235');
  await expect(page.getByRole('option')).toHaveCount(2);
  await expect(page.getByRole('option').last()).toHaveText('Serviço 235');
  // Wait for the deliberately delayed old request to finish.
  await page.waitForTimeout(800);
  await expect(page.getByRole('option')).toHaveCount(2);
  await name.press('ArrowDown');await name.press('Enter');
  await expect(name).toHaveValue('Serviço 235');
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();
  await name.click();await name.fill('sem correspondência');
  await expect(page.getByText('Nenhuma opção encontrada.')).toBeVisible();
  await expect(page.getByRole('option').first()).toHaveText('Vazio');
  await name.press('Escape');await name.press('Escape');
  await expect(page.getByRole('group',{name:'Filtros da tabela'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Filtros (1 ativos)',exact:true})).toBeFocused();
});

test('mantém tabela e filtros legíveis nos três temas e em telas compactas',async()=>{
  test.setTimeout(90_000);seedIntegrationRows(12);await enterSophia();
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(12);
  await electronApp.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setMinimumSize(280,300);BrowserWindow.getAllWindows()[0].setSize(1360,760);});
  for(const theme of ['dark-gray','dark-blue','light']) {
    await page.evaluate(value=>{localStorage.setItem('edict.theme',value);},theme);await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(12);
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    await page.getByRole('combobox',{name:'Integração',exact:true}).click();
    await expect(page.getByRole('option')).toHaveCount(13);
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/settings-table-${theme}.png`)});
    await page.getByRole('button',{name:'Fechar filtros',exact:true}).click();
  }
  for(const [width,height] of [[560,420],[390,844],[320,640]]) {
    await electronApp.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
    await expect(page.getByRole('table')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    const name=page.getByRole('combobox',{name:'Integração',exact:true});await name.click();
    const panel=await page.getByRole('group',{name:'Filtros da tabela'}).boundingBox();
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.x+panel!.width).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
    expect(panel!.y).toBeGreaterThanOrEqual(await page.locator('.window-bar').evaluate(el=>el.getBoundingClientRect().bottom));
    expect(panel!.y+panel!.height).toBeLessThanOrEqual(await page.evaluate(()=>innerHeight));
    await expect(page.getByRole('option')).toHaveCount(13);
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/settings-table-${width}x${height}.png`)});
    await name.press('ArrowDown');await name.press('Enter');
    await page.getByRole('button',{name:'Aplicar',exact:true}).click();
    await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1);
    await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();
    await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
    await page.getByRole('button',{name:'Fechar filtros',exact:true}).click();
  }
});


test('memoriza acesso criptografado sem devolver senha e permite esquecer',async()=>{
  test.setTimeout(60_000);
  const email='remember@example.com',password='SYNTHETIC-REMEMBERED-PASSWORD';
  await page.getByLabel('E-mail corporativo').fill(email);await page.getByLabel('Senha',{exact:true}).fill(password);
  await page.getByRole('checkbox',{name:'Memorizar usuário e senha'}).check();
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page.getByLabel('Mensagem para a Sophia')).toBeVisible();
  const directory=await electronApp.evaluate(({app})=>app.getPath('userData'));
  const file=join(directory,'remembered-login.enc');
  const bytes=await readFile(file);
  expect(bytes.includes(Buffer.from(password))).toBe(false);expect(bytes.includes(Buffer.from(email))).toBe(false);
  expect(await page.evaluate(()=>window.edict!.auth.getRemembered())).toEqual({email});
  expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).not.toContain(password);
  await electronApp.close();
  electronApp=await _electron.launch({args:[appDirectory],env:launchEnvironment});page=await electronApp.firstWindow();
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
  await expect(page.getByRole('heading',{name:'Entrar',exact:true})).toBeVisible();
  await expect(page.getByLabel('E-mail corporativo')).toHaveValue(email);
  await expect(page.getByLabel('Senha',{exact:true})).toHaveValue('');
  await expect(page.getByLabel('Senha',{exact:true})).toHaveAttribute('placeholder','Senha memorizada neste computador');
  await expect(page.getByRole('checkbox',{name:'Memorizar usuário e senha'})).toBeChecked();
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page.getByLabel('Mensagem para a Sophia')).toBeVisible();
  expect(requests.at(-1)).toMatchObject({email,password});
  // The voice invitation comes back on every sign-in until the person allows it.
  await dismissVoicePrompt();
  await page.getByRole('button',{name:'Sair da conta',exact:true}).click();
  await page.getByRole('checkbox',{name:'Memorizar usuário e senha'}).uncheck();
  await expect.poll(()=>page.evaluate(()=>window.edict!.auth.getRemembered())).toBeNull();
  await expect.poll(async()=>stat(file).then(()=>true,()=>false)).toBe(false);
  await page.reload();await expect(page.getByLabel('E-mail corporativo')).toHaveValue('');
  await expect(page.getByRole('checkbox',{name:'Memorizar usuário e senha'})).not.toBeChecked();
  responseMode='invalid';await page.getByLabel('E-mail corporativo').fill(email);await page.getByLabel('Senha',{exact:true}).fill('synthetic-invalid');
  await page.getByRole('checkbox',{name:'Memorizar usuário e senha'}).check();await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos.');
  expect(await page.evaluate(()=>window.edict!.auth.getRemembered())).toBeNull();
});

test('usa a mesma superfície e fonte, mantém a esfera visível e modal compacto',async()=>{
  test.setTimeout(90_000);seedIntegrationRows(8);await enterSophia();
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const theme of ['dark-gray','dark-blue','light']){
    await page.evaluate(value=>localStorage.setItem('edict.theme',value),theme);await page.reload();
    await expect(page.getByLabel('Mensagem para a Sophia')).toBeVisible();
    await dismissVoicePrompt();
    const styles=await page.evaluate(()=>{
      const css=getComputedStyle(document.documentElement),bar=getComputedStyle(document.querySelector('.window-bar')!),pageStyle=getComputedStyle(document.querySelector('main[aria-label="Início"]')!);
      return {background:pageStyle.backgroundColor,bar:bar.backgroundColor,font:pageStyle.fontFamily,style:pageStyle.fontStyle,opacity:getComputedStyle(document.querySelector('.orb-backdrop-sphere')!).opacity,success:css.getPropertyValue('--color-success').trim(),normal:css.getPropertyValue('--color-text').trim()};
    });
    expect(styles.background).toBe(styles.bar);expect(styles.font).not.toContain('Variable');expect(styles.style).toBe('normal');expect(styles.success).toBe(styles.normal);expect(Number(styles.opacity)).toBeCloseTo(theme==='light'?.4:.63,2); // Light attenuated since 08/12/2026 (.4), below the dark themes
    await expect(page.locator('.orb-backdrop-sphere canvas')).toBeVisible();
    await expect(page.locator('.orb-backdrop-sphere canvas')).toHaveAttribute('data-renderer','neural-orb');
    await expect(page.locator('.orb-backdrop-sphere')).toHaveCSS('filter',theme==='light'?'blur(4px)':'blur(6px)'); // Light 4px since 09/12/2026
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const rect=await page.locator('.orb-backdrop-sphere').boundingBox();
    const pixels=await electronApp.evaluate(async({BrowserWindow},area)=>{
      const image=await BrowserWindow.getAllWindows()[0].webContents.capturePage();const {width,height}=image.getSize(),data=image.toBitmap();
      const points=[];const y=Math.min(height-1,Math.floor(area.y+area.height*.35));
      for(let x=Math.max(0,Math.ceil(area.x));x<Math.min(width,area.x+area.width);x+=8){const i=(y*width+x)*4;points.push(data[i]+data[i+1]+data[i+2]);}return Math.max(...points)-Math.min(...points);
    },rect!);
    expect(pixels).toBeGreaterThan(8);
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/sophia-corrected-${theme}.png`)});
    await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
    expect(await page.locator('main[aria-label="Configurações"]').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(styles.background);
    await expect(page.getByRole('button',{name:'Nova secret',exact:true})).toHaveCSS('border-radius','9999px');
    if(theme==='light') {
      await expect(page.getByRole('button',{name:'Nova secret',exact:true})).toHaveCSS('background-color','rgb(37, 99, 235)');
      await expect(page.getByRole('button',{name:'Configurações',exact:true})).toHaveCSS('color','rgb(29, 78, 216)');
    }
    await page.getByRole('button',{name:'Nova secret',exact:true}).click();
    const modal=page.getByRole('dialog',{name:'Secrets',exact:true});await expect(modal).toBeVisible();await expect(page.getByLabel('Nome da integração')).toBeFocused();
    await expect(modal.getByRole('heading')).toHaveText('Secrets');
    for(const [label,placeholder] of [['Nome da integração','Integração'],['Nome da secret','Nome da secret'],['Valor da secret','Valor']]) {
      await expect(page.getByLabel(label,{exact:true})).toHaveValue('');
      await expect(page.getByLabel(label,{exact:true})).toHaveAttribute('placeholder',placeholder);
    }
    await expect(modal.getByText('Nova secret',{exact:true})).toHaveCount(0);
    await expect(modal.getByText('As secrets adicionadas aparecem aqui.')).toHaveCount(0);
    const header=await modal.locator('.modal-header').boundingBox(),footer=await modal.locator('.modal-footer').boundingBox();
    expect(header!.height).toBeLessThanOrEqual(52);expect(footer!.height).toBeLessThanOrEqual(56);
    const name=await page.getByLabel('Nome da secret').boundingBox(),value=await page.getByLabel('Valor da secret').boundingBox();
    expect(name!.x).toBe(value!.x);expect(name!.width).toBe(value!.width);expect(name!.y+name!.height).toBeLessThan(value!.y);
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/modal-placeholders-${theme}.png`)});
    await page.keyboard.press('Escape');await expect(modal).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Nova secret',exact:true})).toBeFocused();
    await page.getByRole('button',{name:'Início',exact:true}).click();
  }
});



test('cria duas secrets do Backblaze a partir da lista de rascunhos',async()=>{
  test.setTimeout(90_000);await enterSophia();await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await page.evaluate(()=>localStorage.setItem('edict.theme','light'));await page.reload();
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Secrets',exact:true});
  const baseline=await modal.boundingBox();
  await page.getByLabel('Nome da integração').fill('Backblaze');
  for(const [name,value] of [['key_id','SYNTHETIC-BACKBLAZE-KEY-ID'],['application_key','SYNTHETIC-BACKBLAZE-APPLICATION-KEY']]) {
    await page.getByLabel('Nome da secret').fill(name);await page.getByLabel('Valor da secret').fill(value);
    await page.getByRole('button',{name:'Adicionar à lista',exact:true}).click();
    await expect(page.getByLabel('Nome da secret')).toHaveValue('');await expect(page.getByLabel('Valor da secret')).toHaveValue('');
    await expect(page.getByLabel('Nome da secret')).toBeFocused();
    expect(await modal.boundingBox()).toEqual(baseline);
  }
  const list=page.getByRole('list',{name:'Lista de secrets em rascunho'});
  await expect(list).toContainText('key_id');await expect(list).toContainText('application_key');await expect(list).not.toContainText('SYNTHETIC');
  expect(integrationRequests.filter(row=>row.operation==='create_secret_batch')).toHaveLength(0);
  await electronApp.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setMinimumSize(280,300);BrowserWindow.getAllWindows()[0].setSize(1360,760);});
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/backblaze-placeholders-light.png')});
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(390,640));
  await expect(modal.getByRole('button',{name:'Salvar',exact:true})).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/backblaze-drafts-fixed-compact.png')});
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
  failBatch=true;await page.getByRole('button',{name:'Salvar',exact:true}).click();
  const notice=modal.locator('.toaster:popover-open').getByRole('alert');
  await expect(notice).toContainText('Não foi possível acessar');
  await notice.getByRole('button',{name:'Fechar aviso'}).click();
  await expect(notice).toHaveCount(0);expect(secrets).toHaveLength(0);await expect(modal).toBeVisible();
  await page.getByRole('button',{name:'Editar rascunho application_key',exact:true}).click();
  await expect(page.getByLabel('Valor da secret')).toHaveValue('SYNTHETIC-BACKBLAZE-APPLICATION-KEY');
  await page.getByRole('button',{name:'Atualizar na lista',exact:true}).click();
  failBatch=false;await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await expect(modal).toHaveCount(0);await expect(page.getByRole('status')).toHaveText('Secrets salvas.');
  expect(secrets).toHaveLength(2);expect(new Set(secrets.map(row=>row.integration_id)).size).toBe(1);
  expect(integrationRequests.filter(row=>row.operation==='create_secret')).toHaveLength(0);
  expect(integrationRequests.filter(row=>row.operation==='create_secret_batch').at(-1)?.body).toEqual({p_name:'Backblaze',p_secrets:[{name:'key_id',value:'SYNTHETIC-BACKBLAZE-KEY-ID'},{name:'application_key',value:'SYNTHETIC-BACKBLAZE-APPLICATION-KEY'}]});
  const result=await page.evaluate(()=>window.edict!.integrations.list());
  expect(JSON.stringify(result)).not.toContain('UNEXPECTED-BATCH-VALUE');expect(JSON.stringify(result)).not.toContain('SYNTHETIC-BACKBLAZE');
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(2);
  expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).not.toContain('SYNTHETIC-BACKBLAZE');
});

test('edita e remove rascunhos, recusa repetição e cancela sem gravar',async()=>{
  test.setTimeout(45_000);await enterSophia();await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();await page.getByRole('button',{name:'Nova secret',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Secrets',exact:true});
  await modal.getByRole('button',{name:'Salvar',exact:true}).click();
  const requiredNotice=modal.locator('.toaster:popover-open').getByRole('alert');
  await expect(requiredNotice).toHaveText('Preencha o campo “Nome da integração”.');
  await expect(modal.getByLabel('Nome da integração')).toBeFocused();
  await requiredNotice.getByRole('button',{name:'Fechar aviso'}).click();
  await page.getByLabel('Nome da integração').fill('Backblaze');await page.getByLabel('Nome da secret').fill('key_id');await page.getByLabel('Valor da secret').fill('SYNTHETIC-ONE');
  await page.getByRole('button',{name:'Adicionar à lista',exact:true}).click();
  await page.getByLabel('Nome da secret').fill(' key_id ');await page.getByLabel('Valor da secret').fill('SYNTHETIC-TWO');
  await page.getByRole('button',{name:'Adicionar à lista',exact:true}).click();await expect(page.getByRole('alert')).toHaveText('Use um nome diferente para cada secret deste conjunto.');
  expect(integrationRequests.filter(row=>row.operation==='create_secret_batch')).toHaveLength(0);
  await page.getByRole('button',{name:'Limpar preenchimento',exact:true}).click();
  await page.getByRole('button',{name:'Editar rascunho key_id',exact:true}).click();await expect(page.getByLabel('Valor da secret')).toHaveValue('SYNTHETIC-ONE');
  await page.getByLabel('Nome da secret').fill('application_key');await page.getByRole('button',{name:'Atualizar na lista',exact:true}).click();
  await expect(page.getByRole('list')).toContainText('application_key');await expect(page.getByLabel('Valor da secret')).toHaveValue('');
  await page.getByRole('button',{name:'Remover rascunho application_key',exact:true}).click();await expect(page.getByRole('button',{name:'Editar rascunho application_key',exact:true})).toHaveCount(0);
  await page.getByLabel('Nome da secret').fill('discard');await page.getByLabel('Valor da secret').fill('SYNTHETIC-DISCARD');
  await page.getByRole('dialog').getByRole('button',{name:'Cancelar',exact:true}).click();expect(secrets).toHaveLength(0);
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();await expect(page.getByLabel('Nome da integração')).toHaveValue('');await expect(page.getByLabel('Valor da secret')).toHaveValue('');
});

test('mantém posição e tamanho do modal com doze rascunhos e rolagem interna',async()=>{
  test.setTimeout(90_000);await enterSophia();await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await electronApp.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setMinimumSize(280,300);BrowserWindow.getAllWindows()[0].setSize(1360,760);});
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'Secrets',exact:true});
  const first=await modal.boundingBox(),footer=await modal.locator('.modal-footer').boundingBox();
  await page.getByLabel('Nome da integração').fill('Exemplo');
  for(let i=1;i<=12;i++){
    await page.getByLabel('Nome da secret').fill('campo_'+i);await page.getByLabel('Valor da secret').fill('SYNTHETIC-DRAFT-'+i);
    await page.getByRole('button',{name:'Adicionar à lista',exact:true}).click();
    expect(await modal.boundingBox()).toEqual(first);expect(await modal.locator('.modal-footer').boundingBox()).toEqual(footer);
    await expect(page.getByRole('list',{name:'Lista de secrets em rascunho'}).locator('li')).toHaveCount(i);
  }
  const list=page.getByRole('list',{name:'Lista de secrets em rascunho'});
  expect(await list.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  expect(integrationRequests.filter(row=>row.operation==='create_secret_batch')).toHaveLength(0);
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/secrets-twelve-drafts-minimal.png')});
  for(const [width,height] of [[560,420],[390,844],[320,640]]){
    await electronApp.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
    const baseline=await modal.boundingBox();
    await expect(modal.getByRole('button',{name:'Salvar',exact:true})).toBeInViewport();
    await page.getByRole('button',{name:'Editar rascunho campo_1',exact:true}).click();await expect(page.getByLabel('Valor da secret')).toHaveValue('SYNTHETIC-DRAFT-1');
    expect(await modal.boundingBox()).toEqual(baseline);
    await page.getByRole('button',{name:'Atualizar na lista',exact:true}).click();expect(await modal.boundingBox()).toEqual(baseline);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/secrets-drafts-${width}x${height}.png`)});
  }
  await page.keyboard.press('Escape');expect(secrets).toHaveLength(0);
});


test('atualiza apenas linhas afetadas, preserva a paginação e usa ações e chips compartilhados',async()=>{
  test.setTimeout(90_000);seedIntegrationRows(120);await enterSophia();
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  const table=page.getByRole('table',{name:'Secrets',exact:true});
  await expect(table.locator('tbody tr')).toHaveCount(100);
  await page.evaluate(()=>{localStorage.setItem('edict.theme','light');});await page.reload();
  await expect(table.locator('tbody tr')).toHaveCount(100);
  const listCount=()=>integrationRequests.filter(row=>row.operation==='list_secrets').length;
  const beforeRequests=listCount();
  const tableNode=await table.elementHandle();
  const existing=await table.locator('tbody tr').first().elementHandle();
  const probe=await page.evaluateHandle(()=>{
    const state={newRowAnimated:false,existingRowMoved:false,existingRemoved:false};
    const row=document.querySelector('tbody tr')!;
    const observer=new MutationObserver(records=>{
      if(records.some(record=>Array.from(record.removedNodes).includes(row)))state.existingRemoved=true;
      for(const record of records)for(const added of record.addedNodes)if(added instanceof HTMLTableRowElement&&added.getAnimations().length)state.newRowAnimated=true;
      if(row.getAnimations().length)state.existingRowMoved=true;
    });
    observer.observe(document.querySelector('tbody')!,{childList:true});
    return {state,observer};
  });
  const beforeTop=await table.evaluate(el=>el.getBoundingClientRect().top);
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();
  await page.getByLabel('Nome da integração').fill('Backblaze');
  for(const name of ['key_id','application_key']){
    await page.getByLabel('Nome da secret').fill(name);await page.getByLabel('Valor da secret').fill('SYNTHETIC-LOCAL-'+name);
    await page.getByRole('button',{name:'Adicionar à lista',exact:true}).click();
  }
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await expect(page.locator('.app-modal')).toHaveCount(0);
  await expect(table.locator('tbody tr')).toHaveCount(102);
  expect(listCount()).toBe(beforeRequests);
  expect(await tableNode!.evaluate(el=>el===document.querySelector('table'))).toBe(true);
  expect(await existing!.evaluate(el=>el.isConnected)).toBe(true);
  expect(await table.evaluate(el=>el.getBoundingClientRect().top)).toBe(beforeTop);
  expect(await probe.evaluate(({state})=>state)).toEqual({newRowAnimated:true,existingRowMoved:true,existingRemoved:false});
  await probe.evaluate(({observer})=>observer.disconnect());
  expect(await table.locator('thead th').evaluateAll(elements=>elements.map(el=>getComputedStyle(el).textAlign))).toEqual(['left','center','center','center','center']);
  expect(await table.locator('tbody tr').first().locator('td').evaluateAll(elements=>elements.map(el=>getComputedStyle(el).textAlign))).toEqual(['left','center','center','center','center']);
  const created=table.locator('tbody tr').filter({has:page.getByRole('button',{name:'Editar key_id',exact:true})});
  await expect(created.locator('.status-chip')).toHaveCSS('color','rgb(22, 101, 52)');
  const edit=page.getByRole('button',{name:'Editar key_id',exact:true});await edit.hover();
  await expect(edit).toHaveCSS('background-color','rgb(37, 99, 235)');await expect(edit).toHaveCSS('color','rgb(255, 255, 255)');
  for(const name of ['Inativar key_id','Excluir key_id']){
    const action=page.getByRole('button',{name,exact:true});await action.hover();
    await expect(action).toHaveCSS('background-color','rgb(195, 62, 84)');await expect(action).toHaveCSS('color','rgb(255, 255, 255)');
  }
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/table-local-chips-light.png')});
  await edit.click();await page.getByLabel('Nome da secret').fill('key_id_atualizada');await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await expect(page.locator('.app-modal')).toHaveCount(0);
  const updated=table.locator('tbody tr').filter({has:page.getByRole('button',{name:'Editar key_id_atualizada',exact:true})});
  await expect(updated.locator('td').first()).toHaveText('Backblaze');
  await page.getByRole('button',{name:'Inativar key_id_atualizada',exact:true}).click();
  await expect(updated.locator('.status-chip')).toHaveText('Inativa');
  await expect(updated.locator('.status-chip')).toHaveCSS('color','rgb(75, 85, 99)');
  expect(listCount()).toBe(beforeRequests);
  await table.locator('..').evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(table.locator('tbody tr')).toHaveCount(122);
  expect(listCount()).toBe(beforeRequests+1);
  expect(await table.locator('tbody tr').evaluateAll(elements=>new Set(elements.map(el=>(el as HTMLElement).dataset.rowKey)).size)).toBe(122);
  await page.getByRole('button',{name:'Excluir key_id_atualizada',exact:true}).click();
  await page.getByRole('button',{name:'Excluir definitivamente',exact:true}).click();
  await expect(page.locator('.app-modal')).toHaveCount(0);await expect(table.locator('tbody tr')).toHaveCount(121);
  expect(listCount()).toBe(beforeRequests+1);expect(await existing!.evaluate(el=>el.isConnected)).toBe(true);
});

test('reconcilia alterações com filtros aplicados sem repetir a consulta',async()=>{
  test.setTimeout(60_000);seedIntegrationRows(4);await enterSophia();await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  await page.getByRole('button',{name:'Filtros',exact:true}).click();
  const name=page.getByRole('searchbox',{name:'Nome',exact:true});await expect(name).toHaveAttribute('placeholder','Nome');
  await name.fill('Serviço 001');
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  const table=page.getByRole('table');await expect(table.locator('tbody tr')).toHaveCount(1);
  const queries=integrationRequests.filter(row=>row.operation==='list_secrets').length;
  await page.getByRole('button',{name:'Editar Serviço 001',exact:true}).click();await page.getByLabel('Nome da secret').fill('Outro nome');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();await expect(page.locator('.app-modal')).toHaveCount(0);
  await expect(table.locator('tbody tr')).toHaveCount(0);await expect(page.getByRole('button',{name:'Filtros (1 ativos)',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();await page.getByLabel('Nome da integração').fill('Novo conjunto');
  for(const item of ['Serviço 001','Fora do filtro']){
    await page.getByLabel('Nome da secret').fill(item);await page.getByLabel('Valor da secret').fill('SYNTHETIC-FILTER');await page.getByRole('button',{name:'Adicionar à lista',exact:true}).click();
  }
  await page.getByRole('button',{name:'Salvar',exact:true}).click();await expect(page.locator('.app-modal')).toHaveCount(0);
  await expect(table.locator('tbody tr')).toHaveCount(1);await expect(table).toContainText('Serviço 001');await expect(table).not.toContainText('Fora do filtro');
  expect(integrationRequests.filter(row=>row.operation==='list_secrets')).toHaveLength(queries);
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(6);
  await expect(page.getByRole('button',{name:'Aplicar',exact:true})).toBeDisabled();
  await page.getByRole('combobox',{name:'Status',exact:true}).click();await page.getByRole('option',{name:'Ativa',exact:true}).click();await page.getByRole('button',{name:'Aplicar',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(4);
  const activeQueries=integrationRequests.filter(row=>row.operation==='list_secrets').length;
  // Rows shift under a resting pointer; move it away so no open tooltip covers the target.
  await page.mouse.move(0,0);await expect(page.locator('.app-tooltip[data-state="open"]')).toHaveCount(0);
  await page.getByRole('button',{name:'Inativar Serviço 001',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(3);
  expect(integrationRequests.filter(row=>row.operation==='list_secrets')).toHaveLength(activeQueries);
});

test('preserva criação durante consulta em andamento e não duplica ao paginar',async()=>{
  test.setTimeout(60_000);seedIntegrationRows(120);await enterSophia();holdList=true;
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();await expect.poll(()=>releaseLists.length).toBe(1);
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();await page.getByLabel('Nome da integração').fill('Durante consulta');
  await page.getByLabel('Nome da secret').fill('concorrente');await page.getByLabel('Valor da secret').fill('SYNTHETIC-IN-FLIGHT');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();await expect(page.locator('.app-modal')).toHaveCount(0);
  const table=page.getByRole('table');await expect(table.locator('tbody tr:not(.skeleton-table-row)')).toHaveCount(1);
  holdList=false;for(const release of releaseLists)release();
  await expect(table.locator('tbody tr:not(.skeleton-table-row)')).toHaveCount(101);await expect(table).toContainText('concorrente');
  await table.locator('..').evaluate(el=>el.scrollTop=el.scrollHeight);
  await expect(table.locator('tbody tr:not(.skeleton-table-row)')).toHaveCount(121);await expect(page.getByRole('button',{name:'Editar concorrente',exact:true})).toHaveCount(1);
  expect(integrationRequests.filter(row=>row.operation==='list_secrets').map(row=>row.body.p_after)).toEqual([null,secrets.find(row=>row.name==='Serviço 100')!.id]);
});

test('anima entrada e saída de modais e filtros, mantendo geometria e foco',async()=>{
  test.setTimeout(60_000);await enterSophia();await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  const add=page.getByRole('button',{name:'Nova secret',exact:true});await add.click();
  const modal=page.locator('.app-modal');await expect(modal).toHaveAttribute('data-state','open');
  const baseline=await modal.boundingBox();
  const exit=await modal.evaluate(el=>{
    return new Promise<{mounted:boolean;inert:boolean;animation:string;height:number}>(resolve=>{
      const observer=new MutationObserver(()=>{
        if(el.getAttribute('data-state')!=='closed')return;
        observer.disconnect();resolve({mounted:el.isConnected,inert:el.inert,animation:getComputedStyle(el).animationName,height:el.getBoundingClientRect().height});
      });
      observer.observe(el,{attributes:true});el.querySelector<HTMLButtonElement>('[aria-label="Fechar modal"]')!.click();
    });
  });
  expect(exit).toEqual({mounted:true,inert:true,animation:'modal-exit',height:baseline!.height});
  await expect(modal).toHaveCount(0);await expect(add).toBeFocused();
  const filter=page.getByRole('button',{name:'Filtros',exact:true});await filter.click();
  const panel=page.locator('.filters-popover');await expect(panel).toHaveAttribute('data-state','open');
  const filterExit=await panel.evaluate(el=>new Promise(resolve=>{
    const observer=new MutationObserver(()=>{if(el.getAttribute('data-state')!=='closed')return;observer.disconnect();resolve({mounted:el.isConnected,animation:getComputedStyle(el).animationName});});
    observer.observe(el,{attributes:true});el.querySelector<HTMLButtonElement>('[aria-label="Fechar filtros"]')!.click();
  }));
  expect(filterExit).toEqual({mounted:true,animation:'overlay-exit'});await expect(panel).toHaveCount(0);await expect(filter).toBeFocused();
  await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('html')).toHaveAttribute('data-motion','off');
  await add.click();await expect(modal).toHaveCSS('animation-name','none');await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(modal).toHaveCount(0);
  await filter.click();await expect(panel).toHaveCSS('animation-name','none');await page.getByRole('button',{name:'Fechar filtros',exact:true}).click();await expect(panel).toHaveCount(0);
});


test('filtra por integração com opções distintas e encontra secrets sem vínculo por Vazio',async()=>{
  test.setTimeout(60_000);seedIntegrationRows(4);
  for(const index of [0,1])Object.assign(secrets[index],{integration_id:'10000000-0000-4000-8000-000000000001',integration_name:'Backblaze'});
  Object.assign(secrets[2],{integration_id:'10000000-0000-4000-8000-000000000002',integration_name:'OpenAI'});
  // The seed gives every secret an integration (for the paging test): the fourth one is the secret without integration (Vazio).
  Object.assign(secrets[3],{integration_id:null,integration_name:null});
  await enterSophia();await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  const table=page.getByRole('table');await expect(table.locator('tbody tr')).toHaveCount(4);
  await page.getByRole('button',{name:'Filtros',exact:true}).click();
  const integration=page.getByRole('combobox',{name:'Integração',exact:true});await integration.click();
  await expect(page.getByRole('option')).toHaveCount(3);await expect(page.getByRole('option').first()).toHaveText('Vazio');
  await integration.fill('back');await expect(page.getByRole('option')).toHaveCount(2);await page.getByRole('option',{name:'Backblaze',exact:true}).click();
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(2);
  expect(integrationRequests.filter(row=>row.operation==='list_secrets').at(-1)?.body).toMatchObject({p_integration_set:true,p_integration:'10000000-0000-4000-8000-000000000001'});
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();await integration.click();await page.getByRole('option',{name:'Vazio',exact:true}).click();
  await page.getByRole('button',{name:'Aplicar',exact:true}).click();await expect(table.locator('tbody tr')).toHaveCount(1);await expect(table).toContainText('Serviço 004');
  expect(integrationRequests.filter(row=>row.operation==='list_secrets').at(-1)?.body).toMatchObject({p_integration_set:true,p_integration:null});
  await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
  await expect(table.locator('tbody tr')).toHaveCount(4);await expect(integration).toHaveValue('');await expect(page.getByRole('button',{name:'Aplicar',exact:true})).toBeDisabled();
  await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/filters-integration-minimal.png')});
});


test('compacta fontes e controles por largura ou altura, preservando estado ao redimensionar',async()=>{
  test.setTimeout(120_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setMinimumSize(280,300));
  const resize=async(width:number,height:number)=>{
    await electronApp.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
    await expect.poll(()=>page.evaluate(()=>[innerWidth,innerHeight])).toEqual([width,height]);
  };
  await page.getByLabel('E-mail corporativo').fill('compact@example.com');
  for(const [width,height]of [[1360,760],[1366,900],[1600,768],[390,844],[320,640]]){
    await resize(width,height);
    await expect(page.getByRole('heading',{name:'Entrar',exact:true})).toHaveCSS('font-size','15px');
    await expect(page.locator('.card-heading p')).toHaveCSS('font-size','12px');
    await expect(page.getByLabel('E-mail corporativo')).toHaveCSS('font-size','10px');
    await expect(page.getByRole('button',{name:'Entrar',exact:true})).toHaveCSS('font-size','10px');
    await expect(page.getByLabel('E-mail corporativo')).toHaveValue('compact@example.com');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await resize(1920,1080);await expect(page.getByLabel('E-mail corporativo')).toHaveCSS('font-size','14px');
  // The login title and brand phrase never exceed 15px, at any viewport size.
  await expect(page.getByRole('heading',{name:'Entrar',exact:true})).toHaveCSS('font-size','15px');
  await resize(1360,760);await page.screenshot({path:join(appDirectory,'.cache/screenshots/login-density-1360x760.png')});
  seedIntegrationRows(18);await enterSophia();
  await expect(page.locator('.sophia-empty h2')).toHaveCSS('font-size','15px');await expect(page.locator('.sophia-empty p')).toHaveCSS('font-size','12px');
  const composer=page.getByLabel('Mensagem para a Sophia');await composer.fill('Preservar durante compactação');await expect(composer).toHaveCSS('font-size','10px');
  await resize(1920,1080);await expect(composer).toHaveCSS('font-size','14px');await resize(1360,760);await expect(composer).toHaveValue('Preservar durante compactação');
  for(const theme of ['dark-gray','dark-blue','light']){
    await page.evaluate(value=>{document.documentElement.dataset.theme=value;},theme);
    await expect(page.locator('.sophia-empty h2')).toHaveCSS('font-size','15px');
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/sophia-density-${theme}-1360x760.png`)});
  }
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await page.getByRole('link',{name:'Secrets',exact:true}).click();
  const table=page.getByRole('table');await expect(table.locator('tbody tr')).toHaveCount(18);
  await expect(page.getByRole('heading',{name:'Configurações',exact:true})).toHaveCSS('font-size','15px');
  await expect(page.getByRole('heading',{name:'Secrets',exact:true})).toHaveCount(0);
  await expect(table.locator('td').first()).toHaveCSS('font-size','10px');await expect(table.locator('th').first()).toHaveCSS('font-size','10px');await expect(table.locator('.status-chip').first()).toHaveCSS('font-size','10px');
  const compactRow=await table.locator('tbody tr').first().evaluate(el=>el.getBoundingClientRect().height);
  await page.getByRole('button',{name:'Filtros',exact:true}).click();const name=page.getByRole('combobox',{name:'Integração',exact:true});await name.click();
  await expect(page.getByRole('option')).toHaveCount(19);await expect(name).toHaveCSS('font-size','10px');await expect(page.getByRole('option').first()).toHaveCSS('font-size','10px');
  const popup=page.locator('.searchable-options');expect((await popup.boundingBox())!.height).toBeLessThanOrEqual(178);
  await resize(1920,1080);await expect(name).toHaveCSS('font-size','12px');await expect(page.getByRole('option').first()).toHaveCSS('height','32px');
  const normalRow=await table.locator('tbody tr').first().evaluate(el=>el.getBoundingClientRect().height);expect(compactRow).toBeLessThan(normalRow);
  await resize(1360,760);await expect(page.getByRole('option').first()).toHaveCSS('height','28px');
  await name.press('Escape');await page.getByRole('button',{name:'Fechar filtros',exact:true}).click();
  expect(await page.locator('main[aria-label="Configurações"]').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/settings-density-1360x760.png')});
  await page.getByRole('button',{name:'Nova secret',exact:true}).click();const modal=page.getByRole('dialog',{name:'Secrets',exact:true});
  const modalBox=await modal.boundingBox();await expect(modal.getByRole('heading')).toHaveCSS('font-size','15px');
  await page.getByLabel('Nome da integração').fill('Preservar formulário');await expect(page.getByLabel('Nome da integração')).toHaveCSS('font-size','10px');
  await resize(1920,1080);await expect(modal.getByRole('heading')).toHaveCSS('font-size','18px');await expect(page.getByLabel('Nome da integração')).toHaveCSS('font-size','13px');
  await resize(1360,760);await expect(page.getByLabel('Nome da integração')).toHaveValue('Preservar formulário');await expect.poll(()=>modal.boundingBox()).toEqual(modalBox);
  await page.screenshot({path:join(appDirectory,'.cache/screenshots/modal-density-1360x760.png')});
  await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.getByRole('button',{name:'Início',exact:true}).click();await expect(composer).toHaveValue('Preservar durante compactação');
});


test('login usa Tailwind com frase em uma linha e texto Entrar centralizado nos três temas',async()=>{
  test.setTimeout(60_000);await page.emulateMedia({reducedMotion:'reduce'});
  await electronApp.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setMinimumSize(280,300);BrowserWindow.getAllWindows()[0].setSize(1360,760);});
  await expect.poll(()=>page.evaluate(()=>[innerWidth,innerHeight])).toEqual([1360,760]);
  const button=page.getByRole('button',{name:'Entrar',exact:true});
  for(const theme of ['dark-gray','dark-blue','light']){
    await page.evaluate(value=>localStorage.setItem('edict.theme',value),theme);await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    await expect(page.locator('#brand-title')).toHaveText('O próximo nível da advocacia brasileira.');
    expect(await page.locator('#brand-title').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return new Set(Array.from(range.getClientRects()).map(rect=>Math.round(rect.top))).size;})).toBe(1);
    await expect(button).toHaveCSS('display','inline-flex');await expect(button).toHaveCSS('text-align','center');
    const box=await button.boundingBox(),label=await button.locator('span').boundingBox(),arrow=await button.locator('svg').boundingBox();
    expect(Math.abs(label!.x+label!.width/2-box!.x-box!.width/2)).toBeLessThan(1);
    expect(Math.abs(label!.y+label!.height/2-box!.y-box!.height/2)).toBeLessThan(1);
    expect(arrow!.x).toBeGreaterThan(label!.x+label!.width);
    await expect(button).toHaveCSS('border-radius','9999px');
    if(theme==='light'){await expect(button).toHaveCSS('background-color','rgb(37, 99, 235)');await expect(button).toHaveCSS('color','rgb(255, 255, 255)');}
    await expect(page.locator('.access-card')).toHaveCSS('max-width','340px');
    await expect(page.locator('.orb-backdrop-sphere canvas')).toHaveAttribute('data-renderer','neural-orb');
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await page.screenshot({path:join(appDirectory,`.cache/screenshots/login-tailwind-${theme}-1360x760.png`)});
  }
  for(const [width,height]of [[1920,1080],[560,420],[320,640]]){
    await electronApp.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
    await expect.poll(()=>page.evaluate(()=>[innerWidth,innerHeight])).toEqual([width,height]);
    const box=await button.boundingBox(),label=await button.locator('span').boundingBox();
    expect(Math.abs(label!.x+label!.width/2-box!.x-box!.width/2)).toBeLessThan(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});

test('Sophia recebe respostas na conversa correta e recupera o histórico pelo backend',async()=>{
 test.setTimeout(45000);
 delaySophiaFixture(1400);
 await enterSophia();
 const composer=page.getByLabel('Mensagem para a Sophia');
 await composer.fill('Assunto reservado A');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(page.locator('.sophia-workspace .neural-field')).toHaveAttribute('data-state','thinking');
 await expect(page.getByRole('button',{name:'Enviar mensagem',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Mostrar conversas'}).click();
 await page.getByRole('button',{name:'Criar nova conversa',exact:true}).click();
 await composer.fill('Rascunho reservado B');
 await expect.poll(()=>sophiaCalls.length).toBe(1);
 await expect(page.locator('.sophia-message-assistant')).toHaveCount(0);
 await page.getByRole('button',{name:'Assunto reservado A',exact:true}).click();
 await expect(page.locator('.sophia-message-assistant')).toContainText('Resposta de integração da interface.');
 expect(sophiaCalls[0].authorized).toBe(true);
 expect(Object.keys(sophiaCalls[0].body).sort()).toEqual(['conversationId','message','requestId']);
 const exposed=await page.evaluate(()=>({account:window.edict!.auth.getAccount(),sophiaKeys:Object.keys(window.edict!.sophia),storage:JSON.stringify(localStorage)}));
 expect(exposed.sophiaKeys.sort()).toEqual(['list','get','submit','status','inactivate','folders','saveFolder','deleteFolder','saveWorkspace','memories','getMemory','saveMemory','setMemory','trainings','getTraining','saveTraining','createTraining','deleteTraining','uploadDocument','downloadDocument','decideRecordChange','documentTasks','providers'].sort());
 expect(await page.evaluate(()=>Object.keys(window.edict!.knowledgeFiles).sort())).toEqual(['list','remove','upload']);
 expect(await page.evaluate(()=>Object.keys(window.edict!.instructions).sort())).toEqual(['create','get','list','remove','save']);
 expect(exposed.storage).not.toContain('access_token');
 await page.evaluate(()=>window.edict!.auth.signOut());
 await enterSophia();
 await page.getByRole('button',{name:'Mostrar conversas'}).click();
 await page.getByRole('button',{name:'Assunto reservado A',exact:true}).click();
 await expect(page.locator('.sophia-message-user')).toContainText('Assunto reservado A');
 await expect(page.locator('.sophia-message-assistant')).toContainText('Resposta de integração da interface.');
 await expect(composer).toHaveValue('');
});


test('apresenta mensagens em lados distintos, fontes internas ocultas e espera alinhada nos três temas',async()=>{
 test.setTimeout(60000);await page.emulateMedia({reducedMotion:'reduce'});
 const id=crypto.randomUUID(),requestId=crypto.randomUUID(),createdAt=new Date().toISOString();
 const reply={version:1,conversationId:id,requestId,kind:'reply',text:'Oi, Pessoa! Vamos organizar as prioridades da equipe?\n\nPosso te acompanhar nessa.',sources:[{id:'message:fixture',label:'Mensagem desta conversa'},{id:'organization:current_user',label:'Cadastro organizacional atual'}],handoff:null};
 sophiaFixtures.set(id,{id,title:'Conversa de apresentação',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages:[
  {id:crypto.randomUUID(),requestId,turn:1,role:'user',text:'Olá, vamos começar?',createdAt,reply:null},
  {id:crypto.randomUUID(),requestId,turn:1,role:'assistant',text:reply.text,createdAt,reply},
 ]});
 await enterSophia();await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 await page.getByRole('button',{name:'Conversa de apresentação',exact:true}).click();
 await expect(page.locator('.sophia-message-assistant')).toContainText('Oi, Pessoa!');
 await expect(page.getByText('Cadastro organizacional atual',{exact:true})).toHaveCount(0);
 await expect(page.getByText('Mensagem desta conversa',{exact:true})).toHaveCount(0);
 const history=page.getByRole('region',{name:'Histórico da conversa'});
 await history.focus();await expect(history).toBeFocused();await expect(history).toHaveCSS('outline-style','none');
 const composer=page.getByLabel('Mensagem para a Sophia');await composer.focus();await page.keyboard.press('ArrowLeft');
 await expect(composer).toBeFocused();
 // The focus of the composer is shown on the border of its group (in the focus color of the theme), not as an outline of the field.
 expect(await page.locator('.sophia-composer').evaluate(element=>{const probe=document.createElement('span');probe.style.color='var(--color-focus)';document.body.append(probe);
  const focus=getComputedStyle(probe).color;probe.remove();return getComputedStyle(element).borderTopColor===focus;})).toBe(true);
 await history.focus();
 for(const theme of ['light','dark-gray','dark-blue']){
  await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
  const user=await page.locator('.sophia-message-user').boundingBox(),assistant=await page.locator('.sophia-message-assistant').boundingBox(),list=await page.locator('.sophia-message-list').boundingBox();
  expect(user!.x).toBeGreaterThan(assistant!.x+100);expect(Math.abs(user!.x+user!.width-list!.x-list!.width)).toBeLessThanOrEqual(4);
  expect(Math.abs(assistant!.x-list!.x)).toBeLessThanOrEqual(4);
  await expect(page.locator('.sophia-message-text').first()).toHaveCSS('font-size','10px');
  await expect(page.locator('.orb-backdrop-sphere')).toHaveCSS('opacity',theme==='light'?'0.4':'0.63');
  await page.screenshot({path:join(appDirectory,`.cache/screenshots/sophia-chat-aligned-${theme}.png`)});
 }
 await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setMinimumSize(280,300));
 await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(360,640));
 await expect(page.getByLabel('Mensagem para a Sophia')).toBeInViewport();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-chat-aligned-mobile.png')});
 await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 await page.getByRole('button',{name:'Criar nova conversa',exact:true}).click();
 delaySophiaFixture(1400);await page.getByLabel('Mensagem para a Sophia').fill('Outra mensagem.');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(page.locator('.sophia-message-pending')).toBeVisible();
 const pending=await page.locator('.sophia-message-pending').boundingBox(),list=await page.locator('.sophia-message-list').boundingBox();
 expect(Math.abs(pending!.x-list!.x)).toBeLessThanOrEqual(4);
 await expect(page.locator('.sophia-message-pending')).toHaveCount(0);
});


test('sinaliza estados reais da Sophia e chegada única da resposta sem repetir no histórico',async()=>{
 test.setTimeout(60000);await enterSophia();
 await expect(page.getByRole('heading',{name:'Olá, Pessoa.',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Visão geral',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Olá, Pessoa.',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Sophia',exact:true}).click();
 await page.evaluate(()=>{
  const win=window as any;win.__replySounds=0;win.__errorSounds=0;
  const original=AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator=function(){
   const source=original.call(this),start=source.start.bind(source);
   source.start=(when?:number)=>{
    if(Math.abs(source.frequency.value-587.33)<.01)win.__replySounds++;
    if(Math.abs(source.frequency.value-293.66)<.01)win.__errorSounds++;
    start(when);
   };return source;
  };
 });
 const orb=page.locator('.sophia-workspace .neural-field'),composer=page.getByLabel('Mensagem para a Sophia');
 await composer.focus();await expect(orb).toHaveAttribute('data-state','attentive');
 delaySophiaFixture(2200);await composer.fill('Conversa de feedback');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(page.locator('.sophia-run-status')).toHaveText('Preparando a resposta…');
 await expect(orb).toHaveAttribute('data-state','thinking');
 expect(sophiaStatusCalls[0].wait).toBe(false);await expect.poll(()=>sophiaStatusCalls.some(call=>call.wait)).toBe(true);
 await expect(page.locator('.sophia-message-assistant.is-new-reply')).toBeVisible();
 await expect(orb).toHaveAttribute('data-state','success');
 await expect.poll(()=>page.evaluate(()=>(window as any).__replySounds)).toBe(1);
 await expect(page.locator('.sophia-message-pending')).toHaveCount(0);
 await expect(orb).toHaveAttribute('data-state','idle');
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 await page.getByRole('button',{name:'Criar nova conversa',exact:true}).click();
 await page.getByRole('button',{name:'Conversa de feedback',exact:true}).click();
 await expect(page.locator('.sophia-message-assistant')).toContainText('Resposta de integração da interface.');
 await expect(page.locator('.sophia-message-assistant.is-new-reply')).toHaveCount(0);
 expect(await page.evaluate(()=>(window as any).__replySounds)).toBe(1);
 await page.emulateMedia({reducedMotion:'reduce'});
 delaySophiaFixture(0);failSophiaReplyOnce();await composer.fill('Conferir erro');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(orb).toHaveAttribute('data-state','error');
 await expect.poll(()=>page.evaluate(()=>(window as any).__errorSounds)).toBe(1);
 await expect(page.locator('.sophia-message-assistant.is-new-reply')).toHaveCSS('animation-name','none');
 await expect(orb).toHaveAttribute('data-state','idle');
 expect(await page.evaluate(()=>(window as any).__replySounds)).toBe(1);
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-feedback-dark-gray.png')});
});


test('persiste pasta, vínculo e memória confirmada entre sessões, sem persistir rascunho',async()=>{
 test.setTimeout(120000);await enterSophia();await page.evaluate(()=>document.documentElement.dataset.theme='light');
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 await page.getByRole('button',{name:'Criar pasta',exact:true}).click();
 await page.getByLabel('Nome da pasta',{exact:true}).fill('Organização persistente');
 await page.getByRole('button',{name:'Salvar pasta',exact:true}).click();
 await expect.poll(()=>folderFixtures.size).toBe(1);
 await expect(page.getByRole('dialog',{name:'Pasta',exact:true})).toHaveCount(0);
 const composer=page.getByLabel('Mensagem para a Sophia');await composer.fill('Rascunho persistente');
 await expect(composer).toHaveValue('Rascunho persistente');
 await page.locator('.sophia-conversation-row').filter({has:page.getByRole('button',{name:'Nova conversa',exact:true})}).hover();
 await page.getByRole('button',{name:'Opções de Nova conversa',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Conversa',exact:true});
 await dialog.getByRole('combobox',{name:'Pasta',exact:true}).click();
 await page.getByRole('option',{name:'Organização persistente',exact:true}).click();
 await dialog.getByRole('button',{name:'Mover',exact:true}).click();
 await expect.poll(()=>sophiaFixtures.size).toBe(1);const id=[...sophiaFixtures.keys()][0];
 await expect.poll(()=>sophiaFixtures.get(id).folderId).toBe([...folderFixtures.keys()][0]);
 expect(sophiaFixtures.get(id)).not.toHaveProperty('draft');
 await page.evaluate(()=>window.edict!.auth.signOut());await enterSophia();
 await expect(composer).toHaveValue('');
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 await expect(page.getByRole('button',{name:'Organização persistente',exact:true})).toBeVisible();
 suggestMemoryOnce();await composer.fill('Lembre que prefiro respostas diretas.');await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(page.getByRole('button',{name:'Guardar na memória',exact:true})).toBeVisible();
 expect([...memoryFixtures.values()][0].confirmed).toBe(false);
 await page.getByRole('button',{name:'Guardar na memória',exact:true}).click();
 await expect.poll(()=>[...memoryFixtures.values()][0].confirmed).toBe(true);
 await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 const memories=page.getByRole('region',{name:'Memórias',exact:true});
 await expect(memories.getByText('Prefiro respostas diretas.',{exact:true})).toBeVisible();
 await memories.getByRole('button',{name:'Adicionar memória',exact:true}).click();
 await page.getByRole('dialog',{name:'Memória',exact:true}).getByLabel('O que você quer que a Sophia lembre?',{exact:true}).fill('Prefiro listas curtas.');
 await page.getByRole('dialog',{name:'Memória',exact:true}).getByRole('button',{name:'Salvar',exact:true}).click();
 await expect.poll(()=>memoryFixtures.size).toBe(2);
 await expect(page.getByRole('dialog',{name:'Memória',exact:true})).toHaveCount(0);
 await memories.getByRole('button',{name:'Voltar para a conversa',exact:true}).click();
 await page.evaluate(()=>window.edict!.auth.signOut());await enterSophia();
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 await expect(memories.getByText('Prefiro listas curtas.',{exact:true})).toBeVisible();
 await memories.getByRole('button',{name:'Editar memória: Prefiro listas curtas.',exact:true}).click();
 await page.getByRole('dialog',{name:'Memória',exact:true}).getByLabel('O que você quer que a Sophia lembre?',{exact:true}).fill('Prefiro listas objetivas.');await page.getByRole('dialog',{name:'Memória',exact:true}).getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(memories.getByText('Prefiro listas objetivas.',{exact:true})).toBeVisible();await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-memories-after-modal-light.png')});
 await memories.getByRole('button',{name:'Esquecer memória: Prefiro listas objetivas.',exact:true}).click();
 const releaseMemory=holdNextDeletionFixture();
 try{
  await page.getByRole('dialog',{name:'Esquecer memória?',exact:true}).getByRole('button',{name:'Esquecer',exact:true}).click();
  await expect(memories.getByRole('status')).toContainText('Excluindo…');
 }finally{releaseMemory();}

 await expect(memories.getByText('Prefiro listas objetivas.',{exact:true})).toHaveCount(0);
});


test('edita uma memória confirmada no modal de texto sem perder o campo acessível',async()=>{
 const id=crypto.randomUUID();memoryFixtures.set(id,{id,content:'Preferência sintética',confirmed:true,status:'active',sourceConversationId:null,updatedAt:new Date().toISOString()});
 await enterSophia();await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 await page.getByRole('region',{name:'Memórias',exact:true}).getByRole('button',{name:'Editar memória: Preferência sintética',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Memória',exact:true});
 await expect(modal).toBeVisible();await expect(modal.locator('textarea')).toHaveValue('Preferência sintética');
 const label=await modal.locator('label').first().textContent();expect(label).toContain('O que você quer que a Sophia lembre?');
 await expect(modal.getByLabel('O que você quer que a Sophia lembre?',{exact:true}),label??'').toHaveCount(1);
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(modal).toHaveCount(0);expect(memoryFixtures.get(id).content).toBe('Preferência sintética');
});


test('exclui a pasta e seus chats definitivamente preservando a memória independente',async()=>{
 test.setTimeout(60000);const folderId=crypto.randomUUID(),chatId=crypto.randomUUID(),memoryId=crypto.randomUUID(),createdAt=new Date().toISOString();
 folderFixtures.set(folderId,{id:folderId,name:'Grupo de origem',updatedAt:createdAt});
 sophiaFixtures.set(chatId,{id:chatId,title:'Conversa de origem',folderId,messages:[],activeRequestId:null,beforeTurn:null,updatedAt:createdAt});
 memoryFixtures.set(memoryId,{id:memoryId,content:'Preferência independente do chat.',sourceConversationId:chatId,status:'active',confirmed:true,updatedAt:createdAt});
 await enterSophia();await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.locator('.sophia-folder-row').hover();await page.getByRole('button',{name:'Excluir pasta Grupo de origem',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Excluir pasta?',exact:true});await expect(confirm).toContainText('Memórias preservadas.');expect(await confirm.locator('.modal-body').evaluate(el=>el.scrollHeight<=el.clientHeight)).toBe(true);
 await confirm.getByRole('button',{name:'Excluir pasta',exact:true}).click();await expect(confirm).toHaveCount(0);
 expect(folderFixtures.has(folderId)).toBe(false);expect(sophiaFixtures.has(chatId)).toBe(false);expect(memoryFixtures.get(memoryId).sourceConversationId).toBeNull();
 await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();await expect(page.getByRole('region',{name:'Memórias',exact:true}).getByText('Preferência independente do chat.',{exact:true})).toBeVisible();
});


test('pagina o histórico de vinte em vinte ao subir sem botão, duplicação ou salto de leitura',async()=>{
 test.setTimeout(60000);await page.emulateMedia({reducedMotion:'reduce'});
 const id=crypto.randomUUID(),createdAt=new Date().toISOString(),messages=[];
 for(let turn=1;turn<=35;turn++){
  const requestId=crypto.randomUUID();
  for(const role of ['user','assistant'])messages.push({id:crypto.randomUUID(),requestId,turn,role,text:`${role==='user'?'Pergunta':'Resposta'} ${turn}\nDetalhes para leitura da conversa.`,createdAt,reply:null});
 }
 sophiaFixtures.set(id,{id,title:'Histórico paginado',updatedAt:createdAt,activeRequestId:null,folderId:null,messages});
 await enterSophia();await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 await page.getByRole('button',{name:'Histórico paginado',exact:true}).click();
 const history=page.getByRole('region',{name:'Histórico da conversa'}),articles=history.locator('article');
 await expect(articles).toHaveCount(20);await expect(history).toHaveAttribute('aria-busy','false');
 await expect(page.getByRole('button',{name:'Mensagens anteriores',exact:true})).toHaveCount(0);
 expect(sophiaHistoryCalls.filter(item=>item.id===id)).toEqual([{id,beforeTurn:null}]);
 await page.getByLabel('Mensagem para a Sophia').fill('Rascunho preservado');
 const release=holdNextHistoryFixture();
 const anchor=history.locator('.sophia-message-text').filter({hasText:'Pergunta 26\nDetalhes para leitura da conversa.'});
 await history.evaluate(el=>{el.scrollTop=40;});
 await expect(history).toHaveAttribute('aria-busy','true');
 const oldPosition=await anchor.evaluate(el=>el.getBoundingClientRect().top);
 await history.evaluate(el=>{el.scrollTop=30;el.scrollTop=40;});
 release();
 await expect(articles).toHaveCount(40);await expect(history).toHaveAttribute('aria-busy','false');
 expect(Math.abs(await anchor.evaluate(el=>el.getBoundingClientRect().top)-oldPosition)).toBeLessThanOrEqual(2);
 expect(sophiaHistoryCalls.filter(item=>item.id===id).map(item=>item.beforeTurn)).toEqual([null,26]);
 expect(await history.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);
 // The existing message remains in the DOM after prepending, with no automatic jump to the end.
 await expect(history.locator('.sophia-message-text').first()).toHaveText('Pergunta 16\nDetalhes para leitura da conversa.');
 for(const count of [60,70]){
  await history.evaluate(el=>{el.scrollTop=0;});await expect(articles).toHaveCount(count);
  await expect(history).toHaveAttribute('aria-busy','false');
 }
 expect(sophiaHistoryCalls.filter(item=>item.id===id).map(item=>item.beforeTurn)).toEqual([null,26,16,6]);
 await history.evaluate(el=>{el.scrollTop=0;});
 expect(await history.locator('.sophia-message-text').allTextContents()).toEqual(messages.map(item=>item.text));
 await expect(page.getByLabel('Mensagem para a Sophia')).toHaveValue('Rascunho preservado');
 expect(sophiaHistoryCalls.filter(item=>item.id===id)).toHaveLength(4);
});


test('ignora a página antiga se trocar de conversa durante o carregamento pelo scroll',async()=>{
 test.setTimeout(60000);await page.emulateMedia({reducedMotion:'reduce'});
 const id=crypto.randomUUID(),otherId=crypto.randomUUID(),createdAt=new Date().toISOString(),messages=[];
 for(let turn=1;turn<=25;turn++)for(const role of ['user','assistant'])messages.push({id:crypto.randomUUID(),requestId:`00000000-0000-4000-8000-${String(turn).padStart(12,'0')}`,turn,role,text:`Conversa A ${turn}`,createdAt,reply:null});
 sophiaFixtures.set(id,{id,title:'Histórico A',updatedAt:createdAt,activeRequestId:null,folderId:null,messages});
 sophiaFixtures.set(otherId,{id:otherId,title:'Histórico B',updatedAt:createdAt,activeRequestId:null,folderId:null,messages:[]});
 await enterSophia();await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
 // Drafts live only in this window: type B's draft locally before the race.
 await page.getByRole('button',{name:'Histórico B',exact:true}).click();await page.getByLabel('Mensagem para a Sophia').fill('Rascunho B');
 await page.getByRole('button',{name:'Histórico A',exact:true}).click();
 const history=page.getByRole('region',{name:'Histórico da conversa'});
 await expect(history.locator('article')).toHaveCount(20);await expect(history).toHaveAttribute('aria-busy','false');
 const release=holdNextHistoryFixture();
 await history.evaluate(el=>{el.scrollTop=0;});
 await expect.poll(()=>sophiaHistoryCalls.filter(item=>item.id===id).length).toBe(2);
 await page.getByRole('button',{name:'Histórico B',exact:true}).click();
 await expect(page.getByLabel('Mensagem para a Sophia')).toHaveValue('Rascunho B');
 await expect(history).toHaveAttribute('aria-busy','false');
 await expect.poll(()=>history.locator('article').count()).toBe(0);
 release();
 await expect.poll(()=>sophiaHistoryDelivered.some(item=>item.id===id&&item.beforeTurn!==null)).toBe(true);
 // Reopening A reuses its known page; the old request must not replace either conversation or its scroll.
 await page.getByRole('button',{name:'Histórico A',exact:true}).click();
 await expect(history.locator('article')).toHaveCount(20);
 await expect(history.locator('.sophia-message-text').first()).toHaveText('Conversa A 16');
 await page.getByRole('button',{name:'Histórico B',exact:true}).click();
 await expect(page.getByLabel('Mensagem para a Sophia')).toHaveValue('Rascunho B');
 await expect(history.locator('article')).toHaveCount(0);
 await expect(history).toHaveAttribute('aria-busy','false');
});


test('mantém o novo chat sem recarregar histórico ao enviar e receber mensagens',async()=>{
 test.setTimeout(45000);await enterSophia();
 const history=page.getByRole('region',{name:'Histórico da conversa'}),composer=page.getByLabel('Mensagem para a Sophia');
 const release=holdNextHistoryFixture();
 await page.evaluate(()=>{
  const region=document.querySelector('.sophia-conversation-body')!;
  (window as any).__historyReloads=[];
  new MutationObserver(records=>{for(const record of records)if(record.type==='attributes'&&region.getAttribute('aria-busy')==='true')(window as any).__historyReloads.push('busy');}).observe(region,{attributes:true,attributeFilter:['aria-busy']});
 });
 try{
  await composer.fill('Olá, esta é minha primeira mensagem.');
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(history.locator('.sophia-message-assistant')).toContainText('Resposta de integração da interface.');
  await expect(history).toHaveAttribute('aria-busy','false');
  await expect(history.locator('.sophia-history-loading')).toHaveCount(0);
  expect(sophiaHistoryCalls).toHaveLength(0);
  expect(await page.evaluate(()=>(window as any).__historyReloads)).toEqual([]);
  await composer.fill('Outra mensagem na mesma conversa.');
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(history.locator('.sophia-message-assistant')).toHaveCount(2);
  await expect(history).toHaveAttribute('aria-busy','false');
  expect(sophiaHistoryCalls).toHaveLength(0);
  await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();
  await page.getByRole('button',{name:'Criar nova conversa',exact:true}).click();
  await expect.poll(()=>sophiaFixtures.size).toBe(2);
  await expect(history).toHaveAttribute('aria-busy','false');
  expect(sophiaHistoryCalls).toHaveLength(0);
  await expect(history.locator('article')).toHaveCount(0);
  await composer.fill('Primeira mensagem do segundo chat.');
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(history.locator('.sophia-message-assistant')).toHaveCount(1);
  await expect(history).toHaveAttribute('aria-busy','false');
  expect(sophiaHistoryCalls).toHaveLength(0);
  expect(await page.evaluate(()=>(window as any).__historyReloads)).toEqual([]);
 }finally{release();}
});


test('memórias navegam por página com 100 registros, pesquisa e editor extenso no modal',async()=>{
 test.setTimeout(60000);await page.evaluate(()=>document.documentElement.dataset.theme='light');const now=new Date().toISOString();
 for(let i=0;i<125;i++){const id=`90000000-0000-4000-8000-${String(i).padStart(12,'0')}`;memoryFixtures.set(id,{id,scope:'personal',ownerId:'test-profile',content:`Preferência ${i}`,confirmed:true,status:'active',sourceConversationId:null,updatedAt:now});}
 const longId=crypto.randomUUID(),long='Orientação detalhada. '.repeat(1100)+'Fim da memória.';
 memoryFixtures.set(longId,{id:longId,scope:'organization',ownerId:'another-author',content:long,confirmed:false,status:'active',sourceConversationId:null,updatedAt:now});
 await enterSophia();await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 const region=page.getByRole('region',{name:'Memórias',exact:true}),table=region.getByRole('table',{name:'Memórias cadastradas',exact:true});
 await expect(page.getByRole('dialog',{name:'Memórias',exact:true})).toHaveCount(0);
 await expect(table.locator('tbody .data-row')).toHaveCount(100);
 const viewport=region.getByRole('region',{name:'Memórias cadastradas',exact:true});await viewport.evaluate(el=>el.scrollTop=el.scrollHeight);
 await expect(table.locator('tbody .data-row')).toHaveCount(125);
 expect(memoryListCalls.filter(call=>call.scope==='personal').length).toBe(2);
 await region.getByRole('button',{name:/^Filtros/}).click();await region.getByRole('searchbox',{name:'Conteúdo da memória'}).fill('Preferência 124');await page.keyboard.press('Enter');await expect(table.locator('tbody .data-row')).toHaveCount(1);
 await region.getByRole('button',{name:/^Filtros/}).click();await region.getByRole('button',{name:'Limpar filtros'}).click();await page.keyboard.press('Escape');
 await region.getByRole('link',{name:'Escritório',exact:true}).click();await expect(table.locator('tbody .data-row')).toHaveCount(1);
 await table.locator('.memory-preview').click();
 const field=page.getByRole('dialog',{name:'Memória',exact:true}).getByLabel('O que você quer que a Sophia lembre?',{exact:true});await expect(field).toHaveValue(long);
 await expect(page.getByRole('dialog',{name:'Memória',exact:true}).getByRole('button',{name:'Salvar',exact:true})).toBeEnabled();
 await page.getByRole('dialog',{name:'Memória',exact:true}).getByRole('button',{name:'Salvar',exact:true}).click();await expect.poll(()=>memoryFixtures.get(longId).confirmed).toBe(true);
 await expect(page.getByRole('dialog',{name:'Memória',exact:true})).toHaveCount(0);
 await expect(table.locator('.status-chip')).toHaveText('Publicada');
 await table.evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{})));});
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-memories-list-with-modal-light.png')});
 expect(await region.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
});

test('exclusão sinaliza progresso no chat e na pasta, toca feedback e restaura em falha',async()=>{
 test.setTimeout(60000);await enterSophia();await page.evaluate(()=>{const win=window as any;win.__deleteSounds=[];const original=AudioContext.prototype.createOscillator;AudioContext.prototype.createOscillator=function(){const oscillator=original.call(this),start=oscillator.start.bind(oscillator);oscillator.start=(when?:number)=>{win.__deleteSounds.push(oscillator.frequency.value);start(when);};return oscillator;};});
 const composer=page.getByLabel('Mensagem para a Sophia');await composer.fill('Conversa que será excluída');await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();await expect(page.locator('.sophia-message-assistant')).toBeVisible();
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.locator('.sophia-conversation-row').hover();await page.getByRole('button',{name:'Excluir Conversa que será excluída',exact:true}).click();
 const release=holdNextDeletionFixture();failSophiaBatchOnce();await page.getByRole('dialog',{name:'Excluir conversa?',exact:true}).getByRole('button',{name:'Excluir conversa',exact:true}).click();
 await expect(page.locator('.sophia-deleting-overlay')).toBeVisible();await expect(page.locator('.sophia-conversation-link')).toContainText('Excluindo');await expect(page.locator('.sophia-history-content')).toHaveCSS('opacity','0.24');
 await expect(page.locator('.sophia-conversation-row .sophia-deleting-spinner')).toBeVisible();
 release();await expect(page.locator('.sophia-deleting-overlay')).toHaveCount(0);await expect(page.locator('.sophia-conversation-link')).toContainText('Conversa que será excluída');await expect(page.locator('.sophia-message-user')).toBeVisible();
 await page.getByRole('button',{name:'Criar pasta',exact:true}).click();await page.getByLabel('Nome da pasta',{exact:true}).fill('Pasta em exclusão');await page.getByRole('button',{name:'Salvar pasta',exact:true}).click();await expect(page.getByRole('dialog',{name:'Pasta',exact:true})).toHaveCount(0);
 await page.locator('.sophia-folder-row').hover();await page.getByRole('button',{name:'Excluir pasta Pasta em exclusão',exact:true}).click();
 const releaseFolder=holdNextDeletionFixture();await page.getByRole('dialog',{name:'Excluir pasta?',exact:true}).getByRole('button',{name:'Excluir pasta',exact:true}).click();await expect(page.getByRole('dialog',{name:'Excluir pasta?',exact:true})).toHaveCount(0);
 await expect(page.locator('.sophia-folder-toggle')).toContainText('Excluindo');await expect(page.locator('.sophia-folder-toggle .sophia-deleting-spinner')).toBeVisible();releaseFolder();await expect(page.locator('.sophia-folder-row')).toHaveCount(0);
 const tones=await page.evaluate(()=>(window as any).__deleteSounds);expect(tones).toContain(392);expect(tones.some((value:number)=>Math.abs(value-293.66)<.02)).toBe(true);expect(tones.some((value:number)=>Math.abs(value-783.99)<.02)).toBe(true);
});


test('treinamento abre o modal de duas colunas com os anexos à esquerda e a memória fica só com o texto',async()=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 const id=crypto.randomUUID(),updatedAt=new Date().toISOString();
 trainingFixtures.set(id,{id,understanding:'Procedimento sintético de atendimento.',published:true,updatedAt,revision:updatedAt});
 await enterSophia();await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 await page.getByRole('button',{name:'Adicionar memória',exact:true}).click();
 const memory=page.getByRole('dialog',{name:'Memória',exact:true});
 await expect(memory.getByLabel('O que você quer que a Sophia lembre?',{exact:true})).toBeVisible();
 await expect(memory.getByRole('region',{name:'Anexos',exact:true})).toHaveCount(0);
 await memory.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(memory).toHaveCount(0);
 await page.getByRole('link',{name:'Treinamentos',exact:true}).click();
 await page.getByRole('button',{name:'Editar treinamento: Procedimento sintético de atendimento.',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Treinamento',exact:true});
 const files=modal.getByRole('region',{name:'Anexos',exact:true});
 await expect(files.getByText('Procedimento sintético de atendimento.pdf',{exact:true})).toBeVisible();
 await expect(files.getByText('2/10',{exact:true})).toBeVisible();
 await expect(files.getByRole('button',{name:'Remover Modelo sintético.docx',exact:true})).toBeVisible();
 await expect(modal.getByLabel('Procedimento',{exact:true})).toHaveValue('Procedimento sintético de atendimento.');
 const box=await modal.boundingBox();expect(box!.width).toBe(860);expect(box!.height).toBe(480);
 const drop=await files.getByRole('button',{name:'Anexar documentos',exact:true}).boundingBox(),nameField=await modal.getByLabel('Procedimento',{exact:true}).boundingBox();
 expect(Math.round(drop!.y)).toBe(Math.round(nameField!.y));
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-training-split-modal.png')});
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(modal).toHaveCount(0);
});

test('instruções têm aba própria, modal de duas colunas com anexos e salvam o texto',async()=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 const id=crypto.randomUUID();instructionFixtures.set(id,{id,notes:'Revisar a qualificação antes de gerar a peça.',updatedAt:new Date().toISOString()});
 await enterSophia();await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 await page.getByRole('link',{name:'Instruções',exact:true}).click();
 await page.getByRole('button',{name:'Editar instrução: Revisar a qualificação antes de gerar a peça.',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Instrução',exact:true});
 await expect(modal.getByLabel('Como os agentes devem fazer este trabalho?',{exact:true})).toHaveValue('Revisar a qualificação antes de gerar a peça.');
 await expect(modal.getByRole('region',{name:'Anexos',exact:true}).getByText('2/10',{exact:true})).toBeVisible();
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-instruction-split-modal.png')});
 await modal.getByLabel('Como os agentes devem fazer este trabalho?',{exact:true}).fill('Revisar a qualificação e o endereço antes de gerar a peça.');
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();await expect(modal).toHaveCount(0);
 await expect.poll(()=>instructionFixtures.get(id).notes).toBe('Revisar a qualificação e o endereço antes de gerar a peça.');
 await page.getByRole('button',{name:'Adicionar instrução',exact:true}).click();
 await modal.getByLabel('Como os agentes devem fazer este trabalho?',{exact:true}).fill('Nunca citar tema sem cadastro.');
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();await expect(modal).toHaveCount(0);
 await expect.poll(()=>instructionFixtures.size).toBe(2);
 await expect(page.getByRole('button',{name:'Editar instrução: Nunca citar tema sem cadastro.',exact:true})).toBeVisible();
});

test('modal de memória mantém dimensões no skeleton e no texto sem desmontar a tabela',async()=>{
 test.setTimeout(60000);await page.emulateMedia({reducedMotion:'reduce'});
 const id=crypto.randomUUID(),long='Conteúdo integral da memória. '.repeat(700);
 memoryFixtures.set(id,{id,content:long,scope:'personal',ownerId:'test-profile',confirmed:true,status:'active',sourceConversationId:null,updatedAt:new Date().toISOString()});
 await enterSophia();await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
 await page.getByRole('button',{name:'Mostrar conversas',exact:true}).click();await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 const table=page.getByRole('table',{name:'Memórias cadastradas',exact:true});await expect(table.locator('tbody .data-row')).toHaveCount(1);
 await table.evaluate(el=>el.setAttribute('data-retained','yes'));
 const release=holdNextMemoryReadFixture();
 await table.locator('.memory-preview').click();
 const modal=page.getByRole('dialog',{name:'Memória',exact:true});
 await expect(modal.getByRole('status',{name:'Carregando conteúdo da memória',exact:true})).toBeVisible();
 // The text modal opens short and grows with the text up to 440 px (compact); the width stays.
 const before=await modal.boundingBox();expect(before!.width).toBe(640);expect(before!.height).toBeLessThan(440);
 release();await expect(modal.getByLabel('O que você quer que a Sophia lembre?',{exact:true})).toHaveValue(long);
 const after=await modal.boundingBox();expect(after!.width).toBe(before!.width);expect(after!.height).toBe(440);
 await expect(modal.getByText('Memória pessoal',{exact:true})).toHaveCount(0);
 expect(await modal.locator('.modal-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-memory-text-modal.png')});
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(modal).toHaveCount(0);
 await expect(table).toHaveAttribute('data-retained','yes');
 await page.getByRole('button',{name:'Adicionar memória',exact:true}).click();
 await expect(modal.getByLabel('O que você quer que a Sophia lembre?',{exact:true})).toHaveValue('');
 const created=await modal.boundingBox();expect(created!.width).toBe(before!.width);expect(created!.height).toBeLessThan(440);
 await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setMinimumSize(280,300));
 await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(360,640));
 await expect.poll(async()=>Math.round((await modal.boundingBox())!.width)).toBeLessThanOrEqual(328);
 await expect(modal.getByRole('button',{name:'Cancelar',exact:true})).toBeInViewport();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-memory-text-modal-mobile.png')});
});


test('anexa sem mensagem e mantém o anexo no contexto da conversa',async()=>{
 await enterSophia();
 const payload=Buffer.from('Documento sintético completo. Final verificável.');
 await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'relatorio.txt',mimeType:'text/plain',buffer:payload});
 const releaseUpload=holdNextDocumentUploadFixture();
 try{
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(page.getByRole('button',{name:'Enviando relatorio.txt',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Enviar mensagem',exact:true})).toBeDisabled();
 }finally{releaseUpload();}
 await expect(page.locator('.sophia-message-assistant:not(.sophia-message-pending)')).toBeVisible();
 await expect(page.getByRole('button',{name:'Anexo: relatorio.txt',exact:true})).toBeDisabled();
 expect(sophiaCalls.at(-1)!.body.message).toBe('');expect(sophiaCalls.at(-1)!.body.documentIds).toHaveLength(1);
 expect(sophiaHistoryCalls).toHaveLength(0);
 await page.reload();await expect(page.getByRole('button',{name:'Anexo: relatorio.txt',exact:true})).toBeDisabled();
});

test('movimentações acompanham a densidade e retiram itens concluídos após cinco segundos',async()=>{
 await enterSophia();
 await page.emulateMedia({reducedMotion:'no-preference'});
 await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1360,760));
 const panel=page.getByRole('region',{name:'Movimentações de documentos'});
 const releaseUpload=holdNextDocumentUploadFixture();
 try{
  await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'minuta-teste.txt',mimeType:'text/plain',buffer:Buffer.from('Minuta fictícia.')});
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(panel).toHaveCSS('width','288px');
  await expect(panel.getByRole('status')).toHaveCSS('font-size','10px');
  await expect(panel.getByRole('status')).toHaveText('Enviando 1 item');
  const collapse=panel.locator('.upload-panel-collapse');
  await expect(collapse).toHaveCSS('opacity','1');
  await collapse.evaluate(element=>element.addEventListener('transitionrun',event=>{
   if(event.propertyName==='grid-template-rows')element.setAttribute('data-transition-observed','true');
  }));
  await panel.getByRole('button',{name:'Recolher movimentações'}).click();
  await expect(collapse).toHaveAttribute('data-transition-observed','true');
  await expect(collapse).toHaveCSS('opacity','0');
  await expect(panel.getByRole('list')).toHaveCount(0);
  await panel.getByRole('button',{name:'Mostrar movimentações'}).click();
  await expect(collapse).toHaveCSS('opacity','1');
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1480,860));
  await expect(panel).toHaveCSS('width','360px');
  await expect(panel.getByRole('status')).toHaveCSS('font-size','13px');
  await electronApp.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1480,750));
  await expect(panel).toHaveCSS('width','288px');
  await expect(panel.getByRole('button',{name:'Recolher movimentações'})).toBeVisible();
 }finally{releaseUpload();}
 await expect(panel.getByRole('status')).toHaveText('1 movimentação concluída');
 const row=panel.getByRole('listitem');
 await expect(row).toContainText('minuta-teste.txt');
 await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow','100');
 await row.evaluate(element=>{
  const observer=new MutationObserver(()=>{
   if(element.getAttribute('data-exiting')==='true'){document.body.dataset.movementExited='true';observer.disconnect();}
  });
  observer.observe(element,{attributes:true,attributeFilter:['data-exiting']});
 });
 await expect(panel).toBeHidden();
 await expect(page.locator('body')).toHaveAttribute('data-movement-exited','true');
 await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'movimentacao-nova.txt',mimeType:'text/plain',buffer:Buffer.from('Outro arquivo fictício.')});
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(panel.getByRole('listitem')).toContainText('movimentacao-nova.txt');
 await expect(panel.getByText('minuta-teste.txt')).toHaveCount(0);
});

test('confirma uma alteração cadastral e mantém a exclusão bloqueada disponível para descarte',async()=>{
 const conversationId=randomUUID(),createdAt=new Date().toISOString();
 const messages=['update','delete'].flatMap((operation,index)=>{
  const requestId=randomUUID(),turn=index+1,text='Confira a alteração proposta.';
  return [
   {id:randomUUID(),requestId,turn,role:'user',text:'Revise o cadastro de Cliente Fictício.',createdAt,reply:null},
   {id:randomUUID(),requestId,turn,role:'assistant',text,createdAt,reply:{version:1,kind:'reply',text,sources:[],handoff:null,conversationId,requestId,
    recordChange:{entity:'client',operation,title:'Cliente Fictício',details:[{label:'Cadastro',value:'Cliente Fictício · documento final 0000'}],state:'pending'}}},
  ];
 });
 sophiaFixtures.set(conversationId,{id:conversationId,title:'Cadastro de teste',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages});
 await enterSophia();
 const proposals=page.getByRole('region',{name:'Proposta de alteração de cadastro'});
 const update=proposals.filter({hasText:'Salvar alterações'}),remove=proposals.filter({hasText:'Excluir definitivamente'});
 await expect(update).toContainText('Cliente Fictício · documento final 0000');
 await update.getByRole('button',{name:'Salvar alterações'}).click();
 await expect(update.getByRole('status')).toHaveText('Cadastro atualizado.');
 await remove.getByRole('button',{name:'Excluir definitivamente'}).click();
 await expect(page.locator('.toaster').getByRole('alert')).toContainText('O cadastro está vinculado a outros registros.');
 await remove.getByRole('button',{name:'Descartar'}).click();
 await expect(remove.getByRole('status')).toHaveText('Proposta descartada.');
 await page.reload();
 await expect(update.getByRole('status')).toHaveText('Cadastro atualizado.');
 await expect(remove.getByRole('status')).toHaveText('Proposta descartada.');
 await expect(proposals.getByRole('button')).toHaveCount(0);
});

test('mostra páginas lidas e muda a esfera com o andamento real da Sophia',async()=>{
 test.setTimeout(30000);
 await enterSophia();
 delaySophiaFixture(11000);
 await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'amostra.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7')});
 await page.getByLabel('Mensagem para a Sophia').fill('Confira a qualidade deste PDF.');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect.poll(()=>sophiaCalls.length).toBe(1);
 const requestId=sophiaCalls[0].body.requestId,status=page.getByRole('status').filter({hasText:/documento|qualidade|páginas/});
 const orb=page.locator('.sophia-workspace .neural-field');
 sophiaProgressFixtures.set(requestId,{sequence:1,stage:'reading_document',pages:{completed:0,total:4}});
 await expect(status).toContainText('0 de 4 páginas lidas');
 await expect(orb).toHaveAttribute('data-state','reading');
 sophiaProgressFixtures.set(requestId,{sequence:2,stage:'reading_document',pages:{completed:2,total:4}});
 await expect(status).toContainText('2 de 4 páginas lidas');
 await expect.poll(()=>sophiaStatusCalls.some(call=>call.after===2)).toBe(true);
 sophiaProgressFixtures.set(requestId,{sequence:3,stage:'checking_document',pages:{completed:3,total:4}});
 await expect(status).toContainText('Conferindo a qualidade…');
 await expect(status).toContainText('3 de 4 páginas conferidas');
 await expect(orb).toHaveAttribute('data-state','analyzing');
 sophiaProgressFixtures.set(requestId,{sequence:4,stage:'consulting',activity:'organizational_knowledge'});
 await expect(orb).toHaveAttribute('data-state','searching');
 sophiaProgressFixtures.set(requestId,{sequence:5,stage:'responding'});
 await expect(orb).toHaveAttribute('data-state','responding');
 await expect(page.locator('.sophia-message-assistant:not(.sophia-message-pending)')).toBeVisible({timeout:16000});
 await expect(page.locator('.sophia-message-pending')).toHaveCount(0);
});

test('deixa conversar enquanto o PDF roda e recebe o resultado no mesmo chat',async()=>{
 test.setTimeout(50000);
 const {completeBackgroundDocumentFixture}=await import('./sophia-fixture');
 await enterSophia();
 await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'fila.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7')});
 const composer=page.getByLabel('Mensagem para a Sophia');
 const send=page.getByRole('button',{name:'Enviar mensagem',exact:true});
 await composer.fill('Trate este PDF em segundo plano.');
 await send.click();
 const acknowledgement=page.getByText('Recebi os documentos. Vou avisar aqui quando terminar.');
 await expect(acknowledgement).toBeVisible();
 await expect(page.locator('.sophia-message-pending')).toHaveCount(0);
 const requestId=sophiaCalls[0].body.requestId;
 const panel=page.getByRole('region',{name:'Movimentações de documentos'});
 const task=panel.getByRole('listitem').filter({hasText:'Tratamento · Na fila'});
 let secondRequestId:string|undefined;
 try{
  await expect(task).toContainText('fila.pdf');
  await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'fila-2.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7')});
  await composer.fill('Trate o PDF do segundo cliente.');
  await send.click();
  await expect(acknowledgement).toHaveCount(2);
  const history=page.getByRole('region',{name:'Histórico da conversa'});
  await expect(history.locator('article').nth(0)).toContainText('fila.pdf');
  await expect(history.locator('article').nth(1)).toContainText('Recebi os documentos.');
  await expect(history.locator('article').nth(2)).toContainText('fila-2.pdf');
  await expect(history.locator('article').nth(3)).toContainText('Recebi os documentos.');
  secondRequestId=sophiaCalls[1].body.requestId;
  sophiaProgressFixtures.set(requestId,{sequence:1,stage:'checking_document',pages:{completed:2,total:4}});
  const progress=panel.getByRole('listitem').filter({hasText:'Conferindo a qualidade · 2 de 4 páginas'});
  await expect(progress.getByRole('progressbar')).toHaveAttribute('aria-valuenow','50');
  await page.getByRole('button',{name:'Configurações',exact:true}).click();
  await expect(progress).toBeVisible();
  await page.getByRole('button',{name:'Início',exact:true}).click();
  await composer.fill('Posso continuar conversando?');
  await send.click();
  await expect(page.getByText('Resposta de integração da interface.',{exact:true})).toHaveCount(1);
  await expect(acknowledgement).toHaveCount(2);
 }finally{completeBackgroundDocumentFixture(requestId);if(secondRequestId)completeBackgroundDocumentFixture(secondRequestId);}
 await expect(page.getByText('Resposta de integração da interface.',{exact:true})).toHaveCount(3);
 await expect(acknowledgement).toHaveCount(2);
 await expect(panel.getByText('Tratamento concluído')).toHaveCount(2);
});

function seedClientPdf(){
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 5 0 R /Resources << >> >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 6 0 R /Resources << >> >>',
 ];
 for(const stream of ['0 0 0 rg 10 10 80 80 re f','0.4 0 0 rg 20 20 100 100 re f']){
  objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
 }
 let pdf='%PDF-1.4\n';
 const offsets=objects.map((object,index)=>{const offset=pdf.length;pdf+=(index+1)+' 0 obj\n'+object+'\nendobj\n';return offset;});
 const xref=pdf.length;
 pdf+='xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')
  +'trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 const id='c3753a23-4410-4a76-94e1-60fb54751312',name='000.000.000-00 - CNH.pdf',data=Buffer.from(pdf);
 documentFixtures.set(id,{id,name,data,cpf:'00000000000',bytes:data.length,mimeType:'application/pdf',retention:'archive',state:'stored',coverage:'pending'});
 return {id,name};
}

async function captureDownload(){
 await page.evaluate(()=>{
  Object.defineProperty(HTMLAnchorElement.prototype,'click',{configurable:true,value:function(this:HTMLAnchorElement){
   document.body.dataset.downloadName=this.download;
  }});
 });
}

test('Sophia oferece download abaixo somente quando encontra um PDF guardado',async()=>{
 const file=seedClientPdf();
 const conversationId=randomUUID(),requestId=randomUUID(),createdAt=new Date().toISOString();
 const {data,cpf,...document}=documentFixtures.get(file.id)!;
 const text='Encontrei a CNH para esse CPF.';
 sophiaFixtures.set(conversationId,{id:conversationId,title:'Consulta de documento',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages:[
  {id:randomUUID(),requestId,turn:1,role:'user',text:'Traga a CNH do CPF 000.000.000-00.',createdAt,reply:null},
  {id:randomUUID(),requestId,turn:1,role:'assistant',text,createdAt,reply:{version:1,conversationId,requestId,kind:'reply',text,sources:[],handoff:null,retrievedDocuments:[document]}},
 ]});
 await enterSophia();
 const reply=page.locator('.sophia-message-assistant:not(.sophia-message-pending)');
 await expect(reply.locator('.sophia-message-text')).toHaveText('Encontrei a CNH para esse CPF.');
 const download=reply.getByRole('button',{name:'Baixar '+file.name,exact:true});
 await expect(download).toBeVisible();
 const textBox=await reply.locator('.sophia-message-text').boundingBox(),buttonBox=await download.boundingBox();
 expect(buttonBox!.y).toBeGreaterThanOrEqual(textBox!.y+textBox!.height);
 await captureDownload();
 await download.click();
 await expect(page.locator('body')).toHaveAttribute('data-download-name',file.name);
 const panel=page.getByRole('region',{name:'Movimentações de documentos'});
 await expect(panel.getByRole('status')).toHaveText('1 movimentação concluída');
 await expect(panel.getByRole('listitem')).toContainText('Download concluído');
});

test('mostra os anexos preparados sem expor resumos de respostas anteriores',async()=>{
 const conversationId=randomUUID(),requestId=randomUUID(),createdAt=new Date().toISOString();
 const text='Separei os documentos.';
 sophiaFixtures.set(conversationId,{id:conversationId,title:'Tratamento fictício',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages:[
  {id:randomUUID(),requestId,turn:1,role:'user',text:'Trate os dois arquivos.',createdAt,reply:null},
  {id:randomUUID(),requestId,turn:1,role:'assistant',text,createdAt,reply:{version:1,conversationId,requestId,kind:'reply',text,sources:[],handoff:null,
   preparedDocuments:[{id:randomUUID(),name:'Identidade.pdf',sourcePages:[1,2],summary:'Filiação e órgão emissor fictícios.'},
    {id:randomUUID(),name:'Processo administrativo.pdf',sourcePages:[3,4],summary:'Pedido e decisão fictícios.'}]}},
 ]});
 await enterSophia();
 const files=page.getByRole('list',{name:'PDFs preparados'});
 const identity=files.getByRole('listitem').filter({hasText:'Identidade.pdf'});
 await expect(identity).toBeVisible();
 await expect(files.getByRole('listitem')).toHaveCount(2);
 await expect(files.getByText('Ver resumo')).toHaveCount(0);
 await expect(files.getByText('Filiação e órgão emissor fictícios.')).toHaveCount(0);
 await expect(files.getByText('Pedido e decisão fictícios.')).toHaveCount(0);
});

test('lista PDFs preparados e informa que ainda não pode salvar na ficha do cliente',async()=>{
 await enterSophia();
 const composer=page.getByLabel('Mensagem para a Sophia');
 const send=page.getByRole('button',{name:'Enviar mensagem',exact:true});
 await composer.fill('Prepare os documentos do cliente. CPF 000.000.000-00.');
 await send.click();
 await expect(page.getByText('Ainda não dá para salvar os arquivos na ficha do cliente por aqui.',{exact:false})).toBeVisible();
 const files=page.getByRole('list',{name:'PDFs preparados'});
 await expect(files.getByRole('listitem')).toHaveCount(2);
 await expect(files.getByRole('button')).toHaveCount(0);
 await expect(page.getByRole('button',{name:/^Guardar nos documentos|^Enviar lote/})).toHaveCount(0);
 await composer.fill('Pode enviar.');
 await send.click();
 await expect(page.getByText('Os PDFs estão prontos. Ainda não dá para salvá-los na ficha do cliente por aqui.',{exact:true})).toBeVisible();
 await expect(files.getByRole('listitem')).toHaveCount(2);
 await expect(files.getByRole('button')).toHaveCount(0);
 await expect(page.getByRole('button',{name:/^Guardar nos documentos|^Enviar lote/})).toHaveCount(0);
});

test('a Sophia aprende com o documento no chat e salva após a confirmação',async()=>{
 test.setTimeout(60_000);
 await enterSophia();
 await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10])});
 await page.getByLabel('Mensagem para a Sophia').fill('Aprenda este procedimento com esta imagem.');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();await expect(page.locator('.sophia-message-assistant:not(.sophia-message-pending)')).toBeVisible();
 await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'Revisar treinamento',exact:true})).toHaveCount(0);
 expect(sophiaCalls.at(-1)!.body.purpose).toBeUndefined();expect(sophiaCalls.at(-1)!.body.message).toBe('Aprenda este procedimento com esta imagem.');
 await expect(page.getByRole('combobox',{name:'Finalidade do envio'})).toHaveCount(0);
 await page.getByLabel('Mensagem para a Sophia').fill('O comprovante só é necessário quando houver.');await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();await expect(page.locator('.sophia-message-assistant:not(.sophia-message-pending)')).toHaveCount(2);
 expect(sophiaCalls.at(-1)!.body.purpose).toBeUndefined();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.locator('.sophia-message-assistant').last()).toContainText('Posso salvar para o escritório?');
 expect(trainingFixtures.size).toBe(0);
 await page.getByLabel('Mensagem para a Sophia').fill('Pode sim.');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 await expect(page.getByText('Salvei o treinamento para o escritório.',{exact:true})).toBeVisible();
});

test('treinamentos são editados pela tela e a exclusão deixa as abas disponíveis',async()=>{
 test.setTimeout(60_000);
 const id=crypto.randomUUID();
 trainingFixtures.set(id,{id,understanding:'Conferência documental: conferir identificação e comprovante.',
  updatedAt:new Date().toISOString(),published:true});
 await enterSophia();
 await page.getByRole('button',{name:'Mostrar conversas'}).click();
 await page.getByRole('button',{name:'Memórias da Sophia',exact:true}).click();
 await page.getByRole('link',{name:'Escritório',exact:true}).click();
 await expect(page.getByText('Nenhuma memória salva.',{exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Treinamentos',exact:true}).click();
 const trainings=page.getByRole('table',{name:'Treinamentos',exact:true});
 await expect(trainings.getByRole('row',{name:/Conferência documental.*Em uso/})).toBeVisible();
 await trainings.getByRole('button',{name:'Editar treinamento: Conferência documental: conferir identificação e comprovante.',exact:true}).click();
 const detail=page.getByRole('dialog',{name:'Treinamento',exact:true});
 await expect(detail.getByRole('textbox',{name:'Nome',exact:true})).toHaveCount(0);
 await expect(detail.getByRole('textbox',{name:'Procedimento',exact:true})).toHaveValue('Conferência documental: conferir identificação e comprovante.');
 await detail.getByRole('textbox',{name:'Procedimento',exact:true}).fill('Conferência revisada: conferir identificação e comprovante.');
 await detail.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(detail).toHaveCount(0);
 await expect(trainings.getByRole('row',{name:/Conferência revisada.*Em uso/})).toBeVisible();
 await expect(page.getByRole('link',{name:'Skills',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Adicionar treinamento',exact:true}).click();
 await detail.getByRole('textbox',{name:'Procedimento',exact:true}).fill('Conferência específica: comprovante legível, se houver.');
 await detail.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(detail).toHaveCount(0);
 await trainings.getByRole('button',{name:'Editar treinamento: Conferência específica: comprovante legível, se houver.',exact:true}).click();
 await expect(detail.getByRole('textbox',{name:'Procedimento',exact:true})).toHaveValue('Conferência específica: comprovante legível, se houver.');
 await detail.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(detail).toHaveCount(0);
 await trainings.getByRole('button',{name:'Excluir treinamento: Conferência específica: comprovante legível, se houver.',exact:true}).click();
 const confirm=page.getByRole('dialog',{name:'Excluir treinamento?',exact:true}),release=holdNextDeletionFixture();
 failSophiaBatchOnce();
 try{
  await confirm.getByRole('button',{name:'Excluir',exact:true}).click();
  await expect(confirm).toHaveCount(0);
  await expect(trainings.getByRole('status')).toContainText('Excluindo…');
  await expect(trainings.getByRole('button',{name:'Editar treinamento: Conferência específica: comprovante legível, se houver.',exact:true})).toBeDisabled();
  await page.getByRole('link',{name:'Escritório',exact:true}).click();
  await expect(page.getByText('Nenhuma memória salva.',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Treinamentos',exact:true}).click();
  await expect(trainings.getByRole('status')).toContainText('Excluindo…');
  await expect(trainings.getByText('Conferência revisada: conferir identificação e comprovante.',{exact:true})).toBeVisible();
 }finally{release();}
 await expect(page.locator('.toaster').getByRole('alert')).toHaveText('Não foi possível excluir.');
 await trainings.getByRole('button',{name:'Tentar novamente',exact:true}).click();
 await expect(trainings.getByText('Conferência específica: comprovante legível, se houver.',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:/^Filtros/}).click();
 const search=page.getByRole('searchbox',{name:'Texto do treinamento',exact:true});
 await search.fill('sem correspondência');await search.press('Enter');
 await expect(page.getByText('Nenhum treinamento encontrado.',{exact:true})).toBeVisible();
});

test('falha de envio fica na mensagem e tenta novamente sem perder ou duplicar o anexo',async()=>{
 await enterSophia();failDocumentUploadOnce();
 await page.getByLabel('Selecionar documentos',{exact:true}).setInputFiles({name:'conferencia.txt',mimeType:'text/plain',buffer:Buffer.from('Fonte sintética de conferência.')});
 await page.getByLabel('Mensagem para a Sophia').fill('O que é isso?');
 await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
 const sent=page.locator('.sophia-message-user');await expect(sent).toHaveCount(1);
 await expect(sent.getByRole('alert')).toHaveText('Não consegui enviar sua mensagem.Tente novamente');
 const panel=page.getByRole('region',{name:'Movimentações de documentos'});
 await expect(panel.getByRole('listitem')).toContainText('Falha de conexão');
 await expect(page.locator('.sophia-composer').getByRole('alert')).toHaveCount(0);
 await expect(page.getByText('Verifique se o edict-backend está em execução.',{exact:false})).toHaveCount(0);
 await page.screenshot({path:join(appDirectory,'.cache/screenshots/sophia-message-retry.png')});
 await sent.getByRole('button',{name:'Tente novamente',exact:true}).click();
 await expect(page.locator('.sophia-message-assistant:not(.sophia-message-pending)')).toHaveCount(1);
 await expect(sent).toHaveCount(1);await expect(sent.getByRole('alert')).toHaveCount(0);
 expect(documentUploadCalls).toHaveLength(2);expect(documentUploadCalls[0]).toBe(documentUploadCalls[1]);expect(sophiaCalls).toHaveLength(1);
 await expect(sent.getByRole('button',{name:'Anexo: conferencia.txt',exact:true})).toBeDisabled();
 await expect(panel.getByRole('status')).toHaveText('1 movimentação concluída');
 await expect(panel.getByRole('listitem')).toContainText('conferencia.txt');
});

test('voz confirma somente a proposta exibida e respeita os itens retirados',async()=>{
 await enterSophia();
 await page.evaluate(()=>{
  navigator.mediaDevices.getUserMedia=async()=>new AudioContext().createMediaStreamDestination().stream;
 });
 const change={entity:'case',operation:'create',title:'2 processos',state:'pending',details:[],items:['Processo fictício A','Processo fictício B'].map((title,index)=>({
  key:String(index+1),title,details:[],blocked:null,notice:null,result:null,error:null,
 }))};
 await electronApp.evaluate(({ipcMain},change)=>{
  const wav=Buffer.alloc(44+3200);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(3200,40);
  const replace=(channel:string,handler:Parameters<typeof ipcMain.handle>[1])=>{ipcMain.removeHandler(channel);ipcMain.handle(channel,handler);};
  const calls={request:null as null|{conversationId:string;requestId:string;purpose:string},decisions:[] as Array<{conversationId:string;requestId:string;decision:string;skip:string[]}>};
  Object.assign(globalThis,{voiceProposalCalls:calls});
  replace('voice:start',()=>({ok:true,data:{}}));
  replace('voice:speak',()=>({ok:true,data:new Uint8Array(wav)}));
  replace('sophia:submit',(_event,input)=>{
   calls.request=input;
   const text='Preparei os processos para revisão. Confira os dados na tela.';
   return {ok:true,data:{status:'completed',result:{text,reply:{version:1,text,sources:[],handoff:null,kind:'reply',
    requestId:input.requestId,conversationId:input.conversationId,recordChange:change}}}};
  });
  replace('sophia:decideRecordChange',(_event,input)=>{
   calls.decisions.push(input);
   return {ok:true,data:{change:{...change,state:'applied',items:change.items.map(item=>({...item,result:input.skip.includes(item.key)?'skipped':'applied'}))}}};
  });
 },change);
 const speak=(text:string)=>electronApp.evaluate(({BrowserWindow},text)=>{
  BrowserWindow.getAllWindows()[0]!.webContents.send('voice:event',{type:'committed',text});
 },text);
 const calls=()=>electronApp.evaluate(()=>Reflect.get(globalThis,'voiceProposalCalls'));
 const listening=page.locator('.voice-orb[aria-label="Encerrar conversa por voz (Sophia: ouvindo)"]');
 await page.getByRole('button',{name:'Conversar por voz',exact:true}).click();
 await expect(listening).toBeAttached();
 await speak('Prepare dois processos');
 const card=page.getByRole('dialog',{name:'Proposta da Sophia'});
 await expect(card).toBeVisible();
 expect((await calls()).decisions).toEqual([]);
 await card.getByRole('button',{name:'Tirar Processo fictício B do lote'}).click();
 await expect(listening).toBeAttached();
 await speak('Confirmo a proposta.');
 await expect(card.locator('[data-state="applied"]')).toContainText('Processo fictício A');
 await expect(card.locator('[data-state="skipped"]')).toContainText('Processo fictício B');
 const {request,decisions}=await calls();
 expect(request.purpose).toBe('voice');
 expect(decisions).toEqual([{conversationId:request.conversationId,requestId:request.requestId,decision:'apply',skip:['2']}]);
});

test('lote de leads: tira um item, bloqueia cliente existente e mostra o resultado de cada lead',async()=>{
 const conversationId=randomUUID(),requestId=randomUUID(),createdAt=new Date().toISOString(),text='Preparei 7 leads para revisão.';
 const item=(key:string,title:string,extra:object={})=>({key,title,details:[{label:'CPF',value:`${key}${key}${key}.000.000-00`},{label:'Tipo de ação',value:'Pensão por morte'},{label:'Telefone',value:'(33) 98811-2041'},{label:'Cidade (texto livre)',value:'Distrito Fictício'}],blocked:null,notice:null,result:null,error:null,...extra});
 const recordChange={entity:'lead',operation:'create',title:'7 leads',details:[{label:'Canal',value:'Comercial externo'},{label:'Situação',value:'Pendente'}],state:'pending',items:[
  item('1','Ana Fictícia',{notice:'CPF já está em 2 leads.'}),item('2','Bruno Fictício'),item('3','Cliente Fictício',{blocked:'Já é cliente: o cadastro completo está na página Clientes.'}),item('4','Recusado Fictício'),
  item('5','Elisa Fictícia'),item('6','Fábio Fictício'),item('7','Gabi Fictícia')]};
 sophiaFixtures.set(conversationId,{id:conversationId,title:'Leads de teste',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages:[
  {id:randomUUID(),requestId,turn:1,role:'user',text:'Cadastre estes leads no externo.',createdAt,reply:null},
  {id:randomUUID(),requestId,turn:1,role:'assistant',text,createdAt,reply:{version:1,kind:'reply',text,sources:[],handoff:null,conversationId,requestId,recordChange}}]});
 await enterSophia();
 const card=page.getByRole('region',{name:'Proposta: criar leads'});
 const rows=card.locator('.sophia-record-item');
 await expect(card).toContainText('Comercial externo');
 await expect(card.getByText('Canal',{exact:true})).toHaveCount(0);
 await expect(card).toContainText('1 bloqueado');
 // Five rows at a time, without an inner scroll.
 await expect(rows).toHaveCount(5);
 await expect(card.locator('.sophia-record-items')).toHaveJSProperty('scrollHeight',await card.locator('.sophia-record-items').evaluate(list=>list.clientHeight));
 await card.getByRole('button',{name:'Mostrar mais 2 de 2'}).click();
 await expect(rows).toHaveCount(7);
 await expect(rows.nth(0).getByRole('img',{name:'CPF já está em 2 leads.'})).toBeVisible();
 await expect(rows.nth(0).locator('.sophia-record-item-head')).toContainText('111.000.000-00 · Pensão por morte');
 // Details stay in place, collapsed: they open and close with the height transition, out of the tab order while closed.
 const details=rows.nth(0).locator('.sophia-record-more-details');
 await expect(details).toHaveAttribute('aria-hidden','true');
 await expect(details).toHaveCSS('transition-property','grid-template-rows, opacity');
 await rows.nth(0).getByRole('button',{name:'Ver todos os dados de Ana Fictícia'}).click();
 await expect(details).toHaveAttribute('aria-hidden','false');
 await expect(details.getByText('(33) 98811-2041')).toBeVisible();
 await expect(details.getByText('Distrito Fictício')).toBeVisible();
 await card.screenshot({path:'.cache/screenshots/sophia-lead-batch.png'});
 await expect(rows.nth(2)).toContainText('Já é cliente');
 await expect(card.getByRole('button',{name:'Tirar Cliente Fictício do lote'})).toHaveCount(0);
 await expect(card.getByRole('button',{name:'Criar 6 leads'})).toBeVisible();
 await card.getByRole('button',{name:'Tirar Bruno Fictício do lote'}).click();
 await expect(rows.nth(1)).toContainText('Fora do lote');
 await card.getByRole('button',{name:'Criar 5 leads'}).click();
 await expect(rows.nth(0)).toContainText('Criado');
 await expect(rows.nth(1)).toContainText('Fora do lote');
 await expect(rows.nth(3)).toContainText('Não criado');
 await expect(rows.nth(3)).toContainText('Já é cliente');
 await expect(card.getByRole('status').last()).toHaveText('4 leads criados, 1 não criado.');
 await expect(card.getByRole('button',{name:/^(Criar|Tirar|Voltar)/})).toHaveCount(0);
 await page.reload();
 await expect(page.getByRole('region',{name:'Proposta: criar leads'}).locator('.sophia-record-item').nth(0)).toContainText('Criado');
});

test('lote de exclusão de leads usa o mesmo cartão, com ação destrutiva e resultado por item',async()=>{
 const conversationId=randomUUID(),requestId=randomUUID(),createdAt=new Date().toISOString(),text='Preparei a exclusão definitiva de 2 leads para revisão.';
 const item=(key:string,title:string)=>({key,title,details:[{label:'CPF',value:`${key}${key}${key}.000.000-00`}],blocked:null,notice:null,result:null,error:null});
 const recordChange={entity:'lead',operation:'delete',title:'2 leads',details:[],state:'pending',items:[item('1','Ana Fictícia'),item('2','Bruno Fictício')]};
 sophiaFixtures.set(conversationId,{id:conversationId,title:'Exclusão de teste',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages:[
  {id:randomUUID(),requestId,turn:1,role:'user',text:'Exclua esses leads definitivamente.',createdAt,reply:null},
  {id:randomUUID(),requestId,turn:1,role:'assistant',text,createdAt,reply:{version:1,kind:'reply',text,sources:[],handoff:null,conversationId,requestId,recordChange}}]});
 await enterSophia();
 const card=page.getByRole('region',{name:'Proposta: excluir definitivamente leads'});
 await expect(card).toContainText('Excluir definitivamente · 2 leads');
 const confirm=card.getByRole('button',{name:'Excluir definitivamente 2 leads'});
 await expect(confirm).toHaveClass(/button-danger/);
 await confirm.click();
 await expect(card.locator('.sophia-record-item').nth(1)).toContainText('Excluído');
 await expect(card.getByRole('status').last()).toHaveText('2 leads excluídos.');
});

test('movimentação do cliente usa o mesmo cartão, com a demanda e o resultado no feminino',async()=>{
 const conversationId=randomUUID(),requestId=randomUUID(),createdAt=new Date().toISOString(),text='Preparei a criação da movimentação para revisão.';
 const recordChange={entity:'interaction',operation:'create',title:'Atendimento presencial · Luciana Fictícia',details:[],state:'pending',items:[{key:'1',title:'Atendimento presencial · Luciana Fictícia',
  details:[{label:'Pessoa',value:'Luciana Fictícia · lead'},{label:'Tipo',value:'Atendimento presencial'},{label:'Relato',value:'Relata gestação de risco.'},{label:'Demanda',value:'Salário-maternidade (nova)'}],
  blocked:null,notice:null,result:null,error:null}]};
 sophiaFixtures.set(conversationId,{id:conversationId,title:'Atendimento de teste',updatedAt:createdAt,activeRequestId:null,beforeTurn:null,messages:[
  {id:randomUUID(),requestId,turn:1,role:'user',text:'A Luciana veio hoje e relatou gestação de risco.',createdAt,reply:null},
  {id:randomUUID(),requestId,turn:1,role:'assistant',text,createdAt,reply:{version:1,kind:'reply',text,sources:[],handoff:null,conversationId,requestId,recordChange}}]});
 await enterSophia();
 const card=page.getByRole('region',{name:'Proposta: criar movimentações'});
 await expect(card.getByText('Atendimento presencial · Luciana Fictícia',{exact:true})).toHaveCount(1);
 await card.getByRole('button',{name:'Ver todos os dados de Atendimento presencial · Luciana Fictícia'}).click();
 await expect(card.getByText('Salário-maternidade (nova)')).toBeVisible();
 await card.getByRole('button',{name:'Criar 1 movimentação'}).click();
 await expect(card.locator('.sophia-record-item')).toContainText('Criada');
 await expect(card.getByRole('status').last()).toHaveText('1 movimentação criada.');
});
