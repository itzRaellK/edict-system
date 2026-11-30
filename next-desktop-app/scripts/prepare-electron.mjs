import { createHash } from 'node:crypto';
import { readdir, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const compilerPath = join(dirname(require.resolve('typescript/package.json')), 'bin/tsc');
const compilerVersion = require('typescript/package.json').version;

async function sources(directory, relative) {
  const found = [];
  for (const entry of await readdir(join(directory, relative), { withFileTypes: true })) {
    const path = `${relative}/${entry.name}`;
    if (entry.isDirectory()) found.push(...await sources(directory, path));
    else if (/\.(cts|ts)$/.test(entry.name)) found.push(path);
  }
  return found.sort();
}
async function digest(directory, files) {
  const contents = await Promise.all(files.map(path => readFile(join(directory, path))));
  const hash = createHash('sha256').update(compilerVersion);
  files.forEach((path, i) => hash.update(path).update('\0').update(contents[i]).update('\0'));
  return hash.digest('hex');
}

export async function prepareElectron(directory) {
  const sourceFiles = [...await sources(directory, 'electron'), ...await sources(directory, 'shared')].sort();
  const outputs = sourceFiles.filter(path => !/\.d\.(cts|ts)$/.test(path)).map(path => `dist-electron/${path.replace(/\.cts$/, '.cjs').replace(/\.ts$/, '.js')}`);
  const inputs = [...sourceFiles, 'tsconfig.electron.json', 'package.json', 'package-lock.json'];
  const signature = await digest(directory, inputs);
  const statePath = join(directory, '.cache/dev-electron-state.json');
  const buildInfo = join(directory, 'dist-electron/.dev.tsbuildinfo');
  let previous;
  try { previous = JSON.parse(await readFile(statePath, 'utf8')); } catch { /* Primeiro preparo. */ }
  let outputSignature;
  try { outputSignature = await digest(directory, outputs); } catch { /* Saída ausente exige emissão. */ }
  if (previous?.signature === signature && previous.outputSignature === outputSignature && outputSignature) return { compiled: false };
  // O cache do TypeScript sozinho não recompõe necessariamente uma saída apagada.
  if (!outputSignature || (previous && previous.outputSignature !== outputSignature)) await rm(buildInfo, { force: true });
  await new Promise((resolve, reject) => {
    const compiler = spawn(process.execPath, [compilerPath, '-p', 'tsconfig.electron.json', '--noEmitOnError', '--incremental', '--tsBuildInfoFile', buildInfo], { cwd: directory, stdio: 'inherit' });
    compiler.once('error', reject);
    compiler.once('exit', code => code === 0 ? resolve() : reject(new Error('Não foi possível compilar o processo principal.')));
  });
  const output = await digest(directory, outputs);
  await mkdir(dirname(statePath), { recursive: true });
  await writeFile(statePath, JSON.stringify({ signature, outputSignature: output }));
  return { compiled: true };
}
