import type pg from 'pg';
import {readFile} from 'node:fs/promises';
import {executionSettings,localModelUrl,type LocalCapability} from '../settings.js';
import {ServiceError} from '../errors.js';
import type {VaultSecrets} from './vault.js';

type PodStatus='PROVISIONING'|'STARTING'|'RUNNING'|'EXITED'|'ERROR'|'TERMINATED';
type Pod={id:string;name?:string;status:PodStatus;stopAt:string|null;actions:string[];startedAt?:string|null;cost?:number|null;gpu?:{id?:string;count?:number}|null;dataCenterId?:string;cloud?:'SECURE'|'COMMUNITY'};
type Fetch=typeof fetch;

/** A refusal of the RunPod API, with what RunPod answered (status and its message, never the key), for the log and audit. */
export class RunPodRefused extends ServiceError {
  constructor(code:string,status:number,readonly providerStatus:number,readonly providerMessage:string){
    super(code,status,`RunPod respondeu ${providerStatus}${providerMessage?': '+providerMessage:''}`);
  }
}
/** RunPod's own message of an error answer (their JSON carries error, message or detail), cut short. */
function refusal(data:unknown):string{
  if(typeof data==='string')return data.slice(0,300);
  // The most specific text first (RunPod sends a generic title, like "Bad Request", and the reason in detail or errors).
  const body=data as {error?:unknown;message?:unknown;detail?:unknown;title?:unknown;errors?:unknown}|null;
  const parts=[body?.detail,body?.message,body?.error,body?.errors].filter(item=>item!==undefined&&item!==null&&item!=='')
    .map(item=>typeof item==='string'?item:JSON.stringify(item));
  const text=parts.length?parts.join(' · '):typeof body?.title==='string'?body.title:data?JSON.stringify(data):'';
  return text.slice(0,500);
}

/** Configuration of a pod, edited in Integrações → RunPod (runpod.pods); times in Brasília time, weekdays 1 = Monday … 7 = Sunday. */
export interface PodSchedule {id:string;podId:string;name:string;automatic:boolean;startTime:string;stopTime:string;weekdays:number[];idleMinutes:number}
export interface LocalEndpoint {pod:PodSchedule;url:string;model:string}
/** What the RunPod panel shows: read from the RunPod API when asked, never stored. */
export interface PodState {id:string;name:string;status:PodStatus;gpu:string|null;gpuCount:number|null;costPerHour:number|null;startedAt:string|null;stopAt:string|null}
interface PodInventory {pods:PodState[];nextCursor:string|null}
type GpuStock='HIGH'|'MEDIUM'|'LOW';
export interface PodOffer {gpuId:string;gpuName:string;vramGb:number;dataCenterId:string;stock:GpuStock;pricePerHour:number}
export interface PodCreation {requestId:string;gpuId:string;dataCenterId:string;maxPricePerHour:number}
const stockRank={HIGH:0,MEDIUM:1,LOW:2} as const;
const validStock=(value:unknown):value is GpuStock=>value==='HIGH'||value==='MEDIUM'||value==='LOW';
const noCapacity=(message:string)=>/not enough free gpus|no (gpu|machine)s? available|insufficient capacity|no capacity|GPU_CAPACITY/i.test(message);
export type PodSchedules=()=>Promise<PodSchedule[]>;
/** Balance and spend of the RunPod account for the panel, read from the RunPod API when asked (amounts in its currency, USD). */
export interface RunPodBilling {
  balance:number|null;billingMode:string|null;currency:'USD';
  today:number;month:number;monthGpu:number;monthDisk:number;from:string;
}

