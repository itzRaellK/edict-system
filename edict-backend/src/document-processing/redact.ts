import {execFile} from 'node:child_process';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {currentPersonalData,personalMatches,type PersonalKind} from '../privacy/personal-data.js';
import {executionSettings} from '../settings.js';

/**
 * Black bars over personal numbers in page images before a model reads them (pseudonymization, phase 2,
 * docs/plans/ocr-local-tarjas.md). The OCR service of the treatment stack (Tesseract, PaddleOCR, docTR and EasyOCR) finds
 * the text and its boxes; the phase 1 rules, plus numbers next to labels such as "CPF" or "Registro Geral", pick what to
 * cover; a number found by any engine is covered; each covered number gets the request's marker. Nothing here calls a
 * language model, and on failure the caller does not send the image.
 */
const run=promisify(execFile);

/** A word or a text segment (PaddleOCR and EasyOCR return segments of several words) with its box. */
/** whole: a word read on the page turned sideways; its box is in the page's coordinates and is never cut in part. */
export interface OcrWord {text:string;left:number;top:number;width:number;height:number;conf:number;whole?:boolean}
export interface OcrLine {words:OcrWord[];text:string;ranges:{start:number;end:number}[]}
export interface Box {left:number;top:number;width:number;height:number}
export interface Covered {kind:PersonalKind;value:string;label:string|null}
export type OcrEngine='tesseract'|'tesseract_rotated'|'paddle'|'doctr'|'easyocr';

/** Words of a Tesseract TSV (level 5 rows with text), grouped by line (used by tests and as a reference format). */
export function parseTsv(tsv:string):OcrWord[][]{
  const lines=new Map<string,OcrWord[]>();
  for(const row of tsv.split(/\r?\n/).slice(1)){
    const cells=row.split('\t');
    if(cells.length<12||cells[0]!=='5')continue;
    const text=cells.slice(11).join('\t').trim();
    if(!text)continue;
    const [,page,block,par,line,,left,top,width,height,conf]=cells.map(Number) as number[];
    const key=`${page}:${block}:${par}:${line}`;
    lines.set(key,[...lines.get(key)??[],{left:left!,top:top!,width:width!,height:height!,conf:conf!,text}]);
  }
  return [...lines.values()];
}

/** A line's words as one text, with the character range of each word. */
export function toLine(words:readonly OcrWord[]):OcrLine{
  let text='';
  const ranges=words.map(word=>{const start=text.length?text.length+1:0;text+=(text.length?' ':'')+word.text;return {start,end:text.length};});
  return {words:[...words],text,ranges};
}
export const toLines=(lines:readonly (readonly OcrWord[])[])=>lines.map(toLine);

// Labels whose number is covered even out of the usual format (photos lose dots and dashes). The number may be on the
// same line or start the next one (identity cards print the label above the value).
const LABELS:{pattern:RegExp;kind:PersonalKind}[]=[
  {pattern:/\bMATR[IÍ]CULA\b|\bMASP\b/i,kind:'MATRICULA'},
  {pattern:/\bDNV\b|\bNASCIDO\s+VIVO\b/i,kind:'DNV'},
  {pattern:/\bCEP\b/i,kind:'CEP'},
  {pattern:/\bC\.?\s?P\.?\s?F\b\.?/i,kind:'CPF'},
  {pattern:/\bPIS\b|\bNIS\b|\bPASEP\b|\bNIT\b/i,kind:'PIS'},
  {pattern:/\bR\.?\s?G\b\.?|\bREGISTRO\s+GERAL\b|\bIDENTIDADE\b|\bN[ºo°.]{0,2}\s*(?:DO|DE)?\s*DOCUMENTO\b|\bREGISTRO\b|\bCNH\b/i,kind:'RG'},
];
const LABELED_NUMBER=/^[\s:.\-ºo°nN]*([0-9][0-9Xx.\-/\s]{3,46}[0-9Xx])/;
/** A date (dd/mm/aaaa) under a label is not the person's number. */
const DATE=/^\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/;

/**
 * OCR reads some digits as letters (O for 0, I or l for 1, S for 5, B for 8, Z for 2). Inside a run that already looks
 * like a number, those letters become digits; the text keeps its length, so the word boxes still line up.
 */
const CONFUSABLE:Record<string,string>={O:'0',o:'0',D:'0',Q:'0',I:'1',l:'1','|':'1',i:'1',S:'5',s:'5',B:'8',Z:'2',z:'2'};
export function digitize(text:string){
  return text.replace(/[0-9OoDQIl|iSsBZz][0-9OoDQIl|iSsBZz.\-\/ ]{6,}[0-9OoDQIl|iSsBZz]/g,run=>{
    const real=run.replace(/\D/g,'').length,letters=run.replace(/[^OoDQIl|iSsBZz]/g,'').length;
    // Only a run made mostly of digits (a number with a few misread characters), never a word.
    return letters&&real>=6&&real>=letters*3?run.replace(/[OoDQIl|iSsBZz]/g,char=>CONFUSABLE[char]!):run;
  });
}
const numberish=(text:string)=>{const value=digitize(text).trim();return value.replace(/\D/g,'').length>=5&&/^[0-9Xx.\-/\s]+$/.test(value)&&!DATE.test(value);};
const labelOf=(text:string)=>{for(const label of LABELS){const match=label.pattern.exec(text);if(match)return {kind:label.kind,label:match[0],end:match.index+match[0].length};}return null;};

