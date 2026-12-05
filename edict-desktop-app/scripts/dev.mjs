import {fileURLToPath} from 'node:url';
import {prepareElectron} from './prepare-electron.mjs';
import {launchDesktop} from './desktop-launcher.mjs';
import {waitForBundle} from './wait-for-bundle.mjs';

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
    const developmentUrl='http://127.0.0.1:1420';
    await waitForBundle(developmentUrl,signal);
    if(signal.aborted){await server.close();return {};}
    return {developmentUrl,close:()=>server.close()};
  } catch(error){await server?.close();throw error;}
}});
