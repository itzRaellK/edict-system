import {randomUUID} from 'node:crypto';
import type pg from 'pg';
import type {Actor} from './contracts.js';
import {withSession} from './record-management.js';

/**
 * The notice of a pleading asked in the chat (docs/plans/pecas-pela-sophia.md): when the agents finish or fail, the Sophia
 * writes in the conversation that asked. The text is made by code, never by a model. Pleadings do not know where a request
 * came from: only runs linked in sophia.pleading_requests get a notice, once (notified_at).
 */
export interface PleadingNotice {
  id:string;type:string;client:string;process:string;action:'creation'|'correction';
  situation:'reviewing'|'failed';pendingCount:number;
}
export interface DeliveredNotice {conversationId:string;ownerId:string;text:string;pleading:PleadingNotice}

const formatCNJ=(value:string)=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');
const failures:Record<string,string>={run_timeout:'O tempo de escrita acabou.',pleading_base_missing:'Falta o modelo base desse tipo de peça.',
  pleading_without_draft:'Não havia rascunho para corrigir.',provider_unavailable:'O modelo não respondeu.'};

/** The words of the notice: what, of whom, which process, and what to do next. */
export function noticeText(pleading:PleadingNotice,errorCode?:string|null){
  const what=`${pleading.type} de ${pleading.client} (processo ${pleading.process})`;
  if(pleading.situation==='failed')return `Não consegui ${pleading.action==='creation'?'escrever':'corrigir'} a peça: ${what}. ${failures[errorCode??'']??''} Você pode pedir de novo.`.replace(/\s+/g,' ').trim();
  const pending=pleading.pendingCount?` Há ${pleading.pendingCount} ${pleading.pendingCount===1?'ponto':'pontos'} para conferir.`:'';
  return `${pleading.action==='creation'?'Peça pronta para revisar':'Correção pronta para revisar'}: ${what}.${pending}`;
}

export class PleadingNotices {
  constructor(private readonly database:Pick<pg.Pool,'connect'>){}

  /** Writes the notice of a finished run in the conversation that asked; nothing when the run was not asked in a chat. */
  deliver(actor:Actor,generationId:string):Promise<DeliveredNotice|null>{
    return withSession(this.database,actor,async db=>{
      const {rows:[link]}=await db.query<{id:string;conversation_id:string;state:string;kind:'creation'|'correction';error_code:string|null;pleading_id:string}>(`
        SELECT r.id,r.conversation_id,g.state,g.kind,g.error_code,g.pleading_id FROM sophia.pleading_requests r JOIN pleadings.generations g ON g.id=r.generation_id
        WHERE r.generation_id=$1 AND r.notified_at IS NULL AND r.status='active' FOR UPDATE OF r`,[generationId]);
      if(!link||(link.state!=='completed'&&link.state!=='failed'))return null;
      const {rows:[conversation]}=await db.query<{owner_id:string}>(`SELECT owner_id FROM sophia.conversations WHERE id=$1 AND status='active' FOR UPDATE`,[link.conversation_id]);
      if(!conversation){await db.query('UPDATE sophia.pleading_requests SET notified_at=now() WHERE id=$1',[link.id]);return null;}
      const {rows:[found]}=await db.query<{pleading_type:string;client_name:string;lawsuit_number:string|null;protocol_number:string|null;pending_count:number}>(`
        SELECT pleading_type,client_name,lawsuit_number,protocol_number,pending_count FROM pleadings.pleadings_overview WHERE id=$1`,[link.pleading_id]);
      if(!found)return null;
      const pleading:PleadingNotice={id:link.pleading_id,type:found.pleading_type,client:found.client_name,
        process:found.lawsuit_number?formatCNJ(found.lawsuit_number):found.protocol_number??'sem número',action:link.kind,
        situation:link.state==='completed'?'reviewing':'failed',pendingCount:link.state==='completed'?found.pending_count:0};
      const text=noticeText(pleading,link.error_code),requestId=randomUUID();
      const {rows:[next]}=await db.query<{turn:number}>('SELECT coalesce(max(turn_index),0)+1 AS turn FROM sophia.messages WHERE conversation_id=$1',[link.conversation_id]);
      // A message of the Sophia on its own (no message of the person before it), with a request of its own.
      await db.query(`INSERT INTO sophia.messages(conversation_id,request_id,turn_index,role,content,response) VALUES($1,$2,$3,'assistant',$4,$5)`,
        [link.conversation_id,requestId,next!.turn,text,JSON.stringify({text,reply:{version:1,conversationId:link.conversation_id,requestId,kind:'reply',text,sources:[],handoff:null,pleading}})]);
      await db.query('UPDATE sophia.conversations SET updated_at=clock_timestamp() WHERE id=$1',[link.conversation_id]);
      await db.query('UPDATE sophia.pleading_requests SET notified_at=now() WHERE id=$1',[link.id]);
      return {conversationId:link.conversation_id,ownerId:conversation.owner_id,text,pleading};
    });
  }
}
