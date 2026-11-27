import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electron from 'electron';
import { fileURLToPath } from 'node:url';

const appDirectory = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root: appDirectory });
await server.listen();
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
