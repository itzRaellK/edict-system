import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {combineEngines,coverFilter,findCovers,parseTsv,redactPages,spanBoxes,toLine,toLines} from '../dist/document-processing/redact.js';
import {withPersonalData,currentPersonalData} from '../dist/privacy/personal-data.js';

// Tesseract TSV: level, page, block, par, line, word, left, top, width, height, conf, text.
const row=(line,word,left,text,{block=1,top=100}={})=>['5','1',block,'1',line,word,left,top,text.length*20,30,'95',text].join('\t');
const tsv=rows=>['level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',...rows].join('\n');

test('linhas do OCR viram texto com a posição de cada palavra',()=>{
  const lines=toLines(parseTsv(tsv([row(1,1,10,'Nome:'),row(1,2,130,'Maria'),row(2,1,10,'Fone',{top:150}),row(2,2,100,'(31)',{top:150})])));
  assert.deepEqual(lines.map(line=>line.text),['Nome: Maria','Fone (31)']);
  assert.deepEqual(lines[0].ranges,[{start:0,end:5},{start:6,end:11}]);
});

test('cobre números pelas regras da fase 1 e números ao lado de rótulos, inclusive sem pontos e na linha de baixo',()=>{
  const lines=toLines(parseTsv(tsv([
    row(1,1,10,'CPF:'),row(1,2,100,'529.982.247-25'),                 // phase 1 rule (valid CPF)
    row(2,1,10,'RG',{top:150}),row(2,2,60,'12345678',{top:150}),       // label + number without dots
    row(3,1,10,'REGISTRO',{top:200}),row(3,2,200,'GERAL',{top:200}),   // label alone ...
    row(4,1,10,'MG-14.765.123',{top:250}),                             // ... formatted number on the next line
    row(6,1,10,'IDENTIDADE',{top:350}),row(7,1,10,'98765432',{top:400}), // label alone, unformatted number below
    row(5,1,10,'Emitido',{top:300}),row(5,2,180,'em',{top:300}),row(5,3,230,'2020',{top:300}), // a year is not covered
  ])));
  const {boxes,covered}=findCovers(lines);
  // Formatted numbers are found by the phase 1 rules first; the label pass only adds what the format missed.
  assert.deepEqual(covered.map(item=>[item.kind,item.value,item.label]),[
    ['CPF','529.982.247-25',null],['RG','MG-14.765.123',null],['RG','12345678','RG'],['RG','98765432','IDENTIDADE']]);
  assert.deepEqual(boxes[0],{left:100,top:100,width:280,height:30});
  assert.equal(boxes.length,4);
  assert.equal(coverFilter([{left:2,top:10,width:50,height:20}]),'drawbox=x=0:y=6:w=58:h=28:color=black:t=fill');
});

test('trecho com rótulo e número juntos (PaddleOCR, EasyOCR) é tarjado só na parte do número',()=>{
  // "CPF: 529.982.247-25" as one segment 380 px wide: 19 characters, the number from character 5.
  const line=toLine([{text:'CPF: 529.982.247-25',left:100,top:50,width:380,height:30,conf:0.9}]);
  const {boxes,covered}=findCovers([line]);
  assert.deepEqual(covered.map(item=>item.kind),['CPF']);
  assert.deepEqual(boxes,[{left:200,top:50,width:280,height:30}]);
  assert.deepEqual(spanBoxes(line,0,3),[{left:100,top:50,width:60,height:30}]);
});

test('motores unidos: toda caixa encontrada por qualquer um, cada número uma vez',()=>{
  const a={boxes:[{left:1,top:1,width:10,height:10}],covered:[{kind:'CPF',value:'529.982.247-25',label:null}]};
  const b={boxes:[{left:2,top:2,width:10,height:10}],covered:[{kind:'CPF',value:'52998224725',label:'CPF'},{kind:'RG',value:'12345678',label:'RG'}]};
  const combined=combineEngines([a,b]);
  assert.equal(combined.boxes.length,2);
  assert.deepEqual(combined.covered.map(item=>item.kind+':'+item.value),['CPF:529.982.247-25','RG:12345678']);
});

// The OCR service of the treatment stack answers only inside the edict-treatment network (EDICT_OCR_TEST=1 there).
const hasTesseract=process.env.EDICT_OCR_TEST==='1';

