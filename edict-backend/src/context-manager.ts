import type pg from 'pg';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {ServiceError} from './errors.js';
import type {Specialist} from './agents/sophia-contract.js';
import {createAgent,type OfficeMemory} from './agents/agent.js';
import {documentCapabilities,type CommonCapabilities} from './agents/capabilities.js';
import {AGENTS} from './agents/catalog.js';
import type {ModelProvider} from './agents/provider.js';
import {executionSettings} from './settings.js';
import {traceStep} from './traces.js';
import {searchIn} from './record-search.js';
import {describePersonContext,readPersonContext} from './context-read.js';
import {withSession,type RecordDatabase} from './record-management.js';

/**
 * Context administrator: the one place the Sophia asks about a person (lead or client). It finds the person (full name,
 * part of the name or CPF/CNPJ; homonyms come back to choose), joins the registration of the client and of the leads of
 * the same person, the context in layers (demand in focus, general, background: demands, interactions, documents with
 * their reading and processes) and the open items in one fixed shape, read by code and always the same (person_context).
 * The agent interprets them for the objective and hands back its analysis next to that exact data.
 * docs/application/26-administrador-de-contexto.md.
 */
export const ContextManagerRequest=z.object({
  person:z.string().trim().min(2).max(160).describe('Nome completo, parte do nome ou CPF/CNPJ da pessoa (cliente ou lead), como foi dito.'),
  focus:z.string().trim().min(2).max(120).nullable().describe('Tipo de ação de uma demanda específica citada pela pessoa, como "aposentadoria por idade". Use null para a visão geral e para perguntas sobre os documentos, o cadastro ou as pendências em geral.'),
}).strict();
type Request=z.infer<typeof ContextManagerRequest>;

const digitsOf=(value:string)=>value.replace(/\D/g,'');

/** Every read of the answer in one session: the database is far, and each session costs round trips to open. */
export function contextManager(database:Pick<pg.Pool,'connect'>,actor:Actor,request:Request){
  return withSession(database,actor,db=>organize(db,request),{readOnly:true});
}

/** Reuse the Context Manager's evidence when an authorized caller already knows the person's CPF/CNPJ. */
export async function readContextManagerPerson(db:RecordDatabase,document:string,{exactRegistration,preferredLeadId}:{
  exactRegistration?:Awaited<ReturnType<typeof searchIn>>;preferredLeadId?:string;
}={}){
  const registration=exactRegistration??await searchIn(db,{entity:'any',query:document,channel:null},{exactDocument:true,preferredLeadId});
  const records=await readPersonContext(db,document);
  return {registration,records};
}

async function organize(db:RecordDatabase,request:Request){
  // 1. Who: clients and leads that match, grouped by person (CPF/CNPJ).
  const exactDocument=/^[\d.\-/\s]+$/.test(request.person)&&[11,14].includes(digitsOf(request.person).length);
  const found=await searchIn(db,{entity:'any',query:request.person,channel:null},{exactDocument});
  const clients=found.clientes?.items??[],leads=found.leads?.items??[];
  const people=new Map<string,{nome:string;documento:string;tipo:'cliente'|'lead'}>();
  for(const client of clients)people.set(digitsOf(client.documento),{nome:client.nome,documento:client.documento,tipo:'cliente'});
  for(const lead of leads){
    const key=digitsOf(lead.cpf);
    if(!people.has(key))people.set(key,{nome:lead.nome,documento:lead.cpf,tipo:'lead'});
  }
  if(!people.size)return {observacao:'Nenhum cliente ou lead encontrado com esse nome ou documento. Confira a grafia ou peça o CPF/CNPJ.'};
  if(people.size>1)return {observacao:'Há mais de uma pessoa com esse nome. Pergunte qual delas, pelo nome completo e pelo documento.',
    pessoas:[...people.values()].slice(0,10)};
  if(!exactDocument&&Object.values(found).some(group=>group.total>group.items.length)){
    return {observacao:'A busca encontrou mais cadastros do que a lista mostra. Peça o CPF/CNPJ para identificar a pessoa com segurança.'};
  }
  const person=[...people.values()][0]!;
  const document=digitsOf(person.documento);

  // Find the same person's records even when they use a different spelling of the name.
  const {registration,records}=await readContextManagerPerson(db,document,{exactRegistration:exactDocument?found:undefined});
  const cliente=registration.clientes?.items[0]??null;
  const leadsDaPessoa=registration.leads?.items??[];
  const totalLeads=registration.leads?.total??0;

  const layers=describePersonContext(records,request.focus);
  const demands=layers.demandas??layers.demandaAtual??[];

  const interactions=[
    ...demands.flatMap(demand=>demand.movimentacoes.map(item=>({...item,assunto:demand.assunto}))),
    ...(layers.geral??[]).map(item=>({...item,assunto:'Geral'})),
  ];
  const subjects=new Map<string,Set<string>>();
  for(const item of interactions){
    const linked=subjects.get(item.ref)??new Set<string>();
    linked.add(item.assunto);
    subjects.set(item.ref,linked);
  }
  const uniqueInteractions=[...new Map(interactions.map(item=>[item.ref,item])).values()];
  const pendencias=uniqueInteractions.filter(item=>item.pendencias).map(item=>({quando:item.quando,
    assunto:[...subjects.get(item.ref)!].join(', '),pendencia:item.pendencias,registradoPor:item.registradoPor}));
  const documents=[
    ...demands.flatMap(demand=>demand.documentos),
    ...(layers.documentosGerais??[]),
  ];
  const uniqueDocuments=[...new Map(documents.map(item=>[item.ref,item])).values()];
  const processes=new Set([...demands.flatMap(demand=>demand.processo?[demand.processo.ref??demand.ref]:[]),...layers.processosGerais.map(item=>item.ref)]);

  return {
    pessoa:{nome:cliente?.nome??person.nome,documento:person.documento,tipo:cliente?.vindoDeLead?'cliente que veio de lead':cliente?'cliente':person.tipo},
    resumo:{demandas:demands.length,processos:processes.size,movimentacoes:uniqueInteractions.length,
      documentos:uniqueDocuments.length,documentosAindaNaoLidos:uniqueDocuments.filter(item=>item.leitura).length,pendencias:pendencias.length},
    cadastro:{cliente,leads:leadsDaPessoa,...(totalLeads>leadsDaPessoa.length?{totalLeads}:{})},
    contexto:layers,
    pendencias,
    instrucao:'Responda com os dados pertinentes ao pedido. Quando houver demandaAtual, os totais cobrem a demanda atual e o contexto geral. Se o foco não corresponder a uma demanda, o contexto traz a visão geral. Antecedentes de outras demandas servem para entender a pessoa e devem vir com a origem. Para responder sobre documentos, use tipo, resumo, pontos e incertezas da ficha. Se a leitura indicar outro titular, informe o nome lido. Se o campo leitura indicar que o documento ainda não foi lido, informe o estado em vez de supor seu conteúdo.',
  };
}

