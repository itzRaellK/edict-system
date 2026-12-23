import {z} from 'zod';

/**
 * Ficha documental (docs/plans/pipeline-documental-integrado.md, etapa 4): the shared data contract of the document components.
 * One ficha per original file, versioned. Every piece of information is a slot with its value, its confidence, who produced it
 * (stage and version of that stage's contract) and its evidence (pages). Rules of writing:
 * - each kind of information has an owner stage; only the owner sets it;
 * - another stage confirms (same value) or contests (different value): a contest is a divergence, never an overwrite;
 * - the owner itself cannot replace a valid value with a different one either: that is a divergence too, until the slot is
 *   invalidated (the file changed, or the owner's contract version changed) and produced again.
 * Confirmation is counted only when it is independent: a stage that received the other's output as input (its basis) agrees by
 * reuse, not by evidence, and is recorded apart (reusedBy) without raising the confidence. A divergence keeps its history and can
 * be resolved, by a stage or by a person: the resolution is recorded next to it and the chosen value is authored by who resolved.
 * The original file and the page numbers are references only: the ficha never changes the original.
 */
export const DOSSIER_VERSION=1;

/** Version of each stage's contract. A slot written by an older version is stale and can be produced again. */
export const STAGE_VERSIONS={legacy:0,triage:1,extraction:1,inspection:6,grouping:5,rules:1,reading:5,person:1} as const;
export type Stage=keyof typeof STAGE_VERSIONS;
export type Confidence='confirmado'|'inferido'|'incerto'|'contestado';

const stage=z.enum(Object.keys(STAGE_VERSIONS) as [Stage,...Stage[]]);
const slot=<T extends z.ZodType>(value:T)=>z.object({
  value,confidence:z.enum(['confirmado','inferido','incerto','contestado']),
  author:z.object({stage,version:z.number().int(),at:z.string(),basis:z.array(stage)}).strict(),
  evidence:z.object({pages:z.array(z.number().int().positive())}).strict(),
  confirmedBy:z.array(stage),
  reusedBy:z.array(stage),
}).strict();
const person=z.object({name:z.string().nullable(),document:z.string().nullable(),role:z.enum(['titular','filiacao','parte','outra'])}).strict();
const pageSchema=z.object({
  number:z.number().int().positive(),
  route:slot(z.object({kind:z.enum(['text','blank','vision','kept']),reason:z.string()}).strict()).nullable(),
  text:slot(z.object({content:z.string(),method:z.enum(['pdf','visao','ocr','desconhecido'])}).strict()).nullable(),
  inspection:slot(z.object({type:z.string(),identification:z.string(),findings:z.array(z.object({kind:z.string(),detail:z.string()}).strict()),
    rotation:z.number().int().nullable()}).strict()).nullable(),
  people:slot(z.array(person)).nullable(),
}).strict();
const documentSchema=z.object({
  position:z.number().int().positive(),
  pages:z.array(z.number().int().positive()).min(1),
  type:slot(z.string()),
  /** The catalog type the document was given (id of documents.document_types), null for a type the catalog does not know. */
  catalogTypeId:z.string().nullable().default(null),
  holder:slot(z.enum(['client','other','unknown'])).nullable(),
  retention:slot(z.array(z.string())).nullable(),
  facts:slot(z.array(z.object({text:z.string(),pages:z.array(z.number().int().positive())}).strict())).nullable(),
  understanding:slot(z.object({kind:z.string(),summary:z.string(),points:z.array(z.string()),uncertainties:z.array(z.string())}).strict()).nullable(),
}).strict();
const divergence=z.object({path:z.string(),kept:z.object({value:z.unknown(),stage}).strict(),offered:z.object({value:z.unknown(),stage}).strict(),at:z.string(),
  resolution:z.object({by:stage,actor:z.string().nullable(),choice:z.enum(['kept','offered','other']),value:z.unknown(),note:z.string().nullable(),at:z.string()}).strict().nullable()}).strict();
const pending=z.object({what:z.string(),pages:z.array(z.number().int().positive()),reason:z.string(),stage}).strict();
export const dossierSchema=z.object({
  version:z.literal(DOSSIER_VERSION),
  source:z.object({id:z.string().nullable(),name:z.string(),sha256:z.string(),pages:z.number().int().nonnegative(),area:z.enum(['chat','client','unknown']),
    /** Version of the office's catalog used in the processing (documents.document_catalog), null without catalog. */
    catalogVersion:z.string().nullable().default(null)}).strict(),
  pages:z.array(pageSchema),
  documents:z.array(documentSchema),
  pending:z.array(pending),
  divergences:z.array(divergence),
}).strict();
export type Dossier=z.infer<typeof dossierSchema>;
type Slot<T>={value:T;confidence:Confidence;author:{stage:Stage;version:number;at:string;basis:Stage[]};evidence:{pages:number[]};confirmedBy:Stage[];reusedBy:Stage[]};
/** basis: the stages whose output this stage received as input (the grouping receives the inspection, the reading the type). */
export interface Write {stage:Stage;confidence?:Confidence;pages?:readonly number[];basis?:readonly Stage[]}