// End to end inside the container: a PDF with a CPF is read by Tesseract, covered and registered as a marker.
test('PDF real: o CPF some da imagem e vira o mesmo marcador do texto',{skip:!hasTesseract&&'serviço de OCR só na rede do tratamento'},async()=>{
  const pdf=await PDFDocument.create(),page=pdf.addPage([595,842]),font=await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('CERTIDAO DE TESTE',{x:60,y:760,size:18,font});
  page.drawText('Nome: Maria Ficticia',{x:60,y:720,size:16,font});
  page.drawText('CPF: 529.982.247-25',{x:60,y:690,size:16,font});
  const bytes=Buffer.from(await pdf.save());
  await withPersonalData(async()=>{
    const marker=currentPersonalData().register('CPF','52998224725');
    const pages=await redactPages(bytes,'pdf',AbortSignal.timeout(60000));
    assert.equal(pages.length,1);
    assert.match(pages[0].markers,new RegExp(marker.replace(/[[\]]/g,'\\$&')));
    assert.ok(pages[0].image.length>1000);
  });
});

test('casos que escaparam na medição: coluna de tabela, CEP sem hífen, matrícula, DNV e letra no lugar de dígito',async()=>{
  const {digitize}=await import('../dist/document-processing/redact.js');
  const lines=toLines(parseTsv(tsv([
    // Table: "NIS" heads the second column; the numbers are in the rows below, under the header.
    row(1,1,10,'Nome',{top:100}),row(1,2,400,'NIS',{top:100}),
    row(2,1,10,'Maria',{top:150}),row(2,2,390,'12012345678',{top:150}),
    row(3,1,10,'José',{top:200}),row(3,2,390,'12098765432',{top:200}),
    row(4,1,10,'CEP',{top:250}),row(4,2,90,'35010000',{top:250}),
    row(5,1,10,'Matrícula:',{top:300}),row(5,2,220,'123456',{top:300}),row(5,3,350,'01',{top:300}),row(5,4,400,'55',{top:300}),row(5,5,450,'2020',{top:300}),
    row(5,6,540,'1',{top:300}),row(5,7,570,'00001',{top:300}),row(5,8,680,'001',{top:300}),row(5,9,750,'0000001',{top:300}),row(5,10,900,'12',{top:300}),
    row(6,1,10,'DNV',{top:350}),row(6,2,90,'12-34567890-1',{top:350}),
    row(7,1,10,'CPF',{top:400}),row(7,2,90,'529.982.247-2S',{top:400}),
  ])));
  const values=findCovers(lines).covered.map(item=>[item.kind,item.value]);
  for(const expected of [['PIS','12012345678'],['PIS','12098765432'],['CEP','35010000'],['DNV','12-34567890-1'],['CPF','529.982.247-25']])
    assert.ok(values.some(item=>item[0]===expected[0]&&item[1].replace(/\D/g,'')===expected[1].replace(/\D/g,'')),JSON.stringify(expected)+' '+JSON.stringify(values));
  assert.ok(values.some(item=>item[0]==='MATRICULA'),JSON.stringify(values));
  // Names and words are never "digitized"; dates under a label are not covered.
  assert.equal(digitize('Maria Silva'),'Maria Silva');assert.equal(digitize('529.982.247-2S'),'529.982.247-25');
  const dates=toLines(parseTsv(tsv([row(1,1,10,'REGISTRO',{top:100}),row(2,1,10,'12/05/2015',{top:150})])));
  assert.equal(findCovers(dates).covered.length,0);
});

test('palavra lida com a página girada é coberta inteira, e Masp conta como matrícula',()=>{
  const sideways={text:'A100141446',left:100,top:300,width:30,height:400,conf:90,whole:true};
  const line=toLine([{text:'Série',left:100,top:100,width:30,height:150,conf:90,whole:true},sideways]);
  assert.deepEqual(spanBoxes(line,6,8),[{left:100,top:300,width:30,height:400}]);
  const masp=toLines(parseTsv(tsv([row(1,1,10,'Masp.'),row(1,2,120,'346056-5')])));
  assert.deepEqual(findCovers(masp).covered.map(item=>item.kind),['MATRICULA']);
});
