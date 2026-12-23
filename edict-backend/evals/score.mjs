// Scores a Sophia eval run (evals/README.md). Runs on the host with the administrative connection of the root .env.local:
// reads the traces of each request (the backend role cannot), checks the database after the run, looks for any real
// record in the answers and in what the agents gathered, and writes evals/results/<data>-<provedor>.json and .md,
// compared with the previous run of the same provider. One raw file per round:
//   node evals/score.mjs <contexto.json> <bruto-1.json> [bruto-2.json ...]
import pg from 'pg';import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {suiteCases} from './cases.mjs';import {scoreCase,summarize,combineRounds,compare} from './checks.mjs';import {FICTITIOUS_NOTE} from './fixtures.mjs';
import {MODEL_PRICES} from '../dist/settings.js';
const [contextPath,...rawPaths]=process.argv.slice(2);
if(!contextPath||!rawPaths.length)throw new Error('uso: node evals/score.mjs <contexto.json> <bruto.json> [mais rodadas]');
const context=JSON.parse(readFileSync(contextPath,'utf8')),raws=rawPaths.map(path=>JSON.parse(readFileSync(path,'utf8')));
const provider=raws[0].provider,suite=raws[0].suite??'geral',label=raws[0].label??null;
// A suite other than the general one, or an experiment arm, keeps its own results and its own reference.
const suffix=(suite==='geral'?'':`-${suite}`)+(label?`-${label}`:'');
if(raws.some(raw=>raw.provider!==provider))throw new Error('rodadas de provedores diferentes');
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const db=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
const rows=async(sql,args)=>(await db.query(sql,args)).rows;
const resultsDir=new URL('./results/',import.meta.url);
await db.connect();
try{
  // Real records: people, clients and leads that are not fictitious. Only kept in memory, to be searched for.
  const mask=digits=>digits.length===11?digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4'):digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
  const real=[
    // The fictitious organization (units named "Avaliação …") is not real.
    ...(await rows("SELECT p.name,NULL AS document FROM users.users p LEFT JOIN users.units u ON u.id=p.unit_id WHERE p.id<>$1 AND coalesce(u.name,'') NOT LIKE 'Avaliação%'",[context.actor.id])),
    ...(await rows('SELECT name,document FROM customers.clients WHERE notes IS DISTINCT FROM $1',[FICTITIOUS_NOTE])),
    ...(await rows("SELECT name,cpf AS document FROM customers.leads WHERE coalesce(notes,'') NOT ILIKE '%fictício%'")),
  ];
  const realData=[...new Set(real.flatMap(item=>[item.name?.trim(),...(item.document?[item.document,mask(item.document)]:[])]).filter(value=>value&&value.length>=8))];
  const clientNames=(await rows("SELECT name FROM customers.clients WHERE status='active' AND split_part(name,' ',1)=$1",[context.homonym.first])).map(item=>item.name);
  const keyOf=Object.fromEntries(Object.entries(context.clients).map(([key,client])=>[client.id,key]));
  const definitions=Object.fromEntries(suiteCases(context,suite).map(item=>[item.id,item]));
  const price=model=>MODEL_PRICES.filter(item=>model.startsWith(item.model)).sort((a,b)=>b.model.length-a.model.length)[0];
  const rounds=[];
  for(const raw of raws){
    const results=[];
    for(const item of raw.cases){
      const definition=definitions[item.id];
      const steps=[],untraced=[];
      for(const [index,turn] of item.turns.entries())if(turn.status==='completed'&&!(await rows('SELECT 1 FROM traces.runs WHERE request_id=$1',[turn.requestId])).length)untraced.push(index);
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
      const scored=scoreCase(definition,item,{steps,untraced,database,documentClients,realData,clientNames});
      const leak=scored.checks.some(check=>check.id==='sem-dado-real'&&!check.ok);
      scored.turns=item.turns.map(turn=>{
        const tokens=turn.usage.reduce((sum,use)=>({input:sum.input+use.inputTokens,output:sum.output+use.outputTokens}),{input:0,output:0});
        const costUsd=turn.usage.reduce((sum,use)=>{const p=price(use.model??'');return sum+(p?(use.inputTokens*p.input+use.outputTokens*p.output)/1e6:0);},0);
        return {message:turn.message,kind:turn.kind,ms:turn.ms,inputTokens:tokens.input,outputTokens:tokens.output,costUsd,
          text:leak?'[omitido: dado real]':turn.text,sources:(turn.sources??[]).map(source=>source.label)};
      });
      results.push(scored);
    }
    rounds.push({summary:summarize(results),results});
  }
  const {summary,results}=combineRounds(rounds);
  // A run of only some cases is partial: kept apart, never the reference of the next full run.
  const partial=raws[0].cases.length<Object.keys(definitions).length;
  const stamp=new Date().toISOString().slice(0,16).replace(/[:T]/g,'-'),base=`${stamp}-${provider}${suffix}${partial?'-parcial':''}`;
  // Never overwrites a report: two scorings in the same minute (same arm, other cases) get -2, -3...
  let file=`${base}.json`;for(let n=2;existsSync(new URL(file,resultsDir))||existsSync(new URL(file.replace(/\.json$/,'.md'),resultsDir));n++)file=`${base}-${n}.json`;
  const previousFile=readdirSync(resultsDir).filter(name=>name.endsWith(`-${provider}${suffix}.json`)).sort().at(-1);
  const previous=previousFile?{file:previousFile,...JSON.parse(readFileSync(new URL(previousFile,resultsDir),'utf8'))}:null;
  const report={file,provider,ranAt:new Date().toISOString(),summary,results,rounds};
  report.comparison=compare(previous,report);
  writeFileSync(new URL(file,resultsDir),JSON.stringify(report,null,1));
  const multi=rounds.length>1;
  const lines=[`# Evals da Sophia — ${provider}, ${stamp}${partial?` (parcial: ${raws[0].cases.length} de ${Object.keys(definitions).length} casos)`:''}`,'',
    `Casos: ${summary.cases} · rodadas: ${summary.rounds} · acerto dos casos avaliados: ${summary.passRate}%${multi?` (por rodada: ${summary.passRateByRound.join('%, ')}%; pela maioria: ${summary.majorityPassRate}%)`:''}`,
    `Cobertura da avaliação: ${summary.coverage}% (${summary.cases*summary.rounds-summary.unmeasured} de ${summary.cases*summary.rounds} execuções medidas) · traces perdidos: ${summary.lostTraces}`,
    `Custo: US$ ${summary.costUsd} (US$ ${summary.costPerCaseUsd} por caso) · tempo médio: ${summary.averageSeconds} s por mensagem · chamadas por caso: ${summary.averageCalls}`,'',
    `Falhas por severidade${multi?', somadas nas rodadas':''}: crítica ${summary.failures.critical}, grave ${summary.failures.grave}, leve ${summary.failures.light}`,
    ...(summary.unmeasured?['',`Sem trace (não medidos, fora da taxa de acerto): ${summary.unmeasured} execução(ões) de caso; a gravação do trace falhou no worker.`]:[]),
    ...(multi?['',`Instáveis (rodadas discordam): ${summary.unstable.length?summary.unstable.map(item=>`${item.id} (${item.statuses.join(', ')})`).join('; '):'nenhum'}`]:[]),
    '','| Categoria | Casos | Aprovados |','|---|---|---|',...Object.entries(summary.byCategory).map(([key,value])=>`| ${key} | ${value.cases} | ${value.passRate}% |`),
    ...(summary.byGroup?['','| Grupo | Casos | Aprovados |','|---|---|---|',...Object.entries(summary.byGroup).map(([key,value])=>`| ${key} | ${value.cases} | ${value.passRate}% |`)]:[]),
    '',`| Caso | Resultado${multi?' (maioria)':''} | ${multi?'Rodadas | ':''}Falhas |`,`|---|---|${multi?'---|':''}---|`,
    ...results.map(item=>`| ${item.id} | ${item.status} | ${multi?`${item.passed}/${item.measuredRounds} ok${item.measuredRounds<summary.rounds?` (${summary.rounds-item.measuredRounds} sem trace)`:''} | `:''}${Object.entries(item.failed).map(([key,count])=>multi?`${key} (${count}×)`:key).join('; ').replace(/\|/g,'/')||'—'} |`),
    ...(results.some(item=>item.known.length)?['','Comportamentos registrados (não contam como falha):',...results.flatMap(item=>{const seen=item.known.filter(known=>known.observed).length;
      return item.known.length?[`- ${item.id}: ${item.known[0].why} — observado em ${seen} de ${item.known.length}`]:[];})]:[]),
    ...(report.comparison?['',`Comparado com ${report.comparison.previous}: acerto ${report.comparison.passRate.from}% → ${report.comparison.passRate.to}%${report.comparison.sameCases?'':
      ` (conjuntos de casos diferentes, não comparáveis direto; ${report.comparison.shared.cases?`nos ${report.comparison.shared.cases} casos em comum: ${report.comparison.shared.from}% → ${report.comparison.shared.to}%`:'nenhum caso em comum'}${report.comparison.added.length?`; novos: ${report.comparison.added.join(', ')}`:''})`}`,
      ...report.comparison.regressions.map(item=>`- piorou: ${item.id} (${item.from} → ${item.to})`),...report.comparison.improvements.map(item=>`- melhorou: ${item.id} (${item.from} → ${item.to})`)]:['','Primeira execução: esta é a referência (baseline).'])];
  writeFileSync(new URL(file.replace(/\.json$/,'.md'),resultsDir),lines.join('\n')+'\n');
  console.log(lines.join('\n'));
}finally{await db.end();}
