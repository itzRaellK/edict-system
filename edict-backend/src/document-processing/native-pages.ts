import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {PDFArray,PDFDict,PDFDocument,PDFName,PDFRawStream,decodePDFRawStream} from 'pdf-lib';
import {findPersonDocuments} from '../cpf.js';
import {validCpf} from '../privacy/personal-data.js';

/**
 * Text route of the triage (docs/plans/diagnostico-agentes-documentais.md): decides by code which pages of a PDF made by a
 * system need the vision model. A page whose text is readable and that has nothing drawn over it (image, curve, field) is
 * read from its text; a blank page is told by code; any doubt goes to vision, as today.
 */
/** signals: what the code saw on the page, compact, for the trace (no text of the page). */
export interface RouteSignals {characters:number;letterShare:number;images:number;repeatedImages:number;largestImage:number;curves:number;annotations:number;
  rotation:number;rotatedText:boolean;invisibleText:boolean;damaged:boolean;textShown:number}
export type NativeRoute={kind:'text'|'blank'|'vision';reason:string;signals:RouteSignals};
interface Drawn {key:string;area:number}
export interface PageSignals {characters:number;letters:number;damaged:boolean;invisibleText:boolean;rotatedText:boolean;textShown:number;rotation:number;
  images:Drawn[];curves:number;annotations:number;area:number}

const damagedText=/[\uFFFD\uE000-\uF8FF]/u;
const times=(m:number[],n:number[])=>[m[0]!*n[0]!+m[1]!*n[2]!,m[0]!*n[1]!+m[1]!*n[3]!,m[2]!*n[0]!+m[3]!*n[2]!,m[2]!*n[1]!+m[3]!*n[3]!,
  m[4]!*n[0]!+m[5]!*n[2]!+n[4]!,m[4]!*n[1]!+m[5]!*n[3]!+n[5]!];

