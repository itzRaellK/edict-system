import JSZip from 'jszip';
import {ServiceError} from '../errors.js';
import {inlineRuns,type WrittenBlock} from './blocks.js';

/**
 * Builds a pleading from the single base DOCX of its type. The base owns every visual decision (letterhead, page, named
 * styles, signatures); this module only writes blocks in the markers and points to those styles, so changing a style in
 * Word changes every pleading generated afterwards. Styles are found by their visible name, which Word preserves.
 */
export const BASE_STYLES={
  address:'Edict Endereçamento',heading:'Edict Título',subheading:'Edict Subtítulo',action:'Edict Ação',
  paragraph:'Edict Parágrafo',quotation:'Edict Citação',letters:'Edict Alínea',numbers:'Edict Numerada',
  summary:'Edict Quadro',summaryLabel:'Edict Quadro Rótulo',summaryValue:'Edict Quadro Valor',
  signature:'Edict Assinatura',signatureOab:'Edict Assinatura OAB',
  bold:'Edict Destaque',check:'Edict Conferir',
} as const;
type StyleRole=keyof typeof BASE_STYLES;
/** Markers, each alone in its own paragraph. Regions receive blocks; lines receive one text and keep their style. */
export const BASE_MARKERS=['enderecamento','corpo','local','assinaturas','anexos'] as const;
type Marker=typeof BASE_MARKERS[number];
const REQUIRED:readonly Marker[]=['corpo'];

/** Who signs, by line and place in the line; a null name is a responsible person not yet known. */
export interface Signature {line:number;position:number;name:string|null;oab:string|null}
/** MG221911, as the registration keeps it, becomes OAB/MG 221.911. */
export const formatOab=(oab:string)=>`OAB/${oab.slice(0,2)} ${oab.slice(2).replace(/^\d+/,digits=>digits.replace(/\B(?=(\d{3})+$)/g,'.'))}`;

export interface PleadingContent {
  address:string;
  body:readonly WrittenBlock[];
  /** City and date line of the closing. */
  place:string;
  signatures:readonly Signature[];
  attachments:readonly WrittenBlock[];
  /** Party and representative: the first mention of each in the body is bold without depending on the model. */
  names:readonly string[];
}

const escape=(value:string)=>value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const unescape=(value:string)=>value.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
const PARAGRAPH=/<w:p(?:\s(?:[^>]*[^>\/])?)?>(?:(?!<w:p[\s>])[\s\S])*?<\/w:p>/g;
const textOf=(xml:string)=>[...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(match=>unescape(match[1]!)).join('');
const markerOf=(paragraph:string)=>/^\{\{([a-z_]+)\}\}$/.exec(textOf(paragraph).trim())?.[1];

interface Base {zip:JSZip;document:string;numbering:string;styles:Map<string,{id:string;numbering?:string}>;markers:string[]}
async function open(bytes:Uint8Array):Promise<Base>{
  const zip=await JSZip.loadAsync(bytes).catch(()=>{throw new ServiceError('pleading_base_invalid',422,'not a DOCX');});
  const read=async(path:string)=>await zip.file(path)?.async('string')??'';
  const [document,styleXml,numbering]=await Promise.all([read('word/document.xml'),read('word/styles.xml'),read('word/numbering.xml')]);
  if(!document)throw new ServiceError('pleading_base_invalid',422,'not a DOCX');
  const styles=new Map<string,{id:string;numbering?:string}>();
  for(const [xml,attributes] of styleXml.matchAll(/<w:style\s([^>]*)>[\s\S]*?<\/w:style>/g)){
    const id=/w:styleId="([^"]+)"/.exec(attributes!)?.[1],name=/<w:name w:val="([^"]+)"/.exec(xml)?.[1];
    if(id&&name)styles.set(unescape(name),{id,numbering:/<w:numId w:val="(\d+)"/.exec(xml)?.[1]});
  }
  return {zip,document,numbering,styles,markers:(document.match(PARAGRAPH)??[]).map(markerOf).filter(value=>value!==undefined)};
}

/** What a base DOCX lacks or has in excess; empty when it can be used. The screen shows it when the file is sent. */
export async function checkBase(bytes:Uint8Array){
  const base=await open(bytes);return problems(base);
}
function problems(base:Base){
  const known=new Set<string>(BASE_MARKERS),every=[...new Set([...textOf(base.document).matchAll(/\{\{([^}]*)\}\}/g)].map(match=>match[1]!))];
  return {
    missingStyles:Object.values(BASE_STYLES).filter(name=>!base.styles.has(name)),
    missingMarkers:REQUIRED.filter(name=>!base.markers.includes(name)),
    // Unknown, repeated or sharing the paragraph with other text: it would stay visible in the pleading.
    invalidMarkers:every.filter(name=>!known.has(name)||base.markers.filter(marker=>marker===name).length!==1),
  };
}

