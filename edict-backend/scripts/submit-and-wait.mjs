// Runs inside the worker container: submits an already registered request to the real queue and follows it to the end,
// printing the stages seen (the retrying one included) and the outcome, never the answer in full.
// Usage: node /app/scripts/submit-and-wait.mjs <contexto.json> <requestId> <conversationId> <mensagem>
import {readFileSync} from 'node:fs';
import {readConfig} from '/app/dist/config.js';import {RunQueue} from '/app/dist/jobs.js';
const [contextPath,requestId,conversationId,message]=process.argv.slice(2);
const actor=JSON.parse(readFileSync(contextPath,'utf8')).actor,config=readConfig();
const runs=new RunQueue({redisUrl:config.settings.redisUrl,...config.settings.workers});await runs.ready();
const started=Date.now(),stages=[];let view;
try{
  view=await runs.submit(actor,{requestId,conversationId,message,provider:'openai'});
  while(view.status!=='completed'&&view.status!=='failed'){
    const stage=view.progress?.stage;if(stage&&stages.at(-1)?.stage!==stage)stages.push({stage,at:Math.round((Date.now()-started)/1000),...(view.progress.extraSince?{extraSince:view.progress.extraSince}:{})});
    view=await runs.wait(actor,requestId,conversationId,view.progress?.sequence);
  }
}finally{await runs.close();}
console.log(JSON.stringify({status:view.status,kind:view.result?.reply?.kind??null,text:(view.result?.text??'').slice(0,80),seconds:Math.round((Date.now()-started)/1000),stages}));
