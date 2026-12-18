import {updatedAtColumn,type TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const pleadingsTableColumns=[
 {key:'client',title:'Cliente',grow:1.5,className:'data-name-column'},
 {key:'type',title:'Peça',grow:1.1},
 {key:'matter',title:'Tipo de ação',grow:1.6},
 {key:'responsible',title:'Responsável',grow:1.1},
 {key:'situation',title:'Situação',grow:1},
 {key:'pending',title:'A conferir',grow:0.7},
 updatedAtColumn,
 {key:'actions',title:'Ações',kind:'actions',actions:3,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
