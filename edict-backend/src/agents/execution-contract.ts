import {z} from 'zod';
import type {Actor} from '../contracts.js';
import type {Specialist,SpecialistResult} from './sophia-contract.js';
import {ServiceError} from '../errors.js';
import {ContextItemSchema} from './context-contribution.js';
export interface AgentExecutionScope {
 readonly actor:Actor;readonly requestId:string;readonly conversationId?:string;
 readonly signal:AbortSignal;authorize():Promise<void>;
}
export const AgentTaskSchema=z.object({objective:z.string().trim().min(1).max(8000)}).strict();
const Result=z.object({contractVersion:z.literal(1),specialistId:z.string().min(1),status:z.enum(['completed','clarification','unavailable']),text:z.string().trim().min(1).max(6000),sources:z.array(z.object({id:z.string().min(1).max(500),label:z.string().max(500)})).max(30),usage:z.array(z.object({model:z.string(),inputTokens:z.number().int().nonnegative(),outputTokens:z.number().int().nonnegative()})).optional(),contextItems:z.array(ContextItemSchema).optional()}).passthrough();
/** Same boundary for calls from Sophia, workers or another flow; no identity is accepted in the task. */
export async function executeAgentTask(agent:Specialist,task:unknown,scope:Pick<AgentExecutionScope,'signal'|'authorize'>):Promise<SpecialistResult>{
 const input=AgentTaskSchema.safeParse(task);if(!input.success)throw new ServiceError('invalid_agent_task',400);
 scope.signal.throwIfAborted();await scope.authorize();
 const output=await agent.run(input.data.objective);scope.signal.throwIfAborted();
 const parsed=Result.safeParse(output);if(!parsed.success||output.specialistId!==agent.id)throw new ServiceError('invalid_specialist_result',502);
 const sourceIds=new Set(parsed.data.sources.map(source=>source.id));
 if(parsed.data.contextItems?.some(item=>!sourceIds.has(item.source.id)))throw new ServiceError('invalid_model_reference',502);
 return parsed.data as SpecialistResult;
}
