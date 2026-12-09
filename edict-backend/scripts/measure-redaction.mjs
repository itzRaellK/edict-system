// Measures the redaction of personal numbers on a folder of document images or PDFs (docs/plans/ocr-local-tarjas.md).
// Runs inside the worker container (it reaches the OCR service of the treatment stack):
//   docker compose cp <folder> worker:/tmp/redaction-in
//   docker compose exec worker node scripts/measure-redaction.mjs /tmp/redaction-in /tmp/redaction-out
//   docker compose cp worker:/tmp/redaction-out <folder-out>
// For each page: time and numbers found by each engine and by their union, and the covered image for a visual check.
// The report shows only the kind and the last two digits of each number; documents never go to Git.
import {execFile} from 'node:child_process';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {promisify} from 'node:util';
import {combineEngines,coverFilter,findCovers,readPage,toLines} from '/app/dist/document-processing/redact.js';

const run=promisify(execFile);
const [input,output]=process.argv.slice(2);
if(!input||!output){console.error('Uso: node scripts/measure-redaction.mjs <pasta-de-entrada> <pasta-de-saida>');process.exit(1);}
await mkdir(output,{recursive:true});
const ENGINES=(process.env.ENGINES??'tesseract,tesseract_rotated,paddle,doctr').split(',');
const masked=value=>'…'+value.replace(/[^0-9A-Za-z]/g,'').slice(-2);
const rows=[],totals=Object.fromEntries([...ENGINES,'union'].map(name=>[name,{ms:0,found:0}]));

for(const name of (await readdir(input)).sort()){
  const extension=extname(name).slice(1).toLowerCase();
  if(!['pdf','png','jpg','jpeg','webp'].includes(extension))continue;
  let pages=[join(input,name)];
  if(extension==='pdf'){
    const prefix=join(output,name+'-page');
    await run('pdftoppm',['-r','200','-png',join(input,name),prefix]);
    pages=(await readdir(output)).filter(file=>file.startsWith(name+'-page')&&file.endsWith('.png')).sort().map(file=>join(output,file));
  }
  for(const [index,page] of pages.entries()){
    const image=await readFile(page),started=performance.now();
    const read=await readPage(image,AbortSignal.timeout(600000),ENGINES);
    const per=Object.fromEntries(ENGINES.map(engine=>[engine,findCovers(toLines(read.engines[engine].lines.map(line=>line.words)))]));
    const union=combineEngines(Object.values(per));
    // QR codes and barcodes are always covered.
    const codes=read.codes??[];union.boxes.push(...codes);
    const target=join(output,`${name}-${index+1}-tarjado.png`);
    if(union.boxes.length)await run('ffmpeg',['-v','error','-y','-i',page,'-vf',coverFilter(union.boxes),'-frames:v','1',target]);
    else await writeFile(target,image);
    const row={arquivo:name,pagina:index+1,totalMs:Math.round(performance.now()-started)};
    for(const engine of ENGINES){
      row[engine]={ms:read.engines[engine].ms,achados:per[engine].covered.length};
      totals[engine].ms+=read.engines[engine].ms;totals[engine].found+=per[engine].covered.length;
    }
    row.uniao={achados:union.covered.length,numeros:[...union.covered.map(item=>item.kind+masked(item.value)),...codes.map(code=>code.kind==='qr'?'QR':'código de barras')]};
    totals.union.found+=union.covered.length;totals.union.ms+=row.totalMs;
    rows.push(row);
    console.log(`${name} p.${index+1}: ${union.covered.length} números (${row.uniao.numeros.join(', ')}) em ${(row.totalMs/1000).toFixed(1)} s`);
  }
}
const pages=rows.length||1;
const summary=Object.entries(totals).map(([engine,total])=>`| ${engine} | ${(total.ms/pages/1000).toFixed(1)} s | ${total.found} |`).join('\n');
const report=`# Medição das tarjas\n\nPáginas: ${rows.length}\n\n| Motor | Tempo médio por página | Números achados |\n| --- | --- | --- |\n${summary}\n\n`+
  rows.map(row=>`- ${row.arquivo} p.${row.pagina}: ${row.uniao.numeros.join(', ')||'nenhum'} — `+ENGINES.map(engine=>`${engine} ${row[engine].achados}`).join(', ')).join('\n')+'\n';
await writeFile(join(output,'relatorio.md'),report);
console.log('\n'+report);
