import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {zodTextFormat} from 'openai/helpers/zod';
import {RecordManagementTurn} from '../dist/agents/record-management.js';
import {ClientRecordRequest,clientRecordAdapter} from '../dist/client-records.js';
import {createApp} from '../dist/app.js';
import {ServiceError} from '../dist/errors.js';

const actor={id:randomUUID(),authId:randomUUID(),name:'Pessoa de Teste'};
const conversationId=randomUUID(),requestId=randomUUID();
const sourceId='records:client';

/** A database that answers the contract's reads of clients: options, leads to convert, clients by document, targets. */
function clientDb({leads=[],clients=[],targets=[]}={},queries=[]){
  return {query:async(sql,params)=>{
    queries.push({sql,params});
    if(sql.includes('customers.leads_overview'))return {rows:leads};
    if(sql.includes('FROM customers.clients_overview WHERE document'))return {rows:clients};
    if(sql.includes('JOIN customers.clients_overview v'))return {rows:targets};
    if(sql.includes('customers.client_options'))return {rows:[]};
    throw new Error('unexpected_database_write');
  }};
}
const createRequest=(...people)=>({operation:'create',shared:[],items:people.map(fields=>({target:null,fields}))});

test('o subagente prepara um comando tipado para revisão, mantendo os dados de execução fora da resposta',async()=>{
  const scope={actor,conversationId,requestId,signal:new AbortController().signal,authorize:async()=>{}};
  const unit={id:randomUUID(),name:'Unidade Fictícia'};
  const queries=[];
  const db=clientDb({},queries);
  const turn=new RecordManagementTurn({prepare:async(owner,adapter,request)=>{
    assert.equal(owner,actor);
    return adapter.prepare(db,request);
  }},scope);
  const request=createRequest([{field:'name',value:'Cliente Fictício'},{field:'document',value:'000.000.000-00'}]);
  let calls=0;
  const provider={respond:async call=>{
    zodTextFormat(call.schema,call.schemaName);
    const output=++calls===1?{kind:'tools',text:'',toolCalls:[{toolId:'prepare_client_change',request}],sourceIds:[]}:
      {kind:'result',text:'Proposta preparada.',toolCalls:[],sourceIds:[sourceId]};
    assert.equal(call.schema.safeParse(output).success,true);
    return {text:JSON.stringify(output),model:'synthetic',inputTokens:1,outputTokens:1};
  }};
  const result=await turn.agent(provider,[clientRecordAdapter(unit)]).run('Crie o cliente com os dados informados.');
  assert.deepEqual(result.sources.map(source=>source.id),[sourceId]);
  const presented=turn.complete({text:'Cadastro atualizado',reply:{kind:'reply',text:'Cadastro atualizado'}});
  const change=presented.reply.recordChange;
  assert.equal(change.state,'pending');
  assert.equal(change.operation,'create');
  assert.equal(presented.text,'Preparei a criação do cliente para revisão.');
  assert.equal(change.items[0].details.find(item=>item.label==='Unidade')?.value,unit.name);
  assert.equal(change.items[0].details.find(item=>item.label==='CPF/CNPJ')?.value,'000.000.000-00');
  assert.equal(JSON.stringify(presented).includes(unit.id),false);
  const values=turn.proposal.data.items[0].values;
  assert.equal(values.document,'00000000000');
  assert.equal(values.person_type,'individual');
  assert.equal(values.unit_id,unit.id);
  assert.equal(queries.some(query=>/INSERT|UPDATE|DELETE/.test(query.sql)),false);
});

