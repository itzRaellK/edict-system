// Where the time of the deterministic services goes (docs/plans/auditoria-dos-agentes.md, seção 13): pool acquisition,
// network round trip, SQL execution on the server (EXPLAIN ANALYZE, replayed in a rolled-back session), authorization and
// backend processing; sequential and concurrent. Read only, as the fictitious eval user. Runs inside the worker container,
// on the same network path as production: node /app/bench/bench-latency.mjs /tmp/evals-context.json
import {readFileSync} from 'node:fs';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';
import {contextManager} from '/app/dist/context-manager.js';import {auditInspector} from '/app/dist/audit-inspector.js';
import {Identity} from '/app/dist/auth.js';import {Conversations} from '/app/dist/conversations.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),actor=context.actor,config=readConfig();
const pool=createDatabase(config);
const median=list=>{const sorted=[...list].sort((a,b)=>a-b);return sorted.length?sorted[Math.floor(sorted.length/2)]:0;};
const round=value=>Math.round(value*10)/10;
// A pool that records acquisition and every query (client-side time) of one operation.
const recorder=()=>{const events=[];const timed=(client)=>new Proxy(client,{get(target,prop){
  if(prop==='query')return async(...args)=>{const started=performance.now();try{return await target.query(...args);}finally{events.push({kind:'query',text:typeof args[0]==='string'?args[0]:args[0]?.text,params:args[1],ms:performance.now()-started});}};
  const value=target[prop];return typeof value==='function'?value.bind(target):value;}});
  return {events,pool:{connect:async()=>{const started=performance.now();const client=await pool.connect();events.push({kind:'connect',ms:performance.now()-started});return timed(client);},
    query:async(...args)=>{const started=performance.now();try{return await pool.query(...args);}finally{events.push({kind:'query',text:args[0],params:args[1],ms:performance.now()-started});}}}};};
const operations={
  'contexto (CPF)':db=>contextManager(db,actor,{person:context.clients.A.cpf,focus:null}),
  'contexto (nome, foco)':db=>contextManager(db,actor,{person:context.clients.B.name,focus:context.clients.B.cases[0].type}),
  'auditoria (resumo)':db=>auditInspector(db,actor,{question:'overview',year:null,month:null,source:null,action:null,search:null,record:null,failureState:null}),
  'auditoria (história)':db=>auditInspector(db,actor,{question:'record_history',year:null,month:null,source:null,action:null,search:null,record:context.clients.C.name,failureState:null}),
};
try{
  // 1. Network: a trivial query on a held connection.
  const held=await pool.connect();const rtt=[];for(let i=0;i<15;i++){const s=performance.now();await held.query('SELECT 1');rtt.push(performance.now()-s);}held.release();
  // 2. Acquisition: an idle connection already open vs. a new one (pool with nothing idle).
  const warm=[];for(let i=0;i<5;i++){const s=performance.now();const c=await pool.connect();warm.push(performance.now()-s);c.release();}
  const fresh=createDatabase(config);const s0=performance.now();const fc=await fresh.connect();const cold=performance.now()-s0;fc.release();await fresh.end();
  console.log(JSON.stringify({rede_ida_e_volta_ms:round(median(rtt)),conexao_ociosa_ms:round(median(warm)),conexao_nova_ms:round(cold)}));
  // 3. Authorization of the Sophia at each step: profile + still running.
  const identity=new Identity(config,pool),conversations=new Conversations(pool),auth=[];
  for(let i=0;i<5;i++){const s=performance.now();await Promise.all([identity.profile(actor.authId),conversations.running(actor,'00000000-0000-4000-8000-000000000000','00000000-0000-4000-8000-000000000000')]);auth.push(performance.now()-s);}
  console.log(JSON.stringify({autorizacao_por_etapa_da_sophia_ms:round(median(auth))}));
  // 4. Each operation broken down, 5 times (median), plus the server time of each query.
  const rows=[],serverRows=[];
  for(const [name,run] of Object.entries(operations)){
    const samples=[];let last;
    for(let i=0;i<5;i++){const rec=recorder();const s=performance.now();await run(rec.pool);const total=performance.now()-s;
      const connect=rec.events.filter(e=>e.kind==='connect').reduce((t,e)=>t+e.ms,0),queries=rec.events.filter(e=>e.kind==='query');
      // The opening of the session (BEGIN + identity + current_actor_id) is the authorization of the service.
      const opening=queries.filter(e=>/current_actor_id/.test(e.text)).reduce((t,e)=>t+e.ms,0);
      const sql=queries.reduce((t,e)=>t+e.ms,0);
      samples.push({total,connect,opening,sql,count:queries.length,app:total-connect-sql});last=rec;}
    const pick=key=>round(median(samples.map(sample=>sample[key])));
    rows.push({operacao:name,total_ms:pick('total'),obter_conexao_ms:pick('connect'),abrir_sessao_autorizacao_ms:pick('opening'),comandos_sql_ms:pick('sql'),comandos:samples[0].count,aplicacao_ms:pick('app')});
    // Server time: replay each read of the last run with EXPLAIN ANALYZE, in a session with the same identity, rolled back.
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,[actor.authId,JSON.stringify({sub:actor.authId})]);
      let server=0,client_side=0,counted=0;
      for(const event of last.events.filter(e=>e.kind==='query'&&/^\s*(SELECT|WITH)/i.test(e.text??'')&&!/;\s*\S/.test(e.text.trim().replace(/;\s*$/,'')))){
        try{const plan=(await client.query('EXPLAIN (ANALYZE, FORMAT JSON) '+event.text,event.params)).rows[0]['QUERY PLAN'][0];
          server+=plan['Planning Time']+plan['Execution Time'];client_side+=event.ms;counted++;}catch{ /* a statement that cannot be explained is left out */ }
      }
      serverRows.push({operacao:name,comandos_medidos:counted,tempo_no_cliente_ms:round(client_side),execucao_no_servidor_ms:round(server),rede_e_protocolo_ms:round(client_side-server)});
    }finally{await client.query('ROLLBACK').catch(()=>{});client.release();}
  }
  console.table(rows);console.table(serverRows);
  // 5. Sequential vs concurrent: 8 context reads one after another, and 8 at once (pool of 4 per process).
  const run=operations['contexto (CPF)'];
  const seqStart=performance.now();for(let i=0;i<8;i++)await run(pool);const sequential=performance.now()-seqStart;
  const waits=[];const counting={connect:async()=>{const s=performance.now();const c=await pool.connect();waits.push(performance.now()-s);return c;}};
  const conStart=performance.now();await Promise.all(Array.from({length:8},()=>run(counting)));const concurrent=performance.now()-conStart;
  console.log(JSON.stringify({oito_em_sequencia_ms:Math.round(sequential),por_leitura_em_sequencia_ms:Math.round(sequential/8),oito_simultaneas_ms:Math.round(concurrent),
    espera_pela_conexao_mediana_ms:round(median(waits)),espera_pela_conexao_maior_ms:round(Math.max(...waits)),tamanho_do_pool:config.settings?.database?.poolSize??'4'}));
}finally{await pool.end();}
