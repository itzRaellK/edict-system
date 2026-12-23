import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import {z} from 'zod';
import type {Specialist} from './agents/sophia-contract.js';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import type {Pleadings} from './pleadings/service.js';
import type {DocumentArchive} from './document-processing/archive.js';
import {withSession,type RecordAdapter,type RecordDatabase,type RecordPreparation} from './record-management.js';

/**
 * Pleadings asked in the chat (docs/plans/pecas-pela-sophia.md): the Sophia prepares the card, the person confirms and the
 * pleading goes to the queue of the creation or the correction agent. Writing a pleading is not a plain record: the
 * confirmation goes through the pleadings service (queue, drafts, worker), and the link to the conversation that asked is
 * kept in sophia.pleading_requests for the notice when it is ready.
 */
const DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const formatCNJ=(value:string)=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');
const caseNumber=(row:{lawsuit_number:string|null;protocol_number:string|null})=>row.lawsuit_number?formatCNJ(row.lawsuit_number):row.protocol_number??'sem número';
const situations:Record<string,string>={new:'Nova',generating:'Na fila ou sendo escrita',reviewing:'Pronta para revisar',failed:'Falhou na escrita',concluded:'Concluída'};

const request=z.object({
  action:z.enum(['creation','correction']).describe('creation para escrever uma peça nova; correction para corrigir uma peça já escrita ou a peça que a pessoa anexou.'),
  caseRef:z.uuid().describe('Referência (ref) do processo devolvida por case_search. Consulte case_search antes, pelo número CNJ, protocolo ou cliente.'),
  pleadingType:z.string().trim().min(2).max(120).nullable().describe('Tipo da peça como a pessoa disse (Petição inicial, Impugnação, Recurso, Embargos). Obrigatório na criação e ao corrigir uma peça anexada; na correção de peça do Edict, opcional para escolher entre as do processo.'),
  instructions:z.string().trim().min(1).max(4000).nullable().describe('Orientação para os agentes, resumida com fidelidade do que a pessoa pediu (o que reforçar, retirar ou ajustar). Null quando ela não pediu nada específico.'),
  responsible:z.string().trim().min(2).max(120).nullable().describe('Nome do responsável quando a pessoa disser; null para quem está pedindo.'),
  attachment:z.boolean().describe('true quando a pessoa anexou nesta mensagem a peça (DOCX) que deve ser corrigida.'),
}).strict();
const commandSchema=z.object({
  action:z.enum(['creation','correction']),caseId:z.uuid(),typeId:z.uuid(),responsibleId:z.uuid(),instructions:z.string().nullable(),
  pleadingId:z.uuid().nullable(),attachmentId:z.uuid().nullable(),
}).strict();
type Command=z.infer<typeof commandSchema>;
const clarify=(text:string,to:'person'|'agent'='person'):RecordPreparation=>({clarification:text,for:to});

async function resolveType(db:RecordDatabase,name:string|null){
  const {rows}=await db.query<{id:string;name:string}>(`SELECT id,name FROM pleadings.pleading_types_overview WHERE status='active' AND has_base ORDER BY name`);
  if(!name)return {types:rows};
  const wanted=name.toLocaleLowerCase('pt-BR');
  const found=rows.filter(row=>row.name.toLocaleLowerCase('pt-BR')===wanted);
  return {types:rows,type:found[0]??(rows.filter(row=>row.name.toLocaleLowerCase('pt-BR').includes(wanted)||wanted.includes(row.name.toLocaleLowerCase('pt-BR'))).length===1
    ?rows.find(row=>row.name.toLocaleLowerCase('pt-BR').includes(wanted)||wanted.includes(row.name.toLocaleLowerCase('pt-BR'))):undefined)};
}

async function resolveResponsible(db:RecordDatabase,name:string|null){
  if(!name){
    const {rows:[me]}=await db.query<{id:string;name:string}>('SELECT id,name FROM users.users WHERE id=users.current_actor_id()');
    return me?{responsible:me}:{error:'Não consegui identificar quem está pedindo.'};
  }
  const {rows}=await db.query<{value:string;label:string}>(`SELECT value,label FROM matters.case_record_options WHERE field='responsible' AND label ILIKE $1 ORDER BY label LIMIT 6`,['%'+name.replace(/[%_\\]/g,'\\$&')+'%']);
  if(rows.length===1)return {responsible:{id:rows[0]!.value,name:rows[0]!.label}};
  return {error:rows.length?`Há mais de uma pessoa com esse nome: ${rows.map(row=>row.label).join('; ')}. Qual delas será a responsável?`:`Não encontrei ${name} entre as pessoas do escritório.`};
}

