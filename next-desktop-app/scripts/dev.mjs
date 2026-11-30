import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electron from 'electron';
import { fileURLToPath } from 'node:url';
import { prepareElectron } from './prepare-electron.mjs';

const appDirectory = fileURLToPath(new URL('../', import.meta.url));
const started = performance.now();
// Mantém a mesma allowlist de configuração usada no build, sem subprocesso npm.
await import('./write-public-config.mjs');
let server;
try {
  await Promise.all([prepareElectron(appDirectory), (async () => {
    server = await createServer({ root: appDirectory, configLoader: 'native' });
    await server.listen();
  })()]);
} catch (error) { await server?.close(); throw error; }
console.log(`Modo dev preparado em ${Math.round(performance.now() - started)} ms.`);
server.printUrls();
const environment = { ...process.env, NEXT_DEV_SERVER_URL: 'http://127.0.0.1:1420' };
delete environment.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ['.'], { cwd: appDirectory, env: environment, stdio: 'inherit' });
let closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  child.kill();
  await server.close();
  process.exit(code);
}
child.on('exit', (code) => close(code ?? 0));
child.on('error', () => close(1));
process.on('SIGINT', () => close());
process.on('SIGTERM', () => close());
