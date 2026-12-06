import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileTypes,fileTypeOf,unsupportedTypeMessage} from '../dist/file-types.js';

test('the desktop accepts exactly the types of the universal catalog',()=>{
 const source=readFileSync(new URL('../../edict-desktop-app/shared/client-documents.ts',import.meta.url),'utf8');
 const list=/CLIENT_FILE_EXTENSIONS=\[([^\]]*)\]/.exec(source)[1].match(/'([^']+)'/g).map(item=>item.slice(1,-1));
 assert.deepEqual([...list].sort(),Object.keys(fileTypes).sort());
});

test('each type says how the treatment handles it, and dangerous or unknown types are left out',()=>{
 assert.equal(fileTypeOf('RG.PDF').handling,'treat');
 assert.equal(fileTypeOf('foto.heic').handling,'convert');
 assert.equal(fileTypeOf('planilha.xlsx').handling,'keep');
 assert.equal(fileTypeOf('audio.opus').family,'audio');
 for(const name of ['virus.exe','script.js','pagina.html','macro.xlsm','macro.docm','desenho.svg','chave.pfx','instalador.msi','lote.bat'])assert.equal(fileTypeOf(name),null,name);
 assert.match(unsupportedTypeMessage('arquivo.xyz'),/\.xyz/);
});