/** Active pods read without a person in the session (worker schedule, document reading), by a function restricted to edict_backend. */
export const podSchedules=(database:Pick<pg.Pool,'query'>):PodSchedules=>async()=>{
  const {rows}=await database.query<{id:string;pod_id:string;name:string;automatic:boolean;start_time:string;stop_time:string;weekdays:number[];idle_minutes:number}>('SELECT * FROM runpod.backend_pods()');
  return rows.map(row=>({id:row.id,podId:row.pod_id,name:row.name,automatic:row.automatic,startTime:row.start_time,stopTime:row.stop_time,weekdays:row.weekdays.map(Number),idleMinutes:row.idle_minutes}));
};

const minutesOf=(time:string)=>{const [hour,minute]=time.split(':').map(Number);return hour*60+minute;};
/** Minute of the day and ISO weekday (1 = Monday … 7 = Sunday) of an instant in Brasília time. */
function localTime(at:Date){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:executionSettings.integrations.local.pod.timeZone,hour12:false,weekday:'short',hour:'2-digit',minute:'2-digit'})
    .formatToParts(at).map(part=>[part.type,part.value]));
  return {day:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.weekday)+1,minutes:(Number(parts.hour)%24)*60+Number(parts.minute)};
}
/** Inside the working hours (weekday and time), the instant they end; otherwise null. */
export function workingHoursEnd(at:Date,schedule:Pick<PodSchedule,'startTime'|'stopTime'|'weekdays'>):Date|null{
  const {day,minutes}=localTime(at),start=minutesOf(schedule.startTime),end=minutesOf(schedule.stopTime);
  if(!schedule.weekdays.includes(day)||minutes<start||minutes>=end)return null;
  return new Date(at.getTime()+(end-minutes)*60000-at.getSeconds()*1000-at.getMilliseconds());
}
/**
 * Opening moment of the working hours: the few minutes before the start, so the model is loaded when the day begins. The
 * worker checks every openingStepMinutes, and the window has that same length, so exactly one check falls in it.
 */
export function openingWindow(at:Date,schedule:Pick<PodSchedule,'startTime'|'weekdays'>):boolean{
  const {day,minutes}=localTime(at),start=minutesOf(schedule.startTime),lead=executionSettings.integrations.local.pod.openingStepMinutes;
  return schedule.weekdays.includes(day)&&minutes>=start-lead&&minutes<start;
}
/**
 * When the pod should stop on its own (RunPod's stopAt): at the end of the working hours, or after the idle time,
 * whichever comes later. RunPod stops it even if this service is down, so a forgotten pod never runs all night.
 */
export function stopTime(at:Date,schedule:Pick<PodSchedule,'startTime'|'stopTime'|'weekdays'|'idleMinutes'>):Date{
  const idle=new Date(at.getTime()+schedule.idleMinutes*60000);
  const end=workingHoursEnd(at,schedule)??(openingWindow(at,schedule)?workingHoursEnd(new Date(at.getTime()+executionSettings.integrations.local.pod.openingStepMinutes*60000),schedule):null);
  return end&&end>idle?end:idle;
}

/**
 * Our GPU pod on RunPod (REST API v2). By hand, from Integrações → RunPod: started and stopped by a person, with no
 * automatic stop. With the automatic control on (same tab): started at the opening of the working hours and on demand when
 * a reading finds it stopped, and stopped by RunPod at the stopAt this class keeps pushing forward while the model is in
 * use. The configuration comes from runpod.pods; the API key is the RUNPOD_API_KEY secret.
 */
