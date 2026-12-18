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
import {generatePleading} from '../dist/pleadings/generation.js';
import {renderPleading} from '../dist/pleadings/docx.js';
import {loasCase} from '../tests/fixtures/pleading-case.mjs';

const name=process.argv.includes('--anthropic')?'anthropic':'openai';
const folder=new URL('../../docs/pleadings/peticao-inicial/',import.meta.url),output=new URL('../../.generated/pecas/',import.meta.url);
const read=path=>readFile(new URL(path,folder),'utf8');
const database=createDatabase(readConfig());
try{
  const vault=new VaultSecrets(database),provider=new ModelRouter({openai:new OpenAIProvider(vault),anthropic:new AnthropicProvider(vault)});
  const prompts=await Promise.all(['prompt.md','previdenciario/prompt.md','previdenciario/loas-deficiente.md'].map(read)),start=performance.now();
  const result=await withModelProvider(name,()=>generatePleading(provider,prompts,loasCase,AbortSignal.timeout(9*60*1000)));
  await mkdir(output,{recursive:true});
  await writeFile(new URL(`LOAS pela IA (${name}).docx`,output),await renderPleading(await readFile(new URL('base.docx',folder)),result.content));
  await writeFile(new URL(`LOAS pela IA (${name}).json`,output),JSON.stringify(result,null,1));
  console.log(JSON.stringify({seconds:Math.round((performance.now()-start)/1000),usage:result.usage,changes:result.changes.map(({region,index,action,reason})=>({region,index,action,reason})),pending:result.pending},null,1));
}catch(error){console.error(JSON.stringify({code:error.code??error.name,detail:error.detail}));process.exitCode=1;}
finally{await database.end();}
