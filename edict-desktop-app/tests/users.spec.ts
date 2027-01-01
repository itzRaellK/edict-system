import {test,expect,_electron,type ElectronApplication,type Page} from '@playwright/test';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer,type Server} from 'node:http';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,basename} from 'node:path';
import {documentTypeWrites} from './document-types-fixture';
import {resetUsers,serveUsers,userCalls,userRows,uid,userFields,delayUserReads,completedUserReads,delayUserOperation,integrationRows,catalogRows,seedCatalogs,role,profile,profileReadCount} from './users-fixture';

test.describe.configure({timeout:60000});
const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
let app:ElectronApplication,page:Page,server:Server,directory:string,address:string;
let rejectLastSettingsAccess:boolean;
test.beforeEach(async()=>{
 resetUsers();
 rejectLastSettingsAccess=false;
 directory=await mkdtemp(join(root,'.cache/users-ui-'));
 server=createServer((request,response)=>{
  if(rejectLastSettingsAccess&&request.method==='PATCH'&&request.url?.startsWith('/rest/v1/users?')){
   response.writeHead(400,{'content-type':'application/json'}).end(JSON.stringify({code:'23514',message:'last_settings_access'}));
   return;
  }
  void serveUsers(request,response);
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 address='http://127.0.0.1:'+(server.address() as {port:number}).port;
 const environment:Record<string,string>={};
 for(const [key,value] of Object.entries(process.env))if(value!==undefined&&key!=='ELECTRON_RUN_AS_NODE'&&key!=='EDICT_DEV_SERVER_URL')environment[key]=value;
 app=await _electron.launch({args:[root],env:{...environment,EDICT_START_HIDDEN:'1',EDICT_USER_DATA_DIR:directory,SUPABASE_URL:address,SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture'}});
 await app.evaluate(({},endpoint)=>{
  const nativeFetch=globalThis.fetch;
  globalThis.fetch=(input,init)=>{
   const url=typeof input==='string'?input:input instanceof URL?input.toString():input.url;
   if(url.startsWith('https://viacep.com.br/'))return Promise.resolve(new Response(JSON.stringify({cep:'01001-000',logradouro:'Rua Exemplo',bairro:'Centro',ibge:'3550308',uf:'SP'}),{status:200,headers:{'content-type':'application/json'}}));
   return nativeFetch(url.startsWith('http://127.0.0.1:3100/')?url.replace('http://127.0.0.1:3100',endpoint):input,init);
  };
 },address);
 page=await app.firstWindow();
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
});
test.afterEach(async()=>{
 await app?.close();await new Promise<void>(resolve=>server.close(()=>resolve()));
 const target=resolve(directory);
 if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('users-ui-'))throw new Error('Unexpected fixture directory.');
 await rm(target,{recursive:true,force:true});
});
async function login(){
 await page.getByLabel('E-mail corporativo').fill('admin@example.com');
 await page.getByLabel('Senha',{exact:true}).fill('fixture-password');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await expect(page.getByRole('button',{name:'Configurações',exact:true})).toBeVisible();
 await page.getByRole('dialog',{name:'Chamar a Sophia pela voz?'}).getByRole('button',{name:'Agora não'}).click();
}
async function openUsers(){
 await login();await page.getByRole('button',{name:'Configurações',exact:true}).click();
 await page.getByRole('link',{name:'Usuários',exact:true}).click();
 await expect(page.getByRole('table',{name:'Usuários'})).toBeVisible();
}
async function choose(label:string,name:string){
 await page.getByRole('combobox',{name:label,exact:true}).click();
 await page.getByRole('option',{name,exact:true}).click();
}

test('a stale user edit keeps its draft until the current record is reloaded',async()=>{
 await openUsers();
 await page.getByRole('button',{name:'Editar Colaborador 001',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Usuário',exact:true});
 const name=modal.getByRole('textbox',{name:'Nome',exact:true});
 await expect(name).toHaveValue('Colaborador 001');
 await name.fill('Alteração local');
 const current=userRows.find(row=>row.id===uid(1))!;
 current.name='Alteração em outra sessão';
 current.updated_at='2026-12-31T12:00:00Z';
 userFields.get(current.id)!.name=current.name;
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.getByText('O cadastro foi alterado em outra sessão. Recarregue o cadastro para continuar.')).toBeVisible();
 await expect(name).toHaveValue('Alteração local');
 await modal.getByRole('button',{name:'Recarregar cadastro',exact:true}).click();
 await expect(name).toHaveValue('Alteração em outra sessão');
});

test('shows the last Settings access rejection without changing the user row',async()=>{
 await openUsers();
 rejectLastSettingsAccess=true;
 const inactivate=page.getByRole('button',{name:'Inativar Colaborador 001',exact:true});
 await inactivate.click();
 await expect(page.getByText('Essa é a última pessoa com acesso a Configurações.',{exact:true})).toBeVisible();
 await expect(inactivate).toBeEnabled();
});

test('allows changing your own role when another person retains Settings access',async()=>{
 const self={...userRows[0],id:profile.id,has_access:true,role:profile.role};
 userRows[0]=self;
 userFields.set(self.id,{...userFields.get(uid(1))!,role_id:self.role.id});
 await openUsers();
 const dialog=page.getByRole('dialog',{name:'Usuário',exact:true});
 await page.getByRole('button',{name:'Editar Colaborador 001',exact:true}).click();
 await choose('Papel','Colaborador');
 const save=dialog.getByRole('button',{name:'Salvar',exact:true});
 rejectLastSettingsAccess=true;
 await save.click();
 await expect(page.getByText('Essa é a última pessoa com acesso a Configurações.',{exact:true})).toBeVisible();
 await expect(dialog).toBeVisible();
 rejectLastSettingsAccess=false;
 await save.click();
 await expect(dialog).not.toBeVisible();
 expect(userFields.get(self.id)?.role_id).toBe(role.id);
});

test('users reuses settings, edits in a fixed modal and reconciles only changed rows',async()=>{
 test.setTimeout(60000);await page.emulateMedia({reducedMotion:'reduce'});
 await openUsers();
 await expect(page.locator('.data-row')).toHaveCount(3);
 expect(userCalls.some(call=>call.operation==='get_user')).toBe(false);
 await page.locator('[data-row-key="'+uid(1)+'"]').evaluate(element=>element.setAttribute('data-preserved','yes'));
 const lists=()=>userCalls.filter(call=>call.operation==='list_users').length;
 const initial=lists();
 await page.getByRole('button',{name:'Novo usuário',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Usuário',exact:true});
 const original=await modal.boundingBox();
 await page.getByRole('textbox',{name:'Nome',exact:true}).fill('Pessoa Nova');
 await modal.getByRole('textbox',{name:'E-mail corporativo',exact:true}).fill('nova@example.com');
 await modal.getByRole('combobox',{name:'Unidade',exact:true}).click();
 await expect(modal.getByRole('option',{name:'Vazio',exact:true})).toBeVisible();
 expect(await page.locator('.searchable-options').evaluate(element=>!!element.closest('dialog'))).toBe(true);
 await modal.getByRole('option',{name:'Unidade A',exact:true}).click();
 await choose('Setor','Setor A');await choose('Papel','Colaborador');
 await modal.getByRole('checkbox',{name:'Gestor da unidade',exact:true}).check();
 await choose('Unidade','Unidade B');
 await expect(modal.getByRole('checkbox',{name:'Gestor da unidade',exact:true})).not.toBeChecked();
 const later=await modal.boundingBox();
 expect(later?.height).toBe(original?.height);
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(modal).not.toBeVisible();
 await expect(page.locator('.data-row')).toHaveCount(4);
 await expect(page.locator('[data-row-key="'+uid(1)+'"]')).toHaveAttribute('data-preserved','yes');
 expect(lists()).toBe(initial);
 await page.getByRole('button',{name:'Editar Pessoa Nova',exact:true}).click();
 await expect(modal.getByRole('textbox',{name:'Nome',exact:true})).toHaveValue('Pessoa Nova');
 await modal.getByRole('textbox',{name:'Nome',exact:true}).fill('Pessoa Atualizada');
 await modal.getByRole('textbox',{name:'CPF',exact:true}).fill('12345678909');
 await expect(modal.getByRole('textbox',{name:'CPF',exact:true})).toHaveValue('123.456.789-09');
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.getByRole('button',{name:'Inativar Pessoa Atualizada',exact:true})).toBeVisible();
 expect([...userFields.values()].some(fields=>fields.name==='Pessoa Atualizada'&&fields.cpf==='12345678909')).toBe(true);
 await page.getByRole('button',{name:'Inativar Pessoa Atualizada',exact:true}).click();
 const updated=page.locator('.data-row').filter({hasText:'Pessoa Atualizada'});
 await expect(updated.locator('.status-chip')).toHaveAttribute('data-status','inactive');
 await page.getByRole('button',{name:'Ativar Pessoa Atualizada',exact:true}).click();
 await expect(updated.locator('.status-chip')).toHaveAttribute('data-status','active');
 await page.getByRole('button',{name:'Excluir Pessoa Atualizada',exact:true}).click();
 await page.getByRole('dialog',{name:'Excluir usuário?'}).getByRole('button',{name:'Cancelar',exact:true}).click();
 expect(userCalls.filter(call=>call.operation==='delete_user')).toHaveLength(0);
 await page.getByRole('button',{name:'Excluir Pessoa Atualizada',exact:true}).click();
 await page.getByRole('button',{name:'Excluir definitivamente',exact:true}).click();
 await expect(page.locator('.data-row')).toHaveCount(3);expect(lists()).toBe(initial);
});

test('users pages 100 rows, searches the typed name and applies or clears filters explicitly',async()=>{
 resetUsers(104);await openUsers();
 await expect(page.locator('.data-row')).toHaveCount(100);
 await page.locator('.data-viewport').evaluate(element=>element.scrollTop=element.scrollHeight);
 await expect(page.locator('.data-row')).toHaveCount(104);
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 // Nome is typed freely: nothing is requested until Aplicar or Enter.
 const lists=userCalls.filter(call=>call.operation==='list_users').length;
 const name=page.getByRole('searchbox',{name:'Nome, CPF ou e-mail',exact:true});await name.fill('colaborador 001');
 expect(userCalls.filter(call=>call.operation==='list_users')).toHaveLength(lists);
 await page.getByRole('button',{name:'Aplicar',exact:true}).click();
 await expect(page.locator('.data-row')).toHaveCount(1);
 expect(userCalls.filter(call=>call.operation==='list_users').at(-1)!.args.p_search).toBe('colaborador 001');
 await page.getByRole('button',{name:/^Filtros/}).click();
 await expect(page.getByRole('button',{name:'Aplicar',exact:true})).toBeDisabled();
 await name.fill('colaborador 10');await name.press('Enter');
 await expect(page.locator('.data-row')).toHaveCount(5);
 await page.getByRole('button',{name:/^Filtros/}).click();
 await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
 await expect(page.locator('.data-row')).toHaveCount(104);
 expect(userCalls.filter(call=>call.operation==='list_users')).toHaveLength(lists+2);
});

test('only the updating row shows its skeleton and keeps its geometry, including on failure',async()=>{
 resetUsers(40);delayUserOperation('set_user_status',900);
 await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 const viewport=page.locator('.data-viewport');
 const first=page.locator(`[data-row-key="${uid(6)}"]`), adjacent=page.locator(`[data-row-key="${uid(7)}"]`);
 await expect(first).toContainText('Colaborador 006');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await viewport.evaluate(element=>{element.scrollTop=80;});
 const readGeometry=async()=>({first:await first.boundingBox(),adjacent:await adjacent.boundingBox(),scroll:await viewport.evaluate(element=>element.scrollTop)});
 // The action buttons are in the last column: in this narrow window, clicking one scrolls the table sideways first. Measure after it.
 await first.getByRole('button',{name:'Inativar Colaborador 006'}).scrollIntoViewIfNeeded();
 const initial=await readGeometry();
 const pages=()=>userCalls.filter(call=>call.operation==='list_users').length;
 const initialPages=pages();
 await first.getByRole('button',{name:'Inativar Colaborador 006'}).click();
 // Since 22/12/2026 the updating row is one loading bar in its place (TableSkeletonRow), not a skeleton per cell.
 const skeleton=first.locator('.skeleton');
 await expect(page.locator('.skeleton-table-row[aria-busy="true"]')).toHaveCount(1);
 await expect(skeleton).toHaveCount(1);
 await expect(adjacent.getByText('Colaborador 007')).toBeVisible();
 await expect(page.getByRole('table',{name:'Usuários'})).toHaveAttribute('aria-busy','false');
 expect(await readGeometry()).toEqual(initial);
 await expect(first.getByRole('button',{name:'Ativar Colaborador 006'})).toBeVisible();
 await expect(skeleton).toHaveCount(0);
 expect(await readGeometry()).toEqual(initial);
 expect(pages()).toBe(initialPages);

 await page.emulateMedia({reducedMotion:'reduce'});
 userRows.splice(userRows.findIndex(row=>row.id===uid(7)),1);
 await adjacent.getByRole('button',{name:'Inativar Colaborador 007'}).click();
 await expect(adjacent.locator('.skeleton')).toHaveCount(0);
 await expect(adjacent.getByRole('button',{name:'Inativar Colaborador 007'})).toBeVisible();
 expect(await readGeometry()).toEqual(initial);
 expect(pages()).toBe(initialPages);
});

test('session cache restores filters, pages and scroll across navigation, then expires or clears on sign-out',async()=>{
 resetUsers(104);await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 const rows=page.locator('.data-row'), viewport=page.locator('.data-viewport');
 const reads=()=>userCalls.filter(call=>call.operation==='list_users');
 await expect(rows).toHaveCount(100);
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 await page.getByRole('searchbox',{name:'Nome, CPF ou e-mail',exact:true}).fill('Colaborador');
 await page.getByRole('button',{name:'Aplicar',exact:true}).click();
 await expect.poll(()=>reads().at(-1)?.args.p_search).toBe('Colaborador');
 await expect(rows).toHaveCount(100);
 await viewport.evaluate(element=>{element.scrollTop=element.scrollHeight;});
 await expect(rows).toHaveCount(104);
 await viewport.evaluate(element=>{element.scrollTop=600;element.dispatchEvent(new Event('scroll'));});
 const cachedReads=reads().length;
 await page.getByRole('link',{name:'Setores',exact:true}).click();
 await expect(page.getByRole('table',{name:'Setores'})).toBeVisible();
 await page.getByRole('link',{name:'Usuários',exact:true}).click();
 await expect(rows).toHaveCount(104);
 await expect.poll(()=>viewport.evaluate(element=>element.scrollTop)).toBe(600);
 await page.getByRole('button',{name:'Início',exact:true}).click();
 await page.getByRole('button',{name:'Configurações',exact:true}).click();
 await expect(rows).toHaveCount(104);
 expect(reads()).toHaveLength(cachedReads);

 await page.getByRole('link',{name:'Setores',exact:true}).click();
 await expect(page.getByRole('table',{name:'Setores'})).toBeVisible();
 await page.clock.setFixedTime(new Date(Date.now()+31_000));
 await page.getByRole('link',{name:'Usuários',exact:true}).click();
 await expect(rows).toHaveCount(100);
 expect(reads()).toHaveLength(cachedReads+1);
 expect(reads().at(-1)?.args.p_search).toBe('Colaborador');

 await page.getByRole('button',{name:'Sair da conta',exact:true}).click();
 await openUsers();
 await expect(rows).toHaveCount(100);
 expect(reads()).toHaveLength(cachedReads+2);
 expect(reads().at(-1)?.args.p_search).toBe('');
});

test('users keeps the shared themes and compact density, with one input per row and a fixed modal',async()=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await app.evaluate(({BrowserWindow})=>{const window=BrowserWindow.getAllWindows()[0];window.webContents.setAudioMuted(true);window.setSize(1360,760);});
 await openUsers();
 await mkdir(join(root,'.cache/screenshots'),{recursive:true});
 for(const theme of ['light','dark-gray','dark-blue']){
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  await expect(page.getByRole('heading',{name:'Configura\u00e7\u00f5es',exact:true})).toHaveCSS('font-size','15px');
  await expect(page.locator('table')).toHaveCSS('font-size','10px');
  await page.screenshot({path:join(root,'.cache/screenshots','users-'+theme+'.png')});
 }
 await page.evaluate(()=>document.documentElement.dataset.theme='light');
 await page.getByRole('button',{name:'Novo usu\u00e1rio',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Usu\u00e1rio',exact:true});
 const box=await modal.boundingBox();
 expect(box!.height).toBe(548);
 await expect(page.getByRole('heading',{name:'Usu\u00e1rios',exact:true})).toHaveCount(0);
 const controls=await modal.locator('.form-input input').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().x));
 expect(new Set(controls).size).toBe(1);
 const content=await modal.locator('.modal-body').evaluate(element=>({height:element.clientHeight,scroll:element.scrollHeight}));
 expect(content.scroll).toBeLessThanOrEqual(content.height);
 await page.screenshot({path:join(root,'.cache/screenshots','users-modal-light.png')});
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1920,1080));
 await expect(modal).toHaveCSS('height','668px');
 const expanded=await modal.locator('.modal-body').evaluate(element=>({height:element.clientHeight,scroll:element.scrollHeight}));
 expect(expanded.scroll).toBeLessThanOrEqual(expanded.height);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('user form exposes operational fields and sends only the changes on edit',async()=>{
 await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 await expect(page).toHaveURL(/configuracoes\/usuarios$/);
 await expect(page.locator('.page-tabs a').first()).toHaveText('Usuários');
 await expect(page.locator('th')).toHaveText(['Nome','E-mail corporativo','Setor','Unidade','Papel','Status','Atualizado em','Ações']);
 await page.getByRole('button',{name:'Novo usuário',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Usuário',exact:true});
 const allowed=['name','cpf','corporate_email','unit_id','sector_id','job_position_id','contract_type_id','role_id','is_unit_manager','is_sector_leader'].sort();
 async function checkFields(){
  await expect(modal.getByRole('textbox')).toHaveCount(3);
  await expect(modal.getByRole('combobox')).toHaveCount(5);
  await expect(modal.getByRole('checkbox')).toHaveCount(2);
  await expect(modal.getByRole('textbox',{name:'CPF',exact:true})).toBeVisible();
  await expect(modal.getByRole('textbox',{name:'E-mail corporativo',exact:true})).toBeVisible();
  await expect(modal.locator('legend')).toHaveText(['Dados do usuário','Vínculo profissional']);
 }
 await checkFields();
 await choose('Unidade','Unidade A');
 await modal.getByRole('combobox',{name:'Setor',exact:true}).click();
 const popup=page.locator('.searchable-options');
 await expect(popup).toBeVisible();
 const geometry=await popup.evaluate(element=>({height:element.getBoundingClientRect().height,row:parseFloat(getComputedStyle(element).getPropertyValue('--filter-option-height')),open:element.matches(':popover-open')}));
 expect(geometry.open).toBe(true);expect(geometry.height).toBe(geometry.row*6+10);
 const focus=await modal.getByRole('combobox',{name:'Setor',exact:true}).evaluate(element=>({inner:getComputedStyle(element).outlineStyle,border:getComputedStyle(element).borderTopWidth,parent:getComputedStyle(element.parentElement!).outlineStyle}));
 expect(focus.inner).toBe('none');expect(focus.border).toBe('0px');expect(focus.parent).toBe('solid');
 await page.getByRole('option',{name:'Setor A',exact:true}).click();await choose('Papel','Colaborador');
 const left=await modal.getByRole('checkbox',{name:'Líder do setor nesta unidade'}).boundingBox();
 const right=await modal.getByRole('checkbox',{name:'Gestor da unidade'}).boundingBox();
 expect(left!.y).toBe(right!.y);expect(left!.x).toBeLessThan(right!.x);
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(modal).not.toBeVisible();
 const rh={phone:'31999999999',personal_email:'pessoal@example.com',birth_date:'1990-12-31',address:'Rua Exemplo',clothing_size:'M'};
 userFields.set(uid(1),{...userFields.get(uid(1))!,...rh});
 await page.getByRole('button',{name:'Editar Colaborador 001',exact:true}).click();
 await expect(modal.getByRole('textbox',{name:'Nome',exact:true})).toHaveValue('Colaborador 001');
 await checkFields();await choose('Cargo',catalogRows.job_positions[0].name);await choose('Tipo de contrato',catalogRows.contract_types[0].name);
 const detail=await page.evaluate(id=>window.edict!.users.get({id}),uid(1));
 expect(detail.ok).toBe(true);
 if(detail.ok)expect(Object.keys(detail.data.fields).sort()).toEqual(allowed);
 await modal.getByRole('textbox',{name:'CPF',exact:true}).fill('12345678909');
 await expect(modal.getByRole('textbox',{name:'CPF',exact:true})).toHaveValue('123.456.789-09');
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();await expect(modal).not.toBeVisible();
 expect(Object.keys(userCalls.filter(call=>call.operation==='save_user').at(-1)!.args.p_data as object).sort()).toEqual(['contract_type_id','cpf','job_position_id']);
 expect(userFields.get(uid(1))).toMatchObject({...rh,cpf:'12345678909',job_position_id:catalogRows.job_positions[0].id,contract_type_id:catalogRows.contract_types[0].id});
 await page.getByRole('button',{name:'Editar Colaborador 001',exact:true}).click();
 await expect(modal.getByRole('combobox',{name:'Cargo',exact:true})).toHaveValue(catalogRows.job_positions[0].name);
 await expect(modal.getByRole('combobox',{name:'Tipo de contrato',exact:true})).toHaveValue(catalogRows.contract_types[0].name);
 await page.evaluate(()=>document.documentElement.dataset.theme='light');await page.screenshot({path:join(root,'.cache/screenshots/users-operational-modal-light.png')});

});


async function showNativeTestWindow(){
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].showInactive());
 if(process.platform!=='win32'){await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].show());return;}
 const handle=await app.evaluate(({BrowserWindow})=>{const value=BrowserWindow.getAllWindows()[0].getNativeWindowHandle();return value.length===8?value.readBigUInt64LE().toString():value.readUInt32LE().toString();});
 expect(handle).toMatch(/^[0-9]+$/);
 const script=`Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class NativeModalWindow{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int state);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);}';[void][NativeModalWindow]::ShowWindow([IntPtr][long]${handle},8);[NativeModalWindow]::IsWindowVisible([IntPtr][long]${handle})`;
 const result=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true});
 expect(result.stdout.trim()).toBe('True');
 await expect.poll(()=>page.evaluate(()=>document.visibilityState)).toBe('visible');
}

test('measure modal click to open and painted content in a visible Electron window',async()=>{
 await showNativeTestWindow();
 await openUsers();
 await page.evaluate(()=>{
  const samples:any[]=[];(window as any).__modalSamples=samples;
  document.addEventListener('click',event=>{
   const target=(event.target as Element).closest('button');
   const label=target?.getAttribute('aria-label')??'';
   if(label!=='Novo usu\u00e1rio'&&!label.startsWith('Editar Colaborador'))return;
   const start=performance.now(),sample:any={label};samples.push(sample);
   const observer=new MutationObserver(()=>{
    const modal=document.querySelector('dialog[open]');if(!modal)return;
    observer.disconnect();sample.openMs=performance.now()-start;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{sample.paintMs=performance.now()-start;sample.opacity=getComputedStyle(modal).opacity;}));
   });
   observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
  },true);
 });
 for(let n=0;n<3;n++){
  await page.getByRole('button',{name:'Novo usu\u00e1rio',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Usu\u00e1rio',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await expect(page.locator('dialog')).toHaveCount(0);
 }
 await page.getByRole('button',{name:'Editar Colaborador 001',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Usu\u00e1rio',exact:true})).toBeVisible();
 await expect.poll(async()=>page.evaluate(()=>(window as any).__modalSamples.at(-1)?.paintMs)).toBeGreaterThan(0);
 const samples=await page.evaluate(()=>(window as any).__modalSamples);
 for(const sample of samples)expect(sample.openMs).toBeLessThan(250);
 await writeFile(join(root,'.cache/modal-timings.json'),JSON.stringify(samples,null,2));
 await test.info().attach('modal-timings',{body:JSON.stringify(samples),contentType:'application/json'});
});

test('edit opens before a slow read, cancellation discards late data and a new draft stays intact',async()=>{
 await showNativeTestWindow();
 await openUsers();delayUserReads(1600);
 await page.getByRole('button',{name:'Editar Colaborador 001',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Usu\u00e1rio',exact:true});
 await expect(modal.getByRole('status',{name:'Carregando usu\u00e1rio'})).toBeVisible();
 await expect(modal.locator('.skeleton-field')).toHaveCount(8);
 await expect(modal.locator('.skeleton-checkbox')).toHaveCount(2);
 await expect(modal).toHaveAttribute('aria-busy','true');
 await expect(modal.getByRole('button',{name:'Salvar',exact:true})).toBeDisabled();
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(modal).not.toBeVisible();
 await page.getByRole('button',{name:'Novo usu\u00e1rio',exact:true}).click();
 await modal.getByRole('textbox',{name:'Nome',exact:true}).fill('Rascunho preservado');
 await expect.poll(()=>completedUserReads).toBe(1);
 await expect(modal.getByRole('textbox',{name:'Nome',exact:true})).toHaveValue('Rascunho preservado');
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
 await expect(modal).not.toBeVisible();
 await page.getByRole('button',{name:'Editar Colaborador 002',exact:true}).click();
 await expect(modal.getByRole('status',{name:'Carregando usu\u00e1rio'})).toBeVisible();
 await expect(modal.locator('.skeleton-field')).toHaveCount(8);
 await expect(modal.locator('.skeleton-checkbox')).toHaveCount(2);
 await expect(modal).toHaveAttribute('aria-busy','true');
 const pendingBox=await modal.boundingBox();
 const pendingFields=await modal.locator('.skeleton-field').evaluateAll(elements=>elements.map(element=>{const box=element.getBoundingClientRect();return {x:box.x,y:box.y,height:box.height,width:box.width};}));
 await expect(modal.getByRole('textbox',{name:'Nome',exact:true})).toHaveValue('Colaborador 002');
 await expect(modal.locator('.skeleton')).toHaveCount(0);
 await expect(modal).toHaveAttribute('aria-busy','false');
 expect(await modal.boundingBox()).toEqual(pendingBox);
 const loadedFields=await modal.locator('.form-input input,.searchable-input').evaluateAll(elements=>elements.map(element=>{const box=element.getBoundingClientRect();return {x:box.x,y:box.y,height:box.height,width:box.width};}));
 expect(loadedFields).toHaveLength(8);
 for(let index=0;index<8;index++){
  expect(loadedFields[index].x).toBeCloseTo(pendingFields[index].x,0);
  expect(loadedFields[index].y).toBeCloseTo(pendingFields[index].y,0);
  expect(loadedFields[index].height).toBe(pendingFields[index].height);
 }
});


test('global table and option skeletons preserve records while paging and respect reduced motion',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});
 resetUsers(104);delayUserOperation('list_users',2000);delayUserOperation('user_options',1200);
 await openUsers();
 const table=page.getByRole('table',{name:'Usu\u00e1rios'});
 await expect(table).toHaveAttribute('aria-busy','true');
 await expect(table.locator('.skeleton-table-row')).toHaveCount(20);
 await expect(table.locator('thead th')).toHaveCount(8);
 await expect(page.getByText('Carregando\u2026',{exact:true})).toHaveCount(0);
 expect(await table.locator('.skeleton').first().evaluate(element=>getComputedStyle(element).animationName)).toBe('none');
 await expect(page.locator('.data-row')).toHaveCount(100);
 const first=page.locator('[data-row-key="'+uid(1)+'"]');
 await first.evaluate(element=>element.setAttribute('data-preserved','yes'));
 // Paging shows one loading row at the end (decision of 11/12/2026), the rows already loaded stay.
 await page.locator('.data-viewport').evaluate(element=>element.scrollTop=element.scrollHeight);
 await expect(table.locator('.skeleton-table-row')).toHaveCount(1);
 await expect(page.locator('.data-row')).toHaveCount(100);
 await expect(first).toHaveAttribute('data-preserved','yes');
 await expect(page.locator('.data-row')).toHaveCount(104);
 await expect(table.locator('.skeleton-table-row')).toHaveCount(0);
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 await page.getByRole('combobox',{name:'Unidade',exact:true}).click();
 const popup=page.locator('.searchable-options');
 await expect(popup.locator('.skeleton-option')).toHaveCount(5);
 await expect(page.getByRole('option',{name:'Vazio',exact:true})).toBeVisible();
 const height=await popup.evaluate(element=>element.getBoundingClientRect().height);
 await expect(page.getByRole('option')).toHaveCount(2);
 await expect(popup.locator('.skeleton-option')).toHaveCount(0);
 expect(await popup.evaluate(element=>element.getBoundingClientRect().height)).toBe(height);
});


test('lazy settings page shows its table-shaped skeleton without a duplicate title',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await login();
 await app.evaluate(({BrowserWindow})=>{
  BrowserWindow.getAllWindows()[0].webContents.session.webRequest.onBeforeRequest({urls:['file:///*']},(details,callback)=>{
   if(/\/UsersPage-[^/]+\.js$/.test(details.url))setTimeout(()=>callback({cancel:false}),1600);
   else callback({cancel:false});
  });
 });
 await page.getByRole('button',{name:'Configura\u00e7\u00f5es',exact:true}).click();
 const skeleton=page.locator('.skeleton-page');
 await expect(skeleton).toBeVisible();
 await expect(skeleton.locator('.skeleton-table-row')).toHaveCount(20);
 await expect(skeleton.locator('th')).toHaveCount(8);
 await expect(skeleton.locator('.skeleton-page-heading')).toHaveCount(0);
 await expect(page.getByText('Carregando p\u00e1gina\u2026',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('table',{name:'Usu\u00e1rios'})).toBeVisible();
 await expect(skeleton).toHaveCount(0);
});


test('all settings tabs share a headless content layout and the same larger toolbar gap',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 const distances:number[]=[];
 for(const tab of ['Usu\u00e1rios','Secrets']){
  await page.getByRole('link',{name:tab,exact:true}).click();
  await expect(page.getByRole('table',{name:tab})).toBeVisible();
  await expect(page.locator('.settings-heading')).toHaveCount(0);
  distances.push(await page.evaluate(()=>{
   const tabs=document.querySelector('.page-tabs')!.getBoundingClientRect();
   const toolbar=document.querySelector('.data-toolbar')!.getBoundingClientRect();return toolbar.top-tabs.bottom;
  }));
 }
 expect(distances[0]).toBe(distances[1]);expect(distances[0]).toBeGreaterThanOrEqual(28);
});


for(const tab of ['users','secrets'] as const)for(const [width,height] of [[1360,760],[640,760],[1920,1080]]){
 test(`table geometry stays fixed from lazy skeleton to loading and long records: ${tab} ${width}`,async()=>{
  await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});
  await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
  resetUsers(104);userRows[0].name='Colaborador com nome extenso para conferir a estabilidade das colunas';userRows[0].corporate_email='nome.completo.departamento.unidade@example.com';userRows[1].corporate_email='colaborador.sobrenome@escritorio.com.br';
  integrationRows.push(...Array.from({length:104},(_,index)=>({id:uid(index+1000),name:'BACKBLAZE_BUCKET_EDICT_BACKEND_APPLICATION_KEY_'+index,status:'active',updated_at:'2026-12-02T12:00:00Z',integration_id:uid(909),integration_name:'Integracao com nome longo de exemplo'})));
  delayUserOperation(tab==='users'?'list_users':'list_secrets',1800);
  const label=tab==='users'?'Usu\u00e1rios':'Secrets';
  await login();
  await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].webContents.session.webRequest.onBeforeRequest({urls:['file:///*']},(details,callback)=>{if(/\/(UsersPage|IntegrationsPage)-[^/]+\.js$/.test(details.url))setTimeout(()=>callback({cancel:false}),1400);else callback({cancel:false});});});
  await page.getByRole('button',{name:'Configura\u00e7\u00f5es',exact:true}).click();
  if(tab==='secrets')await page.getByRole('link',{name:label,exact:true}).click();
  const measure=()=>page.evaluate(()=>{
   const rect=(element:Element|null)=>{if(!element)return null;const box=element.getBoundingClientRect();return {x:box.x,y:box.y,width:box.width,height:box.height};};
   const container=document.querySelector('.workspace-page-body')!;
   return {content:rect(document.querySelector('.workspace-page-content')),tabs:rect(document.querySelector('.page-tabs')),toolbar:rect(container.querySelector('.data-toolbar,.skeleton-page-toolbar')),table:rect(container.querySelector('table')),headers:[...container.querySelectorAll('th')].map(rect),overflow:document.documentElement.scrollWidth>innerWidth};
  });
  await expect(page.locator('.workspace-page-body')).toHaveAttribute('aria-labelledby',`settings-${tab}-tab`);
  await expect(page.locator('.skeleton-page')).toBeVisible();await expect(page.locator('.skeleton-page th')).toHaveCount(tab==='users'?8:5);const lazy=await measure();
  const table=page.getByRole('table',{name:label});await expect(table).toHaveAttribute('aria-busy','true');const loading=await measure();
  await expect(page.locator('.data-row')).toHaveCount(100);const loaded=await measure();
  await test.info().attach('geometry',{body:JSON.stringify({lazy,loading,loaded}),contentType:'application/json'});
  for(const sample of [loading,loaded]){
   expect({x:sample.content!.x,y:sample.content!.y,width:sample.content!.width}).toEqual({x:lazy.content!.x,y:lazy.content!.y,width:lazy.content!.width});expect(sample.tabs).toEqual(lazy.tabs);expect(sample.toolbar).toEqual(lazy.toolbar);
   expect(sample.table!.x).toBeCloseTo(lazy.table!.x,1);expect(sample.table!.width).toBeCloseTo(lazy.table!.width,1);
   expect(sample.headers).toEqual(lazy.headers);expect(sample.overflow).toBe(false);
  }
  const viewport=page.locator('.data-viewport');
  const scrollState=()=>page.evaluate(()=>{
   const viewport=document.querySelector('.data-viewport')!,main=document.querySelector('.workspace-page')!;
   const box=viewport.getBoundingClientRect(),row=document.querySelector('.data-row')!.getBoundingClientRect();
   return {top:viewport.scrollTop,height:viewport.clientHeight,content:viewport.scrollHeight,bottom:box.bottom,windowHeight:innerHeight,pageTop:main.scrollTop,pageHeight:main.clientHeight,pageContent:main.scrollHeight,rowTop:row.top};
  });
  const initialScroll=await scrollState();
  expect(initialScroll.content).toBeGreaterThan(initialScroll.height);
  expect(initialScroll.bottom).toBeLessThanOrEqual(initialScroll.windowHeight);
  expect(initialScroll.pageContent).toBe(initialScroll.pageHeight);
  if(tab==='users'){
   const email=page.locator('.data-row td.data-email-column').first();
   expect(await email.evaluate(element=>getComputedStyle(element).whiteSpace)).toBe('nowrap');
   expect(await email.evaluate(element=>{const range=document.createRange();range.selectNodeContents(element);return range.getBoundingClientRect().width<=element.clientWidth-parseFloat(getComputedStyle(element).paddingLeft)-parseFloat(getComputedStyle(element).paddingRight);})).toBe(true);
   if(width===1360){
    // Addresses are displayed in full on one line.
    const typical=page.locator('.data-row td.data-email-column').nth(1);
    expect(await typical.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
   }
  }
  await viewport.evaluate(element=>element.scrollTop=240);
  const scrolled=await measure(),afterScroll=await scrollState();
  expect(scrolled.toolbar).toEqual(loaded.toolbar);expect(scrolled.headers).toEqual(loaded.headers);
  expect(afterScroll.top).toBe(240);expect(afterScroll.rowTop).toBeLessThan(initialScroll.rowTop);expect(afterScroll.pageTop).toBe(0);
  await viewport.evaluate(element=>element.scrollTop=element.scrollHeight);
  await expect(page.locator('.data-row')).toHaveCount(104);
  expect((await measure()).toolbar).toEqual(loaded.toolbar);
  await viewport.evaluate(element=>{element.scrollTop=0;element.scrollLeft=0;});
  if(width===640){
   expect(await viewport.evaluate(element=>element.scrollWidth>element.clientWidth)).toBe(true);
   await viewport.evaluate(element=>element.scrollLeft=130);
   const alignment=await page.evaluate(()=>{
    const headers=[...document.querySelectorAll('.data-table th')],cells=[...document.querySelector('.data-row')!.children];
    return headers.map((header,index)=>{const h=header.getBoundingClientRect(),c=cells[index].getBoundingClientRect();return {headerX:h.x,cellX:c.x,headerWidth:h.width,cellWidth:c.width};});
   });
   for(const column of alignment){expect(column.headerX).toBe(column.cellX);expect(column.headerWidth).toBe(column.cellWidth);}
   expect((await measure()).toolbar).toEqual(loaded.toolbar);
  }
  if(width===1360)await page.screenshot({path:join(root,`.cache/screenshots/table-fixed-header-${tab}.png`)});
 });
}


