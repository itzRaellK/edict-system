import {isDeepStrictEqual} from 'node:util';
import {z} from 'zod';
import type {Actor,RunInput,RunResult,Usage} from '../contracts.js';
import type {Conversations} from '../conversations.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import {ServiceError} from '../errors.js';
import type {Trainings,TrainingSnapshot} from '../trainings.js';
import type {ContextEvidence,Specialist,SpecialistResult} from './sophia-contract.js';

type PreparedTeaching=Awaited<ReturnType<Trainings['prepareTeaching']>>;
type PreparedRevision=Awaited<ReturnType<Trainings['prepareRevision']>>;
type NewTeaching=Omit<PreparedTeaching,'usage'>&{operation:'create_training'|'create_skill'};
type LegacyTeaching={operation:'save_training'|'create_office_training';type:'training'|'skill';publish?:boolean};
type MemoryOperation='personal_memory'|'suggest_office_memory'|'publish_office_memory';
type KnowledgeChange=
  | {operation:MemoryOperation;content:string}
  | NewTeaching
  | LegacyTeaching
  | {operation:'update_training';trainingId:string;previousContent:string;content:string}
  | {operation:'publish_training';trainingId:string;snapshot:TrainingSnapshot}
  | ({operation:'revise_training';trainingId:string;snapshot:TrainingSnapshot}&Omit<PreparedRevision,'usage'>);
export type KnowledgeProposal=KnowledgeChange&{id:string;preview:string;question:string};
export type KnowledgeEvent={kind:'proposal';proposal:KnowledgeProposal}|{kind:'confirm'|'discard';id:string};

