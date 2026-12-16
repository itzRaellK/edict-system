import type pg from 'pg';
import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';
import type {VaultSecrets} from './vault.js';

type Fetch=typeof fetch;
const settings=executionSettings.integrations.twilio;

/** Recusa da API da Twilio, com o que ela respondeu (status, código e mensagem, sem números), para falhas e audit. */
export class TwilioRefused extends ServiceError {
  constructor(code:string,readonly providerStatus:number,readonly providerCode:number|null,providerMessage:string){
    super(code,providerStatus>=500?503:502,`Twilio respondeu ${providerStatus}${providerCode?` (código ${providerCode})`:''}${providerMessage?': '+providerMessage:''}`);
  }
}
/** A mensagem da Twilio pode repetir o telefone do destino: sequências longas de dígitos saem antes de registrar. */
const scrub=(text:unknown)=>typeof text==='string'?text.replace(/\+?\d[\d\s-]{5,}\d/g,'[número]').slice(0,300):'';

interface MessageResource {sid:string;status:string;error_code:number|null;price:string|null;price_unit:string|null}
interface ListedMessage {sid:string;account_sid:string;direction:string;from:string;to:string;body:string|null;date_created:string|null}
interface UsageRecord {category:string;description:string;count:string|null;count_unit:string;usage:string|null;usage_unit:string;price:string|null;price_unit:string;start_date:string}
export interface TwilioSyncResult {balanceSaved:boolean;usageRows:number;reconciled:number}

/**
 * Cliente da Twilio do backend. Lê as credenciais do Vault a cada uso (trocar a key em Secrets vale na próxima chamada)
 * e grava nos schemas twilio/messaging só pelas funções do provedor, sem pessoa na sessão.
 */
export class Twilio {
  constructor(private readonly vault:Pick<VaultSecrets,'twilio'|'twilioAuthToken'>,private readonly database:Pick<pg.Pool,'query'>,
    private readonly publicUrl:()=>Promise<string|null>=async()=>null,private readonly fetcher:Fetch=fetch){}

  private async call<T>(path:string,init:{method?:'GET'|'POST';form?:Record<string,string>;authToken?:boolean}={}):Promise<T>{
    const credentials=await this.vault.twilio();
    const user=init.authToken?credentials.accountSid:credentials.keySid;
    const password=init.authToken?await this.vault.twilioAuthToken():credentials.keySecret;
    const url=path.startsWith('/2010-04-01/')?'https://api.twilio.com'+path:`${settings.apiUrl}/Accounts/${credentials.accountSid}${path}`;
    let response:Response;
    try{
      response=await this.fetcher(url,{method:init.method??'GET',signal:AbortSignal.timeout(settings.requestTimeoutMs),
        headers:{authorization:'Basic '+Buffer.from(`${user}:${password}`).toString('base64'),accept:'application/json',
          ...(init.form?{'content-type':'application/x-www-form-urlencoded'}:{})},
        body:init.form?new URLSearchParams(init.form):undefined});
    }catch{throw new ServiceError('twilio_unavailable',503,'Sem resposta da Twilio.');}
    const data=await response.json().catch(()=>null) as ({code?:number;message?:string}&T)|null;
    if(!response.ok){
      const code=response.status===401||response.status===403?'twilio_access_denied':response.status===404?'twilio_not_found':response.status>=500?'twilio_unavailable':'twilio_refused';
      throw new TwilioRefused(code,response.status,typeof data?.code==='number'?data.code:null,scrub(data?.message));
    }
    return data as T;
  }

  /**
   * Envia uma mensagem que a API gravou como queued. A reserva no banco (queued → sending) garante um único envio;
   * a Twilio aceita (SID gravado, os status seguintes chegam pelo webhook) ou recusa (falha com o código dela).
   * Sem resposta, a mensagem fica em sending para conferência, nunca é reenviada às cegas.
   */
  async send(messageId:string){
    // A anterior da mesma conversa ainda não foi aceita pela Twilio: espera, para o cliente receber na ordem escrita.
    const deadline=Date.now()+settings.orderWaitMs;
    let claim:{from_address:string;to_address:string;body:string;blocked:boolean}|undefined;
    for(;;){
      ({rows:[claim]}=await this.database.query('SELECT * FROM twilio.claim_outbound($1,$2)',[messageId,Date.now()>=deadline]));
      if(!claim?.blocked)break;
      await new Promise(resolve=>setTimeout(resolve,settings.orderPollMs));
    }
    if(!claim)return {sent:false};
    const form:Record<string,string>={From:claim.from_address,To:claim.to_address,Body:claim.body};
    const publicUrl=await this.publicUrl().catch(()=>null);
    if(publicUrl)form.StatusCallback=`${publicUrl}${settings.webhookPath}?message=${messageId}`;
    try{
      const message=await this.call<MessageResource>('/Messages.json',{method:'POST',form});
      await this.database.query('SELECT twilio.finish_outbound($1,$2,$3,$4)',[messageId,message.sid,message.status,message.error_code]);
      await this.followUntilSent(message);
      return {sent:true,sid:message.sid};
    }catch(error){
      if(error instanceof TwilioRefused&&error.providerStatus<500)
        await this.database.query('SELECT twilio.finish_outbound($1,NULL,NULL,$2)',[messageId,error.providerCode]);
      throw error;
    }
  }

