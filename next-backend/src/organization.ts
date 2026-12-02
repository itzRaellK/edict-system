import {z} from 'zod';
import {ServiceError} from './errors.js';
const reference=z.object({id:z.uuid(),name:z.string().min(1).max(120)}).strict();
export const OrganizationSchema=z.object({
 userId:z.uuid(),name:z.string().min(1).max(120),role:reference.extend({code:z.string()}),
 unit:reference.nullable(),sector:reference.nullable(),isSectorLeader:z.boolean(),isUnitManager:z.boolean(),
 sectorLeaders:z.array(reference),unitManagers:z.array(reference),
}).strict();
export type OrganizationContext=z.infer<typeof OrganizationSchema>;
export function parseOrganization(value:unknown,actorId:string){
 const parsed=OrganizationSchema.safeParse(value);
 if(!parsed.success||parsed.data.userId!==actorId)throw new ServiceError('organizational_context_unavailable');
 return parsed.data;
}
export function organizationFacts(context:OrganizationContext){
 return {text:JSON.stringify({name:context.name,role:context.role.name,unit:context.unit?.name??null,
  sector:context.sector?.name??null,isSectorLeader:context.isSectorLeader,isUnitManager:context.isUnitManager,
  sectorLeaders:context.sectorLeaders.map(person=>person.name),unitManagers:context.unitManagers.map(person=>person.name)}),
  sources:[{id:'organization:current_user',label:'Cadastro organizacional atual'}]};
}
