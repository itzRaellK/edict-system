import { readFile, readdir } from 'node:fs/promises';
import { parseEnv } from 'node:util';

let values = {};
try {
  values = parseEnv(await readFile(new URL('../../.env.local', import.meta.url), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const privateEntries = Object.entries(values).filter(([name, value]) =>
  value.length > 8 && /SECRET|CONNECTION_STRING|APPLICATION_KEY|KEY_ID/.test(name),
);
async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) await inspect(path);
    else {
      const content = await readFile(path, 'utf8');
      for (const [name, value] of privateEntries) {
        if (content.includes(value)) throw new Error(`Credencial privada encontrada no build: ${name}`);
      }
    }
  }
}
await inspect(new URL('../dist/', import.meta.url));
await inspect(new URL('../dist-electron/', import.meta.url));
await inspect(new URL('../.generated/', import.meta.url));
console.log('Build verificado: nenhuma credencial privada do ambiente nos artefatos.');
