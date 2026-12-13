import { z } from 'zod';
import { CHAT_PROVIDERS, executionSettings } from './settings.js';
import type { SophiaReply } from './agents/sophia-contract.js';

export const RunInputSchema = z.object({
  // voice: the reply will be spoken in a voice conversation (short, natural, without formatting).
  purpose:z.enum(['training','voice']).optional(),
  // Provider chosen in the chat for this request; the default provider otherwise.
  provider:z.enum(CHAT_PROVIDERS).optional(),
  requestId:z.uuid(), conversationId:z.uuid(),
  message:z.string().trim().max(executionSettings.agents.maxMessageCharacters),
  documentIds:z.array(z.uuid()).min(1).max(executionSettings.documents.maxAttachments).optional(),
  // What the person already decided for the attached files (by voice, before choosing them): treat skips the first reading of
  // PDFs and images, which the treatment reads anyway.
  documentAction:z.enum(['treat','store']).optional(),
}).strict().refine(value=>!!value.message||!!value.documentIds?.length).refine(value=>!value.documentIds||new Set(value.documentIds).size===value.documentIds.length);
export type RunInput = z.infer<typeof RunInputSchema>;
export const backgroundDocumentRun=(input:RunInput)=>Boolean(input.documentIds?.length&&input.purpose!=='training'&&input.purpose!=='voice');
export function documentTreatmentRequested(input:RunInput):boolean {
  if(input.documentAction)return input.documentAction==='treat';
  if(!backgroundDocumentRun(input))return false;
  const message=input.message.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  return /^(?:(?:por favor|tambem|agora|eu|quero|preciso|de|que|voce|pode|poderia)\b[\s,]+)*(?:tratar|trate|tratasse|preparar|prepare)\b/.test(message)
    && !/\b(?:transcrev\w*|transcri\w*|tradu\w*|extrair|extraia|copie|resumo)\b/.test(message);
}
export interface Actor {
  id:string; authId:string; name:string; role:string;
}
export interface RunTask { actorId:string; authId:string; input:RunInput; fingerprint:string; background?:true; visualAttachments?:boolean }
export interface DocumentProcessingTask {
  actorId:string;authId:string;conversationId:string;requestId:string;fingerprint:string;
  provider?:RunInput['provider'];documentAction?:RunInput['documentAction'];
}
export interface Usage {model:string;inputTokens:number;outputTokens:number}
export interface RunResult {
  text:string;model:string;inputTokens:number;outputTokens:number;
  reply?:SophiaReply;usage?:Usage[];
}
const WorkCount=z.object({completed:z.number().int().nonnegative(),total:z.number().int().positive()}).strict()
  .refine(count=>count.completed<=count.total);
const ProgressFields={
  stage:z.enum(['preparing','opening_document','reading_document','checking_document','consolidating','saving_documents','consulting','responding','finishing']),
  pages:WorkCount.optional(),
  // The capability running now (tool or agent id), so clients tell what is really being done.
  activity:z.string().regex(/^[a-z_]{2,40}$/).optional(),
  files:WorkCount.optional(),
};
export const RunProgressSchema=z.object({...ProgressFields,sequence:z.number().int().positive()}).strict();
export type RunProgress=z.infer<typeof RunProgressSchema>;
export type ReportRunProgress=(progress:Omit<RunProgress,'sequence'>)=>Promise<void>;

export interface RunView {
  requestId:string;status:'waiting'|'active'|'completed'|'failed';
  result?:RunResult;error?:string;progress?:RunProgress;
  background?:true;
}
