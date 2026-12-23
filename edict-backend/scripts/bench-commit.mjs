// Is the second round trip of a session opening the COMMIT of the previous read-only session, sent without waiting and
// still in the queue of the same connection? Two context reads in a row, with and without a pause. Read only. Runs in the
// worker container: node /app/bench/bench-commit.mjs /tmp/evals-context.json
import {readFileSync} from 'node:fs';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';import {contextManager} from '/app/dist/context-manager.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),actor=context.actor,pool=createDatabase(readConfig());
const median=list=>[...list].sort((a,b)=>a-b)[Math.floor(list.length/2)];
// Time of the first query (the opening) of each session.
const opening=[];const timed={connect:async()=>{const client=await pool.connect();let first=true;
  return new Proxy(client,{get(target,prop){if(prop==='query')return async(...args)=>{const s=performance.now();try{return await target.query(...args);}finally{if(first){opening.push(performance.now()-s);first=false;}}};const v=target[prop];return typeof v==='function'?v.bind(target):v;}});}};
const read=()=>contextManager(timed,actor,{person:context.clients.A.cpf,focus:null});
const rows=[];
try{
  await read();opening.length=0;
  for(let i=0;i<6;i++){const s=performance.now();await read();rows.push({modo:'em seguida',total:performance.now()-s,abertura:opening.at(-1)});}
  for(let i=0;i<6;i++){await new Promise(resolve=>setTimeout(resolve,400));const s=performance.now();await read();rows.push({modo:'com pausa de 400 ms',total:performance.now()-s,abertura:opening.at(-1)});}
}finally{await pool.end();}
for(const modo of ['em seguida','com pausa de 400 ms']){const list=rows.filter(row=>row.modo===modo);
  console.log(JSON.stringify({modo,abertura_mediana_ms:Math.round(median(list.map(row=>row.abertura))),total_mediano_ms:Math.round(median(list.map(row=>row.total)))}));}
