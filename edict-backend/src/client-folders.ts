import {z} from 'zod';
import {caseNumberMatch} from './record-contract.js';
import type {RecordDatabase} from './record-management.js';

/**
 * Where a batch goes in the client's folder, as the person asked. The agents only repeat what was asked; finding the process,
 * refusing what is ambiguous and creating a Financeiro folder happen here, the same for every agent.
 */
export const FolderTarget=z.object({
  section:z.enum(['process','financial','personal','office']).describe('process: pasta do processo. financial: Financeiro. personal: Pessoais. office: Escritório.'),
  process:z.string().trim().min(2).max(160).nullable().describe('Processo citado: número CNJ, protocolo, referência ou tipo de ação, como a pessoa disse. Null quando ela não disse qual; o sistema escolhe se o cliente tiver um só. No Financeiro, informe para usar a pasta desse processo.'),
  folder:z.string().trim().min(1).max(80).nullable().describe('Só no Financeiro: nome da pasta pedida pela pessoa, como "Custas 2026"; é criada se não existir. Null quando a pasta é a de um processo ou nenhuma.'),
}).strict();
export type FolderTarget=z.infer<typeof FolderTarget>;
export type ClientCategory='personal'|'office'|'financial'|'process';
/** The place found; `label` is how it is told to the person. */
export interface FolderPlace {category:ClientCategory;caseId?:string;folderId?:string;label:string}
export type FolderAnswer={place:FolderPlace}|{note:Record<string,unknown>};
export const categoryLabels:Record<ClientCategory,string>={personal:'Pessoais',office:'Escritório',financial:'Financeiro',process:'Processos'};

export interface Case {id:string;type:string;protocol:string|null;lawsuit:string|null;phase:string}
const fold=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const formatCNJ=(value:string)=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');
const labelOf=(item:Case)=>item.lawsuit?formatCNJ(item.lawsuit):item.protocol??item.type;
const described=(items:readonly Case[])=>items.slice(0,10).map(item=>({processo:item.id,tipoDeAcao:item.type,numero:item.lawsuit?formatCNJ(item.lawsuit):null,protocolo:item.protocol,fase:item.phase}));

/**
 * The client's process the person named (id, CNJ, protocol or action type), only among the processes of this client:
 * a process of another client is never matched. Without `asked`, the client's only process.
 */
export async function matchCase(db:RecordDatabase,clientId:string,asked:string|null):Promise<{item:Case}|{all:Case[];found:Case[]}>{
  const columns=`c.id,c.matter_type->>'name' AS type,c.protocol_number AS protocol,c.lawsuit_number AS lawsuit,c.phase->>'name' AS phase`;
  const all=(await db.query<Case>(`SELECT ${columns} FROM matters.cases_overview c WHERE c.client->>'id'=$1 AND c.status='active' ORDER BY c.updated_at DESC,c.id LIMIT 50`,[clientId])).rows;
  if(!asked)return all.length===1?{item:all[0]!}:{all,found:[]};
  const text=asked.trim();
  const byId=all.find(item=>item.id===text.toLowerCase());
  if(byId)return {item:byId};
  const numbered=/\d/.test(text)?(await db.query<{id:string}>(`SELECT c.id FROM matters.cases_overview c WHERE c.client->>'id'=$2 AND c.status='active' AND ${caseNumberMatch('c','$1::text')}`,[text,clientId])).rows:[];
  const words=fold(text).split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>2);
  const found=numbered.length?all.filter(item=>numbered.some(row=>row.id===item.id)):words.length?all.filter(item=>words.every(word=>fold(item.type).includes(word))):[];
  return found.length===1?{item:found[0]!}:{all,found};
}
export const caseLabel=(item:Case)=>labelOf(item);
export const describeCases=(items:readonly Case[])=>described(items);

async function findCase(db:RecordDatabase,clientId:string,asked:string|null):Promise<{item:Case}|{note:Record<string,unknown>}>{
  const match=await matchCase(db,clientId,asked);
  if('item' in match)return match;
  const {all,found}=match;
  if(!all.length)return {note:{salvo:false,nota:'Este cliente ainda não tem processo, então não há pasta de processo. Ofereça criar o processo pelo cadastro. Depois que a pessoa confirmar o cartão, repita este mesmo pedido: os anexos continuam nesta conversa.'}};
  if(!asked)return {note:{salvo:false,nota:'O cliente tem mais de um processo. Pergunte em qual deles guardar.',processos:described(all)}};
  return {note:{salvo:false,nota:found.length?'Há mais de um processo que corresponde ao pedido. Pergunte em qual deles guardar.':'Nenhum processo deste cliente corresponde ao que foi dito. Mostre os que existem e pergunte em qual guardar.',processos:described(found.length?found:all)}};
}

/** The folder of Financeiro with this name or of this process. It is created only when the files are about to be saved. */
async function financialFolder(db:RecordDatabase,clientId:string,by:{caseId:string}|{name:string},create:boolean):Promise<string|undefined>{
  const [column,value]='caseId' in by?['case_id=$2::uuid',by.caseId]:['lower(btrim(name))=lower($2)',by.name.replace(/\s+/g,' ').trim()];
  const find=async()=>(await db.query<{id:string}>(`SELECT id FROM documents.folders WHERE client_id=$1 AND status='active' AND ${column}`,[clientId,value])).rows[0]?.id;
  const existing=await find();
  if(existing||!create)return existing;
  const added=(await db.query<{id:string}>(`INSERT INTO documents.folders(client_id,${'caseId' in by?'case_id':'name'}) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id`,[clientId,value])).rows[0]?.id;
  // Someone else created it at the same moment.
  return added??find();
}

/** Finds the place asked, inside the session of the person. With `create`, a Financeiro folder that does not exist is made. */
export async function findPlace(db:RecordDatabase,clientId:string,target:FolderTarget,create:boolean):Promise<FolderAnswer>{
  const {section}=target;
  if(section==='personal'||section==='office')return {place:{category:section,label:categoryLabels[section]}};
  if(section==='financial'&&!target.process){
    if(!target.folder)return {place:{category:'financial',label:categoryLabels.financial}};
    return {place:{category:'financial',folderId:await financialFolder(db,clientId,{name:target.folder},create),label:`${categoryLabels.financial} · ${target.folder}`}};
  }
  const found=await findCase(db,clientId,target.process);
  if('note' in found)return found;
  if(section==='process')return {place:{category:'process',caseId:found.item.id,label:`${categoryLabels.process} · ${labelOf(found.item)}`}};
  return {place:{category:'financial',folderId:await financialFolder(db,clientId,{caseId:found.item.id},create),label:`${categoryLabels.financial} · pasta do processo ${labelOf(found.item)}`}};
}
