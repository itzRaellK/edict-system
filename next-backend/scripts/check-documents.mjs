// Synthetic database fixtures; always rolls back. Does not write to Auth or Backblaze.
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';
import {readConfig} from '../dist/config.js';import {createDatabase} from '../dist/database.js';
const db=createDatabase(readConfig());let client,checks=0,stage='schema';const check=(actual,expected)=>{assert.deepEqual(actual,expected);checks++;};
export async function install(client){
 for(const name of ['01_documents_tables.sql','02_documents_views.sql','03_documents_functions.sql','04_documents_triggers.sql','05_documents_rls.sql','06_documents_grants.sql','07_documents_reference_data.sql'])await client.query(await readFile(new URL('../../docs/database/supabase/documents/'+name,import.meta.url),'utf8'));
 await client.query("ALTER TABLE nav.messages DROP CONSTRAINT messages_content_check; ALTER TABLE nav.messages ADD CONSTRAINT messages_content_check CHECK(length(content)<=12000 AND (role='user' OR btrim(content)<>''))");
 const sql=await readFile(new URL('../../docs/database/supabase/nav/03_nav_functions.sql',import.meta.url),'utf8');
 const start=sql.indexOf('CREATE FUNCTION nav.prepare_run('),end=sql.indexOf('CREATE FUNCTION nav.finish_run(',start);
 await client.query(sql.slice(start,end).replace('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));
 await client.query(sql.slice(sql.indexOf('CREATE FUNCTION nav.register_document_run(')));
 await client.query('REVOKE ALL ON FUNCTION nav.register_document_run(uuid,uuid,uuid,uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION nav.register_document_run(uuid,uuid,uuid,uuid,text,uuid[]) TO next_backend');
}
try{
 client=await db.connect();await client.query('BEGIN');
 if(process.argv.includes('--install'))await install(client);
 stage='fixtures';const base=(await client.query("SELECT u.* FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE r.code='admin' AND u.status='active' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(base);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[base.auth_user_id]);
 const fixtures=[];for(const name of ['Document synthetic owner','Document synthetic colleague']){const id=(await client.query('INSERT INTO users.users(name,unit_id,sector_id,role_id) VALUES($1,$2,$3,$4) RETURNING id',[name,base.unit_id,base.sector_id,base.role_id])).rows[0].id;fixtures.push({id,authId:randomUUID(),name,role:'synthetic',isAdmin:false,permissions:['nav.run']});}
 let definition=(await client.query("SELECT pg_get_functiondef('users.resolve_nav_actor(uuid,uuid)'::regprocedure) AS definition")).rows[0].definition;
 definition=definition.replace(/BEGIN/u,'BEGIN\n'+fixtures.map(actor=>`IF p_auth_id='${actor.authId}'::uuid THEN IF p_actor_id IS NOT NULL AND p_actor_id<>'${actor.id}'::uuid THEN RAISE EXCEPTION 'access_denied' USING ERRCODE='42501'; END IF; RETURN '${JSON.stringify(actor)}'::jsonb; END IF;`).join('\n'));await client.query(definition);
 let current=(await client.query("SELECT pg_get_functiondef('users.current_actor_id()'::regprocedure) AS definition")).rows[0].definition;
 // The existing metadata resolver is SQL, so wrap only these synthetic JWT subjects transaction-locally.
 await client.query(`CREATE OR REPLACE FUNCTION users.current_actor_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $test$ SELECT coalesce((SELECT id FROM users.users WHERE auth_user_id=auth.uid()), CASE current_setting('request.jwt.claim.sub',true) ${fixtures.map(actor=>`WHEN '${actor.authId}' THEN '${actor.id}'::uuid`).join(' ')} END) $test$`);
 await client.query('GRANT next_backend TO postgres WITH INHERIT FALSE');await client.query('SET LOCAL ROLE next_backend');
 const call=async(sql,args=[])=>{await client.query('SAVEPOINT document_case');try{const result=await client.query(sql,args);await client.query('RELEASE SAVEPOINT document_case');return result;}catch(error){await client.query('ROLLBACK TO SAVEPOINT document_case');throw error;}};
 const [owner,colleague]=fixtures,doc=randomUUID(),version=randomUUID(),key=`ai/materials/${doc}/versions/${version}/original.txt`,hash='a'.repeat(64);
 const upload=[owner.authId,owner.id,doc,version,'Documento sintético.txt','text/plain',40,hash,key,'synthetic-file-id'];
 stage='upload';await call('SELECT documents.save_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',upload);checks++;
 await call('SELECT documents.save_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',upload);checks++;
 await assert.rejects(call('SELECT documents.save_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[colleague.authId,colleague.id,...upload.slice(2)]),/document_not_found/);checks++;
 await assert.rejects(call('SELECT documents.save_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[...upload.slice(0,7),'b'.repeat(64),...upload.slice(8)]),/document_conflict/);checks++;
 const request=randomUUID(),conversation=randomUUID();
 stage='register';await call('SELECT nav.register_document_run($1,$2,$3,$4,$5,$6)',[owner.authId,owner.id,conversation,request,'',[version]]);check((await call('SELECT content FROM nav.messages WHERE request_id=$1',[request])).rows[0].content,'');
 check((await call('SELECT nav.register_document_run($1,$2,$3,$4,$5,$6) AS data',[owner.authId,owner.id,conversation,request,'',[version]])).rows[0].data.created,false);
 await assert.rejects(call('SELECT nav.register_document_run($1,$2,$3,$4,$5,$6)',[colleague.authId,colleague.id,randomUUID(),randomUUID(),'',[version]]),/document_not_found/);checks++;
 stage='processing';const claim=randomUUID();await call('SELECT documents.claim_processing($1,$2,$3,$4)',[owner.authId,owner.id,version,claim]);
 await assert.rejects(call('SELECT documents.claim_processing($1,$2,$3,$4)',[owner.authId,owner.id,version,randomUUID()]),/document_busy/);checks++;
 await assert.rejects(call('SELECT documents.claim_processing($1,$2,$3,$4)',[colleague.authId,colleague.id,version,randomUUID()]),/document_not_found/);checks++;
 const sections=[{ordinal:0,unit:'Texto',start:0,end:20,text:'Texto sintético final',embedding:Array.from({length:1536},(_,i)=>i===0?1:0)}];
 await call('SELECT documents.finish_processing($1,$2,$3,$4,$5,$6)',[owner.authId,owner.id,version,claim,JSON.stringify({key:key.replace('original.txt','extracted.json'),units:1,processed:1,coverage:'full',analysis:{summary:'Entendimento sintético'}}),JSON.stringify(sections)]);
 check((await call('SELECT coverage,processing_state FROM documents.versions WHERE id=$1',[version])).rows[0],{coverage:'full',processing_state:'ready'});
 check((await call('SELECT documents.claim_processing($1,$2,$3,$4) AS data',[owner.authId,owner.id,version,randomUUID()])).rows[0].data.processing_state,'ready');
 stage='deletion';await call('UPDATE nav.conversations SET active_request_id=NULL,active_request_until=NULL WHERE id=$1',[conversation]);await call('SELECT nav.delete_conversations($1,$2,$3)',[owner.authId,owner.id,[conversation]]);
 check((await call('SELECT status,message_id FROM documents.message_documents WHERE version_id=$1',[version])).rows[0],{status:'inactive',message_id:null});
 check((await call('SELECT count(*)::integer AS count FROM documents.versions WHERE id=$1',[version])).rows[0].count,1);
 stage='privileges';const privileges=(await call("SELECT has_table_privilege('next_backend','documents.versions','UPDATE') AS direct_write,has_table_privilege('authenticated','documents.sections','SELECT') AS public_read,has_function_privilege('authenticated','documents.claim_processing(uuid,uuid,uuid,uuid)','EXECUTE') AS public_execute")).rows[0];check(privileges,{direct_write:false,public_read:false,public_execute:false});
 await assert.rejects(call('DELETE FROM documents.versions WHERE id=$1',[version]),/permission denied/);checks++;
 await client.query('ROLLBACK');console.log(JSON.stringify({status:'ok',checks,rolledBack:true,authAccountsChanged:false}));
}catch(error){console.error(JSON.stringify({status:'failed',stage,code:error.code??error.name,message:/^[a-z_ ]+$/i.test(error.message)?error.message:'assertion_or_database_failure'}));process.exitCode=1;}
finally{if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}await db.end();}
