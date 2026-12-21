import {test,expect,_electron,type ElectronApplication,type Page} from '@playwright/test';
import {createServer,type Server,type IncomingMessage,type ServerResponse} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,basename} from 'node:path';

test.describe.configure({timeout:90000});
const root=resolve(fileURLToPath(new URL('../',import.meta.url))),uid=(n:number)=>'50000000-0000-4000-8000-'+String(n).padStart(12,'0');
const person={id:uid(1),name:'Advogada Exemplo',unit:{id:uid(2),name:'Unidade'},sector:{id:uid(3),name:'Jurídico'},role:{id:uid(4),name:'Colaborador',code:'member'}};
const type={id:uid(5),name:'Petição inicial',hasBase:true},matter={id:uid(8),name:'Benefício de Prestação Continuada (BPC/LOAS)',area:'Previdenciário'},
 kase={id:uid(6),clientName:'Maria Fictícia da Silva',clientDocument:'90123456001',matterType:matter.name,lawsuitNumber:null,protocolNumber:'1234567890'};
const other={id:uid(70),name:'Bruno Exemplo'};
let server:Server,app:ElectronApplication,page:Page,directory:string,reads:number,uploads:{after:string|null;bytes:number}[],pleading:Record<string,any>|null,created:any,lists:Record<string,string>[],caseSearch:Record<string,string>[],caseWrites:Record<string,unknown>[],tasks:Record<string,any>[],followers:Record<string,any>[],taskLists:string[],dispatched:string[];
let drafts:Record<string,any>[],pending:Record<string,any>[];
let many=0,removal:Promise<void>|null=null;
const when='2026-12-18T14:00:00Z',row=()=>({...pleading,pendingCount:pending.filter(item=>!item.resolved).length,draftId:drafts[0]?.id??null,draftNumber:drafts[0]?.number??null});
const detail=()=>({pleading:row(),pending,drafts,knowledge:drafts.length?[{title:'BPC/LOAS: petição inicial',training:false},{title:'Preferências do escritório',training:true}]:[]});
/** The agents finish after a few readings of the page. */
function finish(){
 if(pleading?.situation!=='generating'||++reads<2)return;
 pleading.situation='reviewing';drafts=[{id:uid(20),number:1,origin:'generated',author:person.name,createdAt:when}];
 pending=[{id:uid(30),origin:'text',description:'cálculo do valor da causa',resolved:false,resolvedBy:null},{id:uid(31),origin:'note',description:'Há divergência quanto à profissão entre a procuração e o processo administrativo.',resolved:false,resolvedBy:null}];
}
const manyRow={caseId:kase.id,clientId:uid(7),clientDocument:kase.clientDocument,area:matter.area,matterTypeId:matter.id,matterType:matter.name,lawsuitNumber:null,protocolNumber:kase.protocolNumber,typeId:type.id,type:type.name,
 responsibleId:person.id,responsible:person.name,situation:'reviewing',errorCode:null,draftId:uid(20),draftNumber:1,pendingCount:0,status:'active',createdAt:new Date().toISOString(),updatedAt:when};
