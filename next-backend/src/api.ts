import { readConfig } from './config.js';
import { createDatabase } from './database.js';
import { Identity } from './auth.js';
import { Audit } from './audit.js';
import { Documents } from './documents.js';
import { RunQueue } from './jobs.js';
import { createApp } from './app.js';

async function main(){
  const config=readConfig(),database=createDatabase(config);
  const identity=new Identity(config,database),audit=new Audit(database);
  const documents=new Documents(config.DOCUMENTS_DIRECTORY);
  const runs=new RunQueue(config);
  try {
    await runs.ready();
    const app=await createApp({
      authenticate:header=>identity.authenticate(header),runs,documents,
      ready:async()=>{await database.query('SELECT 1');await runs.queue.getJobCounts('wait');},
      documentUploaded:(actor,id)=>audit.event(actor,'document.uploaded',id),
    },config.WEB_ORIGINS.split(',').map(s=>s.trim()).filter(Boolean));
    app.addHook('onClose',async()=>{await runs.close();await database.end();});
    for(const signal of ['SIGTERM','SIGINT'] as const)process.once(signal,()=>{void app.close();});
    await app.listen({host:config.HOST,port:config.PORT});
  } catch {await runs.close();await database.end();throw new Error('backend_start_failed');}
}
main().catch(()=>{console.error(JSON.stringify({event:'backend.start.failed'}));process.exitCode=1;});
