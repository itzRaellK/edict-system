import {z} from 'zod';
import {createHash} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {findCpfs,formatCpf} from '../cpf.js';
import {inParallel} from '../parallel.js';
import {extract,formatDocumentPoint,type Extraction} from '../document-processing/extract.js';
import type {TreatmentCheckpoints,TreatmentReading} from '../document-processing/archive.js';
import type {DocumentWork} from '../document-processing/attribution.js';
import {putDocument,type Dossier} from '../document-processing/dossier.js';
import {resolveType,type DocumentCatalog} from '../document-processing/catalog.js';
import {DOCUMENT_SHARING} from '../settings.js';
import {resolveClientByName,type ClientLookup,type OriginalFile} from './client-folder.js';
import {fileTypeOf,type FileType} from '../file-types.js';
import {imageToPng} from '../document-processing/convert.js';
import {readingUnavailable} from '../document-processing/reading.js';
import {DocumentQuality,documentHolder,documentSubject,documentTitle,documentType,flattenForm,isSigned,pageHolder,type HeldReason,type HolderDifference,type QualityInput,type QualityReport} from '../document-processing/quality.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {ModelProvider} from './provider.js';
import {createFlowAgent} from './agent.js';
import {AGENTS} from './catalog.js';
import {PreparedDestinationSchema,type SourceReference,type Specialist,type SpecialistResult} from './sophia-contract.js';
import type {ReportRunProgress} from '../contracts.js';
import type {PreparedDocuments} from '../document-processing/prepared.js';
import {ServiceError,publicError} from '../errors.js';
import {executionSettings} from '../settings.js';
import type {DeliveredDocuments} from '../client-documents.js';
import {FolderTarget,type FolderAnswer} from '../client-folders.js';
import type {ContextItem} from './context-contribution.js';

function summary(report:QualityReport) {
  if(report.inspection==='extraction_only')return [report.source.name,...report.limitations].join('\n');

  const pages=report.pages.flatMap(page=>{
    if(!page.findings.length)return [];
    const label='Página '+page.page+(page.type?' ('+page.type+')':'');
    return [label+' — '+page.findings.map(finding=>finding.detail).join(' ')];
  });
  return [report.source.name,'Páginas inspecionadas: '+report.pages.length,
    ...(pages.length?pages:['Nenhum problema de qualidade visual identificado.']),...report.limitations].join('\n');
}

function contextItems(report:QualityReport):ContextItem[] {
  const source={id:'document:'+report.source.id,sha256:report.source.sha256};
  const limitations=report.limitations.flatMap(text=>text.trim()?[{kind:'pending' as const,text:text.trim(),source}]:[]);
  if(report.inspection==='extraction_only')return limitations;

  const observations=report.pages.flatMap(page=>{
    const pageSource={...source,page:page.page};
    const items:ContextItem[]=page.findings.map(finding=>({kind:'finding',text:finding.detail,source:pageSource}));
    const fact=[page.type,page.identification].filter((value,index,list)=>value&&list.indexOf(value)===index).join(' — ');
    if(fact)items.push({kind:'fact',text:fact,source:pageSource});
    return items;
  });
  return [...observations,...limitations];
}

export function documentQualityAgent(provider:ModelProvider,scope:AgentExecutionScope,references:readonly SourceReference[],read:(id:string)=>Promise<QualityInput>,progress?:ReportRunProgress):Specialist|null {
  const ids=[...new Set(references.filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9)))];
  if(!ids.length)return null;
  const requestSchema=z.object({documentId:z.enum(ids as [string,...string[]])}).strict();
  const quality=new DocumentQuality(provider,undefined,'visual');
  return createFlowAgent(AGENTS.document_quality,{
    requestSchema,
    description:'Inspecionar a qualidade visual e a legibilidade de um PDF ou imagem da conversa. Aponta achados por página. Use o ID do arquivo realmente solicitado. A consulta não salva nem modifica arquivos.',
    async run(request){
      let parsed:unknown;
      try{parsed=JSON.parse(request);}catch{parsed=null;}
      const input=requestSchema.parse(parsed);
      scope.signal.throwIfAborted();
      await scope.authorize();
      const source=await read(input.documentId);
      const {report,usage}=await quality.analyze(source,{...scope,progress});
      return {status:'completed',
        text:summary(report),
        sources:[{id:'document:'+source.id,label:source.name}],contextItems:contextItems(report),usage};
    },
  });
}

/** A merged page and where it came from: the attachment and its own page number. */
interface SourcePage {sourceId:string;name:string;page:number}
/** The part of the client's name the person wrote: the whole name, or its first words. */
function namedIn(name:string,messages:readonly string[]):string|null{
  const fold=(text:string)=>' '+text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
  const said=messages.map(fold),words=name.trim().split(/\s+/);
  for(let count=words.length;count;count--){const part=words.slice(0,count).join(' ');if(said.some(text=>text.includes(fold(part))))return count===words.length?name:part;}
  return null;
}
/** Several inspections at once report as one: the pages of all of them added up. */
function sharedProgress(report?:ReportRunProgress){
  const parts:{completed:number;total:number}[]=[];
  return ():ReportRunProgress|undefined=>{
    if(!report)return undefined;
    const mine={completed:0,total:0};parts.push(mine);
    return async update=>{
      if(!update.pages)return report(update);
      Object.assign(mine,update.pages);
      return report({...update,pages:parts.reduce((sum,part)=>({completed:sum.completed+part.completed,total:sum.total+part.total}),{completed:0,total:0})});
    };
  };
}
const holderApprovalSchema=z.object({
  quote:z.string().trim().min(1).describe('Trecho literal da mensagem mais recente em que a pessoa autorizou salvar este lote, após o aviso de titularidade.'),
}).strict().nullable().optional();

