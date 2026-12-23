import {createHash,randomUUID} from 'node:crypto';
import type pg from 'pg';
import {z} from 'zod';
import type {ModelProvider} from '../agents/provider.js';
import type {Audit} from '../audit.js';
import type {ClientDocuments} from '../client-documents.js';
import type {Actor,Usage} from '../contracts.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import {ServiceError,publicError} from '../errors.js';
import {guard} from '../failures.js';
import type {Backblaze} from '../integrations/backblaze.js';
import {withSession,type RecordDatabase} from '../record-management.js';
import {DOCUMENT_EVIDENCE,executionSettings} from '../settings.js';
import {withUsage} from '../ai-usage.js';
import {checkBase,readPleading,renderPleading,type Signature} from './docx.js';
import {readPersonContext} from '../context-read.js';
import {lookAtOriginal,officeContext} from './evidence.js';
import {citedThemes,placeOf,precedentKey,precedentsFor} from './references.js';
import {fixPleading,generatePleading,type DocumentReading,type PleadingCase,type PleadingReferences,type PleadingInstruction,type Residence} from './generation.js';
import {officeMemories} from '../workspace.js';
import {guideText} from './guides/contract.js';
import {pleadingGuides} from './guides/index.js';
import type {PleadingEditing} from './editing.js';
import {deletePleadings} from './removal.js';
import type {PleadingFiles} from './files.js';

const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document',pageSize=100,optionSize=20;
const cursor=z.object({at:z.string().max(40),id:z.uuid()}).strict();
const situations=['new','generating','reviewing','failed','concluded'] as const,area=z.string().trim().min(1).max(80).optional(),term=z.string().trim().min(1).max(160).optional(),
  instant=z.iso.datetime({offset:true}).optional();
export const PleadingListQuery=z.object({after:z.string().max(200).optional(),caseId:z.uuid().optional(),area,search:term,from:instant,to:instant,
  matterTypeId:z.uuid().optional(),typeId:z.uuid().optional(),responsibleId:z.uuid().optional(),situation:z.enum(situations).optional()}).strict();
export const PleadingCasesQuery=z.object({area,search:z.string().trim().max(120).optional(),offset:z.coerce.number().int().min(0).max(10000).optional()}).strict();
export const PleadingOptionsQuery=z.object({search:z.string().trim().max(120).optional(),offset:z.coerce.number().int().min(0).max(10000).optional()}).strict();
export const PleadingCreateBody=z.object({id:z.uuid(),caseId:z.uuid(),typeId:z.uuid(),responsibleId:z.uuid().nullable(),
  instructions:z.string().trim().max(4000).nullable()}).strict();
/** taskId: only in jobs queued before 22/12/2026, when the guidance of a correction was read from its task. */
export interface PleadingTask {generationId:string;pleadingId:string;actorId:string;authId:string;taskId?:string}
/**
 * How a run is guided: the guidance of a correction (from the person, the Sophia or a task) is kept on the run itself.
 * Where the run came from is kept by each origin (tasks.tasks.pleading_id, sophia.pleading_requests), never here.
 */
export interface PleadingOrigin {instructions?:string|null}
export const PleadingCorrectBody=z.object({instructions:z.string().trim().min(1).max(4000).nullable()}).strict();
type Storage=Pick<Backblaze,'get'>;
interface Services {database:Pick<pg.Pool,'connect'>;storage:Storage;files:Pick<PleadingFiles,'put'|'stream'|'remove'>;archive:Pick<DocumentArchive,'process'|'sources'|'original'>;provider:ModelProvider;
  clientDocuments:Pick<ClientDocuments,'upload'>;audit?:Pick<Audit,'event'>;dispatch?:(task:PleadingTask)=>Promise<void>}

const overview=`p.id,p.case_id AS "caseId",p.client_id AS "clientId",p.client_name AS "clientName",c.client->>'document' AS "clientDocument",c.practice_area->>'name' AS "area",
  p.matter_type_id AS "matterTypeId",p.matter_type AS "matterType",p.lawsuit_number AS "lawsuitNumber",p.protocol_number AS "protocolNumber",
  p.pleading_type_id AS "typeId",p.pleading_type AS "type",p.responsible_user_id AS "responsibleId",p.responsible,p.situation,p.error_code AS "errorCode",
  p.draft_id AS "draftId",p.draft_number AS "draftNumber",p.pending_count AS "pendingCount",p.status,p.created_at::text AS "createdAt",p.updated_at::text AS "updatedAt"`;
