import { z } from 'zod';
export const MessageSchema = z.object({
  role: z.enum(['user','assistant']), text: z.string().trim().min(1).max(12000),
}).strict();
export const RunInputSchema = z.object({
  requestId: z.uuid(),conversationId: z.uuid(),
  messages: z.array(MessageSchema).min(1).max(40),
  documents: z.array(z.uuid()).max(2).default([]),
}).strict().superRefine((input, context) => {
  if (input.messages.at(-1)?.role !== 'user')
    context.addIssue({code:'custom', message:'last_message_must_be_user'});
  if (input.messages.reduce((sum,item)=>sum+item.text.length,0)>48000)
    context.addIssue({code:'custom',message:'context_too_large'});
});
export type RunInput = z.infer<typeof RunInputSchema>;
export interface Actor {
  id: string; authId: string; name: string; role: string;
  isAdmin: boolean; permissions: string[];
}
export interface RunTask {
  actorId: string; authId: string; input: RunInput; fingerprint: string;
}
export interface RunResult {
  text: string; model: string; inputTokens: number; outputTokens: number;
}
export interface RunView {
  requestId: string; status: 'waiting'|'active'|'completed'|'failed';
  result?: RunResult; error?: string;
}
