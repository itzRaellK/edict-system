import {z} from 'zod';

export const ContextSourceSchema=z.object({
  id:z.string().trim().min(1).max(500),
  page:z.number().int().positive().optional(),
  sha256:z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict();

export const ContextItemSchema=z.object({
  kind:z.enum(['fact','finding','pending']),
  text:z.string().trim().min(1).max(400),
  source:ContextSourceSchema,
}).strict();

export const ContextContributionSchema=z.object({
  stepId:z.uuid(),
  agentId:z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),
  items:z.array(ContextItemSchema).min(1),
}).strict();

export type ContextItem=z.infer<typeof ContextItemSchema>;
export type ContextContribution=z.infer<typeof ContextContributionSchema>;
