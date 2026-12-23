// Free benchmark (docs/plans/diagnostico-agentes-documentais.md, triagem de PDFs nativos): which signals code can read on
// each page of a PDF made by a system, to decide when the vision model is really needed. Synthetic documents with fictitious
// data, generated here; no model is called. Runs inside the worker container (Poppler):
//   node /app/dist/bench-native-signals.mjs (copiado com docker cp)
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {PDFDocument,StandardFonts,PDFName,PDFArray,PDFRawStream,decodePDFRawStream,degrees,rgb} from 'pdf-lib';
const run=promisify(execFile);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
const clause=n=>[`Cláusula ${n}. O contratante, pessoa fictícia de avaliação, contrata os serviços do escritório fictício.`,
  'Os honorários correspondem a trinta por cento do proveito econômico obtido ao final do processo.',
  'As partes elegem o foro da comarca fictícia para dirimir as dúvidas deste contrato de avaliação.',
  'Este documento foi gerado eletronicamente pelo sistema e não contém dados de pessoas reais.'];
async function build(kind){
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
  const pages=kind==='blank'?1:kind==='scan'?1:4;
  for(let p=0;p<pages;p++){
    const page=pdf.addPage([595,842]);
    if(kind==='scan'){
      const image=await pdf.embedPng(png);page.drawImage(image,{x:0,y:0,width:595,height:842});
      clause(1).forEach((line,i)=>page.drawText(line,{x:56,y:760-i*20,size:10,font,opacity:0}));continue;
    }
    if(kind==='blank')continue;
    if(kind==='cover'&&p===0){const image=await pdf.embedPng(png);page.drawImage(image,{x:200,y:500,width:200,height:200});page.drawText('Contrato',{x:250,y:450,size:16,font});continue;}
    clause(p+1).forEach((line,i)=>page.drawText(line,{x:56,y:760-i*20,size:10,font}));
    if(kind==='table'){for(let r=0;r<6;r++)page.drawRectangle({x:56,y:500-r*20,width:480,height:20,borderWidth:.5,borderColor:rgb(0,0,0)});}
    if(p===pages-1){
      if(kind==='signature-image'){const image=await pdf.embedPng(png);page.drawImage(image,{x:300,y:120,width:150,height:50});}
      if(kind==='stamp-image'){const image=await pdf.embedPng(png);page.drawImage(image,{x:420,y:100,width:110,height:110});}
      if(kind==='signature-vector')page.drawSvgPath('M 0 0 C 20 -30 40 30 60 0 C 80 -30 100 30 120 0 C 130 -10 140 10 150 0',{x:300,y:160,borderWidth:1.2,borderColor:rgb(0,0,.4)});
      if(kind==='signature-text')page.drawText('Assinado eletronicamente por Pessoa Fictícia em 15/12/2026',{x:56,y:140,size:9,font});
      if(kind==='widget'){const form=pdf.getForm();form.createTextField('assinatura').addToPage(page,{x:300,y:120,width:200,height:40});}
    }
    if(kind==='rotated'&&p===1)page.setRotation(degrees(90));
  }
  return Buffer.from(await pdf.save());
}
function contentOps(pdf,index){
  const page=pdf.getPage(index),contents=page.node.Contents();
  const streams=contents instanceof PDFArray?contents.asArray().map(ref=>pdf.context.lookup(ref)):[contents];
  const text=streams.map(stream=>stream instanceof PDFRawStream?Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1'):'').join('\n');
  // Area of each drawn XObject (image): the current matrix (q/Q stack, products of cm) applied to the unit square.
  const drawn=[];let ctm=[1,0,0,1,0,0];const stack=[],numbers=[];
  const times=(m,n)=>[m[0]*n[0]+m[1]*n[2],m[0]*n[1]+m[1]*n[3],m[2]*n[0]+m[3]*n[2],m[2]*n[1]+m[3]*n[3],m[4]*n[0]+m[5]*n[2]+n[4],m[4]*n[1]+m[5]*n[3]+n[5]];
  for(const token of text.split(/\s+/)){
    if(/^-?[\d.]+$/.test(token)){numbers.push(Number(token));continue;}
    if(token==='q')stack.push(ctm);else if(token==='Q')ctm=stack.pop()??[1,0,0,1,0,0];
    else if(token==='cm'&&numbers.length>=6)ctm=times(numbers.slice(-6),ctm);
    else if(token==='Do')drawn.push(Math.abs(ctm[0]*ctm[3]-ctm[1]*ctm[2]));
    if(!/^\//.test(token))numbers.length=0;
  }
  return {drawn,curves:(text.match(/(?:^|\s)[cvy](?=\s)/g)??[]).length,lines:(text.match(/(?:^|\s)(?:l|re)(?=\s)/g)??[]).length,
    annots:page.node.lookup(PDFName.of('Annots'))?.size?.()??0,rotation:page.getRotation().angle};
}
const kinds=['text','signature-text','table','signature-image','stamp-image','signature-vector','widget','cover','rotated','scan','blank'];
const dir=await mkdtemp(join(tmpdir(),'bench-native-'));
console.log('documento | página | caracteres | imagens (grande/pequena) | curvas | retas | anotações | rotação | rota proposta | ms');
const totals={vision:0,code:0};
for(const kind of kinds){
  const bytes=await build(kind),file=join(dir,kind+'.pdf');await writeFile(file,bytes);
  const started=performance.now();
  const pdf=await PDFDocument.load(bytes);
  const [{stdout:text},{stdout:images}]=await Promise.all([run('pdftotext',['-layout',file,'-']),run('pdfimages',['-list',file])]);
  const pageTexts=text.split('\f');
  void images; // pdfimages counts pixels; a stretched placeholder needs the drawn size, read from the content stream.
  for(let i=0;i<pdf.getPageCount();i++){
    const {width,height}=pdf.getPage(i).getSize(),ops=contentOps(pdf,i);
    const chars=(pageTexts[i]??'').replace(/\s/g,'').length;
    const drawn=ops.drawn;
    const large=drawn.filter(a=>a>width*height*.5).length,small=drawn.filter(a=>a<=width*height*.5).length;
    // Proposed route: blank → code; full-page image → vision (scan); text without images, curves or widgets → code;
    // otherwise vision only for this page.
    const route=!chars&&!drawn.length&&!ops.curves?'código (em branco)':large?'visão (digitalizada)':
      chars<80?'visão (pouco texto)':small||ops.curves||ops.annots?'visão (assinatura/carimbo/campo)':'código (texto)';
    totals[route.startsWith('visão')?'vision':'code']++;
    console.log(`${kind} | ${i+1} | ${chars} | ${large}/${small} | ${ops.curves} | ${ops.lines} | ${ops.annots} | ${ops.rotation} | ${route} | ${Math.round(performance.now()-started)}`);
  }
}
await rm(dir,{recursive:true,force:true});
console.log(`páginas para a visão: ${totals.vision}; resolvidas por código: ${totals.code}`);
