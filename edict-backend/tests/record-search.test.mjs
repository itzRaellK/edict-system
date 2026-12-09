import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {recordSearchTool,RecordSearchRequest} from '../dist/record-search.js';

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
