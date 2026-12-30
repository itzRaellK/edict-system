/**
 * Screenshots and GIF frames for the root README, taken from the real desktop app over a fixture server.
 * Every person, document and number here is fictitious: nothing comes from the database.
 * Run: npx playwright test -c scripts/readme-media (after npm run build), then python scripts/readme-media/gif.py.
 */
import {test,expect,_electron,type ElectronApplication,type Page} from '@playwright/test';
import {createServer,type Server,type IncomingMessage,type ServerResponse} from 'node:http';
import {Readable} from 'node:stream';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import type {AddressInfo} from 'node:net';
import {resetSophiaFixture,serveSophiaFixture,delaySophiaFixture} from '../../tests/sophia-fixture';
import {resetMessagingFixture,serveMessagingFixture} from '../../tests/messaging-fixture';

test.describe.configure({timeout:180_000});
const app=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const assets=resolve(app,'../docs/reference/assets/readme');
const frames=resolve(app,'.cache/readme-frames');
const uid=(n:number)=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const now=Date.now(),ago=(minutes:number)=>new Date(now-minutes*60_000).toISOString();
const profile={id:uid(1),name:'Ana Fictícia Lima',unit:{id:uid(2),name:'Unidade Centro'},sector:{id:uid(3),name:'Jurídico'},role:{id:uid(4),name:'Administrador',code:'admin'}};
const person=(id:number,name:string)=>({id:uid(id),name});

const QUESTION='Quais processos da Maria Fictícia da Silva estão aguardando perícia?';
const ANSWER=[
 'A Maria Fictícia da Silva tem dois processos em andamento, e um deles está aguardando perícia.',
 '**BPC/LOAS à pessoa com deficiência** (nº 0001234-56.2026.4.01.3813) está na fase Judicial, etapa Perícia médica designada. A perícia está marcada para 14/01/2027, e o laudo particular de ortopedia já está na pasta do processo.',
 '**Auxílio por incapacidade temporária** (protocolo 1234567890) segue na fase Administrativa, etapa Análise do INSS, sem perícia marcada.',
 'Quer que eu prepare a lista de documentos para levar à perícia?',
].join('\n\n');

const clients=[
 ['Maria Fictícia da Silva','52998224725','Centro','Belo Horizonte - MG','Indicação'],
 ['João Exemplo Pereira','11144477735','Savassi','Belo Horizonte - MG','Site'],
 ['Comércio Fictício Ltda','11222333000181','Distrito Industrial','Contagem - MG',null],
 ['Helena Teste Rocha','39053344705','Pituba','Salvador - BA','Comercial externo'],
 ['Carlos Modelo Souza','12345678909','Jardim da Penha','Vitória - ES','Indicação'],
 ['Rita Fictícia Alves','98765432100','Centro','Uberlândia - MG','Site'],
 ['Pedro Exemplo Nunes','45678912364','Barra','Salvador - BA',null],
 ['Lúcia Teste Moreira','23456789173','Funcionários','Belo Horizonte - MG','Comercial online'],
].map(([name,document,neighborhood,city,origin],index)=>({id:uid(100+index),person_type:document!.length===14?'company':'individual',name,document,neighborhood,city,
 origin:origin?{id:uid(150+index),name:origin}:null,lead_id:null,status:'active',created_at:ago(60*24*(index+3)),updated_at:ago(37*(index+1))}));

const phases={adm:{id:uid(201),name:'Administrativo',closes_case:false},jud:{id:uid(202),name:'Judicial',closes_case:false}};
const area=person(210,'Previdenciário'),consumer=person(211,'Consumidor');
const cases=[
 [0,'BPC/LOAS à pessoa com deficiência','00012345620264013813',null,'jud','Perícia médica designada','Ana Fictícia Lima'],
 [0,'Auxílio por incapacidade temporária',null,'1234567890','adm','Análise do INSS','Bruno Exemplo Costa'],
 [1,'Aposentadoria por idade rural',null,'2345678901','adm','Exigência cumprida','Ana Fictícia Lima'],
 [3,'BPC/LOAS à pessoa idosa','00045678920264013300',null,'jud','Aguardando sentença','Carla Teste Ramos'],
 [4,'Pensão por morte',null,null,'adm','Documentação','Bruno Exemplo Costa'],
 [5,'Salário-maternidade','00078912320264013803',null,'jud','Audiência marcada','Carla Teste Ramos'],
 [2,'Cobrança indevida',null,null,'adm','Notificação extrajudicial','Ana Fictícia Lima'],
].map(([client,matter,lawsuit,protocol,phase,step,responsible],index)=>{const c=clients[client as number];return {id:uid(300+index),status:'active',created_at:ago(60*24*(index+5)),updated_at:ago(90*(index+1)),
 protocol_number:protocol,lawsuit_number:lawsuit,notes:null,client:{id:c.id,name:c.name,document:c.document},practice_area:matter==='Cobrança indevida'?consumer:area,
 matter_type:person(320+index,matter as string),secondary_matter_types:[],responsible:person(340+index,responsible as string),phase:phases[phase as 'adm'|'jud'],step:person(360+index,step as string)};});