const readRequest=<T>(schema:z.ZodType<T>,raw:string):T=>{
  let value:unknown;try{value=JSON.parse(raw);}catch{throw new ServiceError('invalid_request',400);}
  const request=schema.safeParse(value);
  if(!request.success)throw new ServiceError('invalid_request',400);
  return request.data;
};
/** The exact data of a person, without interpretation. */
export function personContextTool(database:Pick<pg.Pool,'connect'>,actor:Actor,authorize:()=>Promise<void>):Specialist{
  return {id:'person_context',kind:'tool',requestSchema:ContextManagerRequest,
    description:'Reúne tudo sobre uma pessoa (cliente ou lead): cadastro, situação, demandas, processos, movimentações, documentos e o estado de cada um, pendências. Recebe o nome (completo ou parte) ou o CPF/CNPJ e, se o pedido for sobre um assunto, o foco. Com homônimos, devolve as opções para a pessoa escolher.',
    async run(raw){
      const request=readRequest(ContextManagerRequest,raw);
      await authorize();
      return {specialistId:'person_context',text:JSON.stringify(await contextManager(database,actor,request)),
        sources:[{id:'context:person',label:'Contexto da pessoa'}]};
    }};
}

const AgentRequest=ContextManagerRequest.extend({
  objective:z.string().trim().min(1).max(2000).describe('O que a pessoa quer saber ou resolver, completo e com o contexto da conversa que importa.'),
}).strict();
export function contextManagerAgent(provider:ModelProvider,person:Specialist,options:{signal:AbortSignal;authorize():Promise<void>;caseSearch?:Specialist;
  common?:CommonCapabilities;officeMemory?:readonly OfficeMemory[]}){
  const lookups=[person,...(options.caseSearch?[options.caseSearch]:[])];
  return createAgent(AGENTS.context_manager,{provider,model:executionSettings.agents.flows.contextManager,requestSchema:AgentRequest,maxToolRounds:2,
    signal:options.signal,authorize:options.authorize,common:options.common,officeMemory:options.officeMemory,tools:documentCapabilities(lookups),
    description:'Agente Administrador de Contexto: use para qualquer pergunta sobre uma pessoa (cliente ou lead): quem é, cadastro, situação, demandas, processos, movimentações, documentos e pendências. Envie o objetivo, o nome (completo ou parte) ou o CPF/CNPJ e, se o pedido for sobre um assunto, o foco. Devolve a análise e os dados exatos em que ela se apoia; com homônimos, devolve as opções para a pessoa escolher. Só lê. Para listas e contagens de vários cadastros, use record_search.',
    instructions:'Os dados da pessoa já estão em evidence. Analise-os para responder ao objetivo: o que eles mostram, o que está pendente, o que se contradiz entre cadastro, documentos e movimentações e o que falta para concluir. Cite datas, nomes e números como estão nos dados. Diferencie fato registrado de interpretação sua. Antecedentes de outras demandas entram só como pano de fundo, dizendo de qual demanda vieram. Documento ainda não lido tem conteúdo desconhecido. Consulte outra ferramenta só se os dados entregues não bastarem. Escreva a análise em até dois parágrafos curtos, sem repetir a lista de dados, que segue junto.',
    async prepare(raw){
      const {objective,...request}=readRequest(AgentRequest,raw);
      const evidence=await traceStep('tool',person.id,JSON.stringify(request),()=>person.run(JSON.stringify(request)),output=>({output:output.text}));
      const data=JSON.parse(evidence.text) as Record<string,unknown>;
      // Nobody found, or more than one person: there is nothing to interpret, the question goes back at once.
      if(!data.pessoa)return {objective,result:{status:'clarification',text:evidence.text,sources:evidence.sources}};
      return {objective,evidence:[{text:evidence.text,sources:evidence.sources}],attach:analise=>JSON.stringify({analise,...data})};
    }});
}
