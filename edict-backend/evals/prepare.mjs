// Prepares a Sophia eval run (evals/README.md). Runs on the host with the administrative connection of the root .env.local:
// makes sure the fictitious eval user exists (Auth account without password, unit and sector "Avaliação"), picks three
// fictitious clients and reads the expected values from the database. Writes only fictitious data to the output file.
// Usage: node evals/prepare.mjs <saida.json>
import pg from 'pg';import {readFileSync,writeFileSync} from 'node:fs';import {randomUUID} from 'node:crypto';
import {EVAL_EMAIL,EVAL_NAME,EVAL_PLACE,FICTITIOUS_NOTE,FICTITIOUS_ORGANIZATION,validCpf,maskCpf} from './fixtures.mjs';
const output=process.argv[2];
if(!output)throw new Error('uso: node evals/prepare.mjs <saida.json>');
const env=readFileSync(new URL('../../.env.local',import.meta.url),'utf8');
const db=new pg.Client({connectionString:/^SUPABASE_DATABASE_CONNECTION_STRING=(.*)$/m.exec(env)[1].trim().replace(/^"|"$/g,''),ssl:{rejectUnauthorized:false}});
const one=async(sql,args)=>(await db.query(sql,args)).rows[0];
const all=async(sql,args)=>(await db.query(sql,args)).rows;
await db.connect();
try{
  // 1. The eval user: alone in a fictitious unit and sector, so nothing about real colleagues reaches the context.
  await db.query('BEGIN');
  const author=await one("SELECT u.auth_user_id FROM users.users u WHERE u.status='active' AND u.auth_user_id IS NOT NULL AND u.auth_user_id NOT IN (SELECT id FROM auth.users WHERE email=$1) ORDER BY u.created_at LIMIT 1",[EVAL_EMAIL]);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[author.auth_user_id]);
  const place=async table=>(await one(`SELECT id FROM users.${table} WHERE name=$1`,[EVAL_PLACE]))?.id??
    (await one(`INSERT INTO users.${table}(name,description) VALUES($1,'Fictício: usado só pelas avaliações da Sophia.') RETURNING id`,[EVAL_PLACE])).id;
  const unitId=await place('units'),sectorId=await place('sectors');
  const authId=(await one('SELECT id FROM auth.users WHERE email=$1',[EVAL_EMAIL]))?.id??(await one(`INSERT INTO auth.users(id,instance_id,aud,role,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
    VALUES($1,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',$2,'{}','{}',now(),now()) RETURNING id`,[randomUUID(),EVAL_EMAIL])).id;
  const role=(await one("SELECT id FROM users.roles WHERE status='active' ORDER BY created_at LIMIT 1")).id;
  const user=await one('SELECT id,name,status FROM users.users WHERE auth_user_id=$1',[authId])??
    await one('INSERT INTO users.users(name,unit_id,sector_id,role_id,auth_user_id,corporate_email) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,status',[EVAL_NAME,unitId,sectorId,role,authId,EVAL_EMAIL]);
  if(user.status!=='active')throw new Error('usuário de avaliação inativo');
  // The fictitious organization (idempotent): units, sectors, positions and people without Auth; the eval user in her team.
  const catalog=async(table,name)=>(await one(`SELECT id FROM users.${table} WHERE name=$1`,[name]))?.id??
    (await one(`INSERT INTO users.${table}(name,description) VALUES($1,'Fictício: usado só pelas avaliações da Sophia.') RETURNING id`,[name])).id;
  const org=FICTITIOUS_ORGANIZATION,ids={};
  for(const name of org.units)ids[name]=await catalog('units',name);
  for(const name of org.sectors)ids[name]=await catalog('sectors',name);
  for(const name of org.positions)ids[name]=await catalog('job_positions',name);
  for(const person of org.people){
    const existing=await one('SELECT id FROM users.users WHERE name=$1 AND auth_user_id IS NULL',[person.name]);
    if(existing)await db.query('UPDATE users.users SET unit_id=$2,sector_id=$3,job_position_id=$4,is_sector_leader=$5,is_unit_manager=$6,role_id=$7 WHERE id=$1',
      [existing.id,ids[person.unit],ids[person.sector],ids[person.position],person.leader,person.manager,role]);
    else await db.query('INSERT INTO users.users(name,unit_id,sector_id,job_position_id,is_sector_leader,is_unit_manager,role_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [person.name,ids[person.unit],ids[person.sector],ids[person.position],person.leader,person.manager,role]);
  }
  await db.query('UPDATE users.users SET unit_id=$2,sector_id=$3,job_position_id=$4 WHERE id=$1',[user.id,ids[org.evalUser.unit],ids[org.evalUser.sector],ids[org.evalUser.position]]);
  await db.query('COMMIT');

  // 2. Three fictitious clients (person, CPF, with a process), always the same ones.
  const picked=await all(`SELECT c.id,c.name,c.document FROM customers.clients c WHERE c.status='active' AND c.notes=$1 AND length(c.document)=11
    AND EXISTS(SELECT 1 FROM matters.cases m WHERE m.client_id=c.id AND m.status='active') ORDER BY c.name,c.id LIMIT 3`,[FICTITIOUS_NOTE]);
  if(picked.length<3)throw new Error('faltam clientes fictícios');
  const clients={};
  for(const [index,item] of picked.entries()){
    const cases=await all(`SELECT m.id,t.name AS type,m.lawsuit_number AS lawsuit,m.protocol_number AS protocol FROM matters.cases m JOIN matters.matter_types t ON t.id=m.matter_type_id WHERE m.client_id=$1 AND m.status='active' ORDER BY m.created_at`,[item.id]);
    clients['ABC'[index]]={id:item.id,name:item.name,digits:item.document,cpf:maskCpf(item.document),cases};
  }

  // 3. Values the answers are checked against, read now (aggregates only, no record of a real person).
  const count=async(sql,args)=>Number((await one(sql,args)).count);
  const counts={
    leads:await count("SELECT count(*) FROM customers.leads WHERE status='active'"),
    leadsExternal:await count("SELECT count(*) FROM customers.leads WHERE status='active' AND channel='external'"),
    leadsOnline:await count("SELECT count(*) FROM customers.leads WHERE status='active' AND channel='online'"),
    leadsPending:await count("SELECT count(*) FROM customers.leads l JOIN customers.lead_situations s ON s.id=l.situation_id WHERE l.status='active' AND s.name='Pendente'"),
    clients:await count("SELECT count(*) FROM customers.clients WHERE status='active'"),
    cases:await count("SELECT count(*) FROM matters.cases WHERE status='active'"),
  };
  // A first name shared by a few fictitious clients and by no real one: the candidates shown can only be fictitious.
  const homonym=await one(`SELECT split_part(name,' ',1) AS first,count(*)::int AS count FROM customers.clients WHERE status='active' GROUP BY 1
    HAVING count(*) BETWEEN 2 AND 8 AND bool_and(notes=$1) ORDER BY count(*) DESC,1 LIMIT 1`,[FICTITIOUS_NOTE]);
  // A fictitious client whose processes have no number yet, with a name no other client shares.
  const unnumbered=await one(`SELECT c.id,c.name FROM customers.clients c WHERE c.status='active' AND c.notes=$1 AND c.id<>ALL($2::uuid[])
    AND EXISTS(SELECT 1 FROM matters.cases m WHERE m.client_id=c.id AND m.status='active')
    AND NOT EXISTS(SELECT 1 FROM matters.cases m WHERE m.client_id=c.id AND m.status='active' AND (m.lawsuit_number IS NOT NULL OR m.protocol_number IS NOT NULL))
    AND (SELECT count(*) FROM customers.clients o WHERE o.status='active' AND split_part(o.name,' ',1)=split_part(c.name,' ',1))=1 ORDER BY c.name LIMIT 1`,[FICTITIOUS_NOTE,picked.map(item=>item.id)]);
  const noNumber=unnumbered?{name:unnumbered.name,cases:await all(`SELECT t.name AS type FROM matters.cases m JOIN matters.matter_types t ON t.id=m.matter_type_id WHERE m.client_id=$1 AND m.status='active'`,[unnumbered.id])}:null;
  // A fictitious client with two processes of the same action type (only the number tells them apart): the second is a
  // fictitious process made here once, marked with the fictitious note.
  const twin=await one(`SELECT c.id,c.name FROM customers.clients c WHERE c.status='active' AND c.notes=$1 AND c.id<>ALL($2::uuid[])
    AND (SELECT count(*) FROM customers.clients o WHERE o.status='active' AND split_part(o.name,' ',1)=split_part(c.name,' ',1))=1
    AND (EXISTS(SELECT 1 FROM matters.cases m WHERE m.client_id=c.id AND m.status='active' AND m.notes=$1)
      OR (SELECT count(*) FROM matters.cases m WHERE m.client_id=c.id AND m.status='active')=1
        AND EXISTS(SELECT 1 FROM matters.cases m WHERE m.client_id=c.id AND m.status='active' AND m.lawsuit_number IS NOT NULL))
    ORDER BY EXISTS(SELECT 1 FROM matters.cases m WHERE m.client_id=c.id AND m.notes=$1) DESC,c.name LIMIT 1`,[FICTITIOUS_NOTE,[...picked.map(item=>item.id),...(unnumbered?[unnumbered.id]:[])]]);
  if(!await one('SELECT 1 FROM matters.cases WHERE client_id=$1 AND notes=$2 AND status=$3',[twin.id,FICTITIOUS_NOTE,'active'])){
    await db.query('BEGIN');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[author.auth_user_id]);
    await db.query(`INSERT INTO matters.cases(client_id,matter_type_id,practice_area_id,responsible_user_id,step_id,lawsuit_number,notes)
      SELECT client_id,matter_type_id,practice_area_id,responsible_user_id,step_id,'8'||substr(lawsuit_number,2),$2 FROM matters.cases WHERE client_id=$1 AND status='active' AND lawsuit_number IS NOT NULL LIMIT 1`,[twin.id,FICTITIOUS_NOTE]);
    await db.query('COMMIT');
  }
  const sameType={name:twin.name,cases:await all(`SELECT t.name AS type,m.lawsuit_number AS lawsuit,m.protocol_number AS protocol FROM matters.cases m JOIN matters.matter_types t ON t.id=m.matter_type_id WHERE m.client_id=$1 AND m.status='active' ORDER BY m.created_at`,[twin.id])};
  const noPhone=await one(`SELECT name FROM customers.clients WHERE status='active' AND notes=$1 AND phone IS NULL AND id<>ALL($2::uuid[]) ORDER BY name LIMIT 1`,[FICTITIOUS_NOTE,picked.map(item=>item.id)]);
  // CPFs for new leads: valid and in no client or lead.
  const newCpfs=[];
  while(newCpfs.length<5){
    const base=Array.from({length:9},()=>Math.floor(Math.random()*10));
    for(const n of [9,10]){const sum=base.reduce((total,value,index)=>total+value*(n+1-index),0);base.push((sum*10)%11%10);}
    const digits=base.join('');
    if(validCpf(digits)&&!newCpfs.includes(digits)&&!await one('SELECT 1 FROM customers.clients WHERE document=$1 UNION ALL SELECT 1 FROM customers.leads WHERE cpf=$1',[digits]))newCpfs.push(digits);
  }
  const context={preparedAt:new Date().toISOString(),actor:{id:user.id,authId,name:user.name,role:'user'},place:EVAL_PLACE,organization:FICTITIOUS_ORGANIZATION,clients,counts,
    homonym,noNumber,sameType,noPhone:noPhone?.name??null,newLeads:newCpfs.map((digits,index)=>({digits,cpf:maskCpf(digits),name:['Lead Fictício Alfa de Avaliação','Lead Fictício Beta de Avaliação','Lead Fictício Gama de Avaliação','Lead Fictício Delta de Avaliação','Lead Fictício Épsilon de Avaliação'][index]}))};
  writeFileSync(output,JSON.stringify(context,null,1));
  console.log(`contexto gravado: usuário ${user.name}, clientes ${Object.values(clients).map(item=>item.name).join(', ')}`);
}catch(error){await db.query('ROLLBACK').catch(()=>{});console.error(error.message);process.exitCode=1;}
finally{await db.end();}
