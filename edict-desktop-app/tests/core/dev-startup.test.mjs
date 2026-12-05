import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { prepareElectron } from '../../scripts/prepare-electron.mjs';

test('preparo do Electron reutiliza saídas válidas e invalida código alterado, saídas ausentes e erros', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'edict-dev-'));
  try {
    await mkdir(join(directory, 'electron')); await mkdir(join(directory, 'shared'));
    await writeFile(join(directory, 'package.json'), '{"type":"module"}');
    await writeFile(join(directory, 'package-lock.json'), '{}');
    await writeFile(join(directory, 'tsconfig.electron.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'NodeNext', rootDir: '.', outDir: 'dist-electron', strict: true, types: [] }, include: ['electron/**/*.cts', 'shared/**/*.ts'] }));
    const source = join(directory, 'electron/main.cts'), output = join(directory, 'dist-electron/electron/main.cjs');
    await writeFile(source, 'export const value: number = 1;');
    await t.test('compila uma vez e reutiliza somente os mesmos conteúdos', async () => {
      assert.equal((await prepareElectron(directory)).compiled, true);
      assert.equal((await prepareElectron(directory)).compiled, false);
      await writeFile(source, 'export const value: number = 2;');
      assert.equal((await prepareElectron(directory)).compiled, true);
      assert.match(await readFile(output, 'utf8'), /value = 2/);
    });
    await t.test('recompõe arquivos apagados ou alterados', async () => {
      await rm(output);
      assert.equal((await prepareElectron(directory)).compiled, true);
      assert.match(await readFile(output, 'utf8'), /value = 2/);
      await writeFile(output, 'conteúdo alterado');
      assert.equal((await prepareElectron(directory)).compiled, true);
      assert.match(await readFile(output, 'utf8'), /value = 2/);
    });
    await t.test('erros nunca passam como cache válido nem substituem a saída anterior', async () => {
      const valid = await readFile(output, 'utf8');
      await writeFile(source, 'export const value: number = "inválido";');
      await assert.rejects(prepareElectron(directory), /Não foi possível compilar/);
      await assert.rejects(prepareElectron(directory), /Não foi possível compilar/);
      assert.equal(await readFile(output, 'utf8'), valid);
    });
  } finally {
    const target = resolve(directory);
    if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith('edict-dev-')) throw new Error('Diretório temporário inesperado.');
    await rm(target, { recursive: true, force: true });
  }
});
