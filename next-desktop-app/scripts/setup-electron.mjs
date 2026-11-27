import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const result = spawnSync(process.execPath, [require.resolve('electron/install.js')], {
  stdio: 'inherit',
  env: {
    ...process.env,
    electron_config_cache: fileURLToPath(new URL('../.cache/electron-downloads', import.meta.url)),
  },
});
process.exit(result.status ?? 1);