async function serve(request:IncomingMessage,response:ServerResponse){
 const url=new URL(request.url!,'http://fixture'),json=(value:unknown,status=200)=>{response.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(value));},done=()=>{response.writeHead(204).end();};
 const chunks:Buffer[]=[];for await(const chunk of request)chunks.push(chunk as Buffer);const body=Buffer.concat(chunks);
 if(url.pathname.startsWith('/auth/v1/token')){
  const payload=Buffer.from(JSON.stringify({sub:uid(9),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
  return json({access_token:'eyJhbGciOiJIUzI1NiJ9.'+payload+'.signature',refresh_token:'fixture',token_type:'bearer',expires_in:3600,user:{id:uid(9),email:'pessoa@example.com',aud:'authenticated',role:'authenticated'}});
 }
 if(url.pathname==='/rest/v1/rpc/get_my_profile')return json(person);
 const file=(n:number,title:string,name:string)=>({id:uid(n),client_id:uid(7),category:'process',case_id:kase.id,title,name,mime_type:'application/msword',byte_size:245760,status:'active',created_at:when,updated_at:when,uploaded_by:null,has_thumbnail:false});
 if(url.pathname==='/rest/v1/client_documents')return json([file(40,'Laudo médico','901.234.560-01 - Laudo médico.doc')]);
 if(url.pathname==='/rest/v1/case_references')return json([file(41,'Comprovante de residência em nome da mãe, com declaração de moradia e conta de energia','901.234.560-01 - Comprovante de residência.doc')]);
 const kinds=[{id:uid(80),name:'Solicitar documentos',pleading_action:null},{id:uid(81),name:'Redigir petição inicial',pleading_action:'creation'},{id:uid(82),name:'Corrigir petição inicial',pleading_action:'correction'}];
 if(url.pathname==='/rest/v1/task_type_options')return json(kinds.map(item=>({value:item.id,label:item.name})));
 if(url.pathname.startsWith('/v1/pleadings/tasks/')){const task=tasks.find(item=>url.pathname.endsWith(item.id))!;dispatched.push(task.task_type_id);
  return task.task_type_id===uid(82)?json({error:'pleading_nothing_to_correct'},409):json({id:uid(90)},201);}
 if(url.pathname==='/rest/v1/tasks'){
  const target=url.searchParams.get('id')?.slice(3),values=body.length?JSON.parse(body.toString()):{};
  if(request.method==='POST'){tasks.push({...values,id:uid(700+tasks.length),completed_at:null});return json({id:tasks.at(-1)!.id},201);}
  const task=tasks.find(item=>item.id===target);if(request.method==='DELETE')tasks=tasks.filter(item=>item!==task);else Object.assign(task!,values);return json([{id:target}]);
 }
 if(url.pathname==='/rest/v1/task_followers'){if(request.method==='POST'){followers.push(...JSON.parse(body.toString()));return json(null,201);}return json([]);}
 if(url.pathname==='/rest/v1/tasks_overview'){
  const view=(task:Record<string,any>)=>({...task,type:kinds.find(item=>item.id===task.task_type_id),pleading_id:null,created_at:when,updated_at:when,client:{id:uid(7),name:kase.clientName,document:kase.clientDocument},process:{protocol_number:kase.protocolNumber,lawsuit_number:null,matter_type:matter.name},
   responsible:{id:other.id,name:other.name},followers:followers.filter(item=>item.task_id===task.id).map(()=>({id:person.id,name:person.name})),author:{id:person.id,name:person.name}});
  const one=url.searchParams.get('id');if(one?.startsWith('eq.'))return json(view(tasks.find(item=>item.id===one.slice(3))!));
  taskLists.push(decodeURIComponent(url.search));const done=url.searchParams.get('completed');return json(tasks.filter(item=>!done||(done==='eq.true')===!!item.completed_at).map(view));
 }
 if(url.pathname==='/rest/v1/cases'&&request.method==='PATCH'){caseWrites.push(JSON.parse(body.toString()));return json([{id:uid(50)}]);}
 if(url.pathname==='/rest/v1/case_matter_types')return json([]);
 if(url.pathname==='/rest/v1/cases_overview'){
  const item=(n:number,client:string,protocol:string|null,lawsuit:string|null)=>({id:uid(n),status:'active',created_at:new Date().toISOString(),updated_at:when,protocol_number:protocol,lawsuit_number:lawsuit,notes:null,client:{id:uid(7),name:client,document:kase.clientDocument},
   practice_area:{id:uid(10),name:matter.area},matter_type:{id:matter.id,name:matter.name},secondary_matter_types:[],responsible:{id:person.id,name:person.name},phase:{id:uid(60),name:'Judicial',closes_case:false},step:{id:uid(61),name:'Preparação'}});
  if(url.searchParams.get('id')?.startsWith('eq.')){const row=item(50,'Maria Fictícia da Silva',null,'90001140020268130025');return json({...row,phase:{id:uid(63),name:'Encerramento',closes_case:true},step:{id:uid(64),name:'Arquivado'}});}
  return json([item(50,'Maria Fictícia da Silva',null,'90001140020268130025'),item(51,'João Fictício Pereira','9000974037',null),item(52,'Ana Fictícia Souza',null,null)]);
 }
 if(url.pathname==='/rest/v1/case_options')return json(url.searchParams.get('field')==='eq.phase'?[{value:uid(60),label:'Judicial'},{value:uid(63),label:'Encerramento'}]:url.searchParams.get('field')==='eq.step'&&url.searchParams.get('parent')==='eq.'+uid(63)?[{value:uid(64),label:'Arquivado'}]:url.searchParams.get('field')==='eq.responsible'?[{value:person.id,label:person.name},{value:other.id,label:other.name}]:url.searchParams.get('field')==='eq.practice_area'?[{value:uid(10),label:matter.area}]:url.searchParams.get('parent')==='eq.'+uid(10)?[{value:matter.id,label:matter.name}]:[]);
 if(url.pathname.startsWith('/v1/sophia/conversations'))return json({items:[],nextCursor:null});
 if(url.pathname==='/v1/pleadings/options')return json({options:[{value:type.id,label:type.name}],nextOffset:null});
 if(url.pathname==='/v1/pleadings/cases'){caseSearch.push(Object.fromEntries(url.searchParams));return json({options:[kase],nextOffset:null});}
 if(url.pathname==='/v1/pleadings'&&request.method==='POST'){
  created=JSON.parse(body.toString());reads=0;
  pleading={id:created.id,caseId:kase.id,clientId:uid(7),clientName:'Maria Fictícia da Silva',clientDocument:kase.clientDocument,area:matter.area,matterTypeId:matter.id,matterType:matter.name,lawsuitNumber:null,protocolNumber:kase.protocolNumber,typeId:type.id,type:type.name,responsibleId:person.id,
   responsible:person.name,situation:'generating',errorCode:null,status:'active',createdAt:new Date().toISOString(),updatedAt:when,instructions:created.instructions,concludedAt:null};
  return json(detail(),201);
 }
 if(url.pathname==='/v1/pleadings'){const asked=Object.fromEntries(url.searchParams);lists.push(asked);finish();
  if(many){await new Promise(done=>setTimeout(done,400));const start=Number(asked.after??0),rows=Array.from({length:many},(_,n)=>({...manyRow,id:uid(1000+n),clientName:`Cliente ${String(n+1).padStart(3,'0')}`}));return json({rows:rows.slice(start,start+100),nextCursor:start+100<many?String(start+100):null});}
  return json({rows:pleading&&asked.area===pleading.area&&(!asked.situation||asked.situation===pleading.situation)?[row()]:[],nextCursor:null});}
 if(url.pathname===`/v1/pleadings/drafts/${uid(20)}/content`){response.writeHead(200,{'content-disposition':"attachment; filename*=UTF-8''peca.docx"}).end('PK conteudo');return;}
 const resolved=/^\/v1\/pleadings\/pending\/(.+)$/.exec(url.pathname);
 if(resolved){pending.find(item=>item.id===resolved[1])!.resolved=JSON.parse(body.toString()).resolved;return done();}
 if(pleading&&url.pathname===`/v1/pleadings/${pleading.id}`){finish();return json(detail());}
 if(url.pathname.endsWith('/drafts')){uploads.push({after:url.searchParams.get('after'),bytes:body.length});drafts.unshift({id:uid(21),number:2,origin:'uploaded',author:person.name,createdAt:when});return done();}
 if(url.pathname.endsWith('/conclude')){pleading!.situation='concluded';return done();}
 if(url.pathname.endsWith('/delete')){if(removal)await removal;pleading=null;return done();}
 json({},404);
}
test.beforeEach(async()=>{
 reads=0;uploads=[];pleading=null;drafts=[];pending=[];created=null;lists=[];caseSearch=[];caseWrites=[];tasks=[];followers=[];taskLists=[];dispatched=[];many=0;removal=null;
 directory=await mkdtemp(join(root,'.cache/pleadings-ui-'));server=createServer((request,response)=>{void serve(request,response);});
 await new Promise<void>(ready=>server.listen(0,'127.0.0.1',ready));
 const address='http://127.0.0.1:'+(server.address() as {port:number}).port,environment:Record<string,string>={};
 for(const [key,value] of Object.entries(process.env))if(value!==undefined&&key!=='ELECTRON_RUN_AS_NODE'&&key!=='EDICT_DEV_SERVER_URL')environment[key]=value;
 app=await _electron.launch({args:[root],env:{...environment,EDICT_START_HIDDEN:'1',EDICT_USER_DATA_DIR:directory,SUPABASE_URL:address,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture'}});
 await app.evaluate(({},endpoint)=>{const native=globalThis.fetch;globalThis.fetch=(input,init)=>{const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
  return native(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',endpoint):input,init);};},address);
 page=await app.firstWindow();await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));await page.emulateMedia({reducedMotion:'reduce'});
 await page.getByLabel('E-mail corporativo').fill('pessoa@example.com');await page.getByLabel('Senha',{exact:true}).fill('fixture-password');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.getByRole('dialog',{name:'Chamar a Sophia pela voz?'}).getByRole('button',{name:'Agora não'}).click();
});
test.afterEach(async()=>{
 await app?.close();await new Promise<void>(closed=>server.close(()=>closed()));
 const target=resolve(directory);if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('pleadings-ui-'))throw new Error('Unexpected fixture directory.');
 await rm(target,{recursive:true,force:true});
});

test('a pleading goes from the request to the conclusion',async({},info)=>{
 await page.getByRole('button',{name:'Peças',exact:true}).click();
 await expect(page.getByText('Nenhuma peça criada neste mês.')).toBeVisible();
 await page.getByRole('button',{name:'Nova peça',exact:true}).click();
 const form=page.getByRole('dialog',{name:'Nova peça'}),send=form.getByRole('button',{name:'Escrever peça'});
 await expect(form.getByRole('combobox',{name:'Tipo de peça'})).toHaveValue(type.name);await expect(form.getByRole('combobox',{name:'Responsável que assina'})).toHaveValue(person.name);
 await expect(send).toBeDisabled();
 await form.getByRole('combobox',{name:/^Processo/}).fill('901.234');
 const option=page.getByRole('option',{name:/Maria Fictícia da Silva/});await expect(option).toContainText('901.234.560-01 · 1234567890 · '+matter.name);
 await expect.poll(()=>caseSearch.at(-1)).toMatchObject({search:'901.234',area:'Previdenciário'});await page.screenshot({path:info.outputPath('processo.png')});await option.click();
 await form.getByLabel('Orientação (opcional)').fill('Destacar o vínculo encerrado.');await page.screenshot({path:info.outputPath('nova.png')});
 // Every field is visible without scrolling, and the form fills the modal instead of leaving a gap.
 const room=await form.locator('.modal-body').evaluate(body=>{const style=getComputedStyle(body),content=body.firstElementChild!.getBoundingClientRect().height+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);return {scroll:body.scrollHeight-body.clientHeight,gap:body.clientHeight-content};});
 expect(room.scroll).toBeLessThanOrEqual(0);expect(room.gap).toBeLessThan(24);
 await send.click();
 const dialog=page.getByRole('region',{name:'Petição inicial de Maria Fictícia da Silva'});
 // Inside the pleading: the document, and the files of the process beside it.
 const status=dialog.locator('header').getByRole('status'),generate=dialog.getByRole('button',{name:'Gerar',exact:true}),download=dialog.getByRole('button',{name:'Baixar',exact:true}),conclude=dialog.getByRole('button',{name:'Concluir',exact:true});
 await expect(status).toHaveText('Petição inicial · Escrevendo…');for(const button of [generate,download,conclude])await expect(button).toBeDisabled();
 expect(created).toMatchObject({caseId:kase.id,typeId:type.id,responsibleId:person.id,instructions:'Destacar o vínculo encerrado.'});
 await expect(status).toHaveText('Petição inicial · Em conferência',{timeout:20000});
 const files=dialog.getByRole('complementary',{name:'Documentos do processo'});await expect(files.getByRole('listitem')).toHaveCount(2);
 // Icon buttons only; Concluir is the single one in the theme color.
 for(const button of [generate,download,conclude]){await expect(button).toBeEnabled();await expect(button).toHaveText('');}
 const paint=(button:typeof generate)=>button.evaluate(element=>getComputedStyle(element).backgroundColor);
 expect(await paint(generate)).toBe(await paint(download));expect(await paint(conclude)).not.toBe(await paint(download));
 await page.screenshot({path:info.outputPath('peca-escura.png')});
 for(const [name,width,height]of [['peca-clara',1366,768],['peca-estreita',820,768]] as const){
  await page.evaluate(()=>{document.documentElement.dataset.theme='light';});await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
  await expect.poll(()=>page.evaluate(()=>innerWidth)).toBe(width);expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);await page.screenshot({path:info.outputPath(name+'.png')});
 }
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1366,768));
 // Fixed block, with cards of one height whatever the size of the name.
 const heights=await files.getByRole('button').evaluateAll(cards=>cards.map(card=>card.getBoundingClientRect().height));expect(new Set(heights).size).toBe(1);expect(heights[0]).toBeGreaterThanOrEqual(80);
 await files.getByRole('button',{name:'Abrir Laudo médico'}).click();const viewer=page.getByRole('dialog',{name:/Laudo médico/});await expect(viewer).toBeVisible();await viewer.getByRole('button',{name:'Fechar modal'}).click();await expect(viewer).toHaveCount(0);
 const saved=join(directory,'baixada.docx');await app.evaluate(({dialog:native},path)=>{native.showSaveDialog=(async()=>({canceled:false,filePath:path})) as never;},saved);
 await download.click();await expect(page.getByText('Peça baixada.')).toBeVisible();expect(await readFile(saved,'utf8')).toBe('PK conteudo');
 await conclude.click();await page.getByRole('dialog',{name:'Concluir peça?'}).getByRole('button',{name:'Concluir',exact:true}).click();
 await expect(status).toHaveText('Petição inicial · Concluída');await expect(generate).toBeDisabled();await dialog.getByRole('button',{name:'Voltar às peças'}).click();
 const table=page.getByRole('table',{name:'Peças'});await expect(table.getByText('Concluída')).toBeVisible();await page.screenshot({path:info.outputPath('lista.png')});
 expect(await table.getByRole('columnheader').allInnerTexts()).toEqual(['Cliente','Processo','Peça','Responsável','Situação','Ações']);
 await expect(table.getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText('1234567890'+matter.name);
 // Each area has its tab and its own list; the filters follow the columns.
 await page.getByRole('link',{name:'Trabalhista',exact:true}).click();await expect(page.getByText('Nenhuma peça criada neste mês.')).toBeVisible();expect(lists.at(-1)!.area).toBe('Trabalhista');
 await page.getByRole('link',{name:'Previdenciário',exact:true}).click();await expect(table.getByText('Concluída')).toBeVisible();
 await page.getByRole('button',{name:'Filtros',exact:true}).click();const filters=page.getByRole('group',{name:'Filtros da tabela'});
 expect(await filters.locator('input').evaluateAll(items=>items.map(item=>item.getAttribute('placeholder')))).toEqual(['Nome, CPF/CNPJ ou número do processo','Tipo de ação','Peça','Responsável','Situação','Mês','Ano']);
 await filters.getByRole('combobox',{name:'Tipo de ação'}).click();await expect(page.getByRole('option',{name:matter.name})).toBeVisible();await page.keyboard.press('Escape');
 await filters.getByRole('combobox',{name:'Situação'}).click();await page.getByRole('option',{name:'Em conferência'}).click();await page.screenshot({path:info.outputPath('filtros.png')});
 await filters.getByRole('button',{name:'Aplicar'}).click();await expect(page.getByText('Nenhuma peça encontrada para estes filtros.')).toBeVisible();expect(lists.at(-1)).toMatchObject({area:'Previdenciário',situation:'reviewing'});
 await page.getByRole('button',{name:/^Filtros/}).click();await filters.getByRole('button',{name:'Limpar filtros'}).click();await page.keyboard.press('Escape');await expect(table.getByText('Concluída')).toBeVisible();
 await table.getByRole('button',{name:/^Excluir /}).click();await page.getByRole('dialog',{name:'Excluir peça?'}).getByRole('button',{name:'Excluir definitivamente'}).click();
 await expect(page.getByText('Nenhuma peça criada neste mês.')).toBeVisible();
});

test('the table loads as every other page: 100 at a time, skeletons, remembered filters and row feedback',async()=>{
 many=130;await page.getByRole('button',{name:'Peças',exact:true}).click();
 const table=page.getByRole('table',{name:'Peças'}),rows=table.locator('tbody .data-row'),placeholders=table.locator('.data-skeleton-body tr');
 await expect(placeholders).toHaveCount(20);await expect(rows).toHaveCount(100);await expect(placeholders).toHaveCount(0);
 // The next page is read only near the end, with one placeholder row, and nothing is asked again after the last one.
 expect(lists.filter(item=>item.after)).toHaveLength(0);
 await page.locator('.data-viewport').evaluate(element=>{element.scrollTop=element.scrollHeight;});await expect(placeholders).toHaveCount(1);await expect(rows).toHaveCount(130);
 expect(lists.filter(item=>item.after).map(item=>item.after)).toEqual(['100']);await expect(page.getByRole('button',{name:'Carregar mais'})).toHaveCount(0);
 // Changing tabs and coming back keeps the rows and the scroll, without another reading.
 const area=()=>lists.filter(item=>item.area===matter.area).length,read=area(),position=await page.locator('.data-viewport').evaluate(element=>element.scrollTop);
 await page.getByRole('link',{name:'Consumidor',exact:true}).click();await expect(page.getByText('Nenhuma peça criada neste mês.')).toBeVisible();
 await page.getByRole('link',{name:'Previdenciário',exact:true}).click();await expect(rows).toHaveCount(130);expect(area()).toBe(read);
 await expect.poll(()=>page.locator('.data-viewport').evaluate(element=>element.scrollTop)).toBe(position);
 // Only the affected row shows the placeholder while it is removed.
 let release=()=>{};removal=new Promise(done=>{release=done;});
 await table.getByRole('button',{name:'Excluir Petição inicial de Cliente 130'}).click();await page.getByRole('dialog',{name:'Excluir peça?'}).getByRole('button',{name:'Excluir definitivamente'}).click();
 await expect(table.locator('.data-row[aria-busy="true"]')).toHaveCount(1);release();await expect(rows).toHaveCount(129);
});

test('Processos shows whose process it is, its number and what is being done, without repeated labels',async({},info)=>{
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1120,720));await page.evaluate(()=>{document.documentElement.dataset.theme='light';});
 await page.getByRole('button',{name:'Processos',exact:true}).click();
 const table=page.getByRole('table',{name:'Processos'});await expect(table.locator('tbody .data-row')).toHaveCount(3);
 expect(await table.getByRole('columnheader').allInnerTexts()).toEqual(['Cliente','Processo','Tipo de ação','Responsável','Fase','Etapa','Ações']);
 const cells=(row:number)=>table.locator('tbody .data-row').nth(row).getByRole('cell').allInnerTexts();
 expect((await cells(0)).slice(0,6)).toEqual(['Maria Fictícia da Silva','9000114-00.2026.8.13.0025',matter.name,person.name,'Judicial','Preparação']);
 expect((await cells(1))[1]).toBe('9000974037');expect((await cells(2))[1]).toBe('Sem número');
 expect(await page.locator('.data-viewport').evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(0);await page.screenshot({path:info.outputPath('processos.png')});
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 expect(await page.getByRole('group',{name:'Filtros da tabela'}).locator('input').evaluateAll(items=>items.map(item=>item.getAttribute('placeholder')))).toEqual(['Nome, CPF/CNPJ ou número do processo','Área','Tipo de ação principal','Responsável','Fase','Etapa','Status','Mês','Ano']);
 await page.keyboard.press('Escape');
 // The phase and the step are fields of the process; there is no separate Andamento.
 await expect(table.getByRole('button',{name:/^Andamento/})).toHaveCount(0);
 await table.getByRole('button',{name:/^Editar /}).first().click();const form=page.getByRole('dialog',{name:'Processo'});
 await expect(form.getByRole('combobox',{name:'Fase'})).toHaveValue('Judicial');await expect(form.getByRole('combobox',{name:'Etapa'})).toHaveValue('Preparação');await page.screenshot({path:info.outputPath('processo-editar.png')});
 await form.getByRole('combobox',{name:'Fase'}).click();await page.getByRole('option',{name:'Encerramento'}).click();await expect(form.getByRole('combobox',{name:'Etapa'})).toHaveValue('');
 await form.getByRole('combobox',{name:'Etapa'}).click();await page.getByRole('option',{name:'Arquivado'}).click();expect(await form.locator('legend').allInnerTexts()).toEqual(['Cliente e processo','Área e tipo de ação','Andamento']);await form.getByLabel('Anotações').fill('Aguardando a perícia.');await page.screenshot({path:info.outputPath('processo-andamento.png')});
 await form.getByRole('button',{name:'Salvar'}).click();await expect(form).toHaveCount(0);
 expect(caseWrites).toEqual([expect.objectContaining({step_id:uid(64),notes:'Aguardando a perícia.'})]);await expect(table.locator('tbody .data-row').first()).toContainText('Arquivado');
});

test('Tarefas: a task of a process is created, late ones stand out, and it is concluded',async({},info)=>{
 const iso=(days:number)=>new Date(Date.now()-3*3600000+days*86400000).toISOString().slice(0,10),br=(value:string)=>value.split('-').reverse().join('/');
 tasks=[{id:uid(690),case_id:kase.id,task_type_id:uid(80),description:'Cobrar o RG',starts_on:iso(-9),due_on:iso(-2),completed_at:null,responsible_user_id:other.id}];
 await page.evaluate(()=>{document.documentElement.dataset.theme='light';});await page.getByRole('button',{name:'Tarefas',exact:true}).click();
 const table=page.getByRole('table',{name:'Tarefas'}),rows=table.locator('tbody .data-row');await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText('Atrasada');
 expect(await table.getByRole('columnheader').allInnerTexts()).toEqual(['Cliente','Processo','Tarefa','Responsável','Início','Prazo','Ações']);
 // Open tasks until the end of the month, so the late ones of earlier months are not hidden.
 expect(taskLists[0]).toContain('completed=eq.false');expect(taskLists[0]).toMatch(/due_on=lt\.\d{4}-\d{2}-01/);expect(taskLists[0]).not.toContain('due_on=gte');
 await page.getByRole('button',{name:'Nova tarefa',exact:true}).click();const form=page.getByRole('dialog',{name:'Tarefa',exact:true}),save=form.getByRole('button',{name:'Salvar'});
 await save.click();await expect(page.getByText('Escolha a tarefa.')).toBeVisible();
 await form.getByRole('combobox',{name:'Tarefa'}).click();await page.getByRole('option',{name:'Redigir petição inicial'}).click();
 await form.getByRole('combobox',{name:/^Processo/}).click();await page.getByRole('option',{name:/Maria Fictícia da Silva/}).click();
 await form.getByLabel('Anotação (opcional)').fill('Cobrar o laudo médico');
 await form.getByRole('combobox',{name:'Responsável'}).click();await page.getByRole('option',{name:other.name}).click();
 await form.getByRole('combobox',{name:'Acompanhantes'}).click();await expect(page.getByRole('option',{name:other.name})).toHaveCount(0);await page.getByRole('option',{name:person.name}).click();await page.keyboard.press('Escape');
 await expect(form.getByLabel('Início')).toHaveValue(br(iso(0)));await form.getByLabel('Prazo').fill(br(iso(-1)));await save.click();await expect(page.getByText('O prazo não pode ser antes do início.')).toBeVisible();
 await form.getByLabel('Prazo').fill(br(iso(0)));await page.screenshot({path:info.outputPath('tarefa.png')});await save.click();await expect(form).toHaveCount(0);
 expect(tasks.at(-1)).toMatchObject({case_id:kase.id,task_type_id:uid(81),description:'Cobrar o laudo médico',responsible_user_id:other.id,starts_on:iso(0),due_on:iso(0)});expect(followers).toEqual([{task_id:tasks.at(-1)!.id,user_id:person.id}]);
 // A task of a pleading puts it in the queue; when it cannot start, the task stays and the reason is told.
 await expect(page.getByText('Tarefa salva. A peça entrou na fila de Peças.')).toBeVisible();expect(dispatched).toEqual([uid(81)]);
 await expect(rows).toHaveCount(2);expect(await page.locator('.data-viewport').evaluate(element=>element.scrollWidth-element.clientWidth)).toBeLessThanOrEqual(0);await page.screenshot({path:info.outputPath('tarefas.png')});
 await rows.filter({hasText:'Cobrar o laudo'}).getByRole('button',{name:/^Concluir/}).click();await expect(rows).toHaveCount(1);
 await page.getByRole('button',{name:'Filtros',exact:true}).click();const filters=page.getByRole('group',{name:'Filtros da tabela'});
 expect(await filters.locator('input').evaluateAll(items=>items.map(item=>item.getAttribute('placeholder')))).toEqual(['Nome, CPF/CNPJ ou número do processo','Tarefa','Responsável','Mostrar','Mês','Ano']);
 await filters.getByRole('combobox',{name:'Mostrar'}).click();await page.getByRole('option',{name:'Concluídas'}).click();await filters.getByRole('button',{name:'Aplicar'}).click();await expect(rows).toHaveCount(1);await expect(rows.first()).toContainText('Concluída em');
 await rows.first().getByRole('button',{name:/^Excluir/}).click();await page.getByRole('dialog',{name:'Excluir tarefa?'}).getByRole('button',{name:'Excluir definitivamente'}).click();await expect(rows).toHaveCount(0);
 await page.getByRole('button',{name:'Nova tarefa',exact:true}).click();await form.getByRole('combobox',{name:'Tarefa'}).click();await page.getByRole('option',{name:'Corrigir petição inicial'}).click();
 await form.getByRole('combobox',{name:/^Processo/}).click();await page.getByRole('option',{name:/Maria Fictícia da Silva/}).click();await form.getByRole('combobox',{name:'Responsável'}).click();await page.getByRole('option',{name:other.name}).click();
 await form.getByLabel('Prazo').fill(br(iso(3)));await save.click();await expect(page.getByText(/A tarefa foi salva, mas a peça não entrou na fila\. Este processo não tem uma peça deste tipo/)).toBeVisible();expect(tasks).toHaveLength(2);
});