const memoryRequest=z.object({scope:z.enum(['personal','organization']),content:z.string().trim().min(1).max(32000)}).strict();
const teachingRequest=z.object({type:z.enum(['training','skill']),documentIds:z.array(z.uuid()).max(5),messageIds:z.array(z.uuid()).max(20),useCurrentMessage:z.boolean()}).strict();
const sections=(skills:readonly {name:string;content:string}[])=>skills.map(item=>item.name+'\n'+item.content).join('\n\n');
const questions=(values:readonly string[])=>values.length?'\n\nPontos a esclarecer\n'+values.map(value=>'- '+value).join('\n'):'';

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

  private get trainer(){return this.options.actor.isAdmin||this.options.actor.permissions.includes('sophia.train');}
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
    if(this.trainer)return this.propose({operation:'publish_office_memory',content},'Memória do escritório\n'+content,'Posso salvar como memória do escritório?');
    return {specialistId:'knowledge',text:'Só quem tem a permissão Treinar a Sophia pode salvar memória para o escritório.',sources:[]};
  }

  async proposeTeaching(request: z.infer<typeof teachingRequest>){
    const {actor,input,trainings,documents,documentFacts,conversations,signal,authorize}=this.options;
    if(!trainings||!documents)throw new ServiceError('training_unavailable');
    if(!this.trainer)return {specialistId:'knowledge',text:'É preciso ter a permissão Treinar a Sophia para salvar uma habilidade ou um treinamento do escritório.',sources:[]};
    const documentIds=[...new Set(request.documentIds)];
    if(documentIds.some(id=>!documentFacts.some(fact=>fact.sources.some(source=>source.id==='document:'+id))))throw new ServiceError('invalid_model_reference',502);
    const messages=request.messageIds.length?await conversations.sourceMessages(actor,input.conversationId,request.messageIds):[];
    const text=request.useCurrentMessage?input.message:'';
    if(!documentIds.length&&!messages.length&&!text.trim())return {specialistId:'knowledge',text:request.type==='skill'?'Que instruções você quer usar para construir essa habilidade?':'Qual procedimento você quer registrar no treinamento?',sources:[]};
    const {usage,...prepared}=await trainings.prepareTeaching(actor,{...input,message:text,documentIds},documents,signal,authorize,messages,request.type);
    return this.presentTeaching({...prepared,operation:request.type==='skill'?'create_skill':'create_training'},usage);
  }

  private presentTeaching(change:NewTeaching,usage:Usage[]=[]){
    const isSkill=change.operation==='create_skill';
    const subject=isSkill?'a habilidade':'o treinamento';
    const preview=`Preparei ${subject}. Ficou assim.\n\n`+change.name+'\n\n'+change.content+questions(change.questions);
    const question=isSkill?'Posso salvar essa habilidade para o escritório?':'Posso salvar esse treinamento para o escritório?';
    return this.propose(change,preview,question,usage);
  }

  private async refineTeaching(proposal:KnowledgeProposal&NewTeaching){
    const {trainings,input,signal,authorize}=this.options;
    if(!trainings||!input.message.trim())throw new ServiceError('invalid_request',400);
    if(!this.trainer)throw new ServiceError('access_denied',403);
    const {content,usage}=await trainings.reviseContent(proposal.content,input.message,signal,authorize);
    return this.presentTeaching({operation:proposal.operation,name:proposal.name,content,questions:proposal.questions,sources:proposal.sources},usage);
  }

  private proposePublication(snapshot:TrainingSnapshot){
    const preview='Preparei o conteúdo para publicação.\n\n'+snapshot.title+'\n\n'+snapshot.understanding+'\n\n'+sections(snapshot.skills)+questions(snapshot.questions);
    return this.propose({operation:'publish_training',trainingId:snapshot.id,snapshot},preview,'Posso publicar para o escritório?');
  }

  private async proposeRevision(snapshot:TrainingSnapshot){
    const {trainings,input,signal,authorize}=this.options;
    if(!trainings||!input.message.trim())throw new ServiceError('invalid_request',400);
    const pending=this.options.pending;
    if(!snapshot.skills.length||snapshot.published){
      const starting=pending?.operation==='update_training'&&pending.trainingId===snapshot.id&&pending.previousContent===snapshot.understanding?pending.content:snapshot.understanding;
      const {content,usage}=await trainings.reviseContent(starting,input.message,signal,authorize);
      return this.propose({operation:'update_training',trainingId:snapshot.id,previousContent:snapshot.understanding,content},
        'Preparei a revisão. Ficou assim.\n\n'+content,'Posso salvar a revisão?',usage);
    }
    const prior=pending?.operation==='revise_training'&&pending.trainingId===snapshot.id&&isDeepStrictEqual(snapshot,pending.snapshot)?pending:null;
    const starting=prior?{...snapshot,understanding:prior.data.understanding,questions:prior.data.questions,
      skills:snapshot.skills.map(skill=>({...skill,content:prior.changes.find(item=>item.id===skill.id)?.content??skill.content}))}:snapshot;
    const {usage,...revision}=await trainings.prepareRevision(starting,input.message,signal,authorize);
    if(prior){
      const latest=new Map(revision.changes.map(item=>[item.id,item.content]));
      for(const change of prior.changes)if(!latest.has(change.id))latest.set(change.id,change.content);
      revision.data.previousUnderstanding=snapshot.understanding;
      revision.changes=snapshot.skills.flatMap(skill=>{
        const content=latest.get(skill.id);
        return content!==undefined&&content!==skill.content?[{id:skill.id,content,previousContent:skill.content}]:[];
      });
    }
    const changed=revision.changes.map(change=>({name:snapshot.skills.find(item=>item.id===change.id)!.name,content:change.content}));
    const published=snapshot.skills.some(skill=>skill.published);
    const preview='Preparei a revisão. Ficou assim.\n\n'+snapshot.title+'\n\n'+revision.data.understanding+(changed.length?'\n\n'+sections(changed):'')+questions(revision.data.questions);
    return this.propose({operation:'revise_training',trainingId:snapshot.id,snapshot,...revision},preview,
      published?'Posso atualizar a versão do escritório?':'Posso salvar a revisão?',usage);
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
      ...(memoriesEnabled?[tool('memory_suggestion','Propor memória pessoal ou do escritório. Escolha scope pelo contexto, sem assumir publicação. O servidor apresenta o conteúdo e pede confirmação.',this.trainer?memoryRequest:memoryRequest.extend({scope:z.literal('personal')}),request=>this.proposeMemory(request))]:[]),
      ...(trainings&&documents?[tool('teaching_create','Propor uma skill de instruções reutilizáveis ou um treinamento de referência. As seções de um treinamento ficam no mesmo registro. Indique type, documentIds, messageIds e useCurrentMessage. As skills e treinamentos preparados por treinadores ficam disponíveis para o escritório após uma confirmação. Para “isso”, referencie as mensagens originais e/ou os anexos apresentados. Se a fonte está em mensagem antiga, use conversation_history. Use a própria mensagem somente quando ela contém o procedimento, e não só o pedido. Analisar um anexo sozinho não cria proposta.',teachingRequest,request=>this.proposeTeaching(parse(teachingRequest,request)))]:[]),
      ...(teaching?[tool('teaching_read','Ler o treinamento salvo a partir desta conversa.',z.literal(teaching.id),()=>({specialistId:'teaching_read',text:JSON.stringify(teaching),sources:[{id:'teaching:'+teaching.id,label:teaching.title}]}))]:[]),
      ...(teaching&&!teaching.published&&this.trainer?[tool('teaching_publish','Propor disponibilizar um treinamento antigo para o escritório. Um pedido de publicação apresenta proposta e aguarda confirmação em outro turno.',z.literal(teaching.id),()=>this.proposePublication(teaching))]:[]),
      ...(teaching&&(!teaching.skills.some(skill=>skill.published)||this.trainer)?[tool('teaching_update','Propor uma revisão do treinamento guardado a partir da correção atual. A redação vigente só muda após confirmação em outro turno.',z.literal(teaching.id),()=>this.proposeRevision(teaching))]:[]),
      ...(this.trainer&&(pending?.operation==='create_training'||pending?.operation==='create_skill')&&input.message.trim()?[tool('teaching_refine','Corrigir o conteúdo da proposta de ensino apresentada de acordo com o pedido atual. Mostre a versão ajustada e peça a confirmação dessa versão.',z.literal(pending.id),()=>this.refineTeaching(pending))]:[]),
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
        create_skill:'Salvei a habilidade para o escritório.',
        create_office_training:'Salvei o conteúdo para o escritório.',
        update_training:'Salvei a revisão.',
        save_training:this.options.pending?.operation==='save_training'&&this.options.pending.publish?'Publiquei as orientações para o escritório.':this.options.pending?.operation==='save_training'&&this.options.pending.type==='skill'?'Salvei a habilidade para sua revisão.':'Salvei o treinamento para sua revisão.',
        publish_training:'Publiquei o treinamento e suas orientações para o escritório.',
        revise_training:'Salvei a revisão.',
      };
      text=messages[this.options.pending!.operation];
    }
    return {...result,text,reply:{...result.reply,kind:'reply' as const,handoff:null,text,...(knowledgePreview?{knowledgePreview}:{})}};
  }
}
