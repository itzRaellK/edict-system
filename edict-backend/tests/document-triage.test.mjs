import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {degrees,PDFDocument,StandardFonts} from 'pdf-lib';
import {DocumentQuality} from '../dist/document-processing/quality.js';
import {textReview} from '../dist/document-processing/triage.js';

const makeLine=(text,top,props={})=>({text,top,left:45,width:180,height:12,confidence:98,...props});
const lines=[
  makeLine('Declaração de residência',120),
  makeLine('Nome da titular: Ana Exemplo',164),
  makeLine('CPF: 000.000.001-91',188),
  makeLine('Documento para fins de teste',225),
];
const body=(lines)=>({width:600,height:800,lines});

test('triage requires explicit, unique, upright and reliable holder evidence',()=>{
  const answer=textReview(2,body(lines),85);
  assert.equal(answer.page,2);
  assert.equal(answer.rotationCorrection,0);
  assert.deepEqual(answer.holder,{name:'Ana Exemplo',document:'000.000.001-91'});
  assert.equal(textReview(2,body([...lines,makeLine('CPF: 000.000.002-72',235)]),85),undefined);
  assert.equal(textReview(2,body([...lines,makeLine('Filiação: Maria Exemplo',235)]),85),undefined);
  assert.equal(textReview(2,body(lines.map(line=>({...line,confidence:78}))),85),undefined);
  assert.equal(textReview(2,body(lines.map(line=>({...line,width:12,height:120}))),85),undefined);
  assert.equal(textReview(2,body(lines.map(line=>({...line,top:700-line.top}))),85),undefined);
  assert.equal(textReview(2,body(lines.map(line=>({...line,text:line.text.replace('001-91','001-92')}))),85),undefined);
});

test('triage can attribute tabular values below neighboring labels',()=>{
  const answer=textReview(1,body([
    lines[0],
    makeLine('Nome',164,{width:35}),
    makeLine('CPF',164,{left:280,width:25}),
    makeLine('Ana Exemplo',182),
    makeLine('000.000.001-91',182,{left:280}),
    lines[3],
    makeLine('Campos legíveis no original',247),
  ]),85);
  assert.deepEqual(answer?.holder,{name:'Ana Exemplo',document:'000.000.001-91'});
});

const popplerAvailable=['pdftotext','pdfimages','pdftoppm'].every(command=>spawnSync(command,['-v']).status===0);
test('hybrid inspection keeps page order and sends uncertain pages to vision',{skip:!popplerAvailable},async()=>{
  const pdf=await PDFDocument.create();
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  for(const rotation of [0,90]){
    const page=pdf.addPage([600,800]);
    for(const line of lines)page.drawText(line.text,{x:line.left,y:800-line.top,font,size:12});
    page.setRotation(degrees(rotation));
  }
  const bytes=Buffer.from(await pdf.save());
  const calls=[],progress=[];
  const quality=new DocumentQuality({async respond(call){
    const metadata=JSON.parse(call.input[0].content[1].text);
    calls.push(metadata.originalPages);
    return {text:JSON.stringify({pages:[{page:2,type:'Documento',identification:'Documento',findings:[],
      rotationCorrection:270,holder:{name:null,document:null}}]}),model:'test',inputTokens:1,outputTokens:1};
  }},'single-4','triage');
  let routes;
  const result=await quality.analyze({id:'test',name:'test.pdf',mimeType:'application/pdf',sha256:'',bytes},
    {signal:AbortSignal.timeout(10000),authorize:async()=>{},inspectionRoutes:value=>{routes=value;},
      progress:async({pages})=>{progress.push(pages.completed);}});
  assert.deepEqual(calls,[[2]]);
  assert.deepEqual(routes,['native','vision']);
  assert.deepEqual(result.report.pages.map(page=>page.page),[1,2]);
  assert.equal(result.report.pages[1].rotationCorrection,270);
  assert.deepEqual(progress,[0,1,2]);
  assert.equal(result.usage.length,1);
  assert.equal(result.report.inspection,'hybrid');
  assert.equal(result.report.limitations.length,1);
});

test('a scan can use local OCR while mixed content goes to visual review',{skip:!popplerAvailable},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'edict-test-scan-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const blank=await PDFDocument.create();
  blank.addPage([600,800]);
  const source=join(dir,'blank.pdf'),prefix=join(dir,'scan');
  await writeFile(source,await blank.save());
  execFileSync('pdftoppm',['-scale-to','800','-png','-singlefile',source,prefix]);
  const pdf=await PDFDocument.create();
  const image=await pdf.embedPng(await readFile(prefix+'.png'));
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([600,800]).drawImage(image,{x:0,y:0,width:600,height:800});
  const mixed=pdf.addPage([600,800]);
  mixed.drawImage(image,{x:0,y:0,width:600,height:800});
  for(let index=0;index<4;index++){
    mixed.drawText('Texto misto na camada digital',{x:40,y:620-index*30,font,size:12});
  }
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push(url);
    assert.equal(options.body.get('engines'),'tesseract');
    return Response.json({width:600,height:800,errors:{},engines:{tesseract:{ms:1,lines:lines.map(line=>({
      text:line.text,conf:line.confidence,words:[line],
    }))}}});
  });
  const visual=[];
  const quality=new DocumentQuality({async respond(call){
    const {originalPages}=JSON.parse(call.input[0].content[1].text);
    visual.push(...originalPages);
    return {text:JSON.stringify({pages:[{page:2,type:'Misto',identification:'Misto',findings:[],
      rotationCorrection:0,holder:{name:null,document:null}}]}),model:'test',inputTokens:1,outputTokens:1};
  }},'single-4','triage');
  let routes;
  await quality.analyze({id:'test',name:'test.pdf',mimeType:'application/pdf',sha256:'',bytes:Buffer.from(await pdf.save())},
    {signal:AbortSignal.timeout(10000),authorize:async()=>{},inspectionRoutes:value=>{routes=value;}});
  assert.equal(calls.length,1);
  assert.deepEqual(visual,[2]);
  assert.deepEqual(routes,['ocr','vision']);
});