export async function renderPleading(bytes:Uint8Array,content:PleadingContent):Promise<Buffer>{
  const base=await open(bytes),found=problems(base),lacking=Object.values(found).flat();
  if(lacking.length)throw new ServiceError('pleading_base_invalid',422,lacking.join(', '));
  const style=(role:StyleRole)=>base.styles.get(BASE_STYLES[role])!;
  const pending=new Set(content.names.map(name=>name.trim()).filter(Boolean));
  let numbering=base.numbering;

  const run=(value:string,character?:'bold'|'check')=>
    `<w:r>${character?`<w:rPr><w:rStyle w:val="${escape(style(character).id)}"/></w:rPr>`:''}<w:t xml:space="preserve">${escape(value)}</w:t></w:r>`;
  const runs=(value:string)=>inlineRuns(value).map(item=>run(item.text,item.style==='plain'?undefined:item.style)).join('');
  const paragraph=(role:StyleRole,value:string,extra='')=>
    `<w:p><w:pPr><w:pStyle w:val="${escape(style(role).id)}"/>${extra}</w:pPr>${runs(value)}</w:p>`;
  const emphasize=(value:string)=>{
    for(const name of pending){
      const at=value.indexOf(name);
      if(at<0)continue;
      pending.delete(name);
      const inside=(value.slice(0,at).match(/\*\*/g)?.length??0)%2===1;
      if(!inside)value=value.slice(0,at)+'**'+name+'**'+value.slice(at+name.length);
    }
    return value;
  };
  /** A list with its own counter, as Word creates them: the person can insert or remove an item and it renumbers. */
  const list=(role:'letters'|'numbers',items:readonly string[])=>{
    const source=style(role).numbering,abstract=source&&new RegExp(`<w:num w:numId="${source}"[^>]*>\\s*<w:abstractNumId w:val="(\\d+)"`).exec(numbering)?.[1];
    if(!abstract)throw new ServiceError('pleading_base_invalid',422,BASE_STYLES[role]+' without numbering');
    const id=Math.max(...[...numbering.matchAll(/<w:num w:numId="(\d+)"/g)].map(match=>Number(match[1])))+1;
    const entry=`<w:num w:numId="${id}"><w:abstractNumId w:val="${abstract}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`;
    const end=numbering.search(/<w:numIdMacAtCleanup|<\/w:numbering>/);
    numbering=numbering.slice(0,end)+entry+numbering.slice(end);
    return items.map(item=>paragraph(role,item,`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`)).join('');
  };
  const summary=(rows:readonly {label:string;values:readonly string[]}[])=>{
    const cell=(role:StyleRole,values:readonly string[],width:number)=>`<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="pct"/></w:tcPr>${values.map(value=>paragraph(role,value)).join('')}</w:tc>`;
    return `<w:tbl><w:tblPr><w:tblStyle w:val="${escape(style('summary').id)}"/><w:tblW w:w="5000" w:type="pct"/>`
      +'<w:tblLook w:val="0080" w:firstRow="0" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>'
      +'<w:tblGrid><w:gridCol w:w="3600"/><w:gridCol w:w="5400"/></w:tblGrid>'
      +rows.map(row=>`<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell('summaryLabel',[row.label],2000)}${cell('summaryValue',row.values,3000)}</w:tr>`).join('')
      +'</w:tbl>';
  };
  const write=(blocks:readonly WrittenBlock[])=>blocks.map((block,index)=>{
    switch(block.type){
      case 'heading':return paragraph('heading',block.text,block.numbered?'':'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>');
      case 'letters':case 'numbers':return list(block.type,block.items);
      // Word joins two tables in sequence and needs a paragraph after one that ends the region.
      case 'summary':return summary(block.rows)+(blocks[index+1]===undefined||blocks[index+1]!.type==='summary'?'<w:p/>':'');
      case 'paragraph':return paragraph('paragraph',emphasize(block.text));
      default:return paragraph(block.type,block.text);
    }
  }).join('');
  /** One row per line of signatures, in equal columns without borders: one name is centered, two stand side by side. */
  const signatures=()=>[...new Set(content.signatures.map(item=>item.line))].sort((a,b)=>a-b).map(number=>{
    const people=content.signatures.filter(item=>item.line===number).sort((a,b)=>a.position-b.position),width=Math.floor(5000/people.length);
    return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>'
      +people.map(()=>`<w:gridCol w:w="${Math.floor(9071/people.length)}"/>`).join('')+'</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>'
      +people.map(person=>`<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="pct"/></w:tcPr>`
        +paragraph('signature',person.name?.toLocaleUpperCase('pt-BR')??'[A conferir: responsável pela peça]')
        +paragraph('signatureOab',person.oab?formatOab(person.oab):`[A conferir: OAB${person.name?' de '+person.name:' do responsável'}]`)+'</w:tc>').join('')
      // Word joins tables in sequence: a paragraph almost without height keeps the lines apart.
      +'</w:tr></w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
  }).join('');
  const line=(original:string,value:string)=>/^<w:p(?:\s[^>]*)?>\s*(?:<w:pPr>[\s\S]*?<\/w:pPr>|<w:pPr\/>)?/.exec(original)![0]+runs(value)+'</w:p>';

  const written:Record<Marker,(original:string)=>string>={
    enderecamento:()=>paragraph('address',content.address),
    corpo:()=>write(content.body),
    local:original=>line(original,content.place),
    assinaturas:signatures,
    anexos:()=>write(content.attachments),
  };
  const document=base.document.replace(PARAGRAPH,original=>{
    const marker=markerOf(original);
    return marker?written[marker as Marker](original):original;
  });
  base.zip.file('word/document.xml',document);
  if(numbering)base.zip.file('word/numbering.xml',numbering);
  return base.zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}