const unite=(boxes:readonly Box[]):Box=>{
  const left=Math.min(...boxes.map(box=>box.left)),top=Math.min(...boxes.map(box=>box.top));
  return {left,top,width:Math.max(...boxes.map(box=>box.left+box.width))-left,height:Math.max(...boxes.map(box=>box.top+box.height))-top};
};

/**
 * Boxes of the characters start..end of a line. A word inside the span is covered whole; a segment only partly inside is
 * cut in proportion to its characters (segments of PaddleOCR and EasyOCR hold a label and the number together).
 */
export function spanBoxes(line:OcrLine,start:number,end:number):Box[]{
  const boxes:Box[]=[];
  for(const [index,word] of line.words.entries()){
    const range=line.ranges[index]!,from=Math.max(start,range.start),to=Math.min(end,range.end);
    if(from>=to)continue;
    const length=range.end-range.start;
    if(from===range.start&&to===range.end||length<=1||word.whole){boxes.push({left:word.left,top:word.top,width:word.width,height:word.height});continue;}
    const left=word.left+Math.floor(word.width*(from-range.start)/length),right=word.left+Math.ceil(word.width*(to-range.start)/length);
    boxes.push({left,top:word.top,width:Math.max(1,right-left),height:word.height});
  }
  return boxes;
}

/** Boxes to cover and the numbers they hide, for the lines of one engine: phase 1 rules, then numbers next to labels. */
export function findCovers(lines:readonly OcrLine[]):{boxes:Box[];covered:Covered[]}{
  const boxes:Box[]=[],covered:Covered[]=[],taken=new Map<OcrLine,{start:number;end:number}[]>();
  const cover=(line:OcrLine,start:number,end:number,kind:PersonalKind,value:string,label:string|null)=>{
    const spans=taken.get(line)??[];
    if(spans.some(span=>start<span.end&&end>span.start))return;
    const pieces=spanBoxes(line,start,end);
    if(!pieces.length)return;
    taken.set(line,[...spans,{start,end}]);
    boxes.push(unite(pieces));covered.push({kind,value:value.trim(),label});
  };
  // Rules and labels run on the text with misread digits fixed (same length: positions stay valid).
  const read=lines.map(line=>digitize(line.text));
  for(const [index,line] of lines.entries())for(const match of personalMatches(read[index]!))cover(line,match.start,match.end,match.kind,match.value,null);
  // Numbers printed sideways (serial of an identity card, along its edge): read on the turned page, covered when long.
  for(const [index,line] of lines.entries())for(const [position,word] of line.words.entries()){
    if(!word.whole)continue;
    const range=line.ranges[position]!,value=read[index]!.slice(range.start,range.end);
    if(value.replace(/\D/g,'').length>=8)cover(line,range.start,range.end,'RG',value,'número na lateral');
  }
  for(const [index,line] of lines.entries()){
    const text=read[index]!,label=labelOf(text);
    if(!label)continue;
    const rest=text.slice(label.end),same=LABELED_NUMBER.exec(rest);
    if(same&&same[1]!.replace(/\D/g,'').length>=5){
      const start=label.end+rest.indexOf(same[1]!);
      cover(line,start,start+same[1]!.length,label.kind,same[1]!,label.label);
      continue;
    }
    // Label alone on its line: the number starts the next line.
    const next=lines[index+1],nextText=read[index+1];
    if(!rest.trim()&&next&&nextText){const below=LABELED_NUMBER.exec(nextText);if(below&&below[1]!.replace(/\D/g,'').length>=5&&!DATE.test(below[1]!.trim())){
      const start=nextText.indexOf(below[1]!);cover(next,start,start+below[1]!.length,label.kind,below[1]!,label.label);continue;
    }}
    // Column of a table or of an identity card: the label heads a column and its numbers are the words right below it.
    const head=unite(spanBoxes(line,label.end-label.label.length,label.end));
    for(const [offset,below] of lines.slice(index+1,index+13).entries()){
      const belowText=read[index+1+offset]!;
      // Another label starts its own column: this one ends there.
      if(offset>0&&labelOf(belowText))break;
      for(const [position,word] of below.words.entries()){
        const overlap=Math.min(head.left+head.width,word.left+word.width)-Math.max(head.left,word.left);
        if(overlap<Math.min(head.width,word.width)*0.4)continue;
        const range=below.ranges[position]!,value=belowText.slice(range.start,range.end);
        if(numberish(value))cover(below,range.start,range.end,label.kind,value.trim(),label.label);
      }
    }
  }
  return {boxes,covered};
}