function content(pdf:PDFDocument,index:number){
  const node=pdf.getPage(index).node,contents=node.Contents();
  if(!contents)return '';
  const streams=contents instanceof PDFArray?contents.asArray().map(ref=>pdf.context.lookup(ref)):[contents];
  return streams.map(stream=>stream instanceof PDFRawStream?Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1'):'').join('\n');
}

/** What is drawn on a page, read from its content stream (q/Q, cm, Tm, Tr, Do and path operators). */
export function pageSignals(pdf:PDFDocument,index:number,text:string):PageSignals{
  const page=pdf.getPage(index),{width,height}=page.getSize();
  const images:Drawn[]=[];let ctm=[1,0,0,1,0,0];const stack:number[][]=[],numbers:number[]=[];
  // The same image has a different name on each page: the object it points to identifies it (a logo repeated on every page).
  const objects=page.node.Resources()?.lookupMaybe(PDFName.of('XObject'),PDFDict);
  const objectOf=(value:string)=>objects?.get(PDFName.of(value.slice(1)))?.toString()??value;
  let curves=0,invisibleText=false,rotatedText=false,textShown=0,name='';
  for(const token of content(pdf,index).split(/\s+/)){
    if(/^-?(?:\d+\.?\d*|\.\d+)$/.test(token)){numbers.push(Number(token));continue;}
    if(token.startsWith('/'))name=token;
    else if(token==='q')stack.push(ctm);
    else if(token==='Q')ctm=stack.pop()??[1,0,0,1,0,0];
    else if(token==='cm'&&numbers.length>=6)ctm=times(numbers.slice(-6),ctm);
    else if(token==='Do')images.push({key:objectOf(name)+':'+ctm.map(value=>Math.round(value)).join(','),area:Math.abs(ctm[0]!*ctm[3]!-ctm[1]!*ctm[2]!)});
    else if(token==='c'||token==='v'||token==='y')curves++;
    else if(token==='Tr'&&numbers.at(-1)===3)invisibleText=true;
    else if(token==='Tm'&&numbers.length>=6){const [a,b,c]=numbers.slice(-6);if(Math.abs(b!)>1e-3||Math.abs(c!)>1e-3||a!<0)rotatedText=true;}
    // Text shown under a rotated matrix (cm), as some generators rotate the whole text block instead of its text matrix.
    else if(token==='Tj'||token==='TJ'||token==="'"||token==='"'){textShown++;if(Math.abs(ctm[1]!)>1e-3||Math.abs(ctm[2]!)>1e-3||ctm[0]!<0)rotatedText=true;}
    if(!token.startsWith('/'))numbers.length=0;
  }
  const visible=text.replace(/\s/g,'');
  return {characters:visible.length,letters:(visible.match(/\p{L}/gu)??[]).length,damaged:damagedText.test(text),invisibleText,rotatedText,textShown,
    rotation:page.getRotation().angle%360,images,curves,annotations:page.node.lookupMaybe(PDFName.of('Annots'),PDFArray)?.size()??0,area:width*height};
}

/**
 * One route per page. An image drawn the same way (same object, same place) on every page of a document of two or more pages
 * is a header or a logo and does not send the page to vision; any other image does.
 */
export function routePages(pages:readonly PageSignals[],minimumCharacters=80):NativeRoute[]{
  const repeated=new Set(pages.length>1?pages[0]!.images.map(image=>image.key).filter(key=>pages.every(page=>page.images.some(image=>image.key===key))):[]);
  return pages.map(page=>{
    const images=page.images.filter(image=>!repeated.has(image.key));
    const signals:RouteSignals={characters:page.characters,letterShare:page.characters?Number((page.letters/page.characters).toFixed(2)):0,images:images.length,
      repeatedImages:page.images.length-images.length,largestImage:Number((Math.max(0,...page.images.map(image=>image.area))/page.area).toFixed(2)),curves:page.curves,
      annotations:page.annotations,rotation:page.rotation,rotatedText:page.rotatedText,invisibleText:page.invisibleText,damaged:page.damaged,textShown:page.textShown};
    const route=(kind:NativeRoute['kind'],reason:string):NativeRoute=>({kind,reason,signals});
    if(!page.characters&&page.textShown)return route('vision','texto desenhado que a leitura não extraiu');
    if(!page.characters&&!page.images.length&&!page.curves&&!page.annotations)return route('blank','sem texto nem desenho');
    if(images.some(image=>image.area>page.area*.5))return route('vision','imagem na página inteira (digitalizada)');
    if(page.invisibleText)return route('vision','texto invisível');
    if(page.damaged||page.characters&&page.letters/page.characters<.5)return route('vision','texto danificado');
    if(page.rotation||page.rotatedText)return route('vision','página ou texto girado');
    if(page.characters<minimumCharacters)return route('vision','pouco texto');
    if(images.length)return route('vision','imagem sobre o texto (assinatura, carimbo, foto)');
    if(page.curves)return route('vision','traço desenhado (assinatura, rubrica)');
    if(page.annotations)return route('vision','campo ou anotação');
    return route('text','texto legível sem nada desenhado');
  });
}

/** The CPF of the page when it shows exactly one valid CPF; two or more people, or none, leave the holder to the next steps. */
export function textHolder(text:string){
  const cpfs=findPersonDocuments([text.replace(/(\d) (?=\d)/g,'$1')]).filter(value=>value.length===11&&validCpf(value));
  return {name:null,document:cpfs.length===1?cpfs[0]!:null,people:cpfs.length};
}

const run=promisify(execFile);
/** Text of each page by Poppler (pdftotext), used when the upload did not bring a full extraction with one unit per page. */
export async function pageTexts(bytes:Buffer,total:number,signal:AbortSignal){
  const dir=await mkdtemp(join(tmpdir(),'edict-native-'));
  try{
    const source=join(dir,'source.pdf');
    await writeFile(source,bytes,{signal,mode:0o600});
    const {stdout}=await run('pdftotext',['-enc','UTF-8','-layout',source,'-'],{signal,timeout:120000,maxBuffer:32*1024*1024});
    const pages=stdout.split('\f');
    return pages.length>=total?pages.slice(0,total):null;
  }finally{await rm(dir,{recursive:true,force:true});}
}