test('full emails remain readable without clipping or overlapping other columns',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});
 const email='colaborador.'+'departamento.'.repeat(12)+'unidade@escritorio.com.br';
 userRows[0].corporate_email=email;
 await openUsers();await expect(page.locator('.data-row')).toHaveCount(3);
 for(const width of [1360,640]){
  await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getAllWindows()[0].setSize(width,760),width);
  const cell=page.locator('.data-row td.data-email-column').first();
  await expect(cell).toHaveText(email);
  await expect.poll(()=>cell.evaluate(element=>{
   const range=document.createRange();range.selectNodeContents(element);const text=range.getBoundingClientRect(),cell=element.getBoundingClientRect(),next=element.nextElementSibling!.getBoundingClientRect();
   return text.right<=cell.right&&text.right<=next.left;
  })).toBe(true);
  expect(await cell.evaluate(element=>getComputedStyle(element).textOverflow)).not.toBe('ellipsis');
  expect(await cell.evaluate(element=>getComputedStyle(element).whiteSpace)).toBe('nowrap');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('global tooltips preserve geometry, support hover and keyboard, and stay above dialogs',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 const add=page.getByRole('button',{name:'Novo usu\u00e1rio',exact:true});
 const before=await add.boundingBox();
 for(let index=0;index<3;index++){
  if(index)await page.getByRole('button',{name:'Alternar tema',exact:true}).click();
  await add.hover();
  const tip=page.getByRole('tooltip');await expect(tip).toHaveText('Novo usu\u00e1rio');
  await expect(tip).toBeVisible();
  expect(await tip.evaluate(element=>element.matches(':popover-open'))).toBe(true);
  expect(await add.boundingBox()).toEqual(before);
  expect(await add.getAttribute('title')).toBe(null);
  const box=await tip.boundingBox();expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x+box!.width).toBeLessThanOrEqual(await page.evaluate(()=>innerWidth));
  if(index===2)await page.screenshot({path:join(root,'.cache/screenshots/tooltip-global-light.png')});
  await page.mouse.move(100,300);await expect(tip).toHaveCount(0);
 }
 await page.getByRole('link',{name:'Secrets',exact:true}).focus();
 await page.keyboard.press('Tab');
 const filter=page.getByRole('button',{name:'Filtros',exact:true});await expect(filter).toBeFocused();
 await expect(page.getByRole('tooltip')).toHaveText('Filtros');
 await page.keyboard.press('Escape');await expect(page.getByRole('tooltip')).toHaveCount(0);await expect(filter).toBeFocused();
 await add.click();
 const dialog=page.getByRole('dialog',{name:'Usu\u00e1rio',exact:true});
 const close=dialog.getByRole('button',{name:'Fechar modal',exact:true});
 await close.hover();await expect(page.getByRole('tooltip')).toBeVisible();
 expect(await page.getByRole('tooltip').evaluate(element=>!!element.closest('dialog'))).toBe(true);
 await page.keyboard.press('Escape');await expect(page.getByRole('tooltip')).toHaveCount(0);await expect(dialog).toBeVisible();
 await close.click();await expect(dialog).not.toBeVisible();
 await expect(page.locator('[title]')).toHaveCount(0);
});


