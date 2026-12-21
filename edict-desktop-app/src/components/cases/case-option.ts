import {formatLawsuit} from '../../../shared/cases';
import {formatDocument} from '../../../shared/clients';
import type {PleadingCase} from '../../../shared/pleadings';
import type {OptionPage} from '../data/SearchableSelect';

/** The number a process is known by: CNJ, else the protocol. */
export const processNumber=(row:{lawsuitNumber:string|null;protocolNumber:string|null})=>row.lawsuitNumber?formatLawsuit(row.lawsuitNumber):row.protocolNumber??'Sem número';
export const processDetail=(item:Omit<PleadingCase,'id'>)=>[formatDocument(item.clientDocument,item.clientDocument.length===14?'company':'individual'),processNumber(item),item.matterType].join(' · ');
/** Active processes found by client name, CPF/CNPJ or number, of one area or of all; each option tells CPF/CNPJ, number and action type. */
export async function loadProcesses(search:string,offset:number,area?:string):Promise<OptionPage>{
 const result=await window.edict?.pleadings.cases({search,offset,...(area?{area}:{})});
 if(!result?.ok)throw new Error('Não consegui carregar os processos.');
 return {options:result.data.options.map(item=>({value:item.id,label:item.clientName,detail:processDetail(item)})),nextOffset:result.data.nextOffset};
}
