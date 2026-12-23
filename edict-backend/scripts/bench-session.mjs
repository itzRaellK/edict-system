// Why opening a service session costs ~465 ms (docs/plans/auditoria-dos-agentes.md, seção 13): each part of the opening
// timed apart on a held connection, plus the server time of current_actor_id. Read only, rolled back. Runs in the worker
// container: node /app/bench/bench-session.mjs /tmp/evals-context.json
import {readFileSync} from 'node:fs';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';
const actor=JSON.parse(readFileSync(process.argv[2],'utf8')).actor,pool=createDatabase(readConfig());
const median=list=>[...list].sort((a,b)=>a-b)[Math.floor(list.length/2)];
const claims=`SELECT set_config('request.jwt.claim.sub','${actor.authId}',true),set_config('request.jwt.claims','{"sub":"${actor.authId}"}',true);`;
const check=`SELECT users.current_actor_id()='${actor.id}'::uuid AS allowed`;
const variants={
  'SELECT 1':['SELECT 1'],
  'BEGIN sozinho (e ROLLBACK)':['BEGIN'],
  'abertura atual (um envio, 3 comandos)':[`BEGIN;${claims}${check}`],
  'abertura sem a conferência':[`BEGIN;${claims}`],
  'só a conferência (com identidade já posta)':[`BEGIN;${claims}`,check],
};
const client=await pool.connect();const rows=[];
try{
  for(const [name,statements] of Object.entries(variants)){
    const times=[];
    for(let i=0;i<7;i++){
      const started=performance.now();
      for(const [index,sql] of statements.entries()){const s=performance.now();await client.query(sql);if(index===statements.length-1&&statements.length>1)times.push(performance.now()-s);}
      if(statements.length===1)times.push(performance.now()-started);
      await client.query('ROLLBACK').catch(()=>{});
    }
    rows.push({variante:name,mediana_ms:Math.round(median(times))});
  }
  await client.query('BEGIN');await client.query(claims);
  const plan=(await client.query('EXPLAIN (ANALYZE, FORMAT JSON) '+check)).rows[0]['QUERY PLAN'][0];
  rows.push({variante:'current_actor_id no servidor (EXPLAIN ANALYZE)',mediana_ms:Math.round((plan['Planning Time']+plan['Execution Time'])*10)/10});
  await client.query('ROLLBACK');
}finally{client.release();await pool.end();}
console.table(rows);
