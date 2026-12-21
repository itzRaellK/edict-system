import type {CaseOptionField} from '../../../shared/cases';
import type {OptionPage} from '../data/SearchableSelect';
import {pleadingMessage} from './pleading-text';

/** Options of the form and of the filters: each page of 20 and each search is read from the database. */
async function caseOptions(field:CaseOptionField,search:string,offset:number,parent?:string):Promise<OptionPage>{
 const result=await window.edict?.cases.options({field,search,offset,...(parent?{parent}:{})});
 if(!result?.ok)throw new Error(pleadingMessage(undefined));
 return result.data;
}
export async function loadPleadingTypes(search:string,offset:number):Promise<OptionPage>{
 const result=await window.edict?.pleadings.options({search,offset});
 if(!result?.ok)throw new Error(pleadingMessage(result?.code));
 return result.data;
}
export const loadResponsibles=(search:string,offset:number)=>caseOptions('responsible',search,offset);
/** The action types of one area, found once by its name. */
export function matterTypesOf(area:string){
 let id:string|undefined;
 return async(search:string,offset:number):Promise<OptionPage>=>{
  id??=(await caseOptions('practice_area',area,0)).options.find(item=>item.label===area)?.value;
  return id?caseOptions('matter_type',search,offset,id):{options:[],nextOffset:null};
 };
}
