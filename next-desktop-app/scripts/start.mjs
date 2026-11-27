import { spawn } from 'node:child_process';
import electron from 'electron';
import { fileURLToPath } from 'node:url';

const environment = { ...process.env };
delete environment.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ['.'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)),
  env: environment,
  stdio: 'inherit',
});
child.on('exit', (code) => process.exit(code ?? 0));
child.on('error', () => { console.error('Não foi possível abrir o Electron.'); process.exit(1); });
