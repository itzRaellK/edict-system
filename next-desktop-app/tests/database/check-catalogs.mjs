// Manual verification against the authorized Supabase; fixtures/events always roll back.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createDatabase} from '../../../next-backend/dist/database.js';
const db=createDatabase(parseEnv(await readFile(new URL('../../../.env.local',import.meta.url),'utf8'))),client=await db.connect();
let stage='begin',checks=0;
const equal=(actual,expected)=>{assert.deepEqual(actual,expected);checks++;};
async function denied(sql,args,code){await client.query('SAVEPOINT expected');let caught;try{await client.query(sql,args);}catch(error){caught=error;}await client.query('ROLLBACK TO expected');await client.query('RELEASE expected');equal(caught?.code,code);}
const call=async(name,args)=>{if(name==='save_catalog'){const {name,description}=args[2];args=[...args];args[2]={name,description};}return ((await client.query(`SELECT users.${name}(${args.map((_,index)=>'$'+(index+1)).join(',')}) AS value`,args)).rows[0]?.value);};
const counts=async()=>((await client.query(`SELECT (SELECT count(*)::int FROM users.users) AS users,(SELECT count(*)::int FROM audit.events) AS events,(SELECT count(*)::int FROM users.role_permissions) AS links,${['units','sectors','roles','contract_types','job_positions'].map(key=>`(SELECT count(*)::int FROM users.${key}) AS ${key}`).join(',')}`)).rows[0]);
try{
 const initial=await counts();await client.query('BEGIN');
 const actor=(await client.query("SELECT u.id,u.auth_user_id,u.role_id FROM users.users u JOIN users.roles r ON r.id=u.role_id WHERE u.status='active' AND r.status='active' AND r.code='admin' AND u.auth_user_id IS NOT NULL LIMIT 1")).rows[0];assert.ok(actor);
 await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[actor.auth_user_id]);
 stage='permissions';await client.query('SET LOCAL ROLE anon');await denied('SELECT users.list_catalog($1)',['units'],'42501');await client.query('SET LOCAL ROLE authenticated');
 await denied('SELECT * FROM users.roles',[],'42501');await denied('SELECT users.catalog_row($1,$2)',['roles',actor.role_id],'42501');
 await denied('SELECT users.list_catalog($1)',['users;drop schema users'],'22023');await denied('SELECT users.list_catalog($1,NULL,$2)',['units',{salary:'all'}],'22023');
 const suffix=randomUUID(),saved={};
 stage='catalog_crud';
 for(const key of ['units','sectors','roles','contract_types','job_positions']){
  const fields={name:'Transacional '+key,description:null};
  const row=await call('save_catalog',[key,null,fields,{}]);saved[key]=row;if(key==='roles'){equal(typeof row.code,'string');equal(row.code.length,36);}
  equal(row.name,fields.name);equal(row.status,'active');equal(Object.keys(row).sort(),['id','name','code','description','status','updated_at'].sort());
  const updated=await call('save_catalog',[key,row.id,{...fields,description:'Atualizacao'},{}]);equal(updated.description,'Atualizacao');equal(updated.code,row.code);
  equal((await call('set_catalog_status',[key,row.id,'inactive'])).status,'inactive');
  equal((await call('set_catalog_status',[key,row.id,'active'])).status,'active');
  await denied(`SELECT * FROM users.${key}`,[],'42501');
  await client.query('RESET ROLE');
  const m=(await client.query(`SELECT created_at IS NOT NULL AS created,created_by=$1 AS author,updated_by=$1 AS editor,inactivated_at IS NULL AND inactivated_by IS NULL AS reactivated FROM users.${key} WHERE id=$2`,[actor.id,row.id])).rows[0];
  equal(m,{created:true,author:true,editor:true,reactivated:true});await client.query('SET LOCAL ROLE authenticated');
 }
 stage='admin_protection';
 await denied('SELECT users.set_catalog_status($1,$2,$3)',['roles',actor.role_id,'inactive'],'P0001');await denied('SELECT users.delete_catalog($1,$2)',['roles',actor.role_id],'P0001');
 await denied('SELECT users.save_catalog($1,$2,$3)',['roles',actor.role_id,{name:'Administrador',code:'changed',description:null}],'22023');
 stage='assignments';await client.query('RESET ROLE');
 const permissions=(await client.query("INSERT INTO users.permissions(code,resource,action,name) SELECT 'check.'||$1||'.'||g,'check','read','Permissao '||lpad(g::text,3,'0') FROM generate_series(1,45) g RETURNING id",[suffix])).rows.map(row=>row.id);
 await client.query('SET LOCAL ROLE authenticated');
 await call('save_catalog',['roles',saved.roles.id,saved.roles,{add:permissions,remove:[]}].map((v,i)=>i===2?{name:v.name,code:v.code,description:v.description}:v));
 const assigned=(await client.query("SELECT * FROM users.role_permission_options($1,'assigned','',0)",[saved.roles.id])).rows;equal(assigned.length,20);
 equal((await client.query("SELECT * FROM users.role_permission_options($1,'assigned','',20)",[saved.roles.id])).rows.length,20);
 equal((await client.query("SELECT * FROM users.role_permission_options($1,'assigned','',40)",[saved.roles.id])).rows.length,5);
 const fields={name:saved.roles.name,code:saved.roles.code,description:null};
 await call('save_catalog',['roles',saved.roles.id,fields,{add:[],remove:[permissions[0]]}]);
 await client.query('RESET ROLE');equal((await client.query("SELECT count(*)::int AS count FROM users.role_permissions WHERE role_id=$1 AND status='active'",[saved.roles.id])).rows[0].count,44);
 const eventCount=(await client.query("SELECT count(*)::int AS count FROM audit.events WHERE source_table='role_permissions'")).rows[0].count;
 await client.query('SET LOCAL ROLE authenticated');
 await call('save_catalog',['roles',saved.roles.id,fields,{add:[permissions[1]],remove:[]}]);
 await client.query('RESET ROLE');equal((await client.query("SELECT count(*)::int AS count FROM audit.events WHERE source_table='role_permissions'")).rows[0].count,eventCount);await client.query('SET LOCAL ROLE authenticated');
 await call('save_catalog',['roles',saved.roles.id,fields,{add:[permissions[0]],remove:[]}]);
 await denied('SELECT users.save_catalog($1,$2,$3,$4)',['roles',saved.roles.id,{name:fields.name,description:fields.description},{add:[randomUUID()],remove:[]}],'22023');
 await denied('SELECT users.save_catalog($1,$2,$3,$4)',['roles',saved.roles.id,{name:fields.name,description:fields.description},{add:[permissions[0]],remove:[permissions[0]]}],'22023');
 await denied('SELECT users.save_catalog($1,$2,$3,$4)',['units',saved.units.id,{name:'Unidade',code:'a',description:null},{add:[permissions[0]]}],'22023');
 stage='pagination';await client.query('RESET ROLE');
 await client.query("INSERT INTO users.units(name) SELECT 'Catalog page' FROM generate_series(1,105) g WHERE $1::text IS NOT NULL",[suffix]);
 await client.query('SET LOCAL ROLE authenticated');
 const first=(await client.query('SELECT * FROM users.list_catalog($1,NULL,$2)',['units',{name:'Catalog page'}])).rows;equal(first.length,100);
 equal((await client.query('SELECT * FROM users.list_catalog($1,$2,$3)',['units',first.at(-1).id,{name:'Catalog page'}])).rows.length,5);
 equal((await client.query('SELECT * FROM users.list_catalog($1,NULL,$2)',['units',{name:null}])).rows.length,0);
 await client.query('RESET ROLE');await client.query("INSERT INTO users.units(name) SELECT 'Option '||g FROM generate_series(1,45) g");await client.query('SET LOCAL ROLE authenticated');
 const opts=(await client.query("SELECT * FROM users.catalog_options('units','name','Option ',0)")).rows;equal(opts.length,20);
 const opts2=(await client.query("SELECT * FROM users.catalog_options('units','name','Option ',20)")).rows;equal(opts2.length,20);equal(opts.some(a=>opts2.some(b=>a.value===b.value)),false);
 stage='references';
 const user=await call('save_user',[null,{name:'Colaborador transacional',cpf:null,corporate_email:null,unit_id:saved.units.id,sector_id:saved.sectors.id,role_id:saved.roles.id,is_sector_leader:false,is_unit_manager:false}]);
 await client.query('RESET ROLE');await client.query('UPDATE users.users SET contract_type_id=$1,job_position_id=$2 WHERE id=$3',[saved.contract_types.id,saved.job_positions.id,user.id]);await client.query('SET LOCAL ROLE authenticated');
 for(const [key,row]of Object.entries(saved))await denied('SELECT users.delete_catalog($1,$2)',[key,row.id],'23503');
 await call('delete_user',[user.id]);
 stage='hard_delete_audit';
 for(const key of Object.keys(saved)){
  const row=await call('save_catalog',[key,null,{name:'Descartavel',code:'delete-'+key+'-'+suffix,description:null},{}]);await call('delete_catalog',[key,row.id]);
  await client.query('RESET ROLE');equal((await client.query("SELECT count(*)::int AS count FROM audit.events WHERE source_schema='users' AND source_table=$1 AND record_id=$2 AND event_type='deleted'",[key,row.id])).rows[0].count,1);await client.query('SET LOCAL ROLE authenticated');
 }
 stage='unexpected_fields';for(const key of Object.keys(saved))await denied('SELECT users.save_catalog($1,$2,$3)',[key,saved[key].id,{name:'Recusado',description:null,code:'forged'}],'22023');
 stage='nonadmin';await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)",[randomUUID()]);await denied('SELECT users.list_catalog($1)',['units'],'42501');await denied('SELECT users.save_catalog($1,NULL,$2)',['units',{name:'Recusado',code:'refused',description:null}],'42501');
 await client.query('RESET ROLE');stage='grants';
 equal((await client.query("SELECT has_function_privilege('next_backend','users.save_catalog(text,uuid,jsonb,jsonb)','EXECUTE') AS allowed")).rows[0].allowed,false);
 await client.query('ROLLBACK');equal(await counts(),initial);console.log(JSON.stringify({verified:true,checks,rolledBack:true}));
}catch(error){await client.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({stage,code:error.code??'assertion',message:error.message}));process.exitCode=1;}
finally{client.release();await db.end();}
