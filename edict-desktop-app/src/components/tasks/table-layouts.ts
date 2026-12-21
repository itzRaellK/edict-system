import type {TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const tasksTableColumns=[
 {key:'client',title:'Cliente',grow:1.3,className:'data-name-column'},
 {key:'process',title:'Processo',grow:1.6},
 {key:'task',title:'Tarefa',grow:2},
 {key:'responsible',title:'Responsável',grow:1.1},
 {key:'starts',title:'Início',grow:0.8},
 {key:'due',title:'Prazo',grow:0.9},
 {key:'actions',title:'Ações',kind:'actions',actions:3,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