/** Union of the engines: every box any engine found; each number once (by kind and digits). */
export function combineEngines(results:readonly {boxes:Box[];covered:Covered[]}[]){
  const boxes=results.flatMap(result=>result.boxes),seen=new Set<string>(),covered:Covered[]=[];
  for(const item of results.flatMap(result=>result.covered)){
    const key=item.kind+':'+item.value.replace(/[^0-9A-Za-z]/g,'').toUpperCase();
    if(!seen.has(key)){seen.add(key);covered.push(item);}
  }
  return {boxes,covered};
}

/** ffmpeg filter that fills each box (with a small margin) in black. */
export function coverFilter(boxes:readonly Box[],margin=4){
  return boxes.map(box=>`drawbox=x=${Math.max(0,box.left-margin)}:y=${Math.max(0,box.top-margin)}:w=${box.width+margin*2}:h=${box.height+margin*2}:color=black:t=fill`).join(',');
}

interface ServiceLine {text:string;conf:number;words:OcrWord[]}
/** codes: QR codes and barcodes found on the page; they are always covered (machine data that may carry numbers). */
export interface OcrResponse {width:number;height:number;engines:Partial<Record<OcrEngine,{ms:number;lines:ServiceLine[]}>>;errors:Partial<Record<OcrEngine,string>>;codes?:(Box&{kind:'qr'|'barcode'})[]}

/** Text and boxes of one page from the OCR service. Every requested engine has to answer, or the page fails. */
export async function readPage(image:Buffer,signal:AbortSignal,engines:readonly OcrEngine[]=executionSettings.privacy.ocrEngines):Promise<OcrResponse>{
  const form=new FormData();
  form.append('image',new Blob([new Uint8Array(image)],{type:'image/png'}),'page.png');
  form.append('engines',engines.join(','));
  const response=await fetch(executionSettings.privacy.ocrUrl+'/ocr',{method:'POST',body:form,signal:AbortSignal.any([signal,AbortSignal.timeout(executionSettings.privacy.ocrTimeoutMs)])});
  if(!response.ok)throw new Error('ocr_unavailable');
  const result=await response.json() as OcrResponse;
  if(Object.keys(result.errors??{}).length||engines.some(engine=>!result.engines?.[engine]))throw new Error('ocr_engine_failed');
  return result;
}

/** One page image with its numbers covered, and the marker line the model receives with it. */
export interface RedactedPage {image:Buffer;markers:string}

/**
 * Pages of a PDF or an image with the personal numbers covered. Each covered number is registered in the request's
 * marker table, so the same CPF in the text and in the image is the same [CPF_1]. Throws on any failure: the caller then
 * reads only the (already pseudonymized) extracted text and never sends the image.
 */
export async function redactPages(file:Buffer,extension:string,signal:AbortSignal):Promise<RedactedPage[]>{
  const dir=await mkdtemp(join(tmpdir(),'edict-redact-'));
  try{
    let images:string[];
    if(extension==='pdf'){
      await writeFile(join(dir,'source.pdf'),file);
      await run('pdftoppm',['-r',String(executionSettings.privacy.ocrDpi),'-png',join(dir,'source.pdf'),join(dir,'page')],{signal,timeout:executionSettings.privacy.ocrTimeoutMs});
      images=(await readdir(dir)).filter(name=>name.startsWith('page')&&name.endsWith('.png')).sort().map(name=>join(dir,name));
    }else{
      await writeFile(join(dir,'source.'+extension),file);images=[join(dir,'source.'+extension)];
    }
    if(!images.length)throw new Error('redact_no_pages');
    const table=currentPersonalData(),pages:RedactedPage[]=[];
    for(const [index,path] of images.entries()){
      signal.throwIfAborted();
      const image=await readFile(path);
      const read=await readPage(image,signal);
      const {boxes,covered}=combineEngines(Object.values(read.engines).map(engine=>findCovers(toLines(engine!.lines.map(line=>line.words)))));
      // QR codes and barcodes are covered whatever they hold; the model is told they were there.
      const codes=read.codes??[];boxes.push(...codes);
      const markers=covered.map(item=>`${table.register(item.kind,item.value)}${item.label?` (rótulo ${item.label})`:''}`);
      if(codes.length)markers.push(codes.length===1?'1 código (QR ou de barras)':`${codes.length} códigos (QR ou de barras)`);
      let output=image;
      if(boxes.length){
        const target=join(dir,`covered-${index}.png`);
        await run('ffmpeg',['-v','error','-y','-i',path,'-vf',coverFilter(boxes),'-frames:v','1',target],{signal,timeout:executionSettings.privacy.ocrTimeoutMs});
        output=await readFile(target);
      }
      pages.push({image:output,markers:markers.length?`Números cobertos nesta página: ${markers.join(', ')}.`:'Nenhum número pessoal coberto nesta página.'});
    }
    return pages;
  }finally{await rm(dir,{recursive:true,force:true});}
}
