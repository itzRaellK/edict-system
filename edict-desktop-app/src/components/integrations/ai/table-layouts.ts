import type {TableColumnLayout} from '../../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTables.
export const aiUsageColumns=[
 {key:'occurred_at',title:'Data e hora',grow:1.1,className:'data-name-column'},
 {key:'feature',title:'Funcionalidade',grow:1.2},
 {key:'agent',title:'Agente',grow:1.4},
 {key:'model',title:'Modelo',grow:1.1},
 {key:'actor',title:'Pessoa',grow:1.1},
 {key:'tokens',title:'Tokens (entrada / saída)',grow:1.2},
 {key:'cost',title:'Custo',grow:0.8},
] as const satisfies readonly TableColumnLayout[];
