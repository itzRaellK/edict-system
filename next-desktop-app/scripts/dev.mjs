import {fileURLToPath} from 'node:url';
import {prepareElectron} from './prepare-electron.mjs';
import {launchDesktop} from './desktop-launcher.mjs';

const directory=fileURLToPath(new URL('../',import.meta.url));

async function waitForBundle(url,signal,timeoutMs=120000) {
  const deadline=Date.now()+timeoutMs;
  while(!signal.aborted&&Date.now()<deadline) {
    try {
      const html=await (await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])})).text();
      if(!html.includes('__vite_is_fallback_page__'))return;
    } catch {}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(!signal.aborted)throw new Error('O Vite não concluiu o bundle inicial da interface.');
}
await launchDesktop({directory,prepare:async signal=>{
  let server;
  try {
    const [{createServer}]=await Promise.all([
      import('vite'),
      import('./write-public-config.mjs'),
      prepareElectron(directory),
    ]);
    if(signal.aborted)return {};
    server=await createServer({root:directory,configLoader:'native'});
    if(signal.aborted){await server.close();return {};}
    await server.listen();
    const developmentUrl='http://127.0.0.1:1420';
    // bundledDev serves a fallback page until the first bundle exists. Electron opens
    // only after it, so the window never waits on the fallback's reload signal.
    await waitForBundle(developmentUrl,signal);
    if(signal.aborted){await server.close();return {};}
    return {developmentUrl,close:()=>server.close()};
  } catch(error){await server?.close();throw error;}
}});
