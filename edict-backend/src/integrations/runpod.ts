import {executionSettings} from '../settings.js';
import {ServiceError} from '../errors.js';
import type {VaultSecrets} from './vault.js';

type PodStatus='PROVISIONING'|'STARTING'|'RUNNING'|'EXITED'|'ERROR'|'TERMINATED';
type Pod={id:string;status:PodStatus;stopAt:string|null;actions:string[]};
type Fetch=typeof fetch;

/** Hour, minute and weekday (0 = Sunday) of an instant in the working hours' time zone. */
function localTime(at:Date,timeZone:string){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone,hour12:false,weekday:'short',hour:'2-digit',minute:'2-digit'})
    .formatToParts(at).map(part=>[part.type,part.value]));
  return {day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.weekday),minutes:(Number(parts.hour)%24)*60+Number(parts.minute)};
}
/** Inside the working hours (weekday and time), the instant they end; otherwise null. */
export function workingHoursEnd(at:Date,hours=executionSettings.integrations.local.pod.hours):Date|null{
  const {day,minutes}=localTime(at,hours.timeZone);
  if(!hours.days.includes(day)||minutes<hours.start*60||minutes>=hours.end*60)return null;
  return new Date(at.getTime()+(hours.end*60-minutes)*60000-at.getSeconds()*1000-at.getMilliseconds());
}
/**
 * When the pod should stop on its own (RunPod's stopAt): at the end of the working hours, or after the idle time,
 * whichever comes later. RunPod stops it even if this service is down, so a forgotten pod never runs all night.
 */
export function stopTime(at:Date,settings=executionSettings.integrations.local.pod):Date{
  const idle=new Date(at.getTime()+settings.idleMinutes*60000);
  const end=workingHoursEnd(at,settings.hours);
  return end&&end>idle?end:idle;
}

/**
 * Our GPU pod on RunPod (REST API v2): started on demand or at the start of the working hours, stopped by RunPod at the
 * stopAt this class keeps pushing forward while the model is in use. The API key is the RUNPOD_API_KEY secret.
 */
export class RunPodControl{
  private starting:Promise<void>|null=null;
  private touched=0;
  constructor(
    private readonly vault:Pick<VaultSecrets,'runpod'|'local'>,
    private readonly request:Fetch=fetch,
    private readonly now=()=>new Date(),
    private readonly pause=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(resolve,ms);
      signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new ServiceError('run_timeout',504));},{once:true});
    }),
  ){}
  private get settings(){return executionSettings.integrations.local.pod;}
  private async api<T>(method:string,path:string,body?:unknown,signal?:AbortSignal):Promise<{status:number;data:T|null}>{
    const response=await this.request(this.settings.apiUrl+path,{method,signal,headers:{Authorization:'Bearer '+await this.vault.runpod(),'Content-Type':'application/json'},
      ...(body===undefined?{}:{body:JSON.stringify(body)})});
    const data=response.status===204?null:await response.json().catch(()=>null) as T|null;
    if(response.status===401||response.status===403)throw new ServiceError('integration_unavailable');
    return {status:response.status,data};
  }
  async pod(signal?:AbortSignal):Promise<Pod>{
    const {status,data}=await this.api<Pod>('GET','/pods/'+this.settings.id,undefined,signal);
    if(status!==200||!data)throw new ServiceError('provider_unavailable',502);
    return data;
  }
  /** The model answers on the pod (the pod may be RUNNING while vLLM is still loading the weights). */
  async serving(baseUrl:string,signal?:AbortSignal):Promise<boolean>{
    try{
      const response=await this.request(baseUrl+'/models',{headers:{Authorization:'Bearer '+await this.vault.local()},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});
      return response.ok;
    }catch(error){if(signal?.aborted)throw error;return false;}
  }
  /** Starts the pod with its stopAt; a pod already running only has the stopAt pushed forward. */
  async start(signal?:AbortSignal):Promise<Pod>{
    const pod=await this.pod(signal);
    const stopAt=stopTime(this.now()).toISOString();
    if(pod.status==='TERMINATED')throw new ServiceError('integration_not_configured');
    if(pod.status==='EXITED'||pod.status==='ERROR'){
      const {status,data}=await this.api<Pod>('POST','/pods/'+this.settings.id+'/action',{action:'start',stopAt},signal);
      // 409: started meanwhile by another process, or no GPU free on the machine right now.
      if(status===200&&data){console.info(JSON.stringify({event:'gpu.started',stopAt}));return data;}
      if(status!==409)throw new ServiceError('provider_unavailable',502);
      const again=await this.pod(signal);
      if(again.status==='EXITED'||again.status==='ERROR'){console.warn(JSON.stringify({event:'gpu.start_refused'}));throw new ServiceError('provider_unavailable',502);}
      return again;
    }
    await this.extend(stopAt,signal);
    return pod;
  }
  private async extend(stopAt:string,signal?:AbortSignal){
    const {status}=await this.api('PATCH','/pods/'+this.settings.id,{stopAt},signal);
    if(status!==200)console.warn(JSON.stringify({event:'gpu.extend_failed',status}));
  }
  /**
   * The model in use: pushes the automatic stop forward (at most once per minute; it is fire and forget). The pod only
   * stops after the idle time with no reading, or at the end of the working hours.
   */
  touch(){
    if(!this.settings.automatic)return;
    const at=this.now().getTime();
    if(at-this.touched<60000)return;
    this.touched=at;
    void this.pod().then(pod=>pod.status==='RUNNING'?this.extend(stopTime(this.now()).toISOString()):undefined).catch(()=>{});
  }
  /**
   * Makes sure the model answers: starts the pod when stopped and waits for vLLM to load (a few minutes). Calls at the
   * same time share one start.
   */
  async ensure(baseUrl:string,signal?:AbortSignal):Promise<void>{
    // Started by hand while the automatic control is off: a stopped pod makes the reading fail, as before.
    if(!this.settings.automatic)throw new ServiceError('provider_unavailable',502);
    // The shared start is bounded by startWaitMs, not by the signal of whoever came first.
    this.starting??=(async()=>{
      try{
        const started=performance.now();
        await this.start();
        const until=Date.now()+this.settings.startWaitMs;
        while(!(await this.serving(baseUrl))){
          if(Date.now()>until){console.warn(JSON.stringify({event:'gpu.start_timeout'}));throw new ServiceError('provider_unavailable',502);}
          await this.pause(this.settings.pollMs);
        }
        this.touched=this.now().getTime();
        console.info(JSON.stringify({event:'gpu.ready',ms:Math.round(performance.now()-started)}));
      }finally{this.starting=null;}
    })();
    if(!signal)return this.starting;
    if(signal.aborted)throw new ServiceError('run_timeout',504);
    await Promise.race([this.starting,new Promise<never>((_,reject)=>signal.addEventListener('abort',()=>reject(new ServiceError('run_timeout',504)),{once:true}))]);
  }
  /** Start of the working hours (worker schedule): the pod is ready before the first document arrives. */
  async openingHours(){
    if(!this.settings.automatic)return {started:false};
    if(!workingHoursEnd(this.now()))return {started:false};
    await this.start();
    return {started:true};
  }
}