const events=[
 ['customers.client_created','created','customers.clients','Helena Teste Rocha','Ana Fictícia Lima',4],
 ['matters.case_updated','updated','matters.cases','BPC/LOAS à pessoa com deficiência','Ana Fictícia Lima',11],
 ['documents.client_document_uploaded','created','documents.documents','111.444.777-35 - RG','Bruno Exemplo Costa',26],
 ['pleadings.generation_completed','updated','pleadings.pleadings','Petição inicial · BPC/LOAS',null,48],
 ['customers.lead_created','created','customers.leads','Rita Fictícia Alves','Carla Teste Ramos',75],
 ['runpod.pod_start','updated','runpod.pods','Leitura de documentos','Ana Fictícia Lima',130],
 ['sophia.memory_confirmed','updated','sophia.memories','Memória do escritório','Bruno Exemplo Costa',190],
 ['matters.case_created','created','matters.cases','Salário-maternidade','Carla Teste Ramos',260],
].map(([event_type,action,source,record_label,actor,minutes],index)=>({id:uid(400+index),occurred_at:ago(minutes as number),event_type,action,source,record_id:uid(450+index),
 notes:action==='created'?'insert':'update',actor:actor?person(470+index,actor as string):null,record_label}));

function json(response:ServerResponse,value:unknown){response.setHeader('content-type','application/json');response.end(JSON.stringify(value));}
async function body(request:IncomingMessage){let raw='';for await(const chunk of request)raw+=chunk;return raw;}

/** The Sophia fixture answers every question with the same placeholder; for the README it gives a real-looking answer instead. */
async function sophia(request:IncomingMessage,response:ServerResponse){
 const raw=await body(request);
 const copy=Object.assign(Readable.from(raw?[raw]:[]),{url:request.url,method:request.method,headers:request.headers}) as unknown as IncomingMessage;
 const end=response.end.bind(response);
 (response as any).end=(chunk?:any,...rest:any[])=>end(typeof chunk==='string'?chunk.replaceAll('Resposta de integração da interface.',JSON.stringify(ANSWER).slice(1,-1)):chunk,...rest);
 await serveSophiaFixture(copy,response);
}

