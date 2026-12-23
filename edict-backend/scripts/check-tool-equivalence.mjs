// H2 of docs/plans/auditoria-dos-agentes.md: the Context Administrator and the Audit Inspector called as an agent (as the
// Sophia does today, through executeAgentTask) and as a plain tool, against the real database, as the fictitious eval user,
// read only. Compares text and sources byte by byte and the time of each path. No model is called.
// Usage: node scripts/check-tool-equivalence.mjs <contexto.json> [repeticoes]
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';
import {personContextTool,contextManagerAgent} from '../dist/context-manager.js';import {auditQueryTool,auditInspectorAgent} from '../dist/audit-inspector.js';
import {executeAgentTask} from '../dist/agents/execution-contract.js';
const context=JSON.parse(readFileSync(process.argv[2],'utf8')),repetitions=Number(process.argv[3]??5),actor=context.actor;
const database=createDatabase(readConfig()),authorize=async()=>{},signal=new AbortController().signal,rows=[];
const pairs=[
  ['Administrador de Contexto (CPF)',personContextTool(database,actor,authorize),JSON.stringify({person:context.clients.A.cpf,focus:null})],
  ['Administrador de Contexto (nome, foco)',personContextTool(database,actor,authorize),JSON.stringify({person:context.clients.B.name,focus:context.clients.B.cases[0].type})],
  ['Inspetor de Auditoria (resumo)',auditQueryTool(database,actor,authorize),JSON.stringify({question:'overview',year:null,month:null,source:null,action:null,search:null,record:null,failureState:null})],
  ['Inspetor de Auditoria (história de cliente)',auditQueryTool(database,actor,authorize),JSON.stringify({question:'record_history',year:null,month:null,source:null,action:null,search:null,record:context.clients.C.name,failureState:null})],
];
const median=list=>[...list].sort((a,b)=>a-b)[Math.floor(list.length/2)];
try{
  for(const [name,tool,request] of pairs){
    const agent=name.startsWith('Administrador')?contextManagerAgent(tool):auditInspectorAgent(tool);
    const asTool=[],asAgent=[];let toolResult,agentResult;
    for(let index=0;index<repetitions;index++){
      // Alternate the order, so neither path always gets the warm connection.
      const first=index%2===0;
      for(const path of first?['tool','agent']:['agent','tool']){
        const started=performance.now();
        if(path==='tool'){toolResult=await tool.run(request);asTool.push(performance.now()-started);}
        else{agentResult=await executeAgentTask(agent,{objective:request},{signal,authorize});asAgent.push(performance.now()-started);}
      }
    }
    // The overview has live counts: compare the shape and sources; the record history and context must match exactly.
    const sameText=toolResult.text===agentResult.text,sameSources=JSON.stringify(toolResult.sources)===JSON.stringify(agentResult.sources);
    if(!name.includes('resumo'))assert.ok(sameText,name+': texto diferente');
    assert.ok(sameSources,name+': fontes diferentes');
    rows.push({consulta:name,mesmo_texto:sameText,mesmas_fontes:sameSources,ferramenta_ms:Math.round(median(asTool)),agente_ms:Math.round(median(asAgent)),
      diferenca_ms:Math.round(median(asAgent)-median(asTool)),caracteres:toolResult.text.length});
  }
}finally{await database.end();}
console.table(rows);