const canonical=(value:unknown):string=>Array.isArray(value)?'['+value.map(canonical).join(',')+']'
  :value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical((value as Record<string,unknown>)[key])).join(',')+'}':JSON.stringify(value)??'null';
const now=()=>new Date().toISOString();

export function createDossier(source:Omit<Dossier['source'],'catalogVersion'>&{catalogVersion?:string|null}):Dossier{
  return {version:DOSSIER_VERSION,source:{...source,catalogVersion:source.catalogVersion??null},pages:Array.from({length:source.pages},(_,index)=>({number:index+1,route:null,text:null,inspection:null,people:null})),
    documents:[],pending:[],divergences:[]};
}

/**
 * Puts a value in a slot and returns the slot to keep. Empty slot: set. Same value: confirmed by the stage (another stage's
 * agreement makes it 'confirmado'). Different value: a divergence is recorded and the slot keeps its value, marked 'contestado'.
 */
export function put<T>(dossier:Dossier,path:string,current:Slot<T>|null,value:T,write:Write):Slot<T>{
  const author={stage:write.stage,version:STAGE_VERSIONS[write.stage],at:now(),basis:[...write.basis??[]]},evidence={pages:[...write.pages??[]]};
  if(!current)return {value,confidence:write.confidence??'inferido',author,evidence,confirmedBy:[],reusedBy:[]};
  if(canonical(current.value)===canonical(value)){
    if(current.author.stage===write.stage||current.confirmedBy.includes(write.stage)||current.reusedBy.includes(write.stage))return current;
    // Independent only when neither saw the other's output: agreeing with what you were given is reuse, not confirmation.
    const reused=author.basis.includes(current.author.stage)||current.author.basis.includes(write.stage);
    if(reused)return {...current,reusedBy:[...current.reusedBy,write.stage]};
    return {...current,confirmedBy:[...current.confirmedBy,write.stage],confidence:current.confidence==='contestado'?'contestado':'confirmado'};
  }
  dossier.divergences.push({path,kept:{value:current.value,stage:current.author.stage},offered:{value,stage:write.stage},at:author.at,resolution:null});
  return {...current,confidence:'contestado'};
}

const pagesOf=(dossier:Dossier,pages:readonly number[])=>dossier.pages.filter(page=>pages.includes(page.number));
/** Page information, by its owner (route: triage; text: extraction or inspection; inspection; people). */
export function putPage<K extends 'route'|'text'|'inspection'|'people'>(dossier:Dossier,number:number,key:K,value:NonNullable<Dossier['pages'][number][K]>['value'],write:Write){
  const page=dossier.pages[number-1];
  if(!page)throw new Error('page_out_of_range');
  (page as Record<string,unknown>)[key]=put(dossier,`pages[${number}].${key}`,page[key] as Slot<typeof value>|null,value,{...write,pages:write.pages??[number]});
}
/** Document information. The grouping owns the documents (pages and type); other stages confirm or contest the type. */
export function putDocument(dossier:Dossier,pages:readonly number[],field:'type'|'holder'|'retention'|'facts'|'understanding',value:unknown,write:Write){
  const key=[...pages].sort((a,b)=>a-b).join(',');
  let document=dossier.documents.find(item=>item.pages.join(',')===key);
  if(!document){
    if(field!=='type')throw new Error('document_not_grouped');
    document={position:dossier.documents.length+1,pages:key.split(',').map(Number),type:null as never,catalogTypeId:null,holder:null,retention:null,facts:null,understanding:null};
    dossier.documents.push(document);
  }
  (document as Record<string,unknown>)[field]=put(dossier,`documents[${document.position}].${field}`,(document[field] as Slot<unknown>|null)??null,value,{...write,pages:write.pages??document.pages});
  return document;
}
/**
 * Resolves a divergence, by a stage (a rule of code) or by a person (actor: who). The divergence stays in the history with its
 * resolution; the slot takes the chosen value, authored by who resolved, 'confirmado' when a person decided. A value that is
 * neither of the two ('other') is a correction. Resolving again is refused: a new disagreement is a new divergence.
 */