test('catalog tabs follow the agreed order and reuse fixed forms with local CRUD',async()=>{
 test.setTimeout(120000);await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 await expect(page.getByRole('navigation',{name:'Abas de configurações'}).getByRole('link')).toHaveText(['Usuários','Setores','Unidades','Cargos','Tipos de contratos','Papéis','Origens','Tipos de documento','Secrets']);
 const tabs=[['Setores','sectors','Novo setor','Setor'],['Unidades','units','Nova unidade','Unidade'],['Cargos','job_positions','Novo cargo','Cargo'],['Tipos de contratos','contract_types','Novo tipo de contrato','Tipo de contrato'],['Papéis','roles','Novo papel','Papel']];
 for(const [label,catalog,add,singular]of tabs){
  await page.getByRole('link',{name:label,exact:true}).click();
  const table=page.getByRole('table',{name:label,exact:true});await expect(table).toHaveAttribute('aria-busy','false');
  await expect(table.locator('th')).toHaveText(['Nome','Descrição','Status','Atualizado em','Ações']);
  const original=await page.locator('.data-row').first().getAttribute('data-row-key');await page.locator('.data-row').first().evaluate(element=>element.setAttribute('data-preserved','yes'));
  const lists=()=>userCalls.filter(call=>call.operation==='list_catalog'&&call.args.p_catalog===catalog).length;const count=lists();
  await page.getByRole('button',{name:add,exact:true}).click();
  const modal=page.getByRole('dialog',{name:singular,exact:true}),before=await modal.boundingBox();
  await modal.getByRole('textbox',{name:'Nome',exact:true}).fill('Novo cadastro '+catalog);
  await expect(modal.getByRole('textbox',{name:'Código',exact:true})).toHaveCount(0);
  await modal.getByRole('textbox',{name:'Descrição',exact:true}).fill('Descricao do cadastro');
  expect(await modal.boundingBox()).toEqual(before);
  await modal.getByRole('button',{name:'Salvar',exact:true}).click();await expect(modal).not.toBeVisible();
  await expect(page.locator(`[data-row-key="${original}"]`)).toHaveAttribute('data-preserved','yes');expect(lists()).toBe(count);
  const row=page.locator('.data-row').filter({hasText:'Novo cadastro '+catalog});await expect(row).toBeVisible();
  await row.getByRole('button',{name:'Editar Novo cadastro '+catalog,exact:true}).click();
  await expect(modal.getByRole('textbox',{name:'Descrição',exact:true})).toHaveValue('Descricao do cadastro');
  await modal.getByRole('textbox',{name:'Nome',exact:true}).fill('Editado '+catalog);await modal.getByRole('button',{name:'Salvar',exact:true}).click();await expect(modal).not.toBeVisible();
  const edited=page.locator('.data-row').filter({hasText:'Editado '+catalog});await edited.getByRole('button',{name:'Inativar Editado '+catalog,exact:true}).click();await expect(edited.getByText('Inativo',{exact:true})).toBeVisible();
  await edited.getByRole('button',{name:'Ativar Editado '+catalog,exact:true}).click();await expect(edited.getByText('Ativo',{exact:true})).toBeVisible();
  await edited.getByRole('button',{name:'Excluir Editado '+catalog,exact:true}).click();await page.getByRole('button',{name:'Excluir definitivamente',exact:true}).click();await expect(edited).toHaveCount(0);expect(lists()).toBe(count);
 }
 await page.getByRole('button',{name:'Editar Administrador',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Papel',exact:true});await expect(modal.getByRole('textbox',{name:'Código',exact:true})).toHaveCount(0);await expect(modal.getByRole('combobox',{name:'Adicionar permissão',exact:true})).toHaveCount(0);
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(page.getByRole('button',{name:'Inativar Administrador',exact:true})).toBeEnabled();
});

test('catalog pagination and filters use 100 and 20 without applying draft selections',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});seedCatalogs('sectors',105);delayUserOperation('list_catalog',1000);await openUsers();
 await page.getByRole('link',{name:'Setores',exact:true}).click();const table=page.getByRole('table',{name:'Setores',exact:true});await expect(table.locator('.skeleton-table-row')).toHaveCount(20);await expect(page.locator('.data-row')).toHaveCount(100);
 const header=await table.locator('thead').boundingBox(),toolbar=await page.locator('.data-toolbar').boundingBox();
 await page.locator('.data-row').first().evaluate(element=>element.setAttribute('data-preserved','yes'));await page.locator('.data-viewport').evaluate(element=>element.scrollTop=element.scrollHeight);await expect(page.locator('.data-row')).toHaveCount(105);
 expect(await page.locator('.data-toolbar').boundingBox()).toEqual(toolbar);
 expect(await table.locator('th').first().evaluate(element=>element.getBoundingClientRect().top)).toBe(header!.y);
 await page.locator('.data-viewport').evaluate(element=>element.scrollTop=0);await expect(page.locator('.data-row').first()).toHaveAttribute('data-preserved','yes');
 await page.getByRole('button',{name:'Filtros',exact:true}).click();
 await page.getByRole('searchbox',{name:'Nome',exact:true}).fill('Registro 010');await expect(page.locator('.data-row')).toHaveCount(105);
 await page.getByRole('button',{name:'Aplicar',exact:true}).click();await expect(page.locator('.data-row')).toHaveCount(1);
 // The session cache keeps the unfiltered query: clearing the filters shows its pages already loaded (105), without a new list call.
 const lists=userCalls.filter(call=>call.operation==='list_catalog').length;
 await page.getByRole('button',{name:'Filtros (1 ativos)',exact:true}).click();await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await expect(page.locator('.data-row')).toHaveCount(105);
 expect(userCalls.filter(call=>call.operation==='list_catalog').length).toBe(lists);
});

