import {updatedAtColumn,type TableColumnLayout} from '../../data/TableStructure';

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

export const aiPriceColumns=[
 {key:'model',title:'Modelo',grow:1.4,className:'data-name-column'},
 {key:'provider',title:'Provedor',grow:0.9},
 {key:'input',title:'Entrada (1M)',grow:0.8},
 {key:'cached',title:'Entrada em cache (1M)',grow:1},
 {key:'output',title:'Saída (1M)',grow:0.8},
 {key:'valid_from',title:'Vigência',grow:0.8},
 {key:'status',title:'Status',kind:'status',grow:0.7},
 updatedAtColumn,
 {key:'actions',title:'Ações',kind:'actions',actions:2,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