  /**
   * Acompanha na API a mensagem aceita até a Twilio entregá-la ao WhatsApp (sent), falhar ou o prazo acabar, gravando cada
   * avanço: a próxima mensagem da conversa só sai depois disso, e a tela vê o estado mesmo sem o webhook de status.
   */
  private async followUntilSent(message:MessageResource){
    const deadline=Date.now()+settings.sentWaitMs;
    let current=message;
    while(['queued','accepted','scheduled','sending'].includes(current.status)&&Date.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,settings.sentPollMs));
      current=await this.call<MessageResource>(`/Messages/${message.sid}.json`).catch(()=>current);
    }
    if(current!==message)await this.database.query('SELECT twilio.reconcile_messages($1::jsonb)',
      [JSON.stringify([{sid:current.sid,status:current.status,errorCode:current.error_code,price:current.price,currency:current.price_unit}])]);
  }

  /**
   * Mensagens recebidas desde ontem (UTC) nos remetentes dos canais Twilio, lidas da API e gravadas pelo mesmo caminho do
   * webhook. As já gravadas são ignoradas pela chave do evento, então repetir a busca não duplica nada.
   */
  async pullInbound(at=new Date()):Promise<{imported:number}>{
    const {rows:channels}=await this.database.query<{address:string}>('SELECT address FROM twilio.backend_channels()');
    const since=new Date(at.getTime()-86400000).toISOString().slice(0,10);
    let imported=0;
    for(const {address} of channels){
      const query=new URLSearchParams({To:address,'DateSent>':since,PageSize:String(settings.inboundPageSize)});
      const page=await this.call<{messages:ListedMessage[]}>(`/Messages.json?${query}`);
      const items=page.messages.filter(message=>message.direction==='inbound')
        .map(message=>({sid:message.sid,accountSid:message.account_sid,from:message.from,to:message.to,body:message.body??'',
          // date_created (RFC 2822, em segundos): quando a Twilio recebeu a mensagem, o horário dela na conversa.
          createdAt:message.date_created&&Number.isFinite(Date.parse(message.date_created))?new Date(message.date_created).toISOString():null}));
      if(items.length)imported+=(await this.database.query<{total:number}>('SELECT twilio.import_inbound($1::jsonb) AS total',[JSON.stringify(items)])).rows[0]?.total??0;
    }
    return {imported};
  }

  /** Saldo (Auth Token), uso diário dos últimos dias e conciliação das mensagens recentes, gravados no schema twilio. */
  async sync(at=new Date()):Promise<TwilioSyncResult>{
    const balance=await this.call<{balance:string;currency:string}>('/Balance.json',{authToken:true});
    const {rows:[saved]}=await this.database.query<{saved:boolean}>('SELECT twilio.save_balance($1,$2) AS saved',[balance.balance,balance.currency]);

    const day=(offset:number)=>new Date(at.getTime()-offset*86400000).toISOString().slice(0,10);
    const records:UsageRecord[]=[];
    let next:string|null=`/Usage/Records/Daily.json?StartDate=${day(settings.usageDays-1)}&EndDate=${day(0)}&PageSize=1000`;
    while(next){
      const page:{usage_records:UsageRecord[];next_page_uri:string|null}=await this.call(next);
      records.push(...page.usage_records);next=page.next_page_uri;
    }
    const usage=records.filter(item=>/^[a-z0-9_-]{2,80}$/.test(item.category)&&(item.category==='totalprice'||Number(item.price)!==0||Number(item.count)>0))
      .map(item=>({date:item.start_date,category:item.category,description:item.description,count:item.count,countUnit:item.count_unit,
        usage:item.usage,usageUnit:item.usage_unit,price:item.price,currency:item.price_unit}));
    let usageRows=0;
    for(let index=0;index<usage.length;index+=1000)
      usageRows+=(await this.database.query<{total:number}>('SELECT twilio.save_usage($1::jsonb) AS total',[JSON.stringify(usage.slice(index,index+1000))])).rows[0]?.total??0;

    const {rows:pending}=await this.database.query<{message_sid:string}>('SELECT message_sid FROM twilio.pending_reconciliation($1)',[settings.reconcileBatch]);
    const items=[];
    for(const {message_sid} of pending){
      try{
        const message=await this.call<MessageResource>(`/Messages/${message_sid}.json`);
        items.push({sid:message.sid,status:message.status,errorCode:message.error_code,price:message.price,currency:message.price_unit});
      }catch(error){if(!(error instanceof TwilioRefused&&error.providerStatus===404))throw error;}
    }
    const reconciled=items.length?(await this.database.query<{total:number}>('SELECT twilio.reconcile_messages($1::jsonb) AS total',[JSON.stringify(items)])).rows[0]?.total??0:0;
    return {balanceSaved:saved?.saved??false,usageRows,reconciled};
  }
}
