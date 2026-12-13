import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ConfigSchema, loadEnvironment, resolveConfig } from '../dist/config.js';
import { executionSettings, PROVIDER_MODELS, MODEL_PROVIDER, getSettings } from '../dist/settings.js';
import { OpenAIProvider } from '../dist/agents/provider.js';

const credentials = {
  SUPABASE_URL: 'https://fixture.supabase.co/rest/v1/',
  SUPABASE_DATABASE_CONNECTION_STRING: 'postgresql://fixture:fixture@localhost/test',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
};
const envText = values => Object.entries(values).map(([key,value])=>key+'='+value).join('\n');

test('configuration requires only the three Supabase values and ignores operational environment overrides', () => {
  assert.deepEqual(Object.keys(ConfigSchema.shape).sort(), Object.keys(credentials).sort());
  const config = resolveConfig({
    ...credentials, HOST: 'malicious-host', PORT: '9999', WORKER_CONCURRENCY: '999',
    OPENAI_MODEL: 'gpt-5.4-mini', OPENAI_SECRET_ID: 'not-a-uuid', REDIS_URL: 'redis://other',
  });
  assert.equal(config.SUPABASE_URL, 'https://fixture.supabase.co');
  assert.equal(config.settings.server.port, executionSettings.server.port);
  assert.equal(config.settings.server.host, '127.0.0.1');
  assert.equal(config.settings.workers.concurrency, executionSettings.workers.concurrency);
  assert.equal(config.settings.agents.flows.sophia, 'strong');
  assert.equal(config.settings.redisUrl, 'redis://127.0.0.1:6379');
  assert.equal('OPENAI_MODEL' in config, false);
  assert.equal('OPENAI_SECRET_ID' in config, false);
});

test('local backend env overrides root env and process credentials have the final precedence', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'edict-env-'));
  try {
    const root = join(directory, 'root.env.local'), local = join(directory, '.env.local');
    await writeFile(root, envText({...credentials, PORT:'9999'}));
    await writeFile(local, envText({SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local', OPENAI_MODEL:'ignored'}));
    const values = loadEnvironment('development', [root,local], {
      SUPABASE_PUBLISHABLE_KEY:'sb_publishable_process', WORKER_CONCURRENCY:'99',
    });
    assert.equal(values.SUPABASE_PUBLISHABLE_KEY, 'sb_publishable_process');
    assert.equal(values.SUPABASE_DATABASE_CONNECTION_STRING, credentials.SUPABASE_DATABASE_CONNECTION_STRING);
    assert.equal(values.PORT, undefined);
    assert.equal(values.OPENAI_MODEL, undefined);
    assert.equal(values.WORKER_CONCURRENCY, undefined);
    assert.equal(loadEnvironment('development',[root,local],{}).SUPABASE_PUBLISHABLE_KEY,'sb_publishable_local');
    assert.deepEqual(loadEnvironment('production',[root,local],credentials),credentials);
    assert.deepEqual(loadEnvironment('production',[root,local],{}),{});
  } finally { await rm(directory,{recursive:true,force:true}); }
});

test('development and Docker addresses come from TypeScript settings', () => {
  const local=getSettings('development'), production=getSettings('production');
  assert.equal(local.server.host,'127.0.0.1');
  assert.equal(production.server.host,'0.0.0.0');
  assert.equal(production.redisUrl,'redis://redis:6379');
  assert.match(production.documentsDirectory.replaceAll('\\','/'),/\/data\/documents\/$/);
  assert.equal(production.agents.flows.records,'balanced');
  assert.equal(production.integrations.openAISecretName,'OPENAI_KEY');
});

test('OpenAI provider serves the tiers with its approved models and obtains each credential from Vault', async () => {
  const calls=[],keys=[];
  let reads=0;
  const provider=new OpenAIProvider(
    {openAI:async()=>{reads++;return 'fixture-key-'+reads;}},
    apiKey=>{
      keys.push(apiKey);
      return {responses:{create:async payload=>{
        calls.push(payload);
        return {status:'completed',output_text:'Resposta de teste',model:payload.model,usage:{input_tokens:2,output_tokens:1}};
      }}};
    },
  );
  for(const model of ['fast','balanced','strong']) {
    const result=await provider.respond({model,instructions:'Fixture',input:[{role:'user',content:'Fixture'}],signal:new AbortController().signal});
    assert.equal(result.model,PROVIDER_MODELS.openai[model]);
    assert.equal(calls.at(-1).store,false);
    assert.equal(calls.at(-1).max_output_tokens,executionSettings.agents.maxOutputTokens);
    assert.equal(JSON.stringify(calls.at(-1)).includes('fixture-key-'),false);
  }
  assert.deepEqual(keys,['fixture-key-1','fixture-key-2','fixture-key-3']);
  await assert.rejects(provider.respond({model:'gpt-5.4-mini',instructions:'Fixture',input:[],signal:new AbortController().signal}),/model_not_configured/);
  assert.equal(reads,3);
  await provider.respond({model:'balanced',instructions:'Fixture',input:[{role:'user',content:'Fixture'}],signal:new AbortController().signal,maxOutputTokens:null});
  assert.equal(Object.hasOwn(calls.at(-1),'max_output_tokens'),false);
  assert.equal(Object.hasOwn(calls.at(-1),'reasoning'),false);
});
