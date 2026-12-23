// Free check of the audit snapshots (docs/database/supabase/audit, 23/12/2026): masking of personal data, credentials left out,
// previous value only of the changed fields, retention by table, atomicity, regression of the event kinds, compatibility with the
// snapshots already stored and time. Real database, admin connection of the root .env.local, ONE transaction always rolled back.
//   node scripts/check-audit-snapshots.mjs
import pg from 'pg';import {readFileSync} from 'node:fs';
const url=/SUPABASE_DATABASE_CONNECTION_STRING\s*=\s*"?([^"\r\n]+)/.exec(readFileSync(new URL('../../.env.local',import.meta.url),'utf8'))[1];
const client=new pg.Client({connectionString:url,ssl:{rejectUnauthorized:false}});await client.connect();
const results=[];const check=(name,ok,detail='')=>{results.push(ok);console.log(`${ok?'ok   ':'FALHA'} ${name}${detail?' — '+detail:''}`);};
const one=async(sql,args)=>(await client.query(sql,args)).rows[0];
const text=async(row,previous=null)=>(await one('SELECT audit.snapshot_text($1::jsonb,$2::jsonb) AS t',[JSON.stringify(row),previous&&JSON.stringify(previous)])).t;
try{
  await client.query('BEGIN');
  // Masking and credentials, through the function the trigger uses.
  const id='550e8400-e29b-41d4-1234-567890123456';
  const row={id,client_id:id,storage_key:'clients/'+id+'/a.pdf',name:'Maria Fictícia Avaliação',cpf:'12345678909',phone:'31998765432',personal_email:'maria@exemplo.invalid',
    postal_code:'35000000',notes:'Ligou do (31) 99876-5432, CPF 123.456.789-09, CNPJ 11.222.333/0001-81, e-mail outra@exemplo.invalid, CEP 35000-000.',
    api_key:'sk-segredo',password:'abc',amount:'2500.00',created_at:'2026-12-23T10:00:00Z'};
  const created=await text(row);
  check('CPF, telefone, e-mail e CEP das colunas pessoais mascarados',/cpf: \*{9}09/.test(created)&&/phone: \*{9}32/.test(created)&&/personal_email: \*+id/.test(created)&&/postal_code: \*{6}00/.test(created),created.split('\n').filter(l=>/^(cpf|phone|personal_email|postal_code):/.test(l)).join(' | '));
  check('dados pessoais no meio do texto viram marcadores',/notes: Ligou do \[TELEFONE\], CPF \[CPF\], CNPJ \[CNPJ\], e-mail \[E-MAIL\], CEP \[CEP\]\./.test(created),created.split('\n').find(l=>l.startsWith('notes:')));
  check('credenciais e segredos ficam fora da foto',!/api_key|password|sk-segredo|abc$/m.test(created));
  check('ids, chaves e valores não são mascarados',created.includes('id: '+id)&&created.includes('client_id: '+id)&&created.includes('storage_key: clients/'+id)&&created.includes('amount: 2500.00'));
  check('nome fica como está',created.includes('name: Maria Fictícia Avaliação'));
  const updated=await text({...row,phone:'31911112222',notes:'Sem contato.',updated_at:'x'},row);
  const lines=updated.split('\n');
  check('alteração: lista os campos e o antes -> depois só deles, mascarados',lines[0]==='Campos alterados: notes, phone'&&lines[1].startsWith('notes: Ligou do [TELEFONE]')&&lines[1].endsWith('-> Sem contato.')&&lines[2]==='phone: *********32 -> *********22',lines.slice(0,3).join(' | '));
  const secretChange=await text({...row,api_key:'novo'},row);
  check('credencial alterada aparece só como nome do campo, sem antes nem depois',secretChange.startsWith('Campos alterados: api_key')&&!secretChange.includes('sk-segredo')&&!secretChange.includes('novo'));
  // Through the real trigger, on a table with audit.log_change (customers.origins).
  const before=Number((await one('SELECT count(*) AS n FROM audit.events')).n);
  const origin=(await one(`INSERT INTO customers.origins(name,description) VALUES('Origem de teste da auditoria','Contato 31 99876-5432') RETURNING id`)).id;
  await client.query(`UPDATE customers.origins SET description='Sem contato' WHERE id=$1`,[origin]);
  await client.query(`UPDATE customers.origins SET status='inactive' WHERE id=$1`,[origin]);
  await client.query(`UPDATE customers.origins SET status='active' WHERE id=$1`,[origin]);
  await client.query(`DELETE FROM customers.origins WHERE id=$1`,[origin]);
  const events=(await client.query(`SELECT e.event_type,s.content FROM audit.events e JOIN audit.event_snapshots s ON s.event_id=e.id WHERE e.record_id=$1 ORDER BY s.created_at`,[origin])).rows;
  check('regressão: criado, alterado, inativado, reativado e excluído, cada um com foto',events.map(e=>e.event_type).join(',')==='created,updated,inactivated,reactivated,deleted');
  check('pelo trigger: telefone mascarado no texto e antes -> depois na alteração',events[0].content.includes('description: Contato [TELEFONE]')&&events[1].content.includes('description: Contato [TELEFONE] -> Sem contato'));
  // Atomicity: undoing the change undoes its event and its snapshot.
  await client.query('SAVEPOINT a');
  const ghost=(await one(`INSERT INTO customers.origins(name) VALUES('Origem desfeita da auditoria') RETURNING id`)).id;
  await client.query('ROLLBACK TO SAVEPOINT a');
  check('atomicidade: desfazer a alteração desfaz o evento e a foto',Number((await one('SELECT count(*) AS n FROM audit.events WHERE record_id=$1',[ghost])).n)===0);
  // Compatibility: the snapshots stored before keep being read by the view of the Auditoria page.
  // (the view of the page needs a user session; the old and the new snapshots share the same table and format: one field per line)
  const stored=await one(`SELECT count(*) FILTER (WHERE created_at<now()-interval '1 hour') AS old,count(*) FILTER (WHERE content ~ '^[a-z_]+: |^Campos alterados: ') AS readable,count(*) AS total FROM audit.event_snapshots`);
  check('compatibilidade: fotos antigas continuam na mesma tabela e no mesmo formato de leitura',Number(stored.old)>0&&Number(stored.readable)===Number(stored.total),`${stored.old} antigas, ${stored.readable} de ${stored.total} no formato campo: valor`);
  // Retention: an old snapshot of the catalog stays; an old one of another table is purged.
  const make=async(schema,table)=>{const e=(await one(`INSERT INTO audit.events(event_type,actor_id,source_schema,source_table,record_id,notes) VALUES('updated','system',$1,$2,'teste-retencao','teste') RETURNING id`,[schema,table])).id;
    await client.query(`INSERT INTO audit.event_snapshots(event_id,content,created_at) VALUES($1,'teste',now()-interval '120 days')`,[e]);return e;};
  const kept=await make('documents','document_types'),gone=await make('customers','origins');
  await one('SELECT audit.purge_snapshots()');
  const left=(await client.query('SELECT event_id FROM audit.event_snapshots WHERE event_id = ANY($1)',[[kept,gone]])).rows.map(r=>r.event_id);
  check('retenção: foto antiga do catálogo fica, a de outra tabela sai',left.length===1&&left[0]===kept);
  check('prazos: catálogo sem prazo, outras tabelas 90 dias',(await one(`SELECT audit.snapshot_keep('documents','document_types') IS NULL AND audit.snapshot_keep('customers','clients')=interval '90 days' AS ok`)).ok);
  // Time: the same 5000 change snapshots measured before the change (550 to 575 ms with the round trip).
  const times=[];for(let i=0;i<3;i++){const t=performance.now();await client.query(`SELECT count(audit.snapshot_text(r,p)) FROM (SELECT jsonb_build_object('id',gen_random_uuid(),'name','Pessoa Ficticia '||i,'cpf','12345678909','phone','31998765432','notes','Ligou do 31 99876-5432, CPF 123.456.789-09','status','active','updated_at',now()) r,
    jsonb_build_object('id',gen_random_uuid(),'name','Pessoa Ficticia '||i,'cpf','12345678909','phone','31911112222','notes','antes','status','active','updated_at',now()) p FROM generate_series(1,5000) i) x`);times.push(Math.round(performance.now()-t));}
  check('desempenho: 5000 fotos de alteração, com a ida e volta',Math.min(...times)<2500,times.join(', ')+' ms (antes da mudança: 546 a 575 ms)');
}catch(error){check('execução',false,error.message);}
finally{await client.query('ROLLBACK');await client.end();}
console.log(`${results.filter(Boolean).length} de ${results.length} conferências ok`);
