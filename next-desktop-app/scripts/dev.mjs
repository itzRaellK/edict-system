import {fileURLToPath} from 'node:url';
import {prepareElectron} from './prepare-electron.mjs';
import {launchDesktop} from './desktop-launcher.mjs';

const directory=fileURLToPath(new URL('../',import.meta.url));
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
    return {developmentUrl:'http://127.0.0.1:1420',close:()=>server.close()};
  } catch(error){await server?.close();throw error;}
}});
