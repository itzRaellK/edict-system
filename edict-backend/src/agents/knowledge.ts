import {z} from 'zod';
import type {Actor,RunInput,RunResult,Usage} from '../contracts.js';
import type {Conversations} from '../conversations.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import {ServiceError} from '../errors.js';
import {trainingLabel,type Trainings,type TrainingSnapshot} from '../trainings.js';
import type {ContextEvidence,Specialist,SpecialistResult} from './sophia-contract.js';

type PreparedTeaching=Awaited<ReturnType<Trainings['prepareTeaching']>>;
type NewTeaching=Omit<PreparedTeaching,'usage'>&{operation:'create_training'};
type MemoryOperation='personal_memory'|'suggest_office_memory'|'publish_office_memory';
type KnowledgeChange=
  | {operation:MemoryOperation;content:string}
  | NewTeaching
  | {operation:'update_training';trainingId:string;previousContent:string;content:string};
export type KnowledgeProposal=KnowledgeChange&{id:string;preview:string;question:string};
export type KnowledgeEvent={kind:'proposal';proposal:KnowledgeProposal}|{kind:'confirm'|'discard';id:string};

const memoryRequest=z.object({scope:z.enum(['personal','organization']),content:z.string().trim().min(1).max(32000)}).strict();
const teachingRequest=z.object({documentIds:z.array(z.uuid()).max(10),messageIds:z.array(z.uuid()).max(20),useCurrentMessage:z.boolean()}).strict();

function parse<T>(schema:z.ZodType<T>,request:string):T{
  let value:unknown;
  try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
  const parsed=schema.safeParse(value);
  if(!parsed.success)throw new ServiceError('invalid_request',400);
  return parsed.data;
}

export class KnowledgeTurn {
  event?:KnowledgeEvent;
  constructor(private readonly options:{
    actor:Actor;input:RunInput;pending:KnowledgeProposal|null;signal:AbortSignal;authorize():Promise<void>;
    conversations:Pick<Conversations,'sourceMessages'>;documents?:Pick<DocumentArchive,'sources'>;documentFacts:readonly ContextEvidence[];
    trainings?:Trainings;teaching:TrainingSnapshot|null;memoriesEnabled:boolean;
  }){}

  private get source(){return {id:'knowledge:'+this.options.input.requestId,label:'Proposta de conhecimento'};}

  pendingFact():ContextEvidence[] {
    const proposal=this.options.pending;
    if(!proposal)return [];
    return [{text:JSON.stringify({pendingKnowledge:{id:proposal.id,question:proposal.question,preview:proposal.preview.slice(0,2400)}}),
      sources:[{id:'knowledge:'+proposal.id,label:'Proposta apresentada nesta conversa'}]}];
  }

  private propose(change:KnowledgeChange,preview:string,question:string,usage:Usage[]=[]):SpecialistResult {
    const id=this.options.input.requestId;
    // A new proposal always takes precedence over applying an older one in the same turn.
    if(this.event?.kind!=='proposal')this.event={kind:'proposal',proposal:{...change,id,preview,question}};
    return {specialistId:'knowledge',text:JSON.stringify({awaitingConfirmation:true,question:this.event.proposal.question}),sources:[this.source],usage};
  }

  private async proposeMemory(request:string){
    const {scope,content}=parse(memoryRequest,request);
    if(scope==='personal')return this.propose({operation:'personal_memory',content},'Memória pessoal\n'+content,'Posso salvar como memória pessoal?');
    return this.propose({operation:'publish_office_memory',content},'Memória do escritório\n'+content,'Posso salvar como memória do escritório?');
  }

  async proposeTeaching(request: z.infer<typeof teachingRequest>){
    const {actor,input,trainings,documents,documentFacts,conversations,signal,authorize}=this.options;
    if(!trainings||!documents)throw new ServiceError('training_unavailable');
    const documentIds=[...new Set(request.documentIds)];
    if(documentIds.some(id=>!documentFacts.some(fact=>fact.sources.some(source=>source.id==='document:'+id))))throw new ServiceError('invalid_model_reference',502);
    const messages=request.messageIds.length?await conversations.sourceMessages(actor,input.conversationId,request.messageIds):[];
    const text=request.useCurrentMessage?input.message:'';
    if(!documentIds.length&&!messages.length&&!text.trim())return {specialistId:'knowledge',text:'Qual procedimento você quer registrar no treinamento?',sources:[]};
    const {usage,...prepared}=await trainings.prepareTeaching(actor,{...input,message:text,documentIds},documents,signal,authorize,messages);
    return this.presentTeaching({...prepared,operation:'create_training'},usage);
  }

  private presentTeaching(change:NewTeaching,usage:Usage[]=[]){
    const files=change.documentIds.length?`\n\n${change.documentIds.length===1?'O anexo fica':'Os '+change.documentIds.length+' anexos ficam'} guardado${change.documentIds.length===1?'':'s'} como arquivo${change.documentIds.length===1?'':'s'} do treinamento.`:'';
    const preview='Preparei o treinamento. Ficou assim.\n\n'+change.content+files;
    const question='Posso salvar esse treinamento para o escritório?';
    return this.propose(change,preview,question,usage);
  }