async function serve(request:IncomingMessage,response:ServerResponse){
 const url=new URL(request.url!,'http://fixture'),path=url.pathname;
 if(path.startsWith('/v1/messaging/'))return serveMessagingFixture(request,response);
 if(path.startsWith('/v1/sophia/')||path.startsWith('/v1/documents'))return sophia(request,response);
 if(path.startsWith('/auth/v1/token')){
  await body(request);const payload=Buffer.from(JSON.stringify({sub:profile.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  return json(response,{access_token:'eyJhbGciOiJIUzI1NiJ9.'+payload+'.signature',refresh_token:'fixture',token_type:'bearer',expires_in:3600,
   user:{id:profile.id,email:'ana@example.com',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:ago(1)}});
 }
 if(path.startsWith('/auth/v1/logout')){response.writeHead(204).end();return;}
 if(path==='/rest/v1/rpc/get_my_profile')return json(response,profile);
 if(path==='/rest/v1/rpc/unread_count')return json(response,3);
 if(path==='/rest/v1/clients_overview')return json(response,clients);
 if(path==='/rest/v1/cases_overview')return json(response,cases);
 if(path==='/rest/v1/events_overview')return json(response,events);
 if(path==='/rest/v1/rpc/event_counts'){
  const {p_from}=JSON.parse(await body(request)||'{}');const start=new Date(String(p_from).slice(0,10)+'T12:00:00Z');
  return json(response,Array.from({length:30},(_,day)=>({bucket:new Date(start.getTime()+day*86_400_000).toISOString().slice(0,10),total:[18,24,31,22,9,4,27,35,29,41,38,12,6,33,44,39,47,36,15,8,42,51,46,39,55,21,10,48,57,52][day],failed:0})));
 }
 if(path==='/rest/v1/rpc/summary')return json(response,{open_issues:0,occurrences:0,issues_in_period:0,people:3});
 if(request.method==='GET'&&path.startsWith('/rest/v1/'))return json(response,[]);
 if(path.startsWith('/rest/v1/')){await body(request);return json(response,null);}
 response.writeHead(404).end('{}');
}

let server:Server,endpoint:string,electron:ElectronApplication,page:Page;
test.beforeAll(async()=>{
 server=createServer((request,response)=>{serve(request,response).catch(()=>{if(!response.headersSent)response.writeHead(500);response.end('{}');});});
 await new Promise<void>(done=>server.listen(0,'127.0.0.1',done));
 endpoint='http://127.0.0.1:'+(server.address() as AddressInfo).port;
 await mkdir(assets,{recursive:true});await rm(frames,{recursive:true,force:true});await mkdir(frames,{recursive:true});
});
test.afterAll(async()=>{await electron?.close();await new Promise<void>(done=>server.close(()=>done()));});

async function launch(theme='dark-gray'){
 const env:Record<string,string>={};for(const [name,value] of Object.entries(process.env))if(value!==undefined&&name!=='ELECTRON_RUN_AS_NODE')env[name]=value;
 electron=await _electron.launch({args:[app],env:{...env,SUPABASE_URL:endpoint,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture',EDICT_START_HIDDEN:'1',
  EDICT_USER_DATA_DIR:join(app,'.cache/test-profiles','readme-'+process.pid+'-'+theme)}});
 await electron.evaluate(({},address)=>{const nativeFetch=globalThis.fetch;globalThis.fetch=(input,init)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
  return nativeFetch(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',address):input,init);};},endpoint);
 page=await electron.firstWindow();
 await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
 await page.setViewportSize({width:1440,height:860});
 await expect(page.getByRole('heading',{name:'Entrar',exact:true})).toBeVisible();
}
const theme=(name:string)=>page.evaluate(next=>{document.documentElement.dataset.theme=next;},name);
const settle=(ms=900)=>page.waitForTimeout(ms);
const shot=(name:string)=>page.screenshot({path:join(assets,name+'.png')});
async function enter(){
 await page.getByLabel('E-mail corporativo').fill('ana@example.com');
 await page.getByLabel('Senha',{exact:true}).fill('senha de demonstração');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(page.getByLabel('Mensagem para a Sophia')).toBeVisible();
 const prompt=page.getByRole('dialog',{name:'Chamar a Sophia pela voz?'});
 await prompt.getByRole('button',{name:'Agora não'}).click();await expect(prompt).toBeHidden();
}
/** Frames from the DevTools screencast while `action` runs, each named by its time so the GIF keeps the real pace. */
async function record(name:string,action:()=>Promise<void>,tail=1500){
 const folder=join(frames,name);await mkdir(folder,{recursive:true});
 const cdp=await page.context().newCDPSession(page);let first:number|undefined;const writes:Promise<void>[]=[];
 cdp.on('Page.screencastFrame',frame=>{
  const at=(frame.metadata.timestamp??Date.now()/1000)*1000;first??=at;
  writes.push(writeFile(join(folder,String(Math.round(at-first)).padStart(7,'0')+'.jpg'),Buffer.from(frame.data,'base64')));
  cdp.send('Page.screencastFrameAck',{sessionId:frame.sessionId}).catch(()=>{});
 });
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,everyNthFrame:1});
 await action();await page.waitForTimeout(tail);
 await cdp.send('Page.stopScreencast');await Promise.all(writes);await cdp.detach();
}

test('README media',async()=>{
 resetSophiaFixture();resetMessagingFixture();
 await launch();
 await settle(1500);await shot('login-dark-gray');
 await theme('light');await settle(1500);await shot('login-light');await theme('dark-gray');await settle(600);

 await enter();await settle();
 const composer=page.getByLabel('Mensagem para a Sophia');
 delaySophiaFixture(2600);
 await record('sophia',async()=>{
  await composer.pressSequentially(QUESTION,{delay:28});
  await page.getByRole('button',{name:'Enviar mensagem',exact:true}).click();
  await expect(page.getByText('Quer que eu prepare a lista de documentos para levar à perícia?')).toBeVisible({timeout:15_000});
 },2200);
 delaySophiaFixture(0);
 await shot('inicio-sophia');

 await record('themes',async()=>{
  const palette=page.getByRole('button',{name:'Alternar tema',exact:true}).first();
  for(let index=0;index<3;index++){await palette.click();await page.waitForTimeout(1400);}
 },400);

 for(const [hash,name,ready] of [
  ['#/conversas','conversas',async()=>{await page.getByRole('button',{name:/Marina Costa/}).first().click();await expect(page.locator('.messaging-thread-title')).toContainText('Marina Costa');}],
  ['#/clientes','clientes',()=>expect(page.getByRole('cell',{name:'Maria Fictícia da Silva'}).first()).toBeVisible()],
  ['#/processos','processos',()=>expect(page.getByRole('cell',{name:'Perícia médica designada'}).first()).toBeVisible()],
  ['#/auditoria','auditoria',()=>expect(page.getByRole('cell',{name:/Helena Teste Rocha/}).first()).toBeVisible()],
 ] as const){
  await page.evaluate(next=>{location.hash=next;},hash);await ready();await settle(1200);await shot(name);
 }
 await theme('light');await page.evaluate(()=>{location.hash='#/processos';});await settle(1500);await shot('processos-light');
});
