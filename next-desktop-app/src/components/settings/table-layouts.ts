import type {TableColumnLayout} from '../data/TableStructure';

// Shared by lazy page placeholders and their real DataTable; no page queries or imports here.
export const usersTableColumns=[
 {key:'name',title:'Nome',grow:1.6,className:'data-name-column'},
 {key:'email',title:'E-mail corporativo',kind:'email',fitContent:true,className:'data-email-column'},
 {key:'sector',title:'Setor',grow:1},
 {key:'unit',title:'Unidade',grow:1.4},
 {key:'role',title:'Papel',grow:1.2},
 {key:'status',title:'Status',kind:'status',className:'data-status-column'},
 {key:'actions',title:'A\u00e7\u00f5es',kind:'actions',className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
export const integrationsTableColumns=[
 {key:'integration',title:'Integra\u00e7\u00e3o',grow:1,className:'data-name-column'},
 {key:'name',title:'Nome',grow:2,className:'data-name-column'},
 {key:'status',title:'Status',kind:'status',className:'data-status-column'},
 {key:'updated_at',title:'Atualizada em',kind:'date',className:'data-date-column'},
 {key:'actions',title:'A\u00e7\u00f5es',kind:'actions',className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];

export const catalogTableColumns=[
 {key:'name',title:'Nome',grow:1.5},
 {key:'code',title:'Código',grow:1.5},
 {key:'status',title:'Status',kind:'status',className:'data-status-column'},
 {key:'updated_at',title:'Atualizado em',kind:'date',className:'data-date-column'},
 {key:'actions',title:'Ações',kind:'actions',className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];

export const rolesTableColumns=[
 {key:'name',title:'Nome',grow:1.5},
 {key:'description',title:'Descrição',grow:1.5},
 {key:'status',title:'Status',kind:'status',className:'data-status-column'},
 {key:'updated_at',title:'Atualizado em',kind:'date',className:'data-date-column'},
 {key:'actions',title:'Ações',kind:'actions',className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
