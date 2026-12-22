import type {TableColumnLayout} from '../../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable. What ran first (model, agent, feature), then when, then how much.
export const aiUsageColumns=[
 {key:'model',title:'Modelo',grow:1.2,className:'data-name-column'},
 {key:'agent',title:'Agente',grow:1.5},
 {key:'feature',title:'Funcionalidade',grow:1.3},
 {key:'occurred_at',title:'Data e hora',kind:'date',className:'data-date-column'},
 {key:'tokens',title:'Tokens (entrada / saída)',grow:1.1},
 {key:'cost',title:'Custo',grow:0.7},
] as const satisfies readonly TableColumnLayout[];
