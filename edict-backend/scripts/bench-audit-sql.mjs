// Which command of the Audit Inspector takes the server time (docs/plans/auditoria-dos-agentes.md, seção 13): each read of an
// overview and of a record history, replayed with EXPLAIN ANALYZE in the same identity, rolled back. Prints the command start
// and the plan nodes that take the time, never data. Runs in the worker container.
import {readFileSync} from 'node:fs';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';import {auditInspector} from '/app/dist/audit-inspector.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),actor=context.actor,pool=createDatabase(readConfig());
const captured=[];const recorder={connect:async()=>{const client=await pool.connect();return new Proxy(client,{get(target,prop){if(prop==='query')return async(...args)=>{captured.push({text:args[0],params:args[1]});return target.query(...args);};const v=target[prop];return typeof v==='function'?v.bind(target):v;}});}};
const base={year:null,month:null,source:null,action:null,search:null,record:null,failureState:null};
const nodes=(plan,depth=0,out=[])=>{out.push({depth,node:plan['Node Type']+(plan['Relation Name']?' '+plan['Relation Name']:'')+(plan['Function Name']?' '+plan['Function Name']:'')+(plan['Index Name']?' ['+plan['Index Name']+']':''),ms:Math.round(plan['Actual Total Time']*plan['Actual Loops']),rows:plan['Actual Rows']});for(const child of plan.Plans??[])nodes(child,depth+1,out);return out;};
try{
  for(const [name,request] of [['resumo',{...base,question:'overview'}],['história',{...base,question:'record_history',record:context.clients.C.name}]]){
    captured.length=0;await auditInspector(recorder,actor,request);
    const client=await pool.connect();
    try{
      await client.query('BEGIN');await client.query(`SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)`,[actor.authId,JSON.stringify({sub:actor.authId})]);
      for(const item of captured.filter(c=>/^\s*(SELECT|WITH)/i.test(c.text??'')&&!/current_actor_id/.test(c.text))){
        const plan=(await client.query('EXPLAIN (ANALYZE, FORMAT JSON) '+item.text,item.params)).rows[0]['QUERY PLAN'][0];
        console.log(`\n== ${name}: ${Math.round(plan['Execution Time'])} ms | ${item.text.replace(/\s+/g,' ').slice(0,110)}`);
        for(const node of nodes(plan.Plan).filter(n=>n.ms>=5).slice(0,8))console.log(`${'  '.repeat(node.depth)}${node.node}: ${node.ms} ms, ${node.rows} linhas`);
      }
    }finally{await client.query('ROLLBACK').catch(()=>{});client.release();}
  }
}finally{await pool.end();}