export class RunPodControl{
  private readonly creating=new Map<string,Promise<PodState>>();
  private readonly starting=new Map<string,Promise<string>>();
  private readonly touched=new Map<string,number>();
  private readonly available=new Map<LocalCapability,{endpoint:LocalEndpoint;at:number}>();
  private cached:{at:number;pods:PodSchedule[]}|null=null;
  constructor(
    private readonly vault:Pick<VaultSecrets,'runpod'|'local'>,
    private readonly schedules:PodSchedules,
    private readonly request:Fetch=fetch,
    private readonly now=()=>new Date(),
    private readonly pause=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(resolve,ms);
      signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new ServiceError('run_timeout',504));},{once:true});
    }),
  ){}
  private get settings(){return executionSettings.integrations.local.pod;}
  /** Active pods; kept for a minute, so a change in the panel reaches the reading and the schedule within that time. */
  async pods(fresh=false):Promise<PodSchedule[]>{
    const at=Date.now();
    if(fresh||!this.cached||at-this.cached.at>this.settings.configCacheMs)this.cached={at,pods:await this.schedules()};
    return this.cached.pods;
  }
  /** The pod of our own models (the first active one). */
  async main(fresh=false):Promise<PodSchedule>{
    const pod=(await this.pods(fresh))[0];
    if(!pod)throw new ServiceError('integration_not_configured');
    return pod;
  }
  private async find(id:string):Promise<PodSchedule>{
    const pod=(await this.pods(true)).find(item=>item.id===id);
    if(!pod)throw new ServiceError('pod_not_found',404);
    return pod;
  }
  private async api<T>(method:string,path:string,body?:unknown,signal?:AbortSignal,privateBody=false):Promise<{status:number;data:T|null}>{
    const response=await this.request(this.settings.apiUrl+path,{method,signal,headers:{Authorization:'Bearer '+await this.vault.runpod(),'Content-Type':'application/json'},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    const raw=response.status===204?'':await response.text().catch(()=>'');
    let data:T|null=null;try{data=raw?JSON.parse(raw) as T:null;}catch{data=raw as unknown as T;}
    if(response.status>=400&&!privateBody)console.warn(JSON.stringify({event:'gpu.api_refused',method,path:path.split('?')[0]!.replace(/\/pods\/[a-z0-9]+/,'/pods/:id'),status:response.status,message:refusal(data)}));
    if(response.status===401||response.status===403)throw new RunPodRefused('integration_unavailable',503,response.status,privateBody?'':refusal(data));
    return {status:response.status,data};
  }
  async pod(podId:string,signal?:AbortSignal):Promise<Pod>{
    const {status,data}=await this.api<Pod>('GET','/pods/'+podId,undefined,signal);
    if(status!==200||!data)throw new RunPodRefused('provider_unavailable',502,status,refusal(data));
    return data;
  }
  /** The model answers on the pod (the pod may be RUNNING while vLLM is still loading the weights). */
  private async servedModel(baseUrl:string,signal?:AbortSignal):Promise<string|null>{
    try{
      const response=await this.request(baseUrl+'/models',{headers:{Authorization:'Bearer '+await this.vault.local()},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});
      if(!response.ok)return null;
      const body=await response.json() as {data?:{id?:unknown}[]};
      const model=Array.isArray(body?.data)&&body.data.length===1?body.data[0]?.id:null;
      return typeof model==='string'&&model.trim()?model:null;
    }catch{if(signal?.aborted)throw new ServiceError('run_timeout',504);return null;}
  }
  /** Prefer a pod already serving the requested model, even when it was started manually. */
  async modelEndpoint(capability:LocalCapability,signal:AbortSignal,refresh=false):Promise<LocalEndpoint>{
    const pods=await this.pods(refresh);
    if(!pods.length)throw new ServiceError('integration_not_configured');
    if(signal.aborted)throw new ServiceError('run_timeout',504);
    const cached=this.available.get(capability);
    if(!refresh&&cached&&Date.now()-cached.at<this.settings.configCacheMs){
      const pod=pods.find(item=>item.podId===cached.endpoint.pod.podId);
      if(pod)return {...cached.endpoint,pod};
    }
    this.available.delete(capability);
    const candidates=await Promise.all(pods.map(async pod=>{
      const url=localModelUrl(capability,pod.podId);
      return {pod,url,model:await this.servedModel(url,signal)};
    }));
    if(signal.aborted)throw new ServiceError('run_timeout',504);
    const ready=candidates.find(candidate=>candidate.model);
    const selected=ready??candidates.find(candidate=>candidate.pod.automatic);
    if(!selected)throw new ServiceError('provider_unavailable',502,'Nenhum pod cadastrado anunciou um modelo para '+capability+'.');
    const model=selected.model??await this.ensure(selected.pod,capability,signal);
    const endpoint={...selected,model};
    this.available.set(capability,{endpoint,at:Date.now()});
    return endpoint;
  }
  /**
   * Starts the pod. With stopAt (automatic control), a pod already running only has the stopAt pushed forward; without it
   * (by hand), the pod stays on until someone stops it.
   */
  private async startPod(schedule:PodSchedule,stopAt:string|null,signal?:AbortSignal):Promise<Pod>{
    const pod=await this.pod(schedule.podId,signal);
    if(pod.status==='TERMINATED')throw new ServiceError('integration_not_configured');
    if(pod.status==='EXITED'||pod.status==='ERROR'){
      const {status,data}=await this.api<Pod>('POST','/pods/'+schedule.podId+'/action',{action:'start',...(stopAt?{stopAt}:{})},signal);
      // 409: started meanwhile by another process, or no GPU free on the machine right now.
      if(status===200&&data){console.info(JSON.stringify({event:'gpu.started',stopAt}));return data;}
      // No GPU free on the pod's machine: RunPod answers 400 with that reason (409 in older answers).
      if(status!==409&&!/not enough free gpus|no (gpu|machine)s? available|insufficient capacity/i.test(refusal(data)))throw new RunPodRefused('provider_unavailable',502,status,refusal(data));
      if(status!==409)throw new RunPodRefused('gpu_unavailable',409,status,refusal(data));
      const again=await this.pod(schedule.podId,signal);
      if(again.status==='EXITED'||again.status==='ERROR'){console.warn(JSON.stringify({event:'gpu.start_refused'}));throw new RunPodRefused('gpu_unavailable',409,status,refusal(data));}
      return again;
    }
    if(stopAt&&(!pod.stopAt||Date.parse(stopAt)>Date.parse(pod.stopAt)))await this.extend(schedule.podId,stopAt,signal);
    return pod;
  }
  /** Automatic start: with the stopAt of the working hours or of the idle time. */
  async start(signal?:AbortSignal):Promise<Pod>{
    const schedule=await this.main();
    return this.startPod(schedule,stopTime(this.now(),schedule).toISOString(),signal);
  }
  private async extend(podId:string,stopAt:string,signal?:AbortSignal){
    const {status}=await this.api('PATCH','/pods/'+podId,{stopAt},signal);
    if(status!==200)console.warn(JSON.stringify({event:'gpu.extend_failed',status}));
    return status===200;
  }
  /** Reserve the processing time before using any document pages. Manual shutdown limits are respected. */
  async requireDocumentWindow(signal:AbortSignal) {
    let schedule:PodSchedule;
    try{({pod:schedule}=await this.modelEndpoint('vision',signal));}
    catch(error){if(error instanceof ServiceError&&error.code==='provider_unavailable')throw new ServiceError('document_model_unavailable',503);throw error;}
    const pod=await this.pod(schedule.podId,signal);
    if(pod.status!=='RUNNING')throw new ServiceError('document_model_unavailable',503);
    if(!pod.stopAt)return;
    const deadline=this.now().getTime()+executionSettings.documents.processingTimeoutMs;
    if(Date.parse(pod.stopAt)>=deadline)return;
    if(!schedule.automatic)throw new ServiceError('gpu_window_too_short',409);
    if(!await this.extend(schedule.podId,new Date(deadline).toISOString(),signal))throw new ServiceError('document_model_unavailable',503);
  }
  private state(pod:Pod,id=pod.id,name=pod.name??pod.id):PodState{
    return {id,name,status:pod.status,gpu:pod.gpu?.id??null,gpuCount:pod.gpu?.count??null,
      costPerHour:typeof pod.cost==='number'?pod.cost:null,startedAt:pod.startedAt??null,stopAt:pod.stopAt??null};
  }
  async inventory(cursor:string|undefined,signal?:AbortSignal):Promise<PodInventory>{
    const query=new URLSearchParams({limit:'100'});
    if(cursor)query.set('cursor',cursor);
    const {status,data}=await this.api<{pods:Pod[];pagination:{hasNextPage:boolean;nextCursor:string|null}}>('GET','/pods?'+query,undefined,signal);
    if(status!==200||!Array.isArray(data?.pods))throw new RunPodRefused('provider_unavailable',502,status,refusal(data));
    return {pods:data.pods.filter(pod=>pod.cloud==='SECURE'&&pod.gpu).map(pod=>this.state(pod)),
      nextCursor:data.pagination?.hasNextPage?data.pagination.nextCursor:null};
  }
  /** Secure Cloud stock and list prices for the current document model, per data center. */
  async catalog(signal?:AbortSignal):Promise<PodOffer[]>{
    type Catalog={gpus:{id:string;name:string;memory:number;manufacturer:string;price:{secure:number};dataCenters?:{id:string;availability:string}[]}[]};
    const {status,data}=await this.api<Catalog>('GET','/catalog/gpus?include=AVAILABILITY&product=POD&cloud=SECURE&count=1',undefined,signal);
    if(status!==200||!Array.isArray(data?.gpus))throw new RunPodRefused('provider_unavailable',502,status,refusal(data));
    return data.gpus.flatMap(gpu=>{
      const rate=gpu.price?.secure;
      if(gpu.manufacturer!=='NVIDIA'||gpu.memory<this.settings.documents.minVramGb||!Number.isFinite(rate)||rate<=0)return [];
      return (gpu.dataCenters??[]).flatMap<PodOffer>(region=>validStock(region.availability)?[
        {gpuId:gpu.id,gpuName:gpu.name,vramGb:gpu.memory,dataCenterId:region.id,stock:region.availability,pricePerHour:rate},
      ]:[]);
    }).sort((a,b)=>a.pricePerHour-b.pricePerHour||stockRank[a.stock]-stockRank[b.stock]||a.dataCenterId.localeCompare(b.dataCenterId));
  }
  async createDocumentPod(selection:PodCreation,signal?:AbortSignal):Promise<PodState>{
    const name=`edict-documentos-${selection.requestId}`;
    const pending=this.creating.get(name);
    if(pending)return pending;
    const created=this.provision(name,selection,signal).finally(()=>this.creating.delete(name));
    this.creating.set(name,created);
    return created;
  }
  private async provision(name:string,selection:PodCreation,signal?:AbortSignal):Promise<PodState>{
    let cursor:string|null=null;
    do {
      const inventory=await this.inventory(cursor??undefined,signal);
      const existing=inventory.pods.find(pod=>pod.name===name&&pod.status!=='TERMINATED');
      if(existing){
        if(existing.gpu!==selection.gpuId)throw new ServiceError('invalid_request',400);
        if(existing.costPerHour!==null&&existing.costPerHour>selection.maxPricePerHour)throw new ServiceError('pod_price_changed',409);
        return existing;
      }
      if(inventory.nextCursor&&inventory.nextCursor===cursor)throw new ServiceError('provider_unavailable',502);
      cursor=inventory.nextCursor;
    }while(cursor);
    const offer=(await this.catalog(signal)).find(item=>item.gpuId===selection.gpuId&&item.dataCenterId===selection.dataCenterId);
    if(!offer)throw new ServiceError('gpu_unavailable',409);
    if(offer.pricePerHour>selection.maxPricePerHour)throw new ServiceError('pod_price_changed',409);
    const {image,volumeId,diskGb}=this.settings.documents;
    const launcher=(await readFile(new URL('../../scripts/runpod/edict-documents-qwen36.sh',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
    const {status,data}=await this.api<Pod>('POST','/pods',{
      name,image,disk:diskGb,cloud:'SECURE',gpu:{id:offer.gpuId,count:1},dataCenterIds:[offer.dataCenterId],
      entrypoint:['/bin/sh','-c'],cmd:[launcher],ports:[`${executionSettings.integrations.local.ports.vision}/http`],
      mounts:{global:[{volumeId,path:'/workspace'}]},env:{LLAMA_API_KEY:await this.vault.local()},
    },signal,true);
    if(status===201&&data?.id){
      if(typeof data.cost==='number'&&data.cost>selection.maxPricePerHour){
        const stopped=await this.api('POST',`/pods/${data.id}/action`,{action:'stop'},AbortSignal.timeout(15000)).catch(()=>null);
        if(stopped?.status!==200)throw new ServiceError('pod_price_stop_failed',502,'Confira na RunPod o pod criado com preço acima do confirmado.');
        throw new ServiceError('pod_price_changed',409);
      }
      return this.state(data);
    }
    if(noCapacity(refusal(data)))throw new RunPodRefused('gpu_unavailable',409,status,'Sem GPU livre para esta configuração.');
    throw new RunPodRefused('provider_unavailable',502,status,'A criação do pod não foi confirmada.');
  }
  /**
   * Balance and spend of the account: today and this month in Brasília time, by hourly buckets of RunPod's pod billing
   * (GPU and disk of every pod, the stopped ones included). Needs Billing → Read on the key.
   */
  async billing(signal?:AbortSignal):Promise<RunPodBilling>{
    const now=this.now(),local=new Date(now.getTime()-3*3600000);
    const day=local.toISOString().slice(0,10),monthStart=`${day.slice(0,7)}-01T00:00:00-03:00`,dayStart=`${day}T00:00:00-03:00`;
    const [balance,spend]=await Promise.all([
      this.api<{balanceAmount?:number;billingMode?:string}>('GET','/billing/balance',undefined,signal),
      this.api<{records?:{startTime:string;totalAmount?:number;gpuAmount?:number;diskAmount?:number}[]}>('GET','/billing/pods?bucketSize=hour&startTime='+encodeURIComponent(monthStart)+'&endTime='+encodeURIComponent(now.toISOString()),undefined,signal),
    ]);
    if(spend.status!==200||!spend.data)throw new RunPodRefused('provider_unavailable',502,spend.status,refusal(spend.data));
    const sum=(items:{totalAmount?:number;gpuAmount?:number;diskAmount?:number}[],key:'totalAmount'|'gpuAmount'|'diskAmount')=>items.reduce((total,item)=>total+(Number(item[key])||0),0);
    const records=spend.data.records??[],today=records.filter(item=>Date.parse(item.startTime)>=Date.parse(dayStart));
    return {balance:balance.status===200&&typeof balance.data?.balanceAmount==='number'?balance.data.balanceAmount:null,billingMode:balance.data?.billingMode??null,currency:'USD',
      today:sum(today,'totalAmount'),month:sum(records,'totalAmount'),monthGpu:sum(records,'gpuAmount'),monthDisk:sum(records,'diskAmount'),from:monthStart};
  }
  /** Current state of a pod for the panel. */
  async stateOf(id:string,signal?:AbortSignal):Promise<PodState>{
    const schedule=await this.find(id);
    const pod=await this.pod(schedule.podId,signal);
    if(pod.cloud!=='SECURE')throw new ServiceError('pod_not_found',404);
    return this.state(pod,schedule.id,schedule.name);
  }
  /** Started by hand from the panel: no automatic stop (the automatic control, when on, keeps its own stop moving). */
  async startByHand(id:string,signal?:AbortSignal):Promise<PodState>{
    const schedule=await this.find(id);
    const pod=await this.startPod(schedule,schedule.automatic?stopTime(this.now(),schedule).toISOString():null,signal);
    return this.state(pod.status==='RUNNING'||pod.status==='STARTING'?pod:await this.pod(schedule.podId,signal),schedule.id,schedule.name);
  }
  /** Stopped by hand from the panel; a pod already stopped stays as it is. */
  async stopByHand(id:string,signal?:AbortSignal):Promise<PodState>{
    const schedule=await this.find(id);
    const pod=await this.pod(schedule.podId,signal);
    if(pod.status==='EXITED'||pod.status==='TERMINATED')return this.state(pod,schedule.id,schedule.name);
    const {status,data}=await this.api<Pod>('POST','/pods/'+schedule.podId+'/action',{action:'stop'},signal);
    if(status!==200&&status!==409)throw new RunPodRefused('provider_unavailable',502,status,refusal(data));
    console.info(JSON.stringify({event:'gpu.stopped'}));
    return this.state(await this.pod(schedule.podId,signal),schedule.id,schedule.name);
  }
  /**
   * The model in use: pushes the automatic stop forward (at most once per minute; it is fire and forget). The pod only
   * stops after the idle time with no reading, or at the end of the working hours.
   */
  touch(schedule:PodSchedule){
    if(!schedule.automatic)return;
    const at=this.now().getTime();
    if(at-(this.touched.get(schedule.podId)??0)<60000)return;
    this.touched.set(schedule.podId,at);
    void this.pod(schedule.podId).then(async pod=>{
      const end=stopTime(this.now(),schedule);
      if(pod.status==='RUNNING'&&(!pod.stopAt||end.getTime()>Date.parse(pod.stopAt)))await this.extend(schedule.podId,end.toISOString());
    }).catch(()=>{});
  }
  /**
   * Makes sure the model answers: starts the pod when stopped and waits for vLLM to load (a few minutes). Calls at the
   * same time share one start.
   */
  private async ensure(schedule:PodSchedule,capability:LocalCapability,signal:AbortSignal):Promise<string>{
    const baseUrl=localModelUrl(capability,schedule.podId);
    // With the automatic control off, a stopped pod makes the reading fail; it is started in Integrações → RunPod.
    if(!schedule.automatic)throw new ServiceError('provider_unavailable',502);
    if(signal?.aborted)throw new ServiceError('run_timeout',504);
    // The shared start is bounded by startWaitMs, not by the signal of whoever came first.
    let starting=this.starting.get(baseUrl);
    if(!starting){
      starting=(async()=>{
        try{
          const started=performance.now();
          await this.startPod(schedule,stopTime(this.now(),schedule).toISOString());
          const until=Date.now()+this.settings.startWaitMs;
          let model=await this.servedModel(baseUrl);
          while(!model){
            if(Date.now()>until){console.warn(JSON.stringify({event:'gpu.start_timeout'}));throw new ServiceError('provider_unavailable',502);}
            await this.pause(this.settings.pollMs);
            model=await this.servedModel(baseUrl);
          }
          this.touched.set(schedule.podId,this.now().getTime());
          console.info(JSON.stringify({event:'gpu.ready',ms:Math.round(performance.now()-started)}));
          return model;
        }finally{this.starting.delete(baseUrl);}
      })();
      this.starting.set(baseUrl,starting);
    }
    let abort:()=>void=()=>{};
    try{
      return await Promise.race([starting,new Promise<never>((_,reject)=>{
        abort=()=>reject(new ServiceError('run_timeout',504));
        signal.addEventListener('abort',abort,{once:true});
      })]);
    }finally{signal.removeEventListener('abort',abort);}
  }
  /** Worker schedule (every openingStepMinutes): at the opening of the working hours, the pod is started with its stopAt. */
  async openingHours(){
    const schedule=await this.main(true);
    if(!schedule.automatic||!openingWindow(this.now(),schedule))return {started:false};
    await this.start();
    return {started:true};
  }
}
