// Assumes the current schema is installed. Synthetic records are rolled back and no files are uploaded.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';
import {createDatabase} from '../dist/database.js';
import {Identity} from '../dist/auth.js';
import {Workspace} from '../dist/workspace.js';
import {Conversations} from '../dist/conversations.js';
import {Trainings} from '../dist/trainings.js';
import {AgentRuntime} from '../dist/agents/runtime.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {OpenAIProvider} from '../dist/agents/provider.js';

const config=readConfig(),db=createDatabase(config);
const identity=new Identity(config,db);
const live=process.argv.includes('--live');
let client,stage='schema';
const passed=[];
try{
  const auth=(await db.query(`SELECT u.auth_user_id FROM users.users u JOIN users.roles r ON r.id=u.role_id
    WHERE u.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1`)).rows[0];
  const actor=await identity.profile(auth.auth_user_id);
  client=await db.connect();
  await client.query('BEGIN');
  stage='restricted_role';
  if((await client.query('SELECT current_user AS role')).rows[0].role!=='edict_backend'){
    await client.query('GRANT edict_backend TO postgres WITH SET TRUE');
    await client.query('SET LOCAL ROLE edict_backend');
  }
  const database={query:(sql,args)=>client.query(sql,args)};
  const conversations=new Conversations(database),workspace=new Workspace(database);
  const newRun=async(conversationId,message)=>{
    const input={conversationId,message,requestId:randomUUID()};
    await conversations.register(actor,input);
    return input;
  };
  const answer=(input,text)=>({text,model:'synthetic',inputTokens:0,outputTokens:0,
    reply:{version:1,conversationId:input.conversationId,requestId:input.requestId,kind:'reply',text,sources:[],handoff:null}});
  const prepare=input=>conversations.prepare({input,actorId:actor.id,authId:actor.authId,fingerprint:'synthetic'});
  const finish=(input,text,event)=>conversations.finish(actor,input,answer(input,text),event);
  const countMemory=async id=>(await client.query('SELECT count(*)::integer AS count FROM sophia.memories WHERE id=$1',[id])).rows[0].count;
  async function rejected(operation,pattern){
    await client.query('SAVEPOINT invalid_knowledge');
    try{await assert.rejects(operation,pattern);}finally{await client.query('ROLLBACK TO SAVEPOINT invalid_knowledge');await client.query('RELEASE SAVEPOINT invalid_knowledge');}
  }
  stage='memory';
  const chat=randomUUID(),proposalRun=await newRun(chat,'Guarde minha preferência.');
  const proposal={kind:'proposal',proposal:{id:proposalRun.requestId,operation:'personal_memory',content:'Conferir a fonte no fim.',
    preview:'Memória pessoal\nConferir a fonte no fim.',question:'Quer que eu guarde como memória pessoal?'}};
  await prepare(proposalRun);
  await rejected(()=>finish(proposalRun,'Ainda sem proposta',{kind:'confirm',id:proposalRun.requestId}),/knowledge_proposal_conflict/);
  await rejected(()=>finish(proposalRun,proposal.proposal.question,proposal),/invalid_model_response/);
  await finish(proposalRun,proposal.proposal.preview+'\n\n'+proposal.proposal.question,proposal);
  assert.equal(await countMemory(proposalRun.requestId),0);
  const persisted=await conversations.storedResult(actor,chat,proposalRun.requestId);
  assert.equal(persisted.result.knowledgeEvent,undefined);
  const another=await newRun(randomUUID(),'Pode.');await prepare(another);
  await rejected(()=>finish(another,'Confirmação inválida',{kind:'confirm',id:proposalRun.requestId}),/knowledge_proposal_conflict/);
  await finish(another,'Nenhuma proposta nesta conversa.');
  const replace=await newRun(chat,'Pode, mas como memória do escritório.');
  assert.deepEqual((await prepare(replace)).pendingKnowledge,proposal.proposal);
  const office={...proposal.proposal,id:replace.requestId,operation:'publish_office_memory',
    preview:'Memória do escritório\nConferir a fonte no fim.',question:'Quer publicar para o escritório?'};
  await finish(replace,office.preview+'\n\n'+office.question,{kind:'proposal',proposal:office});
  assert.equal(await countMemory(proposalRun.requestId),0);
  const confirm=await newRun(chat,'Pode.');
  assert.deepEqual((await prepare(confirm)).pendingKnowledge,office);
  await rejected(()=>finish(confirm,'Proposta anterior',{kind:'confirm',id:proposalRun.requestId}),/knowledge_proposal_conflict/);
  await finish(confirm,'Publiquei a memória para o escritório.',{kind:'confirm',id:replace.requestId});
  const memory=await workspace.getMemory(actor,replace.requestId,true);
  assert.equal(memory.content,office.content);assert.equal(memory.scope,'organization');
  const counts=await client.query(`SELECT count(*)::integer AS count FROM sophia.messages
    WHERE conversation_id=$1 AND response#>>'{knowledgeEvent,kind}'='proposal'`,[chat]);
  assert.equal(counts.rows[0].count,0);
  const replay=await newRun(chat,'Pode.');assert.equal((await prepare(replay)).pendingKnowledge,null);
  await rejected(()=>finish(replay,'Repetição inválida',{kind:'confirm',id:proposalRun.requestId}),/knowledge_proposal_conflict/);
  await finish(replay,'A memória já foi guardada.');
  passed.push('proposta visível, isolamento de chat, troca de alcance, confirmação única e payload privado');

  stage='published_revision';
  const trainingChat=randomUUID(),trainingId=randomUUID();
  const previous='Pedir comprovante em todos os casos.',next='Pedir comprovante apenas se houver.';
  await client.query('SELECT sophia.save_workspace($1,$2,$3,$4)',[actor.authId,actor.id,trainingChat,{}]);
  await client.query("SELECT sophia.create_training($1,$2,$3,$4,$5,'[]','[]',$6)",[actor.authId,actor.id,trainingId,'Conferência sintética',previous,trainingChat]);
  const provider=new OpenAIProvider(new VaultSecrets(db)),trainings=new Trainings(database,provider);
  const snapshot=await trainings.get(actor,trainingId),revisionRun=await newRun(trainingChat,next);
  await prepare(revisionRun);
  const revision={id:revisionRun.requestId,operation:'update_training',trainingId,previousContent:previous,content:next,
    preview:'Preparei a revisão. Ficou assim.\n'+next,question:'Posso salvar a revisão?'};
  await finish(revisionRun,revision.preview+'\n\n'+revision.question,{kind:'proposal',proposal:revision});
  assert.deepEqual(await trainings.get(actor,trainingId),snapshot);
  const apply=await newRun(trainingChat,'Manda ver.');await prepare(apply);
  await client.query('SAVEPOINT stale_training');
  const opened=await trainings.get(actor,trainingId,true);
  await trainings.edit(actor,trainingId,{content:'Mudança concorrente.',revision:opened.revision});
  await rejected(()=>finish(apply,'Apliquei a revisão.',{kind:'confirm',id:revision.id}),/knowledge_conflict/);
  await client.query('ROLLBACK TO SAVEPOINT stale_training');
  await client.query('RELEASE SAVEPOINT stale_training');
  await finish(apply,'Apliquei a revisão.',{kind:'confirm',id:revision.id});
  const saved=await trainings.get(actor,trainingId);
  assert.equal(saved.published,true);assert.equal(saved.understanding,next);
  passed.push('versão publicada preservada, conflito concorrente e revisão confirmada');

  stage='catalog_edit';
  const otherId=randomUUID();
  await trainings.create(actor,{id:otherId,name:'Treinamento sintético',content:next});
  const before=await trainings.get(actor,otherId,true);
  await rejected(()=>client.query('SELECT sophia.edit_training($1,$2,$3,$4,$5,$6)',
    [actor.authId,randomUUID(),otherId,'Identidade forjada',null,before.revision]),/access_denied/);
  await trainings.edit(actor,otherId,{name:'Treinamento editado',content:'Conferir comprovante legível, se houver.',revision:before.revision});
  await rejected(()=>trainings.edit(actor,otherId,{content:'Versão antiga',revision:before.revision}),/knowledge_conflict/);
  const catalog=await trainings.list(actor,0,'Treinamento editado','confirmed');
  assert.ok(catalog.items.some(item=>item.id===otherId));
  const reader=trainings.readTools(),found=JSON.parse((await reader.find(tool=>tool.id==='find_training').run('Treinamento editado')).text);
  assert.ok(found.items.some(item=>item.id===otherId));
  assert.match((await reader.find(tool=>tool.id==='read_training').run({id:otherId,offset:0})).text,/comprovante legível/);
  await trainings.remove(actor,otherId);
  await assert.rejects(trainings.get(actor,otherId),/training_not_found/);
  assert.equal((await trainings.get(actor,trainingId)).id,trainingId);
  const publicEdit=(await client.query("SELECT has_function_privilege('authenticated','sophia.edit_training(uuid,uuid,uuid,text,text,timestamptz)','EXECUTE') AS allowed")).rows[0].allowed;
  assert.equal(publicEdit,false);
  passed.push('cadastro, busca e leitura de treinamentos, acesso restrito e controle de concorrência');

  stage='archive_cleanup';
  const documentId=randomUUID(),processingId=randomUUID(),attachmentChat=randomUUID(),attachmentRequest=randomUUID();
  const documentPrefix='ai/materials/'+documentId+'/';
  const sourceIds=JSON.stringify([{id:documentId}]),key=documentPrefix+'original.txt',extracted=documentPrefix+'extracted.json';
  const parameters=[actor.authId,actor.id];
  await client.query('SELECT documents.save_upload($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [...parameters,documentId,'synthetic.txt','text/plain',9,'a'.repeat(64),key,'synthetic']);
  await client.query('SELECT documents.claim_processing($1,$2,$3,$4)',[...parameters,documentId,processingId]);
  await client.query("SELECT documents.finish_processing($1,$2,$3,$4,$5,'[]')",
    [...parameters,documentId,processingId,{key:extracted,coverage:'full',analysis:{},units:1,processed:1}]);
  const pendingCleanup=async()=>(await client.query('SELECT * FROM documents.claim_knowledge_cleanup(25)')).rows.find(row=>row.id===documentId);
  assert.equal(await pendingCleanup(),undefined);
  const a=randomUUID(),b=randomUUID();
  for(const id of [a,b]){
    await client.query("SELECT sophia.create_training($1,$2,$3,$4,$5,'[]',$6,NULL)",[...parameters,id,'Referência sintética',next,sourceIds]);
  }
  const attachmentInput={conversationId:attachmentChat,requestId:attachmentRequest,message:'Documento sintético.',documentIds:[documentId]};
  await client.query('SELECT sophia.register_document_run($1,$2,$3,$4,$5,$6)',[...parameters,attachmentChat,attachmentRequest,attachmentInput.message,attachmentInput.documentIds]);
  await prepare(attachmentInput);
  await finish(attachmentInput,'Documento analisado.');
  await trainings.remove(actor,a);
  assert.equal(await pendingCleanup(),undefined);
  await trainings.remove(actor,b);
  assert.equal(await pendingCleanup(),undefined);
  await client.query('SELECT sophia.delete_conversations($1,$2,$3)',[...parameters,[attachmentChat]]);
  assert.deepEqual(await pendingCleanup(),{id:documentId,original_key:key,extracted_key:extracted});
  assert.ok(await pendingCleanup());
  await client.query('SELECT documents.finish_knowledge_cleanup($1)',[documentId]);
  assert.equal(await pendingCleanup(),undefined);
  passed.push('acervo só é elegível depois da última referência e admite nova tentativa');

  if(live){
    stage='natural_language';
    const conversationId=randomUUID();
    const first=await newRun(conversationId,'Na conferência de pedidos, confira a identificação. Só peça comprovante se houver.');
    await prepare(first);await finish(first,'Entendi. Identificação e comprovante quando houver.');
    const documents={context:async()=>({facts:[],usage:[]}),tools:()=>[],sources:async()=>[],discardProcessed:async()=>{}};
    const runtime=new AgentRuntime(sophiaFlow(provider),{conversations,workspace,trainings,documents,profile:id=>identity.profile(id)},120000,provider);
    const speak=async text=>{
      const input=await newRun(conversationId,text);
      const result=await runtime.run({input,actorId:actor.id,authId:actor.authId,fingerprint:'synthetic-language-check'});
      return {input,result};
    };
    const proposed=await speak('Transforme isso em um treinamento.');
    assert.match(proposed.result.text,/^Preparei o treinamento\. Ficou assim\./);
    assert.match(proposed.result.text,/comprovante/i);
    await assert.rejects(trainings.get(actor,proposed.input.requestId),/training_not_found/);
    assert.match(proposed.result.text,/Posso salvar esse treinamento para o escritório\?$/);
    const accepted=await speak('Pode sim.');
    assert.equal(accepted.result.text,'Salvei o treinamento para o escritório.');
    const training=await trainings.get(actor,proposed.input.requestId);
    assert.ok((await trainings.list(actor,0,training.title,'confirmed')).items.some(item=>item.id===training.id));
    assert.match(training.understanding,/comprovante/i);
    passed.push('modelo real liga “isso” à mensagem anterior e uma confirmação disponibiliza o treinamento');
  }
  await client.query('ROLLBACK');
  console.log(JSON.stringify({passed,rolledBack:true,live}));
}catch(error){
  console.error(JSON.stringify({stage,code:error.code??error.name,detail:error.message}));
  process.exitCode=1;
}finally{
  if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}
  await db.end();
}
