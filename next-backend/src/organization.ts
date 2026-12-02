import {z} from 'zod';
import {ServiceError} from './errors.js';

export const OrganizationReferenceSchema=z.object({id:z.uuid(),name:z.string().min(1).max(120)}).strict();
export const ProfessionalSchema=z.object({
 userId:z.uuid(),name:z.string().min(1).max(120),jobPosition:OrganizationReferenceSchema.nullable(),
 unit:OrganizationReferenceSchema.nullable(),sector:OrganizationReferenceSchema.nullable(),
 isSectorLeader:z.boolean(),isUnitManager:z.boolean(),
}).strict();
export const OrganizationSchema=ProfessionalSchema.extend({
 sectorLeaders:z.array(OrganizationReferenceSchema).max(20),unitManagers:z.array(OrganizationReferenceSchema).max(20),
 sectorLeadersTotal:z.number().int().nonnegative(),unitManagersTotal:z.number().int().nonnegative(),
}).strict();
export type Professional=z.infer<typeof ProfessionalSchema>;
export type OrganizationContext=z.infer<typeof OrganizationSchema>;
export function parseOrganization(value:unknown,actorId:string){
 const parsed=OrganizationSchema.safeParse(value);
 if(!parsed.success||parsed.data.userId!==actorId)throw new ServiceError('organizational_context_unavailable');
 return parsed.data;
}
export function professionalFacts(context:Professional){
 return {name:context.name,jobPosition:context.jobPosition?.name??null,unit:context.unit?.name??null,
  sector:context.sector?.name??null,isSectorLeader:context.isSectorLeader,isUnitManager:context.isUnitManager};
}
export function organizationFacts(context:OrganizationContext){
 return {text:JSON.stringify({...professionalFacts(context),
  sectorLeaders:context.sectorLeaders.map(person=>person.name),unitManagers:context.unitManagers.map(person=>person.name),
  sectorLeadersTotal:context.sectorLeadersTotal,unitManagersTotal:context.unitManagersTotal,
  sectorScopeAvailable:Boolean(context.unit&&context.sector),unitScopeAvailable:Boolean(context.unit)}),
  sources:[{id:'organization:current_user',label:'Cadastro organizacional atual'}]};
}
