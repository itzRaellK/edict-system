import type {TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const auditTableColumns=[
 {key:'occurred_at',title:'Data e hora',grow:1.1,className:'data-name-column'},
 {key:'action',title:'Movimentação',grow:1},
 {key:'source',title:'Origem',grow:1.3},
 {key:'record',title:'Registro',grow:1.4},
 {key:'actor',title:'Pessoa',grow:1.2},
 {key:'actions',title:'Ações',kind:'actions',actions:1,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
