import {updatedAtColumn,type TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const casesTableColumns=[
 {key:'number',title:'Número',grow:1.5,className:'data-name-column'},
 {key:'matter_type',title:'Tipo de ação',grow:1.6},
 {key:'responsible',title:'Responsável',grow:1.1},
 {key:'stage',title:'Estágio',grow:1.4},
 {key:'situation',title:'Situação',grow:0.9},
 updatedAtColumn,
 {key:'actions',title:'Ações',kind:'actions',actions:4,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