const source='pleadings.pleadings_overview p JOIN matters.cases_overview c ON c.id=p.case_id';
/** Typed searches ignore case and accents; a term without letters is also compared as digits, so masks do not matter. */
const plain=(column:string)=>`translate(lower(${column}),'áàâãéêíóôõúüç','aaaaeeiooouuc')`;
const searchTerm=(value:string|undefined)=>{const text=(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();return {text,digits:/\p{L}/u.test(text)?'':text.replace(/\D/g,'')};};
/** An RG kept only with digits goes to the pleading as it is written: 12.345.678 or 12.345.678-9. */
export const identityNumber=(value:string|null|undefined)=>value?.trim().replace(/^(\d{1,2})(\d{3})(\d{3})([\dXx])?$/,(_,a,b,c,d)=>`${a}.${b}.${c}${d?'-'+d:''}`);
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');

/** The pleadings of the cases: the records, the queue of the agents, the drafts and the conclusion in the case folder. */
export class Pleadings {
  /** The Word editor, attached by the API; the worker has none. */
  editing?:Pick<PleadingEditing,'settle'|'close'|'ensureAvailable'>;
  constructor(private readonly services:Services){}
  private session<T>(actor:Actor,work:(db:RecordDatabase)=>Promise<T>,readOnly=false){return withSession(this.services.database,actor,work,{readOnly});}

  list(actor:Actor,input:z.infer<typeof PleadingListQuery>){
    let after:z.infer<typeof cursor>|null=null;
    if(input.after)try{after=cursor.parse(JSON.parse(Buffer.from(input.after,'base64url').toString()));}catch{throw new ServiceError('invalid_request',400);}
    return this.session(actor,async db=>{
      const search=searchTerm(input.search);
      const {rows}=await db.query<{id:string;updatedAt:string}>(`SELECT ${overview} FROM ${source}
        WHERE ($1::timestamptz IS NULL OR (p.updated_at,p.id)<($1::timestamptz,$2::uuid)) AND ($3::uuid IS NULL OR p.case_id=$3)
          AND ($5::text IS NULL OR c.practice_area->>'name'=$5)
          AND ($6='' OR strpos(${plain('p.client_name')},$6)>0 OR strpos(${plain("coalesce(p.protocol_number,'')")},$6)>0
            OR ($7<>'' AND (strpos(c.client->>'document',$7)>0 OR strpos(coalesce(p.lawsuit_number,''),$7)>0 OR strpos(regexp_replace(coalesce(p.protocol_number,''),'[^0-9]','','g'),$7)>0)))
          AND ($8::timestamptz IS NULL OR p.created_at>=$8) AND ($9::timestamptz IS NULL OR p.created_at<$9)
          AND ($10::uuid IS NULL OR p.matter_type_id=$10) AND ($11::uuid IS NULL OR p.pleading_type_id=$11)
          AND ($12::uuid IS NULL OR p.responsible_user_id=$12) AND ($13::text IS NULL OR p.situation=$13)
        ORDER BY p.updated_at DESC,p.id DESC LIMIT $4`,[after?.at??null,after?.id??null,input.caseId??null,pageSize+1,input.area??null,search.text,search.digits,
          input.from??null,input.to??null,input.matterTypeId??null,input.typeId??null,input.responsibleId??null,input.situation??null]);
      const items=rows.slice(0,pageSize),last=items.at(-1);
      return {rows:items,nextCursor:rows.length>pageSize&&last?Buffer.from(JSON.stringify({at:last.updatedAt,id:last.id})).toString('base64url'):null};
    },true);
  }
  /** The types of pleading, for the form and the filters, a page at a time. */
  options(actor:Actor,input:z.infer<typeof PleadingOptionsQuery>){
    return this.session(actor,async db=>{
      const offset=input.offset??0,{rows}=await db.query<{value:string;label:string}>(`SELECT id AS value,name AS label FROM pleadings.pleading_types_overview
        WHERE status='active' AND ($1='' OR strpos(${plain('name')},$1)>0) ORDER BY name,id LIMIT $2 OFFSET $3`,[searchTerm(input.search).text,optionSize+1,offset]);
      return {options:rows.slice(0,optionSize),nextOffset:rows.length>optionSize?offset+optionSize:null};
    },true);
  }
  cases(actor:Actor,input:z.infer<typeof PleadingCasesQuery>){
    return this.session(actor,async db=>{
      const offset=input.offset??0,search=searchTerm(input.search),{rows}=await db.query(`SELECT id,client->>'name' AS "clientName",client->>'document' AS "clientDocument",
        matter_type->>'name' AS "matterType",lawsuit_number AS "lawsuitNumber",protocol_number AS "protocolNumber" FROM matters.cases_overview
        WHERE status='active' AND ($4::text IS NULL OR practice_area->>'name'=$4) AND ($1='' OR strpos(${plain('search')},$1)>0 OR ($5<>'' AND strpos(search,$5)>0))
        ORDER BY client->>'name',id LIMIT $2 OFFSET $3`,[search.text,optionSize+1,offset,input.area??null,search.digits]);
      return {options:rows.slice(0,optionSize),nextOffset:rows.length>optionSize?offset+optionSize:null};
    },true);
  }
  get(actor:Actor,id:string){
    return this.session(actor,async db=>{
      const pleading=(await db.query(`SELECT ${overview},p.instructions,p.concluded_at::text AS "concludedAt" FROM ${source} WHERE p.id=$1`,[id])).rows[0];
      if(!pleading)throw new ServiceError('pleading_not_found',404);
      const pending=(await db.query('SELECT id,origin,description,resolved_at IS NOT NULL AS resolved,resolved_by AS "resolvedBy" FROM pleadings.pending_items_overview WHERE pleading_id=$1 ORDER BY created_at,id',[id])).rows;
      const knowledge=(await db.query(`SELECT t.title,t.instruction_id IS NOT NULL AS instruction FROM pleadings.generation_instructions t
        WHERE t.generation_id=(SELECT g.id FROM pleadings.generations g WHERE g.pleading_id=$1 AND g.state='completed' ORDER BY g.created_at DESC LIMIT 1) ORDER BY t.position`,[id])).rows;
      const drafts=(await db.query('SELECT d.id,d.number,d.origin,u.name AS author,d.created_at::text AS "createdAt" FROM pleadings.drafts d LEFT JOIN users.users u ON u.id=d.created_by WHERE d.id=$1',[pleading.draftId])).rows;
      return {pleading,pending,knowledge,drafts};
    },true);
  }
  async create(actor:Actor,input:z.infer<typeof PleadingCreateBody>){
    await this.insert(actor,input);
    const {generationId}=await this.generate(actor,input.id);
    return {...await this.get(actor,input.id),generationId};
  }
  private insert(actor:Actor,input:z.infer<typeof PleadingCreateBody>){
    return this.session(actor,async db=>{
      await db.query('INSERT INTO pleadings.pleadings(id,case_id,pleading_type_id,responsible_user_id,instructions) VALUES($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING',
        [input.id,input.caseId,input.typeId,input.responsibleId,input.instructions||null]);
    });
  }
  /**
   * A pleading written outside the Edict, to correct: it becomes the first draft of a new pleading of the process (origin
   * uploaded) and goes straight to the correction, which reads it by the content and gives it back in the office standard.
   */
  async correctUploaded(actor:Actor,input:z.infer<typeof PleadingCreateBody>,source:AsyncIterable<Uint8Array>,origin:PleadingOrigin={}){
    await this.insert(actor,input);
    await this.saveDraft(actor,input.id,0,source);
    return this.correct(actor,input.id,origin);
  }
  /**
   * A task that asks for a pleading puts it in the queue, once: a new one to write, or the last open one of the same type in
   * the process to correct. The person responsible for the task signs a new pleading, and the text of the task guides the agents.
   */
  async fromTask(actor:Actor,taskId:string){
    const started=await this.session(actor,async db=>{
      const task=(await db.query<{case_id:string;description:string|null;responsible:string;pleading_id:string|null;type_id:string|null;action:'creation'|'correction'|null}>(`SELECT t.case_id,t.description,
        t.responsible_user_id AS responsible,t.pleading_id,y.pleading_type_id AS type_id,y.pleading_action AS action
        FROM tasks.tasks t JOIN tasks.task_types y ON y.id=t.task_type_id WHERE t.id=$1 FOR UPDATE OF t`,[taskId])).rows[0];
      if(!task)throw new ServiceError('task_not_found',404);
      if(!task.action)throw new ServiceError('invalid_request',400);
      if(task.pleading_id)return {id:task.pleading_id,action:null};
      let id:string;
      if(task.action==='creation'){
        id=randomUUID();
        await db.query('INSERT INTO pleadings.pleadings(id,case_id,pleading_type_id,responsible_user_id,instructions) VALUES($1,$2,$3,$4,$5)',[id,task.case_id,task.type_id,task.responsible,task.description]);
      }else{
        const current=(await db.query<{id:string}>(`SELECT id FROM pleadings.pleadings_overview WHERE case_id=$1 AND pleading_type_id=$2 AND status='active' AND situation='reviewing'
          ORDER BY updated_at DESC,id LIMIT 1`,[task.case_id,task.type_id])).rows[0];
        if(!current)throw new ServiceError('pleading_nothing_to_correct',409);
        id=current.id;
        // Refused here, before the task is linked, while someone else edits it.
        await this.editing?.settle(actor,id);
      }
      await db.query('UPDATE tasks.tasks SET pleading_id=$2 WHERE id=$1',[taskId,id]);
      return {id,action:task.action,guidance:task.description?.trim()||null};
    });
    // The task is only the origin: its text guides the correction from the run itself.
    if(started.action)await this.queue(actor,started.id,started.action,started.action==='correction'?{instructions:started.guidance}:{});
    return {id:started.id};
  }
  async generate(actor:Actor,pleadingId:string,origin:PleadingOrigin={}){return this.queue(actor,pleadingId,'creation',origin);}
  /** Correction of the current draft (written by the agents, by a person or uploaded), guided by what was asked now. */
  async correct(actor:Actor,pleadingId:string,origin:PleadingOrigin={}){return this.queue(actor,pleadingId,'correction',origin);}
  /** Queues the agents. One run at a time for each pleading; a run whose time is over no longer holds the place. */
  private async queue(actor:Actor,pleadingId:string,kind:'creation'|'correction',origin:PleadingOrigin={}){
    const generationId=randomUUID();
    if(kind==='correction')await this.editing?.settle(actor,pleadingId);
    else await this.editing?.ensureAvailable(actor,pleadingId);
    const discarded=await this.session(actor,async db=>{
      const pleading=(await db.query<{type_id:string;concluded:boolean}>('SELECT pleading_type_id AS type_id,concluded_at IS NOT NULL AS concluded FROM pleadings.pleadings WHERE id=$1 AND status=\'active\' FOR UPDATE',[pleadingId])).rows[0];
      if(!pleading)throw new ServiceError('pleading_not_found',404);
      if(pleading.concluded)throw new ServiceError('pleading_concluded',409);
      const base=(await db.query<{id:string}>('SELECT id FROM pleadings.pleading_bases WHERE pleading_type_id=$1 AND status=\'active\' ORDER BY number DESC LIMIT 1',[pleading.type_id])).rows[0];
      if(!base)throw new ServiceError('pleading_base_missing',409);
      await db.query(`UPDATE pleadings.generations SET state='failed',error_code='run_timeout',finished_at=now()
        WHERE pleading_id=$1 AND state IN ('queued','running') AND coalesce(run_until,created_at+interval '30 minutes')<now()`,[pleadingId]);
      if((await db.query("SELECT 1 FROM pleadings.generations WHERE pleading_id=$1 AND state IN ('queued','running')",[pleadingId])).rowCount)throw new ServiceError('pleading_running',409);
      const draft=kind==='correction'?(await db.query<{id:string}>("SELECT d.id FROM pleadings.drafts d JOIN pleadings.pleadings_overview p ON p.draft_id=d.id WHERE d.pleading_id=$1",[pleadingId])).rows[0]:null;
      if(kind==='correction'&&!draft)throw new ServiceError('pleading_without_draft',409);
      await db.query('INSERT INTO pleadings.generations(id,pleading_id,kind,pleading_base_id,base_draft_id,instructions) VALUES($1,$2,$3,$4,$5,$6)',
        [generationId,pleadingId,kind,base.id,draft?.id??null,origin.instructions?.trim()||null]);
      return kind==='creation'?await this.discardDrafts(db,pleadingId):[];
    });
    try{await this.removeFiles(discarded);await this.editing?.close(pleadingId);}
    catch(error){await this.fail(actor,generationId,publicError(error).code);throw error;}
    try{await this.services.dispatch?.({generationId,pleadingId,actorId:actor.id,authId:actor.authId});}
    catch{await this.fail(actor,generationId,'queue_busy');throw new ServiceError('queue_busy',429);}
    return {generationId};
  }
  async fail(actor:Actor,generationId:string,code:string){
    await this.session(actor,async db=>{
      await db.query("UPDATE pleadings.generations SET state='failed',error_code=$2,finished_at=now() WHERE id=$1 AND state IN ('queued','running')",[generationId,code.slice(0,64)]);
    });
  }

  /** The run of the agents, in the worker: gathers the case, writes, corrects, and saves the draft and what to check. */
  /** One generation of a pleading; its model calls are counted under Peças (ai.usage). */
  run(task:PleadingTask){return withUsage('pleadings',{actorId:task.actorId},()=>this.runGeneration(task));}
  private async runGeneration(task:PleadingTask){
    const actor:Actor={id:task.actorId,authId:task.authId,name:'',role:''},{limitMs}=executionSettings.pleadings,signal=AbortSignal.timeout(limitMs);
    const loaded=await this.session(actor,async db=>{
      const generation=(await db.query<{base_key:string;current_file:string|null;kind:string;instructions:string|null}>(`UPDATE pleadings.generations g SET state='running',run_until=now()+$2*interval '1 millisecond'
        FROM pleadings.pleading_bases b WHERE g.id=$1 AND g.state='queued' AND b.id=g.pleading_base_id RETURNING b.storage_key AS base_key,g.kind,g.instructions,
        (SELECT d.file_id FROM pleadings.drafts d WHERE d.id=g.base_draft_id) AS current_file`,[task.generationId,limitMs])).rows[0];
      if(!generation)return null;
      const pleading=(await db.query<Record<string,any>>(`SELECT p.case_id,p.client_id,p.pleading_type,p.instructions,c.practice_area->>'name' AS area,c.matter_type->>'name' AS matter,
        c.secondary_matter_types AS secondary,c.protocol_number,c.lawsuit_number,c.notes,concat_ws(' · ',c.phase->>'name',c.step->>'name') AS step FROM pleadings.pleadings_overview p JOIN matters.cases_overview c ON c.id=p.case_id WHERE p.id=$1`,[task.pleadingId])).rows[0]!;
      // A run follows its own guidance (a correction asked now); without one, the guidance of the pleading.
      if(generation.instructions)pleading.instructions=generation.instructions;
      else if(task.taskId)pleading.instructions=(await db.query('SELECT description FROM tasks.tasks WHERE id=$1',[task.taskId])).rows[0]?.description??pleading.instructions;
      const client=(await db.query<{fields:Record<string,string|null>;labels:Record<string,string|null>}>('SELECT fields,labels FROM customers.client_edit_details WHERE id=$1',[pleading.client_id])).rows[0]!;
      const signatures=(await db.query<Signature>('SELECT line,position,name,oab FROM pleadings.pleading_signatures WHERE pleading_id=$1 ORDER BY line,position',[task.pleadingId])).rows;
      // The client folder and this case; of another case of the same person, only what this one references.
      const documents=(await db.query<{id:string;title:string}>(`SELECT id,title FROM documents.documents WHERE area='client' AND client_id=$1 AND status='active' AND (folder_id IS NULL OR folder_id IN (SELECT id FROM documents.folders WHERE case_id IS NULL OR case_id=$2)) AND (case_id IS NULL OR case_id=$2 OR id IN (SELECT id FROM documents.case_references WHERE case_id=$2)) ORDER BY created_at,id`,[pleading.client_id,pleading.case_id])).rows;
      // Instructions guide the agents (trainings teach people): the start of the text as title and the context card as what it is about.
      const instructions=(await db.query<PleadingInstruction>(`SELECT id,coalesce(left(split_part(btrim(notes),E'\n',1),120),'Instrução só com arquivos') AS title,
        coalesce(notes,'') AS content,left(coalesce(context,notes,''),600) AS about FROM sophia.instructions WHERE status='active' ORDER BY updated_at DESC,id LIMIT 200`)).rows;
      const officeMemory=await officeMemories(db);
      const context=officeContext(await readPersonContext(db,client.fields.document!),pleading.matter,{process:pleading.notes,client:client.fields.notes??null});
      return {generation,pleading,client,signatures,documents,instructions,officeMemory,context};
    });
    if(!loaded)return;
    const {pleading,client,documents}=loaded,current=loaded.generation.current_file;
    if(loaded.generation.kind==='correction'&&!current)throw new ServiceError('pleading_without_draft',409);
    const previous=current?await readPleading(await this.download(current)):null;
    const read=await this.read(actor,documents,signal);
    const looked:Usage[]=[];
    const subject:PleadingCase={type:pleading.pleading_type,client:{name:client.fields.name!,registration:Object.fromEntries(Object.entries({
      cpf_cnpj:client.fields.document,rg:identityNumber(client.fields.identity_number),telefone:client.fields.phone,cep:client.fields.postal_code,endereco:client.fields.address,
      bairro:client.fields.neighborhood,cidade:client.labels.city??client.fields.city_name}).filter((entry):entry is [string,string]=>!!entry[1]))},
      process:Object.fromEntries(Object.entries({area:pleading.area,tipo_de_acao:pleading.matter,tipos_secundarios:(pleading.secondary as {name:string}[]).map(item=>item.name).join(', '),
        protocolo:pleading.protocol_number,numero_cnj:pleading.lawsuit_number,etapa:pleading.step}).filter((entry):entry is [string,string]=>!!entry[1])),
      ...(pleading.instructions?{guidance:pleading.instructions}:{}),signatures:loaded.signatures,documents:read.documents.map(({id:_id,...document})=>document),...(loaded.context?{context:loaded.context}:{}),
      ...(DOCUMENT_EVIDENCE?{evidenceRules:true}:{}),
      // One doubt that cannot be taken to the original stays a doubt; it never stops the pleading.
      look:(document,page,question)=>lookAtOriginal(this.services.provider,this.services.archive,actor,read.documents[document-1]!.id,page,question,signal,looked)
        .catch(error=>{if(signal.aborted)throw error;guard(Promise.reject(error),'Peças · conferência no original',actor.id);return null;}),
      references:asked=>this.references(actor,pleading.area,client.labels.city??null,asked),
      today:new Date().toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})};
    const base=await this.services.storage.get(loaded.generation.base_key,signal);
    const knowledge={guides:pleadingGuides,instructions:loaded.instructions,officeMemory:loaded.officeMemory};
    const result=previous?await fixPleading(this.services.provider,knowledge,subject,previous,signal)
      :await generatePleading(this.services.provider,knowledge,subject,signal);
    result.usage.unshift(...looked);
    const bytes=await renderPleading(base,result.content),draftId=randomUUID(),key=await this.services.files.put(task.pleadingId,bytes);
    let discarded:string[];
    try{
      discarded=await this.session(actor,async db=>{
        await db.query('SELECT 1 FROM pleadings.pleadings WHERE id=$1 FOR UPDATE',[task.pleadingId]);
        if(!(await db.query("SELECT 1 FROM pleadings.generations WHERE id=$1 AND state='running' FOR UPDATE",[task.generationId])).rowCount)throw new ServiceError('pleading_superseded',409);
        const old=await this.discardDrafts(db,task.pleadingId);
        await db.query(`INSERT INTO pleadings.drafts(id,pleading_id,origin,generation_id,storage_key,file_id,sha256)
          VALUES($1,$2,'generated',$3,$4,$4,$5)`,[draftId,task.pleadingId,task.generationId,key,sha(bytes)]);
        const used=[...result.work.guides.map(guide=>({id:null as string|null,title:guide.title,content:guideText(guide,'reviewer')})),...result.work.instructions.map(({id,title,content})=>({id,title,content})),
          ...(loaded.officeMemory.length?[{id:null,title:'Memória do escritório',content:loaded.officeMemory.map(item=>'- '+item).join('\n')}]:[])];
        await db.query(`INSERT INTO pleadings.generation_instructions(generation_id,position,instruction_id,title,content)
          SELECT $1,x.position,x.id,x.title,x.content FROM jsonb_to_recordset($2::jsonb) AS x(position smallint,id uuid,title text,content text)`,[task.generationId,JSON.stringify(used.map((item,index)=>({...item,position:index+1})))]);
        const sources=(['body','attachments'] as const).flatMap(region=>result.draft[region].flatMap((item,index)=>item.sources.map(source=>({region,block:index+1,document:read.documents[source.document-1]!.id,page:source.page}))));
        await db.query(`INSERT INTO pleadings.generation_sources(generation_id,region,block,document_id,page)
          SELECT $1,x.region,x.block,x.document,x.page FROM jsonb_to_recordset($2::jsonb) AS x(region text,block int,document uuid,page int)`,[task.generationId,JSON.stringify(sources)]);
        const offered=result.work.references?.precedents??[],cited=new Set(citedThemes(JSON.stringify(result.draft)));
        if(offered.length)await db.query(`INSERT INTO pleadings.generation_precedents(generation_id,precedent_id,cited)
          SELECT $1,x.id,x.cited FROM jsonb_to_recordset($2::jsonb) AS x(id uuid,cited boolean)`,[task.generationId,JSON.stringify(offered.map(item=>({id:item.id,cited:cited.has(precedentKey(item))})))]);
        // A new draft has its own list: what the person resolved in the previous one stays, the rest no longer applies.
        await db.query("UPDATE pleadings.pending_items SET status='inactive' WHERE pleading_id=$1 AND resolved_at IS NULL AND status='active'",[task.pleadingId]);
        await db.query(`INSERT INTO pleadings.pending_items(pleading_id,generation_id,origin,description)
          SELECT $1,$2,x.origin,x.description FROM jsonb_to_recordset($3::jsonb) AS x(origin text,description text)`,[task.pleadingId,task.generationId,JSON.stringify([...read.pending,...result.pending])]);
        await db.query("UPDATE pleadings.generations SET state='completed',finished_at=now() WHERE id=$1",[task.generationId]);
        db.onCommit?.(async()=>{await this.services.audit?.event(actor,'pleading.generated',task.pleadingId);});
        return old;
      });
    }catch(error){await this.services.files.remove(key);throw error;}
    await this.removeFiles(discarded);
  }
  /** The residence proved by the documents leads; the city of the registration only when they do not tell it. */
  private async references(actor:Actor,area:string|null,registered:string|null,{residence,subjects}:{residence:Residence|null;subjects:readonly string[]}):Promise<PleadingReferences>{
    return this.session(actor,async db=>{
      const [,name,state]=/^(.+) - ([A-Z]{2})$/.exec(registered??'')??[],home=residence??(name&&state?{city:name,state}:null),notes:string[]=[];
      // Only the federal jurisdiction is registered.
      const place=area==='Previdenciário'&&home?await placeOf(db,home.city,home.state):null;
      if(place){
        const here=`${place.city}/${place.state}`,other=residence&&name&&state?await placeOf(db,name,state):null;
        if(other&&(other.city!==place.city||other.state!==place.state))notes.push(`O endereço dos documentos é de ${here} e o do cadastro é de ${other.city}/${other.state}. Usei o dos documentos para a subseção e a agência do INSS.`);
        if(!place.unit)notes.push(`Não há subseção cadastrada para ${here}.`);
        if(!place.agency)notes.push(`Não há agência do INSS cadastrada para ${here}.`);
        else if(place.agency.by==='unit')notes.push(`O endereço do INSS é o da agência de ${place.agency.city}, sede da subseção: ${here} não tem agência cadastrada.`);
      }
      return {place,precedents:area?await precedentsFor(db,area,subjects):[],notes};
    },true);
  }
  private async download(fileId:string){
    const chunks:Uint8Array[]=[];
    for await(const chunk of await this.services.files.stream(fileId) as unknown as AsyncIterable<Uint8Array>)chunks.push(chunk);
    return Buffer.concat(chunks);
  }
  /**
   * The text of each document, reading now the ones never read. What cannot be read, or does not fit in one run, is told
   * to the person instead of silently left out.
   */
  private async read(actor:Actor,documents:readonly {id:string;title:string}[],signal:AbortSignal){
    const result:{id:string;title:string;pages:string[];total?:number;known?:DocumentReading}[]=[],pending:{origin:'note';description:string}[]=[];let room=executionSettings.pleadings.maxCaseCharacters;
    for(const document of documents){
      signal.throwIfAborted();
      let pages:string[]=[],partial=false,known:DocumentReading|undefined;
      try{
        let source=await this.services.archive.sources(actor,[document.id],signal).catch(error=>{if(publicError(error).code==='document_not_ready')return null;throw error;});
        if(!source){await this.services.archive.process(actor,document.id,signal);source=await this.services.archive.sources(actor,[document.id],signal);}
        pages=(source[0]!.units as {text:string}[]).map(unit=>unit.text);partial=source[0]!.coverage!=='full';
        const {analysis,issues}=source[0]!;known={...(analysis?{kind:analysis.kind,summary:analysis.summary,points:analysis.points,uncertainties:analysis.uncertainties}:{}),issues};
      }catch(error){
        if(signal.aborted)throw error;
        guard(Promise.reject(error),'Peças · leitura de documento',actor.id);
      }
      if(!pages.some(page=>page.trim())){pending.push({origin:'note',description:`Não consegui ler o documento "${document.title}". Confira o conteúdo dele.`});continue;}
      const kept:string[]=[];
      for(const page of pages){if(page.length>room)break;kept.push(page);room-=page.length;}
      if(kept.length<pages.length)pending.push({origin:'note',description:`O documento "${document.title}" é extenso: usei o texto de ${kept.length} de ${pages.length} páginas e, das demais, só a leitura já feita.`});
      else if(partial)pending.push({origin:'note',description:`O documento "${document.title}" foi lido em parte. Confira as páginas sem leitura.`});
      result.push({id:document.id,title:document.title,pages:kept,total:pages.length,...(known?{known}:{})});
    }
    if(!result.length)throw new ServiceError('pleading_without_documents',409);
    return {documents:result,pending};
  }

  async resolve(actor:Actor,itemId:string,resolved:boolean){
    await this.session(actor,async db=>{
      if(!(await db.query('UPDATE pleadings.pending_items SET resolved_at=CASE WHEN $2 THEN now() END WHERE id=$1',[itemId,resolved])).rowCount)throw new ServiceError('pleading_not_found',404);
    });
  }
  private async discardDrafts(db:RecordDatabase,pleadingId:string){
    const {rows}=await db.query<{storage_key:string}>('DELETE FROM pleadings.drafts WHERE pleading_id=$1 RETURNING storage_key',[pleadingId]);
    return rows.map(row=>row.storage_key);
  }
  async removeFiles(keys:readonly string[]){
    for(const key of keys)await this.services.files.remove(key);
  }
  /** The exact stored version of a draft, with the name the person sees. */
  async draft(actor:Actor,draftId:string){
    const file=await this.session(actor,async db=>(await db.query<{file_id:string;number:number;type:string;client:string}>(`SELECT d.file_id,d.number,p.pleading_type AS type,p.client_name AS client
      FROM pleadings.drafts d JOIN pleadings.pleadings_overview p ON p.draft_id=d.id WHERE d.id=$1`,[draftId])).rows[0],true);
    if(!file)throw new ServiceError('pleading_not_found',404);
    return {name:`${file.type} - ${file.client}.docx`,mime:DOCX,body:await this.services.files.stream(file.file_id)};
  }
  /** What the Word editor needs to know: the newest draft and whether the pleading can still change. */
  async current(actor:Actor,pleadingId:string){
    const row=await this.session(actor,async db=>(await db.query<{draftId:string|null;situation:string;type:string;client:string}>(`SELECT draft_id AS "draftId",situation,pleading_type AS type,client_name AS client
      FROM pleadings.pleadings_overview WHERE id=$1`,[pleadingId])).rows[0],true);
    if(!row)throw new ServiceError('pleading_not_found',404);
    return {draftId:row.draftId,situation:row.situation,name:`${row.type} - ${row.client}.docx`};
  }
  /** Editor saves replace the current bytes and keep the original expiration and document identity. */
  async keep(actor:Actor,pleadingId:string,bytes:Buffer,expectedDraftId:string){
    const hash=sha(bytes);
    let key:string|undefined;
    const old=await this.session(actor,async db=>{
      await db.query('SELECT 1 FROM pleadings.pleadings WHERE id=$1 FOR UPDATE',[pleadingId]);
      const last=(await db.query<{id:string;sha256:string;storage_key:string;situation:string}>(`SELECT d.id,d.sha256,d.storage_key,p.situation
        FROM pleadings.pleadings_overview p JOIN pleadings.drafts d ON d.id=p.draft_id WHERE p.id=$1`,[pleadingId])).rows[0];
      if(!last||last.id!==expectedDraftId||last.situation!=='reviewing')return null;
      if(last.sha256===hash)return null;
      key=await this.services.files.put(pleadingId,bytes);
      await db.query("UPDATE pleadings.drafts SET number=DEFAULT,origin='edited',generation_id=NULL,storage_key=$2,file_id=$2,sha256=$3 WHERE id=$1",[last.id,key,hash]);
      return last.storage_key;
    }).catch(async error=>{if(key)await this.services.files.remove(key);throw error;});
    if(old)await this.services.files.remove(old);
  }
  /** A DOCX edited outside: a new version, refused when someone saved another one after the version it came from. */
  async saveDraft(actor:Actor,pleadingId:string,after:number,source:AsyncIterable<Uint8Array>){
    const chunks:Uint8Array[]=[];let size=0;
    for await(const chunk of source){size+=chunk.length;if(size>executionSettings.documents.maxFileBytes)throw new ServiceError('document_too_large',413);chunks.push(chunk);}
    const bytes=Buffer.concat(chunks);
    if(bytes.subarray(0,2).toString('latin1')!=='PK')throw new ServiceError('pleading_file_invalid',415);
    await this.editing?.ensureAvailable(actor,pleadingId);
    let key:string|undefined;
    const discarded=await this.session(actor,async db=>{
      await db.query('SELECT 1 FROM pleadings.pleadings WHERE id=$1 FOR UPDATE',[pleadingId]);
      const client=(await db.query<{number:number|null;situation:string}>('SELECT draft_number AS number,situation FROM pleadings.pleadings_overview WHERE id=$1',[pleadingId])).rows[0];
      if(!client)throw new ServiceError('pleading_not_found',404);
      if(client.situation==='concluded')throw new ServiceError('pleading_concluded',409);
      if(client.situation==='generating')throw new ServiceError('pleading_running',409);
      if((client.number??0)!==after)throw new ServiceError('pleading_draft_changed',409);
      key=await this.services.files.put(pleadingId,bytes);
      const old=await this.discardDrafts(db,pleadingId);
      await db.query("INSERT INTO pleadings.drafts(id,pleading_id,origin,storage_key,file_id,sha256) VALUES($1,$2,'uploaded',$3,$3,$4)",[randomUUID(),pleadingId,key,sha(bytes)]);
      return old;
    }).catch(async error=>{if(key)await this.services.files.remove(key);throw error;});
    await this.editing?.close(pleadingId);
    await this.removeFiles(discarded);
  }
  /** The person approves the current draft: it goes to the case folder and the pleading closes. */
  async conclude(actor:Actor,pleadingId:string){
    await this.editing?.settle(actor,pleadingId);
    await this.session(actor,async db=>{
      await db.query('SELECT 1 FROM pleadings.pleadings WHERE id=$1 FOR UPDATE',[pleadingId]);
      const current=(await db.query<{client_id:string;case_id:string;type:string;situation:string;file_id:string}>(`SELECT p.client_id,p.case_id,p.pleading_type AS type,p.situation,d.file_id
        FROM pleadings.pleadings_overview p JOIN pleadings.drafts d ON d.id=p.draft_id WHERE p.id=$1`,[pleadingId])).rows[0];
      if(!current)throw new ServiceError('pleading_without_draft',409);
      if(current.situation!=='reviewing')throw new ServiceError(current.situation==='concluded'?'pleading_concluded':'pleading_running',409);
      const saved=await this.services.clientDocuments.upload(actor,current.client_id,{category:'process',caseId:current.case_id,title:current.type,fileName:'peca.docx'},
        await this.services.files.stream(current.file_id) as unknown as AsyncIterable<Uint8Array>) as {id:string};
      await db.query('UPDATE pleadings.pleadings SET concluded_at=now(),concluded_by=$2,document_id=$3 WHERE id=$1 AND concluded_at IS NULL',[pleadingId,actor.id,saved.id]);
    });
    await this.editing?.close(pleadingId);
  }
  async remove(actor:Actor,pleadingId:string){
    await this.editing?.settle(actor,pleadingId);
    const keys=await this.session(actor,db=>deletePleadings(db,'id',pleadingId));
    await this.editing?.close(pleadingId);
    await this.removeFiles(keys);
  }
}
/** A base DOCX is refused when it lacks a marker or a style. */
export async function assertBase(bytes:Uint8Array){
  const problems=Object.values(await checkBase(bytes)).flat();
  if(problems.length)throw new ServiceError('pleading_base_invalid',422,problems.join(', '));
}