export function resolveDivergence(dossier:Dossier,index:number,resolution:{by:Stage;actor?:string|null;choice:'kept'|'offered'|'other';value?:unknown;note?:string|null}){
  const divergence=dossier.divergences[index];
  if(!divergence)throw new Error('divergence_not_found');
  if(divergence.resolution)throw new Error('divergence_already_resolved');
  if(resolution.by==='person'&&!resolution.actor)throw new Error('divergence_actor_required');
  const value=resolution.choice==='kept'?divergence.kept.value:resolution.choice==='offered'?divergence.offered.value:resolution.value;
  if(value===undefined)throw new Error('divergence_value_required');
  const at=now();
  divergence.resolution={by:resolution.by,actor:resolution.actor??null,choice:resolution.choice,value,note:resolution.note??null,at};
  const match=/^(pages|documents)\[(\d+)\]\.(\w+)$/.exec(divergence.path);
  const owner=match?(match[1]==='pages'?dossier.pages[Number(match[2])-1]:dossier.documents.find(item=>item.position===Number(match[2]))):undefined;
  const current=owner?(owner as Record<string,unknown>)[match![3]!] as Slot<unknown>|null:null;
  if(!owner||!current)return;
  (owner as Record<string,unknown>)[match![3]!]={...current,value,confidence:resolution.by==='person'?'confirmado':'inferido',
    author:{stage:resolution.by,version:STAGE_VERSIONS[resolution.by],at,basis:[divergence.kept.stage,divergence.offered.stage]},confirmedBy:[],reusedBy:[]};
}
/** Divergences still open: what a person or a rule has to decide. */
export const openDivergences=(dossier:Dossier)=>dossier.divergences.flatMap((item,index)=>item.resolution?[]:[{index,...item}]);

/**
 * Fallback of the transcription (etapa 7): a page whose text is missing, uncertain or contested needs the original page seen again
 * before its text is used as evidence (an illegible passage, a visual problem, a divergence).
 */
export function needsVisualCheck(dossier:Dossier,number:number):boolean{
  const text=dossier.pages[number-1]?.text;
  return !text||text.confidence==='incerto'||text.confidence==='contestado'||text.value.content.includes('[ilegível]');
}

export function addPending(dossier:Dossier,item:Dossier['pending'][number]){
  if(!dossier.pending.some(existing=>canonical(existing)===canonical(item)))dossier.pending.push(item);
}

/**
 * Selective invalidation: clears only what a change affects and returns the paths cleared, to be produced again.
 * - pages changed (new content of the page): the page slots, the documents with that page and everything they derived;
 * - a stage contract changed: every slot that stage wrote with an older version, and what derives from it.
 * Dependencies: page → document (type, holder, retention) → facts and understanding. Divergences of cleared slots are kept as
 * history; pending items about cleared pages are removed.
 */
export function invalidate(dossier:Dossier,cause:{pages:readonly number[]}|{stage:Stage}):string[]{
  const cleared:string[]=[];
  const stale=(item:Slot<unknown>|null)=>item&&'stage' in cause&&item.author.stage===cause.stage&&item.author.version<STAGE_VERSIONS[cause.stage];
  for(const page of dossier.pages){
    for(const key of ['route','text','inspection','people'] as const){
      if(('pages' in cause&&cause.pages.includes(page.number)&&page[key])||stale(page[key] as Slot<unknown>|null)){page[key]=null;cleared.push(`pages[${page.number}].${key}`);}
    }
  }
  const touched=(document:Dossier['documents'][number])=>'pages' in cause&&document.pages.some(page=>cause.pages.includes(page));
  dossier.documents=dossier.documents.filter(document=>{
    if(touched(document)||stale(document.type as Slot<unknown>)){cleared.push(`documents[${document.position}]`);return false;}
    const clear=(key:'holder'|'retention'|'facts'|'understanding')=>{if(document[key]){document[key]=null;cleared.push(`documents[${document.position}].${key}`);}};
    if(stale(document.holder as Slot<unknown>|null))clear('holder');
    if(stale(document.retention as Slot<unknown>|null))clear('retention');
    // The understanding is made from the facts: new facts mean a new understanding.
    if(stale(document.facts as Slot<unknown>|null)){clear('facts');clear('understanding');}
    if(stale(document.understanding as Slot<unknown>|null))clear('understanding');
    return true;
  });
  if('pages' in cause)dossier.pending=dossier.pending.filter(item=>!item.pages.some(page=>cause.pages.includes(page)));
  return cleared;
}
/** Slots written by an older contract version: what a new version of a stage would produce again. */
export function staleSlots(dossier:Dossier):string[]{
  const old=(item:Slot<unknown>|null)=>item&&item.author.version<STAGE_VERSIONS[item.author.stage];
  return [...dossier.pages.flatMap(page=>(['route','text','inspection','people'] as const).filter(key=>old(page[key] as Slot<unknown>|null)).map(key=>`pages[${page.number}].${key}`)),
    ...dossier.documents.flatMap(document=>(['type','holder','retention','facts','understanding'] as const).filter(key=>old(document[key] as Slot<unknown>|null)).map(key=>`documents[${document.position}].${key}`))];
}

