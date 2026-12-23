// Free benchmark of the deterministic services the Sophia calls (docs/plans/auditoria-dos-agentes.md): time of each query and
// size of what it hands to the model, as the fictitious eval user, read only. Prints sizes and times, never the content.
// Usage: node scripts/bench-deterministic.mjs <contexto.json> [repeticoes]
import {readFileSync} from 'node:fs';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';
import {contextManager} from '../dist/context-manager.js';import {auditInspector} from '../dist/audit-inspector.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),repetitions=Number(process.argv[3]??5),actor=context.actor;
const database=createDatabase(readConfig()),rows=[];
const cases={
  'contexto (CPF, visão geral)':()=>contextManager(database,actor,{person:context.clients.A.cpf,focus:null}),
  'contexto (nome, com foco)':()=>contextManager(database,actor,{person:context.clients.B.name,focus:context.clients.B.cases[0].type}),
  'auditoria (resumo do mês)':()=>auditInspector(database,actor,{question:'overview',year:null,month:null,source:null,action:null,search:null,record:null,failureState:null}),
  'auditoria (movimentações de clientes)':()=>auditInspector(database,actor,{question:'events',year:null,month:null,source:'customers.clients',action:null,search:null,record:null,failureState:null}),
};
try{
  for(const [name,run] of Object.entries(cases)){
    const times=[];let size=0;
    for(let index=0;index<repetitions;index++){const started=performance.now();const result=await run();times.push(performance.now()-started);size=JSON.stringify(result).length;}
    times.sort((a,b)=>a-b);
    rows.push({consulta:name,mediana_ms:Math.round(times[Math.floor(times.length/2)]),maior_ms:Math.round(times.at(-1)),primeira_ms:Math.round(times[0]),caracteres:size,tokens_aprox:Math.round(size/4)});
  }
}finally{await database.end();}
console.table(rows);
