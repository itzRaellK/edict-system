import {users,userRequest} from './direct-reads.mjs';
// Manual database verification: uses the existing root connection, writes only in a rolled-back transaction.
// Requires edict-backend build and explicit authorization for the target environment. No provider calls.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createDatabase} from '../../../edict-backend/dist/database.js';

const database=createDatabase(parseEnv(await readFile(new URL('../../../.env.local',import.meta.url),'utf8')));
const client=await database.connect();
let step='begin',assertions=0;
const equal=(a,b)=>{assert.equal(a,b);assertions++;};
async function denied(query,params,code){
 await client.query('SAVEPOINT expected_error');
 let caught;
 try{await client.query(query,params);}catch(error){caught=error;}
 await client.query('ROLLBACK TO expected_error');await client.query('RELEASE expected_error');
 equal(caught?.code,code);
}
try {
 const initial=(await client.query("SELECT (SELECT count(*) FROM users.users)::int AS users,(SELECT count(*) FROM audit.events)::int AS events,(SELECT count(*) FROM users.roles)::int AS roles")).rows[0];
 await client.query('BEGIN');
 step='actor';
 const adminCount=(await client.query("SELECT count(*)::int AS count FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.code='admin' AND r.status='active' AND u.auth_user_id IS NOT NULL")).rows[0].count;
 const actor=(await client.query("SELECT u.id,u.auth_user_id,u.unit_id,u.sector_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.code='admin' AND r.status='active' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];
 assert.ok(actor);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[actor.auth_user_id,JSON.stringify({sub:actor.auth_user_id,role:'authenticated'})]);
 await client.query('SET LOCAL ROLE anon');
 await denied('SELECT * FROM users.user_overview',[],'42501');
 await client.query('SET LOCAL ROLE authenticated');
 await denied('SELECT * FROM users.users',[],'42501');
 equal((await client.query("SELECT has_table_privilege('authenticated','users.user_overview','UPDATE') AS allowed")).rows[0].allowed,false);
 await denied('SELECT users.managed_user_row($1)',[actor.id],'42501');
 equal(userRequest('list',{filters:{salary:'all'}}),null);
 step='operational_references';await client.query('SET LOCAL ROLE postgres');
 const job=(await client.query("INSERT INTO users.job_positions(name) VALUES('Cargo de verificacao') RETURNING id")).rows[0].id;
 const contract=(await client.query("INSERT INTO users.contract_types(name) VALUES('Contrato de verificacao') RETURNING id")).rows[0].id;
 await client.query('SET LOCAL ROLE authenticated');
 step='create';
 const fields=Object.fromEntries(['name','cpf','corporate_email','unit_id','sector_id','job_position_id','contract_type_id','role_id'].map(key=>[key,null]));
 Object.assign(fields,{name:'Verificacao transacional',corporate_email:'edict-users-transaction@example.invalid',unit_id:actor.unit_id,sector_id:actor.sector_id,role_id:actor.role_id,is_unit_manager:false,is_sector_leader:false,job_position_id:job,contract_type_id:contract});
 await denied('SELECT users.save_user(NULL,$1)',[{...fields,auth_user_id:actor.auth_user_id}],'22023');
 const saved=(await client.query('SELECT users.save_user(NULL,$1) AS row',[fields])).rows[0].row;
 equal(saved.name,fields.name);equal(saved.has_access,false);equal('cpf' in saved,false);equal('auth_user_id' in saved,false);
 const id=saved.id;
 const detail=(await users(client,'get',{id})).rows[0];
 equal(detail.fields.job_position_id,job);equal(detail.fields.contract_type_id,contract);equal(detail.row.job_position.id,job);equal(detail.row.contract_type.id,contract);
 equal(detail.fields.unit_id,actor.unit_id);equal(detail.fields.is_sector_leader,false);equal('auth_user_id' in detail.fields,false);
 equal(Object.keys(detail.fields).length,10);equal('phone' in detail.fields,false);equal('city' in detail,false);
 await denied('SELECT users.save_user($1,$2)',[id,{...fields,personal_email:'forged@example.invalid'}],'22023');
 await client.query('SET LOCAL ROLE postgres');
 await client.query("UPDATE users.users SET personal_email='rh@example.invalid',phone='31999999999',birth_date='1990-12-31',gender='F',postal_code='01001-000',address='Endereco RH',address_number='10',address_complement='Sala RH',neighborhood='Centro',clothing_size='M' WHERE id=$1",[id]);
 const untouched=async()=>(await client.query("SELECT to_jsonb(u)-ARRAY['name','cpf','corporate_email','unit_id','sector_id','job_position_id','contract_type_id','role_id','is_unit_manager','is_sector_leader','updated_at','updated_by'] AS data FROM users.users u WHERE u.id=$1",[id])).rows[0].data;
 const rhBefore=await untouched();
 await client.query('SET LOCAL ROLE authenticated');
 const minimal=(await users(client,'get',{id})).rows[0];
 equal(Object.keys(minimal.fields).length,10);equal('personal_email' in minimal.fields,false);
 step='edit';
 const edited=(await client.query('SELECT users.save_user($1,$2) AS row',[id,{...fields,name:'Verificacao atualizada',cpf:'12345678909',job_position_id:null,contract_type_id:null}])).rows[0].row;
 equal(edited.name,'Verificacao atualizada');equal(edited.job_position,null);equal(edited.contract_type,null);
 await denied('SELECT users.save_user($1,$2)',[id,{...fields,job_position_id:actor.id}],'22023');await denied('SELECT users.save_user($1,$2)',[id,{...fields,contract_type_id:actor.id}],'22023');
 await client.query('SET LOCAL ROLE postgres');
 assert.deepEqual(await untouched(),rhBefore);assertions++;
 const created=(await client.query('SELECT created_at,created_by FROM users.users WHERE id=$1',[id])).rows[0];
 equal(created.created_by,actor.id);
 await client.query('SET LOCAL ROLE authenticated');
 step='status';
 await client.query('SELECT users.set_user_status($1,$2)',[id,'inactive']);
 await client.query('SELECT users.set_user_status($1,$2)',[id,'inactive']);
 await client.query('SET LOCAL ROLE postgres');
 let inactive=(await client.query('SELECT status,inactivated_at,inactivated_by,created_at FROM users.users WHERE id=$1',[id])).rows[0];
 equal(inactive.status,'inactive');assert.ok(inactive.inactivated_at);equal(inactive.inactivated_by,actor.id);
 equal(inactive.created_at.toISOString(),created.created_at.toISOString());
 await client.query('SET LOCAL ROLE authenticated');
 await client.query('SELECT users.set_user_status($1,$2)',[id,'active']);
 await client.query('SET LOCAL ROLE postgres');
 const active=(await client.query('SELECT inactivated_at,inactivated_by FROM users.users WHERE id=$1',[id])).rows[0];
 equal(active.inactivated_at,null);equal(active.inactivated_by,null);
 await client.query('SET LOCAL ROLE authenticated');
 step='last admin';
 if(adminCount===1){
  await denied('SELECT users.set_user_status($1,$2)',[actor.id,'inactive'],'P0001');
  await denied('SELECT users.delete_user($1)',[actor.id],'P0001');
 }
 step='delete';
 await client.query('SELECT users.delete_user($1)',[id]);
 equal((await users(client,'get',{id})).rows.length,0);
 await client.query('SET LOCAL ROLE postgres');
 const events=(await client.query("SELECT event_type,actor_id,notes FROM audit.events WHERE source_schema='users' AND source_table='users' AND record_id=$1 ORDER BY occurred_at",[id])).rows;
 assert.deepEqual(events.map(row=>row.event_type),['created','updated','updated','inactivated','reactivated','deleted']);assertions++;
 assert.ok(events.every(row=>row.actor_id===actor.id&&!row.notes.includes('31999999999')&&!row.notes.includes('12345678909')));assertions++;
 step='dependencies';
 const dependent=(await client.query('SELECT users.save_user(NULL,$1) AS row',[{...fields,corporate_email:'dependent-transaction@example.invalid'}])).rows[0].row;
 await client.query('SET LOCAL ROLE postgres');
 await client.query("INSERT INTO users.salaries(user_id,amount,currency_code) VALUES($1,100,'BRL')",[dependent.id]);
 await client.query('SET LOCAL ROLE authenticated');
 await denied('SELECT users.delete_user($1)',[dependent.id],'23503');
 step='form options';
 for(const field of ['unit','sector','role','contract_type','job_position','city']) {
  const page=(await users(client,'options',{field,purpose:'form',offset:0,search:''})).rows;
  assert.ok(page.length<=20);assertions++;
 }
 step='pagination';
 await client.query('SET LOCAL ROLE postgres');
 await client.query(`INSERT INTO users.users(name,unit_id,sector_id,role_id) SELECT 'Verificacao paginada '||lpad(n::text,3,'0'),$1,$2,$3 FROM generate_series(1,105)n`,[actor.unit_id,actor.sector_id,actor.role_id]);
 await client.query('SET LOCAL ROLE authenticated');
 const first=(await users(client,'list',{})).rows;
 equal(first.length,100);
 const second=(await users(client,'list',{after:first.at(-1).id})).rows;
 assert.ok(second.length>0);assert.ok(second.every(row=>!first.some(previous=>previous.id===row.id)));assertions+=2;
 step='options';
 const options=(await users(client,'options',{field:'name',purpose:'filter',search:'Verificacao paginada',offset:0})).rows;
 const more=(await users(client,'options',{field:'name',purpose:'filter',search:'Verificacao paginada',offset:20})).rows;
 equal(options.length,20);equal(more.length,20);assert.ok(more.every(row=>!options.some(previous=>previous.value===row.value)));assertions++;
 equal((await users(client,'list',{filters:{name:null}})).rows.length,0);
 await client.query("SELECT set_config('request.jwt.claim.sub',gen_random_uuid()::text,true)");
 equal((await users(client,'list',{})).rows.length,0);
 await client.query('ROLLBACK');
 const final=(await client.query("SELECT (SELECT count(*) FROM users.users)::int AS users,(SELECT count(*) FROM audit.events)::int AS events,(SELECT count(*) FROM users.roles)::int AS roles")).rows[0];
 assert.deepEqual(final,initial);assertions++;
 console.log(JSON.stringify({usersDatabaseCheck:'passed',assertions,lastAdminChecked:adminCount===1,rolledBack:true}));
} catch(error){console.error(JSON.stringify({usersDatabaseCheck:'failed',step,code:error.code??error.name,message:'Database verification failed; no record values logged.'}));process.exitCode=1;}
finally {await client.query('ROLLBACK');client.release();await database.end();}