test('vários leads viram clientes numa proposta, com o vínculo e os dados de cada lead',async()=>{
  const unitId=randomUUID(),cityId=randomUUID(),leadA=randomUUID(),leadB=randomUUID();
  const lead=(id,cpf,phone)=>({id,cpf,fields:{phone,address:'Rua Fictícia, 1',neighborhood:'Centro',notes:'Anotação do lead',origin_id:null,unit_id:unitId,city_id:cityId,city_name:null},
    labels:{unit:'Unidade do Lead',city:'Cidade Fictícia - MG',origin:null}});
  const db=clientDb({leads:[lead(leadA,'00000000000','31900000000'),lead(leadB,'00000000001','31900000001')]});
  const proposal=await clientRecordAdapter({id:randomUUID(),name:'Unidade do Solicitante'}).prepare(db,createRequest(
    [{field:'name',value:'Lead Um'},{field:'document',value:'000.000.000-00'},{field:'notes',value:'Anotação dita na conversa'}],
    [{field:'name',value:'Lead Dois'},{field:'document',value:'000.000.000-01'}],
  ));
  assert.equal(proposal.change.action,'Converter em cliente');
  const [first,second]=proposal.data.items.map(item=>item.values);
  assert.equal(first.lead_id,leadA);assert.equal(second.lead_id,leadB);
  assert.equal(first.unit_id,unitId);assert.equal(first.city_id,cityId);
  assert.equal(first.notes,'Anotação dita na conversa');assert.equal(second.notes,'Anotação do lead');
  // Equal details move to the header; the phone stays per item, with its mask.
  assert.equal(proposal.change.details.find(item=>item.label==='Unidade')?.value,'Unidade do Lead');
  assert.equal(proposal.change.items[1].details.find(item=>item.label==='Telefone')?.value,'(31) 90000-0001');
  assert.equal(proposal.change.items.some(item=>item.details.some(detail=>detail.label==='Nome')),false);
});

test('CPF/CNPJ que já é cliente bloqueia o item e o restante do lote segue',async()=>{
  const db=clientDb({clients:[{id:randomUUID(),name:'Cliente Existente',document:'00000000000'}]});
  const proposal=await clientRecordAdapter({id:randomUUID(),name:'Unidade'}).prepare(db,createRequest(
    [{field:'name',value:'Cliente Existente'},{field:'document',value:'000.000.000-00'}],
    [{field:'name',value:'Cliente Novo'},{field:'document',value:'000.000.000-01'}],
  ));
  assert.match(proposal.change.items[0].blocked,/Já existe cliente/);
  assert.equal(proposal.data.items[0].values,null);
  assert.equal(proposal.change.items[1].blocked,null);
  assert.equal(proposal.change.action,undefined);
});

test('atualização parcial conserva os campos omitidos e exige um cadastro inequívoco',async()=>{
  const id=randomUUID();
  const match={key:'1',id,name:'Cliente Fictício',document:'00000000000',status:'active',revision:'2026-12-08 12:00:00.123456+00',fields:{document:'00000000000'},labels:{}};
  const request={operation:'update',shared:[],items:[{target:{by:'document',value:'000.000.000-00'},fields:[{field:'phone',value:'(31) 90000-0000'}]}]};
  const adapter=clientRecordAdapter();
  const proposal=await adapter.prepare(clientDb({targets:[match]}),request);
  assert.deepEqual(proposal.data.items[0],{key:'1',values:{phone:'31900000000'},id,revision:match.revision});
  const ambiguous=await adapter.prepare(clientDb({targets:[match,{...match,id:randomUUID()}]}),request);
  assert.match(ambiguous.clarification,/Há 2 cadastros/);
  assert.equal(ClientRecordRequest.safeParse({...request,items:[{target:null,fields:[{field:'lead_id',value:id}]}]}).success,false);
});

test('rota autenticada aceita apenas a decisão e mantém o solicitante determinado pela sessão',async t=>{
  const calls=[];
  const app=await createApp({authenticate:async header=>{if(header!=='Bearer fixture')throw new ServiceError('unauthorized',401);return actor;},
    records:{decide:async(...args)=>{calls.push(args);return {change:{state:'discarded'}};}}},[]);
  t.after(()=>app.close());
  const url=`/v1/sophia/conversations/${conversationId}/record-changes/${requestId}`,method='POST',headers={authorization:'Bearer fixture'};
  assert.equal((await app.inject({url,method,payload:{decision:'apply'}})).statusCode,401);
  assert.equal((await app.inject({url,method,headers,payload:{decision:'apply',actorId:randomUUID()}})).statusCode,400);
  const response=await app.inject({url,method,headers,payload:{decision:'discard'}});
  assert.equal(response.statusCode,200);
  assert.equal(response.headers['cache-control'],'private, no-store');
  assert.deepEqual(calls,[[actor,conversationId,requestId,'discard',[]]]);
});
