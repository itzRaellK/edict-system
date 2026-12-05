import {test,expect,_electron} from '@playwright/test';
import {spawn} from 'node:child_process';
import {cp,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,resolve,dirname,basename} from 'node:path';
import {waitForBundle} from '../scripts/wait-for-bundle.mjs';

const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
test('dev login renders with the real Vite config and Fast Refresh preserves the typed draft',async()=>{
 test.setTimeout(60000);
 const fixture=await mkdtemp(join(root,'.cache/dev-refresh-'));
 let application:Awaited<ReturnType<typeof _electron.launch>>|undefined;
 let server:ReturnType<typeof spawn>|undefined,serverClosed:Promise<unknown>|undefined;
 try{
  for(const name of ['src','shared','index.html','package.json','tsconfig.json'])await cp(join(root,name),join(fixture,name),{recursive:true});
  // Keep native Vite/Rolldown plugins outside Playwright's TypeScript loader.
  server=spawn(process.execPath,['--input-type=module','-e',`
   import {createServer} from 'vite';
   const server=await createServer({root:process.argv[1],configFile:process.argv[2],configLoader:'native',cacheDir:process.argv[1]+'/vite-cache'});
   await server.listen();console.log('EDICT_DEV_READY');
   process.on('message',async message=>{if(message==='close'){await server.close();process.disconnect();}});
  `,fixture,join(root,'vite.config.ts')],{cwd:root,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
  serverClosed=new Promise(resolve=>server!.once('close',resolve));
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('Vite startup timed out.')),8000);
   server!.once('error',reject);
   server!.once('exit',code=>{clearTimeout(timer);reject(new Error('Vite stopped: '+code));});
   server!.stdout!.on('data',data=>{if(String(data).includes('EDICT_DEV_READY')){clearTimeout(timer);resolve();}});
   server!.stderr!.on('data',data=>console.error(String(data)));
  });
  await waitForBundle('http://127.0.0.1:1420',undefined,20000);
  const environment:Record<string,string>={};
  for(const [name,value] of Object.entries(process.env))if(value!==undefined&&name!=='ELECTRON_RUN_AS_NODE')environment[name]=value;
  application=await _electron.launch({args:[root],env:{...environment,EDICT_START_HIDDEN:'1',EDICT_DEV_SERVER_URL:'http://127.0.0.1:1420',EDICT_USER_DATA_DIR:join(fixture,'user-data')}});
  const page=await application.firstWindow();
  page.on('console',message=>{if(message.type()==='error')console.error(message.text());});
  page.on('pageerror',error=>console.error(error.message));
  await expect(page.getByRole('heading',{name:'Entrar',exact:true})).toBeVisible({timeout:8000});
  await page.getByLabel('E-mail corporativo').fill('preservar@example.com');
  await expect(page.locator('body')).toHaveCSS('font-family',/Segoe UI/);
  await expect(page.getByRole('button',{name:'Entrar',exact:true})).toHaveCSS('border-radius','9999px');
  const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  expect(csp).toContain('ws://127.0.0.1:1420');
  const source=join(fixture,'src/App.tsx'),previous=await readFile(source,'utf8');
  const marker='Ajuda atualizada pelo Fast Refresh.';
  const next=previous.replace('A redefinição de senha é realizada pelos responsáveis pela gestão de usuários do escritório.',marker);
  expect(next).not.toBe(previous);await writeFile(source,next);
  await expect.poll(async()=>{await page.getByRole('button',{name:'Solicitar redefinição de senha'}).click();const updated=await page.getByText(marker).isVisible();if(!updated)await page.keyboard.press('Escape');return updated;},{timeout:8000}).toBe(true);
  await expect(page.getByLabel('E-mail corporativo')).toHaveValue('preservar@example.com');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{
  await application?.close();
  if(server&&server.exitCode===null&&server.connected)server.send('close');
  if(serverClosed)await serverClosed;
  const target=resolve(fixture);
  if(dirname(target)!==resolve(root,'.cache')||!basename(target).startsWith('dev-refresh-'))throw new Error('Unexpected dev fixture directory.');
  await rm(target,{recursive:true,force:true});
 }
});
