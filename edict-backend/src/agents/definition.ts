import type {FlowName} from '../settings.js';

/**
 * The record of an agent: the same shape for every one, with or without the Sophia calling it. The code is the source;
 * the worker copies it to the schema `agents` when it starts (catalog-sync.ts). What an agent is told about itself comes
 * from here, so its name and limits are written once.
 */
export interface AgentDefinition {
  id:string;
  /** Full name, as people read it: "Agente de ...". */
  name:string;
  area:'coordination'|'office'|'clients_and_cases'|'documents'|'pleadings'|'service'|'system';
  purpose:string;
  usedWhen:string;
  limits:string;
  /** What it hands to who asked. */
  delivers:string;
  coordinator?:true;
  calledBy:readonly ('person'|'sophia'|'document_prepare'|'chat_attachment'|'pleadings_page'|'messaging_page'|'memories_page')[];
  models:readonly FlowName[];
  knowledge:{personalMemory:boolean;officeMemory:boolean;trainings:boolean;instructions:boolean};
  /** Tools the agent chooses by itself while it reasons. */
  tools:readonly string[];
  /** Operations its own flow always runs, without the agent choosing them. */
  steps:readonly string[];
}
/** What a tool does and what it touches in the database, as schema.object. */
export interface ToolDefinition {
  purpose:string;
  effect:'read'|'write';
  reads?:readonly string[];writes?:readonly string[];executes?:readonly string[];
}
export type AgentProfile=Pick<AgentDefinition,'id'|'name'|'purpose'>&Partial<Pick<AgentDefinition,'limits'|'delivers'>>;

/** Who the agent is, in one line: the opening of every prompt, also in flows that do not choose tools. */
export const agentIdentity=(agent:AgentProfile)=>`Você é o ${agent.name} do Edict. ${agent.purpose}`;
/** The opening of an agent that reasons and answers to the coordinator. */
export const agentInstructions=(agent:AgentProfile)=>[agentIdentity(agent),'Você recebe um objetivo da Sophia, a coordenadora, reúne e analisa as informações e devolve a conclusão a ela. Não fala direto com a pessoa.',
  ...(agent.limits?['Limites: '+agent.limits]:[]),...(agent.delivers?['Entrega: '+agent.delivers]:[])].join('\n');
