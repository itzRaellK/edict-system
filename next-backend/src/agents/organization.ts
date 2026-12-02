import type {OrganizationContext} from '../organization.js';
import {organizationFacts} from '../organization.js';
import {executionSettings} from '../settings.js';
import type {ModelProvider} from './provider.js';
import {createSubagent} from './subagent.js';
export function organizationalAgent(provider:ModelProvider,context:OrganizationContext,signal:AbortSignal,authorize:()=>Promise<void>){
 return createSubagent({id:'organization',description:'Analisar a identidade profissional do colaborador atual, unidade, setor e liderancas confirmadas.',
  instructions:'Voce e o subagente de contexto organizacional do Next. Trabalhe para a Nav, com fatos do cadastro atual. Lider de setor e da mesma unidade e setor. Gestor e da mesma unidade. Papel administrativo nao significa lideranca. Liste todas as liderancas retornadas e indique ausencia sem inventar nomes. Nao afirme tarefas, reunioes ou mensagens executadas; estas ferramentas ainda nao existem.',
  model:executionSettings.agents.organizationModel,provider,signal,authorize,
  tools:[{id:'get_my_organization',description:'Obter o contexto atual do usuario autenticado, resolvido no schema users e preparado neste turno.',run:async()=>organizationFacts(context)}]});
}
