import type {TableColumnLayout} from '../../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable: who called (agent), with what (model), for what (feature),
// how much (tokens, cost) and when.
export const aiUsageColumns=[
 {key:'agent',title:'Agente',grow:1.5,className:'data-name-column'},
 {key:'model',title:'Modelo',grow:1.2},
 {key:'feature',title:'Funcionalidade',grow:1.3},
 {key:'tokens',title:'Tokens (entrada / saída)',grow:1.1},
 {key:'cost',title:'Custo',grow:0.7},
 {key:'occurred_at',title:'Data e hora',kind:'date',className:'data-date-column'},
] as const satisfies readonly TableColumnLayout[];
