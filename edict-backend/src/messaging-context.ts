import {readContextManagerPerson} from './context-manager.js';
import {ServiceError} from './errors.js';
import type {RecordDatabase} from './record-management.js';

type ContextKind='interaction'|'demand'|'document';
interface ContextEvent {
  id:string;event:ContextKind;occurred_at:string;title:string;body:string|null;pending:string|null;author:string|null;
  demands:{id:string;matter_type:string}[];
  details:{reading?:string;kind?:string|null;points?:string[]|null;uncertainties?:string[]|null;category?:string|null;
    unit?:string;area?:string;case?:{protocol_number:string|null;lawsuit_number:string|null;situation:string|null}|null};
}
const eventLimit=60;
const processLimit=60;

export async function messagingContextIn(db:RecordDatabase,conversationId:string){
  const {rows:[contact]}=await db.query<{link:'client'|'lead'|'collaborator'|null;document:string|null;lead_id:string|null}>(`
    SELECT link,document,lead_id FROM messaging.conversations_overview WHERE id=$1`,[conversationId]);
  if(!contact)throw new ServiceError('messaging_conversation_not_found',404);

  const {link,document}=contact;
  if(!document||(link!=='client'&&link!=='lead')){
    return {link,registration:null,summary:null,events:[],processes:[]};
  }

  const {registration,records}=await readContextManagerPerson(db,document,{
    preferredLeadId:link==='lead'?contact.lead_id??undefined:undefined,
  });
  const leads=registration.leads?.items??[];
  const client=link==='client'?registration.clientes?.items.find(item=>item.status==='ativo'):undefined;
  const lead=link==='lead'?leads.find(item=>item.ref===contact.lead_id):undefined;
  const profile=client?{
    kind:'client' as const,name:client.nome,document:client.documento,status:client.status,city:client.cidade??null,
    unit:client.unidade??null,origin:client.origem??null,situation:null,matterType:null,updatedAt:client.atualizadoEm,
  }:lead?{
    kind:'lead' as const,name:lead.nome,document:lead.cpf,status:lead.status,city:lead.cidade??null,unit:lead.unidade??null,
    origin:'origem' in lead&&typeof lead.origem==='string'?lead.origem:null,situation:lead.situacao??null,
    matterType:lead.tipoDeAcao??null,updatedAt:lead.atualizadoEm,
  }:null;

  const demands=records.demands.filter(item=>item.status==='active');
  const cases=records.cases.filter(item=>item.status==='active');
  const events:ContextEvent[]=[
    ...demands.slice(-eventLimit).map(item=>({
      id:'demand:'+item.id,event:'demand' as const,occurred_at:item.created_at,title:item.matter_type.name,
      body:null,pending:null,author:item.author??null,demands:[{id:item.id,matter_type:item.matter_type.name}],
      details:{area:item.matter_type.area,case:item.case},
    })),
    ...records.interactions.slice(-eventLimit).map(item=>({
      id:'interaction:'+item.id,event:'interaction' as const,occurred_at:item.occurred_at,title:item.kind,
      body:item.report,pending:item.pending,author:item.registered_by,demands:item.demands,details:{unit:item.unit},
    })),
    ...records.documents.slice(-eventLimit).map(item=>({
      id:'document:'+item.details.ref,event:'document' as const,occurred_at:item.occurred_at,title:item.title,
      body:item.body,pending:null,author:item.author,demands:item.demands,details:item.details,
    })),
  ].sort((left,right)=>right.occurred_at.localeCompare(left.occurred_at)||left.id.localeCompare(right.id));
  const summary:Record<ContextKind|'process',number>={
    demand:demands.length,interaction:records.interactions.length,document:records.documents.length,process:cases.length,
  };
  return {link,registration:profile,summary,events,processes:cases.slice(0,processLimit).map(item=>({
    id:item.id,action:item.matter_type,stage:item.stage,activity:item.activity,situation:item.situation,
    number:item.lawsuit_number??item.protocol_number,updatedAt:item.updated_at,
  }))};
}

export type MessagingContextData=Awaited<ReturnType<typeof messagingContextIn>>;
