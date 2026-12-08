import type {TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholders and the real DataTables.
export const clientsTableColumns=[
 {key:'name',title:'Nome',grow:1.8,className:'data-name-column'},
 {key:'document',title:'CPF/CNPJ',grow:1.1},
 {key:'neighborhood',title:'Bairro',grow:1.1},
 {key:'city',title:'Cidade',grow:1.3},
 {key:'origin',title:'Origem',grow:1.2},
 {key:'actions',title:'Ações',kind:'actions',actions:6,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];

export const originsTableColumns=[
 {key:'name',title:'Nome',grow:1.4,className:'data-name-column'},
 {key:'user',title:'Usuário vinculado',grow:1.2},
 {key:'description',title:'Descrição',grow:2},
 {key:'actions',title:'Ações',kind:'actions',className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
