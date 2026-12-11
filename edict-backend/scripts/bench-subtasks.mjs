// Compares our own text model on the GPU pod with the cloud tiers on small internal subtasks (docs/plans/modelo-local-em-gpu.md).
// Inputs are fictitious (no client data), so the answers are printed for checking. Runs inside the worker container:
//   docker cp scripts/bench-subtasks.mjs edict-backend-worker-1:/app/bench-subtasks.mjs
//   docker exec edict-backend-worker-1 node /app/bench-subtasks.mjs [rodadas]
import OpenAI from 'openai';
import {z} from 'zod';
import {zodTextFormat} from 'openai/helpers/zod';
import {readConfig} from '/app/dist/config.js';
import {createDatabase} from '/app/dist/database.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';
import {createModelProvider} from '/app/dist/agents/model-router.js';
import {localModelUrl} from '/app/dist/settings.js';
import {RunPodControl,podSchedules} from '/app/dist/integrations/runpod.js';

const rounds=Number(process.argv[2]??1);
const LOCAL_TEXT='openai/gpt-oss-20b';
const tasks=[
  {id:'extracao',instructions:'Extraia os dados do comprovante. Use null quando o dado não aparecer.',
    schema:z.object({titular:z.string().nullable(),endereco:z.string().nullable(),cep:z.string().nullable(),emissao:z.string().nullable(),valor:z.string().nullable()}).strict(),
    text:'CEMIG DISTRIBUIÇÃO S.A. Conta de energia. Cliente: MARIA APARECIDA DOS SANTOS FICTÍCIA. Rua das Acácias, 120, apto 3, Bairro Jardim, Uberlândia/MG, CEP 38400-100. Emissão 03/11/2026. Vencimento 18/11/2026. Total a pagar R$ 187,45.'},
  {id:'classificacao',instructions:'Classifique o documento pelo texto transcrito.',
    schema:z.object({tipo:z.enum(['RG','CIN','CNH','CPF','Certidão de nascimento','Certidão de casamento','Comprovante de residência','Contracheque','Laudo médico','Procuração','Outro']),confianca:z.enum(['alta','media','baixa'])}).strict(),
    text:'REPÚBLICA FEDERATIVA DO BRASIL. REGISTRO CIVIL DAS PESSOAS NATURAIS. CERTIDÃO DE NASCIMENTO. Nome: JOÃO PEDRO FICTÍCIO SANTOS. Filiação: MARIA APARECIDA DOS SANTOS FICTÍCIA e CARLOS ALBERTO SANTOS FICTÍCIO. Data de nascimento: 14/02/2015.'},
  {id:'titular',instructions:'O cliente do escritório é MARIA APARECIDA DOS SANTOS FICTÍCIA. Diga de quem é o documento (o titular, nunca os pais, o emissor ou quem assina) e o parentesco do titular com o cliente.',
    schema:z.object({titular:z.string(),cliente_e_titular:z.boolean(),parentesco:z.enum(['próprio','filho(a)','cônjuge','pai/mãe','irmão(ã)','outro','desconhecido'])}).strict(),
    text:'CERTIDÃO DE NASCIMENTO. Nome: JOÃO PEDRO FICTÍCIO SANTOS. Filiação: MARIA APARECIDA DOS SANTOS FICTÍCIA e CARLOS ALBERTO SANTOS FICTÍCIO. Oficial: ANA LÚCIA REGISTRADORA FICTÍCIA.'},
  {id:'resumo',instructions:'Resuma a conversa em até 3 frases e liste as pendências concretas.',
    schema:z.object({resumo:z.string(),pendencias:z.array(z.string())}).strict(),
    text:'Pessoa: a Maria (cliente fictícia) mandou o RG e o comprovante de residência ontem. Sophia: recebi os dois, o RG está sem o verso. Pessoa: ela vai mandar o verso amanhã e também o laudo do INSS. Sophia: certo, quando chegar eu junto frente e verso. Pessoa: lembra de pedir a procuração assinada também.'},
  {id:'titulo',instructions:'Dê um título curto para o arquivo, só a primeira letra maiúscula, sem nome de pessoa e sem números pessoais.',
    schema:z.object({titulo:z.string()}).strict(),
    text:'Laudo médico pericial emitido em 22/10/2026 pelo Dr. Fictício, CRM-MG 00000, atestando incapacidade laboral parcial e permanente por lombalgia crônica.'},
];

const config=readConfig(),database=createDatabase(config),vault=new VaultSecrets(database),pod=new RunPodControl(vault,podSchedules(database)),cloud=createModelProvider(vault,pod);
const local=new OpenAI({apiKey:await vault.local(),baseURL:localModelUrl(LOCAL_TEXT,(await pod.main()).podId),maxRetries:0,timeout:120000});
async function runLocal(task){
  const format=zodTextFormat(task.schema,task.id);
  const started=performance.now();
  const response=await local.chat.completions.create({model:LOCAL_TEXT,temperature:0,max_tokens:2000,
    messages:[{role:'system',content:task.instructions},{role:'user',content:task.text}],
    response_format:{type:'json_schema',json_schema:{name:format.name,schema:format.schema,strict:true}}});
  return {ms:performance.now()-started,text:response.choices[0]?.message?.content??'',tokens:response.usage?.completion_tokens};
}
async function runCloud(task,tier){
  const started=performance.now();
  const result=await cloud.respond({model:{provider:'openai',tier},schema:task.schema,schemaName:task.id,instructions:task.instructions,input:[{role:'user',content:task.text}],signal:AbortSignal.timeout(120000)});
  return {ms:performance.now()-started,text:result.text,tokens:result.outputTokens};
}
const runners={[LOCAL_TEXT]:runLocal,'openai fast':task=>runCloud(task,'fast'),'openai balanced':task=>runCloud(task,'balanced')};
try{
  for(let round=1;round<=rounds;round++)for(const task of tasks){
    console.log(`\n== ${task.id} (rodada ${round})`);
    // The same subtask on each model at the same time.
    const results=await Promise.all(Object.entries(runners).map(async([name,run])=>{
      try{const r=await run(task);const valid=task.schema.safeParse((()=>{try{return JSON.parse(r.text);}catch{return null;}})()).success;return {name,...r,valid};}
      catch(error){return {name,ms:0,text:'falhou: '+(error?.status??'')+' '+(error?.code??error?.message??'').slice(0,120),valid:false};}
    }));
    for(const r of results)console.log(`${r.name.padEnd(22)} ${(r.ms/1000).toFixed(1).padStart(5)} s  ${r.valid?'ok ':'ERR'}  ${r.tokens??'-'} tok  ${r.text.replace(/\s+/g,' ').slice(0,300)}`);
  }
}finally{await database.end();}
