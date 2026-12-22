import type {PleadingNotice} from '../pleading-notices.js';
import type {PreparedDocument} from '../document-processing/prepared.js';
import type {Attachment} from '../document-processing/archive.js';
import { z } from 'zod';
import type {Usage} from '../contracts.js';
import type {ContextItem} from './context-contribution.js';
import type {RecordChange} from '../record-management.js';

export const HandoffDraftSchema = z.object({
  recipientName: z.string().max(120),
  summary: z.string().max(6000),
  sourceMessageIds: z.array(z.string()).max(20),
}).strict();
export const SophiaDecisionSchema = z.object({
  kind: z.enum(['reply','clarify','delegate','unavailable','handoff_draft']),
  text: z.string().max(12000),
  delegations: z.array(z.object({
    specialistId: z.string().max(80), request: z.string().max(2000),
  }).strict()).max(3),
  sourceIds: z.array(z.string()).max(20),
  handoff: HandoffDraftSchema.nullable(),
}).strict();
export type SophiaDecision = Omit<z.infer<typeof SophiaDecisionSchema>,'delegations'> & {delegations:{specialistId:string;request:unknown}[]};
export interface SourceReference { id: string; label: string }
export const PreparedDestinationSchema=z.enum(['client_documents','unspecified']);
export type PreparedDestination=z.infer<typeof PreparedDestinationSchema>;

export interface SophiaReply {
  recordChange?:RecordChange;
  documents?:Attachment[];
  retrievedDocuments?:Attachment[];
  preparedDocuments?:PreparedDocument[];
  preparedDestination?:PreparedDestination;
  knowledgePreview?:string;
  memorySuggestions?:{id:string;content:string;scope?:'personal'|'organization'}[];
  /**
   * Voice: the window to choose or drop files opens for this client and action, already confirmed with the person; the
   * files then go with this intent, so the next step does not guess it.
   */
  requestFiles?:{client:string;action:'treat'|'store'};
  /** Voice: the person said goodbye; the voice conversation ends after this reply is spoken. */
  endConversation?:true;
  /** Notice of a pleading asked in this conversation that is ready or failed (pleading-notices.ts). */
  pleading?:PleadingNotice;
  version: 1; conversationId: string; requestId: string;
  kind: 'reply'|'clarify'|'unavailable'|'handoff_draft'|'error';
  text: string; sources: SourceReference[];
  handoff: (z.infer<typeof HandoffDraftSchema> & {status:'draft'}) | null;
}
export interface StoredMessage {
  id:string; requestId:string; turn:number; role:'user'|'assistant'; text:string;
  createdAt:string; reply:SophiaReply|null; backgroundProcessing?:true;
}
export interface ConversationContext {
  summary:string; summarizedThroughTurn:number; messages:StoredMessage[];
}
export interface ContextEvidence {text:string;sources:SourceReference[]}
export interface SpecialistResult extends ContextEvidence {
  contextItems?:ContextItem[];
  documents?:Attachment[];
  retrievedDocuments?:Attachment[];
  preparedDocuments?:PreparedDocument[];
  preparedDestination?:PreparedDestination;
  contractVersion?:1;status?:'completed'|'clarification'|'unavailable';
  memorySuggestion?:{id:string;content:string;scope?:'personal'|'organization'};
  specialistId:string; text:string; sources:SourceReference[]; sourceMessageIds?:string[];usage?:Usage[];
  /** The result is already the answer of the turn (a record card, for example): no further reply call is made. */
  final?:true;
}
export interface Specialist {
  kind?:'agent'|'tool';
  requestSchema?:z.ZodType;
  id:string; description:string;
  run(request:string):Promise<SpecialistResult>;
}
