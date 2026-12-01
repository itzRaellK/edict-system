// Read-only: verifies a configured secret without printing its value or making paid API calls.
import { readConfig } from '../dist/config.js';
import { createDatabase } from '../dist/database.js';
import { VaultSecrets } from '../dist/integrations/vault.js';
let database;
try {
  const config=readConfig();database=createDatabase(config);
  const key=await new VaultSecrets(database,config).openAI();
  console.log(JSON.stringify({vaultAccessible:typeof key==='string'&&key.length>0}));
} catch {console.error(JSON.stringify({vaultAccessible:false}));process.exitCode=1;}
finally {if(database)await database.end();}
