import type {TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const leadsTableColumns=[
 {key:'name',title:'Nome',grow:1.6,className:'data-name-column'},
 {key:'cpf',title:'CPF',fitContent:true},
 {key:'matter_type',title:'Tipo de processo',grow:1.6},
 {key:'city',title:'Cidade',grow:1.1},
 {key:'unit',title:'Unidade',grow:1},
 {key:'situation',title:'Situação',grow:1},
 {key:'actions',title:'Ações',kind:'actions',actions:5,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