  private async refineTeaching(proposal:KnowledgeProposal&NewTeaching){
    const {trainings,input,signal,authorize}=this.options;
    if(!trainings||!input.message.trim())throw new ServiceError('invalid_request',400);
    const {content,usage}=await trainings.reviseContent(proposal.content,input.message,signal,authorize);
    return this.presentTeaching({operation:proposal.operation,content,documentIds:proposal.documentIds},usage);
  }

  private async proposeRevision(snapshot:TrainingSnapshot){
    const {trainings,input,signal,authorize}=this.options;
    if(!trainings||!input.message.trim())throw new ServiceError('invalid_request',400);
    const pending=this.options.pending;
    const starting=pending?.operation==='update_training'&&pending.trainingId===snapshot.id&&pending.previousContent===snapshot.understanding?pending.content:snapshot.understanding;
    const {content,usage}=await trainings.reviseContent(starting,input.message,signal,authorize);
    return this.propose({operation:'update_training',trainingId:snapshot.id,previousContent:snapshot.understanding,content},
      'Preparei a revisão. Ficou assim.\n\n'+content,'Posso salvar a revisão?',usage);
  }

  private decide(kind:'confirm'|'discard',id:string):SpecialistResult {
    const pending=this.options.pending;
    if(!pending||id!==pending.id||!this.options.input.message.trim())throw new ServiceError('knowledge_proposal_conflict',409);
    if(this.event?.kind!=='proposal'){
      if(this.event&&this.event.kind!==kind)throw new ServiceError('knowledge_proposal_conflict',409);
      this.event={kind,id};
    }
    return {specialistId:'knowledge',text:'A decisão será aplicada pelo servidor ao concluir este turno. Não anuncie execução antes disso.',sources:[]};
  }

  tools():Specialist[]{
    const {teaching,trainings,documents,pending,memoriesEnabled,input}=this.options;
    const tool=(id:string,description:string,requestSchema:z.ZodType,run:(request:string)=>Promise<SpecialistResult>|SpecialistResult):Specialist=>({
      id,kind:'tool',description,requestSchema,run:async request=>({...await run(request),specialistId:id}),
    });
    return [
      ...(memoriesEnabled?[tool('memory_suggestion','Propor memória pessoal ou do escritório. Escolha scope pelo contexto, sem assumir publicação. O servidor apresenta o conteúdo e pede confirmação.',memoryRequest,request=>this.proposeMemory(request))]:[]),
      ...(trainings&&documents?[tool('teaching_create','Propor um treinamento de referência, com todas as seções no mesmo registro. Indique documentIds, messageIds e useCurrentMessage. O treinamento fica disponível para o escritório após uma confirmação. Para “isso”, referencie as mensagens originais e/ou os anexos apresentados. Se a fonte está em mensagem antiga, use conversation_history. Use a própria mensagem somente quando ela contém o procedimento, e não só o pedido. Analisar um anexo sozinho não cria proposta.',teachingRequest,request=>this.proposeTeaching(parse(teachingRequest,request)))]:[]),
      ...(teaching?[tool('teaching_read','Ler o treinamento salvo a partir desta conversa.',z.literal(teaching.id),()=>({specialistId:'teaching_read',text:JSON.stringify(teaching),sources:[{id:'teaching:'+teaching.id,label:trainingLabel(teaching.understanding)}]}))]:[]),
      ...(teaching?[tool('teaching_update','Propor uma revisão do treinamento guardado a partir da correção atual. A redação vigente só muda após confirmação em outro turno.',z.literal(teaching.id),()=>this.proposeRevision(teaching))]:[]),
      ...(pending?.operation==='create_training'&&input.message.trim()?[tool('teaching_refine','Corrigir o conteúdo da proposta de ensino apresentada de acordo com o pedido atual. Mostre a versão ajustada e peça a confirmação dessa versão.',z.literal(pending.id),()=>this.refineTeaching(pending))]:[]),
      ...(pending&&pending.operation!=='suggest_office_memory'&&input.message.trim()?[tool('knowledge_confirm','Somente se a última mensagem concordar claramente com a proposta apresentada anteriormente, sem alterar conteúdo, tipo ou alcance. Interprete pelo contexto. Use o ID oferecido. Pedidos novos, perguntas e aprovações condicionais não confirmam a proposta.',z.literal(pending.id),id=>this.decide('confirm',id)),
       tool('knowledge_discard','Descartar a proposta anterior quando a mensagem atual recusar ou cancelar claramente aquela proposta.',z.literal(pending.id),id=>this.decide('discard',id))]:[]),
    ];
  }

  complete(result:RunResult){
    if(!this.event||!result.reply)return result;
    let text:string;
    let knowledgePreview:string|undefined;
    if(this.event.kind==='proposal'){
      const {preview,question}=this.event.proposal;
      text=preview+'\n\n'+question;
      if(text.length>12000){text=question;knowledgePreview=preview;}
    }else if(this.event.kind==='discard')text='Tudo bem, descartei a proposta.';
    else{
      const messages:Record<KnowledgeChange['operation'],string>={
        personal_memory:'Salvei como memória pessoal.',
        suggest_office_memory:'Enviei a sugestão para revisão.',
        publish_office_memory:'Salvei a memória para o escritório.',
        create_training:'Salvei o treinamento para o escritório.',
        update_training:'Salvei a revisão.',
      };
      text=messages[this.options.pending!.operation];
    }
    return {...result,text,reply:{...result.reply,kind:'reply' as const,handoff:null,text,...(knowledgePreview?{knowledgePreview}:{})}};
  }
}
