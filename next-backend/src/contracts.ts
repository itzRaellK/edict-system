import { z } from 'zod';
import { executionSettings } from './settings.js';
import type { NavReply } from './agents/nav-contract.js';

export const RunInputSchema = z.object({
  requestId:z.uuid(), conversationId:z.uuid(),
  message:z.string().trim().min(1).max(executionSettings.agents.maxMessageCharacters),
}).strict();
export type RunInput = z.infer<typeof RunInputSchema>;
export interface Actor {
  id:string; authId:string; name:string; role:string;
  isAdmin:boolean; permissions:string[];
}
export interface RunTask { actorId:string; authId:string; input:RunInput; fingerprint:string }
export interface Usage {model:string;inputTokens:number;outputTokens:number}
export interface RunResult {
  text:string;model:string;inputTokens:number;outputTokens:number;
  reply?:NavReply;usage?:Usage[];
}
export interface RunView {
  requestId:string;status:'waiting'|'active'|'completed'|'failed';
  result?:RunResult;error?:string;
}
