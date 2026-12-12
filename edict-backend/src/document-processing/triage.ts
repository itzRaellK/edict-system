import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {SaxesParser} from 'saxes';
import {findPersonDocuments} from '../cpf.js';
import {inParallel} from '../parallel.js';
import {validCnpj,validCpf} from '../privacy/personal-data.js';
import {readPage} from './redact.js';
import type {QualityReport} from './quality.js';

const run=promisify(execFile);
type Review=QualityReport['pages'][number];
type Line={text:string;top:number;left:number;width:number;height:number;confidence:number};
type Body={width:number;height:number;lines:Line[]};
type Raster={width:number;height:number};
export type PageRoute={kind:'native'|'ocr';review:Review}|{kind:'vision'};
const visual={kind:'vision'} as const;
const normalize=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const titles=[
  ['Certidão de nascimento',/^certidao de nascimento$/],
  ['Certidão de casamento',/^certidao de casamento$/],
  ['Certidão de óbito',/^certidao de obito$/],
  ['Comprovante de residência',/^comprovante de (?:residencia|endereco)$/],
  ['Declaração de residência',/^declaracao de residencia$/],
  ['Comprovante de situação cadastral no CPF',/^comprovante de situacao cadastral no cpf$/],
  ['Demonstrativo de pagamento',/^(?:demonstrativo de pagamento(?: mensal)?|recibo de pagamento de salario|contracheque|holerite)$/],
  ['Notificação do indeferimento',/^notificacao (?:do|de) indeferimento$/],
] as const;
const nameLabel=/^(?:nome(?: completo)?(?: d[oa] titular)?|titular)$/i;
const numberLabel=/^(?:cpf|cnpj)(?: d[oa] titular)?$/i;
const nameValue=/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)+$/u;
const numberValue=/^(?:\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}|\d{2}[. ]?\d{3}[. ]?\d{3}[\/ ]?\d{4}[- ]?\d{2})$/;
const damaged=/[\uFFFD\uE000-\uF8FF]/u;

function fields(lines:Line[],label:RegExp,value:RegExp,body:Body,minConfidence:number){
  return lines.flatMap(line=>{
    const [field,content,...tail]=line.text.split(':').map(text=>text.trim());
    if(!label.test(field??'')||tail.length||line.confidence<minConfidence)return [];
    if(content&&value.test(content))return [{line,text:content}];
    if(content)return [];
    // A spreadsheet-style label can have a value immediately below it in the same column.
    const column=lines.filter(next=>next.top>line.top+line.height*.65&&next.top-line.top<body.height*.03&&
      Math.abs(next.left-line.left)<body.width*.015&&next.confidence>=minConfidence&&value.test(next.text));
    return column.length===1?[{line,text:column[0]!.text}]:[];
  });
}

/** A short allowlist of explicit forms. Unattributed numbers, extra parties and unclear geometry need vision. */
export function textReview(page:number,body:Body,minConfidence:number):Review|undefined{
  const horizontal=(line:Line)=>line.width>line.height*1.75&&line.left>=0&&line.left+line.width<=body.width+1;
  const lines=body.lines.filter(line=>line.top>body.height*.06&&line.top+line.height<body.height*.91).sort((a,b)=>a.top-b.top);
  if(lines.filter(line=>horizontal(line)&&line.text.length>=12).length<4)return;
  const headings=lines.flatMap(line=>titles.filter(([,pattern])=>pattern.test(normalize(line.text))).map(([type])=>({type,line})));
  if(headings.length!==1)return;
  const {type,line:heading}=headings[0]!;
  if(heading.top>body.height*.48||!horizontal(heading)||heading.confidence<minConfidence)return;
  const names=fields(lines,nameLabel,nameValue,body,minConfidence);
  const numbers=fields(lines,numberLabel,numberValue,body,minConfidence);
  if(names.length!==1||numbers.length!==1)return;
  const {line:nameLine,text:name}=names[0]!;
  const {line:numberLine,text:number}=numbers[0]!;
  const distance=numberLine.top-nameLine.top;
  const stacked=distance>0&&distance<body.height*.12&&Math.abs(nameLine.left-numberLine.left)<body.width*.04;
  const row=Math.abs(distance)<Math.max(nameLine.height,numberLine.height)*.5&&
    numberLine.left>=nameLine.left+nameLine.width;
  if(nameLine.top<=heading.top||numberLine.top<=heading.top||(!stacked&&!row)||
    [nameLine,numberLine].some(line=>!horizontal(line)))return;
  const document=number.replace(/\s/g,'');
  const otherNumbers=findPersonDocuments(body.lines.map(line=>line.text.replace(/([0-9]) (?=[0-9])/g,'$1')));
  if(otherNumbers.length!==1||otherNumbers[0]!==document.replace(/\D/g,'')||!(validCpf(document)||validCnpj(document))||
    body.lines.some(line=>damaged.test(line.text))||
    body.lines.some(line=>/\b(?:filiacao|conjuge|representante|procurador|declarante)\b/.test(normalize(line.text))))return;
  return {page,type,identification:type,findings:[],rotationCorrection:0,holder:{name,document}};
}

