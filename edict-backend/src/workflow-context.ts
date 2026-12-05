import {z} from 'zod';
import type pg from 'pg';
import type {Actor} from './contracts.js';
import {ServiceError,publicError} from './errors.js';
import {ContextContributionSchema} from './agents/context-contribution.js';
import {executeAgentTask,type AgentExecutionScope} from './agents/execution-contract.js';
import type {Specialist} from './agents/sophia-contract.js';

const SnapshotSchema=z.object({
  executionId:z.uuid(),
  contributions:z.array(ContextContributionSchema),
}).strict();
export type WorkflowContext=z.infer<typeof SnapshotSchema>;

export class WorkflowContexts {
  constructor(private readonly database:Pick<pg.Pool,'query'>){}

  private async get(operation:'open_context'|'read_context'|'append_context',args:unknown[]){
    try{
      const parameters=args.map((_,index)=>'$'+(index+1)).join(',');
      const {rows}=await this.database.query<{context:unknown}>('SELECT workflows.'+operation+'('+parameters+') AS context',args);
      const result=SnapshotSchema.safeParse(rows[0]?.context);
      if(!result.success)throw new ServiceError('invalid_workflow_context',502);
      return result.data;
    }catch(error){throw publicError(error);}
  }

  open(actor:Actor,executionId:string){
    return this.get('open_context',[actor.authId,actor.id,executionId]);
  }

  read(actor:Actor,executionId:string){
    return this.get('read_context',[actor.authId,actor.id,executionId]);
  }

  append(actor:Actor,context:WorkflowContext,contribution:unknown){
    const data=ContextContributionSchema.safeParse(contribution);
    if(!data.success)throw new ServiceError('invalid_workflow_contribution',400);
    return this.get('append_context',[actor.authId,actor.id,context.executionId,context.contributions.length,JSON.stringify(data.data)]);
  }
}

export async function executeWorkflowStep(
  contexts:Pick<WorkflowContexts,'read'|'append'>,
  scope:AgentExecutionScope,
  step:{executionId:string;stepId:string;objective:string},
  createAgent:(context:WorkflowContext)=>Specialist,
){
  await scope.authorize();
  scope.signal.throwIfAborted();
  const context=await contexts.read(scope.actor,step.executionId);
  if(context.contributions.some(item=>item.stepId===step.stepId))return {context,result:null};

  const agent=createAgent(context);
  const result=await executeAgentTask(agent,{objective:step.objective},scope);
  if(result.status==='unavailable'||!result.contextItems?.length)return {context,result};
  await scope.authorize();
  scope.signal.throwIfAborted();
  const updated=await contexts.append(scope.actor,context,{stepId:step.stepId,agentId:agent.id,items:result.contextItems});
  return {context:updated,result};
}
