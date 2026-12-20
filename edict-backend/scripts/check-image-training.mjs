// Explicit image supplied by the user; pending proposal only, never publishes a training.
import {readFile,writeFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';import {Readable} from 'node:stream';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';import {Identity} from '../dist/auth.js';import {VaultSecrets} from '../dist/integrations/vault.js';import {OpenAIProvider} from '../dist/agents/provider.js';import {TemporaryDocuments} from '../dist/document-processing/temporary.js';import {DocumentArchive} from '../dist/document-processing/archive.js';import {Trainings} from '../dist/trainings.js';import {Conversations} from '../dist/conversations.js';import {AgentRuntime} from '../dist/agents/runtime.js';import {sophiaFlow} from '../dist/agents/flows.js';
const index=process.argv.indexOf('--image');if(index<0)throw new Error('image_path_required');const config=readConfig(),db=createDatabase(config),identity=new Identity(config,db),provider=new OpenAIProvider(new VaultSecrets(db)),temporary=new TemporaryDocuments(config.settings.documentsDirectory);let client,stage='read_image',temporaryKey;
try{
 const bytes=await readFile(process.argv[index+1]),base=(await db.query("SELECT u.auth_user_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0],actor=await identity.profile(base.auth_user_id);
 client=await db.connect();await client.query('BEGIN');const database={query:(sql,args)=>client.query(sql,args)};
 const blockedStore={put:async()=>{throw new Error('unexpected_backblaze_write');},get:async()=>{throw new Error('unexpected_backblaze_read');}};
 const archive=new DocumentArchive(database,blockedStore,provider,temporary),trainings=new Trainings(database,provider),conversations=new Conversations(database),documentId=randomUUID(),conversationId=randomUUID(),requestId=randomUUID();temporaryKey=actor.id+'/'+documentId+'.png';
 stage='upload_chat_image';await archive.upload(actor,{filename:'image.png',file:Readable.from([bytes])},documentId,{mode:'chat',conversationId});const input={conversationId,requestId,message:'Prepare um treinamento com base neste documento.',documentIds:[documentId]};
 await conversations.register(actor,input);stage='ocr_and_training';const runtime=new AgentRuntime(sophiaFlow(provider),{documents:archive,trainings,profile:id=>identity.profile(id),conversations},120000,provider);const response=await runtime.run({actorId:actor.id,authId:actor.authId,input,fingerprint:'user-image-training'});
 const pending=(await client.query("SELECT response#>'{knowledgeEvent,proposal}' AS proposal FROM sophia.messages WHERE conversation_id=$1 AND request_id=$2 AND role='assistant'",[conversationId,requestId])).rows[0]?.proposal;
 if(pending?.operation!=='create_training')throw new Error('unexpected_proposal');
 const detail=pending,source=await archive.sources(actor,[documentId],AbortSignal.timeout(30000));
 const originalGone=!(await temporary.keys(actor.id)).includes(temporaryKey);if(!originalGone)throw new Error('temporary_original_not_removed');
 await client.query(process.argv.includes('--keep-proposal')?'COMMIT':'ROLLBACK');
 const result={ok:true,persisted:process.argv.includes('--keep-proposal'),proposalId:requestId,conversationId,title:detail.name,understanding:detail.content,questions:detail.questions,coverage:source[0].coverage,originalDiscarded:originalGone,backblazeUsed:false,published:false};
 await writeFile(new URL('../.cache/image-training-result.json',import.meta.url),JSON.stringify({proposalId:requestId,conversationId,published:false}));console.log(JSON.stringify(result));
}catch(error){await client?.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({ok:false,stage,code:error.code??error.message}));process.exitCode=1;}
finally{if(temporaryKey)await temporary.remove(temporaryKey).catch(()=>{});client?.release();await db.end();}