function readLayout(xml:string){
  const pages:Body[]=[];
  let page:Body|undefined,line:Line|undefined,word:string|undefined;
  const parser=new SaxesParser();
  parser.on('opentag',({name,attributes:a})=>{
    if(name==='page')page={width:Number(a.width),height:Number(a.height),lines:[]};
    if(name==='line')line={text:'',left:Number(a.xMin),top:Number(a.yMin),
      width:Number(a.xMax)-Number(a.xMin),height:Number(a.yMax)-Number(a.yMin),confidence:100};
    if(name==='word')word='';
  });
  parser.on('text',value=>{if(word!==undefined)word+=value;});
  parser.on('closetag',({name})=>{
    if(name==='word'&&word!==undefined){
      if(line)line.text+=(line.text?' ':'')+word;
      word=undefined;
    }
    if(name==='line'&&line&&page){page.lines.push(line);line=undefined;}
    if(name==='page'&&page){pages.push(page);page=undefined;}
  });
  // Poppler can copy PDF control codes into XHTML. Keep the replacement as evidence of a damaged text layer.
  parser.write(xml.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'\uFFFD')).close();
  return pages;
}

function readRasterList(output:string){
  const rasters=new Map<number,Raster[]>();
  for(const row of output.trim().split(/\r?\n/).slice(2)){
    const fields=row.trim().split(/\s+/);
    if(!['image','stencil'].includes(fields[2]??''))continue;
    const page=Number(fields[0]),xPpi=Number(fields.at(-4)),yPpi=Number(fields.at(-3));
    const raster={width:Number(fields[3])*72/xPpi,height:Number(fields[4])*72/yPpi};
    if(!Number.isFinite(raster.width+raster.height))raster.width=raster.height=Infinity;
    const images=rasters.get(page)??[];
    images.push(raster);
    rasters.set(page,images);
  }
  return rasters;
}

function classify(body:Body,images:Raster[]){
  if(!body.width||!body.height)return 'vision';
  const relevant=images.filter(image=>image.width*image.height>body.width*body.height*.02);
  if(!relevant.length)return 'native';
  if(relevant.length!==1)return 'vision';
  const image=relevant[0]!;
  const [small,large]=[image.width,image.height].sort((a,b)=>a-b);
  const [pageSmall,pageLarge]=[body.width,body.height].sort((a,b)=>a-b);
  // With useful text over an image, the relationship between layers is ambiguous. Send the whole page to vision.
  const central=body.lines.filter(line=>line.top>body.height*.14&&line.top<body.height*.81&&
    (line.text.match(/\p{L}{3,}/gu)?.length??0)>=3&&!damaged.test(line.text));
  return small!>=pageSmall!*.72&&small!<=pageSmall!*1.10&&large!>=pageLarge!*.72&&large!<=pageLarge!*1.10&&
    central.length<4?'ocr':'vision';
}

export async function startTriage(bytes:Buffer,total:number,signal:AbortSignal){
  const options={signal,timeout:120000,maxBuffer:32*1024*1024};
  const dir=await mkdtemp(join(tmpdir(),'edict-triage-'));
  try{
    const source=join(dir,'source.pdf');
    await writeFile(source,bytes,{signal,mode:0o600});
    const [layout,images]=await Promise.allSettled([
      run('pdftotext',['-bbox-layout',source,'-'],options),
      run('pdfimages',['-list',source],options),
    ]);
    if(layout.status!=='fulfilled'||images.status!=='fulfilled')throw new Error('triage_extraction_failed');
    const pages=readLayout(layout.value.stdout),rasters=readRasterList(images.value.stdout);
    if(pages.length!==total)throw new Error('triage_page_count_mismatch');
    const candidates=pages.map((page,index)=>classify(page,rasters.get(index+1)??[]));
    const initial=candidates.map((kind,index):PageRoute|undefined=>{
      if(kind==='ocr')return undefined;
      const review=kind==='native'?textReview(index+1,pages[index]!,100):undefined;
      return review?{kind:'native',review}:visual;
    });
    const scans=candidates.flatMap((kind,index)=>kind==='ocr'?[index]:[]);
    const completed=inParallel(scans,4,async (index):Promise<PageRoute>=>{
      const page=index+1,prefix=join(dir,'ocr-'+page);
      try{
        await run('pdftoppm',['-f',String(page),'-l',String(page),'-scale-to','1800','-png','-singlefile',source,prefix],options);
        const {width,height,engines}=await readPage(await readFile(prefix+'.png',{signal}),signal,['tesseract']);
        const lines=engines.tesseract!.lines.filter(line=>line.words.length>0).map(line=>{
          const left=Math.min(...line.words.map(word=>word.left)),top=Math.min(...line.words.map(word=>word.top));
          return {text:line.text,confidence:line.conf,left,top,
            width:Math.max(...line.words.map(word=>word.left+word.width))-left,
            height:Math.max(...line.words.map(word=>word.top+word.height))-top};
        });
        const review=textReview(page,{width,height,lines},85);
        return review?{kind:'ocr',review}:visual;
      }catch{
        signal.throwIfAborted();
        return visual;
      }finally{await rm(prefix+'.png',{force:true});}
    }).then(scanned=>{
      const routes=initial.map(route=>route??visual);
      for(const [position,index] of scans.entries())routes[index]=scanned[position]!;
      return routes;
    }).finally(()=>rm(dir,{recursive:true,force:true}));
    return {initial,completed};
  }catch(error){
    await rm(dir,{recursive:true,force:true});
    throw error;
  }
}
