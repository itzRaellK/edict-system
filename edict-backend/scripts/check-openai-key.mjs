// Checks the OpenAI key of the Vault with ONE minimal real call (fast tier, a few tokens) and shows which organization and
// project answer for it (response headers), to reconcile the Edict's costs with the OpenAI billing. The key is never printed,
// only a fingerprint (first 8 of its sha256) to tell keys apart. Runs inside the worker container (database role edict_backend):
//   docker cp edict-backend/scripts/check-openai-key.mjs edict-backend-worker-1:/app/dist/ && docker exec -w /app edict-backend-worker-1 node /app/dist/check-openai-key.mjs
import {createHash} from 'node:crypto';
import {readConfig} from '/app/dist/config.js';
import {createDatabase} from '/app/dist/database.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';
import {PROVIDER_MODELS} from '/app/dist/settings.js';
const database=createDatabase(readConfig());
try{
  const key=await new VaultSecrets(database).openAI();
  const model=PROVIDER_MODELS.openai.fast;
  const started=performance.now();
  const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},
    body:JSON.stringify({model,input:'Responda apenas: ok',max_output_tokens:16,store:false})});
  const body=await response.json().catch(()=>({}));
  console.log(JSON.stringify({status:response.status,ms:Math.round(performance.now()-started),model,
    keyFingerprint:createHash('sha256').update(key).digest('hex').slice(0,8),
    organization:response.headers.get('openai-organization'),project:response.headers.get('openai-project'),requestId:response.headers.get('x-request-id'),
    usage:body.usage??null,error:body.error?{type:body.error.type,code:body.error.code}:null},null,1));
}finally{await database.end();}
