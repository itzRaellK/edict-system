// Builds each lot of cases.mjs as one PDF, with the text of every page known beforehand. raster 'placeholder' (default, any
// machine) draws scans as a blank full-page image, enough for a fake provider; raster 'poppler' (worker container) renders the
// page text to an image with pdftoppm and degrades it with ffmpeg (bad, dark, rotated), for a real vision run.
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
import {PDFDocument,StandardFonts,degrees,rgb} from 'pdf-lib';
const run=promisify(execFile);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
const ascii=text=>text.normalize('NFC');

async function textPdf(text){
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),page=pdf.addPage([595,842]);
  text.split('\n').forEach((line,index)=>page.drawText(ascii(line),{x:48,y:780-index*22,size:index?10:13,font,maxWidth:500}));
  return Buffer.from(await pdf.save());
}
async function scanImage(text,{quality,rotate}={},raster){
  if(raster!=='poppler')return png;
  const dir=await mkdtemp(join(tmpdir(),'evals-doc-'));
  try{
    await writeFile(join(dir,'page.pdf'),await textPdf(text));
    await run('pdftoppm',['-r','110','-png','-singlefile',join(dir,'page.pdf'),join(dir,'page')]);
    const filters=[quality==='bad'?'boxblur=7:3,noise=alls=40':quality==='dark'?'eq=brightness=-0.35:contrast=0.6':'noise=alls=8',rotate===90?'transpose=1':null].filter(Boolean).join(',');
    await run('ffmpeg',['-loglevel','error','-y','-i',join(dir,'page.png'),'-vf',filters,join(dir,'scan.png')]);
    return await readFile(join(dir,'scan.png'));
  }finally{await rm(dir,{recursive:true,force:true});}
}

/** One lot as the treatment receives it: the PDF, the extraction a system PDF would bring, and the truth of each page. */
export async function buildLot(lot,{raster='placeholder'}={}){
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),logo=await pdf.embedPng(png);
  const units=[];
  for(const [index,truth] of lot.pages.entries()){
    const page=pdf.addPage([595,842]);
    if(truth.kind==='scan'){
      const image=await pdf.embedPng(await scanImage(truth.text,truth,raster));
      page.drawImage(image,{x:0,y:0,width:595,height:842});
      units.push({label:`Página ${index+1}`,text:''});continue;
    }
    if(truth.kind!=='blank')truth.text.split('\n').forEach((line,row)=>page.drawText(ascii(line),{x:48,y:780-row*22,size:row?10:13,font,maxWidth:500}));
    if(truth.kind==='logo')page.drawImage(logo,{x:470,y:800,width:80,height:30});
    if(truth.kind==='signed')page.drawImage(logo,{x:300,y:120,width:150,height:50});
    if(truth.kind==='stroked')page.drawSvgPath('M 0 0 C 20 -30 40 30 60 0 C 80 -30 100 30 120 0',{x:300,y:160,borderWidth:1.2,borderColor:rgb(0,0,.4)});
    units.push({label:`Página ${index+1}`,text:truth.text});
  }
  const bytes=Buffer.from(await pdf.save());
  void degrees;
  return {id:lot.id,source:{id:createHash('sha256').update(lot.id).digest('hex').slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5'),
    name:lot.id+'.pdf',mimeType:'application/pdf',sha256:createHash('sha256').update(bytes).digest('hex'),bytes,
    extraction:{coverage:'full',issues:[],units}}};
}
