// Manual control of the GPU pod of our own models (docs/plans/modelo-local-em-gpu.md), with the RUNPOD_API_KEY secret.
// Never prints keys. Runs inside the worker container:
//   docker cp scripts/gpu-pod.mjs edict-backend-worker-1:/app/gpu-pod.mjs
//   docker exec edict-backend-worker-1 node /app/gpu-pod.mjs status|start|stop|ready|config
//   docker exec edict-backend-worker-1 node /app/gpu-pod.mjs set-args '<comando>' '<portas separadas por vírgula>'
import {readConfig} from '/app/dist/config.js';
import {createDatabase} from '/app/dist/database.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';
import {RunPodControl,podSchedules} from '/app/dist/integrations/runpod.js';
import {executionSettings} from '/app/dist/settings.js';

const [command='status',...rest]=process.argv.slice(2);
const config=readConfig(),database=createDatabase(config),vault=new VaultSecrets(database),pod=new RunPodControl(vault,podSchedules(database));
const settings={...executionSettings.integrations.local.pod,id:(await pod.main()).podId};
const api=async(method,path,body)=>{
  const response=await fetch(settings.apiUrl+path,{method,headers:{Authorization:'Bearer '+await vault.runpod(),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json().catch(()=>null);
  return {status:response.status,data};
};
// Pod summary without env values (they may carry keys).
const summary=data=>data&&({id:data.id,name:data.name,status:data.status,stopAt:data.stopAt,actions:data.actions,image:data.image,args:typeof data.args==='string'?data.args.replace(/(--api-key[= ])\S+/g,'$1***'):data.args,
  ports:data.ports,gpu:data.gpu,cost:data.cost,disk:data.disk,mounts:data.mounts,env:data.env&&Object.keys(data.env)});
try{
  if(command==='status'||command==='config'){const {status,data}=await api('GET','/pods/'+settings.id);console.log(status,JSON.stringify(summary(data)??data,null,2));}
  else if(command==='start')console.log(JSON.stringify(await pod.startByHand((await pod.main()).id)));
  else if(command==='stop'){const {status,data}=await api('POST','/pods/'+settings.id+'/action',{action:'stop'});console.log(status,JSON.stringify(summary(data)??data));}
  else if(command==='ready'){
    const started=performance.now();
    for(const capability of Object.keys(executionSettings.integrations.local.ports)){
      const endpoint=await pod.modelEndpoint(capability,AbortSignal.timeout(settings.startWaitMs+15000),true);
      console.log(capability,endpoint.model,endpoint.pod.name,'pronto em',Math.round((performance.now()-started)/1000),'s');
    }
  }
  else if(command==='set-args'){
    const [args,ports]=rest;
    if(!args)throw new Error('informe o comando');
    const body={args,...(ports?{ports:ports.split(',')}:{})};
    const {status,data}=await api('PATCH','/pods/'+settings.id,body);
    console.log(status,JSON.stringify(summary(data)??data,null,2));
  }
  else throw new Error('comando desconhecido: '+command);
}finally{await database.end();}