test('catalog tabs keep the route navigation usable on narrow screens',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await login();await page.getByRole('button',{name:'Configurações',exact:true}).click();
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(640,760));
 for(const label of ['Setores','Unidades','Cargos','Tipos de contratos','Papéis']){
  await page.getByRole('link',{name:label,exact:true}).click();await expect(page.locator('.data-table')).toBeVisible();
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});


test('role editing shares the creation layout',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await openUsers();await page.getByRole('link',{name:'Papéis',exact:true}).click();
 await page.getByRole('button',{name:'Novo papel',exact:true}).click();const modal=page.getByRole('dialog',{name:'Papel',exact:true});
 const rect=await modal.boundingBox();const fields=await modal.locator('.form-input,.searchable-select').evaluateAll(elements=>elements.map(element=>{const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await page.getByRole('button',{name:'Editar Administrador',exact:true}).click();
 expect(await modal.boundingBox()).toEqual(rect);expect(await modal.locator('.form-input,.searchable-select').evaluateAll(elements=>elements.map(element=>{const r=element.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}))).toEqual(fields);
 await expect(modal.getByRole('combobox',{name:'Adicionar permissão',exact:true})).toHaveCount(0);
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
});


test('neutral light, aligned branding and compact editor/confirmation variants survive window resizing',async()=>{
 await showNativeTestWindow();await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 await page.getByRole('button',{name:'Alternar tema',exact:true}).click();await page.getByRole('button',{name:'Alternar tema',exact:true}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');
 await page.getByRole('link',{name:'Cargos',exact:true}).click();
 for(const [width,height]of [[1360,760],[1920,1080],[640,760],[560,760]]){
  await app.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setSize(size[0],size[1]),[width,height]);
  await expect.poll(()=>page.evaluate(()=>innerWidth)).toBe(width);
  const result=await page.evaluate(()=>{
   const mark=document.querySelector('.window-identity svg')!.getBoundingClientRect(),rail=document.querySelector('.workspace-sidebar')!.getBoundingClientRect();
   const style=getComputedStyle(document.documentElement),tab=document.querySelector('.page-tabs a[aria-current="page"]')!;
   return {mark:mark.x+mark.width/2,rail:rail.x+rail.width/2,canvas:style.getPropertyValue('--color-background').trim(),ink:style.getPropertyValue('--color-text').trim(),brand:getComputedStyle(document.querySelector('.window-identity')!).color,tab:getComputedStyle(tab).color,selected:getComputedStyle(tab).borderBottomColor};
  });
  expect(result.mark).toBeCloseTo(result.rail,1);expect(result.canvas).toBe('#fafafa');expect(result.ink).toBe('#202124');expect(result.brand).toBe('rgb(32, 33, 36)');expect(result.tab).toBe('rgb(32, 33, 36)');expect(result.selected).toBe('rgb(29, 78, 216)');
  await page.getByRole('button',{name:'Novo cargo',exact:true}).click();const modal=page.getByRole('dialog',{name:'Cargo',exact:true});
  await expect(modal).toHaveAttribute('data-size','fields');expect((await modal.boundingBox())!.height).toBe(width>1366&&height>768?296:244);
  await expect(modal.getByRole('textbox',{name:'Descrição',exact:true})).toHaveAttribute('rows','4');
  expect(await modal.locator('.modal-body').evaluate(element=>element.scrollHeight<=element.clientHeight)).toBe(true);
  if(width===1360)await page.screenshot({path:join(root,'.cache/screenshots/catalog-compact-light.png')});
  await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.locator('.data-row').first().getByRole('button',{name:/^Excluir /}).click();
  const confirm=page.getByRole('dialog',{name:'Excluir cargo?',exact:true});await expect(confirm).toHaveAttribute('data-size','confirm');expect((await confirm.boundingBox())!.height).toBe(width>1366&&height>768?192:160);
  const danger=confirm.getByRole('button',{name:'Excluir definitivamente',exact:true});expect(await danger.evaluate(element=>getComputedStyle(element).color)).toBe('rgb(255, 255, 255)');
  expect(await danger.evaluate(element=>{const color=getComputedStyle(element).backgroundColor.match(/[0-9]+/g)!.map(Number);return color[0]>color[1]&&color[0]>color[2];})).toBe(true);
  if(width===1360)await page.screenshot({path:join(root,'.cache/screenshots/confirm-compact-light.png')});
  await confirm.getByRole('button',{name:'Cancelar',exact:true}).click();
 }
});


test('settings reads views directly and reuses the login profile across all tabs',async()=>{
 await showNativeTestWindow();await openUsers();await expect(page.locator('.data-row')).toHaveCount(3);expect(profileReadCount).toBe(1);
 for(const [name,view]of [['Setores','sectors_overview'],['Unidades','units_overview'],['Cargos','job_positions_overview'],['Tipos de contratos','contract_types_overview'],['Papéis','roles_overview'],['Secrets','secrets_overview'],['Usuários','user_overview']]){
  const count=userCalls.length,link=page.getByRole('link',{name,exact:true});await link.click();await expect(link).toHaveAttribute('aria-current','page');
  await expect.poll(()=>userCalls.slice(view==='user_overview'?0:count).some(call=>call.view===view)).toBe(true);await expect(page.locator('.data-table')).toBeVisible();
 }
 const result=await page.evaluate(async id=>{
  const user=await window.edict!.users.get({id});
  // The name is a typed search since 21/12/2026, not a filter option: the options of a filter that exists.
  const filter=await window.edict!.users.options({field:'status',search:'',offset:0});
  const integration=await window.edict!.integrations.options({field:'name',search:'',offset:0});
  return [user.ok,filter.ok,integration.ok];
 },uid(1));
 expect(result).toEqual([true,true,true]);expect(profileReadCount).toBe(1);
 const reads=userCalls.filter(call=>['list_users','list_catalog','list_secrets','user_options','catalog_options','secret_filter_options','get_user'].includes(call.operation));
 expect(reads.length).toBeGreaterThan(7);expect(reads.every(call=>call.method==='GET'&&!!call.view&&!call.url!.includes('/rpc/'))).toBe(true);
});

test('document types: create, aliases and phrases saved one by one, conflicts and history',async()=>{
 test.setTimeout(120000);await page.emulateMedia({reducedMotion:'reduce'});await openUsers();
 await page.getByRole('link',{name:'Tipos de documento',exact:true}).click();
 const table=page.getByRole('table',{name:'Tipos de documento',exact:true});await expect(table).toHaveAttribute('aria-busy','false');
 await expect(table.locator('th')).toHaveText(['Nome','Sinônimos','Pasta','Status','Atualizado em','Ações']);
 await expect(page.getByText('Nenhum tipo cadastrado. Sem tipos, o tratamento segue as regras do Edict.')).toBeVisible();
 await page.getByRole('button',{name:'Novo tipo de documento',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Tipo de documento',exact:true});
 await expect(modal.getByRole('group',{name:'Sinônimos'})).toHaveCount(0);
 await modal.getByRole('textbox',{name:'Nome',exact:true}).fill('RG');
 await choose('Pasta padrão','Pessoais');
 await modal.getByRole('textbox',{name:'Padrão do nome do arquivo',exact:true}).fill('{titular}');
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.getByText('Padrão de nome inválido',{exact:false})).toBeVisible();
 expect(documentTypeWrites.length).toBe(0);
 await modal.getByRole('textbox',{name:'Padrão do nome do arquivo',exact:true}).fill('{tipo} - {titular}');
 await modal.getByRole('checkbox',{name:'Reter para conferência quando só chegar um lado'}).check();
 await modal.getByRole('button',{name:'Salvar',exact:true}).click();
 // A new type stays open, now with its aliases and phrases.
 await expect(modal.getByRole('group',{name:'Sinônimos'})).toBeVisible();
 // One call: the type and its settings in one transaction.
 expect(documentTypeWrites.map(write=>[write.method,write.table])).toEqual([['POST','rpc/save_document_type']]);
 expect(documentTypeWrites[0].body.p_settings).toMatchObject({category:'personal',title_pattern:'{tipo} - {titular}',review_back_side:true});
 await modal.getByRole('textbox',{name:'Novo sinônimo',exact:true}).fill('Carteira de identidade');
 await modal.getByRole('button',{name:'Acrescentar sinônimo',exact:true}).click();
 await expect(modal.getByText('Carteira de identidade',{exact:true})).toBeVisible();
 await expect(modal.getByRole('textbox',{name:'Novo sinônimo',exact:true})).toHaveValue('');
 // The same name again is refused by the database and the person is told which rule.
 await modal.getByRole('textbox',{name:'Novo sinônimo',exact:true}).fill('carteira de IDENTIDADE');
 await modal.getByRole('button',{name:'Acrescentar sinônimo',exact:true}).click();
 await expect(page.getByText('Esse nome ou sinônimo já é de outro tipo ativo.')).toBeVisible();
 await expect(modal.getByRole('textbox',{name:'Novo sinônimo',exact:true})).toHaveValue('carteira de IDENTIDADE');
 await modal.getByRole('textbox',{name:'Frase',exact:true}).fill('RG');
 await expect(modal.getByRole('button',{name:'Acrescentar frase',exact:true})).toBeDisabled();
 await modal.getByRole('textbox',{name:'Frase',exact:true}).fill('Carteira de identidade');
 await modal.getByRole('button',{name:'Acrescentar frase',exact:true}).click();
 await expect(modal.getByText('Carteira de identidade · No título',{exact:true})).toBeVisible();
 await modal.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(modal).not.toBeVisible();
 const row=page.locator('.data-row').filter({hasText:'RG'});
 await expect(row).toContainText('Carteira de identidade');await expect(row).toContainText('Pessoais');
 await row.getByRole('button',{name:'Histórico de RG',exact:true}).click();
 const log=page.getByRole('dialog',{name:'Histórico: RG',exact:true});
 await expect(log.locator('.document-type-history li')).toHaveCount(4);
 await expect(log).toContainText('Sinônimo criado · Administração');
});
