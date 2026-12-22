import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {recordSearchTool,RecordSearchRequest} from '../dist/record-search.js';
import {caseSearchTool} from '../dist/case-records.js';

const actor={id:randomUUID(),authId:randomUUID(),name:'Pessoa de Teste'};
// Session transaction of a fake pool: the actor check passes, the searches answer from the given rows.
function database(leads=[],clients=[]){
  const queries=[];
  const client={query:async(sql,params)=>{
    queries.push({sql,params});
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    // Clients and leads come together in one query, each list as JSON.
    if(sql.includes('json_agg'))return {rows:[{...(sql.includes('clients_overview')?{clients}:{}),...(sql.includes('leads_overview')?{leads}:{})}]};
    if(sql.includes('leads_overview'))return {rows:leads};
    if(sql.includes('clients_overview'))return {rows:clients};
    return {rows:[]};
  },release:()=>{}};
  return {queries,pool:{connect:async()=>client}};
}
const lead={channel:'external',name:'Geraldo Magela Teixeira',cpf:'90123456010',phone:'33989775163',status:'active',updated_at:'2026-12-08',city:'Conselheiro Pena - MG',
  unit:'Unidade',matter_type:'Auxílio-acidente',area:'Previdenciário',guide:null,situation:'Pendente',client_id:null,same_cpf_count:0,address:'Rua Afonso Pena, 63',
  neighborhood:'Centro',origin:null,notes:'Anotação',total:1};

test('consulta de cadastros: nome sem acento por palavras, documento por dígitos e dados completos de poucos resultados',async()=>{
  const {pool,queries}=database([lead]);
  const tool=recordSearchTool(pool,actor,async()=>{});
  const result=await tool.run(JSON.stringify({entity:'any',query:'geraldo teixeira',channel:null}));
  const found=JSON.parse(result.text);
  assert.equal(found.clientes.total,0);
  assert.equal(found.leads.items[0].cpf,'901.234.560-10');
  assert.equal(found.leads.items[0].telefone,'(33) 98977-5163');
  assert.equal(found.leads.items[0].canal,'Comercial externo');
  assert.deepEqual(result.sources.map(source=>source.id),['records:lead']);
  const byName=queries.find(item=>item.sql.includes('leads_overview'));
  assert.match(byName.sql,/translate\(lower\(v\.name\)/);
  assert.equal(byName.params[0],String.raw`\mgeraldo.*\mteixeira`);
  const {pool:other,queries:documentQueries}=database();
  await recordSearchTool(other,actor,async()=>{}).run(JSON.stringify({entity:'lead',query:'901.234.560',channel:'online'}));
  const byDocument=documentQueries.find(item=>item.sql.includes('leads_overview'));
  assert.deepEqual(byDocument.params,['901234560%','online']);
});

test('consulta sem resultado orienta a resposta e o pedido é validado antes do banco',async()=>{
  const {pool,queries}=database();
  const empty=JSON.parse((await recordSearchTool(pool,actor,async()=>{}).run(JSON.stringify({entity:'client',query:'Ana Inexistente',channel:null}))).text);
  assert.match(empty.observacao,/Nenhum cadastro corresponde/);
  await assert.rejects(recordSearchTool(pool,actor,async()=>{}).run(JSON.stringify({entity:'client',query:'x',channel:null})),{code:'invalid_request'});
  assert.equal(RecordSearchRequest.safeParse({entity:'client',query:'Ana',channel:null,actorId:randomUUID()}).success,false);
  assert.equal(queries.filter(item=>item.sql.includes('overview')).length,1);
});

test('consulta sem nome lista e conta todos, com o filtro de canal como único parâmetro',async()=>{
  const {pool,queries}=database([{...lead,total:7}]);
  const found=JSON.parse((await recordSearchTool(pool,actor,async()=>{}).run(JSON.stringify({entity:'lead',query:null,channel:'external'}))).text);
  assert.equal(found.leads.total,7);
  const sql=queries.find(item=>item.sql.includes('leads_overview'));
  assert.match(sql.sql,/WHERE true AND v\.channel=\$1 /);
  assert.deepEqual(sql.params,['external']);
  const {pool:all,queries:allQueries}=database();
  await recordSearchTool(all,actor,async()=>{}).run(JSON.stringify({entity:'any',query:null,channel:null}));
  for(const item of allQueries.filter(query=>query.sql.includes('_overview')))assert.deepEqual(item.params,[]);
});

test('processos por nome ou CPF usam a sessão e vêm sempre identificados por tipo de ação e número (decisão de 22/12/2026)',async()=>{
  const queries=[],cliente={nome:'Ana Fictícia',finalDoDocumento:'6005'};
  const processo={ref:randomUUID(),tipoDeAcao:'Auxílio-acidente'};
  const db={query:async(sql,params)=>{
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(sql==='COMMIT')return {rows:[]};
    queries.push({sql,params});
    return {rows:[{clients:[cliente],total:21,processos:[{...processo,numero:'12345678901234567890',protocolo:'TESTE-1'}]}]};
  },release(){}};
  const tool=caseSearchTool({connect:async()=>db},actor,async()=>{});
  const run=async request=>JSON.parse((await tool.run(JSON.stringify(request))).text);
  const byName=await run({client:'Ana Ficticia',page:1});
  assert.equal(byName.cliente,cliente.nome);
  assert.equal(byName.processos[0].identificacao,'Auxílio-acidente, processo nº 1234567-89.0123.4.56.7890');
  assert.equal(byName.processos[0].numero,'1234567-89.0123.4.56.7890');assert.match(byName.regra,/nunca invente/);
  assert.equal(byName.proximaPagina,2);
  assert.deepEqual(queries[0].params,[String.raw`\mAna.*\mFicticia`,0]);
  assert.match(queries[0].sql,/lawsuit_number/);
  const byCpf=await run({client:'901.234.560-05',page:2});
  assert.equal(byCpf.processos[0].protocolo,'TESTE-1');
  assert.equal(byCpf.proximaPagina,null);
  assert.match(queries[1].sql,/v\.document=\$1/);
  assert.deepEqual(queries[1].params,['90123456005',20]);
  assert.equal(tool.requestSchema.safeParse({number:'TESTE-1'}).success,true);
});

test('a consulta de processos pede CPF antes de listar para clientes homônimos',async()=>{
  const db={query:async sql=>{
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(sql==='COMMIT')return {rows:[]};
    assert.match(sql,/WHERE \(SELECT count\(\*\) FROM candidates\)=1/);
    return {rows:[{clients:[{nome:'Ana Fictícia',finalDoDocumento:'6005'},{nome:'Ana Fictícia',finalDoDocumento:'0011'}],total:0,processos:[]}]};
  },release(){}};
  const tool=caseSearchTool({connect:async()=>db},actor,async()=>{});
  const found=JSON.parse((await tool.run(JSON.stringify({client:'Ana Fictícia',page:1}))).text);
  assert.deepEqual(found.processos,[]);
  assert.equal(found.clientes.length,2);
  assert.match(found.observacao,/CPF\/CNPJ completo/);
});
