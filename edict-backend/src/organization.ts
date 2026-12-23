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
// The leaders here are only those of the asker's own sector, in the asker's unit: the keys and the note say so, because a
// generic name ("sectorLeaders") was read as every sector of the unit and the answer left out the other sectors (A/B, 23/12/2026).
export function organizationFacts(context:OrganizationContext){
 return {text:JSON.stringify({...professionalFacts(context),
  leadersOfMySectorInMyUnit:context.sectorLeaders.map(person=>person.name),managersOfMyUnit:context.unitManagers.map(person=>person.name),
  leadersOfMySectorInMyUnitTotal:context.sectorLeadersTotal,managersOfMyUnitTotal:context.unitManagersTotal,
  scope:'Só o setor e a unidade de quem pergunta. Líderes de outros setores, outras unidades e outras pessoas não estão aqui: consulte antes de responder.',
  sectorScopeAvailable:Boolean(context.unit&&context.sector),unitScopeAvailable:Boolean(context.unit)}),
  sources:[{id:'organization:current_user',label:'Cadastro organizacional atual'}]};
}