/** Reads a ficha of any known version; a manifest of the document context (version 1 of the manifest, without a ficha) becomes a
 *  legacy ficha: its text and its understanding, authored by 'legacy', 'inferido', so any current stage may confirm or redo it. */
export function readDossier(value:unknown):Dossier{
  const parsed=dossierSchema.safeParse(value);
  if(parsed.success)return parsed.data;
  const manifest=z.object({documentId:z.string().optional(),sha256:z.string().optional(),units:z.array(z.object({label:z.string(),text:z.string()}).passthrough()),
    analysis:z.object({kind:z.string(),summary:z.string(),points:z.array(z.string()),uncertainties:z.array(z.string())}).passthrough().nullable().optional()}).passthrough().safeParse(value);
  if(!manifest.success)throw new Error('dossier_unreadable');
  const {documentId,sha256,units,analysis}=manifest.data;
  const dossier=createDossier({id:documentId??null,name:'',sha256:sha256??'',pages:units.length,area:'client'});
  for(const [index,unit] of units.entries())if(unit.text)putPage(dossier,index+1,'text',{content:unit.text,method:'desconhecido'},{stage:'legacy'});
  if(units.length&&analysis){
    const pages=units.map((_,index)=>index+1);
    putDocument(dossier,pages,'type',analysis.kind,{stage:'legacy'});
    putDocument(dossier,pages,'understanding',{kind:analysis.kind,summary:analysis.summary,points:analysis.points,uncertainties:analysis.uncertainties},{stage:'legacy'});
  }
  return dossier;
}

/**
 * Missing pages and inconsistent numbering, by code. Only a page marker in the header or the footer counts (the first and the last
 * three lines of the page): "Página 3 de 4", "Pág. 3/4", "3/4" alone on its line, "fl. 12" alone on its line. Clause numbers,
 * articles, dates, money and case numbers are not page markers. A marker "1 de N" (or a new total) opens a new sequence, as an
 * annex does; a gap inside a sequence, a repeated or backwards number, or a sequence that ends before its total is pending.
 */
export function paginationGaps(texts:readonly (string|null|undefined)[]):Dossier['pending']{
  const found:{page:number;number:number;total:number|null}[]=[];
  for(const [index,text] of texts.entries()){
    const lines=(text??'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    const edges=[...lines.slice(0,3),...lines.slice(-3)];
    for(const line of edges){
      const of=/\bp[áa]g(?:ina)?\.?\s*(\d{1,4})\s*(?:de|\/)\s*(\d{1,4})\b/iu.exec(line)??/^(\d{1,4})\s*\/\s*(\d{1,4})$/.exec(line);
      if(of&&Number(of[1])>=1&&Number(of[1])<=Number(of[2])){found.push({page:index+1,number:Number(of[1]),total:Number(of[2])});break;}
      const sheet=/^(?:fls?\.?|folha)\s*(\d{1,5})$/iu.exec(line);
      if(sheet){found.push({page:index+1,number:Number(sheet[1]),total:null});break;}
    }
  }
  const pending:Dossier['pending']=[];
  let sequence:typeof found=[];
  const close=()=>{
    const last=sequence.at(-1);
    if(last?.total&&last.number<last.total)pending.push({what:'páginas ausentes',pages:[last.page],reason:`a sequência termina na página ${last.number} de ${last.total}`,stage:'rules'});
    sequence=[];
  };
  for(const item of found){
    const previous=sequence.at(-1);
    if(previous&&(item.number===1||item.total!==previous.total)){close();}
    const before=sequence.at(-1);
    if(before){
      if(item.number>before.number+1)pending.push({what:'páginas ausentes',pages:[before.page,item.page],
        reason:`depois da página ${before.number} vem a ${item.number}${item.total?` de ${item.total}`:''}`,stage:'rules'});
      else if(item.number<=before.number)pending.push({what:'numeração inconsistente',pages:[before.page,item.page],reason:`a página ${item.number} vem depois da ${before.number}`,stage:'rules'});
    }else if(item.number>1&&item.total)pending.push({what:'páginas ausentes',pages:[item.page],reason:`a sequência começa na página ${item.number} de ${item.total}`,stage:'rules'});
    sequence.push(item);
  }
  close();
  return pending;
}
