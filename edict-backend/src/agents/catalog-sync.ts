import type pg from 'pg';
import type {AgentDefinition} from './definition.js';
import {AGENTS,TOOLS} from './catalog.js';
import {executionSettings} from '../settings.js';

/** The catalog of the code in the shape agents.sync_catalog expects. */
export function agentCatalog(){
  const agents:AgentDefinition[]=Object.values(AGENTS);
  return {
    tools:Object.entries(TOOLS).map(([code,tool])=>({code,purpose:tool.purpose,effect:tool.effect,
      resources:([['read',tool.reads],['write',tool.writes],['execute',tool.executes]] as const).flatMap(([access,names])=>[...new Set(names??[])].map(resource=>({resource,access})))})),
    agents:agents.map(agent=>({code:agent.id,name:agent.name,area:agent.area,purpose:agent.purpose,used_when:agent.usedWhen,limits:agent.limits,delivers:agent.delivers,
      coordinator:agent.coordinator===true,called_by:[...agent.calledBy],
      model_tiers:[...new Set(agent.models.map(flow=>{const choice=executionSettings.agents.flows[flow];return typeof choice==='string'?choice:choice.tier;}))],
      reads_personal_memory:agent.knowledge.personalMemory,reads_office_memory:agent.knowledge.officeMemory,reads_trainings:agent.knowledge.trainings,reads_instructions:agent.knowledge.instructions,
      tools:[...agent.tools.map(code=>({code,chosen:true})),...agent.steps.map(code=>({code,chosen:false}))]})),
  };
}
/** Copies the catalog to the schema `agents` when the worker starts: only what changed is written. */
export async function syncAgentCatalog(database:Pick<pg.Pool,'query'>){
  const {rows}=await database.query<{changed:number}>('SELECT agents.sync_catalog($1::jsonb) AS changed',[JSON.stringify(agentCatalog())]);
  const changed=rows[0]?.changed??0;
  if(changed)console.info(JSON.stringify({event:'agents.catalog.synced',changed}));
  return changed;
}
