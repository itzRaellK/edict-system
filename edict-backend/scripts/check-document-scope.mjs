// Isolation of the document search by client (docs/plans/avaliacao-da-arquitetura-de-ia.md, ponto 1), against the real
// database: two synthetic clients with the same medical report. Uses the administrative connection of the root .env.local
// only to create the fixtures, runs the search as edict_backend and always rolls back. No Auth, Backblaze or model calls.
import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';import pg from 'pg';
import {DocumentArchive} from '../dist/document-processing/archive.js';import {matchCase} from '../dist/client-folders.js';
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const connectionString=/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,'');
const client=new pg.Client({connectionString,ssl:{rejectUnauthorized:false}});let checks=0,stage='connect';
const cpf=()=>{const d=Array.from({length:9},()=>Math.floor(Math.random()*10));for(const n of [10,11]){const s=d.reduce((t,v,i)=>t+v*(n-i),0);d.push((s*10)%11%10);}return d.join('');};
const axis=index=>JSON.stringify(Array.from({length:1536},(_,i)=>i===index?1:0));
try{
 await client.connect();await client.query('BEGIN');
 stage='fixtures';
 const admin=(await client.query("SELECT u.id,u.auth_user_id,u.unit_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE r.code='admin' AND u.status='active' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(admin);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[admin.auth_user_id]);
 const template=(await client.query('SELECT matter_type_id,practice_area_id,responsible_user_id,step_id FROM matters.cases LIMIT 1')).rows[0];assert.ok(template);
 const person=async name=>{
  const id=(await client.query('INSERT INTO customers.clients(name,document,unit_id) VALUES($1,$2,$3) RETURNING id',[name,cpf(),admin.unit_id])).rows[0].id;
  const caseId=(await client.query('INSERT INTO matters.cases(client_id,matter_type_id,practice_area_id,responsible_user_id,step_id) VALUES($1,$2,$3,$4,$5) RETURNING id',[id,template.matter_type_id,template.practice_area_id,template.responsible_user_id,template.step_id])).rows[0].id;
  return {id,caseId};
 };
 const document=async(owner,title,category,caseId,text,index)=>{
  const id=randomUUID();
  await client.query(`INSERT INTO documents.documents(id,owner_id,area,scope,retention,name,original_key,mime_type,byte_size,sha256,client_id,category,case_id,title)
   VALUES($1,$2,'client','organization','archive',$3,$4,'application/pdf',100,$5,$6,$7,$8,$9)`,[id,admin.id,title+'.pdf','clients/'+owner.id+'/'+id+'.pdf','a'.repeat(64),owner.id,category,caseId,title]);
  await client.query(`INSERT INTO documents.sections(document_id,ordinal,unit_label,start_offset,end_offset,content,embedding) VALUES($1,0,'Página 1',0,$2,$3,$4::extensions.vector)`,[id,text.length,text,axis(index)]);
  return id;
 };
 const ana=await person('Cliente sintético Ana'),bruno=await person('Cliente sintético Bruno');
 // The same report for both clients (same vector): only the client decides which one comes back.
 const anaReport=await document(ana,'Laudo médico','process',ana.caseId,'Laudo médico: CID M54.',0);
 const anaId=await document(ana,'RG','personal',null,'Registro geral.',1);
 const brunoReport=await document(bruno,'Laudo médico','process',bruno.caseId,'Laudo médico: CID M54.',0);

 stage='role';await client.query('GRANT edict_backend TO postgres WITH INHERIT FALSE');await client.query('SET LOCAL ROLE edict_backend');
 // Before this change, the search had no client: the same report of another client came back.
 const global=(await client.query(`SELECT s.document_id FROM documents.sections s JOIN documents.document_overview v ON v.id=s.document_id WHERE s.status='active' AND v.retention='archive' AND (v.owner_id=$1 OR v.scope='organization') AND v.id = ANY($2::uuid[])`,[admin.id,[anaReport,brunoReport]])).rows.length;
 assert.equal(global,2);checks++;

 stage='search';
 let target;
 const scope={documents:[],resolve:async()=>target};
 const provider={embed:async input=>({vectors:input.map(()=>JSON.parse(axis(0))),model:'synthetic-embedding',inputTokens:1})};
 const archive=new DocumentArchive({query:(sql,args)=>client.query(sql,args)},{},provider);
 const [search]=archive.tools({id:admin.id,authId:admin.auth_user_id},new AbortController().signal,undefined,scope);
 const found=async(owner,caseId=null)=>{target={clientId:owner.id,client:'x',caseId,process:caseId?'p':null};
  return JSON.parse((await search.run(JSON.stringify({query:'laudo médico',cpf:null,client:'Cliente sintético',process:null}))).text).items.map(item=>item.document_id);};
 assert.deepEqual(await found(ana),[anaReport,anaId]);checks++;
 assert.deepEqual(await found(bruno),[brunoReport]);checks++;
 assert.deepEqual(await found(ana,ana.caseId),[anaReport]);checks++;
 // A document of another folder referenced in the process belongs to the process search.
 await client.query('RESET ROLE');await client.query('INSERT INTO documents.case_documents(case_id,document_id) VALUES($1,$2)',[ana.caseId,anaId]);await client.query('SET LOCAL ROLE edict_backend');
 assert.deepEqual((await found(ana,ana.caseId)).sort(),[anaReport,anaId].sort());checks++;
 // Bruno's process filters Ana out even if asked under Ana's name.
 assert.deepEqual(await found(ana,bruno.caseId),[]);checks++;
 const office=JSON.parse((await search.run(JSON.stringify({query:'laudo médico',cpf:null,client:null,process:null}))).text).items.map(item=>item.document_id);
 assert.equal(office.some(id=>[anaReport,anaId,brunoReport].includes(id)),false);checks++;

 stage='process';
 // The process is matched only among the client's own processes.
 assert.equal((await matchCase(client,ana.id,ana.caseId)).item?.id,ana.caseId);checks++;
 assert.equal('item' in await matchCase(client,ana.id,bruno.caseId),false);checks++;

 await client.query('ROLLBACK');console.log(JSON.stringify({status:'ok',checks,rolledBack:true}));
}catch(error){console.error(JSON.stringify({status:'failed',stage,code:error.code??error.name,message:error.message?.slice(0,300)}));process.exitCode=1;}
finally{await client.query('ROLLBACK').catch(()=>{});await client.end();}
