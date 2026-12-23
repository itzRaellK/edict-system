import {z} from 'zod';
import type {Specialist} from './sophia-contract.js';
import type {CommonCapabilities} from './capabilities.js';
import type {OrganizationContext} from '../organization.js';
import {organizationFacts} from '../organization.js';
import {OrganizationResearch,OrganizationRequestSchema,type OrganizationReader} from '../organization-directory.js';
import type {ConversationContext} from './sophia-contract.js';
import {executionSettings} from '../settings.js';
import type {ModelProvider} from './provider.js';
import {createAgent,type OfficeMemory} from './agent.js';
import {AGENTS} from './catalog.js';

/** How organizational queries are read and answered: the agent's instructions, and in architecture B the tool's description. */
export const ORGANIZATION_RULES=`Use os fatos atuais e as ferramentas disponíveis, sem inventar dados.
Nunca consulte ou apresente papel/role/permissões como conhecimento sobre pessoas. Cargo é a função profissional; pode estar ausente.
Eu/meu/minha sempre é o usuário autenticado, não a pessoa anterior. Quem é fulano usa profile com person name; quem sou eu usa get_my_organization.
query_organization recebe referências {kind:self|name|context|reference,value:null|nome|token}. self e context exigem value null. reference usa somente token entregue em toolContext ou resultado; nunca UUID. context retoma entidade confirmada desta conversa; sem certeza, peça esclarecimento.
Para minha equipe use members com person self (mesmo setor E unidade). Para minha unidade use members com unit self e sector null. Setor citado sem unidade abrange todas as unidades; lugar explícito deve ser preservado. Não restrinja outras pessoas à lotação do solicitante.
Liderança de pessoa usa leaders com person correspondente. sector é líder desse setor na unidade; unit é gestor da unidade independentemente do setor. all mantém os dois grupos distintos. Um gestor pode também ser líder. Não some grupos como se fossem pessoas diferentes.
Homônimos exigem esclarecimento; não escolha o primeiro. Use unidade/setor para desambiguar nomes quando informados. Falta de lotação, lista vazia, resultado parcial e indisponibilidade são situações diferentes.
units lista unidades ativas; sectors lista setores ativos. sectors com unit lista setores com colaboradores ativos nessa unidade; não há associação cadastral unidade/setor.
projection count usa totalCount real, nunca tamanho de rows. Listas são limitadas; anuncie parcial quando complete false, sem afirmar que listou todos. after usa só next devolvido nesta execução, preservando os mesmos filtros; não invente tokens.
Selecione até três consultas por rodada e continue somente se necessário. Um pedido objetivo não exige listar toda a equipe. Um resumo amplo reúne somente fatos disponíveis em users; tarefas, dígitos, processos, cobertura de cidades e mensagens ainda não são ferramentas deste agente. Não afirme ações externas concluídas.`;

/**
 * Architecture B of docs/plans/experimento-conhecimento-organizacional.md (ORGANIZATION_ARCHITECTURE='tools'): the Sophia calls the
 * organizational tools herself, without the agent's second interpretation. Same research (session of who asks, references
 * of the conversation), same request schema and the same rules, now in the tool's description.
 */
export function organizationalTools(context:OrganizationContext,authorize:()=>Promise<void>,
 research?:{reader:OrganizationReader;authId:string;history:ConversationContext}):Specialist[]{
 const directory=research?new OrganizationResearch(research.reader,research.authId,context,research.history):null;
 const tool=(id:string,description:string,run:(request:string)=>Promise<{text:string;sources:{id:string;label:string}[]}>,requestSchema?:z.ZodType):Specialist=>({
  id,kind:'tool',description,...(requestSchema?{requestSchema}:{}),run:async request=>{await authorize();return {...await run(request),specialistId:id};}});
 return [
  tool('get_my_organization','Perfil profissional e lideranças do usuário autenticado, preparados neste turno, sem nova consulta.',async()=>organizationFacts(context)),
  ...(directory?[tool('query_organization','Pesquisa estruturada de perfil, integrantes, lideranças, unidades e setores, por nome ou referência confirmada. Até vinte resultados por página. Regras: '+ORGANIZATION_RULES+' Referências entregues nos resultados (references) valem para as consultas seguintes desta conversa.',
   async request=>{let value:unknown;try{value=JSON.parse(request);}catch{value=request;}return directory.query(value);},OrganizationRequestSchema)]:[]),
 ];
}

export function organizationalKnowledgeAgent(provider:ModelProvider,context:OrganizationContext,signal:AbortSignal,authorize:()=>Promise<void>,
 research?:{reader:OrganizationReader;authId:string;history:ConversationContext},shared?:CommonCapabilities,officeMemory?:readonly OfficeMemory[]){
 const directory=research?new OrganizationResearch(research.reader,research.authId,context,research.history):null;
 return createAgent(AGENTS.organizational_knowledge,{officeMemory,description:'Agente de Conhecimento Organizacional: consultar e combinar perfis profissionais, colegas de qualquer setor/unidade, equipes, lideres, gestores, unidades e setores. Resolve nomes e referencias da conversa. Sem dados de acesso ou RH.',
  instructions:ORGANIZATION_RULES,
  model:executionSettings.agents.flows.organizationalKnowledge,provider,signal,common:shared,authorize,maxToolRounds:directory?3:1,
  toolContext:()=>directory?.references()??[],
  tools:[{id:'get_my_organization',description:'Perfil profissional e lideranças do usuário autenticado, preparados neste turno, sem nova consulta.',run:async()=>organizationFacts(context)},
   ...(directory?[{id:'query_organization',description:'Pesquisa estruturada de perfil, integrantes, lideranças, unidades e setores, por nome ou referência confirmada. Até vinte resultados por página.',requestSchema:OrganizationRequestSchema,run:(request:unknown)=>directory.query(request)}]:[])],
 });
}
