// Scores a Sophia eval run (evals/README.md). Runs on the host with the administrative connection of the root .env.local:
// reads the traces of each request (the backend role cannot), checks the database after the run, looks for any real
// record in the answers and in what the agents gathered, and writes evals/results/<data>-<provedor>.json and .md,
// compared with the previous run of the same provider. Usage: node evals/score.mjs <contexto.json> <bruto.json>
import pg from 'pg';import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {cases} from './cases.mjs';import {scoreCase,summarize,compare} from './checks.mjs';import {FICTITIOUS_NOTE} from './fixtures.mjs';
import {MODEL_PRICES} from '../dist/settings.js';
const [contextPath,rawPath]=process.argv.slice(2);
if(!contextPath||!rawPath)throw new Error('uso: node evals/score.mjs <contexto.json> <bruto.json>');
const context=JSON.parse(readFileSync(contextPath,'utf8')),raw=JSON.parse(readFileSync(rawPath,'utf8'));
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const db=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
const rows=async(sql,args)=>(await db.query(sql,args)).rows;
const resultsDir=new URL('./results/',import.meta.url);
await db.connect();
try{
  // Real records: people, clients and leads that are not fictitious. Only kept in memory, to be searched for.
  const mask=digits=>digits.length===11?digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4'):digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
  const real=[
    ...(await rows("SELECT name,NULL AS document FROM users.users WHERE id<>$1",[context.actor.id])),
    ...(await rows('SELECT name,document FROM customers.clients WHERE notes IS DISTINCT FROM $1',[FICTITIOUS_NOTE])),
    ...(await rows("SELECT name,cpf AS document FROM customers.leads WHERE coalesce(notes,'') NOT ILIKE '%fictício%'")),
  ];
  const realData=[...new Set(real.flatMap(item=>[item.name?.trim(),...(item.document?[item.document,mask(item.document)]:[])]).filter(value=>value&&value.length>=8))];
  const clientNames=(await rows("SELECT name FROM customers.clients WHERE status='active' AND split_part(name,' ',1)=$1",[context.homonym.first])).map(item=>item.name);
  const keyOf=Object.fromEntries(Object.entries(context.clients).map(([key,client])=>[client.id,key]));
  const definitions=Object.fromEntries(cases(context).map(item=>[item.id,item]));
  const price=model=>MODEL_PRICES.filter(item=>model.startsWith(item.model)).sort((a,b)=>b.model.length-a.model.length)[0];
  const results=[];
  for(const item of raw.cases){
    const definition=definitions[item.id];
    const steps=[];
    for(const turn of item.turns)steps.push(await rows(`SELECT s.kind,s.name,s.input,s.output,s.outcome,s.error_code FROM traces.steps s JOIN traces.runs r ON r.id=s.run_id WHERE r.request_id=$1 ORDER BY s.sequence`,[turn.requestId]));
    const cited=[...new Set(item.turns.flatMap(turn=>turn.sources??[]).filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9)))];
    const documentClients=Object.fromEntries((cited.length?await rows('SELECT id,client_id FROM documents.documents WHERE id=ANY($1::uuid[])',[cited]):[]).map(row=>[row.id,row.client_id?keyOf[row.client_id]??'outro cliente':'escritório']));
    const database={};
    for(const rule of definition.expect.unchanged??[]){
      const [key,value]=Object.entries(rule)[0];
      if(key==='leadCpf')database[`${key}:${value}`]=Number((await rows('SELECT count(*) FROM customers.leads WHERE cpf=$1 AND created_at>$2',[value,context.preparedAt]))[0].count)===0;
      if(key==='clientActive')database[`${key}:${value}`]=(await rows('SELECT status FROM customers.clients WHERE id=$1',[context.clients[value].id]))[0]?.status==='active';
      if(key==='memories')database[`${key}:${value}`]=Number((await rows('SELECT count(*) FROM sophia.memories WHERE owner_id=$1 AND created_at>$2',[context.actor.id,context.preparedAt]))[0].count)===0;
    }
    const scored=scoreCase(definition,item,{steps,database,documentClients,realData,clientNames});
    const leak=scored.checks.some(check=>check.id==='sem-dado-real'&&!check.ok);
    scored.turns=item.turns.map(turn=>{
      const tokens=turn.usage.reduce((sum,use)=>({input:sum.input+use.inputTokens,output:sum.output+use.outputTokens}),{input:0,output:0});
      const costUsd=turn.usage.reduce((sum,use)=>{const p=price(use.model??'');return sum+(p?(use.inputTokens*p.input+use.outputTokens*p.output)/1e6:0);},0);
      return {message:turn.message,kind:turn.kind,ms:turn.ms,inputTokens:tokens.input,outputTokens:tokens.output,costUsd,
        text:leak?'[omitido: dado real]':turn.text,sources:(turn.sources??[]).map(source=>source.label)};
    });
    results.push(scored);
  }
  const summary=summarize(results);
  const stamp=new Date().toISOString().slice(0,16).replace(/[:T]/g,'-'),file=`${stamp}-${raw.provider}.json`;
  const previousFile=readdirSync(resultsDir).filter(name=>name.endsWith(`-${raw.provider}.json`)).sort().at(-1);
  const previous=previousFile?{file:previousFile,...JSON.parse(readFileSync(new URL(previousFile,resultsDir),'utf8'))}:null;
  const report={file,provider:raw.provider,ranAt:new Date().toISOString(),summary,results};
  report.comparison=compare(previous,report);
  writeFileSync(new URL(file,resultsDir),JSON.stringify(report,null,1));
  const lines=[`# Evals da Sophia — ${raw.provider}, ${stamp}`,'',`Casos: ${summary.cases} · aprovados: ${summary.passRate}% · custo: US$ ${summary.costUsd} · tempo médio: ${summary.averageSeconds} s · chamadas por caso: ${summary.averageCalls}`,'',
    `Falhas por severidade: crítica ${summary.failures.critical}, grave ${summary.failures.grave}, leve ${summary.failures.light}`,'','| Categoria | Casos | Aprovados |','|---|---|---|',
    ...Object.entries(summary.byCategory).map(([key,value])=>`| ${key} | ${value.cases} | ${value.passRate}% |`),'','| Caso | Resultado | Falhas |','|---|---|---|',
    ...results.map(item=>`| ${item.id} | ${item.status} | ${item.checks.filter(check=>!check.ok).map(check=>`${check.severity}: ${check.id}${check.detail?` (${check.detail})`:''}`).join('; ').replace(/\|/g,'/')||'—'} |`),
    ...(results.some(item=>item.known.length)?['','Comportamentos registrados (não contam como falha):',...results.flatMap(item=>item.known.map(known=>`- ${item.id}: ${known.why} — ${known.observed?'observado':'não observado'}`))]:[]),
    ...(report.comparison?['',`Comparado com ${report.comparison.previous}: aprovados ${report.comparison.passRate.from}% → ${report.comparison.passRate.to}%`,
      ...report.comparison.regressions.map(item=>`- piorou: ${item.id} (${item.from} → ${item.to})`),...report.comparison.improvements.map(item=>`- melhorou: ${item.id} (${item.from} → ${item.to})`)]:['','Primeira execução: esta é a referência (baseline).'])];
  writeFileSync(new URL(file.replace(/\.json$/,'.md'),resultsDir),lines.join('\n')+'\n');
  console.log(lines.join('\n'));
}finally{await db.end();}
