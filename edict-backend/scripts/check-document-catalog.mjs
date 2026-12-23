// Free check of the document type catalog (docs/database/supabase/documents, etapa 5) against the real database, inside ONE
// transaction that is always rolled back: no test row stays. When the catalog is not applied yet, it also creates the structure
// in the same transaction (undone too). Uses the admin connection of the root .env.local.
//   node scripts/check-document-catalog.mjs
import pg from 'pg';import {readFileSync} from 'node:fs';
const root=new URL('../../',import.meta.url),read=name=>readFileSync(new URL('docs/database/supabase/documents/'+name,root),'utf8');
const section=name=>read(name).split('-- ===== Catalogo de tipos de documento')[1].replace(/^[^\n]*\n/,'');
const url=/SUPABASE_DATABASE_CONNECTION_STRING\s*=\s*"?([^"\r\n]+)/.exec(readFileSync(new URL('.env.local',root),'utf8'))[1];
const client=new pg.Client({connectionString:url,ssl:{rejectUnauthorized:false}});await client.connect();
const results=[];const check=(name,ok,detail='')=>{results.push(ok);console.log(`${ok?'ok   ':'FALHA'} ${name}${detail?' — '+detail:''}`);};
async function refused(name,sql,args,code){
  await client.query('SAVEPOINT s');
  try{await client.query(sql,args);await client.query('ROLLBACK TO SAVEPOINT s');check(name,false,'foi aceito');}
  catch(error){await client.query('ROLLBACK TO SAVEPOINT s');check(name,!code||error.code===code||error.message.includes(code),error.message);}
}
const one=async(sql,args)=>(await client.query(sql,args)).rows[0];
try{
  const applied=(await one(`SELECT to_regclass('documents.document_types') IS NOT NULL AS ok`)).ok;
  var rowsBefore=applied?Number((await one('SELECT count(*) AS n FROM documents.document_types')).n):0;
  await client.query('BEGIN');
  if(!applied){for(const file of ['03_documents_functions.sql','01_documents_tables.sql','02_documents_views.sql','04_documents_triggers.sql','05_documents_rls.sql','06_documents_grants.sql'])
    await client.query(section(file));
  check('estrutura criada na ordem declarada (funções, tabelas, views, triggers, RLS, grants)',true);}
  else check('catálogo já aplicado: testes sobre a estrutura do banco',true);
  const rg=(await one(`INSERT INTO documents.document_types(name,description) VALUES(' Carteira  de identidade ','Identidade civil') RETURNING id`)).id;
  check('nome normalizado (espaços)',(await one('SELECT name FROM documents.document_types WHERE id=$1',[rg])).name==='Carteira de identidade');
  await client.query(`INSERT INTO documents.document_type_aliases(type_id,alias) VALUES($1,'RG')`,[rg]);
  await refused('mesmo nome, outra grafia (acento, maiúscula)',`INSERT INTO documents.document_types(name) VALUES('CARTEIRA DE IDENTIDADE')`,[], '23505');
  await refused('nome de tipo igual a sinônimo de outro tipo',`INSERT INTO documents.document_types(name) VALUES('rg')`,[],'document_type_name_ambiguous');
  const cnh=(await one(`INSERT INTO documents.document_types(name) VALUES('CNH') RETURNING id`)).id;
  await refused('sinônimo igual ao nome de outro tipo',`INSERT INTO documents.document_type_aliases(type_id,alias) VALUES($1,'carteira de identidade')`,[cnh],'document_type_name_ambiguous');
  await refused('sinônimo repetido em outro tipo',`INSERT INTO documents.document_type_aliases(type_id,alias) VALUES($1,'Rg')`,[cnh],'23505');
  // Inactive type: its alias and its marker no longer hold the name or the phrase; reactivating it with a conflict is refused.
  const old=(await one(`INSERT INTO documents.document_types(name) VALUES('Certidão antiga') RETURNING id`)).id;
  await client.query(`INSERT INTO documents.document_type_aliases(type_id,alias) VALUES($1,'Certidão velha')`,[old]);
  await client.query(`INSERT INTO documents.document_type_markers(type_id,phrase,place) VALUES($1,'Certidão de inteiro teor','title')`,[old]);
  await client.query(`UPDATE documents.document_types SET status='inactive' WHERE id=$1`,[old]);
  const fresh=(await one(`INSERT INTO documents.document_types(name) VALUES('Certidão de inteiro teor') RETURNING id`)).id;
  await client.query(`INSERT INTO documents.document_type_aliases(type_id,alias) VALUES($1,'Certidão velha')`,[fresh]);
  await client.query(`INSERT INTO documents.document_type_markers(type_id,phrase,place) VALUES($1,'Certidão de inteiro teor','title')`,[fresh]);
  check('sinônimo e marcador de tipo inativo não travam outro tipo',true);
  await refused('reativar tipo cujo sinônimo agora é de outro tipo ativo',`UPDATE documents.document_types SET status='active' WHERE id=$1`,[old],'document_type_name_ambiguous');
  await client.query(`UPDATE documents.document_type_aliases SET status='inactive' WHERE type_id=$1`,[old]);
  await refused('reativar tipo cujo marcador agora é de outro tipo ativo',`UPDATE documents.document_types SET status='active' WHERE id=$1`,[old],'document_type_marker_ambiguous');
  await client.query(`UPDATE documents.document_type_markers SET status='inactive' WHERE type_id=$1`,[old]);
  await client.query(`UPDATE documents.document_types SET status='active' WHERE id=$1`,[old]);
  check('reativar depois de inativar o que conflitava é aceito',true);
  await client.query(`INSERT INTO documents.document_type_markers(type_id,phrase,place) VALUES($1,'Carteira de  Identidade','title')`,[rg]);
  await refused('marcador igual (mesma frase e lugar) em outro tipo',`INSERT INTO documents.document_type_markers(type_id,phrase,place) VALUES($1,'carteira de identidade','title')`,[cnh],'23505');
  await client.query(`INSERT INTO documents.document_type_markers(type_id,phrase,place) VALUES($1,'carteira de identidade','anywhere')`,[cnh]);
  check('mesma frase em outro lugar é aceita (o código resolve a ordem)',true);
  await refused('marcador curto demais',`INSERT INTO documents.document_type_markers(type_id,phrase,place) VALUES($1,'RG','title')`,[rg],'23514');
  for(const [pattern,ok] of [['{tipo} - {titular}',true],['{tipo} {data}',true],['{titular}',false],['{tipo} {cpf}',false],['{tipo}/x',false],['{tipo} }',false]]){
    if(ok){await client.query('SAVEPOINT p');await client.query(`INSERT INTO documents.document_type_settings(type_id,title_pattern) VALUES($1,$2)`,[rg,pattern]);await client.query('ROLLBACK TO SAVEPOINT p');check(`padrão de nome válido: ${pattern}`,true);}
    else await refused(`padrão de nome inválido: ${pattern}`,`INSERT INTO documents.document_type_settings(type_id,title_pattern) VALUES($1,$2)`,[rg,pattern],'23514');
  }
  await client.query(`INSERT INTO documents.document_type_settings(type_id,category,review_back_side) VALUES($1,'personal',true)`,[rg]);
  await refused('segunda configuração para o mesmo tipo',`INSERT INTO documents.document_type_settings(type_id) VALUES($1)`,[rg],'23505');
  const before=await one('SELECT version,types FROM documents.document_catalog');
  check('catálogo com versão e os tipos ativos',before.types.length===rowsBefore+4&&/^[0-9a-f]{32}$/.test(before.version),before.version);
  await client.query(`UPDATE documents.document_types SET status='inactive' WHERE id=$1`,[cnh]);
  const after=await one('SELECT version,types FROM documents.document_catalog');
  check('inativar muda a versão e tira o tipo do catálogo',after.version!==before.version&&after.types.length===before.types.length-1);
  await client.query(`INSERT INTO documents.document_types(name) VALUES('cnh')`);
  check('nome de tipo inativo pode ser reusado',true);
  await refused('sinônimo para tipo inativo',`INSERT INTO documents.document_type_aliases(type_id,alias) VALUES($1,'Habilitação')`,[cnh]);
  const events=await one(`SELECT count(*)::int AS n FROM audit.events WHERE source_schema='documents' AND source_table LIKE 'document_type%' AND occurred_at>now()-interval '1 minute'`).catch(()=>({n:-1}));
  check('cada escrita gera evento de audit na mesma transação',events.n>0,`${events.n} eventos (desfeitos no fim)`);
  // One transaction for the type and its settings: a refused setting leaves no type behind.
  if(applied){
    await refused('gravação única: padrão inválido recusa também o tipo',`SELECT documents.save_document_type(NULL,NULL,'{"name":"Tipo atômico"}'::jsonb,'{"title_pattern":"{titular}"}'::jsonb)`,[],'23514');
    check('gravação única: nenhum tipo ficou',Number((await one(`SELECT count(*) AS n FROM documents.document_types WHERE name='Tipo atômico'`)).n)===0);
    const saved=(await one(`SELECT documents.save_document_type(NULL,NULL,'{"name":"Tipo atômico","description":null}'::jsonb,'{"category":"office","title_pattern":"{tipo}","review_back_side":true,"review_valid_days":90}'::jsonb) AS id`)).id;
    const both=await one(`SELECT t.name,s.category,s.review_valid_days FROM documents.document_types t JOIN documents.document_type_settings s ON s.type_id=t.id WHERE t.id=$1`,[saved]);
    check('gravação única: tipo e configuração juntos',both?.category==='office'&&both.review_valid_days===90);
  }
  await client.query(`DELETE FROM documents.document_types WHERE id=$1`,[rg]);
  const left=await one(`SELECT (SELECT count(*) FROM documents.document_type_aliases WHERE type_id=$1)+(SELECT count(*) FROM documents.document_type_markers WHERE type_id=$1)+(SELECT count(*) FROM documents.document_type_settings WHERE type_id=$1) AS n`,[rg]);
  check('excluir o tipo leva sinônimos, marcadores e configuração',Number(left.n)===0);
}catch(error){check('execução',false,error.message);}
finally{await client.query('ROLLBACK');
  const now=await one(`SELECT to_regclass('documents.document_types') IS NOT NULL AS applied`);
  if(now.applied)check('desfeito: nenhum registro de teste ficou',Number((await one('SELECT count(*) AS n FROM documents.document_types')).n)===(rowsBefore??0));
  else check('desfeito: nada ficou no banco',true);
  await client.end();}
console.log(`${results.filter(Boolean).length} de ${results.length} conferências ok`);
