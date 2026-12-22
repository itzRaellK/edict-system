import {updatedAtColumn,type TableColumnLayout} from '../../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const runPodTableColumns=[
 {key:'name',title:'Pod',grow:1.4,className:'data-name-column'},
 {key:'gpu',title:'GPU',grow:1},
 {key:'automatic',title:'Automático',grow:1.5},
 {key:'cost',title:'Custo por hora',grow:0.9},
 {key:'state',title:'Estado',grow:0.9},
 updatedAtColumn,
 {key:'actions',title:'Ações',kind:'actions',actions:2,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