export function pleadingRecordAdapter(services:{pleadings?:Pick<Pleadings,'create'|'generate'|'correct'|'correctUploaded'>;archive?:Pick<DocumentArchive,'openOriginal'>}={}):RecordAdapter{
  return {
    entity:'pleading',noun:['peça','peças'],summary:'pedidos de escrita e de correção de peças processuais de um processo, feitos pelos agentes de Peças',
    proposalDescription:'Pedir a criação ou a correção de uma peça de um processo. Consulte case_search antes e informe a ref do processo. Na criação, o tipo da peça é obrigatório. '
      +'Na correção, sem anexo, corrige a peça do processo que já tem rascunho; com a peça anexada em DOCX (attachment true), ela entra como rascunho e é corrigida no padrão do escritório. '
      +'Resuma com fidelidade a orientação pedida pela pessoa. O responsável padrão é quem pede.',
    requestSchema:request,
    async prepare(db,raw,turn){
      const input=request.parse(raw);
      const {rows:[found]}=await db.query<{id:string;client:string;matter:string;lawsuit_number:string|null;protocol_number:string|null}>(`SELECT c.id,c.client->>'name' AS client,
        c.matter_type->>'name' AS matter,c.lawsuit_number,c.protocol_number FROM matters.cases_overview c WHERE c.id=$1 AND c.status='active'`,[input.caseRef]);
      if(!found)return clarify('Não encontrei esse processo ativo. Consulte case_search de novo pelo número CNJ, protocolo ou cliente.','agent');
      const {types,type}=await resolveType(db,input.pleadingType);
      const responsible=await resolveResponsible(db,input.responsible);
      if('error' in responsible)return clarify(responsible.error!);
      let pleading:{id:string;pleading_type_id:string;pleading_type:string}|undefined,attachment:{id:string;name:string}|undefined;
      if(input.action==='creation'||input.attachment){
        if(!type)return clarify(`${input.pleadingType?`Não reconheci o tipo "${input.pleadingType}". `:''}Qual peça devo ${input.action==='creation'?'escrever':'corrigir'}? Tipos disponíveis: ${types.map(item=>item.name).join(', ')}.`);
      }
      // Writing again a pleading the process already has (same type, not concluded) rewrites it, as Gerar does: its draft is
      // discarded and no second pleading is made.
      let rewrite:{id:string;situation:string}|undefined;
      if(input.action==='creation'){
        const {rows:[current]}=await db.query<{id:string;situation:string}>(`SELECT id,situation FROM pleadings.pleadings_overview
          WHERE case_id=$1 AND pleading_type_id=$2 AND status='active' AND situation<>'concluded' ORDER BY updated_at DESC LIMIT 1`,[found.id,type!.id]);
        if(current?.situation==='generating')return clarify(`A ${type!.name.toLocaleLowerCase('pt-BR')} desse processo já está sendo escrita. Aguarde ela ficar pronta.`);
        rewrite=current;
      }
      if(input.action==='correction'&&input.attachment){
        const ids=turn?.documentIds??[];
        const {rows}=ids.length?await db.query<{id:string;name:string;mime_type:string}>(`SELECT id,name,mime_type FROM documents.document_overview
          WHERE id=ANY($1::uuid[]) AND retention='chat' AND conversation_id=$2 AND status='active'`,[ids,turn?.conversationId??null]):{rows:[]};
        const docx=rows.filter(row=>row.mime_type===DOCX);
        if(!docx.length)return clarify(rows.length?'Para corrigir uma peça anexada, ela precisa estar em Word (DOCX). PDF não entra como rascunho de peça.':'Anexe a peça em Word (DOCX) nesta mesma mensagem para eu corrigir.');
        if(docx.length>1)return clarify('Anexe só a peça que deve ser corrigida, em um arquivo Word (DOCX).');
        attachment=docx[0]!;
      }else if(input.action==='correction'){
        const {rows}=await db.query<{id:string;pleading_type_id:string;pleading_type:string;situation:string}>(`SELECT id,pleading_type_id,pleading_type,situation FROM pleadings.pleadings_overview
          WHERE case_id=$1 AND status='active' AND situation IN ('reviewing','generating')${type?' AND pleading_type_id=$2':''} ORDER BY updated_at DESC`,type?[found.id,type.id]:[found.id]);
        const ready=rows.filter(row=>row.situation==='reviewing');
        if(!ready.length)return clarify(rows.length?`A ${rows[0]!.pleading_type.toLocaleLowerCase('pt-BR')} desse processo ainda está sendo escrita. Peça a correção quando ela ficar pronta.`
          :`Não há peça com rascunho para corrigir nesse processo${type?` (${type.name})`:''}. Posso escrever uma nova, ou corrigir uma peça que você anexar em Word.`);
        if(ready.length>1)return clarify(`Esse processo tem mais de uma peça para revisar: ${ready.map(row=>row.pleading_type).join(', ')}. Qual devo corrigir?`);
        pleading=ready[0]!;
      }
      const typeName=pleading?.pleading_type??type!.name;
      const command:Command={action:input.action,caseId:found.id,typeId:pleading?.pleading_type_id??type!.id,responsibleId:responsible.responsible.id,
        instructions:input.instructions,pleadingId:pleading?.id??rewrite?.id??null,attachmentId:attachment?.id??null};
      const creation=input.action==='creation';
      return {change:{entity:'pleading',operation:creation?'create':'update',action:creation?'Escrever peça':'Corrigir peça',title:`${typeName} · ${found.client}`,
        details:[{label:'Cliente',value:found.client},{label:'Processo',value:`${caseNumber(found)} · ${found.matter}`},{label:'Peça',value:typeName},
          {label:'Pedido',value:creation?(rewrite?'Escrever de novo (a versão atual é descartada)':'Escrever'):attachment?'Corrigir a peça anexada':'Corrigir o rascunho atual'},
          ...(attachment?[{label:'Arquivo',value:attachment.name}]:[]),
          {label:'Responsável',value:responsible.responsible.name},
          ...(input.instructions?[{label:'Orientação',value:input.instructions}]:[])],state:'pending'},data:command};
    },
    async apply(db,_operation,raw,_skip,context){
      if(!context||!services.pleadings)throw new ServiceError('integration_unavailable',503);
      const command=commandSchema.parse(raw),actor=context.actor,origin={instructions:command.instructions};
      const created={id:randomUUID(),caseId:command.caseId,typeId:command.typeId,responsibleId:command.responsibleId,instructions:command.instructions};
      let generationId:string;
      if(command.action==='creation')({generationId}=command.pleadingId?await services.pleadings.generate(actor,command.pleadingId,origin):await services.pleadings.create(actor,created));
      else if(command.attachmentId){
        if(!services.archive)throw new ServiceError('integration_unavailable',503);
        const original=await services.archive.openOriginal(actor,context.conversationId,command.attachmentId);
        ({generationId}=await services.pleadings.correctUploaded(actor,{...created,instructions:null},await original.open(),origin));
      }else ({generationId}=await services.pleadings.correct(actor,command.pleadingId!,origin));
      // The Sophia keeps where the request came from; pleadings never knows its origin.
      await db.query('INSERT INTO sophia.pleading_requests(conversation_id,request_id,generation_id) VALUES($1,$2,$3)',[context.conversationId,context.requestId,generationId]);
    },
  };
}

