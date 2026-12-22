// Stores the fictitious documents of the Sophia evals in the folders of the three fictitious clients and reads them once
// (evals/fixtures.mjs). Idempotent: a document already in the folder is kept. Runs inside the worker container, which has
// the Vault and Backblaze:  docker exec edict-backend-worker-1 node /app/evals/upload-fixtures.mjs /tmp/evals-context.json
import {readFileSync} from 'node:fs';import {Readable} from 'node:stream';
import {readConfig} from '/app/dist/config.js';import {createDatabase} from '/app/dist/database.js';
import {VaultSecrets} from '/app/dist/integrations/vault.js';import {Backblaze} from '/app/dist/integrations/backblaze.js';
import {createModelProvider} from '/app/dist/agents/model-router.js';import {RunPodControl,podSchedules} from '/app/dist/integrations/runpod.js';
import {DocumentArchive} from '/app/dist/document-processing/archive.js';import {TemporaryDocuments} from '/app/dist/document-processing/temporary.js';
import {ClientDocuments} from '/app/dist/client-documents.js';
import {folderDocuments} from './fixtures.mjs';
const context=JSON.parse(readFileSync(process.argv[2],'utf8'));
const config=readConfig(),database=createDatabase(config),vault=new VaultSecrets(database),storage=new Backblaze(vault);
const provider=createModelProvider(vault,new RunPodControl(vault,podSchedules(database)));
const archive=new DocumentArchive(database,storage,provider,new TemporaryDocuments(config.settings.documentsDirectory),new TemporaryDocuments(config.settings.documentsDirectory,'analysis'));
const folders=new ClientDocuments(database,storage,config.settings.documentsDirectory);
try{
  for(const [key,documents] of Object.entries(folderDocuments(context.clients))){
    const client=context.clients[key];
    for(const document of documents){
      const existing=(await folders.find(context.actor,client.digits,{search:document.title})).items.find(item=>item.title===document.title);
      const id=existing?.id??(await folders.upload(context.actor,client.id,{category:document.category,title:document.title,fileName:document.fileName},Readable.from([Buffer.from(document.text)]))).id;
      const {item}=await archive.clientContext(context.actor,id,AbortSignal.timeout(300000));
      console.log(`${key} ${document.title}: ${existing?'já existia':'guardado'}, leitura ${item.processing_state}`);
    }
  }
}finally{await database.end();}
