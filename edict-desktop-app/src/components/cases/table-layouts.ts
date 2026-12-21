import {caseTerms} from '../../../shared/cases';
import type {TableColumnLayout} from '../data/TableStructure';

// Shared by the lazy page placeholder and the real DataTable.
export const casesTableColumns=[
 {key:'client',title:'Cliente',grow:1.5,className:'data-name-column'},
 {key:'number',title:'Processo',grow:1.4},
 {key:'matter_type',title:'Tipo de ação',grow:1.7},
 {key:'responsible',title:'Responsável',grow:1.2},
 {key:'phase',title:caseTerms.phase,grow:1.1},
 {key:'step',title:caseTerms.step,grow:1.1},
 {key:'actions',title:'Ações',kind:'actions',actions:3,className:'data-actions-column'},
] as const satisfies readonly TableColumnLayout[];
/** The processes opened inside one client, whose name is already above the table. */
export const clientCasesTableColumns=casesTableColumns.filter(column=>column.key!=='client');