/** Closing written by the system in every pleading: the city comes back from it. */
export const CLOSING=', data da assinatura eletrônica.';
export interface ReadContent {address:string|null;city:string|null;body:WrittenBlock[];attachments:WrittenBlock[]}
/**
 * Reads a pleading of the Edict back into blocks, after a person may have edited it in Word: the named styles of the base
 * tell what each paragraph is. Signatures, closing and letterhead belong to the base and are written again.
 */
export async function readPleading(bytes:Uint8Array):Promise<ReadContent>{
  const file=await open(bytes),roles=new Map<string,StyleRole>();
  for(const [role,name] of Object.entries(BASE_STYLES) as [StyleRole,string][]){const id=file.styles.get(name)?.id;if(id)roles.set(id,role);}
  const roleOf=(xml:string)=>roles.get(/<w:pStyle w:val="([^"]+)"/.exec(xml)?.[1]??'');
  const marked=(xml:string)=>{
    const parts=[...xml.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)].map(([,inside])=>({
      bold:roles.get(/<w:rStyle w:val="([^"]+)"/.exec(inside!)?.[1]??'')==='bold'||/<w:b(?:\/>|\s+w:val="(?:1|true|on)"\s*\/>)/.test(inside!),
      text:textOf(inside!.replace(/<w:(?:br|tab)\b[^>]*\/>/g,'<w:t> </w:t>')),
    })).filter(part=>part.text);
    let result='',bold=false;
    for(const part of parts){if(part.bold!==bold){result+='**';bold=part.bold;}result+=part.text;}
    return (result+(bold?'**':'')).replace(/\*\*(\s*)\*\*/g,'$1').replace(/\s+/g,' ').trim();
  };
  const content:ReadContent={address:null,city:null,body:[],attachments:[]};let signed=false;
  const body=/<w:body>([\s\S]*)<\/w:body>/.exec(file.document)?.[1]??'',element=new RegExp('<w:tbl>[\\s\\S]*?<\\/w:tbl>|'+PARAGRAPH.source,'g');
  for(const [xml] of body.matchAll(element)){
    const into=signed?content.attachments:content.body;
    if(xml.startsWith('<w:tbl>')){
      const cells=(xml.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g)??[]).map(row=>(row.match(/<w:tc>[\s\S]*?<\/w:tc>/g)??[]).map(cell=>({role:roleOf(cell),texts:(cell.match(PARAGRAPH)??[]).map(marked).filter(Boolean)})));
      if(cells.flat().some(cell=>cell.role==='signature'||cell.role==='signatureOab')){signed=true;continue;}
      const rows=cells.filter(row=>row.length>1&&row[0]!.texts.length&&row[1]!.texts.length).map(row=>({label:row[0]!.texts.join(' '),values:row.slice(1).flatMap(cell=>cell.texts)}));
      if(rows.length)into.push({type:'summary',rows});
      continue;
    }
    const value=marked(xml),role=roleOf(xml);
    if(!value||value.replace(/\*\*/g,'')==='Nestes termos, pede deferimento.')continue;
    if(value.endsWith(CLOSING)){content.city=value.slice(0,-CLOSING.length);continue;}
    if(role==='address'){content.address=content.address?content.address+' '+value:value;continue;}
    if(role==='letters'||role==='numbers'){
      const last=into.at(-1);
      // A numbered list inserted by a person continues the previous one: only the same kind in sequence is one list.
      if(last?.type===role)last.items.push(value);else into.push({type:role,items:[value]});
      continue;
    }
    if(role==='heading')into.push({type:'heading',text:value,numbered:!/<w:numId w:val="0"\/>/.test(xml)});
    else if(role==='subheading'||role==='action'||role==='quotation')into.push({type:role,text:value});
    else into.push({type:'paragraph',text:value});
  }
  if(!content.body.length)throw new ServiceError('pleading_unreadable',422);
  return content;
}
