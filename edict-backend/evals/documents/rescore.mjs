// Recomputes the score of a real run (real.mjs) from what the scorer received in each lot, without any model call: a change of
// the scorer is measured on the answers already paid for. Lots that failed stay as failures.
//   node evals/documents/rescore.mjs evals/results/documents/etapa9-B-4.json
import {readFileSync} from 'node:fs';
import {lots as cases} from './cases.mjs';
import {catalog} from './catalog.mjs';
import {scoreLot,summarize} from './score.mjs';

const file=process.argv[2];
if(!file){console.error('Use: rescore.mjs <relatório de real.mjs>');process.exit(2);}
const report=JSON.parse(readFileSync(file,'utf8'));
const missing=report.lots.filter(lot=>!lot.scoreInput).map(lot=>lot.id);
if(missing.length){console.error(`Relatório sem as entradas do avaliador (${missing.join(', ')}): é de antes de rescore.mjs.`);process.exit(2);}
const scores=report.lots.map(lot=>scoreLot(cases.find(item=>item.id===lot.id),{...lot.scoreInput,readings:new Map(lot.scoreInput.readings),
  catalog:report.config==='B'?catalog:undefined}));
const summary=summarize(scores,{});
const failed=report.failed.map(lot=>lot.id),expected=cases.filter(item=>report.lots.some(lot=>lot.id===item.id)||failed.includes(item.id));
const total=expected.reduce((sum,lot)=>sum+lot.documents.length,0),right=scores.flatMap(score=>score.documents).filter(row=>row.group&&row.typeOk&&row.holderOk&&row.retainedOk).length;
console.log(JSON.stringify({config:report.config,precisaoComFalhas:`${right} de ${total}`,falhas:failed,summary:{precisao:summary.precisao,falhas:summary.falhas,porMetodo:summary.porMetodo},
  erros:scores.filter(score=>score.findings.length).map(score=>({id:score.id,findings:score.findings}))},null,1));
