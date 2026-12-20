// Real database verification. Synthetic records, DDL, grants and audit events always roll back.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createDatabase} from '../dist/database.js';
import {OrganizationDirectory,OrganizationResearch} from '../dist/organization-directory.js';
import {sophiaFlow} from '../dist/agents/flows.js';
import {organizationalKnowledgeAgent} from '../dist/agents/organizational-knowledge.js';
import {OpenAIProvider} from '../dist/agents/provider.js';
import {VaultSecrets} from '../dist/integrations/vault.js';
import {organizationFacts} from '../dist/organization.js';
import {parseOrganization} from '../dist/organization.js';
const database=createDatabase(parseEnv(await readFile(new URL('../../.env.local',import.meta.url),'utf8')));
let client,step='connect',assertions=0;
const equal=(a,b)=>{assert.deepEqual(a,b);assertions++;};
async function denied(sql,args,code){await client.query('SAVEPOINT expected');let caught;try{await client.query(sql,args);}catch(e){caught=e;}await client.query('ROLLBACK TO expected');await client.query('RELEASE expected');equal(caught?.code,code);}
const ref=(kind,value=null)=>({kind,value});
const question=extra=>({operation:'profile',person:null,unit:null,sector:null,leadership:'all',projection:'list',limit:20,after:null,...extra});
const query=extra=>({operation:'people',personId:null,unitId:null,sectorId:null,leadership:null,query:null,projection:'list',limit:20,after:null,...extra});
try{
 client=await database.connect();await client.query('BEGIN');
 const before=(await client.query('SELECT (SELECT count(*) FROM users.users)::int AS people,(SELECT count(*) FROM audit.events)::int AS events')).rows[0];
 await client.query('GRANT edict_backend TO postgres WITH INHERIT FALSE');
 if(process.argv.includes('--proposed')){
  step='proposed';
  const root=new URL('../../docs/database/supabase/users/',import.meta.url);
  const view=await readFile(new URL('02_users_views.sql',root),'utf8');
  await client.query(view.slice(view.indexOf('-- Projecao profissional privada:')).replace('CREATE VIEW','CREATE OR REPLACE VIEW'));
  const functions=await readFile(new URL('03_users_functions.sql',root),'utf8');
  await client.query(functions.slice(functions.indexOf('-- Auxiliares privados do contrato profissional.'),functions.indexOf('-- BEGIN CATALOG MANAGEMENT')).replaceAll('CREATE FUNCTION','CREATE OR REPLACE FUNCTION'));
  const grants=await readFile(new URL('06_users_grants.sql',root),'utf8');await client.query(grants.slice(grants.indexOf('-- Pesquisa organizacional:')));
 }
 step='fixtures';
 const actor=(await client.query("SELECT u.id,u.auth_user_id,u.unit_id,u.sector_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(actor);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.auth_user_id]);
 const stamp=randomUUID().slice(0,8);
 const create=async(table,name)=>(await client.query(`INSERT INTO users.${table}(name) VALUES($1) RETURNING id`,[name])).rows[0].id;
 const a=await create('units','Unidade A '+stamp),b=await create('units','Unidade B '+stamp),sector=await create('sectors','Setor '+stamp),otherSector=await create('sectors','Outro setor '+stamp),job=await create('job_positions','Analista '+stamp);
 const person=async(name,unit,section,leader=false,manager=false,status='active')=>(await client.query('INSERT INTO users.users(name,unit_id,sector_id,role_id,job_position_id,is_sector_leader,is_unit_manager,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[name,unit,section,actor.role_id,job,leader,manager,status])).rows[0].id;
 const name='João Verificação '+stamp;
 const joaoA=await person(name,a,sector),joaoB=await person(name,b,sector);
 const leaderA=await person('Líder A '+stamp,a,sector,true),leaderB=await person('Líder B '+stamp,b,sector,true);
 const managerA=await person('Gestor A '+stamp,a,otherSector,false,true),inactive=await person('Inativo '+stamp,a,sector,true,true,'inactive');
 const percent=await person('Literal %_* '+stamp,b,otherSector);
 const ids=[];for(let i=0;i<23;i++)ids.push(await person('Página '+stamp+' '+i,b,otherSector));
 step='rights';
 for(const role of ['anon','authenticated','service_role']){await client.query('SET LOCAL ROLE '+role);await denied('SELECT users.query_organization($1,$2)',[actor.auth_user_id,query({})],'42501');await client.query('SET LOCAL ROLE postgres');}
 await client.query('SET LOCAL ROLE edict_backend');await denied('SELECT * FROM users.organization_directory',[],'42501');await denied('SELECT users.organization_profile($1)',[joaoA],'42501');await denied('SELECT cpf FROM users.users',[],'42501');
 await denied('SELECT users.query_organization($1,$2)',[randomUUID(),query({})],'42501');
 for(const invalid of [null,[],{operation:'salary'},{...query({}),salary:true},query({limit:21}),query({limit:0}),query({limit:'2'}),query({personId:'bad'}),query({projection:'count',after:joaoA}),query({operation:'profile',personId:joaoA,query:'x'})])await denied('SELECT users.query_organization($1,$2)',[actor.auth_user_id,invalid],'22023');
 const directory=new OrganizationDirectory(client);
 step='profile';
 const own=parseOrganization((await client.query('SELECT users.get_organizational_context($1) AS data',[actor.auth_user_id])).rows[0].data,actor.id);
 equal('role' in own,false);equal('permissions' in own,false);equal('jobPosition' in own,true);
 const profile=(await directory.query(actor.auth_user_id,query({operation:'profile',personId:joaoA}))).profile;
 equal(profile.jobPosition.id,job);equal(profile.unit.id,a);equal(profile.sector.id,sector);
 equal(profile.sectorLeaders.map(p=>p.id),[leaderA]);equal(profile.unitManagers.map(p=>p.id),[managerA]);equal(profile.sectorLeadersTotal,1);
 equal(['role','permissions','cpf','authId','corporate_email'].some(k=>k in profile),false);
 step='lists';
 const members=await directory.query(actor.auth_user_id,query({unitId:a,sectorId:sector}));equal(new Set(members.rows.map(r=>r.userId)),new Set([joaoA,leaderA]));
 equal((await directory.query(actor.auth_user_id,query({unitId:a,projection:'count'}))).totalCount,3);
 equal((await directory.query(actor.auth_user_id,query({sectorId:sector,projection:'count'}))).totalCount,4);
 equal((await directory.query(actor.auth_user_id,query({query:name.replace('ã','a')}))).totalCount,2);
 equal((await directory.query(actor.auth_user_id,query({query:name,unitId:b}))).rows[0].userId,joaoB);
 equal((await directory.query(actor.auth_user_id,query({query:'%_*'}))).rows[0].userId,percent);
 equal((await directory.query(actor.auth_user_id,query({personId:inactive}))).totalCount,0);
 equal((await directory.query(actor.auth_user_id,query({unitId:randomUUID()}))).totalCount,0);
 equal((await directory.query(actor.auth_user_id,query({operation:'sectors',unitId:a}))).totalCount,2);
 equal((await directory.query(actor.auth_user_id,query({operation:'units',sectorId:sector}))).totalCount,2);
 step='pagination';let cursor=null,seen=[];
 do{const result=await directory.query(actor.auth_user_id,query({query:'Página '+stamp,limit:7,after:cursor}));equal(result.totalCount,23);seen.push(...result.rows.map(p=>p.userId));cursor=result.nextCursor;}while(cursor);
 equal(new Set(seen),new Set(ids));equal(seen.length,23);
 step='research';
 const history={summary:'',summarizedThroughTurn:0,messages:[]};let research=new OrganizationResearch(directory,actor.auth_user_id,own,history);
 const ambiguous=JSON.parse((await research.query(question({person:ref('name',name)}))).text);equal(ambiguous.status,'clarify');equal(ambiguous.candidates.length,2);
 const chosen=ambiguous.candidates.find(p=>p.unit==='Unidade B '+stamp);
 const selected=JSON.parse((await research.query(question({person:ref('reference',chosen.reference)}))).text);equal(selected.unit,'Unidade B '+stamp);equal(selected.jobPosition,'Analista '+stamp);
 const scoped=await research.query(question({person:ref('name',name),unit:ref('name','Unidade A '+stamp)}));equal(JSON.parse(scoped.text).unit,'Unidade A '+stamp);
 const leadership=JSON.parse((await research.query(question({operation:'leaders',person:ref('name','Líder A '+stamp)}))).text);
 equal(leadership.sectorLeaders.rows[0].name,'Líder A '+stamp);equal(leadership.unitManagers.rows[0].name,'Gestor A '+stamp);
 const self=JSON.parse((await research.query(question({person:ref('self')}))).text);equal(self.name,own.name);
 const continuationHistory={...history,messages:[{role:'assistant',reply:{sources:scoped.sources}}]};
 research=new OrganizationResearch(directory,actor.auth_user_id,own,continuationHistory);
 equal(JSON.parse((await research.query(question({person:ref('context')}))).text).unit,'Unidade A '+stamp);
 equal(JSON.parse((await new OrganizationResearch(directory,actor.auth_user_id,own,history).query(question({person:ref('context')}))).text).status,'clarify');
 const ownUnit=JSON.parse((await research.query(question({operation:'members',unit:ref('self')}))).text);assert.ok(ownUnit.rows.every(p=>p.unit===own.unit.name));assertions++;
 research=new OrganizationResearch(directory,actor.auth_user_id,own,history);
 const rq=question({operation:'members',unit:ref('name','Unidade B '+stamp),sector:ref('name','Outro setor '+stamp),limit:7});
 let page=JSON.parse((await research.query(rq)).text);equal(page.complete,false);equal(page.rows.length,7);let names=page.rows.map(p=>p.name);
 while(page.next){page=JSON.parse((await research.query({...rq,after:page.next})).text);names.push(...page.rows.map(p=>p.name));}
 equal(names.length,24);equal(new Set(names).size,24);
 equal(JSON.parse((await research.query({...rq,after:'page:unknown'})).text).status,'clarify');
 if(process.argv.includes('--live-synthetic')){
  // Fail closed: only the synthetic fixture IDs/names can be read for external model input.
  const allowedNames=new Set([name,'Unidade A '+stamp,'Unidade B '+stamp,'Setor '+stamp,'Outro setor '+stamp,'Literal %_* '+stamp,'Líder A '+stamp,'Líder B '+stamp,'Gestor A '+stamp]);
  const fixtureIds=new Set([joaoA,joaoB,leaderA,leaderB,managerA,inactive,percent,...ids]);
  const safeReader={query:async(auth,q)=>{
   assert.ok(auth===actor.auth_user_id);
   assert.ok(!q.personId||fixtureIds.has(q.personId));assert.ok(!q.unitId||[a,b].includes(q.unitId));assert.ok(!q.sectorId||[sector,otherSector].includes(q.sectorId));
   assert.ok(q.personId||q.unitId||q.sectorId||(q.query&&allowedNames.has(q.query)));
   if(q.query)assert.ok(allowedNames.has(q.query));
   const result=await directory.query(auth,q);
   const people=result.operation==='profile'?[result.profile].filter(Boolean):result.operation==='people'?result.rows:[];
   assert.ok(people.every(p=>fixtureIds.has(p.userId)&&p.name.includes(stamp)));
   if(result.operation==='profile'&&result.profile){assert.ok([...result.profile.sectorLeaders,...result.profile.unitManagers].every(p=>fixtureIds.has(p.id)&&p.name.includes(stamp)));}
   if(['units','sectors'].includes(result.operation))assert.ok(result.rows.every(r=>[a,b,sector,otherSector].includes(r.id)&&r.name.includes(stamp)));
   return result;
  }};
  const syntheticSelf=(await safeReader.query(actor.auth_user_id,query({operation:'profile',personId:percent}))).profile;
  const provider=new OpenAIProvider(new VaultSecrets(client));let turns=[],modelCalls=0;
  const wrapped={respond:async call=>{modelCalls++;assert.equal(call.instructions.includes(own.name),false);return provider.respond(call);}};
  const flow=sophiaFlow(wrapped),conversationId=randomUUID();
  async function ask(text){
   const input={conversationId,requestId:randomUUID(),message:text},signal=AbortSignal.timeout(120000);
   turns.push({id:randomUUID(),requestId:input.requestId,turn:turns.length/2+1,role:'user',text,createdAt:new Date().toISOString(),reply:null});
   const context={...history,messages:[...turns]},current={id:syntheticSelf.userId,authId:actor.auth_user_id,name:syntheticSelf.name,role:'admin',isAdmin:true,permissions:[]};
   const output=await flow.run({actor:current,input,context,signal,authorize:async()=>{},saveSummary:async()=>{},facts:[organizationFacts(syntheticSelf)],specialists:[organizationalKnowledgeAgent(wrapped,syntheticSelf,signal,async()=>{},{reader:safeReader,authId:actor.auth_user_id,history:context})]});
   assert.equal(/\badmin(?:istrador)?\b|permissões/i.test(output.text),false);assertions++;
   turns.push({id:randomUUID(),requestId:input.requestId,turn:turns.at(-1).turn,role:'assistant',text:output.text,createdAt:new Date().toISOString(),reply:output.reply});
   return output;
  }
  step='live_self';const ownReply=await ask('Qual é meu nome, setor, unidade e cargo cadastrados? Seja breve.');assert.ok(ownReply.text.includes(syntheticSelf.name));assertions++;
  step='live_person';const colleague=await ask('Qual é o cargo, setor e unidade de "'+name+'" da "Unidade A '+stamp+'"?');assert.ok(colleague.text.includes('Unidade A '+stamp));assert.ok(colleague.text.includes('Analista '+stamp));assertions+=2;
  step='live_context';const leads=await ask('Quem é o líder do setor dele nessa unidade e quem gerencia a unidade dele?');assert.ok(leads.text.includes('Líder A '+stamp));assert.ok(leads.text.includes('Gestor A '+stamp));assertions+=2;
  step='live_ambiguity';turns=[];const ambiguity=await ask('Qual é o cargo de "'+name+'"?');assert.ok(ambiguity.text.includes('Unidade A '+stamp)&&ambiguity.text.includes('Unidade B '+stamp));assertions++;
  console.log(JSON.stringify({liveModel:true,syntheticDataOnly:true,questions:4,modelCalls,scopeVerified:true,ambiguityVerified:true}));
 }
 step='rollback';await client.query('ROLLBACK');
 equal((await client.query('SELECT (SELECT count(*) FROM users.users)::int AS people,(SELECT count(*) FROM audit.events)::int AS events')).rows[0],before);
 console.log(JSON.stringify({ok:true,assertions,rolledBack:true,roleExcluded:true,crossUnit:true,homonyms:true,pagination:true}));
}catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({ok:false,step,code:error.code??error.name,detail:error instanceof assert.AssertionError?error.message:undefined}));process.exitCode=1;}
finally{client?.release();await database.end();}
