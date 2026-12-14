import {fileURLToPath} from 'node:url';
import {TextDecoder} from 'node:util';
import {parse} from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {SaxesParser} from 'saxes';
import {ServiceError} from '../errors.js';
import {executionSettings} from '../settings.js';
import {clientFileTypes} from '../file-types.js';
export interface Unit {label:string;text:string}
export interface Extraction {units:Unit[];coverage:'full'|'partial'|'none';issues:string[]}

export function formatDocumentPoint(text:string,source:string):string{
 const reference=source.replace(/^Página\s+(\d+)$/iu,'PG. $1');
 return `${text.replace(/\s+/gu,' ').replace(/ — /gu,', ').trim().replace(/[.,]$/u,'')}, ${reference}`;
}

export const fileTypes:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv',txt:'text/plain',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
/**
 * Chat attachments accept every client folder type up to the storage limit. Only the types the Sophia reads,
 * within the reading limit, are opened; the rest are stored as they are and named from the file name.
 */
export function inspectAttachment(name:string,head:Buffer,size:number){
 const extension=name.toLowerCase().split('.').at(-1)!,mime=clientFileTypes[extension];
 if(!mime||!name.trim()||name.length>255||!name.includes('.')||/[\/\x00-\x1f]/.test(name))throw new ServiceError('document_type_not_supported',400);
 if(!size||size>executionSettings.documents.maxStoredFileBytes)throw new ServiceError('document_too_large',413);
 if(extension==='png'&&!head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new ServiceError('invalid_document',400);
 if(['jpg','jpeg'].includes(extension)&&(head[0]!==255||head[1]!==216||head[2]!==255))throw new ServiceError('invalid_document',400);
 if(extension==='webp'&&(head.subarray(0,4).toString()!=='RIFF'||head.subarray(8,12).toString()!=='WEBP'))throw new ServiceError('invalid_document',400);
 if(extension==='pdf'&&head.subarray(0,5).toString()!=='%PDF-')throw new ServiceError('invalid_document',400);
 return {extension,mime,readable:!!fileTypes[extension]&&size<=executionSettings.documents.maxFileBytes};
}
export function inspectFile(name:string,bytes:Buffer){
 const extension=name.toLowerCase().split('.').at(-1)!;
 if(!fileTypes[extension]||!name.trim()||name.length>255||/[\\/\x00-\x1f]/.test(name))throw new ServiceError('document_type_not_supported',400);
 if(!bytes.length||bytes.length>executionSettings.documents.maxFileBytes)throw new ServiceError('document_too_large',413);
 if(extension==='png'&&!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new ServiceError('invalid_document',400);
 if(['jpg','jpeg'].includes(extension)&&(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255))throw new ServiceError('invalid_document',400);
 if(extension==='webp'&&(bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP'))throw new ServiceError('invalid_document',400);
 if(extension==='pdf'&&bytes.subarray(0,5).toString()!=='%PDF-')throw new ServiceError('invalid_document',400);
 if(['docx','xlsx'].includes(extension))inspectZip(bytes,extension);
 if(['txt','csv'].includes(extension)){const text=decode(bytes);if(text.includes('\0'))throw new ServiceError('invalid_document',400);}
 return {extension,mime:fileTypes[extension]!};
}
function decode(bytes:Buffer){try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new ServiceError('document_encoding_not_supported',400);}}
// Inspect the central directory before a library expands an Office archive.
export function inspectZip(bytes:Buffer,extension:string){
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(bytes.readUInt32LE(i)===0x06054b50&&i+22+bytes.readUInt16LE(i+20)===bytes.length){end=i;break;}}
 if(end<0||bytes.readUInt16LE(end+4)!==0||bytes.readUInt16LE(end+6)!==0)throw new ServiceError('invalid_document',400);
 const count=bytes.readUInt16LE(end+10),offset=bytes.readUInt32LE(end+16),size=bytes.readUInt32LE(end+12);
 if(count===65535||offset===0xffffffff||offset+size>end)throw new ServiceError('invalid_document',400);
 let position=offset,total=0,expected=false;const names=new Set<string>();
 for(let n=0;n<count;n++){
  if(position+46>end||bytes.readUInt32LE(position)!==0x02014b50)throw new ServiceError('invalid_document',400);
  const flags=bytes.readUInt16LE(position+8),expanded=bytes.readUInt32LE(position+24),length=bytes.readUInt16LE(position+28),extra=bytes.readUInt16LE(position+30),comment=bytes.readUInt16LE(position+32);
  if(flags&1||expanded===0xffffffff||position+46+length+extra+comment>end)throw new ServiceError('invalid_document',400);
  const name=bytes.subarray(position+46,position+46+length).toString('utf8');
  if(names.has(name))throw new ServiceError('invalid_document',400);names.add(name);
  total+=expanded;if(total>executionSettings.documents.maxExpandedBytes)throw new ServiceError('document_too_large',413);
  if(name===(extension==='docx'?'word/document.xml':'xl/workbook.xml'))expected=true;
  position+=46+length+extra+comment;
 }
 if(!expected||position!==offset+size)throw new ServiceError('invalid_document',400);
 return names;
}
async function extractContent(bytes:Buffer,extension:string,signal:AbortSignal):Promise<Extraction>{
 signal.throwIfAborted();let result:Extraction;
 if(['png','jpg','jpeg','webp'].includes(extension))return {units:[{label:'Imagem',text:''}],coverage:'partial',issues:['Leitura visual pendente.']};
 if(extension==='pdf'){
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:Uint8Array.from(bytes),useSystemFonts:false,disableFontFace:true,verbosity:0,standardFontDataUrl:fileURLToPath(new URL('../../node_modules/pdfjs-dist/standard_fonts/',import.meta.url))+'/'}),document=await task.promise;
  try{const units:Unit[]=[];for(let number=1;number<=document.numPages;number++){signal.throwIfAborted();const page=await document.getPage(number),items=await page.getTextContent();
    const text=items.items.map(item=>'str' in item?item.str+('hasEOL' in item&&item.hasEOL?'\n':' '):'').join('').trim();units.push({label:'Página '+number,text});page.cleanup();}
   result={units,coverage:units.every(unit=>!!unit.text)?'full':'partial',issues:units.some(unit=>!unit.text)?['Há páginas sem texto extraível; precisam de leitura visual/OCR.']:[]};
  }finally{await task.destroy();}
 }else if(extension==='docx'){
  const names=inspectZip(bytes,'docx'),zip=await JSZip.loadAsync(bytes),units:Unit[]=[];
  const parts=[...names].filter(name=>/^word\/.*[.]xml$/.test(name)).sort((a,b)=>a==='word/document.xml'?-1:b==='word/document.xml'?1:a.localeCompare(b));
  for(const name of parts){
   signal.throwIfAborted();const raw=await zip.file(name)!.async('nodebuffer');let source:string;
   try{source=new TextDecoder(raw[0]===255&&raw[1]===254?'utf-16le':raw[0]===254&&raw[1]===255?'utf-16be':'utf-8',{fatal:true}).decode(raw);}catch{throw new ServiceError('invalid_document',400);}
   if(/<!DOCTYPE|<!ENTITY/i.test(source))throw new ServiceError('invalid_document',400);
   const stack:string[]=[],parser=new SaxesParser({xmlns:true});let text='';
   parser.on('opentag',node=>{stack.push(node.local);if(stack.length>128)throw new ServiceError('invalid_document',400);
    if(node.local==='tab')text+='\t';if(['br','cr'].includes(node.local))text+='\n';
    if(node.local==='delText')text+='[Texto excluído na revisão] ';if(node.local==='instrText')text+='[Campo] ';
    if(['footnote','endnote','comment'].includes(node.local)){const id=Object.values(node.attributes).find(attribute=>attribute.local==='id')?.value;if(id!==undefined)text+='\n['+node.local+' '+id+'] ';}
   });
   parser.on('text',value=>{if(['t','delText','instrText'].includes(stack.at(-1)??''))text+=value;});
   parser.on('closetag',node=>{if(['p','tr'].includes(node.local))text+='\n';if(node.local==='tc')text+=' | ';stack.pop();});
   try{parser.write(source).close();}catch(error){if(error instanceof ServiceError)throw error;throw new ServiceError('invalid_document',400);}
   if(!text.trim())continue;
   const label=name==='word/document.xml'?'Corpo do documento':name.includes('/header')?'Cabeçalho '+name.match(/header(\d+)/)?.[1]:name.includes('/footer')?'Rodapé '+name.match(/footer(\d+)/)?.[1]:name.endsWith('/footnotes.xml')?'Notas de rodapé':name.endsWith('/endnotes.xml')?'Notas finais':name.endsWith('/comments.xml')?'Comentários':name;
   units.push({label,text:text.trim()});
  }
  const issues=[...names].some(name=>/^word\/(media|charts|embeddings)\//.test(name))?['O original contém imagens ou objetos que não fazem parte da extração textual.']:[];
  result={units,coverage:issues.length?'partial':'full',issues};
 }else if(extension==='xlsx'){
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes as any);const units:Unit[]=[];
  workbook.eachSheet(sheet=>{const lines:string[]=[];sheet.eachRow({includeEmpty:false},row=>{const cells:string[]=[];row.eachCell({includeEmpty:false},cell=>{const value=cell.value;if(value!==null)cells.push(cell.address+': '+(typeof value==='object'||typeof value==='string'&&/[\r\n]/u.test(value)?JSON.stringify(value):String(value)));});lines.push(cells.join(' | '));});units.push({label:sheet.name,text:lines.join('\n')});});
  const names=inspectZip(bytes,'xlsx'),issues=[...names].some(name=>/^xl\/(media|charts|drawings|embeddings)\//.test(name))?['Gráficos, imagens e desenhos permanecem disponíveis no original; a extração inclui todas as células preenchidas, com fórmulas e resultados armazenados.']:[];
  result={units,coverage:issues.length?'partial':'full',issues};
 }else if(extension==='csv'){
  const text=decode(bytes),counts:Record<string,number>={',':0,';':0,'\t':0};let quoted=false;
  for(let i=0;i<text.length;i++){const char=text[i];if(char==='"'){if(quoted&&text[i+1]==='"'){i++;continue;}quoted=!quoted;}else if(!quoted){if(char==='\n'||char==='\r')break;if(Object.hasOwn(counts,char))counts[char]++;}}
  const delimiter=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
  const rows=parse(text,{bom:true,delimiter,relax_column_count:true}) as string[][];
  result={units:[{label:'Planilha CSV',text:rows.map((row,index)=>JSON.stringify({row:index+1,cells:row})).join('\n')}],coverage:'full',issues:[]};
 }else result={units:[{label:'Texto',text:decode(bytes)}],coverage:'full',issues:[]};
 if(Buffer.byteLength(JSON.stringify(result))>executionSettings.documents.maxExpandedBytes)throw new ServiceError('document_too_large',413);
 return result;
}
export async function extract(bytes:Buffer,extension:string,signal:AbortSignal):Promise<Extraction>{
 try{return await extractContent(bytes,extension,signal);}catch(error){if(error instanceof ServiceError)throw error;if(signal.aborted)throw new ServiceError('run_timeout',504);throw new ServiceError('invalid_document',400);}
}
export function sections(units:Unit[]){const result:{ordinal:number;unit:string;start:number;end:number;text:string}[]=[];const {chunkCharacters,chunkOverlap}=executionSettings.documents;
 for(const unit of units)for(let start=0;start<unit.text.length;start+=chunkCharacters-chunkOverlap){const text=unit.text.slice(start,start+chunkCharacters);if(text.trim())result.push({ordinal:result.length,unit:unit.label,start,end:start+text.length,text});if(start+chunkCharacters>=unit.text.length)break;}
 return result;
}