const statusRequest=z.object({caseRef:z.uuid().nullable().describe('Ref do processo (case_search); null para as peças pedidas nesta conversa.')}).strict();

/** Where the pleadings stand: of a process, or the ones asked in this conversation. Read only. */
export function pleadingStatusTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>,conversationId?:string):Specialist{
  return {id:'pleading_status',kind:'tool',requestSchema:statusRequest,
    description:'Consultar como estão as peças: na fila ou sendo escritas, prontas para revisar, com falha ou concluídas, com as pendências. Pelo processo (ref de case_search) ou, sem processo, as peças pedidas nesta conversa.',
    async run(raw){
      let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
      const input=statusRequest.safeParse(value);if(!input.success)throw new ServiceError('invalid_request',400);
      await authorize();
      const rows=await withSession(database,actor,async db=>(await db.query<Record<string,unknown>>(`SELECT p.id AS ref,p.pleading_type AS peca,p.client_name AS cliente,
          coalesce(p.lawsuit_number,p.protocol_number) AS processo,p.situation,p.pending_count AS pendencias,p.responsible AS responsavel,p.updated_at
        FROM pleadings.pleadings_overview p WHERE p.status='active' AND ${input.data.caseRef?'p.case_id=$1':`p.id IN (SELECT g.pleading_id FROM sophia.pleading_requests r
          JOIN pleadings.generations g ON g.id=r.generation_id WHERE r.conversation_id=$1 AND r.status='active')`} ORDER BY p.updated_at DESC LIMIT 20`,
        [input.data.caseRef??conversationId??null])).rows,{readOnly:true});
      const pecas=rows.map(({situation,...row})=>({...row,situacao:situations[String(situation)]??situation}));
      return {specialistId:'pleading_status',text:JSON.stringify(pecas.length?{pecas}:{pecas,observacao:'Nenhuma peça encontrada.'}),sources:[{id:'records:pleading',label:'Peças do Edict'}]};
    }};
}