function holderReviewMessage(differences:readonly HolderDifference[],clientName:string){
  const people=new Map<string,{name:string;documents:Map<string,number>}>();
  const label=(text:string)=>text.replace(/\s+/gu,' ').trim().replace(/[\\`*_\[\]<>]/gu,'\\$&');
  for(const {holder,type} of differences){
    const key=holder?.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR')??'';
    const person=people.get(key)??{name:holder??'Titular não identificado',documents:new Map<string,number>()};
    person.documents.set(type,(person.documents.get(type)??0)+1);
    people.set(key,person);
  }
  const list=new Intl.ListFormat('pt-BR');
  const lines=[...people.values()].map(({name,documents})=>{
    const types=[...documents].map(([type,count])=>count===1?label(type):`${label(type)} (${count} documentos)`);
    return `- **${label(name)}** · ${list.format(types)}.`;
  });
  const files=differences.length===1?'um documento':'documentos';
  const holders=people.size===1?'outra pessoa':'outras pessoas';
  const intro=`Encontrei ${files} em nome de ${holders}.`;
  return `${intro}\n\n${lines.join('\n')}\n\nPosso guardar os documentos na pasta de **${label(clientName)}**?`;
}

/** One file sent to the client folder, with the attachments and pages it was made from, to link their reading as its context. */
/** category: the folder the office's catalog gives the type (etapa 6); without it, the folder follows the title (preparedCategory). */
export interface PreparedDelivery {name:string;bytes:Buffer;type:string;parts:{sourceId:string;pages:number[]}[];reading?:TreatmentReading;category?:'personal'|'office'|'financial'}

/** Title of a file kept as it is when the model gave none: its name without extension and separators. */
const titleFromName=(name:string)=>name.replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'Documento';
/** Folder of a kept file when the model gave none: photos, audio and video of the person are personal; the rest is office work. */
const defaultCategory=(type:FileType|null):'personal'|'office'|'financial'=>type&&['image','audio','video'].includes(type.family)?'personal':'office';

/**
 * Joins the attachments of a treatment in one PDF, in the order given: images become pages (scaled to fit A4, with
 * their full resolution) and PDF pages are copied. Each merged page remembers its attachment and original page.
 */
/**
 * Ficha (etapa 4, experimental): the reading of each prepared document enters the ficha. The reading's kind confirms or contests
 * the grouping's type (a contest is a divergence, the type is kept); its points become facts with their pages ("PG. N").
 */
async function recordReadings(dossier:Dossier,documents:readonly {sourcePages:number[]}[],readings:ReadonlyMap<number,TreatmentReading>,checkpoints?:TreatmentCheckpoints){
  for(const [index,reading] of readings){
    const pages=documents[index]?.sourcePages;
    if(!pages||!dossier.documents.some(item=>item.pages.join(',')===[...pages].sort((a,b)=>a-b).join(',')))continue;
    const {kind,summary,points,uncertainties}=reading.analysis;
    // The reading receives the document type as input (kind): its agreement is reuse.
    putDocument(dossier,pages,'type',documentType(kind)||'Documento',{stage:'reading',basis:['grouping']});
    putDocument(dossier,pages,'facts',points.map(point=>({text:point,pages:[...point.matchAll(/PG\. (\d+)/g)].map(match=>Number(match[1]))})),{stage:'reading'});
    putDocument(dossier,pages,'understanding',{kind,summary,points,uncertainties},{stage:'reading',confidence:reading.summaryPending?'incerto':'inferido'});
  }
  await checkpoints?.write(JSON.stringify(['dossier-v1',dossier.source.sha256]),dossier);
}

/**
 * Etapa 6: the documents whose reading names another type of the office's catalog (by name or alias) than the grouping gave.
 * A reading kind the catalog does not know is only a divergence in the ficha: it does not change the class nor the folder.
 */
export function contestedDocuments(documents:readonly {type:string}[],readings:ReadonlyMap<number,TreatmentReading>,catalog:DocumentCatalog){
  const contested=new Set<number>();
  documents.forEach((document,index)=>{
    const reading=readings.get(index);
    if(!reading||reading.summaryPending)return;
    const given=resolveType(catalog,document.type),read=resolveType(catalog,reading.analysis.kind);
    if(read&&read.id!==given?.id)contested.add(index);
  });
  return contested;
}

async function mergeSources(inputs:(QualityInput&{bytes:Buffer})[]){
  if(inputs.length===1&&inputs[0]!.mimeType==='application/pdf'){
    const only=inputs[0]!,count=(await PDFDocument.load(only.bytes,{updateMetadata:false})).getPageCount();
    return {input:only,pages:Array.from({length:count},(_,index)=>({sourceId:only.id,name:only.name,page:index+1}))};
  }
  const merged=await PDFDocument.create(),pages:SourcePage[]=[];
  for(const input of inputs){
    if(input.mimeType==='application/pdf'){
      const pdf=await PDFDocument.load(input.bytes,{updateMetadata:false});
      flattenForm(pdf);
      for(const [index,page] of (await merged.copyPages(pdf,pdf.getPageIndices())).entries()){
        merged.addPage(page);pages.push({sourceId:input.id,name:input.name,page:index+1});
      }
      continue;
    }
    const image=input.mimeType==='image/png'?await merged.embedPng(input.bytes):await merged.embedJpg(input.bytes);
    const scale=Math.min(1,842/Math.max(image.width,image.height));
    const width=image.width*scale,height=image.height*scale;
    merged.addPage([width,height]).drawImage(image,{x:0,y:0,width,height});
    pages.push({sourceId:input.id,name:input.name,page:1});
  }
  const bytes=Buffer.from(await merged.save());
  if(bytes.length>executionSettings.documents.maxExpandedBytes)throw new ServiceError('document_too_large',413);
  return {pages,input:{id:inputs[0]!.id,name:inputs.map(input=>input.name).join(', ').slice(0,240),mimeType:'application/pdf',
    inspectionKey:createHash('sha256').update(JSON.stringify(inputs.map(input=>[input.sha256,input.mimeType]))).digest('hex'),
    pageKeys:pages.map(page=>`${inputs.find(input=>input.id===page.sourceId)!.sha256}:${page.page}`),
    sha256:createHash('sha256').update(bytes).digest('hex'),bytes}};
}

/** Merged page numbers told back as "file, page n" (or just the file for images and single-page files). */
function describePages(numbers:readonly number[],pages:readonly SourcePage[],single:boolean){
  if(single)return numbers;
  return numbers.map(number=>{const page=pages[number-1]!;return page.page>1||pages.filter(item=>item.sourceId===page.sourceId).length>1?page.name+', página '+page.page:page.name;});
}

function preparedEvidence(numbers:readonly number[],pages:readonly SourcePage[],native:ReadonlyMap<string,Extraction>,reviews:ReadonlyMap<number,QualityReport['pages'][number]>):{extraction:Extraction;qualityPoints:string[]} {
  let complete=true;
  const qualityPoints:string[]=[];
  const units=numbers.map((number,index)=>{
    const origin=pages[number-1]!,extraction=native.get(origin.sourceId);
    const review=reviews.get(number);
    // Etapa 7: without a text layer, the transcription made with the inspection is the text of the page (no new vision call).
    // It counts as complete only when nothing was marked illegible.
    const nativeText=extraction?.coverage==='full'?extraction.units[origin.page-1]?.text.trim():undefined,visualText=review?.text?.trim();
    const text=nativeText||visualText||extraction?.units[origin.page-1]?.text.trim();
    if(!(nativeText||visualText&&!visualText.includes('[ilegível]')))complete=false;
    const label=`Página ${index+1}`;
    for(const finding of review?.findings??[])qualityPoints.push(formatDocumentPoint(finding.detail,label));
    const identification=[review?.identification,review?.holder.name&&`Titular: ${review.holder.name}`,
      review?.holder.document&&`CPF/CNPJ do titular: ${review.holder.document}`].filter(Boolean).join(' · ');
    const pageText=text&&identification?`${text}\n\n[Observações da inspeção visual]\n${identification}`:text||identification;
    return {label,text:pageText};
  });
  return {qualityPoints,extraction:{units,coverage:complete?'full':units.some(unit=>unit.text)?'partial':'none',
    issues:complete?[]:['O resumo usa os elementos legíveis disponíveis na inspeção. Parte do arquivo pode não ter sido transcrita.']}};
}

export function documentPreparationAgent(
  provider:ModelProvider,scope:AgentExecutionScope&{background?:true;beforeVision?():Promise<void>;checkpoints?:TreatmentCheckpoints;holderReviewShown?(requestId:string):boolean;
    /** Etapa 6 (DOCUMENT_SHARING): the office's document type catalog, read with a short cache. */documentCatalog?():Promise<DocumentCatalog>},references:readonly SourceReference[],
  read:(id:string)=>Promise<QualityInput>,stage:PreparedDocuments['stage'],
  userMessages:readonly string[],progress?:ReportRunProgress,
  originals?:{retain(id:string):void;prepared(id:string):void},
  /** Sends the prepared PDFs to the client's folder; each file carries the attachments, pages and type it came from to link the context. */
  deliver?:(actor:AgentExecutionScope['actor'],cpf:string,files:PreparedDelivery[],target?:FolderTarget|null)=>Promise<DeliveredDocuments>,
  /** Active clients by name, so the person can name the client instead of typing the CPF. */
  findClient?:ClientLookup,
  /** Stores, as they are, the files that need no treatment (Word, Excel, audio, video...), in the same request. */
  keepOriginals?:(actor:AgentExecutionScope['actor'],cpf:string,files:OriginalFile[],target?:FolderTarget|null)=>Promise<{client:{name:string}|null;saved:{name:string;category:string}[];failed:string[];unavailable:string[]}>,
  /** The client with this CPF, to check whose each treated document is before saving it in the client's folder. */
  clientOf?:(actor:AgentExecutionScope['actor'],cpf:string)=>Promise<{name:string}|null>,
  summarize?:(extraction:Extraction,kind:string|null,qualityPoints?:readonly string[],work?:DocumentWork)=>Promise<TreatmentReading>,
  /** The place asked in the client's folder, checked before any page is read. */
  folderFor?:(actor:AgentExecutionScope['actor'],cpf:string,target:FolderTarget)=>Promise<FolderAnswer|null>,
  /** The records of a process, read for what was decided and why; ready to start; null when the file is something else. */
  readCase?:(bytes:Buffer,extraction:Extraction,progress?:ReportRunProgress)=>Promise<(()=>Promise<TreatmentReading>)|null>,
):Specialist|null {
  const ids=[...new Set(references.filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9)))];
  if(!ids.length)return null;
  const cpfs=new Set(findCpfs(userMessages));
  const requestSchema=z.object({
    documentIds:z.array(z.enum(ids as [string,...string[]])).min(1).max(20).describe('Todos os anexos do lote, de qualquer tipo, na ordem em que devem ser lidos. PDFs e imagens são tratados juntos (frente e verso em fotos separadas viram um PDF); Word, Excel, áudio, vídeo e os demais tipos são guardados como estão.'),
    keepFiles:z.array(z.object({
      documentId:z.enum(ids as [string,...string[]]),
      title:z.string().trim().min(1).max(120).describe('Título sem CPF e sem extensão: o que o arquivo é, como "Planilha de cálculos" ou "Áudio do cliente".'),
      category:z.enum(['personal','office','financial']),
    }).strict()).max(20).nullable().optional().describe('Título e pasta de cada anexo que não é PDF nem imagem; sem isso, usa o nome do arquivo.'),
    cpf:z.string().regex(/^\d{11}$/).nullable(),
    client:z.string().trim().min(2).max(120).nullable().optional().describe('Nome do cliente como a pessoa escreveu, quando ela não informou o CPF; null quando houver CPF.'),
    keepTogether:z.boolean().nullable().optional().describe('true somente quando a pessoa pedir explicitamente para manter todas as páginas em um PDF único. O padrão é agrupar e separar por documento.'),
    acceptHeld:z.boolean().nullable().optional().describe('true só quando a pessoa confirmou, depois de um preparo anterior, salvar assim mesmo os documentos retidos para conferência; envie então apenas os anexos desses documentos.'),
    holderApproval:holderApprovalSchema,
    destination:PreparedDestinationSchema,
    process:z.string().trim().min(2).max(160).nullable().optional().describe('Processo que a pessoa apontou para os documentos cujo tipo vai para a pasta do processo (laudo, indeferimento, extrato, contracheque e afins): número CNJ, protocolo ou tipo de ação, como ela disse. Null quando ela não disse; o sistema usa o único processo do cliente ou pergunta, mostrando os processos dele. Os demais documentos do lote seguem a pasta do próprio tipo.'),
    folder:FolderTarget.nullable().optional().describe('Pasta que a pessoa pediu para o lote inteiro, com destination=client_documents: a do processo, Financeiro (com pasta própria ou a do processo), Pessoais ou Escritório. Null quando ela não disse; aí o sistema escolhe Pessoais, Escritório ou Financeiro pelo tipo de cada documento.'),
  }).strict();
  const quality=new DocumentQuality(provider);
  const pending=new Map<string,Promise<SpecialistResult>>();

  return createFlowAgent(AGENTS.document_prepare,{
    requestSchema,
    description:'Tratamento universal de documentos: recebe o lote inteiro, de qualquer tipo. Junta PDFs e imagens, identifica cada documento, agrupa frente e verso e páginas relacionadas, corrige a rotação e gera um PDF nomeado por documento. Word, Excel, áudio, vídeo e os demais tipos são guardados como estão, com o título e a pasta de keepFiles. PDFs assinados digitalmente ficam intactos. Informe todos os anexos do lote e o CPF declarado pela pessoa ou o nome do cliente. Use client_documents para salvar na pasta e unspecified enquanto o destino estiver aberto. Se a pessoa pediu a pasta do processo ou uma pasta do Financeiro, informe em folder; o sistema encontra o processo, pergunta quando houver mais de um e cria a pasta do Financeiro se faltar. Se a titularidade divergir do cliente da pasta, a ferramenta pergunta se deve guardar o lote no destino indicado. Com a autorização na mensagem atual, retome os mesmos anexos e o mesmo destino com holderApproval. acceptHeld é reservado aos problemas de qualidade. Se não houver cliente cadastrado, os PDFs ficam disponíveis para download.',
    async run(request){
      const parsed=requestSchema.parse(JSON.parse(request));
      const {documentIds,cpf:typed,client,destination}=parsed,acceptHeld=parsed.acceptHeld===true;
      const choice=(userMessages[0]??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
      const keepTogether=parsed.keepTogether===true&&/\b(?:um pdf|unico pdf|pdf unico|mesmo pdf|um arquivo so|um so arquivo|manter junt[oa]s?|nao separ[ea]r?)\b/u.test(choice);
      // Always the same order, whatever the one the request came in: what was already checked and asked is found again.
      const nameOf=(id:string)=>references.find(item=>item.id==='document:'+id)!.label;
      const batch=[...new Set(documentIds)].sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'pt-BR',{numeric:true,sensitivity:'base'})||a.localeCompare(b));
      const sources=batch.map(id=>references.find(item=>item.id==='document:'+id)!);
      const base={contractVersion:1 as const,specialistId:'document_prepare',sources};
      const clarify=(text:string)=>({...base,status:'clarification' as const,text});
      // Universal treatment: every attachment is classified by the file catalog. PDFs and images are treated (other image
      // formats are converted to PNG first); everything else is kept as it is, so a mixed batch is never refused.
      const classified=batch.map(id=>{const name=references.find(item=>item.id==='document:'+id)!.label;return {id,name,type:fileTypeOf(name)};});
      const treated=classified.filter(item=>item.type?.handling==='treat'||item.type?.handling==='convert');
      const keepIds=new Set(classified.filter(item=>!treated.includes(item)).map(item=>item.id));
      const unconverted:string[]=[];
      const readAll=async()=>{
        scope.signal.throwIfAborted();
        await scope.authorize();
        const inputs:QualityInput[]=[];
        for(const item of treated){
          const input=await read(item.id);
          if(item.type!.handling==='convert'&&input.bytes){
            const png=await imageToPng(input.bytes,item.type!.extension);
            // A format this server cannot decode is kept as it is instead of failing the batch.
            if(!png){keepIds.add(item.id);if(!unconverted.includes(item.name))unconverted.push(item.name);continue;}
            inputs.push({...input,mimeType:'image/png',bytes:png});continue;
          }
          inputs.push(input);
        }
        const missing=inputs.filter(input=>!input.bytes);
        if(missing.length)return {problem:clarify('Reenvie '+missing.map(input=>input.name).join(', ')+' para que eu possa preparar os arquivos.')};
        // A PDF whose form fields cannot be fixed is named, so the rest can be treated without it.
        const locked=[],signed=new Set<string>();
        for(const input of inputs as (QualityInput&{bytes:Buffer})[]){
          if(input.mimeType!=='application/pdf')continue;
          const pdf=await PDFDocument.load(input.bytes,{updateMetadata:false});
          // A digitally signed PDF is kept as it is, so it is never flattened, split or joined.
          if(isSigned(pdf)){signed.add(input.id);continue;}
          try{flattenForm(pdf);}
          catch(error){if(error instanceof ServiceError&&error.code==='document_requires_review')locked.push(input.name);else throw error;}
        }
        if(locked.length)return {problem:clarify('Não consigo tratar '+locked.join(', ')+': '+(locked.length>1?'os campos de formulário desses PDFs não podem ser fixados':'os campos de formulário desse PDF não podem ser fixados')+'. Trate os demais anexos sem '+(locked.length>1?'eles':'ele')+' (fora de documentIds) e, se a pessoa concordar, guarde '+locked.join(', ')+' como está, sem tratamento, na mesma resposta.')};
        return {inputs:inputs as (QualityInput&{bytes:Buffer})[],signed};
      };
      let cpf=typed&&cpfs.has(typed)?typed:null;
      // The person named the client and the CPF came from the files: it counts when it is the CPF of the client they named.
      if(!cpf&&typed&&clientOf){
        const known=await clientOf(scope.actor,typed),mentioned=known&&namedIn(known.name,userMessages);
        if(mentioned){
          const found=mentioned===known.name||!findClient?{document:typed}:await resolveClientByName(findClient,scope.actor,mentioned);
          if('document' in found&&found.document===typed)cpf=typed;
        }
      }
      if(!cpf&&client&&findClient){
        const found=await resolveClientByName(findClient,scope.actor,client);
        if('note' in found)return clarify(JSON.stringify(found.note));
        if(found.document.length!==11)return clarify('O cliente '+found.name+' tem CNPJ; o tratamento nomeia os PDFs com CPF. Guarde os arquivos sem tratamento ou informe o CPF a usar.');
        cpf=found.document;
      }
      if(!cpf){
        const loaded=await readAll();
        if(loaded.problem)return loaded.problem;
        batch.forEach(id=>originals?.retain(id));
        return clarify('Qual CPF ou nome do cliente devo usar para os PDFs?'+(typed?' O CPF enviado não foi digitado pela pessoa. Se ela disse o nome do cliente, repita o pedido com esse nome em client e cpf null; se não disse, pergunte a ela.':''));
      }
      const folder=destination==='client_documents'?parsed.folder??null:null;
      const asked=folder&&folderFor?await folderFor(scope.actor,cpf,folder):null;
      if(asked&&'note' in asked){
        batch.forEach(id=>originals?.retain(id));
        return clarify(JSON.stringify(asked.note));
      }
      const key=JSON.stringify([batch,cpf,destination,acceptHeld,keepTogether,parsed.keepFiles,parsed.holderApproval,folder]);
      const previous=pending.get(key);
      if(previous)return previous;

      const preparation=(async()=>{
        const loaded=await readAll();
        if(loaded.problem)return loaded.problem;
        try {
          const keep=classified.filter(item=>keepIds.has(item.id));
          const clientName=destination==='client_documents'&&clientOf?(await clientOf(scope.actor,cpf!))?.name??null:null;
          const single=loaded.inputs.length===1;
          const native=new Map<string,Extraction>();
          const saveClientContext=Boolean(summarize&&destination==='client_documents'&&deliver);
          if(summarize)await inParallel(saveClientContext||readCase?loaded.inputs:loaded.inputs.filter(input=>loaded.signed.has(input.id)),2,async input=>{
            if(input.extraction?.coverage==='full')native.set(input.id,input.extraction);
            else if(input.mimeType==='application/pdf'){
              const reading=await extract(input.bytes,'pdf',scope.signal).catch(()=>null);
              scope.signal.throwIfAborted();
              if(reading?.units.some(unit=>unit.text.trim()))native.set(input.id,reading);
              else if(input.extraction)native.set(input.id,input.extraction);
            }else if(input.extraction)native.set(input.id,input.extraction);
          });
          // The files to treat, each signed one and each case file are independent: they go at the same time, with one progress.
          const partial=sharedProgress(progress);
          // Treatable files go through the preparation. Signed PDFs and the records of a process are closed documents: only
          // named and kept byte for byte, and a process is read for what is inside it.
          const cases=new Map<string,()=>Promise<TreatmentReading>>(),caseReadings=new Map<string,TreatmentReading>();
          if(readCase)await Promise.all(loaded.inputs.map(async input=>{
            const extraction=native.get(input.id);
            const start=input.mimeType==='application/pdf'&&extraction?await readCase(input.bytes,extraction,partial()):null;
            if(start)cases.set(input.id,start);
          }));
          const closed=(input:QualityInput)=>loaded.signed.has(input.id)||cases.has(input.id);
          const rest=loaded.inputs.filter(input=>!closed(input)),kept=loaded.inputs.filter(closed);
          let pages:SourcePage[]=[];
          const catalog=DOCUMENT_SHARING&&scope.documentCatalog?await scope.documentCatalog():undefined;
          const result:Pick<Awaited<ReturnType<DocumentQuality['preparePdf']>>,'documents'|'held'|'holderDifferences'|'reviewPages'|'usage'|'dossier'>&
            {report:Pick<QualityReport,'pages'|'limitations'>}={
              documents:[],held:[],holderDifferences:[],reviewPages:[],usage:[],report:{pages:[],limitations:[]},
            };
          const [,signedFiles]=await Promise.all([rest.length?(async()=>{
            const merged=await mergeSources(rest);pages=merged.pages;
            Object.assign(result,await quality.preparePdf(merged.input,cpf!,{...scope,progress:partial()},{acceptHeld,clientName,keepTogether,catalog}));
          })():null,Promise.all(kept.map(async input=>{
            const caseReading=await cases.get(input.id)?.();
            if(caseReading)caseReadings.set(input.id,caseReading);
            const embedded=caseReading?.extraction??native.get(input.id);
            const canUseText=embedded?.coverage==='full'&&embedded.units.length>0&&embedded.units.every(unit=>unit.text.trim().length>=80);
            const reading=caseReading??(summarize&&canUseText?await summarize(embedded,null):undefined);
            const type=reading?.analysis.kind!=='Documento'&&reading&&documentType(reading.analysis.kind);
            const signed=type&&embedded?{document:{name:formatCpf(cpf!)+' - '+documentTitle(type,documentSubject(reading?.subject))+'.pdf',type,bytes:Buffer.from(input.bytes)},pageCount:embedded.units.length,usage:[],report:null}:
              await quality.keepSigned(input,cpf!,{...scope,progress:partial()});
            return {input,reading,type,signed};
          }))]);
          const readings=new Map<number,TreatmentReading>();
          const reviews=new Map(result.report.pages.map(page=>[page.page,page]));
          for(const {input,reading,type,signed} of signedFiles){
            const offset=pages.length,numbers=Array.from({length:signed.pageCount},(_,index)=>offset+index+1);
            pages=[...pages,...numbers.map((_,index)=>({sourceId:input.id,name:input.name,page:index+1}))];
            if(clientName){
              const holders=signed.report?signed.report.pages.map(pageHolder):[{name:reading?.subject??null,document:null}];
              const holder=documentHolder(holders,cpf!,clientName);
              if(holder!==null)result.holderDifferences.push({type:signed.document.type,pages:numbers,holder:documentSubject(holder)});
            }
            if(reading&&type)readings.set(result.documents.length,reading);
            for(const page of signed.report?.pages??[])reviews.set(offset+page.page,page);
            result.documents=[...result.documents,{...signed.document,sourcePages:numbers}];
            result.usage=[...result.usage,...signed.usage];
          }
          const differences=clientName?result.holderDifferences:[];
          if(differences.length){
            // The question is about these pages: naming the document or the holder another way does not make it a new one.
            const reviewKey=JSON.stringify(['holder-review-v2',scope.conversationId,cpf,[...batch].sort(),
              differences.flatMap(item=>item.pages.map(number=>`${pages[number-1]!.sourceId}:${pages[number-1]!.page}`)).sort()]);
            const approval=parsed.holderApproval, latest=userMessages[0]??'';
            const prior=await scope.checkpoints?.read(reviewKey);
            const shown=typeof prior==='string'&&scope.holderReviewShown?.(prior)!==false;
            if(!approval||!scope.requestId||prior===scope.requestId||!shown||!latest.includes(approval.quote)){
              if(scope.requestId&&!shown){
                await scope.checkpoints?.write(reviewKey,scope.requestId);
              }
              batch.forEach(id=>originals?.retain(id));
              const text=holderReviewMessage(differences,clientName!);
              return {...clarify(text),final:true as const,usage:[...result.usage,...[...readings.values()].flatMap(reading=>reading.usage)]};
            }
          }
          if(summarize&&saveClientContext)await inParallel(result.documents,executionSettings.documents.parallelAnalysis,async(document,index)=>{
            if(readings.has(index))return;
            const {extraction,qualityPoints}=preparedEvidence(document.sourcePages,pages,native,reviews);
            readings.set(index,await summarize(extraction,document.type,qualityPoints,{source:pages[0]?.sourceId??null,pages:document.sourcePages,document:index+1}));
          });
          for(const reading of readings.values())result.usage.push(...reading.usage);
          // Etapa 6: a type the reading contests with another type of the catalog changes the classification or the folder:
          // the document is held for review (decision of the user), unless the person already confirmed what was held.
          // Moves the documents at these positions to the held ones, keeping each reading with its document.
          const hold=(indexes:ReadonlySet<number>,reason:HeldReason)=>{
            if(!indexes.size)return;
            const kept:typeof result.documents=[],moved=new Map(readings);
            readings.clear();
            result.documents.forEach((document,index)=>{
              if(indexes.has(index)){result.held.push({type:document.type,pages:document.sourcePages,reasons:[reason]});return;}
              const reading=moved.get(index);if(reading)readings.set(kept.length,reading);kept.push(document);
            });
            result.documents=kept;
          };
          if(catalog&&!acceptHeld)hold(contestedDocuments(result.documents,readings,catalog),'contested');
          // A type whose folder is the process (decision of the user in 28/12/2026): the process the person named, the client's only
          // process or, without it, a question with the client's processes; until the answer, those documents wait.
          let processPlace:FolderTarget|null=null,processChoice:Record<string,unknown>|null=null;
          const forProcess=new Set(result.documents.flatMap((document,index)=>'category' in document&&document.category==='process'?[index]:[]));
          if(destination==='client_documents'&&!folder&&forProcess.size&&folderFor){
            const found=await folderFor(scope.actor,cpf!,{section:'process',process:parsed.process??null,folder:null});
            if(found&&'place' in found&&found.place.caseId)processPlace={section:'process',process:found.place.caseId,folder:null};
            else if(found&&'note' in found){processChoice=found.note;hold(forProcess,'process_choice');}
          }
          // The other side of a waiting document waits with it (same type and holder, decision of the user in 28/12/2026): the
          // confirmation saves the whole document once, never a second PDF of the same RG.
          const holderOf=(numbers:readonly number[])=>numbers.map(number=>result.report.pages[number-1]?.holder?.name).find(Boolean)??null;
          const plain=(text:string|null)=>(text??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
          const documentKey=(type:string,numbers:readonly number[])=>{const holder=holderOf(numbers);return holder?plain(type)+'|'+plain(holder):null;};
          for(let changed=true;changed&&result.held.length;){
            const waiting=new Set(result.held.flatMap(item=>{const key=documentKey(item.type,item.pages);return key?[key]:[];}));
            const linked=new Set(result.documents.flatMap((document,index)=>{const key=documentKey(document.type,document.sourcePages);return key&&waiting.has(key)?[index]:[];}));
            changed=linked.size>0;hold(linked,'linked');
          }
          // What a previous preparation of these attachments already saved is not saved again when this one confirms what was held
          // (acceptHeld, or the process the person pointed to): the confirmation prepares the whole attachment again, and its ready
          // documents are already in the folder. A new request on the same files (one single PDF, another folder) saves again.
          const origin=(number:number)=>pages[number-1]!.sourceId+':'+pages[number-1]!.page;
          const savedKey=(sourceId:string)=>JSON.stringify(['saved-pages-v1',sourceId,cpf]);
          const savedBefore=new Set<string>(),confirming=(acceptHeld||Boolean(parsed.process))&&!folder&&!keepTogether;
          if(scope.checkpoints&&destination==='client_documents'&&confirming)for(const sourceId of new Set(pages.map(page=>page.sourceId))){
            const value=await scope.checkpoints.read(savedKey(sourceId));
            if(Array.isArray(value))for(const page of value)if(typeof page==='number')savedBefore.add(sourceId+':'+page);
          }
          const skipped:string[]=[];
          if(savedBefore.size){
            const done=new Set(result.documents.flatMap((document,index)=>document.sourcePages.every(number=>savedBefore.has(origin(number)))?[index]:[]));
            const kept:typeof result.documents=[],moved=new Map(readings);
            readings.clear();
            result.documents.forEach((document,index)=>{
              if(done.has(index)){skipped.push(document.name);return;}
              const reading=moved.get(index);if(reading)readings.set(kept.length,reading);kept.push(document);
            });
            result.documents=kept;
          }
          if(result.dossier)await recordReadings(result.dossier,result.documents,readings,scope.checkpoints);
          // Keep the whole selection available until the client confirms the destination for divergent holders.
          let keptAsIs:Awaited<ReturnType<NonNullable<typeof keepOriginals>>>|undefined;
          if(keep.length&&destination==='client_documents'&&keepOriginals){
            await scope.authorize();
            keptAsIs=await keepOriginals(scope.actor,cpf!,keep.map(item=>parsed.keepFiles?.find(file=>file.documentId===item.id)
              ??{documentId:item.id,title:titleFromName(item.name),category:defaultCategory(item.type)}),folder);
          }
          const prepared=result.documents.length?await stage(scope.actor,result.documents,scope.signal):[];
          const used=new Set([...result.documents.flatMap(document=>document.sourcePages.map(page=>pages[page-1]!.sourceId)),
            ...pages.filter(page=>savedBefore.has(page.sourceId+':'+page.page)).map(page=>page.sourceId)]);
          // An attachment with a page held for confirmation keeps its original, to be prepared again if the person confirms.
          const heldSources=new Set([...result.reviewPages,...result.held.flatMap(item=>item.pages)].map(page=>pages[page-1]!.sourceId));
          batch.forEach(id=>keepIds.has(id)?undefined:used.has(id)&&!heldSources.has(id)?originals?.prepared(id):originals?.retain(id));
          const preparedPages=new Set(result.documents.flatMap(document=>document.sourcePages));
          const rotated=result.report.pages.filter(page=>preparedPages.has(page.page)&&page.rotationCorrection).map(page=>page.page);
          const types=[...new Set(result.documents.map(document=>document.type))];
          // Client documentation goes to the client's folder (never ai/materials) through the same upload as the page.
          let delivery:DeliveredDocuments|undefined;
          if(destination==='client_documents'&&deliver&&result.documents.length){
            await scope.authorize();
            await progress?.({stage:'saving_documents'});
            const files=result.documents.map((document,index)=>{
              const parts=new Map<string,number[]>();
              for(const number of document.sourcePages){const page=pages[number-1]!;parts.set(page.sourceId,[...parts.get(page.sourceId)??[],page.page]);}
              const category='category' in document?document.category:null;
              return {name:document.name,bytes:document.bytes,type:document.type,parts:[...parts].map(([sourceId,pages])=>({sourceId,pages})),reading:readings.get(index),
                ...(category&&category!=='process'?{category}:{}),toProcess:category==='process'&&!folder};
            });
            const toFolder=files.filter(file=>!file.toProcess||!processPlace),toProcess=processPlace?files.filter(file=>file.toProcess):[];
            const sent=[toFolder.length?await deliver(scope.actor,cpf!,toFolder.map(({toProcess:_,...file})=>file),folder):null,
              toProcess.length?await deliver(scope.actor,cpf!,toProcess.map(({toProcess:_,...file})=>file),processPlace):null].filter(item=>item!==null);
            delivery=sent.reduce((all,item)=>({...all,client:all.client??item.client,saved:[...all.saved,...item.saved],failed:[...all.failed,...item.failed],
              contextPending:[...all.contextPending??[],...item.contextPending??[]],indexPending:[...all.indexPending??[],...item.indexPending??[]]}));
            // The pages saved, by attachment, for a later confirmation of what was held in it.
            if(scope.checkpoints&&delivery.client){
              const sentNames=new Set(delivery.saved.map(item=>item.name)),byName=new Map(result.documents.map(document=>[document.name,document]));
              const bySource=new Map<string,Set<number>>();
              for(const key of savedBefore){const [sourceId,page]=key.split(':');bySource.set(sourceId!,new Set([...bySource.get(sourceId!)??[],Number(page)]));}
              for(const file of [...toFolder,...toProcess])if(sentNames.has(file.name))for(const part of file.parts)
                bySource.set(part.sourceId,new Set([...bySource.get(part.sourceId)??[],...part.pages]));
              for(const [sourceId,numbers] of bySource)if(byName.size)await scope.checkpoints.write(savedKey(sourceId),[...numbers].sort((a,b)=>a-b));
            }
          }
          const clientFolder=delivery&&(delivery.client
            ?{client:delivery.client.name,saved:delivery.saved.map(item=>({name:item.name,folder:item.folder??item.category})),failed:delivery.failed,
              ...(delivery.contextPending?.length?{contextPending:delivery.contextPending,contextNote:'Os PDFs desta lista foram salvos. Informe que o contexto ainda está pendente.'}:{}),
              ...(delivery.indexPending?.length?{indexPending:delivery.indexPending,indexNote:'Os PDFs e resumos desta lista estão disponíveis. A busca por conteúdo ainda está pendente.'}:{})}
            :{client:null,note:'Nenhum cliente cadastrado com este CPF; os PDFs ficaram disponíveis para download. Cadastre o cliente para guardá-los na pasta dele.'});
          // Documents held for confirmation: what they are, why, and the attachments to send again if the person confirms.
          const reasonText={rotation:'não deu para ter certeza do lado certo da página',blank:'página em branco',unreadable:'trecho ilegível',
            back_side:'só chegou um lado do documento',contested:'a leitura indicou outro tipo de documento',grouping_doubt:'uma página ficou em dúvida ao separar os documentos',
            process_choice:'falta saber em qual processo guardar',linked:'é a outra parte de um documento pendente'} as const;
          const heldDocuments=result.held.map(item=>({type:item.type,pages:describePages(item.pages,pages,single),reasons:item.reasons.map(reason=>reasonText[reason]),
            documentIds:[...new Set(item.pages.map(number=>pages[number-1]!.sourceId))]}));
          return {...base,status:'completed' as const,preparedDocuments:prepared,preparedDestination:destination,usage:result.usage,
            text:JSON.stringify({count:prepared.length,types,rotatedPages:describePages(rotated,pages,single),reviewPages:describePages(result.reviewPages,pages,single),destination,...(clientFolder?{clientFolder}:{}),
              ...(result.report.limitations.length?{inspectionLimitations:result.report.limitations}:{}),
              ...(keptAsIs?{keptAsIs:{saved:keptAsIs.saved.map(item=>item.name),failed:keptAsIs.failed,unavailable:keptAsIs.unavailable},keptNote:'Arquivos que não são PDF nem imagem foram guardados como estão, sem tratamento.'}
                :keep.length?{notTreated:keep.map(item=>item.name),notTreatedNote:'Estes arquivos não são tratados; para guardá-los na pasta do cliente, use destination=client_documents.'}:{}),
              ...(unconverted.length?{unconverted,unconvertedNote:'Estas imagens não puderam ser convertidas para tratamento e foram guardadas como estão.'}:{}),
              ...(cases.size?{caseFiles:kept.flatMap(input=>{const reading=caseReadings.get(input.id);return reading?[{file:input.name,kind:reading.analysis.kind,summary:reading.analysis.summary,points:reading.analysis.points.slice(0,8)}]:[];}),caseNote:'Processos ficam inteiros, exatamente como vieram, sem separar, girar ou converter. Conte em poucas frases o resultado e o motivo, com as páginas.'}:{}),
              ...(kept.some(input=>loaded.signed.has(input.id))?{keptSigned:kept.filter(input=>loaded.signed.has(input.id)).map(input=>input.name),signedNote:'PDFs assinados digitalmente foram guardados sem alteração, para a assinatura continuar válida; só receberam o nome padrão.'}:{}),
              ...(skipped.length?{alreadySaved:skipped,alreadySavedNote:'Estes documentos já tinham sido guardados num preparo anterior destes anexos e não foram salvos de novo.'}:{}),
              ...(processChoice?{processChoice,processNote:'Os documentos com o motivo "falta saber em qual processo guardar" vão para a pasta de um processo. Mostre os processos de processChoice (tipo de ação e número) e pergunte em qual guardar. Com a resposta, prepare de novo só os anexos desses documentos, com process igual ao que a pessoa apontou.'}:{}),
              ...(heldDocuments.length?{heldDocuments,note:'Informe objetivamente quais documentos ficaram pendentes e o motivo de cada um; a outra parte de um documento pendente espera com ele e é guardada junto. Se a pessoa pedir para guardar assim mesmo os pendentes por qualidade, use acceptHeld=true para os anexos correspondentes.'}:{})})};
        } catch(error) {
          if(error instanceof ServiceError&&error.code==='document_requires_review')
            return clarify('Não consegui fixar os campos de formulário de '+(loaded.inputs.length===1?loaded.inputs[0]!.name:'um dos PDFs')+'. Trate os demais anexos sem ele e guarde esse PDF como está, sem tratamento.');
          if(readingUnavailable(error)){
            batch.forEach(id=>originals?.retain(id));
            if(scope.background){
              if(error instanceof ServiceError&&error.code.startsWith('provider_billing_'))throw error;
              throw new ServiceError('document_read_failed',502,publicError(error).code);
            }
            return clarify('A leitura visual dos arquivos falhou. Posso tentar preparar os mesmos arquivos novamente.');
          }
          throw error;
        }
      })();
      pending.set(key,preparation);
      return preparation;
    },
  });
}
