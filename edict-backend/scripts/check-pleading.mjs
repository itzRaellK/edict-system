// Writes the fictional LOAS case with the real provider, to read the result in Word. Nothing is saved in the database:
// the only access is the provider credential, read from the Vault.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {readConfig} from '../dist/config.js';
import {createDatabase} from '../dist/database.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {OpenAIProvider} from '../dist/agents/provider.js';
import {AnthropicProvider} from '../dist/agents/anthropic-provider.js';
import {ModelRouter} from '../dist/agents/model-router.js';
import {withModelProvider} from '../dist/settings.js';
import {chooseTrainings,generatePleading} from '../dist/pleadings/generation.js';
import {renderPleading} from '../dist/pleadings/docx.js';
import {catalog} from '../tests/fixtures/pleading-trainings.mjs';
import {loasCase} from '../tests/fixtures/pleading-case.mjs';

const name=process.argv.includes('--anthropic')?'anthropic':'openai';
const folder=new URL('../../docs/pleadings/peticao-inicial/',import.meta.url),output=new URL('../../.generated/pecas/',import.meta.url);
const database=createDatabase(readConfig());
try{
  const vault=new VaultSecrets(database),provider=new ModelRouter({openai:new OpenAIProvider(vault),anthropic:new AnthropicProvider(vault)});
  const doc=(title,text)=>({title,pages:[text]}),start=performance.now();
  if(process.argv.includes('--choose')){
    // The choice alone, in cases that look alike. Expected ids on the left of each case.
    const cases=[
      ['geral,loas',loasCase],
      ['geral,loas',{...loasCase,documents:[doc('Comunicação de cessação','BPC à pessoa com deficiência cessado em 01/09/2026 após reavaliação.'),doc('Certidão de nascimento','Nascido em 2016.')]}],
      ['recurso',{...loasCase,type:'Recurso inominado',documents:[doc('Sentença','Julgo improcedente o pedido de benefício assistencial à pessoa com deficiência.')]}],
      ['geral,pensao',{...loasCase,process:{area:'Previdenciário',tipo_de_acao:'Pensão por morte'},documents:[doc('Certidão de óbito','Óbito do cônjuge em 02/03/2026.')]}],
      ['geral',{...loasCase,process:{area:'Consumidor',tipo_de_acao:'Ação declaratória de inexistência de débito'},documents:[doc('Extrato do cadastro de inadimplentes','Inscrição por contrato não reconhecido.')]}],
      ['',{...loasCase,type:'Embargos de declaração',process:{area:'Consumidor',tipo_de_acao:'Ação revisional de contrato bancário'},documents:[doc('Sentença','Sentença omissa quanto à tarifa.')]}],
    ];
    const results=await Promise.all(cases.map(async([expected,subject])=>{
      const {trainings}=await withModelProvider(name,()=>chooseTrainings(provider,catalog,subject,AbortSignal.timeout(60000)));
      const chosen=trainings.map(item=>item.id).join(',');return {ok:chosen===expected,peca:subject.type,acao:subject.process.tipo_de_acao,expected,chosen};
    }));
    console.table(results);process.exitCode=results.every(item=>item.ok)?0:1;
  }else{
  const result=await withModelProvider(name,()=>chooseTrainings(provider,catalog,loasCase,AbortSignal.timeout(60000)).then(async({trainings})=>{
    console.log('treinamentos:',trainings.map(item=>item.title).join(' + '));return generatePleading(provider,trainings,loasCase,AbortSignal.timeout(9*60*1000));}));
  await mkdir(output,{recursive:true});
  await writeFile(new URL(`LOAS pela IA (${name}).docx`,output),await renderPleading(await readFile(new URL('base.docx',folder)),result.content));
  await writeFile(new URL(`LOAS pela IA (${name}).json`,output),JSON.stringify(result,null,1));
  console.log(JSON.stringify({seconds:Math.round((performance.now()-start)/1000),usage:result.usage,changes:result.changes.map(({region,index,action,reason})=>({region,index,action,reason})),pending:result.pending},null,1));
  }
}catch(error){console.error(JSON.stringify({code:error.code??error.name,detail:error.detail}));process.exitCode=1;}
finally{await database.end();}
